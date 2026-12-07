// Profile and people: your status, the Profile, Members and Roles & teams pages in Settings, the invite dialog, and the account menu.
import { useState, useEffect, useRef, useContext } from 'react';
import { cloudInvite, cloudUpdateInvite, cloudCancelInvite, cloudUpdateMember, cloudRemoveMember } from '../cloud.js';
import { cn, MY, norm } from '../lib/base.js';
import { I } from '../components/icons.jsx';
import { Button, Input, Label, Field, MeContext, photoOf, Avatar, useDismiss, Floating, DropdownMenu, Select, ToggleGroup, AlertDialog, Dialog, toast } from '../components/ui.jsx';
import { newId } from '../lib/model.jsx';
import { danger } from '../lib/store.js';
import { InfoTip, SRow, quietBtn } from '../components/settings-bits.jsx';
import { DEFAULT_TEAMS, DEFAULT_ROLES, ACCESS_LABEL, useTeam, teamNames, roleName } from '../lib/team.js';

/* =========================================================
   Profile (0.19.13): lives in Settings › Account, with Members beside it.
   Name, photo, role, phone, status and time zone sync through the `profiles` table.
   ========================================================= */
// A status with a "clear after" time reads as Available once that time passes.
const PRESENCE = [
  { id: 'available', label: 'Available', dot: 'bg-emerald-500' },
  { id: 'busy', label: 'Busy', dot: 'bg-amber-500' },
  { id: 'dnd', label: 'Do not disturb', dot: 'bg-red-500', hint: 'Mutes alerts' },
  { id: 'away', label: 'Away', dot: 'bg-background ring-[1.5px] ring-inset ring-muted-foreground' },
];
export const statusOf = u => {
  const on = !!(u && u.status && (!u.statusUntil || u.statusUntil > Date.now()));
  const s = PRESENCE.find(x => x.id === (on ? u.status : 'available')) || PRESENCE[0];
  return { ...s, note: on || (u && !u.status) ? ((u && u.statusNote) || '') : '' };
};
const CLEAR_AFTER = [
  { id: 'never', label: 'Never', until: () => null },
  { id: '1h', label: '1 h', until: () => Date.now() + 3600000 },
  { id: '4h', label: '4 h', until: () => Date.now() + 4 * 3600000 },
  { id: 'today', label: 'Today', until: () => { const d = new Date(); d.setHours(23, 59, 59, 0); return d.getTime(); } },
];
export const myZone = () => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || ''; } catch (e) { return ''; } };
const zoneCity = z => (z || '').split('/').pop().replace(/_/g, ' ');
const zoneTime = z => { try { return new Date().toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit', timeZone: z || undefined }); } catch (e) { return new Date().toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' }); } };
// A workspace's little square: a steady color from its id.
const WS_COLORS = ['#4f46e5', '#be185d', '#0e7490', '#4d7c0f', '#b45309', '#7c3aed'];
const WsSquare = ({ w, className }) => {
  const n = [...String(w.id)].reduce((a, c) => a + c.charCodeAt(0), 0);
  return <span aria-hidden="true" className={cn('flex size-[22px] shrink-0 items-center justify-center rounded-md text-[11px] font-semibold text-white', className)} style={{ background: WS_COLORS[n % WS_COLORS.length] }}>{(w.name || '?').slice(0, 1).toUpperCase()}</span>;
};

// Your photo with your status dot on its corner.
function StatusAvatar({ u, className, dot = 'size-3' }) {
  const s = statusOf(u);
  return (
    <span className="relative inline-flex shrink-0">
      <Avatar name={u && u.name} picture={photoOf(u)} className={className} />
      <span aria-label={s.label} role="img" className={cn('absolute -bottom-px -right-px rounded-full ring-2 ring-background', dot, s.dot)} />
    </span>
  );
}

// A bordered field that saves when you leave it or press Enter (Esc puts it back).
function ProfileInput({ value, onSave, label, placeholder, type = 'text', required, id }) {
  const [v, setV] = useState(value || '');
  useEffect(() => setV(value || ''), [value]);
  const commit = () => { const t = v.trim(); if (required && !t) { setV(value || ''); return; } if (t !== (value || '')) onSave(t); };
  return <input id={id} type={type} value={v} onChange={e => setV(e.target.value)} onBlur={commit} aria-label={label} placeholder={placeholder} spellCheck={false}
    onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') { e.stopPropagation(); setV(value || ''); setTimeout(() => e.target.blur()); } }}
    className="h-8 w-[230px] shrink-0 rounded-md border border-input px-2.5 text-sm transition-colors placeholder:text-muted-foreground hover:border-foreground/30 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring ui-field" />;
}

// The status list, the note and "clear after". Used in the picker and in the avatar menu.
function StatusPanel({ u, onChange, onDone }) {
  const s = statusOf(u);
  const [note, setNote] = useState(s.note);
  useEffect(() => setNote(s.note), [s.note]);
  const saveNote = () => { const t = note.trim(); if (t !== s.note) onChange({ status: s.id, statusNote: t }); };
  const clearId = !u.statusUntil ? 'never' : null;
  return (
    <div className="grid gap-0.5">
      {PRESENCE.map(x => (
        <button key={x.id} type="button" role="menuitemradio" aria-checked={s.id === x.id}
          onClick={() => { onChange({ status: x.id, statusNote: note.trim(), statusUntil: s.id === x.id ? u.statusUntil || null : null }); onDone && onDone(); }}
          className={cn('flex h-[30px] w-full items-center gap-2 rounded-md px-2 text-left text-[13px] outline-none transition-colors hover:bg-accent focus-visible:bg-accent', s.id === x.id && 'bg-accent')}>
          <span className={cn('size-2 shrink-0 rounded-full', x.dot)} />{x.label}
          {x.hint && <span className="ml-auto text-xs text-muted-foreground">{x.hint}</span>}
          {s.id === x.id && <I.check className={cn('size-3.5', !x.hint && 'ml-auto')} />}
        </button>
      ))}
      <div className="-mx-1 my-1 h-px bg-muted" />
      <label className="px-2 pt-0.5 text-[11px] text-muted-foreground" htmlFor="status-note">Note</label>
      <input id="status-note" value={note} onChange={e => setNote(e.target.value)} onBlur={saveNote} placeholder="What are you up to?" maxLength={80}
        onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); saveNote(); onDone && onDone(); } }}
        className="mx-1 h-[30px] rounded-md border border-input px-2 text-[13px] placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring ui-field" />
      <div className="flex items-center gap-1 px-2 pb-0.5 pt-1.5 text-xs text-muted-foreground">
        <I.timer className="size-3.5 shrink-0" /><span className="mr-auto whitespace-nowrap">Clear after</span>
        {CLEAR_AFTER.map(c => {
          const on = c.id === clearId || (c.id !== 'never' && u.statusUntil && u.clearAfter === c.id);
          return <button key={c.id} type="button" aria-pressed={!!on} onClick={() => onChange({ status: s.id, statusNote: note.trim(), statusUntil: c.until(), clearAfter: c.id })}
            className={cn('h-6 whitespace-nowrap rounded-md px-1.5 text-xs transition-colors hover:bg-accent hover:text-foreground', on && 'bg-accent font-medium text-foreground')}>{c.label}</button>;
        })}
      </div>
    </div>
  );
}

// Profile › Status: a field that opens the status panel.
function StatusPicker({ u, onChange }) {
  const [open, setOpen] = useState(false);
  const a = useRef(null), p = useRef(null);
  useDismiss(open, setOpen, [a, p]);
  const s = statusOf(u);
  return (
    <>
      <button ref={a} type="button" onClick={() => setOpen(o => !o)} aria-haspopup="menu" aria-expanded={open} aria-label={`Status: ${s.label}${s.note ? `, ${s.note}` : ''}`}
        className={cn('flex h-8 w-[230px] shrink-0 items-center gap-2 rounded-md border border-input px-2.5 text-sm transition-colors hover:border-foreground/30 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring ui-field', open && 'border-foreground/40')}>
        <span className={cn('size-2 shrink-0 rounded-full', s.dot)} /><span className="shrink-0">{s.label}</span>
        {s.note && <span className="min-w-0 truncate text-[13px] text-muted-foreground">· {s.note}</span>}
        <I.down className="ml-auto size-3.5 shrink-0 text-muted-foreground" />
      </button>
      <Floating anchorRef={a} panelRef={p} open={open} align="end" className="w-[260px] p-1">
        <div role="menu" aria-label="Status" data-picking="1"><StatusPanel u={u} onChange={onChange} onDone={() => setOpen(false)} /></div>
      </Floating>
    </>
  );
}

// What a teammate sees when they point at your photo on a task. Only your own profile is known for now.
export function PersonHover({ name, children }) {
  const me = useContext(MeContext);
  const [open, setOpen] = useState(false);
  const a = useRef(null), p = useRef(null), t = useRef(null);
  useEffect(() => () => clearTimeout(t.current), []);
  if (!me || !name || norm(name) !== norm(me.name)) return children;
  const s = statusOf(me);
  const show = () => { clearTimeout(t.current); t.current = setTimeout(() => setOpen(true), 350); };
  const hide = () => { clearTimeout(t.current); setOpen(false); };
  return (
    <span ref={a} className="inline-flex" onMouseEnter={show} onMouseLeave={hide}>
      {children}
      <Floating anchorRef={a} panelRef={p} open={open} align="end" className="pointer-events-none w-[280px] rounded-lg p-3.5">
        <div className="grid gap-2.5 text-[13px]">
          <div className="flex items-center gap-3">
            <StatusAvatar u={me} className="h-10 w-10 [&_span]:text-sm" />
            <div className="min-w-0"><div className="truncate text-sm font-semibold">{me.name}</div>{me.role && <div className="truncate text-muted-foreground">{me.role}</div>}</div>
          </div>
          <div className="flex items-center gap-2 text-muted-foreground"><span className={cn('size-2 shrink-0 rounded-full', s.dot)} /><span className="text-foreground">{s.label}</span>{s.note && <span className="truncate">· {s.note}</span>}</div>
          <div className="flex items-center gap-2 text-muted-foreground"><I.timer className="size-3.5 shrink-0" />{zoneTime(me.timeZone)} local time</div>
          {me.email && <div className="flex items-center gap-2 text-muted-foreground"><I.mail className="size-3.5 shrink-0" /><span className="truncate">{me.email}</span></div>}
        </div>
      </Floating>
    </span>
  );
}

// Reads a picked image, crops it square and shrinks it to 192 px, so it stays small enough to sync.
export function squarePhoto(file) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onerror = () => reject(new Error('Couldn’t read that file'));
    r.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('That file isn’t an image Tasks can read'));
      img.onload = () => {
        const n = Math.min(img.width, img.height), size = 192, c = document.createElement('canvas');
        c.width = size; c.height = size;
        c.getContext('2d').drawImage(img, (img.width - n) / 2, (img.height - n) / 2, n, n, 0, 0, size, size);
        resolve(c.toDataURL('image/jpeg', 0.85));
      };
      img.src = r.result;
    };
    r.readAsDataURL(file);
  });
}

// Settings › Profile.
export function ProfilePage({ prof, workspaces, ws, onSwitchWorkspace, onManageWorkspace, onSignOut, cloud }) {
  const u = prof.data.user || {};
  const fileRef = useRef(null);
  const [, tick] = useState(0);
  useEffect(() => { const t = setInterval(() => tick(x => x + 1), 30000); return () => clearInterval(t); }, []);
  const set = patch => prof.updateUser(patch);
  const pick = async e => {
    const f = e.target.files && e.target.files[0]; e.target.value = '';
    if (!f) return;
    try { set({ photo: await squarePhoto(f) }); toast('Photo updated'); } catch (err) { toast.error('Couldn’t use that photo', String(err.message || err)); }
  };
  const email = u.email || (cloud.email && !['off', 'signin', 'loading'].includes(cloud.phase) ? cloud.email : '');
  return <>
    <div className="mb-2 flex items-center gap-3.5">
      <StatusAvatar u={u} className="h-[60px] w-[60px] [&_span]:text-xl" dot="size-3.5" />
      <div className="min-w-0 flex-1">
        <div className="truncate text-[17px] font-semibold">{u.name}</div>
        <div className="truncate text-[13px] text-muted-foreground">{email || 'No email'}</div>
      </div>
      <Button variant="outline" size="sm" onClick={() => fileRef.current && fileRef.current.click()}>Change photo</Button>
      {photoOf(u) && <Button variant="ghost" size="sm" className={cn('text-muted-foreground hover:!bg-destructive/10', danger)} onClick={() => set({ photo: '' })}>Remove</Button>}
      <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp,image/gif" className="hidden" onChange={pick} />
    </div>
    <SRow label="Status"><StatusPicker u={u} onChange={set} /></SRow>
    <SRow label="Display name" info="Your name in the Assignee list. Tasks already assigned to your old name keep it."><ProfileInput value={u.name} onSave={v => set({ name: v })} label="Display name" required /></SRow>
    <SRow label="Role"><ProfileInput value={u.role} onSave={v => set({ role: v })} label="Role" placeholder="e.g. Designer" /></SRow>
    <SRow label="Phone" info="Saved with your profile and synced to your other devices."><ProfileInput value={u.phone} onSave={v => set({ phone: v })} label="Phone number" type="tel" placeholder="+92 …" /></SRow>
    <SRow label="Time zone" info={`Taken from ${MY}’s clock, so others can see your local time.`}><span className="w-[230px] shrink-0 truncate px-2.5 text-[13px] text-muted-foreground">{zoneCity(myZone() || u.timeZone)} · {zoneTime(myZone() || u.timeZone)}</span></SRow>
    {cloud.profileMissing && <p className="mt-1 rounded-md bg-amber-500/10 px-2.5 py-2 text-xs text-amber-700 dark:text-amber-300">Your profile is saved on {MY}. To sync it, run setup.sql once more in Supabase (CLOUD-SETUP.md has the step).</p>}
    <div className="my-2 h-px bg-border" />
    <div className="flex items-center justify-between pb-1">
      <span className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground/80">Your workspaces</span>
      <button type="button" className={quietBtn} onClick={onManageWorkspace}>Manage<I.right className="size-3" /></button>
    </div>
    {workspaces.map(w => (
      <button key={w.id} type="button" onClick={() => onSwitchWorkspace(w.id)} aria-current={w.id === ws ? 'true' : undefined}
        className={cn('flex h-9 w-full items-center gap-2.5 rounded-md px-2.5 text-left text-sm transition-colors hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring', w.id === ws && 'bg-accent hover:bg-accent')}>
        <WsSquare w={w} /><span className="min-w-0 flex-1 truncate">{w.name}</span>
        <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground">Owner</span>
        <span className="flex w-3.5 justify-center">{w.id === ws && <I.check className="size-3.5" />}</span>
      </button>
    ))}
    <div className="my-2 h-px bg-border" />
    <SRow label={u.via === 'google' ? 'Signed in with Google' : 'Using Tasks without Google'} info={`Sign out takes you back to the sign-in screen on ${MY}. Your tasks stay here. Cloud sync has its own sign-in, under Cloud & backups.`}>
      <button type="button" className={cn(quietBtn, 'hover:!bg-destructive/10', danger)} onClick={onSignOut}><I.logout className="size-3.5" />Sign out</button>
    </SRow>
  </>;
}

// Settings › Members (0.20). Everyone on the team, and the people invited who haven't signed in yet.
// The Owner and Admins invite people, change their role, access and teams, and remove them.
export function MembersPage({ prof, cloud, teamsList = DEFAULT_TEAMS, rolesList = DEFAULT_ROLES }) {
  const team = useTeam();
  const u = prof.data.user || {};
  const [dlg, setDlg] = useState(null); // { kind: 'invite' } | { kind: 'member', m } | { kind: 'invite-edit', inv }
  const [removing, setRemoving] = useState(null);
  if (!team.on) {
    const email = u.email || (cloud.email && !['off', 'signin', 'loading'].includes(cloud.phase) ? cloud.email : '');
    return <>
      <h3 className="mb-1.5 flex items-center gap-2 text-[15px] font-semibold">Members<InfoTip label="About members">Your teammates show up here once cloud sync is on and your Supabase project has the teams update.</InfoTip></h3>
      <div className="flex min-h-12 items-center gap-3 rounded-md px-2 text-sm">
        <StatusAvatar u={u} className="h-[30px] w-[30px] [&_span]:text-xs" dot="size-2.5" />
        <div className="min-w-0 flex-1"><div className="truncate">{u.name} <span className="text-muted-foreground">(you)</span></div><div className="truncate text-xs text-muted-foreground">{[u.role, email].filter(Boolean).join(' · ') || 'No email'}</div></div>
        <span className="px-2 text-[13px] text-muted-foreground">Owner</span>
      </div>
    </>;
  }
  const teamsText = ids => (ids && ids.length ? (ids.length === teamsList.length ? 'All teams' : teamNames(ids, teamsList).join(', ')) : 'No team yet');
  const n = team.members.length, ni = team.invites.length;
  const canEdit = m => team.admin && m.id !== team.uid && m.access !== 'owner';
  const remove = async () => {
    const m = removing; setRemoving(null);
    try { await cloudRemoveMember(m.id); toast(`${m.name || m.email} is off the team`, 'Their tasks stay right where they are.'); }
    catch (e) { toast.error('Couldn’t remove them', e.message); }
  };
  const cancelInvite = async inv => {
    try { await cloudCancelInvite(inv.email); toast('Invite cancelled', inv.email); }
    catch (e) { toast.error('Couldn’t cancel the invite', e.message); }
  };
  return <>
    <div className="mb-3 flex items-start justify-between gap-3">
      <div>
        <h3 className="text-[15px] font-semibold">Members</h3>
        <p className="text-xs text-muted-foreground">{n} {n === 1 ? 'member' : 'members'}{ni ? ` · ${ni} invited` : ''}</p>
      </div>
      {team.admin && <Button size="sm" onClick={() => setDlg({ kind: 'invite' })}><I.plus className="size-3.5" />Invite people</Button>}
    </div>
    <div className="grid gap-0.5">
      {team.members.map(m => (
        <div key={m.id} className="group/row flex min-w-0 min-h-12 items-center gap-3 rounded-md px-2 text-sm hover:bg-muted/50">
          {m.id === team.uid ? <StatusAvatar u={u} className="h-[30px] w-[30px] [&_span]:text-xs" dot="size-2.5" /> : <Avatar name={m.name || m.email} picture={m.photo || undefined} className="h-[30px] w-[30px] [&_span]:text-xs" />}
          <div className="min-w-0 flex-1">
            <div className="truncate">{m.name || m.email || 'New teammate'}{m.id === team.uid && <span className="text-muted-foreground"> (you)</span>}</div>
            <div className="truncate text-xs text-muted-foreground">{[roleName(m.role, rolesList), m.email].filter(Boolean).join(' · ')}</div>
          </div>
          <span className="hidden max-w-32 shrink-0 truncate text-right text-xs text-muted-foreground sm:block">{teamsText(m.teams)}</span>
          <span className="w-16 text-right text-[13px] text-muted-foreground">{ACCESS_LABEL[m.access] || 'Member'}</span>
          <span className="flex w-7 justify-end">
            {canEdit(m) && <DropdownMenu align="end" trigger={p => <button {...p} type="button" aria-label={`Options for ${m.name || m.email}`} className="flex size-7 items-center justify-center rounded-md text-muted-foreground opacity-0 hover:bg-muted hover:text-foreground focus-visible:opacity-100 group-hover/row:opacity-100 aria-expanded:opacity-100"><I.more className="size-3.5" /></button>}
              items={[
                { icon: <I.pencil className="size-3.5" />, label: 'Change role, access or teams', onSelect: () => setDlg({ kind: 'member', m }) },
                'sep',
                { icon: <I.logout className="size-3.5" />, label: 'Remove from team', destructive: true, onSelect: () => setRemoving(m) },
              ]} />}
          </span>
        </div>
      ))}
    </div>
    {ni > 0 && <>
      <div className="mb-1 mt-5 text-xs text-muted-foreground">Invited, not signed in yet</div>
      <div className="grid gap-0.5">
        {team.invites.map(inv => (
          <div key={inv.email} className="group/row flex min-w-0 min-h-11 items-center gap-3 rounded-md px-2 text-sm hover:bg-muted/50">
            <span className="flex h-[30px] w-[30px] shrink-0 items-center justify-center rounded-full border border-dashed text-muted-foreground"><I.mail className="size-3.5" /></span>
            <div className="min-w-0 flex-1"><div className="truncate">{inv.email}</div><div className="truncate text-xs text-muted-foreground">{roleName(inv.role, rolesList) || 'No role yet'}</div></div>
            <span className="hidden max-w-32 shrink-0 truncate text-right text-xs text-muted-foreground sm:block">{teamsText(inv.teams)}</span>
            <span className="w-16 text-right text-[13px] text-muted-foreground">{ACCESS_LABEL[inv.access] || 'Member'}</span>
            <span className="flex w-7 justify-end">
              {team.admin && <DropdownMenu align="end" trigger={p => <button {...p} type="button" aria-label={`Options for ${inv.email}`} className="flex size-7 items-center justify-center rounded-md text-muted-foreground opacity-0 hover:bg-muted hover:text-foreground focus-visible:opacity-100 group-hover/row:opacity-100 aria-expanded:opacity-100"><I.more className="size-3.5" /></button>}
                items={[
                  { icon: <I.pencil className="size-3.5" />, label: 'Change role, access or teams', onSelect: () => setDlg({ kind: 'invite-edit', inv }) },
                  { icon: <I.copy className="size-3.5" />, label: 'Copy a heads-up message', onSelect: () => copyText(inviteNote(inv.email, u.name)).then(() => toast('Copied', 'Paste it in a chat or email to them.')) },
                  'sep',
                  { icon: <I.x className="size-3.5" />, label: 'Cancel invite', destructive: true, onSelect: () => cancelInvite(inv) },
                ]} />}
            </span>
          </div>
        ))}
      </div>
    </>}
    {!team.admin && <p className="mt-4 text-xs text-muted-foreground">The Owner and Admins invite people and set their roles and teams.</p>}
    <InviteDialog state={dlg} onClose={() => setDlg(null)} teamsList={teamsList} rolesList={rolesList} />
    <AlertDialog open={!!removing} title={`Remove ${removing ? (removing.name || removing.email) : ''} from the team?`}
      description="They won’t be able to sign in or see the team’s tasks anymore. Tasks they made or worked on stay put. You can invite them again anytime."
      confirmLabel="Remove" onConfirm={remove} onCancel={() => setRemoving(null)} />
  </>;
}
export const copyText = t => (navigator.clipboard ? navigator.clipboard.writeText(t) : Promise.reject(new Error('no clipboard'))).catch(() => {});
const inviteNote = (email, from) => `Hey! ${from ? `${from} added` : 'You’re on'} you to our Taskit team. Install Taskit, click “Continue with Google” and sign in with ${email}. That’s it, you’re in.`;

// Invite people, or change someone's role, access and teams.
function InviteDialog({ state, onClose, teamsList, rolesList }) {
  const open = !!state;
  const kind = state && state.kind, cur = state && (state.m || state.inv);
  const [emails, setEmails] = useState([]); const [typed, setTyped] = useState('');
  const [role, setRole] = useState(''); const [access, setAccess] = useState('member'); const [teams, setTeams] = useState([]);
  const [busy, setBusy] = useState(false); const [err, setErr] = useState('');
  useEffect(() => {
    if (!open) return;
    setErr(''); setTyped(''); setEmails([]);
    setRole(cur ? (rolesList.find(r => r.id === cur.role || norm(r.name) === norm(cur.role)) || {}).id || cur.role || '' : '');
    setAccess(cur ? (cur.access === 'admin' ? 'admin' : 'member') : 'member');
    setTeams(cur ? cur.teams || [] : []);
  }, [open]);
  const take = text => {
    const parts = String(text).split(/[\s,;]+/).map(x => x.trim().toLowerCase()).filter(Boolean);
    const bad = parts.filter(x => !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(x));
    setEmails(l => [...new Set([...l, ...parts.filter(x => !bad.includes(x))])]);
    setTyped(bad.join(', '));
    setErr(bad.length ? `${bad.length === 1 ? 'That doesn’t' : 'Those don’t'} look like an email: ${bad.join(', ')}` : '');
  };
  const save = async () => {
    setBusy(true); setErr('');
    try {
      if (kind === 'invite') {
        const list = [...emails]; if (typed.trim()) { take(typed); setBusy(false); return; }
        const failed = [];
        for (const email of list) { try { await cloudInvite({ email, access, role, teams }); } catch (e) { failed.push(`${email}: ${e.message}`); } }
        if (failed.length) { setErr(failed.join('\n')); setEmails(list.filter(e => failed.some(f => f.startsWith(e + ':')))); setBusy(false); return; }
        toast(list.length === 1 ? `${list[0]} is invited` : `${list.length} people invited`, 'Give them a quick heads-up so they know to sign in with Google.');
      } else if (kind === 'member') { await cloudUpdateMember(cur.id, { access, role, teams }); toast(`${cur.name || cur.email} is updated`); }
      else { await cloudUpdateInvite(cur.email, { access, role, teams }); toast('Invite updated', cur.email); }
      onClose();
    } catch (e) { setErr(e.message); }
    setBusy(false);
  };
  const count = kind === 'invite' ? emails.length : 1;
  const roleOptions = [{ value: '', label: 'No role' }, ...rolesList.map(r => ({ value: r.id, label: r.name, group: r.group || 'Other' }))];
  const title = kind === 'invite' ? 'Invite people' : `Update ${cur ? (cur.name || cur.email) : ''}`;
  return (
    <Dialog open={open} onClose={onClose} title={title} className="max-w-lg"
      description={kind === 'invite' ? 'They’ll sign in with Google using this email. We don’t send anything, so give them a quick heads-up.' : 'Changes show up for them right away.'}
      footer={<>
        <Button variant="outline" onClick={onClose}>Cancel</Button>
        <Button onClick={save} disabled={busy || (kind === 'invite' && !emails.length && !typed.trim())}>
          {busy ? 'Saving…' : kind === 'invite' ? `Invite ${count > 1 ? `${count} people` : count === 1 ? '1 person' : 'people'}` : 'Save'}
        </Button>
      </>}>
      {kind === 'invite' && (
        <Field label="Emails" htmlFor="inv-emails">
          <div className="flex min-h-9 flex-wrap items-center gap-1.5 rounded-md border border-input px-2 py-1.5 focus-within:ring-1 focus-within:ring-ring ui-field">
            {emails.map(e => (
              <span key={e} className="inline-flex h-6 max-w-full items-center gap-1 rounded-full bg-muted pl-2.5 pr-1 text-xs">
                <span className="truncate">{e}</span>
                <button type="button" aria-label={`Remove ${e}`} onClick={() => setEmails(l => l.filter(x => x !== e))} className={cn('flex size-4 items-center justify-center rounded-full text-muted-foreground', danger)}><I.x className="size-3" /></button>
              </span>
            ))}
            <input id="inv-emails" autoFocus value={typed} onChange={e => { const v = e.target.value; if (/[,;\s]$/.test(v)) take(v); else setTyped(v); }}
              onKeyDown={e => { if (e.key === 'Enter' && typed.trim()) { e.preventDefault(); take(typed); } if (e.key === 'Backspace' && !typed && emails.length) setEmails(l => l.slice(0, -1)); }}
              onBlur={() => typed.trim() && take(typed)} onPaste={e => { e.preventDefault(); take(typed + ' ' + e.clipboardData.getData('text')); }}
              placeholder={emails.length ? 'Add more, comma separated' : 'name@company.com, another@company.com'} className="min-w-[10rem] flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground" />
          </div>
        </Field>
      )}
      <div className="grid gap-4 sm:grid-cols-[1fr_auto]">
        <Field label="Role" htmlFor="inv-role"><Select id="inv-role" value={role} onChange={setRole} options={roleOptions} placeholder="Pick a role" searchable /></Field>
        <div className="grid gap-2">
          <Label>Access</Label>
          <ToggleGroup label="Access" value={access} onChange={setAccess} items={[{ value: 'member', label: 'Member' }, { value: 'admin', label: 'Admin' }]} />
        </div>
      </div>
      <p className="-mt-3 text-xs text-muted-foreground">{access === 'admin' ? 'Admins can also invite people and change statuses, buckets, automations, platforms, roles and teams.' : 'Members can add and edit any task, and delete the ones they made.'}</p>
      <div className="grid gap-2">
        <Label>Teams <span className="font-normal text-muted-foreground">· they’ll see these teams’ tasks under For me</span></Label>
        <div className="flex flex-wrap gap-1.5">
          {teamsList.map(t => {
            const on = teams.includes(t.id);
            return <button key={t.id} type="button" aria-pressed={on} onClick={() => setTeams(l => on ? l.filter(x => x !== t.id) : [...l, t.id])}
              className={cn('h-7 rounded-full border px-3 text-xs transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring', on ? 'border-primary bg-primary text-primary-foreground' : 'border-input text-foreground hover:bg-muted')}>{t.name}</button>;
          })}
        </div>
      </div>
      {err && <p className="whitespace-pre-line break-words text-sm text-destructive">{err}</p>}
    </Dialog>
  );
}

// Settings › Roles & teams (0.20). Owner and Admins add, rename and remove; everyone else can look.
export function RolesTeamsPage({ teamsList, rolesList, onSaveTeams, onSaveRoles, taskCounts = {}, onMoveTasks }) {
  const team = useTeam();
  const can = !team.on || team.admin;
  const [edit, setEdit] = useState(null); // { kind, id, name, group }
  const [del, setDel] = useState(null); // { kind, item, to }
  const people = (kind, id) => (kind === 'team' ? team.members.filter(m => (m.teams || []).includes(id)) : team.members.filter(m => m.role === id || norm(m.role) === norm((rolesList.find(r => r.id === id) || {}).name)));
  const countText = (kind, id) => {
    const p = people(kind, id).length, t = kind === 'team' ? taskCounts[id] || 0 : 0;
    return [team.on ? `${p} ${p === 1 ? 'person' : 'people'}` : '', kind === 'team' ? `${t} ${t === 1 ? 'task' : 'tasks'}` : ''].filter(Boolean).join(' · ');
  };
  const saveEdit = () => {
    const name = (edit.name || '').trim();
    if (!name) { setEdit(null); return; }
    const list = edit.kind === 'team' ? teamsList : rolesList;
    if (list.some(x => x.id !== edit.id && norm(x.name) === norm(name))) { toast.error(`There’s already a ${edit.kind} called “${name}”`); return; }
    if (edit.kind === 'team') onSaveTeams(edit.id ? teamsList.map(t => t.id === edit.id ? { ...t, name } : t) : [...teamsList, { id: 't-' + newId(), name }]);
    else onSaveRoles(edit.id ? rolesList.map(r => r.id === edit.id ? { ...r, name, group: (edit.group || '').trim() || r.group } : r) : [...rolesList, { id: 'r-' + newId(), name, group: (edit.group || '').trim() || 'Other' }]);
    setEdit(null);
  };
  const askDelete = (kind, item) => {
    const used = people(kind, item.id).length + (kind === 'team' ? taskCounts[item.id] || 0 : 0);
    if (!used) { doDelete(kind, item, ''); return; }
    setDel({ kind, item, to: '' });
  };
  const doDelete = async (kind, item, to) => {
    setDel(null);
    const failed = [];
    for (const m of people(kind, item.id)) {
      try {
        if (kind === 'team') await cloudUpdateMember(m.id, { teams: [...new Set((m.teams || []).filter(x => x !== item.id).concat(to ? [to] : []))] });
        else await cloudUpdateMember(m.id, { role: to });
      } catch (e) { failed.push(m.name || m.email); }
    }
    if (kind === 'team') { onMoveTasks(item.id, to); onSaveTeams(teamsList.filter(t => t.id !== item.id)); }
    else onSaveRoles(rolesList.filter(r => r.id !== item.id));
    toast(`${item.name} is gone`, failed.length ? `Couldn’t update ${failed.join(', ')}. Change them by hand in Members.` : to ? 'Its people and tasks moved over.' : undefined);
  };
  const row = (kind, x) => (
    <div key={x.id} className="group/row flex min-w-0 min-h-10 items-center gap-3 rounded-md px-2 py-1.5 text-sm hover:bg-muted/50">
      {edit && edit.kind === kind && edit.id === x.id ? (
        <form className="flex min-w-0 flex-1 items-center gap-2" onSubmit={e => { e.preventDefault(); saveEdit(); }}>
          <Input autoFocus value={edit.name} onChange={e => setEdit({ ...edit, name: e.target.value })} onKeyDown={e => { if (e.key === 'Escape') { e.stopPropagation(); setEdit(null); } }} className="h-8" aria-label={`${kind === 'team' ? 'Team' : 'Role'} name`} />
          {kind === 'role' && <Input value={edit.group || ''} onChange={e => setEdit({ ...edit, group: e.target.value })} className="h-8 w-36" placeholder="Group" aria-label="Group" />}
          <Button size="sm" type="submit">Save</Button>
        </form>
      ) : <>
        <span className="min-w-0 flex-1">
          <span className="block truncate">{x.name}</span>
          {kind === 'role' && x.group && <span className="block truncate text-xs text-muted-foreground">{x.group}</span>}
        </span>
        <span className="relative flex shrink-0 items-center justify-end">
          <span className={cn('truncate text-right text-xs text-muted-foreground', can && 'transition-opacity group-focus-within/row:opacity-0 group-hover/row:opacity-0')}>{countText(kind, x.id)}</span>
          {can && <span className="absolute right-0 flex gap-0.5 opacity-0 transition-opacity focus-within:opacity-100 group-hover/row:opacity-100">
            <button type="button" className={quietBtn} onClick={() => setEdit({ kind, id: x.id, name: x.name, group: x.group })}>Rename</button>
            <button type="button" className={cn(quietBtn, 'hover:!bg-destructive/10', danger)} onClick={() => askDelete(kind, x)}>Delete</button>
          </span>}
        </span>
      </>}
    </div>
  );
  const addRow = kind => edit && edit.kind === kind && !edit.id && (
    <form className="flex items-center gap-2 px-2 py-1" onSubmit={e => { e.preventDefault(); saveEdit(); }}>
      <Input autoFocus value={edit.name} onChange={e => setEdit({ ...edit, name: e.target.value })} onKeyDown={e => { if (e.key === 'Escape') { e.stopPropagation(); setEdit(null); } }} className="h-8" placeholder={kind === 'team' ? 'Team name' : 'Role name'} aria-label={kind === 'team' ? 'Team name' : 'Role name'} />
      {kind === 'role' && <Input value={edit.group || ''} onChange={e => setEdit({ ...edit, group: e.target.value })} className="h-8 w-36" placeholder="Group" aria-label="Group" />}
      <Button size="sm" type="submit">Add</Button>
      <Button size="sm" variant="ghost" onClick={() => setEdit(null)}>Cancel</Button>
    </form>
  );
  const others = del ? (del.kind === 'team' ? teamsList : rolesList).filter(x => x.id !== del.item.id) : [];
  return <>
    <h3 className="text-[15px] font-semibold">Roles &amp; teams</h3>
    <p className="mb-4 text-xs text-muted-foreground">Shape how your team is set up. {can ? 'Only the Owner and Admins can change these, and a rename updates everyone at once.' : 'The Owner and Admins look after these.'}</p>
    <div className="mb-1 flex items-center justify-between gap-2">
      <h4 className="text-sm font-medium">Teams <span className="font-normal text-muted-foreground">· tasks are tagged with these</span></h4>
      {can && <button type="button" className={quietBtn} onClick={() => setEdit({ kind: 'team', id: null, name: '' })}><I.plus className="size-3.5" />Add team</button>}
    </div>
    <div className="mb-6 grid gap-0.5">{teamsList.map(t => row('team', t))}{addRow('team')}</div>
    <div className="mb-1 flex items-center justify-between gap-2">
      <h4 className="text-sm font-medium">Roles <span className="font-normal text-muted-foreground">· job titles, grouped</span></h4>
      {can && <button type="button" className={quietBtn} onClick={() => setEdit({ kind: 'role', id: null, name: '', group: '' })}><I.plus className="size-3.5" />Add role</button>}
    </div>
    <div className="grid gap-0.5">{rolesList.map(r => row('role', r))}{addRow('role')}</div>
    {can && <p className="mt-3 text-xs text-muted-foreground">Removing one that’s in use? We’ll ask where its people{' '}and tasks should go first, so nothing gets lost.</p>}
    <Dialog open={!!del} onClose={() => setDel(null)} title={del ? `Where should ${del.item.name}’s ${del.kind === 'team' ? 'people and tasks' : 'people'} go?` : ''} className="max-w-md"
      description={del ? (del.kind === 'team' ? `${countText('team', del.item.id)} use ${del.item.name}. Pick a team to move them to, or just drop the tag.` : `${countText('role', del.item.id)} ${people('role', del.item.id).length === 1 ? 'has' : 'have'} this role. Pick a new one for them.`) : ''}
      footer={<>
        <Button variant="outline" onClick={() => setDel(null)}>Cancel</Button>
        <Button variant="destructive" onClick={() => doDelete(del.kind, del.item, del.to)}>Delete {del ? del.item.name : ''}</Button>
      </>}>
      {del && <Field label={del.kind === 'team' ? 'Move to' : 'New role'} htmlFor="del-to">
        <Select id="del-to" value={del.to} onChange={v => setDel(d => ({ ...d, to: v }))} options={[{ value: '', label: del.kind === 'team' ? 'No team, just drop the tag' : 'No role' }, ...others.map(x => ({ value: x.id, label: x.name }))]} />
      </Field>}
    </Dialog>
  </>;
}

// The menu on your photo at the bottom of the rail.
export function AccountMenu({ me, wsName, workspaces, ws, railOpen, onStatus, onProfile, onSettings, onSwitchWorkspace, onSignOut }) {
  const [open, setOpen] = useState(false), [statusOpen, setStatusOpen] = useState(false);
  const a = useRef(null), p = useRef(null);
  useDismiss(open, setOpen, [a, p]);
  useEffect(() => { if (!open) setStatusOpen(false); }, [open]);
  const s = statusOf(me);
  const item = 'flex h-[30px] w-full items-center gap-2.5 rounded-md px-2 text-left text-sm outline-none transition-colors hover:bg-accent focus-visible:bg-accent [&>svg]:size-3.5 [&>svg]:text-muted-foreground';
  const go = f => () => { setOpen(false); f(); };
  return (
    <>
      <button ref={a} type="button" aria-label="Your account" aria-haspopup="menu" aria-expanded={open} onClick={e => { e.stopPropagation(); setOpen(o => !o); }}
        className="flex w-full shrink-0 items-center gap-3 rounded-[9px] p-[5px] text-left hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
        <StatusAvatar u={me} className="h-[30px] w-[30px] bg-card ring-1 ring-border" dot="size-2.5" />
        <span className={cn('min-w-0 flex-1 truncate whitespace-nowrap text-[13px] font-medium transition-opacity duration-150', railOpen ? 'opacity-100' : 'opacity-0')}>{me.name || 'Your account'}</span>
      </button>
      <Floating anchorRef={a} panelRef={p} open={open} className="w-[264px] p-1">
        <div role="menu" aria-label="Your account" onClick={e => e.stopPropagation()}>
          <div className="flex items-center gap-2.5 p-2">
            <StatusAvatar u={me} className="h-[34px] w-[34px] [&_span]:text-xs" dot="size-2.5" />
            <div className="min-w-0"><div className="truncate text-sm font-semibold">{me.name}</div><div className="truncate text-xs text-muted-foreground">{[me.role, wsName].filter(Boolean).join(' · ')}</div></div>
          </div>
          <button type="button" aria-expanded={statusOpen} onClick={() => setStatusOpen(o => !o)}
            className="mx-1 mb-1 flex h-8 w-[calc(100%-8px)] items-center gap-2 rounded-md border border-input px-2 text-left text-[13px] transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring ui-field">
            <span className={cn('size-2 shrink-0 rounded-full', s.dot)} />{s.label}
            {s.note && <span className="min-w-0 flex-1 truncate text-right text-xs text-muted-foreground">{s.note}</span>}
            <I.down className={cn('size-3 shrink-0 text-muted-foreground transition-transform', !s.note && 'ml-auto', statusOpen && 'rotate-180')} />
          </button>
          {statusOpen ? <div className="pb-1"><StatusPanel u={me} onChange={onStatus} onDone={() => setStatusOpen(false)} /></div> : <>
          <div className="-mx-1 my-1 h-px bg-muted" />
          <button type="button" role="menuitem" className={item} onClick={go(onProfile)}><I.user />Profile</button>
          <button type="button" role="menuitem" className={item} onClick={go(onSettings)}><I.gear />Settings</button>
          {workspaces.length > 1 && <>
            <div className="-mx-1 my-1 h-px bg-muted" />
            <div className="px-2 pb-0.5 pt-1.5 text-[11px] font-medium uppercase tracking-wider text-muted-foreground/80">Switch workspace</div>
            {workspaces.map(w => (
              <button key={w.id} type="button" role="menuitemradio" aria-checked={w.id === ws} className={item} onClick={go(() => { if (w.id !== ws) onSwitchWorkspace(w.id); })}>
                <WsSquare w={w} className="size-[18px] rounded-[5px] text-[10px]" /><span className="min-w-0 flex-1 truncate">{w.name}</span>{w.id === ws && <I.check className="!text-foreground" />}
              </button>
            ))}
          </>}
          <div className="-mx-1 my-1 h-px bg-muted" />
          <button type="button" role="menuitem" className={cn(item, 'hover:!bg-destructive/10 hover:!text-destructive focus-visible:!bg-destructive/10 focus-visible:!text-destructive [&:hover>svg]:!text-destructive')} onClick={go(onSignOut)}><I.logout />Sign out</button>
          </>}
        </div>
      </Floating>
    </>
  );
}
