import { CheckCircle2, Compass, Heart } from 'lucide-react';
import { getModeTheme } from '../../../../components/ThemeHelpers';
import { sfx } from '../../../../lib/sound';
import { CHOOSE_OUR_FATE_SCENARIOS } from '../../../data/couplesPrompts';
import { applyVerifiedPointDeltas } from '../../../engine/scoring';
import type { HubGameComponentProps } from '../../../types';
import { PassPlayGate } from '../../PassPlayGate';

interface FatePayload {
  roundIndex: number;
  picks: Record<string, 'A' | 'B' | 'C'>;
  revealed: boolean;
  matchesCount: number;
  passIndex: number;
  passReady: boolean;
}

const TOTAL_ROUNDS = CHOOSE_OUR_FATE_SCENARIOS.length;

function readPayload(raw: Record<string, unknown>): FatePayload {
  return {
    roundIndex: Number(raw.roundIndex) || 0,
    picks: (raw.picks as Record<string, 'A' | 'B' | 'C'>) || {},
    revealed: Boolean(raw.revealed),
    matchesCount: Number(raw.matchesCount) || 0,
    passIndex: Number(raw.passIndex) || 0,
    passReady: Boolean(raw.passReady),
  };
}

export function ChooseOurFateGame({
  session,
  localPlayerId,
  onUpdateSession,
  onFinishGame,
}: HubGameComponentProps) {
  const theme = getModeTheme('couples');
  const state = readPayload(session.payload);
  const scenario = CHOOSE_OUR_FATE_SCENARIOS[state.roundIndex % TOTAL_ROUNDS];
  const isPassPlay = session.playMode === 'passplay';

  const activePlayer = isPassPlay
    ? session.players[state.passIndex % session.players.length]
    : session.players.find((p) => p.id === localPlayerId) ?? session.players[0];

  const myPick = activePlayer ? state.picks[activePlayer.id] : undefined;

  const chooseOption = (optId: 'A' | 'B' | 'C') => {
    if (!activePlayer || state.revealed) return;
    sfx.click();

    onUpdateSession((prev) => {
      const cur = readPayload(prev.payload);
      const nextPicks = { ...cur.picks, [activePlayer.id]: optId };
      const allIn = prev.players.every((p) => Boolean(nextPicks[p.id]));

      let nextPlayers = prev.players;
      let nextMatches = cur.matchesCount;

      if (allIn && !cur.revealed) {
        const vals = prev.players.map((p) => nextPicks[p.id]);
        const matched = vals.length >= 2 && vals.every((v) => v === vals[0]);
        const pts = matched ? 150 : 60;
        const deltas: Record<string, number> = {};
        for (const p of prev.players) deltas[p.id] = pts;
        nextPlayers = applyVerifiedPointDeltas(prev.players, deltas);
        if (matched) {
          nextMatches += 1;
          sfx.win();
        }
      }

      return {
        ...prev,
        players: nextPlayers,
        payload: {
          ...cur,
          picks: nextPicks,
          revealed: allIn,
          matchesCount: nextMatches,
          passIndex: allIn ? 0 : Math.min(prev.players.length - 1, cur.passIndex + 1),
          passReady: false,
        },
      };
    });
  };

  const nextChapter = () => {
    sfx.click();
    if (state.roundIndex + 1 >= TOTAL_ROUNDS) {
      const pct = Math.round((state.matchesCount / TOTAL_ROUNDS) * 100);
      onFinishGame(
        {
          headline: pct >= 80 ? 'Destined Co-Pilots!' : pct >= 50 ? 'Balanced Adventure Duo' : 'Opposites Attract!',
          subheadline: `You chose the exact same fate on ${state.matchesCount} of ${TOTAL_ROUNDS} chapters.`,
          compatibilityPercent: Math.max(35, pct),
          highlights: [
            `${state.matchesCount}/${TOTAL_ROUNDS} matching fate choices.`,
            `Fate Sync rating: ${pct}%.`,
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
        category="couples"
        subtitle={`${scenario.chapter} · Choose your path secretly.`}
        onReady={() =>
          onUpdateSession((prev) => ({
            ...prev,
            payload: { ...readPayload(prev.payload), passReady: true },
          }))
        }
      />
    );
  }

  const allPickedSame =
    state.revealed &&
    session.players.length >= 2 &&
    session.players.every((p) => state.picks[p.id] === state.picks[session.players[0].id]);

  return (
    <div className="max-w-2xl mx-auto space-y-5">
      <div className="flex items-center justify-between text-xs font-semibold text-stone-500 dark:text-slate-400">
        <span>{scenario.chapter}</span>
        <span className={theme.accentText}>Matches: {state.matchesCount}/{TOTAL_ROUNDS}</span>
      </div>

      <div className={`rounded-3xl p-6 sm:p-8 space-y-6 ${theme.surface}`}>
        <div className="space-y-2 text-center">
          <div className={`w-11 h-11 rounded-2xl mx-auto flex items-center justify-center ${theme.accentSoftBg} ${theme.accentText}`}>
            <Compass className="w-5 h-5" />
          </div>
          <h2 className="font-display text-2xl font-extrabold text-stone-900 dark:text-white">
            {scenario.title}
          </h2>
          <p className="text-sm text-stone-600 dark:text-slate-300 max-w-lg mx-auto">
            {scenario.description}
          </p>
        </div>

        {!state.revealed && myPick && !isPassPlay ? (
          <div className={`rounded-2xl p-6 text-center space-y-2 ${theme.surfaceSubtle}`}>
            <CheckCircle2 className="w-7 h-7 mx-auto text-emerald-500" />
            <p className="text-sm font-bold text-stone-900 dark:text-white">Path {myPick} locked in!</p>
            <p className="text-xs text-stone-500 dark:text-slate-400">Waiting for your partner’s choice...</p>
          </div>
        ) : (
          <div className="space-y-3">
            {scenario.options.map((opt) => {
              const pickers = state.revealed
                ? session.players.filter((p) => state.picks[p.id] === opt.id)
                : [];
              return (
                <button
                  key={opt.id}
                  type="button"
                  disabled={state.revealed}
                  onClick={() => chooseOption(opt.id)}
                  className={`w-full text-left rounded-2xl p-4 transition-all cursor-pointer disabled:cursor-default border ${
                    pickers.length > 0
                      ? 'border-rose-400 bg-rose-50/70 dark:bg-rose-950/30 dark:border-rose-700'
                      : 'border-stone-200 dark:border-slate-800 hover:border-rose-300 dark:hover:border-rose-800 bg-stone-50/70 dark:bg-slate-900/50'
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="text-sm font-bold text-stone-900 dark:text-white">
                        {opt.id}. {opt.label}
                      </div>
                      <div className="text-xs text-stone-500 dark:text-slate-400 mt-0.5">
                        {opt.vibe}
                      </div>
                    </div>
                    {pickers.length > 0 && (
                      <div className="flex items-center gap-1 shrink-0">
                        {pickers.map((p) => (
                          <span
                            key={p.id}
                            className="text-xs font-semibold px-2 py-1 rounded-lg bg-white dark:bg-slate-900 border border-rose-200 dark:border-rose-800"
                          >
                            {p.avatar} {p.name}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        )}

        {state.revealed && (
          <div className="space-y-4">
            <div className="rounded-2xl p-4 bg-rose-50/80 dark:bg-rose-950/30 border border-rose-200/70 dark:border-rose-900/50 flex items-center gap-2.5">
              <Heart className="w-5 h-5 text-rose-500 fill-rose-500 shrink-0" />
              <div className="text-sm font-semibold text-stone-900 dark:text-white">
                {allPickedSame
                  ? 'Perfect Fate Match! You both picked the same adventure (+150 pts each).'
                  : 'Different paths! Fun to discover each other’s style (+60 pts each).'}
              </div>
            </div>

            <button
              type="button"
              onClick={nextChapter}
              className={`w-full min-h-[48px] rounded-xl font-semibold text-sm cursor-pointer ${theme.primaryBtn}`}
            >
              {state.roundIndex + 1 >= TOTAL_ROUNDS ? 'See Fate Compatibility' : 'Next Chapter →'}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
