// The Buckets page: the list, the timeline you can drag to plan, and the Scope panel that shows what was added late.
import { useState, useEffect } from 'react';
import { cn, norm } from '../../lib/base.js';
import { I } from '../../components/icons.jsx';
import { Button, Card, Avatar, DropdownMenu } from '../../components/ui.jsx';
import { toISO, fromISO, fmtDay, mondayOf, daysBetween, shortDate, startOfDay, addDays } from '../../lib/dates.js';
import { BS, BUCKET_STATUSES, bucketStatus, BucketStatusPill, ADD_REASONS, reasonOf, joinedAt, nDays, nTasks, DAY_HOURS, fmtWorkDays, bucketScope } from '../../lib/model.jsx';
import { plural } from '../../lib/store.js';
import { fmtShort, due, dueCls } from '../../lib/tasks.jsx';
import { Note } from '../../components/task-bits.jsx';
import { PageHead, PageBar, FilterTabs, PageSearch } from '../../components/page.jsx';

const planLabel = b => b.start && b.end ? `${shortDate(b.start)} – ${shortDate(b.end)}` : '';
function BucketTimeline({ rows, sel, onSelect, onPlan, lower }) {
  const [drag, setDrag] = useState(null);
  const today = startOfDay(new Date());
  const planned = rows.filter(r => r.b.start && r.b.end);
  let first = addDays(mondayOf(today), -7), last = addDays(mondayOf(today), 8 * 7);
  planned.forEach(({ b }) => {
    const s = mondayOf(fromISO(b.start)), e = addDays(mondayOf(fromISO(b.end)), 14);
    if (s < first) first = s; if (e > last) last = e;
  });
  const weeks = Math.round(daysBetween(first, last) / 7), days = weeks * 7;
  const pct = n => `${(n / days) * 100}%`;
  const todayAt = daysBetween(first, today);
  const shown = r => (drag && drag.name === r.b.name ? drag : r.b);
  const begin = (e, r, kind) => {
    if (e.button !== 0) return;
    e.preventDefault(); e.stopPropagation();
    const lane = e.currentTarget.closest('[data-lane]').getBoundingClientRect();
    const o = { name: r.b.name, start: r.b.start, end: r.b.end, x: e.clientX, w: lane.width, kind, moved: false };
    const move = ev => {
      const d = Math.round(((ev.clientX - o.x) / o.w) * days);
      if (d) o.moved = true;
      let s = fromISO(r.b.start), en = fromISO(r.b.end);
      if (kind === 'move') { s = addDays(s, d); en = addDays(en, d); }
      else if (kind === 'start') { s = addDays(s, d); if (s > en) s = en; }
      else { en = addDays(en, d); if (en < s) en = s; }
      o.start = toISO(s); o.end = toISO(en);
      setDrag({ name: o.name, start: o.start, end: o.end });
    };
    const up = () => {
      window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up);
      setDrag(null);
      if (o.moved) onPlan(o.name, o.start, o.end); else if (kind === 'move') onSelect(o.name);
    };
    window.addEventListener('pointermove', move); window.addEventListener('pointerup', up);
  };
  const planAt = (e, r) => {
    if (r.b.start || e.button !== 0) return;
    const lane = e.currentTarget.getBoundingClientRect();
    const day = Math.floor(((e.clientX - lane.left) / lane.width) * days);
    const s = addDays(first, Math.floor(day / 7) * 7);
    onPlan(r.b.name, toISO(s), toISO(addDays(s, 13)));
  };
  const keys = (e, r) => {
    const step = e.shiftKey ? 7 : 1;
    const d = e.key === 'ArrowRight' ? step : e.key === 'ArrowLeft' ? -step : 0;
    if (!d) { if (e.key === 'Enter') onSelect(r.b.name); return; }
    e.preventDefault();
    const s = fromISO(r.b.start), en = fromISO(r.b.end);
    if (e.altKey) { const ne = addDays(en, d); if (ne >= s) onPlan(r.b.name, r.b.start, toISO(ne)); }
    else onPlan(r.b.name, toISO(addDays(s, d)), toISO(addDays(en, d)));
  };
  let n = 0;
  return (
    <div className="overflow-x-auto">
      <div style={{ minWidth: `calc(16rem + ${weeks * 6}rem)` }}>
        <div className="flex border-b text-xs font-medium text-muted-foreground">
          <div className="sticky left-0 z-20 flex w-64 shrink-0 items-center border-r bg-card px-4 py-2">{lower[0].toUpperCase() + lower.slice(1)}</div>
          <div className="grid flex-1" style={{ gridTemplateColumns: `repeat(${weeks}, minmax(0, 1fr))` }}>
            {Array.from({ length: weeks }, (_, i) => {
              const d = addDays(first, i * 7), now = todayAt >= i * 7 && todayAt < i * 7 + 7;
              return <div key={i} className={cn('truncate border-l px-2 py-2', now && 'font-semibold text-foreground')}>{d.toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}</div>;
            })}
          </div>
        </div>
        <div className="relative">
          <div aria-hidden="true" className="pointer-events-none absolute inset-y-0 left-64 right-0 grid" style={{ gridTemplateColumns: `repeat(${weeks}, minmax(0, 1fr))` }}>
            {Array.from({ length: weeks }, (_, i) => <div key={i} className="border-l border-border/60" />)}
          </div>
          <div aria-hidden="true" className="pointer-events-none absolute inset-y-0 left-64 right-0 z-10">
            <div className="absolute inset-y-0 w-0.5 bg-red-500/80" style={{ left: pct(todayAt + 0.5) }} />
          </div>
          {rows.map(r => {
            const b = shown(r), on = sel === r.b.name, has = b.start && b.end;
            const st = bucketStatus(r.b), s0 = has ? daysBetween(first, fromISO(b.start)) : 0, len = has ? daysBetween(fromISO(b.start), fromISO(b.end)) + 1 : 0;
            const dragging = drag && drag.name === r.b.name;
            return (
              <div key={r.b.name} data-bucket={r.b.name} className={cn('group/row flex h-14 border-b last:border-b-0', on && 'bg-muted/60')}>
                <button type="button" onClick={() => onSelect(r.b.name)} aria-pressed={on}
                  className={cn('sticky left-0 z-20 flex w-64 shrink-0 items-center gap-3 border-r px-4 text-left hover:bg-muted focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-ring', on ? 'bg-muted' : 'bg-card')}>
                  <span className="tnum w-5 shrink-0 text-xs font-semibold text-muted-foreground">{has ? ++n : '–'}</span>
                  <span className="min-w-0">
                    <span className="flex min-w-0 items-center gap-1.5">
                      <span className="truncate text-sm font-medium">{r.b.name}</span>
                      {r.sc && r.sc.warn && <span title={r.sc.warn} className="shrink-0 text-amber-600 dark:text-amber-400"><I.alert className="size-3.5" /><span className="sr-only">{r.sc.warn}</span></span>}
                    </span>
                    <span className="block truncate text-xs text-muted-foreground">{has ? planLabel(b) : 'Not planned'} · {r.st.total ? `${r.st.open.length} of ${r.st.total} open` : 'No tasks'}{r.sc && r.sc.added.length ? <span className="text-amber-700 dark:text-amber-300"> · +{r.sc.added.length} added</span> : null}</span>
                  </span>
                </button>
                <div data-lane="" className={cn('relative flex-1', !has && 'cursor-copy')} onPointerDown={e => planAt(e, r)}>
                  {has ? (
                    <div className={cn('absolute top-3 flex h-8 select-none items-center rounded-md border text-xs font-medium shadow-sm', BS[st].bar, dragging ? 'z-30 ring-2 ring-primary/60' : 'z-10')}
                      style={{ left: `calc(${pct(s0)} + 2px)`, width: `calc(${pct(len)} - 4px)` }}>
                      <span onPointerDown={e => begin(e, r, 'start')} className="absolute inset-y-0 left-0 w-2 cursor-ew-resize rounded-l-md hover:bg-foreground/20" />
                      <button type="button" onPointerDown={e => begin(e, r, 'move')} onKeyDown={e => keys(e, r)}
                        aria-label={`${r.b.name}, planned ${planLabel(b)}. Arrow keys move it, Shift moves a week, Alt changes the end.`} title={`${r.b.name} · ${planLabel(b)}`}
                        className="flex h-full min-w-0 flex-1 cursor-grab items-center gap-1.5 px-3 text-left active:cursor-grabbing focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-md">
                        <span className={cn('size-2 shrink-0 rounded-full', BS[st].dot)} />
                        <span className="truncate">{dragging ? planLabel(b) : BS[st].label}</span>
                      </button>
                      <span onPointerDown={e => begin(e, r, 'end')} className="absolute inset-y-0 right-0 w-2 cursor-ew-resize rounded-r-md hover:bg-foreground/20" />
                    </div>
                  ) : null}
                  {has && r.b.baseEnd && (() => {
                    // Drift: the part of the bar past the original end, and a dashed line where the bucket was meant to end.
                    const base = daysBetween(first, fromISO(r.b.baseEnd)) + 1, endAt = s0 + len, slip = endAt - base;
                    if (slip <= 0 || base <= s0) return null;
                    const tip = `Original end ${shortDate(r.b.baseEnd)}. Now ends ${nDays(slip)} later${r.sc && r.sc.added.length ? `, with ${nTasks(r.sc.added.length)} added after the start` : ''}.`;
                    return (
                      <>
                        <div aria-hidden="true" className="pointer-events-none absolute top-3 z-20 h-8 rounded-r-md border border-l-0 border-amber-500/70"
                          style={{ left: pct(base), width: `calc(${pct(slip)} - 2px)`, backgroundImage: 'repeating-linear-gradient(135deg, rgba(245,158,11,.35) 0 4px, transparent 4px 9px)' }} />
                        <div aria-hidden="true" className="pointer-events-none absolute top-1.5 z-20 h-11 border-l-2 border-dashed border-amber-500" style={{ left: pct(base) }} />
                        <span title={tip} className="absolute top-1/2 z-20 ml-1.5 -translate-y-1/2 whitespace-nowrap rounded bg-amber-500/15 px-1.5 py-0.5 text-[11px] font-semibold text-amber-700 dark:text-amber-300" style={{ left: pct(endAt) }}>
                          +{slip}d<span className="sr-only"> {tip}</span>
                        </span>
                      </>
                    );
                  })()}
                  {has ? null : (
                    <span className="pointer-events-none absolute left-3 top-1/2 z-20 -translate-y-1/2 rounded-md border border-dashed bg-card px-2.5 py-1 text-xs text-muted-foreground opacity-80 group-hover/row:opacity-100">Not planned · click a week to plan it</span>
                  )}
                </div>
              </div>
            );
          })}
          {!rows.length && <div className="px-4 py-10 text-center text-sm text-muted-foreground">Nothing to show.</div>}
        </div>
      </div>
    </div>
  );
}

/* ---------- Scope: tasks added after a bucket started (0.19.3) ---------- */
const ScopeChip = ({ sc }) => (
  <span title={sc.warn || `${nTasks(sc.added.length)} added after it started`}
    className={cn('inline-flex shrink-0 items-center gap-1 rounded-full px-1.5 py-px text-[11px] font-medium', sc.warn ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300' : 'bg-muted text-muted-foreground')}>
    {sc.warn ? <I.alert className="size-3" /> : <I.plus className="size-3" />}{sc.added.length} added{sc.slip > 0 ? ` · +${sc.slip}d` : ''}
  </span>
);
function ReasonPicker({ t, onSet }) {
  const r = reasonOf(t);
  return (
    <DropdownMenu align="end" trigger={pp => (
      <button {...pp} type="button" aria-label={`Reason for adding ${t.title || 'this task'}: ${r.label}. Change`}
        className={cn('inline-flex h-6 shrink-0 items-center gap-1 rounded-full px-2 text-[11px] font-medium hover:opacity-80 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring', r.pill)}>
        {r.id === 'none' ? 'Why?' : r.label}<I.down className="size-3 opacity-60" />
      </button>
    )} items={[...ADD_REASONS.map(x => ({ label: x.label, icon: <span className={cn('ml-0.5 mr-0.5 size-2 rounded-full', x.dot)} />, shortcut: x.id === r.id ? '✓' : undefined, onSelect: () => onSet(t.id, x.id) })),
      'sep', { label: 'Part of the plan (don’t count)', icon: <I.check className="size-3.5" />, onSelect: () => onSet(t.id, 'planned') },
      ...(r.id !== 'none' ? [{ label: 'Clear reason', icon: <I.x className="size-3.5" />, onSelect: () => onSet(t.id, '') }] : [])]} />
  );
}
// A stacked bar of the added tasks by reason.
export const ReasonBar = ({ reasons, total }) => (
  <div className="flex h-1.5 w-full overflow-hidden rounded-full bg-muted" aria-hidden="true">
    {reasons.map(r => <div key={r.id} className={r.dot} style={{ width: `${(r.n / total) * 100}%` }} />)}
  </div>
);
function ScopePanel({ b, sc, lower, onOpenTask, onSetReason, onEdit, onMoveEnd }) {
  const [all, setAll] = useState(false);
  if (!sc) return (
    <div className="mt-4 rounded-lg border border-dashed px-3 py-2.5 text-xs text-muted-foreground">
      <div className="mb-0.5 font-medium text-foreground">Scope</div>
      Plan its dates to track tasks added after it starts. <button type="button" className="underline underline-offset-4 hover:text-foreground" onClick={onEdit}>Set dates</button>
    </div>
  );
  const list = all ? sc.added : sc.added.slice(0, 6);
  return (
    <div className="mt-4" aria-label="Scope">
      <div className="mb-1.5 flex items-center justify-between text-xs font-medium text-muted-foreground">
        <span className="flex items-center gap-1.5"><I.trendUp className="size-3.5" />Scope</span>
        {!sc.started && <span>Starts {shortDate(b.start)}</span>}
      </div>
      {sc.warn && <div className="mb-2"><Note tone="amber"><I.alert className="mt-0.5 size-3 shrink-0" /><span>{sc.warn}</span></Note></div>}
      <div className="grid grid-cols-3 gap-2">
        <div className="rounded-lg border px-2.5 py-2 ui-inset"><div className="tnum text-base font-semibold">{sc.planned}</div><div className="text-[11px] text-muted-foreground">Planned at start</div></div>
        <div className={cn('rounded-lg border px-2.5 py-2 ui-inset', sc.added.length && 'border-amber-500/40 bg-amber-500/5')}><div className="tnum text-base font-semibold">{sc.added.length ? `+${sc.added.length}` : 0}</div><div className="text-[11px] text-muted-foreground">Added later</div></div>
        <div className={cn('rounded-lg border px-2.5 py-2 ui-inset', sc.slip > 0 && 'border-amber-500/40 bg-amber-500/5')}><div className="tnum text-base font-semibold">{sc.slip > 0 ? `+${sc.slip}d` : sc.slip < 0 ? `${sc.slip}d` : b.baseEnd ? 'On plan' : '–'}</div><div className="text-[11px] text-muted-foreground">{b.baseEnd ? `Was ${shortDate(b.baseEnd)}` : 'End not moved'}</div></div>
      </div>
      {sc.added.length > 0 && (
        <div className="mt-2.5">
          <ReasonBar reasons={sc.reasons} total={sc.added.length} />
          <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground">
            {sc.reasons.map(r => <span key={r.id} className="inline-flex items-center gap-1.5"><span className={cn('size-2 rounded-full', r.dot)} />{r.label} <span className="tnum font-medium text-foreground">{r.n}</span></span>)}
          </div>
        </div>
      )}
      {sc.time >= 60000 && <div className="mt-2 text-xs text-muted-foreground">{fmtShort(sc.time)} spent on added tasks{sc.total >= 60000 ? `, ${Math.round(sc.time / sc.total * 100)}% of this ${lower}’s time` : ''}</div>}
      {sc.need > 0 && (
        <div className={cn('mt-2 rounded-lg border px-2.5 py-2 text-xs ui-inset', sc.extra ? 'border-amber-500/40 bg-amber-500/5' : '')} aria-label="Impact">
          <div className="text-foreground">Added tasks took {fmtShort(sc.time)}, {fmtWorkDays(sc.time)}.</div>
          <div className="mt-0.5 text-muted-foreground">
            {sc.extra
              ? (sc.covered ? `The end has moved ${nDays(sc.covered)} for it so far, ${sc.extra} short.` : 'The end hasn’t moved for it.') + ` Counting ${DAY_HOURS}h a day, Monday to Friday.`
              : `The end has already moved ${nDays(sc.covered)}, which covers it.`}
          </div>
          {sc.extra > 0 && onMoveEnd && (
            <div className="mt-2 flex items-center gap-2">
              <Button size="sm" variant="outline" onClick={() => onMoveEnd(b, sc.suggestEnd)}>Move end to {shortDate(sc.suggestEnd)}</Button>
              <span className="text-muted-foreground">+{nDays(sc.extra)}, from {shortDate(b.end)}</span>
            </div>
          )}
        </div>
      )}
      {sc.moves.length > 0 && (
        <div className="mt-1 text-xs text-muted-foreground">
          End moved {sc.moves.length === 1 ? 'once' : `${sc.moves.length} times`}: {sc.moves.slice(-3).map(m => `${shortDate(m.from)} → ${shortDate(m.to)}`).join(', ')}{sc.moves.length > 3 ? ', …' : ''}
        </div>
      )}
      {sc.added.length > 0 ? (
        <div className="mt-2.5">
          <div className="mb-1 text-xs font-medium text-muted-foreground">Added after it started · {sc.added.length}</div>
          <div className="grid">
            {list.map(t => (
              <div key={t.id} className="flex items-center gap-2 rounded-md px-2 py-1 hover:bg-muted">
                <button type="button" onClick={() => onOpenTask(t.id)} className={cn('min-w-0 flex-1 truncate text-left text-sm', t.status === 'done' && 'text-muted-foreground line-through decoration-muted-foreground/40')}>{t.title || 'Untitled'}</button>
                <span className="shrink-0 text-[11px] text-muted-foreground">{fmtDay(joinedAt(t))}</span>
                <ReasonPicker t={t} onSet={onSetReason} />
              </div>
            ))}
          </div>
          {sc.added.length > 6 && <button type="button" onClick={() => setAll(v => !v)} className="mt-1 px-2 text-xs text-muted-foreground hover:text-foreground">{all ? 'Show fewer' : `Show all ${sc.added.length}`}</button>}
        </div>
      ) : (
        <p className="mt-2 text-xs text-muted-foreground">{sc.started ? `Nothing added since it started on ${shortDate(b.start)}.` : `Tasks added from ${shortDate(toISO(addDays(fromISO(b.start), 1)))} on count as added later.`}</p>
      )}
    </div>
  );
}

export function BucketsView({ list, tasks, scopeTasks, onSetReason, onMoveEnd, noun, onNew, onEdit, onDelete, onOpen, onStatus, onPlan, onOpenTask, onAddTask, focus, onEditStatuses }) {
  const [tab0, setTab] = useState('active');
  const tab = tab0 === 'active' || BS[tab0] ? tab0 : 'active';
  const [mode, setModeRaw] = useState(() => { try { return localStorage.getItem('tasks-buckets-view') || 'list'; } catch (e) { return 'list'; } });
  const setMode = m => { setModeRaw(m); try { localStorage.setItem('tasks-buckets-view', m); } catch (e) {} };
  const [q, setQ] = useState('');
  const [sel, setSel] = useState(focus || null);
  const [showDone, setShowDone] = useState(false);
  const lower = noun.toLowerCase();
  const stats = name => {
    const ts = tasks.filter(t => (name === null ? !t.bucket : norm(t.bucket) === norm(name)));
    const open = ts.filter(t => t.status !== 'done');
    const next = open.filter(t => t.deadline).sort((a, b) => a.deadline.localeCompare(b.deadline))[0];
    const people = [...new Set(ts.map(t => t.assignee).filter(Boolean))];
    return { ts, total: ts.length, done: ts.length - open.length, open, next, people };
  };
  const count = id => list.filter(b => (id === 'active' ? bucketStatus(b) !== 'done' : bucketStatus(b) === id)).length;
  const nq = norm(q);
  const rows = list
    .filter(b => (tab === 'active' ? bucketStatus(b) !== 'done' : bucketStatus(b) === tab))
    .filter(b => !nq || norm(b.name).includes(nq) || norm(b.description).includes(nq))
    .sort((a, b) => (a.start || '9999').localeCompare(b.start || '9999') || (a.end || '').localeCompare(b.end || '') || a.name.localeCompare(b.name))
    .map(b => ({ b, st: stats(b.name), sc: bucketScope(b, scopeTasks || tasks) }));
  const none = stats(null);
  const showNone = tab === 'active' && none.total > 0 && (!nq || norm(`No ${lower}`).includes(nq));
  const cur = sel && (sel === 'none' ? (showNone ? { b: { name: 'none', label: `No ${lower}` }, st: none, none: true } : null) : rows.find(r => r.b.name === sel));
  useEffect(() => {
    if (!cur) return;
    const k = e => { if (e.key === 'Escape' && !e.defaultPrevented) setSel(null); };
    document.addEventListener('keydown', k);
    return () => document.removeEventListener('keydown', k);
  }, [!!cur]);
  const statusMenu = b => (
    <DropdownMenu align="start" trigger={pp => (
      <button {...pp} type="button" aria-label={`Status of ${b.name}: ${BS[bucketStatus(b)].label}. Change`}
        className="inline-flex h-7 max-w-full items-center gap-1 rounded-md px-1.5 text-sm hover:bg-muted focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring">
        <BucketStatusPill status={bucketStatus(b)} /><I.down className="size-3.5 shrink-0 opacity-50" />
      </button>
    )} items={BUCKET_STATUSES.map(x => ({ label: x.label, icon: <span className={cn('ml-0.5 mr-0.5 size-2 rounded-full', x.dot)} />, shortcut: x.id === bucketStatus(b) ? '✓' : undefined, onSelect: () => onStatus(b.name, x.id) })).concat(onEditStatuses ? ['sep', { label: 'Edit statuses…', icon: <I.sliders className="size-3.5" />, onSelect: onEditStatuses }] : [])} />
  );
  const progress = (st, wide) => {
    const pct = st.total ? Math.round(st.done / st.total * 100) : 0;
    return (
      <div className={cn('flex items-center gap-3', wide && 'w-full')}>
        <div className={cn('h-1.5 rounded-full bg-muted', wide ? 'flex-1' : 'w-20 shrink-0')}><div className="h-full rounded-full bg-primary transition-all" style={{ width: `${pct}%` }} /></div>
        <span className="tnum whitespace-nowrap text-xs text-muted-foreground">{st.total ? `${st.open.length} of ${st.total} open` : 'No tasks'}</span>
      </div>
    );
  };
  const row = ({ b, st, sc }, isNone) => {
    const on = cur && cur.b.name === b.name;
    return (
      <div key={b.name} role="row" tabIndex={0} aria-selected={on} onClick={() => setSel(on ? null : b.name)}
        onKeyDown={e => { if (e.key === 'Enter' && e.target === e.currentTarget) setSel(on ? null : b.name); }}
        className={cn('grid cursor-default grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 border-b px-4 py-3 last:border-b-0 hover:bg-muted/40 focus-visible:bg-muted/40 focus-visible:outline-none md:grid-cols-[minmax(0,1fr)_9.5rem_13rem_2rem]', on && 'bg-muted/60')}>
        <div className="flex min-w-0 items-center gap-3">
          <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-muted text-xs font-semibold">{isNone ? '–' : (b.name.trim().charAt(0).toUpperCase() || '?')}</span>
          <div className="min-w-0">
            <div className="flex min-w-0 items-center gap-2">
              <span className={cn('truncate text-sm font-medium', isNone && 'text-muted-foreground')}>{b.label || b.name}</span>
              {sc && sc.added.length > 0 && <ScopeChip sc={sc} />}
            </div>
            {b.description ? <div className="truncate text-xs text-muted-foreground">{b.description}</div>
              : !isNone && <div className="text-xs text-muted-foreground/60">No description</div>}
          </div>
        </div>
        <div className="hidden md:block" onClick={e => e.stopPropagation()}>{isNone ? null : statusMenu(b)}</div>
        <div className="col-span-2 md:col-span-1">{progress(st)}</div>
        <div className="row-start-1 col-start-2 md:col-start-4" onClick={e => e.stopPropagation()}>
          {!isNone && (
            <DropdownMenu trigger={pp => <Button {...pp} variant="ghost" size="icon-sm" aria-label={`Options for ${b.name}`}><I.more /></Button>}
              items={[{ label: `Edit ${lower}`, icon: <I.pencil />, onSelect: () => onEdit(b) }, { label: 'Show its tasks', icon: <I.listCheck />, onSelect: () => onOpen(b.name) }, 'sep', { label: `Delete ${lower}`, icon: <I.trash />, destructive: true, onSelect: () => onDelete(b) }]} />
          )}
        </div>
      </div>
    );
  };
  const panel = () => {
    const { b, st } = cur;
    const doneList = st.ts.filter(t => t.status === 'done');
    const created = b.createdAt ? new Date(b.createdAt).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : null;
    const prop = (label, children) => (
      <div className="grid grid-cols-[6.5rem_minmax(0,1fr)] items-center gap-2 py-1 text-sm"><span className="text-muted-foreground">{label}</span><div className="min-w-0">{children}</div></div>
    );
    const taskRow = t => (
      <button key={t.id} type="button" onClick={() => onOpenTask(t.id)} className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm hover:bg-muted">
        <span className="min-w-0 flex-1 truncate">{t.title || 'Untitled'}</span>
        {t.deadline && <span className={cn('shrink-0 text-xs', dueCls[due(t).tone])}>{due(t).text}</span>}
      </button>
    );
    return (
      <Card className="w-full shrink-0 self-start p-4 lg:sticky lg:top-4 lg:w-[clamp(20rem,28%,30rem)]" aria-label={`${b.label || b.name} details`}>
        <div className="flex items-start gap-2">
          <h3 className="min-w-0 flex-1 break-words text-base font-semibold">{b.label || b.name}</h3>
          <Button variant="ghost" size="icon-sm" aria-label="Close details (Esc)" title="Close  Esc" onClick={() => setSel(null)}><I.x /></Button>
        </div>
        {b.description && <p className="mt-1 whitespace-pre-wrap text-sm text-muted-foreground">{b.description}</p>}
        <div className="mt-3 grid">
          {!cur.none && prop('Status', statusMenu(b))}
          {!cur.none && prop('Planned', b.start && b.end ? <span>{planLabel(b)} <span className="text-muted-foreground">· {(n => n % 7 ? `${n} days` : `${n / 7} ${n === 7 ? 'week' : 'weeks'}`)(daysBetween(fromISO(b.start), fromISO(b.end)) + 1)}</span></span> : <button type="button" className="text-muted-foreground underline-offset-4 hover:text-foreground hover:underline" onClick={() => onEdit(b)}>Not planned. Set dates</button>)}
          {prop('Next due', st.next ? <button type="button" onClick={() => onOpenTask(st.next.id)} className="flex min-w-0 max-w-full items-center gap-1.5 text-left hover:underline underline-offset-4"><span className={cn('shrink-0', dueCls[due(st.next).tone])}>{due(st.next).text}</span><span className="truncate text-muted-foreground">{st.next.title}</span></button> : <span className="text-muted-foreground">Nothing scheduled</span>)}
          {prop('People', st.people.length ? <div className="flex flex-wrap gap-x-3 gap-y-1">{st.people.map(n => <span key={n} className="flex min-w-0 items-center gap-1.5"><Avatar name={n} className="h-5 w-5 [&_span]:text-[9px]" /><span className="truncate">{n}</span></span>)}</div> : <span className="text-muted-foreground">Nobody yet</span>)}
          {prop('Progress', progress(st, true))}
          {created && prop('Created', created)}
        </div>
        {!cur.none && <ScopePanel b={b} sc={cur.sc} lower={lower} onOpenTask={onOpenTask} onSetReason={onSetReason} onEdit={() => onEdit(b)} onMoveEnd={onMoveEnd} />}
        <div className="mt-4">
          <div className="mb-1 flex items-center justify-between text-xs font-medium text-muted-foreground"><span>Open tasks · {st.open.length}</span>{!cur.none && <button type="button" className="hover:text-foreground" onClick={() => onOpen(b.name)}>Show in Tasks</button>}</div>
          {st.open.length ? <div className="grid max-h-72 overflow-y-auto">{st.open.slice().sort((x, y) => (x.deadline || '9999').localeCompare(y.deadline || '9999')).map(taskRow)}</div>
            : <p className="px-2 py-1.5 text-sm text-muted-foreground">No open tasks.</p>}
          {doneList.length > 0 && (
            <>
              <button type="button" onClick={() => setShowDone(v => !v)} aria-expanded={showDone} className="mt-2 flex items-center gap-1 text-xs font-medium text-muted-foreground hover:text-foreground">
                <I.right className={cn('size-3.5 transition-transform', showDone && 'rotate-90')} />Done · {doneList.length}
              </button>
              {showDone && <div className="mt-1 grid opacity-70">{doneList.map(taskRow)}</div>}
            </>
          )}
        </div>
        {!cur.none && (
          <div className="mt-4 flex gap-2">
            <Button variant="outline" size="sm" onClick={() => onEdit(b)}><I.pencil className="size-3.5" />Edit {lower}</Button>
            <Button variant="outline" size="sm" onClick={() => onAddTask(b.name)}><I.plus className="size-3.5" />Add task</Button>
          </div>
        )}
      </Card>
    );
  };
  const tabs = [['active', 'Active'], ...BUCKET_STATUSES.map(x => [x.id, x.label])];
  return (
    <div>
      <PageHead title={plural(noun)} sub={`${count('active')} active${count('done') ? `, ${count('done')} done` : ''}`} />
      <PageBar className="mb-3">
        <FilterTabs label={`${noun} status`} value={tab} onChange={id => { setTab(id); setSel(null); }}
          items={tabs.map(([id, label]) => ({ id, label, count: count(id), dot: id !== 'active' ? BS[id].dot : null }))} />
        {onEditStatuses && <Button variant="ghost" size="sm" className="h-9 px-2 text-muted-foreground" onClick={onEditStatuses} title={`Edit ${lower} statuses`} aria-label={`Edit ${lower} statuses`}><I.sliders className="size-4" /></Button>}
        <div className="ml-auto flex w-full items-center gap-1.5 sm:w-auto">
          <FilterTabs label="Layout" value={mode} onChange={setMode}
            items={[{ id: 'list', label: 'List', icon: <I.listCheck className="size-3.5" /> }, { id: 'timeline', label: 'Timeline', icon: <I.calendar className="size-3.5" /> }]} />
          <PageSearch value={q} onChange={setQ} placeholder={`Search ${plural(lower)}`} />
        </div>
      </PageBar>
      <div className="flex flex-col items-start gap-4 lg:flex-row">
 {mode === 'timeline' ? (
        <Card className="w-full min-w-0 flex-1 overflow-hidden" aria-label={`${plural(noun)} timeline`}>
          <BucketTimeline rows={rows} sel={cur && cur.b.name} onSelect={name => setSel(s => s === name ? null : name)} onPlan={onPlan} lower={lower} />
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t px-4 py-2 text-xs text-muted-foreground">
            <span>Sorted by planned start</span><span>Drag a bar to move it, drag an edge to change its length</span><span><kbd>←</kbd> <kbd>→</kbd> move · <kbd>Shift</kbd> a week · <kbd>Alt</kbd> the end</span>
            <button type="button" onClick={onNew} className="ml-auto inline-flex items-center gap-1 hover:text-foreground"><I.plus className="size-3.5" />New {lower}</button>
          </div>
        </Card>
        ) : (
        <Card className="w-full min-w-0 flex-1 overflow-hidden" role="grid" aria-label={plural(noun)}>
          <div role="row" className="hidden grid-cols-[minmax(0,1fr)_9.5rem_13rem_2rem] gap-x-4 border-b px-4 py-2 text-xs font-medium text-muted-foreground md:grid">
            <span>{noun}</span><span>Status</span><span>Progress</span><span />
          </div>
          {rows.map(r => row(r, false))}
          {showNone && row({ b: { name: 'none', label: `No ${lower}` }, st: none }, true)}
          {!rows.length && !showNone && (
            <div className="px-4 py-10 text-center text-sm text-muted-foreground">
              {nq ? `No ${plural(lower)} match “${q}”.` : tab === 'active' ? `No active ${plural(lower)}.` : `No ${plural(lower)} are ${BS[tab].label}.`}
            </div>
          )}
          <button type="button" onClick={onNew} className="flex h-11 w-full items-center gap-2 border-t px-4 text-left text-sm text-muted-foreground hover:bg-muted/40 hover:text-foreground"><I.plus className="size-4" />New {lower}</button>
        </Card>
        )}
        {cur && panel()}
      </div>
    </div>
  );
}
