// Platforms: the Manage platforms dialog, renaming in place and the icon picker.
import { useState, useEffect, useRef } from 'react';
import { cn, norm } from '../lib/base.js';
import { I } from '../components/icons.jsx';
import { Button, Input, Field, Popover, Dialog } from '../components/ui.jsx';
import { PLATFORM_ICONS, PIcon } from '../lib/model.jsx';
import { plural } from '../lib/store.js';

/* A small dialog to rename something: a column, a workspace. */
export function NameDialog({ open, title, value, hint, defaultValue, onClose, onSave }) {
  const [v, setV] = useState('');
  useEffect(() => { if (open) setV(value || ''); }, [open]);
  return (
    <Dialog open={open} onClose={onClose} title={title} className="max-w-sm"
      footer={<>
        {defaultValue && v !== defaultValue && <Button variant="ghost" className="sm:mr-auto" onClick={() => onSave(defaultValue)}>Reset to “{defaultValue}”</Button>}
        <Button variant="outline" onClick={onClose}>Cancel</Button>
        <Button disabled={!v.trim()} onClick={() => onSave(v.trim())}>Save</Button>
      </>}>
      <form onSubmit={e => { e.preventDefault(); if (v.trim()) onSave(v.trim()); }}>
        <Field label="Name" htmlFor="nm-v" hint={hint}><Input id="nm-v" value={v} onChange={e => setV(e.target.value)} autoFocus /></Field>
      </form>
    </Dialog>
  );
}

/* Manage platforms: rarely needed, so it lives in a small window.
   0.19.13: names are renamed right in the list (Enter or leaving the field saves, Esc undoes).
   The count sits flush right; pointing at a row swaps it for the bin. How it works sits behind (i). */
// The icon grid for one platform. Search filters by name; the reset button in the search box puts the folder back.
function PlatformIconPicker({ p, onPick }) {
  const [q, setQ] = useState('');
  const cur = p.icon || 'folder';
  const t = q.trim().toLowerCase();
  const list = PLATFORM_ICONS.filter(([, label, words]) => !t || label.toLowerCase().includes(t) || words.includes(t));
  return (
    <Popover className="w-[232px] p-2"
      trigger={tp => <button {...tp} type="button" aria-label={`Icon for ${p.name}`} title="Change icon"
        onClick={e => { setQ(''); tp.onClick(e); }}
        className={cn('flex size-7 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring', tp.open && 'bg-muted text-foreground ring-1 ring-input')}>
        <PIcon icon={cur} className="size-4" />
      </button>}>
      {close => <div data-picking="1">
      <div className="mb-1.5 flex h-8 items-center gap-1.5 rounded-md border border-input pl-2 pr-0.5 focus-within:border-ring/60 ui-field">
        <I.search className="size-3.5 shrink-0 text-muted-foreground" />
        <input value={q} onChange={e => setQ(e.target.value)} autoFocus placeholder="Search icons" aria-label="Search icons"
          className="h-full min-w-0 flex-1 bg-transparent text-sm placeholder:text-muted-foreground focus-visible:outline-none" />
        <span className="group/tip relative flex">
          <button type="button" aria-label={`Reset to the default folder icon`} disabled={cur === 'folder'} onClick={() => { onPick(p, 'folder'); close(); }}
            className="flex size-6 items-center justify-center rounded text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:opacity-40 disabled:hover:bg-transparent"><I.reset className="size-3.5" /></button>
          <span role="tooltip" className="pointer-events-none absolute bottom-full right-0 z-10 mb-1.5 whitespace-nowrap rounded-md bg-foreground px-2 py-1 text-xs text-background opacity-0 transition-opacity group-hover/tip:opacity-100">
            {cur === 'folder' ? 'Already the default folder icon' : 'Reset to the default folder icon'}
          </span>
        </span>
      </div>
      <div className="grid grid-cols-6 gap-0.5">
        {list.map(([k, label]) => (
          <button key={k} type="button" title={label} aria-label={label} aria-pressed={k === cur} onClick={() => { onPick(p, k); close(); }}
            className={cn('flex size-9 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring', k === cur && 'bg-accent text-foreground ring-1 ring-inset ring-input')}>
            <PIcon icon={k} className="size-4" />
          </button>
        ))}
      </div>
      {list.length === 0 && <p className="px-1 py-2 text-sm text-muted-foreground">No icons match.</p>}
      </div>}
    </Popover>
  );
}
function PlatformRow({ p, n, noun, names, fresh, onRename, onCreate, onDelete, onDrop, onClash, onIcon }) {
  const [v, setV] = useState(p ? p.name : '');
  const ref = useRef(null);
  useEffect(() => { if (p) setV(p.name); }, [p && p.name]);
  const clash = !!v.trim() && names.some(x => norm(x) === norm(v) && (!p || norm(x) !== norm(p.name)));
  useEffect(() => { onClash(clash); return () => onClash(false); }, [clash]);
  const commit = () => {
    const name = v.trim();
    if (!p) { if (name && !clash) onCreate(name); else onDrop(); return; }
    if (!name || clash) { setV(p.name); return; }
    if (name !== p.name) onRename(p, name);
  };
  return (
    <div className="group/row flex h-9 items-center gap-1 rounded-md pl-1 pr-1 hover:bg-muted/50 focus-within:bg-muted/50">
      {p && onIcon ? <PlatformIconPicker p={p} onPick={onIcon} /> : <span className="flex size-7 shrink-0 items-center justify-center text-muted-foreground"><I.folder className="size-4" /></span>}
      <Input ref={ref} value={v} onChange={e => setV(e.target.value)} onBlur={commit} autoFocus={fresh}
        data-picking={!p || v !== p.name ? '1' : undefined}
        placeholder={`${noun} name`} aria-label={p ? `Rename ${p.name}` : `New ${noun.toLowerCase()} name`}
        onKeyDown={e => {
          if (e.key === 'Enter') { e.preventDefault(); e.currentTarget.blur(); }
          else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); if (p) { setV(p.name); requestAnimationFrame(() => ref.current && ref.current.blur()); } else onDrop(); }
        }}
        className={cn('h-7 min-w-0 flex-1 border-transparent bg-transparent px-1.5 font-medium !shadow-none hover:border-input focus-visible:border-input focus-visible:ring-0 focus-visible:bg-background', clash && '!border-destructive')} />
      <div className="relative flex h-7 min-w-[1.75rem] shrink-0 items-center justify-end">
        {p && <span className="pr-1.5 text-xs text-muted-foreground tnum transition-opacity group-hover/row:opacity-0 group-focus-within/row:opacity-0 [@media(hover:none)]:opacity-0" title={n ? `${n} ${n === 1 ? 'task' : 'tasks'}` : 'No tasks'}>{n || ''}</span>}
        {p && <button type="button" aria-label={`Delete ${p.name}`} title="Delete" onMouseDown={e => e.preventDefault()} onClick={() => onDelete(p)}
          className="absolute right-0 flex size-7 items-center justify-center rounded-md text-muted-foreground opacity-0 transition-opacity hover:bg-muted hover:!text-destructive focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring group-hover/row:opacity-100 group-focus-within/row:opacity-100 [@media(hover:none)]:opacity-100"><I.trash className="size-3.5" /></button>}
      </div>
    </div>
  );
}
export function PlatformsDialog({ open, onClose, list, tasks, noun, onRename, onCreate, onDelete, onIcon }) {
  const [help, setHelp] = useState(false);
  const [adding, setAdding] = useState(false);
  const [clashes, setClashes] = useState({});
  useEffect(() => { if (open) { setHelp(false); setAdding(false); setClashes({}); } }, [open]);
  const many = plural(noun).toLowerCase(), one = noun.toLowerCase();
  const names = list.map(p => p.name);
  const clashFor = key => on => setClashes(c => (!!c[key] === on ? c : { ...c, [key]: on }));
  const iconBtn = 'flex size-7 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring';
  return (
    <>
    <Dialog open={open} onClose={help ? () => setHelp(false) : onClose} className="max-w-md"
      title={<span className="inline-flex items-center gap-1">Manage {many}
        <button type="button" onClick={() => setHelp(true)} aria-label={`How ${many} work`} title={`How ${many} work`} className={cn('-my-1', iconBtn)}><I.info className="size-3.5" /></button>
      </span>}
      description="Click a name to rename it, or its icon to change it."
      footer={<Button variant="outline" onClick={onClose}>Done</Button>}>
      <div className="grid gap-0.5">
        {list.length === 0 && !adding && <p className="px-2 pb-1 text-sm text-muted-foreground">No {many} yet.</p>}
        {list.map(p => (
          <PlatformRow key={p.id || p.name} p={p} noun={noun} names={names} n={tasks.filter(t => norm(t.project) === norm(p.name)).length}
            onRename={onRename} onDelete={onDelete} onIcon={onIcon} onClash={clashFor(p.id || p.name)} />
        ))}
        {adding
          ? <PlatformRow fresh noun={noun} names={names} onClash={clashFor('new')}
              onCreate={name => { setAdding(false); onCreate(name); }} onDrop={() => setAdding(false)} />
          : <button type="button" onClick={() => setAdding(true)} className="flex h-9 items-center gap-2 rounded-md px-2 text-left text-sm text-muted-foreground hover:bg-muted/50 hover:text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"><I.plus className="size-3.5" />Add {one}</button>}
        {Object.values(clashes).some(Boolean) && <p className="px-2 pt-1 text-[0.8rem] text-destructive">A {one} with this name already exists.</p>}
      </div>
    </Dialog>
    <Dialog open={open && help} onClose={() => setHelp(false)} title={`How ${many} work`} className="max-w-[420px]"
      description={`Every task can belong to one ${one}.`}
      footer={<Button onClick={() => setHelp(false)}>Got it</Button>}>
      <div className="grid gap-3 text-sm">
        <div className="flex gap-2.5"><I.folder className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" /><span><span className="font-medium">Icon</span> <span className="text-muted-foreground">shows wherever the {one} appears. Folder is the default.</span></span></div>
        <div className="flex gap-2.5"><I.pencil className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" /><span><span className="font-medium">Rename</span> <span className="text-muted-foreground">updates its tasks and automations too.</span></span></div>
        <div className="flex gap-2.5"><I.trash className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" /><span><span className="font-medium">Delete</span> <span className="text-muted-foreground">keeps the tasks. They move to “No {one}”.</span></span></div>
        <div className="flex gap-2.5"><I.zap className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" /><span><span className="font-medium">Automations</span> <span className="text-muted-foreground">that use a deleted {one} are removed.</span></span></div>
      </div>
    </Dialog>
    </>
  );
}
