// The List (grouped) and Board views of tasks. The Table view is drawn inside App.jsx.
import { useState, useRef } from 'react';
import { cn } from '../../lib/base.js';
import { I } from '../../components/icons.jsx';
import { Card, Avatar, Empty } from '../../components/ui.jsx';
import { PIcon, P, STATUS_COLORS, GROUP_HEAD, statusList, statusDef } from '../../lib/model.jsx';
import { Elapsed, due, dueCls } from '../../lib/tasks.jsx';
import { PriorityPill, DefPill } from '../../components/task-bits.jsx';
import { PersonHover } from '../profile.jsx';

/* List view: tasks grouped into cards (by platform unless you pick something else). */
export const GROUP_OPTIONS = ['project', 'bucket', 'status', 'assignee', 'priority'];
function groupTasks(tasks, by, stages, labels) {
  const key = t => by === 'status' ? statusDef(t, stages).id : by === 'priority' ? (t.priority || 'normal') : (t[by] || '').trim();
  const groups = new Map();
  tasks.forEach(t => { const k = key(t); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(t); });
  let order;
  if (by === 'status') order = statusList(stages).map(x => x.id).filter(id => groups.has(id));
  else if (by === 'priority') order = ['high', 'normal', 'low'].filter(k => groups.has(k));
  else order = [...groups.keys()].filter(Boolean).sort((a, b) => a.localeCompare(b)).concat(groups.has('') ? [''] : []);
  const name = k => {
    if (by === 'status') { const d = statusList(stages).find(x => x.id === k); return d ? d.name : k; }
    if (by === 'priority') return P[k].label;
    if (!k) return by === 'assignee' ? 'Unassigned' : `No ${(labels[by === 'project' ? 'platform' : by] || by).toLowerCase()}`;
    return k;
  };
  return order.map(k => ({ key: k, name: name(k), tasks: groups.get(k) }));
}

const TaskTimer = ({ t, onToggle, className }) => {
  const on = !!t.timerStartedAt;
  return (
    <button type="button" onClick={e => { e.stopPropagation(); onToggle(t.id); }} aria-label={`${on ? 'Pause' : 'Start'} timer for ${t.title || 'Untitled'}`}
      className={cn('tnum inline-flex h-6 items-center gap-1 rounded px-1 text-xs transition-colors hover:bg-muted', on ? 'font-semibold text-foreground' : 'text-muted-foreground', className)}>
      {on ? <I.pause className="size-3" /> : <I.play className="size-3" />}{<Elapsed task={t} />}
    </button>
  );
};
const MiniTag = ({ icon, children }) => (
  <span className="inline-flex h-5 max-w-[10rem] shrink-0 items-center gap-1 rounded-md border px-1.5 text-[11px] text-foreground/75 ui-fill">{icon}<span className="truncate">{children}</span></span>
);

export function ListView({ tasks, stages, labels, groupBy, onOpen, onToggle, onAdd }) {
  const groups = groupTasks(tasks, groupBy, stages, labels);
  const presetFor = g => groupBy === 'status' ? (() => { const d = statusList(stages).find(x => x.id === g.key); return d ? { status: d.group, stage: d.builtin ? '' : d.id } : {}; })()
    : groupBy === 'priority' ? { priority: g.key } : { [groupBy]: g.key };
  return (
    <div className="mt-3 gap-3 [column-width:30rem]">
      {groups.map(g => (
        <Card key={g.key || '_none'} className="mb-3 break-inside-avoid overflow-hidden">
          <div className="flex h-12 items-center gap-2 px-4 text-sm font-semibold">
            {groupBy === 'status' ? <DefPill def={statusList(stages).find(x => x.id === g.key)} /> : groupBy === 'priority' ? <PriorityPill priority={g.key} />
              : <>{groupBy === 'project' ? <PIcon name={g.key} className="size-3.5 text-muted-foreground" /> : groupBy === 'bucket' ? <I.layers className="size-3.5 text-muted-foreground" /> : groupBy === 'assignee' ? <Avatar name={g.key} className="h-5 w-5 [&_span]:text-[9px]" /> : <I.flag className="size-3.5 text-muted-foreground" />}<span className="truncate">{g.name}</span></>}
            <span className="font-normal text-muted-foreground">{g.tasks.length}</span>
            <button type="button" onClick={() => onAdd(presetFor(g))} className="ml-auto inline-flex h-7 items-center gap-1 rounded-md px-2 font-normal text-muted-foreground hover:bg-muted hover:text-foreground"><I.plus className="size-3.5" />Add</button>
          </div>
          {g.tasks.map(t => {
            const def = statusDef(t, stages), d = due(t), done = t.status === 'done', on = !!t.timerStartedAt;
            return (
              <div key={t.id} data-task-id={t.id} className="group flex gap-3 border-t border-border/60 px-4 py-3 hover:bg-muted/40">
                {done
                  ? <span title={def.name} aria-label={def.name} className="mt-px flex size-[26px] shrink-0 items-center justify-center rounded-full bg-emerald-500 text-white [&_svg]:size-3"><I.check /></span>
                  : <button type="button" onClick={() => onToggle(t.id)} aria-label={`${on ? 'Stop' : 'Start'} timer for ${t.title || 'Untitled'}`} title={on ? 'Stop timer' : 'Start timer'}
                      className={cn('mt-px flex size-[26px] shrink-0 items-center justify-center rounded-full border transition-colors [&_svg]:size-3', on ? 'border-emerald-500 bg-emerald-500 text-white' : 'text-muted-foreground hover:text-foreground')}>
                      {on ? <I.pause /> : <I.play className="translate-x-px" />}
                    </button>}
                <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                  <div className="flex items-baseline gap-3">
                    <button type="button" onClick={e => onOpen(t.id, e)} onAuxClick={e => { if (e.button === 1) { e.preventDefault(); onOpen(t.id, { ctrlKey: true }); } }}
                      className={cn('min-w-0 flex-1 text-left text-sm font-medium leading-snug hover:underline underline-offset-4', done && 'text-muted-foreground line-through', !t.title && 'font-normal text-muted-foreground')}>{t.title || 'Untitled'}</button>
                    {t.deadline && !done && <span className={cn('shrink-0 whitespace-nowrap text-xs', dueCls[d.tone])}>{d.text}</span>}
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5 text-[11.5px]">
                    {groupBy !== 'status' && <DefPill def={def} className="h-[22px] text-[11.5px]" />}
                    {groupBy !== 'project' && t.project && <span className="inline-flex h-[22px] items-center gap-1 rounded-md border px-1.5 text-foreground/85 ui-fill"><PIcon name={t.project} className="size-3 text-muted-foreground" />{t.project}</span>}
                    {groupBy !== 'bucket' && t.bucket && <span className="inline-flex h-[22px] items-center gap-1 rounded-md border px-1.5 text-foreground/85 ui-fill"><I.layers className="size-3 text-muted-foreground" />{t.bucket}</span>}
                    {groupBy !== 'priority' && <PriorityPill priority={t.priority} className="h-[22px] text-[11.5px]" />}
                    <span className="ml-auto flex items-center gap-2.5 text-muted-foreground">
                      <span className={cn('tnum font-mono', on && 'text-emerald-600 dark:text-emerald-400')}>{<Elapsed task={t} />}</span>
                      {groupBy !== 'assignee' && t.assignee && <PersonHover name={t.assignee}><Avatar name={t.assignee} className="h-5 w-5 [&_span]:text-[9px]" /></PersonHover>}
                    </span>
                  </div>
                </div>
              </div>
            );
          })}
        </Card>
      ))}
      {groups.length === 0 && <Card><Empty icon={<I.clipboard />} title="Nothing here" description="Try another filter, or add a task." /></Card>}
    </div>
  );
}

/* Board view: a column per status. Drag a card to change its status. */
export function BoardView({ tasks, stages, onOpen, onToggle, onMove, onAdd }) {
  const [doneOpen, setDoneOpen] = useState(false);
  const [drag, setDrag] = useState(null);
  const justDragged = useRef(false);
  const cols = statusList(stages);
  const byCol = id => tasks.filter(t => statusDef(t, stages).id === id);
  const startDrag = (e, t) => {
    if (e.button !== 0 || e.target.closest('button[data-nodrag]')) return;
    const sx = e.clientX, sy = e.clientY; let moved = false;
    const over = ev => { const el = document.elementFromPoint(ev.clientX, ev.clientY); const c = el && el.closest('[data-col]'); return c ? c.getAttribute('data-col') : null; };
    const move = ev => {
      if (!moved && Math.hypot(ev.clientX - sx, ev.clientY - sy) < 6) return;
      moved = true;
      setDrag({ id: t.id, title: t.title || 'Untitled', x: ev.clientX, y: ev.clientY, over: over(ev) });
    };
    const up = ev => {
      window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up);
      if (moved) { const c = over(ev); if (c) onMove(t.id, c); justDragged.current = true; setTimeout(() => { justDragged.current = false; }, 0); }
      setDrag(null);
    };
    window.addEventListener('pointermove', move); window.addEventListener('pointerup', up);
  };
  const card = t => {
    const d = due(t), on = !!t.timerStartedAt;
    return (
      <div key={t.id} data-task-id={t.id} role="button" tabIndex={0} onPointerDown={e => startDrag(e, t)}
        onClick={e => { if (!justDragged.current) onOpen(t.id, e); }}
        onKeyDown={e => { if (e.key === 'Enter') onOpen(t.id, e); }}
        className={cn('flex cursor-grab select-none flex-col gap-2.5 rounded-lg border p-3 text-left transition-shadow hover:shadow-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring active:cursor-grabbing ui-card', drag && drag.id === t.id && 'opacity-40', on && 'ring-1 ring-foreground/20')}>
        <div className={cn('text-[13px] font-medium leading-snug', t.status === 'done' && 'text-muted-foreground line-through', !t.title && 'font-normal text-muted-foreground')}>{t.title || 'Untitled'}</div>
        <div className="flex flex-wrap gap-1.5">
          {t.project && <MiniTag icon={<PIcon name={t.project} className="size-3 text-muted-foreground" />}>{t.project}</MiniTag>}
          {t.bucket && <MiniTag icon={<I.layers className="size-3 text-muted-foreground" />}>{t.bucket}</MiniTag>}
          <PriorityPill priority={t.priority} />
        </div>
        <div className="flex items-center gap-2 text-[11px] text-muted-foreground">
          {t.assignee && <PersonHover name={t.assignee}><Avatar name={t.assignee} className="h-5 w-5 [&_span]:text-[8px]" /></PersonHover>}
          {t.deadline && <span className={cn('inline-flex items-center gap-1', dueCls[d.tone])}><I.calendar className="size-3" />{d.text}</span>}
          {(t.checklist || []).length > 0 && <span className="tnum inline-flex items-center gap-0.5"><I.listCheck className="size-3" />{t.checklist.filter(c => c.done).length}/{t.checklist.length}</span>}
          <span data-nodrag className="ml-auto"><TaskTimer t={t} onToggle={onToggle} /></span>
        </div>
      </div>
    );
  };
  const doneCols = cols.filter(c => c.group === 'done');
  const doneCount = doneCols.reduce((n, c) => n + byCol(c.id).length, 0);
  return (
    <div className="mt-3 flex gap-3 overflow-x-auto pb-2">
      {cols.filter(c => c.group !== 'done' || doneOpen).map(c => {
        const list = byCol(c.id);
        return (
          <div key={c.id} data-col={c.id} className={cn('flex min-w-[17rem] flex-1 basis-72 flex-col gap-2 rounded-xl bg-muted/60 p-2 transition-colors', drag && drag.over === c.id && 'bg-muted ring-1 ring-foreground/20')}>
            <div className="flex h-7 items-center gap-2 px-1.5 text-[13px] font-medium">
              <span className={cn('size-2 rounded-full', STATUS_COLORS[c.color])} />{c.name}<span className="font-normal text-muted-foreground">{list.length}</span>
              {c.group === 'done' && <button type="button" onClick={() => setDoneOpen(false)} className="ml-auto text-xs font-normal text-muted-foreground hover:text-foreground">Collapse</button>}
            </div>
            {list.map(card)}
            <button type="button" onClick={() => onAdd({ status: c.group, stage: c.builtin ? '' : c.id })}
              className="flex h-8 items-center gap-1.5 rounded-md px-2 text-left text-xs text-muted-foreground hover:bg-background/60 hover:text-foreground"><I.plus className="size-3.5" />New</button>
          </div>
        );
      })}
      {!doneOpen && (
        <button type="button" data-col={(doneCols[0] || {}).id || 'done'} onClick={() => setDoneOpen(true)} title={`Show ${GROUP_HEAD.done}`}
          className={cn('flex w-12 shrink-0 flex-col items-center gap-2 rounded-xl bg-muted/60 py-3 text-xs text-muted-foreground transition-colors hover:text-foreground', drag && drag.over === ((doneCols[0] || {}).id || 'done') && 'bg-muted ring-1 ring-foreground/20')}>
          <span className="size-2 rounded-full bg-emerald-500" />
          <span className="tnum font-medium">{doneCount}</span>
          <span className="[writing-mode:vertical-rl]">{GROUP_HEAD.done}</span>
        </button>
      )}
      {drag && (
        <div className="pointer-events-none fixed z-[90] w-64 rounded-lg border bg-card p-3 text-[13px] font-medium ui-float" style={{ left: drag.x + 8, top: drag.y + 8 }}>{drag.title}</div>
      )}
    </div>
  );
}
