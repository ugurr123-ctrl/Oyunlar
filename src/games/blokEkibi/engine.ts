export const BLOK_COLS = 10;
/** Fixed chamber height: blocks never vanish; reaching or exceeding this ceiling ends the run */
export const BLOK_CEILING_ROWS = 20;
/** Extra buffer rows above ceiling for clean spawning and overflow detection */
export const BLOK_TOTAL_ROWS = 26;

export type ShapeId = 'I' | 'O' | 'T' | 'L' | 'J' | 'S' | 'Z' | 'U' | 'PLUS' | 'BIGL';

export interface PieceTemplate {
  id: ShapeId;
  name: string;
  minLevel: number;
  baseColor: string;
  lightColor: string;
  darkColor: string;
  /** Cell coordinates [dx, dy] where dy increases UPWARD from local origin */
  rotations: ReadonlyArray<ReadonlyArray<readonly [number, number]>>;
}

export interface GridCell {
  shapeId: ShapeId;
  baseColor: string;
  lightColor: string;
  darkColor: string;
  playerId: string;
  playerColor: string;
  placedAt: number;
}

export interface ActiveBlokPiece {
  shapeId: ShapeId;
  rotation: number;
  col: number;
  /** Floating-point row coordinate (increases upward; 0 is ground floor) */
  y: number;
}

export interface DifficultyConfig {
  level: number;
  label: string;
  speedRowsPerSec: number;
  unlockedExtraShapes: boolean;
}

export const PIECE_TEMPLATES: Record<ShapeId, PieceTemplate> = {
  I: {
    id: 'I',
    name: 'Kiriş',
    minLevel: 1,
    baseColor: '#2563EB',
    lightColor: '#60A5FA',
    darkColor: '#1E40AF',
    rotations: [
      [[0, 0], [1, 0], [2, 0], [3, 0]],
      [[1, 0], [1, 1], [1, 2], [1, 3]],
      [[0, 1], [1, 1], [2, 1], [3, 1]],
      [[2, 0], [2, 1], [2, 2], [2, 3]],
    ],
  },
  O: {
    id: 'O',
    name: 'Kare Blok',
    minLevel: 1,
    baseColor: '#F59E0B',
    lightColor: '#FCD34D',
    darkColor: '#B45309',
    rotations: [
      [[0, 0], [1, 0], [0, 1], [1, 1]],
      [[0, 0], [1, 0], [0, 1], [1, 1]],
      [[0, 0], [1, 0], [0, 1], [1, 1]],
      [[0, 0], [1, 0], [0, 1], [1, 1]],
    ],
  },
  T: {
    id: 'T',
    name: 'Kemer',
    minLevel: 1,
    baseColor: '#10B981',
    lightColor: '#6EE7B7',
    darkColor: '#047857',
    rotations: [
      [[0, 0], [1, 0], [2, 0], [1, 1]],
      [[1, 0], [1, 1], [1, 2], [2, 1]],
      [[0, 1], [1, 1], [2, 1], [1, 0]],
      [[1, 0], [1, 1], [1, 2], [0, 1]],
    ],
  },
  L: {
    id: 'L',
    name: 'Köşe L',
    minLevel: 1,
    baseColor: '#F97316',
    lightColor: '#FDBA74',
    darkColor: '#C2410C',
    rotations: [
      [[0, 0], [1, 0], [2, 0], [2, 1]],
      [[1, 0], [1, 1], [1, 2], [2, 0]],
      [[0, 0], [0, 1], [1, 1], [2, 1]],
      [[0, 2], [1, 0], [1, 1], [1, 2]],
    ],
  },
  J: {
    id: 'J',
    name: 'Ters Köşe',
    minLevel: 1,
    baseColor: '#0EA5E9',
    lightColor: '#7DD3FC',
    darkColor: '#0369A1',
    rotations: [
      [[0, 0], [1, 0], [2, 0], [0, 1]],
      [[1, 0], [1, 1], [1, 2], [2, 2]],
      [[0, 1], [1, 1], [2, 1], [2, 0]],
      [[0, 0], [1, 0], [1, 1], [1, 2]],
    ],
  },
  S: {
    id: 'S',
    name: 'Basamak S',
    minLevel: 1,
    baseColor: '#EC4899',
    lightColor: '#F9A8D4',
    darkColor: '#9D174D',
    rotations: [
      [[0, 0], [1, 0], [1, 1], [2, 1]],
      [[1, 0], [1, 1], [0, 1], [0, 2]],
      [[0, 0], [1, 0], [1, 1], [2, 1]],
      [[1, 0], [1, 1], [0, 1], [0, 2]],
    ],
  },
  Z: {
    id: 'Z',
    name: 'Basamak Z',
    minLevel: 1,
    baseColor: '#8B5CF6',
    lightColor: '#C4B5FD',
    darkColor: '#5B21B6',
    rotations: [
      [[1, 0], [2, 0], [0, 1], [1, 1]],
      [[0, 0], [0, 1], [1, 1], [1, 2]],
      [[1, 0], [2, 0], [0, 1], [1, 1]],
      [[0, 0], [0, 1], [1, 1], [1, 2]],
    ],
  },
  U: {
    id: 'U',
    name: 'U-Köprü',
    minLevel: 3,
    baseColor: '#14B8A6',
    lightColor: '#5EEAD4',
    darkColor: '#0F766E',
    rotations: [
      [[0, 0], [1, 0], [2, 0], [0, 1], [2, 1]],
      [[0, 0], [1, 0], [0, 1], [0, 2], [1, 2]],
      [[0, 0], [2, 0], [0, 1], [1, 1], [2, 1]],
      [[0, 0], [1, 0], [1, 1], [0, 2], [1, 2]],
    ],
  },
  PLUS: {
    id: 'PLUS',
    name: 'Artı Blok',
    minLevel: 4,
    baseColor: '#E11D48',
    lightColor: '#FDA4AF',
    darkColor: '#9F1239',
    rotations: [
      [[1, 0], [0, 1], [1, 1], [2, 1], [1, 2]],
      [[1, 0], [0, 1], [1, 1], [2, 1], [1, 2]],
      [[1, 0], [0, 1], [1, 1], [2, 1], [1, 2]],
      [[1, 0], [0, 1], [1, 1], [2, 1], [1, 2]],
    ],
  },
  BIGL: {
    id: 'BIGL',
    name: 'Büyük Köşe',
    minLevel: 5,
    baseColor: '#CA8A04',
    lightColor: '#FDE047',
    darkColor: '#854D0E',
    rotations: [
      [[0, 0], [1, 0], [2, 0], [0, 1], [0, 2]],
      [[0, 0], [0, 1], [0, 2], [1, 2], [2, 2]],
      [[2, 0], [2, 1], [0, 2], [1, 2], [2, 2]],
      [[0, 0], [1, 0], [2, 0], [2, 1], [2, 2]],
    ],
  },
};

export function createEmptyGrid(): (GridCell | null)[][] {
  return Array.from({ length: BLOK_TOTAL_ROWS }, () =>
    Array.from({ length: BLOK_COLS }, () => null)
  );
}

/** Progressive endless difficulty based on total placed pieces */
export function getDifficultyForCount(placedCount: number): DifficultyConfig {
  const level = Math.floor(placedCount / 6) + 1;
  const speedRowsPerSec = Math.min(5.2, 1.5 + (level - 1) * 0.34);
  const label =
    level <= 2
      ? 'Başlangıç'
      : level <= 4
        ? 'Hızlanıyor'
        : level <= 6
          ? 'Zorlu Tempo'
          : 'Usta Hız';

  return {
    level,
    label,
    speedRowsPerSec,
    unlockedExtraShapes: level >= 3,
  };
}

/** Draw next piece based on current difficulty level (unleashes trickier shapes at higher levels) */
export function drawEndlessPiece(level: number, recentShape?: ShapeId | null): ShapeId {
  const pool = (Object.keys(PIECE_TEMPLATES) as ShapeId[]).filter(
    (id) => PIECE_TEMPLATES[id].minLevel <= level
  );
  const filtered = pool.length > 1 && recentShape ? pool.filter((id) => id !== recentShape) : pool;
  return filtered[Math.floor(Math.random() * filtered.length)] ?? 'I';
}

export function getShapeCells(
  shapeId: ShapeId,
  rotation: number
): ReadonlyArray<readonly [number, number]> {
  const tpl = PIECE_TEMPLATES[shapeId];
  return tpl.rotations[((rotation % 4) + 4) % 4];
}

export function getShapeBounds(shapeId: ShapeId, rotation: number): {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  width: number;
  height: number;
} {
  const cells = getShapeCells(shapeId, rotation);
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const [dx, dy] of cells) {
    if (dx < minX) minX = dx;
    if (dx > maxX) maxX = dx;
    if (dy < minY) minY = dy;
    if (dy > maxY) maxY = dy;
  }
  return {
    minX,
    maxX,
    minY,
    maxY,
    width: maxX - minX + 1,
    height: maxY - minY + 1,
  };
}

export function canPlaceAt(
  grid: (GridCell | null)[][],
  shapeId: ShapeId,
  rotation: number,
  col: number,
  rowInt: number
): boolean {
  const cells = getShapeCells(shapeId, rotation);
  for (const [dx, dy] of cells) {
    const c = col + dx;
    const r = rowInt + dy;
    if (c < 0 || c >= BLOK_COLS || r < 0) return false;
    if (r < BLOK_TOTAL_ROWS && grid[r][c] !== null) return false;
  }
  return true;
}

export function clampColForPiece(shapeId: ShapeId, rotation: number, desiredCol: number): number {
  const bounds = getShapeBounds(shapeId, rotation);
  const minCol = -bounds.minX;
  const maxCol = BLOK_COLS - 1 - bounds.maxX;
  return Math.max(minCol, Math.min(maxCol, desiredCol));
}

export function getLandingRow(
  grid: (GridCell | null)[][],
  shapeId: ShapeId,
  rotation: number,
  col: number,
  currentY: number
): number {
  let r = Math.floor(currentY);
  while (r < BLOK_TOTAL_ROWS - 1 && !canPlaceAt(grid, shapeId, rotation, col, r)) {
    r++;
  }
  while (r > 0 && canPlaceAt(grid, shapeId, rotation, col, r - 1)) {
    r--;
  }
  return r;
}

export function rotatePieceWithKick(
  grid: (GridCell | null)[][],
  piece: ActiveBlokPiece
): ActiveBlokPiece | null {
  const nextRot = (piece.rotation + 1) % 4;
  const rowCheck = Math.floor(piece.y);
  const kicks = [0, -1, 1, -2, 2];

  for (const kick of kicks) {
    const testCol = piece.col + kick;
    if (canPlaceAt(grid, piece.shapeId, nextRot, testCol, rowCheck)) {
      return {
        ...piece,
        rotation: nextRot,
        col: testCol,
      };
    }
  }
  return null;
}

export function getTowerHeight(grid: (GridCell | null)[][]): number {
  for (let r = BLOK_TOTAL_ROWS - 1; r >= 0; r--) {
    for (let c = 0; c < BLOK_COLS; c++) {
      if (grid[r][c] !== null) return r + 1;
    }
  }
  return 0;
}

/** Clears all completely filled horizontal rows (classic block puzzle mechanic) and shifts upper rows down */
export function clearCompletedRows(grid: (GridCell | null)[][]): {
  clearedRows: number[];
  clearedCount: number;
} {
  const clearedRows: number[] = [];
  for (let r = 0; r < BLOK_TOTAL_ROWS; r++) {
    let complete = true;
    for (let c = 0; c < BLOK_COLS; c++) {
      if (grid[r][c] === null) {
        complete = false;
        break;
      }
    }
    if (complete) {
      clearedRows.push(r);
    }
  }

  if (clearedRows.length === 0) {
    return { clearedRows, clearedCount: 0 };
  }

  const remaining = grid.filter((_, idx) => !clearedRows.includes(idx));
  while (remaining.length < BLOK_TOTAL_ROWS) {
    remaining.push(Array.from({ length: BLOK_COLS }, () => null));
  }
  for (let r = 0; r < BLOK_TOTAL_ROWS; r++) {
    grid[r] = remaining[r];
  }

  return { clearedRows, clearedCount: clearedRows.length };
}

/** Compute packing density (0-100%) inside the occupied height */
export function getPackingDensity(grid: (GridCell | null)[][]): number {
  const h = getTowerHeight(grid);
  if (h === 0) return 100;
  let filled = 0;
  const limit = Math.min(h, BLOK_CEILING_ROWS);
  for (let r = 0; r < limit; r++) {
    for (let c = 0; c < BLOK_COLS; c++) {
      if (grid[r][c] !== null) filled++;
    }
  }
  return Math.round((filled / (limit * BLOK_COLS)) * 100);
}
