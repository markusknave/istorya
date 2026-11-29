import { invoke } from '@tauri-apps/api/core';
import type {
  AiStatus,
  AppSettings,
  CreateProjectInput,
  DocumentPayload,
  IntegrityReport,
  ProjectSnapshot,
  ProjectSummary,
  RecoveryView,
  SettingsPatch,
  SearchResults,
  VersionInfo,
} from './types';

export interface IstoryaApi {
  getSettings(): Promise<AppSettings>;
  updateSettings(patch: SettingsPatch): Promise<AppSettings>;
  aiStatus(): Promise<AiStatus>;

  listProjects(): Promise<ProjectSummary[]>;
  createProject(input: CreateProjectInput): Promise<ProjectSnapshot>;
  openProject(path: string): Promise<ProjectSnapshot>;
  closeProject(): Promise<void>;
  checkIntegrity(): Promise<IntegrityReport>;

  readDocument(documentId: string): Promise<DocumentPayload>;
  searchProject(query: string, limit?: number): Promise<SearchResults>;
  saveDocument(documentId: string, content: string): Promise<DocumentPayload>;
  checkpointDocument(documentId: string, content: string): Promise<void>;

  listRecovery(): Promise<RecoveryView[]>;
  discardRecovery(documentId: string): Promise<void>;
  restoreRecovery(documentId: string): Promise<DocumentPayload>;

  listVersions(documentId: string): Promise<VersionInfo[]>;
  readVersion(documentId: string, versionId: string): Promise<string>;
  restoreVersion(documentId: string, versionId: string): Promise<DocumentPayload>;

  createBook(title: string): Promise<DocumentPayload>;
  createChapter(bookId: string, title: string): Promise<DocumentPayload>;
  createScene(chapterId: string, title: string): Promise<DocumentPayload>;
}

export function isTauri(): boolean {
  return (
    typeof window !== 'undefined' &&
    ('__TAURI_INTERNALS__' in window || '__TAURI__' in window)
  );
}

export const tauriApi: IstoryaApi = {
  getSettings: () => invoke<AppSettings>('get_settings'),
  updateSettings: (patch: SettingsPatch) =>
    invoke<AppSettings>('update_settings', { patch }),
  aiStatus: () => invoke<AiStatus>('ai_status'),

  listProjects: () => invoke<ProjectSummary[]>('list_projects'),
  createProject: (input: CreateProjectInput) =>
    invoke<ProjectSnapshot>('create_project', {
      root: input.root,
      title: input.title,
      author: input.author,
    }),
  openProject: (path: string) => invoke<ProjectSnapshot>('open_project', { path }),
  closeProject: () => invoke<void>('close_project'),
  checkIntegrity: () => invoke<IntegrityReport>('check_integrity'),

  readDocument: (documentId: string) =>
    invoke<DocumentPayload>('read_document', { documentId }),
  searchProject: (query: string, limit = 50) =>
    invoke<SearchResults>('search_project', { query, limit }),
  saveDocument: (documentId: string, content: string) =>
    invoke<DocumentPayload>('save_document', { documentId, content }),
  checkpointDocument: (documentId: string, content: string) =>
    invoke<void>('checkpoint_document', { documentId, content }),

  listRecovery: () => invoke<RecoveryView[]>('list_recovery'),
  discardRecovery: (documentId: string) =>
    invoke<void>('discard_recovery', { documentId }),
  restoreRecovery: (documentId: string) =>
    invoke<DocumentPayload>('restore_recovery', { documentId }),

  listVersions: (documentId: string) =>
    invoke<VersionInfo[]>('list_versions', { documentId }),
  readVersion: (documentId: string, versionId: string) =>
    invoke<string>('read_version', { documentId, versionId }),
  restoreVersion: (documentId: string, versionId: string) =>
    invoke<DocumentPayload>('restore_version', { documentId, versionId }),

  createBook: (title: string) => invoke<DocumentPayload>('create_book', { title }),
  createChapter: (bookId: string, title: string) =>
    invoke<DocumentPayload>('create_chapter', { bookId, title }),
  createScene: (chapterId: string, title: string) =>
    invoke<DocumentPayload>('create_scene', { chapterId, title }),
};
