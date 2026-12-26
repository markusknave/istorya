export type Theme = 'light' | 'dark' | 'system';
export type AiConsent = 'unset' | 'enabled' | 'disabled';
export type DocType = 'book' | 'chapter' | 'scene';
export type UpdateChannel = 'stable' | 'beta' | 'development';

export interface AppSettings {
  schemaVersion: number;
  onboardingComplete: boolean;
  theme: Theme;
  projectRoot: string;
  aiConsent: AiConsent;
  lowResourceMode: boolean;
  autosaveMs: number;
  reducedMotion: boolean;
  updateChannel: UpdateChannel;
  syncServer: string | null;
  syncCaPem: string | null;
  syncDeviceToken: string | null;
  syncDeviceId: string | null;
  syncDeviceName: string | null;
}

export interface SettingsPatch {
  onboardingComplete?: boolean;
  theme?: Theme;
  projectRoot?: string;
  aiConsent?: AiConsent;
  lowResourceMode?: boolean;
  autosaveMs?: number;
  reducedMotion?: boolean;
  updateChannel?: UpdateChannel;
  syncServer?: string | null;
  syncCaPem?: string | null;
  syncDeviceToken?: string | null;
  syncDeviceId?: string | null;
  syncDeviceName?: string | null;
}

export interface UpdateInfo {
  currentVersion: string;
  version: string;
  notes: string | null;
  publishedAt: number | null;
  channel: UpdateChannel;
  confirmationToken: string;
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

export interface CanonBranch {
  id: string;
  name: string;
  parentId: string | null;
  isDefault: boolean;
  createdAt: string;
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

export interface FileSearchHit {
  title: string;
  path: string;
  snippet: string;
  kind: string;
}

export interface SearchResults {
  query: string;
  total: number;
  hits: SearchHit[];
  files?: FileSearchHit[];
}

export type FieldType =
  | 'text'
  | 'rich_text'
  | 'number'
  | 'date'
  | 'boolean'
  | 'dropdown'
  | 'multiselect'
  | 'entity_ref'
  | 'attachment'
  | 'url'
  | 'list'
  | 'table';

export interface FieldDefinition {
  id: string;
  templateId: string;
  fieldKey: string;
  label: string;
  fieldType: FieldType;
  required: boolean;
  defaultValue: unknown | null;
  options: string[];
  validation: unknown;
  reveal: unknown;
  section: string;
  sortOrder: number;
  visibility: string;
}

export interface EntityType {
  id: string;
  name: string;
  description: string;
  icon: string | null;
  color: string | null;
  isBuiltin: boolean;
  templateId: string | null;
  sortOrder: number;
  fields: FieldDefinition[];
}

export interface EntitySummary {
  id: string;
  typeId: string;
  typeName: string;
  name: string;
  summary: string;
  aliases: string[];
  visibility: string;
  canonBranchId: string | null;
  reveal: unknown;
  createdAt: string;
  updatedAt: string;
}

export interface EntityField {
  fieldId: string | null;
  fieldKey: string;
  label: string;
  fieldType: FieldType;
  section: string;
  value: unknown | null;
  visibility: string;
  reveal: unknown;
  custom: boolean;
}

export interface RelationshipView {
  id: string;
  fromEntityId: string;
  fromName: string;
  toEntityId: string;
  toName: string;
  kind: string;
  label: string;
  direction: 'directed' | 'bidirectional';
  description: string;
  startDate: string | null;
  endDate: string | null;
  visibility: string;
  canonBranchId: string | null;
  reveal: unknown;
}

export interface EntityReferenceView {
  id: string;
  referenceType: 'document' | 'url' | 'note' | 'passage';
  target: string;
  label: string;
  visibility: string;
  reveal: unknown;
  createdAt: string;
}

export interface MentionView {
  id: string;
  entityId: string;
  documentId: string;
  documentTitle: string;
  surface: string;
  startOffset: number;
  endOffset: number;
  status: 'accepted' | 'suggested' | 'rejected';
  snippet: string;
  createdAt: string;
}

export interface WikiSearchHit {
  entityId: string;
  typeId: string;
  typeName: string;
  name: string;
  summary: string;
  snippet: string;
}

export interface WikiSearchResults {
  query: string;
  total: number;
  hits: WikiSearchHit[];
}

export interface EntityDetail {
  id: string;
  typeId: string;
  typeName: string;
  name: string;
  summary: string;
  aliases: string[];
  visibility: string;
  canonBranchId: string | null;
  reveal: unknown;
  templateId: string | null;
  createdAt: string;
  updatedAt: string;
  fields: EntityField[];
  relationships: RelationshipView[];
  references: EntityReferenceView[];
}

export interface FieldValueInput {
  fieldKey: string;
  value?: unknown | null;
  visibility?: string | null;
}

export interface NewFieldInput {
  fieldKey: string;
  label: string;
  fieldType: FieldType;
  required?: boolean;
  defaultValue?: unknown;
  options?: string[];
  section?: string;
  sortOrder?: number;
  visibility?: string;
  validation?: unknown;
  reveal?: unknown;
}

export interface NewEntityTypeInput {
  name: string;
  description?: string;
  parentTemplateId?: string;
  fields?: NewFieldInput[];
}

export interface UpdateEntityTypeInput {
  name?: string;
  description?: string;
}

export interface NewEntityInput {
  typeId: string;
  name: string;
  summary?: string;
  aliases?: string[];
  visibility?: string;
  fields?: FieldValueInput[];
}

export interface UpdateEntityInput {
  name?: string;
  summary?: string;
  aliases?: string[];
  visibility?: string;
  canonBranchId?: string | null;
  reveal?: unknown;
  fields?: FieldValueInput[];
}

export interface DeleteEntityOptions {
  linkPolicy?: 'keep' | 'remove' | 'replace';
  replacementEntityId?: string | null;
}

export interface NewRelationshipInput {
  fromEntityId: string;
  toEntityId: string;
  kind: string;
  label?: string;
  direction?: 'directed' | 'bidirectional';
  description?: string;
  startDate?: string | null;
  endDate?: string | null;
  visibility?: string;
  canonBranchId?: string | null;
  reveal?: unknown;
}

export interface UpdateRelationshipInput {
  kind?: string;
  label?: string;
  direction?: 'directed' | 'bidirectional';
  description?: string;
  visibility?: string;
  startDate?: string | null;
  endDate?: string | null;
  canonBranchId?: string | null;
}

export interface MapSummary {
  id: string;
  title: string;
  parentMapId: string | null;
  width: number;
  height: number;
}

export interface MapLayerView {
  id: string;
  mapId: string;
  title: string;
  position: number;
  visible: boolean;
  opacity: number;
  locked: boolean;
  blendMode?: string;
  groupName?: string;
}

export interface MapFeatureView {
  id: string;
  mapId: string;
  layerId: string | null;
  kind: 'terrain' | 'river' | 'road';
  label: string;
  points: Array<[number, number]>;
  color: string;
  visibility: string;
  reveal: unknown;
  texture?: string;
  pressure?: number;
}

export interface MapMarkerView {
  id: string;
  mapId: string;
  layerId: string | null;
  entityId: string | null;
  entityName: string | null;
  label: string;
  x: number;
  y: number;
  visibility: string;
  reveal: unknown;
}

export interface MapView {
  id: string;
  title: string;
  parentMapId: string | null;
  backgroundPath: string | null;
  width: number;
  height: number;
  grid: unknown;
  layers: MapLayerView[];
  features: MapFeatureView[];
  markers: MapMarkerView[];
}

export interface BackupPolicy {
  intervalMinutes: number;
  retentionDays: number;
  archiveRetentionDays: number;
  lastBackupAt: string | null;
  encryptScheduled: boolean;
}

export interface ArchiveEntry {
  id: string;
  kind: string;
  title: string;
  deletedAt: string;
  expiresAt: string;
}

export interface BackupEntry {
  path: string;
  size: number;
  modifiedAt: string;
}

export interface BackupPreview {
  archive: string;
  backupTitle: string;
  currentTitle: string;
  backupChapters: number;
  currentChapters: number;
  backupScenes: number;
  currentScenes: number;
  backupWords: number;
  currentWords: number;
  backupEntities: number;
  currentEntities: number;
  backupMaps: number;
  currentMaps: number;
}

export interface MapContinuityIssue {
  id: string;
  severity: 'warning' | 'info';
  code: string;
  message: string;
  mapId: string | null;
  markerId: string | null;
  entityId: string | null;
}

export interface MapSnapshotSummary {
  id: string;
  mapId: string;
  title: string;
  markerCount: number;
  createdAt: string;
}

export interface NewMapFeatureInput {
  mapId: string;
  layerId?: string | null;
  kind: 'terrain' | 'river' | 'road';
  label?: string;
  points: Array<[number, number]>;
  color?: string;
  visibility?: string;
  reveal?: unknown;
  texture?: string;
  pressure?: number;
}

export interface UpdateMapFeatureInput {
  layerId?: string | null;
  label?: string;
  points?: Array<[number, number]>;
  color?: string;
  visibility?: string;
  reveal?: unknown;
  texture?: string;
  pressure?: number;
}

export interface NewMapInput {
  title: string;
  width?: number;
  height?: number;
  parentMapId?: string | null;
  template?: string;
}

export interface UpdateMapInput {
  title?: string;
  width?: number;
  height?: number;
  grid?: unknown;
}

export interface NewMapMarkerInput {
  mapId: string;
  layerId?: string | null;
  entityId?: string | null;
  label?: string;
  x: number;
  y: number;
  visibility?: string;
  reveal?: unknown;
}

export interface UpdateMapMarkerInput {
  label?: string;
  x?: number;
  y?: number;
  layerId?: string | null;
  entityId?: string | null;
  visibility?: string;
  reveal?: unknown;
}

export interface NewEntityReferenceInput {
  entityId: string;
  referenceType: 'document' | 'url' | 'note' | 'passage';
  target: string;
  label?: string;
}

export interface CreateProjectInput {
  root: string;
  title: string;
  author: string;
}

export interface ReaderProfileView {
  id: string;
  name: string;
  canonBranchId: string;
  createdAt: string;
}

export interface ReaderFieldView {
  fieldKey: string;
  label: string;
  fieldType: FieldType;
  value: unknown | null;
}

export interface ReaderRelationshipView {
  id: string;
  fromEntityId: string;
  fromName: string;
  toEntityId: string;
  toName: string;
  kind: string;
  label: string;
  direction: 'directed' | 'bidirectional';
  description: string;
  startDate: string | null;
  endDate: string | null;
}

export interface ReaderEntityView {
  id: string;
  typeId: string;
  typeName: string;
  name: string;
  summary: string;
  aliases: string[];
  fields: ReaderFieldView[];
  relationships: ReaderRelationshipView[];
  references: Array<{
    id: string;
    referenceType: string;
    target: string;
    label: string;
  }>;
}

export interface ReaderSceneView {
  id: string;
  title: string;
  content: string;
}

export interface ReaderChapterView {
  id: string;
  title: string;
  order: number;
  content: string;
  scenes: ReaderSceneView[];
}

export interface ReaderBookView {
  id: string;
  title: string;
  order: number;
  chapters: ReaderChapterView[];
}

export interface GraphNodeView {
  id: string;
  name: string;
  typeId: string;
  typeName: string;
}

export interface GraphEdgeView {
  id: string;
  fromEntityId: string;
  toEntityId: string;
  kind: string;
  label: string;
  direction: string;
  startDate: string | null;
  endDate: string | null;
}

export interface RelationshipGraphView {
  nodes: GraphNodeView[];
  edges: GraphEdgeView[];
}

export interface ReaderView {
  profile: ReaderProfileView;
  books: ReaderBookView[];
  entities: ReaderEntityView[];
}

export interface ReaderBookmarkView {
  id: string;
  documentId: string;
  label: string;
  createdAt: string;
}

export interface ReaderAnnotationView {
  id: string;
  documentId: string;
  quote: string;
  note: string;
  createdAt: string;
}

export interface ReaderSearchResults {
  query: string;
  total: number;
  hits: SearchHit[];
  entities: ReaderEntityView[];
}

export interface SpoilerAuditView {
  id: string;
  profileId: string;
  subjectType: string;
  subjectId: string;
  action: string;
  createdAt: string;
}

export interface AiModelView {
  id: string;
  runtimeId: string;
  name: string;
  displayName: string;
  contextSize: number | null;
}

export interface AiRuntimeView {
  id: string;
  kind: 'ollama' | 'lm_studio' | 'llama_cpp' | string;
  endpoint: string;
  label: string;
  enabled: boolean;
  models: AiModelView[];
}

export interface DetectedRuntime {
  kind: string;
  endpoint: string;
  models: string[];
}

export interface AiAssignmentView {
  task: string;
  modelId: string | null;
}

export interface LanguageIssueView {
  id: string;
  documentId: string;
  documentTitle: string;
  kind: 'grammar' | 'punctuation' | string;
  severity: 'warning' | 'info' | string;
  message: string;
  excerpt: string;
}

export interface AiFindingView {
  id: string;
  assistant: string;
  severity: 'info' | 'warning' | 'error' | string;
  confidence: number;
  status: 'open' | 'accepted' | 'rejected' | 'dismissed' | 'postponed' | string;
  title: string;
  detail: string;
  source: string;
  createdAt: string;
  updatedAt: string;
}

export interface NewAiFindingInput {
  assistant: string;
  severity: 'info' | 'warning' | 'error';
  confidence: number;
  title: string;
  detail: string;
  source: string;
}

export interface AiScheduleView {
  mode: string;
  intervalSeconds: number;
}

export interface AiAssistantsView {
  assistants: string[];
  tasks: string[];
}

export interface AiContextResult {
  context: string;
  sources: string[];
}

export interface AiAssistantResult {
  text: string;
  task: string;
  model: string;
  contextSources: string[];
}

export interface ProgressionImpactView {
  profileId: string;
  profileName: string;
  subjectType: string;
  subjectId: string;
  label: string;
  chapterId: string;
  chapterTitle: string;
  change: 'earlier' | 'later' | string;
  previousPosition: number;
  proposedPosition: number;
}

export interface SpoilerDecisionView {
  subjectType: string;
  subjectId: string;
  label: string;
  visibility: string;
  visible: boolean;
  manual: boolean;
}

export interface AiIndexStatus {
  sources: number;
  updatedAt: string | null;
  updated: number;
  unchanged: number;
  removed: number;
}

export interface AiContextProfileView {
  id: string;
  name: string;
  instructions: string;
  createdAt: string;
  updatedAt: string;
}

export interface AiJobView {
  id: string;
  task: string;
  prompt: string;
  profileId: string;
  contextProfileId: string | null;
  status: string;
  findingId: string | null;
  error: string;
  createdAt: string;
}

export interface AiPermissionView {
  capability: string;
  allowed: boolean;
}

export interface SyncClientStatus {
  paired: boolean;
  server: string | null;
  deviceName: string | null;
}

export interface PairingOffer {
  version: number;
  host: string;
  port: number;
  token: string;
  expiresAt: string;
  caPem: string;
  fingerprint: string;
  hostName: string;
}

export interface PairedDeviceView {
  id: string;
  name: string;
  pairedAt: string;
}

export interface SyncHostStatus {
  running: boolean;
  host: string;
  port: number;
  fingerprint: string;
  sharedProjects: string[];
  pairedDevices: PairedDeviceView[];
}

export interface RemoteProject {
  projectId: string;
  title: string;
  revision: string;
  size: number;
  updatedAt: string;
}

export interface SyncPairView {
  status: SyncClientStatus;
  projects: RemoteProject[];
}

export interface SyncOutcome {
  status: string;
  message: string;
  localRevision: string;
  remoteRevision: string;
  conflictPath?: string | null;
}

export interface SyncBatchItem {
  path: string;
  title: string;
  status: string | null;
  message: string | null;
  error: string | null;
  conflictPath: string | null;
}

export interface LocalSyncProject {
  path: string;
  title: string;
  remoteProjectId: string;
  lastSyncedAt: string;
  lastError: string | null;
}

export interface ProjectManifest {
  projectId: string;
  title: string;
  revision: string;
  size: number;
  updatedAt: string;
}

export interface SyncDownloadView {
  path: string;
  manifest: ProjectManifest;
}

export interface ConflictSummary {
  path: string;
  title: string;
  sourcePath: string;
  createdAt: string;
}

export interface ConflictDocumentView {
  id: string;
  title: string;
  kind: string;
  local: string | null;
  remote: string | null;
}

export interface ConflictReviewView {
  conflictPath: string;
  sourcePath: string;
  title: string;
  createdAt: string;
  documents: ConflictDocumentView[];
  localOnlyDocuments: number;
  remoteOnlyDocuments: number;
}

export interface ConflictResolutionInput {
  documentId: string;
  content: string;
  source: string;
}

export interface ConflictResolutionReport {
  conflictPath: string;
  sourcePath: string;
  resolvedDocuments: number;
  recordPath: string;
  removed: boolean;
}

export interface AssetAttributionView {
  id: string;
  assetPath: string;
  title: string;
  author: string;
  sourceUrl: string;
  license: string;
  notes: string;
  createdAt: string;
  updatedAt: string;
}

export interface AssetAttributionInput {
  assetPath: string;
  title?: string | null;
  author?: string | null;
  sourceUrl?: string | null;
  license?: string | null;
  notes?: string | null;
}
