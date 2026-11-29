import { useEffect, useState } from 'react';
import { ArrowRight, Check, MessageSquareQuote, Send, Vote } from 'lucide-react';
import { getModeTheme } from '../../../../components/ThemeHelpers';
import { sfx } from '../../../../lib/sound';
import { WHO_SAID_THAT_PROMPTS } from '../../../data/specialPrompts';
import { applyVerifiedPointDeltas, rankPlayers } from '../../../engine/scoring';
import type { HubGameComponentProps } from '../../../types';
import { PassPlayGate, hubCategoryToGroupMode } from '../../PassPlayGate';

interface QuoteEntry {
  id: string;
  authorId: string;
  text: string;
}

interface WhoSaidThatPayload {
  roundIndex: number;
  totalRounds: number;
  prompt: string;
  phase: 'submit' | 'vote' | 'reveal';
  submissions: Record<string, string>;
  shuffledQuotes: QuoteEntry[];
  quoteIndex: number;
  votes: Record<string, string>; // voterId -> guessedAuthorId
  lastScoreLines: string[];
  highlights: string[];
}

function getInitialPayload(): WhoSaidThatPayload {
  return {
    roundIndex: 0,
    totalRounds: 3,
    prompt: WHO_SAID_THAT_PROMPTS[0],
    phase: 'submit',
    submissions: {},
    shuffledQuotes: [],
    quoteIndex: 0,
    votes: {},
    lastScoreLines: [],
    highlights: [],
  };
}

function shuffleQuotes(entries: QuoteEntry[]): QuoteEntry[] {
  const arr = [...entries];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export function WhoSaidThatGame({
  session,
  localPlayerId,
  isHost,
  onUpdateSession,
  onFinishGame,
}: HubGameComponentProps) {
  const theme = getModeTheme(hubCategoryToGroupMode(session.category));
  const [draft, setDraft] = useState('');
  const [gateOpenFor, setGateOpenFor] = useState<string | null>(null);

  const raw = session.payload as Partial<WhoSaidThatPayload>;
  const initialized = typeof raw.roundIndex === 'number' && typeof raw.phase === 'string';
  const state: WhoSaidThatPayload = initialized
    ? { ...getInitialPayload(), ...(raw as WhoSaidThatPayload) }
    : getInitialPayload();

  useEffect(() => {
    if (!initialized && (session.playMode === 'passplay' || isHost)) {
      onUpdateSession((prev) => ({
        ...prev,
        round: 1,
        turnPlayerId: prev.players[0]?.id ?? '',
        payload: getInitialPayload() as unknown as Record<string, unknown>,
      }));
    }
  }, [initialized, session.playMode, isHost, onUpdateSession]);

  const activePlayers = session.players.filter((p) => p.status !== 'disconnected');
  const playersForRound = activePlayers.length >= 2 ? activePlayers : session.players;

  const currentQuote = state.shuffledQuotes[state.quoteIndex] ?? null;
  const eligibleVoters = currentQuote
    ? playersForRound.filter((p) => p.id !== currentQuote.authorId)
    : [];

  // Pass & Play next pending actor
  const pendingSubmitter = playersForRound.find((p) => !state.submissions[p.id]);
  const pendingVoter = eligibleVoters.find((p) => !state.votes[p.id]);

  const handleSubmitQuote = (playerId: string) => {
    const cleaned = draft.trim();
    if (!cleaned) return;
    sfx.click();
    setDraft('');
    setGateOpenFor(null);

    onUpdateSession((prev) => {
      const curr = prev.payload as unknown as WhoSaidThatPayload;
      const nextSubs = { ...curr.submissions, [playerId]: cleaned.slice(0, 180) };
      const allSubmitted = playersForRound.every((p) => Boolean(nextSubs[p.id]));

      if (allSubmitted) {
        const entries: QuoteEntry[] = playersForRound.map((p, idx) => ({
          id: `q-${curr.roundIndex}-${idx}-${p.id.slice(-4)}`,
          authorId: p.id,
          text: nextSubs[p.id],
        }));
        return {
          ...prev,
          payload: {
            ...curr,
            submissions: nextSubs,
            shuffledQuotes: shuffleQuotes(entries),
            quoteIndex: 0,
            votes: {},
            phase: 'vote',
          } as unknown as Record<string, unknown>,
        };
      }

      return {
        ...prev,
        payload: {
          ...curr,
          submissions: nextSubs,
        } as unknown as Record<string, unknown>,
      };
    });
  };

  const handleCastVote = (voterId: string, guessedAuthorId: string) => {
    if (!currentQuote || voterId === currentQuote.authorId) return;
    sfx.click();
    setGateOpenFor(null);

    onUpdateSession((prev) => {
      const curr = prev.payload as unknown as WhoSaidThatPayload;
      const quote = curr.shuffledQuotes[curr.quoteIndex];
      if (!quote) return prev;
      const nextVotes = { ...curr.votes, [voterId]: guessedAuthorId };
      const voters = playersForRound.filter((p) => p.id !== quote.authorId);
      const allVoted = voters.every((v) => Boolean(nextVotes[v.id]));

      if (!allVoted) {
        return {
          ...prev,
          payload: {
            ...curr,
            votes: nextVotes,
          } as unknown as Record<string, unknown>,
        };
      }

      // Compute deterministic scoring
      const deltas: Record<string, number> = {};
      let correctCount = 0;
      const lines: string[] = [];
      const author = prev.players.find((p) => p.id === quote.authorId);

      for (const v of voters) {
        if (nextVotes[v.id] === quote.authorId) {
          correctCount += 1;
          deltas[v.id] = (deltas[v.id] || 0) + 100;
          lines.push(`${v.avatar} ${v.name} spotted ${author?.name ?? 'the author'} (+100 pts)`);
        }
      }

      if (correctCount === 0 && author) {
        deltas[author.id] = (deltas[author.id] || 0) + 60;
        lines.push(`${author.avatar} ${author.name} stayed totally anonymous (+60 pts)!`);
      }

      const updatedPlayers = applyVerifiedPointDeltas(prev.players, deltas);
      const highlight = `"${quote.text.slice(0, 64)}${quote.text.length > 64 ? '…' : ''}" — ${author?.avatar ?? ''} ${author?.name ?? 'Unknown'}`;

      return {
        ...prev,
        players: updatedPlayers,
        payload: {
          ...curr,
          votes: nextVotes,
          phase: 'reveal',
          lastScoreLines: lines,
          highlights: [...curr.highlights.slice(-5), highlight],
        } as unknown as Record<string, unknown>,
      };
    });
  };

  const handleAdvanceAfterReveal = () => {
    if (session.playMode === 'online' && !isHost) return;
    sfx.click();
    setGateOpenFor(null);

    const nextQuoteIdx = state.quoteIndex + 1;
    if (nextQuoteIdx < state.shuffledQuotes.length) {
      onUpdateSession((prev) => ({
        ...prev,
        payload: {
          ...(prev.payload as unknown as WhoSaidThatPayload),
          quoteIndex: nextQuoteIdx,
          votes: {},
          lastScoreLines: [],
          phase: 'vote',
        } as unknown as Record<string, unknown>,
      }));
      return;
    }

    const nextRound = state.roundIndex + 1;
    if (nextRound >= state.totalRounds) {
      const ranked = rankPlayers(session.players);
      const winner = ranked[0];
      onFinishGame(
        {
          headline: `${winner?.avatar ?? '🕵️'} ${winner?.name ?? 'Champion'} Knows Everyone’s Voice!`,
          subheadline: `Unmasked anonymous quotes across ${state.totalRounds} rounds of Who Said That?.`,
          highlights: state.highlights,
        },
        session.players
      );
      return;
    }

    const nextPrompt = WHO_SAID_THAT_PROMPTS[nextRound % WHO_SAID_THAT_PROMPTS.length];
    onUpdateSession((prev) => ({
      ...prev,
      round: nextRound + 1,
      payload: {
        ...(prev.payload as unknown as WhoSaidThatPayload),
        roundIndex: nextRound,
        prompt: nextPrompt,
        phase: 'submit',
        submissions: {},
        shuffledQuotes: [],
        quoteIndex: 0,
        votes: {},
        lastScoreLines: [],
      } as unknown as Record<string, unknown>,
    }));
  };

  // ==================== SUBMIT PHASE ====================
  if (state.phase === 'submit') {
    if (session.playMode === 'passplay') {
      if (!pendingSubmitter) return null;
      if (gateOpenFor !== `sub-${state.roundIndex}-${pendingSubmitter.id}`) {
        return (
          <PassPlayGate
            player={pendingSubmitter}
            category={session.category}
            subtitle="Type an anonymous response — nobody else should peek!"
            onReady={() => setGateOpenFor(`sub-${state.roundIndex}-${pendingSubmitter.id}`)}
          />
        );
      }
      return (
        <div className="max-w-2xl mx-auto">
          <div className={`rounded-3xl p-6 sm:p-8 space-y-5 ${theme.surface}`}>
            <div className="flex items-center justify-between text-xs font-semibold">
              <span className={`uppercase tracking-wider ${theme.accentText}`}>
                Round {state.roundIndex + 1}/{state.totalRounds} · Anonymous Quote
              </span>
              <span className="text-stone-500 dark:text-slate-400">
                {pendingSubmitter.avatar} {pendingSubmitter.name}
              </span>
            </div>
            <h3 className="font-display text-xl sm:text-2xl font-extrabold text-stone-900 dark:text-white">
              {state.prompt}
            </h3>
            <textarea
              rows={3}
              maxLength={180}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder="Write your candid or funny answer..."
              className="w-full p-3.5 rounded-xl text-sm bg-stone-50 dark:bg-slate-950/60 border border-stone-200 dark:border-slate-700 focus:outline-none focus:ring-2 focus:ring-indigo-500 dark:text-white"
            />
            <button
              type="button"
              disabled={!draft.trim()}
              onClick={() => handleSubmitQuote(pendingSubmitter.id)}
              className={`w-full min-h-[48px] px-6 rounded-xl font-semibold text-sm flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 ${theme.primaryBtn}`}
            >
              <Send className="w-4 h-4" />
              <span>Seal Anonymous Quote</span>
            </button>
          </div>
        </div>
      );
    }

    // Online simultaneous submit
    const alreadySubmitted = Boolean(state.submissions[localPlayerId]);
    const submittedCount = playersForRound.filter((p) => Boolean(state.submissions[p.id])).length;

    return (
      <div className="max-w-2xl mx-auto">
        <div className={`rounded-3xl p-6 sm:p-8 space-y-5 ${theme.surface}`}>
          <div className="flex items-center justify-between text-xs font-semibold">
            <span className={`uppercase tracking-wider ${theme.accentText}`}>
              Round {state.roundIndex + 1}/{state.totalRounds} · Who Said That?
            </span>
            <span className="text-stone-500 dark:text-slate-400">
              {submittedCount}/{playersForRound.length} sealed
            </span>
          </div>
          <h3 className="font-display text-xl sm:text-2xl font-extrabold text-stone-900 dark:text-white">
            {state.prompt}
          </h3>
          {alreadySubmitted ? (
            <div className={`rounded-2xl p-5 text-center space-y-2 ${theme.surfaceSubtle}`}>
              <Check className="w-6 h-6 mx-auto text-emerald-500" />
              <p className="text-sm font-semibold text-stone-900 dark:text-white">
                Your quote is sealed anonymously!
              </p>
              <p className="text-xs text-stone-500 dark:text-slate-400">
                Waiting for remaining players to submit...
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              <textarea
                rows={3}
                maxLength={180}
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                placeholder="Write something authentic or sneaky..."
                className="w-full p-3.5 rounded-xl text-sm bg-stone-50 dark:bg-slate-950/60 border border-stone-200 dark:border-slate-700 focus:outline-none focus:ring-2 focus:ring-indigo-500 dark:text-white"
              />
              <button
                type="button"
                disabled={!draft.trim()}
                onClick={() => handleSubmitQuote(localPlayerId)}
                className={`w-full min-h-[48px] px-6 rounded-xl font-semibold text-sm flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 ${theme.primaryBtn}`}
              >
                <Send className="w-4 h-4" />
                <span>Seal Anonymous Quote</span>
              </button>
            </div>
          )}
        </div>
      </div>
    );
  }

  // ==================== VOTE PHASE ====================
  if (state.phase === 'vote' && currentQuote) {
    if (session.playMode === 'passplay') {
      if (!pendingVoter) return null;
      if (gateOpenFor !== `vote-${state.roundIndex}-${state.quoteIndex}-${pendingVoter.id}`) {
        return (
          <PassPlayGate
            player={pendingVoter}
            category={session.category}
            subtitle="Read the anonymous quote and vote secretly on who wrote it."
            onReady={() =>
              setGateOpenFor(`vote-${state.roundIndex}-${state.quoteIndex}-${pendingVoter.id}`)
            }
          />
        );
      }

      return (
        <div className="max-w-2xl mx-auto">
          <div className={`rounded-3xl p-6 sm:p-8 space-y-5 ${theme.surface}`}>
            <div className="flex items-center justify-between text-xs font-semibold">
              <span className={`uppercase tracking-wider ${theme.accentText}`}>
                Quote {state.quoteIndex + 1}/{state.shuffledQuotes.length} · Vote
              </span>
              <span className="text-stone-500 dark:text-slate-400">
                Voter: {pendingVoter.avatar} {pendingVoter.name}
              </span>
            </div>

            <div className={`rounded-2xl p-5 space-y-2 border ${theme.surfaceSubtle}`}>
              <div className="text-xs text-stone-500 dark:text-slate-400">{state.prompt}</div>
              <p className="font-display text-xl font-extrabold text-stone-900 dark:text-white leading-snug">
                “{currentQuote.text}”
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {playersForRound
                .filter((p) => p.id !== pendingVoter.id)
                .map((candidate) => (
                  <button
                    key={candidate.id}
                    type="button"
                    onClick={() => handleCastVote(pendingVoter.id, candidate.id)}
                    className={`min-h-[48px] px-4 rounded-xl text-sm font-semibold flex items-center gap-2.5 cursor-pointer ${theme.secondaryBtn}`}
                  >
                    <span className="text-lg">{candidate.avatar}</span>
                    <span className="truncate">{candidate.name}</span>
                  </button>
                ))}
            </div>
          </div>
        </div>
      );
    }

    // Online voting
    const isAuthor = currentQuote.authorId === localPlayerId;
    const myVote = state.votes[localPlayerId];
    const votedCount = eligibleVoters.filter((v) => Boolean(state.votes[v.id])).length;

    return (
      <div className="max-w-2xl mx-auto">
        <div className={`rounded-3xl p-6 sm:p-8 space-y-5 ${theme.surface}`}>
          <div className="flex items-center justify-between text-xs font-semibold">
            <span className={`uppercase tracking-wider ${theme.accentText}`}>
              Quote {state.quoteIndex + 1}/{state.shuffledQuotes.length} · Who Said That?
            </span>
            <span className="text-stone-500 dark:text-slate-400 flex items-center gap-1">
              <Vote className="w-3.5 h-3.5" />
              {votedCount}/{eligibleVoters.length} voted
            </span>
          </div>

          <div className={`rounded-2xl p-5 space-y-2 border ${theme.surfaceSubtle}`}>
            <div className="text-xs text-stone-500 dark:text-slate-400">{state.prompt}</div>
            <p className="font-display text-xl font-extrabold text-stone-900 dark:text-white leading-snug">
              “{currentQuote.text}”
            </p>
          </div>

          {isAuthor ? (
            <div className={`rounded-2xl p-5 text-center space-y-1.5 ${theme.surfaceSubtle}`}>
              <p className="text-sm font-bold text-stone-900 dark:text-white">
                Shhh — that’s your quote!
              </p>
              <p className="text-xs text-stone-500 dark:text-slate-400">
                Keep a poker face while everyone tries to guess who wrote it.
              </p>
            </div>
          ) : myVote ? (
            <div className={`rounded-2xl p-5 text-center space-y-1.5 ${theme.surfaceSubtle}`}>
              <Check className="w-6 h-6 mx-auto text-emerald-500" />
              <p className="text-sm font-semibold text-stone-900 dark:text-white">
                Vote locked! Waiting for everyone else...
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {playersForRound
                .filter((p) => p.id !== localPlayerId)
                .map((candidate) => (
                  <button
                    key={candidate.id}
                    type="button"
                    onClick={() => handleCastVote(localPlayerId, candidate.id)}
                    className={`min-h-[48px] px-4 rounded-xl text-sm font-semibold flex items-center gap-2.5 cursor-pointer ${theme.secondaryBtn}`}
                  >
                    <span className="text-lg">{candidate.avatar}</span>
                    <span className="truncate">{candidate.name}</span>
                  </button>
                ))}
            </div>
          )}
        </div>
      </div>
    );
  }

  // ==================== REVEAL PHASE ====================
  const author = currentQuote
    ? session.players.find((p) => p.id === currentQuote.authorId)
    : null;
  const isLastQuoteOfRound = state.quoteIndex + 1 >= state.shuffledQuotes.length;
  const isLastRound = state.roundIndex + 1 >= state.totalRounds;

  return (
    <div className="max-w-2xl mx-auto">
      <div className={`rounded-3xl p-6 sm:p-8 space-y-5 ${theme.surface}`}>
        <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-stone-500 dark:text-slate-400">
          <MessageSquareQuote className={`w-4 h-4 ${theme.accentText}`} />
          <span>Author Unmasked</span>
        </div>

        {currentQuote && (
          <div className={`rounded-2xl p-5 space-y-3 border ${theme.surfaceSubtle}`}>
            <p className="font-display text-lg sm:text-xl font-bold text-stone-900 dark:text-white">
              “{currentQuote.text}”
            </p>
            <div className="flex items-center gap-2 pt-2 border-t border-stone-200/70 dark:border-slate-700/70">
              <span className="text-xl">{author?.avatar ?? '🎭'}</span>
              <span className="text-sm font-extrabold text-stone-900 dark:text-white">
                Written by {author?.name ?? 'Unknown'}
              </span>
            </div>
          </div>
        )}

        <div className="space-y-1.5">
          {state.lastScoreLines.length > 0 ? (
            state.lastScoreLines.map((line, idx) => (
              <div
                key={idx}
                className="text-xs sm:text-sm font-medium text-emerald-700 dark:text-emerald-300 bg-emerald-50/70 dark:bg-emerald-950/40 rounded-xl px-3.5 py-2"
              >
                {line}
              </div>
            ))
          ) : (
            <div className="text-xs text-stone-500 dark:text-slate-400">
              No points awarded on this quote.
            </div>
          )}
        </div>

        {session.playMode === 'passplay' || isHost ? (
          <button
            type="button"
            onClick={handleAdvanceAfterReveal}
            className={`w-full min-h-[48px] px-6 rounded-xl font-semibold text-sm flex items-center justify-center gap-2 cursor-pointer ${theme.primaryBtn}`}
          >
            <span>
              {!isLastQuoteOfRound
                ? 'Next Anonymous Quote'
                : isLastRound
                ? 'See Final Standings'
                : `Start Round ${state.roundIndex + 2}`}
            </span>
            <ArrowRight className="w-4 h-4" />
          </button>
        ) : (
          <p className="text-center text-xs text-stone-500 dark:text-slate-400">
            Waiting for the host to continue...
          </p>
        )}
      </div>
    </div>
  );
}
