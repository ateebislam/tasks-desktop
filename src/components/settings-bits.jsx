// Small pieces shared by the Settings pages: a row with a label (SRow), the ⓘ help tip, a quiet input.
import { useState, useEffect } from 'react';
import { cn } from '../lib/base.js';
import { I } from './icons.jsx';

// ⓘ with the longer explanation in a small pop-up on hover or focus.
export const InfoTip = ({ children, label = 'More info' }) => (
  <span className="group/tip relative inline-flex">
    <button type="button" aria-label={label} className="flex size-5 items-center justify-center rounded text-muted-foreground/60 transition-colors hover:text-foreground focus-visible:text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"><I.info className="size-3.5" /></button>
    <span role="tooltip" className="pointer-events-none absolute left-1/2 top-full z-20 mt-1.5 w-64 -translate-x-1/2 rounded-md border bg-popover px-3 py-2 text-xs font-normal leading-snug text-popover-foreground opacity-0 transition-opacity group-hover/tip:opacity-100 group-focus-within/tip:opacity-100 ui-float">{children}</span>
  </span>
);
export const SRow = ({ label, info, children, className }) => (
  <div className={cn('group/row flex min-h-9 items-center gap-3 text-sm', className)}>
    <div className="flex min-w-0 flex-1 items-center gap-1.5"><span className="truncate">{label}</span>{info && <InfoTip label={`About ${typeof label === 'string' ? label.toLowerCase() : 'this setting'}`}>{info}</InfoTip>}</div>
    {children}
  </div>
);
export const quietBtn = 'inline-flex h-7 items-center gap-1 rounded-md px-2 text-[13px] text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50';
// A label that looks like text until you hover it, then edits in place. Saves on Enter or when you leave it.
export function QuietInput({ value, onSave, label, placeholder }) {
  const [v, setV] = useState(value || '');
  useEffect(() => setV(value || ''), [value]);
  const commit = () => { const t = v.trim(); if (t && t !== value) onSave(t); else setV(value || ''); };
  return <input value={v} onChange={e => setV(e.target.value)} onBlur={commit} onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') { e.stopPropagation(); setV(value || ''); setTimeout(() => e.target.blur()); } }}
    aria-label={label} placeholder={placeholder} spellCheck={false}
    className="h-7 w-44 rounded-md border border-transparent px-2 text-right text-[13px] transition-colors hover:border-input focus:border-input focus:text-left focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring ui-quiet" />;
}
