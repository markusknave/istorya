import { useEffect, useState, type FormEvent } from 'react';
import { onBackButtonPress, exit } from '@tauri-apps/api/app';
import { isTauri } from '@tauri-apps/api/core';
import { api } from './platform/api';
import type { AppSettings, ProjectSnapshot, SettingsPatch } from './platform/types';
import { ConflictReview } from './ui/ConflictReview';
import { Library } from './ui/Library';
import { Onboarding } from './ui/Onboarding';
import { SettingsScreen } from './ui/Settings';
import { Workspace } from './ui/Workspace';
import { messageOf } from './ui/format';

const LAST_PROJECT_KEY = 'istorya.lastProjectPath';
const APP_LOCK_IDLE_MS = 15 * 60 * 1000;

type View = 'library' | 'workspace' | 'settings' | 'conflict';

export function App() {
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [snapshot, setSnapshot] = useState<ProjectSnapshot | null>(null);
  const [view, setView] = useState<View>('library');
  const [settingsReturn, setSettingsReturn] = useState<'library' | 'workspace'>('library');
  const [conflictPath, setConflictPath] = useState<string | null>(null);
  const [startupError, setStartupError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [appLocked, setAppLocked] = useState(false);
  const [appLockEnabled, setAppLockEnabled] = useState(false);
  const [unlockPassword, setUnlockPassword] = useState('');
  const [unlockError, setUnlockError] = useState<string | null>(null);
  const [unlocking, setUnlocking] = useState(false);
  const [systemDark, setSystemDark] = useState(
    () => window.matchMedia('(prefers-color-scheme: dark)').matches,
  );

  useEffect(() => {
    const query = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = () => setSystemDark(query.matches);
    query.addEventListener('change', onChange);
    return () => query.removeEventListener('change', onChange);
  }, []);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const loaded = await api.getSettings();
        if (cancelled) {
          return;
        }
        setSettings(loaded);
        const lockStatus = await api.appLockStatus();
        if (lockStatus) {
          if (!cancelled) {
            setAppLockEnabled(true);
            setAppLocked(true);
          }
          return;
        }
        if (loaded.syncServer) {
          await Promise.race([
            api.syncAll().catch(() => []),
            new Promise((resolve) => window.setTimeout(resolve, 5000)),
          ]);
        }
        const last = localStorage.getItem(LAST_PROJECT_KEY);
        if (loaded.onboardingComplete && last) {
          try {
            const project = await api.openProject(last);
            if (!cancelled) {
              setSnapshot(project);
              setView('workspace');
            }
          } catch {
            localStorage.removeItem(LAST_PROJECT_KEY);
          }
        }
      } catch (error) {
        if (!cancelled) {
          setStartupError(messageOf(error));
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!isTauri() || !appLockEnabled || appLocked) {
      return;
    }
    let timer: number | undefined;
    const lock = () => {
      void api
        .lockApp()
        .then(() => setAppLocked(true))
        .catch((error) => setStartupError(messageOf(error)));
    };
    const arm = () => {
      if (timer !== undefined) {
        window.clearTimeout(timer);
      }
      timer = window.setTimeout(lock, APP_LOCK_IDLE_MS);
    };
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') {
        lock();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pointerdown', arm, { passive: true });
    window.addEventListener('keydown', arm);
    window.addEventListener('input', arm);
    arm();
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pointerdown', arm);
      window.removeEventListener('keydown', arm);
      window.removeEventListener('input', arm);
      if (timer !== undefined) {
        window.clearTimeout(timer);
      }
    };
  }, [appLockEnabled, appLocked]);

  useEffect(() => {
    if (!isTauri() || !settings?.syncServer || appLocked) {
      return;
    }
    const run = () => {
      void api.syncAll().catch(() => []);
    };
    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        run();
      }
    };
    window.addEventListener('online', run);
    window.addEventListener('focus', run);
    document.addEventListener('visibilitychange', onVisibility);
    const interval = window.setInterval(run, 5 * 60 * 1000);
    return () => {
      window.removeEventListener('online', run);
      window.removeEventListener('focus', run);
      document.removeEventListener('visibilitychange', onVisibility);
      window.clearInterval(interval);
    };
  }, [appLocked, settings?.syncServer]);

  useEffect(() => {
    if (!isTauri() || view === 'workspace') {
      return;
    }
    let listener: Awaited<ReturnType<typeof onBackButtonPress>> | undefined;
    let cancelled = false;
    void onBackButtonPress(() => {
      if (view === 'settings') {
        setView(settingsReturn === 'workspace' && snapshot ? 'workspace' : 'library');
      } else if (view === 'conflict') {
        setConflictPath(null);
        setView('library');
      } else if (view === 'library') {
        void exit(0);
      }
    })
      .then((stop) => {
        if (cancelled) {
          void stop.unregister();
        } else {
          listener = stop;
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
      void listener?.unregister();
    };
  }, [view, settingsReturn, snapshot]);

  useEffect(() => {
    if (!settings) {
      return;
    }
    const resolved =
      settings.theme === 'system' ? (systemDark ? 'dark' : 'light') : settings.theme;
    document.documentElement.dataset['theme'] = resolved;
    document.documentElement.dataset['motion'] = settings.reducedMotion ? 'reduced' : 'full';
  }, [settings, systemDark]);

  async function updateSettings(patch: SettingsPatch): Promise<AppSettings> {
    const next = await api.updateSettings(patch);
    setSettings(next);
    return next;
  }

  async function unlockApp(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!unlockPassword) {
      return;
    }
    setUnlocking(true);
    setUnlockError(null);
    try {
      const ok = await api.verifyAppLockPassword(unlockPassword);
      if (!ok) {
        setUnlockError('Incorrect password.');
        return;
      }
      setAppLocked(false);
      setUnlockPassword('');
      const refreshed = await api.getSettings();
      setSettings(refreshed);
      const last = localStorage.getItem(LAST_PROJECT_KEY);
      if (last) {
        try {
          const project = await api.openProject(last);
          setSnapshot(project);
          setView('workspace');
        } catch {
          localStorage.removeItem(LAST_PROJECT_KEY);
        }
      }
      if (isTauri() && refreshed.syncServer) {
        void api.syncAll().catch(() => []);
      }
    } catch (error) {
      setUnlockError(messageOf(error));
    } finally {
      setUnlocking(false);
    }
  }

  function rememberProject(project: ProjectSnapshot): void {
    setSnapshot(project);
    localStorage.setItem(LAST_PROJECT_KEY, project.projectPath);
  }

  async function openProject(path: string): Promise<void> {
    const project = await api.openProject(path);
    rememberProject(project);
    setView('workspace');
  }

  async function closeProject(): Promise<void> {
    await api.closeProject();
    if (isTauri() && settings?.syncServer) {
      const timeout = Promise.withResolvers<void>();
      window.setTimeout(timeout.resolve, 5000);
      await Promise.race([api.syncAll().catch(() => []), timeout.promise]);
    }
    setSnapshot(null);
    setView('library');
  }

  function lockNow(): void {
    void api
      .lockApp()
      .then(() => setAppLocked(true))
      .catch((error) => setStartupError(messageOf(error)));
  }

  function openSettings(): void {
    setSettingsReturn(view === 'workspace' ? 'workspace' : 'library');
    setView('settings');
  }

  function reviewConflict(path: string): void {
    setConflictPath(path);
    setView('conflict');
  }

  if (loading) {
    return (
      <div className="boot" role="status">
        <span className="brand">Istorya</span>
        <p>Opening your library.</p>
      </div>
    );
  }

  if (startupError) {
    return (
      <div className="boot">
        <span className="brand">Istorya</span>
        <div className="alert" role="alert">
          {startupError}
        </div>
        <button type="button" className="button" onClick={() => window.location.reload()}>
          Try again
        </button>
      </div>
    );
  }

  if (!settings) {
    return <div className="boot">Settings could not be loaded.</div>;
  }

  if (appLocked) {
    return (
      <div className="boot lock-screen" role="dialog" aria-label="App locked">
        <span className="brand">Istorya</span>
        <p>Enter your password to unlock Istorya.</p>
        <form onSubmit={(event) => void unlockApp(event)}>
          <label className="field">
            <span>App lock password</span>
            <input
              type="password"
              autoFocus
              value={unlockPassword}
              onChange={(event) => setUnlockPassword(event.target.value)}
            />
          </label>
          {unlockError ? (
            <div className="alert" role="alert">
              {unlockError}
            </div>
          ) : null}
          <button type="submit" className="button" disabled={unlocking || !unlockPassword}>
            {unlocking ? 'Unlocking…' : 'Unlock'}
          </button>
        </form>
      </div>
    );
  }

  if (!settings.onboardingComplete) {
    return (
      <Onboarding
        settings={settings}
        onComplete={(next, project) => {
          setSettings(next);
          if (project) {
            rememberProject(project);
            setView('workspace');
          } else {
            setView('library');
          }
        }}
      />
    );
  }

  if (view === 'conflict' && conflictPath) {
    return (
      <ConflictReview
        path={conflictPath}
        onBack={() => {
          setConflictPath(null);
          setView('library');
        }}
      />
    );
  }

  if (view === 'settings') {
    return (
      <SettingsScreen
        settings={settings}
        appLockEnabled={appLockEnabled}
        onLockChange={setAppLockEnabled}
        onLockNow={lockNow}
        onUpdate={updateSettings}
        onBack={() => setView(settingsReturn === 'workspace' && snapshot ? 'workspace' : 'library')}
      />
    );
  }

  if (view === 'workspace' && snapshot) {
    return (
      <Workspace
        snapshot={snapshot}
        settings={settings}
        onSnapshotChange={setSnapshot}
        onBack={() => void closeProject()}
        onOpenSettings={openSettings}
      />
    );
  }

  return (
    <Library
      settings={settings}
      onOpen={openProject}
      onSettings={openSettings}
      onReviewConflict={reviewConflict}
    />
  );
}
