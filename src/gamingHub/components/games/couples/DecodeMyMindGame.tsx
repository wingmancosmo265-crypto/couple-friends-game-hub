import { useState } from 'react';
import { Brain, Check, Eye, Sparkles } from 'lucide-react';
import { getModeTheme } from '../../../../components/ThemeHelpers';
import { sfx } from '../../../../lib/sound';
import { DECODE_MY_MIND_IDEAS } from '../../../data/couplesPrompts';
import { applyVerifiedPointDeltas, isGuessMatch } from '../../../engine/scoring';
import type { HubGameComponentProps } from '../../../types';
import { PassPlayGate } from '../../PassPlayGate';

interface DecodePayload {
  roundIndex: number;
  phase: 'encode' | 'decode' | 'reveal';
  secretThought: string;
  hint1: string;
  hint2: string;
  hintsRevealed: number;
  guess: string;
  matched: boolean;
  pointsAwarded: number;
  passReady: boolean;
  decodedCount: number;
}

const TOTAL_ROUNDS = 4;

function readPayload(raw: Record<string, unknown>): DecodePayload {
  return {
    roundIndex: Number(raw.roundIndex) || 0,
    phase: raw.phase === 'decode' || raw.phase === 'reveal' ? raw.phase : 'encode',
    secretThought: String(raw.secretThought || ''),
    hint1: String(raw.hint1 || ''),
    hint2: String(raw.hint2 || ''),
    hintsRevealed: Number(raw.hintsRevealed) || 0,
    guess: String(raw.guess || ''),
    matched: Boolean(raw.matched),
    pointsAwarded: Number(raw.pointsAwarded) || 0,
    passReady: Boolean(raw.passReady),
    decodedCount: Number(raw.decodedCount) || 0,
  };
}

export function DecodeMyMindGame({
  session,
  localPlayerId,
  onUpdateSession,
  onFinishGame,
}: HubGameComponentProps) {
  const theme = getModeTheme('couples');
  const state = readPayload(session.payload);
  const [thoughtInput, setThoughtInput] = useState('');
  const [hint1Input, setHint1Input] = useState('');
  const [hint2Input, setHint2Input] = useState('');
  const [guessInput, setGuessInput] = useState('');

  const isPassPlay = session.playMode === 'passplay';
  const thinker = session.players[state.roundIndex % session.players.length];
  const decoder = session.players[(state.roundIndex + 1) % session.players.length] ?? thinker;
  const idea = DECODE_MY_MIND_IDEAS[state.roundIndex % DECODE_MY_MIND_IDEAS.length];

  const isMyEncodeTurn = isPassPlay || localPlayerId === thinker.id;
  const isMyDecodeTurn = isPassPlay || localPlayerId === decoder.id;

  const handleEncodeSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!thoughtInput.trim() || !hint1Input.trim()) return;
    sfx.click();
    const s = thoughtInput.trim().slice(0, 100);
    const h1 = hint1Input.trim().slice(0, 100);
    const h2 = hint2Input.trim().slice(0, 100) || 'Think about something we both love!';
    setThoughtInput('');
    setHint1Input('');
    setHint2Input('');

    onUpdateSession((prev) => ({
      ...prev,
      turnPlayerId: decoder.id,
      payload: {
        ...readPayload(prev.payload),
        phase: 'decode',
        secretThought: s,
        hint1: h1,
        hint2: h2,
        hintsRevealed: 1,
        guess: '',
        passReady: false,
      },
    }));
  };

  const handleDecodeSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!guessInput.trim()) return;
    const guess = guessInput.trim().slice(0, 100);
    setGuessInput('');
    const autoMatch = isGuessMatch(guess, state.secretThought);
    const pts = autoMatch ? (state.hintsRevealed <= 1 ? 180 : 130) : 30;
    if (autoMatch) sfx.win();
    else sfx.click();

    onUpdateSession((prev) => {
      const cur = readPayload(prev.payload);
      const deltas: Record<string, number> = {
        [decoder.id]: pts,
        [thinker.id]: autoMatch ? 100 : 40,
      };
      return {
        ...prev,
        players: applyVerifiedPointDeltas(prev.players, deltas),
        payload: {
          ...cur,
          phase: 'reveal',
          guess,
          matched: autoMatch,
          pointsAwarded: pts,
          decodedCount: cur.decodedCount + (autoMatch ? 1 : 0),
        },
      };
    });
  };

  const markCloseEnough = () => {
    if (state.matched) return;
    sfx.win();
    onUpdateSession((prev) => {
      const cur = readPayload(prev.payload);
      if (cur.matched) return prev;
      return {
        ...prev,
        players: applyVerifiedPointDeltas(prev.players, {
          [decoder.id]: 110,
          [thinker.id]: 60,
        }),
        payload: {
          ...cur,
          matched: true,
          pointsAwarded: cur.pointsAwarded + 110,
          decodedCount: cur.decodedCount + 1,
        },
      };
    });
  };

  const handleNext = () => {
    sfx.click();
    if (state.roundIndex + 1 >= TOTAL_ROUNDS) {
      const pct = Math.round((state.decodedCount / TOTAL_ROUNDS) * 100);
      onFinishGame(
        {
          headline: pct >= 75 ? 'Certified Mind Readers!' : 'Deep Connection Unlocked',
          subheadline: `You decoded ${state.decodedCount} of ${TOTAL_ROUNDS} secret thoughts & memories.`,
          compatibilityPercent: Math.max(40, pct),
          highlights: [
            `${state.decodedCount}/${TOTAL_ROUNDS} thoughts successfully decoded.`,
            'Both partners took turns encoding and decoding memories.',
          ],
        },
        session.players
      );
      return;
    }

    onUpdateSession((prev) => ({
      ...prev,
      round: state.roundIndex + 1,
      payload: {
        ...readPayload(prev.payload),
        roundIndex: state.roundIndex + 1,
        phase: 'encode',
        secretThought: '',
        hint1: '',
        hint2: '',
        hintsRevealed: 0,
        guess: '',
        matched: false,
        pointsAwarded: 0,
        passReady: false,
      },
    }));
  };

  if (isPassPlay && state.phase === 'encode' && !state.passReady) {
    return (
      <PassPlayGate
        player={thinker}
        category="couples"
        subtitle={`Round ${state.roundIndex + 1}/${TOTAL_ROUNDS} · Enter a secret thought or memory without letting ${decoder.name} peek.`}
        onReady={() =>
          onUpdateSession((prev) => ({
            ...prev,
            payload: { ...readPayload(prev.payload), passReady: true },
          }))
        }
      />
    );
  }

  if (isPassPlay && state.phase === 'decode' && !state.passReady) {
    return (
      <PassPlayGate
        player={decoder}
        category="couples"
        subtitle={`${thinker.name} locked in a secret thought! Pass the device to ${decoder.name} to decode it.`}
        onReady={() =>
          onUpdateSession((prev) => ({
            ...prev,
            payload: { ...readPayload(prev.payload), passReady: true },
          }))
        }
      />
    );
  }

  return (
    <div className="max-w-2xl mx-auto space-y-5">
      <div className="flex items-center justify-between text-xs font-semibold text-stone-500 dark:text-slate-400">
        <span>Round {state.roundIndex + 1} of {TOTAL_ROUNDS}</span>
        <span className={theme.accentText}>
          Thinker: {thinker.avatar} {thinker.name} · Decoder: {decoder.avatar} {decoder.name}
        </span>
      </div>

      <div className={`rounded-3xl p-6 sm:p-8 space-y-6 ${theme.surface}`}>
        <div className="text-center space-y-1.5">
          <div className={`w-11 h-11 rounded-2xl mx-auto flex items-center justify-center ${theme.accentSoftBg} ${theme.accentText}`}>
            <Brain className="w-5 h-5" />
          </div>
          <p className="text-xs font-semibold uppercase tracking-wider text-rose-500">
            Prompt Theme: {idea.category}
          </p>
          <h2 className="font-display text-xl sm:text-2xl font-extrabold text-stone-900 dark:text-white">
            {state.phase === 'encode'
              ? `${thinker.name}, lock in your secret thought`
              : state.phase === 'decode'
              ? `${decoder.name}, decode ${thinker.name}’s mind!`
              : 'Mind Decode Reveal'}
          </h2>
        </div>

        {state.phase === 'encode' && (
          isMyEncodeTurn ? (
            <form onSubmit={handleEncodeSubmit} className="space-y-4">
              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-stone-700 dark:text-slate-300">
                  Your Secret Thought / Memory
                </label>
                <input
                  type="text"
                  required
                  maxLength={100}
                  value={thoughtInput}
                  onChange={(e) => setThoughtInput(e.target.value)}
                  placeholder={`e.g., ${idea.example}`}
                  className="w-full min-h-[46px] px-4 rounded-xl text-sm bg-stone-50 dark:bg-slate-950/60 border border-stone-200 dark:border-slate-700 dark:text-white"
                />
              </div>
              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-stone-700 dark:text-slate-300">
                  Hint 1 (Subtle clue)
                </label>
                <input
                  type="text"
                  required
                  maxLength={100}
                  value={hint1Input}
                  onChange={(e) => setHint1Input(e.target.value)}
                  placeholder="Give a small clue without giving it away..."
                  className="w-full min-h-[46px] px-4 rounded-xl text-sm bg-stone-50 dark:bg-slate-950/60 border border-stone-200 dark:border-slate-700 dark:text-white"
                />
              </div>
              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-stone-700 dark:text-slate-300">
                  Hint 2 (Stronger backup clue)
                </label>
                <input
                  type="text"
                  maxLength={100}
                  value={hint2Input}
                  onChange={(e) => setHint2Input(e.target.value)}
                  placeholder="Optional extra hint if they get stuck..."
                  className="w-full min-h-[46px] px-4 rounded-xl text-sm bg-stone-50 dark:bg-slate-950/60 border border-stone-200 dark:border-slate-700 dark:text-white"
                />
              </div>
              <button
                type="submit"
                className={`w-full min-h-[48px] rounded-xl font-semibold text-sm cursor-pointer ${theme.primaryBtn}`}
              >
                Seal Thought &amp; Send to {decoder.name}
              </button>
            </form>
          ) : (
            <div className={`rounded-2xl p-6 text-center text-sm text-stone-600 dark:text-slate-300 ${theme.surfaceSubtle}`}>
              {thinker.avatar} <strong>{thinker.name}</strong> is encoding a secret memory for you to decode...
            </div>
          )
        )}

        {state.phase === 'decode' && (
          <div className="space-y-4">
            <div className={`rounded-2xl p-4 space-y-2.5 ${theme.surfaceSubtle}`}>
              <div className="text-xs font-bold uppercase tracking-wider text-rose-500">
                Clue 1
              </div>
              <p className="text-sm font-semibold text-stone-900 dark:text-white">“{state.hint1}”</p>
              {state.hintsRevealed >= 2 ? (
                <div className="pt-2 border-t border-rose-200/50 dark:border-rose-900/40">
                  <div className="text-xs font-bold uppercase tracking-wider text-violet-500">
                    Clue 2
                  </div>
                  <p className="text-sm font-semibold text-stone-900 dark:text-white mt-1">
                    “{state.hint2}”
                  </p>
                </div>
              ) : isMyDecodeTurn ? (
                <button
                  type="button"
                  onClick={() => {
                    sfx.click();
                    onUpdateSession((prev) => ({
                      ...prev,
                      payload: { ...readPayload(prev.payload), hintsRevealed: 2 },
                    }));
                  }}
                  className={`mt-2 min-h-[36px] px-3 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer ${theme.secondaryBtn}`}
                >
                  <Eye className="w-3.5 h-3.5" />
                  <span>Reveal Clue 2 (130 pts instead of 180)</span>
                </button>
              ) : null}
            </div>

            {isMyDecodeTurn ? (
              <form onSubmit={handleDecodeSubmit} className="space-y-3">
                <input
                  type="text"
                  required
                  maxLength={100}
                  value={guessInput}
                  onChange={(e) => setGuessInput(e.target.value)}
                  placeholder="Type your guess..."
                  className="w-full min-h-[48px] px-4 rounded-xl text-sm bg-stone-50 dark:bg-slate-950/60 border border-stone-200 dark:border-slate-700 dark:text-white"
                />
                <button
                  type="submit"
                  className={`w-full min-h-[48px] rounded-xl font-semibold text-sm cursor-pointer ${theme.primaryBtn}`}
                >
                  Lock In Decode Guess
                </button>
              </form>
            ) : (
              <div className="text-center text-sm text-stone-500 dark:text-slate-400">
                Waiting for {decoder.avatar} <strong>{decoder.name}</strong> to guess...
              </div>
            )}
          </div>
        )}

        {state.phase === 'reveal' && (
          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className={`rounded-2xl p-4 space-y-1 ${theme.surfaceSubtle}`}>
                <div className="text-xs font-semibold text-stone-500">Secret Thought</div>
                <div className="text-base font-bold text-stone-900 dark:text-white">
                  “{state.secretThought}”
                </div>
              </div>
              <div className={`rounded-2xl p-4 space-y-1 ${theme.surfaceSubtle}`}>
                <div className="text-xs font-semibold text-stone-500">{decoder.name}’s Guess</div>
                <div className="text-base font-bold text-stone-900 dark:text-white">
                  “{state.guess}”
                </div>
              </div>
            </div>

            <div className="rounded-2xl p-4 bg-rose-50/80 dark:bg-rose-950/30 border border-rose-200/70 dark:border-rose-900/50 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-sm font-bold text-stone-900 dark:text-white">
                {state.matched ? (
                  <>
                    <Sparkles className="w-4 h-4 text-rose-500" />
                    <span>Decoded! +{state.pointsAwarded} pts</span>
                  </>
                ) : (
                  <span>Close call! +{state.pointsAwarded} pts</span>
                )}
              </div>
              {!state.matched && (isPassPlay || localPlayerId === thinker.id) && (
                <button
                  type="button"
                  onClick={markCloseEnough}
                  className={`min-h-[36px] px-3 rounded-lg text-xs font-semibold flex items-center gap-1 cursor-pointer ${theme.secondaryBtn}`}
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>Count It! (+110)</span>
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={handleNext}
              className={`w-full min-h-[48px] rounded-xl font-semibold text-sm cursor-pointer ${theme.primaryBtn}`}
            >
              {state.roundIndex + 1 >= TOTAL_ROUNDS ? 'View Final Results' : 'Swap Roles & Next Round →'}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
