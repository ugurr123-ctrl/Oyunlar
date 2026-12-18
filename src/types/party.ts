export type ActiveView = 'hub' | 'blok-ekibi' | 'kule-kapismasi' | 'renk-kapismasi' | 'domino';

export interface Player {
  id: string;
  name: string;
  color: string;
}

export const PLAYER_COLORS = [
  '#38BDF8', // Sky
  '#F59E0B', // Amber
  '#34D399', // Emerald
  '#FB7185', // Rose
  '#A78BFA', // Violet
  '#2DD4BF', // Teal
  '#FB923C', // Orange
  '#E879F9', // Fuchsia
];

export const DEFAULT_PLAYER_NAMES = [
  'Deniz',
  'Ece',
  'Kerem',
  'Selin',
  'Mert',
  'Zeynep',
  'Can',
  'Elif',
];

export function createDefaultPlayers(count = 4): Player[] {
  const safeCount = Math.max(2, Math.min(8, count));
  return Array.from({ length: safeCount }, (_, idx) => ({
    id: `p-${idx + 1}`,
    name: DEFAULT_PLAYER_NAMES[idx] ?? `Oyuncu ${idx + 1}`,
    color: PLAYER_COLORS[idx % PLAYER_COLORS.length],
  }));
}
