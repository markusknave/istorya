import { useEffect, useState } from 'react';
import { api } from '../platform/api';
import type {
  AiAssignmentView,
  AiFindingView,
  AiRuntimeView,
  LanguageIssueView,
  AiContextProfileView,
  AiIndexStatus,
  AiJobView,
  AiPermissionView,
  AiScheduleView,
  AppSettings,
  ReaderProfileView,
  DetectedRuntime,
  SettingsPatch,
  Theme,
  UpdateChannel,
  UpdateInfo,
} from '../platform/types';
import { messageOf } from './format';
import { ArrowLeftIcon } from './Icons';
import { SyncPanel } from './SyncPanel';

interface Props {
  settings: AppSettings;
  appLockEnabled: boolean;
  onLockChange: (enabled: boolean) => void;
  onLockNow: () => void;
  onUpdate: (patch: SettingsPatch) => Promise<AppSettings>;
  onBack: () => void;
}

export function SettingsScreen({
  settings,
  appLockEnabled,
  onLockChange,
  onLockNow,
  onUpdate,
  onBack,
}: Props) {
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [projectRoot, setProjectRoot] = useState(settings.projectRoot);
  const [runtimes, setRuntimes] = useState<AiRuntimeView[]>([]);
  const [detected, setDetected] = useState<DetectedRuntime[]>([]);
  const [assignments, setAssignments] = useState<AiAssignmentView[]>([]);
  const [findings, setFindings] = useState<AiFindingView[]>([]);
  const [schedule, setSchedule] = useState<AiScheduleView>({
    mode: 'manual',
    intervalSeconds: 0,
  });
  const [runtimeKind, setRuntimeKind] = useState('ollama');
  const [runtimeEndpoint, setRuntimeEndpoint] = useState('http://127.0.0.1:11434');
  const [runtimeLabel, setRuntimeLabel] = useState('Ollama');
  const [aiBusy, setAiBusy] = useState(false);
  const [aiProfiles, setAiProfiles] = useState<ReaderProfileView[]>([]);
  const [aiProfileId, setAiProfileId] = useState('');
  const [aiTask, setAiTask] = useState('writing_analysis');
  const [aiPrompt, setAiPrompt] = useState('');
  const [aiOutput, setAiOutput] = useState('');
  const [aiSources, setAiSources] = useState<string[]>([]);
  const [aiIndex, setAiIndex] = useState<AiIndexStatus>({
    sources: 0,
    updatedAt: null,
    updated: 0,
    unchanged: 0,
    removed: 0,
  });
  const [aiContextProfiles, setAiContextProfiles] = useState<AiContextProfileView[]>([]);
  const [aiContextProfileId, setAiContextProfileId] = useState('');
  const [aiProfileName, setAiProfileName] = useState('Project voice');
  const [aiProfileInstructions, setAiProfileInstructions] = useState('');
  const [aiJobs, setAiJobs] = useState<AiJobView[]>([]);
  const [aiPermissions, setAiPermissions] = useState<AiPermissionView[]>([]);
  const [diagnosticsCopied, setDiagnosticsCopied] = useState(false);
  const [languageIssues, setLanguageIssues] = useState<LanguageIssueView[]>([]);
  const [languageChecked, setLanguageChecked] = useState(false);
  const [languageBusy, setLanguageBusy] = useState(false);
  const [currentAppLockPassword, setCurrentAppLockPassword] = useState('');
  const [newAppLockPassword, setNewAppLockPassword] = useState('');
  const [confirmAppLockPassword, setConfirmAppLockPassword] = useState('');
  const [appLockMessage, setAppLockMessage] = useState('');
  const [updateInfo, setUpdateInfo] = useState<UpdateInfo | null>(null);
  const [updateBusy, setUpdateBusy] = useState(false);
  const [updateMessage, setUpdateMessage] = useState<string | null>(null);

  const diagnosticReport = [
    'Istorya 0.1.0 local diagnostics',
    `Generated: ${new Date().toISOString()}`,
    `Platform: ${navigator.platform || 'unknown'}`,
    `Language: ${navigator.language}`,
    `Theme: ${settings.theme}`,
    `Reduced motion: ${settings.reducedMotion}`,
    `Low resource mode: ${settings.lowResourceMode}`,
    `Update channel: ${settings.updateChannel}`,
    `Projects folder: ${settings.projectRoot}`,
    `Autosave: ${Math.round(settings.autosaveMs / 1000)}s`,
    `AI consent: ${settings.aiConsent}`,
    `Sync server: ${settings.syncServer ?? 'not paired'}`,
    `Sync device: ${settings.syncDeviceName ?? 'none'}`,
  ].join('\n');

  async function copyDiagnostics() {
    try {
      await navigator.clipboard.writeText(diagnosticReport);
      setDiagnosticsCopied(true);
      window.setTimeout(() => setDiagnosticsCopied(false), 2000);
    } catch {
      setError('Clipboard access is unavailable. Select and copy the report manually.');
    }
  }

  useEffect(() => {
    setProjectRoot(settings.projectRoot);
  }, [settings.projectRoot]);

  async function checkForUpdates() {
    setError(null);
    setUpdateBusy(true);
    setUpdateInfo(null);
    setUpdateMessage('Checking for updates…');
    try {
      const info = await api.updaterCheck(settings.updateChannel);
      if (info) {
        setUpdateInfo(info);
        setUpdateMessage(`Istorya ${info.version} is available on the ${info.channel} channel.`);
      } else {
        setUpdateMessage('Istorya is up to date on this channel.');
      }
    } catch (failure) {
      setError(messageOf(failure));
      setUpdateMessage(null);
    } finally {
      setUpdateBusy(false);
    }
  }

  async function installUpdate() {
    setError(null);
    setUpdateBusy(true);
    setUpdateMessage('Downloading and installing the update. Istorya will restart when ready.');
    try {
      await api.updaterInstall(settings.updateChannel);
    } catch (failure) {
      setError(messageOf(failure));
      setUpdateMessage('The update was not installed. The current version is unchanged.');
      setUpdateBusy(false);
    }
  }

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

  async function enableAppLock() {
    setError(null);
    const next = newAppLockPassword.trim();
    if (next.length < 8) {
      setError('App lock password must be at least 8 characters.');
      return;
    }
    if (next !== confirmAppLockPassword.trim()) {
      setError('App lock passwords do not match.');
      return;
    }
    try {
      await api.setAppLockPassword(next, currentAppLockPassword.trim() || null);
      setCurrentAppLockPassword('');
      setNewAppLockPassword('');
      setConfirmAppLockPassword('');
      setAppLockMessage('App lock enabled.');
      onLockChange(true);
    } catch (failure) {
      setError(messageOf(failure));
    }
  }

  async function disableAppLock() {
    setError(null);
    try {
      await api.clearAppLockPassword(currentAppLockPassword.trim());
      setCurrentAppLockPassword('');
      setNewAppLockPassword('');
      setConfirmAppLockPassword('');
      setAppLockMessage('App lock disabled.');
      onLockChange(false);
    } catch (failure) {
      setError(messageOf(failure));
    }
  }

  const aiEnabled = settings.aiConsent === 'enabled';

  useEffect(() => {
    if (!aiEnabled) {
      setRuntimes([]);
      setDetected([]);
      setAssignments([]);
      setFindings([]);
      return;
    }
    let active = true;
    setAiBusy(true);
    void Promise.all([
      api.aiListRuntimes(),
      api.aiAssignments(),
      api.aiFindings(),
      api.aiSchedule(),
      api.listReaderProfiles(),
      api.aiIndexStatus(),
      api.aiContextProfiles(),
      api.aiJobs(),
      api.aiPermissions(),
    ])
      .then(([nextRuntimes, nextAssignments, nextFindings, nextSchedule, profiles, index, contextProfiles, nextJobs, nextPermissions]) => {
        if (!active) {
          return;
        }
        setRuntimes(nextRuntimes);
        setAssignments(nextAssignments);
        setFindings(nextFindings);
        setSchedule(nextSchedule);
        setAiProfiles(profiles);
        setAiProfileId((current) =>
          profiles.some((profile) => profile.id === current)
            ? current
            : (profiles[0]?.id ?? ''),
        );
        setAiIndex(index);
        setAiContextProfiles(contextProfiles);
        setAiContextProfileId((current) =>
          contextProfiles.some((profile) => profile.id === current)
            ? current
            : (contextProfiles[0]?.id ?? ''),
        );
        setAiJobs(nextJobs);
        setAiPermissions(nextPermissions);
      })
      .catch((failure) => {
        if (active) {
          setError(messageOf(failure));
        }
      })
      .finally(() => {
        if (active) {
          setAiBusy(false);
        }
      });
    return () => {
      active = false;
    };
  }, [aiEnabled]);

  async function detectRuntimes() {
    setAiBusy(true);
    setError(null);
    try {
      setDetected(await api.aiDetectRuntimes());
    } catch (failure) {
      setError(messageOf(failure));
    } finally {
      setAiBusy(false);
    }
  }

  async function addRuntime(kind: string, endpoint: string, label: string) {
    setAiBusy(true);
    setError(null);
    try {
      const runtime = await api.aiAddRuntime(kind, endpoint, label);
      setRuntimes((current) => [...current, runtime]);
    } catch (failure) {
      setError(messageOf(failure));
    } finally {
      setAiBusy(false);
    }
  }

  async function refreshRuntime(runtimeId: string) {
    setAiBusy(true);
    setError(null);
    try {
      const models = await api.aiRefreshRuntime(runtimeId);
      setRuntimes((current) =>
        current.map((runtime) =>
          runtime.id === runtimeId ? { ...runtime, models } : runtime,
        ),
      );
    } catch (failure) {
      setError(messageOf(failure));
    } finally {
      setAiBusy(false);
    }
  }

  async function assign(task: string, modelId: string) {
    try {
      await api.aiSetAssignment(task, modelId || null);
      setAssignments((current) =>
        current.map((assignment) =>
          assignment.task === task
            ? { ...assignment, modelId: modelId || null }
            : assignment,
        ),
      );
    } catch (failure) {
      setError(messageOf(failure));
    }
  }

  async function setFindingStatus(findingId: string, status: string) {
    try {
      await api.aiSetFindingStatus(findingId, status);
      setFindings((current) =>
        current.map((finding) =>
          finding.id === findingId ? { ...finding, status } : finding,
        ),
      );
    } catch (failure) {
      setError(messageOf(failure));
    }
  }

  async function changeSchedule(mode: string) {
    try {
      setSchedule(await api.aiSetSchedule(mode, mode === 'interval' ? 300 : 0));
    } catch (failure) {
      setError(messageOf(failure));
    }
  }

  async function setPermission(capability: string, allowed: boolean) {
    try {
      await api.aiSetPermission(capability, allowed);
      setAiPermissions((current) =>
        current.map((permission) =>
          permission.capability === capability
            ? { ...permission, allowed }
            : permission,
        ),
      );
    } catch (failure) {
      setError(messageOf(failure));
    }
  }

  async function queueJob(task: 'continuity' | 'writing_analysis') {
    if (aiProfileId === '') {
      return;
    }
    setAiBusy(true);
    try {
      const job = await api.aiEnqueueJob(
        task,
        aiPrompt.trim() ||
          (task === 'continuity'
            ? 'Check the revealed context for continuity problems.'
            : 'Check the revealed context for spelling, grammar, punctuation, and clarity.'),
        aiProfileId,
        aiContextProfileId || null,
      );
      setAiJobs((current) => [job, ...current]);
    } catch (failure) {
      setError(messageOf(failure));
    } finally {
      setAiBusy(false);
    }
  }

  async function processJobs() {
    setAiBusy(true);
    try {
      await api.aiStartJobs(5);
      for (let attempt = 0; attempt < 20; attempt += 1) {
        const jobs = await api.aiJobs();
        setAiJobs(jobs);
        if (!jobs.some((job) => job.status === 'queued' || job.status === 'running')) {
          break;
        }
        await new Promise((resolve) => window.setTimeout(resolve, 500));
      }
      setFindings(await api.aiFindings());
    } catch (failure) {
      setError(messageOf(failure));
    } finally {
      setAiBusy(false);
    }
  }

  async function cancelJob(jobId: string) {
    try {
      await api.aiCancelJob(jobId);
      setAiJobs(await api.aiJobs());
    } catch (failure) {
      setError(messageOf(failure));
    }
  }

  async function retryJob(jobId: string) {
    try {
      await api.aiRetryJob(jobId);
      setAiJobs(await api.aiJobs());
    } catch (failure) {
      setError(messageOf(failure));
    }
  }

  async function rebuildAiIndex() {
    setAiBusy(true);
    try {
      setAiIndex(await api.aiReindex());
    } catch (failure) {
      setError(messageOf(failure));
    } finally {
      setAiBusy(false);
    }
  }

  async function saveContextProfile() {
    setAiBusy(true);
    try {
      const profile = await api.aiSaveContextProfile(
        aiContextProfileId || null,
        aiProfileName,
        aiProfileInstructions,
      );
      setAiContextProfiles((current) => {
        const exists = current.some((item) => item.id === profile.id);
        return exists
          ? current.map((item) => (item.id === profile.id ? profile : item))
          : [...current, profile];
      });
      setAiContextProfileId(profile.id);
      setAiProfileName(profile.name);
      setAiProfileInstructions(profile.instructions);
    } catch (failure) {
      setError(messageOf(failure));
    } finally {
      setAiBusy(false);
    }
  }

  async function runCheck() {
    if (aiProfileId === '') {
      return;
    }
    setAiBusy(true);
    setError(null);
    try {
      const finding = await api.aiRunCheck(
        aiProfileId,
        aiPrompt.trim() || 'Check the revealed reading context for continuity problems.',
      );
      setFindings((current) => [finding, ...current]);
    } catch (failure) {
      setError(messageOf(failure));
    } finally {
      setAiBusy(false);
    }
  }

  async function runOfflineLanguageCheck() {
    setLanguageBusy(true);
    setError(null);
    try {
      setLanguageIssues(await api.languageCheck());
      setLanguageChecked(true);
    } catch (failure) {
      setError(messageOf(failure));
    } finally {
      setLanguageBusy(false);
    }
  }

  async function runLanguageCheck() {
    if (aiProfileId === '') {
      return;
    }
    setAiBusy(true);
    setError(null);
    try {
      const finding = await api.aiRunLanguageCheck(
        aiProfileId,
        aiPrompt.trim() ||
          'Check the revealed reading context for spelling, grammar, punctuation, and unclear sentences.',
      );
      setFindings((current) => [finding, ...current]);
    } catch (failure) {
      setError(messageOf(failure));
    } finally {
      setAiBusy(false);
    }
  }

  async function runAssistant() {
    if (aiProfileId === '' || aiPrompt.trim() === '') {
      return;
    }
    setAiBusy(true);
    setError(null);
    setAiOutput('');
    setAiSources([]);
    try {
      const result = await api.aiRunAssistant(
        aiProfileId,
        aiTask,
        aiPrompt.trim(),
        60,
        aiContextProfileId || null,
      );
      setAiOutput(result.text);
      setAiSources(result.contextSources);
    } catch (failure) {
      setError(messageOf(failure));
    } finally {
      setAiBusy(false);
    }
  }

  const allModels = runtimes.flatMap((runtime) =>
    runtime.models.map((model) => ({ ...model, runtime: runtime.label })),
  );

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
            Low resource mode reduces search result limits, increases the search
            debounce, and disables interface transitions. Deferred indexing and
            background work arrive with the indexing scheduler.
          </p>
        </section>

        <section aria-labelledby="settings-app-lock">
          <h2 id="settings-app-lock">App lock</h2>
          <p className="hint">
            Requires a password when Istorya starts or is locked. The password is
            hashed in app settings; project files remain unencrypted.
          </p>
          <label className="field">
            <span>Current app lock password</span>
            <input
              type="password"
              value={currentAppLockPassword}
              onChange={(event) => setCurrentAppLockPassword(event.target.value)}
            />
          </label>
          <label className="field">
            <span>New app lock password</span>
            <input
              type="password"
              value={newAppLockPassword}
              onChange={(event) => setNewAppLockPassword(event.target.value)}
            />
          </label>
          <label className="field">
            <span>Confirm app lock password</span>
            <input
              type="password"
              value={confirmAppLockPassword}
              onChange={(event) => setConfirmAppLockPassword(event.target.value)}
            />
          </label>
          <div className="row-actions">
            <button type="button" className="button" onClick={() => void enableAppLock()}>
              {appLockEnabled ? 'Change app lock password' : 'Enable app lock'}
            </button>
            {appLockEnabled ? (
              <button
                type="button"
                className="button button-quiet"
                onClick={() => void disableAppLock()}
              >
                Disable app lock
              </button>
            ) : null}
            {appLockEnabled ? (
              <button type="button" className="button button-quiet" onClick={onLockNow}>
                Lock now
              </button>
            ) : null}
          </div>
          {appLockMessage ? (
            <p className="hint" role="status">
              {appLockMessage}
            </p>
          ) : null}
        </section>

        <SyncPanel settings={settings} refresh={() => onUpdate({})} />

        <section aria-labelledby="settings-language">
          <h2 id="settings-language">Offline language check</h2>
          <p className="hint">
            Scans the manuscript locally for repeated words, spacing, and punctuation
            issues without loading an AI model.
          </p>
          <div className="row-actions">
            <button
              type="button"
              className="button button-small"
              onClick={() => void runOfflineLanguageCheck()}
              disabled={languageBusy}
            >
              {languageBusy ? 'Checking…' : 'Run offline language check'}
            </button>
            {languageChecked && languageIssues.length === 0 ? (
              <span className="hint">No mechanical issues found.</span>
            ) : null}
          </div>
          {languageChecked && languageIssues.length > 0 ? (
            <ul className="language-issues" aria-label="Offline language issues">
              {languageIssues.map((issue) => (
                <li key={issue.id}>
                  <strong>{issue.documentTitle}</strong>
                  <span className="language-issue-kind">{issue.kind}</span>
                  <span>{issue.message}</span>
                  <code>{issue.excerpt}</code>
                </li>
              ))}
            </ul>
          ) : null}
        </section>

        <section aria-labelledby="settings-ai">
          <h2 id="settings-ai">Local AI</h2>
          <p className="hint" data-testid="ai-state">
            {aiEnabled
              ? 'AI consent is on. Only local runtimes on this device are allowed.'
              : 'AI is off. No model is loaded, no index is built, and no request is sent.'}
            {aiBusy ? ' Working…' : ''}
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
                  Allow local AI features on loopback runtimes. Nothing is sent over the network.
                </span>
              </span>
            </label>
          </fieldset>
          {aiEnabled ? (
            <>
              <div className="row-actions">
                <button
                  type="button"
                  className="button button-small button-quiet"
                  onClick={() => void detectRuntimes()}
                  disabled={aiBusy}
                >
                  Detect local runtimes
                </button>
                {detected.map((runtime) => (
                  <button
                    key={runtime.endpoint}
                    type="button"
                    className="button button-small"
                    onClick={() =>
                      void addRuntime(runtime.kind, runtime.endpoint, runtime.kind)
                    }
                    disabled={aiBusy}
                  >
                    Add {runtime.kind} ({runtime.models.length} models)
                  </button>
                ))}
              </div>
              <div className="layout-form">
                <label className="field">
                  <span>Runtime kind</span>
                  <select
                    value={runtimeKind}
                    onChange={(event) => {
                      const kind = event.target.value;
                      setRuntimeKind(kind);
                      setRuntimeEndpoint(
                        kind === 'ollama'
                          ? 'http://127.0.0.1:11434'
                          : kind === 'lm_studio'
                            ? 'http://127.0.0.1:1234'
                            : 'http://127.0.0.1:8080',
                      );
                      setRuntimeLabel(
                        kind === 'ollama'
                          ? 'Ollama'
                          : kind === 'lm_studio'
                            ? 'LM Studio'
                            : 'llama.cpp',
                      );
                    }}
                  >
                    <option value="ollama">Ollama</option>
                    <option value="lm_studio">LM Studio</option>
                    <option value="llama_cpp">llama.cpp</option>
                  </select>
                </label>
                <label className="field">
                  <span>Runtime endpoint</span>
                  <input
                    type="text"
                    value={runtimeEndpoint}
                    onChange={(event) => setRuntimeEndpoint(event.target.value)}
                    spellCheck={false}
                  />
                </label>
                <label className="field">
                  <span>Runtime label</span>
                  <input
                    type="text"
                    value={runtimeLabel}
                    onChange={(event) => setRuntimeLabel(event.target.value)}
                  />
                </label>
                <button
                  type="button"
                  className="button button-small"
                  onClick={() => void addRuntime(runtimeKind, runtimeEndpoint, runtimeLabel)}
                  disabled={aiBusy || runtimeEndpoint.trim() === ''}
                >
                  Add runtime
                </button>
              </div>
              {runtimes.length > 0 ? (
                <ul className="layout-list">
                  {runtimes.map((runtime) => (
                    <li key={runtime.id}>
                      <span>
                        {runtime.label} · {runtime.kind} · {runtime.endpoint} ·{' '}
                        {runtime.models.length} models
                      </span>
                      <button
                        type="button"
                        className="button button-small button-quiet"
                        onClick={() => void refreshRuntime(runtime.id)}
                        disabled={aiBusy}
                      >
                        Refresh models
                      </button>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="hint">No local runtime registered.</p>
              )}
              {assignments.length > 0 ? (
                <section aria-label="AI task assignments">
                  <h3>Task assignments</h3>
                  {assignments.map((assignment) => (
                    <label className="field" key={assignment.task}>
                      <span>{assignment.task.replaceAll('_', ' ')}</span>
                      <select
                        value={assignment.modelId ?? ''}
                        onChange={(event) => void assign(assignment.task, event.target.value)}
                      >
                        <option value="">Unassigned</option>
                        {allModels.map((model) => (
                          <option key={model.id} value={model.id}>
                            {model.displayName} · {model.runtime}
                          </option>
                        ))}
                      </select>
                    </label>
                  ))}
                </section>
              ) : null}
              <label className="field">
                <span>Analysis schedule</span>
                <select
                  value={schedule.mode}
                  onChange={(event) => void changeSchedule(event.target.value)}
                >
                  <option value="manual">Manual</option>
                  <option value="after_save">After save</option>
                  <option value="after_edits">After edits</option>
                  <option value="on_close">On close</option>
                  <option value="interval">Interval</option>
                  <option value="before_export">Before export</option>
                </select>
              </label>
              <section aria-label="AI index and context">
                <h3>Project index and context profile</h3>
                <p className="hint">
                  {aiIndex.sources} indexed sources
                  {aiIndex.updatedAt ? ` · updated ${aiIndex.updatedAt}` : ''}
                  {` · ${aiIndex.updated} changed, ${aiIndex.unchanged} unchanged, ${aiIndex.removed} removed`}
                </p>
                <button
                  type="button"
                  className="button button-small button-quiet"
                  onClick={() => void rebuildAiIndex()}
                  disabled={aiBusy}
                >
                  Rebuild AI index
                </button>
                <label className="field">
                  <span>Context profile</span>
                  <select
                    value={aiContextProfileId}
                    onChange={(event) => {
                      const profile = aiContextProfiles.find(
                        (item) => item.id === event.target.value,
                      );
                      setAiContextProfileId(event.target.value);
                      setAiProfileName(profile?.name ?? 'Project voice');
                      setAiProfileInstructions(profile?.instructions ?? '');
                    }}
                  >
                    <option value="">No profile</option>
                    {aiContextProfiles.map((profile) => (
                      <option key={profile.id} value={profile.id}>
                        {profile.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="field">
                  <span>Profile name</span>
                  <input
                    type="text"
                    value={aiProfileName}
                    onChange={(event) => setAiProfileName(event.target.value)}
                  />
                </label>
                <label className="field">
                  <span>Persistent instructions</span>
                  <textarea
                    rows={3}
                    value={aiProfileInstructions}
                    onChange={(event) => setAiProfileInstructions(event.target.value)}
                  />
                </label>
                <button
                  type="button"
                  className="button button-small"
                  onClick={() => void saveContextProfile()}
                  disabled={aiBusy || aiProfileName.trim() === ''}
                >
                  Save context profile
                </button>
              </section>
              <section aria-label="AI security dashboard">
                <h3>Security dashboard</h3>
                <dl className="detail-list">
                  <div>
                    <dt>Consent</dt>
                    <dd>{settings.aiConsent}</dd>
                  </div>
                  <div>
                    <dt>Network</dt>
                    <dd>Loopback only; external processing off</dd>
                  </div>
                  <div>
                    <dt>Telemetry</dt>
                    <dd>None</dd>
                  </div>
                  <div>
                    <dt>Manuscript edits</dt>
                    <dd>AI output is advisory; no automatic edits</dd>
                  </div>
                </dl>
                <h4>Capabilities</h4>
                {aiPermissions.map((permission) => (
                  <label className="checkbox-row" key={permission.capability}>
                    <input
                      type="checkbox"
                      checked={permission.allowed}
                      onChange={(event) =>
                        void setPermission(permission.capability, event.target.checked)
                      }
                    />
                    <span>{permission.capability.replaceAll('_', ' ')}</span>
                  </label>
                ))}
              </section>
              <section aria-label="Local AI assistant">
                <h3>Assistant preview</h3>
                <label className="field">
                  <span>Reader profile for context</span>
                  <select
                    value={aiProfileId}
                    onChange={(event) => setAiProfileId(event.target.value)}
                  >
                    {aiProfiles.map((profile) => (
                      <option key={profile.id} value={profile.id}>
                        {profile.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="field">
                  <span>Assistant task</span>
                  <select value={aiTask} onChange={(event) => setAiTask(event.target.value)}>
                    {['writing_analysis', 'continuity', 'summarization', 'research', 'extraction', 'classification'].map(
                      (task) => (
                        <option key={task} value={task}>
                          {task.replaceAll('_', ' ')}
                        </option>
                      ),
                    )}
                  </select>
                </label>
                <label className="field">
                  <span>Prompt</span>
                  <textarea
                    rows={3}
                    value={aiPrompt}
                    onChange={(event) => setAiPrompt(event.target.value)}
                    placeholder="Ask about the reader-visible context"
                  />
                </label>
                <div className="row-actions">
                  <button
                    type="button"
                    className="button button-small"
                    onClick={() => void runAssistant()}
                    disabled={aiBusy || aiProfileId === '' || aiPrompt.trim() === ''}
                  >
                    Run local assistant
                  </button>
                  <button
                    type="button"
                    className="button button-small button-quiet"
                    onClick={() => void runCheck()}
                    disabled={aiBusy || aiProfileId === ''}
                  >
                    Run continuity check
                  </button>
                  <button
                    type="button"
                    className="button button-small button-quiet"
                    onClick={() => void runLanguageCheck()}
                    disabled={aiBusy || aiProfileId === ''}
                  >
                    Run language check
                  </button>
                </div>
                <p className="hint">
                  Responses are advisory. Istorya never applies AI text to the manuscript.
                </p>
                {aiOutput ? (
                  <div className="alert alert-inline" role="status">
                    <pre className="ai-output">{aiOutput}</pre>
                    <p className="hint">Sources: {aiSources.join(', ')}</p>
                  </div>
                ) : null}
              </section>
              <section aria-label="AI job queue">
                <h3>Background checks</h3>
                <div className="row-actions">
                  <button
                    type="button"
                    className="button button-small button-quiet"
                    onClick={() => void queueJob('continuity')}
                    disabled={aiBusy || aiProfileId === ''}
                  >
                    Queue continuity check
                  </button>
                  <button
                    type="button"
                    className="button button-small button-quiet"
                    onClick={() => void queueJob('writing_analysis')}
                    disabled={aiBusy || aiProfileId === ''}
                  >
                    Queue language check
                  </button>
                  <button
                    type="button"
                    className="button button-small"
                    onClick={() => void processJobs()}
                    disabled={aiBusy}
                  >
                    Process queued jobs
                  </button>
                </div>
                {aiJobs.length === 0 ? (
                  <p className="hint">No queued jobs.</p>
                ) : (
                  <ul className="layout-list">
                    {aiJobs.map((job) => (
                      <li key={job.id}>
                        <span>
                          {job.task.replaceAll('_', ' ')} · {job.status}
                          {job.error ? ` · ${job.error}` : ''}
                        </span>
                        <span className="row-actions">
                          {job.status === 'queued' || job.status === 'running' ? (
                            <button
                              type="button"
                              className="button button-small button-quiet"
                              onClick={() => void cancelJob(job.id)}
                            >
                              Cancel
                            </button>
                          ) : null}
                          {job.status === 'failed' || job.status === 'cancelled' ? (
                            <button
                              type="button"
                              className="button button-small button-quiet"
                              onClick={() => void retryJob(job.id)}
                            >
                              Retry
                            </button>
                          ) : null}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
              <section aria-label="Findings Center">
                <h3>Findings</h3>
                {findings.length === 0 ? (
                  <p className="hint">No findings.</p>
                ) : (
                  <ul className="layout-list">
                    {findings.map((finding) => (
                      <li key={finding.id}>
                        <span>
                          <strong>{finding.title}</strong> · {finding.severity} ·{' '}
                          {finding.status}
                        </span>
                        <span className="row-actions">
                          {(['accepted', 'rejected', 'dismissed', 'postponed'] as const).map(
                            (status) => (
                              <button
                                key={status}
                                type="button"
                                className="button button-small button-quiet"
                                onClick={() => void setFindingStatus(finding.id, status)}
                              >
                                {status}
                              </button>
                            ),
                          )}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            </>
          ) : null}
        </section>

        <section aria-labelledby="settings-updates">
          <h2 id="settings-updates">Updates</h2>
          <p className="hint">
            Checks GitHub Releases for the selected channel. Installation always asks
            for confirmation; Istorya never installs an update in the background.
          </p>
          <label className="field">
            <span>Update channel</span>
            <select
              value={settings.updateChannel}
              onChange={(event) =>
                void update({ updateChannel: event.target.value as UpdateChannel })
              }
            >
              <option value="stable">Stable</option>
              <option value="beta">Beta</option>
              <option value="development">Development</option>
            </select>
          </label>
          <div className="row-actions">
            <button
              type="button"
              className="button button-small"
              onClick={() => void checkForUpdates()}
              disabled={updateBusy}
            >
              {updateBusy && !updateInfo ? 'Checking…' : 'Check for updates'}
            </button>
          </div>
          {updateMessage ? (
            <p className="hint" role="status">
              {updateMessage}
            </p>
          ) : null}
          {updateInfo ? (
            <div role="dialog" aria-label="Confirm update installation">
              <p>
                <strong>Istorya {updateInfo.version}</strong> is available. Current version:{' '}
                {updateInfo.currentVersion}.
              </p>
              {updateInfo.notes ? <p>{updateInfo.notes}</p> : null}
              {updateInfo.publishedAt ? (
                <p className="hint">
                  Published {new Date(updateInfo.publishedAt * 1000).toLocaleDateString()}
                </p>
              ) : null}
              <div className="row-actions">
                <button
                  type="button"
                  className="button"
                  onClick={() => void installUpdate()}
                  disabled={updateBusy}
                >
                  {updateBusy ? 'Installing…' : 'Download and install'}
                </button>
                <button
                  type="button"
                  className="button button-quiet"
                  onClick={() => {
                    setUpdateInfo(null);
                    setUpdateMessage('Update postponed. The current version is unchanged.');
                  }}
                  disabled={updateBusy}
                >
                  Not now
                </button>
              </div>
            </div>
          ) : null}
        </section>

        <section aria-labelledby="settings-diagnostics">
          <h2 id="settings-diagnostics">Local diagnostics</h2>
          <p className="hint">
            This report stays on the device. Nothing is uploaded automatically; copy it
            into a GitHub issue only if you choose to share it.
          </p>
          <pre className="diagnostic-report" aria-label="Diagnostic report">
            {diagnosticReport}
          </pre>
          <div className="row-actions">
            <button type="button" className="button button-small" onClick={() => void copyDiagnostics()}>
              {diagnosticsCopied ? 'Copied' : 'Copy report'}
            </button>
            <a
              className="button button-small button-quiet"
              href={`https://github.com/markusknave/istorya/issues/new?body=${encodeURIComponent(diagnosticReport)}`}
              target="_blank"
              rel="noreferrer"
            >
              Open GitHub issue
            </a>
          </div>
        </section>
      </main>
    </div>
  );
}
