import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Check,
  Dices,
  Flame,
  Loader2,
  MessageCircleQuestion,
  RefreshCw,
  SkipForward,
  Sparkles,
  Users,
  Wand2,
} from 'lucide-react';
import { TOD_DECKS } from '../../data/prompts';
import { generateAiTod } from '../../lib/aiClient';
import { sfx } from '../../lib/sound';
import type { RoomState, TodCard, TodIntensity } from '../../types';
import { getModeTheme } from '../ThemeHelpers';

interface TruthOrDareGameProps {
  room: RoomState;
  localPlayerId: string;
  onUpdateRoom: (updater: (prev: RoomState) => RoomState) => void;
  onExitToHub: () => void;
}

const WHEEL_COLORS = [
  '#4F46E5', // Indigo
  '#0D9488', // Teal
  '#D97706', // Amber
  '#E11D48', // Rose
  '#7C3AED', // Violet
  '#0284C7', // Sky
  '#059669', // Emerald
  '#EA580C', // Orange
];

const INTENSITY_OPTIONS: Array<{ id: TodIntensity; label: string; desc: string }> = [
  { id: 'chill', label: 'Chill', desc: 'Cozy & warm' },
  { id: 'fun', label: 'Fun', desc: 'Playful & witty' },
  { id: 'bold', label: 'Bold', desc: 'High energy' },
];

export function TruthOrDareGame({
  room,
  onUpdateRoom,
  onExitToHub,
}: TruthOrDareGameProps) {
  const theme = getModeTheme(room.mode);
  const tod = room.tod;
  const [aiLoading, setAiLoading] = useState(false);
  const [aiNotice, setAiNotice] = useState<string | null>(null);
  const spinTimerRef = useRef<number | null>(null);

  // Ensure activePlayerId points to a valid player
  useEffect(() => {
    if (room.players.length === 0) return;
    const valid = room.players.some((p) => p.id === tod.activePlayerId);
    if (!valid) {
      onUpdateRoom((prev) => ({
        ...prev,
        tod: { ...prev.tod, activePlayerId: prev.players[0]?.id ?? null },
      }));
    }
  }, [room.players, tod.activePlayerId, onUpdateRoom]);

  useEffect(() => {
    return () => {
      if (spinTimerRef.current) window.clearTimeout(spinTimerRef.current);
    };
  }, []);

  const activePlayer =
    room.players.find((p) => p.id === tod.activePlayerId) ?? room.players[0];

  const availablePool = useMemo(() => {
    const base = TOD_DECKS[room.mode][tod.intensity];
    const extras = tod.extraCards.filter((c) => c.intensity === tod.intensity);
    return [...extras, ...base];
  }, [room.mode, tod.intensity, tod.extraCards]);

  const drawCard = (kind: 'truth' | 'dare') => {
    const matching = availablePool.filter((c) => c.kind === kind);
    const unused = matching.filter((c) => !tod.usedCardIds.includes(c.id));
    const source = unused.length > 0 ? unused : matching;
    const picked: TodCard = source[Math.floor(Math.random() * source.length)] ?? {
      id: `fallback-${Date.now()}`,
      kind,
      intensity: tod.intensity,
      text:
        kind === 'truth'
          ? 'Share one memorable highlight from this week!'
          : 'Give everyone in the room an enthusiastic high-five.',
    };

    sfx.flip();
    onUpdateRoom((prev) => ({
      ...prev,
      tod: {
        ...prev.tod,
        chosenKind: kind,
        currentCard: picked,
        cardFlipped: true,
        usedCardIds: unused.length > 0 ? [...prev.tod.usedCardIds, picked.id] : [picked.id],
      },
    }));
  };

  const handleSetIntensity = (intensity: TodIntensity) => {
    sfx.click();
    onUpdateRoom((prev) => ({
      ...prev,
      tod: {
        ...prev.tod,
        intensity,
        chosenKind: null,
        currentCard: null,
        cardFlipped: false,
      },
    }));
  };

  const handleSpinWheel = () => {
    if (tod.isSpinning || room.players.length === 0) return;

    const count = room.players.length;
    const targetIdx = Math.floor(Math.random() * count);
    const sliceDeg = 360 / count;
    // Pointer sits at top (0 deg). Center of slice i is (i + 0.5) * sliceDeg.
    // To land slice center at 0 deg, wheel rotation mod 360 should be (360 - center).
    const targetCenter = (targetIdx + 0.5) * sliceDeg;
    const normalizedStop = (360 - targetCenter + 360) % 360;
    const currentMod = ((tod.wheelAngle % 360) + 360) % 360;
    const delta = (normalizedStop - currentMod + 360) % 360;
    const extraSpins = 4 * 360;
    const nextAngle = tod.wheelAngle + extraSpins + delta;

    // Gentle peg tick sounds during spin
    for (let i = 0; i < 10; i++) {
      window.setTimeout(() => sfx.spinTick(), i * 180 + i * i * 10);
    }

    onUpdateRoom((prev) => ({
      ...prev,
      tod: {
        ...prev.tod,
        wheelAngle: nextAngle,
        isSpinning: true,
        cardFlipped: false,
        currentCard: null,
        chosenKind: null,
      },
    }));

    if (spinTimerRef.current) window.clearTimeout(spinTimerRef.current);
    spinTimerRef.current = window.setTimeout(() => {
      sfx.join();
      onUpdateRoom((prev) => ({
        ...prev,
        tod: {
          ...prev.tod,
          isSpinning: false,
          activePlayerId: prev.players[targetIdx]?.id ?? prev.players[0]?.id ?? null,
        },
      }));
    }, 2650);
  };

  const handleSwitchTurn = () => {
    if (room.players.length < 2) return;
    sfx.click();
    const curIdx = room.players.findIndex((p) => p.id === tod.activePlayerId);
    const nextPlayer = room.players[(curIdx + 1) % room.players.length];
    onUpdateRoom((prev) => ({
      ...prev,
      tod: {
        ...prev.tod,
        activePlayerId: nextPlayer.id,
        cardFlipped: false,
        currentCard: null,
        chosenKind: null,
      },
    }));
  };

  const handleCompleteOrSkip = (completed: boolean) => {
    if (completed) {
      sfx.correct();
    } else {
      sfx.click();
    }

    onUpdateRoom((prev) => {
      const curIdx = prev.players.findIndex((p) => p.id === prev.tod.activePlayerId);
      const nextPlayer =
        prev.players.length > 1
          ? prev.players[(curIdx + 1) % prev.players.length]
          : prev.players[0];

      const updatedPlayers =
        completed && prev.tod.activePlayerId
          ? prev.players.map((p) =>
              p.id === prev.tod.activePlayerId ? { ...p, score: p.score + 100 } : p
            )
          : prev.players;

      return {
        ...prev,
        players: updatedPlayers,
        tod: {
          ...prev.tod,
          activePlayerId: prev.mode === 'couples' ? nextPlayer?.id ?? null : prev.tod.activePlayerId,
          cardFlipped: false,
          currentCard: null,
          chosenKind: null,
          completedCount: prev.tod.completedCount + (completed ? 1 : 0),
          turnCounter: prev.tod.turnCounter + 1,
        },
      };
    });
  };

  const handleGenerateAiCards = async () => {
    setAiLoading(true);
    setAiNotice(null);
    sfx.click();
    const res = await generateAiTod(room.mode, tod.intensity, 6);
    setAiLoading(false);
    sfx.correct();

    setAiNotice(
      res.notice || `Added ${res.cards.length} fresh ${tod.intensity} Gemini cards to your deck!`
    );

    const firstCard = res.cards[0] ?? null;
    onUpdateRoom((prev) => ({
      ...prev,
      tod: {
        ...prev.tod,
        extraCards: [...res.cards, ...prev.tod.extraCards],
        currentCard: firstCard,
        chosenKind: firstCard?.kind ?? null,
        cardFlipped: Boolean(firstCard),
      },
    }));
  };

  // Build SVG slice paths for Friends Mode Spinner Wheel
  const wheelSlices = useMemo(() => {
    const count = Math.max(1, room.players.length);
    const radius = 120;
    const cx = 130;
    const cy = 130;

    return room.players.map((p, idx) => {
      const startDeg = (idx * 360) / count - 90;
      const endDeg = ((idx + 1) * 360) / count - 90;
      const midDeg = (startDeg + endDeg) / 2;

      const startRad = (startDeg * Math.PI) / 180;
      const endRad = (endDeg * Math.PI) / 180;
      const midRad = (midDeg * Math.PI) / 180;

      const x1 = cx + radius * Math.cos(startRad);
      const y1 = cy + radius * Math.sin(startRad);
      const x2 = cx + radius * Math.cos(endRad);
      const y2 = cy + radius * Math.sin(endRad);
      const largeArc = endDeg - startDeg > 180 ? 1 : 0;

      const d =
        count === 1
          ? `M ${cx} ${cy - radius} A ${radius} ${radius} 0 1 1 ${cx - 0.01} ${cy - radius} Z`
          : `M ${cx} ${cy} L ${x1} ${y1} A ${radius} ${radius} 0 ${largeArc} 1 ${x2} ${y2} Z`;

      const labelR = count === 1 ? 0 : radius * 0.62;
      const lx = cx + labelR * Math.cos(midRad);
      const ly = cy + labelR * Math.sin(midRad);

      return {
        player: p,
        path: d,
        color: WHEEL_COLORS[idx % WHEEL_COLORS.length],
        lx,
        ly,
      };
    });
  }, [room.players]);

  return (
    <main className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-6 pb-20 space-y-6">
      {/* Header + Intensity Filter */}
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
            Truth or Dare
          </h1>
          <p className="text-sm text-stone-600 dark:text-slate-300 mt-0.5">
            {availablePool.length} cards ready · {tod.completedCount} completed this session
          </p>
        </div>

        {/* Intensity Segmented Selector */}
        <div className={`inline-flex p-1 rounded-xl ${theme.surfaceSubtle}`} role="group" aria-label="Intensity filter">
          {INTENSITY_OPTIONS.map((opt) => {
            const active = tod.intensity === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => handleSetIntensity(opt.id)}
                aria-pressed={active}
                className={`min-h-[40px] px-4 rounded-lg text-xs font-semibold transition-all cursor-pointer whitespace-nowrap ${
                  active
                    ? 'bg-white dark:bg-slate-900 text-stone-900 dark:text-white shadow-xs'
                    : 'text-stone-600 dark:text-slate-400 hover:text-stone-900 dark:hover:text-white'
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Left/Center: 3D Flip Card Stage (7 cols in Friends Mode, 8 cols in Couples Mode) */}
        <section
          className={`${
            room.mode === 'friends' ? 'lg:col-span-7' : 'lg:col-span-8'
          } space-y-5`}
        >
          {/* Spotlight Player Banner */}
          <div className={`rounded-2xl p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3 ${theme.surface}`}>
            <div className="flex items-center gap-3">
              <span className="text-3xl leading-none">{activePlayer?.avatar}</span>
              <div>
                <div className="text-xs font-medium text-stone-500 dark:text-slate-400">
                  In the Spotlight
                </div>
                <div className="font-display text-xl font-extrabold">
                  {activePlayer?.name ?? 'Player'}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2">
              {room.players.length > 1 && (
                <button
                  type="button"
                  onClick={handleSwitchTurn}
                  className={`min-h-[40px] px-3.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${theme.secondaryBtn}`}
                >
                  <Users className="w-3.5 h-3.5" />
                  <span>Switch Player</span>
                </button>
              )}
              <button
                type="button"
                onClick={handleGenerateAiCards}
                disabled={aiLoading}
                className={`min-h-[40px] px-3.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap disabled:opacity-60 ${theme.primaryBtn}`}
              >
                {aiLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Wand2 className="w-3.5 h-3.5" />}
                <span>AI Cards</span>
              </button>
            </div>
          </div>

          {aiNotice && (
            <p className="text-xs font-medium text-stone-600 dark:text-slate-300">{aiNotice}</p>
          )}

          {/* 3D Animated Card Flip Stage */}
          <div className="perspective-1000 w-full">
            <div
              className={`relative w-full min-h-[300px] sm:min-h-[330px] transition-transform duration-500 preserve-3d ${
                tod.cardFlipped ? 'rotate-y-180' : ''
              }`}
            >
              {/* Front Face: Choose Truth or Dare */}
              <div
                className={`absolute inset-0 backface-hidden rounded-3xl p-6 sm:p-8 flex flex-col justify-between ${theme.surface}`}
              >
                <div className="flex items-center justify-between text-xs font-semibold text-stone-500 dark:text-slate-400">
                  <span>{theme.label} · {tod.intensity.charAt(0).toUpperCase() + tod.intensity.slice(1)} Deck</span>
                  <span>+100 pts on completion</span>
                </div>

                <div className="text-center space-y-2 py-4">
                  <h2 className="font-display text-2xl sm:text-3xl font-extrabold [text-wrap:balance]">
                    {activePlayer?.name}, choose your fate
                  </h2>
                  <p className="text-sm text-stone-600 dark:text-slate-300">
                    Tap Truth or Dare below to flip your card.
                  </p>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <button
                    type="button"
                    disabled={tod.isSpinning}
                    onClick={() => drawCard('truth')}
                    className="min-h-[58px] px-4 rounded-2xl bg-violet-600 hover:bg-violet-700 active:scale-[0.98] text-white font-display font-bold text-lg flex items-center justify-center gap-2 transition-all cursor-pointer disabled:opacity-50"
                  >
                    <MessageCircleQuestion className="w-5 h-5" />
                    <span>Truth</span>
                  </button>
                  <button
                    type="button"
                    disabled={tod.isSpinning}
                    onClick={() => drawCard('dare')}
                    className={`min-h-[58px] px-4 rounded-2xl font-display font-bold text-lg flex items-center justify-center gap-2 transition-all cursor-pointer disabled:opacity-50 ${
                      room.mode === 'couples'
                        ? 'bg-rose-600 hover:bg-rose-700 text-white active:scale-[0.98]'
                        : 'bg-amber-500 hover:bg-amber-600 text-slate-950 active:scale-[0.98]'
                    }`}
                  >
                    <Flame className="w-5 h-5" />
                    <span>Dare</span>
                  </button>
                </div>
              </div>

              {/* Back Face: Revealed Card */}
              <div
                className={`absolute inset-0 backface-hidden rotate-y-180 rounded-3xl p-6 sm:p-8 flex flex-col justify-between ${
                  tod.currentCard?.kind === 'dare'
                    ? room.mode === 'couples'
                      ? 'bg-rose-600 text-white shadow-lg shadow-rose-600/20'
                      : 'bg-amber-500 text-slate-950 shadow-lg shadow-amber-500/20'
                    : 'bg-violet-700 text-white shadow-lg shadow-violet-700/20'
                }`}
              >
                <div className="flex items-center justify-between text-xs font-bold opacity-90">
                  <span className="flex items-center gap-1.5">
                    {tod.currentCard?.kind === 'dare' ? (
                      <Flame className="w-4 h-4" />
                    ) : (
                      <MessageCircleQuestion className="w-4 h-4" />
                    )}
                    {tod.currentCard?.kind === 'dare' ? 'Dare' : 'Truth'} ·{' '}
                    {tod.intensity.charAt(0).toUpperCase() + tod.intensity.slice(1)}
                  </span>
                  {tod.currentCard?.isAi && (
                    <span className="inline-flex items-center gap-1">
                      <Sparkles className="w-3.5 h-3.5" />
                      AI Card
                    </span>
                  )}
                </div>

                <p className="font-display text-2xl sm:text-3xl font-extrabold leading-snug text-center py-4 [text-wrap:balance]">
                  {tod.currentCard?.text}
                </p>

                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => handleCompleteOrSkip(true)}
                    className="col-span-2 min-h-[48px] px-4 rounded-xl bg-white/95 hover:bg-white text-stone-900 font-semibold text-sm flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Check className="w-4 h-4 text-emerald-600" />
                    <span>Completed (+100 pts)</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleCompleteOrSkip(false)}
                    className="min-h-[48px] px-3 rounded-xl bg-black/20 hover:bg-black/30 text-current font-semibold text-xs flex items-center justify-center gap-1 cursor-pointer"
                  >
                    <SkipForward className="w-3.5 h-3.5" />
                    <span>Skip</span>
                  </button>
                </div>
              </div>
            </div>
          </div>

          {tod.cardFlipped && tod.chosenKind && (
            <div className="flex justify-center">
              <button
                type="button"
                onClick={() => drawCard(tod.chosenKind!)}
                className={`min-h-[42px] px-4 rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer ${theme.secondaryBtn}`}
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Draw a Different {tod.chosenKind === 'dare' ? 'Dare' : 'Truth'}</span>
              </button>
            </div>
          )}
        </section>

        {/* Right Side: Spin-to-Pick Wheel (Friends Mode) or Intensity Guide (Couples Mode) */}
        <aside className={`${room.mode === 'friends' ? 'lg:col-span-5' : 'lg:col-span-4'} space-y-4`}>
          {room.mode === 'friends' ? (
            <div className={`rounded-3xl p-6 space-y-5 text-center ${theme.surface}`}>
              <div className="space-y-1">
                <h2 className="font-display text-lg font-bold">Spin to Pick Player</h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Spin the wheel to choose who takes the next Truth or Dare!
                </p>
              </div>

              {/* Wheel SVG */}
              <div className="relative w-[260px] h-[260px] mx-auto">
                {/* Top Pointer */}
                <div
                  aria-hidden="true"
                  className="absolute top-0 left-1/2 -translate-x-1/2 -translate-y-1.5 z-10 w-0 h-0 border-l-[10px] border-l-transparent border-r-[10px] border-r-transparent border-t-[18px] border-t-slate-900 dark:border-t-white drop-shadow-sm"
                />

                <svg
                  viewBox="0 0 260 260"
                  className="w-full h-full drop-shadow-sm"
                  style={{
                    transform: `rotate(${tod.wheelAngle}deg)`,
                    transition: 'transform 2.6s cubic-bezier(0.16, 1, 0.3, 1)',
                  }}
                >
                  {wheelSlices.map((s) => (
                    <g key={s.player.id}>
                      <path d={s.path} fill={s.color} stroke="#FFFFFF" strokeWidth="2" />
                      <text
                        x={s.lx}
                        y={s.ly}
                        textAnchor="middle"
                        dominantBaseline="central"
                        fontSize="20"
                      >
                        {s.player.avatar}
                      </text>
                      <text
                        x={s.lx}
                        y={s.ly + 20}
                        textAnchor="middle"
                        dominantBaseline="central"
                        fill="#FFFFFF"
                        fontSize="10"
                        fontWeight="700"
                      >
                        {s.player.name.slice(0, 8)}
                      </text>
                    </g>
                  ))}
                  <circle cx="130" cy="130" r="18" fill="#FFFFFF" stroke="#1E293B" strokeWidth="3" />
                </svg>
              </div>

              <button
                type="button"
                disabled={tod.isSpinning}
                onClick={handleSpinWheel}
                className={`w-full min-h-[48px] rounded-xl text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60 ${theme.primaryBtn}`}
              >
                <Dices className="w-4 h-4" />
                <span>{tod.isSpinning ? 'Spinning...' : 'Spin Wheel'}</span>
              </button>
            </div>
          ) : (
            <div className={`rounded-3xl p-6 space-y-4 ${theme.surface}`}>
              <h2 className="font-display text-lg font-bold">Date-Night Decks</h2>
              <div className="space-y-3 text-sm text-stone-600 dark:text-slate-300">
                {INTENSITY_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => handleSetIntensity(opt.id)}
                    className={`w-full text-left p-3.5 rounded-xl transition-all cursor-pointer ${
                      tod.intensity === opt.id
                        ? `${theme.accentSoftBg} ${theme.accentBorder} border`
                        : 'bg-stone-50 dark:bg-slate-900/50 hover:bg-stone-100 dark:hover:bg-slate-800/60'
                    }`}
                  >
                    <div className="font-bold text-stone-900 dark:text-white">{opt.label}</div>
                    <div className="text-xs text-stone-500 dark:text-slate-400">{opt.desc}</div>
                  </button>
                ))}
              </div>
            </div>
          )}
        </aside>
      </div>
    </main>
  );
}
