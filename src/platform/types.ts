export type Theme = 'light' | 'dark' | 'system';
export type AiConsent = 'unset' | 'enabled' | 'disabled';
export type DocType = 'book' | 'chapter' | 'scene';

export interface AppSettings {
  schemaVersion: number;
  onboardingComplete: boolean;
  theme: Theme;
  projectRoot: string;
  aiConsent: AiConsent;
  lowResourceMode: boolean;
  autosaveMs: number;
  reducedMotion: boolean;
}

export interface SettingsPatch {
  onboardingComplete?: boolean;
  theme?: Theme;
  projectRoot?: string;
  aiConsent?: AiConsent;
  lowResourceMode?: boolean;
  autosaveMs?: number;
  reducedMotion?: boolean;
}

export interface AiStatus {
  enabled: boolean;
  consent: AiConsent;
}

export interface ProjectPaths {
  manuscript: string;
  assets: string;
  database: string;
}

export interface Manifest {
  format: string;
  format_version: number;
  project_id: string;
  title: string;
  author: string;
  created_at: string;
  updated_at: string;
  minimum_app_version: string;
  paths: ProjectPaths;
}

export interface DocumentPayload {
  id: string;
  docType: DocType;
  title: string;
  order: number;
  status: string | null;
  createdAt: string;
  updatedAt: string;
  path: string;
  content: string;
  wordCount: number;
  charCount: number;
}

export interface SceneNode {
  id: string;
  title: string;
  order: number;
  path: string;
  wordCount: number;
}

export interface ChapterNode {
  id: string;
  title: string;
  order: number;
  path: string;
  wordCount: number;
  scenes: SceneNode[];
}

export interface BookNode {
  id: string;
  title: string;
  order: number;
  path: string;
  wordCount: number;
  chapters: ChapterNode[];
}

export interface ScanIssue {
  path: string;
  message: string;
}

export interface IntegrityIssue {
  severity: 'info' | 'warning' | 'error' | string;
  code: string;
  message: string;
  path: string | null;
}

export interface IntegrityReport {
  ok: boolean;
  checkedAt: string;
  issues: IntegrityIssue[];
  dbOk: boolean;
  schemaVersion: number;
}

export interface RecoveryView {
  documentId: string;
  title: string;
  createdAt: string;
  content: string;
  wordCount: number;
}

export interface ProjectSnapshot {
  manifest: Manifest;
  projectPath: string;
  books: BookNode[];
  scanIssues: ScanIssue[];
  integrity: IntegrityReport;
  recovery: RecoveryView[];
  totalWords: number;
  schemaVersion: number;
}

export interface ProjectSummary {
  id: string;
  title: string;
  author: string;
  path: string;
  updatedAt: string | null;
  wordCount: number;
}

export interface VersionInfo {
  id: string;
  documentId: string;
  createdAt: string;
  wordCount: number;
}

export interface SearchHit {
  docId: string;
  docType: DocType;
  title: string;
  path: string;
  snippet: string;
  wordCount: number;
  updatedAt: string;
  bookId: string | null;
  chapterId: string | null;
}

export interface SearchResults {
  query: string;
  total: number;
  hits: SearchHit[];
}

export interface CreateProjectInput {
  root: string;
  title: string;
  author: string;
}
