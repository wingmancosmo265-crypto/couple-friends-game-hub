import { useEffect, useState } from 'react';
import { ArrowRight, Check, EyeOff, Send, ShieldAlert, Users, Vote } from 'lucide-react';
import { getModeTheme } from '../../../../components/ThemeHelpers';
import { sfx } from '../../../../lib/sound';
import { IMPOSTOR_DECK, type ImpostorDeckItem } from '../../../data/specialPrompts';
import { applyVerifiedPointDeltas, computeMajorityChoices, rankPlayers } from '../../../engine/scoring';
import type { HubGameComponentProps, HubPlayer } from '../../../types';
import { PassPlayGate, hubCategoryToGroupMode } from '../../PassPlayGate';

interface ImpostorPayload {
  roundIndex: number;
  totalRounds: number;
  deckItem: ImpostorDeckItem;
  impostorId: string;
  phase: 'clues' | 'vote' | 'reveal';
  clues: Record<string, string>;
  votes: Record<string, string>;
  impostorCaught: boolean;
  eliminatedNames: string[];
  highlights: string[];
}

function createRoundPayload(
  players: HubPlayer[],
  roundIndex: number,
  prevHighlights: string[]
): ImpostorPayload {
  const deckItem = IMPOSTOR_DECK[roundIndex % IMPOSTOR_DECK.length];
  const impostor =
    players[Math.floor(Math.random() * Math.max(1, players.length))] ?? players[0];
  return {
    roundIndex,
    totalRounds: 3,
    deckItem,
    impostorId: impostor?.id ?? '',
    phase: 'clues',
    clues: {},
    votes: {},
    impostorCaught: false,
    eliminatedNames: [],
    highlights: prevHighlights,
  };
}

export function TheImpostorGame({
  session,
  localPlayerId,
  isHost,
  onUpdateSession,
  onFinishGame,
}: HubGameComponentProps) {
  const theme = getModeTheme(hubCategoryToGroupMode(session.category));
  const [clueDraft, setClueDraft] = useState('');
  const [gateOpenFor, setGateOpenFor] = useState<string | null>(null);

  const activePlayers = session.players.filter((p) => p.status !== 'disconnected');
  const playersForRound = activePlayers.length >= 3 ? activePlayers : session.players;

  const raw = session.payload as Partial<ImpostorPayload>;
  const initialized = typeof raw.roundIndex === 'number' && typeof raw.impostorId === 'string' && Boolean(raw.deckItem);
  const state: ImpostorPayload | null = initialized ? (raw as ImpostorPayload) : null;

  useEffect(() => {
    if (!initialized && (session.playMode === 'passplay' || isHost) && playersForRound.length > 0) {
      const init = createRoundPayload(playersForRound, 0, []);
      onUpdateSession((prev) => ({
        ...prev,
        round: 1,
        turnPlayerId: prev.players[0]?.id ?? '',
        payload: init as unknown as Record<string, unknown>,
      }));
    }
  }, [initialized, session.playMode, isHost, playersForRound.length, onUpdateSession]);

  if (!state) {
    return (
      <div className="max-w-xl mx-auto text-center py-12 text-sm text-stone-500 dark:text-slate-400">
        Assigning secret roles...
      </div>
    );
  }

  const pendingCluePlayer = playersForRound.find((p) => !state.clues[p.id]);
  const pendingVoter = playersForRound.find((p) => !state.votes[p.id]);

  const handleSubmitClue = (playerId: string) => {
    const cleaned = clueDraft.trim().split(/\s+/).slice(0, 4).join(' ');
    if (!cleaned) return;
    sfx.click();
    setClueDraft('');
    setGateOpenFor(null);

    onUpdateSession((prev) => {
      const curr = prev.payload as unknown as ImpostorPayload;
      const nextClues = { ...curr.clues, [playerId]: cleaned.slice(0, 45) };
      const allSubmitted = playersForRound.every((p) => Boolean(nextClues[p.id]));

      return {
        ...prev,
        payload: {
          ...curr,
          clues: nextClues,
          phase: allSubmitted ? 'vote' : 'clues',
        } as unknown as Record<string, unknown>,
      };
    });
  };

  const handleVote = (voterId: string, suspectId: string) => {
    if (voterId === suspectId) return;
    sfx.click();
    setGateOpenFor(null);

    onUpdateSession((prev) => {
      const curr = prev.payload as unknown as ImpostorPayload;
      const nextVotes = { ...curr.votes, [voterId]: suspectId };
      const allVoted = playersForRound.every((p) => Boolean(nextVotes[p.id]));

      if (!allVoted) {
        return {
          ...prev,
          payload: {
            ...curr,
            votes: nextVotes,
          } as unknown as Record<string, unknown>,
        };
      }

      const { topChoices } = computeMajorityChoices(nextVotes);
      const impostorCaught = topChoices.length === 1 && topChoices[0] === curr.impostorId;

      const deltas: Record<string, number> = {};
      if (impostorCaught) {
        for (const p of playersForRound) {
          if (p.id !== curr.impostorId) {
            deltas[p.id] = 120 + (nextVotes[p.id] === curr.impostorId ? 30 : 0);
          }
        }
      } else {
        deltas[curr.impostorId] = 200;
      }

      const updatedPlayers = applyVerifiedPointDeltas(prev.players, deltas);
      const impostorPlayer = prev.players.find((p) => p.id === curr.impostorId);
      const eliminatedNames = topChoices.map(
        (id) => prev.players.find((p) => p.id === id)?.name ?? 'Unknown'
      );
      const highlight = impostorCaught
        ? `Round ${curr.roundIndex + 1} (${curr.deckItem.secretWord}): Crew caught Impostor ${impostorPlayer?.avatar ?? ''} ${impostorPlayer?.name ?? ''}!`
        : `Round ${curr.roundIndex + 1} (${curr.deckItem.secretWord}): Impostor ${impostorPlayer?.avatar ?? ''} ${impostorPlayer?.name ?? ''} escaped undetected (+200 pts)!`;

      return {
        ...prev,
        players: updatedPlayers,
        payload: {
          ...curr,
          votes: nextVotes,
          phase: 'reveal',
          impostorCaught,
          eliminatedNames,
          highlights: [...curr.highlights.slice(-5), highlight],
        } as unknown as Record<string, unknown>,
      };
    });
  };

  const handleNextRound = () => {
    if (session.playMode === 'online' && !isHost) return;
    sfx.click();
    setGateOpenFor(null);
    const nextIdx = state.roundIndex + 1;
    if (nextIdx >= state.totalRounds) {
      const ranked = rankPlayers(session.players);
      const winner = ranked[0];
      onFinishGame(
        {
          headline: `${winner?.avatar ?? '🕵️'} ${winner?.name ?? 'Champion'} Ruled The Impostor!`,
          subheadline: `Completed ${state.totalRounds} rounds of covert clues and high-stakes votes.`,
          highlights: state.highlights,
        },
        session.players
      );
      return;
    }

    const nextPayload = createRoundPayload(playersForRound, nextIdx, state.highlights);
    onUpdateSession((prev) => ({
      ...prev,
      round: nextIdx + 1,
      payload: nextPayload as unknown as Record<string, unknown>,
    }));
  };

  // ==================== CLUE PHASE ====================
  if (state.phase === 'clues') {
    const renderRoleClueCard = (player: HubPlayer) => {
      const isImpostor = player.id === state.impostorId;
      return (
        <div className="max-w-2xl mx-auto">
          <div className={`rounded-3xl p-6 sm:p-8 space-y-5 ${theme.surface}`}>
            <div className="flex items-center justify-between text-xs font-semibold">
              <span className={`uppercase tracking-wider ${theme.accentText}`}>
                Round {state.roundIndex + 1}/{state.totalRounds} · Secret Role
              </span>
              <span className="text-stone-500 dark:text-slate-400">
                {player.avatar} {player.name}
              </span>
            </div>

            <div
              className={`rounded-2xl p-5 space-y-2 border-2 ${
                isImpostor
                  ? 'border-rose-300 bg-rose-50/70 dark:border-rose-700 dark:bg-rose-950/40'
                  : 'border-emerald-300 bg-emerald-50/70 dark:border-emerald-700 dark:bg-emerald-950/40'
              }`}
            >
              <div className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider">
                {isImpostor ? (
                  <>
                    <EyeOff className="w-4 h-4 text-rose-600 dark:text-rose-400" />
                    <span className="text-rose-700 dark:text-rose-300">You are THE IMPOSTOR</span>
                  </>
                ) : (
                  <>
                    <Users className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                    <span className="text-emerald-700 dark:text-emerald-300">You are CREW</span>
                  </>
                )}
              </div>

              <div className="text-xs font-semibold text-stone-600 dark:text-slate-300">
                Category: <span className="font-bold text-stone-900 dark:text-white">{state.deckItem.category}</span>
              </div>

              {isImpostor ? (
                <p className="text-sm text-rose-800 dark:text-rose-200">
                  You don’t know the secret word! Give a believable 1–3 word clue that fits <strong>{state.deckItem.category}</strong> so you blend in.
                </p>
              ) : (
                <div className="pt-1">
                  <div className="text-[11px] uppercase tracking-wider text-emerald-700 dark:text-emerald-300 font-semibold">
                    Secret Word
                  </div>
                  <div className="font-display text-2xl sm:text-3xl font-extrabold text-stone-900 dark:text-white">
                    {state.deckItem.secretWord}
                  </div>
                  <p className="text-xs text-stone-600 dark:text-slate-300 mt-1">
                    Submit a clever 1–3 word clue — clear enough for Crew, subtle enough to fool the Impostor!
                  </p>
                </div>
              )}
            </div>

            <div className="space-y-2.5">
              <input
                type="text"
                maxLength={45}
                value={clueDraft}
                onChange={(e) => setClueDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && clueDraft.trim()) {
                    e.preventDefault();
                    handleSubmitClue(player.id);
                  }
                }}
                placeholder="Type your 1–3 word clue..."
                className="w-full min-h-[48px] px-4 rounded-xl text-sm font-medium bg-stone-50 dark:bg-slate-950/60 border border-stone-200 dark:border-slate-700 focus:outline-none focus:ring-2 focus:ring-indigo-500 dark:text-white"
              />
              <button
                type="button"
                disabled={!clueDraft.trim()}
                onClick={() => handleSubmitClue(player.id)}
                className={`w-full min-h-[48px] px-6 rounded-xl font-semibold text-sm flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 ${theme.primaryBtn}`}
              >
                <Send className="w-4 h-4" />
                <span>Lock In Clue</span>
              </button>
            </div>
          </div>
        </div>
      );
    };

    if (session.playMode === 'passplay') {
      if (!pendingCluePlayer) return null;
      if (gateOpenFor !== `clue-${state.roundIndex}-${pendingCluePlayer.id}`) {
        return (
          <PassPlayGate
            player={pendingCluePlayer}
            category={session.category}
            subtitle="Privately check if you are Crew or the Impostor, then enter your clue."
            onReady={() => setGateOpenFor(`clue-${state.roundIndex}-${pendingCluePlayer.id}`)}
          />
        );
      }
      return renderRoleClueCard(pendingCluePlayer);
    }

    // Online simultaneous clues
    const localPlayer =
      session.players.find((p) => p.id === localPlayerId) ?? session.players[0];
    const submitted = Boolean(state.clues[localPlayerId]);
    const submittedCount = playersForRound.filter((p) => Boolean(state.clues[p.id])).length;

    if (submitted) {
      return (
        <div className="max-w-2xl mx-auto">
          <div className={`rounded-3xl p-6 sm:p-8 text-center space-y-3 ${theme.surface}`}>
            <Check className="w-8 h-8 mx-auto text-emerald-500" />
            <h3 className="font-display text-xl font-bold text-stone-900 dark:text-white">
              Clue Locked ({submittedCount}/{playersForRound.length})
            </h3>
            <p className="text-xs text-stone-500 dark:text-slate-400">
              All clues will reveal simultaneously once everyone locks in.
            </p>
          </div>
        </div>
      );
    }

    return renderRoleClueCard(localPlayer);
  }

  // ==================== VOTE PHASE ====================
  if (state.phase === 'vote') {
    const renderCluesBoard = () => (
      <div className={`rounded-2xl p-4 space-y-2.5 ${theme.surfaceSubtle}`}>
        <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wider text-stone-600 dark:text-slate-300">
          <span>Category: {state.deckItem.category}</span>
          <span>Submitted Clues</span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          {playersForRound.map((p) => (
            <div
              key={p.id}
              className="rounded-xl px-3.5 py-2.5 bg-white dark:bg-slate-900 border border-stone-200/70 dark:border-slate-700/70 flex items-center justify-between gap-2"
            >
              <span className="text-xs font-bold text-stone-700 dark:text-slate-200 truncate">
                {p.avatar} {p.name}
              </span>
              <span className="font-mono text-xs font-bold text-indigo-600 dark:text-indigo-400 shrink-0">
                “{state.clues[p.id] || '—'}”
              </span>
            </div>
          ))}
        </div>
      </div>
    );

    if (session.playMode === 'passplay') {
      if (!pendingVoter) return null;
      if (gateOpenFor !== `impvote-${state.roundIndex}-${pendingVoter.id}`) {
        return (
          <PassPlayGate
            player={pendingVoter}
            category={session.category}
            subtitle="Inspect all clues and secretly vote out who you think is the Impostor."
            onReady={() => setGateOpenFor(`impvote-${state.roundIndex}-${pendingVoter.id}`)}
          />
        );
      }

      return (
        <div className="max-w-2xl mx-auto">
          <div className={`rounded-3xl p-6 sm:p-8 space-y-5 ${theme.surface}`}>
            <div className="flex items-center justify-between text-xs font-semibold">
              <span className={`uppercase tracking-wider ${theme.accentText}`}>
                Vote Out The Impostor
              </span>
              <span className="text-stone-500 dark:text-slate-400">
                Voter: {pendingVoter.avatar} {pendingVoter.name}
              </span>
            </div>

            {renderCluesBoard()}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {playersForRound
                .filter((p) => p.id !== pendingVoter.id)
                .map((suspect) => (
                  <button
                    key={suspect.id}
                    type="button"
                    onClick={() => handleVote(pendingVoter.id, suspect.id)}
                    className={`min-h-[48px] px-4 rounded-xl text-sm font-semibold flex items-center gap-2.5 cursor-pointer ${theme.secondaryBtn}`}
                  >
                    <span className="text-lg">{suspect.avatar}</span>
                    <span className="truncate">Accuse {suspect.name}</span>
                  </button>
                ))}
            </div>
          </div>
        </div>
      );
    }

    // Online simultaneous voting
    const myVote = state.votes[localPlayerId];
    const votedCount = playersForRound.filter((p) => Boolean(state.votes[p.id])).length;

    return (
      <div className="max-w-2xl mx-auto">
        <div className={`rounded-3xl p-6 sm:p-8 space-y-5 ${theme.surface}`}>
          <div className="flex items-center justify-between text-xs font-semibold">
            <span className={`uppercase tracking-wider flex items-center gap-1.5 ${theme.accentText}`}>
              <Vote className="w-4 h-4" />
              Who Is The Impostor?
            </span>
            <span className="text-stone-500 dark:text-slate-400">
              {votedCount}/{playersForRound.length} voted
            </span>
          </div>

          {renderCluesBoard()}

          {myVote ? (
            <div className={`rounded-2xl p-5 text-center space-y-1.5 ${theme.surfaceSubtle}`}>
              <Check className="w-6 h-6 mx-auto text-emerald-500" />
              <p className="text-sm font-semibold text-stone-900 dark:text-white">
                Accusation locked! Waiting for remaining votes...
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {playersForRound
                .filter((p) => p.id !== localPlayerId)
                .map((suspect) => (
                  <button
                    key={suspect.id}
                    type="button"
                    onClick={() => handleVote(localPlayerId, suspect.id)}
                    className={`min-h-[48px] px-4 rounded-xl text-sm font-semibold flex items-center gap-2.5 cursor-pointer ${theme.secondaryBtn}`}
                  >
                    <span className="text-lg">{suspect.avatar}</span>
                    <span className="truncate">Accuse {suspect.name}</span>
                  </button>
                ))}
            </div>
          )}
        </div>
      </div>
    );
  }

  // ==================== REVEAL PHASE ====================
  const impostorPlayer = session.players.find((p) => p.id === state.impostorId);
  const { counts } = computeMajorityChoices(state.votes);
  const isFinalRound = state.roundIndex + 1 >= state.totalRounds;

  return (
    <div className="max-w-2xl mx-auto">
      <div className={`rounded-3xl p-6 sm:p-8 space-y-5 ${theme.surface}`}>
        <div className="text-center space-y-2">
          <div
            className={`w-14 h-14 rounded-2xl mx-auto flex items-center justify-center ${
              state.impostorCaught
                ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                : 'bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300'
            }`}
          >
            <ShieldAlert className="w-7 h-7" />
          </div>
          <h3 className="font-display text-2xl font-extrabold text-stone-900 dark:text-white">
            {state.impostorCaught ? 'Impostor Caught! Crew Wins!' : 'Impostor Escaped Undetected!'}
          </h3>
          <p className="text-sm text-stone-600 dark:text-slate-300">
            The Impostor was <strong>{impostorPlayer?.avatar} {impostorPlayer?.name}</strong> · Secret Word:{' '}
            <strong className={theme.accentText}>{state.deckItem.secretWord}</strong>
          </p>
        </div>

        <div className={`rounded-2xl p-4 space-y-2 ${theme.surfaceSubtle}`}>
          <div className="text-xs font-bold uppercase tracking-wider text-stone-500 dark:text-slate-400">
            Vote Tally &amp; Clues
          </div>
          <div className="space-y-2">
            {playersForRound.map((p) => {
              const voteCount = counts[p.id] || 0;
              const isImp = p.id === state.impostorId;
              return (
                <div
                  key={p.id}
                  className="flex items-center justify-between gap-2 text-xs sm:text-sm py-1.5 border-b last:border-b-0 border-stone-200/60 dark:border-slate-700/60"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span>{p.avatar}</span>
                    <span className="font-bold text-stone-900 dark:text-white truncate">
                      {p.name}
                    </span>
                    {isImp && (
                      <span className="text-[10px] font-extrabold uppercase px-2 py-0.5 rounded bg-rose-100 text-rose-700 dark:bg-rose-950/70 dark:text-rose-300">
                        Impostor
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    <span className="text-stone-500 dark:text-slate-400 italic">
                      “{state.clues[p.id]}”
                    </span>
                    <span className="font-mono font-bold text-stone-900 dark:text-white">
                      {voteCount} {voteCount === 1 ? 'vote' : 'votes'}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <p className="text-xs text-center font-semibold text-emerald-600 dark:text-emerald-400">
          {state.impostorCaught
            ? 'Crew members earned +120 pts (+30 accuracy bonus for voting the Impostor)!'
            : `${impostorPlayer?.name ?? 'The Impostor'} survived the vote and banked +200 pts!`}
        </p>

        {session.playMode === 'passplay' || isHost ? (
          <button
            type="button"
            onClick={handleNextRound}
            className={`w-full min-h-[48px] px-6 rounded-xl font-semibold text-sm flex items-center justify-center gap-2 cursor-pointer ${theme.primaryBtn}`}
          >
            <span>{isFinalRound ? 'See Final Standings' : `Next Round (${state.roundIndex + 2}/${state.totalRounds})`}</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        ) : (
          <p className="text-center text-xs text-stone-500 dark:text-slate-400">
            Waiting for the host to start the next round...
          </p>
        )}
      </div>
    </div>
  );
}
