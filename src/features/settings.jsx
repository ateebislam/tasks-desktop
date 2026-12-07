/* The Settings dialog. SETTINGS_PAGES lists the pages on the left; each page is a block further
   down. To add a setting, add an <SRow> to the right page and read it where it is used.
   SHORTCUTS is the list shown on the Shortcuts page. */
import React, { useState, useEffect } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { cloudSignOut, cloudSyncNow } from '../cloud.js';
import { cn, IS_MAC, kb, MY } from '../lib/base.js';
import { I } from '../components/icons.jsx';
import { Button, Kbd, Select, Checkbox, ToggleGroup, Switch, Dialog, toast } from '../components/ui.jsx';
import { PIcon, TRIG, newId } from '../lib/model.jsx';
import { LABEL_DEFAULTS, danger, plural } from '../lib/store.js';
import { THEMES, useTheme } from '../components/chrome.jsx';
import { PREF_DEFAULTS, shortcutFromEvent, showShortcut } from './capture.jsx';
import { InfoTip, SRow, quietBtn, QuietInput } from '../components/settings-bits.jsx';
import { relTime } from '../components/task-bits.jsx';
import { DEFAULT_TEAMS, DEFAULT_ROLES, cloudTeamCount, useCloud } from '../lib/team.js';
import { CLOUD_TONE, ago } from './cloud.jsx';
import { ProfilePage, MembersPage, RolesTeamsPage } from './profile.jsx';

/* Settings (0.19.13): pages on the left, one short line per setting, longer explanations behind ⓘ.
   Notifications moved here from Automations. They're still stored and synced as notify automations
   (one rule per event), so nothing about storage or cloud sync changed. */
const SETTINGS_PAGES = [
  { group: 'Account' },
  { id: 'profile', label: 'Profile', icon: 'user' },
  { id: 'members', label: 'Members', icon: 'users' },
  { id: 'teams', label: 'Roles & teams', icon: 'layers' },
  { group: 'App' },
  { id: 'general', label: 'General', icon: 'gear' },
  { id: 'appearance', label: 'Appearance', icon: 'sun' },
  { id: 'notifications', label: 'Notifications', icon: 'bell' },
  { id: 'shortcuts', label: 'Shortcuts', icon: 'keyboard' },
  { group: 'Workspace' },
  { id: 'workspace', label: 'Workspace', icon: 'layers' },
  { id: 'folders', label: 'Watch folders', icon: 'folder' },
  { group: 'Data' },
  { id: 'cloud', label: 'Cloud & backups', icon: 'cloud' },
  { id: 'about', label: 'About', icon: 'info' },
];
// Events you can be notified about, in the order they're listed.
const NOTIFY_TRIGGERS = ['due_soon', 'overdue', 'blocked', 'unblocked', 'done', 'reopened', 'started', 'created', 'assigned', 'high', 'checklist', 'file_added', 'moved'];
// The quick capture key: shows the keys; click to record new ones. Reset and Off appear on hover.
function ShortcutCell({ value, onChange, error }) {
  const [rec, setRec] = useState(false);
  const [msg, setMsg] = useState('');
  const keys = value === 'Off' ? null : showShortcut(value).split(' + ');
  return (
    <div className="grid justify-items-end gap-1">
      <div className="flex items-center gap-1">
        <button type="button" className={cn(quietBtn, 'opacity-0 group-hover/row:opacity-100 focus-visible:opacity-100')} onClick={() => onChange(PREF_DEFAULTS.captureKey)} disabled={value === PREF_DEFAULTS.captureKey}>Reset</button>
        <button type="button" className={cn(quietBtn, 'opacity-0 group-hover/row:opacity-100 focus-visible:opacity-100')} onClick={() => onChange('Off')} disabled={value === 'Off'}>Off</button>
        <button type="button" aria-label="Change the quick capture shortcut" title="Click, then press the keys" onClick={() => { setRec(true); setMsg(''); }} onBlur={() => setRec(false)}
          onKeyDown={e => {
            if (!rec) return;
            e.preventDefault(); e.stopPropagation();
            if (e.key === 'Escape') { setRec(false); return; }
            if (['Control', 'Alt', 'Shift', 'Meta'].includes(e.key)) return;
            const r = shortcutFromEvent(e);
            if (!r) { setMsg('Try a letter, a number, Space or F1–F12.'); return; }
            if (!r.ok) { setMsg(IS_MAC ? 'Include ⌘, ⌃ or ⌥. Function keys work alone.' : 'Include Ctrl or Alt. Function keys work alone.'); return; }
            setRec(false); setMsg(''); onChange(r.combo);
          }}
          className={cn('flex h-7 items-center gap-1 rounded-md border border-transparent px-1.5 transition-colors hover:border-input focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring ui-quiet', rec && 'border ring-1 ring-ring ui-quiet')}>
          {rec ? <span className="px-1 text-[13px] text-muted-foreground">Press keys…</span> : keys ? keys.map(k => <Kbd key={k} className="h-6 px-2 text-[11px]">{k}</Kbd>) : <span className="px-1 text-[13px] text-muted-foreground">Off</span>}
        </button>
      </div>
      {(msg || error) && <p className="text-xs text-destructive">{msg || error}</p>}
    </div>
  );
}

export function SettingsDialog({ open, page: startPage = 'general', onClose, prefs, onPrefs, shortcutError, wsName, onRenameWorkspace, labels, onLabel, counts = {}, onEditStatuses, onEditBucketStatuses, onEditPlatforms,
  rules, onRules, projects, watch, onAddFolder, onRemoveFolder, onSubfolders, status, onOpenCloud, onBackup, onRestore, onOpenDataFolder, updater, onWhatsNew, prof, workspaces = [], ws, onSwitchWorkspace, onSignOut,
  teamsList = DEFAULT_TEAMS, rolesList = DEFAULT_ROLES, onSaveTeams = () => {}, onSaveRoles = () => {}, teamTaskCounts = {}, onMoveTasks = () => {} }) {
  const [page, setPage] = useState(startPage);
  const [allNotify, setAllNotify] = useState(false);
  useEffect(() => { if (open) setPage(startPage || 'general'); }, [open, startPage]);
  const th = useTheme();
  const c = useCloud();
  if (!open) return null;
  const notifyRules = (rules || []).filter(r => r.action === 'notify' && r.scope !== 'bucket');
  const notifyOn = id => notifyRules.some(r => r.trigger === id && r.enabled);
  const onCount = NOTIFY_TRIGGERS.filter(notifyOn).length;
  // The six most useful events show first; the rest fold away unless one of them is on.
  const shownTriggers = allNotify || NOTIFY_TRIGGERS.slice(6).some(notifyOn) ? NOTIFY_TRIGGERS : NOTIFY_TRIGGERS.slice(0, 6);
  const setNotify = (id, on) => {
    const mine = notifyRules.filter(r => r.trigger === id);
    if (mine.length) onRules(rules.map(r => r.action === 'notify' && r.trigger === id ? { ...r, enabled: on } : r));
    else if (on) onRules([...rules, { id: 'r-' + newId(), enabled: true, project: '', trigger: id, action: 'notify', target: '' }]);
  };
  // One project per event: picking one keeps the first notification for that event (and its message) and drops any others.
  const setNotifyProject = (id, project) => {
    const keep = notifyRules.find(r => r.trigger === id);
    onRules(rules.filter(r => !(r.action === 'notify' && r.trigger === id) || r === keep).map(r => r === keep ? { ...r, project } : r));
  };
  const projectOptions = [{ value: '', label: 'Any project' }, ...projects.map(p => ({ value: p, label: p, icon: <PIcon name={p} className="size-3.5 text-muted-foreground" /> }))];
  const tone = CLOUD_TONE[c.phase] || CLOUD_TONE.loading;
  const signedIn = !['off', 'signin', 'loading'].includes(c.phase);
  const navBtn = (p) => {
    const Icon = I[p.icon] || I.gear;
    const n = p.id === 'notifications' ? onCount : p.id === 'folders' ? watch.length : p.id === 'members' ? (c.access ? cloudTeamCount() : 1) : 0;
    return (
      <button key={p.id} type="button" onClick={() => setPage(p.id)} aria-current={page === p.id ? 'page' : undefined}
        className={cn('flex h-8 w-full items-center gap-2 rounded-md px-2.5 text-left text-sm transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring',
          page === p.id ? 'bg-accent font-medium text-foreground' : 'text-muted-foreground hover:bg-muted/60 hover:text-foreground')}>
        <Icon className="size-3.5 shrink-0" /><span className="min-w-0 flex-1 truncate">{p.label}</span>{n > 0 && <span className="tnum text-xs text-muted-foreground">{n}</span>}
      </button>
    );
  };
  const head = (t, extra) => <h3 className="mb-1.5 flex items-center gap-2 text-[15px] font-semibold">{t}{extra}</h3>;
  const link = (text, onClick, label) => <button type="button" onClick={onClick} aria-label={label} className={quietBtn}>{text}<I.external className="size-3" /></button>;
  let body;
  if (page === 'profile') body = <ProfilePage prof={prof} workspaces={workspaces} ws={ws} cloud={c} onManageWorkspace={() => setPage('workspace')}
    onSwitchWorkspace={id => { if (id !== ws) { onClose(); onSwitchWorkspace(id); } }} onSignOut={() => { onClose(); onSignOut(); }} />;
  else if (page === 'members') body = <MembersPage prof={prof} cloud={c} teamsList={teamsList} rolesList={rolesList} />;
  else if (page === 'teams') body = <RolesTeamsPage teamsList={teamsList} rolesList={rolesList} onSaveTeams={onSaveTeams} onSaveRoles={onSaveRoles} taskCounts={teamTaskCounts} onMoveTasks={onMoveTasks} />;
  else if (page === 'general') body = <>
    {head('General')}
    <SRow label="Keep running in the tray" info="Closing the window hides Tasks instead of quitting, so quick capture and watch folders keep working. Quit from the tray icon.">
      <Switch checked={!!prefs.keepInTray} onChange={v => onPrefs({ keepInTray: v })} label="Keep running in the system tray" />
    </SRow>
    <SRow label="One task at a time" info="Starting a timer pauses the others, and moving a task to In progress marks the one before it as Blocked. Turn off to run several timers at once.">
      <Switch checked={!!prefs.oneAtATime} onChange={v => onPrefs({ oneAtATime: v })} label="One task at a time" />
    </SRow>
    <SRow label="Ask about idle time" info="When a timer runs with no keyboard or mouse activity for this long, Tasks asks what to do with that time.">
      <Select variant="word" label="Ask about idle time after" value={String(prefs.idleMinutes)} onChange={v => onPrefs({ idleMinutes: Number(v) })} searchable={false}
        options={[['5', 'After 5 min'], ['10', 'After 10 min'], ['15', 'After 15 min'], ['20', 'After 20 min'], ['30', 'After 30 min'], ['60', 'After 1 hour'], ['0', 'Never']].map(([value, label]) => ({ value, label }))} />
    </SRow>
  </>;
  else if (page === 'appearance') body = <>
    {head('Appearance')}
    <SRow label="Theme" info="Shift + D switches between light and dark from anywhere in the app.">
      <ToggleGroup label="Theme" value={th.mode} onChange={th.choose} items={THEMES.map(t => ({ value: t.id, label: t.label, icon: t.id === 'light' ? <I.sun className="size-3.5" /> : t.id === 'dark' ? <I.moon className="size-3.5" /> : <I.monitor className="size-3.5" /> }))} />
    </SRow>
  </>;
  else if (page === 'notifications') body = <>
    {head('Notify me when a task', <InfoTip label="About notifications">Desktop notifications for {wsName}. Several at once arrive as one, like “12 tasks are overdue”.{c.access ? ' These are just yours, on ' + MY + ', and only cover your tasks and your teams’ tasks.' : ''}</InfoTip>)}
    {shownTriggers.map(id => {
      const on = notifyOn(id), r = notifyRules.find(x => x.trigger === id);
      return (
        <SRow key={id} label={TRIG[id].label}>
          {on && <Select variant="word" label={`Project for “${TRIG[id].label}”`} value={(r && r.project) || ''} onChange={v => setNotifyProject(id, v)} options={projectOptions} />}
          <Switch checked={on} onChange={v => setNotify(id, v)} label={`Notify me when a task ${TRIG[id].label}`} />
        </SRow>
      );
    })}
    {shownTriggers.length < NOTIFY_TRIGGERS.length && <button type="button" onClick={() => setAllNotify(true)} className={cn(quietBtn, 'w-fit -ml-2')}><I.down className="size-3.5" />{NOTIFY_TRIGGERS.length - shownTriggers.length} more</button>}
  </>;
  else if (page === 'shortcuts') body = <>
    {head('Shortcuts')}
    <SRow label="Quick capture, anywhere" info="Works in any app while Tasks is running. Click the keys to change them.">
      <ShortcutCell value={prefs.captureKey} onChange={v => onPrefs({ captureKey: v })} error={shortcutError} />
    </SRow>
    {SHORTCUTS.filter(([what]) => !/anywhere (in Windows|on your Mac)|Show this list/.test(what)).map(([what, key]) => (
      <SRow key={what} label={what}><span className="flex shrink-0 items-center gap-1">{key.split(' / ').map((k, i) => <React.Fragment key={k}>{i > 0 && <span className="text-xs text-muted-foreground">or</span>}<Kbd className="h-6 px-2 text-[11px]">{k.replace(/ \+ /g, ' ')}</Kbd></React.Fragment>)}</span></SRow>
    ))}
  </>;
  else if (page === 'workspace') body = <>
    {head('Workspace')}
    <SRow label="Name"><QuietInput value={wsName} onSave={onRenameWorkspace} label="Workspace name" /></SRow>
    <SRow label="Call buckets" info="What this workspace calls buckets, everywhere: the table, filters and the task panel."><QuietInput value={labels.bucket} onSave={v => onLabel('bucket', v)} label="Name for buckets" placeholder={LABEL_DEFAULTS.bucket} /></SRow>
    <SRow label="Call platforms"><QuietInput value={labels.platform} onSave={v => onLabel('platform', v)} label="Name for platforms" placeholder={LABEL_DEFAULTS.platform} /></SRow>
    <div className="my-2 h-px bg-border" />
    <SRow label="Task statuses">{link(`${counts.stages} statuses`, onEditStatuses, 'Edit task statuses')}</SRow>
    <SRow label={`${labels.bucket} statuses`}>{link(`${counts.bucketStatuses} statuses`, onEditBucketStatuses, `Edit ${labels.bucket.toLowerCase()} statuses`)}</SRow>
    <SRow label={plural(labels.platform)}>{link(`${counts.platforms} ${plural(labels.platform).toLowerCase()}`, onEditPlatforms, `Edit ${plural(labels.platform).toLowerCase()}`)}</SRow>
  </>;
  else if (page === 'folders') body = <>
    {head(<>Watch folders <span className="text-[13px] font-normal text-muted-foreground">for {wsName}</span></>, <InfoTip label="About watch folders">New PDF, Word, HTML and other supported files saved in these folders appear in the Documents Inbox. Your files stay where they are. Each device keeps its own list.</InfoTip>)}
    <div className="grid gap-0.5">
      {watch.map(w => {
        const st = status[w.path] || {};
        return (
          <div key={w.path} className="group/f rounded-md px-2 py-1.5 transition-colors hover:bg-muted/50">
            <div className="flex items-center gap-2 text-[13px]">
              <I.folder className="size-3.5 shrink-0 text-muted-foreground" /><span className="min-w-0 flex-1 truncate">{w.path}</span>
              <span className="shrink-0 text-xs text-muted-foreground">
                {st.error ? <span className="text-destructive">{st.error}</span>
                  : st.checkedAt ? <>{st.added ? `${st.added} added` : `Checked ${relTime(st.checkedAt).toLowerCase()}`}{st.skipped && st.skipped.length ? <> · <span title={st.skipped.map(x => `${x.name}: ${x.why}`).join('\n')} className="underline decoration-dotted underline-offset-2">{st.skipped.length} skipped</span></> : ''}</> : 'Not checked yet'}
              </span>
              <Button variant="ghost" size="icon-sm" className={cn('text-muted-foreground opacity-0 transition-opacity group-hover/f:opacity-100 focus-visible:opacity-100 hover:!bg-destructive/10', danger)} aria-label={`Stop watching ${w.path}`} title="Stop watching" onClick={() => onRemoveFolder(w.path)}><I.x className="size-3.5" /></Button>
            </div>
            <label className="ml-[22px] mt-1 flex w-fit items-center gap-2 text-xs text-muted-foreground"><Checkbox checked={!!w.subfolders} onChange={v => onSubfolders(w.path, v)} label="Include subfolders" />Include subfolders</label>
          </div>
        );
      })}
      <button type="button" onClick={onAddFolder} className={cn(quietBtn, 'h-8 w-fit gap-2 px-2')}><I.plus className="size-3.5" />Add a folder</button>
    </div>
  </>;
  else if (page === 'cloud') body = <>
    {head('Cloud sync', <InfoTip label="About cloud sync">Keeps all your devices in step, within a second or two. Your data stays on {MY} too, so Tasks works offline.</InfoTip>)}
    <SRow label={<span className="flex items-center gap-2">{tone.dot && <span className={cn('size-2 shrink-0 rounded-full', tone.dot)} />}{tone.text}{c.phase === 'synced' && c.lastSync ? ` · ${ago(c.lastSync)}` : ''}{c.email && signedIn ? <span className="truncate text-xs text-muted-foreground">{c.email}</span> : null}</span>}>
      {signedIn ? <>
        <button type="button" className={quietBtn} onClick={cloudSyncNow}><I.refresh className="size-3.5" />Sync now</button>
        <button type="button" className={cn(quietBtn, 'hover:bg-destructive/10 hover:text-destructive')} onClick={() => cloudSignOut().catch(e => toast.error('Couldn’t sign out', String(e)))}>Sign out</button>
        <button type="button" className={quietBtn} onClick={onOpenCloud}>Details</button>
      </> : <Button variant="outline" size="sm" onClick={onOpenCloud}>{c.phase === 'signin' ? 'Sign in…' : 'Set up…'}</Button>}
    </SRow>
    <div className="my-2 h-px bg-border" />
    {head('Backups')}
    <SRow label="Back up data" info="Saves tasks, documents, automations and your profile to one .zip file."><Button variant="outline" size="sm" onClick={onBackup}><I.download className="size-3.5" />Back up…</Button></SRow>
    <SRow label="Restore from backup" info="Replaces everything in the app with the backup. Back up first if you might need what’s here now."><Button variant="outline" size="sm" onClick={onRestore}><I.upload className="size-3.5" />Restore…</Button></SRow>
    <SRow label="Data folder">{link('Open', onOpenDataFolder, 'Open data folder')}</SRow>
    <SRow label="Log folder">{link('Open', () => invoke('open_log_folder').catch(e => toast.error('Couldn’t open the folder', String(e))), 'Open log folder')}</SRow>
  </>;
  else if (page === 'about') body = <>
    <div className="mb-3 flex items-center gap-3">
      <span className="flex size-10 items-center justify-center rounded-[10px] bg-primary text-primary-foreground"><I.check className="size-5" /></span>
      <div><div className="font-semibold">Tasks</div><div className="text-xs text-muted-foreground">Version {updater.version || '…'}</div></div>
    </div>
    <SRow label="Updates">
      {updater.update ? <Button size="sm" onClick={updater.install} disabled={updater.progress !== null}>{updater.progress === null ? `Install ${updater.update.version}` : 'Installing…'}</Button>
        : <Button variant="outline" size="sm" onClick={() => updater.look(true)}><I.reset className="size-3.5" />Check now</Button>}
    </SRow>
    <SRow label="What’s new">{link(updater.version ? `See ${updater.version}` : 'See', onWhatsNew, 'See what’s new')}</SRow>
  </>;
  return (
    <Dialog open onClose={onClose} title="Settings" className="max-w-[680px]" footer={<Button onClick={onClose}>Done</Button>}>
      <div className="grid min-h-[380px] grid-cols-[176px_minmax(0,1fr)]">
        <nav aria-label="Settings pages" className="grid content-start gap-0.5 border-r pr-3">
          {SETTINGS_PAGES.map((p, i) => p.group
            ? <div key={'g' + i} className={cn('px-2.5 pb-1 text-[11px] font-medium uppercase tracking-wider text-muted-foreground/80', i === 0 ? 'pt-0.5' : 'pt-3')}>{p.group}</div>
            : navBtn(p))}
        </nav>
        <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] content-start gap-0.5 pl-6" data-testid={`settings-${page}`}>{body}</div>
      </div>
    </Dialog>
  );
}

const SHORTCUTS = [['Command palette', 'Ctrl + K'], ['Quick add (in the app)', '`'], [IS_MAC ? 'Quick capture (anywhere on your Mac)' : 'Quick capture (anywhere in Windows)', 'Ctrl + Shift + Space'], ['Undo / redo', 'Ctrl + Z / Ctrl + Shift + Z'], ['New task, bucket or document (on that page)', 'N'], ['Search tasks', '/'], ['Switch light and dark mode', 'Shift + D'], ['Clear search or close a panel', 'Esc'], ['Show this list', '?']].map(([what, key]) => [what, kb(key)]);
