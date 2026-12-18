import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Check,
  Crown,
  Hand,
  Layers,
  Play,
  RotateCcw,
  Shield,
  Sparkles,
  Users,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { soundFX } from '../../utils/sound';
import {
  DOMINO_MODES,
  DominoMode,
  DominoSeat,
  DominoTile,
  PlacedDomino,
  chooseBotDominoMove,
  computeSerpentineLayout,
  createDominoSet,
  getChainEnds,
  hasAnyPlayableTile,
  placeTileOnChain,
  sumHandPips,
} from './engine';

interface DominoGameProps {
  onBackToHub: () => void;
  muted: boolean;
  onToggleMute: () => void;
}

type DominoPhase = 'setup' | 'playing' | 'finished';

interface DominoOutcome {
  reason: 'empty_hand' | 'blocked';
  isTie: boolean;
  winnerLabel: string;
  subtitle: string;
  isTeamMode: boolean;
  teamAScore?: number;
  teamBScore?: number;
}

/** Parlor tournament pip ink colors — high contrast against warm ivory bone */
const PIP_COLORS: Record<number, string> = {
  0: 'transparent',
  1: '#B91C1C', // Deep Crimson
  2: '#1D4ED8', // Royal Cobalt
  3: '#15803D', // Forest Green
  4: '#B45309', // Warm Ochre
  5: '#6D28D9', // Royal Plum
  6: '#1C1917', // Obsidian Ink
};

/** Exact classic domino pip positions in a normalized [-1..1] square */
const PIP_COORDS: Record<number, Array<[number, number]>> = {
  0: [],
  1: [[0, 0]],
  2: [
    [-0.56, -0.56],
    [0.56, 0.56],
  ],
  3: [
    [-0.56, -0.56],
    [0, 0],
    [0.56, 0.56],
  ],
  4: [
    [-0.56, -0.56],
    [0.56, -0.56],
    [-0.56, 0.56],
    [0.56, 0.56],
  ],
  5: [
    [-0.56, -0.56],
    [0.56, -0.56],
    [0, 0],
    [-0.56, 0.56],
    [0.56, 0.56],
  ],
  6: [
    [-0.56, -0.58],
    [0.56, -0.58],
    [-0.56, 0],
    [0.56, 0],
    [-0.56, 0.58],
    [0.56, 0.58],
  ],
};

/** Renders an ivory-bone tabletop domino half's recessed pips */
const PipGroup: React.FC<{ value: number; cx: number; cy: number; halfSize: number }> = ({
  value,
  cx,
  cy,
  halfSize,
}) => {
  const coords = PIP_COORDS[value] ?? [];
  const r = Math.max(2.1, halfSize * 0.19);
  const fill = PIP_COLORS[value] ?? '#1C1917';
  const span = halfSize * 0.72;

  return (
    <g>
      {coords.map(([nx, ny], idx) => (
        <g key={idx}>
          <circle cx={cx + nx * span} cy={cy + ny * span + 0.5} r={r} fill="rgba(255,255,255,0.65)" />
          <circle cx={cx + nx * span} cy={cy + ny * span} r={r} fill={fill} />
        </g>
      ))}
    </g>
  );
};

/** Handcrafted SVG Ivory-Bone Domino Tile rendered on the Parlor Table */
const BoardDominoSvg: React.FC<{
  leftVal: number;
  rightVal: number;
  cx: number;
  cy: number;
  angle: number;
  highlightNewest?: boolean;
}> = ({ leftVal, rightVal, cx, cy, angle, highlightNewest }) => {
  const w = 74;
  const h = 38;
  return (
    <g transform={`translate(${cx}, ${cy}) rotate(${angle})`}>
      <g className={highlightNewest ? 'animate-tile-snap' : undefined}>
        {/* Soft shadow cast onto parlor baize felt */}
        <rect
          x={-w / 2 + 2}
          y={-h / 2 + 4}
          width={w}
          height={h}
          rx={6}
          fill="rgba(0,0,0,0.42)"
        />
        {/* 3D Ivory bone lower edge thickness */}
        <rect
          x={-w / 2}
          y={-h / 2 + 2.2}
          width={w}
          height={h}
          rx={6}
          fill="#C9B799"
          stroke="#8C7759"
          strokeWidth={0.9}
        />
        {/* Warm ivory-bone top face */}
        <rect
          x={-w / 2}
          y={-h / 2}
          width={w}
          height={h}
          rx={6}
          fill="url(#ivoryTileGrad)"
          stroke={highlightNewest ? '#F5C451' : '#DFD2BA'}
          strokeWidth={highlightNewest ? 1.8 : 1}
        />
        {/* Engraved center divider line */}
        <line
          x1={0}
          y1={-h / 2 + 5}
          x2={0}
          y2={h / 2 - 5}
          stroke="#A49073"
          strokeWidth={1.3}
          strokeLinecap="round"
        />
        {/* Brass center spinner pin */}
        <circle cx={0} cy={0} r={2.3} fill="#D4A647" stroke="#7A5A17" strokeWidth={0.7} />

        {/* Left half pips (facing -X in local tile coords) */}
        <PipGroup value={leftVal} cx={-w / 4} cy={0} halfSize={16} />
        {/* Right half pips (facing +X in local tile coords) */}
        <PipGroup value={rightVal} cx={w / 4} cy={0} halfSize={16} />
      </g>
    </g>
  );
};

/** Floating / Rack Ivory Domino SVG Graphic */
const VerticalDominoGraphic: React.FC<{
  tile: DominoTile;
  gradId: string;
  selected?: boolean;
  className?: string;
}> = ({ tile, gradId, selected = false, className = 'block w-[42px] h-[74px] sm:w-[50px] sm:h-[88px]' }) => (
  <svg width={48} height={88} viewBox="0 0 48 88" className={className}>
    <defs>
      <linearGradient id={gradId} x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stopColor="#FDF9F0" />
        <stop offset="100%" stopColor="#EAE0CC" />
      </linearGradient>
    </defs>
    <rect x={2} y={4} width={44} height={82} rx={8} fill="#BDAA8B" />
    <rect
      x={2}
      y={2}
      width={44}
      height={80}
      rx={8}
      fill={`url(#${gradId})`}
      stroke={selected ? '#F59E0B' : '#D5C5A9'}
      strokeWidth={selected ? 2.2 : 1.2}
    />
    <line
      x1={8}
      y1={42}
      x2={40}
      y2={42}
      stroke="#A49073"
      strokeWidth={1.4}
      strokeLinecap="round"
    />
    <circle cx={24} cy={42} r={2.4} fill="#D4A647" stroke="#7A5A17" strokeWidth={0.7} />
    <PipGroup value={tile.a} cx={24} cy={22} halfSize={18} />
    <PipGroup value={tile.b} cx={24} cy={62} halfSize={18} />
  </svg>
);

/** Interactive Vertical Ivory Domino Tile for the Human Player's Rack (zero playability hints!) */
const HandDominoButton: React.FC<{
  tile: DominoTile;
  interactive: boolean;
  selected: boolean;
  dragging: boolean;
  rejected: boolean;
  onPointerDown: (e: React.PointerEvent<HTMLButtonElement>) => void;
  onKeyDown: (e: React.KeyboardEvent<HTMLButtonElement>) => void;
}> = ({ tile, interactive, selected, dragging, rejected, onPointerDown, onKeyDown }) => {
  return (
    <button
      type="button"
      onPointerDown={interactive ? onPointerDown : undefined}
      onKeyDown={interactive ? onKeyDown : undefined}
      aria-label={`Domino taşı ${tile.a} - ${tile.b}`}
      className={`relative shrink-0 rounded-xl p-0.5 transition-transform duration-150 select-none ${
        rejected ? 'animate-shake-reject' : ''
      } ${
        interactive ? 'touch-none cursor-grab active:cursor-grabbing' : 'cursor-default'
      } ${
        selected
          ? '-translate-y-2.5 ring-2 ring-amber-300 shadow-xl shadow-black/60'
          : interactive
            ? 'hover:-translate-y-1.5 shadow-md shadow-black/45'
            : 'shadow-md shadow-black/45'
      } ${dragging ? 'opacity-25 scale-95' : ''}`}
    >
      <VerticalDominoGraphic tile={tile} gradId={`rackGrad-${tile.id}`} selected={selected} />
    </button>
  );
};

export const DominoGame: React.FC<DominoGameProps> = ({
  onBackToHub,
  muted,
  onToggleMute,
}) => {
  const [phase, setPhase] = useState<DominoPhase>('setup');
  const [mode, setMode] = useState<DominoMode>('duel-2');
  const [humanName, setHumanName] = useState<string>('Sen');

  // Match state
  const [seats, setSeats] = useState<DominoSeat[]>([]);
  const [stock, setStock] = useState<DominoTile[]>([]);
  const [chain, setChain] = useState<PlacedDomino[]>([]);
  const [turnIndex, setTurnIndex] = useState<number>(0);
  const [consecutivePasses, setConsecutivePasses] = useState<number>(0);
  const [selectedTileId, setSelectedTileId] = useState<string | null>(null);
  const [newestTileId, setNewestTileId] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string>('');
  const [outcome, setOutcome] = useState<DominoOutcome | null>(null);
  const [rejectedTileId, setRejectedTileId] = useState<string | null>(null);
  const [dragTile, setDragTile] = useState<{
    tile: DominoTile;
    startX: number;
    startY: number;
    x: number;
    y: number;
    isTouch: boolean;
    moved: boolean;
    overBoard: boolean;
    hoveredEnd: 'left' | 'right' | null;
  } | null>(null);

  const botTimerRef = useRef<number | null>(null);
  const rejectTimerRef = useRef<number | null>(null);
  const boardBoxRef = useRef<HTMLDivElement | null>(null);
  const boardSvgRef = useRef<SVGSVGElement | null>(null);

  const clearTimers = useCallback(() => {
    if (botTimerRef.current !== null) {
      window.clearTimeout(botTimerRef.current);
      botTimerRef.current = null;
    }
    if (rejectTimerRef.current !== null) {
      window.clearTimeout(rejectTimerRef.current);
      rejectTimerRef.current = null;
    }
  }, []);

  useEffect(() => clearTimers, [clearTimers]);

  const modeCfg = useMemo(
    () => DOMINO_MODES.find((m) => m.id === mode) ?? DOMINO_MODES[0],
    [mode]
  );

  const startNewGame = useCallback(() => {
    clearTimers();
    const deck = createDominoSet();
    const cleanHuman = humanName.trim() || 'Sen';

    const seatList: DominoSeat[] = [];
    if (modeCfg.id === 'duel-2') {
      seatList.push(
        { id: 'human', name: cleanHuman, isBot: false, team: null, hand: deck.splice(0, 7) },
        { id: 'bot-1', name: 'Bot Kaan', isBot: true, team: null, hand: deck.splice(0, 7) }
      );
    } else if (modeCfg.id === 'free-3') {
      seatList.push(
        { id: 'human', name: cleanHuman, isBot: false, team: null, hand: deck.splice(0, 7) },
        { id: 'bot-1', name: 'Bot Ela', isBot: true, team: null, hand: deck.splice(0, 7) },
        { id: 'bot-2', name: 'Bot Kaan', isBot: true, team: null, hand: deck.splice(0, 7) }
      );
    } else if (modeCfg.id === 'free-4') {
      seatList.push(
        { id: 'human', name: cleanHuman, isBot: false, team: null, hand: deck.splice(0, 6) },
        { id: 'bot-1', name: 'Bot Ela', isBot: true, team: null, hand: deck.splice(0, 6) },
        { id: 'bot-2', name: 'Bot Ege', isBot: true, team: null, hand: deck.splice(0, 6) },
        { id: 'bot-3', name: 'Bot Kaan', isBot: true, team: null, hand: deck.splice(0, 6) }
      );
    } else {
      // 4-player 2v2 Teams: alternating seats so partners sit across from each other (0 & 2 = Team A, 1 & 3 = Team B)
      seatList.push(
        { id: 'human', name: cleanHuman, isBot: false, team: 'A', hand: deck.splice(0, 7) },
        { id: 'bot-1', name: 'Bot Ela', isBot: true, team: 'B', hand: deck.splice(0, 7) },
        { id: 'bot-2', name: 'Bot Ege (Ortak)', isBot: true, team: 'A', hand: deck.splice(0, 7) },
        { id: 'bot-3', name: 'Bot Kaan', isBot: true, team: 'B', hand: deck.splice(0, 7) }
      );
    }

    setSeats(seatList);
    setStock(deck);
    setChain([]);
    setTurnIndex(0);
    setConsecutivePasses(0);
    setSelectedTileId(null);
    setNewestTileId(null);
    setOutcome(null);
    setRejectedTileId(null);
    setDragTile(null);
    setStatusMessage('Taşlar dağıtıldı! İlk taşı sürükleyip masaya bırak.');
    setPhase('playing');
    soundFX.dominoDraw();
  }, [clearTimers, humanName, modeCfg]);

  const returnToSetup = useCallback(() => {
    clearTimers();
    setDragTile(null);
    setSelectedTileId(null);
    setRejectedTileId(null);
    setPhase('setup');
  }, [clearTimers]);

  const humanSeat = seats[0] ?? null;
  const isHumanTurn = phase === 'playing' && turnIndex === 0;

  useEffect(() => {
    if (!isHumanTurn) {
      setDragTile(null);
      setSelectedTileId(null);
    }
  }, [isHumanTurn]);
  const ends = useMemo(() => getChainEnds(chain), [chain]);

  const humanHasMove = useMemo(() => {
    if (!humanSeat) return false;
    return hasAnyPlayableTile(humanSeat.hand, chain);
  }, [humanSeat, chain]);

  const selectedTile = useMemo(
    () => humanSeat?.hand.find((t) => t.id === selectedTileId) ?? null,
    [humanSeat, selectedTileId]
  );

  // Resolve blocked table -> lowest pip total wins (with explicit Tie handling!)
  const resolveBlockedTable = useCallback(
    (finalSeats: DominoSeat[]) => {
      soundFX.dominoWin();
      if (modeCfg.isTeam) {
        const teamAPips = finalSeats
          .filter((s) => s.team === 'A')
          .reduce((acc, s) => acc + sumHandPips(s.hand), 0);
        const teamBPips = finalSeats
          .filter((s) => s.team === 'B')
          .reduce((acc, s) => acc + sumHandPips(s.hand), 0);

        if (teamAPips === teamBPips) {
          setOutcome({
            reason: 'blocked',
            isTie: true,
            winnerLabel: 'Berabere · Eşitlik!',
            subtitle: `Masa kilitlendi ve iki takım da ${teamAPips} noktada eşit kaldı.`,
            isTeamMode: true,
            teamAScore: teamAPips,
            teamBScore: teamBPips,
          });
        } else {
          const teamAWon = teamAPips < teamBPips;
          setOutcome({
            reason: 'blocked',
            isTie: false,
            winnerLabel: teamAWon ? 'Takım A Kazandı!' : 'Takım B Kazandı!',
            subtitle: `Masa kilitlendi · Daha az nokta (${Math.min(teamAPips, teamBPips)} vs ${Math.max(teamAPips, teamBPips)}).`,
            isTeamMode: true,
            teamAScore: teamAPips,
            teamBScore: teamBPips,
          });
        }
      } else {
        const ranked = finalSeats.map((s) => ({ seat: s, pips: sumHandPips(s.hand) }));
        const minPips = Math.min(...ranked.map((r) => r.pips));
        const winners = ranked.filter((r) => r.pips === minPips);
        if (winners.length > 1) {
          setOutcome({
            reason: 'blocked',
            isTie: true,
            winnerLabel: 'Berabere · Eşitlik!',
            subtitle: `Masa kilitlendi · ${winners.map((w) => w.seat.name).join(' ve ')} ${minPips} noktada eşit!`,
            isTeamMode: false,
          });
        } else {
          setOutcome({
            reason: 'blocked',
            isTie: false,
            winnerLabel: `${winners[0].seat.name} Kazandı!`,
            subtitle: `Masa kilitlendi · En düşük nokta toplamı (${minPips} nokta).`,
            isTeamMode: false,
          });
        }
      }
      setSelectedTileId(null);
      setPhase('finished');
    },
    [modeCfg.isTeam]
  );

  // Execute a tile placement for human or bot
  const commitDominoMove = useCallback(
    (seatIdx: number, tile: DominoTile, side: 'left' | 'right') => {
      const actor = seats[seatIdx];
      if (!actor) return;

      const nextChain = placeTileOnChain(chain, tile, side, actor.id);
      const nextHand = actor.hand.filter((t) => t.id !== tile.id);
      const nextSeats = seats.map((s, idx) =>
        idx === seatIdx ? { ...s, hand: nextHand } : s
      );

      soundFX.dominoPlace(tile.a === tile.b);
      setChain(nextChain);
      setSeats(nextSeats);
      setConsecutivePasses(0);
      setSelectedTileId(null);
      setNewestTileId(tile.id);

      // Check empty-hand victory!
      if (nextHand.length === 0) {
        soundFX.dominoWin();
        const isTeam = modeCfg.isTeam;
        const winLabel = isTeam
          ? actor.team === 'A'
            ? 'Takım A Eli Kazandı!'
            : 'Takım B Eli Kazandı!'
          : `${actor.name} Eli Kazandı!`;

        const teamAScore = isTeam
          ? nextSeats.filter((s) => s.team === 'A').reduce((a, s) => a + sumHandPips(s.hand), 0)
          : undefined;
        const teamBScore = isTeam
          ? nextSeats.filter((s) => s.team === 'B').reduce((a, s) => a + sumHandPips(s.hand), 0)
          : undefined;

        setOutcome({
          reason: 'empty_hand',
          isTie: false,
          winnerLabel: winLabel,
          subtitle: `${actor.name} elindeki son taşı (${tile.a}-${tile.b}) oynayarak oyunu bitirdi.`,
          isTeamMode: isTeam,
          teamAScore,
          teamBScore,
        });
        setStatusMessage(winLabel);
        setPhase('finished');
        return;
      }

      const nextTurn = (seatIdx + 1) % nextSeats.length;
      setTurnIndex(nextTurn);
      setStatusMessage(
        `${actor.name} [${tile.a}|${tile.b}] taşını ${chain.length === 0 ? 'masaya açtı' : side === 'left' ? 'sol uca koydu' : 'sağ uca koydu'}.`
      );
    },
    [seats, chain, modeCfg.isTeam]
  );

  const layout = useMemo(() => computeSerpentineLayout(chain, 185), [chain]);

  const triggerRejectFeedback = useCallback((tileId: string, msg: string) => {
    soundFX.dominoPass();
    setRejectedTileId(tileId);
    setSelectedTileId(null);
    if (rejectTimerRef.current !== null) window.clearTimeout(rejectTimerRef.current);
    rejectTimerRef.current = window.setTimeout(() => {
      setRejectedTileId(null);
      rejectTimerRef.current = null;
    }, 380);
    setStatusMessage(msg);
  }, []);

  // Validate and place a domino tile dropped onto a chosen end (no hints beforehand!)
  const attemptDropDomino = useCallback(
    (tile: DominoTile, side: 'left' | 'right') => {
      if (!isHumanTurn) return;
      if (chain.length === 0) {
        commitDominoMove(0, tile, 'left');
        return;
      }

      const targetVal = side === 'left' ? ends.left : ends.right;
      const matchesEnd = tile.a === targetVal || tile.b === targetVal;
      if (!matchesEnd) {
        triggerRejectFeedback(
          tile.id,
          `[${tile.a}|${tile.b}] taşı ${side === 'left' ? 'sol' : 'sağ'} uca (${targetVal}) uymuyor.`
        );
        return;
      }

      commitDominoMove(0, tile, side);
    },
    [isHumanTurn, chain.length, ends.left, ends.right, commitDominoMove, triggerRejectFeedback]
  );

  // Human quick-taps a tile without dragging: selects neutrally (or opens empty board)
  const handleHumanTileTap = useCallback(
    (tile: DominoTile) => {
      if (!isHumanTurn) return;
      if (chain.length === 0) {
        commitDominoMove(0, tile, 'left');
        return;
      }
      setSelectedTileId((prev) => (prev === tile.id ? null : tile.id));
      setStatusMessage(
        `[${tile.a}|${tile.b}] seçildi — sürükleyip masaya bırak veya Sol / Sağ ucu seç.`
      );
    },
    [isHumanTurn, chain.length, commitDominoMove]
  );

  // Pointer drag lifecycle for human rack dominoes
  const handleTilePointerDown = useCallback(
    (tile: DominoTile, e: React.PointerEvent<HTMLButtonElement>) => {
      if (!isHumanTurn) return;
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      e.preventDefault();
      const isTouch = e.pointerType === 'touch';
      setDragTile({
        tile,
        startX: e.clientX,
        startY: e.clientY,
        x: e.clientX,
        y: isTouch ? e.clientY - 38 : e.clientY,
        isTouch,
        moved: false,
        overBoard: false,
        hoveredEnd: null,
      });
    },
    [isHumanTurn]
  );

  const dragTileRef = useRef(dragTile);
  dragTileRef.current = dragTile;
  const isDraggingTile = dragTile !== null;

  useEffect(() => {
    if (!isDraggingTile) return;

    const inspectBoardDrop = (
      visualX: number,
      visualY: number
    ): { overBoard: boolean; hoveredEnd: 'left' | 'right' | null } => {
      const box = boardBoxRef.current?.getBoundingClientRect();
      if (!box) return { overBoard: false, hoveredEnd: null };
      const overBoard =
        visualX >= box.left - 20 &&
        visualX <= box.right + 20 &&
        visualY >= box.top - 20 &&
        visualY <= box.bottom + 24;
      if (!overBoard) return { overBoard: false, hoveredEnd: null };
      if (chain.length === 0) return { overBoard: true, hoveredEnd: 'left' };

      // Convert floating tile's exact visual center to SVG viewBox coordinates
      let svgX = 0;
      let svgY = 0;
      const svgEl = boardSvgRef.current;
      const ctm = svgEl?.getScreenCTM();
      if (svgEl && ctm) {
        const pt = svgEl.createSVGPoint();
        pt.x = visualX;
        pt.y = visualY;
        const local = pt.matrixTransform(ctm.inverse());
        svgX = local.x;
        svgY = local.y;
      } else {
        const rx = (visualX - box.left) / Math.max(1, box.width);
        const ry = (visualY - box.top) / Math.max(1, box.height);
        svgX = layout.viewBox.minX + rx * layout.viewBox.width;
        svgY = layout.viewBox.minY + ry * layout.viewBox.height;
      }

      const dLeft = Math.hypot(svgX - layout.leftDropPos.x, svgY - layout.leftDropPos.y);
      const dRight = Math.hypot(svgX - layout.rightDropPos.x, svgY - layout.rightDropPos.y);
      return { overBoard: true, hoveredEnd: dLeft <= dRight ? 'left' : 'right' };
    };

    const onMove = (e: PointerEvent) => {
      const curr = dragTileRef.current;
      if (!curr) return;
      const dx = e.clientX - curr.startX;
      const dy = e.clientY - curr.startY;
      const moved = curr.moved || Math.hypot(dx, dy) > 8;
      const visualY = curr.isTouch ? e.clientY - 38 : e.clientY;
      const drop = inspectBoardDrop(e.clientX, visualY);
      setDragTile({
        ...curr,
        x: e.clientX,
        y: visualY,
        moved,
        overBoard: drop.overBoard,
        hoveredEnd: drop.hoveredEnd,
      });
    };

    const onUp = (e: PointerEvent) => {
      const curr = dragTileRef.current;
      if (!curr) return;
      const dx = e.clientX - curr.startX;
      const dy = e.clientY - curr.startY;
      const moved = curr.moved || Math.hypot(dx, dy) > 8;
      const visualY = curr.isTouch ? e.clientY - 38 : e.clientY;
      const drop = inspectBoardDrop(e.clientX, visualY);
      const tile = curr.tile;
      setDragTile(null);

      if (moved) {
        if (drop.overBoard) {
          attemptDropDomino(tile, drop.hoveredEnd ?? 'left');
        }
      } else {
        handleHumanTileTap(tile);
      }
    };

    const onCancel = () => setDragTile(null);

    window.addEventListener('pointermove', onMove, { passive: true });
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onCancel);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onCancel);
    };
  }, [isDraggingTile, chain.length, layout, attemptDropDomino, handleHumanTileTap]);

  // Human picks an end via tap when a tile is selected
  const handleChooseEnd = useCallback(
    (side: 'left' | 'right') => {
      if (!isHumanTurn || !selectedTile) return;
      attemptDropDomino(selectedTile, side);
    },
    [isHumanTurn, selectedTile, attemptDropDomino]
  );

  // Human draws from stock (Serbest modes — button always neutral; validates on click!)
  const handleHumanDrawStock = useCallback(() => {
    if (!isHumanTurn || modeCfg.isTeam || stock.length === 0) return;
    if (humanHasMove) {
      soundFX.dominoPass();
      setStatusMessage('Elinde masaya uyan bir taş var — önce taşlarını kontrol et!');
      return;
    }
    const nextStock = [...stock];
    const drawn = nextStock.pop()!;
    soundFX.dominoDraw();

    const nextHand = [...seats[0].hand, drawn];
    const nextSeats = seats.map((s, idx) => (idx === 0 ? { ...s, hand: nextHand } : s));
    setStock(nextStock);
    setSeats(nextSeats);
    setStatusMessage(`Stoktan [${drawn.a}|${drawn.b}] taşını çektin.`);
  }, [isHumanTurn, humanHasMove, modeCfg.isTeam, stock, seats]);

  // Human passes (when stock is empty or team mode — button always neutral; validates on click!)
  const handleHumanPass = useCallback(() => {
    if (!isHumanTurn) return;
    if (!modeCfg.isTeam && stock.length > 0) return;
    if (humanHasMove) {
      soundFX.dominoPass();
      setStatusMessage('Elinde masaya uyan bir taş var — pas geçemezsin!');
      return;
    }

    soundFX.dominoPass();
    const nextPasses = consecutivePasses + 1;
    if (nextPasses >= seats.length) {
      resolveBlockedTable(seats);
      return;
    }

    setConsecutivePasses(nextPasses);
    setSelectedTileId(null);
    setTurnIndex((0 + 1) % seats.length);
    setStatusMessage(`${seats[0].name} pas geçti.`);
  }, [isHumanTurn, humanHasMove, modeCfg.isTeam, stock.length, consecutivePasses, seats, resolveBlockedTable]);

  // Automated Bot Turn Loop
  useEffect(() => {
    if (phase !== 'playing' || seats.length === 0) return;
    const activeSeat = seats[turnIndex];
    if (!activeSeat || !activeSeat.isBot) return;

    botTimerRef.current = window.setTimeout(() => {
      const move = chooseBotDominoMove(activeSeat.hand, chain);
      if (move) {
        commitDominoMove(turnIndex, move.tile, move.side);
        return;
      }

      // No move: if Serbest mode and stock has tiles, bot draws 1 tile
      if (!modeCfg.isTeam && stock.length > 0) {
        const nextStock = [...stock];
        const drawn = nextStock.pop()!;
        soundFX.dominoDraw();
        const nextSeats = seats.map((s, idx) =>
          idx === turnIndex ? { ...s, hand: [...s.hand, drawn] } : s
        );
        setStock(nextStock);
        setSeats(nextSeats);
        setStatusMessage(`${activeSeat.name} stoktan 1 taş çekti...`);
        return;
      }

      // Otherwise bot passes
      soundFX.dominoPass();
      const nextPasses = consecutivePasses + 1;
      if (nextPasses >= seats.length) {
        resolveBlockedTable(seats);
        return;
      }
      setConsecutivePasses(nextPasses);
      setTurnIndex((turnIndex + 1) % seats.length);
      setStatusMessage(`${activeSeat.name} hamle bulamadı, pas geçti.`);
    }, 760);

    return () => {
      if (botTimerRef.current !== null) {
        window.clearTimeout(botTimerRef.current);
        botTimerRef.current = null;
      }
    };
  }, [phase, seats, turnIndex, chain, stock, modeCfg.isTeam, consecutivePasses, commitDominoMove, resolveBlockedTable]);

  const activeSeatObj = seats[turnIndex];
  const opponents = seats.slice(1);

  // ---------------- SETUP SCREEN ----------------
  if (phase === 'setup') {
    return (
      <div className="min-h-[100dvh] bg-[#16100C] text-stone-100 flex flex-col overflow-x-hidden">
        <header className="sticky top-0 z-30 bg-[#16100C]/90 backdrop-blur-md border-b border-[#3D2C1F]">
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
              Domino
            </span>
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

        <main className="flex-1 max-w-5xl w-full mx-auto px-4 sm:px-6 py-6 sm:py-10">
          <div className="grid lg:grid-cols-12 gap-6 lg:gap-8 items-start">
            <div className="lg:col-span-5 space-y-5">
              <div>
                <p className="text-xs font-medium text-emerald-300/90">
                  Klasik 0–6 (28 Taş) · Düello, Serbest &amp; 2’ye 2 Eşli · Yerel Önizleme
                </p>
                <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-white mt-1.5">
                  Domino
                </h1>
                <p className="text-sm sm:text-base text-stone-300 mt-2.5 leading-relaxed">
                  Klasik 28 taşlık fildişi domino setiyle maun masaya otur. İpucu olmadan kendi
                  taşını seç, parmağınla sürükleyip zincirin sol veya sağ ucuna bırak — taş
                  otomatik dönerek yerine otursun.
                </p>
              </div>

              <div className="rounded-2xl border border-[#3F2E21] bg-[#211812] p-4 space-y-2.5 text-sm text-stone-300">
                <div className="font-semibold text-amber-100">Masa Kuralları</div>
                <ul className="space-y-2 text-xs sm:text-sm text-stone-300 leading-relaxed">
                  <li>• Serbest modlarda hamle yoksa stoktan çekilir; stok bitmişse pas geçilir.</li>
                  <li>• 2’ye 2 Eşli modda tüm 28 taş (7’şer) dağıtılır; hamle yoksa pas geçilir.</li>
                  <li>• İlk bitiren oyuncu/takım eli kazanır; masa kilitlenirse eldeki toplam noktası en düşük taraf kazanır (eşitlik açıkça gösterilir).</li>
                  <li>• Zincir uzadıkça masada S-kıvrımıyla otomatik sığdırılır; küçük ekranda taşlar net kalır.</li>
                </ul>
              </div>
            </div>

            <div className="lg:col-span-7 space-y-4">
              <div className="rounded-2xl border border-[#463324] bg-[#241A13] p-4 sm:p-5 space-y-5">
                <div>
                  <label htmlFor="domino-human-name" className="block text-sm font-semibold text-white mb-2">
                    Oyuncu Adın
                  </label>
                  <input
                    id="domino-human-name"
                    type="text"
                    maxLength={14}
                    value={humanName}
                    onChange={(e) => setHumanName(e.target.value)}
                    placeholder="Sen"
                    className="w-full min-h-[46px] rounded-xl bg-[#150F0B] border border-[#4C3828] focus:border-amber-300 px-3.5 text-sm font-medium text-white outline-none"
                  />
                </div>

                <div>
                  <div className="flex items-center gap-2 text-sm font-semibold text-white mb-2.5">
                    <Users className="w-4 h-4 text-amber-300" aria-hidden="true" />
                    <span>Oyun Modu</span>
                  </div>
                  <div className="grid sm:grid-cols-2 gap-2.5">
                    {DOMINO_MODES.map((m) => {
                      const active = mode === m.id;
                      return (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => setMode(m.id)}
                          className={`min-h-[64px] rounded-xl border px-3.5 py-2.5 text-left transition-colors cursor-pointer ${
                            active
                              ? 'bg-emerald-700/30 border-emerald-400 text-white'
                              : 'bg-[#17110D] border-[#3F2E21] text-stone-300 hover:border-amber-400/45'
                          }`}
                        >
                          <div className="font-display font-bold text-sm text-white">{m.label}</div>
                          <div className="text-[11px] text-stone-400 mt-0.5">{m.shortDesc}</div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={startNewGame}
                className="w-full min-h-[52px] rounded-2xl bg-emerald-500 hover:bg-emerald-400 active:scale-[0.99] text-[#071A11] font-display font-bold text-base tracking-tight transition-all flex items-center justify-center gap-2 shadow-lg shadow-black/50 cursor-pointer"
              >
                <Play className="w-5 h-5 fill-current" />
                <span>Taşları Dağıt ({modeCfg.label})</span>
              </button>
            </div>
          </div>
        </main>
      </div>
    );
  }

  // ---------------- ACTIVE PARLOR TABLE ----------------
  return (
    <div
      className="h-[100dvh] w-full text-stone-100 flex flex-col overflow-hidden select-none"
      style={{
        background: 'linear-gradient(180deg, #271A12 0%, #1C130D 100%)',
      }}
    >
      {/* Compact Top Bar */}
      <header className="shrink-0 bg-[#1B120C]/95 border-b border-[#473324] px-3 sm:px-5 h-13 flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={returnToSetup}
          aria-label="Kuruluma dön"
          className="min-h-[40px] px-1.5 -ml-1.5 flex items-center gap-1.5 text-xs sm:text-sm font-medium text-amber-200 hover:text-white whitespace-nowrap shrink-0 cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          <span className="hidden sm:inline">Modlar</span>
        </button>

        <div className="flex items-center gap-2.5 text-xs sm:text-sm min-w-0">
          <span className="font-display font-bold text-white truncate">{modeCfg.label}</span>
          {!modeCfg.isTeam && (
            <>
              <span className="text-amber-500/50" aria-hidden="true">·</span>
              <span className="font-mono tabular-nums text-amber-300 whitespace-nowrap">
                Stok {stock.length}
              </span>
            </>
          )}
          {chain.length > 0 && (
            <>
              <span className="text-amber-500/50 hidden sm:inline" aria-hidden="true">·</span>
              <span className="font-mono tabular-nums text-emerald-300 hidden sm:inline whitespace-nowrap">
                Uçlar: {ends.left} — {ends.right}
              </span>
            </>
          )}
        </div>

        <button
          type="button"
          onClick={onToggleMute}
          aria-label={muted ? 'Sesi aç' : 'Sesi kapat'}
          className="min-h-[40px] min-w-[40px] flex items-center justify-center text-amber-200 hover:text-white cursor-pointer"
        >
          {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
        </button>
      </header>

      {/* Opponents / Teammate Strip (Other hands hidden, Team A / Team B clearly labeled!) */}
      <section
        aria-label="Masa Oyuncuları"
        className="shrink-0 max-w-5xl w-full mx-auto px-2.5 sm:px-5 pt-2 pb-1.5"
      >
        <div
          className={`grid gap-2 ${
            opponents.length === 1
              ? 'grid-cols-1 max-w-xs mx-auto'
              : opponents.length === 2
                ? 'grid-cols-2 max-w-lg mx-auto'
                : 'grid-cols-3'
          }`}
        >
          {opponents.map((seat, idx) => {
            const seatIdx = idx + 1;
            const isTurn = turnIndex === seatIdx && phase === 'playing';
            const isPartner = modeCfg.isTeam && seat.team === 'A';
            return (
              <div
                key={seat.id}
                className={`rounded-xl border px-2.5 py-1.5 flex items-center justify-between gap-1.5 transition-all ${
                  isTurn
                    ? 'bg-[#362519] border-amber-300 shadow-md shadow-black/40'
                    : isPartner
                      ? 'bg-[#173024]/80 border-emerald-500/40'
                      : 'bg-[#211710]/90 border-[#3F2D20]'
                }`}
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    {seat.team && (
                      <span
                        className={`text-[10px] font-bold px-1 rounded ${
                          seat.team === 'A'
                            ? 'bg-emerald-500/25 text-emerald-300'
                            : 'bg-rose-500/25 text-rose-300'
                        }`}
                      >
                        {seat.team}
                      </span>
                    )}
                    <span className="text-xs font-bold text-white truncate">{seat.name}</span>
                  </div>
                  <div className="text-[11px] font-mono tabular-nums text-stone-300">
                    {seat.hand.length} taş
                  </div>
                </div>
                <div className="hidden sm:flex items-center gap-0.5 shrink-0" aria-hidden="true">
                  {Array.from({ length: Math.min(5, seat.hand.length) }).map((_, k) => (
                    <span
                      key={k}
                      className="w-2 h-4 rounded-[2px] bg-[#E8DEC8] border border-[#9E8B6E] inline-block"
                    />
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Main Mahogany-Framed Forest Baize Parlor Board */}
      <main className="flex-1 min-h-0 px-2.5 sm:px-5 pb-2 flex flex-col max-w-5xl w-full mx-auto relative">
        <div
          ref={boardBoxRef}
          className="flex-1 min-h-0 rounded-2xl border-[3px] border-[#5B3E28] shadow-inner relative overflow-hidden flex flex-col"
          style={{
            background:
              'radial-gradient(ellipse at 50% 45%, #16543A 0%, #0E3D2A 65%, #09291C 100%)',
          }}
        >
          {/* Subtle brass corner parlor accents */}
          <div
            className="pointer-events-none absolute inset-2 rounded-xl border border-[#D4B16A]/20"
            aria-hidden="true"
          />

          {/* Live Board SVG Viewport (auto-fits serpentine chain cleanly on all viewports!) */}
          <svg
            ref={boardSvgRef}
            viewBox={`${layout.viewBox.minX} ${layout.viewBox.minY} ${layout.viewBox.width} ${layout.viewBox.height}`}
            preserveAspectRatio="xMidYMid meet"
            className="w-full h-full flex-1"
            role="img"
            aria-label="Domino masası"
          >
            <defs>
              <linearGradient id="ivoryTileGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#FDF9F0" />
                <stop offset="65%" stopColor="#F3EBD9" />
                <stop offset="100%" stopColor="#E4D7BE" />
              </linearGradient>
            </defs>

            {chain.length === 0 ? (
              <g>
                <rect
                  x={-60}
                  y={-30}
                  width={120}
                  height={60}
                  rx={12}
                  fill={
                    dragTile?.moved && dragTile.overBoard
                      ? 'rgba(245, 196, 81, 0.22)'
                      : 'rgba(255,255,255,0.06)'
                  }
                  stroke={
                    dragTile?.moved && dragTile.overBoard
                      ? '#F5C451'
                      : 'rgba(232, 196, 118, 0.5)'
                  }
                  strokeWidth={dragTile?.moved && dragTile.overBoard ? 2.4 : 1.6}
                  strokeDasharray="6 4"
                />
                <text
                  x={0}
                  y={4}
                  textAnchor="middle"
                  fill="#F4E6C5"
                  fontSize="12"
                  fontWeight="700"
                  fontFamily="Plus Jakarta Sans, sans-serif"
                >
                  {dragTile?.moved ? 'Buraya bırak' : 'İlk taşı sürükle'}
                </text>
              </g>
            ) : (
              <>
                {layout.nodes.map((node) => (
                  <BoardDominoSvg
                    key={node.item.tile.id}
                    leftVal={node.item.leftVal}
                    rightVal={node.item.rightVal}
                    cx={node.cx}
                    cy={node.cy}
                    angle={node.angle}
                    highlightNewest={node.item.tile.id === newestTileId}
                  />
                ))}

                {/* Neutral Left & Right End Drop Zones (visible while dragging OR when a tile is tapped) */}
                {isHumanTurn && (dragTile?.moved || selectedTile) && (
                  <>
                    <g
                      onClick={() => handleChooseEnd('left')}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          handleChooseEnd('left');
                        }
                      }}
                      className="cursor-pointer"
                      role="button"
                      tabIndex={0}
                      aria-label={`Sol uca (${ends.left}) yerleştir`}
                    >
                      <circle
                        cx={layout.leftDropPos.x}
                        cy={layout.leftDropPos.y}
                        r={dragTile?.hoveredEnd === 'left' ? 27 : 22}
                        fill={
                          dragTile?.hoveredEnd === 'left'
                            ? 'rgba(245, 196, 81, 0.42)'
                            : 'rgba(245, 196, 81, 0.16)'
                        }
                        stroke="#F5C451"
                        strokeWidth={dragTile?.hoveredEnd === 'left' ? 3 : 2}
                        strokeDasharray={dragTile?.hoveredEnd === 'left' ? undefined : '5 3'}
                      />
                      <text
                        x={layout.leftDropPos.x}
                        y={layout.leftDropPos.y + 4}
                        textAnchor="middle"
                        fill="#FFF8E1"
                        fontSize="12"
                        fontWeight="800"
                        fontFamily="JetBrains Mono, monospace"
                      >
                        SOL
                      </text>
                    </g>

                    <g
                      onClick={() => handleChooseEnd('right')}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          handleChooseEnd('right');
                        }
                      }}
                      className="cursor-pointer"
                      role="button"
                      tabIndex={0}
                      aria-label={`Sağ uca (${ends.right}) yerleştir`}
                    >
                      <circle
                        cx={layout.rightDropPos.x}
                        cy={layout.rightDropPos.y}
                        r={dragTile?.hoveredEnd === 'right' ? 27 : 22}
                        fill={
                          dragTile?.hoveredEnd === 'right'
                            ? 'rgba(245, 196, 81, 0.42)'
                            : 'rgba(245, 196, 81, 0.16)'
                        }
                        stroke="#F5C451"
                        strokeWidth={dragTile?.hoveredEnd === 'right' ? 3 : 2}
                        strokeDasharray={dragTile?.hoveredEnd === 'right' ? undefined : '5 3'}
                      />
                      <text
                        x={layout.rightDropPos.x}
                        y={layout.rightDropPos.y + 4}
                        textAnchor="middle"
                        fill="#FFF8E1"
                        fontSize="12"
                        fontWeight="800"
                        fontFamily="JetBrains Mono, monospace"
                      >
                        SAĞ
                      </text>
                    </g>
                  </>
                )}
              </>
            )}
          </svg>

          {/* Compact Turn Status Strip Inside Bottom of Parlor Table */}
          <div className="shrink-0 px-3 py-1.5 bg-[#082217]/85 border-t border-[#D4B16A]/20 flex items-center justify-between gap-2 text-xs">
            <span className="font-semibold text-amber-300 shrink-0">
              {activeSeatObj ? (activeSeatObj.isBot ? activeSeatObj.name : 'Sıra Sende') : ''}
            </span>
            <span className="text-emerald-100/90 truncate text-right">{statusMessage}</span>
          </div>

          {/* Round Result / Blocked Table Reveal Modal */}
          {phase === 'finished' && outcome && (
            <div className="absolute inset-0 bg-[#0A140E]/90 backdrop-blur-sm flex items-center justify-center p-4 z-30">
              <div className="w-full max-w-sm rounded-2xl border border-[#D4B16A]/45 bg-[#1B130E] p-5 space-y-4 animate-pop-in">
                <div className="text-center space-y-1.5">
                  <div
                    className={`w-12 h-12 rounded-2xl mx-auto flex items-center justify-center ${
                      outcome.isTie
                        ? 'bg-sky-400/20 text-sky-300'
                        : 'bg-amber-400/20 text-amber-300'
                    }`}
                  >
                    {outcome.isTie ? <Sparkles className="w-6 h-6" /> : <Crown className="w-6 h-6" />}
                  </div>
                  <h2 className="text-2xl font-extrabold text-white">{outcome.winnerLabel}</h2>
                  <p className="text-xs text-stone-300 leading-relaxed">{outcome.subtitle}</p>
                </div>

                {outcome.isTeamMode && (
                  <div className="grid grid-cols-2 gap-2 text-center bg-[#120D0A] rounded-xl p-3 border border-[#3C2B1E]">
                    <div>
                      <div className="text-[11px] text-emerald-300 font-semibold truncate">
                        Takım A ({humanSeat?.name ?? 'Sen'} + Ege)
                      </div>
                      <div className="font-mono tabular-nums font-bold text-base text-white mt-0.5">
                        {outcome.teamAScore ?? 0} nokta
                      </div>
                    </div>
                    <div>
                      <div className="text-[11px] text-rose-300 font-semibold">Takım B (Ela + Kaan)</div>
                      <div className="font-mono tabular-nums font-bold text-base text-white mt-0.5">
                        {outcome.teamBScore ?? 0} nokta
                      </div>
                    </div>
                  </div>
                )}

                <div className="bg-[#120D0A] rounded-xl border border-[#3C2B1E] divide-y divide-[#2B1F16] max-h-40 overflow-y-auto">
                  {seats.map((seat) => {
                    const pips = sumHandPips(seat.hand);
                    return (
                      <div
                        key={seat.id}
                        className="flex items-center justify-between px-3 py-2 text-xs gap-2"
                      >
                        <div className="flex items-center gap-1.5 min-w-0">
                          {seat.team && (
                            <span
                              className={`text-[10px] font-bold px-1 rounded ${
                                seat.team === 'A'
                                  ? 'bg-emerald-500/25 text-emerald-300'
                                  : 'bg-rose-500/25 text-rose-300'
                              }`}
                            >
                              {seat.team}
                            </span>
                          )}
                          <span className="font-semibold text-white truncate">{seat.name}</span>
                        </div>
                        <span className="font-mono tabular-nums text-amber-200 shrink-0">
                          {seat.hand.length === 0
                            ? 'Bitti (0)'
                            : `${seat.hand.length} taş · ${pips} nokta`}
                        </span>
                      </div>
                    );
                  })}
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={startNewGame}
                    className="min-h-[48px] rounded-xl bg-emerald-500 hover:bg-emerald-400 text-[#071A11] font-display font-bold text-sm flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <RotateCcw className="w-4 h-4" />
                    <span>Rövanş</span>
                  </button>
                  <button
                    type="button"
                    onClick={returnToSetup}
                    className="min-h-[48px] rounded-xl border border-[#4E3929] bg-[#291D15] hover:bg-[#36261C] text-white font-semibold text-sm cursor-pointer"
                  >
                    Mod Seç
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </main>

      {/* Human Player Wooden Rack & Thumb Controls */}
      <footer className="shrink-0 bg-[#1B120C] border-t border-[#4B3626] pt-2 pb-safe">
        <div className="max-w-5xl mx-auto px-3 space-y-2">
          {/* Context-aware Action Bar: Both-Ends Choice OR Draw Stock OR Pass */}
          <div className="flex items-center justify-between gap-2 min-h-[44px]">
            <div className="flex items-center gap-2 min-w-0 text-xs">
              {modeCfg.isTeam && (
                <span className="flex items-center gap-1 text-emerald-300 font-bold shrink-0">
                  <Shield className="w-3.5 h-3.5" aria-hidden="true" />
                  Takım A
                </span>
              )}
              <span className="font-semibold text-white truncate">{humanSeat?.name}</span>
              <span className="text-stone-400 font-mono tabular-nums whitespace-nowrap">
                · {humanSeat?.hand.length ?? 0} taş
              </span>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {isHumanTurn && selectedTile && chain.length > 0 ? (
                <>
                  <button
                    type="button"
                    onClick={() => handleChooseEnd('left')}
                    className="min-h-[44px] px-2.5 sm:px-3 rounded-xl bg-amber-400 hover:bg-amber-300 text-stone-950 font-display font-bold text-xs sm:text-sm flex items-center gap-1 whitespace-nowrap cursor-pointer"
                  >
                    <Check className="w-3.5 h-3.5 shrink-0" />
                    <span>Sol ({ends.left})</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleChooseEnd('right')}
                    className="min-h-[44px] px-2.5 sm:px-3 rounded-xl bg-amber-400 hover:bg-amber-300 text-stone-950 font-display font-bold text-xs sm:text-sm flex items-center gap-1 whitespace-nowrap cursor-pointer"
                  >
                    <Check className="w-3.5 h-3.5 shrink-0" />
                    <span>Sağ ({ends.right})</span>
                  </button>
                </>
              ) : isHumanTurn && chain.length > 0 ? (
                !modeCfg.isTeam && stock.length > 0 ? (
                  <button
                    type="button"
                    onClick={handleHumanDrawStock}
                    className="min-h-[44px] px-3.5 rounded-xl border border-[#5C432F] bg-[#2D2016] hover:bg-[#3A291C] text-amber-100 font-display font-bold text-xs sm:text-sm flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                  >
                    <Layers className="w-4 h-4 text-amber-300" />
                    <span>Stoktan Çek ({stock.length})</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={handleHumanPass}
                    className="min-h-[44px] px-3.5 rounded-xl border border-[#5C432F] bg-[#2D2016] hover:bg-[#3A291C] text-amber-100 font-display font-bold text-xs sm:text-sm flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                  >
                    <Hand className="w-4 h-4 text-amber-300" />
                    <span>Pas Geç</span>
                  </button>
                )
              ) : (
                chain.length > 0 && (
                  <span className="text-[11px] font-mono tabular-nums text-amber-200/80 whitespace-nowrap">
                    Açık: {ends.left} / {ends.right}
                  </span>
                )
              )}
            </div>
          </div>

          {/* Wrapped Draggable Ivory Domino Rack (zero playability hints, zero horizontal overflow!) */}
          <div className="flex flex-wrap items-end justify-center gap-1.5 sm:gap-2 max-h-[128px] sm:max-h-[146px] overflow-y-auto pt-2 pb-1 px-0.5">
            {humanSeat?.hand.map((tile) => (
              <HandDominoButton
                key={tile.id}
                tile={tile}
                interactive={isHumanTurn}
                selected={selectedTileId === tile.id}
                dragging={dragTile?.moved === true && dragTile.tile.id === tile.id}
                rejected={rejectedTileId === tile.id}
                onPointerDown={(e) => handleTilePointerDown(tile, e)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    handleHumanTileTap(tile);
                  }
                }}
              />
            ))}
          </div>
        </div>
      </footer>

      {/* Floating Dragged Ivory Domino Tile Preview (centered identically to exact drop hit-point) */}
      {dragTile?.moved && (
        <div
          className="fixed pointer-events-none z-50 -translate-x-1/2 -translate-y-1/2 scale-105 drop-shadow-[0_18px_22px_rgba(0,0,0,0.65)]"
          style={{ left: dragTile.x, top: dragTile.y }}
          aria-hidden="true"
        >
          <VerticalDominoGraphic
            tile={dragTile.tile}
            gradId="dragDominoGrad"
            selected
            className="block w-[46px] h-[82px] sm:w-[54px] sm:h-[96px]"
          />
        </div>
      )}
    </div>
  );
};
