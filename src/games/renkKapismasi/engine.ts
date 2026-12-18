export type SuitColor = 'mercan' | 'safir' | 'zumrut' | 'kehribar';
export type CardKind = 'number' | 'skip' | 'reverse' | 'draw2' | 'wild';

export interface RenkCardData {
  id: string;
  color: SuitColor | null; // null only for wild ('Renk Seç')
  kind: CardKind;
  value?: number; // 0..9 for number cards
}

export interface RenkSeat {
  id: string;
  name: string;
  isBot: boolean;
  hand: RenkCardData[];
  saidLastCard: boolean;
}

export interface SuitMeta {
  id: SuitColor;
  label: string;
  emblemName: string;
  bgFrom: string;
  bgTo: string;
  border: string;
  accent: string;
  textOnCard: string;
}

export const SUIT_LIST: SuitColor[] = ['mercan', 'safir', 'zumrut', 'kehribar'];

export const SUIT_META: Record<SuitColor, SuitMeta> = {
  mercan: {
    id: 'mercan',
    label: 'Mercan',
    emblemName: 'Yıldız',
    bgFrom: '#D93B54',
    bgTo: '#9E1F34',
    border: '#F7B4BE',
    accent: '#FFE4E8',
    textOnCard: '#FFF7F8',
  },
  safir: {
    id: 'safir',
    label: 'Safir',
    emblemName: 'Damla',
    bgFrom: '#2B6DE0',
    bgTo: '#19459E',
    border: '#AECAF8',
    accent: '#E0ECFF',
    textOnCard: '#F5F9FF',
  },
  zumrut: {
    id: 'zumrut',
    label: 'Zümrüt',
    emblemName: 'Yaprak',
    bgFrom: '#17966B',
    bgTo: '#0D6145',
    border: '#9BE3C9',
    accent: '#DCFCE7',
    textOnCard: '#F2FFF9',
  },
  kehribar: {
    id: 'kehribar',
    label: 'Kehribar',
    emblemName: 'Hilal',
    bgFrom: '#D98E1E',
    bgTo: '#9C5E0B',
    border: '#F8D99A',
    accent: '#FEF3C7',
    textOnCard: '#FFFBEB',
  },
};

export const BOT_NAMES = ['Bot Ada', 'Bot Bora', 'Bot Cem', 'Bot Duru', 'Bot Eren'];

let cardSeq = 1;
function makeCard(color: SuitColor | null, kind: CardKind, value?: number): RenkCardData {
  return {
    id: `rk-${cardSeq++}-${Math.random().toString(36).slice(2, 6)}`,
    color,
    kind,
    value,
  };
}

export function shuffleArray<T>(items: T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export function createRenkDeck(): RenkCardData[] {
  const deck: RenkCardData[] = [];

  for (const suit of SUIT_LIST) {
    // One 0, two each of 1..9
    deck.push(makeCard(suit, 'number', 0));
    for (let n = 1; n <= 9; n++) {
      deck.push(makeCard(suit, 'number', n));
      deck.push(makeCard(suit, 'number', n));
    }
    // Two each of Skip, Reverse, Draw +2
    for (let k = 0; k < 2; k++) {
      deck.push(makeCard(suit, 'skip'));
      deck.push(makeCard(suit, 'reverse'));
      deck.push(makeCard(suit, 'draw2'));
    }
  }

  // Six Color-Choice Wild Joker cards
  for (let w = 0; w < 6; w++) {
    deck.push(makeCard(null, 'wild'));
  }

  return shuffleArray(deck);
}

export function canPlayCard(
  card: RenkCardData,
  topDiscard: RenkCardData,
  activeColor: SuitColor
): boolean {
  if (card.kind === 'wild') return true;
  if (card.color === activeColor) return true;
  if (card.kind === 'number' && topDiscard.kind === 'number' && card.value === topDiscard.value) {
    return true;
  }
  if (card.kind !== 'number' && card.kind === topDiscard.kind) {
    return true;
  }
  return false;
}

export function getCardLabel(card: RenkCardData): string {
  if (card.kind === 'wild') return 'Renk Seç';
  const suitName = card.color ? SUIT_META[card.color].label : '';
  if (card.kind === 'number') return `${suitName} ${card.value}`;
  if (card.kind === 'skip') return `${suitName} Sıra Atlat`;
  if (card.kind === 'reverse') return `${suitName} Yön Değiştir`;
  return `${suitName} +2`;
}

export function getNextSeatIndex(
  current: number,
  direction: 1 | -1,
  seatCount: number,
  steps = 1
): number {
  return (((current + direction * steps) % seatCount) + seatCount) % seatCount;
}

export function drawFromDeck(
  drawPile: RenkCardData[],
  discardPile: RenkCardData[],
  count: number
): {
  drawn: RenkCardData[];
  nextDrawPile: RenkCardData[];
  nextDiscardPile: RenkCardData[];
} {
  let dPile = [...drawPile];
  let discPile = [...discardPile];
  const drawn: RenkCardData[] = [];

  for (let i = 0; i < count; i++) {
    if (dPile.length === 0 && discPile.length > 1) {
      const top = discPile[discPile.length - 1];
      const recyclable = discPile.slice(0, -1);
      dPile = shuffleArray(recyclable);
      discPile = [top];
    }
    const popped = dPile.pop();
    if (!popped) break;
    drawn.push(popped);
  }

  return { drawn, nextDrawPile: dPile, nextDiscardPile: discPile };
}

export function sortHandForDisplay(hand: RenkCardData[]): RenkCardData[] {
  const colorOrder: Record<string, number> = {
    mercan: 0,
    safir: 1,
    zumrut: 2,
    kehribar: 3,
    wild: 4,
  };
  const kindOrder: Record<CardKind, number> = {
    number: 0,
    skip: 1,
    reverse: 2,
    draw2: 3,
    wild: 4,
  };
  return [...hand].sort((a, b) => {
    const ca = colorOrder[a.color ?? 'wild'];
    const cb = colorOrder[b.color ?? 'wild'];
    if (ca !== cb) return ca - cb;
    if (kindOrder[a.kind] !== kindOrder[b.kind]) return kindOrder[a.kind] - kindOrder[b.kind];
    return (a.value ?? 0) - (b.value ?? 0);
  });
}

export function chooseBestColorForHand(hand: RenkCardData[]): SuitColor {
  const counts: Record<SuitColor, number> = {
    mercan: 0,
    safir: 0,
    zumrut: 0,
    kehribar: 0,
  };
  for (const c of hand) {
    if (c.color) counts[c.color] += 1;
  }
  let best: SuitColor = 'mercan';
  let max = -1;
  for (const suit of SUIT_LIST) {
    if (counts[suit] > max) {
      max = counts[suit];
      best = suit;
    }
  }
  return best;
}

export function chooseBotCard(
  hand: RenkCardData[],
  topDiscard: RenkCardData,
  activeColor: SuitColor,
  nextSeatCardCount: number
): RenkCardData | null {
  const playable = hand.filter((c) => canPlayCard(c, topDiscard, activeColor));
  if (playable.length === 0) return null;

  const nonWild = playable.filter((c) => c.kind !== 'wild');
  const pool = nonWild.length > 0 ? nonWild : playable;

  // If the next opponent is close to winning, prioritize Draw +2 or Skip
  if (nextSeatCardCount <= 2) {
    const attack = pool.find((c) => c.kind === 'draw2' || c.kind === 'skip' || c.kind === 'reverse');
    if (attack) return attack;
  }

  // Prefer higher-value cards or action cards matching the bot's abundant color
  const preferredSuit = chooseBestColorForHand(hand);
  const scored = pool.map((card) => {
    let score = 0;
    if (card.color === preferredSuit) score += 12;
    if (card.kind === 'draw2') score += 9;
    if (card.kind === 'skip' || card.kind === 'reverse') score += 7;
    if (card.kind === 'number') score += card.value ?? 0;
    return { card, score };
  });
  scored.sort((a, b) => b.score - a.score);
  return scored[0].card;
}

export function calculateHandPoints(hand: RenkCardData[]): number {
  let sum = 0;
  for (const c of hand) {
    if (c.kind === 'number') sum += c.value ?? 0;
    else if (c.kind === 'wild') sum += 40;
    else sum += 20;
  }
  return sum;
}
