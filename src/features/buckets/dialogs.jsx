// Bucket dialogs: edit a bucket, edit bucket statuses, and the menu for scope reasons.
import { useState, useEffect, useRef } from 'react';
import { cn, kb, norm } from '../../lib/base.js';
import { I } from '../../components/icons.jsx';
import { Button, Input, Textarea, Label, Field, useDismiss, Floating, Select, Popover, DatePicker, Dialog } from '../../components/ui.jsx';
import { toISO, fromISO, daysBetween, addDays } from '../../lib/dates.js';
import { newId, BUCKET_COLORS, BUCKET_STATUSES, bucketStatus, BucketStatusPill, nDays } from '../../lib/model.jsx';
import { danger, plural } from '../../lib/store.js';

/* Create or edit a bucket: name, an optional description, and its status. */
export function BucketDialog({ open, bucket, names, onClose, onSave, noun = 'Bucket', handoffs = () => 0 }) {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [status, setStatus] = useState(BUCKET_STATUSES[0].id);
  const [start, setStart] = useState('');
  const [end, setEnd] = useState('');
  const [baseEnd, setBaseEnd] = useState('');
  useEffect(() => {
    if (!open) return;
    setBaseEnd(bucket && bucket.baseEnd || '');
    setName(bucket ? bucket.name : ''); setDescription(bucket ? bucket.description || '' : ''); setStatus(bucket ? bucketStatus(bucket) : BUCKET_STATUSES[0].id);
    setStart(bucket && bucket.start || ''); setEnd(bucket && bucket.end || '');
  }, [open]);
  // Picking a start fills in a two week plan; an end before the start moves the start back.
  const pickStart = v => { setStart(v); if (v && (!end || end < v)) setEnd(toISO(addDays(fromISO(v), 13))); if (!v) setEnd(''); };
  const pickEnd = v => { setEnd(v); if (v && (!start || start > v)) setStart(toISO(addDays(fromISO(v), -13))); if (!v) setStart(''); };
  const clash = names.some(n => norm(n) === norm(name) && (!bucket || norm(n) !== norm(bucket.name)));
  const ok = name.trim() && !clash;
  const lower = noun.toLowerCase();
  const n = bucket && bucketStatus(bucket) === status ? 0 : handoffs(status);
  const save = () => { if (ok) onSave({ name: name.trim(), description: description.trim(), status, start, end, ...(baseEnd ? { baseEnd } : {}) }); };
  return (
    <Dialog open={open} onClose={onClose} title={bucket ? `Edit ${lower}` : `New ${lower}`} className="max-w-md"
      footer={<>
        <Button variant="outline" onClick={onClose}>Cancel</Button>
        <Button disabled={!ok} onClick={save}>{bucket ? 'Save' : `Create ${lower}`}</Button>
      </>}>
      <form className="grid gap-4" onSubmit={e => { e.preventDefault(); save(); }}>
        <Field label="Name" htmlFor="bk-name" hint={clash ? `A ${lower} with this name already exists.` : bucket && norm(bucket.name) !== norm(name) ? 'Renaming updates every task in it.' : undefined}>
          <Input id="bk-name" value={name} onChange={e => setName(e.target.value)} autoFocus />
        </Field>
        <div className="grid gap-2">
          <Label htmlFor="bk-desc">Description <span className="font-normal text-muted-foreground">(optional)</span></Label>
          <Textarea id="bk-desc" value={description} onChange={e => setDescription(e.target.value)} rows={3} placeholder={`What this ${lower} covers`}
            onKeyDown={e => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); save(); } }} />
        </div>
        <Field label="Status" htmlFor="bk-status" hint={n ? `Saving creates ${n} ${n === 1 ? 'task' : 'tasks'} from your ${lower} automations.` : undefined}>
          <Select id="bk-status" value={status} onChange={setStatus} searchable={false}
            options={BUCKET_STATUSES.map(x => ({ value: x.id, label: x.label, node: <BucketStatusPill status={x.id} /> }))} />
        </Field>
        <div className="grid gap-2">
          <Label htmlFor="bk-start">Planned <span className="font-normal text-muted-foreground">(sets its place on the timeline)</span></Label>
          {end && <p className="-mt-1 text-xs text-muted-foreground">Tasks in this {lower} are due on the end date by default. A task can be due earlier, but not later.</p>}
          <div className="grid grid-cols-2 gap-2">
            <DatePicker id="bk-start" value={start} onChange={pickStart} placeholder="Start" format={{ day: 'numeric', month: 'short', year: 'numeric' }} />
            <DatePicker id="bk-end" value={end} onChange={pickEnd} placeholder="End" format={{ day: 'numeric', month: 'short', year: 'numeric' }} />
          </div>
        </div>
        {bucket && bucket.baseEnd && start && end && (
          <Field label="Original end" htmlFor="bk-base" hint={`The end date when this ${lower} started. Moves of the end are measured from it.${baseEnd && end > baseEnd ? ` Now ${nDays(daysBetween(fromISO(baseEnd), fromISO(end)))} later.` : ''}`}>
            <DatePicker id="bk-base" value={baseEnd} onChange={v => setBaseEnd(v || end)} format={{ day: 'numeric', month: 'short', year: 'numeric' }} />
          </Field>
        )}
      </form>
    </Dialog>
  );
}

/* ---------- Edit bucket statuses (0.17) ---------- */
export function BucketStatusesDialog({ open, buckets, noun = 'Bucket', onClose, onSave }) {
  const [draft, setDraft] = useState([]);
  useEffect(() => { if (open) setDraft(BUCKET_STATUSES.map(({ id, label, color }) => ({ id, label, color }))); }, [open]);
  const upd = (id, patch) => setDraft(d => d.map(x => x.id === id ? { ...x, ...patch } : x));
  const move = (id, dir) => setDraft(d => {
    const i = d.findIndex(x => x.id === id), j = i + dir;
    if (j < 0 || j >= d.length) return d;
    const n = [...d]; [n[i], n[j]] = [n[j], n[i]]; return n;
  });
  const lower = noun.toLowerCase();
  const used = x => buckets.filter(b => bucketStatus(b) === x.id).length;
  const dupes = new Set(draft.map(x => norm(x.label)).filter((n, i, a) => n && a.indexOf(n) !== i));
  const valid = draft.length > 1 && draft.every(x => x.label.trim() && !dupes.has(norm(x.label)));
  return (
    <Dialog open={open} onClose={onClose} title={`Edit ${lower} statuses`} className="max-w-lg"
      description={`Rename, recolor and reorder the statuses a ${lower} can have, or add your own. The order is the order of the tabs and menus. Done always stays: it marks a ${lower} as finished.`}
      footer={<>
        <Button variant="outline" onClick={onClose}>Cancel</Button>
        <Button disabled={!valid} onClick={() => onSave(draft.map(x => ({ ...x, label: x.label.trim() })))}>Save</Button>
      </>}>
      <div className="grid gap-1" data-bucket-statuses="">
        {draft.map((x, i) => {
          const n = used(x), clash = dupes.has(norm(x.label)), c = BUCKET_COLORS[x.color] || BUCKET_COLORS.gray;
          return (
            <div key={x.id} className="group/row flex items-center gap-2 rounded-md px-1 py-0.5 hover:bg-muted/50">
              <Popover className="p-2"
                trigger={p => <button {...p} type="button" aria-label={`Color of ${x.label || 'status'}`} className="flex size-7 shrink-0 items-center justify-center rounded-md hover:bg-muted"><span className={cn('size-2.5 rounded-full', c.dot)} /></button>}>
                <div className="grid grid-cols-3 gap-1">
                  {Object.keys(BUCKET_COLORS).map(k => (
                    <button key={k} type="button" onClick={() => upd(x.id, { color: k })}
                      className={cn('flex h-7 items-center gap-2 rounded px-2 text-xs capitalize hover:bg-accent', x.color === k && 'bg-accent font-medium')}>
                      <span className={cn('size-2.5 rounded-full', BUCKET_COLORS[k].dot)} />{k}
                    </button>
                  ))}
                </div>
              </Popover>
              <Input value={x.label} onChange={e => upd(x.id, { label: e.target.value })} placeholder="Status name" aria-label="Status name" autoFocus={!x.label}
                className={cn('h-8 flex-1 border-transparent bg-transparent shadow-none hover:border-input focus-visible:border-input', clash && 'border-destructive')} />
              <span className="w-20 shrink-0 text-right text-xs text-muted-foreground tnum">{n ? `${n} ${n === 1 ? lower : plural(lower)}` : ''}</span>
              <button type="button" aria-label="Move up" disabled={i === 0} onClick={() => move(x.id, -1)}
                className="flex size-7 items-center justify-center rounded-md text-muted-foreground hover:bg-muted disabled:opacity-30"><I.up className="size-3.5" /></button>
              <button type="button" aria-label="Move down" disabled={i === draft.length - 1} onClick={() => move(x.id, 1)}
                className="flex size-7 items-center justify-center rounded-md text-muted-foreground hover:bg-muted disabled:opacity-30"><I.down className="size-3.5" /></button>
              {x.id === 'done'
                ? <span title={`Done always stays. You can rename and recolor it.`} className="flex size-7 items-center justify-center text-muted-foreground/50"><I.lock className="size-3.5" /></span>
                : <button type="button" aria-label={`Delete ${x.label || 'status'}`}
                    title={n ? `Its ${n} ${n === 1 ? lower + ' moves' : plural(lower) + ' move'} to ${((draft.find(y => y.id !== x.id && y.id !== 'done') || {}).label) || 'the first status'}` : 'Delete'}
                    disabled={draft.length <= 2}
                    onClick={() => setDraft(d => d.filter(y => y.id !== x.id))}
                    className={cn("flex size-7 items-center justify-center rounded-md text-muted-foreground hover:bg-muted disabled:opacity-30", danger)}><I.trash className="size-3.5" /></button>}
            </div>
          );
        })}
        <button type="button" onClick={() => setDraft(d => { const at = Math.max(0, d.findIndex(y => y.id === 'done')); return [...d.slice(0, at), { id: 'bs-' + newId(), label: '', color: 'blue' }, ...d.slice(at)]; })}
          className="flex h-8 items-center gap-2 rounded-md px-2 text-left text-sm text-muted-foreground hover:bg-muted/50 hover:text-foreground">
          <I.plus className="size-3.5" />Add a status
        </button>
        {dupes.size > 0 && <p className="mt-2 text-[0.8rem] text-destructive">Two statuses can’t have the same name.</p>}
      </div>
    </Dialog>
  );
}

/* Buckets page: a compact list (name and description, status, progress). Click a bucket for its details. */
/* Every page uses the same header: a title with a short summary, then one bar with filter tabs on
   the left and the page's own controls on the right. */
// The Tasks title doubles as the switch between your tasks, everyone's, or one team's (0.20).
export function ScopeMenu({ scope, onScope, teams, myTeams }) {
  const [open, setOpen] = useState(false);
  const a = useRef(null), p = useRef(null);
  useDismiss(open, setOpen, [a, p]);
  const tid = scope.startsWith('team:') ? scope.slice(5) : null;
  const title = scope === 'all' ? 'Everyone’s tasks' : tid ? `${(teams.find(t => t.id === tid) || {}).name || 'Team'} tasks` : 'Tasks for me';
  const pick = v => { onScope(v); setOpen(false); };
  const row = 'flex w-full cursor-default select-none items-center gap-2.5 rounded-md px-2 text-left outline-none transition-colors hover:bg-accent focus-visible:bg-accent';
  const check = on => <span className="flex w-3.5 shrink-0 justify-center">{on && <I.check className="size-3.5" />}</span>;
  return (
    <>
      <button ref={a} type="button" aria-haspopup="menu" aria-expanded={open} onClick={e => { e.stopPropagation(); setOpen(o => !o); }}
        className="-ml-2 inline-flex items-center gap-1.5 rounded-lg px-2 hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
        {title}<I.down className={cn('size-4 text-muted-foreground transition-transform', open && 'rotate-180')} />
      </button>
      <Floating anchorRef={a} panelRef={p} open={open} align="start" className="w-[280px] p-1">
        <div role="menu" aria-label="Show tasks" onClick={e => e.stopPropagation()} className="text-sm font-normal tracking-normal">
          <button type="button" role="menuitemradio" aria-checked={scope === 'me'} onClick={() => pick('me')} className={cn(row, 'py-2')}>
            <span className="min-w-0 flex-1"><span className="block">For me</span><span className="block truncate text-xs text-muted-foreground">{myTeams.length ? `${myTeams.join(', ')} and anything that’s yours` : 'Anything assigned to you or made by you'}</span></span>{check(scope === 'me')}
          </button>
          <button type="button" role="menuitemradio" aria-checked={scope === 'all'} onClick={() => pick('all')} className={cn(row, 'py-2')}>
            <span className="min-w-0 flex-1"><span className="block">Everyone</span><span className="block text-xs text-muted-foreground">Every task across all teams</span></span>{check(scope === 'all')}
          </button>
          <div className="-mx-1 my-1 h-px bg-muted" />
          <div className="px-2 pb-0.5 pt-1 text-xs text-muted-foreground">Just one team</div>
          {teams.map(t => (
            <button key={t.id} type="button" role="menuitemradio" aria-checked={tid === t.id} onClick={() => pick('team:' + t.id)} className={cn(row, 'h-[30px]')}>
              <span className="min-w-0 flex-1 truncate">{t.name}</span>{check(tid === t.id)}
            </button>
          ))}
          <div className="px-2 pb-1.5 pt-1 text-xs text-muted-foreground">{kb('Ctrl + 1 and Ctrl + 2 switch for you')}</div>
        </div>
      </Floating>
    </>
  );
}
