/* useTasks(ws): loads one workspace and holds its tasks, buckets, automations, statuses, platforms and
   settings. Every change goes through saveMany (tasks) or the save… functions it returns, which stamp
   the change, save it, sync it and record an undo step. Archive, Trash and undo/redo live here too. */
import { useState, useEffect, useRef, useCallback } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { cloudLive } from '../cloud.js';
import { DEFAULT_RULES, normalizeRule } from '../lib/model.jsx';
import { persist, WINDOW_LABEL, LABEL_DEFAULTS, WS_LABELS, ARCHIVE_DAYS_DEFAULT, TRASH_DAYS, storeFor, tellWindows, stampTask, closeStep, houseTurn } from '../lib/store.js';
import { taskIn, tasksIn, tasksOut, stopT } from '../lib/tasks.jsx';
import { deleteDoc } from '../features/documents/files.jsx';

export function useTasks(ws = 'product') {
  const isProduct = ws === 'product';
  const [loaded, setLoaded] = useState(false);
  // A data or archive file that couldn't be read (0.20.3): { store, error }. The workspace is never
  // loaded as empty then, so nothing is saved over the file or deleted from the cloud.
  const [damaged, setDamaged] = useState(null);
  const [tasks, setTasks] = useState({});
  const [rules, setRules] = useState(isProduct ? DEFAULT_RULES : []);
  const [projects, setProjects] = useState(isProduct ? null : []);
  const [stages, setStages] = useState([]);
  const [buckets, setBuckets] = useState([]);
  const [labels, setLabels] = useState({});
  const [settings, setSettings] = useState({ archiveDays: ARCHIVE_DAYS_DEFAULT });
  const [looseDocs, setLooseDocs] = useState([]);
  // Archive and Trash live in their own file, so the everyday list stays small and fast.
  const [arch, setArch] = useState({ archived: {}, trash: {} });
  const [archLoaded, setArchLoaded] = useState(false);
  const remote = useRef(null), remoteArch = useRef(null);
  // Undo history: snapshots of this workspace, grouped so a burst of changes is one step.
  // A change that didn't start with you here (another window, the cloud, undo itself) bumps
  // remoteTick in the same batch as the change (0.20.3), so the render that carries it is known for
  // certain and never becomes an undo step. Counting renders, as before, could drift.
  const hist = useRef({ past: [], future: [], last: null, pending: null, tick: 0, timer: null });
  const [, bumpHist] = useState(0);
  const [remoteTick, setRemoteTick] = useState(0);
  const notMine = () => setRemoteTick(x => x + 1);
  const apply = d => {
    notMine();
    setTasks(tasksIn(d.tasks || {}));
    if (Array.isArray(d.rules)) setRules(d.rules.map(normalizeRule));
    if (Array.isArray(d.projects)) setProjects(d.projects);
    setStages(Array.isArray(d.stages) ? d.stages : []);
    setBuckets(Array.isArray(d.buckets) ? d.buckets : []);
    setLabels(d.labels && typeof d.labels === 'object' ? d.labels : {});
    setSettings({ archiveDays: ARCHIVE_DAYS_DEFAULT, ...(d.settings || {}) });
    setLooseDocs(Array.isArray(d.looseDocs) ? d.looseDocs : []);
  };
  useEffect(() => {
    let un = null, un2 = null, dead = false;
    listen('tasks-data', e => {
      if (!e.payload || e.payload.from === WINDOW_LABEL || (e.payload.ws || 'product') !== ws) return;
      remote.current = JSON.stringify(e.payload.data);
      apply(e.payload.data);
    }).then(f => { if (dead) f(); else un = f; }).catch(() => {});
    listen('tasks-arch', e => {
      if (!e.payload || e.payload.from === WINDOW_LABEL || e.payload.ws !== ws) return;
      remoteArch.current = JSON.stringify(e.payload.data);
      notMine();
      setArch({ archived: tasksIn(e.payload.data.archived), trash: tasksIn(e.payload.data.trash) });
    }).then(f => { if (dead) f(); else un2 = f; }).catch(() => {});
    return () => { dead = true; try { un && un(); un2 && un2(); } catch (e) {} };
  }, []);
  // Changes from your other PCs (cloud sync). They don't become undo steps. Each handler is
  // registered once its file has been read, so nothing that arrived meanwhile is lost.
  const cloudData = patch => {
    notMine();
    const tp = {}, m = {};
    Object.entries(patch).forEach(([k, v]) => { if (k.startsWith('t/')) tp[k.slice(2)] = v; else if (k.startsWith('m/')) m[k.slice(2)] = v; });
    if (Object.keys(tp).length) setTasks(p => { const n = { ...p }; Object.entries(tp).forEach(([id, v]) => { if (v === null) delete n[id]; else n[id] = taskIn(v); }); return n; });
    if (Array.isArray(m.rules)) setRules(m.rules.map(normalizeRule));
    if (Array.isArray(m.projects)) setProjects(m.projects);
    if (Array.isArray(m.stages)) setStages(m.stages);
    if (Array.isArray(m.buckets)) setBuckets(m.buckets);
    if (m.labels && typeof m.labels === 'object') setLabels(m.labels);
    // Watch folders and the Trash cleanup list belong to this PC.
    if (m.settings && typeof m.settings === 'object') setSettings(s => ({ archiveDays: ARCHIVE_DAYS_DEFAULT, ...m.settings, ...(s.watchFolders ? { watchFolders: s.watchFolders } : {}), ...(s.purgeFiles ? { purgeFiles: s.purgeFiles } : {}) }));
    if (Array.isArray(m.looseDocs)) setLooseDocs(m.looseDocs);
  };
  const cloudArch = patch => {
    notMine();
    setArch(a => {
      const n = { archived: { ...a.archived }, trash: { ...a.trash } };
      Object.entries(patch).forEach(([k, v]) => { const f = k.startsWith('a/') ? n.archived : k.startsWith('x/') ? n.trash : null; if (!f) return; const id = k.slice(2); if (v === null) delete f[id]; else f[id] = taskIn(v); });
      return n;
    });
  };
  const cloudUn = useRef([]);
  useEffect(() => () => { cloudUn.current.forEach(f => f()); }, []);
  useEffect(() => {
    (async () => {
      let d = null, a = null;
      try {
        const raw = await invoke('read_store', { name: storeFor('data', ws) });
        if (raw) d = JSON.parse(raw);
      } catch (e) { setDamaged({ store: storeFor('data', ws), error: String(e).replace(/^DAMAGED: /, '') }); return; }
      try {
        const raw = await invoke('read_store', { name: storeFor('archive', ws) });
        if (raw) a = JSON.parse(raw);
      } catch (e) { setDamaged({ store: storeFor('archive', ws), error: String(e).replace(/^DAMAGED: /, '') }); return; }
      if (d) apply(d);
      setLoaded(true);
      cloudUn.current.push(cloudLive(storeFor('data', ws), cloudData, d));
      if (a) setArch({ archived: tasksIn(a.archived), trash: tasksIn(a.trash) });
      setArchLoaded(true);
      cloudUn.current.push(cloudLive(storeFor('archive', ws), cloudArch, a));
    })();
  }, []);
  useEffect(() => {
    if (!loaded) return;
    const data = { version: 4, tasks: tasksOut(tasks), rules, projects: projects || [], stages, buckets, labels, settings, looseDocs };
    // Came from another window, already saved there. Only compared right after such a change (0.20.3),
    // so an ordinary edit doesn't turn the whole workspace into JSON just to check.
    if (remote.current !== null) { const same = JSON.stringify(data) === remote.current; remote.current = null; if (same) return; }
    persist(storeFor('data', ws), data);
    tellWindows('tasks-data', ws, data);
  }, [tasks, rules, projects, stages, buckets, labels, settings, looseDocs, loaded]);
  useEffect(() => {
    if (!archLoaded) return;
    const out = { archived: tasksOut(arch.archived), trash: tasksOut(arch.trash) };
    if (remoteArch.current !== null) { const same = JSON.stringify(out) === remoteArch.current; remoteArch.current = null; if (same) return; }
    persist(storeFor('archive', ws), { version: 1, ...out });
    tellWindows('tasks-arch', ws, out);
  }, [arch, archLoaded]);

  useEffect(() => {
    if (!loaded || !archLoaded) return;
    const h = hist.current;
    const cur = { tasks, rules, projects, stages, buckets, labels, settings, looseDocs, arch };
    if (!h.last || h.tick !== remoteTick) {
      // Someone else's change: close the step you were in the middle of, so it holds only your own edits.
      if (h.last && h.pending) closeStep(h);
      h.tick = remoteTick; h.last = cur; return;
    }
    if (!h.pending) h.pending = h.last;
    h.last = cur;
    clearTimeout(h.timer);
    h.timer = setTimeout(() => { if (h.pending) { closeStep(h); bumpHist(x => x + 1); } }, 700);
  }, [tasks, rules, projects, stages, buckets, labels, settings, looseDocs, arch, loaded, archLoaded, remoteTick]);
  // Undo and redo put back only what you changed (0.20), so a teammate's newer change to the same
  // task or to another field is never wiped out.
  const restoreSnap = (sn, from) => {
    notMine();
    const back = (cur, a, b) => {
      const n = { ...cur };
      new Set([...Object.keys(a || {}), ...Object.keys(b || {})]).forEach(id => {
        const f = (a || {})[id], t = (b || {})[id];
        if (JSON.stringify(f) === JSON.stringify(t)) return;
        if (!t) { delete n[id]; return; }
        if (!f || !n[id]) { n[id] = t; return; }
        const x = { ...n[id] };
        new Set([...Object.keys(f), ...Object.keys(t)]).forEach(k => { if (JSON.stringify(f[k]) !== JSON.stringify(t[k])) { if (t[k] === undefined) delete x[k]; else x[k] = t[k]; } });
        n[id] = x;
      });
      return n;
    };
    const ch = k => JSON.stringify(from[k]) !== JSON.stringify(sn[k]);
    setTasks(c => back(c, from.tasks, sn.tasks));
    if (ch('rules')) setRules(sn.rules);
    if (ch('projects')) setProjects(sn.projects);
    if (ch('stages')) setStages(sn.stages);
    if (ch('buckets')) setBuckets(sn.buckets);
    if (ch('labels')) setLabels(sn.labels);
    if (ch('settings')) setSettings(sn.settings);
    if (ch('looseDocs')) setLooseDocs(sn.looseDocs);
    setArch(c => ({ archived: back(c.archived, from.arch.archived, sn.arch.archived), trash: back(c.trash, from.arch.trash, sn.arch.trash) }));
  };
  // Each step keeps the workspace before and after your own edits, so undoing it reverses exactly those.
  const flushHist = () => { const h = hist.current; clearTimeout(h.timer); if (h.pending) closeStep(h); };
  const undo = useCallback(() => {
    flushHist();
    const h = hist.current; if (!h.past.length) return false;
    const e = h.past.pop(); h.future.push(e); restoreSnap(e.before, e.after); bumpHist(x => x + 1); return true;
  }, []);
  const redo = useCallback(() => {
    flushHist();
    const h = hist.current; if (!h.future.length) return false;
    const e = h.future.pop(); h.past.push(e); restoreSnap(e.after, e.before); bumpHist(x => x + 1); return true;
  }, []);

  // Every save stamps the time, and records when a task was completed (cleared again if it's reopened).
  const saveMany = useCallback(list => {
    const now = Date.now();
    setTasks(p => {
      const n = { ...p };
      list.forEach(t => {
        n[t.id] = stampTask(t, p[t.id], now);
      });
      return n;
    });
  }, []);
  const remove = useCallback(id => { setTasks(p => { const n = { ...p }; delete n[id]; return n; }); }, []);
  const saveRules = useCallback(list => setRules(list), []);

  // Files no task (active, archived or in the Trash) uses anymore stay in Documents as "No task".
  const keepFiles = (files, stillUsed) => {
    const free = (files || []).filter(f => !stillUsed.some(t => (t.files || []).some(x => x.id === f.id)));
    if (free.length) setLooseDocs(l => [...l, ...free.filter(f => !l.some(x => x.id === f.id))]);
  };
  const tasksRef = useRef(tasks); tasksRef.current = tasks;
  const archRef = useRef(arch); archRef.current = arch;
  const trashTasks = useCallback(ids => {
    const now = Date.now(), cur = tasksRef.current, a = archRef.current;
    const moving = ids.map(id => cur[id] || a.archived[id]).filter(Boolean);
    if (!moving.length) return;
    setTasks(p => { const n = { ...p }; ids.forEach(id => delete n[id]); return n; });
    setArch(x => {
      const archived = { ...x.archived }, trash = { ...x.trash };
      moving.forEach(t => { delete archived[t.id]; trash[t.id] = { ...stopT(t), deletedAt: now }; });
      return { archived, trash };
    });
  }, []);
  const restoreTask = useCallback(id => {
    const a = archRef.current, t = a.archived[id] || a.trash[id];
    if (!t) return;
    const { archivedAt, deletedAt, ...rest } = t;
    setArch(x => { const archived = { ...x.archived }, trash = { ...x.trash }; delete archived[id]; delete trash[id]; return { archived, trash }; });
    setTasks(p => ({ ...p, [id]: { ...rest, doneAt: rest.status === 'done' ? Date.now() : null, updatedAt: Date.now() } }));
  }, []);
  const purgeTrash = useCallback(ids => {
    const a = archRef.current;
    const gone = ids.map(id => a.trash[id]).filter(Boolean);
    if (!gone.length) return;
    const rest = [...Object.values(tasksRef.current), ...Object.values(a.archived), ...Object.values(a.trash).filter(t => !ids.includes(t.id))];
    keepFiles(gone.flatMap(t => t.files || []), rest);
    setArch(x => { const trash = { ...x.trash }; ids.forEach(id => delete trash[id]); return { ...x, trash }; });
  }, []);
  // Archive finished tasks after the chosen number of days, and empty the Trash after 15 days.
  useEffect(() => {
    if (!loaded || !archLoaded || WINDOW_LABEL !== 'main') return;
    let off = false, again = null;
    const run = async () => {
      const turn = await houseTurn(ws); // another PC may be doing the housekeeping today (0.20.3)
      if (off) return;
      if (turn === null) { clearTimeout(again); again = setTimeout(run, 60000); return; }
      if (!turn) return;
      const now = Date.now(), days = Number(settings.archiveDays) || 0;
      if (days > 0) {
        const cutoff = now - days * 864e5;
        const old = Object.values(tasksRef.current).filter(t => t.status === 'done' && !t.timerStartedAt && (t.doneAt || t.updatedAt || t.createdAt || now) < cutoff);
        if (old.length) {
          setTasks(p => { const n = { ...p }; old.forEach(t => delete n[t.id]); return n; });
          setArch(x => { const archived = { ...x.archived }; old.forEach(t => { archived[t.id] = { ...t, archivedAt: now }; }); return { ...x, archived }; });
        }
      }
      const expired = Object.values(archRef.current.trash).filter(t => now - (t.deletedAt || now) > TRASH_DAYS * 864e5).map(t => t.id);
      if (expired.length) purgeTrash(expired);
    };
    run();
    const i = setInterval(run, 3600e3);
    return () => { off = true; clearInterval(i); clearTimeout(again); };
  }, [loaded, archLoaded, settings.archiveDays]);

  // Deleting a document removes it from every task. The file itself is deleted at the next start,
  // so Undo can still bring it back in this session.
  const deleteDocEverywhere = useCallback(f => {
    const strip = t => (t.files || []).some(x => x.id === f.id) ? { ...t, files: t.files.filter(x => x.id !== f.id) } : t;
    setTasks(p => { const n = {}; Object.entries(p).forEach(([k, t]) => { n[k] = strip(t); }); return n; });
    setArch(x => ({ archived: Object.fromEntries(Object.entries(x.archived).map(([k, t]) => [k, strip(t)])), trash: Object.fromEntries(Object.entries(x.trash).map(([k, t]) => [k, strip(t)])) }));
    setLooseDocs(l => l.filter(x => x.id !== f.id));
    setSettings(st => ({ ...st, purgeFiles: [...(st.purgeFiles || []).filter(x => x.id !== f.id), f] }));
  }, []);
  useEffect(() => {
    if (!loaded || !archLoaded || WINDOW_LABEL !== 'main' || !(settings.purgeFiles || []).length) return;
    const used = id => [...Object.values(tasksRef.current), ...Object.values(archRef.current.archived), ...Object.values(archRef.current.trash)]
      .some(t => (t.files || []).some(x => x.id === id)) || looseDocs.some(x => x.id === id);
    settings.purgeFiles.forEach(f => { if (!used(f.id)) deleteDoc(f); });
    setSettings(st => ({ ...st, purgeFiles: [] }));
  }, [loaded, archLoaded]);

  // Merging: the documents in `ids` become one record. A task that had any of them keeps one copy, where the first one was.
  const replaceDocsEverywhere = useCallback((ids, merged) => {
    const up = t => {
      const fs = t.files || []; if (!fs.some(x => ids.includes(x.id))) return t;
      const out = []; let put = false;
      fs.forEach(x => { if (!ids.includes(x.id)) out.push(x); else if (!put) { out.push(merged); put = true; } });
      return { ...t, files: out };
    };
    setTasks(p => Object.fromEntries(Object.entries(p).map(([k, t]) => [k, up(t)])));
    setArch(x => ({ archived: Object.fromEntries(Object.entries(x.archived).map(([k, t]) => [k, up(t)])), trash: Object.fromEntries(Object.entries(x.trash).map(([k, t]) => [k, up(t)])) }));
    setLooseDocs(l => {
      const used = [...Object.values(tasksRef.current), ...Object.values(archRef.current.archived)].some(t => (t.files || []).some(x => ids.includes(x.id)));
      const rest = l.filter(x => !ids.includes(x.id));
      return used ? rest : [...rest, merged];
    });
  }, []);
  const updateDocEverywhere = useCallback((id, fn) => {
    const up = t => (t.files || []).some(x => x.id === id) ? { ...t, files: t.files.map(x => x.id === id ? fn(x) : x) } : t;
    setTasks(p => Object.fromEntries(Object.entries(p).map(([k, t]) => [k, up(t)])));
    setArch(x => ({ archived: Object.fromEntries(Object.entries(x.archived).map(([k, t]) => [k, up(t)])), trash: Object.fromEntries(Object.entries(x.trash).map(([k, t]) => [k, up(t)])) }));
    setLooseDocs(l => l.map(x => x.id === id ? fn(x) : x));
  }, []);
  return {
    updateDocEverywhere,
    undo, redo, canUndo: hist.current.past.length > 0 || !!hist.current.pending, canRedo: hist.current.future.length > 0,
    deleteDocEverywhere, replaceDocsEverywhere,
    tasks, saveMany, remove, rules, saveRules, projects: projects || [], saveProjects: setProjects, stages, saveStages: setStages,
    buckets, saveBuckets: setBuckets, labels: { ...LABEL_DEFAULTS, ...(WS_LABELS[ws] || {}), ...labels }, saveLabels: setLabels,
    settings, saveSettings: setSettings, looseDocs, saveLooseDocs: setLooseDocs,
    archived: arch.archived, trash: arch.trash, trashTasks, restoreTask, purgeTrash, loaded: loaded && archLoaded, damaged,
  };
}
