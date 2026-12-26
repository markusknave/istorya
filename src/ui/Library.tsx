import { useEffect, useState } from 'react';
import { api } from '../platform/api';
import type { AppSettings, ConflictSummary, ProjectSummary } from '../platform/types';
import { messageOf, formatDate, slug } from './format';
import { PlusIcon } from './Icons';

interface Props {
  settings: AppSettings;
  onOpen: (path: string) => Promise<void>;
  onSettings: () => void;
  onReviewConflict: (path: string) => void;
}

export function Library({ settings, onOpen, onSettings, onReviewConflict }: Props) {
  const [projects, setProjects] = useState<ProjectSummary[]>([]);
  const [conflicts, setConflicts] = useState<ConflictSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [busy, setBusy] = useState(false);
  const [openPath, setOpenPath] = useState('');
  const [title, setTitle] = useState('');
  const [author, setAuthor] = useState('');
  const [folderOverride, setFolderOverride] = useState<string | null>(null);

  const conflictPaths = new Set(conflicts.map((conflict) => conflict.path));
  const visibleProjects = projects.filter((project) => !conflictPaths.has(project.path));
  const root = settings.projectRoot.replace(/\/$/, '');
  const suggestedFolder = `${root}/${slug(title)}`;
  const folder = folderOverride ?? suggestedFolder;

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const [list, conflictList] = await Promise.all([
          api.listProjects(),
          api.syncConflicts(),
        ]);
        if (!cancelled) {
          setProjects(list);
          setConflicts(conflictList);
        }
      } catch (err) {
        if (!cancelled) {
          setError(messageOf(err));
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

  async function open(path: string) {
    setBusy(true);
    setError(null);
    try {
      await onOpen(path);
    } catch (err) {
      setError(messageOf(err));
      setBusy(false);
    }
  }

  async function create() {
    if (title.trim() === '') {
      setError('Give the project a title.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const project = await api.createProject({ root: folder, title, author });
      await onOpen(project.projectPath);
      setCreating(false);
    } catch (err) {
      setError(messageOf(err));
      setBusy(false);
    }
  }

  async function openExisting() {
    if (openPath.trim() === '') {
      setError('Enter the folder of an existing project.');
      return;
    }
    await open(openPath.trim());
  }

  return (
    <div className="app-shell">
      <header className="appbar">
        <span className="brand">Istorya</span>
        <button type="button" className="button button-quiet" onClick={onSettings}>
          Settings
        </button>
      </header>

      <main className="library-main">
        <div className="library-head">
          <div>
            <h1>Projects</h1>
            <p className="subtitle">
              Stored in <span className="path">{settings.projectRoot}</span>
            </p>
          </div>
          <button
            type="button"
            className="button"
            onClick={() => setCreating((value) => !value)}
            aria-expanded={creating}
          >
            <PlusIcon />
            New project
          </button>
        </div>

        {error ? (
          <div className="alert" role="alert">
            {error}
          </div>
        ) : null}

        {conflicts.length > 0 ? (
          <section className="conflict-banner" aria-labelledby="conflict-banner-title">
            <div>
              <h2 id="conflict-banner-title">
                {conflicts.length} conflict{conflicts.length === 1 ? '' : 's'} to review
              </h2>
              <p>
                The desktop and this device changed the same project. Both copies are intact.
              </p>
            </div>
            <ul>
              {conflicts.map((conflict) => (
                <li key={conflict.path}>
                  <span>{conflict.title}</span>
                  <button
                    type="button"
                    className="button button-small"
                    onClick={() => onReviewConflict(conflict.path)}
                  >
                    Review conflict
                  </button>
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        <section className="open-project" aria-label="Open an existing project">
          <label className="field">
            <span>Open an existing project folder</span>
            <input
              type="text"
              value={openPath}
              onChange={(event) => setOpenPath(event.target.value)}
              placeholder="/home/you/Istorya/the-salt-road"
              spellCheck={false}
            />
          </label>
          <button
            type="button"
            className="button button-quiet"
            onClick={() => void openExisting()}
            disabled={busy}
          >
            Open project
          </button>
        </section>

        {creating ? (
          <section className="new-project" aria-labelledby="new-project-title">
            <h2 id="new-project-title">New project</h2>
            <div className="form-grid">
              <label className="field">
                <span>Title</span>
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
                <span>Author (optional)</span>
                <input
                  type="text"
                  value={author}
                  onChange={(event) => setAuthor(event.target.value)}
                />
              </label>
              <label className="field field-wide">
                <span>Folder</span>
                <input
                  type="text"
                  value={folder}
                  onChange={(event) => setFolderOverride(event.target.value)}
                  spellCheck={false}
                />
              </label>
            </div>
            <div className="row-actions">
              <button type="button" className="button button-quiet" onClick={() => setCreating(false)}>
                Cancel
              </button>
              <button type="button" className="button" onClick={() => void create()} disabled={busy}>
                {busy ? 'Creating project' : 'Create project'}
              </button>
            </div>
          </section>
        ) : null}

        {loading ? (
          <p role="status">Reading the library.</p>
        ) : visibleProjects.length === 0 ? (
          <section className="empty-state">
            <h2>{conflicts.length > 0 ? 'No other projects' : 'No projects here yet'}</h2>
            <p>
              {conflicts.length > 0
                ? 'Resolve the conflict above to return this project to the library.'
                : 'Create a project to get a book, a first chapter, and a place for wiki notes. Everything stays in the folder above.'}
            </p>
          </section>
        ) : (
          <ul className="project-list">
            {visibleProjects.map((project) => (
              <li key={project.id}>
                <button
                  type="button"
                  className="project-row"
                  onClick={() => void open(project.path)}
                  disabled={busy}
                >
                  <span className="project-title">{project.title}</span>
                  <span className="project-author">
                    {project.author === '' ? 'Unattributed' : project.author}
                  </span>
                  <span className="project-meta">
                    {project.wordCount.toLocaleString()} words
                    <span aria-hidden="true"> · </span>
                    {formatDate(project.updatedAt)}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </main>
    </div>
  );
}
