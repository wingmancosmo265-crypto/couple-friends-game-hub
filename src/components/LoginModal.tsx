import { useState } from 'react';
import { Award, Cloud, Loader2, ShieldCheck, Users, X } from 'lucide-react';
import { mapAuthErrorMessage, signInWithGoogle } from '../lib/firebase';
import { sfx } from '../lib/sound';
import type { AuthUserSummary, GroupMode } from '../types';
import { getModeTheme } from './ThemeHelpers';

interface LoginModalProps {
  isOpen: boolean;
  onClose: () => void;
  mode: GroupMode;
  onSuccess?: (user: AuthUserSummary) => void;
}

function GoogleMark() {
  return (
    <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.49 12.27c0-.79-.07-1.54-.2-2.27H12v4.3h6.44a5.5 5.5 0 0 1-2.39 3.61v3h3.87c2.26-2.08 3.57-5.15 3.57-8.64Z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.07 7.93-2.91l-3.87-3c-1.07.72-2.45 1.15-4.06 1.15-3.12 0-5.77-2.11-6.71-4.95H1.29v3.09A12 12 0 0 0 12 24Z"
      />
      <path
        fill="#FBBC05"
        d="M5.29 14.29A7.2 7.2 0 0 1 4.91 12c0-.79.14-1.56.38-2.29V6.62H1.29A12 12 0 0 0 0 12c0 1.94.46 3.77 1.29 5.38l4-3.09Z"
      />
      <path
        fill="#EA4335"
        d="M12 4.77c1.76 0 3.34.61 4.59 1.79l3.44-3.44C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.29 6.62l4 3.09c.94-2.84 3.59-4.94 6.71-4.94Z"
      />
    </svg>
  );
}

export function LoginModal({ isOpen, onClose, mode, onSuccess }: LoginModalProps) {
  const theme = getModeTheme(mode);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleGoogleSignIn = async () => {
    if (submitting) return;
    sfx.click();
    setSubmitting(true);
    setErrorMsg(null);
    try {
      const user = await signInWithGoogle();
      sfx.join();
      onSuccess?.(user);
      onClose();
    } catch (err) {
      setErrorMsg(mapAuthErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Sign in to BondBox"
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-xs p-0 sm:p-4"
      onClick={() => {
        if (!submitting) onClose();
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className={`w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl p-6 sm:p-7 space-y-6 shadow-xl ${theme.surface}`}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="space-y-1">
            <div className="font-display text-xs font-bold uppercase tracking-wider text-stone-500 dark:text-slate-400">
              BondBox Account
            </div>
            <h2 className="font-display text-2xl font-extrabold tracking-tight text-stone-900 dark:text-white">
              Sign in to sync your games
            </h2>
            <p className="text-sm text-stone-600 dark:text-slate-300 leading-relaxed">
              Use your Google account to keep your profile, achievements, and match history across every device.
            </p>
          </div>
          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            aria-label="Close sign in dialog"
            className="min-h-[40px] min-w-[40px] rounded-xl flex items-center justify-center text-stone-500 hover:bg-stone-100 dark:hover:bg-slate-800 cursor-pointer shrink-0 disabled:opacity-50"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Account Benefits */}
        <div className={`rounded-2xl p-4 space-y-3 ${theme.surfaceSubtle}`}>
          <div className="flex items-start gap-3">
            <Award className={`w-4 h-4 mt-0.5 shrink-0 ${theme.accentText}`} />
            <div className="text-xs leading-relaxed text-stone-700 dark:text-slate-200">
              <strong className="font-semibold text-stone-900 dark:text-white">Cross-device achievements</strong> — Your guest progress merges automatically when you sign in.
            </div>
          </div>
          <div className="flex items-start gap-3">
            <Cloud className={`w-4 h-4 mt-0.5 shrink-0 ${theme.accentText}`} />
            <div className="text-xs leading-relaxed text-stone-700 dark:text-slate-200">
              <strong className="font-semibold text-stone-900 dark:text-white">Saved Gaming Hub history</strong> — Keep all 26 Couples, Friends &amp; Party game records tied to your account.
            </div>
          </div>
          <div className="flex items-start gap-3">
            <Users className={`w-4 h-4 mt-0.5 shrink-0 ${theme.accentText}`} />
            <div className="text-xs leading-relaxed text-stone-700 dark:text-slate-200">
              <strong className="font-semibold text-stone-900 dark:text-white">Verified player identity</strong> — Join online rooms with your saved name and avatar from phone or desktop.
            </div>
          </div>
        </div>

        {errorMsg && (
          <div
            role="alert"
            className="rounded-xl px-3.5 py-2.5 text-xs font-medium text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-900/70"
          >
            {errorMsg}
          </div>
        )}

        <div className="space-y-2.5">
          <button
            type="button"
            disabled={submitting}
            onClick={handleGoogleSignIn}
            className={`w-full min-h-[48px] px-4 rounded-xl text-sm font-semibold flex items-center justify-center gap-2.5 transition-all cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed bg-white dark:bg-slate-900 text-stone-900 dark:text-white border border-stone-300 dark:border-slate-700 hover:bg-stone-50 dark:hover:bg-slate-800 shadow-xs`}
          >
            {submitting ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Signing in with Google...</span>
              </>
            ) : (
              <>
                <GoogleMark />
                <span>Continue with Google</span>
              </>
            )}
          </button>

          <button
            type="button"
            disabled={submitting}
            onClick={() => {
              sfx.click();
              onClose();
            }}
            className="w-full min-h-[42px] px-4 rounded-xl text-xs font-semibold text-stone-600 dark:text-slate-400 hover:text-stone-900 dark:hover:text-white hover:bg-stone-100/70 dark:hover:bg-slate-800/60 transition-colors cursor-pointer"
          >
            Continue as Guest for now
          </button>
        </div>

        <div className="flex items-center justify-center gap-1.5 text-[11px] text-stone-500 dark:text-slate-400">
          <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
          <span>Secured by Firebase Authentication · Private email never shared in rooms</span>
        </div>
      </div>
    </div>
  );
}
