import { CheckCircle2, HelpCircle, Smile } from 'lucide-react';
import { getModeTheme } from '../../../../components/ThemeHelpers';
import { sfx } from '../../../../lib/sound';
import { EMOJI_DECODE_PUZZLES } from '../../../data/everyonePrompts';
import { applyVerifiedPointDeltas } from '../../../engine/scoring';
import type { HubGameComponentProps } from '../../../types';
import { HubTimerBar, PassPlayGate } from '../../PassPlayGate';

interface EmojiDecodePayload {
  roundIndex: number;
  startedAt: number | null;
  answers: Record<string, { choice: number; timeBonus: number }>;
  revealed: boolean;
  showHint: boolean;
  passIndex: number;
  passReady: boolean;
}

const TOTAL_ROUNDS = 6;
const ROUND_SECONDS = 30;

function readPayload(raw: Record<string, unknown>): EmojiDecodePayload {
  return {
    roundIndex: Number(raw.roundIndex) || 0,
    startedAt: typeof raw.startedAt === 'number' ? raw.startedAt : Date.now(),
    answers: (raw.answers as Record<string, { choice: number; timeBonus: number }>) || {},
    revealed: Boolean(raw.revealed),
    showHint: Boolean(raw.showHint),
    passIndex: Number(raw.passIndex) || 0,
    passReady: Boolean(raw.passReady),
  };
}

export function EmojiDecodeGame({
  session,
  localPlayerId,
  onUpdateSession,
  onFinishGame,
}: HubGameComponentProps) {
  const theme = getModeTheme('friends');
  const state = readPayload(session.payload);
  const puzzle = EMOJI_DECODE_PUZZLES[state.roundIndex % EMOJI_DECODE_PUZZLES.length];
  const isPassPlay = session.playMode === 'passplay';

  const activePlayer = isPassPlay
    ? session.players[state.passIndex % session.players.length]
    : session.players.find((p) => p.id === localPlayerId) ?? session.players[0];

  const myAnswer = activePlayer ? state.answers[activePlayer.id] : undefined;

  const lockChoice = (choiceIdx: number) => {
    if (!activePlayer || state.revealed) return;
    sfx.click();
    const elapsed = state.startedAt ? (Date.now() - state.startedAt) / 1000 : 15;
    const rem = Math.max(0, Math.round(ROUND_SECONDS - elapsed));
    const timeBonus = Math.min(50, rem * 2);

    onUpdateSession((prev) => {
      const cur = readPayload(prev.payload);
      const nextAnswers = {
        ...cur.answers,
        [activePlayer.id]: { choice: choiceIdx, timeBonus },
      };
      const allIn = prev.players.every((p) => Boolean(nextAnswers[p.id]));
      let nextPlayers = prev.players;

      if (allIn && !cur.revealed) {
        const deltas: Record<string, number> = {};
        for (const p of prev.players) {
          const ans = nextAnswers[p.id];
          if (ans && ans.choice === puzzle.correctIndex) {
            deltas[p.id] = 100 + ans.timeBonus;
          }
        }
        nextPlayers = applyVerifiedPointDeltas(prev.players, deltas);
        sfx.win();
      }

      return {
        ...prev,
        players: nextPlayers,
        payload: {
          ...cur,
          answers: nextAnswers,
          revealed: allIn,
          passIndex: allIn ? 0 : Math.min(prev.players.length - 1, cur.passIndex + 1),
          passReady: false,
        },
      };
    });
  };

  const forceRevealOnTimeout = () => {
    if (state.revealed) return;
    onUpdateSession((prev) => {
      const cur = readPayload(prev.payload);
      if (cur.revealed) return prev;
      const deltas: Record<string, number> = {};
      for (const p of prev.players) {
        const ans = cur.answers[p.id];
        if (ans && ans.choice === puzzle.correctIndex) {
          deltas[p.id] = 100 + ans.timeBonus;
        }
      }
      return {
        ...prev,
        players: applyVerifiedPointDeltas(prev.players, deltas),
        payload: { ...cur, revealed: true },
      };
    });
  };

  const nextPuzzle = () => {
    sfx.click();
    if (state.roundIndex + 1 >= TOTAL_ROUNDS) {
      onFinishGame(
        {
          headline: 'Emoji Codebreakers!',
          subheadline: `Decoded ${TOTAL_ROUNDS} timed emoji puzzles across movies, idioms, and pop culture.`,
          highlights: [
            `Completed all ${TOTAL_ROUNDS} timed emoji puzzles.`,
            'Faster correct solves earned up to +50 speed bonus points.',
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
        startedAt: Date.now(),
        answers: {},
        revealed: false,
        showHint: false,
        passIndex: 0,
        passReady: false,
      },
    }));
  };

  if (isPassPlay && !state.revealed && !state.passReady && activePlayer) {
    return (
      <PassPlayGate
        player={activePlayer}
        category="everyone"
        subtitle={`Puzzle ${state.roundIndex + 1}/${TOTAL_ROUNDS} · Decode the emoji clue before time runs out!`}
        onReady={() =>
          onUpdateSession((prev) => ({
            ...prev,
            payload: { ...readPayload(prev.payload), passReady: true, startedAt: Date.now() },
          }))
        }
      />
    );
  }

  return (
    <div className="max-w-2xl mx-auto space-y-5">
      <div className="flex items-center justify-between text-xs font-semibold text-stone-500 dark:text-slate-400">
        <span>Puzzle {state.roundIndex + 1} of {TOTAL_ROUNDS}</span>
        <span className={theme.accentText}>{puzzle.category}</span>
      </div>

      <div className={`rounded-3xl p-6 sm:p-8 space-y-6 ${theme.surface}`}>
        <HubTimerBar
          totalSeconds={ROUND_SECONDS}
          startedAt={state.startedAt}
          running={!state.revealed}
          category="everyone"
          onExpire={forceRevealOnTimeout}
        />

        <div className="text-center space-y-3">
          <div className="flex items-center justify-center gap-1.5 text-xs font-bold uppercase tracking-wider text-indigo-500">
            <Smile className="w-4 h-4" />
            <span>Emoji Decode</span>
          </div>
          <div className="text-5xl sm:text-6xl tracking-widest py-3 select-none" role="img" aria-label="Emoji puzzle">
            {puzzle.emojis}
          </div>
          {!state.revealed && (
            state.showHint ? (
              <p className="text-xs font-semibold text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/40 px-3 py-1.5 rounded-lg inline-block">
                Hint: {puzzle.hint}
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
                className="text-xs font-semibold text-stone-500 hover:text-indigo-600 inline-flex items-center gap-1 cursor-pointer"
              >
                <HelpCircle className="w-3.5 h-3.5" />
                <span>Need a hint?</span>
              </button>
            )
          )}
        </div>

        {!state.revealed && myAnswer && !isPassPlay ? (
          <div className={`rounded-2xl p-6 text-center space-y-2 ${theme.surfaceSubtle}`}>
            <CheckCircle2 className="w-7 h-7 mx-auto text-emerald-500" />
            <p className="text-sm font-bold text-stone-900 dark:text-white">Answer locked in!</p>
            <p className="text-xs text-stone-500 dark:text-slate-400">
              {Object.keys(state.answers).length}/{session.players.length} players answered...
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {puzzle.options.map((opt, idx) => {
              const isCorrect = state.revealed && idx === puzzle.correctIndex;
              const pickers = state.revealed
                ? session.players.filter((p) => state.answers[p.id]?.choice === idx)
                : [];
              return (
                <button
                  key={idx}
                  type="button"
                  disabled={state.revealed}
                  onClick={() => lockChoice(idx)}
                  className={`rounded-2xl p-4 text-left font-semibold text-sm border transition-all cursor-pointer disabled:cursor-default ${
                    isCorrect
                      ? 'border-emerald-500 bg-emerald-50 dark:bg-emerald-950/40 text-stone-900 dark:text-white'
                      : 'border-slate-200 dark:border-slate-800 hover:border-indigo-400 dark:hover:border-indigo-600 bg-stone-50/70 dark:bg-slate-900/50 text-stone-800 dark:text-slate-200'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span>{opt}</span>
                    {pickers.length > 0 && (
                      <span className="text-xs shrink-0">{pickers.map((p) => p.avatar).join(' ')}</span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        )}

        {state.revealed && (
          <button
            type="button"
            onClick={nextPuzzle}
            className={`w-full min-h-[48px] rounded-xl font-semibold text-sm cursor-pointer ${theme.primaryBtn}`}
          >
            {state.roundIndex + 1 >= TOTAL_ROUNDS ? 'See Final Leaderboard' : 'Next Emoji Puzzle →'}
          </button>
        )}
      </div>
    </div>
  );
}
