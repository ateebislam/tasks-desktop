/* Tiny helpers used everywhere.
   cn joins class names, kb shows Ctrl as ⌘ on a Mac, MY is "your PC" or "your Mac",
   norm lower-cases and trims a name so two spellings of it compare equal. */

export const cn = (...a) => a.filter(Boolean).join(' ');
// On a Mac (0.21.1): shortcuts use Cmd where Windows uses Ctrl, so the hints say ⌘ there.
export const IS_MAC = typeof navigator !== 'undefined' && /Mac/i.test(navigator.platform || navigator.userAgent || '');
export const kb = s => (IS_MAC ? String(s).replace(/Ctrl/g, '⌘') : s);
// The app talks about your own machine casually (0.21.1): "saved on your Mac" or "saved on your PC".
export const MY = IS_MAC ? 'your Mac' : 'your PC', MY_C = IS_MAC ? 'Your Mac' : 'Your PC';
export const norm = s => (s || '').trim().toLowerCase();
