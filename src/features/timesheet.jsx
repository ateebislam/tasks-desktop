// The Timesheet page: time per day or week, editing a cell and adding time by hand.
import { useState, useEffect, useRef } from 'react';
import { cn } from '../lib/base.js';
import { I } from '../components/icons.jsx';
import { Button, Input, Field, Card, useDismiss, Floating, DropdownMenu, Select, DatePicker, Dialog } from '../components/ui.jsx';
import { toISO, fromISO, startOfDay, addDays } from '../lib/dates.js';
import { STATUS_COLORS, statusDef } from '../lib/model.jsx';
import { danger } from '../lib/store.js';
import { overlap, fmtShort } from '../lib/tasks.jsx';
import { PageHead, PageBar, FilterTabs } from '../components/page.jsx';

/* Timesheet: tracked time per day (or per week for a month), grouped how you like. */
export const fmtHM = ms => { const m = Math.round(ms / 60000); return m ? `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}` : ''; };
function timesheetRange(unit, offset) {
  const today = startOfDay(new Date());
  if (unit === 'week') {
    const mon = addDays(today, -((today.getDay() + 6) % 7) + offset * 7);
    return { start: mon, end: addDays(mon, 7), cols: Array.from({ length: 7 }, (_, i) => { const d = addDays(mon, i); return { s: +d, e: +addDays(d, 1), label: d.toLocaleDateString(undefined, { weekday: 'short' }), sub: String(d.getDate()) }; }) };
  }
  const first = new Date(today.getFullYear(), today.getMonth() + offset, 1), next = new Date(first.getFullYear(), first.getMonth() + 1, 1);
  const cols = []; let c = first;
  while (c < next) { const wEnd = addDays(c, 7 - ((c.getDay() + 6) % 7)); const e = wEnd < next ? wEnd : next; cols.push({ s: +c, e: +e, label: `${c.getDate()}–${addDays(e, -1).getDate()}`, sub: c.toLocaleDateString(undefined, { month: 'short' }) }); c = e; }
  return { start: first, end: next, cols };
}
export function TimesheetView({ tasks, stages, labels, onAddTime, onDeleteSession, onOpenTask, onExportCsv, onPrint }) {
  const [unit, setUnit] = useState('week');
  const [offset, setOffset] = useState(0);
  const [group, setGroup] = useState('task');
  const [cell, setCell] = useState(null);
  const now = Date.now();
  const R = timesheetRange(unit, offset);
  const sessionsOf = t => [...(t.sessions || []), ...(t.timerStartedAt ? [{ s: t.timerStartedAt, e: now, running: true }] : [])];
  const keyOf = t => group === 'task' ? t.id : group === 'bucket' ? (t.bucket || '') : group === 'platform' ? (t.project || '') : (t.assignee || '');
  const nameOf = (k, t) => group === 'task' ? (t.title || 'Untitled') : k || (group === 'bucket' ? `No ${labels.bucket.toLowerCase()}` : group === 'platform' ? `No ${labels.platform.toLowerCase()}` : 'Unassigned');
  const rows = new Map();
  tasks.forEach(t => {
    const ss = sessionsOf(t); if (!ss.length) return;
    const vals = R.cols.map(c => ss.reduce((n, x) => n + overlap(x.s, x.e, c.s, c.e), 0));
    const total = vals.reduce((a, b) => a + b, 0); if (!total) return;
    const k = keyOf(t);
    if (!rows.has(k)) rows.set(k, { key: k, name: nameOf(k, t), task: group === 'task' ? t : null, vals: R.cols.map(() => 0), total: 0 });
    const r = rows.get(k); vals.forEach((v, i) => { r.vals[i] += v; }); r.total += total;
  });
  const list = [...rows.values()].sort((a, b) => b.total - a.total);
  const colTotals = R.cols.map((_, i) => list.reduce((n, r) => n + r.vals[i], 0));
  const grand = colTotals.reduce((a, b) => a + b, 0);
  const undated = tasks.reduce((n, t) => n + Math.max(0, (t.timeSpent || 0) - (t.sessions || []).reduce((a, x) => a + (x.e - x.s), 0)), 0);
  const label = unit === 'week' ? `${R.start.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })} – ${addDays(R.end, -1).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })}`
    : R.start.toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
  const preset = unit === 'week' && offset === 0 ? 'w0' : unit === 'week' && offset === -1 ? 'w1' : unit === 'month' && offset === 0 ? 'm0' : unit === 'month' && offset === -1 ? 'm1' : 'custom';
  const groupLabel = { task: labels.task, bucket: labels.bucket, platform: labels.platform, person: labels.assignee }[group];
  const exportData = { title: `Timesheet, ${label}`, cols: R.cols.map(c => `${c.label} ${c.sub}`.trim()), groupLabel, rows: list.map(r => ({ name: r.name, vals: r.vals, total: r.total })), colTotals, grand };
  return (
    <div>
      <PageHead title="Timesheet" sub={`${label}, ${fmtShort(grand)} tracked`} />
      <PageBar>
        <FilterTabs label="Period" value={preset} onChange={v => { if (v === 'w0') { setUnit('week'); setOffset(0); } if (v === 'w1') { setUnit('week'); setOffset(-1); } if (v === 'm0') { setUnit('month'); setOffset(0); } if (v === 'm1') { setUnit('month'); setOffset(-1); } }}
          items={[{ id: 'w0', label: 'This week' }, { id: 'w1', label: 'Last week' }, { id: 'm0', label: 'This month' }, { id: 'm1', label: 'Last month' }]} />
        <div className="ml-auto flex items-center gap-1.5">
          <div className="flex items-center">
            <Button variant="ghost" size="icon-sm" aria-label={unit === 'week' ? 'Previous week' : 'Previous month'} title={unit === 'week' ? 'Previous week' : 'Previous month'} onClick={() => setOffset(o => o - 1)}><I.left /></Button>
            <span className="min-w-[9.5rem] text-center text-xs font-medium">{label}</span>
            <Button variant="ghost" size="icon-sm" aria-label={unit === 'week' ? 'Next week' : 'Next month'} title={unit === 'week' ? 'Next week' : 'Next month'} onClick={() => setOffset(o => o + 1)}><I.right /></Button>
          </div>
          <Select variant="chip" label="Group by" value={group} onChange={setGroup} searchable={false} icon={<I.rows className="size-3.5 shrink-0" />} renderValue={o => <span>By {o.label.toLowerCase()}</span>}
            options={[{ value: 'task', label: labels.task }, { value: 'bucket', label: labels.bucket }, { value: 'platform', label: labels.platform }, { value: 'person', label: labels.assignee }]} />
          <DropdownMenu align="end" trigger={p => <Button {...p} variant="outline" size="sm" className="h-8 bg-card shadow-none"><I.download />Export<I.down className="size-3" /></Button>}
            items={[{ label: 'CSV for Excel…', icon: <I.table />, onSelect: () => onExportCsv(exportData) }, { label: 'Print or save as PDF…', icon: <I.file />, onSelect: () => onPrint(exportData) }]} />
        </div>
      </PageBar>
      <Card className="mt-3 overflow-x-auto">
        <table className="w-full min-w-[720px] border-collapse text-[13px]">
          <thead>
            <tr className="border-b text-xs text-muted-foreground">
              <th className="h-10 px-3 text-left font-normal">{groupLabel}</th>
              {R.cols.map(c => (
                <th key={c.s} className={cn('h-10 w-[84px] px-2 text-right font-normal', startOfDay(new Date()).getTime() >= c.s && startOfDay(new Date()).getTime() < c.e && unit === 'week' && 'text-foreground')}>
                  <div>{c.label}</div><div className="text-[11px] opacity-70">{c.sub}</div>
                </th>
              ))}
              <th className="h-10 w-[90px] px-3 text-right font-medium text-foreground">Total</th>
            </tr>
          </thead>
          <tbody>
            {list.length === 0 && <tr><td colSpan={R.cols.length + 2} className="px-3 py-10 text-center text-sm text-muted-foreground">No time tracked in this period. Start a timer on a task, or use Add time.</td></tr>}
            {list.map(r => (
              <tr key={r.key || '_none'} className="border-b last:border-0 hover:bg-muted/40">
                <td className="h-9 max-w-0 px-3">
                  {r.task ? (
                    <button type="button" onClick={() => onOpenTask(r.task.id)} className="flex max-w-full items-center gap-2 text-left hover:underline underline-offset-4">
                      <span className={cn('size-2 shrink-0 rounded-full', STATUS_COLORS[statusDef(r.task, stages).color])} /><span className="truncate">{r.name}</span>
                    </button>
                  ) : <span className="block truncate">{r.name}</span>}
                </td>
                {r.vals.map((v, i) => (
                  <td key={i} className="h-9 p-0 text-right">
                    {r.task ? (
                      <button type="button" onClick={e => setCell({ task: r.task, col: R.cols[i], el: e.currentTarget })}
                        className={cn('tnum h-9 w-full px-2 text-right hover:bg-muted/70', !v && 'text-muted-foreground/40')}>{fmtHM(v) || '·'}</button>
                    ) : <span className={cn('tnum block px-2', !v && 'text-muted-foreground/40')}>{fmtHM(v) || '·'}</span>}
                  </td>
                ))}
                <td className="tnum h-9 px-3 text-right font-medium">{fmtHM(r.total)}</td>
              </tr>
            ))}
          </tbody>
          {list.length > 0 && (
            <tfoot>
              <tr className="border-t bg-muted/40 text-xs">
                <td className="h-9 px-3 font-medium">Total</td>
                {colTotals.map((v, i) => <td key={i} className="tnum px-2 text-right">{fmtHM(v)}</td>)}
                <td className="tnum px-3 text-right text-sm font-semibold">{fmtHM(grand)}</td>
              </tr>
            </tfoot>
          )}
        </table>
      </Card>
      <p className="mt-2 text-xs text-muted-foreground">Times are hours:minutes. Click a cell to see or remove its time entries.{undated > 60000 ? ` ${fmtShort(undated)} tracked before daily records began isn’t dated, so it isn’t shown here.` : ''}</p>
      {cell && <TimeCellPopover cell={cell} onClose={() => setCell(null)} onDelete={(t, x) => { onDeleteSession(t, x); }} onAdd={() => { const c = cell; setCell(null); onAddTime({ taskId: c.task.id, date: toISO(new Date(c.col.s)) }); }} />}
    </div>
  );
}
function TimeCellPopover({ cell, onClose, onDelete, onAdd }) {
  const a = useRef(cell.el), p = useRef(null);
  useDismiss(true, v => { if (!v) onClose(); }, [a, p]);
  const now = Date.now();
  const list = [...(cell.task.sessions || []), ...(cell.task.timerStartedAt ? [{ s: cell.task.timerStartedAt, e: now, running: true }] : [])]
    .filter(x => overlap(x.s, x.e, cell.col.s, cell.col.e) > 0).sort((x, y) => x.s - y.s);
  const hm = ms => new Date(ms).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
  return (
    <Floating anchorRef={a} panelRef={p} open className="w-72 p-1">
      <div className="px-2 pb-1 pt-1.5 text-xs font-medium text-muted-foreground">{cell.task.title || 'Untitled'}</div>
      {list.length === 0 && <div className="px-2 py-2 text-sm text-muted-foreground">No time here yet.</div>}
      {list.map((x, i) => (
        <div key={i} className="group flex h-8 items-center gap-2 rounded-sm px-2 text-sm hover:bg-accent">
          <span className="tnum flex-1">{new Date(x.s).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric' })}, {hm(x.s)}–{x.running ? 'now' : hm(x.e)}</span>
          {x.manual && <span className="text-[10px] text-muted-foreground">added</span>}
          <span className="tnum text-xs text-muted-foreground">{fmtShort(x.e - x.s)}</span>
          {!x.running && <button type="button" aria-label="Remove this entry" title="Remove" onClick={() => onDelete(cell.task, x)} className={cn("flex size-6 items-center justify-center rounded opacity-0 hover:bg-muted group-hover:opacity-100", danger)}><I.trash className="size-3.5" /></button>}
        </div>
      ))}
      <div className="mx-1 my-1 h-px bg-border" />
      <button type="button" onClick={onAdd} className="flex h-8 w-full items-center gap-2 rounded-sm px-2 text-left text-sm text-muted-foreground hover:bg-accent hover:text-foreground"><I.plus className="size-3.5" />Add time on this day</button>
    </Floating>
  );
}
export function AddTimeDialog({ init, tasks, onClose, onSave }) {
  const [taskId, setTaskId] = useState('');
  const [date, setDate] = useState('');
  const [start, setStart] = useState('09:00');
  const [h, setH] = useState('1'), [m, setM] = useState('0');
  useEffect(() => { if (init) { setTaskId(init.taskId || ''); setDate(init.date || toISO(new Date())); setStart('09:00'); setH('1'); setM('0'); } }, [init]);
  if (!init) return null;
  const dur = (Number(h) || 0) * 3600e3 + (Number(m) || 0) * 60e3;
  const ok = taskId && date && dur > 0;
  return (
    <Dialog open onClose={onClose} title="Add time" description="For time you worked but didn’t track with the timer." className="max-w-md"
      footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button disabled={!ok} onClick={() => { const [hh, mm] = start.split(':').map(Number); const s0 = fromISO(date); s0.setHours(hh || 0, mm || 0, 0, 0); onSave(taskId, +s0, +s0 + dur); }}>Add {fmtShort(dur) || ''}</Button></>}>
      <div className="grid gap-4">
        <Field label="Task" htmlFor="at-task">
          <Select id="at-task" value={taskId} onChange={setTaskId} placeholder="Choose a task…" options={tasks.slice().sort((a, b) => b.createdAt - a.createdAt).map(t => ({ value: t.id, label: t.title || 'Untitled', group: t.status === 'done' ? 'Complete' : 'Open' }))} />
        </Field>
        <div className="grid grid-cols-2 gap-4">
          <Field label="Day" htmlFor="at-day"><DatePicker id="at-day" value={date} onChange={setDate} /></Field>
          <Field label="Started at" htmlFor="at-start"><Input id="at-start" type="time" value={start} onChange={e => setStart(e.target.value)} /></Field>
        </div>
        <div className="grid grid-cols-2 gap-4">
          <Field label="Hours" htmlFor="at-h"><Input id="at-h" type="number" min="0" max="24" value={h} onChange={e => setH(e.target.value)} /></Field>
          <Field label="Minutes" htmlFor="at-m"><Input id="at-m" type="number" min="0" max="59" step="5" value={m} onChange={e => setM(e.target.value)} /></Field>
        </div>
      </div>
    </Dialog>
  );
}
