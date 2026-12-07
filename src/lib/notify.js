// Desktop notifications. Several of the same kind within a moment are grouped into one.
import { isPermissionGranted, requestPermission, sendNotification } from '@tauri-apps/plugin-notification';
import { norm } from './base.js';
import { toast } from '../components/ui.jsx';
import { meNow } from './people.js';
import { TRIG } from './model.jsx';
import { logWarn } from './store.js';
import { statusOf } from '../features/profile.jsx';

/* Desktop notifications (used by the "send me a notification" automation). Falls back to an in-app message. */
async function notifyDesktop(title, body) {
  if (statusOf(meNow).id === 'dnd') return; // Do not disturb (0.19.13)
  try {
    let ok = await isPermissionGranted();
    if (!ok) ok = (await requestPermission()) === 'granted';
    if (ok) { sendNotification({ title, body }); return; }
  } catch (e) { logWarn('Desktop notification failed', e); }
  toast(title, body);
}

/* Grouped notifications: everything of the same kind that arrives within a moment of each other
   becomes one message, like "12 tasks are overdue", instead of twelve. One task reads "1 task is overdue". */
const NOTE_VERBS = {
  created: ['was created', 'were created'], started: ['was started', 'were started'], blocked: ['is blocked', 'are blocked'],
  unblocked: ['is no longer blocked', 'are no longer blocked'], done: ['was marked done', 'were marked done'],
  reopened: ['was reopened', 'were reopened'], due_soon: ['is due tomorrow', 'are due tomorrow'], overdue: ['is overdue', 'are overdue'],
  checklist: ['has its checklist finished', 'have their checklists finished'], assigned: ['got a new assignee', 'got new assignees'],
  high: ['was set to High priority', 'were set to High priority'], file_added: ['got a document attached', 'got documents attached'],
  moved: ['was moved into its project', 'were moved into their projects'],
};
const countTasks = (n, [one, many]) => `${n} ${n === 1 ? 'task' : 'tasks'} ${n === 1 ? one : many}`;
// “Login page”, “Checkout”, “Search” and 9 more
const nameList = (titles, max = 3) => {
  const q = titles.map(t => `“${t || 'Untitled'}”`);
  if (q.length <= max) return q.length > 1 ? q.slice(0, -1).join(', ') + ' and ' + q[q.length - 1] : q[0] || '';
  return q.slice(0, max).join(', ') + ` and ${q.length - max} more`;
};
const noteQueue = { items: [], timer: null };
// n: { kind: an automation trigger (overdue, due_soon, ...) or 'conflict', message: the automation's own text, taskId, taskTitle }
export function queueNote(n) {
  noteQueue.items.push(n);
  clearTimeout(noteQueue.timer);
  noteQueue.timer = setTimeout(flushNotes, 800);
}
function flushNotes() {
  const items = noteQueue.items; noteQueue.items = []; noteQueue.timer = null;
  const groups = new Map();
  items.forEach(n => {
    const key = n.kind + '|' + norm(n.message);
    const g = groups.get(key) || { ...n, tasks: [] };
    // The same task twice in one moment counts once.
    if (!n.taskId || !g.tasks.some(t => t.id === n.taskId)) g.tasks.push({ id: n.taskId, title: n.taskTitle, kept: n.kept });
    groups.set(key, g);
  });
  groups.forEach(g => {
    const n = g.tasks.length, names = nameList(g.tasks.map(t => t.title));
    if (g.kind === 'conflict') {
      if (n === 1) toast('Changed on two devices at once', `${names} was also edited on your other device. ${g.tasks[0].kept === 'other' ? 'Its newer edit was kept.' : 'Your newer edit here was kept.'}`);
      else toast(`${n} tasks were changed on two devices at once`, `The newer edit was kept for each: ${names}.`);
      return;
    }
    const verbs = NOTE_VERBS[g.kind] || ['needs a look', 'need a look'];
    const msg = (g.message || '').trim();
    // The automation's own text ("Ping the PO") stays, unless it only repeats the kind ("Overdue", "Due tomorrow").
    const custom = msg && !verbs[0].includes(norm(msg)) && norm(msg) !== norm((TRIG[g.kind] || {}).short);
    notifyDesktop(countTasks(n, verbs), custom ? `${msg} · ${names}` : names);
  });
}
