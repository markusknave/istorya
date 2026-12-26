import { useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../platform/api';
import type {
  CanonBranch,
  EntityDetail,
  EntityField,
  EntityReferenceView,
  EntitySummary,
  EntityType,
  FieldDefinition,
  FieldType,
  MentionView,
  NewFieldInput,
  RelationshipView,
} from '../platform/types';
import { messageOf } from './format';
import { PlusIcon } from './Icons';

function displayValue(value: unknown): string {
  if (value === null || value === undefined) {
    return '';
  }
  if (typeof value === 'string') {
    return value;
  }
  if (typeof value === 'number' || typeof value === 'boolean') {
    return String(value);
  }
  return JSON.stringify(value, null, 2);
}

function parseAliases(raw: string): string[] {
  return raw
    .split(/[,\n]/)
    .map((alias) => alias.trim())
    .filter((alias) => alias !== '');
}

function fieldInputValue(field: EntityField, raw: string): unknown {
  if (raw.trim() === '') {
    return null;
  }
  if (field.fieldType === 'number') {
    const number = Number(raw);
    if (Number.isNaN(number)) {
      throw new Error(`${field.label} must be a number.`);
    }
    return number;
  }
  if (field.fieldType === 'boolean') {
    return raw === 'true';
  }
  if (field.fieldType === 'list' || field.fieldType === 'table' || field.fieldType === 'multiselect') {
    try {
      return JSON.parse(raw) as unknown;
    } catch {
      throw new Error(`${field.label} must be valid JSON.`);
    }
  }
  return raw;
}

function relationshipSummary(relationship: RelationshipView): string {
  const arrow = relationship.direction === 'bidirectional' ? '↔' : '→';
  return `${relationship.fromName} ${arrow} ${relationship.toName}`;
}

const FIELD_TYPE_OPTIONS: FieldType[] = [
  'text',
  'rich_text',
  'number',
  'date',
  'boolean',
  'dropdown',
  'multiselect',
  'entity_ref',
  'attachment',
  'url',
  'list',
  'table',
];

const VISIBILITY_OPTIONS = [
  'inherit',
  'public',
  'progression_locked',
  'author_only',
  'hidden',
  'custom',
];

interface FieldDraft {
  id: string | null;
  fieldKey: string;
  label: string;
  fieldType: FieldType;
  section: string;
  required: boolean;
  visibility: string;
  optionsText: string;
  defaultValue: string;
  minLength: string;
  maxLength: string;
  minValue: string;
  maxValue: string;
  revealText: string;
  sortOrder: number;
}

function fieldDraftFrom(field: FieldDefinition): FieldDraft {
  return {
    id: field.id,
    fieldKey: field.fieldKey,
    label: field.label,
    fieldType: field.fieldType,
    section: field.section,
    required: field.required,
    visibility: field.visibility,
    optionsText: field.options.join(', '),
    defaultValue:
      field.defaultValue === null || field.defaultValue === undefined
        ? ''
        : typeof field.defaultValue === 'string'
          ? field.defaultValue
          : JSON.stringify(field.defaultValue),
    minLength:
      typeof (field.validation as Record<string, unknown> | null)?.minLength === 'number'
        ? String((field.validation as Record<string, unknown>).minLength)
        : '',
    maxLength:
      typeof (field.validation as Record<string, unknown> | null)?.maxLength === 'number'
        ? String((field.validation as Record<string, unknown>).maxLength)
        : '',
    minValue:
      typeof (field.validation as Record<string, unknown> | null)?.min === 'number'
        ? String((field.validation as Record<string, unknown>).min)
        : '',
    maxValue:
      typeof (field.validation as Record<string, unknown> | null)?.max === 'number'
        ? String((field.validation as Record<string, unknown>).max)
        : '',
    revealText: JSON.stringify(field.reveal ?? {}, null, 2),
    sortOrder: field.sortOrder,
  };
}

function parseDefaultValue(fieldType: FieldType, raw: string): unknown | undefined {
  const value = raw.trim();
  if (value === '') {
    return undefined;
  }
  if (fieldType === 'number') {
    const number = Number(value);
    if (Number.isNaN(number)) {
      throw new Error('Default value must be a number.');
    }
    return number;
  }
  if (fieldType === 'boolean') {
    if (value !== 'true' && value !== 'false') {
      throw new Error('Default value must be true or false.');
    }
    return value === 'true';
  }
  if (
    fieldType === 'list' ||
    fieldType === 'table' ||
    fieldType === 'multiselect'
  ) {
    try {
      return JSON.parse(value) as unknown;
    } catch {
      throw new Error('Default value must be valid JSON.');
    }
  }
  return raw;
}

export interface WikiFocusRequest {
  entityId: string;
  token: number;
}

export interface WikiDocumentOption {
  id: string;
  title: string;
  docType: string;
}

interface Props {
  focusRequest?: WikiFocusRequest | null;
  documents?: WikiDocumentOption[];
  onOpenDocument?: (documentId: string) => void;
}

export function WikiView({
  focusRequest = null,
  documents = [],
  onOpenDocument,
}: Props) {
  const [types, setTypes] = useState<EntityType[]>([]);
  const [entities, setEntities] = useState<EntitySummary[]>([]);
  const [selectedTypeId, setSelectedTypeId] = useState<string | null>(null);
  const [selectedEntityId, setSelectedEntityId] = useState<string | null>(null);
  const [detail, setDetail] = useState<EntityDetail | null>(null);
  const [mentions, setMentions] = useState<MentionView[]>([]);
  const [mentionsLoading, setMentionsLoading] = useState(false);
  const [loading, setLoading] = useState(true);
  const [detailLoading, setDetailLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [filter, setFilter] = useState('');
  const [canonBranches, setCanonBranches] = useState<CanonBranch[]>([]);
  const [canonBranchId, setCanonBranchId] = useState('');
  const [entityVisibility, setEntityVisibility] = useState('public');
  const [entityReveal, setEntityReveal] = useState('{}');
  const [canonFilter, setCanonFilter] = useState('all');

  const [newTypeOpen, setNewTypeOpen] = useState(false);
  const [newTypeName, setNewTypeName] = useState('');
  const [newTypeDescription, setNewTypeDescription] = useState('');
  const [newTypeParent, setNewTypeParent] = useState('');

  const [newEntityOpen, setNewEntityOpen] = useState(false);
  const [newEntityName, setNewEntityName] = useState('');

  const [name, setName] = useState('');
  const [summary, setSummary] = useState('');
  const [aliases, setAliases] = useState('');
  const [values, setValues] = useState<Record<string, string>>({});
  const [dirty, setDirty] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteLinkPolicy, setDeleteLinkPolicy] = useState<'keep' | 'remove' | 'replace'>(
    'keep',
  );
  const [deleteReplacementId, setDeleteReplacementId] = useState('');

  const [targetId, setTargetId] = useState('');
  const [relationshipKind, setRelationshipKind] = useState('');
  const [relationshipLabel, setRelationshipLabel] = useState('');
  const [relationshipDirection, setRelationshipDirection] = useState<'directed' | 'bidirectional'>(
    'directed',
  );
  const [relationshipDescription, setRelationshipDescription] = useState('');
  const [relationshipStartDate, setRelationshipStartDate] = useState('');
  const [relationshipEndDate, setRelationshipEndDate] = useState('');
  const [relationshipReveal, setRelationshipReveal] = useState('{}');
  const [relationshipCanonBranchId, setRelationshipCanonBranchId] = useState('');

  const [referenceType, setReferenceType] = useState<
    'document' | 'url' | 'note' | 'passage'
  >('document');
  const [referenceTarget, setReferenceTarget] = useState('');
  const [referenceLabel, setReferenceLabel] = useState('');
  const [referenceBusy, setReferenceBusy] = useState(false);

  const [editingType, setEditingType] = useState(false);
  const [typeDraftName, setTypeDraftName] = useState('');
  const [typeDraftDescription, setTypeDraftDescription] = useState('');
  const [fieldEditing, setFieldEditing] = useState<FieldDraft | null>(null);
  const [fieldBusy, setFieldBusy] = useState(false);

  const handledFocus = useRef<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    void Promise.all([
      api.listEntityTypes(),
      api.listEntities(),
      api.listCanonBranches(),
    ])
      .then(([typeList, entityList, branches]) => {
        if (!active) {
          return;
        }
        setTypes(typeList);
        setEntities(entityList);
        setCanonBranches(branches);
        setSelectedTypeId((current) => current ?? typeList[0]?.id ?? null);
        setError(null);
      })
      .catch((failure) => {
        if (active) {
          setError(messageOf(failure));
        }
      })
      .finally(() => {
        if (active) {
          setLoading(false);
        }
      });
    return () => {
      active = false;
    };
  }, []);

  const selectedType = types.find((type) => type.id === selectedTypeId) ?? null;
  const visibleEntities = useMemo(() => {
    const query = filter.trim().toLowerCase();
    let scoped = entities.filter((entity) => entity.typeId === selectedTypeId);
    if (canonFilter === 'default') {
      scoped = scoped.filter((entity) => entity.canonBranchId === null);
    } else if (canonFilter !== 'all') {
      const chain: string[] = [];
      let cursor: string | null = canonFilter;
      while (cursor !== null && !chain.includes(cursor)) {
        chain.push(cursor);
        cursor =
          canonBranches.find((branch) => branch.id === cursor)?.parentId ?? null;
      }
      const rank = new Map(chain.map((branchId, index) => [branchId, index]));
      const chosen = new Map<string, { entity: (typeof scoped)[number]; rank: number }>();
      for (const entity of scoped) {
        if (entity.canonBranchId === null) {
          continue;
        }
        const branchRank = rank.get(entity.canonBranchId);
        if (branchRank === undefined) {
          continue;
        }
        const key = entity.name.toLowerCase();
        const existing = chosen.get(key);
        if (!existing || branchRank > existing.rank) {
          chosen.set(key, { entity, rank: branchRank });
        }
      }
      scoped = [...chosen.values()].map((entry) => entry.entity);
    }
    return scoped.filter((entity) => {
      if (query === '') {
        return true;
      }
      return (
        entity.name.toLowerCase().includes(query) ||
        entity.summary.toLowerCase().includes(query) ||
        entity.aliases.some((alias) => alias.toLowerCase().includes(query))
      );
    });
  }, [canonBranches, canonFilter, entities, filter, selectedTypeId]);

  const fieldGroups = useMemo(() => {
    const groups = new Map<string, EntityField[]>();
    for (const field of detail?.fields ?? []) {
      const section = field.section.trim() === '' ? 'Details' : field.section;
      const list = groups.get(section) ?? [];
      list.push(field);
      groups.set(section, list);
    }
    return [...groups.entries()];
  }, [detail]);

  const targets = useMemo(
    () => entities.filter((entity) => entity.id !== detail?.id),
    [entities, detail?.id],
  );

  useEffect(() => {
    if (!detail) {
      setTargetId('');
      return;
    }
    if (targets.length === 0) {
      setTargetId('');
      return;
    }
    if (!targets.some((target) => target.id === targetId)) {
      setTargetId(targets[0]?.id ?? '');
    }
  }, [detail, targetId, targets]);

  useEffect(() => {
    if (!focusRequest || loading) {
      return;
    }
    const key = `${focusRequest.token}:${focusRequest.entityId}`;
    if (handledFocus.current === key) {
      return;
    }
    const summary = entities.find((entity) => entity.id === focusRequest.entityId);
    if (!summary) {
      return;
    }
    handledFocus.current = key;
    setSelectedTypeId(summary.typeId);
    setFilter('');
    setNewEntityOpen(false);
    void openEntity(summary.id);
  }, [focusRequest, loading, entities]);

  useEffect(() => {
    if (referenceType !== 'document') {
      return;
    }
    if (!documents.some((document) => document.id === referenceTarget)) {
      setReferenceTarget(documents[0]?.id ?? '');
    }
  }, [documents, referenceTarget, referenceType]);

  function hydrate(entity: EntityDetail) {
    setDetail(entity);
    setName(entity.name);
    setSummary(entity.summary);
    setAliases(entity.aliases.join(', '));
    setCanonBranchId(entity.canonBranchId ?? '');
    setEntityVisibility(entity.visibility);
    setEntityReveal(JSON.stringify(entity.reveal ?? {}, null, 2));
    const nextValues: Record<string, string> = {};
    for (const field of entity.fields) {
      nextValues[field.fieldKey] = displayValue(field.value);
    }
    setValues(nextValues);
    setDirty(false);
  }

  async function loadMentions(entityId: string) {
    setMentionsLoading(true);
    try {
      const list = await api.listEntityMentions(entityId);
      setMentions(list);
    } catch (failure) {
      setError(messageOf(failure));
    } finally {
      setMentionsLoading(false);
    }
  }

  async function refreshEntities() {
    const list = await api.listEntities();
    setEntities(list);
  }

  async function openEntity(entityId: string) {
    setEditingType(false);
    setFieldEditing(null);
    setDeleteOpen(false);
    setDeleteLinkPolicy('keep');
    setDeleteReplacementId('');
    setSelectedEntityId(entityId);
    setDetailLoading(true);
    setError(null);
    setNotice(null);
    try {
      const loaded = await api.getEntity(entityId);
      hydrate(loaded);
      await loadMentions(entityId);
    } catch (failure) {
      setError(messageOf(failure));
    } finally {
      setDetailLoading(false);
    }
  }

  function selectType(typeId: string) {
    setSelectedTypeId(typeId);
    setEditingType(false);
    setFieldEditing(null);
    setSelectedEntityId(null);
    setDetail(null);
    setDeleteOpen(false);
    setMentions([]);
    setDirty(false);
    setFilter('');
    setNewEntityOpen(false);
    setNewEntityName('');
    setError(null);
    setNotice(null);
  }

  function changeValue(fieldKey: string, value: string) {
    setValues((current) => ({ ...current, [fieldKey]: value }));
    setDirty(true);
  }

  async function submitType() {
    if (newTypeName.trim() === '') {
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const created = await api.createEntityType({
        name: newTypeName.trim(),
        description: newTypeDescription.trim(),
        ...(newTypeParent ? { parentTemplateId: newTypeParent } : {}),
      });
      const list = await api.listEntityTypes();
      setTypes(list);
      setNewTypeOpen(false);
      setNewTypeName('');
      setNewTypeDescription('');
      setNewTypeParent('');
      selectType(created.id);
      setEditingType(true);
      setTypeDraftName(created.name);
      setTypeDraftDescription(created.description);
      setNotice(`Created the ${created.name} type. Add fields below.`);
    } catch (failure) {
      setError(messageOf(failure));
    } finally {
      setBusy(false);
    }
  }

  async function submitEntity() {
    if (!selectedType || newEntityName.trim() === '') {
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const created = await api.createEntity({
        typeId: selectedType.id,
        name: newEntityName.trim(),
      });
      setNewEntityOpen(false);
      setNewEntityName('');
      await refreshEntities();
      await openEntity(created.id);
      setNotice(`Created ${created.name}.`);
    } catch (failure) {
      setError(messageOf(failure));
    } finally {
      setBusy(false);
    }
  }

  async function removeEntity() {
    if (!detail) {
      return;
    }
    const removedName = detail.name;
    setBusy(true);
    setError(null);
    try {
      await api.deleteEntity(detail.id, {
        linkPolicy: deleteLinkPolicy,
        replacementEntityId:
          deleteLinkPolicy === 'replace' ? deleteReplacementId : null,
      });
      setDetail(null);
      setSelectedEntityId(null);
      setDeleteOpen(false);
      setDeleteLinkPolicy('keep');
      setDeleteReplacementId('');
      setMentions([]);
      await refreshEntities();
      setNotice(
        `Deleted ${removedName}. Relationships, references, aliases, and mentions were removed; Markdown text and its entity links remain.`,
      );
    } catch (failure) {
      setError(messageOf(failure));
    } finally {
      setBusy(false);
    }
  }

  async function saveEntity() {
    if (!detail) {
      return;
    }
    if (name.trim() === '') {
      setError('Entity name cannot be empty.');
      return;
    }
    let reveal: unknown = {};
    try {
      reveal = JSON.parse(entityReveal.trim() === '' ? '{}' : entityReveal);
    } catch {
      setError('Reveal conditions must be valid JSON.');
      return;
    }
    if (typeof reveal !== 'object' || reveal === null || Array.isArray(reveal)) {
      setError('Reveal conditions must be a JSON object.');
      return;
    }
    const definitions = types.find((type) => type.id === detail.typeId)?.fields ?? [];
    for (const field of detail.fields) {
      const definition = definitions.find((item) => item.fieldKey === field.fieldKey);
      const raw = values[field.fieldKey] ?? '';
      if (definition?.required && raw.trim() === '' && definition.defaultValue == null) {
        setError(`${definition.label} is required.`);
        return;
      }
    }
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const fields = detail.fields.map((field) => ({
        fieldKey: field.fieldKey,
        value: fieldInputValue(field, values[field.fieldKey] ?? ''),
      }));
      const updated = await api.updateEntity(detail.id, {
        name: name.trim(),
        summary,
        aliases: parseAliases(aliases),
        canonBranchId: canonBranchId || null,
        visibility: entityVisibility,
        reveal,
        fields,
      });
      hydrate(updated);
      await refreshEntities();
      await loadMentions(detail.id);
      setNotice('Entity saved.');
    } catch (failure) {
      setError(messageOf(failure));
    } finally {
      setBusy(false);
    }
  }

  async function submitRelationship() {
    if (!detail || targetId === '' || relationshipKind.trim() === '') {
      return;
    }
    let reveal: unknown = {};
    if (relationshipReveal.trim() !== '') {
      try {
        reveal = JSON.parse(relationshipReveal);
      } catch {
        setError('Reveal conditions must be valid JSON.');
        return;
      }
      if (typeof reveal !== 'object' || reveal === null || Array.isArray(reveal)) {
        setError('Reveal conditions must be a JSON object.');
        return;
      }
    }
    setBusy(true);
    setError(null);
    try {
      const created = await api.createRelationship({
        fromEntityId: detail.id,
        toEntityId: targetId,
        kind: relationshipKind.trim(),
        label: relationshipLabel.trim(),
        direction: relationshipDirection,
        description: relationshipDescription.trim(),
        startDate: relationshipStartDate || null,
        endDate: relationshipEndDate || null,
        reveal,
        canonBranchId: relationshipCanonBranchId || null,
      });
      setDetail((current) =>
        current
          ? { ...current, relationships: [created, ...current.relationships] }
          : current,
      );
      setRelationshipKind('');
      setRelationshipLabel('');
      setRelationshipDescription('');
      setRelationshipStartDate('');
      setRelationshipEndDate('');
      setRelationshipReveal('{}');
      setRelationshipCanonBranchId('');
      setNotice('Relationship added.');
    } catch (failure) {
      setError(messageOf(failure));
    } finally {
      setBusy(false);
    }
  }

  async function deleteRelationship(relationshipId: string) {
    setBusy(true);
    setError(null);
    try {
      await api.deleteRelationship(relationshipId);
      setDetail((current) =>
        current
          ? {
              ...current,
              relationships: current.relationships.filter(
                (relationship) => relationship.id !== relationshipId,
              ),
            }
          : current,
      );
      setNotice('Relationship removed.');
    } catch (failure) {
      setError(messageOf(failure));
    } finally {
      setBusy(false);
    }
  }

  async function submitReference() {
    if (!detail || referenceTarget.trim() === '') {
      return;
    }
    setReferenceBusy(true);
    setError(null);
    try {
      const created = await api.createEntityReference({
        entityId: detail.id,
        referenceType,
        target: referenceTarget.trim(),
        label: referenceLabel.trim(),
      });
      setDetail((current) =>
        current
          ? { ...current, references: [created, ...current.references] }
          : current,
      );
      setReferenceLabel('');
      if (referenceType !== 'document') {
        setReferenceTarget('');
      }
      setNotice('Reference added.');
    } catch (failure) {
      setError(messageOf(failure));
    } finally {
      setReferenceBusy(false);
    }
  }

  async function removeReference(reference: EntityReferenceView) {
    setReferenceBusy(true);
    setError(null);
    try {
      await api.deleteEntityReference(reference.id);
      setDetail((current) =>
        current
          ? {
              ...current,
              references: current.references.filter(
                (item) => item.id !== reference.id,
              ),
            }
          : current,
      );
      setNotice('Reference removed.');
    } catch (failure) {
      setError(messageOf(failure));
    } finally {
      setReferenceBusy(false);
    }
  }

  function openTypeEditor() {
    if (!selectedType) {
      return;
    }
    setEditingType(true);
    setTypeDraftName(selectedType.name);
    setTypeDraftDescription(selectedType.description);
    setFieldEditing(null);
    setError(null);
    setNotice(null);
  }

  function closeTypeEditor() {
    setEditingType(false);
    setFieldEditing(null);
    if (selectedEntityId) {
      void openEntity(selectedEntityId);
    }
  }

  async function saveType() {
    if (!selectedType || typeDraftName.trim() === '') {
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const updated = await api.updateEntityType(selectedType.id, {
        name: typeDraftName.trim(),
        description: typeDraftDescription.trim(),
      });
      setTypes((current) =>
        current.map((type) => (type.id === updated.id ? updated : type)),
      );
      setNotice('Entity type saved.');
    } catch (failure) {
      setError(messageOf(failure));
    } finally {
      setBusy(false);
    }
  }

  function startNewField() {
    if (!selectedType) {
      return;
    }
    setFieldEditing({
      id: null,
      fieldKey: '',
      label: '',
      fieldType: 'text',
      section: '',
      required: false,
      visibility: 'inherit',
      optionsText: '',
      defaultValue: '',
      minLength: '',
      maxLength: '',
      minValue: '',
      maxValue: '',
      revealText: '{}',
      sortOrder:
        Math.max(0, ...selectedType.fields.map((field) => field.sortOrder)) + 10,
    });
    setError(null);
  }

  function startEditField(field: FieldDefinition) {
    setFieldEditing(fieldDraftFrom(field));
    setError(null);
  }

  async function submitField() {
    if (!selectedType || !fieldEditing) {
      return;
    }
    if (fieldEditing.fieldKey.trim() === '' || fieldEditing.label.trim() === '') {
      setError('Every field needs a key and a label.');
      return;
    }
    setFieldBusy(true);
    setError(null);
    try {
      const parsedDefault = parseDefaultValue(
        fieldEditing.fieldType,
        fieldEditing.defaultValue,
      );
      let reveal: unknown = {};
      try {
        reveal = JSON.parse(
          fieldEditing.revealText.trim() === '' ? '{}' : fieldEditing.revealText,
        );
      } catch {
        throw new Error('Field reveal conditions must be valid JSON.');
      }
      if (typeof reveal !== 'object' || reveal === null || Array.isArray(reveal)) {
        throw new Error('Field reveal conditions must be a JSON object.');
      }
      const input: NewFieldInput = {
        fieldKey: fieldEditing.fieldKey.trim(),
        label: fieldEditing.label.trim(),
        fieldType: fieldEditing.fieldType,
        required: fieldEditing.required,
        options: fieldEditing.optionsText
          .split(/[,\n]/)
          .map((option) => option.trim())
          .filter((option) => option !== ''),
        section: fieldEditing.section.trim(),
        sortOrder: fieldEditing.sortOrder,
        visibility: fieldEditing.visibility,
        reveal,
        validation: Object.fromEntries(
          [
            ['minLength', fieldEditing.minLength],
            ['maxLength', fieldEditing.maxLength],
            ['min', fieldEditing.minValue],
            ['max', fieldEditing.maxValue],
          ]
            .map(([key, raw]) => [key, Number(raw)] as const)
            .filter(([, value]) => Number.isFinite(value) && value >= 0),
        ),
        ...(parsedDefault === undefined ? {} : { defaultValue: parsedDefault }),
      };
      const updated = fieldEditing.id
        ? await api.updateEntityField(selectedType.id, fieldEditing.id, input)
        : await api.createEntityField(selectedType.id, input);
      setTypes((current) =>
        current.map((type) => (type.id === updated.id ? updated : type)),
      );
      setFieldEditing(null);
      setNotice(fieldEditing.id ? 'Field updated.' : 'Field added.');
    } catch (failure) {
      setError(messageOf(failure));
    } finally {
      setFieldBusy(false);
    }
  }

  async function deleteField(field: FieldDefinition) {
    if (!selectedType) {
      return;
    }
    if (
      !window.confirm(
        `Delete the ${field.label} field? Saved values for this field will be removed.`,
      )
    ) {
      return;
    }
    setFieldBusy(true);
    setError(null);
    try {
      const updated = await api.deleteEntityField(selectedType.id, field.id);
      setTypes((current) =>
        current.map((type) => (type.id === updated.id ? updated : type)),
      );
      setFieldEditing(null);
      setNotice('Field deleted.');
    } catch (failure) {
      setError(messageOf(failure));
    } finally {
      setFieldBusy(false);
    }
  }

  function updateFieldDraft(patch: Partial<FieldDraft>) {
    setFieldEditing((current) => (current ? { ...current, ...patch } : current));
  }

  function renderField(field: EntityField) {
    const definition = types
      .find((type) => type.id === detail?.typeId)
      ?.fields.find((item) => item.fieldKey === field.fieldKey);
    const options = definition?.options ?? [];
    const wide =
      field.fieldType === 'rich_text' ||
      field.fieldType === 'list' ||
      field.fieldType === 'table';
    const value = values[field.fieldKey] ?? '';
    const authorOnly = field.visibility === 'author_only';
    const label = (
      <span>
        {field.label}
        {authorOnly ? <span className="wiki-badge">Author only</span> : null}
      </span>
    );
    const className = `field${wide ? ' wiki-field-wide' : ''}`;

    if (field.fieldType === 'boolean') {
      return (
        <div className={className} key={field.fieldKey}>
          {label}
          <label className="wiki-check">
            <input
              type="checkbox"
              checked={value === 'true'}
              onChange={(event) => changeValue(field.fieldKey, event.target.checked ? 'true' : 'false')}
            />
            <span>{value === 'true' ? 'Yes' : 'No'}</span>
          </label>
        </div>
      );
    }

    if (field.fieldType === 'dropdown' && options.length > 0) {
      return (
        <label className={className} key={field.fieldKey}>
          {label}
          <select value={value} onChange={(event) => changeValue(field.fieldKey, event.target.value)}>
            <option value="">None</option>
            {options.map((option) => (
              <option key={option} value={option}>
                {option}
              </option>
            ))}
          </select>
        </label>
      );
    }

    if (wide) {
      return (
        <label className={className} key={field.fieldKey}>
          {label}
          <textarea
            rows={field.fieldType === 'rich_text' ? 4 : 3}
            value={value}
            onChange={(event) => changeValue(field.fieldKey, event.target.value)}
          />
        </label>
      );
    }

    return (
      <label className={className} key={field.fieldKey}>
        {label}
        <input
          type={field.fieldType === 'number' ? 'number' : field.fieldType === 'date' ? 'date' : 'text'}
          value={value}
          onChange={(event) => changeValue(field.fieldKey, event.target.value)}
        />
      </label>
    );
  }

  async function changeMentionStatus(
    mention: MentionView,
    status: 'accepted' | 'suggested' | 'rejected',
  ) {
    try {
      const updated = await api.setMentionStatus(mention.id, status);
      setMentions((current) =>
        current.map((item) => (item.id === updated.id ? updated : item)),
      );
    } catch (failure) {
      setError(messageOf(failure));
    }
  }

  function renderTypeEditor() {
    if (!selectedType) {
      return null;
    }
    return (
      <article className="wiki-detail-card wiki-type-editor">
        <header className="wiki-detail-head">
          <div>
            <p className="wiki-kicker">Entity type</p>
            <h2>{selectedType.name}</h2>
          </div>
          <button
            type="button"
            className="button button-small button-quiet"
            onClick={closeTypeEditor}
          >
            Close editor
          </button>
        </header>

        <form
          className="wiki-form"
          onSubmit={(event) => {
            event.preventDefault();
            void saveType();
          }}
        >
          <div className="wiki-identity">
            <label className="field">
              <span>Type name</span>
              <input
                type="text"
                value={typeDraftName}
                onChange={(event) => setTypeDraftName(event.target.value)}
              />
            </label>
            <label className="field wiki-field-wide">
              <span>Description</span>
              <textarea
                rows={2}
                value={typeDraftDescription}
                onChange={(event) => setTypeDraftDescription(event.target.value)}
              />
            </label>
          </div>
          <div className="row-actions">
            <button
              type="submit"
              className="button button-small"
              disabled={busy || typeDraftName.trim() === ''}
            >
              Save type
            </button>
          </div>
        </form>

        <section className="wiki-type-fields" aria-label="Field definitions">
          <div className="panel-head">
            <h3>Fields</h3>
            <button
              type="button"
              className="button button-small"
              onClick={startNewField}
              disabled={fieldBusy || fieldEditing !== null}
            >
              Add field
            </button>
          </div>
          <p className="hint">
            Field keys cannot change after creation. Deleting a field also removes
            its saved values from entries of this type.
          </p>

          {selectedType.fields.length === 0 ? (
            <p className="hint">No fields yet. Add one to build the profile.</p>
          ) : (
            <ul className="wiki-field-list">
              {selectedType.fields.map((field) => {
                const inherited =
                  selectedType.templateId !== null &&
                  field.templateId !== selectedType.templateId;
                return (
                  <li key={field.id} className="wiki-field-row">
                    <div className="wiki-field-name">
                      <strong>{field.label}</strong>
                      <span className="wiki-field-key">{field.fieldKey}</span>
                    </div>
                    <div className="wiki-field-meta">
                      {field.fieldType.replace('_', ' ')}
                      <span aria-hidden="true"> · </span>
                      {field.section.trim() === '' ? 'Details' : field.section}
                      {field.required ? <span className="wiki-badge">Required</span> : null}
                      {field.visibility === 'author_only' ? (
                        <span className="wiki-badge">Author only</span>
                      ) : null}
                      {inherited ? <span className="wiki-badge">Inherited</span> : null}
                    </div>
                    <div className="wiki-field-actions">
                      {!inherited ? (
                        <>
                          <button
                            type="button"
                            className="button button-small button-quiet"
                            onClick={() => startEditField(field)}
                            disabled={fieldBusy}
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            className="button button-small button-quiet"
                            onClick={() => void deleteField(field)}
                            disabled={fieldBusy}
                            aria-label={`Delete field ${field.label}`}
                          >
                            Delete
                          </button>
                        </>
                      ) : null}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        {fieldEditing ? (
          <section className="wiki-field-form" aria-label="Field form">
            <h3>{fieldEditing.id ? 'Edit field' : 'New field'}</h3>
            <div className="wiki-identity">
              <label className="field">
                <span>Label</span>
                <input
                  type="text"
                  value={fieldEditing.label}
                  onChange={(event) => updateFieldDraft({ label: event.target.value })}
                  autoFocus
                />
              </label>
              <label className="field">
                <span>Field key</span>
                <input
                  type="text"
                  value={fieldEditing.fieldKey}
                  onChange={(event) =>
                    updateFieldDraft({ fieldKey: event.target.value })
                  }
                  disabled={fieldEditing.id !== null}
                  placeholder="field_key"
                />
              </label>
              <label className="field">
                <span>Field type</span>
                <select
                  value={fieldEditing.fieldType}
                  onChange={(event) =>
                    updateFieldDraft({ fieldType: event.target.value as FieldType })
                  }
                >
                  {FIELD_TYPE_OPTIONS.map((type) => (
                    <option key={type} value={type}>
                      {type.replace('_', ' ')}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field">
                <span>Section</span>
                <input
                  type="text"
                  value={fieldEditing.section}
                  onChange={(event) =>
                    updateFieldDraft({ section: event.target.value })
                  }
                  placeholder="Identity"
                />
              </label>
              <label className="field">
                <span>Order</span>
                <input
                  type="number"
                  value={fieldEditing.sortOrder}
                  onChange={(event) =>
                    updateFieldDraft({
                      sortOrder: Number(event.target.value) || 0,
                    })
                  }
                />
              </label>
              <label className="field">
                <span>Visibility</span>
                <select
                  value={fieldEditing.visibility}
                  onChange={(event) =>
                    updateFieldDraft({ visibility: event.target.value })
                  }
                >
                  {VISIBILITY_OPTIONS.map((visibility) => (
                    <option key={visibility} value={visibility}>
                      {visibility.replace('_', ' ')}
                    </option>
                  ))}
                </select>
              </label>
              <div className="field wiki-check-field">
                <span>Required</span>
                <label className="wiki-check">
                  <input
                    type="checkbox"
                    checked={fieldEditing.required}
                    onChange={(event) =>
                      updateFieldDraft({ required: event.target.checked })
                    }
                  />
                  <span>{fieldEditing.required ? 'Yes' : 'No'}</span>
                </label>
              </div>
              {fieldEditing.fieldType === 'dropdown' ||
              fieldEditing.fieldType === 'multiselect' ? (
                <label className="field wiki-field-wide">
                  <span>Options</span>
                  <textarea
                    rows={2}
                    value={fieldEditing.optionsText}
                    onChange={(event) =>
                      updateFieldDraft({ optionsText: event.target.value })
                    }
                    placeholder="One option per line or comma separated"
                  />
                </label>
              ) : null}
              <label className="field wiki-field-wide">
                <span>Default value</span>
                <input
                  type="text"
                  value={fieldEditing.defaultValue}
                  onChange={(event) =>
                    updateFieldDraft({ defaultValue: event.target.value })
                  }
                  placeholder={
                    fieldEditing.fieldType === 'boolean'
                      ? 'true or false'
                      : fieldEditing.fieldType === 'number'
                        ? '0'
                        : 'Optional'
                  }
                />
              </label>
              <label className="field">
                <span>Minimum length</span>
                <input
                  type="number"
                  min="0"
                  value={fieldEditing.minLength}
                  onChange={(event) =>
                    updateFieldDraft({ minLength: event.target.value })
                  }
                />
              </label>
              <label className="field">
                <span>Maximum length</span>
                <input
                  type="number"
                  min="0"
                  value={fieldEditing.maxLength}
                  onChange={(event) =>
                    updateFieldDraft({ maxLength: event.target.value })
                  }
                />
              </label>
              <label className="field">
                <span>Minimum value</span>
                <input
                  type="number"
                  value={fieldEditing.minValue}
                  onChange={(event) =>
                    updateFieldDraft({ minValue: event.target.value })
                  }
                />
              </label>
              <label className="field">
                <span>Maximum value</span>
                <input
                  type="number"
                  value={fieldEditing.maxValue}
                  onChange={(event) =>
                    updateFieldDraft({ maxValue: event.target.value })
                  }
                />
              </label>
              <label className="field wiki-field-wide">
                <span>Field reveal conditions (JSON)</span>
                <textarea
                  rows={2}
                  value={fieldEditing.revealText}
                  onChange={(event) =>
                    updateFieldDraft({ revealText: event.target.value })
                  }
                  placeholder='{"chapter":"chapter-id"} or {"any":[...]}'
                />
              </label>
            </div>
            <div className="row-actions">
              <button
                type="button"
                className="button button-small button-quiet"
                onClick={() => setFieldEditing(null)}
                disabled={fieldBusy}
              >
                Cancel
              </button>
              <button
                type="button"
                className="button button-small"
                onClick={() => void submitField()}
                disabled={fieldBusy}
              >
                Save field
              </button>
            </div>
          </section>
        ) : null}
      </article>
    );
  }

  if (loading) {
    return (
      <div className="wiki-state" role="status">
        Loading the wiki…
      </div>
    );
  }

  return (
    <div className="wiki">
      <aside className="wiki-types" aria-label="Entity types">
        <div className="panel-head">
          <h2>Wiki</h2>
          <div className="panel-actions">
            <button
              type="button"
              className="button button-small button-quiet"
              onClick={openTypeEditor}
              disabled={!selectedType || editingType}
            >
              Edit
            </button>
            <button
              type="button"
              className="icon-button"
              aria-label="New entity type"
              title="New entity type"
              onClick={() => {
                setNewTypeOpen((open) => !open);
                setError(null);
              }}
            >
              <PlusIcon />
            </button>
          </div>
        </div>

        {newTypeOpen ? (
          <div className="create-form">
            <label className="field">
              <span>Type name</span>
              <input
                type="text"
                value={newTypeName}
                onChange={(event) => setNewTypeName(event.target.value)}
                autoFocus
              />
            </label>
            <label className="field">
              <span>Description</span>
              <textarea
                rows={2}
                value={newTypeDescription}
                onChange={(event) => setNewTypeDescription(event.target.value)}
              />
            </label>
            <label className="field">
              <span>Inherit fields from</span>
              <select
                value={newTypeParent}
                onChange={(event) => setNewTypeParent(event.target.value)}
              >
                <option value="">No parent template</option>
                {types
                  .filter((type) => type.templateId)
                  .map((type) => (
                    <option key={type.id} value={type.templateId ?? ''}>
                      {type.name}
                    </option>
                  ))}
              </select>
            </label>
            <div className="row-actions">
              <button
                type="button"
                className="button button-small button-quiet"
                onClick={() => setNewTypeOpen(false)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="button button-small"
                onClick={() => void submitType()}
                disabled={busy || newTypeName.trim() === ''}
              >
                Create type
              </button>
            </div>
          </div>
        ) : null}

        <ul className="wiki-type-list">
          {types.map((type) => (
            <li key={type.id}>
              <button
                type="button"
                className={`wiki-type-button ${type.id === selectedTypeId ? 'is-selected' : ''}`}
                onClick={() => selectType(type.id)}
                aria-current={type.id === selectedTypeId ? 'true' : undefined}
              >
                <span>{type.name}</span>
                <span className="wiki-count">
                  {entities.filter((entity) => entity.typeId === type.id).length}
                </span>
              </button>
            </li>
          ))}
        </ul>
        {types.length === 0 ? <p className="binder-empty">No entity types yet.</p> : null}
      </aside>

      <section className="wiki-list" aria-label="Wiki entries">
        <div className="panel-head">
          <div className="wiki-list-heading">
            <h2>{selectedType?.name ?? 'Entries'}</h2>
            {selectedType?.description ? (
              <p className="hint">{selectedType.description}</p>
            ) : null}
          </div>
          <button
            type="button"
            className="icon-button"
            aria-label={`New ${selectedType?.name ?? 'entry'}`}
            title="New entry"
            onClick={() => {
              setNewEntityOpen((open) => !open);
              setNewEntityName('');
              setError(null);
            }}
            disabled={!selectedType}
          >
            <PlusIcon />
          </button>
        </div>

        {newEntityOpen ? (
          <div className="create-form">
            <label className="field">
              <span>Entry name</span>
              <input
                type="text"
                value={newEntityName}
                onChange={(event) => setNewEntityName(event.target.value)}
                autoFocus
              />
            </label>
            <div className="row-actions">
              <button
                type="button"
                className="button button-small button-quiet"
                onClick={() => setNewEntityOpen(false)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="button button-small"
                onClick={() => void submitEntity()}
                disabled={busy || newEntityName.trim() === ''}
              >
                Create entry
              </button>
            </div>
          </div>
        ) : null}

        <label className="field wiki-search">
          <span>Filter entries</span>
          <input
            type="search"
            value={filter}
            onChange={(event) => setFilter(event.target.value)}
            placeholder="Name, alias, or summary"
          />
        </label>
        <label className="field">
          <span>Canon filter</span>
          <select
            value={canonFilter}
            onChange={(event) => setCanonFilter(event.target.value)}
          >
            <option value="all">All canon</option>
            <option value="default">Inherit default</option>
            {canonBranches.map((branch) => (
              <option key={branch.id} value={branch.id}>
                {branch.name}
              </option>
            ))}
          </select>
          <span className="hint">
            Child branches inherit parent entries. An entry in the child branch
            replaces a parent entry with the same name.
          </span>
        </label>

        <ul className="wiki-entity-list">
          {visibleEntities.map((entity) => (
            <li key={entity.id}>
              <button
                type="button"
                className={`wiki-entity-button ${entity.id === selectedEntityId ? 'is-selected' : ''}`}
                onClick={() => void openEntity(entity.id)}
                aria-current={entity.id === selectedEntityId ? 'true' : undefined}
              >
                <span className="wiki-entity-name">{entity.name}</span>
                <span className="wiki-entity-meta">
                  {entity.aliases.length > 0 ? entity.aliases.join(', ') : entity.summary || 'No summary'}
                </span>
              </button>
            </li>
          ))}
        </ul>
        {visibleEntities.length === 0 ? (
          <p className="binder-empty">
            {filter.trim() === ''
              ? 'No entries of this type yet.'
              : 'No entries match this filter.'}
          </p>
        ) : null}
      </section>

      <section className="wiki-detail" aria-label="Wiki entry detail">
        {error ? (
          <div className="alert alert-inline" role="alert">
            <span>{error}</span>
            <button
              type="button"
              className="button button-small button-quiet"
              onClick={() => setError(null)}
            >
              Dismiss
            </button>
          </div>
        ) : null}
        {notice ? (
          <div className="alert alert-success alert-inline" role="status">
            <span>{notice}</span>
            <button
              type="button"
              className="button button-small button-quiet"
              onClick={() => setNotice(null)}
            >
              Dismiss
            </button>
          </div>
        ) : null}

        {editingType ? renderTypeEditor() : null}

        {!editingType && detailLoading ? (
          <p className="wiki-state" role="status">
            Loading entry…
          </p>
        ) : null}

        {!editingType && !detail && !detailLoading ? (
          <div className="wiki-detail-card wiki-empty">
            <h2>{selectedType?.name ?? 'Wiki'}</h2>
            <p>
              {selectedType
                ? 'Choose an entry from the list, or create a new one.'
                : 'Choose an entity type to begin.'}
            </p>
          </div>
        ) : null}

        {!editingType && detail && !detailLoading ? (
          <article className="wiki-detail-card">
            <header className="wiki-detail-head">
              <div>
                <p className="wiki-kicker">{detail.typeName}</p>
                <h2>{name.trim() === '' ? detail.name : name}</h2>
              </div>
              <div className="wiki-detail-actions">
                {dirty ? <span className="hint">Unsaved changes</span> : null}
                <button
                  type="button"
                  className="button button-small"
                  onClick={() => void saveEntity()}
                  disabled={busy}
                >
                  Save entity
                </button>
                <button
                  type="button"
                  className="button button-small button-quiet"
                  onClick={() => setDeleteOpen(true)}
                  disabled={busy}
                >
                  Delete entry
                </button>
              </div>
            </header>

            {deleteOpen ? (
              <div className="alert alert-inline" role="alert">
                <p>
                  Delete {detail.name}? Relationships, references, aliases, and mentions
                  are removed.
                </p>
                <label className="field">
                  <span>Links in manuscript</span>
                  <select
                    value={deleteLinkPolicy}
                    onChange={(event) =>
                      setDeleteLinkPolicy(
                        event.target.value === 'remove'
                          ? 'remove'
                          : event.target.value === 'replace'
                            ? 'replace'
                            : 'keep',
                      )
                    }
                  >
                    <option value="keep">Keep as unresolved links</option>
                    <option value="remove">Remove link markup, keep labels</option>
                    <option value="replace">Replace with another entry</option>
                  </select>
                </label>
                {deleteLinkPolicy === 'replace' ? (
                  <label className="field">
                    <span>Replacement entry</span>
                    <select
                      value={deleteReplacementId}
                      onChange={(event) => setDeleteReplacementId(event.target.value)}
                    >
                      <option value="">Choose an entry</option>
                      {entities
                        .filter((entity) => entity.id !== detail.id)
                        .map((entity) => (
                          <option key={entity.id} value={entity.id}>
                            {entity.name} · {entity.typeName}
                          </option>
                        ))}
                    </select>
                  </label>
                ) : null}
                <div className="row-actions">
                  <button
                    type="button"
                    className="button button-small button-quiet"
                    onClick={() => setDeleteOpen(false)}
                    disabled={busy}
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    className="button button-small"
                    onClick={() => void removeEntity()}
                    disabled={
                      busy ||
                      (deleteLinkPolicy === 'replace' && deleteReplacementId === '')
                    }
                  >
                    Delete permanently
                  </button>
                </div>
              </div>
            ) : null}

            <form
              className="wiki-form"
              onSubmit={(event) => {
                event.preventDefault();
                void saveEntity();
              }}
            >
              <div className="wiki-identity">
                <label className="field">
                  <span>Name</span>
                  <input
                    type="text"
                    value={name}
                    onChange={(event) => {
                      setName(event.target.value);
                      setDirty(true);
                    }}
                  />
                </label>
                <label className="field">
                  <span>Aliases</span>
                  <input
                    type="text"
                    value={aliases}
                    onChange={(event) => {
                      setAliases(event.target.value);
                      setDirty(true);
                    }}
                    placeholder="Comma separated"
                  />
                </label>
                <label className="field">
                  <span>Canon branch</span>
                  <select
                    value={canonBranchId}
                    onChange={(event) => {
                      setCanonBranchId(event.target.value);
                      setDirty(true);
                    }}
                  >
                    <option value="">Inherit default</option>
                    {canonBranches.map((branch) => (
                      <option key={branch.id} value={branch.id}>
                        {branch.name}
                        {branch.isDefault ? ' (default)' : ''}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="field">
                  <span>Visibility</span>
                  <select
                    value={entityVisibility}
                    onChange={(event) => {
                      setEntityVisibility(event.target.value);
                      setDirty(true);
                    }}
                  >
                    <option value="public">Public</option>
                    <option value="progression_locked">Progression locked</option>
                    <option value="author_only">Author only</option>
                    <option value="hidden">Hidden</option>
                    <option value="custom">Custom</option>
                  </select>
                </label>
                <label className="field wiki-field-wide">
                  <span>Reveal conditions (JSON)</span>
                  <textarea
                    rows={2}
                    value={entityReveal}
                    onChange={(event) => {
                      setEntityReveal(event.target.value);
                      setDirty(true);
                    }}
                    placeholder='{"chapter":"chapter-id"} or {"all":[...]}'
                  />
                </label>
                <label className="field wiki-field-wide">
                  <span>Summary</span>
                  <textarea
                    rows={2}
                    value={summary}
                    onChange={(event) => {
                      setSummary(event.target.value);
                      setDirty(true);
                    }}
                  />
                </label>
              </div>

              {fieldGroups.map(([section, fields]) => (
                <fieldset className="wiki-field-group" key={section}>
                  <legend>{section}</legend>
                  <div className="wiki-fields">
                    {fields.map((field) => renderField(field))}
                  </div>
                </fieldset>
              ))}

              <div className="wiki-save-row">
                <span className="hint">Save before switching to another entry.</span>
                <button type="submit" className="button" disabled={busy}>
                  Save entity
                </button>
              </div>
            </form>

            <section className="wiki-mentions" aria-label="Mentions">
              <h3>Appears in</h3>
              <p className="hint">
                Matches are detected from entry names and aliases. Accept or reject
                each occurrence.
              </p>
              {mentionsLoading ? (
                <p className="hint">Scanning the manuscript…</p>
              ) : mentions.length === 0 ? (
                <p className="hint">No manuscript mentions detected yet.</p>
              ) : (
                <ul className="wiki-mention-list">
                  {mentions.map((mention) => (
                    <li key={mention.id}>
                      <div className="wiki-mention-head">
                        {onOpenDocument ? (
                          <button
                            type="button"
                            className="wiki-mention-document"
                            onClick={() => onOpenDocument(mention.documentId)}
                          >
                            {mention.documentTitle}
                          </button>
                        ) : (
                          <span className="wiki-mention-document">
                            {mention.documentTitle}
                          </span>
                        )}
                        <span className={`wiki-badge mention-${mention.status}`}>
                          {mention.status === 'accepted'
                            ? 'Accepted'
                            : mention.status === 'suggested'
                              ? 'Suggested'
                              : 'Rejected'}
                        </span>
                      </div>
                      <p className="hint">{mention.snippet}</p>
                      <div className="wiki-mention-actions">
                        {mention.status !== 'accepted' ? (
                          <button
                            type="button"
                            className="button button-small"
                            onClick={() =>
                              void changeMentionStatus(mention, 'accepted')
                            }
                          >
                            {mention.status === 'rejected' ? 'Restore' : 'Accept'}
                          </button>
                        ) : null}
                        {mention.status !== 'rejected' ? (
                          <button
                            type="button"
                            className="button button-small button-quiet"
                            onClick={() =>
                              void changeMentionStatus(mention, 'rejected')
                            }
                          >
                            Reject
                          </button>
                        ) : null}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section className="wiki-references" aria-label="References">
              <h3>References</h3>
              {detail.references.length === 0 ? (
                <p className="hint">No references yet.</p>
              ) : (
                <ul className="wiki-rel-list">
                  {detail.references.map((reference) => {
                    const targetTitle =
                      documents.find((document) => document.id === reference.target)
                        ?.title ?? reference.target;
                    return (
                      <li key={reference.id}>
                        <div className="wiki-rel-head">
                          <span className="wiki-rel-people">
                            {reference.label.trim() === ''
                              ? targetTitle
                              : reference.label}
                          </span>
                          <span className="wiki-badge">{reference.referenceType}</span>
                        </div>
                        <p className="hint">{targetTitle}</p>
                        <button
                          type="button"
                          className="button button-small button-quiet"
                          onClick={() => void removeReference(reference)}
                          disabled={referenceBusy}
                          aria-label={`Remove reference ${reference.label || targetTitle}`}
                        >
                          Remove
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}

              <div className="wiki-ref-form">
                <h4>Add a reference</h4>
                <label className="field">
                  <span>Type</span>
                  <select
                    value={referenceType}
                    onChange={(event) => {
                      const next = event.target.value as
                        | 'document'
                        | 'url'
                        | 'note'
                        | 'passage';
                      setReferenceType(next);
                      setReferenceTarget(
                        next === 'document' ? (documents[0]?.id ?? '') : '',
                      );
                    }}
                  >
                    <option value="document">Document</option>
                    <option value="url">URL</option>
                    <option value="note">Note</option>
                    <option value="passage">Passage</option>
                  </select>
                </label>
                {referenceType === 'document' ? (
                  <label className="field">
                    <span>Document</span>
                    <select
                      value={referenceTarget}
                      onChange={(event) => setReferenceTarget(event.target.value)}
                      disabled={documents.length === 0}
                    >
                      {documents.length === 0 ? (
                        <option value="">No documents available</option>
                      ) : null}
                      {documents.map((document) => (
                        <option key={document.id} value={document.id}>
                          {document.title} · {document.docType}
                        </option>
                      ))}
                    </select>
                  </label>
                ) : (
                  <label className="field">
                    <span>Target</span>
                    <input
                      type="text"
                      value={referenceTarget}
                      onChange={(event) => setReferenceTarget(event.target.value)}
                      placeholder={
                        referenceType === 'url'
                          ? 'https://example.com/source'
                          : referenceType === 'passage'
                            ? 'Document ID and passage note'
                            : 'Note title or path'
                      }
                    />
                  </label>
                )}
                <label className="field">
                  <span>Label</span>
                  <input
                    type="text"
                    value={referenceLabel}
                    onChange={(event) => setReferenceLabel(event.target.value)}
                    placeholder="Optional display label"
                  />
                </label>
                <div className="row-actions">
                  <button
                    type="button"
                    className="button button-small"
                    onClick={() => void submitReference()}
                    disabled={referenceBusy || referenceTarget.trim() === ''}
                  >
                    Add reference
                  </button>
                </div>
              </div>
            </section>

            <section className="wiki-relations" aria-label="Relationships">
              <h3>Relationships</h3>
              {detail.relationships.length === 0 ? (
                <p className="hint">No relationships yet.</p>
              ) : (
                <ul className="wiki-rel-list">
                  {detail.relationships.map((relationship) => (
                    <li key={relationship.id}>
                      <div className="wiki-rel-head">
                        <span className="wiki-rel-people">{relationshipSummary(relationship)}</span>
                        <span className="wiki-badge">
                          {relationship.label.trim() === '' ? relationship.kind : relationship.label}
                        </span>
                      </div>
                      {relationship.description ? (
                        <p className="hint">{relationship.description}</p>
                      ) : null}
                      {relationship.startDate || relationship.endDate ? (
                        <p className="hint">
                          {relationship.startDate ?? 'Unknown start'} to{' '}
                          {relationship.endDate ?? 'open'}
                        </p>
                      ) : null}
                      {relationship.reveal &&
                      typeof relationship.reveal === 'object' &&
                      !Array.isArray(relationship.reveal) &&
                      Object.keys(relationship.reveal).length > 0 ? (
                        <p className="hint">
                          Reveal: <code>{JSON.stringify(relationship.reveal)}</code>
                        </p>
                      ) : null}
                      {relationship.canonBranchId ? (
                        <p className="hint">
                          Canon:{' '}
                          {canonBranches.find(
                            (branch) => branch.id === relationship.canonBranchId,
                          )?.name ?? 'Unknown branch'}
                        </p>
                      ) : null}
                      <button
                        type="button"
                        className="button button-small button-quiet"
                        aria-label={`Delete relationship with ${relationship.toName}`}
                        onClick={() => void deleteRelationship(relationship.id)}
                        disabled={busy}
                      >
                        Delete
                      </button>
                    </li>
                  ))}
                </ul>
              )}

              {targets.length > 0 ? (
                <div className="wiki-rel-form">
                  <h4>Add a relationship</h4>
                  <label className="field">
                    <span>Related entry</span>
                    <select value={targetId} onChange={(event) => setTargetId(event.target.value)}>
                      {targets.map((target) => (
                        <option key={target.id} value={target.id}>
                          {target.name} · {target.typeName}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="field">
                    <span>Kind</span>
                    <input
                      type="text"
                      value={relationshipKind}
                      onChange={(event) => setRelationshipKind(event.target.value)}
                      placeholder="sister, ally, founded, located in"
                    />
                  </label>
                  <label className="field">
                    <span>Label</span>
                    <input
                      type="text"
                      value={relationshipLabel}
                      onChange={(event) => setRelationshipLabel(event.target.value)}
                      placeholder="Optional display label"
                    />
                  </label>
                  <label className="field">
                    <span>Direction</span>
                    <select
                      value={relationshipDirection}
                      onChange={(event) =>
                        setRelationshipDirection(
                          event.target.value === 'bidirectional' ? 'bidirectional' : 'directed',
                        )
                      }
                    >
                      <option value="directed">Directed</option>
                      <option value="bidirectional">Two-way</option>
                    </select>
                  </label>
                  <label className="field">
                    <span>Start date</span>
                    <input
                      type="date"
                      value={relationshipStartDate}
                      onChange={(event) => setRelationshipStartDate(event.target.value)}
                    />
                  </label>
                  <label className="field">
                    <span>End date</span>
                    <input
                      type="date"
                      value={relationshipEndDate}
                      onChange={(event) => setRelationshipEndDate(event.target.value)}
                    />
                  </label>
                  <label className="field wiki-field-wide">
                    <span>Description</span>
                    <textarea
                      rows={2}
                      value={relationshipDescription}
                      onChange={(event) => setRelationshipDescription(event.target.value)}
                    />
                  </label>
                  <label className="field wiki-field-wide">
                    <span>Reveal conditions (JSON)</span>
                    <textarea
                      rows={2}
                      value={relationshipReveal}
                      onChange={(event) => setRelationshipReveal(event.target.value)}
                    />
                  </label>
                  <label className="field">
                    <span>Canon branch</span>
                    <select
                      value={relationshipCanonBranchId}
                      onChange={(event) =>
                        setRelationshipCanonBranchId(event.target.value)
                      }
                    >
                      <option value="">Inherit default</option>
                      {canonBranches.map((branch) => (
                        <option key={branch.id} value={branch.id}>
                          {branch.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <div className="row-actions">
                    <button
                      type="button"
                      className="button button-small"
                      onClick={() => void submitRelationship()}
                      disabled={busy || relationshipKind.trim() === '' || targetId === ''}
                    >
                      Add relationship
                    </button>
                  </div>
                </div>
              ) : (
                <p className="hint">Create another entry to connect this one to it.</p>
              )}
            </section>
          </article>
        ) : null}
      </section>
    </div>
  );
}
