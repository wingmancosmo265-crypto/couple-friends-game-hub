import { useState } from 'react';
import { Link2 } from 'lucide-react';
import { getModeTheme } from '../../../../components/ThemeHelpers';
import { sfx } from '../../../../lib/sound';
import { WORD_ASSOCIATION_SEEDS } from '../../../data/everyonePrompts';
import { applyVerifiedPointDeltas, normalizeText } from '../../../engine/scoring';
import type { HubGameComponentProps } from '../../../types';
import { HubTimerBar } from '../../PassPlayGate';

interface WordEntry {
  word: string;
  playerName: string;
  playerAvatar: string;
}

interface WordAssocPayload {
  roundIndex: number;
  turnIndex: number;
  chain: WordEntry[];
  startedAt: number | null;
  chainBrokenReason: string | null;
  longestChain: number;
}

const TOTAL_ROUNDS = 3;
const TURN_SECONDS = 12;
const MAX_CHAIN_PER_ROUND = 10;

function readPayload(raw: Record<string, unknown>): WordAssocPayload {
  const rIdx = Number(raw.roundIndex) || 0;
  const seed = WORD_ASSOCIATION_SEEDS[rIdx % WORD_ASSOCIATION_SEEDS.length];
  const defaultChain: WordEntry[] = [{ word: seed, playerName: 'Seed', playerAvatar: '✨' }];
  return {
    roundIndex: rIdx,
    turnIndex: Number(raw.turnIndex) || 0,
    chain: Array.isArray(raw.chain) && raw.chain.length > 0 ? (raw.chain as WordEntry[]) : defaultChain,
    startedAt: typeof raw.startedAt === 'number' ? raw.startedAt : Date.now(),
    chainBrokenReason: typeof raw.chainBrokenReason === 'string' ? raw.chainBrokenReason : null,
    longestChain: Number(raw.longestChain) || 1,
  };
}

export function WordAssociationGame({
  session,
  localPlayerId,
  onUpdateSession,
  onFinishGame,
}: HubGameComponentProps) {
  const theme = getModeTheme('friends');
  const state = readPayload(session.payload);
  const [wordDraft, setWordDraft] = useState('');

  const activePlayer = session.players[state.turnIndex % session.players.length];
  const isPassPlay = session.playMode === 'passplay';
  const isMyTurn = isPassPlay || localPlayerId === activePlayer.id;
  const latestWord = state.chain[state.chain.length - 1]?.word ?? 'OCEAN';

  const submitWord = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = wordDraft.trim().slice(0, 32);
    if (!cleaned || state.chainBrokenReason) return;
    setWordDraft('');

    const norm = normalizeText(cleaned);
    const alreadyUsed = state.chain.some((w) => normalizeText(w.word) === norm);

    if (alreadyUsed) {
      sfx.click();
      onUpdateSession((prev) => ({
        ...prev,
        payload: {
          ...readPayload(prev.payload),
          chainBrokenReason: `“${cleaned}” was already used! Chain ended at ${state.chain.length} words.`,
          longestChain: Math.max(state.longestChain, state.chain.length),
        },
      }));
      return;
    }

    sfx.join();
    const nextChain: WordEntry[] = [
      ...state.chain,
      { word: cleaned.toUpperCase(), playerName: activePlayer.name, playerAvatar: activePlayer.avatar },
    ];
    const reachedCap = nextChain.length >= MAX_CHAIN_PER_ROUND;

    onUpdateSession((prev) => ({
      ...prev,
      players: applyVerifiedPointDeltas(prev.players, { [activePlayer.id]: 35 }),
      turnPlayerId: prev.players[(state.turnIndex + 1) % prev.players.length].id,
      payload: {
        ...readPayload(prev.payload),
        chain: nextChain,
        turnIndex: state.turnIndex + 1,
        startedAt: Date.now(),
        chainBrokenReason: reachedCap
          ? `Perfect ${MAX_CHAIN_PER_ROUND}-word chain completed! Everyone nailed it!`
          : null,
        longestChain: Math.max(state.longestChain, nextChain.length),
      },
    }));
  };

  const handleTimeout = () => {
    if (state.chainBrokenReason) return;
    onUpdateSession((prev) => {
      const cur = readPayload(prev.payload);
      if (cur.chainBrokenReason) return prev;
      return {
        ...prev,
        payload: {
          ...cur,
          chainBrokenReason: `Time expired on ${activePlayer.name}’s turn! Chain reached ${cur.chain.length} words.`,
          longestChain: Math.max(cur.longestChain, cur.chain.length),
        },
      };
    });
  };

  const nextChainRound = () => {
    sfx.click();
    if (state.roundIndex + 1 >= TOTAL_ROUNDS) {
      onFinishGame(
        {
          headline: 'Word Chain Wizards!',
          subheadline: `Completed ${TOTAL_ROUNDS} rapid association chains with a best streak of ${state.longestChain} words.`,
          highlights: [
            `Longest unbroken chain: ${state.longestChain} linked words.`,
            'Each valid association awarded +35 speed points.',
          ],
        },
        session.players
      );
      return;
    }

    const nextIdx = state.roundIndex + 1;
    const nextSeed = WORD_ASSOCIATION_SEEDS[nextIdx % WORD_ASSOCIATION_SEEDS.length];
    onUpdateSession((prev) => ({
      ...prev,
      round: nextIdx,
      payload: {
        roundIndex: nextIdx,
        turnIndex: state.turnIndex + 1,
        chain: [{ word: nextSeed, playerName: 'Seed', playerAvatar: '✨' }],
        startedAt: Date.now(),
        chainBrokenReason: null,
        longestChain: state.longestChain,
      },
    }));
  };

  return (
    <div className="max-w-2xl mx-auto space-y-5">
      <div className="flex items-center justify-between text-xs font-semibold text-stone-500 dark:text-slate-400">
        <span>Chain {state.roundIndex + 1} of {TOTAL_ROUNDS}</span>
        <span className={theme.accentText}>
          Turn: {activePlayer.avatar} {activePlayer.name}
        </span>
      </div>

      <div className={`rounded-3xl p-6 sm:p-8 space-y-5 ${theme.surface}`}>
        {!state.chainBrokenReason && (
          <HubTimerBar
            totalSeconds={TURN_SECONDS}
            startedAt={state.startedAt}
            running={true}
            category="everyone"
            onExpire={isMyTurn ? handleTimeout : undefined}
          />
        )}

        <div className="text-center space-y-2">
          <div className="flex items-center justify-center gap-1.5 text-xs font-bold uppercase tracking-wider text-indigo-500">
            <Link2 className="w-4 h-4" />
            <span>Link From Latest Word</span>
          </div>
          <div className="font-display text-3xl sm:text-4xl font-extrabold tracking-wide text-stone-900 dark:text-white">
            {latestWord}
          </div>
        </div>

        {/* Chain History */}
        <div className="flex flex-wrap items-center justify-center gap-2">
          {state.chain.map((entry, idx) => (
            <span
              key={idx}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold ${
                idx === state.chain.length - 1
                  ? `${theme.accentSoftBg} ${theme.accentText}`
                  : 'bg-stone-100 dark:bg-slate-800 text-stone-600 dark:text-slate-300'
              }`}
            >
              {entry.playerAvatar} {entry.word}
            </span>
          ))}
        </div>

        {state.chainBrokenReason ? (
          <div className="space-y-4">
            <div className={`rounded-2xl p-4 text-center text-sm font-semibold ${theme.surfaceSubtle}`}>
              {state.chainBrokenReason}
            </div>
            <button
              type="button"
              onClick={nextChainRound}
              className={`w-full min-h-[48px] rounded-xl font-semibold text-sm cursor-pointer ${theme.primaryBtn}`}
            >
              {state.roundIndex + 1 >= TOTAL_ROUNDS ? 'See Final Word Scores' : 'Start Next Word Chain →'}
            </button>
          </div>
        ) : isMyTurn ? (
          <form onSubmit={submitWord} className="flex gap-2.5">
            <input
              type="text"
              required
              autoFocus
              maxLength={32}
              value={wordDraft}
              onChange={(e) => setWordDraft(e.target.value)}
              placeholder={`${activePlayer.name}, type a linked word...`}
              className="flex-1 min-h-[48px] px-4 rounded-xl text-sm font-semibold bg-stone-50 dark:bg-slate-950/60 border border-stone-200 dark:border-slate-700 dark:text-white"
            />
            <button
              type="submit"
              className={`min-h-[48px] px-5 rounded-xl font-semibold text-sm cursor-pointer shrink-0 ${theme.primaryBtn}`}
            >
              Link!
            </button>
          </form>
        ) : (
          <div className={`rounded-2xl p-4 text-center text-sm text-stone-600 dark:text-slate-300 ${theme.surfaceSubtle}`}>
            Waiting for {activePlayer.avatar} <strong>{activePlayer.name}</strong> to link a word...
          </div>
        )}
      </div>
    </div>
  );
}
