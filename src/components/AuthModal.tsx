import { useEffect, useState } from 'react';
import { Check, Loader2, LogIn, LogOut, Trophy, User as UserIcon, X } from 'lucide-react';
import { AVATAR_OPTIONS } from '../data/prompts';
import { sfx } from '../lib/sound';
import type { GroupMode, UserProfileData } from '../types';
import { getModeTheme } from './ThemeHelpers';

interface AuthModalProps {
  isOpen: boolean;
  onClose: () => void;
  mode: GroupMode;
  profile: UserProfileData | null;
  authLoading: boolean;
  authError: string | null;
  onSignInGoogle: () => Promise<void>;
  onSignOut: () => Promise<void>;
  onSaveProfile: (updates: {
    displayName: string;
    avatar: string;
    favoriteMode: GroupMode;
  }) => Promise<void>;
}

export function AuthModal({
  isOpen,
  onClose,
  mode,
  profile,
  authLoading,
  authError,
  onSignInGoogle,
  onSignOut,
  onSaveProfile,
}: AuthModalProps) {
  const theme = getModeTheme(mode);
  const [displayName, setDisplayName] = useState(profile?.displayName ?? '');
  const [avatar, setAvatar] = useState(profile?.avatar ?? '🦊');
  const [favoriteMode, setFavoriteMode] = useState<GroupMode>(profile?.favoriteMode ?? mode);
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);

  useEffect(() => {
    if (profile) {
      setDisplayName(profile.displayName);
      setAvatar(profile.avatar);
      setFavoriteMode(profile.favoriteMode);
    }
  }, [profile, isOpen]);

  if (!isOpen) return null;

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
      aria-label={profile ? 'Player profile settings' : 'Sign in to BondBox'}
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-xs p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className={`w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl p-6 sm:p-7 space-y-5 shadow-xl ${theme.surface} max-h-[90vh] overflow-y-auto`}
      >
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className={`w-9 h-9 rounded-xl flex items-center justify-center ${theme.accentSoftBg} ${theme.accentText}`}>
              <UserIcon className="w-4 h-4" />
            </div>
            <div>
              <h2 className="font-display text-lg font-extrabold leading-tight">
                {profile ? 'Your BondBox Profile' : 'Sign in to BondBox'}
              </h2>
              <p className="text-xs text-stone-500 dark:text-slate-400">
                {profile ? profile.email || 'Signed in with Google' : 'Save your profile & unlock cloud room chat'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="min-h-[40px] min-w-[40px] rounded-xl flex items-center justify-center text-stone-500 hover:bg-stone-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {!profile ? (
          <div className="space-y-4 pt-1">
            <p className="text-sm text-stone-600 dark:text-slate-300 leading-relaxed">
              Sign in with Google to save your nickname, emoji avatar, lifetime score across game nights, and chat live across devices while playing.
            </p>

            {authError && (
              <p
                role="alert"
                className="text-xs font-medium text-rose-600 dark:text-rose-400 bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-900 rounded-xl px-3.5 py-2.5"
              >
                {authError}
              </p>
            )}

            <button
              type="button"
              disabled={authLoading}
              onClick={async () => {
                sfx.click();
                await onSignInGoogle();
              }}
              className={`w-full min-h-[50px] px-5 rounded-xl font-semibold text-sm flex items-center justify-center gap-2.5 cursor-pointer disabled:opacity-60 ${theme.primaryBtn}`}
            >
              {authLoading ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <LogIn className="w-4 h-4" />
              )}
              <span>{authLoading ? 'Signing in...' : 'Continue with Google'}</span>
            </button>
          </div>
        ) : (
          <form onSubmit={handleSave} className="space-y-5">
            {/* Lifetime Stats */}
            <div className="grid grid-cols-2 gap-3">
              <div className={`rounded-2xl p-3.5 ${theme.surfaceSubtle}`}>
                <div className="text-xs text-stone-500 dark:text-slate-400">Lifetime Score</div>
                <div className="font-mono text-xl font-extrabold tabular-nums mt-0.5 flex items-center gap-1.5">
                  <Trophy className="w-4 h-4 text-amber-500" />
                  <span>{profile.totalScore}</span>
                </div>
              </div>
              <div className={`rounded-2xl p-3.5 ${theme.surfaceSubtle}`}>
                <div className="text-xs text-stone-500 dark:text-slate-400">Rooms Played</div>
                <div className="font-mono text-xl font-extrabold tabular-nums mt-0.5">
                  {profile.gamesPlayed}
                </div>
              </div>
            </div>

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

            <div className="flex items-center gap-2 pt-1">
              <button
                type="submit"
                disabled={saving || !displayName.trim()}
                className={`flex-1 min-h-[46px] rounded-xl text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60 ${theme.primaryBtn}`}
              >
                {saving ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : savedNotice ? (
                  <Check className="w-4 h-4" />
                ) : null}
                <span>{savedNotice ? 'Profile Saved' : 'Save Changes'}</span>
              </button>

              <button
                type="button"
                onClick={async () => {
                  sfx.click();
                  await onSignOut();
                  onClose();
                }}
                className="min-h-[46px] px-4 rounded-xl text-xs font-semibold text-stone-600 dark:text-slate-300 hover:bg-stone-100 dark:hover:bg-slate-800 flex items-center gap-1.5 cursor-pointer"
              >
                <LogOut className="w-4 h-4" />
                <span>Sign Out</span>
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
