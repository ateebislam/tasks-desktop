/* Task helpers. Timers are kept per person on each task (taskIn and taskOut convert between the
   saved shape and the one the screens use). Also elapsed time, deadline wording (due) and opening
   a task in its own window. */
import { useState, useEffect, useCallback } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { WebviewWindow } from '@tauri-apps/api/webviewWindow';
import { DEVICE_ID, cloudProfileNote } from '../cloud.js';
import { toast } from '../components/ui.jsx';
import { personKey } from './people.js';
import { pad, fromISO } from './dates.js';
import { persist } from './store.js';

export async function openTaskWindow(id, title, ws = 'product') {
  const label = 'task-' + String(id).replace(/[^a-zA-Z0-9_-]/g, '');
  try {
    const existing = await WebviewWindow.getByLabel(label);
    if (existing) { await existing.setFocus(); return; }
    const w = new WebviewWindow(label, { url: 'index.html#task=' + encodeURIComponent(id) + '&ws=' + encodeURIComponent(ws), title: title || 'Task', width: 780, height: 880, minWidth: 480, minHeight: 480 });
    w.once('tauri://error', e => toast.error('Couldn’t open a new window', String(e && e.payload)));
  } catch (e) { toast.error('Couldn’t open a new window', String(e)); }
}

export function useProfile() {
  const [state, setState] = useState({ loaded: false, data: {} });
  useEffect(() => {
    invoke('read_store', { name: 'profile' })
      .then(raw => setState({ loaded: true, data: raw ? JSON.parse(raw) : {} }))
      .catch(() => setState({ loaded: true, data: {} }));
  }, []);
  const update = useCallback(patch => setState(s => { const data = { ...s.data, ...patch }; persist('profile', data); return { ...s, data }; }), []);
  // Changes to your profile (0.19.13). Edits made here are stamped and sent to the cloud; ones from the cloud aren't.
  // 'quiet' (the time zone from this PC's clock) is saved and sent without a new stamp, so it never wins over a real edit.
  const updateUser = useCallback((patch, how) => setState(s => {
    if (!s.data.user) return s;
    const user = { ...s.data.user, ...patch, ...(how ? {} : { editedAt: Date.now() }) };
    const data = { ...s.data, user }; persist('profile', data);
    if (how !== true) setTimeout(cloudProfileNote);
    return { ...s, data };
  }), []);
  return { ...state, update, updateUser };
}
const TM = 'tm_';
const sameSess = (a, b) => a.s === b.s && a.e === b.e;
export function taskIn(st) {
  if (!st || typeof st !== 'object') return st;
  const mineK = TM + personKey, keys = Object.keys(st).filter(k => k.startsWith(TM));
  if (st._t0 !== undefined) return st;
  if (!keys.length && personKey === 'local') return st; // not in a team: the old fields are the whole story
  const t0 = { timeSpent: st.timeSpent, sessions: st.sessions, timerStartedAt: st.timerStartedAt, timerDevice: st.timerDevice };
  const mine = st[mineK] || {};
  let spent = t0.timeSpent || 0, sessions = [...(t0.sessions || [])];
  keys.forEach(k => { const x = st[k] || {}; spent += x.spent || 0; (x.ss || []).forEach(y => sessions.push(k === mineK ? y : { ...y, by: k.slice(TM.length) })); });
  const legacyMine = t0.timerStartedAt && timerHere(t0) && !mine.at;
  return { ...st, timeSpent: spent, sessions, timerStartedAt: legacyMine ? t0.timerStartedAt : (mine.at || null), timerDevice: legacyMine ? t0.timerDevice : (mine.dev || undefined), _t0: t0 };
}
export function taskOut(v) {
  if (!v || typeof v !== 'object' || v._t0 === undefined) return v;
  const { _t0: t0, ...rest } = v, mineK = TM + personKey;
  const others = Object.keys(v).filter(k => k.startsWith(TM) && k !== mineK);
  const othersSpent = others.reduce((n, k) => n + ((v[k] || {}).spent || 0), 0);
  const known = [...(t0.sessions || []), ...others.flatMap(k => (v[k] || {}).ss || [])];
  const was = v[mineK] || {};
  const mineSs = (v.sessions || []).filter(x => !x.by && !known.some(y => sameSess(x, y)));
  const legacyMine = t0.timerStartedAt && timerHere(t0) && !was.at;
  let legacyAt = t0.timerStartedAt, legacyDev = t0.timerDevice, at = v.timerStartedAt || null;
  if (legacyMine) { if (at === t0.timerStartedAt) at = null; else { legacyAt = null; legacyDev = undefined; } }
  const spent = Math.max(0, (v.timeSpent || 0) - (t0.timeSpent || 0) - othersSpent);
  const mine = { at, dev: at ? (v.timerDevice || DEVICE_ID) : null, spent, ss: mineSs };
  const out = { ...rest, timeSpent: t0.timeSpent, sessions: t0.sessions, timerStartedAt: legacyAt, timerDevice: legacyDev };
  if (v[mineK] !== undefined || at || spent || mineSs.length) out[mineK] = mine;
  return out;
}
export const tasksIn = m => { const n = {}; Object.entries(m || {}).forEach(([k, t]) => { n[k] = taskIn(t); }); return n; };
// The saved form of each task is kept until the task changes (0.20.3), so saving and syncing only
// do work for tasks that actually changed.
const outMemo = new WeakMap();
const taskOutMemo = t => {
  if (!t || typeof t !== 'object') return taskOut(t);
  const m = outMemo.get(t);
  if (m && m.pk === personKey) return m.out;
  const out = taskOut(t); outMemo.set(t, { pk: personKey, out }); return out;
};
export const tasksOut = m => { const n = {}; Object.entries(m || {}).forEach(([k, t]) => { n[k] = taskOutMemo(t); }); return n; };
// A timer started on this PC (timers from before 0.19 have no PC and count as this one's).
export const timerHere = t => !t.timerDevice || t.timerDevice === DEVICE_ID;
export const elapsed = t => (t.timeSpent || 0) + (t.timerStartedAt ? Date.now() - t.timerStartedAt : 0);
/* A running timer's clock ticks by itself (0.20.3). Only these small pieces re-render every second;
   the rest of the app refreshes its totals once a minute. */
const useTick = (on, ms = 1000) => { const [, set] = useState(0); useEffect(() => { if (!on) return; const i = setInterval(() => set(x => x + 1), ms); return () => clearInterval(i); }, [on, ms]); };
export const Elapsed = ({ task }) => { useTick(!!(task && task.timerStartedAt)); return task ? fmt(elapsed(task)) : null; };
// Stops a running timer and records the session, so time can be summed per day and week.
export const stopT = t => t.timerStartedAt
  ? { ...t, timeSpent: elapsed(t), timerStartedAt: null, sessions: [...(t.sessions || []), { s: t.timerStartedAt, e: Date.now() }] }
  : t;
export const overlap = (s, e, a, b) => Math.max(0, Math.min(e, b) - Math.max(s, a));
// Stops a timer at a given moment (when Tasks closed, or the last heartbeat after a hard shutdown).
export const stopAt = (t, end) => {
  if (!t.timerStartedAt) return t;
  const e = Math.max(t.timerStartedAt, Math.min(end, Date.now()));
  return { ...t, timeSpent: (t.timeSpent || 0) + (e - t.timerStartedAt), timerStartedAt: null, sessions: [...(t.sessions || []), { s: t.timerStartedAt, e }] };
};
export const trackedIn = (t, a, b) => (t.sessions || []).reduce((x, ss) => x + overlap(ss.s, ss.e, a, b), 0) + (t.timerStartedAt ? overlap(t.timerStartedAt, Date.now(), a, b) : 0);
export const fmtShort = ms => { const m = Math.floor(ms / 60000), h = Math.floor(m / 60); return h ? `${h}h ${m % 60}m` : `${m}m`; };
export const fmt = ms => { const s = Math.floor(ms / 1000); return `${Math.floor(s / 3600)}:${pad(Math.floor(s % 3600 / 60))}:${pad(s % 60)}`; };
export const dayDiff = iso => { const n = new Date(); n.setHours(0, 0, 0, 0); return Math.round((fromISO(iso) - n) / 864e5); };
export function due(t) {
  if (!t.deadline) return { text: 'No deadline', tone: 'muted' };
  const nice = fromISO(t.deadline).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  if (t.status === 'done') return { text: nice, tone: 'muted' };
  const d = dayDiff(t.deadline);
  if (d < 0) return { text: `${-d} ${d === -1 ? 'day' : 'days'} overdue`, tone: 'late' };
  if (d === 0) return { text: 'Due today', tone: 'soon' };
  if (d === 1) return { text: 'Tomorrow', tone: 'soon' };
  return { text: nice, tone: 'normal' };
}
export const dueCls = { muted: 'text-muted-foreground', late: 'text-destructive font-medium', soon: 'text-foreground font-medium', normal: 'text-foreground' };
