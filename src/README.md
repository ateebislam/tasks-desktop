# How the Taskit code is organised

This folder is the whole interface. Until 0.22.3 it was one file, `App.jsx`. It is now split so that each
screen has its own file. This page tells you where to look when you want to change something.

## The map

| Folder | What's in it |
|---|---|
| `App.jsx` | The app shell. It owns which page is open, every dialog, and every action that changes tasks. It passes data and actions down to the screens. |
| `features/` | One file per screen or dialog: Home, the task panel, Buckets, Documents, Timesheet, Weekly report, Settings, Automations, Profile and members, Cloud sync, lock screens, quick capture, What's new. |
| `components/` | Building blocks shared by the screens: buttons, menus, dialogs (`ui.jsx`), icons, page header, small task pieces. |
| `lib/` | Logic with no screen of its own: the data model, saving, timers, the team, dates, the automations engine. |
| `hooks/useTasks.js` | Loads a workspace and holds its tasks. Every change to a task goes through here. |
| `cloud.js` | The sync engine (Supabase). Change with great care: a mistake here can lose data on every PC. |
| `theme.js`, `scrollbars.js`, `truncation-tips.js` | Light and dark mode, the slim scroll bars, and the tooltip for text cut off with "…". |
| `index.css` | Colours, the borderless surface styles (`ui-*` classes) and animations. |

Every file starts with a comment that says what it holds and which lists inside it you are likely to edit.

## How a change travels

1. A screen calls an action it was given as a prop, for example `onPatch` in the task panel.
2. The action lives in `App.jsx` and calls `saveMany` from `hooks/useTasks.js`.
3. `saveMany` stamps the task (who, when), runs automations, updates the screen and calls `persist` in `lib/store.js`.
4. `persist` tells `cloud.js` (which syncs it) and asks the desktop side (`src-tauri/src/lib.rs`) to write the file.

So a screen never saves anything itself. If you add a field to a task, add it in the screen and pass it through
`onPatch`; saving and syncing then happen on their own.

## Where to change common things

| I want to… | Go to |
|---|---|
| Change wording on a screen | The screen's file in `features/` |
| Add a What's new slide | `WHATS_NEW` at the top of `features/whats-new.jsx`, image in `public/whats-new/` |
| Add a setting | `features/settings.jsx`: add an `<SRow>` to the right page |
| Add a keyboard shortcut to the list | `SHORTCUTS` in `features/settings.jsx` (the key handling itself is in `App.jsx`) |
| Add an icon | `components/icons.jsx` |
| Change a button, menu or dialog everywhere | `components/ui.jsx` |
| Change colours or spacing everywhere | `index.css` and `tailwind.config.js` |
| Add an automation trigger or action | `TRIGGERS` / `ACTIONS` in `lib/model.jsx`, and the matching code in `lib/automation-engine.js` |
| Change the Home greetings | `GREETINGS` in `features/home.jsx` |
| Change the team tour text | `TOURS` in `features/onboarding.jsx` |
| Add a command to Ctrl + K | The `paletteItems` list in `App.jsx` |
| Change which document types are allowed | `KINDS` in `features/documents/files.jsx` |

## Rules worth keeping

- **Sync first.** Anything saved in a task, bucket, automation or setting is shared with every PC. A new field must
  still work when another PC is on an older version. Changes to tables or SQL need the Supabase steps run first.
- **Destructive buttons turn red on hover.** Add the `danger` class from `lib/store.js` to the button.
- **Messages use `toast()`** from `components/ui.jsx`, never the browser's own alerts.
- **Cut-off text gets a tooltip by itself** (`truncation-tips.js`). Just add the `truncate` class.
- **Imports go one way.** `lib/` never imports from `features/`, and `components/` never imports from `features/`.
  If two files need each other, move the shared piece down into `lib/` or `components/`.
- **Some values are shared outside React** (who is signed in, the team, current statuses). They are plain
  variables with a `set…` function next to them, in `lib/people.js`, `lib/model.jsx` and `lib/store.js`. Another file can read them but must call the `set…` function to change them.

## Checking your change

Run these in the project folder before you commit:

```
npm run lint    # finds names that don't exist and code nothing uses
npm test        # automations, timers and sync tests
npm run build   # makes sure the app still builds
```

`npm run dev` opens the interface in a browser for quick looks, but saving and sync only work inside the real
app (`npm run tauri dev`). GitHub runs lint and tests on every push and builds the installer only when the
version in `package.json` is new.
