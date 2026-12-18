import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownToLine,
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Crown,
  Eye,
  Maximize2,
  Play,
  Repeat2,
  RotateCcw,
  RotateCw,
  Ruler,
  ShieldCheck,
  Skull,
  Trophy,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { Player, createDefaultPlayers } from '../../types/party';
import { PlayerRosterEditor } from '../../components/PlayerRosterEditor';
import { soundFX } from '../../utils/sound';
import {
  ActiveKulePiece,
  FallingBody,
  GROUND_HALF_W,
  GROUND_WIDTH,
  KuleMaterial,
  PLAYFIELD_HALF_W,
  PlacedKuleBlock,
  ShapeKind,
  StabilityEvaluation,
  createCollapseBodies,
  drawRandomKulePiece,
  evaluateTowerStability,
  getOrientedGeometry,
  getStatusLabel,
  getTowerPeakHeight,
  stepCollapseBodies,
} from './physics';

interface KuleKapismasiGameProps {
  onBackToHub: () => void;
  muted: boolean;
  onToggleMute: () => void;
}

type KulePhase =
  | 'setup'
  | 'playing'
  | 'dropping'
  | 'collapsing'
  | 'handoff'
  | 'round_summary'
  | 'final';

const ROUND_OPTIONS = [1, 5, 10, 20] as const;
const BEST_HEIGHT_KEY = 'partybox_kule_best_height_v2';

function loadBestHeight(): number {
  try {
    const raw = window.localStorage.getItem(BEST_HEIGHT_KEY);
    return raw ? Math.max(0, parseFloat(raw) || 0) : 0;
  } catch {
    return 0;
  }
}

function saveBestHeight(h: number): void {
  try {
    window.localStorage.setItem(BEST_HEIGHT_KEY, h.toFixed(1));
  } catch {
    // Ignore storage error
  }
}

interface DustParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  life: number;
  maxLife: number;
}

interface DroppingState {
  piece: ActiveKulePiece;
  x: number;
  curY: number;
  targetY: number;
  vy: number;
  evaluation: StabilityEvaluation;
  player: Player;
}

interface RoundResultSummary {
  roundNumber: number;
  loserId: string;
  loserName: string;
  loserColor: string;
  peakHeight: number;
  placedCount: number;
  awardedIds: string[];
  newRecord: boolean;
}

const MATERIAL_PALETTE: Record<
  KuleMaterial,
  { top: string; mid: string; dark: string; stroke: string; accent: string }
> = {
  oak: { top: '#C78C58', mid: '#9A6235', dark: '#5E381B', stroke: '#4A2B12', accent: '#E0AC7A' },
  marble: { top: '#F7F4ED', mid: '#E0DBD0', dark: '#B9B2A4', stroke: '#8E877A', accent: '#FFFFFF' },
  brass: { top: '#F7DA88', mid: '#CA9B3B', dark: '#8A631A', stroke: '#6B4B10', accent: '#FCE6A8' },
  basalt: { top: '#545963', mid: '#383C43', dark: '#212429', stroke: '#15171B', accent: '#757C8A' },
  steel: { top: '#94A3B4', mid: '#5D6B7B', dark: '#36404B', stroke: '#232A32', accent: '#C4D0DD' },
  cedar: { top: '#D89660', mid: '#B06C3A', dark: '#6F3F1E', stroke: '#542E14', accent: '#EDB586' },
  terracotta: { top: '#DE8863', mid: '#B75B38', dark: '#75331C', stroke: '#592412', accent: '#F2AE8E' },
  walnut: { top: '#9E6E4A', mid: '#6E462B', dark: '#422716', stroke: '#311C0E', accent: '#C4926B' },
};

/** Renders a sculpted compound shape path inside Canvas centered at (cx, cy) of its bounding box */
function traceShapePath(
  ctx: CanvasRenderingContext2D,
  kind: ShapeKind,
  rotation: 0 | 1 | 2 | 3,
  cx: number,
  cy: number,
  geom: ReturnType<typeof getOrientedGeometry>,
  scale: number
) {
  ctx.save();
  // Local geometry has boxes in [minX..maxX] x [0..h]. Map center (0, h/2) -> (cx, cy)
  const mapX = (lx: number) => cx + lx * scale;
  const mapY = (ly: number) => cy + (geom.h / 2 - ly) * scale;

  if (kind === 'cylinder') {
    const r = (geom.w * scale) / 2;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.restore();
    return;
  }

  if (kind === 'wedge') {
    // True crisp trapezoid/triangle prism rotated cleanly
    const hw = 1.1;
    const hh = 0.66;
    const topHalf = 0.24;
    const rawPts: Array<[number, number]> = [
      [-hw, -hh],
      [hw, -hh],
      [topHalf, hh],
      [-topHalf, hh],
    ];
    const rotPts = rawPts.map(([px, py]) => {
      let x = px;
      let y = py;
      for (let s = 0; s < rotation; s++) {
        const nx = y;
        const ny = -x;
        x = nx;
        y = ny;
      }
      return [x, y] as [number, number];
    });

    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (const [x, y] of rotPts) {
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
    const midX = (minX + maxX) / 2;

    ctx.beginPath();
    rotPts.forEach(([x, y], idx) => {
      const sx = mapX(x - midX);
      const sy = mapY(y - minY);
      if (idx === 0) ctx.moveTo(sx, sy);
      else ctx.lineTo(sx, sy);
    });
    ctx.closePath();
    ctx.restore();
    return;
  }

  // Compound rectilinear shapes (beam, l_shape, t_shape, u_arch, cross, pillar, cube)
  ctx.beginPath();
  for (const b of geom.boxes) {
    const rx = mapX(b.x0);
    const ry = mapY(b.y1);
    const rw = (b.x1 - b.x0) * scale;
    const rh = (b.y1 - b.y0) * scale;
    ctx.roundRect(rx, ry, rw, rh, Math.min(4, Math.min(rw, rh) * 0.16));
  }
  ctx.restore();
}

function MiniShapePreview({ piece, maxDim = 42 }: { piece: ActiveKulePiece | null; maxDim?: number }) {
  if (!piece) return null;
  const geom = getOrientedGeometry(piece);
  const pal = MATERIAL_PALETTE[piece.archetype.material];
  const scale = Math.min((maxDim - 6) / Math.max(0.8, geom.w), (maxDim - 6) / Math.max(0.8, geom.h));
  const svgW = Math.max(24, Math.ceil(geom.w * scale + 8));
  const svgH = Math.max(20, Math.ceil(geom.h * scale + 8));
  const cx = svgW / 2;
  const cy = svgH / 2;

  const toX = (lx: number) => cx + lx * scale;
  const toY = (ly: number) => cy + (geom.h / 2 - ly) * scale;

  return (
    <svg width={svgW} height={svgH} viewBox={`0 0 ${svgW} ${svgH}`} className="shrink-0">
      {piece.archetype.kind === 'cylinder' ? (
        <circle
          cx={cx}
          cy={cy}
          r={(geom.w * scale) / 2}
          fill={pal.mid}
          stroke={pal.stroke}
          strokeWidth={1.6}
        />
      ) : piece.archetype.kind === 'wedge' ? (
        (() => {
          const rawPts: Array<[number, number]> = [
            [-1.1, -0.66],
            [1.1, -0.66],
            [0.24, 0.66],
            [-0.24, 0.66],
          ];
          const rotPts = rawPts.map(([px, py]) => {
            let x = px;
            let y = py;
            for (let s = 0; s < piece.rotation; s++) {
              const nx = y;
              const ny = -x;
              x = nx;
              y = ny;
            }
            return [x, y] as [number, number];
          });
          let minX = Infinity;
          let maxX = -Infinity;
          let minY = Infinity;
          for (const [x, y] of rotPts) {
            if (x < minX) minX = x;
            if (x > maxX) maxX = x;
            if (y < minY) minY = y;
          }
          const midX = (minX + maxX) / 2;
          const points = rotPts.map(([x, y]) => `${toX(x - midX)},${toY(y - minY)}`).join(' ');
          return (
            <polygon
              points={points}
              fill={pal.mid}
              stroke={pal.stroke}
              strokeWidth={1.5}
              strokeLinejoin="round"
            />
          );
        })()
      ) : (
        geom.boxes.map((b, i) => (
          <rect
            key={i}
            x={toX(b.x0)}
            y={toY(b.y1)}
            width={(b.x1 - b.x0) * scale}
            height={(b.y1 - b.y0) * scale}
            rx={2.5}
            fill={pal.mid}
            stroke={pal.stroke}
            strokeWidth={1.2}
          />
        ))
      )}
    </svg>
  );
}

export const KuleKapismasiGame: React.FC<KuleKapismasiGameProps> = ({
  onBackToHub,
  muted,
  onToggleMute,
}) => {
  const [phase, setPhase] = useState<KulePhase>('setup');
  const [players, setPlayers] = useState<Player[]>(() => createDefaultPlayers(4));
  const [totalRounds, setTotalRounds] = useState<number>(5);
  const [passPhonePause, setPassPhonePause] = useState<boolean>(false);
  const [bestHeight, setBestHeight] = useState<number>(() => loadBestHeight());
  const [overviewCamera, setOverviewCamera] = useState<boolean>(false);

  const [currentRound, setCurrentRound] = useState<number>(1);
  const [turnIndex, setTurnIndex] = useState<number>(0);
  const [scores, setScores] = useState<Record<string, number>>({});
  const [collapsesByPlayer, setCollapsesByPlayer] = useState<Record<string, number>>({});
  const [matchPeakHeight, setMatchPeakHeight] = useState<number>(0);
  const [activePiece, setActivePiece] = useState<ActiveKulePiece>(() => drawRandomKulePiece());
  const [nextPiece, setNextPiece] = useState<ActiveKulePiece>(() => drawRandomKulePiece());
  const [dropX, setDropX] = useState<number>(0);
  const [placedStack, setPlacedStack] = useState<PlacedKuleBlock[]>([]);
  const [roundSummary, setRoundSummary] = useState<RoundResultSummary | null>(null);
  const [rerollsLeft, setRerollsLeft] = useState<number>(1);
  const [perfectStreak, setPerfectStreak] = useState<number>(0);

  // 60fps canvas refs
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const phaseRef = useRef<KulePhase>('setup');
  const stackRef = useRef<PlacedKuleBlock[]>([]);
  const activePieceRef = useRef<ActiveKulePiece>(activePiece);
  const dropXRef = useRef<number>(0);
  const evalRef = useRef<StabilityEvaluation>(evaluateTowerStability([]));
  const droppingRef = useRef<DroppingState | null>(null);
  const fallingBodiesRef = useRef<FallingBody[]>([]);
  const dustRef = useRef<DustParticle[]>([]);
  const calloutRef = useRef<{ title: string; subtitle: string; color: string; until: number } | null>(null);
  const lastMilestoneRef = useRef<number>(0);
  const cameraYRef = useRef<number>(0);
  const cameraZoomRef = useRef<number>(1);
  const overviewRef = useRef<boolean>(false);
  const bestHeightRef = useRef<number>(bestHeight);
  const shakeRef = useRef<number>(0);
  const worldTransformRef = useRef({ originX: 200, groundY: 360, scale: 36 });
  const draggingRef = useRef<boolean>(false);
  const collapseTimeoutRef = useRef<number | null>(null);

  useEffect(() => {
    phaseRef.current = phase;
  }, [phase]);
  useEffect(() => {
    overviewRef.current = overviewCamera;
  }, [overviewCamera]);
  useEffect(() => {
    bestHeightRef.current = bestHeight;
  }, [bestHeight]);

  const currentHeight = useMemo(() => getTowerPeakHeight(placedStack), [placedStack]);

  const previewEval = useMemo(
    () => evaluateTowerStability(placedStack, { piece: activePiece, x: dropX }),
    [placedStack, activePiece, dropX]
  );

  useEffect(() => {
    stackRef.current = placedStack;
    activePieceRef.current = activePiece;
    dropXRef.current = dropX;
    evalRef.current = previewEval;
  }, [placedStack, activePiece, dropX, previewEval]);

  useEffect(() => {
    return () => {
      if (collapseTimeoutRef.current !== null) {
        window.clearTimeout(collapseTimeoutRef.current);
      }
    };
  }, []);

  const clampDropX = useCallback((rawX: number, piece: ActiveKulePiece) => {
    const geom = getOrientedGeometry(piece);
    const limit = Math.max(1.2, PLAYFIELD_HALF_W - geom.w / 2);
    return Math.max(-limit, Math.min(limit, Math.round(rawX * 20) / 20));
  }, []);

  const spawnDust = useCallback((wx: number, wy: number, count: number, color: string) => {
    for (let i = 0; i < count; i++) {
      dustRef.current.push({
        x: wx + (Math.random() - 0.5) * 1.2,
        y: wy + Math.random() * 0.22,
        vx: (Math.random() - 0.5) * 2.8,
        vy: 0.6 + Math.random() * 2.4,
        size: 2.8 + Math.random() * 4.2,
        color,
        life: 0,
        maxLife: 0.45 + Math.random() * 0.35,
      });
    }
  }, []);

  const setupRound = useCallback((roundNum: number, startingTurnIdx: number) => {
    if (collapseTimeoutRef.current !== null) {
      window.clearTimeout(collapseTimeoutRef.current);
      collapseTimeoutRef.current = null;
    }
    const first = drawRandomKulePiece();
    const second = drawRandomKulePiece(first.archetype.id);
    setCurrentRound(roundNum);
    setTurnIndex(startingTurnIdx);
    setPlacedStack([]);
    setActivePiece(first);
    setNextPiece(second);
    setDropX(0);
    setRoundSummary(null);
    setOverviewCamera(false);
    setRerollsLeft(1);
    setPerfectStreak(0);

    stackRef.current = [];
    droppingRef.current = null;
    fallingBodiesRef.current = [];
    dustRef.current = [];
    calloutRef.current = null;
    lastMilestoneRef.current = 0;
    cameraYRef.current = 0;
    cameraZoomRef.current = 1;
    shakeRef.current = 0;

    phaseRef.current = 'playing';
    setPhase('playing');
  }, []);

  const returnToSetup = useCallback(() => {
    if (collapseTimeoutRef.current !== null) {
      window.clearTimeout(collapseTimeoutRef.current);
      collapseTimeoutRef.current = null;
    }
    droppingRef.current = null;
    fallingBodiesRef.current = [];
    draggingRef.current = false;
    phaseRef.current = 'setup';
    setPhase('setup');
  }, []);

  const startMatch = useCallback(() => {
    const cleanPlayers = players.map((p, idx) => ({
      ...p,
      name: p.name.trim() || `Oyuncu ${idx + 1}`,
    }));
    setPlayers(cleanPlayers);
    setScores(Object.fromEntries(cleanPlayers.map((p) => [p.id, 0])));
    setCollapsesByPlayer(Object.fromEntries(cleanPlayers.map((p) => [p.id, 0])));
    setMatchPeakHeight(0);
    setupRound(1, 0);
  }, [players, setupRound]);

  const handleRotate = useCallback(() => {
    if (phaseRef.current !== 'playing') return;
    if (!activePiece.archetype.canRotate) return;
    const nextRot = ((activePiece.rotation + 1) % 4) as 0 | 1 | 2 | 3;
    const nextOriented: ActiveKulePiece = {
      ...activePiece,
      rotation: nextRot,
    };
    setActivePiece(nextOriented);
    setDropX((prev) => clampDropX(prev, nextOriented));
    soundFX.kuleFlip();
  }, [activePiece, clampDropX]);

  const handleRerollPiece = useCallback(() => {
    if (phaseRef.current !== 'playing' || rerollsLeft <= 0) return;
    const swapped = nextPiece;
    const freshNext = drawRandomKulePiece(swapped.archetype.id);
    setActivePiece(swapped);
    setNextPiece(freshNext);
    setDropX(clampDropX(0, swapped));
    setRerollsLeft((r) => Math.max(0, r - 1));
    soundFX.blokSwap();
  }, [rerollsLeft, nextPiece, clampDropX]);

  const nudgeDropX = useCallback(
    (delta: number) => {
      if (phaseRef.current !== 'playing') return;
      setDropX((prev) => {
        const next = clampDropX(prev + delta, activePiece);
        if (next !== prev) soundFX.kuleSlide();
        return next;
      });
    },
    [activePiece, clampDropX]
  );

  // Called once the animated gravity drop hits its landing spot
  const finalizeDroppedPiece = useCallback(
    (drop: DroppingState) => {
      const geom = getOrientedGeometry(drop.piece);
      const newBlock: PlacedKuleBlock = {
        id: `blk-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        archetype: drop.piece.archetype,
        rotation: drop.piece.rotation,
        x: drop.x,
        y: drop.evaluation.restY,
        w: geom.w,
        h: geom.h,
        centerOffsetX: 0,
        originOffsetY: geom.originOffsetY,
        comOffsetX: geom.comOffsetX,
        weightKg: drop.piece.archetype.weightKg,
        playerId: drop.player.id,
        playerColor: drop.player.color,
        playerName: drop.player.name,
      };

      const prevStack = stackRef.current;
      const nextStack = [...prevStack, newBlock];

      if (drop.evaluation.status === 'collapse' || !drop.evaluation.hasSupport) {
        soundFX.kuleCollapse();
        shakeRef.current = 0.65;
        spawnDust(drop.x, drop.evaluation.restY, 18, '#D6B99B');

        fallingBodiesRef.current = createCollapseBodies(nextStack, drop.evaluation);
        stackRef.current = nextStack;
        setPlacedStack(nextStack);
        phaseRef.current = 'collapsing';
        setPhase('collapsing');

        const roundPeak = getTowerPeakHeight(prevStack);
        const wasNewRecord = roundPeak > bestHeightRef.current;
        if (wasNewRecord) {
          setBestHeight(roundPeak);
          saveBestHeight(roundPeak);
        }
        setMatchPeakHeight((prev) => Math.max(prev, roundPeak));

        const awardedIds = players.filter((p) => p.id !== drop.player.id).map((p) => p.id);
        setScores((prev) => {
          const updated = { ...prev };
          for (const id of awardedIds) {
            updated[id] = (updated[id] ?? 0) + 1;
          }
          return updated;
        });
        setCollapsesByPlayer((prev) => ({
          ...prev,
          [drop.player.id]: (prev[drop.player.id] ?? 0) + 1,
        }));

        if (collapseTimeoutRef.current !== null) {
          window.clearTimeout(collapseTimeoutRef.current);
        }
        collapseTimeoutRef.current = window.setTimeout(() => {
          soundFX.kuleRoundAward();
          setRoundSummary({
            roundNumber: currentRound,
            loserId: drop.player.id,
            loserName: drop.player.name,
            loserColor: drop.player.color,
            peakHeight: roundPeak,
            placedCount: prevStack.length,
            awardedIds,
            newRecord: wasNewRecord,
          });
          phaseRef.current = 'round_summary';
          setPhase('round_summary');
        }, 1350);
        return;
      }

      // Landed solidly (Safe or Risky)
      const isRisky = drop.evaluation.status === 'risky';
      const isPerfect = drop.evaluation.balancePercent >= 86;
      soundFX.kulePlace(drop.piece.archetype.weightKg, isRisky);
      spawnDust(
        drop.x,
        drop.evaluation.restY,
        isPerfect ? 16 : isRisky ? 14 : 8,
        isPerfect ? '#FDE047' : MATERIAL_PALETTE[drop.piece.archetype.material].accent
      );

      // Subtle tactile thud feedback for heavy drops
      if (drop.piece.archetype.weightKg >= 4.6) {
        shakeRef.current = Math.max(shakeRef.current, 0.14);
      }

      const newPeak = getTowerPeakHeight(nextStack);
      const nextMilestone = Math.floor(newPeak / 5) * 5;
      if (nextMilestone >= 5 && nextMilestone > lastMilestoneRef.current) {
        lastMilestoneRef.current = nextMilestone;
        soundFX.blokVictory();
        spawnDust(drop.x, newPeak, 22, '#FDE047');
        calloutRef.current = {
          title: `${nextMilestone}m Geçildi!`,
          subtitle: `${drop.player.name} kuleyi gökyüzüne taşıdı`,
          color: '#FBBF24',
          until: performance.now() + 1500,
        };
      } else if (isRisky) {
        setPerfectStreak(0);
        calloutRef.current = {
          title: 'Kıl Payı Kurtardı!',
          subtitle: `%${drop.evaluation.balancePercent} denge ile ayakta`,
          color: '#FB923C',
          until: performance.now() + 1150,
        };
      } else if (isPerfect) {
        setPerfectStreak((s) => s + 1);
        calloutRef.current = {
          title: 'Mükemmel Denge!',
          subtitle: `%${drop.evaluation.balancePercent} isabetli yerleştirme`,
          color: '#34D399',
          until: performance.now() + 1050,
        };
      } else {
        setPerfectStreak(0);
      }

      if (newPeak > bestHeightRef.current) {
        setBestHeight(newPeak);
        saveBestHeight(newPeak);
      }
      setMatchPeakHeight((prev) => Math.max(prev, newPeak));

      stackRef.current = nextStack;
      setPlacedStack(nextStack);

      const nextTurnIdx = (turnIndex + 1) % players.length;
      const upcoming = nextPiece;
      const afterUpcoming = drawRandomKulePiece(upcoming.archetype.id);
      setTurnIndex(nextTurnIdx);
      setActivePiece(upcoming);
      setNextPiece(afterUpcoming);
      setDropX(clampDropX(0, upcoming));

      if (passPhonePause) {
        phaseRef.current = 'handoff';
        setPhase('handoff');
      } else {
        phaseRef.current = 'playing';
        setPhase('playing');
      }
    },
    [players, turnIndex, nextPiece, currentRound, passPhonePause, clampDropX, spawnDust]
  );

  const finalizeDroppedPieceRef = useRef(finalizeDroppedPiece);
  finalizeDroppedPieceRef.current = finalizeDroppedPiece;

  const handlePlacePiece = useCallback(() => {
    if (phaseRef.current !== 'playing') return;
    const activePlayer = players[turnIndex];
    if (!activePlayer) return;

    setOverviewCamera(false);
    const evaluation = evaluateTowerStability(placedStack, { piece: activePiece, x: dropX });
    const peak = getTowerPeakHeight(placedStack);
    const startY = Math.max(peak + 2.4, evaluation.restY + 1.8);

    droppingRef.current = {
      piece: activePiece,
      x: dropX,
      curY: startY,
      targetY: evaluation.restY,
      vy: 0,
      evaluation,
      player: activePlayer,
    };
    phaseRef.current = 'dropping';
    setPhase('dropping');
  }, [players, turnIndex, placedStack, activePiece, dropX]);

  const handleAdvanceAfterRound = useCallback(() => {
    if (currentRound >= totalRounds) {
      phaseRef.current = 'final';
      setPhase('final');
    } else {
      const nextRound = currentRound + 1;
      const nextStarter = (nextRound - 1) % players.length;
      setupRound(nextRound, nextStarter);
    }
  }, [currentRound, totalRounds, players.length, setupRound]);

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (phaseRef.current !== 'playing') return;
      if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') {
        e.preventDefault();
        nudgeDropX(-0.2);
      } else if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') {
        e.preventDefault();
        nudgeDropX(0.2);
      } else if (e.key === 'ArrowUp' || e.key === 'w' || e.key === 'W') {
        e.preventDefault();
        handleRotate();
      } else if (e.key === ' ' || e.key === 'Enter' || e.key === 'ArrowDown') {
        e.preventDefault();
        handlePlacePiece();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [nudgeDropX, handleRotate, handlePlacePiece]);

  const updateDropXFromPointer = useCallback(
    (clientX: number) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const rect = canvas.getBoundingClientRect();
      const localX = clientX - rect.left;
      const { originX, scale } = worldTransformRef.current;
      const worldX = (localX - originX) / scale;
      setDropX(clampDropX(worldX, activePieceRef.current));
    },
    [clampDropX]
  );

  // 60fps Architectural Climb Canvas Renderer
  const isCanvasActive = phase !== 'setup' && phase !== 'final';
  useEffect(() => {
    if (!isCanvasActive) return;

    let rafId = 0;
    let lastTime = performance.now();

    const drawSculptedShape = (
      ctx: CanvasRenderingContext2D,
      piece: ActiveKulePiece,
      cx: number,
      cy: number,
      scale: number,
      playerColor?: string,
      alpha = 1
    ) => {
      const geom = getOrientedGeometry(piece);
      const pal = MATERIAL_PALETTE[piece.archetype.material];
      const pw = geom.w * scale;
      const ph = geom.h * scale;

      ctx.save();
      ctx.globalAlpha = alpha;

      // Subtle grounded shadow
      ctx.save();
      ctx.translate(2.5, 3.5);
      traceShapePath(ctx, piece.archetype.kind, piece.rotation, cx, cy, geom, scale);
      ctx.fillStyle = 'rgba(0, 0, 0, 0.3)';
      ctx.fill();
      ctx.restore();

      // Main sculpted body fill
      traceShapePath(ctx, piece.archetype.kind, piece.rotation, cx, cy, geom, scale);
      const grad = ctx.createLinearGradient(cx - pw / 2, cy - ph / 2, cx + pw / 2, cy + ph / 2);
      grad.addColorStop(0, pal.top);
      grad.addColorStop(0.52, pal.mid);
      grad.addColorStop(1, pal.dark);
      ctx.fillStyle = grad;
      ctx.fill();

      // Clipped procedural surface texture
      ctx.save();
      traceShapePath(ctx, piece.archetype.kind, piece.rotation, cx, cy, geom, scale);
      ctx.clip();

      const mat = piece.archetype.material;
      if (mat === 'oak' || mat === 'cedar' || mat === 'walnut') {
        ctx.strokeStyle = 'rgba(38, 16, 4, 0.22)';
        ctx.lineWidth = 1;
        for (let i = -3; i <= 3; i++) {
          const ly = cy + (i * ph) / 6;
          ctx.beginPath();
          ctx.moveTo(cx - pw, ly);
          ctx.bezierCurveTo(cx - pw * 0.3, ly - 3, cx + pw * 0.3, ly + 3, cx + pw, ly);
          ctx.stroke();
        }
        if (piece.archetype.kind === 'cylinder') {
          // Concentric wood end-grain rings on walnut drum
          ctx.strokeStyle = 'rgba(255, 226, 188, 0.24)';
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.arc(cx, cy, Math.max(4, pw * 0.3), 0, Math.PI * 2);
          ctx.stroke();
          ctx.beginPath();
          ctx.arc(cx, cy, Math.max(2, pw * 0.14), 0, Math.PI * 2);
          ctx.stroke();
        }
      } else if (mat === 'marble') {
        ctx.strokeStyle = 'rgba(110, 102, 92, 0.25)';
        ctx.lineWidth = 1.25;
        ctx.beginPath();
        ctx.moveTo(cx - pw * 0.4, cy - ph * 0.5);
        ctx.lineTo(cx - pw * 0.05, cy + ph * 0.05);
        ctx.lineTo(cx + pw * 0.35, cy + ph * 0.5);
        ctx.stroke();
      } else if (mat === 'brass' || mat === 'steel') {
        ctx.fillStyle = 'rgba(255,255,255,0.22)';
        ctx.beginPath();
        ctx.moveTo(cx - pw * 0.38, cy - ph * 0.6);
        ctx.lineTo(cx - pw * 0.1, cy - ph * 0.6);
        ctx.lineTo(cx - pw * 0.32, cy + ph * 0.6);
        ctx.lineTo(cx - pw * 0.55, cy + ph * 0.6);
        ctx.closePath();
        ctx.fill();
      }

      // Top light rim
      ctx.fillStyle = 'rgba(255,255,255,0.22)';
      ctx.fillRect(cx - pw / 2, cy - ph / 2, pw, 2.5);

      // Subtle player marker dot near center
      if (playerColor) {
        ctx.fillStyle = playerColor;
        ctx.strokeStyle = 'rgba(0,0,0,0.45)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(cx, cy, Math.max(2.6, Math.min(4.2, scale * 0.095)), 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
      ctx.restore();

      // Crisp outer bevel stroke
      traceShapePath(ctx, piece.archetype.kind, piece.rotation, cx, cy, geom, scale);
      ctx.strokeStyle = pal.stroke;
      ctx.lineWidth = 1.4;
      ctx.stroke();
      ctx.restore();
    };

    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;

      // 1. Update active gravity drop animation
      if (phaseRef.current === 'dropping' && droppingRef.current) {
        const drop = droppingRef.current;
        drop.vy += 32 * dt;
        drop.curY -= drop.vy * dt;
        if (drop.curY <= drop.targetY) {
          drop.curY = drop.targetY;
          const finished = drop;
          droppingRef.current = null;
          finalizeDroppedPieceRef.current(finished);
        }
      }

      // 2. Update collapsing rigid bodies
      if (phaseRef.current === 'collapsing') {
        stepCollapseBodies(fallingBodiesRef.current, dt);
      }

      if (shakeRef.current > 0) {
        shakeRef.current = Math.max(0, shakeRef.current - dt * 1.6);
      }

      // 3. Smooth vertical tracking camera + optional overview zoom-out
      const peakY = getTowerPeakHeight(stackRef.current);
      const targetCamY = overviewRef.current ? Math.max(0, peakY * 0.42) : Math.max(0, peakY - 4.4);
      const targetZoom = overviewRef.current
        ? Math.max(0.45, Math.min(1, 9.2 / Math.max(9.2, peakY + 3.2)))
        : 1;

      cameraYRef.current += (targetCamY - cameraYRef.current) * Math.min(1, dt * 5.2);
      cameraZoomRef.current += (targetZoom - cameraZoomRef.current) * Math.min(1, dt * 5.2);

      // 4. Update dust particles
      dustRef.current = dustRef.current.filter((d) => {
        d.life += dt;
        d.vy -= 4.5 * dt;
        d.x += d.vx * dt;
        d.y += d.vy * dt;
        return d.life < d.maxLife;
      });

      // 5. Render Canvas
      const canvas = canvasRef.current;
      if (canvas) {
        const dpr = Math.min(2, window.devicePixelRatio || 1);
        const rect = canvas.getBoundingClientRect();
        const cw = Math.max(260, rect.width);
        const ch = Math.max(300, rect.height);
        if (canvas.width !== Math.round(cw * dpr) || canvas.height !== Math.round(ch * dpr)) {
          canvas.width = Math.round(cw * dpr);
          canvas.height = Math.round(ch * dpr);
        }

        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.save();
          ctx.scale(dpr, dpr);

          // Atmosphere subtly opens into twilight sky as tower climbs higher!
          const skyRatio = Math.min(1, cameraYRef.current / 14);
          const bgGrad = ctx.createLinearGradient(0, 0, 0, ch);
          bgGrad.addColorStop(0, skyRatio > 0.35 ? '#121829' : '#241B16');
          bgGrad.addColorStop(0.55, skyRatio > 0.55 ? '#1F202D' : '#1A130F');
          bgGrad.addColorStop(1, '#110D0B');
          ctx.fillStyle = bgGrad;
          ctx.fillRect(0, 0, cw, ch);

          // Warm studio spotlight glow
          const spotGrad = ctx.createLinearGradient(0, 0, 0, ch * 0.92);
          spotGrad.addColorStop(0, 'rgba(245, 198, 112, 0.13)');
          spotGrad.addColorStop(0.7, 'rgba(245, 198, 112, 0.03)');
          spotGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
          ctx.fillStyle = spotGrad;
          ctx.beginPath();
          ctx.moveTo(cw * 0.22, 0);
          ctx.lineTo(cw * 0.78, 0);
          ctx.lineTo(cw * 0.96, ch);
          ctx.lineTo(cw * 0.04, ch);
          ctx.closePath();
          ctx.fill();

          // Drifting twilight clouds above 6m and subtle stars above 12m
          if (cameraYRef.current > 3) {
            const cloudAlpha = Math.min(0.14, (cameraYRef.current - 3) * 0.02);
            ctx.fillStyle = `rgba(255, 245, 230, ${cloudAlpha})`;
            for (let c = 0; c < 4; c++) {
              const cxCloud = ((now * 0.008 * (c % 2 === 0 ? 1 : -0.7) + c * 140) % (cw + 120) + cw + 120) % (cw + 120) - 60;
              const cyCloud = 48 + c * 52;
              ctx.beginPath();
              ctx.ellipse(cxCloud, cyCloud, 42 + c * 8, 12, 0, 0, Math.PI * 2);
              ctx.fill();
            }
          }
          if (cameraYRef.current > 8) {
            const starAlpha = Math.min(0.55, (cameraYRef.current - 8) * 0.06);
            ctx.fillStyle = `rgba(254, 243, 199, ${starAlpha})`;
            for (let s = 0; s < 16; s++) {
              const sx = (s * 67 + 19) % cw;
              const sy = (s * 37 + 14) % (ch * 0.55);
              ctx.fillRect(sx, sy, 1.8, 1.8);
            }
          }

          if (shakeRef.current > 0) {
            const mag = shakeRef.current * 10;
            ctx.translate((Math.random() - 0.5) * mag, (Math.random() - 0.5) * mag);
          }

          // World-to-screen mapping
          const worldSpanW = PLAYFIELD_HALF_W * 2 + 1.4;
          const worldSpanH = 11.4;
          const baseScale = Math.min((cw - 32) / worldSpanW, (ch - 72) / worldSpanH);
          const scale = baseScale * cameraZoomRef.current;
          const originX = cw / 2 + 6;
          const groundY = ch - 52 + cameraYRef.current * scale;
          worldTransformRef.current = { originX, groundY, scale };

          const toScreenX = (wx: number) => originX + wx * scale;
          const toScreenY = (wy: number) => groundY - wy * scale;

          // Elevation Meter Ruler Lines (every 2m)
          const minM = Math.max(2, Math.floor(cameraYRef.current / 2) * 2);
          const maxM = Math.ceil(cameraYRef.current + ch / scale + 6);
          for (let m = minM; m <= maxM; m += 2) {
            const sy = toScreenY(m);
            if (sy > 16 && sy < ch - 46) {
              ctx.strokeStyle =
                m % 10 === 0 ? 'rgba(245, 198, 112, 0.18)' : 'rgba(214, 185, 155, 0.075)';
              ctx.lineWidth = 1;
              ctx.beginPath();
              ctx.moveTo(34, sy);
              ctx.lineTo(cw - 14, sy);
              ctx.stroke();

              ctx.fillStyle =
                m % 10 === 0 ? 'rgba(251, 191, 36, 0.8)' : 'rgba(180, 160, 140, 0.55)';
              ctx.font = '600 9.5px "JetBrains Mono", monospace';
              ctx.textAlign = 'right';
              ctx.fillText(`${m}m`, 30, sy + 3);
            }
          }

          // Golden Best Height Record Line (En Yüksek Rekor)
          if (bestHeightRef.current >= 1.5) {
            const recY = toScreenY(bestHeightRef.current);
            if (recY > 14 && recY < ch - 42) {
              ctx.save();
              ctx.strokeStyle = 'rgba(251, 191, 36, 0.72)';
              ctx.lineWidth = 1.6;
              ctx.setLineDash([6, 4]);
              ctx.beginPath();
              ctx.moveTo(34, recY);
              ctx.lineTo(cw - 12, recY);
              ctx.stroke();
              ctx.setLineDash([]);

              ctx.fillStyle = '#FDE68A';
              ctx.font = '700 10px "Outfit", sans-serif';
              ctx.textAlign = 'right';
              ctx.fillText(
                `REKOR · ${bestHeightRef.current.toFixed(1)} m`,
                cw - 14,
                recY - 5
              );
              ctx.restore();
            }
          }

          // SOLID FLAT ARCHITECTURAL GROUND FOUNDATION (NO SEESAW / NO TILTING FULCRUM!)
          const floorY = toScreenY(0);
          if (floorY < ch + 40) {
            // Sub-floor dark stone table
            const subGrad = ctx.createLinearGradient(0, floorY, 0, ch + 30);
            subGrad.addColorStop(0, '#2B211B');
            subGrad.addColorStop(1, '#120D0A');
            ctx.fillStyle = subGrad;
            ctx.fillRect(0, floorY, cw, ch - floorY + 40);

            // Solid Level Stone & Oak Building Platform
            const platW = GROUND_WIDTH * scale;
            const platH = Math.max(18, 0.56 * scale);
            const platX = originX - platW / 2;

            const slabGrad = ctx.createLinearGradient(0, floorY, 0, floorY + platH);
            slabGrad.addColorStop(0, '#6B5544');
            slabGrad.addColorStop(0.22, '#4A392E');
            slabGrad.addColorStop(1, '#291F19');
            ctx.fillStyle = slabGrad;
            ctx.beginPath();
            ctx.roundRect(platX, floorY, platW, platH, 5);
            ctx.fill();

            // Crisp top brushed-stone level trim
            ctx.fillStyle = '#D4B483';
            ctx.fillRect(platX + 2, floorY, platW - 4, 2.5);

            // Measurement tick marks across the flat foundation
            ctx.fillStyle = 'rgba(212, 180, 131, 0.32)';
            for (let gx = -Math.floor(GROUND_HALF_W); gx <= Math.floor(GROUND_HALF_W); gx++) {
              const tx = toScreenX(gx);
              ctx.fillRect(tx - 0.75, floorY + 3, 1.5, gx === 0 ? 9 : 5);
            }
          }

          // Placed Tower Shapes
          if (phaseRef.current !== 'collapsing') {
            for (const b of stackRef.current) {
              drawSculptedShape(
                ctx,
                { archetype: b.archetype, rotation: b.rotation },
                toScreenX(b.x),
                toScreenY(b.y + b.h / 2),
                scale,
                b.playerColor,
                1
              );
            }
          }

          // Active Animated Gravity Drop Piece
          if (phaseRef.current === 'dropping' && droppingRef.current) {
            const drop = droppingRef.current;
            const geom = getOrientedGeometry(drop.piece);
            drawSculptedShape(
              ctx,
              drop.piece,
              toScreenX(drop.x),
              toScreenY(drop.curY + geom.h / 2),
              scale,
              drop.player.color,
              1
            );
          }

          // Collapsing Rigid-Body Shapes
          if (phaseRef.current === 'collapsing') {
            for (const body of fallingBodiesRef.current) {
              const sx = toScreenX(body.cx);
              const sy = toScreenY(body.cy);
              ctx.save();
              ctx.translate(sx, sy);
              ctx.rotate(body.angle);
              drawSculptedShape(
                ctx,
                { archetype: body.block.archetype, rotation: body.block.rotation },
                0,
                0,
                scale,
                body.block.playerColor,
                1
              );
              ctx.restore();
            }
          }

          // Hovering Active Shape + Landing Ghost Silhouette + Pre-Move Status Tag
          if (phaseRef.current === 'playing' && !overviewRef.current) {
            const ap = activePieceRef.current;
            const geom = getOrientedGeometry(ap);
            const curDropX = dropXRef.current;
            const ev = evalRef.current;

            const railWorldY = Math.max(peakY + 2.55, 5.4);
            const railScreenY = Math.max(48, Math.min(toScreenY(railWorldY), ch * 0.25));
            const pieceScreenX = toScreenX(curDropX);

            const statusColor =
              ev.status === 'safe'
                ? '#34D399'
                : ev.status === 'risky'
                  ? '#FBBF24'
                  : '#FB7185';

            // Drop Rail Line
            ctx.strokeStyle = 'rgba(245, 214, 128, 0.16)';
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.moveTo(toScreenX(-PLAYFIELD_HALF_W), railScreenY);
            ctx.lineTo(toScreenX(PLAYFIELD_HALF_W), railScreenY);
            ctx.stroke();

            // Vertical Drop Trajectory Guide
            const landCenterY = toScreenY(ev.restY + geom.h / 2);
            ctx.save();
            ctx.strokeStyle = statusColor;
            ctx.globalAlpha = 0.45;
            ctx.lineWidth = 1.6;
            ctx.setLineDash([5, 5]);
            ctx.beginPath();
            ctx.moveTo(pieceScreenX, railScreenY + (geom.h * scale) / 2);
            ctx.lineTo(pieceScreenX, landCenterY);
            ctx.stroke();
            ctx.setLineDash([]);
            ctx.restore();

            // Sculpted Landing Ghost Silhouette
            if (ev.hasSupport) {
              ctx.save();
              traceShapePath(
                ctx,
                ap.archetype.kind,
                ap.rotation,
                pieceScreenX,
                landCenterY,
                geom,
                scale
              );
              ctx.fillStyle =
                ev.status === 'safe'
                  ? 'rgba(52, 211, 153, 0.18)'
                  : ev.status === 'risky'
                    ? 'rgba(251, 191, 36, 0.22)'
                    : 'rgba(251, 113, 133, 0.24)';
              ctx.fill();
              ctx.strokeStyle = statusColor;
              ctx.lineWidth = 1.8;
              ctx.setLineDash([5, 3]);
              ctx.stroke();
              ctx.restore();
            }

            // Hovering Ready Shape
            drawSculptedShape(ctx, ap, pieceScreenX, railScreenY, scale, undefined, 0.96);

            // Inline Pre-Move Status + Balance % + Height Tag
            const tagText = `${getStatusLabel(ev.status)} · %${ev.balancePercent} · ${ev.projectedTopY.toFixed(1)}m`;
            ctx.save();
            ctx.font = '700 10.5px "JetBrains Mono", monospace';
            const tw = ctx.measureText(tagText).width + 16;
            const tx = Math.max(10, Math.min(cw - tw - 10, pieceScreenX - tw / 2));
            const ty = Math.max(8, railScreenY - (geom.h * scale) / 2 - 26);

            ctx.fillStyle = 'rgba(18, 13, 10, 0.92)';
            ctx.strokeStyle = statusColor;
            ctx.lineWidth = 1.4;
            ctx.beginPath();
            ctx.roundRect(tx, ty, tw, 22, 6);
            ctx.fill();
            ctx.stroke();

            ctx.fillStyle = statusColor;
            ctx.textAlign = 'center';
            ctx.fillText(tagText, tx + tw / 2, ty + 14.5);
            ctx.restore();
          }

          // Dust Puffs
          for (const d of dustRef.current) {
            const alpha = Math.max(0, 1 - d.life / d.maxLife);
            ctx.save();
            ctx.globalAlpha = alpha * 0.72;
            ctx.fillStyle = d.color;
            ctx.beginPath();
            ctx.arc(toScreenX(d.x), toScreenY(d.y), d.size, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();
          }

          // Exciting Milestone / Skill Floating Banner
          if (calloutRef.current && now < calloutRef.current.until) {
            const c = calloutRef.current;
            const rem = (c.until - now) / 1000;
            const alpha = Math.min(1, rem * 3.2);
            ctx.save();
            ctx.globalAlpha = alpha;
            const bw = Math.min(cw - 32, 230);
            const bx = (cw - bw) / 2;
            const by = 14;
            ctx.fillStyle = 'rgba(20, 14, 10, 0.92)';
            ctx.strokeStyle = c.color;
            ctx.lineWidth = 1.6;
            ctx.beginPath();
            ctx.roundRect(bx, by, bw, 44, 12);
            ctx.fill();
            ctx.stroke();

            ctx.fillStyle = c.color;
            ctx.font = '800 13px "Outfit", sans-serif';
            ctx.textAlign = 'center';
            ctx.fillText(c.title, bx + bw / 2, by + 19);
            ctx.fillStyle = '#E7E5E4';
            ctx.font = '500 11px "Plus Jakarta Sans", sans-serif';
            ctx.fillText(c.subtitle, bx + bw / 2, by + 35);
            ctx.restore();
          }

          ctx.restore();
        }
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [isCanvasActive]);

  const activePlayer = players[turnIndex] ?? players[0];

  const sortedStandings = useMemo(() => {
    return [...players].sort((a, b) => {
      const scoreDiff = (scores[b.id] ?? 0) - (scores[a.id] ?? 0);
      if (scoreDiff !== 0) return scoreDiff;
      return (collapsesByPlayer[a.id] ?? 0) - (collapsesByPlayer[b.id] ?? 0);
    });
  }, [players, scores, collapsesByPlayer]);

  // ---------------- SETUP SCREEN ----------------
  if (phase === 'setup') {
    return (
      <div className="min-h-[100dvh] bg-[#140F0C] text-stone-100 flex flex-col">
        <header className="sticky top-0 z-30 bg-[#140F0C]/90 backdrop-blur-md border-b border-[#3A2B22]">
          <div className="max-w-5xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-4">
            <button
              type="button"
              onClick={onBackToHub}
              className="min-h-[44px] px-2 -ml-2 flex items-center gap-2 text-sm font-medium text-amber-200 hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Party Box</span>
            </button>
            <span className="font-display font-bold text-base tracking-tight text-white whitespace-nowrap shrink-0">
              Kule Kapışması
            </span>
            <button
              type="button"
              onClick={onToggleMute}
              aria-label={muted ? 'Sesi aç' : 'Sesi kapat'}
              className="min-h-[44px] min-w-[44px] flex items-center justify-center text-amber-200 hover:text-white transition-colors cursor-pointer"
            >
              {muted ? <VolumeX className="w-5 h-5" /> : <Volume2 className="w-5 h-5" />}
            </button>
          </div>
        </header>

        <main className="flex-1 max-w-5xl w-full mx-auto px-4 sm:px-6 py-6 sm:py-10">
          <div className="grid lg:grid-cols-12 gap-6 lg:gap-8 items-start">
            <div className="lg:col-span-5 space-y-5">
              <div>
                <p className="text-xs font-medium text-amber-400/90">
                  Şekillerle Yükseklik Yarışı · 2–8 Oyuncu · Yerel Önizleme
                </p>
                <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-white mt-1.5">
                  Kule Kapışması
                </h1>
                <p className="text-sm sm:text-base text-stone-300 mt-2.5 leading-relaxed">
                  Sabit düz zemin üzerinde L-Köşe, T-Kemer, U-Köprü, Üçgen Prizma, Ceviz Tambur ve
                  Çelik Artı gibi farklı geometrik şekilleri üst üste dizin. Bakalım kuleyi
                  devirmeden kaç metre yukarı çıkabileceksiniz!
                </p>
              </div>

              <div className="rounded-2xl border border-[#443227] bg-[#211914] p-4 space-y-2.5 text-sm text-stone-300">
                <div className="font-semibold text-amber-100">Nasıl Oynanır?</div>
                <ul className="space-y-2 text-xs sm:text-sm text-stone-300 leading-relaxed">
                  <li>• Altta oynayan terazi yoktur; zemin sabittir. Denge tamamen şekillerin birbirine oturmasından gelir.</li>
                  <li>• Parçaları 4 yöne (90°) döndürerek kemer kurabilir, köşeleri kilitleyebilir veya hızlıca yükselebilirsiniz.</li>
                  <li>• Hamleden önce Güvenli / Riskli / Devrilir durumu, denge yüzdesi ve ulaşılacak yükseklik (m) görünür.</li>
                  <li>• Kuleyi deviren turu kaybeder, diğer tüm oyuncular +1 puan alır; en yüksek kule rekoru kaydedilir.</li>
                </ul>
              </div>

              {bestHeight > 0 && (
                <div className="rounded-2xl border border-amber-400/35 bg-amber-400/10 px-4 py-3 flex items-center justify-between text-sm">
                  <span className="text-amber-200 font-medium">En Yüksek Kule Rekoru</span>
                  <span className="font-mono tabular-nums font-bold text-amber-300 text-base">
                    {bestHeight.toFixed(1)} m
                  </span>
                </div>
              )}
            </div>

            <div className="lg:col-span-7 space-y-4">
              <PlayerRosterEditor
                players={players}
                onChange={setPlayers}
                variant="workshop"
                roleLabel="Herkes sırayla şekil koyar · Kuleyi deviren turu kaybeder"
              />

              <div className="rounded-2xl border border-[#4A382C] bg-[#261D18]/85 p-4 sm:p-5 space-y-4">
                <div>
                  <div className="text-sm font-semibold text-white mb-2.5">Tur Seçeneği</div>
                  <div className="grid grid-cols-4 gap-2">
                    {ROUND_OPTIONS.map((count) => {
                      const active = totalRounds === count;
                      return (
                        <button
                          key={count}
                          type="button"
                          onClick={() => setTotalRounds(count)}
                          className={`min-h-[50px] rounded-xl border font-display font-bold text-xs sm:text-sm transition-colors cursor-pointer ${
                            active
                              ? 'bg-amber-500/20 border-amber-400 text-amber-100'
                              : 'bg-[#17110E] border-[#3F3026] text-stone-300 hover:border-amber-500/40'
                          }`}
                        >
                          {count === 1 ? '1 Tur' : `${count} Tur`}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="pt-3 border-t border-[#3D2E24] flex items-center justify-between gap-4">
                  <div>
                    <div className="text-sm font-medium text-white">El Değiştirme Molası</div>
                    <p className="text-xs text-stone-400">
                      Tek telefonla oynuyorsanız her hamleden sonra sıradaki oyuncu için onay ekranı açar.
                    </p>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={passPhonePause}
                    onClick={() => setPassPhonePause((v) => !v)}
                    className={`min-h-[44px] px-3.5 rounded-xl border text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      passPhonePause
                        ? 'bg-amber-400 border-amber-300 text-stone-950'
                        : 'bg-[#17110E] border-[#3F3026] text-stone-300'
                    }`}
                  >
                    {passPhonePause ? 'Açık' : 'Kapalı'}
                  </button>
                </div>
              </div>

              <button
                type="button"
                onClick={startMatch}
                className="w-full min-h-[52px] rounded-2xl bg-amber-400 hover:bg-amber-300 active:scale-[0.99] text-stone-950 font-display font-bold text-base tracking-tight transition-all flex items-center justify-center gap-2 shadow-lg shadow-black/50 cursor-pointer"
              >
                <Play className="w-5 h-5 fill-current" />
                <span>
                  {totalRounds === 1
                    ? 'Yükseklik Denemesini Başlat'
                    : `Kapışmayı Başlat (${totalRounds} Tur)`}
                </span>
              </button>
            </div>
          </div>
        </main>
      </div>
    );
  }

  // ---------------- FINAL SCOREBOARD SCREEN ----------------
  if (phase === 'final') {
    const topScore = scores[sortedStandings[0]?.id] ?? 0;
    const winners = sortedStandings.filter((p) => (scores[p.id] ?? 0) === topScore);

    return (
      <div className="min-h-[100dvh] bg-[#140F0C] text-stone-100 flex flex-col">
        <header className="sticky top-0 z-30 bg-[#140F0C]/90 backdrop-blur-md border-b border-[#3A2B22]">
          <div className="max-w-4xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between">
            <button
              type="button"
              onClick={onBackToHub}
              className="min-h-[44px] px-2 -ml-2 flex items-center gap-2 text-sm font-medium text-amber-200 hover:text-white cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Party Box</span>
            </button>
            <span className="font-display font-bold text-base text-white">Final Puan Tablosu</span>
            <button
              type="button"
              onClick={onToggleMute}
              aria-label={muted ? 'Sesi aç' : 'Sesi kapat'}
              className="min-h-[44px] min-w-[44px] flex items-center justify-center text-amber-200 hover:text-white cursor-pointer"
            >
              {muted ? <VolumeX className="w-5 h-5" /> : <Volume2 className="w-5 h-5" />}
            </button>
          </div>
        </header>

        <main className="flex-1 max-w-3xl w-full mx-auto px-4 sm:px-6 py-8 space-y-6">
          <div className="text-center space-y-2">
            <div className="w-14 h-14 rounded-2xl bg-amber-400/20 text-amber-300 mx-auto flex items-center justify-center">
              <Crown className="w-7 h-7" />
            </div>
            <p className="text-xs font-medium text-amber-400">
              {totalRounds} Tur Tamamlandı · Maçın En Yüksek Kulesi: {matchPeakHeight.toFixed(1)} m
            </p>
            <h1 className="text-3xl sm:text-4xl font-extrabold text-white">
              {winners.length > 1
                ? `Berabere Şampiyonlar: ${winners.map((w) => w.name).join(' & ')}`
                : `Şampiyon: ${winners[0]?.name}`}
            </h1>
            <p className="text-sm text-stone-300 font-mono tabular-nums">
              {topScore} puan · Tüm Zamanlar Rekoru: {bestHeight.toFixed(1)} m
            </p>
          </div>

          <div className="rounded-2xl border border-[#4A382C] bg-[#211914] overflow-hidden">
            <div className="grid grid-cols-12 px-4 py-3 border-b border-[#3A2B22] text-xs font-semibold text-stone-400">
              <div className="col-span-2">Sıra</div>
              <div className="col-span-5">Oyuncu</div>
              <div className="col-span-2 text-right">Devirme</div>
              <div className="col-span-3 text-right">Puan</div>
            </div>
            <div className="divide-y divide-[#33251D]">
              {sortedStandings.map((p, idx) => {
                const pts = scores[p.id] ?? 0;
                const falls = collapsesByPlayer[p.id] ?? 0;
                const isFirst = pts === topScore;
                return (
                  <div
                    key={p.id}
                    className={`grid grid-cols-12 items-center px-4 py-3.5 text-sm ${
                      isFirst ? 'bg-amber-500/10' : ''
                    }`}
                  >
                    <div className="col-span-2 font-mono tabular-nums font-bold text-amber-300">
                      #{idx + 1}
                    </div>
                    <div className="col-span-5 flex items-center gap-2.5 min-w-0">
                      <span
                        className="w-3 h-3 rounded-sm shrink-0"
                        style={{ backgroundColor: p.color }}
                      />
                      <span className="font-semibold text-white truncate">{p.name}</span>
                    </div>
                    <div className="col-span-2 text-right font-mono tabular-nums text-stone-400">
                      {falls}
                    </div>
                    <div className="col-span-3 text-right font-mono tabular-nums font-bold text-base text-amber-200">
                      {pts} puan
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="grid sm:grid-cols-2 gap-3">
            <button
              type="button"
              onClick={startMatch}
              className="min-h-[50px] rounded-2xl bg-amber-400 hover:bg-amber-300 text-stone-950 font-display font-bold text-sm sm:text-base flex items-center justify-center gap-2 cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
              <span>Aynı Ekiple Tekrar Oyna</span>
            </button>
            <button
              type="button"
              onClick={() => {
                phaseRef.current = 'setup';
                setPhase('setup');
              }}
              className="min-h-[50px] rounded-2xl border border-[#4F3B2E] bg-[#261D18] hover:bg-[#32261F] text-white font-semibold text-sm sm:text-base cursor-pointer"
            >
              Kurulum Ayarlarına Dön
            </button>
          </div>
        </main>
      </div>
    );
  }

  // ---------------- ACTIVE PLAY SCREEN ----------------
  const statusStyles =
    previewEval.status === 'safe'
      ? {
          bg: 'bg-emerald-500/12 border-emerald-500/40 text-emerald-300',
          bar: 'bg-emerald-400',
          icon: <ShieldCheck className="w-4 h-4 shrink-0" />,
        }
      : previewEval.status === 'risky'
        ? {
            bg: 'bg-amber-500/14 border-amber-400/50 text-amber-300',
            bar: 'bg-amber-400',
            icon: <AlertTriangle className="w-4 h-4 shrink-0" />,
          }
        : {
            bg: 'bg-rose-500/16 border-rose-500/50 text-rose-300',
            bar: 'bg-rose-400',
            icon: <Skull className="w-4 h-4 shrink-0" />,
          };

  const heightGain = Math.max(0, previewEval.projectedTopY - currentHeight);

  return (
    <div className="h-[100dvh] w-full bg-[#120D0A] text-stone-100 flex flex-col overflow-hidden select-none">
      {/* Compact Top HUD */}
      <header className="shrink-0 bg-[#1A130F]/95 border-b border-[#3A2B22] px-3 sm:px-5 h-13 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={returnToSetup}
            aria-label="Kuruluma dön"
            className="min-h-[40px] min-w-[40px] -ml-1.5 flex items-center justify-center text-amber-200 hover:text-white cursor-pointer"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <div className="flex items-center gap-2 min-w-0">
            <span
              className="w-3 h-3 rounded-sm shrink-0"
              style={{ backgroundColor: activePlayer.color }}
              aria-hidden="true"
            />
            <span className="font-display font-bold text-sm sm:text-base text-white truncate">
              {activePlayer.name}
            </span>
          </div>
        </div>

        {/* Center Live Height & Round Metrics */}
        <div className="flex items-center gap-3 sm:gap-5 text-xs sm:text-sm font-mono tabular-nums shrink-0">
          <div className="flex items-center gap-1 text-amber-300 font-bold whitespace-nowrap">
            <Ruler className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{currentHeight.toFixed(1)} m</span>
          </div>
          {totalRounds > 1 && (
            <span className="text-stone-300 whitespace-nowrap">
              Tur {currentRound}/{totalRounds}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {currentHeight >= 5 && (
            <button
              type="button"
              onClick={() => setOverviewCamera((v) => !v)}
              aria-label={overviewCamera ? 'Zirveye odaklan' : 'Tüm kuleyi gör'}
              className={`min-h-[36px] px-2.5 rounded-lg border text-[11px] font-semibold flex items-center gap-1 transition-colors whitespace-nowrap cursor-pointer ${
                overviewCamera
                  ? 'bg-amber-400 border-amber-300 text-stone-950'
                  : 'bg-[#281E17] border-[#4A382B] text-amber-200'
              }`}
            >
              {overviewCamera ? <Maximize2 className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
              <span className="hidden sm:inline">{overviewCamera ? 'Zirve' : 'Tüm Kule'}</span>
            </button>
          )}
          <button
            type="button"
            onClick={onToggleMute}
            aria-label={muted ? 'Sesi aç' : 'Sesi kapat'}
            className="min-h-[40px] min-w-[40px] flex items-center justify-center text-amber-200 hover:text-white cursor-pointer"
          >
            {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
          </button>
        </div>
      </header>

      {/* Main Play Workspace */}
      <div className="flex-1 min-h-0 max-w-6xl w-full mx-auto lg:px-6 lg:py-4 grid grid-cols-1 lg:grid-cols-12 gap-0 lg:gap-6">
        {/* Desktop Left Rail: Altitude Tracker & Standings */}
        <aside className="hidden lg:flex lg:col-span-3 flex-col gap-4">
          <div className="rounded-2xl border border-[#3E2F25] bg-[#1D1612] p-4 space-y-3">
            <div className="flex items-center justify-between text-xs font-semibold text-amber-300">
              <span>Kule Yüksekliği</span>
              <span className="font-mono tabular-nums text-stone-400">
                {placedStack.length} şekil
              </span>
            </div>
            <div className="flex items-baseline justify-between">
              <span className="font-mono tabular-nums font-extrabold text-3xl text-white">
                {currentHeight.toFixed(1)} m
              </span>
              {bestHeight > 0 && (
                <span className="text-xs text-amber-300/90 font-mono tabular-nums">
                  Rekor {bestHeight.toFixed(1)} m
                </span>
              )}
            </div>
            <p className="text-xs text-stone-400">
              Düz sabit zeminde şekilleri kilitleyerek mümkün olduğunca yukarı çıkın.
            </p>
          </div>

          <div className="rounded-2xl border border-[#3E2F25] bg-[#1D1612] p-4 flex-1 overflow-y-auto">
            <div className="text-xs font-semibold text-amber-300 mb-3">Oyuncular</div>
            <div className="space-y-1.5">
              {players.map((p, idx) => {
                const isTurn = idx === turnIndex;
                return (
                  <div
                    key={p.id}
                    className={`flex items-center justify-between px-3 py-2 rounded-xl border transition-colors ${
                      isTurn
                        ? 'bg-amber-500/15 border-amber-400/70 text-white'
                        : 'bg-[#140F0C]/80 border-transparent text-stone-300'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className="w-2.5 h-2.5 rounded-sm shrink-0"
                        style={{ backgroundColor: p.color }}
                      />
                      <span className="text-sm font-medium truncate">{p.name}</span>
                    </div>
                    <span className="text-xs font-mono tabular-nums font-bold text-amber-200">
                      {scores[p.id] ?? 0} p
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </aside>

        {/* Center Interactive Climb Canvas */}
        <section className="lg:col-span-6 flex-1 min-h-0 flex flex-col relative">
          {/* Mobile Compact Active Shape + Next Shape Strip */}
          <div className="lg:hidden shrink-0 px-3 py-1.5 bg-[#18120E] border-b border-[#33251D] flex items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2 min-w-0">
              <span className="font-semibold text-white truncate">
                {activePiece.archetype.name}
              </span>
              <span className="text-stone-400 font-mono tabular-nums whitespace-nowrap">
                {activePiece.archetype.weightKg.toFixed(1)} kg
              </span>
              {bestHeight > 0 && (
                <span className="text-amber-400/90 font-mono tabular-nums whitespace-nowrap">
                  · Rekor {bestHeight.toFixed(1)}m
                </span>
              )}
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <span className="text-stone-400">Sıradaki:</span>
              <MiniShapePreview piece={nextPiece} maxDim={28} />
            </div>
          </div>

          <div className="flex-1 min-h-0 relative lg:rounded-2xl lg:border lg:border-[#463529] overflow-hidden">
            <canvas
              ref={canvasRef}
              onPointerDown={(e) => {
                if (phaseRef.current !== 'playing') return;
                if (overviewRef.current) setOverviewCamera(false);
                e.currentTarget.setPointerCapture(e.pointerId);
                draggingRef.current = true;
                updateDropXFromPointer(e.clientX);
              }}
              onPointerMove={(e) => {
                if (!draggingRef.current || phaseRef.current !== 'playing') return;
                updateDropXFromPointer(e.clientX);
              }}
              onPointerUp={() => {
                draggingRef.current = false;
              }}
              onPointerCancel={() => {
                draggingRef.current = false;
              }}
              className="w-full h-full block touch-none cursor-ew-resize"
            />

            {phase === 'handoff' && (
              <div className="absolute inset-0 bg-[#0E0A08]/86 backdrop-blur-sm flex items-center justify-center p-5 z-20">
                <div className="w-full max-w-xs rounded-2xl border border-[#4D3A2D] bg-[#211914] p-6 text-center space-y-4 animate-pop-in">
                  <div
                    className="w-12 h-12 rounded-2xl mx-auto flex items-center justify-center font-display font-extrabold text-xl text-stone-950"
                    style={{ backgroundColor: activePlayer.color }}
                  >
                    {activePlayer.name.slice(0, 1).toUpperCase()}
                  </div>
                  <div>
                    <p className="text-xs text-amber-400 font-medium">Telefonu devret</p>
                    <h2 className="text-2xl font-extrabold text-white mt-0.5">
                      Sıra {activePlayer.name}&apos;de
                    </h2>
                    <p className="text-xs text-stone-400 mt-1">
                      Şekil: {activePiece.archetype.name} ({activePiece.archetype.weightKg.toFixed(1)} kg)
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      phaseRef.current = 'playing';
                      setPhase('playing');
                    }}
                    className="w-full min-h-[48px] rounded-xl bg-amber-400 hover:bg-amber-300 text-stone-950 font-bold text-sm cursor-pointer"
                  >
                    Hazırım, Hamle Yap
                  </button>
                </div>
              </div>
            )}

            {/* Round Summary Overlay */}
            {phase === 'round_summary' && roundSummary && (
              <div className="absolute inset-0 bg-[#0E0A08]/88 backdrop-blur-sm flex items-center justify-center p-4 z-30">
                <div className="w-full max-w-sm rounded-2xl border border-[#4E3B2D] bg-[#211914] p-5 space-y-4 animate-pop-in">
                  <div className="text-center space-y-1.5">
                    <div className="w-12 h-12 rounded-2xl bg-amber-400/20 text-amber-300 mx-auto flex items-center justify-center">
                      <Trophy className="w-6 h-6" />
                    </div>
                    <p className="text-xs text-amber-400 font-mono tabular-nums">
                      {totalRounds === 1
                        ? 'Kule Sonucu'
                        : `Tur ${roundSummary.roundNumber} / ${totalRounds} Sonucu`}
                    </p>
                    <h2 className="text-2xl font-extrabold text-white">
                      {roundSummary.loserName} kuleyi devirdi!
                    </h2>
                    <p className="text-xs text-stone-300">
                      Ulaşılan zirve:{' '}
                      <strong className="text-amber-300 font-mono tabular-nums">
                        {roundSummary.peakHeight.toFixed(1)} m
                      </strong>{' '}
                      ({roundSummary.placedCount} şekil)
                      {roundSummary.newRecord && ' · Yeni Rekor!'}
                    </p>
                  </div>

                  <div className="max-h-40 overflow-y-auto space-y-1.5 bg-[#15100D] rounded-xl p-2.5 border border-[#36281F]">
                    {sortedStandings.map((p) => {
                      const gotPoint = roundSummary.awardedIds.includes(p.id);
                      return (
                        <div
                          key={p.id}
                          className="flex items-center justify-between text-xs px-2.5 py-1.5 rounded-lg bg-[#1E1713]"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <span
                              className="w-2.5 h-2.5 rounded-sm shrink-0"
                              style={{ backgroundColor: p.color }}
                            />
                            <span className="font-medium text-stone-100 truncate">{p.name}</span>
                          </div>
                          <div className="flex items-center gap-2 font-mono tabular-nums shrink-0">
                            {gotPoint ? (
                              <span className="text-emerald-300 font-semibold">+1</span>
                            ) : (
                              <span className="text-rose-400">0</span>
                            )}
                            <span className="text-amber-200 font-bold w-10 text-right">
                              {scores[p.id] ?? 0} p
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  <button
                    type="button"
                    onClick={handleAdvanceAfterRound}
                    className="w-full min-h-[48px] rounded-xl bg-amber-400 hover:bg-amber-300 text-stone-950 font-display font-bold text-sm cursor-pointer"
                  >
                    {currentRound >= totalRounds
                      ? 'Final Puan Tablosunu Gör'
                      : `${currentRound + 1}. Tura Geç`}
                  </button>
                </div>
              </div>
            )}
          </div>
        </section>

        {/* Desktop Right Rail */}
        <aside className="hidden lg:flex lg:col-span-3 flex-col gap-4">
          <div className="rounded-2xl border border-[#3E2F25] bg-[#1D1612] p-4 space-y-3.5">
            <div className="flex items-center justify-between gap-2">
              <div>
                <div className="text-xs text-amber-300 font-semibold">Aktif Şekil</div>
                <div className="text-base font-bold text-white mt-0.5">
                  {activePiece.archetype.name}
                </div>
                <div className="text-xs text-stone-400">
                  {activePiece.archetype.weightKg.toFixed(1)} kg · {activePiece.archetype.impactLabel}
                </div>
              </div>
              <MiniShapePreview piece={activePiece} maxDim={46} />
            </div>

            <div className={`rounded-xl border p-3 space-y-2 ${statusStyles.bg}`}>
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 font-bold text-sm">
                  {statusStyles.icon}
                  <span>{getStatusLabel(previewEval.status)}</span>
                </div>
                <span className="font-mono tabular-nums font-bold text-sm">
                  %{previewEval.balancePercent}
                </span>
              </div>
              <div className="h-1.5 rounded-full bg-black/35 overflow-hidden">
                <div
                  className={`h-full transition-transform duration-150 origin-left ${statusStyles.bar}`}
                  style={{ transform: `scaleX(${previewEval.balancePercent / 100})` }}
                />
              </div>
              <div className="text-[11px] font-mono tabular-nums opacity-90 flex items-center justify-between">
                <span>Tahmini Zirve: {previewEval.projectedTopY.toFixed(1)} m</span>
                {heightGain > 0.05 && <span>+{heightGain.toFixed(1)} m</span>}
              </div>
            </div>
          </div>

          <div className="rounded-2xl border border-[#3E2F25] bg-[#1D1612] p-4">
            <div className="text-xs font-semibold text-amber-300 mb-2">Sonraki Şekil</div>
            <div className="rounded-xl bg-[#140F0C] border border-[#33251D] p-3 flex items-center justify-between gap-3">
              <div>
                <div className="text-sm font-bold text-white">{nextPiece.archetype.name}</div>
                <div className="text-xs text-stone-400 font-mono tabular-nums">
                  {nextPiece.archetype.weightKg.toFixed(1)} kg · {nextPiece.archetype.impactLabel}
                </div>
              </div>
              <MiniShapePreview piece={nextPiece} maxDim={42} />
            </div>
          </div>

          <div className="rounded-2xl border border-[#3E2F25] bg-[#1D1612] p-4 space-y-2.5">
            <div className="grid grid-cols-4 gap-2">
              <button
                type="button"
                onClick={() => nudgeDropX(-0.2)}
                disabled={phase !== 'playing'}
                aria-label="Sola kaydır"
                className="min-h-[44px] rounded-xl bg-[#2A2019] hover:bg-[#382B22] disabled:opacity-35 border border-[#4D3A2D] text-amber-100 flex items-center justify-center cursor-pointer"
              >
                <ChevronLeft className="w-5 h-5" />
              </button>
              <button
                type="button"
                onClick={handleRotate}
                disabled={!activePiece.archetype.canRotate || phase !== 'playing'}
                aria-label="90 derece döndür"
                className="min-h-[44px] rounded-xl bg-[#2A2019] hover:bg-[#382B22] disabled:opacity-35 border border-[#4D3A2D] text-amber-100 flex items-center justify-center cursor-pointer"
              >
                <RotateCw className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={handleRerollPiece}
                disabled={rerollsLeft <= 0 || phase !== 'playing'}
                aria-label="Şekli değiştir"
                title="Turda 1 kez sıradaki şekille değiştir"
                className="min-h-[44px] rounded-xl bg-[#2A2019] hover:bg-[#382B22] disabled:opacity-35 border border-[#4D3A2D] text-amber-300 flex items-center justify-center cursor-pointer"
              >
                <Repeat2 className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => nudgeDropX(0.2)}
                disabled={phase !== 'playing'}
                aria-label="Sağa kaydır"
                className="min-h-[44px] rounded-xl bg-[#2A2019] hover:bg-[#382B22] disabled:opacity-35 border border-[#4D3A2D] text-amber-100 flex items-center justify-center cursor-pointer"
              >
                <ChevronRight className="w-5 h-5" />
              </button>
            </div>
            <button
              type="button"
              onClick={handlePlacePiece}
              disabled={phase !== 'playing'}
              className="w-full min-h-[48px] rounded-xl bg-amber-400 hover:bg-amber-300 disabled:opacity-40 text-stone-950 font-display font-bold text-sm flex items-center justify-center gap-2 cursor-pointer"
            >
              <ArrowDownToLine className="w-4 h-4" />
              <span>Şekli Bırak</span>
            </button>
            <p className="text-[11px] text-stone-400 leading-relaxed">
              Her 5 metrede gökyüzü bonusu açılır. Turda 1 kez şekli değiştirebilirsin
              {perfectStreak >= 2 ? ` · ${perfectStreak}x Mükemmel Seri!` : '.'}
            </p>
          </div>
        </aside>
      </div>

      {/* Mobile Ergonomic Thumb-Zone Pre-Move Status + Controls */}
      <div className="lg:hidden shrink-0 bg-[#1A130F] border-t border-[#3A2B22] px-3 pt-2 pb-safe space-y-2">
        <div
          className={`max-w-md mx-auto rounded-xl border px-3 py-1.5 flex items-center justify-between gap-2 text-xs ${statusStyles.bg}`}
        >
          <div className="flex items-center gap-1.5 font-bold">
            {statusStyles.icon}
            <span>{getStatusLabel(previewEval.status)}</span>
            <span className="opacity-70">·</span>
            <span className="font-mono tabular-nums">%{previewEval.balancePercent}</span>
          </div>
          <span className="font-mono tabular-nums font-semibold">
            Zirve {previewEval.projectedTopY.toFixed(1)} m
          </span>
        </div>

        <div className="max-w-md mx-auto grid grid-cols-6 gap-1.5">
          <button
            type="button"
            onClick={() => nudgeDropX(-0.2)}
            disabled={phase !== 'playing'}
            aria-label="Sola ince ayar"
            className="min-h-[48px] rounded-xl bg-[#291F18] active:bg-[#3A2C22] disabled:opacity-35 border border-[#4B382B] text-amber-100 flex items-center justify-center cursor-pointer"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>
          <button
            type="button"
            onClick={() => nudgeDropX(0.2)}
            disabled={phase !== 'playing'}
            aria-label="Sağa ince ayar"
            className="min-h-[48px] rounded-xl bg-[#291F18] active:bg-[#3A2C22] disabled:opacity-35 border border-[#4B382B] text-amber-100 flex items-center justify-center cursor-pointer"
          >
            <ChevronRight className="w-5 h-5" />
          </button>
          <button
            type="button"
            onClick={handleRotate}
            disabled={!activePiece.archetype.canRotate || phase !== 'playing'}
            className="min-h-[48px] rounded-xl bg-[#2E221A] active:bg-[#413024] disabled:opacity-35 border border-[#523D2F] text-amber-100 flex flex-col items-center justify-center gap-0.5 cursor-pointer"
          >
            <RotateCw className="w-4 h-4" />
            <span className="text-[10px] font-semibold">Döndür</span>
          </button>
          <button
            type="button"
            onClick={handleRerollPiece}
            disabled={rerollsLeft <= 0 || phase !== 'playing'}
            className="min-h-[48px] rounded-xl bg-[#291F18] active:bg-[#3A2C22] disabled:opacity-35 border border-[#4B382B] text-amber-300 flex flex-col items-center justify-center gap-0.5 cursor-pointer"
          >
            <Repeat2 className="w-4 h-4" />
            <span className="text-[10px] font-semibold">Değiş</span>
          </button>
          <button
            type="button"
            onClick={handlePlacePiece}
            disabled={phase !== 'playing'}
            className="col-span-2 min-h-[48px] rounded-xl bg-amber-400 active:bg-amber-300 disabled:opacity-40 text-stone-950 font-display font-extrabold text-sm flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <ArrowDownToLine className="w-4 h-4" />
            <span>Bırak</span>
          </button>
        </div>
      </div>
    </div>
  );
};
