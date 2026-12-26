import { invoke } from '@tauri-apps/api/core';
import type {
  AiAssignmentView,
  AiAssistantResult,
  AiAssistantsView,
  AiContextProfileView,
  AiContextResult,
  AiFindingView,
  AiIndexStatus,
  AiJobView,
  AiModelView,
  AiPermissionView,
  AiRuntimeView,
  AiScheduleView,
  AiStatus,
  DetectedRuntime,
  NewAiFindingInput,
  AppSettings,
  ArchiveEntry,
  AssetAttributionInput,
  AssetAttributionView,
  BackupEntry,
  BackupPolicy,
  BackupPreview,
  CreateProjectInput,
  ConflictSummary,
  ConflictReviewView,
  ConflictResolutionReport,
  ConflictResolutionInput,
  DeleteEntityOptions,
  DocumentPayload,
  EntityDetail,
  EntityReferenceView,
  EntitySummary,
  EntityType,
  IntegrityReport,
  LanguageIssueView,
  MentionView,
  NewEntityInput,
  NewEntityReferenceInput,
  NewEntityTypeInput,
  NewFieldInput,
  NewRelationshipInput,
  ProjectSnapshot,
  ProjectSummary,
  ProgressionImpactView,
  CanonBranch,
  ReaderAnnotationView,
  ReaderBookmarkView,
  ReaderProfileView,
  ReaderSearchResults,
  ReaderView,
  RelationshipGraphView,
  MapContinuityIssue,
  MapFeatureView,
  MapLayerView,
  MapMarkerView,
  MapSnapshotSummary,
  MapSummary,
  MapView,
  NewMapInput,
  NewMapFeatureInput,
  NewMapMarkerInput,
  UpdateMapInput,
  UpdateMapFeatureInput,
  UpdateMapMarkerInput,
  UpdateRelationshipInput,
  RecoveryView,
  RelationshipView,
  SettingsPatch,
  UpdateInfo,
  SearchResults,
  SpoilerAuditView,
  SpoilerDecisionView,
  UpdateEntityInput,
  UpdateEntityTypeInput,
  VersionInfo,
  WikiSearchResults,
  SyncClientStatus,
  SyncHostStatus,
  SyncPairView,
  SyncDownloadView,
  SyncOutcome,
  SyncBatchItem,
  PairingOffer,
  RemoteProject,
  LocalSyncProject,
} from './types';

export interface IstoryaApi {
  getSettings(): Promise<AppSettings>;
  updateSettings(patch: SettingsPatch): Promise<AppSettings>;
  updaterCheck(): Promise<UpdateInfo | null>;
  updaterInstall(confirmationToken: string): Promise<void>;
  appLockStatus(): Promise<boolean>;
  setAppLockPassword(password: string, currentPassword?: string | null): Promise<boolean>;
  verifyAppLockPassword(password: string): Promise<boolean>;
  clearAppLockPassword(password: string): Promise<boolean>;
  lockApp(): Promise<void>;
  aiStatus(): Promise<AiStatus>;
  aiDetectRuntimes(): Promise<DetectedRuntime[]>;
  aiContext(profileId: string, query: string, limit?: number): Promise<AiContextResult>;
  aiRunAssistant(profileId: string, task: string, prompt: string, limit?: number, contextProfileId?: string | null): Promise<AiAssistantResult>;
  aiIndexStatus(): Promise<AiIndexStatus>;
  aiReindex(): Promise<AiIndexStatus>;
  aiContextProfiles(): Promise<AiContextProfileView[]>;
  aiSaveContextProfile(id: string | null, name: string, instructions: string): Promise<AiContextProfileView>;
  aiEnqueueJob(task: string, prompt: string, profileId: string, contextProfileId?: string | null): Promise<AiJobView>;
  aiJobs(limit?: number): Promise<AiJobView[]>;
  aiPermissions(): Promise<AiPermissionView[]>;
  aiSetPermission(capability: string, allowed: boolean): Promise<void>;
  aiCancelJob(jobId: string): Promise<void>;
  aiRetryJob(jobId: string): Promise<void>;
  aiProcessJobs(limit?: number): Promise<AiJobView[]>;
  aiStartJobs(limit?: number): Promise<void>;
  aiRunCheck(profileId: string, prompt: string): Promise<AiFindingView>;
  aiRunLanguageCheck(profileId: string, prompt: string): Promise<AiFindingView>;
  languageCheck(): Promise<LanguageIssueView[]>;
  aiListRuntimes(): Promise<AiRuntimeView[]>;
  aiAddRuntime(kind: string, endpoint: string, label: string): Promise<AiRuntimeView>;
  aiRefreshRuntime(runtimeId: string): Promise<AiModelView[]>;
  aiRegisterModel(runtimeId: string, name: string, displayName: string, contextSize?: number | null): Promise<AiModelView>;
  aiAssignments(): Promise<AiAssignmentView[]>;
  aiSetAssignment(task: string, modelId: string | null): Promise<void>;
  aiFindings(): Promise<AiFindingView[]>;
  aiCreateFinding(input: NewAiFindingInput): Promise<AiFindingView>;
  aiSetFindingStatus(findingId: string, status: string): Promise<void>;
  aiSchedule(): Promise<AiScheduleView>;
  aiSetSchedule(mode: string, intervalSeconds: number): Promise<AiScheduleView>;
  aiAssistants(): Promise<AiAssistantsView>;

  listProjects(): Promise<ProjectSummary[]>;
  createProject(input: CreateProjectInput): Promise<ProjectSnapshot>;
  openProject(path: string): Promise<ProjectSnapshot>;
  closeProject(): Promise<void>;
  checkIntegrity(): Promise<IntegrityReport>;
  backupProject(): Promise<string>;
  listReaderProfiles(): Promise<ReaderProfileView[]>;
  createReaderProfile(name: string, canonBranchId: string): Promise<ReaderProfileView>;
  setReaderProfileBranch(profileId: string, canonBranchId: string): Promise<ReaderProfileView>;
  deleteReaderProfile(profileId: string): Promise<void>;
  readerProgression(profileId: string): Promise<string[]>;
  revealForReader(profileId: string, documentId: string): Promise<void>;
  advanceReader(profileId: string): Promise<string | null>;
  resetReaderProgress(profileId: string): Promise<void>;
  setManualReveal(profileId: string, subjectType: string, subjectId: string, revealed: boolean): Promise<void>;
  clearManualReveal(profileId: string, subjectType: string, subjectId: string): Promise<void>;
  spoilerAudit(profileId: string, limit?: number): Promise<SpoilerAuditView[]>;
  spoilerReport(profileId: string, limit?: number): Promise<SpoilerDecisionView[]>;
  progressionImpactPreview(proposedOrder: string[]): Promise<ProgressionImpactView[]>;
  readerView(profileId: string): Promise<ReaderView>;
  relationshipGraph(profileId?: string | null): Promise<RelationshipGraphView>;
  readerSearch(profileId: string, query: string, limit?: number): Promise<ReaderSearchResults>;
  readerExportMarkdown(profileId: string): Promise<string>;
  readerBookmarks(profileId: string): Promise<ReaderBookmarkView[]>;
  addReaderBookmark(profileId: string, documentId: string, label?: string): Promise<ReaderBookmarkView>;
  deleteReaderBookmark(bookmarkId: string): Promise<void>;
  readerAnnotations(profileId: string): Promise<ReaderAnnotationView[]>;
  addReaderAnnotation(profileId: string, documentId: string, quote: string, note: string): Promise<ReaderAnnotationView>;
  deleteReaderAnnotation(annotationId: string): Promise<void>;
  listCanonBranches(): Promise<CanonBranch[]>;
  createCanonBranch(name: string, parentId?: string | null): Promise<CanonBranch>;
  setDefaultCanonBranch(branchId: string): Promise<void>;

  readDocument(documentId: string): Promise<DocumentPayload>;
  searchProject(query: string, limit?: number): Promise<SearchResults>;
  searchWiki(query: string, limit?: number): Promise<WikiSearchResults>;
  saveDocument(documentId: string, content: string): Promise<DocumentPayload>;
  setDocumentStatus(documentId: string, status: string | null): Promise<DocumentPayload>;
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

  listEntityTypes(): Promise<EntityType[]>;
  createEntityType(input: NewEntityTypeInput): Promise<EntityType>;
  updateEntityType(typeId: string, input: UpdateEntityTypeInput): Promise<EntityType>;
  createEntityField(typeId: string, input: NewFieldInput): Promise<EntityType>;
  updateEntityField(
    typeId: string,
    fieldId: string,
    input: NewFieldInput,
  ): Promise<EntityType>;
  deleteEntity(entityId: string, options?: DeleteEntityOptions): Promise<void>;
  deleteEntityField(typeId: string, fieldId: string): Promise<EntityType>;
  listEntities(typeId?: string): Promise<EntitySummary[]>;
  getEntity(entityId: string): Promise<EntityDetail>;
  createEntity(input: NewEntityInput): Promise<EntityDetail>;
  updateEntity(entityId: string, input: UpdateEntityInput): Promise<EntityDetail>;
  listRelationships(entityId?: string): Promise<RelationshipView[]>;
  createRelationship(input: NewRelationshipInput): Promise<RelationshipView>;
  updateRelationship(
    relationshipId: string,
    input: UpdateRelationshipInput,
  ): Promise<RelationshipView>;
  deleteRelationship(relationshipId: string): Promise<void>;
  listEntityMentions(entityId: string): Promise<MentionView[]>;
  setMentionStatus(
    mentionId: string,
    status: 'accepted' | 'suggested' | 'rejected',
  ): Promise<MentionView>;
  createEntityReference(
    input: NewEntityReferenceInput,
  ): Promise<EntityReferenceView>;
  deleteEntityReference(referenceId: string): Promise<void>;
  listMaps(): Promise<MapSummary[]>;
  createMap(input: NewMapInput): Promise<MapView>;
  getMap(mapId: string): Promise<MapView>;
  updateMap(mapId: string, input: UpdateMapInput): Promise<MapView>;
  deleteMap(mapId: string): Promise<void>;
  createMapMarker(input: NewMapMarkerInput): Promise<MapMarkerView>;
  updateMapMarker(markerId: string, input: UpdateMapMarkerInput): Promise<MapMarkerView>;
  deleteMapMarker(markerId: string): Promise<void>;
  readerMap(profileId: string, mapId: string): Promise<MapView>;
  setMapBackground(mapId: string, fileName: string, bytes: Uint8Array): Promise<MapView>;
  mapBackground(mapId: string): Promise<[string, Uint8Array]>;
  clearMapBackground(mapId: string): Promise<MapView>;
  createMapLayer(mapId: string, title: string): Promise<MapLayerView>;
  updateMapLayer(
    layerId: string,
    title: string | null,
    visible: boolean | null,
  ): Promise<MapLayerView>;
  setMapLayerProperties(
    layerId: string,
    opacity: number | null,
    locked: boolean | null,
  ): Promise<MapLayerView>;
  setMapLayerAppearance(
    layerId: string,
    blendMode: string | null,
    groupName: string | null,
  ): Promise<MapLayerView>;
  moveMapLayer(layerId: string, delta: number): Promise<MapLayerView[]>;
  duplicateMapLayer(layerId: string): Promise<MapLayerView>;
  deleteMapLayer(layerId: string): Promise<void>;
  createMapSnapshot(mapId: string, title: string): Promise<MapSnapshotSummary>;
  mapSnapshots(mapId: string): Promise<MapSnapshotSummary[]>;
  mapSnapshot(snapshotId: string): Promise<MapView>;
  restoreMapSnapshot(snapshotId: string): Promise<MapView>;
  restoreMapLayerFromSnapshot(snapshotId: string, layerId: string): Promise<MapView>;
  deleteMapSnapshot(snapshotId: string): Promise<void>;
  createMapFeature(input: NewMapFeatureInput): Promise<MapFeatureView>;
  updateMapFeature(
    featureId: string,
    input: UpdateMapFeatureInput,
  ): Promise<MapFeatureView>;
  deleteMapFeature(featureId: string): Promise<void>;
  mapContinuity(): Promise<MapContinuityIssue[]>;
  replaceMapState(mapId: string, state: MapView): Promise<MapView>;
  exportPortablePackage(): Promise<string>;
  exportEncryptedPortablePackage(password: string): Promise<string>;
  importPortablePackage(archivePath: string, destination: string): Promise<string>;
  importEncryptedPortablePackage(
    archivePath: string,
    destination: string,
    password: string,
  ): Promise<string>;
  listAssetAttributions(): Promise<AssetAttributionView[]>;
  upsertAssetAttribution(input: AssetAttributionInput): Promise<AssetAttributionView>;
  deleteAssetAttribution(attributionId: string): Promise<void>;
  getBackupPolicy(): Promise<BackupPolicy>;
  setBackupPolicy(intervalMinutes: number, retentionDays: number): Promise<BackupPolicy>;
  runFullBackup(): Promise<string>;
  runEncryptedFullBackup(password: string): Promise<string>;
  maybeFullBackup(): Promise<string | null>;
  backupKey(): Promise<string>;
  setScheduledBackupEncryption(enabled: boolean): Promise<BackupPolicy>;
  listFullBackups(): Promise<BackupEntry[]>;
  previewFullBackup(archivePath: string): Promise<BackupPreview>;
  previewEncryptedFullBackup(
    archivePath: string,
    password: string,
  ): Promise<BackupPreview>;
  restoreFullBackup(archivePath: string, destination: string): Promise<string>;
  restoreEncryptedFullBackup(
    archivePath: string,
    destination: string,
    password: string,
  ): Promise<string>;
  syncClientStatus(): Promise<SyncClientStatus>;
  syncPair(payload: string, deviceName: string): Promise<SyncPairView>;
  syncUnpair(): Promise<SyncClientStatus>;
  syncLocalProjects(): Promise<LocalSyncProject[]>;
  syncRemoteProjects(): Promise<RemoteProject[]>;
  syncDownloadProject(remoteId: string): Promise<SyncDownloadView>;
  syncLinkProject(path: string, remoteId: string, direction: 'pull' | 'push'): Promise<SyncOutcome>;
  syncProject(path: string): Promise<SyncOutcome>;
  syncAll(): Promise<SyncBatchItem[]>;
  syncConflicts(): Promise<ConflictSummary[]>;
  syncConflictReview(path: string): Promise<ConflictReviewView>;
  syncResolveConflict(
    path: string,
    documents: ConflictResolutionInput[],
    removeCopy: boolean,
  ): Promise<ConflictResolutionReport>;
  syncHostStatus(): Promise<SyncHostStatus>;
  syncStartPairing(hostOverride?: string): Promise<PairingOffer>;
  syncSetSharedProjects(projectIds: string[]): Promise<SyncHostStatus>;
  syncRevokeDevice(deviceId: string): Promise<SyncHostStatus>;
  setArchiveRetention(days: number): Promise<BackupPolicy>;
  listArchiveEntries(): Promise<ArchiveEntry[]>;
  restoreArchiveEntry(archiveId: string): Promise<string>;
  deleteArchiveEntry(archiveId: string): Promise<void>;
}

export function isTauri(): boolean {
  return (
    typeof window !== 'undefined' &&
    ('__TAURI_INTERNALS__' in window || '__TAURI__' in window)
  );
}

export const tauriApi: IstoryaApi = {
  getSettings: () => invoke<AppSettings>('get_settings'),
  updateSettings: (patch: SettingsPatch) => invoke<AppSettings>('update_settings', { patch }),
  updaterCheck: () => invoke<UpdateInfo | null>('updater_check'),
  updaterInstall: (confirmationToken: string) =>
    invoke<void>('updater_install', { confirmationToken }),
  appLockStatus: () => invoke<boolean>('app_lock_status'),
  setAppLockPassword: (password: string, currentPassword?: string | null) =>
    invoke<boolean>('set_app_lock_password', {
      password,
      currentPassword: currentPassword ?? null,
    }),
  verifyAppLockPassword: (password: string) =>
    invoke<boolean>('verify_app_lock_password', { password }),
  clearAppLockPassword: (password: string) =>
    invoke<boolean>('clear_app_lock_password', { password }),
  lockApp: () => invoke<void>('lock_app'),
  aiStatus: () => invoke<AiStatus>('ai_status'),
  aiDetectRuntimes: () => invoke<DetectedRuntime[]>('ai_detect_runtimes'),
  aiContext: (profileId: string, query: string, limit?: number) =>
    invoke<AiContextResult>('ai_context', { profileId, query, limit }),
  aiRunAssistant: (profileId: string, task: string, prompt: string, limit?: number, contextProfileId?: string | null) =>
    invoke<AiAssistantResult>('ai_run_assistant', { profileId, task, prompt, limit, contextProfileId }),
  aiIndexStatus: () => invoke<AiIndexStatus>('ai_index_status'),
  aiReindex: () => invoke<AiIndexStatus>('ai_reindex'),
  aiContextProfiles: () => invoke<AiContextProfileView[]>('ai_context_profiles'),
  aiSaveContextProfile: (id: string | null, name: string, instructions: string) =>
    invoke<AiContextProfileView>('ai_save_context_profile', { id, name, instructions }),
  aiEnqueueJob: (task: string, prompt: string, profileId: string, contextProfileId?: string | null) =>
    invoke<AiJobView>('ai_enqueue_job', { task, prompt, profileId, contextProfileId }),
  aiJobs: (limit?: number) => invoke<AiJobView[]>('ai_jobs', { limit }),
  aiPermissions: () => invoke<AiPermissionView[]>('ai_permissions'),
  aiSetPermission: (capability: string, allowed: boolean) =>
    invoke<void>('ai_set_permission', { capability, allowed }),
  aiCancelJob: (jobId: string) => invoke<void>('ai_cancel_job', { jobId }),
  aiRetryJob: (jobId: string) => invoke<void>('ai_retry_job', { jobId }),
  aiProcessJobs: (limit?: number) => invoke<AiJobView[]>('ai_process_jobs', { limit }),
  aiStartJobs: (limit?: number) => invoke<void>('ai_start_jobs', { limit }),
  aiRunCheck: (profileId: string, prompt: string) =>
    invoke<AiFindingView>('ai_run_check', { profileId, prompt }),
  aiRunLanguageCheck: (profileId: string, prompt: string) =>
    invoke<AiFindingView>('ai_run_language_check', { profileId, prompt }),
  languageCheck: () => invoke<LanguageIssueView[]>('language_check'),
  aiListRuntimes: () => invoke<AiRuntimeView[]>('ai_list_runtimes'),
  aiAddRuntime: (kind: string, endpoint: string, label: string) =>
    invoke<AiRuntimeView>('ai_add_runtime', { kind, endpoint, label }),
  aiRefreshRuntime: (runtimeId: string) =>
    invoke<AiModelView[]>('ai_refresh_runtime', { runtimeId }),
  aiRegisterModel: (runtimeId: string, name: string, displayName: string, contextSize?: number | null) =>
    invoke<AiModelView>('ai_register_model', { runtimeId, name, displayName, contextSize }),
  aiAssignments: () => invoke<AiAssignmentView[]>('ai_assignments'),
  aiSetAssignment: (task: string, modelId: string | null) =>
    invoke<void>('ai_set_assignment', { task, modelId }),
  aiFindings: () => invoke<AiFindingView[]>('ai_findings'),
  aiCreateFinding: (input: NewAiFindingInput) =>
    invoke<AiFindingView>('ai_create_finding', { input }),
  aiSetFindingStatus: (findingId: string, status: string) =>
    invoke<void>('ai_set_finding_status', { findingId, status }),
  aiSchedule: () => invoke<AiScheduleView>('ai_schedule'),
  aiSetSchedule: (mode: string, intervalSeconds: number) =>
    invoke<AiScheduleView>('ai_set_schedule', { mode, intervalSeconds }),
  aiAssistants: () => invoke<AiAssistantsView>('ai_assistants'),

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
  backupProject: () => invoke<string>('backup_project'),
  listReaderProfiles: () => invoke<ReaderProfileView[]>('list_reader_profiles'),
  createReaderProfile: (name: string, canonBranchId: string) =>
    invoke<ReaderProfileView>('create_reader_profile', { name, canonBranchId }),
  setReaderProfileBranch: (profileId: string, canonBranchId: string) =>
    invoke<ReaderProfileView>('set_reader_profile_branch', { profileId, canonBranchId }),
  deleteReaderProfile: (profileId: string) =>
    invoke<void>('delete_reader_profile', { profileId }),
  readerProgression: (profileId: string) =>
    invoke<string[]>('reader_progression', { profileId }),
  revealForReader: (profileId: string, documentId: string) =>
    invoke<void>('reveal_for_reader', { profileId, documentId }),
  advanceReader: (profileId: string) =>
    invoke<string | null>('advance_reader', { profileId }),
  resetReaderProgress: (profileId: string) =>
    invoke<void>('reset_reader_progress', { profileId }),
  setManualReveal: (profileId: string, subjectType: string, subjectId: string, revealed: boolean) =>
    invoke<void>('set_manual_reveal', { profileId, subjectType, subjectId, revealed }),
  clearManualReveal: (profileId: string, subjectType: string, subjectId: string) =>
    invoke<void>('clear_manual_reveal', { profileId, subjectType, subjectId }),
  spoilerAudit: (profileId: string, limit?: number) =>
    invoke<SpoilerAuditView[]>('spoiler_audit', { profileId, limit }),
  spoilerReport: (profileId: string, limit?: number) =>
    invoke<SpoilerDecisionView[]>('spoiler_report', { profileId, limit }),
  progressionImpactPreview: (proposedOrder: string[]) =>
    invoke<ProgressionImpactView[]>('progression_impact_preview', { proposedOrder }),
  readerView: (profileId: string) =>
    invoke<ReaderView>('reader_view', { profileId }),
  relationshipGraph: (profileId?: string | null) =>
    invoke<RelationshipGraphView>('relationship_graph', { profileId }),
  readerSearch: (profileId: string, query: string, limit?: number) =>
    invoke<ReaderSearchResults>('reader_search', { profileId, query, limit }),
  readerExportMarkdown: (profileId: string) =>
    invoke<string>('reader_export_markdown', { profileId }),
  readerBookmarks: (profileId: string) =>
    invoke<ReaderBookmarkView[]>('reader_bookmarks', { profileId }),
  addReaderBookmark: (profileId: string, documentId: string, label?: string) =>
    invoke<ReaderBookmarkView>('add_reader_bookmark', { profileId, documentId, label }),
  deleteReaderBookmark: (bookmarkId: string) =>
    invoke<void>('delete_reader_bookmark', { bookmarkId }),
  readerAnnotations: (profileId: string) =>
    invoke<ReaderAnnotationView[]>('reader_annotations', { profileId }),
  addReaderAnnotation: (profileId: string, documentId: string, quote: string, note: string) =>
    invoke<ReaderAnnotationView>('add_reader_annotation', { profileId, documentId, quote, note }),
  deleteReaderAnnotation: (annotationId: string) =>
    invoke<void>('delete_reader_annotation', { annotationId }),
  listCanonBranches: () => invoke<CanonBranch[]>('list_canon_branches'),
  createCanonBranch: (name: string, parentId?: string | null) =>
    invoke<CanonBranch>('create_canon_branch', { name, parentId }),
  setDefaultCanonBranch: (branchId: string) =>
    invoke<void>('set_default_canon_branch', { branchId }),

  readDocument: (documentId: string) =>
    invoke<DocumentPayload>('read_document', { documentId }),
  searchProject: (query: string, limit = 50) =>
    invoke<SearchResults>('search_project', { query, limit }),
  searchWiki: (query: string, limit = 50) =>
    invoke<WikiSearchResults>('search_wiki', { query, limit }),
  saveDocument: (documentId: string, content: string) =>
    invoke<DocumentPayload>('save_document', { documentId, content }),
  setDocumentStatus: (documentId: string, status: string | null) =>
    invoke<DocumentPayload>('set_document_status', { documentId, status }),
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

  listEntityTypes: () => invoke<EntityType[]>('list_entity_types'),
  createEntityType: (input: NewEntityTypeInput) =>
    invoke<EntityType>('create_entity_type', { input }),
  updateEntityType: (typeId: string, input: UpdateEntityTypeInput) =>
    invoke<EntityType>('update_entity_type', { typeId, input }),
  createEntityField: (typeId: string, input: NewFieldInput) =>
    invoke<EntityType>('create_entity_field', { typeId, input }),
  updateEntityField: (typeId: string, fieldId: string, input: NewFieldInput) =>
    invoke<EntityType>('update_entity_field', { typeId, fieldId, input }),
  deleteEntity: (entityId: string, options?: DeleteEntityOptions) =>
    invoke<void>('delete_entity', { entityId, options }),
  deleteEntityField: (typeId: string, fieldId: string) =>
    invoke<EntityType>('delete_entity_field', { typeId, fieldId }),
  listEntities: (typeId?: string) =>
    invoke<EntitySummary[]>('list_entities', { typeId: typeId ?? null }),
  getEntity: (entityId: string) => invoke<EntityDetail>('get_entity', { entityId }),
  createEntity: (input: NewEntityInput) => invoke<EntityDetail>('create_entity', { input }),
  updateEntity: (entityId: string, input: UpdateEntityInput) =>
    invoke<EntityDetail>('update_entity', { entityId, input }),
  listRelationships: (entityId?: string) =>
    invoke<RelationshipView[]>('list_relationships', { entityId: entityId ?? null }),
  createRelationship: (input: NewRelationshipInput) =>
    invoke<RelationshipView>('create_relationship', { input }),
  updateRelationship: (relationshipId: string, input: UpdateRelationshipInput) =>
    invoke<RelationshipView>('update_relationship', { relationshipId, input }),
  deleteRelationship: (relationshipId: string) =>
    invoke<void>('delete_relationship', { relationshipId }),
  listEntityMentions: (entityId: string) =>
    invoke<MentionView[]>('list_entity_mentions', { entityId }),
  setMentionStatus: (
    mentionId: string,
    status: 'accepted' | 'suggested' | 'rejected',
  ) => invoke<MentionView>('set_mention_status', { mentionId, status }),
  createEntityReference: (input: NewEntityReferenceInput) =>
    invoke<EntityReferenceView>('create_entity_reference', { input }),
  deleteEntityReference: (referenceId: string) =>
    invoke<void>('delete_entity_reference', { referenceId }),
  listMaps: () => invoke<MapSummary[]>('list_maps'),
  createMap: (input: NewMapInput) => invoke<MapView>('create_map', { input }),
  getMap: (mapId: string) => invoke<MapView>('get_map', { mapId }),
  updateMap: (mapId: string, input: UpdateMapInput) =>
    invoke<MapView>('update_map', { mapId, input }),
  deleteMap: (mapId: string) => invoke<void>('delete_map', { mapId }),
  createMapMarker: (input: NewMapMarkerInput) =>
    invoke<MapMarkerView>('create_map_marker', { input }),
  updateMapMarker: (markerId: string, input: UpdateMapMarkerInput) =>
    invoke<MapMarkerView>('update_map_marker', { markerId, input }),
  deleteMapMarker: (markerId: string) => invoke<void>('delete_map_marker', { markerId }),
  readerMap: (profileId: string, mapId: string) =>
    invoke<MapView>('reader_map', { profileId, mapId }),
  setMapBackground: (mapId: string, fileName: string, bytes: Uint8Array) =>
    invoke<MapView>('set_map_background', {
      mapId,
      fileName,
      bytes: Array.from(bytes),
    }),
  mapBackground: async (mapId: string) => {
    const [mime, bytes] = await invoke<[string, number[]]>('map_background', { mapId });
    return [mime, new Uint8Array(bytes)];
  },
  clearMapBackground: (mapId: string) =>
    invoke<MapView>('clear_map_background', { mapId }),
  createMapLayer: (mapId: string, title: string) =>
    invoke<MapLayerView>('create_map_layer', { mapId, title }),
  updateMapLayer: (layerId: string, title: string | null, visible: boolean | null) =>
    invoke<MapLayerView>('update_map_layer', { layerId, title, visible }),
  setMapLayerProperties: (layerId: string, opacity: number | null, locked: boolean | null) =>
    invoke<MapLayerView>('set_map_layer_properties', { layerId, opacity, locked }),
  setMapLayerAppearance: (
    layerId: string,
    blendMode: string | null,
    groupName: string | null,
  ) =>
    invoke<MapLayerView>('set_map_layer_appearance', {
      layerId,
      blendMode,
      groupName,
    }),
  moveMapLayer: (layerId: string, delta: number) =>
    invoke<MapLayerView[]>('move_map_layer', { layerId, delta }),
  duplicateMapLayer: (layerId: string) =>
    invoke<MapLayerView>('duplicate_map_layer', { layerId }),
  deleteMapLayer: (layerId: string) => invoke<void>('delete_map_layer', { layerId }),
  createMapSnapshot: (mapId: string, title: string) =>
    invoke<MapSnapshotSummary>('create_map_snapshot', { mapId, title }),
  mapSnapshots: (mapId: string) => invoke<MapSnapshotSummary[]>('map_snapshots', { mapId }),
  mapSnapshot: (snapshotId: string) => invoke<MapView>('map_snapshot', { snapshotId }),
  restoreMapSnapshot: (snapshotId: string) =>
    invoke<MapView>('restore_map_snapshot', { snapshotId }),
  restoreMapLayerFromSnapshot: (snapshotId: string, layerId: string) =>
    invoke<MapView>('restore_map_layer_from_snapshot', { snapshotId, layerId }),
  deleteMapSnapshot: (snapshotId: string) =>
    invoke<void>('delete_map_snapshot', { snapshotId }),
  createMapFeature: (input: NewMapFeatureInput) =>
    invoke<MapFeatureView>('create_map_feature', { input }),
  updateMapFeature: (featureId: string, input: UpdateMapFeatureInput) =>
    invoke<MapFeatureView>('update_map_feature', { featureId, input }),
  deleteMapFeature: (featureId: string) => invoke<void>('delete_map_feature', { featureId }),
  mapContinuity: () => invoke<MapContinuityIssue[]>('map_continuity'),
  replaceMapState: (mapId: string, state: MapView) =>
    invoke<MapView>('replace_map_state', { mapId, mapState: state }),
  exportPortablePackage: () => invoke<string>('export_portable_package'),
  exportEncryptedPortablePackage: (password: string) =>
    invoke<string>('export_encrypted_portable_package', { password }),
  importPortablePackage: (archivePath: string, destination: string) =>
    invoke<string>('import_portable_package', { archivePath, destination }),
  importEncryptedPortablePackage: (
    archivePath: string,
    destination: string,
    password: string,
  ) =>
    invoke<string>('import_encrypted_portable_package', {
      archivePath,
      destination,
      password,
    }),
  listAssetAttributions: () => invoke<AssetAttributionView[]>('list_asset_attributions'),
  upsertAssetAttribution: (input: AssetAttributionInput) =>
    invoke<AssetAttributionView>('upsert_asset_attribution', { input }),
  deleteAssetAttribution: (attributionId: string) =>
    invoke<void>('delete_asset_attribution', { attributionId }),
  getBackupPolicy: () => invoke<BackupPolicy>('get_backup_policy'),
  setBackupPolicy: (intervalMinutes: number, retentionDays: number) =>
    invoke<BackupPolicy>('set_backup_policy', { intervalMinutes, retentionDays }),
  runFullBackup: () => invoke<string>('run_full_backup'),
  runEncryptedFullBackup: (password: string) =>
    invoke<string>('run_encrypted_full_backup', { password }),
  maybeFullBackup: () => invoke<string | null>('maybe_full_backup'),
  backupKey: () => invoke<string>('backup_key'),
  setScheduledBackupEncryption: (enabled: boolean) =>
    invoke<BackupPolicy>('set_scheduled_backup_encryption', { enabled }),
  listFullBackups: () => invoke<BackupEntry[]>('list_full_backups'),
  previewFullBackup: (archivePath: string) =>
    invoke<BackupPreview>('preview_full_backup', { archivePath }),
  previewEncryptedFullBackup: (archivePath: string, password: string) =>
    invoke<BackupPreview>('preview_encrypted_full_backup', {
      archivePath,
      password,
    }),
  restoreFullBackup: (archivePath: string, destination: string) =>
    invoke<string>('restore_full_backup', { archivePath, destination }),
  restoreEncryptedFullBackup: (
    archivePath: string,
    destination: string,
    password: string,
  ) =>
    invoke<string>('restore_encrypted_full_backup', {
      archivePath,
      destination,
      password,
    }),
  syncClientStatus: () => invoke<SyncClientStatus>('sync_client_status'),
  syncPair: (payload: string, deviceName: string) =>
    invoke<SyncPairView>('sync_pair', { payload, deviceName }),
  syncUnpair: () => invoke<SyncClientStatus>('sync_unpair'),
  syncLocalProjects: () => invoke<LocalSyncProject[]>('sync_local_projects'),
  syncRemoteProjects: () => invoke<RemoteProject[]>('sync_remote_projects'),
  syncDownloadProject: (remoteId: string) =>
    invoke<SyncDownloadView>('sync_download_project', { remoteId }),
  syncLinkProject: (path: string, remoteId: string, direction: 'pull' | 'push') =>
    invoke<SyncOutcome>('sync_link_project', { path, remoteId, direction }),
  syncProject: (path: string) => invoke<SyncOutcome>('sync_project', { path }),
  syncAll: () => invoke<SyncBatchItem[]>('sync_all'),
  syncConflicts: () => invoke<ConflictSummary[]>('sync_conflicts'),
  syncConflictReview: (path: string) =>
    invoke<ConflictReviewView>('sync_conflict_review', { path }),
  syncResolveConflict: (path: string, documents: ConflictResolutionInput[], removeCopy: boolean) =>
    invoke<ConflictResolutionReport>('sync_resolve_conflict', { path, documents, removeCopy }),
  syncHostStatus: () => invoke<SyncHostStatus>('sync_host_status'),
  syncStartPairing: (hostOverride?: string) =>
    invoke<PairingOffer>('sync_start_pairing', { hostOverride: hostOverride ?? null }),
  syncSetSharedProjects: (projectIds: string[]) =>
    invoke<SyncHostStatus>('sync_set_shared_projects', { projectIds }),
  syncRevokeDevice: (deviceId: string) =>
    invoke<SyncHostStatus>('sync_revoke_device', { deviceId }),
  setArchiveRetention: (days: number) =>
    invoke<BackupPolicy>('set_archive_retention', { days }),
  listArchiveEntries: () => invoke<ArchiveEntry[]>('list_archive_entries'),
  restoreArchiveEntry: (archiveId: string) =>
    invoke<string>('restore_archive_entry', { archiveId }),
  deleteArchiveEntry: (archiveId: string) =>
    invoke<void>('delete_archive_entry', { archiveId }),
};
