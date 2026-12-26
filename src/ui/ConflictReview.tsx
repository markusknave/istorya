import { useEffect, useState } from 'react';
import { api } from '../platform/api';
import type { ConflictDocumentView, ConflictReviewView } from '../platform/types';
import { messageOf } from './format';
import { ArrowLeftIcon } from './Icons';

interface Props {
  path: string;
  onBack: () => void;
}

export function ConflictReview({ path, onBack }: Props) {
  const [review, setReview] = useState<ConflictReviewView | null>(null);
  const [selectedId, setSelectedId] = useState('');
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [sources, setSources] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const loaded = await api.syncConflictReview(path);
        if (cancelled) {
          return;
        }
        setReview(loaded);
        setSelectedId(loaded.documents[0]?.id ?? '');
        setDrafts(
          Object.fromEntries(
            loaded.documents.map((document) => [document.id, document.local ?? document.remote ?? '']),
          ),
        );
        setSources(
          Object.fromEntries(loaded.documents.map((document) => [document.id, 'local'])),
        );
      } catch (failure) {
        if (!cancelled) {
          setError(messageOf(failure));
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [path]);

  const selected = review?.documents.find((document) => document.id === selectedId) ?? null;

  function useLocal(document: ConflictDocumentView) {
    setDrafts((current) => ({ ...current, [document.id]: document.local ?? '' }));
    setSources((current) => ({ ...current, [document.id]: 'local' }));
  }

  function useRemote(document: ConflictDocumentView) {
    setDrafts((current) => ({ ...current, [document.id]: document.remote ?? '' }));
    setSources((current) => ({ ...current, [document.id]: 'remote' }));
  }

  async function save(removeCopy: boolean) {
    if (!review) {
      return;
    }
    if (
      removeCopy &&
      !window.confirm(
        'Save the merged text and remove the desktop conflict copy? The local project keeps the previous synchronization backup.',
      )
    ) {
      return;
    }
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      const report = await api.syncResolveConflict(
        path,
        review.documents.map((document) => ({
          documentId: document.id,
          content: drafts[document.id] ?? document.local ?? document.remote ?? '',
          source: sources[document.id] ?? 'merge',
        })),
        removeCopy,
      );
      setMessage(
        `${report.resolvedDocuments} document${report.resolvedDocuments === 1 ? '' : 's'} resolved.${report.removed ? ' The desktop copy was removed.' : ' The desktop copy is still available for review.'}`,
      );
      if (report.removed) {
        onBack();
      }
    } catch (failure) {
      setError(messageOf(failure));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="app-shell">
      <header className="appbar">
        <button type="button" className="button button-quiet" onClick={onBack}>
          <ArrowLeftIcon />
          Back
        </button>
        <span className="appbar-title">Resolve conflict</span>
        <span className="save-indicator" role="status" aria-live="polite">
          {message ?? ''}
        </span>
      </header>

      <main className="conflict-main">
        {error ? (
          <div className="alert" role="alert">
            {error}
          </div>
        ) : null}

        {!review ? (
          <p role="status">Reading both copies.</p>
        ) : (
          <>
            <div className="conflict-intro">
              <div>
                <h1>{review.title}</h1>
                <p className="subtitle">
                  Local copy <span className="path">{review.sourcePath}</span>
                </p>
              </div>
              <div className="conflict-actions">
                <button
                  type="button"
                  className="button button-quiet"
                  onClick={() => void save(false)}
                  disabled={busy}
                >
                  Save and keep copy
                </button>
                <button
                  type="button"
                  className="button"
                  onClick={() => void save(true)}
                  disabled={busy}
                >
                  Save and remove copy
                </button>
              </div>
            </div>

            <p className="hint">
              Both projects changed. Choose the local text, the desktop text, or edit the merge
              box. The local project is rewritten only when you save.
            </p>
            {review.localOnlyDocuments > 0 || review.remoteOnlyDocuments > 0 ? (
              <p className="hint">
                {review.localOnlyDocuments} document
                {review.localOnlyDocuments === 1 ? '' : 's'} exist only in the local copy and{' '}
                {review.remoteOnlyDocuments} only in the desktop copy. Documents present on one
                side only are not merged here.
              </p>
            ) : null}

            {review.documents.length === 0 ? (
              <section className="empty-state">
                <h2>No shared documents to compare</h2>
                <p>
                  These copies have no manuscript documents with the same identity. Open one
                  project from the library and copy what you need.
                </p>
              </section>
            ) : (
              <div className="conflict-layout">
                <nav className="conflict-list" aria-label="Conflicted documents">
                  {review.documents.map((document) => (
                    <button
                      key={document.id}
                      type="button"
                      className={`conflict-doc${document.id === selectedId ? ' is-selected' : ''}`}
                      onClick={() => setSelectedId(document.id)}
                    >
                      <span>{document.title}</span>
                      <small>
                        {document.kind} ·{' '}
                        {document.local === document.remote ? 'same text' : 'changed'}
                      </small>
                    </button>
                  ))}
                </nav>

                {selected ? (
                  <section className="conflict-workspace" aria-label={`Compare ${selected.title}`}>
                    <div className="conflict-doc-head">
                      <h2>{selected.title}</h2>
                      <div className="conflict-actions">
                        <button
                          type="button"
                          className="button button-small"
                          onClick={() => useLocal(selected)}
                          disabled={busy}
                        >
                          Use local
                        </button>
                        <button
                          type="button"
                          className="button button-small"
                          onClick={() => useRemote(selected)}
                          disabled={busy || selected.remote === null}
                        >
                          Use desktop
                        </button>
                      </div>
                    </div>

                    <div className="conflict-panes">
                      <div className="conflict-pane">
                        <h3>Local</h3>
                        <pre className="conflict-pre">{selected.local}</pre>
                      </div>
                      <div className="conflict-pane">
                        <h3>Desktop</h3>
                        <pre className="conflict-pre">{selected.remote}</pre>
                      </div>
                    </div>

                    <label className="field">
                      <span>Merged result</span>
                      <textarea
                        className="conflict-merge"
                        value={drafts[selected.id] ?? ''}
                        onChange={(event) => {
                          setDrafts((current) => ({
                            ...current,
                            [selected.id]: event.target.value,
                          }));
                          setSources((current) => ({ ...current, [selected.id]: 'merge' }));
                        }}
                        spellCheck={false}
                      />
                    </label>
                  </section>
                ) : null}
              </div>
            )}
          </>
        )}
      </main>
    </div>
  );
}
