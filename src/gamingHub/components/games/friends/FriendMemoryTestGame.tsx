import { useState } from 'react';
import { BookOpen, CheckCircle2 } from 'lucide-react';
import { getModeTheme } from '../../../../components/ThemeHelpers';
import { sfx } from '../../../../lib/sound';
import { FRIEND_MEMORY_STARTERS } from '../../../data/friendsPrompts';
import { applyVerifiedPointDeltas } from '../../../engine/scoring';
import type { HubGameComponentProps } from '../../../types';
import { PassPlayGate } from '../../PassPlayGate';

interface MemoryTestPayload {
  roundIndex: number;
  phase: 'author' | 'answer' | 'reveal';
  question: string;
  options: [string, string, string, string];
  correctIndex: number;
  answers: Record<string, number>;
  passIndex: number;
  passReady: boolean;
}

const TOTAL_ROUNDS = 5;

function readPayload(raw: Record<string, unknown>): MemoryTestPayload {
  const idx = Number(raw.roundIndex) || 0;
  const starter = FRIEND_MEMORY_STARTERS[idx % FRIEND_MEMORY_STARTERS.length];
  return {
    roundIndex: idx,
    phase: raw.phase === 'answer' || raw.phase === 'reveal' ? raw.phase : 'author',
    question: typeof raw.question === 'string' && raw.question ? raw.question : starter.prompt,
    options: Array.isArray(raw.options) && raw.options.length === 4
      ? (raw.options as [string, string, string, string])
      : starter.options,
    correctIndex: Number(raw.correctIndex) || 0,
    answers: (raw.answers as Record<string, number>) || {},
    passIndex: Number(raw.passIndex) || 0,
    passReady: Boolean(raw.passReady),
  };
}

export function FriendMemoryTestGame({
  session,
  localPlayerId,
  onUpdateSession,
  onFinishGame,
}: HubGameComponentProps) {
  const theme = getModeTheme('friends');
  const state = readPayload(session.payload);
  const starter = FRIEND_MEMORY_STARTERS[state.roundIndex % FRIEND_MEMORY_STARTERS.length];

  const [questionDraft, setQuestionDraft] = useState(starter.prompt);
  const [optsDraft, setOptsDraft] = useState<[string, string, string, string]>([...starter.options]);
  const [correctDraft, setCorrectDraft] = useState<number>(0);

  const isPassPlay = session.playMode === 'passplay';
  const quizMaster = session.players[state.roundIndex % session.players.length];
  const guessers = session.players.filter((p) => p.id !== quizMaster.id);
  const activeGuesser = isPassPlay
    ? guessers[state.passIndex % Math.max(1, guessers.length)]
    : session.players.find((p) => p.id === localPlayerId);

  const isQuizMaster = isPassPlay ? state.phase === 'author' : localPlayerId === quizMaster.id;

  const lockQuestion = (e: React.FormEvent) => {
    e.preventDefault();
    if (!questionDraft.trim() || optsDraft.some((o) => !o.trim())) return;
    sfx.click();
    onUpdateSession((prev) => ({
      ...prev,
      payload: {
        ...readPayload(prev.payload),
        phase: 'answer',
        question: questionDraft.trim().slice(0, 140),
        options: optsDraft.map((o) => o.trim().slice(0, 70)) as [string, string, string, string],
        correctIndex: correctDraft,
        answers: {},
        passIndex: 0,
        passReady: false,
      },
    }));
  };

  const submitGuess = (optIdx: number) => {
    if (!activeGuesser || activeGuesser.id === quizMaster.id) return;
    sfx.click();

    onUpdateSession((prev) => {
      const cur = readPayload(prev.payload);
      const nextAnswers = { ...cur.answers, [activeGuesser.id]: optIdx };
      const allGuessers = prev.players.filter((p) => p.id !== quizMaster.id);
      const allIn = allGuessers.every((p) => typeof nextAnswers[p.id] === 'number');
      let nextPlayers = prev.players;

      if (allIn) {
        const deltas: Record<string, number> = {};
        let rightCount = 0;
        for (const g of allGuessers) {
          if (nextAnswers[g.id] === cur.correctIndex) {
            deltas[g.id] = 120;
            rightCount += 1;
          } else {
            deltas[g.id] = 20;
          }
        }
        deltas[quizMaster.id] = 60 + rightCount * 20;
        nextPlayers = applyVerifiedPointDeltas(prev.players, deltas);
        sfx.win();
      }

      return {
        ...prev,
        players: nextPlayers,
        payload: {
          ...cur,
          answers: nextAnswers,
          phase: allIn ? 'reveal' : 'answer',
          passIndex: allIn ? 0 : Math.min(allGuessers.length - 1, cur.passIndex + 1),
          passReady: false,
        },
      };
    });
  };

  const nextRound = () => {
    sfx.click();
    if (state.roundIndex + 1 >= TOTAL_ROUNDS) {
      onFinishGame(
        {
          headline: 'Crew Lore Master Crowned!',
          subheadline: `Tested your friend group across ${TOTAL_ROUNDS} shared memory rounds.`,
          highlights: [
            `Completed all ${TOTAL_ROUNDS} group memory trivia questions.`,
            'Each friend took turns hosting group lore questions.',
          ],
        },
        session.players
      );
      return;
    }

    const nextIdx = state.roundIndex + 1;
    const nextStarter = FRIEND_MEMORY_STARTERS[nextIdx % FRIEND_MEMORY_STARTERS.length];
    setQuestionDraft(nextStarter.prompt);
    setOptsDraft([...nextStarter.options]);
    setCorrectDraft(0);

    onUpdateSession((prev) => ({
      ...prev,
      round: nextIdx,
      payload: {
        roundIndex: nextIdx,
        phase: 'author',
        question: nextStarter.prompt,
        options: nextStarter.options,
        correctIndex: 0,
        answers: {},
        passIndex: 0,
        passReady: false,
      },
    }));
  };

  if (isPassPlay && state.phase === 'author' && !state.passReady) {
    return (
      <PassPlayGate
        player={quizMaster}
        category="friends"
        subtitle={`Round ${state.roundIndex + 1}/${TOTAL_ROUNDS} · Pick or customize a group memory question and mark the true answer.`}
        onReady={() =>
          onUpdateSession((prev) => ({
            ...prev,
            payload: { ...readPayload(prev.payload), passReady: true },
          }))
        }
      />
    );
  }

  if (isPassPlay && state.phase === 'answer' && !state.passReady && activeGuesser) {
    return (
      <PassPlayGate
        player={activeGuesser}
        category="friends"
        subtitle={`Answer ${quizMaster.name}’s group memory question secretly!`}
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
        <span>Memory {state.roundIndex + 1} of {TOTAL_ROUNDS}</span>
        <span className={theme.accentText}>Lore Host: {quizMaster.avatar} {quizMaster.name}</span>
      </div>

      <div className={`rounded-3xl p-6 sm:p-8 space-y-5 ${theme.surface}`}>
        <div className="flex items-center gap-2 text-indigo-600 dark:text-indigo-400 text-xs font-bold uppercase tracking-wider">
          <BookOpen className="w-4 h-4" />
          <span>Friend Group Memory Test</span>
        </div>

        {state.phase === 'author' && (
          isQuizMaster ? (
            <form onSubmit={lockQuestion} className="space-y-4">
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-stone-700 dark:text-slate-300">
                  Group Memory Question (edit or keep starter)
                </label>
                <input
                  type="text"
                  required
                  maxLength={140}
                  value={questionDraft}
                  onChange={(e) => setQuestionDraft(e.target.value)}
                  className="w-full min-h-[46px] px-4 rounded-xl text-sm bg-stone-50 dark:bg-slate-950/60 border border-stone-200 dark:border-slate-700 dark:text-white"
                />
              </div>
              <div className="space-y-2">
                <span className="text-xs font-semibold text-stone-700 dark:text-slate-300">
                  Options (tap circle to mark the true answer)
                </span>
                {optsDraft.map((opt, idx) => (
                  <div key={idx} className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setCorrectDraft(idx)}
                      className={`w-9 h-9 rounded-xl text-xs font-bold shrink-0 cursor-pointer border ${
                        correctDraft === idx
                          ? 'bg-emerald-500 text-white border-emerald-500'
                          : 'bg-stone-100 dark:bg-slate-800 text-stone-500 border-stone-200 dark:border-slate-700'
                      }`}
                    >
                      {correctDraft === idx ? '✓' : idx + 1}
                    </button>
                    <input
                      type="text"
                      required
                      maxLength={70}
                      value={opt}
                      onChange={(e) => {
                        const copy = [...optsDraft] as [string, string, string, string];
                        copy[idx] = e.target.value;
                        setOptsDraft(copy);
                      }}
                      className="flex-1 min-h-[42px] px-3.5 rounded-xl text-sm bg-stone-50 dark:bg-slate-950/60 border border-stone-200 dark:border-slate-700 dark:text-white"
                    />
                  </div>
                ))}
              </div>
              <button
                type="submit"
                className={`w-full min-h-[48px] rounded-xl font-semibold text-sm cursor-pointer ${theme.primaryBtn}`}
              >
                Launch Memory Question to Group
              </button>
            </form>
          ) : (
            <div className={`rounded-2xl p-6 text-center text-sm text-stone-600 dark:text-slate-300 ${theme.surfaceSubtle}`}>
              {quizMaster.avatar} <strong>{quizMaster.name}</strong> is picking a group memory question...
            </div>
          )
        )}

        {state.phase === 'answer' && (
          <div className="space-y-4">
            <h2 className="font-display text-xl sm:text-2xl font-extrabold text-stone-900 dark:text-white">
              {state.question}
            </h2>
            {(!isPassPlay && localPlayerId === quizMaster.id) ||
            (!isPassPlay && activeGuesser && typeof state.answers[activeGuesser.id] === 'number') ? (
              <div className={`rounded-2xl p-6 text-center space-y-2 ${theme.surfaceSubtle}`}>
                <CheckCircle2 className="w-7 h-7 mx-auto text-emerald-500" />
                <p className="text-sm font-bold text-stone-900 dark:text-white">
                  {localPlayerId === quizMaster.id ? 'Waiting for friends to answer...' : 'Answer locked in!'}
                </p>
                <p className="text-xs text-stone-500 dark:text-slate-400">
                  {Object.keys(state.answers).length}/{guessers.length} guesses submitted
                </p>
              </div>
            ) : (
              <div className="space-y-2.5">
                {state.options.map((opt, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => submitGuess(idx)}
                    className={`w-full text-left rounded-xl p-4 text-sm font-semibold border border-slate-200 dark:border-slate-800 hover:border-indigo-400 dark:hover:border-indigo-600 cursor-pointer ${theme.surfaceSubtle}`}
                  >
                    {opt}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {state.phase === 'reveal' && (
          <div className="space-y-4">
            <h2 className="font-display text-xl font-extrabold text-stone-900 dark:text-white">
              {state.question}
            </h2>
            <div className="space-y-2">
              {state.options.map((opt, idx) => {
                const isRight = idx === state.correctIndex;
                const pickers = guessers.filter((p) => state.answers[p.id] === idx);
                return (
                  <div
                    key={idx}
                    className={`rounded-xl p-3.5 text-sm font-semibold border flex items-center justify-between gap-2 ${
                      isRight
                        ? 'border-emerald-500 bg-emerald-50 dark:bg-emerald-950/40 text-stone-900 dark:text-white'
                        : 'border-slate-200 dark:border-slate-800 text-stone-600 dark:text-slate-300'
                    }`}
                  >
                    <span>
                      {isRight ? '✓ ' : ''}
                      {opt}
                    </span>
                    <span className="text-xs">{pickers.map((p) => `${p.avatar} ${p.name}`).join(', ')}</span>
                  </div>
                );
              })}
            </div>
            <button
              type="button"
              onClick={nextRound}
              className={`w-full min-h-[48px] rounded-xl font-semibold text-sm cursor-pointer ${theme.primaryBtn}`}
            >
              {state.roundIndex + 1 >= TOTAL_ROUNDS ? 'View Final Lore Scores' : 'Next Memory Question →'}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
