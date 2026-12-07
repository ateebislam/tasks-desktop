// The Edit statuses dialog: add, rename, reorder, recolour and delete statuses inside the four groups.
import { useState, useEffect } from 'react';
import { cn, norm } from '../../lib/base.js';
import { I } from '../../components/icons.jsx';
import { Button, Input, Popover, Dialog } from '../../components/ui.jsx';
import { STATUSES, S, newId, STATUS_COLORS, GROUP_HEAD, BUILTIN_COLOR, NEW_COLOR, statusList } from '../../lib/model.jsx';
import { danger } from '../../lib/store.js';

/* ---------- Edit the Status property ---------- */
// 0.19.13: a quieter layout. Each group has a + by its name, counts are plain numbers, and the
// arrows, lock and delete show on the row you point at. How groups behave sits behind the (i) icon.
const GROUP_HELP = [
  ['todo', 'Not started yet.'],
  ['doing', 'Being worked on. Starting a timer moves a to-do here. With “One task at a time” on, the task that was in progress becomes Blocked.'],
  ['blocked', 'Waiting on something. Its timer stops.'],
  ['done', 'Counts as done. Its timer stops and it’s crossed off.'],
];
// Row buttons stay hidden until you point at the row or tab into it. One that can't be used shows faintly.
const rowAct = (off = false) => cn('flex size-7 shrink-0 items-center justify-center rounded-md text-muted-foreground opacity-0 transition-opacity focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring',
  off ? 'group-hover/row:opacity-30 group-focus-within/row:opacity-30 [@media(hover:none)]:opacity-30' : 'hover:bg-muted hover:text-foreground focus-visible:opacity-100 group-hover/row:opacity-100 group-focus-within/row:opacity-100 [@media(hover:none)]:opacity-100');
export function StatusesDialog({ open, stages, tasks, onClose, onSave }) {
  const [draft, setDraft] = useState([]);
  const [help, setHelp] = useState(false);
  const [added, setAdded] = useState(null);
  useEffect(() => { if (open) { setDraft(statusList(stages)); setHelp(false); setAdded(null); } }, [open]);
  const upd = (id, patch) => setDraft(d => d.map(x => x.id === id ? { ...x, ...patch } : x));
  const move = (id, dir) => setDraft(d => {
    const i = d.findIndex(x => x.id === id), j = i + dir;
    if (j < 0 || j >= d.length || d[j].group !== d[i].group) return d;
    const n = [...d]; [n[i], n[j]] = [n[j], n[i]]; return n;
  });
  const add = g => {
    const id = 'st-' + newId();
    setAdded(id);
    setDraft(d => {
      const at = d.map(y => y.group).lastIndexOf(g) + 1;
      return [...d.slice(0, at), { id, name: '', group: g, color: NEW_COLOR[g] }, ...d.slice(at)];
    });
  };
  const used = x => tasks.filter(t => (S[t.status] ? t.status : 'todo') === x.group && (x.builtin ? !t.stage || !draft.some(y => y.id === t.stage) : t.stage === x.id)).length;
  const dupes = new Set(draft.map(x => norm(x.name)).filter((n, i, a) => n && a.indexOf(n) !== i));
  const valid = draft.every(x => x.name.trim() && !dupes.has(norm(x.name)));
  const mainName = g => (draft.find(y => y.id === g) || {}).name || GROUP_HEAD[g];
  return (
    <>
    <Dialog open={open} onClose={help ? () => setHelp(false) : onClose} className="max-w-[460px]"
      title={<span className="inline-flex items-center gap-1">Edit statuses
        <button type="button" onClick={() => setHelp(true)} aria-label="How status groups work" title="How status groups work"
          className="-my-1 flex size-7 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"><I.info className="size-3.5" /></button>
      </span>}
      description="Rename, recolor or reorder. Add your own to any group."
      footer={<>
        <Button variant="outline" onClick={onClose}>Cancel</Button>
        <Button disabled={!valid} onClick={() => onSave(draft.map(({ builtin, ...x }) => ({ ...x, name: x.name.trim() })))}>Save</Button>
      </>}>
      <div className="grid gap-2.5">
        {STATUSES.map(g => {
          const rows = draft.filter(x => x.group === g.id);
          return (
            <div key={g.id}>
              <div className="flex h-7 items-center justify-between pl-1.5">
                <span className="text-xs font-medium text-muted-foreground">{GROUP_HEAD[g.id]}</span>
                <button type="button" onClick={() => add(g.id)} aria-label={`Add a status to ${GROUP_HEAD[g.id]}`} title="Add a status"
                  className="flex size-7 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"><I.plus className="size-3.5" /></button>
              </div>
              {rows.map((x, i) => {
                const n = used(x), clash = dupes.has(norm(x.name));
                return (
                  <div key={x.id} className="group/row flex h-8 items-center gap-1.5 rounded-md pl-0.5 pr-1 hover:bg-muted/50 focus-within:bg-muted/50">
                    <Popover className="p-2"
                      trigger={p => <button {...p} type="button" aria-label={`Color of ${x.name || 'status'}`} className="flex size-7 shrink-0 items-center justify-center rounded-md hover:bg-muted"><span className={cn('size-2.5 rounded-full', STATUS_COLORS[x.color])} /></button>}>
                      <div className="grid grid-cols-3 gap-1">
                        {Object.keys(STATUS_COLORS).map(c => (
                          <button key={c} type="button" onClick={() => upd(x.id, { color: c })}
                            className={cn('flex h-7 items-center gap-2 rounded px-2 text-xs capitalize hover:bg-accent', x.color === c && 'bg-accent font-medium')}>
                            <span className={cn('size-2.5 rounded-full', STATUS_COLORS[c])} />{c}
                          </button>
                        ))}
                      </div>
                    </Popover>
                    <Input value={x.name} onChange={e => upd(x.id, { name: e.target.value })} placeholder="Status name" aria-label="Status name" autoFocus={x.id === added}
                      className={cn('h-7 flex-1 border-transparent bg-transparent px-1.5 font-medium !shadow-none hover:border-input focus-visible:border-input focus-visible:ring-0 focus-visible:bg-background', clash && 'border-destructive')} />
                    <span className="min-w-[1.5rem] shrink-0 text-right text-xs text-muted-foreground tnum" title={n ? `${n} ${n === 1 ? 'task' : 'tasks'}` : undefined}>{n || ''}</span>
                    <button type="button" aria-label="Move up" disabled={i === 0} onClick={() => move(x.id, -1)} className={rowAct(i === 0)}><I.up className="size-3.5" /></button>
                    <button type="button" aria-label="Move down" disabled={i === rows.length - 1} onClick={() => move(x.id, 1)} className={rowAct(i === rows.length - 1)}><I.down className="size-3.5" /></button>
                    {x.builtin
                      ? <span title="Main status. Rename or recolor it, but it can’t be deleted." className="flex size-7 shrink-0 items-center justify-center text-muted-foreground opacity-0 transition-opacity group-hover/row:opacity-50 group-focus-within/row:opacity-50 [@media(hover:none)]:opacity-50"><I.lock className="size-3.5" /></span>
                      : <button type="button" aria-label={`Delete ${x.name || 'status'}`} title={n ? `Its ${n} ${n === 1 ? 'task moves' : 'tasks move'} to ${mainName(g.id)}` : 'Delete'}
                          onClick={() => setDraft(d => d.filter(y => y.id !== x.id))}
                          className={cn(rowAct(), danger)}><I.trash className="size-3.5" /></button>}
                  </div>
                );
              })}
            </div>
          );
        })}
        {dupes.size > 0 && <p className="text-[0.8rem] text-destructive">Two statuses can’t have the same name.</p>}
      </div>
    </Dialog>
    <Dialog open={open && help} onClose={() => setHelp(false)} title="How status groups work" className="max-w-[420px]"
      description="Every status sits in one of four groups. The group decides how its tasks behave."
      footer={<Button onClick={() => setHelp(false)}>Got it</Button>}>
      <div className="grid gap-3">
        {GROUP_HELP.map(([g, text]) => (
          <div key={g} className="grid grid-cols-[6.5rem_minmax(0,1fr)] items-baseline gap-2.5 text-sm">
            <span className="flex items-center gap-2 font-medium"><span className={cn('size-2 shrink-0 rounded-full', STATUS_COLORS[(draft.find(y => y.id === g) || {}).color || BUILTIN_COLOR[g]])} />{GROUP_HEAD[g]}</span>
            <span className="text-muted-foreground">{text}</span>
          </div>
        ))}
        <div className="grid gap-2 rounded-lg bg-muted/60 p-3 text-[0.8rem] text-muted-foreground">
          <div className="flex gap-2"><I.lock className="mt-0.5 size-3.5 shrink-0" />Each group keeps one main status. You can rename and recolor it, but not delete it.</div>
          <div className="flex gap-2"><I.trash className="mt-0.5 size-3.5 shrink-0" />Deleting a status moves its tasks to the group’s main status.</div>
        </div>
      </div>
    </Dialog>
    </>
  );
}
