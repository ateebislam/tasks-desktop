// Window chrome: the light/dark button, the minimise, maximise and close buttons, and the slot pages use to put controls in the top bar.
import { useState, useEffect } from 'react';
import { flushSync } from 'react-dom';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { readTheme, setTheme } from '../theme.js';
import { cn, IS_MAC } from '../lib/base.js';
import { I } from './icons.jsx';
import { Button } from './ui.jsx';

/* Light, dark, or follow Windows. Remembered on this computer. */
export const THEMES = [{ id: 'light', label: 'Light' }, { id: 'dark', label: 'Dark' }, { id: 'system', label: IS_MAC ? 'Match Mac' : 'Match Windows' }];
export function useTheme() {
  const [mode, setMode] = useState(readTheme);
  const [systemDark, setSystemDark] = useState(() => window.matchMedia('(prefers-color-scheme: dark)').matches);
  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const on = e => setSystemDark(e.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  // `from`: the control that was clicked, where the circle starts (see src/theme.js).
  const choose = (m, from) => setTheme(m, from);
  // flushSync so the new theme is fully drawn when the animation takes its "after" picture.
  useEffect(() => { const on = e => flushSync(() => setMode(e.detail)); window.addEventListener('tasks-theme', on); return () => window.removeEventListener('tasks-theme', on); }, []);
  const dark = mode === 'dark' || (mode === 'system' && systemDark);
  return { mode, dark, choose, toggle: from => choose(dark ? 'light' : 'dark', from) };
}

export function ThemeToggle() {
  const th = useTheme();
  // One click switches light and dark (0.19.14). Match Windows lives in Settings > Appearance.
  const label = th.dark ? 'Switch to light mode' : 'Switch to dark mode';
  return (
    <Button variant="outline" size="icon" className="rounded-lg bg-card shadow-none" data-theme-toggle aria-label={label} title={`${label}  (Shift+D)`}
      onClick={e => th.toggle(e.currentTarget)}>{th.dark ? <I.moon /> : <I.sun />}</Button>
  );
}

/* Our own window buttons (0.19.14): the Windows title bar is off, so minimize, maximize and close live in the
   slim top row. Close does what the Windows one did (hide to the tray when that's on). */
export function WindowControls() {
  const [max, setMax] = useState(false);
  useEffect(() => {
    let off;
    try {
      const w = getCurrentWindow();
      const read = () => w.isMaximized().then(setMax).catch(() => {});
      read();
      w.onResized(read).then(f => { off = f; }).catch(() => {});
    } catch (e) {}
    return () => { if (off) off(); };
  }, []);
  const act = f => () => { try { f(getCurrentWindow()).catch(() => {}); } catch (e) {} };
  const base = 'flex h-10 w-[46px] items-center justify-center text-muted-foreground transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring';
  return (
    <div className="flex shrink-0 self-stretch">
      <button type="button" onClick={act(w => w.minimize())} aria-label="Minimize" title="Minimize" className={cn(base, 'hover:bg-muted hover:text-foreground')}>
        <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true"><path d="M0 5.5h10" stroke="currentColor" /></svg>
      </button>
      <button type="button" onClick={act(w => w.toggleMaximize())} aria-label={max ? 'Restore' : 'Maximize'} title={max ? 'Restore' : 'Maximize'} className={cn(base, 'hover:bg-muted hover:text-foreground')}>
        {max
          ? <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true"><path d="M2.5 2.5V1.5a1 1 0 0 1 1-1h5a1 1 0 0 1 1 1v5a1 1 0 0 1-1 1h-1" stroke="currentColor" fill="none" /><rect x="0.5" y="2.5" width="7" height="7" rx="1" stroke="currentColor" fill="none" /></svg>
          : <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true"><rect x="0.5" y="0.5" width="9" height="9" rx="1.5" stroke="currentColor" fill="none" /></svg>}
      </button>
      <button type="button" onClick={act(w => w.close())} aria-label="Close" title="Close" className={cn(base, 'hover:bg-red-600 hover:text-white')}>
        <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true"><path d="M0.5 0.5l9 9M9.5 0.5l-9 9" stroke="currentColor" /></svg>
      </button>
    </div>
  );
}

/* Each page's title and summary sit in the big page header at the top (0.19.14). Pages render
   <PageHead>, which moves itself into that header's slot (window-only pages keep it in place). */
const headSlot = { el: null, subs: new Set() };
export const setHeadSlot = el => { if (headSlot.el === el) return; headSlot.el = el; headSlot.subs.forEach(f => f()); };
export function useHeadSlot() {
  const [el, setEl] = useState(headSlot.el);
  useEffect(() => { const f = () => setEl(headSlot.el); headSlot.subs.add(f); f(); return () => { headSlot.subs.delete(f); }; }, []);
  return el;
}
