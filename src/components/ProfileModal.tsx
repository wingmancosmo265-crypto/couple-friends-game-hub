import { useEffect, useState } from 'react';
import {
  Award,
  Brain,
  Check,
  CheckCircle2,
  Crown,
  Eye,
  Flame,
  Gamepad2,
  Grid3X3,
  Heart,
  Loader2,
  Lock,
  LogIn,
  LogOut,
  MessageCircle,
  ShieldCheck,
  Sparkles,
  Trophy,
  User as UserIcon,
  X,
} from 'lucide-react';
import { ACHIEVEMENTS, type AchievementDefinition } from '../data/achievements';
import { AVATAR_OPTIONS } from '../data/prompts';
import { sfx } from '../lib/sound';
import type { AchievementId, AuthUserSummary, GroupMode, UserProfileData } from '../types';
import { getModeTheme } from './ThemeHelpers';

interface ProfileModalProps {
  isOpen: boolean;
  onClose: () => void;
  mode: GroupMode;
  profile: UserProfileData;
  cloudSynced: boolean;
  authUser?: AuthUserSummary | null;
  signingOut?: boolean;
  onOpenLogin?: () => void;
  onSignOut?: () => Promise<void>;
  onSaveProfile: (updates: {
    displayName: string;
    avatar: string;
    favoriteMode: GroupMode;
  }) => Promise<void>;
}

function AchievementIcon({ icon, className }: { icon: AchievementDefinition['icon']; className?: string }) {
  switch (icon) {
    case 'sparkles':
      return <Sparkles className={className} />;
    case 'gamepad':
      return <Gamepad2 className={className} />;
    case 'brain':
      return <Brain className={className} />;
    case 'trophy':
      return <Trophy className={className} />;
    case 'grid':
      return <Grid3X3 className={className} />;
    case 'heart':
      return <Heart className={className} />;
    case 'flame':
      return <Flame className={className} />;
    case 'eye':
      return <Eye className={className} />;
    case 'chat':
      return <MessageCircle className={className} />;
    case 'crown':
      return <Crown className={className} />;
  }
}

export function ProfileModal({
  isOpen,
  onClose,
  mode,
  profile,
  cloudSynced,
  authUser = null,
  signingOut = false,
  onOpenLogin,
  onSignOut,
  onSaveProfile,
}: ProfileModalProps) {
  const theme = getModeTheme(mode);
  const [activeTab, setActiveTab] = useState<'achievements' | 'settings'>('achievements');
  const [displayName, setDisplayName] = useState(profile.displayName);
  const [avatar, setAvatar] = useState(profile.avatar);
  const [favoriteMode, setFavoriteMode] = useState<GroupMode>(profile.favoriteMode);
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const [photoFailed, setPhotoFailed] = useState(false);

  useEffect(() => {
    setDisplayName(profile.displayName);
    setAvatar(profile.avatar);
    setFavoriteMode(profile.favoriteMode);
    setPhotoFailed(false);
    if (isOpen) {
      setActiveTab('achievements');
    }
  }, [profile, isOpen, authUser?.photoURL]);

  if (!isOpen) return null;

  const unlockedSet = new Set<AchievementId>(profile.unlockedAchievements);
  const unlockedCount = ACHIEVEMENTS.filter(
    (a) => unlockedSet.has(a.id) || (profile[a.statKey] || 0) >= a.target
  ).length;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!displayName.trim()) return;
    setSaving(true);
    sfx.click();
    try {
      await onSaveProfile({
        displayName: displayName.trim().slice(0, 40),
        avatar,
        favoriteMode,
      });
      sfx.correct();
      setSavedNotice(true);
      window.setTimeout(() => setSavedNotice(false), 1800);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Player profile and achievements"
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-xs p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className={`w-full sm:max-w-xl rounded-t-3xl sm:rounded-3xl p-6 sm:p-7 space-y-5 shadow-xl ${theme.surface} max-h-[90vh] overflow-y-auto`}
      >
        {/* Top Profile Card Header */}
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="relative shrink-0">
              {authUser?.photoURL && !photoFailed ? (
                <>
                  <img
                    src={authUser.photoURL}
                    alt={`${profile.displayName} Google avatar`}
                    referrerPolicy="no-referrer"
                    onError={() => setPhotoFailed(true)}
                    className="w-12 h-12 rounded-2xl object-cover ring-2 ring-stone-200 dark:ring-slate-700"
                  />
                  <span
                    aria-hidden="true"
                    className="absolute -bottom-1 -right-1 w-6 h-6 rounded-lg bg-white dark:bg-slate-900 border border-stone-200 dark:border-slate-700 flex items-center justify-center text-xs shadow-xs"
                  >
                    {profile.avatar}
                  </span>
                </>
              ) : (
                <div
                  className={`w-12 h-12 rounded-2xl flex items-center justify-center text-2xl ${theme.accentSoftBg}`}
                >
                  {profile.avatar}
                </div>
              )}
            </div>
            <div className="min-w-0">
              <h2 className="font-display text-xl font-extrabold leading-tight truncate">
                {profile.displayName}
              </h2>
              <p className="text-xs text-stone-500 dark:text-slate-400 truncate mt-0.5">
                {authUser
                  ? `${authUser.email || 'Google Account'} · Synced across devices`
                  : cloudSynced
                    ? 'Guest profile · Saved on this device & cloud'
                    : 'Guest profile · Saved on this device'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close profile card"
            className="min-h-[40px] min-w-[40px] rounded-xl flex items-center justify-center text-stone-500 hover:bg-stone-100 dark:hover:bg-slate-800 cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Account Authentication Bar */}
        <div
          className={`rounded-2xl px-4 py-3 flex items-center justify-between gap-3 ${theme.surfaceSubtle}`}
        >
          {authUser ? (
            <>
              <div className="flex items-center gap-2.5 min-w-0">
                <ShieldCheck className={`w-4 h-4 shrink-0 ${theme.accentText}`} />
                <div className="min-w-0">
                  <div className="text-xs font-bold text-stone-900 dark:text-white truncate">
                    Signed in with Google
                  </div>
                  <div className="text-[11px] text-stone-500 dark:text-slate-400 truncate">
                    Achievements &amp; match history sync automatically
                  </div>
                </div>
              </div>
              {onSignOut && (
                <button
                  type="button"
                  disabled={signingOut}
                  onClick={async () => {
                    sfx.click();
                    await onSignOut();
                  }}
                  className="min-h-[36px] px-3 rounded-xl text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer bg-white dark:bg-slate-900 text-stone-700 dark:text-slate-200 border border-stone-200 dark:border-slate-700 hover:bg-stone-100 dark:hover:bg-slate-800 disabled:opacity-60 transition-colors"
                >
                  {signingOut ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <LogOut className="w-3.5 h-3.5" />
                  )}
                  <span>{signingOut ? 'Signing out...' : 'Sign Out'}</span>
                </button>
              )}
            </>
          ) : (
            <>
              <div className="min-w-0">
                <div className="text-xs font-bold text-stone-900 dark:text-white">
                  Playing as Guest
                </div>
                <div className="text-[11px] text-stone-500 dark:text-slate-400">
                  Sign in with Google to keep progress on every device
                </div>
              </div>
              {onOpenLogin && (
                <button
                  type="button"
                  onClick={() => {
                    sfx.click();
                    onClose();
                    onOpenLogin();
                  }}
                  className={`min-h-[36px] px-3.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-all ${theme.primaryBtn}`}
                >
                  <LogIn className="w-3.5 h-3.5" />
                  <span>Sign In</span>
                </button>
              )}
            </>
          )}
        </div>

        {/* Profile Tabs */}
        <div className={`grid grid-cols-2 p-1 rounded-xl ${theme.surfaceSubtle}`}>
          <button
            type="button"
            onClick={() => {
              sfx.click();
              setActiveTab('achievements');
            }}
            className={`min-h-[40px] rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition-all ${
              activeTab === 'achievements'
                ? 'bg-white dark:bg-slate-900 text-stone-900 dark:text-white shadow-xs'
                : 'text-stone-600 dark:text-slate-400 hover:text-stone-900 dark:hover:text-white'
            }`}
          >
            <Award className="w-3.5 h-3.5" />
            <span>Achievements ({unlockedCount}/{ACHIEVEMENTS.length})</span>
          </button>
          <button
            type="button"
            onClick={() => {
              sfx.click();
              setActiveTab('settings');
            }}
            className={`min-h-[40px] rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition-all ${
              activeTab === 'settings'
                ? 'bg-white dark:bg-slate-900 text-stone-900 dark:text-white shadow-xs'
                : 'text-stone-600 dark:text-slate-400 hover:text-stone-900 dark:hover:text-white'
            }`}
          >
            <UserIcon className="w-3.5 h-3.5" />
            <span>Edit Profile</span>
          </button>
        </div>

        {/* TAB 1: STATS & ACHIEVEMENTS MILESTONES */}
        {activeTab === 'achievements' && (
          <div className="space-y-5">
            {/* Summary Metrics Strip */}
            <div className="grid grid-cols-4 gap-2.5">
              {[
                { label: 'Unlocked', value: `${unlockedCount}/${ACHIEVEMENTS.length}` },
                { label: 'Games', value: String(profile.gamesPlayed) },
                { label: 'Quizzes Won', value: String(profile.quizzesWon) },
                { label: 'Score', value: profile.totalScore.toLocaleString() },
              ].map((stat) => (
                <div key={stat.label} className={`rounded-2xl p-3 ${theme.surfaceSubtle}`}>
                  <div className="text-[11px] text-stone-500 dark:text-slate-400 truncate">
                    {stat.label}
                  </div>
                  <div className="font-mono text-base sm:text-lg font-extrabold tabular-nums mt-0.5">
                    {stat.value}
                  </div>
                </div>
              ))}
            </div>

            {/* Milestones Grid */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between text-xs">
                <h3 className="font-display text-sm font-bold text-stone-900 dark:text-white">
                  Player Milestones
                </h3>
                <span className="text-stone-500 dark:text-slate-400 tabular-nums">
                  {Math.round((unlockedCount / ACHIEVEMENTS.length) * 100)}% complete
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {ACHIEVEMENTS.map((ach) => {
                  const currentVal = profile[ach.statKey] || 0;
                  const isUnlocked = unlockedSet.has(ach.id) || currentVal >= ach.target;
                  const clampedVal = Math.min(currentVal, ach.target);
                  const pct = Math.min(100, Math.round((clampedVal / ach.target) * 100));

                  return (
                    <div
                      key={ach.id}
                      className={`rounded-2xl p-3.5 space-y-2.5 transition-colors border ${
                        isUnlocked
                          ? `${theme.accentSoftBg} ${theme.accentBorder}`
                          : 'bg-stone-50/80 dark:bg-slate-900/50 border-stone-200/70 dark:border-slate-800'
                      }`}
                    >
                      <div className="flex items-start gap-3">
                        <div
                          className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                            isUnlocked
                              ? theme.primaryBtn
                              : 'bg-stone-200/70 dark:bg-slate-800 text-stone-500 dark:text-slate-400'
                          }`}
                        >
                          <AchievementIcon icon={ach.icon} className="w-4 h-4" />
                        </div>

                        <div className="flex-1 min-w-0">
                          <div className="flex items-center justify-between gap-1.5">
                            <span className="font-display text-sm font-bold text-stone-900 dark:text-white truncate">
                              {ach.title}
                            </span>
                            {isUnlocked ? (
                              <CheckCircle2 className={`w-4 h-4 shrink-0 ${theme.accentText}`} />
                            ) : (
                              <Lock className="w-3.5 h-3.5 shrink-0 text-stone-400 dark:text-slate-500" />
                            )}
                          </div>
                          <p className="text-xs text-stone-600 dark:text-slate-300 leading-snug mt-0.5">
                            {ach.description}
                          </p>
                        </div>
                      </div>

                      <div className="space-y-1">
                        <div className="flex items-center justify-between text-[11px] font-semibold">
                          <span className={isUnlocked ? theme.accentText : 'text-stone-500 dark:text-slate-400'}>
                            {isUnlocked ? 'Unlocked' : 'In progress'}
                          </span>
                          <span className="font-mono tabular-nums text-stone-600 dark:text-slate-300">
                            {clampedVal}/{ach.target}
                          </span>
                        </div>
                        <div className="h-1.5 rounded-full bg-stone-200/80 dark:bg-slate-800 overflow-hidden">
                          <div
                            className={`h-full rounded-full transition-all duration-500 ${
                              isUnlocked ? theme.progressFill : 'bg-stone-400 dark:bg-slate-600'
                            }`}
                            style={{ width: `${Math.max(isUnlocked ? 100 : pct, pct > 0 ? 8 : 0)}%` }}
                          />
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* TAB 2: EDIT PROFILE PREFERENCES */}
        {activeTab === 'settings' && (
          <form onSubmit={handleSave} className="space-y-5">
            <div className="space-y-1.5">
              <label htmlFor="profile-name" className="block text-xs font-semibold text-stone-700 dark:text-slate-300">
                Display Nickname
              </label>
              <input
                id="profile-name"
                type="text"
                maxLength={40}
                required
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                className="w-full min-h-[44px] px-3.5 rounded-xl text-sm font-medium bg-stone-50 dark:bg-slate-900/70 border border-stone-200 dark:border-slate-700 focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>

            <div className="space-y-1.5">
              <span className="block text-xs font-semibold text-stone-700 dark:text-slate-300">
                Default Avatar ({avatar})
              </span>
              <div className="grid grid-cols-8 gap-1.5">
                {AVATAR_OPTIONS.map((em) => (
                  <button
                    key={em}
                    type="button"
                    onClick={() => {
                      sfx.click();
                      setAvatar(em);
                    }}
                    className={`min-h-[40px] rounded-xl text-lg flex items-center justify-center cursor-pointer transition-transform ${
                      avatar === em
                        ? `${theme.accentSoftBg} ${theme.accentRing} scale-105`
                        : 'bg-stone-50 dark:bg-slate-900/60 hover:bg-stone-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    {em}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <span className="block text-xs font-semibold text-stone-700 dark:text-slate-300">
                Favorite Mode
              </span>
              <div className={`grid grid-cols-2 p-1 rounded-xl ${theme.surfaceSubtle}`}>
                {(['couples', 'friends'] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => {
                      sfx.click();
                      setFavoriteMode(m);
                    }}
                    className={`min-h-[38px] rounded-lg text-xs font-semibold cursor-pointer ${
                      favoriteMode === m
                        ? 'bg-white dark:bg-slate-900 text-stone-900 dark:text-white shadow-xs'
                        : 'text-stone-600 dark:text-slate-400'
                    }`}
                  >
                    {m === 'couples' ? 'Couples Mode' : 'Friends Mode'}
                  </button>
                ))}
              </div>
            </div>

            <div className="pt-1">
              <button
                type="submit"
                disabled={saving || !displayName.trim()}
                className={`w-full min-h-[46px] rounded-xl text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60 ${theme.primaryBtn}`}
              >
                {saving ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : savedNotice ? (
                  <Check className="w-4 h-4" />
                ) : null}
                <span>{savedNotice ? 'Profile Saved' : 'Save Changes'}</span>
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
