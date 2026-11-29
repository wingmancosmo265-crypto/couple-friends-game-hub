import { Check, SkipForward, Zap } from 'lucide-react';
import { getModeTheme } from '../../../../components/ThemeHelpers';
import { sfx } from '../../../../lib/sound';
import { RAPID_FIRE_PROMPTS } from '../../../data/everyonePrompts';
import { applyVerifiedPointDeltas } from '../../../engine/scoring';
import type { HubGameComponentProps } from '../../../types';
import { HubTimerBar } from '../../PassPlayGate';

interface RapidFirePayload {
  turnIndex: number;
  phase: 'ready' | 'live' | 'done';
  promptIndex: number;
  startedAt: number | null;
  currentStreak: number;
  bestStreakByPlayer: Record<string, number>;
}

const TURN_SECONDS = 30;

function readPayload(raw: Record<string, unknown>): RapidFirePayload {
  return {
    turnIndex: Number(raw.turnIndex) || 0,
    phase: raw.phase === 'live' || raw.phase === 'done' ? raw.phase : 'ready',
    promptIndex: Number(raw.promptIndex) || 0,
    startedAt: typeof raw.startedAt === 'number' ? raw.startedAt : null,
    currentStreak: Number(raw.currentStreak) || 0,
    bestStreakByPlayer: (raw.bestStreakByPlayer as Record<string, number>) || {},
  };
}

export function RapidFireGame({
  session,
  localPlayerId,
  onUpdateSession,
  onFinishGame,
}: HubGameComponentProps) {
  const theme = getModeTheme('friends');
  const state = readPayload(session.payload);
  const totalTurns = session.players.length;
  const activePlayer = session.players[state.turnIndex % totalTurns];
  const prompt = RAPID_FIRE_PROMPTS[state.promptIndex % RAPID_FIRE_PROMPTS.length];
  const isPassPlay = session.playMode === 'passplay';
  const canTap = isPassPlay || localPlayerId === activePlayer.id;

  const startTurn = () => {
    sfx.join();
    onUpdateSession((prev) => ({
      ...prev,
      turnPlayerId: activePlayer.id,
      payload: {
        ...readPayload(prev.payload),
        phase: 'live',
        startedAt: Date.now(),
        currentStreak: 0,
      },
    }));
  };

  const recordRapid = (answered: boolean) => {
    if (state.phase !== 'live') return;
    sfx.click();
    onUpdateSession((prev) => {
      const cur = readPayload(prev.payload);
      return {
        ...prev,
        players: answered
          ? applyVerifiedPointDeltas(prev.players, { [activePlayer.id]: 25 })
          : prev.players,
        payload: {
          ...cur,
          promptIndex: cur.promptIndex + 1,
          currentStreak: cur.currentStreak + (answered ? 1 : 0),
        },
      };
    });
  };

  const endTurn = () => {
    if (state.phase !== 'live') return;
    sfx.win();
    onUpdateSession((prev) => {
      const cur = readPayload(prev.payload);
      if (cur.phase !== 'live') return prev;
      return {
        ...prev,
        payload: {
          ...cur,
          phase: 'done',
          bestStreakByPlayer: {
            ...cur.bestStreakByPlayer,
            [activePlayer.id]: cur.currentStreak,
          },
        },
      };
    });
  };

  const nextPlayerOrFinish = () => {
    sfx.click();
    if (state.turnIndex + 1 >= totalTurns) {
      onFinishGame(
        {
          headline: 'Lightning Reflexes!',
          subheadline: 'Every player survived the 30-second Rapid Fire hot seat.',
          highlights: session.players.map(
            (p) => `${p.avatar} ${p.name}: ${state.bestStreakByPlayer[p.id] ?? 0} rapid answers`
          ),
        },
        session.players
      );
      return;
    }

    onUpdateSession((prev) => ({
      ...prev,
      round: state.turnIndex + 1,
      payload: {
        ...readPayload(prev.payload),
        turnIndex: state.turnIndex + 1,
        phase: 'ready',
        startedAt: null,
        currentStreak: 0,
      },
    }));
  };

  return (
    <div className="max-w-2xl mx-auto space-y-5">
      <div className="flex items-center justify-between text-xs font-semibold text-stone-500 dark:text-slate-400">
        <span>Hot Seat {state.turnIndex + 1} of {totalTurns}</span>
        <span className={theme.accentText}>
          {activePlayer.avatar} {activePlayer.name} · {state.currentStreak} answered
        </span>
      </div>

      <div className={`rounded-3xl p-6 sm:p-8 space-y-6 ${theme.surface}`}>
        <div className="text-center space-y-2">
          <div className={`w-11 h-11 rounded-2xl mx-auto flex items-center justify-center ${theme.accentSoftBg} ${theme.accentText}`}>
            <Zap className="w-5 h-5" />
          </div>
          <p className="text-xs font-bold uppercase tracking-wider text-amber-600 dark:text-amber-400">
            30-Second Rapid Fire
          </p>
          <h2 className="font-display text-2xl sm:text-3xl font-extrabold text-stone-900 dark:text-white">
            {state.phase === 'live'
              ? prompt
              : state.phase === 'done'
              ? `Time’s Up! ${state.currentStreak} Rapid Answers!`
              : `${activePlayer.avatar} ${activePlayer.name} in the Hot Seat`}
          </h2>
        </div>

        {state.phase === 'ready' && (
          <div className="space-y-4 text-center">
            <p className="text-sm text-stone-600 dark:text-slate-300">
              Shout your first instinct for as many prompts as possible in {TURN_SECONDS} seconds (+25 pts each)!
            </p>
            {canTap ? (
              <button
                type="button"
                onClick={startTurn}
                className={`w-full min-h-[50px] rounded-xl font-semibold text-sm cursor-pointer ${theme.primaryBtn}`}
              >
                Start 30-Second Blitz!
              </button>
            ) : (
              <p className="text-xs text-stone-500">Waiting for {activePlayer.name} to start...</p>
            )}
          </div>
        )}

        {state.phase === 'live' && (
          <div className="space-y-5">
            <HubTimerBar
              totalSeconds={TURN_SECONDS}
              startedAt={state.startedAt}
              running={true}
              category="everyone"
              onExpire={endTurn}
            />

            {canTap ? (
              <div className="grid grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => recordRapid(true)}
                  className={`min-h-[56px] rounded-2xl font-bold text-sm flex items-center justify-center gap-2 cursor-pointer ${theme.primaryBtn}`}
                >
                  <Check className="w-4 h-4" />
                  <span>Answered! (+25)</span>
                </button>
                <button
                  type="button"
                  onClick={() => recordRapid(false)}
                  className={`min-h-[56px] rounded-2xl font-bold text-sm flex items-center justify-center gap-2 cursor-pointer ${theme.secondaryBtn}`}
                >
                  <SkipForward className="w-4 h-4" />
                  <span>Skip</span>
                </button>
              </div>
            ) : (
              <p className="text-center text-xs text-stone-500">
                Listening to {activePlayer.name}’s rapid fire streak ({state.currentStreak} so far)...
              </p>
            )}
          </div>
        )}

        {state.phase === 'done' && (
          <div className="space-y-4 text-center">
            <div className={`rounded-2xl p-4 text-sm font-semibold ${theme.surfaceSubtle}`}>
              {activePlayer.name} banked <strong>+{state.currentStreak * 25} points</strong>!
            </div>
            <button
              type="button"
              onClick={nextPlayerOrFinish}
              className={`w-full min-h-[48px] rounded-xl font-semibold text-sm cursor-pointer ${theme.primaryBtn}`}
            >
              {state.turnIndex + 1 >= totalTurns ? 'See Final Blitz Results' : 'Next Player Hot Seat →'}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
