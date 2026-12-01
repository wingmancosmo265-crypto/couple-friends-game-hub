import { useState } from 'react';
import { ArrowLeft, Play, Plus, Smartphone, Trash2, Users } from 'lucide-react';
import { getModeTheme } from '../../components/ThemeHelpers';
import { AVATAR_OPTIONS } from '../../data/prompts';
import { sfx } from '../../lib/sound';
import type { GroupMode } from '../../types';
import type { HubGameMeta, HubPlayer } from '../types';
import { hubCategoryToGroupMode } from './PassPlayGate';

interface PassPlaySetupProps {
  /** Optional target game; when null, sets up a reusable Pass & Play crew for all 26 games. */
  game: HubGameMeta | null;
  activeMode: GroupMode;
  defaultPlayerName: string;
  defaultPlayerAvatar: string;
  profileId: string;
  initialPlayers?: HubPlayer[];
  onBack: () => void;
  onStart: (players: HubPlayer[]) => void;
}

export function PassPlaySetup({
  game,
  activeMode,
  defaultPlayerName,
  defaultPlayerAvatar,
  profileId,
  initialPlayers,
  onBack,
  onStart,
}: PassPlaySetupProps) {
  const modeForTheme: GroupMode = game ? hubCategoryToGroupMode(game.category) : activeMode;
  const theme = getModeTheme(modeForTheme);

  const minPlayers = game ? game.minPlayers : 2;
  const maxPlayers = game ? game.maxPlayers : 8;
  const isCouplesContext = game ? game.category === 'couples' : activeMode === 'couples';

  const buildInitialPlayers = (): Array<{ id: string; name: string; avatar: string }> => {
    if (initialPlayers && initialPlayers.length >= 2) {
      return initialPlayers.slice(0, maxPlayers).map((p) => ({
        id: p.id,
        name: p.name,
        avatar: p.avatar,
      }));
    }
    const count = Math.max(minPlayers, 2);
    const list: Array<{ id: string; name: string; avatar: string }> = [
      {
        id: 'pp-1',
        name:
          defaultPlayerName === 'Player'
            ? isCouplesContext
              ? 'Partner 1'
              : 'Player 1'
            : defaultPlayerName,
        avatar: defaultPlayerAvatar || AVATAR_OPTIONS[0],
      },
    ];
    for (let i = 1; i < count; i++) {
      list.push({
        id: `pp-${i + 1}`,
        name: isCouplesContext ? 'Partner 2' : `Player ${i + 1}`,
        avatar: AVATAR_OPTIONS[(i * 2 + 1) % AVATAR_OPTIONS.length],
      });
    }
    return list;
  };

  const [players, setPlayers] = useState(buildInitialPlayers);
  const [newName, setNewName] = useState('');

  const canAdd = players.length < maxPlayers;
  const canStart = players.length >= minPlayers;

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canAdd) return;
    sfx.join();
    const nextIdx = players.length + 1;
    setPlayers((prev) => [
      ...prev,
      {
        id: `pp-${Date.now().toString(36)}-${nextIdx}`,
        name: newName.trim() || `Player ${nextIdx}`,
        avatar: AVATAR_OPTIONS[(nextIdx * 3) % AVATAR_OPTIONS.length],
      },
    ]);
    setNewName('');
  };

  const handleStart = () => {
    if (!canStart) return;
    sfx.join();
    const now = Date.now();
    const formatted: HubPlayer[] = players.map((p, idx) => ({
      id: p.id,
      profileId: idx === 0 ? profileId : `local-${p.id}`,
      name: p.name.trim() || `Player ${idx + 1}`,
      avatar: p.avatar,
      score: 0,
      isHost: idx === 0,
      status: 'online',
      lastSeenAt: now,
      joinedAt: now + idx,
    }));
    onStart(formatted);
  };

  const isEditingCrew = Boolean(initialPlayers && initialPlayers.length > 0 && !game);

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      <div className="flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={() => {
            sfx.click();
            onBack();
          }}
          className={`min-h-[40px] px-3.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 ${theme.secondaryBtn}`}
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back to Games</span>
        </button>
        <span className="text-xs font-semibold text-stone-500 dark:text-slate-400 flex items-center gap-1.5">
          <Smartphone className="w-3.5 h-3.5" />
          <span>Same-Device Pass &amp; Play</span>
        </span>
      </div>

      <div className={`rounded-3xl p-6 sm:p-8 space-y-6 ${theme.surface}`}>
        <div className="space-y-1.5">
          <p className={`text-xs font-semibold uppercase tracking-wider ${theme.accentText}`}>
            {game
              ? `Game #${String(game.number).padStart(2, '0')} · ${game.minPlayers}–${game.maxPlayers} Players`
              : `Pass & Play Crew · 2–8 Players`}
          </p>
          <h2 className="font-display text-2xl sm:text-3xl font-extrabold text-stone-900 dark:text-white">
            {game ? game.title : isEditingCrew ? 'Edit Pass & Play Crew' : 'Set Up Your Pass & Play Crew'}
          </h2>
          <p className="text-sm text-stone-600 dark:text-slate-300">
            {game
              ? `${game.tagline} Your crew stays ready afterward so you can jump straight into any other game.`
              : 'Add everyone playing on this screen once, then jump between any of the 26 games without re-entering names.'}
          </p>
        </div>

        {/* How to play (only when launching a specific game directly) */}
        {game && (
          <div className={`rounded-2xl p-4 space-y-2 ${theme.surfaceSubtle}`}>
            <h3 className="text-xs font-bold uppercase tracking-wider text-stone-700 dark:text-slate-200">
              How to Play
            </h3>
            <ol className="space-y-1 text-sm text-stone-600 dark:text-slate-300 list-decimal list-inside">
              {game.instructions.map((step, i) => (
                <li key={i}>{step}</li>
              ))}
            </ol>
          </div>
        )}

        {/* Player registration */}
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="font-display text-base font-bold flex items-center gap-2 text-stone-900 dark:text-white">
              <Users className={`w-4 h-4 ${theme.accentText}`} />
              <span className="tabular-nums">
                Players ({players.length}/{maxPlayers})
              </span>
            </h3>
            <span className="text-xs text-stone-500 dark:text-slate-400">
              Tap avatar to cycle
            </span>
          </div>

          <div className="space-y-2">
            {players.map((p, idx) => (
              <div key={p.id} className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    sfx.click();
                    const nextIdx = (AVATAR_OPTIONS.indexOf(p.avatar) + 1) % AVATAR_OPTIONS.length;
                    setPlayers((curr) =>
                      curr.map((item) =>
                        item.id === p.id ? { ...item, avatar: AVATAR_OPTIONS[nextIdx] } : item
                      )
                    );
                  }}
                  aria-label={`Change avatar for ${p.name}`}
                  className="min-h-[44px] min-w-[44px] rounded-xl bg-stone-100 dark:bg-slate-800 text-xl flex items-center justify-center cursor-pointer shrink-0 hover:scale-105 transition-transform"
                >
                  {p.avatar}
                </button>
                <input
                  type="text"
                  maxLength={20}
                  value={p.name}
                  onChange={(e) =>
                    setPlayers((curr) =>
                      curr.map((item) =>
                        item.id === p.id ? { ...item, name: e.target.value } : item
                      )
                    )
                  }
                  aria-label={`Player ${idx + 1} name`}
                  placeholder={`Player ${idx + 1}`}
                  className="flex-1 min-h-[44px] px-3.5 rounded-xl text-sm font-medium bg-stone-50 dark:bg-slate-950/60 border border-stone-200 dark:border-slate-700 focus:outline-none focus:ring-2 focus:ring-indigo-500 dark:text-white"
                />
                {players.length > minPlayers && (
                  <button
                    type="button"
                    onClick={() => {
                      sfx.click();
                      setPlayers((curr) => curr.filter((item) => item.id !== p.id));
                    }}
                    aria-label={`Remove ${p.name}`}
                    className="min-h-[44px] min-w-[44px] rounded-xl flex items-center justify-center text-stone-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/50 cursor-pointer shrink-0"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
              </div>
            ))}
          </div>

          {canAdd && (
            <form onSubmit={handleAdd} className="flex items-center gap-2 pt-1">
              <input
                type="text"
                maxLength={20}
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="Add another player name..."
                className="flex-1 min-h-[44px] px-3.5 rounded-xl text-sm bg-stone-50 dark:bg-slate-950/60 border border-stone-200 dark:border-slate-700 focus:outline-none focus:ring-2 focus:ring-indigo-500 dark:text-white"
              />
              <button
                type="submit"
                className={`min-h-[44px] px-4 rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 ${theme.secondaryBtn}`}
              >
                <Plus className="w-4 h-4" />
                <span>Add</span>
              </button>
            </form>
          )}
        </div>

        <button
          type="button"
          disabled={!canStart}
          onClick={handleStart}
          className={`w-full min-h-[50px] px-6 rounded-xl font-semibold text-sm flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 ${theme.primaryBtn}`}
        >
          <Play className="w-4 h-4 fill-current" />
          <span>
            {game
              ? `Start ${game.title} (Pass & Play)`
              : isEditingCrew
              ? 'Save Crew & Return to Games'
              : 'Open All 26 Games with This Crew'}
          </span>
        </button>
      </div>
    </div>
  );
}
