import React from 'react';
import { Minus, Plus, Users } from 'lucide-react';
import { DEFAULT_PLAYER_NAMES, PLAYER_COLORS, Player } from '../types/party';

interface PlayerRosterEditorProps {
  players: Player[];
  onChange: (next: Player[]) => void;
  variant: 'blueprint' | 'workshop';
  roleLabel: string;
}

export const PlayerRosterEditor: React.FC<PlayerRosterEditorProps> = ({
  players,
  onChange,
  variant,
  roleLabel,
}) => {
  const isBlueprint = variant === 'blueprint';

  const handleCountChange = (delta: number) => {
    const nextCount = Math.max(2, Math.min(8, players.length + delta));
    if (nextCount === players.length) return;
    if (nextCount < players.length) {
      onChange(players.slice(0, nextCount));
    } else {
      const added: Player[] = [];
      for (let i = players.length; i < nextCount; i++) {
        added.push({
          id: `p-${i + 1}-${Date.now()}`,
          name: DEFAULT_PLAYER_NAMES[i] ?? `Oyuncu ${i + 1}`,
          color: PLAYER_COLORS[i % PLAYER_COLORS.length],
        });
      }
      onChange([...players, ...added]);
    }
  };

  const handleNameChange = (id: string, name: string) => {
    onChange(players.map((p) => (p.id === id ? { ...p, name } : p)));
  };

  const surfaceCls = isBlueprint
    ? 'bg-[#10223A]/80 border-[#27466D]'
    : 'bg-[#261D18]/85 border-[#4A382C]';
  const btnCls = isBlueprint
    ? 'bg-[#163052] hover:bg-[#1E3F6B] border-[#2B4E7A] text-sky-100 disabled:opacity-35'
    : 'bg-[#34261E] hover:bg-[#443227] border-[#574133] text-amber-100 disabled:opacity-35';

  return (
    <div className={`rounded-2xl border p-4 sm:p-5 ${surfaceCls}`}>
      <div className="flex items-center justify-between gap-4 mb-4">
        <div>
          <div className="flex items-center gap-2 text-sm font-semibold text-white">
            <Users className="w-4 h-4 opacity-80" aria-hidden="true" />
            <span>Oyuncular ({players.length} kişi)</span>
          </div>
          <p className="text-xs text-slate-400 mt-0.5">{roleLabel}</p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => handleCountChange(-1)}
            disabled={players.length <= 2}
            aria-label="Oyuncu sayısını azalt"
            className={`min-h-[44px] min-w-[44px] rounded-xl border flex items-center justify-center transition-colors cursor-pointer ${btnCls}`}
          >
            <Minus className="w-4 h-4" />
          </button>
          <span className="font-mono tabular-nums text-base font-bold w-6 text-center text-white">
            {players.length}
          </span>
          <button
            type="button"
            onClick={() => handleCountChange(1)}
            disabled={players.length >= 8}
            aria-label="Oyuncu sayısını artır"
            className={`min-h-[44px] min-w-[44px] rounded-xl border flex items-center justify-center transition-colors cursor-pointer ${btnCls}`}
          >
            <Plus className="w-4 h-4" />
          </button>
        </div>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
        {players.map((player, index) => (
          <label
            key={player.id}
            className="flex items-center gap-2 min-h-[44px] rounded-xl px-2.5 border transition-colors focus-within:ring-2 focus-within:ring-white/20 cursor-text"
            style={{
              backgroundColor: isBlueprint ? 'rgba(10, 22, 38, 0.85)' : 'rgba(23, 17, 14, 0.85)',
              borderColor: isBlueprint ? '#213B5E' : '#3F3026',
            }}
          >
            <span
              className="w-3 h-3 rounded-sm shrink-0"
              style={{ backgroundColor: player.color }}
              aria-hidden="true"
            />
            <span className="sr-only">{index + 1}. oyuncu adı</span>
            <input
              type="text"
              value={player.name}
              maxLength={14}
              onChange={(e) => handleNameChange(player.id, e.target.value)}
              placeholder={`Oyuncu ${index + 1}`}
              className={`w-full bg-transparent text-sm font-medium outline-none truncate ${
                isBlueprint ? 'text-slate-100 placeholder:text-slate-500' : 'text-stone-100 placeholder:text-stone-500'
              }`}
            />
          </label>
        ))}
      </div>
    </div>
  );
};
