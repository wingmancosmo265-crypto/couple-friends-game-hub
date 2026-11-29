import { CheckCircle2, Hand } from 'lucide-react';
import { getModeTheme } from '../../../../components/ThemeHelpers';
import { sfx } from '../../../../lib/sound';
import { NEVER_HAVE_I_EVER_PROMPTS } from '../../../data/everyonePrompts';
import { applyVerifiedPointDeltas } from '../../../engine/scoring';
import type { HubGameComponentProps } from '../../../types';
import { PassPlayGate } from '../../PassPlayGate';

interface NhiePayload {
  roundIndex: number;
  lives: Record<string, number>;
  responses: Record<string, 'have' | 'never'>;
  revealed: boolean;
  passIndex: number;
  passReady: boolean;
}

const TOTAL_ROUNDS = 7;

function readPayload(raw: Record<string, unknown>, players: HubGameComponentProps['session']['players']): NhiePayload {
  const defaultLives: Record<string, number> = {};
  for (const p of players) defaultLives[p.id] = 5;
  return {
    roundIndex: Number(raw.roundIndex) || 0,
    lives: { ...defaultLives, ...((raw.lives as Record<string, number>) || {}) },
    responses: (raw.responses as Record<string, 'have' | 'never'>) || {},
    revealed: Boolean(raw.revealed),
    passIndex: Number(raw.passIndex) || 0,
    passReady: Boolean(raw.passReady),
  };
}

export function NeverHaveIEverGame({
  session,
  localPlayerId,
  onUpdateSession,
  onFinishGame,
}: HubGameComponentProps) {
  const theme = getModeTheme('friends');
  const state = readPayload(session.payload, session.players);
  const statement = NEVER_HAVE_I_EVER_PROMPTS[state.roundIndex % NEVER_HAVE_I_EVER_PROMPTS.length];
  const isPassPlay = session.playMode === 'passplay';

  const activePlayer = isPassPlay
    ? session.players[state.passIndex % session.players.length]
    : session.players.find((p) => p.id === localPlayerId) ?? session.players[0];

  const myChoice = activePlayer ? state.responses[activePlayer.id] : undefined;

  const choose = (ans: 'have' | 'never') => {
    if (!activePlayer || state.revealed) return;
    sfx.click();

    onUpdateSession((prev) => {
      const cur = readPayload(prev.payload, prev.players);
      const nextResponses = { ...cur.responses, [activePlayer.id]: ans };
      const allIn = prev.players.every((p) => Boolean(nextResponses[p.id]));

      let nextLives = cur.lives;
      let nextPlayers = prev.players;

      if (allIn && !cur.revealed) {
        nextLives = { ...cur.lives };
        const deltas: Record<string, number> = {};
        for (const p of prev.players) {
          if (nextResponses[p.id] === 'have') {
            nextLives[p.id] = Math.max(0, (nextLives[p.id] ?? 5) - 1);
            deltas[p.id] = 35; // honesty points
          } else {
            deltas[p.id] = 85; // survivor points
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
          lives: nextLives,
          responses: nextResponses,
          revealed: allIn,
          passIndex: allIn ? 0 : Math.min(prev.players.length - 1, cur.passIndex + 1),
          passReady: false,
        },
      };
    });
  };

  const nextRound = () => {
    sfx.click();
    if (state.roundIndex + 1 >= TOTAL_ROUNDS) {
      const maxLives = Math.max(...session.players.map((p) => state.lives[p.id] ?? 0));
      const survivor = session.players.find((p) => (state.lives[p.id] ?? 0) === maxLives);
      onFinishGame(
        {
          headline: 'Confessions Complete!',
          subheadline: `${survivor?.name ?? 'Everyone'} survived with the most fingers still up (${maxLives}/5)!`,
          highlights: session.players.map(
            (p) => `${p.avatar} ${p.name}: ${state.lives[p.id] ?? 0}/5 fingers remaining`
          ),
        },
        session.players
      );
      return;
    }

    onUpdateSession((prev) => ({
      ...prev,
      round: state.roundIndex + 1,
      payload: {
        ...readPayload(prev.payload, prev.players),
        roundIndex: state.roundIndex + 1,
        responses: {},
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
        subtitle={`Round ${state.roundIndex + 1}/${TOTAL_ROUNDS} · Answer honestly — have you ever done this?`}
        onReady={() =>
          onUpdateSession((prev) => ({
            ...prev,
            payload: { ...readPayload(prev.payload, prev.players), passReady: true },
          }))
        }
      />
    );
  }

  return (
    <div className="max-w-2xl mx-auto space-y-5">
      <div className="flex items-center justify-between text-xs font-semibold text-stone-500 dark:text-slate-400">
        <span>Statement {state.roundIndex + 1} of {TOTAL_ROUNDS}</span>
        <span className={theme.accentText}>5-Finger Survivor</span>
      </div>

      {/* Fingers / Lives strip */}
      <div className="flex flex-wrap gap-2">
        {session.players.map((p) => {
          const fingers = state.lives[p.id] ?? 5;
          return (
            <div
              key={p.id}
              className={`rounded-xl px-3 py-2 text-xs font-semibold flex items-center gap-2 ${theme.surface}`}
            >
              <span>{p.avatar} {p.name}</span>
              <span className="font-mono text-indigo-600 dark:text-indigo-400">
                {'✋'.repeat(Math.max(0, fingers)) || '💀'}
              </span>
            </div>
          );
        })}
      </div>

      <div className={`rounded-3xl p-6 sm:p-8 space-y-6 ${theme.surface}`}>
        <div className="text-center space-y-2">
          <div className={`w-11 h-11 rounded-2xl mx-auto flex items-center justify-center ${theme.accentSoftBg} ${theme.accentText}`}>
            <Hand className="w-5 h-5" />
          </div>
          <h2 className="font-display text-xl sm:text-2xl font-extrabold text-stone-900 dark:text-white leading-snug">
            “{statement}”
          </h2>
        </div>

        {!state.revealed ? (
          myChoice && !isPassPlay ? (
            <div className={`rounded-2xl p-6 text-center space-y-2 ${theme.surfaceSubtle}`}>
              <CheckCircle2 className="w-7 h-7 mx-auto text-emerald-500" />
              <p className="text-sm font-bold text-stone-900 dark:text-white">Choice recorded!</p>
              <p className="text-xs text-stone-500 dark:text-slate-400">
                {Object.keys(state.responses).length}/{session.players.length} players answered...
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => choose('have')}
                className="min-h-[58px] rounded-2xl px-5 font-bold text-sm bg-rose-600 hover:bg-rose-700 text-white cursor-pointer"
              >
                I Have! (Put 1 Finger Down · +35 Honesty)
              </button>
              <button
                type="button"
                onClick={() => choose('never')}
                className={`min-h-[58px] rounded-2xl px-5 font-bold text-sm cursor-pointer ${theme.primaryBtn}`}
              >
                Never! (Keep Finger Up · +85 Survivor)
              </button>
            </div>
          )
        ) : (
          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="rounded-2xl p-4 bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900/50 space-y-1.5">
                <div className="text-xs font-bold uppercase text-rose-600 dark:text-rose-400">
                  Confessed (“I Have”)
                </div>
                <div className="text-sm font-semibold text-stone-900 dark:text-white">
                  {session.players
                    .filter((p) => state.responses[p.id] === 'have')
                    .map((p) => `${p.avatar} ${p.name}`)
                    .join(', ') || 'Nobody!'}
                </div>
              </div>
              <div className="rounded-2xl p-4 bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900/50 space-y-1.5">
                <div className="text-xs font-bold uppercase text-emerald-600 dark:text-emerald-400">
                  Safe (“Never”)
                </div>
                <div className="text-sm font-semibold text-stone-900 dark:text-white">
                  {session.players
                    .filter((p) => state.responses[p.id] === 'never')
                    .map((p) => `${p.avatar} ${p.name}`)
                    .join(', ') || 'Nobody!'}
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={nextRound}
              className={`w-full min-h-[48px] rounded-xl font-semibold text-sm cursor-pointer ${theme.primaryBtn}`}
            >
              {state.roundIndex + 1 >= TOTAL_ROUNDS ? 'See Final Survivors' : 'Next Statement →'}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
