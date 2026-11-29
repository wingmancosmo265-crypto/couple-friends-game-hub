import { Check, SkipForward, Theater } from 'lucide-react';
import { getModeTheme } from '../../../../components/ThemeHelpers';
import { sfx } from '../../../../lib/sound';
import { SILENT_CHAOS_CARDS } from '../../../data/friendsPrompts';
import { applyVerifiedPointDeltas } from '../../../engine/scoring';
import type { HubGameComponentProps } from '../../../types';
import { HubTimerBar, PassPlayGate } from '../../PassPlayGate';

interface CharadesPayload {
  roundIndex: number;
  phase: 'prep' | 'acting' | 'summary';
  startedAt: number | null;
  guesserId: string | null;
  solvedCount: number;
  passReady: boolean;
}

const TOTAL_ROUNDS = 6;
const ACT_SECONDS = 45;

function readPayload(raw: Record<string, unknown>): CharadesPayload {
  return {
    roundIndex: Number(raw.roundIndex) || 0,
    phase: raw.phase === 'acting' || raw.phase === 'summary' ? raw.phase : 'prep',
    startedAt: typeof raw.startedAt === 'number' ? raw.startedAt : null,
    guesserId: typeof raw.guesserId === 'string' ? raw.guesserId : null,
    solvedCount: Number(raw.solvedCount) || 0,
    passReady: Boolean(raw.passReady),
  };
}

export function SilentChaosGame({
  session,
  localPlayerId,
  onUpdateSession,
  onFinishGame,
}: HubGameComponentProps) {
  const theme = getModeTheme('friends');
  const state = readPayload(session.payload);
  const card = SILENT_CHAOS_CARDS[state.roundIndex % SILENT_CHAOS_CARDS.length];
  const actor = session.players[state.roundIndex % session.players.length];
  const isPassPlay = session.playMode === 'passplay';
  const isActor = isPassPlay || localPlayerId === actor.id;

  const startActing = () => {
    sfx.join();
    onUpdateSession((prev) => ({
      ...prev,
      payload: {
        ...readPayload(prev.payload),
        phase: 'acting',
        startedAt: Date.now(),
      },
    }));
  };

  const awardGuess = (guesserId: string | null) => {
    if (guesserId) sfx.win();
    else sfx.click();

    onUpdateSession((prev) => {
      const cur = readPayload(prev.payload);
      const deltas: Record<string, number> = guesserId
        ? { [guesserId]: 120, [actor.id]: 90 }
        : {};
      return {
        ...prev,
        players: applyVerifiedPointDeltas(prev.players, deltas),
        payload: {
          ...cur,
          phase: 'summary',
          guesserId,
          solvedCount: cur.solvedCount + (guesserId ? 1 : 0),
        },
      };
    });
  };

  const nextRound = () => {
    sfx.click();
    if (state.roundIndex + 1 >= TOTAL_ROUNDS) {
      onFinishGame(
        {
          headline: 'Silent Chaos Curtain Call!',
          subheadline: `Your group guessed ${state.solvedCount} of ${TOTAL_ROUNDS} wild charades.`,
          highlights: [
            `${state.solvedCount}/${TOTAL_ROUNDS} silent performances guessed before time ran out.`,
            'Actors earned +90 and sharp guessers earned +120 per solve.',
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
        phase: 'prep',
        startedAt: null,
        guesserId: null,
        solvedCount: state.solvedCount,
        passReady: false,
      },
    }));
  };

  if (isPassPlay && state.phase === 'prep' && !state.passReady) {
    return (
      <PassPlayGate
        player={actor}
        category="friends"
        subtitle={`Round ${state.roundIndex + 1}/${TOTAL_ROUNDS} · You are the Actor! Peek at your secret charade phrase alone.`}
        actionLabel="Reveal Secret Charade"
        onReady={() =>
          onUpdateSession((prev) => ({
            ...prev,
            payload: { ...readPayload(prev.payload), passReady: true },
          }))
        }
      />
    );
  }

  const others = session.players.filter((p) => p.id !== actor.id);

  return (
    <div className="max-w-2xl mx-auto space-y-5">
      <div className="flex items-center justify-between text-xs font-semibold text-stone-500 dark:text-slate-400">
        <span>Act {state.roundIndex + 1} of {TOTAL_ROUNDS}</span>
        <span className={theme.accentText}>Actor: {actor.avatar} {actor.name}</span>
      </div>

      <div className={`rounded-3xl p-6 sm:p-8 space-y-6 ${theme.surface}`}>
        <div className="text-center space-y-2">
          <div className={`w-11 h-11 rounded-2xl mx-auto flex items-center justify-center ${theme.accentSoftBg} ${theme.accentText}`}>
            <Theater className="w-5 h-5" />
          </div>
          <p className="text-xs font-bold uppercase tracking-wider text-indigo-500">
            Category: {card.category}
          </p>
          {isActor || state.phase === 'summary' ? (
            <h2 className="font-display text-2xl sm:text-3xl font-extrabold text-stone-900 dark:text-white">
              “{card.phrase}”
            </h2>
          ) : (
            <h2 className="font-display text-xl sm:text-2xl font-extrabold text-stone-900 dark:text-white">
              Watch {actor.name} act it out silently!
            </h2>
          )}
        </div>

        {state.phase === 'prep' && (
          isActor ? (
            <div className="space-y-3 text-center">
              <p className="text-xs text-stone-500 dark:text-slate-400">
                No talking, no lip-syncing, no sound effects! Ready to start the {ACT_SECONDS}s timer?
              </p>
              <button
                type="button"
                onClick={startActing}
                className={`w-full min-h-[48px] rounded-xl font-semibold text-sm cursor-pointer ${theme.primaryBtn}`}
              >
                Start {ACT_SECONDS}s Charades Timer!
              </button>
            </div>
          ) : (
            <div className={`rounded-2xl p-5 text-center text-sm text-stone-600 dark:text-slate-300 ${theme.surfaceSubtle}`}>
              {actor.avatar} <strong>{actor.name}</strong> is reading their secret prompt...
            </div>
          )
        )}

        {state.phase === 'acting' && (
          <div className="space-y-5">
            <HubTimerBar
              totalSeconds={ACT_SECONDS}
              startedAt={state.startedAt}
              running={true}
              category="friends"
              onExpire={isActor ? () => awardGuess(null) : undefined}
            />

            {isActor && (
              <div className="space-y-3">
                <p className="text-xs font-semibold text-center text-stone-600 dark:text-slate-300">
                  Did someone guess it? Tap the winning guesser:
                </p>
                <div className="grid grid-cols-2 gap-2.5">
                  {others.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => awardGuess(p.id)}
                      className={`min-h-[46px] px-3 rounded-xl text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer ${theme.primaryBtn}`}
                    >
                      <Check className="w-4 h-4" />
                      <span>{p.avatar} {p.name}</span>
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => awardGuess(null)}
                  className={`w-full min-h-[42px] rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer ${theme.secondaryBtn}`}
                >
                  <SkipForward className="w-4 h-4" />
                  <span>Time Up / Skip Card</span>
                </button>
              </div>
            )}
          </div>
        )}

        {state.phase === 'summary' && (
          <div className="space-y-4 text-center">
            <div className={`rounded-2xl p-4 text-sm font-semibold ${theme.surfaceSubtle}`}>
              {state.guesserId ? (
                <>
                  Guessed by{' '}
                  <strong>
                    {session.players.find((p) => p.id === state.guesserId)?.name ?? 'Friend'}
                  </strong>
                  ! (+120 guesser, +90 actor)
                </>
              ) : (
                'Nobody cracked it this time — onto the next actor!'
              )}
            </div>
            <button
              type="button"
              onClick={nextRound}
              className={`w-full min-h-[48px] rounded-xl font-semibold text-sm cursor-pointer ${theme.primaryBtn}`}
            >
              {state.roundIndex + 1 >= TOTAL_ROUNDS ? 'See Final Standings' : 'Next Actor →'}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
