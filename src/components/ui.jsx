/* The building blocks every screen uses: Button, Input, Select, DropdownMenu, Popover, Dialog,
   AlertDialog, Sheet, Calendar, DatePicker, Combobox, Switch, Avatar, and toast for messages.
   A change here shows on every screen, so check a few pages after editing.
   Project rule: messages go through toast() here, which draws the app's own ToastCard. */
import React, { useState, useEffect, useRef, useLayoutEffect, createContext, useContext } from 'react';
import { createPortal } from 'react-dom';
import { updateFade } from '../scrollbars.js';
import { toast as sonner } from './ui/sonner.jsx';
import { cn, norm } from '../lib/base.js';
import { I } from './icons.jsx';
import { nameClash } from '../lib/people.js';
import { toISO, fromISO } from '../lib/dates.js';

/* =========================================================
   Building blocks, styled after shadcn/ui
   ========================================================= */
const buttonVariants = {
  default: 'bg-primary text-primary-foreground shadow hover:bg-primary/90',
  destructive: 'bg-destructive text-destructive-foreground shadow-sm hover:bg-destructive/90',
  outline: 'border ui-fill hover:text-accent-foreground', // 0.20.2: filled grey, no outline (see .ui-fill in index.css)
  secondary: 'ui-fill text-secondary-foreground',
  ghost: 'hover:bg-accent hover:text-accent-foreground',
  link: 'text-primary underline-offset-4 hover:underline',
};
const buttonSizes = { default: 'h-9 px-4 py-2', sm: 'h-8 rounded-md px-3 text-xs', lg: 'h-10 rounded-md px-8', icon: 'h-9 w-9', 'icon-sm': 'h-8 w-8' };
export const Button = React.forwardRef(({ variant = 'default', size = 'default', className, type = 'button', ...p }, ref) => (
  <button ref={ref} type={type} className={cn('inline-flex items-center gap-2 whitespace-nowrap rounded-md text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50', /(^|\s)justify-/.test(className || '') ? '' : 'justify-center', buttonVariants[variant], buttonSizes[size], className)} {...p} />
));

const inputCls = 'flex h-9 w-full rounded-md border border-input px-3 py-1 text-base transition-colors placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50 md:text-sm ui-field';
export const Input = React.forwardRef(({ className, ...p }, ref) => <input ref={ref} className={cn(inputCls, className)} {...p} />);
export const Textarea = React.forwardRef(({ className, ...p }, ref) => (
  <textarea ref={ref} className={cn('flex min-h-[60px] w-full rounded-md border border-input px-3 py-2 text-base placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring md:text-sm ui-field', className)} {...p} />
));
export const Label = ({ className, ...p }) => <label className={cn('text-sm font-medium leading-none', className)} {...p} />;
export const Field = ({ label, htmlFor, children, className, hint }) => (
  <div className={cn('grid gap-2', className)}>
    <Label htmlFor={htmlFor}>{label}</Label>
    {children}
    {hint && <p className="text-[0.8rem] text-muted-foreground">{hint}</p>}
  </div>
);

export const Card = ({ className, ...p }) => <div className={cn('rounded-xl border text-card-foreground ui-card', className)} {...p} />;

export const Kbd = ({ children, className }) => (
  <kbd className={cn('pointer-events-none inline-flex h-5 select-none items-center gap-1 rounded border bg-muted px-1.5 font-mono text-[10px] font-medium text-muted-foreground ui-fill', className)}>{children}</kbd>
);

// The signed-in person, so their Google photo can be shown wherever their name appears.
export const MeContext = createContext(null);
// Your photo: one you picked, else your Google photo. '' means you removed it (0.19.13).
export const photoOf = u => (!u || u.photo === '' ? null : u.photo || u.picture || null);
export const Avatar = ({ name, className, picture }) => {
  const me = useContext(MeContext);
  const pic = picture || (me && photoOf(me) && name && norm(name) === norm(me.name) && !nameClash.has(norm(name)) ? photoOf(me) : null);
  const initials = (name || '').split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0].toUpperCase()).join('');
  return (
    <span className={cn('relative flex h-6 w-6 shrink-0 overflow-hidden rounded-full', className)}>
      {pic
        ? <img src={pic} alt="" className="h-full w-full object-cover" />
        : <span className="flex h-full w-full items-center justify-center rounded-full bg-muted text-[10px] font-medium">{initials || <I.user className="size-3" />}</span>}
    </span>
  );
};

export const Empty = ({ icon, title, description, children }) => (
  <div className="flex flex-col items-center justify-center gap-4 p-12 text-center">
    <div className="flex size-10 items-center justify-center rounded-lg bg-muted text-foreground">{icon}</div>
    <div className="grid gap-1 max-w-sm">
      <h3 className="text-lg font-medium tracking-tight">{title}</h3>
      <p className="text-sm text-muted-foreground">{description}</p>
    </div>
    {children}
  </div>
);

/* Floating layer used by Popover, Dropdown Menu and Combobox */
export function useDismiss(open, setOpen, refs) {
  useEffect(() => {
    if (!open) return;
    // A click in a dropdown opened from inside this one (a Select in the sort popover) keeps this one open.
    // A dropdown opened from inside this one (a Select in the sort menu) is a later [data-float] panel:
    // clicks in it keep this one open, and Escape closes only it.
    const mine = () => refs.map(r => r.current).find(el => el && el.dataset && el.dataset.float);
    const isChild = el => { const m = mine(); return !!m && !!el && el !== m && !!(m.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING); };
    const down = e => { if (!refs.some(r => r.current && r.current.contains(e.target)) && !isChild(e.target.closest && e.target.closest('[data-float]'))) setOpen(false); };
    const key = e => { if (e.key === 'Escape' && ![...document.querySelectorAll('[data-float]')].some(isChild)) { e.stopPropagation(); setOpen(false); } };
    const away = () => setOpen(false);
    document.addEventListener('mousedown', down);
    document.addEventListener('touchstart', down, { passive: true });
    document.addEventListener('keydown', key, true);
    window.addEventListener('resize', away);
    return () => {
      document.removeEventListener('mousedown', down);
      document.removeEventListener('touchstart', down);
      document.removeEventListener('keydown', key, true);
      window.removeEventListener('resize', away);
    };
  }, [open]);
}
/* Motion (0.19.14): keeps a closing menu, dialog or panel on screen for its 150ms closing animation.
   Returns [mounted, closing, last]: `last` is what was showing while it was open, so the closing
   picture doesn't change underneath the animation. With "reduce motion" on, it closes at once. */
const OUT_MS = 150;
const reducedMotion = () => { try { return window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { return false; } };
function usePresence(open, content) {
  const [mounted, setMounted] = useState(open);
  const last = useRef(content);
  if (open) last.current = content;
  useEffect(() => {
    if (open) { setMounted(true); return; }
    if (!mounted) return;
    if (reducedMotion()) { setMounted(false); return; }
    const id = setTimeout(() => setMounted(false), OUT_MS);
    return () => clearTimeout(id);
  }, [open]);
  return [open || mounted, !open && mounted, open ? content : last.current];
}

export function Floating({ anchorRef, open, align = 'start', matchWidth, minMatch, className, children, panelRef }) {
  const [pos, setPos] = useState(null);
  const [shown, closing, kids] = usePresence(open, children);
  useLayoutEffect(() => {
    if (!open || !anchorRef.current) return;
    const place = () => {
      const r = anchorRef.current.getBoundingClientRect();
      const el = panelRef.current; const h = el ? el.offsetHeight : 0; const w = el ? el.offsetWidth : 0;
      const below = window.innerHeight - r.bottom;
      const top = below < h + 12 && r.top > h + 12 ? r.top - h - 4 : r.bottom + 4;
      let left = align === 'end' ? r.right - w : r.left;
      left = Math.max(8, Math.min(left, window.innerWidth - w - 8));
      setPos({ top, left, width: matchWidth ? r.width : undefined, minWidth: minMatch ? r.width : undefined });
    };
    place();
    const id = requestAnimationFrame(place);
    window.addEventListener('scroll', place, true);
    return () => { cancelAnimationFrame(id); window.removeEventListener('scroll', place, true); };
  }, [open]);
  if (!shown) return null;
  return createPortal(
    <div ref={closing ? undefined : panelRef} data-float={closing ? undefined : '1'} aria-hidden={closing || undefined} style={{ position: 'fixed', top: pos ? pos.top : -9999, left: pos ? pos.left : -9999, width: pos && pos.width, minWidth: pos && pos.minWidth, maxWidth: 'calc(100vw - 16px)' }}
      className={cn('z-[80] rounded-md border bg-popover text-popover-foreground outline-none anim-pop ui-float', closing && 'anim-out', className)}>
      {kids}
    </div>, document.body);
}

/* quiet: grey icons that brighten on hover, as in the more-tools menu (0.19.12).
   An item with `toggle` (true/false) shows a switch and keeps the menu open. */
export function DropdownMenu({ trigger, items, align = 'end', quiet = false, className }) {
  const [open, setOpen] = useState(false);
  const a = useRef(null), p = useRef(null);
  useDismiss(open, setOpen, [a, p]);
  useEffect(() => { if (open && p.current) { const f = p.current.querySelector('[role=menuitem]'); f && f.focus(); } }, [open]);
  const onKey = e => {
    const els = [...p.current.querySelectorAll('[role=menuitem]')]; const i = els.indexOf(document.activeElement);
    if (e.key === 'ArrowDown') { e.preventDefault(); els[(i + 1) % els.length].focus(); }
    if (e.key === 'ArrowUp') { e.preventDefault(); els[(i - 1 + els.length) % els.length].focus(); }
    if (e.key === 'Tab') setOpen(false);
  };
  return (
    <>
      {trigger({ ref: a, open, onClick: e => { e.stopPropagation(); setOpen(o => !o); }, 'aria-haspopup': 'menu', 'aria-expanded': open })}
      <Floating anchorRef={a} panelRef={p} open={open} align={align} className={cn('min-w-[10rem] p-1', className)}>
        <div role="menu" className={quiet ? 'menu-quiet' : undefined} onKeyDown={onKey} onClick={e => e.stopPropagation()}>
          {items.map((it, i) => it === 'sep'
            ? <div key={i} className="-mx-1 my-1 h-px bg-muted" />
            : <button key={i} role={it.toggle !== undefined ? 'menuitemcheckbox' : 'menuitem'} aria-checked={it.toggle !== undefined ? !!it.toggle : undefined} type="button"
                onClick={() => { if (it.toggle === undefined) setOpen(false); it.onSelect(); }}
                className={cn('group relative flex w-full cursor-default select-none items-center gap-2 rounded-sm px-2 py-1.5 text-sm outline-none transition-colors hover:bg-accent focus:bg-accent focus:text-accent-foreground',
                  quiet && 'gap-2.5 rounded-md',
                  it.destructive && 'text-destructive hover:text-destructive focus:text-destructive')}>
                {it.icon}{it.label}
                {it.toggle !== undefined
                  ? <span aria-hidden="true" className={cn('ml-auto inline-flex h-4 w-7 shrink-0 items-center rounded-full p-0.5 transition-colors', it.toggle ? 'bg-primary' : 'bg-input')}>
                      <span className={cn('block size-3 rounded-full bg-background shadow-sm transition-transform', it.toggle && 'translate-x-3')} /></span>
                  : it.shortcut && <span className={cn('ml-auto text-xs', quiet ? 'tnum text-muted-foreground' : 'tracking-widest opacity-60')}>{it.shortcut}</span>}
              </button>)}
        </div>
      </Floating>
    </>
  );
}

/* Select: the app's own dropdown, used everywhere instead of the system one.
   options: [{ value, label, node?, icon?, group?, divider? }]
   multiple: value is a list; picking ticks or unticks an option and keeps the list open. */
export function Select({ value, onChange, options, placeholder = 'Choose…', variant = 'field', className, id, label, footer, searchable, renderValue, icon, menuClassName, creatable, multiple }) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const [hi, setHi] = useState(0);
  const a = useRef(null), p = useRef(null), inp = useRef(null), lst = useRef(null);
  useDismiss(open, setOpen, [a, p]);
  const picked = o => (multiple ? (value || []).includes(o.value) : o.value === value);
  const sel = multiple ? ((value || []).length ? options.filter(picked) : null) : options.find(o => o.value === value);
  const canSearch = searchable ?? options.length > 8;
  const nq = norm(q);
  // creatable(text) returns an option for what you typed when nothing matches it exactly (e.g. a new person).
  const list = [...options.filter(o => !nq || norm(o.label).includes(nq) || (o.search && norm(o.search).includes(nq))),
    ...(creatable && nq && !options.some(o => norm(o.label) === nq) ? [creatable(q.trim())] : [])];
  useEffect(() => {
    if (!open) return;
    setQ('');
    setHi(Math.max(0, options.findIndex(o => o.value === value)));
    setTimeout(() => { (inp.current || lst.current) && (inp.current || lst.current).focus(); }, 0);
  }, [open]);
  useEffect(() => {
    if (!open || !lst.current) return;
    const el = lst.current.querySelector(`[data-i="${hi}"]`);
    if (el && el.scrollIntoView) el.scrollIntoView({ block: 'nearest' });
  }, [hi, open]);
  const pick = o => {
    if (multiple) { const v = value || []; onChange(v.includes(o.value) ? v.filter(x => x !== o.value) : [...v, o.value]); return; }
    onChange(o.value); setOpen(false); setTimeout(() => a.current && a.current.focus(), 0);
  };
  const onKey = e => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setHi(h => Math.min(h + 1, list.length - 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setHi(h => Math.max(h - 1, 0)); }
    else if (e.key === 'Home') { e.preventDefault(); setHi(0); }
    else if (e.key === 'End') { e.preventDefault(); setHi(list.length - 1); }
    else if (e.key === 'Enter') { e.preventDefault(); if (list[hi]) pick(list[hi]); }
    else if (e.key === 'Tab') setOpen(false);
  };
  const triggerCls = {
    field: 'flex h-9 w-full items-center gap-2 rounded-md border border-input px-3 text-left text-base md:text-sm transition-colors hover:border-foreground/20 ui-field',
    ghost: 'inline-flex h-8 max-w-full items-center gap-2 rounded-md border border-transparent px-2 text-left text-sm transition-colors hover:bg-muted ui-quiet',
    chip: 'inline-flex h-7 max-w-[16rem] items-center gap-1.5 rounded-full border border-border px-2.5 text-xs text-muted-foreground transition-colors hover:border-foreground/20 hover:text-foreground ui-fill',
    // A dropdown that reads as one word in a sentence (Automations, 0.19.12).
    word: 'inline-flex h-7 max-w-[16rem] items-center gap-1 rounded-md border border-border bg-secondary px-2 text-left text-[13px] font-medium text-foreground transition-colors hover:border-foreground/20 ui-fill',
  }[variant];
  let lastGroup = null;
  return (
    <>
      <button ref={a} id={id} type="button" aria-haspopup="listbox" aria-expanded={open} aria-label={label}
        onClick={() => setOpen(o => !o)}
        onKeyDown={e => { if (!open && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) { e.preventDefault(); setOpen(true); } }}
        className={cn(triggerCls, 'focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring', open && variant !== 'chip' && 'border-input', className)}>
        {icon}
        <span className={cn('flex min-w-0 items-center truncate', variant !== 'word' && 'flex-1', !sel && 'text-muted-foreground')}>
          {sel ? (renderValue ? renderValue(sel) : multiple ? <span className="flex flex-wrap items-center gap-1">{sel.map(o => <React.Fragment key={o.value}>{o.node || o.label}</React.Fragment>)}</span> : (sel.node || <span className="truncate">{sel.label}</span>)) : placeholder}
        </span>
        <I.down className={cn('shrink-0 opacity-50 transition-transform', variant === 'chip' || variant === 'word' ? 'size-3' : 'size-4', open && 'rotate-180')} />
      </button>
      <Floating anchorRef={a} panelRef={p} open={open} minMatch className={cn('p-1 min-w-[14rem]', menuClassName)}>
        <div onKeyDown={onKey}>
          {canSearch && (
            <input ref={inp} value={q} onChange={e => { setQ(e.target.value); setHi(0); }} placeholder="Search…" aria-label="Search options"
              className="mb-1 h-8 w-full border-b bg-transparent px-2 text-sm placeholder:text-muted-foreground focus-visible:outline-none" />
          )}
          <div ref={lst} role="listbox" tabIndex={-1} aria-activedescendant={list[hi] ? `opt-${hi}` : undefined}
            className="max-h-[min(22rem,55vh)] overflow-y-auto focus-visible:outline-none">
            {list.map((o, i) => {
              const head = !nq && o.group && o.group !== lastGroup ? o.group : null;
              if (o.group) lastGroup = o.group;
              return (
                <React.Fragment key={String(o.value) + i}>
                  {(head && i > 0) || (o.divider && !nq && i > 0) ? <div className="mx-1 my-1 h-px bg-border" /> : null}
                  {head && <div className="px-2 pb-0.5 pt-1.5 text-xs text-muted-foreground">{head}</div>}
                  <div id={`opt-${i}`} data-i={i} role="option" aria-selected={picked(o)}
                    onMouseEnter={() => setHi(i)} onMouseDown={e => e.preventDefault()} onClick={() => pick(o)}
                    className={cn('flex min-h-8 cursor-default items-center gap-2 rounded-sm px-2 py-1 text-sm', i === hi && 'bg-accent text-accent-foreground')}>
                    {multiple && <span aria-hidden="true" className={cn('flex size-3.5 shrink-0 items-center justify-center rounded-[4px] border', picked(o) ? 'border-primary bg-primary text-primary-foreground' : 'border-input')}>{picked(o) && <I.check className="size-2.5" />}</span>}
                    {o.icon}
                    <span className="flex min-w-0 flex-1 items-center">{o.node || <span className="truncate">{o.label}</span>}</span>
                    {!multiple && o.value === value && <I.check className="size-3.5 shrink-0 text-muted-foreground" />}
                  </div>
                </React.Fragment>
              );
            })}
            {list.length === 0 && <div className="px-2 py-2 text-sm text-muted-foreground">Nothing found</div>}
          </div>
          {footer && (
            <>
              <div className="mx-1 my-1 h-px bg-border" />
              {footer(() => setOpen(false))}
            </>
          )}
        </div>
      </Floating>
    </>
  );
}

/* Popover */
export function Popover({ trigger, children, align = 'start', className }) {
  const [open, setOpen] = useState(false);
  const a = useRef(null), p = useRef(null);
  useDismiss(open, setOpen, [a, p]);
  return (
    <>
      {trigger({ ref: a, open, onClick: () => setOpen(o => !o), 'aria-expanded': open })}
      <Floating anchorRef={a} panelRef={p} open={open} align={align} className={className}>{typeof children === 'function' ? children(() => setOpen(false)) : children}</Floating>
    </>
  );
}

/* Checkbox & Toggle Group */
export const Checkbox = ({ checked, onChange, label }) => (
  <button type="button" role="checkbox" aria-checked={checked} aria-label={label} data-state={checked ? 'checked' : 'unchecked'} onClick={() => onChange(!checked)}
    className="peer flex h-4 w-4 shrink-0 items-center justify-center rounded-sm border border-primary shadow focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring data-[state=checked]:bg-primary data-[state=checked]:text-primary-foreground">
    {checked && <I.check className="size-3" />}
  </button>
);
export const ToggleGroup = ({ value, onChange, items, label }) => (
  <div role="radiogroup" aria-label={label} className="inline-flex items-center rounded-md shadow-sm">
    {items.map((it, i) => (
      <button key={it.value} type="button" role="radio" aria-checked={value === it.value} data-state={value === it.value ? 'on' : 'off'} onClick={e => onChange(it.value, e.currentTarget)}
        className={cn('inline-flex h-9 items-center justify-center gap-1.5 border border-input px-3 text-sm font-medium transition-colors hover:bg-muted hover:text-muted-foreground focus-visible:z-10 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring data-[state=on]:bg-accent data-[state=on]:text-accent-foreground ui-field',
          i === 0 ? 'rounded-l-md' : '-ml-px', i === items.length - 1 && 'rounded-r-md')}>
        {it.icon}{it.label}
      </button>
    ))}
  </div>
);

// max (an ISO date) greys out the days after it, and marks that day: a task can't be due after its bucket ends.
export function Calendar({ selected, onSelect, max }) {
  const base = selected ? fromISO(selected) : new Date();
  const [month, setMonth] = useState(new Date(base.getFullYear(), base.getMonth(), 1));
  const start = new Date(month); start.setDate(1 - month.getDay());
  const days = Array.from({ length: 42 }, (_, i) => { const d = new Date(start); d.setDate(start.getDate() + i); return d; });
  const today = toISO(new Date());
  const nav = 'inline-flex items-center justify-center rounded-md h-7 w-7 border border-input p-0 opacity-50 hover:opacity-100 hover:bg-accent ui-field';
  return (
    <div className="p-3">
      <div className="relative flex items-center justify-center pt-1 pb-3">
        <button type="button" className={cn(nav, 'absolute left-1')} onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() - 1, 1))} aria-label="Previous month"><I.left /></button>
        <div className="text-sm font-medium">{month.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}</div>
        <button type="button" className={cn(nav, 'absolute right-1')} onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() + 1, 1))} aria-label="Next month"><I.right /></button>
      </div>
      <div className="grid grid-cols-7">
        {['Su','Mo','Tu','We','Th','Fr','Sa'].map(d => <div key={d} className="w-8 text-center text-[0.8rem] font-normal text-muted-foreground pb-1">{d}</div>)}
        {days.map(d => {
          const iso = toISO(d), outside = d.getMonth() !== month.getMonth(), sel = iso === selected, isToday = iso === today;
          const late = !!max && iso > max, isMax = !!max && iso === max;
          return (
            <button key={iso} type="button" onClick={() => !late && onSelect(iso)} disabled={late} title={isMax ? 'Last possible day' : late ? 'After the last possible day' : undefined}
              className={cn('relative h-8 w-8 p-0 text-sm rounded-md font-normal tnum transition-colors hover:bg-accent hover:text-accent-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring',
                isToday && !sel && 'bg-accent text-accent-foreground',
                sel && 'bg-primary text-primary-foreground hover:bg-primary hover:text-primary-foreground',
                outside && !sel && 'text-muted-foreground opacity-50',
                late && 'cursor-not-allowed text-muted-foreground/40 line-through hover:bg-transparent hover:text-muted-foreground/40',
                isMax && !sel && 'ring-1 ring-inset ring-amber-500/70')}>
              {d.getDate()}
            </button>
          );
        })}
      </div>
    </div>
  );
}
export function DatePicker({ id, value, onChange, className, placeholder = 'Pick a date', format = { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' }, variant = 'outline', icon = true, max, note, resetLabel, onReset }) {
  const [open, setOpen] = useState(false);
  const a = useRef(null), p = useRef(null);
  useDismiss(open, setOpen, [a, p]);
  return (
    <>
      <Button id={id} ref={a} variant={variant} onClick={() => setOpen(o => !o)} className={cn('w-full justify-start text-left font-normal', !value && 'text-muted-foreground', className)}>
        {icon && <I.calendar />}
        {value ? fromISO(value).toLocaleDateString(undefined, format) : placeholder}
      </Button>
      <Floating anchorRef={a} panelRef={p} open={open} className="w-auto p-0">
        {note && <div className="max-w-[17rem] border-b px-3 py-2 text-xs leading-relaxed text-muted-foreground">{note}</div>}
        <Calendar selected={value} max={max} onSelect={v => { onChange(v); setOpen(false); }} />
        <div className="flex gap-2 border-t p-2">
          <Button size="sm" variant="ghost" className="flex-1" disabled={!!max && toISO(new Date()) > max} onClick={() => { onChange(toISO(new Date())); setOpen(false); }}>Today</Button>
          {onReset
            ? <Button size="sm" variant="ghost" className="flex-1" onClick={() => { onReset(); setOpen(false); }} disabled={value === max}>{resetLabel}</Button>
            : <Button size="sm" variant="ghost" className="flex-1" onClick={() => { onChange(''); setOpen(false); }} disabled={!value}>Clear</Button>}
        </div>
      </Floating>
    </>
  );
}

/* Combobox (assignee) */
export function Combobox({ id, value, onChange, options, placeholder, createLabel = v => `Assign to “${v}”`, icon, inputClassName, hideIcon }) {
  const [open, setOpen] = useState(false);
  const [hi, setHi] = useState(0);
  const a = useRef(null), p = useRef(null);
  useDismiss(open, setOpen, [a, p]);
  const q = value.trim().toLowerCase();
  const list = options.filter(o => !q || o.toLowerCase().includes(q));
  const exact = options.some(o => o.toLowerCase() === q);
  const rows = [...list, ...(q && !exact ? [{ create: value.trim() }] : [])];
  const pick = r => { onChange(typeof r === 'string' ? r : r.create); setOpen(false); };
  const onKey = e => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setOpen(true); setHi(h => Math.min(h + 1, rows.length - 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setHi(h => Math.max(h - 1, 0)); }
    else if (e.key === 'Enter' && open && rows[hi]) { e.preventDefault(); pick(rows[hi]); }
  };
  return (
    <div ref={a} className="relative">
      <Input id={id} value={value} placeholder={placeholder} autoComplete="off" role="combobox" aria-expanded={open}
        onFocus={() => { setOpen(true); setHi(0); }} onChange={e => { onChange(e.target.value); setOpen(true); setHi(0); }} onKeyDown={onKey} className={cn(!hideIcon && 'pr-8', inputClassName)} />
      {!hideIcon && <I.updown className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 opacity-50" />}
      <Floating anchorRef={a} panelRef={p} open={open && rows.length > 0} matchWidth className="p-1 max-h-60 overflow-auto">
        <div role="listbox">
          {rows.map((r, i) => {
            const label = typeof r === 'string' ? r : createLabel(r.create);
            const sel = typeof r === 'string' && r === value;
            return (
              <button key={label} type="button" role="option" aria-selected={sel} onMouseEnter={() => setHi(i)} onMouseDown={e => e.preventDefault()} onClick={() => pick(r)}
                className={cn('relative flex w-full cursor-default select-none items-center gap-2 rounded-sm px-2 py-1.5 text-sm outline-none', i === hi && 'bg-accent text-accent-foreground')}>
                {typeof r === 'string' ? (icon ? icon(r) : <Avatar name={r} className="h-5 w-5" />) : <I.plus />}
                <span className="truncate">{label}</span>
                {sel && <I.check className="ml-auto" />}
              </button>
            );
          })}
        </div>
      </Floating>
    </div>
  );
}

/* Sheet & Alert Dialog */
// Keeps a .scroll-fade element's edge fades right when its size or content changes (scrolling is handled globally).
function useEdgeFade(ref, on = true) {
  useLayoutEffect(() => {
    const el = ref.current; if (!on || !el) return;
    updateFade(el);
    const ro = new ResizeObserver(() => updateFade(el));
    ro.observe(el); [...el.children].forEach(c => ro.observe(c));
    const mo = new MutationObserver(() => { updateFade(el); [...el.children].forEach(c => ro.observe(c)); });
    mo.observe(el, { childList: true, subtree: true });
    return () => { ro.disconnect(); mo.disconnect(); };
  }, [on]);
}
export function useLockScroll(on) {
  useEffect(() => { if (!on) return; const o = document.body.style.overflow; document.body.style.overflow = 'hidden'; return () => { document.body.style.overflow = o; }; }, [on]);
}
const SHEET_VARIANTS = {
  side: 'fixed inset-y-0 right-0 z-50 flex h-full w-full flex-col border-l bg-background shadow-lg sm:w-[max(28rem,40vw)] sm:max-w-full anim-sheet',
  center: 'fixed left-1/2 top-1/2 z-50 flex h-[min(88vh,920px)] w-[min(880px,calc(100%-2rem))] flex-col overflow-hidden rounded-xl border bg-background anim-zoom ui-float',
  full: 'fixed inset-0 z-50 flex flex-col bg-background anim-fade',
};
export function Sheet({ open, onClose, children, labelledBy, variant = 'side', onPick }) {
  useLockScroll(open);
  const [shown, closing, kids] = usePresence(open, children);
  useEffect(() => {
    if (!open) return;
    const k = e => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', k);
    return () => document.removeEventListener('keydown', k);
  }, [open, onClose]);
  if (!shown) return null;
  return createPortal(
    <>
      {variant !== 'full' && <div className={cn('fixed inset-0 z-50 anim-fade', closing && 'anim-out', variant === 'side' ? 'bg-black/30' : 'bg-black/80')} onClick={e => {
        // With the side sheet open, clicking another task in the list behind it switches to that task.
        if (variant === 'side' && onPick) {
          e.currentTarget.style.pointerEvents = 'none';
          const under = document.elementFromPoint(e.clientX, e.clientY);
          e.currentTarget.style.pointerEvents = '';
          const row = under && under.closest && under.closest('[data-task-id]');
          if (row) { onPick(row.getAttribute('data-task-id')); return; }
        }
        onClose();
      }} />}
      <div role="dialog" aria-modal={closing ? undefined : 'true'} aria-hidden={closing || undefined} aria-labelledby={labelledBy}
        className={cn(SHEET_VARIANTS[variant] || SHEET_VARIANTS.side, closing && 'anim-out')}
        style={{ paddingTop: 'env(safe-area-inset-top,0px)', paddingBottom: 'env(safe-area-inset-bottom,0px)', ...(variant === 'center' ? { transform: 'translate(-50%,-50%)' } : {}) }}>
        {kids}
        <button type="button" onClick={onClose} aria-label="Close"
          className="absolute right-4 rounded-sm opacity-70 ring-offset-background transition-opacity hover:opacity-100 focus:outline-none focus-visible:ring-1 focus-visible:ring-ring"
          style={{ top: 'calc(1rem + env(safe-area-inset-top,0px))' }}><I.x /></button>
      </div>
    </>, document.body);
}
export function AlertDialog({ open, title, description, confirmLabel, onConfirm, onCancel, cancelLabel = 'Cancel', destructive = true }) {
  const cancelRef = useRef(null);
  const [shown, closing, text] = usePresence(open, { title, description, confirmLabel, cancelLabel });
  useEffect(() => {
    if (!open) return;
    cancelRef.current && cancelRef.current.focus();
    const k = e => { if (e.key === 'Escape') { e.stopPropagation(); onCancel(); } };
    document.addEventListener('keydown', k, true);
    return () => document.removeEventListener('keydown', k, true);
  }, [open]);
  if (!shown) return null;
  return createPortal(
    <>
      <div className={cn('fixed inset-0 z-[70] bg-black/80 anim-fade', closing && 'anim-out')} />
      <div role="alertdialog" aria-modal={closing ? undefined : 'true'} aria-hidden={closing || undefined} className={cn('fixed left-1/2 top-1/2 z-[70] grid w-[calc(100%-2rem)] max-w-lg gap-4 rounded-lg border bg-background p-6 anim-zoom ui-float', closing && 'anim-out')} style={{ transform: 'translate(-50%,-50%)' }}>
        <div className="flex flex-col space-y-2 text-center sm:text-left">
          <h2 className="text-lg font-semibold">{text.title}</h2>
          <p className="text-sm text-muted-foreground">{text.description}</p>
        </div>
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button ref={cancelRef} variant="outline" onClick={onCancel}>{text.cancelLabel}</Button>
          <Button variant={destructive ? 'destructive' : 'default'} onClick={onConfirm}>{text.confirmLabel}</Button>
        </div>
      </div>
    </>, document.body);
}

/* Switch & Dialog */
export const Switch = ({ checked, onChange, label }) => (
  <button type="button" role="switch" aria-checked={checked} aria-label={label} data-state={checked ? 'checked' : 'unchecked'} onClick={() => onChange(!checked)}
    className="inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full border-2 border-transparent shadow-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring data-[state=checked]:bg-primary data-[state=unchecked]:bg-input">
    <span data-state={checked ? 'checked' : 'unchecked'} className="pointer-events-none block h-4 w-4 rounded-full bg-background shadow-lg ring-0 transition-transform data-[state=checked]:translate-x-4 data-[state=unchecked]:translate-x-0" />
  </button>
);
export function Dialog({ open, onClose, title, description, children, footer, className }) {
  useLockScroll(open);
  const [shown, closing, view] = usePresence(open, { title, description, children, footer });
  useEffect(() => {
    if (!open) return;
    // An open @/# list inside the dialog takes Esc first.
    const k = e => { if (e.key === 'Escape') { if (e.target && e.target.closest && e.target.closest('[data-picking="1"]')) return; e.stopPropagation(); onClose(); } };
    document.addEventListener('keydown', k, true);
    return () => document.removeEventListener('keydown', k, true);
  }, [open, onClose]);
  if (!shown) return null;
  // The title and the buttons stay put; only the middle scrolls, with faded edges (0.19.12).
  return createPortal(
    <>
      <div className={cn('fixed inset-0 z-[70] bg-black/80 anim-fade', closing && 'anim-out')} onClick={closing ? undefined : onClose} />
      <div role="dialog" aria-modal={closing ? undefined : 'true'} aria-hidden={closing || undefined} aria-labelledby={closing ? undefined : 'dlg-title'}
        className={cn('fixed left-1/2 top-1/2 z-[70] flex max-h-[calc(100%-2rem)] w-[calc(100%-2rem)] flex-col gap-5 overflow-hidden rounded-lg border bg-background p-6 anim-zoom ui-float', closing && 'anim-out', className || 'max-w-2xl')} style={{ transform: 'translate(-50%,-50%)' }}>
        <div className="flex shrink-0 flex-col space-y-1.5 pr-6 text-left">
          <h2 id={closing ? undefined : 'dlg-title'} className="text-lg font-semibold leading-none tracking-tight break-words">{view.title}</h2>
          {view.description && <p className="text-sm text-muted-foreground">{view.description}</p>}
        </div>
        <DialogBody>{view.children}</DialogBody>
        {view.footer && <div className="flex shrink-0 flex-col-reverse gap-2 sm:flex-row sm:justify-end">{view.footer}</div>}
        <button type="button" onClick={onClose} aria-label="Close" className="absolute right-4 top-4 rounded-sm opacity-70 transition-opacity hover:opacity-100 focus:outline-none focus-visible:ring-1 focus-visible:ring-ring"><I.x /></button>
      </div>
    </>, document.body);
}

// The scrolling middle of a dialog. The negative margins give focus rings and the scroll bar room at the edges.
function DialogBody({ children }) {
  const ref = useRef(null);
  useEdgeFade(ref);
  return <div ref={ref} className="scroll-fade -mx-6 -my-1 grid min-h-0 flex-1 gap-5 overflow-y-auto px-6 py-1">{children}</div>;
}

/* Toasts: shadcn/ui Sonner for the motion and stacking, drawn with the app's own toast design.
   Every message in the app goes through toast(title, description, opts); opts.undo adds an Undo button. */
// Set by the app, so a message's "Undo" button can undo the change it describes.
export const undoHook = { current: null };
function ToastCard({ id, title, description, undo }) {
  return (
    <div className="flex w-[var(--width)] max-w-[calc(100vw-2rem)] items-start gap-3 rounded-lg border bg-background p-4 text-sm text-foreground ui-float">
      <div className="min-w-0 flex-1">
        <div className="font-medium">{title}</div>
        {description && <div className="text-muted-foreground mt-0.5">{description}</div>}
      </div>
      {undo && (
        <button type="button" onClick={() => { undoHook.current && undoHook.current(); sonner.dismiss(id); }}
          className="shrink-0 rounded-md border px-2.5 py-1 text-xs font-medium hover:bg-muted ui-fill">Undo</button>
      )}
    </div>
  );
}
export const toast = (title, description, opts = {}) => {
  const undo = !!opts.undo && !!undoHook.current;
  return sonner.custom(id => <ToastCard id={id} title={title} description={description} undo={undo} />,
    { ...(opts.id ? { id: opts.id } : {}), duration: opts.duration != null ? opts.duration : undo ? 6000 : 3000 });
};
// Errors and successes look the same as any other message.
toast.error = toast;
toast.success = toast;
