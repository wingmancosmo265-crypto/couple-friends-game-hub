import { Award, X } from 'lucide-react';
import type { AchievementDefinition } from '../data/achievements';
import type { GroupMode } from '../types';
import { getModeTheme } from './ThemeHelpers';

interface AchievementToastProps {
  achievement: AchievementDefinition | null;
  mode: GroupMode;
  onDismiss: () => void;
  onOpenProfile: () => void;
}

export function AchievementToast({
  achievement,
  mode,
  onDismiss,
  onOpenProfile,
}: AchievementToastProps) {
  if (!achievement) return null;
  const theme = getModeTheme(mode);

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed top-16 right-4 z-50 max-w-xs w-[calc(100vw-2rem)]"
    >
      <div
        className={`rounded-2xl p-4 shadow-lg flex items-start gap-3 ${theme.surface} ${theme.accentRing}`}
      >
        <div
          className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${theme.accentSoftBg} ${theme.accentText}`}
        >
          <Award className="w-5 h-5" />
        </div>

        <div className="flex-1 min-w-0">
          <div className={`text-[11px] font-bold ${theme.accentText}`}>
            Milestone Unlocked
          </div>
          <div className="font-display text-sm font-extrabold text-stone-900 dark:text-white truncate">
            {achievement.title}
          </div>
          <p className="text-xs text-stone-600 dark:text-slate-300 leading-snug mt-0.5">
            {achievement.description}
          </p>
          <button
            type="button"
            onClick={() => {
              onDismiss();
              onOpenProfile();
            }}
            className={`text-xs font-semibold mt-1.5 hover:underline cursor-pointer ${theme.accentText}`}
          >
            View on Profile →
          </button>
        </div>

        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss achievement notification"
          className="min-h-[32px] min-w-[32px] rounded-lg flex items-center justify-center text-stone-400 hover:text-stone-700 dark:hover:text-slate-200 cursor-pointer shrink-0"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}
