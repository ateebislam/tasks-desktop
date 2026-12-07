/* Quick capture: the box you type a task into, its own small window (opened by the global
   shortcut), and reading that shortcut from Settings. PREF_DEFAULTS holds the default General settings. */
import { useState, useEffect, useRef, useLayoutEffect, useMemo } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { emit } from '@tauri-apps/api/event';
import { getCurrentWindow, LogicalSize } from '@tauri-apps/api/window';
import { WebviewWindow } from '@tauri-apps/api/webviewWindow';
import { cn, IS_MAC, norm } from '../lib/base.js';
import { I } from '../components/icons.jsx';
import { Kbd, toast } from '../components/ui.jsx';
import { LABEL_DEFAULTS, plural } from '../lib/store.js';
import { useTheme } from '../components/chrome.jsx';
import { useLockFromMain } from './lock.jsx';

/* Preferences for this computer. */
export const PREF_DEFAULTS = { keepInTray: true, captureKey: 'Ctrl+Shift+Space', idleMinutes: 20, oneAtATime: false };
export const readPrefs = () => { try { return { ...PREF_DEFAULTS, ...(JSON.parse(localStorage.getItem('tasks-prefs')) || {}) }; } catch (e) { return { ...PREF_DEFAULTS }; } };
// On a Mac (0.21.1) "Ctrl" in a shortcut means Cmd (CommandOrControl), and the Control key itself is saved as "Control".
export const accel = k => k.split('+').map(p => p === 'Ctrl' ? 'CommandOrControl' : p === 'Win' ? 'Super' : p).join('+');

// Quick capture: a small window that floats over whatever you're doing.
export async function openCaptureWindow() {
  try {
    const existing = await WebviewWindow.getByLabel('capture');
    if (existing) { await existing.show(); await existing.setFocus(); return; }
    new WebviewWindow('capture', { url: 'index.html#capture=1', title: 'Quick capture', width: CAPTURE_W, height: 132, center: true, resizable: false, decorations: false, alwaysOnTop: true, skipTaskbar: true, focus: true,
      transparent: true, shadow: false });
  } catch (e) { toast.error('Couldn’t open quick capture', String(e)); }
}

// The main window keeps a short copy of the bucket and platform lists here, so the quick capture window can offer them.
export const captureListsKey = ws => 'tasks-capture-lists-' + (ws || 'product');
const readCaptureLists = ws => {
  try { const v = JSON.parse(localStorage.getItem(captureListsKey(ws))); if (v && Array.isArray(v.buckets)) return v; } catch (e) {}
  return { buckets: [], platforms: [], labels: { bucket: LABEL_DEFAULTS.bucket, platform: LABEL_DEFAULTS.platform } };
};
// "@" or "#" at the start of a word, up to the caret, opens a picker.
const captureToken = (text, caret) => {
  const m = /(^|\s)([@#])([^@#\n]{0,40})$/.exec(text.slice(0, caret));
  return m ? { kind: m[2] === '@' ? 'bucket' : 'platform', start: caret - m[3].length - 1, query: m[3] } : null;
};

// Quick capture box, used by the floating window and by Quick add in the app.
// The text box grows as you type, up to maxHeight, then scrolls. @ picks a bucket and # picks a platform.
export function CaptureBox({ lists, maxHeight, onSave, onCancel, onPicking, compact }) {
  const [v, setV] = useState('');
  const [bucket, setBucket] = useState('');
  const [platform, setPlatform] = useState('');
  const [tok, setTok] = useState(null);
  const [hi, setHi] = useState(0);
  const skip = useRef(-1);
  const ta = useRef(null);
  const labels = lists.labels || {};
  const L = { bucket: labels.bucket || LABEL_DEFAULTS.bucket, platform: labels.platform || LABEL_DEFAULTS.platform };
  const options = useMemo(() => {
    if (!tok) return [];
    const q = norm(tok.query);
    const src = (tok.kind === 'bucket' ? lists.buckets : lists.platforms) || [];
    return src.filter(x => !q || norm(x.name).includes(q))
      .sort((a, b) => (norm(b.name).startsWith(q) - norm(a.name).startsWith(q)) || ((a.done ? 1 : 0) - (b.done ? 1 : 0)))
      .slice(0, 8);
  }, [tok, lists]);
  // A query with a space and no match is just text, so the picker steps aside.
  const picking = !!tok && (options.length > 0 || !/\s/.test(tok.query));
  useEffect(() => { onPicking && onPicking(picking); }, [picking]);
  useLayoutEffect(() => {
    const el = ta.current; if (!el) return;
    el.style.height = 'auto';
    const h = el.scrollHeight;
    el.style.height = Math.min(h, maxHeight) + 'px';
    el.style.overflowY = h > maxHeight ? 'auto' : 'hidden';
  }, [v, maxHeight]);
  useEffect(() => { const t = setTimeout(() => ta.current && ta.current.focus(), 50); return () => clearTimeout(t); }, []);
  const look = (text, caret) => {
    const t = captureToken(text, caret);
    if (t && t.start === skip.current) { setTok(null); return; }
    if (!t) skip.current = -1;
    setTok(t); setHi(0);
  };
  const pick = o => {
    const el = ta.current; const caret = el ? el.selectionStart : v.length;
    const left = v.slice(0, tok.start), right = v.slice(caret);
    const nv = /\s$/.test(left) && /^\s/.test(right) ? left + right.slice(1) : left + right;
    if (tok.kind === 'bucket') setBucket(o.name); else setPlatform(o.name);
    setV(nv); setTok(null); skip.current = -1;
    requestAnimationFrame(() => { if (ta.current) { ta.current.focus(); ta.current.setSelectionRange(tok.start, tok.start); } });
  };
  const save = () => onSave({ title: v.replace(/\s+/g, ' ').trim(), bucket, project: platform });
  // The Bucket and Platform buttons type @ or # at the caret, which opens the same list as typing it.
  const startPick = ch => {
    const el = ta.current; const c = el ? el.selectionStart : v.length;
    const left = v.slice(0, c), pre = left && !/\s$/.test(left) ? ' ' : '';
    const nv = left + pre + ch + v.slice(c), at = c + pre.length + 1;
    setV(nv); skip.current = -1;
    requestAnimationFrame(() => { if (ta.current) { ta.current.focus(); ta.current.setSelectionRange(at, at); } look(nv, at); });
  };
  const onKey = e => {
    if (picking && options.length && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) { e.preventDefault(); setHi(h => (h + (e.key === 'ArrowDown' ? 1 : -1) + options.length) % options.length); return; }
    if (picking && options.length && (e.key === 'Enter' || e.key === 'Tab')) { e.preventDefault(); pick(options[Math.min(hi, options.length - 1)]); return; }
    if (picking && e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); skip.current = tok.start; setTok(null); return; }
    if (e.key === 'Enter') { e.preventDefault(); save(); return; }
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); onCancel(); }
  };
  const chip = (kind, name, dot, clear) => (
    <span key={kind} className="inline-flex h-6 max-w-[16rem] items-center gap-1.5 rounded-md border bg-muted/60 pl-2 pr-1 text-xs ui-fill">
      <span className="text-muted-foreground">{kind === 'bucket' ? '@' : '#'}</span>
      {dot && <span className={cn('size-2 shrink-0 rounded-full', dot)} />}
      <span className="truncate font-medium">{name}</span>
      <button type="button" onMouseDown={e => e.preventDefault()} onClick={clear} aria-label={`Remove ${L[kind].toLowerCase()} ${name}`}
        className="flex size-4 items-center justify-center rounded text-muted-foreground hover:bg-muted hover:text-foreground"><I.x className="size-3" /></button>
    </span>
  );
  const dotOf = (kind, name) => (((kind === 'bucket' ? lists.buckets : lists.platforms) || []).find(x => norm(x.name) === norm(name)) || {}).dot;
  const list = picking && (
    <div role="listbox" aria-label={L[tok.kind]} className="border-t px-2 py-1.5">
      <div className="px-2 pb-1 pt-1 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">{plural(L[tok.kind])}</div>
      {options.length ? options.map((o, i) => (
        <div key={o.name} role="option" aria-selected={i === hi} onMouseDown={e => e.preventDefault()} onMouseEnter={() => setHi(i)} onClick={() => pick(o)}
          className={cn('flex h-[34px] cursor-pointer items-center gap-2 rounded-[10px] px-2 text-sm', i === hi && 'bg-muted')}>
          <span className={cn('size-2 shrink-0 rounded-full', o.dot || 'bg-zinc-400')} />
          <span className={cn('min-w-0 flex-1 truncate', o.done && 'text-muted-foreground')}>{o.name}</span>
          {o.note && <span className="shrink-0 text-xs text-muted-foreground">{o.note}</span>}
          {i === hi && <Kbd>Enter</Kbd>}
        </div>
      )) : <div className="px-2 py-1.5 text-sm text-muted-foreground">{tok.query ? `No ${L[tok.kind].toLowerCase()} matches “${tok.query}”` : `No ${plural(L[tok.kind]).toLowerCase()} yet`}</div>}
    </div>
  );
  const pill = (kind, name) => name ? (
    <span key={kind} className="inline-flex h-[30px] max-w-[15rem] items-center gap-1.5 rounded-lg border bg-muted pl-3 pr-1.5 text-[13px] ui-fill">
      {dotOf(kind, name) && <span className={cn('size-2 shrink-0 rounded-full', dotOf(kind, name))} />}
      <button type="button" onMouseDown={e => e.preventDefault()} onClick={() => startPick(kind === 'bucket' ? '@' : '#')} title={`Change ${L[kind].toLowerCase()}`} className="truncate font-medium">{name}</button>
      <button type="button" onMouseDown={e => e.preventDefault()} onClick={() => kind === 'bucket' ? setBucket('') : setPlatform('')} aria-label={`Remove ${L[kind].toLowerCase()} ${name}`}
        className="flex size-[18px] items-center justify-center rounded-full text-muted-foreground hover:bg-background hover:text-foreground"><I.x className="size-3" /></button>
    </span>
  ) : (
    <button key={kind} type="button" onMouseDown={e => e.preventDefault()} onClick={() => startPick(kind === 'bucket' ? '@' : '#')}
      className="inline-flex h-[30px] items-center gap-1.5 rounded-lg border px-3 text-[13px] text-muted-foreground hover:bg-muted hover:text-foreground ui-fill">
      {kind === 'bucket' ? <I.layers className="size-3.5" /> : <span className="w-3.5 text-center text-[15px] leading-none">#</span>}{L[kind]}
    </button>
  );
  if (!compact) return (
    <div>
      <div className="flex items-start gap-3.5 px-[22px] pb-4 pt-5">
        <I.plus className="mt-1 size-[22px] shrink-0 text-muted-foreground" />
        <textarea ref={ta} rows={1} value={v} aria-label="New task" spellCheck data-picking={picking ? '1' : undefined}
          placeholder="What needs doing?"
          onChange={e => { const t = e.target.value.replace(/\r?\n/g, ' '); setV(t); look(t, e.target.selectionStart); }}
          onSelect={e => look(e.target.value, e.target.selectionStart)}
          onKeyDown={onKey}
          className="min-w-0 flex-1 resize-none bg-transparent text-[21px] leading-[30px] tracking-[-0.01em] placeholder:text-muted-foreground focus-visible:outline-none" />
      </div>
      {list}
      <div className="flex items-center justify-between gap-2 border-t bg-muted/30 px-3.5 py-2.5">
        {picking ? (
          <div className="flex items-center gap-3.5 text-xs text-muted-foreground">
            <span className="inline-flex items-center gap-1.5"><Kbd>↑↓</Kbd>move</span>
            <span className="inline-flex items-center gap-1.5"><Kbd>Enter</Kbd>pick</span>
            <span className="inline-flex items-center gap-1.5"><Kbd>Esc</Kbd>keep as text</span>
          </div>
        ) : <div className="flex min-w-0 items-center gap-1.5">{pill('bucket', bucket)}{pill('platform', platform)}</div>}
        <div className="flex shrink-0 items-center gap-3 text-xs text-muted-foreground">
          {picking && tok.kind === 'platform'
            ? <span>Picking a {L.platform.toLowerCase()} sends it to Open</span>
            : platform ? <span className="inline-flex items-center gap-1.5"><I.arrowRight className="size-3.5" />Saves to <span className="font-medium text-foreground">Open</span></span>
              : <span className="inline-flex items-center gap-1.5"><I.inbox className="size-3.5" />Saves to Inbox</span>}
          {!picking && <Kbd>Enter ↵</Kbd>}
        </div>
      </div>
    </div>
  );
  return (
    <div className="grid gap-2">
      <div className="flex items-start gap-3">
        {!compact && <span className="mt-[3px] flex size-7 shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground"><I.plus className="size-4" /></span>}
        <textarea ref={ta} rows={1} value={v} aria-label="New task" spellCheck data-picking={picking ? '1' : undefined}
          placeholder={`New task… @ for ${L.bucket.toLowerCase()}, # for ${L.platform.toLowerCase()}`}
          onChange={e => { const t = e.target.value.replace(/\r?\n/g, ' '); setV(t); look(t, e.target.selectionStart); }}
          onSelect={e => look(e.target.value, e.target.selectionStart)}
          onKeyDown={onKey}
          className={cn('min-w-0 flex-1 resize-none bg-transparent py-[5px] text-base leading-6 placeholder:text-muted-foreground focus-visible:outline-none', compact && 'rounded-md border border-input px-3 focus-visible:ring-1 focus-visible:ring-ring ui-field')} />
        {!compact && <Kbd className="mt-[7px]">Enter ↵</Kbd>}
      </div>
      {(bucket || platform) && (
        <div className={cn('flex flex-wrap gap-1.5', !compact && 'pl-10')}>
          {bucket && chip('bucket', bucket, dotOf('bucket', bucket), () => setBucket(''))}
          {platform && chip('platform', platform, dotOf('platform', platform), () => setPlatform(''))}
        </div>
      )}
      {picking && (
        <div role="listbox" aria-label={L[tok.kind]} className={cn('rounded-lg border bg-popover p-1 text-popover-foreground anim-pop ui-float', !compact && 'ml-10')}>
          <div className="px-2 pb-1 pt-0.5 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">{plural(L[tok.kind])}</div>
          {options.length ? options.map((o, i) => (
            <div key={o.name} role="option" aria-selected={i === hi} onMouseDown={e => e.preventDefault()} onMouseEnter={() => setHi(i)} onClick={() => pick(o)}
              className={cn('flex h-8 cursor-pointer items-center gap-2 rounded-md px-2 text-sm', i === hi && 'bg-muted')}>
              <span className={cn('size-2 shrink-0 rounded-full', o.dot || 'bg-zinc-400')} />
              <span className={cn('min-w-0 flex-1 truncate', o.done && 'text-muted-foreground')}>{o.name}</span>
              {o.note && <span className="shrink-0 text-xs text-muted-foreground">{o.note}</span>}
              {i === hi && <Kbd>Enter</Kbd>}
            </div>
          )) : <div className="px-2 py-1.5 text-sm text-muted-foreground">{tok.query ? `No ${L[tok.kind].toLowerCase()} matches “${tok.query}”` : `No ${plural(L[tok.kind]).toLowerCase()} yet`}</div>}
        </div>
      )}
    </div>
  );
}

const CAPTURE_W = 720;
const CAPTURE_RADIUS = 14; // matches .capture-panel in index.css
export function QuickCaptureWindow() {
  const [lists, setLists] = useState(() => { let ws = 'product'; try { ws = localStorage.getItem('tasks-ws') || 'product'; } catch (e) {} return readCaptureLists(ws); });
  const [maxH, setMaxH] = useState(() => Math.max(72, Math.round(((window.screen && window.screen.availHeight) || 900) * 0.3)));
  const box = useRef(null);
  const th = useTheme();
  const close = () => getCurrentWindow().close().catch(() => {});
  // While the main window is locked (0.21.0), quick capture doesn't open.
  const locked = useLockFromMain();
  useEffect(() => { if (locked) close(); }, [locked]);
  // A plain solid panel. The page behind it is the same color, so the rounded corners Windows cuts never show a sliver.
  useLayoutEffect(() => {
    document.documentElement.style.background = 'hsl(var(--popover))'; document.body.style.background = 'transparent';
  }, [th.dark]);
  // Sizes the window to the box and rounds its corners (capture_glass in lib.rs, with no blur). Outside Windows only the size changes.
  const height = useRef(0);
  const shape = () => {
    const h = height.current; if (!h) return;
    invoke('capture_glass', { width: CAPTURE_W, height: h, radius: CAPTURE_RADIUS, frost: 0, dark: th.dark })
      .catch(() => getCurrentWindow().setSize(new LogicalSize(CAPTURE_W, h)).catch(() => {}));
  };
  const shapeRef = useRef(shape); shapeRef.current = shape;
  useEffect(() => {
    let un = null;
    getCurrentWindow().onFocusChanged(({ payload }) => { if (!payload) close(); }).then(f => { un = f; }).catch(() => {});
    const onStore = () => { let ws = 'product'; try { ws = localStorage.getItem('tasks-ws') || 'product'; } catch (e) {} setLists(readCaptureLists(ws)); setMaxH(Math.max(72, Math.round(((window.screen && window.screen.availHeight) || 900) * 0.3))); };
    window.addEventListener('storage', onStore); window.addEventListener('focus', onStore);
    return () => { try { un && un(); } catch (e) {} window.removeEventListener('storage', onStore); window.removeEventListener('focus', onStore); };
  }, []);
  // The window follows the box: taller as the text wraps or a list opens.
  useEffect(() => {
    const el = box.current; if (!el || typeof ResizeObserver === 'undefined') return;
    let last = 0;
    const ro = new ResizeObserver(() => {
      const h = Math.ceil(el.getBoundingClientRect().height);
      if (h === last) return; last = h;
      height.current = h; shapeRef.current();
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const save = async ({ title, bucket, project }) => {
    if (!title) return close();
    let ws = 'product'; try { ws = localStorage.getItem('tasks-ws') || 'product'; } catch (e) {}
    await emit('capture-task', { title, ws, bucket, project }).catch(() => {});
    close();
  };
  return (
    <div ref={box} className="capture-panel">
      <CaptureBox lists={lists} maxHeight={maxH} onSave={save} onCancel={close} />
    </div>
  );
}

/* Settings for this computer, plus the current workspace's watch folders. */
// Turns a key press into a shortcut like "Ctrl+Alt+Q". Letters, digits, F-keys, Space and common symbols are allowed.
const KEY_NAMES = { Backquote: '`', Minus: '-', Equal: '=', BracketLeft: '[', BracketRight: ']', Backslash: '\\', Semicolon: ';', Quote: "'", Comma: ',', Period: '.', Slash: '/' };
export function shortcutFromEvent(e) {
  const c = e.code || '';
  let key = null;
  if (/^Key[A-Z]$/.test(c)) key = c.slice(3);
  else if (/^Digit\d$/.test(c)) key = c.slice(5);
  else if (/^F([1-9]|1\d|2[0-4])$/.test(c)) key = c;
  else if (c === 'Space') key = 'Space';
  else if (KEY_NAMES[c]) key = c;
  if (!key) return null;
  const mods = IS_MAC
    ? [e.metaKey && 'Ctrl', e.ctrlKey && 'Control', e.altKey && 'Alt', e.shiftKey && 'Shift'].filter(Boolean)
    : [e.ctrlKey && 'Ctrl', e.altKey && 'Alt', e.shiftKey && 'Shift', e.metaKey && 'Win'].filter(Boolean);
  return { combo: [...mods, key].join('+'), ok: /^F\d+$/.test(key) || e.ctrlKey || e.altKey || (IS_MAC && e.metaKey) };
}
const MAC_KEYS = { Ctrl: '⌘', Control: '⌃', Alt: '⌥', Shift: '⇧' };
export const showShortcut = k => (k || '').split('+').map(p => (IS_MAC && MAC_KEYS[p]) || KEY_NAMES[p] || p).join(' + ');
