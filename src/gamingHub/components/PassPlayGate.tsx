import { useEffect, useState } from 'react';
import { Eye, Lock, Timer } from 'lucide-react';
import { getModeTheme } from '../../components/ThemeHelpers';
import { sfx } from '../../lib/sound';
import type { HubCategory, HubPlayer } from '../types';

export function hubCategoryToGroupMode(category: HubCategory): 'couples' | 'friends' {
  return category === 'couples' ? 'couples' : 'friends';
}

interface PassPlayGateProps {
  player: HubPlayer;
  category: HubCategory;
  subtitle?: string;
  actionLabel?: string;
  onReady: () => void;
}

export function PassPlayGate({
  player,
  category,
  subtitle = 'Private screen — pass the device before revealing.',
  actionLabel = 'I am ready — Reveal Screen',
  onReady,
}: PassPlayGateProps) {
  const theme = getModeTheme(hubCategoryToGroupMode(category));

  return (
    <div className={`rounded-2xl p-6 sm:p-8 text-center space-y-5 max-w-lg mx-auto ${theme.surface}`}>
      <div className="w-14 h-14 rounded-2xl mx-auto flex items-center justify-center bg-stone-100 dark:bg-slate-800">
        <Lock className={`w-6 h-6 ${theme.accentText}`} />
      </div>
      <div className="space-y-1.5">
        <p className="text-xs font-semibold uppercase tracking-wider text-stone-500 dark:text-slate-400">
          Pass &amp; Play Privacy Shield
        </p>
        <h3 className="font-display text-2xl font-extrabold text-stone-900 dark:text-white flex items-center justify-center gap-2">
          <span>{player.avatar}</span>
          <span>{player.name}’s Turn</span>
        </h3>
        <p className="text-sm text-stone-600 dark:text-slate-300 max-w-sm mx-auto">
          {subtitle}
        </p>
      </div>
      <button
        type="button"
        onClick={() => {
          sfx.click();
          onReady();
        }}
        className={`w-full min-h-[48px] px-6 rounded-xl font-semibold text-sm flex items-center justify-center gap-2 cursor-pointer ${theme.primaryBtn}`}
      >
        <Eye className="w-4 h-4" />
        <span>{actionLabel}</span>
      </button>
    </div>
  );
}

interface HubTimerBarProps {
  totalSeconds: number;
  startedAt: number | null;
  running: boolean;
  category: HubCategory;
  onExpire?: () => void;
}

export function HubTimerBar({
  totalSeconds,
  startedAt,
  running,
  category,
  onExpire,
}: HubTimerBarProps) {
  const theme = getModeTheme(hubCategoryToGroupMode(category));
  const [secondsLeft, setSecondsLeft] = useState<number>(totalSeconds);

  useEffect(() => {
    if (!running || !startedAt) {
      setSecondsLeft(totalSeconds);
      return;
    }

    let fired = false;
    const tick = () => {
      const elapsed = (Date.now() - startedAt) / 1000;
      const remaining = Math.max(0, Math.ceil(totalSeconds - elapsed));
      setSecondsLeft(remaining);
      if (remaining === 0 && !fired) {
        fired = true;
        onExpire?.();
      }
    };

    tick();
    const id = window.setInterval(tick, 250);
    return () => window.clearInterval(id);
  }, [running, startedAt, totalSeconds, onExpire]);

  const pct = Math.max(0, Math.min(100, (secondsLeft / Math.max(1, totalSeconds)) * 100));
  const urgent = running && secondsLeft <= 5 && secondsLeft > 0;

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between text-xs font-semibold">
        <span className="flex items-center gap-1.5 text-stone-600 dark:text-slate-300">
          <Timer className={`w-3.5 h-3.5 ${urgent ? 'text-rose-500 animate-pulse' : theme.accentText}`} />
          <span>{running ? 'Time Remaining' : 'Timer Ready'}</span>
        </span>
        <span
          className={`font-mono tabular-nums font-bold ${
            urgent ? 'text-rose-600 dark:text-rose-400' : 'text-stone-900 dark:text-white'
          }`}
        >
          {secondsLeft}s
        </span>
      </div>
      <div className="h-2 rounded-full bg-stone-200/80 dark:bg-slate-800 overflow-hidden">
        <div
          className={`h-full rounded-full transition-all duration-300 ${
            urgent ? 'bg-rose-500' : theme.progressFill
          }`}
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}
