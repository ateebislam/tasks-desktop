/* The app shell. Read src/README.md first: it explains where everything lives.

   In this file: App (the main window: it owns the open page, the dialogs and every action that changes
   tasks, then hands them to the screens as props), the workspaces list, the work done for workspaces
   that aren't open, Root (decides between the main window, a task window and quick capture) and MainRoot.
   Screens are in features/, shared pieces in components/, logic in lib/ and hooks/. */
import { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { getCurrentWebview } from '@tauri-apps/api/webview';
import { open as openDialog } from '@tauri-apps/plugin-dialog';
import { emit, listen } from '@tauri-apps/api/event';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { register as registerShortcut, unregister as unregisterShortcut } from '@tauri-apps/plugin-global-shortcut';
import { toggleTheme } from './theme.js';
import { Toaster, toast as sonner } from './components/ui/sonner.jsx';
import { cloudLive, cloudStart, onCloudNotice, cloudFlush, cloudProfileLive, cloudPause, cloudResume, cloudForgetSyncState, cloudReadStore, cloudEditStore, cloudStatus, cloudLookAgain } from './cloud.js';
import { cn, IS_MAC, kb, MY, norm } from './lib/base.js';
import { I } from './components/icons.jsx';
import { Button, Input, Card, Kbd, MeContext, photoOf, Avatar, Empty, DropdownMenu, Popover, Checkbox, AlertDialog, Dialog, undoHook, toast } from './components/ui.jsx';
import { setMeNow, setPeopleMeta, setTeamMode, setNameClash } from './lib/people.js';
import { toISO, shortDate } from './lib/dates.js';
import { STATUSES, S, DEFAULT_PROJECTS, DEFAULT_RULES, normalizeRule, PROJECT_COLORS, platformIconMap, PIcon, autoColor, ruleIn, ruleOut, setStagesNow, LS_VIEW, newId, describeRule, BUCKET_STATUSES, BS, applyBucketStatuses, bucketStatus, fillBucket, joinedAt, joinedLate, isAddedLater, nTasks, bucketScope, STATUS_COLORS, GROUP_HEAD, NEW_COLOR, statusList, statusDef } from './lib/model.jsx';
import { setSavesFrozen, saveDialog, logWarn, persist, sleep, flushAll, SESSION_START, sessionData, lastHeartbeat, loadSession, saveSession, checkedWs, setBeforeQuit, WINDOW_LABEL, LABEL_DEFAULTS, WS_LABELS, ARCHIVE_DAYS_DEFAULT, TRASH_DAYS, storeFor, plural, stampTask, namedItem, closeStep, houseTurn } from './lib/store.js';
import { useTasks } from './hooks/useTasks.js';
import { queueNote } from './lib/notify.js';
import { useUpdater, UpdateCard } from './features/updater.jsx';
import { ThemeToggle, WindowControls, setHeadSlot } from './components/chrome.jsx';
import { readPrefs, accel, openCaptureWindow, captureListsKey, CaptureBox, QuickCaptureWindow, showShortcut } from './features/capture.jsx';
import { SettingsDialog } from './features/settings.jsx';
import { IdleDialog, PausedTimersDialog } from './features/timer-dialogs.jsx';
import { openTaskWindow, useProfile, taskIn, taskOut, tasksIn, timerHere, elapsed, Elapsed, stopT, stopAt, fmtShort, fmt, dayDiff, due, dueCls } from './lib/tasks.jsx';
import { MAX_FILE, ALLOWED, extOf, importDoc, downloadFile, deleteDoc, fileInfos, pickFiles, PreviewDialog, AddDocsDialog, versionCount } from './features/documents/files.jsx';
import { DSt, docStatus, MergeDocsDialog, DocumentsView, LinkDocsDialog } from './features/documents/DocumentsView.jsx';
import { PriorityPill, TABLE_COLS, DefPill, statusLabel, lockText } from './components/task-bits.jsx';
import { CellEditor } from './features/tasks/CellEditor.jsx';
import { StatusesDialog } from './features/tasks/StatusesDialog.jsx';
import { TaskSheet, TimeSummary } from './features/tasks/TaskSheet.jsx';
import { AutomationsDialog } from './features/automations/AutomationsDialog.jsx';
import { NameDialog, PlatformsDialog } from './features/platforms.jsx';
import { roleGroup, greetingFor, bucketsInProgress, OverviewView, HomeView } from './features/home.jsx';
import { BucketDialog, BucketStatusesDialog, ScopeMenu } from './features/buckets/dialogs.jsx';
import { PageTitle, FilterTabs } from './components/page.jsx';
import { BucketsView } from './features/buckets/BucketsView.jsx';
import { GROUP_OPTIONS, ListView, BoardView } from './features/tasks/ListBoard.jsx';
import { fmtHM, TimesheetView, AddTimeDialog } from './features/timesheet.jsx';
import { CommandPalette } from './features/CommandPalette.jsx';
import { ArchiveView, TrashView, CleanUpDialog } from './features/archive.jsx';
import { WeeklyReportView } from './features/report.jsx';
import { whatsNewSince, WhatsNewDialog } from './features/whats-new.jsx';
import { onlyPick, FilterMenu, readSorts, sortComparer, SortButton, FilterChips } from './features/tasks/filters-sort.jsx';
import { scanTimeRules, makeEngine } from './lib/automation-engine.js';
import { SignIn, Welcome, tourFor, TeamTour } from './features/onboarding.jsx';
import { DEFAULT_TEAMS, DEFAULT_ROLES, useTeam, teamNames, roleName, memberFor, isForMe, canDelete } from './lib/team.js';
import { DamagedStore, CloudNote, CloudDialog } from './features/cloud.jsx';
import { myZone, PersonHover, AccountMenu } from './features/profile.jsx';
import { useLock, useLockFromMain, LockScreen, OtherWindowLock } from './features/lock.jsx';

function App({ prof, standaloneId, ws = 'product', workspaces = [], onSwitchWorkspace = () => {}, onRenameWorkspace = () => {}, openOnLoad = null,
  teamsList = DEFAULT_TEAMS, rolesList = DEFAULT_ROLES, onSaveTeams = () => {}, onSaveRoles = () => {}, onReplayTour = () => {} }) {
  const me = prof.data.user;
  const team = useTeam();
  const canAdmin = !team.on || team.admin;
  const canAdminRef = useRef(canAdmin); canAdminRef.current = canAdmin;
  // Statuses, buckets, platforms, automations, column names and team settings: Owner and Admins only (0.20).
  const denied = () => toast('That one’s for admins', 'Only the Owner and Admins can change team settings. Ask one of them if it needs a tweak.');
  const guard = f => (...a) => { if (!canAdminRef.current) { denied(); return; } return f(...a); };
  const {
    tasks, saveMany, remove, rules: storedRules, saveRules: storeRules0, projects: storedProjects, saveProjects: saveProjects0, stages, saveStages: saveStages0, loaded,
    buckets: storedBuckets, saveBuckets: saveBuckets0, labels, saveLabels: saveLabels0, settings, saveSettings, looseDocs, saveLooseDocs,
    archived, trash, trashTasks: trashTasks0, restoreTask, purgeTrash, deleteDocEverywhere, updateDocEverywhere, replaceDocsEverywhere, undo, redo, damaged,
  } = useTasks(ws);
  const storeRules = guard(storeRules0), saveProjects = guard(saveProjects0), saveStages = guard(saveStages0), saveBuckets = guard(saveBuckets0), saveLabels = guard(saveLabels0);
  const saveTeamSettings = guard(saveSettings);
  // Members delete only tasks they made; the Owner and Admins can delete any.
  const trashTasks = ids => {
    const all0 = { ...tasksRef.current, ...archived };
    const ok = ids.filter(id => canDelete(all0[id], team));
    if (ok.length < ids.length) toast(ok.length ? `${ids.length - ok.length} of those aren’t yours to delete` : 'That one isn’t yours to delete', 'You can delete tasks you made. The Owner and Admins can delete any task.');
    if (ok.length) trashTasks0(ok);
  };
  const askDelete = id => { const t = tasksRef.current[id]; if (!canDelete(t, team)) { toast('That one isn’t yours to delete', 'You can delete tasks you made. The Owner and Admins can delete any task.'); return; } setConfirmId(id); };
  applyBucketStatuses(settings.bucketStatuses);
  setStagesNow(stages);
  // Automations as this version reads them (see ruleIn / ruleOut); saved back in a form older PCs skip safely.
  const rules = useMemo(() => (storedRules || []).map(ruleIn), [storedRules]);
  const saveRules = list => storeRules(list.map(ruleOut));
  const teamRef = useRef(team); teamRef.current = team;
  const doUndo = () => { if (undo()) toast('Undone'); else toast('Nothing to undo'); };
  const doRedo = () => { if (redo()) toast('Redone'); else toast('Nothing to redo'); };
  undoHook.current = undo;
  // Ctrl+Z undoes, Ctrl+Shift+Z or Ctrl+Y redoes (text fields keep their own undo while you type).
  const undoKeys = useRef(null); undoKeys.current = { doUndo, doRedo };
  useEffect(() => {
    const k = e => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
      const el = document.activeElement;
      if (el && (/^(INPUT|TEXTAREA)$/.test(el.tagName) || el.isContentEditable)) return;
      const key = e.key.toLowerCase();
      if (key === 'z' && !e.shiftKey) { e.preventDefault(); undoKeys.current.doUndo(); }
      else if ((key === 'z' && e.shiftKey) || key === 'y') { e.preventDefault(); undoKeys.current.doRedo(); }
    };
    document.addEventListener('keydown', k);
    return () => document.removeEventListener('keydown', k);
  }, []);
  const wsName = (workspaces.find(w => w.id === ws) || {}).name || 'Product';
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [prefs, setPrefs] = useState(readPrefs);
  const savePrefs = p => setPrefs(x => { const n = { ...x, ...p }; try { localStorage.setItem('tasks-prefs', JSON.stringify(n)); } catch (e) {} return n; });
  /* Notifications are personal in a team (0.20): yours live on this PC, start from the team's old ones,
     and only cover your tasks and your teams' tasks. The team's own notify automations are set aside. */
  const isNote = r => r.action === 'notify' && r.scope !== 'bucket';
  const notifyKey = 'notify-' + ws;
  useEffect(() => {
    if (team.on && !Array.isArray(prefs[notifyKey]) && rules.length) savePrefs({ [notifyKey]: rules.filter(isNote).map(r => ({ ...r, id: 'pn-' + r.id })) });
  }, [team.on, rules.length]);
  const myNotes = useMemo(() => (team.on ? (prefs[notifyKey] || []) : null), [team.on, prefs[notifyKey]]);
  const teamTaskCounts = useMemo(() => { const c = {}; Object.values(tasks).forEach(t => (t.teams || []).forEach(x => { c[x] = (c[x] || 0) + 1; })); return c; }, [tasks]);
  const runRules = useMemo(() => team.on ? [...rules.filter(r => !isNote(r)), ...(myNotes || []).map(r => ({ ...normalizeRule(r), personal: true }))] : rules, [rules, team.on, myNotes]);
  const [quickAdd, setQuickAdd] = useState(false);
  const [shortcutError, setShortcutError] = useState('');
  const [addTime, setAddTime] = useState(null);
  const [idle, setIdle] = useState(null);
  const [cellEdit, setCellEdit] = useState(null); // { id, field, el }
  const [renaming, setRenaming] = useState(null);
  const [statusesOpen, setStatusesOpen] = useState(false);
  const up = useUpdater();
  // Update available: the bottom-left snackbar, shown through its own Sonner toaster. It stays until you act on it.
  const upRef = useRef(up); upRef.current = up;
  useEffect(() => {
    if (!up.update) { sonner.dismiss('update'); return; }
    sonner.custom(() => <UpdateCard up={upRef.current} />, { id: 'update', toasterId: 'update', duration: Infinity, dismissible: false });
  }, [up.update, up.progress]);
  // What's new: opens once after an update. A brand-new install starts from the current version.
  const [whatsNew, setWhatsNew] = useState(null);
  useEffect(() => {
    if (standaloneId || !up.version || !loaded) return;
    let seen = null; try { seen = localStorage.getItem('tasks-seen-version'); } catch (e) {}
    try { localStorage.setItem('tasks-seen-version', up.version); } catch (e) {}
    if (seen === up.version) return;
    // No record: either a new install (no tasks yet, nothing to show) or an update from before 0.19.5.
    const items = seen ? whatsNewSince(seen, up.version) : Object.keys(tasks).length ? whatsNewSince('0.19.0', up.version) : [];
    if (items.length) setWhatsNew(items);
  }, [up.version, loaded]);
  const openWhatsNew = () => setWhatsNew(whatsNewSince('0.19.0', up.version || '9.9.9'));
  const savedView = useMemo(() => { try { return JSON.parse(localStorage.getItem(LS_VIEW)) || {}; } catch (e) { return {}; } }, []);
  // 0.19.14: bucket and platform filters are lists (empty = any). An older saved single platform still loads.
  const [projectFilter, setProjectFilter] = useState(() => { const v = savedView.projectFilter; return Array.isArray(v) ? v : v && v !== 'all' ? [v] : []; });
  // The app opens on Home.
  const [view, setView] = useState(standaloneId ? 'tasks' : 'home');
  const [bucketFocus, setBucketFocus] = useState(null);
  useEffect(() => { if (view !== 'projects') setBucketFocus(null); }, [view]);
  const [projectDelete, setProjectDelete] = useState(null);
  const [showSummary, setShowSummary] = useState(!!savedView.showSummary);
  const [query, setQuery] = useState('');
  const [rulesOpen, setRulesOpen] = useState(false);
  const searchRef = useRef(null);
  const [, setNow] = useState(0);
  const [filter, setFilter] = useState('open'); // the app always starts on Open
  const [sorts, setSorts] = useState(() => readSorts(savedView));
  // sortBy is still written so an older version opening this PC's settings keeps the main sort.
  useEffect(() => { try { localStorage.setItem(LS_VIEW, JSON.stringify({ projectFilter, sortBy: sorts[0].key, sorts, showSummary, view })); } catch (e) {} }, [projectFilter, sorts, showSummary, view]);
  const [quick, setQuick] = useState('');
  const [sheet, setSheet] = useState(standaloneId ? { open: true, id: standaloneId } : { open: false, id: null });
  const [openMode, setOpenMode] = useState(() => { try { const m = localStorage.getItem('tasks-open-mode'); return m && m !== 'tab' ? m : 'side'; } catch (e) { return 'side'; } });
  const chooseMode = m => { setOpenMode(m); try { localStorage.setItem('tasks-open-mode', m); } catch (e) {} };
  // The tab system was removed: everything stays on the main window, and a task opens in the panel you chose.
  // A Ctrl+click or middle-click that used to open a tab now just opens the task. Old saved tabs are cleared.
  useEffect(() => { try { localStorage.removeItem('tasks-tabs'); localStorage.removeItem('tasks-tabs-' + ws); } catch (e) {} }, []);
  // Opens a task the way you chose: side panel, centered or full screen.
  const openTask = id => setSheet({ open: true, id });
  const [confirmId, setConfirmId] = useState(null);
  const storageOk = true;
  const [cloudOpen, setCloudOpen] = useState(false);
  // Sidebar: a slim rail that opens over the page on hover. Pinning keeps it open (remembered on this PC only).
  const [railPinned, setRailPinned] = useState(() => { try { return localStorage.getItem('tasks-rail-pinned') === '1'; } catch (e) { return false; } });
  const [railHover, setRailHover] = useState(false);
  const railTimer = useRef(null);
  const railOpen = railPinned || railHover;
  const railEnter = () => { clearTimeout(railTimer.current); railTimer.current = setTimeout(() => setRailHover(true), 120); };
  const railLeave = () => { clearTimeout(railTimer.current); setRailHover(false); };
  const toggleRailPin = () => setRailPinned(p => { const n = !p; try { localStorage.setItem('tasks-rail-pinned', n ? '1' : '0'); } catch (e) {} if (!n) setRailHover(false); return n; });
  const [restoreSrc, setRestoreSrc] = useState(null);
  const [dragOver, setDragOver] = useState(false);
  const [dropHint, setDropHint] = useState(null); // what a drop on the Documents page would do (0.22.0)
  const sheetDrop = useRef(null);
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState(null);
  const [addDocs, setAddDocs] = useState({ open: false, files: [] });
  const tasksRef = useRef(tasks); tasksRef.current = tasks;

  const all = useMemo(() => Object.values(tasks).map(t => ({ createdAt: Date.now(), ...t, status: S[t.status] ? t.status : 'todo' })), [tasks]);
  const runs = all.filter(t => t.timerStartedAt).sort((a, b) => a.timerStartedAt - b.timerStartedAt), running = runs[0];
  // Totals (today, this week, buckets) refresh once a minute while a timer runs; the clocks themselves tick in <Elapsed> (0.20.3).
  useEffect(() => { if (!running) return; const i = setInterval(() => setNow(Date.now()), 60000); return () => clearInterval(i); }, [!!running]);

  // In a team, people are the members (typed names from before stay until they're linked to someone).
  setTeamMode(team.on);
  setNameClash(useMemo(() => { const seen = new Set(), twice = new Set(); team.members.forEach(m => { const n = norm(m.name); if (seen.has(n)) twice.add(n); seen.add(n); }); return twice; }, [team.members]));
  setPeopleMeta(useMemo(() => Object.fromEntries(team.members.map(m => [m.name, [roleName(m.role, rolesList), ...teamNames(m.teams, teamsList), m.email].filter(Boolean).join(' · ')])), [team.members, rolesList, teamsList]));
  const people = useMemo(() => team.on
    ? [...new Set([...team.members.map(m => m.name), ...all.map(t => (t.assignee || '').trim()).filter(n => n && !memberFor(n, team.members))].filter(Boolean))].sort((a, b) => a.localeCompare(b))
    : [...new Set([me.name, ...all.map(t => (t.assignee || '').trim())].filter(Boolean))].sort((a, b) => a.localeCompare(b)), [all, me.name, team.on, team.members]);
  // Managed projects, plus any project name still used by a task or automation.
  const projectList = useMemo(() => {
    const list = storedProjects.map(namedItem).filter(Boolean);
    const have = new Set(list.map(p => norm(p.name)));
    const extra = [...(storedProjects.length || ws !== 'product' ? [] : DEFAULT_PROJECTS), ...all.map(t => t.project), ...rules.flatMap(r => [r.project, (r.action === 'copy' || r.action === 'move') ? r.target : ''])];
    extra.map(x => (x || '').trim()).filter(Boolean).forEach(name => {
      if (!have.has(norm(name))) { have.add(norm(name)); list.push({ id: 'auto-' + norm(name), name, color: autoColor(name) }); }
    });
    return list.sort((a, b) => a.name.localeCompare(b.name));
  }, [storedProjects, all, rules]);
  platformIconMap.current = Object.fromEntries(projectList.filter(p => p.icon).map(p => [norm(p.name), p.icon]));
  const projects = useMemo(() => projectList.map(p => p.name), [projectList]);
  const colorOf = name => PROJECT_COLORS[(projectList.find(p => norm(p.name) === norm(name)) || {}).color || autoColor(name)] || PROJECT_COLORS.slate;
  // Renames or creates a platform. Used by the rename window and by the in-place rename in Manage platforms.
  const writeProject = (old, { name, color, icon }) => {
    const list = projectList.filter(p => !old || norm(p.name) !== norm(old.name));
    const next = { ...(old || {}), id: old ? old.id : 'p-' + newId(), name, color: color || (old && old.color) || autoColor(name) };
    if (icon !== undefined) { if (icon) next.icon = icon; else delete next.icon; } // null puts the folder back
    saveProjects([...list, next]);
    if (old && old.name !== name) {
      const moved = Object.values(tasksRef.current).filter(t => norm(t.project) === norm(old.name)).map(t => ({ ...t, project: name }));
      if (moved.length) saveMany(moved);
      saveRules(rules.map(r => ({ ...r,
        project: norm(r.project) === norm(old.name) ? name : r.project,
        target: (r.action === 'copy' || r.action === 'move' || r.action === 'create') && norm(r.target) === norm(old.name) ? name : r.target })));
      setProjectFilter(f => f.map(x => x === old.name ? name : x));
    }
    if (icon === undefined) toast(old ? `${labels.platform} renamed` : `${labels.platform} created`, name);
  };
  const deleteProject = () => {
    const p = projectDelete; setProjectDelete(null);
    const n = norm(p.name);
    const moved = Object.values(tasksRef.current).filter(t => norm(t.project) === n).map(t => ({ ...t, project: '' }));
    if (moved.length) saveMany(moved);
    saveRules(rules.filter(r => norm(r.project) !== n && !((r.action === 'copy' || r.action === 'move') && norm(r.target) === n))
      .map(r => (r.action === 'create' && norm(r.target) === n ? { ...r, target: '' } : r)));
    saveProjects(projectList.filter(x => norm(x.name) !== n));
    setProjectFilter(f => f.filter(x => x !== p.name));
    toast(`${labels.platform} deleted`, p.name, { undo: true });
  };
  const ensureProject = name => {
    if (!name || projectList.some(p => norm(p.name) === norm(name))) return;
    saveProjects([...projectList, { id: 'p-' + newId(), name, color: autoColor(name) }]);
    toast(`${labels.platform} created`, name);
  };
  const addStage = (name, group) => {
    const found = stages.find(x => norm(x.name) === norm(name) && x.group === group);
    if (found) return found.id;
    const id = 'st-' + newId();
    const all = statusList(stages).map(({ builtin, ...x }) => x);
    const at = all.map(x => x.group).lastIndexOf(group) + 1;
    saveStages([...all.slice(0, at), { id, name, group, color: NEW_COLOR[group] }, ...all.slice(at)]);
    toast('Status created', `${name} (${GROUP_HEAD[group]})`);
    return id;
  };
  const deleteStage = id => {
    const sg = stages.find(x => x.id === id);
    saveStages(stages.filter(x => x.id !== id));
    if (sg) toast('Status deleted', `Tasks with “${sg.name}” now show ${S[sg.group].label}.`);
  };
  // Buckets (what the work is for): one per task, managed on the Buckets page.
  const bucketList = useMemo(() => {
    const list = storedBuckets.map(namedItem).filter(Boolean);
    const have = new Set(list.map(b => norm(b.name)));
    all.forEach(t => { const n = (t.bucket || '').trim(); if (n && !have.has(norm(n))) { have.add(norm(n)); list.push({ id: 'auto-' + norm(n), name: n }); } });
    return list.sort((a, b) => a.name.localeCompare(b.name));
  }, [storedBuckets, all]);
  const bucketNames = useMemo(() => bucketList.map(b => b.name), [bucketList]);
  // Role-based Home (0.22.3): the Product Owner and Project Manager (Management roles) see the buckets in progress
  // and an overview; everyone gets a greeting for their role and the time of day.
  const myRoleGroup = roleGroup(team.on ? team.me && team.me.role : me && me.role, rolesList);
  const isManager = myRoleGroup === 'Management';
  const homeGreeting = greetingFor((team.on && team.me && team.me.name) || (me && me.name), myRoleGroup);
  const bucketInfo = useMemo(() => {
    const m = {};
    bucketList.forEach(b => { m[norm(b.name)] = { name: b.name, description: b.description || '', status: bucketStatus(b), open: 0 }; });
    all.forEach(t => { const x = m[norm(t.bucket)]; if (x && t.status !== 'done') x.open++; });
    return m;
  }, [bucketList, all]);
  const [bucketFilter, setBucketFilter] = useState([]);
  const [dueFilter, setDueFilter] = useState('');
  // "Tasks for me" (0.20): 'me', 'all', or 'team:<id>'. Remembered on this PC.
  const [scope, setScope0] = useState(() => { try { return localStorage.getItem('tasks-scope') || 'me'; } catch (e) { return 'me'; } });
  const setScope = v => { setScope0(v); try { localStorage.setItem('tasks-scope', v); } catch (e) {} };
  const inScope = t => !team.on || scope === 'all' || (scope.startsWith('team:') ? (t.teams || []).includes(scope.slice(5)) : isForMe(t, team));
  useEffect(() => {
    if (!team.on) return;
    const k = e => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey) return;
      if (e.key === '1' || e.key === '2') { e.preventDefault(); setScope(e.key === '1' ? 'me' : 'all'); setView('tasks'); }
    };
    document.addEventListener('keydown', k);
    return () => document.removeEventListener('keydown', k);
  }, [team.on]);
  const [cleanUpOpen, setCleanUpOpen] = useState(false);
  const COLS_KEY = 'tasks-cols-' + ws;
  // Column widths, hidden columns and (0.19.14) column order are kept on this PC, like before.
  const [cols, setCols] = useState(() => { try { const v = JSON.parse(localStorage.getItem(COLS_KEY)); return { widths: (v && v.widths) || {}, hidden: (v && v.hidden) || [], order: (v && v.order) || [] }; } catch (e) { return { widths: {}, hidden: [], order: [] }; } });
  useEffect(() => { try { localStorage.setItem(COLS_KEY, JSON.stringify(cols)); } catch (e) {} }, [cols]);
  // Task always comes first; the rest follow the saved order, and any column not in it yet goes at the end.
  const movableKeys = (() => { const all = TABLE_COLS.filter(c => c.key !== 'task').map(c => c.key); return [...(cols.order || []).filter(k => all.includes(k)), ...all.filter(k => !(cols.order || []).includes(k))]; })();
  const orderedCols = [TABLE_COLS[0], ...movableKeys.map(k => TABLE_COLS.find(c => c.key === k))];
  const visibleCols = orderedCols.filter(c => c.key === 'task' || !cols.hidden.includes(c.key));
  const colW = c => cols.widths[c.key] || c.w;
  const setColWidth = (key, w) => setCols(c => { const widths = { ...c.widths }; if (w == null) delete widths[key]; else widths[key] = w; return { ...c, widths }; });
  const hideCol = (key, hide) => setCols(c => ({ ...c, hidden: hide ? [...new Set([...c.hidden, key])] : c.hidden.filter(k => k !== key) }));
  // Drag the line between two headings to resize a column; double-click it to reset.
  const startResize = (e, c) => {
    e.preventDefault(); e.stopPropagation();
    const x0 = e.clientX, w0 = colW(c);
    const move = ev => setColWidth(c.key, Math.max(c.min, Math.round(w0 + ev.clientX - x0)));
    const up = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); document.body.style.cursor = ''; };
    document.body.style.cursor = 'col-resize';
    window.addEventListener('pointermove', move); window.addEventListener('pointerup', up);
  };
  /* Rearrange columns (0.19.14): drag a heading left or right; a line shows where it will land.
     A press without a drag still opens the heading's menu, which also has Move left / Move right. */
  const tableWrap = useRef(null);
  const [colDrag, setColDrag] = useState(null); // { key, label, x, y, line, at }
  const [movedCol, setMovedCol] = useState(null);
  const moveColTo = (key, at) => setCols(c => {
    // `at` is the place among the visible movable columns; hidden ones keep their spots.
    const vis = movableKeys.filter(k => !c.hidden.includes(k) && k !== key);
    const before = vis[at];
    const rest = movableKeys.filter(k => k !== key);
    const i = before ? rest.indexOf(before) : rest.length;
    return { ...c, order: [...rest.slice(0, i), key, ...rest.slice(i)] };
  });
  const flashMoved = key => { setMovedCol(key); setTimeout(() => setMovedCol(m => (m === key ? null : m)), 450); };
  const nudgeCol = (key, dir) => {
    const vis = movableKeys.filter(k => !cols.hidden.includes(k));
    const i = vis.indexOf(key), j = i + dir;
    if (i < 0 || j < 0 || j >= vis.length) return;
    moveColTo(key, j); flashMoved(key);
  };
  const startColDrag = (e, c) => {
    if (c.key === 'task' || e.button !== 0 || !tableWrap.current) return;
    const x0 = e.clientX, y0 = e.clientY;
    let on = false, at = null;
    const wrap = tableWrap.current;
    const heads = () => [...wrap.querySelectorAll('th[data-col]')].filter(th => th.dataset.col !== 'task');
    const move = ev => {
      if (!on) { if (Math.abs(ev.clientX - x0) < 5 && Math.abs(ev.clientY - y0) < 5) return; on = true; document.body.style.cursor = 'grabbing'; }
      const ths = heads(), wr = wrap.getBoundingClientRect();
      const others = ths.filter(th => th.dataset.col !== c.key);
      at = others.filter(th => { const r = th.getBoundingClientRect(); return ev.clientX > r.left + r.width / 2; }).length;
      // The line sits on the edge between the two columns it will land between.
      const edge = at < others.length ? others[at].getBoundingClientRect().left : others.length ? others[others.length - 1].getBoundingClientRect().right : ths[0].getBoundingClientRect().left;
      setColDrag({ key: c.key, label: labels[c.key], x: ev.clientX, y: ev.clientY, line: edge - wr.left + wrap.scrollLeft, at });
    };
    const end = () => {
      window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', cancel); window.removeEventListener('keydown', esc, true);
      document.body.style.cursor = '';
    };
    // Esc, or the pointer being taken away (e.g. the window losing focus), drops the drag without moving anything.
    // Swallows the click that ends a drag, so the heading's menu doesn't open.
    const swallowClick = () => {
      const stop = ev => { ev.stopPropagation(); ev.preventDefault(); };
      window.addEventListener('click', stop, true); setTimeout(() => window.removeEventListener('click', stop, true), 0);
    };
    const cancel = () => { end(); setColDrag(null); };
    const esc = ev => {
      if (ev.key !== 'Escape' || !on) return;
      ev.stopPropagation(); cancel();
      window.addEventListener('pointerup', swallowClick, { once: true }); // the mouse button is still down
    };
    const up = () => {
      end();
      if (!on) return;
      swallowClick();
      setColDrag(null);
      if (at != null) { moveColTo(c.key, at); flashMoved(c.key); }
    };
    window.addEventListener('pointermove', move); window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', cancel); window.addEventListener('keydown', esc, true);
  };
  const VM_KEY = 'tasks-view-mode-' + ws, GB_KEY = 'tasks-group-by-' + ws;
  const [viewMode, setViewMode] = useState(() => { try { return localStorage.getItem(VM_KEY) || 'table'; } catch (e) { return 'table'; } });
  const [groupBy, setGroupBy] = useState(() => { try { return localStorage.getItem(GB_KEY) || 'project'; } catch (e) { return 'project'; } });
  useEffect(() => { try { localStorage.setItem(VM_KEY, viewMode); localStorage.setItem(GB_KEY, groupBy); } catch (e) {} }, [viewMode, groupBy]);
  const openFromView = id => openTask(id);
  const moveToColumn = (id, colId) => {
    const d = statusList(stages).find(x => x.id === colId); if (!d) return;
    const t = tasksRef.current[id]; if (!t || statusDef(t, stages).id === colId) return;
    updateTask(id, { status: d.group, stage: d.builtin ? '' : d.id });
  };
  const [purgeConfirm, setPurgeConfirm] = useState(null);
  const [bucketEdit, setBucketEdit] = useState(null);
  const [bucketDelete, setBucketDelete] = useState(null);
  const [platformsOpen, setPlatformsOpen] = useState(false);
  const [labelEdit, setLabelEdit] = useState(null); // a column key
  const [wsRename, setWsRename] = useState(false);
  const ensureBucket = name => {
    if (!name || bucketList.some(b => norm(b.name) === norm(name))) return;
    saveBuckets([...bucketList, { id: 'b-' + newId(), name, description: '', status: BUCKET_STATUSES[0].id, createdAt: Date.now() }]);
    toast(`${labels.bucket} created`, name);
  };
  // Bucket automations whose status a bucket has just reached, and that haven't run for it yet.
  const pendingHandoffs = (b, status) => rules.filter(r => r.enabled && r.scope === 'bucket' && r.status === status && !(b.fired || {})[r.id]);
  // Moving a bucket to a status runs its bucket automations: each creates one task in the bucket, once.
  const handoff = (b, status) => {
    const fired = { ...(b.fired || {}) }, made = [];
    pendingHandoffs(b, status).forEach(r => {
      let deadline = '';
      if (r.days && r.days !== 'none') { const d = new Date(); d.setDate(d.getDate() + Number(r.days)); deadline = toISO(d); }
      const auto = automate({
        id: newId(), title: fillBucket(r.title, b), description: b.description || '', status: 'todo', assignee: r.assignee || '', deadline, priority: 'normal', checklist: [],
        project: r.target || '', bucket: b.name, createdAt: Date.now(), timeSpent: 0, timerStartedAt: null, generatedBy: r.id,
      }, null);
      made.push(auto.task, ...auto.created, ...auto.others); fired[r.id] = auto.task.id;
    });
    made.push(...bucketTaskRules(b, status));
    return { fired, made };
  };
  const bucketRecord = (old, patch) => ({ ...(old || {}), ...patch, id: old && !String(old.id).startsWith('auto-') ? old.id : 'b-' + newId() });
  const setBucketStatus = (name, status) => {
    const b = bucketList.find(x => norm(x.name) === norm(name)); if (!b || bucketStatus(b) === status) return;
    const { fired, made } = handoff(b, status);
    saveBuckets([...bucketList.filter(x => x !== b), bucketRecord(b, { status, fired })]);
    if (made.length) saveMany(made);
    toast(`${b.name}: ${BS[status].label}`, made.length ? `${made.length === 1 ? `“${made[0].title}” was` : `${made.length} tasks were`} created.` : undefined, { undo: true });
  };
  // Timeline: set (or clear) a bucket's planned start and end dates.
  // From the Scope section's suggestion: the move is logged against the original end like any other.
  const moveBucketEnd = (b, end) => {
    const cur = bucketList.find(x => norm(x.name) === norm(b.name)); if (!cur || !end || cur.end === end) return;
    const from = cur.end;
    saveBuckets([...bucketList.filter(x => x !== cur), bucketRecord(cur, { end })]);
    toast(`${cur.name} now ends ${shortDate(end)}`, `Moved from ${shortDate(from)} for the added tasks.`, { undo: true });
  };
  const planBucket = (name, start, end) => {
    const b = bucketList.find(x => norm(x.name) === norm(name)); if (!b || (b.start === start && b.end === end)) return;
    saveBuckets([...bucketList.filter(x => x !== b), bucketRecord(b, { start, end })]);
  };
  const saveBucket = ({ name, description, status, start, end, baseEnd }) => {
    const old = bucketEdit && bucketEdit.bucket;
    const list = bucketList.filter(b => !old || norm(b.name) !== norm(old.name));
    const base = old ? { ...old, name, description, start, end, ...(baseEnd && old.baseEnd ? { baseEnd } : {}) } : { name, description, start, end, createdAt: Date.now() };
    const moving = !old || bucketStatus(old) !== status;
    const { fired, made } = moving ? handoff(base, status) : { fired: base.fired, made: [] };
    saveBuckets([...list, bucketRecord(old, { ...base, status, ...(fired ? { fired } : {}) })]);
    if (old && old.name !== name) {
      const moved = Object.values(tasksRef.current).filter(t => norm(t.bucket) === norm(old.name)).map(t => ({ ...t, bucket: name, bucketJoin: { name: norm(name), at: joinedAt(t) } }));
      if (moved.length) saveMany(moved);
      setBucketFilter(f => f.map(x => x === old.name ? name : x));
    }
    if (made.length) saveMany(made);
    setBucketEdit(null);
    toast(old ? `${labels.bucket} saved` : `${labels.bucket} created`, made.length ? `${name}. ${made.length} ${made.length === 1 ? 'task' : 'tasks'} created.` : name);
  };
  // Scope tracking: when a bucket's start day arrives, its end date becomes the original end, and every
  // later change of the end is logged (changes within 10 minutes of each other count as one move).
  // A bucket moved to start in the future again is back in planning, so its record starts over.
  const [dayKey, setDayKey] = useState(() => toISO(new Date()));
  useEffect(() => { const i = setInterval(() => setDayKey(toISO(new Date())), 600000); return () => clearInterval(i); }, []);
  const scopeTasks = useMemo(() => [...all, ...Object.values(archived)], [all, archived]);
  const scopeRef = useRef(scopeTasks); scopeRef.current = scopeTasks;
  useEffect(() => {
    if (!loaded || standaloneId) return;
    const now = Date.now(); let changed = false;
    const next = storedBuckets.map(b => {
      if (!b.start || !b.end) return b;
      if (b.start > dayKey) {
        if (!b.baseEnd) return b;
        changed = true; const { baseEnd, baseAt, trackedEnd, moves, ...rest } = b; return rest;
      }
      if (!b.baseEnd) { changed = true; return { ...b, baseEnd: b.end, baseAt: now, trackedEnd: b.end }; }
      if (b.trackedEnd === b.end) return b;
      changed = true;
      const moves = [...(b.moves || [])], last = moves[moves.length - 1];
      if (last && now - last.at < 600000) { moves[moves.length - 1] = { ...last, to: b.end, at: now }; if (b.end === last.from) moves.pop(); }
      else moves.push({ at: now, from: b.trackedEnd || b.baseEnd, to: b.end, added: scopeRef.current.filter(t => norm(t.bucket) === norm(b.name) && isAddedLater(t, b)).length });
      return { ...b, trackedEnd: b.end, moves };
    });
    if (changed && canAdminRef.current) saveBuckets0(next);
  }, [storedBuckets, loaded, dayKey]);
  // A heads-up when a task is added to a bucket that has already started.
  const lateSeen = useRef(null);
  useEffect(() => {
    if (!loaded || standaloneId) return;
    const bm = Object.fromEntries(bucketList.map(b => [norm(b.name), b]));
    const ids = new Set(all.filter(t => (t.title || '').trim() && t.bucket && joinedLate(t, bm[norm(t.bucket)])).map(t => t.id));
    const prev = lateSeen.current; lateSeen.current = ids;
    if (!prev) return;
    const fresh = all.find(t => ids.has(t.id) && !prev.has(t.id) && Date.now() - joinedAt(t) < 120000 && t.addedReason !== 'planned');
    if (!fresh) return;
    const b = bm[norm(fresh.bucket)], sc = bucketScope(b, scopeRef.current);
    toast(`Added after ${b.name} started`, sc && sc.warn ? sc.warn : `${sc ? nTasks(sc.added.length) : 'This task'} added since it started. Open the task to say why: bug, change request or missed requirement.`);
  }, [all, bucketList, loaded]);
  const setAddedReason = (id, reason) => {
    const t = tasksRef.current[id]; if (!t) return;
    const n = { ...t }; if (reason) n.addedReason = reason; else delete n.addedReason;
    saveMany([n]);
  };
  // When the last open task in a bucket is finished, offer to move the bucket to Ready for dev.
  const [readyAsk, setReadyAsk] = useState(null);
  const bucketCounts = useRef(null);
  useEffect(() => {
    if (!loaded || standaloneId) return;
    const counts = {};
    all.forEach(t => { const k = norm(t.bucket); if (!k) return; const c = counts[k] || (counts[k] = { open: 0, total: 0 }); c.total++; if (t.status !== 'done') c.open++; });
    const prev = bucketCounts.current; bucketCounts.current = counts;
    if (!prev) return;
    const hit = bucketList.find(b => {
      const c = counts[norm(b.name)], p = prev[norm(b.name)];
      // Only when a task was finished, not when the last open one was deleted.
      return c && p && c.open === 0 && p.open > 0 && c.total >= p.total && BS.ready && BUCKET_STATUSES.indexOf(BS[bucketStatus(b)]) < BUCKET_STATUSES.indexOf(BS.ready);
    });
    if (hit) setReadyAsk({ name: hit.name, total: counts[norm(hit.name)].total, handoffs: pendingHandoffs(hit, 'ready').length });
  }, [all, loaded]);
  const deleteBucket = () => {
    const b = bucketDelete; setBucketDelete(null);
    const moved = Object.values(tasksRef.current).filter(t => norm(t.bucket) === norm(b.name)).map(t => ({ ...t, bucket: '' }));
    if (moved.length) saveMany(moved);
    saveBuckets(bucketList.filter(x => norm(x.name) !== norm(b.name)));
    setBucketFilter(f => f.filter(x => x !== b.name));
    toast(`${labels.bucket} deleted`, b.name, { undo: true });
  };
  const openBucket = name => { setBucketFilter([name]); setFilter('all'); setView('tasks'); };
  // Bucket statuses can be edited. Buckets whose status is deleted move to the first one left.
  const [bucketStatusesOpen, setBucketStatusesOpen] = useState(false);
  const saveBucketStatuses = list => {
    const ids = new Set(list.map(x => x.id)), first = (list.find(x => x.id !== 'done') || list[0]).id;
    const moved = bucketList.filter(b => !ids.has(bucketStatus(b)));
    saveTeamSettings(x => ({ ...x, bucketStatuses: list }));
    if (moved.length) saveBuckets(bucketList.map(b => moved.includes(b) ? bucketRecord(b, { status: first }) : b));
    setBucketStatusesOpen(false);
    toast(`${labels.bucket} statuses saved`, moved.length ? `${moved.length} ${moved.length === 1 ? labels.bucket.toLowerCase() + ' moved' : plural(labels.bucket.toLowerCase()) + ' moved'} to ${list.find(x => x.id === first).label}.` : undefined, { undo: true });
  };
  // A bucket with a timeline sets the deadline of every task in it to the timeline's end date.
  // While the task stays in that bucket the deadline is locked; it moves with the timeline.
  const bucketEnds = useMemo(() => {
    const m = {};
    bucketList.forEach(b => { if (b.start && b.end) m[norm(b.name)] = { name: b.name, end: b.end }; });
    return m;
  }, [bucketList]);
  const bucketMap = useMemo(() => Object.fromEntries(bucketList.map(b => [norm(b.name), b])), [bucketList]);
  const deadlineLock = t => (t && t.bucket && bucketEnds[norm(t.bucket)]) || null;
  // A task follows the bucket's end unless you picked an earlier date while it was in this bucket
  // (deadlineCustom holds that bucket). A date after the end is pulled back to the end.
  const bucketDeadline = (t, l) => (t.deadlineCustom === norm(t.bucket) && t.deadline && t.deadline < l.end ? t.deadline : l.end);
  const fitDeadline = (t, v) => {
    const l = deadlineLock(t); if (!l) return { deadline: v };
    return !v || v >= l.end ? { deadline: l.end, deadlineCustom: null } : { deadline: v, deadlineCustom: norm(t.bucket) };
  };
  useEffect(() => {
    if (!loaded || standaloneId) return;
    const fix = Object.values(tasks).map(t => {
      const l = deadlineLock(t); if (!l) return null;
      const want = bucketDeadline(t, l), custom = want === l.end ? null : norm(t.bucket);
      if (t.deadline === want && (t.deadlineCustom || null) === custom) return null;
      return { ...t, deadline: want, deadlineCustom: custom, ...(t.deadline !== want ? { autoFired: {} } : {}) };
    }).filter(Boolean);
    if (fix.length) saveMany(fix);
  }, [bucketEnds, tasks, loaded]);
  const scoped = useMemo(() => {
    const q = norm(query);
    return all.filter(t => inScope(t) && (!projectFilter.length || projectFilter.some(v => v === 'none' ? !t.project : t.project === v))
      && (!bucketFilter.length || bucketFilter.some(v => v === 'none' ? !t.bucket : norm(t.bucket) === norm(v)))
      && (!q || [t.title, t.description, t.assignee, t.project, t.bucket, statusLabel(t, stages), ...(t.checklist || []).map(c => c.text), ...(t.files || []).map(f => f.name)].some(v => norm(v).includes(q))));
  }, [all, projectFilter, bucketFilter, query, scope, team.on, team.me, team.members]);
  // Counts beside each filter option: open tasks in this workspace.
  const filterCounts = useMemo(() => {
    const c = { bucket: {}, project: {}, due: {} };
    all.forEach(t => {
      if (t.status === 'done') return;
      const b = norm(t.bucket), p = norm(t.project);
      c.bucket[b] = (c.bucket[b] || 0) + 1; c.project[p] = (c.project[p] || 0) + 1;
      const k = !t.deadline ? 'none' : dayDiff(t.deadline) < 0 ? 'overdue' : dayDiff(t.deadline) < 7 ? 'week' : null;
      if (k) c.due[k] = (c.due[k] || 0) + 1;
    });
    return c;
  }, [all]);
  const filterCtx = { labels, buckets: bucketNames, projects, counts: filterCounts, bucketSel: bucketFilter, setBucketSel: setBucketFilter, projSel: projectFilter, setProjSel: setProjectFilter, due: dueFilter, setDue: setDueFilter };
  // Quick captures wait in the Inbox (inbox: true) and stay out of Open and the status tabs until accepted.
  const sorted = useMemo(() => scoped.filter(t => !t.inbox), [scoped]);
  const counts = useMemo(() => { const c = { all: scoped.length, inbox: scoped.length - sorted.length, open: sorted.filter(t => t.status !== 'done').length }; STATUSES.forEach(s => { c[s.id] = sorted.filter(t => t.status === s.id).length; }); return c; }, [scoped, sorted]);
  const inboxCount = useMemo(() => all.filter(t => t.inbox).length, [all]);
  const overview = useMemo(() => {
    const open = sorted.filter(t => t.status !== 'done');
    return {
      open: open.length,
      week: open.filter(t => t.deadline && dayDiff(t.deadline) >= 0 && dayDiff(t.deadline) < 7).length,
      overdue: open.filter(t => t.deadline && dayDiff(t.deadline) < 0).length,
    };
  }, [sorted]);

  const shown = useMemo(() => {
    // Each rule in turn, then the deadline and the newest as quiet tie-breakers.
    const tail = [{ key: 'deadline', desc: false }, { key: 'created', desc: false }].filter(t => !sorts.some(r => r.key === t.key));
    const by = sortComparer([...sorts, ...tail], stages);
    // While searching, look through every task (finished ones too, in any project).
    const q = norm(query);
    const base = q ? all.filter(t => [t.title, t.description, t.assignee, t.project, t.bucket, statusLabel(t, stages), ...(t.checklist || []).map(c => c.text), ...(t.files || []).map(f => f.name)].some(v => norm(v).includes(q)))
      : scoped.filter(t => filter === 'all' || (filter === 'inbox' ? t.inbox : !t.inbox && (filter === 'open' ? t.status !== 'done' : t.status === filter)))
        .filter(t => !dueFilter || (dueFilter === 'none' ? !t.deadline : t.deadline && t.status !== 'done' && (dueFilter === 'overdue' ? dayDiff(t.deadline) < 0 : dayDiff(t.deadline) >= 0 && dayDiff(t.deadline) < 7)));
    return base.sort((a, b) => {
      if (sorts[0].key !== 'status' && (a.status === 'done') !== (b.status === 'done')) return a.status === 'done' ? 1 : -1;
      return by(a, b);
    });
  }, [scoped, all, query, filter, sorts, stages, dueFilter]);
  // The table draws its rows a batch at a time (0.20.3): the first 150, then more as you scroll near
  // the end. A long list used to be drawn in full on every keystroke of a search, which made typing lag.
  const ROW_BATCH = 150;
  const [rowLimit, setRowLimit] = useState(ROW_BATCH);
  useEffect(() => { setRowLimit(ROW_BATCH); }, [query, filter, sorts, dueFilter, projectFilter, bucketFilter, scope, view, ws]);
  const moreRows = useRef(null);
  const hasMoreRows = shown.length > rowLimit;
  useEffect(() => {
    const el = moreRows.current;
    if (!el || !hasMoreRows || typeof IntersectionObserver === 'undefined') return;
    const io = new IntersectionObserver(es => { if (es.some(e => e.isIntersecting)) setRowLimit(l => l + ROW_BATCH); }, { rootMargin: '800px 0px' });
    io.observe(el);
    return () => io.disconnect();
  }, [hasMoreRows, rowLimit, view, viewMode]);

  // When a task moves into In progress, whatever was in progress before becomes Blocked by it.
  const blockOthers = (next, prev) => {
    if (!prefsRef.current.oneAtATime || next.status !== 'doing' || (prev && prev.status === 'doing')) return [];
    // In a team it only touches your own tasks (assigned to you, or unassigned ones you made).
    const tm = teamRef.current, mine = o => { if (!tm.on) return true; const m = memberFor(o.assignee, tm.members); return m ? m.id === tm.uid : !o.assignee && o.createdBy === tm.uid; };
    return Object.values(tasks).filter(o => o.id !== next.id && o.status === 'doing' && mine(o))
      .map(o => ({ ...stopT(o), status: 'blocked', blockedBy: next.id }));
  };
  const merge = list => Object.values(list.reduce((m, t) => { m[t.id] = { ...(m[t.id] || {}), ...t }; return m; }, {}));
  const notifyBlocked = (list, by) => {
    if (!list.length) return;
    toast(list.length === 1 ? `“${list[0].title}” is now blocked` : `${list.length} tasks are now blocked`, `Blocked by “${by.title}”`);
  };
  const { ruleMatches, sKey, condOk, runActions, automate } = makeEngine({
    rules: () => runRules, stages: () => stages, prefs: () => prefsRef.current, team: () => teamRef.current, tasks: () => tasksRef.current,
  });
  // "Its bucket moves to [status]": run those automations on every task in the bucket.
  const bucketTaskRules = (b, status) => {
    const list = runRules.filter(r => r.enabled && r.scope !== 'bucket' && r.trigger === 'bucket_moved' && (r.when || {}).bstatus === status);
    if (!list.length) return [];
    return Object.values(tasksRef.current).filter(t => !t.inbox && norm(t.bucket) === norm(b.name)).flatMap(t => {
      const fire = list.filter(r => ruleMatches(r, t) && condOk(r, t));
      if (!fire.length) return [];
      const res = runActions(t, fire, { noStart: !!prefsRef.current.oneAtATime });
      const sub = automate(res.task, t, { depth: 1 });
      return [sub.task, ...res.created, ...sub.created];
    });
  };
  // Returns true if it showed a message about the automation.
  const notifyAuto = auto => {
    (auto.notes || []).forEach(queueNote);
    if (auto.created.length) {
      toast(auto.created.length === 1 ? `Follow-up created in ${auto.created[0].project}` : `${auto.created.length} follow-up tasks created`, `“${auto.created[0].title}” is waiting in To do.`);
      return true;
    }
    const visible = auto.fired.filter(r => r.trigger !== 'created' && r.action !== 'notify');
    if (visible.length) { toast('Automation ran', describeRule(visible[0]) + '.'); return true; }
    return false;
  };
  // Time-based automations ("is due in", "becomes overdue", "has been in a status for", "timer runs longer than")
  // are checked when the app opens and every minute after. Each fires once per task: deadline ones again only
  // if you change the deadline, "has been in" again after the status changes, "timer runs longer" once per run.
  useEffect(() => {
    if (!loaded || standaloneId) return; // only the main window runs time-based automations
    let busy = false;
    const scan = async () => {
      if (busy) return;
      busy = true;
      let res;
      try { res = await scanTimeRules({ ruleMatches, condOk, sKey, runActions, automate }, runRules, () => tasksRef.current, prefsRef.current); }
      finally { busy = false; }
      const { quiet, updates, made, notes } = res;
      if (quiet.length) saveMany(quiet);
      if (updates.length) {
        saveMany([...updates, ...made]);
        notes.forEach(queueNote);
        if (!notes.length) toast(updates.length === 1 ? `Automation ran for “${updates[0].title}”` : `Automations ran for ${updates.length} tasks`, 'Because of their dates or timers.');
      }
    };
    scan();
    const i = setInterval(scan, 60000);
    return () => clearInterval(i);
  }, [loaded, runRules, stages]);
  // Changes made directly in the table go through the same rules as the task panel.
  const updateTask = (id, p) => {
    const t = tasksRef.current[id]; if (!t) return;
    let next = { ...t, ...p };
    if ('deadline' in p && deadlineLock(next)) next = { ...next, ...fitDeadline(next, p.deadline) };
    if ('status' in p && p.status !== t.status) {
      if (next.status !== 'blocked') next.blockedBy = null;
      if ((next.status === 'done' || next.status === 'blocked') && next.timerStartedAt) next = stopT(next);
    }
    if ('deadline' in p && p.deadline !== t.deadline) next.autoFired = {};
    if (t.inbox && 'project' in p && p.project) next.inbox = false;
    const blocked = blockOthers(next, t);
    const auto = automate(next, t, { blocked });
    saveMany(merge([...blocked, auto.task, ...auto.created, ...auto.others]));
    if (!notifyAuto(auto) && blocked.length) notifyBlocked(blocked, auto.task);
  };
  const openCell = (id, field, el) => setCellEdit(c => (c && c.id === id && c.field === field ? null : { id, field, el }));
  const toggleTimer = id => {
    const t = tasks[id]; if (!t) return;
    if (t.timerStartedAt) { const auto = automate(stopT(t), t); saveMany([auto.task, ...auto.created, ...auto.others]); notifyAuto(auto); return; }
    // With "One task at a time", automate() pauses the other timers and runs their automations too.
    const next = { ...t, status: t.status === 'todo' ? 'doing' : t.status, timerStartedAt: Date.now() };
    const blocked = blockOthers(next, t);
    const auto = automate(next, t, { blocked });
    saveMany(merge([...blocked, auto.task, ...auto.created, ...auto.others]));
    if (!notifyAuto(auto)) notifyBlocked(blocked, next);
  };
  const pauseAll = () => { const list = Object.values(tasksRef.current).filter(t => t.timerStartedAt); if (list.length) { const autos = list.map(t => automate(stopT(t), t, { depth: 1 })); saveMany(merge(autos.flatMap(x => [x.task, ...x.created]))); autos.forEach(x => (x.notes || []).forEach(queueNote)); toast(list.length === 1 ? 'Timer paused' : `${list.length} timers paused`, list.map(t => t.title || 'Untitled').join(', ')); } };
  const resetTimer = id => { const t = tasks[id]; if (t) saveMany([{ ...t, timeSpent: 0, timerStartedAt: null, sessions: [] }]); };
  const markDone = id => {
    const t = tasks[id]; if (!t) return;
    const auto = automate({ ...stopT(t), status: 'done', blockedBy: null }, t);
    saveMany([auto.task, ...auto.created, ...auto.others]);
    if (!notifyAuto(auto)) toast('Marked as done', t.title);
  };
  const addQuick = e => {
    e.preventDefault();
    const v = quick.trim();
    if (!v) { createTask(); return; }
    const auto = automate({ id: newId(), title: v, status: 'todo', assignee: me.name || '', deadline: '', description: '', priority: 'normal',
      project: onlyPick(projectFilter), createdAt: Date.now(), timeSpent: 0, timerStartedAt: null }, null);
    saveMany([auto.task, ...auto.created, ...auto.others]);
    setQuick('');
  };
  // The task panel saves each change as you make it, through the same rules as the table.
  const saveSheet = (id, patch) => { if (patch.project) { try { localStorage.setItem('tasks-last-platform', patch.project); } catch (e) {} } updateTask(id, patch); };
  // "Create task" and N make a real task straight away and open it, ready for a title. Every change
  // saves automatically, and a new task you close without typing anything is removed again.
  // It's prefilled from where you are: the status tab, the platform and bucket filters, or the
  // Board column / group you added from. With no platform filter it uses the last platform you picked.
  const createTask = (opts = {}) => {
    let lastPlat = ''; try { lastPlat = localStorage.getItem('tasks-last-platform') || ''; } catch (e) {}
    const auto = automate({
      id: newId(), title: '', status: S[filter] && filter !== 'done' ? filter : 'todo', assignee: me.name || '', deadline: '', description: '', priority: 'normal', checklist: [],
      project: onlyPick(projectFilter) || lastPlat, bucket: onlyPick(bucketFilter),
      ...(opts && opts.preset ? opts.preset : {}), createdAt: Date.now(), timeSpent: 0, timerStartedAt: null,
    }, null);
    saveMany([auto.task, ...auto.created, ...auto.others]);
    openTask(auto.task.id);
  };
  const createRef = useRef(createTask); createRef.current = createTask;
  // A new task you close without typing anything is removed again.
  const discardEmpty = id => remove(id);
  const doDelete = () => {
    const t = tasks[confirmId]; trashTasks([confirmId]); setConfirmId(null); setSheet({ open: false, id: null });
    toast('Moved to Trash', `You can restore “${(t && t.title) || 'Untitled'}” from the Trash for ${TRASH_DAYS} days.`, { undo: true });
  };
  const closeSheet = useCallback(() => setSheet(s => ({ open: false, id: s.id })), []); // keeps the id so the panel can animate closed (0.19.14)
  // Closing the window keeps Tasks running in the tray (unless turned off in Settings).
  const prefsRef = useRef(prefs); prefsRef.current = prefs;
  // Closing Tasks (the window, Quit in the tray, or an update) always stops every running timer, and
  // remembers which ones so it can offer to resume them next time.
  const [pausedNote, setPausedNote] = useState(null);
  const pauseForClose = async () => {
    const list = Object.values(tasksRef.current).filter(t => t.timerStartedAt && timerHere(t));
    if (!list.length) return;
    const now = Date.now();
    saveMany(list.map(t => stopAt(t, now)));
    await loadSession();
    const prev = ((sessionData.paused || {})[ws] || {}).ids || [];
    const note = { at: now, ids: [...new Set([...prev, ...list.map(t => t.id)])] };
    saveSession({ heartbeat: now, paused: { ...(sessionData.paused || {}), [ws]: note } });
    setPausedNote(note); // shows when the window is opened again from the tray
    await sleep(150); await flushAll();
  };
  const pauseRef = useRef(pauseForClose); pauseRef.current = pauseForClose;
  useEffect(() => {
    if (standaloneId) return;
    let un = null, un2 = null, dead = false;
    setBeforeQuit(() => pauseRef.current());
    getCurrentWindow().onCloseRequested(async e => {
      if (prefsRef.current.keepInTray) e.preventDefault();
      await pauseRef.current(); await flushAll(); await cloudFlush();
      if (prefsRef.current.keepInTray) getCurrentWindow().hide().catch(() => {});
    }).then(f => { if (dead) f(); else un = f; }).catch(() => {});
    // Quit in the tray asks the window to stop the timers first.
    listen('app-quit', async () => { try { await pauseRef.current(); await flushAll(); await cloudFlush(); } finally { invoke('quit_app').catch(() => {}); } })
      .then(f => { if (dead) f(); else un2 = f; }).catch(() => {});
    return () => { dead = true; try { un && un(); un2 && un2(); } catch (e) {} };
  }, []);
  // Heartbeat: the last moment Tasks was known to be open.
  useEffect(() => {
    if (standaloneId) return;
    const beat = () => loadSession().then(() => saveSession({ heartbeat: Date.now() }));
    const i = setInterval(beat, 30000);
    return () => clearInterval(i);
  }, []);
  // On launch: timers still marked running were left over from a crash or a hard shutdown.
  // Stop them at the last heartbeat and show them together with the ones paused on a normal close.
  useEffect(() => {
    if (standaloneId || !loaded || checkedWs.has(ws)) return;
    checkedWs.add(ws);
    loadSession().then(s => {
      const cur = tasksRef.current, hb = lastHeartbeat;
      const stale = Object.values(cur).filter(t => t.timerStartedAt && t.timerStartedAt < SESSION_START && timerHere(t));
      const ends = stale.map(t => (hb > t.timerStartedAt ? hb : Math.max(t.timerStartedAt, t.updatedAt || 0)));
      if (stale.length) saveMany(stale.map((t, i) => stopAt(t, ends[i])));
      const prev = (s.paused || {})[ws];
      const ids = [...new Set([...(prev ? prev.ids : []), ...stale.map(t => t.id)])].filter(id => cur[id]);
      saveSession({ heartbeat: Date.now() });
      if (!ids.length) return;
      const note = { ids, at: stale.length ? Math.max(...ends) : prev.at, crash: stale.length > 0 };
      saveSession({ paused: { ...(s.paused || {}), [ws]: note } });
      setPausedNote(note);
    });
  }, [loaded]);
  const closePausedNote = () => {
    setPausedNote(null);
    loadSession().then(s => { const paused = { ...(s.paused || {}) }; delete paused[ws]; saveSession({ paused }); });
  };
  const resumeTimers = ids => {
    if (prefsRef.current.oneAtATime) { const t = tasksRef.current[ids[0]]; if (t && !t.timerStartedAt) toggleTimer(t.id); return; }
    const now = Date.now();
    const list = ids.map(id => tasksRef.current[id]).filter(t => t && !t.timerStartedAt)
      .map(t => ({ ...t, status: t.status === 'todo' || t.status === 'done' ? 'doing' : t.status, timerStartedAt: now }));
    if (list.length) saveMany(merge(list.flatMap(t => { const x = automate(t, tasksRef.current[t.id], { depth: 1 }); return [x.task, ...x.created]; })));
  };
  // The global quick capture shortcut, and tasks typed into the quick capture window.
  useEffect(() => {
    if (standaloneId || prefs.captureKey === 'Off') return;
    const key = accel(prefs.captureKey);
    setShortcutError('');
    registerShortcut(key, ev => { if (!ev || ev.state === 'Pressed') openCaptureWindow(); })
      .catch(() => { setShortcutError(`${showShortcut(prefs.captureKey)} is already used by ${IS_MAC ? 'macOS' : 'Windows'} or another app. Choose another.`); toast.error('Couldn’t set the quick capture shortcut', `${showShortcut(prefs.captureKey)} is already in use.`); });
    return () => { unregisterShortcut(key).catch(() => {}); };
  }, [prefs.captureKey]);
  const captureRef = useRef(null);
  // Quick capture (the Windows shortcut, ` in the app, or the box on Home) saves just a title into the Inbox.
  // @bucket and #platform picked in quick capture come along. A platform accepts the task, so it goes straight to Open.
  captureRef.current = (title, extra = {}) => {
    const bucket = (extra.bucket || '').trim(), project = (extra.project || '').trim();
    const auto = automate({ id: newId(), title, status: 'todo', assignee: me.name || '', deadline: '', description: '', priority: 'normal', checklist: [], project, bucket, createdAt: Date.now(), timeSpent: 0, timerStartedAt: null, inbox: !project }, null);
    saveMany([auto.task, ...auto.created, ...auto.others]);
    toast(project ? 'Saved to Open' : 'Saved to Inbox', [title, bucket && `@${bucket}`, project && `#${project}`].filter(Boolean).join('  '));
  };
  // Keep the quick capture window's @ and # lists current.
  useEffect(() => {
    if (standaloneId) return;
    try {
      localStorage.setItem(captureListsKey(ws), JSON.stringify({
        labels: { bucket: labels.bucket, platform: labels.platform },
        buckets: bucketList.map(b => { const st = BS[bucketStatus(b)] || {}; return { name: b.name, dot: st.dot, note: st.label, done: bucketStatus(b) === 'done' }; }),
        platforms: projectList.map(p => ({ name: p.name, dot: (PROJECT_COLORS[p.color || autoColor(p.name)] || PROJECT_COLORS.slate).dot })),
      }));
    } catch (e) {}
  }, [bucketList, projectList, labels.bucket, labels.platform, ws]);
  // Accepting moves a captured task into Open. Giving it a platform accepts it too.
  const acceptTask = id => {
    const t = tasksRef.current[id]; if (!t || !t.inbox) return;
    saveMany([{ ...t, inbox: false }]);
    toast('Moved to Open', t.title || 'Untitled', { undo: true });
  };
  useEffect(() => {
    if (standaloneId) return;
    let a = null, b = null, dead = false;
    listen('capture-task', e => { if (e.payload && (e.payload.ws || 'product') === ws && e.payload.title) captureRef.current(e.payload.title, e.payload); }).then(f => { if (dead) f(); else a = f; }).catch(() => {});
    listen('tray-capture', () => openCaptureWindow()).then(f => { if (dead) f(); else b = f; }).catch(() => {});
    return () => { dead = true; try { a && a(); b && b(); } catch (e) {} };
  }, []);
  // ` opens quick add inside the app.
  useEffect(() => {
    if (standaloneId) return;
    const k = e => {
      if (e.key !== '`' || e.ctrlKey || e.metaKey || e.altKey) return;
      const el = document.activeElement;
      if (el && (/^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) || el.isContentEditable)) return;
      if (document.querySelector('[role=dialog],[role=alertdialog]')) return;
      e.preventDefault(); setQuickAdd(true);
    };
    document.addEventListener('keydown', k);
    return () => document.removeEventListener('keydown', k);
  }, []);
  // Idle detection: while a timer runs, check Windows' idle time every 30 seconds.
  const idleRef = useRef(null);
  useEffect(() => {
    if (standaloneId) return;
    const i = setInterval(async () => {
      const mins = prefsRef.current.idleMinutes;
      const runs = Object.values(tasksRef.current).filter(t => t.timerStartedAt);
      if (!mins || !runs.length) { idleRef.current = null; return; }
      let secs = 0; try { secs = await invoke('idle_seconds'); } catch (e) { return; }
      const now = Date.now();
      if (secs >= mins * 60) { if (!idleRef.current) idleRef.current = { ids: runs.map(t => t.id), start: now - secs * 1000 }; }
      else if (idleRef.current && secs < 60) {
        const x = idleRef.current; idleRef.current = null;
        const live = x.ids.map(id => tasksRef.current[id]).filter(t => t && t.timerStartedAt && t.timerStartedAt < now - secs * 1000);
        if (live.length) setIdle({ ids: live.map(t => t.id), start: Math.max(x.start, Math.min(...live.map(t => t.timerStartedAt))), end: now - secs * 1000, title: live[0].title, titles: live.map(t => t.title) });
      }
    }, 30000);
    return () => clearInterval(i);
  }, []);
  const resolveIdle = mode => {
    const x = idle; setIdle(null); if (!x || mode === 'keep') return;
    const list = (x.ids || []).map(id => tasksRef.current[id]).filter(t => t && t.timerStartedAt); if (!list.length) return;
    saveMany(list.map(t => {
      const s0 = t.timerStartedAt, cut = Math.max(s0, x.start);
      const sessions = [...(t.sessions || []), ...(cut > s0 ? [{ s: s0, e: cut }] : [])];
      return { ...t, sessions, timeSpent: (t.timeSpent || 0) + (cut - s0), timerStartedAt: mode === 'stop' ? null : Date.now() };
    }));
    toast(mode === 'stop' ? `Idle time removed and ${list.length > 1 ? 'timers' : 'timer'} stopped` : 'Idle time removed', list.map(t => t.title || 'Untitled').join(', '), { undo: true });
  };

  // Ctrl+K opens the command palette from anywhere.
  useEffect(() => {
    if (standaloneId) return;
    const k = e => { if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === 'k') { e.preventDefault(); setPaletteOpen(o => !o); } };
    document.addEventListener('keydown', k, true);
    return () => document.removeEventListener('keydown', k, true);
  }, []);
  const patch = (id, p) => {
    const t = tasksRef.current[id]; if (!t) return;
    const auto = automate({ ...t, ...p }, t);
    saveMany([auto.task, ...auto.created, ...auto.others]);
    notifyAuto(auto);
  };

  /* ---- documents ---- */
  // Documents: from tasks, archived tasks, and files whose task is gone ("No task").
  // The document library: every file once, with the tasks it's linked to (many to many).
  const docs = useMemo(() => {
    const map = new Map();
    const add = (f, link) => { if (!map.has(f.id)) map.set(f.id, { ...f, links: [] }); if (link) map.get(f.id).links.push(link); };
    all.forEach(t => (t.files || []).forEach(f => add(f, { task: t })));
    Object.values(archived).forEach(t => (t.files || []).forEach(f => add(f, { task: t, archived: true })));
    looseDocs.forEach(f => add(f, null));
    return [...map.values()];
  }, [all, archived, looseDocs]);
  const settingsRef = useRef(settings); settingsRef.current = settings;
  // Versions: the newest file becomes the document; the older ones are kept in its history.
  const VKEYS = ['file', 'name', 'size', 'kind', 'mime', 'addedAt'];
  const pickV = f => Object.fromEntries(VKEYS.map(k => [k, f[k]]));
  const addVersion = (target, src) => {
    const fresh = { ...pickV(src), addedAt: Date.now() };
    updateDocEverywhere(target.id, x => ({ ...x, ...fresh, versions: [...(x.versions || []), pickV(x)] }));
    if (src.id !== target.id) saveLooseDocs(l => l.filter(x => x.id !== src.id));
    toast(`Saved as version ${versionCount(target) + 1}`, target.name, { undo: true });
  };
  const uploadVersion = async target => {
    const fs = await pickFiles(); if (!fs.length) return;
    const [meta] = await uploadMany([fs[0]]); if (meta) addVersion(target, meta);
  };
  const makeCurrent = (doc, v) => {
    updateDocEverywhere(doc.id, x => ({ ...x, ...pickV(v), versions: [...(x.versions || []).filter(y => y.file !== v.file), pickV(x)].sort((a, b) => a.addedAt - b.addedAt) }));
    toast('Version restored', v.name, { undo: true });
  };
  const setDocStatus = (d, status) => {
    if (docStatus(d) === status) return;
    updateDocEverywhere(d.id, x => ({ ...x, status }));
    toast(`Marked ${DSt[status].label}`, d.name, { undo: true });
  };
  const markDocSeen = d => saveLooseDocs(l => l.map(x => x.id === d.id ? (({ inbox, ...m }) => m)(x) : x));
  // Tags and comments (0.22.0) live on the document record, in every task that has it, so they sync with it.
  const setDocTags = (d, tags) => updateDocEverywhere(d.id, x => ({ ...x, tags: [...new Set(tags.map(t => String(t).trim()).filter(Boolean))] }));
  const addDocComment = (d, text, q) => updateDocEverywhere(d.id, x => ({ ...x, comments: [...(Array.isArray(x.comments) ? x.comments : []), { id: newId(), by: me.name || '', text, at: Date.now(), ...(q && q.text ? { quote: q.text, ...(q.page ? { page: q.page } : {}) } : {}) }] }));
  const deleteDocComment = (d, c) => { updateDocEverywhere(d.id, x => ({ ...x, comments: (x.comments || []).filter(y => y.id !== c.id) })); toast('Comment deleted', undefined, { undo: true }); };
  // A comment becomes a task linked to the document; the comment remembers its task.
  const commentToTask = (d, c) => {
    const taskId = newId();
    // The comment remembers its task. A passage turned straight into a task is noted the same way.
    const mark = x => { const l = Array.isArray(x.comments) ? x.comments : []; return { ...x, comments: l.some(y => y.id === c.id) ? l.map(y => y.id === c.id ? { ...y, taskId } : y) : [...l, { ...c, taskId }] }; };
    const file = mark(stripMeta(d)); delete file.inbox; delete file.source;
    const words = (c.text || c.quote || '').replace(/\s+/g, ' ').trim(), title = words.slice(0, 140);
    const about = c.quote ? `“${c.quote}”\n${d.name}${c.page ? `, page ${c.page}` : ''}` : '';
    const auto = automate({ id: taskId, title, status: 'todo', assignee: me.name || '', deadline: '', description: [c.text && (c.quote || words.length > 140) ? c.text : '', about].filter(Boolean).join('\n\n'), priority: 'normal', checklist: [], project: '', bucket: '', files: [file], createdAt: Date.now(), timeSpent: 0, timerStartedAt: null }, null);
    saveMany([auto.task, ...auto.created, ...auto.others]);
    updateDocEverywhere(d.id, mark);
    if (d.inbox || looseDocs.some(x => x.id === d.id)) saveLooseDocs(l => l.filter(x => x.id !== d.id));
    notifyAuto(auto);
    toast('Task created', title, { undo: true });
  };
  const quoteToTask = (d, q) => commentToTask(d, { id: newId(), by: me.name || '', text: '', at: Date.now(), quote: q.text, ...(q.page ? { page: q.page } : {}) });
  const linkDocToTask = (f, taskId) => { const m = stripMeta(f); delete m.inbox; delete m.source; attach(taskId, [m]); saveLooseDocs(l => l.filter(x => x.id !== f.id)); };
  // A file dropped on a document becomes its newest version.
  const dropVersion = async (target, info) => { const [m] = await uploadMany([info]); if (m) addVersion(target, m); };
  const docsDrop = useRef(null);
  const [mergeFor, setMergeFor] = useState(null);
  // order: document ids, oldest first. The last becomes the current file; the record keeps the id, status and links of `doc`.
  const mergeDocs = (doc, order) => {
    const byId = Object.fromEntries(docs.map(d => [d.id, d]));
    const list = order.map(id => byId[id]).filter(Boolean);
    if (list.length < 2) return;
    const hist = list.flatMap(d => [...(d.versions || []).map(pickV), pickV(d)]);
    const cur = hist.pop();
    const me0 = stripMeta(byId[doc.id]); delete me0.inbox;
    const uniq = (a, key) => { const seen = new Set(); return a.filter(x => { const k = key(x); if (seen.has(k)) return false; seen.add(k); return true; }); };
    const comments = uniq(list.flatMap(d => (Array.isArray(d.comments) ? d.comments : [])), c => c.id).sort((a, b) => (a.at || 0) - (b.at || 0));
    const tags = uniq(list.flatMap(d => (Array.isArray(d.tags) ? d.tags : [])), t => norm(t));
    const merged = { ...me0, ...cur, versions: hist, status: docStatus(byId[doc.id]), ...(comments.length ? { comments } : {}), ...(tags.length ? { tags } : {}) };
    replaceDocsEverywhere(order, merged);
    setMergeFor(null);
    toast(`Merged into ${hist.length + 1} versions`, merged.name, { undo: true });
  };
  // Watch folders: any file that wasn't in the folder before is new, whatever its date says.
  // This computer remembers which files it has seen per folder, and why it skipped any.
  const SEEN_KEY = 'tasks-watch-seen-v2', STATUS_KEY = 'tasks-watch-status';
  const readJSON = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) || d; } catch (e) { return d; } };
  const [watchStatus, setWatchStatus] = useState(() => readJSON(STATUS_KEY, {}));
  const [watchOffer, setWatchOffer] = useState(null); // { path, files, why }
  const stableRef = useRef({});
  const scanBusy = useRef(false);
  const skipReason = f => {
    if (/^~\$|\.(tmp|crdownload|part|partial|download)$/i.test(f.name)) return 'still downloading';
    if (!ALLOWED.includes(extOf(f.name))) return 'unsupported type';
    if (f.size === 0) return 'empty file';
    return null;
  };
  const importToInbox = async (w, f) => {
    const meta = await importDoc({ path: f.path, name: f.name, size: f.size });
    saveLooseDocs(l => [...l, { ...meta, inbox: true, source: w.path }]);
  };
  // manual: from the refresh button; waits briefly to be sure files have finished downloading.
  const scanFolders = async (manual = false) => {
    const folders = settingsRef.current.watchFolders || [];
    if (scanBusy.current) return null;
    if (!folders.length) { if (manual) toast('No watch folders yet', 'Add one in Settings (⋯ menu).'); return null; }
    scanBusy.current = true;
    const seen = readJSON(SEEN_KEY, {}), status = readJSON(STATUS_KEY, {});
    let added = 0;
    try {
      for (const w of folders) {
        const list = async () => invoke('list_folder', { path: w.path, recursive: !!w.subfolders });
        let files;
        try { files = await list(); } catch (e) { status[w.path] = { checkedAt: Date.now(), error: String(e) }; continue; }
        if (manual) { files.forEach(f => { stableRef.current[f.path] = f.size; }); await new Promise(r => setTimeout(r, 1500)); try { files = await list(); } catch (e) { logWarn('Watch folder not listed: ' + w.path, e); } }
        const known = seen[w.path];
        // A folder added before this version: offer the files it missed instead of importing silently.
        if (!known) {
          const missed = files.filter(f => !skipReason(f) && !docs.some(d => d.name === f.name && d.size === f.size));
          seen[w.path] = Object.fromEntries(files.map(f => [f.path, f.modified]));
          if (missed.length) setWatchOffer({ path: w.path, files: missed, why: 'missed' });
          status[w.path] = { checkedAt: Date.now(), added: 0, skipped: [] };
          continue;
        }
        const skipped = [];
        for (const f of files) {
          if (known[f.path] === f.modified) continue;
          const why = skipReason(f);
          if (why) { if (why !== 'still downloading') { skipped.push({ name: f.name, why }); known[f.path] = f.modified; } continue; }
          const prev = stableRef.current[f.path]; stableRef.current[f.path] = f.size;
          if (prev !== f.size) { skipped.push({ name: f.name, why: 'still downloading' }); continue; }
          try { await importToInbox(w, f); added++; known[f.path] = f.modified; }
          catch (e) { logWarn('Could not import ' + f.name, e); skipped.push({ name: f.name, why: 'couldn’t be copied' }); }
        }
        const present = new Set(files.map(f => f.path));
        Object.keys(known).forEach(k => { if (!present.has(k)) delete known[k]; });
        const prevSt = status[w.path] || {};
        status[w.path] = { checkedAt: Date.now(), added: (prevSt.added || 0) + added, skipped: [...skipped, ...(prevSt.skipped || []).filter(x => !skipped.some(y => y.name === x.name))].slice(0, 20) };
      }
    } finally {
      try { localStorage.setItem(SEEN_KEY, JSON.stringify(seen)); localStorage.setItem(STATUS_KEY, JSON.stringify(status)); } catch (e) {}
      // Only what changed re-draws the app (0.20.3): the time of the check alone doesn't.
      const gist = st => JSON.stringify(Object.entries(st).map(([k, v]) => [k, v.error || '', v.added || 0, v.skipped || []]));
      setWatchStatus(prev => (gist(prev) === gist(status) ? prev : status));
      scanBusy.current = false;
      // A file that was still arriving is looked at again shortly, without waiting for the next check.
      if (Object.values(status).some(v => (v.skipped || []).some(x => x.why === 'still downloading'))) { clearTimeout(rescan.current); rescan.current = setTimeout(() => scanRef.current(false), 4000); }
    }
    if (added) toast(added === 1 ? 'New document in the Inbox' : `${added} new documents in the Inbox`);
    else if (manual) toast('No new files', 'Your watch folders are up to date.');
    return added;
  };
  const scanRef = useRef(scanFolders); scanRef.current = scanFolders;
  const rescan = useRef(null);
  // Windows says when a file appears in a watch folder (0.20.3), so the folders are no longer listed
  // every 8 seconds. A check once a minute stays for network drives, which don't send these messages.
  useEffect(() => {
    if (standaloneId) return;
    let un = null, dead = false, soon = null;
    const t = setTimeout(() => scanRef.current(false), 1500);
    const i = setInterval(() => scanRef.current(false), 60000);
    listen('watch-folder-changed', () => { clearTimeout(soon); soon = setTimeout(() => scanRef.current(false), 1500); })
      .then(f => { if (dead) f(); else un = f; }).catch(e => logWarn('Watch folder messages unavailable', e));
    return () => { dead = true; clearTimeout(t); clearTimeout(soon); clearTimeout(rescan.current); clearInterval(i); try { un && un(); } catch (e) {} };
  }, []);
  const watchKey = JSON.stringify((settings.watchFolders || []).map(w => [w.path, !!w.subfolders]));
  useEffect(() => {
    if (standaloneId) return;
    invoke('watch_folders', { folders: (settingsRef.current.watchFolders || []).map(w => ({ path: w.path, subfolders: !!w.subfolders })) })
      .catch(e => logWarn('Watch folders not watched', e));
  }, [watchKey]);
  // Adding a folder: note what's already there, and offer to bring those files in too.
  const addWatchFolder = async () => {
    const sel = await openDialog({ directory: true, multiple: false });
    const dir = Array.isArray(sel) ? sel[0] : sel; if (!dir) return;
    let files = []; try { files = await invoke('list_folder', { path: dir, recursive: false }); } catch (e) { toast.error('Couldn’t open that folder', String(e)); return; }
    const seen = readJSON(SEEN_KEY, {}); seen[dir] = Object.fromEntries(files.map(f => [f.path, f.modified]));
    try { localStorage.setItem(SEEN_KEY, JSON.stringify(seen)); } catch (e) {}
    saveSettings(x => ({ ...x, watchFolders: [...(x.watchFolders || []).filter(w => w.path !== dir), { path: dir, subfolders: false, added: Date.now() }] }));
    const existing = files.filter(f => !skipReason(f));
    if (existing.length) setWatchOffer({ path: dir, files: existing, why: 'existing' });
    else toast('Watching folder', dir);
  };
  const setFolderSubfolders = async (path, on) => {
    saveSettings(x => ({ ...x, watchFolders: (x.watchFolders || []).map(w => w.path === path ? { ...w, subfolders: on } : w) }));
    if (on) {
      // Files already in subfolders count as seen; only new ones arrive in the Inbox.
      let files = []; try { files = await invoke('list_folder', { path, recursive: true }); } catch (e) { logWarn('Watch folder not listed: ' + path, e); }
      const seen = readJSON(SEEN_KEY, {}); seen[path] = { ...(seen[path] || {}), ...Object.fromEntries(files.map(f => [f.path, f.modified])) };
      try { localStorage.setItem(SEEN_KEY, JSON.stringify(seen)); } catch (e) {}
    }
  };
  const acceptOffer = async () => {
    const o = watchOffer; setWatchOffer(null); if (!o) return;
    const w = { path: o.path }; let n = 0;
    for (const f of o.files) { try { await importToInbox(w, f); n++; } catch (e) { logWarn('Could not import ' + f.name, e); } }
    toast(`${n} ${n === 1 ? 'file' : 'files'} added to the Inbox`, o.path);
  };
  const [linkFor, setLinkFor] = useState(null);
  const [docDelete, setDocDelete] = useState(null);
  const stripMeta = f => { const { links, task, archived: _a, ...meta } = f; return meta; };
  // Removing a document from a task only unlinks it; if nothing else uses it, it stays in Documents as "Not linked".
  const unlinkDoc = (file, taskId) => {
    const t = tasksRef.current[taskId]; if (!t) return;
    saveMany([{ ...t, files: (t.files || []).filter(x => x.id !== file.id) }]);
    const elsewhere = [...Object.values(tasksRef.current).filter(o => o.id !== taskId), ...Object.values(archived), ...Object.values(trash)].some(o => (o.files || []).some(x => x.id === file.id));
    if (!elsewhere) saveLooseDocs(l => l.some(x => x.id === file.id) ? l : [...l, stripMeta(file)]);
    toast('Document unlinked', `“${file.name}” stays in Documents.`, { undo: true });
  };
  // Search extras: archived tasks, and tasks in your other workspaces.
  const [incArchived, setIncArchived] = useState(false);
  const [allWs, setAllWs] = useState(false);
  const [otherWs, setOtherWs] = useState({});
  useEffect(() => {
    if (!allWs) return;
    workspaces.filter(w => w.id !== ws && !otherWs[w.id]).forEach(w => {
      invoke('read_store', { name: storeFor('data', w.id) })
        .then(raw => setOtherWs(o => ({ ...o, [w.id]: raw ? Object.values(JSON.parse(raw).tasks || {}) : [] })))
        .catch(() => setOtherWs(o => ({ ...o, [w.id]: [] })));
    });
  }, [allWs]);
  const matchQ = t => { const q = norm(query); return q && [t.title, t.description, t.assignee, t.project, t.bucket, ...(t.checklist || []).map(c => c.text), ...(t.files || []).map(f => f.name)].some(v => norm(v).includes(q)); };
  const extraResults = query ? [
    ...(incArchived ? [{ key: 'archive', title: 'In the archive', items: Object.values(archived).filter(matchQ), onPick: () => setView('archive') }] : []),
    ...(allWs ? workspaces.filter(w => w.id !== ws).map(w => ({ key: w.id, title: `In ${w.name}`, items: (otherWs[w.id] || []).filter(matchQ), onPick: t => onSwitchWorkspace(w.id, t.id) })) : []),
  ] : [];
  // Opening a task found in another workspace: switch, then open it.
  useEffect(() => { if (loaded && openOnLoad && tasksRef.current[openOnLoad]) openTask(openOnLoad); }, [loaded]);
  // A file can be shared by a task and its automatic follow-up, so it's only deleted when no task uses it.
  const deleteIfUnused = (id, excludeIds) => { // id: the document record
    const used = [...Object.values(tasksRef.current), ...Object.values(archived), ...Object.values(trash)].some(o => !excludeIds.includes(o.id) && (o.files || []).some(x => x.id === id.id))
      || looseDocs.some(x => x.id === id.id && excludeIds.length);
    if (!used) deleteDoc(id);
  };
  const uploadMany = async files => {
    const bad = files.filter(f => !ALLOWED.includes(extOf(f.name)));
    const big = files.filter(f => ALLOWED.includes(extOf(f.name)) && f.size > MAX_FILE);
    const ok = files.filter(f => ALLOWED.includes(extOf(f.name)) && f.size <= MAX_FILE);
    if (bad.length) toast.error(bad.length === 1 ? `“${bad[0].name}” isn’t a supported file type` : `${bad.length} files aren’t a supported type`, 'Use PDF, Word (.docx), HTML, Excel, PowerPoint, images, text or zip. Save old .doc files as .docx first.');
    if (big.length) toast.error(big.length === 1 ? `“${big[0].name}” is too large` : `${big.length} files are too large`, 'Each file can be up to 200 MB.');
    if (!ok.length) return [];
    setBusy(true);
    const metas = [];
    for (const f of ok) {
      try { metas.push(await importDoc(f)); }
      catch (e) { toast.error(`Couldn’t add “${f.name}”`, String(e)); }
    }
    setBusy(false);
    return metas;
  };
  const attach = (taskId, metas) => {
    const t = tasksRef.current[taskId]; if (!t) return;
    const auto = automate({ ...t, files: [...(t.files || []), ...metas] }, t);
    saveMany([auto.task, ...auto.created, ...auto.others]);
    notifyAuto(auto);
    toast(metas.length === 1 ? 'Document linked' : `${metas.length} documents linked`, t.title);
  };
  const submitDocs = async (files, { target, project, versions = {} }) => {
    const verIdx = Object.keys(versions).filter(i => versions[i]);
    for (const i of verIdx) { const [m] = await uploadMany([files[i]]); const t = docs.find(d => d.id === versions[i]); if (m && t) addVersion(t, m); }
    const rest = files.filter((_, i) => !versions[i]);
    if (!rest.length) { setAddDocs({ open: false, files: [] }); return; }
    const metas = await uploadMany(rest);
    if (!metas.length) return;
    if (target === '__new') {
      const now = Date.now();
      saveMany(metas.flatMap((m, i) => {
        const auto = automate({
          id: newId(), title: m.name.replace(/\.[^.]+$/, ''), status: 'todo', assignee: me.name || '', deadline: '', description: '',
          project, priority: 'normal', checklist: [], files: [m], createdAt: now + i, timeSpent: 0, timerStartedAt: null,
        }, null);
        return [auto.task, ...auto.created, ...auto.others];
      }));
      toast(metas.length === 1 ? 'Document added as a new task' : `${metas.length} documents added as new tasks`, 'Open a task to add details.');
    } else if (target === '__none') {
      saveLooseDocs(l => [...l, ...metas]);
      toast(metas.length === 1 ? 'Document added' : `${metas.length} documents added`, 'Link them to tasks from Documents.');
    } else attach(target, metas);
    setAddDocs({ open: false, files: [] });
  };
  // Files dragged onto the window (from WhatsApp, File Explorer…) arrive as file paths.
  const dropState = useRef({}); dropState.current = { sheetOpen: sheet.open, addOpen: addDocs.open, docs: view === 'docs' };
  useEffect(() => {
    let un = null, dead = false;
    getCurrentWebview().onDragDropEvent(async ev => {
      const p = ev.payload;
      const ds = dropState.current, dz = ds.docs && !ds.sheetOpen && !ds.addOpen ? docsDrop.current : null; // the Documents page, when it's showing (0.22.0)
      if (p.type === 'enter' || p.type === 'over') { setDragOver(true); setDropHint(dz ? dz.over(p.position) || null : null); }
      else if (p.type === 'leave') { setDragOver(false); setDropHint(null); if (dz) dz.leave(); }
      else if (p.type === 'drop') {
        setDragOver(false); setDropHint(null);
        if (!p.paths || !p.paths.length) return;
        let infos = [];
        try { infos = await fileInfos(p.paths); } catch (e) { logWarn('Dropped files not read', e); }
        if (!infos.length) return;
        const s = dropState.current;
        if (dz && dz.drop(infos, p.position)) return;
        if (s.addOpen) setAddDocs(a => ({ ...a, files: [...a.files, ...infos] }));
        else if (s.sheetOpen && sheetDrop.current) sheetDrop.current(infos);
        else setAddDocs({ open: true, files: infos });
      }
    }).then(f => { if (dead) f(); else un = f; });
    return () => { dead = true; try { un && un(); } catch (e) {} };
  }, []);

  /* ---- account & data ---- */
  const backup = async () => {
    const dest = await saveDialog({ defaultPath: `Tasks backup ${toISO(new Date())}.zip`, filters: [{ name: 'Backup', extensions: ['zip'] }] });
    if (!dest) return;
    try { await flushAll(); await invoke('backup', { dest }); toast('Backup saved', dest); }
    catch (e) { toast.error('Backup failed', String(e)); }
  };
  const chooseRestore = async () => {
    const src = await openDialog({ multiple: false, filters: [{ name: 'Backup', extensions: ['zip'] }] });
    if (src) setRestoreSrc(Array.isArray(src) ? src[0] : src);
  };
  const doRestore = () => { const src = restoreSrc; setRestoreSrc(null); runRestore(src); };
  // Nothing is saved or synced while the files are swapped, and afterwards this PC asks again how to
  // line up with the team's cloud, so an old backup never overwrites newer team changes (0.20.3).
  const runRestore = async src => {
    setSavesFrozen(true);
    emit('tasks-restoring', {}).catch(() => {});
    try {
      await flushAll(); await cloudPause();
      await invoke('restore', { src });
      await cloudForgetSyncState();
      window.location.reload();
    } catch (e) { setSavesFrozen(false); cloudResume(); toast.error('Restore failed', String(e)); }
  };

  const duplicate = id => {
    const t = tasks[id]; if (!t) return;
    const c = {
      id: newId(), title: `${t.title} (copy)`, description: t.description || '', assignee: t.assignee || '', deadline: t.deadline || '',
      project: t.project || '', bucket: t.bucket || '', files: t.files || [], priority: t.priority || 'normal', checklist: (t.checklist || []).map(i => ({ ...i, id: newId(), done: false })),
      status: 'todo', createdAt: Date.now(), timeSpent: 0, timerStartedAt: null,
    };
    const auto = automate(c, null);
    saveMany([auto.task, ...auto.created, ...auto.others]); openTask(c.id); toast('Task duplicated', 'Edit the copy, then save.');
  };
  useEffect(() => {
    const k = e => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const el = document.activeElement;
      if (el && (/^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) || el.isContentEditable)) return;
      if (document.querySelector('[role=dialog],[role=alertdialog]') || standaloneId) return;
      if (e.key === 'n' || e.key === 'N') { e.preventDefault(); if (primaryRef.current) primaryRef.current.run(); }
      else if (e.key === '/' && document.getElementById('home-cmd-in')) { e.preventDefault(); document.getElementById('home-cmd-in').focus(); }
      else if (e.key === '/') { e.preventDefault(); setSearchOpen(true); setTimeout(() => searchRef.current && searchRef.current.focus(), 0); }
      else if (e.key === '?') { e.preventDefault(); setSettingsOpen('shortcuts'); }
    };
    document.addEventListener('keydown', k);
    return () => document.removeEventListener('keydown', k);
  }, []);
  const sheetTask = sheet.id ? all.find(t => t.id === sheet.id) : null;
  const [searchOpen, setSearchOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [docFocus, setDocFocus] = useState(null);
  const paletteItems = !paletteOpen ? [] : [
    { id: 'a-task', group: 'Actions', label: 'Create task', hint: 'N', icon: <I.plus />, run: () => { setView('tasks'); createTask(); } },
    { id: 'a-bucket', group: 'Actions', label: `Create ${labels.bucket.toLowerCase()}`, icon: <I.layers />, run: () => { setView('projects'); setBucketEdit({ bucket: null }); } },
    { id: 'a-docs', group: 'Actions', label: 'Add documents', icon: <I.upload />, run: () => setAddDocs({ open: true, files: [] }) },
    ...runs.map(t => ({ id: 'a-pause-' + t.id, group: 'Actions', label: `Pause timer: ${t.title || 'Untitled'}`, icon: <I.pause />, run: () => toggleTimer(t.id) })),
    ...(runs.length > 1 ? [{ id: 'a-pause-all', group: 'Actions', label: `Pause all ${runs.length} timers`, icon: <I.pause />, run: pauseAll }] : []),
    { id: 'v-home', group: 'Actions', label: 'Go to Home', icon: <I.home />, run: () => { setView('home'); } },
    ...(isManager ? [{ id: 'v-overview', group: 'Actions', label: 'Go to Overview', keywords: 'buckets teams progress late scope', icon: <I.chart />, run: () => { setView('overview'); } }] : []),
    { id: 'v-tasks', group: 'Actions', label: 'Go to Tasks', icon: <I.listCheck />, run: () => { setView('tasks'); } },
    { id: 'v-buckets', group: 'Actions', label: `Go to ${plural(labels.bucket)}`, icon: <I.layers />, run: () => { setView('projects'); } },
    { id: 'v-docs', group: 'Actions', label: 'Go to Documents', icon: <I.file />, run: () => { setView('docs'); } },
    { id: 'v-time', group: 'Actions', label: 'Go to Timesheet', icon: <I.timer />, run: () => { setView('time'); } },
    { id: 'a-whatsnew', group: 'Actions', label: 'What’s new', keywords: 'release notes changes update version', icon: <I.zap />, run: openWhatsNew },
    { id: 'v-report', group: 'Actions', label: 'Go to Weekly report', keywords: 'status update product owner', icon: <I.clipboard />, run: () => { setView('report'); } },
    { id: 'a-addtime', group: 'Actions', label: 'Add time', icon: <I.timer />, run: () => setAddTime({}) },
    { id: 'v-table', group: 'Actions', label: 'Table view', icon: <I.table />, run: () => { setView('tasks'); setViewMode('table'); } },
    { id: 'v-list', group: 'Actions', label: 'List view', icon: <I.rows />, run: () => { setView('tasks'); setViewMode('list'); } },
    { id: 'v-board', group: 'Actions', label: 'Board view', icon: <I.kanban />, run: () => { setView('tasks'); setViewMode('board'); } },
    ...workspaces.filter(w => w.id !== ws).map(w => ({ id: 'ws-' + w.id, group: 'Actions', label: `Switch to ${w.name}`, keywords: 'workspace', icon: <I.layers />, run: () => onSwitchWorkspace(w.id) })),
    { id: 'a-archive', group: 'Actions', label: 'Open Archive', icon: <I.clipboard />, run: () => setView('archive') },
    { id: 'a-trash', group: 'Actions', label: 'Open Trash', icon: <I.trash />, run: () => setView('trash') },
    { id: 'a-auto', group: 'Actions', label: 'Automations', icon: <I.zap />, run: () => setRulesOpen(true) },
    { id: 'a-status', group: 'Actions', label: 'Edit statuses', icon: <I.sliders />, run: () => setStatusesOpen(true) },
    { id: 'a-plat', group: 'Actions', label: `Manage ${plural(labels.platform).toLowerCase()}`, icon: <I.folder />, run: () => setPlatformsOpen(true) },
    { id: 'a-theme', group: 'Actions', label: 'Switch light and dark mode', hint: 'Shift+D', icon: <I.moon />, run: () => toggleTheme() },
    { id: 'a-undo', group: 'Actions', label: 'Undo', hint: kb('Ctrl+Z'), icon: <I.reset />, run: doUndo },
    { id: 'a-redo', group: 'Actions', label: 'Redo', hint: kb('Ctrl+Shift+Z'), icon: <I.reset />, run: doRedo },
    { id: 'a-backup', group: 'Actions', label: 'Back up data…', icon: <I.download />, run: backup },
    { id: 'a-keys', group: 'Actions', label: 'Keyboard shortcuts', hint: '?', icon: <I.keyboard />, run: () => setSettingsOpen('shortcuts') },
    { id: 'a-settings', group: 'Actions', label: 'Settings', icon: <I.sliders />, run: () => setSettingsOpen(true) },
    { id: 'a-quick', group: 'Actions', label: 'Quick add a task', hint: '`', icon: <I.plus />, run: () => setQuickAdd(true) },
    ...all.map(t => ({ id: 't-' + t.id, group: 'Tasks', label: t.title || 'Untitled', hint: [statusLabel(t, stages), t.bucket, t.project].filter(Boolean).join(', '), keywords: t.assignee, icon: <span className={cn('ml-1 mr-1 size-2 rounded-full', STATUS_COLORS[statusDef(t, stages).color])} />, run: () => openTask(t.id) })),
    ...bucketList.map(b => ({ id: 'b-' + b.name, group: 'Buckets', groupLabel: plural(labels.bucket), label: b.name, icon: <I.layers />, run: () => openBucket(b.name) })),
    ...docs.map(d => ({ id: 'd-' + d.id, group: 'Documents', label: d.name, hint: d.links.length ? d.links.map(l => l.task.title).filter(Boolean).slice(0, 2).join(', ') : 'Not linked', icon: <I.file />, run: () => { setView('docs'); setDocFocus(d.id); } })),
  ];
  const pageName = { home: 'Home', overview: 'Overview', tasks: filter === 'inbox' && !query ? 'Inbox' : 'Tasks', projects: plural(labels.bucket), docs: 'Documents', time: 'Timesheet', report: 'Weekly report', archive: 'Archive', trash: 'Trash' }[view] || '';
  const primary = view === 'tasks' || view === 'home' || view === 'overview' ? { label: 'Create task', run: () => createTask() }
    : view === 'projects' ? { label: `Create ${labels.bucket.toLowerCase()}`, run: () => setBucketEdit({ bucket: null }) }
    : view === 'docs' ? { label: 'Add documents', run: () => setAddDocs({ open: true, files: [] }) }
    : view === 'time' ? { label: 'Add time', run: () => setAddTime({}) } : null;
  const primaryRef = useRef(primary); primaryRef.current = primary;
  const popOut = () => { const t = sheetTask; setSheet({ open: false, id: null }); if (t) openTaskWindow(t.id, t.title || 'Untitled', ws); };
  const onSheetMode = m => chooseMode(m);
  // In a task's own window: keep the title bar in step, and close the window when the task is closed or deleted.
  useEffect(() => {
    if (!standaloneId) return;
    if (loaded && (!sheet.open || !sheetTask)) { flushAll().then(() => getCurrentWindow().close()).catch(() => {}); return; }
    if (sheetTask) getCurrentWindow().setTitle(sheetTask.title || 'Untitled').catch(() => {});
  }, [standaloneId, loaded, sheet.open, sheetTask && sheetTask.title, !!sheetTask]);
  if (damaged) return <DamagedStore damaged={damaged} onRestore={async () => { const src = await openDialog({ multiple: false, filters: [{ name: 'Backup', extensions: ['zip'] }] }); if (src) runRestore(Array.isArray(src) ? src[0] : src); }} />;
  if (!loaded) return <div className="p-8 text-sm text-muted-foreground">Loading your tasks…</div>;

  if (standaloneId) return (
    <>
      <TaskSheet bucketMap={bucketMap} bucketEnds={bucketEnds} oneAtATime={!!prefs.oneAtATime} onPick={id => setSheet({ open: true, id })} onAccept={acceptTask} mode={standaloneId ? 'window' : openMode} onMode={onSheetMode} onPopOut={popOut} open={sheet.open} task={sheetTask} people={people} members={team.on ? team.members : null} teams={team.on ? teamsList : null} stages={stages} labels={labels} buckets={bucketNames} dropRef={sheetDrop} projects={projects} rules={rules} allTasks={all} onOpen={id => openTask(id)} onPatch={patch} onClose={closeSheet}
        onSave={saveSheet} onDiscardEmpty={discardEmpty} onDelete={() => askDelete(sheet.id)} onToggle={toggleTimer} onReset={resetTimer}
        storageOk={storageOk} busy={busy} onUpload={uploadMany} onAttach={attach} onPreview={setPreview} onDownload={downloadFile}
        onRemoveFile={(file, taskId) => unlinkDoc(file, taskId)} onLinkExisting={id => setLinkFor(id)} onDiscard={fs => fs.forEach(f => deleteIfUnused(f, []))} />
      <PreviewDialog file={preview} onClose={() => setPreview(null)} onDownload={downloadFile} />
      <AlertDialog open={!!confirmId} title="Move this task to the Trash?"
        description={`“${(tasks[confirmId] || {}).title || 'Untitled'}” goes to the Trash, where you can restore it for ${TRASH_DAYS} days. After that it’s deleted for good. Its documents are kept.`}
        confirmLabel="Move to Trash" onConfirm={doDelete} onCancel={() => setConfirmId(null)} />
      {cellEdit && null}
    </>
  );

  return (
    <div className="flex h-screen flex-col">
      <>
      {/* Sidebar: slim icon rail; hover (or keyboard focus) opens it over the page with labels, the pin keeps it open */}
      <div className="flex min-h-0 flex-1">
      <div className={cn('relative shrink-0 transition-[width] duration-200 ease-out', railPinned ? 'w-[236px]' : 'w-[60px]')}>
      <nav aria-label="Pages" onMouseEnter={railEnter} onMouseLeave={railLeave}
        onFocus={e => { if (e.target.matches && e.target.matches(':focus-visible')) setRailHover(true); }}
        onBlur={e => { if (!e.currentTarget.contains(e.relatedTarget)) setRailHover(false); }}
        className={cn('no-scrollbar absolute inset-y-0 left-0 z-40 flex flex-col gap-1 overflow-y-auto overflow-x-hidden bg-card px-[10px] py-2.5 transition-[width,box-shadow] duration-200 ease-out',
          railOpen ? 'w-[236px]' : 'w-[60px]', railOpen && !railPinned && 'shadow-[0_16px_40px_rgba(0,0,0,.16)] dark:shadow-[0_16px_40px_rgba(0,0,0,.6)]')}>
        <div className="mb-2 flex h-[34px] shrink-0 items-center gap-2.5 pl-[3px]">
          <DropdownMenu align="start"
            trigger={p => (
              <button {...p} type="button" aria-label={`Switch workspace (${wsName})`} title={wsName} className="flex size-[34px] shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background">
                <I.check className="size-[15px]" />
              </button>
            )}
          items={[
              ...workspaces.map(w => ({ label: w.name, icon: <I.layers />, shortcut: w.id === ws ? '✓' : undefined, onSelect: () => { if (w.id !== ws) onSwitchWorkspace(w.id); } })),
              'sep',
              { label: 'Rename workspace…', icon: <I.pencil />, onSelect: () => setWsRename(true) },
            ]} />
          <span aria-hidden={!railOpen} className={cn('min-w-0 flex-1 truncate whitespace-nowrap text-sm font-semibold transition-opacity duration-150', railOpen ? 'opacity-100' : 'opacity-0')}>{wsName}</span>
          <button type="button" onClick={toggleRailPin} aria-pressed={railPinned} tabIndex={railOpen ? 0 : -1} aria-label={railPinned ? 'Let the sidebar close' : 'Keep the sidebar open'} title={railPinned ? 'Let the sidebar close' : 'Keep the sidebar open'}
            className={cn('flex size-[30px] shrink-0 items-center justify-center rounded-md transition-opacity hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring', railPinned ? 'bg-muted text-foreground' : 'text-muted-foreground', railOpen ? 'opacity-100' : 'pointer-events-none opacity-0')}>
            <I.panelLeft className="size-4" />
          </button>
        </div>
        {[
          { id: 'home', label: 'Home', icon: I.home, on: view === 'home' || view === 'overview', go: () => setView('home') },
          { id: 'inbox', label: 'Inbox', icon: I.inbox, badge: inboxCount, badgeTitle: `${inboxCount} quick ${inboxCount === 1 ? 'capture' : 'captures'} to sort`, on: view === 'tasks' && filter === 'inbox' && !query, go: () => { setView('tasks'); setFilter('inbox'); setQuery(''); } },
          { id: 'tasks', label: 'Tasks', icon: I.listCheck, on: view === 'tasks' && (filter !== 'inbox' || !!query), go: () => { setView('tasks'); if (filter === 'inbox') setFilter('open'); } },
          { id: 'projects', label: plural(labels.bucket), icon: I.layers, on: view === 'projects', go: () => setView('projects') },
          { id: 'docs', label: 'Documents', icon: I.file, badge: docs.filter(d => d.inbox).length, badgeTitle: 'new documents', on: view === 'docs', go: () => setView('docs') },
          { id: 'time', label: 'Timesheet', icon: I.timer, on: view === 'time', go: () => setView('time') },
          { id: 'report', label: 'Weekly report', icon: I.clipboard, on: view === 'report', go: () => setView('report') },
        ].map(v => (
          <button key={v.id} type="button" onClick={v.go} aria-current={v.on ? 'page' : undefined} aria-label={v.badge ? `${v.label}, ${v.badge} ${v.badgeTitle}` : v.label} title={railOpen ? undefined : v.label}
            className={cn('flex h-10 w-full shrink-0 items-center gap-3 rounded-[9px] pl-[10.5px] pr-2.5 text-left text-[13.5px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
              v.on ? 'bg-muted text-foreground' : 'text-muted-foreground hover:bg-muted hover:text-foreground')}>
            <span className="relative shrink-0">
              <v.icon className="size-[19px]" />
              {v.badge > 0 && !railOpen && <span className="tnum absolute -right-2.5 -top-2 h-[15px] min-w-[15px] rounded-full bg-blue-600 px-1 text-center text-[9.5px] font-semibold leading-[15px] text-white ring-2 ring-card">{v.badge}</span>}
            </span>
            <span className={cn('min-w-0 flex-1 truncate whitespace-nowrap transition-opacity duration-150', railOpen ? 'opacity-100' : 'opacity-0')}>{v.label}</span>
            {v.badge > 0 && railOpen && <span className="tnum shrink-0 rounded-full bg-blue-600 px-1.5 text-center text-[11px] font-medium leading-[18px] text-white">{v.id === 'docs' ? `${v.badge} new` : v.badge}</span>}
          </button>
        ))}
        <div className="flex-1" />
        <AccountMenu me={me} wsName={wsName} workspaces={workspaces} ws={ws} railOpen={railOpen} onStatus={patch => prof.updateUser(patch)}
          onProfile={() => setSettingsOpen('profile')} onSettings={() => setSettingsOpen(true)} onSwitchWorkspace={id => onSwitchWorkspace(id)} onSignOut={() => prof.update({ user: null })} />
      </nav>
      </div>
      <div className="flex min-w-0 flex-1 flex-col">
      <header className="shrink-0">
        {/* Slim top row (0.19.14): where you are, cloud sync and the window buttons. Drag it to move the window,
            double-click to maximize. Page actions stay in the page header below, away from Close. */}
        <div data-tauri-drag-region className="flex h-10 items-center pl-4 md:pl-6">
          <div data-tauri-drag-region className="flex min-w-0 flex-1 items-center gap-1.5 text-xs">
            <span className="pointer-events-none truncate text-muted-foreground">{wsName}</span>
            <span className="pointer-events-none text-muted-foreground/50">/</span>
            <span className="pointer-events-none shrink-0 truncate text-foreground/80">{pageName}</span>
          </div>
          <div className="mr-2 flex min-w-0 shrink items-center"><CloudNote onOpen={() => setCloudOpen(true)} /></div>
          <WindowControls />
        </div>
        <div data-tauri-drag-region className="flex min-h-[60px] items-center gap-4 px-4 pb-4 pt-1 md:px-6">
          <div data-tauri-drag-region className="min-w-[8rem] flex-1">
            <div ref={setHeadSlot} className="min-w-0" />
            {view === 'tasks' && (
              <PageTitle title={team.on && !(filter === 'inbox' && !query) ? <ScopeMenu scope={scope} onScope={setScope} teams={teamsList} myTeams={teamNames((team.me && team.me.teams) || [], teamsList)} /> : pageName}>
                <span className="text-sm text-muted-foreground">{query ? `Searching for “${query}”` : `${overview.open} open${viewMode === 'list' ? `, grouped by ${(labels[groupBy === 'project' ? 'platform' : groupBy] || '').toLowerCase()}` : ''}`}</span>
          {!query && overview.overdue > 0 && <button type="button" aria-pressed={dueFilter === 'overdue'} onClick={() => setDueFilter(d => d === 'overdue' ? '' : 'overdue')} title="Show only overdue tasks"
            className={cn('rounded-sm text-sm text-red-600 underline-offset-4 hover:underline dark:text-red-400', dueFilter === 'overdue' && 'font-medium underline')}>{overview.overdue} overdue</button>}
          {!query && overview.week > 0 && <button type="button" aria-pressed={dueFilter === 'week'} onClick={() => setDueFilter(d => d === 'week' ? '' : 'week')} title="Show only tasks due in the next 7 days"
            className={cn('rounded-sm text-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline', dueFilter === 'week' && 'font-medium text-foreground underline')}>{overview.week} due this week</button>}
              </PageTitle>
            )}
            {(view === 'archive' || view === 'trash') && <PageTitle title={pageName} />}
          </div>
          <div className="flex min-w-0 items-center gap-2">
          {/* Running timers live in the top bar (0.19.13). The old sidebar circle was too small for long times like 134h05. */}
          {running && (() => {
            const longest = runs.reduce((x, t) => elapsed(t) > elapsed(x) ? t : x, running);
            const one = runs.length === 1, name = running.title || 'Untitled';
            return (
              <DropdownMenu align="end" quiet className="w-72"
                trigger={p => (
                  <button {...p} type="button" onContextMenu={one ? e => { e.preventDefault(); openTask(running.id); } : undefined}
                    aria-label={one ? `Timer running: ${name}, ${fmt(elapsed(running))}` : `${runs.length} timers running, longest ${fmt(elapsed(longest))}`}
                    className="inline-flex h-9 shrink-0 items-center gap-2 rounded-lg border border-emerald-300 bg-emerald-50 pl-3 pr-2 text-emerald-700 transition-colors hover:bg-emerald-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring dark:border-emerald-800 dark:bg-[#052e22] dark:text-emerald-300 dark:hover:bg-emerald-950">
                    <span aria-hidden="true" className="size-2 shrink-0 rounded-full bg-emerald-500 ring-[3px] ring-emerald-200 dark:ring-emerald-800" />
                    <span className="hidden min-w-0 max-w-[12rem] truncate text-[13px] font-medium lg:inline">{one ? name : `${runs.length} timers`}</span>
                    <span aria-hidden="true" className="hidden h-4 w-px shrink-0 bg-emerald-300 dark:bg-emerald-800 lg:block" />
                    <span className="tnum shrink-0 font-mono text-[13px]">{<Elapsed task={one ? running : longest} />}</span>
                    <I.down className="size-3.5 shrink-0 opacity-70" />
                  </button>
                )}
                items={[
                  ...runs.map(t => ({ icon: <I.pause className="size-3.5 text-emerald-600 dark:text-emerald-400" />, label: <span className="flex min-w-0 flex-1 items-center gap-3"><span className="min-w-0 truncate">{t.title || 'Untitled'}</span><span className="tnum ml-auto shrink-0 font-mono text-xs text-muted-foreground">{<Elapsed task={t} />}</span></span>, onSelect: () => toggleTimer(t.id) })),
                  'sep',
                  one ? { icon: <I.arrowRight className="size-3.5" />, label: 'Open task', onSelect: () => openTask(running.id) }
                      : { icon: <I.pause className="size-3.5" />, label: `Pause all ${runs.length}`, onSelect: pauseAll },
                ]} />
            );
          })()}
          {view === 'home' && !query ? null : searchOpen || query ? (
            <div className="relative w-56">
              <I.search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
              <Input ref={searchRef} autoFocus value={query} onChange={e => { setQuery(e.target.value); if (view !== 'tasks') setView('tasks'); }} placeholder="Search all tasks" aria-label="Search all tasks"
                className="h-9 rounded-lg bg-card pl-9 pr-9 text-sm shadow-none"
                onBlur={() => { if (!query) setSearchOpen(false); }}
                onKeyDown={e => { if (e.key === 'Escape') { e.stopPropagation(); setQuery(''); setSearchOpen(false); e.currentTarget.blur(); } }} />
              {query && <button type="button" onClick={() => { setQuery(''); setSearchOpen(false); }} aria-label="Clear search" className="absolute right-3 top-1/2 -translate-y-1/2 rounded-sm opacity-60 hover:opacity-100"><I.x /></button>}
            </div>
          ) : (
            <button type="button" onClick={() => setSearchOpen(true)} aria-label="Search all tasks (/)"
              className="hidden h-9 w-56 min-w-[8.5rem] items-center gap-2 whitespace-nowrap rounded-lg border px-3 text-sm text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:inline-flex ui-control">
              <I.search className="size-4 shrink-0" /><span className="min-w-0 flex-1 truncate text-left">Search tasks</span><kbd className="font-mono text-[11px]">/</kbd>
            </button>
          )}
          <ThemeToggle />
          <DropdownMenu
            trigger={p => <Button {...p} variant="outline" size="icon" className="rounded-lg bg-card shadow-none" aria-label="More tools"><I.more /></Button>}
            quiet className="w-60"
            items={[
              { label: 'Automations', icon: <I.zap />, shortcut: rules.some(r => r.enabled) ? <span className="inline-flex items-center gap-1.5"><span className="size-1.5 rounded-full bg-green-500" />{rules.filter(r => r.enabled).length} on</span> : 'Off', onSelect: () => setRulesOpen(true) },
              { label: 'Statuses', icon: <I.circleDot />, onSelect: () => setStatusesOpen(true) },
              { label: plural(labels.platform), icon: <I.folder />, onSelect: () => setPlatformsOpen(true) },
              'sep',
              { label: 'Time summary', icon: <I.chart />, toggle: showSummary, onSelect: () => setShowSummary(v => !v) },
              { label: 'Archive', icon: <I.archive />, shortcut: Object.keys(archived).length || '', onSelect: () => setView('archive') },
              { label: 'Trash', icon: <I.trash />, shortcut: Object.keys(trash).length || '', onSelect: () => setView('trash') },
              'sep',
              { label: 'Settings', icon: <I.gear />, onSelect: () => setSettingsOpen(true) },
              { label: 'Keyboard shortcuts', icon: <I.keyboard />, shortcut: '?', onSelect: () => setSettingsOpen('shortcuts') },
              { label: 'What’s new', icon: <I.sparkles />, onSelect: openWhatsNew },
              ...(team.on ? [{ label: 'Team tour', icon: <I.info />, onSelect: onReplayTour }] : []),
            ]} />
          {primary && <Button className="shrink-0 shadow-none" onClick={primary.run}><I.plus />{primary.label}</Button>}
          </div>
        </div>
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto">
      <div className="w-full px-4 pb-10 md:px-6">

      {view === 'projects' ? (
        <BucketsView list={bucketList} tasks={all} scopeTasks={scopeTasks} onSetReason={setAddedReason} onMoveEnd={moveBucketEnd} noun={labels.bucket} onNew={() => setBucketEdit({ bucket: null })} onEdit={b => setBucketEdit({ bucket: b })}
          onDelete={b => setBucketDelete(b)} onOpen={n => openBucket(n === 'none' ? 'none' : n)} onStatus={setBucketStatus} onPlan={planBucket}
          onOpenTask={id => openTask(id)} onAddTask={n => createTask({ preset: { bucket: n === 'none' ? '' : n } })} focus={bucketFocus} onEditStatuses={() => setBucketStatusesOpen(true)} />
      ) : view === 'home' ? (
        <HomeView tasks={all} archived={Object.values(archived)} buckets={bucketList} docs={docs} onOpenTask={id => openTask(id)} onToggle={toggleTimer}
          onCapture={title => captureRef.current(title)} onGo={(v, f) => { setView(v); if (f) { setFilter(f); setQuery(''); } }}
          onOpenBucket={n => { setBucketFocus(n); setView('projects'); }} onOpenDoc={id => { setView('docs'); setDocFocus(id); }}
          greeting={homeGreeting} manager={isManager} noun={labels.bucket} onOverview={() => setView('overview')} />
      ) : view === 'overview' ? (
        <OverviewView buckets={bucketList} tasks={scopeTasks} members={team.on ? team.members : []} teams={teamsList} roles={rolesList} noun={labels.bucket}
          onOpenBucket={n => { setBucketFocus(n); setView('projects'); }} />
      ) : view === 'report' ? (
        <WeeklyReportView ws={ws} wsName={wsName} tasks={[...all, ...Object.values(archived)]} buckets={bucketList} stages={stages} labels={labels}
          onOpenTask={id => openTask(id)} onOpenBucket={n => { setBucketFocus(n); setView('projects'); }} />
      ) : view === 'time' ? (
        <TimesheetView tasks={[...all, ...Object.values(archived)]} stages={stages} labels={labels} onOpenTask={id => openTask(id)} onAddTime={init => setAddTime(init)}
          onDeleteSession={(t, x) => {
            const cur = tasksRef.current[t.id];
            if (!cur) { toast('This task is archived', 'Restore it to change its time.'); return; }
            saveMany([{ ...cur, sessions: (cur.sessions || []).filter(y => !(y.s === x.s && y.e === x.e)), timeSpent: Math.max(0, (cur.timeSpent || 0) - (x.e - x.s)) }]);
            toast('Time entry removed', `${fmtShort(x.e - x.s)} from “${cur.title || 'Untitled'}”`, { undo: true });
          }}
          onExportCsv={async d => {
            const esc = v => /[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v);
            const hrs = ms => (ms / 3600e3).toFixed(2);
            const lines = [[d.groupLabel, ...d.cols, 'Total (hours)'], ...d.rows.map(r => [r.name, ...r.vals.map(hrs), hrs(r.total)]), ['Total', ...d.colTotals.map(hrs), hrs(d.grand)]];
            const dest = await saveDialog({ defaultPath: `${d.title.replace(/[\\/:*?"<>|]/g, '-')}.csv`, filters: [{ name: 'CSV', extensions: ['csv'] }] });
            if (!dest) return;
            try { await invoke('write_text_file', { dest, content: '\ufeff' + lines.map(l => l.map(esc).join(',')).join('\r\n') }); toast('Timesheet saved', dest); } catch (e) { toast.error('Couldn’t save the timesheet', String(e)); }
          }}
          onPrint={d => {
            const h = s => String(s).replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
            const html = `<!doctype html><html><head><meta charset="utf-8"><title>${h(d.title)}</title><style>body{font:12px system-ui,-apple-system,"Segoe UI",sans-serif;color:#111;margin:32px}h1{font-size:18px;margin:0 0 4px}p{color:#666;margin:0 0 16px}table{border-collapse:collapse;width:100%}th,td{border-bottom:1px solid #ddd;padding:6px 8px;text-align:right}th:first-child,td:first-child{text-align:left}tfoot td{font-weight:600;border-top:2px solid #111}</style></head><body><h1>${h(d.title)}</h1><p>${h(wsName)}, hours:minutes</p><table><thead><tr><th>${h(d.groupLabel)}</th>${d.cols.map(c => `<th>${h(c)}</th>`).join('')}<th>Total</th></tr></thead><tbody>${d.rows.map(r => `<tr><td>${h(r.name)}</td>${r.vals.map(v => `<td>${fmtHM(v)}</td>`).join('')}<td>${fmtHM(r.total)}</td></tr>`).join('')}</tbody><tfoot><tr><td>Total</td>${d.colTotals.map(v => `<td>${fmtHM(v)}</td>`).join('')}<td>${fmtHM(d.grand)}</td></tr></tfoot></table></body></html>`;
            const f = document.createElement('iframe'); f.style.cssText = 'position:fixed;width:0;height:0;border:0;right:0;bottom:0';
            f.srcdoc = html; document.body.appendChild(f);
            f.onload = () => { try { f.contentWindow.focus(); f.contentWindow.print(); } catch (e) { toast.error('Couldn’t open printing', String(e)); } setTimeout(() => f.remove(), 60000); };
          }} />
      ) : view === 'archive' ? (
        <ArchiveView items={archived} days={settings.archiveDays} onDays={d => saveTeamSettings(x => ({ ...x, archiveDays: d }))}
          onRestore={id => { restoreTask(id); toast('Task restored'); }} onTrash={id => { trashTasks([id]); toast('Moved to Trash', undefined, { undo: true }); }} onCleanUp={() => setCleanUpOpen(true)} />
      ) : view === 'trash' ? (
        <TrashView items={trash} onRestore={id => { restoreTask(id); toast('Task restored'); }} onDeleteNow={t => setPurgeConfirm([t.id])} onEmpty={() => setPurgeConfirm(Object.keys(trash))} />
      ) : view === 'docs' ? (
        <DocumentsView onRefresh={() => scanFolders(true)} hasWatch={(settings.watchFolders || []).length > 0} docs={docs} tasks={all} focusId={docFocus} onFocused={() => setDocFocus(null)} dragOver={dragOver && !sheet.open && !addDocs.open} onAdd={fs => setAddDocs({ open: true, files: fs })} onDownload={downloadFile}
          onRemove={(file, taskId) => unlinkDoc(file, taskId)} onDelete={(f, dismiss) => { if (dismiss) { deleteDocEverywhere(stripMeta(f)); toast('Dismissed', f.name, { undo: true }); } else setDocDelete(f); }} onOpenTask={(id, isArchived) => { if (isArchived) setView('archive'); else openTask(id); }} onSetStatus={setDocStatus} onSeen={markDocSeen} onMerge={d => setMergeFor(d)} onAddVersion={addVersion} onUploadVersion={uploadVersion} onMakeCurrent={makeCurrent}
          onSetTags={setDocTags} onComment={addDocComment} onDeleteComment={deleteDocComment} onCommentTask={commentToTask} onQuoteTask={quoteToTask} onLinkTask={linkDocToTask} stages={stages} bucketNoun={(labels.bucket || 'bucket').toLowerCase()} onDropVersion={dropVersion} dropRef={docsDrop} meName={me.name || ''} />
      ) : (<>
      {showSummary && <TimeSummary tasks={all} onHide={() => setShowSummary(false)} />}

      {/* One row: status tabs, then Filter, Sort, the view switch and Columns (or Group by). Active filters and a changed sort show as chips below. */}
      <div className="mt-3 flex min-h-9 flex-wrap items-center gap-1.5">
        <FilterTabs label="Task status" value={query ? null : filter} onChange={id => { setFilter(id); if (query) setQuery(''); }}
          items={[{ id: 'inbox', label: 'Inbox', count: counts.inbox, badge: true, icon: <I.inbox className="size-3.5" /> }, { id: 'open', label: 'Open', count: counts.open }, ...STATUSES.map(st => ({ id: st.id, label: GROUP_HEAD[st.id], count: counts[st.id], dot: st.dot })), { id: 'all', label: 'All', count: counts.all }]} />
        <div className="ml-auto flex items-center gap-1.5">
          {(() => {
            const nOn = (bucketFilter.length > 0) + (projectFilter.length > 0) + !!dueFilter;
            return (<>
              <Popover align="end" className="w-64 p-1"
                trigger={({ open: isOpen, ...p }) => <button {...p} type="button" title={`Filter by ${labels.bucket.toLowerCase()}, ${labels.platform.toLowerCase()} or ${labels.deadline.toLowerCase()}`}
                  className={cn('inline-flex h-9 items-center gap-1.5 rounded-lg border px-2.5 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ui-control',
                    nOn ? 'border-blue-500/40 bg-blue-50 text-blue-700 dark:border-blue-500/50 dark:bg-blue-950/60 dark:text-blue-200' : 'text-muted-foreground hover:text-foreground')}>
                  <I.sliders className="size-3.5" />Filter{nOn ? <span className="tnum">· {nOn}</span> : null}</button>}>
                <FilterMenu f={filterCtx} />
              </Popover>
              <SortButton sorts={sorts} setSorts={setSorts} labels={labels} />
            </>);
          })()}
          <div role="group" aria-label="View" className="flex h-9 items-center gap-0.5 rounded-lg bg-muted p-1">
          {[['table', 'Table', <I.table />], ['list', 'Grouped', <I.rows />], ['board', 'Board', <I.kanban />]].map(([id, label, icon]) => (
            <button key={id} type="button" aria-pressed={viewMode === id} aria-label={`${id === 'list' ? 'List' : label} view`} title={label} onClick={() => setViewMode(id)}
              className={cn('flex h-7 w-8 items-center justify-center rounded-md transition-colors [&_svg]:size-3.5 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring',
                viewMode === id ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground')}>{icon}</button>
          ))}
          </div>
          {/* Columns (table) or Group by (grouped) sit beside the view switch; sorting moved to the chip row. */}
          {viewMode !== 'board' && (() => {
            const isTable = viewMode === 'table';
            const shownCols = TABLE_COLS.filter(c => c.key !== 'task' && !cols.hidden.includes(c.key)).length;
            const tip = isTable ? 'Columns' : `Group by ${labels[groupBy === 'project' ? 'platform' : groupBy].toLowerCase()}`;
            return (
              <Popover align="end" className="w-56 p-1"
                trigger={({ open: isOpen, ...p }) => <button {...p} type="button" title={tip} aria-label={isTable ? `Columns, ${shownCols} shown` : tip}
                  className={cn('inline-flex size-9 items-center justify-center rounded-lg border text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ui-control', isOpen && 'bg-muted text-foreground')}>
                  {isTable ? <I.columns className="size-4" /> : <I.layers className="size-4" />}</button>}>
                {isTable ? (
                  <div role="group" aria-label="Columns">
                    <div className="px-2 pb-1 pt-2 text-xs font-medium text-muted-foreground">Columns</div>
                    {orderedCols.filter(c => c.key !== 'task').map(c => (
                      <label key={c.key} className="flex h-8 cursor-default items-center gap-2.5 rounded-sm px-2 text-sm hover:bg-accent">
                        <Checkbox checked={!cols.hidden.includes(c.key)} onChange={v => hideCol(c.key, !v)} label={labels[c.key]} />{labels[c.key]}
                      </label>
                    ))}
                    <div className="-mx-1 my-1 h-px bg-border" />
                    <button type="button" onClick={() => setCols({ widths: {}, hidden: [], order: [] })} className="flex h-8 w-full items-center rounded-sm px-2 text-left text-sm text-muted-foreground hover:bg-accent hover:text-foreground">Show all, reset widths and order</button>
                  </div>
                ) : (
                  <div role="menu" aria-label="Group by">
                    <div className="px-2 pb-1 pt-2 text-xs font-medium text-muted-foreground">Group by</div>
                    {GROUP_OPTIONS.map(k => (
                      <button key={k} type="button" role="menuitemradio" aria-checked={groupBy === k} onClick={() => setGroupBy(k)}
                        className={cn('flex h-8 w-full items-center gap-2 rounded-sm px-2 text-left text-sm hover:bg-accent focus-visible:bg-accent focus-visible:outline-none', groupBy === k && 'font-medium')}>
                        <span className="min-w-0 flex-1 truncate">{labels[k === 'project' ? 'platform' : k]}</span>{groupBy === k && <I.check className="size-3.5 shrink-0" />}
                      </button>
                    ))}
                  </div>
                )}
              </Popover>
            );
          })()}
        </div>
      </div>
      {!query && <FilterChips f={filterCtx} sort={{ sorts, setSorts, labels }} />}
      {query && (() => {
        return (
          <div className="mt-2 flex min-h-9 flex-wrap items-center gap-1.5 rounded-lg border border-dashed px-3 py-1.5 text-xs text-muted-foreground">
            {query ? (
              <span className="inline-flex flex-wrap items-center gap-3">
                <span className="font-medium text-foreground">{shown.length} found</span>
                <label className="inline-flex items-center gap-1.5"><Checkbox checked={incArchived} onChange={setIncArchived} label="Include archived" />Include archived</label>
                {workspaces.length > 1 && <label className="inline-flex items-center gap-1.5"><Checkbox checked={allWs} onChange={setAllWs} label="All workspaces" />All workspaces</label>}
              </span>
            ) : null}
          </div>
        );
      })()}

      {viewMode === 'list' && all.length > 0 ? (
        <ListView tasks={shown} stages={stages} labels={labels} groupBy={groupBy} onOpen={openFromView} onToggle={toggleTimer} onAdd={preset => createTask({ preset })} />
      ) : viewMode === 'board' && all.length > 0 ? (
        <BoardView tasks={!query && filter === 'open' ? sorted : shown} stages={stages} onOpen={openFromView} onToggle={toggleTimer} onMove={moveToColumn} onAdd={preset => createTask({ preset })} />
      ) : (
      <div className="mt-3">
        {all.length === 0 ? (
          <Empty icon={<I.clipboard />} title="No tasks yet" description="Add one in the last row of the table, or use Create task to add an assignee, deadline and description.">
            <Button variant="outline" size="sm" onClick={createTask}><I.plus />Create task</Button>
          </Empty>
        ) : shown.length === 0 && query ? (
          <Empty icon={<I.search />} title={`No tasks match “${query}”`} description="Try a different word, or clear the search to see everything.">
            <Button variant="outline" size="sm" onClick={() => setQuery('')}>Clear search</Button>
          </Empty>
        ) : shown.length === 0 ? (
          <Empty icon={<I.clipboard />} title={filter === 'all' ? 'Nothing here yet' : filter === 'inbox' ? 'Inbox is empty' : filter === 'open' ? 'Nothing open' : `Nothing in ${GROUP_HEAD[filter].toLowerCase()}`} description="Try another filter or project to see the rest of your tasks.">
            <Button variant="outline" size="sm" onClick={() => { setFilter('all'); setProjectFilter([]); setBucketFilter([]); setDueFilter(''); }}>Show all tasks</Button>
          </Empty>
        ) : (
          <div ref={tableWrap} className="relative overflow-x-auto">
            {colDrag && <div aria-hidden="true" className="pointer-events-none absolute inset-y-0 z-20 w-0.5 -translate-x-1/2 rounded-full bg-foreground/60 transition-[left] duration-150 ease-in-out" style={{ left: colDrag.line }} />}
            {colDrag && <div aria-hidden="true" className="pointer-events-none fixed z-[90] inline-flex h-7 items-center rounded-md border bg-popover px-2.5 text-xs font-medium text-popover-foreground ui-float" style={{ left: colDrag.x + 12, top: colDrag.y + 10 }}>{colDrag.label}</div>}
            <table className="task-grid w-full table-fixed border-collapse text-[13px]" style={{ minWidth: visibleCols.reduce((n, c) => n + (c.key === 'task' ? 320 : colW(c)), 36) }}>
              <colgroup>
                {visibleCols.map(c => <col key={c.key} style={c.key === 'task' ? undefined : { width: colW(c) }} />)}
                <col style={{ width: 36 }} />
              </colgroup>
              <thead>
                <tr className="text-left text-xs text-muted-foreground">
                  {visibleCols.map(c => {
                                        const icon = { task: <span className="text-[11px] font-semibold">Aa</span>, status: <I.loader />, bucket: <I.layers />, assignee: <I.user />, deadline: <I.calendar />, priority: <I.flag />, time: <I.timer /> }[c.key];
                    return (
                      <th key={c.key} data-col={c.key} className={cn('relative h-8 p-0 font-normal transition-[background-color,opacity] duration-200 ease-in-out', colDrag && colDrag.key === c.key && 'bg-muted opacity-50', movedCol === c.key && 'bg-muted text-foreground')}>
                        <DropdownMenu align="start"
                          trigger={p => (
                            <button {...p} type="button" title={c.key === 'task' ? `${labels[c.key]}: rename` : `${labels[c.key]}: drag to move, click to rename, hide or resize`}
                              onPointerDown={e => startColDrag(e, c)}
                              className={cn('flex h-8 w-full items-center gap-1.5 px-2.5 text-left hover:bg-muted/60 hover:text-foreground focus-visible:outline-none focus-visible:bg-muted/60 [&_svg]:size-3.5', c.key !== 'task' && 'active:cursor-grabbing')}>
                              {icon}<span className="truncate">{labels[c.key]}</span>
                            </button>
                          )}
                          items={[
                            { label: 'Rename', icon: <I.pencil />, onSelect: () => setLabelEdit(c.key) },
                            ...(c.key === 'task' ? [] : (() => {
                              const vis = movableKeys.filter(k => !cols.hidden.includes(k)), i = vis.indexOf(c.key);
                              return [
                                ...(i > 0 ? [{ label: 'Move left', icon: <I.left />, onSelect: () => nudgeCol(c.key, -1) }] : []),
                                ...(i < vis.length - 1 ? [{ label: 'Move right', icon: <I.right />, onSelect: () => nudgeCol(c.key, 1) }] : []),
                              ];
                            })()),
                            ...(c.key === 'task' ? [] : [
                              { label: 'Hide column', icon: <I.eye />, onSelect: () => hideCol(c.key, true) },
                              ...(cols.widths[c.key] ? [{ label: 'Reset width', icon: <I.reset />, onSelect: () => setColWidth(c.key, null) }] : []),
                            ]),
                          ]} />
                        {c.key !== 'task' && (
                          <span role="separator" aria-orientation="vertical" aria-label={`Resize ${labels[c.key]}`} title="Drag to resize, double-click to reset"
                            onPointerDown={e => startResize(e, c)} onDoubleClick={() => setColWidth(c.key, null)}
                            className="absolute -right-1 top-0 z-10 h-full w-2 cursor-col-resize after:absolute after:inset-y-1 after:left-[3px] after:w-0.5 after:rounded after:bg-transparent hover:after:bg-foreground/30" />
                        )}
                      </th>
                    );
                  })}
                  <th className="h-8"><span className="sr-only">Actions</span></th>
                </tr>
              </thead>
              <tbody>
                {(hasMoreRows ? shown.slice(0, rowLimit) : shown).map(t => {
                  const d = due(t), on = !!t.timerStartedAt, done = t.status === 'done';
                  const blocker = t.status === 'blocked' && tasks[t.blockedBy];
                  const cell = 'h-10 px-2.5 align-middle';
                  return (
                    <tr key={t.id} data-task-id={t.id} className={cn('group transition-colors hover:bg-muted/40', on && 'bg-accent/60')}>
                      <td className={cn(cell, 'group/title')}>
                        {renaming === t.id ? (
                          <input autoFocus defaultValue={t.title} aria-label="Task title"
                            className="h-7 w-full rounded-md border px-1.5 text-[13px] font-medium focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring ui-field"
                            onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') { e.stopPropagation(); setRenaming(null); } }}
                            onBlur={e => { const v = e.target.value.trim(); if (v && v !== t.title) updateTask(t.id, { title: v }); setRenaming(null); }} />
                        ) : (
                          <div className="flex min-w-0 items-center gap-2">
                            {done ? <span className="size-6 shrink-0" aria-hidden="true" /> : (
                              <button type="button" onClick={() => toggleTimer(t.id)} aria-label={`${on ? 'Stop' : 'Start'} timer for ${t.title || 'Untitled'}`} title={on ? 'Stop timer' : 'Start timer'} data-on={on ? '' : undefined}
                                className={cn('row-play flex size-6 shrink-0 items-center justify-center rounded-full border transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring [&_svg]:size-3',
                                  on ? 'border-emerald-500 bg-emerald-500 text-white hover:bg-emerald-600' : 'text-muted-foreground hover:border-foreground/30 hover:text-foreground')}>
                                {on ? <I.pause /> : <I.play className="translate-x-px" />}
                              </button>
                            )}
                            <button type="button"
                              onClick={() => openTask(t.id)}
                              onAuxClick={e => { if (e.button === 1) { e.preventDefault(); openTask(t.id); } }}
                              onMouseDown={e => { if (e.button === 1) e.preventDefault(); }}
                              className={cn('min-w-[5rem] truncate text-left font-medium hover:underline underline-offset-4 focus-visible:outline-none focus-visible:underline', done && 'text-muted-foreground line-through', !t.title && 'font-normal text-muted-foreground')}>{t.title || 'Untitled'}</button>
                            {(() => {
                              const editing = cellEdit && cellEdit.id === t.id && cellEdit.field === 'project';
                              return t.project ? (
                                // 0.19.14: icon only. The name floats open over the row on hover or focus (see .pchip in index.css).
                                <span className="pchip-slot">
                                  <button type="button" onClick={e => openCell(t.id, 'project', e.currentTarget)} title={`Change ${labels.platform.toLowerCase()}`} aria-label={`${labels.platform}: ${t.project}`} data-open={editing ? '' : undefined}
                                    className={cn('pchip inline-flex h-5 items-center rounded-md border px-1 text-[11px] text-foreground/75 hover:border-foreground/25 hover:text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring ui-field', editing && 'border-foreground/30 text-foreground')}>
                                    <PIcon name={t.project} className="size-3 shrink-0 text-muted-foreground" /><span className="pchip-name"><span><span>{t.project}</span></span></span>
                                  </button>
                                </span>
                              ) : t.inbox ? null : (
                                <button type="button" onClick={e => openCell(t.id, 'project', e.currentTarget)} title={`Add a ${labels.platform.toLowerCase()}`}
                                  className={cn('inline-flex h-5 shrink-0 items-center rounded-md border border-dashed px-1.5 text-[11px] text-muted-foreground opacity-0 transition-opacity hover:text-foreground focus-visible:opacity-100 focus-visible:outline-none group-hover:opacity-100 [@media(hover:none)]:opacity-100', editing && 'opacity-100')}>
                                  + {labels.platform}
                                </button>
                              );
                            })()}
                            <span className="flex shrink-0 items-center gap-2 text-[11px] text-muted-foreground">
                              {blocker && <button type="button" title={`Blocked by “${blocker.title}”`} onClick={() => openTask(t.blockedBy)} className="text-red-600 dark:text-red-400"><I.ban className="size-3" /></button>}
                              {(t.checklist || []).length > 0 && <span className="tnum inline-flex items-center gap-0.5" title="Checklist"><I.listCheck className="size-3" />{t.checklist.filter(c => c.done).length}/{t.checklist.length}</span>}
                              {(t.files || []).length > 0 && <span className="tnum inline-flex items-center gap-0.5" title="Documents"><I.paperclip className="size-3" />{t.files.length}</span>}
                              {t.generatedFrom && <span title="Created by an automation"><I.zap className="size-3" /></span>}
                            </span>
                            {t.inbox && (
                              <button type="button" onClick={() => acceptTask(t.id)} title="Move to Open"
                                className="inline-flex h-5 shrink-0 items-center rounded-full border px-2 text-[11px] font-medium text-foreground hover:bg-muted focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring ui-fill">Accept</button>
                            )}
                            <button type="button" onClick={() => setRenaming(t.id)} aria-label={`Rename ${t.title}`} title="Rename"
                              className="ml-auto inline-flex size-6 shrink-0 items-center justify-center rounded-md border text-muted-foreground opacity-0 transition-opacity hover:text-foreground focus-visible:opacity-100 focus-visible:outline-none group-hover/title:opacity-100 [@media(hover:none)]:opacity-100 ui-fill">
                              <I.pencil className="size-3" />
                            </button>
                          </div>
                        )}
                      </td>
                      {[
                        ['status', <DefPill def={statusDef(t, stages)} />],
                        ['bucket', t.bucket
                          ? <span className="flex min-w-0 items-center gap-1.5"><I.layers className="size-3.5 shrink-0 text-muted-foreground/70" /><span className="truncate">{t.bucket}</span></span>
                          : <span className="text-muted-foreground/60">Empty</span>],
                        ['assignee', t.assignee
                          ? <span className="flex min-w-0 items-center gap-1.5"><PersonHover name={t.assignee}><Avatar name={t.assignee} className="h-5 w-5 [&_span]:text-[9px]" /></PersonHover><span className="truncate">{t.assignee}</span></span>
                          : <span className="text-muted-foreground/60">Empty</span>],
                        ['deadline', t.deadline ? <span className={cn('inline-flex items-center gap-1 whitespace-nowrap', dueCls[d.tone])} title={deadlineLock(t) ? lockText(deadlineLock(t), labels.bucket, t.deadline !== deadlineLock(t).end) : undefined}>{d.text}{deadlineLock(t) && t.deadline === deadlineLock(t).end && <I.layers className="size-3 shrink-0 opacity-50" aria-label={`${labels.bucket} end date`} />}</span> : <span className="text-muted-foreground/60">Empty</span>],
                        ['priority', <span className={cn(done && 'opacity-50')}><PriorityPill priority={t.priority} /></span>],
                        ['time', null],
                      ].filter(([field]) => !cols.hidden.includes(field)).sort((a, b) => movableKeys.indexOf(a[0]) - movableKeys.indexOf(b[0])).map(([field, content]) => {
                        const dim = colDrag && colDrag.key === field && 'opacity-50';
                        if (field === 'time') return (
                          <td key="time" className={cn(cell, 'px-1 transition-opacity duration-150', dim)}>
                            <span className={cn('tnum inline-flex h-6 w-full items-center px-1.5 text-xs', on ? 'font-semibold text-emerald-600 dark:text-emerald-400' : elapsed(t) ? 'text-foreground/80' : 'text-muted-foreground/60')}>{<Elapsed task={t} />}</span>
                          </td>
                        );
                        const active = cellEdit && cellEdit.id === t.id && cellEdit.field === field;
                        return (
                          <td key={field} tabIndex={0} role="button" aria-label={`Change ${(labels[field] || field).toLowerCase()} of ${t.title || 'Untitled'}`}
                            onClick={e => openCell(t.id, field, e.currentTarget)}
                            onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openCell(t.id, field, e.currentTarget); } }}
                            className={cn(cell, 'cursor-pointer transition-[background-color,opacity] duration-150 hover:bg-muted/60 focus-visible:outline-none focus-visible:shadow-[inset_0_0_0_1px_hsl(var(--ring))]', active && 'bg-muted/60 shadow-[inset_0_0_0_1px_hsl(var(--ring))]', dim)}>
                            <div className="flex min-w-0 items-center">{content}</div>
                          </td>
                        );
                      })}
                      <td className="h-10 px-0.5 text-center">
                        <div className="opacity-0 transition-opacity focus-within:opacity-100 group-hover:opacity-100 [@media(hover:none)]:opacity-100">
                          <DropdownMenu
                            trigger={p => <Button {...p} variant="ghost" size="icon-sm" className="h-7 w-7" aria-label={`Actions for ${t.title}`}><I.more /></Button>}
                            items={[
                              { label: 'Open', icon: <I.pencil />, onSelect: () => openTask(t.id) },
                              { label: on ? 'Pause timer' : 'Start timer', icon: on ? <I.pause /> : <I.play />, onSelect: () => toggleTimer(t.id) },
                              ...(done ? [] : [{ label: 'Mark as done', icon: <I.check />, onSelect: () => markDone(t.id) }]),
                              { label: 'Duplicate', icon: <I.copy />, onSelect: () => duplicate(t.id) },
                              'sep',
                              { label: 'Delete', icon: <I.trash />, destructive: true, onSelect: () => askDelete(t.id) },
                            ]} />
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {hasMoreRows && <div ref={moreRows} aria-hidden="true" className="h-px" />}
          </div>
        )}
        <form onSubmit={addQuick} className="flex h-9 items-center gap-2 px-2.5 text-[13px]" autoComplete="off">
          <I.plus className="size-3.5 text-muted-foreground" />
          <input value={quick} onChange={e => setQuick(e.target.value)} placeholder="New task" aria-label="New task title"
            className="h-8 min-w-0 flex-1 bg-transparent placeholder:text-muted-foreground focus-visible:outline-none" />
          {quick && <Kbd>Enter ↵</Kbd>}
        </form>
      </div>
      )}
      {extraResults.map(r => (
        <div key={r.key} className="mt-4">
          <div className="mb-1.5 text-xs font-medium text-muted-foreground">{r.title} ({r.items.length})</div>
          {r.items.length > 0 && (
            <Card className="divide-y overflow-hidden">
              {r.items.slice(0, 30).map(t => (
                <button key={t.id} type="button" onClick={() => r.onPick(t)} className="flex h-10 w-full items-center gap-3 px-4 text-left text-[13px] hover:bg-muted/50">
                  <span className={cn('size-2 shrink-0 rounded-full', STATUS_COLORS[statusDef(t, r.key === 'archive' ? stages : []).color])} />
                  <span className="min-w-0 flex-1 truncate font-medium">{t.title || 'Untitled'}</span>
                  {t.project && <span className="max-w-[10rem] truncate text-xs text-muted-foreground">{t.project}</span>}
                  <I.right className="size-3.5 text-muted-foreground" />
                </button>
              ))}
            </Card>
          )}
        </div>
      ))}
      </>)}

      </div>
      </div>
      </div>
      </div>
      </>

      <TaskSheet bucketMap={bucketMap} bucketEnds={bucketEnds} oneAtATime={!!prefs.oneAtATime} onPick={id => setSheet({ open: true, id })} onAccept={acceptTask} mode={standaloneId ? 'window' : openMode} onMode={onSheetMode} onPopOut={popOut} open={sheet.open} task={sheetTask} people={people} members={team.on ? team.members : null} teams={team.on ? teamsList : null} stages={stages} labels={labels} buckets={bucketNames} dropRef={sheetDrop} projects={projects} rules={rules} allTasks={all} onOpen={id => openTask(id)} onPatch={patch} onClose={closeSheet}
        onSave={saveSheet} onDiscardEmpty={discardEmpty} onDelete={() => askDelete(sheet.id)} onToggle={toggleTimer} onReset={resetTimer}
        storageOk={storageOk} busy={busy} onUpload={uploadMany} onAttach={attach} onPreview={setPreview} onDownload={downloadFile}
        onRemoveFile={(file, taskId) => unlinkDoc(file, taskId)} onLinkExisting={id => setLinkFor(id)} onDiscard={fs => fs.forEach(f => deleteIfUnused(f, []))} />
      <AlertDialog open={!!confirmId} title="Move this task to the Trash?"
        description={`“${(tasks[confirmId] || {}).title || 'Untitled'}” goes to the Trash, where you can restore it for ${TRASH_DAYS} days. After that it’s deleted for good. Its documents are kept.`}
        confirmLabel="Move to Trash" onConfirm={doDelete} onCancel={() => setConfirmId(null)} />
      {cellEdit && tasks[cellEdit.id] && (
        <CellEditor key={cellEdit.id + cellEdit.field} edit={cellEdit} task={{ ...tasks[cellEdit.id], status: S[tasks[cellEdit.id].status] ? tasks[cellEdit.id].status : 'todo' }}
          ctx={{ update: updateTask, deadlineLock, people, projects, buckets: bucketNames, bucketInfo, ensureBucket, labels, stages, ensureProject, addStage, deleteStage, editStatuses: () => setStatusesOpen(true) }} onClose={() => setCellEdit(null)} />
      )}
      <BucketStatusesDialog open={bucketStatusesOpen} buckets={bucketList} noun={labels.bucket} onClose={() => setBucketStatusesOpen(false)} onSave={saveBucketStatuses} />
      <StatusesDialog open={statusesOpen} stages={stages} tasks={all} onClose={() => setStatusesOpen(false)}
        onSave={list => { saveStages(list); setStatusesOpen(false); if (canAdmin) toast('Statuses saved'); }} />
      <BucketDialog open={!!bucketEdit} noun={labels.bucket} bucket={bucketEdit && bucketEdit.bucket} names={bucketNames} onClose={() => setBucketEdit(null)} onSave={saveBucket}
        handoffs={st => pendingHandoffs(bucketEdit && bucketEdit.bucket ? bucketEdit.bucket : {}, st).length} />
      <AlertDialog open={!!readyAsk} destructive={false} cancelLabel="Not now" confirmLabel={`Move to ${BS.ready ? BS.ready.label : 'Ready for dev'}`}
        title={readyAsk ? `All ${readyAsk.total} ${readyAsk.total === 1 ? 'task' : 'tasks'} in ${readyAsk.name} are done` : ''}
        description={readyAsk ? `Move ${readyAsk.name} to ${BS.ready ? BS.ready.label : 'Ready for dev'}?${readyAsk.handoffs ? ` That creates its ${readyAsk.handoffs} handoff ${readyAsk.handoffs === 1 ? 'task' : 'tasks'}.` : ''}` : ''}
        onConfirm={() => { const n = readyAsk.name; setReadyAsk(null); setBucketStatus(n, 'ready'); }} onCancel={() => setReadyAsk(null)} />
      <AlertDialog open={!!bucketDelete} title={`Delete “${bucketDelete ? bucketDelete.name : ''}”?`}
        description={`The tasks stay; they just won’t have a ${labels.bucket.toLowerCase()} anymore.`}
        confirmLabel={`Delete ${labels.bucket.toLowerCase()}`} onConfirm={deleteBucket} onCancel={() => setBucketDelete(null)} />
      <PlatformsDialog open={platformsOpen} onClose={() => setPlatformsOpen(false)} list={projectList} tasks={all} noun={labels.platform}
        onCreate={name => writeProject(null, { name })} onRename={(p, name) => writeProject(p, { name, color: p.color })} onIcon={(p, icon) => writeProject(p, { name: p.name, color: p.color, icon: icon === 'folder' ? null : icon })} onDelete={p => setProjectDelete(p)} />
      <NameDialog open={!!labelEdit} title="Rename column" value={labelEdit ? labels[labelEdit] : ''}
        defaultValue={labelEdit ? ({ ...LABEL_DEFAULTS, ...(WS_LABELS[ws] || {}) })[labelEdit] : ''}
        hint={`Used everywhere in ${wsName}: the table, filters and the task panel.`}
        onClose={() => setLabelEdit(null)} onSave={v => { saveLabels(l => ({ ...l, [labelEdit]: v })); setLabelEdit(null); }} />
      <NameDialog open={wsRename} title="Rename workspace" value={wsName} onClose={() => setWsRename(false)}
        onSave={v => { onRenameWorkspace(ws, v); setWsRename(false); }} />
      <CleanUpDialog open={cleanUpOpen} items={archived} onClose={() => setCleanUpOpen(false)}
        onConfirm={ids => { trashTasks(ids); setCleanUpOpen(false); toast(`${ids.length} ${ids.length === 1 ? 'task' : 'tasks'} moved to Trash`, `They’re deleted for good after ${TRASH_DAYS} days.`); }} />
      <AlertDialog open={!!purgeConfirm} title={purgeConfirm && purgeConfirm.length > 1 ? `Delete ${purgeConfirm.length} tasks for good?` : 'Delete this task for good?'}
        description="This can’t be undone. Their documents stay in Documents, marked “No task”."
        confirmLabel="Delete for good" onConfirm={() => { purgeTrash(purgeConfirm); setPurgeConfirm(null); toast('Deleted for good'); }} onCancel={() => setPurgeConfirm(null)} />
      <AlertDialog open={!!projectDelete} title={`Delete “${projectDelete ? projectDelete.name : ''}”?`}
        description={projectDelete ? (() => {
          const n = norm(projectDelete.name);
          const tc = all.filter(t => norm(t.project) === n).length;
          const rc = rules.filter(r => norm(r.project) === n || ((r.action === 'copy' || r.action === 'move') && norm(r.target) === n)).length;
          return `The tasks stay. ${tc ? `${tc} ${tc === 1 ? 'task moves' : 'tasks move'} to “No ${labels.platform.toLowerCase()}”. ` : ''}${rc ? `${rc} ${rc === 1 ? 'automation that uses' : 'automations that use'} this ${labels.platform.toLowerCase()} will be removed.` : ''}`;
        })() : ''}
        confirmLabel={`Delete ${labels.platform.toLowerCase()}`} onConfirm={deleteProject} onCancel={() => setProjectDelete(null)} />
      <AutomationsDialog open={rulesOpen} onClose={() => setRulesOpen(false)} onOpenNotifications={() => { setRulesOpen(false); setSettingsOpen('notifications'); }} rules={rules} projects={projects} people={people} me={me.name} bucketNoun={labels.bucket} stages={stages} buckets={bucketNames}
        onSave={list => { saveRules(list); setRulesOpen(false); if (canAdmin) toast('Automations saved'); }} />
      {paletteOpen && <CommandPalette open onClose={() => setPaletteOpen(false)} items={paletteItems} />}
      <WhatsNewDialog open={!!whatsNew} items={whatsNew || []} onClose={() => setWhatsNew(null)} />
      <SettingsDialog open={!!settingsOpen} page={typeof settingsOpen === 'string' ? settingsOpen : 'general'} onClose={() => setSettingsOpen(false)} prefs={prefs} onPrefs={savePrefs} wsName={wsName} shortcutError={shortcutError}
        onRenameWorkspace={v => onRenameWorkspace(ws, v)} labels={labels} onLabel={(k, v) => saveLabels(l => ({ ...l, [k]: v }))}
        counts={{ stages: statusList(stages).length, bucketStatuses: BUCKET_STATUSES.length, platforms: projectList.length }}
        onEditStatuses={() => { setSettingsOpen(false); setStatusesOpen(true); }} onEditBucketStatuses={() => { setSettingsOpen(false); setBucketStatusesOpen(true); }} onEditPlatforms={() => { setSettingsOpen(false); setPlatformsOpen(true); }}
        teamsList={teamsList} rolesList={rolesList} onSaveTeams={guard(onSaveTeams)} onSaveRoles={guard(onSaveRoles)} teamTaskCounts={teamTaskCounts}
        onMoveTasks={(from, to) => { const moved = Object.values(tasksRef.current).filter(t => (t.teams || []).includes(from)).map(t => ({ ...t, teams: [...new Set(t.teams.filter(x => x !== from).concat(to ? [to] : []))] })); if (moved.length) saveMany(moved); }}
        rules={myNotes || rules} onRules={myNotes ? list => savePrefs({ [notifyKey]: list.filter(isNote) }) : saveRules} projects={projects}
        onOpenCloud={() => setCloudOpen(true)} onBackup={backup} onRestore={chooseRestore} onOpenDataFolder={() => invoke('open_data_folder').catch(e => toast.error('Couldn’t open the folder', String(e)))}
        updater={up} onWhatsNew={() => { setSettingsOpen(false); openWhatsNew(); }}
        watch={settings.watchFolders || []} status={watchStatus} onAddFolder={addWatchFolder} onSubfolders={setFolderSubfolders}
        onRemoveFolder={path => saveSettings(x => ({ ...x, watchFolders: (x.watchFolders || []).filter(w => w.path !== path) }))}
        prof={prof} workspaces={workspaces} ws={ws} onSwitchWorkspace={id => onSwitchWorkspace(id)} onSignOut={() => prof.update({ user: null })} />
      <AlertDialog open={!!watchOffer} title={watchOffer ? (watchOffer.why === 'missed' ? `${watchOffer.files.length} ${watchOffer.files.length === 1 ? 'file wasn’t' : 'files weren’t'} picked up` : `Add the ${watchOffer.files.length} ${watchOffer.files.length === 1 ? 'file' : 'files'} already in this folder?`) : ''}
        description={watchOffer ? `${watchOffer.path}: ${watchOffer.files.slice(0, 4).map(f => f.name).join(', ')}${watchOffer.files.length > 4 ? ` and ${watchOffer.files.length - 4} more` : ''}. ${watchOffer.why === 'missed' ? 'Add them to the Documents Inbox now?' : 'From now on, new files arrive in the Inbox by themselves.'}` : ''}
        confirmLabel="Add to Inbox" cancelLabel="Only new files" destructive={false} onConfirm={acceptOffer} onCancel={() => { const o = watchOffer; setWatchOffer(null); if (o && o.why === 'existing') toast('Watching folder', o.path); }} />
      <AddTimeDialog init={addTime} tasks={all} onClose={() => setAddTime(null)}
        onSave={(taskId, s0, e0) => {
          const t = tasksRef.current[taskId]; if (!t) return;
          saveMany([{ ...t, sessions: [...(t.sessions || []), { s: s0, e: e0, manual: true }].sort((a, b) => a.s - b.s), timeSpent: (t.timeSpent || 0) + (e0 - s0) }]);
          setAddTime(null); toast('Time added', `${fmtShort(e0 - s0)} to “${t.title || 'Untitled'}”`, { undo: true });
        }} />
      {!idle && <PausedTimersDialog note={pausedNote} tasks={tasks} oneAtATime={prefs.oneAtATime} onResume={resumeTimers} onClose={closePausedNote} />}
      <IdleDialog idle={idle} onKeep={() => resolveIdle('keep')} onRemove={() => resolveIdle('remove')} onRemoveStop={() => resolveIdle('stop')} />
      {quickAdd && (
        <Dialog open onClose={() => setQuickAdd(false)} title="Quick add" className="max-w-2xl">
          <CaptureBox compact lists={{
              labels: { bucket: labels.bucket, platform: labels.platform },
              buckets: bucketList.map(b => { const st = BS[bucketStatus(b)] || {}; return { name: b.name, dot: st.dot, note: st.label, done: bucketStatus(b) === 'done' }; }),
              platforms: projectList.map(p => ({ name: p.name, dot: colorOf(p.name).dot })) }}
            maxHeight={Math.max(72, Math.round(window.innerHeight * 0.3))}
            onCancel={() => setQuickAdd(false)}
            onSave={({ title, bucket, project }) => { if (title) captureRef.current(title, { bucket, project }); setQuickAdd(false); }} />
          <p className="-mt-2 text-xs text-muted-foreground">Enter saves. Type @ to pick a {labels.bucket.toLowerCase()} and # to pick a {labels.platform.toLowerCase()}.</p>
        </Dialog>
      )}
      <MergeDocsDialog doc={mergeFor} docs={docs} onClose={() => setMergeFor(null)} onMerge={mergeDocs} />
      <AddDocsDialog library={docs} open={addDocs.open} files={addDocs.files} setFiles={fn => setAddDocs(a => ({ ...a, files: typeof fn === 'function' ? fn(a.files) : fn }))} tasks={all} busy={busy}
        onClose={() => setAddDocs({ open: false, files: [] })} onSubmit={submitDocs} />
      <PreviewDialog file={preview} onClose={() => setPreview(null)} onDownload={downloadFile} />
      <LinkDocsDialog taskId={linkFor} library={docs} linkedIds={linkFor && tasks[linkFor] ? (tasks[linkFor].files || []).map(f => f.id) : []} onClose={() => setLinkFor(null)}
        onLink={(taskId, picked) => { attach(taskId, picked.map(stripMeta)); const ids = picked.map(d => d.id); saveLooseDocs(l => l.filter(x => !ids.includes(x.id))); setLinkFor(null); }} />
      <AlertDialog open={!!docDelete} title={`Delete “${docDelete ? docDelete.name : ''}”?`}
        description={docDelete ? (docDelete.links.length ? `It will be removed from ${docDelete.links.length === 1 ? 'this task' : `these ${docDelete.links.length} tasks`}: ${docDelete.links.slice(0, 5).map(l => `“${l.task.title || 'Untitled'}”`).join(', ')}${docDelete.links.length > 5 ? ' and more' : ''}.` : 'It isn’t linked to any task.') : ''}
        confirmLabel="Delete document" onConfirm={() => { const f = docDelete; setDocDelete(null); deleteDocEverywhere(stripMeta(f)); toast('Document deleted', f.name, { undo: true }); }} onCancel={() => setDocDelete(null)} />
      <CloudDialog open={cloudOpen} onClose={() => setCloudOpen(false)} prof={prof} />
      <AlertDialog open={!!restoreSrc} title="Restore from this backup?"
        description={'Everything currently in the app (tasks, documents, automations and profile) will be replaced with the contents of the backup. Consider backing up first.' + (cloudStatus().email ? ' Your team’s data in the cloud isn’t replaced: afterwards you choose whether ' + MY + ' uses the cloud’s data or combines both.' : '')}
        confirmLabel="Replace and restore" onConfirm={doRestore} onCancel={() => setRestoreSrc(null)} />
      {dragOver && (
        <div className={cn('pointer-events-none fixed inset-3 z-[95] flex justify-center rounded-xl border-2 border-dashed border-primary anim-fade', dropHint ? 'items-end bg-background/30 pb-8' : 'items-center bg-background/70')}>
          <div className="max-w-[80%] truncate rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground shadow-lg">
            {sheet.open ? 'Drop to attach to this task' : addDocs.open ? 'Drop to add to the list' : dropHint || 'Drop to add documents'}
          </div>
        </div>
      )}
    </div>
  );
}

const HASH = new URLSearchParams((window.location.hash || '').replace(/^#/, ''));
const STANDALONE_ID = HASH.get('task');
const STANDALONE_WS = HASH.get('ws') || 'product';
const DEFAULT_WORKSPACES = [{ id: 'product', name: 'Product' }, { id: 'marketing', name: 'Marketing' }];

// Product and Marketing (and any you add later): each has its own tasks, statuses and settings.
// The same file holds the team's teams and job roles (0.20), which are shared by every workspace.
function useWorkspaces() {
  const [doc, setDoc] = useState(null);
  const docRef = useRef(null); docRef.current = doc;
  const [active, setActive] = useState(() => { try { return STANDALONE_ID ? STANDALONE_WS : (localStorage.getItem('tasks-ws') || 'product'); } catch (e) { return 'product'; } });
  const save = n => { setDoc(n); persist('workspaces', n); };
  useEffect(() => {
    let un = () => {};
    invoke('read_store', { name: 'workspaces' }).then(raw => {
      const v = raw ? JSON.parse(raw) : null;
      if (v && Array.isArray(v.list) && v.list.length) setDoc({ version: 1, ...v });
      else save({ version: 1, ...(v || {}), list: DEFAULT_WORKSPACES });
      // A workspace, team or role added or renamed on another PC.
      un = cloudLive('workspaces', patch => {
        const cur = docRef.current || { version: 1, list: DEFAULT_WORKSPACES }, n = { ...cur };
        if (Array.isArray(patch['m/list']) && patch['m/list'].length) n.list = patch['m/list'];
        ['teams', 'roles'].forEach(f => { if (`m/${f}` in patch) { if (Array.isArray(patch[`m/${f}`])) n[f] = patch[`m/${f}`]; else delete n[f]; } });
        save(n);
      }, v);
    }).catch(() => setDoc({ version: 1, list: DEFAULT_WORKSPACES }));
    // Task windows hear about changes from the main window.
    const l = listen('tasks-workspaces', e => { if (e.payload && e.payload.from !== WINDOW_LABEL) setDoc(e.payload.doc); });
    return () => { un(); l.then(f => f()).catch(() => {}); };
  }, []);
  const update = f => { const cur = docRef.current || { version: 1, list: DEFAULT_WORKSPACES }; const n = { ...cur, ...f(cur) }; save(n); emit('tasks-workspaces', { from: WINDOW_LABEL, doc: n }).catch(() => {}); };
  const list = (doc && doc.list) || DEFAULT_WORKSPACES;
  const switchTo = id => { setActive(id); if (!STANDALONE_ID) { try { localStorage.setItem('tasks-ws', id); } catch (e) {} } };
  const rename = (id, name) => update(d => ({ list: d.list.map(w => w.id === id ? { ...w, name } : w) }));
  return {
    list, ready: !!doc, active: list.some(w => w.id === active) ? active : 'product', switchTo, rename,
    teams: (doc && Array.isArray(doc.teams)) ? doc.teams : DEFAULT_TEAMS,
    roles: (doc && Array.isArray(doc.roles)) ? doc.roles : DEFAULT_ROLES,
    saveTeams: t => update(() => ({ teams: t })), saveRoles: r => update(() => ({ roles: r })),
  };
}

export default function Root() {
  if (HASH.get('capture')) return <QuickCaptureWindow />;
  return <MainRoot />;
}

// What the cloud's profiles table holds about you (0.19.13).
const profileOf = u => (u ? { name: u.name || '', role: u.role || '', phone: u.phone || '', photo: photoOf(u) || '', status: u.status || '', statusNote: u.statusNote || '', statusUntil: u.statusUntil || null, timeZone: u.timeZone || '', editedAt: u.editedAt || 0 } : null);

/* Workspaces that aren't open (0.20.3). Their time-based automations run every minute and their archiving
   and Trash cleanup every hour, as they do for the open workspace, so a deadline in Marketing still fires
   while you work in Product. Only the main window does this. */
const sameJ = (a, b) => JSON.stringify(a) === JSON.stringify(b);
// The fields a background run changed, laid over the task as it is now (someone may have edited it meanwhile).
const replay = (base, after, cur) => {
  if (!base) return after; // a new task
  if (!cur) return null; // deleted meanwhile
  const x = { ...cur };
  new Set([...Object.keys(base), ...Object.keys(after)]).forEach(k => { if (!sameJ(base[k], after[k])) { if (after[k] === undefined) delete x[k]; else x[k] = after[k]; } });
  return x;
};
async function runBackgroundWorkspace(ws, team, house) {
  const dname = storeFor('data', ws), aname = storeFor('archive', ws);
  const d = await cloudReadStore(dname);
  if (!d) return; // not created yet, or its file can't be read
  const prefs = readPrefs();
  const rules = (Array.isArray(d.rules) ? d.rules : ws === 'product' ? DEFAULT_RULES : []).map(normalizeRule).map(ruleIn);
  const isNote = r => r.action === 'notify' && r.scope !== 'bucket';
  const mine = Array.isArray(prefs['notify-' + ws]) ? prefs['notify-' + ws] : rules.filter(isNote).map(r => ({ ...r, id: 'pn-' + r.id }));
  const runRules = team.on ? [...rules.filter(r => !isNote(r)), ...mine.map(r => ({ ...normalizeRule(r), personal: true }))] : rules;
  const stages = Array.isArray(d.stages) ? d.stages : [];
  const tasks = tasksIn(d.tasks || {});
  const eng = makeEngine({ rules: () => runRules, stages: () => stages, prefs: () => prefs, team: () => team, tasks: () => tasks });
  const { quiet, updates, made, notes } = await scanTimeRules(eng, runRules, () => tasks, prefs);
  const changed = [...quiet, ...updates, ...made];
  if (changed.length) {
    await cloudEditStore(dname, cur => {
      const now = Date.now(), curIn = tasksIn(cur.tasks || {}), n = { ...(cur.tasks || {}) };
      changed.forEach(t => { const x = replay(tasks[t.id], t, curIn[t.id]); if (x) n[t.id] = taskOut(stampTask(x, curIn[t.id], now)); });
      return { ...cur, tasks: n };
    });
    notes.forEach(queueNote);
  }
  // Archiving and the Trash: once an hour per workspace.
  const now = Date.now();
  if (now - (house[ws] || 0) < 3600e3) return;
  house[ws] = now;
  const turn = await houseTurn(ws);
  if (turn === null) house[ws] = 0; // couldn't ask: try again at the next pass
  if (!turn) return;
  const days = Number({ archiveDays: ARCHIVE_DAYS_DEFAULT, ...(d.settings || {}) }.archiveDays) || 0;
  if (days > 0) {
    const cutoff = now - days * 864e5;
    const old = Object.values(tasks).filter(t => t.status === 'done' && !t.timerStartedAt && (t.doneAt || t.updatedAt || t.createdAt || now) < cutoff).map(t => t.id);
    if (old.length) {
      const stored = await cloudReadStore(dname);
      const moving = old.map(id => stored && stored.tasks && stored.tasks[id]).filter(Boolean);
      // Into the Archive first, then out of the list, so a failure in between never loses a task.
      if (moving.length && await cloudEditStore(aname, a => ({ version: 1, ...(a || {}), archived: { ...((a || {}).archived || {}), ...Object.fromEntries(moving.map(t => [t.id, { ...t, archivedAt: now }])) }, trash: (a || {}).trash || {} })))
        await cloudEditStore(dname, cur => { const n = { ...(cur.tasks || {}) }; moving.forEach(t => delete n[t.id]); return { ...cur, tasks: n }; });
    }
  }
  const a = await cloudReadStore(aname);
  const trash = (a && a.trash) || {};
  const expired = Object.values(trash).filter(t => now - (t.deletedAt || now) > TRASH_DAYS * 864e5).map(t => t.id);
  if (!expired.length) return;
  // Documents only the purged tasks used stay in Documents as "No task", as in the open workspace.
  const d2 = (await cloudReadStore(dname)) || {};
  const rest = [...Object.values(d2.tasks || {}), ...Object.values((a && a.archived) || {}), ...Object.values(trash).filter(t => !expired.includes(t.id))];
  const free = expired.flatMap(id => trash[id].files || []).filter(f => !rest.some(t => (t.files || []).some(x => x.id === f.id)));
  if (free.length) await cloudEditStore(dname, cur => { const l = Array.isArray(cur.looseDocs) ? cur.looseDocs : []; const add = free.filter(f => !l.some(x => x.id === f.id)); return add.length ? { ...cur, looseDocs: [...l, ...add] } : null; });
  await cloudEditStore(aname, cur => { const t = { ...(cur.trash || {}) }; expired.forEach(id => delete t[id]); return { ...cur, trash: t }; });
}
function useBackgroundWorkspaces(list, active, team) {
  const ref = useRef(null); ref.current = { list, active, team };
  useEffect(() => {
    if (WINDOW_LABEL !== 'main' || STANDALONE_ID) return;
    let busy = false;
    const house = {};
    const run = async () => {
      if (busy) return;
      busy = true;
      try {
        await flushAll(); // a workspace just switched away from may still have a save waiting
        const { list: ws, active: open, team: tm } = ref.current;
        for (const w of ws) {
          if (w.id === open) continue;
          try { await runBackgroundWorkspace(w.id, tm, house); } catch (e) { logWarn('Background run failed for ' + w.id, e); }
        }
      } finally { busy = false; }
    };
    const t = setTimeout(run, 20000), i = setInterval(run, 60000);
    return () => { clearTimeout(t); clearInterval(i); };
  }, []);
}

function MainRoot() {
  const prof = useProfile();
  const wsp = useWorkspaces();
  const userRef = useRef(null);
  userRef.current = prof.data.user || null;
  setMeNow(userRef.current);
  // Your profile from other PCs, and yours sent up when it changes here.
  useEffect(() => cloudProfileLive(p => prof.updateUser(p, true), () => profileOf(userRef.current)), []);
  // Time zone comes from this PC's clock; it's saved when it changes (a trip, or a new PC).
  const signedInHere = !!prof.data.user;
  useEffect(() => {
    if (!signedInHere || STANDALONE_ID) return;
    const z = myZone(); let last = null;
    try { last = localStorage.getItem('tasks-zone'); } catch (e) {}
    if (z && (z !== last || !prof.data.user.timeZone)) { try { localStorage.setItem('tasks-zone', z); } catch (e) {} if (prof.data.user.timeZone !== z) prof.updateUser({ timeZone: z }, 'quiet'); }
  }, [signedInHere]);
  // Cloud sync runs in the main window only; task windows get changes from it.
  useEffect(() => {
    if (WINDOW_LABEL !== 'main') return;
    cloudStart();
    // Switching back to Taskit checks the cloud again, unless it was checked under a minute ago (R-19).
    let unFocus = null;
    try { getCurrentWindow().onFocusChanged(({ payload }) => { if (payload) cloudLookAgain(); }).then(f => { unFocus = f; }).catch(() => {}); } catch (e) {}
    const unNotice = onCloudNotice(n => {
      if (n.kind === 'conflict') queueNote({ kind: 'conflict', taskTitle: n.title, kept: n.kept });
      else toast(n.title, n.detail);
    });
    return () => { unNotice(); try { unFocus && unFocus(); } catch (e) {} };
  }, []);
  const [openOnLoad, setOpenOnLoad] = useState(null);
  // First run in a team (0.20): confirm your profile, then a short tour for your team.
  const team = useTeam();
  useBackgroundWorkspaces(wsp.list, wsp.active, team);
  const welcome = prof.data.user && prof.data.user.welcome;
  const [tourOpen, setTourOpen] = useState(false);
  useEffect(() => { if (welcome === 'tour' && team.on && !STANDALONE_ID) setTourOpen(true); }, [welcome, team.on]);
  const closeTour = () => { setTourOpen(false); if (welcome === 'tour') prof.updateUser({ welcome: 'done' }, true); };
  // The lock screen (0.21.0): the main window decides, task windows follow it.
  const isMain = WINDOW_LABEL === 'main' && !STANDALONE_ID;
  const lock = useLock(isMain && !!prof.data.user);
  const otherLock = useLockFromMain();
  return (
    <MeContext.Provider value={prof.data.user || null}>
      {!prof.loaded ? <div className="p-8 text-sm text-muted-foreground">Loading…</div>
        : !prof.data.user ? <SignIn prof={prof} />
        : !wsp.ready ? <div className="p-8 text-sm text-muted-foreground">Loading…</div>
        : welcome === 'pending' && team.on && team.me && !STANDALONE_ID ? <Welcome prof={prof} team={team} rolesList={wsp.roles} teamsList={wsp.teams} onDone={() => {}} />
        : <App key={wsp.active} prof={prof} standaloneId={STANDALONE_ID} ws={wsp.active} workspaces={wsp.list} openOnLoad={openOnLoad}
            onRenameWorkspace={wsp.rename}
            teamsList={wsp.teams} rolesList={wsp.roles} onSaveTeams={wsp.saveTeams} onSaveRoles={wsp.saveRoles} onReplayTour={() => setTourOpen(true)}
            onSwitchWorkspace={(id, taskId) => { setOpenOnLoad(taskId || null); wsp.switchTo(id); }} />}
      {tourOpen && team.on && <TeamTour tour={tourFor(team, wsp.roles)} onClose={closeTour} />}
      {isMain ? <LockScreen kind={lock.kind} c={lock.c} prof={prof} /> : prof.data.user && <OtherWindowLock kind={otherLock} />}
      <Toaster />
      <Toaster id="update" position="bottom-left" style={{ '--width': '384px' }} />
    </MeContext.Provider>
  );
}

// For the unit tests (src/automations.test.jsx) only.
export const _appTest = { closeStep, houseTurn, makeEngine, scanTimeRules, stampTask, stopT, stopAt, taskIn, taskOut, replay, greetingFor, roleGroup, bucketsInProgress };
