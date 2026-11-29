import type {
  AiStatus,
  AppSettings,
  BookNode,
  ChapterNode,
  CreateProjectInput,
  DocType,
  DocumentPayload,
  Manifest,
  ProjectSnapshot,
  ProjectSummary,
  RecoveryView,
  SceneNode,
  SearchHit,
  SearchResults,
  SettingsPatch,
  VersionInfo,
} from './types';
import type { IstoryaApi } from './ipc';

/**
 * Browser preview adapter. It exists so the interface can run and be tested
 * without the Tauri shell, and it persists to localStorage only. The desktop
 * build always uses the Rust core through the Tauri client.
 */

const STORAGE_KEY = 'istorya.browser.v1';
const SETTINGS_SCHEMA_VERSION = 1;

interface BrowserDoc {
  id: string;
  docType: DocType;
  title: string;
  order: number;
  status: string | null;
  createdAt: string;
  updatedAt: string;
  path: string;
  content: string;
}

interface BrowserChapter extends BrowserDoc {
  scenes: BrowserDoc[];
}

interface BrowserBook extends BrowserDoc {
  chapters: BrowserChapter[];
}

interface BrowserVersion {
  id: string;
  createdAt: string;
  content: string;
  wordCount: number;
}

interface BrowserRecovery {
  createdAt: string;
  content: string;
  baseHash: string;
}

interface BrowserProject {
  manifest: Manifest;
  books: BrowserBook[];
  versions: Record<string, BrowserVersion[]>;
  recovery: Record<string, BrowserRecovery>;
}

interface BrowserState {
  settings: AppSettings;
  projects: BrowserProject[];
  activePath: string | null;
}

function uuid(): string {
  return crypto.randomUUID();
}

function now(): string {
  return new Date().toISOString();
}

function words(content: string): number {
  return content.trim() === '' ? 0 : content.trim().split(/\s+/).length;
}

function chars(content: string): number {
  return [...content].length;
}

function hash(content: string): string {
  let value = 5381;
  for (let index = 0; index < content.length; index += 1) {
    value = (value * 33) ^ content.charCodeAt(index);
  }
  return (value >>> 0).toString(16);
}

function searchTokens(query: string): string[] {
  return query
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter((token) => token !== '')
    .slice(0, 8);
}

function makeSnippet(content: string, tokens: string[]): string {
  const collapsed = content.replace(/\s+/g, ' ').trim();
  if (collapsed === '') {
    return '';
  }
  const lower = collapsed.toLowerCase();
  let index = -1;
  for (const token of tokens) {
    const found = lower.indexOf(token);
    if (found >= 0 && (index < 0 || found < index)) {
      index = found;
    }
  }
  const start = index > 60 ? index - 60 : 0;
  const slice = collapsed.slice(start, start + 200);
  return `${start > 0 ? '…' : ''}${slice}${start + 200 < collapsed.length ? '…' : ''}`;
}

function defaultSettings(): AppSettings {
  return {
    schemaVersion: SETTINGS_SCHEMA_VERSION,
    onboardingComplete: false,
    theme: 'system',
    projectRoot: '/Istorya',
    aiConsent: 'unset',
    lowResourceMode: false,
    autosaveMs: 5000,
    reducedMotion: false,
  };
}

function defaultState(): BrowserState {
  return { settings: defaultSettings(), projects: [], activePath: null };
}

function loadState(): BrowserState {
  const raw = localStorage.getItem(STORAGE_KEY);
  if (!raw) {
    return defaultState();
  }
  try {
    const parsed = JSON.parse(raw) as Partial<BrowserState>;
    if (!parsed.settings || !Array.isArray(parsed.projects)) {
      return defaultState();
    }
    return {
      settings: { ...defaultSettings(), ...parsed.settings },
      projects: parsed.projects,
      activePath: parsed.activePath ?? null,
    };
  } catch {
    return defaultState();
  }
}

function saveState(state: BrowserState): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

function fail(message: string): never {
  throw new Error(message);
}

function activeProject(state: BrowserState): BrowserProject {
  if (!state.activePath) {
    fail('Open a project first.');
  }
  const project = state.projects.find((item) => item.manifest.project_id === state.activePath);
  if (!project) {
    fail('The open project is no longer available.');
  }
  return project;
}

function findProjectByPath(state: BrowserState, path: string): BrowserProject | undefined {
  return state.projects.find((item) => projectPath(item) === path);
}

function projectPath(project: BrowserProject): string {
  return project.manifest.paths.manuscript.replace(/\/manuscript$/, '');
}

function docPayload(doc: BrowserDoc): DocumentPayload {
  return {
    id: doc.id,
    docType: doc.docType,
    title: doc.title,
    order: doc.order,
    status: doc.status,
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
    path: doc.path,
    content: doc.content,
    wordCount: words(doc.content),
    charCount: chars(doc.content),
  };
}

function findDoc(
  project: BrowserProject,
  documentId: string,
): { doc: BrowserDoc; chapter: BrowserChapter } | null {
  for (const book of project.books) {
    if (book.id === documentId) {
      return { doc: book, chapter: book.chapters[0] ?? fail('Book has no chapters') };
    }
    for (const chapter of book.chapters) {
      if (chapter.id === documentId) {
        return { doc: chapter, chapter };
      }
      for (const scene of chapter.scenes) {
        if (scene.id === documentId) {
          return { doc: scene, chapter };
        }
      }
    }
  }
  return null;
}

function findBook(project: BrowserProject, bookId: string): BrowserBook {
  const book = project.books.find((item) => item.id === bookId);
  if (!book) {
    fail('Book not found.');
  }
  return book;
}

function findChapter(project: BrowserProject, chapterId: string): BrowserChapter {
  for (const book of project.books) {
    const chapter = book.chapters.find((item) => item.id === chapterId);
    if (chapter) {
      return chapter;
    }
  }
  fail('Chapter not found.');
}

function buildSnapshot(project: BrowserProject): ProjectSnapshot {
  const books: BookNode[] = [...project.books]
    .sort((a, b) => a.order - b.order)
    .map((book) => {
      const chapters: ChapterNode[] = [...book.chapters]
        .sort((a, b) => a.order - b.order)
        .map((chapter) => ({
          id: chapter.id,
          title: chapter.title,
          order: chapter.order,
          path: chapter.path,
          wordCount: words(chapter.content),
          scenes: [...chapter.scenes]
            .sort((a, b) => a.order - b.order)
            .map<SceneNode>((scene) => ({
              id: scene.id,
              title: scene.title,
              order: scene.order,
              path: scene.path,
              wordCount: words(scene.content),
            })),
        }));
      return {
        id: book.id,
        title: book.title,
        order: book.order,
        path: book.path,
        wordCount: 0,
        chapters,
      };
    });

  const totalWords = books.reduce(
    (sum, book) =>
      sum +
      book.chapters.reduce(
        (chapterSum, chapter) =>
          chapterSum + chapter.wordCount + chapter.scenes.reduce((sceneSum, scene) => sceneSum + scene.wordCount, 0),
        0,
      ),
    0,
  );

  const recovery: RecoveryView[] = Object.entries(project.recovery)
    .map(([documentId, entry]) => {
      const found = findDoc(project, documentId);
      if (!found || found.doc.content === entry.content) {
        return null;
      }
      return {
        documentId,
        title: found.doc.title,
        createdAt: entry.createdAt,
        content: entry.content,
        wordCount: words(entry.content),
      };
    })
    .filter((item): item is RecoveryView => item !== null)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  return {
    manifest: project.manifest,
    projectPath: projectPath(project),
    books,
    scanIssues: [],
    integrity: {
      ok: true,
      checkedAt: now(),
      issues: [],
      dbOk: true,
      schemaVersion: 1,
    },
    recovery,
    totalWords,
    schemaVersion: 1,
  };
}

function newManifest(title: string, author: string, root: string): Manifest {
  const timestamp = now();
  return {
    format: 'istorya-project',
    format_version: 1,
    project_id: uuid(),
    title,
    author,
    created_at: timestamp,
    updated_at: timestamp,
    minimum_app_version: '0.1.0',
    paths: {
      manuscript: `${root.replace(/\/$/, '')}/manuscript`,
      assets: `${root.replace(/\/$/, '')}/assets`,
      database: 'istorya.db',
    },
  };
}

let state: BrowserState | null = null;

function getState(): BrowserState {
  if (!state) {
    state = loadState();
  }
  return state;
}

function commit(): void {
  saveState(getState());
}

function persistSave(
  project: BrowserProject,
  doc: BrowserDoc,
  content: string,
  manual: boolean,
): DocumentPayload {
  const changed = doc.content !== content;
  doc.content = content;
  doc.updatedAt = now();
  if (changed) {
    const versions = project.versions[doc.id] ?? [];
    const newest = versions[0];
    const throttle = 60_000;
    if (
      manual ||
      !newest ||
      Date.now() - new Date(newest.createdAt).getTime() >= throttle
    ) {
      versions.unshift({
        id: uuid(),
        createdAt: now(),
        content,
        wordCount: words(content),
      });
    }
    project.versions[doc.id] = versions;
  }
  delete project.recovery[doc.id];
  project.manifest.updated_at = now();
  return docPayload(doc);
}

export const browserApi: IstoryaApi = {
  async getSettings() {
    return { ...getState().settings };
  },

  async updateSettings(patch: SettingsPatch) {
    const current = getState().settings;
    const merged: AppSettings = {
      ...current,
      ...(patch.onboardingComplete !== undefined
        ? { onboardingComplete: patch.onboardingComplete }
        : {}),
      ...(patch.theme !== undefined ? { theme: patch.theme } : {}),
      ...(patch.projectRoot !== undefined ? { projectRoot: patch.projectRoot } : {}),
      ...(patch.aiConsent !== undefined ? { aiConsent: patch.aiConsent } : {}),
      ...(patch.lowResourceMode !== undefined
        ? { lowResourceMode: patch.lowResourceMode }
        : {}),
      ...(patch.autosaveMs !== undefined ? { autosaveMs: patch.autosaveMs } : {}),
      ...(patch.reducedMotion !== undefined ? { reducedMotion: patch.reducedMotion } : {}),
    };
    merged.autosaveMs = Math.min(30_000, Math.max(1_000, merged.autosaveMs));
    if (merged.projectRoot.trim() === '') {
      fail('Project folder cannot be empty.');
    }
    getState().settings = merged;
    commit();
    return { ...merged };
  },

  async aiStatus(): Promise<AiStatus> {
    const consent = getState().settings.aiConsent;
    return { enabled: consent === 'enabled', consent };
  },

  async listProjects(): Promise<ProjectSummary[]> {
    return getState()
      .projects.map<ProjectSummary>((project) => ({
        id: project.manifest.project_id,
        title: project.manifest.title,
        author: project.manifest.author,
        path: projectPath(project),
        updatedAt: project.manifest.updated_at,
        wordCount: buildSnapshot(project).totalWords,
      }))
      .sort((a, b) => (b.updatedAt ?? '').localeCompare(a.updatedAt ?? ''));
  },

  async createProject(input: CreateProjectInput) {
    const current = getState();
    const root = input.root.trim().replace(/\/$/, '');
    if (root === '') {
      fail('Project folder cannot be empty.');
    }
    if (input.title.trim() === '') {
      fail('Project title cannot be empty.');
    }
    if (findProjectByPath(current, root)) {
      fail(`A project already exists at ${root}.`);
    }
    const bookId = uuid();
    const chapterId = uuid();
    const chapterPath = `${root}/manuscript/books/${bookId}/chapters/${chapterId}/chapter.md`;
    const project: BrowserProject = {
      manifest: newManifest(input.title.trim(), input.author.trim(), root),
      books: [
        {
          id: bookId,
          docType: 'book',
          title: 'Book One',
          order: 1,
          status: null,
          createdAt: now(),
          updatedAt: now(),
          path: `${root}/manuscript/books/${bookId}/book.md`,
          content: '',
          chapters: [
            {
              id: chapterId,
              docType: 'chapter',
              title: 'Chapter One',
              order: 1,
              status: null,
              createdAt: now(),
              updatedAt: now(),
              path: chapterPath,
              content: '',
              scenes: [],
            },
          ],
        },
      ],
      versions: {},
      recovery: {},
    };
    current.projects.push(project);
    current.activePath = project.manifest.project_id;
    commit();
    return buildSnapshot(project);
  },

  async openProject(path: string) {
    const current = getState();
    const project = findProjectByPath(current, path.trim().replace(/\/$/, ''));
    if (!project) {
      fail(`No project found at ${path}.`);
    }
    current.activePath = project.manifest.project_id;
    commit();
    return buildSnapshot(project);
  },

  async closeProject() {
    getState().activePath = null;
    commit();
  },

  async checkIntegrity() {
    const project = activeProject(getState());
    const report = buildSnapshot(project).integrity;
    commit();
    return report;
  },

  async readDocument(documentId: string) {
    const found = findDoc(activeProject(getState()), documentId);
    if (!found) {
      fail('Document not found.');
    }
    return docPayload(found.doc);
  },

  async searchProject(query: string, limit = 50): Promise<SearchResults> {
    const project = activeProject(getState());
    const tokens = searchTokens(query);
    if (tokens.length === 0) {
      return { query: query.trim(), total: 0, hits: [] };
    }

    const candidates: Array<{
      doc: BrowserDoc;
      bookId: string | null;
      chapterId: string | null;
    }> = [];
    for (const book of project.books) {
      candidates.push({ doc: book, bookId: book.id, chapterId: null });
      for (const chapter of book.chapters) {
        candidates.push({ doc: chapter, bookId: book.id, chapterId: chapter.id });
        for (const scene of chapter.scenes) {
          candidates.push({ doc: scene, bookId: book.id, chapterId: chapter.id });
        }
      }
    }

    const scored = candidates
      .map(({ doc, bookId, chapterId }) => {
        const title = doc.title.toLowerCase();
        const content = doc.content.toLowerCase();
        if (!tokens.every((token) => title.includes(token) || content.includes(token))) {
          return null;
        }
        const score = tokens.reduce(
          (sum, token) => sum + (title.includes(token) ? 2 : 0),
          0,
        );
        return {
          hit: {
            docId: doc.id,
            docType: doc.docType,
            title: doc.title,
            path: doc.path,
            snippet: makeSnippet(doc.content, tokens),
            wordCount: words(doc.content),
            updatedAt: doc.updatedAt,
            bookId,
            chapterId,
          } satisfies SearchHit,
          score,
        };
      })
      .filter((item): item is { hit: SearchHit; score: number } => item !== null)
      .sort((a, b) => b.score - a.score || b.hit.updatedAt.localeCompare(a.hit.updatedAt));

    const capped = Math.min(100, Math.max(1, limit));
    return {
      query: query.trim(),
      total: scored.length,
      hits: scored.slice(0, capped).map((item) => item.hit),
    };
  },

  async saveDocument(documentId: string, content: string) {
    const project = activeProject(getState());
    const found = findDoc(project, documentId);
    if (!found) {
      fail('Document not found.');
    }
    const payload = persistSave(project, found.doc, content, false);
    commit();
    return payload;
  },

  async checkpointDocument(documentId: string, content: string) {
    const project = activeProject(getState());
    const found = findDoc(project, documentId);
    if (!found) {
      fail('Document not found.');
    }
    if (found.doc.content === content) {
      delete project.recovery[documentId];
    } else {
      project.recovery[documentId] = {
        createdAt: now(),
        content,
        baseHash: hash(found.doc.content),
      };
    }
    commit();
  },

  async listRecovery() {
    const snapshot = buildSnapshot(activeProject(getState()));
    return snapshot.recovery;
  },

  async discardRecovery(documentId: string) {
    delete activeProject(getState()).recovery[documentId];
    commit();
  },

  async restoreRecovery(documentId: string) {
    const project = activeProject(getState());
    const entry = project.recovery[documentId];
    if (!entry) {
      fail('Recovery entry is gone.');
    }
    const found = findDoc(project, documentId);
    if (!found) {
      fail('Document not found.');
    }
    const payload = persistSave(project, found.doc, entry.content, true);
    delete project.recovery[documentId];
    commit();
    return payload;
  },

  async listVersions(documentId: string): Promise<VersionInfo[]> {
    const project = activeProject(getState());
    return (project.versions[documentId] ?? []).map((version) => ({
      id: version.id,
      documentId,
      createdAt: version.createdAt,
      wordCount: version.wordCount,
    }));
  },

  async readVersion(documentId: string, versionId: string) {
    const project = activeProject(getState());
    const version = (project.versions[documentId] ?? []).find((item) => item.id === versionId);
    if (!version) {
      fail('Version not found.');
    }
    return version.content;
  },

  async restoreVersion(documentId: string, versionId: string) {
    const project = activeProject(getState());
    const version = (project.versions[documentId] ?? []).find((item) => item.id === versionId);
    if (!version) {
      fail('Version not found.');
    }
    const found = findDoc(project, documentId);
    if (!found) {
      fail('Document not found.');
    }
    const payload = persistSave(project, found.doc, version.content, true);
    commit();
    return payload;
  },

  async createBook(title: string) {
    const project = activeProject(getState());
    const order = Math.max(0, ...project.books.map((book) => book.order)) + 1;
    const id = uuid();
    const book: BrowserBook = {
      id,
      docType: 'book',
      title: title.trim(),
      order,
      status: null,
      createdAt: now(),
      updatedAt: now(),
      path: `${projectPath(project)}/manuscript/books/${id}/book.md`,
      content: '',
      chapters: [],
    };
    if (book.title === '') {
      fail('Title cannot be empty.');
    }
    project.books.push(book);
    commit();
    return docPayload(book);
  },

  async createChapter(bookId: string, title: string) {
    const project = activeProject(getState());
    const book = findBook(project, bookId);
    const order = Math.max(0, ...book.chapters.map((chapter) => chapter.order)) + 1;
    const id = uuid();
    const path = `${projectPath(project)}/manuscript/books/${bookId}/chapters/${id}/chapter.md`;
    const chapter: BrowserChapter = {
      id,
      docType: 'chapter',
      title: title.trim(),
      order,
      status: null,
      createdAt: now(),
      updatedAt: now(),
      path,
      content: '',
      scenes: [],
    };
    if (chapter.title === '') {
      fail('Title cannot be empty.');
    }
    book.chapters.push(chapter);
    commit();
    return docPayload(chapter);
  },

  async createScene(chapterId: string, title: string) {
    const project = activeProject(getState());
    const chapter = findChapter(project, chapterId);
    const order = Math.max(0, ...chapter.scenes.map((scene) => scene.order)) + 1;
    const id = uuid();
    const scene: BrowserDoc = {
      id,
      docType: 'scene',
      title: title.trim(),
      order,
      status: null,
      createdAt: now(),
      updatedAt: now(),
      path: `${chapter.path.replace(/\/chapter\.md$/, '')}/scenes/${id}.md`,
      content: '',
    };
    if (scene.title === '') {
      fail('Title cannot be empty.');
    }
    chapter.scenes.push(scene);
    commit();
    return docPayload(scene);
  },
};
