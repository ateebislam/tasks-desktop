/* The Home page. Since 0.22.3 it depends on your role: roleGroup sorts a job title into a group,
   GREETINGS holds the lines shown at the top, and OverviewView is the page behind "Open overview". */
import React, { useState, useEffect, useRef } from 'react';
import { cn, norm } from '../lib/base.js';
import { I } from '../components/icons.jsx';
import { Kbd, Avatar } from '../components/ui.jsx';
import { toISO, fromISO, fmtDay, shortDate } from '../lib/dates.js';
import { BUCKET_STATUSES, BS, bucketStatus, ADD_REASONS, NO_REASON, reasonOf, bucketScope } from '../lib/model.jsx';
import { plural } from '../lib/store.js';
import { trackedIn, fmtShort, dayDiff, due } from '../lib/tasks.jsx';
import { dimIcon } from './documents/DocumentsView.jsx';
import { DEFAULT_ROLES, teamNames, roleName, memberFor } from '../lib/team.js';

// Home is a command center: one box to find a task, bucket or document, start a timer, or capture
// something to the Inbox. It stays a plain search bar until you type. Three tiles sit underneath.
/* =========================================================
   Role-based Home (0.22.3)
   ========================================================= */
/* The Home greeting: one short line for the person's job role and the time of day.
   Morning 5 to 12, afternoon 12 to 17, evening 17 to 22, late night after that. One line a day, so it doesn't
   change every time Home opens. */
const GREETINGS = {
  Management: {
    morning: ['Morning, {name}', 'Coffee first, {name}', 'Rise and plan, {name}', 'Good morning, {name}'],
    afternoon: ['Afternoon, {name}', 'Halfway there, {name}', 'Good afternoon, {name}'],
    evening: ['Evening, {name}', 'Almost done, {name}', 'Good evening, {name}'],
    late: ['Up late, {name}?', 'Midnight planning, {name}?'],
  },
  Design: {
    morning: ['Fresh pixels, {name}', 'Morning, {name}'],
    afternoon: ['Pixel time, {name}', 'Afternoon, {name}'],
    evening: ['Last round of feedback, {name}?', 'Evening, {name}'],
    late: ['Still nudging pixels, {name}?'],
  },
  Development: {
    morning: ['Green builds today, {name}', 'Morning, {name}'],
    afternoon: ['Ship something, {name}', 'Afternoon, {name}'],
    evening: ['Commit, push, go home, {name}', 'Evening, {name}'],
    late: ['Still coding, {name}?'],
  },
  QA: {
    morning: ['Let’s break things, {name}', 'Bug hunting, {name}?'],
    afternoon: ['Any brave bugs today, {name}?'],
    evening: ['Last test run, {name}?'],
    late: ['The bugs can wait, {name}'],
  },
  Marketing: {
    morning: ['Big news today, {name}?', 'Morning, {name}'],
    afternoon: ['Headline time, {name}'],
    evening: ['Schedule it and go, {name}'],
    late: ['Let it trend overnight, {name}'],
  },
};
const FRIDAY_GREETINGS = ['Happy Friday, {name}', 'Friday at last, {name}'];
const daySlot = h => (h >= 5 && h < 12 ? 'morning' : h >= 12 && h < 17 ? 'afternoon' : h >= 17 && h < 22 ? 'evening' : 'late');
// The role's group from Roles & teams (Design, Development, Marketing, Management). QA has lines of its own.
export function roleGroup(role, roles) {
  if (!role) return '';
  const r = (roles || DEFAULT_ROLES).find(x => x.id === role || norm(x.name) === norm(role));
  const name = norm(r ? r.name : role);
  if (name === 'qa' || name.startsWith('qa ') || name.includes('quality')) return 'QA';
  if (r && r.group) return r.group;
  if (/manager|owner|lead|head/.test(name)) return 'Management';
  if (/design/.test(name)) return 'Design';
  if (/develop|engineer|wordpress/.test(name)) return 'Development';
  if (/market|seo|content/.test(name)) return 'Marketing';
  return '';
}
export function greetingFor(name, group, now = new Date()) {
  const first = (name || '').trim().split(/\s+/)[0] || '';
  const slot = daySlot(now.getHours());
  const day = Math.floor((now - new Date(now.getFullYear(), 0, 0)) / 864e5);
  let lines = (GREETINGS[group] || GREETINGS.Management)[slot];
  if (now.getDay() === 5 && slot !== 'late' && day % 2 === 0) lines = FRIDAY_GREETINGS;
  const line = lines[day % lines.length];
  return first ? line.replace('{name}', first) : line.replace(/,? \{name\}/, '');
}

/* How a bucket in progress is doing: tasks done against time used, scope added after the start, and health.
   Late: past its end with open tasks. At risk: time used runs 15 points ahead of tasks done, or tasks are blocked. */
const HEALTH = {
  late: { label: 'Late', dot: 'bg-red-500', text: 'text-red-600 dark:text-red-400' },
  risk: { label: 'At risk', dot: 'bg-amber-500', text: 'text-muted-foreground' },
  ok: { label: 'On track', dot: 'bg-muted-foreground/40', text: 'text-muted-foreground' },
};
const REASON_SHADES = ['bg-foreground/80', 'bg-foreground/45', 'bg-foreground/25', 'bg-foreground/15', 'bg-foreground/10'];
export function bucketsInProgress(buckets, tasks, keep = () => true) {
  const todayISO = toISO(new Date());
  return buckets.filter(b => !String(b.id).startsWith('auto-') && bucketStatus(b) !== 'done'
      && (b.start ? b.start <= todayISO : bucketStatus(b) !== BUCKET_STATUSES[0].id))
    .map(b => {
      const sc = bucketScope(b, tasks) || { added: [], reasons: [], late: false, slip: 0 };
      const ts = tasks.filter(t => !t.inbox && norm(t.bucket) === norm(b.name) && keep(t));
      const done = ts.filter(t => t.status === 'done').length, blocked = ts.filter(t => t.status === 'blocked').length;
      const added = sc.added.filter(keep);
      const reasons = [...ADD_REASONS, NO_REASON].map(r => ({ ...r, n: added.filter(t => reasonOf(t).id === r.id).length })).filter(r => r.n);
      let used = null;
      if (b.start && b.end && b.end > b.start) used = Math.max(0, Math.min(100, Math.round((Date.now() - +fromISO(b.start)) / (+fromISO(b.end) + 864e5 - +fromISO(b.start)) * 100)));
      const pct = ts.length ? Math.round(done / ts.length * 100) : 0;
      const late = !!b.end && b.end < todayISO && ts.length > done;
      const health = late ? 'late' : (used != null && used - pct >= 15) || blocked ? 'risk' : 'ok';
      return { b, ts, done, total: ts.length, blocked, pct, used, added, reasons, slip: sc.slip || 0, health };
    })
    .filter(x => x.total > 0)
    .sort((x, y) => ['late', 'risk', 'ok'].indexOf(x.health) - ['late', 'risk', 'ok'].indexOf(y.health) || (x.b.end || '9').localeCompare(y.b.end || '9'));
}
const HealthLabel = ({ h }) => (
  <span className={cn('inline-flex items-center gap-2 whitespace-nowrap text-[13px]', HEALTH[h].text)}><span className={cn('size-1.5 shrink-0 rounded-full', HEALTH[h].dot)} />{HEALTH[h].label}</span>
);
// Tasks done as a bar, with a tick where the time used so far sits.
const DoneBar = ({ pct, used }) => (
  <div className="relative h-1 rounded-full bg-foreground/10" title={used != null ? `${pct}% done, ${used}% of the time used` : `${pct}% done`}>
    <div className="h-1 rounded-full bg-foreground/60" style={{ width: `${pct}%` }} />
    {used != null && <span aria-hidden="true" className="absolute -top-1 h-3 w-[1.5px] rounded-full bg-muted-foreground" style={{ left: `${used}%` }} />}
  </div>
);
const ScopeBar = ({ reasons }) => !reasons.length ? <div className="h-1 rounded-full bg-foreground/5" /> : (
  <div className="flex h-1 gap-0.5">{reasons.map((r, i) => <div key={r.id} className={cn('rounded-[1px]', REASON_SHADES[i])} style={{ flex: r.n }} />)}</div>
);
const REASON_PLURAL = { bug: 'bugs', change: 'change requests', missed: 'missed requirements', other: 'other', none: 'with no reason' };
const scopeText = x => x.added.length ? `+${x.added.length} · ${x.reasons.map(r => `${r.n} ${r.id === 'none' ? 'with no reason' : r.n === 1 ? r.short : REASON_PLURAL[r.id]}`).join(', ')}` : 'Nothing added';
const endText = b => !b.end ? 'No end date' : `${b.end < toISO(new Date()) ? 'Ended' : 'Ends'} ${shortDate(b.end)}`;

/* Buckets in progress on Home, for the Product Owner and Project Manager: just done and health. */
function HomeBuckets({ buckets, tasks, noun, onOpenBucket, onOverview }) {
  const list = bucketsInProgress(buckets, tasks);
  return (
    <section className="grid gap-2.5" aria-label={`${plural(noun)} in progress`}>
      <div className="flex items-baseline gap-2">
        <h2 className="text-[13px] font-medium text-muted-foreground">{plural(noun)} in progress</h2>
        <span className="tnum text-[13px] text-muted-foreground/70">{list.length}</span>
        <button type="button" onClick={onOverview} className="ml-auto rounded-sm text-[13px] text-muted-foreground underline decoration-border underline-offset-4 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">Open overview</button>
      </div>
      {list.length ? (
        <div>
          {list.map(x => (
            <button key={x.b.id} type="button" onClick={() => onOpenBucket(x.b.name)}
              className="grid w-full grid-cols-[minmax(0,1.4fr)_minmax(0,1.2fr)_96px] items-center gap-7 border-b py-3.5 text-left last:border-b-0 hover:bg-muted/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
              <span className="min-w-0 truncate text-sm">{x.b.name}</span>
              <span className="grid gap-1.5"><DoneBar pct={x.pct} used={x.used} /><span className="tnum text-xs text-muted-foreground">{x.pct}% done</span></span>
              <HealthLabel h={x.health} />
            </button>
          ))}
        </div>
      ) : <p className="py-3 text-sm text-muted-foreground">No {plural(noun).toLowerCase()} in progress right now.</p>}
    </section>
  );
}

/* The overview behind "Open overview": a second sidebar (everything, buckets, people, teams) and two quiet tables. */
export function OverviewView({ buckets, tasks, members, teams, roles, noun, onOpenBucket }) {
  const [place, setPlace] = useState('all');
  const [shut, setShutState] = useState({});
  const setShut = id => setShutState(s => ({ ...s, [id]: !s[id] }));
  const open = tasks.filter(t => !t.inbox && t.status !== 'done');
  const memberOf = t => memberFor(t.assignee, members);
  const kind = place.split(':')[0], val = place.slice(kind.length + 1);
  const keep = kind === 'p' ? t => { const m = memberOf(t); return !!m && m.id === val; }
    : kind === 't' ? t => (t.teams || []).includes(val)
    : kind === 'b' ? t => norm(t.bucket) === val : () => true;
  const all = bucketsInProgress(buckets, tasks);
  const list = bucketsInProgress(buckets, tasks, keep).filter(x => kind !== 'b' || norm(x.b.name) === val);
  const scoped = open.filter(keep);
  const teamRows = (kind === 't' ? teams.filter(x => x.id === val) : teams).map(tm => {
    const ts = scoped.filter(t => (t.teams || []).includes(tm.id));
    const people = members.filter(m => (m.teams || []).includes(tm.id)).length;
    const todo = ts.filter(t => t.status === 'todo').length, blocked = ts.filter(t => t.status === 'blocked').length;
    return { tm, open: ts.length, todo, doing: ts.length - todo - blocked, blocked, people };
  }).filter(r => r.open || (kind !== 'p' && r.people));
  const maxOpen = Math.max(1, ...teamRows.map(r => r.open));
  const mem = kind === 'p' && members.find(m => m.id === val), tm = kind === 't' && teams.find(x => x.id === val);
  const bk = kind === 'b' && all.find(x => norm(x.b.name) === val);
  const title = mem ? mem.name : tm ? tm.name : bk ? bk.b.name : 'Overview';
  const sub = mem ? [roleName(mem.role, roles), teamNames(mem.teams, teams).join(', ')].filter(Boolean).join(' · ')
    : tm ? `${members.filter(m => (m.teams || []).includes(tm.id)).length} people` : bk ? `${BS[bucketStatus(bk.b)].label} · ${endText(bk.b)}` : new Date().toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' });
  const item = (id, label, icon, count) => (
    <button key={id} type="button" onClick={() => setPlace(id)} aria-current={place === id ? 'page' : undefined}
      className={cn('flex h-8 w-full items-center gap-2.5 rounded-md px-2 text-left text-[13px]', place === id ? 'text-foreground ui-fill' : 'text-muted-foreground hover:bg-muted/50 hover:text-foreground')}>
      {icon}<span className="min-w-0 flex-1 truncate">{label}</span><span className="tnum font-mono text-[11px]">{count}</span>
    </button>
  );
  const fold = (id, label, n) => (
    <button type="button" onClick={() => setShut(id)} aria-expanded={!shut[id]} className="mt-3 flex h-7 w-full items-center gap-1.5 px-2 text-xs font-medium text-muted-foreground hover:text-foreground">
      <I.down className={cn('size-3 transition-transform', dimIcon, shut[id] && '-rotate-90')} />{label}<span className="ml-auto tnum font-mono text-[11px]">{n}</span>
    </button>
  );
  const people = members.slice().sort((a, b) => (a.name || '').localeCompare(b.name || ''));
  const cols = 'grid-cols-[minmax(0,1.5fr)_minmax(0,1.3fr)_minmax(0,1.6fr)_100px_96px]';
  const tcols = 'grid-cols-[100px_minmax(0,1fr)_64px_84px_64px_120px]';
  const th = (c, xs) => <div className={cn('grid gap-6 border-b pb-2.5 text-xs text-muted-foreground/80', c)}>{xs.map(x => <span key={x}>{x}</span>)}</div>;
  return (
    <div className="flex items-start gap-7 pt-2">
      <nav aria-label="Overview filters" className="sticky top-0 hidden w-44 shrink-0 flex-col md:flex lg:w-52">
        {item('all', 'Everything', <I.home className={cn('size-4', dimIcon)} />, open.length)}
        {fold('b', plural(noun), all.length)}
        {!shut.b && all.map(x => item('b:' + norm(x.b.name), x.b.name, <span className={cn('mx-[5px] size-1.5 shrink-0 rounded-full', HEALTH[x.health].dot)} />, x.total - x.done))}
        {!shut.b && !all.length && <div className="px-2 py-1 text-xs text-muted-foreground/70">Nothing in progress.</div>}
        {members.length > 0 && fold('p', 'People', people.length)}
        {members.length > 0 && !shut.p && people.map(m => item('p:' + m.id, m.name, <Avatar name={m.name} picture={m.photo} className="size-[18px] [&>span]:text-[8px]" />, open.filter(t => { const x = memberOf(t); return x && x.id === m.id; }).length))}
        {members.length > 0 && fold('t', 'Teams', teams.length)}
        {members.length > 0 && !shut.t && teams.map(x => item('t:' + x.id, x.name, <span className={cn('w-4 text-center text-sm leading-none', dimIcon)}>#</span>, open.filter(t => (t.teams || []).includes(x.id)).length))}
      </nav>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <h1 className="text-[26px] font-semibold tracking-tight">{title}</h1>
          <span className="text-[15px] text-muted-foreground">{sub}</span>
          {place !== 'all' && <button type="button" onClick={() => setPlace('all')} className="text-[13px] text-muted-foreground underline decoration-border underline-offset-4 hover:text-foreground">Show everything</button>}
        </div>
        <section className="mt-8 grid gap-3">
          <div className="flex items-baseline gap-2"><h2 className="text-[13px] font-medium text-muted-foreground">{plural(noun)} in progress</h2><span className="tnum text-[13px] text-muted-foreground/70">{list.length}</span>
            <span className="ml-auto text-xs text-muted-foreground/70">{kind === 'p' ? `Only ${mem ? mem.name.split(' ')[0] : 'their'}’s tasks · ` : kind === 't' ? `Only ${tm ? tm.name : 'this team'}’s tasks · ` : ''}Line: done · Tick: time used</span></div>
          {list.length ? (
            <div>
              {th(cols, [noun, 'Progress', 'Why scope grew', 'End', 'Health'])}
              {list.map(x => (
                <div key={x.b.id} className={cn('grid items-center gap-6 border-b py-3.5', cols)}>
                  <div className="grid min-w-0 gap-0.5"><button type="button" onClick={() => onOpenBucket(x.b.name)} className="min-w-0 truncate text-left text-sm hover:underline">{x.b.name}</button><span className="truncate text-xs text-muted-foreground">{BS[bucketStatus(x.b)].label}</span></div>
                  <div className="grid gap-2"><DoneBar pct={x.pct} used={x.used} /><span className="tnum truncate text-xs text-muted-foreground">{x.done} of {x.total} done{x.used != null ? ` · ${x.used}% of time used` : ''}</span></div>
                  <div className="grid gap-2"><ScopeBar reasons={x.reasons} /><span className="truncate text-xs text-muted-foreground">{scopeText(x)}</span></div>
                  <span className="tnum truncate text-[13px] text-muted-foreground">{endText(x.b)}</span>
                  <HealthLabel h={x.health} />
                </div>
              ))}
            </div>
          ) : <p className="border-t py-4 text-sm text-muted-foreground">Nothing in progress here.</p>}
        </section>
        {members.length > 0 && (
          <section className="mt-10 grid gap-3">
            <div className="flex items-baseline gap-2"><h2 className="text-[13px] font-medium text-muted-foreground">Teams</h2><span className="tnum text-[13px] text-muted-foreground/70">{teamRows.length}</span>
              <span className="ml-auto flex gap-3 text-xs text-muted-foreground/70">{[['To do', 'bg-foreground/25'], ['In progress', 'bg-foreground/55'], ['Blocked', 'bg-red-500']].map(([l, c]) => <span key={l} className="inline-flex items-center gap-1.5"><span className={cn('size-2 rounded-[2px]', c)} />{l}</span>)}</span></div>
            <div>
              {th(tcols, ['Team', 'Open tasks', 'To do', 'In progress', 'Blocked', 'Per person'])}
              {teamRows.map(r => {
                const per = r.people ? r.open / r.people : null;
                return (
                  <button key={r.tm.id} type="button" onClick={() => setPlace('t:' + r.tm.id)} className={cn('grid w-full items-center gap-6 border-b py-3 text-left text-[13px] hover:bg-muted/30', tcols)}>
                    <span className="truncate">{r.tm.name}</span>
                    <span className="flex h-1 gap-0.5">{[[r.todo, 'bg-foreground/25'], [r.doing, 'bg-foreground/55'], [r.blocked, 'bg-red-500']].filter(([v]) => v).map(([v, c], i) => <span key={i} className={cn('rounded-[1px]', c)} style={{ width: `${v / maxOpen * 100}%` }} />)}</span>
                    <span className="tnum text-muted-foreground">{r.todo}</span>
                    <span className="tnum text-muted-foreground">{r.doing}</span>
                    <span className={cn('tnum', r.blocked ? 'text-red-600 dark:text-red-400' : 'text-muted-foreground/60')}>{r.blocked}</span>
                    <span className="flex items-baseline gap-2"><span className={cn('tnum', per != null && per >= 5 ? 'text-foreground' : 'text-muted-foreground')}>{per != null ? per.toFixed(1) : '–'}</span><span className="text-xs text-muted-foreground/60">{r.people} {r.people === 1 ? 'person' : 'people'}</span></span>
                  </button>
                );
              })}
            </div>
          </section>
        )}
      </div>
    </div>
  );
}

export function HomeView({ tasks, archived, buckets, docs, onOpenTask, onToggle, onCapture, onGo, onOpenBucket, onOpenDoc, greeting = 'What next?', manager = false, noun = 'Bucket', onOverview = () => {} }) {
  const [q, setQ] = useState('');
  const [hi, setHi] = useState(0);
  const inRef = useRef(null);
  useEffect(() => {
    const k = e => {
      if (e.ctrlKey || e.metaKey || e.altKey || !['q', 'Q'].includes(e.key)) return;
      const el = document.activeElement;
      if (el && (/^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) || el.isContentEditable) || document.querySelector('[role=dialog],[role=alertdialog]')) return;
      e.preventDefault(); inRef.current && inRef.current.focus();
    };
    document.addEventListener('keydown', k);
    return () => document.removeEventListener('keydown', k);
  }, []);
  const open = tasks.filter(t => !t.inbox && t.status !== 'done');
  const overdue = open.filter(t => t.deadline && dayDiff(t.deadline) < 0).sort((a, b) => a.deadline.localeCompare(b.deadline));
  const dueToday = open.filter(t => t.deadline && dayDiff(t.deadline) === 0).length;
  const inbox = tasks.filter(t => t.inbox).sort((a, b) => b.createdAt - a.createdAt);
  const runs = tasks.filter(t => t.timerStartedAt).sort((a, b) => a.timerStartedAt - b.timerStartedAt), running = runs[0];
  const d0 = new Date(); d0.setHours(0, 0, 0, 0);
  const todayMs = [...tasks, ...archived].reduce((x, t) => x + trackedIn(t, d0.getTime(), d0.getTime() + 864e5), 0);

  const term = q.trim().toLowerCase();
  const hit = s => (s || '').toLowerCase().includes(term);
  const items = [];
  if (term) {
    tasks.filter(t => hit(t.title)).sort((a, b) => (a.status === 'done') - (b.status === 'done')).slice(0, 5).forEach(t => {
      const d = t.deadline ? due(t) : null;
      items.push({ group: 'Tasks', kind: 'task', t, label: t.title || 'Untitled', key: 'Shift ↵',
        hint: t.inbox ? 'In Inbox' : t.status === 'done' ? 'Complete' : [t.bucket, d && d.text].filter(Boolean).join(' · '),
        tone: t.timerStartedAt ? 'run' : d && d.tone === 'late' ? 'late' : '' });
    });
    buckets.filter(b => hit(b.name)).slice(0, 2).forEach(b => {
      const ts = tasks.filter(t => norm(t.bucket) === norm(b.name)), pc = ts.length ? Math.round(ts.filter(t => t.status === 'done').length / ts.length * 100) : 0;
      items.push({ group: 'Buckets and documents', kind: 'bucket', b, label: b.name, key: '↵', hint: `Bucket · ${pc}%` });
    });
    docs.filter(d => hit(d.name)).slice(0, 2).forEach(d => items.push({ group: 'Buckets and documents', kind: 'doc', d, label: d.name, key: '↵', hint: d.addedAt ? `Document · ${fmtDay(d.addedAt)}` : 'Document' }));
    items.push({ group: 'Create', kind: 'capture', label: `Capture “${q.trim()}” to Inbox`, key: 'Tab', hint: '', tone: 'blue' });
  }
  const sel = Math.min(hi, Math.max(0, items.length - 1));
  const capture = () => { const v = q.trim(); if (!v) return; onCapture(v); setQ(''); setHi(0); };
  const run = (it, shift) => {
    if (!it) return;
    if (it.kind === 'task') { if (shift) onToggle(it.t.id); else onOpenTask(it.t.id); return; }
    if (it.kind === 'bucket') return onOpenBucket(it.b.name);
    if (it.kind === 'doc') return onOpenDoc(it.d.id);
    if (it.kind === 'capture') capture();
  };
  const onKey = e => {
    if (e.key === 'Escape') { e.stopPropagation(); if (q) { setQ(''); setHi(0); } else e.currentTarget.blur(); return; }
    if (!items.length) { if (e.key === 'Enter') e.preventDefault(); return; }
    if (e.key === 'ArrowDown') { e.preventDefault(); setHi((sel + 1) % items.length); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setHi((sel - 1 + items.length) % items.length); }
    else if (e.key === 'Enter') { e.preventDefault(); run(items[sel], e.shiftKey); }
    else if (e.key === 'Tab' && !e.shiftKey) { e.preventDefault(); capture(); }
  };
  const iconFor = it => it.kind === 'task' ? (it.t.timerStartedAt ? <I.pause /> : <I.play className="translate-x-px" />)
    : it.kind === 'bucket' ? <I.layers /> : it.kind === 'doc' ? <I.file /> : <I.plus />;
  const toneCls = { run: 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400', late: 'bg-amber-500/15 text-amber-600 dark:text-amber-400', blue: 'bg-blue-500/15 text-blue-600 dark:text-blue-400' };
  const tile = (onClick, label, labelCls, title, sub) => (
    <button type="button" onClick={onClick} className="flex min-w-0 flex-col gap-1 rounded-xl border px-4 py-3.5 text-left transition-colors ui-card ui-hover">
      <span className={cn('text-xs font-medium', labelCls)}>{label}</span>
      <span className="truncate text-[15px] font-medium">{title}</span>
      <span className="truncate text-xs text-muted-foreground">{sub}</span>
    </button>
  );
  let lastGroup = '';
  return (
    <div className="mx-auto grid w-full max-w-[760px] gap-6 pt-10 sm:pt-24">
      {/* 0.22.3: the date alone, and a greeting for the person's role and the time of day (the counts live in the tiles). */}
      <div className="grid gap-2 text-center">
        <p className="text-sm text-muted-foreground">{new Date().toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })}</p>
        <h1 className="text-balance text-3xl font-semibold tracking-tight">{greeting}</h1>
      </div>

      <div className="overflow-hidden rounded-2xl border transition-shadow focus-within:ring-2 focus-within:ring-blue-500/40 ui-card">
        <label className="flex items-center gap-3 px-4">
          <I.search className="size-[18px] shrink-0 text-muted-foreground" />
          <input ref={inRef} id="home-cmd-in" value={q} onChange={e => { setQ(e.target.value); setHi(0); }} onKeyDown={onKey} autoComplete="off" spellCheck={false}
            role="combobox" aria-expanded={items.length > 0} aria-controls="home-cmd" aria-activedescendant={items.length ? `home-cmd-${sel}` : undefined}
            placeholder="Find a task, start a timer, or type anything to capture it" aria-label="Search, start a timer or capture"
            className="h-14 min-w-0 flex-1 bg-transparent text-lg text-foreground placeholder:text-muted-foreground focus-visible:outline-none" />
          <Kbd>/</Kbd>
        </label>
        {items.length > 0 && (
          <>
            <div id="home-cmd" role="listbox" aria-label="Results" className="grid max-h-[22rem] gap-0.5 overflow-auto border-t px-2 pb-2 pt-1">
              {items.map((it, i) => {
                const head = it.group !== lastGroup ? (lastGroup = it.group) : null;
                return (
                  <React.Fragment key={i}>
                    {head && <div className="px-3 pb-1 pt-2.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">{head}</div>}
                    <button type="button" id={`home-cmd-${i}`} role="option" aria-selected={i === sel} onMouseMove={() => i !== sel && setHi(i)}
                      onMouseDown={e => e.preventDefault()} onClick={e => run(it, e.shiftKey)}
                      className={cn('flex min-h-[2.75rem] w-full items-center gap-3 rounded-lg px-3 text-left text-sm', i === sel && 'bg-accent')}>
                      <span className={cn('flex size-[26px] shrink-0 items-center justify-center rounded-md bg-muted text-muted-foreground [&_svg]:size-3.5', toneCls[it.tone])}>{iconFor(it)}</span>
                      <span className="min-w-0 flex-1 truncate">{it.label}</span>
                      {it.hint && <span className="hidden max-w-[45%] truncate text-xs text-muted-foreground sm:block">{it.hint}</span>}
                      <Kbd>{it.key}</Kbd>
                    </button>
                  </React.Fragment>
                );
              })}
            </div>
            <div className="flex flex-wrap gap-4 border-t px-4 py-2.5 text-xs text-muted-foreground">
              <span className="inline-flex items-center gap-1.5"><Kbd>↑↓</Kbd>move</span>
              <span className="inline-flex items-center gap-1.5"><Kbd>↵</Kbd>open</span>
              <span className="inline-flex items-center gap-1.5"><Kbd>Shift ↵</Kbd>start timer</span>
              <span className="inline-flex items-center gap-1.5"><Kbd>Tab</Kbd>capture to Inbox</span>
              <span className="inline-flex items-center gap-1.5"><Kbd>Esc</Kbd>clear</span>
            </div>
          </>
        )}
      </div>

      {manager ? <div className="mt-10"><HomeBuckets buckets={buckets} tasks={tasks} noun={noun} onOpenBucket={onOpenBucket} onOverview={onOverview} /></div> : (
      <div className="grid gap-3 sm:grid-cols-3">
        {overdue.length
          ? tile(() => onOpenTask(overdue[0].id), `Overdue${overdue.length > 1 ? ` · ${overdue.length}` : ''}`, 'text-amber-600 dark:text-amber-400', overdue[0].title || 'Untitled', [overdue[0].bucket || overdue[0].project, due(overdue[0]).text].filter(Boolean).join(' · '))
          : tile(() => onGo('tasks', 'open'), 'Overdue', 'text-emerald-600 dark:text-emerald-400', 'Nothing overdue', `${dueToday} due today`)}
        {tile(() => onGo('tasks', 'inbox'), 'Inbox', 'text-blue-600 dark:text-blue-400', inbox.length ? `${inbox.length} capture${inbox.length > 1 ? 's' : ''} to sort` : 'All sorted',
          inbox.length ? `Latest ${fmtDay(inbox[0].createdAt)}, ${new Date(inbox[0].createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}` : 'Quick captures land here')}
        {tile(() => onGo('time'), 'Today', 'text-emerald-600 dark:text-emerald-400', `${fmtShort(todayMs)} tracked`, running ? (runs.length > 1 ? `Now: ${runs.length} timers · ${runs.map(t => t.title || 'Untitled').join(', ')}` : `Now: ${running.title || 'Untitled'}`) : 'No timer running')}
      </div>
      )}
    </div>
  );
}
