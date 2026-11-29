import { useEffect, useState } from 'react';
import { api } from '../platform/api';
import type { AiConsent, AppSettings, ProjectSnapshot, Theme } from '../platform/types';
import { messageOf, slug } from './format';

interface Props {
  settings: AppSettings;
  onComplete: (settings: AppSettings, project: ProjectSnapshot | null) => void;
}

export function Onboarding({ settings, onComplete }: Props) {
  const [step, setStep] = useState(1);
  const [theme, setTheme] = useState<Theme>(settings.theme);
  const [projectRoot, setProjectRoot] = useState(settings.projectRoot);
  const [aiConsent, setAiConsent] = useState<AiConsent>(
    settings.aiConsent === 'enabled' ? 'enabled' : 'disabled',
  );
  const [title, setTitle] = useState('');
  const [author, setAuthor] = useState('');
  const [folderOverride, setFolderOverride] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const root = projectRoot.trim().replace(/\/$/, '');
  const suggestedFolder = `${root === '' ? '' : root}/${slug(title)}`;
  const folder = folderOverride ?? suggestedFolder;

  useEffect(() => {
    const resolved =
      theme === 'system'
        ? window.matchMedia('(prefers-color-scheme: dark)').matches
          ? 'dark'
          : 'light'
        : theme;
    document.documentElement.dataset['theme'] = resolved;
  }, [theme]);

  async function persist(create: boolean) {
    setBusy(true);
    setError(null);
    try {
      if (create && title.trim() === '') {
        throw new Error('Give the project a title first.');
      }
      if (root === '') {
        throw new Error('Choose a folder for your projects.');
      }
      let project: ProjectSnapshot | null = null;
      if (create) {
        project = await api.createProject({ root: folder, title, author });
      }
      const next = await api.updateSettings({
        onboardingComplete: true,
        theme,
        projectRoot: root,
        aiConsent,
        reducedMotion: settings.reducedMotion,
      });
      onComplete(next, project);
    } catch (err) {
      setError(messageOf(err));
      setBusy(false);
    }
  }

  return (
    <main className="onboarding">
      <div className="onboarding-card">
        <header className="onboarding-head">
          <span className="brand">Istorya</span>
          <span className="step-label" aria-live="polite">
            Step {step} of 3
          </span>
        </header>

        {step === 1 ? (
          <section aria-labelledby="onboarding-welcome">
            <h1 id="onboarding-welcome">Keep the whole story in one place.</h1>
            <p className="lede">
              Drafts, worldbuilding notes, maps, and reading views live together in a
              project on this computer. Nothing leaves the machine.
            </p>
            <fieldset className="field-group">
              <legend>Appearance</legend>
              <div className="choice-row">
                {(['light', 'dark', 'system'] as const).map((option) => (
                  <label key={option} className="choice">
                    <input
                      type="radio"
                      name="theme"
                      value={option}
                      checked={theme === option}
                      onChange={() => setTheme(option)}
                    />
                    <span>{option === 'system' ? 'Match system' : option === 'light' ? 'Light' : 'Dark'}</span>
                  </label>
                ))}
              </div>
            </fieldset>
          </section>
        ) : null}

        {step === 2 ? (
          <section aria-labelledby="onboarding-folders">
            <h2 id="onboarding-folders">Where your projects live</h2>
            <p className="lede">
              Each project is a folder with Markdown chapters, a SQLite database, and its
              assets. Choose a parent folder you already back up.
            </p>
            <label className="field">
              <span>Projects folder</span>
              <input
                type="text"
                value={projectRoot}
                onChange={(event) => {
                  setProjectRoot(event.target.value);
                  setFolderOverride(null);
                }}
                spellCheck={false}
              />
            </label>

            <fieldset className="field-group">
              <legend>Local AI</legend>
              <p className="hint">
                AI stays off until you turn it on here. Off means no model is loaded, no
                index is built, and no request is sent. This foundation ships no model
                runtime yet; turning it on records your consent for later phases.
              </p>
              <label className="choice choice-stacked">
                <input
                  type="radio"
                  name="ai"
                  value="disabled"
                  checked={aiConsent !== 'enabled'}
                  onChange={() => setAiConsent('disabled')}
                />
                <span>
                  <strong>Keep AI off</strong>
                  <span className="choice-detail">
                    Writing, the wiki, maps, and search work without it.
                  </span>
                </span>
              </label>
              <label className="choice choice-stacked">
                <input
                  type="radio"
                  name="ai"
                  value="enabled"
                  checked={aiConsent === 'enabled'}
                  onChange={() => setAiConsent('enabled')}
                />
                <span>
                  <strong>Enable local AI</strong>
                  <span className="choice-detail">
                    Records consent for local models you install yourself.
                  </span>
                </span>
              </label>
            </fieldset>
          </section>
        ) : null}

        {step === 3 ? (
          <section aria-labelledby="onboarding-project">
            <h2 id="onboarding-project">Start a project</h2>
            <p className="lede">
              A book and a first chapter are created for you. You can rename both later.
            </p>
            <label className="field">
              <span>Project title</span>
              <input
                type="text"
                value={title}
                onChange={(event) => {
                  setTitle(event.target.value);
                  setFolderOverride(null);
                }}
                placeholder="The Salt Road"
                autoFocus
              />
            </label>
            <label className="field">
              <span>Author name (optional)</span>
              <input
                type="text"
                value={author}
                onChange={(event) => setAuthor(event.target.value)}
              />
            </label>
            <label className="field">
              <span>Project folder</span>
              <input
                type="text"
                value={folder}
                onChange={(event) => setFolderOverride(event.target.value)}
                spellCheck={false}
              />
            </label>
            <p className="hint">Importing an existing manuscript arrives with the import module.</p>
          </section>
        ) : null}

        {error ? (
          <div className="alert" role="alert">
            {error}
          </div>
        ) : null}

        <footer className="onboarding-actions">
          <button
            type="button"
            className="button button-quiet"
            onClick={() => setStep((value) => Math.max(1, value - 1))}
            disabled={step === 1 || busy}
          >
            Back
          </button>
          <div className="onboarding-primary">
            {step < 3 ? (
              <button type="button" className="button" onClick={() => setStep(step + 1)}>
                Continue
              </button>
            ) : (
              <>
                <button
                  type="button"
                  className="button button-quiet"
                  onClick={() => void persist(false)}
                  disabled={busy}
                >
                  Skip for now
                </button>
                <button
                  type="button"
                  className="button"
                  onClick={() => void persist(true)}
                  disabled={busy || title.trim() === ''}
                >
                  {busy ? 'Creating project' : 'Create project'}
                </button>
              </>
            )}
          </div>
        </footer>
      </div>
      <p className="onboarding-foot">Istorya 0.1 foundation. Local files, no account.</p>
    </main>
  );
}
