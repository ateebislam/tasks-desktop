/* Runs automations. makeEngine handles rules that react to a change (status changed, timer started…);
   scanTimeRules handles rules that depend on time (overdue, due soon, stale). In a team, a time-based
   rule is claimed in Supabase first so only one PC runs it. */
import { cloudClaim } from '../cloud.js';
import { norm } from './base.js';
import { personKey } from './people.js';
import { toISO } from './dates.js';
import { S, TIME_TRIGGERS, taskStatusKey, condHolds, P, newId, joinedAt } from './model.jsx';
import { timerHere, stopT, dayDiff } from './tasks.jsx';
import { isForMe } from './team.js';

/* Time-based automations for one workspace (0.20.3: shared by the open workspace and the ones running in
   the background). Returns the tasks to save; claims runs in a team so only one PC does each. */
export async function scanTimeRules(eng, rules, getTasks, prefs) {
  const list = rules.filter(r => r.enabled && r.scope !== 'bucket' && TIME_TRIGGERS.includes(r.trigger));
  if (!list.length) return { quiet: [], updates: [], made: [], notes: [] };
  const now = Date.now();
  const updates = [], made = [], notes = [], pending = [], quiet = [];
  Object.values(getTasks()).forEach(t => {
    if (t.inbox) return;
    const days = t.deadline ? dayDiff(t.deadline) : null, open = t.status !== 'done';
    const fire = [], keys = {};
    list.forEach(r => {
      if (!eng.ruleMatches(r, t) || !eng.condOk(r, t)) return;
      const w = r.when || {};
      let key = r.id, hit = false, legacy = null;
      // Deadline automations are keyed by the deadline too (0.20.3), so moving the deadline lets them run
      // again in a team as well (the claim for the old deadline used to block them for good). A key from
      // before 0.20.3 still counts for the deadline it fired on: changing the deadline clears it.
      if (['overdue', 'due_soon', 'due_in'].includes(r.trigger)) { key = `${r.id}@${t.deadline}`; legacy = r.id; }
      if (r.trigger === 'overdue') hit = open && days != null && days < 0;
      else if (r.trigger === 'due_soon') hit = open && days != null && days >= 0 && days <= 1;
      else if (r.trigger === 'due_in') hit = open && days != null && days >= 0 && days <= Number(w.days || 1);
      else if (r.trigger === 'stale') {
        const since = t.statusAt || t.updatedAt || t.createdAt || now;
        hit = !!w.status && eng.sKey(t) === w.status && now - since >= Number(w.days || 3) * 864e5;
        key = `${r.id}@${since}`;
      } else if (r.trigger === 'timer_long') {
        hit = !!t.timerStartedAt && timerHere(t) && now - t.timerStartedAt >= Number(w.hours || 4) * 36e5;
        key = `${r.id}@${t.timerStartedAt}`;
      }
      if (r.personal) { key += '~' + personKey; if (legacy) legacy += '~' + personKey; } // your own notifications: one per person
      const fired = t.autoFired || {};
      if (hit && !fired[key] && !(legacy && fired[legacy])) { fire.push({ r, key }); keys[key] = true; }
    });
    if (fire.length) pending.push({ t, fire, keys });
  });
  // In a team, the first PC to claim a run does it, so a "make a copy" never happens twice.
  const ready = [];
  {
    for (const p of pending) {
      const ok = [], keys = { ...p.keys };
      for (const f of p.fire) {
        const c = f.r.personal || f.r.action === 'notify' ? true : await cloudClaim(p.t.id, f.key);
        if (c === true) ok.push(f.r);
        else if (c === null) delete keys[f.key]; // couldn't reach the cloud: try again next minute
      }
      if (Object.keys(keys).length) ready.push({ ...p, fire: ok, keys });
    }
  }
  ready.forEach(({ t: t0, fire, keys }) => {
    const t = getTasks()[t0.id]; if (!t) return;
    if (!fire.length) { quiet.push({ ...t, autoFired: { ...(t.autoFired || {}), ...keys } }); return; } // another PC ran it
    const res = eng.runActions(t, fire, { noStart: !!prefs.oneAtATime });
    // What the change sets off ("timer is paused", "status changes to"…) runs too.
    const sub = eng.automate(res.task, t, { depth: 1 });
    updates.push({ ...sub.task, autoFired: { ...(sub.task.autoFired || {}), ...keys } });
    made.push(...res.created, ...sub.created); notes.push(...res.notes, ...sub.notes);
  });
  return { quiet, updates, made, notes };
}

/* The automation engine (0.20.3: moved out of App so every workspace's time-based automations can run,
   not just the open one's). ctx gives the current rules, statuses, preferences, team and tasks. */
export function makeEngine(ctx) {
  // Automations. Each rule: for tasks in [project], when the task [trigger], [action] [target].
  const ruleMatches = (r, t) => r.enabled && r.scope !== 'bucket' && (!r.project || norm(r.project) === norm(t.project));
  const sKey = t => taskStatusKey(t, ctx.stages());
  // "Only if" lines: all must hold.
  const condOk = (r, t) => (r.only || []).every(c => condHolds(c, t, ctx.stages()));
  const triggered = (r, next, prev) => {
    const trigger = r.trigger, w = r.when || {};
    if (trigger === 'created') return !prev;
    if (trigger === 'started') return next.status === 'doing' && (!prev || prev.status !== 'doing');
    if (trigger === 'blocked') return next.status === 'blocked' && (!prev || prev.status !== 'blocked');
    if (trigger === 'done') return next.status === 'done' && (!prev || prev.status !== 'done');
    if (trigger === 'unblocked') return !!prev && prev.status === 'blocked' && next.status !== 'blocked';
    if (trigger === 'reopened') return !!prev && prev.status === 'done' && next.status !== 'done';
    if (trigger === 'assigned' || (trigger === 'assigned_to' && !w.person)) return !!(next.assignee || '').trim() && (!prev || norm(prev.assignee) !== norm(next.assignee));
    if (trigger === 'assigned_to') return norm(next.assignee) === norm(w.person) && (!prev || norm(prev.assignee) !== norm(w.person));
    if (trigger === 'high') return next.priority === 'high' && (!prev || prev.priority !== 'high');
    if (trigger === 'priority_to') { const v = w.priority || 'high'; return (next.priority || 'normal') === v && (!prev || (prev.priority || 'normal') !== v); }
    if (trigger === 'file_added') return (next.files || []).length > ((prev && prev.files) || []).length;
    if (trigger === 'moved') return !!prev && !!next.project && norm(prev.project) !== norm(next.project);
    if (trigger === 'timer_started') return !!next.timerStartedAt && !(prev && prev.timerStartedAt);
    if (trigger === 'timer_paused') return !!prev && !!prev.timerStartedAt && !next.timerStartedAt;
    if (trigger === 'status_to') { const k = sKey(next); return (w.statuses || []).includes(k) && (!prev || sKey(prev) !== k); }
    if (trigger === 'status_from') return !!prev && (w.statuses || []).includes(sKey(prev)) && sKey(next) !== sKey(prev);
    if (trigger === 'deadline_changed') return !!prev && !!next.deadline && next.deadline !== (prev.deadline || '');
    if (trigger === 'bucket_added') return !!(next.bucket || '').trim() && (!prev || norm(prev.bucket) !== norm(next.bucket));
    if (trigger === 'checklist') {
      const c = next.checklist || [], pc = (prev && prev.checklist) || [];
      return c.length > 0 && c.every(x => x.done) && !(pc.length > 0 && pc.every(x => x.done));
    }
    return false;
  };
  // opts.noStart: don't start timers (used for tasks paused by "One task at a time", so they can't restart).
  const runActions = (task, list, opts = {}) => {
    let t = { ...task }; const created = [], notes = [];
    for (const r of list) {
      if (r.action === 'copy') {
        if (!r.target || norm(r.target) === norm(t.project) || (t.followUps || {})[r.id]) continue;
        const c = {
          id: newId(), title: t.title, description: t.description || '', assignee: t.assignee || '', deadline: t.deadline || '',
          files: t.files || [], priority: t.priority || 'normal', checklist: (t.checklist || []).map(x => ({ ...x, id: newId(), done: false })),
          bucket: t.bucket || '', project: r.target, status: 'todo', createdAt: Date.now(), timeSpent: 0, timerStartedAt: null, blockedBy: null,
          generatedFrom: t.id, generatedBy: r.id,
          // A copy belongs to the same piece of scope as its original.
          ...(t.bucket ? { bucketJoin: { name: norm(t.bucket), at: joinedAt(t) } } : {}), ...(t.addedReason ? { addedReason: t.addedReason } : {}),
        };
        created.push(c);
        t = { ...t, followUps: { ...(t.followUps || {}), [r.id]: c.id } };
      } else if (r.action === 'move' && r.target) t = { ...t, project: r.target };
      else if (r.action === 'status' && r.target) {
        // "doing" is the main In progress status; "doing|review" is one of your own in that group.
        const [group, stage] = String(r.target).split('|');
        if (!S[group]) continue;
        t = { ...t, status: group, stage: stage || '' };
        if (group === 'done' || group === 'blocked') t = stopT(t);
        if (group !== 'blocked') t.blockedBy = null;
      } else if (r.action === 'priority' && P[r.target]) t = { ...t, priority: r.target };
      else if (r.action === 'assign' && r.target) t = { ...t, assignee: r.target };
      else if (r.action === 'unassign') t = { ...t, assignee: '' };
      else if (r.action === 'stop_timer') t = stopT(t);
      else if (r.action === 'start_timer') {
        if (opts.noStart || t.timerStartedAt || t.status === 'done') continue;
        t = { ...t, status: t.status === 'todo' ? 'doing' : t.status, timerStartedAt: Date.now() };
      } else if (r.action === 'bucket' && r.target) t = { ...t, bucket: r.target };
      else if (r.action === 'unblock') t = { ...t, blockedBy: null };
      else if (r.action === 'deadline' && r.target) {
        // On "is created", only fill in a missing date; never overwrite one you chose.
        if (r.trigger === 'created' && t.deadline) continue;
        if (r.target === 'none') t = { ...t, deadline: '' };
        else { const d = new Date(); d.setDate(d.getDate() + Number(r.target)); t = { ...t, deadline: toISO(d), autoFired: {} }; }
      } else if (r.action === 'checklist' && r.target) {
        const have = new Set((t.checklist || []).map(c => norm(c.text)));
        const add = r.target.split(/[,\n]/).map(x => x.trim()).filter(x => x && !have.has(norm(x))).map(text => ({ id: newId(), text, done: false }));
        if (add.length) t = { ...t, checklist: [...(t.checklist || []), ...add] };
      } else if (r.action === 'notify') { if (!r.personal || isForMe(t, ctx.team())) notes.push({ kind: r.trigger, message: r.target || '', taskId: t.id, taskTitle: t.title }); }
    }
    return { task: t, created, notes };
  };
  // A change made by one automation can set off others (a finished checklist marks the task done,
  // which then copies it), but each automation runs at most once per change, so nothing can loop.
  // "Only if" lines are checked on the task as it was just before the change.
  // With "One task at a time", a timer that starts here (by hand or by an automation) pauses the others;
  // those tasks, and any that blockOthers() marked Blocked (opts.blocked), run their own automations
  // once more, one level deep, and are returned in `others`. They can't start timers.
  const automate = (next, prev, opts = {}) => {
    const depth = opts.depth || 0;
    let task = next, before = prev;
    const created = [], fired = [], notes = [], others = [];
    for (let pass = 0; pass < 3; pass++) {
      const list = ctx.rules().filter(r => !TIME_TRIGGERS.includes(r.trigger) && !fired.includes(r) && ruleMatches(r, task) && triggered(r, task, before) && condOk(r, before || task));
      if (!list.length) break;
      const res = runActions(task, list, { noStart: depth > 0 });
      before = task; task = res.task;
      created.push(...res.created); fired.push(...list); notes.push(...res.notes);
    }
    if (depth === 0) {
      const pre = Object.fromEntries((opts.blocked || []).map(o => [o.id, o]));
      const ids = new Set(Object.keys(pre));
      if (ctx.prefs().oneAtATime && task.timerStartedAt && !(prev && prev.timerStartedAt))
        Object.values(ctx.tasks()).forEach(o => { if (o.id !== task.id && o.timerStartedAt) ids.add(o.id); });
      ids.forEach(id => {
        const was = ctx.tasks()[id]; if (!was) return;
        const sub = automate(stopT(pre[id] || was), was, { depth: 1 });
        others.push(sub.task, ...sub.created); fired.push(...sub.fired); notes.push(...sub.notes);
      });
    }
    return { task, created, fired, notes, others };
  };
  return { ruleMatches, sKey, condOk, triggered, runActions, automate };
}
