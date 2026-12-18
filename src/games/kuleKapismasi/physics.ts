export const GROUND_HALF_W = 4.2;
export const GROUND_WIDTH = GROUND_HALF_W * 2;
export const PLAYFIELD_HALF_W = 4.6;

export type KuleMaterial =
  | 'oak'
  | 'marble'
  | 'brass'
  | 'basalt'
  | 'steel'
  | 'cedar'
  | 'terracotta'
  | 'walnut';

export type ShapeKind =
  | 'beam'
  | 'l_shape'
  | 't_shape'
  | 'u_arch'
  | 'wedge'
  | 'cylinder'
  | 'cross'
  | 'pillar'
  | 'cube'
  | 'stairs'
  | 'gold_cap'
  | 'wide_bridge';

/** Axis-aligned box in local shape coordinates centered around (0, 0) */
export interface LocalBox {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
  massWeight?: number;
}

export interface KulePieceArchetype {
  id: string;
  name: string;
  kind: ShapeKind;
  material: KuleMaterial;
  weightKg: number;
  impactLabel: string;
  /** Compound boxes in orientation 0 (world units, centered around (0,0)) */
  boxes: LocalBox[];
  /** True if 90° rotation meaningfully changes the shape */
  canRotate: boolean;
}

export interface ActiveKulePiece {
  archetype: KulePieceArchetype;
  /** 0 = 0°, 1 = 90° CW, 2 = 180°, 3 = 270° CW */
  rotation: 0 | 1 | 2 | 3;
}

export interface WorldBox {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
  massWeight: number;
}

export interface PlacedKuleBlock {
  id: string;
  archetype: KulePieceArchetype;
  rotation: 0 | 1 | 2 | 3;
  /** World X of the shape's local origin */
  x: number;
  /** World Y of the shape's lowest bounding edge (resting elevation) */
  y: number;
  w: number;
  h: number;
  /** Offset from x to geometric bounding-box center */
  centerOffsetX: number;
  /** Offset from y to local origin Y */
  originOffsetY: number;
  /** Center of mass relative to x */
  comOffsetX: number;
  weightKg: number;
  playerId: string;
  playerColor: string;
  playerName: string;
}

export type StabilityStatus = 'safe' | 'risky' | 'collapse';

export interface StabilityEvaluation {
  hasSupport: boolean;
  restY: number;
  projectedTopY: number;
  balancePercent: number;
  status: StabilityStatus;
  pivotX: number;
  pivotY: number;
  collapseDir: -1 | 1;
}

export interface FallingBody {
  block: PlacedKuleBlock;
  cx: number;
  cy: number;
  vx: number;
  vy: number;
  angle: number;
  omega: number;
  settled: boolean;
}

export const KULE_ARCHETYPES: KulePieceArchetype[] = [
  {
    id: 'oak-beam',
    name: 'Meşe Kiriş',
    kind: 'beam',
    material: 'oak',
    weightKg: 2.4,
    impactLabel: 'Geniş · Düz',
    canRotate: true,
    boxes: [{ x0: -1.55, x1: 1.55, y0: -0.34, y1: 0.34 }],
  },
  {
    id: 'brass-l',
    name: 'L-Köşe',
    kind: 'l_shape',
    material: 'brass',
    weightKg: 4.4,
    impactLabel: 'Asimetrik · Köşeli',
    canRotate: true,
    // Horizontal foot + left vertical arm
    boxes: [
      { x0: -1.05, x1: 1.05, y0: -0.82, y1: -0.22 },
      { x0: -1.05, x1: -0.35, y0: -0.22, y1: 0.82 },
    ],
  },
  {
    id: 'marble-t',
    name: 'T-Kemer',
    kind: 't_shape',
    material: 'marble',
    weightKg: 4.1,
    impactLabel: 'Kilit · Dengeli',
    canRotate: true,
    // Wide top cap + central vertical stem
    boxes: [
      { x0: -1.2, x1: 1.2, y0: 0.12, y1: 0.72 },
      { x0: -0.38, x1: 0.38, y0: -0.72, y1: 0.12 },
    ],
  },
  {
    id: 'basalt-u',
    name: 'U-Köprü',
    kind: 'u_arch',
    material: 'basalt',
    weightKg: 4.8,
    impactLabel: 'Kemer · Çift Ayak',
    canRotate: true,
    // Top bridge + two side legs leaving hollow arch gap below
    boxes: [
      { x0: -1.25, x1: 1.25, y0: 0.16, y1: 0.76 },
      { x0: -1.25, x1: -0.68, y0: -0.76, y1: 0.16 },
      { x0: 0.68, x1: 1.25, y0: -0.76, y1: 0.16 },
    ],
  },
  {
    id: 'terracotta-wedge',
    name: 'Üçgen Prizma',
    kind: 'wedge',
    material: 'terracotta',
    weightKg: 3.1,
    impactLabel: 'Sivri Tepe · Zorlu',
    canRotate: true,
    // Stepped trapezoid approximation for accurate top/bottom contact span
    boxes: [
      { x0: -1.1, x1: 1.1, y0: -0.66, y1: -0.18, massWeight: 1.4 },
      { x0: -0.66, x1: 0.66, y0: -0.18, y1: 0.28, massWeight: 1.0 },
      { x0: -0.26, x1: 0.26, y0: 0.28, y1: 0.66, massWeight: 0.5 },
    ],
  },
  {
    id: 'walnut-drum',
    name: 'Ceviz Tambur',
    kind: 'cylinder',
    material: 'walnut',
    weightKg: 3.3,
    impactLabel: 'Yuvarlak · Dar Temas',
    canRotate: false,
    // Narrow bottom & top contact zones with wide middle barrel
    boxes: [
      { x0: -0.34, x1: 0.34, y0: -0.62, y1: -0.34, massWeight: 0.6 },
      { x0: -0.62, x1: 0.62, y0: -0.34, y1: 0.34, massWeight: 1.6 },
      { x0: -0.34, x1: 0.34, y0: 0.34, y1: 0.62, massWeight: 0.6 },
    ],
  },
  {
    id: 'steel-cross',
    name: 'Çelik Artı',
    kind: 'cross',
    material: 'steel',
    weightKg: 5.4,
    impactLabel: 'Ağır · Çok Yönlü',
    canRotate: false,
    boxes: [
      { x0: -1.05, x1: 1.05, y0: -0.32, y1: 0.32 },
      { x0: -0.32, x1: 0.32, y0: -1.05, y1: 1.05 },
    ],
  },
  {
    id: 'cedar-pillar',
    name: 'Sedir Sütun',
    kind: 'pillar',
    material: 'cedar',
    weightKg: 1.9,
    impactLabel: 'Hafif · Çok Yüksek',
    canRotate: true,
    boxes: [{ x0: -0.46, x1: 0.46, y0: -0.96, y1: 0.96 }],
  },
  {
    id: 'marble-cube',
    name: 'Mermer Küp',
    kind: 'cube',
    material: 'marble',
    weightKg: 4.6,
    impactLabel: 'Ağır · Sağlam',
    canRotate: false,
    boxes: [{ x0: -0.66, x1: 0.66, y0: -0.66, y1: 0.66 }],
  },
  {
    id: 'oak-stairs',
    name: 'Zikzak Basamak',
    kind: 'stairs',
    material: 'terracotta',
    weightKg: 3.6,
    impactLabel: 'Kademeli · Şaşırtıcı',
    canRotate: true,
    boxes: [
      { x0: -1.15, x1: 0.25, y0: -0.58, y1: 0.0 },
      { x0: -0.25, x1: 1.15, y0: 0.0, y1: 0.58 },
    ],
  },
  {
    id: 'gold-stabilizer',
    name: 'Altın Denge Külçesi',
    kind: 'gold_cap',
    material: 'brass',
    weightKg: 5.8,
    impactLabel: 'Bonus · Dengeleyici',
    canRotate: true,
    boxes: [{ x0: -1.85, x1: 1.85, y0: -0.3, y1: 0.3 }],
  },
  {
    id: 'tall-bridge',
    name: 'Yüksek Kemer',
    kind: 'wide_bridge',
    material: 'oak',
    weightKg: 3.4,
    impactLabel: 'Geniş · Yüksek Boşluk',
    canRotate: true,
    boxes: [
      { x0: -1.5, x1: 1.5, y0: 0.32, y1: 0.84 },
      { x0: -1.5, x1: -0.98, y0: -0.84, y1: 0.32 },
      { x0: 0.98, x1: 1.5, y0: -0.84, y1: 0.32 },
    ],
  },
];

function rotateLocalBox(box: LocalBox, rotation: 0 | 1 | 2 | 3): LocalBox {
  // Clockwise rotation in math (x right, y up): (x, y) -> (y, -x)
  let x0 = box.x0;
  let x1 = box.x1;
  let y0 = box.y0;
  let y1 = box.y1;

  for (let step = 0; step < rotation; step++) {
    const nx0 = Math.min(y0, y1);
    const nx1 = Math.max(y0, y1);
    const ny0 = Math.min(-x0, -x1);
    const ny1 = Math.max(-x0, -x1);
    x0 = nx0;
    x1 = nx1;
    y0 = ny0;
    y1 = ny1;
  }

  return { x0, x1, y0, y1, massWeight: box.massWeight };
}

export interface OrientedShapeGeometry {
  /** Boxes shifted so lowest y0 === 0, centered horizontally around local X=0 */
  boxes: WorldBox[];
  minX: number;
  maxX: number;
  w: number;
  h: number;
  originOffsetY: number;
  comOffsetX: number;
}

export function getOrientedGeometry(piece: ActiveKulePiece): OrientedShapeGeometry {
  const rotated = piece.archetype.boxes.map((b) => rotateLocalBox(b, piece.rotation));

  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;

  for (const b of rotated) {
    if (b.x0 < minX) minX = b.x0;
    if (b.x1 > maxX) maxX = b.x1;
    if (b.y0 < minY) minY = b.y0;
    if (b.y1 > maxY) maxY = b.y1;
  }

  const midX = (minX + maxX) / 2;
  let totalAreaWeight = 0;
  let weightedX = 0;

  const boxes: WorldBox[] = rotated.map((b) => {
    const nx0 = b.x0 - midX;
    const nx1 = b.x1 - midX;
    const ny0 = b.y0 - minY;
    const ny1 = b.y1 - minY;
    const area = (nx1 - nx0) * (ny1 - ny0) * (b.massWeight ?? 1);
    totalAreaWeight += area;
    weightedX += area * ((nx0 + nx1) / 2);
    return { x0: nx0, x1: nx1, y0: ny0, y1: ny1, massWeight: area };
  });

  return {
    boxes,
    minX: minX - midX,
    maxX: maxX - midX,
    w: maxX - minX,
    h: maxY - minY,
    originOffsetY: -minY,
    comOffsetX: totalAreaWeight > 0 ? weightedX / totalAreaWeight : 0,
  };
}

export function getBlockWorldBoxes(block: PlacedKuleBlock): WorldBox[] {
  const geom = getOrientedGeometry({
    archetype: block.archetype,
    rotation: block.rotation,
  });
  return geom.boxes.map((b) => ({
    x0: b.x0 + block.x,
    x1: b.x1 + block.x,
    y0: b.y0 + block.y,
    y1: b.y1 + block.y,
    massWeight: b.massWeight,
  }));
}

export function drawRandomKulePiece(previousId?: string): ActiveKulePiece {
  const candidates = KULE_ARCHETYPES.filter((a) => a.id !== previousId);
  const chosen = candidates[Math.floor(Math.random() * candidates.length)] ?? KULE_ARCHETYPES[0];
  return { archetype: chosen, rotation: 0 };
}

export function getStatusLabel(status: StabilityStatus): string {
  if (status === 'safe') return 'Güvenli';
  if (status === 'risky') return 'Riskli';
  return 'Devrilir';
}

export function getTowerPeakHeight(stack: PlacedKuleBlock[]): number {
  let maxY = 0;
  for (const b of stack) {
    if (b.y + b.h > maxY) maxY = b.y + b.h;
  }
  return maxY;
}

/**
 * Pure block-on-block geometric equilibrium solver on a SOLID FLAT GROUND FOUNDATION.
 * No tilting seesaw pedestal underneath — stability depends solely on how shapes
 * balance on top of each other as the tower climbs!
 */
export function evaluateTowerStability(
  stack: PlacedKuleBlock[],
  candidate?: { piece: ActiveKulePiece; x: number }
): StabilityEvaluation {
  let restY = 0;
  let hasSupport = true;
  const allBlocks: PlacedKuleBlock[] = [...stack];

  if (candidate) {
    const geom = getOrientedGeometry(candidate.piece);
    const candBoxes = geom.boxes.map((b) => ({
      x0: b.x0 + candidate.x,
      x1: b.x1 + candidate.x,
      y0: b.y0,
      y1: b.y1,
    }));

    // Compute exact landing restY across solid ground AND every existing block's sub-boxes
    let highestRestY = -Infinity;

    // 1. Check solid flat ground foundation [-GROUND_HALF_W, +GROUND_HALF_W]
    for (const cb of candBoxes) {
      const ov = Math.min(cb.x1, GROUND_HALF_W) - Math.max(cb.x0, -GROUND_HALF_W);
      if (ov > 0.05) {
        const yNeeded = -cb.y0; // brings cb.y0 to ground y=0
        if (yNeeded > highestRestY) highestRestY = yNeeded;
      }
    }

    // 2. Check every placed block's sub-boxes
    for (const existing of stack) {
      const exBoxes = getBlockWorldBoxes(existing);
      for (const cb of candBoxes) {
        for (const eb of exBoxes) {
          const ov = Math.min(cb.x1, eb.x1) - Math.max(cb.x0, eb.x0);
          if (ov > 0.05) {
            const yNeeded = eb.y1 - cb.y0;
            if (yNeeded > highestRestY) highestRestY = yNeeded;
          }
        }
      }
    }

    if (!Number.isFinite(highestRestY) || highestRestY < -0.05) {
      return {
        hasSupport: false,
        restY: 0,
        projectedTopY: getTowerPeakHeight(stack),
        balancePercent: 0,
        status: 'collapse',
        pivotX: candidate.x < 0 ? -GROUND_HALF_W : GROUND_HALF_W,
        pivotY: 0,
        collapseDir: candidate.x < 0 ? -1 : 1,
      };
    }

    restY = Math.max(0, highestRestY);

    allBlocks.push({
      id: '__candidate__',
      archetype: candidate.piece.archetype,
      rotation: candidate.piece.rotation,
      x: candidate.x,
      y: restY,
      w: geom.w,
      h: geom.h,
      centerOffsetX: 0,
      originOffsetY: geom.originOffsetY,
      comOffsetX: geom.comOffsetX,
      weightKg: candidate.piece.archetype.weightKg,
      playerId: '__preview__',
      playerColor: '#F59E0B',
      playerName: '',
    });
  }

  const projectedTopY = getTowerPeakHeight(allBlocks);

  if (allBlocks.length === 0) {
    return {
      hasSupport: true,
      restY: 0,
      projectedTopY: 0,
      balancePercent: 100,
      status: 'safe',
      pivotX: 0,
      pivotY: 0,
      collapseDir: 1,
    };
  }

  // Precompute world boxes for all blocks
  const worldBoxesList = allBlocks.map((b) => getBlockWorldBoxes(b));

  // Top-down static load propagation (sort by top elevation descending for interlocked shapes)
  const indices = allBlocks
    .map((_, i) => i)
    .sort((a, b) => allBlocks[b].y + allBlocks[b].h - (allBlocks[a].y + allBlocks[a].h));
  const loadMass = allBlocks.map((b) => b.weightKg);
  const loadMoment = allBlocks.map((b) => b.weightKg * (b.x + b.comOffsetX));

  let worstMargin = 1.0;
  let worstPivotX = 0;
  let worstPivotY = 0;
  let worstDir: -1 | 1 = 1;

  for (const idx of indices) {
    const b = allBlocks[idx];
    const bBoxes = worldBoxesList[idx];
    const totalM = loadMass[idx];
    const comX = totalM > 0 ? loadMoment[idx] / totalM : b.x;

    let supMin = Infinity;
    let supMax = -Infinity;
    let groundMin = Infinity;
    let groundMax = -Infinity;
    const directSupports: Array<{ supIdx: number; ovL: number; ovR: number }> = [];

    // Check ground support contact (solid flat floor!)
    for (const bb of bBoxes) {
      if (Math.abs(bb.y0) <= 0.06) {
        const ovL = Math.max(bb.x0, -GROUND_HALF_W);
        const ovR = Math.min(bb.x1, GROUND_HALF_W);
        if (ovR > ovL + 0.02) {
          if (ovL < groundMin) groundMin = ovL;
          if (ovR > groundMax) groundMax = ovR;
          if (ovL < supMin) supMin = ovL;
          if (ovR > supMax) supMax = ovR;
        }
      }
    }
    const groundSupported = Number.isFinite(groundMin) && groundMax > groundMin;

    // Check block-on-block contact interfaces
    for (let j = 0; j < allBlocks.length; j++) {
      if (j === idx) continue;
      const sBoxes = worldBoxesList[j];
      let blockOvL = Infinity;
      let blockOvR = -Infinity;

      for (const bb of bBoxes) {
        for (const sb of sBoxes) {
          if (Math.abs(sb.y1 - bb.y0) <= 0.07) {
            const ovL = Math.max(bb.x0, sb.x0);
            const ovR = Math.min(bb.x1, sb.x1);
            if (ovR > ovL + 0.02) {
              if (ovL < blockOvL) blockOvL = ovL;
              if (ovR > blockOvR) blockOvR = ovR;
              if (ovL < supMin) supMin = ovL;
              if (ovR > supMax) supMax = ovR;
            }
          }
        }
      }

      if (blockOvR > blockOvL) {
        directSupports.push({ supIdx: j, ovL: blockOvL, ovR: blockOvR });
      }
    }

    if (!Number.isFinite(supMin) || !Number.isFinite(supMax) || supMax <= supMin) {
      worstMargin = -1;
      worstPivotX = b.x;
      worstPivotY = b.y;
      worstDir = comX < b.x ? -1 : 1;
      continue;
    }

    const supCenter = (supMin + supMax) / 2;
    const supHalf = Math.max(0.06, (supMax - supMin) / 2);
    const offset = comX - supCenter;

    // Blocks resting directly on the solid flat ground have forgiving friction;
    // elevated block-on-block interfaces feel genuine height leverage!
    const isOnGround = groundSupported && directSupports.length === 0;
    const leverage = isOnGround ? 0.92 : 1 + Math.min(0.42, b.y * 0.024);
    const margin = 1 - (Math.abs(offset) * leverage) / supHalf;

    if (margin < worstMargin) {
      worstMargin = margin;
      worstDir = offset < 0 ? -1 : 1;
      worstPivotX = offset < 0 ? supMin : supMax;
      worstPivotY = b.y;
    }

    // Transfer load downward to direct supporting blocks (sharing with ground if dual-supported)
    if (directSupports.length > 0) {
      let weightSum = 0;
      if (groundSupported) {
        const gCenter = (groundMin + groundMax) / 2;
        const gSpan = groundMax - groundMin;
        weightSum += gSpan / (0.22 + Math.abs(comX - gCenter));
      }
      const weights = directSupports.map((ds) => {
        const c = (ds.ovL + ds.ovR) / 2;
        const span = ds.ovR - ds.ovL;
        const w = span / (0.22 + Math.abs(comX - c));
        weightSum += w;
        return w;
      });
      directSupports.forEach((ds, k) => {
        const frac = weightSum > 0 ? weights[k] / weightSum : 0;
        if (frac > 0) {
          loadMass[ds.supIdx] += totalM * frac;
          loadMoment[ds.supIdx] += totalM * frac * comX;
        }
      });
    }
  }

  const balancePercent = Math.max(0, Math.min(100, Math.round(worstMargin * 100)));

  let status: StabilityStatus = 'safe';
  if (balancePercent < 16) {
    status = 'collapse';
  } else if (balancePercent < 50) {
    status = 'risky';
  }

  return {
    hasSupport,
    restY,
    projectedTopY,
    balancePercent,
    status,
    pivotX: worstPivotX,
    pivotY: worstPivotY,
    collapseDir: worstDir,
  };
}

export function createCollapseBodies(
  blocks: PlacedKuleBlock[],
  evalResult: StabilityEvaluation
): FallingBody[] {
  return blocks.map((b) => {
    const cx = b.x;
    const cy = b.y + b.h / 2;
    const abovePivot = b.y >= evalResult.pivotY - 0.08;
    const heightAbove = Math.max(0.2, cy - evalResult.pivotY);
    const dir = evalResult.collapseDir;

    if (!abovePivot) {
      return {
        block: b,
        cx,
        cy,
        vx: 0,
        vy: 0,
        angle: 0,
        omega: 0,
        settled: true,
      };
    }

    return {
      block: b,
      cx,
      cy,
      vx: dir * (1.25 + heightAbove * 0.58 + Math.random() * 0.7),
      vy: 0.4 + Math.random() * 0.7,
      angle: 0,
      omega: dir * (1.4 + heightAbove * 0.44 + Math.random() * 1.1),
      settled: false,
    };
  });
}

export function stepCollapseBodies(bodies: FallingBody[], dt: number): void {
  const gravity = 16.0;
  const floorY = 0;

  for (const body of bodies) {
    if (body.settled) continue;
    body.vy -= gravity * dt;
    body.cx += body.vx * dt;
    body.cy += body.vy * dt;
    body.angle += body.omega * dt;

    const halfFoot = Math.min(body.block.w, body.block.h) * 0.42;
    if (body.cy - halfFoot < floorY) {
      body.cy = floorY + halfFoot;
      body.vy = -body.vy * 0.28;
      body.vx *= 0.72;
      body.omega *= 0.65;
      if (Math.abs(body.vy) < 0.35 && Math.abs(body.vx) < 0.2) {
        body.settled = true;
      }
    }
  }
}
