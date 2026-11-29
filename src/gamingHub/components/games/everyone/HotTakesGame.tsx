import { CheckCircle2, Flame } from 'lucide-react';
import { getModeTheme } from '../../../../components/ThemeHelpers';
import { sfx } from '../../../../lib/sound';
import { HOT_TAKES_PROMPTS } from '../../../data/everyonePrompts';
import { applyVerifiedPointDeltas, computeMajorityChoices } from '../../../engine/scoring';
import type { HubGameComponentProps } from '../../../types';
import { PassPlayGate } from '../../PassPlayGate';

type Stance = 'agree' | 'neutral' | 'disagree';

interface HotTakesPayload {
  roundIndex: number;
  votes: Record<string, Stance>;
  revealed: boolean;
  passIndex: number;
  passReady: boolean;
  spicySplits: number;
}

const TOTAL_ROUNDS = 6;

const STANCE_OPTIONS: Array<{ id: Stance; label: string; emoji: string }> = [
  { id: 'agree', label: 'Strongly Agree', emoji: '🔥' },
  { id: 'neutral', label: 'Depends / Neutral', emoji: '🤷' },
  { id: 'disagree', label: 'Hard Disagree', emoji: '🧊' },
];

function readPayload(raw: Record<string, unknown>): HotTakesPayload {
  return {
    roundIndex: Number(raw.roundIndex) || 0,
    votes: (raw.votes as Record<string, Stance>) || {},
    revealed: Boolean(raw.revealed),
    passIndex: Number(raw.passIndex) || 0,
    passReady: Boolean(raw.passReady),
    spicySplits: Number(raw.spicySplits) || 0,
  };
}

export function HotTakesGame({
  session,
  localPlayerId,
  onUpdateSession,
  onFinishGame,
}: HubGameComponentProps) {
  const theme = getModeTheme('friends');
  const state = readPayload(session.payload);
  const take = HOT_TAKES_PROMPTS[state.roundIndex % HOT_TAKES_PROMPTS.length];
  const isPassPlay = session.playMode === 'passplay';

  const activePlayer = isPassPlay
    ? session.players[state.passIndex % session.players.length]
    : session.players.find((p) => p.id === localPlayerId) ?? session.players[0];

  const myVote = activePlayer ? state.votes[activePlayer.id] : undefined;

  const castStance = (stance: Stance) => {
    if (!activePlayer || state.revealed) return;
    sfx.click();

    onUpdateSession((prev) => {
      const cur = readPayload(prev.payload);
      const nextVotes = { ...cur.votes, [activePlayer.id]: stance };
      const allIn = prev.players.every((p) => Boolean(nextVotes[p.id]));

      let nextPlayers = prev.players;
      let nextSplits = cur.spicySplits;

      if (allIn && !cur.revealed) {
        const { counts, topChoices } = computeMajorityChoices(nextVotes);
        const uniqueStances = Object.keys(counts).length;
        if (uniqueStances > 1) nextSplits += 1;
        const deltas: Record<string, number> = {};
        for (const p of prev.players) {
          const picked = nextVotes[p.id];
          // Bold minority gets +75 spicy defender points, majority gets +50
          deltas[p.id] = uniqueStances > 1 && !topChoices.includes(picked) ? 75 : 50;
        }
        nextPlayers = applyVerifiedPointDeltas(prev.players, deltas);
        sfx.win();
      }

      return {
        ...prev,
        players: nextPlayers,
        payload: {
          ...cur,
          votes: nextVotes,
          revealed: allIn,
          spicySplits: nextSplits,
          passIndex: allIn ? 0 : Math.min(prev.players.length - 1, cur.passIndex + 1),
          passReady: false,
        },
      };
    });
  };

  const nextTake = () => {
    sfx.click();
    if (state.roundIndex + 1 >= TOTAL_ROUNDS) {
      onFinishGame(
        {
          headline: 'Hot Takes Cooled Down!',
          subheadline: `${state.spicySplits} of ${TOTAL_ROUNDS} hot takes sparked heated table splits.`,
          highlights: [
            `${state.spicySplits}/${TOTAL_ROUNDS} statements divided the room.`,
            'Bold minority defenders earned +75 spice bonus points!',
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
        votes: {},
        revealed: false,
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
        subtitle={`Hot Take ${state.roundIndex + 1}/${TOTAL_ROUNDS} · Lock in your stance secretly!`}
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
        <span>Take {state.roundIndex + 1} of {TOTAL_ROUNDS}</span>
        <span className={theme.accentText}>Hot Takes Debate</span>
      </div>

      <div className={`rounded-3xl p-6 sm:p-8 space-y-6 ${theme.surface}`}>
        <div className="text-center space-y-2">
          <div className="w-11 h-11 rounded-2xl mx-auto flex items-center justify-center bg-amber-50 dark:bg-amber-950/50 text-amber-600 dark:text-amber-400">
            <Flame className="w-5 h-5" />
          </div>
          <h2 className="font-display text-xl sm:text-2xl font-extrabold text-stone-900 dark:text-white leading-snug">
            “{take}”
          </h2>
        </div>

        {!state.revealed && myVote && !isPassPlay ? (
          <div className={`rounded-2xl p-6 text-center space-y-2 ${theme.surfaceSubtle}`}>
            <CheckCircle2 className="w-7 h-7 mx-auto text-emerald-500" />
            <p className="text-sm font-bold text-stone-900 dark:text-white">Stance locked in!</p>
            <p className="text-xs text-stone-500 dark:text-slate-400">
              {Object.keys(state.votes).length}/{session.players.length} players voted...
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {STANCE_OPTIONS.map((opt) => {
              const voters = state.revealed
                ? session.players.filter((p) => state.votes[p.id] === opt.id)
                : [];
              return (
                <button
                  key={opt.id}
                  type="button"
                  disabled={state.revealed}
                  onClick={() => castStance(opt.id)}
                  className={`rounded-2xl p-4 text-center space-y-2 border transition-all cursor-pointer disabled:cursor-default ${
                    voters.length > 0
                      ? 'border-indigo-500 bg-indigo-50/70 dark:bg-indigo-950/30'
                      : 'border-slate-200 dark:border-slate-800 hover:border-indigo-400 bg-stone-50/70 dark:bg-slate-900/50'
                  }`}
                >
                  <div className="text-2xl">{opt.emoji}</div>
                  <div className="text-sm font-bold text-stone-900 dark:text-white">{opt.label}</div>
                  {state.revealed && (
                    <div className="text-xs font-semibold text-indigo-600 dark:text-indigo-400">
                      {voters.length > 0 ? voters.map((v) => `${v.avatar} ${v.name}`).join(', ') : '0 votes'}
                    </div>
                  )}
                </button>
              );
            })}
          </div>
        )}

        {state.revealed && (
          <button
            type="button"
            onClick={nextTake}
            className={`w-full min-h-[48px] rounded-xl font-semibold text-sm cursor-pointer ${theme.primaryBtn}`}
          >
            {state.roundIndex + 1 >= TOTAL_ROUNDS ? 'See Final Heat Scores' : 'Next Hot Take →'}
          </button>
        )}
      </div>
    </div>
  );
}
