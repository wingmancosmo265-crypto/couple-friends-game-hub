import { useState } from 'react';
import { CheckCircle2, Feather, Sparkles } from 'lucide-react';
import { getModeTheme } from '../../../../components/ThemeHelpers';
import { sfx } from '../../../../lib/sound';
import { STORY_BUILDER_OPENERS, STORY_TWIST_WORDS } from '../../../data/everyonePrompts';
import { applyVerifiedPointDeltas, normalizeText } from '../../../engine/scoring';
import type { HubGameComponentProps } from '../../../types';
import { PassPlayGate } from '../../PassPlayGate';

interface StoryLine {
  id: string;
  authorId: string;
  authorName: string;
  authorAvatar: string;
  text: string;
  twistWord: string;
  usedTwist: boolean;
}

interface StoryPayload {
  phase: 'write' | 'vote' | 'done';
  opener: string;
  lines: StoryLine[];
  turnIndex: number;
  votes: Record<string, string>; // voterId -> lineId
  passIndex: number;
  passReady: boolean;
}

function readPayload(raw: Record<string, unknown>): StoryPayload {
  return {
    phase: raw.phase === 'vote' || raw.phase === 'done' ? raw.phase : 'write',
    opener:
      typeof raw.opener === 'string' && raw.opener
        ? raw.opener
        : STORY_BUILDER_OPENERS[0],
    lines: Array.isArray(raw.lines) ? (raw.lines as StoryLine[]) : [],
    turnIndex: Number(raw.turnIndex) || 0,
    votes: (raw.votes as Record<string, string>) || {},
    passIndex: Number(raw.passIndex) || 0,
    passReady: Boolean(raw.passReady),
  };
}

export function StoryBuilderGame({
  session,
  localPlayerId,
  onUpdateSession,
  onFinishGame,
}: HubGameComponentProps) {
  const theme = getModeTheme('friends');
  const state = readPayload(session.payload);
  const [lineDraft, setLineDraft] = useState('');

  const totalWrites = Math.min(8, session.players.length * 2);
  const activeWriter = session.players[state.turnIndex % session.players.length];
  const twistWord = STORY_TWIST_WORDS[state.turnIndex % STORY_TWIST_WORDS.length];
  const isPassPlay = session.playMode === 'passplay';

  const isMyWriteTurn = isPassPlay || localPlayerId === activeWriter.id;
  const activeVoter = isPassPlay
    ? session.players[state.passIndex % session.players.length]
    : session.players.find((p) => p.id === localPlayerId) ?? session.players[0];

  const submitLine = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = lineDraft.trim().slice(0, 180);
    if (!cleaned) return;
    sfx.click();
    setLineDraft('');

    const usedTwist = normalizeText(cleaned).includes(normalizeText(twistWord));
    const newLine: StoryLine = {
      id: `line-${Date.now().toString(36)}-${state.turnIndex}`,
      authorId: activeWriter.id,
      authorName: activeWriter.name,
      authorAvatar: activeWriter.avatar,
      text: cleaned,
      twistWord,
      usedTwist,
    };

    onUpdateSession((prev) => {
      const cur = readPayload(prev.payload);
      const nextLines = [...cur.lines, newLine];
      const writingFinished = nextLines.length >= totalWrites;
      return {
        ...prev,
        players: applyVerifiedPointDeltas(prev.players, {
          [activeWriter.id]: usedTwist ? 80 : 40,
        }),
        payload: {
          ...cur,
          lines: nextLines,
          turnIndex: cur.turnIndex + 1,
          phase: writingFinished ? 'vote' : 'write',
          passIndex: 0,
          passReady: false,
        },
      };
    });
  };

  const voteBestLine = (lineId: string) => {
    if (!activeVoter) return;
    sfx.click();

    onUpdateSession((prev) => {
      const cur = readPayload(prev.payload);
      const nextVotes = { ...cur.votes, [activeVoter.id]: lineId };
      const allVoted = prev.players.every((p) => Boolean(nextVotes[p.id]));

      let nextPlayers = prev.players;
      if (allVoted) {
        const deltas: Record<string, number> = {};
        for (const chosenId of Object.values(nextVotes)) {
          const line = cur.lines.find((l) => l.id === chosenId);
          if (line) {
            deltas[line.authorId] = (deltas[line.authorId] || 0) + 90;
          }
        }
        nextPlayers = applyVerifiedPointDeltas(prev.players, deltas);
        sfx.win();
      }

      return {
        ...prev,
        players: nextPlayers,
        payload: {
          ...cur,
          votes: nextVotes,
          phase: allVoted ? 'done' : 'vote',
          passIndex: allVoted ? 0 : Math.min(prev.players.length - 1, cur.passIndex + 1),
          passReady: false,
        },
      };
    });
  };

  const finishStory = () => {
    sfx.win();
    onFinishGame(
      {
        headline: 'Bestseller Co-Written!',
        subheadline: `Together you built a ${state.lines.length + 1}-sentence chaos masterpiece.`,
        highlights: [
          `Opening: "${state.opener}"`,
          ...state.lines.slice(0, 3).map((l) => `${l.authorName}: "${l.text}"`),
        ],
      },
      session.players
    );
  };

  if (isPassPlay && state.phase === 'vote' && !state.passReady && activeVoter) {
    return (
      <PassPlayGate
        player={activeVoter}
        category="everyone"
        subtitle="Read the completed story and secretly vote for your favorite line!"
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
        <span>
          {state.phase === 'write'
            ? `Line ${state.lines.length + 1} of ${totalWrites}`
            : 'Vote for Favorite Line'}
        </span>
        <span className={theme.accentText}>Story Builder</span>
      </div>

      <div className={`rounded-3xl p-6 sm:p-8 space-y-5 ${theme.surface}`}>
        <div className="flex items-center gap-2 text-indigo-600 dark:text-indigo-400 text-xs font-bold uppercase tracking-wider">
          <Feather className="w-4 h-4" />
          <span>Our Collaborative Story</span>
        </div>

        {/* Living story parchment */}
        <div className={`rounded-2xl p-4 sm:p-5 space-y-2.5 text-sm leading-relaxed ${theme.surfaceSubtle}`}>
          <p className="font-semibold text-stone-900 dark:text-white italic">{state.opener}</p>
          {state.lines.map((l) => (
            <p key={l.id} className="text-stone-800 dark:text-slate-200">
              {l.text}{' '}
              <span className="text-[11px] font-semibold text-stone-400">
                ({l.authorAvatar} {l.authorName})
              </span>
            </p>
          ))}
        </div>

        {state.phase === 'write' && (
          isMyWriteTurn ? (
            <form onSubmit={submitLine} className="space-y-3.5">
              <div className="rounded-xl p-3 bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900/50 flex items-center justify-between text-xs">
                <span className="font-semibold text-stone-700 dark:text-slate-200">
                  {activeWriter.avatar} <strong>{activeWriter.name}</strong>’s turn · Twist word (+80 pts):
                </span>
                <span className="font-mono font-extrabold uppercase text-amber-700 dark:text-amber-300">
                  {twistWord}
                </span>
              </div>
              <textarea
                rows={2}
                required
                maxLength={180}
                value={lineDraft}
                onChange={(e) => setLineDraft(e.target.value)}
                placeholder={`Add the next sentence using "${twistWord}"...`}
                className="w-full p-3.5 rounded-xl text-sm bg-stone-50 dark:bg-slate-950/60 border border-stone-200 dark:border-slate-700 dark:text-white"
              />
              <button
                type="submit"
                className={`w-full min-h-[48px] rounded-xl font-semibold text-sm cursor-pointer ${theme.primaryBtn}`}
              >
                Add Sentence to Story →
              </button>
            </form>
          ) : (
            <div className="text-center text-sm text-stone-500 dark:text-slate-400 py-2">
              {activeWriter.avatar} <strong>{activeWriter.name}</strong> is writing the next twist...
            </div>
          )
        )}

        {state.phase === 'vote' && (
          !isPassPlay && activeVoter && state.votes[activeVoter.id] ? (
            <div className={`rounded-2xl p-5 text-center space-y-2 ${theme.surfaceSubtle}`}>
              <CheckCircle2 className="w-7 h-7 mx-auto text-emerald-500" />
              <p className="text-sm font-bold text-stone-900 dark:text-white">MVP vote cast!</p>
              <p className="text-xs text-stone-500">
                {Object.keys(state.votes).length}/{session.players.length} votes submitted...
              </p>
            </div>
          ) : (
            <div className="space-y-2.5">
              <p className="text-xs font-bold uppercase tracking-wider text-stone-500">
                Tap the funniest or most creative line (+90 MVP bonus):
              </p>
              {state.lines.map((l) => (
                <button
                  key={l.id}
                  type="button"
                  onClick={() => voteBestLine(l.id)}
                  className={`w-full text-left rounded-xl p-3.5 border border-slate-200 dark:border-slate-800 hover:border-indigo-400 text-sm cursor-pointer ${theme.surfaceSubtle}`}
                >
                  <div className="font-medium text-stone-900 dark:text-white">“{l.text}”</div>
                  <div className="text-[11px] text-stone-500 mt-1">
                    {l.authorAvatar} {l.authorName} {l.usedTwist ? `· Used "${l.twistWord}"` : ''}
                  </div>
                </button>
              ))}
            </div>
          )
        )}

        {state.phase === 'done' && (
          <button
            type="button"
            onClick={finishStory}
            className={`w-full min-h-[48px] rounded-xl font-semibold text-sm flex items-center justify-center gap-2 cursor-pointer ${theme.primaryBtn}`}
          >
            <Sparkles className="w-4 h-4" />
            <span>See Story MVP &amp; Final Standings</span>
          </button>
        )}
      </div>
    </div>
  );
}
