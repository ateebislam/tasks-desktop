// Editing one cell in the task table (status, priority, assignee, bucket, platform, deadline).
import React, { useState, useEffect, useRef, useLayoutEffect } from 'react';
import { createPortal } from 'react-dom';
import { cn, norm } from '../../lib/base.js';
import { I } from '../../components/icons.jsx';
import { Button, Avatar, useDismiss, Floating, Calendar } from '../../components/ui.jsx';
import { peopleMeta, teamMode } from '../../lib/people.js';
import { toISO } from '../../lib/dates.js';
import { STATUSES, PIcon, P, BucketStatusPill, GROUP_HEAD, NEW_COLOR, statusList, statusDef } from '../../lib/model.jsx';
import { danger } from '../../lib/store.js';
import { PriorityPill, DefPill, BucketDeadline } from '../../components/task-bits.jsx';

export function CellEditor({ edit, task, ctx, onClose }) {
  const a = useRef(edit.el), p = useRef(null), inp = useRef(null);
  a.current = edit.el;
  useDismiss(true, v => { if (!v) onClose(); }, [a, p]);
  const [q, setQ] = useState('');
  const [hi, setHi] = useState(0);
  useEffect(() => { setTimeout(() => inp.current && inp.current.focus(), 0); }, []);
  const set = patch => { ctx.update(task.id, patch); onClose(); };
  const nq = norm(q), name = q.trim();
  let items = [], creates = [], placeholder = '';
  const check = on => on ? <I.check className="ml-auto size-3.5 shrink-0 text-muted-foreground" /> : null;

  if (edit.field === 'status') {
    placeholder = 'Search or create…';
    const cur = statusDef(task, ctx.stages);
    items = statusList(ctx.stages).map(x => ({
      key: x.id, text: x.name, section: GROUP_HEAD[x.group], node: <DefPill def={x} />, on: cur.id === x.id,
      pick: () => set({ status: x.group, stage: x.builtin ? '' : x.id }),
    }));
    creates = STATUSES.map(g => ({ key: 'new-' + g.id, text: name, node: <span className="flex min-w-0 items-center gap-2"><span className="shrink-0 text-muted-foreground">Create</span><DefPill def={{ group: g.id, name, color: NEW_COLOR[g.id] }} /><span className="truncate text-xs text-muted-foreground">in {GROUP_HEAD[g.id]}</span></span>,
      pick: () => { const id = ctx.addStage(name, g.id); set({ status: g.id, stage: id }); } }));
  } else if (edit.field === 'bucket') {
    const L = ctx.labels.bucket;
    placeholder = `Search or create a ${L.toLowerCase()}…`;
    items = [
      { key: '', text: `No ${L.toLowerCase()}`, node: <span className="text-muted-foreground">No {L.toLowerCase()}</span>, on: !task.bucket, pick: () => set({ bucket: '' }) },
      ...ctx.buckets.map(n => ({ key: n, text: n, info: (ctx.bucketInfo || {})[norm(n)], node: <span className="flex min-w-0 items-center gap-1.5"><I.layers className="size-3.5 shrink-0 text-muted-foreground/70" /><span className="truncate">{n}</span></span>, on: norm(task.bucket) === norm(n), pick: () => set({ bucket: n }) })),
    ];
    creates = [{ key: 'new', text: name, node: <span className="flex min-w-0 items-center gap-1.5"><I.plus className="size-3.5 shrink-0 text-muted-foreground" /><span className="text-muted-foreground">Create {L.toLowerCase()}</span><span className="truncate font-medium">{name}</span></span>,
      pick: () => { ctx.ensureBucket(name); set({ bucket: name }); } }];
  } else if (edit.field === 'project') {
    placeholder = `Search or create a ${ctx.labels.platform.toLowerCase()}…`;
    items = [
      { key: '', text: `No ${ctx.labels.platform.toLowerCase()}`, node: <span className="text-muted-foreground">No {ctx.labels.platform.toLowerCase()}</span>, on: !task.project, pick: () => set({ project: '' }) },
      ...ctx.projects.map(n => ({ key: n, text: n, node: <span className="flex min-w-0 items-center gap-1.5"><PIcon name={n} className="size-3.5 shrink-0 text-muted-foreground/70" /><span className="truncate">{n}</span></span>, on: norm(task.project) === norm(n), pick: () => set({ project: n }) })),
    ];
    creates = [{ key: 'new', text: name, node: <span className="flex min-w-0 items-center gap-1.5"><I.plus className="size-3.5 shrink-0 text-muted-foreground" /><span className="text-muted-foreground">Create {ctx.labels.platform.toLowerCase()}</span><I.folder className="size-3.5 shrink-0 text-muted-foreground/70" /><span className="truncate font-medium">{name}</span></span>,
      pick: () => { ctx.ensureProject(name); set({ project: name }); } }];
  } else if (edit.field === 'assignee') {
    placeholder = 'Search or add a person…';
    items = [
      { key: '', text: 'Unassigned', node: <span className="text-muted-foreground">Unassigned</span>, on: !task.assignee, pick: () => set({ assignee: '' }) },
      ...ctx.people.map(n => ({ key: n, text: n, search: peopleMeta[n] || '', node: <span className="flex min-w-0 items-center gap-1.5"><Avatar name={n} className="h-5 w-5 [&_span]:text-[9px]" /><span className="truncate">{n}</span>{peopleMeta[n] && <span className="ml-auto truncate pl-2 text-xs text-muted-foreground">{peopleMeta[n].split(' · ')[0]}</span>}</span>, on: norm(task.assignee) === norm(n), pick: () => set({ assignee: n }) })),
    ];
    creates = teamMode ? [] : [{ key: 'new', text: name, node: <span className="flex min-w-0 items-center gap-1.5"><I.plus className="size-3.5 shrink-0 text-muted-foreground" /><span className="text-muted-foreground">Assign to</span><Avatar name={name} className="h-5 w-5 [&_span]:text-[9px]" /><span className="truncate font-medium">{name}</span></span>,
      pick: () => set({ assignee: name }) }];
  } else if (edit.field === 'priority') {
    items = ['high', 'normal', 'low'].map(x => ({ key: x, text: P[x].label, node: <PriorityPill priority={x} />, on: (task.priority || 'normal') === x, pick: () => set({ priority: x }) }));
  }

  const searchable = edit.field !== 'priority' && edit.field !== 'deadline';
  const shown = items.filter(i => !nq || norm(i.text).includes(nq) || (i.search && norm(i.search).includes(nq)));
  const list = [...shown, ...(name && !items.some(i => norm(i.text) === nq) ? creates : [])];
  const onKey = e => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setHi(h => Math.min(h + 1, list.length - 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setHi(h => Math.max(h - 1, 0)); }
    else if (e.key === 'Enter') { e.preventDefault(); if (list[hi]) list[hi].pick(); }
  };
  // Start with the current value highlighted.
  useEffect(() => { const i = list.findIndex(x => x.on); if (i > 0) setHi(i); }, []);
  // In the bucket picker, the highlighted bucket shows its description and status beside the menu.
  const tip = edit.field === 'bucket' && list[hi] && list[hi].info;
  const [tipPos, setTipPos] = useState(null);
  useLayoutEffect(() => {
    if (!tip || !p.current) { setTipPos(null); return; }
    const r = p.current.getBoundingClientRect(), o = p.current.querySelector(`[data-ci="${hi}"]`), or = o ? o.getBoundingClientRect() : r, w = 272;
    setTipPos({ top: Math.max(8, Math.min(or.top - 8, window.innerHeight - 180)), left: r.right + 8 + w <= window.innerWidth - 8 ? r.right + 8 : Math.max(8, r.left - 8 - w) });
  }, [hi, tip && tip.name, q]);
  let lastSection = null;
  return (
    <>
    {tip && tipPos && createPortal(
      <div role="tooltip" style={{ position: 'fixed', top: tipPos.top, left: tipPos.left, width: 272 }}
        className="pointer-events-none z-[81] rounded-md border bg-popover p-4 text-popover-foreground anim-pop ui-float">
        <div className="flex items-start gap-2"><I.layers className="mt-0.5 size-4 shrink-0 text-muted-foreground" /><span className="min-w-0 break-words text-sm font-semibold">{tip.name}</span></div>
        <p className={cn('mt-1.5 line-clamp-5 whitespace-pre-wrap text-sm', !tip.description && 'text-muted-foreground')}>{tip.description || 'No description yet.'}</p>
        <div className="mt-3 flex items-center gap-3 text-xs text-muted-foreground"><BucketStatusPill status={tip.status} /><span className="tnum">{tip.open} open {tip.open === 1 ? 'task' : 'tasks'}</span></div>
      </div>, document.body)}
    <Floating anchorRef={a} panelRef={p} open className={cn('p-1', edit.field === 'deadline' ? 'w-auto' : 'w-80')}>
      {edit.field === 'deadline' && ctx.deadlineLock && ctx.deadlineLock(task) ? (
        <BucketDeadline task={task} lock={ctx.deadlineLock(task)} noun={ctx.labels.bucket} onSet={v => set({ deadline: v })} />
      ) : edit.field === 'deadline' ? (
        <div>
          <Calendar selected={task.deadline} onSelect={v => set({ deadline: v })} />
          <div className="flex gap-1 border-t p-1">
            <Button size="sm" variant="ghost" className="flex-1" onClick={() => set({ deadline: toISO(new Date()) })}>Today</Button>
            <Button size="sm" variant="ghost" className="flex-1" onClick={() => { const d = new Date(); d.setDate(d.getDate() + 1); set({ deadline: toISO(d) }); }}>Tomorrow</Button>
            <Button size="sm" variant="ghost" className="flex-1" disabled={!task.deadline} onClick={() => set({ deadline: '' })}>Clear</Button>
          </div>
        </div>
      ) : (
        <div onKeyDown={onKey}>
          {edit.field === 'status' ? (
            // Like a tag field: the current status sits in front of the cursor.
            <div className="mb-1 flex min-h-9 flex-wrap items-center gap-1.5 border-b px-2 py-1">
              <DefPill def={statusDef(task, ctx.stages)} />
              <input ref={inp} value={q} onChange={e => { setQ(e.target.value); setHi(0); }} aria-label={placeholder} placeholder={q ? '' : 'Search or create…'}
                className="h-6 min-w-[6rem] flex-1 bg-transparent text-sm placeholder:text-muted-foreground/70 focus-visible:outline-none" />
            </div>
          ) : searchable
            ? <input ref={inp} value={q} onChange={e => { setQ(e.target.value); setHi(0); }} placeholder={placeholder} aria-label={placeholder}
                className="mb-1 h-8 w-full rounded-md border-b bg-transparent px-2 text-sm placeholder:text-muted-foreground focus-visible:outline-none" />
            : <input ref={inp} readOnly aria-label="Choose" className="sr-only" />}
          <div role="listbox" className="max-h-[min(26rem,60vh)] overflow-y-auto">
            {list.map((it, i) => {
              const head = !nq && it.section && it.section !== lastSection ? it.section : null;
              if (it.section) lastSection = it.section;
              return (
                <React.Fragment key={it.key + i}>
                  {head && i > 0 && <div className="mx-1 my-1 h-px bg-border" />}
                  {head && edit.field === 'status' && <div className="px-2 pb-0.5 pt-1.5 text-xs text-muted-foreground">{head}</div>}
                  <div role="option" data-ci={i} aria-selected={!!it.on} onMouseEnter={() => setHi(i)} onMouseDown={e => e.preventDefault()} onClick={it.pick}
                    className={cn('group/opt flex h-8 cursor-default items-center gap-2 rounded-sm px-2 text-sm', i === hi && 'bg-accent')}>
                    <span className="flex min-w-0 flex-1 items-center">{it.node}</span>
                    {check(it.on)}
                    {it.remove && (
                      <button type="button" aria-label={`Delete status ${it.text}`} title="Delete this status"
                        onClick={e => { e.stopPropagation(); it.remove(); }}
                        className={cn("hidden size-6 shrink-0 items-center justify-center rounded text-muted-foreground hover:bg-muted group-hover/opt:flex", danger)}><I.trash className="size-3.5" /></button>
                    )}
                  </div>
                </React.Fragment>
              );
            })}
            {list.length === 0 && <div className="px-2 py-2 text-sm text-muted-foreground">Nothing found</div>}
          </div>
          {edit.field === 'status' && (
            <>
              <div className="mx-1 my-1 h-px bg-border" />
              <button type="button" onClick={() => { onClose(); ctx.editStatuses(); }}
                className="flex h-8 w-full items-center gap-2 rounded-sm px-2 text-sm text-muted-foreground hover:bg-accent hover:text-foreground">
                <I.sliders className="size-3.5" />Edit property
              </button>
            </>
          )}
        </div>
      )}
    </Floating>
    </>
  );
}
