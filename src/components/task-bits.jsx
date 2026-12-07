// Small task pieces used on several screens: the status and priority pills, relative times, deadline locks, notes. TABLE_COLS lists the task table columns.
import { cn } from '../lib/base.js';
import { Button, Calendar } from './ui.jsx';
import { toISO, fromISO, fmtDay } from '../lib/dates.js';
import { S, P, STATUS_HEX, BUILTIN_COLOR, statusDef } from '../lib/model.jsx';

// Priority reads by shape, not color: 3 bars for High, 2 for Medium, 1 for Low.
// Only High gets color, so urgent work stands out and Medium never looks like "To do".
const PriorityBars = ({ priority, className }) => {
  const n = { high: 3, normal: 2, low: 1 }[priority || 'normal'];
  return (
    <svg viewBox="0 0 12 12" aria-hidden="true" className={cn('size-2.5 shrink-0', className)}>
      {[0, 1, 2].map(i => <rect key={i} x={1 + i * 3.75} y={8 - i * 3} width="2.5" height={3 + i * 3} rx="0.75" fill="currentColor" opacity={i < n ? 1 : 0.25} />)}
    </svg>
  );
};
// Only High is filled; Medium and Low stay outlined like the other tags.
const PRI_CHIP = {
  high: 'border border-transparent bg-red-500/15 text-red-700 dark:bg-red-500/20 dark:text-red-300 font-medium',
  normal: 'border ui-fill text-foreground/80',
  low: 'border ui-fill text-muted-foreground',
};
export const PriorityPill = ({ priority, className }) => (
  <span className={cn('inline-flex h-5 items-center gap-1 whitespace-nowrap rounded-md px-1.5 text-xs', PRI_CHIP[priority || 'normal'], className)}>
    <PriorityBars priority={priority} />{P[priority || 'normal'].label}
  </span>
);
/* Table columns: standard widths and the narrowest each can be. The Task column takes the rest. */
export const TABLE_COLS = [
  { key: 'task', min: 200, icon: 'task' },
  { key: 'status', w: 150, min: 90 },
  { key: 'bucket', w: 150, min: 90 },
  { key: 'assignee', w: 140, min: 90 },
  { key: 'deadline', w: 112, min: 80 },
  { key: 'priority', w: 92, min: 72 },
  { key: 'time', w: 96, min: 80 },
];
// Status keeps the outlined chip; its text takes the status color (mixed toward the text color so
// it stays readable in light and dark), so it no longer looks like the platform and bucket tags.
const StatusPill = ({ status, label, color, className }) => {
  const st = S[status] || S.todo;
  const hex = STATUS_HEX[color || BUILTIN_COLOR[st.id]] || STATUS_HEX.gray;
  return (
    <span className={cn('inline-flex h-5 max-w-full items-center gap-1.5 whitespace-nowrap rounded-md border px-1.5 text-xs font-medium ui-fill', className)}
      style={{ color: `color-mix(in srgb, ${hex} 78%, hsl(var(--foreground)))` }}>
      <span className="size-1.5 shrink-0 rounded-full" style={{ background: hex }} /><span className="truncate">{label || st.label}</span>
    </span>
  );
};
export const DefPill = ({ def, className }) => <StatusPill status={def.group} label={def.name || '…'} color={def.color} className={className} />;
export const stageOf = (t, stages) => { const d = statusDef(t, stages); return d && !d.builtin ? d : null; };
export const statusLabel = (t, stages) => statusDef(t, stages).name;
export const relTime = ms => {
  if (!ms) return '';
  const m = Math.round((Date.now() - ms) / 60000);
  if (m < 1) return 'Just now';
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  const d0 = new Date(); d0.setHours(0, 0, 0, 0);
  if (ms >= d0.getTime()) return `${h} ${h === 1 ? 'hour' : 'hours'} ago`;
  if (ms >= d0.getTime() - 864e5) return 'Yesterday';
  return fmtDay(ms);
};

/* ---------- Inline cell editing ---------- */
// Opens under a table cell. Lists show values exactly as they appear in the row,
// and typing a name that doesn't exist yet offers to create it.
/* A task in a bucket with a timeline is due when the timeline ends, by default. You can pick an earlier
   date, never a later one. A task that follows the bucket moves with the timeline. */
export const dueDate = iso => fromISO(iso).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
export const lockText = (lock, noun, own) => own
  ? `Earlier than the ${lock.name} end (${dueDate(lock.end)}). It can't be later than that.`
  : `From the ${lock.name} timeline. It moves when the ${noun.toLowerCase()}'s dates change. You can pick an earlier date.`;
export const lockNote = lock => `${lock.name} ends ${dueDate(lock.end)}. Pick that day or earlier. Later days are greyed out.`;
export function BucketDeadline({ task, lock, noun = 'Bucket', onSet }) {
  const today = toISO(new Date()), tmr = (() => { const d = new Date(); d.setDate(d.getDate() + 1); return toISO(d); })();
  return (
    <div data-bucket-deadline="">
      <div className="max-w-[17rem] border-b px-3 py-2 text-xs leading-relaxed text-muted-foreground"><span className="font-medium text-foreground">{lock.name} ends {dueDate(lock.end)}.</span> Pick that day or earlier. Later days are greyed out.</div>
      <Calendar selected={task.deadline} max={lock.end} onSelect={v => onSet(v)} />
      <div className="flex gap-1 border-t p-1">
        <Button size="sm" variant="ghost" className="flex-1" disabled={today > lock.end} onClick={() => onSet(today)}>Today</Button>
        <Button size="sm" variant="ghost" className="flex-1" disabled={tmr > lock.end} onClick={() => onSet(tmr)}>Tomorrow</Button>
        <Button size="sm" variant="ghost" className="flex-1" disabled={task.deadline === lock.end} onClick={() => onSet('')}>{noun} end</Button>
      </div>
    </div>
  );
}
export const Note = ({ tone, children }) => (
  <div className={cn('flex items-start gap-2 rounded-md px-2.5 py-1.5 text-xs leading-relaxed', tone === 'amber' ? 'bg-amber-50 dark:bg-amber-950/40 text-amber-900 dark:text-amber-200' : tone === 'red' ? 'bg-red-50 dark:bg-red-950/40 text-red-800 dark:text-red-300' : 'bg-muted text-muted-foreground')}>
    {children}
  </div>
);
