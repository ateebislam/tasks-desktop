// Checking for updates (at launch and every 6 hours), installing one, and the update card.
import { useState, useEffect, useCallback } from 'react';
import { check as checkForUpdate } from '@tauri-apps/plugin-updater';
import { relaunch } from '@tauri-apps/plugin-process';
import { getVersion } from '@tauri-apps/api/app';
import { cloudFlush } from '../cloud.js';
import { I } from '../components/icons.jsx';
import { Button, toast } from '../components/ui.jsx';
import { flushAll, beforeQuit, WINDOW_LABEL } from '../lib/store.js';

// Saves everything, downloads and installs an update, then restarts. Used by the update card and the update lock (0.21.0).
export async function installUpdate(update, setProgress) {
  try {
    await beforeQuit();
    await flushAll();
    await cloudFlush();
    let total = 0, got = 0;
    setProgress(-1);
    await update.downloadAndInstall(ev => {
      if (ev.event === 'Started') total = ev.data.contentLength || 0;
      else if (ev.event === 'Progress') { got += ev.data.chunkLength; if (total) setProgress(Math.min(99, Math.round(got / total * 100))); }
      else if (ev.event === 'Finished') setProgress('installing');
    });
    await relaunch();
  } catch (e) {
    setProgress(null);
    toast.error('The update didn’t install', String(e));
  }
}

/* Self-updating: new versions are published as GitHub releases.
   The app checks a few seconds after it starts, and whenever you ask it to. */
export function useUpdater() {
  const [version, setVersion] = useState('');
  const [update, setUpdate] = useState(null);
  const [progress, setProgress] = useState(null); // null = idle, -1 = downloading (size unknown), 0–100, 'installing'
  const look = useCallback(async manual => {
    try {
      const u = await checkForUpdate();
      if (u) setUpdate(u);
      else if (manual) toast('You’re up to date', `You have the latest version, ${await getVersion()}.`);
    } catch (e) {
      if (manual) toast.error('Couldn’t check for updates', 'Check your internet connection and try again.');
    }
  }, []);
  useEffect(() => {
    getVersion().then(setVersion).catch(() => {});
    // Shortly after launch, then every 6 hours (0.20.3): the app often stays in the tray for days.
    const t = WINDOW_LABEL === 'main' ? setTimeout(() => look(false), 4000) : null;
    const i = WINDOW_LABEL === 'main' ? setInterval(() => look(false), 6 * 3600e3) : null;
    return () => { clearTimeout(t); clearInterval(i); };
  }, [look]);
  const install = () => (update ? installUpdate(update, setProgress) : undefined);
  return { version, update, progress, look, install, dismiss: () => setUpdate(null) };
}

export function UpdateCard({ up }) {
  if (!up.update) return null;
  return (
    <div role="status" className="flex w-[var(--width)] max-w-[calc(100vw-2rem)] items-start gap-3 rounded-lg border bg-popover p-3 text-sm text-popover-foreground ui-float">
      <span className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-full bg-muted"><I.download className="size-3.5" /></span>
      <div className="min-w-0 flex-1">
        <div className="font-medium">Version {up.update.version} is ready</div>
        {up.update.body && <div className="mt-0.5 line-clamp-2 text-xs text-muted-foreground">{up.update.body}</div>}
        {up.progress === null ? (
          <div className="mt-2 flex gap-2">
            <Button size="sm" className="h-7 px-2.5" onClick={up.install}>Install and restart</Button>
            <Button variant="ghost" size="sm" className="h-7 px-2.5" onClick={up.dismiss}>Later</Button>
          </div>
        ) : (
          <div className="mt-2">
            <div className="h-1 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full bg-primary transition-all" style={{ width: `${up.progress === 'installing' ? 100 : up.progress === -1 ? 30 : up.progress}%` }} /></div>
            <div className="tnum mt-1 text-xs text-muted-foreground">{up.progress === 'installing' ? 'Installing…' : up.progress === -1 ? 'Downloading…' : `Downloading ${up.progress}%`}</div>
          </div>
        )}
      </div>
      {up.progress === null && <button type="button" onClick={up.dismiss} aria-label="Dismiss" className="rounded-sm p-0.5 text-muted-foreground hover:text-foreground"><I.x className="size-3.5" /></button>}
    </div>
  );
}
