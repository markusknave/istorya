import { useCallback, useEffect, useRef, useState } from 'react';
import { onBackButtonPress } from '@tauri-apps/api/app';
import { isTauri } from '@tauri-apps/api/core';
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { api } from '../platform/api';
import type {
  ArchiveEntry,
  AssetAttributionInput,
  AssetAttributionView,
  BackupEntry,
  BackupPolicy,
  BackupPreview,
  AppSettings,
  CanonBranch,
  DocumentPayload,
  EntitySummary,
  ProjectSnapshot,
  ReaderProfileView,
  ReaderSearchResults,
  ReaderView,
  RecoveryView,
  ReaderAnnotationView,
  ReaderBookmarkView,
  SearchResults,
  SpoilerAuditView,
  SpoilerDecisionView,
  VersionInfo,
  WikiSearchResults,
} from '../platform/types';
import { MarkdownPreview } from './MarkdownPreview';
import { RichTextEditor } from './RichTextEditor';
import { htmlToMarkdown } from './htmlImport';
import {
  matchesShortcut,
  readShortcuts,
  shortcutFromEvent,
  type ShortcutMap,
} from './shortcuts';
import type { BookExportOptions } from './bookExport';
import { markdownToDocx } from './docxExport';
import { docxToMarkdown } from './docxImport';
import { epubToMarkdown } from './epubImport';
import { odtToMarkdown } from './odtImport';
import { rtfToMarkdown } from './rtfImport';
import { buildEpub } from './epubExport';
import { GraphView } from './Graph';
import { buildReaderHtml, buildReaderPdf, downloadReaderFile } from './readerExport';
import { buildTextPdf } from './textPdf';
import { pdfToMarkdown } from './pdfImport';
import {
  applyAiStructureProposal,
  buildImportRefinePrompt,
  proposeImportStructure,
  type ImportStructureProposal,
} from './importStructure';
import { MapView } from './MapView';
import { WikiView, type WikiDocumentOption, type WikiFocusRequest } from './Wiki';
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

const FRONT_MATTER_TEMPLATES: Record<string, string> = {
  custom: '',
  dedication: 'For everyone who kept reading.\n\n— The Author',
  copyright: 'Copyright © The Author. All rights reserved.',
  acknowledgments: 'Acknowledgments\n\nThank you to the readers and editors who shaped this book.',
  epigraph: '“A story is a road that remembers everyone who walked it.”',
};

type BookLayoutTemplate = {
  titlePage: boolean;
  toc: boolean;
  numberChapters: boolean;
  pageSize: 'letter' | 'a4' | 'a5' | '6x9';
  bleed: boolean;
  header: string;
  footer: string;
};

const BOOK_LAYOUT_TEMPLATES: Record<string, BookLayoutTemplate> = {
  manuscript: {
    titlePage: true,
    toc: true,
    numberChapters: true,
    pageSize: 'letter',
    bleed: false,
    header: '',
    footer: '',
  },
  trade: {
    titlePage: true,
    toc: true,
    numberChapters: true,
    pageSize: '6x9',
    bleed: false,
    header: '',
    footer: '{page}',
  },
  print: {
    titlePage: true,
    toc: true,
    numberChapters: true,
    pageSize: '6x9',
    bleed: true,
    header: '',
    footer: '{page}',
  },
  largePrint: {
    titlePage: true,
    toc: true,
    numberChapters: true,
    pageSize: 'a5',
    bleed: false,
    header: '',
    footer: '{page}',
  },
};

interface Props {
  snapshot: ProjectSnapshot;
  settings: AppSettings;
  onSnapshotChange: (snapshot: ProjectSnapshot) => void;
  onBack: () => void;
  onOpenSettings: () => void;
}

type SaveState = 'saved' | 'dirty' | 'saving' | 'error';

interface EntityTextLink {
  entityId: string;
  label: string;
  count: number;
}

function relabelEntityLinks(text: string, entities: EntitySummary[]): string {
  const pattern = /\[([^\]]*)\]\(istorya:\/\/entity\/([^)\s]+)\)/g;
  return text.replace(pattern, (whole, label: string, entityId: string) => {
    const entity = entities.find((item) => item.id === entityId);
    if (!entity || label === entity.name) {
      return whole;
    }
    return `[${entity.name.replace(/]/g, '\\]')}](istorya://entity/${entityId})`;
  });
}

function extractEntityLinks(text: string): EntityTextLink[] {
  const pattern = /\[([^\]]*)\]\(istorya:\/\/entity\/([^)\s]+)\)/g;
  const links = new Map<string, EntityTextLink>();
  for (const match of text.matchAll(pattern)) {
    const label = match[1] ?? '';
    const entityId = match[2] ?? '';
    if (entityId === '') {
      continue;
    }
    const existing = links.get(entityId);
    if (existing) {
      existing.count += 1;
    } else {
      links.set(entityId, { entityId, label, count: 1 });
    }
  }
  return [...links.values()].sort((a, b) => a.label.localeCompare(b.label));
}

interface EditorTypography {
  font: 'sans' | 'serif' | 'mono';
  size: number;
  lineHeight: number;
  background: 'theme' | 'paper' | 'dim';
}

function readTypography(): EditorTypography {
  try {
    const stored = window.localStorage.getItem('istorya.typography.v1');
    if (stored) {
      const parsed = JSON.parse(stored) as Partial<EditorTypography>;
      return {
        font: parsed.font === 'serif' || parsed.font === 'mono' ? parsed.font : 'sans',
        size:
          typeof parsed.size === 'number'
            ? Math.min(30, Math.max(13, Math.round(parsed.size)))
            : 17,
        lineHeight:
          typeof parsed.lineHeight === 'number'
            ? Math.min(2.4, Math.max(1.2, parsed.lineHeight))
            : 1.7,
        background:
          parsed.background === 'paper' || parsed.background === 'dim'
            ? parsed.background
            : 'theme',
      };
    }
  } catch {
    // Ignore malformed local preferences.
  }
  return { font: 'sans', size: 17, lineHeight: 1.7, background: 'theme' };
}

function readMirrorPanels(): boolean {
  try {
    return window.localStorage.getItem('istorya.mirrorPanels.v1') === 'true';
  } catch {
    return false;
  }
}

function readCustomStatuses(): string[] {
  const defaults = ['Draft', 'In progress', 'Revision', 'Final'];
  try {
    const stored = window.localStorage.getItem('istorya.statuses.v1');
    if (stored) {
      const parsed = JSON.parse(stored) as unknown;
      if (Array.isArray(parsed)) {
        return [
          ...new Set([
            ...defaults,
            ...parsed.filter((value): value is string => typeof value === 'string'),
          ]),
        ];
      }
    }
  } catch {
    // Ignore malformed local preferences.
  }
  return defaults;
}

function readPanelVisibility(): { binder: boolean; inspector: boolean } {
  try {
    const stored = window.localStorage.getItem('istorya.panels.v1');
    if (stored) {
      const parsed = JSON.parse(stored) as {
        binder?: boolean;
        inspector?: boolean;
      };
      return {
        binder: parsed.binder !== false,
        inspector: parsed.inspector !== false,
      };
    }
  } catch {
    // Ignore malformed local preferences.
  }
  return { binder: true, inspector: true };
}

function clampPanelWidth(value: number): number {
  return Math.min(520, Math.max(200, Math.round(value)));
}

function readPanelWidths(): { binder: number; inspector: number } {
  try {
    const stored = window.localStorage.getItem('istorya.panelWidths.v1');
    if (stored) {
      const parsed = JSON.parse(stored) as {
        binder?: number;
        inspector?: number;
      };
      return {
        binder: clampPanelWidth(parsed.binder ?? 280),
        inspector: clampPanelWidth(parsed.inspector ?? 300),
      };
    }
  } catch {
    // Ignore malformed local preferences.
  }
  return { binder: 280, inspector: 300 };
}

function dayKey(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(
    date.getDate(),
  ).padStart(2, '0')}`;
}

type WritingHistory = Record<string, number>;

function sanitizeWritingHistory(value: unknown): WritingHistory {
  const history: WritingHistory = {};
  if (!value || typeof value !== 'object') {
    return history;
  }
  for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
    if (typeof entry === 'number' && Number.isFinite(entry) && entry > 0) {
      history[key] = entry;
    }
  }
  return history;
}

function readWritingHistoryMap(): Record<string, WritingHistory> {
  try {
    const stored = window.localStorage.getItem('istorya.writingHistory.v2');
    if (stored) {
      const parsed = JSON.parse(stored) as Record<string, unknown>;
      const map: Record<string, WritingHistory> = {};
      for (const [projectId, history] of Object.entries(parsed)) {
        map[projectId] = sanitizeWritingHistory(history);
      }
      return map;
    }
  } catch {
    // Ignore malformed local history.
  }
  return {};
}

function readWritingHistory(projectId: string): WritingHistory {
  const map = readWritingHistoryMap();
  if (map[projectId]) {
    return map[projectId];
  }
  try {
    const legacy = window.localStorage.getItem('istorya.writingHistory.v1');
    if (legacy) {
      return sanitizeWritingHistory(JSON.parse(legacy));
    }
  } catch {
    // Ignore malformed legacy history.
  }
  return {};
}

function writingThisMonth(history: Record<string, number>): number {
  const prefix = dayKey(new Date()).slice(0, 7);
  return Object.entries(history).reduce(
    (total, [key, value]) => (key.startsWith(prefix) ? total + value : total),
    0,
  );
}

function writingThisWeek(history: Record<string, number>): number {
  const cursor = new Date();
  cursor.setHours(12, 0, 0, 0);
  const weekday = (cursor.getDay() + 6) % 7;
  cursor.setDate(cursor.getDate() - weekday);
  let total = 0;
  for (let index = 0; index < 7; index += 1) {
    total += history[dayKey(cursor)] ?? 0;
    cursor.setDate(cursor.getDate() + 1);
  }
  return total;
}

function writingStreak(history: Record<string, number>): number {
  const cursor = new Date();
  cursor.setHours(12, 0, 0, 0);
  if ((history[dayKey(cursor)] ?? 0) <= 0) {
    cursor.setDate(cursor.getDate() - 1);
  }
  let streak = 0;
  while ((history[dayKey(cursor)] ?? 0) > 0) {
    streak += 1;
    cursor.setDate(cursor.getDate() - 1);
  }
  return streak;
}

function recentWritingDays(
  history: WritingHistory,
  count = 7,
): { key: string; label: string; words: number }[] {
  return Array.from({ length: count }, (_value, index) => {
    const date = new Date();
    date.setHours(12, 0, 0, 0);
    date.setDate(date.getDate() - (count - 1 - index));
    return {
      key: dayKey(date),
      label:
        index === count - 1
          ? 'Today'
          : index === count - 2
            ? 'Yesterday'
            : date.toLocaleDateString(undefined, { weekday: 'short' }),
      words: history[dayKey(date)] ?? 0,
    };
  });
}

function writingMonth(
  history: WritingHistory,
  offset: number,
): {
  label: string;
  firstWeekday: number;
  days: { key: string; day: number; words: number }[];
} {
  const now = new Date();
  const first = new Date(now.getFullYear(), now.getMonth() + offset, 1);
  const count = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
  return {
    label: first.toLocaleDateString(undefined, {
      month: 'long',
      year: 'numeric',
    }),
    firstWeekday: first.getDay(),
    days: Array.from({ length: count }, (_value, index) => {
      const date = new Date(first.getFullYear(), first.getMonth(), index + 1);
      const key = dayKey(date);
      return { key, day: index + 1, words: history[key] ?? 0 };
    }),
  };
}

interface SavedLayout {
  binder: boolean;
  inspector: boolean;
  focus: boolean;
  mirror: boolean;
  widths: { binder: number; inspector: number };
}

function readLayouts(): Record<string, SavedLayout> {
  try {
    const stored = window.localStorage.getItem('istorya.layouts.v1');
    if (stored) {
      const parsed = JSON.parse(stored) as Record<string, unknown>;
      const layouts: Record<string, SavedLayout> = {};
      for (const [name, value] of Object.entries(parsed)) {
        if (!value || typeof value !== 'object') {
          continue;
        }
        const layout = value as Partial<SavedLayout>;
        layouts[name] = {
          binder: layout.binder !== false,
          inspector: layout.inspector !== false,
          focus: layout.focus === true,
          mirror: layout.mirror === true,
          widths: {
            binder: clampPanelWidth(layout.widths?.binder ?? 280),
            inspector: clampPanelWidth(layout.widths?.inspector ?? 300),
          },
        };
      }
      return layouts;
    }
  } catch {
    // Ignore malformed local layouts.
  }
  return {};
}

interface StoredTabs {
  tabs: { id: string; title: string }[];
  activeId: string | null;
}

function readTabsMap(): Record<string, StoredTabs> {
  try {
    const stored = window.localStorage.getItem('istorya.tabs.v1');
    if (stored) {
      const parsed = JSON.parse(stored) as Record<string, unknown>;
      const map: Record<string, StoredTabs> = {};
      for (const [projectId, value] of Object.entries(parsed)) {
        if (!value || typeof value !== 'object') {
          continue;
        }
        const record = value as { tabs?: unknown; activeId?: unknown };
        const tabs = Array.isArray(record.tabs)
          ? record.tabs.flatMap((tab) => {
              if (!tab || typeof tab !== 'object') {
                return [];
              }
              const item = tab as { id?: unknown; title?: unknown };
              return typeof item.id === 'string' && typeof item.title === 'string'
                ? [{ id: item.id, title: item.title }]
                : [];
            })
          : [];
        map[projectId] = {
          tabs,
          activeId: typeof record.activeId === 'string' ? record.activeId : null,
        };
      }
      return map;
    }
  } catch {
    // Ignore malformed local tabs.
  }
  return {};
}

interface DiffLine {
  kind: 'same' | 'added' | 'removed';
  text: string;
}

function diffLines(current: string, version: string): DiffLine[] {
  const left = current.split('\n');
  const right = version.split('\n');
  let start = 0;
  while (start < left.length && start < right.length && left[start] === right[start]) {
    start += 1;
  }
  let leftEnd = left.length - 1;
  let rightEnd = right.length - 1;
  while (
    leftEnd >= start &&
    rightEnd >= start &&
    left[leftEnd] === right[rightEnd]
  ) {
    leftEnd -= 1;
    rightEnd -= 1;
  }
  return [
    ...left.slice(0, start).map((text) => ({ kind: 'same' as const, text })),
    ...left
      .slice(start, leftEnd + 1)
      .map((text) => ({ kind: 'removed' as const, text })),
    ...right
      .slice(start, rightEnd + 1)
      .map((text) => ({ kind: 'added' as const, text })),
    ...left
      .slice(leftEnd + 1)
      .map((text) => ({ kind: 'same' as const, text })),
  ];
}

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
  const [statusDraft, setStatusDraft] = useState('');
  const [customStatuses, setCustomStatuses] = useState<string[]>(readCustomStatuses);
  const [saveState, setSaveState] = useState<SaveState>('saved');
  const [message, setMessage] = useState<string | null>(null);
  const [externalConflict, setExternalConflict] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [shortcuts, setShortcuts] = useState<ShortcutMap>(readShortcuts);
  const [recordingShortcut, setRecordingShortcut] = useState<
    keyof ShortcutMap | null
  >(null);
  const [integrityChecking, setIntegrityChecking] = useState(false);
  const [canonBranches, setCanonBranches] = useState<CanonBranch[]>([]);
  const [canonName, setCanonName] = useState('');
  const [canonParentId, setCanonParentId] = useState('');
  const [versionsOpen, setVersionsOpen] = useState(false);
  const [tabs, setTabs] = useState<{ id: string; title: string }[]>(() => {
    const stored = readTabsMap()[snapshot.manifest.project_id];
    return stored ? stored.tabs : [];
  });
  const [versions, setVersions] = useState<VersionInfo[]>([]);
  const [versionPreview, setVersionPreview] = useState<{
    info: VersionInfo;
    content: string;
  } | null>(null);
  const [showVersionDiff, setShowVersionDiff] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchTypeFilter, setSearchTypeFilter] = useState<
    'all' | 'book' | 'chapter' | 'scene'
  >('all');
  const [searchResults, setSearchResults] = useState<SearchResults | null>(null);
  const [wikiSearchResults, setWikiSearchResults] =
    useState<WikiSearchResults | null>(null);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [creating, setCreating] = useState<{
    kind: 'book' | 'chapter' | 'scene';
    parentId: string;
  } | null>(null);
  const [newTitle, setNewTitle] = useState('');
  const [busy, setBusy] = useState(false);
  const [view, setView] = useState<'write' | 'wiki' | 'graph' | 'map' | 'read'>('write');
  const [readerProfiles, setReaderProfiles] = useState<ReaderProfileView[]>([]);
  const [readerProfileId, setReaderProfileId] = useState('');
  const [readerData, setReaderData] = useState<ReaderView | null>(null);
  const [readerChapterId, setReaderChapterId] = useState('');
  const [readerEntityId, setReaderEntityId] = useState('');
  const [readerName, setReaderName] = useState('');
  const [readerBusy, setReaderBusy] = useState(false);
  const [readerAuthorTools, setReaderAuthorTools] = useState(false);
  const [readerAudit, setReaderAudit] = useState<SpoilerAuditView[]>([]);
  const [readerDecisions, setReaderDecisions] = useState<SpoilerDecisionView[]>([]);
  const [readerSearchQuery, setReaderSearchQuery] = useState('');
  const [readerSearchResults, setReaderSearchResults] =
    useState<ReaderSearchResults | null>(null);
  const [readerBookmarks, setReaderBookmarks] = useState<ReaderBookmarkView[]>([]);
  const [readerAnnotations, setReaderAnnotations] = useState<ReaderAnnotationView[]>([]);
  const [readerNote, setReaderNote] = useState('');
  const [readerLayout, setReaderLayout] = useState<'single' | 'continuous'>('single');
  const [readerFocus, setReaderFocus] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [splitOpen, setSplitOpen] = useState(false);
  const [richText, setRichText] = useState(
    () => window.localStorage.getItem('istorya.richText.v1') === 'true',
  );
  const [focusMode, setFocusMode] = useState(false);
  const [formatState, setFormatState] = useState({ bold: false, italic: false });
  const [sessionBase, setSessionBase] = useState(0);
  const [sessionGoal, setSessionGoal] = useState(() => {
    const value = Number(window.localStorage.getItem('istorya.sessionGoal.v1') ?? '0');
    return Number.isFinite(value) && value > 0 ? value : 0;
  });
  const [dailyGoal, setDailyGoal] = useState(() => {
    const value = Number(window.localStorage.getItem('istorya.dailyGoal.v1') ?? '0');
    return Number.isFinite(value) && value > 0 ? value : 0;
  });
  const [typewriter, setTypewriter] = useState(
    () => window.localStorage.getItem('istorya.typewriter.v1') === 'true',
  );
  const [sourceHighlight, setSourceHighlight] = useState<{
    start: number;
    end: number;
  } | null>(null);
  const [sourceScroll, setSourceScroll] = useState(0);
  const [binderOpen, setBinderOpen] = useState(() => readPanelVisibility().binder);
  const [inspectorOpen, setInspectorOpen] = useState(
    () => readPanelVisibility().inspector,
  );
  const [panelWidths, setPanelWidths] = useState(readPanelWidths);
  const [layouts, setLayouts] = useState(readLayouts);
  const [layoutName, setLayoutName] = useState('');
  const [defaultLayout, setDefaultLayout] = useState(() => {
    try {
      return window.localStorage.getItem('istorya.defaultLayout.v1') ?? '';
    } catch {
      return '';
    }
  });
  const [mirrorPanels, setMirrorPanels] = useState(readMirrorPanels);
  const [typography, setTypography] = useState<EditorTypography>(readTypography);
  const [writingHistory, setWritingHistory] = useState<WritingHistory>(() =>
    readWritingHistory(snapshot.manifest.project_id),
  );
  const [backupPolicy, setBackupPolicy] = useState<BackupPolicy>({
    intervalMinutes: 0,
    retentionDays: 30,
    archiveRetentionDays: 60,
    lastBackupAt: null,
    encryptScheduled: false,
  });
  const [backupKey, setBackupKey] = useState<string | null>(null);
  const [importProposal, setImportProposal] = useState<ImportStructureProposal | null>(null);
  const [importAiBusy, setImportAiBusy] = useState(false);
  const [backupEntries, setBackupEntries] = useState<BackupEntry[]>([]);
  const [backupPreview, setBackupPreview] = useState<BackupPreview | null>(null);
  const [assetAttributions, setAssetAttributions] = useState<AssetAttributionView[]>([]);
  const [attributionPath, setAttributionPath] = useState('');
  const [attributionTitle, setAttributionTitle] = useState('');
  const [attributionAuthor, setAttributionAuthor] = useState('');
  const [attributionSource, setAttributionSource] = useState('');
  const [attributionLicense, setAttributionLicense] = useState('');
  const [attributionNotes, setAttributionNotes] = useState('');
  const [archiveEntries, setArchiveEntries] = useState<ArchiveEntry[]>([]);
  const [exportScope, setExportScope] = useState<'project' | 'book' | 'chapter'>('project');
  const [exportTitlePage, setExportTitlePage] = useState(false);
  const [exportToc, setExportToc] = useState(false);
  const [exportNumberChapters, setExportNumberChapters] = useState(false);
  const [exportHeader, setExportHeader] = useState('');
  const [exportFooter, setExportFooter] = useState('');
  const [exportFrontMatter, setExportFrontMatter] = useState('');
  const [frontMatterTemplate, setFrontMatterTemplate] = useState('custom');
  const [layoutTemplate, setLayoutTemplate] = useState('custom');
  const [exportPageSize, setExportPageSize] = useState<'letter' | 'a4' | 'a5' | '6x9'>('letter');
  const [exportBleed, setExportBleed] = useState(false);
  const [calendarOffset, setCalendarOffset] = useState(0);
  const [selectedDay, setSelectedDay] = useState(() => dayKey(new Date()));
  const [wikiFocus, setWikiFocus] = useState<WikiFocusRequest | null>(null);
  const wikiFocusToken = useRef(0);
  const [linkEntities, setLinkEntities] = useState<EntitySummary[]>([]);
  const [linkEntityId, setLinkEntityId] = useState('');
  const [aiSchedule, setAiSchedule] = useState({ mode: 'manual', intervalSeconds: 0 });
  const [aiReaderProfileId, setAiReaderProfileId] = useState('');
  const aiEditCountRef = useRef(0);

  useEffect(() => {
    if (!isTauri()) {
      return;
    }
    let listener: Awaited<ReturnType<typeof onBackButtonPress>> | undefined;
    let cancelled = false;
    void onBackButtonPress(() => {
      if (binderOpen) {
        setBinderOpen(false);
      } else if (searchOpen) {
        closeSearch();
      } else if (creating) {
        setCreating(null);
      } else if (focusMode) {
        setFocusMode(false);
      } else if (view !== 'write') {
        setView('write');
      } else {
        onBack();
      }
    })
      .then((stop) => {
        if (cancelled) {
          void stop.unregister();
        } else {
          listener = stop;
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
      void listener?.unregister();
    };
  }, [binderOpen, searchOpen, creating, focusMode, view, onBack]);

  useEffect(() => {
    let active = true;
    void Promise.all([
      api.getBackupPolicy(),
      api.listFullBackups(),
      api.listArchiveEntries(),
    ])
      .then(([policy, entries, archived]) => {
        if (active) {
          setBackupPolicy(policy);
          setBackupEntries(entries);
          setArchiveEntries(archived);
        }
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [snapshot.manifest.project_id]);

  useEffect(() => {
    if (backupPolicy.intervalMinutes <= 0) {
      return;
    }
    let active = true;
    const run = async () => {
      try {
        const path = await api.maybeFullBackup();
        if (path && active) {
          setMessage(`Automatic backup saved to ${path}.`);
          setBackupEntries(await api.listFullBackups());
        }
      } catch (error) {
        if (active) {
          setMessage(messageOf(error));
        }
      }
    };
    void run();
    const timer = window.setInterval(() => void run(), 60_000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [backupPolicy.intervalMinutes, snapshot.manifest.project_id]);

  const snapshotRef = useRef(snapshot);
  const docRef = useRef<DocumentPayload | null>(null);
  const contentRef = useRef('');
  const editorRef = useRef<HTMLTextAreaElement | null>(null);
  const importRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    snapshotRef.current = snapshot;
  }, [snapshot]);

  useEffect(() => {
    if (settings.aiConsent !== 'enabled') {
      setAiSchedule({ mode: 'manual', intervalSeconds: 0 });
      setAiReaderProfileId('');
      return;
    }
    let active = true;
    void Promise.all([api.aiSchedule(), api.listReaderProfiles()])
      .then(([schedule, profiles]) => {
        if (!active) {
          return;
        }
        setAiSchedule(schedule);
        setAiReaderProfileId((current) =>
          profiles.some((profile) => profile.id === current)
            ? current
            : (profiles[0]?.id ?? ''),
        );
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [settings.aiConsent, snapshot.manifest.project_id]);

  useEffect(() => {
    if (settings.aiConsent !== 'enabled' || aiSchedule.mode !== 'interval') {
      return;
    }
    const timer = window.setInterval(
      () => {
        void api.aiProcessJobs(2).catch(() => undefined);
      },
      Math.max(30, aiSchedule.intervalSeconds || 300) * 1000,
    );
    return () => window.clearInterval(timer);
  }, [aiSchedule.intervalSeconds, aiSchedule.mode, settings.aiConsent]);

  const runScheduledAi = useCallback(
    async (reason: 'after_save' | 'after_edits' | 'before_export' | 'on_close') => {
      if (settings.aiConsent !== 'enabled' || aiReaderProfileId === '') {
        return;
      }
      let shouldRun = false;
      if (reason === 'after_save') {
        shouldRun = aiSchedule.mode === 'after_save';
      } else if (reason === 'after_edits') {
        const threshold = Math.max(1, aiSchedule.intervalSeconds || 10);
        shouldRun =
          aiSchedule.mode === 'after_edits' &&
          aiEditCountRef.current % threshold === 0;
      } else if (reason === 'before_export') {
        shouldRun = aiSchedule.mode === 'before_export';
      } else if (reason === 'on_close') {
        shouldRun = aiSchedule.mode === 'on_close';
      }
      if (!shouldRun) {
        return;
      }
      try {
        await api.aiEnqueueJob(
          'continuity',
          'Check the revealed reading context for continuity problems.',
          aiReaderProfileId,
          null,
        );
        await api.aiProcessJobs(1);
      } catch {
        // Scheduled checks must never block writing or exporting.
      }
    },
    [
      aiReaderProfileId,
      aiSchedule.intervalSeconds,
      aiSchedule.mode,
      settings.aiConsent,
    ],
  );

  const runScheduledRef = useRef(runScheduledAi);
  useEffect(() => {
    runScheduledRef.current = runScheduledAi;
  }, [runScheduledAi]);

  useEffect(() => {
    window.localStorage.setItem(
      'istorya.panels.v1',
      JSON.stringify({ binder: binderOpen, inspector: inspectorOpen }),
    );
  }, [binderOpen, inspectorOpen]);

  useEffect(() => {
    window.localStorage.setItem(
      'istorya.panelWidths.v1',
      JSON.stringify(panelWidths),
    );
  }, [panelWidths]);

  useEffect(() => {
    window.localStorage.setItem('istorya.layouts.v1', JSON.stringify(layouts));
  }, [layouts]);

  useEffect(() => {
    window.localStorage.setItem('istorya.defaultLayout.v1', defaultLayout);
  }, [defaultLayout]);

  useEffect(() => {
    window.localStorage.setItem('istorya.mirrorPanels.v1', String(mirrorPanels));
  }, [mirrorPanels]);

  useEffect(() => {
    window.localStorage.setItem('istorya.typography.v1', JSON.stringify(typography));
  }, [typography]);

  useEffect(() => {
    if (!doc) {
      return;
    }
    const map = readTabsMap();
    map[snapshot.manifest.project_id] = { tabs, activeId: doc.id };
    window.localStorage.setItem('istorya.tabs.v1', JSON.stringify(map));
  }, [tabs, doc, snapshot.manifest.project_id]);

  useEffect(() => {
    const map = readWritingHistoryMap();
    map[snapshot.manifest.project_id] = writingHistory;
    window.localStorage.setItem(
      'istorya.writingHistory.v2',
      JSON.stringify(map),
    );
  }, [writingHistory, snapshot.manifest.project_id]);

  useEffect(() => {
    if (view !== 'write' && view !== 'read') {
      return;
    }
    let active = true;
    void api
      .listCanonBranches()
      .then((branches) => {
        if (active) {
          setCanonBranches(branches);
        }
      })
      .catch((error) => {
        if (active) {
          setMessage(messageOf(error));
        }
      });
    return () => {
      active = false;
    };
  }, [view]);

  useEffect(() => {
    if (view !== 'write') {
      return;
    }
    let active = true;
    void api
      .listEntities()
      .then((entities) => {
        if (!active) {
          return;
        }
        setLinkEntities(entities);
        setLinkEntityId((current) =>
          entities.some((entity) => entity.id === current)
            ? current
            : (entities[0]?.id ?? ''),
        );
      })
      .catch((error) => {
        if (active) {
          setMessage(messageOf(error));
        }
      });
    return () => {
      active = false;
    };
  }, [view]);

  const saveNow = useCallback(async (override?: string) => {
    const current = docRef.current;
    if (!current) {
      return;
    }
    const text = override ?? contentRef.current;
    if (text === current.content) {
      setSaveState('saved');
      return;
    }
    setSaveState('saving');
    try {
      const saved = await api.saveDocument(current.id, text);
      if (saved.wordCount > current.wordCount) {
        const added = saved.wordCount - current.wordCount;
        setWritingHistory((history) => {
          const today = dayKey(new Date());
          return { ...history, [today]: (history[today] ?? 0) + added };
        });
      }
      docRef.current = saved;
      setDoc(saved);
      setSaveState(contentRef.current === saved.content ? 'saved' : 'dirty');
      onSnapshotChange(withWordCount(snapshotRef.current, saved.id, saved.wordCount));
      aiEditCountRef.current += 1;
      void runScheduledAi('after_save');
      void runScheduledAi('after_edits');
    } catch (error) {
      setSaveState('error');
      setMessage(messageOf(error));
    }
  }, [onSnapshotChange, runScheduledAi]);

  const checkExternalChanges = useCallback(
    async (announce: boolean) => {
      const current = docRef.current;
      if (!current) {
        return;
      }
      try {
        const latest = await api.readDocument(current.id);
        if (latest.content === current.content) {
          setExternalConflict(false);
          if (announce) {
            setMessage('No external changes.');
          }
          return;
        }
        if (contentRef.current !== current.content) {
          setExternalConflict(true);
          setMessage(
            'External changes detected. Save or discard local edits before reloading.',
          );
          return;
        }
        docRef.current = latest;
        contentRef.current = latest.content;
        setDoc(latest);
        setContent(latest.content);
        setSaveState('saved');
        setExternalConflict(false);
        onSnapshotChange(
          withWordCount(snapshotRef.current, latest.id, latest.wordCount),
        );
        setMessage('Reloaded changes from disk.');
      } catch (error) {
        if (announce) {
          setMessage(messageOf(error));
        }
      }
    },
    [onSnapshotChange],
  );

  async function reloadExternalChanges() {
    const current = docRef.current;
    if (!current) {
      return;
    }
    try {
      const latest = await api.readDocument(current.id);
      docRef.current = latest;
      contentRef.current = latest.content;
      setDoc(latest);
      setContent(latest.content);
      setSaveState('saved');
      setExternalConflict(false);
      onSnapshotChange(withWordCount(snapshotRef.current, latest.id, latest.wordCount));
      setMessage('Reloaded changes from disk and discarded local edits.');
    } catch (error) {
      setMessage(messageOf(error));
    }
  }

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
        setTabs((current) => {
          if (current.some((tab) => tab.id === next.id)) {
            return current.map((tab) =>
              tab.id === next.id ? { ...tab, title: next.title } : tab,
            );
          }
          return [...current, { id: next.id, title: next.title }];
        });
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

  useEffect(() => {
    if (view !== 'read' && view !== 'graph' && view !== 'map') {
      return;
    }
    let active = true;
    setReaderBusy(true);
    void api
      .listReaderProfiles()
      .then((profiles) => {
        if (!active) {
          return;
        }
        setReaderProfiles(profiles);
        setReaderProfileId((current) =>
          profiles.some((profile) => profile.id === current)
            ? current
            : (profiles[0]?.id ?? ''),
        );
      })
      .catch((error) => {
        if (active) {
          setMessage(messageOf(error));
        }
      })
      .finally(() => {
        if (active) {
          setReaderBusy(false);
        }
      });
    return () => {
      active = false;
    };
  }, [view, snapshot.manifest.project_id]);

  useEffect(() => {
    if (view !== 'read' || readerProfileId === '') {
      return;
    }
    let active = true;
    setReaderBusy(true);
    void api
      .readerView(readerProfileId)
      .then((data) => {
        if (!active) {
          return;
        }
        setReaderData(data);
        const chapters = data.books.flatMap((book) => book.chapters);
        setReaderChapterId((current) =>
          chapters.some((chapter) => chapter.id === current)
            ? current
            : (chapters[0]?.id ?? ''),
        );
      })
      .catch((error) => {
        if (active) {
          setMessage(messageOf(error));
        }
      })
      .finally(() => {
        if (active) {
          setReaderBusy(false);
        }
      });
    return () => {
      active = false;
    };
  }, [readerProfileId, view]);

  useEffect(() => {
    if (view !== 'read' || !readerAuthorTools || readerProfileId === '') {
      setReaderAudit([]);
      return;
    }
    let active = true;
    void Promise.all([
      api.spoilerAudit(readerProfileId, 30),
      api.spoilerReport(readerProfileId, 60),
    ])
      .then(([entries, decisions]) => {
        if (active) {
          setReaderAudit(entries);
          setReaderDecisions(decisions);
        }
      })
      .catch((error) => {
        if (active) {
          setMessage(messageOf(error));
        }
      });
    return () => {
      active = false;
    };
  }, [readerAuthorTools, readerProfileId, view]);

  useEffect(() => {
    if (view !== 'read' || readerProfileId === '') {
      setReaderBookmarks([]);
      setReaderAnnotations([]);
      return;
    }
    let active = true;
    void Promise.all([
      api.readerBookmarks(readerProfileId),
      api.readerAnnotations(readerProfileId),
    ])
      .then(([bookmarks, annotations]) => {
        if (active) {
          setReaderBookmarks(bookmarks);
          setReaderAnnotations(annotations);
        }
      })
      .catch((error) => {
        if (active) {
          setMessage(messageOf(error));
        }
      });
    return () => {
      active = false;
    };
  }, [readerProfileId, view]);

  const firstChapter = snapshot.books.flatMap((book) => book.chapters)[0];

  useEffect(() => {
    if (docRef.current || !firstChapter) {
      return;
    }
    const stored = readTabsMap()[snapshot.manifest.project_id];
    const target =
      stored?.activeId &&
      stored.tabs.some((tab) => tab.id === stored.activeId)
        ? stored.activeId
        : firstChapter.id;
    void selectDocument(target);
  }, [firstChapter, selectDocument, snapshot.manifest.project_id]);

  useEffect(() => {
    if (doc) {
      setSessionBase(countWords(doc.content));
    }
  }, [doc?.id]);

  useEffect(() => {
    setStatusDraft(doc?.status ?? '');
  }, [doc?.id, doc?.status]);

  const saveStatus = useCallback(async () => {
    const current = docRef.current;
    if (!current) {
      return;
    }
    const trimmed = statusDraft.trim();
    if (trimmed === (current.status ?? '')) {
      return;
    }
    try {
      const updated = await api.setDocumentStatus(current.id, trimmed === '' ? null : trimmed);
      docRef.current = updated;
      setDoc(updated);
      setStatusDraft(updated.status ?? '');
      if (trimmed !== '') {
        setCustomStatuses((current) => {
          if (current.includes(trimmed)) {
            return current;
          }
          const next = [...current, trimmed];
          window.localStorage.setItem('istorya.statuses.v1', JSON.stringify(next));
          return next;
        });
      }
      setMessage('Status saved.');
    } catch (error) {
      setMessage(messageOf(error));
    }
  }, [statusDraft]);

  useEffect(() => {
    window.localStorage.setItem('istorya.sessionGoal.v1', String(sessionGoal));
  }, [sessionGoal]);

  useEffect(() => {
    window.localStorage.setItem('istorya.dailyGoal.v1', String(dailyGoal));
  }, [dailyGoal]);

  useEffect(() => {
    window.localStorage.setItem('istorya.richText.v1', String(richText));
  }, [richText]);

  useEffect(() => {
    window.localStorage.setItem('istorya.typewriter.v1', String(typewriter));
  }, [typewriter]);

  useEffect(() => {
    window.localStorage.setItem('istorya.shortcuts.v1', JSON.stringify(shortcuts));
  }, [shortcuts]);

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
      if (recordingShortcut) {
        event.preventDefault();
        const combo = shortcutFromEvent(event);
        if (combo) {
          setShortcuts((current) => ({
            ...current,
            [recordingShortcut]: combo,
          }));
          setRecordingShortcut(null);
        }
        return;
      }
      if (
        (event.metaKey || event.ctrlKey) &&
        event.altKey &&
        event.key === '2'
      ) {
        event.preventDefault();
        toggleHeading();
        return;
      }
      if (matchesShortcut(event, shortcuts.bold)) {
        event.preventDefault();
        toggleWrap('**');
        return;
      }
      if (matchesShortcut(event, shortcuts.italic)) {
        event.preventDefault();
        toggleWrap('*');
        return;
      }
      if (matchesShortcut(event, shortcuts.link)) {
        event.preventDefault();
        insertEntityLink();
        return;
      }
      if (event.key === 'Escape' && shortcutsOpen) {
        setShortcutsOpen(false);
        return;
      }
      if (event.key === 'Escape' && previewOpen) {
        setPreviewOpen(false);
        return;
      }
      if (matchesShortcut(event, shortcuts.preview)) {
        event.preventDefault();
        if (docRef.current) {
          setPreviewOpen((value) => {
            if (!value) {
              setSplitOpen(false);
            }
            return !value;
          });
        }
        return;
      }
      if (matchesShortcut(event, shortcuts.focus)) {
        event.preventDefault();
        setFocusMode((value) => !value);
        return;
      }
      if (matchesShortcut(event, shortcuts.save)) {
        event.preventDefault();
        void saveNow();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    linkEntities,
    linkEntityId,
    previewOpen,
    recordingShortcut,
    saveNow,
    shortcuts,
    shortcutsOpen,
  ]);

  useEffect(() => {
    const onFocus = () => {
      void checkExternalChanges(false);
    };
    window.addEventListener('focus', onFocus);
    const timer = window.setInterval(
      () => {
        if (document.visibilityState === 'visible') {
          void checkExternalChanges(false);
        }
      },
      settings.lowResourceMode ? 15_000 : 5_000,
    );
    return () => {
      window.removeEventListener('focus', onFocus);
      window.clearInterval(timer);
    };
  }, [checkExternalChanges, settings.lowResourceMode]);

  useEffect(() => {
    return () => {
      const current = docRef.current;
      if (current && contentRef.current !== current.content) {
        void api.saveDocument(current.id, contentRef.current).catch(() => undefined);
      }
      void runScheduledRef.current('on_close');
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
      setWikiSearchResults(null);
      setSearching(false);
      setSearchError(null);
      return () => {
        active = false;
      };
    }
    setSearching(true);
    const limit = settings.lowResourceMode ? 15 : 30;
    const timer = window.setTimeout(() => {
      void Promise.all([
        api.searchProject(searchQuery.trim(), limit),
        api.searchWiki(searchQuery.trim(), limit),
      ])
        .then(([results, wikiResults]) => {
          if (active) {
            setSearchResults(results);
            setWikiSearchResults(wikiResults);
            setSearchError(null);
          }
        })
        .catch((error) => {
          if (active) {
            setSearchResults(null);
            setWikiSearchResults(null);
            setSearchError(messageOf(error));
          }
        })
        .finally(() => {
          if (active) {
            setSearching(false);
          }
        });
    }, settings.lowResourceMode ? 320 : 180);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [searchOpen, searchQuery, settings.lowResourceMode]);

  useEffect(() => {
    if (!focusMode) {
      return;
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setFocusMode(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [focusMode]);

  function closeSearch() {
    setSearchOpen(false);
    setSearchQuery('');
    setSearchResults(null);
    setWikiSearchResults(null);
    setSearchError(null);
  }

  async function openSearchHit(documentId: string) {
    await selectDocument(documentId);
    closeSearch();
  }

  function openWikiSearchHit(entityId: string) {
    wikiFocusToken.current += 1;
    setWikiFocus({ entityId, token: wikiFocusToken.current });
    setView('wiki');
    closeSearch();
  }

  function closeTab(documentId: string) {
    const index = tabs.findIndex((tab) => tab.id === documentId);
    if (index < 0) {
      return;
    }
    const next = tabs.filter((tab) => tab.id !== documentId);
    setTabs(next);
    if (docRef.current?.id !== documentId) {
      return;
    }
    const neighbor = next[Math.min(index, next.length - 1)];
    if (neighbor) {
      void selectDocument(neighbor.id);
    } else {
      docRef.current = null;
      contentRef.current = '';
      setDoc(null);
      setContent('');
    }
  }

  function openWikiDocument(documentId: string) {
    setView('write');
    void selectDocument(documentId);
  }

  function changeContent(value: string) {
    contentRef.current = value;
    setContent(value);
  }

  function exportSlug(title: string): string {
    return (
      title
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '') || 'project'
    );
  }

  async function collectProjectMarkdown(): Promise<{
    title: string;
    author: string;
    markdown: string;
  }> {
    await saveNow();
    await backupBeforeChange();
    const project = snapshotRef.current;
    const currentId = docRef.current?.id;
    let selectedBooks = project.books;
    if (exportScope !== 'project' && currentId) {
      for (const book of project.books) {
        const chapter = book.chapters.find(
          (item) => item.id === currentId || item.scenes.some((scene) => scene.id === currentId),
        );
        if (!chapter) {
          continue;
        }
        selectedBooks =
          exportScope === 'book'
            ? [book]
            : [{ ...book, chapters: [chapter] }];
        break;
      }
    }
    const lines: string[] = [`# ${project.manifest.title}`, ''];
    if (exportFrontMatter.trim() !== '') {
      lines.push(exportFrontMatter.trim(), '');
    }
    let chapterNumber = 0;
    for (const book of selectedBooks) {
      lines.push(`# ${book.title}`, '');
      for (const chapter of book.chapters) {
        chapterNumber += 1;
        const chapterTitle = exportNumberChapters
          ? `Chapter ${chapterNumber}: ${chapter.title}`
          : chapter.title;
        lines.push(`## ${chapterTitle}`, '');
        const chapterDoc = await api.readDocument(chapter.id);
        if (chapterDoc.content.trim() !== '') {
          lines.push(chapterDoc.content.trimEnd(), '');
        }
        for (const scene of chapter.scenes) {
          lines.push(`### ${scene.title}`, '');
          const sceneDoc = await api.readDocument(scene.id);
          if (sceneDoc.content.trim() !== '') {
            lines.push(sceneDoc.content.trimEnd(), '');
          }
        }
      }
    }
    return {
      title: project.manifest.title,
      author: project.manifest.author,
      markdown: lines.join('\n'),
    };
  }

  function bookExportOptions(project: {
    title: string;
    author: string;
  }): BookExportOptions {
    return {
      title: project.title,
      author: project.author,
      titlePage: exportTitlePage,
      includeToc: exportToc,
      header: exportHeader.trim(),
      footer: exportFooter.trim(),
      pageSize: exportPageSize,
      bleed: exportBleed,
    };
  }

  async function exportManuscript() {
    void runScheduledAi('before_export');
    try {
      const project = await collectProjectMarkdown();
      const url = URL.createObjectURL(
        new Blob([project.markdown], { type: 'text/markdown;charset=utf-8' }),
      );
      const link = document.createElement('a');
      link.href = url;
      link.download = `${exportSlug(project.title)}-manuscript.md`;
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
    } catch (error) {
      setMessage(messageOf(error));
    }
  }

  function exportWritingHistory() {
    const rows = Object.entries(writingHistory)
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([date, words]) => `${date},${words}`);
    const csv = ['date,words', ...rows].join('\n');
    const url = URL.createObjectURL(
      new Blob([csv], { type: 'text/csv;charset=utf-8' }),
    );
    const link = document.createElement('a');
    link.href = url;
    link.download = 'istorya-writing-history.csv';
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }

  function saveLayout() {
    const name = layoutName.trim();
    if (!name) {
      return;
    }
    setLayouts((current) => ({
      ...current,
      [name]: {
        binder: binderOpen,
        inspector: inspectorOpen,
        focus: focusMode,
        mirror: mirrorPanels,
        widths: panelWidths,
      },
    }));
    setLayoutName('');
  }

  function applyLayout(name: string) {
    const layout = layouts[name];
    if (!layout) {
      return;
    }
    setBinderOpen(layout.binder);
    setInspectorOpen(layout.inspector);
    setFocusMode(layout.focus);
    setMirrorPanels(layout.mirror);
    setPanelWidths(layout.widths);
  }

  function resetLayout() {
    if (defaultLayout && layouts[defaultLayout]) {
      applyLayout(defaultLayout);
      return;
    }
    setBinderOpen(true);
    setInspectorOpen(true);
    setFocusMode(false);
    setMirrorPanels(false);
    setPanelWidths({ binder: 280, inspector: 300 });
  }

  function resizePanel(panel: 'binder' | 'inspector', delta: number) {
    setPanelWidths((current) => ({
      ...current,
      [panel]: clampPanelWidth(current[panel] + delta),
    }));
  }

  function startPanelResize(
    panel: 'binder' | 'inspector',
    event: React.PointerEvent<HTMLDivElement>,
  ) {
    event.preventDefault();
    const startX = event.clientX;
    const startWidth = panelWidths[panel];
    const move = (moveEvent: PointerEvent) => {
      const delta =
        panel === 'binder'
          ? moveEvent.clientX - startX
          : startX - moveEvent.clientX;
      setPanelWidths((current) => ({
        ...current,
        [panel]: clampPanelWidth(startWidth + delta),
      }));
    };
    const stop = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', stop);
      window.removeEventListener('pointercancel', stop);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', stop);
    window.addEventListener('pointercancel', stop);
  }

  function updateSourceHighlight() {
    const editor = editorRef.current;
    if (!editor || !focusMode) {
      setSourceHighlight(null);
      return;
    }
    const text = editor.value;
    const caret = editor.selectionStart;
    let start = text.lastIndexOf('\n\n', Math.max(0, caret - 1));
    start = start < 0 ? 0 : start + 2;
    let end = text.indexOf('\n\n', caret);
    if (end < 0) {
      end = text.length;
    }
    setSourceHighlight({ start, end });
    setSourceScroll(editor.scrollTop);
  }

  function centerTextareaCaret() {
    const editor = editorRef.current;
    if (!editor) {
      return;
    }
    const style = window.getComputedStyle(editor);
    const mirror = document.createElement('div');
    Object.assign(mirror.style, {
      position: 'absolute',
      visibility: 'hidden',
      whiteSpace: 'pre-wrap',
      overflowWrap: 'break-word',
      width: `${editor.clientWidth}px`,
      fontFamily: style.fontFamily,
      fontSize: style.fontSize,
      lineHeight: style.lineHeight,
      padding: style.padding,
      border: style.border,
      boxSizing: style.boxSizing,
    });
    mirror.textContent = editor.value.slice(0, editor.selectionStart);
    const marker = document.createElement('span');
    marker.textContent = '\u200b';
    mirror.appendChild(marker);
    document.body.appendChild(mirror);
    const caretTop = marker.offsetTop;
    mirror.remove();
    const lineHeight = Number.parseFloat(style.lineHeight) || 24;
    editor.scrollTop = Math.max(
      0,
      caretTop - editor.clientHeight / 2 + lineHeight / 2,
    );
  }

  function refreshFormatState() {
    const editor = editorRef.current;
    if (!editor) {
      return;
    }
    const text = contentRef.current;
    const start = editor.selectionStart;
    const end = editor.selectionEnd;
    const selected = text.slice(start, end);
    const hasMarker = (marker: string) =>
      (selected.startsWith(marker) && selected.endsWith(marker)) ||
      (text.slice(Math.max(0, start - marker.length), start) === marker &&
        text.slice(end, end + marker.length) === marker);
    setFormatState({ bold: hasMarker('**'), italic: hasMarker('*') });
  }

  function toggleWrap(marker: string) {
    if (previewOpen) {
      return;
    }
    const editor = editorRef.current;
    if (!editor) {
      return;
    }
    const text = contentRef.current;
    const start = editor.selectionStart;
    const end = editor.selectionEnd;
    if (start === end) {
      const next = text.slice(0, start) + marker + marker + text.slice(end);
      changeContent(next);
      const cursor = start + marker.length;
      window.requestAnimationFrame(() => {
        editorRef.current?.focus();
        editorRef.current?.setSelectionRange(cursor, cursor);
        refreshFormatState();
      });
      return;
    }
    const selected = text.slice(start, end);
    const wrapped =
      selected.startsWith(marker) &&
      selected.endsWith(marker) &&
      selected.length >= marker.length * 2;
    const before = text.slice(Math.max(0, start - marker.length), start);
    const after = text.slice(end, end + marker.length);
    const boldBoundary =
      marker === '*' &&
      (text[start - 2] === '*' || text[end + 1] === '*');
    const surrounded = before === marker && after === marker && !boldBoundary;
    let next: string;
    let selectionStart: number;
    let selectionEnd: number;
    if (wrapped) {
      next = text.slice(0, start) + selected.slice(marker.length, -marker.length) + text.slice(end);
      selectionStart = start;
      selectionEnd = end - marker.length * 2;
    } else if (surrounded) {
      next =
        text.slice(0, start - marker.length) +
        selected +
        text.slice(end + marker.length);
      selectionStart = start - marker.length;
      selectionEnd = end - marker.length;
    } else {
      next = text.slice(0, start) + marker + selected + marker + text.slice(end);
      selectionStart = start + marker.length;
      selectionEnd = end + marker.length;
    }
    changeContent(next);
    window.requestAnimationFrame(() => {
      editorRef.current?.focus();
      editorRef.current?.setSelectionRange(selectionStart, selectionEnd);
      refreshFormatState();
    });
  }

  function toggleBulletList() {
    if (previewOpen) {
      return;
    }
    const editor = editorRef.current;
    if (!editor) {
      return;
    }
    const text = contentRef.current;
    const cursor = editor.selectionStart;
    const lineStart = text.lastIndexOf('\n', Math.max(0, cursor - 1)) + 1;
    const newline = text.indexOf('\n', cursor);
    const lineEnd = newline < 0 ? text.length : newline;
    const line = text.slice(lineStart, lineEnd);
    const nextLine = line.startsWith('- ') ? line.slice(2) : `- ${line}`;
    const next = text.slice(0, lineStart) + nextLine + text.slice(lineEnd);
    changeContent(next);
    const position = lineStart + nextLine.length;
    window.requestAnimationFrame(() => {
      editorRef.current?.focus();
      editorRef.current?.setSelectionRange(position, position);
    });
  }

  function toggleBlockquote() {
    if (previewOpen) {
      return;
    }
    const editor = editorRef.current;
    if (!editor) {
      return;
    }
    const text = contentRef.current;
    const cursor = editor.selectionStart;
    const lineStart = text.lastIndexOf('\n', Math.max(0, cursor - 1)) + 1;
    const newline = text.indexOf('\n', cursor);
    const lineEnd = newline < 0 ? text.length : newline;
    const line = text.slice(lineStart, lineEnd);
    const nextLine = line.startsWith('> ') ? line.slice(2) : `> ${line}`;
    const next = text.slice(0, lineStart) + nextLine + text.slice(lineEnd);
    changeContent(next);
    const position = lineStart + nextLine.length;
    window.requestAnimationFrame(() => {
      editorRef.current?.focus();
      editorRef.current?.setSelectionRange(position, position);
    });
  }

  function toggleOrderedList() {
    if (previewOpen) {
      return;
    }
    const editor = editorRef.current;
    if (!editor) {
      return;
    }
    const text = contentRef.current;
    const cursor = editor.selectionStart;
    const lineStart = text.lastIndexOf('\n', Math.max(0, cursor - 1)) + 1;
    const newline = text.indexOf('\n', cursor);
    const lineEnd = newline < 0 ? text.length : newline;
    const line = text.slice(lineStart, lineEnd);
    const nextLine = line.startsWith('1. ') ? line.slice(3) : `1. ${line}`;
    const next = text.slice(0, lineStart) + nextLine + text.slice(lineEnd);
    changeContent(next);
    const position = lineStart + nextLine.length;
    window.requestAnimationFrame(() => {
      editorRef.current?.focus();
      editorRef.current?.setSelectionRange(position, position);
    });
  }

  function toggleHeading() {
    if (previewOpen) {
      return;
    }
    const editor = editorRef.current;
    if (!editor) {
      return;
    }
    const text = contentRef.current;
    const cursor = editor.selectionStart;
    const lineStart = text.lastIndexOf('\n', Math.max(0, cursor - 1)) + 1;
    const newline = text.indexOf('\n', cursor);
    const lineEnd = newline < 0 ? text.length : newline;
    const line = text.slice(lineStart, lineEnd);
    const prefix = '## ';
    const nextLine = line.startsWith(prefix)
      ? line.slice(prefix.length)
      : `${prefix}${line.replace(/^#{1,6}\s+/, '')}`;
    const next = text.slice(0, lineStart) + nextLine + text.slice(lineEnd);
    changeContent(next);
    const position = lineStart + nextLine.length;
    window.requestAnimationFrame(() => {
      editorRef.current?.focus();
      editorRef.current?.setSelectionRange(position, position);
    });
  }

  function clearFormatting() {
    if (previewOpen) {
      return;
    }
    const editor = editorRef.current;
    if (!editor) {
      return;
    }
    const text = contentRef.current;
    const start = editor.selectionStart;
    const end = editor.selectionEnd;
    if (start === end) {
      return;
    }
    const selected = text.slice(start, end);
    const plain = selected.replace(/\*\*|\*|`/g, '');
    if (plain === selected) {
      return;
    }
    const next = text.slice(0, start) + plain + text.slice(end);
    changeContent(next);
    window.requestAnimationFrame(() => {
      editorRef.current?.focus();
      editorRef.current?.setSelectionRange(start, start + plain.length);
    });
  }

  function insertEntityLink() {
    const entity = linkEntities.find((item) => item.id === linkEntityId);
    if (!entity) {
      return;
    }
    const editor = editorRef.current;
    const text = contentRef.current;
    const start = editor?.selectionStart ?? text.length;
    const end = editor?.selectionEnd ?? start;
    const selected = text.slice(start, end).trim();
    let label = selected;
    if (label === '' || label.includes('\n') || label.includes(']')) {
      label = entity.name;
    }
    label = label.replace(/]/g, '\\]');
    const link = `[${label}](istorya://entity/${entity.id})`;
    const next = text.slice(0, start) + link + text.slice(end);
    changeContent(next);
    const cursor = start + link.length;
    window.requestAnimationFrame(() => {
      editorRef.current?.focus();
      editorRef.current?.setSelectionRange(cursor, cursor);
    });
  }

  function updateEntityLinkLabels() {
    const next = relabelEntityLinks(content, linkEntities);
    if (next === content) {
      return;
    }
    changeContent(next);
    setMessage('Entity link labels updated.');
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

  async function openVersionPreview(version: VersionInfo) {
    if (!doc) {
      return;
    }
    try {
      const text = await api.readVersion(doc.id, version.id);
      setVersionPreview({ info: version, content: text });
      setShowVersionDiff(false);
    } catch (error) {
      setMessage(messageOf(error));
    }
  }

  async function backupBeforeChange() {
    if (backupPolicy.intervalMinutes <= 0) {
      return;
    }
    try {
      if (backupPolicy.encryptScheduled) {
        const key = backupKey ?? (await api.backupKey());
        await api.runEncryptedFullBackup(key);
      } else {
        await api.runFullBackup();
      }
      setBackupEntries(await api.listFullBackups());
    } catch {
      // A failed safety backup must not block the user's export or import.
    }
  }

  async function importMarkdownFiles(files: File[]) {
    if (!snapshotRef.current.books[0]) {
      setMessage('Create a book before importing a manuscript.');
      return;
    }
    try {
      const prepared = [];
      for (const file of files) {
        const fallbackTitle =
          file.name.replace(/\.(md|markdown|html?|docx|epub|txt|rtf|odt|pdf)$/i, '').trim() ||
          'Imported chapter';
        const isDocx = /\.docx$/i.test(file.name);
        const isEpub = /\.epub$/i.test(file.name);
        const isRtf = /\.rtf$/i.test(file.name);
        const isOdt = /\.odt$/i.test(file.name);
        const isPdf = /\.pdf$/i.test(file.name);
        const epub = isEpub
          ? epubToMarkdown(await file.arrayBuffer())
          : null;
        let raw: string;
        if (isDocx) {
          raw = await docxToMarkdown(await file.arrayBuffer());
        } else if (epub) {
          raw = epub.markdown;
        } else if (isRtf) {
          raw = rtfToMarkdown(await file.arrayBuffer());
        } else if (isOdt) {
          raw = odtToMarkdown(await file.arrayBuffer());
        } else if (isPdf) {
          raw = await pdfToMarkdown(await file.arrayBuffer());
        } else {
          raw = await file.text();
        }
        const markdown = /\.html?$/i.test(file.name) ? htmlToMarkdown(raw) : raw;
        prepared.push({
          name: file.name,
          title: epub?.title || fallbackTitle,
          markdown,
        });
      }
      setImportProposal(proposeImportStructure(prepared));
      setMessage('Review the import structure before applying it.');
    } catch (error) {
      setMessage(messageOf(error));
    }
  }

  async function refineImportProposal() {
    if (!importProposal) {
      return;
    }
    if (settings.aiConsent !== 'enabled' || aiReaderProfileId === '') {
      setMessage('Enable local AI and choose a reader profile before refining imports.');
      return;
    }
    setImportAiBusy(true);
    try {
      const result = await api.aiRunAssistant(
        aiReaderProfileId,
        'extraction',
        buildImportRefinePrompt(importProposal),
        20,
        null,
      );
      setImportProposal(applyAiStructureProposal(importProposal, result.text));
      setMessage(
        `Local AI (${result.model}) proposed a revised structure. Review it before approving.`,
      );
    } catch (error) {
      setMessage(messageOf(error));
    } finally {
      setImportAiBusy(false);
    }
  }

  async function approveImportProposal() {
    const proposal = importProposal;
    const book = snapshotRef.current.books[0];
    if (!proposal || !book) {
      return;
    }
    try {
      await backupBeforeChange();
      let lastId: string | null = null;
      for (const chapter of proposal.chapters) {
        const created = await api.createChapter(
          book.id,
          chapter.title || 'Imported chapter',
        );
        if (chapter.content !== '') {
          await api.saveDocument(created.id, chapter.content);
        }
        lastId = created.id;
        for (const scene of chapter.scenes) {
          const createdScene = await api.createScene(created.id, scene.title);
          if (scene.content !== '') {
            await api.saveDocument(createdScene.id, scene.content);
          }
          lastId = createdScene.id;
        }
      }
      const noteParts = [...proposal.notes];
      if (proposal.metadata.length > 0) {
        noteParts.push(
          [
            '## Metadata',
            ...proposal.metadata.map((item) => `- ${item.key}: ${item.value}`),
          ].join('\n'),
        );
      }
      if (noteParts.length > 0) {
        const notesChapter = await api.createChapter(book.id, 'Import Notes');
        await api.saveDocument(notesChapter.id, `${noteParts.join('\n\n')}\n`);
        lastId = notesChapter.id;
      }
      if (lastId) {
        await refreshSnapshot(lastId);
      }
      setImportProposal(null);
      setMessage('Import applied.');
    } catch (error) {
      setMessage(messageOf(error));
    }
  }

  function renderPreviewHtml(markdown: string): string {
    const container = document.createElement('div');
    const root = createRoot(container);
    flushSync(() => {
      root.render(
        <MarkdownPreview
          content={markdown}
          entities={linkEntities}
          onOpenEntity={() => undefined}
          staticLinks
        />,
      );
    });
    const body = container.innerHTML;
    root.unmount();
    return body;
  }

  function pdfBlocks(
    markdown: string,
  ): Array<{ heading?: string; text?: string; level?: number }> {
    const blocks: Array<{ heading?: string; text?: string; level?: number }> = [];
    let paragraph: string[] = [];
    const flush = () => {
      if (paragraph.length > 0) {
        blocks.push({
          text: paragraph
            .join(' ')
            .replace(/\*\*([^*]+)\*\*/g, '$1')
            .replace(/\*([^*]+)\*/g, '$1')
            .replace(/`([^`]+)`/g, '$1'),
        });
        paragraph = [];
      }
    };
    for (const line of markdown.split('\n')) {
      const heading = /^(#{1,6})\s+(.*)$/.exec(line);
      if (heading) {
        flush();
        blocks.push({
          heading: heading[2] ?? '',
          level: heading[1]?.length ?? 1,
        });
      } else if (line.trim() === '') {
        flush();
      } else {
        paragraph.push(line.trim());
      }
    }
    flush();
    return blocks;
  }

  async function exportPdf() {
    void runScheduledAi('before_export');
    try {
      const project = await collectProjectMarkdown();
      const bytes = buildTextPdf(
        project.title,
        pdfBlocks(project.markdown),
        bookExportOptions(project),
      );
      downloadReaderFile(
        bytes.slice().buffer,
        'application/pdf',
        `${exportSlug(project.title)}.pdf`,
      );
    } catch (error) {
      setMessage(messageOf(error));
    }
  }

  async function exportDocx() {
    void runScheduledAi('before_export');
    try {
      const project = await collectProjectMarkdown();
      const bytes = markdownToDocx(project.markdown, bookExportOptions(project));
      const url = URL.createObjectURL(
        new Blob([bytes.buffer as ArrayBuffer], {
          type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        }),
      );
      const link = document.createElement('a');
      link.href = url;
      link.download = `${exportSlug(project.title)}.docx`;
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
    } catch (error) {
      setMessage(messageOf(error));
    }
  }

  async function exportEpub() {
    void runScheduledAi('before_export');
    try {
      const project = await collectProjectMarkdown();
      const bytes = buildEpub(
        project.title,
        renderPreviewHtml(project.markdown),
        bookExportOptions(project),
      );
      const url = URL.createObjectURL(
        new Blob([bytes.buffer as ArrayBuffer], { type: 'application/epub+zip' }),
      );
      const link = document.createElement('a');
      link.href = url;
      link.download = `${exportSlug(project.title)}.epub`;
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
    } catch (error) {
      setMessage(messageOf(error));
    }
  }

  async function exportHtml() {
    void runScheduledAi('before_export');
    try {
      const project = await collectProjectMarkdown();
      const body = renderPreviewHtml(project.markdown);
      const title = project.title.replace(/[&<>"]/g, (character) => {
        return (
          {
            '&': '&amp;',
            '<': '&lt;',
            '>': '&gt;',
            '"': '&quot;',
          }[character] ?? character
        );
      });
      const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title>
<style>
body { max-width: 42rem; margin: 3rem auto; padding: 0 1.25rem; font-family: Georgia, serif; line-height: 1.7; color: #1f1f1f; }
blockquote { border-left: 3px solid #bbb; margin-left: 0; padding-left: 1rem; color: #555; }
pre { overflow-x: auto; padding: 0.75rem; background: #f4f4f4; }
</style>
</head>
<body>
<main>${body}</main>
</body>
</html>`;
      const url = URL.createObjectURL(
        new Blob([html], { type: 'text/html;charset=utf-8' }),
      );
      const link = document.createElement('a');
      link.href = url;
      link.download = `${exportSlug(project.title)}.html`;
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
    } catch (error) {
      setMessage(messageOf(error));
    }
  }

  function printManuscript() {
    setPreviewOpen(true);
    setSplitOpen(false);
    window.setTimeout(() => window.print(), 150);
  }

  async function addCanonBranch() {
    const name = canonName.trim();
    if (!name) {
      return;
    }
    try {
      const branch = await api.createCanonBranch(
        name,
        canonParentId || null,
      );
      setCanonBranches((current) => [...current, branch]);
      setCanonName('');
      setCanonParentId('');
    } catch (error) {
      setMessage(messageOf(error));
    }
  }

  async function makeCanonDefault(branchId: string) {
    try {
      await api.setDefaultCanonBranch(branchId);
      setCanonBranches((current) =>
        current.map((branch) => ({
          ...branch,
          isDefault: branch.id === branchId,
        })),
      );
    } catch (error) {
      setMessage(messageOf(error));
    }
  }

  async function saveBackupSchedule() {
    try {
      await api.setBackupPolicy(
        backupPolicy.intervalMinutes,
        backupPolicy.retentionDays,
      );
      const policy = await api.setScheduledBackupEncryption(
        backupPolicy.encryptScheduled,
      );
      setBackupPolicy(policy);
      setBackupEntries(await api.listFullBackups());
      setMessage('Backup schedule saved.');
    } catch (error) {
      setMessage(messageOf(error));
    }
  }

  async function showBackupKey() {
    try {
      setBackupKey(await api.backupKey());
    } catch (error) {
      setMessage(messageOf(error));
    }
  }

  async function runFullBackup() {
    try {
      const target = await api.runFullBackup();
      setBackupPolicy(await api.getBackupPolicy());
      setBackupEntries(await api.listFullBackups());
      setMessage(`Full backup saved to ${target}.`);
    } catch (error) {
      setMessage(messageOf(error));
    }
  }

  async function runEncryptedFullBackup() {
    const password = window.prompt('Password for the encrypted full backup');
    if (!password || password.trim() === '') {
      return;
    }
    try {
      const target = await api.runEncryptedFullBackup(password);
      setBackupPolicy(await api.getBackupPolicy());
      setBackupEntries(await api.listFullBackups());
      setMessage(`Encrypted full backup saved to ${target}.`);
    } catch (error) {
      setMessage(messageOf(error));
    }
  }

  async function previewEncryptedBackup(entry: BackupEntry) {
    const password = window.prompt('Backup password');
    if (!password) {
      return;
    }
    try {
      const preview = await api.previewEncryptedFullBackup(entry.path, password);
      setBackupPreview(preview);
      setMessage(
        `Backup "${preview.backupTitle}": ${preview.backupChapters} chapters, ${preview.backupScenes} scenes, ${preview.backupWords} words; current project: ${preview.currentChapters} chapters, ${preview.currentScenes} scenes, ${preview.currentWords} words.`,
      );
    } catch (error) {
      setMessage(messageOf(error));
    }
  }

  async function restoreEncryptedBackup(entry: BackupEntry) {
    const destination = window.prompt(
      'Restore this backup into a new project folder (the current project is not overwritten)',
      `${snapshotRef.current.projectPath}-restored`,
    );
    if (!destination) {
      return;
    }
    const password = window.prompt('Backup password');
    if (!password) {
      return;
    }
    if (!window.confirm(`Restore backup into "${destination}"?`)) {
      return;
    }
    try {
      const target = await api.restoreEncryptedFullBackup(
        entry.path,
        destination,
        password,
      );
      setMessage(`Backup restored to ${target}. Open it from the library.`);
    } catch (error) {
      setMessage(messageOf(error));
    }
  }

  async function previewBackup(entry: BackupEntry) {
    try {
      const preview = await api.previewFullBackup(entry.path);
      setBackupPreview(preview);
      setMessage(
        `Backup "${preview.backupTitle}": ${preview.backupChapters} chapters, ${preview.backupScenes} scenes, ${preview.backupWords} words; current project: ${preview.currentChapters} chapters, ${preview.currentScenes} scenes, ${preview.currentWords} words.`,
      );
    } catch (error) {
      setMessage(messageOf(error));
    }
  }

  async function restoreBackup(entry: BackupEntry) {
    const destination = window.prompt(
      'Restore this backup into a new project folder (the current project is not overwritten)',
      `${snapshotRef.current.projectPath}-restored`,
    );
    if (!destination) {
      return;
    }
    if (!window.confirm(`Restore backup into "${destination}"?`)) {
      return;
    }
    try {
      const target = await api.restoreFullBackup(entry.path, destination);
      setMessage(`Backup restored to ${target}. Open it from the library.`);
    } catch (error) {
      setMessage(messageOf(error));
    }
  }

  useEffect(() => {
    let cancelled = false;
    api
      .listAssetAttributions()
      .then((items) => {
        if (!cancelled) {
          setAssetAttributions(items);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [snapshot.projectPath]);

  async function saveAttribution() {
    const path = attributionPath.trim();
    if (!path) {
      setMessage('Asset path is required.');
      return;
    }
    const input: AssetAttributionInput = {
      assetPath: path,
      title: attributionTitle,
      author: attributionAuthor,
      sourceUrl: attributionSource,
      license: attributionLicense,
      notes: attributionNotes,
    };
    try {
      const saved = await api.upsertAssetAttribution(input);
      setAssetAttributions((current) => {
        const remaining = current.filter((item) => item.id !== saved.id);
        return [...remaining, saved].sort((left, right) =>
          left.assetPath.localeCompare(right.assetPath),
        );
      });
      setAttributionPath('');
      setAttributionTitle('');
      setAttributionAuthor('');
      setAttributionSource('');
      setAttributionLicense('');
      setAttributionNotes('');
      setMessage(`Attribution saved for ${saved.assetPath}.`);
    } catch (error) {
      setMessage(messageOf(error));
    }
  }

  async function deleteAttribution(attributionId: string) {
    try {
      await api.deleteAssetAttribution(attributionId);
      setAssetAttributions((current) =>
        current.filter((item) => item.id !== attributionId),
      );
      setMessage('Asset attribution deleted.');
    } catch (error) {
      setMessage(messageOf(error));
    }
  }

  async function saveArchiveRetention() {
    try {
      const policy = await api.setArchiveRetention(backupPolicy.archiveRetentionDays);
      setBackupPolicy(policy);
      setArchiveEntries(await api.listArchiveEntries());
      setMessage('Archive retention saved.');
    } catch (error) {
      setMessage(messageOf(error));
    }
  }

  async function refreshArchive() {
    try {
      setArchiveEntries(await api.listArchiveEntries());
    } catch (error) {
      setMessage(messageOf(error));
    }
  }

  async function restoreArchive(entry: ArchiveEntry) {
    try {
      await api.restoreArchiveEntry(entry.id);
      setArchiveEntries(await api.listArchiveEntries());
      setMessage(`Restored ${entry.title}. Reopen the affected view to see it.`);
    } catch (error) {
      setMessage(messageOf(error));
    }
  }

  async function deleteArchive(entry: ArchiveEntry) {
    if (!window.confirm(`Delete the archived ${entry.kind} "${entry.title}" permanently?`)) {
      return;
    }
    try {
      await api.deleteArchiveEntry(entry.id);
      setArchiveEntries(await api.listArchiveEntries());
      setMessage('Archived item deleted.');
    } catch (error) {
      setMessage(messageOf(error));
    }
  }

  async function backupProject() {
    try {
      const target = await api.backupProject();
      setMessage(`Backup saved to ${target}.`);
    } catch (error) {
      setMessage(messageOf(error));
    }
  }

  async function exportPortablePackage() {
    try {
      const target = await api.exportPortablePackage();
      setMessage(`Portable package saved to ${target}.`);
    } catch (error) {
      setMessage(messageOf(error));
    }
  }

  async function exportEncryptedPortablePackage() {
    const password = window.prompt('Password for the encrypted portable package');
    if (!password || password.trim() === '') {
      return;
    }
    try {
      const target = await api.exportEncryptedPortablePackage(password);
      setMessage(`Encrypted portable package saved to ${target}.`);
    } catch (error) {
      setMessage(messageOf(error));
    }
  }

  async function importEncryptedPortablePackage() {
    const archive = window.prompt('Encrypted package path');
    if (!archive) {
      return;
    }
    const destination = window.prompt('Destination folder for the imported project');
    if (!destination) {
      return;
    }
    const password = window.prompt('Package password');
    if (!password) {
      return;
    }
    try {
      const target = await api.importEncryptedPortablePackage(
        archive,
        destination,
        password,
      );
      setMessage(`Imported project to ${target}. Open it from the library.`);
    } catch (error) {
      setMessage(messageOf(error));
    }
  }

  async function importPortablePackage() {
    const archive = window.prompt('Portable package path');
    if (!archive) {
      return;
    }
    const destination = window.prompt('Destination folder for the imported project');
    if (!destination) {
      return;
    }
    try {
      const target = await api.importPortablePackage(archive, destination);
      setMessage(`Imported project to ${target}. Open it from the library.`);
    } catch (error) {
      setMessage(messageOf(error));
    }
  }

  async function checkIntegrityNow() {
    setIntegrityChecking(true);
    try {
      const report = await api.checkIntegrity();
      onSnapshotChange({ ...snapshotRef.current, integrity: report });
      setMessage(
        report.ok
          ? 'Integrity check passed.'
          : `Integrity check found ${report.issues.length} issue(s).`,
      );
    } catch (error) {
      setMessage(messageOf(error));
    } finally {
      setIntegrityChecking(false);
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
      setVersionPreview(null);
      setShowVersionDiff(false);
      setMessage(`Restored the version from ${formatDate(version.createdAt)}.`);
    } catch (error) {
      setMessage(messageOf(error));
    }
  }

  const liveWords = countWords(content);
  const sessionDelta = liveWords - sessionBase;
  const todayWords = writingHistory[dayKey(new Date())] ?? 0;
  const streak = writingStreak(writingHistory);
  const monthWords = writingThisMonth(writingHistory);
  const weekWords = writingThisWeek(writingHistory);
  const recentDays = recentWritingDays(writingHistory);
  const calendar = writingMonth(writingHistory, calendarOffset);
  const selectedCalendarDay = calendar.days.find((day) => day.key === selectedDay);
  const entityTextLinks = extractEntityLinks(content).map((link) => {
    const entity = linkEntities.find((item) => item.id === link.entityId);
    return {
      ...link,
      entity,
      stale: entity !== undefined && link.label !== entity.name,
    };
  });
  const hasStaleEntityLinks = entityTextLinks.some((link) => link.stale);
  const wikiDocuments: WikiDocumentOption[] = snapshot.books.flatMap((book) => [
    { id: book.id, title: book.title, docType: 'book' },
    ...book.chapters.flatMap((chapter) => [
      { id: chapter.id, title: chapter.title, docType: 'chapter' },
      ...chapter.scenes.map((scene) => ({
        id: scene.id,
        title: scene.title,
        docType: 'scene',
      })),
    ]),
  ]);
  const mapDocuments = snapshot.books.flatMap((book) => [
    { id: book.id, title: book.title, bookTitle: book.title },
    ...book.chapters.flatMap((chapter) => [
      { id: chapter.id, title: chapter.title, bookTitle: book.title },
      ...chapter.scenes.map((scene) => ({
        id: scene.id,
        title: `${chapter.title} · ${scene.title}`,
        bookTitle: book.title,
      })),
    ]),
  ]);
  const searchTotal =
    (searchResults?.total ?? 0) + (wikiSearchResults?.total ?? 0);
  const searchHasResults = searchResults !== null || wikiSearchResults !== null;
  const visibleManuscriptHits =
    searchResults?.hits.filter(
      (hit) => searchTypeFilter === 'all' || hit.docType === searchTypeFilter,
    ) ?? [];
  const saveLabel =
    saveState === 'saving'
      ? 'Saving'
      : saveState === 'dirty'
        ? 'Unsaved changes'
        : saveState === 'error'
          ? 'Save failed'
          : 'Saved';

  const readerChapters =
    readerData?.books.flatMap((book) => book.chapters) ?? [];
  const readerChapter =
    readerChapters.find((chapter) => chapter.id === readerChapterId) ?? null;
  const readerEntity =
    readerData?.entities.find((entity) => entity.id === readerEntityId) ?? null;
  const readerPreviewEntities: EntitySummary[] =
    readerData?.entities.map((entity) => ({
      id: entity.id,
      typeId: entity.typeId,
      typeName: entity.typeName,
      name: entity.name,
      summary: entity.summary,
      aliases: entity.aliases,
      visibility: 'public',
      canonBranchId: null,
      reveal: {},
      createdAt: '',
      updatedAt: '',
    })) ?? [];

  async function refreshReader(profileId = readerProfileId) {
    if (profileId === '') {
      return;
    }
    setReaderBusy(true);
    try {
      const data = await api.readerView(profileId);
      setReaderData(data);
      const chapters = data.books.flatMap((book) => book.chapters);
      setReaderChapterId((current) =>
        chapters.some((chapter) => chapter.id === current)
          ? current
          : (chapters[0]?.id ?? ''),
      );
      setReaderEntityId('');
    } catch (error) {
      setMessage(messageOf(error));
    } finally {
      setReaderBusy(false);
    }
  }

  async function addReaderProfile() {
    const name = readerName.trim();
    if (name === '') {
      return;
    }
    const current = readerProfiles.find((profile) => profile.id === readerProfileId);
    const branch =
      current?.canonBranchId ??
      canonBranches.find((item) => item.isDefault)?.id ??
      canonBranches[0]?.id;
    if (!branch) {
      setMessage('Create a canon branch before adding a reader.');
      return;
    }
    setReaderBusy(true);
    try {
      const profile = await api.createReaderProfile(name, branch);
      setReaderProfiles((profiles) => [...profiles, profile]);
      setReaderName('');
      setReaderProfileId(profile.id);
      setReaderData(null);
      setMessage(`Added reader ${profile.name}.`);
    } catch (error) {
      setMessage(messageOf(error));
    } finally {
      setReaderBusy(false);
    }
  }

  async function changeReaderBranch(branchId: string) {
    if (readerProfileId === '') {
      return;
    }
    setReaderBusy(true);
    try {
      const profile = await api.setReaderProfileBranch(readerProfileId, branchId);
      setReaderProfiles((profiles) =>
        profiles.map((item) => (item.id === profile.id ? profile : item)),
      );
      await refreshReader(profile.id);
    } catch (error) {
      setMessage(messageOf(error));
    } finally {
      setReaderBusy(false);
    }
  }

  async function advanceReader() {
    if (readerProfileId === '') {
      return;
    }
    setReaderBusy(true);
    try {
      const revealed = await api.advanceReader(readerProfileId);
      if (revealed === null) {
        setMessage('All chapters are already revealed.');
      }
      await refreshReader(readerProfileId);
    } catch (error) {
      setMessage(messageOf(error));
      setReaderBusy(false);
    }
  }

  async function resetReader() {
    if (readerProfileId === '' || !window.confirm('Reset all reading progress for this profile?')) {
      return;
    }
    setReaderBusy(true);
    try {
      await api.resetReaderProgress(readerProfileId);
      await refreshReader(readerProfileId);
      setMessage('Reading progress reset.');
    } catch (error) {
      setMessage(messageOf(error));
      setReaderBusy(false);
    }
  }

  async function exportReaderMarkdown() {
    if (readerProfileId === '') {
      return;
    }
    try {
      const markdown = await api.readerExportMarkdown(readerProfileId);
      const url = URL.createObjectURL(
        new Blob([markdown], { type: 'text/markdown;charset=utf-8' }),
      );
      const link = document.createElement('a');
      link.href = url;
      link.download = 'reader-view.md';
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
    } catch (error) {
      setMessage(messageOf(error));
    }
  }

  async function exportReaderHtml() {
    if (!readerData) {
      return;
    }
    downloadReaderFile(
      buildReaderHtml(readerData),
      'text/html;charset=utf-8',
      'reader-view.html',
    );
  }

  async function exportReaderEpub() {
    if (!readerData) {
      return;
    }
    const html = buildReaderHtml(readerData);
    const body = /<body[^>]*>([\s\S]*)<\/body>/.exec(html)?.[1] ?? '';
    const bytes = buildEpub(`${readerData.profile.name} reader view`, body);
    downloadReaderFile(bytes.slice().buffer, 'application/epub+zip', 'reader-view.epub');
  }

  async function exportReaderPdf() {
    if (!readerData) {
      return;
    }
    const bytes = buildReaderPdf(readerData);
    downloadReaderFile(bytes.slice().buffer, 'application/pdf', 'reader-view.pdf');
  }

  async function runReaderSearch() {
    if (readerProfileId === '' || readerSearchQuery.trim() === '') {
      setReaderSearchResults(null);
      return;
    }
    setReaderBusy(true);
    try {
      setReaderSearchResults(
        await api.readerSearch(readerProfileId, readerSearchQuery.trim(), 20),
      );
    } catch (error) {
      setMessage(messageOf(error));
    } finally {
      setReaderBusy(false);
    }
  }

  async function loadReaderAudit() {
    if (readerProfileId === '') {
      return;
    }
    try {
      setReaderAudit(await api.spoilerAudit(readerProfileId, 30));
    } catch (error) {
      setMessage(messageOf(error));
    }
  }

  async function setReaderOverride(revealed: boolean) {
    if (readerProfileId === '' || !readerEntity) {
      return;
    }
    setReaderBusy(true);
    try {
      await api.setManualReveal(readerProfileId, 'entity', readerEntity.id, revealed);
      await refreshReader(readerProfileId);
      await loadReaderAudit();
    } catch (error) {
      setMessage(messageOf(error));
      setReaderBusy(false);
    }
  }

  async function clearReaderOverride() {
    if (readerProfileId === '' || !readerEntity) {
      return;
    }
    setReaderBusy(true);
    try {
      await api.clearManualReveal(readerProfileId, 'entity', readerEntity.id);
      await refreshReader(readerProfileId);
      await loadReaderAudit();
    } catch (error) {
      setMessage(messageOf(error));
      setReaderBusy(false);
    }
  }

  async function bookmarkChapter() {
    if (readerProfileId === '' || !readerChapter) {
      return;
    }
    try {
      const bookmark = await api.addReaderBookmark(
        readerProfileId,
        readerChapter.id,
        readerChapter.title,
      );
      setReaderBookmarks((current) => [bookmark, ...current]);
      setMessage('Chapter bookmarked.');
    } catch (error) {
      setMessage(messageOf(error));
    }
  }

  async function deleteBookmark(bookmarkId: string) {
    try {
      await api.deleteReaderBookmark(bookmarkId);
      setReaderBookmarks((current) =>
        current.filter((bookmark) => bookmark.id !== bookmarkId),
      );
    } catch (error) {
      setMessage(messageOf(error));
    }
  }

  async function addAnnotation() {
    if (readerProfileId === '' || !readerChapter || readerNote.trim() === '') {
      return;
    }
    try {
      const annotation = await api.addReaderAnnotation(
        readerProfileId,
        readerChapter.id,
        '',
        readerNote.trim(),
      );
      setReaderAnnotations((current) => [annotation, ...current]);
      setReaderNote('');
      setMessage('Annotation saved.');
    } catch (error) {
      setMessage(messageOf(error));
    }
  }

  async function deleteAnnotation(annotationId: string) {
    try {
      await api.deleteReaderAnnotation(annotationId);
      setReaderAnnotations((current) =>
        current.filter((annotation) => annotation.id !== annotationId),
      );
    } catch (error) {
      setMessage(messageOf(error));
    }
  }

  function readerFieldValue(value: unknown): string {
    if (value === null || value === undefined) {
      return '';
    }
    return typeof value === 'string' ? value : JSON.stringify(value);
  }

  const editorSurface = doc ? (
    richText ? (
      <RichTextEditor
        content={content}
        entities={linkEntities}
        linkEntityId={linkEntityId}
        onOpenEntity={openWikiSearchHit}
        onChange={changeContent}
        onSave={(value) => {
          changeContent(value);
          void saveNow(value);
        }}
        typewriter={typewriter}
        focusHighlight={focusMode}
        saveShortcut={shortcuts.save}
        boldShortcut={shortcuts.bold}
        italicShortcut={shortcuts.italic}
        linkShortcut={shortcuts.link}
      />
    ) : (
      <div className="source-editor">
        {focusMode && sourceHighlight ? (
          <div className="source-highlight" aria-hidden="true">
            <div
              className="source-highlight-inner"
              style={{ transform: `translateY(-${sourceScroll}px)` }}
            >
              <span>{content.slice(0, sourceHighlight.start)}</span>
              <mark>
                {content.slice(sourceHighlight.start, sourceHighlight.end)}
              </mark>
              <span>{content.slice(sourceHighlight.end)}</span>
            </div>
          </div>
        ) : null}
        <textarea
          ref={editorRef}
          className="writing-surface"
          aria-label="Manuscript text"
          value={content}
          onChange={(event) => changeContent(event.target.value)}
          onSelect={() => {
            refreshFormatState();
            updateSourceHighlight();
          }}
          onKeyUp={() => {
            refreshFormatState();
            updateSourceHighlight();
            if (typewriter) {
              centerTextareaCaret();
            }
          }}
          onClick={() => {
            refreshFormatState();
            updateSourceHighlight();
            if (typewriter) {
              centerTextareaCaret();
            }
          }}
          onScroll={(event) => setSourceScroll(event.currentTarget.scrollTop)}
          placeholder="Start writing."
          spellCheck
        />
      </div>
    )
  ) : (
    <div className="editor-empty">
      <p>Create a chapter in the binder to begin.</p>
    </div>
  );

  return (
    <div className={`app-shell workspace-shell ${settings.lowResourceMode ? 'low-resource' : ''}`}>
      <header className="appbar">
        <button type="button" className="button button-quiet" onClick={onBack}>
          <ArrowLeftIcon />
          Library
        </button>
        <div className="appbar-project">
          <strong>{snapshot.manifest.title}</strong>
          <span>
            {view === 'read'
              ? `${readerChapters
                  .reduce(
                    (total, chapter) =>
                      total +
                      countWords(chapter.content) +
                      chapter.scenes.reduce(
                        (sceneTotal, scene) => sceneTotal + countWords(scene.content),
                        0,
                      ),
                    0,
                  )
                  .toLocaleString()} words visible`
              : `${snapshot.totalWords.toLocaleString()} words`}
          </span>
        </div>
        <div className="mode-switch workspace-tabs" role="group" aria-label="Workspace view">
          <button
            type="button"
            className={`mode-button ${view === 'write' ? 'is-active' : ''}`}
            aria-pressed={view === 'write'}
            onClick={() => setView('write')}
          >
            Write
          </button>
          <button
            type="button"
            className={`mode-button ${view === 'wiki' ? 'is-active' : ''}`}
            aria-pressed={view === 'wiki'}
            onClick={() => setView('wiki')}
          >
            Wiki
          </button>
          <button
            type="button"
            className={`mode-button ${view === 'graph' ? 'is-active' : ''}`}
            aria-pressed={view === 'graph'}
            onClick={() => setView('graph')}
          >
            Graph
          </button>
          <button
            type="button"
            className={`mode-button ${view === 'map' ? 'is-active' : ''}`}
            aria-pressed={view === 'map'}
            onClick={() => setView('map')}
          >
            Map
          </button>
          <button
            type="button"
            className={`mode-button ${view === 'read' ? 'is-active' : ''}`}
            aria-pressed={view === 'read'}
            onClick={() => setView('read')}
          >
            Read
          </button>
        </div>
        {view === 'write' ? (
          <div className="mode-switch panel-tabs" role="group" aria-label="Panel visibility">
            <button
              type="button"
              className={`mode-button ${binderOpen ? 'is-active' : ''}`}
              aria-pressed={binderOpen}
              onClick={() => setBinderOpen((value) => !value)}
            >
              Binder
            </button>
            <button
              type="button"
              className={`mode-button ${inspectorOpen ? 'is-active' : ''}`}
              aria-pressed={inspectorOpen}
              onClick={() => setInspectorOpen((value) => !value)}
            >
              Inspector
            </button>
            {!binderOpen || !inspectorOpen ? (
              <button
                type="button"
                className="mode-button"
                onClick={() => {
                  setBinderOpen(true);
                  setInspectorOpen(true);
                }}
              >
                Reset
              </button>
            ) : null}
          </div>
        ) : null}
        <div className="appbar-actions">
          {view === 'write' ? (
            <button
              type="button"
              className="button button-quiet mobile-binder-toggle"
              aria-expanded={binderOpen}
              onClick={() => setBinderOpen((value) => !value)}
            >
              Binder
            </button>
          ) : null}
          <label className="button button-quiet">
            Import
            <input
              ref={importRef}
              type="file"
              accept=".md,.markdown,.html,.htm,.docx,.epub,.txt,.rtf,.odt,.pdf,text/markdown,text/html,text/plain,application/rtf,application/pdf,application/vnd.oasis.opendocument.text,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/epub+zip"
              aria-label="Import manuscript files"
              multiple
              hidden
              onChange={(event) => {
                const files = Array.from(event.target.files ?? []);
                if (files.length > 0) {
                  void importMarkdownFiles(files);
                }
                event.target.value = '';
              }}
            />
          </label>
          <button
            type="button"
            className="button button-quiet"
            onClick={() => void exportManuscript()}
          >
            Export
          </button>
          <button
            type="button"
            className="button button-quiet"
            onClick={() => void saveNow()}
            disabled={saveState === 'saved' || saveState === 'saving'}
          >
            Save
          </button>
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

      {importProposal ? (
        <div
          className="modal-backdrop"
          role="presentation"
          onClick={() => setImportProposal(null)}
        >
          <div
            className="shortcut-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="import-structure-title"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="panel-head">
              <h2 id="import-structure-title">Import structure proposal</h2>
              <button
                type="button"
                className="button button-small button-quiet"
                aria-label="Close import proposal"
                onClick={() => setImportProposal(null)}
              >
                ×
              </button>
            </div>
            <p className="hint">
              Review the proposed chapters and scenes. Nothing is added until you approve.
            </p>
            <ol className="import-proposal-list">
              {importProposal.chapters.map((chapter, index) => (
                <li key={`${chapter.title}-${index}`}>
                  <strong>{chapter.title}</strong>
                  {chapter.scenes.length > 0 ? (
                    <ul>
                      {chapter.scenes.map((scene, sceneIndex) => (
                        <li key={`${scene.title}-${sceneIndex}`}>{scene.title}</li>
                      ))}
                    </ul>
                  ) : null}
                </li>
              ))}
            </ol>
            {importProposal.notes.length > 0 ? (
              <p className="hint">
                {importProposal.notes.length} extracted note section(s) will be saved
                in an Import Notes chapter.
              </p>
            ) : null}
            {importProposal.metadata.length > 0 ? (
              <p className="hint">
                Metadata: {importProposal.metadata.map((item) => `${item.key}=${item.value}`).join(', ')}
              </p>
            ) : null}
            <div className="button-row">
              {settings.aiConsent === 'enabled' ? (
                <button
                  type="button"
                  className="button button-small button-quiet"
                  disabled={importAiBusy}
                  onClick={() => void refineImportProposal()}
                >
                  {importAiBusy ? 'Refining...' : 'Refine with local AI'}
                </button>
              ) : null}
              <button
                type="button"
                className="button button-small"
                onClick={() => void approveImportProposal()}
              >
                Approve import
              </button>
              <button
                type="button"
                className="button button-small button-quiet"
                onClick={() => setImportProposal(null)}
              >
                Cancel import
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {shortcutsOpen ? (
        <div
          className="modal-backdrop"
          role="presentation"
          onClick={() => setShortcutsOpen(false)}
        >
          <div
            className="shortcut-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="shortcuts-title"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="panel-head">
              <h2 id="shortcuts-title">Keyboard shortcuts</h2>
              <button
                type="button"
                className="button button-small button-quiet"
                aria-label="Close keyboard shortcuts"
                onClick={() => {
                  setShortcutsOpen(false);
                  setRecordingShortcut(null);
                }}
              >
                ×
              </button>
            </div>
            <dl className="shortcut-list">
              {(['save', 'preview', 'focus', 'bold', 'italic', 'link'] as const).map(
                (action) => (
                  <div key={action}>
                    <dt>
                      {action === 'save'
                        ? 'Save'
                        : action === 'preview'
                          ? 'Preview'
                          : action === 'focus'
                            ? 'Focus mode'
                            : action === 'bold'
                              ? 'Bold'
                              : action === 'italic'
                                ? 'Italic'
                                : 'Entity link'}
                    </dt>
                    <dd>
                      <code>{shortcuts[action]}</code>
                      <button
                        type="button"
                        className="button button-small button-quiet"
                        aria-label={`Change ${action} shortcut`}
                        onClick={() => setRecordingShortcut(action)}
                      >
                        {recordingShortcut === action ? 'Press keys' : 'Change'}
                      </button>
                    </dd>
                  </div>
                ),
              )}
              <div><dt>Close preview</dt><dd>Escape</dd></div>
              <div><dt>Search results</dt><dd>ArrowDown</dd></div>
            </dl>
          </div>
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

      {externalConflict ? (
        <div className="alert alert-inline" role="alert">
          <span>
            This document changed on disk. Reloading discards the local edits in
            the editor.
          </span>
          <button
            type="button"
            className="button button-small"
            onClick={() => void reloadExternalChanges()}
          >
            Reload and discard local edits
          </button>
          <button
            type="button"
            className="button button-small button-quiet"
            onClick={() => setExternalConflict(false)}
          >
            Keep local edits
          </button>
        </div>
      ) : null}

      {view === 'read' ? (
        <section className="reader-shell" aria-label="Reader mode">
          <div className="reader-toolbar">
            <label className="field">
              <span>Reader profile</span>
              <select
                value={readerProfileId}
                onChange={(event) => setReaderProfileId(event.target.value)}
              >
                {readerProfiles.map((profile) => (
                  <option key={profile.id} value={profile.id}>
                    {profile.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              <span>Canon branch</span>
              <select
                value={
                  readerProfiles.find((profile) => profile.id === readerProfileId)
                    ?.canonBranchId ?? ''
                }
                onChange={(event) => void changeReaderBranch(event.target.value)}
                disabled={readerBusy}
              >
                {canonBranches.map((branch) => (
                  <option key={branch.id} value={branch.id}>
                    {branch.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              <span>New reader name</span>
              <input
                type="text"
                value={readerName}
                onChange={(event) => setReaderName(event.target.value)}
              />
            </label>
            <button
              type="button"
              className="button button-small button-quiet"
              onClick={() => void addReaderProfile()}
              disabled={readerBusy || readerName.trim() === ''}
            >
              Add reader
            </button>
            <button
              type="button"
              className="button button-small"
              onClick={() => void advanceReader()}
              disabled={readerBusy || readerProfileId === ''}
            >
              {readerChapters.length === 0 ? 'Reveal first chapter' : 'Reveal next chapter'}
            </button>
            <button
              type="button"
              className="button button-small button-quiet"
              onClick={() => void resetReader()}
              disabled={readerBusy || readerProfileId === ''}
            >
              Reset progress
            </button>
            <label className="field">
              <span>Search reading</span>
              <input
                type="search"
                list="reader-entity-suggestions"
                value={readerSearchQuery}
                onChange={(event) => setReaderSearchQuery(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') {
                    event.preventDefault();
                    void runReaderSearch();
                  }
                }}
              />
            </label>
            <button
              type="button"
              className="button button-small button-quiet"
              onClick={() => void runReaderSearch()}
              disabled={readerBusy || readerSearchQuery.trim() === ''}
            >
              Search
            </button>
            <button
              type="button"
              className="button button-small button-quiet"
              onClick={() => void exportReaderMarkdown()}
              disabled={readerProfileId === ''}
            >
              Export reader Markdown
            </button>
            <button
              type="button"
              className="button button-small button-quiet"
              onClick={() => void exportReaderHtml()}
              disabled={!readerData}
            >
              Export reader HTML
            </button>
            <button
              type="button"
              className="button button-small button-quiet"
              onClick={() => void exportReaderEpub()}
              disabled={!readerData}
            >
              Export reader EPUB
            </button>
            <button
              type="button"
              className="button button-small button-quiet"
              onClick={() => void exportReaderPdf()}
              disabled={!readerData}
            >
              Export reader PDF
            </button>
            <button
              type="button"
              className="button button-small button-quiet"
              onClick={() => void bookmarkChapter()}
              disabled={readerBusy || !readerChapter}
            >
              Bookmark chapter
            </button>
            <label className="field">
              <span>Reader layout</span>
              <select
                value={readerLayout}
                onChange={(event) =>
                  setReaderLayout(
                    event.target.value === 'continuous' ? 'continuous' : 'single',
                  )
                }
              >
                <option value="single">Single chapter</option>
                <option value="continuous">Continuous scroll</option>
              </select>
            </label>
            <datalist id="reader-entity-suggestions">
              {readerData?.entities.map((entity) => (
                <option key={entity.id} value={entity.name} />
              ))}
            </datalist>
            <label className="field">
              <span>Distraction-free</span>
              <input
                type="checkbox"
                checked={readerFocus}
                onChange={(event) => setReaderFocus(event.target.checked)}
              />
            </label>
            <label className="field">
              <span>Author controls</span>
              <input
                type="checkbox"
                checked={readerAuthorTools}
                onChange={(event) => setReaderAuthorTools(event.target.checked)}
              />
            </label>
          </div>
          {readerBusy ? (
            <p className="hint" role="status">
              Updating reading view…
            </p>
          ) : null}
          <div className={`reader-grid ${readerFocus ? 'is-focus' : ''}`}>
            <nav className="reader-nav" aria-label="Reader chapters">
              {readerSearchResults ? (
                <section aria-label="Reader search results">
                  <h3>Search results</h3>
                  {readerSearchResults.total === 0 ? (
                    <p className="hint">No reader-visible matches.</p>
                  ) : (
                    <ul>
                      {readerSearchResults.hits.map((hit) => (
                        <li key={hit.docId}>
                          <button
                            type="button"
                            className="reader-chapter"
                            onClick={() => {
                              setReaderChapterId(hit.docId);
                              setReaderEntityId('');
                              setReaderSearchResults(null);
                            }}
                          >
                            {hit.title}
                          </button>
                        </li>
                      ))}
                      {readerSearchResults.entities.map((entity) => (
                        <li key={entity.id}>
                          <button
                            type="button"
                            className="reader-chapter"
                            onClick={() => {
                              setReaderEntityId(entity.id);
                              setReaderSearchResults(null);
                            }}
                          >
                            {entity.name}
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                  <button
                    type="button"
                    className="button button-small button-quiet"
                    onClick={() => setReaderSearchResults(null)}
                  >
                    Clear search
                  </button>
                </section>
              ) : null}
              <h3>Read so far</h3>
              {readerChapters.length === 0 ? (
                <p className="hint">
                  No chapters revealed for this profile. Reveal the first chapter
                  to begin.
                </p>
              ) : (
                <ul>
                  {readerData?.books.map((book) => (
                    <li key={book.id}>
                      <strong>{book.title}</strong>
                      <ul>
                        {book.chapters.map((chapter) => (
                          <li key={chapter.id}>
                            <button
                              type="button"
                              className={`reader-chapter ${
                                chapter.id === readerChapterId ? 'is-active' : ''
                              }`}
                              onClick={() => {
                                setReaderChapterId(chapter.id);
                                setReaderEntityId('');
                              }}
                            >
                              {chapter.title}
                            </button>
                          </li>
                        ))}
                      </ul>
                    </li>
                  ))}
                </ul>
              )}
              {readerBookmarks.length > 0 ? (
                <section aria-label="Reader bookmarks">
                  <h3>Bookmarks</h3>
                  <ul>
                    {readerBookmarks.map((bookmark) => (
                      <li key={bookmark.id}>
                        <button
                          type="button"
                          className="reader-chapter"
                          onClick={() => {
                            setReaderChapterId(bookmark.documentId);
                            setReaderEntityId('');
                          }}
                        >
                          {bookmark.label || 'Bookmark'}
                        </button>
                        <button
                          type="button"
                          className="button button-small button-quiet"
                          aria-label={`Delete bookmark ${bookmark.label}`}
                          onClick={() => void deleteBookmark(bookmark.id)}
                        >
                          ×
                        </button>
                      </li>
                    ))}
                  </ul>
                </section>
              ) : null}
            </nav>
            <main
              className="reader-pane"
              aria-label="Reader content"
              style={
                {
                  '--editor-font':
                    typography.font === 'serif'
                      ? 'Georgia, "Times New Roman", serif'
                      : typography.font === 'mono'
                        ? 'ui-monospace, SFMono-Regular, Menlo, monospace'
                        : 'var(--font-sans)',
                  '--editor-size': `${typography.size}px`,
                  '--editor-line-height': String(typography.lineHeight),
                  '--editor-bg':
                    typography.background === 'paper'
                      ? '#f7f1e3'
                      : typography.background === 'dim'
                        ? '#1d2026'
                        : 'var(--surface)',
                  '--editor-fg':
                    typography.background === 'paper' ? '#2b2418' : 'var(--fg)',
                } as React.CSSProperties
              }
            >
              {readerEntity ? (
                <article className="reader-entity">
                  <button
                    type="button"
                    className="button button-small button-quiet"
                    onClick={() => setReaderEntityId('')}
                  >
                    Back to chapter
                  </button>
                  {readerAuthorTools ? (
                    <div className="row-actions" aria-label="Reader overrides">
                      <button
                        type="button"
                        className="button button-small button-quiet"
                        onClick={() => void setReaderOverride(true)}
                      >
                        Reveal to reader
                      </button>
                      <button
                        type="button"
                        className="button button-small button-quiet"
                        onClick={() => void setReaderOverride(false)}
                      >
                        Conceal from reader
                      </button>
                      <button
                        type="button"
                        className="button button-small button-quiet"
                        onClick={() => void clearReaderOverride()}
                      >
                        Clear override
                      </button>
                    </div>
                  ) : null}
                  <p className="wiki-kicker">{readerEntity.typeName}</p>
                  <h2>{readerEntity.name}</h2>
                  {readerEntity.summary ? <p>{readerEntity.summary}</p> : null}
                  {readerEntity.fields.length > 0 ? (
                    <dl className="detail-list">
                      {readerEntity.fields.map((field) => (
                        <div key={field.fieldKey}>
                          <dt>{field.label}</dt>
                          <dd>{readerFieldValue(field.value)}</dd>
                        </div>
                      ))}
                    </dl>
                  ) : null}
                  {readerEntity.references.length > 0 ? (
                    <section aria-label="Reader references">
                      <h3>References</h3>
                      <ul>
                        {readerEntity.references.map((reference) => (
                          <li key={reference.id}>
                            {reference.label || reference.target}
                          </li>
                        ))}
                      </ul>
                    </section>
                  ) : null}
                  {readerEntity.relationships.length > 0 ? (
                    <section aria-label="Reader relationships">
                      <h3>Relationships</h3>
                      <ul>
                        {readerEntity.relationships.map((relationship) => (
                          <li key={relationship.id}>
                            {relationship.fromName} → {relationship.toName}:{' '}
                            {relationship.label || relationship.kind}
                          </li>
                        ))}
                      </ul>
                    </section>
                  ) : null}
                </article>
              ) : readerLayout === 'continuous' && readerChapters.length > 0 ? (
                readerChapters.map((chapter) => (
                  <article className="reader-chapter-content" key={chapter.id}>
                    <h2>{chapter.title}</h2>
                    <MarkdownPreview
                      content={chapter.content}
                      entities={readerPreviewEntities}
                      onOpenEntity={(entityId) => setReaderEntityId(entityId)}
                    />
                    {chapter.scenes.map((scene) => (
                      <section key={scene.id}>
                        <h3>{scene.title}</h3>
                        <MarkdownPreview
                          content={scene.content}
                          entities={readerPreviewEntities}
                          onOpenEntity={(entityId) => setReaderEntityId(entityId)}
                        />
                      </section>
                    ))}
                  </article>
                ))
              ) : readerChapter ? (
                <article className="reader-chapter-content">
                  <h2>{readerChapter.title}</h2>
                  <MarkdownPreview
                    content={readerChapter.content}
                    entities={readerPreviewEntities}
                    onOpenEntity={(entityId) => setReaderEntityId(entityId)}
                  />
                  {readerChapter.scenes.map((scene) => (
                    <section key={scene.id}>
                      <h3>{scene.title}</h3>
                      <MarkdownPreview
                        content={scene.content}
                        entities={readerPreviewEntities}
                        onOpenEntity={(entityId) => setReaderEntityId(entityId)}
                      />
                    </section>
                  ))}
                </article>
              ) : (
                <p className="reader-empty">
                  Reveal the first chapter to start reading.
                </p>
              )}
              {readerChapter ? (
                <section className="reader-annotations" aria-label="Reader annotations">
                  <h3>Annotations</h3>
                  <label className="field">
                    <span>Note for {readerChapter.title}</span>
                    <textarea
                      rows={2}
                      value={readerNote}
                      onChange={(event) => setReaderNote(event.target.value)}
                    />
                  </label>
                  <button
                    type="button"
                    className="button button-small"
                    onClick={() => void addAnnotation()}
                    disabled={readerNote.trim() === ''}
                  >
                    Add annotation
                  </button>
                  {readerAnnotations.filter(
                    (annotation) => annotation.documentId === readerChapter.id,
                  ).length > 0 ? (
                    <ul>
                      {readerAnnotations
                        .filter(
                          (annotation) => annotation.documentId === readerChapter.id,
                        )
                        .map((annotation) => (
                          <li key={annotation.id}>
                            <span>{annotation.note}</span>
                            <button
                              type="button"
                              className="button button-small button-quiet"
                              aria-label="Delete annotation"
                              onClick={() => void deleteAnnotation(annotation.id)}
                            >
                              ×
                            </button>
                          </li>
                        ))}
                    </ul>
                  ) : null}
                </section>
              ) : null}
            </main>
            <aside className="reader-wiki" aria-label="Reader wiki">
              <h3>Wiki</h3>
              {readerData && readerData.entities.length > 0 ? (
                <ul>
                  {readerData.entities.map((entity) => (
                    <li key={entity.id}>
                      <button
                        type="button"
                        className="reader-entity-button"
                        onClick={() => setReaderEntityId(entity.id)}
                      >
                        <strong>{entity.name}</strong>
                        <span>{entity.typeName}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="hint">No reader-visible entries.</p>
              )}
              {readerAuthorTools ? (
                <section aria-label="Spoiler audit">
                  <h3>Audit</h3>
                  {readerAudit.length === 0 ? (
                    <p className="hint">No manual spoiler overrides.</p>
                  ) : (
                    <ul>
                      {readerAudit.map((entry) => (
                        <li key={entry.id}>
                          {entry.action} {entry.subjectType} {entry.subjectId}
                        </li>
                      ))}
                    </ul>
                  )}
                  <h3>Visibility report</h3>
                  <ul>
                    {readerDecisions.map((decision) => (
                      <li key={`${decision.subjectType}:${decision.subjectId}`}>
                        {decision.visible ? 'visible' : 'hidden'} ·{' '}
                        {decision.subjectType} · {decision.label}
                        {decision.manual ? ' · manual' : ''}
                      </li>
                    ))}
                  </ul>
                </section>
              ) : null}
            </aside>
          </div>
        </section>
      ) : view === 'graph' ? (
        <GraphView profiles={readerProfiles} onOpenEntity={openWikiSearchHit} />
      ) : view === 'map' ? (
        <MapView profiles={readerProfiles} documents={mapDocuments} />
      ) : view === 'wiki' ? (
        <WikiView
          focusRequest={wikiFocus}
          documents={wikiDocuments}
          onOpenDocument={openWikiDocument}
        />
      ) : (
      <div
        className={`panels ${focusMode ? 'is-focus' : ''} ${
          mirrorPanels ? 'is-mirrored' : ''
        } ${binderOpen ? '' : 'hide-binder'} ${
          inspectorOpen ? '' : 'hide-inspector'
        }`}
        style={
          {
            '--binder-width': `${panelWidths.binder}px`,
            '--inspector-width': `${panelWidths.inspector}px`,
          } as React.CSSProperties
        }
      >
        {binderOpen && !focusMode ? (
          <div
            className="panel-splitter binder-splitter"
            role="separator"
            aria-label="Resize manuscript panel"
            aria-orientation="vertical"
            aria-valuemin={200}
            aria-valuemax={520}
            aria-valuenow={panelWidths.binder}
            tabIndex={0}
            onPointerDown={(event) => startPanelResize('binder', event)}
            onDoubleClick={() =>
              setPanelWidths((current) => ({ ...current, binder: 280 }))
            }
            onKeyDown={(event) => {
              if (event.key === 'ArrowLeft') {
                event.preventDefault();
                resizePanel('binder', -16);
              } else if (event.key === 'ArrowRight') {
                event.preventDefault();
                resizePanel('binder', 16);
              }
            }}
          />
        ) : null}
        {inspectorOpen && !focusMode ? (
          <div
            className="panel-splitter inspector-splitter"
            role="separator"
            aria-label="Resize inspector panel"
            aria-orientation="vertical"
            aria-valuemin={200}
            aria-valuemax={520}
            aria-valuenow={panelWidths.inspector}
            tabIndex={0}
            onPointerDown={(event) => startPanelResize('inspector', event)}
            onDoubleClick={() =>
              setPanelWidths((current) => ({ ...current, inspector: 300 }))
            }
            onKeyDown={(event) => {
              if (event.key === 'ArrowLeft') {
                event.preventDefault();
                resizePanel('inspector', 16);
              } else if (event.key === 'ArrowRight') {
                event.preventDefault();
                resizePanel('inspector', -16);
              }
            }}
          />
        ) : null}
        <nav className="binder" aria-label="Manuscript">
          <div className="panel-head">
            <h2>Manuscript</h2>
            <div className="panel-actions">
              <button
                type="button"
                className="icon-button"
                aria-label="Search project"
                title="Search project"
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
              <button
                type="button"
                className="icon-button binder-close"
                aria-label="Close manuscript"
                title="Close manuscript"
                onClick={() => setBinderOpen(false)}
              >
                ×
              </button>
            </div>
          </div>

          {searchOpen ? (
            <div className="search-panel">
              <label className="field">
                <span>Search project text</span>
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(event) => setSearchQuery(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === 'Escape') {
                      closeSearch();
                    } else if (event.key === 'ArrowDown') {
                      const first = document.querySelector<HTMLElement>(
                        '.search-hit',
                      );
                      if (first) {
                        event.preventDefault();
                        first.focus();
                      }
                    }
                  }}
                  placeholder="Search text, quoted phrases, or type:scene"
                  autoFocus
                />
              </label>
              <div
                className="mode-switch search-type-filter"
                role="group"
                aria-label="Search type"
              >
                {(
                  [
                    ['all', 'All'],
                    ['book', 'Books'],
                    ['chapter', 'Chapters'],
                    ['scene', 'Scenes'],
                  ] as const
                ).map(([value, label]) => (
                  <button
                    key={value}
                    type="button"
                    className={`mode-button ${searchTypeFilter === value ? 'is-active' : ''}`}
                    aria-pressed={searchTypeFilter === value}
                    onClick={() => setSearchTypeFilter(value)}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <div className="search-status" role="status" aria-live="polite">
                {searching
                  ? 'Searching'
                  : searchHasResults
                    ? `${searchTotal} ${searchTotal === 1 ? 'result' : 'results'}`
                    : ''}
              </div>
              {searchError ? (
                <div className="alert" role="alert">
                  {searchError}
                </div>
              ) : null}
              {!searching &&
              searchHasResults &&
              searchTotal === 0 &&
              searchQuery.trim() !== '' ? (
                <p className="binder-empty">No matches in this project.</p>
              ) : null}
              {visibleManuscriptHits.length > 0 ? (
                <div className="search-group">
                  <h3 className="search-group-title">Manuscript</h3>
                  <ul className="search-results">
                    {visibleManuscriptHits.map((hit) => (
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
              ) : searchResults && searchResults.hits.length > 0 ? (
                <p className="binder-empty">No manuscript results for this type.</p>
              ) : null}
              {searchResults && (searchResults.files?.length ?? 0) > 0 ? (
                <div className="search-group">
                  <h3 className="search-group-title">Research &amp; attachments</h3>
                  <ul className="search-results">
                    {searchResults.files?.map((file) => (
                      <li key={file.path}>
                        <div className="search-hit">
                          <span className="search-hit-head">
                            <span className="search-hit-title">{file.title}</span>
                            <span className="search-type">{file.kind}</span>
                          </span>
                          <span className="search-snippet">{file.snippet}</span>
                          <span className="search-type">{file.path}</span>
                        </div>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
              {wikiSearchResults && wikiSearchResults.hits.length > 0 ? (
                <div className="search-group">
                  <h3 className="search-group-title">Wiki</h3>
                  <ul className="search-results">
                    {wikiSearchResults.hits.map((hit) => (
                      <li key={hit.entityId}>
                        <button
                          type="button"
                          className="search-hit"
                          onClick={() => openWikiSearchHit(hit.entityId)}
                        >
                          <span className="search-hit-head">
                            <span className="search-hit-title">{hit.name}</span>
                            <span className="search-type">{hit.typeName}</span>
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

        <main
          className="editor-pane"
          aria-label="Writing surface"
          style={
            {
              '--editor-font':
                typography.font === 'serif'
                  ? 'Georgia, "Times New Roman", serif'
                  : typography.font === 'mono'
                    ? 'ui-monospace, SFMono-Regular, Menlo, monospace'
                    : 'var(--font-sans)',
              '--editor-size': `${typography.size}px`,
              '--editor-line-height': String(typography.lineHeight),
              '--editor-bg':
                typography.background === 'paper'
                  ? '#f7f1e3'
                  : typography.background === 'dim'
                    ? '#1d2026'
                    : 'var(--surface)',
              '--editor-fg': typography.background === 'paper' ? '#2b2418' : 'var(--fg)',
            } as React.CSSProperties
          }
        >
          {tabs.length > 0 ? (
            <div
              className="document-tabs"
              role="tablist"
              aria-label="Open documents"
              onKeyDown={(event) => {
                const elements = Array.from(
                  event.currentTarget.querySelectorAll<HTMLElement>('[role="tab"]'),
                );
                const index = elements.indexOf(
                  document.activeElement as HTMLElement,
                );
                if (index < 0) {
                  return;
                }
                let nextIndex = index;
                if (event.key === 'ArrowRight') {
                  nextIndex = Math.min(elements.length - 1, index + 1);
                } else if (event.key === 'ArrowLeft') {
                  nextIndex = Math.max(0, index - 1);
                } else if (event.key === 'Home') {
                  nextIndex = 0;
                } else if (event.key === 'End') {
                  nextIndex = elements.length - 1;
                } else if (event.key === 'Delete') {
                  event.preventDefault();
                  closeTab(tabs[index]?.id ?? '');
                  return;
                } else {
                  return;
                }
                event.preventDefault();
                const nextTab = tabs[nextIndex];
                elements[nextIndex]?.focus();
                if (nextTab) {
                  void selectDocument(nextTab.id);
                }
              }}
            >
              {tabs.map((tab) => (
                <div key={tab.id} className="document-tab" role="presentation">
                  <button
                    type="button"
                    role="tab"
                    aria-selected={doc?.id === tab.id}
                    onClick={() => void selectDocument(tab.id)}
                  >
                    {tab.title}
                  </button>
                  <button
                    type="button"
                    className="document-tab-close"
                    aria-label={`Close ${tab.title}`}
                    onClick={() => closeTab(tab.id)}
                  >
                    ×
                  </button>
                </div>
              ))}
            </div>
          ) : null}
          <div className="editor-head">
            <h2>{doc ? doc.title : 'No document open'}</h2>
            <div className="editor-head-actions">
              <span className="editor-meta">
                {liveWords.toLocaleString()} words
                <span aria-hidden="true"> · </span>
                {Math.max(1, Math.round(liveWords / 230))} min read
                {sessionDelta !== 0 ? (
                  <>
                    <span aria-hidden="true"> · </span>
                    <span className="session-words">
                      {sessionDelta > 0 ? '+' : ''}
                      {sessionDelta} this session
                      {sessionGoal > 0
                        ? ` · ${sessionDelta} / ${sessionGoal}${
                            sessionDelta >= sessionGoal ? ' goal met' : ' goal'
                          }`
                        : ''}
                    </span>
                  </>
                ) : null}
                {todayWords > 0 ? (
                  <>
                    <span aria-hidden="true"> · </span>
                    <span className="writing-stats">
                      {todayWords} words today · {todayWords > 0 ? `${streak}-day streak · ` : ''}
                      {monthWords.toLocaleString()} words this month
                    </span>
                  </>
                ) : null}
              </span>
              <div className="mode-switch" role="group" aria-label="Editor view">
                <button
                  type="button"
                  className={`mode-button ${previewOpen ? '' : 'is-active'}`}
                  aria-pressed={!previewOpen}
                  onClick={() => {
                    setPreviewOpen(false);
                    setSplitOpen(false);
                  }}
                  disabled={!doc}
                >
                  Edit
                </button>
                <button
                  type="button"
                  className={`mode-button ${splitOpen && !previewOpen ? 'is-active' : ''}`}
                  aria-pressed={splitOpen && !previewOpen}
                  onClick={() => {
                    setPreviewOpen(false);
                    setSplitOpen((value) => !value);
                  }}
                  disabled={!doc}
                >
                  Split
                </button>
                <button
                  type="button"
                  className={`mode-button ${previewOpen ? 'is-active' : ''}`}
                  aria-pressed={previewOpen}
                  aria-keyshortcuts="Control+Shift+P"
                  title="Preview (Ctrl+Shift+P)"
                  onClick={() => {
                    setPreviewOpen(true);
                    setSplitOpen(false);
                  }}
                  disabled={!doc}
                >
                  Preview
                </button>
                <button
                  type="button"
                  className={`mode-button ${richText && !previewOpen ? 'is-active' : ''}`}
                  aria-pressed={richText}
                  onClick={() => {
                    if (richText) {
                      (document.activeElement as HTMLElement | null)?.blur();
                    }
                    setRichText((value) => !value);
                    setPreviewOpen(false);
                  }}
                  disabled={!doc}
                >
                  {richText ? 'Source' : 'Rich text'}
                </button>
              </div>
              <button
                type="button"
                className="button button-small button-quiet"
                aria-pressed={focusMode}
                aria-keyshortcuts="Control+Shift+F"
                title="Focus mode (Ctrl+Shift+F)"
                onClick={() => setFocusMode((value) => !value)}
                disabled={!doc}
              >
                {focusMode ? 'Exit focus' : 'Focus mode'}
              </button>
            </div>
          </div>
          {doc && !previewOpen && !richText ? (
            <div className="format-toolbar" role="toolbar" aria-label="Markdown formatting">
              <button
                type="button"
                className="button button-small button-quiet"
                aria-pressed={formatState.bold}
                onClick={() => toggleWrap('**')}
              >
                Bold
              </button>
              <button
                type="button"
                className="button button-small button-quiet"
                aria-pressed={formatState.italic}
                onClick={() => toggleWrap('*')}
              >
                Italic
              </button>
              <button
                type="button"
                className="button button-small button-quiet"
                onClick={toggleHeading}
              >
                Heading 2
              </button>
              <button
                type="button"
                className="button button-small button-quiet"
                onClick={toggleBulletList}
              >
                Bullet list
              </button>
              <button
                type="button"
                className="button button-small button-quiet"
                onClick={toggleOrderedList}
              >
                Numbered list
              </button>
              <button
                type="button"
                className="button button-small button-quiet"
                onClick={toggleBlockquote}
              >
                Blockquote
              </button>
              <button
                type="button"
                className="button button-small button-quiet"
                onClick={() => toggleWrap('~~')}
              >
                Strikethrough
              </button>
              <button
                type="button"
                className="button button-small button-quiet"
                onClick={() => toggleWrap('`')}
              >
                Inline code
              </button>
              <button
                type="button"
                className="button button-small button-quiet"
                onClick={clearFormatting}
              >
                Clear formatting
              </button>
              <button
                type="button"
                className="button button-small button-quiet"
                onClick={insertEntityLink}
                disabled={linkEntities.length === 0}
              >
                Entity link
              </button>
            </div>
          ) : null}
          {previewOpen && doc ? (
            <MarkdownPreview
              content={content}
              entities={linkEntities}
              onOpenEntity={openWikiSearchHit}
            />
          ) : splitOpen && doc ? (
            <div className="split-view">
              <div className="split-pane">{editorSurface}</div>
              <div className="split-pane split-preview">
                <MarkdownPreview
                  content={content}
                  entities={linkEntities}
                  onOpenEntity={openWikiSearchHit}
                />
              </div>
            </div>
          ) : (
            editorSurface
          )}
          <div className="editor-foot">
            <span>Markdown remains the storage format in both modes.</span>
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
              <label className="field">
                <span>Status</span>
                <input
                  type="text"
                  list="istorya-statuses"
                  value={statusDraft}
                  placeholder="Draft, revision, final, or your own"
                  onChange={(event) => setStatusDraft(event.target.value)}
                  onBlur={() => void saveStatus()}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') {
                      event.preventDefault();
                      void saveStatus();
                    }
                  }}
                />
                <datalist id="istorya-statuses">
                  {customStatuses.map((status) => (
                    <option key={status} value={status} />
                  ))}
                </datalist>
              </label>
              <p className="hint path-hint">{doc.path}</p>

              <label className="field">
                <span>Session word goal</span>
                <input
                  type="number"
                  min="0"
                  value={sessionGoal === 0 ? '' : sessionGoal}
                  placeholder="No goal"
                  onChange={(event) => {
                    const value = Number(event.target.value);
                    setSessionGoal(Number.isFinite(value) && value > 0 ? value : 0);
                  }}
                />
              </label>
              {sessionGoal > 0 ? (
                <>
                  <progress
                    className="session-goal-progress"
                    aria-label="Session goal progress"
                    max={sessionGoal}
                    value={Math.max(0, Math.min(sessionDelta, sessionGoal))}
                  />
                  <button
                    type="button"
                    className="button button-small button-quiet"
                    onClick={() => setSessionGoal(0)}
                  >
                    Clear goal
                  </button>
                </>
              ) : null}

              <label className="field">
                <span>Daily word goal</span>
                <input
                  type="number"
                  min="0"
                  value={dailyGoal === 0 ? '' : dailyGoal}
                  placeholder="No daily goal"
                  onChange={(event) => {
                    const value = Number(event.target.value);
                    setDailyGoal(Number.isFinite(value) && value > 0 ? value : 0);
                  }}
                />
              </label>
              <label className="field">
                <span>Typewriter scrolling</span>
                <input
                  type="checkbox"
                  checked={typewriter}
                  onChange={(event) => setTypewriter(event.target.checked)}
                />
              </label>

              {dailyGoal > 0 ? (
                <>
                  <progress
                    aria-label="Daily goal progress"
                    max={dailyGoal}
                    value={Math.max(0, Math.min(todayWords, dailyGoal))}
                  />
                  <p className="hint">
                    {todayWords} / {dailyGoal} today
                  </p>
                  <button
                    type="button"
                    className="button button-small button-quiet"
                    onClick={() => setDailyGoal(0)}
                  >
                    Clear daily goal
                  </button>
                </>
              ) : null}

              <section aria-label="Writing statistics">
                <h3>Writing statistics</h3>
                <dl className="detail-list">
                  <div>
                    <dt>Today</dt>
                    <dd>{todayWords.toLocaleString()} words</dd>
                  </div>
                  <div>
                    <dt>This week</dt>
                    <dd>{weekWords.toLocaleString()} words</dd>
                  </div>
                  <div>
                    <dt>This month</dt>
                    <dd>{monthWords.toLocaleString()} words</dd>
                  </div>
                  <div>
                    <dt>Streak</dt>
                    <dd>{streak} day{streak === 1 ? '' : 's'}</dd>
                  </div>
                </dl>
                <ul className="writing-days" aria-label="Last seven days">
                  {recentDays.map((day) => (
                    <li key={day.key}>
                      <span>{day.label}</span>
                      <span>{day.words.toLocaleString()} words</span>
                    </li>
                  ))}
                </ul>
                <div className="writing-calendar-head">
                  <button
                    type="button"
                    className="button button-small button-quiet"
                    aria-label="Previous month"
                    onClick={() => setCalendarOffset((value) => value - 1)}
                  >
                    ‹
                  </button>
                  <span>{calendar.label}</span>
                  <button
                    type="button"
                    className="button button-small button-quiet"
                    aria-label="Next month"
                    disabled={calendarOffset >= 0}
                    onClick={() => setCalendarOffset((value) => Math.min(0, value + 1))}
                  >
                    ›
                  </button>
                </div>
                <div className="writing-calendar-grid" role="grid" aria-label="Writing calendar">
                  {['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((label, index) => (
                    <span key={`weekday-${index}`} className="writing-calendar-weekday">
                      {label}
                    </span>
                  ))}
                  {Array.from({ length: calendar.firstWeekday }, (_value, index) => (
                    <span key={`empty-${index}`} aria-hidden="true" />
                  ))}
                  {calendar.days.map((day) => (
                    <button
                      key={day.key}
                      type="button"
                      role="gridcell"
                      className={`writing-calendar-day ${day.words > 0 ? 'has-writing' : ''}`}
                      title={`${day.day}: ${day.words} words`}
                      aria-label={`${calendar.label} ${day.day}: ${day.words} words`}
                      aria-pressed={selectedDay === day.key}
                      onClick={() => setSelectedDay(day.key)}
                    >
                      {day.day}
                    </button>
                  ))}
                </div>
                <p className="hint" data-testid="calendar-detail">
                  {selectedCalendarDay
                    ? `${calendar.label} ${selectedCalendarDay.day}: ${selectedCalendarDay.words.toLocaleString()} words`
                    : 'Select a day for detail.'}
                </p>
                <button
                  type="button"
                  className="button button-small button-quiet"
                  onClick={exportWritingHistory}
                  disabled={Object.keys(writingHistory).length === 0}
                >
                  Export history
                </button>
              </section>

              <section aria-label="Canon branches">
                <h3>Canon</h3>
                <div className="layout-form">
                  <input
                    aria-label="Canon branch name"
                    placeholder="Canon branch name"
                    value={canonName}
                    onChange={(event) => setCanonName(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter') {
                        event.preventDefault();
                        void addCanonBranch();
                      }
                    }}
                  />
                  <button
                    type="button"
                    className="button button-small button-quiet"
                    onClick={() => void addCanonBranch()}
                    disabled={canonName.trim() === ''}
                  >
                    Add canon
                  </button>
                </div>
                <label className="field">
                  <span>Parent canon branch</span>
                  <select
                    value={canonParentId}
                    onChange={(event) => setCanonParentId(event.target.value)}
                  >
                    <option value="">No parent</option>
                    {canonBranches.map((branch) => (
                      <option key={branch.id} value={branch.id}>
                        {branch.name}
                      </option>
                    ))}
                  </select>
                </label>
                <ul className="layout-list">
                  {canonBranches.map((branch) => (
                    <li key={branch.id}>
                      <span>
                        {branch.name}
                        {branch.isDefault ? ' (default)' : ''}
                        {branch.parentId
                          ? ` · child of ${
                              canonBranches.find(
                                (item) => item.id === branch.parentId,
                              )?.name ?? 'unknown'
                            }`
                          : ''}
                      </span>
                      {!branch.isDefault ? (
                        <button
                          type="button"
                          className="button button-small button-quiet"
                          aria-label={`Set ${branch.name} as default`}
                          onClick={() => void makeCanonDefault(branch.id)}
                        >
                          Set default
                        </button>
                      ) : null}
                    </li>
                  ))}
                </ul>
              </section>

              <section aria-label="Editor typography">
                <h3>Editor typography</h3>
                <label className="field">
                  <span>Font</span>
                  <select
                    value={typography.font}
                    onChange={(event) =>
                      setTypography((current) => ({
                        ...current,
                        font:
                          event.target.value === 'serif'
                            ? 'serif'
                            : event.target.value === 'mono'
                              ? 'mono'
                              : 'sans',
                      }))
                    }
                  >
                    <option value="sans">Sans</option>
                    <option value="serif">Serif</option>
                    <option value="mono">Monospace</option>
                  </select>
                </label>
                <label className="field">
                  <span>Size {typography.size}px</span>
                  <input
                    type="range"
                    min="13"
                    max="30"
                    value={typography.size}
                    onChange={(event) =>
                      setTypography((current) => ({
                        ...current,
                        size: Number(event.target.value),
                      }))
                    }
                  />
                </label>
                <label className="field">
                  <span>Line height {typography.lineHeight.toFixed(1)}</span>
                  <input
                    type="range"
                    min="1.2"
                    max="2.4"
                    step="0.1"
                    value={typography.lineHeight}
                    onChange={(event) =>
                      setTypography((current) => ({
                        ...current,
                        lineHeight: Number(event.target.value),
                      }))
                    }
                  />
                </label>
                <label className="field">
                  <span>Background</span>
                  <select
                    value={typography.background}
                    onChange={(event) =>
                      setTypography((current) => ({
                        ...current,
                        background:
                          event.target.value === 'paper' || event.target.value === 'dim'
                            ? event.target.value
                            : 'theme',
                      }))
                    }
                  >
                    <option value="theme">Theme surface</option>
                    <option value="paper">Paper</option>
                    <option value="dim">Dim</option>
                  </select>
                </label>
              </section>

              <section aria-label="Saved layouts">
                <h3>Saved layouts</h3>
                <div className="layout-form">
                  <input
                    aria-label="Layout name"
                    placeholder="Layout name"
                    value={layoutName}
                    onChange={(event) => setLayoutName(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter') {
                        event.preventDefault();
                        saveLayout();
                      }
                    }}
                  />
                  <button
                    type="button"
                    className="button button-small button-quiet"
                    onClick={saveLayout}
                    disabled={layoutName.trim() === ''}
                  >
                    Save layout
                  </button>
                </div>
                <label className="field">
                  <span>Panel arrangement</span>
                  <input
                    type="checkbox"
                    checked={mirrorPanels}
                    onChange={(event) => setMirrorPanels(event.target.checked)}
                  />
                  <span className="hint">Put the inspector beside the binder, mirrored.</span>
                </label>
                <button
                  type="button"
                  className="button button-small button-quiet"
                  onClick={resetLayout}
                >
                  Reset to default layout
                </button>
                {Object.keys(layouts).length > 0 ? (
                  <ul className="layout-list">
                    {Object.keys(layouts)
                      .sort()
                      .map((name) => (
                        <li key={name}>
                          <button
                            type="button"
                            className="button button-small button-quiet"
                            aria-label={`Apply ${name}`}
                            onClick={() => applyLayout(name)}
                          >
                            {name}
                          </button>
                          <button
                            type="button"
                            className="button button-small button-quiet"
                            aria-label={`Set ${name} as default layout`}
                            aria-pressed={defaultLayout === name}
                            onClick={() => setDefaultLayout(name)}
                          >
                            {defaultLayout === name ? 'Default' : 'Set default'}
                          </button>
                          <button
                            type="button"
                            className="button button-small button-quiet"
                            aria-label={`Delete ${name}`}
                            onClick={() =>
                              setLayouts((current) => {
                                const next = { ...current };
                                delete next[name];
                                return next;
                              })
                            }
                          >
                            ×
                          </button>
                        </li>
                      ))}
                  </ul>
                ) : (
                  <p className="hint">No saved layouts.</p>
                )}
              </section>

              <details className="export-options">
                <summary>Asset attribution</summary>
                <label className="field">
                  <span>Asset path</span>
                  <input
                    value={attributionPath}
                    placeholder="assets/maps/harbor.png"
                    onChange={(event) => setAttributionPath(event.target.value)}
                  />
                </label>
                <label className="field">
                  <span>Attribution title</span>
                  <input
                    value={attributionTitle}
                    onChange={(event) => setAttributionTitle(event.target.value)}
                  />
                </label>
                <label className="field">
                  <span>Attribution author</span>
                  <input
                    value={attributionAuthor}
                    onChange={(event) => setAttributionAuthor(event.target.value)}
                  />
                </label>
                <label className="field">
                  <span>Source URL</span>
                  <input
                    value={attributionSource}
                    onChange={(event) => setAttributionSource(event.target.value)}
                  />
                </label>
                <label className="field">
                  <span>License</span>
                  <input
                    value={attributionLicense}
                    onChange={(event) => setAttributionLicense(event.target.value)}
                  />
                </label>
                <label className="field">
                  <span>Attribution notes</span>
                  <textarea
                    rows={2}
                    value={attributionNotes}
                    onChange={(event) => setAttributionNotes(event.target.value)}
                  />
                </label>
                <button
                  type="button"
                  className="button button-small"
                  onClick={() => void saveAttribution()}
                >
                  Save attribution
                </button>
                {assetAttributions.length > 0 ? (
                  <ul className="archive-list" aria-label="Asset attributions">
                    {assetAttributions.map((item) => (
                      <li key={item.id}>
                        <span>
                          {item.title || item.assetPath} · {item.assetPath}
                          {item.license ? ` · ${item.license}` : ''}
                          {item.author ? ` · ${item.author}` : ''}
                        </span>
                        <button
                          type="button"
                          className="button button-small button-quiet"
                          aria-label={`Delete attribution ${item.title || item.assetPath}`}
                          onClick={() => void deleteAttribution(item.id)}
                        >
                          Delete
                        </button>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="hint">No asset attributions yet.</p>
                )}
              </details>

              <label className="field">
                <span>Export scope</span>
                <select
                  value={exportScope}
                  onChange={(event) =>
                    setExportScope(event.target.value as 'project' | 'book' | 'chapter')
                  }
                >
                  <option value="project">Whole project</option>
                  <option value="book">Current book</option>
                  <option value="chapter">Current chapter</option>
                </select>
              </label>

              <details className="export-options">
                <summary>Book export options</summary>
                <label className="field">
                  <span>Layout template</span>
                  <select
                    value={layoutTemplate}
                    onChange={(event) => {
                      const name = event.target.value;
                      setLayoutTemplate(name);
                      const template = BOOK_LAYOUT_TEMPLATES[name];
                      if (!template) {
                        return;
                      }
                      setExportTitlePage(template.titlePage);
                      setExportToc(template.toc);
                      setExportNumberChapters(template.numberChapters);
                      setExportPageSize(template.pageSize);
                      setExportBleed(template.bleed);
                      setExportHeader(template.header);
                      setExportFooter(template.footer);
                    }}
                  >
                    <option value="custom">Custom</option>
                    <option value="manuscript">Standard manuscript</option>
                    <option value="trade">Trade 6 x 9</option>
                    <option value="print">Print 6 x 9 with bleed</option>
                    <option value="largePrint">Large print A5</option>
                  </select>
                </label>
                <label className="checkbox-row">
                  <input
                    type="checkbox"
                    checked={exportTitlePage}
                    onChange={(event) => setExportTitlePage(event.target.checked)}
                  />
                  <span>Title page</span>
                </label>
                <label className="checkbox-row">
                  <input
                    type="checkbox"
                    checked={exportToc}
                    onChange={(event) => setExportToc(event.target.checked)}
                  />
                  <span>Table of contents</span>
                </label>
                <label className="checkbox-row">
                  <input
                    type="checkbox"
                    checked={exportNumberChapters}
                    onChange={(event) => setExportNumberChapters(event.target.checked)}
                  />
                  <span>Number chapters</span>
                </label>
                <label className="field">
                  <span>Front matter template</span>
                  <select
                    value={frontMatterTemplate}
                    onChange={(event) => {
                      const name = event.target.value;
                      setFrontMatterTemplate(name);
                      const template = FRONT_MATTER_TEMPLATES[name];
                      if (name !== 'custom' && template) {
                        setExportFrontMatter(template);
                      }
                    }}
                  >
                    <option value="custom">Custom</option>
                    <option value="dedication">Dedication</option>
                    <option value="copyright">Copyright</option>
                    <option value="acknowledgments">Acknowledgments</option>
                    <option value="epigraph">Epigraph</option>
                  </select>
                </label>
                <label className="field">
                  <span>Front matter</span>
                  <textarea
                    rows={2}
                    value={exportFrontMatter}
                    placeholder="Dedication, epigraph, or other opening text"
                    onChange={(event) => setExportFrontMatter(event.target.value)}
                  />
                </label>
                <label className="field">
                  <span>PDF page size</span>
                  <select
                    value={exportPageSize}
                    onChange={(event) =>
                      setExportPageSize(
                        event.target.value as 'letter' | 'a4' | 'a5' | '6x9',
                      )
                    }
                  >
                    <option value="letter">Letter</option>
                    <option value="a4">A4</option>
                    <option value="a5">A5</option>
                    <option value="6x9">6 x 9 in</option>
                  </select>
                </label>
                <label className="checkbox-row">
                  <input
                    type="checkbox"
                    checked={exportBleed}
                    onChange={(event) => setExportBleed(event.target.checked)}
                  />
                  <span>Include print bleed</span>
                </label>
                <label className="field">
                  <span>Page header</span>
                  <input
                    type="text"
                    value={exportHeader}
                    placeholder="Optional header text"
                    onChange={(event) => setExportHeader(event.target.value)}
                  />
                </label>
                <label className="field">
                  <span>Page footer</span>
                  <input
                    type="text"
                    value={exportFooter}
                    placeholder="Uses {page} and {pages} in PDF"
                    onChange={(event) => setExportFooter(event.target.value)}
                  />
                </label>
                <p className="hint">
                  Applies to EPUB, DOCX, and PDF exports. Numbering changes chapter
                  headings in every exported format.
                </p>
              </details>

              <button
                type="button"
                className="button button-quiet"
                onClick={() => void exportDocx()}
              >
                Export DOCX
              </button>

              <button
                type="button"
                className="button button-quiet"
                onClick={() => void exportEpub()}
              >
                Export EPUB
              </button>

              <button
                type="button"
                className="button button-quiet"
                onClick={() => void exportHtml()}
              >
                Export HTML
              </button>

              <button
                type="button"
                className="button button-quiet"
                onClick={() => void exportPdf()}
              >
                Export PDF
              </button>

              <button
                type="button"
                className="button button-quiet"
                onClick={printManuscript}
              >
                Print / PDF
              </button>

              <button
                type="button"
                className="button button-quiet"
                onClick={() => void checkExternalChanges(true)}
              >
                Reload from disk
              </button>

              <button
                type="button"
                className="button button-quiet"
                onClick={() => void backupProject()}
              >
                Back up database
              </button>

              <section className="backup-policy" aria-label="Full backup schedule">
                <h3>Full backups</h3>
                <label className="field">
                  <span>Interval (minutes, 0 disables)</span>
                  <input
                    type="number"
                    min={0}
                    max={10080}
                    value={backupPolicy.intervalMinutes}
                    onChange={(event) =>
                      setBackupPolicy((current) => ({
                        ...current,
                        intervalMinutes: Number(event.target.value),
                      }))
                    }
                  />
                </label>
                <label className="field">
                  <span>Keep (days, 0 keeps forever)</span>
                  <input
                    type="number"
                    min={0}
                    max={3650}
                    value={backupPolicy.retentionDays}
                    onChange={(event) =>
                      setBackupPolicy((current) => ({
                        ...current,
                        retentionDays: Number(event.target.value),
                      }))
                    }
                  />
                </label>
                <label className="checkbox-row">
                  <input
                    type="checkbox"
                    checked={backupPolicy.encryptScheduled}
                    onChange={(event) =>
                      setBackupPolicy((current) => ({
                        ...current,
                        encryptScheduled: event.target.checked,
                      }))
                    }
                  />
                  <span>Encrypt automatic backups with the local backup key</span>
                </label>
                <button type="button" className="button button-small" onClick={() => void saveBackupSchedule()}>
                  Save backup schedule
                </button>
                <button
                  type="button"
                  className="button button-small"
                  onClick={() => void showBackupKey()}
                >
                  Show backup key
                </button>
                {backupKey ? (
                  <p className="hint">
                    Store this key safely. Restoring an encrypted automatic backup
                    requires it: <code>{backupKey}</code>
                  </p>
                ) : null}
                <button type="button" className="button button-small" onClick={() => void runFullBackup()}>
                  Full backup now
                </button>
                <button
                  type="button"
                  className="button button-small"
                  onClick={() => void runEncryptedFullBackup()}
                >
                  Encrypted backup now
                </button>
                <p className="hint">
                  {backupPolicy.lastBackupAt
                    ? `Last backup: ${new Date(backupPolicy.lastBackupAt).toLocaleString()}`
                    : 'No full backup yet.'}
                  {backupEntries.length > 0
                    ? ` ${backupEntries.length} stored backup${backupEntries.length === 1 ? '' : 's'}.`
                    : ''}
                </p>
                {backupEntries.length > 0 ? (
                  <ul className="archive-list" aria-label="Full backup archives">
                    {backupEntries.map((entry) => (
                      <li key={entry.path}>
                        <span>
                          {new Date(entry.modifiedAt).toLocaleString()} ·{' '}
                          {Math.round(entry.size / 1024)} KB
                        </span>
                        <button
                          type="button"
                          className="button button-small button-quiet"
                          onClick={() => void previewBackup(entry)}
                        >
                          Preview
                        </button>
                        <button
                          type="button"
                          className="button button-small button-quiet"
                          onClick={() => void previewEncryptedBackup(entry)}
                        >
                          Preview encrypted
                        </button>
                        <button
                          type="button"
                          className="button button-small"
                          onClick={() => void restoreBackup(entry)}
                        >
                          Restore copy
                        </button>
                        <button
                          type="button"
                          className="button button-small"
                          onClick={() => void restoreEncryptedBackup(entry)}
                        >
                          Restore encrypted
                        </button>
                      </li>
                    ))}
                  </ul>
                ) : null}
                {backupPreview ? (
                  <div className="backup-preview" aria-label="Backup comparison">
                    <strong>{backupPreview.backupTitle}</strong>
                    <span>
                      Backup: {backupPreview.backupChapters} chapters,{' '}
                      {backupPreview.backupScenes} scenes, {backupPreview.backupWords} words,{' '}
                      {backupPreview.backupEntities} entities, {backupPreview.backupMaps} maps.
                    </span>
                    <span>
                      Current: {backupPreview.currentChapters} chapters,{' '}
                      {backupPreview.currentScenes} scenes, {backupPreview.currentWords} words,{' '}
                      {backupPreview.currentEntities} entities, {backupPreview.currentMaps} maps.
                    </span>
                  </div>
                ) : null}
                <label className="field">
                  <span>Archive keep (days, 0 keeps forever)</span>
                  <input
                    type="number"
                    min={0}
                    max={3650}
                    value={backupPolicy.archiveRetentionDays}
                    onChange={(event) =>
                      setBackupPolicy((current) => ({
                        ...current,
                        archiveRetentionDays: Number(event.target.value),
                      }))
                    }
                  />
                </label>
                <button type="button" className="button button-small" onClick={() => void saveArchiveRetention()}>
                  Save archive retention
                </button>
                <button type="button" className="button button-small" onClick={() => void refreshArchive()}>
                  Refresh archive
                </button>
                {archiveEntries.length > 0 ? (
                  <ul className="archive-list" aria-label="Deleted items archive">
                    {archiveEntries.map((entry) => (
                      <li key={entry.id}>
                        <span>{entry.kind} · {entry.title}</span>
                        <button type="button" className="button button-small" onClick={() => void restoreArchive(entry)}>
                          Restore
                        </button>
                        <button type="button" className="button button-small button-danger" onClick={() => void deleteArchive(entry)}>
                          Delete
                        </button>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="hint">No archived items.</p>
                )}
              </section>

              <button
                type="button"
                className="button button-quiet"
                onClick={() => void exportPortablePackage()}
              >
                Export package
              </button>

              <button
                type="button"
                className="button button-quiet"
                onClick={() => void exportEncryptedPortablePackage()}
              >
                Export encrypted package
              </button>

              <button
                type="button"
                className="button button-quiet"
                onClick={() => void importPortablePackage()}
              >
                Import package
              </button>

              <button
                type="button"
                className="button button-quiet"
                onClick={() => void importEncryptedPortablePackage()}
              >
                Import encrypted package
              </button>

              <button
                type="button"
                className="button button-quiet"
                onClick={() => void checkIntegrityNow()}
                disabled={integrityChecking}
              >
                {integrityChecking ? 'Checking integrity' : 'Check integrity'}
              </button>

              <button
                type="button"
                className="button button-quiet"
                onClick={() => setShortcutsOpen(true)}
              >
                Keyboard shortcuts
              </button>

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
                        aria-label={`View version from ${formatDate(version.createdAt)}`}
                        onClick={() => void openVersionPreview(version)}
                      >
                        View
                      </button>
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

              {versionPreview ? (
                <div className="version-preview" role="region" aria-label="Version preview">
                  <div className="version-preview-head">
                    <span>{formatDate(versionPreview.info.createdAt)}</span>
                    <button
                      type="button"
                      className="button button-small button-quiet"
                      aria-pressed={showVersionDiff}
                      onClick={() => setShowVersionDiff((value) => !value)}
                    >
                      Changes
                    </button>
                    <button
                      type="button"
                      className="button button-small button-quiet"
                      aria-label="Close version preview"
                      onClick={() => {
                        setVersionPreview(null);
                        setShowVersionDiff(false);
                      }}
                    >
                      ×
                    </button>
                  </div>
                  {showVersionDiff ? (
                    <pre className="version-diff">
                      {diffLines(content, versionPreview.content).map(
                        (line, index) => (
                          <span
                            key={`${line.kind}-${index}`}
                            className={`version-diff-${line.kind}`}
                          >
                            {line.kind === 'added' ? '+' : line.kind === 'removed' ? '-' : ' '}
                            {line.text}
                            {'\n'}
                          </span>
                        ),
                      )}
                    </pre>
                  ) : (
                    <pre>{versionPreview.content}</pre>
                  )}
                  <button
                    type="button"
                    className="button button-small button-quiet"
                    onClick={() => void restoreVersion(versionPreview.info)}
                  >
                    Restore this version
                  </button>
                </div>
              ) : null}

              <section className="inspector-links" aria-label="Entity links">
                <h3>Entity links</h3>
                {linkEntities.length === 0 ? (
                  <p className="hint">No wiki entries to link yet.</p>
                ) : (
                  <>
                    <label className="field">
                      <span>Entity to link</span>
                      <select
                        value={linkEntityId}
                        onChange={(event) => setLinkEntityId(event.target.value)}
                      >
                        {linkEntities.map((entity) => (
                          <option key={entity.id} value={entity.id}>
                            {entity.name} · {entity.typeName}
                          </option>
                        ))}
                      </select>
                    </label>
                    <button
                      type="button"
                      className="button button-small"
                      aria-keyshortcuts="Control+K"
                      title="Insert entity link (Ctrl+K)"
                      onClick={insertEntityLink}
                    >
                      Insert entity link
                    </button>
                    <p className="hint">
                      Select text in the editor to use it as the link label.
                    </p>
                  </>
                )}

                {entityTextLinks.length === 0 ? (
                  <p className="hint">No entity links in this document.</p>
                ) : (
                  <ul className="entity-link-list">
                    {entityTextLinks.map((link) => (
                      <li key={link.entityId}>
                        {link.entity ? (
                          <button
                            type="button"
                            className="entity-link"
                            onClick={() => openWikiSearchHit(link.entityId)}
                          >
                            <span>
                              {link.entity.name}
                              {link.stale ? (
                                <span className="wiki-badge entity-link-stale">
                                  Old label: {link.label}
                                </span>
                              ) : null}
                            </span>
                            <span className="hint">
                              {link.entity.typeName} · {link.count}
                            </span>
                          </button>
                        ) : (
                          <span className="hint">
                            Missing entity: {link.label} · {link.count}
                          </span>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
                {hasStaleEntityLinks ? (
                  <button
                    type="button"
                    className="button button-small button-quiet"
                    onClick={updateEntityLinkLabels}
                  >
                    Update link labels
                  </button>
                ) : null}
              </section>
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
      )}
    </div>
  );
}
