import { Check, Dices, RotateCw, X } from 'lucide-react';
import { getModeTheme } from '../../../../components/ThemeHelpers';
import { sfx } from '../../../../lib/sound';
import { CHAOS_WHEEL_SLICES } from '../../../data/friendsPrompts';
import { applyVerifiedPointDeltas } from '../../../engine/scoring';
import type { HubGameComponentProps } from '../../../types';
import { HubTimerBar } from '../../PassPlayGate';

interface ChaosWheelPayload {
  roundIndex: number;
  phase: 'spin' | 'challenge';
  wheelAngle: number;
  sliceIndex: number;
  startedAt: number | null;
  completedCount: number;
}

const TOTAL_ROUNDS = 6;

function readPayload(raw: Record<string, unknown>): ChaosWheelPayload {
  return {
    roundIndex: Number(raw.roundIndex) || 0,
    phase: raw.phase === 'challenge' ? 'challenge' : 'spin',
    wheelAngle: Number(raw.wheelAngle) || 0,
    sliceIndex: Number(raw.sliceIndex) || 0,
    startedAt: typeof raw.startedAt === 'number' ? raw.startedAt : null,
    completedCount: Number(raw.completedCount) || 0,
  };
}

export function ChaosWheelGame({
  session,
  localPlayerId,
  onUpdateSession,
  onFinishGame,
}: HubGameComponentProps) {
  const theme = getModeTheme('friends');
  const state = readPayload(session.payload);
  const activePlayer = session.players[state.roundIndex % session.players.length];
  const isPassPlay = session.playMode === 'passplay';
  const canControl = isPassPlay || localPlayerId === activePlayer.id;
  const slice = CHAOS_WHEEL_SLICES[state.sliceIndex % CHAOS_WHEEL_SLICES.length];

  const spinWheel = () => {
    sfx.join();
    const targetIdx = Math.floor(Math.random() * CHAOS_WHEEL_SLICES.length);
    const sliceDeg = 360 / CHAOS_WHEEL_SLICES.length;
    const extraTurns = 360 * (4 + Math.floor(Math.random() * 2));
    const nextAngle = state.wheelAngle + extraTurns + (360 - targetIdx * sliceDeg - sliceDeg / 2);

    onUpdateSession((prev) => ({
      ...prev,
      turnPlayerId: activePlayer.id,
      payload: {
        ...readPayload(prev.payload),
        phase: 'challenge',
        wheelAngle: nextAngle,
        sliceIndex: targetIdx,
        startedAt: Date.now(),
      },
    }));
  };

  const resolveChallenge = (succeeded: boolean) => {
    if (succeeded) sfx.win();
    else sfx.click();

    const updatedPlayers = succeeded
      ? applyVerifiedPointDeltas(session.players, { [activePlayer.id]: slice.points })
      : session.players;
    const nextCompleted = state.completedCount + (succeeded ? 1 : 0);

    if (state.roundIndex + 1 >= TOTAL_ROUNDS) {
      onFinishGame(
        {
          headline: 'Chaos Wheel Conquered!',
          subheadline: `${nextCompleted} of ${TOTAL_ROUNDS} wheel challenges were successfully completed!`,
          highlights: [
            `Completed ${nextCompleted}/${TOTAL_ROUNDS} timed wheel stunts.`,
            'Every player faced the spinning wheel of fate.',
          ],
        },
        updatedPlayers
      );
      return;
    }

    onUpdateSession((prev) => ({
      ...prev,
      round: state.roundIndex + 1,
      players: succeeded
        ? applyVerifiedPointDeltas(prev.players, { [activePlayer.id]: slice.points })
        : prev.players,
      payload: {
        ...readPayload(prev.payload),
        roundIndex: state.roundIndex + 1,
        phase: 'spin',
        startedAt: null,
        completedCount: nextCompleted,
      },
    }));
  };

  const sliceAngle = 360 / CHAOS_WHEEL_SLICES.length;

  return (
    <div className="max-w-2xl mx-auto space-y-5">
      <div className="flex items-center justify-between text-xs font-semibold text-stone-500 dark:text-slate-400">
        <span>Spin {state.roundIndex + 1} of {TOTAL_ROUNDS}</span>
        <span className={theme.accentText}>Up Next: {activePlayer.avatar} {activePlayer.name}</span>
      </div>

      <div className={`rounded-3xl p-6 sm:p-8 space-y-6 ${theme.surface}`}>
        <div className="text-center space-y-1.5">
          <div className="flex items-center justify-center gap-2 text-indigo-600 dark:text-indigo-400 text-xs font-bold uppercase tracking-wider">
            <Dices className="w-4 h-4" />
            <span>Chaos Wheel</span>
          </div>
          <h2 className="font-display text-2xl font-extrabold text-stone-900 dark:text-white">
            {activePlayer.avatar} {activePlayer.name}’s Spin
          </h2>
        </div>

        {/* Animated SVG Wheel */}
        <div className="relative w-56 h-56 mx-auto">
          <div
            className="absolute -top-2 left-1/2 -translate-x-1/2 z-10 w-0 h-0 border-l-[10px] border-l-transparent border-r-[10px] border-r-transparent border-t-[18px] border-t-stone-900 dark:border-t-white"
            aria-hidden="true"
          />
          <svg
            viewBox="0 0 200 200"
            className="w-full h-full drop-shadow-md transition-transform duration-[1400ms] ease-out"
            style={{ transform: `rotate(${state.wheelAngle}deg)` }}
          >
            {CHAOS_WHEEL_SLICES.map((s, idx) => {
              const startRad = ((idx * sliceAngle - 90) * Math.PI) / 180;
              const endRad = (((idx + 1) * sliceAngle - 90) * Math.PI) / 180;
              const x1 = 100 + 96 * Math.cos(startRad);
              const y1 = 100 + 96 * Math.sin(startRad);
              const x2 = 100 + 96 * Math.cos(endRad);
              const y2 = 100 + 96 * Math.sin(endRad);
              const midRad = ((idx * sliceAngle + sliceAngle / 2 - 90) * Math.PI) / 180;
              const tx = 100 + 62 * Math.cos(midRad);
              const ty = 100 + 62 * Math.sin(midRad);
              return (
                <g key={s.id}>
                  <path
                    d={`M 100 100 L ${x1} ${y1} A 96 96 0 0 1 ${x2} ${y2} Z`}
                    fill={s.color}
                    stroke="#ffffff"
                    strokeWidth="2"
                  />
                  <text
                    x={tx}
                    y={ty}
                    fill="#ffffff"
                    fontSize="8.5"
                    fontWeight="700"
                    textAnchor="middle"
                    dominantBaseline="middle"
                    transform={`rotate(${idx * sliceAngle + sliceAngle / 2}, ${tx}, ${ty})`}
                  >
                    {s.points}
                  </text>
                </g>
              );
            })}
            <circle cx="100" cy="100" r="18" fill="#ffffff" />
            <circle cx="100" cy="100" r="10" fill="#4F46E5" />
          </svg>
        </div>

        {state.phase === 'spin' ? (
          canControl ? (
            <button
              type="button"
              onClick={spinWheel}
              className={`w-full min-h-[50px] rounded-xl font-semibold text-sm flex items-center justify-center gap-2 cursor-pointer ${theme.primaryBtn}`}
            >
              <RotateCw className="w-4 h-4" />
              <span>Spin the Chaos Wheel!</span>
            </button>
          ) : (
            <p className="text-center text-sm text-stone-500 dark:text-slate-400">
              Waiting for {activePlayer.name} to spin the wheel...
            </p>
          )
        ) : (
          <div className="space-y-4">
            <div className={`rounded-2xl p-5 space-y-2 text-center ${theme.surfaceSubtle}`}>
              <div className="text-xs font-bold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
                {slice.label} · Worth +{slice.points} pts
              </div>
              <p className="text-base font-bold text-stone-900 dark:text-white leading-relaxed">
                {slice.challenge}
              </p>
            </div>

            <HubTimerBar
              totalSeconds={slice.timerSec}
              startedAt={state.startedAt}
              running={true}
              category="friends"
            />

            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => resolveChallenge(true)}
                className={`min-h-[48px] rounded-xl font-semibold text-sm flex items-center justify-center gap-1.5 cursor-pointer ${theme.primaryBtn}`}
              >
                <Check className="w-4 h-4" />
                <span>Nailed It! (+{slice.points})</span>
              </button>
              <button
                type="button"
                onClick={() => resolveChallenge(false)}
                className={`min-h-[48px] rounded-xl font-semibold text-sm flex items-center justify-center gap-1.5 cursor-pointer ${theme.secondaryBtn}`}
              >
                <X className="w-4 h-4" />
                <span>Passed (0 pts)</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
