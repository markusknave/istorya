import { useEffect, useState } from 'react';
import { api } from './platform/api';
import type { AppSettings, ProjectSnapshot, SettingsPatch } from './platform/types';
import { Library } from './ui/Library';
import { Onboarding } from './ui/Onboarding';
import { SettingsScreen } from './ui/Settings';
import { Workspace } from './ui/Workspace';
import { messageOf } from './ui/format';

const LAST_PROJECT_KEY = 'istorya.lastProjectPath';

type View = 'library' | 'workspace' | 'settings';

export function App() {
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [snapshot, setSnapshot] = useState<ProjectSnapshot | null>(null);
  const [view, setView] = useState<View>('library');
  const [settingsReturn, setSettingsReturn] = useState<'library' | 'workspace'>('library');
  const [startupError, setStartupError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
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

  function rememberProject(project: ProjectSnapshot): void {
    setSnapshot(project);
    localStorage.setItem(LAST_PROJECT_KEY, project.projectPath);
  }

  async function openProject(path: string): Promise<void> {
    const project = await api.openProject(path);
    rememberProject(project);
    setView('workspace');
  }

  function closeProject(): void {
    setSnapshot(null);
    setView('library');
    void api.closeProject();
  }

  function openSettings(): void {
    setSettingsReturn(view === 'workspace' ? 'workspace' : 'library');
    setView('settings');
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

  if (view === 'settings') {
    return (
      <SettingsScreen
        settings={settings}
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
        onBack={closeProject}
        onOpenSettings={openSettings}
      />
    );
  }

  return (
    <Library
      settings={settings}
      onOpen={openProject}
      onSettings={openSettings}
    />
  );
}
