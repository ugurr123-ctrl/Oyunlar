export type DominoMode = 'duel-2' | 'free-3' | 'free-4' | 'team-2v2';

export interface DominoTile {
  id: string;
  a: number; // 0..6
  b: number; // 0..6
}

export interface PlacedDomino {
  tile: DominoTile;
  /** Value exposed on the side facing toward the chain's LEFT end */
  leftVal: number;
  /** Value exposed on the side facing toward the chain's RIGHT end */
  rightVal: number;
  isDouble: boolean;
  placedById: string;
  /** True for the opening tile placed on the empty table; stays anchored at (0, 0) */
  isAnchor?: boolean;
}

export interface DominoSeat {
  id: string;
  name: string;
  isBot: boolean;
  team: 'A' | 'B' | null; // Used in 2v2 team mode
  hand: DominoTile[];
}

export interface DominoModeConfig {
  id: DominoMode;
  label: string;
  shortDesc: string;
  seatCount: number;
  tilesPerPlayer: number;
  isTeam: boolean;
}

export const DOMINO_MODES: DominoModeConfig[] = [
  {
    id: 'duel-2',
    label: '2 Kişilik Düello',
    shortDesc: '1’e 1 · 7’şer taş · Stoktan çekmeli',
    seatCount: 2,
    tilesPerPlayer: 7,
    isTeam: false,
  },
  {
    id: 'free-3',
    label: '3 Kişilik Serbest',
    shortDesc: 'Herkes tek · 7’şer taş · 7 taş stok',
    seatCount: 3,
    tilesPerPlayer: 7,
    isTeam: false,
  },
  {
    id: 'free-4',
    label: '4 Kişilik Serbest',
    shortDesc: 'Herkes tek · 6’şar taş · 4 taş stok',
    seatCount: 4,
    tilesPerPlayer: 6,
    isTeam: false,
  },
  {
    id: 'team-2v2',
    label: '4 Kişilik Eşli (2’ye 2)',
    shortDesc: '2 Takım · Tüm 28 taş dağıtılır · Stoksuz',
    seatCount: 4,
    tilesPerPlayer: 7,
    isTeam: true,
  },
];

export function createDominoSet(): DominoTile[] {
  const tiles: DominoTile[] = [];
  for (let a = 0; a <= 6; a++) {
    for (let b = a; b <= 6; b++) {
      tiles.push({ id: `d-${a}-${b}`, a, b });
    }
  }
  for (let i = tiles.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [tiles[i], tiles[j]] = [tiles[j], tiles[i]];
  }
  return tiles;
}

export function getChainEnds(chain: PlacedDomino[]): { left: number | null; right: number | null } {
  if (chain.length === 0) return { left: null, right: null };
  return {
    left: chain[0].leftVal,
    right: chain[chain.length - 1].rightVal,
  };
}

export type PlayableSide = 'left' | 'right' | 'both' | 'none';

export function getPlayableSide(tile: DominoTile, chain: PlacedDomino[]): PlayableSide {
  if (chain.length === 0) return 'left'; // Empty table accepts any tile cleanly
  const { left, right } = getChainEnds(chain);
  const canLeft = tile.a === left || tile.b === left;
  const canRight = tile.a === right || tile.b === right;
  if (canLeft && canRight) return 'both';
  if (canLeft) return 'left';
  if (canRight) return 'right';
  return 'none';
}

export function hasAnyPlayableTile(hand: DominoTile[], chain: PlacedDomino[]): boolean {
  return hand.some((t) => getPlayableSide(t, chain) !== 'none');
}

/**
 * Automatically rotates the tile so its matching half connects seamlessly to the chosen end.
 */
export function placeTileOnChain(
  chain: PlacedDomino[],
  tile: DominoTile,
  side: 'left' | 'right',
  placedById: string
): PlacedDomino[] {
  const isDouble = tile.a === tile.b;

  if (chain.length === 0) {
    return [
      {
        tile,
        leftVal: tile.a,
        rightVal: tile.b,
        isDouble,
        placedById,
        isAnchor: true,
      },
    ];
  }

  const { left, right } = getChainEnds(chain);

  if (side === 'left') {
    // New tile goes to index 0; its rightVal MUST equal current left end
    const rightVal = left!;
    const leftVal = tile.a === rightVal ? tile.b : tile.a;
    return [
      { tile, leftVal, rightVal, isDouble, placedById },
      ...chain,
    ];
  }

  // New tile goes to end of array; its leftVal MUST equal current right end
  const leftVal = right!;
  const rightVal = tile.a === leftVal ? tile.b : tile.a;
  return [
    ...chain,
    { tile, leftVal, rightVal, isDouble, placedById },
  ];
}

export function sumHandPips(hand: DominoTile[]): number {
  return hand.reduce((acc, t) => acc + t.a + t.b, 0);
}

/** Smart bot move selection: prioritizes high-pip tiles and doubles first to reduce block risk */
export function chooseBotDominoMove(
  hand: DominoTile[],
  chain: PlacedDomino[]
): { tile: DominoTile; side: 'left' | 'right' } | null {
  const options: Array<{ tile: DominoTile; side: 'left' | 'right'; score: number }> = [];

  for (const tile of hand) {
    const match = getPlayableSide(tile, chain);
    if (match === 'none') continue;
    const pipTotal = tile.a + tile.b;
    const doubleBonus = tile.a === tile.b ? 5 : 0;

    if (match === 'left' || match === 'both') {
      options.push({ tile, side: 'left', score: pipTotal + doubleBonus });
    }
    if (match === 'right' || match === 'both') {
      options.push({ tile, side: 'right', score: pipTotal + doubleBonus });
    }
  }

  if (options.length === 0) return null;
  options.sort((a, b) => b.score - a.score);
  return { tile: options[0].tile, side: options[0].side };
}

/**
 * Serpentine tabletop coordinate generator!
 * Keeps up to all 28 domino tiles gracefully folded in S-shaped rows on the table
 * so every pip stays crisp and readable even on a 320px mobile screen.
 */
export interface LayoutDominoNode {
  item: PlacedDomino;
  index: number;
  cx: number;
  cy: number;
  /** Angle in degrees: 0 = leftVal on left, rightVal on right; 180 = reversed; 90/-90 = vertical */
  angle: number;
  width: number;
  height: number;
}

export interface SerpentineLayout {
  nodes: LayoutDominoNode[];
  leftDropPos: { x: number; y: number };
  rightDropPos: { x: number; y: number };
  viewBox: { minX: number; minY: number; width: number; height: number };
}

const TILE_LONG = 74;
const TILE_SHORT = 38;
const TILE_GAP = 4;

export function computeSerpentineLayout(
  chain: PlacedDomino[],
  maxHalfSpan = 165
): SerpentineLayout {
  if (chain.length === 0) {
    return {
      nodes: [],
      leftDropPos: { x: 0, y: 0 },
      rightDropPos: { x: 0, y: 0 },
      viewBox: { minX: -210, minY: -130, width: 420, height: 260 },
    };
  }

  // Locate fixed opening anchor tile so previously placed tiles NEVER move or shift
  let anchorIdx = chain.findIndex((c) => c.isAnchor);
  if (anchorIdx < 0) anchorIdx = 0;

  const anchorItem = chain[anchorIdx];
  const anchorW = anchorItem.isDouble ? TILE_SHORT : TILE_LONG;
  const anchorH = anchorItem.isDouble ? TILE_LONG : TILE_SHORT;
  const anchorNode: LayoutDominoNode = {
    item: anchorItem,
    index: anchorIdx,
    cx: 0,
    cy: 0,
    angle: anchorItem.isDouble ? 90 : 0,
    width: anchorW,
    height: anchorH,
  };

  const nodeMap = new Map<number, LayoutDominoNode>();
  nodeMap.set(anchorIdx, anchorNode);

  // ---- RIGHT BRANCH (anchorIdx + 1 .. N - 1): grows RIGHT, turns DOWN (+Y) ----
  let rDir: 1 | -1 = 1;
  let rCursorX = anchorW / 2 + TILE_GAP;
  let rCursorY = 0;
  let rPrev: LayoutDominoNode = anchorNode;

  for (let i = anchorIdx + 1; i < chain.length; i++) {
    const item = chain[i];
    const wouldExceed =
      (rDir === 1 && rCursorX + TILE_LONG > maxHalfSpan) ||
      (rDir === -1 && rCursorX - TILE_LONG < -maxHalfSpan);

    if (wouldExceed && !item.isDouble) {
      const turnX = rPrev.cx + rDir * (rPrev.width / 2 - TILE_SHORT / 2);
      const turnY = rPrev.cy + rPrev.height / 2 + TILE_GAP + TILE_LONG / 2;
      const turnNode: LayoutDominoNode = {
        item,
        index: i,
        cx: turnX,
        cy: turnY,
        angle: 90,
        width: TILE_SHORT,
        height: TILE_LONG,
      };
      nodeMap.set(i, turnNode);
      rPrev = turnNode;
      rDir = (rDir * -1) as 1 | -1;
      rCursorY = turnY + TILE_LONG / 2 - TILE_SHORT / 2;
      rCursorX = turnX + rDir * (TILE_SHORT / 2 + TILE_GAP);
      continue;
    }

    const w = item.isDouble ? TILE_SHORT : TILE_LONG;
    const h = item.isDouble ? TILE_LONG : TILE_SHORT;
    const cx = rCursorX + rDir * (w / 2);
    const cy = rCursorY;
    const angle = item.isDouble ? 90 : rDir === 1 ? 0 : 180;
    const node: LayoutDominoNode = { item, index: i, cx, cy, angle, width: w, height: h };
    nodeMap.set(i, node);
    rPrev = node;
    rCursorX = cx + rDir * (w / 2 + TILE_GAP);
  }

  const rightDropPos = {
    x: rCursorX + rDir * 24,
    y: rCursorY,
  };

  // ---- LEFT BRANCH (anchorIdx - 1 .. 0): grows LEFT, turns UP (-Y) ----
  let lDir: 1 | -1 = -1;
  let lCursorX = -(anchorW / 2 + TILE_GAP);
  let lCursorY = 0;
  let lPrev: LayoutDominoNode = anchorNode;

  for (let i = anchorIdx - 1; i >= 0; i--) {
    const item = chain[i];
    const wouldExceed =
      (lDir === -1 && lCursorX - TILE_LONG < -maxHalfSpan) ||
      (lDir === 1 && lCursorX + TILE_LONG > maxHalfSpan);

    if (wouldExceed && !item.isDouble) {
      const turnX = lPrev.cx + lDir * (lPrev.width / 2 - TILE_SHORT / 2);
      const turnY = lPrev.cy - lPrev.height / 2 - TILE_GAP - TILE_LONG / 2;
      const turnNode: LayoutDominoNode = {
        item,
        index: i,
        cx: turnX,
        cy: turnY,
        angle: 90,
        width: TILE_SHORT,
        height: TILE_LONG,
      };
      nodeMap.set(i, turnNode);
      lPrev = turnNode;
      lDir = (lDir * -1) as 1 | -1;
      lCursorY = turnY - TILE_LONG / 2 + TILE_SHORT / 2;
      lCursorX = turnX + lDir * (TILE_SHORT / 2 + TILE_GAP);
      continue;
    }

    const w = item.isDouble ? TILE_SHORT : TILE_LONG;
    const h = item.isDouble ? TILE_LONG : TILE_SHORT;
    const cx = lCursorX + lDir * (w / 2);
    const cy = lCursorY;
    // Left branch: incoming side is rightVal, outgoing open side is leftVal
    // Going left (lDir === -1): angle 0 puts rightVal on right (incoming) and leftVal on left (open)
    // Going right (lDir === +1): angle 180 puts rightVal on left (incoming) and leftVal on right (open)
    const angle = item.isDouble ? 90 : lDir === -1 ? 0 : 180;
    const node: LayoutDominoNode = { item, index: i, cx, cy, angle, width: w, height: h };
    nodeMap.set(i, node);
    lPrev = node;
    lCursorX = cx + lDir * (w / 2 + TILE_GAP);
  }

  const leftDropPos = {
    x: lCursorX + lDir * 24,
    y: lCursorY,
  };

  // Emit nodes in chain order 0..N-1
  const nodes: LayoutDominoNode[] = [];
  for (let i = 0; i < chain.length; i++) {
    const n = nodeMap.get(i);
    if (n) nodes.push(n);
  }

  let minX = Math.min(leftDropPos.x - 32, rightDropPos.x - 32);
  let maxX = Math.max(leftDropPos.x + 32, rightDropPos.x + 32);
  let minY = Math.min(leftDropPos.y - 32, rightDropPos.y - 32);
  let maxY = Math.max(leftDropPos.y + 32, rightDropPos.y + 32);

  for (const n of nodes) {
    minX = Math.min(minX, n.cx - n.width / 2);
    maxX = Math.max(maxX, n.cx + n.width / 2);
    minY = Math.min(minY, n.cy - n.height / 2);
    maxY = Math.max(maxY, n.cy + n.height / 2);
  }

  const pad = 38;
  const rawW = maxX - minX + pad * 2;
  const rawH = maxY - minY + pad * 2;
  const width = Math.max(420, rawW);
  const height = Math.max(250, rawH);
  const centerX = (minX + maxX) / 2;
  const centerY = (minY + maxY) / 2;

  return {
    nodes,
    leftDropPos,
    rightDropPos,
    viewBox: {
      minX: centerX - width / 2,
      minY: centerY - height / 2,
      width,
      height,
    },
  };
}
