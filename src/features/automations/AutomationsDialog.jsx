// The Automations dialog: rules shown as sentences, grouped by what starts them. What a rule can contain comes from lib/model.jsx.
import { useState, useEffect } from 'react';
import { cn, norm } from '../../lib/base.js';
import { I } from '../../components/icons.jsx';
import { Button, Avatar, DropdownMenu, Select, Switch, Dialog } from '../../components/ui.jsx';
import { PIcon, TRIGGERS, HOUR_OPTIONS, DUE_IN_OPTIONS, STALE_OPTIONS, defaultWhen, ACTIONS, COND_FIELDS, COND, condDefault, statusKeyOf, DEADLINE_OPTIONS, TRIG, ACT, P, newId, BUCKET_STATUSES, BS, BucketStatusPill, GROUP_HEAD, statusList } from '../../lib/model.jsx';
import { danger } from '../../lib/store.js';
import { PriorityPill, DefPill } from '../../components/task-bits.jsx';

/* Automations (0.19.12): grouped by what sets them off. Each group's heading is the event
   ("When a task in Any project becomes overdue"), and each thing it does is a line under it.
   Every word in a box is a dropdown. Grouping is only how the list is shown: rules are stored
   and synced exactly as before, one rule per action. Changing a heading changes every rule in it.
   0.19.14: the heading can carry the trigger's own words (statuses, hours, days…) and "Only if" lines,
   which belong to the heading too, so they're kept on every rule of the group. */
const TRIGGER_ICON = { created: 'plus', started: 'play', blocked: 'ban', unblocked: 'refresh', done: 'check', reopened: 'reset', due_soon: 'calendar', overdue: 'alert', checklist: 'listCheck', assigned: 'user', high: 'flag', file_added: 'paperclip', moved: 'arrowRight',
  timer_started: 'play', timer_paused: 'pause', timer_long: 'timer', status_to: 'circleDot', status_from: 'circleDot', priority_to: 'flag', assigned_to: 'user', deadline_changed: 'calendar', bucket_added: 'layers', due_in: 'calendar', stale: 'loader', bucket_moved: 'layers' };
const ruleGroupKey = r => r.scope === 'bucket' ? `b|${r.status}` : `t|${norm(r.project)}|${r.trigger}|${JSON.stringify(r.when || null)}|${JSON.stringify(r.only || [])}`;
// A box you can type in, sized to its text, that sits in a sentence next to the dropdown words.
const WordInput = ({ value, onChange, placeholder, label, className }) => (
  <input value={value || ''} onChange={e => onChange(e.target.value)} placeholder={placeholder} aria-label={label}
    style={{ width: `calc(${Math.min(Math.max(String(value || '').length, (placeholder || '').length, 4), 30)}ch + 1.25rem)` }}
    className={cn('h-7 max-w-full rounded-md border border-border px-2 text-[13px] text-foreground placeholder:text-muted-foreground transition-colors hover:border-foreground/20 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring ui-fill', className)} />
);
const MULTI_WORD = 'h-auto min-h-7 max-w-full py-[3px]';
export function AutomationsDialog({ open, onClose, rules, projects, people, me, stages = [], buckets = [], onSave, onOpenNotifications, bucketNoun = 'Bucket' }) {
  // Notifications live in Settings since 0.19.13. They're still rules, kept out of this list and saved back untouched.
  const isNote = r => r.action === 'notify' && r.scope !== 'bucket';
  const [draft, setDraft] = useState(() => rules.filter(r => !isNote(r)));
  useEffect(() => { if (open) setDraft(rules.filter(r => !isNote(r))); }, [open]);
  const bnoun = bucketNoun.toLowerCase();
  const upd = (id, patch) => setDraft(d => d.map(r => r.id === id ? { ...r, ...patch } : r));
  const updGroup = (g, patch) => { const ids = new Set(g.rules.map(r => r.id)); setDraft(d => d.map(r => ids.has(r.id) ? { ...r, ...patch } : r)); };
  const removeIds = ids => setDraft(d => d.filter(r => !ids.includes(r.id)));
  const problem = r => {
    if (r.scope === 'bucket') return (r.title || '').trim() ? null : 'Type a title for the task.';
    const a = ACT[r.action] || {};
    if (a.target !== 'none' && !a.optional && (!r.target || !String(r.target).trim())) return a.target === 'text' ? 'Type the checklist items.' : 'Choose what to set.';
    if ((r.action === 'copy' || r.action === 'move') && r.project && norm(r.project) === norm(r.target)) return 'Pick a different project than the one the task is in.';
    return null;
  };
  // Problems with the heading or its "Only if" lines, shown once under the heading.
  const groupProblem = f => {
    if (f.scope === 'bucket') return null;
    const arg = (TRIG[f.trigger] || {}).arg, w = f.when || {};
    if (arg === 'statuses' && !(w.statuses || []).length) return 'Pick at least one status.';
    if ((f.only || []).some(c => c.field === 'status' && !(c.value || []).length)) return 'Pick a status for “Only if”, or remove it.';
    return null;
  };
  const valid = draft.every(r => !problem(r) && !groupProblem(r));
  const helpPlatform = projects.find(p => /help/i.test(p)) || '';
  const bucketRule = (status = 'ready') => ({ scope: 'bucket', trigger: 'bucket_status', status, action: 'create', title: '{bucket}', target: helpPlatform, assignee: '', days: '7' });
  const statusOptions = statusList(stages).map(x => ({ value: statusKeyOf(x), label: x.name, group: GROUP_HEAD[x.group], node: <DefPill def={x} /> }));
  // "Waiting" statuses for the idea: Blocked plus your own review or ready ones.
  const waiting = ['blocked', ...statusList(stages).filter(x => !x.builtin && /review|ready|wait/i.test(x.name || '')).map(statusKeyOf)];
  const ideas = [
    { title: 'In progress when the timer starts', text: 'Move a To do task to In progress when you start its timer.', rule: { trigger: 'timer_started', action: 'status', target: 'doing', only: [{ field: 'status', op: 'is', value: ['todo'] }] } },
    { title: 'Pause the timer while waiting', text: 'Pause the timer when a task moves to Blocked or a review status.', rule: { trigger: 'status_to', when: { statuses: waiting }, action: 'stop_timer', target: '' } },
    { title: 'Catch forgotten timers', text: 'Pause a timer that has run for 4 hours.', rule: { trigger: 'timer_long', when: { hours: '4' }, action: 'stop_timer', target: '' } },
    { title: 'Nudge stuck work', text: 'Make a task High priority when it has been In progress for 3 days.', rule: { trigger: 'stale', when: { status: 'doing', days: '3' }, action: 'priority', target: 'high' } },
    { title: `Hand off when ${bnoun} is ready`, text: `Create a task for the ${bnoun} when it moves to ${BS.ready ? BS.ready.label : 'Ready for dev'}.`, rule: bucketRule('ready') },
    { title: 'Finish tasks automatically', text: 'Mark a task done when its checklist is finished.', rule: { trigger: 'checklist', action: 'status', target: 'done' } },
    { title: 'Flag overdue work', text: 'Make a task High priority when it becomes overdue.', rule: { trigger: 'overdue', action: 'priority', target: 'high' } },
    { title: 'Assign new tasks to me', text: 'Every new task starts assigned to you.', rule: { trigger: 'created', action: 'assign', target: me } },
    { title: 'Claim what you start', text: 'Assign a task to you when its timer starts.', rule: { trigger: 'timer_started', action: 'assign', target: me } },
    { title: 'Give new tasks a deadline', text: 'New tasks without a date are due in a week.', rule: { trigger: 'created', action: 'deadline', target: '7' } },
    { title: 'Start with a checklist', text: 'Add Brief, Design and Review to every new task.', rule: { trigger: 'created', action: 'checklist', target: 'Brief, Design, Review' } },
    { title: 'Reopened work goes to the top', text: 'Make a task High priority when it’s reopened.', rule: { trigger: 'reopened', action: 'priority', target: 'high' } },
  ].filter(i => !draft.some(r => !r.project && r.trigger === i.rule.trigger && r.action === i.rule.action && (i.rule.scope === 'bucket' ? r.status === i.rule.status : r.target === i.rule.target)));
  const add = (rule = {}) => setDraft(d => [...d, { id: 'r-' + newId(), enabled: true, project: '', trigger: 'done', action: 'copy', target: '', ...rule }]);
  // Groups, in the order their first rule appears.
  const groups = [];
  { const byKey = {}; draft.forEach(r => { const k = ruleGroupKey(r); if (!byKey[k]) groups.push(byKey[k] = { key: k, rules: [] }); byKey[k].rules.push(r); }); }
  const usedTrigger = id => draft.some(r => r.scope !== 'bucket' && !r.project && r.trigger === id);
  const usedGroup = k => groups.some(g => g.key === k);
  // A new task automation starts on an event that isn't in the list yet, so it gets its own group.
  const addTask = () => { const t = TRIGGERS.find(x => !x.hidden && !usedTrigger(x.id)) || TRIGGERS[0]; add({ trigger: t.id, when: defaultWhen(t.id), action: 'priority', target: 'high' }); };
  const addBucket = () => { const s = BUCKET_STATUSES.find(x => !usedGroup(`b|${x.id}`)) || BUCKET_STATUSES[0]; add(bucketRule(s.id)); };
  const addToGroup = g => {
    const f = g.rules[0];
    if (f.scope === 'bucket') return add(bucketRule(f.status));
    const free = ACTIONS.find(a => a.id !== 'notify' && !g.rules.some(r => r.action === a.id)) || ACTIONS[0];
    add({ project: f.project, trigger: f.trigger, ...(f.when ? { when: f.when } : {}), ...(f.only && f.only.length ? { only: f.only } : {}), action: free.id, target: '' });
  };
  const projectOptions = (none = 'Any project') => [
    { value: '', label: none },
    ...projects.map(p => ({ value: p, label: p, icon: <PIcon name={p} className="size-3.5 text-muted-foreground" /> })),
  ];
  // Typing a name that isn't on any task yet offers it, as the old person box did.
  const newPerson = v => ({ value: v, label: `Assign to “${v}”`, icon: <Avatar name={v} className="h-5 w-5" /> });
  const peopleOptions = v => [...new Set([...(people || []), ...(v ? [v] : [])])].map(p => ({ value: p, label: p, icon: <Avatar name={p} className="h-5 w-5" /> }));
  const priorityOptions = ['high', 'normal', 'low'].map(x => ({ value: x, label: P[x].label, node: <PriorityPill priority={x} /> }));
  const bucketOptions = v => [...new Set([...buckets, ...(v ? [v] : [])])].map(b => ({ value: b, label: b, icon: <I.layers className="size-3.5 text-muted-foreground" /> }));
  const targetField = r => {
    const kind = (ACT[r.action] || ACT.copy).target;
    const setT = v => upd(r.id, { target: v });
    if (kind === 'project') return <Select variant="word" label="Project" value={r.target} onChange={setT} placeholder="a project" options={projectOptions().slice(1)} />;
    if (kind === 'status') return <Select variant="word" label="Status" value={r.target} onChange={setT} placeholder="a status" searchable={false} options={statusOptions} />;
    if (kind === 'priority') return <Select variant="word" label="Priority" value={r.target} onChange={setT} placeholder="a priority" searchable={false} options={priorityOptions} />;
    if (kind === 'days') return <Select variant="word" label="Deadline" value={r.target} onChange={setT} placeholder="a date" searchable={false}
      options={DEADLINE_OPTIONS.map(([v, l]) => ({ value: v, label: l }))} />;
    if (kind === 'bucket') return <Select variant="word" label={bucketNoun} value={r.target} onChange={setT} placeholder={`a ${bnoun}`} searchable options={bucketOptions(r.target)}
      creatable={v => ({ value: v, label: `Move to “${v}”`, icon: <I.plus className="size-3.5 text-muted-foreground" /> })} />;
    if (kind === 'text') return <WordInput value={r.target} onChange={setT} placeholder={r.action === 'notify' ? 'Message (optional)' : 'Brief, Design, Review'} label={r.action === 'notify' ? 'Message' : 'Checklist items'} />;
    if (kind === 'none') return null;
    return <Select variant="word" label="Person" value={r.target} onChange={setT} placeholder="someone" searchable options={peopleOptions(r.target)} creatable={newPerson} />;
  };
  // The trigger's own words, after it in the heading.
  const whenFields = (g, f) => {
    const arg = (TRIG[f.trigger] || {}).arg; if (!arg) return null;
    const w = f.when || defaultWhen(f.trigger) || {};
    const setW = patch => updGroup(g, { when: { ...w, ...patch } });
    const opts = list => list.map(([v, l]) => ({ value: v, label: l }));
    if (arg === 'statuses') return <Select variant="word" multiple className={MULTI_WORD} label="Statuses" value={w.statuses || []} onChange={v => setW({ statuses: v })} placeholder="a status" searchable={false}
      options={statusOptions} footer={() => <div className="px-2 py-1 text-xs text-muted-foreground">Pick one or more.</div>} />;
    if (arg === 'hours') return <Select variant="word" label="Hours" value={w.hours} onChange={v => setW({ hours: v })} searchable={false} options={opts(HOUR_OPTIONS)} />;
    if (arg === 'days') return <Select variant="word" label="Days" value={w.days} onChange={v => setW({ days: v })} searchable={false} options={opts(DUE_IN_OPTIONS)} />;
    if (arg === 'stale') return <>
      <Select variant="word" label="Status" value={w.status} onChange={v => setW({ status: v })} placeholder="a status" searchable={false} options={statusOptions} />
      <span>for</span>
      <Select variant="word" label="Days" value={w.days} onChange={v => setW({ days: v })} searchable={false} options={opts(STALE_OPTIONS)} />
    </>;
    if (arg === 'priority') return <Select variant="word" label="Priority" value={w.priority} onChange={v => setW({ priority: v })} searchable={false} options={priorityOptions} />;
    if (arg === 'person') return <Select variant="word" label="Person" value={w.person || ''} onChange={v => setW({ person: v })} searchable creatable={newPerson}
      options={[{ value: '', label: 'anyone' }, ...peopleOptions(w.person)]} />;
    if (arg === 'bstatus') return <Select variant="word" label={`${bucketNoun} status`} value={w.bstatus} onChange={v => setW({ bstatus: v })} searchable={false}
      options={BUCKET_STATUSES.map(x => ({ value: x.id, label: x.label, node: <BucketStatusPill status={x.id} /> }))} />;
    return null;
  };
  const condValue = (c, setC) => {
    if (c.field === 'timer') return null;
    if (c.field === 'status') return <Select variant="word" multiple className={MULTI_WORD} label="Statuses" value={Array.isArray(c.value) ? c.value : []} onChange={v => setC({ value: v })} placeholder="a status" searchable={false}
      options={statusOptions} footer={() => <div className="px-2 py-1 text-xs text-muted-foreground">Pick one or more.</div>} />;
    if (c.field === 'priority') return <Select variant="word" label="Priority" value={c.value} onChange={v => setC({ value: v })} searchable={false} options={priorityOptions} />;
    return <Select variant="word" label="Person" value={c.value || ''} onChange={v => setC({ value: v })} searchable creatable={newPerson}
      options={[{ value: '', label: 'nobody' }, ...peopleOptions(c.value)]} />;
  };
  const rowBtn = 'flex items-center gap-2 py-2 text-[13px] text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-ring';
  const onCount = draft.filter(r => r.enabled).length;
  return (
    <Dialog open={open} onClose={onClose} title="Automations" className="max-w-3xl"
      description={<>Click any word in a box to change it. Notifications are in <button type="button" onClick={onOpenNotifications} className="underline underline-offset-4 hover:text-foreground">Settings</button>.</>}
      footer={<>
        {draft.length > 0 && <span className="mr-auto self-center text-sm text-muted-foreground">{onCount} of {draft.length} on</span>}
        <Button variant="outline" onClick={onClose}>Cancel</Button>
        <Button disabled={!valid} onClick={() => onSave([...draft.map(r => ({ ...r, target: String(r.target || '').trim(), ...(r.only && !r.only.length ? { only: undefined } : {}) })), ...rules.filter(isNote)])}>Save automations</Button>
      </>}>
      <div className="grid gap-3">
        {draft.length === 0 && <p className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">No automations yet. Add one, or start from an idea below.</p>}
        {groups.map(g => {
          const f = g.rules[0], isBucket = f.scope === 'bucket';
          const Icon = isBucket ? I.layers : (I[TRIGGER_ICON[f.trigger]] || I.zap);
          const only = f.only || [], gErr = groupProblem(f);
          const setOnly = list => updGroup(g, { only: list.length ? list : undefined });
          return (
            <div key={g.key} className="overflow-hidden rounded-lg border ui-inset">
              <div className="flex items-center gap-3 bg-muted/50 py-2 pl-3.5 pr-2">
                <span className="flex size-7 shrink-0 items-center justify-center rounded-md bg-accent text-muted-foreground"><Icon className="size-3.5" /></span>
                <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-1.5 gap-y-1 text-sm">
                  {isBucket ? <>
                    <span>When a {bnoun} moves to</span>
                    <Select variant="word" label={`${bucketNoun} status`} value={f.status} onChange={v => updGroup(g, { status: v })} searchable={false}
                      options={BUCKET_STATUSES.map(x => ({ value: x.id, label: x.label, node: <BucketStatusPill status={x.id} /> }))} />
                  </> : <>
                    <span>When a task in</span>
                    <Select variant="word" label="Project" value={f.project} onChange={v => updGroup(g, { project: v })} options={projectOptions()} />
                    <Select variant="word" label="When the task" value={f.trigger} onChange={v => updGroup(g, { trigger: v, when: defaultWhen(v) })} searchable={false} menuClassName="min-w-[16rem]"
                      options={TRIGGERS.filter(t => !t.hidden || t.id === f.trigger).map(t => ({ value: t.id, label: (t.menu || t.label) + (t.arg ? ' …' : ''), group: t.group }))}
                      renderValue={o => <span className="truncate">{(TRIG[o.value] || {}).label || o.label}</span>} />
                    {whenFields(g, f)}
                  </>}
                </div>
                <Button variant="ghost" size="icon-sm" className={cn("text-muted-foreground", danger)} aria-label={g.rules.length > 1 ? `Delete these ${g.rules.length} automations` : 'Delete automation'} title="Delete" onClick={() => removeIds(g.rules.map(r => r.id))}><I.trash /></Button>
              </div>
              {gErr && <p className="border-t px-3.5 py-1.5 pl-[3.25rem] text-[0.8rem] text-destructive">{gErr}</p>}
              {only.map((c, i) => {
                const setC = patch => setOnly(only.map((x, j) => j === i ? { ...x, ...patch } : x));
                const def = COND[c.field] || COND_FIELDS[0];
                return (
                  <div key={i} className="flex items-center gap-3 border-t bg-muted/25 py-2 pl-3.5 pr-2">
                    <span className="w-7 shrink-0 text-center text-[11px] font-medium uppercase tracking-wider text-muted-foreground">{i ? 'and' : 'if'}</span>
                    <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-1.5 gap-y-1 text-sm text-muted-foreground">
                      <span>{def.label}</span>
                      <Select variant="word" label="Is or is not" value={c.op} onChange={v => setC({ op: v })} searchable={false} options={def.ops.map(([v, l]) => ({ value: v, label: l }))} />
                      {condValue(c, setC)}
                    </div>
                    <Button variant="ghost" size="icon-sm" className={cn("text-muted-foreground", danger)} aria-label="Remove this condition" title="Remove" onClick={() => setOnly(only.filter((_, j) => j !== i))}><I.x /></Button>
                  </div>
                );
              })}
              {g.rules.map(r => {
                const err = problem(r);
                return (
                  <div key={r.id} className="border-t py-2 pl-3.5 pr-2">
                    <div className="flex items-center gap-3">
                      <span aria-hidden="true" className="w-7 shrink-0 text-center text-sm text-muted-foreground/60">↳</span>
                      <div className={cn('flex min-w-0 flex-1 flex-wrap items-center gap-x-1.5 gap-y-1 text-sm text-muted-foreground transition-opacity', !r.enabled && 'opacity-50')}>
                        {isBucket ? <>
                          <span>create</span>
                          <WordInput value={r.title} onChange={v => upd(r.id, { title: v })} placeholder="{bucket}" label="Task title" />
                          <span>in</span>
                          <Select variant="word" label="Platform" value={r.target || ''} onChange={v => upd(r.id, { target: v })} options={projectOptions('No platform')} />
                          <span>for</span>
                          <Select variant="word" label="Assign to" value={r.assignee || ''} onChange={v => upd(r.id, { assignee: v })} searchable creatable={newPerson}
                            options={[{ value: '', label: 'Nobody' }, ...peopleOptions(r.assignee)]} />
                          <span>due</span>
                          <Select variant="word" label="Due" value={r.days || 'none'} onChange={v => upd(r.id, { days: v })} searchable={false}
                            options={DEADLINE_OPTIONS.map(([v, l]) => ({ value: v, label: l }))} />
                        </> : <>
                          <Select variant="word" label="Then" value={r.action} onChange={v => upd(r.id, { action: v, target: '' })} searchable={false}
                            options={ACTIONS.filter(a => a.id !== 'notify').map(a => ({ value: a.id, label: a.label, divider: a.divider }))} />
                          {targetField(r)}
                        </>}
                      </div>
                      <Switch checked={r.enabled} onChange={v => upd(r.id, { enabled: v })} label="Turn automation on or off" />
                      <Button variant="ghost" size="icon-sm" className={cn("text-muted-foreground", danger)} aria-label="Remove this action" title="Remove" onClick={() => removeIds([r.id])}><I.x /></Button>
                    </div>
                    {err && <p className="ml-10 mt-1 text-[0.8rem] text-destructive">{err}</p>}
                  </div>
                );
              })}
              {isBucket && <p className="border-t px-3.5 py-2 pl-[3.25rem] text-xs text-muted-foreground">{'{bucket}'} becomes the {bnoun}’s name. The task gets the {bnoun}’s description, starts in To do, and is created once per {bnoun}.</p>}
              <div className="flex items-center gap-6 border-t pl-[3.25rem] pr-3">
                <button type="button" onClick={() => addToGroup(g)} className={rowBtn}>
                  <I.plus className="size-3.5" />{isBucket ? 'Also create another task' : 'Also do something else'}
                </button>
                {!isBucket && <DropdownMenu align="start" quiet trigger={t => <button type="button" {...t} className={rowBtn}><I.plus className="size-3.5" />Only if…</button>}
                  items={COND_FIELDS.map(c => ({ label: c.label, onSelect: () => setOnly([...only, condDefault(c.id)]) }))} />}
              </div>
            </div>
          );
        })}
        <div className="flex flex-wrap gap-1">
          <Button variant="ghost" className="text-muted-foreground" onClick={addTask}><I.plus />Task automation</Button>
          <Button variant="ghost" className="text-muted-foreground" onClick={addBucket}><I.layers />{bucketNoun} automation</Button>
        </div>
        {ideas.length > 0 && (
          <div className="mt-1">
            <div className="mb-2 text-xs font-medium uppercase tracking-wider text-muted-foreground">Ideas</div>
            <div className="flex flex-wrap gap-2">
              {ideas.map(i => (
                <button key={i.title} type="button" title={i.text} onClick={() => add(i.rule)}
                  className="inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-[13px] transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring ui-fill">
                  <I.plus className="size-3.5 text-muted-foreground" />{i.title}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </Dialog>
  );
}
