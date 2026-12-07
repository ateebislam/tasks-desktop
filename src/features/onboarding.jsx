// Signing in (Google or email), the first-run welcome step, and the three-step team tour (TOURS holds its text per team).
import { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { invoke } from '@tauri-apps/api/core';
import { cloudSignInGoogle, cloudStatus } from '../cloud.js';
import { GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET } from '../cloud-config.js';
import { cn, kb, MY } from '../lib/base.js';
import { I } from '../components/icons.jsx';
import { Button, Input, Field, Card, photoOf, Avatar, toast } from '../components/ui.jsx';
import { teamNames, roleName } from '../lib/team.js';
import { myZone, squarePhoto, copyText } from './profile.jsx';

/* =========================================================
   Sign-in & profile
   ========================================================= */
// The Google client built into the app (cloud-config.js), else the one pasted on this PC.
export const googleClient = prof => (GOOGLE_CLIENT_ID ? { clientId: GOOGLE_CLIENT_ID, clientSecret: GOOGLE_CLIENT_SECRET } : prof.data.google || {});
export const GoogleMark = () => (
  <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24"><path fill="#4285F4" d="M22.5 12.3c0-.8-.1-1.5-.2-2.2H12v4.2h5.9a5 5 0 0 1-2.2 3.3v2.7h3.5c2.1-1.9 3.3-4.7 3.3-8z" /><path fill="#34A853" d="M12 23c3 0 5.5-1 7.2-2.7l-3.5-2.7c-1 .7-2.2 1.1-3.7 1.1-2.9 0-5.3-1.9-6.2-4.5H2.2v2.8A11 11 0 0 0 12 23z" /><path fill="#FBBC05" d="M5.8 14.2a6.6 6.6 0 0 1 0-4.3V7.1H2.2a11 11 0 0 0 0 9.9l3.6-2.8z" /><path fill="#EA4335" d="M12 5.4c1.6 0 3 .6 4.2 1.6l3.1-3.1A11 11 0 0 0 2.2 7.1l3.6 2.8C6.7 7.3 9.1 5.4 12 5.4z" /></svg>
);
// Signs in with Google and, when the app has a cloud, hands that sign-in to Supabase too (0.20), so the
// same Google account is your Taskit account. Returns { user } or { notInvited: email }. The ID token is never saved.
export async function googleSignIn(prof) {
  const g = googleClient(prof);
  const { id_token, ...u } = await invoke('google_sign_in', { clientId: g.clientId, clientSecret: g.clientSecret });
  const c = cloudStatus();
  if (c.phase !== 'off' && c.url && id_token) {
    try { await cloudSignInGoogle(id_token); }
    catch (e) { toast.error('Signed in, but cloud sync didn’t connect', String((e && e.message) || e)); }
    if (cloudStatus().phase === 'notinvited') return { notInvited: u.email || '' };
  }
  const access = cloudStatus().access;
  return { user: { ...u, via: 'google', signedInAt: Date.now(), ...(access && access !== 'owner' ? { welcome: 'pending' } : {}) } };
}
export function SignIn({ prof }) {
  const g = googleClient(prof);
  const [setup, setSetup] = useState(!g.clientId);
  const [cid, setCid] = useState(g.clientId || '');
  const [secret, setSecret] = useState(g.clientSecret || '');
  const [busy, setBusy] = useState(false);
  const [manual, setManual] = useState(false);
  const [name, setName] = useState('');
  const [notInvited, setNotInvited] = useState(null);
  const signIn = async () => {
    setBusy(true);
    try {
      const r = await googleSignIn(prof);
      if (r.notInvited !== undefined) setNotInvited(r.notInvited);
      else prof.update({ user: r.user });
    } catch (e) { toast.error('Sign-in didn’t finish', String(e)); }
    setBusy(false);
  };
  const saveSetup = e => {
    e.preventDefault();
    if (!cid.trim() || !secret.trim()) { toast.error('Paste both the Client ID and the Client secret'); return; }
    prof.update({ google: { clientId: cid.trim(), clientSecret: secret.trim() } });
    setSetup(false);
  };
  if (notInvited !== null) return (
    <div className="flex min-h-full items-center justify-center p-6">
      <Card className="w-full max-w-sm p-8">
        <div className="mb-6 flex flex-col items-center text-center">
          <div className="mb-4 flex size-12 items-center justify-center rounded-xl bg-muted text-muted-foreground"><I.user className="size-6" /></div>
          <h1 className="text-xl font-semibold tracking-tight">Hmm, we don’t know this account yet</h1>
          <p className="mt-2 text-sm text-muted-foreground"><b className="font-medium text-foreground">{notInvited || 'This Google account'}</b> isn’t on your team’s invite list. Try your work account, or ask your admin to add this one.</p>
        </div>
        <div className="grid gap-3">
          <Button className="h-10" variant="outline" onClick={() => { setNotInvited(null); signIn(); }} disabled={busy}>Try another Google account</Button>
          <button type="button" className="text-xs text-muted-foreground underline underline-offset-4 hover:text-foreground"
            onClick={() => copyText(`Hey! Could you invite ${notInvited || 'me'} to our Taskit team? Settings › Members › Invite people. Thanks!`).then(() => toast('Copied', 'Paste it to your admin in a chat or email.'))}>Copy a quick note for your admin</button>
        </div>
      </Card>
    </div>
  );
  return (
    <div className="flex min-h-full items-center justify-center p-6">
      <Card className="w-full max-w-sm p-8">
        <div className="mb-6 flex flex-col items-center text-center">
          <div className="mb-4 flex size-12 items-center justify-center rounded-xl bg-primary text-primary-foreground"><I.check className="size-6" /></div>
          <h1 className="text-xl font-semibold tracking-tight">Welcome to Taskit</h1>
          <p className="mt-1 text-sm text-muted-foreground">Sign in with the Google account your team invited, and you’re in.</p>
        </div>
        {manual ? (
          <form className="grid gap-4" onSubmit={e => { e.preventDefault(); if (name.trim()) prof.update({ user: { name: name.trim(), email: '', picture: '', via: 'local', signedInAt: Date.now() } }); }}>
            <Field label="Your name" htmlFor="m-name"><Input id="m-name" value={name} onChange={e => setName(e.target.value)} autoFocus /></Field>
            <Button type="submit" disabled={!name.trim()}>Continue</Button>
            <Button variant="ghost" onClick={() => setManual(false)}>Back</Button>
          </form>
        ) : setup ? (
          <form className="grid gap-4" onSubmit={saveSetup}>
            <p className="text-sm text-muted-foreground">One-time setup: paste the two values from your Google Cloud project. Step 2 of SETUP-GUIDE.md shows where to find them.</p>
            <Field label="Client ID" htmlFor="g-id"><Input id="g-id" value={cid} onChange={e => setCid(e.target.value)} placeholder="…apps.googleusercontent.com" /></Field>
            <Field label="Client secret" htmlFor="g-secret"><Input id="g-secret" type="password" value={secret} onChange={e => setSecret(e.target.value)} /></Field>
            <Button type="submit">Save</Button>
            {g.clientId && <Button variant="ghost" onClick={() => setSetup(false)}>Cancel</Button>}
          </form>
        ) : (
          <div className="grid gap-3">
            <Button className="h-10 gap-2.5" onClick={signIn} disabled={busy}>{!busy && <GoogleMark />}{busy ? 'Waiting for Google in your browser…' : 'Continue with Google'}</Button>
            <p className="text-center text-xs text-muted-foreground">{busy ? 'Finish signing in there, then hop back here.' : 'We’ll pop open your browser. Sign in there, then hop back here.'}</p>
            {!GOOGLE_CLIENT_ID && <Button variant="ghost" size="sm" onClick={() => setSetup(true)} disabled={busy}>Change Google settings</Button>}
          </div>
        )}
        {!manual && (
          <div className="mt-6 border-t pt-4 text-center">
            <button type="button" onClick={() => setManual(true)} className="text-xs text-muted-foreground underline underline-offset-4 hover:text-foreground">Use without Google</button>
          </div>
        )}
      </Card>
    </div>
  );
}

// First run for a teammate (0.20), step 1 of 2: how the team will see you. Step 2 is the team tour.
export function Welcome({ prof, team, rolesList, teamsList, onDone }) {
  const u = prof.data.user || {};
  const [name, setName] = useState(u.name || '');
  const [photo, setPhoto] = useState(photoOf(u));
  const fileRef = useRef(null);
  const owner = team.members.find(m => m.access === 'owner');
  const ownerName = owner ? (owner.name || owner.email).split(' ')[0] : 'your admin';
  const first = (name || u.name || '').trim().split(' ')[0];
  const pick = async e => { const f = e.target.files && e.target.files[0]; e.target.value = ''; if (!f) return; try { setPhoto(await squarePhoto(f)); } catch (x) { toast.error('Couldn’t use that photo', x.message); } };
  const done = () => {
    if (!name.trim()) { toast.error('Add the name you’d like to go by'); return; }
    prof.updateUser({ name: name.trim(), photo: photo || '', timeZone: myZone(), welcome: 'tour' });
    onDone();
  };
  const row = (k, v) => <><dt className="text-muted-foreground">{k}</dt><dd className="min-w-0 truncate">{v}</dd></>;
  return (
    <div className="flex min-h-full items-center justify-center p-6">
      <Card className="w-full max-w-md p-8">
        <div className="text-xs text-muted-foreground">Step 1 of 2</div>
        <h1 className="mt-1 text-xl font-semibold tracking-tight">Hey{first ? ` ${first}` : ''}, welcome aboard!</h1>
        <p className="mt-1 text-sm text-muted-foreground">Quick check before you dive in: this is how the team will see you. You can tweak your name and photo anytime in Settings.</p>
        <div className="mt-6 flex items-center gap-4">
          <Avatar name={name} picture={photo || undefined} className="h-14 w-14 [&_span]:text-base" />
          <div className="grid gap-1.5">
            <span className="text-xs text-muted-foreground">{photo && photo === photoOf(u) && u.picture ? 'We grabbed this from your Google account' : photo ? 'Looking good' : 'No photo yet'}</span>
            <Button size="sm" variant="outline" onClick={() => fileRef.current && fileRef.current.click()}>{photo ? 'Pick another' : 'Pick a photo'}</Button>
            <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={pick} />
          </div>
        </div>
        <Field label="What should we call you?" htmlFor="w-name" className="mt-5"><Input id="w-name" value={name} onChange={e => setName(e.target.value)} /></Field>
        <dl className="mt-5 grid grid-cols-[6rem_1fr] gap-x-3 gap-y-2 text-sm">
          {row('Role', roleName(team.me && team.me.role, rolesList) || 'Not set yet')}
          {row('Teams', teamNames((team.me && team.me.teams) || [], teamsList).join(', ') || 'Not set yet')}
          {row('Time zone', `${myZone() || 'Unknown'} (from ${MY})`)}
        </dl>
        <p className="mt-4 text-xs text-muted-foreground">{owner && team.me && owner.id === team.me.id ? 'You set these up in Settings › Members.' : `${ownerName} set up your role and teams when inviting you. Something off? Just ping ${ownerName}.`}</p>
        <div className="mt-6 flex justify-end"><Button onClick={done}>All good, let’s go</Button></div>
      </Card>
    </div>
  );
}

// A short tour for your team (0.20), three steps, skippable, replayable from the menu.
const TOURS = {
  everyone: { name: 'Quick', steps: [
    ['These are your tasks', 'Tasks for me shows your teams’ tasks, plus anything assigned to you or made by you. Want the full picture? Pick Everyone from the title, or press ' + kb('Ctrl + 2.')],
    ['Tag tasks with teams', 'Open a task and add teams under Teams. Everyone on those teams sees it under For me right away.'],
    ['It all syncs on its own', 'Changes pop up on everyone’s screen within a second or two. If two people edit the same task at once, both changes are kept.'],
  ] },
  design: { name: 'Designer', steps: [
    ['Design requests come to you', 'Whenever marketing, web, mobile or backend need something designed, they tag the task with Design and it shows up in Tasks for me, right next to yours. Want the full picture? Switch to Everyone.'],
    ['Ready for feedback? Set it to In review', 'Whoever asked can see it’s their turn. Drop your files on the task so they’ve got everything in one place.'],
    ['Your timer is yours', 'Start the timer on a task and it only tracks your time, even if a teammate times the same task.'],
  ] },
  dev: { name: 'Developer', steps: [
    ['Your team’s tasks, all in one place', 'Tasks tagged with your team show up under For me, plus anything assigned to you.'],
    ['Need a design? Tag Design', 'Add Design under Teams on a task and the designers see it right away. Attach files and links so they’ve got the full story.'],
    ['One task at a time', 'Switch it on in Settings › General and starting a timer pauses your other ones. It only ever touches your own tasks.'],
  ] },
  qa: { name: 'QA', steps: [
    ['Stuff to test lands here', 'Tasks tagged QA show up under For me, plus anything assigned to you.'],
    ['Found something? Tag who fixes it', 'Add their team under Teams, like Web or Mobile, and it pops up for them right away.'],
    ['Your timer is yours', 'Start the timer on a task and it only tracks your time, even if a teammate times the same task.'],
  ] },
  marketing: { name: 'Marketing', steps: [
    ['Campaign tasks live here', 'Tasks tagged Marketing show up under For me, plus anything assigned to you.'],
    ['Need a graphic? Tag Design', 'Add Design under Teams on a task and the designers see it right away. Drop in the brief so they’ve got everything.'],
    ['Pings are just for you', 'Pick what notifies you in Settings › Notifications. It only covers your tasks and your teams’ tasks.'],
  ] },
  lead: { name: 'Team lead', steps: [
    ['See it all with Everyone', kb('Ctrl + 2 shows every task across all teams, and Ctrl + 1 brings you back to yours.')],
    ['Zoom in on one team', 'Open the title menu and pick a team to see just its tasks.'],
    ['Pings are just for you', 'Pick what notifies you in Settings › Notifications. It only covers your tasks and your teams’ tasks.'],
  ] },
};
export const tourFor = (team, rolesList) => {
  const t = (team.me && team.me.teams) || [], role = rolesList.find(r => r.id === (team.me && team.me.role)) || {};
  if (role.group === 'Management') return TOURS.lead;
  if (t.includes('design')) return TOURS.design;
  if (t.includes('marketing')) return TOURS.marketing;
  if (t.includes('qa')) return TOURS.qa;
  if (t.some(x => ['web', 'mobile', 'backend', 'wordpress'].includes(x))) return TOURS.dev;
  return TOURS.everyone;
};
export function TeamTour({ tour, onClose }) {
  const [i, setI] = useState(0);
  useEffect(() => { const k = e => { if (e.key === 'Escape') onClose(); }; document.addEventListener('keydown', k); return () => document.removeEventListener('keydown', k); }, []);
  const [title, text] = tour.steps[i], last = i === tour.steps.length - 1;
  return createPortal(
    <section role="dialog" aria-label={`Tour, step ${i + 1} of ${tour.steps.length}`} className="fixed bottom-6 right-6 z-[60] w-[360px] max-w-[calc(100vw-2rem)] rounded-xl border bg-background p-5 anim-zoom ui-float">
      <div className="mb-3 flex items-center justify-between text-xs text-muted-foreground">
        <span>{tour.name} tour · {i + 1} of {tour.steps.length}</span>
        <span className="flex gap-1" aria-hidden="true">{tour.steps.map((_, j) => <span key={j} className={cn('h-1.5 w-4 rounded-full', j <= i ? 'bg-foreground' : 'bg-muted')} />)}</span>
      </div>
      <h2 className="text-[15px] font-semibold">{title}</h2>
      <p className="mt-1.5 text-sm text-muted-foreground">{text}</p>
      <div className="mt-4 flex items-center justify-between gap-2">
        <Button variant="ghost" size="sm" onClick={onClose}>{last ? 'Close' : 'Skip for now'}</Button>
        <span className="flex gap-2">
          {i > 0 && <Button variant="outline" size="sm" onClick={() => setI(i - 1)}>Back</Button>}
          <Button size="sm" onClick={() => (last ? onClose() : setI(i + 1))}>{last ? 'Got it' : 'Next'}</Button>
        </span>
      </div>
      {!last && <p className="mt-3 text-[11px] text-muted-foreground">Replay it anytime from the ⋯ menu › Team tour.</p>}
    </section>, document.body);
}
