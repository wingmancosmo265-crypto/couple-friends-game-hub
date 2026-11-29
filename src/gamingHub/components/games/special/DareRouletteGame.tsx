import { useEffect, useState } from 'react';
import { ArrowRight, CheckCircle2, Disc, Flame, ShieldOff, Sparkles, Zap } from 'lucide-react';
import { getModeTheme } from '../../../../components/ThemeHelpers';
import { sfx } from '../../../../lib/sound';
import { DARE_ROULETTE_CARDS, type DareRouletteCard } from '../../../data/specialPrompts';
import { applyVerifiedPointDeltas, rankPlayers } from '../../../engine/scoring';
import type { HubGameComponentProps } from '../../../types';
import { HubTimerBar, hubCategoryToGroupMode } from '../../PassPlayGate';

type StakesTier = 'chill' | 'bold' | 'wild';

interface DareRoulettePayload {
  turnIndex: number;
  totalTurns: number;
  phase: 'choose' | 'spinning' | 'active' | 'result';
  selectedTier: StakesTier;
  spinAngle: number;
  usedCardIds: string[];
  activeCard: DareRouletteCard | null;
  timerStartedAt: number | null;
  lastOutcome: 'completed' | 'passed' | 'expired' | null;
  lastPoints: number;
  highlights: string[];
}

const TIERS: Array<{
  id: StakesTier;
  label: string;
  multiplier: string;
  points: number;
  desc: string;
  accent: string;
}> = [
  {
    id: 'chill',
    label: 'Chill',
    multiplier: '1×',
    points: 80,
    desc: 'Lighthearted warm-up dares',
    accent: 'border-emerald-300 bg-emerald-50/70 text-emerald-800 dark:border-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300',
  },
  {
    id: 'bold',
    label: 'Bold',
    multiplier: '1.5×',
    points: 120,
    desc: 'Confident crowd-pleasers',
    accent: 'border-amber-300 bg-amber-50/70 text-amber-800 dark:border-amber-700 dark:bg-amber-950/40 dark:text-amber-300',
  },
  {
    id: 'wild',
    label: 'Wild',
    multiplier: '2×',
    points: 160,
    desc: 'Double stakes maximum chaos',
    accent: 'border-rose-300 bg-rose-50/70 text-rose-800 dark:border-rose-700 dark:bg-rose-950/40 dark:text-rose-300',
  },
];

function getInitialPayload(playerCount: number): DareRoulettePayload {
  return {
    turnIndex: 0,
    totalTurns: Math.max(6, playerCount * 2),
    phase: 'choose',
    selectedTier: 'bold',
    spinAngle: 0,
    usedCardIds: [],
    activeCard: null,
    timerStartedAt: null,
    lastOutcome: null,
    lastPoints: 0,
    highlights: [],
  };
}

function pickDareCard(tier: StakesTier, usedIds: string[]): DareRouletteCard {
  const pool = DARE_ROULETTE_CARDS.filter((c) => c.tier === tier);
  const unused = pool.filter((c) => !usedIds.includes(c.id));
  const candidates = unused.length > 0 ? unused : pool;
  return candidates[Math.floor(Math.random() * candidates.length)];
}

export function DareRouletteGame({
  session,
  localPlayerId,
  isHost,
  onUpdateSession,
  onFinishGame,
}: HubGameComponentProps) {
  const theme = getModeTheme(hubCategoryToGroupMode(session.category));
  const [spinLocked, setSpinLocked] = useState(false);

  const raw = session.payload as Partial<DareRoulettePayload>;
  const initialized = typeof raw.turnIndex === 'number' && typeof raw.phase === 'string';
  const state: DareRoulettePayload = initialized
    ? { ...getInitialPayload(session.players.length), ...(raw as DareRoulettePayload) }
    : getInitialPayload(session.players.length);

  useEffect(() => {
    if (!initialized && (session.playMode === 'passplay' || isHost)) {
      const init = getInitialPayload(session.players.length);
      onUpdateSession((prev) => ({
        ...prev,
        round: 1,
        turnPlayerId: prev.players[0]?.id ?? '',
        payload: init as unknown as Record<string, unknown>,
      }));
    }
  }, [initialized, session.playMode, session.players.length, isHost, onUpdateSession]);

  const activePlayer =
    session.players[state.turnIndex % Math.max(1, session.players.length)] ?? session.players[0];
  const isMyTurn = session.playMode === 'passplay' || activePlayer?.id === localPlayerId;
  const canResolve = session.playMode === 'passplay' || isHost || activePlayer?.id === localPlayerId;

  const handleSelectTier = (tier: StakesTier) => {
    if (!isMyTurn || state.phase !== 'choose') return;
    sfx.click();
    onUpdateSession((prev) => ({
      ...prev,
      payload: {
        ...(prev.payload as unknown as DareRoulettePayload),
        selectedTier: tier,
      } as unknown as Record<string, unknown>,
    }));
  };

  const handleSpin = () => {
    if (!isMyTurn || state.phase !== 'choose' || spinLocked) return;
    setSpinLocked(true);
    sfx.click();

    const chosenCard = pickDareCard(state.selectedTier, state.usedCardIds);
    const nextAngle = state.spinAngle + 720 + Math.floor(Math.random() * 360);

    onUpdateSession((prev) => ({
      ...prev,
      payload: {
        ...(prev.payload as unknown as DareRoulettePayload),
        phase: 'spinning',
        spinAngle: nextAngle,
        activeCard: chosenCard,
      } as unknown as Record<string, unknown>,
    }));

    window.setTimeout(() => {
      sfx.join();
      setSpinLocked(false);
      onUpdateSession((prev) => {
        const curr = prev.payload as unknown as DareRoulettePayload;
        if (curr.phase !== 'spinning') return prev;
        return {
          ...prev,
          payload: {
            ...curr,
            phase: 'active',
            usedCardIds: [...curr.usedCardIds, chosenCard.id],
            timerStartedAt: Date.now(),
          } as unknown as Record<string, unknown>,
        };
      });
    }, 1150);
  };

  const handleResolve = (outcome: 'completed' | 'passed' | 'expired') => {
    if (!canResolve || state.phase !== 'active' || !activePlayer || !state.activeCard) return;
    const pts = outcome === 'completed' ? state.activeCard.basePoints : 0;
    if (outcome === 'completed') {
      sfx.correct();
    } else {
      sfx.click();
    }

    const highlight =
      outcome === 'completed'
        ? `${activePlayer.avatar} ${activePlayer.name} crushed a ${state.activeCard.tier.toUpperCase()} dare (+${pts} pts)!`
        : `${activePlayer.avatar} ${activePlayer.name} ${outcome === 'expired' ? 'ran out of time on' : 'passed on'} a ${state.activeCard.tier} dare.`;

    onUpdateSession((prev) => {
      const curr = prev.payload as unknown as DareRoulettePayload;
      if (curr.phase !== 'active') return prev;
      const updatedPlayers =
        pts > 0
          ? applyVerifiedPointDeltas(prev.players, { [activePlayer.id]: pts })
          : prev.players;
      return {
        ...prev,
        players: updatedPlayers,
        payload: {
          ...curr,
          phase: 'result',
          lastOutcome: outcome,
          lastPoints: pts,
          highlights: [...curr.highlights.slice(-5), highlight],
        } as unknown as Record<string, unknown>,
      };
    });
  };

  const handleNext = () => {
    if (!canResolve) return;
    sfx.click();
    const nextTurn = state.turnIndex + 1;
    if (nextTurn >= state.totalTurns) {
      const ranked = rankPlayers(session.players);
      const champion = ranked[0];
      onFinishGame(
        {
          headline: `${champion?.avatar ?? '🎲'} ${champion?.name ?? 'Champion'} Conquered the Roulette!`,
          subheadline: `Completed ${state.totalTurns} escalating rounds of Dare Roulette.`,
          highlights: state.highlights.length > 0 ? state.highlights : ['Everyone survived the risk chamber!'],
        },
        session.players
      );
      return;
    }

    const nextPlayer = session.players[nextTurn % session.players.length];
    onUpdateSession((prev) => ({
      ...prev,
      round: nextTurn + 1,
      turnPlayerId: nextPlayer?.id ?? '',
      payload: {
        ...(prev.payload as unknown as DareRoulettePayload),
        turnIndex: nextTurn,
        phase: 'choose',
        activeCard: null,
        timerStartedAt: null,
        lastOutcome: null,
        lastPoints: 0,
      } as unknown as Record<string, unknown>,
    }));
  };

  if (!activePlayer) return null;

  return (
    <div className="max-w-3xl mx-auto space-y-5">
      <div className={`rounded-3xl p-6 sm:p-8 space-y-6 ${theme.surface}`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Disc className={`w-5 h-5 ${theme.accentText}`} />
            <span className={`text-xs font-semibold uppercase tracking-wider ${theme.accentText}`}>
              Turn {state.turnIndex + 1} of {state.totalTurns} · Dare Roulette
            </span>
          </div>
          <span className="text-xs font-semibold text-stone-600 dark:text-slate-300">
            Hot Seat: {activePlayer.avatar} {activePlayer.name}
          </span>
        </div>

        {/* Animated Chamber Visual */}
        <div className="flex flex-col items-center justify-center py-2 space-y-4">
          <div className="relative w-44 h-44 flex items-center justify-center">
            <div className="absolute -top-2 left-1/2 -translate-x-1/2 z-10 w-0 h-0 border-l-[8px] border-l-transparent border-r-[8px] border-r-transparent border-t-[14px] border-t-stone-900 dark:border-t-white" />
            <svg
              viewBox="0 0 120 120"
              className="w-40 h-40 transition-transform duration-1000 ease-out drop-shadow-sm"
              style={{ transform: `rotate(${state.spinAngle}deg)` }}
            >
              <circle cx="60" cy="60" r="56" className="fill-stone-900 dark:fill-slate-800 stroke-stone-700" strokeWidth="3" />
              {[0, 60, 120, 180, 240, 300].map((deg, idx) => {
                const rad = ((deg - 90) * Math.PI) / 180;
                const cx = 60 + Math.cos(rad) * 34;
                const cy = 60 + Math.sin(rad) * 34;
                const fills = ['#10b981', '#f59e0b', '#f43f5e', '#10b981', '#f59e0b', '#f43f5e'];
                return (
                  <circle
                    key={deg}
                    cx={cx}
                    cy={cy}
                    r="11"
                    fill={fills[idx]}
                    opacity={state.phase === 'spinning' ? 0.95 : 0.85}
                  />
                );
              })}
              <circle cx="60" cy="60" r="14" className="fill-white dark:fill-slate-950" />
              <circle cx="60" cy="60" r="6" className="fill-indigo-500" />
            </svg>
          </div>
        </div>

        {state.phase === 'choose' && (
          <div className="space-y-4">
            <div className="text-center space-y-1">
              <h3 className="font-display text-xl font-extrabold text-stone-900 dark:text-white">
                {activePlayer.avatar} {activePlayer.name}, pick your risk level
              </h3>
              <p className="text-xs text-stone-500 dark:text-slate-400">
                Higher stakes unlock bolder dares and bigger point multipliers.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {TIERS.map((tier) => {
                const selected = state.selectedTier === tier.id;
                return (
                  <button
                    key={tier.id}
                    type="button"
                    disabled={!isMyTurn}
                    onClick={() => handleSelectTier(tier.id)}
                    className={`rounded-2xl p-4 text-left border-2 transition-all cursor-pointer disabled:opacity-60 ${
                      selected
                        ? tier.accent
                        : 'border-stone-200 dark:border-slate-700 bg-stone-50/70 dark:bg-slate-900/50 text-stone-700 dark:text-slate-200'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-display font-bold text-base flex items-center gap-1.5">
                        {tier.id === 'wild' ? (
                          <Flame className="w-4 h-4" />
                        ) : tier.id === 'bold' ? (
                          <Zap className="w-4 h-4" />
                        ) : (
                          <Sparkles className="w-4 h-4" />
                        )}
                        {tier.label}
                      </span>
                      <span className="font-mono text-xs font-extrabold">{tier.multiplier}</span>
                    </div>
                    <div className="text-xs opacity-80 mt-1">{tier.desc}</div>
                    <div className="font-mono text-xs font-bold mt-2">+{tier.points} pts</div>
                  </button>
                );
              })}
            </div>

            {isMyTurn ? (
              <button
                type="button"
                onClick={handleSpin}
                className={`w-full min-h-[50px] px-6 rounded-xl font-semibold text-sm flex items-center justify-center gap-2 cursor-pointer ${theme.primaryBtn}`}
              >
                <Disc className="w-4 h-4" />
                <span>Spin Dare Roulette ({state.selectedTier.toUpperCase()})</span>
              </button>
            ) : (
              <div className="rounded-xl p-4 text-center text-sm text-stone-500 dark:text-slate-400 bg-stone-50 dark:bg-slate-900/60">
                Waiting for {activePlayer.name} to spin the chamber...
              </div>
            )}
          </div>
        )}

        {state.phase === 'spinning' && (
          <div className="text-center py-4 space-y-1">
            <h3 className="font-display text-xl font-bold text-stone-900 dark:text-white">
              Spinning the {state.selectedTier.toUpperCase()} chamber...
            </h3>
            <p className="text-xs text-stone-500 dark:text-slate-400">
              Locking in {activePlayer.name}’s challenge!
            </p>
          </div>
        )}

        {state.phase === 'active' && state.activeCard && (
          <div className="space-y-5">
            <div className={`rounded-2xl p-5 space-y-3 border ${theme.surfaceSubtle}`}>
              <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wider">
                <span className={theme.accentText}>{state.activeCard.tier} Dare</span>
                <span className="font-mono text-emerald-600 dark:text-emerald-400">
                  +{state.activeCard.basePoints} pts
                </span>
              </div>
              <p className="font-display text-lg sm:text-xl font-bold text-stone-900 dark:text-white leading-snug">
                {state.activeCard.text}
              </p>
            </div>

            <HubTimerBar
              totalSeconds={state.activeCard.timerSec}
              startedAt={state.timerStartedAt}
              running={true}
              category={session.category}
              onExpire={() => {
                if (canResolve) handleResolve('expired');
              }}
            />

            {canResolve ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => handleResolve('completed')}
                  className={`min-h-[48px] px-5 rounded-xl font-semibold text-sm flex items-center justify-center gap-2 cursor-pointer ${theme.primaryBtn}`}
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Dare Completed (+{state.activeCard.basePoints} pts)</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleResolve('passed')}
                  className={`min-h-[48px] px-5 rounded-xl font-semibold text-sm flex items-center justify-center gap-2 cursor-pointer ${theme.secondaryBtn}`}
                >
                  <ShieldOff className="w-4 h-4" />
                  <span>Pass (0 pts)</span>
                </button>
              </div>
            ) : (
              <div className="rounded-xl p-3.5 text-center text-xs text-stone-500 dark:text-slate-400 bg-stone-50 dark:bg-slate-900/60">
                Cheer {activePlayer.name} on! Waiting for the host or active player to confirm.
              </div>
            )}
          </div>
        )}

        {state.phase === 'result' && (
          <div className="space-y-4 text-center">
            <div className={`rounded-2xl p-5 space-y-1.5 ${theme.surfaceSubtle}`}>
              <h3 className="font-display text-xl font-extrabold text-stone-900 dark:text-white">
                {state.lastOutcome === 'completed'
                  ? `Nerve Paid Off! +${state.lastPoints} pts`
                  : state.lastOutcome === 'expired'
                  ? 'Clock Hit Zero — 0 pts'
                  : 'Safe Pass — 0 pts'}
              </h3>
              <p className="text-sm text-stone-600 dark:text-slate-300">
                {state.lastOutcome === 'completed'
                  ? `${activePlayer.avatar} ${activePlayer.name} banked the full stakes.`
                  : `${activePlayer.avatar} ${activePlayer.name} skipped this chamber.`}
              </p>
            </div>

            {canResolve ? (
              <button
                type="button"
                onClick={handleNext}
                className={`w-full min-h-[48px] px-6 rounded-xl font-semibold text-sm flex items-center justify-center gap-2 cursor-pointer ${theme.primaryBtn}`}
              >
                <span>
                  {state.turnIndex + 1 >= state.totalTurns ? 'See Final Standings' : 'Next Player’s Turn'}
                </span>
                <ArrowRight className="w-4 h-4" />
              </button>
            ) : (
              <p className="text-xs text-stone-500 dark:text-slate-400">
                Waiting for the host to advance...
              </p>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
