import { Heart, LayoutGrid, LogOut, RotateCcw, Sparkles, Trophy } from 'lucide-react';
import { getModeTheme } from '../../components/ThemeHelpers';
import { sfx } from '../../lib/sound';
import { rankPlayers } from '../engine/scoring';
import type { HubGameMeta, HubGameResultSummary, HubPlayer } from '../types';
import { hubCategoryToGroupMode } from './PassPlayGate';

interface GameResultsViewProps {
  game: HubGameMeta;
  players: HubPlayer[];
  localPlayerId: string;
  playMode: 'online' | 'passplay';
  roomCode: string;
  summary: HubGameResultSummary;
  onRematch: () => void;
  onSwitchGame: () => void;
  onLeaveRoom: () => void;
}

export function GameResultsView({
  game,
  players,
  localPlayerId,
  playMode,
  roomCode,
  summary,
  onRematch,
  onSwitchGame,
  onLeaveRoom,
}: GameResultsViewProps) {
  const theme = getModeTheme(hubCategoryToGroupMode(game.category));
  const ranked = rankPlayers(players);
  const topPlayer = ranked[0];

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      <div className={`rounded-3xl p-6 sm:p-8 text-center space-y-4 ${theme.surface}`}>
        <div className={`w-14 h-14 rounded-2xl mx-auto flex items-center justify-center ${theme.accentSoftBg} ${theme.accentText}`}>
          {game.category === 'couples' ? (
            <Heart className="w-7 h-7 fill-current" />
          ) : (
            <Trophy className="w-7 h-7" />
          )}
        </div>

        <div className="space-y-1.5">
          <p className={`text-xs font-semibold uppercase tracking-wider ${theme.accentText}`}>
            {game.title} · Final Results · {playMode === 'online' ? `Room ${roomCode}` : 'Pass & Play Crew'}
          </p>
          <h2 className="font-display text-2xl sm:text-3xl font-extrabold text-stone-900 dark:text-white">
            {summary.headline}
          </h2>
          <p className="text-sm text-stone-600 dark:text-slate-300 max-w-lg mx-auto">
            {summary.subheadline}
          </p>
        </div>

        {typeof summary.compatibilityPercent === 'number' && (
          <div className="max-w-sm mx-auto pt-2 space-y-2">
            <div className="flex items-center justify-between text-xs font-semibold">
              <span className="text-stone-600 dark:text-slate-300">Match Score</span>
              <span className={`font-mono text-base font-bold tabular-nums ${theme.accentText}`}>
                {summary.compatibilityPercent}%
              </span>
            </div>
            <div className="h-3 rounded-full bg-rose-100 dark:bg-rose-950/60 overflow-hidden">
              <div
                className={`h-full rounded-full transition-all duration-700 ${theme.progressFill}`}
                style={{ width: `${Math.max(8, Math.min(100, summary.compatibilityPercent))}%` }}
              />
            </div>
          </div>
        )}
      </div>

      {/* Final Standings */}
      <div className={`rounded-2xl p-5 sm:p-6 space-y-4 ${theme.surface}`}>
        <div className="flex items-center justify-between gap-2">
          <h3 className="font-display text-lg font-bold text-stone-900 dark:text-white">
            Final Standings
          </h3>
          {topPlayer && (
            <span className="text-xs font-semibold text-amber-600 dark:text-amber-400">
              Champion: {topPlayer.avatar} {topPlayer.name}
            </span>
          )}
        </div>

        <div className="divide-y divide-stone-100 dark:divide-slate-800/80">
          {ranked.map((player, index) => {
            const isSelf = playMode === 'online' && player.id === localPlayerId;
            return (
              <div
                key={player.id}
                className="py-3 first:pt-0 last:pb-0 flex items-center justify-between gap-3"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span
                    className={`w-7 h-7 rounded-lg font-mono text-xs font-bold flex items-center justify-center shrink-0 tabular-nums ${
                      index === 0
                        ? 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300'
                        : 'bg-stone-100 text-stone-600 dark:bg-slate-800 dark:text-slate-300'
                    }`}
                  >
                    #{index + 1}
                  </span>
                  <span className="text-xl leading-none shrink-0">{player.avatar}</span>
                  <div className="min-w-0">
                    <div className="text-sm font-bold text-stone-900 dark:text-white truncate">
                      {player.name} {isSelf ? '(You)' : ''}
                    </div>
                    <div className="text-xs text-stone-500 dark:text-slate-400">
                      {index === 0 ? 'Match Winner' : `Rank #${index + 1}`}
                    </div>
                  </div>
                </div>
                <span className={`font-mono text-base font-extrabold tabular-nums shrink-0 ${theme.accentText}`}>
                  {player.score} pts
                </span>
              </div>
            );
          })}
        </div>
      </div>

      {/* Highlights */}
      {summary.highlights.length > 0 && (
        <div className={`rounded-2xl p-5 sm:p-6 space-y-3 ${theme.surface}`}>
          <div className="flex items-center gap-2">
            <Sparkles className={`w-4 h-4 ${theme.accentText}`} />
            <h3 className="font-display text-base font-bold text-stone-900 dark:text-white">
              Match Highlights
            </h3>
          </div>
          <ul className="space-y-2 text-sm text-stone-600 dark:text-slate-300">
            {summary.highlights.map((line, i) => (
              <li key={i} className="leading-relaxed">
                • {line}
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Actions — Stay connected in the same room by default */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            onClick={() => {
              sfx.click();
              onRematch();
            }}
            className={`min-h-[48px] px-6 rounded-xl font-semibold text-sm flex items-center gap-2 cursor-pointer whitespace-nowrap ${theme.primaryBtn}`}
          >
            <RotateCcw className="w-4 h-4" />
            <span>Play Rematch</span>
          </button>

          <button
            type="button"
            onClick={() => {
              sfx.click();
              onSwitchGame();
            }}
            className={`min-h-[48px] px-6 rounded-xl font-semibold text-sm flex items-center gap-2 cursor-pointer whitespace-nowrap ${theme.secondaryBtn}`}
          >
            <LayoutGrid className="w-4 h-4" />
            <span>Pick Another Game</span>
          </button>

          <button
            type="button"
            onClick={() => {
              sfx.click();
              onLeaveRoom();
            }}
            className="min-h-[48px] px-4 rounded-xl font-semibold text-sm flex items-center gap-2 text-stone-500 hover:text-rose-600 dark:text-slate-400 dark:hover:text-rose-400 hover:bg-stone-100 dark:hover:bg-slate-800/70 transition-colors cursor-pointer whitespace-nowrap"
          >
            <LogOut className="w-4 h-4" />
            <span>{playMode === 'online' ? 'Leave Room' : 'End Session'}</span>
          </button>
        </div>

        <p className="text-center text-xs text-stone-500 dark:text-slate-400">
          {playMode === 'online'
            ? `Everyone stays connected in room ${roomCode} when you pick another game.`
            : 'Your Pass & Play crew stays ready when you pick another game.'}
        </p>
      </div>
    </div>
  );
}
