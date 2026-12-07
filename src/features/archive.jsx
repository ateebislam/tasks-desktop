// The Archive and Trash pages, and the Clean up dialog.
import { useState } from 'react';
import { norm } from '../lib/base.js';
import { I } from '../components/icons.jsx';
import { Button, Input, Field, Card, Empty, Select, Dialog } from '../components/ui.jsx';
import { fmtDay } from '../lib/dates.js';
import { TRASH_DAYS, danger } from '../lib/store.js';

/* Archive: finished tasks moved out of the way after a while. Searchable, restorable. */
const ARCHIVE_DAY_OPTIONS = [['7', 'After 7 days'], ['30', 'After 30 days'], ['90', 'After 90 days'], ['0', 'Never']];
export function ArchiveView({ items, days, onDays, onRestore, onTrash, onCleanUp }) {
  const [q, setQ] = useState('');
  const nq = norm(q);
  const list = Object.values(items).filter(t => !nq || [t.title, t.project, t.bucket].some(v => norm(v).includes(nq)))
    .sort((a, b) => (b.doneAt || b.archivedAt || 0) - (a.doneAt || a.archivedAt || 0));
  return (
    <div className="mt-6">
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <h2 className="text-base font-semibold">Archive</h2>
        <span className="text-sm text-muted-foreground">{Object.keys(items).length} {Object.keys(items).length === 1 ? 'task' : 'tasks'}</span>
        <div className="ml-auto flex flex-wrap items-center gap-2">
          <span className="text-xs text-muted-foreground">Archive finished tasks</span>
          <Select variant="chip" label="When to archive" value={String(days)} onChange={v => onDays(Number(v))} searchable={false}
            options={ARCHIVE_DAY_OPTIONS.map(([value, label]) => ({ value, label }))} />
          <Button size="sm" variant="outline" className={danger} onClick={onCleanUp} disabled={!Object.keys(items).length}><I.trash />Clean up…</Button>
        </div>
      </div>
      <div className="relative mb-3 max-w-sm">
        <I.search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
        <Input value={q} onChange={e => setQ(e.target.value)} placeholder="Search the archive" aria-label="Search the archive" className="h-9 bg-card pl-9 shadow-none" />
      </div>
      <Card className="overflow-hidden">
        {list.length === 0 ? (
          <Empty icon={<I.clipboard />} title={q ? 'Nothing matches' : 'The archive is empty'}
            description={days ? `Finished tasks move here ${days} days after they’re completed.` : 'Archiving is turned off.'} />
        ) : (
          <div className="divide-y">
            {list.map(t => (
              <div key={t.id} className="flex h-11 items-center gap-3 px-4 text-[13px]">
                <I.check className="size-3.5 shrink-0 text-emerald-600" />
                <span className="min-w-0 flex-1 truncate font-medium">{t.title || 'Untitled'}</span>
                {t.project && <span className="hidden max-w-[10rem] truncate text-xs text-muted-foreground md:block">{t.project}</span>}
                {t.bucket && <span className="hidden max-w-[10rem] truncate text-xs text-muted-foreground lg:block">{t.bucket}</span>}
                <span className="w-28 shrink-0 text-right text-xs text-muted-foreground">Done {fmtDay(t.doneAt || t.archivedAt)}</span>
                <Button size="sm" variant="ghost" className="h-7" onClick={() => onRestore(t.id)}><I.reset className="size-3.5" />Restore</Button>
                <Button size="icon-sm" variant="ghost" className={danger} aria-label={`Move ${t.title || 'Untitled'} to the Trash`} title="Move to Trash" onClick={() => onTrash(t.id)}><I.trash className="size-3.5" /></Button>
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}

export function TrashView({ items, onRestore, onDeleteNow, onEmpty }) {
  const now = Date.now();
  const list = Object.values(items).sort((a, b) => (b.deletedAt || 0) - (a.deletedAt || 0));
  return (
    <div className="mt-6">
      <div className="mb-1 flex flex-wrap items-center gap-3">
        <h2 className="text-base font-semibold">Trash</h2>
        <span className="text-sm text-muted-foreground">{list.length} {list.length === 1 ? 'task' : 'tasks'}</span>
        <Button size="sm" variant="outline" className="ml-auto" disabled={!list.length} onClick={onEmpty}>Empty Trash…</Button>
      </div>
      <p className="mb-4 text-sm text-muted-foreground">Tasks here are deleted for good after {TRASH_DAYS} days. Their documents stay in Documents.</p>
      <Card className="overflow-hidden">
        {list.length === 0 ? <Empty icon={<I.trash />} title="The Trash is empty" description="Deleted tasks wait here before they’re gone for good." /> : (
          <div className="divide-y">
            {list.map(t => {
              const left = Math.max(0, TRASH_DAYS - Math.floor((now - (t.deletedAt || now)) / 864e5));
              return (
                <div key={t.id} className="flex h-11 items-center gap-3 px-4 text-[13px]">
                  <I.file className="size-3.5 shrink-0 text-muted-foreground" />
                  <span className="min-w-0 flex-1 truncate font-medium">{t.title || 'Untitled'}</span>
                  <span className="w-40 shrink-0 text-right text-xs text-muted-foreground">Deleted {fmtDay(t.deletedAt)}, {left} {left === 1 ? 'day' : 'days'} left</span>
                  <Button size="sm" variant="ghost" className="h-7" onClick={() => onRestore(t.id)}><I.reset className="size-3.5" />Restore</Button>
                  <Button size="sm" variant="ghost" className="h-7 text-destructive hover:text-destructive" onClick={() => onDeleteNow(t)}>Delete now</Button>
                </div>
              );
            })}
          </div>
        )}
      </Card>
    </div>
  );
}

export function CleanUpDialog({ open, items, onClose, onConfirm }) {
  const [months, setMonths] = useState('6');
  const cutoff = Date.now() - Number(months) * 30.4 * 864e5;
  const matches = Object.values(items).filter(t => (t.doneAt || t.archivedAt || 0) < cutoff);
  return (
    <Dialog open={open} onClose={onClose} title="Clean up the archive" className="max-w-md"
      description={`Archived tasks completed before the date you pick move to the Trash. You can still restore them there for ${TRASH_DAYS} days. Documents are kept.`}
      footer={<>
        <Button variant="outline" onClick={onClose}>Cancel</Button>
        <Button disabled={!matches.length} onClick={() => onConfirm(matches.map(t => t.id))}>Move {matches.length} {matches.length === 1 ? 'task' : 'tasks'} to Trash</Button>
      </>}>
      <Field label="Completed more than" htmlFor="cu-m">
        <Select id="cu-m" value={months} onChange={setMonths} searchable={false}
          options={[['1', '1 month ago'], ['3', '3 months ago'], ['6', '6 months ago'], ['12', '12 months ago']].map(([value, label]) => ({ value, label }))} />
      </Field>
      <p className="text-sm text-muted-foreground">{matches.length ? `${matches.length} of ${Object.keys(items).length} archived tasks match.` : 'No archived tasks are that old.'}</p>
    </Dialog>
  );
}
