import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../platform/api';
import type {
  GraphEdgeView,
  GraphNodeView,
  ReaderProfileView,
  RelationshipGraphView,
} from '../platform/types';

const WIDTH = 1000;
const HEIGHT = 680;

type LayoutMode = 'force' | 'circle' | 'hierarchy' | 'timeline' | 'freeform';
type PresetId = 'all' | 'family' | 'faction' | 'geography' | 'events' | 'timeline' | 'knowledge';
type NodeShape = 'circle' | 'box';

interface Point {
  x: number;
  y: number;
}

interface GraphProps {
  profiles: ReaderProfileView[];
  onOpenEntity: (entityId: string) => void;
}

const PRESETS: Array<{
  id: PresetId;
  label: string;
  types: string[] | null;
  kinds: RegExp | null;
  layout: LayoutMode;
}> = [
  { id: 'all', label: 'Relationship map', types: null, kinds: null, layout: 'force' },
  {
    id: 'family',
    label: 'Family tree',
    types: ['Character'],
    kinds: /parent|mother|father|child|son|daughter|sibling|spouse|married|partner/i,
    layout: 'hierarchy',
  },
  {
    id: 'faction',
    label: 'Faction map',
    types: ['Organization or faction', 'Nation or civilization'],
    kinds: null,
    layout: 'circle',
  },
  { id: 'geography', label: 'Geography', types: ['Location'], kinds: null, layout: 'circle' },
  {
    id: 'events',
    label: 'Event dependencies',
    types: ['Historical event'],
    kinds: null,
    layout: 'hierarchy',
  },
  {
    id: 'timeline',
    label: 'Timeline',
    types: ['Historical event', 'Historical period or era'],
    kinds: null,
    layout: 'timeline',
  },
  { id: 'knowledge', label: 'Knowledge graph', types: null, kinds: null, layout: 'force' },
];

function pointHash(value: string): number {
  let hash = 0;
  for (let index = 0; index < value.length; index += 1) {
    hash = (hash * 31 + value.charCodeAt(index)) % 360;
  }
  return hash;
}

function circleLayout(nodes: GraphNodeView[]): Record<string, Point> {
  const positions: Record<string, Point> = {};
  const radius = Math.min(WIDTH, HEIGHT) * 0.36;
  nodes.forEach((node, index) => {
    const angle = (index / Math.max(nodes.length, 1)) * Math.PI * 2 - Math.PI / 2;
    positions[node.id] = {
      x: WIDTH / 2 + Math.cos(angle) * radius,
      y: HEIGHT / 2 + Math.sin(angle) * radius,
    };
  });
  return positions;
}

function hierarchyLayout(
  nodes: GraphNodeView[],
  edges: GraphEdgeView[],
): Record<string, Point> {
  const positions: Record<string, Point> = {};
  const ids = new Set(nodes.map((node) => node.id));
  const incoming = new Map<string, number>();
  const outgoing = new Map<string, string[]>();
  for (const node of nodes) {
    incoming.set(node.id, 0);
    outgoing.set(node.id, []);
  }
  for (const edge of edges) {
    if (!ids.has(edge.fromEntityId) || !ids.has(edge.toEntityId)) {
      continue;
    }
    incoming.set(edge.toEntityId, (incoming.get(edge.toEntityId) ?? 0) + 1);
    outgoing.get(edge.fromEntityId)?.push(edge.toEntityId);
  }
  const levels = new Map<string, number>();
  const queue: string[] = nodes
    .filter((node) => (incoming.get(node.id) ?? 0) === 0)
    .map((node) => node.id);
  if (queue.length === 0 && nodes.length > 0) {
    queue.push(nodes[0]!.id);
  }
  for (const id of queue) {
    levels.set(id, 0);
  }
  while (queue.length > 0) {
    const current = queue.shift() as string;
    const level = levels.get(current) ?? 0;
    for (const child of outgoing.get(current) ?? []) {
      if (!levels.has(child)) {
        levels.set(child, level + 1);
        queue.push(child);
      }
    }
  }
  const maxLevel = Math.max(0, ...nodes.map((node) => levels.get(node.id) ?? 0));
  const layers = new Map<number, string[]>();
  for (const node of nodes) {
    const level = levels.get(node.id) ?? maxLevel;
    const layer = layers.get(level) ?? [];
    layer.push(node.id);
    layers.set(level, layer);
  }
  for (const [level, idsAtLevel] of layers) {
    idsAtLevel.forEach((id, index) => {
      positions[id] = {
        x: ((index + 1) / (idsAtLevel.length + 1)) * WIDTH,
        y: 70 + (level / Math.max(maxLevel, 1)) * (HEIGHT - 140),
      };
    });
  }
  return positions;
}

function timelineLayout(
  nodes: GraphNodeView[],
  edges: GraphEdgeView[],
): Record<string, Point> | null {
  const dates = new Map<string, number>();
  for (const edge of edges) {
    for (const [id, date] of [
      [edge.fromEntityId, edge.startDate],
      [edge.toEntityId, edge.endDate],
    ] as const) {
      if (!date) {
        continue;
      }
      const parsed = Date.parse(date);
      if (Number.isFinite(parsed)) {
        const current = dates.get(id);
        if (current === undefined || parsed < current) {
          dates.set(id, parsed);
        }
      }
    }
  }
  if (dates.size === 0) {
    return null;
  }
  const sorted = [...nodes].sort(
    (left, right) =>
      (dates.get(left.id) ?? Number.MAX_SAFE_INTEGER) -
      (dates.get(right.id) ?? Number.MAX_SAFE_INTEGER),
  );
  const first = Math.min(...dates.values());
  const last = Math.max(...dates.values());
  const span = Math.max(last - first, 1);
  const lanes = new Map<string, number>();
  const positions: Record<string, Point> = {};
  for (const node of sorted) {
    const laneKey = node.typeName;
    const lane = lanes.get(laneKey) ?? lanes.size;
    lanes.set(laneKey, lane);
    const date = dates.get(node.id);
    positions[node.id] = {
      x: 60 + (date === undefined ? 0.5 : (date - first) / span) * (WIDTH - 120),
      y: 90 + (lane % 4) * 155,
    };
  }
  return positions;
}

function simulate(
  nodes: GraphNodeView[],
  edges: GraphEdgeView[],
  initial: Record<string, Point>,
): Record<string, Point> {
  const positions: Record<string, Point> = {};
  for (const node of nodes) {
    positions[node.id] = { ...(initial[node.id] ?? { x: WIDTH / 2, y: HEIGHT / 2 }) };
  }
  if (nodes.length < 2) {
    return positions;
  }
  const area = WIDTH * HEIGHT;
  const repulsion = area / Math.max(nodes.length, 1);
  for (let iteration = 0; iteration < 140; iteration += 1) {
    const cooling = 1 - iteration / 140;
    for (let a = 0; a < nodes.length; a += 1) {
      const first = positions[nodes[a]!.id]!;
      for (let b = a + 1; b < nodes.length; b += 1) {
        const second = positions[nodes[b]!.id]!;
        let dx = first.x - second.x;
        let dy = first.y - second.y;
        let distance = Math.hypot(dx, dy);
        if (distance < 1) {
          dx = (a + 1) * 0.1;
          dy = (b + 1) * 0.1;
          distance = Math.hypot(dx, dy);
        }
        const force = (repulsion / (distance * distance)) * 0.04;
        const fx = (dx / distance) * force * cooling;
        const fy = (dy / distance) * force * cooling;
        first.x += fx;
        first.y += fy;
        second.x -= fx;
        second.y -= fy;
      }
    }
    for (const edge of edges) {
      const from = positions[edge.fromEntityId];
      const to = positions[edge.toEntityId];
      if (!from || !to) {
        continue;
      }
      const dx = to.x - from.x;
      const dy = to.y - from.y;
      const distance = Math.max(Math.hypot(dx, dy), 1);
      const force = ((distance - 150) / distance) * 0.012 * cooling;
      const fx = dx * force;
      const fy = dy * force;
      from.x += fx;
      from.y += fy;
      to.x -= fx;
      to.y -= fy;
    }
    for (const node of nodes) {
      const point = positions[node.id]!;
      point.x += (WIDTH / 2 - point.x) * 0.002 * cooling;
      point.y += (HEIGHT / 2 - point.y) * 0.002 * cooling;
      point.x = Math.min(WIDTH - 40, Math.max(40, point.x));
      point.y = Math.min(HEIGHT - 40, Math.max(40, point.y));
    }
  }
  return positions;
}

function computeLayout(
  mode: LayoutMode,
  nodes: GraphNodeView[],
  edges: GraphEdgeView[],
  current: Record<string, Point>,
): Record<string, Point> {
  if (mode === 'hierarchy') {
    return hierarchyLayout(nodes, edges);
  }
  if (mode === 'timeline') {
    return timelineLayout(nodes, edges) ?? hierarchyLayout(nodes, edges);
  }
  if (mode === 'circle') {
    return circleLayout(nodes);
  }
  if (mode === 'freeform') {
    const existing = Object.keys(current).length > 0;
    const base = existing ? current : circleLayout(nodes);
    const next: Record<string, Point> = {};
    for (const node of nodes) {
      next[node.id] = base[node.id] ?? { x: WIDTH / 2, y: HEIGHT / 2 };
    }
    return next;
  }
  return simulate(nodes, edges, circleLayout(nodes));
}

export function GraphView({ profiles, onOpenEntity }: GraphProps) {
  const [graph, setGraph] = useState<RelationshipGraphView>({ nodes: [], edges: [] });
  const [profileId, setProfileId] = useState('');
  const [presetId, setPresetId] = useState<PresetId>('all');
  const [layout, setLayout] = useState<LayoutMode>('force');
  const [shape, setShape] = useState<NodeShape>('circle');
  const [colorByType, setColorByType] = useState(true);
  const [typeFilter, setTypeFilter] = useState('');
  const [positions, setPositions] = useState<Record<string, Point>>({});
  const [filter, setFilter] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [selectedEdgeId, setSelectedEdgeId] = useState<string | null>(null);
  const [edgeKind, setEdgeKind] = useState('');
  const [edgeLabel, setEdgeLabel] = useState('');
  const [edgeDirection, setEdgeDirection] = useState<'directed' | 'bidirectional'>('directed');
  const [edgeBusy, setEdgeBusy] = useState(false);
  const [edgeError, setEdgeError] = useState<string | null>(null);
  const [connectTargetId, setConnectTargetId] = useState('');
  const [connectKind, setConnectKind] = useState('related to');
  const [connectLabel, setConnectLabel] = useState('');
  const [connectBusy, setConnectBusy] = useState(false);
  const [connectError, setConnectError] = useState<string | null>(null);
  const dragRef = useRef<string | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);

  const loadGraph = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const value = await api.relationshipGraph(profileId || null);
      setGraph(value);
      setSelected(null);
      setSelectedEdgeId(null);
    } catch (failure: unknown) {
      setError(failure instanceof Error ? failure.message : String(failure));
    } finally {
      setLoading(false);
    }
  }, [profileId]);

  useEffect(() => {
    void loadGraph();
  }, [loadGraph]);

  const preset = PRESETS.find((item) => item.id === presetId) ?? PRESETS[0]!;
  const availableTypes = useMemo(
    () => [...new Set(graph.nodes.map((node) => node.typeName))].sort(),
    [graph.nodes],
  );
  const presetNodes = useMemo(
    () =>
      graph.nodes.filter(
        (node) =>
          (!preset.types || preset.types.includes(node.typeName)) &&
          (!typeFilter || node.typeName === typeFilter),
      ),
    [graph.nodes, preset.types, typeFilter],
  );
  const visibleNodes = useMemo(() => {
    const query = filter.trim().toLowerCase();
    return query
      ? presetNodes.filter((node) => node.name.toLowerCase().includes(query))
      : presetNodes;
  }, [filter, presetNodes]);
  const visibleIds = useMemo(
    () => new Set(visibleNodes.map((node) => node.id)),
    [visibleNodes],
  );
  const visibleEdges = useMemo(
    () =>
      graph.edges.filter(
        (edge) =>
          visibleIds.has(edge.fromEntityId) &&
          visibleIds.has(edge.toEntityId) &&
          (!preset.kinds ||
            preset.kinds.test(edge.kind) ||
            preset.kinds.test(edge.label)),
      ),
    [graph.edges, preset.kinds, visibleIds],
  );
  const selectedNode = graph.nodes.find((node) => node.id === selected) ?? null;
  const selectedEdge =
    graph.edges.find((edge) => edge.id === selectedEdgeId) ?? null;

  useEffect(() => {
    setPositions((current) => computeLayout(layout, presetNodes, visibleEdges, current));
  }, [layout, presetNodes, visibleEdges]);

  const arrange = useCallback(() => {
    setPositions(computeLayout(layout, presetNodes, visibleEdges, {}));
  }, [layout, presetNodes, visibleEdges]);

  function choosePreset(id: PresetId) {
    const next = PRESETS.find((item) => item.id === id);
    setPresetId(id);
    if (next) {
      setLayout(next.layout);
    }
    setTypeFilter('');
  }

  function toSvg(event: React.PointerEvent<SVGElement>): Point {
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
    return { x: local.x, y: local.y };
  }

  function startDrag(event: React.PointerEvent<SVGCircleElement>, nodeId: string) {
    event.currentTarget.setPointerCapture(event.pointerId);
    dragRef.current = nodeId;
    setSelected(nodeId);
  }

  function moveDrag(event: React.PointerEvent<SVGCircleElement>) {
    if (!dragRef.current) {
      return;
    }
    const point = toSvg(event);
    setPositions((current) => ({
      ...current,
      [dragRef.current as string]: {
        x: Math.min(WIDTH - 30, Math.max(30, point.x)),
        y: Math.min(HEIGHT - 30, Math.max(30, point.y)),
      },
    }));
  }

  function endDrag() {
    dragRef.current = null;
  }

  function chooseEdge(edge: GraphEdgeView) {
    setSelectedEdgeId(edge.id);
    setEdgeKind(edge.kind);
    setEdgeLabel(edge.label);
    setEdgeDirection(edge.direction === 'bidirectional' ? 'bidirectional' : 'directed');
    setEdgeError(null);
  }

  async function saveEdge() {
    if (!selectedEdge) {
      return;
    }
    setEdgeBusy(true);
    setEdgeError(null);
    try {
      await api.updateRelationship(selectedEdge.id, {
        kind: edgeKind,
        label: edgeLabel,
        direction: edgeDirection,
      });
      await loadGraph();
    } catch (failure: unknown) {
      setEdgeError(failure instanceof Error ? failure.message : String(failure));
    } finally {
      setEdgeBusy(false);
    }
  }

  async function addRelationship() {
    if (!selectedNode || !connectTargetId) {
      return;
    }
    setConnectBusy(true);
    setConnectError(null);
    try {
      await api.createRelationship({
        fromEntityId: selectedNode.id,
        toEntityId: connectTargetId,
        kind: connectKind,
        label: connectLabel,
      });
      setConnectTargetId('');
      setConnectLabel('');
      await loadGraph();
    } catch (failure: unknown) {
      setConnectError(failure instanceof Error ? failure.message : String(failure));
    } finally {
      setConnectBusy(false);
    }
  }

  async function deleteEdge() {
    if (!selectedEdge) {
      return;
    }
    if (!window.confirm(`Delete the relationship "${selectedEdge.label || selectedEdge.kind}"?`)) {
      return;
    }
    setEdgeBusy(true);
    setEdgeError(null);
    try {
      await api.deleteRelationship(selectedEdge.id);
      await loadGraph();
    } catch (failure: unknown) {
      setEdgeError(failure instanceof Error ? failure.message : String(failure));
    } finally {
      setEdgeBusy(false);
    }
  }

  return (
    <section className="graph-shell" aria-label="Relationship graph">
      <header className="graph-toolbar">
        <label>
          View
          <select
            value={presetId}
            onChange={(event) => choosePreset(event.target.value as PresetId)}
          >
            {PRESETS.map((item) => (
              <option key={item.id} value={item.id}>
                {item.label}
              </option>
            ))}
          </select>
        </label>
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
        <label>
          Layout
          <select value={layout} onChange={(event) => setLayout(event.target.value as LayoutMode)}>
            <option value="force">Automatic</option>
            <option value="freeform">Freeform</option>
            <option value="hierarchy">Hierarchical</option>
            <option value="circle">Circular</option>
            <option value="timeline">Timeline</option>
          </select>
        </label>
        <label>
          Type
          <select value={typeFilter} onChange={(event) => setTypeFilter(event.target.value)}>
            <option value="">All types</option>
            {availableTypes.map((type) => (
              <option key={type} value={type}>
                {type}
              </option>
            ))}
          </select>
        </label>
        <label>
          Shape
          <select value={shape} onChange={(event) => setShape(event.target.value as NodeShape)}>
            <option value="circle">Circle</option>
            <option value="box">Card</option>
          </select>
        </label>
        <label className="graph-check">
          <input
            type="checkbox"
            checked={colorByType}
            onChange={(event) => setColorByType(event.target.checked)}
          />
          Color by type
        </label>
        <label>
          Filter
          <input
            value={filter}
            onChange={(event) => setFilter(event.target.value)}
            placeholder="Entity name"
          />
        </label>
        <span className="hint">
          {visibleNodes.length} nodes · {visibleEdges.length} relationships
          {profileId ? ' · reader-filtered' : ''}
        </span>
        <button
          type="button"
          className="button button-small"
          onClick={arrange}
          disabled={visibleNodes.length < 2}
        >
          Arrange
        </button>
      </header>
      {error ? <p className="form-error">{error}</p> : null}
      {loading ? <p className="hint">Loading graph…</p> : null}
      {!loading && graph.nodes.length === 0 ? (
        <p className="hint">No entities to graph yet.</p>
      ) : (
        <div className="graph-canvas">
          <svg
            ref={svgRef}
            viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
            role="img"
            aria-label="Entity relationship map"
          >
            <defs>
              <marker
                id="graph-arrow"
                viewBox="0 0 10 10"
                refX="26"
                refY="5"
                markerWidth="7"
                markerHeight="7"
                orient="auto-start-reverse"
              >
                <path d="M 0 0 L 10 5 L 0 10 z" fill="currentColor" />
              </marker>
            </defs>
            {visibleEdges.map((edge) => {
              const from = positions[edge.fromEntityId];
              const to = positions[edge.toEntityId];
              if (!from || !to) {
                return null;
              }
              return (
                <g
                  key={edge.id}
                  className={`graph-edge ${selectedEdgeId === edge.id ? 'is-selected' : ''}`}
                >
                  <line
                    className="graph-edge-hit"
                    x1={from.x}
                    y1={from.y}
                    x2={to.x}
                    y2={to.y}
                    onClick={(event) => {
                      event.stopPropagation();
                      chooseEdge(edge);
                    }}
                  />
                  <line
                    x1={from.x}
                    y1={from.y}
                    x2={to.x}
                    y2={to.y}
                    pointerEvents="none"
                    markerEnd={edge.direction === 'directed' ? 'url(#graph-arrow)' : undefined}
                  />
                  <text x={(from.x + to.x) / 2} y={(from.y + to.y) / 2 - 4}>
                    {edge.label || edge.kind}
                  </text>
                </g>
              );
            })}
            {visibleNodes.map((node) => {
              const point = positions[node.id] ?? { x: WIDTH / 2, y: HEIGHT / 2 };
              const fill = colorByType ? `hsl(${pointHash(node.typeName)} 42% 58%)` : undefined;
              return (
                <g
                  key={node.id}
                  className={`graph-node ${selected === node.id ? 'is-selected' : ''}`}
                  onClick={() => setSelected(node.id)}
                  onDoubleClick={() => onOpenEntity(node.id)}
                >
                  <title>{`${node.name} · ${node.typeName}`}</title>
                  <circle
                    className="graph-hit"
                    cx={point.x}
                    cy={point.y}
                    r={shape === 'box' ? 34 : 24}
                    onPointerDown={(event) => startDrag(event, node.id)}
                    onPointerMove={moveDrag}
                    onPointerUp={endDrag}
                    onPointerCancel={endDrag}
                  />
                  {shape === 'box' ? (
                    <rect
                      className="graph-shape"
                      x={point.x - 48}
                      y={point.y - 20}
                      width={96}
                      height={40}
                      rx={8}
                      style={fill ? { fill } : undefined}
                    />
                  ) : (
                    <circle
                      className="graph-shape"
                      cx={point.x}
                      cy={point.y}
                      r={24}
                      style={fill ? { fill } : undefined}
                    />
                  )}
                  <text x={point.x} y={point.y + 4}>
                    {node.name.slice(0, 14)}
                  </text>
                </g>
              );
            })}
          </svg>
        </div>
      )}
      {selectedEdge ? (
        <aside className="graph-selection graph-edge-panel" aria-label="Selected relationship">
          <strong>
            {selectedEdge.label || selectedEdge.kind}: {selectedEdge.fromEntityId.slice(0, 8)} to{' '}
            {selectedEdge.toEntityId.slice(0, 8)}
          </strong>
          {profileId ? (
            <span className="hint">Reader graph is read-only. Switch to Author view to edit.</span>
          ) : (
            <>
              <label>
                Kind
                <input value={edgeKind} onChange={(event) => setEdgeKind(event.target.value)} />
              </label>
              <label>
                Label
                <input value={edgeLabel} onChange={(event) => setEdgeLabel(event.target.value)} />
              </label>
              <label>
                Direction
                <select
                  value={edgeDirection}
                  onChange={(event) =>
                    setEdgeDirection(
                      event.target.value === 'bidirectional' ? 'bidirectional' : 'directed',
                    )
                  }
                >
                  <option value="directed">Directed</option>
                  <option value="bidirectional">Bidirectional</option>
                </select>
              </label>
              <button
                type="button"
                className="button button-small"
                onClick={() => void saveEdge()}
                disabled={edgeBusy}
              >
                Save relationship
              </button>
              <button
                type="button"
                className="button button-small button-danger"
                onClick={() => void deleteEdge()}
                disabled={edgeBusy}
              >
                Delete relationship
              </button>
            </>
          )}
          {edgeError ? <span className="form-error">{edgeError}</span> : null}
        </aside>
      ) : null}
      {selectedNode ? (
        <aside className="graph-selection graph-entity-panel" aria-label="Selected entity">
          <strong>{selectedNode.name}</strong>
          <span>{selectedNode.typeName}</span>
          <button
            type="button"
            className="button button-small"
            onClick={() => onOpenEntity(selectedNode.id)}
          >
            Open entry
          </button>
          {!profileId ? (
            <div className="graph-connect">
              <label>
                Target
                <select
                  value={connectTargetId}
                  onChange={(event) => setConnectTargetId(event.target.value)}
                >
                  <option value="">Choose entity</option>
                  {graph.nodes
                    .filter((node) => node.id !== selectedNode.id)
                    .map((node) => (
                      <option key={node.id} value={node.id}>
                        {node.name} · {node.typeName}
                      </option>
                    ))}
                </select>
              </label>
              <label>
                Kind
                <input
                  value={connectKind}
                  onChange={(event) => setConnectKind(event.target.value)}
                />
              </label>
              <label>
                Label
                <input
                  value={connectLabel}
                  onChange={(event) => setConnectLabel(event.target.value)}
                />
              </label>
              <button
                type="button"
                className="button button-small"
                onClick={() => void addRelationship()}
                disabled={connectBusy || !connectTargetId}
              >
                Add relationship
              </button>
              {connectError ? <span className="form-error">{connectError}</span> : null}
            </div>
          ) : null}
        </aside>
      ) : null}
    </section>
  );
}
