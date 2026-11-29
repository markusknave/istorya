import { useEffect, useState } from 'react';
import type { AppSettings, SettingsPatch, Theme } from '../platform/types';
import { messageOf } from './format';
import { ArrowLeftIcon } from './Icons';

interface Props {
  settings: AppSettings;
  onUpdate: (patch: SettingsPatch) => Promise<AppSettings>;
  onBack: () => void;
}

export function SettingsScreen({ settings, onUpdate, onBack }: Props) {
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [projectRoot, setProjectRoot] = useState(settings.projectRoot);

  useEffect(() => {
    setProjectRoot(settings.projectRoot);
  }, [settings.projectRoot]);

  async function update(patch: SettingsPatch) {
    setError(null);
    try {
      await onUpdate(patch);
      setSaved(true);
      window.setTimeout(() => setSaved(false), 1500);
    } catch (err) {
      setError(messageOf(err));
    }
  }

  const aiEnabled = settings.aiConsent === 'enabled';

  return (
    <div className="app-shell">
      <header className="appbar">
        <button type="button" className="button button-quiet" onClick={onBack}>
          <ArrowLeftIcon />
          Back
        </button>
        <span className="appbar-title">Settings</span>
        <span className="save-indicator" role="status" aria-live="polite">
          {saved ? 'Saved' : ''}
        </span>
      </header>

      <main className="settings-main">
        {error ? (
          <div className="alert" role="alert">
            {error}
          </div>
        ) : null}

        <section aria-labelledby="settings-appearance">
          <h2 id="settings-appearance">Appearance</h2>
          <fieldset className="field-group">
            <legend>Theme</legend>
            <div className="choice-row">
              {(['light', 'dark', 'system'] as const).map((option: Theme) => (
                <label key={option} className="choice">
                  <input
                    type="radio"
                    name="settings-theme"
                    value={option}
                    checked={settings.theme === option}
                    onChange={() => void update({ theme: option })}
                  />
                  <span>{option === 'system' ? 'Match system' : option === 'light' ? 'Light' : 'Dark'}</span>
                </label>
              ))}
            </div>
          </fieldset>
          <label className="checkbox-row">
            <input
              type="checkbox"
              checked={settings.reducedMotion}
              onChange={(event) => void update({ reducedMotion: event.target.checked })}
            />
            <span>Reduce motion</span>
          </label>
        </section>

        <section aria-labelledby="settings-writing">
          <h2 id="settings-writing">Writing</h2>
          <label className="field">
            <span>Autosave after inactivity (seconds)</span>
            <input
              type="number"
              min={1}
              max={30}
              value={Math.round(settings.autosaveMs / 1000)}
              onChange={(event) => {
                const seconds = Number(event.target.value);
                if (!Number.isFinite(seconds)) {
                  return;
                }
                const clamped = Math.min(30, Math.max(1, Math.round(seconds)));
                void update({ autosaveMs: clamped * 1000 });
              }}
            />
          </label>
          <p className="hint">Unsaved text is also checkpointed to the project recovery folder.</p>
        </section>

        <section aria-labelledby="settings-projects">
          <h2 id="settings-projects">Projects</h2>
          <label className="field">
            <span>Projects folder</span>
            <input
              type="text"
              value={projectRoot}
              onChange={(event) => setProjectRoot(event.target.value)}
              spellCheck={false}
            />
          </label>
          <div className="row-actions">
            <button
              type="button"
              className="button button-quiet"
              onClick={() => setProjectRoot(settings.projectRoot)}
            >
              Reset
            </button>
            <button
              type="button"
              className="button"
              onClick={() => void update({ projectRoot })}
              disabled={projectRoot.trim() === ''}
            >
              Save folder
            </button>
          </div>
          <label className="checkbox-row">
            <input
              type="checkbox"
              checked={settings.lowResourceMode}
              onChange={(event) => void update({ lowResourceMode: event.target.checked })}
            />
            <span>Low resource mode</span>
          </label>
          <p className="hint">
            Low resource mode will defer indexing and background work once those features
            exist. It has no measurable effect in this foundation.
          </p>
        </section>

        <section aria-labelledby="settings-ai">
          <h2 id="settings-ai">Local AI</h2>
          <p className="hint" data-testid="ai-state">
            {aiEnabled
              ? 'AI consent is on. No model is loaded in this foundation; model setup arrives with the AI phase.'
              : 'AI is off. No model is loaded, no index is built, and no request is sent.'}
          </p>
          <fieldset className="field-group">
            <legend>Consent</legend>
            <label className="choice choice-stacked">
              <input
                type="radio"
                name="settings-ai"
                value="off"
                checked={!aiEnabled}
                onChange={() => void update({ aiConsent: 'disabled' })}
              />
              <span>
                <strong>Off</strong>
                <span className="choice-detail">All AI capabilities stay disabled.</span>
              </span>
            </label>
            <label className="choice choice-stacked">
              <input
                type="radio"
                name="settings-ai"
                value="on"
                checked={aiEnabled}
                onChange={() => void update({ aiConsent: 'enabled' })}
              />
              <span>
                <strong>On</strong>
                <span className="choice-detail">
                  Allow local AI features when they arrive. Nothing is sent over the network.
                </span>
              </span>
            </label>
          </fieldset>
        </section>
      </main>
    </div>
  );
}
