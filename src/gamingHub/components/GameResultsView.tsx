import { ArrowLeft, Heart, RotateCcw, Sparkles, Trophy } from 'lucide-react';
import { getModeTheme } from '../../components/ThemeHelpers';
import { sfx } from '../../lib/sound';
import { rankPlayers } from '../engine/scoring';
import type { HubGameMeta, HubGameResultSummary, HubPlayer } from '../types';
import { hubCategoryToGroupMode } from './PassPlayGate';

interface GameResultsViewProps {
  game: HubGameMeta;
  players: HubPlayer[];
  localPlayerId: string;
  isHost: boolean;
  playMode: 'online' | 'passplay';
  summary: HubGameResultSummary;
  onRematch: () => void;
  onBackToCatalogue: () => void;
  onBackToLobby?: () => void;
}

export function GameResultsView({
  game,
  players,
  localPlayerId,
  isHost,
  playMode,
  summary,
  onRematch,
  onBackToCatalogue,
  onBackToLobby,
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
            {game.title} · Final Results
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
        <div className="flex items-center justify-between">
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
                    className={`w-7 h-7 rounded-lg font-mono text-xs font-bold flex items-center justify-center shrink-0 ${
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

      {/* Actions */}
      <div className="flex flex-wrap items-center justify-center gap-3">
        {(playMode === 'passplay' || isHost) && (
          <button
            type="button"
            onClick={() => {
              sfx.click();
              onRematch();
            }}
            className={`min-h-[48px] px-6 rounded-xl font-semibold text-sm flex items-center gap-2 cursor-pointer ${theme.primaryBtn}`}
          >
            <RotateCcw className="w-4 h-4" />
            <span>Play Rematch</span>
          </button>
        )}
        {playMode === 'online' && onBackToLobby && (
          <button
            type="button"
            onClick={() => {
              sfx.click();
              onBackToLobby();
            }}
            className={`min-h-[48px] px-5 rounded-xl font-semibold text-sm cursor-pointer ${theme.secondaryBtn}`}
          >
            Room Lobby
          </button>
        )}
        <button
          type="button"
          onClick={() => {
            sfx.click();
            onBackToCatalogue();
          }}
          className={`min-h-[48px] px-5 rounded-xl font-semibold text-sm flex items-center gap-2 cursor-pointer ${theme.secondaryBtn}`}
        >
          <ArrowLeft className="w-4 h-4" />
          <span>All 26 Games</span>
        </button>
      </div>
    </div>
  );
}
