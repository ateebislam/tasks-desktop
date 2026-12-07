/* The task panel (side, centred or full window), with its checklist, documents and scope reason.
   TimeSummary, the tiles above the task list, is here too. */
import { useState, useEffect, useRef } from 'react';
import { cn, norm } from '../../lib/base.js';
import { I } from '../../components/icons.jsx';
import { Button, Avatar, DropdownMenu, Select, Checkbox, DatePicker, Combobox, Sheet } from '../../components/ui.jsx';
import { peopleMeta } from '../../lib/people.js';
import { fmtDay, shortDate } from '../../lib/dates.js';
import { S, PIcon, TRIG, ACT, P, newId, targetText, ADD_REASONS, AR, joinedAt, joinedLate, GROUP_HEAD, statusList } from '../../lib/model.jsx';
import { LABEL_DEFAULTS, danger } from '../../lib/store.js';
import { elapsed, Elapsed, trackedIn, fmtShort, dayDiff } from '../../lib/tasks.jsx';
import { fmtSize, pickFiles, FileBadge } from '../documents/files.jsx';
import { DefPill, stageOf, dueDate, lockText, lockNote, Note } from '../../components/task-bits.jsx';
import { memberFor } from '../../lib/team.js';

/* ---------- Compact task sheet ---------- */
const ghostField = 'h-8 w-full rounded-md border border-transparent px-2 text-sm !shadow-none transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-0 focus-visible:border-input focus-visible:bg-background placeholder:text-muted-foreground ui-quiet';
const hoverAct = 'inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-muted-foreground opacity-0 transition hover:bg-muted hover:text-foreground focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring group-hover:opacity-100 [@media(hover:none)]:opacity-100';
const PropRow = ({ label, htmlFor, children }) => (
  <div className="grid min-h-8 grid-cols-[88px_minmax(0,1fr)] items-center gap-2">
    <label htmlFor={htmlFor} className="text-[13px] text-muted-foreground">{label}</label>
    <div className="min-w-0">{children}</div>
  </div>
);
const SectionHead = ({ children, right }) => (
  <div className="flex h-7 items-center justify-between px-2">
    <div className="text-[13px] font-medium text-muted-foreground">{children}</div>
    {right}
  </div>
);
const MiniLink = ({ t, tone, onOpen }) => (
  <button type="button" onClick={() => onOpen(t.id)}
    className={cn('group flex h-8 w-full items-center gap-2 rounded-md px-2 text-left text-sm transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring', tone === 'red' && 'text-red-700 dark:text-red-400')}>
    <span className={cn('size-2 shrink-0 rounded-full', S[t.status].dot)} title={S[t.status].label} />
    <span className="truncate">{t.title}</span>
    <I.right className="ml-auto size-3.5 shrink-0 text-muted-foreground opacity-60 group-hover:opacity-100" />
  </button>
);
const CompactFile = ({ f, onPreview, onDownload, onRemove }) => (
  <div className="group flex h-9 items-center gap-2.5 rounded-md px-2 hover:bg-muted/60">
    <FileBadge kind={f.kind} className="h-6 w-5 rounded text-[7px]" />
    <button type="button" onClick={() => onPreview(f)} className="min-w-0 flex-1 truncate text-left text-sm hover:underline underline-offset-4 focus-visible:outline-none focus-visible:underline">{f.name}</button>
    <span className="tnum text-xs text-muted-foreground">{fmtSize(f.size)}</span>
    <button type="button" className={hoverAct} aria-label={`Download ${f.name}`} onClick={() => onDownload(f)}><I.download className="size-3.5" /></button>
    <button type="button" className={cn(hoverAct, danger)} aria-label={`Remove ${f.name}`} onClick={() => onRemove(f)}><I.x className="size-3.5" /></button>
  </div>
);

/* Where a task opens: a side panel, a centered window, full screen, or its own window. */
const OPEN_MODES = [
  { id: 'side', label: 'Side panel', icon: <I.panelRight className="size-3.5" /> },
  { id: 'center', label: 'Centered', icon: <I.panelCenter className="size-3.5" /> },
  { id: 'full', label: 'Full screen', icon: <I.maximize className="size-3.5" /> },
];
function SheetFrame({ mode, open, onClose, children, onPick }) {
  if (mode === 'window') return <div className="flex h-screen flex-col bg-background" role="main" aria-labelledby="sheet-title">{children}</div>;
  return <Sheet open={open} onClose={onClose} labelledBy="sheet-title" variant={mode} onPick={onPick}>{children}</Sheet>;
}

const FORM_KEYS = ['title', 'project', 'bucket', 'status', 'stage', 'assignee', 'deadline', 'description', 'priority', 'checklist'];
const formFrom = (task, stages) => ({
  title: task.title || '', project: task.project || '', bucket: task.bucket || '', status: S[task.status] ? task.status : 'todo', stage: stageOf(task, stages) ? task.stage : '',
  assignee: task.assignee || '', deadline: task.deadline || '', description: task.description || '', priority: task.priority || 'normal', checklist: task.checklist || [],
});

// Every change is saved automatically: choices right away, typing after a short pause.
export function TaskSheet({ bucketMap = {}, bucketEnds = {}, oneAtATime, onPick, onAccept, onLinkExisting, labels = LABEL_DEFAULTS, buckets = [], mode = 'side', onMode, onPopOut, open, task, people, projects, stages = [], rules, dropRef, allTasks, onOpen, onPatch, onClose, onSave, onDelete, onDiscardEmpty, onToggle, onReset, storageOk, busy, onUpload, onAttach, onPreview, onDownload, onRemoveFile, onDiscard, members = null, teams = null }) {
  const [form, setForm] = useState(null);
  const titleRef = useRef(null);
  const pending = useRef({}), pendingId = useRef(null), timer = useRef(null), saveRef = useRef(onSave);
  saveRef.current = onSave;
  const commit = () => {
    clearTimeout(timer.current);
    const patch = pending.current; pending.current = {};
    if (Object.keys(patch).length && pendingId.current) saveRef.current(pendingId.current, patch);
  };
  useEffect(() => {
    commit(); // save anything still waiting for the task you were on
    if (open && task) {
      setForm(formFrom(task, stages));
      if (!task.title) setTimeout(() => titleRef.current && titleRef.current.focus(), 50);
    }
  }, [open, task?.id]);
  // Keep fields you're not editing in step with changes made elsewhere (automations, the table, the timer).
  useEffect(() => {
    if (!open || !task) return;
    const fresh = formFrom(task, stages);
    setForm(f => {
      if (!f) return f;
      const n = { ...f };
      FORM_KEYS.forEach(k => { if (!(k in pending.current)) n[k] = fresh[k]; });
      return n;
    });
  }, [task, stages]);
  useEffect(() => () => commit(), []);
  // Closed: still rendered (but not shown) so the panel can play its closing animation (0.19.14).
  if (!form || !task || (!open && mode === 'window')) return null;
  const change = (patch, debounce) => {
    setForm(f => ({ ...f, ...patch }));
    pendingId.current = task.id;
    Object.assign(pending.current, patch);
    clearTimeout(timer.current);
    if (debounce) timer.current = setTimeout(commit, 500); else commit();
  };
  const TYPED = ['title', 'description', 'bucket', 'project', 'assignee'];
  const set = k => v => change({ [k]: v && v.target ? v.target.value : v }, TYPED.includes(k));
  const isEmpty = () => !form.title.trim() && !form.description.trim() && !form.checklist.length && !(task.files || []).length;
  const close = () => {
    if (isEmpty()) { clearTimeout(timer.current); pending.current = {}; onDiscardEmpty(task.id); onClose(); return; }
    commit(); onClose();
  };
  const submit = e => { e && e.preventDefault(); close(); };
  const on = task && !!task.timerStartedAt;
  // Documents on a saved task are stored right away; on a new task they wait in the form until Save.
  const files = task ? (task.files || []) : (form.files || []);
  const addFiles = async fs => {
    const metas = await onUpload(fs);
    if (!metas.length) return;
    if (task) onAttach(task.id, metas); else setForm(f => ({ ...f, files: [...(f.files || []), ...metas] }));
  };
  const removeFile = f => {
    if (task) onRemoveFile(f, task.id);
    else { setForm(x => ({ ...x, files: x.files.filter(y => y.id !== f.id) })); onDiscard([f]); }
  };
  const cancel = close;
  // Files dropped onto the window while this sheet is open get attached here.
  if (dropRef) dropRef.current = addFiles;
  const chooseFiles = () => pickFiles().then(fs => { if (fs.length) addFiles(fs); });
  const inProgress = oneAtATime ? allTasks.filter(o => o.status === 'doing' && o.id !== task?.id) : [];
  const blocker = task?.status === 'blocked' && task.blockedBy ? allTasks.find(o => o.id === task.blockedBy) : null;
  const blocking = task ? allTasks.filter(o => o.status === 'blocked' && o.blockedBy === task.id) : [];
  const generatedFrom = task?.generatedFrom ? allTasks.find(o => o.id === task.generatedFrom) : null;
  const followUps = task ? allTasks.filter(o => o.generatedFrom === task.id) : [];
  const autoRules = rules.filter(r => r.enabled && r.project && norm(r.project) === norm(form.project) && r.trigger !== 'created' && !(r.action === 'copy' && (task?.followUps || {})[r.id]));
  const overdue = form.deadline && form.status !== 'done' && dayDiff(form.deadline) < 0;
  const doneCount = form.checklist.filter(c => c.done).length;
  const canUpload = storageOk !== false;

  return (
    <SheetFrame mode={mode} open={open} onClose={cancel} onPick={onPick && (id => { if (id === task.id) return; if (isEmpty()) { clearTimeout(timer.current); pending.current = {}; onDiscardEmpty(task.id); } else commit(); onPick(id); })}>
      <form onSubmit={submit} className="flex h-full min-h-0 flex-col" autoComplete="off"
        onKeyDown={e => {
          if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); submit(); return; }
          // Alt + a letter jumps to a field: Status, Bucket, platForm, deadLine, Priority, Assignee.
          const fid = e.altKey && !e.ctrlKey && !e.metaKey && { s: 't-status', b: 't-bucket', f: 't-project', l: 't-deadline', p: 't-priority', a: 't-assignee' }[e.code.replace('Key', '').toLowerCase()];
          const el = fid && document.getElementById(fid);
          if (!el) return;
          e.preventDefault(); e.stopPropagation(); el.focus();
          if (el.tagName === 'BUTTON' && fid !== 't-priority') el.click();
        }}>
        {/* Header */}
        <div className={cn('flex h-12 shrink-0 items-center gap-2 border-b px-3 text-xs text-muted-foreground', mode !== 'window' && 'pr-12')}>
          {mode !== 'window' && (
            <>
              <DropdownMenu align="start"
                trigger={p => <button {...p} type="button" aria-label="How tasks open" title="How tasks open" className="flex size-7 items-center justify-center rounded-md hover:bg-muted hover:text-foreground">{(OPEN_MODES.find(m => m.id === mode) || OPEN_MODES[0]).icon}</button>}
                items={[
                  { label: 'Open in new window', icon: <I.external />, onSelect: () => { commit(); onPopOut(); } },
                  'sep',
                  ...OPEN_MODES.map(m => ({ label: m.label, icon: m.icon, shortcut: mode === m.id ? '✓' : undefined, onSelect: () => onMode(m.id) })),
                ]} />
              <button type="button" onClick={() => { commit(); onPopOut(); }} aria-label="Open in new window" title="Open in new window"
                className="flex size-7 items-center justify-center rounded-md hover:bg-muted hover:text-foreground"><I.external className="size-3.5" /></button>
              <span className="mx-1 h-4 w-px bg-border" aria-hidden="true" />
            </>
          )}
          <span id="sheet-title" className="text-sm font-medium text-foreground">{task.title || form.title ? 'Task' : 'New task'}</span>
          {task && <span className="shrink-0">Created {fmtDay(task.createdAt)}</span>}
          {generatedFrom && <span className="inline-flex shrink-0 items-center gap-1"><I.zap className="size-3" />Auto</span>}
        </div>

        {/* Body */}
        <div className={cn('relative flex-1 overflow-y-auto py-4', mode === 'side' ? 'px-3' : 'px-6')}>
          <div className={cn(mode !== 'side' && 'mx-auto w-full max-w-3xl')}>

          {task.inbox && (
            <div className="mx-2 mb-3 flex items-center gap-3 rounded-lg border border-blue-500/30 bg-blue-500/10 px-3 py-2 text-sm">
              <I.inbox className="size-4 shrink-0 text-blue-600 dark:text-blue-400" />
              <span className="min-w-0 flex-1">In your Inbox from quick capture. Accept it, or give it a {labels.platform.toLowerCase()}, to move it to Open.</span>
              {onAccept && <Button type="button" size="sm" onClick={() => { commit(); onAccept(task.id); }}>Accept</Button>}
            </div>
          )}

          <textarea ref={titleRef} rows={1} value={form.title} onChange={set('title')} placeholder="Task title" aria-label="Task title"
            onKeyDown={e => { if (e.key === 'Enter' && !e.metaKey && !e.ctrlKey) e.preventDefault(); }}
            style={{ fieldSizing: 'content' }}
            className="block w-full resize-none rounded-md border border-transparent px-2 py-1 text-lg font-semibold leading-snug placeholder:text-muted-foreground/60 hover:bg-muted/60 focus-visible:outline-none focus-visible:border-input focus-visible:bg-background ui-quiet" />

          {/* Properties */}
          <div className="mt-3 grid gap-0.5 px-2">
            <PropRow label={labels.status} htmlFor="t-status">
              <Select id="t-status" variant="ghost" value={form.stage ? `${form.status}|${form.stage}` : form.status}
                onChange={v => { const [st, sg] = v.split('|'); change({ status: st, stage: sg || '' }); }}
                options={statusList(stages).map(x => ({ value: x.builtin ? x.group : `${x.group}|${x.id}`, label: x.name, group: GROUP_HEAD[x.group], node: <DefPill def={x} /> }))} />
            </PropRow>
            <PropRow label={labels.priority}>
              <div role="radiogroup" aria-label="Priority" className="inline-flex rounded-md bg-muted p-0.5 ml-1">
                {['low', 'normal', 'high'].map(pid => (
                  <button key={pid} id={form.priority === pid ? 't-priority' : undefined} type="button" role="radio" aria-checked={form.priority === pid} onClick={() => set('priority')(pid)}
                    className={cn('inline-flex h-7 items-center gap-1 rounded px-2.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring',
                      form.priority === pid ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground')}>
                    {pid === 'high' && <I.flag className={cn('size-3', form.priority === 'high' && 'text-red-600 dark:text-red-400')} />}{P[pid].label}
                  </button>
                ))}
              </div>
            </PropRow>
            <PropRow label={labels.assignee} htmlFor="t-assignee">
              {members ? (
                // In a team (0.20): pick a member. Type to find someone by name, role or team.
                <Select id="t-assignee" variant="ghost" value={(memberFor(form.assignee, members) || {}).name || form.assignee} placeholder="Add assignee" searchable
                  onChange={v => change({ assignee: v })}
                  options={[{ value: '', label: 'Unassigned' }, ...(form.assignee && !memberFor(form.assignee, members) ? [{ value: form.assignee, label: form.assignee }] : []),
                    ...members.map(m => ({ value: m.name, label: m.name, search: peopleMeta[m.name] || '', icon: <Avatar name={m.name} className="h-5 w-5 [&_span]:text-[9px]" /> }))]} />
              ) : <Combobox id="t-assignee" value={form.assignee} onChange={set('assignee')} options={people} placeholder="Add assignee" hideIcon inputClassName={ghostField} />}
            </PropRow>
            {teams && (
              <PropRow label="Teams" htmlFor="t-teams">
                <Select id="t-teams" variant="ghost" multiple value={(task && task.teams) || []} placeholder="Add teams" searchable={false} renderValue={sel => <span className="truncate">{sel.map(o => o.label).join(', ')}</span>}
                  onChange={v => change({ teams: v })} options={teams.map(t => ({ value: t.id, label: t.name }))} />
              </PropRow>
            )}
            <PropRow label={labels.bucket} htmlFor="t-bucket">
              <Combobox id="t-bucket" value={form.bucket} onChange={set('bucket')} options={buckets} placeholder={`Add ${labels.bucket.toLowerCase()}`} hideIcon inputClassName={ghostField}
                createLabel={v => `Use “${v}”`} icon={() => <I.layers className="text-muted-foreground" />} />
            </PropRow>
            {task && task.bucket && joinedLate(task, bucketMap[norm(task.bucket)]) && (() => {
              const b = bucketMap[norm(task.bucket)], cur = task.addedReason === 'planned' ? 'planned' : (AR[task.addedReason] ? task.addedReason : '');
              return (
                <PropRow label="Added later" htmlFor="t-reason">
                  <div className="flex min-w-0 items-center gap-2">
                    <Select id="t-reason" variant="ghost" value={cur} onChange={v => change({ addedReason: v })} searchable={false} className="!w-auto shrink-0"
                      renderValue={o => o.value ? o.node : <span className="inline-flex items-center gap-1.5 text-amber-700 dark:text-amber-300"><I.alert className="size-3.5" />Why was it added?</span>}
                      options={[
                        { value: '', label: 'No reason yet', node: <span className="text-muted-foreground">No reason yet</span> },
                        ...ADD_REASONS.map(r => ({ value: r.id, label: r.label, group: 'Reason', node: <span className="inline-flex items-center gap-1.5"><span className={cn('size-2 rounded-full', r.dot)} />{r.label}</span> })),
                        { value: 'planned', label: 'Part of the plan', group: 'Not added scope', node: <span className="inline-flex items-center gap-1.5 text-muted-foreground"><I.check className="size-3.5" />Part of the plan</span> },
                      ]} />
                    <span className="truncate text-xs text-muted-foreground" title={`Joined ${b.name} on ${fmtDay(joinedAt(task))}, after it started on ${shortDate(b.start)}`}>
                      {cur === 'planned' ? 'Not counted as added' : `joined ${fmtDay(joinedAt(task))}, after ${b.name} started`}
                    </span>
                  </div>
                </PropRow>
              );
            })()}
            <PropRow label={labels.platform} htmlFor="t-project">
              <Combobox id="t-project" value={form.project} onChange={set('project')} options={projects} placeholder={`Add ${labels.platform.toLowerCase()}`} hideIcon inputClassName={ghostField}
                createLabel={v => `Use “${v}”`} icon={v => <PIcon name={v} className="text-muted-foreground" />} />
            </PropRow>
            <PropRow label={labels.deadline} htmlFor="t-deadline">
              {bucketEnds[norm(form.bucket)] ? (() => {
                const lock = bucketEnds[norm(form.bucket)], val = form.deadline && form.deadline <= lock.end ? form.deadline : lock.end, own = val !== lock.end;
                return (
                  <div className="flex min-w-0 items-center gap-1" title={lockText(lock, labels.bucket, own)}>
                    <DatePicker id="t-deadline" value={val} onChange={set('deadline')} variant="ghost" icon={false} max={lock.end}
                      note={lockNote(lock)} resetLabel={`${labels.bucket} end`} onReset={() => set('deadline')('')}
                      format={{ weekday: 'short', month: 'short', day: 'numeric' }}
                      className={cn('h-8 !w-auto shrink-0 px-2 hover:bg-muted', overdue && 'text-red-600 dark:text-red-400 font-medium')} />
                    <span className="truncate text-xs text-muted-foreground">{own ? `before ${form.bucket} ends ${dueDate(lock.end)}` : `${form.bucket} end`}</span>
                  </div>
                );
              })() : (
              <DatePicker id="t-deadline" value={form.deadline} onChange={set('deadline')} variant="ghost" icon={false} placeholder="Add deadline"
                format={{ weekday: 'short', month: 'short', day: 'numeric' }}
                className={cn('h-8 px-2 hover:bg-muted', overdue && 'text-red-600 dark:text-red-400 font-medium')} />
              )}
            </PropRow>
            {task && (
              <PropRow label={labels.time}>
                <div className="flex items-center gap-1 pl-2">
                  <span className={cn('tnum min-w-[4.5rem] text-sm font-medium', on && 'text-emerald-600 dark:text-emerald-400')}>{<Elapsed task={task} />}</span>
                  <Button size="sm" variant={on ? 'default' : 'outline'} className="h-7 px-2.5" onClick={() => onToggle(task.id)}>
                    {on ? <><I.pause className="size-3" />Pause</> : <><I.play className="size-3" />Start</>}
                  </Button>
                  {elapsed(task) > 0 && <button type="button" onClick={() => onReset(task.id)} aria-label="Reset timer" className={cn(hoverAct, 'opacity-100')}><I.reset className="size-3.5" /></button>}
                </div>
              </PropRow>
            )}
            {blocker && <PropRow label="Blocked by"><MiniLink t={blocker} tone="red" onOpen={onOpen} /></PropRow>}
            {blocking.length > 0 && <PropRow label="Blocking"><div className="grid">{blocking.map(b => <MiniLink key={b.id} t={b} onOpen={onOpen} />)}</div></PropRow>}
            {generatedFrom && <PropRow label="Copied from"><MiniLink t={generatedFrom} onOpen={onOpen} /></PropRow>}
            {followUps.length > 0 && <PropRow label="Follow-ups"><div className="grid">{followUps.map(f => <MiniLink key={f.id} t={f} onOpen={onOpen} />)}</div></PropRow>}
          </div>

          {/* Heads-ups */}
          {((form.status === 'doing' && task?.status !== 'doing' && inProgress.length > 0) || (blocker && form.status !== 'blocked') || (autoRules.length > 0 && form.status !== 'done')) && (
            <div className="mt-3 grid gap-1.5 px-2">
              {form.status === 'doing' && task?.status !== 'doing' && inProgress.length > 0 && (
                <Note tone="amber"><I.flag className="mt-0.5 size-3 shrink-0" />
                  <span>This blocks {inProgress.length === 1 ? `“${inProgress[0].title}”` : `${inProgress.length} in-progress tasks`}.</span></Note>
              )}
              {blocker && form.status !== 'blocked' && <Note><I.x className="mt-0.5 size-3 shrink-0" /><span>This removes the blocker.</span></Note>}
              {autoRules.length > 0 && form.status !== 'done' && (
                <Note><I.zap className="mt-0.5 size-3 shrink-0" /><span>{autoRules.slice(0, 2).map(r => `${(TRIG[r.trigger] || { short: 'Automation' }).short}: ${(ACT[r.action] || { label: '' }).label} ${targetText(r)}.`).join(' ')}{autoRules.length > 2 ? ` And ${autoRules.length - 2} more.` : ''}</span></Note>
              )}
            </div>
          )}

          {/* Description */}
          <div className="mt-5">
            <SectionHead>Description</SectionHead>
            <textarea id="t-desc" value={form.description} onChange={set('description')} placeholder="Add details, links or acceptance criteria…" aria-label="Description"
              style={{ fieldSizing: 'content', minHeight: '4.5rem', maxHeight: '45vh' }}
              className="block w-full resize-none rounded-md border border-transparent px-2 py-1.5 text-sm leading-relaxed placeholder:text-muted-foreground hover:bg-muted/60 focus-visible:outline-none focus-visible:border-input focus-visible:bg-background ui-quiet" />
          </div>

          {/* Checklist */}
          <div className="mt-4">
            <SectionHead right={form.checklist.length > 0 && <span className="tnum text-xs text-muted-foreground">{doneCount}/{form.checklist.length}</span>}>Checklist</SectionHead>
            <Checklist items={form.checklist} onChange={list => { setForm(f => ({ ...f, checklist: list })); if (task) onPatch(task.id, { checklist: list }); }} />
          </div>

          {/* Documents */}
          <div className="mt-4">
            <SectionHead right={canUpload && (
              <DropdownMenu
                trigger={p => (
                  <button {...p} type="button" disabled={busy}
                    className="inline-flex h-7 items-center gap-1.5 rounded-md px-2 text-xs font-medium text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-50">
                    <I.paperclip className="size-3.5" />{busy ? 'Adding…' : 'Attach'}<I.down className="size-3" />
                  </button>
                )}
                items={[
                  { label: 'Upload new files', icon: <I.upload />, onSelect: chooseFiles },
                  { label: 'Choose from Documents', icon: <I.file />, onSelect: () => { if (task) onLinkExisting(task.id); } },
                ]} />
            )}>Documents{files.length > 0 && <span className="ml-1 font-normal">({files.length})</span>}</SectionHead>
            {files.map(f => <CompactFile key={f.id} f={f} onPreview={onPreview} onDownload={onDownload} onRemove={removeFile} />)}
            {files.length === 0 && (canUpload
              ? <button type="button" onClick={chooseFiles} className="flex h-9 w-full items-center gap-2 rounded-md border border-dashed px-3 text-left text-xs text-muted-foreground hover:bg-muted/60 hover:text-foreground">
                  <I.upload className="size-3.5" />Drag files here, or choose files
                </button>
              : <p className="px-2 text-xs text-muted-foreground">File storage isn’t available in this view.</p>)}
          </div>
          </div>
        </div>

        {/* Footer */}
        <div className="flex shrink-0 items-center gap-2 border-t px-4 py-2.5">
          {task && <Button variant="ghost" size="icon-sm" className={cn("text-muted-foreground", danger)} onClick={onDelete} aria-label="Delete task"><I.trash /></Button>}
          <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground"><I.check className="size-3.5" />Changes save automatically</span>
          <div className="flex-1" />
          <Button type="submit" variant="outline" size="sm">Close</Button>
        </div>
      </form>
    </SheetFrame>
  );
}

function Checklist({ items, onChange }) {
  const [text, setText] = useState('');
  const [editing, setEditing] = useState(null); // { id, value }
  const add = () => { const v = text.trim(); if (!v) return; onChange([...items, { id: newId(), text: v, done: false }]); setText(''); };
  // Click an item's text to edit it. Enter or clicking away saves, Esc cancels, and clearing it removes the item.
  const saveEdit = () => {
    if (!editing) return;
    const v = editing.value.trim(), cur = items.find(x => x.id === editing.id);
    setEditing(null);
    if (!cur || v === cur.text) return;
    onChange(v ? items.map(x => x.id === editing.id ? { ...x, text: v } : x) : items.filter(x => x.id !== editing.id));
  };
  return (
    <div className="grid">
      {items.map(it => (
        <div key={it.id} className="group flex min-h-8 items-center gap-2.5 rounded-md px-2 hover:bg-muted/60">
          <Checkbox checked={it.done} label={it.text} onChange={v => onChange(items.map(x => x.id === it.id ? { ...x, done: v } : x))} />
          {editing && editing.id === it.id ? (
            <input autoFocus value={editing.value} aria-label="Edit checklist item"
              onChange={e => setEditing({ id: it.id, value: e.target.value })}
              onFocus={e => { const n = e.target.value.length; e.target.setSelectionRange(n, n); }}
              onKeyDown={e => {
                if (e.key === 'Enter') { e.preventDefault(); saveEdit(); }
                if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setEditing(null); }
              }}
              onBlur={saveEdit}
              className="-mx-1 h-7 min-w-0 flex-1 rounded border px-1 text-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring ui-field" />
          ) : (
            <span role="button" tabIndex={0} title="Click to edit"
              onClick={() => setEditing({ id: it.id, value: it.text })}
              onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); setEditing({ id: it.id, value: it.text }); } }}
              className={cn('-mx-1 flex-1 cursor-text rounded px-1 py-1 text-sm hover:bg-muted focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring', it.done && 'text-muted-foreground line-through')}>{it.text}</span>
          )}
          <button type="button" className={cn(hoverAct, 'h-6 w-6', danger)} aria-label={`Remove ${it.text}`}
            onClick={() => onChange(items.filter(x => x.id !== it.id))}><I.x className="size-3.5" /></button>
        </div>
      ))}
      <div className="flex h-8 items-center gap-2.5 px-2">
        <I.plus className="text-muted-foreground" />
        <input value={text} onChange={e => setText(e.target.value)} placeholder="Add item" aria-label="Add checklist item"
          className="h-8 min-w-0 flex-1 bg-transparent text-sm placeholder:text-muted-foreground focus-visible:outline-none"
          onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); add(); } }} onBlur={add} />
      </div>
    </div>
  );
}

export function TimeSummary({ tasks, onHide }) {
  const now = Date.now();
  const d0 = new Date(); d0.setHours(0, 0, 0, 0);
  const today = d0.getTime();
  const w = new Date(d0); w.setDate(w.getDate() - ((w.getDay() + 6) % 7));
  const week = w.getTime();
  let todayMs = 0, weekMs = 0; const byProject = {};
  tasks.forEach(t => {
    todayMs += trackedIn(t, today, now);
    const wm = trackedIn(t, week, now);
    weekMs += wm;
    if (wm) { const k = t.project || 'No project'; byProject[k] = (byProject[k] || 0) + wm; }
  });
  const rows = Object.entries(byProject).sort((a, b) => b[1] - a[1]);
  const tile = 'flex min-w-0 flex-col gap-3 rounded-xl border px-4 py-3.5 ui-card';
  const big = 'tnum text-[22px] font-semibold leading-tight tracking-tight';
  const btn = 'flex size-7 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring';
  return (
    <div className="mt-6 grid grid-cols-[repeat(auto-fit,minmax(14rem,1fr))] gap-2.5">
      <div className={cn(tile, 'justify-between')}>
        <div className="-my-1 -mr-2 flex items-center gap-1.5 text-xs text-muted-foreground">
          <I.timer className="size-3.5" /><span className="flex-1">Tracked</span>
          <span className="group/tip relative flex">
            <button type="button" aria-label="About the time summary" className={btn}><I.info className="size-3.5" /></button>
            <span role="tooltip" className="pointer-events-none absolute right-0 top-full z-10 mt-1.5 w-56 rounded-md bg-foreground px-2.5 py-1.5 text-xs leading-snug text-background opacity-0 transition-opacity group-hover/tip:opacity-100 group-focus-within/tip:opacity-100">
              Time from your timers. Each tile shows this week for one platform.
            </span>
          </span>
          <button type="button" onClick={onHide} aria-label="Hide time summary" title="Hide time summary" className={btn}><I.x className="size-3.5" /></button>
        </div>
        <div className="flex gap-6">
          <div><div className="text-xs text-muted-foreground">Today</div><div className={big}>{fmtShort(todayMs)}</div></div>
          <div><div className="text-xs text-muted-foreground">This week</div><div className={big}>{fmtShort(weekMs)}</div></div>
        </div>
      </div>
      {rows.map(([name, ms]) => {
        const pct = weekMs ? Math.round(ms / weekMs * 100) : 0;
        return (
          <div key={name} className={tile}>
            <div className="flex min-w-0 items-center gap-2">
              <span className="flex size-[26px] shrink-0 items-center justify-center rounded-md bg-muted text-foreground"><PIcon name={name} className="size-3.5" /></span>
              <span className="truncate text-sm font-medium">{name}</span>
              <span className="tnum ml-auto text-xs text-muted-foreground">{pct}%</span>
            </div>
            <div className={big}>{fmtShort(ms)}</div>
            <div className="h-1 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full bg-primary" style={{ width: `${Math.max(3, pct)}%` }} /></div>
          </div>
        );
      })}
      {rows.length === 0 && (
        <div className={cn(tile, 'justify-center text-sm text-muted-foreground')}>Start a timer on any task to see time per platform.</div>
      )}
    </div>
  );
}
