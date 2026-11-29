import { CheckCircle2, Eye, Search } from 'lucide-react';
import { getModeTheme } from '../../../../components/ThemeHelpers';
import { sfx } from '../../../../lib/sound';
import { RELATIONSHIP_DETECTIVE_CASES } from '../../../data/couplesPrompts';
import { applyVerifiedPointDeltas } from '../../../engine/scoring';
import type { HubGameComponentProps } from '../../../types';
import { PassPlayGate } from '../../PassPlayGate';

interface DetectivePayload {
  caseIndex: number;
  cluesShown: number;
  votes: Record<string, number>;
  revealed: boolean;
  solvedCases: number;
  passIndex: number;
  passReady: boolean;
}

const TOTAL_CASES = RELATIONSHIP_DETECTIVE_CASES.length;

function readPayload(raw: Record<string, unknown>): DetectivePayload {
  return {
    caseIndex: Number(raw.caseIndex) || 0,
    cluesShown: Math.max(1, Number(raw.cluesShown) || 1),
    votes: (raw.votes as Record<string, number>) || {},
    revealed: Boolean(raw.revealed),
    solvedCases: Number(raw.solvedCases) || 0,
    passIndex: Number(raw.passIndex) || 0,
    passReady: Boolean(raw.passReady),
  };
}

export function RelationshipDetectiveGame({
  session,
  localPlayerId,
  onUpdateSession,
  onFinishGame,
}: HubGameComponentProps) {
  const theme = getModeTheme('couples');
  const state = readPayload(session.payload);
  const currentCase = RELATIONSHIP_DETECTIVE_CASES[state.caseIndex % TOTAL_CASES];
  const isPassPlay = session.playMode === 'passplay';

  const activePlayer = isPassPlay
    ? session.players[state.passIndex % session.players.length]
    : session.players.find((p) => p.id === localPlayerId) ?? session.players[0];

  const myVote = activePlayer ? state.votes[activePlayer.id] : undefined;

  const revealNextClue = () => {
    if (state.cluesShown >= 3) return;
    sfx.click();
    onUpdateSession((prev) => ({
      ...prev,
      payload: { ...readPayload(prev.payload), cluesShown: Math.min(3, state.cluesShown + 1) },
    }));
  };

  const lockDeduction = (choiceIdx: number) => {
    if (!activePlayer || state.revealed) return;
    sfx.click();

    onUpdateSession((prev) => {
      const cur = readPayload(prev.payload);
      const nextVotes = { ...cur.votes, [activePlayer.id]: choiceIdx };
      const allIn = prev.players.every((p) => typeof nextVotes[p.id] === 'number');
      let nextPlayers = prev.players;
      let nextSolved = cur.solvedCases;

      if (allIn && !cur.revealed) {
        const baseReward = cur.cluesShown === 1 ? 180 : cur.cluesShown === 2 ? 140 : 100;
        const deltas: Record<string, number> = {};
        let anyRight = false;
        for (const p of prev.players) {
          if (nextVotes[p.id] === currentCase.correctIndex) {
            deltas[p.id] = baseReward;
            anyRight = true;
          } else {
            deltas[p.id] = 20;
          }
        }
        nextPlayers = applyVerifiedPointDeltas(prev.players, deltas);
        if (anyRight) {
          nextSolved += 1;
          sfx.win();
        }
      }

      return {
        ...prev,
        players: nextPlayers,
        payload: {
          ...cur,
          votes: nextVotes,
          revealed: allIn,
          solvedCases: nextSolved,
          passIndex: allIn ? 0 : Math.min(prev.players.length - 1, cur.passIndex + 1),
          passReady: false,
        },
      };
    });
  };

  const nextCase = () => {
    sfx.click();
    if (state.caseIndex + 1 >= TOTAL_CASES) {
      const pct = Math.round((state.solvedCases / TOTAL_CASES) * 100);
      onFinishGame(
        {
          headline: pct >= 75 ? 'Master Detective Duo!' : 'Case Files Closed!',
          subheadline: `You cracked ${state.solvedCases} of ${TOTAL_CASES} cozy relationship mysteries.`,
          compatibilityPercent: Math.max(40, pct),
          highlights: [
            `Solved ${state.solvedCases}/${TOTAL_CASES} detective cases.`,
            'Fewer clues uncovered awarded higher deduction bonuses.',
          ],
        },
        session.players
      );
      return;
    }

    onUpdateSession((prev) => ({
      ...prev,
      round: state.caseIndex + 1,
      payload: {
        ...readPayload(prev.payload),
        caseIndex: state.caseIndex + 1,
        cluesShown: 1,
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
        category="couples"
        subtitle={`Case ${state.caseIndex + 1}/${TOTAL_CASES} · Review the evidence and lock in your deduction secretly.`}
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
        <span>Case File {state.caseIndex + 1} of {TOTAL_CASES}</span>
        <span className={theme.accentText}>
          Reward if solved now: {state.cluesShown === 1 ? '180' : state.cluesShown === 2 ? '140' : '100'} pts
        </span>
      </div>

      <div className={`rounded-3xl p-6 sm:p-8 space-y-5 ${theme.surface}`}>
        <div className="space-y-2">
          <div className="flex items-center gap-2 text-rose-600 dark:text-rose-400 text-xs font-bold uppercase tracking-wider">
            <Search className="w-4 h-4" />
            <span>Relationship Detective</span>
          </div>
          <h2 className="font-display text-xl sm:text-2xl font-extrabold text-stone-900 dark:text-white">
            {currentCase.title}
          </h2>
          <p className="text-sm text-stone-600 dark:text-slate-300 leading-relaxed">
            {currentCase.premise}
          </p>
        </div>

        {/* Evidence Board */}
        <div className={`rounded-2xl p-4 space-y-2.5 ${theme.surfaceSubtle}`}>
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-stone-600 dark:text-slate-300">
              Evidence Clues ({state.cluesShown}/3)
            </span>
            {!state.revealed && state.cluesShown < 3 && (
              <button
                type="button"
                onClick={revealNextClue}
                className={`min-h-[32px] px-3 rounded-lg text-xs font-semibold flex items-center gap-1 cursor-pointer ${theme.secondaryBtn}`}
              >
                <Eye className="w-3.5 h-3.5" />
                <span>Uncover Clue {state.cluesShown + 1}</span>
              </button>
            )}
          </div>
          <ul className="space-y-2 text-sm text-stone-800 dark:text-slate-200">
            {currentCase.clues.slice(0, state.cluesShown).map((clue, idx) => (
              <li key={idx} className="leading-relaxed">
                <strong>Clue #{idx + 1}:</strong> {clue}
              </li>
            ))}
          </ul>
        </div>

        <div className="space-y-3">
          <h3 className="text-sm font-bold text-stone-900 dark:text-white">
            {currentCase.question}
          </h3>

          {!state.revealed && typeof myVote === 'number' && !isPassPlay ? (
            <div className={`rounded-2xl p-5 text-center space-y-1.5 ${theme.surfaceSubtle}`}>
              <CheckCircle2 className="w-6 h-6 mx-auto text-emerald-500" />
              <p className="text-sm font-bold text-stone-900 dark:text-white">Deduction locked in!</p>
              <p className="text-xs text-stone-500 dark:text-slate-400">Waiting for your partner’s verdict...</p>
            </div>
          ) : (
            <div className="space-y-2.5">
              {currentCase.options.map((opt, idx) => {
                const isCorrect = state.revealed && idx === currentCase.correctIndex;
                const voters = state.revealed
                  ? session.players.filter((p) => state.votes[p.id] === idx)
                  : [];
                return (
                  <button
                    key={idx}
                    type="button"
                    disabled={state.revealed}
                    onClick={() => lockDeduction(idx)}
                    className={`w-full text-left rounded-xl p-3.5 text-sm font-medium border transition-all cursor-pointer disabled:cursor-default ${
                      isCorrect
                        ? 'border-emerald-500 bg-emerald-50 dark:bg-emerald-950/40 text-stone-900 dark:text-white'
                        : 'border-stone-200 dark:border-slate-800 hover:border-rose-300 dark:hover:border-rose-700 bg-stone-50/70 dark:bg-slate-900/50 text-stone-800 dark:text-slate-200'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span>{opt}</span>
                      {voters.length > 0 && (
                        <span className="text-xs font-semibold shrink-0">
                          {voters.map((v) => v.avatar).join(' ')}
                        </span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {state.revealed && (
          <div className="space-y-4">
            <div className="rounded-2xl p-4 bg-emerald-50/80 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900/50 text-sm text-stone-800 dark:text-slate-200">
              <strong>Case Solution:</strong> {currentCase.explanation}
            </div>
            <button
              type="button"
              onClick={nextCase}
              className={`w-full min-h-[48px] rounded-xl font-semibold text-sm cursor-pointer ${theme.primaryBtn}`}
            >
              {state.caseIndex + 1 >= TOTAL_CASES ? 'Close Detective Bureau' : 'Next Case File →'}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
