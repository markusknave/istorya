import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../platform/api';
import type {
  AppSettings,
  DocumentPayload,
  ProjectSnapshot,
  RecoveryView,
  SearchResults,
  VersionInfo,
} from '../platform/types';
import { formatDate, messageOf } from './format';
import {
  ArrowLeftIcon,
  BookIcon,
  ChapterIcon,
  GearIcon,
  HistoryIcon,
  PlusIcon,
  SceneIcon,
  SearchIcon,
  WarningIcon,
} from './Icons';

interface Props {
  snapshot: ProjectSnapshot;
  settings: AppSettings;
  onSnapshotChange: (snapshot: ProjectSnapshot) => void;
  onBack: () => void;
  onOpenSettings: () => void;
}

type SaveState = 'saved' | 'dirty' | 'saving' | 'error';

function countWords(text: string): number {
  return text.trim() === '' ? 0 : text.trim().split(/\s+/).length;
}

function withWordCount(
  snapshot: ProjectSnapshot,
  documentId: string,
  wordCount: number,
): ProjectSnapshot {
  let totalWords = 0;
  const books = snapshot.books.map((book) => {
    const chapters = book.chapters.map((chapter) => {
      const scenes = chapter.scenes.map((scene) =>
        scene.id === documentId ? { ...scene, wordCount } : scene,
      );
      const chapterWords = chapter.id === documentId ? wordCount : chapter.wordCount;
      totalWords += chapterWords + scenes.reduce((sum, scene) => sum + scene.wordCount, 0);
      return { ...chapter, wordCount: chapterWords, scenes };
    });
    return { ...book, chapters };
  });
  return { ...snapshot, books, totalWords };
}

export function Workspace({
  snapshot,
  settings,
  onSnapshotChange,
  onBack,
  onOpenSettings,
}: Props) {
  const [doc, setDoc] = useState<DocumentPayload | null>(null);
  const [content, setContent] = useState('');
  const [saveState, setSaveState] = useState<SaveState>('saved');
  const [message, setMessage] = useState<string | null>(null);
  const [versionsOpen, setVersionsOpen] = useState(false);
  const [versions, setVersions] = useState<VersionInfo[]>([]);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<SearchResults | null>(null);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [creating, setCreating] = useState<{
    kind: 'book' | 'chapter' | 'scene';
    parentId: string;
  } | null>(null);
  const [newTitle, setNewTitle] = useState('');
  const [busy, setBusy] = useState(false);

  const snapshotRef = useRef(snapshot);
  const docRef = useRef<DocumentPayload | null>(null);
  const contentRef = useRef('');

  useEffect(() => {
    snapshotRef.current = snapshot;
  }, [snapshot]);

  const saveNow = useCallback(async () => {
    const current = docRef.current;
    if (!current) {
      return;
    }
    const text = contentRef.current;
    if (text === current.content) {
      setSaveState('saved');
      return;
    }
    setSaveState('saving');
    try {
      const saved = await api.saveDocument(current.id, text);
      docRef.current = saved;
      setDoc(saved);
      setSaveState(contentRef.current === saved.content ? 'saved' : 'dirty');
      onSnapshotChange(withWordCount(snapshotRef.current, saved.id, saved.wordCount));
    } catch (error) {
      setSaveState('error');
      setMessage(messageOf(error));
    }
  }, [onSnapshotChange]);

  const selectDocument = useCallback(
    async (documentId: string) => {
      const current = docRef.current;
      if (current && contentRef.current !== current.content) {
        await saveNow();
      }
      try {
        const next = await api.readDocument(documentId);
        docRef.current = next;
        contentRef.current = next.content;
        setDoc(next);
        setContent(next.content);
        setSaveState('saved');
        setVersionsOpen(false);
        setMessage(null);
      } catch (error) {
        setMessage(messageOf(error));
      }
    },
    [saveNow],
  );

  const firstChapter = snapshot.books.flatMap((book) => book.chapters)[0];

  useEffect(() => {
    if (!docRef.current && firstChapter) {
      void selectDocument(firstChapter.id);
    }
  }, [firstChapter, selectDocument]);

  useEffect(() => {
    if (!doc) {
      return;
    }
    if (content === doc.content) {
      setSaveState('saved');
      return;
    }
    setSaveState('dirty');
    const timer = window.setTimeout(() => {
      void saveNow();
    }, settings.autosaveMs);
    return () => window.clearTimeout(timer);
  }, [content, doc, settings.autosaveMs, saveNow]);

  useEffect(() => {
    if (!doc || content === doc.content) {
      return;
    }
    const timer = window.setTimeout(() => {
      void api.checkpointDocument(doc.id, content).catch(() => undefined);
    }, 1500);
    return () => window.clearTimeout(timer);
  }, [content, doc]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 's') {
        event.preventDefault();
        void saveNow();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [saveNow]);

  useEffect(() => {
    return () => {
      const current = docRef.current;
      if (current && contentRef.current !== current.content) {
        void api.saveDocument(current.id, contentRef.current).catch(() => undefined);
      }
    };
  }, []);

  useEffect(() => {
    if (!versionsOpen || !doc) {
      return;
    }
    let cancelled = false;
    void (async () => {
      try {
        const list = await api.listVersions(doc.id);
        if (!cancelled) {
          setVersions(list);
        }
      } catch (error) {
        if (!cancelled) {
          setMessage(messageOf(error));
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [versionsOpen, doc]);

  useEffect(() => {
    let active = true;
    if (!searchOpen || searchQuery.trim() === '') {
      setSearchResults(null);
      setSearching(false);
      setSearchError(null);
      return () => {
        active = false;
      };
    }
    setSearching(true);
    const timer = window.setTimeout(() => {
      void api
        .searchProject(searchQuery.trim(), 30)
        .then((results) => {
          if (active) {
            setSearchResults(results);
            setSearchError(null);
          }
        })
        .catch((error) => {
          if (active) {
            setSearchResults(null);
            setSearchError(messageOf(error));
          }
        })
        .finally(() => {
          if (active) {
            setSearching(false);
          }
        });
    }, 180);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [searchOpen, searchQuery]);

  function closeSearch() {
    setSearchOpen(false);
    setSearchQuery('');
    setSearchResults(null);
    setSearchError(null);
  }

  async function openSearchHit(documentId: string) {
    await selectDocument(documentId);
    closeSearch();
  }

  function changeContent(value: string) {
    contentRef.current = value;
    setContent(value);
  }

  async function refreshSnapshot(selectId?: string) {
    const refreshed = await api.openProject(snapshotRef.current.projectPath);
    onSnapshotChange(refreshed);
    if (selectId) {
      await selectDocument(selectId);
    }
  }

  async function submitCreate() {
    if (!creating || newTitle.trim() === '') {
      return;
    }
    setBusy(true);
    setMessage(null);
    try {
      const created =
        creating.kind === 'book'
          ? await api.createBook(newTitle)
          : creating.kind === 'chapter'
            ? await api.createChapter(creating.parentId, newTitle)
            : await api.createScene(creating.parentId, newTitle);
      setCreating(null);
      setNewTitle('');
      await refreshSnapshot(created.id);
    } catch (error) {
      setMessage(messageOf(error));
    } finally {
      setBusy(false);
    }
  }

  async function restoreRecovery(entry: RecoveryView) {
    try {
      const restored = await api.restoreRecovery(entry.documentId);
      onSnapshotChange({
        ...snapshotRef.current,
        recovery: snapshotRef.current.recovery.filter(
          (item) => item.documentId !== entry.documentId,
        ),
      });
      if (docRef.current?.id === entry.documentId) {
        docRef.current = restored;
        contentRef.current = restored.content;
        setDoc(restored);
        setContent(restored.content);
        setSaveState('saved');
      }
      setMessage('Recovered draft restored.');
    } catch (error) {
      setMessage(messageOf(error));
    }
  }

  async function discardRecovery(entry: RecoveryView) {
    try {
      await api.discardRecovery(entry.documentId);
      onSnapshotChange({
        ...snapshotRef.current,
        recovery: snapshotRef.current.recovery.filter(
          (item) => item.documentId !== entry.documentId,
        ),
      });
    } catch (error) {
      setMessage(messageOf(error));
    }
  }

  async function restoreVersion(version: VersionInfo) {
    if (!doc) {
      return;
    }
    try {
      const restored = await api.restoreVersion(doc.id, version.id);
      docRef.current = restored;
      contentRef.current = restored.content;
      setDoc(restored);
      setContent(restored.content);
      setSaveState('saved');
      const list = await api.listVersions(doc.id);
      setVersions(list);
      setMessage(`Restored the version from ${formatDate(version.createdAt)}.`);
    } catch (error) {
      setMessage(messageOf(error));
    }
  }

  const liveWords = countWords(content);
  const saveLabel =
    saveState === 'saving'
      ? 'Saving'
      : saveState === 'dirty'
        ? 'Unsaved changes'
        : saveState === 'error'
          ? 'Save failed'
          : 'Saved';

  return (
    <div className="app-shell workspace-shell">
      <header className="appbar">
        <button type="button" className="button button-quiet" onClick={onBack}>
          <ArrowLeftIcon />
          Library
        </button>
        <div className="appbar-project">
          <strong>{snapshot.manifest.title}</strong>
          <span>{snapshot.totalWords.toLocaleString()} words</span>
        </div>
        <div className="appbar-actions">
          <span
            className={`save-state save-${saveState}`}
            role="status"
            aria-live="polite"
            data-testid="save-state"
          >
            {saveLabel}
          </span>
          <button
            type="button"
            className="button button-quiet"
            onClick={onOpenSettings}
            aria-label="Open settings"
          >
            <GearIcon />
          </button>
        </div>
      </header>

      {snapshot.recovery.length > 0 ? (
        <div className="recovery" role="status">
          <WarningIcon />
          <div className="recovery-body">
            <strong>Unsaved draft recovered</strong>
            {snapshot.recovery.map((entry) => (
              <div key={entry.documentId} className="recovery-row">
                <span>
                  {entry.title} · {formatDate(entry.createdAt)} · {entry.wordCount} words
                </span>
                <span className="recovery-actions">
                  <button
                    type="button"
                    className="button button-small"
                    onClick={() => void restoreRecovery(entry)}
                  >
                    Restore draft
                  </button>
                  <button
                    type="button"
                    className="button button-small button-quiet"
                    onClick={() => void discardRecovery(entry)}
                  >
                    Discard
                  </button>
                </span>
              </div>
            ))}
          </div>
        </div>
      ) : null}

      {message ? (
        <div className="alert alert-inline" role="status">
          <span>{message}</span>
          <button
            type="button"
            className="button button-small button-quiet"
            onClick={() => setMessage(null)}
          >
            Dismiss
          </button>
        </div>
      ) : null}

      {!snapshot.integrity.ok ? (
        <div className="alert alert-inline" role="alert">
          <WarningIcon />
          <span>
            Integrity check found {snapshot.integrity.issues.length} issue(s). Open the library
            and back up this project before editing further.
          </span>
        </div>
      ) : null}

      <div className="panels">
        <nav className="binder" aria-label="Manuscript">
          <div className="panel-head">
            <h2>Manuscript</h2>
            <div className="panel-actions">
              <button
                type="button"
                className="icon-button"
                aria-label="Search manuscript"
                title="Search manuscript"
                aria-pressed={searchOpen}
                onClick={() => {
                  if (searchOpen) {
                    closeSearch();
                  } else {
                    setCreating(null);
                    setSearchOpen(true);
                  }
                }}
              >
                <SearchIcon />
              </button>
              <button
                type="button"
                className="icon-button"
                aria-label="New book"
                title="New book"
                onClick={() => {
                  setCreating({ kind: 'book', parentId: '' });
                  setNewTitle('');
                }}
              >
                <PlusIcon />
              </button>
            </div>
          </div>

          {searchOpen ? (
            <div className="search-panel">
              <label className="field">
                <span>Search manuscript text</span>
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(event) => setSearchQuery(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === 'Escape') {
                      closeSearch();
                    }
                  }}
                  placeholder="Search chapters and scenes"
                  autoFocus
                />
              </label>
              <div className="search-status" role="status" aria-live="polite">
                {searching
                  ? 'Searching'
                  : searchResults
                    ? `${searchResults.total} ${searchResults.total === 1 ? 'result' : 'results'}`
                    : ''}
              </div>
              {searchError ? (
                <div className="alert" role="alert">
                  {searchError}
                </div>
              ) : null}
              {!searching &&
              searchResults &&
              searchResults.hits.length === 0 &&
              searchQuery.trim() !== '' ? (
                <p className="binder-empty">No matches in this project.</p>
              ) : null}
              <ul className="search-results">
                {searchResults?.hits.map((hit) => (
                  <li key={hit.docId}>
                    <button
                      type="button"
                      className="search-hit"
                      onClick={() => void openSearchHit(hit.docId)}
                    >
                      <span className="search-hit-head">
                        <span className="search-hit-title">{hit.title}</span>
                        <span className="search-type">{hit.docType}</span>
                      </span>
                      {hit.snippet ? (
                        <span className="search-snippet">{hit.snippet}</span>
                      ) : null}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          {!searchOpen ? (
            <>
          {creating?.kind === 'book' ? (
            <div className="create-form">
              <label className="field">
                <span>Book title</span>
                <input
                  type="text"
                  value={newTitle}
                  onChange={(event) => setNewTitle(event.target.value)}
                  autoFocus
                />
              </label>
              <div className="row-actions">
                <button type="button" className="button button-small button-quiet" onClick={() => setCreating(null)}>
                  Cancel
                </button>
                <button
                  type="button"
                  className="button button-small"
                  onClick={() => void submitCreate()}
                  disabled={busy || newTitle.trim() === ''}
                >
                  Add book
                </button>
              </div>
            </div>
          ) : null}

          {snapshot.books.length === 0 ? (
            <p className="binder-empty">No books yet. Add one to start writing.</p>
          ) : null}

          {snapshot.books.map((book) => (
            <section key={book.id} className="binder-book">
              <div className="binder-book-head">
                <span className="binder-label">
                  <BookIcon />
                  {book.title}
                </span>
                <button
                  type="button"
                  className="icon-button"
                  aria-label={`Add chapter to ${book.title}`}
                  title="Add chapter"
                  onClick={() => {
                    setCreating({ kind: 'chapter', parentId: book.id });
                    setNewTitle('');
                  }}
                >
                  <PlusIcon />
                </button>
              </div>

              {creating?.kind === 'chapter' && creating.parentId === book.id ? (
                <div className="create-form">
                  <label className="field">
                    <span>Chapter title</span>
                    <input
                      type="text"
                      value={newTitle}
                      onChange={(event) => setNewTitle(event.target.value)}
                      autoFocus
                    />
                  </label>
                  <div className="row-actions">
                    <button type="button" className="button button-small button-quiet" onClick={() => setCreating(null)}>
                      Cancel
                    </button>
                    <button
                      type="button"
                      className="button button-small"
                      onClick={() => void submitCreate()}
                      disabled={busy || newTitle.trim() === ''}
                    >
                      Add chapter
                    </button>
                  </div>
                </div>
              ) : null}

              {book.chapters.length === 0 ? (
                <p className="binder-empty">No chapters in this book.</p>
              ) : null}

              {book.chapters.map((chapter) => (
                <div key={chapter.id} className="binder-chapter">
                  <div className="binder-row">
                    <button
                      type="button"
                      className={`doc-button ${doc?.id === chapter.id ? 'is-selected' : ''}`}
                      onClick={() => void selectDocument(chapter.id)}
                      aria-current={doc?.id === chapter.id ? 'true' : undefined}
                    >
                      <ChapterIcon />
                      <span>{chapter.title}</span>
                      <span className="doc-words">{chapter.wordCount}</span>
                    </button>
                    <button
                      type="button"
                      className="icon-button"
                      aria-label={`Add scene to ${chapter.title}`}
                      title="Add scene"
                      onClick={() => {
                        setCreating({ kind: 'scene', parentId: chapter.id });
                        setNewTitle('');
                      }}
                    >
                      <PlusIcon />
                    </button>
                  </div>

                  {creating?.kind === 'scene' && creating.parentId === chapter.id ? (
                    <div className="create-form">
                      <label className="field">
                        <span>Scene title</span>
                        <input
                          type="text"
                          value={newTitle}
                          onChange={(event) => setNewTitle(event.target.value)}
                          autoFocus
                        />
                      </label>
                      <div className="row-actions">
                        <button type="button" className="button button-small button-quiet" onClick={() => setCreating(null)}>
                          Cancel
                        </button>
                        <button
                          type="button"
                          className="button button-small"
                          onClick={() => void submitCreate()}
                          disabled={busy || newTitle.trim() === ''}
                        >
                          Add scene
                        </button>
                      </div>
                    </div>
                  ) : null}

                  {chapter.scenes.map((scene) => (
                    <button
                      key={scene.id}
                      type="button"
                      className={`doc-button doc-scene ${doc?.id === scene.id ? 'is-selected' : ''}`}
                      onClick={() => void selectDocument(scene.id)}
                      aria-current={doc?.id === scene.id ? 'true' : undefined}
                    >
                      <SceneIcon />
                      <span>{scene.title}</span>
                      <span className="doc-words">{scene.wordCount}</span>
                    </button>
                  ))}
                </div>
              ))}
            </section>
          ))}
            </>
          ) : null}
        </nav>

        <main className="editor-pane" aria-label="Writing surface">
          <div className="editor-head">
            <h2>{doc ? doc.title : 'No document open'}</h2>
            <span className="editor-meta">
              {liveWords.toLocaleString()} words
              <span aria-hidden="true"> · </span>
              {Math.max(1, Math.round(liveWords / 230))} min read
            </span>
          </div>
          {doc ? (
            <textarea
              className="writing-surface"
              aria-label="Manuscript text"
              value={content}
              onChange={(event) => changeContent(event.target.value)}
              placeholder="Start writing."
              spellCheck
            />
          ) : (
            <div className="editor-empty">
              <p>Create a chapter in the binder to begin.</p>
            </div>
          )}
          <div className="editor-foot">
            <span>Markdown is the storage format. Rich text arrives in the next phase.</span>
            <span>{doc ? `${doc.charCount.toLocaleString()} characters saved` : ''}</span>
          </div>
        </main>

        <aside className="inspector" aria-label="Inspector">
          <div className="panel-head">
            <h2>Inspector</h2>
          </div>
          {doc ? (
            <>
              <dl className="detail-list">
                <div>
                  <dt>Type</dt>
                  <dd>{doc.docType}</dd>
                </div>
                <div>
                  <dt>Words</dt>
                  <dd>{doc.wordCount.toLocaleString()}</dd>
                </div>
                <div>
                  <dt>Characters</dt>
                  <dd>{doc.charCount.toLocaleString()}</dd>
                </div>
                <div>
                  <dt>Last saved</dt>
                  <dd>{formatDate(doc.updatedAt)}</dd>
                </div>
              </dl>
              <p className="hint path-hint">{doc.path}</p>

              <button
                type="button"
                className="button button-quiet history-toggle"
                onClick={() => setVersionsOpen((value) => !value)}
                aria-expanded={versionsOpen}
              >
                <HistoryIcon />
                Version history
              </button>

              {versionsOpen ? (
                <ul className="version-list">
                  {versions.length === 0 ? <li className="hint">No saved versions yet.</li> : null}
                  {versions.map((version) => (
                    <li key={version.id}>
                      <span>
                        {formatDate(version.createdAt)}
                        <span className="hint"> · {version.wordCount} words</span>
                      </span>
                      <button
                        type="button"
                        className="button button-small button-quiet"
                        onClick={() => void restoreVersion(version)}
                      >
                        Restore
                      </button>
                    </li>
                  ))}
                </ul>
              ) : null}
            </>
          ) : (
            <p className="hint">Select a chapter or scene.</p>
          )}

          {snapshot.scanIssues.length > 0 ? (
            <section className="inspector-issues">
              <h3>Project notes</h3>
              <ul>
                {snapshot.scanIssues.slice(0, 5).map((issue) => (
                  <li key={`${issue.path}-${issue.message}`}>{issue.message}</li>
                ))}
              </ul>
            </section>
          ) : null}
        </aside>
      </div>
    </div>
  );
}
