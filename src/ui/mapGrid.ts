export interface MapGridSettings {
  size: number;
  visible: boolean;
  scale: number;
  unit: string;
}

export function readMapGrid(grid: unknown): MapGridSettings {
  let size = 50;
  let visible = true;
  let scale = 0;
  let unit = 'km';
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
  }
  return { size, visible, scale, unit };
}
