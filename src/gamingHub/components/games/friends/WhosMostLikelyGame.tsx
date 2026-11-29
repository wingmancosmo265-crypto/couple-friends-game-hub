import { CheckCircle2, Trophy, Vote } from 'lucide-react';
import { getModeTheme } from '../../../../components/ThemeHelpers';
import { sfx } from '../../../../lib/sound';
import { WHOS_MOST_LIKELY_PROMPTS } from '../../../data/friendsPrompts';
import { applyVerifiedPointDeltas, computeMajorityChoices } from '../../../engine/scoring';
import type { HubGameComponentProps } from '../../../types';
import { PassPlayGate } from '../../PassPlayGate';

interface MostLikelyPayload {
  roundIndex: number;
  votes: Record<string, string>; // voterId -> targetPlayerId
  revealed: boolean;
  passIndex: number;
  passReady: boolean;
  highlights: string[];
}

const TOTAL_ROUNDS = 6;

function readPayload(raw: Record<string, unknown>): MostLikelyPayload {
  return {
    roundIndex: Number(raw.roundIndex) || 0,
    votes: (raw.votes as Record<string, string>) || {},
    revealed: Boolean(raw.revealed),
    passIndex: Number(raw.passIndex) || 0,
    passReady: Boolean(raw.passReady),
    highlights: Array.isArray(raw.highlights) ? (raw.highlights as string[]) : [],
  };
}

export function WhosMostLikelyGame({
  session,
  localPlayerId,
  onUpdateSession,
  onFinishGame,
}: HubGameComponentProps) {
  const theme = getModeTheme('friends');
  const state = readPayload(session.payload);
  const prompt = WHOS_MOST_LIKELY_PROMPTS[state.roundIndex % WHOS_MOST_LIKELY_PROMPTS.length];
  const isPassPlay = session.playMode === 'passplay';

  const activePlayer = isPassPlay
    ? session.players[state.passIndex % session.players.length]
    : session.players.find((p) => p.id === localPlayerId) ?? session.players[0];

  const myVote = activePlayer ? state.votes[activePlayer.id] : undefined;

  const castVote = (targetId: string) => {
    if (!activePlayer || state.revealed) return;
    sfx.click();

    onUpdateSession((prev) => {
      const cur = readPayload(prev.payload);
      const nextVotes = { ...cur.votes, [activePlayer.id]: targetId };
      const allVoted = prev.players.every((p) => Boolean(nextVotes[p.id]));
      let nextPlayers = prev.players;
      let nextHighlights = cur.highlights;

      if (allVoted && !cur.revealed) {
        const { topChoices } = computeMajorityChoices(nextVotes);
        const deltas: Record<string, number> = {};
        for (const p of prev.players) {
          const picked = nextVotes[p.id];
          deltas[p.id] = topChoices.includes(picked) ? 100 : 25;
        }
        nextPlayers = applyVerifiedPointDeltas(prev.players, deltas);
        const topName = prev.players.find((p) => p.id === topChoices[0])?.name ?? 'Tie';
        nextHighlights = [
          ...cur.highlights.slice(-4),
          `${topName} was voted most likely: "${prompt.replace(/^Who is most likely to /i, '')}"`,
        ];
        sfx.win();
      }

      return {
        ...prev,
        players: nextPlayers,
        payload: {
          ...cur,
          votes: nextVotes,
          revealed: allVoted,
          passIndex: allVoted ? 0 : Math.min(prev.players.length - 1, cur.passIndex + 1),
          passReady: false,
          highlights: nextHighlights,
        },
      };
    });
  };

  const nextRound = () => {
    sfx.click();
    if (state.roundIndex + 1 >= TOTAL_ROUNDS) {
      onFinishGame(
        {
          headline: 'The Verdict Is In!',
          subheadline: `All ${TOTAL_ROUNDS} anonymous votes have been counted across the group.`,
          highlights: state.highlights.slice(0, 4),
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
        category="friends"
        subtitle={`Round ${state.roundIndex + 1}/${TOTAL_ROUNDS} · Cast your anonymous vote without anyone looking.`}
        onReady={() =>
          onUpdateSession((prev) => ({
            ...prev,
            payload: { ...readPayload(prev.payload), passReady: true },
          }))
        }
      />
    );
  }

  const tally = computeMajorityChoices(state.votes);
  const totalVotes = Math.max(1, Object.keys(state.votes).length);

  return (
    <div className="max-w-2xl mx-auto space-y-5">
      <div className="flex items-center justify-between text-xs font-semibold text-stone-500 dark:text-slate-400">
        <span>Prompt {state.roundIndex + 1} of {TOTAL_ROUNDS}</span>
        <span className={theme.accentText}>Anonymous Group Vote</span>
      </div>

      <div className={`rounded-3xl p-6 sm:p-8 space-y-6 ${theme.surface}`}>
        <div className="text-center space-y-2">
          <div className={`w-11 h-11 rounded-2xl mx-auto flex items-center justify-center ${theme.accentSoftBg} ${theme.accentText}`}>
            <Vote className="w-5 h-5" />
          </div>
          <h2 className="font-display text-xl sm:text-2xl font-extrabold text-stone-900 dark:text-white">
            {prompt}
          </h2>
        </div>

        {!state.revealed ? (
          myVote && !isPassPlay ? (
            <div className={`rounded-2xl p-6 text-center space-y-2 ${theme.surfaceSubtle}`}>
              <CheckCircle2 className="w-7 h-7 mx-auto text-emerald-500" />
              <p className="text-sm font-bold text-stone-900 dark:text-white">Anonymous vote cast!</p>
              <p className="text-xs text-stone-500 dark:text-slate-400">
                {Object.keys(state.votes).length}/{session.players.length} players have voted...
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              {session.players.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => castVote(p.id)}
                  className={`rounded-2xl p-4 flex flex-col items-center gap-2 transition-all cursor-pointer border border-slate-200 dark:border-slate-800 hover:border-indigo-400 dark:hover:border-indigo-600 ${theme.surfaceSubtle}`}
                >
                  <span className="text-3xl">{p.avatar}</span>
                  <span className="text-sm font-bold text-stone-900 dark:text-white truncate max-w-full">
                    {p.name}
                  </span>
                </button>
              ))}
            </div>
          )
        ) : (
          <div className="space-y-4">
            <div className="space-y-3">
              {session.players.map((p) => {
                const count = tally.counts[p.id] || 0;
                const pct = Math.round((count / totalVotes) * 100);
                const isWinner = tally.topChoices.includes(p.id);
                return (
                  <div key={p.id} className="space-y-1">
                    <div className="flex items-center justify-between text-sm">
                      <span className="font-bold text-stone-900 dark:text-white flex items-center gap-2">
                        <span>{p.avatar}</span>
                        <span>{p.name}</span>
                        {isWinner && <Trophy className="w-3.5 h-3.5 text-amber-500" />}
                      </span>
                      <span className="font-mono text-xs font-bold tabular-nums text-stone-500 dark:text-slate-400">
                        {count} {count === 1 ? 'vote' : 'votes'} ({pct}%)
                      </span>
                    </div>
                    <div className="h-2.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all duration-500 ${
                          isWinner ? theme.progressFill : 'bg-slate-300 dark:bg-slate-600'
                        }`}
                        style={{ width: `${Math.max(4, pct)}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>

            <p className="text-xs text-center text-stone-500 dark:text-slate-400">
              Majority voters earned +100 consensus pts!
            </p>

            <button
              type="button"
              onClick={nextRound}
              className={`w-full min-h-[48px] rounded-xl font-semibold text-sm cursor-pointer ${theme.primaryBtn}`}
            >
              {state.roundIndex + 1 >= TOTAL_ROUNDS ? 'See Final Standings' : 'Next Prompt →'}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
