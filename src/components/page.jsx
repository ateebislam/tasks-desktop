// Page layout pieces used by every page: the big title, the header row, the tabs and the search box.
import { createPortal } from 'react-dom';
import { cn } from '../lib/base.js';
import { I } from './icons.jsx';
import { Input } from './ui.jsx';
import { useHeadSlot } from './chrome.jsx';

export const PageTitle = ({ title, children }) => (
  <div className="flex min-w-0 flex-wrap items-baseline gap-x-3.5 gap-y-1">
    <h1 className="shrink-0 text-[28px] font-semibold leading-9 tracking-tight">{title}</h1>
    {children}
  </div>
);
export function PageHead({ title, sub }) {
  const slot = useHeadSlot();
  const head = <PageTitle title={title}>{sub && <span className="min-w-0 truncate text-sm text-muted-foreground">{sub}</span>}</PageTitle>;
  return slot ? createPortal(head, slot) : <div className="mt-6">{head}</div>;
}
export const PageBar = ({ children, className }) => <div className={cn('mt-3 flex min-h-8 flex-wrap items-center gap-1.5', className)}>{children}</div>;
export function FilterTabs({ items, value, onChange, label }) {
  return (
    <div role="tablist" aria-label={label} className="inline-flex h-9 max-w-full items-center overflow-x-auto rounded-lg bg-muted p-1 text-muted-foreground">
      {items.map(c => (
        <button key={c.id} role="tab" type="button" aria-selected={value === c.id} onClick={() => onChange(c.id)}
          className={cn('inline-flex h-7 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md px-2.5 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring',
            value === c.id ? 'bg-background text-foreground shadow' : 'hover:text-foreground')}>
          {c.dot && <span className={cn('size-2 rounded-full', c.dot)} />}{c.icon}{c.label}
          {c.count === undefined || c.count === null ? null : c.badge && c.count > 0
            ? <span className="tnum rounded-full bg-blue-500 px-1.5 text-[10px] font-medium leading-4 text-white">{c.count}</span>
            : <span className="tnum text-xs font-normal opacity-70">{c.count}</span>}
        </button>
      ))}
    </div>
  );
}
export const PageSearch = ({ value, onChange, placeholder }) => (
  <div className="relative w-full sm:w-56">
    <I.search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
    <Input value={value} onChange={e => onChange(e.target.value)} placeholder={placeholder} aria-label={placeholder} className="h-9 bg-card pl-8 text-sm shadow-none"
      onKeyDown={e => { if (e.key === 'Escape') { e.stopPropagation(); onChange(''); e.currentTarget.blur(); } }} />
  </div>
);
