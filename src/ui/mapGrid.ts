export interface MapGridSettings {
  size: number;
  visible: boolean;
  scale: number;
  unit: string;
  shape: 'square' | 'hex';
}

export interface HexGridPattern {
  width: number;
  height: number;
  path: string;
}

export function hexGridPattern(size: number): HexGridPattern {
  const radius = size / Math.sqrt(3);
  const width = Math.sqrt(3) * radius;
  const height = radius * 3;
  const points = (centerX: number, centerY: number): string => {
    const halfWidth = Math.sqrt(3) * radius * 0.5;
    return [
      `${centerX.toFixed(2)},${(centerY - radius).toFixed(2)}`,
      `${(centerX + halfWidth).toFixed(2)},${(centerY - radius / 2).toFixed(2)}`,
      `${(centerX + halfWidth).toFixed(2)},${(centerY + radius / 2).toFixed(2)}`,
      `${centerX.toFixed(2)},${(centerY + radius).toFixed(2)}`,
      `${(centerX - halfWidth).toFixed(2)},${(centerY + radius / 2).toFixed(2)}`,
      `${(centerX - halfWidth).toFixed(2)},${(centerY - radius / 2).toFixed(2)}`,
    ].join(' ');
  };
  return {
    width,
    height,
    path: `M ${points(width / 2, radius)} Z M ${points(0, radius + radius * 1.5)} Z M ${points(width, radius + radius * 1.5)} Z`,
  };
}

export function readMapGrid(grid: unknown): MapGridSettings {
  let size = 50;
  let visible = true;
  let scale = 0;
  let unit = 'km';
  let shape: 'square' | 'hex' = 'square';
  if (grid && typeof grid === 'object') {
    if ('size' in grid) {
      const value = Number(grid.size);
      if (Number.isFinite(value) && value >= 10) {
        size = value;
      }
    }
    if ('visible' in grid) {
      visible = Boolean(grid.visible);
    }
    if ('scale' in grid) {
      const value = Number(grid.scale);
      if (Number.isFinite(value) && value > 0) {
        scale = value;
      }
    }
    if ('unit' in grid) {
      const value = grid.unit;
      if (typeof value === 'string' && value.trim()) {
        unit = value.trim();
      }
    }
    if ('shape' in grid && grid.shape === 'hex') {
      shape = 'hex';
    }
  }
  return { size, visible, scale, unit, shape };
}
