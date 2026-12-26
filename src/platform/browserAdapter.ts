import { scanLanguageDocument } from './localLanguage';
import type {
  AiAssignmentView,
  AiAssistantsView,
  AiContextProfileView,
  AiFindingView,
  AiIndexStatus,
  LanguageIssueView,
  ProgressionImpactView,
  AiJobView,
  AiModelView,
  AiPermissionView,
  AiRuntimeView,
  AiScheduleView,
  AiStatus,
  DetectedRuntime,
  NewAiFindingInput,
  AppSettings,
  AssetAttributionInput,
  AssetAttributionView,
  BookNode,
  ChapterNode,
  CreateProjectInput,
  ConflictSummary,
  DeleteEntityOptions,
  DocType,
  DocumentPayload,
  Manifest,
  CanonBranch,
  MentionView,
  EntityDetail,
  EntityField,
  EntityReferenceView,
  EntitySummary,
  EntityType,
  FieldDefinition,
  NewEntityInput,
  NewEntityReferenceInput,
  NewEntityTypeInput,
  NewFieldInput,
  NewRelationshipInput,
  UpdateRelationshipInput,
  ProjectSnapshot,
  ProjectSummary,
  RecoveryView,
  ReaderAnnotationView,
  ReaderBookmarkView,
  ReaderProfileView,
  ReaderView,
  RelationshipGraphView,
  MapContinuityIssue,
  MapSummary,
  MapView,
  NewMapFeatureInput,
  NewMapInput,
  NewMapMarkerInput,
  UpdateMapFeatureInput,
  UpdateMapInput,
  UpdateMapMarkerInput,
  RelationshipView,
  SceneNode,
  SearchHit,
  SearchResults,
  SettingsPatch,
  UpdateChannel,
  UpdateInfo,
  UpdateEntityInput,
  UpdateEntityTypeInput,
  VersionInfo,
  WikiSearchResults,
} from './types';
import type { IstoryaApi } from './ipc';

/**
 * Browser preview adapter. It exists so the interface can run and be tested
 * without the Tauri shell, and it persists to localStorage only. The desktop
 * build always uses the Rust core through the Tauri client.
 */

const STORAGE_KEY = 'istorya.browser.v1';
const SETTINGS_SCHEMA_VERSION = 1;
const PREVIEW_VERSION = '0.1.0';
const UPDATE_MANIFESTS: Record<UpdateChannel, string> = {
  stable: 'https://github.com/markusknave/istorya/releases/download/updater-stable/latest.json',
  beta: 'https://github.com/markusknave/istorya/releases/download/updater-beta/latest.json',
  development: 'https://github.com/markusknave/istorya/releases/download/updater-development/latest.json',
};

function compareVersions(left: string, right: string): number {
  const leftParts = left.replace(/^v/, '').split('-')[0]!.split('.').map((value) => Number(value) || 0);
  const rightParts = right.replace(/^v/, '').split('-')[0]!.split('.').map((value) => Number(value) || 0);
  for (let index = 0; index < Math.max(leftParts.length, rightParts.length); index += 1) {
    const leftPart = leftParts[index] ?? 0;
    const rightPart = rightParts[index] ?? 0;
    if (leftPart > rightPart) return 1;
    if (leftPart < rightPart) return -1;
  }
  return 0;
}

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

interface BrowserFieldValue {
  value: unknown;
  visibility: string | null;
}

interface BrowserReference {
  id: string;
  referenceType: 'document' | 'url' | 'note' | 'passage';
  target: string;
  label: string;
  visibility: string;
  reveal: unknown;
  createdAt: string;
}

interface BrowserEntity {
  id: string;
  typeId: string;
  name: string;
  summary: string;
  aliases: string[];
  visibility: string;
  canonBranchId?: string | null;
  reveal?: unknown;
  createdAt: string;
  updatedAt: string;
  values: Record<string, BrowserFieldValue>;
  references?: BrowserReference[];
}

interface BrowserRelationship {
  id: string;
  fromEntityId: string;
  toEntityId: string;
  kind: string;
  label: string;
  direction: 'directed' | 'bidirectional';
  description: string;
  startDate: string | null;
  endDate: string | null;
  visibility: string;
  canonBranchId?: string | null;
  reveal?: unknown;
  createdAt: string;
}

interface BrowserWiki {
  types: EntityType[];
  entities: BrowserEntity[];
  relationships: BrowserRelationship[];
}

interface BrowserCanon {
  id: string;
  name: string;
  parentId: string | null;
  isDefault: boolean;
  createdAt: string;
}

interface BrowserReaderProfile {
  id: string;
  name: string;
  canonBranchId: string;
  createdAt: string;
}

interface BrowserMapLayer {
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

interface BrowserMapFeature {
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

interface BrowserMapMarker {
  id: string;
  mapId: string;
  layerId: string | null;
  entityId: string | null;
  label: string;
  x: number;
  y: number;
  visibility: string;
  reveal: unknown;
  createdAt: string;
}

interface BrowserMapSnapshot {
  id: string;
  mapId: string;
  title: string;
  markerCount: number;
  data: string;
  createdAt: string;
}

interface BrowserMap {
  id: string;
  title: string;
  parentMapId: string | null;
  backgroundPath: string | null;
  width: number;
  height: number;
  grid: unknown;
  layers?: BrowserMapLayer[];
  features?: BrowserMapFeature[];
  markers: BrowserMapMarker[];
  createdAt: string;
}

interface BrowserProject {
  manifest: Manifest;
  books: BrowserBook[];
  versions: Record<string, BrowserVersion[]>;
  recovery: Record<string, BrowserRecovery>;
  wiki?: BrowserWiki;
  canon?: BrowserCanon[];
  mentionStatuses?: Record<string, 'accepted' | 'suggested' | 'rejected'>;
  readerProfiles?: BrowserReaderProfile[];
  readerProgress?: Record<string, string[]>;
  manualReveals?: Record<string, Record<string, boolean>>;
  spoilerAudit?: Record<string, Array<{ id: string; profileId: string; subjectType: string; subjectId: string; action: string; createdAt: string }>>;
  readerBookmarks?: Array<ReaderBookmarkView & { profileId: string }>;
  readerAnnotations?: Array<ReaderAnnotationView & { profileId: string }>;
  aiRuntimes?: AiRuntimeView[];
  aiAssignments?: Record<string, string | null>;
  aiFindings?: AiFindingView[];
  aiSchedule?: AiScheduleView;
  aiContextProfiles?: AiContextProfileView[];
  aiIndexStatus?: AiIndexStatus;
  aiJobs?: AiJobView[];
  aiPermissions?: Record<string, boolean>;
  maps?: BrowserMap[];
  mapSnapshots?: BrowserMapSnapshot[];
  backupPolicy?: {
    intervalMinutes: number;
    retentionDays: number;
    archiveRetentionDays: number;
    lastBackupAt: string | null;
    encryptScheduled: boolean;
  };
  assetAttributions?: AssetAttributionView[];
}

interface BrowserState {
  settings: AppSettings;
  projects: BrowserProject[];
  activePath: string | null;
  appLockHash?: string | null;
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

function parseSearchQuery(query: string): {
  type: string | null;
  title: string[];
  body: string[];
  text: string[];
} {
  let type: string | null = null;
  const title: string[] = [];
  const body: string[] = [];
  const words: string[] = [];
  for (const word of query.split(/\s+/).filter(Boolean)) {
    const typeMatch = /^type:(book|chapter|scene)$/i.exec(word);
    if (typeMatch) {
      type = (typeMatch[1] ?? '').toLowerCase();
      continue;
    }
    const titleMatch = /^title:(.+)$/i.exec(word);
    if (titleMatch) {
      title.push(...searchTokens(titleMatch[1] ?? ''));
      continue;
    }
    const bodyMatch = /^body:(.+)$/i.exec(word);
    if (bodyMatch) {
      body.push(...searchTokens(bodyMatch[1] ?? ''));
      continue;
    }
    words.push(word);
  }
  return { type, title, body, text: searchTokens(words.join(' ')) };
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

function wikiField(
  templateId: string,
  fieldKey: string,
  label: string,
  fieldType: FieldDefinition['fieldType'],
  section: string,
  sortOrder: number,
  visibility = 'inherit',
): FieldDefinition {
  return {
    id: uuid(),
    templateId,
    fieldKey,
    label,
    fieldType,
    required: false,
    defaultValue: null,
    options: [],
    validation: {},
    reveal: {},
    section,
    sortOrder,
    visibility,
  };
}

function wikiType(
  id: string,
  name: string,
  description: string,
  sortOrder: number,
  fields: FieldDefinition[],
): EntityType {
  return {
    id,
    name,
    description,
    icon: null,
    color: null,
    isBuiltin: true,
    templateId: fields.length > 0 ? id : null,
    sortOrder,
    fields,
  };
}

function normaliseAliases(values: string[] | undefined): string[] {
  const seen = new Set<string>();
  const aliases: string[] = [];
  for (const value of values ?? []) {
    const alias = value.trim();
    if (alias === '') {
      continue;
    }
    const key = alias.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      aliases.push(alias);
    }
  }
  return aliases;
}

function createWiki(): BrowserWiki {
  const characterId = 'builtin-character';
  const characterFields = [
    wikiField(characterId, 'full_name', 'Full name', 'text', 'Identity', 10),
    wikiField(characterId, 'appearance', 'Appearance', 'rich_text', 'Appearance', 20),
    wikiField(characterId, 'personality', 'Personality', 'rich_text', 'Personality', 30),
    wikiField(characterId, 'background', 'Background', 'rich_text', 'Background', 40),
    wikiField(characterId, 'abilities', 'Abilities', 'rich_text', 'Abilities', 50),
    wikiField(characterId, 'goals', 'Goals and motivation', 'rich_text', 'Goals', 60),
    wikiField(characterId, 'secrets', 'Secrets', 'rich_text', 'Secrets', 70, 'author_only'),
    wikiField(characterId, 'notes', 'Author notes', 'rich_text', 'Notes', 80, 'author_only'),
  ];
  return {
    types: [
      wikiType(
        characterId,
        'Character',
        'People, protagonists, antagonists, and named figures.',
        10,
        characterFields,
      ),
      wikiType('builtin-location', 'Location', 'Places, regions, buildings, and landmarks.', 20, []),
      wikiType(
        'builtin-nation',
        'Nation or civilization',
        'States, peoples, and cultures.',
        30,
        [],
      ),
      wikiType(
        'builtin-organization',
        'Organization or faction',
        'Orders, guilds, and political groups.',
        40,
        [],
      ),
      wikiType('builtin-species', 'Species or race', 'Peoples and sapient kinds.', 50, []),
      wikiType('builtin-creature', 'Creature', 'Beasts, monsters, and non-sapient beings.', 60, []),
      wikiType('builtin-item', 'Item or artifact', 'Objects with narrative or historical weight.', 70, []),
      wikiType('builtin-weapon', 'Weapon or equipment', 'Tools of combat and travel.', 80, []),
      wikiType(
        'builtin-magic',
        'Magic system or technology',
        'Rules, powers, and technical systems.',
        90,
        [],
      ),
      wikiType('builtin-event', 'Historical event', 'Battles, treaties, discoveries, and disasters.', 100, []),
      wikiType('builtin-era', 'Historical period or era', 'Named spans of history.', 110, []),
      wikiType(
        'builtin-religion',
        'Religion or belief system',
        'Faiths, philosophies, and practices.',
        120,
        [],
      ),
      wikiType('builtin-language', 'Language', 'Languages, scripts, and dialects.', 130, []),
      wikiType(
        'builtin-concept',
        'Concept or term',
        'Ideas, titles, and vocabulary specific to the project.',
        140,
        [],
      ),
    ],
    entities: [],
    relationships: [],
  };
}

function ensureWiki(project: BrowserProject): BrowserWiki {
  if (!project.wiki) {
    project.wiki = createWiki();
    commit();
  }
  return project.wiki;
}
function ensureAssetAttributions(project: BrowserProject): AssetAttributionView[] {
  if (!project.assetAttributions) {
    project.assetAttributions = [];
    commit();
  }
  return project.assetAttributions;
}

function normalizeAssetPath(value: string): string {
  const path = value.trim().replace(/\\/g, '/');
  if (path === '' || path.startsWith('/') || path.split('/').includes('..')) {
    fail('Asset path must be relative and stay inside the project.');
  }
  if (path.length > 500) {
    fail('Asset path cannot exceed 500 characters.');
  }
  return path;
}

function attributionField(value: string | null | undefined, label: string, limit: number): string {
  const text = (value ?? '').trim();
  if (text.length > limit) {
    fail(`Asset attribution ${label} cannot exceed ${limit} characters.`);
  }
  return text;
}

function ensureMaps(project: BrowserProject): BrowserMap[] {
  if (!project.maps) {
    project.maps = [];
    commit();
  }
  for (const map of project.maps) {
    if (!map.features) {
      map.features = [];
      commit();
    }
    if (!map.layers || map.layers.length === 0) {
      map.layers = [
        {
          id: uuid(),
          mapId: map.id,
          title: 'Base',
          position: 0,
          visible: true,
          opacity: 1,
          locked: false,
        },
      ];
      commit();
    }
    for (const layer of map.layers) {
      if (layer.opacity === undefined) {
        layer.opacity = 1;
        commit();
      }
      if (layer.locked === undefined) {
        layer.locked = false;
        commit();
      }
      if (layer.blendMode === undefined) {
        layer.blendMode = 'normal';
        commit();
      }
      if (layer.groupName === undefined) {
        layer.groupName = '';
        commit();
      }
    }
  }
  return project.maps;
}

function mapSummary(map: BrowserMap): MapSummary {
  return {
    id: map.id,
    title: map.title,
    parentMapId: map.parentMapId,
    width: map.width,
    height: map.height,
  };
}

function mapView(project: BrowserProject, map: BrowserMap): MapView {
  const wiki = ensureWiki(project);
  return {
    id: map.id,
    title: map.title,
    parentMapId: map.parentMapId,
    backgroundPath: map.backgroundPath,
    width: map.width,
    height: map.height,
    grid: map.grid,
    layers: (map.layers ?? []).map((layer) => ({ ...layer })),
    features: (map.features ?? []).map((feature) => ({ ...feature })),
    markers: map.markers.map((marker) => ({
      id: marker.id,
      mapId: marker.mapId,
      layerId: marker.layerId,
      entityId: marker.entityId,
      entityName: marker.entityId
        ? (wiki.entities.find((entity) => entity.id === marker.entityId)?.name ?? null)
        : null,
      label: marker.label,
      x: marker.x,
      y: marker.y,
      visibility: marker.visibility,
      reveal: marker.reveal,
    })),
  };
}

function ensureCanon(project: BrowserProject): BrowserCanon[] {
  if (!project.canon || project.canon.length === 0) {
    project.canon = [
      {
        id: '00000000-0000-4000-8000-000000000001',
        name: 'Main',
        parentId: null,
        isDefault: true,
        createdAt: now(),
      },
    ];
  }
  return project.canon;
}


function wikiTypeFor(wiki: BrowserWiki, entity: BrowserEntity): EntityType | undefined {
  return wiki.types.find((type) => type.id === entity.typeId);
}

function entitySummary(wiki: BrowserWiki, entity: BrowserEntity): EntitySummary {
  return {
    id: entity.id,
    typeId: entity.typeId,
    typeName: wikiTypeFor(wiki, entity)?.name ?? 'Unknown type',
    name: entity.name,
    summary: entity.summary,
    aliases: [...entity.aliases].sort(),
    visibility: entity.visibility,
    canonBranchId: entity.canonBranchId ?? null,
    reveal: entity.reveal ?? {},
    createdAt: entity.createdAt,
    updatedAt: entity.updatedAt,
  };
}

function relationshipView(wiki: BrowserWiki, relationship: BrowserRelationship): RelationshipView {
  const from = wiki.entities.find((entity) => entity.id === relationship.fromEntityId);
  const to = wiki.entities.find((entity) => entity.id === relationship.toEntityId);
  return {
    id: relationship.id,
    fromEntityId: relationship.fromEntityId,
    fromName: from?.name ?? 'Unknown',
    toEntityId: relationship.toEntityId,
    toName: to?.name ?? 'Unknown',
    kind: relationship.kind,
    label: relationship.label,
    direction: relationship.direction,
    description: relationship.description,
    startDate: relationship.startDate,
    endDate: relationship.endDate,
    visibility: relationship.visibility,
    canonBranchId: relationship.canonBranchId ?? null,
    reveal: relationship.reveal ?? {},
  };
}

function referencesFor(entity: BrowserEntity): EntityReferenceView[] {
  return [...(entity.references ?? [])].sort((a, b) =>
    b.createdAt.localeCompare(a.createdAt),
  );
}

function entityDetail(wiki: BrowserWiki, entity: BrowserEntity): EntityDetail {
  const type = wikiTypeFor(wiki, entity);
  const definitions = type?.fields ?? [];
  const known = new Set(definitions.map((definition) => definition.fieldKey));
  const fields: EntityField[] = definitions.map((definition) => {
    const stored = entity.values[definition.fieldKey];
    return {
      fieldId: definition.id,
      fieldKey: definition.fieldKey,
      label: definition.label,
      fieldType: definition.fieldType,
      section: definition.section,
      value: stored ? stored.value : definition.defaultValue,
      visibility: stored?.visibility ?? definition.visibility,
      reveal: definition.reveal ?? {},
      custom: false,
    };
  });
  for (const [fieldKey, stored] of Object.entries(entity.values)) {
    if (known.has(fieldKey)) {
      continue;
    }
    fields.push({
      fieldId: null,
      fieldKey,
      label: fieldKey,
      fieldType: 'text',
      section: 'Custom',
      value: stored.value,
      visibility: stored.visibility ?? 'inherit',
      reveal: {},
      custom: true,
    });
  }
  return {
    id: entity.id,
    typeId: entity.typeId,
    typeName: type?.name ?? 'Unknown type',
    name: entity.name,
    summary: entity.summary,
    aliases: [...entity.aliases].sort(),
    visibility: entity.visibility,
    canonBranchId: entity.canonBranchId ?? null,
    reveal: entity.reveal ?? {},
    templateId: type?.templateId ?? null,
    createdAt: entity.createdAt,
    updatedAt: entity.updatedAt,
    fields,
    relationships: wiki.relationships
      .filter(
        (relationship) =>
          relationship.fromEntityId === entity.id || relationship.toEntityId === entity.id,
      )
      .map((relationship) => relationshipView(wiki, relationship)),
    references: referencesFor(entity),
  };
}

interface DetectedMention {
  id: string;
  entityId: string;
  documentId: string;
  documentTitle: string;
  surface: string;
  start: number;
  end: number;
  suggested: boolean;
  updatedAt: string;
}

function mentionId(
  documentId: string,
  entityId: string,
  start: number,
  end: number,
): string {
  return `${documentId}:${entityId}:${start}:${end}`;
}

function isMentionWord(character: string | undefined): boolean {
  return character !== undefined && /^[\p{L}\p{N}_'-]$/u.test(character);
}

function detectMentions(project: BrowserProject, wiki: BrowserWiki): DetectedMention[] {
  const documents: BrowserDoc[] = [];
  for (const book of project.books) {
    documents.push(book);
    for (const chapter of book.chapters) {
      documents.push(chapter);
      documents.push(...chapter.scenes);
    }
  }
  const candidates: Array<{ entityId: string; name: string }> = [];
  for (const entity of wiki.entities) {
    for (const name of [entity.name, ...entity.aliases]) {
      if (name.trim() !== '') {
        candidates.push({ entityId: entity.id, name });
      }
    }
  }

  const mentions: DetectedMention[] = [];
  for (const document of documents) {
    const lower = document.content.toLowerCase();
    const groups = new Map<string, { start: number; end: number; entities: Set<string> }>();
    for (const candidate of candidates) {
      const needle = candidate.name.toLowerCase();
      if ([...needle].length < 2) {
        continue;
      }
      let from = 0;
      while (from < lower.length) {
        const relative = lower.indexOf(needle, from);
        if (relative < 0) {
          break;
        }
        const start = relative;
        const end = start + needle.length;
        const before = lower.slice(0, start).slice(-1);
        const after = lower.slice(end, end + 1);
        if (!isMentionWord(before) && !isMentionWord(after)) {
          const key = `${start}:${end}`;
          const group = groups.get(key) ?? {
            start,
            end,
            entities: new Set<string>(),
          };
          group.entities.add(candidate.entityId);
          groups.set(key, group);
        }
        from = end;
      }
    }
    const spans = [...groups.values()].sort(
      (a, b) => a.start - b.start || b.end - a.end,
    );
    let lastEnd = 0;
    for (const span of spans) {
      if (span.start < lastEnd) {
        continue;
      }
      lastEnd = span.end;
      for (const entityId of span.entities) {
        mentions.push({
          id: mentionId(document.id, entityId, span.start, span.end),
          entityId,
          documentId: document.id,
          documentTitle: document.title,
          surface: document.content.slice(span.start, span.end),
          start: span.start,
          end: span.end,
          suggested: span.entities.size > 1,
          updatedAt: document.updatedAt,
        });
      }
    }
  }
  return mentions;
}

function mentionView(project: BrowserProject, mention: DetectedMention): MentionView {
  const document = findDoc(project, mention.documentId)?.doc;
  const content = document?.content ?? '';
  const from = Math.max(0, mention.start - 60);
  const to = Math.min(content.length, mention.end + 120);
  const text = content.slice(from, to).replace(/\s+/g, ' ').trim();
  const snippet = `${from > 0 ? '…' : ''}${text}${to < content.length ? '…' : ''}`;
  const status =
    project.mentionStatuses?.[mention.id] ??
    (mention.suggested ? 'suggested' : 'accepted');
  return {
    id: mention.id,
    entityId: mention.entityId,
    documentId: mention.documentId,
    documentTitle: mention.documentTitle,
    surface: mention.surface,
    startOffset: mention.start,
    endOffset: mention.end,
    status,
    snippet,
    createdAt: mention.updatedAt,
  };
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
    updateChannel: 'stable',
    syncServer: null,
    syncCaPem: null,
    syncDeviceToken: null,
    syncDeviceId: null,
    syncDeviceName: null,
  };
}

function defaultState(): BrowserState {
  return { settings: defaultSettings(), projects: [], activePath: null, appLockHash: null };
}

async function hashAppLockPassword(password: string): Promise<string> {
  const bytes = new TextEncoder().encode(password);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest))
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('');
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
      appLockHash: parsed.appLockHash ?? null,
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
      schemaVersion: 3,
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

function rewriteEntityLinks(
  content: string,
  entityId: string,
  policy: 'keep' | 'remove' | 'replace',
  replacement?: { id: string; name: string },
): string {
  const needle = `](istorya://entity/${entityId})`;
  let output = '';
  let cursor = 0;
  while (true) {
    const offset = content.indexOf(needle, cursor);
    if (offset < 0) {
      output += content.slice(cursor);
      break;
    }
    const labelStart = content.lastIndexOf('[', offset);
    if (labelStart < cursor) {
      output += content.slice(cursor, offset + needle.length);
      cursor = offset + needle.length;
      continue;
    }
    const label = content.slice(labelStart + 1, offset);
    output += content.slice(cursor, labelStart);
    if (policy === 'remove') {
      output += label;
    } else if (policy === 'replace' && replacement) {
      output += `[${replacement.name.replace(/]/g, '\\]')}](istorya://entity/${replacement.id})`;
    } else {
      output += content.slice(labelStart, offset + needle.length);
    }
    cursor = offset + needle.length;
  }
  return output;
}

function ensureReaderProfiles(project: BrowserProject): BrowserReaderProfile[] {
  const branches = ensureCanon(project);
  if (!project.readerProfiles || project.readerProfiles.length === 0) {
    project.readerProfiles = [
      {
        id: uuid(),
        name: 'Default reader',
        canonBranchId: branches.find((branch) => branch.isDefault)?.id ?? branches[0]?.id ?? '',
        createdAt: now(),
      },
    ];
  }
  project.readerProgress = project.readerProgress ?? {};
  return project.readerProfiles;
}

function stripReaderLinks(content: string, visibleIds: Set<string>): string {
  const pattern = /\[([^\]]*)\]\(istorya:\/\/entity\/([^)]+)\)/g;
  return content.replace(pattern, (whole, label: string, entityId: string) =>
    visibleIds.has(entityId) ? whole : label,
  );
}

function readerConditionMet(
  condition: unknown,
  revealed: Set<string>,
  manual: Record<string, boolean>,
  subjectType: string,
  subjectId: string,
): boolean {
  if (!condition || typeof condition !== 'object' || Array.isArray(condition)) {
    return false;
  }
  const record = condition as Record<string, unknown>;
  if (Array.isArray(record.all)) {
    return record.all.every((value) =>
      readerConditionMet(value, revealed, manual, subjectType, subjectId),
    );
  }
  if (Array.isArray(record.any)) {
    return record.any.some((value) =>
      readerConditionMet(value, revealed, manual, subjectType, subjectId),
    );
  }
  if ('not' in record) {
    return !readerConditionMet(record.not, revealed, manual, subjectType, subjectId);
  }
  for (const key of ['chapter', 'scene', 'book', 'event']) {
    if (typeof record[key] === 'string') {
      return revealed.has(record[key] as string);
    }
  }
  if ('manual' in record) {
    return manual[`${subjectType}:${subjectId}`] ?? false;
  }
  return false;
}

function readerSubjectVisible(
  visibility: string,
  reveal: unknown,
  subjectType: string,
  subjectId: string,
  revealed: Set<string>,
  manual: Record<string, boolean>,
): boolean {
  const override = manual[`${subjectType}:${subjectId}`];
  if (override !== undefined) {
    return override;
  }
  if (visibility === 'public') {
    return true;
  }
  if (visibility === 'progression_locked' || visibility === 'custom') {
    return readerConditionMet(reveal, revealed, manual, subjectType, subjectId);
  }
  return false;
}

export const browserApi: IstoryaApi = {
  async appLockStatus() {
    return Boolean(getState().appLockHash);
  },

  async setAppLockPassword(password: string, currentPassword?: string | null) {
    const trimmed = password.trim();
    if (trimmed.length < 8) {
      fail('App lock password must be at least 8 characters.');
    }
    if (trimmed.length > 200) {
      fail('App lock password cannot exceed 200 characters.');
    }
    const state = getState();
    if (state.appLockHash) {
      const currentHash = await hashAppLockPassword((currentPassword ?? '').trim());
      if (currentHash !== state.appLockHash) {
        fail('Current app lock password is incorrect.');
      }
    }
    state.appLockHash = await hashAppLockPassword(trimmed);
    commit();
    return true;
  },

  async verifyAppLockPassword(password: string) {
    const state = getState();
    if (!state.appLockHash) {
      return true;
    }
    return (await hashAppLockPassword(password.trim())) === state.appLockHash;
  },

  async lockApp(): Promise<void> {},

  async clearAppLockPassword(password: string) {
    const state = getState();
    if (!state.appLockHash) {
      return true;
    }
    if ((await hashAppLockPassword(password.trim())) !== state.appLockHash) {
      fail('Current app lock password is incorrect.');
    }
    state.appLockHash = null;
    commit();
    return true;
  },

  async getSettings() {
    return { ...getState().settings };
  },

  async updaterCheck(): Promise<UpdateInfo | null> {
    const channel = getState().settings.updateChannel;
    let response: Response;
    try {
      response = await fetch(UPDATE_MANIFESTS[channel], {
        headers: { Accept: 'application/json' },
      });
    } catch {
      fail('Could not reach the update channel. Check your connection and try again.');
    }
    if (response.status === 204 || response.status === 404) {
      return null;
    }
    if (!response.ok) {
      fail(`Update check failed with status ${response.status}.`);
    }
    const manifest = (await response.json()) as {
      version?: unknown;
      notes?: unknown;
      pub_date?: unknown;
    };
    if (typeof manifest.version !== 'string' || manifest.version.trim() === '') {
      fail('The update channel returned an invalid manifest.');
    }
    if (compareVersions(manifest.version, PREVIEW_VERSION) <= 0) {
      return null;
    }
    let publishedAt: number | null = null;
    if (typeof manifest.pub_date === 'string') {
      const parsed = Date.parse(manifest.pub_date);
      if (Number.isFinite(parsed)) {
        publishedAt = Math.floor(parsed / 1000);
      }
    }
    return {
      currentVersion: PREVIEW_VERSION,
      version: manifest.version,
      notes: typeof manifest.notes === 'string' ? manifest.notes : null,
      publishedAt,
      channel,
      confirmationToken: crypto.randomUUID(),
    };
  },

  async updaterInstall(_confirmationToken: string): Promise<void> {
    fail('Updates install only in the desktop application.');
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
      ...(patch.updateChannel !== undefined ? { updateChannel: patch.updateChannel } : {}),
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

  async aiDetectRuntimes(): Promise<DetectedRuntime[]> {
    return [];
  },

  async aiContext(profileId: string, query: string, limit = 60) {
    const view = await browserApi.readerView(profileId);
    const needle = query.trim().toLowerCase();
    const sources: string[] = [];
    let context = '';
    for (const book of view.books) {
      for (const chapter of book.chapters) {
        if (needle === '' || chapter.content.toLowerCase().includes(needle)) {
          context += `## ${chapter.title}\n${chapter.content}\n\n`;
          sources.push(`chapter:${chapter.id}`);
        }
      }
    }
    for (const entity of view.entities.slice(0, limit)) {
      context += `Entity ${entity.name} (${entity.typeName}) ${entity.summary}\n`;
      sources.push(`entity:${entity.id}`);
    }
    return { context, sources };
  },

  async aiEnqueueJob(
    task: string,
    prompt: string,
    profileId: string,
    contextProfileId?: string | null,
  ): Promise<AiJobView> {
    const project = activeProject(getState());
    ensureReaderProfiles(project).find((profile) => profile.id === profileId) ??
      fail('Reader profile not found.');
    if (prompt.trim() === '') {
      fail('Job prompt cannot be empty.');
    }
    const job: AiJobView = {
      id: uuid(),
      task,
      prompt: prompt.trim(),
      profileId,
      contextProfileId: contextProfileId ?? null,
      status: 'queued',
      findingId: null,
      error: '',
      createdAt: new Date().toISOString(),
    };
    project.aiJobs = project.aiJobs ?? [];
    project.aiJobs.unshift(job);
    commit();
    return job;
  },

  async aiPermissions(): Promise<AiPermissionView[]> {
    return [
      'writing_assistant',
      'grammar',
      'punctuation',
      'entity_extraction',
      'entity_recognition',
      'embeddings',
      'semantic_search',
      'indexing',
      'continuity',
      'summaries',
      'recommendations',
      'background_analysis',
      'model_runtime',
    ].map((capability) => ({
      capability,
      allowed: activeProject(getState()).aiPermissions?.[capability] ?? true,
    }));
  },

  async aiSetPermission(capability: string, allowed: boolean) {
    const project = activeProject(getState());
    project.aiPermissions = project.aiPermissions ?? {};
    project.aiPermissions[capability] = allowed;
    commit();
  },

  async aiJobs(limit = 50): Promise<AiJobView[]> {
    return [...(activeProject(getState()).aiJobs ?? [])].slice(0, limit);
  },

  async aiCancelJob(jobId: string) {
    const project = activeProject(getState());
    const job = (project.aiJobs ?? []).find((item) => item.id === jobId);
    if (!job) {
      fail('Job not found.');
    }
    job.status = 'cancelled';
    job.error = 'cancelled';
    commit();
  },

  async aiRetryJob(jobId: string) {
    const project = activeProject(getState());
    const job = (project.aiJobs ?? []).find((item) => item.id === jobId);
    if (!job) {
      fail('Job not found.');
    }
    job.status = 'queued';
    job.error = '';
    commit();
  },

  async aiStartJobs(): Promise<void> {
    await browserApi.aiProcessJobs();
  },

  async aiProcessJobs(): Promise<AiJobView[]> {
    const project = activeProject(getState());
    for (const job of project.aiJobs ?? []) {
      if (job.status === 'queued') {
        job.status = 'failed';
        job.error = 'No local AI runtime is available in the browser preview.';
      }
    }
    commit();
    return [...(project.aiJobs ?? [])];
  },

  async aiIndexStatus(): Promise<AiIndexStatus> {
    return (
      activeProject(getState()).aiIndexStatus ?? {
        sources: 0,
        updatedAt: null,
        updated: 0,
        unchanged: 0,
        removed: 0,
      }
    );
  },

  async aiReindex(): Promise<AiIndexStatus> {
    const project = activeProject(getState());
    const wiki = ensureWiki(project);
    const chapters = project.books.reduce(
      (total, book) => total + book.chapters.length + book.chapters.reduce(
        (sceneTotal, chapter) => sceneTotal + chapter.scenes.length,
        0,
      ),
      0,
    );
    project.aiIndexStatus = {
      sources: chapters + wiki.entities.length,
      updatedAt: new Date().toISOString(),
      updated: chapters + wiki.entities.length,
      unchanged: 0,
      removed: 0,
    };
    commit();
    return project.aiIndexStatus;
  },

  async aiContextProfiles(): Promise<AiContextProfileView[]> {
    return [...(activeProject(getState()).aiContextProfiles ?? [])];
  },

  async aiSaveContextProfile(id: string | null, name: string, instructions: string) {
    const project = activeProject(getState());
    if (name.trim() === '') {
      fail('Context profile name cannot be empty.');
    }
    const profiles = project.aiContextProfiles ?? [];
    const existing = id ? profiles.find((profile) => profile.id === id) : undefined;
    const now = new Date().toISOString();
    if (existing) {
      existing.name = name.trim();
      existing.instructions = instructions.trim();
      existing.updatedAt = now;
      commit();
      return existing;
    }
    const profile: AiContextProfileView = {
      id: uuid(),
      name: name.trim(),
      instructions: instructions.trim(),
      createdAt: now,
      updatedAt: now,
    };
    profiles.push(profile);
    project.aiContextProfiles = profiles;
    commit();
    return profile;
  },

  async languageCheck(): Promise<LanguageIssueView[]> {
    const project = activeProject(getState());
    const issues: LanguageIssueView[] = [];
    const scan = (documentId: string, title: string, content: string) => {
      if (issues.length >= 100) {
        return;
      }
      issues.push(
        ...scanLanguageDocument(documentId, title, content).slice(0, 100 - issues.length),
      );
    };
    for (const book of project.books) {
      scan(book.id, book.title, book.content);
      for (const chapter of book.chapters) {
        scan(chapter.id, chapter.title, chapter.content);
        for (const scene of chapter.scenes) {
          scan(scene.id, scene.title, scene.content);
        }
      }
    }
    return issues;
  },

  async aiRunAssistant() {
    fail('No local AI runtime is available in the browser preview.');
  },

  async aiRunCheck() {
    fail('No local AI runtime is available in the browser preview.');
  },

  async aiRunLanguageCheck() {
    fail('No local AI runtime is available in the browser preview.');
  },

  async aiListRuntimes(): Promise<AiRuntimeView[]> {
    return [...(activeProject(getState()).aiRuntimes ?? [])];
  },

  async aiAddRuntime(kind: string, endpoint: string, label: string) {
    const project = activeProject(getState());
    if (!/^http:\/\/(127\.0\.0\.1|localhost|\[::1\]):\d+/.test(endpoint)) {
      fail('AI runtimes must be on this device.');
    }
    const runtime: AiRuntimeView = {
      id: uuid(),
      kind,
      endpoint,
      label: label.trim() || kind,
      enabled: true,
      models: [],
    };
    project.aiRuntimes = project.aiRuntimes ?? [];
    project.aiRuntimes.push(runtime);
    commit();
    return runtime;
  },

  async aiRefreshRuntime(runtimeId: string): Promise<AiModelView[]> {
    const project = activeProject(getState());
    const runtime = (project.aiRuntimes ?? []).find((item) => item.id === runtimeId);
    if (!runtime) {
      fail('AI runtime not found.');
    }
    return runtime.models;
  },

  async aiRegisterModel(
    runtimeId: string,
    name: string,
    displayName: string,
    contextSize?: number | null,
  ) {
    const project = activeProject(getState());
    const runtime = (project.aiRuntimes ?? []).find((item) => item.id === runtimeId);
    if (!runtime) {
      fail('AI runtime not found.');
    }
    const model: AiModelView = {
      id: uuid(),
      runtimeId,
      name,
      displayName: displayName.trim() || name,
      contextSize: contextSize ?? null,
    };
    runtime.models.push(model);
    commit();
    return model;
  },

  async aiAssignments(): Promise<AiAssignmentView[]> {
    const project = activeProject(getState());
    return ['reasoning', 'writing_analysis', 'extraction', 'recognition', 'embeddings', 'summarization', 'continuity', 'research', 'classification']
      .map((task) => ({ task, modelId: project.aiAssignments?.[task] ?? null }));
  },

  async aiSetAssignment(task: string, modelId: string | null) {
    const project = activeProject(getState());
    project.aiAssignments = project.aiAssignments ?? {};
    project.aiAssignments[task] = modelId;
    commit();
  },

  async aiFindings(): Promise<AiFindingView[]> {
    return [...(activeProject(getState()).aiFindings ?? [])];
  },

  async aiCreateFinding(input: NewAiFindingInput) {
    const project = activeProject(getState());
    const now = new Date().toISOString();
    const finding: AiFindingView = {
      id: uuid(),
      assistant: input.assistant,
      severity: input.severity,
      confidence: Math.min(1, Math.max(0, input.confidence)),
      status: 'open',
      title: input.title,
      detail: input.detail,
      source: input.source,
      createdAt: now,
      updatedAt: now,
    };
    project.aiFindings = project.aiFindings ?? [];
    project.aiFindings.unshift(finding);
    commit();
    return finding;
  },

  async aiSetFindingStatus(findingId: string, status: string) {
    const project = activeProject(getState());
    const finding = (project.aiFindings ?? []).find((item) => item.id === findingId);
    if (!finding) {
      fail('Finding not found.');
    }
    finding.status = status;
    finding.updatedAt = new Date().toISOString();
    commit();
  },

  async aiSchedule(): Promise<AiScheduleView> {
    return activeProject(getState()).aiSchedule ?? { mode: 'manual', intervalSeconds: 0 };
  },

  async aiSetSchedule(mode: string, intervalSeconds: number) {
    const project = activeProject(getState());
    project.aiSchedule = { mode, intervalSeconds };
    commit();
    return project.aiSchedule;
  },

  async aiAssistants(): Promise<AiAssistantsView> {
    return {
      assistants: ['writing', 'continuity', 'worldbuilding', 'research', 'import', 'project'],
      tasks: ['reasoning', 'writing_analysis', 'extraction', 'recognition', 'embeddings', 'summarization', 'continuity', 'research', 'classification'],
    };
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
      wiki: createWiki(),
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

  async backupProject(): Promise<string> {
    const project = activeProject(getState());
    const slug =
      project.manifest.title
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '') || 'project';
    const filename = `${slug}-backup.json`;
    const url = URL.createObjectURL(
      new Blob([JSON.stringify(project, null, 2)], {
        type: 'application/json;charset=utf-8',
      }),
    );
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    return filename;
  },

  async listCanonBranches(): Promise<CanonBranch[]> {
    const project = activeProject(getState());
    const branches = ensureCanon(project);
    commit();
    return branches.map((branch) => ({ ...branch }));
  },

  async createCanonBranch(
    name: string,
    parentId?: string | null,
  ): Promise<CanonBranch> {
    const project = activeProject(getState());
    const branches = ensureCanon(project);
    if (parentId && !branches.some((branch) => branch.id === parentId)) {
      fail('Parent canon branch not found.');
    }
    const branch: BrowserCanon = {
      id: uuid(),
      name: name.trim() || 'Untitled canon',
      parentId: parentId ?? null,
      isDefault: false,
      createdAt: now(),
    };
    branches.push(branch);
    commit();
    return { ...branch };
  },

  async setDefaultCanonBranch(branchId: string): Promise<void> {
    const project = activeProject(getState());
    const branches = ensureCanon(project);
    if (!branches.some((branch) => branch.id === branchId)) {
      fail('Canon branch not found.');
    }
    for (const branch of branches) {
      branch.isDefault = branch.id === branchId;
    }
    commit();
  },

  async readDocument(documentId: string) {
    const found = findDoc(activeProject(getState()), documentId);
    if (!found) {
      fail('Document not found.');
    }
    return docPayload(found.doc);
  },

  async setDocumentStatus(documentId: string, status: string | null) {
    const found = findDoc(activeProject(getState()), documentId);
    if (!found) {
      fail('Document not found.');
    }
    const trimmed = status?.trim() ?? '';
    found.doc.status = trimmed === '' ? null : trimmed;
    found.doc.updatedAt = now();
    commit();
    return docPayload(found.doc);
  },

  async listReaderProfiles(): Promise<ReaderProfileView[]> {
    const project = activeProject(getState());
    return ensureReaderProfiles(project).map((profile) => ({ ...profile }));
  },

  async createReaderProfile(name: string, canonBranchId: string) {
    const project = activeProject(getState());
    const profiles = ensureReaderProfiles(project);
    const trimmed = name.trim();
    if (trimmed === '') {
      fail('Reader name cannot be empty.');
    }
    if (!ensureCanon(project).some((branch) => branch.id === canonBranchId)) {
      fail('Canon branch not found.');
    }
    const profile: BrowserReaderProfile = {
      id: uuid(),
      name: trimmed,
      canonBranchId,
      createdAt: now(),
    };
    profiles.push(profile);
    commit();
    return { ...profile };
  },

  async setReaderProfileBranch(profileId: string, canonBranchId: string) {
    const project = activeProject(getState());
    const profile = ensureReaderProfiles(project).find((item) => item.id === profileId);
    if (!profile) {
      fail('Reader profile not found.');
    }
    if (!ensureCanon(project).some((branch) => branch.id === canonBranchId)) {
      fail('Canon branch not found.');
    }
    profile.canonBranchId = canonBranchId;
    commit();
    return { ...profile };
  },

  async deleteReaderProfile(profileId: string) {
    const project = activeProject(getState());
    const profiles = ensureReaderProfiles(project);
    const index = profiles.findIndex((profile) => profile.id === profileId);
    if (index < 0) {
      fail('Reader profile not found.');
    }
    if (profiles.length <= 1) {
      fail('A project must keep at least one reader profile.');
    }
    profiles.splice(index, 1);
    delete project.readerProgress?.[profileId];
    commit();
  },

  async readerProgression(profileId: string): Promise<string[]> {
    const project = activeProject(getState());
    ensureReaderProfiles(project);
    return [...(project.readerProgress?.[profileId] ?? [])];
  },

  async revealForReader(profileId: string, documentId: string) {
    const project = activeProject(getState());
    ensureReaderProfiles(project).find((profile) => profile.id === profileId) ??
      fail('Reader profile not found.');
    const found = findDoc(project, documentId);
    if (!found) {
      fail('Document not found.');
    }
    const ids = new Set(project.readerProgress?.[profileId] ?? []);
    ids.add(documentId);
    for (const book of project.books) {
      if (book.id !== documentId) {
        for (const chapter of book.chapters) {
          if (chapter.id !== documentId) {
            continue;
          }
          for (const scene of chapter.scenes) {
            ids.add(scene.id);
          }
        }
        continue;
      }
      for (const chapter of book.chapters) {
        ids.add(chapter.id);
        for (const scene of chapter.scenes) {
          ids.add(scene.id);
        }
      }
    }
    project.readerProgress = project.readerProgress ?? {};
    project.readerProgress[profileId] = [...ids];
    commit();
  },

  async setManualReveal(
    profileId: string,
    subjectType: string,
    subjectId: string,
    revealed: boolean,
  ) {
    const project = activeProject(getState());
    ensureReaderProfiles(project).find((profile) => profile.id === profileId) ??
      fail('Reader profile not found.');
    project.manualReveals = project.manualReveals ?? {};
    project.manualReveals[profileId] = project.manualReveals[profileId] ?? {};
    project.manualReveals[profileId][`${subjectType}:${subjectId}`] = revealed;
    project.spoilerAudit = project.spoilerAudit ?? {};
    project.spoilerAudit[profileId] = project.spoilerAudit[profileId] ?? [];
    project.spoilerAudit[profileId].unshift({
      id: uuid(),
      profileId,
      subjectType,
      subjectId,
      action: revealed ? 'reveal' : 'conceal',
      createdAt: now(),
    });
    commit();
  },

  async clearManualReveal(profileId: string, subjectType: string, subjectId: string) {
    const project = activeProject(getState());
    ensureReaderProfiles(project).find((profile) => profile.id === profileId) ??
      fail('Reader profile not found.');
    project.manualReveals = project.manualReveals ?? {};
    delete project.manualReveals[profileId]?.[`${subjectType}:${subjectId}`];
    project.spoilerAudit = project.spoilerAudit ?? {};
    project.spoilerAudit[profileId] = project.spoilerAudit[profileId] ?? [];
    project.spoilerAudit[profileId].unshift({
      id: uuid(),
      profileId,
      subjectType,
      subjectId,
      action: 'revert',
      createdAt: now(),
    });
    commit();
  },

  async spoilerReport(profileId: string, limit = 200) {
    const project = activeProject(getState());
    const profile = ensureReaderProfiles(project).find((item) => item.id === profileId);
    if (!profile) {
      fail('Reader profile not found.');
    }
    const wiki = ensureWiki(project);
    const revealed = new Set(project.readerProgress?.[profileId] ?? []);
    const manual = project.manualReveals?.[profileId] ?? {};
    const report: Array<{
      subjectType: string;
      subjectId: string;
      label: string;
      visibility: string;
      visible: boolean;
      manual: boolean;
    }> = [];
    for (const entity of wiki.entities) {
      const visible =
        (!entity.canonBranchId || entity.canonBranchId === profile.canonBranchId) &&
        readerSubjectVisible(
          entity.visibility,
          entity.reveal,
          'entity',
          entity.id,
          revealed,
          manual,
        );
      report.push({
        subjectType: 'entity',
        subjectId: entity.id,
        label: entity.name,
        visibility: entity.visibility,
        visible,
        manual: manual[`entity:${entity.id}`] !== undefined,
      });
      if (report.length >= limit) {
        break;
      }
      if (entity.summary.trim() !== '') {
        report.push({
          subjectType: 'summary',
          subjectId: entity.id,
          label: `Summary: ${entity.name}`,
          visibility: entity.visibility,
          visible,
          manual: manual[`entity:${entity.id}`] !== undefined,
        });
        if (report.length >= limit) {
          break;
        }
      }
      const type = wikiTypeFor(wiki, entity);
      for (const definition of type?.fields ?? []) {
        const stored = entity.values[definition.fieldKey];
        if (!stored) {
          continue;
        }
        const visibility = stored.visibility ?? 'inherit';
        const fieldVisible =
          visible &&
          (visibility === 'inherit' ||
            readerSubjectVisible(
              visibility,
              definition.reveal,
              'field',
              definition.fieldKey,
              revealed,
              manual,
            ));
        report.push({
          subjectType: 'field',
          subjectId: `${entity.id}:${definition.fieldKey}`,
          label: definition.label,
          visibility,
          visible: fieldVisible,
          manual: manual[`field:${definition.fieldKey}`] !== undefined,
        });
        if (report.length >= limit) {
          break;
        }
      }
    }
    for (const relationship of wiki.relationships) {
      if (report.length >= limit) {
        break;
      }
      report.push({
        subjectType: 'relationship',
        subjectId: relationship.id,
        label: relationship.kind,
        visibility: relationship.visibility,
        visible: readerSubjectVisible(
          relationship.visibility,
          relationship.reveal,
          'relationship',
          relationship.id,
          revealed,
          manual,
        ),
        manual: manual[`relationship:${relationship.id}`] !== undefined,
      });
    }
    if (report.length < limit) {
      report.push({
        subjectType: 'reader_export',
        subjectId: profile.id,
        label: 'Reader exports (Markdown, HTML, EPUB, PDF)',
        visibility: 'reader_filtered',
        visible: true,
        manual: false,
      });
    }
    for (const finding of project.aiFindings ?? []) {
      if (report.length >= limit) {
        break;
      }
      report.push({
        subjectType: 'ai_output',
        subjectId: finding.id,
        label: finding.title,
        visibility: 'author_only',
        visible: false,
        manual: false,
      });
    }
    return report;
  },

  async progressionImpactPreview(proposedOrder: string[]): Promise<ProgressionImpactView[]> {
    const project = activeProject(getState());
    const profiles = ensureReaderProfiles(project);
    const chapters = [...project.books]
      .sort((left, right) => left.order - right.order)
      .flatMap((book) =>
        [...book.chapters]
          .sort((left, right) => left.order - right.order)
          .map((chapter) => ({ id: chapter.id, title: chapter.title })),
      );
    if (chapters.length === 0) {
      return [];
    }
    const proposed: string[] = [];
    for (const id of proposedOrder) {
      if (chapters.some((chapter) => chapter.id === id) && !proposed.includes(id)) {
        proposed.push(id);
      }
    }
    for (const chapter of chapters) {
      if (!proposed.includes(chapter.id)) {
        proposed.push(chapter.id);
      }
    }
    const previousRanks = new Map(chapters.map((chapter, index) => [chapter.id, index + 1]));
    const proposedRanks = new Map(proposed.map((id, index) => [id, index + 1]));
    const affected = new Map<string, { previous: number; proposed: number; change: string }>();
    for (const chapter of chapters) {
      const previous = previousRanks.get(chapter.id)!;
      const next = proposedRanks.get(chapter.id)!;
      if (previous !== next) {
        affected.set(chapter.id, {
          previous,
          proposed: next,
          change: next < previous ? 'earlier' : 'later',
        });
      }
    }
    if (affected.size === 0) {
      return [];
    }
    const conditionChapters = (condition: unknown): string[] => {
      const result: string[] = [];
      const visit = (value: unknown): void => {
        if (!value || typeof value !== 'object') {
          return;
        }
        const record = value as Record<string, unknown>;
        if (typeof record.chapter === 'string' && !result.includes(record.chapter)) {
          result.push(record.chapter);
        }
        for (const key of ['all', 'any']) {
          if (Array.isArray(record[key])) {
            for (const item of record[key] as unknown[]) {
              visit(item);
            }
          }
        }
        if (record.not !== undefined) {
          visit(record.not);
        }
      };
      visit(condition);
      return result;
    };
    const wiki = ensureWiki(project);
    const maps = ensureMaps(project);
    const report: ProgressionImpactView[] = [];
    const push = (
      profile: BrowserReaderProfile,
      revealed: Set<string>,
      subjectType: string,
      subjectId: string,
      label: string,
      condition: unknown,
    ): void => {
      for (const chapterId of conditionChapters(condition)) {
        if (revealed.has(chapterId)) {
          continue;
        }
        const change = affected.get(chapterId);
        if (!change) {
          continue;
        }
        report.push({
          profileId: profile.id,
          profileName: profile.name,
          subjectType,
          subjectId,
          label,
          chapterId,
          chapterTitle: chapters.find((chapter) => chapter.id === chapterId)?.title ?? '',
          change: change.change,
          previousPosition: change.previous,
          proposedPosition: change.proposed,
        });
        return;
      }
    };
    for (const profile of profiles) {
      const revealed = new Set(project.readerProgress?.[profile.id] ?? []);
      for (const entity of wiki.entities) {
        push(profile, revealed, 'entity', entity.id, entity.name, entity.reveal);
        const type = wikiTypeFor(wiki, entity);
        for (const definition of type?.fields ?? []) {
          if (entity.values[definition.fieldKey]) {
            push(
              profile,
              revealed,
              'field',
              `${entity.id}:${definition.fieldKey}`,
              `${entity.name} / ${definition.label}`,
              definition.reveal,
            );
          }
        }
        for (const reference of entity.references ?? []) {
          push(profile, revealed, 'reference', reference.id, reference.label, reference.reveal);
        }
      }
      for (const relationship of wiki.relationships) {
        const from = wiki.entities.find((entity) => entity.id === relationship.fromEntityId);
        const to = wiki.entities.find((entity) => entity.id === relationship.toEntityId);
        push(
          profile,
          revealed,
          'relationship',
          relationship.id,
          `${from?.name ?? 'Unknown'} → ${to?.name ?? 'Unknown'}`,
          relationship.reveal,
        );
      }
      for (const map of maps) {
        for (const marker of map.markers) {
          push(profile, revealed, 'marker', marker.id, marker.label, marker.reveal);
        }
        for (const feature of map.features ?? []) {
          push(profile, revealed, 'feature', feature.id, feature.label, feature.reveal);
        }
      }
    }
    return report.sort(
      (left, right) =>
        left.profileName.localeCompare(right.profileName) ||
        left.subjectType.localeCompare(right.subjectType) ||
        left.label.localeCompare(right.label),
    );
  },

  async spoilerAudit(profileId: string, limit = 50) {
    const project = activeProject(getState());
    ensureReaderProfiles(project).find((profile) => profile.id === profileId) ??
      fail('Reader profile not found.');
    return (project.spoilerAudit?.[profileId] ?? []).slice(0, Math.max(1, limit));
  },

  async advanceReader(profileId: string): Promise<string | null> {
    const project = activeProject(getState());
    const profiles = ensureReaderProfiles(project);
    if (!profiles.some((profile) => profile.id === profileId)) {
      fail('Reader profile not found.');
    }
    const revealed = new Set(project.readerProgress?.[profileId] ?? []);
    for (const book of project.books) {
      for (const chapter of book.chapters) {
        if (!revealed.has(chapter.id)) {
          await browserApi.revealForReader(profileId, chapter.id);
          return chapter.id;
        }
      }
    }
    return null;
  },

  async resetReaderProgress(profileId: string) {
    const project = activeProject(getState());
    ensureReaderProfiles(project).find((profile) => profile.id === profileId) ??
      fail('Reader profile not found.');
    project.readerProgress = project.readerProgress ?? {};
    project.readerProgress[profileId] = [];
    commit();
  },

  async readerBookmarks(profileId: string) {
    const project = activeProject(getState());
    ensureReaderProfiles(project).find((profile) => profile.id === profileId) ??
      fail('Reader profile not found.');
    return (project.readerBookmarks ?? [])
      .filter((bookmark) => bookmark.profileId === profileId)
      .map(({ profileId: _profileId, ...bookmark }) => bookmark);
  },

  async addReaderBookmark(profileId: string, documentId: string, label = '') {
    const project = activeProject(getState());
    ensureReaderProfiles(project).find((profile) => profile.id === profileId) ??
      fail('Reader profile not found.');
    const revealed = new Set(project.readerProgress?.[profileId] ?? []);
    if (!revealed.has(documentId)) {
      fail('Only revealed documents can be bookmarked.');
    }
    const bookmark: ReaderBookmarkView & { profileId: string } = {
      id: uuid(),
      profileId,
      documentId,
      label: label.trim(),
      createdAt: now(),
    };
    project.readerBookmarks = project.readerBookmarks ?? [];
    project.readerBookmarks.push(bookmark);
    commit();
    const { profileId: _profileId, ...view } = bookmark;
    return view;
  },

  async deleteReaderBookmark(bookmarkId: string) {
    const project = activeProject(getState());
    const entries = project.readerBookmarks ?? [];
    const index = entries.findIndex((bookmark) => bookmark.id === bookmarkId);
    if (index < 0) {
      fail('Bookmark not found.');
    }
    entries.splice(index, 1);
    commit();
  },

  async readerAnnotations(profileId: string) {
    const project = activeProject(getState());
    ensureReaderProfiles(project).find((profile) => profile.id === profileId) ??
      fail('Reader profile not found.');
    return (project.readerAnnotations ?? [])
      .filter((annotation) => annotation.profileId === profileId)
      .map(({ profileId: _profileId, ...annotation }) => annotation);
  },

  async addReaderAnnotation(
    profileId: string,
    documentId: string,
    quote: string,
    note: string,
  ) {
    const project = activeProject(getState());
    ensureReaderProfiles(project).find((profile) => profile.id === profileId) ??
      fail('Reader profile not found.');
    const revealed = new Set(project.readerProgress?.[profileId] ?? []);
    if (!revealed.has(documentId)) {
      fail('Only revealed documents can be annotated.');
    }
    if (note.trim() === '') {
      fail('Annotation note cannot be empty.');
    }
    const annotation: ReaderAnnotationView & { profileId: string } = {
      id: uuid(),
      profileId,
      documentId,
      quote: quote.trim(),
      note: note.trim(),
      createdAt: now(),
    };
    project.readerAnnotations = project.readerAnnotations ?? [];
    project.readerAnnotations.push(annotation);
    commit();
    const { profileId: _profileId, ...view } = annotation;
    return view;
  },

  async deleteReaderAnnotation(annotationId: string) {
    const project = activeProject(getState());
    const entries = project.readerAnnotations ?? [];
    const index = entries.findIndex((annotation) => annotation.id === annotationId);
    if (index < 0) {
      fail('Annotation not found.');
    }
    entries.splice(index, 1);
    commit();
  },

  async readerExportMarkdown(profileId: string): Promise<string> {
    const view = await browserApi.readerView(profileId);
    let output = `# ${view.profile.name} — reader view\n\n`;
    for (const book of view.books) {
      output += `# ${book.title}\n\n`;
      for (const chapter of book.chapters) {
        output += `## ${chapter.title}\n\n${chapter.content}\n\n`;
        for (const scene of chapter.scenes) {
          output += `### ${scene.title}\n\n${scene.content}\n\n`;
        }
      }
    }
    if (view.entities.length > 0) {
      output += '# Companion\n\n';
      for (const entity of view.entities) {
        output += `## ${entity.name} (${entity.typeName})\n\n${entity.summary}\n\n`;
      }
    }
    return output;
  },

  async readerSearch(profileId: string, query: string, limit = 30) {
    const project = activeProject(getState());
    ensureReaderProfiles(project).find((profile) => profile.id === profileId) ??
      fail('Reader profile not found.');
    const revealed = new Set(project.readerProgress?.[profileId] ?? []);
    const manuscript = await browserApi.searchProject(query, Math.max(limit, 10));
    const hits = manuscript.hits.filter((hit) => revealed.has(hit.docId)).slice(0, limit);
    const view = await browserApi.readerView(profileId);
    const needle = query.trim().toLowerCase();
    const entities = view.entities
      .filter(
        (entity) =>
          needle === '' ||
          entity.name.toLowerCase().includes(needle) ||
          entity.summary.toLowerCase().includes(needle) ||
          entity.aliases.some((alias) => alias.toLowerCase().includes(needle)) ||
          entity.fields.some((field) =>
            JSON.stringify(field.value ?? '').toLowerCase().includes(needle),
          ) ||
          entity.relationships.some((relationship) =>
            `${relationship.kind} ${relationship.label} ${relationship.description}`
              .toLowerCase()
              .includes(needle),
          ),
      )
      .slice(0, limit);
    return {
      query: query.trim(),
      total: hits.length + entities.length,
      hits,
      entities,
    };
  },

  async relationshipGraph(profileId?: string | null): Promise<RelationshipGraphView> {
    const project = activeProject(getState());
    if (profileId) {
      const view = await browserApi.readerView(profileId);
      const nodes = view.entities.map((entity) => ({
        id: entity.id,
        name: entity.name,
        typeId: entity.typeId,
        typeName: entity.typeName,
      }));
      const nodeIds = new Set(nodes.map((node) => node.id));
      const edges = new Map<
        string,
        {
          id: string;
          fromEntityId: string;
          toEntityId: string;
          kind: string;
          label: string;
          direction: string;
          startDate: string | null;
          endDate: string | null;
        }
      >();
      for (const entity of view.entities) {
        for (const relationship of entity.relationships) {
          if (!nodeIds.has(relationship.fromEntityId) || !nodeIds.has(relationship.toEntityId)) {
            continue;
          }
          edges.set(relationship.id, {
            id: relationship.id,
            fromEntityId: relationship.fromEntityId,
            toEntityId: relationship.toEntityId,
            kind: relationship.kind,
            label: relationship.label,
            direction: relationship.direction,
            startDate: relationship.startDate,
            endDate: relationship.endDate,
          });
        }
      }
      return { nodes, edges: [...edges.values()] };
    }
    const wiki = ensureWiki(project);
    return {
      nodes: wiki.entities.map((entity) => ({
        id: entity.id,
        name: entity.name,
        typeId: entity.typeId,
        typeName: wiki.types.find((type) => type.id === entity.typeId)?.name ?? 'Unknown',
      })),
      edges: wiki.relationships.map((relationship) => ({
        id: relationship.id,
        fromEntityId: relationship.fromEntityId,
        toEntityId: relationship.toEntityId,
        kind: relationship.kind,
        label: relationship.label,
        direction: relationship.direction,
        startDate: relationship.startDate,
        endDate: relationship.endDate,
      })),
    };
  },


  async listMaps() {
    const project = activeProject(getState());
    return ensureMaps(project).map(mapSummary);
  },

  async createMap(input: NewMapInput) {
    const project = activeProject(getState());
    const title = input.title.trim();
    if (title === '') {
      fail('Map title cannot be empty.');
    }
    const templates: Record<
      string,
      { layers: string[]; grid: { size: number; visible: boolean; scale?: number; unit?: string; shape?: string } }
    > = {
      blank: { layers: ['Base'], grid: { size: 50, visible: true } },
      regional: {
        layers: ['Terrain', 'Water', 'Routes', 'Labels'],
        grid: { size: 25, visible: true, scale: 100, unit: 'km', shape: 'square' },
      },
      city: {
        layers: ['Districts', 'Streets', 'Landmarks'],
        grid: { size: 20, visible: true, scale: 50, unit: 'm', shape: 'square' },
      },
      dungeon: {
        layers: ['Rooms', 'Doors', 'Notes'],
        grid: { size: 10, visible: true, scale: 5, unit: 'ft', shape: 'square' },
      },
    };
    const templateName = (input.template ?? 'blank').trim().toLowerCase() || 'blank';
    const template = templates[templateName];
    if (!template) {
      fail('Unknown map template.');
    }
    const mapId = uuid();
    const map: BrowserMap = {
      id: mapId,
      title,
      parentMapId: input.parentMapId ?? null,
      backgroundPath: null,
      width: input.width ?? 1600,
      height: input.height ?? 1000,
      grid: template.grid,
      layers: template.layers.map((layerTitle, position) => ({
        id: uuid(),
        mapId,
        title: layerTitle,
        position,
        visible: true,
        opacity: 1,
        locked: false,
        blendMode: 'normal',
        groupName: '',
      })),
      features: [],
      markers: [],
      createdAt: now(),
    };
    ensureMaps(project).push(map);
    commit();
    return mapView(project, map);
  },

  async getMap(mapId: string) {
    const project = activeProject(getState());
    const map = ensureMaps(project).find((item) => item.id === mapId);
    if (!map) {
      fail('Map not found.');
    }
    return mapView(project, map);
  },

  async updateMap(mapId: string, input: UpdateMapInput) {
    const project = activeProject(getState());
    const map = ensureMaps(project).find((item) => item.id === mapId);
    if (!map) {
      fail('Map not found.');
    }
    if (input.title !== undefined) {
      const title = input.title.trim();
      if (title === '') {
        fail('Map title cannot be empty.');
      }
      map.title = title;
    }
    if (input.width !== undefined) map.width = input.width;
    if (input.height !== undefined) map.height = input.height;
    if (input.grid !== undefined) map.grid = input.grid;
    commit();
    return mapView(project, map);
  },

  async deleteMap(mapId: string) {
    const project = activeProject(getState());
    const maps = ensureMaps(project);
    const index = maps.findIndex((item) => item.id === mapId);
    if (index < 0) {
      fail('Map not found.');
    }
    maps.splice(index, 1);
    commit();
  },

  async createMapMarker(input: NewMapMarkerInput) {
    const project = activeProject(getState());
    const maps = ensureMaps(project);
    const map = maps.find((item) => item.id === input.mapId);
    if (!map) {
      fail('Map not found.');
    }
    const wiki = ensureWiki(project);
    const entity = input.entityId
      ? wiki.entities.find((item) => item.id === input.entityId)
      : undefined;
    if (input.entityId && !entity) {
      fail('Marker entity not found.');
    }
    if (input.x < 0 || input.y < 0 || input.x > map.width || input.y > map.height) {
      fail('Marker position is outside the map.');
    }
    const marker: BrowserMapMarker = {
      id: uuid(),
      mapId: map.id,
      layerId: input.layerId ?? map.layers?.[0]?.id ?? null,
      entityId: entity?.id ?? null,
      label: input.label?.trim() || entity?.name || 'Marker',
      x: input.x,
      y: input.y,
      visibility: input.visibility ?? 'public',
      reveal: input.reveal ?? {},
      createdAt: now(),
    };
    map.markers.push(marker);
    commit();
    return mapView(project, map).markers.find((item) => item.id === marker.id)!;
  },

  async updateMapMarker(markerId: string, input: UpdateMapMarkerInput) {
    const project = activeProject(getState());
    const map = ensureMaps(project).find((item) =>
      item.markers.some((marker) => marker.id === markerId),
    );
    const marker = map?.markers.find((item) => item.id === markerId);
    if (!map || !marker) {
      fail('Marker not found.');
    }
    if (input.label !== undefined) {
      marker.label = input.label.trim() || marker.label;
    }
    if (input.x !== undefined) marker.x = input.x;
    if (input.y !== undefined) marker.y = input.y;
    if (input.layerId !== undefined) marker.layerId = input.layerId;
    if (input.entityId !== undefined) {
      if (input.entityId) {
        const wiki = ensureWiki(project);
        if (!wiki.entities.some((entity) => entity.id === input.entityId)) {
          fail('Marker entity not found.');
        }
        marker.entityId = input.entityId;
      } else {
        marker.entityId = null;
      }
    }
    if (input.visibility !== undefined) marker.visibility = input.visibility;
    if (input.reveal !== undefined) marker.reveal = input.reveal;
    if (marker.x < 0 || marker.y < 0 || marker.x > map.width || marker.y > map.height) {
      fail('Marker position is outside the map.');
    }
    commit();
    return mapView(project, map).markers.find((item) => item.id === markerId)!;
  },

  async deleteMapMarker(markerId: string) {
    const project = activeProject(getState());
    const map = ensureMaps(project).find((item) =>
      item.markers.some((marker) => marker.id === markerId),
    );
    if (!map) {
      fail('Marker not found.');
    }
    map.markers = map.markers.filter((marker) => marker.id !== markerId);
    commit();
  },

  async setMapBackground(mapId: string, fileName: string, bytes: Uint8Array) {
    const project = activeProject(getState());
    const map = ensureMaps(project).find((item) => item.id === mapId);
    if (!map) {
      fail('Map not found.');
    }
    const extension = fileName.split('.').pop()?.toLowerCase() ?? '';
    const mime =
      extension === 'jpg' || extension === 'jpeg'
        ? 'image/jpeg'
        : extension === 'webp'
          ? 'image/webp'
          : extension === 'gif'
            ? 'image/gif'
            : extension === 'png'
              ? 'image/png'
              : '';
    if (!mime) {
      fail('Background must be a PNG, JPEG, WebP, or GIF image.');
    }
    let binary = '';
    for (const byte of bytes) {
      binary += String.fromCharCode(byte);
    }
    map.backgroundPath = `data:${mime};base64,${btoa(binary)}`;
    commit();
    return mapView(project, map);
  },

  async mapBackground(mapId: string): Promise<[string, Uint8Array]> {
    const project = activeProject(getState());
    const map = ensureMaps(project).find((item) => item.id === mapId);
    if (!map?.backgroundPath) {
      fail('Map has no background.');
    }
    const match = /^data:([^;]+);base64,(.*)$/.exec(map.backgroundPath);
    if (!match) {
      fail('Map background is unavailable.');
    }
    const binary = atob(match[2]!);
    const bytes = new Uint8Array(binary.length);
    for (let index = 0; index < binary.length; index += 1) {
      bytes[index] = binary.charCodeAt(index);
    }
    return [match[1]!, bytes];
  },

  async clearMapBackground(mapId: string) {
    const project = activeProject(getState());
    const map = ensureMaps(project).find((item) => item.id === mapId);
    if (!map) {
      fail('Map not found.');
    }
    map.backgroundPath = null;
    commit();
    return mapView(project, map);
  },

  async createMapLayer(mapId: string, title: string) {
    const project = activeProject(getState());
    const map = ensureMaps(project).find((item) => item.id === mapId);
    if (!map) {
      fail('Map not found.');
    }
    const name = title.trim();
    if (!name) {
      fail('Layer title cannot be empty.');
    }
    const layers = map.layers ?? [];
    const layer: BrowserMapLayer = {
      id: uuid(),
      mapId,
      title: name,
      position: layers.reduce((highest, item) => Math.max(highest, item.position), -1) + 1,
      visible: true,
      opacity: 1,
      locked: false,
    };
    map.layers = [...layers, layer];
    commit();
    return layer;
  },

  async updateMapLayer(layerId: string, title: string | null, visible: boolean | null) {
    const project = activeProject(getState());
    const map = ensureMaps(project).find((item) =>
      (item.layers ?? []).some((layer) => layer.id === layerId),
    );
    const layer = map?.layers?.find((item) => item.id === layerId);
    if (!layer) {
      fail('Layer not found.');
    }
    if (title !== null) {
      const name = title.trim();
      if (!name) {
        fail('Layer title cannot be empty.');
      }
      layer.title = name;
    }
    if (visible !== null) {
      layer.visible = visible;
    }
    commit();
    return layer;
  },

  async setMapLayerProperties(
    layerId: string,
    opacity: number | null,
    locked: boolean | null,
  ) {
    const project = activeProject(getState());
    const map = ensureMaps(project).find((item) =>
      (item.layers ?? []).some((layer) => layer.id === layerId),
    );
    const layer = map?.layers?.find((item) => item.id === layerId);
    if (!layer) {
      fail('Layer not found.');
    }
    if (opacity !== null) {
      if (!Number.isFinite(opacity) || opacity < 0 || opacity > 1) {
        fail('Layer opacity must be between 0 and 1.');
      }
      layer.opacity = opacity;
    }
    if (locked !== null) {
      layer.locked = locked;
    }
    commit();
    return layer;
  },

  async setMapLayerAppearance(
    layerId: string,
    blendMode: string | null,
    groupName: string | null,
  ) {
    const project = activeProject(getState());
    const map = ensureMaps(project).find((item) =>
      (item.layers ?? []).some((layer) => layer.id === layerId),
    );
    const layer = map?.layers?.find((item) => item.id === layerId);
    if (!layer) {
      fail('Layer not found.');
    }
    if (blendMode !== null) {
      if (
        !['normal', 'multiply', 'screen', 'overlay', 'darken', 'lighten'].includes(
          blendMode,
        )
      ) {
        fail('Layer blend mode is not supported.');
      }
      layer.blendMode = blendMode;
    }
    if (groupName !== null) {
      const trimmed = groupName.trim();
      if (trimmed.length > 80) {
        fail('Layer group name cannot exceed 80 characters.');
      }
      layer.groupName = trimmed;
    }
    commit();
    return layer;
  },

  async moveMapLayer(layerId: string, delta: number) {
    const project = activeProject(getState());
    const map = ensureMaps(project).find((item) =>
      (item.layers ?? []).some((layer) => layer.id === layerId),
    );
    if (!map?.layers) {
      fail('Layer not found.');
    }
    const layers = [...map.layers].sort((a, b) => a.position - b.position);
    const index = layers.findIndex((layer) => layer.id === layerId);
    if (index < 0) {
      fail('Layer not found.');
    }
    const targetIndex = Math.max(0, Math.min(layers.length - 1, index + delta));
    if (targetIndex !== index) {
      const target = layers[targetIndex]!;
      const current = layers[index]!;
      const position = current.position;
      current.position = target.position;
      target.position = position;
    }
    commit();
    return [...map.layers].sort((a, b) => a.position - b.position);
  },

  async duplicateMapLayer(layerId: string) {
    const project = activeProject(getState());
    const map = ensureMaps(project).find((item) =>
      (item.layers ?? []).some((layer) => layer.id === layerId),
    );
    if (!map?.layers) {
      fail('Layer not found.');
    }
    const source = map.layers.find((layer) => layer.id === layerId);
    if (!source) {
      fail('Layer not found.');
    }
    const id = uuid();
    for (const layer of map.layers) {
      if (layer.position > source.position) {
        layer.position += 1;
      }
    }
    const copy: BrowserMapLayer = {
      id,
      mapId: map.id,
      title: `${source.title} copy`,
      position: source.position + 1,
      visible: source.visible,
      opacity: source.opacity ?? 1,
      locked: source.locked ?? false,
    };
    map.layers.push(copy);
    map.features = [
      ...(map.features ?? []),
      ...(map.features ?? [])
        .filter((feature) => feature.layerId === layerId)
        .map((feature) => ({ ...feature, id: uuid(), layerId: id })),
    ];
    map.markers = [
      ...map.markers,
      ...map.markers
        .filter((marker) => marker.layerId === layerId)
        .map((marker) => ({ ...marker, id: uuid(), layerId: id })),
    ];
    commit();
    return copy;
  },

  async deleteMapLayer(layerId: string) {
    const project = activeProject(getState());
    const map = ensureMaps(project).find((item) =>
      (item.layers ?? []).some((layer) => layer.id === layerId),
    );
    if (!map?.layers) {
      fail('Layer not found.');
    }
    if (map.layers.length <= 1) {
      fail('A map needs at least one layer.');
    }
    map.layers = map.layers.filter((layer) => layer.id !== layerId);
    for (const marker of map.markers) {
      if (marker.layerId === layerId) {
        marker.layerId = null;
      }
    }
    commit();
  },

  async createMapFeature(input: NewMapFeatureInput) {
    const project = activeProject(getState());
    const map = ensureMaps(project).find((item) => item.id === input.mapId);
    if (!map) {
      fail('Map not found.');
    }
    const minimum = input.kind === 'terrain' ? 3 : 2;
    if (input.points.length < minimum) {
      fail('The feature has too few points.');
    }
    if (input.points.some(([x, y]) => x < 0 || y < 0 || x > map.width || y > map.height)) {
      fail('A feature point is outside the map.');
    }
    if (input.layerId && !(map.layers ?? []).some((layer) => layer.id === input.layerId)) {
      fail('Layer not found.');
    }
    const texture = input.texture ?? '';
    if (!['', 'grass', 'water', 'hatch', 'dots'].includes(texture)) {
      fail('Feature texture is not supported.');
    }
    if (
      input.pressure !== undefined &&
      (!Number.isFinite(input.pressure) || input.pressure < 0 || input.pressure > 1)
    ) {
      fail('Feature pressure must be between 0 and 1.');
    }
    const feature: BrowserMapFeature = {
      id: uuid(),
      mapId: map.id,
      layerId: input.layerId ?? map.layers?.[0]?.id ?? null,
      kind: input.kind,
      label:
        input.label?.trim() ||
        (input.kind === 'terrain' ? 'Terrain' : input.kind === 'river' ? 'River' : 'Road'),
      points: input.points.map(([x, y]) => [x, y]),
      color: input.color ?? '#6b8f71',
      visibility: input.visibility ?? 'public',
      reveal: input.reveal ?? {},
      texture,
      pressure: input.pressure ?? 0.5,
    };
    map.features = [...(map.features ?? []), feature];
    commit();
    return feature;
  },

  async updateMapFeature(featureId: string, input: UpdateMapFeatureInput) {
    const project = activeProject(getState());
    const map = ensureMaps(project).find((item) =>
      (item.features ?? []).some((feature) => feature.id === featureId),
    );
    const feature = map?.features?.find((item) => item.id === featureId);
    if (!map || !feature) {
      fail('Feature not found.');
    }
    if (input.label !== undefined) feature.label = input.label.trim() || feature.label;
    if (input.points !== undefined) feature.points = input.points;
    if (input.color !== undefined) feature.color = input.color;
    if (input.layerId !== undefined) feature.layerId = input.layerId;
    if (input.visibility !== undefined) feature.visibility = input.visibility;
    if (input.reveal !== undefined) feature.reveal = input.reveal;
    if (input.texture !== undefined) {
      if (!['', 'grass', 'water', 'hatch', 'dots'].includes(input.texture)) {
        fail('Feature texture is not supported.');
      }
      feature.texture = input.texture;
    }
    if (input.pressure !== undefined) {
      if (!Number.isFinite(input.pressure) || input.pressure < 0 || input.pressure > 1) {
        fail('Feature pressure must be between 0 and 1.');
      }
      feature.pressure = input.pressure;
    }
    if (feature.points.some(([x, y]) => x < 0 || y < 0 || x > map.width || y > map.height)) {
      fail('A feature point is outside the map.');
    }
    commit();
    return feature;
  },

  async deleteMapFeature(featureId: string) {
    const project = activeProject(getState());
    const map = ensureMaps(project).find((item) =>
      (item.features ?? []).some((feature) => feature.id === featureId),
    );
    if (!map) {
      fail('Feature not found.');
    }
    map.features = (map.features ?? []).filter((feature) => feature.id !== featureId);
    commit();
  },

  async createMapSnapshot(mapId: string, title: string) {
    const project = activeProject(getState());
    const map = ensureMaps(project).find((item) => item.id === mapId);
    if (!map) {
      fail('Map not found.');
    }
    const name = title.trim();
    if (!name) {
      fail('Snapshot title cannot be empty.');
    }
    const snapshot: BrowserMapSnapshot = {
      id: uuid(),
      mapId,
      title: name,
      markerCount: map.markers.length,
      data: JSON.stringify(map),
      createdAt: now(),
    };
    project.mapSnapshots = [...(project.mapSnapshots ?? []), snapshot];
    commit();
    return snapshot;
  },

  async mapSnapshots(mapId: string) {
    const project = activeProject(getState());
    return (project.mapSnapshots ?? [])
      .filter((snapshot) => snapshot.mapId === mapId)
      .sort((left, right) => right.createdAt.localeCompare(left.createdAt));
  },

  async mapSnapshot(snapshotId: string) {
    const project = activeProject(getState());
    const snapshot = project.mapSnapshots?.find((item) => item.id === snapshotId);
    if (!snapshot) {
      fail('Snapshot not found.');
    }
    const saved = JSON.parse(snapshot.data) as BrowserMap;
    saved.id = snapshot.mapId;
    saved.markers = saved.markers.map((marker) => ({ ...marker, mapId: snapshot.mapId }));
    return mapView(project, saved);
  },

  async restoreMapLayerFromSnapshot(snapshotId: string, layerId: string) {
    const project = activeProject(getState());
    const snapshot = project.mapSnapshots?.find((item) => item.id === snapshotId);
    if (!snapshot) {
      fail('Snapshot not found.');
    }
    const maps = ensureMaps(project);
    const map = maps.find((item) => item.id === snapshot.mapId);
    if (!map) {
      fail('Map not found.');
    }
    const saved = JSON.parse(snapshot.data) as BrowserMap;
    const savedLayer = saved.layers?.find((layer) => layer.id === layerId);
    if (!savedLayer) {
      fail('Snapshot layer not found.');
    }
    map.layers = map.layers ?? [];
    const existingIndex = map.layers.findIndex((layer) => layer.id === layerId);
    const restoredLayer = { ...savedLayer, mapId: map.id };
    if (existingIndex >= 0) {
      map.layers[existingIndex] = restoredLayer;
    } else {
      map.layers.push(restoredLayer);
    }
    map.features = [
      ...(map.features ?? []).filter((feature) => feature.layerId !== layerId),
      ...(saved.features ?? []).filter((feature) => feature.layerId === layerId),
    ];
    map.markers = [
      ...map.markers.filter((marker) => marker.layerId !== layerId),
      ...saved.markers
        .filter((marker) => marker.layerId === layerId)
        .map((marker) => ({ ...marker, mapId: map.id })),
    ];
    commit();
    return mapView(project, map);
  },

  async restoreMapSnapshot(snapshotId: string) {
    const project = activeProject(getState());
    const snapshot = project.mapSnapshots?.find((item) => item.id === snapshotId);
    if (!snapshot) {
      fail('Snapshot not found.');
    }
    const maps = ensureMaps(project);
    const index = maps.findIndex((item) => item.id === snapshot.mapId);
    if (index < 0) {
      fail('Map not found.');
    }
    const restored = JSON.parse(snapshot.data) as BrowserMap;
    restored.id = snapshot.mapId;
    restored.markers = restored.markers.map((marker) => ({ ...marker, mapId: snapshot.mapId }));
    maps[index] = restored;
    commit();
    return mapView(project, restored);
  },

  async deleteMapSnapshot(snapshotId: string) {
    const project = activeProject(getState());
    const before = project.mapSnapshots?.length ?? 0;
    project.mapSnapshots = (project.mapSnapshots ?? []).filter(
      (snapshot) => snapshot.id !== snapshotId,
    );
    if ((project.mapSnapshots?.length ?? 0) === before) {
      fail('Snapshot not found.');
    }
    commit();
  },

  async mapContinuity(): Promise<MapContinuityIssue[]> {
    const project = activeProject(getState());
    const wiki = ensureWiki(project);
    const maps = ensureMaps(project);
    const manuscript = project.books
      .flatMap((book) => [
        book.content,
        ...book.chapters.flatMap((chapter) => [
          chapter.content,
          ...chapter.scenes.map((scene) => scene.content),
        ]),
      ])
      .join('\n')
      .toLowerCase();
    const isPlace = (typeName: string) => {
      const value = typeName.toLowerCase();
      return ['location', 'nation', 'region', 'world', 'planet'].some((term) =>
        value.includes(term),
      );
    };
    const placed = new Set<string>();
    const issues: MapContinuityIssue[] = [];
    for (const map of maps) {
      for (const marker of map.markers) {
        if (!marker.entityId) {
          continue;
        }
        placed.add(marker.entityId);
        const entity = wiki.entities.find((item) => item.id === marker.entityId);
        if (!entity) {
          continue;
        }
        const type = wiki.types.find((item) => item.id === entity.typeId);
        const typeName = type?.name ?? 'Unknown';
        if (!isPlace(typeName)) {
          issues.push({
            id: `marker-not-place:${marker.id}`,
            severity: 'warning',
            code: 'marker_not_place',
            message: `"${marker.label}" on "${map.title}" links to a ${typeName}, not a place.`,
            mapId: map.id,
            markerId: marker.id,
            entityId: entity.id,
          });
        } else if (
          marker.label.trim() !== '' &&
          marker.label.trim().toLowerCase() !== entity.name.trim().toLowerCase()
        ) {
          issues.push({
            id: `marker-label:${marker.id}`,
            severity: 'info',
            code: 'marker_label_mismatch',
            message: `Marker "${marker.label}" uses a different label than its entry "${entity.name}".`,
            mapId: map.id,
            markerId: marker.id,
            entityId: entity.id,
          });
        }
      }
    }
    for (const entity of wiki.entities) {
      const type = wiki.types.find((item) => item.id === entity.typeId);
      const typeName = type?.name ?? 'Unknown';
      if (!isPlace(typeName) || entity.name.trim().length < 3) {
        continue;
      }
      const mentioned = manuscript.includes(entity.name.toLowerCase());
      if (mentioned && !placed.has(entity.id)) {
        issues.push({
          id: `place-unmapped:${entity.id}`,
          severity: 'warning',
          code: 'place_without_marker',
          message: `"${entity.name}" appears in the manuscript but has no map marker.`,
          mapId: null,
          markerId: null,
          entityId: entity.id,
        });
      }
      if (!mentioned && placed.has(entity.id)) {
        issues.push({
          id: `place-unmentioned:${entity.id}`,
          severity: 'info',
          code: 'marker_without_mention',
          message: `"${entity.name}" is placed on a map but does not appear in the manuscript.`,
          mapId: null,
          markerId: null,
          entityId: entity.id,
        });
      }
    }
    return issues.sort(
      (left, right) =>
        left.severity.localeCompare(right.severity) ||
        left.message.localeCompare(right.message),
    );
  },

  async replaceMapState(mapId: string, state: MapView) {
    const project = activeProject(getState());
    const maps = ensureMaps(project);
    const index = maps.findIndex((item) => item.id === mapId);
    if (index < 0) {
      fail('Map not found.');
    }
    const restored = JSON.parse(JSON.stringify(state)) as BrowserMap;
    restored.id = mapId;
    restored.markers = (restored.markers ?? []).map((marker) => ({ ...marker, mapId }));
    restored.features = (restored.features ?? []).map((feature) => ({ ...feature, mapId }));
    for (const marker of restored.markers) {
      marker.layerId = marker.layerId ?? null;
    }
    maps[index] = restored;
    commit();
    return mapView(project, restored);
  },

  async getBackupPolicy() {
    const project = activeProject(getState());
    return (
      project.backupPolicy ?? {
        intervalMinutes: 0,
        retentionDays: 30,
        archiveRetentionDays: 60,
        lastBackupAt: null,
        encryptScheduled: false,
      }
    );
  },

  async setBackupPolicy(intervalMinutes: number, retentionDays: number) {
    const project = activeProject(getState());
    project.backupPolicy = {
      intervalMinutes,
      retentionDays,
      archiveRetentionDays: project.backupPolicy?.archiveRetentionDays ?? 60,
      lastBackupAt: project.backupPolicy?.lastBackupAt ?? null,
      encryptScheduled: project.backupPolicy?.encryptScheduled ?? false,
    };
    commit();
    return project.backupPolicy;
  },

  async setScheduledBackupEncryption(enabled: boolean) {
    const project = activeProject(getState());
    project.backupPolicy = {
      intervalMinutes: project.backupPolicy?.intervalMinutes ?? 0,
      retentionDays: project.backupPolicy?.retentionDays ?? 30,
      archiveRetentionDays: project.backupPolicy?.archiveRetentionDays ?? 60,
      lastBackupAt: project.backupPolicy?.lastBackupAt ?? null,
      encryptScheduled: enabled,
    };
    commit();
    return project.backupPolicy;
  },

  async backupKey(): Promise<string> {
    fail('Automatic backup encryption keys are stored by the desktop application.');
  },

  async listAssetAttributions() {
    const project = activeProject(getState());
    return [...ensureAssetAttributions(project)];
  },

  async upsertAssetAttribution(input: AssetAttributionInput) {
    const project = activeProject(getState());
    const path = normalizeAssetPath(input.assetPath);
    const attributions = ensureAssetAttributions(project);
    const existing = attributions.find((item) => item.assetPath === path);
    const stamp = now();
    const next: AssetAttributionView = {
      id: existing?.id ?? uuid(),
      assetPath: path,
      title: attributionField(input.title, 'title', 300),
      author: attributionField(input.author, 'author', 300),
      sourceUrl: attributionField(input.sourceUrl, 'source URL', 1000),
      license: attributionField(input.license, 'license', 300),
      notes: attributionField(input.notes, 'notes', 4000),
      createdAt: existing?.createdAt ?? stamp,
      updatedAt: stamp,
    };
    project.assetAttributions = existing
      ? attributions.map((item) => (item.id === existing.id ? next : item))
      : [...attributions, next];
    commit();
    return next;
  },

  async deleteAssetAttribution(attributionId: string) {
    const project = activeProject(getState());
    const attributions = ensureAssetAttributions(project);
    if (!attributions.some((item) => item.id === attributionId)) {
      fail('Asset attribution not found.');
    }
    project.assetAttributions = attributions.filter((item) => item.id !== attributionId);
    commit();
  },

  async runFullBackup(): Promise<string> {
    fail('Full project backups require the desktop application.');
  },

  async runEncryptedFullBackup(): Promise<string> {
    fail('Encrypted full backups require the desktop application.');
  },

  async maybeFullBackup(): Promise<string | null> {
    return null;
  },

  async listFullBackups() {
    return [];
  },

  async previewFullBackup(): Promise<never> {
    fail('Full backup restore requires the desktop application.');
  },

  async previewEncryptedFullBackup(): Promise<never> {
    fail('Encrypted full backup restore requires the desktop application.');
  },

  async restoreFullBackup(): Promise<never> {
    fail('Full backup restore requires the desktop application.');
  },

  async restoreEncryptedFullBackup(): Promise<never> {
    fail('Encrypted full backup restore requires the desktop application.');
  },

  async syncClientStatus() {
    return { paired: false, server: null, deviceName: null };
  },

  async syncPair(): Promise<never> {
    fail('Device pairing requires the desktop or Android application.');
  },

  async syncUnpair() {
    return { paired: false, server: null, deviceName: null };
  },

  async syncLocalProjects() {
    return [];
  },

  async syncRemoteProjects() {
    return [];
  },

  async syncDownloadProject(): Promise<never> {
    fail('Desktop sync requires the Tauri application.');
  },

  async syncLinkProject(): Promise<never> {
    fail('Desktop sync requires the Tauri application.');
  },

  async syncProject(): Promise<never> {
    fail('Desktop sync requires the Tauri application.');
  },

  async syncAll() {
    return [];
  },

  async syncConflicts(): Promise<ConflictSummary[]> {
    return [];
  },

  async syncConflictReview(): Promise<never> {
    fail('Conflict review requires the desktop or Android application.');
  },

  async syncResolveConflict(): Promise<never> {
    fail('Conflict review requires the desktop or Android application.');
  },

  async syncHostStatus() {
    return {
      running: false,
      host: '',
      port: 0,
      fingerprint: '',
      sharedProjects: [],
      pairedDevices: [],
    };
  },

  async syncStartPairing(_hostOverride?: string): Promise<never> {
    fail('The sync host runs in the desktop application.');
  },

  async syncSetSharedProjects(): Promise<never> {
    fail('The sync host runs in the desktop application.');
  },

  async syncRevokeDevice(): Promise<never> {
    fail('The sync host runs in the desktop application.');
  },

  async setArchiveRetention(days: number) {
    const project = activeProject(getState());
    const policy = project.backupPolicy ?? {
      intervalMinutes: 0,
      retentionDays: 30,
      archiveRetentionDays: 60,
      lastBackupAt: null,
      encryptScheduled: false,
    };
    project.backupPolicy = { ...policy, archiveRetentionDays: days };
    commit();
    return project.backupPolicy;
  },

  async listArchiveEntries() {
    return [];
  },

  async restoreArchiveEntry(): Promise<string> {
    fail('Archive restore requires the desktop application.');
  },

  async deleteArchiveEntry(): Promise<void> {
    fail('Archive management requires the desktop application.');
  },

  async exportPortablePackage(): Promise<string> {
    fail('Portable project packages require the desktop application.');
  },

  async exportEncryptedPortablePackage(): Promise<string> {
    fail('Encrypted project packages require the desktop application.');
  },

  async importPortablePackage(): Promise<string> {
    fail('Portable project packages require the desktop application.');
  },

  async importEncryptedPortablePackage(): Promise<string> {
    fail('Encrypted project packages require the desktop application.');
  },

  async readerMap(profileId: string, mapId: string) {
    const project = activeProject(getState());
    const map = ensureMaps(project).find((item) => item.id === mapId);
    if (!map) {
      fail('Map not found.');
    }
    const view = await browserApi.readerView(profileId);
    const visible = new Set(view.entities.map((entity) => entity.id));
    const revealed = new Set(project.readerProgress?.[profileId] ?? []);
    const manual = project.manualReveals?.[profileId] ?? {};
    const viewMap = mapView(project, map);
    const visibleLayers = new Set(
      viewMap.layers.filter((layer) => layer.visible).map((layer) => layer.id),
    );
    return {
      ...viewMap,
      layers: viewMap.layers.filter((layer) => layer.visible),
      features: viewMap.features.filter(
        (feature) =>
          (!feature.layerId || visibleLayers.has(feature.layerId)) &&
          readerSubjectVisible(
            feature.visibility,
            feature.reveal,
            'feature',
            feature.id,
            revealed,
            manual,
          ),
      ),
      markers: viewMap.markers.filter(
        (marker) =>
          (!marker.layerId || visibleLayers.has(marker.layerId)) &&
          (!marker.entityId || visible.has(marker.entityId)) &&
          readerSubjectVisible(
            marker.visibility,
            marker.reveal,
            'marker',
            marker.id,
            revealed,
            manual,
          ),
      ),
    };
  },

  async readerView(profileId: string): Promise<ReaderView> {
    const project = activeProject(getState());
    const profile = ensureReaderProfiles(project).find((item) => item.id === profileId);
    if (!profile) {
      fail('Reader profile not found.');
    }
    const wiki = ensureWiki(project);
    const revealed = new Set(project.readerProgress?.[profileId] ?? []);
    const manual = project.manualReveals?.[profileId] ?? {};
    const visible = wiki.entities.filter(
      (entity) =>
        (!entity.canonBranchId || entity.canonBranchId === profile.canonBranchId) &&
        readerSubjectVisible(
          entity.visibility,
          entity.reveal,
          'entity',
          entity.id,
          revealed,
          manual,
        ),
    );
    const visibleIds = new Set(visible.map((entity) => entity.id));
    const entities = visible.map((entity) => {
      const type = wikiTypeFor(wiki, entity);
      const definitions = type?.fields ?? [];
      const fields = definitions
        .map((definition) => {
          const stored = entity.values[definition.fieldKey];
          if (!stored) {
            return null;
          }
          if (
            stored.visibility &&
            stored.visibility !== 'inherit' &&
            !readerSubjectVisible(
              stored.visibility,
              definition.reveal,
              'field',
              definition.fieldKey,
              revealed,
              manual,
            )
          ) {
            return null;
          }
          return {
            fieldKey: definition.fieldKey,
            label: definition.label,
            fieldType: definition.fieldType,
            value: stored.value ?? null,
          };
        })
        .filter((field): field is NonNullable<typeof field> => field !== null);
      const relationships = wiki.relationships
        .filter(
          (relationship) =>
            visibleIds.has(relationship.fromEntityId) &&
            visibleIds.has(relationship.toEntityId) &&
            readerSubjectVisible(
              relationship.visibility,
              relationship.reveal,
              'relationship',
              relationship.id,
              revealed,
              manual,
            ) &&
            (relationship.fromEntityId === entity.id || relationship.toEntityId === entity.id),
        )
        .map((relationship) => ({
          id: relationship.id,
          fromEntityId: relationship.fromEntityId,
          fromName:
            wiki.entities.find((item) => item.id === relationship.fromEntityId)?.name ?? '',
          toEntityId: relationship.toEntityId,
          toName: wiki.entities.find((item) => item.id === relationship.toEntityId)?.name ?? '',
          kind: relationship.kind,
          label: relationship.label,
          direction: relationship.direction,
          description: relationship.description,
          startDate: relationship.startDate,
          endDate: relationship.endDate,
        }));
      const references = (entity.references ?? [])
        .filter((reference) =>
          readerSubjectVisible(
            reference.visibility ?? 'public',
            reference.reveal,
            'reference',
            reference.id,
            revealed,
            manual,
          ),
        )
        .map((reference) => ({
          id: reference.id,
          referenceType: reference.referenceType,
          target: reference.target,
          label: reference.label,
        }));
      return {
        id: entity.id,
        typeId: entity.typeId,
        typeName: type?.name ?? 'Unknown',
        name: entity.name,
        summary: entity.summary,
        aliases: [...entity.aliases],
        fields,
        relationships,
        references,
      };
    });
    const books = project.books.flatMap((book) => {
      const chapters = book.chapters
        .filter((chapter) => revealed.has(chapter.id))
        .map((chapter) => ({
          id: chapter.id,
          title: chapter.title,
          order: chapter.order,
          content: stripReaderLinks(chapter.content, visibleIds),
          scenes: chapter.scenes
            .filter((scene) => revealed.has(scene.id))
            .map((scene) => ({
              id: scene.id,
              title: scene.title,
              content: stripReaderLinks(scene.content, visibleIds),
            })),
        }));
      return chapters.length > 0
        ? [
            {
              id: book.id,
              title: book.title,
              order: book.order,
              chapters,
            },
          ]
        : [];
    });
    return { profile, books, entities };
  },

  async searchProject(query: string, limit = 50): Promise<SearchResults> {
    const project = activeProject(getState());
    const parsed = parseSearchQuery(query);
    const tokens = [...parsed.title, ...parsed.body, ...parsed.text];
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
        if (parsed.type && doc.docType !== parsed.type) {
          return null;
        }
        const title = doc.title.toLowerCase();
        const content = doc.content.toLowerCase();
        if (!parsed.title.every((token) => title.includes(token))) {
          return null;
        }
        if (!parsed.body.every((token) => content.includes(token))) {
          return null;
        }
        if (
          !parsed.text.every(
            (token) => title.includes(token) || content.includes(token),
          )
        ) {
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

  async searchWiki(query: string, limit = 50): Promise<WikiSearchResults> {
    const wiki = ensureWiki(activeProject(getState()));
    const tokens = searchTokens(query);
    if (tokens.length === 0) {
      return { query: query.trim(), total: 0, hits: [] };
    }
    const scored = wiki.entities
      .map((entity) => {
        const type = wikiTypeFor(wiki, entity);
        const definitions = new Map(
          (type?.fields ?? []).map((definition) => [definition.fieldKey, definition]),
        );
        const values = Object.entries(entity.values).map(([fieldKey, stored]) => {
          const value =
            typeof stored.value === 'string' ? stored.value : JSON.stringify(stored.value);
          const definition = definitions.get(fieldKey);
          return `${definition?.label ?? fieldKey} ${definition?.section ?? ''} ${fieldKey} ${value}`;
        });
        const relationships = wiki.relationships
          .filter(
            (relationship) =>
              relationship.fromEntityId === entity.id ||
              relationship.toEntityId === entity.id,
          )
          .map((relationship) =>
            [
              relationship.kind,
              relationship.label,
              relationship.description,
              relationship.startDate ?? '',
              relationship.endDate ?? '',
            ].join(' '),
          );
        const haystack = [
          entity.name,
          ...entity.aliases,
          entity.summary,
          type?.name ?? '',
          ...values,
          ...relationships,
        ].join(' ');
        const lower = haystack.toLowerCase();
        if (!tokens.every((token) => lower.includes(token))) {
          return null;
        }
        return {
          entity,
          typeName: type?.name ?? 'Unknown type',
          snippet: makeSnippet(haystack, tokens),
        };
      })
      .filter(
        (
          item,
        ): item is {
          entity: BrowserEntity;
          typeName: string;
          snippet: string;
        } => item !== null,
      )
      .sort((a, b) => a.entity.name.localeCompare(b.entity.name));

    const capped = Math.min(100, Math.max(1, limit));
    return {
      query: query.trim(),
      total: scored.length,
      hits: scored.slice(0, capped).map((item) => ({
        entityId: item.entity.id,
        typeId: item.entity.typeId,
        typeName: item.typeName,
        name: item.entity.name,
        summary: item.entity.summary,
        snippet: item.snippet,
      })),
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

  async listEntityTypes() {
    const wiki = ensureWiki(activeProject(getState()));
    return [...wiki.types].sort(
      (a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name),
    );
  },

  async createEntityType(input: NewEntityTypeInput) {
    const wiki = ensureWiki(activeProject(getState()));
    const name = input.name.trim();
    if (name === '') {
      fail('Entity type name cannot be empty.');
    }
    if (wiki.types.some((type) => type.name.toLowerCase() === name.toLowerCase())) {
      fail('An entity type with that name already exists.');
    }
    const id = uuid();
    const parent = input.parentTemplateId
      ? wiki.types.find((type) => type.templateId === input.parentTemplateId)
      : undefined;
    const inherited: FieldDefinition[] = (parent?.fields ?? []).map((field) => ({
      ...field,
      id: uuid(),
      templateId: id,
    }));
    const ownKeys = new Set((input.fields ?? []).map((field) => field.fieldKey.trim()));
    const fields: FieldDefinition[] = (input.fields ?? []).map((field, index) => {
      const fieldKey = field.fieldKey.trim();
      const label = field.label.trim();
      if (fieldKey === '' || label === '') {
        fail('Every field needs a key and a label.');
      }
      return {
        id: uuid(),
        templateId: id,
        fieldKey,
        label,
        fieldType: field.fieldType,
        required: field.required ?? false,
        defaultValue: field.defaultValue ?? null,
        options: field.options ?? [],
        validation: field.validation ?? {},
        reveal: field.reveal ?? {},
        section: field.section ?? '',
        sortOrder: field.sortOrder ?? (index + 1) * 10,
        visibility: field.visibility ?? 'inherit',
      };
    });
    fields.push(...inherited.filter((field) => !ownKeys.has(field.fieldKey)));
    const type: EntityType = {
      id,
      name,
      description: input.description?.trim() ?? '',
      icon: null,
      color: null,
      isBuiltin: false,
      templateId: id,
      sortOrder: Math.max(0, ...wiki.types.map((item) => item.sortOrder)) + 10,
      fields,
    };
    wiki.types.push(type);
    commit();
    return type;
  },

  async updateEntityType(typeId: string, input: UpdateEntityTypeInput) {
    const wiki = ensureWiki(activeProject(getState()));
    const type = wiki.types.find((item) => item.id === typeId);
    if (!type) {
      fail('Entity type not found.');
    }
    const name = input.name?.trim() ?? type.name;
    if (name === '') {
      fail('Entity type name cannot be empty.');
    }
    if (
      wiki.types.some(
        (item) => item.id !== typeId && item.name.toLowerCase() === name.toLowerCase(),
      )
    ) {
      fail('An entity type with that name already exists.');
    }
    type.name = name;
    if (input.description !== undefined) {
      type.description = input.description.trim();
    }
    commit();
    return type;
  },

  async createEntityField(typeId: string, input: NewFieldInput) {
    const wiki = ensureWiki(activeProject(getState()));
    const type = wiki.types.find((item) => item.id === typeId);
    if (!type) {
      fail('Entity type not found.');
    }
    const fieldKey = input.fieldKey.trim();
    const label = input.label.trim();
    if (fieldKey === '' || label === '') {
      fail('Every field needs a key and a label.');
    }
    if (!/^[\p{L}\p{N}_-]+$/u.test(fieldKey)) {
      fail('Field keys may contain letters, digits, underscores, and hyphens.');
    }
    if (type.fields.some((field) => field.fieldKey === fieldKey)) {
      fail('A field with that key already exists.');
    }
    const sortOrder =
      input.sortOrder ??
      Math.max(0, ...type.fields.map((field) => field.sortOrder)) + 10;
    const field: FieldDefinition = {
      id: uuid(),
      templateId: type.templateId ?? type.id,
      fieldKey,
      label,
      fieldType: input.fieldType,
      required: input.required ?? false,
      defaultValue: input.defaultValue ?? null,
      options: input.options ?? [],
      validation: input.validation ?? {},
      reveal: input.reveal ?? {},
      section: input.section?.trim() ?? '',
      sortOrder,
      visibility: input.visibility ?? 'inherit',
    };
    type.fields.push(field);
    type.fields.sort((a, b) => a.sortOrder - b.sortOrder || a.label.localeCompare(b.label));
    commit();
    return type;
  },

  async updateEntityField(typeId: string, fieldId: string, input: NewFieldInput) {
    const wiki = ensureWiki(activeProject(getState()));
    const type = wiki.types.find((item) => item.id === typeId);
    if (!type) {
      fail('Entity type not found.');
    }
    const field = type.fields.find((item) => item.id === fieldId);
    if (!field) {
      fail('Field definition not found.');
    }
    const fieldKey = input.fieldKey.trim();
    if (fieldKey !== field.fieldKey) {
      fail('Field keys cannot be changed after creation.');
    }
    const label = input.label.trim();
    if (label === '') {
      fail('Field label cannot be empty.');
    }
    field.label = label;
    field.fieldType = input.fieldType;
    field.required = input.required ?? false;
    field.defaultValue = input.defaultValue ?? null;
    field.options = input.options ?? [];
    field.section = input.section?.trim() ?? '';
    field.sortOrder = input.sortOrder ?? field.sortOrder;
    field.visibility = input.visibility ?? 'inherit';
    type.fields.sort((a, b) => a.sortOrder - b.sortOrder || a.label.localeCompare(b.label));
    commit();
    return type;
  },

  async deleteEntityField(typeId: string, fieldId: string) {
    const wiki = ensureWiki(activeProject(getState()));
    const type = wiki.types.find((item) => item.id === typeId);
    if (!type) {
      fail('Entity type not found.');
    }
    const index = type.fields.findIndex((field) => field.id === fieldId);
    if (index < 0) {
      fail('Field definition not found.');
    }
    const field = type.fields[index];
    if (!field) {
      fail('Field definition not found.');
    }
    type.fields.splice(index, 1);
    for (const entity of wiki.entities) {
      if (entity.typeId === typeId) {
        delete entity.values[field.fieldKey];
      }
    }
    commit();
    return type;
  },

  async listEntities(typeId?: string) {
    const wiki = ensureWiki(activeProject(getState()));
    return wiki.entities
      .filter((entity) => typeId === undefined || entity.typeId === typeId)
      .map((entity) => entitySummary(wiki, entity))
      .sort((a, b) => a.name.localeCompare(b.name));
  },

  async getEntity(entityId: string) {
    const wiki = ensureWiki(activeProject(getState()));
    const entity = wiki.entities.find((item) => item.id === entityId);
    if (!entity) {
      fail('Entity not found.');
    }
    return entityDetail(wiki, entity);
  },

  async createEntity(input: NewEntityInput) {
    const wiki = ensureWiki(activeProject(getState()));
    const type = wiki.types.find((item) => item.id === input.typeId);
    if (!type) {
      fail('Entity type not found.');
    }
    const name = input.name.trim();
    if (name === '') {
      fail('Entity name cannot be empty.');
    }
    const timestamp = now();
    const values: Record<string, BrowserFieldValue> = {};
    for (const field of input.fields ?? []) {
      if (field.value !== undefined && field.value !== null) {
        values[field.fieldKey] = {
          value: field.value,
          visibility: field.visibility ?? null,
        };
      }
    }
    const entity: BrowserEntity = {
      id: uuid(),
      typeId: type.id,
      name,
      summary: input.summary?.trim() ?? '',
      aliases: normaliseAliases(input.aliases),
      visibility: input.visibility ?? 'public',
      canonBranchId: null,
      createdAt: timestamp,
      updatedAt: timestamp,
      values,
      references: [],
    };
    wiki.entities.push(entity);
    commit();
    return entityDetail(wiki, entity);
  },

  async updateEntity(entityId: string, input: UpdateEntityInput) {
    const wiki = ensureWiki(activeProject(getState()));
    const entity = wiki.entities.find((item) => item.id === entityId);
    if (!entity) {
      fail('Entity not found.');
    }
    if (input.name !== undefined) {
      const name = input.name.trim();
      if (name === '') {
        fail('Entity name cannot be empty.');
      }
      entity.name = name;
    }
    if (input.summary !== undefined) {
      entity.summary = input.summary.trim();
    }
    if (input.visibility !== undefined) {
      entity.visibility = input.visibility;
    }
    if (input.canonBranchId !== undefined) {
      entity.canonBranchId = input.canonBranchId;
    }
    if (input.aliases !== undefined) {
      entity.aliases = normaliseAliases(input.aliases);
    }
    if (input.fields !== undefined) {
      for (const field of input.fields) {
        if (field.value === undefined || field.value === null) {
          delete entity.values[field.fieldKey];
        } else {
          entity.values[field.fieldKey] = {
            value: field.value,
            visibility: field.visibility ?? null,
          };
        }
      }
    }
    entity.updatedAt = now();
    commit();
    return entityDetail(wiki, entity);
  },

  async listRelationships(entityId?: string) {
    const wiki = ensureWiki(activeProject(getState()));
    return wiki.relationships
      .filter(
        (relationship) =>
          entityId === undefined ||
          relationship.fromEntityId === entityId ||
          relationship.toEntityId === entityId,
      )
      .map((relationship) => relationshipView(wiki, relationship));
  },

  async createRelationship(input: NewRelationshipInput) {
    const wiki = ensureWiki(activeProject(getState()));
    if (input.fromEntityId === input.toEntityId) {
      fail('A relationship must connect two different entities.');
    }
    const from = wiki.entities.find((entity) => entity.id === input.fromEntityId);
    const to = wiki.entities.find((entity) => entity.id === input.toEntityId);
    if (!from || !to) {
      fail('Related entity not found.');
    }
    const kind = input.kind.trim();
    if (kind === '') {
      fail('Relationship kind cannot be empty.');
    }
    const relationship: BrowserRelationship = {
      id: uuid(),
      fromEntityId: from.id,
      toEntityId: to.id,
      kind,
      label: input.label?.trim() ?? '',
      direction: input.direction ?? 'directed',
      description: input.description?.trim() ?? '',
      startDate: input.startDate ?? null,
      endDate: input.endDate ?? null,
      visibility: input.visibility ?? 'public',
      canonBranchId: input.canonBranchId ?? null,
      reveal: input.reveal ?? {},
      createdAt: now(),
    };
    wiki.relationships.push(relationship);
    commit();
    return relationshipView(wiki, relationship);
  },

  async updateRelationship(relationshipId: string, input: UpdateRelationshipInput) {
    const wiki = ensureWiki(activeProject(getState()));
    const relationship = wiki.relationships.find((item) => item.id === relationshipId);
    if (!relationship) {
      fail('Relationship not found.');
    }
    if (input.kind !== undefined) {
      const kind = input.kind.trim();
      if (kind === '') {
        fail('Relationship kind cannot be empty.');
      }
      relationship.kind = kind;
    }
    if (input.label !== undefined) {
      relationship.label = input.label.trim();
    }
    if (input.description !== undefined) {
      relationship.description = input.description.trim();
    }
    if (input.direction !== undefined) {
      relationship.direction = input.direction;
    }
    if (input.visibility !== undefined) {
      relationship.visibility = input.visibility;
    }
    if (input.startDate !== undefined) {
      relationship.startDate = input.startDate || null;
    }
    if (input.endDate !== undefined) {
      relationship.endDate = input.endDate || null;
    }
    if (input.canonBranchId !== undefined) {
      relationship.canonBranchId = input.canonBranchId;
    }
    commit();
    return relationshipView(wiki, relationship);
  },

  async deleteRelationship(relationshipId: string) {
    const wiki = ensureWiki(activeProject(getState()));
    const index = wiki.relationships.findIndex(
      (relationship) => relationship.id === relationshipId,
    );
    if (index < 0) {
      fail('Relationship not found.');
    }
    wiki.relationships.splice(index, 1);
    commit();
  },

  async listEntityMentions(entityId: string) {
    const project = activeProject(getState());
    const wiki = ensureWiki(project);
    return detectMentions(project, wiki)
      .filter((mention) => mention.entityId === entityId)
      .map((mention) => mentionView(project, mention))
      .sort(
        (a, b) =>
          (a.status === 'accepted' ? 0 : a.status === 'suggested' ? 1 : 2) -
            (b.status === 'accepted' ? 0 : b.status === 'suggested' ? 1 : 2) ||
          a.startOffset - b.startOffset,
      );
  },

  async setMentionStatus(
    mentionIdValue: string,
    status: 'accepted' | 'suggested' | 'rejected',
  ) {
    const project = activeProject(getState());
    const wiki = ensureWiki(project);
    const mention = detectMentions(project, wiki).find(
      (item) => item.id === mentionIdValue,
    );
    if (!mention) {
      fail('Mention not found.');
    }
    project.mentionStatuses = project.mentionStatuses ?? {};
    project.mentionStatuses[mentionIdValue] = status;
    commit();
    return mentionView(project, mention);
  },

  async createEntityReference(input: NewEntityReferenceInput) {
    const project = activeProject(getState());
    const wiki = ensureWiki(project);
    const entity = wiki.entities.find((item) => item.id === input.entityId);
    if (!entity) {
      fail('Entity not found.');
    }
    if (!['document', 'url', 'note', 'passage'].includes(input.referenceType)) {
      fail('Unknown reference type.');
    }
    const target = input.target.trim();
    if (target === '') {
      fail('Reference target cannot be empty.');
    }
    if (input.referenceType === 'document' && !findDoc(project, target)) {
      fail('Referenced document not found.');
    }
    const reference: BrowserReference = {
      id: uuid(),
      referenceType: input.referenceType,
      target,
      label: input.label?.trim() ?? '',
      visibility: 'public',
      reveal: {},
      createdAt: now(),
    };
    entity.references = entity.references ?? [];
    entity.references.push(reference);
    entity.updatedAt = now();
    commit();
    return { ...reference };
  },

  async deleteEntity(entityId: string, options?: DeleteEntityOptions) {
    const project = activeProject(getState());
    const wiki = ensureWiki(project);
    const index = wiki.entities.findIndex((entity) => entity.id === entityId);
    if (index < 0) {
      fail('Entity not found.');
    }
    const policy = options?.linkPolicy ?? 'keep';
    const replacement =
      policy === 'replace'
        ? wiki.entities.find(
            (entity) => entity.id === options?.replacementEntityId,
          )
        : undefined;
    if (policy === 'replace' && !replacement) {
      fail('Replacement entity not found.');
    }
    if (policy !== 'keep') {
      for (const book of project.books) {
        book.content = rewriteEntityLinks(
          book.content,
          entityId,
          policy,
          replacement,
        );
        for (const chapter of book.chapters) {
          chapter.content = rewriteEntityLinks(
            chapter.content,
            entityId,
            policy,
            replacement,
          );
          for (const scene of chapter.scenes) {
            scene.content = rewriteEntityLinks(
              scene.content,
              entityId,
              policy,
              replacement,
            );
          }
        }
      }
    }
    wiki.entities.splice(index, 1);
    wiki.relationships = wiki.relationships.filter(
      (relationship) =>
        relationship.fromEntityId !== entityId &&
        relationship.toEntityId !== entityId,
    );
    commit();
  },

  async deleteEntityReference(referenceId: string) {
    const wiki = ensureWiki(activeProject(getState()));
    for (const entity of wiki.entities) {
      const references = entity.references ?? [];
      const index = references.findIndex((reference) => reference.id === referenceId);
      if (index >= 0) {
        references.splice(index, 1);
        entity.updatedAt = now();
        commit();
        return;
      }
    }
    fail('Reference not found.');
  },
};
