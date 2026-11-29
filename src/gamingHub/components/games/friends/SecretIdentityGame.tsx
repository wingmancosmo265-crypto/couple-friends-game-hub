import { useState } from 'react';
import { Check, HelpCircle, UserCheck, X } from 'lucide-react';
import { getModeTheme } from '../../../../components/ThemeHelpers';
import { sfx } from '../../../../lib/sound';
import { SECRET_IDENTITIES } from '../../../data/friendsPrompts';
import { applyVerifiedPointDeltas, isGuessMatch } from '../../../engine/scoring';
import type { HubGameComponentProps } from '../../../types';
import { PassPlayGate } from '../../PassPlayGate';

interface QaItem {
  id: string;
  askerName: string;
  question: string;
  answer: 'yes' | 'no' | null;
}

interface SecretIdentityPayload {
  roundIndex: number;
  personaIndex: number;
  qaLog: QaItem[];
  showHint: boolean;
  resolved: boolean;
  winnerName: string | null;
  passReady: boolean;
}

const TOTAL_ROUNDS = 4;

function readPayload(raw: Record<string, unknown>): SecretIdentityPayload {
  return {
    roundIndex: Number(raw.roundIndex) || 0,
    personaIndex: Number(raw.personaIndex) || 0,
    qaLog: Array.isArray(raw.qaLog) ? (raw.qaLog as QaItem[]) : [],
    showHint: Boolean(raw.showHint),
    resolved: Boolean(raw.resolved),
    winnerName: typeof raw.winnerName === 'string' ? raw.winnerName : null,
    passReady: Boolean(raw.passReady),
  };
}

export function SecretIdentityGame({
  session,
  localPlayerId,
  onUpdateSession,
  onFinishGame,
}: HubGameComponentProps) {
  const theme = getModeTheme('friends');
  const state = readPayload(session.payload);
  const [questionDraft, setQuestionDraft] = useState('');
  const [guessDraft, setGuessDraft] = useState('');
  const [wrongGuessNote, setWrongGuessNote] = useState<string | null>(null);

  const holder = session.players[state.roundIndex % session.players.length];
  const persona = SECRET_IDENTITIES[(state.personaIndex + state.roundIndex) % SECRET_IDENTITIES.length];
  const isPassPlay = session.playMode === 'passplay';
  const isHolder = isPassPlay ? false : localPlayerId === holder.id;
  const me = session.players.find((p) => p.id === localPlayerId) ?? session.players[0];

  const askQuestion = (e: React.FormEvent) => {
    e.preventDefault();
    if (!questionDraft.trim()) return;
    sfx.click();
    const q: QaItem = {
      id: `q-${Date.now().toString(36)}`,
      askerName: isPassPlay ? 'Group' : me.name,
      question: questionDraft.trim().slice(0, 120),
      answer: null,
    };
    setQuestionDraft('');
    onUpdateSession((prev) => {
      const cur = readPayload(prev.payload);
      return {
        ...prev,
        payload: { ...cur, qaLog: [...cur.qaLog.slice(-14), q] },
      };
    });
  };

  const answerQuestion = (qId: string, ans: 'yes' | 'no') => {
    sfx.click();
    onUpdateSession((prev) => {
      const cur = readPayload(prev.payload);
      return {
        ...prev,
        payload: {
          ...cur,
          qaLog: cur.qaLog.map((item) => (item.id === qId ? { ...item, answer: ans } : item)),
        },
      };
    });
  };

  const submitGuess = (e: React.FormEvent) => {
    e.preventDefault();
    if (!guessDraft.trim()) return;
    const guess = guessDraft.trim();
    setGuessDraft('');

    if (isGuessMatch(guess, persona.persona)) {
      sfx.win();
      setWrongGuessNote(null);
      const guesserId = isPassPlay
        ? session.players[(state.roundIndex + 1) % session.players.length].id
        : me.id;
      const guesserName =
        session.players.find((p) => p.id === guesserId)?.name ?? 'Detective';

      onUpdateSession((prev) => ({
        ...prev,
        players: applyVerifiedPointDeltas(prev.players, {
          [guesserId]: state.showHint ? 110 : 160,
          [holder.id]: 60,
        }),
        payload: {
          ...readPayload(prev.payload),
          resolved: true,
          winnerName: guesserName,
        },
      }));
    } else {
      sfx.click();
      setWrongGuessNote(`"${guess}" isn’t it — ask another Yes/No question!`);
    }
  };

  const revealAndSkip = () => {
    sfx.click();
    onUpdateSession((prev) => ({
      ...prev,
      players: applyVerifiedPointDeltas(prev.players, { [holder.id]: 120 }),
      payload: {
        ...readPayload(prev.payload),
        resolved: true,
        winnerName: null,
      },
    }));
  };

  const nextRound = () => {
    sfx.click();
    setWrongGuessNote(null);
    if (state.roundIndex + 1 >= TOTAL_ROUNDS) {
      onFinishGame(
        {
          headline: 'All Secret Identities Unmasked!',
          subheadline: `Played ${TOTAL_ROUNDS} rounds of Yes/No deduction.`,
          highlights: [
            `Unmasked ${TOTAL_ROUNDS} secret personas using Yes/No clues.`,
            'Solving without hints awarded +160 bonus detective points.',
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
        roundIndex: state.roundIndex + 1,
        personaIndex: state.personaIndex,
        qaLog: [],
        showHint: false,
        resolved: false,
        winnerName: null,
        passReady: false,
      },
    }));
  };

  if (isPassPlay && !state.passReady && !state.resolved) {
    return (
      <PassPlayGate
        player={holder}
        category="friends"
        subtitle={`Round ${state.roundIndex + 1}/${TOTAL_ROUNDS} · Peek at your Secret Identity alone! Memorize it, then hand the screen to the group to ask Yes/No questions.`}
        actionLabel="View My Secret Identity"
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
        <span>Identity {state.roundIndex + 1} of {TOTAL_ROUNDS}</span>
        <span className={theme.accentText}>Secret Holder: {holder.avatar} {holder.name}</span>
      </div>

      <div className={`rounded-3xl p-6 sm:p-8 space-y-5 ${theme.surface}`}>
        <div className="text-center space-y-2">
          <div className={`w-11 h-11 rounded-2xl mx-auto flex items-center justify-center ${theme.accentSoftBg} ${theme.accentText}`}>
            <UserCheck className="w-5 h-5" />
          </div>
          <p className="text-xs font-bold uppercase tracking-wider text-indigo-500">
            Category: {persona.category}
          </p>

          {isHolder || state.resolved ? (
            <div className="space-y-1">
              <div className="text-xs text-stone-500 dark:text-slate-400">Secret Identity</div>
              <h2 className="font-display text-2xl sm:text-3xl font-extrabold text-stone-900 dark:text-white">
                {persona.persona}
              </h2>
            </div>
          ) : (
            <div className="space-y-1">
              <h2 className="font-display text-xl sm:text-2xl font-extrabold text-stone-900 dark:text-white">
                Who is {holder.name} secretly pretending to be?
              </h2>
              {isPassPlay && (
                <details className="text-xs text-stone-500 cursor-pointer pt-1">
                  <summary className="font-semibold text-indigo-600 dark:text-indigo-400">
                    {holder.name} only: tap to peek at your card again
                  </summary>
                  <p className="mt-1 font-bold text-stone-900 dark:text-white">
                    {persona.persona} ({persona.hint})
                  </p>
                </details>
              )}
            </div>
          )}
        </div>

        {/* Hint toggle */}
        {!state.resolved && (
          <div className="text-center">
            {state.showHint ? (
              <p className="text-xs font-semibold px-3 py-2 rounded-xl bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 inline-block">
                Hint: {persona.hint}
              </p>
            ) : (
              <button
                type="button"
                onClick={() => {
                  sfx.click();
                  onUpdateSession((prev) => ({
                    ...prev,
                    payload: { ...readPayload(prev.payload), showHint: true },
                  }));
                }}
                className={`min-h-[34px] px-3 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer ${theme.secondaryBtn}`}
              >
                <HelpCircle className="w-3.5 h-3.5" />
                <span>Unlock Hint (110 pts instead of 160)</span>
              </button>
            )}
          </div>
        )}

        {/* Yes/No Q&A Log */}
        <div className={`rounded-2xl p-4 space-y-2.5 ${theme.surfaceSubtle}`}>
          <div className="text-xs font-bold uppercase tracking-wider text-stone-500 dark:text-slate-400">
            Yes / No Question Log ({state.qaLog.length})
          </div>
          {state.qaLog.length === 0 ? (
            <p className="text-xs text-stone-500 dark:text-slate-400">
              Ask yes/no questions below (e.g., “Are you a real person?”, “Are you from a movie?”).
            </p>
          ) : (
            <div className="space-y-2 max-h-48 overflow-y-auto">
              {state.qaLog.map((item) => (
                <div
                  key={item.id}
                  className="rounded-xl p-2.5 bg-white dark:bg-slate-900/70 border border-slate-200/70 dark:border-slate-800 flex items-center justify-between gap-2 text-xs"
                >
                  <span className="text-stone-800 dark:text-slate-200">
                    <strong>{item.askerName}:</strong> {item.question}
                  </span>
                  {item.answer ? (
                    <span
                      className={`px-2 py-0.5 rounded-md font-bold uppercase shrink-0 ${
                        item.answer === 'yes'
                          ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300'
                          : 'bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-300'
                      }`}
                    >
                      {item.answer}
                    </span>
                  ) : isPassPlay || isHolder ? (
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => answerQuestion(item.id, 'yes')}
                        className="px-2 py-1 rounded-md bg-emerald-600 text-white font-bold cursor-pointer flex items-center gap-0.5"
                      >
                        <Check className="w-3 h-3" /> Yes
                      </button>
                      <button
                        type="button"
                        onClick={() => answerQuestion(item.id, 'no')}
                        className="px-2 py-1 rounded-md bg-rose-600 text-white font-bold cursor-pointer flex items-center gap-0.5"
                      >
                        <X className="w-3 h-3" /> No
                      </button>
                    </div>
                  ) : (
                    <span className="text-stone-400 shrink-0">Pending...</span>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        {!state.resolved ? (
          <div className="space-y-3">
            {(!isHolder || isPassPlay) && (
              <>
                <form onSubmit={askQuestion} className="flex gap-2">
                  <input
                    type="text"
                    maxLength={120}
                    value={questionDraft}
                    onChange={(e) => setQuestionDraft(e.target.value)}
                    placeholder="Ask a Yes/No question..."
                    className="flex-1 min-h-[44px] px-3.5 rounded-xl text-sm bg-stone-50 dark:bg-slate-950/60 border border-stone-200 dark:border-slate-700 dark:text-white"
                  />
                  <button
                    type="submit"
                    className={`min-h-[44px] px-4 rounded-xl text-xs font-semibold cursor-pointer shrink-0 ${theme.secondaryBtn}`}
                  >
                    Ask
                  </button>
                </form>

                <form onSubmit={submitGuess} className="flex gap-2">
                  <input
                    type="text"
                    maxLength={60}
                    value={guessDraft}
                    onChange={(e) => setGuessDraft(e.target.value)}
                    placeholder="Ready to guess the Secret Identity?"
                    className="flex-1 min-h-[44px] px-3.5 rounded-xl text-sm bg-stone-50 dark:bg-slate-950/60 border border-stone-200 dark:border-slate-700 dark:text-white"
                  />
                  <button
                    type="submit"
                    className={`min-h-[44px] px-5 rounded-xl text-xs font-semibold cursor-pointer shrink-0 ${theme.primaryBtn}`}
                  >
                    Guess!
                  </button>
                </form>
                {wrongGuessNote && (
                  <p className="text-xs font-semibold text-rose-600 dark:text-rose-400">{wrongGuessNote}</p>
                )}
              </>
            )}

            <button
              type="button"
              onClick={revealAndSkip}
              className="w-full text-xs font-semibold text-stone-500 hover:text-stone-800 dark:text-slate-400 dark:hover:text-white py-2 cursor-pointer"
            >
              Stumped? Reveal Identity (+120 pts to {holder.name})
            </button>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="rounded-2xl p-4 text-center text-sm font-semibold bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900/50 text-stone-900 dark:text-white">
              {state.winnerName
                ? `${state.winnerName} unmasked ${persona.persona}!`
                : `Nobody guessed ${persona.persona} — ${holder.name} wins +120 pts!`}
            </div>
            <button
              type="button"
              onClick={nextRound}
              className={`w-full min-h-[48px] rounded-xl font-semibold text-sm cursor-pointer ${theme.primaryBtn}`}
            >
              {state.roundIndex + 1 >= TOTAL_ROUNDS ? 'See Final Standings' : 'Next Secret Identity →'}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
