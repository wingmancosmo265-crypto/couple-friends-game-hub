import { useState } from 'react';
import { CheckCircle2, HelpCircle } from 'lucide-react';
import { getModeTheme } from '../../../../components/ThemeHelpers';
import { sfx } from '../../../../lib/sound';
import { applyVerifiedPointDeltas } from '../../../engine/scoring';
import type { HubGameComponentProps } from '../../../types';
import { PassPlayGate } from '../../PassPlayGate';

interface HubTwoTruthsSubmission {
  statements: [string, string, string];
  order: [number, number, number]; // displayIdx -> origIdx (origIdx 2 is the lie)
}

interface HubTwoTruthsPayload {
  phase: 'submit' | 'vote' | 'reveal';
  submissions: Record<string, HubTwoTruthsSubmission>;
  spotlightIndex: number;
  votes: Record<string, number>;
  passIndex: number;
  passReady: boolean;
}

function readPayload(raw: Record<string, unknown>): HubTwoTruthsPayload {
  return {
    phase: raw.phase === 'vote' || raw.phase === 'reveal' ? raw.phase : 'submit',
    submissions: (raw.submissions as Record<string, HubTwoTruthsSubmission>) || {},
    spotlightIndex: Number(raw.spotlightIndex) || 0,
    votes: (raw.votes as Record<string, number>) || {},
    passIndex: Number(raw.passIndex) || 0,
    passReady: Boolean(raw.passReady),
  };
}

function shuffledTriple(): [number, number, number] {
  const arr: [number, number, number] = [0, 1, 2];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export function HubTwoTruthsGame({
  session,
  localPlayerId,
  onUpdateSession,
  onFinishGame,
}: HubGameComponentProps) {
  const theme = getModeTheme('friends');
  const state = readPayload(session.payload);
  const [t1, setT1] = useState('');
  const [t2, setT2] = useState('');
  const [lie, setLie] = useState('');

  const isPassPlay = session.playMode === 'passplay';
  const spotlightPlayer = session.players[state.spotlightIndex % session.players.length];
  const voters = session.players.filter((p) => p.id !== spotlightPlayer.id);

  const activeSubmitter = isPassPlay
    ? session.players[state.passIndex % session.players.length]
    : session.players.find((p) => p.id === localPlayerId) ?? session.players[0];

  const activeVoter = isPassPlay
    ? voters[state.passIndex % Math.max(1, voters.length)]
    : session.players.find((p) => p.id === localPlayerId);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!t1.trim() || !t2.trim() || !lie.trim() || !activeSubmitter) return;
    sfx.click();
    const sub: HubTwoTruthsSubmission = {
      statements: [t1.trim().slice(0, 110), t2.trim().slice(0, 110), lie.trim().slice(0, 110)],
      order: shuffledTriple(),
    };
    setT1('');
    setT2('');
    setLie('');

    onUpdateSession((prev) => {
      const cur = readPayload(prev.payload);
      const nextSubs = { ...cur.submissions, [activeSubmitter.id]: sub };
      const allIn = prev.players.every((p) => Boolean(nextSubs[p.id]));
      return {
        ...prev,
        payload: {
          ...cur,
          submissions: nextSubs,
          phase: allIn ? 'vote' : 'submit',
          passIndex: allIn ? 0 : Math.min(prev.players.length - 1, cur.passIndex + 1),
          passReady: false,
        },
      };
    });
  };

  const castVote = (displayIdx: number) => {
    if (!activeVoter || activeVoter.id === spotlightPlayer.id) return;
    sfx.click();

    onUpdateSession((prev) => {
      const cur = readPayload(prev.payload);
      const nextVotes = { ...cur.votes, [activeVoter.id]: displayIdx };
      const currentVoters = prev.players.filter((p) => p.id !== spotlightPlayer.id);
      const allVoted = currentVoters.every((p) => typeof nextVotes[p.id] === 'number');
      let nextPlayers = prev.players;

      if (allVoted) {
        const sub = cur.submissions[spotlightPlayer.id];
        const lieDisplayIdx = sub ? sub.order.indexOf(2) : 0;
        const deltas: Record<string, number> = {};
        let fooled = 0;
        for (const v of currentVoters) {
          if (nextVotes[v.id] === lieDisplayIdx) {
            deltas[v.id] = 100;
          } else {
            fooled += 1;
          }
        }
        deltas[spotlightPlayer.id] = fooled * 75;
        nextPlayers = applyVerifiedPointDeltas(prev.players, deltas);
        sfx.win();
      }

      return {
        ...prev,
        players: nextPlayers,
        payload: {
          ...cur,
          votes: nextVotes,
          phase: allVoted ? 'reveal' : 'vote',
          passIndex: allVoted ? 0 : Math.min(currentVoters.length - 1, cur.passIndex + 1),
          passReady: false,
        },
      };
    });
  };

  const nextSpotlight = () => {
    sfx.click();
    if (state.spotlightIndex + 1 >= session.players.length) {
      onFinishGame(
        {
          headline: 'Poker Faces Revealed!',
          subheadline: `Every player took the spotlight in Two Truths and a Lie.`,
          highlights: [
            `Completed all ${session.players.length} spotlight bluff rounds.`,
            'Spotting lies earned +100 pts; fooling friends earned +75 pts each.',
          ],
        },
        session.players
      );
      return;
    }

    onUpdateSession((prev) => ({
      ...prev,
      round: state.spotlightIndex + 1,
      payload: {
        ...readPayload(prev.payload),
        spotlightIndex: state.spotlightIndex + 1,
        phase: 'vote',
        votes: {},
        passIndex: 0,
        passReady: false,
      },
    }));
  };

  if (isPassPlay && state.phase === 'submit' && !state.passReady && activeSubmitter) {
    return (
      <PassPlayGate
        player={activeSubmitter}
        category="everyone"
        subtitle="Privately enter 2 true facts and 1 sneaky lie about yourself."
        onReady={() =>
          onUpdateSession((prev) => ({
            ...prev,
            payload: { ...readPayload(prev.payload), passReady: true },
          }))
        }
      />
    );
  }

  if (isPassPlay && state.phase === 'vote' && !state.passReady && activeVoter) {
    return (
      <PassPlayGate
        player={activeVoter}
        category="everyone"
        subtitle={`Spotlight on ${spotlightPlayer.name}! Vote privately on which statement is the lie.`}
        onReady={() =>
          onUpdateSession((prev) => ({
            ...prev,
            payload: { ...readPayload(prev.payload), passReady: true },
          }))
        }
      />
    );
  }

  const spotlightSub = state.submissions[spotlightPlayer.id];
  const lieDisplayIdx = spotlightSub ? spotlightSub.order.indexOf(2) : -1;

  return (
    <div className="max-w-2xl mx-auto space-y-5">
      <div className="flex items-center justify-between text-xs font-semibold text-stone-500 dark:text-slate-400">
        <span>
          {state.phase === 'submit'
            ? 'Step 1 · Private Submissions'
            : `Spotlight ${state.spotlightIndex + 1} of ${session.players.length}`}
        </span>
        <span className={theme.accentText}>Two Truths &amp; a Lie</span>
      </div>

      <div className={`rounded-3xl p-6 sm:p-8 space-y-5 ${theme.surface}`}>
        <div className="flex items-center gap-2 text-indigo-600 dark:text-indigo-400 text-xs font-bold uppercase tracking-wider">
          <HelpCircle className="w-4 h-4" />
          <span>Two Truths and a Lie</span>
        </div>

        {state.phase === 'submit' && (
          !isPassPlay && activeSubmitter && state.submissions[activeSubmitter.id] ? (
            <div className={`rounded-2xl p-6 text-center space-y-2 ${theme.surfaceSubtle}`}>
              <CheckCircle2 className="w-7 h-7 mx-auto text-emerald-500" />
              <p className="text-sm font-bold text-stone-900 dark:text-white">Statements locked in!</p>
              <p className="text-xs text-stone-500 dark:text-slate-400">
                {Object.keys(state.submissions).length}/{session.players.length} players ready...
              </p>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-3.5">
              <h2 className="font-display text-xl font-extrabold text-stone-900 dark:text-white">
                {activeSubmitter?.avatar} {activeSubmitter?.name}, write your 3 statements
              </h2>
              <input
                type="text"
                required
                maxLength={110}
                value={t1}
                onChange={(e) => setT1(e.target.value)}
                placeholder="Truth #1 (something actually true)"
                className="w-full min-h-[46px] px-4 rounded-xl text-sm bg-stone-50 dark:bg-slate-950/60 border border-stone-200 dark:border-slate-700 dark:text-white"
              />
              <input
                type="text"
                required
                maxLength={110}
                value={t2}
                onChange={(e) => setT2(e.target.value)}
                placeholder="Truth #2 (another real fact)"
                className="w-full min-h-[46px] px-4 rounded-xl text-sm bg-stone-50 dark:bg-slate-950/60 border border-stone-200 dark:border-slate-700 dark:text-white"
              />
              <input
                type="text"
                required
                maxLength={110}
                value={lie}
                onChange={(e) => setLie(e.target.value)}
                placeholder="The Lie (make it believable!)"
                className="w-full min-h-[46px] px-4 rounded-xl text-sm bg-rose-50/50 dark:bg-rose-950/20 border border-rose-300 dark:border-rose-800 dark:text-white"
              />
              <button
                type="submit"
                className={`w-full min-h-[48px] rounded-xl font-semibold text-sm cursor-pointer ${theme.primaryBtn}`}
              >
                Shuffle &amp; Lock In
              </button>
            </form>
          )
        )}

        {(state.phase === 'vote' || state.phase === 'reveal') && spotlightSub && (
          <div className="space-y-4">
            <h2 className="font-display text-xl font-extrabold text-stone-900 dark:text-white">
              Spotlight: {spotlightPlayer.avatar} {spotlightPlayer.name} — Spot the Lie!
            </h2>

            {state.phase === 'vote' && !isPassPlay && (localPlayerId === spotlightPlayer.id || (activeVoter && typeof state.votes[activeVoter.id] === 'number')) ? (
              <div className={`rounded-2xl p-6 text-center space-y-2 ${theme.surfaceSubtle}`}>
                <CheckCircle2 className="w-7 h-7 mx-auto text-emerald-500" />
                <p className="text-sm font-bold text-stone-900 dark:text-white">
                  {localPlayerId === spotlightPlayer.id ? 'Keep a poker face! Others are voting...' : 'Vote locked in!'}
                </p>
                <p className="text-xs text-stone-500 dark:text-slate-400">
                  {Object.keys(state.votes).length}/{voters.length} votes submitted
                </p>
              </div>
            ) : (
              <div className="space-y-2.5">
                {spotlightSub.order.map((origIdx, dispIdx) => {
                  const text = spotlightSub.statements[origIdx];
                  const isTheLie = state.phase === 'reveal' && dispIdx === lieDisplayIdx;
                  const pickers = state.phase === 'reveal'
                    ? voters.filter((v) => state.votes[v.id] === dispIdx)
                    : [];
                  return (
                    <button
                      key={dispIdx}
                      type="button"
                      disabled={state.phase === 'reveal'}
                      onClick={() => castVote(dispIdx)}
                      className={`w-full text-left rounded-2xl p-4 border text-sm font-semibold transition-all cursor-pointer disabled:cursor-default ${
                        isTheLie
                          ? 'border-rose-500 bg-rose-50 dark:bg-rose-950/40 text-stone-900 dark:text-white'
                          : 'border-slate-200 dark:border-slate-800 hover:border-indigo-400 bg-stone-50/70 dark:bg-slate-900/50 text-stone-800 dark:text-slate-200'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span>
                          {isTheLie ? '🎭 LIE: ' : `${dispIdx + 1}. `}
                          {text}
                        </span>
                        {pickers.length > 0 && (
                          <span className="text-xs shrink-0">{pickers.map((p) => p.avatar).join(' ')}</span>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            )}

            {state.phase === 'reveal' && (
              <button
                type="button"
                onClick={nextSpotlight}
                className={`w-full min-h-[48px] rounded-xl font-semibold text-sm cursor-pointer ${theme.primaryBtn}`}
              >
                {state.spotlightIndex + 1 >= session.players.length ? 'See Final Bluff Scores' : 'Next Spotlight →'}
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
