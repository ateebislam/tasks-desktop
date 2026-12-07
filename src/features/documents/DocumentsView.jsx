/* The Documents page: the library table grouped by status, the reader, versions, tags, comments,
   merging duplicates and linking documents to tasks. DOC_STATUSES lists the document statuses. */
import { useState, useEffect, useRef, useLayoutEffect, useMemo } from 'react';
import { cn, IS_MAC, kb, MY, norm } from '../../lib/base.js';
import { I } from '../../components/icons.jsx';
import { Button, Input, Empty, DropdownMenu, Popover, Checkbox, Dialog } from '../../components/ui.jsx';
import { fmtDay } from '../../lib/dates.js';
import { S, statusDef } from '../../lib/model.jsx';
import { danger } from '../../lib/store.js';
import { fmtSize, FileBadge, useDocTexts, countHits, HL, DocPreview, docBase, findVersionTarget, versionCount } from './files.jsx';
import { DefPill, relTime } from '../../components/task-bits.jsx';
import { PageSearch } from '../../components/page.jsx';

// Every document has a status. Documents saved before 0.15 read as Draft.
const DOC_STATUSES = [
  { id: 'draft', label: 'Draft', dot: 'bg-zinc-400', key: '1' },
  { id: 'review', label: 'In review', dot: 'bg-amber-500', key: '2' },
  { id: 'approved', label: 'Approved', dot: 'bg-emerald-500', key: '3' },
  { id: 'outdated', label: 'Outdated', dot: 'bg-transparent ring-[1.5px] ring-inset ring-zinc-500', key: '4' },
];
export const DSt = Object.fromEntries(DOC_STATUSES.map(s => [s.id, s]));
export const docStatus = d => (d && DSt[d.status] ? d.status : 'draft');

// Merge documents into versions: pick files, drag them into order (oldest at the top, the last row is the latest),
// then they become one document with a version history.
export function MergeDocsDialog({ doc, docs, onClose, onMerge }) {
  const [q, setQ] = useState('');
  const [order, setOrder] = useState([]);
  const [drag, setDrag] = useState(null); // { id, over }
  const listRef = useRef(null);
  useEffect(() => { setQ(''); setOrder(doc ? [doc.id] : []); setDrag(null); }, [doc && doc.id]);
  if (!doc) return null;
  const byId = Object.fromEntries(docs.map(d => [d.id, d]));
  const nq = norm(q);
  const base = docBase(doc.name).split(':')[1];
  const similar = d => { const b = docBase(d.name).split(':')[1]; return b === base || (base.length > 3 && (b.includes(base) || base.includes(b))); };
  const cands = docs.filter(d => d.id !== doc.id && (!nq || norm(d.name).includes(nq)))
    .sort((a, b) => (similar(b) - similar(a)) || b.addedAt - a.addedAt);
  const sugg = nq ? [] : cands.filter(similar);
  const others = nq ? cands : cands.filter(d => !similar(d));
  const picked = order.map(id => byId[id]).filter(Boolean);
  // A newly picked file goes in by date; files already placed keep the order you dragged them into.
  const toggle = d => setOrder(o => { if (o.includes(d.id)) return o.filter(x => x !== d.id); const k = o.findIndex(x => byId[x].addedAt > d.addedAt); const n = [...o]; n.splice(k < 0 ? n.length : k, 0, d.id); return n; });
  const sortByDate = () => setOrder(o => [...o].sort((a, b) => byId[a].addedAt - byId[b].addedAt));
  const shift = (id, dir) => setOrder(o => { const i = o.indexOf(id), j = i + dir; if (j < 0 || j >= o.length) return o; const n = [...o]; [n[i], n[j]] = [n[j], n[i]]; return n; });
  // Pointer drag (the window's own file drop handling turns off HTML drag and drop).
  const startDrag = (e, id) => {
    if (e.button !== 0) return;
    e.preventDefault();
    const rows = () => [...listRef.current.querySelectorAll('[data-ord]')];
    const overAt = y => { const rs = rows(); let k = rs.length; for (let i = 0; i < rs.length; i++) { const r = rs[i].getBoundingClientRect(); if (y < r.top + r.height / 2) { k = i; break; } } return k; };
    setDrag({ id, over: order.indexOf(id) });
    const mv = ev => setDrag({ id, over: overAt(ev.clientY) });
    const up = ev => {
      window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up); document.body.style.cursor = '';
      const k = overAt(ev.clientY);
      setOrder(o => { const n = o.filter(x => x !== id); const from = o.indexOf(id); n.splice(k > from ? k - 1 : k, 0, id); return n; });
      setDrag(null);
    };
    document.body.style.cursor = 'grabbing';
    window.addEventListener('pointermove', mv); window.addEventListener('pointerup', up);
  };
  const latest = picked[picked.length - 1];
  const candRow = d => (
    <label key={d.id} className="flex cursor-default items-center gap-2.5 rounded-md px-2 py-1.5 hover:bg-muted/50">
      <Checkbox checked={order.includes(d.id)} onChange={() => toggle(d)} label={d.name} />
      <FileBadge kind={d.kind} className="h-5 w-5 rounded text-[6px]" />
      <span className="min-w-0 flex-1 truncate text-[13px]">{d.name}</span>
      {(d.versions || []).length > 0 && <span className="shrink-0 rounded border px-1 text-[10px] text-muted-foreground ui-fill">v{versionCount(d)}</span>}
      <span className="shrink-0 text-[11px] text-muted-foreground">{fmtDay(d.addedAt)}</span>
    </label>
  );
  return (
    <Dialog open onClose={onClose} title="Merge documents into versions" className="max-w-3xl"
      description={`The files you pick become versions of “${doc.name}”. Its status stays, and their task links move over. The files stay in their folders.`}
      footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button disabled={picked.length < 2} onClick={() => onMerge(doc, order)}>{picked.length < 2 ? 'Pick at least one more file' : `Merge ${picked.length} files into versions`}</Button></>}>
      <div className="grid gap-4 md:grid-cols-2">
        <div className="flex min-h-0 flex-col gap-2">
          <PageSearch value={q} onChange={setQ} placeholder="Search documents" />
          <div className="max-h-80 min-h-[12rem] overflow-y-auto rounded-md border p-1 ui-inset">
            {sugg.length > 0 && <div className="px-2 pb-1 pt-1.5 text-[11px] font-medium text-muted-foreground">Similar names</div>}
            {sugg.map(candRow)}
            {sugg.length > 0 && others.length > 0 && <div className="px-2 pb-1 pt-3 text-[11px] font-medium text-muted-foreground">Other documents</div>}
            {others.map(candRow)}
            {cands.length === 0 && <div className="p-3 text-sm text-muted-foreground">No other documents match.</div>}
          </div>
        </div>
        <div className="flex min-h-0 flex-col gap-2">
          <div className="flex h-8 items-center justify-between">
            <span className="text-xs font-medium">Version order <span className="font-normal text-muted-foreground">· drag to rearrange</span></span>
            <button type="button" onClick={sortByDate} className="text-xs text-muted-foreground underline-offset-2 hover:text-foreground hover:underline">Sort by date</button>
          </div>
          <div ref={listRef} className="relative max-h-80 overflow-y-auto rounded-md border p-1 ui-inset">
            {picked.map((d, i) => (
              <div key={d.id}>
                {drag && drag.over === i && drag.id !== d.id && <div className="mx-1 h-0.5 rounded bg-primary" />}
                <div data-ord={d.id} tabIndex={0}
                  onKeyDown={e => { if (e.altKey && e.key === 'ArrowUp') { e.preventDefault(); shift(d.id, -1); setTimeout(() => e.target.focus(), 0); } if (e.altKey && e.key === 'ArrowDown') { e.preventDefault(); shift(d.id, 1); setTimeout(() => e.target.focus(), 0); } }}
                  className={cn('flex select-none items-center gap-2 rounded-md px-1.5 py-1.5 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring', drag && drag.id === d.id ? 'bg-muted opacity-60' : 'hover:bg-muted/50', i === picked.length - 1 && 'bg-primary/5')}>
                  <button type="button" aria-label={`Drag ${d.name}`} title="Drag to reorder (Alt+↑/↓)" onPointerDown={e => startDrag(e, d.id)} className="flex h-6 w-5 cursor-grab items-center justify-center text-muted-foreground hover:text-foreground"><I.grip className="size-3.5" /></button>
                  <span className="w-6 shrink-0 text-[11px] font-medium text-muted-foreground tnum">v{picked.slice(0, i).reduce((n, x) => n + versionCount(x), 0) + versionCount(d)}</span>
                  <FileBadge kind={d.kind} className="h-5 w-5 rounded text-[6px]" />
                  <span className="min-w-0 flex-1"><span className="block truncate text-[13px]">{d.name}</span><span className="block text-[11px] text-muted-foreground">{fmtDay(d.addedAt)}, {fmtSize(d.size)}{d.links.length ? `, ${d.links.length} ${d.links.length === 1 ? 'task' : 'tasks'}` : ''}</span></span>
                  {i === picked.length - 1 && <span className="shrink-0 rounded-full bg-primary px-1.5 text-[10px] font-medium text-primary-foreground">Latest</span>}
                  {d.id !== doc.id && <button type="button" aria-label={`Remove ${d.name}`} onClick={() => toggle(d)} className="flex size-6 items-center justify-center rounded text-muted-foreground hover:bg-muted hover:text-foreground"><I.x className="size-3" /></button>}
                </div>
              </div>
            ))}
            {drag && drag.over >= picked.length && <div className="mx-1 h-0.5 rounded bg-primary" />}
          </div>
          <p className="text-[11px] text-muted-foreground">The oldest is at the top. {latest ? `“${latest.name}” will show as the current version.` : ''}</p>
        </div>
      </div>
    </Dialog>
  );
}


// Documents (0.22.0): one calm library. A sidebar with Inbox, smart views and tags, a "Recently opened by you"
// row, and a simple list that shows every file by its real name. Opening a document keeps the sidebar and puts
// comments or linked tasks beside the page. Tags and comments live on the document record, so they sync with it.
const DOC_GROUP_ORDER = ['approved', 'review', 'draft', 'outdated'];
const readPref = (k, d) => { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch { return d; } };
const writePref = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} };
const DOC_VIEWS = [
  { id: 'review', label: 'In review', test: d => docStatus(d) === 'review' },
  { id: 'unlinked', label: 'Not linked to a task', test: d => !d.links.length },
  { id: 'week', label: 'Added this week', test: d => Date.now() - (d.addedAt || 0) < 7 * 864e5 },
  { id: 'outdated', label: 'Outdated', test: d => docStatus(d) === 'outdated' },
];
const docTags = d => (Array.isArray(d.tags) ? d.tags.filter(t => typeof t === 'string' && t) : []);
const docComments = d => (Array.isArray(d.comments) ? d.comments.filter(c => c && c.id && (c.text || c.quote)) : []);
// Icons in Documents are drawn a step dimmer than text (0.22.0).
export const dimIcon = 'text-muted-foreground/70';

// The status dot: point at it to see the status, click it to change it.
function DocStatusDot({ doc, onSetStatus, size = 'md' }) {
  const st = docStatus(doc);
  return (
    <DropdownMenu align="start" quiet
      trigger={p => <button {...p} type="button" title={DSt[st].label} aria-label={`Status: ${DSt[st].label}. Click to change`}
        className={cn('flex shrink-0 items-center justify-center rounded-full hover:bg-muted', size === 'sm' ? 'size-5' : 'size-6', p.open && 'bg-muted')}>
        <span className={cn('size-2 rounded-full', DSt[st].dot)} /></button>}
      items={DOC_STATUSES.map(s => ({ label: s.label, icon: <span className={cn('mx-0.5 size-2 rounded-full', s.dot)} />, shortcut: s.key + (s.id === st ? ' ✓' : ''), onSelect: () => onSetStatus(doc, s.id) }))} />
  );
}

// The version badge sits right after the name. Clicking it lists the versions and offers a newer one.
function DocVersionBadge({ doc, current, onPick, onUpload, always }) {
  const n = versionCount(doc);
  if (n < 2 && !always) return null;
  const list = [...(doc.versions || []).map((v, i) => ({ v, n: i + 1 })), { v: null, n }].reverse();
  return (
    <Popover align="start" className="w-60 p-1"
      trigger={p => <button {...p} type="button" onClick={e => { e.stopPropagation(); p.onClick(); }} title="Versions"
        className="inline-flex h-5 shrink-0 items-center rounded px-1.5 font-mono text-[10.5px] text-muted-foreground hover:text-foreground ui-fill">v{current || n}</button>}>
      {close => (
        <div role="menu" className="flex flex-col gap-px text-[13px]" onClick={e => e.stopPropagation()}>
          <div className="px-2 pb-1 pt-1.5 text-[11px] font-medium text-muted-foreground">Versions</div>
          {list.map(({ v, n: k }) => (
            <button key={k} type="button" role="menuitem" onClick={() => { close(); onPick && onPick(v); }}
              className={cn('flex h-8 items-center gap-2.5 rounded-md px-2 text-left hover:bg-accent', (current || n) === k && 'bg-accent')}>
              <span className="w-6 font-mono text-xs">v{k}</span>
              <span className="text-xs text-muted-foreground">{fmtDay((v || doc).addedAt)}{v ? '' : ' · current'}</span>
            </button>
          ))}
          <div className="-mx-1 my-1 h-px bg-muted" />
          <button type="button" role="menuitem" onClick={() => { close(); onUpload(doc); }} className="flex h-8 items-center gap-2.5 rounded-md px-2 text-left hover:bg-accent">
            <I.upload className={cn('size-3.5', dimIcon)} />Upload newer version…
          </button>
        </div>
      )}
    </Popover>
  );
}

// Add or remove tags on a document. Tags are shared with the team.
function DocTagPicker({ doc, allTags, onSetTags, trigger }) {
  const [q, setQ] = useState('');
  const mine = docTags(doc);
  const nq = q.trim();
  const shown = allTags.filter(t => !nq || norm(t).includes(norm(nq)));
  const toggle = t => onSetTags(doc, mine.includes(t) ? mine.filter(x => x !== t) : [...mine, t]);
  return (
    <Popover align="end" className="w-56 p-1" trigger={trigger}>
      <div onClick={e => e.stopPropagation()}>
        <input autoFocus value={q} onChange={e => setQ(e.target.value)} placeholder="Add a tag" aria-label="Add a tag"
          onKeyDown={e => { if (e.key === 'Enter' && nq) { e.preventDefault(); if (!mine.some(t => norm(t) === norm(nq))) onSetTags(doc, [...mine, nq]); setQ(''); } }}
          className="mb-1 h-8 w-full rounded-md px-2 text-[13px] focus-visible:outline-none ui-field" />
        <div className="max-h-56 overflow-y-auto">
          {shown.map(t => (
            <button key={t} type="button" onClick={() => toggle(t)} className="flex h-8 w-full items-center gap-2 rounded-md px-2 text-left text-[13px] hover:bg-accent">
              <I.check className={cn('size-3.5', mine.includes(t) ? 'text-foreground' : 'opacity-0')} /><span className="truncate" title={t}>{t}</span>
            </button>
          ))}
          {nq && !allTags.some(t => norm(t) === norm(nq)) && <div className="px-2 py-1.5 text-xs text-muted-foreground">Press Enter to add “{nq}”</div>}
          {!nq && !allTags.length && <div className="px-2 py-1.5 text-xs text-muted-foreground">Type a name and press Enter.</div>}
        </div>
      </div>
    </Popover>
  );
}

// Link a task (0.22.1): a list that opens right where you clicked, grouped by bucket, with each task's status on the right.
function DocTaskPicker({ doc, tasks, stages = [], noun = 'bucket', onLink, trigger, align = 'start' }) {
  const [q, setQ] = useState('');
  const linked = new Set(doc.links.map(l => l.task.id));
  const nq = norm(q);
  const groups = new Map();
  tasks.filter(t => !linked.has(t.id) && (!nq || norm(t.title).includes(nq) || norm(t.bucket).includes(nq)))
    .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))
    .forEach(t => { const k = t.bucket || ''; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(t); });
  const keys = [...groups.keys()].sort((a, b) => (a === '') - (b === '') || a.localeCompare(b));
  return (
    <Popover align={align} className="w-[360px] max-w-[calc(100vw-16px)] p-1" trigger={trigger}>
      {close => (
        <div onClick={e => e.stopPropagation()}>
          <input autoFocus value={q} onChange={e => setQ(e.target.value)} placeholder="Search tasks" aria-label="Search tasks"
            className="mb-1 h-8 w-full rounded-md px-2 text-[13px] focus-visible:outline-none ui-field" />
          <div className="max-h-72 overflow-y-auto">
            {keys.map(k => (
              <div key={k || '-'}>
                <div className="truncate px-2 pb-0.5 pt-2 text-[11px] font-medium text-muted-foreground" title={k || `No ${noun}`}>{k || `No ${noun}`}</div>
                {groups.get(k).map(t => (
                  <button key={t.id} type="button" onClick={() => { close(); onLink(doc, t.id); }} className="flex h-8 w-full items-center gap-2 rounded-md px-2 text-left text-[13px] hover:bg-accent">
                    <span className="min-w-0 flex-1 truncate" title={t.title || 'Untitled'}>{t.title || 'Untitled'}</span>
                    <DefPill def={statusDef(t, stages)} className="max-w-[45%] shrink-0" />
                  </button>
                ))}
              </div>
            ))}
            {!keys.length && <div className="px-2 py-2 text-xs text-muted-foreground">{nq ? 'No tasks match.' : 'No tasks to link.'}</div>}
          </div>
        </div>
      )}
    </Popover>
  );
}

export function DocumentsView({ onRefresh, hasWatch, docs, tasks, onAdd, onDownload, onRemove, onDelete, onOpenTask, onAddVersion, onUploadVersion, onMakeCurrent, onSetStatus, onSeen, onMerge, onSetTags, onComment, onDeleteComment, onCommentTask, onQuoteTask, onLinkTask, stages, bucketNoun, onDropVersion, dropRef, meName, dragOver, focusId, onFocused }) {
  const [q, setQ] = useState('');
  const texts = useDocTexts(docs);
  const [place, setPlace] = useState('all'); // all, inbox, pinned, v:<view>, t:<tag>
  const [layout, setLayoutRaw] = useState(() => readPref('taskit.docs.layout', 'list'));
  const setLayout = v => { setLayoutRaw(v); writePref('taskit.docs.layout', v); };
  const [shut, setShutRaw] = useState(() => readPref('taskit.docs.shut', {}));
  const setShut = id => setShutRaw(s => { const n = { ...s, [id]: !s[id] }; writePref('taskit.docs.shut', n); return n; });
  // Pinned and recently opened documents are kept on this PC only.
  const [pinned, setPinnedRaw] = useState(() => readPref('taskit.docs.pinned', []));
  const togglePin = d => setPinnedRaw(p => { const n = p.includes(d.id) ? p.filter(x => x !== d.id) : [d.id, ...p]; writePref('taskit.docs.pinned', n); return n; });
  const [recent, setRecentRaw] = useState(() => readPref('taskit.docs.recent', []));
  const noteOpened = d => setRecentRaw(r => { const n = [{ id: d.id, at: Date.now() }, ...r.filter(x => x.id !== d.id)].slice(0, 20); writePref('taskit.docs.recent', n); return n; });
  const [openId, setOpenId] = useState(null);
  const [panel, setPanelRaw] = useState(() => readPref('taskit.docs.panel', null)); // comments, tasks or none
  const setPanel = v => { setPanelRaw(v); writePref('taskit.docs.panel', v); };
  const [viewVer, setViewVer] = useState(null); // an older version being read
  const [cmp, setCmp] = useState(null); // { a, b }: version numbers side by side
  const [dropAsk, setDropAsk] = useState(null); // files dropped on an open document
  const [overRow, setOverRow] = useState(null); // the row a file is being dragged over
  const [spin, setSpin] = useState(false);
  const [findOpen, setFindOpen] = useState(false), [findQ, setFindQ] = useState(''), [findIdx, setFindIdx] = useState(0), [findN, setFindN] = useState(0), [findPages, setFindPages] = useState(null);
  const findIn = useRef(null);
  const [draft, setDraft] = useState('');
  const [pick, setPick] = useState(null); // text highlighted in the open document: { text, page, x, y }
  const [quote, setQuote] = useState(null); // the passage the comment being written is about
  const [goPage, setGoPage] = useState(null);
  const draftIn = useRef(null), sideList = useRef(null);
  const [listW, setListW] = useState(() => readPref('taskit.docs.listw', 260));
  const wrap = useRef(null), listRef = useRef(null);
  const [height, setHeight] = useState(600);
  useLayoutEffect(() => {
    const fit = () => { if (wrap.current) setHeight(Math.max(420, window.innerHeight - wrap.current.getBoundingClientRect().top - 20)); };
    fit(); window.addEventListener('resize', fit); return () => window.removeEventListener('resize', fit);
  }, []);
  const byId = useMemo(() => Object.fromEntries(docs.map(d => [d.id, d])), [docs]);
  const sel = openId ? byId[openId] || null : null;
  // Opened from a search that matched inside the file: the find bar opens on that text.
  const open = d => { if (d.inbox) onSeen(d); noteOpened(d); setOpenId(d.id); setViewVer(null); setCmp(null); setDropAsk(null); setPick(null); setQuote(null); setGoPage(null); const t = q.trim(); if (t.length > 1 && countHits(texts[d.file], t) > 0) { setFindQ(t); setFindOpen(true); } };
  const back = () => { setOpenId(null); setCmp(null); setViewVer(null); setFindOpen(false); setPick(null); setQuote(null); };
  useEffect(() => { if (focusId && byId[focusId]) { open(byId[focusId]); onFocused && onFocused(); } }, [focusId]);
  useEffect(() => { if (openId && !byId[openId]) back(); }, [openId, byId]);

  const allTags = useMemo(() => { const s = new Map(); docs.forEach(d => docTags(d).forEach(t => { const k = norm(t); if (!s.has(k)) s.set(k, { t, n: 0 }); s.get(k).n++; })); return [...s.values()].sort((a, b) => a.t.localeCompare(b.t)); }, [docs]);
  const inbox = docs.filter(d => d.inbox).sort((a, b) => b.addedAt - a.addedAt);
  const library = docs.filter(d => !d.inbox);
  const inPlace = d => place === 'all' ? !d.inbox : place === 'inbox' ? !!d.inbox : place === 'pinned' ? pinned.includes(d.id)
    : place.startsWith('v:') ? !d.inbox && DOC_VIEWS.find(v => 'v:' + v.id === place).test(d) : place.startsWith('t:') ? docTags(d).some(t => norm(t) === place.slice(2)) : true;
  const nq = norm(q), tq = q.trim().length > 1 ? q.trim() : '';
  const hitsIn = d => (tq ? countHits(texts[d.file], tq) : 0);
  const matchQ = d => !nq || [d.name, ...docTags(d), ...d.links.map(l => l.task.title)].some(v => norm(v).includes(nq)) || hitsIn(d) > 0;
  const rank = d => DOC_GROUP_ORDER.indexOf(docStatus(d));
  const shown = docs.filter(d => (nq ? true : inPlace(d)) && matchQ(d)).sort((a, b) => (place === 'inbox' ? 0 : rank(a) - rank(b)) || b.addedAt - a.addedAt);
  const placeLabel = nq ? 'Search' : place === 'all' ? 'All documents' : place === 'inbox' ? 'Inbox' : place === 'pinned' ? 'Pinned'
    : place.startsWith('v:') ? DOC_VIEWS.find(v => 'v:' + v.id === place).label : (allTags.find(t => norm(t.t) === place.slice(2)) || { t: place.slice(2) }).t;
  const recentDocs = recent.map(r => byId[r.id] && { ...byId[r.id], openedAt: r.at }).filter(Boolean).slice(0, 7);
  const total = docs.reduce((n, d) => n + (d.size || 0), 0);

  // Dropping files: on an open document it asks whether the file is a newer version; on a row it becomes that row's newest version.
  const rowAt = pos => {
    if (!pos) return null;
    const r = window.devicePixelRatio || 1, el = document.elementFromPoint(pos.x / r, pos.y / r);
    const row = el && el.closest && el.closest('[data-doc-drop]');
    return row ? byId[row.getAttribute('data-doc-drop')] || null : null;
  };
  useEffect(() => {
    if (!dropRef) return;
    dropRef.current = {
      // Returns what a drop here would do, for the hint in the middle of the window.
      over: pos => {
        if (sel) { setOverRow(null); return cmp ? null : 'Drop to add a newer version, or a separate document'; }
        const row = rowAt(pos); setOverRow(row ? row.id : null);
        return row ? `Drop to add as v${versionCount(row) + 1} of ${row.name}` : null;
      },
      leave: () => setOverRow(null),
      drop: (infos, pos) => {
        setOverRow(null);
        if (infos.length !== 1) return false; // several files at once: the Add documents dialog sorts them out
        if (sel && !cmp) { setDropAsk(infos); return true; }
        const row = !sel && rowAt(pos);
        if (row) { onDropVersion(row, infos[0]); return true; }
        return false;
      },
    };
    return () => { dropRef.current = null; };
  });
  useEffect(() => { if (!dragOver) setOverRow(null); }, [dragOver]);

  // Keys: Esc goes back, Ctrl+F finds, Ctrl+U uploads a newer version, 1–4 set the status.
  const [focusTick, setFocusTick] = useState(0);
  useLayoutEffect(() => { if (focusTick && findIn.current) { findIn.current.focus(); findIn.current.select(); } }, [focusTick]);
  const openFind = () => { setFindOpen(true); setFocusTick(n => n + 1); };
  const stepFind = dir => setFindIdx(i => findN ? (i + dir + findN) % findN : 0);
  useEffect(() => {
    if (!sel) return;
    const k = e => {
      const typing = e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA' || e.target.isContentEditable);
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'f') { e.preventDefault(); e.stopPropagation(); openFind(); return; }
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'u') { e.preventDefault(); e.stopPropagation(); onUploadVersion(sel); return; }
      if (e.key === 'Escape' && !e.defaultPrevented && !typing && !document.querySelector('[role=dialog],[role=menu],[role=listbox][data-open]')) { if (dropAsk) setDropAsk(null); else if (cmp) setCmp(null); else back(); }
    };
    window.addEventListener('keydown', k, true); return () => window.removeEventListener('keydown', k, true);
  }, [sel && sel.id, cmp, dropAsk]);
  useEffect(() => { setFindIdx(0); }, [sel && sel.id, viewVer]);
  const listKeys = e => {
    if (e.target !== e.currentTarget) return;
    const rows = [...e.currentTarget.querySelectorAll('[data-doc-drop]')];
    const i = rows.indexOf(document.activeElement);
    if (e.key === 'ArrowDown' && rows.length) { e.preventDefault(); rows[Math.min(rows.length - 1, i + 1)].focus(); }
  };
  const rowKeys = d => e => {
    if (e.target !== e.currentTarget) return;
    const rows = [...listRef.current.querySelectorAll('[data-doc-drop]')], i = rows.indexOf(e.currentTarget);
    if (e.key === 'ArrowDown') { e.preventDefault(); rows[Math.min(rows.length - 1, i + 1)].focus(); }
    if (e.key === 'ArrowUp') { e.preventDefault(); (rows[i - 1] || listRef.current).focus(); }
    if (e.key === 'Enter') { e.preventDefault(); open(d); }
    const ds = DOC_STATUSES.find(s => s.key === e.key); if (ds && !e.ctrlKey && !e.altKey && !e.metaKey) { e.preventDefault(); onSetStatus(d, ds.id); }
    if (e.key === 'U' && e.shiftKey) { e.preventDefault(); onMerge(d); }
  };

  /* ---------- Sidebar ---------- */
  const navItem = (id, label, icon, count, badge) => (
    <button key={id} type="button" onClick={() => { setPlace(id); setQ(''); if (sel) back(); }} aria-current={place === id && !nq ? 'page' : undefined}
      className={cn('flex h-8 w-full items-center gap-2.5 rounded-md px-2 text-left text-[13px]', place === id && !nq ? 'text-foreground ui-fill' : 'text-muted-foreground hover:bg-muted/50 hover:text-foreground')}>
      {icon}<span className="min-w-0 flex-1 truncate" title={label}>{label}</span>
      {badge ? <span className="flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-blue-500 px-1.5 text-[10.5px] font-semibold text-white">{count}</span>
        : count != null && <span className="tnum font-mono text-[11px]">{count}</span>}
    </button>
  );
  const fold = (id, label, n) => (
    <button type="button" onClick={() => setShut('side-' + id)} aria-expanded={!shut['side-' + id]} className="mt-3 flex h-7 w-full items-center gap-1.5 px-2 text-xs font-medium text-muted-foreground hover:text-foreground">
      <I.down className={cn('size-3 transition-transform', dimIcon, shut['side-' + id] && '-rotate-90')} />{label}<span className="ml-auto tnum font-mono text-[11px]">{n}</span>
    </button>
  );
  const sidebar = (
    <nav aria-label="Document views" className="flex w-44 shrink-0 flex-col overflow-y-auto pr-4 lg:w-52">
      {navItem('all', 'All documents', <I.file className={cn('size-4', dimIcon)} />, library.length)}
      {navItem('inbox', 'Inbox', <I.inbox className={cn('size-4', dimIcon)} />, inbox.length, inbox.length > 0)}
      {pinned.some(id => byId[id]) && navItem('pinned', 'Pinned', <I.star className={cn('size-4', dimIcon)} />, pinned.filter(id => byId[id]).length)}
      {fold('views', 'Views', DOC_VIEWS.length)}
      {!shut['side-views'] && DOC_VIEWS.map(v => navItem('v:' + v.id, v.label, <I.layers className={cn('size-4', dimIcon)} />, library.filter(v.test).length))}
      {fold('tags', 'Tags', allTags.length)}
      {!shut['side-tags'] && allTags.map(t => navItem('t:' + norm(t.t), t.t, <span className={cn('w-4 text-center text-sm leading-none', dimIcon)}>#</span>, t.n))}
      {!shut['side-tags'] && !allTags.length && <div className="px-2 py-1 text-xs text-muted-foreground/70">Tag a document to see it here.</div>}
    </nav>
  );

  /* ---------- Library ---------- */
  const counts = d => {
    const c = docComments(d).length;
    return (
      <span className="flex shrink-0 items-center gap-3 font-mono text-[11px] text-muted-foreground">
        {c > 0 && <span className="inline-flex items-center gap-1" title={`${c} ${c === 1 ? 'comment' : 'comments'}`}><I.chat className={cn('size-3', dimIcon)} />{c}</span>}
        {d.links.length > 0 && <span className="inline-flex items-center gap-1" title={d.links.map(l => l.task.title || 'Untitled').join(', ')}><I.paperclip className={cn('size-3', dimIcon)} />{d.links.length}</span>}
      </span>
    );
  };
  const iconBtn = (icon, label, fn, extra) => (
    <button type="button" aria-label={label} title={label} onClick={e => { e.stopPropagation(); fn(); }}
      className={cn('flex size-7 shrink-0 items-center justify-center rounded-md hover:text-foreground ui-quiet', dimIcon, extra)}>{icon}</button>
  );
  const rowActs = d => {
    if (d.inbox) {
      const target = findVersionTarget(d.name, docs, d.id);
      return (
        <>
          {target && <button type="button" title={`Add as v${versionCount(target) + 1} of ${target.name}`} onClick={e => { e.stopPropagation(); onAddVersion(target, d); }} className="flex h-7 items-center rounded-md px-2 text-xs ui-fill">Add as v{versionCount(target) + 1}</button>}
          <DocTaskPicker doc={d} tasks={tasks} stages={stages} noun={bucketNoun} onLink={onLinkTask} align="end"
            trigger={p => <button {...p} type="button" aria-label="Link to a task" title="Link to a task" onClick={e => { e.stopPropagation(); p.onClick(); }} className={cn('flex size-7 shrink-0 items-center justify-center rounded-md hover:text-foreground ui-quiet', dimIcon)}><I.paperclip className="size-3.5" /></button>} />
          {iconBtn(<I.x className="size-3.5" />, 'Dismiss', () => onDelete(d, true), cn('hover:bg-destructive/10', danger))}
        </>
      );
    }
    return (
      <>
        {iconBtn(<I.upload className="size-3.5" />, 'Upload new version', () => onUploadVersion(d))}
        <DocTagPicker doc={d} allTags={allTags.map(t => t.t)} onSetTags={onSetTags}
          trigger={p => <button {...p} type="button" aria-label="Add tag" title="Add tag" onClick={e => { e.stopPropagation(); p.onClick(); }} className={cn('flex size-7 shrink-0 items-center justify-center rounded-md hover:text-foreground ui-quiet', dimIcon)}><span className="text-sm leading-none">#</span></button>} />
        {iconBtn(<I.trash className="size-3.5" />, 'Delete document', () => onDelete(d, false), cn('hover:bg-destructive/10', danger))}
      </>
    );
  };
  const row = d => {
    const st = docStatus(d), hits = hitsIn(d), over = overRow === d.id;
    return (
      <div key={d.id} data-doc-drop={d.id} role="option" tabIndex={-1} aria-selected={false} onClick={() => open(d)} onKeyDown={rowKeys(d)}
        className={cn('group relative flex h-9 cursor-default items-center gap-2.5 rounded-lg px-2 text-[13px] focus-visible:bg-muted/60 focus-visible:outline-none',
          over ? 'bg-blue-500/10 ring-[1.5px] ring-inset ring-blue-400' : 'hover:bg-muted/50')}>
        {d.inbox ? <span className="flex size-6 shrink-0 items-center justify-center"><span className="size-2 rounded-full bg-blue-500" /></span>
          : <span onClick={e => e.stopPropagation()}><DocStatusDot doc={d} onSetStatus={onSetStatus} /></span>}
        <span className={cn('min-w-0 truncate', st === 'outdated' && !d.inbox && 'opacity-55')} title={d.name}>{tq ? <HL text={d.name} q={tq} /> : d.name}</span>
        <DocVersionBadge doc={d} onPick={v => { open(d); setViewVer(v); }} onUpload={onUploadVersion} />
        {hits > 0 && <span className="shrink-0 font-mono text-[11px] text-muted-foreground" title="Matches inside the document">{hits}× inside</span>}
        <span className="flex-1" />
        {over ? <span className="shrink-0 text-xs text-blue-400">Drop to add as v{versionCount(d) + 1}</span> : (
          <>
            <span className="flex items-center gap-3 group-hover:hidden [@media(hover:none)]:hidden">{counts(d)}<span className="w-20 shrink-0 whitespace-nowrap text-right font-mono text-[11px] text-muted-foreground" title={fmtDay(d.addedAt)}>{relTime(d.addedAt)}</span></span>
            <span className="hidden items-center gap-0.5 group-hover:flex [@media(hover:none)]:flex">{rowActs(d)}</span>
          </>
        )}
      </div>
    );
  };
  const card = d => (
    <button key={d.id} data-doc-drop={d.id} type="button" onClick={() => open(d)} title={d.name}
      className={cn('flex min-w-0 flex-col gap-2 rounded-xl p-2 text-left hover:bg-muted/50', overRow === d.id && 'bg-blue-500/10 ring-[1.5px] ring-inset ring-blue-400')}>
      <span className="flex h-28 items-center justify-center rounded-lg ui-fill"><FileBadge kind={d.kind} className="h-9 w-9 rounded-md text-[9px]" /></span>
      <span className="flex min-w-0 items-center gap-2 px-0.5"><span className={cn('size-2 shrink-0 rounded-full', d.inbox ? 'bg-blue-500' : DSt[docStatus(d)].dot)} /><span className="min-w-0 truncate text-[12.5px] font-medium">{d.name}</span></span>
    </button>
  );
  const legend = (
    <span className="ml-auto hidden items-center gap-3 text-[11.5px] text-muted-foreground lg:flex">
      {DOC_GROUP_ORDER.map(id => <span key={id} className="inline-flex items-center gap-1.5"><span className={cn('size-1.5 rounded-full', DSt[id].dot)} />{DSt[id].label}</span>)}
    </span>
  );
  const recentRow = !nq && place === 'all' && recentDocs.length > 0 && (
    <section className="mb-5">
      <div className="mb-2 flex h-6 items-center">
        <span className="text-[13px] font-semibold underline decoration-muted-foreground/50 decoration-dotted underline-offset-4" title={`Shows what you opened on ${MY}. Other devices keep their own list.`}>Recently opened by you</span>
      </div>
      <div className="grid grid-cols-4 gap-3.5 lg:grid-cols-7">
        {recentDocs.map(d => (
          <button key={d.id} type="button" onClick={() => open(d)} title={d.name} className="flex min-w-0 flex-col gap-1.5 rounded-lg text-left">
            <span className="flex h-[74px] items-center justify-center rounded-lg ui-fill"><FileBadge kind={d.kind} className="h-7 w-7 rounded text-[7px]" /></span>
            <span className="truncate text-xs font-medium">{d.name}</span>
            <span className="-mt-1 font-mono text-[10.5px] text-muted-foreground">{relTime(d.openedAt)}</span>
          </button>
        ))}
      </div>
    </section>
  );
  const libraryView = (
    <div className="flex min-w-0 flex-1 flex-col">
      <div className="flex flex-wrap items-center gap-2.5">
        <h1 className="m-0 min-w-0 truncate text-xl font-semibold tracking-tight" title={placeLabel}>{placeLabel}</h1>
        <span className="text-sm text-muted-foreground">{shown.length} {shown.length === 1 ? 'file' : 'files'}{place === 'all' && !nq && total ? `, ${fmtSize(total)}` : ''}</span>
        <div className="ml-auto flex items-center gap-1.5">
          <PageSearch value={q} onChange={setQ} placeholder="Search documents" />
          <Button variant="outline" size="icon-sm" className={cn('shadow-none', dimIcon)} onClick={async () => { setSpin(true); try { await onRefresh(); } finally { setSpin(false); } }}
            aria-label="Check watch folders now" title={hasWatch ? 'Check watch folders now' : 'Check watch folders now (add one in Settings)'}><I.refresh className={cn(spin && 'animate-spin')} /></Button>
          <DropdownMenu quiet trigger={p => <Button {...p} variant="outline" size="sm" className="shadow-none"><span className={dimIcon}>{layout === 'grid' ? <I.grid /> : <I.rows />}</span>View: {layout === 'grid' ? 'Grid' : 'List'}</Button>}
            items={[{ label: 'List', icon: <I.rows className={dimIcon} />, shortcut: layout === 'list' ? '✓' : '', onSelect: () => setLayout('list') }, { label: 'Grid', icon: <I.grid className={dimIcon} />, shortcut: layout === 'grid' ? '✓' : '', onSelect: () => setLayout('grid') }]} />
        </div>
      </div>
      <div ref={listRef} role="listbox" tabIndex={0} aria-label="Documents" onKeyDown={listKeys} className={cn('mt-4 min-h-0 flex-1 overflow-y-auto pb-2 focus-visible:outline-none', dragOver && !overRow && 'rounded-lg ring-2 ring-ring')}>
        {docs.length === 0 ? (
          <Empty icon={<I.file />} title="No documents yet" description={`Drag files from WhatsApp or ${IS_MAC ? 'Finder' : 'File Explorer'} onto this window, or add a watch folder in Settings so new files arrive here by themselves.`}>
            <Button variant="outline" size="sm" onClick={() => onAdd([])}><I.upload />Add documents</Button>
          </Empty>
        ) : (
          <>
            {recentRow}
            <div className="mb-1 flex h-6 items-center px-0.5"><span className="text-[13px] font-semibold">{nq ? 'Results' : placeLabel}</span>{place !== 'inbox' && legend}</div>
            {layout === 'grid' && !nq ? <div className="grid grid-cols-3 gap-2 lg:grid-cols-5">{shown.map(card)}</div> : shown.map(row)}
            {shown.length === 0 && <div className="px-3 py-8 text-center text-sm text-muted-foreground">{nq ? 'No documents match.' : place === 'inbox' ? 'Nothing new. Files from watch folders and drops land here first.' : 'Nothing here yet.'}</div>}
          </>
        )}
      </div>
    </div>
  );

  /* ---------- An open document ---------- */
  const verAt = (d, n) => (n >= versionCount(d) ? null : (d.versions || [])[n - 1] || null);
  const fileOf = (d, v) => (v ? { ...d, ...v, id: d.id + '@' + v.file } : d);
  const verIdx = sel && viewVer ? (sel.versions || []).findIndex(v => v.file === viewVer.file) : -1;
  const curN = sel ? (verIdx >= 0 ? verIdx + 1 : versionCount(sel)) : 0;
  const shownFile = sel && fileOf(sel, viewVer);
  const comments = sel ? docComments(sel) : [];
  const quiet = (label, on, fn, title) => (
    <button type="button" onClick={fn} aria-pressed={on} title={title || label}
      className={cn('h-7 shrink-0 rounded-md px-2 text-[13px]', on ? 'text-foreground ui-fill' : 'text-muted-foreground hover:text-foreground')}>{label}</button>
  );
  const verPick = (side, n) => (
    <DropdownMenu align="end" quiet
      trigger={p => <button {...p} type="button" className="inline-flex h-7 items-center gap-1 rounded-md px-2 font-mono text-xs ui-fill">v{n}<I.down className={cn('size-3', dimIcon)} /></button>}
      items={Array.from({ length: versionCount(sel) }, (_, i) => versionCount(sel) - i).map(k => ({ label: `v${k}${k === versionCount(sel) ? ' · current' : ''}`, shortcut: k === n ? '✓' : fmtDay((verAt(sel, k) || sel).addedAt), onSelect: () => setCmp(c => ({ ...c, [side]: k })) }))} />
  );
  const bar = sel && (
    <div className="flex h-10 shrink-0 items-center gap-2">
      <button type="button" onClick={cmp ? () => setCmp(null) : back} aria-label={cmp ? 'Back to the document' : 'Back to documents (Esc)'} title={cmp ? 'Back to the document (Esc)' : 'Back to documents (Esc)'}
        className={cn('flex size-7 shrink-0 items-center justify-center rounded-md hover:text-foreground ui-quiet', dimIcon)}><I.left className="size-4" /></button>
      <h1 className="m-0 min-w-0 truncate text-[15px] font-semibold" title={sel.name}>{sel.name}</h1>
      {cmp ? (
        <>
          <span className="shrink-0 font-mono text-xs text-muted-foreground">v{cmp.a} → v{cmp.b}</span>
          <span className="flex-1" />
          <Button size="sm" variant="outline" className="shadow-none" onClick={() => setCmp(null)}>Done</Button>
        </>
      ) : (
        <>
          <DocStatusDot doc={sel} onSetStatus={onSetStatus} size="sm" />
          <DocVersionBadge doc={sel} current={curN} onPick={v => setViewVer(v)} onUpload={onUploadVersion} />
          <span className="flex-1" />
          {versionCount(sel) > 1 && quiet('Compare', false, () => setCmp({ a: Math.max(1, versionCount(sel) - 1), b: versionCount(sel) }), 'Compare versions side by side')}
          {quiet(comments.length ? `Comments ${comments.length}` : 'Comments', panel === 'comments', () => setPanel(panel === 'comments' ? null : 'comments'))}
          {quiet(`${sel.links.length} ${sel.links.length === 1 ? 'task' : 'tasks'}`, panel === 'tasks', () => setPanel(panel === 'tasks' ? null : 'tasks'))}
          <DropdownMenu quiet trigger={p => <button {...p} type="button" aria-label={`More for ${sel.name}`} className={cn('flex size-7 items-center justify-center rounded-md hover:text-foreground ui-quiet', dimIcon)}><I.more className="size-4" /></button>}
            items={[
              { label: 'Upload new version…', icon: <I.upload className={dimIcon} />, shortcut: kb('Ctrl U'), onSelect: () => onUploadVersion(sel) },
              { label: 'Merge into versions…', icon: <I.layers className={dimIcon} />, shortcut: '⇧U', onSelect: () => onMerge(sel) },
              { label: 'Find in document', icon: <I.search className={dimIcon} />, shortcut: kb('Ctrl F'), onSelect: openFind },
              { label: 'Save a copy', icon: <I.download className={dimIcon} />, onSelect: () => onDownload(shownFile) },
              { label: pinned.includes(sel.id) ? 'Unpin' : 'Pin', icon: <I.star className={dimIcon} />, onSelect: () => togglePin(sel) },
              'sep',
              { label: sel.inbox ? 'Dismiss' : 'Delete document', icon: <I.trash />, destructive: true, onSelect: () => onDelete(sel, !!sel.inbox) },
            ]} />
        </>
      )}
    </div>
  );
  const findBar = findOpen && !cmp && (
    <div className="flex flex-wrap items-center gap-2 bg-muted/40 px-3 py-1.5 text-xs">
      <div className="relative w-56">
        <I.search className={cn('pointer-events-none absolute left-2 top-1/2 size-3.5 -translate-y-1/2', dimIcon)} />
        <input ref={findIn} value={findQ} onChange={e => { setFindQ(e.target.value); setFindIdx(0); }} placeholder="Find in document" aria-label="Find in document"
          onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); stepFind(e.shiftKey ? -1 : 1); } if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setFindOpen(false); setFindQ(''); } }}
          className="h-7 w-full rounded-md pl-7 pr-2 text-xs focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring ui-field" />
      </div>
      <span className="tnum min-w-[4.5rem] text-muted-foreground">{findQ.trim().length < 2 ? '' : findN ? `${Math.min(findIdx + 1, findN)} of ${findN}${findPages ? `, page ${findPages[findIdx]}` : ''}` : 'No matches'}</span>
      <Button variant="outline" size="icon-sm" className="h-7 w-7 shadow-none" aria-label="Previous match" title="Previous (Shift+Enter)" disabled={!findN} onClick={() => stepFind(-1)}><I.up /></Button>
      <Button variant="outline" size="icon-sm" className="h-7 w-7 shadow-none" aria-label="Next match" title="Next (Enter)" disabled={!findN} onClick={() => stepFind(1)}><I.down /></Button>
      <button type="button" aria-label="Close find" onClick={() => { setFindOpen(false); setFindQ(''); }} className={cn('ml-auto flex size-6 items-center justify-center rounded hover:bg-muted hover:text-foreground', dimIcon)}><I.x className="size-3.5" /></button>
    </div>
  );
  const page = sel && (cmp ? (
    <div className="flex min-h-0 flex-1 gap-3">
      {['a', 'b'].map(side => (
        <div key={side} className="relative flex min-w-0 flex-1 flex-col overflow-hidden rounded-xl ui-card">
          <div className="flex h-10 shrink-0 items-center gap-2 px-2">{verPick(side, cmp[side])}<span className="text-xs text-muted-foreground">{fmtDay((verAt(sel, cmp[side]) || sel).addedAt)}</span></div>
          <DocPreview file={fileOf(sel, verAt(sel, cmp[side]))} className="min-h-0 flex-1 rounded-none border-0" />
        </div>
      ))}
    </div>
  ) : (
    <div className="relative flex min-w-0 flex-1 flex-col overflow-hidden rounded-xl ui-card">
      {viewVer && (
        <div className="flex items-center gap-3 bg-muted/50 px-3 py-1.5 text-xs">
          <span className="text-muted-foreground">You’re reading v{curN}, an older version.</span>
          <button type="button" className="font-medium underline underline-offset-2" onClick={() => { onMakeCurrent(sel, viewVer); setViewVer(null); }}>Make it current</button>
          <button type="button" className="text-muted-foreground underline underline-offset-2 hover:text-foreground" onClick={() => setViewVer(null)}>Back to the latest</button>
        </div>
      )}
      {findBar}
      <DocPreview file={shownFile} onSelect={setPick} goPage={goPage} className="min-h-0 flex-1 rounded-none border-0" find={findOpen ? findQ : ''} findIdx={findIdx} onFindCount={(n, pages) => { setFindN(n); setFindPages(pages); }} />
      {dropAsk && (
        <div className="absolute inset-0 z-[3] flex items-center justify-center gap-3 bg-black/70" onClick={() => setDropAsk(null)}>
          <button type="button" autoFocus onClick={e => { e.stopPropagation(); onDropVersion(sel, dropAsk[0]); setDropAsk(null); }}
            className="flex h-36 w-52 flex-col items-center justify-center gap-1.5 rounded-xl bg-blue-500/15 px-4 text-center ring-[1.5px] ring-inset ring-blue-400 hover:bg-blue-500/20">
            <I.layers className="size-5 text-blue-400" /><span className="text-sm font-semibold">Add as v{versionCount(sel) + 1}</span><span className="text-xs text-muted-foreground">Becomes the current version. Comments and tasks stay.</span>
          </button>
          <button type="button" onClick={e => { e.stopPropagation(); onAdd(dropAsk); setDropAsk(null); }}
            className="flex h-36 w-40 flex-col items-center justify-center gap-1.5 rounded-xl bg-muted px-4 text-center hover:bg-muted/80">
            <I.file className={cn('size-5', dimIcon)} /><span className="text-sm font-semibold">Separate document</span><span className="text-xs text-muted-foreground">Add it on its own</span>
          </button>
        </div>
      )}
    </div>
  ));
  const send = () => { const t = draft.trim(); if (!t && !quote) return; onComment(sel, t, quote); setDraft(''); setQuote(null); };
  // A comment about a passage takes you back to it: the page in a PDF, the words in other files.
  const showQuote = c => { if (sel.kind === 'pdf' && c.page) setGoPage({ n: c.page, tick: Date.now() }); else { setFindQ(c.quote.slice(0, 80)); setFindIdx(0); setFindOpen(true); } };
  const clearPick = () => { setPick(null); try { window.getSelection().removeAllRanges(); } catch (e) {} };
  // The bar sits at the place the text was highlighted, so it goes away when that place moves.
  useEffect(() => {
    if (!pick) return;
    const off = () => setPick(null);
    window.addEventListener('scroll', off, true); window.addEventListener('resize', off);
    return () => { window.removeEventListener('scroll', off, true); window.removeEventListener('resize', off); };
  }, [pick]);
  useEffect(() => { setPick(null); }, [panel, listW]);
  const pickBar = pick && !cmp && !dropAsk && (
    <div role="toolbar" aria-label="Selected text" onMouseDown={e => e.preventDefault()} style={{ left: Math.max(110, Math.min(pick.x, window.innerWidth - 110)), top: pick.y > 56 ? pick.y - 44 : pick.y + 28 }}
      className="fixed z-[60] flex -translate-x-1/2 items-center gap-0.5 rounded-lg border bg-popover p-1 text-[13px] text-popover-foreground anim-pop ui-float">
      <button type="button" className="flex h-7 items-center gap-1.5 rounded-md px-2 hover:bg-accent" onClick={() => { setQuote({ text: pick.text, page: pick.page }); setPanel('comments'); clearPick(); setTimeout(() => draftIn.current && draftIn.current.focus(), 60); }}><I.chat className={cn('size-3.5', dimIcon)} />Comment</button>
      <button type="button" className="flex h-7 items-center gap-1.5 rounded-md px-2 hover:bg-accent" onClick={() => { onQuoteTask(sel, { text: pick.text, page: pick.page }); clearPick(); }}><I.listCheck className={cn('size-3.5', dimIcon)} />Create task</button>
    </div>
  );
  const quoteBox = (c, fn) => (
    <button type="button" onClick={fn} title={c.quote || c.text} className="mt-1 block w-full border-l-2 border-amber-400/70 pl-2 text-left text-xs leading-relaxed text-muted-foreground hover:text-foreground">
      <span className="line-clamp-2">{c.quote || c.text}</span>{c.page ? <span className="font-mono text-[10.5px] text-muted-foreground/70">Page {c.page}</span> : null}
    </button>
  );
  const commentsPanel = sel && (
    <aside aria-label="Comments" className="flex w-72 shrink-0 flex-col">
      <div className="min-h-0 flex-1 overflow-y-auto pr-1">
        {comments.length === 0 && <div className="px-1 py-2 text-xs text-muted-foreground">No comments yet. Write one below, or highlight text in the document to comment on it. Any comment can become a task.</div>}
        {comments.map(c => (
          <div key={c.id} className="group rounded-lg px-2 py-2 hover:bg-muted/40">
            <div className="flex items-center gap-2 text-xs">
              <span className="font-medium text-muted-foreground">{c.by || 'Someone'}</span>
              <span className="font-mono text-[10.5px] text-muted-foreground/70" title={new Date(c.at || 0).toLocaleString()}>{relTime(c.at || 0)}</span>
              <span className="ml-auto hidden items-center gap-0.5 group-hover:flex">
                {!c.taskId && <button type="button" onClick={() => onCommentTask(sel, c)} className="h-6 rounded px-1.5 text-[11px] text-muted-foreground hover:text-foreground ui-fill">Create task</button>}
                {(!c.by || norm(c.by) === norm(meName)) && <button type="button" aria-label="Delete comment" title="Delete comment" onClick={() => onDeleteComment(sel, c)} className={cn('flex size-6 items-center justify-center rounded hover:bg-destructive/10', dimIcon, danger)}><I.trash className="size-3" /></button>}
              </span>
            </div>
            {c.quote && quoteBox(c, () => showQuote(c))}
            {c.text && <p className="m-0 mt-1 whitespace-pre-wrap break-words text-[13px] leading-relaxed">{c.text}</p>}
            {c.taskId && <button type="button" onClick={() => onOpenTask(c.taskId)} className="mt-1 text-[11px] text-blue-400 hover:underline">Task created</button>}
          </div>
        ))}
      </div>
      {quote && (
        <div className="mt-2 flex items-start gap-1 rounded-lg px-2 py-1.5 ui-fill">
          <span className="min-w-0 flex-1 border-l-2 border-amber-400/70 pl-2 text-xs leading-relaxed text-muted-foreground"><span className="line-clamp-2" title={quote.text}>{quote.text}</span></span>
          <button type="button" aria-label="Remove the highlighted text" title="Remove" onClick={() => setQuote(null)} className={cn('flex size-5 shrink-0 items-center justify-center rounded hover:text-foreground', dimIcon)}><I.x className="size-3" /></button>
        </div>
      )}
      <textarea ref={draftIn} value={draft} onChange={e => setDraft(e.target.value)} rows={2} placeholder={quote ? 'Comment on the highlighted text' : 'Add a comment'} aria-label="Add a comment"
        onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); } }}
        className="mt-2 w-full resize-none rounded-lg px-3 py-2 text-[13px] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring ui-field" />
    </aside>
  );
  const tasksPanel = sel && (
    <aside aria-label="Linked tasks" className="flex w-72 shrink-0 flex-col gap-0.5">
      {sel.links.length === 0 && <div className="px-1 py-2 text-xs text-muted-foreground">Not linked to a task yet.</div>}
      {sel.links.map(l => (
        <div key={l.task.id} className="group flex h-9 items-center gap-2 rounded-lg pl-2 pr-1 hover:bg-muted/40">
          <span className={cn('size-2 shrink-0 rounded-full', (S[l.task.status] || S.todo).dot)} />
          <button type="button" onClick={() => onOpenTask(l.task.id, l.archived)} className="min-w-0 flex-1 truncate text-left text-[13px]" title={l.task.title || 'Untitled'}>{l.task.title || 'Untitled'}{l.archived ? ' (archived)' : ''}</button>
          {!l.archived && <button type="button" onClick={() => onRemove(sel, l.task.id)} aria-label={`Unlink from ${l.task.title || 'Untitled'}`} title="Unlink" className={cn('hidden size-6 shrink-0 items-center justify-center rounded hover:bg-destructive/10 group-hover:flex', dimIcon, danger)}><I.x className="size-3" /></button>}
        </div>
      ))}
      <DocTaskPicker doc={sel} tasks={tasks} stages={stages} noun={bucketNoun} onLink={onLinkTask}
        trigger={p => <button {...p} type="button" className="mt-1 flex h-9 items-center gap-2 rounded-lg px-2 text-[13px] text-muted-foreground hover:text-foreground ui-quiet"><I.plus className={cn('size-3.5', dimIcon)} />Link a task</button>} />
    </aside>
  );
  // Beside an open document: the list it was opened from, with the open one marked. Drag its edge to resize (kept on this PC).
  const listDocs = sel ? (shown.some(d => d.id === sel.id) ? shown : [...inbox, ...library.slice().sort((a, b) => rank(a) - rank(b) || b.addedAt - a.addedAt)]) : [];
  const listTitle = sel && shown.some(d => d.id === sel.id) ? placeLabel : 'All documents';
  const startResize = e => {
    e.preventDefault();
    const x0 = e.clientX, w0 = listW, el = e.currentTarget; let w = w0;
    el.setPointerCapture(e.pointerId);
    const move = ev => { w = Math.max(160, Math.min(480, w0 + ev.clientX - x0)); setListW(w); };
    const up = () => { el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', up); el.removeEventListener('pointercancel', up); writePref('taskit.docs.listw', w); };
    el.addEventListener('pointermove', move); el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
  };
  const docList = sel && (
    <nav aria-label="Documents" className="relative flex shrink-0 flex-col pr-3" style={{ width: listW }}>
      <div className="flex h-10 shrink-0 items-center gap-2 px-2 text-[13px] font-semibold"><span className="min-w-0 truncate" title={listTitle}>{listTitle}</span><span className="tnum font-mono text-[11px] font-normal text-muted-foreground">{listDocs.length}</span></div>
      <div ref={sideList} className="mt-2 min-h-0 flex-1 overflow-y-auto">
        {listDocs.map(d => (
          <button key={d.id} data-side-doc={d.id} type="button" onClick={() => { if (d.id !== sel.id) open(d); }} aria-current={d.id === sel.id ? 'true' : undefined}
            className={cn('flex h-8 w-full items-center gap-2.5 rounded-md px-2 text-left text-[13px]', d.id === sel.id ? 'text-foreground ui-fill' : 'text-muted-foreground hover:bg-muted/50 hover:text-foreground')}>
            <span className={cn('size-2 shrink-0 rounded-full', d.inbox ? 'bg-blue-500' : DSt[docStatus(d)].dot)} />
            <span className={cn('min-w-0 flex-1 truncate', docStatus(d) === 'outdated' && !d.inbox && d.id !== sel.id && 'opacity-55')} title={d.name}>{d.name}</span>
          </button>
        ))}
      </div>
      <div role="separator" aria-orientation="vertical" aria-label="Resize the document list" title="Drag to resize" onPointerDown={startResize}
        className="absolute right-0.5 top-0 h-full w-1.5 cursor-col-resize rounded-full hover:bg-border active:bg-border" />
    </nav>
  );
  const openView = sel && (
    <div className="flex min-w-0 flex-1 flex-col gap-2">
      {bar}
      <div className="flex min-h-0 flex-1 gap-3">
        {page}
        {!cmp && panel === 'comments' && commentsPanel}
        {!cmp && panel === 'tasks' && tasksPanel}
      </div>
    </div>
  );
  return (
    <div ref={wrap} className="flex" style={{ height }}>
      {sel ? docList : sidebar}
      {sel ? openView : libraryView}
      {sel && pickBar}
    </div>
  );
}

export function LinkDocsDialog({ taskId, library, linkedIds, onClose, onLink }) {
  const [q, setQ] = useState('');
  const [picked, setPicked] = useState([]);
  useEffect(() => { setQ(''); setPicked([]); }, [taskId]);
  if (!taskId) return null;
  const nq = norm(q);
  const list = library.filter(d => !linkedIds.includes(d.id) && (!nq || norm(d.name).includes(nq))).sort((a, b) => b.addedAt - a.addedAt);
  const toggle = id => setPicked(p => p.includes(id) ? p.filter(x => x !== id) : [...p, id]);
  return (
    <Dialog open onClose={onClose} title="Choose from Documents" className="max-w-lg"
      footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button disabled={!picked.length} onClick={() => onLink(taskId, library.filter(d => picked.includes(d.id)))}>Link {picked.length || ''} {picked.length === 1 ? 'document' : 'documents'}</Button></>}>
      <div className="relative">
        <I.search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
        <Input autoFocus value={q} onChange={e => setQ(e.target.value)} placeholder="Search documents" aria-label="Search documents" className="pl-9" />
      </div>
      <div className="max-h-80 overflow-y-auto rounded-md border ui-inset">
        {list.length === 0 && <div className="p-4 text-sm text-muted-foreground">{library.length ? 'No other documents match.' : 'There are no documents yet.'}</div>}
        {list.map(d => (
          <label key={d.id} className="flex cursor-default items-center gap-3 border-b px-3 py-2 last:border-0 hover:bg-muted/50">
            <Checkbox checked={picked.includes(d.id)} onChange={() => toggle(d.id)} label={d.name} />
            <FileBadge kind={d.kind} className="h-7 w-6" />
            <span className="min-w-0 flex-1"><span className="block truncate text-sm">{d.name}</span><span className="block text-xs text-muted-foreground">{fmtSize(d.size)}, {d.links.length ? `linked to ${d.links.length} ${d.links.length === 1 ? 'task' : 'tasks'}` : 'not linked'}</span></span>
          </label>
        ))}
      </div>
    </Dialog>
  );
}
