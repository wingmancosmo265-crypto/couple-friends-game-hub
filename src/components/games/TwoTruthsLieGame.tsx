import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  Eye,
  Lightbulb,
  RotateCcw,
  Sparkles,
  Trophy,
  XCircle,
} from 'lucide-react';
import { TWO_TRUTHS_EXAMPLES } from '../../data/prompts';
import { sfx } from '../../lib/sound';
import type { RoomState, TwoTruthsSubmission } from '../../types';
import { getModeTheme } from '../ThemeHelpers';

interface TwoTruthsLieGameProps {
  room: RoomState;
  localPlayerId: string;
  onUpdateRoom: (updater: (prev: RoomState) => RoomState) => void;
  onExitToHub: () => void;
}

function createShuffledOrder(): [number, number, number] {
  const arr = [0, 1, 2];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr as [number, number, number];
}

export function TwoTruthsLieGame({
  room,
  localPlayerId,
  onUpdateRoom,
  onExitToHub,
}: TwoTruthsLieGameProps) {
  const theme = getModeTheme(room.mode);
  const game = room.twotruths;
  const isPassPlay = room.connectionMode === 'passplay';

  const [truth1, setTruth1] = useState('');
  const [truth2, setTruth2] = useState('');
  const [lie, setLie] = useState('');
  const [exampleIdx, setExampleIdx] = useState(0);

  // Active player during submit phase
  const submitActor = isPassPlay
    ? room.players[game.passPlayIndex] ?? room.players[0]
    : room.players.find((p) => p.id === localPlayerId) ?? room.players[0];

  // Spotlight player & eligible voters during vote/reveal phases
  const spotlightPlayerId = game.spotlightOrder[game.spotlightIndex];
  const spotlightPlayer = room.players.find((p) => p.id === spotlightPlayerId);
  const spotlightSubmission = spotlightPlayerId ? game.submissions[spotlightPlayerId] : undefined;
  const eligibleVoters = room.players.filter((p) => p.id !== spotlightPlayerId);

  const voteActor = isPassPlay
    ? eligibleVoters[game.passPlayIndex] ?? eligibleVoters[0]
    : room.players.find((p) => p.id === localPlayerId);

  // Auto-advance from submit -> vote in multi-device once all players submit
  useEffect(() => {
    if (game.phase !== 'submit' || isPassPlay) return;
    const submittedCount = room.players.filter((p) => Boolean(game.submissions[p.id])).length;
    if (room.players.length >= 2 && submittedCount >= room.players.length) {
      const t = window.setTimeout(() => startSpotlightVoting(), 450);
      return () => window.clearTimeout(t);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [game.submissions, game.phase, room.players.length, isPassPlay]);

  // Auto-reveal in multi-device once all non-spotlight voters lock in
  useEffect(() => {
    if (game.phase !== 'vote' || isPassPlay) return;
    const votedCount = eligibleVoters.filter((v) => game.votes[v.id] !== undefined).length;
    if (eligibleVoters.length > 0 && votedCount >= eligibleVoters.length) {
      const t = window.setTimeout(() => revealCurrentSpotlight(), 450);
      return () => window.clearTimeout(t);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [game.votes, game.phase, eligibleVoters.length, isPassPlay]);

  const fillExample = () => {
    sfx.click();
    const ex = TWO_TRUTHS_EXAMPLES[exampleIdx % TWO_TRUTHS_EXAMPLES.length];
    setTruth1(ex.truth1);
    setTruth2(ex.truth2);
    setLie(ex.lie);
    setExampleIdx((i) => i + 1);
  };

  const startSpotlightVoting = () => {
    onUpdateRoom((prev) => {
      if (prev.twotruths.phase !== 'submit') return prev;
      const order = prev.players
        .map((p) => p.id)
        .filter((id) => Boolean(prev.twotruths.submissions[id]));
      if (order.length === 0) return prev;
      return {
        ...prev,
        twotruths: {
          ...prev.twotruths,
          phase: 'vote',
          spotlightOrder: order,
          spotlightIndex: 0,
          votes: {},
          roundPoints: {},
          passPlayIndex: 0,
          passPlayReady: false,
        },
      };
    });
  };

  const handleSubmitStatements = (e: React.FormEvent) => {
    e.preventDefault();
    if (!submitActor || !truth1.trim() || !truth2.trim() || !lie.trim()) return;
    sfx.join();

    const submission: TwoTruthsSubmission = {
      playerId: submitActor.id,
      statements: [truth1.trim(), truth2.trim(), lie.trim()],
      lieIndex: 2,
      shuffledOrder: createShuffledOrder(),
    };

    setTruth1('');
    setTruth2('');
    setLie('');

    onUpdateRoom((prev) => {
      const nextSubmissions = {
        ...prev.twotruths.submissions,
        [submitActor.id]: submission,
      };

      if (prev.connectionMode === 'passplay') {
        const nextIdx = prev.twotruths.passPlayIndex + 1;
        if (nextIdx < prev.players.length) {
          return {
            ...prev,
            twotruths: {
              ...prev.twotruths,
              submissions: nextSubmissions,
              passPlayIndex: nextIdx,
              passPlayReady: false,
            },
          };
        }
        // All Pass & Play players submitted -> launch spotlight vote
        const order = prev.players.map((p) => p.id).filter((id) => Boolean(nextSubmissions[id]));
        return {
          ...prev,
          twotruths: {
            ...prev.twotruths,
            phase: 'vote',
            submissions: nextSubmissions,
            spotlightOrder: order,
            spotlightIndex: 0,
            votes: {},
            roundPoints: {},
            passPlayIndex: 0,
            passPlayReady: false,
          },
        };
      }

      return {
        ...prev,
        twotruths: {
          ...prev.twotruths,
          submissions: nextSubmissions,
        },
      };
    });
  };

  const computeSpotlightReveal = (
    prev: RoomState,
    votes: Record<string, number>
  ): RoomState => {
    const spId = prev.twotruths.spotlightOrder[prev.twotruths.spotlightIndex];
    const sub = prev.twotruths.submissions[spId];
    if (!sub) return prev;

    const actualLieDisplayIdx = sub.shuffledOrder.indexOf(sub.lieIndex);
    const roundPoints: Record<string, number> = {};
    const totalGamePoints = { ...prev.twotruths.totalGamePoints };

    let fooledCount = 0;
    for (const p of prev.players) {
      if (p.id === spId) continue;
      const picked = votes[p.id];
      if (picked === actualLieDisplayIdx) {
        roundPoints[p.id] = 100;
        totalGamePoints[p.id] = (totalGamePoints[p.id] || 0) + 100;
      } else if (picked !== undefined) {
        fooledCount += 1;
        roundPoints[p.id] = 0;
      }
    }

    const bluffBonus = fooledCount * 75;
    roundPoints[spId] = bluffBonus;
    totalGamePoints[spId] = (totalGamePoints[spId] || 0) + bluffBonus;

    sfx.flip();

    return {
      ...prev,
      twotruths: {
        ...prev.twotruths,
        phase: 'reveal',
        votes,
        roundPoints,
        totalGamePoints,
      },
    };
  };

  const revealCurrentSpotlight = () => {
    onUpdateRoom((prev) => {
      if (prev.twotruths.phase !== 'vote') return prev;
      return computeSpotlightReveal(prev, prev.twotruths.votes);
    });
  };

  const handleVoteLie = (displayIdx: number) => {
    if (!voteActor || voteActor.id === spotlightPlayerId) return;
    sfx.click();

    onUpdateRoom((prev) => {
      if (prev.twotruths.phase !== 'vote') return prev;
      const nextVotes = { ...prev.twotruths.votes, [voteActor.id]: displayIdx };

      if (prev.connectionMode === 'passplay') {
        const spId = prev.twotruths.spotlightOrder[prev.twotruths.spotlightIndex];
        const voters = prev.players.filter((p) => p.id !== spId);
        const nextIdx = prev.twotruths.passPlayIndex + 1;
        if (nextIdx < voters.length) {
          return {
            ...prev,
            twotruths: {
              ...prev.twotruths,
              votes: nextVotes,
              passPlayIndex: nextIdx,
              passPlayReady: false,
            },
          };
        }
        return computeSpotlightReveal(prev, nextVotes);
      }

      return {
        ...prev,
        twotruths: {
          ...prev.twotruths,
          votes: nextVotes,
        },
      };
    });
  };

  const handleNextSpotlight = () => {
    sfx.click();
    onUpdateRoom((prev) => {
      const nextIdx = prev.twotruths.spotlightIndex + 1;
      if (nextIdx < prev.twotruths.spotlightOrder.length) {
        return {
          ...prev,
          twotruths: {
            ...prev.twotruths,
            phase: 'vote',
            spotlightIndex: nextIdx,
            votes: {},
            roundPoints: {},
            passPlayIndex: 0,
            passPlayReady: false,
          },
        };
      }

      // Game Summary — commit total points once to room scores
      sfx.win();
      const updatedPlayers = prev.twotruths.scoreCommitted
        ? prev.players
        : prev.players.map((p) => ({
            ...p,
            score: p.score + (prev.twotruths.totalGamePoints[p.id] || 0),
          }));

      return {
        ...prev,
        players: updatedPlayers,
        twotruths: {
          ...prev.twotruths,
          phase: 'summary',
          scoreCommitted: true,
        },
      };
    });
  };

  const handlePlayNewRound = () => {
    sfx.join();
    onUpdateRoom((prev) => ({
      ...prev,
      twotruths: {
        phase: 'submit',
        submissions: {},
        spotlightOrder: [],
        spotlightIndex: 0,
        votes: {},
        roundPoints: {},
        totalGamePoints: {},
        passPlayIndex: 0,
        passPlayReady: false,
        scoreCommitted: false,
      },
    }));
  };

  // ==================== PHASE 1: PRIVATE SUBMISSION ====================
  if (game.phase === 'submit') {
    if (isPassPlay && !game.passPlayReady && submitActor) {
      return (
        <main className="max-w-xl mx-auto px-4 py-12">
          <div className={`rounded-3xl p-8 text-center space-y-6 ${theme.surface}`}>
            <div className="text-xs font-semibold text-stone-500 dark:text-slate-400">
              Two Truths &amp; a Lie · Private Entry ({game.passPlayIndex + 1}/{room.players.length})
            </div>
            <div className="text-6xl">{submitActor.avatar}</div>
            <div className="space-y-1">
              <h1 className="font-display text-2xl font-extrabold">
                Pass device to {submitActor.name}
              </h1>
              <p className="text-sm text-stone-600 dark:text-slate-300">
                Write 2 true statements and 1 believable lie privately—we’ll shuffle them automatically.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                sfx.click();
                onUpdateRoom((prev) => ({
                  ...prev,
                  twotruths: { ...prev.twotruths, passPlayReady: true },
                }));
              }}
              className={`w-full min-h-[52px] rounded-xl font-semibold text-sm cursor-pointer ${theme.primaryBtn}`}
            >
              I’m {submitActor.name} — Write Statements
            </button>
          </div>
        </main>
      );
    }

    const alreadySubmitted = Boolean(submitActor && game.submissions[submitActor.id]);
    const submittedCount = room.players.filter((p) => Boolean(game.submissions[p.id])).length;

    return (
      <main className="max-w-3xl mx-auto px-4 sm:px-6 py-6 pb-20 space-y-6">
        <div>
          <button
            type="button"
            onClick={onExitToHub}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-stone-500 dark:text-slate-400 hover:text-stone-900 dark:hover:text-white mb-1 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Back to Game Hub
          </button>
          <h1 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight">
            Two Truths &amp; a Lie
          </h1>
          <p className="text-sm text-stone-600 dark:text-slate-300 mt-0.5">
            +100 pts for spotting a lie · +75 pts for every player your bluff fools
          </p>
        </div>

        {alreadySubmitted && !isPassPlay ? (
          <section className={`rounded-3xl p-8 text-center space-y-5 ${theme.surface}`}>
            <CheckCircle2 className="w-12 h-12 text-emerald-500 mx-auto" />
            <div className="space-y-1">
              <h2 className="font-display text-2xl font-bold">Statements Locked In!</h2>
              <p className="text-sm text-stone-600 dark:text-slate-300">
                Waiting for other players ({submittedCount}/{room.players.length} ready).
              </p>
            </div>
            <div className="flex flex-wrap justify-center gap-3 text-xs">
              {room.players.map((p) => (
                <span
                  key={p.id}
                  className={
                    game.submissions[p.id]
                      ? 'font-semibold text-emerald-600 dark:text-emerald-400'
                      : 'text-stone-400'
                  }
                >
                  {p.avatar} {p.name} {game.submissions[p.id] ? '✓' : '...'}
                </span>
              ))}
            </div>
            {submittedCount >= 1 && (
              <button
                type="button"
                onClick={startSpotlightVoting}
                className={`min-h-[46px] px-6 rounded-xl text-sm font-semibold cursor-pointer ${theme.primaryBtn}`}
              >
                Start Spotlight Now
              </button>
            )}
          </section>
        ) : (
          <form
            onSubmit={handleSubmitStatements}
            className={`rounded-3xl p-6 sm:p-8 space-y-5 ${theme.surface}`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <span className="text-2xl">{submitActor?.avatar}</span>
                <h2 className="font-display text-xl font-bold">
                  {submitActor?.name}’s Secret Entry
                </h2>
              </div>
              <button
                type="button"
                onClick={fillExample}
                className={`min-h-[38px] px-3 rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer ${theme.secondaryBtn}`}
              >
                <Lightbulb className="w-3.5 h-3.5" />
                <span>Fill Example</span>
              </button>
            </div>

            <div className="space-y-4">
              <div className="space-y-1.5">
                <label htmlFor="tt-truth1" className="block text-xs font-bold text-emerald-700 dark:text-emerald-400">
                  Truth #1
                </label>
                <input
                  id="tt-truth1"
                  type="text"
                  required
                  maxLength={140}
                  value={truth1}
                  onChange={(e) => setTruth1(e.target.value)}
                  placeholder="Something genuinely true about you..."
                  className="w-full min-h-[46px] px-4 rounded-xl text-sm bg-stone-50 dark:bg-slate-900/70 border border-stone-200 dark:border-slate-700 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="tt-truth2" className="block text-xs font-bold text-emerald-700 dark:text-emerald-400">
                  Truth #2
                </label>
                <input
                  id="tt-truth2"
                  type="text"
                  required
                  maxLength={140}
                  value={truth2}
                  onChange={(e) => setTruth2(e.target.value)}
                  placeholder="Another surprising true fact..."
                  className="w-full min-h-[46px] px-4 rounded-xl text-sm bg-stone-50 dark:bg-slate-900/70 border border-stone-200 dark:border-slate-700 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="tt-lie" className="block text-xs font-bold text-rose-600 dark:text-rose-400">
                  The Lie (Your Bluff)
                </label>
                <input
                  id="tt-lie"
                  type="text"
                  required
                  maxLength={140}
                  value={lie}
                  onChange={(e) => setLie(e.target.value)}
                  placeholder="A convincing bluff to fool everyone..."
                  className="w-full min-h-[46px] px-4 rounded-xl text-sm bg-stone-50 dark:bg-slate-900/70 border border-rose-200 dark:border-rose-900/70 focus:outline-none focus:ring-2 focus:ring-rose-500"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={!truth1.trim() || !truth2.trim() || !lie.trim()}
              className={`w-full min-h-[50px] rounded-xl font-semibold text-sm flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 ${theme.primaryBtn}`}
            >
              <Check className="w-4 h-4" />
              <span>Lock In &amp; Shuffle</span>
            </button>
          </form>
        )}
      </main>
    );
  }

  // ==================== PHASE 2: SPOTLIGHT VOTING ====================
  if (game.phase === 'vote' && spotlightPlayer && spotlightSubmission) {
    if (isPassPlay && !game.passPlayReady && voteActor) {
      return (
        <main className="max-w-xl mx-auto px-4 py-12">
          <div className={`rounded-3xl p-8 text-center space-y-6 ${theme.surface}`}>
            <div className="text-xs font-semibold text-stone-500 dark:text-slate-400">
              Spotlight: {spotlightPlayer.avatar} {spotlightPlayer.name} · Secret Vote
            </div>
            <div className="text-6xl">{voteActor.avatar}</div>
            <div className="space-y-1">
              <h1 className="font-display text-2xl font-extrabold">
                Pass device to {voteActor.name}
              </h1>
              <p className="text-sm text-stone-600 dark:text-slate-300">
                Vote on which of {spotlightPlayer.name}’s statements is the lie.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                sfx.click();
                onUpdateRoom((prev) => ({
                  ...prev,
                  twotruths: { ...prev.twotruths, passPlayReady: true },
                }));
              }}
              className={`w-full min-h-[52px] rounded-xl font-semibold text-sm cursor-pointer ${theme.primaryBtn}`}
            >
              I’m {voteActor.name} — Show Statements
            </button>
          </div>
        </main>
      );
    }

    const isSpotlightSelf = !isPassPlay && localPlayerId === spotlightPlayerId;
    const myVote = voteActor ? game.votes[voteActor.id] : undefined;
    const votedCount = eligibleVoters.filter((v) => game.votes[v.id] !== undefined).length;

    return (
      <main className="max-w-3xl mx-auto px-4 sm:px-6 py-6 pb-20 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-xs font-semibold text-stone-500 dark:text-slate-400">
              Spotlight {game.spotlightIndex + 1} of {game.spotlightOrder.length}
            </p>
            <h1 className="font-display text-2xl sm:text-3xl font-extrabold">
              {spotlightPlayer.avatar} Spot {spotlightPlayer.name}’s Lie
            </h1>
          </div>

          {!isPassPlay && (
            <button
              type="button"
              onClick={revealCurrentSpotlight}
              className={`min-h-[42px] px-4 rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer ${theme.secondaryBtn}`}
            >
              <Eye className="w-4 h-4" />
              <span>Reveal Lie ({votedCount}/{eligibleVoters.length})</span>
            </button>
          )}
        </div>

        <section className={`rounded-3xl p-6 sm:p-8 space-y-4 ${theme.surface}`}>
          <p className="text-sm text-stone-600 dark:text-slate-300">
            {isSpotlightSelf
              ? 'Keep your poker face! Everyone else is voting on which statement is your lie.'
              : `Voting as ${voteActor?.avatar ?? ''} ${voteActor?.name ?? 'Player'} — tap the statement you think is the LIE:`}
          </p>

          <div className="space-y-3">
            {spotlightSubmission.shuffledOrder.map((origIdx, displayIdx) => {
              const text = spotlightSubmission.statements[origIdx];
              const isSelected = myVote === displayIdx;
              const disabled = isSpotlightSelf || (!isPassPlay && myVote !== undefined);

              return (
                <button
                  key={displayIdx}
                  type="button"
                  disabled={disabled}
                  onClick={() => handleVoteLie(displayIdx)}
                  className={`w-full min-h-[68px] p-4 sm:p-5 rounded-2xl text-left flex items-center justify-between gap-4 transition-all ${
                    isSelected
                      ? `${theme.accentSoftBg} ${theme.accentBorder} border-2`
                      : disabled
                      ? 'bg-stone-50 dark:bg-slate-900/50 border border-stone-200 dark:border-slate-800 cursor-default'
                      : 'bg-stone-50 dark:bg-slate-900/60 border border-stone-200 dark:border-slate-700 hover:border-stone-400 dark:hover:border-slate-500 active:scale-[0.99] cursor-pointer'
                  }`}
                >
                  <div className="flex items-start gap-3">
                    <span className="font-mono text-xs font-bold text-stone-400 pt-1">
                      0{displayIdx + 1}
                    </span>
                    <span className="text-base font-semibold leading-snug">{text}</span>
                  </div>
                  {isSelected && (
                    <span className={`text-xs font-bold shrink-0 ${theme.accentText}`}>
                      Suspected Lie
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </section>
      </main>
    );
  }

  // ==================== PHASE 3: SPOTLIGHT REVEAL ====================
  if (game.phase === 'reveal' && spotlightPlayer && spotlightSubmission) {
    const actualLieDisplayIdx = spotlightSubmission.shuffledOrder.indexOf(
      spotlightSubmission.lieIndex
    );
    const isLastSpotlight = game.spotlightIndex >= game.spotlightOrder.length - 1;

    return (
      <main className="max-w-3xl mx-auto px-4 sm:px-6 py-6 pb-20 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-xs font-semibold text-stone-500 dark:text-slate-400">
              Truth Revealed · {spotlightPlayer.avatar} {spotlightPlayer.name}
            </p>
            <h1 className="font-display text-2xl sm:text-3xl font-extrabold">
              {(game.roundPoints[spotlightPlayer.id] || 0) > 0
                ? `Master Bluff! ${spotlightPlayer.name} earned +${game.roundPoints[spotlightPlayer.id]} pts`
                : `Caught! Everyone saw through the bluff`}
            </h1>
          </div>

          <button
            type="button"
            onClick={handleNextSpotlight}
            className={`min-h-[46px] px-6 rounded-xl text-sm font-semibold flex items-center gap-2 cursor-pointer ${theme.primaryBtn}`}
          >
            <span>{isLastSpotlight ? 'See Final Scores' : 'Next Player'}</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>

        <section className={`rounded-3xl p-6 sm:p-8 space-y-4 ${theme.surface}`}>
          <div className="space-y-3">
            {spotlightSubmission.shuffledOrder.map((origIdx, displayIdx) => {
              const text = spotlightSubmission.statements[origIdx];
              const isLie = displayIdx === actualLieDisplayIdx;
              const voters = eligibleVoters.filter((v) => game.votes[v.id] === displayIdx);

              return (
                <div
                  key={displayIdx}
                  className={`p-4 sm:p-5 rounded-2xl border space-y-2 ${
                    isLie
                      ? 'bg-rose-50 dark:bg-rose-950/35 border-rose-400 dark:border-rose-700'
                      : 'bg-emerald-50/50 dark:bg-emerald-950/20 border-emerald-200 dark:border-emerald-900/50'
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-start gap-2.5">
                      {isLie ? (
                        <XCircle className="w-5 h-5 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
                      ) : (
                        <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                      )}
                      <span className="text-base font-semibold leading-snug">{text}</span>
                    </div>
                    <span
                      className={`text-xs font-bold shrink-0 ${
                        isLie
                          ? 'text-rose-600 dark:text-rose-400'
                          : 'text-emerald-700 dark:text-emerald-400'
                      }`}
                    >
                      {isLie ? 'THE LIE' : 'Truth'}
                    </span>
                  </div>

                  {voters.length > 0 && (
                    <div className="flex flex-wrap items-center gap-2 pl-7 text-xs text-stone-600 dark:text-slate-300">
                      <span className="text-stone-400">Voted lie:</span>
                      {voters.map((v) => (
                        <span key={v.id} className="inline-flex items-center gap-1 font-medium">
                          <span>{v.avatar}</span>
                          <span>{v.name}</span>
                          {isLie && (
                            <span className="text-emerald-600 dark:text-emerald-400 font-mono font-bold">
                              (+100)
                            </span>
                          )}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      </main>
    );
  }

  // ==================== PHASE 4: SUMMARY ====================
  const standings = [...room.players].sort(
    (a, b) => (game.totalGamePoints[b.id] || 0) - (game.totalGamePoints[a.id] || 0)
  );

  return (
    <main className="max-w-2xl mx-auto px-4 sm:px-6 py-8 pb-20">
      <section className={`rounded-3xl p-7 sm:p-9 text-center space-y-6 ${theme.surface}`}>
        <div className="inline-flex items-center justify-center w-14 h-14 rounded-2xl bg-amber-100 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400 mx-auto">
          <Trophy className="w-7 h-7" />
        </div>
        <div className="space-y-1">
          <p className={`text-xs font-semibold ${theme.accentText}`}>
            Two Truths &amp; a Lie · Complete
          </p>
          <h1 className="font-display text-3xl font-extrabold">
            {standings[0]?.avatar} {standings[0]?.name} takes the crown!
          </h1>
          <p className="text-sm text-stone-600 dark:text-slate-300">
            All points have been added to your persistent room session score.
          </p>
        </div>

        <div className="text-left divide-y divide-stone-100 dark:divide-slate-800 pt-2">
          {standings.map((p, idx) => (
            <div key={p.id} className="py-3 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <span className="font-mono text-xs font-bold text-stone-400 w-5">#{idx + 1}</span>
                <span className="text-xl">{p.avatar}</span>
                <span className="text-sm font-bold">{p.name}</span>
              </div>
              <span className={`font-mono text-base font-bold tabular-nums ${theme.accentText}`}>
                +{game.totalGamePoints[p.id] || 0} pts
              </span>
            </div>
          ))}
        </div>

        <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
          <button
            type="button"
            onClick={handlePlayNewRound}
            className={`min-h-[46px] px-6 rounded-xl text-sm font-semibold flex items-center gap-2 cursor-pointer ${theme.primaryBtn}`}
          >
            <RotateCcw className="w-4 h-4" />
            <span>Play Another Round</span>
          </button>
          <button
            type="button"
            onClick={onExitToHub}
            className={`min-h-[46px] px-5 rounded-xl text-sm font-semibold flex items-center gap-2 cursor-pointer ${theme.secondaryBtn}`}
          >
            <Sparkles className="w-4 h-4" />
            <span>All Games</span>
          </button>
        </div>
      </section>
    </main>
  );
}
