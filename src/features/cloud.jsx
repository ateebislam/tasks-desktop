// Cloud sync screens: the status note beside the page title, the Cloud sync dialog, and the screen shown when a data file is damaged. The sync engine itself is src/cloud.js.
import { useState, useEffect } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { cloudConfigure, cloudSignIn, cloudSignOut, cloudFirstSync, cloudSyncNow, cloudSignInGoogle, cloudCanRecover, cloudRecoverStore } from '../cloud.js';
import { cn, MY, MY_C } from '../lib/base.js';
import { I } from '../components/icons.jsx';
import { Button, Input, Field, Empty, Dialog, toast } from '../components/ui.jsx';
import { fmtDay } from '../lib/dates.js';
import { WindowControls } from '../components/chrome.jsx';
import { googleClient, GoogleMark } from './onboarding.jsx';
import { useCloud } from '../lib/team.js';

/* =========================================================
   Cloud sync (Supabase)
   ========================================================= */
/* A data file that couldn't be read (0.20.3). The workspace stays closed, so nothing is saved over the file
   or deleted from the cloud, until it's recovered: from the team's cloud, from a backup, or by hand. */
export function DamagedStore({ damaged, onRestore }) {
  useCloud(); // shows the cloud option as soon as sync connects
  const [busy, setBusy] = useState(false);
  const canCloud = cloudCanRecover();
  const fromCloud = async () => {
    setBusy(true);
    try { await cloudRecoverStore(damaged.store); window.location.reload(); }
    catch (e) { setBusy(false); toast.error('Couldn’t get your tasks from the cloud', String(e && (e.message || e))); }
  };
  return (
    <div className="flex h-full flex-col">
      {/* The same slim top row as the app, so the window can still be moved and closed. */}
      <div data-tauri-drag-region className="flex h-10 shrink-0 items-center pl-4 md:pl-6">
        <div data-tauri-drag-region className="min-w-0 flex-1" />
        <WindowControls />
      </div>
      <div className="flex flex-1 items-center justify-center">
      <Empty icon={<I.alert />} title="Your tasks couldn’t be opened"
        description={`The file that holds them can’t be read (${damaged.error}). Nothing has been changed or deleted, here or in the cloud. ${canCloud ? 'Get your team’s copy from the cloud, or restore a backup.' : 'Restore a backup, or open the data folder to look at the file.'}`}>
        <div className="flex flex-wrap justify-center gap-2">
          {canCloud && <Button disabled={busy} onClick={fromCloud}>{busy ? 'Getting your tasks…' : 'Get them from the cloud'}</Button>}
          <Button variant="outline" disabled={busy} onClick={onRestore}>Restore a backup…</Button>
          <Button variant="ghost" disabled={busy} onClick={() => invoke('open_data_folder').catch(() => {})}>Open data folder</Button>
        </div>
      </Empty>
      </div>
    </div>
  );
}
export const CLOUD_TONE = {
  synced: { dot: 'bg-emerald-500', text: 'Up to date' },
  syncing: { dot: 'bg-sky-500 animate-pulse', text: 'Syncing…' },
  first: { dot: 'bg-sky-500 animate-pulse', text: 'Copying your data…' },
  connecting: { dot: 'bg-sky-500 animate-pulse', text: 'Connecting…' },
  checking: { dot: 'bg-sky-500 animate-pulse', text: 'Connecting…' },
  loading: { dot: 'bg-zinc-400', text: 'Starting…' },
  offline: { dot: 'bg-amber-500', text: 'Offline' },
  error: { dot: 'bg-red-500', text: 'Not syncing' },
  choose: { dot: 'bg-amber-500', text: 'Needs your choice' },
  signin: { dot: 'bg-zinc-400', text: 'Signed out' },
  notinvited: { dot: 'bg-amber-500', text: 'Not on the invite list' },
  removed: { dot: 'bg-amber-500', text: 'Not on the team anymore' },
  off: { dot: '', text: 'Off' },
};
// While these run, the cloud icon drifts gently.
const CLOUD_BUSY = new Set(['syncing', 'first', 'connecting', 'checking']);
export const ago = ms => { if (!ms) return ''; const m = Math.round((Date.now() - ms) / 60000); return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : fmtDay(ms); };

// A quiet note beside the page title: "Saved to cloud · 2 min ago". Click it for the cloud sync window;
// hover it for a button that syncs right away.
export function CloudNote({ onOpen }) {
  const c = useCloud();
  const [, tick] = useState(0);
  useEffect(() => { const t = setInterval(() => tick(x => x + 1), 30000); return () => clearInterval(t); }, []);
  const [spin, setSpin] = useState(false);
  const busy = CLOUD_BUSY.has(c.phase);
  const waiting = c.pending ? `${c.pending} ${c.pending === 1 ? 'change' : 'changes'} waiting` : '';
  const tone = CLOUD_TONE[c.phase] || CLOUD_TONE.loading;
  let text = tone.text, Ico = I.cloud, color = 'text-muted-foreground';
  if (c.phase === 'synced') { Ico = I.cloudCheck; text = `Saved to cloud${c.lastSync ? ` · ${ago(c.lastSync)}` : ''}${waiting ? ` · ${waiting}` : ''}`; }
  else if (c.phase === 'offline') { Ico = I.cloudOff; text = `Offline · ${waiting || 'saved on ' + MY}`; color = 'text-amber-600 dark:text-amber-400'; }
  else if (c.phase === 'error') { Ico = I.cloudOff; text = 'Not syncing · Fix'; color = 'text-destructive'; }
  else if (c.phase === 'choose') { text = 'Cloud sync needs your choice'; color = 'text-amber-600 dark:text-amber-400'; }
  else if (c.phase === 'signin') text = 'Signed out of cloud sync';
  else if (c.phase === 'off') { Ico = I.cloudOff; text = 'Cloud sync off'; }
  const canSync = c.phase === 'synced' || c.phase === 'offline' || c.phase === 'error';
  const syncNow = () => { setSpin(true); cloudSyncNow(); setTimeout(() => setSpin(false), 900); };
  return (
    <div className="group/cloud ml-1.5 flex min-w-0 items-center">
      <button type="button" onClick={onOpen} title={`${text}\nClick for cloud sync settings`} aria-label={`Cloud sync: ${text}. Open cloud sync`}
        className={cn('flex h-7 min-w-0 items-center gap-1.5 rounded-md px-2 text-[12.5px] transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring', color)}>
        <Ico className={cn('size-[15px] shrink-0', busy && 'anim-cloud-sync')} />
        <span className="truncate whitespace-nowrap">{text}</span>
      </button>
      {canSync && (
        <button type="button" onClick={syncNow} aria-label="Sync now" title="Sync now"
          className="flex size-7 shrink-0 items-center justify-center rounded-md text-muted-foreground opacity-0 transition-opacity hover:bg-muted hover:text-foreground focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring group-hover/cloud:opacity-100">
          <I.refresh className={cn('size-3.5', spin && 'animate-spin')} />
        </button>
      )}
    </div>
  );
}

export function CloudDialog({ open, onClose, prof }) {
  const [withEmail, setWithEmail] = useState(false);
  const google = () => run(async () => {
    const g = googleClient(prof);
    if (!g.clientId) throw new Error('Google sign-in isn’t set up on ' + MY + ' yet. Sign in with email instead.');
    const { id_token } = await invoke('google_sign_in', { clientId: g.clientId, clientSecret: g.clientSecret });
    await cloudSignInGoogle(id_token);
  });
  const c = useCloud();
  const [url, setUrl] = useState(''); const [key, setKey] = useState('');
  const [email, setEmail] = useState(''); const [pw, setPw] = useState('');
  const [busy, setBusy] = useState(false); const [err, setErr] = useState('');
  const [editProject, setEditProject] = useState(false);
  useEffect(() => { if (open) { setErr(''); setPw(''); setEditProject(false); setUrl(c.url || ''); if (!email && c.email) setEmail(c.email); } }, [open]);
  const run = async f => { setBusy(true); setErr(''); try { await f(); } catch (e) { setErr(String((e && e.message) || e)); } setBusy(false); };
  const tone = CLOUD_TONE[c.phase] || CLOUD_TONE.loading;
  const phase = editProject ? 'off' : c.phase;
  let body, footer;
  if (phase === 'off') {
    body = (
      <form id="cloud-setup" className="grid gap-4" onSubmit={e => { e.preventDefault(); run(async () => { await cloudConfigure(url, key); setEditProject(false); }); }}>
        <p className="text-sm text-muted-foreground">Keep your tasks and documents in your own free Supabase project, so all your devices have the same data and changes show up on the others within seconds. Your data stays on {MY} too, so Tasks keeps working offline.</p>
        <Field label="Project URL" htmlFor="cl-url" hint="Supabase → Project Settings → Data API."><Input id="cl-url" value={url} onChange={e => setUrl(e.target.value)} placeholder="https://abcdefgh.supabase.co" autoFocus spellCheck={false} /></Field>
        <Field label="Publishable key" htmlFor="cl-key" hint="Supabase → Project Settings → API Keys. Use the publishable (anon) key, never the secret one."><Input id="cl-key" value={key} onChange={e => setKey(e.target.value)} placeholder="sb_publishable_… or eyJ…" spellCheck={false} /></Field>
        <p className="text-xs text-muted-foreground">First time? CLOUD-SETUP.md has the five steps to create the project (about 10 minutes).</p>
      </form>
    );
    footer = <>{editProject && <Button variant="outline" onClick={() => setEditProject(false)}>Cancel</Button>}<Button type="submit" form="cloud-setup" disabled={busy || !url.trim() || !key.trim()}>{busy ? 'Checking…' : 'Next'}</Button></>;
  } else if (phase === 'notinvited' || phase === 'removed') {
    body = <div className="grid gap-3 text-sm">
      <p className="font-medium">{phase === 'removed' ? 'You’re no longer on this team' : 'Hmm, we don’t know this account yet'}</p>
      <p className="text-muted-foreground">{phase === 'removed' ? 'An admin took you off the team, so ' + MY + ' stopped syncing. Your tasks are still here on ' + MY + '.' : `${c.email || 'That Google account'} isn’t on your team’s invite list. Try your work account, or ask your admin to add this one.`}</p>
    </div>;
    footer = <><Button variant="outline" onClick={onClose}>Close</Button><Button onClick={google} disabled={busy}>{busy ? 'Waiting for Google…' : 'Try another Google account'}</Button></>;
  } else if (phase === 'signin' && !withEmail) {
    body = <div className="grid gap-3">
      <p className="text-sm text-muted-foreground">Sign in with the Google account your team invited, and your tasks and documents sync across all your devices and teammates.</p>
      <Button className="h-10 gap-2.5" onClick={google} disabled={busy}>{!busy && <GoogleMark />}{busy ? 'Waiting for Google in your browser…' : 'Continue with Google'}</Button>
      <div className="flex justify-between gap-3">
        <button type="button" onClick={() => setWithEmail(true)} className="text-xs text-muted-foreground underline underline-offset-4 hover:text-foreground">Sign in with email and password</button>
        <button type="button" onClick={() => setEditProject(true)} className="text-xs text-muted-foreground underline underline-offset-4 hover:text-foreground">Use a different Supabase project</button>
      </div>
    </div>;
  } else if (phase === 'signin') {
    body = (
      <form id="cloud-signin" className="grid gap-4" onSubmit={e => { e.preventDefault(); run(() => cloudSignIn(email, pw)); }}>
        <p className="text-sm text-muted-foreground">Sign in with the email and password you set up for cloud sync. <button type="button" onClick={() => setWithEmail(false)} className="underline underline-offset-4 hover:text-foreground">Use Google instead</button></p>
        <Field label="Email" htmlFor="cl-email"><Input id="cl-email" type="email" value={email} onChange={e => setEmail(e.target.value)} autoFocus={!email} autoComplete="username" /></Field>
        <Field label="Password" htmlFor="cl-pw"><Input id="cl-pw" type="password" value={pw} onChange={e => setPw(e.target.value)} autoFocus={!!email} autoComplete="current-password" /></Field>
        <button type="button" onClick={() => setEditProject(true)} className="justify-self-start text-xs text-muted-foreground underline underline-offset-4 hover:text-foreground">Use a different Supabase project</button>
      </form>
    );
    footer = <Button type="submit" form="cloud-signin" disabled={busy || !email.trim() || !pw}>{busy ? 'Signing in…' : 'Sign in'}</Button>;
  } else if (phase === 'choose') {
    const opt = (mode, title, text, rec) => (
      <button type="button" disabled={busy} onClick={() => run(() => cloudFirstSync(mode))}
        className="grid gap-1 rounded-lg border p-4 text-left transition-colors hover:border-foreground/30 hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50 ui-inset">
        <span className="flex items-center gap-2 text-sm font-medium">{title}{rec && <span className="rounded-full bg-primary/10 px-2 py-0.5 text-[11px] font-medium text-primary">Recommended for a second device</span>}</span>
        <span className="text-sm text-muted-foreground">{text}</span>
      </button>
    );
    body = (
      <div className="grid gap-3">
        <p className="text-sm text-muted-foreground">Your cloud already has <b className="font-medium text-foreground">{c.remoteCount} tasks</b>, and {MY} has <b className="font-medium text-foreground">{c.localCount}</b> of its own. What should {MY} do? A backup of {MY}’s data is saved in the data folder first.</p>
        {opt('replace', 'Use the cloud’s data', MY_C + ' shows exactly what’s in the cloud. Tasks that only exist on ' + MY + ' are removed (they stay in the backup).', true)}
        {opt('combine', 'Combine both', 'Keep everything from both. Where the same task differs, the newer edit wins.')}
      </div>
    );
  } else if (phase === 'checking' || phase === 'first' || phase === 'loading' || (phase === 'connecting' && !c.lastSync)) {
    body = <div className="flex items-center gap-3 py-2 text-sm text-muted-foreground"><span className={cn('size-2 rounded-full', tone.dot)} />{phase === 'first' ? (c.mode === 'upload' ? 'Uploading ' + MY + '’s tasks and documents…' : c.mode === 'replace' ? 'Copying your cloud data to ' + MY + '…' : 'Combining ' + MY + ' with your cloud…') : 'Connecting to your cloud…'}</div>;
  } else {
    const row = (k, v) => <div className="flex items-start justify-between gap-4 py-2.5 text-sm"><span className="text-muted-foreground">{k}</span><span className="min-w-0 text-right">{v}</span></div>;
    body = (
      <div className="grid gap-4">
        <div className="divide-y rounded-lg border px-4 ui-inset">
          {row('Account', <span className="truncate">{c.email || '—'}</span>)}
          {row('Status', <span className="inline-flex items-center gap-2"><span className={cn('size-2 rounded-full', tone.dot)} />{tone.text}{c.phase === 'synced' && c.lastSync ? <span className="text-muted-foreground">· {ago(c.lastSync)}</span> : null}</span>)}
          {c.pending > 0 && row('Waiting to send', `${c.pending} ${c.pending === 1 ? 'change' : 'changes'}`)}
          {row('Documents in the cloud', String(c.docs || 0))}
        </div>
        {c.phase === 'offline' && <p className="text-sm text-muted-foreground">You’re offline. Your changes are saved on {MY} and sent as soon as you’re back online.</p>}
        {c.phase === 'error' && <p className="text-sm text-destructive break-words">{c.error}</p>}
        <p className="text-xs text-muted-foreground">{c.access ? 'Everyone on the team sees changes within a second or two. If two people change the same task at once, both changes are kept; if they change the same field, the newer one wins. Your timer is yours alone, and belongs to the device that started it.' : 'Sign in with the same account on your other devices. Changes show up there within a second or two. If the same task is changed on two devices at once, the newer edit is kept and you’ll see a notice. A timer belongs to the device that started it, so closing one device never stops a timer running on another.'}</p>
      </div>
    );
    footer = <>
      <Button variant="ghost" className="sm:mr-auto text-destructive hover:text-destructive" disabled={busy} onClick={() => run(cloudSignOut)}>Sign out</Button>
      <Button variant="outline" disabled={busy} onClick={cloudSyncNow}>Sync now</Button>
      <Button onClick={onClose}>Done</Button>
    </>;
  }
  return (
    <Dialog open={open} onClose={onClose} title="Cloud sync" className="max-w-lg" footer={footer}>
      {body}
      {err && <p className="text-sm text-destructive break-words">{err}</p>}
    </Dialog>
  );
}
