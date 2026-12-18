import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownToLine,
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Flame,
  Gauge,
  Pause,
  Play,
  Repeat2,
  RotateCcw,
  RotateCw,
  Trophy,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { Player, createDefaultPlayers } from '../../types/party';
import { PlayerRosterEditor } from '../../components/PlayerRosterEditor';
import { soundFX } from '../../utils/sound';
import {
  ActiveBlokPiece,
  BLOK_CEILING_ROWS,
  BLOK_COLS,
  BLOK_TOTAL_ROWS,
  GridCell,
  PIECE_TEMPLATES,
  ShapeId,
  canPlaceAt,
  clampColForPiece,
  clearCompletedRows,
  createEmptyGrid,
  drawEndlessPiece,
  getDifficultyForCount,
  getLandingRow,
  getPackingDensity,
  getShapeBounds,
  getShapeCells,
  getTowerHeight,
  rotatePieceWithKick,
} from './engine';

interface BlokEkibiGameProps {
  onBackToHub: () => void;
  muted: boolean;
  onToggleMute: () => void;
}

type ScreenPhase = 'setup' | 'playing' | 'paused' | 'handoff' | 'gameover';

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  alpha: number;
  life: number;
  maxLife: number;
  gravity: number;
  rot: number;
  vrot: number;
}

interface FloatingBanner {
  text: string;
  subtext?: string;
  color: string;
  until: number;
}

const BEST_SCORE_KEY = 'partybox_blok_ekibi_best_v2';
const VISIBLE_ROWS = BLOK_CEILING_ROWS + 2;

function loadBestScore(): number {
  try {
    const raw = window.localStorage.getItem(BEST_SCORE_KEY);
    return raw ? Math.max(0, parseInt(raw, 10) || 0) : 0;
  } catch {
    return 0;
  }
}

function saveBestScore(score: number): void {
  try {
    window.localStorage.setItem(BEST_SCORE_KEY, String(score));
  } catch {
    // Ignore storage quota errors
  }
}

function MiniPiecePreview({
  shapeId,
  size = 13,
  emptyLabel,
}: {
  shapeId: ShapeId | null;
  size?: number;
  emptyLabel?: string;
}) {
  if (!shapeId) {
    return (
      <div className="flex items-center justify-center h-9 text-xs text-slate-500 font-medium">
        {emptyLabel ?? 'Boş'}
      </div>
    );
  }
  const tpl = PIECE_TEMPLATES[shapeId];
  const cells = getShapeCells(shapeId, 0);
  const bounds = getShapeBounds(shapeId, 0);
  const w = bounds.width * size;
  const h = bounds.height * size;

  return (
    <svg
      width={w + 4}
      height={h + 4}
      viewBox={`0 0 ${w + 4} ${h + 4}`}
      className="overflow-visible shrink-0"
      aria-label={tpl.name}
    >
      {cells.map(([dx, dy], idx) => {
        const px = 2 + (dx - bounds.minX) * size;
        const py = 2 + (bounds.maxY - dy) * size;
        return (
          <g key={idx}>
            <rect
              x={px + 0.75}
              y={py + 0.75}
              width={size - 1.5}
              height={size - 1.5}
              rx={2.5}
              fill={tpl.baseColor}
            />
            <rect
              x={px + 2}
              y={py + 1.5}
              width={size - 4}
              height={Math.max(2, size * 0.22)}
              rx={1}
              fill={tpl.lightColor}
              opacity={0.75}
            />
          </g>
        );
      })}
    </svg>
  );
}

export const BlokEkibiGame: React.FC<BlokEkibiGameProps> = ({
  onBackToHub,
  muted,
  onToggleMute,
}) => {
  const [phase, setPhase] = useState<ScreenPhase>('setup');
  const [players, setPlayers] = useState<Player[]>(() => createDefaultPlayers(4));
  const [passPhonePause, setPassPhonePause] = useState(false);
  const [bestScore, setBestScore] = useState<number>(() => loadBestScore());

  const [hudState, setHudState] = useState({
    turnIndex: 0,
    score: 0,
    level: 1,
    speedLabel: 'Başlangıç',
    towerHeight: 0,
    placedCount: 0,
    fullRows: 0,
    density: 100,
    nextShape: null as ShapeId | null,
    holdShape: null as ShapeId | null,
    usedSwapThisTurn: false,
    nearCeiling: false,
    contributions: {} as Record<string, number>,
  });

  // Mutable 60fps refs
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const gridRef = useRef<(GridCell | null)[][]>(createEmptyGrid());
  const activePieceRef = useRef<ActiveBlokPiece | null>(null);
  const nextShapeRef = useRef<ShapeId>('I');
  const holdShapeRef = useRef<ShapeId | null>(null);
  const usedSwapRef = useRef<boolean>(false);
  const turnIndexRef = useRef<number>(0);
  const scoreRef = useRef<number>(0);
  const placedCountRef = useRef<number>(0);
  const prevFullRowsRef = useRef<number>(0);
  const prevLevelRef = useRef<number>(1);
  const contributionsRef = useRef<Record<string, number>>({});
  const lockTimerRef = useRef<number>(0);
  const shakeRef = useRef<number>(0);
  const particlesRef = useRef<Particle[]>([]);
  const bannerRef = useRef<FloatingBanner | null>(null);
  const phaseRef = useRef<ScreenPhase>('setup');
  const playersRef = useRef<Player[]>(players);
  const passPhonePauseRef = useRef<boolean>(passPhonePause);
  const pointerActiveRef = useRef<boolean>(false);
  const boardRectRef = useRef({ x: 0, y: 0, w: 300, h: 480, cell: 24 });

  useEffect(() => {
    phaseRef.current = phase;
  }, [phase]);
  useEffect(() => {
    playersRef.current = players;
  }, [players]);
  useEffect(() => {
    passPhonePauseRef.current = passPhonePause;
  }, [passPhonePause]);

  const syncHud = useCallback(() => {
    const height = getTowerHeight(gridRef.current);
    const diff = getDifficultyForCount(placedCountRef.current);
    const density = getPackingDensity(gridRef.current);

    setHudState({
      turnIndex: turnIndexRef.current,
      score: scoreRef.current,
      level: diff.level,
      speedLabel: diff.label,
      towerHeight: height,
      placedCount: placedCountRef.current,
      fullRows: prevFullRowsRef.current,
      density,
      nextShape: nextShapeRef.current,
      holdShape: holdShapeRef.current,
      usedSwapThisTurn: usedSwapRef.current,
      nearCeiling: height >= BLOK_CEILING_ROWS - 4,
      contributions: { ...contributionsRef.current },
    });
  }, []);

  const spawnLockBurst = useCallback(
    (cells: Array<{ col: number; row: number; color: string }>, golden = false) => {
      const { x, y, h, cell } = boardRectRef.current;
      for (const item of cells) {
        const cx = x + (item.col + 0.5) * cell;
        const cy = y + h - (item.row + 0.5) * cell;
        const count = golden ? 6 : 3;
        for (let i = 0; i < count; i++) {
          const angle = Math.random() * Math.PI * 2;
          const speed = golden ? 65 + Math.random() * 120 : 25 + Math.random() * 65;
          particlesRef.current.push({
            x: cx + (Math.random() - 0.5) * cell * 0.6,
            y: cy + (Math.random() - 0.5) * cell * 0.6,
            vx: Math.cos(angle) * speed,
            vy: -25 - Math.random() * 75,
            size: golden ? 3.5 + Math.random() * 3.5 : 2.2 + Math.random() * 2.5,
            color: golden ? '#FDE047' : item.color,
            alpha: 1,
            life: 0,
            maxLife: golden ? 0.55 + Math.random() * 0.25 : 0.32 + Math.random() * 0.22,
            gravity: 165,
            rot: Math.random() * Math.PI,
            vrot: (Math.random() - 0.5) * 9,
          });
        }
      }
    },
    []
  );

  const spawnNextPiece = useCallback(
    (advanceTurn: boolean) => {
      if (advanceTurn) {
        turnIndexRef.current = (turnIndexRef.current + 1) % playersRef.current.length;
      }
      usedSwapRef.current = false;
      lockTimerRef.current = 0;

      const diff = getDifficultyForCount(placedCountRef.current);
      const shapeToSpawn = nextShapeRef.current;
      nextShapeRef.current = drawEndlessPiece(diff.level, shapeToSpawn);

      const bounds = getShapeBounds(shapeToSpawn, 0);
      const centerCol = Math.floor((BLOK_COLS - bounds.width) / 2) - bounds.minX;
      const spawnCol = clampColForPiece(shapeToSpawn, 0, centerCol);
      const spawnRow = BLOK_CEILING_ROWS - bounds.height + 1;

      // If even spawning at the top chamber is already blocked -> Game Over
      if (!canPlaceAt(gridRef.current, shapeToSpawn, 0, spawnCol, spawnRow)) {
        activePieceRef.current = null;
        shakeRef.current = 0.55;
        soundFX.blokDefeat();
        setBestScore((prev) => {
          const nextBest = Math.max(prev, scoreRef.current);
          saveBestScore(nextBest);
          return nextBest;
        });
        phaseRef.current = 'gameover';
        setPhase('gameover');
        syncHud();
        return;
      }

      activePieceRef.current = {
        shapeId: shapeToSpawn,
        rotation: 0,
        col: spawnCol,
        y: spawnRow,
      };

      const activePlayer = playersRef.current[turnIndexRef.current];
      if (advanceTurn && passPhonePauseRef.current) {
        phaseRef.current = 'handoff';
        setPhase('handoff');
      } else if (!bannerRef.current || performance.now() > bannerRef.current.until) {
        bannerRef.current = {
          text: `Sıra: ${activePlayer.name}`,
          subtext: PIECE_TEMPLATES[shapeToSpawn].name,
          color: activePlayer.color,
          until: performance.now() + 820,
        };
      }
      syncHud();
    },
    [syncHud]
  );

  const lockActivePiece = useCallback(() => {
    const piece = activePieceRef.current;
    if (!piece) return;

    const landingRow = getLandingRow(
      gridRef.current,
      piece.shapeId,
      piece.rotation,
      piece.col,
      piece.y
    );
    const tpl = PIECE_TEMPLATES[piece.shapeId];
    const cells = getShapeCells(piece.shapeId, piece.rotation);
    const currentPlayer = playersRef.current[turnIndexRef.current];
    const now = performance.now();

    // Place every cell into the shared structure
    for (const [dx, dy] of cells) {
      const c = piece.col + dx;
      const r = landingRow + dy;
      if (r >= 0 && r < BLOK_TOTAL_ROWS && c >= 0 && c < BLOK_COLS) {
        gridRef.current[r][c] = {
          shapeId: piece.shapeId,
          baseColor: tpl.baseColor,
          lightColor: tpl.lightColor,
          darkColor: tpl.darkColor,
          playerId: currentPlayer.id,
          playerColor: currentPlayer.color,
          placedAt: now,
        };
      }
    }

    placedCountRef.current += 1;
    contributionsRef.current[currentPlayer.id] =
      (contributionsRef.current[currentPlayer.id] ?? 0) + 1;

    // Classic block puzzle line clearing: full horizontal rows vanish and upper blocks drop down
    const { clearedRows, clearedCount } = clearCompletedRows(gridRef.current);
    prevFullRowsRef.current += clearedCount;

    const diff = getDifficultyForCount(placedCountRef.current);
    const leveledUp = diff.level > prevLevelRef.current;
    if (leveledUp) {
      prevLevelRef.current = diff.level;
    }

    const linePointsTable = [0, 120, 300, 550, 900];
    const clearBonus =
      (linePointsTable[Math.min(4, clearedCount)] ?? clearedCount * 250) *
      Math.max(1, Math.floor((diff.level + 1) / 2));
    const gainedPoints = cells.length * 10 + diff.level * 5 + clearBonus;
    scoreRef.current += gainedPoints;

    activePieceRef.current = null;

    if (clearedCount > 0) {
      // Spark burst across every cleared row
      const clearCells: Array<{ col: number; row: number; color: string }> = [];
      for (const r of clearedRows) {
        for (let c = 0; c < BLOK_COLS; c++) {
          clearCells.push({ col: c, row: r, color: '#FDE047' });
        }
      }
      spawnLockBurst(clearCells, true);
      if (clearedCount >= 3) {
        soundFX.blokVictory();
      } else {
        soundFX.cardLastShout();
      }
      bannerRef.current = {
        text:
          clearedCount >= 4
            ? `Dörtlü Blok Temizliği! +${clearBonus}`
            : `${clearedCount} Satır Temizlendi! +${clearBonus}`,
        subtext: leveledUp
          ? `Seviye ${diff.level} (${diff.label}) — ${currentPlayer.name} boşluk açtı!`
          : `${currentPlayer.name} harika bir boşluk açtı`,
        color: '#FBBF24',
        until: performance.now() + 1350,
      };
    }

    // Check ceiling AFTER completed rows clear: rows 0..19 are inside the chamber, row 20+ breaches ceiling
    if (getTowerHeight(gridRef.current) > BLOK_CEILING_ROWS) {
      shakeRef.current = 0.6;
      soundFX.blokDefeat();
      spawnLockBurst(
        cells.map(([dx, dy]) => ({
          col: piece.col + dx,
          row: landingRow + dy,
          color: '#FB7185',
        })),
        false
      );
      setBestScore((prev) => {
        const nextBest = Math.max(prev, scoreRef.current);
        saveBestScore(nextBest);
        return nextBest;
      });
      phaseRef.current = 'gameover';
      setPhase('gameover');
      syncHud();
      return;
    }

    if (clearedCount === 0) {
      soundFX.blokLock(getTowerHeight(gridRef.current) / BLOK_CEILING_ROWS);
      spawnLockBurst(
        cells.map(([dx, dy]) => ({
          col: piece.col + dx,
          row: landingRow + dy,
          color: tpl.lightColor,
        })),
        false
      );
      if (leveledUp) {
        bannerRef.current = {
          text: `Seviye ${diff.level} — ${diff.label}`,
          subtext: diff.level >= 3 ? 'Tempo arttı · Yeni zor şekiller devrede!' : 'İniş hızı arttı!',
          color: '#38BDF8',
          until: performance.now() + 1350,
        };
      }
    }

    spawnNextPiece(true);
  }, [spawnLockBurst, spawnNextPiece, syncHud]);

  const lockActivePieceRef = useRef(lockActivePiece);
  lockActivePieceRef.current = lockActivePiece;

  const startGame = useCallback(() => {
    const cleanPlayers = players.map((p, idx) => ({
      ...p,
      name: p.name.trim() || `Oyuncu ${idx + 1}`,
    }));
    setPlayers(cleanPlayers);
    playersRef.current = cleanPlayers;

    gridRef.current = createEmptyGrid();
    nextShapeRef.current = drawEndlessPiece(1);
    holdShapeRef.current = null;
    usedSwapRef.current = false;
    turnIndexRef.current = 0;
    scoreRef.current = 0;
    placedCountRef.current = 0;
    prevFullRowsRef.current = 0;
    prevLevelRef.current = 1;
    contributionsRef.current = Object.fromEntries(cleanPlayers.map((p) => [p.id, 0]));
    particlesRef.current = [];
    shakeRef.current = 0;
    bannerRef.current = null;

    phaseRef.current = 'playing';
    setPhase('playing');
    spawnNextPiece(false);
  }, [players, spawnNextPiece]);

  const movePieceToColumn = useCallback((targetCol: number) => {
    if (phaseRef.current !== 'playing') return;
    const piece = activePieceRef.current;
    if (!piece) return;

    const clamped = clampColForPiece(piece.shapeId, piece.rotation, targetCol);
    if (clamped === piece.col) return;

    const rowCheck = Math.floor(piece.y);
    const step = clamped > piece.col ? 1 : -1;
    let curCol = piece.col;
    while (curCol !== clamped) {
      const nextCol = curCol + step;
      if (canPlaceAt(gridRef.current, piece.shapeId, piece.rotation, nextCol, rowCheck)) {
        curCol = nextCol;
      } else {
        break;
      }
    }
    if (curCol !== piece.col) {
      piece.col = curCol;
      soundFX.blokMove();
    }
  }, []);

  const nudgeColumn = useCallback(
    (delta: number) => {
      const piece = activePieceRef.current;
      if (!piece) return;
      movePieceToColumn(piece.col + delta);
    },
    [movePieceToColumn]
  );

  const handleRotate = useCallback(() => {
    if (phaseRef.current !== 'playing') return;
    const piece = activePieceRef.current;
    if (!piece) return;
    const rotated = rotatePieceWithKick(gridRef.current, piece);
    if (rotated) {
      activePieceRef.current = rotated;
      soundFX.blokRotate();
    }
  }, []);

  const handleEarlyDrop = useCallback(() => {
    if (phaseRef.current !== 'playing') return;
    const piece = activePieceRef.current;
    if (!piece) return;
    const landRow = getLandingRow(
      gridRef.current,
      piece.shapeId,
      piece.rotation,
      piece.col,
      piece.y
    );
    piece.y = landRow;
    lockActivePiece();
  }, [lockActivePiece]);

  const handleSwapHold = useCallback(() => {
    if (phaseRef.current !== 'playing') return;
    const piece = activePieceRef.current;
    if (!piece || usedSwapRef.current) return;

    const diff = getDifficultyForCount(placedCountRef.current);
    const currentShape = piece.shapeId;
    const hadHold = holdShapeRef.current !== null;
    const replacement: ShapeId = hadHold ? holdShapeRef.current! : nextShapeRef.current;

    const bounds = getShapeBounds(replacement, 0);
    const centerCol = Math.floor((BLOK_COLS - bounds.width) / 2) - bounds.minX;
    const spawnCol = clampColForPiece(replacement, 0, centerCol);
    const baseSpawnRow = BLOK_CEILING_ROWS - bounds.height + 1;

    let validSpawnRow: number | null = null;
    if (canPlaceAt(gridRef.current, replacement, 0, spawnCol, baseSpawnRow)) {
      validSpawnRow = baseSpawnRow;
    } else if (canPlaceAt(gridRef.current, replacement, 0, spawnCol, baseSpawnRow + 1)) {
      validSpawnRow = baseSpawnRow + 1;
    }
    if (validSpawnRow === null) {
      soundFX.cardPenalty();
      return;
    }

    holdShapeRef.current = currentShape;
    if (!hadHold) {
      nextShapeRef.current = drawEndlessPiece(diff.level, replacement);
    }

    usedSwapRef.current = true;
    soundFX.blokSwap();

    activePieceRef.current = {
      shapeId: replacement,
      rotation: 0,
      col: spawnCol,
      y: validSpawnRow,
    };
    lockTimerRef.current = 0;
    syncHud();
  }, [syncHud]);

  // Keyboard support
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (phaseRef.current !== 'playing') return;
      if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') {
        e.preventDefault();
        nudgeColumn(-1);
      } else if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') {
        e.preventDefault();
        nudgeColumn(1);
      } else if (e.key === 'ArrowUp' || e.key === 'w' || e.key === 'W') {
        e.preventDefault();
        handleRotate();
      } else if (e.key === ' ' || e.key === 'ArrowDown') {
        e.preventDefault();
        handleEarlyDrop();
      } else if (e.key === 'Shift' || e.key === 'c' || e.key === 'C') {
        e.preventDefault();
        handleSwapHold();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [nudgeColumn, handleRotate, handleEarlyDrop, handleSwapHold]);

  const updateColumnFromPointer = useCallback(
    (clientX: number) => {
      const canvas = canvasRef.current;
      const piece = activePieceRef.current;
      if (!canvas || !piece) return;
      const rect = canvas.getBoundingClientRect();
      const localX = clientX - rect.left;
      const { x, cell } = boardRectRef.current;
      const bounds = getShapeBounds(piece.shapeId, piece.rotation);
      const rawColCenter = (localX - x) / cell;
      const desiredCol = Math.round(rawColCenter - (bounds.minX + bounds.maxX + 1) / 2);
      movePieceToColumn(desiredCol);
    },
    [movePieceToColumn]
  );

  // Main 60fps Blueprint Survival Renderer
  const isCanvasMounted = phase !== 'setup';
  useEffect(() => {
    if (!isCanvasMounted) return;

    let rafId = 0;
    let lastTime = performance.now();

    const drawBeveledBlock = (
      ctx: CanvasRenderingContext2D,
      px: number,
      py: number,
      size: number,
      base: string,
      light: string,
      dark: string,
      studColor?: string
    ) => {
      ctx.save();
      const pad = 1.1;
      const bx = px + pad;
      const by = py + pad;
      const bs = size - pad * 2;
      const r = Math.max(2.5, size * 0.14);

      ctx.beginPath();
      ctx.roundRect(bx, by, bs, bs, r);
      ctx.fillStyle = base;
      ctx.fill();

      ctx.fillStyle = light;
      ctx.globalAlpha = 0.65;
      ctx.beginPath();
      ctx.roundRect(bx + 1.5, by + 1.5, bs - 3, Math.max(2.5, bs * 0.2), 1.5);
      ctx.fill();

      ctx.fillStyle = dark;
      ctx.globalAlpha = 0.72;
      ctx.beginPath();
      ctx.roundRect(
        bx + 1.5,
        by + bs - Math.max(2.5, bs * 0.2) - 1.5,
        bs - 3,
        Math.max(2.5, bs * 0.2),
        1.5
      );
      ctx.fill();

      ctx.globalAlpha = 1;
      ctx.strokeStyle = 'rgba(255,255,255,0.16)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.roundRect(bx + 0.5, by + 0.5, bs - 1, bs - 1, r);
      ctx.stroke();

      if (studColor) {
        ctx.fillStyle = studColor;
        ctx.globalAlpha = 0.9;
        ctx.beginPath();
        ctx.arc(bx + bs - 4.5, by + bs - 4.5, Math.max(1.8, size * 0.085), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    };

    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;

      if (phaseRef.current === 'playing' && activePieceRef.current) {
        const piece = activePieceRef.current;
        const diff = getDifficultyForCount(placedCountRef.current);
        const landingRow = getLandingRow(
          gridRef.current,
          piece.shapeId,
          piece.rotation,
          piece.col,
          piece.y
        );

        const nextY = piece.y - diff.speedRowsPerSec * dt;
        if (nextY <= landingRow) {
          piece.y = landingRow;
          lockTimerRef.current += dt;
          if (lockTimerRef.current >= 0.14) {
            lockActivePieceRef.current();
          }
        } else {
          piece.y = nextY;
          lockTimerRef.current = 0;
        }
      }

      if (shakeRef.current > 0) {
        shakeRef.current = Math.max(0, shakeRef.current - dt * 1.4);
      }

      particlesRef.current = particlesRef.current.filter((p) => {
        p.life += dt;
        p.vy += p.gravity * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.rot += p.vrot * dt;
        p.alpha = Math.max(0, 1 - p.life / p.maxLife);
        return p.life < p.maxLife;
      });

      const canvas = canvasRef.current;
      if (canvas) {
        const dpr = Math.min(2, window.devicePixelRatio || 1);
        const rect = canvas.getBoundingClientRect();
        const cw = Math.max(240, rect.width);
        const ch = Math.max(300, rect.height);
        if (canvas.width !== Math.round(cw * dpr) || canvas.height !== Math.round(ch * dpr)) {
          canvas.width = Math.round(cw * dpr);
          canvas.height = Math.round(ch * dpr);
        }

        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.save();
          ctx.scale(dpr, dpr);

          // Architectural Blueprint Gradient
          const skyGrad = ctx.createLinearGradient(0, 0, 0, ch);
          skyGrad.addColorStop(0, '#071022');
          skyGrad.addColorStop(0.55, '#0F2747');
          skyGrad.addColorStop(1, '#14345B');
          ctx.fillStyle = skyGrad;
          ctx.fillRect(0, 0, cw, ch);

          if (shakeRef.current > 0) {
            const mag = shakeRef.current * 9;
            ctx.translate((Math.random() - 0.5) * mag, (Math.random() - 0.5) * mag);
          }

          const padX = 28;
          const padY = 14;
          const cell = Math.floor(
            Math.min((cw - padX * 2) / BLOK_COLS, (ch - padY * 2) / VISIBLE_ROWS)
          );
          const boardW = cell * BLOK_COLS;
          const boardH = cell * VISIBLE_ROWS;
          const boardX = Math.floor((cw - boardW) / 2) + 8;
          const boardY = Math.floor((ch - boardH) / 2);
          boardRectRef.current = { x: boardX, y: boardY, w: boardW, h: boardH, cell };

          const rowToY = (r: number) => boardY + boardH - (r + 1) * cell;
          const ceilingY = boardY + boardH - BLOK_CEILING_ROWS * cell;
          const towerH = getTowerHeight(gridRef.current);
          const dangerClose = towerH >= BLOK_CEILING_ROWS - 4;

          // Tower Chamber Backdrop
          ctx.fillStyle = 'rgba(7, 16, 31, 0.7)';
          ctx.beginPath();
          ctx.roundRect(boardX - 2, boardY - 2, boardW + 4, boardH + 4, 10);
          ctx.fill();

          // Subtle top danger zone tint when tower gets close to ceiling
          if (dangerClose) {
            const pulse = 0.1 + Math.sin(now / 220) * 0.05;
            const dangerGrad = ctx.createLinearGradient(0, ceilingY, 0, ceilingY + cell * 4);
            dangerGrad.addColorStop(0, `rgba(244, 63, 94, ${pulse + 0.12})`);
            dangerGrad.addColorStop(1, 'rgba(244, 63, 94, 0)');
            ctx.fillStyle = dangerGrad;
            ctx.fillRect(boardX, ceilingY, boardW, cell * 4);
          }

          // Architectural Grid Lines
          ctx.strokeStyle = 'rgba(125, 211, 252, 0.075)';
          ctx.lineWidth = 1;
          for (let c = 0; c <= BLOK_COLS; c++) {
            const gx = boardX + c * cell;
            ctx.beginPath();
            ctx.moveTo(gx, boardY);
            ctx.lineTo(gx, boardY + boardH);
            ctx.stroke();
          }
          for (let r = 0; r <= VISIBLE_ROWS; r++) {
            const gy = boardY + boardH - r * cell;
            ctx.strokeStyle =
              r % 5 === 0 ? 'rgba(125, 211, 252, 0.16)' : 'rgba(125, 211, 252, 0.055)';
            ctx.beginPath();
            ctx.moveTo(boardX, gy);
            ctx.lineTo(boardX + boardW, gy);
            ctx.stroke();

            if (r > 0 && r <= BLOK_CEILING_ROWS && r % 5 === 0) {
              ctx.fillStyle =
                r === BLOK_CEILING_ROWS
                  ? 'rgba(251, 113, 133, 0.9)'
                  : 'rgba(148, 197, 240, 0.65)';
              ctx.font = '600 10px "JetBrains Mono", monospace';
              ctx.textAlign = 'right';
              ctx.fillText(`${r}`, boardX - 8, gy + 3);
            }
          }

          ctx.save();
          ctx.beginPath();
          ctx.roundRect(boardX, boardY, boardW, boardH, 8);
          ctx.clip();

          // Red/Amber Top Ceiling Loss Line (Tavan Sınırı)
          ctx.save();
          ctx.fillStyle = 'rgba(244, 63, 94, 0.14)';
          ctx.fillRect(boardX, boardY, boardW, ceilingY - boardY);

          ctx.strokeStyle = dangerClose ? '#FB7185' : 'rgba(251, 113, 133, 0.78)';
          ctx.lineWidth = 2;
          ctx.setLineDash([6, 4]);
          ctx.beginPath();
          ctx.moveTo(boardX, ceilingY);
          ctx.lineTo(boardX + boardW, ceilingY);
          ctx.stroke();
          ctx.setLineDash([]);

          ctx.fillStyle = '#FDA4AF';
          ctx.font = '700 9.5px "Outfit", sans-serif';
          ctx.textAlign = 'right';
          ctx.fillText('TAVAN SINIRI · DEĞERSE BİTER', boardX + boardW - 6, ceilingY - 5);
          ctx.restore();

          // Placed Blocks
          const grid = gridRef.current;
          for (let r = 0; r < BLOK_TOTAL_ROWS; r++) {
            const py = rowToY(r);
            if (py < boardY - cell || py > boardY + boardH + cell) continue;
            for (let c = 0; c < BLOK_COLS; c++) {
              const cellData = grid[r][c];
              if (!cellData) continue;
              drawBeveledBlock(
                ctx,
                boardX + c * cell,
                py,
                cell,
                cellData.baseColor,
                cellData.lightColor,
                cellData.darkColor,
                cellData.playerColor
              );
            }
          }

          // Active Piece + Column Beam + Landing Shadow
          const piece = activePieceRef.current;
          if (piece) {
            const tpl = PIECE_TEMPLATES[piece.shapeId];
            const cells = getShapeCells(piece.shapeId, piece.rotation);
            const bounds = getShapeBounds(piece.shapeId, piece.rotation);
            const landingRow = getLandingRow(
              grid,
              piece.shapeId,
              piece.rotation,
              piece.col,
              piece.y
            );
            const wouldHitCeiling = landingRow + bounds.maxY >= BLOK_CEILING_ROWS;

            // Column Guide Beam
            const beamLeft = boardX + (piece.col + bounds.minX) * cell;
            const beamWidth = bounds.width * cell;
            const beamTop = rowToY(piece.y + bounds.minY) + cell * 0.5;
            const beamBottom = rowToY(landingRow + bounds.minY) + cell;
            if (beamBottom > beamTop) {
              const beamGrad = ctx.createLinearGradient(0, beamTop, 0, beamBottom);
              beamGrad.addColorStop(
                0,
                wouldHitCeiling ? 'rgba(251, 113, 133, 0.22)' : 'rgba(56, 189, 248, 0.14)'
              );
              beamGrad.addColorStop(1, 'rgba(56, 189, 248, 0.03)');
              ctx.fillStyle = beamGrad;
              ctx.fillRect(beamLeft, beamTop, beamWidth, beamBottom - beamTop);
            }

            // Landing Shadow
            for (const [dx, dy] of cells) {
              const gx = boardX + (piece.col + dx) * cell;
              const gy = rowToY(landingRow + dy);
              ctx.save();
              ctx.fillStyle = wouldHitCeiling
                ? 'rgba(244, 63, 94, 0.26)'
                : 'rgba(56, 189, 248, 0.18)';
              ctx.strokeStyle = wouldHitCeiling
                ? 'rgba(251, 113, 133, 0.92)'
                : 'rgba(125, 211, 252, 0.78)';
              ctx.lineWidth = 1.5;
              ctx.setLineDash([4, 3]);
              ctx.beginPath();
              ctx.roundRect(gx + 1.5, gy + 1.5, cell - 3, cell - 3, Math.max(2.5, cell * 0.12));
              ctx.fill();
              ctx.stroke();
              ctx.restore();
            }

            // Active Descending Piece
            const activePlayer = playersRef.current[turnIndexRef.current];
            for (const [dx, dy] of cells) {
              drawBeveledBlock(
                ctx,
                boardX + (piece.col + dx) * cell,
                rowToY(piece.y + dy),
                cell,
                tpl.baseColor,
                tpl.lightColor,
                tpl.darkColor,
                activePlayer?.color
              );
            }
          }

          ctx.restore();

          // Outer frame border
          ctx.strokeStyle = dangerClose ? 'rgba(251, 113, 133, 0.5)' : 'rgba(125, 211, 252, 0.24)';
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.roundRect(boardX, boardY, boardW, boardH, 8);
          ctx.stroke();

          // Particles
          for (const p of particlesRef.current) {
            ctx.save();
            ctx.globalAlpha = p.alpha;
            ctx.translate(p.x, p.y);
            ctx.rotate(p.rot);
            ctx.fillStyle = p.color;
            ctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size);
            ctx.restore();
          }

          // Floating Banner
          if (bannerRef.current && now < bannerRef.current.until) {
            const b = bannerRef.current;
            const remaining = (b.until - now) / 1000;
            const alpha = Math.min(1, remaining * 3.5);
            ctx.save();
            ctx.globalAlpha = alpha;
            const bw = Math.min(boardW - 14, 244);
            const bh = b.subtext ? 44 : 30;
            const bx = boardX + (boardW - bw) / 2;
            const by = ceilingY + 10;

            ctx.fillStyle = 'rgba(8, 18, 34, 0.92)';
            ctx.strokeStyle = b.color;
            ctx.lineWidth = 1.5;
            ctx.beginPath();
            ctx.roundRect(bx, by, bw, bh, 10);
            ctx.fill();
            ctx.stroke();

            ctx.fillStyle = '#F8FAFC';
            ctx.font = '700 12.5px "Outfit", sans-serif';
            ctx.textAlign = 'center';
            ctx.fillText(b.text, bx + bw / 2, by + (b.subtext ? 18 : 19));
            if (b.subtext) {
              ctx.fillStyle = '#94A3B8';
              ctx.font = '500 10.5px "Plus Jakarta Sans", sans-serif';
              ctx.fillText(b.subtext, bx + bw / 2, by + 34);
            }
            ctx.restore();
          }

          ctx.restore();
        }
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [isCanvasMounted]);

  const activePlayer = players[hudState.turnIndex] ?? players[0];

  // ---------------- SETUP SCREEN ----------------
  if (phase === 'setup') {
    return (
      <div className="min-h-[100dvh] bg-[#091526] text-slate-100 flex flex-col">
        <header className="sticky top-0 z-30 bg-[#091526]/90 backdrop-blur-md border-b border-[#1D3554]">
          <div className="max-w-5xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-4">
            <button
              type="button"
              onClick={onBackToHub}
              className="min-h-[44px] px-2 -ml-2 flex items-center gap-2 text-sm font-medium text-sky-200 hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Party Box</span>
            </button>
            <span className="font-display font-bold text-base tracking-tight text-white whitespace-nowrap shrink-0">
              Blok Ekibi
            </span>
            <button
              type="button"
              onClick={onToggleMute}
              aria-label={muted ? 'Sesi aç' : 'Sesi kapat'}
              className="min-h-[44px] min-w-[44px] flex items-center justify-center text-sky-200 hover:text-white transition-colors cursor-pointer"
            >
              {muted ? <VolumeX className="w-5 h-5" /> : <Volume2 className="w-5 h-5" />}
            </button>
          </div>
        </header>

        <main className="flex-1 max-w-5xl w-full mx-auto px-4 sm:px-6 py-6 sm:py-10">
          <div className="grid lg:grid-cols-12 gap-6 lg:gap-8 items-start">
            <div className="lg:col-span-5 space-y-5">
              <div>
                <p className="text-xs font-medium text-sky-300/90">
                  Sonsuz Takım Modu · 2–8 Arkadaş · Yerel Önizleme
                </p>
                <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-white mt-1.5">
                  Blok Ekibi
                </h1>
                <p className="text-sm sm:text-base text-slate-300 mt-2.5 leading-relaxed">
                  Tur sınırı olmadan ekipçe tek alanda sırayla blok yerleştirerek sonsuza kadar
                  devam edin. Yatay satır dolduğunda klasik blok oyunu gibi temizlenip puan
                  kazandırır; hız artarken tavana değmeden rekor kırın!
                </p>
              </div>

              <div className="rounded-2xl border border-[#1E3B5E] bg-[#0E2038]/80 p-4 space-y-2.5 text-sm text-slate-300">
                <div className="font-semibold text-white">Kurallar ve Zorluk Akışı</div>
                <ul className="space-y-2 text-xs sm:text-sm text-slate-300 leading-relaxed">
                  <li>• Bir satırın tüm 10 karesi dolduğunda satır yok olur, üstteki bloklar aşağı iner ve yüksek kombo puanı gelir.</li>
                  <li>• Parça tepeden sürekli iner; sürükleyerek sütun seçin, döndürün veya erken bırakın.</li>
                  <li>• Her 6 blokta seviye yükselir: iniş hızı artar ve 3. seviyeden itibaren U-Köprü, Artı gibi zorlu şekiller açılır.</li>
                  <li>• Bloklar en üstteki tavan sınırına değdiğinde oyun biter ve takım rekoru kaydedilir.</li>
                </ul>
              </div>

              {bestScore > 0 && (
                <div className="rounded-2xl border border-amber-400/30 bg-amber-400/10 px-4 py-3 flex items-center justify-between text-sm">
                  <span className="text-amber-200 font-medium">Yerel Takım Rekoru</span>
                  <span className="font-mono tabular-nums font-bold text-amber-300 text-base">
                    {bestScore} puan
                  </span>
                </div>
              )}
            </div>

            <div className="lg:col-span-7 space-y-4">
              <PlayerRosterEditor
                players={players}
                onChange={setPlayers}
                variant="blueprint"
                roleLabel="Tek takım · Sırayla kesintisiz blok dizimi"
              />

              <div className="rounded-2xl border border-[#27466D] bg-[#10223A]/80 p-4 sm:p-5">
                <div className="flex items-center justify-between gap-4">
                  <div>
                    <div className="text-sm font-medium text-white">El Değiştirme Molası</div>
                    <p className="text-xs text-slate-400 mt-0.5">
                      Aynı telefonu elden ele veriyorsanız her hamleden sonra kısa onay ekranı açar.
                    </p>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={passPhonePause}
                    onClick={() => setPassPhonePause((v) => !v)}
                    className={`min-h-[44px] px-3.5 rounded-xl border text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      passPhonePause
                        ? 'bg-sky-500 border-sky-400 text-slate-950'
                        : 'bg-[#0A1626] border-[#213B5E] text-slate-300'
                    }`}
                  >
                    {passPhonePause ? 'Açık' : 'Kapalı'}
                  </button>
                </div>
              </div>

              <button
                type="button"
                onClick={startGame}
                className="w-full min-h-[52px] rounded-2xl bg-sky-400 hover:bg-sky-300 active:scale-[0.99] text-slate-950 font-display font-bold text-base tracking-tight transition-all flex items-center justify-center gap-2 shadow-lg shadow-sky-950/50 cursor-pointer"
              >
                <Play className="w-5 h-5 fill-current" />
                <span>Sonsuz Oyunu Başlat</span>
              </button>
            </div>
          </div>
        </main>
      </div>
    );
  }

  // ---------------- ACTIVE PLAY SCREEN ----------------
  return (
    <div className="h-[100dvh] w-full bg-[#081322] text-slate-100 flex flex-col overflow-hidden select-none">
      {/* Compact Top HUD */}
      <header className="shrink-0 bg-[#0B1A2F]/95 border-b border-[#1D3554] px-3 sm:px-5 h-13 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={() => {
              phaseRef.current = 'setup';
              setPhase('setup');
            }}
            aria-label="Kuruluma dön"
            className="min-h-[40px] min-w-[40px] -ml-1.5 flex items-center justify-center text-sky-200 hover:text-white cursor-pointer"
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

        <div className="flex items-center gap-3 sm:gap-5 text-xs sm:text-sm font-mono tabular-nums shrink-0">
          <div className="flex items-center gap-1 text-sky-300 font-semibold whitespace-nowrap">
            <Gauge className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Sv.{hudState.level}</span>
          </div>
          <div className="text-amber-300 font-bold whitespace-nowrap">{hudState.score} p</div>
          <div
            className={`hidden sm:block whitespace-nowrap ${
              hudState.nearCeiling ? 'text-rose-400 font-bold' : 'text-slate-300'
            }`}
          >
            Kat {hudState.towerHeight}/{BLOK_CEILING_ROWS}
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => {
              const next = phase === 'paused' ? 'playing' : 'paused';
              phaseRef.current = next;
              setPhase(next);
            }}
            aria-label={phase === 'paused' ? 'Devam et' : 'Duraklat'}
            className="min-h-[40px] min-w-[40px] flex items-center justify-center text-sky-200 hover:text-white cursor-pointer"
          >
            {phase === 'paused' ? <Play className="w-4 h-4" /> : <Pause className="w-4 h-4" />}
          </button>
          <button
            type="button"
            onClick={onToggleMute}
            aria-label={muted ? 'Sesi aç' : 'Sesi kapat'}
            className="min-h-[40px] min-w-[40px] flex items-center justify-center text-sky-200 hover:text-white cursor-pointer"
          >
            {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
          </button>
        </div>
      </header>

      {/* Main Play Workspace */}
      <div className="flex-1 min-h-0 max-w-6xl w-full mx-auto lg:px-6 lg:py-4 grid grid-cols-1 lg:grid-cols-12 gap-0 lg:gap-6">
        {/* Desktop Left Rail: Endless Progress & Turn Roster */}
        <aside className="hidden lg:flex lg:col-span-3 flex-col gap-4">
          <div className="rounded-2xl border border-[#1E3B5E] bg-[#0D1E35] p-4 space-y-3">
            <div className="flex items-center justify-between text-xs font-semibold text-sky-300">
              <span>Sonsuz Tempo</span>
              <span className="font-mono tabular-nums text-amber-300">Seviye {hudState.level}</span>
            </div>
            <div className="grid grid-cols-2 gap-2 text-xs">
              <div className="rounded-xl bg-[#081526] border border-[#1A3352] p-2.5">
                <div className="text-slate-400">Takım Puanı</div>
                <div className="font-mono tabular-nums font-bold text-base text-white mt-0.5">
                  {hudState.score}
                </div>
              </div>
              <div className="rounded-xl bg-[#081526] border border-[#1A3352] p-2.5">
                <div className="text-slate-400">Yerleşen</div>
                <div className="font-mono tabular-nums font-bold text-base text-sky-300 mt-0.5">
                  {hudState.placedCount} blok
                </div>
              </div>
            </div>
            <div className="flex items-center justify-between text-xs text-slate-400 tabular-nums">
              <span>Doluluk: %{hudState.density}</span>
              <span>Temizlenen: {hudState.fullRows} satır</span>
            </div>
          </div>

          <div className="rounded-2xl border border-[#1E3B5E] bg-[#0D1E35] p-4 flex-1 overflow-y-auto">
            <div className="text-xs font-semibold text-sky-300 mb-3">Takım Sırası</div>
            <div className="space-y-1.5">
              {players.map((p, idx) => {
                const isTurn = idx === hudState.turnIndex;
                return (
                  <div
                    key={p.id}
                    className={`flex items-center justify-between px-3 py-2 rounded-xl border transition-colors ${
                      isTurn
                        ? 'bg-sky-500/15 border-sky-400/70 text-white'
                        : 'bg-[#091526]/70 border-transparent text-slate-300'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className="w-2.5 h-2.5 rounded-sm shrink-0"
                        style={{ backgroundColor: p.color }}
                      />
                      <span className="text-sm font-medium truncate">{p.name}</span>
                    </div>
                    <span className="text-xs font-mono tabular-nums text-slate-400">
                      {hudState.contributions[p.id] ?? 0} blok
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </aside>

        {/* Center Interactive Blueprint Chamber */}
        <section className="lg:col-span-6 flex-1 min-h-0 flex flex-col relative">
          {/* Mobile Mini Status Strip */}
          <div className="lg:hidden shrink-0 px-3 py-1.5 bg-[#0A182B] border-b border-[#18304D] flex items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2 min-w-0">
              {hudState.nearCeiling ? (
                <span className="flex items-center gap-1 text-rose-300 font-semibold whitespace-nowrap">
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                  Tavana Yakın ({hudState.towerHeight}/{BLOK_CEILING_ROWS})
                </span>
              ) : (
                <span className="flex items-center gap-1 text-sky-200 font-medium whitespace-nowrap">
                  <Flame className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                  {hudState.speedLabel} · {hudState.placedCount} blok
                </span>
              )}
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <span className="text-slate-400">Sonraki:</span>
              <MiniPiecePreview shapeId={hudState.nextShape} size={9} />
            </div>
          </div>

          {/* Canvas */}
          <div className="flex-1 min-h-0 relative lg:rounded-2xl lg:border lg:border-[#234368] overflow-hidden">
            <canvas
              ref={canvasRef}
              onPointerDown={(e) => {
                e.currentTarget.setPointerCapture(e.pointerId);
                pointerActiveRef.current = true;
                updateColumnFromPointer(e.clientX);
              }}
              onPointerMove={(e) => {
                if (!pointerActiveRef.current) return;
                updateColumnFromPointer(e.clientX);
              }}
              onPointerUp={() => {
                pointerActiveRef.current = false;
              }}
              onPointerCancel={() => {
                pointerActiveRef.current = false;
              }}
              className="w-full h-full block touch-none cursor-crosshair"
            />

            {phase === 'paused' && (
              <div className="absolute inset-0 bg-[#060E1A]/80 backdrop-blur-sm flex items-center justify-center p-5 z-20">
                <div className="w-full max-w-xs rounded-2xl border border-[#244369] bg-[#0D1E35] p-5 text-center space-y-4 animate-pop-in">
                  <h2 className="text-xl font-bold text-white">Oyun Duraklatıldı</h2>
                  <p className="text-xs text-slate-300">
                    Sıradaki oyuncu: <strong className="text-white">{activePlayer.name}</strong>
                  </p>
                  <div className="space-y-2">
                    <button
                      type="button"
                      onClick={() => {
                        phaseRef.current = 'playing';
                        setPhase('playing');
                      }}
                      className="w-full min-h-[46px] rounded-xl bg-sky-400 hover:bg-sky-300 text-slate-950 font-bold text-sm cursor-pointer"
                    >
                      Devam Et
                    </button>
                    <button
                      type="button"
                      onClick={startGame}
                      className="w-full min-h-[44px] rounded-xl border border-[#294B75] bg-[#122845] text-sky-100 font-semibold text-sm cursor-pointer"
                    >
                      Yeniden Başlat
                    </button>
                  </div>
                </div>
              </div>
            )}

            {phase === 'handoff' && (
              <div className="absolute inset-0 bg-[#060E1A]/85 backdrop-blur-sm flex items-center justify-center p-5 z-20">
                <div className="w-full max-w-xs rounded-2xl border border-[#244369] bg-[#0D1E35] p-6 text-center space-y-4 animate-pop-in">
                  <div
                    className="w-12 h-12 rounded-2xl mx-auto flex items-center justify-center font-display font-extrabold text-xl text-slate-950"
                    style={{ backgroundColor: activePlayer.color }}
                  >
                    {activePlayer.name.slice(0, 1).toUpperCase()}
                  </div>
                  <div>
                    <p className="text-xs text-sky-300 font-medium">Telefonu devret</p>
                    <h2 className="text-2xl font-extrabold text-white mt-0.5">
                      Sıra {activePlayer.name}&apos;de
                    </h2>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      phaseRef.current = 'playing';
                      setPhase('playing');
                    }}
                    className="w-full min-h-[48px] rounded-xl bg-sky-400 hover:bg-sky-300 text-slate-950 font-bold text-sm cursor-pointer"
                  >
                    Hazırım, Parçayı İndir
                  </button>
                </div>
              </div>
            )}

            {/* Game Over when ceiling reached */}
            {phase === 'gameover' && (
              <div className="absolute inset-0 bg-[#060E1A]/88 backdrop-blur-sm flex items-center justify-center p-4 z-30">
                <div className="w-full max-w-sm rounded-2xl border border-[#26476E] bg-[#0D1F37] p-5 space-y-4 animate-pop-in">
                  <div className="text-center space-y-1.5">
                    <div className="w-12 h-12 rounded-2xl mx-auto flex items-center justify-center bg-rose-500/20 text-rose-300">
                      <Trophy className="w-6 h-6" />
                    </div>
                    <h2 className="text-2xl font-extrabold text-white">Tavana Ulaşıldı!</h2>
                    <p className="text-xs sm:text-sm text-slate-300">
                      Ekip Seviye {hudState.level} temposuna kadar dayandı.
                    </p>
                  </div>

                  <div className="grid grid-cols-4 gap-2 text-center bg-[#081526] rounded-xl p-3 border border-[#1B3454]">
                    <div>
                      <div className="text-[11px] text-slate-400">Puan</div>
                      <div className="font-mono tabular-nums font-bold text-sm sm:text-base text-amber-300">
                        {hudState.score}
                      </div>
                    </div>
                    <div>
                      <div className="text-[11px] text-slate-400">Satır</div>
                      <div className="font-mono tabular-nums font-bold text-sm sm:text-base text-emerald-300">
                        {hudState.fullRows}
                      </div>
                    </div>
                    <div>
                      <div className="text-[11px] text-slate-400">Blok</div>
                      <div className="font-mono tabular-nums font-bold text-sm sm:text-base text-white">
                        {hudState.placedCount}
                      </div>
                    </div>
                    <div>
                      <div className="text-[11px] text-slate-400">Rekor</div>
                      <div className="font-mono tabular-nums font-bold text-sm sm:text-base text-sky-300">
                        {bestScore}
                      </div>
                    </div>
                  </div>

                  <div className="max-h-32 overflow-y-auto space-y-1">
                    {players.map((p) => (
                      <div
                        key={p.id}
                        className="flex items-center justify-between text-xs px-2.5 py-1.5 rounded-lg bg-[#0A182B]"
                      >
                        <div className="flex items-center gap-2">
                          <span
                            className="w-2.5 h-2.5 rounded-sm"
                            style={{ backgroundColor: p.color }}
                          />
                          <span className="text-slate-200 font-medium">{p.name}</span>
                        </div>
                        <span className="font-mono tabular-nums text-sky-300">
                          {hudState.contributions[p.id] ?? 0} blok
                        </span>
                      </div>
                    ))}
                  </div>

                  <div className="grid grid-cols-2 gap-2.5 pt-1">
                    <button
                      type="button"
                      onClick={startGame}
                      className="min-h-[46px] rounded-xl bg-sky-400 hover:bg-sky-300 text-slate-950 font-bold text-sm flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <RotateCcw className="w-4 h-4" />
                      <span>Tekrar Oyna</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        phaseRef.current = 'setup';
                        setPhase('setup');
                      }}
                      className="min-h-[46px] rounded-xl border border-[#2A4C75] bg-[#122947] hover:bg-[#18355A] text-white font-semibold text-sm cursor-pointer"
                    >
                      Ayarlar
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        </section>

        {/* Desktop Right Rail */}
        <aside className="hidden lg:flex lg:col-span-3 flex-col gap-4">
          <div className="rounded-2xl border border-[#1E3B5E] bg-[#0D1E35] p-4 space-y-4">
            <div>
              <div className="text-xs font-semibold text-sky-300 mb-2">Sonraki Parça</div>
              <div className="h-20 rounded-xl bg-[#081526] border border-[#1A3352] flex flex-col items-center justify-center gap-1">
                <MiniPiecePreview shapeId={hudState.nextShape} size={13} />
                {hudState.nextShape && (
                  <span className="text-[11px] text-slate-400">
                    {PIECE_TEMPLATES[hudState.nextShape].name}
                  </span>
                )}
              </div>
            </div>

            <div>
              <div className="text-xs font-semibold text-sky-300 mb-2">Ortak Yedek</div>
              <div className="h-16 rounded-xl bg-[#081526] border border-[#1A3352] flex items-center justify-center">
                <MiniPiecePreview shapeId={hudState.holdShape} size={11} emptyLabel="Yedek yok" />
              </div>
            </div>

            {hudState.nearCeiling && (
              <div className="rounded-xl border bg-rose-500/15 border-rose-500/45 text-rose-300 px-3 py-2.5 flex items-center gap-2 text-xs font-semibold">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>Tavan sınırına çok yakınsınız!</span>
              </div>
            )}
          </div>

          <div className="rounded-2xl border border-[#1E3B5E] bg-[#0D1E35] p-4 space-y-2.5">
            <div className="text-xs font-semibold text-sky-300">Kontroller</div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={handleRotate}
                className="min-h-[46px] rounded-xl bg-[#163154] hover:bg-[#1E406D] border border-[#2B5080] text-white font-semibold text-xs flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <RotateCw className="w-4 h-4" />
                <span>Döndür</span>
              </button>
              <button
                type="button"
                onClick={handleSwapHold}
                disabled={hudState.usedSwapThisTurn}
                className="min-h-[46px] rounded-xl bg-[#163154] hover:bg-[#1E406D] disabled:opacity-40 border border-[#2B5080] text-amber-200 font-semibold text-xs flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Repeat2 className="w-4 h-4" />
                <span>Yedekle</span>
              </button>
            </div>
            <button
              type="button"
              onClick={handleEarlyDrop}
              className="w-full min-h-[48px] rounded-xl bg-sky-400 hover:bg-sky-300 text-slate-950 font-bold text-sm flex items-center justify-center gap-2 cursor-pointer"
            >
              <ArrowDownToLine className="w-4 h-4" />
              <span>Erken Bırak</span>
            </button>
            <p className="text-[11px] text-slate-400 leading-relaxed pt-1">
              Yatay satırları eksiksiz doldurarak temizleyin ve hız arttıkça tavana değmeden rekor
              kırın.
            </p>
          </div>
        </aside>
      </div>

      {/* Mobile Ergonomic Thumb-Zone Control Deck */}
      <div className="lg:hidden shrink-0 bg-[#0B1A2F] border-t border-[#1D3554] px-3 pt-2.5 pb-safe">
        <div className="max-w-md mx-auto grid grid-cols-5 gap-2">
          <button
            type="button"
            onClick={() => nudgeColumn(-1)}
            aria-label="Sola kaydır"
            className="min-h-[50px] rounded-xl bg-[#132947] active:bg-[#1D3C66] border border-[#254772] text-sky-100 flex items-center justify-center cursor-pointer"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>
          <button
            type="button"
            onClick={() => nudgeColumn(1)}
            aria-label="Sağa kaydır"
            className="min-h-[50px] rounded-xl bg-[#132947] active:bg-[#1D3C66] border border-[#254772] text-sky-100 flex items-center justify-center cursor-pointer"
          >
            <ChevronRight className="w-5 h-5" />
          </button>
          <button
            type="button"
            onClick={handleRotate}
            className="min-h-[50px] rounded-xl bg-[#17355B] active:bg-[#224A7D] border border-[#2E588B] text-white flex flex-col items-center justify-center gap-0.5 cursor-pointer"
          >
            <RotateCw className="w-4 h-4" />
            <span className="text-[10px] font-semibold">Döndür</span>
          </button>
          <button
            type="button"
            onClick={handleSwapHold}
            disabled={hudState.usedSwapThisTurn}
            className="min-h-[50px] rounded-xl bg-[#132947] active:bg-[#1D3C66] disabled:opacity-35 border border-[#254772] text-amber-200 flex flex-col items-center justify-center gap-0.5 cursor-pointer"
          >
            <Repeat2 className="w-4 h-4" />
            <span className="text-[10px] font-semibold">Yedekle</span>
          </button>
          <button
            type="button"
            onClick={handleEarlyDrop}
            className="min-h-[50px] rounded-xl bg-sky-400 active:bg-sky-300 text-slate-950 font-bold flex flex-col items-center justify-center gap-0.5 cursor-pointer"
          >
            <ArrowDownToLine className="w-4 h-4" />
            <span className="text-[10px] font-extrabold">Bırak</span>
          </button>
        </div>
      </div>
    </div>
  );
};
