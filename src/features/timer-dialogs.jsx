// Dialogs about timers: "you were away" (idle time) and "timers were paused" after the app was closed.
import { useState } from 'react';
import { cn, MY } from '../lib/base.js';
import { I } from '../components/icons.jsx';
import { Button, Dialog } from '../components/ui.jsx';
import { Elapsed } from '../lib/tasks.jsx';

/* Idle time: asks what to do with time spent away while a timer was running. */
export function IdleDialog({ idle, onKeep, onRemove, onRemoveStop }) {
  if (!idle) return null;
  const mins = Math.max(1, Math.round((idle.end - idle.start) / 60000));
  const many = idle.titles && idle.titles.length > 1;
  const names = many ? idle.titles.map(x => `“${x || 'Untitled'}”`).join(idle.titles.length === 2 ? ' and ' : ', ') : `“${idle.title || 'Untitled'}”`;
  return (
    <Dialog open onClose={onKeep} title={`You were away for ${mins >= 60 ? `${Math.floor(mins / 60)} h ${mins % 60} min` : `${mins} min`}`} className="max-w-md"
      description={`The ${many ? 'timers' : 'timer'} for ${names} kept running while there was no activity, from ${new Date(idle.start).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })}.`}
      footer={<>
        <Button variant="ghost" className="sm:mr-auto" onClick={onRemoveStop}>Remove and stop {many ? 'timers' : 'timer'}</Button>
        <Button variant="outline" onClick={onKeep}>Keep the time</Button>
        <Button onClick={onRemove}>Remove idle time</Button>
      </>} />
  );
}

/* Shown when Tasks opens again after closing (or the PC shutting down) with timers running. */
export function PausedTimersDialog({ note, tasks, oneAtATime, onResume, onClose }) {
  const [resumed, setResumed] = useState([]);
  if (!note) return null;
  const list = note.ids.map(id => tasks[id]).filter(Boolean);
  if (!list.length) return null;
  const many = list.length > 1;
  const at = new Date(note.at), today = new Date().toDateString() === at.toDateString();
  const when = `${today ? 'today' : at.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'short' })} at ${at.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })}`;
  const left = list.filter(t => !resumed.includes(t.id) && !t.timerStartedAt);
  const resume = ids => { onResume(ids); const all = [...resumed, ...ids]; setResumed(all); if (list.every(t => all.includes(t.id))) onClose(); };
  return (
    <Dialog open onClose={onClose} className="max-w-md"
      title={many ? `Timers on ${list.length} tasks were paused` : 'A timer was paused'}
      description={`${note.crash ? 'Tasks didn’t close normally (' + MY + ' may have shut down)' : 'Tasks was closed'}, so ${many ? 'these timers were' : 'this timer was'} stopped ${when}. Time up to then is saved. Do you want to resume?`}
      footer={<>
        <Button variant="outline" onClick={onClose}>{resumed.length ? 'Done' : 'Keep paused'}</Button>
        {left.length > 0 && !(oneAtATime && left.length > 1) && <Button onClick={() => resume(left.map(t => t.id))}><I.play className="size-3.5" />{left.length > 1 ? `Resume all ${left.length}` : 'Resume'}</Button>}
      </>}>
      <ul className="divide-y rounded-md border ui-inset" data-testid="paused-list">
        {list.map(t => {
          const on = resumed.includes(t.id) || !!t.timerStartedAt;
          return (
            <li key={t.id} className="flex items-center gap-3 px-3 py-2.5">
              <span className={cn('flex size-7 shrink-0 items-center justify-center rounded-full', on ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400' : 'bg-muted text-muted-foreground')}>{on ? <I.play className="size-3.5 translate-x-px" /> : <I.pause className="size-3.5" />}</span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium">{t.title || 'Untitled'}</span>
                <span className="tnum block text-xs text-muted-foreground">{<Elapsed task={t} />} tracked{t.bucket ? ` · ${t.bucket}` : ''}</span>
              </span>
              {on ? <span className="text-xs font-medium text-emerald-600 dark:text-emerald-400">Running</span>
                : <Button variant="outline" size="sm" onClick={() => resume([t.id])} aria-label={`Resume timer for ${t.title || 'Untitled'}`}>Resume</Button>}
            </li>
          );
        })}
      </ul>
      {oneAtATime && left.length > 1 && <p className="-mt-2 text-xs text-muted-foreground">“One task at a time” is on, so you can resume one of them.</p>}
    </Dialog>
  );
}
