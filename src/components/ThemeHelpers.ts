import type { GroupMode } from '../types';

export interface ModeTheme {
  pageBg: string;
  surface: string;
  surfaceSubtle: string;
  border: string;
  primaryBtn: string;
  secondaryBtn: string;
  accentText: string;
  accentSoftBg: string;
  accentBorder: string;
  accentRing: string;
  progressFill: string;
  label: string;
  subtitle: string;
}

export function getModeTheme(mode: GroupMode): ModeTheme {
  if (mode === 'couples') {
    return {
      pageBg: 'bg-[#FDF9F8] dark:bg-[#140F16] text-stone-900 dark:text-stone-100',
      surface: 'bg-white dark:bg-[#1E1722] border border-rose-200/70 dark:border-rose-900/40',
      surfaceSubtle: 'bg-[#FAF1F0] dark:bg-[#271E2C]',
      border: 'border-rose-200/70 dark:border-rose-900/40',
      primaryBtn:
        'bg-rose-600 hover:bg-rose-700 active:scale-[0.98] text-white shadow-sm shadow-rose-600/20 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-500',
      secondaryBtn:
        'bg-white dark:bg-[#271E2C] hover:bg-rose-50 dark:hover:bg-[#312537] text-stone-800 dark:text-stone-100 border border-rose-200 dark:border-rose-800/60',
      accentText: 'text-rose-600 dark:text-rose-400',
      accentSoftBg: 'bg-rose-50 dark:bg-rose-950/40',
      accentBorder: 'border-rose-300 dark:border-rose-700',
      accentRing: 'ring-2 ring-rose-500/70',
      progressFill: 'bg-gradient-to-r from-rose-500 via-pink-500 to-violet-500',
      label: 'Couples Mode',
      subtitle: '2 Players · Compatibility Meter & Date-Night Prompts',
    };
  }

  return {
    pageBg: 'bg-[#F7F9FC] dark:bg-[#0D111C] text-slate-900 dark:text-slate-100',
    surface: 'bg-white dark:bg-[#151C2C] border border-slate-200/80 dark:border-slate-800',
    surfaceSubtle: 'bg-[#EFF4F9] dark:bg-[#1C2538]',
    border: 'border-slate-200/80 dark:border-slate-800',
    primaryBtn:
      'bg-indigo-600 hover:bg-indigo-700 active:scale-[0.98] text-white shadow-sm shadow-indigo-600/20 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-500',
    secondaryBtn:
      'bg-white dark:bg-[#1C2538] hover:bg-slate-50 dark:hover:bg-[#243047] text-slate-800 dark:text-slate-100 border border-slate-200 dark:border-slate-700',
    accentText: 'text-indigo-600 dark:text-indigo-400',
    accentSoftBg: 'bg-indigo-50 dark:bg-indigo-950/40',
    accentBorder: 'border-indigo-300 dark:border-indigo-700',
    accentRing: 'ring-2 ring-indigo-500/70',
    progressFill: 'bg-gradient-to-r from-indigo-500 via-teal-500 to-amber-500',
    label: 'Friends Mode',
    subtitle: '2–8 Players · Live Group Leaderboard & Party Chaos',
  };
}
