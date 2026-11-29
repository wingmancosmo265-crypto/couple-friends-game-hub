import { UserMinus, UserPlus, X } from 'lucide-react';
import type { GroupMode } from '../types';
import { getModeTheme } from './ThemeHelpers';

export interface PlayerActivityNotice {
  id: string;
  playerName: string;
  playerAvatar: string;
  kind: 'joined' | 'left';
}

interface PlayerJoinToastProps {
  notices: PlayerActivityNotice[];
  mode: GroupMode;
  onDismiss: (id: string) => void;
}

export function PlayerJoinToast({ notices, mode, onDismiss }: PlayerJoinToastProps) {
  if (notices.length === 0) return null;
  const theme = getModeTheme(mode);

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed top-16 left-4 z-50 flex flex-col gap-2 w-[calc(100vw-2rem)] max-w-xs pointer-events-none"
    >
      {notices.slice(-3).map((notice) => {
        const isJoin = notice.kind === 'joined';
        return (
          <div
            key={notice.id}
            className={`pointer-events-auto rounded-2xl px-3.5 py-2.5 shadow-lg border flex items-center gap-2.5 animate-in fade-in slide-in-from-top-2 duration-200 ${theme.surface} ${theme.accentBorder}`}
          >
            <div
              className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 text-base ${
                isJoin
                  ? theme.accentSoftBg
                  : 'bg-stone-100 dark:bg-slate-800 text-stone-500 dark:text-slate-400'
              }`}
            >
              {notice.playerAvatar}
            </div>

            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-1.5 text-xs font-bold text-stone-900 dark:text-white truncate">
                {isJoin ? (
                  <UserPlus className={`w-3.5 h-3.5 shrink-0 ${theme.accentText}`} />
                ) : (
                  <UserMinus className="w-3.5 h-3.5 shrink-0 text-stone-400" />
                )}
                <span className="truncate">{notice.playerName}</span>
              </div>
              <p className="text-[11px] text-stone-500 dark:text-slate-400 leading-tight mt-0.5">
                {isJoin ? 'Joined the room' : 'Left the room'}
              </p>
            </div>

            <button
              type="button"
              onClick={() => onDismiss(notice.id)}
              aria-label="Dismiss notification"
              className="w-7 h-7 rounded-lg flex items-center justify-center text-stone-400 hover:bg-stone-100 dark:hover:bg-slate-800 cursor-pointer shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
