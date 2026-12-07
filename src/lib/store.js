/* Saving to disk and talking to the other Taskit windows.
   persist(name, data) is the only way data is written: it tells cloud sync, then asks the Rust side to
   write <name>.json in the data folder. storeFor('data', ws) gives the file name for a workspace.
   Also the log file (logWarn), the session file (timers left running) and the plural and danger helpers. */
import { invoke } from '@tauri-apps/api/core';
import { emit, listen } from '@tauri-apps/api/event';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { DEVICE_ID, cloudNote, cloudClaim, cloudSetLogger } from '../cloud.js';
import { norm } from './base.js';
import { toast } from '../components/ui.jsx';
import { personKey } from './people.js';

/* Local storage: everything is written as JSON files in the app's data folder on this computer.
   With cloud sync on, the main window also sends each change to Supabase (see cloud.js). */
const writers = {};
// While a backup is restored nothing may be saved over the restored files (0.20.3).
let savesFrozen = false;
export const setSavesFrozen = v => { savesFrozen = v; };
// Writes are gathered for a moment (0.20.3), so a burst of changes is turned into JSON and written
// once, not once per change. flushAll() writes anything still waiting straight away.
const WRITE_DELAY = 250;
// "Save as" is opened by the Rust side (0.20.3), which then only writes to the place chosen there.
export const saveDialog = ({ defaultPath, filters }) => invoke('pick_save', { name: defaultPath || '', filters: filters || [] });
/* The log file (0.20.3). Failures that used to disappear are written to logs/tasks.log in the data
   folder (Settings, "Log folder"), a few lines at a time. Logging never throws and never shows a message. */
const logBuf = []; let logTimer = null;
export function logWarn(what, e) {
  try {
    const detail = e ? String((e && (e.stack || e.message)) || e).split('\n').slice(0, 3).join(' | ') : '';
    logBuf.push(`${new Date().toISOString()} [${WINDOW_LABEL}] ${what}${detail ? ': ' + detail : ''}`);
    if (logBuf.length > 400) logBuf.splice(0, logBuf.length - 400);
    if (!logTimer) logTimer = setTimeout(() => { logTimer = null; invoke('log_lines', { lines: logBuf.splice(0) }).catch(() => {}); }, 2000);
  } catch (x) { /* nothing more can be done */ }
}
if (typeof window !== 'undefined') {
  window.addEventListener('error', ev => logWarn('Error', ev.error || ev.message));
  window.addEventListener('unhandledrejection', ev => logWarn('Unhandled', ev.reason));
}
cloudSetLogger(logWarn);
export function persist(name, obj) {
  if (savesFrozen) return;
  cloudNote(name, obj);
  const w = writers[name] || (writers[name] = { busy: false, next: undefined, timer: null });
  w.next = obj;
  if (w.busy || w.timer) return;
  w.timer = setTimeout(() => writeNow(name), WRITE_DELAY);
}
function writeNow(name) {
  const w = writers[name];
  if (!w) return;
  clearTimeout(w.timer); w.timer = null;
  if (w.busy || w.next === undefined) return;
  w.busy = true;
  (async () => {
    while (w.next !== undefined) {
      const content = JSON.stringify(w.next); w.next = undefined;
      try { await invoke('write_store', { name, content }); }
      catch (e) { logWarn('Could not save ' + name, e); toast.error('Couldn’t save your changes', String(e)); }
    }
    w.busy = false;
  })();
}
export const sleep = ms => new Promise(r => setTimeout(r, ms));
export async function flushAll() {
  Object.keys(writers).forEach(n => { if (writers[n].timer) writeNow(n); });
  while (Object.values(writers).some(w => w.busy || w.timer)) await sleep(30);
}

/* Timers never keep running while Tasks is closed. The main window writes a heartbeat to the
   `session` file every 30 seconds, so after a crash or a hard shutdown the timers that were
   still marked running stop at the last moment Tasks was known to be open. */
export const SESSION_START = Date.now();
export let sessionData = null, lastHeartbeat = 0; // lastHeartbeat: from before this launch
let sessionLoad = null;
export const loadSession = () => sessionLoad || (sessionLoad = invoke('read_store', { name: 'session' })
  .then(raw => { sessionData = { version: 1, ...(raw ? JSON.parse(raw) : {}) }; lastHeartbeat = sessionData.heartbeat || 0; return sessionData; })
  .catch(() => (sessionData = { version: 1 })));
export const saveSession = patch => { sessionData = { ...(sessionData || { version: 1 }), ...patch }; persist('session', sessionData); };
export const checkedWs = new Set(); // workspaces already checked for timers left running, this launch
// Set by the main window: stops all timers and remembers them before Tasks quits (also before an update installs).
export let beforeQuit = async () => {};
export const setBeforeQuit = f => { beforeQuit = f; };

/* Several windows can be open (the main one and tasks popped out on their own).
   Whenever one saves, it tells the others, which take over the new data. */
export const WINDOW_LABEL = (() => { try { return getCurrentWindow().label; } catch (e) { return 'main'; } })();
// A backup is being restored in the main window (0.20.3): task windows stop saving and close.
// Any other Taskit window getting focus tells the main window, which checks the cloud for changes (R-19).
if (WINDOW_LABEL !== 'main') window.addEventListener('focus', () => { emit('taskit-focus', { from: WINDOW_LABEL }).catch(() => {}); });
if (WINDOW_LABEL.startsWith('task-')) listen('tasks-restoring', () => { savesFrozen = true; getCurrentWindow().close().catch(() => {}); }).catch(() => {});
export const LABEL_DEFAULTS = { task: 'Task', status: 'Status', bucket: 'Bucket', platform: 'Platform', assignee: 'Assignee', deadline: 'Deadline', priority: 'Priority', time: 'Time' };
export const WS_LABELS = { marketing: { bucket: 'Campaign', platform: 'Channel' } };
export const ARCHIVE_DAYS_DEFAULT = 30;
export const TRASH_DAYS = 15;
export const storeFor = (base, ws) => (ws === 'product' ? base : `${base}-${ws}`);
// Destructive buttons (delete, remove, move to Trash) stay quiet and turn red when you point at them.
export const danger = 'hover:!text-destructive';
export const plural = w => (/s$/i.test(w) ? w : /[^aeiou]y$/i.test(w) ? w.slice(0, -1) + 'ies' : w + 's');

// Other windows hear about a workspace's latest data once per burst of changes, not after every change (0.20.3).
const windowNews = {};
export function tellWindows(event, ws, data) {
  const k = event + '|' + ws, n = windowNews[k] || (windowNews[k] = { data: null, timer: null });
  n.data = data;
  if (n.timer) return;
  n.timer = setTimeout(() => { n.timer = null; emit(event, { from: WINDOW_LABEL, ws, data: n.data }).catch(() => {}); }, WRITE_DELAY);
}
/* What every save stamps on a task (0.20.3: shared with the background workspaces): the time, when it was
   completed, who made it, when it joined its bucket, when its status changed, and which PC runs its timer. */
export function stampTask(t, prev, now) {
  let doneAt = null;
  if (t.status === 'done') doneAt = (prev && prev.status === 'done' && (prev.doneAt || t.doneAt)) || t.doneAt || now;
  const x = { ...t, updatedAt: now, doneAt };
  // Who made a task (0.20): members can delete only their own.
  if (!prev && !x.createdBy && personKey !== 'local') x.createdBy = personKey;
  // Remember when the task joined its bucket, so tasks added after a bucket starts can be told apart.
  // Clearing the bucket keeps the record, so picking the same bucket again doesn't count as new.
  const bk = norm(x.bucket), j = x.bucketJoin;
  if (bk && (!j || j.name !== bk) && !(!j && prev && norm(prev.bucket) === bk)) {
    x.bucketJoin = { name: bk, at: now };
    const was = j ? j.name : norm(prev && prev.bucket);
    if (was && x.addedReason && x.addedReason === (prev && prev.addedReason)) delete x.addedReason; // the reason was for the old bucket
  }
  // Remember when the status last changed, for "has been in [status] for [days]" automations (0.19.14).
  if (!prev || prev.status !== x.status || (prev.stage || '') !== (x.stage || '')) x.statusAt = now;
  else if (prev.statusAt && !x.statusAt) x.statusAt = prev.statusAt;
  // Remember which PC runs a timer, so closing one PC never stops a timer running on another.
  if (x.timerStartedAt && (!prev || prev.timerStartedAt !== x.timerStartedAt)) x.timerDevice = DEVICE_ID;
  else if (!x.timerStartedAt) delete x.timerDevice;
  return x;
}
// Archiving finished tasks and emptying the Trash is housekeeping for the whole team, so one PC does it
// per workspace per day (0.20.3): the first to claim the day in automation_runs. The others leave it,
// which ends the races and the duplicate conflict notices. Not syncing: this PC is the only one.
// A stored project or bucket. A bare name (very old data) or an entry without a name must not stop the app (0.20.3).
export const namedItem = x => (typeof x === 'string' && x.trim() ? { id: 'auto-' + x.trim().toLowerCase(), name: x.trim() } : x && typeof x === 'object' && typeof x.name === 'string' ? { ...x } : null);
// Ends the undo step in progress: what the workspace was before your edits, and after them.
export function closeStep(h) {
  clearTimeout(h.timer);
  h.past.push({ before: h.pending, after: h.last });
  if (h.past.length > 30) h.past.shift();
  h.future = []; h.pending = null;
}
const houseDay = {};
export async function houseTurn(ws) {
  const day = new Date().toISOString().slice(0, 10);
  if (houseDay[ws] === day) return true;
  const c = await cloudClaim('~house/' + ws, 'day@' + day, true);
  if (c) houseDay[ws] = day;
  return c; // true: this PC; false: another PC has today; null: couldn't ask yet
}
