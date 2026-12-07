// Filter and Sort for the task views: the menus, the chips under the toolbar and the sorting itself. Both are view settings kept on this PC.
import React, { useState } from 'react';
import { cn, norm } from '../../lib/base.js';
import { I } from '../../components/icons.jsx';
import { Select, Popover } from '../../components/ui.jsx';
import { S, PIcon, P, statusList, statusDef } from '../../lib/model.jsx';
import { plural } from '../../lib/store.js';

/* Filters (0.19.14): the Filter button opens a search over every filter, with Bucket, Platform and Deadline
   rows that open a side list. Active filters show as chips under the toolbar; picks of the same kind share
   one chip ("Homepage +2"), and a chip opens its own list. Buckets and platforms take several picks.
   Filters are a per-PC view setting (like before); nothing here syncs. */
const DUE_OPTS = [{ v: 'overdue', label: 'Overdue', icon: 'alert' }, { v: 'week', label: 'Next 7 days', icon: 'calendar' }, { v: 'none', label: 'No deadline', muted: true }];
const FILTER_KINDS = ['bucket', 'project', 'due'];
export const onlyPick = f => f.length === 1 && f[0] !== 'none' ? f[0] : ''; // the one bucket or platform picked, for new tasks
const filterNoun = (kind, labels) => kind === 'bucket' ? labels.bucket : kind === 'project' ? labels.platform : labels.deadline;
const filterIcon = { bucket: 'layers', project: 'folder', due: 'calendar' };
function filterOptions(kind, f) {
  const none = n => `No ${n.toLowerCase()}`;
  if (kind === 'bucket') return [...f.buckets.map(b => ({ v: b, label: b, n: f.counts.bucket[norm(b)] || 0 })), { v: 'none', label: none(f.labels.bucket), n: f.counts.bucket[''] || 0, muted: true }];
  if (kind === 'project') return [...f.projects.map(p => ({ v: p, label: p, n: f.counts.project[norm(p)] || 0, icon: <PIcon name={p} className="size-3.5" /> })), { v: 'none', label: none(f.labels.platform), n: f.counts.project[''] || 0, muted: true }];
  return DUE_OPTS.map(o => ({ ...o, n: f.counts.due[o.v] || 0, icon: o.icon ? React.createElement(I[o.icon], { className: 'size-3.5' }) : null }));
}
const filterSel = (kind, f) => kind === 'bucket' ? f.bucketSel : kind === 'project' ? f.projSel : (f.due ? [f.due] : []);
const filterToggle = (kind, v, f) => {
  if (kind === 'due') return f.setDue(d => d === v ? '' : v);
  const set = kind === 'bucket' ? f.setBucketSel : f.setProjSel;
  set(s => s.includes(v) ? s.filter(x => x !== v) : [...s, v]);
};
const filterClear = (kind, f) => kind === 'bucket' ? f.setBucketSel([]) : kind === 'project' ? f.setProjSel([]) : f.setDue('');
// "Homepage", "Homepage +2", "No bucket"
function filterSummary(kind, f) {
  const sel = filterSel(kind, f); if (!sel.length) return null;
  const opts = filterOptions(kind, f); const first = opts.find(o => o.v === sel[0]) || { label: sel[0] };
  return { first, more: sel.length - 1 };
}

function FilterRow({ o, on, multi, active, onPick }) {
  return (
    <button type="button" role={multi ? 'menuitemcheckbox' : 'menuitemradio'} aria-checked={on} onClick={onPick}
      className={cn('flex h-8 w-full items-center gap-2 rounded-sm px-2 text-left text-sm hover:bg-accent focus-visible:bg-accent focus-visible:outline-none', active && 'bg-accent', !multi && on && 'font-medium')}>
      {multi && <span className={cn('flex size-4 shrink-0 items-center justify-center rounded-[4px] border', on ? 'border-primary bg-primary text-primary-foreground' : 'border-input')}>{on && <I.check className="size-3" />}</span>}
      {o.icon && <span className="shrink-0 text-muted-foreground">{o.icon}</span>}
      <span className={cn('min-w-0 flex-1 truncate', o.muted && 'text-muted-foreground')}>{o.label}</span>
      <span className="tnum shrink-0 text-xs text-muted-foreground">{o.n}</span>
      {!multi && on && <I.check className="size-3.5 shrink-0" />}
    </button>
  );
}

// One field's list: search, options with counts, Clear. Used by the side menus and by the chips.
function FilterList({ kind, f, className }) {
  const [q, setQ] = useState('');
  const multi = kind !== 'due', noun = filterNoun(kind, f.labels);
  const sel = filterSel(kind, f), nq = norm(q);
  const opts = filterOptions(kind, f), list = opts.filter(o => !nq || norm(o.label).includes(nq));
  return (
    <div className={cn('flex flex-col', className)}>
      {opts.length > 6 && <>
        <div className="flex h-9 items-center gap-2 px-2 text-muted-foreground"><I.search className="size-3.5 shrink-0" />
          <input autoFocus value={q} onChange={e => setQ(e.target.value)} placeholder={`Search ${plural(noun).toLowerCase()}`} aria-label={`Search ${plural(noun).toLowerCase()}`}
            onKeyDown={e => { if (e.key === 'Enter' && list[0]) filterToggle(kind, list[0].v, f); }}
            className="h-full min-w-0 flex-1 bg-transparent text-sm text-foreground outline-none placeholder:text-muted-foreground" /></div>
        <div className="-mx-1 my-1 h-px bg-border" /></>}
      <div role="menu" aria-label={noun} className="max-h-72 overflow-y-auto">
        {list.length ? list.map(o => <FilterRow key={o.v} o={o} multi={multi} on={sel.includes(o.v)} onPick={() => filterToggle(kind, o.v, f)} />)
          : <div className="px-2 py-1.5 text-sm text-muted-foreground">No matches</div>}
      </div>
      {sel.length > 0 && <><div className="-mx-1 my-1 h-px bg-border" />
        <div className="flex h-8 items-center px-2 text-xs text-muted-foreground">
          <span className="tnum">{multi ? `${sel.length} picked` : 'Picked'}</span>
          <button type="button" onClick={() => filterClear(kind, f)} className="ml-auto rounded-sm px-1 hover:text-foreground hover:underline underline-offset-4">Clear</button>
        </div></>}
    </div>
  );
}

// The menu behind the Filter button (side = 'left') and behind "+ Filter" (side = 'right', only unused kinds).
export function FilterMenu({ f, kinds = FILTER_KINDS, side = 'left' }) {
  const [q, setQ] = useState('');
  const [sub, setSub] = useState(null);
  const nq = norm(q);
  const hits = nq ? kinds.map(k => ({ k, list: filterOptions(k, f).filter(o => norm(o.label).includes(nq)) })) : [];
  const flat = hits.flatMap(h => h.list.map(o => ({ k: h.k, o })));
  return (
    <div className="relative" onKeyDown={e => { if (e.key === 'ArrowLeft' && side === 'left' && !sub) setSub(kinds[0]); }}>
      <div className="flex h-9 items-center gap-2 px-2 text-muted-foreground"><I.search className="size-3.5 shrink-0" />
        <input autoFocus value={q} onChange={e => { setQ(e.target.value); setSub(null); }} aria-label="Search filters"
          placeholder={side === 'left' ? `Filter by ${f.labels.bucket.toLowerCase()}, ${f.labels.platform.toLowerCase()}…` : 'Add a filter…'}
          onKeyDown={e => { if (e.key === 'Enter' && flat[0]) filterToggle(flat[0].k, flat[0].o.v, f); }}
          className="h-full min-w-0 flex-1 bg-transparent text-sm text-foreground outline-none placeholder:text-muted-foreground" />
      </div>
      <div className="-mx-1 my-1 h-px bg-border" />
      {nq ? (
        <div role="menu" aria-label="Matching filters" className="max-h-80 overflow-y-auto">
          {hits.map(({ k, list }) => (
            <div key={k}>
              <div className="px-2 pb-1 pt-2 text-xs font-medium text-muted-foreground">{filterNoun(k, f.labels)}</div>
              {list.length ? list.map((o, i) => <FilterRow key={o.v} o={o} multi={k !== 'due'} active={flat[0] && flat[0].k === k && i === 0} on={filterSel(k, f).includes(o.v)} onPick={() => filterToggle(k, o.v, f)} />)
                : <div className="px-2 py-1 text-sm text-muted-foreground">No matches</div>}
            </div>
          ))}
        </div>
      ) : kinds.map(k => {
        const s = filterSummary(k, f), open = sub === k;
        return (
          <div key={k} className="relative" onMouseEnter={() => setSub(k)}>
            <button type="button" aria-haspopup="menu" aria-expanded={open} onClick={() => setSub(open ? null : k)}
              onKeyDown={e => { if (e.key === (side === 'left' ? 'ArrowLeft' : 'ArrowRight')) { e.stopPropagation(); setSub(k); } }}
              className={cn('flex h-8 w-full items-center gap-2 rounded-sm px-2 text-left text-sm hover:bg-accent focus-visible:bg-accent focus-visible:outline-none', open && 'bg-accent')}>
              {side === 'left' && <I.left className="size-3.5 shrink-0 text-muted-foreground" />}
              {React.createElement(I[filterIcon[k]], { className: 'size-3.5 shrink-0 text-muted-foreground' })}
              <span className="flex-1">{filterNoun(k, f.labels)}</span>
              {side === 'left' && <span className={cn('max-w-[120px] truncate text-xs', s ? 'font-medium text-foreground' : 'text-muted-foreground')}>
                {s ? <>{s.first.label}{s.more > 0 && <span className="font-normal text-muted-foreground"> +{s.more}</span>}</> : 'Any'}</span>}
              {side === 'right' && <I.right className="size-3.5 shrink-0 text-muted-foreground" />}
            </button>
            {open && <div className={cn('absolute -top-1 z-10 w-72 rounded-md border bg-popover p-1 text-popover-foreground anim-pop ui-float', side === 'left' ? 'right-full mr-2' : 'left-full ml-2')}>
              <FilterList key={k} kind={k} f={f} />
            </div>}
          </div>
        );
      })}
    </div>
  );
}

/* Sorting (0.19.14): a list of rules, each a field and an order. The first rule wins, the next breaks ties.
   Saved with the view on this PC only (tasks-view-v1), like the old single sort, so it never touches sync. */
const SORT_KEYS = ['deadline', 'priority', 'created', 'status', 'bucket', 'assignee', 'project'];
const SORT_DEFAULT = [{ key: 'deadline', desc: false }];
const SORT_ORDER_WORDS = { deadline: ['Soonest first', 'Latest first'], priority: ['Highest first', 'Lowest first'], created: ['Newest first', 'Oldest first'], status: ['Workflow order', 'Reverse order'] };
const sortOrderWord = r => (SORT_ORDER_WORDS[r.key] || ['A to Z', 'Z to A'])[r.desc ? 1 : 0];
const sortName = (key, labels) => ({ deadline: labels.deadline, priority: labels.priority, created: 'Created', status: labels.status, bucket: labels.bucket, assignee: labels.assignee, project: labels.platform })[key] || key;
export const readSorts = v => {
  const ok = Array.isArray(v.sorts) ? v.sorts.filter((r, i, a) => r && SORT_KEYS.includes(r.key) && a.findIndex(x => x && x.key === r.key) === i).map(r => ({ key: r.key, desc: !!r.desc })) : [];
  return ok.length ? ok : SORT_KEYS.includes(v.sortBy) ? [{ key: v.sortBy, desc: false }] : SORT_DEFAULT;
};
const sortIsDefault = sorts => sorts.length === 1 && sorts[0].key === 'deadline' && !sorts[0].desc;
// Rule list edits shared by the Sort menu and the sort chips. Removing the last rule goes back to the default.
const sortSet = (sorts, i, patch) => sorts.map((r, j) => (j === i ? { ...r, ...patch } : r));
const sortDrop = (sorts, i) => { const n = sorts.filter((_, j) => j !== i); return n.length ? n : SORT_DEFAULT; };
const rank = (map, k, fallback) => (map[k] || map[fallback] || { i: 99 }).i;

// Builds the comparer for a list of rules. Empty values (no deadline, no bucket…) stay at the bottom
// whichever way a rule points.
export function sortComparer(rules, stages) {
  const statusOrder = statusList(stages).map(x => x.id);
  const byRule = (r, a, b) => {
    if (r.key === 'created') return (b.createdAt || 0) - (a.createdAt || 0);
    if (r.key === 'priority') return rank(P, a.priority, 'normal') - rank(P, b.priority, 'normal');
    if (r.key === 'status') return rank(S, a.status) - rank(S, b.status) || statusOrder.indexOf(statusDef(a, stages).id) - statusOrder.indexOf(statusDef(b, stages).id);
    return String(a[r.key]).localeCompare(String(b[r.key]), undefined, { sensitivity: 'base', numeric: true }); // deadline (ISO dates), bucket, assignee, platform
  };
  const hasEmpty = r => r.key !== 'created' && r.key !== 'priority' && r.key !== 'status';
  return (a, b) => {
    for (const r of rules) {
      if (hasEmpty(r) && !a[r.key] !== !b[r.key]) return a[r.key] ? -1 : 1;
      if (hasEmpty(r) && !a[r.key]) continue;
      const n = byRule(r, a, b);
      if (n) return r.desc ? -n : n;
    }
    return 0;
  };
}

// The rule editor behind the Sort button: one row per rule (field, order, remove), then Add sort and Reset.
function SortEditor({ sorts, setSorts, labels }) {
  const set = (i, patch) => setSorts(sortSet(sorts, i, patch)), drop = i => setSorts(sortDrop(sorts, i));
  const unused = SORT_KEYS.filter(k => !sorts.some(r => r.key === k));
  return (
    <div role="group" aria-label="Sort">
      <div className="px-2 pb-1 pt-2 text-xs font-medium text-muted-foreground">Sort</div>
      {sorts.map((r, i) => {
        const D = r.desc ? I.arrowDown : I.arrowUp;
        const opts = SORT_KEYS.filter(k => k === r.key || unused.includes(k)).map(k => ({ value: k, label: sortName(k, labels) }));
        return (
          <div key={i} className="flex items-center gap-1.5 px-1 py-[3px]">
            <span className="tnum w-4 shrink-0 text-center text-xs text-muted-foreground">{i + 1}</span>
            <Select variant="word" value={r.key} onChange={k => set(i, { key: k, desc: false })} options={opts} searchable={false} label={`Sort ${i + 1} field`}
              className="w-[7.5rem] max-w-none justify-between bg-background" menuClassName="min-w-[10rem]" />
            <button type="button" onClick={() => set(i, { desc: !r.desc })} title="Flip the order" aria-label={`${sortName(r.key, labels)}: ${sortOrderWord(r)}. Flip the order`}
              className="inline-flex h-7 min-w-0 flex-1 items-center gap-1.5 rounded-md border px-2 text-left text-[13px] transition-colors hover:border-foreground/20 hover:bg-muted focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring ui-field">
              <D className="size-3.5 shrink-0 text-muted-foreground" /><span className="truncate">{sortOrderWord(r)}</span>
            </button>
            {sortIsDefault(sorts) ? <span className="size-7 shrink-0" />
              : <button type="button" onClick={() => drop(i)} title="Remove" aria-label={`Remove ${sortName(r.key, labels).toLowerCase()} sort`}
                  className="flex size-7 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"><I.x className="size-3.5" /></button>}
          </div>
        );
      })}
      {unused.length > 0 && <button type="button" onClick={() => setSorts([...sorts, { key: unused[0], desc: false }])}
        className="mt-0.5 flex h-8 w-full items-center gap-2 rounded-sm px-2 text-left text-sm text-muted-foreground hover:bg-accent hover:text-foreground focus-visible:bg-accent focus-visible:outline-none">
        <I.plus className="size-3.5" />Add sort</button>}
      {!sortIsDefault(sorts) && <><div className="-mx-1 my-1 h-px bg-border" />
        <button type="button" onClick={() => setSorts(SORT_DEFAULT)}
          className="flex h-8 w-full items-center rounded-sm px-2 text-left text-sm text-muted-foreground hover:bg-accent hover:text-foreground focus-visible:bg-accent focus-visible:outline-none">Reset to {sortName('deadline', labels)}</button></>}
    </div>
  );
}

// The Sort button beside Filter. Like Filter it turns blue with a count once you change the sort from the default.
export function SortButton({ sorts, setSorts, labels }) {
  const custom = !sortIsDefault(sorts);
  const said = sorts.map(r => `${sortName(r.key, labels)}, ${sortOrderWord(r).toLowerCase()}`).join(', then ');
  return (
    <Popover align="end" className="w-[22rem] p-1"
      trigger={({ open: isOpen, ...p }) => <button {...p} type="button" title={`Sorted by ${said}`} aria-label={`Sort. Sorted by ${said}`}
        className={cn('inline-flex h-9 items-center gap-1.5 rounded-lg border px-2.5 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ui-control',
          custom ? 'border-blue-500/40 bg-blue-50 text-blue-700 dark:border-blue-500/50 dark:bg-blue-950/60 dark:text-blue-200' : 'text-muted-foreground hover:text-foreground')}>
        <I.updown className="size-3.5" />Sort{custom ? <span className="tnum">· {sorts.length}</span> : null}</button>}>
      <SortEditor sorts={sorts} setSorts={setSorts} labels={labels} />
    </Popover>
  );
}

// The sort chips in the row under the toolbar, one per rule (FilterChips shows them once the sort differs from the default).
// Click a chip to change its field or order; the × removes it.
function SortChips({ sorts, setSorts, labels }) {
  const set = (i, patch) => setSorts(sortSet(sorts, i, patch)), drop = i => setSorts(sortDrop(sorts, i));
  const row = (on, onPick, children) => (
    <button type="button" role="menuitemradio" aria-checked={on} onClick={onPick}
      className={cn('flex h-8 w-full items-center gap-2 rounded-sm px-2 text-left text-sm hover:bg-accent focus-visible:bg-accent focus-visible:outline-none', on && 'font-medium')}>
      {children}{on && <I.check className="ml-auto size-3.5 shrink-0" />}
    </button>
  );
  return sorts.map((r, i) => {
    const A = r.desc ? I.arrowDown : I.arrowUp, name = sortName(r.key, labels);
    const free = SORT_KEYS.filter(k => k === r.key || !sorts.some(x => x.key === k));
    return (
      <div key={r.key} className="group inline-flex h-7 items-center rounded-md border text-sm font-medium ui-control">
        <Popover align="start" className="w-52 p-1"
          trigger={({ open: isOpen, ...p }) => <button {...p} type="button" title={`Sort ${i + 1}: ${name}, ${sortOrderWord(r).toLowerCase()}`} aria-label={`Sort ${i + 1}: ${name}, ${sortOrderWord(r).toLowerCase()}. Change`}
            className={cn('inline-flex h-full max-w-[200px] items-center gap-1.5 rounded-md pl-2 pr-2.5 group-hover:pr-1 group-focus-within:pr-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring', isOpen && 'bg-accent')}>
            <A className="size-3.5 shrink-0 text-muted-foreground" /><span className="truncate">{name}</span>
          </button>}>
          {close => <div role="menu" aria-label={`Sort ${i + 1}`}>
            {row(!r.desc, () => { set(i, { desc: false }); close(); }, <><I.arrowUp className="size-3.5 shrink-0 text-muted-foreground" />{sortOrderWord({ ...r, desc: false })}</>)}
            {row(r.desc, () => { set(i, { desc: true }); close(); }, <><I.arrowDown className="size-3.5 shrink-0 text-muted-foreground" />{sortOrderWord({ ...r, desc: true })}</>)}
            <div className="-mx-1 my-1 h-px bg-border" />
            {free.map(k => <React.Fragment key={k}>{row(k === r.key, () => { if (k !== r.key) set(i, { key: k, desc: false }); close(); }, sortName(k, labels))}</React.Fragment>)}
          </div>}
        </Popover>
        <button type="button" onClick={() => drop(i)} aria-label={`Remove ${name.toLowerCase()} sort`} title="Remove"
          className="mr-1 hidden size-5 items-center justify-center rounded text-muted-foreground hover:bg-destructive/10 hover:text-destructive focus-visible:outline-none group-hover:flex group-focus-within:flex"><I.x className="size-3" /></button>
      </div>
    );
  });
}

// The chips row under the toolbar.
export function FilterChips({ f, sort }) {
  const on = FILTER_KINDS.filter(k => filterSel(k, f).length);
  const sorting = sort && !sortIsDefault(sort.sorts);
  if (!on.length && !sorting) return null;
  const unused = FILTER_KINDS.filter(k => !on.includes(k));
  return (
    <div className="mt-2 flex flex-wrap items-center gap-1.5">
      {on.map(k => {
        const s = filterSummary(k, f), noun = filterNoun(k, f.labels);
        const names = filterSel(k, f).map(v => (filterOptions(k, f).find(o => o.v === v) || { label: v }).label).join(', ');
        return (
          <div key={k} className="group inline-flex h-7 items-center rounded-md border text-sm font-medium ui-control">
            <Popover align="start" className="w-72 p-1"
              trigger={({ open: isOpen, ...p }) => <button {...p} type="button" title={`${noun}: ${names}`} aria-label={`${noun}: ${names}. Change`}
                className={cn('inline-flex h-full max-w-[220px] items-center gap-1.5 rounded-md pl-2.5 pr-2.5 group-hover:pr-1 group-focus-within:pr-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring', isOpen && 'bg-accent')}>
                {k === 'project' && s.first.icon && <span className="shrink-0 text-muted-foreground">{s.first.icon}</span>}
                <span className="truncate">{s.first.label}</span>
                {s.more > 0 && <span className="tnum shrink-0 font-normal text-muted-foreground">+{s.more}</span>}
              </button>}>
              <FilterList kind={k} f={f} />
            </Popover>
            <button type="button" onClick={() => filterClear(k, f)} aria-label={`Remove ${noun.toLowerCase()} filter`} title="Remove"
              className="mr-1 hidden size-5 items-center justify-center rounded text-muted-foreground hover:bg-accent hover:text-foreground focus-visible:outline-none group-hover:flex group-focus-within:flex"><I.x className="size-3" /></button>
          </div>
        );
      })}
      {on.length > 0 && unused.length > 0 && <Popover align="start" className="w-60 p-1"
        trigger={({ open: isOpen, ...p }) => <button {...p} type="button" className={cn('inline-flex h-7 items-center gap-1 rounded-md border border-dashed px-2 text-sm text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring', isOpen && 'bg-muted text-foreground')}>
          <I.plus className="size-3.5" />Filter</button>}>
        <FilterMenu f={f} kinds={unused} side="right" />
      </Popover>}
      {on.length > 0 && <button type="button" onClick={() => FILTER_KINDS.forEach(k => filterClear(k, f))} className="ml-1 rounded-sm px-1 text-sm text-muted-foreground hover:text-foreground hover:underline underline-offset-4">Clear</button>}
      {on.length > 0 && sorting && <span aria-hidden="true" className="mx-1 h-4 w-px bg-border" />}
      {sorting && <SortChips {...sort} />}
      {sorting && <button type="button" onClick={() => sort.setSorts(SORT_DEFAULT)} className="ml-1 rounded-sm px-1 text-sm text-muted-foreground hover:text-foreground hover:underline underline-offset-4">Reset</button>}
    </div>
  );
}
