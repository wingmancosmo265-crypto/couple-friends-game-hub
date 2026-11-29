import { useEffect } from 'react';
import {
  ArrowLeft,
  Flame,
  Heart,
  Infinity as InfinityIcon,
  RotateCcw,
  Star,
  Trophy,
  Users,
  Zap,
} from 'lucide-react';
import { sfx } from '../../lib/sound';
import type { RoomState } from '../../types';
import { getModeTheme } from '../ThemeHelpers';

interface TicTacToeGameProps {
  room: RoomState;
  localPlayerId: string;
  onUpdateRoom: (updater: (prev: RoomState) => RoomState) => void;
  onExitToHub: () => void;
}

const WIN_LINES = [
  [0, 1, 2],
  [3, 4, 5],
  [6, 7, 8],
  [0, 3, 6],
  [1, 4, 7],
  [2, 5, 8],
  [0, 4, 8],
  [2, 4, 6],
];

function checkWinner(board: (string | null)[]): { winnerId: string; line: number[] } | null {
  for (const line of WIN_LINES) {
    const [a, b, c] = line;
    if (board[a] && board[a] === board[b] && board[a] === board[c]) {
      return { winnerId: board[a] as string, line };
    }
  }
  return null;
}

export function TicTacToeGame({
  room,
  localPlayerId,
  onUpdateRoom,
  onExitToHub,
}: TicTacToeGameProps) {
  const theme = getModeTheme(room.mode);
  const ttt = room.tictactoe;
  const isPassPlay = room.connectionMode === 'passplay';

  // Ensure activePlayers and queue stay valid when players join/leave
  useEffect(() => {
    const validIds = room.players.map((p) => p.id);
    if (validIds.length === 0) return;

    const [pA, pB] = ttt.activePlayers;
    const needSync =
      !validIds.includes(pA) ||
      (validIds.length >= 2 && (!pB || !validIds.includes(pB) || pA === pB)) ||
      (validIds.length >= 3 &&
        validIds.some((id) => id !== pA && id !== pB && !ttt.queue.includes(id)));

    if (!needSync) return;

    onUpdateRoom((prev) => {
      const ids = prev.players.map((p) => p.id);
      const nextA = ids.includes(prev.tictactoe.activePlayers[0])
        ? prev.tictactoe.activePlayers[0]
        : ids[0] ?? '';
      const remaining = ids.filter((id) => id !== nextA);
      const nextB =
        prev.tictactoe.activePlayers[1] && remaining.includes(prev.tictactoe.activePlayers[1])
          ? prev.tictactoe.activePlayers[1]
          : remaining[0] ?? '';
      const nextQueue = ids.filter((id) => id !== nextA && id !== nextB);

      return {
        ...prev,
        tictactoe: {
          ...prev.tictactoe,
          activePlayers: [nextA, nextB],
          queue: nextQueue,
        },
      };
    });
  }, [room.players, ttt.activePlayers, ttt.queue, onUpdateRoom]);

  const playerA = room.players.find((p) => p.id === ttt.activePlayers[0]);
  const playerB = room.players.find((p) => p.id === ttt.activePlayers[1]);
  const currentTurnPlayerId = ttt.activePlayers[ttt.currentTurnIndex];
  const currentTurnPlayer = room.players.find((p) => p.id === currentTurnPlayerId);

  const canLocalAct =
    !ttt.winnerId &&
    !ttt.isDraw &&
    Boolean(playerA && playerB) &&
    (isPassPlay || currentTurnPlayerId === localPlayerId);

  // Determine which mark will fade next in Infinite Mode
  const currentMoves = currentTurnPlayerId ? ttt.movesByPlayer[currentTurnPlayerId] || [] : [];
  const fadingCellIndex =
    ttt.infiniteMode && !ttt.winnerId && !ttt.isDraw && currentMoves.length >= 3
      ? currentMoves[0]
      : -1;

  const handleCellClick = (cellIdx: number) => {
    if (!canLocalAct) return;
    if (ttt.board[cellIdx] !== null) return;
    if (!currentTurnPlayerId) return;

    sfx.click();

    onUpdateRoom((prev) => {
      const state = prev.tictactoe;
      if (state.winnerId || state.isDraw || state.board[cellIdx] !== null) return prev;

      const actorId = state.activePlayers[state.currentTurnIndex];
      const nextBoard = [...state.board];
      const prevMoves = state.movesByPlayer[actorId] || [];
      const nextPlayerMoves = [...prevMoves, cellIdx];

      if (state.infiniteMode && nextPlayerMoves.length > 3) {
        const oldestIdx = nextPlayerMoves.shift()!;
        nextBoard[oldestIdx] = null;
      }

      nextBoard[cellIdx] = actorId;
      const nextMovesByPlayer = {
        ...state.movesByPlayer,
        [actorId]: nextPlayerMoves,
      };

      const winResult = checkWinner(nextBoard);
      const isDraw = !winResult && !state.infiniteMode && nextBoard.every((cell) => cell !== null);

      if (winResult) {
        sfx.win();
      }

      const nextRoundWins = winResult
        ? {
            ...state.roundWins,
            [winResult.winnerId]: (state.roundWins[winResult.winnerId] || 0) + 1,
          }
        : state.roundWins;

      const updatedPlayers = winResult
        ? prev.players.map((p) =>
            p.id === winResult.winnerId ? { ...p, score: p.score + 100 } : p
          )
        : prev.players;

      return {
        ...prev,
        players: updatedPlayers,
        tictactoe: {
          ...state,
          board: nextBoard,
          movesByPlayer: nextMovesByPlayer,
          currentTurnIndex: state.currentTurnIndex === 0 ? 1 : 0,
          winnerId: winResult ? winResult.winnerId : null,
          winningLine: winResult ? winResult.line : null,
          isDraw,
          roundWins: nextRoundWins,
        },
      };
    });
  };

  const handleToggleInfinite = (enabled: boolean) => {
    sfx.click();
    onUpdateRoom((prev) => ({
      ...prev,
      tictactoe: {
        ...prev.tictactoe,
        infiniteMode: enabled,
        board: Array(9).fill(null),
        movesByPlayer: {},
        currentTurnIndex: 0,
        winnerId: null,
        winningLine: null,
        isDraw: false,
      },
    }));
  };

  const handleRematch = () => {
    sfx.join();
    onUpdateRoom((prev) => {
      const state = prev.tictactoe;
      let nextActive: [string, string] = [...state.activePlayers] as [string, string];
      let nextQueue = [...state.queue];

      // Friends Mode (3+ players): Winner-Stays Queue rotation
      if (prev.mode === 'friends' && nextQueue.length > 0) {
        const winner = state.winnerId;
        if (winner && (winner === nextActive[0] || winner === nextActive[1])) {
          const loser = winner === nextActive[0] ? nextActive[1] : nextActive[0];
          const challenger = nextQueue.shift()!;
          nextQueue.push(loser);
          nextActive = [winner, challenger];
        } else if (state.isDraw) {
          // On classic draw, slot 2 rotates out to let next friend play
          const rotatingOut = nextActive[1];
          const challenger = nextQueue.shift()!;
          nextQueue.push(rotatingOut);
          nextActive = [nextActive[0], challenger];
        }
      }

      return {
        ...prev,
        tictactoe: {
          ...state,
          board: Array(9).fill(null),
          movesByPlayer: {},
          activePlayers: nextActive,
          queue: nextQueue,
          currentTurnIndex: state.roundNumber % 2 === 0 ? 0 : 1,
          winnerId: null,
          winningLine: null,
          isDraw: false,
          roundNumber: state.roundNumber + 1,
        },
      };
    });
  };

  const renderMarker = (slot: 0 | 1, size = 'w-11 h-11') => {
    if (room.mode === 'couples') {
      return slot === 0 ? (
        <Heart className={`${size} text-rose-500 fill-rose-500`} />
      ) : (
        <Star className={`${size} text-violet-500 fill-violet-500`} />
      );
    }
    return slot === 0 ? (
      <Flame className={`${size} text-amber-500 fill-amber-500`} />
    ) : (
      <Zap className={`${size} text-indigo-500 fill-indigo-500`} />
    );
  };

  const winnerPlayer = ttt.winnerId ? room.players.find((p) => p.id === ttt.winnerId) : null;

  return (
    <main className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-6 pb-20 space-y-6">
      {/* Header */}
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
            Tic-Tac-Toe {ttt.infiniteMode ? '· Infinite Twist' : '· Classic'}
          </h1>
          <p className="text-sm text-stone-600 dark:text-slate-300 mt-0.5">
            {ttt.infiniteMode
              ? 'Each player keeps only 3 marks on the board—placing your 4th vanishes the oldest mark.'
              : 'Classic 3-in-a-row showdown.'}
          </p>
        </div>

        {/* Classic vs Infinite Segmented Control */}
        <div className={`inline-flex p-1 rounded-xl ${theme.surfaceSubtle}`}>
          <button
            type="button"
            onClick={() => handleToggleInfinite(false)}
            className={`min-h-[40px] px-4 rounded-lg text-xs font-semibold transition-all cursor-pointer whitespace-nowrap ${
              !ttt.infiniteMode
                ? 'bg-white dark:bg-slate-900 text-stone-900 dark:text-white shadow-xs'
                : 'text-stone-600 dark:text-slate-400'
            }`}
          >
            Classic
          </button>
          <button
            type="button"
            onClick={() => handleToggleInfinite(true)}
            className={`min-h-[40px] px-4 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-all cursor-pointer whitespace-nowrap ${
              ttt.infiniteMode
                ? 'bg-white dark:bg-slate-900 text-stone-900 dark:text-white shadow-xs'
                : 'text-stone-600 dark:text-slate-400'
            }`}
          >
            <InfinityIcon className="w-3.5 h-3.5" />
            <span>Infinite (3 Marks)</span>
          </button>
        </div>
      </div>

      {!playerB ? (
        <section className={`rounded-3xl p-8 text-center space-y-3 ${theme.surface}`}>
          <Users className={`w-10 h-10 mx-auto ${theme.accentText}`} />
          <h2 className="font-display text-xl font-bold">Waiting for a 2nd Player</h2>
          <p className="text-sm text-stone-600 dark:text-slate-300 max-w-md mx-auto">
            Share room code <span className="font-mono font-bold">{room.roomCode}</span> in another tab or device, or switch to Pass &amp; Play in the Room Hub.
          </p>
        </section>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Center Board (7 cols) */}
          <section className={`lg:col-span-7 rounded-3xl p-5 sm:p-7 space-y-5 ${theme.surface}`}>
            {/* Turn / Result Banner */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              {winnerPlayer ? (
                <div className="flex items-center gap-2.5">
                  <Trophy className="w-5 h-5 text-amber-500" />
                  <span className="font-display text-lg font-extrabold">
                    {winnerPlayer.avatar} {winnerPlayer.name} wins Round {ttt.roundNumber}!
                  </span>
                </div>
              ) : ttt.isDraw ? (
                <span className="font-display text-lg font-extrabold">
                  Draw! Try Infinite Mode for zero ties.
                </span>
              ) : (
                <div className="flex items-center gap-2.5">
                  {renderMarker(ttt.currentTurnIndex, 'w-5 h-5')}
                  <span className="text-sm font-bold">
                    {currentTurnPlayer?.avatar} {currentTurnPlayer?.name}’s turn
                    {!isPassPlay && currentTurnPlayerId !== localPlayerId && ' (watching)'}
                  </span>
                </div>
              )}

              {(winnerPlayer || ttt.isDraw) && (
                <button
                  type="button"
                  onClick={handleRematch}
                  className={`min-h-[42px] px-4 rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${theme.primaryBtn}`}
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>
                    {room.mode === 'friends' && ttt.queue.length > 0 ? 'Next Challenger' : 'Instant Rematch'}
                  </span>
                </button>
              )}
            </div>

            {/* 3x3 Board */}
            <div
              role="grid"
              aria-label="Tic-Tac-Toe 3 by 3 board"
              className="grid grid-cols-3 gap-3 max-w-[380px] mx-auto aspect-square"
            >
              {ttt.board.map((ownerId, idx) => {
                const slot: 0 | 1 | null =
                  ownerId === ttt.activePlayers[0]
                    ? 0
                    : ownerId === ttt.activePlayers[1]
                    ? 1
                    : null;
                const isWinningCell = ttt.winningLine?.includes(idx) ?? false;
                const isFadingNext = idx === fadingCellIndex;

                return (
                  <button
                    key={idx}
                    type="button"
                    disabled={!canLocalAct || ownerId !== null}
                    onClick={() => handleCellClick(idx)}
                    aria-label={`Cell ${idx + 1}${ownerId ? `, occupied` : ', empty'}${
                      isFadingNext ? ', oldest mark will fade on next move' : ''
                    }`}
                    className={`relative rounded-2xl flex flex-col items-center justify-center transition-all duration-150 ${
                      isWinningCell
                        ? 'bg-emerald-100 dark:bg-emerald-950/60 ring-2 ring-emerald-500 scale-[1.02]'
                        : ownerId
                        ? `${theme.surfaceSubtle}`
                        : canLocalAct
                        ? 'bg-stone-50 dark:bg-slate-900/60 border border-stone-200 dark:border-slate-700/80 hover:border-stone-400 dark:hover:border-slate-500 active:scale-95 cursor-pointer'
                        : 'bg-stone-50/70 dark:bg-slate-900/40 border border-stone-200/70 dark:border-slate-800 cursor-default'
                    }`}
                  >
                    {slot !== null && (
                      <div className={isFadingNext ? 'animate-fading-mark' : ''}>
                        {renderMarker(slot, 'w-11 h-11 sm:w-12 sm:h-12')}
                      </div>
                    )}
                    {isFadingNext && (
                      <span className="absolute bottom-1.5 text-[10px] font-semibold text-stone-500 dark:text-slate-400">
                        fades next
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </section>

          {/* Right Panel: Active Matchup + Round Scoreboard + Winner-Stays Queue (5 cols) */}
          <aside className="lg:col-span-5 space-y-4">
            {/* Active Players Matchup */}
            <div className={`rounded-2xl p-5 space-y-4 ${theme.surface}`}>
              <div className="flex items-center justify-between">
                <h2 className="font-display text-base font-bold">Active Matchup</h2>
                <span className="font-mono text-xs text-stone-500 dark:text-slate-400 tabular-nums">
                  Round {ttt.roundNumber}
                </span>
              </div>

              <div className="space-y-2.5">
                {[playerA, playerB].map((p, slot) => {
                  if (!p) return null;
                  const isTurn = !ttt.winnerId && !ttt.isDraw && ttt.currentTurnIndex === slot;
                  const markCount = (ttt.movesByPlayer[p.id] || []).length;
                  return (
                    <div
                      key={p.id}
                      className={`p-3.5 rounded-xl flex items-center justify-between gap-3 transition-colors ${
                        isTurn
                          ? `${theme.accentSoftBg} ${theme.accentBorder} border`
                          : 'bg-stone-50 dark:bg-slate-900/50 border border-transparent'
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        {renderMarker(slot as 0 | 1, 'w-5 h-5 shrink-0')}
                        <span className="text-xl leading-none">{p.avatar}</span>
                        <div className="min-w-0">
                          <div className="text-sm font-bold truncate">{p.name}</div>
                          <div className="text-xs text-stone-500 dark:text-slate-400">
                            {ttt.infiniteMode ? `${markCount}/3 marks placed` : isTurn ? 'Your move' : 'Waiting'}
                          </div>
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <div className="font-mono text-lg font-extrabold tabular-nums">
                          {ttt.roundWins[p.id] || 0}
                        </div>
                        <div className="text-[11px] text-stone-500 dark:text-slate-400">wins</div>
                      </div>
                    </div>
                  );
                })}
              </div>

              <button
                type="button"
                onClick={handleRematch}
                className={`w-full min-h-[44px] rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer ${theme.secondaryBtn}`}
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset Board / Rematch</span>
              </button>
            </div>

            {/* Winner-Stays Queue (Friends Mode 3+ players) */}
            {room.mode === 'friends' && (
              <div className={`rounded-2xl p-5 space-y-3 ${theme.surface}`}>
                <div className="flex items-center justify-between">
                  <h2 className="font-display text-base font-bold">Winner-Stays Queue</h2>
                  <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                    {ttt.queue.length} waiting
                  </span>
                </div>
                {ttt.queue.length === 0 ? (
                  <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                    Add 3 or more players in the lobby to activate automatic Winner-Stays rotation!
                  </p>
                ) : (
                  <ol className="divide-y divide-slate-100 dark:divide-slate-800">
                    {ttt.queue.map((pid, idx) => {
                      const queuedPlayer = room.players.find((p) => p.id === pid);
                      if (!queuedPlayer) return null;
                      return (
                        <li key={pid} className="py-2.5 flex items-center justify-between text-sm">
                          <div className="flex items-center gap-2.5">
                            <span className="font-mono text-xs font-bold text-slate-400 w-5">
                              #{idx + 1}
                            </span>
                            <span>{queuedPlayer.avatar}</span>
                            <span className="font-semibold">{queuedPlayer.name}</span>
                          </div>
                          <span className="text-xs text-slate-500 dark:text-slate-400">
                            {idx === 0 ? 'Up next' : 'In queue'}
                          </span>
                        </li>
                      );
                    })}
                  </ol>
                )}
              </div>
            )}
          </aside>
        </div>
      )}
    </main>
  );
}
