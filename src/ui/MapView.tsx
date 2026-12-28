import {
  Fragment,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
} from 'react';
import { api } from '../platform/api';
import { exportMap, type MapExportFormat, type MapPrintLayout } from './mapExport';
import { hexGridPattern, readMapGrid, type MapGridSettings } from './mapGrid';
import type {
  EntitySummary,
  EntityType,
  MapContinuityIssue,
  MapFeatureView,
  MapMarkerView,
  MapSnapshotSummary,
  MapSummary,
  MapView as MapDocument,
  ReaderProfileView,
} from '../platform/types';

export interface MapDocumentOption {
  id: string;
  title: string;
  bookTitle: string;
}

interface MapViewProps {
  profiles: ReaderProfileView[];
  documents: MapDocumentOption[];
}

interface Point {
  x: number;
  y: number;
}

const FEATURE_PRESETS = [
  { id: 'custom', label: 'Custom', kind: null, color: '', texture: '' },
  { id: 'forest', label: 'Forest', kind: 'terrain', color: '#4f7a52', texture: 'grass' },
  { id: 'hills', label: 'Hills', kind: 'terrain', color: '#8a7a55', texture: 'hatch' },
  { id: 'water', label: 'Water', kind: 'river', color: '#3f78a8', texture: '' },
  { id: 'road', label: 'Road', kind: 'road', color: '#8f6a4b', texture: '' },
] as const;

function TexturePatternShape({ texture, color }: { texture: string; color: string }) {
  if (texture === 'grass') {
    return <path d="M1 9 L3 4 M6 9 L8 4" fill="none" stroke={color} strokeWidth="1.5" opacity="0.65" />;
  }
  if (texture === 'water') {
    return (
      <path
        d="M0 5 Q2.5 2 5 5 T10 5"
        fill="none"
        stroke={color}
        strokeWidth="1.5"
        opacity="0.65"
      />
    );
  }
  if (texture === 'hatch') {
    return <path d="M0 10 L10 0" fill="none" stroke={color} strokeWidth="1.5" opacity="0.65" />;
  }
  if (texture === 'dots') {
    return (
      <g fill={color} opacity="0.65">
        <circle cx="2" cy="2" r="1.2" />
        <circle cx="7" cy="7" r="1.2" />
      </g>
    );
  }
  return null;
}

interface SnapshotComparison {
  snapshotTitle: string;
  markersAdded: string[];
  markersRemoved: string[];
  featuresAdded: string[];
  featuresRemoved: string[];
  layersAdded: string[];
  layersRemoved: string[];
}

interface SnapshotChangeGroup {
  label: string;
  items: string[];
  sign: string;
}

function snapshotChangeGroups(diff: SnapshotComparison): SnapshotChangeGroup[] {
  return [
    { label: 'Added markers', items: diff.markersAdded, sign: '+' },
    { label: 'Removed markers', items: diff.markersRemoved, sign: '−' },
    { label: 'Added features', items: diff.featuresAdded, sign: '+' },
    { label: 'Removed features', items: diff.featuresRemoved, sign: '−' },
    { label: 'Added layers', items: diff.layersAdded, sign: '+' },
    { label: 'Removed layers', items: diff.layersRemoved, sign: '−' },
  ].filter((group) => group.items.length > 0);
}

function bytesToDataUrl(bytes: Uint8Array, mime: string): Promise<string> {
  const { promise, resolve, reject } = Promise.withResolvers<string>();
  const reader = new FileReader();
  reader.onload = () => resolve(String(reader.result));
  reader.onerror = () => reject(new Error('Unable to read the image.'));
  reader.readAsDataURL(new Blob([bytes.slice().buffer], { type: mime }));
  return promise;
}

export function MapView({ profiles, documents }: MapViewProps) {
  const [maps, setMaps] = useState<MapSummary[]>([]);
  const [mapId, setMapId] = useState('');
  const [map, setMap] = useState<MapDocument | null>(null);
  const [entities, setEntities] = useState<EntitySummary[]>([]);
  const [profileId, setProfileId] = useState('');
  const [title, setTitle] = useState('');
  const [mapTemplate, setMapTemplate] = useState('blank');
  const [parentMapId, setParentMapId] = useState('');
  const [entityId, setEntityId] = useState('');
  const [selectedMarkerId, setSelectedMarkerId] = useState('');
  const [selectedLayerId, setSelectedLayerId] = useState('');
  const [newLayerTitle, setNewLayerTitle] = useState('');
  const [snapshots, setSnapshots] = useState<MapSnapshotSummary[]>([]);
  const [snapshotTitle, setSnapshotTitle] = useState('');
  const [tool, setTool] = useState<'select' | 'terrain' | 'river' | 'road'>('select');
  const [featurePreset, setFeaturePreset] = useState('custom');
  const [draftPoints, setDraftPoints] = useState<Array<[number, number]>>([]);
  const [selectedFeatureId, setSelectedFeatureId] = useState('');
  const [featureLabel, setFeatureLabel] = useState('');
  const [featureColor, setFeatureColor] = useState('#6b8f71');
  const [featureTexture, setFeatureTexture] = useState('');
  const [featurePressure, setFeaturePressure] = useState(0.5);
  const [continuity, setContinuity] = useState<MapContinuityIssue[]>([]);
  const [checking, setChecking] = useState(false);
  const [historyVersion, setHistoryVersion] = useState(0);
  const [gridDraft, setGridDraft] = useState<MapGridSettings>({
    size: 50,
    visible: true,
    scale: 0,
    unit: 'km',
    shape: 'square',
  });
  const [markerLabel, setMarkerLabel] = useState('');
  const [markerVisibility, setMarkerVisibility] = useState('public');
  const [markerRevealChapter, setMarkerRevealChapter] = useState('');
  const [draftPosition, setDraftPosition] = useState<Point | null>(null);
  const [backgroundDataUrl, setBackgroundDataUrl] = useState<string | null>(null);
  const [entityTypes, setEntityTypes] = useState<EntityType[]>([]);
  const [newEntityTypeId, setNewEntityTypeId] = useState('');
  const [exportWidth, setExportWidth] = useState(0);
  const [exportTransparent, setExportTransparent] = useState(false);
  const [exportShowGrid, setExportShowGrid] = useState(true);
  const [exportShowScale, setExportShowScale] = useState(true);
  const [exportLegend, setExportLegend] = useState(false);
  const [exportExcludedLayerIds, setExportExcludedLayerIds] = useState<string[]>([]);
  const [exportPrintLayout, setExportPrintLayout] = useState<MapPrintLayout>('fit');
  const [snapshotDiff, setSnapshotDiff] = useState<SnapshotComparison | null>(null);
  const [snapshotPreview, setSnapshotPreview] = useState<{
    snapshotId: string;
    map: MapDocument;
  } | null>(null);
  const [busy, setBusy] = useState(false);
  const [exporting, setExporting] = useState<MapExportFormat | null>(null);
  const [error, setError] = useState<string | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const pastRef = useRef<MapDocument[]>([]);
  const futureRef = useRef<MapDocument[]>([]);
  const dragRef = useRef<{
    markerId: string;
    moved: boolean;
  } | null>(null);
  const suppressClickRef = useRef(false);
  const pointerPressureRef = useRef(0.5);

  const loadMaps = useCallback(async () => {
    try {
      const value = await api.listMaps();
      setMaps(value);
      setMapId((current) =>
        value.some((item) => item.id === current) ? current : (value[0]?.id ?? ''),
      );
    } catch (failure: unknown) {
      setError(failure instanceof Error ? failure.message : String(failure));
    }
  }, []);

  useEffect(() => {
    void loadMaps();
    void api
      .listEntities()
      .then(setEntities)
      .catch((failure: unknown) =>
        setError(failure instanceof Error ? failure.message : String(failure)),
      );
    void api
      .listEntityTypes()
      .then((types) => {
        setEntityTypes(types);
        setNewEntityTypeId((current) => current || (types[0]?.id ?? ''));
      })
      .catch((failure: unknown) =>
        setError(failure instanceof Error ? failure.message : String(failure)),
      );
  }, [loadMaps]);

  const loadMap = useCallback(async () => {
    if (!mapId) {
      setMap(null);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const value = profileId
        ? await api.readerMap(profileId, mapId)
        : await api.getMap(mapId);
      setMap(value);
      setSelectedMarkerId('');
      setSelectedFeatureId('');
      setDraftPoints([]);
      setDraftPosition(null);
    } catch (failure: unknown) {
      setError(failure instanceof Error ? failure.message : String(failure));
    } finally {
      setBusy(false);
    }
  }, [mapId, profileId]);

  useEffect(() => {
    void loadMap();
  }, [loadMap]);

  useEffect(() => {
    pastRef.current = [];
    futureRef.current = [];
    setHistoryVersion((value) => value + 1);
  }, [mapId, profileId]);

  useEffect(() => {
    setExportWidth(map?.width ?? 0);
    setExportExcludedLayerIds([]);
    setSnapshotDiff(null);
    setSnapshotPreview(null);
  }, [map?.id]);

  useEffect(() => {
    if (!mapId || profileId) {
      setSnapshots([]);
      return;
    }
    let active = true;
    void api
      .mapSnapshots(mapId)
      .then((value) => {
        if (active) {
          setSnapshots(value);
        }
      })
      .catch(() => {
        if (active) {
          setSnapshots([]);
        }
      });
    return () => {
      active = false;
    };
  }, [mapId, profileId]);

  useEffect(() => {
    let active = true;
    const path = map?.backgroundPath;
    if (!path) {
      setBackgroundDataUrl(null);
      return;
    }
    if (path.startsWith('data:')) {
      setBackgroundDataUrl(path);
      return;
    }
    void api
      .mapBackground(map!.id)
      .then(([mime, bytes]) => bytesToDataUrl(bytes, mime))
      .then((url) => {
        if (active) {
          setBackgroundDataUrl(url);
        }
      })
      .catch((failure: unknown) => {
        if (active) {
          setError(failure instanceof Error ? failure.message : String(failure));
        }
      });
    return () => {
      active = false;
    };
  }, [map]);

  useEffect(() => {
    if (!map) {
      setSelectedLayerId('');
      return;
    }
    setSelectedLayerId((current) =>
      map.layers.some((layer) => layer.id === current)
        ? current
        : (map.layers[0]?.id ?? ''),
    );
  }, [map]);

  const visibleLayerIds = useMemo(
    () => new Set((map?.layers ?? []).filter((layer) => layer.visible).map((layer) => layer.id)),
    [map?.layers],
  );
  const displayMap = useMemo(() => {
    if (!map) {
      return null;
    }
    return {
      ...map,
      layers: map.layers.filter((layer) => layer.visible),
      features: (map.features ?? []).filter(
        (feature) => !feature.layerId || visibleLayerIds.has(feature.layerId),
      ),
      markers: map.markers.filter(
        (marker) => !marker.layerId || visibleLayerIds.has(marker.layerId),
      ),
    };
  }, [map, visibleLayerIds]);
  const parentMap = map?.parentMapId
    ? maps.find((item) => item.id === map.parentMapId)
    : null;
  const childMaps = map ? maps.filter((item) => item.parentMapId === map.id) : [];
  const selectedFeature =
    map?.features?.find((feature) => feature.id === selectedFeatureId) ?? null;
  const selectedMarker =
    map?.markers.find((marker) => marker.id === selectedMarkerId) ?? null;
  const grid = useMemo(() => readMapGrid(map?.grid), [map?.grid]);
  const layerGroups = useMemo(() => {
    const groups: Array<{ key: string; name: string; layers: MapDocument['layers'] }> = [];
    for (const layer of map?.layers ?? []) {
      const name = (layer.groupName ?? '').trim();
      const previous = groups[groups.length - 1];
      if (previous && previous.name === name) {
        previous.layers.push(layer);
      } else {
        groups.push({ key: `${name}-${groups.length}`, name, layers: [layer] });
      }
    }
    return groups;
  }, [map]);
  const hexPattern = useMemo(
    () => (grid.shape === 'hex' ? hexGridPattern(grid.size) : null),
    [grid.shape, grid.size],
  );

  useEffect(() => {
    if (map) {
      setGridDraft(readMapGrid(map.grid));
    }
  }, [map]);

  async function createMap() {
    const value = title.trim();
    if (!value) {
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const created = await api.createMap({
        title: value,
        parentMapId: parentMapId || null,
        template: mapTemplate,
      });
      setTitle('');
      setMapTemplate('blank');
      setParentMapId('');
      await loadMaps();
      setMapId(created.id);
    } catch (failure: unknown) {
      setError(failure instanceof Error ? failure.message : String(failure));
    } finally {
      setBusy(false);
    }
  }

  async function runExport(format: MapExportFormat) {
    if (!map) {
      return;
    }
    setExporting(format);
    setError(null);
    try {
      const options = {
        transparent: exportTransparent,
        showGrid: exportShowGrid,
        showScale: exportShowScale,
        showLegend: exportLegend,
        excludedLayerIds: exportExcludedLayerIds,
        printLayout: exportPrintLayout,
      };
      await exportMap(displayMap ?? map, format, backgroundDataUrl ?? undefined, {
        ...options,
        ...(exportWidth > 0 ? { width: exportWidth } : {}),
      });
    } catch (failure: unknown) {
      setError(failure instanceof Error ? failure.message : String(failure));
    } finally {
      setExporting(null);
    }
  }

  async function saveGrid(next: MapGridSettings) {
    if (!map) {
      return;
    }
    pushHistory();
    setBusy(true);
    setError(null);
    try {
      setMap(await api.updateMap(map.id, { grid: next }));
    } catch (failure: unknown) {
      setError(failure instanceof Error ? failure.message : String(failure));
    } finally {
      setBusy(false);
    }
  }

  function pushHistory() {
    if (!map || profileId) {
      return;
    }
    pastRef.current = [...pastRef.current.slice(-29), structuredClone(map)];
    futureRef.current = [];
    setHistoryVersion((value) => value + 1);
  }

  async function undo() {
    const previous = pastRef.current.pop();
    if (!previous || !map) {
      return;
    }
    futureRef.current = [...futureRef.current, structuredClone(map)];
    setBusy(true);
    setError(null);
    try {
      setMap(await api.replaceMapState(map.id, previous));
      setSelectedMarkerId('');
      setSelectedFeatureId('');
    } catch (failure: unknown) {
      pastRef.current = [...pastRef.current, previous];
      setError(failure instanceof Error ? failure.message : String(failure));
    } finally {
      setBusy(false);
      setHistoryVersion((value) => value + 1);
    }
  }

  async function redo() {
    const next = futureRef.current.pop();
    if (!next || !map) {
      return;
    }
    pastRef.current = [...pastRef.current, structuredClone(map)];
    setBusy(true);
    setError(null);
    try {
      setMap(await api.replaceMapState(map.id, next));
      setSelectedMarkerId('');
      setSelectedFeatureId('');
    } catch (failure: unknown) {
      futureRef.current = [...futureRef.current, next];
      setError(failure instanceof Error ? failure.message : String(failure));
    } finally {
      setBusy(false);
      setHistoryVersion((value) => value + 1);
    }
  }

  async function checkContinuity() {
    setChecking(true);
    setError(null);
    try {
      setContinuity(await api.mapContinuity());
    } catch (failure: unknown) {
      setError(failure instanceof Error ? failure.message : String(failure));
    } finally {
      setChecking(false);
    }
  }

  async function saveSnapshot() {
    if (!map || !snapshotTitle.trim()) {
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await api.createMapSnapshot(map.id, snapshotTitle.trim());
      setSnapshotTitle('');
      setSnapshots(await api.mapSnapshots(map.id));
    } catch (failure: unknown) {
      setError(failure instanceof Error ? failure.message : String(failure));
    } finally {
      setBusy(false);
    }
  }

  async function restoreSnapshot(snapshot: MapSnapshotSummary) {
    if (!window.confirm(`Restore the map to "${snapshot.title}"? Current markers and layers are replaced.`)) {
      return;
    }
    pushHistory();
    setBusy(true);
    setError(null);
    try {
      const restored = await api.restoreMapSnapshot(snapshot.id);
      setMap(restored);
      setSnapshotDiff(null);
      setSnapshotPreview(null);
      await loadMaps();
    } catch (failure: unknown) {
      setError(failure instanceof Error ? failure.message : String(failure));
    } finally {
      setBusy(false);
    }
  }

  async function compareSnapshot(snapshot: MapSnapshotSummary) {
    if (!map) {
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const saved = await api.mapSnapshot(snapshot.id);
      setSnapshotPreview({ snapshotId: snapshot.id, map: saved });
      setSnapshotDiff({
        snapshotTitle: snapshot.title,
        markersAdded: map.markers
          .filter((marker) => !saved.markers.some((item) => item.id === marker.id))
          .map((marker) => marker.label),
        markersRemoved: saved.markers
          .filter((marker) => !map.markers.some((item) => item.id === marker.id))
          .map((marker) => marker.label),
        featuresAdded: (map.features ?? [])
          .filter(
            (feature) =>
              !(saved.features ?? []).some((item) => item.id === feature.id),
          )
          .map((feature) => feature.label),
        featuresRemoved: (saved.features ?? [])
          .filter(
            (feature) =>
              !(map.features ?? []).some((item) => item.id === feature.id),
          )
          .map((feature) => feature.label),
        layersAdded: map.layers
          .filter((layer) => !saved.layers.some((item) => item.id === layer.id))
          .map((layer) => layer.title),
        layersRemoved: saved.layers
          .filter((layer) => !map.layers.some((item) => item.id === layer.id))
          .map((layer) => layer.title),
      });
    } catch (failure: unknown) {
      setError(failure instanceof Error ? failure.message : String(failure));
    } finally {
      setBusy(false);
    }
  }

  async function restoreSnapshotLayer(snapshotId: string, layerId: string) {
    pushHistory();
    setBusy(true);
    setError(null);
    try {
      const restored = await api.restoreMapLayerFromSnapshot(snapshotId, layerId);
      setMap(restored);
      setSnapshotDiff(null);
      setSnapshotPreview(null);
      await loadMaps();
    } catch (failure: unknown) {
      setError(failure instanceof Error ? failure.message : String(failure));
    } finally {
      setBusy(false);
    }
  }

  async function deleteSnapshot(snapshot: MapSnapshotSummary) {
    if (!window.confirm(`Delete the snapshot "${snapshot.title}"?`)) {
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await api.deleteMapSnapshot(snapshot.id);
      if (map) {
        setSnapshots(await api.mapSnapshots(map.id));
      }
    } catch (failure: unknown) {
      setError(failure instanceof Error ? failure.message : String(failure));
    } finally {
      setBusy(false);
    }
  }

  async function addLayer() {
    if (!map || !newLayerTitle.trim()) {
      return;
    }
    pushHistory();
    setBusy(true);
    setError(null);
    try {
      await api.createMapLayer(map.id, newLayerTitle.trim());
      setNewLayerTitle('');
      await loadMap();
    } catch (failure: unknown) {
      setError(failure instanceof Error ? failure.message : String(failure));
    } finally {
      setBusy(false);
    }
  }

  async function toggleLayer(layerId: string, visible: boolean) {
    pushHistory();
    setBusy(true);
    setError(null);
    try {
      await api.updateMapLayer(layerId, null, visible);
      await loadMap();
    } catch (failure: unknown) {
      setError(failure instanceof Error ? failure.message : String(failure));
    } finally {
      setBusy(false);
    }
  }

  async function setLayerOpacity(layerId: string, opacity: number) {
    pushHistory();
    setBusy(true);
    setError(null);
    try {
      await api.setMapLayerProperties(layerId, Math.min(1, Math.max(0, opacity)), null);
      await loadMap();
    } catch (failure: unknown) {
      setError(failure instanceof Error ? failure.message : String(failure));
    } finally {
      setBusy(false);
    }
  }

  async function setLayerBlendMode(layerId: string, blendMode: string) {
    pushHistory();
    setBusy(true);
    setError(null);
    try {
      await api.setMapLayerAppearance(layerId, blendMode, null);
      await loadMap();
    } catch (failure: unknown) {
      setError(failure instanceof Error ? failure.message : String(failure));
    } finally {
      setBusy(false);
    }
  }

  async function setLayerGroupName(layerId: string, groupName: string) {
    pushHistory();
    setBusy(true);
    setError(null);
    try {
      await api.setMapLayerAppearance(layerId, null, groupName);
      await loadMap();
    } catch (failure: unknown) {
      setError(failure instanceof Error ? failure.message : String(failure));
    } finally {
      setBusy(false);
    }
  }

  async function toggleLayerGroup(groupName: string, visible: boolean) {
    if (!map) {
      return;
    }
    pushHistory();
    setBusy(true);
    setError(null);
    try {
      for (const layer of map.layers) {
        if ((layer.groupName ?? '').trim() === groupName) {
          await api.updateMapLayer(layer.id, null, visible);
        }
      }
      await loadMap();
    } catch (failure: unknown) {
      setError(failure instanceof Error ? failure.message : String(failure));
    } finally {
      setBusy(false);
    }
  }

  async function toggleLayerLock(layerId: string, locked: boolean) {
    pushHistory();
    setBusy(true);
    setError(null);
    try {
      await api.setMapLayerProperties(layerId, null, locked);
      await loadMap();
    } catch (failure: unknown) {
      setError(failure instanceof Error ? failure.message : String(failure));
    } finally {
      setBusy(false);
    }
  }

  async function moveLayer(layerId: string, delta: number) {
    pushHistory();
    setBusy(true);
    setError(null);
    try {
      await api.moveMapLayer(layerId, delta);
      await loadMap();
    } catch (failure: unknown) {
      setError(failure instanceof Error ? failure.message : String(failure));
    } finally {
      setBusy(false);
    }
  }

  async function duplicateLayer(layerId: string) {
    pushHistory();
    setBusy(true);
    setError(null);
    try {
      await api.duplicateMapLayer(layerId);
      await loadMap();
    } catch (failure: unknown) {
      setError(failure instanceof Error ? failure.message : String(failure));
    } finally {
      setBusy(false);
    }
  }

  async function renameLayer(layerId: string, current: string) {
    const title = window.prompt('Layer name', current);
    if (title === null || !title.trim() || title === current) {
      return;
    }
    pushHistory();
    setBusy(true);
    setError(null);
    try {
      await api.updateMapLayer(layerId, title.trim(), null);
      await loadMap();
    } catch (failure: unknown) {
      setError(failure instanceof Error ? failure.message : String(failure));
    } finally {
      setBusy(false);
    }
  }

  async function removeLayer(layerId: string, title: string) {
    if (!window.confirm(`Delete layer "${title}"? Markers on it become unlayered.`)) {
      return;
    }
    pushHistory();
    setBusy(true);
    setError(null);
    try {
      await api.deleteMapLayer(layerId);
      await loadMap();
    } catch (failure: unknown) {
      setError(failure instanceof Error ? failure.message : String(failure));
    } finally {
      setBusy(false);
    }
  }

  async function uploadBackground(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!map || !file) {
      return;
    }
    pushHistory();
    setBusy(true);
    setError(null);
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const updated = await api.setMapBackground(map.id, file.name, bytes);
      setMap(updated);
    } catch (failure: unknown) {
      setError(failure instanceof Error ? failure.message : String(failure));
    } finally {
      setBusy(false);
    }
  }

  async function clearBackground() {
    if (!map) {
      return;
    }
    pushHistory();
    setBusy(true);
    setError(null);
    try {
      setMap(await api.clearMapBackground(map.id));
    } catch (failure: unknown) {
      setError(failure instanceof Error ? failure.message : String(failure));
    } finally {
      setBusy(false);
    }
  }

  async function deleteMap() {
    if (!map || !window.confirm(`Delete the map "${map.title}" and all its markers?`)) {
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await api.deleteMap(map.id);
      setMapId('');
      setMap(null);
      await loadMaps();
    } catch (failure: unknown) {
      setError(failure instanceof Error ? failure.message : String(failure));
    } finally {
      setBusy(false);
    }
  }

  function toSvg(event: { clientX: number; clientY: number }): Point {
    const svg = svgRef.current;
    if (!svg) {
      return { x: 0, y: 0 };
    }
    const point = svg.createSVGPoint();
    point.x = event.clientX;
    point.y = event.clientY;
    const matrix = svg.getScreenCTM()?.inverse();
    if (!matrix) {
      return { x: 0, y: 0 };
    }
    const local = point.matrixTransform(matrix);
    return {
      x: Math.max(0, Math.min(map?.width ?? 0, local.x)),
      y: Math.max(0, Math.min(map?.height ?? 0, local.y)),
    };
  }

  function chooseFeature(feature: MapFeatureView) {
    setSelectedFeatureId(feature.id);
    setSelectedMarkerId('');
    setFeatureLabel(feature.label);
    setFeatureColor(feature.color);
    setFeatureTexture(feature.texture ?? '');
    setFeaturePressure(feature.pressure ?? 0.5);
    setSelectedLayerId(feature.layerId ?? '');
  }

  function addFeaturePoint(event: React.MouseEvent<SVGSVGElement>) {
    if (!map || profileId || tool === 'select') {
      return;
    }
    const point = toSvg(event);
    const measured = Math.min(1, Math.max(0, pointerPressureRef.current));
    pointerPressureRef.current = 0.5;
    setFeaturePressure((current) =>
      draftPoints.length === 0
        ? measured
        : (current * draftPoints.length + measured) / (draftPoints.length + 1),
    );
    setDraftPoints((current) => [...current, [point.x, point.y]]);
  }

  async function finishFeature() {
    if (!map || tool === 'select') {
      return;
    }
    const minimum = tool === 'terrain' ? 3 : 2;
    if (draftPoints.length < minimum) {
      setError(`Add at least ${minimum} points for this feature.`);
      return;
    }
    pushHistory();
    setBusy(true);
    setError(null);
    try {
      await api.createMapFeature({
        mapId: map.id,
        layerId: selectedLayerId || null,
        kind: tool,
        points: draftPoints,
        color: featureColor,
        texture: tool === 'terrain' ? featureTexture : '',
        pressure: featurePressure,
      });
      setDraftPoints([]);
      setTool('select');
      await loadMap();
    } catch (failure: unknown) {
      setError(failure instanceof Error ? failure.message : String(failure));
    } finally {
      setBusy(false);
    }
  }

  async function saveFeature() {
    if (!selectedFeature) {
      return;
    }
    pushHistory();
    setBusy(true);
    setError(null);
    try {
      await api.updateMapFeature(selectedFeature.id, {
        label: featureLabel,
        color: featureColor,
        layerId: selectedLayerId || null,
        texture: selectedFeature.kind === 'terrain' ? featureTexture : '',
        pressure: featurePressure,
      });
      await loadMap();
    } catch (failure: unknown) {
      setError(failure instanceof Error ? failure.message : String(failure));
    } finally {
      setBusy(false);
    }
  }

  async function deleteFeature() {
    if (!selectedFeature || !window.confirm(`Delete the feature "${selectedFeature.label}"?`)) {
      return;
    }
    pushHistory();
    setBusy(true);
    setError(null);
    try {
      await api.deleteMapFeature(selectedFeature.id);
      await loadMap();
    } catch (failure: unknown) {
      setError(failure instanceof Error ? failure.message : String(failure));
    } finally {
      setBusy(false);
    }
  }

  async function addMarker(event: React.MouseEvent<SVGSVGElement>) {
    if (!map || profileId || tool !== 'select' || suppressClickRef.current) {
      suppressClickRef.current = false;
      return;
    }
    const point = toSvg(event);
    pushHistory();
    setBusy(true);
    setError(null);
    try {
      await api.createMapMarker({
        mapId: map.id,
        layerId: selectedLayerId || null,
        entityId: entityId || null,
        x: point.x,
        y: point.y,
        visibility: 'public',
      });
      await loadMap();
    } catch (failure: unknown) {
      setError(failure instanceof Error ? failure.message : String(failure));
    } finally {
      setBusy(false);
    }
  }

  function startDrag(event: React.PointerEvent<SVGCircleElement>, marker: MapMarkerView) {
    if (profileId) {
      return;
    }
    if (marker.layerId && map?.layers.find((layer) => layer.id === marker.layerId)?.locked) {
      return;
    }
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    dragRef.current = { markerId: marker.id, moved: false };
    setSelectedMarkerId(marker.id);
    setMarkerLabel(marker.label);
    setSelectedLayerId(marker.layerId ?? '');
    setMarkerVisibility(marker.visibility);
    setMarkerRevealChapter(revealChapter(marker));
    setDraftPosition({ x: marker.x, y: marker.y });
  }

  function moveDrag(event: React.PointerEvent<SVGCircleElement>) {
    if (!dragRef.current || !map) {
      return;
    }
    const point = toSvg(event);
    dragRef.current.moved = true;
    setDraftPosition(point);
  }

  async function endDrag() {
    const drag = dragRef.current;
    dragRef.current = null;
    if (!drag || !drag.moved || !draftPosition || !map) {
      return;
    }
    suppressClickRef.current = true;
    pushHistory();
    setBusy(true);
    setError(null);
    try {
      await api.updateMapMarker(drag.markerId, {
        x: draftPosition.x,
        y: draftPosition.y,
      });
      await loadMap();
    } catch (failure: unknown) {
      setError(failure instanceof Error ? failure.message : String(failure));
    } finally {
      setBusy(false);
    }
  }

  function chooseMarker(marker: MapMarkerView) {
    setSelectedMarkerId(marker.id);
    setMarkerLabel(marker.label);
    setSelectedLayerId(marker.layerId ?? '');
    setMarkerVisibility(marker.visibility);
    setMarkerRevealChapter(revealChapter(marker));
    setDraftPosition({ x: marker.x, y: marker.y });
  }

  function revealChapter(marker: MapMarkerView): string {
    const reveal = marker.reveal;
    if (reveal && typeof reveal === 'object' && 'chapter' in reveal) {
      return String(reveal.chapter);
    }
    return '';
  }

  async function saveMarker() {
    if (!selectedMarker) {
      return;
    }
    pushHistory();
    setBusy(true);
    setError(null);
    try {
      await api.updateMapMarker(selectedMarker.id, {
        label: markerLabel,
        layerId: selectedLayerId || null,
        visibility: markerVisibility,
        reveal:
          markerVisibility === 'progression_locked' || markerVisibility === 'custom'
            ? markerRevealChapter
              ? { chapter: markerRevealChapter }
              : {}
            : {},
      });
      await loadMap();
    } catch (failure: unknown) {
      setError(failure instanceof Error ? failure.message : String(failure));
    } finally {
      setBusy(false);
    }
  }

  async function createEntityFromMarker() {
    if (!map || !selectedMarker || !newEntityTypeId) {
      return;
    }
    const name = markerLabel.trim() || selectedMarker.label;
    if (!name) {
      return;
    }
    pushHistory();
    setBusy(true);
    setError(null);
    try {
      const created = await api.createEntity({
        typeId: newEntityTypeId,
        name,
        visibility: selectedMarker.visibility,
      });
      await api.updateMapMarker(selectedMarker.id, { entityId: created.id });
      setEntityId(created.id);
      setMap(await api.getMap(map.id));
      setEntities(await api.listEntities());
    } catch (failure: unknown) {
      setError(failure instanceof Error ? failure.message : String(failure));
    } finally {
      setBusy(false);
    }
  }

  async function unlinkMarkerEntity() {
    if (!map || !selectedMarker) {
      return;
    }
    pushHistory();
    setBusy(true);
    setError(null);
    try {
      await api.updateMapMarker(selectedMarker.id, { entityId: '' });
      setEntityId('');
      setMap(await api.getMap(map.id));
    } catch (failure: unknown) {
      setError(failure instanceof Error ? failure.message : String(failure));
    } finally {
      setBusy(false);
    }
  }

  async function deleteMarker() {
    if (!selectedMarker || !window.confirm(`Delete the marker "${selectedMarker.label}"?`)) {
      return;
    }
    pushHistory();
    setBusy(true);
    setError(null);
    try {
      await api.deleteMapMarker(selectedMarker.id);
      await loadMap();
    } catch (failure: unknown) {
      setError(failure instanceof Error ? failure.message : String(failure));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="map-shell" aria-label="Maps">
      <header className="map-toolbar" data-history={historyVersion}>
        <label>
          Map
          <select value={mapId} onChange={(event) => setMapId(event.target.value)}>
            <option value="">No map selected</option>
            {maps.map((item) => (
              <option key={item.id} value={item.id}>
                {item.title}
              </option>
            ))}
          </select>
        </label>
        {parentMap ? (
          <button
            type="button"
            className="button button-small"
            onClick={() => setMapId(parentMap.id)}
          >
            Parent: {parentMap.title}
          </button>
        ) : null}
        {childMaps.length > 0 ? (
          <label>
            Child map
            <select
              value=""
              onChange={(event) => {
                if (event.target.value) {
                  setMapId(event.target.value);
                }
              }}
            >
              <option value="">Choose child</option>
              {childMaps.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.title}
                </option>
              ))}
            </select>
          </label>
        ) : null}
        <label>
          Viewer
          <select value={profileId} onChange={(event) => setProfileId(event.target.value)}>
            <option value="">Author view</option>
            {profiles.map((profile) => (
              <option key={profile.id} value={profile.id}>
                Reader: {profile.name}
              </option>
            ))}
          </select>
        </label>
        {!profileId ? (
          <>
            <label>
              Tool
              <select
                value={tool}
                onChange={(event) => {
                  const value = event.target.value as 'select' | 'terrain' | 'river' | 'road';
                  setTool(value);
                  setFeaturePreset('custom');
                  setDraftPoints([]);
                }}
              >
                <option value="select">Select</option>
                <option value="terrain">Terrain</option>
                <option value="river">River</option>
                <option value="road">Road</option>
              </select>
            </label>
            <label>
              Terrain preset
              <select
                value={featurePreset}
                onChange={(event) => {
                  const preset = FEATURE_PRESETS.find((item) => item.id === event.target.value);
                  setFeaturePreset(event.target.value);
                  if (preset?.kind) {
                    setTool(preset.kind);
                    setFeatureColor(preset.color);
                    setFeatureTexture(preset.texture);
                    setFeaturePressure(0.5);
                    setDraftPoints([]);
                  }
                }}
              >
                {FEATURE_PRESETS.map((preset) => (
                  <option key={preset.id} value={preset.id}>
                    {preset.label}
                  </option>
                ))}
              </select>
            </label>
            {tool === 'terrain' ? (
              <label>
                Texture
                <select
                  value={featureTexture}
                  onChange={(event) => setFeatureTexture(event.target.value)}
                >
                  <option value="">None</option>
                  <option value="grass">Grass</option>
                  <option value="water">Water</option>
                  <option value="hatch">Hatch</option>
                  <option value="dots">Dots</option>
                </select>
              </label>
            ) : null}
            {tool !== 'select' ? (
              <>
                <span className="hint">{draftPoints.length} points</span>
                <button type="button" className="button button-small" onClick={() => void finishFeature()}>
                  Finish feature
                </button>
                <button
                  type="button"
                  className="button button-small"
                  onClick={() => setDraftPoints((current) => current.slice(0, -1))}
                  disabled={draftPoints.length === 0}
                >
                  Undo point
                </button>
                <button type="button" className="button button-small" onClick={() => setDraftPoints([])}>
                  Cancel
                </button>
              </>
            ) : null}
            <label>
              Grid
              <input
                type="number"
                min={10}
                value={gridDraft.size}
                onChange={(event) =>
                  setGridDraft((current) => ({ ...current, size: Number(event.target.value) }))
                }
                onBlur={() => void saveGrid({ ...gridDraft, size: Math.max(10, gridDraft.size) })}
              />
            </label>
            <label>
              Grid type
              <select
                value={gridDraft.shape}
                onChange={(event) => {
                  const next = {
                    ...gridDraft,
                    shape: event.target.value as MapGridSettings['shape'],
                  };
                  setGridDraft(next);
                  void saveGrid(next);
                }}
              >
                <option value="square">Square</option>
                <option value="hex">Hex</option>
              </select>
            </label>
            <label>
              Scale
              <input
                type="number"
                min={0}
                step="any"
                value={gridDraft.scale}
                onChange={(event) =>
                  setGridDraft((current) => ({ ...current, scale: Number(event.target.value) }))
                }
                onBlur={() => void saveGrid(gridDraft)}
              />
            </label>
            <label>
              Unit
              <input
                value={gridDraft.unit}
                onChange={(event) =>
                  setGridDraft((current) => ({ ...current, unit: event.target.value }))
                }
                onBlur={() => void saveGrid(gridDraft)}
              />
            </label>
            <label className="graph-check">
              <input
                type="checkbox"
                checked={gridDraft.visible}
                onChange={(event) => {
                  const next = { ...gridDraft, visible: event.target.checked };
                  setGridDraft(next);
                  void saveGrid(next);
                }}
              />
              Grid
            </label>
          </>
        ) : null}
        {!profileId ? (
          <>
            <label>
              Parent map
              <select
                value={parentMapId}
                onChange={(event) => setParentMapId(event.target.value)}
              >
                <option value="">Top-level map</option>
                {maps.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.title}
                  </option>
                ))}
              </select>
            </label>
            <label>
              New map
              <input
                value={title}
                onChange={(event) => setTitle(event.target.value)}
                placeholder="Map title"
              />
            </label>
            <label>
              Map template
              <select
                value={mapTemplate}
                onChange={(event) => setMapTemplate(event.target.value)}
              >
                <option value="blank">Blank</option>
                <option value="regional">Regional</option>
                <option value="city">City</option>
                <option value="dungeon">Dungeon</option>
              </select>
            </label>
            <button type="button" className="button button-small" onClick={() => void createMap()}>
              Create map
            </button>
            <label>
              Link entity
              <select value={entityId} onChange={(event) => setEntityId(event.target.value)}>
                <option value="">Unlinked marker</option>
                {entities.map((entity) => (
                  <option key={entity.id} value={entity.id}>
                    {entity.name} · {entity.typeName}
                  </option>
                ))}
              </select>
            </label>
            <button
              type="button"
              className="button button-small button-danger"
              onClick={() => void deleteMap()}
              disabled={!map}
            >
              Delete map
            </button>
            <label>
              Background
              <input type="file" accept="image/png,image/jpeg,image/webp,image/gif" onChange={(event) => void uploadBackground(event)} disabled={!map || busy} />
            </label>
            {map?.backgroundPath ? (
              <button type="button" className="button button-small" onClick={() => void clearBackground()}>
                Clear background
              </button>
            ) : null}
            <label>
              Snapshot
              <input
                value={snapshotTitle}
                onChange={(event) => setSnapshotTitle(event.target.value)}
                placeholder="Snapshot title"
                disabled={!map}
              />
            </label>
            <button
              type="button"
              className="button button-small"
              onClick={() => void saveSnapshot()}
              disabled={!map || !snapshotTitle.trim()}
            >
              Save snapshot
            </button>
            <button
              type="button"
              className="button button-small"
              onClick={() => void checkContinuity()}
              disabled={checking}
            >
              {checking ? 'Checking…' : 'Check continuity'}
            </button>
            <button
              type="button"
              className="button button-small"
              onClick={() => void undo()}
              disabled={busy || pastRef.current.length === 0}
            >
              Undo
            </button>
            <button
              type="button"
              className="button button-small"
              onClick={() => void redo()}
              disabled={busy || futureRef.current.length === 0}
            >
              Redo
            </button>
          </>
        ) : null}
        <span className="hint">
          {map ? `${displayMap?.features.length ?? 0} features · ${displayMap?.markers.length ?? 0} markers · click the canvas to place one` : ''}
        </span>
        {map ? (
          <details className="map-export-options">
            <summary>Export options</summary>
            <label>
              Export width
              <input
                type="number"
                min={64}
                max={4096}
                value={exportWidth > 0 ? exportWidth : Math.round(map.width)}
                onChange={(event) => setExportWidth(Number(event.target.value))}
              />
            </label>
            <label className="graph-check">
              <input
                type="checkbox"
                checked={exportTransparent}
                onChange={(event) => setExportTransparent(event.target.checked)}
              />
              Transparent PNG/SVG
            </label>
            <label className="graph-check">
              <input
                type="checkbox"
                checked={exportShowGrid}
                onChange={(event) => setExportShowGrid(event.target.checked)}
              />
              Include grid
            </label>
            <label className="graph-check">
              <input
                type="checkbox"
                checked={exportShowScale}
                onChange={(event) => setExportShowScale(event.target.checked)}
              />
              Include distance bar
            </label>
            <label className="graph-check">
              <input
                type="checkbox"
                checked={exportLegend}
                onChange={(event) => setExportLegend(event.target.checked)}
              />
              Include legend
            </label>
            <label>
              PDF page layout
              <select
                value={exportPrintLayout}
                onChange={(event) =>
                  setExportPrintLayout(event.target.value as MapPrintLayout)
                }
              >
                <option value="fit">Fit image</option>
                <option value="a4">A4 landscape</option>
                <option value="letter">Letter landscape</option>
              </select>
            </label>
            {map.layers.some((layer) => layer.visible) ? (
              <fieldset className="map-export-layers">
                <legend>Export layers</legend>
                {map.layers
                  .filter((layer) => layer.visible)
                  .map((layer) => (
                    <label key={layer.id} className="graph-check">
                      <input
                        type="checkbox"
                        aria-label={`Export layer ${layer.title}`}
                        checked={!exportExcludedLayerIds.includes(layer.id)}
                        onChange={(event) =>
                          setExportExcludedLayerIds((current) =>
                            event.target.checked
                              ? current.filter((id) => id !== layer.id)
                              : [...current, layer.id],
                          )
                        }
                      />
                      {layer.title}
                    </label>
                  ))}
              </fieldset>
            ) : null}
          </details>
        ) : null}
        {map
          ? (['svg', 'png', 'jpeg', 'pdf'] as MapExportFormat[]).map((format) => (
              <button
                key={format}
                type="button"
                className="button button-small"
                onClick={() => void runExport(format)}
                disabled={exporting !== null}
              >
                {exporting === format ? 'Exporting…' : `Export ${format.toUpperCase()}`}
              </button>
            ))
          : null}
      </header>
      {error ? <p className="form-error">{error}</p> : null}
      {busy ? <p className="hint">Working…</p> : null}
      {map && !profileId ? (
        <div className="map-layers" aria-label="Map layers">
          {layerGroups.map((group) => {
            const rows = group.layers.map((layer) => {
              const index = map.layers.findIndex((item) => item.id === layer.id);
              return (
            <div
              key={layer.id}
              className={`map-layer ${layer.visible ? '' : 'is-hidden'} ${layer.locked ? 'is-locked' : ''}`}
            >
              <input
                type="checkbox"
                checked={layer.visible}
                aria-label={`Show ${layer.title}`}
                onChange={(event) => void toggleLayer(layer.id, event.target.checked)}
              />
              <button
                type="button"
                className="map-layer-name"
                onClick={() => setSelectedLayerId(layer.id)}
                onDoubleClick={() => void renameLayer(layer.id, layer.title)}
                title="Double click to rename"
              >
                {layer.title}
              </button>
              <label className="map-layer-opacity">
                <span>Opacity</span>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={Math.round(layer.opacity * 100)}
                  aria-label={`Opacity for ${layer.title}`}
                  onChange={(event) =>
                    void setLayerOpacity(layer.id, Number(event.target.value) / 100)
                  }
                />
              </label>
              <label className="map-layer-blend">
                <span>Blend</span>
                <select
                  value={layer.blendMode ?? 'normal'}
                  aria-label={`Blend mode for ${layer.title}`}
                  onChange={(event) => void setLayerBlendMode(layer.id, event.target.value)}
                >
                  <option value="normal">Normal</option>
                  <option value="multiply">Multiply</option>
                  <option value="screen">Screen</option>
                  <option value="overlay">Overlay</option>
                  <option value="darken">Darken</option>
                  <option value="lighten">Lighten</option>
                </select>
              </label>
              <label className="map-layer-group">
                <span>Group</span>
                <input
                  defaultValue={layer.groupName ?? ''}
                  placeholder="Ungrouped"
                  aria-label={`Group for ${layer.title}`}
                  onBlur={(event) => {
                    const next = event.target.value.trim();
                    if (next !== (layer.groupName ?? '')) {
                      void setLayerGroupName(layer.id, next);
                    }
                  }}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') {
                      event.currentTarget.blur();
                    }
                  }}
                />
              </label>
              <label className="map-layer-lock">
                <input
                  type="checkbox"
                  checked={layer.locked}
                  aria-label={`Lock ${layer.title}`}
                  onChange={(event) => void toggleLayerLock(layer.id, event.target.checked)}
                />
                <span>Lock</span>
              </label>
              <button
                type="button"
                className="button button-small button-quiet"
                aria-label={`Move ${layer.title} up`}
                disabled={index === 0}
                onClick={() => void moveLayer(layer.id, -1)}
              >
                ↑
              </button>
              <button
                type="button"
                className="button button-small button-quiet"
                aria-label={`Move ${layer.title} down`}
                disabled={index === map.layers.length - 1}
                onClick={() => void moveLayer(layer.id, 1)}
              >
                ↓
              </button>
              <button
                type="button"
                className="button button-small button-quiet"
                aria-label={`Duplicate layer ${layer.title}`}
                onClick={() => void duplicateLayer(layer.id)}
              >
                Copy
              </button>
              <button
                type="button"
                className="button button-small button-quiet"
                aria-label={`Delete layer ${layer.title}`}
                onClick={() => void removeLayer(layer.id, layer.title)}
              >
                ×
              </button>
            </div>
              );
            });
            if (!group.name) {
              return <Fragment key={group.key}>{rows}</Fragment>;
            }
            return (
              <div
                key={group.key}
                className="map-layer-group"
                role="group"
                aria-label={`Layer group ${group.name}`}
              >
                <label className="map-layer-group-heading">
                  <input
                    type="checkbox"
                    checked={group.layers.every((layer) => layer.visible)}
                    aria-label={`Show group ${group.name}`}
                    onChange={(event) =>
                      void toggleLayerGroup(group.name, event.target.checked)
                    }
                  />
                  <span>{group.name}</span>
                </label>
                {rows}
              </div>
            );
          })}
          <input
            value={newLayerTitle}
            onChange={(event) => setNewLayerTitle(event.target.value)}
            placeholder="New layer"
            aria-label="New layer"
          />
          <button type="button" className="button button-small" onClick={() => void addLayer()}>
            Add layer
          </button>
        </div>
      ) : null}
      {map && !profileId && snapshots.length > 0 ? (
        <div className="map-snapshots" aria-label="Map snapshots">
          {snapshots.map((snapshot) => (
            <div key={snapshot.id} className="map-snapshot">
              <strong>{snapshot.title}</strong>
              <span>
                {snapshot.markerCount} markers · {new Date(snapshot.createdAt).toLocaleString()}
              </span>
              <button
                type="button"
                className="button button-small"
                onClick={() => void compareSnapshot(snapshot)}
              >
                Compare
              </button>
              <button
                type="button"
                className="button button-small"
                onClick={() => void restoreSnapshot(snapshot)}
              >
                Restore
              </button>
              <button
                type="button"
                className="button button-small button-quiet"
                aria-label={`Delete snapshot ${snapshot.title}`}
                onClick={() => void deleteSnapshot(snapshot)}
              >
                ×
              </button>
            </div>
          ))}
        </div>
      ) : null}
      {snapshotDiff && !profileId ? (
        <section className="map-snapshot-diff" aria-label="Snapshot comparison">
          <div className="map-snapshot-diff-head">
            <strong>Compared with {snapshotDiff.snapshotTitle}</strong>
            <button
              type="button"
              className="button button-small button-quiet"
              onClick={() => setSnapshotDiff(null)}
            >
              Close comparison
            </button>
          </div>
          {snapshotChangeGroups(snapshotDiff).length === 0 ? (
            <p className="hint">No differences from the current map.</p>
          ) : (
            <ul>
              {snapshotChangeGroups(snapshotDiff).map((group) => (
                <li key={group.label}>
                  <strong>{group.label}</strong>
                  {group.items.map((item) => (
                    <span key={item} className="map-snapshot-change">
                      {group.sign} {item}
                    </span>
                  ))}
                </li>
              ))}
            </ul>
          )}
          {snapshotPreview ? (
            <div className="map-snapshot-layer-restore">
              <strong>Restore a layer from this snapshot</strong>
              {snapshotPreview.map.layers.length === 0 ? (
                <span className="hint">The snapshot has no layers.</span>
              ) : (
                snapshotPreview.map.layers.map((layer) => (
                  <button
                    key={layer.id}
                    type="button"
                    className="button button-small"
                    aria-label={`Restore layer ${layer.title}`}
                    onClick={() =>
                      void restoreSnapshotLayer(snapshotPreview.snapshotId, layer.id)
                    }
                    disabled={busy}
                  >
                    Restore {layer.title}
                  </button>
                ))
              )}
            </div>
          ) : null}
        </section>
      ) : null}
      {!profileId && continuity.length > 0 ? (
        <section className="map-continuity" aria-label="Map continuity">
          <strong>Continuity</strong>
          <ul>
            {continuity.map((issue) => (
              <li key={issue.id} className={`map-issue is-${issue.severity}`}>
                <span>{issue.severity}</span> {issue.message}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {!displayMap ? (
        <p className="hint">Create a map to place markers.</p>
      ) : (
        <div className="map-canvas">
          <svg
            ref={svgRef}
            viewBox={`0 0 ${displayMap.width} ${displayMap.height}`}
            role="img"
            aria-label={`Map ${displayMap.title}`}
            onPointerDown={(event) => {
              if (tool === 'select' || profileId) {
                return;
              }
              pointerPressureRef.current =
                event.pressure > 0 ? Math.min(1, event.pressure) : 0.5;
            }}
            onClick={(event) => {
              if (profileId) {
                return;
              }
              if (tool === 'select') {
                void addMarker(event);
              } else {
                addFeaturePoint(event);
              }
            }}
          >
            <defs>
              {hexPattern ? (
                <pattern
                  id="map-grid"
                  width={hexPattern.width}
                  height={hexPattern.height}
                  patternUnits="userSpaceOnUse"
                >
                  <path
                    d={hexPattern.path}
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1"
                    opacity="0.25"
                  />
                </pattern>
              ) : (
                <pattern
                  id="map-grid"
                  width={grid.size}
                  height={grid.size}
                  patternUnits="userSpaceOnUse"
                >
                  <path
                    d={`M ${grid.size} 0 L 0 0 0 ${grid.size}`}
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1"
                    opacity="0.25"
                  />
                </pattern>
              )}
              {displayMap.features
                .filter((feature) => feature.kind === 'terrain' && feature.texture)
                .map((feature) => (
                  <pattern
                    key={feature.id}
                    id={`map-texture-${feature.id}`}
                    width="10"
                    height="10"
                    patternUnits="userSpaceOnUse"
                  >
                    <rect width="10" height="10" fill={feature.color} fillOpacity="0.22" />
                    <TexturePatternShape
                      texture={feature.texture ?? ''}
                      color={feature.color}
                    />
                  </pattern>
                ))}
            </defs>
            <rect width={displayMap.width} height={displayMap.height} className="map-surface" />
            {backgroundDataUrl ? (
              <image
                href={backgroundDataUrl}
                width={displayMap.width}
                height={displayMap.height}
                preserveAspectRatio="none"
                pointerEvents="none"
              />
            ) : null}
            {grid.visible ? (
              <rect width={displayMap.width} height={displayMap.height} fill="url(#map-grid)" />
            ) : null}
            {displayMap.features.map((feature) => {
              const points = feature.points.map(([x, y]) => `${x},${y}`).join(' ');
              const layer = feature.layerId
                ? displayMap.layers.find((item) => item.id === feature.layerId)
                : undefined;
              return (
                <g
                  key={feature.id}
                  opacity={layer?.opacity ?? 1}
                  style={{
                    mixBlendMode: (layer?.blendMode ?? 'normal') as CSSProperties['mixBlendMode'],
                  }}
                  className={`map-feature ${selectedFeatureId === feature.id ? 'is-selected' : ''}`}
                  onClick={(event) => {
                    event.stopPropagation();
                    chooseFeature(feature);
                  }}
                >
                  <title>{feature.label}</title>
                  {feature.kind === 'terrain' ? (
                    <polygon
                      points={points}
                      fill={
                        feature.texture
                          ? `url(#map-texture-${feature.id})`
                          : feature.color
                      }
                      fillOpacity={feature.texture ? 1 : 0.38}
                      stroke={feature.color}
                      strokeWidth={3 * (0.5 + (feature.pressure ?? 0.5))}
                    />
                  ) : (
                    <>
                      <polyline
                        points={points}
                        fill="none"
                        stroke="transparent"
                        strokeWidth={24}
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                      <polyline
                        points={points}
                        fill="none"
                        stroke={feature.color}
                        strokeWidth={
                          (feature.kind === 'river' ? 8 : 4) *
                          (0.5 + (feature.pressure ?? 0.5))
                        }
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    </>
                  )}
                </g>
              );
            })}
            {draftPoints.length > 0 ? (
              <polyline
                className="map-draft"
                points={draftPoints.map(([x, y]) => `${x},${y}`).join(' ')}
                fill={tool === 'terrain' ? 'rgba(107,143,113,0.3)' : 'none'}
                stroke={featureColor}
                strokeWidth={(tool === 'river' ? 8 : 3) * (0.5 + featurePressure)}
              />
            ) : null}
            {grid.scale > 0 ? (
              <g className="map-scale-bar" transform={`translate(28 ${displayMap.height - 36})`}>
                <rect x={-12} y={-40} width={Math.max(grid.size + 24, 140)} height={58} rx={6} />
                <text x={0} y={-20}>
                  {grid.scale} {grid.unit}
                </text>
                <line x1={0} y1={0} x2={grid.size} y2={0} />
                <line x1={0} y1={-6} x2={0} y2={6} />
                <line x1={grid.size} y1={-6} x2={grid.size} y2={6} />
              </g>
            ) : null}
            {displayMap.markers.map((marker) => {
              const point =
                dragRef.current?.markerId === marker.id && draftPosition
                  ? draftPosition
                  : { x: marker.x, y: marker.y };
              const layer = marker.layerId
                ? displayMap.layers.find((item) => item.id === marker.layerId)
                : undefined;
              return (
                <g
                  key={marker.id}
                  opacity={layer?.opacity ?? 1}
                  style={{
                    mixBlendMode: (layer?.blendMode ?? 'normal') as CSSProperties['mixBlendMode'],
                  }}
                  className={`map-marker ${selectedMarkerId === marker.id ? 'is-selected' : ''}`}
                  onClick={(event) => {
                    event.stopPropagation();
                    chooseMarker(marker);
                  }}
                >
                  <circle
                    cx={point.x}
                    cy={point.y}
                    r={18}
                    onPointerDown={(event) => startDrag(event, marker)}
                    onPointerMove={moveDrag}
                    onPointerUp={() => void endDrag()}
                    onPointerCancel={() => {
                      dragRef.current = null;
                    }}
                  />
                  <text x={point.x} y={point.y + 34}>
                    {marker.label}
                  </text>
                </g>
              );
            })}
          </svg>
        </div>
      )}
      {selectedFeature ? (
        <aside className="map-marker-panel" aria-label="Selected feature">
          <strong>{selectedFeature.label}</strong>
          <span>{selectedFeature.kind}</span>
          {profileId ? (
            <span className="hint">Reader view is read-only.</span>
          ) : (
            <>
              <label>
                Label
                <input value={featureLabel} onChange={(event) => setFeatureLabel(event.target.value)} />
              </label>
              <label>
                Color
                <input
                  type="color"
                  value={featureColor}
                  onChange={(event) => setFeatureColor(event.target.value)}
                />
              </label>
              <label>
                Pressure
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={Math.round(featurePressure * 100)}
                  onChange={(event) =>
                    setFeaturePressure(Number(event.target.value) / 100)
                  }
                />
              </label>
              {selectedFeature.kind === 'terrain' ? (
                <label>
                  Texture
                  <select
                    value={featureTexture}
                    onChange={(event) => setFeatureTexture(event.target.value)}
                  >
                    <option value="">None</option>
                    <option value="grass">Grass</option>
                    <option value="water">Water</option>
                    <option value="hatch">Hatch</option>
                    <option value="dots">Dots</option>
                  </select>
                </label>
              ) : null}
              <label>
                Layer
                <select
                  value={selectedLayerId}
                  onChange={(event) => setSelectedLayerId(event.target.value)}
                >
                  <option value="">Unlayered</option>
                  {(map?.layers ?? []).map((layer) => (
                    <option key={layer.id} value={layer.id}>
                      {layer.title}
                    </option>
                  ))}
                </select>
              </label>
              <button type="button" className="button button-small" onClick={() => void saveFeature()}>
                Save feature
              </button>
              <button
                type="button"
                className="button button-small button-danger"
                onClick={() => void deleteFeature()}
              >
                Delete feature
              </button>
            </>
          )}
        </aside>
      ) : null}
      {selectedMarker ? (
        <aside className="map-marker-panel" aria-label="Selected marker">
          <strong>{selectedMarker.label}</strong>
          <span>{selectedMarker.entityName ?? 'Unlinked'}</span>
          {profileId ? (
            <span className="hint">Reader view is read-only.</span>
          ) : (
            <>
              <label>
                Label
                <input
                  value={markerLabel}
                  onChange={(event) => setMarkerLabel(event.target.value)}
                />
              </label>
              <label>
                Layer
                <select
                  value={selectedMarker.layerId ?? ''}
                  onChange={(event) => setSelectedLayerId(event.target.value)}
                >
                  <option value="">Unlayered</option>
                  {(map?.layers ?? []).map((layer) => (
                    <option key={layer.id} value={layer.id}>
                      {layer.title}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Visibility
                <select
                  value={markerVisibility}
                  onChange={(event) => setMarkerVisibility(event.target.value)}
                >
                  <option value="public">Public</option>
                  <option value="author_only">Author only</option>
                  <option value="progression_locked">Progression locked</option>
                  <option value="custom">Custom</option>
                  <option value="hidden">Hidden</option>
                </select>
              </label>
              {markerVisibility === 'progression_locked' || markerVisibility === 'custom' ? (
                <label>
                  Reveal chapter
                  <select
                    value={markerRevealChapter}
                    onChange={(event) => setMarkerRevealChapter(event.target.value)}
                  >
                    <option value="">Choose chapter</option>
                    {documents.map((document) => (
                      <option key={document.id} value={document.id}>
                        {document.bookTitle} · {document.title}
                      </option>
                    ))}
                  </select>
                </label>
              ) : null}
              {selectedMarker.entityId ? (
                <button
                  type="button"
                  className="button button-small"
                  onClick={() => void unlinkMarkerEntity()}
                  disabled={busy}
                >
                  Unlink entity
                </button>
              ) : (
                <div className="map-marker-entity-create">
                  <label>
                    New entity type
                    <select
                      value={newEntityTypeId}
                      onChange={(event) => setNewEntityTypeId(event.target.value)}
                    >
                      {entityTypes.map((type) => (
                        <option key={type.id} value={type.id}>
                          {type.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <button
                    type="button"
                    className="button button-small"
                    onClick={() => void createEntityFromMarker()}
                    disabled={busy || !newEntityTypeId}
                  >
                    Create entity from marker
                  </button>
                </div>
              )}
              <button type="button" className="button button-small" onClick={() => void saveMarker()}>
                Save marker
              </button>
              <button
                type="button"
                className="button button-small button-danger"
                onClick={() => void deleteMarker()}
              >
                Delete marker
              </button>
            </>
          )}
        </aside>
      ) : null}
    </section>
  );
}
