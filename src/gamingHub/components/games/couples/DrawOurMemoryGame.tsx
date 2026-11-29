import { useRef, useState } from 'react';
import { Check, Eraser, Palette, Undo2 } from 'lucide-react';
import { getModeTheme } from '../../../../components/ThemeHelpers';
import { sfx } from '../../../../lib/sound';
import { DRAW_OUR_MEMORY_PROMPTS } from '../../../data/couplesPrompts';
import { applyVerifiedPointDeltas, isGuessMatch } from '../../../engine/scoring';
import type { HubGameComponentProps } from '../../../types';
import { HubTimerBar, PassPlayGate } from '../../PassPlayGate';

interface Stroke {
  color: string;
  points: number[]; // flattened [x0, y0, x1, y1, ...] in 0..400 x 0..260 SVG coords
}

interface DrawPayload {
  roundIndex: number;
  phase: 'draw' | 'guess' | 'reveal';
  promptText: string;
  strokes: Stroke[];
  startedAt: number | null;
  guess: string;
  matched: boolean;
  solvedCount: number;
  passReady: boolean;
}

const TOTAL_ROUNDS = 4;
const DRAW_SECONDS = 45;
const COLORS = ['#E11D48', '#4F46E5', '#0D9488', '#D97706', '#1C1917'];

function readPayload(raw: Record<string, unknown>): DrawPayload {
  return {
    roundIndex: Number(raw.roundIndex) || 0,
    phase: raw.phase === 'guess' || raw.phase === 'reveal' ? raw.phase : 'draw',
    promptText:
      typeof raw.promptText === 'string' && raw.promptText
        ? raw.promptText
        : DRAW_OUR_MEMORY_PROMPTS[0],
    strokes: Array.isArray(raw.strokes) ? (raw.strokes as Stroke[]) : [],
    startedAt: typeof raw.startedAt === 'number' ? raw.startedAt : null,
    guess: String(raw.guess || ''),
    matched: Boolean(raw.matched),
    solvedCount: Number(raw.solvedCount) || 0,
    passReady: Boolean(raw.passReady),
  };
}

function strokeToPath(points: number[]): string {
  if (points.length < 2) return '';
  let d = `M ${points[0]} ${points[1]}`;
  for (let i = 2; i < points.length; i += 2) {
    d += ` L ${points[i]} ${points[i + 1]}`;
  }
  return d;
}

export function DrawOurMemoryGame({
  session,
  localPlayerId,
  onUpdateSession,
  onFinishGame,
}: HubGameComponentProps) {
  const theme = getModeTheme('couples');
  const state = readPayload(session.payload);
  const [brushColor, setBrushColor] = useState(COLORS[0]);
  const [activeStroke, setActiveStroke] = useState<Stroke | null>(null);
  const [guessInput, setGuessInput] = useState('');
  const svgRef = useRef<SVGSVGElement | null>(null);

  const isPassPlay = session.playMode === 'passplay';
  const artist = session.players[state.roundIndex % session.players.length];
  const guesser = session.players[(state.roundIndex + 1) % session.players.length] ?? artist;
  const canDraw = (isPassPlay || localPlayerId === artist.id) && state.phase === 'draw';
  const canGuess = (isPassPlay && state.phase === 'guess') || (!isPassPlay && localPlayerId === guesser.id && state.phase !== 'reveal');

  const getSvgCoords = (e: React.PointerEvent<SVGSVGElement>): [number, number] | null => {
    const svg = svgRef.current;
    if (!svg) return null;
    const rect = svg.getBoundingClientRect();
    const x = Math.round(((e.clientX - rect.left) / Math.max(1, rect.width)) * 400);
    const y = Math.round(((e.clientY - rect.top) / Math.max(1, rect.height)) * 260);
    return [Math.max(0, Math.min(400, x)), Math.max(0, Math.min(260, y))];
  };

  const handlePointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!canDraw) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const pt = getSvgCoords(e);
    if (!pt) return;
    setActiveStroke({ color: brushColor, points: [pt[0], pt[1]] });
    if (!state.startedAt) {
      onUpdateSession((prev) => ({
        ...prev,
        payload: { ...readPayload(prev.payload), startedAt: Date.now() },
      }));
    }
  };

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!activeStroke || !canDraw) return;
    const pt = getSvgCoords(e);
    if (!pt) return;
    setActiveStroke((curr) => {
      if (!curr) return null;
      const len = curr.points.length;
      const lastX = curr.points[len - 2];
      const lastY = curr.points[len - 1];
      if (Math.hypot(pt[0] - lastX, pt[1] - lastY) < 4) return curr;
      return { ...curr, points: [...curr.points.slice(-160), pt[0], pt[1]] };
    });
  };

  const commitStroke = () => {
    if (!activeStroke) return;
    const finished = activeStroke;
    setActiveStroke(null);
    onUpdateSession((prev) => {
      const cur = readPayload(prev.payload);
      return {
        ...prev,
        payload: {
          ...cur,
          strokes: [...cur.strokes.slice(-34), finished],
          startedAt: cur.startedAt ?? Date.now(),
        },
      };
    });
  };

  const handleUndo = () => {
    sfx.click();
    onUpdateSession((prev) => {
      const cur = readPayload(prev.payload);
      return {
        ...prev,
        payload: { ...cur, strokes: cur.strokes.slice(0, -1) },
      };
    });
  };

  const handleClear = () => {
    sfx.click();
    onUpdateSession((prev) => ({
      ...prev,
      payload: { ...readPayload(prev.payload), strokes: [] },
    }));
  };

  const finishDrawing = () => {
    sfx.click();
    onUpdateSession((prev) => ({
      ...prev,
      payload: { ...readPayload(prev.payload), phase: 'guess', passReady: true },
    }));
  };

  const submitGuess = (e: React.FormEvent) => {
    e.preventDefault();
    if (!guessInput.trim()) return;
    const cleaned = guessInput.trim().slice(0, 100);
    setGuessInput('');
    const matched = isGuessMatch(cleaned, state.promptText);
    if (matched) sfx.win();
    else sfx.click();

    onUpdateSession((prev) => {
      const cur = readPayload(prev.payload);
      const deltas: Record<string, number> = matched
        ? { [artist.id]: 120, [guesser.id]: 150 }
        : { [artist.id]: 30, [guesser.id]: 30 };
      return {
        ...prev,
        players: applyVerifiedPointDeltas(prev.players, deltas),
        payload: {
          ...cur,
          phase: 'reveal',
          guess: cleaned,
          matched,
          solvedCount: cur.solvedCount + (matched ? 1 : 0),
        },
      };
    });
  };

  const creditCloseGuess = () => {
    if (state.matched) return;
    sfx.win();
    onUpdateSession((prev) => {
      const cur = readPayload(prev.payload);
      if (cur.matched) return prev;
      return {
        ...prev,
        players: applyVerifiedPointDeltas(prev.players, {
          [artist.id]: 90,
          [guesser.id]: 110,
        }),
        payload: { ...cur, matched: true, solvedCount: cur.solvedCount + 1 },
      };
    });
  };

  const nextRound = () => {
    sfx.click();
    if (state.roundIndex + 1 >= TOTAL_ROUNDS) {
      const pct = Math.round((state.solvedCount / TOTAL_ROUNDS) * 100);
      onFinishGame(
        {
          headline: pct >= 75 ? 'Gallery-Worthy Duo!' : 'Masterpiece Memories!',
          subheadline: `${state.solvedCount} of ${TOTAL_ROUNDS} drawn memories were guessed right.`,
          compatibilityPercent: Math.max(45, pct),
          highlights: [
            `Guessed ${state.solvedCount}/${TOTAL_ROUNDS} sketched memories.`,
            'Every stroke synced cleanly across the canvas.',
          ],
        },
        session.players
      );
      return;
    }

    const nextIdx = state.roundIndex + 1;
    onUpdateSession((prev) => ({
      ...prev,
      round: nextIdx,
      payload: {
        ...readPayload(prev.payload),
        roundIndex: nextIdx,
        phase: 'draw',
        promptText: DRAW_OUR_MEMORY_PROMPTS[nextIdx % DRAW_OUR_MEMORY_PROMPTS.length],
        strokes: [],
        startedAt: null,
        guess: '',
        matched: false,
        passReady: false,
      },
    }));
  };

  if (isPassPlay && state.phase === 'draw' && !state.passReady) {
    return (
      <PassPlayGate
        player={artist}
        category="couples"
        subtitle={`Round ${state.roundIndex + 1}/${TOTAL_ROUNDS} · You are the Artist! View your secret memory prompt and sketch it.`}
        onReady={() =>
          onUpdateSession((prev) => ({
            ...prev,
            payload: { ...readPayload(prev.payload), passReady: true, startedAt: Date.now() },
          }))
        }
      />
    );
  }

  return (
    <div className="max-w-2xl mx-auto space-y-5">
      <div className="flex items-center justify-between text-xs font-semibold text-stone-500 dark:text-slate-400">
        <span>Round {state.roundIndex + 1} of {TOTAL_ROUNDS}</span>
        <span className={theme.accentText}>
          Artist: {artist.avatar} {artist.name} · Guesser: {guesser.avatar} {guesser.name}
        </span>
      </div>

      <div className={`rounded-3xl p-5 sm:p-6 space-y-4 ${theme.surface}`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Palette className={`w-5 h-5 ${theme.accentText}`} />
            <h2 className="font-display text-lg sm:text-xl font-extrabold text-stone-900 dark:text-white">
              {canDraw || state.phase === 'reveal'
                ? `Prompt: ${state.promptText}`
                : `Guess what ${artist.name} is drawing!`}
            </h2>
          </div>
        </div>

        {state.phase === 'draw' && (
          <HubTimerBar
            totalSeconds={DRAW_SECONDS}
            startedAt={state.startedAt}
            running={Boolean(state.startedAt)}
            category="couples"
            onExpire={canDraw ? finishDrawing : undefined}
          />
        )}

        {/* Interactive Synced SVG Canvas */}
        <div className="rounded-2xl border-2 border-rose-200/80 dark:border-rose-900/50 bg-white overflow-hidden touch-none select-none">
          <svg
            ref={svgRef}
            viewBox="0 0 400 260"
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={commitStroke}
            onPointerCancel={commitStroke}
            className={`w-full aspect-[400/260] block ${canDraw ? 'cursor-crosshair' : ''}`}
          >
            {state.strokes.map((st, idx) => (
              <path
                key={idx}
                d={strokeToPath(st.points)}
                fill="none"
                stroke={st.color}
                strokeWidth="4.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            ))}
            {activeStroke && (
              <path
                d={strokeToPath(activeStroke.points)}
                fill="none"
                stroke={activeStroke.color}
                strokeWidth="4.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            )}
          </svg>
        </div>

        {/* Artist Tools */}
        {canDraw && (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              {COLORS.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setBrushColor(c)}
                  aria-label={`Select color ${c}`}
                  className={`w-8 h-8 rounded-full cursor-pointer transition-transform ${
                    brushColor === c ? 'ring-2 ring-offset-2 ring-rose-500 scale-110' : ''
                  }`}
                  style={{ backgroundColor: c }}
                />
              ))}
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleUndo}
                className={`min-h-[38px] px-3 rounded-xl text-xs font-semibold flex items-center gap-1 cursor-pointer ${theme.secondaryBtn}`}
              >
                <Undo2 className="w-3.5 h-3.5" />
                <span>Undo</span>
              </button>
              <button
                type="button"
                onClick={handleClear}
                className={`min-h-[38px] px-3 rounded-xl text-xs font-semibold flex items-center gap-1 cursor-pointer ${theme.secondaryBtn}`}
              >
                <Eraser className="w-3.5 h-3.5" />
                <span>Clear</span>
              </button>
              <button
                type="button"
                onClick={finishDrawing}
                className={`min-h-[38px] px-4 rounded-xl text-xs font-semibold cursor-pointer ${theme.primaryBtn}`}
              >
                Done Drawing →
              </button>
            </div>
          </div>
        )}

        {/* Guesser Input */}
        {canGuess && (
          <form onSubmit={submitGuess} className="flex flex-col sm:flex-row gap-2.5">
            <input
              type="text"
              required
              maxLength={100}
              value={guessInput}
              onChange={(e) => setGuessInput(e.target.value)}
              placeholder={`What memory did ${artist.name} draw?`}
              className="flex-1 min-h-[46px] px-4 rounded-xl text-sm bg-stone-50 dark:bg-slate-950/60 border border-stone-200 dark:border-slate-700 dark:text-white"
            />
            <button
              type="submit"
              className={`min-h-[46px] px-5 rounded-xl font-semibold text-sm cursor-pointer shrink-0 ${theme.primaryBtn}`}
            >
              Submit Guess
            </button>
          </form>
        )}

        {state.phase === 'reveal' && (
          <div className="space-y-4">
            <div className="rounded-2xl p-4 bg-rose-50/80 dark:bg-rose-950/30 border border-rose-200/70 dark:border-rose-900/50 flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="text-sm font-bold text-stone-900 dark:text-white">
                  {state.matched ? 'Spot-on Guess! (+150 / +120 pts)' : `Guessed: “${state.guess}”`}
                </div>
                <div className="text-xs text-stone-600 dark:text-slate-300">
                  Actual memory: <strong>{state.promptText}</strong>
                </div>
              </div>
              {!state.matched && (isPassPlay || localPlayerId === artist.id) && (
                <button
                  type="button"
                  onClick={creditCloseGuess}
                  className={`min-h-[36px] px-3 rounded-lg text-xs font-semibold flex items-center gap-1 cursor-pointer ${theme.secondaryBtn}`}
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>Close Enough! Award Points</span>
                </button>
              )}
            </div>
            <button
              type="button"
              onClick={nextRound}
              className={`w-full min-h-[48px] rounded-xl font-semibold text-sm cursor-pointer ${theme.primaryBtn}`}
            >
              {state.roundIndex + 1 >= TOTAL_ROUNDS ? 'See Gallery Results' : 'Next Sketch Round →'}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
