import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Eye,
  Heart,
  Loader2,
  Scale,
  Wand2,
} from 'lucide-react';
import { generateAiWyr } from '../../lib/aiClient';
import { sfx } from '../../lib/sound';
import type { RoomState } from '../../types';
import { getModeTheme } from '../ThemeHelpers';

interface WouldYouRatherGameProps {
  room: RoomState;
  localPlayerId: string;
  onUpdateRoom: (updater: (prev: RoomState) => RoomState) => void;
  onExitToHub: () => void;
}

export function WouldYouRatherGame({
  room,
  localPlayerId,
  onUpdateRoom,
  onExitToHub,
}: WouldYouRatherGameProps) {
  const theme = getModeTheme(room.mode);
  const wyr = room.wyr;
  const isPassPlay = room.connectionMode === 'passplay';

  const [aiVibe, setAiVibe] = useState('');
  const [aiLoading, setAiLoading] = useState(false);
  const [aiNotice, setAiNotice] = useState<string | null>(null);

  const currentPrompt = wyr.deck[wyr.currentIndex % Math.max(1, wyr.deck.length)];
  const activePassPlayer = isPassPlay
    ? room.players[wyr.passPlayTurnIndex] ?? room.players[0]
    : null;
  const actingPlayerId = isPassPlay ? activePassPlayer?.id ?? localPlayerId : localPlayerId;
  const actingPlayer = room.players.find((p) => p.id === actingPlayerId) ?? room.players[0];

  // Auto-reveal in multi-device when everyone has picked secretly
  useEffect(() => {
    if (wyr.revealed || isPassPlay) return;
    const votedCount = room.players.filter((p) => wyr.votes[p.id] !== undefined).length;
    if (room.players.length >= 2 && votedCount >= room.players.length) {
      const t = window.setTimeout(() => revealCurrentRound(), 420);
      return () => window.clearTimeout(t);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wyr.votes, wyr.revealed, room.players.length, isPassPlay]);

  const applyRevealScoring = (prev: RoomState, votes: Record<string, 'A' | 'B'>): RoomState => {
    const votersA = prev.players.filter((p) => votes[p.id] === 'A');
    const votersB = prev.players.filter((p) => votes[p.id] === 'B');
    const totalVoted = votersA.length + votersB.length;

    let isMatch = false;
    let updatedPlayers = prev.players;
    let nextCompat = prev.compatibilityScore;
    let nextSamples = prev.compatibilitySamples;

    if (prev.mode === 'couples') {
      isMatch = totalVoted >= 2 && (votersA.length === totalVoted || votersB.length === totalVoted);
      if (isMatch) {
        sfx.correct();
        updatedPlayers = prev.players.map((p) => ({ ...p, score: p.score + 50 }));
      } else {
        sfx.flip();
      }
      const roundScore = isMatch ? 100 : 40;
      nextCompat =
        prev.compatibilitySamples === 0
          ? isMatch
            ? 92
            : 68
          : Math.round((prev.compatibilityScore * prev.compatibilitySamples + roundScore) / (prev.compatibilitySamples + 1));
      nextSamples = prev.compatibilitySamples + 1;
    } else {
      sfx.flip();
      // Friends Mode: majority wins +50 pts; unanimous wins +75 pts
      if (totalVoted > 0) {
        if (votersA.length === totalVoted || votersB.length === totalVoted) {
          updatedPlayers = prev.players.map((p) =>
            votes[p.id] ? { ...p, score: p.score + 75 } : p
          );
        } else if (votersA.length !== votersB.length) {
          const majoritySide = votersA.length > votersB.length ? 'A' : 'B';
          updatedPlayers = prev.players.map((p) =>
            votes[p.id] === majoritySide ? { ...p, score: p.score + 50 } : p
          );
        }
      }
    }

    return {
      ...prev,
      players: updatedPlayers,
      compatibilityScore: nextCompat,
      compatibilitySamples: nextSamples,
      wyr: {
        ...prev.wyr,
        votes,
        revealed: true,
        matchesCount: prev.wyr.matchesCount + (isMatch ? 1 : 0),
        roundsCompleted: prev.wyr.roundsCompleted + 1,
      },
    };
  };

  const revealCurrentRound = () => {
    onUpdateRoom((prev) => {
      if (prev.wyr.revealed) return prev;
      return applyRevealScoring(prev, prev.wyr.votes);
    });
  };

  const handleVote = (choice: 'A' | 'B') => {
    sfx.click();
    onUpdateRoom((prev) => {
      if (prev.wyr.revealed) return prev;
      const nextVotes = { ...prev.wyr.votes, [actingPlayerId]: choice };

      if (prev.connectionMode === 'passplay') {
        const nextIdx = prev.wyr.passPlayTurnIndex + 1;
        if (nextIdx < prev.players.length) {
          return {
            ...prev,
            wyr: {
              ...prev.wyr,
              votes: nextVotes,
              passPlayTurnIndex: nextIdx,
              passPlayReady: false,
            },
          };
        }
        return applyRevealScoring(prev, nextVotes);
      }

      return {
        ...prev,
        wyr: {
          ...prev.wyr,
          votes: nextVotes,
        },
      };
    });
  };

  const handleNextDilemma = () => {
    sfx.click();
    onUpdateRoom((prev) => ({
      ...prev,
      wyr: {
        ...prev.wyr,
        currentIndex: (prev.wyr.currentIndex + 1) % Math.max(1, prev.wyr.deck.length),
        votes: {},
        revealed: false,
        passPlayTurnIndex: 0,
        passPlayReady: false,
      },
    }));
  };

  const handleGenerateFresh = async () => {
    setAiLoading(true);
    setAiNotice(null);
    sfx.click();
    const res = await generateAiWyr(room.mode, aiVibe, 6);
    setAiLoading(false);
    sfx.correct();

    setAiNotice(
      res.notice || `Added ${res.prompts.length} fresh Gemini prompts to the deck!`
    );

    onUpdateRoom((prev) => {
      const nextDeck = [...prev.wyr.deck, ...res.prompts];
      return {
        ...prev,
        wyr: {
          ...prev.wyr,
          deck: nextDeck,
          currentIndex: prev.wyr.deck.length, // Jump straight to first newly generated card
          votes: {},
          revealed: false,
          passPlayTurnIndex: 0,
          passPlayReady: false,
        },
      };
    });
  };

  if (!currentPrompt) return null;

  const votersA = room.players.filter((p) => wyr.votes[p.id] === 'A');
  const votersB = room.players.filter((p) => wyr.votes[p.id] === 'B');
  const totalVotes = votersA.length + votersB.length;
  const pctA = totalVotes > 0 ? Math.round((votersA.length / totalVotes) * 100) : 0;
  const pctB = totalVotes > 0 ? Math.round((votersB.length / totalVotes) * 100) : 0;
  const myVote = wyr.votes[actingPlayerId];
  const coupleMatched =
    room.mode === 'couples' &&
    wyr.revealed &&
    totalVotes >= 2 &&
    (votersA.length === totalVotes || votersB.length === totalVotes);

  return (
    <main className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-6 pb-20 space-y-6">
      {/* Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-4">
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
            Would You Rather
          </h1>
          <p className="text-sm text-stone-600 dark:text-slate-300 mt-0.5">
            {currentPrompt.category} · Card {(wyr.currentIndex % wyr.deck.length) + 1} of {wyr.deck.length}
            {room.mode === 'couples' && wyr.roundsCompleted > 0 && (
              <> · Match Score: {wyr.matchesCount}/{wyr.roundsCompleted}</>
            )}
          </p>
        </div>

        {/* AI Prompt Refresh Bar */}
        <div className="flex items-center gap-2">
          <input
            type="text"
            maxLength={40}
            value={aiVibe}
            onChange={(e) => setAiVibe(e.target.value)}
            placeholder="Optional vibe..."
            className="w-36 sm:w-44 min-h-[42px] px-3 rounded-xl text-xs bg-white dark:bg-slate-900 border border-stone-200 dark:border-slate-700 focus:outline-none focus:ring-2 focus:ring-indigo-500"
          />
          <button
            type="button"
            onClick={handleGenerateFresh}
            disabled={aiLoading}
            className={`min-h-[42px] px-4 rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap disabled:opacity-60 ${theme.primaryBtn}`}
          >
            {aiLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Wand2 className="w-4 h-4" />}
            <span>Generate Fresh Prompts</span>
          </button>
        </div>
      </div>

      {aiNotice && (
        <p className="text-xs font-medium text-stone-600 dark:text-slate-300">{aiNotice}</p>
      )}

      {/* Pass & Play Secret Curtain */}
      {isPassPlay && !wyr.revealed && !wyr.passPlayReady && activePassPlayer ? (
        <section className={`rounded-3xl p-8 text-center space-y-6 max-w-xl mx-auto ${theme.surface}`}>
          <div className="text-xs font-semibold text-stone-500 dark:text-slate-400">
            Secret Pick · Pass &amp; Play
          </div>
          <div className="text-6xl">{activePassPlayer.avatar}</div>
          <div className="space-y-1">
            <h2 className="font-display text-2xl font-extrabold">
              Hand device to {activePassPlayer.name}
            </h2>
            <p className="text-sm text-stone-600 dark:text-slate-300">
              Lock in your secret choice—answers reveal together after everyone votes.
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              sfx.click();
              onUpdateRoom((prev) => ({
                ...prev,
                wyr: { ...prev.wyr, passPlayReady: true },
              }));
            }}
            className={`w-full min-h-[50px] rounded-xl font-semibold text-sm cursor-pointer ${theme.primaryBtn}`}
          >
            I’m {activePassPlayer.name} — Ready to Pick
          </button>
        </section>
      ) : (
        <section className="space-y-5">
          {/* Active status line */}
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-stone-600 dark:text-slate-300">
            {wyr.revealed ? (
              <div className="flex items-center gap-2 font-semibold text-sm">
                {room.mode === 'couples' ? (
                  <>
                    <Heart
                      className={`w-4 h-4 ${
                        coupleMatched ? 'text-rose-500 fill-rose-500' : 'text-stone-400'
                      }`}
                    />
                    <span>
                      {coupleMatched
                        ? 'Perfect Match! +50 pts each & Compatibility up!'
                        : 'Opposite vibes! Talk it out.'}
                    </span>
                  </>
                ) : (
                  <>
                    <Scale className={`w-4 h-4 ${theme.accentText}`} />
                    <span>
                      {votersA.length === votersB.length
                        ? 'Dead even split!'
                        : votersA.length === totalVotes || votersB.length === totalVotes
                        ? 'Unanimous crowd! +75 pts each!'
                        : `${votersA.length > votersB.length ? 'Option A' : 'Option B'} takes the majority! (+50 pts)`}
                    </span>
                  </>
                )}
              </div>
            ) : (
              <span>
                Picking secretly as {actingPlayer?.avatar}{' '}
                <strong className="text-stone-900 dark:text-white">{actingPlayer?.name}</strong>
                {!isPassPlay && ` · ${totalVotes}/${room.players.length} locked in`}
              </span>
            )}

            {!wyr.revealed && !isPassPlay && totalVotes > 0 && (
              <button
                type="button"
                onClick={revealCurrentRound}
                className={`min-h-[38px] px-3.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer ${theme.secondaryBtn}`}
              >
                <Eye className="w-3.5 h-3.5" />
                <span>Reveal Votes</span>
              </button>
            )}
          </div>

          {/* Two Split Dilemma Cards */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {(
              [
                {
                  key: 'A' as const,
                  label: 'Option A',
                  text: currentPrompt.optionA,
                  voters: votersA,
                  pct: pctA,
                  accentCls:
                    room.mode === 'couples'
                      ? 'from-rose-500 to-orange-400'
                      : 'from-indigo-500 to-blue-500',
                },
                {
                  key: 'B' as const,
                  label: 'Option B',
                  text: currentPrompt.optionB,
                  voters: votersB,
                  pct: pctB,
                  accentCls:
                    room.mode === 'couples'
                      ? 'from-violet-500 to-fuchsia-500'
                      : 'from-teal-500 to-amber-500',
                },
              ]
            ).map((side) => {
              const isSelected = myVote === side.key;
              const isMajority =
                wyr.revealed &&
                totalVotes > 0 &&
                ((side.key === 'A' && votersA.length >= votersB.length) ||
                  (side.key === 'B' && votersB.length >= votersA.length));

              return (
                <button
                  key={side.key}
                  type="button"
                  disabled={wyr.revealed || (!isPassPlay && myVote !== undefined)}
                  onClick={() => handleVote(side.key)}
                  className={`relative rounded-3xl p-6 sm:p-8 text-left transition-all duration-200 flex flex-col justify-between gap-6 min-h-[220px] ${
                    wyr.revealed
                      ? `${theme.surface} ${isMajority ? theme.accentRing : 'opacity-80'}`
                      : isSelected
                      ? `${theme.surface} ${theme.accentRing} cursor-default`
                      : `${theme.surface} hover:-translate-y-0.5 hover:shadow-md active:scale-[0.99] cursor-pointer`
                  }`}
                >
                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="font-mono text-xs font-bold text-stone-500 dark:text-slate-400">
                        {side.label}
                      </span>
                      {isSelected && !wyr.revealed && (
                        <span className={`inline-flex items-center gap-1 text-xs font-bold ${theme.accentText}`}>
                          <Check className="w-4 h-4" />
                          Locked
                        </span>
                      )}
                      {wyr.revealed && (
                        <span className="font-mono text-2xl font-extrabold tabular-nums">
                          {side.pct}%
                        </span>
                      )}
                    </div>

                    <p className="font-display text-xl sm:text-2xl font-bold leading-snug [text-wrap:balance]">
                      {side.text}
                    </p>
                  </div>

                  {wyr.revealed ? (
                    <div className="space-y-3">
                      <div className="h-2.5 rounded-full bg-stone-100 dark:bg-slate-800 overflow-hidden">
                        <div
                          className={`h-full rounded-full bg-gradient-to-r ${side.accentCls} transition-all duration-500`}
                          style={{ width: `${Math.max(4, side.pct)}%` }}
                        />
                      </div>
                      <div className="flex flex-wrap items-center gap-2 text-xs text-stone-600 dark:text-slate-300">
                        {side.voters.length === 0 ? (
                          <span className="text-stone-400">No votes</span>
                        ) : (
                          side.voters.map((v) => (
                            <span key={v.id} className="inline-flex items-center gap-1 font-medium">
                              <span>{v.avatar}</span>
                              <span>{v.name}</span>
                            </span>
                          ))
                        )}
                      </div>
                    </div>
                  ) : (
                    <div className="text-xs font-semibold text-stone-400 dark:text-slate-500">
                      {isSelected ? 'Your secret choice' : 'Tap to pick secretly'}
                    </div>
                  )}
                </button>
              );
            })}
          </div>

          {wyr.revealed && (
            <div className="flex justify-end pt-2">
              <button
                type="button"
                onClick={handleNextDilemma}
                className={`min-h-[48px] px-7 rounded-xl text-sm font-semibold flex items-center gap-2 cursor-pointer ${theme.primaryBtn}`}
              >
                <span>Next Dilemma</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          )}
        </section>
      )}
    </main>
  );
}
