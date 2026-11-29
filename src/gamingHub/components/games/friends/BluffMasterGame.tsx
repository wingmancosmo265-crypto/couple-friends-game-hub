import { useState } from 'react';
import { CheckCircle2, Drama, ShieldAlert } from 'lucide-react';
import { getModeTheme } from '../../../../components/ThemeHelpers';
import { sfx } from '../../../../lib/sound';
import { BLUFF_MASTER_PAIRS } from '../../../data/friendsPrompts';
import { applyVerifiedPointDeltas, computeMajorityChoices } from '../../../engine/scoring';
import type { HubGameComponentProps } from '../../../types';
import { PassPlayGate } from '../../PassPlayGate';

interface BluffPayload {
  roundIndex: number;
  phase: 'answer' | 'vote' | 'reveal';
  blufferId: string;
  answers: Record<string, string>;
  votes: Record<string, string>; // voterId -> accusedPlayerId
  passIndex: number;
  passReady: boolean;
  caughtCount: number;
}

const TOTAL_ROUNDS = 3;

function readPayload(raw: Record<string, unknown>, players: HubGameComponentProps['session']['players']): BluffPayload {
  const roundIndex = Number(raw.roundIndex) || 0;
  const fallbackBluffer = players[roundIndex % Math.max(1, players.length)]?.id ?? '';
  return {
    roundIndex,
    phase: raw.phase === 'vote' || raw.phase === 'reveal' ? raw.phase : 'answer',
    blufferId: typeof raw.blufferId === 'string' && raw.blufferId ? raw.blufferId : fallbackBluffer,
    answers: (raw.answers as Record<string, string>) || {},
    votes: (raw.votes as Record<string, string>) || {},
    passIndex: Number(raw.passIndex) || 0,
    passReady: Boolean(raw.passReady),
    caughtCount: Number(raw.caughtCount) || 0,
  };
}

export function BluffMasterGame({
  session,
  localPlayerId,
  onUpdateSession,
  onFinishGame,
}: HubGameComponentProps) {
  const theme = getModeTheme('friends');
  const state = readPayload(session.payload, session.players);
  const [draft, setDraft] = useState('');

  const pair = BLUFF_MASTER_PAIRS[state.roundIndex % BLUFF_MASTER_PAIRS.length];
  const isPassPlay = session.playMode === 'passplay';
  const activePlayer = isPassPlay
    ? session.players[state.passIndex % session.players.length]
    : session.players.find((p) => p.id === localPlayerId) ?? session.players[0];

  const isBluffer = activePlayer?.id === state.blufferId;
  const shownPrompt = isBluffer ? pair.bluffPrompt : pair.realPrompt;

  const submitAnswer = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = draft.trim().slice(0, 80);
    if (!cleaned || !activePlayer) return;
    sfx.click();
    setDraft('');

    onUpdateSession((prev) => {
      const cur = readPayload(prev.payload, prev.players);
      const nextAnswers = { ...cur.answers, [activePlayer.id]: cleaned };
      const allAnswered = prev.players.every((p) => Boolean(nextAnswers[p.id]));
      return {
        ...prev,
        payload: {
          ...cur,
          answers: nextAnswers,
          phase: allAnswered ? 'vote' : 'answer',
          passIndex: allAnswered ? 0 : Math.min(prev.players.length - 1, cur.passIndex + 1),
          passReady: false,
        },
      };
    });
  };

  const castAccusation = (suspectId: string) => {
    if (!activePlayer || state.phase !== 'vote') return;
    sfx.click();

    onUpdateSession((prev) => {
      const cur = readPayload(prev.payload, prev.players);
      const nextVotes = { ...cur.votes, [activePlayer.id]: suspectId };
      const allVoted = prev.players.every((p) => Boolean(nextVotes[p.id]));

      let nextPlayers = prev.players;
      let nextCaught = cur.caughtCount;

      if (allVoted) {
        const { topChoices } = computeMajorityChoices(nextVotes);
        const caught = topChoices.includes(cur.blufferId);
        const deltas: Record<string, number> = {};
        for (const p of prev.players) {
          if (p.id === cur.blufferId) {
            deltas[p.id] = caught ? 20 : 180;
          } else {
            deltas[p.id] = nextVotes[p.id] === cur.blufferId ? 120 : 20;
          }
        }
        nextPlayers = applyVerifiedPointDeltas(prev.players, deltas);
        if (caught) nextCaught += 1;
        sfx.win();
      }

      return {
        ...prev,
        players: nextPlayers,
        payload: {
          ...cur,
          votes: nextVotes,
          phase: allVoted ? 'reveal' : 'vote',
          passIndex: allVoted ? 0 : Math.min(prev.players.length - 1, cur.passIndex + 1),
          passReady: false,
          caughtCount: nextCaught,
        },
      };
    });
  };

  const nextRound = () => {
    sfx.click();
    if (state.roundIndex + 1 >= TOTAL_ROUNDS) {
      onFinishGame(
        {
          headline: 'Bluff Master Showdown Complete!',
          subheadline: `The group caught the Bluff Master in ${state.caughtCount} of ${TOTAL_ROUNDS} rounds.`,
          highlights: [
            `Bluffers were caught ${state.caughtCount}/${TOTAL_ROUNDS} times.`,
            'Points awarded for spotting the bluffer and for surviving undetected!',
          ],
        },
        session.players
      );
      return;
    }

    const nextIdx = state.roundIndex + 1;
    const nextBluffer =
      session.players[(nextIdx + Math.floor(Math.random() * session.players.length)) % session.players.length]?.id ??
      session.players[0].id;

    onUpdateSession((prev) => ({
      ...prev,
      round: nextIdx,
      payload: {
        roundIndex: nextIdx,
        phase: 'answer',
        blufferId: nextBluffer,
        answers: {},
        votes: {},
        passIndex: 0,
        passReady: false,
        caughtCount: state.caughtCount,
      },
    }));
  };

  if (isPassPlay && state.phase !== 'reveal' && !state.passReady && activePlayer) {
    return (
      <PassPlayGate
        player={activePlayer}
        category="friends"
        subtitle={
          state.phase === 'answer'
            ? `Round ${state.roundIndex + 1}/${TOTAL_ROUNDS} · View your secret prompt and submit an answer.`
            : `Review everyone’s answers and secretly vote for the Bluff Master.`
        }
        onReady={() =>
          onUpdateSession((prev) => ({
            ...prev,
            payload: { ...readPayload(prev.payload, prev.players), passReady: true },
          }))
        }
      />
    );
  }

  const bluffer = session.players.find((p) => p.id === state.blufferId);

  return (
    <div className="max-w-2xl mx-auto space-y-5">
      <div className="flex items-center justify-between text-xs font-semibold text-stone-500 dark:text-slate-400">
        <span>Round {state.roundIndex + 1} of {TOTAL_ROUNDS}</span>
        <span className={theme.accentText}>Bluff Master</span>
      </div>

      <div className={`rounded-3xl p-6 sm:p-8 space-y-6 ${theme.surface}`}>
        {state.phase === 'answer' && (
          <>
            <div className="text-center space-y-2">
              <div className={`w-11 h-11 rounded-2xl mx-auto flex items-center justify-center ${theme.accentSoftBg} ${theme.accentText}`}>
                <Drama className="w-5 h-5" />
              </div>
              <p className="text-xs font-bold uppercase tracking-wider text-indigo-500">
                Your Secret Prompt {isPassPlay && activePlayer ? `(${activePlayer.name})` : ''}
              </p>
              <h2 className="font-display text-xl sm:text-2xl font-extrabold text-stone-900 dark:text-white">
                {shownPrompt}
              </h2>
            </div>

            {activePlayer && state.answers[activePlayer.id] && !isPassPlay ? (
              <div className={`rounded-2xl p-6 text-center space-y-2 ${theme.surfaceSubtle}`}>
                <CheckCircle2 className="w-7 h-7 mx-auto text-emerald-500" />
                <p className="text-sm font-bold text-stone-900 dark:text-white">Answer submitted!</p>
                <p className="text-xs text-stone-500 dark:text-slate-400">
                  {Object.keys(state.answers).length}/{session.players.length} players ready...
                </p>
              </div>
            ) : (
              <form onSubmit={submitAnswer} className="space-y-4">
                <input
                  type="text"
                  required
                  maxLength={80}
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  placeholder="Write a convincing short answer..."
                  className="w-full min-h-[48px] px-4 rounded-xl text-sm bg-stone-50 dark:bg-slate-950/60 border border-stone-200 dark:border-slate-700 dark:text-white"
                />
                <button
                  type="submit"
                  className={`w-full min-h-[48px] rounded-xl font-semibold text-sm cursor-pointer ${theme.primaryBtn}`}
                >
                  Lock In Answer
                </button>
              </form>
            )}
          </>
        )}

        {state.phase === 'vote' && (
          <div className="space-y-5">
            <div className="text-center space-y-1.5">
              <p className="text-xs font-bold uppercase tracking-wider text-amber-600 dark:text-amber-400">
                The Real Prompt Was:
              </p>
              <h2 className="font-display text-xl font-extrabold text-stone-900 dark:text-white">
                {pair.realPrompt}
              </h2>
              <p className="text-xs text-stone-500 dark:text-slate-400">
                One person answered a different secret question. Tap who you think is the Bluff Master!
              </p>
            </div>

            {activePlayer && state.votes[activePlayer.id] && !isPassPlay ? (
              <div className={`rounded-2xl p-6 text-center space-y-2 ${theme.surfaceSubtle}`}>
                <CheckCircle2 className="w-7 h-7 mx-auto text-emerald-500" />
                <p className="text-sm font-bold text-stone-900 dark:text-white">Accusation locked in!</p>
                <p className="text-xs text-stone-500 dark:text-slate-400">
                  {Object.keys(state.votes).length}/{session.players.length} votes in...
                </p>
              </div>
            ) : (
              <div className="space-y-2.5">
                {session.players.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => castAccusation(p.id)}
                    className={`w-full text-left rounded-2xl p-4 border border-slate-200 dark:border-slate-800 hover:border-indigo-400 dark:hover:border-indigo-600 transition-all cursor-pointer flex items-center justify-between gap-3 ${theme.surfaceSubtle}`}
                  >
                    <div>
                      <div className="text-xs font-semibold text-stone-500 dark:text-slate-400">
                        {p.avatar} {p.name} answered:
                      </div>
                      <div className="text-base font-bold text-stone-900 dark:text-white mt-0.5">
                        “{state.answers[p.id]}”
                      </div>
                    </div>
                    <span className={`text-xs font-bold shrink-0 ${theme.accentText}`}>Accuse →</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {state.phase === 'reveal' && (
          <div className="space-y-5">
            <div className="rounded-2xl p-5 bg-indigo-50/80 dark:bg-indigo-950/40 border border-indigo-200 dark:border-indigo-800 text-center space-y-2">
              <ShieldAlert className="w-7 h-7 mx-auto text-indigo-500" />
              <div className="text-xs font-bold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
                The Bluff Master Was
              </div>
              <div className="font-display text-2xl font-extrabold text-stone-900 dark:text-white">
                {bluffer?.avatar} {bluffer?.name}
              </div>
              <p className="text-xs text-stone-600 dark:text-slate-300">
                Their twist prompt: “{pair.bluffPrompt}”
              </p>
            </div>

            <button
              type="button"
              onClick={nextRound}
              className={`w-full min-h-[48px] rounded-xl font-semibold text-sm cursor-pointer ${theme.primaryBtn}`}
            >
              {state.roundIndex + 1 >= TOTAL_ROUNDS ? 'See Final Standings' : 'Next Bluff Round →'}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
