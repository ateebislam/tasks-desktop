/* What's new. To announce a release, add entries at the TOP of WHATS_NEW with the new version in v.
   A normal slide has a title, an image from public/whats-new and one or two points.
   A fixes-only release gets one short slide with brief: true and an icon instead of an image. */
import { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { cn } from '../lib/base.js';
import { I } from '../components/icons.jsx';
import { Button, useLockScroll } from '../components/ui.jsx';

/* ---------- What's new (0.19.5) ----------
   After an update, a short tour of what changed since the version you used last opens once.
   It can be opened again from the ⋯ menu or the command palette. Pictures are in public/whats-new.
   0.20.3: a release of fixes gets one short slide marked brief (no picture, just an icon and a line or two).
   Slides move on by themselves after 6 seconds while the bar at the top fills; holding the mouse down pauses. */
const WHATS_NEW = [
  { v: '0.22.4', title: 'Spring cleaning', brief: true, icon: 'sparkles',
    points: ['Nothing new to learn today. We tidied up behind the scenes so the next features can land faster.', 'Carry on!'] },
  { v: '0.22.3', title: 'A Home that knows your role', img: 'role-home.webp',
    points: ['Home now greets you by your role, and managers see how every bucket is doing at a glance.'] },
  { v: '0.22.2', title: 'Highlight it, comment on it', img: 'docs-highlight.webp',
    points: ['Highlight any text in a document to comment on it or turn it into a task. Your document list now stays on the left while you read, and Link a task opens as a small list right where you click.'] },
  { v: '0.22.0', title: 'A calmer home for your documents', img: 'docs-calm.webp',
    points: ['Your files now live in one simple list with their real names. Click a status dot to change it, leave comments that turn into tasks, and drop in a newer version to see what changed.'] },
  { v: '0.21.0', title: 'Everyone on the same version', img: 'update-lock.webp',
    points: ['When your team moves to a new version, an older Taskit locks until it’s updated. One button downloads the update and restarts the app.', 'The same screen shows if you’re signed out, removed from the team, or sync keeps failing, with only the button that fixes it. Being offline never locks Taskit.'] },
  { v: '0.20.3', title: 'Tune-up day', brief: true, icon: 'sparkles',
    points: ['No shiny new buttons this time. We popped the hood instead: your tasks are safer, long lists feel snappier, and sync is a lot less dramatic.', 'Nothing to set up. Carry on!'] },
  { v: '0.20.2', title: 'Documents, as a library', img: 'docs-library.webp',
    points: ['Documents opens as a table grouped by status: Approved, In review, Draft and Outdated. Click a group to fold it.', 'Each row has a clean title, its status, the tasks it’s linked to, size and date. Point at a title to see the real file name, and at a row for Open, Save and Delete.'] },
  { v: '0.20.2', title: 'Read with more room', img: 'docs-reader.webp',
    points: ['Click a document to read it. The list stays on the left, grouped the same way, and one slim bar holds find, open, save and link.', 'Library or Esc takes you back. The panel button next to search folds the list into a narrow rail.'] },
  { v: '0.20.2', title: 'Details when you want them', img: 'docs-details.webp',
    points: ['The panel button at the right of the viewer bar opens linked tasks, the file name, size, versions and Delete.', 'It stays hidden until you open it, and the app remembers your choice on this PC.'] },
  { v: '0.20.2', title: 'A cleaner, borderless look', img: 'borderless.webp',
    points: ['Outlines are gone across the app. Cards, buttons, fields and chips are told apart by soft fills, and menus and dialogs float on a shadow.', 'The task table keeps only faint row lines and one solid line between columns. Text is now set in Inter, with numbers in Geist Mono.'] },
  { v: '0.20.2', title: 'A softer dark mode', img: 'softer-dark.webp',
    points: ['Dark mode is a soft charcoal (#1A1A1A) instead of near-black, so cards, chips and menus stand out more clearly.', 'White documents glare less, and everything else in dark mode moved up by the same step.'] },
  { v: '0.20.1', title: 'Taskit is a team app now', img: 'members.webp',
    points: ['Everyone shares one team workspace: the same tasks, buckets, documents and automations, synced live. Your watch folders, theme, sidebar and notification choices stay yours.', 'Settings › Members shows who’s on the team, their role, teams and access (Owner, Admin or Member).'] },
  { v: '0.20.1', title: 'Invite people', img: 'invite-people.webp',
    points: ['Invite people opens a small window: add their emails, pick a role and teams, and choose Member or Admin. Only invited emails can sign in.', 'We don’t send any email, so give them a quick heads-up. The ⋯ next to an invite copies a ready-made message.'] },
  { v: '0.20.1', title: 'Tasks for me, or everyone’s', img: 'team-scope.webp',
    points: ['Click the title on Tasks to switch between Tasks for me (your teams plus anything that’s yours), Everyone, or just one team.', 'Ctrl + 1 and Ctrl + 2 switch between For me and Everyone. Tag a task with teams in its panel so the right people see it.'] },
  { v: '0.20.1', title: 'Roles and teams, your way', img: 'roles-teams.webp',
    points: ['Settings › Roles & teams lists your teams and job titles. The Owner and Admins can add, rename or delete them, and a rename updates everyone at once.', 'Deleting one that’s in use asks where its people and tasks should go.'] },
  { v: '0.20.1', title: 'A friendly first run', img: 'welcome.webp',
    points: ['New teammates sign in with Google, check their name, photo and time zone, and they’re in.', 'People who weren’t invited get a kind note and a message they can copy for their admin.'] },
  { v: '0.20.1', title: 'A quick tour for each team', img: 'team-tour.webp',
    points: ['Right after the first run, a three-step tour shows what matters for their team: designers, developers, QA, marketing or leads.', 'Skip it anytime, and replay it from ⋯ › Team tour.'] },
  { v: '0.19.15', title: 'What added tasks cost', img: 'scope-impact.webp',
    points: ['A bucket’s Scope section turns the time spent on added tasks into working days, at 8 hours a day, Monday to Friday.', 'If the end hasn’t moved enough to cover it, Move end suggests a new date. Nothing moves until you press it, and the move is logged against the original end. The weekly report shows the working days too.'] },
  { v: '0.19.14', title: 'A new top of the window', img: 'title-bar.webp',
    points: ['The Windows title bar is gone. A slim top row shows where you are and the cloud status, with the app’s own minimize, maximize and close buttons. Close turns red when you point at it.', 'Each page has a big title, with search, the theme button, ⋯ and Create task on the right. Drag the top row to move the window, and double-click it to maximize.'] },
  { v: '0.19.14', title: 'Running timers, up top', img: 'timers-topbar.webp',
    points: ['Running timers sit in a green pill next to search, so the time is never cut off. With one timer it shows the task’s name.', 'Click the pill to pause one timer or all of them.'] },
  { v: '0.19.14', title: 'A new Filter menu', img: 'filters.webp',
    points: ['Filter opens a search box with Bucket, Platform and Deadline below it. Each opens a list with checkboxes and counts, and typing searches all three.', 'Filters of the same kind share one chip, like “Checkout v2 +1”. Deadline has a new choice, No deadline.'] },
  { v: '0.19.14', title: 'Sort works like Filter', img: 'sort-chips.webp',
    points: ['Sort sits next to Filter. Once you change the sort, the button turns blue with a count, and each rule shows as a chip under the toolbar.', 'Click a chip to change its field or direction, or Reset to go back to Deadline.'] },
  { v: '0.19.14', title: 'Move your columns', img: 'move-columns.webp',
    points: ['Drag any heading in the task table left or right. A line shows where it will land, and Esc cancels.', 'Each heading’s menu also has Move left and Move right. The order stays on this PC.'] },
  { v: '0.19.14', title: 'More ways to start an automation', img: 'automation-triggers.webp',
    points: ['Automations can now start when a timer starts, when a task has stayed in a status for some days, or when a timer has run too long. They can pause a timer or set the priority.', 'Add “Only if…” to a rule so it runs only for tasks that match, like only when the status is To do.'] },
  { v: '0.19.14', title: 'See the full text', img: 'full-text.webp',
    points: ['Any text cut off with “…” shows in full when you point at it, after a short pause.', 'It works everywhere: task titles, buckets, platforms, chips, menus and documents.'] },
  { v: '0.19.14', title: 'Smaller platform chips', img: 'platform-chip.webp',
    points: ['In the task table, a platform is now just its icon, which leaves more room for the title.', 'Point at the icon and it opens to show the name.'] },
  { v: '0.19.14', title: 'Smoother everywhere', img: 'motion.webp',
    points: ['Menus, windows and the task panel now ease in and out instead of vanishing, always within a fifth of a second.', 'Typing, dragging and scrolling stay instant. If Windows is set to reduce motion, nothing animates.'] },
  { v: '0.19.13', title: 'Your profile', img: 'profile.webp',
    points: ['Settings has a new Profile page with your photo, display name, role, phone and status. Your time zone comes from this PC’s clock.', 'Your profile syncs to your other PCs. Members, next to it, lists everyone in your workspaces, which for now is just you.'] },
  { v: '0.19.13', title: 'Set your status', img: 'avatar-menu.webp',
    points: ['Click your photo at the bottom of the sidebar for a new menu: your status, Profile, Settings, switching workspace and Sign out.', 'Pick Available, Busy, Do not disturb or Away, add a short note, and choose when it clears. Do not disturb mutes alerts.'] },
  { v: '0.19.13', title: 'A card when you point at a person', img: 'hover-card.webp',
    points: ['Point at your photo next to a task to see a small card with your name, role, status, local time and email.'] },
  { v: '0.19.13', title: 'A new Settings', img: 'settings-pages.webp',
    points: ['Settings has pages down the left: General, Appearance, Notifications, Shortcuts, Workspace, Watch folders, Cloud & backups and About.', 'Each setting is one short line, with the longer explanation behind the ⓘ. Notifications moved here from Automations, and work just as before.'] },
  { v: '0.19.13', title: 'A cleaner Edit statuses window', img: 'statuses-window.webp',
    points: ['Each group has a + by its name, and counts are plain numbers.', 'The arrows, lock and delete only show on the row you point at. How each group behaves sits behind the ⓘ.'] },
  { v: '0.19.13', title: 'Rename platforms in the list', img: 'platforms-rename.webp',
    points: ['In Manage platforms, click a name to rename it right there. Enter or clicking away saves, and Esc undoes.', 'Each row shows how many tasks use it, and the bin appears when you point at the row.'] },
  { v: '0.19.13', title: 'An icon for each platform', img: 'platform-icons.webp',
    points: ['Click a platform’s icon to pick a new one from the grid, or search for one, like “mobile” or “payment”.', 'The icon shows wherever the platform does. Platforms you haven’t changed keep the folder.'] },
  { v: '0.19.13', title: 'Delete turns red', img: 'delete-red.webp',
    points: ['Every delete, remove and trash button in the app turns red when you point at it, so you always know before you click.'] },
  { v: '0.19.13', title: 'Time summary as tiles', img: 'time-summary-tiles.webp',
    points: ['The time summary on Tasks is a row of tiles: time tracked today and this week, then your top platforms with their share of the week.', 'Hide it with the ×, or turn it back on from the ⋯ menu.'] },
  { v: '0.19.13', title: 'Light and dark, in a circle', img: 'theme-circle.webp',
    points: ['Switching between light and dark now spreads as a circle from the button you clicked.', 'It works from the moon button, from Settings › Appearance, and with Shift + D.'] },
  { v: '0.19.12', title: 'Status and priority at a glance', img: 'status-priority.webp',
    points: ['Status and priority are now colored chips in every view: a dot for the status, and bars for the priority, with High in red.', 'They look the same in the table, the list and the board.'] },
  { v: '0.19.12', title: 'A sidebar that gets out of the way', img: 'sidebar-hover.webp',
    points: ['The sidebar is a slim row of icons. Point at it and it opens with the page names, then closes when you move away.', 'Click the panel button at the top to keep it open. That choice stays on this PC.'] },
  { v: '0.19.12', title: 'No more tabs', img: 'task-panel.webp',
    points: ['The tab bar is gone, so pages get more room. A task opens in the side panel, and Ctrl+click or middle-click does the same.', 'If you had tasks set to open in a new tab, they now open in the panel.'] },
  { v: '0.19.12', title: 'Sync status by the page title', img: 'sync-note.webp',
    points: ['A quiet note beside the page title says when your work was last saved to the cloud, or if you are offline.', 'Point at it to sync again now, and click it to open cloud sync.'] },
  { v: '0.19.12', title: 'A tidier ⋯ menu', img: 'more-menu.webp',
    points: ['The ⋯ menu is grouped: Automations, Statuses and Platforms first, then Time summary, Archive and Trash, then Settings and help.', 'Automations shows how many are on, and Time summary is a switch.'] },
  { v: '0.19.12', title: 'Automations, grouped by event', img: 'automations.webp',
    points: ['Automations read like a sentence and are grouped by what sets them off. One event can do several things.', 'Click any word in a box to change it, switch single steps on or off, or start from an idea at the bottom.'] },
  { v: '0.19.12', title: 'Notifications come grouped', img: 'notif-grouped.webp',
    points: ['When several tasks need you at once, you get one notification instead of a pile: “12 tasks are overdue”, with the first few named.', 'Each kind of event, such as overdue, due tomorrow or marked done, gets its own.'] },
  { v: '0.19.12', title: 'Smoother messages', img: 'toasts.webp',
    points: ['Messages at the bottom right slide in and stack neatly when several arrive. They look just like before.', 'Undo is still on the message, and the update card keeps its own spot at the bottom left.'] },
  { v: '0.19.12', title: 'Slim scroll bars', img: 'scrollbars.webp',
    points: ['Scroll bars are a thin, faint line that follows the theme. They widen a little while you scroll, and more when you point at them.', 'Long windows fade softly at the edge when there is more to see.'] },
  { v: '0.19.12', title: 'Fixes', img: 'assign-new.webp',
    points: ['Automations can assign to anyone again: type a new name and pick Assign to it.', 'The time summary shows once on Tasks, a scroll bar no longer stays bright after the pointer leaves the window, and a PC that comes back online no longer keeps an old copy of a task or setting.'] },
  { v: '0.19.11', title: 'Quick capture, plain and simple', img: 'capture-solid.webp',
    points: ['Quick capture is a plain solid panel again: no glass, no blur, readable over anything.', 'Bucket and Platform buttons, the Inbox or Open hint and Enter to save all work the same. The Frostiness and Translucency sliders are gone from Settings.'] },
  { v: '0.19.10', title: 'Frostiness you can see', img: 'capture-frost.webp',
    points: ['The Frostiness slider now clearly changes quick capture: at 0 the glass is clear, and higher adds a milky haze and grain.', 'From 50% Windows switches to its heavier, grainier blur behind the glass.'] },
  { v: '0.19.9', title: 'Glass you can read on any background', img: 'capture-glass-readable.webp',
    points: ['Quick capture stays readable over a window of the opposite brightness: the glass is a little denser and the grey text is brighter.', 'The rounded corners line up cleanly, with no lighter sliver. Press Reset under Quick capture glass in Settings to get the new default.'] },
  { v: '0.19.8', title: 'Quick capture glass, fixed', img: 'capture-glass-fix.webp',
    points: ['The rounded glass bar no longer sits on a dark square, with no white outline and no stray title bar.', 'The blur behind the glass now works on Windows 10 too. Frostiness at 0 turns it off.'] },
  { v: '0.19.7', title: 'Quick capture is made of glass', img: 'capture-glass.webp',
    points: ['The quick capture window is frosted glass now, so you can see the app behind it, blurred, on Windows 11.', 'Bigger text, and Bucket and Platform buttons you can click instead of typing @ or #. It tells you if the task lands in the Inbox or in Open.'] },
  { v: '0.19.7', title: 'Make the glass your own', img: 'capture-glass-settings.webp',
    points: ['Settings has Frostiness and Translucency sliders for quick capture, with a live preview.', 'Frostiness goes from clear glass to frosted. Translucency goes from solid to see-through.'] },
  { v: '0.19.4', title: 'Cloud sync keeps every change', img: null, icon: 'cloud',
    points: ['Buckets, automations, statuses, platforms and settings now sync one item at a time, like tasks.', 'Two PCs changing different buckets or settings at the same moment both keep their change.', 'Nothing to set up. Update all your PCs so every change is kept.'] },
  { v: '0.19.3', title: 'See why buckets keep growing', img: 'scope-panel.webp',
    points: ['Tasks added after a bucket starts are marked “added later”, with a count and the time spent on them.', 'Open a bucket to see what was planned, what was added, and how many days its end moved.'] },
  { v: '0.19.3', title: 'Say why a task was added', img: 'scope-reason.webp',
    points: ['Pick a reason in the task: bug, change request or missed requirement.', 'Or “Part of the plan” if it shouldn’t count. A heads-up appears when you add to a bucket that already started.'] },
  { v: '0.19.3', title: 'Drift on the timeline', img: 'scope-timeline.webp',
    points: ['The days past a bucket’s original end are striped amber, with a dashed line where it was meant to end.', 'A warning sign shows on buckets where added tasks pushed the end out.'] },
  { v: '0.19.3', title: 'Evidence for your product owner', img: 'scope-report.webp',
    points: ['The weekly report has a Scope changes section: what was added to each bucket, why, and how far its end moved.', 'Pattern shows which reason brings the most added work across all your buckets.'] },
  { v: '0.19.2', title: 'Weekly report', img: 'report.webp', icon: 'clipboard',
    points: ['Report on the rail builds this week’s update: done, in progress and next week, grouped by bucket.', 'Edit any line, add notes, then copy it for email or Teams, as text or as Markdown.'] },
  { v: '0.19.1', title: 'Quick capture picks buckets and platforms', img: 'capture.webp',
    points: ['Type @ to pick a bucket and # to pick a platform while you capture a task.', 'With a platform it goes straight to Open instead of the Inbox.'] },
];
const vNum = v => String(v || '0').split('.').map(Number).reduce((n, x) => n * 1000 + (x || 0), 0);
export const whatsNewSince = (seen, cur) => WHATS_NEW.filter(x => vNum(x.v) > vNum(seen) && vNum(x.v) <= vNum(cur));
export function WhatsNewDialog({ open, items, onClose }) {
  const [i, setI] = useState(0);
  const [held, setHeld] = useState(false);
  useLockScroll(open);
  useEffect(() => { if (open) { setI(0); setHeld(false); } }, [open]);
  useEffect(() => {
    if (!open) return;
    const k = e => {
      if (e.key === 'Escape') { e.stopPropagation(); onClose(); }
      if (e.key === 'ArrowRight') setI(x => Math.min(items.length - 1, x + 1));
      if (e.key === 'ArrowLeft') setI(x => Math.max(0, x - 1));
    };
    const up = () => setHeld(false);
    document.addEventListener('keydown', k, true); window.addEventListener('pointerup', up); window.addEventListener('blur', up);
    return () => { document.removeEventListener('keydown', k, true); window.removeEventListener('pointerup', up); window.removeEventListener('blur', up); };
  }, [open, items.length, onClose]);
  if (!open || !items.length) return null;
  const it = items[Math.min(i, items.length - 1)], last = i >= items.length - 1;
  const Ico = it.icon && I[it.icon];
  const title = /[.!?]$/.test(it.title) ? it.title : it.title + '.';
  const small = items.every(x => x.brief); // only short notes: a smaller window
  const buttons = (
    <div className={cn('flex items-center gap-2 pt-6', it.brief ? 'mt-auto w-full' : 'mt-auto')}>
      <span className="tnum mr-auto text-sm text-muted-foreground">{items.length > 1 ? `${i + 1} of ${items.length}` : ''}</span>
      {i > 0 && <Button variant="outline" onClick={() => setI(i - 1)}>Back</Button>}
      {last
        ? <Button autoFocus onClick={onClose}>Got it</Button>
        : <Button autoFocus onClick={() => setI(i + 1)}>Next</Button>}
    </div>);
  // Layout C: the title and text on the left, the screenshot on the right, tilted and running off the edge.
  // A brief slide has no picture: an icon, the title and a line or two, centred.
  return createPortal(
    <>
      <div className="fixed inset-0 z-[70] bg-black/80 anim-fade" onClick={onClose} />
      <div role="dialog" aria-modal="true" aria-labelledby="wn-title" onPointerDown={e => { if (!e.target.closest('button')) setHeld(true); }}
        className={cn('fixed left-1/2 top-1/2 z-[70] overflow-hidden rounded-[14px] border bg-background text-foreground anim-zoom ui-float',
          small ? 'h-[min(430px,calc(100%-2rem))] w-[min(520px,calc(100%-2rem))]' : 'h-[min(600px,calc(100%-2rem))] w-[min(1040px,calc(100%-2rem))]')}
        style={{ transform: 'translate(-50%,-50%)' }}>
        <div className="absolute inset-x-0 top-0 z-[3] flex h-[3px] gap-1" aria-hidden="true">
          {items.map((_, j) => (
            <span key={j} className="relative flex-1 overflow-hidden bg-border">
              {j < i && <span className="absolute inset-0 bg-foreground" />}
              {j === i && <span key={i} className={cn('wn-seek absolute inset-0 bg-foreground', last && 'wn-seek-done')}
                style={{ animationPlayState: held ? 'paused' : 'running' }}
                onAnimationEnd={() => setI(x => Math.min(items.length - 1, x + 1))} />}
            </span>))}
        </div>
        <button type="button" onClick={onClose} aria-label="Close" className="absolute right-4 top-4 z-[2] rounded-sm opacity-70 transition-opacity hover:opacity-100 focus:outline-none focus-visible:ring-1 focus-visible:ring-ring"><I.x /></button>
        {it.brief ? (
          <div className="absolute inset-0 z-[1] flex flex-col items-center px-10 pb-8 pt-12 text-center">
            <div className="text-[13px] text-muted-foreground">What’s new · <span className="text-foreground">{it.v}</span></div>
            <div key={i} className="anim-fade flex flex-1 flex-col items-center justify-center">
              {Ico && <span className="mb-5 flex size-14 items-center justify-center rounded-full bg-muted"><Ico className="size-6" /></span>}
              <h2 id="wn-title" className="text-[32px] font-extrabold leading-[1.05] tracking-[-0.035em]">{title}</h2>
              <p className="mt-4 max-w-[400px] text-base leading-relaxed text-muted-foreground">{it.points[0]}</p>
              {it.points.slice(1).map((p, j) => <p key={j} className="mt-2 max-w-[400px] text-sm leading-relaxed text-muted-foreground">{p}</p>)}
            </div>
            {buttons}
          </div>
        ) : (<>
        <div className="absolute inset-y-0 left-0 z-[1] flex w-[min(470px,48%)] flex-col py-12 pb-9 pl-12 pr-2">
          <div className="text-[13px] text-muted-foreground">What’s new · <span className="text-foreground">{it.v}</span></div>
          <h2 id="wn-title" className="mt-9 text-[40px] font-extrabold leading-[1.05] tracking-[-0.035em]">{title}</h2>
          <p className="mr-10 mt-5 text-base leading-relaxed text-muted-foreground">{it.points[0]}</p>
          {it.points.slice(1).map((p, j) => <p key={j} className="mr-10 mt-2.5 text-sm leading-relaxed text-muted-foreground">{p}</p>)}
          {buttons}
        </div>
        <div key={i} className="anim-fade absolute left-[52%] top-16 w-[56%] -rotate-2">
          {it.img ? <img src={`/whats-new/${it.img}`} alt={it.title} className="block w-full rounded-[14px] border shadow-[0_30px_80px_rgba(0,0,0,.45)]" />
            : <div className="flex aspect-[4/3] flex-col items-center justify-center gap-4 rounded-[14px] border bg-[#0b0b0c] p-6 text-zinc-300 shadow-[0_30px_80px_rgba(0,0,0,.45)]">
                {Ico && <Ico className="size-12" />}
                <div className="flex flex-col items-start gap-2 text-sm">
                  <span className="rounded-md border border-zinc-700 px-2.5 py-1">PC 1 edits Checkout v2</span>
                  <span className="rounded-md border border-zinc-700 px-2.5 py-1">PC 2 edits Refunds</span>
                  <span className="rounded-md border border-emerald-600/60 bg-emerald-500/10 px-2.5 py-1 text-emerald-300">Both changes kept</span>
                </div>
              </div>}
        </div>
        </>)}
      </div>
    </>, document.body);
}
