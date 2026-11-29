import { useState } from 'react';
import { CheckCircle2, Heart, Sparkles } from 'lucide-react';
import { getModeTheme } from '../../../../components/ThemeHelpers';
import { sfx } from '../../../../lib/sound';
import { MIND_SYNC_PROMPTS } from '../../../data/couplesPrompts';
import { applyVerifiedPointDeltas, computeAnswerSimilarity } from '../../../engine/scoring';
import type { HubGameComponentProps } from '../../../types';
import { PassPlayGate } from '../../PassPlayGate';

interface MindSyncPayload {
  roundIndex: number;
  answers: Record<string, string>;
  revealed: boolean;
  roundScored: boolean;
  similarityHistory: number[];
  passIndex: number;
  passReady: boolean;
  manualMatchGranted?: boolean;
}

const TOTAL_ROUNDS = 5;

function readPayload(raw: Record<string, unknown>): MindSyncPayload {
  return {
    roundIndex: Number(raw.roundIndex) || 0,
    answers: (raw.answers as Record<string, string>) || {},
    revealed: Boolean(raw.revealed),
    roundScored: Boolean(raw.roundScored),
    similarityHistory: Array.isArray(raw.similarityHistory) ? (raw.similarityHistory as number[]) : [],
    passIndex: Number(raw.passIndex) || 0,
    passReady: Boolean(raw.passReady),
    manualMatchGranted: Boolean(raw.manualMatchGranted),
  };
}

export function MindSyncGame({
  session,
  localPlayerId,
  onUpdateSession,
  onFinishGame,
}: HubGameComponentProps) {
  const theme = getModeTheme('couples');
  const state = readPayload(session.payload);
  const [draft, setDraft] = useState('');

  const prompt = MIND_SYNC_PROMPTS[state.roundIndex % MIND_SYNC_PROMPTS.length];
  const isPassPlay = session.playMode === 'passplay';
  const activePlayer = isPassPlay
    ? session.players[state.passIndex % session.players.length]
    : session.players.find((p) => p.id === localPlayerId) ?? session.players[0];

  const allAnswered = session.players.every((p) => Boolean(state.answers[p.id]?.trim()));
  const myAnswer = activePlayer ? state.answers[activePlayer.id] : undefined;

  const submitAnswer = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = draft.trim().slice(0, 120);
    if (!cleaned || !activePlayer) return;
    sfx.click();
    setDraft('');

    onUpdateSession((prev) => {
      const cur = readPayload(prev.payload);
      const nextAnswers = { ...cur.answers, [activePlayer.id]: cleaned };
      const everyoneIn = prev.players.every((p) => Boolean(nextAnswers[p.id]?.trim()));

      let nextPlayers = prev.players;
      let nextHistory = cur.similarityHistory;
      let roundScored = cur.roundScored;

      if (everyoneIn && !cur.roundScored) {
        const a0 = nextAnswers[prev.players[0].id] || '';
        const a1 = nextAnswers[prev.players[1]?.id ?? prev.players[0].id] || '';
        const sim = computeAnswerSimilarity(a0, a1);
        const pts = sim >= 80 ? 150 : sim >= 45 ? 100 : 40;
        const deltas: Record<string, number> = {};
        for (const p of prev.players) deltas[p.id] = pts;
        nextPlayers = applyVerifiedPointDeltas(prev.players, deltas);
        nextHistory = [...cur.similarityHistory, sim];
        roundScored = true;
        if (sim >= 60) sfx.win();
      }

      return {
        ...prev,
        players: nextPlayers,
        payload: {
          ...cur,
          answers: nextAnswers,
          revealed: everyoneIn,
          roundScored,
          similarityHistory: nextHistory,
          passIndex: everyoneIn ? 0 : Math.min(prev.players.length - 1, cur.passIndex + 1),
          passReady: false,
        },
      };
    });
  };

  const grantSameWavelengthBonus = () => {
    if (state.manualMatchGranted) return;
    sfx.win();
    onUpdateSession((prev) => {
      const cur = readPayload(prev.payload);
      if (cur.manualMatchGranted) return prev;
      const deltas: Record<string, number> = {};
      for (const p of prev.players) deltas[p.id] = 60;
      const nextHist = [...cur.similarityHistory];
      if (nextHist.length > 0) {
        nextHist[nextHist.length - 1] = Math.max(nextHist[nextHist.length - 1], 92);
      }
      return {
        ...prev,
        players: applyVerifiedPointDeltas(prev.players, deltas),
        payload: {
          ...cur,
          similarityHistory: nextHist,
          manualMatchGranted: true,
        },
      };
    });
  };

  const nextRound = () => {
    sfx.click();
    if (state.roundIndex + 1 >= TOTAL_ROUNDS) {
      const avg =
        state.similarityHistory.length > 0
          ? Math.round(
              state.similarityHistory.reduce((a, b) => a + b, 0) / state.similarityHistory.length
            )
          : 75;
      onFinishGame(
        {
          headline: avg >= 80 ? 'Telepathic Mind Sync!' : avg >= 55 ? 'Strong Wavelength!' : 'Cute Chaos Energy!',
          subheadline: `Across ${TOTAL_ROUNDS} rounds of Mind Sync, your answers aligned ${avg}% of the time.`,
          compatibilityPercent: avg,
          highlights: [
            `Completed all ${TOTAL_ROUNDS} Mind Sync questions together.`,
            `Highest round similarity: ${Math.max(0, ...state.similarityHistory)}%.`,
          ],
        },
        session.players
      );
      return;
    }

    onUpdateSession((prev) => {
      const cur = readPayload(prev.payload);
      return {
        ...prev,
        round: cur.roundIndex + 1,
        payload: {
          ...cur,
          roundIndex: cur.roundIndex + 1,
          answers: {},
          revealed: false,
          roundScored: false,
          passIndex: 0,
          passReady: false,
          manualMatchGranted: false,
        },
      };
    });
  };

  if (isPassPlay && !state.revealed && !state.passReady && activePlayer) {
    return (
      <PassPlayGate
        player={activePlayer}
        category="couples"
        subtitle={`Round ${state.roundIndex + 1}/${TOTAL_ROUNDS} · Answer secretly before comparing with your partner.`}
        onReady={() =>
          onUpdateSession((prev) => ({
            ...prev,
            payload: { ...readPayload(prev.payload), passReady: true },
          }))
        }
      />
    );
  }

  const latestSim = state.similarityHistory[state.similarityHistory.length - 1] ?? 0;

  return (
    <div className="max-w-2xl mx-auto space-y-5">
      <div className="flex items-center justify-between text-xs font-semibold text-stone-500 dark:text-slate-400">
        <span>Round {state.roundIndex + 1} of {TOTAL_ROUNDS}</span>
        <span className={theme.accentText}>Mind Sync · Couples</span>
      </div>

      <div className={`rounded-3xl p-6 sm:p-8 space-y-6 ${theme.surface}`}>
        <div className="space-y-2 text-center">
          <div className={`w-11 h-11 rounded-2xl mx-auto flex items-center justify-center ${theme.accentSoftBg} ${theme.accentText}`}>
            <Sparkles className="w-5 h-5" />
          </div>
          <h2 className="font-display text-xl sm:text-2xl font-extrabold text-stone-900 dark:text-white">
            {prompt.prompt}
          </h2>
        </div>

        {!state.revealed ? (
          myAnswer && !isPassPlay ? (
            <div className={`rounded-2xl p-5 text-center space-y-2 ${theme.surfaceSubtle}`}>
              <CheckCircle2 className="w-7 h-7 mx-auto text-emerald-500" />
              <p className="text-sm font-bold text-stone-900 dark:text-white">
                Answer locked in!
              </p>
              <p className="text-xs text-stone-500 dark:text-slate-400">
                Waiting for your partner to submit their answer...
              </p>
            </div>
          ) : (
            <form onSubmit={submitAnswer} className="space-y-4">
              {isPassPlay && activePlayer && (
                <div className="text-xs font-semibold text-center text-rose-600 dark:text-rose-400">
                  Answering as {activePlayer.avatar} {activePlayer.name}
                </div>
              )}
              <input
                type="text"
                maxLength={120}
                required
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                placeholder={prompt.placeholder}
                className="w-full min-h-[48px] px-4 rounded-xl text-sm font-medium bg-stone-50 dark:bg-slate-950/60 border border-stone-200 dark:border-slate-700 focus:outline-none focus:ring-2 focus:ring-rose-500 dark:text-white"
              />
              <button
                type="submit"
                disabled={!draft.trim()}
                className={`w-full min-h-[48px] rounded-xl font-semibold text-sm cursor-pointer disabled:opacity-50 ${theme.primaryBtn}`}
              >
                Lock In Secret Answer
              </button>
            </form>
          )
        ) : (
          <div className="space-y-5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {session.players.map((p) => (
                <div key={p.id} className={`rounded-2xl p-4 space-y-1.5 ${theme.surfaceSubtle}`}>
                  <div className="text-xs font-semibold text-stone-500 dark:text-slate-400">
                    {p.avatar} {p.name}
                  </div>
                  <div className="text-base font-bold text-stone-900 dark:text-white">
                    “{state.answers[p.id]}”
                  </div>
                </div>
              ))}
            </div>

            <div className="rounded-2xl p-4 bg-rose-50/80 dark:bg-rose-950/30 border border-rose-200/70 dark:border-rose-900/50 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Heart className="w-5 h-5 text-rose-500 fill-rose-500" />
                <div>
                  <div className="text-sm font-bold text-stone-900 dark:text-white">
                    Round Sync: {latestSim}%
                  </div>
                  <div className="text-xs text-stone-600 dark:text-slate-300">
                    {latestSim >= 80
                      ? 'Exact wavelength! +150 pts each'
                      : latestSim >= 45
                      ? 'Close vibe! +100 pts each'
                      : 'Different answers! +40 pts each'}
                  </div>
                </div>
              </div>
              {latestSim < 80 && !state.manualMatchGranted && (
                <button
                  type="button"
                  onClick={grantSameWavelengthBonus}
                  className={`min-h-[38px] px-3.5 rounded-xl text-xs font-semibold cursor-pointer ${theme.secondaryBtn}`}
                >
                  Meant the Same Thing! (+60)
                </button>
              )}
            </div>

            {allAnswered && (
              <button
                type="button"
                onClick={nextRound}
                className={`w-full min-h-[48px] rounded-xl font-semibold text-sm cursor-pointer ${theme.primaryBtn}`}
              >
                {state.roundIndex + 1 >= TOTAL_ROUNDS ? 'See Final Mind Sync %' : 'Next Question →'}
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
