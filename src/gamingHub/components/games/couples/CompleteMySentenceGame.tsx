import { useState } from 'react';
import { CheckCircle2, Heart, PenLine } from 'lucide-react';
import { getModeTheme } from '../../../../components/ThemeHelpers';
import { sfx } from '../../../../lib/sound';
import { COMPLETE_MY_SENTENCE_PROMPTS } from '../../../data/couplesPrompts';
import { applyVerifiedPointDeltas, computeAnswerSimilarity } from '../../../engine/scoring';
import type { HubGameComponentProps } from '../../../types';
import { PassPlayGate } from '../../PassPlayGate';

interface CompleteSentencePayload {
  roundIndex: number;
  endings: Record<string, string>;
  revealed: boolean;
  roundScored: boolean;
  bonusClaimed: boolean;
  syncScores: number[];
  passIndex: number;
  passReady: boolean;
}

const TOTAL_ROUNDS = 5;

function readPayload(raw: Record<string, unknown>): CompleteSentencePayload {
  return {
    roundIndex: Number(raw.roundIndex) || 0,
    endings: (raw.endings as Record<string, string>) || {},
    revealed: Boolean(raw.revealed),
    roundScored: Boolean(raw.roundScored),
    bonusClaimed: Boolean(raw.bonusClaimed),
    syncScores: Array.isArray(raw.syncScores) ? (raw.syncScores as number[]) : [],
    passIndex: Number(raw.passIndex) || 0,
    passReady: Boolean(raw.passReady),
  };
}

export function CompleteMySentenceGame({
  session,
  localPlayerId,
  onUpdateSession,
  onFinishGame,
}: HubGameComponentProps) {
  const theme = getModeTheme('couples');
  const state = readPayload(session.payload);
  const [draft, setDraft] = useState('');

  const item = COMPLETE_MY_SENTENCE_PROMPTS[state.roundIndex % COMPLETE_MY_SENTENCE_PROMPTS.length];
  const isPassPlay = session.playMode === 'passplay';
  const activePlayer = isPassPlay
    ? session.players[state.passIndex % session.players.length]
    : session.players.find((p) => p.id === localPlayerId) ?? session.players[0];

  const myEnding = activePlayer ? state.endings[activePlayer.id] : undefined;

  const submitEnding = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = draft.trim().slice(0, 140);
    if (!cleaned || !activePlayer) return;
    sfx.click();
    setDraft('');

    onUpdateSession((prev) => {
      const cur = readPayload(prev.payload);
      const nextEndings = { ...cur.endings, [activePlayer.id]: cleaned };
      const allIn = prev.players.every((p) => Boolean(nextEndings[p.id]?.trim()));
      let nextPlayers = prev.players;
      let nextSyncs = cur.syncScores;

      if (allIn && !cur.roundScored) {
        const e0 = nextEndings[prev.players[0].id] || '';
        const e1 = nextEndings[prev.players[1]?.id ?? prev.players[0].id] || '';
        const sim = Math.max(25, computeAnswerSimilarity(e0, e1));
        const pts = sim >= 70 ? 140 : sim >= 40 ? 100 : 60;
        const deltas: Record<string, number> = {};
        for (const p of prev.players) deltas[p.id] = pts;
        nextPlayers = applyVerifiedPointDeltas(prev.players, deltas);
        nextSyncs = [...cur.syncScores, sim];
        if (sim >= 60) sfx.win();
      }

      return {
        ...prev,
        players: nextPlayers,
        payload: {
          ...cur,
          endings: nextEndings,
          revealed: allIn,
          roundScored: allIn || cur.roundScored,
          syncScores: nextSyncs,
          passIndex: allIn ? 0 : Math.min(prev.players.length - 1, cur.passIndex + 1),
          passReady: false,
        },
      };
    });
  };

  const awardSpotOn = () => {
    if (state.bonusClaimed) return;
    sfx.win();
    onUpdateSession((prev) => {
      const cur = readPayload(prev.payload);
      if (cur.bonusClaimed) return prev;
      const deltas: Record<string, number> = {};
      for (const p of prev.players) deltas[p.id] = 60;
      const nextSyncs = [...cur.syncScores];
      if (nextSyncs.length > 0) nextSyncs[nextSyncs.length - 1] = 95;
      return {
        ...prev,
        players: applyVerifiedPointDeltas(prev.players, deltas),
        payload: { ...cur, bonusClaimed: true, syncScores: nextSyncs },
      };
    });
  };

  const nextRound = () => {
    sfx.click();
    if (state.roundIndex + 1 >= TOTAL_ROUNDS) {
      const avg =
        state.syncScores.length > 0
          ? Math.round(state.syncScores.reduce((a, b) => a + b, 0) / state.syncScores.length)
          : 72;
      onFinishGame(
        {
          headline: avg >= 75 ? 'Finishing Each Other’s Sentences!' : 'Sweet Storytellers!',
          subheadline: `You completed ${TOTAL_ROUNDS} sentence starters with a ${avg}% harmony score.`,
          compatibilityPercent: avg,
          highlights: [
            `Completed all ${TOTAL_ROUNDS} sentence starters independently.`,
            `Peak sentence match: ${Math.max(0, ...state.syncScores)}%.`,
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
        endings: {},
        revealed: false,
        roundScored: false,
        bonusClaimed: false,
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
        subtitle={`Round ${state.roundIndex + 1}/${TOTAL_ROUNDS} · Finish the sentence secretly.`}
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
        <span>Sentence {state.roundIndex + 1} of {TOTAL_ROUNDS}</span>
        <span className={theme.accentText}>Complete My Sentence</span>
      </div>

      <div className={`rounded-3xl p-6 sm:p-8 space-y-6 ${theme.surface}`}>
        <div className="text-center space-y-2">
          <div className={`w-11 h-11 rounded-2xl mx-auto flex items-center justify-center ${theme.accentSoftBg} ${theme.accentText}`}>
            <PenLine className="w-5 h-5" />
          </div>
          <h2 className="font-display text-xl sm:text-2xl font-extrabold text-stone-900 dark:text-white">
            “{item.starter}”
          </h2>
        </div>

        {!state.revealed ? (
          myEnding && !isPassPlay ? (
            <div className={`rounded-2xl p-6 text-center space-y-2 ${theme.surfaceSubtle}`}>
              <CheckCircle2 className="w-7 h-7 mx-auto text-emerald-500" />
              <p className="text-sm font-bold text-stone-900 dark:text-white">Sentence saved!</p>
              <p className="text-xs text-stone-500 dark:text-slate-400">Waiting for your partner to finish theirs...</p>
            </div>
          ) : (
            <form onSubmit={submitEnding} className="space-y-4">
              {isPassPlay && activePlayer && (
                <p className="text-xs font-semibold text-center text-rose-600 dark:text-rose-400">
                  Writing as {activePlayer.avatar} {activePlayer.name}
                </p>
              )}
              <textarea
                rows={3}
                required
                maxLength={140}
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                placeholder="Finish the sentence in your own words..."
                className="w-full p-4 rounded-xl text-sm bg-stone-50 dark:bg-slate-950/60 border border-stone-200 dark:border-slate-700 focus:outline-none focus:ring-2 focus:ring-rose-500 dark:text-white"
              />
              <button
                type="submit"
                disabled={!draft.trim()}
                className={`w-full min-h-[48px] rounded-xl font-semibold text-sm cursor-pointer disabled:opacity-50 ${theme.primaryBtn}`}
              >
                Lock In Ending
              </button>
            </form>
          )
        ) : (
          <div className="space-y-4">
            <div className="space-y-3">
              {session.players.map((p) => (
                <div key={p.id} className={`rounded-2xl p-4 space-y-1 ${theme.surfaceSubtle}`}>
                  <div className="text-xs font-semibold text-stone-500 dark:text-slate-400">
                    {p.avatar} {p.name}
                  </div>
                  <p className="text-sm sm:text-base text-stone-900 dark:text-white leading-relaxed">
                    <span className="text-stone-500 dark:text-slate-400">{item.starter} </span>
                    <strong className={theme.accentText}>{state.endings[p.id]}</strong>
                  </p>
                </div>
              ))}
            </div>

            {!state.bonusClaimed && (
              <button
                type="button"
                onClick={awardSpotOn}
                className={`w-full min-h-[44px] rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer ${theme.secondaryBtn}`}
              >
                <Heart className="w-4 h-4 text-rose-500 fill-rose-500" />
                <span>So Accurate! Award Both +60 Spot-On Bonus</span>
              </button>
            )}

            <button
              type="button"
              onClick={nextRound}
              className={`w-full min-h-[48px] rounded-xl font-semibold text-sm cursor-pointer ${theme.primaryBtn}`}
            >
              {state.roundIndex + 1 >= TOTAL_ROUNDS ? 'See Final Sync Results' : 'Next Sentence →'}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
