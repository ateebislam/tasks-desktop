/* The data model: what a status, priority, platform, automation and bucket status is.

   Lists you may want to edit:
     STATUSES         the four built-in status groups
     PLATFORM_ICONS   icons offered for a platform
     TRIGGERS, ACTIONS, COND_FIELDS   what automations can react to and do
                      (the code that runs them is lib/automation-engine.js; change both together)
     ADD_REASONS      reasons a task was added to a bucket late
   Also here: scope maths for buckets (bucketScope) and working-day helpers.
   Anything saved in these shapes syncs through Supabase, so changing a shape needs care on every PC. */
import { cn, norm } from './base.js';
import { I } from '../components/icons.jsx';
import { toISO, fromISO, daysBetween, addDays } from './dates.js';
import { elapsed } from './tasks.jsx';

/* =========================================================
   Data
   ========================================================= */
export const STATUSES = [
  { id: 'todo', label: 'To do', dot: 'bg-orange-400', tone: 'bg-orange-100 text-orange-600 dark:bg-orange-950/70 dark:text-orange-300', icon: 'layers' },
  { id: 'doing', label: 'In progress', dot: 'bg-blue-500', tone: 'bg-blue-100 text-blue-600 dark:bg-blue-950/70 dark:text-blue-300', icon: 'loader' },
  { id: 'blocked', label: 'Blocked', dot: 'bg-red-500', tone: 'bg-red-100 text-red-600 dark:bg-red-950/70 dark:text-red-300', icon: 'ban' },
  { id: 'done', label: 'Done', dot: 'bg-emerald-500', tone: 'bg-emerald-100 text-emerald-600 dark:bg-emerald-950/70 dark:text-emerald-300', icon: 'check' },
];
export const S = Object.fromEntries(STATUSES.map((s, i) => [s.id, { ...s, i }]));
export const DEFAULT_PROJECTS = ['Kaufes - Mobile', 'Kaufes - Web'];
export const DEFAULT_RULES = [{ id: 'r-kaufes', enabled: true, project: 'Kaufes - Mobile', trigger: 'done', action: 'copy', target: 'Kaufes - Web' }];
// Older versions only had "copy to another project when done" rules ({ from, to }).
export const normalizeRule = r => r && r.trigger ? r : { id: r.id || newId(), enabled: r.enabled !== false, project: r.from || '', trigger: 'done', action: 'copy', target: r.to || '' };

/* Project colors (full class names, so Tailwind keeps them). */
export const PROJECT_COLORS = {
  violet: { dot: 'bg-violet-500', soft: 'bg-violet-100 text-violet-700 dark:bg-violet-950/70 dark:text-violet-300', bar: 'bg-violet-500' },
  blue: { dot: 'bg-blue-500', soft: 'bg-blue-100 text-blue-700 dark:bg-blue-950/70 dark:text-blue-300', bar: 'bg-blue-500' },
  emerald: { dot: 'bg-emerald-500', soft: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/70 dark:text-emerald-300', bar: 'bg-emerald-500' },
  amber: { dot: 'bg-amber-500', soft: 'bg-amber-100 text-amber-700 dark:bg-amber-950/70 dark:text-amber-300', bar: 'bg-amber-500' },
  rose: { dot: 'bg-rose-500', soft: 'bg-rose-100 text-rose-700 dark:bg-rose-950/70 dark:text-rose-300', bar: 'bg-rose-500' },
  cyan: { dot: 'bg-cyan-500', soft: 'bg-cyan-100 text-cyan-700 dark:bg-cyan-950/70 dark:text-cyan-300', bar: 'bg-cyan-500' },
  orange: { dot: 'bg-orange-500', soft: 'bg-orange-100 text-orange-700 dark:bg-orange-950/70 dark:text-orange-300', bar: 'bg-orange-500' },
  slate: { dot: 'bg-slate-500', soft: 'bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300', bar: 'bg-slate-500' },
};
const COLOR_KEYS = Object.keys(PROJECT_COLORS);
// 0.19.13: each platform can have its own icon. Folder is the default, so platforms without one look as before.
// The icon is saved on the platform itself ({ id, name, color, icon }), which already syncs.
export const PLATFORM_ICONS = [
  ['folder', 'Folder', 'default'], ['phone', 'Phone', 'mobile app ios android'], ['monitor', 'Desktop', 'computer screen pc mac'], ['globe', 'Globe', 'web website internet'],
  ['shield', 'Shield', 'admin security'], ['layout', 'Layout', 'dashboard panel page'], ['code', 'Code', 'developer api'], ['palette', 'Palette', 'design colour color'],
  ['penTool', 'Pen', 'design draw vector'], ['database', 'Database', 'data storage'], ['server', 'Server', 'backend hosting'], ['cloud', 'Cloud', 'hosting saas'],
  ['box', 'Box', 'package product'], ['rocket', 'Rocket', 'launch release'], ['cart', 'Cart', 'shop store ecommerce'], ['card', 'Card', 'payment billing'],
  ['users', 'People', 'team users customers crm'], ['mail', 'Mail', 'email newsletter'], ['chat', 'Chat', 'messages support'], ['bell', 'Bell', 'notifications alerts'],
  ['chart', 'Chart', 'analytics reports stats'], ['layers', 'Layers', 'stack'], ['star', 'Star', 'favourite favorite'], ['gear', 'Gear', 'settings config'],
];
export const platformIconMap = { current: {} }; // norm(name) -> icon key; refreshed by the app as platforms change
export const PIcon = ({ name, icon, className }) => {
  const k = icon || platformIconMap.current[norm(name || '')];
  const C = (k && PLATFORM_ICONS.some(x => x[0] === k) && I[k]) || I.folder;
  return <C className={className} />;
};
export const autoColor = name => COLOR_KEYS[[...(name || '')].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7) % COLOR_KEYS.length];

/* Automations: "When a task [in project] [trigger] [its words], [action] [target]".
   0.19.14: a trigger can carry its own words in `when` ({ statuses, status, priority, person, days, hours, bstatus }),
   and a group can have "Only if" conditions in `only` ([{ field, op, value }]). Triggers marked hidden
   are kept for automations made before 0.19.14 and are only listed when one already uses them. */
export const TRIGGERS = [
  { id: 'timer_started', label: 'timer starts', short: 'When its timer starts', group: 'Timer' },
  { id: 'timer_paused', label: 'timer is paused', short: 'When its timer is paused', group: 'Timer' },
  { id: 'timer_long', label: 'timer runs longer than', short: 'When its timer runs long', group: 'Timer', arg: 'hours' },
  { id: 'created', label: 'is created', short: 'When created', group: 'Status' },
  { id: 'status_to', label: 'status changes to', short: 'When its status changes', group: 'Status', arg: 'statuses' },
  { id: 'status_from', label: 'status changes from', short: 'When its status changes', group: 'Status', arg: 'statuses' },
  { id: 'started', label: 'is started (In progress)', short: 'When started', group: 'Status', hidden: true },
  { id: 'blocked', label: 'becomes blocked', short: 'When blocked', group: 'Status', hidden: true },
  { id: 'unblocked', label: 'is no longer blocked', short: 'When unblocked', group: 'Status', hidden: true },
  { id: 'done', label: 'is marked done', short: 'When done', group: 'Status' },
  { id: 'reopened', label: 'is reopened after being done', short: 'When reopened', group: 'Status' },
  { id: 'priority_to', label: 'priority changes to', short: 'When its priority changes', group: 'Details', arg: 'priority' },
  { id: 'assigned_to', label: 'gets assigned to', short: 'When assigned', group: 'Details', arg: 'person' },
  { id: 'assigned', label: 'gets a new assignee', short: 'When assigned', group: 'Details', hidden: true },
  { id: 'high', label: 'is set to High priority', short: 'When made High priority', group: 'Details', hidden: true },
  { id: 'deadline_changed', label: 'deadline is set or changed', short: 'When its deadline changes', group: 'Details' },
  { id: 'bucket_added', label: 'is added to a bucket', short: 'When added to a bucket', group: 'Details' },
  { id: 'file_added', label: 'gets a document attached', short: 'When a document is attached', group: 'Details' },
  { id: 'checklist', label: 'has its checklist finished', short: 'When the checklist is finished', group: 'Details' },
  { id: 'moved', label: 'is moved into the project', short: 'When moved into this project', group: 'Details' },
  { id: 'due_in', label: 'is due in', short: 'Before the deadline', group: 'Dates', arg: 'days' },
  { id: 'due_soon', label: 'is due tomorrow', short: 'A day before the deadline', group: 'Dates', hidden: true },
  { id: 'overdue', label: 'becomes overdue', short: 'When overdue', group: 'Dates' },
  { id: 'stale', label: 'has been in', short: 'When it sits in a status', group: 'Dates', arg: 'stale', menu: 'has been in a status for' },
  { id: 'bucket_moved', label: 'bucket moves to', short: 'When its bucket moves', group: 'Bucket', arg: 'bstatus', menu: 'its bucket moves to' },
];
// Triggers that depend on the time are checked when the app opens and every minute after.
export const TIME_TRIGGERS = ['overdue', 'due_soon', 'due_in', 'stale', 'timer_long'];
export const HOUR_OPTIONS = [['1', '1 hour'], ['2', '2 hours'], ['3', '3 hours'], ['4', '4 hours'], ['6', '6 hours'], ['8', '8 hours'], ['12', '12 hours']];
export const DUE_IN_OPTIONS = [['1', '1 day'], ['2', '2 days'], ['3', '3 days'], ['5', '5 days'], ['7', 'a week'], ['14', '2 weeks']];
export const STALE_OPTIONS = [['1', '1 day'], ['2', '2 days'], ['3', '3 days'], ['5', '5 days'], ['7', 'a week'], ['14', '2 weeks'], ['30', 'a month']];
export const defaultWhen = id => ({ statuses: { statuses: [] }, hours: { hours: '4' }, days: { days: '1' }, stale: { status: 'doing', days: '3' }, priority: { priority: 'high' }, person: { person: '' }, bstatus: { bstatus: (BUCKET_STATUSES[0] || {}).id || 'planned' } })[(TRIGGERS.find(t => t.id === id) || {}).arg] || undefined;
export const ACTIONS = [
  { id: 'status', label: 'change its status to', target: 'status' },
  { id: 'priority', label: 'set its priority to', target: 'priority' },
  { id: 'assign', label: 'assign it to', target: 'person' },
  { id: 'unassign', label: 'remove its assignee', target: 'none' },
  { id: 'deadline', label: 'set its deadline to', target: 'days' },
  { id: 'checklist', label: 'add checklist items', target: 'text', placeholder: 'For example: Brief, Design, Review' },
  { id: 'start_timer', label: 'start its timer', target: 'none', divider: true },
  { id: 'stop_timer', label: 'pause its timer', target: 'none' },
  { id: 'bucket', label: 'move it to bucket', target: 'bucket' },
  { id: 'unblock', label: 'clear what blocks it', target: 'none' },
  { id: 'copy', label: 'create a copy in', target: 'project', divider: true },
  { id: 'move', label: 'move it to', target: 'project' },
  { id: 'notify', label: 'notify me', target: 'text', optional: true, placeholder: 'Message (optional)' },
];
/* "Only if" conditions. They're checked on the task as it was just before the change that set the
   automation off ("timer starts, only if its status is To do"), or as it is now for time-based ones. */
export const COND_FIELDS = [
  { id: 'status', label: 'its status', ops: [['is', 'is'], ['not', 'is not']] },
  { id: 'priority', label: 'its priority', ops: [['is', 'is'], ['not', 'is not']] },
  { id: 'assignee', label: 'its assignee', ops: [['is', 'is'], ['not', 'is not']] },
  { id: 'timer', label: 'its timer', ops: [['running', 'is running'], ['stopped', 'is not running']] },
];
export const COND = Object.fromEntries(COND_FIELDS.map(c => [c.id, c]));
export const condDefault = field => ({ field, op: COND[field].ops[0][0], value: field === 'status' ? [] : field === 'priority' ? 'high' : '' });
/* Rules from 0.19.14 that a PC on an older version can't read are stored switched off for it
   (enabled: false), with the real switch in `on` (v: 2). Older PCs then skip them instead of
   misreading them; this version reads `on`. */
const OLD_TRIGGER_IDS = ['created', 'started', 'blocked', 'unblocked', 'done', 'reopened', 'due_soon', 'overdue', 'checklist', 'assigned', 'high', 'file_added', 'moved'];
const OLD_ACTION_IDS = ['copy', 'move', 'status', 'priority', 'assign', 'unassign', 'deadline', 'checklist', 'stop_timer', 'notify'];
const ruleIsNew = r => r.scope !== 'bucket' && (!OLD_TRIGGER_IDS.includes(r.trigger) || !OLD_ACTION_IDS.includes(r.action)
  || (r.only && r.only.length > 0) || (r.action === 'status' && String(r.target || '').includes('|')));
export const ruleIn = r => (r && r.v === 2 ? { ...r, enabled: r.on !== false } : r);
export const ruleOut = r => { const { v, on, ...x } = r; return ruleIsNew(x) ? { ...x, v: 2, on: !!x.enabled, enabled: false } : x; };
// The workspace's task statuses, for the sentences automations show. Set by App on each render.
let STAGES_NOW = [];
export const setStagesNow = v => { STAGES_NOW = v; };
// A status as automations store it: the group's id ("doing"), or "group|status id" for your own ones.
export const statusKeyOf = d => (d.builtin ? d.group : `${d.group}|${d.id}`);
export const taskStatusKey = (t, stages) => statusKeyOf(statusDef(t, stages));
const statusKeyLabel = k => { const d = statusList(STAGES_NOW).find(x => statusKeyOf(x) === k); return d ? d.name : (S[k] || { label: 'a deleted status' }).label; };
export const condHolds = (c, t, stages) => {
  if (!c || !COND[c.field]) return true;
  if (c.field === 'timer') return !!t.timerStartedAt === (c.op === 'running');
  let hit;
  if (c.field === 'status') { const v = Array.isArray(c.value) ? c.value : []; if (!v.length) return true; hit = v.includes(taskStatusKey(t, stages)); }
  else if (c.field === 'priority') hit = (t.priority || 'normal') === c.value;
  else hit = norm(t.assignee) === norm(c.value);
  return c.op === 'not' ? !hit : hit;
};
export const DEADLINE_OPTIONS = [['0', 'today'], ['1', 'tomorrow'], ['2', 'in 2 days'], ['3', 'in 3 days'], ['7', 'in a week'], ['14', 'in 2 weeks'], ['30', 'in a month'], ['none', 'no deadline']];
export const TRIG = Object.fromEntries(TRIGGERS.map(t => [t.id, t]));
export const ACT = Object.fromEntries(ACTIONS.map(a => [a.id, a]));
export const LS_VIEW = 'tasks-view-v1';
const PRIORITIES = [{ id: 'low', label: 'Low', i: 2 }, { id: 'normal', label: 'Medium', i: 1 }, { id: 'high', label: 'High', i: 0 }];
export const P = Object.fromEntries(PRIORITIES.map(p => [p.id, p]));
export const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
export const targetText = r => {
  const kind = (ACT[r.action] || {}).target;
  if (kind === 'none') return '';
  if (r.action === 'status') return r.target ? statusKeyLabel(r.target) : '';
  if (r.action === 'priority') return (P[r.target] || {}).label;
  if (r.action === 'deadline') return (DEADLINE_OPTIONS.find(o => o[0] === r.target) || [])[1];
  if (kind === 'text') return r.target ? `“${r.target}”` : '';
  return r.target;
};
export const describeRule = r => {
  if (r.scope === 'bucket') return `When a bucket moves to ${(BS[r.status] || { label: 'a deleted status' }).label}, create “${r.title || '{bucket}'}”${r.target ? ` in ${r.target}` : ''}`;
  const a = ACT[r.action] || {};
  const tail = a.target === 'none' || (a.optional && !r.target) ? '' : ` ${targetText(r) || '…'}`;
  return `${r.project ? `In ${r.project}, when` : 'When'} a task ${triggerText(r)}, ${a.label}${tail}`;
};
// The trigger with its own words: "status changes to Ready for dev or In review".
const triggerText = r => {
  const t = TRIG[r.trigger]; if (!t) return 'changes';
  const w = r.when || {}, pick = (list, v) => (list.find(o => o[0] === String(v)) || [])[1] || '…';
  const ors = l => l.length > 1 ? `${l.slice(0, -1).join(', ')} or ${l[l.length - 1]}` : l[0] || '…';
  if (t.arg === 'statuses') return `${t.label} ${ors((w.statuses || []).map(statusKeyLabel))}`;
  if (t.arg === 'hours') return `${t.label} ${pick(HOUR_OPTIONS, w.hours)}`;
  if (t.arg === 'days') return `${t.label} ${pick(DUE_IN_OPTIONS, w.days)}`;
  if (t.arg === 'stale') return `${t.label} ${w.status ? statusKeyLabel(w.status) : '…'} for ${pick(STALE_OPTIONS, w.days)}`;
  if (t.arg === 'priority') return `${t.label} ${(P[w.priority] || { label: '…' }).label}`;
  if (t.arg === 'person') return `${t.label} ${w.person || 'anyone'}`;
  if (t.arg === 'bstatus') return `${t.label} ${(BS[w.bstatus] || { label: '…' }).label}`;
  return t.label;
};

/* Buckets have a status that says where their work stands. Buckets from before 0.12 start as In design.
   Since 0.17 the list can be edited (rename, recolor, reorder, add, delete) and is kept in the
   workspace's settings as bucketStatuses. Done always exists: it decides what counts as finished. */
export const BUCKET_COLORS = {
  slate: { dot: 'bg-slate-400', bar: 'border-slate-400/60 bg-slate-500/25' },
  gray: { dot: 'bg-zinc-400', bar: 'border-zinc-400/60 bg-zinc-500/25' },
  brown: { dot: 'bg-amber-700', bar: 'border-amber-700/70 bg-amber-700/25' },
  orange: { dot: 'bg-orange-500', bar: 'border-orange-500/70 bg-orange-500/25' },
  yellow: { dot: 'bg-yellow-500', bar: 'border-yellow-500/70 bg-yellow-500/25' },
  green: { dot: 'bg-emerald-500', bar: 'border-emerald-500/60 bg-emerald-500/20' },
  sky: { dot: 'bg-sky-500', bar: 'border-sky-500/70 bg-sky-500/25' },
  blue: { dot: 'bg-blue-500', bar: 'border-blue-500/70 bg-blue-500/25' },
  purple: { dot: 'bg-violet-500', bar: 'border-violet-500/70 bg-violet-500/25' },
  pink: { dot: 'bg-pink-500', bar: 'border-pink-500/70 bg-pink-500/25' },
  red: { dot: 'bg-red-500', bar: 'border-red-500/70 bg-red-500/25' },
};
const DEFAULT_BUCKET_STATUSES = [
  { id: 'planned', label: 'Planned', color: 'slate' },
  { id: 'design', label: 'In design', color: 'purple' },
  { id: 'ready', label: 'Ready for dev', color: 'sky' },
  { id: 'done', label: 'Done', color: 'green' },
];
export let BUCKET_STATUSES = [], BS = {};
export const applyBucketStatuses = list => {
  const src = Array.isArray(list) && list.length ? list : DEFAULT_BUCKET_STATUSES;
  const withDone = src.some(x => x.id === 'done') ? src : [...src, DEFAULT_BUCKET_STATUSES[3]];
  BUCKET_STATUSES = withDone.map(x => { const c = BUCKET_COLORS[x.color] || BUCKET_COLORS.gray; return { ...x, dot: c.dot, bar: c.bar }; });
  BS = Object.fromEntries(BUCKET_STATUSES.map(s => [s.id, s]));
};
applyBucketStatuses(null);
// A bucket whose status was deleted shows the first status (normally Planned).
export const bucketStatus = b => (b && BS[b.status] ? b.status : b && !b.status && BS.design ? 'design' : BUCKET_STATUSES[0].id);
export const BucketStatusPill = ({ status, className }) => (
  <span className={cn('inline-flex min-w-0 items-center gap-1.5', className)}><span className={cn('size-2 shrink-0 rounded-full', BS[status].dot)} /><span className="truncate">{BS[status].label}</span></span>
);
// A bucket automation creates one task when a bucket moves to a status. {bucket} in the title becomes the bucket's name.
export const fillBucket = (text, b) => (text || '{bucket}').replace(/\{bucket\}/gi, b.name);

/* Scope tracking (0.19.3): why buckets keep growing.
   A task "joins" a bucket when it's created in it or moved into it (task.bucketJoin = { name, at }).
   Tasks that join after the bucket's planned start day are "added later". Each can carry a reason
   (task.addedReason): bug, change request, missed requirement or other; "planned" says it was part
   of the plan after all and stops it counting. When a bucket starts, its end date is kept as the
   original end (bucket.baseEnd), and every later change of the end is logged in bucket.moves. */
export const ADD_REASONS = [
  { id: 'bug', label: 'Bug', short: 'bug', dot: 'bg-red-500', pill: 'bg-red-100 text-red-700 dark:bg-red-950/70 dark:text-red-300' },
  { id: 'change', label: 'Change request', short: 'change request', dot: 'bg-amber-500', pill: 'bg-amber-100 text-amber-800 dark:bg-amber-950/70 dark:text-amber-300' },
  { id: 'missed', label: 'Missed requirement', short: 'missed requirement', dot: 'bg-violet-500', pill: 'bg-violet-100 text-violet-700 dark:bg-violet-950/70 dark:text-violet-300' },
  { id: 'other', label: 'Other', short: 'other', dot: 'bg-slate-400', pill: 'bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300' },
];
export const AR = Object.fromEntries(ADD_REASONS.map(r => [r.id, r]));
export const NO_REASON = { id: 'none', label: 'No reason yet', short: 'no reason', dot: 'bg-zinc-500/50', pill: 'bg-muted text-muted-foreground' };
export const reasonOf = t => AR[t.addedReason] || NO_REASON;
// Tasks that join on the start day still count as planned: that's usually the planning itself.
const scopeFrom = b => (b && b.start ? +addDays(fromISO(b.start), 1) : null);
export const joinedAt = t => (t.bucketJoin && t.bucketJoin.name === norm(t.bucket) ? t.bucketJoin.at : t.createdAt || 0);
// Tasks made by a bucket automation are part of the bucket's process, never added scope.
export const joinedLate = (t, b) => { const s = scopeFrom(b); return s != null && !t.inbox && !(t.generatedBy && !t.generatedFrom) && joinedAt(t) >= s; };
export const isAddedLater = (t, b) => joinedLate(t, b) && t.addedReason !== 'planned';
export const nDays = n => `${n} ${n === 1 ? 'day' : 'days'}`;
export const nTasks = n => `${n} ${n === 1 ? 'task' : 'tasks'}`;
/* Impact of added tasks (0.19.15): their tracked time turned into working days (8h a day, Monday to Friday),
   compared with how far the end has already moved. The app only suggests a new end; it never moves it by itself. */
export const DAY_HOURS = 8, DAY_MS = DAY_HOURS * 3600000;
const isWeekend = d => d.getDay() === 0 || d.getDay() === 6;
const addWorkdays = (d, n) => { let x = new Date(d); while (n > 0) { x = addDays(x, 1); if (!isWeekend(x)) n--; } return x; };
const workdaysBetween = (a, b) => { if (+b === +a) return 0; if (b < a) return -workdaysBetween(b, a); let n = 0, x = new Date(a); while (x < b) { x = addDays(x, 1); if (!isWeekend(x)) n++; } return n; };
export const fmtWorkDays = ms => { const d = Math.round(ms / DAY_MS * 2) / 2; return d < 0.5 ? 'under half a working day' : d === 0.5 ? 'about half a working day' : `about ${String(d).replace('.5', '½')} working ${d === 1 ? 'day' : 'days'}`; };
export function bucketScope(b, tasks) {
  if (!b || !b.start) return null;
  const todayISO = toISO(new Date());
  const ts = tasks.filter(t => !t.inbox && norm(t.bucket) === norm(b.name));
  const added = ts.filter(t => isAddedLater(t, b)).sort((x, y) => joinedAt(y) - joinedAt(x));
  const reasons = [...ADD_REASONS, NO_REASON].map(r => ({ ...r, n: added.filter(t => reasonOf(t).id === r.id).length, time: added.filter(t => reasonOf(t).id === r.id).reduce((n, t) => n + elapsed(t), 0) })).filter(r => r.n);
  const open = ts.filter(t => t.status !== 'done'), openAdded = added.filter(t => t.status !== 'done');
  const started = b.start <= todayISO;
  const slip = b.baseEnd && b.end ? daysBetween(fromISO(b.baseEnd), fromISO(b.end)) : 0;
  const late = bucketStatus(b) !== 'done' && !!b.end && b.end < todayISO && open.length > 0;
  const time = added.reduce((n, t) => n + elapsed(t), 0), total = ts.reduce((n, t) => n + elapsed(t), 0);
  const moves = (b.moves || []).filter(m => m.from !== m.to);
  // The warning: tasks added after the start, and the bucket now ends later than planned or is past its end.
  let warn = '';
  if (added.length && slip > 0) warn = `Ends ${nDays(slip)} later than planned. ${nTasks(added.length)} ${added.length === 1 ? 'was' : 'were'} added after it started.`;
  else if (added.length && late) warn = `Past its end date with ${nTasks(open.length)} open, ${openAdded.length} of them added after it started.`;
  // How much of the added work the end date already allows for, and what's left to suggest.
  const need = time >= 3600000 ? Math.ceil(time / DAY_MS - 0.25) : 0;
  const covered = b.baseEnd && b.end ? Math.max(0, workdaysBetween(fromISO(b.baseEnd), fromISO(b.end))) : 0;
  const extra = bucketStatus(b) !== 'done' && b.end && started ? Math.max(0, need - covered) : 0;
  const suggestEnd = extra ? toISO(addWorkdays(fromISO(b.end), extra)) : null;
  return { ts, added, planned: ts.length - added.length, reasons, open, openAdded, started, slip, late, time, total, moves, warn, need, covered, extra, suggestEnd };
}
// Subtle outlined chips, like a database table.
// Custom statuses ("Ready for design", "In review"…) belong to one of the four built-in groups,
// which is what filters, automations and blocking use. The task keeps the group in `status`
// and the custom one in `stage`.
export const STATUS_COLORS = {
  gray: 'bg-zinc-400', brown: 'bg-amber-700', orange: 'bg-orange-500', yellow: 'bg-yellow-500', green: 'bg-emerald-500',
  blue: 'bg-blue-500', purple: 'bg-violet-500', pink: 'bg-pink-500', red: 'bg-red-500',
};
export const STATUS_HEX = { gray: '#a1a1aa', brown: '#b45309', orange: '#f97316', yellow: '#eab308', green: '#10b981', blue: '#3b82f6', purple: '#8b5cf6', pink: '#ec4899', red: '#ef4444' };
export const GROUP_HEAD = { todo: 'To-do', doing: 'In progress', blocked: 'Blocked', done: 'Complete' };
export const BUILTIN_COLOR = { todo: 'orange', doing: 'blue', blocked: 'red', done: 'green' };
export const NEW_COLOR = { todo: 'gray', doing: 'blue', blocked: 'red', done: 'green' };
// Every status, in order, grouped. Each group has a main status (its id is the group's id,
// it can be renamed and recolored but not deleted) plus any number of your own.
export const statusList = stages => STATUSES.flatMap(g => {
  const inGroup = stages.filter(x => x.group === g.id);
  const list = inGroup.some(x => x.id === g.id) ? inGroup : [{ id: g.id, group: g.id }, ...inGroup];
  return list.map(x => x.id === g.id
    ? { name: g.label, color: BUILTIN_COLOR[g.id], ...x, builtin: true }
    : { color: NEW_COLOR[g.id], ...x });
});
export const statusDef = (t, stages) => {
  const all = statusList(stages), group = S[t.status] ? t.status : 'todo';
  return (t.stage && all.find(x => x.id === t.stage && x.group === group && !x.builtin)) || all.find(x => x.id === group);
};
