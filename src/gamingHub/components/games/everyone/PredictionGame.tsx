import { CheckCircle2, Target } from 'lucide-react';
import { getModeTheme } from '../../../../components/ThemeHelpers';
import { sfx } from '../../../../lib/sound';
import { PREDICTION_SCENARIOS } from '../../../data/everyonePrompts';
import { applyVerifiedPointDeltas } from '../../../engine/scoring';
import type { HubGameComponentProps } from '../../../types';
import { PassPlayGate } from '../../PassPlayGate';

interface PredictionPayload {
  roundIndex: number;
  picks: Record<string, number>; // spotlightPlayer picks their true answer; others predict it
  revealed: boolean;
  passIndex: number;
  passReady: boolean;
  exactPredictions: number;
}

const TOTAL_ROUNDS = PREDICTION_SCENARIOS.length;

function readPayload(raw: Record<string, unknown>): PredictionPayload {
  return {
    roundIndex: Number(raw.roundIndex) || 0,
    picks: (raw.picks as Record<string, number>) || {},
    revealed: Boolean(raw.revealed),
    passIndex: Number(raw.passIndex) || 0,
    passReady: Boolean(raw.passReady),
    exactPredictions: Number(raw.exactPredictions) || 0,
  };
}

export function PredictionGame({
  session,
  localPlayerId,
  onUpdateSession,
  onFinishGame,
}: HubGameComponentProps) {
  const theme = getModeTheme('friends');
  const state = readPayload(session.payload);
  const scenario = PREDICTION_SCENARIOS[state.roundIndex % TOTAL_ROUNDS];
  const spotlight = session.players[state.roundIndex % session.players.length];
  const isPassPlay = session.playMode === 'passplay';

  const activePlayer = isPassPlay
    ? session.players[state.passIndex % session.players.length]
    : session.players.find((p) => p.id === localPlayerId) ?? session.players[0];

  const myPick = activePlayer ? state.picks[activePlayer.id] : undefined;
  const formattedQuestion = scenario.question.replace(/Spotlight/g, spotlight.name);

  const lockPick = (optIdx: number) => {
    if (!activePlayer || state.revealed) return;
    sfx.click();

    onUpdateSession((prev) => {
      const cur = readPayload(prev.payload);
      const nextPicks = { ...cur.picks, [activePlayer.id]: optIdx };
      const allIn = prev.players.every((p) => typeof nextPicks[p.id] === 'number');
      let nextPlayers = prev.players;
      let nextExact = cur.exactPredictions;

      if (allIn && !cur.revealed) {
        const truthIdx = nextPicks[spotlight.id];
        const deltas: Record<string, number> = {};
        let hits = 0;
        for (const p of prev.players) {
          if (p.id !== spotlight.id && nextPicks[p.id] === truthIdx) {
            deltas[p.id] = 110;
            hits += 1;
          }
        }
        deltas[spotlight.id] = 40 + hits * 30;
        nextExact += hits;
        nextPlayers = applyVerifiedPointDeltas(prev.players, deltas);
        sfx.win();
      }

      return {
        ...prev,
        players: nextPlayers,
        payload: {
          ...cur,
          picks: nextPicks,
          revealed: allIn,
          exactPredictions: nextExact,
          passIndex: allIn ? 0 : Math.min(prev.players.length - 1, cur.passIndex + 1),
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
          headline: 'Future Predictors!',
          subheadline: `The group nailed ${state.exactPredictions} exact predictions across ${TOTAL_ROUNDS} rounds.`,
          highlights: [
            `${state.exactPredictions} exact predictions landed.`,
            'Each player got a Spotlight turn while everyone predicted their move.',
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
        picks: {},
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
        subtitle={
          activePlayer.id === spotlight.id
            ? `You’re in the Spotlight! Lock in your real answer secretly.`
            : `Predict what ${spotlight.name} would choose!`
        }
        onReady={() =>
          onUpdateSession((prev) => ({
            ...prev,
            payload: { ...readPayload(prev.payload), passReady: true },
          }))
        }
      />
    );
  }

  const truthIdx = state.picks[spotlight.id];

  return (
    <div className="max-w-2xl mx-auto space-y-5">
      <div className="flex items-center justify-between text-xs font-semibold text-stone-500 dark:text-slate-400">
        <span>Round {state.roundIndex + 1} of {TOTAL_ROUNDS}</span>
        <span className={theme.accentText}>Spotlight: {spotlight.avatar} {spotlight.name}</span>
      </div>

      <div className={`rounded-3xl p-6 sm:p-8 space-y-6 ${theme.surface}`}>
        <div className="text-center space-y-2">
          <div className={`w-11 h-11 rounded-2xl mx-auto flex items-center justify-center ${theme.accentSoftBg} ${theme.accentText}`}>
            <Target className="w-5 h-5" />
          </div>
          <p className="text-xs font-bold uppercase tracking-wider text-indigo-500">
            {activePlayer?.id === spotlight.id && !state.revealed
              ? 'Lock In Your Real Choice'
              : `Predict ${spotlight.name}’s Choice`}
          </p>
          <h2 className="font-display text-xl sm:text-2xl font-extrabold text-stone-900 dark:text-white">
            {formattedQuestion}
          </h2>
        </div>

        {!state.revealed && typeof myPick === 'number' && !isPassPlay ? (
          <div className={`rounded-2xl p-6 text-center space-y-2 ${theme.surfaceSubtle}`}>
            <CheckCircle2 className="w-7 h-7 mx-auto text-emerald-500" />
            <p className="text-sm font-bold text-stone-900 dark:text-white">Prediction locked in!</p>
            <p className="text-xs text-stone-500 dark:text-slate-400">
              {Object.keys(state.picks).length}/{session.players.length} players ready...
            </p>
          </div>
        ) : (
          <div className="space-y-2.5">
            {scenario.options.map((opt, idx) => {
              const isTruth = state.revealed && idx === truthIdx;
              const predictors = state.revealed
                ? session.players.filter((p) => p.id !== spotlight.id && state.picks[p.id] === idx)
                : [];
              return (
                <button
                  key={idx}
                  type="button"
                  disabled={state.revealed}
                  onClick={() => lockPick(idx)}
                  className={`w-full text-left rounded-2xl p-4 border text-sm font-semibold transition-all cursor-pointer disabled:cursor-default ${
                    isTruth
                      ? 'border-emerald-500 bg-emerald-50 dark:bg-emerald-950/40 text-stone-900 dark:text-white'
                      : 'border-slate-200 dark:border-slate-800 hover:border-indigo-400 bg-stone-50/70 dark:bg-slate-900/50 text-stone-800 dark:text-slate-200'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span>
                      {isTruth ? `★ ${spotlight.name}’s Pick: ` : ''}
                      {opt}
                    </span>
                    {predictors.length > 0 && (
                      <span className="text-xs shrink-0">{predictors.map((p) => p.avatar).join(' ')}</span>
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
            onClick={nextRound}
            className={`w-full min-h-[48px] rounded-xl font-semibold text-sm cursor-pointer ${theme.primaryBtn}`}
          >
            {state.roundIndex + 1 >= TOTAL_ROUNDS ? 'See Final Predictions Score' : 'Next Prediction →'}
          </button>
        )}
      </div>
    </div>
  );
}
