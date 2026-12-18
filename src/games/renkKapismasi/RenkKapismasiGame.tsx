import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Ban,
  BellRing,
  Layers,
  Play,
  RefreshCw,
  RotateCcw,
  RotateCw,
  Sparkles,
  Trophy,
  Users,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { soundFX } from '../../utils/sound';
import {
  BOT_NAMES,
  RenkCardData,
  RenkSeat,
  SUIT_LIST,
  SUIT_META,
  SuitColor,
  calculateHandPoints,
  canPlayCard,
  chooseBestColorForHand,
  chooseBotCard,
  createRenkDeck,
  drawFromDeck,
  getCardLabel,
  getNextSeatIndex,
  sortHandForDisplay,
} from './engine';

interface RenkKapismasiGameProps {
  onBackToHub: () => void;
  muted: boolean;
  onToggleMute: () => void;
}

type RenkPhase = 'setup' | 'playing' | 'choose_color' | 'finished';

/** Original geometric suit emblem — guarantees color accessibility without hue-only cues */
export const SuitEmblem: React.FC<{ suit: SuitColor | 'wild'; className?: string }> = ({
  suit,
  className = 'w-4 h-4',
}) => {
  if (suit === 'mercan') {
    // 4-point radiant star
    return (
      <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
        <path d="M12 2L14.9 9.1L22 12L14.9 14.9L12 22L9.1 14.9L2 12L9.1 9.1L12 2Z" />
      </svg>
    );
  }
  if (suit === 'safir') {
    // Sculpted sapphire droplet
    return (
      <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
        <path d="M12 2.5C12 2.5 5 10.1 5 14.8C5 18.8 8.1 21.5 12 21.5C15.9 21.5 19 18.8 19 14.8C19 10.1 12 2.5 12 2.5Z" />
      </svg>
    );
  }
  if (suit === 'zumrut') {
    // Botanical emerald leaf
    return (
      <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
        <path d="M19.5 4.5C12.8 4.5 6.8 8.1 5.2 14.6C4.8 16.2 4.8 17.7 5.2 19.2C6.8 19.5 8.4 19.5 10 19C16.3 17.2 19.5 11.4 19.5 4.5Z" />
      </svg>
    );
  }
  if (suit === 'kehribar') {
    // Crescent moon
    return (
      <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
        <path d="M15.8 3.6C11.1 4.1 7.5 8.1 7.5 12.9C7.5 18 11.7 21.8 16.9 21.4C18.3 21.3 19.5 20.8 20.6 20.1C15.4 20.2 11.8 16.4 12.1 11.4C12.3 8.1 13.7 5.3 15.8 3.6Z" />
      </svg>
    );
  }
  // 4-facet obsidian prism emblem for Wild
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
      <polygon points="12,2 21,12 12,12" fill="#F43F5E" />
      <polygon points="21,12 12,22 12,12" fill="#3B82F6" />
      <polygon points="12,22 3,12 12,12" fill="#10B981" />
      <polygon points="3,12 12,2 12,12" fill="#F59E0B" />
      <polygon
        points="12,2 21,12 12,22 3,12"
        fill="none"
        stroke="#F8E2B0"
        strokeWidth="1.4"
      />
    </svg>
  );
};

interface TactileCardProps {
  card: RenkCardData;
  interactive?: boolean;
  dragging?: boolean;
  rejected?: boolean;
  compact?: boolean;
  onPointerDown?: (e: React.PointerEvent<HTMLElement>) => void;
  onKeyDown?: (e: React.KeyboardEvent<HTMLElement>) => void;
  animateIn?: boolean;
}

const TactileCard: React.FC<TactileCardProps> = ({
  card,
  interactive = false,
  dragging = false,
  rejected = false,
  compact = false,
  onPointerDown,
  onKeyDown,
  animateIn = false,
}) => {
  const isWild = card.kind === 'wild';
  const meta = card.color ? SUIT_META[card.color] : null;

  const cornerText =
    card.kind === 'number'
      ? String(card.value)
      : card.kind === 'draw2'
        ? '+2'
        : card.kind === 'skip'
          ? 'ATLA'
          : card.kind === 'reverse'
            ? 'YÖN'
            : 'RENK';

  const sizeCls = compact
    ? 'w-[58px] h-[88px] sm:w-[76px] sm:h-[114px]'
    : 'w-[90px] h-[132px] sm:w-[104px] sm:h-[152px]';

  const Tag = interactive ? 'button' : 'div';

  return (
    <Tag
      type={interactive ? 'button' : undefined}
      onPointerDown={interactive ? onPointerDown : undefined}
      onKeyDown={interactive ? onKeyDown : undefined}
      aria-label={getCardLabel(card)}
      className={`relative rounded-2xl p-1 sm:p-1.5 text-left transition-transform duration-150 shrink-0 select-none ${sizeCls} ${
        animateIn ? 'animate-card-land' : ''
      } ${rejected ? 'animate-shake-reject' : ''} ${
        interactive
          ? 'touch-none cursor-grab active:cursor-grabbing hover:-translate-y-1.5 shadow-md shadow-black/45'
          : 'shadow-md shadow-black/45'
      } ${dragging ? 'opacity-25 scale-95' : ''}`}
      style={{
        background: isWild
          ? 'linear-gradient(155deg, #272A34 0%, #11131A 60%, #1F222C 100%)'
          : `linear-gradient(155deg, ${meta!.bgFrom} 0%, ${meta!.bgTo} 100%)`,
        border: `1.5px solid ${isWild ? '#E9D29B' : meta!.border}`,
      }}
    >
      {/* Inner champagne-gold architectural double frame */}
      <div
        className="w-full h-full rounded-[11px] flex flex-col justify-between p-1.5 relative overflow-hidden"
        style={{
          border: `1px solid ${isWild ? 'rgba(233, 210, 155, 0.45)' : 'rgba(255, 255, 255, 0.34)'}`,
        }}
      >
        {/* Top-left corner index */}
        <div className="flex items-center justify-between gap-1 text-white leading-none">
          <span className="font-display font-extrabold text-[11px] sm:text-xs tracking-tight tabular-nums">
            {cornerText}
          </span>
          <SuitEmblem
            suit={card.color ?? 'wild'}
            className="w-3 h-3 sm:w-3.5 sm:h-3.5 opacity-95 shrink-0"
          />
        </div>

        {/* Center geometric medallion */}
        <div className="flex flex-col items-center justify-center my-auto">
          <div
            className={`rounded-xl flex items-center justify-center ${
              compact ? 'w-9 h-9 sm:w-11 sm:h-11' : 'w-12 h-12 sm:w-14 sm:h-14'
            }`}
            style={{
              backgroundColor: isWild ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.18)',
              border: '1px solid rgba(255,255,255,0.22)',
            }}
          >
            {card.kind === 'number' && (
              <span
                className={`font-display font-extrabold text-white tabular-nums leading-none ${
                  compact ? 'text-2xl sm:text-3xl' : 'text-3xl sm:text-4xl'
                }`}
              >
                {card.value}
              </span>
            )}
            {card.kind === 'draw2' && (
              <span
                className={`font-display font-extrabold text-white tabular-nums leading-none ${
                  compact ? 'text-xl sm:text-2xl' : 'text-2xl sm:text-3xl'
                }`}
              >
                +2
              </span>
            )}
            {card.kind === 'skip' && (
              <Ban className={compact ? 'w-5 h-5 text-white' : 'w-7 h-7 text-white'} />
            )}
            {card.kind === 'reverse' && (
              <RefreshCw className={compact ? 'w-5 h-5 text-white' : 'w-7 h-7 text-white'} />
            )}
            {card.kind === 'wild' && (
              <SuitEmblem suit="wild" className={compact ? 'w-6 h-6' : 'w-8 h-8'} />
            )}
          </div>
          {!compact && (
            <span className="text-[10px] font-semibold text-white/90 mt-1 tracking-tight whitespace-nowrap">
              {card.kind === 'wild'
                ? 'Renk Seç'
                : card.kind === 'skip'
                  ? 'Sıra Atlat'
                  : card.kind === 'reverse'
                    ? 'Yön Değiştir'
                    : card.kind === 'draw2'
                      ? '2 Kart Çek'
                      : meta?.label}
            </span>
          )}
        </div>

        {/* Bottom-right mirrored emblem */}
        <div className="flex items-center justify-between text-white/85 leading-none">
          <SuitEmblem suit={card.color ?? 'wild'} className="w-2.5 h-2.5 sm:w-3 sm:h-3 opacity-80" />
          <span className="font-display font-bold text-[10px] sm:text-[11px] tabular-nums">
            {cornerText}
          </span>
        </div>
      </div>
    </Tag>
  );
};

export const RenkKapismasiGame: React.FC<RenkKapismasiGameProps> = ({
  onBackToHub,
  muted,
  onToggleMute,
}) => {
  const [phase, setPhase] = useState<RenkPhase>('setup');
  const [seatCount, setSeatCount] = useState<number>(4);
  const [humanName, setHumanName] = useState<string>('Sen');

  // Active Match State
  const [seats, setSeats] = useState<RenkSeat[]>([]);
  const [drawPile, setDrawPile] = useState<RenkCardData[]>([]);
  const [discardPile, setDiscardPile] = useState<RenkCardData[]>([]);
  const [activeColor, setActiveColor] = useState<SuitColor>('mercan');
  const [turnIndex, setTurnIndex] = useState<number>(0);
  const [direction, setDirection] = useState<1 | -1>(1);
  const [pendingWildCard, setPendingWildCard] = useState<RenkCardData | null>(null);
  const [drewThisTurnCardId, setDrewThisTurnCardId] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string>('');
  const [winnerId, setWinnerId] = useState<string | null>(null);
  const [lastShoutUrgent, setLastShoutUrgent] = useState<boolean>(false);
  const [rejectedCardId, setRejectedCardId] = useState<string | null>(null);
  const [dragCard, setDragCard] = useState<{
    card: RenkCardData;
    startX: number;
    startY: number;
    x: number;
    y: number;
    isTouch: boolean;
    moved: boolean;
    overTable: boolean;
  } | null>(null);

  const botTimerRef = useRef<number | null>(null);
  const urgentTimerRef = useRef<number | null>(null);
  const rejectTimerRef = useRef<number | null>(null);
  const tableAreaRef = useRef<HTMLElement | null>(null);

  const clearTimers = useCallback(() => {
    if (botTimerRef.current !== null) {
      window.clearTimeout(botTimerRef.current);
      botTimerRef.current = null;
    }
    if (urgentTimerRef.current !== null) {
      window.clearTimeout(urgentTimerRef.current);
      urgentTimerRef.current = null;
    }
    if (rejectTimerRef.current !== null) {
      window.clearTimeout(rejectTimerRef.current);
      rejectTimerRef.current = null;
    }
  }, []);

  const returnToSetup = useCallback(() => {
    clearTimers();
    setDragCard(null);
    setPendingWildCard(null);
    setDrewThisTurnCardId(null);
    setLastShoutUrgent(false);
    setRejectedCardId(null);
    setPhase('setup');
  }, [clearTimers]);

  useEffect(() => clearTimers, [clearTimers]);

  const startNewGame = useCallback(() => {
    clearTimers();
    const deck = createRenkDeck();
    const cleanHuman = humanName.trim() || 'Sen';

    const nextSeats: RenkSeat[] = [];
    for (let i = 0; i < seatCount; i++) {
      const hand = deck.splice(0, 7);
      nextSeats.push({
        id: i === 0 ? 'human' : `bot-${i}`,
        name: i === 0 ? cleanHuman : BOT_NAMES[i - 1] ?? `Bot ${i}`,
        isBot: i !== 0,
        hand: i === 0 ? sortHandForDisplay(hand) : hand,
        saidLastCard: false,
      });
    }

    // Flip first non-wild card onto discard pile
    let startIdx = deck.findIndex((c) => c.kind === 'number');
    if (startIdx < 0) startIdx = 0;
    const [firstCard] = deck.splice(startIdx, 1);

    setSeats(nextSeats);
    setDrawPile(deck);
    setDiscardPile([firstCard]);
    setActiveColor(firstCard.color ?? 'mercan');
    setTurnIndex(0);
    setDirection(1);
    setPendingWildCard(null);
    setDrewThisTurnCardId(null);
    setWinnerId(null);
    setLastShoutUrgent(false);
    setRejectedCardId(null);
    setDragCard(null);
    setStatusMessage(`Oyun başladı! Kartını sürükleyip masaya bırak veya dokun.`);
    setPhase('playing');
    soundFX.cardPlay();
  }, [clearTimers, humanName, seatCount]);

  const topDiscard = discardPile[discardPile.length - 1] ?? null;
  const humanSeat = seats[0] ?? null;
  const isHumanTurn = phase === 'playing' && turnIndex === 0;

  // Execute a confirmed card play (for human or bot)
  const commitCardPlay = useCallback(
    (
      seatIdx: number,
      card: RenkCardData,
      chosenWildColor?: SuitColor
    ) => {
      const actor = seats[seatIdx];
      if (!actor) return;

      const remainingHand = actor.hand.filter((c) => c.id !== card.id);
      const nextDiscard = [...discardPile, card];
      let nextDraw = [...drawPile];
      let nextDisc = nextDiscard;
      const nextColor: SuitColor =
        card.kind === 'wild' ? (chosenWildColor ?? 'mercan') : (card.color ?? activeColor);

      const updatedSeats = seats.map((s, idx) =>
        idx === seatIdx
          ? {
              ...s,
              hand: idx === 0 ? sortHandForDisplay(remainingHand) : remainingHand,
              saidLastCard: remainingHand.length === 1 ? (s.isBot ? true : s.saidLastCard) : false,
            }
          : s
      );

      // Check immediate win!
      if (remainingHand.length === 0) {
        soundFX.blokVictory();
        setSeats(updatedSeats);
        setDiscardPile(nextDisc);
        setActiveColor(nextColor);
        setDrewThisTurnCardId(null);
        setPendingWildCard(null);
        setLastShoutUrgent(false);
        setWinnerId(actor.id);
        setStatusMessage(`${actor.name} son kartını oynadı ve eli kazandı!`);
        setPhase('finished');
        return;
      }

      // Audio & effect resolution
      let nextDir = direction;
      let stepAdvance = 1;
      let msg = `${actor.name} ${getCardLabel(card)} oynadı.`;

      if (card.kind === 'wild') {
        soundFX.cardWild();
        msg = `${actor.name} Renk Seç oynadı · Yeni renk: ${SUIT_META[nextColor].label}`;
      } else if (card.kind === 'reverse') {
        soundFX.cardAction();
        if (updatedSeats.length === 2) {
          stepAdvance = 2; // In 2-player mode, Reverse gives another turn immediately
          msg = `${actor.name} Yön Değiştir oynadı · Sıra tekrar onda!`;
        } else {
          nextDir = (direction * -1) as 1 | -1;
          msg = `${actor.name} yönü değiştirdi (${nextDir === 1 ? 'Saat Yönü' : 'Ters Yön'}).`;
        }
      } else if (card.kind === 'skip') {
        soundFX.cardAction();
        const skippedIdx = getNextSeatIndex(seatIdx, nextDir, updatedSeats.length, 1);
        stepAdvance = 2;
        msg = `${actor.name} Sıra Atlat oynadı · ${updatedSeats[skippedIdx].name} atlandı.`;
      } else if (card.kind === 'draw2') {
        soundFX.cardAction();
        const targetIdx = getNextSeatIndex(seatIdx, nextDir, updatedSeats.length, 1);
        const res = drawFromDeck(nextDraw, nextDisc, 2);
        nextDraw = res.nextDrawPile;
        nextDisc = res.nextDiscardPile;
        const targetHand = [...updatedSeats[targetIdx].hand, ...res.drawn];
        updatedSeats[targetIdx] = {
          ...updatedSeats[targetIdx],
          hand: targetIdx === 0 ? sortHandForDisplay(targetHand) : targetHand,
          saidLastCard: false,
        };
        stepAdvance = 2;
        msg = `${actor.name} +2 oynadı · ${updatedSeats[targetIdx].name} 2 kart çekti!`;
      } else {
        soundFX.cardPlay();
      }

      // Bot announces "Son Kart!" when down to 1 card
      if (actor.isBot && remainingHand.length === 1) {
        soundFX.cardLastShout();
        msg = `${actor.name}: "Son Kart!" · ${msg}`;
      }

      // Human down to 1 card without pre-calling "Son Kart!" -> brief grace window to shout!
      let triggerUrgentShout = false;
      if (!actor.isBot && remainingHand.length === 1) {
        if (updatedSeats[0].saidLastCard) {
          soundFX.cardLastShout();
          msg = `Son Kart! ${msg}`;
        } else {
          triggerUrgentShout = true;
          msg = 'Tek kartın kaldı! Hemen "Son Kart!" düğmesine bas!';
        }
      }

      const nextTurn = getNextSeatIndex(seatIdx, nextDir, updatedSeats.length, stepAdvance);

      setSeats(updatedSeats);
      setDrawPile(nextDraw);
      setDiscardPile(nextDisc);
      setActiveColor(nextColor);
      setDirection(nextDir);
      setTurnIndex(nextTurn);
      setDrewThisTurnCardId(null);
      setPendingWildCard(null);
      setStatusMessage(msg);
      setPhase('playing');

      if (triggerUrgentShout) {
        setLastShoutUrgent(true);
      }
    },
    [seats, discardPile, drawPile, activeColor, direction]
  );

  // Ref snapshot so the 2.6s "Son Kart!" penalty timer always reads fresh piles without nested setState
  const latestRef = useRef({ seats, drawPile, discardPile, phase });
  latestRef.current = { seats, drawPile, discardPile, phase };

  useEffect(() => {
    if (!lastShoutUrgent) return;
    urgentTimerRef.current = window.setTimeout(() => {
      urgentTimerRef.current = null;
      setLastShoutUrgent(false);
      const { seats: currSeats, drawPile: currDraw, discardPile: currDisc, phase: currPhase } =
        latestRef.current;
      if (currPhase !== 'playing') return;
      const h = currSeats[0];
      if (!h || h.hand.length !== 1 || h.saidLastCard) return;

      soundFX.cardPenalty();
      const penalty = drawFromDeck(currDraw, currDisc, 2);
      const penalizedHand = sortHandForDisplay([...h.hand, ...penalty.drawn]);
      setSeats(
        currSeats.map((s, idx) =>
          idx === 0 ? { ...s, hand: penalizedHand, saidLastCard: false } : s
        )
      );
      setDrawPile(penalty.nextDrawPile);
      setDiscardPile(penalty.nextDiscardPile);
      setStatusMessage('Son Kart demeyi unuttun! Ceza olarak +2 kart eklendi.');
    }, 2600);

    return () => {
      if (urgentTimerRef.current !== null) {
        window.clearTimeout(urgentTimerRef.current);
        urgentTimerRef.current = null;
      }
    };
  }, [lastShoutUrgent]);

  // Human attempts to play a card (by dragging onto table or tapping)
  const attemptPlayCard = useCallback(
    (card: RenkCardData) => {
      if (!isHumanTurn || !topDiscard) return;
      if (!canPlayCard(card, topDiscard, activeColor)) {
        soundFX.cardPenalty();
        setRejectedCardId(card.id);
        if (rejectTimerRef.current !== null) window.clearTimeout(rejectTimerRef.current);
        rejectTimerRef.current = window.setTimeout(() => {
          setRejectedCardId(null);
          rejectTimerRef.current = null;
        }, 380);
        setStatusMessage(
          `${getCardLabel(card)} bu kartın üstüne uymuyor — renk, sayı veya sembol eşleşmeli.`
        );
        return;
      }

      if (card.kind === 'wild') {
        setPendingWildCard(card);
        setPhase('choose_color');
        return;
      }
      commitCardPlay(0, card);
    },
    [isHumanTurn, topDiscard, activeColor, commitCardPlay]
  );

  // Clear any active drag cleanly if the human turn ends
  useEffect(() => {
    if (!isHumanTurn) {
      setDragCard(null);
    }
  }, [isHumanTurn]);

  // Pointer drag lifecycle for human hand cards
  const handleCardPointerDown = useCallback(
    (card: RenkCardData, e: React.PointerEvent<HTMLElement>) => {
      if (!isHumanTurn) return;
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      e.preventDefault();
      const isTouch = e.pointerType !== 'mouse';
      setDragCard({
        card,
        startX: e.clientX,
        startY: e.clientY,
        x: e.clientX,
        y: isTouch ? e.clientY - 40 : e.clientY,
        isTouch,
        moved: false,
        overTable: false,
      });
    },
    [isHumanTurn]
  );

  const dragCardRef = useRef(dragCard);
  dragCardRef.current = dragCard;
  const isDraggingCard = dragCard !== null;

  useEffect(() => {
    if (!isDraggingCard) return;

    const isPointOverTable = (visualX: number, visualY: number) => {
      const rect = tableAreaRef.current?.getBoundingClientRect();
      if (!rect) return false;
      return (
        visualX >= rect.left - 24 &&
        visualX <= rect.right + 24 &&
        visualY >= rect.top - 24 &&
        visualY <= rect.bottom + 24
      );
    };

    const onMove = (e: PointerEvent) => {
      const curr = dragCardRef.current;
      if (!curr) return;
      const dx = e.clientX - curr.startX;
      const dy = e.clientY - curr.startY;
      const moved = curr.moved || Math.hypot(dx, dy) > 10;
      const visualY = curr.isTouch ? e.clientY - 40 : e.clientY;
      const overTable = isPointOverTable(e.clientX, visualY);
      setDragCard({
        ...curr,
        x: e.clientX,
        y: visualY,
        moved,
        overTable,
      });
    };

    const onUp = (e: PointerEvent) => {
      const curr = dragCardRef.current;
      if (!curr) return;
      const dx = e.clientX - curr.startX;
      const dy = e.clientY - curr.startY;
      const moved = curr.moved || Math.hypot(dx, dy) > 10;
      const visualY = curr.isTouch ? e.clientY - 40 : e.clientY;
      const overTable = isPointOverTable(e.clientX, visualY);
      const card = curr.card;
      setDragCard(null);
      if (!moved || overTable) {
        attemptPlayCard(card);
      }
    };

    const onCancel = () => setDragCard(null);

    window.addEventListener('pointermove', onMove, { passive: true });
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onCancel);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onCancel);
    };
  }, [isDraggingCard, attemptPlayCard]);

  // Human picks wild suit color
  const handleChooseWildColor = useCallback(
    (suit: SuitColor) => {
      if (!pendingWildCard) return;
      commitCardPlay(0, pendingWildCard, suit);
    },
    [pendingWildCard, commitCardPlay]
  );

  // Human taps "Son Kart!"
  const handleShoutLastCard = useCallback(() => {
    if (!humanSeat) return;
    if (humanSeat.hand.length > 2) return;
    if (urgentTimerRef.current !== null) {
      window.clearTimeout(urgentTimerRef.current);
      urgentTimerRef.current = null;
    }
    setLastShoutUrgent(false);
    setSeats((prev) =>
      prev.map((s, idx) => (idx === 0 ? { ...s, saidLastCard: true } : s))
    );
    soundFX.cardLastShout();
    setStatusMessage(`${humanSeat.name}: "Son Kart!" çağrısı yapıldı.`);
  }, [humanSeat]);

  // Human draws a card from deck
  const handleHumanDraw = useCallback(() => {
    if (!isHumanTurn || !topDiscard || drewThisTurnCardId) return;
    const res = drawFromDeck(drawPile, discardPile, 1);
    if (res.drawn.length === 0) {
      // Edge case: deck totally depleted -> pass turn
      const nextTurn = getNextSeatIndex(0, direction, seats.length, 1);
      setTurnIndex(nextTurn);
      setStatusMessage('Destede kart kalmadı, sıra geçti.');
      return;
    }

    const drawnCard = res.drawn[0];
    soundFX.cardDraw();
    const updatedHand = sortHandForDisplay([...seats[0].hand, drawnCard]);
    const updatedSeats = seats.map((s, idx) =>
      idx === 0 ? { ...s, hand: updatedHand, saidLastCard: false } : s
    );

    setSeats(updatedSeats);
    setDrawPile(res.nextDrawPile);
    setDiscardPile(res.nextDiscardPile);
    setLastShoutUrgent(false);

    if (canPlayCard(drawnCard, topDiscard, activeColor)) {
      setDrewThisTurnCardId(drawnCard.id);
      setStatusMessage(
        `${getCardLabel(drawnCard)} çektin! Hemen oynayabilir ya da Pas Geçebilirsin.`
      );
    } else {
      setDrewThisTurnCardId(null);
      setStatusMessage(`${getCardLabel(drawnCard)} çektin — uyumlu değil, sıra geçti.`);
      const nextTurn = getNextSeatIndex(0, direction, seats.length, 1);
      setTurnIndex(nextTurn);
    }
  }, [isHumanTurn, topDiscard, drewThisTurnCardId, drawPile, discardPile, seats, direction, activeColor]);

  const handleHumanPassAfterDraw = useCallback(() => {
    if (!isHumanTurn || !drewThisTurnCardId) return;
    setDrewThisTurnCardId(null);
    const nextTurn = getNextSeatIndex(0, direction, seats.length, 1);
    setTurnIndex(nextTurn);
    setStatusMessage('Pas geçtin, sıra sonraki oyuncuda.');
  }, [isHumanTurn, drewThisTurnCardId, direction, seats.length]);

  // Automated Bot Turn Loop
  useEffect(() => {
    if (phase !== 'playing' || seats.length === 0 || !topDiscard) return;
    const activeSeat = seats[turnIndex];
    if (!activeSeat || !activeSeat.isBot) return;

    botTimerRef.current = window.setTimeout(() => {
      const nextIdx = getNextSeatIndex(turnIndex, direction, seats.length, 1);
      const nextCount = seats[nextIdx]?.hand.length ?? 7;
      const chosen = chooseBotCard(activeSeat.hand, topDiscard, activeColor, nextCount);

      if (chosen) {
        const wildColor =
          chosen.kind === 'wild'
            ? chooseBestColorForHand(activeSeat.hand.filter((c) => c.id !== chosen.id))
            : undefined;
        commitCardPlay(turnIndex, chosen, wildColor);
      } else {
        // Bot has no legal move -> draws 1 card; plays immediately if playable, else passes
        const res = drawFromDeck(drawPile, discardPile, 1);
        if (res.drawn.length === 0) {
          setTurnIndex(nextIdx);
          setStatusMessage(`${activeSeat.name} pas geçti.`);
          return;
        }
        const drawnCard = res.drawn[0];
        soundFX.cardDraw();
        const nextHand = [...activeSeat.hand, drawnCard];

        if (canPlayCard(drawnCard, topDiscard, activeColor)) {
          // Update piles first and immediately play drawn card
          const updatedSeats = seats.map((s, i) =>
            i === turnIndex ? { ...s, hand: nextHand, saidLastCard: false } : s
          );
          setSeats(updatedSeats);
          setDrawPile(res.nextDrawPile);
          setDiscardPile(res.nextDiscardPile);
          // Let next effect tick cleanly play it or play directly:
          // Actually simpler & avoids race: directly pass after draw if not playing, or update hand and stay on bot turn briefly!
          setStatusMessage(`${activeSeat.name} kart çekti ve hemen oynuyor...`);
        } else {
          const updatedSeats = seats.map((s, i) =>
            i === turnIndex ? { ...s, hand: nextHand, saidLastCard: false } : s
          );
          setSeats(updatedSeats);
          setDrawPile(res.nextDrawPile);
          setDiscardPile(res.nextDiscardPile);
          setTurnIndex(nextIdx);
          setStatusMessage(`${activeSeat.name} hamle bulamadı, 1 kart çekti.`);
        }
      }
    }, 760);

    return () => {
      if (botTimerRef.current !== null) {
        window.clearTimeout(botTimerRef.current);
        botTimerRef.current = null;
      }
    };
  }, [phase, seats, turnIndex, topDiscard, activeColor, direction, drawPile, discardPile, commitCardPlay]);

  const opponents = seats.slice(1);
  const canArmLastCard =
    humanSeat !== null && !humanSeat.saidLastCard && humanSeat.hand.length <= 2;

  // ---------------- SETUP SCREEN ----------------
  if (phase === 'setup') {
    return (
      <div className="min-h-[100dvh] bg-[#071817] text-slate-100 flex flex-col overflow-x-hidden">
        <header className="sticky top-0 z-30 bg-[#071817]/90 backdrop-blur-md border-b border-[#183C39]">
          <div className="max-w-5xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-4">
            <button
              type="button"
              onClick={onBackToHub}
              className="min-h-[44px] px-2 -ml-2 flex items-center gap-2 text-sm font-medium text-teal-200 hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Party Box</span>
            </button>
            <span className="font-display font-bold text-base tracking-tight text-white whitespace-nowrap shrink-0">
              Renk Kapışması
            </span>
            <button
              type="button"
              onClick={onToggleMute}
              aria-label={muted ? 'Sesi aç' : 'Sesi kapat'}
              className="min-h-[44px] min-w-[44px] flex items-center justify-center text-teal-200 hover:text-white cursor-pointer"
            >
              {muted ? <VolumeX className="w-5 h-5" /> : <Volume2 className="w-5 h-5" />}
            </button>
          </div>
        </header>

        <main className="flex-1 max-w-5xl w-full mx-auto px-4 sm:px-6 py-6 sm:py-10">
          <div className="grid lg:grid-cols-12 gap-6 lg:gap-8 items-start">
            <div className="lg:col-span-5 space-y-5">
              <div>
                <p className="text-xs font-medium text-teal-300/90">
                  2–6 Koltuk · 1 Oyuncu &amp; Botlar · Yerel Önizleme
                </p>
                <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-white mt-1.5">
                  Renk Kapışması
                </h1>
                <p className="text-sm sm:text-base text-slate-300 mt-2.5 leading-relaxed">
                  Aynı renk, sayı ya da sembolle eşleşen kartı oyna; elinde hamle yoksa desteden
                  kart çek. Yön Değiştir, Sıra Atlat, +2 ve Renk Seç joker kartlarıyla masanın
                  ritmini çevir ve elini ilk bitiren ol!
                </p>
              </div>

              <div className="rounded-2xl border border-[#1B423F] bg-[#0C2422] p-4 space-y-3 text-sm text-slate-300">
                <div className="font-semibold text-white">4 Özgün Renk &amp; Simge</div>
                <div className="grid grid-cols-2 gap-2.5 text-xs">
                  {SUIT_LIST.map((suit) => {
                    const m = SUIT_META[suit];
                    return (
                      <div
                        key={suit}
                        className="flex items-center gap-2 rounded-xl px-3 py-2 border border-white/10"
                        style={{ backgroundColor: 'rgba(6, 20, 19, 0.7)' }}
                      >
                        <span
                          className="w-6 h-6 rounded-lg flex items-center justify-center text-white shrink-0"
                          style={{ backgroundColor: m.bgFrom }}
                        >
                          <SuitEmblem suit={suit} className="w-3.5 h-3.5" />
                        </span>
                        <div>
                          <div className="font-semibold text-white">{m.label}</div>
                          <div className="text-[11px] text-slate-400">{m.emblemName}</div>
                        </div>
                      </div>
                    );
                  })}
                </div>
                <ul className="space-y-1.5 text-xs text-slate-300 pt-1 leading-relaxed">
                  <li>• Tek kart kalınca “Son Kart!” çağrısını yap; unutursan +2 ceza kartı gelir.</li>
                  <li>• Rakiplerin elleri gizlidir, yalnızca kalan kart sayıları görünür.</li>
                </ul>
              </div>
            </div>

            <div className="lg:col-span-7 space-y-4">
              <div className="rounded-2xl border border-[#1E4743] bg-[#0D2725] p-4 sm:p-5 space-y-5">
                <div>
                  <label htmlFor="renk-human-name" className="block text-sm font-semibold text-white mb-2">
                    Oyuncu Adın
                  </label>
                  <input
                    id="renk-human-name"
                    type="text"
                    maxLength={14}
                    value={humanName}
                    onChange={(e) => setHumanName(e.target.value)}
                    placeholder="Sen"
                    className="w-full min-h-[46px] rounded-xl bg-[#071817] border border-[#22504B] focus:border-teal-300 px-3.5 text-sm font-medium text-white outline-none"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between mb-2.5">
                    <span className="flex items-center gap-2 text-sm font-semibold text-white">
                      <Users className="w-4 h-4 text-teal-300" aria-hidden="true" />
                      <span>Koltuk Sayısı ({seatCount} kişi)</span>
                    </span>
                    <span className="text-xs text-teal-200/80">
                      1 İnsan · {seatCount - 1} Bot
                    </span>
                  </div>
                  <div className="grid grid-cols-5 gap-2">
                    {[2, 3, 4, 5, 6].map((n) => {
                      const active = seatCount === n;
                      return (
                        <button
                          key={n}
                          type="button"
                          onClick={() => setSeatCount(n)}
                          className={`min-h-[48px] rounded-xl border font-display font-bold text-base transition-colors cursor-pointer ${
                            active
                              ? 'bg-teal-400/20 border-teal-300 text-white'
                              : 'bg-[#071817] border-[#214B47] text-slate-300 hover:border-teal-400/50'
                          }`}
                        >
                          {n}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="pt-2 border-t border-[#1C423E]">
                  <div className="text-xs text-slate-400 mb-2">Masa Koltukları</div>
                  <div className="flex flex-wrap gap-2 text-xs text-teal-100">
                    <span className="font-semibold text-white">{humanName.trim() || 'Sen'}</span>
                    {BOT_NAMES.slice(0, seatCount - 1).map((bot) => (
                      <React.Fragment key={bot}>
                        <span className="text-teal-500/70" aria-hidden="true">·</span>
                        <span>{bot}</span>
                      </React.Fragment>
                    ))}
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={startNewGame}
                className="w-full min-h-[52px] rounded-2xl bg-[#E8C476] hover:bg-[#F3D591] active:scale-[0.99] text-[#091817] font-display font-bold text-base tracking-tight transition-all flex items-center justify-center gap-2 shadow-lg shadow-black/45 cursor-pointer"
              >
                <Play className="w-5 h-5 fill-current" />
                <span>Masaya Otur ve Dağıt</span>
              </button>
            </div>
          </div>
        </main>
      </div>
    );
  }

  // ---------------- ACTIVE PLAY TABLE ----------------
  const activeMeta = SUIT_META[activeColor];
  const activeSeatObj = seats[turnIndex];

  return (
    <div
      className="h-[100dvh] w-full text-slate-100 flex flex-col overflow-hidden select-none"
      style={{
        background:
          'radial-gradient(ellipse at 50% 35%, #123936 0%, #0A2422 55%, #061514 100%)',
      }}
    >
      {/* Compact Top Bar */}
      <header className="shrink-0 bg-[#071817]/90 backdrop-blur-md border-b border-white/10 px-3 sm:px-5 h-13 flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={returnToSetup}
          aria-label="Kuruluma dön"
          className="min-h-[40px] px-1.5 -ml-1.5 flex items-center gap-1.5 text-xs sm:text-sm font-medium text-teal-200 hover:text-white whitespace-nowrap shrink-0 cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          <span className="hidden sm:inline">Ayarlar</span>
        </button>

        {/* Active Suit + Direction Indicator */}
        <div className="flex items-center gap-2.5 sm:gap-4 text-xs sm:text-sm min-w-0">
          <div className="flex items-center gap-1.5 whitespace-nowrap">
            <span
              className="w-5 h-5 rounded-md flex items-center justify-center text-white shrink-0"
              style={{ backgroundColor: activeMeta.bgFrom }}
            >
              <SuitEmblem suit={activeColor} className="w-3 h-3" />
            </span>
            <span className="font-semibold text-white">{activeMeta.label}</span>
          </div>
          <span className="text-teal-500/60" aria-hidden="true">·</span>
          <div className="flex items-center gap-1 text-teal-200 whitespace-nowrap">
            {direction === 1 ? (
              <RotateCw className="w-3.5 h-3.5" aria-hidden="true" />
            ) : (
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
            )}
            <span className="hidden sm:inline">{direction === 1 ? 'Saat Yönü' : 'Ters Yön'}</span>
          </div>
        </div>

        <button
          type="button"
          onClick={onToggleMute}
          aria-label={muted ? 'Sesi aç' : 'Sesi kapat'}
          className="min-h-[40px] min-w-[40px] flex items-center justify-center text-teal-200 hover:text-white cursor-pointer"
        >
          {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
        </button>
      </header>

      {/* Opponents Bar (Faces strictly hidden — only card counts shown!) */}
      <section
        aria-label="Rakipler"
        className="shrink-0 max-w-4xl w-full mx-auto px-2.5 sm:px-5 pt-2.5 pb-1"
      >
        <div className="grid grid-cols-2 sm:flex sm:flex-wrap sm:justify-center gap-2">
          {opponents.map((bot, idx) => {
            const seatIdx = idx + 1;
            const isBotTurn = turnIndex === seatIdx && phase === 'playing';
            return (
              <div
                key={bot.id}
                className={`rounded-xl border px-2.5 py-1.5 flex items-center justify-between gap-2 transition-all sm:min-w-[144px] ${
                  isBotTurn
                    ? 'bg-[#154541] border-[#E8C476] shadow-md shadow-black/30'
                    : 'bg-[#081C1B]/80 border-white/10'
                }`}
              >
                <div className="min-w-0">
                  <div className="text-xs font-bold text-white truncate">{bot.name}</div>
                  <div className="text-[11px] font-mono tabular-nums text-teal-200/85">
                    {bot.hand.length} kart
                    {bot.hand.length === 1 && (
                      <span className="text-[#F8D99A] font-sans font-bold ml-1">· Son Kart!</span>
                    )}
                  </div>
                </div>
                {/* Tiny stacked card backs representing hidden hand */}
                <div className="flex items-center -space-x-2 shrink-0" aria-hidden="true">
                  {Array.from({ length: Math.min(4, bot.hand.length) }).map((_, k) => (
                    <span
                      key={k}
                      className="w-3.5 h-5 rounded-[3px] bg-[#16262A] border border-[#E8C476]/55 inline-block shadow-sm"
                    />
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Center Felt Play Area: Draw Deck + Discard Pile + Turn Banner */}
      <main
        ref={tableAreaRef}
        className="flex-1 min-h-0 flex flex-col items-center justify-center px-3 relative"
      >
        <div className="flex items-center justify-center gap-5 sm:gap-9">
          {/* Draw Deck (neutral — never spoils whether hand has a match) */}
          <button
            type="button"
            onClick={handleHumanDraw}
            disabled={!isHumanTurn || drewThisTurnCardId !== null}
            aria-label={`Desteden kart çek (${drawPile.length} kart)`}
            className="relative w-[84px] h-[124px] sm:w-[98px] sm:h-[144px] rounded-2xl border-2 border-[#E8C476]/50 hover:border-[#E8C476]/85 shadow-lg shadow-black/45 flex flex-col items-center justify-center gap-1.5 transition-all cursor-pointer disabled:cursor-default"
            style={{
              background:
                'linear-gradient(155deg, #172B30 0%, #0D1A1D 55%, #16292E 100%)',
            }}
          >
            <div className="w-[72px] h-[112px] sm:w-[86px] sm:h-[132px] rounded-xl border border-[#E8C476]/30 flex flex-col items-center justify-center gap-1.5">
              <Layers className="w-6 h-6 text-[#E8C476]" aria-hidden="true" />
              <span className="font-mono tabular-nums font-bold text-sm text-white">
                {drawPile.length}
              </span>
              <span className="text-[10px] font-semibold text-teal-200/80">Kart Çek</span>
            </div>
          </button>

          {/* Discard Pile Drop Zone */}
          <div className="relative">
            {dragCard?.moved && (
              <div
                className={`absolute -inset-2.5 rounded-3xl border-2 border-dashed transition-all pointer-events-none z-10 flex items-end justify-center pb-1 ${
                  dragCard.overTable
                    ? 'border-[#E8C476] bg-[#E8C476]/12 scale-[1.03]'
                    : 'border-white/30 bg-white/4'
                }`}
                aria-hidden="true"
              />
            )}
            {discardPile.length > 1 && (
              <div
                className="absolute inset-0 rounded-2xl bg-black/25 border border-white/15 -rotate-6 scale-[0.96] pointer-events-none"
                aria-hidden="true"
              />
            )}
            {topDiscard && (
              <TactileCard key={topDiscard.id} card={topDiscard} animateIn />
            )}
          </div>
        </div>

        {/* Turn & Action Feedback Line */}
        <div className="mt-4 max-w-md w-full text-center px-3 py-2 rounded-xl bg-[#071817]/80 border border-white/10">
          <div className="text-[11px] font-semibold text-[#E8C476]">
            {activeSeatObj
              ? activeSeatObj.isBot
                ? `Sıra ${activeSeatObj.name}'de...`
                : 'Sıra Sende'
              : ''}
          </div>
          <p className="text-xs sm:text-sm text-slate-200 mt-0.5 leading-snug">{statusMessage}</p>
        </div>

        {/* Wild Color Picker Overlay */}
        {phase === 'choose_color' && (
          <div className="absolute inset-0 bg-[#04100F]/85 backdrop-blur-sm flex items-center justify-center p-4 z-30">
            <div className="w-full max-w-xs rounded-2xl border border-[#E8C476]/45 bg-[#0A2220] p-5 space-y-4 animate-pop-in">
              <div className="text-center">
                <Sparkles className="w-6 h-6 text-[#E8C476] mx-auto mb-1" aria-hidden="true" />
                <h2 className="text-xl font-extrabold text-white">Yeni Rengi Seç</h2>
                <p className="text-xs text-teal-200/80 mt-0.5">
                  Sıradaki oyuncu bu renkten devam edecek.
                </p>
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                {SUIT_LIST.map((suit) => {
                  const m = SUIT_META[suit];
                  return (
                    <button
                      key={suit}
                      type="button"
                      onClick={() => handleChooseWildColor(suit)}
                      className="min-h-[64px] rounded-xl p-3 flex flex-col items-center justify-center gap-1 text-white font-display font-bold text-sm transition-transform active:scale-95 cursor-pointer border"
                      style={{
                        background: `linear-gradient(155deg, ${m.bgFrom} 0%, ${m.bgTo} 100%)`,
                        borderColor: m.border,
                      }}
                    >
                      <SuitEmblem suit={suit} className="w-5 h-5" />
                      <span>{m.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* Final Victory & Rematch Modal */}
        {phase === 'finished' && (
          <div className="absolute inset-0 bg-[#04100F]/88 backdrop-blur-sm flex items-center justify-center p-4 z-30">
            <div className="w-full max-w-sm rounded-2xl border border-[#E8C476]/50 bg-[#0A2220] p-5 space-y-4 animate-pop-in">
              <div className="text-center space-y-1.5">
                <div className="w-12 h-12 rounded-2xl bg-[#E8C476]/20 text-[#E8C476] mx-auto flex items-center justify-center">
                  <Trophy className="w-6 h-6" />
                </div>
                <h2 className="text-2xl font-extrabold text-white">
                  {winnerId === 'human'
                    ? 'Eli Kazandın!'
                    : `${seats.find((s) => s.id === winnerId)?.name ?? 'Rakip'} Kazandı!`}
                </h2>
                <p className="text-xs text-teal-200/80">
                  Elini ilk sıfırlayan oyuncu masayı aldı.
                </p>
              </div>

              <div className="bg-[#061615] rounded-xl border border-white/10 divide-y divide-white/8">
                {[...seats]
                  .sort((a, b) => a.hand.length - b.hand.length)
                  .map((seat, idx) => (
                    <div
                      key={seat.id}
                      className="flex items-center justify-between px-3 py-2 text-xs"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="font-mono tabular-nums font-bold text-[#E8C476]">
                          #{idx + 1}
                        </span>
                        <span className="font-semibold text-white truncate">{seat.name}</span>
                      </div>
                      <div className="font-mono tabular-nums text-teal-200/85 shrink-0">
                        {seat.hand.length === 0
                          ? 'Kazanan'
                          : `${seat.hand.length} kart · ${calculateHandPoints(seat.hand)} p`}
                      </div>
                    </div>
                  ))}
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={startNewGame}
                  className="min-h-[48px] rounded-xl bg-[#E8C476] hover:bg-[#F3D591] text-[#091817] font-display font-bold text-sm flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <RotateCcw className="w-4 h-4" />
                  <span>Rövanş</span>
                </button>
                <button
                  type="button"
                  onClick={returnToSetup}
                  className="min-h-[48px] rounded-xl border border-white/15 bg-white/6 hover:bg-white/12 text-white font-semibold text-sm cursor-pointer"
                >
                  Masa Ayarları
                </button>
              </div>
            </div>
          </div>
        )}
      </main>

      {/* Human Player Dock: Ergonomic Thumb Controls + Playable Hand */}
      <footer className="shrink-0 bg-[#061615]/95 border-t border-white/10 pt-2.5 pb-safe">
        <div className="max-w-4xl mx-auto px-3 space-y-2.5">
          {/* Action Strip above Hand */}
          <div className="flex items-center justify-between gap-2">
            <div className="text-xs text-teal-100/90 font-medium truncate">
              {humanSeat?.name} ·{' '}
              <span className="font-mono tabular-nums">{humanSeat?.hand.length ?? 0} kart</span>
              {humanSeat?.saidLastCard && (
                <span className="text-[#E8C476] font-bold ml-1.5">· Son Kart!</span>
              )}
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {(canArmLastCard || lastShoutUrgent) && (
                <button
                  type="button"
                  onClick={handleShoutLastCard}
                  className="min-h-[44px] px-3.5 rounded-xl bg-[#E8C476] hover:bg-[#F4D896] text-[#091817] font-display font-extrabold text-xs sm:text-sm flex items-center gap-1.5 shadow-md cursor-pointer whitespace-nowrap"
                >
                  <BellRing className="w-4 h-4" />
                  <span>Son Kart!</span>
                </button>
              )}

              {isHumanTurn && !drewThisTurnCardId && (
                <button
                  type="button"
                  onClick={handleHumanDraw}
                  className="min-h-[44px] px-3.5 rounded-xl border border-teal-400/35 bg-[#10302E] text-teal-100 hover:bg-[#17413E] text-xs sm:text-sm font-bold transition-colors whitespace-nowrap cursor-pointer"
                >
                  Kart Çek
                </button>
              )}

              {isHumanTurn && drewThisTurnCardId && (
                <button
                  type="button"
                  onClick={handleHumanPassAfterDraw}
                  className="min-h-[44px] px-3.5 rounded-xl border border-teal-400/40 bg-[#10302E] text-teal-100 hover:bg-[#17413E] text-xs sm:text-sm font-bold whitespace-nowrap cursor-pointer"
                >
                  Pas Geç
                </button>
              )}
            </div>
          </div>

          {/* Wrapped Draggable Hand (zero playability hints, zero horizontal overflow on 320px phones!) */}
          <div className="flex flex-wrap items-end justify-center gap-1.5 sm:gap-2 max-h-[146px] sm:max-h-[168px] overflow-y-auto pt-2 pb-1 px-0.5">
            {humanSeat?.hand.map((card) => (
              <TactileCard
                key={card.id}
                card={card}
                compact
                interactive={isHumanTurn}
                dragging={dragCard?.moved === true && dragCard.card.id === card.id}
                rejected={rejectedCardId === card.id}
                onPointerDown={(e) => handleCardPointerDown(card, e)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    attemptPlayCard(card);
                  }
                }}
              />
            ))}
          </div>
        </div>
      </footer>

      {/* Floating Dragged Card Preview (centered identically to table drop hit-point) */}
      {dragCard?.moved && (
        <div
          className="fixed pointer-events-none z-50 -translate-x-1/2 -translate-y-1/2 scale-105 -rotate-2 drop-shadow-[0_18px_24px_rgba(0,0,0,0.65)]"
          style={{ left: dragCard.x, top: dragCard.y }}
          aria-hidden="true"
        >
          <TactileCard card={dragCard.card} compact />
        </div>
      )}
    </div>
  );
};
