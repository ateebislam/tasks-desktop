/* Document files: which file types are allowed (KINDS), importing and saving copies, reading text
   out of PDFs and Word files for search, the previews, and the Add documents dialog. */
import { useState, useEffect, useRef } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { open as openDialog } from '@tauri-apps/plugin-dialog';
import { cloudEnsureDoc, cloudDeleteDoc } from '../../cloud.js';
import { cn, IS_MAC, norm } from '../../lib/base.js';
import { I } from '../../components/icons.jsx';
import { Button, Field, Select, Checkbox, Dialog, toast } from '../../components/ui.jsx';
import { saveDialog, logWarn } from '../../lib/store.js';

/* =========================================================
   App
   ========================================================= */
/* =========================================================
   Documents
   ========================================================= */
export const MAX_FILE = 200 * 1024 * 1024;
export const ALLOWED = ['pdf', 'docx', 'html', 'htm', 'xlsx', 'csv', 'pptx', 'txt', 'md', 'png', 'jpg', 'jpeg', 'gif', 'webp', 'zip', 'json'];
const RAW_TYPES = { pdf: 'application/pdf', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp' };
const MIME = { docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', html: 'text/html', htm: 'text/html', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', csv: 'text/csv', pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation', txt: 'text/plain', md: 'text/markdown', zip: 'application/zip', json: 'application/json' };
const KINDS = {
  pdf: { label: 'PDF', short: 'PDF', cls: 'border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-400' },
  word: { label: 'Word document', short: 'DOC', cls: 'border-blue-200 dark:border-blue-900 bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300' },
  html: { label: 'HTML page', short: 'HTML', cls: 'border-orange-200 dark:border-orange-900 bg-orange-50 dark:bg-orange-950/40 text-orange-700 dark:text-orange-300' },
  image: { label: 'Image', short: 'IMG', cls: 'border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300' },
  sheet: { label: 'Spreadsheet', short: 'XLS', cls: 'border-green-200 dark:border-green-900 bg-green-50 dark:bg-green-950/40 text-green-700 dark:text-green-300' },
  slides: { label: 'Presentation', short: 'PPT', cls: 'border-amber-200 dark:border-amber-900 bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300' },
  text: { label: 'Text file', short: 'TXT', cls: 'border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800/60 text-zinc-600 dark:text-zinc-300' },
  other: { label: 'File', short: 'FILE', cls: 'border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800/60 text-zinc-600 dark:text-zinc-300' },
};
export const extOf = name => ((name || '').match(/\.([^.]+)$/) || [, ''])[1].toLowerCase();
const kindOf = name => {
  const e = extOf(name);
  if (e === 'pdf') return 'pdf';
  if (e === 'docx') return 'word';
  if (e === 'html' || e === 'htm') return 'html';
  if (['png', 'jpg', 'jpeg', 'gif', 'webp'].includes(e)) return 'image';
  if (e === 'xlsx' || e === 'csv') return 'sheet';
  if (e === 'pptx') return 'slides';
  if (['txt', 'md', 'json'].includes(e)) return 'text';
  return 'other';
};
export const fmtSize = b => b < 1048576 ? `${Math.max(1, Math.round(b / 1024))} KB` : `${(b / 1048576).toFixed(1)} MB`;

let mammothP = null;
const loadMammoth = () => mammothP || (mammothP = import('mammoth/mammoth.browser.js').then(m => m.default || m).catch(e => { mammothP = null; throw e; }));
// Documents are copied into the app's own folder on this computer,
// so moving or deleting the original file later doesn't break anything.
export async function importDoc(info) {
  const r = await invoke('import_document', { path: info.path });
  const e = extOf(info.name);
  return { id: r.id, file: r.file, name: info.name, size: r.size, kind: kindOf(info.name), mime: RAW_TYPES[e] || MIME[e] || 'application/octet-stream', addedAt: Date.now() };
}
// A document added on another PC may still be on its way here: fetch it from the cloud first.
async function readDoc(file) {
  try { return await invoke('read_document', { file }); }
  catch (e) { if (await cloudEnsureDoc(file)) return await invoke('read_document', { file }); throw e; }
}
// Is the file on this PC (fetching it from the cloud if not)? Asks Rust whether it exists (0.20.3)
// instead of reading the whole file just to find out.
const haveDoc = async file => {
  try {
    const missing = await invoke('missing_documents', { files: [file] });
    if (!missing.includes(file)) return true;
    return await cloudEnsureDoc(file);
  } catch (e) { logWarn('Could not check document ' + file, e); return false; }
};
async function fileBlob(f) {
  const buf = await readDoc(f.file);
  return new Blob([buf], { type: f.mime });
}
export async function downloadFile(f) {
  try {
    const ext = extOf(f.name);
    const dest = await saveDialog({ defaultPath: f.name.replace(/\.htm$/i, '.html'), filters: ext ? [{ name: (KINDS[f.kind] || KINDS.other).label, extensions: [ext === 'htm' ? 'html' : ext] }] : [] });
    if (!dest) return;
    await haveDoc(f.file);
    await invoke('export_document', { file: f.file, dest });
    toast('Copy saved', dest);
  } catch (e) { toast.error(`Couldn’t save “${f.name}”`, String(e)); }
}
async function openExternal(f) {
  try { await haveDoc(f.file); await invoke('open_document', { file: f.file }); }
  catch (e) { toast.error(`Couldn’t open “${f.name}”`, 'There may be no app on this computer for this file type.'); }
}
export async function deleteDoc(f) { try { await invoke('delete_document', { file: f.file }); } catch (e) { logWarn('Could not delete document ' + f.file, e); } cloudDeleteDoc(f.file); }
export const fileInfos = paths => invoke('file_info', { paths });
export async function pickFiles() {
  const sel = await openDialog({ multiple: true, filters: [{ name: 'Documents', extensions: ALLOWED }] });
  if (!sel) return [];
  return await fileInfos(Array.isArray(sel) ? sel : [sel]);
}

export const FileBadge = ({ kind, className }) => {
  const k = KINDS[kind] || KINDS.other;
  const sized = /(^|\s)h-/.test(className || '');
  return <span className={cn('flex shrink-0 items-center justify-center border font-bold tracking-wide', sized ? '' : 'h-9 w-8 rounded-md text-[9px]', k.cls, className)} aria-hidden="true">{k.short}</span>;
};

function DropZone({ onFiles, compact, busy }) {
  const pick = async () => { const fs = await pickFiles(); if (fs.length) onFiles(fs); };
  return (
    <button type="button" onClick={pick} disabled={busy}
      className={cn('flex w-full flex-col items-center justify-center gap-1.5 rounded-lg border border-dashed bg-muted/30 text-center transition-colors hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:opacity-60', compact ? 'px-4 py-5' : 'px-6 py-10')}>
      <I.upload className="text-muted-foreground" />
      <div className="text-sm">
        {busy ? <span className="text-muted-foreground">Adding…</span>
          : <><span className="font-medium underline underline-offset-4">Choose files</span><span className="text-muted-foreground"> or drag them onto this window</span></>}
      </div>
      <div className="text-xs text-muted-foreground">PDF, Word, HTML, Excel and more</div>
    </button>
  );
}

const wrapDoc = body => `<!doctype html><html><head><meta charset="utf-8"><style>body{font:15px/1.65 system-ui,-apple-system,"Segoe UI",sans-serif;color:#18181b;max-width:760px;margin:32px auto;padding:0 24px}img{max-width:100%;height:auto}table{border-collapse:collapse;margin:12px 0}td,th{border:1px solid #e4e4e7;padding:6px 10px;vertical-align:top}h1,h2,h3{line-height:1.25}</style></head><body>${body}</body></html>`;

/* Text inside documents, for search. Pulled from the file on this computer (PDF, Word, HTML, text)
   and cached in this window's IndexedDB by file, so each file is read once. Pages of a PDF are split by \f. */
const DOC_TEXT_MAX = 600000;
const TEXT_KINDS = ['pdf', 'word', 'html', 'text'];
let pdfjsP = null;
const loadPdfjs = () => pdfjsP || (pdfjsP = Promise.all([import('pdfjs-dist'), import('pdfjs-dist/build/pdf.worker.min.mjs?url')])
  .then(([m, w]) => { m.GlobalWorkerOptions.workerSrc = w.default; return m; }).catch(e => { pdfjsP = null; throw e; }));
let idbP = null;
const textDb = () => idbP || (idbP = new Promise((res, rej) => { const r = indexedDB.open('tasks-doc-text', 1); r.onupgradeneeded = () => r.result.createObjectStore('t'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }));
const idbGet = async k => { try { const db = await textDb(); return await new Promise(r => { const q = db.transaction('t').objectStore('t').get(k); q.onsuccess = () => r(q.result); q.onerror = () => r(undefined); }); } catch (e) { return undefined; } };
const idbPut = async (k, v) => { try { const db = await textDb(); db.transaction('t', 'readwrite').objectStore('t').put(v, k); } catch (e) { logWarn('Could not store document text', e); } };
async function extractText(f) {
  const blob = await fileBlob(f);
  if (f.kind === 'pdf') {
    const pdfjs = await loadPdfjs();
    const pdf = await pdfjs.getDocument({ data: new Uint8Array(await blob.arrayBuffer()), isEvalSupported: false }).promise;
    const pages = [];
    for (let i = 1; i <= pdf.numPages; i++) {
      const c = await (await pdf.getPage(i)).getTextContent();
      pages.push(c.items.map(it => it.str + (it.hasEOL ? '\n' : '')).join(''));
      if (pages.join('').length > DOC_TEXT_MAX) break;
    }
    pdf.destroy();
    return pages.join('\f');
  }
  if (f.kind === 'word') { const m = await loadMammoth(); return (await m.extractRawText({ arrayBuffer: await blob.arrayBuffer() })).value; }
  const t = await blob.text();
  if (f.kind === 'html') { const d = new DOMParser().parseFromString(t, 'text/html'); d.querySelectorAll('script,style').forEach(e => e.remove()); d.querySelectorAll('p,div,li,h1,h2,h3,h4,h5,h6,tr,td,th,br,section,article,blockquote,pre').forEach(e => e.append('\n')); return d.body ? d.body.textContent.replace(/\n\s*\n+/g, '\n') : ''; }
  return t;
}
const textMem = new Map();
async function docText(f) {
  if (!f || !TEXT_KINDS.includes(f.kind)) return '';
  if (textMem.has(f.file)) return textMem.get(f.file);
  let t = await idbGet(f.file);
  if (typeof t !== 'string') { try { t = (await extractText(f)).slice(0, DOC_TEXT_MAX); } catch (e) { t = ''; } idbPut(f.file, t); }
  textMem.set(f.file, t);
  return t;
}
// Reads the text of every document in the background, one at a time; returns { [file]: text }.
export function useDocTexts(docs) {
  const [texts, setTexts] = useState(() => Object.fromEntries(docs.filter(d => textMem.has(d.file)).map(d => [d.file, textMem.get(d.file)])));
  const key = docs.map(d => d.file).join('|');
  useEffect(() => {
    let dead = false;
    (async () => {
      for (const d of docs) {
        if (dead) return;
        if (!TEXT_KINDS.includes(d.kind) || texts[d.file] != null) continue;
        const t = await docText(d);
        if (!dead) setTexts(x => ({ ...x, [d.file]: t }));
      }
    })();
    return () => { dead = true; };
  }, [key]);
  return texts;
}
export const countHits = (text, q) => { if (!text || !q) return 0; const t = text.toLowerCase(), n = q.toLowerCase(); let c = 0, i = t.indexOf(n); while (i >= 0 && c < 999) { c++; i = t.indexOf(n, i + n.length); } return c; };
const pageOfHits = (text, q) => { const pages = text.split('\f'), out = [], n = q.toLowerCase(); pages.forEach((p, pi) => { const c = countHits(p, n); for (let k = 0; k < c; k++) out.push(pi + 1); }); return out; };
// Highlights q inside an iframe's document (same origin, no scripts) and returns the marks in order.
function markFrame(doc, q) {
  if (!doc || !doc.body) return [];
  doc.querySelectorAll('mark[data-find]').forEach(m => { const t = doc.createTextNode(m.textContent); m.replaceWith(t); t.parentNode && t.parentNode.normalize(); });
  if (!q) return [];
  if (!doc.getElementById('find-style')) { const st = doc.createElement('style'); st.id = 'find-style'; st.textContent = 'mark[data-find]{background:#fde047;color:inherit;border-radius:2px}mark[data-find].cur{background:#f97316;color:#fff}'; doc.head.appendChild(st); }
  const n = q.toLowerCase(), marks = [];
  const walk = doc.createTreeWalker(doc.body, 4, { acceptNode: x => x.parentNode && /^(SCRIPT|STYLE)$/.test(x.parentNode.nodeName) ? 2 : 1 });
  const nodes = []; while (walk.nextNode()) nodes.push(walk.currentNode);
  nodes.forEach(node => {
    let t = node.nodeValue, i = t.toLowerCase().indexOf(n);
    while (i >= 0) {
      const hit = node.splitText(i); const after = hit.splitText(q.length);
      const m = doc.createElement('mark'); m.setAttribute('data-find', ''); hit.replaceWith(m); m.appendChild(hit); marks.push(m);
      node = after; t = node.nodeValue; i = t.toLowerCase().indexOf(n);
    }
  });
  return marks;
}
export const HL = ({ text, q }) => { if (!q) return text; const out = []; const n = q.toLowerCase(), l = text.toLowerCase(); let i = 0, j = l.indexOf(n), k = 0; while (j >= 0) { out.push(text.slice(i, j), <mark key={k++} data-find="" className="rounded-sm bg-yellow-300 text-zinc-900">{text.slice(j, j + q.length)}</mark>); i = j + q.length; j = l.indexOf(n, i); } out.push(text.slice(i)); return out; };

function useDocPreview(file) {
  const [st, setSt] = useState(null);
  useEffect(() => {
    if (!file) { setSt(null); return; }
    let dead = false, url = null;
    setSt({ loading: true });
    (async () => {
      try {
        if (file.kind === 'pdf' || file.kind === 'image') {
          const blob = await fileBlob(file);
          url = URL.createObjectURL(blob);
          if (!dead) setSt(file.kind === 'pdf' ? { pdf: url, blob } : { img: url });
          return;
        }
        if (file.kind === 'html') { const t = await (await fileBlob(file)).text(); if (!dead) setSt({ html: t }); return; }
        if (file.kind === 'text' || extOf(file.name) === 'csv') { const t = await (await fileBlob(file)).text(); if (!dead) setSt({ text: t }); return; }
        if (file.kind === 'word') {
          const [m, b] = await Promise.all([loadMammoth(), fileBlob(file)]);
          const r = await m.convertToHtml({ arrayBuffer: await b.arrayBuffer() });
          if (!dead) setSt({ html: wrapDoc(r.value) });
          return;
        }
        if (!dead) setSt({ none: true });
      } catch (e) { if (!dead) setSt({ error: true }); }
    })();
    return () => { dead = true; if (url) URL.revokeObjectURL(url); };
  }, [file && file.id, file && file.file]); // the id stays the same when a newer version is added (0.22.0)
  return st;
}
// Reads the text selected inside `root` (0.22.1): what it says, which PDF page it is on, and where it sits on screen.
const readSelection = (root, sel, dx = 0, dy = 0) => {
  if (!sel || sel.isCollapsed || !sel.rangeCount) return null;
  const text = sel.toString().replace(/\s+/g, ' ').trim();
  const node = sel.anchorNode && (sel.anchorNode.nodeType === 1 ? sel.anchorNode : sel.anchorNode.parentElement);
  if (!text || !node || (root && !root.contains(node))) return null;
  const r = sel.getRangeAt(0).getBoundingClientRect();
  const pg = node.closest && node.closest('[data-page]');
  return { text: text.slice(0, 600), page: pg ? Number(pg.getAttribute('data-page')) : undefined, x: dx + r.left + r.width / 2, y: dy + r.top };
};
// PDFs you can select text in (0.22.1): pages are drawn with pdf.js with a text layer on top, so a
// highlighted passage can become a comment or a task. Pages are drawn as they scroll into view.
function PdfPage({ pdf, lib, n, size, width, root }) {
  const box = useRef(null), canvas = useRef(null), layer = useRef(null);
  const [near, setNear] = useState(n <= 2);
  useEffect(() => {
    const el = box.current;
    if (!el || typeof IntersectionObserver === 'undefined') { setNear(true); return; }
    const io = new IntersectionObserver(es => setNear(es.some(e => e.isIntersecting)), { root: root.current, rootMargin: '800px 0px' });
    io.observe(el); return () => io.disconnect();
  }, []);
  const scale = width / size.w;
  useEffect(() => {
    if (!near || !width) return;
    let dead = false, task = null, tl = null;
    (async () => {
      try {
        const page = await pdf.getPage(n); if (dead || !canvas.current) return;
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const vp = page.getViewport({ scale: scale * dpr });
        const c = canvas.current; c.width = Math.floor(vp.width); c.height = Math.floor(vp.height);
        task = page.render({ canvasContext: c.getContext('2d'), viewport: vp });
        await task.promise; if (dead || !layer.current) return;
        layer.current.replaceChildren();
        tl = new lib.TextLayer({ textContentSource: page.streamTextContent(), container: layer.current, viewport: page.getViewport({ scale }) });
        await tl.render();
        if (dead || !layer.current) return;
        // Keeps a drag that passes over blank paper from jumping to the rest of the page (the pdf.js trick).
        const end = document.createElement('div'); end.className = 'endOfContent'; layer.current.append(end);
      } catch (e) { /* cancelled, or a page that can't be drawn */ }
    })();
    return () => { dead = true; try { task && task.cancel(); tl && tl.cancel(); } catch (e) {} };
  }, [near, width]);
  return (
    <div ref={box} data-page={n} className="relative mx-auto mb-3 bg-white shadow-sm" style={{ width, height: Math.round(size.h * scale), '--scale-factor': scale }}>
      {near && <><canvas key={width} ref={canvas} className="block h-full w-full" /><div ref={layer} className="textLayer" onMouseDown={e => { const l = e.currentTarget; l.classList.add('selecting'); window.addEventListener('mouseup', () => l.classList.remove('selecting'), { once: true }); }} /></>}
    </div>
  );
}
function PdfView({ url, blob, title, goPage, onSelect }) {
  const root = useRef(null);
  const [doc, setDoc] = useState(null), [bad, setBad] = useState(false);
  const [boxW, setBoxW] = useState(0), [zoom, setZoom] = useState(1), [cur, setCur] = useState(1);
  useEffect(() => {
    let dead = false, pdf = null; setDoc(null); setBad(false); setCur(1);
    (async () => {
      try {
        const lib = await loadPdfjs();
        pdf = await lib.getDocument({ data: new Uint8Array(await blob.arrayBuffer()), isEvalSupported: false }).promise; // read from the blob: the app's security policy blocks fetch() of a blob: address (0.22.2)
        const sizes = [];
        for (let i = 1; i <= pdf.numPages; i++) {
          if (i <= 40) { const v = (await pdf.getPage(i)).getViewport({ scale: 1 }); sizes.push({ w: v.width, h: v.height }); }
          else sizes.push(sizes[sizes.length - 1]);
        }
        if (dead) { pdf.destroy(); return; }
        setDoc({ pdf, lib, sizes });
      } catch (e) { logWarn('Could not draw the PDF in the app', e); if (!dead) setBad(true); }
    })();
    return () => { dead = true; try { pdf && pdf.destroy(); } catch (e) {} };
  }, [url]);
  // The pages follow the width of the panel, a moment after it stops changing.
  useEffect(() => {
    const el = root.current; if (!el) return;
    let t = null;
    const fit = () => { clearTimeout(t); t = setTimeout(() => setBoxW(el.clientWidth), boxW ? 140 : 0); };
    fit();
    if (typeof ResizeObserver === 'undefined') return () => clearTimeout(t);
    const ro = new ResizeObserver(fit); ro.observe(el);
    return () => { clearTimeout(t); ro.disconnect(); };
  }, [!!doc, bad]);
  useEffect(() => {
    if (!doc || !goPage || !root.current) return;
    const el = root.current.querySelector(`[data-page="${goPage.n}"]`);
    if (el) root.current.scrollTop = el.offsetTop - 8;
  }, [goPage && goPage.tick, goPage && goPage.n, !!doc, boxW]);
  if (bad) return <iframe title={title} src={url} className="h-full w-full bg-white" />;
  if (!doc) return <div className="flex h-full items-center justify-center p-6 text-center text-sm text-muted-foreground">Loading preview…</div>;
  const width = Math.round(Math.max(220, Math.min(boxW - 32, 960)) * zoom);
  const onScroll = () => {
    const el = root.current, mid = el.scrollTop + el.clientHeight / 3;
    let p = 1; el.querySelectorAll('[data-page]').forEach(x => { if (x.offsetTop <= mid) p = Number(x.getAttribute('data-page')); });
    if (p !== cur) setCur(p);
  };
  const report = () => setTimeout(() => onSelect && onSelect(readSelection(root.current, window.getSelection())), 0);
  const zb = 'flex size-7 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-40';
  return (
    <div className="relative h-full w-full">
      <div ref={root} onScroll={onScroll} onMouseUp={report} onKeyUp={report} className="h-full overflow-auto px-4 pt-4">
        {boxW > 0 && doc.sizes.map((sz, i) => <PdfPage key={i} pdf={doc.pdf} lib={doc.lib} n={i + 1} size={sz} width={width} root={root} />)}
      </div>
      <div className="absolute bottom-3 left-1/2 flex -translate-x-1/2 items-center gap-1 rounded-lg border bg-popover px-1.5 py-1 text-xs text-popover-foreground ui-float">
        <span className="tnum whitespace-nowrap px-1.5 font-mono text-muted-foreground">{cur} / {doc.pdf.numPages}</span>
        <span className="h-4 w-px bg-border" />
        <button type="button" aria-label="Zoom out" title="Zoom out" disabled={zoom <= 0.5} onClick={() => setZoom(z => Math.max(0.5, +(z - 0.25).toFixed(2)))} className={zb}><span className="text-base leading-none">−</span></button>
        <button type="button" title="Fit the width" onClick={() => setZoom(1)} className="tnum h-7 rounded-md px-1.5 font-mono text-muted-foreground hover:bg-muted hover:text-foreground">{Math.round(zoom * 100)}%</button>
        <button type="button" aria-label="Zoom in" title="Zoom in" disabled={zoom >= 3} onClick={() => setZoom(z => Math.min(3, +(z + 0.25).toFixed(2)))} className={zb}><I.plus className="size-3.5" /></button>
      </div>
    </div>
  );
}
export function DocPreview({ file, className, find, findIdx = 0, onFindCount, onSelect, goPage }) {
  const st = useDocPreview(file);
  const frame = useRef(null), marks = useRef([]), pdfHits = useRef([]);
  const [frameReady, setFrameReady] = useState(0);
  const fq = (find || '').trim();
  // Highlight matches in HTML and Word previews; PDFs jump to the page of the match.
  useEffect(() => {
    if (!st) return;
    if (st.html) { marks.current = markFrame(frame.current && frame.current.contentDocument, fq.length > 1 ? fq : ''); onFindCount && onFindCount(marks.current.length, null); }
    else if (st.pdf) { if (fq.length < 2) { pdfHits.current = []; onFindCount && onFindCount(0, null); return; } let dead = false; docText(file).then(t => { if (dead) return; pdfHits.current = pageOfHits(t, fq); onFindCount && onFindCount(pdfHits.current.length, pdfHits.current); }); return () => { dead = true; }; }
    else if (st.text != null) { const c = fq.length > 1 ? countHits(st.text, fq) : 0; onFindCount && onFindCount(c, null); }
  }, [st, fq, frameReady]);
  useEffect(() => {
    if (st && st.html) { marks.current.forEach((m, i) => m.classList.toggle('cur', i === findIdx)); const m = marks.current[findIdx]; if (m) { const w = m.ownerDocument.defaultView; w.scrollBy(0, m.getBoundingClientRect().top - w.innerHeight / 2); } }
    if (st && st.text != null && frame.current) { const ms = frame.current.querySelectorAll('mark[data-find]'); ms.forEach((m, i) => { m.classList.toggle('!bg-orange-500', i === findIdx); m.classList.toggle('!text-white', i === findIdx); }); const m = ms[findIdx]; if (m) { const pre = frame.current; pre.scrollTop += m.getBoundingClientRect().top - pre.getBoundingClientRect().top - pre.clientHeight / 2; } }
  }, [findIdx, st, fq, frameReady]);
  const pdfPage = st && st.pdf && fq.length > 1 && pdfHits.current[findIdx];
  // Selected text in Word and HTML previews (0.22.1). The frame is sandboxed and runs no handlers, so it is looked at twice a second.
  const selCb = useRef(onSelect); selCb.current = onSelect;
  useEffect(() => {
    if (!onSelect || !st || !st.html) return;
    let last = '', sent = '';
    const i = setInterval(() => {
      const f = frame.current, d = f && f.contentDocument; if (!d) return;
      const fr = f.getBoundingClientRect(), s = readSelection(null, d.getSelection(), fr.left, fr.top), t = s ? s.text : '';
      if (t === last && t !== sent) { sent = t; selCb.current && selCb.current(s); } // unchanged for a moment: the drag is over
      last = t;
    }, 350);
    return () => clearInterval(i);
  }, [st, !!onSelect]);
  const msg = t => <div className="flex h-full items-center justify-center p-6 text-center text-sm text-muted-foreground">{t}</div>;
  return (
    <div className={cn('overflow-hidden rounded-md border bg-muted/30 ui-inset', className)}>
      {!file ? msg('Select a document to preview it.')
        : !st || st.loading ? msg('Loading preview…')
        : st.error ? msg('Couldn’t show a preview of this file. Save a copy to open it in its own app.')
        : st.none ? msg('There’s no preview for this file type. Save a copy to open it in its own app.')
        : st.pdf && onSelect ? <PdfView url={st.pdf} blob={st.blob} title={file.name} onSelect={onSelect} goPage={pdfPage ? { n: pdfPage, tick: fq + ':' + findIdx } : goPage} />
        : st.pdf ? <iframe key={pdfPage || 0} title={file.name} src={pdfPage ? `${st.pdf}#page=${pdfPage}` : st.pdf} className="h-full w-full bg-white" />
        : st.img ? <img src={st.img} alt={file.name} className="h-full w-full object-contain" />
        : st.html ? <iframe ref={frame} title={file.name} sandbox="allow-same-origin" srcDoc={st.html} onLoad={() => setFrameReady(n => n + 1)} className="h-full w-full bg-white" />
        : st.text != null ? <pre ref={frame} onMouseUp={onSelect ? () => setTimeout(() => onSelect(readSelection(frame.current, window.getSelection())), 0) : undefined} className="h-full overflow-auto whitespace-pre-wrap p-4 font-mono text-xs"><HL text={st.text} q={fq.length > 1 ? fq : ''} /></pre>
        : null}
    </div>
  );
}
export function PreviewDialog({ file, onClose, onDownload }) {
  if (!file) return null;
  return (
    <Dialog open={!!file} onClose={onClose} className="max-w-4xl" title={file.name}
      description={`${(KINDS[file.kind] || KINDS.other).label}, ${fmtSize(file.size)}`}
      footer={<>
        <Button variant="outline" onClick={() => onDownload(file)}><I.download />Save a copy</Button>
        <Button onClick={() => openExternal(file)}>Open in its app</Button>
      </>}>
      <DocPreview file={file} className="h-[60vh]" />
    </Dialog>
  );
}

export function AddDocsDialog({ open, files, setFiles, tasks, busy, onClose, onSubmit, library = [] }) {
  const [target, setTarget] = useState('__none');
  const [asVersion, setAsVersion] = useState({});
  const openTasks = tasks.filter(t => t.status !== 'done').sort((a, b) => b.createdAt - a.createdAt);
  const doneTasks = tasks.filter(t => t.status === 'done').sort((a, b) => b.createdAt - a.createdAt);
  const n = files.length;
  return (
    <Dialog open={open} onClose={onClose} title="Add documents"
      description={`Add files to Documents, and link them to a task if you like. You can drag files straight from WhatsApp or ${IS_MAC ? 'Finder' : 'File Explorer'} onto this window.`}
      footer={<>
        <Button variant="outline" onClick={onClose}>Cancel</Button>
        <Button disabled={!n || busy} onClick={() => onSubmit(files, { target, project: '', versions: Object.fromEntries(files.map((f, i) => { const m = findVersionTarget(f.name, library); return [i, m && asVersion[i] !== false ? m.id : null]; })) })}>{busy ? 'Uploading…' : n ? `Add ${n} ${n === 1 ? 'file' : 'files'}` : 'Add files'}</Button>
      </>}>
      <div className="grid gap-4">
        <DropZone compact onFiles={fs => setFiles(p => [...p, ...fs])} />
        {n > 0 && (
          <div className="grid gap-1.5">
            {files.map((f, i) => (
              <div key={i} className="flex flex-wrap items-center gap-3 rounded-md border px-3 py-1.5 ui-inset">
                <FileBadge kind={kindOf(f.name)} className="h-8 w-7" />
                <span className="min-w-0 flex-1 truncate text-sm">{f.name}</span>
                {(() => { const m = findVersionTarget(f.name, library); return m ? (
                  <label className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
                    <Checkbox checked={asVersion[i] !== false} onChange={v => setAsVersion(x => ({ ...x, [i]: v }))} label={`New version of ${m.name}`} />New version of “{m.name}”
                  </label>) : null; })()}
                <span className="text-xs text-muted-foreground tnum">{fmtSize(f.size)}</span>
                <Button variant="ghost" size="icon-sm" className="h-7 w-7" aria-label={`Remove ${f.name}`} onClick={() => setFiles(p => p.filter((_, j) => j !== i))}><I.x /></Button>
              </div>
            ))}
          </div>
        )}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Attach to" htmlFor="ad-target">
            <Select id="ad-target" value={target} onChange={setTarget} options={[
              { value: '__none', label: 'No task, just add to Documents', icon: <I.file className="size-3.5 text-muted-foreground" /> },
              ...openTasks.map(t => ({ value: t.id, label: t.title || 'Untitled', group: 'Open tasks' })),
              ...doneTasks.map(t => ({ value: t.id, label: t.title || 'Untitled', group: 'Complete' })),
            ]} />
          </Field>
        </div>
      </div>
    </Dialog>
  );
}

// "Spec v3.pdf", "Spec (1).pdf" and "Spec final.pdf" all count as versions of "Spec.pdf".
export const docBase = name => { const ext = extOf(name); return ext + ':' + norm((name || '').replace(/\.[^.]+$/, '').replace(/([\s_-]*(v\d+|version\s*\d+|\(\d+\)|final|copy))+$/i, '')); };
export const findVersionTarget = (name, docs, skipId) => docs.find(d => d.id !== skipId && !d.inbox && docBase(d.name) === docBase(name));
export const versionCount = d => (d.versions || []).length + 1;
