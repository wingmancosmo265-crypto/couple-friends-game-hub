import { History, Trophy, X } from 'lucide-react';
import { getModeTheme } from '../../components/ThemeHelpers';
import { sfx } from '../../lib/sound';
import type { GroupMode } from '../../types';
import type { HubHistoryRecord } from '../types';

interface HubHistoryModalProps {
  isOpen: boolean;
  onClose: () => void;
  mode: GroupMode;
  history: HubHistoryRecord;
}

export function HubHistoryModal({
  isOpen,
  onClose,
  mode,
  history,
}: HubHistoryModalProps) {
  if (!isOpen) return null;
  const theme = getModeTheme(mode);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="Gaming Hub Match History"
    >
      <div className={`w-full max-w-lg max-h-[85vh] rounded-3xl overflow-hidden flex flex-col shadow-xl ${theme.surface}`}>
        <div className="px-6 py-4 border-b border-stone-100 dark:border-slate-800 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <History className={`w-5 h-5 ${theme.accentText}`} />
            <h2 className="font-display text-lg font-bold text-stone-900 dark:text-white">
              Gaming Hub History
            </h2>
          </div>
          <button
            type="button"
            onClick={() => {
              sfx.click();
              onClose();
            }}
            aria-label="Close match history"
            className="w-9 h-9 rounded-xl flex items-center justify-center text-stone-500 hover:bg-stone-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 overflow-y-auto space-y-5">
          {/* Aggregate stats */}
          <div className="grid grid-cols-3 gap-3">
            <div className={`rounded-2xl p-3.5 text-center ${theme.surfaceSubtle}`}>
              <div className="font-mono text-xl font-extrabold tabular-nums text-stone-900 dark:text-white">
                {history.totalMatches}
              </div>
              <div className="text-[11px] font-semibold text-stone-500 dark:text-slate-400">
                Matches
              </div>
            </div>
            <div className={`rounded-2xl p-3.5 text-center ${theme.surfaceSubtle}`}>
              <div className="font-mono text-xl font-extrabold tabular-nums text-amber-600 dark:text-amber-400">
                {history.totalWins}
              </div>
              <div className="text-[11px] font-semibold text-stone-500 dark:text-slate-400">
                Wins
              </div>
            </div>
            <div className={`rounded-2xl p-3.5 text-center ${theme.surfaceSubtle}`}>
              <div className={`font-mono text-xl font-extrabold tabular-nums ${theme.accentText}`}>
                {history.totalPoints}
              </div>
              <div className="text-[11px] font-semibold text-stone-500 dark:text-slate-400">
                Total Pts
              </div>
            </div>
          </div>

          {history.entries.length === 0 ? (
            <div className="text-center py-8 space-y-1.5">
              <Trophy className="w-8 h-8 mx-auto text-stone-300 dark:text-slate-700" />
              <p className="text-sm font-semibold text-stone-700 dark:text-slate-300">
                No completed matches yet
              </p>
              <p className="text-xs text-stone-500 dark:text-slate-400">
                Finish any of the 26 Gaming Hub games to save your scores and match history automatically.
              </p>
            </div>
          ) : (
            <ul className="divide-y divide-stone-100 dark:divide-slate-800/80">
              {history.entries.map((entry) => (
                <li key={entry.id} className="py-3 first:pt-0 last:pb-0 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-sm font-bold text-stone-900 dark:text-white truncate">
                      {entry.gameTitle}
                    </div>
                    <div className="text-xs text-stone-500 dark:text-slate-400">
                      Winner: {entry.winnerName} · {entry.playMode === 'online' ? 'Online' : 'Pass & Play'} · {entry.playerCount}P
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className={`font-mono text-sm font-bold tabular-nums ${theme.accentText}`}>
                      {entry.myScore} pts
                    </div>
                    <div className="text-[11px] text-stone-400">
                      {new Date(entry.completedAt).toLocaleDateString()}
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
