// The command palette (Ctrl + K). The commands themselves are listed in App.jsx, where the actions are.
import React, { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { cn, norm } from '../lib/base.js';
import { I } from '../components/icons.jsx';
import { Kbd, useLockScroll } from '../components/ui.jsx';

/* Command palette (Ctrl+K): jump to anything, or run an action, by typing. */
export function CommandPalette({ open, onClose, items }) {
  const [q, setQ] = useState('');
  const [hi, setHi] = useState(0);
  const lst = useRef(null);
  useEffect(() => { if (open) { setQ(''); setHi(0); } }, [open]);
  useLockScroll(open);
  useEffect(() => {
    if (!open) return;
    const k = e => { if (e.key === 'Escape') { e.stopPropagation(); onClose(); } };
    document.addEventListener('keydown', k, true);
    return () => document.removeEventListener('keydown', k, true);
  }, [open, onClose]);
  useEffect(() => { const el = lst.current && lst.current.querySelector(`[data-i="${hi}"]`); if (el && el.scrollIntoView) el.scrollIntoView({ block: 'nearest' }); }, [hi]);
  if (!open) return null;
  const words = norm(q).split(/\s+/).filter(Boolean);
  const match = it => words.every(w => norm(`${it.label} ${it.hint || ''} ${it.keywords || ''}`).includes(w));
  const groups = ['Actions', 'Tasks', 'Buckets', 'Documents'];
  const shown = [];
  groups.forEach(g => { shown.push(...items.filter(it => it.group === g && match(it)).slice(0, g === 'Actions' && !q ? 8 : 8)); });
  const run = it => { onClose(); setTimeout(() => it.run(), 0); };
  const onKey = e => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setHi(h => Math.min(h + 1, shown.length - 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setHi(h => Math.max(h - 1, 0)); }
    else if (e.key === 'Enter') { e.preventDefault(); if (shown[hi]) run(shown[hi]); }
  };
  let last = null;
  return createPortal(
    <>
      <div className="fixed inset-0 z-[85] bg-black/40 anim-fade" onClick={onClose} />
      <div role="dialog" aria-modal="true" aria-label="Command palette"
        className="fixed inset-x-0 mx-auto top-[14vh] z-[86] w-[min(640px,calc(100%-2rem))] overflow-hidden rounded-xl border bg-popover text-popover-foreground anim-pop ui-float">
        <div className="flex items-center gap-2 border-b px-4">
          <I.search className="text-muted-foreground" />
          <input autoFocus value={q} onChange={e => { setQ(e.target.value); setHi(0); }} onKeyDown={onKey} placeholder="Type a command, or search tasks, buckets and documents…" aria-label="Command"
            className="h-12 flex-1 bg-transparent text-sm placeholder:text-muted-foreground focus-visible:outline-none" />
          <Kbd>Esc</Kbd>
        </div>
        <div ref={lst} role="listbox" className="max-h-[min(26rem,60vh)] overflow-y-auto p-1.5">
          {shown.length === 0 && <div className="px-3 py-6 text-center text-sm text-muted-foreground">Nothing matches “{q}”.</div>}
          {shown.map((it, i) => {
            const head = it.group !== last ? it.group : null; last = it.group;
            return (
              <React.Fragment key={it.id}>
                {head && <div className="px-2.5 pb-1 pt-2 text-[11px] font-medium text-muted-foreground">{head === 'Buckets' && it.groupLabel ? it.groupLabel : head}</div>}
                <div role="option" aria-selected={i === hi} data-i={i} onMouseEnter={() => setHi(i)} onClick={() => run(it)}
                  className={cn('flex h-9 cursor-default items-center gap-2.5 rounded-md px-2.5 text-sm [&_svg]:size-4 [&_svg]:shrink-0 [&_svg]:text-muted-foreground', i === hi && 'bg-accent')}>
                  {it.icon}<span className="min-w-0 flex-1 truncate">{it.label}</span>
                  {it.hint && <span className="shrink-0 truncate text-xs text-muted-foreground">{it.hint}</span>}
                </div>
              </React.Fragment>
            );
          })}
        </div>
      </div>
    </>, document.body);
}
