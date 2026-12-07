// The Weekly report page: builds the text from this week's tasks, lets you edit lines, and copies it as text or Markdown.
import { useState, useEffect, useMemo } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { cn, MY, norm } from '../lib/base.js';
import { I } from '../components/icons.jsx';
import { Button, Input, Textarea, Card, DropdownMenu, AlertDialog, Switch, toast } from '../components/ui.jsx';
import { toISO, fromISO, startOfDay, addDays } from '../lib/dates.js';
import { S, newId, BS, bucketStatus, ADD_REASONS, NO_REASON, reasonOf, joinedAt, nDays, nTasks, fmtWorkDays, bucketScope, statusDef } from '../lib/model.jsx';
import { saveDialog, plural } from '../lib/store.js';
import { elapsed, trackedIn, fmtShort } from '../lib/tasks.jsx';
import { PageHead, PageBar, FilterTabs } from '../components/page.jsx';
import { ReasonBar } from './buckets/BucketsView.jsx';

/* =========================================================
   Weekly report: what was done this week, what's in progress, and next week's plan,
   grouped by bucket. Built from tasks and timers; every line can be edited, removed or added to,
   and the result is copied as text, Markdown or formatted for email. Edits are kept per week on this PC.
   ========================================================= */
const REPORT_SECTIONS = [
  { id: 'done', title: 'Done this week', pastTitle: 'Done that week', empty: 'Nothing was marked done in this week.' },
  { id: 'doing', title: 'In progress', empty: 'Nothing is in progress.' },
  { id: 'next', title: 'Next week', empty: 'No deadlines next week, and no bucket is planned to start.' },
];
const weekStart = offset => addDays(startOfDay(new Date()), -((new Date().getDay() + 6) % 7) + offset * 7);
const fmtMD = d => d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
const fmtRange = (a, b) => a.getMonth() === b.getMonth() ? `${fmtMD(a)} – ${b.getDate()}, ${b.getFullYear()}` : `${fmtMD(a)} – ${fmtMD(b)}, ${b.getFullYear()}`;
async function copyToClipboard(text, html) {
  try {
    if (html && window.ClipboardItem && navigator.clipboard && navigator.clipboard.write) {
      await navigator.clipboard.write([new ClipboardItem({ 'text/html': new Blob([html], { type: 'text/html' }), 'text/plain': new Blob([text], { type: 'text/plain' }) })]);
      return true;
    }
    await navigator.clipboard.writeText(text); return true;
  } catch (e) {
    try {
      const ta = document.createElement('textarea'); ta.value = text; ta.style.cssText = 'position:fixed;left:-9999px;opacity:0';
      document.body.appendChild(ta); ta.select(); const ok = document.execCommand('copy'); ta.remove(); return ok;
    } catch (e2) { return false; }
  }
}
// Builds the report's content from the tasks. Each item: { key, task, bucket, title, meta: [..] }.
function buildReport({ tasks, buckets, stages, start, includeTime, noun }) {
  const end = addDays(start, 7), nextEnd = addDays(start, 14);
  const S0 = +start, E0 = +end, todayISO = toISO(new Date());
  const live = tasks.filter(t => !t.inbox);
  const bmap = Object.fromEntries(buckets.map(b => [norm(b.name), b]));
  const due = iso => { const d = fromISO(iso); return iso < todayISO && +d < E0 ? `overdue since ${fmtMD(d)}` : `due ${fmtMD(d)}`; };
  const steps = t => { const c = t.checklist || []; if (!c.length) return []; const n = c.filter(x => x.done).length; return [`${Math.round(n / c.length * 100)}% done`, `${n} of ${c.length} steps`]; };
  // Done: marked done inside the week (tasks done before doneAt existed use their last change).
  const done = live.filter(t => t.status === 'done' && (t.doneAt || t.updatedAt || 0) >= S0 && (t.doneAt || t.updatedAt || 0) < E0)
    .sort((a, b) => (a.doneAt || a.updatedAt || 0) - (b.doneAt || b.updatedAt || 0))
    .map(t => ({ task: t, meta: [includeTime && elapsed(t) >= 60000 ? fmtShort(elapsed(t)) : null] }));
  // In progress: In progress or Blocked now, or not done but worked on (timer) during the week.
  const doing = live.filter(t => t.status !== 'done' && !t.archivedAt && (t.status === 'doing' || t.status === 'blocked' || trackedIn(t, S0, E0) >= 60000))
    .sort((a, b) => (S[a.status].i - S[b.status].i) || (a.deadline || '9999').localeCompare(b.deadline || '9999'))
    .map(t => {
      const st = statusDef(t, stages), wk = trackedIn(t, S0, E0);
      return { task: t, meta: [
        t.status === 'blocked' ? (st.builtin ? 'blocked' : `blocked: ${st.name}`) : t.status === 'todo' ? null : !st.builtin ? st.name : null,
        ...steps(t),
        includeTime && wk >= 60000 ? `${fmtShort(wk)} this week` : null,
        t.deadline ? due(t.deadline) : null,
      ] };
    });
  const taken = new Set(doing.map(x => x.task.id));
  // Next week: open tasks due by the end of next week (overdue ones too) that aren't already in progress.
  const nextEndISO = toISO(nextEnd);
  const next = live.filter(t => t.status !== 'done' && !t.archivedAt && !taken.has(t.id) && t.deadline && t.deadline < nextEndISO)
    .sort((a, b) => a.deadline.localeCompare(b.deadline))
    .map(t => ({ task: t, meta: [t.deadline ? due(t.deadline) : null] }));
  // The next bucket in sequence: any bucket planned to start next week, or else the first one planned after that.
  const nsISO = toISO(end);
  const planned = buckets.filter(b => bucketStatus(b) !== 'done' && b.start && b.start >= nsISO).sort((a, b) => a.start.localeCompare(b.start) || a.name.localeCompare(b.name));
  const nextBuckets = planned.filter(b => b.start < nextEndISO);
  if (!nextBuckets.length && planned[0]) nextBuckets.push(planned[0]);
  const listed = new Set([...taken, ...next.map(x => x.task.id)]);
  nextBuckets.forEach(b => live.filter(t => t.status !== 'done' && !t.archivedAt && norm(t.bucket) === norm(b.name) && !listed.has(t.id))
    .forEach(t => { listed.add(t.id); next.push({ task: t, meta: [t.deadline ? due(t.deadline) : null] }); }));
  const groupMeta = (name, sec) => {
    const b = bmap[norm(name)]; if (!b) return '';
    if (sec === 'next' && nextBuckets.includes(b)) return `starts ${fmtMD(fromISO(b.start))}${b.end ? `, ends ${fmtMD(fromISO(b.end))}` : ''}`;
    const ts = tasks.filter(t => norm(t.bucket) === norm(name)), d = ts.filter(t => t.status === 'done').length;
    return [ts.length ? `${d} of ${ts.length} done` : '', b.end ? `${b.end < todayISO && d < ts.length ? 'was due' : 'ends'} ${fmtMD(fromISO(b.end))}` : ''].filter(Boolean).join(', ');
  };
  const order = name => { const b = bmap[norm(name)]; return b && b.start ? b.start : '9999'; };
  const group = (items, sec) => {
    const m = new Map();
    items.forEach(x => { const k = norm(x.task.bucket); if (!m.has(k)) m.set(k, { key: k, name: k ? ((bmap[k] || {}).name || x.task.bucket.trim()) : '', items: [] }); m.get(k).items.push({ ...x, key: `${sec}:${x.task.id}`, meta: x.meta.filter(Boolean) }); });
    if (sec === 'next') nextBuckets.forEach(b => { const k = norm(b.name); if (!m.has(k)) m.set(k, { key: k, name: b.name, items: [] }); });
    return [...m.values()].map(g => ({ ...g, status: g.name && bmap[g.key] ? bucketStatus(bmap[g.key]) : null, meta: g.name ? groupMeta(g.name, sec) : '' }))
      .sort((a, b) => (!a.name) - (!b.name) || order(a.name).localeCompare(order(b.name)) || a.name.localeCompare(b.name));
  };
  const total = tasks.reduce((n, t) => n + trackedIn(t, S0, E0), 0);
  return { start, end, sections: { done: group(done, 'done'), doing: group(doing, 'doing'), next: group(next, 'next') }, total, nextStart: end, scope: buildScope({ tasks: live, buckets, S0, E0, includeTime, noun }) };
}
// Scope changes for the report: what was added to buckets already under way this week, how far
// their ends moved, and over every tracked bucket, which reason brings the most added work.
function buildScope({ tasks, buckets, S0, E0, includeTime, noun }) {
  const tracked = buckets.map(b => ({ b, sc: bucketScope(b, tasks) })).filter(x => x.sc && x.sc.started);
  const lower = (noun || 'Bucket').toLowerCase();
  const rshort = r => (r.n === 1 || r.id === 'none' ? r.short : plural(r.short));
  const reasonText = rs => rs.map(r => `${r.n} ${rshort(r)}`).join(', ');
  const lines = [];
  tracked.forEach(({ b, sc }) => {
    const wk = sc.added.filter(t => joinedAt(t) >= S0 && joinedAt(t) < E0);
    const movedWk = sc.moves.filter(m => m.at >= S0 && m.at < E0);
    const active = bucketStatus(b) !== 'done' && ((b.end || '') >= toISO(new Date(S0)) || sc.late);
    if (!wk.length && !movedWk.length && !(active && sc.added.length)) return;
    const parts = [];
    if (sc.added.length) parts.push(`${nTasks(sc.added.length)} added after it started${wk.length && wk.length !== sc.added.length ? ` (${wk.length} this week)` : wk.length ? ' (all this week)' : ''}: ${reasonText(sc.reasons)}`);
    if (includeTime && sc.time >= 60000) parts.push(`${fmtShort(sc.time)} spent on them${sc.total >= 60000 ? ` (${Math.round(sc.time / sc.total * 100)}% of its time)` : ''}${sc.need ? `, ${fmtWorkDays(sc.time)}` : ''}`);
    if (sc.slip > 0) parts.push(`ends ${fmtMD(fromISO(b.end))}, ${nDays(sc.slip)} later than the original ${fmtMD(fromISO(b.baseEnd))}${sc.moves.length > 1 ? ` (moved ${sc.moves.length} times)` : ''}`);
    else if (sc.late) parts.push(`past its end date (${fmtMD(fromISO(b.end))}) with ${nTasks(sc.open.length)} open`);
    else if (b.baseEnd && b.end) parts.push(`still ends ${fmtMD(fromISO(b.end))} as planned`);
    lines.push({ key: b.name, name: b.name, status: bucketStatus(b), text: parts.join('; '), warn: !!sc.warn, added: sc.added.length, week: wk.length, slip: sc.slip });
  });
  // The pattern, over every bucket that has started (done ones too).
  const added = tracked.flatMap(x => x.sc.added);
  const slipped = tracked.filter(x => x.sc.slip > 0);
  const by = [...ADD_REASONS, NO_REASON].map(r => {
    const ts = added.filter(t => reasonOf(t).id === r.id);
    return { ...r, n: ts.length, time: ts.reduce((n, t) => n + elapsed(t), 0), inSlipped: slipped.reduce((n, x) => n + x.sc.added.filter(t => reasonOf(t).id === r.id).length, 0) };
  }).filter(r => r.n);
  const named = by.filter(r => r.id !== 'none').sort((a, b) => b.inSlipped - a.inSlipped || b.n - a.n || b.time - a.time);
  let pattern = '';
  if (added.length) {
    const top = named[0];
    pattern = `Across ${tracked.length} ${tracked.length === 1 ? lower : plural(lower)}, ${nTasks(added.length)} ${added.length === 1 ? 'was' : 'were'} added after the start: ${by.slice().sort((a, b) => b.n - a.n).map(r => `${r.n} ${rshort(r)}${includeTime && r.time >= 60000 ? ` (${fmtShort(r.time)})` : ''}`).join(', ')}.`;
    if (slipped.length) pattern += ` ${slipped.length} of those ${plural(lower)} ended later than planned, by ${nDays(Math.round(slipped.reduce((n, x) => n + x.sc.slip, 0) / slipped.length))} on average.`;
    if (top && (top.inSlipped || top.n) && added.length >= 2) pattern += ` ${top.label === 'Other' ? 'Other reasons' : plural(top.label)} ${top.inSlipped ? `are behind most of the work added to ${plural(lower)} that slipped (${top.inSlipped} of ${slipped.reduce((n, x) => n + x.sc.added.length, 0)})` : `are the most common reason (${top.n} of ${added.length})`}.`;
  }
  const weekAdded = added.filter(t => joinedAt(t) >= S0 && joinedAt(t) < E0).length;
  return { lines, pattern, by, total: added.length, weekAdded, buckets: tracked.length };
}
const REPORT_EMPTY = { summary: '', hidden: [], titles: {}, notes: {}, extra: { done: [], doing: [], next: [] } };
function useReportEdits(ws, startISO) {
  const key = `tasks-report-${ws}-${startISO}`;
  const read = () => { try { const v = JSON.parse(localStorage.getItem(key)); return v ? { ...REPORT_EMPTY, ...v, extra: { ...REPORT_EMPTY.extra, ...(v.extra || {}) } } : REPORT_EMPTY; } catch (e) { return REPORT_EMPTY; } };
  const [state, setState] = useState(read);
  useEffect(() => { setState(read()); }, [key]);
  const set = fn => setState(cur => { const v = typeof fn === 'function' ? fn(cur) : fn; try { localStorage.setItem(key, JSON.stringify(v)); } catch (e) {} return v; });
  const reset = () => { try { localStorage.removeItem(key); } catch (e) {} setState(REPORT_EMPTY); };
  return [state, set, reset];
}
// Click to edit one line of text. Enter or leaving the field saves, Esc cancels.
function InlineEdit({ value, onSave, placeholder, className, multiline, autoEdit, onDone, label }) {
  const [edit, setEdit] = useState(!!autoEdit);
  const [v, setV] = useState(value);
  useEffect(() => { if (!edit) setV(value); }, [value, edit]);
  const done = commit => { setEdit(false); if (commit && v !== value) onSave(v); else setV(value); onDone && onDone(); };
  if (!edit) return (
    <button type="button" onClick={() => setEdit(true)} title="Click to edit" className={cn('min-w-0 rounded-sm text-left hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring', !value && 'text-muted-foreground', className)}>
      {value || placeholder}
    </button>
  );
  const P = { autoFocus: true, value: v, 'aria-label': label || placeholder, placeholder, onChange: e => setV(e.target.value), onBlur: () => done(true),
    onKeyDown: e => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); done(false); } if (e.key === 'Enter' && (!multiline || !e.shiftKey)) { e.preventDefault(); done(true); } } };
  return multiline
    ? <Textarea {...P} rows={2} className={cn('min-h-0 resize-none bg-background py-1 text-[13px]', className)} />
    : <Input {...P} className={cn('h-7 bg-background px-2 text-[13px]', className)} />;
}
function reportOutput(R, E, { title, includeTime, noun, includeScope }) {
  const sc = includeScope ? R.scope : null;
  const secs = REPORT_SECTIONS.map(s => {
    const groups = R.sections[s.id].map(g => ({ ...g, items: g.items.filter(x => !E.hidden.includes(x.key)).map(x => ({ text: E.titles[x.key] ?? (x.task.title || 'Untitled'), meta: x.meta, note: E.notes[x.key] || '' })) }))
      .filter(g => g.items.length || (s.id === 'next' && g.meta.startsWith('starts')));
    const extra = (E.extra[s.id] || []).filter(x => x.text.trim()).map(x => ({ text: x.text, meta: [], note: '' }));
    return { title: s.title, groups, extra };
  });
  const tail = x => x.meta.length ? ` (${x.meta.join(', ')})` : '';
  const gname = g => g.name || `No ${noun.toLowerCase()}`;
  const gTail = g => g.meta ? ` (${g.meta}${g.items.length ? '' : ', no tasks yet'})` : '';
  const timeLine = includeTime && R.total >= 60000 ? `Time tracked this week: ${fmtShort(R.total)}` : '';
  // Plain text
  const tx = [title, ''];
  if (E.summary.trim()) tx.push(E.summary.trim(), '');
  if (timeLine) tx.push(timeLine, '');
  secs.forEach(s => {
    tx.push(s.title.toUpperCase());
    if (!s.groups.length && !s.extra.length) tx.push('• Nothing to report');
    s.groups.forEach(g => { tx.push(`${gname(g)}${gTail(g)}`); g.items.forEach(x => { tx.push(`  • ${x.text}${tail(x)}`); if (x.note) x.note.split('\n').forEach(l => tx.push(`    ${l}`)); }); });
    s.extra.forEach(x => tx.push(`• ${x.text}`));
    tx.push('');
  });
  if (sc) {
    tx.push('SCOPE CHANGES');
    sc.lines.forEach(l => tx.push(`• ${l.name}: ${l.text}`));
    if (sc.pattern) tx.push(sc.pattern);
    tx.push('');
  }
  // Markdown
  const esc = s => s.replace(/([*_`[\]])/g, '\\$1');
  const md = [`## ${title}`, ''];
  if (E.summary.trim()) md.push(E.summary.trim(), '');
  if (timeLine) md.push(`_${timeLine}_`, '');
  secs.forEach(s => {
    md.push(`### ${s.title}`, '');
    if (!s.groups.length && !s.extra.length) md.push('- Nothing to report');
    s.groups.forEach(g => { md.push(`**${esc(gname(g))}**${gTail(g)}`, ''); g.items.forEach(x => { md.push(`- ${esc(x.text)}${tail(x)}`); if (x.note) x.note.split('\n').forEach(l => md.push(`  - ${esc(l)}`)); }); md.push(''); });
    s.extra.forEach(x => md.push(`- ${esc(x.text)}`));
    if (s.extra.length) md.push('');
  });
  if (sc) {
    md.push('### Scope changes', '');
    sc.lines.forEach(l => md.push(`- **${esc(l.name)}**: ${esc(l.text)}`));
    if (sc.lines.length) md.push('');
    if (sc.pattern) md.push(esc(sc.pattern), '');
  }
  // HTML (pastes with formatting into Outlook, Teams or Word)
  const h = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const li = x => `<li>${h(x.text)}${x.meta.length ? ` <span style="color:#6b7280">(${h(x.meta.join(', '))})</span>` : ''}${x.note ? `<br><span style="color:#374151">${h(x.note).replace(/\n/g, '<br>')}</span>` : ''}</li>`;
  let html = `<div style="font-family:Segoe UI,Arial,sans-serif;font-size:14px"><h2 style="margin:0 0 8px">${h(title)}</h2>`;
  if (E.summary.trim()) html += `<p>${h(E.summary.trim()).replace(/\n/g, '<br>')}</p>`;
  if (timeLine) html += `<p style="color:#6b7280">${h(timeLine)}</p>`;
  secs.forEach(s => {
    html += `<h3 style="margin:16px 0 4px">${h(s.title)}</h3>`;
    if (!s.groups.length && !s.extra.length) html += '<ul><li>Nothing to report</li></ul>';
    s.groups.forEach(g => { html += `<p style="margin:8px 0 2px"><b>${h(gname(g))}</b>${g.meta ? ` <span style="color:#6b7280">${h(gTail(g).trim())}</span>` : ''}</p><ul style="margin:0">${g.items.map(li).join('')}</ul>`; });
    if (s.extra.length) html += `<ul>${s.extra.map(li).join('')}</ul>`;
  });
  if (sc) {
    html += `<h3 style="margin:16px 0 4px">Scope changes</h3>`;
    if (sc.lines.length) html += `<ul style="margin:0">${sc.lines.map(l => `<li><b>${h(l.name)}</b>: ${h(l.text)}</li>`).join('')}</ul>`;
    if (sc.pattern) html += `<p style="margin:8px 0 0">${h(sc.pattern)}</p>`;
  }
  html += '</div>';
  return { text: tx.join('\n').trimEnd() + '\n', md: md.join('\n').replace(/\n{3,}/g, '\n\n').trimEnd() + '\n', html };
}
export function WeeklyReportView({ ws, wsName, tasks, buckets, stages, labels, onOpenTask, onOpenBucket }) {
  const [offset, setOffset] = useState(0);
  const [includeTime, setIncludeTimeRaw] = useState(() => { try { return localStorage.getItem('tasks-report-time') !== '0'; } catch (e) { return true; } });
  const setIncludeTime = v => { setIncludeTimeRaw(v); try { localStorage.setItem('tasks-report-time', v ? '1' : '0'); } catch (e) {} };
  const start = weekStart(offset), startISO = toISO(start);
  const [E, setE, resetE] = useReportEdits(ws, startISO);
  const [adding, setAdding] = useState(null);
  const noun = labels.bucket;
  const R = useMemo(() => buildReport({ tasks, buckets, stages, start, includeTime, noun }), [tasks, buckets, stages, startISO, includeTime, noun]);
  const [includeScope, setIncludeScopeRaw] = useState(() => { try { return localStorage.getItem('tasks-report-scope') !== '0'; } catch (e) { return true; } });
  const setIncludeScope = v => { setIncludeScopeRaw(v); try { localStorage.setItem('tasks-report-scope', v ? '1' : '0'); } catch (e) {} };
  const hasScope = R.scope.lines.length > 0 || !!R.scope.pattern;
  const range = fmtRange(R.start, addDays(R.end, -1));
  const title = `Weekly update: ${range}`;
  const edited = E.summary || E.hidden.length || Object.keys(E.titles).length || Object.keys(E.notes).length || Object.values(E.extra).some(l => l.length);
  const visible = id => R.sections[id].reduce((n, g) => n + g.items.filter(x => !E.hidden.includes(x.key)).length, 0) + E.extra[id].filter(x => x.text.trim()).length;
  const out = () => reportOutput(R, E, { title, includeTime, noun, includeScope: includeScope && hasScope });
  const copy = async kind => {
    const o = out();
    const ok = await copyToClipboard(kind === 'md' ? o.md : o.text, kind === 'rich' ? o.html : null);
    (ok ? toast : toast.error)(ok ? (kind === 'md' ? 'Copied as Markdown' : kind === 'rich' ? 'Copied with formatting' : 'Copied as text') : 'Couldn’t copy the report', ok ? (kind === 'rich' ? 'Paste it into an email, Teams or Word.' : 'Paste it wherever you send your update.') : undefined);
  };
  const saveMd = async () => {
    const dest = await saveDialog({ defaultPath: `Weekly update ${startISO}.md`, filters: [{ name: 'Markdown', extensions: ['md'] }, { name: 'Text', extensions: ['txt'] }] });
    if (!dest) return;
    const o = out();
    try { await invoke('write_text_file', { dest, content: /\.txt$/i.test(dest) ? o.text : o.md }); toast('Report saved', dest); } catch (e) { toast.error('Couldn’t save the report', String(e)); }
  };
  const hide = k => setE(x => ({ ...x, hidden: [...x.hidden, k] }));
  const unhide = sec => setE(x => ({ ...x, hidden: x.hidden.filter(k => !k.startsWith(sec + ':')) }));
  const setTitle = (k, v, orig) => setE(x => { const titles = { ...x.titles }; if (!v.trim() || v === orig) delete titles[k]; else titles[k] = v; return { ...x, titles }; });
  const setNote = (k, v) => setE(x => { const notes = { ...x.notes }; if (!v.trim()) delete notes[k]; else notes[k] = v; return { ...x, notes }; });
  const [noteOpen, setNoteOpen] = useState(null);
  const addExtra = (sec, text) => { if (!text.trim()) return; setE(x => ({ ...x, extra: { ...x.extra, [sec]: [...x.extra[sec], { id: newId(), text }] } })); };
  const setExtra = (sec, id, text) => setE(x => ({ ...x, extra: { ...x.extra, [sec]: text.trim() ? x.extra[sec].map(y => y.id === id ? { ...y, text } : y) : x.extra[sec].filter(y => y.id !== id) } }));
  const [askReset, setAskReset] = useState(false);
  const doReset = () => { setAskReset(false); resetE(); toast('Report rebuilt', 'Your edits for this week were removed.'); };
  const sub = `${range} · ${visible('done')} done, ${visible('doing')} in progress, ${visible('next')} planned${includeTime && R.total >= 60000 ? ` · ${fmtShort(R.total)} tracked` : ''}`;
  return (
    <div className="mx-auto max-w-[920px]">
      <PageHead title="Weekly report" sub={sub} />
      <PageBar>
        <FilterTabs label="Week" value={offset === 0 ? 'w0' : offset === -1 ? 'w1' : 'other'} onChange={v => setOffset(v === 'w0' ? 0 : -1)}
          items={[{ id: 'w0', label: 'This week' }, { id: 'w1', label: 'Last week' }]} />
        <div className="flex items-center">
          <Button variant="ghost" size="icon-sm" aria-label="Previous week" title="Previous week" onClick={() => setOffset(o => o - 1)}><I.left /></Button>
          <span className="min-w-[9.5rem] text-center text-xs font-medium">{range}</span>
          <Button variant="ghost" size="icon-sm" aria-label="Next week" title="Next week" disabled={offset >= 0} onClick={() => setOffset(o => Math.min(0, o + 1))}><I.right /></Button>
        </div>
        <div className="ml-auto flex items-center gap-2">
          <label className="flex items-center gap-2 text-xs text-muted-foreground"><Switch checked={includeTime} onChange={setIncludeTime} label="Include time" />Time</label>
          {edited ? <Button variant="ghost" size="sm" className="h-8 text-muted-foreground" onClick={() => setAskReset(true)} title="Remove your edits and rebuild the report from your tasks"><I.reset />Reset</Button> : null}
          <DropdownMenu align="end" trigger={p => <Button {...p} size="sm" className="h-8 shadow-none"><I.copy />Copy<I.down className="size-3" /></Button>}
            items={[
              { label: 'Copy for email or Teams', icon: <I.copy />, onSelect: () => copy('rich') },
              { label: 'Copy as text', icon: <I.file />, onSelect: () => copy('text') },
              { label: 'Copy as Markdown', icon: <I.listCheck />, onSelect: () => copy('md') },
              'sep',
              { label: 'Save as file…', icon: <I.download />, onSelect: saveMd },
            ]} />
        </div>
      </PageBar>
      <Card className="mt-3 px-5 py-5 sm:px-7">
        <div className="text-base font-semibold tracking-tight">{title}</div>
        <div className="mt-0.5 text-xs text-muted-foreground">{wsName}{includeTime && R.total >= 60000 ? ` · Time tracked this week: ${fmtShort(R.total)}` : ''}</div>
        <InlineEdit multiline value={E.summary} onSave={v => setE(x => ({ ...x, summary: v }))} placeholder="Add a short summary for your product owner (optional)" label="Summary"
          className="mt-3 block w-full px-1 py-1 text-sm leading-relaxed whitespace-pre-wrap" />
        {REPORT_SECTIONS.map(s => {
          const groups = R.sections[s.id], hiddenN = groups.reduce((n, g) => n + g.items.filter(x => E.hidden.includes(x.key)).length, 0);
          const shown = groups.map(g => ({ ...g, items: g.items.filter(x => !E.hidden.includes(x.key)) })).filter(g => g.items.length || (s.id === 'next' && g.meta.startsWith('starts')));
          const tone = s.id === 'done' ? 'bg-emerald-500' : s.id === 'doing' ? 'bg-blue-500' : 'bg-violet-500';
          return (
            <section key={s.id} aria-label={s.title} className="mt-6">
              <div className="flex items-center gap-2 border-b pb-1.5">
                <span className={cn('size-2 rounded-full', tone)} />
                <h2 className="text-sm font-semibold">{offset < 0 && s.pastTitle ? s.pastTitle : s.title}</h2>
                <span className="tnum text-xs text-muted-foreground">{visible(s.id)}</span>
                {s.id === 'next' && <span className="text-xs text-muted-foreground">{fmtRange(R.nextStart, addDays(R.nextStart, 6))}</span>}
                {hiddenN > 0 && <button type="button" onClick={() => unhide(s.id)} className="ml-auto text-xs text-muted-foreground underline-offset-4 hover:text-foreground hover:underline">{hiddenN} removed · Show again</button>}
              </div>
              {!shown.length && !E.extra[s.id].length && <p className="mt-2 px-1 text-sm text-muted-foreground">{s.empty}</p>}
              {shown.map(g => (
                <div key={g.key || '_none'} className="mt-3">
                  <div className="flex min-w-0 items-baseline gap-2 px-1">
                    {g.name ? (
                      <button type="button" onClick={() => onOpenBucket(g.name)} className="flex min-w-0 items-center gap-1.5 text-[13px] font-medium underline-offset-4 hover:underline" title={`Open ${noun.toLowerCase()}`}>
                        {g.status && <span className={cn('size-2 shrink-0 rounded-full', BS[g.status].dot)} />}<span className="truncate">{g.name}</span>
                      </button>
                    ) : <span className="text-[13px] font-medium text-muted-foreground">No {noun.toLowerCase()}</span>}
                    {g.meta && <span className="truncate text-xs text-muted-foreground">{g.meta}</span>}
                  </div>
                  <ul className="mt-1">
                    {!g.items.length && <li className="py-1 pl-6 text-[13px] text-muted-foreground">No tasks yet</li>}
                    {g.items.map(x => {
                      const orig = x.task.title || 'Untitled', note = E.notes[x.key];
                      return (
                        <li key={x.key} className="group rounded-md px-1 hover:bg-muted/30">
                          <div className="flex min-h-7 items-start gap-2 py-0.5">
                            <span className="mt-[11px] size-1 shrink-0 rounded-full bg-muted-foreground/60" />
                            <div className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-2">
                              <InlineEdit value={E.titles[x.key] ?? orig} onSave={v => setTitle(x.key, v, orig)} label="Edit line" className="px-1 py-0.5 text-[13px] leading-5" />
                              {x.meta.length > 0 && <span className="text-xs text-muted-foreground">{x.meta.join(' · ')}</span>}
                            </div>
                            <div className="flex shrink-0 items-center opacity-0 transition-opacity focus-within:opacity-100 group-hover:opacity-100">
                              <Button variant="ghost" size="icon-sm" className="size-6" aria-label="Add a note" title="Add a note" onClick={() => setNoteOpen(x.key)}><I.pencil className="size-3.5" /></Button>
                              <Button variant="ghost" size="icon-sm" className="size-6" aria-label="Open task" title="Open task" onClick={() => onOpenTask(x.task.id)}><I.external className="size-3.5" /></Button>
                              <Button variant="ghost" size="icon-sm" className="size-6" aria-label="Remove from report" title="Remove from report" onClick={() => hide(x.key)}><I.x className="size-3.5" /></Button>
                            </div>
                          </div>
                          {(note || noteOpen === x.key) && (
                            <div className="pb-1.5 pl-[18px] pr-2">
                              <InlineEdit multiline autoEdit={noteOpen === x.key && !note} onDone={() => setNoteOpen(null)} value={note || ''} onSave={v => setNote(x.key, v)} placeholder="Add a note" label="Note"
                                className="block w-full px-1 py-0.5 text-xs leading-5 text-muted-foreground whitespace-pre-wrap" />
                            </div>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                </div>
              ))}
              {E.extra[s.id].length > 0 && (
                <ul className="mt-3">
                  {E.extra[s.id].map(x => (
                    <li key={x.id} className="flex min-h-8 items-start gap-2 rounded-md px-1 py-1 hover:bg-muted/30">
                      <span className="mt-[11px] size-1 shrink-0 rounded-full bg-muted-foreground/60" />
                      <InlineEdit value={x.text} onSave={v => setExtra(s.id, x.id, v)} label="Edit line" className="px-1 py-0.5 text-[13px] leading-5" />
                    </li>
                  ))}
                </ul>
              )}
              <div className="mt-1 pl-1">
                {adding === s.id
                  ? <div className="pl-3"><InlineEdit autoEdit value="" placeholder="Type a line and press Enter" label={`Add a line to ${s.title}`} onSave={v => addExtra(s.id, v)} onDone={() => setAdding(null)} className="w-full" /></div>
                  : <button type="button" onClick={() => setAdding(s.id)} className="inline-flex items-center gap-1.5 rounded-sm px-1 py-1 text-xs text-muted-foreground hover:text-foreground"><I.plus className="size-3.5" />Add a line</button>}
              </div>
            </section>
          );
        })}
        {hasScope && (
          <section aria-label="Scope changes" className={cn('mt-6', !includeScope && 'opacity-60')}>
            <div className="flex items-center gap-2 border-b pb-1.5">
              <span className="size-2 rounded-full bg-amber-500" />
              <h2 className="text-sm font-semibold">Scope changes</h2>
              {R.scope.weekAdded > 0 && <span className="tnum text-xs text-muted-foreground">{R.scope.weekAdded} added {offset < 0 ? 'that' : 'this'} week</span>}
              <label className="ml-auto flex items-center gap-2 text-xs text-muted-foreground" title="Include scope changes when you copy or save the report"><Switch checked={includeScope} onChange={setIncludeScope} label="Include scope changes" />In the report</label>
            </div>
            <ul className="mt-2">
              {R.scope.lines.map(l => (
                <li key={l.key} className="flex items-start gap-2 rounded-md px-1 py-1">
                  {l.warn ? <I.alert className="mt-[3px] size-3.5 shrink-0 text-amber-600 dark:text-amber-400" /> : <span className={cn('mt-[7px] size-2 shrink-0 rounded-full', BS[l.status].dot)} />}
                  <div className="min-w-0 text-[13px] leading-5">
                    <button type="button" onClick={() => onOpenBucket(l.name, true)} className="font-medium underline-offset-4 hover:underline" title={`Open ${noun.toLowerCase()}`}>{l.name}</button>
                    <span className="text-muted-foreground">: {l.text}</span>
                  </div>
                </li>
              ))}
            </ul>
            {R.scope.pattern && (
              <div className="mt-2 rounded-lg border bg-muted/30 px-3 py-2.5 ui-inset">
                <div className="mb-1.5 flex items-center gap-1.5 text-xs font-medium text-muted-foreground"><I.trendUp className="size-3.5" />Pattern</div>
                <ReasonBar reasons={R.scope.by} total={R.scope.total} />
                <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground">
                  {R.scope.by.slice().sort((a, b) => b.n - a.n).map(r => <span key={r.id} className="inline-flex items-center gap-1.5"><span className={cn('size-2 rounded-full', r.dot)} />{r.label} <span className="tnum font-medium text-foreground">{r.n}</span></span>)}
                </div>
                <p className="mt-2 text-[13px] leading-5">{R.scope.pattern}</p>
              </div>
            )}
          </section>
        )}
      </Card>
      <AlertDialog open={askReset} title="Reset this week’s report?" description="Your summary, notes, changed lines, added lines and removed lines for this week are cleared, and the report is rebuilt from your tasks." confirmLabel="Reset" onConfirm={doReset} onCancel={() => setAskReset(false)} />
      <p className="mt-2 text-xs text-muted-foreground">Built from your tasks and timers. Click any line to change it, hover a line to add a note or remove it. Your edits are kept for each week on {MY}; Reset rebuilds the report.</p>
    </div>
  );
}
