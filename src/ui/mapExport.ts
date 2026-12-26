import type { MapView } from '../platform/types';
import { hexGridPattern, readMapGrid } from './mapGrid';

export type MapExportFormat = 'svg' | 'png' | 'jpeg' | 'pdf';
export type MapPrintLayout = 'fit' | 'a4' | 'letter';

export interface MapExportOptions {
  width?: number;
  transparent?: boolean;
  showGrid?: boolean;
  showScale?: boolean;
  showLegend?: boolean;
  excludedLayerIds?: string[];
  printLayout?: MapPrintLayout;
}

const MAX_PIXELS = 4096;
const BLEND_MODES: Record<string, true> = {
  normal: true,
  multiply: true,
  screen: true,
  overlay: true,
  darken: true,
  lighten: true,
};

function blendAttribute(mode?: string): string {
  const value = mode && BLEND_MODES[mode] ? mode : 'normal';
  return value === 'normal' ? '' : ` style="mix-blend-mode:${value}"`;
}

function textureDef(feature: MapView['features'][number]): string {
  const color = safeLabel(feature.color);
  const id = `export-texture-${safeLabel(feature.id)}`;
  let shapes = '';
  switch (feature.texture) {
    case 'grass':
      shapes = `<path d="M1 9 L3 4 M6 9 L8 4" fill="none" stroke="${color}" stroke-width="1.5" opacity="0.65" />`;
      break;
    case 'water':
      shapes = `<path d="M0 5 Q2.5 2 5 5 T10 5" fill="none" stroke="${color}" stroke-width="1.5" opacity="0.65" />`;
      break;
    case 'hatch':
      shapes = `<path d="M0 10 L10 0" fill="none" stroke="${color}" stroke-width="1.5" opacity="0.65" />`;
      break;
    case 'dots':
      shapes = `<g fill="${color}" opacity="0.65"><circle cx="2" cy="2" r="1.2" /><circle cx="7" cy="7" r="1.2" /></g>`;
      break;
    default:
      break;
  }
  return `<pattern id="${id}" width="10" height="10" patternUnits="userSpaceOnUse"><rect width="10" height="10" fill="${color}" fill-opacity="0.22" />${shapes}</pattern>`;
}

function compositeOperation(mode?: string): GlobalCompositeOperation {
  if (mode && BLEND_MODES[mode] && mode !== 'normal') {
    return mode as GlobalCompositeOperation;
  }
  return 'source-over';
}

interface MapPalette {
  background: string;
  grid: string;
  marker: string;
  text: string;
}

function styles(): MapPalette {
  const sheet = getComputedStyle(document.documentElement);
  return {
    background: sheet.getPropertyValue('--surface').trim() || '#ffffff',
    grid: sheet.getPropertyValue('--border-strong').trim() || '#94a3b8',
    marker: sheet.getPropertyValue('--accent').trim() || '#2563eb',
    text: sheet.getPropertyValue('--fg').trim() || '#111827',
  };
}

function safeLabel(value: string): string {
  return value.replace(/[&<>"']/g, (character) => {
    switch (character) {
      case '&':
        return '&amp;';
      case '<':
        return '&lt;';
      case '>':
        return '&gt;';
      case '"':
        return '&quot;';
      default:
        return '&#39;';
    }
  });
}

function truncate(value: string, limit: number): string {
  return value.length > limit ? `${value.slice(0, limit - 1)}…` : value;
}

function download(blob: Blob, title: string, extension: string): void {
  const anchor = document.createElement('a');
  anchor.href = URL.createObjectURL(blob);
  anchor.download = `${title.replace(/[^\w -]+/g, '').replace(/\s+/g, '-').toLowerCase() || 'map'}.${extension}`;
  anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(anchor.href), 1000);
}

function targetSize(
  map: MapView,
  requestedWidth?: number,
): { width: number; height: number } {
  const mapWidth = Math.max(map.width, 1);
  const mapHeight = Math.max(map.height, 1);
  const desired = Math.max(64, Math.round(requestedWidth ?? map.width));
  const scale = Math.min(
    desired / mapWidth,
    MAX_PIXELS / mapWidth,
    MAX_PIXELS / mapHeight,
  );
  return {
    width: Math.max(64, Math.round(mapWidth * scale)),
    height: Math.max(1, Math.round(mapHeight * scale)),
  };
}

function exportMapView(map: MapView, excludedLayerIds?: string[]): MapView {
  if (!excludedLayerIds || excludedLayerIds.length === 0) {
    return map;
  }
  const excluded = new Set(excludedLayerIds);
  return {
    ...map,
    layers: map.layers.filter((layer) => !excluded.has(layer.id)),
    features: (map.features ?? []).filter(
      (feature) => !feature.layerId || !excluded.has(feature.layerId),
    ),
    markers: map.markers.filter(
      (marker) => !marker.layerId || !excluded.has(marker.layerId),
    ),
  };
}

function legendRows(map: MapView): Array<{ label: string; meta: string }> {
  const rows = map.layers.map((layer) => {
    const markers = map.markers.filter((marker) => marker.layerId === layer.id).length;
    const features = (map.features ?? []).filter(
      (feature) => feature.layerId === layer.id,
    ).length;
    return {
      label: layer.title,
      meta: `${markers} markers, ${features} features`,
    };
  });
  const unlayeredMarkers = map.markers.filter((marker) => !marker.layerId).length;
  const unlayeredFeatures = (map.features ?? []).filter(
    (feature) => !feature.layerId,
  ).length;
  if (unlayeredMarkers + unlayeredFeatures > 0) {
    rows.push({
      label: 'Unlayered',
      meta: `${unlayeredMarkers} markers, ${unlayeredFeatures} features`,
    });
  }
  if (rows.length === 0) {
    rows.push(
      { label: 'Markers', meta: String(map.markers.length) },
      { label: 'Features', meta: String((map.features ?? []).length) },
    );
  }
  return rows;
}

function legendSvg(map: MapView, palette: MapPalette): string {
  const rows = legendRows(map);
  const width = 236;
  const rowHeight = 38;
  const height = 46 + rows.length * rowHeight;
  const x = Math.max(12, map.width - width - 20);
  const y = 20;
  const body = rows
    .map((row, index) => {
      const rowY = y + 30 + index * rowHeight;
      return `<text x="${x + 14}" y="${rowY}" fill="${palette.text}" font-family="sans-serif" font-size="15" font-weight="600">${safeLabel(truncate(row.label, 28))}</text>
<text x="${x + 14}" y="${rowY + 16}" fill="${palette.grid}" font-family="sans-serif" font-size="12">${safeLabel(row.meta)}</text>`;
    })
    .join('\n');
  return `<g class="map-export-legend">
<rect x="${x}" y="${y}" width="${width}" height="${height}" rx="8" fill="${palette.background}" fill-opacity="0.9" stroke="${palette.grid}" />
<text x="${x + 14}" y="${y + 24}" fill="${palette.text}" font-family="sans-serif" font-size="14" font-weight="700">Legend</text>
${body}
</g>`;
}

function mapSvg(map: MapView, background: string | undefined, options: MapExportOptions): string {
  const palette = styles();
  const size = targetSize(map, options.width);
  const gridSettings = readMapGrid(map.grid);
  const gridSize = gridSettings.size;
  const showGrid = options.showGrid !== false && gridSettings.visible;
  const grid: string[] = [];
  if (showGrid && gridSettings.shape === 'square') {
    for (let x = gridSize; x < map.width; x += gridSize) {
      grid.push(`<line x1="${x}" y1="0" x2="${x}" y2="${map.height}" />`);
    }
    for (let y = gridSize; y < map.height; y += gridSize) {
      grid.push(`<line x1="0" y1="${y}" x2="${map.width}" y2="${y}" />`);
    }
  }
  const hex = showGrid && gridSettings.shape === 'hex' ? hexGridPattern(gridSize) : null;
  const hexGridDef = hex
    ? `<pattern id="export-grid" width="${hex.width}" height="${hex.height}" patternUnits="userSpaceOnUse"><path d="${hex.path}" fill="none" stroke="${palette.grid}" stroke-width="1" opacity="0.25" /></pattern>`
    : '';
  const textureDefs = (map.features ?? [])
    .filter((feature) => feature.kind === 'terrain' && feature.texture)
    .map(textureDef)
    .join('');
  const gridDefs =
    hexGridDef || textureDefs ? `<defs>${hexGridDef}${textureDefs}</defs>` : '';
  const gridLayer = hex
    ? `<rect width="${map.width}" height="${map.height}" fill="url(#export-grid)" />`
    : `<g stroke="${palette.grid}" stroke-width="1" opacity="0.25">${grid.join('')}</g>`;
  const features = (map.features ?? [])
    .map((feature) => {
      const points = feature.points.map(([x, y]) => `${x},${y}`).join(' ');
      const labelX =
        feature.points.reduce((total, [x]) => total + x, 0) / Math.max(feature.points.length, 1);
      const labelY =
        feature.points.reduce((total, [, y]) => total + y, 0) / Math.max(feature.points.length, 1);
      const pressureFactor = 0.5 + (feature.pressure ?? 0.5);
      const shape =
        feature.kind === 'terrain'
          ? `<polygon points="${points}" fill="${
              feature.texture
                ? `url(#export-texture-${safeLabel(feature.id)})`
                : safeLabel(feature.color)
            }" fill-opacity="${feature.texture ? 1 : 0.38}" stroke="${safeLabel(feature.color)}" stroke-width="${3 * pressureFactor}" />`
          : `<polyline points="${points}" fill="none" stroke="${safeLabel(feature.color)}" stroke-width="${(feature.kind === 'river' ? 8 : 4) * pressureFactor}" stroke-linecap="round" stroke-linejoin="round" />`;
      const layer = feature.layerId
        ? map.layers.find((item) => item.id === feature.layerId)
        : undefined;
      const opacity = layer?.opacity ?? 1;
      const blend = blendAttribute(layer?.blendMode);
      return `<g opacity="${opacity}"${blend}>${shape}<text x="${labelX}" y="${labelY}" text-anchor="middle" fill="${safeLabel(feature.color)}" font-family="sans-serif" font-size="18" font-weight="600">${safeLabel(feature.label)}</text></g>`;
    })
    .join('\n');
  const markers = map.markers
    .map((marker) => {
      const layer = marker.layerId
        ? map.layers.find((item) => item.id === marker.layerId)
        : undefined;
      const opacity = layer?.opacity ?? 1;
      const blend = blendAttribute(layer?.blendMode);
      return `<g opacity="${opacity}"${blend}>
  <circle cx="${marker.x}" cy="${marker.y}" r="18" fill="${palette.marker}" stroke="${palette.background}" stroke-width="3" />
  <text x="${marker.x}" y="${marker.y + 34}" text-anchor="middle" fill="${palette.text}" font-family="sans-serif" font-size="22" font-weight="600">${safeLabel(marker.label)}</text>
</g>`;
    })
    .join('\n');
  const image = background
    ? `<image href="${safeLabel(background)}" width="${map.width}" height="${map.height}" preserveAspectRatio="none" />`
    : '';
  const scale =
    options.showScale !== false && gridSettings.scale > 0
      ? `<g transform="translate(28 ${map.height - 36})">
  <rect x="-12" y="-40" width="${Math.max(gridSize + 24, 140)}" height="58" rx="6" fill="${palette.background}" fill-opacity="0.82" stroke="${palette.grid}" />
  <text x="0" y="-20" fill="${palette.text}" font-family="sans-serif" font-size="16" font-weight="600">${gridSettings.scale} ${safeLabel(gridSettings.unit)}</text>
  <line x1="0" y1="0" x2="${gridSize}" y2="0" stroke="${palette.text}" stroke-width="3" />
  <line x1="0" y1="-6" x2="0" y2="6" stroke="${palette.text}" stroke-width="3" />
  <line x1="${gridSize}" y1="-6" x2="${gridSize}" y2="6" stroke="${palette.text}" stroke-width="3" />
</g>`
      : '';
  const legend = options.showLegend ? legendSvg(map, palette) : '';
  const surface = options.transparent
    ? ''
    : `<rect width="${map.width}" height="${map.height}" fill="${palette.background}" />`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${map.width} ${map.height}" width="${size.width}" height="${size.height}">
${gridDefs}
${surface}
${image}
${gridLayer}
${features}
${scale}
${markers}
${legend}
</svg>`;
}

function loadImage(url: string): Promise<HTMLImageElement> {
  const { promise, resolve, reject } = Promise.withResolvers<HTMLImageElement>();
  const image = new Image();
  image.onload = () => resolve(image);
  image.onerror = () => reject(new Error('Unable to load the map background.'));
  image.src = url;
  return promise;
}

function drawTextureOverlay(
  context: CanvasRenderingContext2D,
  feature: MapView['features'][number],
  layerOpacity: number,
) {
  if (feature.kind !== 'terrain' || !feature.texture || feature.points.length < 3) {
    return;
  }
  const xs = feature.points.map(([x]) => x);
  const ys = feature.points.map(([, y]) => y);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);
  context.save();
  context.beginPath();
  feature.points.forEach(([x, y], index) => {
    if (index === 0) {
      context.moveTo(x, y);
    } else {
      context.lineTo(x, y);
    }
  });
  context.closePath();
  context.clip();
  context.globalAlpha = layerOpacity * 0.65;
  context.strokeStyle = feature.color;
  context.fillStyle = feature.color;
  context.lineWidth = 1.5;
  if (feature.texture === 'dots') {
    for (let x = minX + 2; x <= maxX; x += 10) {
      for (let y = minY + 2; y <= maxY; y += 10) {
        context.beginPath();
        context.arc(x, y, 1.2, 0, Math.PI * 2);
        context.fill();
      }
    }
  } else if (feature.texture === 'grass') {
    for (let x = minX + 1; x <= maxX; x += 12) {
      for (let y = minY + 9; y <= maxY; y += 12) {
        context.beginPath();
        context.moveTo(x, y);
        context.lineTo(x + 2, y - 5);
        context.moveTo(x + 5, y);
        context.lineTo(x + 7, y - 5);
        context.stroke();
      }
    }
  } else if (feature.texture === 'water') {
    for (let y = minY + 5; y <= maxY; y += 10) {
      for (let x = minX; x < maxX; x += 16) {
        context.beginPath();
        context.moveTo(x, y);
        context.quadraticCurveTo(x + 4, y - 3, x + 8, y);
        context.quadraticCurveTo(x + 12, y + 3, x + 16, y);
        context.stroke();
      }
    }
  } else if (feature.texture === 'hatch') {
    for (let offset = minX - (maxY - minY); offset <= maxX; offset += 8) {
      context.beginPath();
      context.moveTo(offset, maxY);
      context.lineTo(offset + (maxY - minY), minY);
      context.stroke();
    }
  }
  context.restore();
}

function drawCanvasLegend(
  context: CanvasRenderingContext2D,
  map: MapView,
  palette: MapPalette,
): void {
  const rows = legendRows(map);
  const width = 236;
  const rowHeight = 38;
  const height = 46 + rows.length * rowHeight;
  const x = Math.max(12, map.width - width - 20);
  const y = 20;
  context.save();
  context.globalAlpha = 0.9;
  context.fillStyle = palette.background;
  context.fillRect(x, y, width, height);
  context.globalAlpha = 1;
  context.strokeStyle = palette.grid;
  context.lineWidth = 1;
  context.strokeRect(x, y, width, height);
  context.textAlign = 'left';
  context.fillStyle = palette.text;
  context.font = '700 14px sans-serif';
  context.fillText('Legend', x + 14, y + 24);
  rows.forEach((row, index) => {
    const rowY = y + 30 + index * rowHeight;
    context.fillStyle = palette.text;
    context.font = '600 15px sans-serif';
    context.fillText(truncate(row.label, 28), x + 14, rowY);
    context.fillStyle = palette.grid;
    context.font = '12px sans-serif';
    context.fillText(row.meta, x + 14, rowY + 16);
  });
  context.restore();
}

function drawHexGrid(
  context: CanvasRenderingContext2D,
  map: MapView,
  size: number,
  color: string,
): void {
  const radius = size / Math.sqrt(3);
  const stepX = Math.sqrt(3) * radius;
  const stepY = radius * 1.5;
  const halfWidth = stepX * 0.5;
  context.strokeStyle = color;
  context.lineWidth = 1;
  context.globalAlpha = 0.25;
  for (let row = 0; ; row += 1) {
    const centerY = radius + row * stepY;
    if (centerY - radius > map.height) {
      break;
    }
    const offset = row % 2 === 0 ? halfWidth : 0;
    for (let column = -1; ; column += 1) {
      const centerX = offset + column * stepX;
      if (centerX - halfWidth > map.width) {
        break;
      }
      if (centerX + halfWidth < 0) {
        continue;
      }
      context.beginPath();
      const vertices: Array<[number, number]> = [
        [centerX, centerY - radius],
        [centerX + halfWidth, centerY - radius / 2],
        [centerX + halfWidth, centerY + radius / 2],
        [centerX, centerY + radius],
        [centerX - halfWidth, centerY + radius / 2],
        [centerX - halfWidth, centerY - radius / 2],
      ];
      vertices.forEach(([x, y], index) => {
        if (index === 0) {
          context.moveTo(x, y);
        } else {
          context.lineTo(x, y);
        }
      });
      context.closePath();
      context.stroke();
    }
  }
  context.globalAlpha = 1;
}

async function renderCanvas(
  map: MapView,
  background: string | undefined,
  options: MapExportOptions,
  transparent: boolean,
): Promise<HTMLCanvasElement> {
  const size = targetSize(map, options.width);
  const canvas = document.createElement('canvas');
  canvas.width = size.width;
  canvas.height = size.height;
  const context = canvas.getContext('2d');
  if (!context) {
    throw new Error('Canvas rendering is unavailable.');
  }
  const palette = styles();
  context.scale(size.width / Math.max(map.width, 1), size.height / Math.max(map.height, 1));
  if (!transparent) {
    context.fillStyle = palette.background;
    context.fillRect(0, 0, map.width, map.height);
  }
  if (background) {
    context.drawImage(await loadImage(background), 0, 0, map.width, map.height);
  }
  const gridSettings = readMapGrid(map.grid);
  const gridSize = gridSettings.size;
  context.strokeStyle = palette.grid;
  context.globalAlpha = 0.25;
  context.lineWidth = 1;
  if (options.showGrid !== false && gridSettings.visible) {
    if (gridSettings.shape === 'hex') {
      drawHexGrid(context, map, gridSize, palette.grid);
    } else {
      for (let x = gridSize; x < map.width; x += gridSize) {
        context.beginPath();
        context.moveTo(x, 0);
        context.lineTo(x, map.height);
        context.stroke();
      }
      for (let y = gridSize; y < map.height; y += gridSize) {
        context.beginPath();
        context.moveTo(0, y);
        context.lineTo(map.width, y);
        context.stroke();
      }
    }
  }
  context.globalAlpha = 1;
  for (const feature of map.features ?? []) {
    const layer = feature.layerId
      ? map.layers.find((item) => item.id === feature.layerId)
      : undefined;
    const layerOpacity = layer?.opacity ?? 1;
    const pressureFactor = 0.5 + (feature.pressure ?? 0.5);
    context.globalCompositeOperation = compositeOperation(layer?.blendMode);
    context.beginPath();
    feature.points.forEach(([x, y], index) => {
      if (index === 0) {
        context.moveTo(x, y);
      } else {
        context.lineTo(x, y);
      }
    });
    if (feature.kind === 'terrain') {
      context.closePath();
      context.globalAlpha = feature.texture ? 1 : layerOpacity * 0.38;
      context.fillStyle = feature.color;
      if (feature.texture) {
        context.globalAlpha = layerOpacity * 0.22;
      }
      context.fill();
      context.globalAlpha = layerOpacity;
      context.lineWidth = 3 * pressureFactor;
      context.strokeStyle = feature.color;
      context.stroke();
      drawTextureOverlay(context, feature, layerOpacity);
    } else {
      context.globalAlpha = layerOpacity;
      context.lineWidth = (feature.kind === 'river' ? 8 : 4) * pressureFactor;
      context.strokeStyle = feature.color;
      context.lineCap = 'round';
      context.lineJoin = 'round';
      context.stroke();
    }
    const labelX =
      feature.points.reduce((total, [x]) => total + x, 0) / Math.max(feature.points.length, 1);
    const labelY =
      feature.points.reduce((total, [, y]) => total + y, 0) / Math.max(feature.points.length, 1);
    context.globalAlpha = layerOpacity;
    context.fillStyle = feature.color;
    context.font = '600 18px sans-serif';
    context.textAlign = 'center';
    context.fillText(feature.label, labelX, labelY);
  }
  context.globalCompositeOperation = 'source-over';
  if (options.showScale !== false && gridSettings.scale > 0) {
    const baseX = 28;
    const baseY = map.height - 36;
    context.globalAlpha = 0.82;
    context.fillStyle = palette.background;
    context.strokeStyle = palette.grid;
    context.lineWidth = 1;
    context.fillRect(baseX - 12, baseY - 40, Math.max(gridSize + 24, 140), 58);
    context.strokeRect(baseX - 12, baseY - 40, Math.max(gridSize + 24, 140), 58);
    context.globalAlpha = 1;
    context.fillStyle = palette.text;
    context.font = '600 16px sans-serif';
    context.textAlign = 'left';
    context.fillText(`${gridSettings.scale} ${gridSettings.unit}`, baseX, baseY - 20);
    context.lineWidth = 3;
    context.strokeStyle = palette.text;
    context.beginPath();
    context.moveTo(baseX, baseY);
    context.lineTo(baseX + gridSize, baseY);
    context.moveTo(baseX, baseY - 6);
    context.lineTo(baseX, baseY + 6);
    context.moveTo(baseX + gridSize, baseY - 6);
    context.lineTo(baseX + gridSize, baseY + 6);
    context.stroke();
  }
  for (const marker of map.markers) {
    const layer = marker.layerId
      ? map.layers.find((item) => item.id === marker.layerId)
      : undefined;
    context.globalAlpha = layer?.opacity ?? 1;
    context.globalCompositeOperation = compositeOperation(layer?.blendMode);
    context.beginPath();
    context.arc(marker.x, marker.y, 18, 0, Math.PI * 2);
    context.fillStyle = palette.marker;
    context.fill();
    context.lineWidth = 3;
    context.strokeStyle = palette.background;
    context.stroke();
    context.fillStyle = palette.text;
    context.font = '600 22px sans-serif';
    context.textAlign = 'center';
    context.fillText(marker.label, marker.x, marker.y + 34);
  }
  context.globalAlpha = 1;
  context.globalCompositeOperation = 'source-over';
  if (options.showLegend) {
    drawCanvasLegend(context, map, palette);
  }
  return canvas;
}

function canvasBlob(canvas: HTMLCanvasElement, type: string, quality?: number): Promise<Blob> {
  const { promise, resolve, reject } = Promise.withResolvers<Blob>();
  canvas.toBlob(
    (blob) => (blob ? resolve(blob) : reject(new Error('Export failed.'))),
    type,
    quality,
  );
  return promise;
}

function binaryFromBase64(value: string): Uint8Array {
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return bytes;
}

function pdfFromJpeg(
  jpeg: Uint8Array,
  width: number,
  height: number,
  layout: MapPrintLayout,
): Blob {
  let pageWidth = width;
  let pageHeight = height;
  let drawWidth = width;
  let drawHeight = height;
  let offsetX = 0;
  let offsetY = 0;
  if (layout !== 'fit') {
    const margin = 36;
    pageWidth = layout === 'a4' ? 842 : 792;
    pageHeight = layout === 'a4' ? 595 : 612;
    const scale = Math.min(
      (pageWidth - margin * 2) / width,
      (pageHeight - margin * 2) / height,
    );
    drawWidth = width * scale;
    drawHeight = height * scale;
    offsetX = (pageWidth - drawWidth) / 2;
    offsetY = (pageHeight - drawHeight) / 2;
  }
  const encoder = new TextEncoder();
  const chunks: Uint8Array[] = [];
  const offsets: number[] = [];
  let length = 0;
  function push(chunk: Uint8Array | string): void {
    const bytes = typeof chunk === 'string' ? encoder.encode(chunk) : chunk;
    chunks.push(bytes);
    length += bytes.length;
  }
  function object(id: number, body: string, stream?: Uint8Array): void {
    offsets[id] = length;
    if (stream) {
      push(`${id} 0 obj\n${body}\nstream\n`);
      push(stream);
      push('\nendstream\nendobj\n');
    } else {
      push(`${id} 0 obj\n${body}\nendobj\n`);
    }
  }
  push('%PDF-1.4\n%\xFF\xFF\xFF\xFF\n');
  object(1, '<< /Type /Catalog /Pages 2 0 R >>');
  object(2, '<< /Type /Pages /Kids [3 0 R] /Count 1 >>');
  object(
    3,
    `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageWidth} ${pageHeight}] /Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>`,
  );
  object(
    4,
    `<< /Type /XObject /Subtype /Image /Width ${width} /Height ${height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.length} >>`,
    jpeg,
  );
  const content = encoder.encode(
    `q ${drawWidth} 0 0 ${drawHeight} ${offsetX} ${offsetY} cm /Im0 Do Q`,
  );
  object(5, `<< /Length ${content.length} >>`, content);
  const xref = length;
  push(`xref\n0 6\n0000000000 65535 f \n`);
  for (let id = 1; id <= 5; id += 1) {
    push(`${String(offsets[id]).padStart(10, '0')} 00000 n \n`);
  }
  push(`trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
  return new Blob(
    chunks.map((chunk) => chunk.slice().buffer),
    { type: 'application/pdf' },
  );
}

export async function exportMap(
  map: MapView,
  format: MapExportFormat,
  background?: string,
  options: MapExportOptions = {},
): Promise<void> {
  const selected = exportMapView(map, options.excludedLayerIds);
  if (format === 'svg') {
    download(
      new Blob([mapSvg(selected, background, options)], { type: 'image/svg+xml' }),
      map.title,
      'svg',
    );
    return;
  }
  const transparent = Boolean(options.transparent && format === 'png');
  const canvas = await renderCanvas(selected, background, options, transparent);
  if (format === 'png') {
    download(await canvasBlob(canvas, 'image/png'), map.title, 'png');
    return;
  }
  const jpeg = await canvasBlob(canvas, 'image/jpeg', 0.92);
  if (format === 'jpeg') {
    download(jpeg, map.title, 'jpg');
    return;
  }
  const { promise: dataPromise, resolve: resolveData, reject: rejectData } =
    Promise.withResolvers<string>();
  const reader = new FileReader();
  reader.onload = () => {
    const result = String(reader.result);
    resolveData(result.slice(result.indexOf(',') + 1));
  };
  reader.onerror = () => rejectData(new Error('JPEG conversion failed.'));
  reader.readAsDataURL(jpeg);
  const data = await dataPromise;
  download(
    pdfFromJpeg(
      binaryFromBase64(data),
      canvas.width,
      canvas.height,
      options.printLayout ?? 'fit',
    ),
    map.title,
    'pdf',
  );
}
