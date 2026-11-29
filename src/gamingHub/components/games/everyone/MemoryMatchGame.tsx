import { useEffect } from 'react';
import { LayoutGrid } from 'lucide-react';
import { getModeTheme } from '../../../../components/ThemeHelpers';
import { sfx } from '../../../../lib/sound';
import { MEMORY_MATCH_DECK_SYMBOLS } from '../../../data/everyonePrompts';
import { applyVerifiedPointDeltas } from '../../../engine/scoring';
import type { HubGameComponentProps } from '../../../types';

interface MemoryCard {
  id: number;
  symbol: string;
  matchedBy: string | null;
}

interface MemoryMatchPayload {
  cards: MemoryCard[];
  flippedIndices: number[];
  turnIndex: number;
  streak: number;
  mismatchPending: boolean;
}

function createShuffledDeck(): MemoryCard[] {
  const doubled = [...MEMORY_MATCH_DECK_SYMBOLS, ...MEMORY_MATCH_DECK_SYMBOLS];
  for (let i = doubled.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [doubled[i], doubled[j]] = [doubled[j], doubled[i]];
  }
  return doubled.map((symbol, idx) => ({ id: idx, symbol, matchedBy: null }));
}

function readPayload(raw: Record<string, unknown>): MemoryMatchPayload {
  const cards =
    Array.isArray(raw.cards) && raw.cards.length === 16
      ? (raw.cards as MemoryCard[])
      : createShuffledDeck();
  return {
    cards,
    flippedIndices: Array.isArray(raw.flippedIndices) ? (raw.flippedIndices as number[]) : [],
    turnIndex: Number(raw.turnIndex) || 0,
    streak: Number(raw.streak) || 0,
    mismatchPending: Boolean(raw.mismatchPending),
  };
}

export function MemoryMatchGame({
  session,
  localPlayerId,
  onUpdateSession,
  onFinishGame,
}: HubGameComponentProps) {
  const theme = getModeTheme('friends');
  const state = readPayload(session.payload);

  // Initialize shuffled deck once if not yet persisted
  useEffect(() => {
    if (!Array.isArray(session.payload.cards) || session.payload.cards.length !== 16) {
      onUpdateSession((prev) => ({
        ...prev,
        payload: {
          cards: createShuffledDeck(),
          flippedIndices: [],
          turnIndex: 0,
          streak: 0,
          mismatchPending: false,
        },
      }));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Auto-flip mismatched pair back after 900ms
  useEffect(() => {
    if (!state.mismatchPending) return;
    const t = window.setTimeout(() => {
      onUpdateSession((prev) => {
        const cur = readPayload(prev.payload);
        if (!cur.mismatchPending) return prev;
        return {
          ...prev,
          payload: {
            ...cur,
            flippedIndices: [],
            turnIndex: (cur.turnIndex + 1) % prev.players.length,
            streak: 0,
            mismatchPending: false,
          },
        };
      });
    }, 900);
    return () => window.clearTimeout(t);
  }, [state.mismatchPending, onUpdateSession]);

  const activePlayer = session.players[state.turnIndex % session.players.length];
  const isPassPlay = session.playMode === 'passplay';
  const isMyTurn = isPassPlay || localPlayerId === activePlayer.id;
  const matchedPairs = state.cards.filter((c) => c.matchedBy !== null).length / 2;

  const flipCard = (idx: number) => {
    if (!isMyTurn || state.mismatchPending) return;
    const card = state.cards[idx];
    if (!card || card.matchedBy || state.flippedIndices.includes(idx) || state.flippedIndices.length >= 2) {
      return;
    }

    sfx.click();

    if (state.flippedIndices.length === 0) {
      onUpdateSession((prev) => ({
        ...prev,
        payload: { ...readPayload(prev.payload), flippedIndices: [idx] },
      }));
      return;
    }

    const firstIdx = state.flippedIndices[0];
    const firstCard = state.cards[firstIdx];
    const isMatch = firstCard.symbol === card.symbol;

    if (isMatch) {
      sfx.win();
      const nextCards = state.cards.map((c, i) =>
        i === firstIdx || i === idx ? { ...c, matchedBy: activePlayer.id } : c
      );
      const bonus = state.streak * 25;
      const earned = 100 + bonus;
      const nextPlayers = applyVerifiedPointDeltas(session.players, { [activePlayer.id]: earned });
      const allMatched = nextCards.every((c) => c.matchedBy !== null);

      onUpdateSession((prev) => ({
        ...prev,
        players: applyVerifiedPointDeltas(prev.players, { [activePlayer.id]: earned }),
        payload: {
          ...readPayload(prev.payload),
          cards: nextCards,
          flippedIndices: [],
          streak: state.streak + 1,
          mismatchPending: false,
        },
      }));

      if (allMatched) {
        window.setTimeout(() => {
          onFinishGame(
            {
              headline: 'Board Cleared!',
              subheadline: 'All 8 pairs matched on the 4×4 Memory Match grid.',
              highlights: nextPlayers.map((p) => {
                const pairs = nextCards.filter((c) => c.matchedBy === p.id).length / 2;
                return `${p.avatar} ${p.name}: ${pairs} pairs (${p.score} pts)`;
              }),
            },
            nextPlayers
          );
        }, 450);
      }
    } else {
      onUpdateSession((prev) => ({
        ...prev,
        payload: {
          ...readPayload(prev.payload),
          flippedIndices: [firstIdx, idx],
          mismatchPending: true,
        },
      }));
    }
  };

  return (
    <div className="max-w-xl mx-auto space-y-5">
      <div className="flex items-center justify-between text-xs font-semibold text-stone-500 dark:text-slate-400">
        <span>Pairs Found: {matchedPairs}/8</span>
        <span className={theme.accentText}>
          Turn: {activePlayer.avatar} {activePlayer.name}
          {state.streak > 0 ? ` · 🔥 ${state.streak}x streak` : ''}
        </span>
      </div>

      <div className={`rounded-3xl p-5 sm:p-6 space-y-4 ${theme.surface}`}>
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-indigo-500">
            <LayoutGrid className="w-4 h-4" />
            <span>Memory Match (4×4)</span>
          </div>
          <span className="text-xs text-stone-500 dark:text-slate-400">
            {isMyTurn ? 'Pick two cards!' : `Watching ${activePlayer.name}...`}
          </span>
        </div>

        <div className="grid grid-cols-4 gap-2.5 sm:gap-3">
          {state.cards.map((card, idx) => {
            const isFaceUp = card.matchedBy !== null || state.flippedIndices.includes(idx);
            return (
              <button
                key={card.id}
                type="button"
                disabled={!isMyTurn || isFaceUp || state.mismatchPending}
                onClick={() => flipCard(idx)}
                aria-label={isFaceUp ? card.symbol : `Card ${idx + 1}`}
                className={`aspect-square rounded-2xl text-3xl sm:text-4xl font-bold flex items-center justify-center transition-all duration-200 cursor-pointer disabled:cursor-default border-2 ${
                  card.matchedBy
                    ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-400 dark:border-emerald-700 scale-[0.97]'
                    : isFaceUp
                    ? 'bg-white dark:bg-slate-900 border-indigo-500 shadow-sm'
                    : 'bg-indigo-600 hover:bg-indigo-700 dark:bg-indigo-700 dark:hover:bg-indigo-600 border-indigo-500 text-white/80'
                }`}
              >
                {isFaceUp ? card.symbol : '?'}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
