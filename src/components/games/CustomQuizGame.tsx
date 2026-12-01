import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowLeftRight,
  Check,
  CheckCircle2,
  Clock,
  Edit3,
  Eye,
  Flame,
  Heart,
  Loader2,
  Play,
  Plus,
  RotateCcw,
  Trash2,
  Trophy,
  Wand2,
} from 'lucide-react';
import { generateAiQuiz } from '../../lib/aiClient';
import { sfx } from '../../lib/sound';
import type { Player, QuizQuestion, RoomState } from '../../types';
import { getModeTheme } from '../ThemeHelpers';

interface CustomQuizGameProps {
  room: RoomState;
  localPlayerId: string;
  onUpdateRoom: (updater: (prev: RoomState) => RoomState) => void;
  onExitToHub: () => void;
}

const OPTION_LABELS = ['A', 'B', 'C', 'D'];

function resolveQuizRoles(players: Player[], quizMasterId?: string) {
  const resolvedMasterId =
    quizMasterId && players.some((p) => p.id === quizMasterId)
      ? quizMasterId
      : players.find((p) => p.isHost)?.id ?? players[0]?.id ?? '';
  const quizMaster = players.find((p) => p.id === resolvedMasterId) ?? players[0] ?? null;
  const otherPlayers = players.filter((p) => p.id !== resolvedMasterId);
  const hasSeparateQuizMaster = otherPlayers.length > 0;
  const answerers = hasSeparateQuizMaster ? otherPlayers : players;
  return { resolvedMasterId, quizMaster, answerers, hasSeparateQuizMaster };
}

export function CustomQuizGame({
  room,
  localPlayerId,
  onUpdateRoom,
  onExitToHub,
}: CustomQuizGameProps) {
  const theme = getModeTheme(room.mode);
  const quiz = room.quiz;
  const isPassPlay = room.connectionMode === 'passplay';

  const [aiTopic, setAiTopic] = useState('');
  const [aiLoading, setAiLoading] = useState(false);
  const [aiNotice, setAiNotice] = useState<string | null>(null);
  const [secondsLeft, setSecondsLeft] = useState<number>(quiz.timerSeconds);
  const lastTickRef = useRef<number>(-1);

  const { resolvedMasterId, quizMaster, answerers, hasSeparateQuizMaster } = useMemo(
    () => resolveQuizRoles(room.players, quiz.quizMasterId),
    [room.players, quiz.quizMasterId]
  );

  const isLocalQuizMaster = !isPassPlay && hasSeparateQuizMaster && localPlayerId === resolvedMasterId;
  const isLocalWaitingForSetup =
    !isPassPlay && hasSeparateQuizMaster && localPlayerId !== resolvedMasterId;

  const currentQuestion = quiz.questions[quiz.currentIndex];
  const activePassPlayer = isPassPlay
    ? answerers[quiz.passPlayTurnIndex] ?? answerers[0]
    : null;
  const actingPlayerId = isPassPlay ? activePassPlayer?.id ?? localPlayerId : localPlayerId;
  const actingPlayer = room.players.find((p) => p.id === actingPlayerId) ?? answerers[0] ?? room.players[0];

  // Live countdown timer during 'playing' phase
  useEffect(() => {
    if (quiz.phase !== 'playing') return;
    if (isPassPlay && !quiz.passPlayReady) {
      setSecondsLeft(quiz.timerSeconds);
      return;
    }

    const updateTimer = () => {
      const elapsed = (Date.now() - quiz.questionStartedAt) / 1000;
      const remaining = Math.max(0, quiz.timerSeconds - elapsed);
      setSecondsLeft(remaining);

      const whole = Math.ceil(remaining);
      if (whole <= 5 && whole > 0 && whole !== lastTickRef.current) {
        lastTickRef.current = whole;
        sfx.tick();
      }

      if (remaining <= 0) {
        if (isPassPlay) {
          handleLockAnswer(-1, 0);
        } else {
          // Reveal when timer expires
          revealQuestionRound();
        }
      }
    };

    updateTimer();
    const id = window.setInterval(updateTimer, 150);
    return () => window.clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [quiz.phase, quiz.questionStartedAt, quiz.timerSeconds, quiz.passPlayReady, quiz.passPlayTurnIndex, isPassPlay]);

  // Auto-reveal in multi-device when all answering players have locked in
  useEffect(() => {
    if (quiz.phase !== 'playing' || isPassPlay) return;
    const answeredCount = answerers.filter((p) => quiz.answers[p.id] !== undefined).length;
    if (answerers.length > 0 && answeredCount >= answerers.length) {
      const t = window.setTimeout(() => revealQuestionRound(), 450);
      return () => window.clearTimeout(t);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [quiz.answers, quiz.phase, answerers, isPassPlay]);

  // --- Setup Studio Actions ---
  const setQuizMaster = (playerId: string) => {
    sfx.click();
    onUpdateRoom((prev) => ({
      ...prev,
      quiz: { ...prev.quiz, quizMasterId: playerId },
    }));
  };

  const updateQuizTitle = (title: string) => {
    onUpdateRoom((prev) => ({
      ...prev,
      quiz: { ...prev.quiz, title },
    }));
  };

  const updateTimer = (timerSeconds: 10 | 20 | 30) => {
    sfx.click();
    onUpdateRoom((prev) => ({
      ...prev,
      quiz: { ...prev.quiz, timerSeconds },
    }));
  };

  const addQuestion = () => {
    sfx.click();
    const newQ: QuizQuestion = {
      id: `q-${Date.now()}`,
      prompt: '',
      options: ['', '', '', ''],
      correctIndex: 0,
    };
    onUpdateRoom((prev) => ({
      ...prev,
      quiz: { ...prev.quiz, questions: [...prev.quiz.questions, newQ] },
    }));
  };

  const updateQuestion = (qId: string, patch: Partial<QuizQuestion>) => {
    onUpdateRoom((prev) => ({
      ...prev,
      quiz: {
        ...prev.quiz,
        questions: prev.quiz.questions.map((q) => (q.id === qId ? { ...q, ...patch } : q)),
      },
    }));
  };

  const updateOption = (qId: string, optIdx: number, value: string) => {
    onUpdateRoom((prev) => ({
      ...prev,
      quiz: {
        ...prev.quiz,
        questions: prev.quiz.questions.map((q) => {
          if (q.id !== qId) return q;
          const nextOpts = [...q.options] as [string, string, string, string];
          nextOpts[optIdx] = value;
          return { ...q, options: nextOpts };
        }),
      },
    }));
  };

  const deleteQuestion = (qId: string) => {
    sfx.click();
    onUpdateRoom((prev) => ({
      ...prev,
      quiz: {
        ...prev.quiz,
        questions: prev.quiz.questions.filter((q) => q.id !== qId),
      },
    }));
  };

  const handleGenerateAi = async () => {
    setAiLoading(true);
    setAiNotice(null);
    sfx.click();
    const result = await generateAiQuiz(
      room.mode,
      aiTopic,
      room.players.map((p) => p.name),
      5
    );
    setAiLoading(false);
    sfx.correct();
    if (result.notice) {
      setAiNotice(result.notice);
    } else {
      setAiNotice(`Generated ${result.questions.length} fresh AI questions — edit anything before launching!`);
    }
    onUpdateRoom((prev) => ({
      ...prev,
      quiz: {
        ...prev.quiz,
        title: result.title,
        questions: result.questions,
      },
    }));
  };

  const validQuestions = useMemo(
    () =>
      quiz.questions.filter(
        (q) => q.prompt.trim().length > 0 && q.options.every((o) => o.trim().length > 0)
      ),
    [quiz.questions]
  );

  const launchQuiz = () => {
    if (validQuestions.length === 0) return;
    sfx.join();
    lastTickRef.current = -1;
    onUpdateRoom((prev) => {
      const { resolvedMasterId: masterId } = resolveQuizRoles(prev.players, prev.quiz.quizMasterId);
      return {
        ...prev,
        quiz: {
          ...prev.quiz,
          quizMasterId: masterId,
          questions: validQuestions,
          phase: 'playing',
          currentIndex: 0,
          questionStartedAt: Date.now(),
          answers: {},
          streaks: {},
          roundPoints: {},
          totalGamePoints: {},
          correctCounts: {},
          passPlayTurnIndex: 0,
          passPlayReady: false,
          scoreCommitted: false,
        },
      };
    });
  };

  // --- Gameplay Actions ---
  const computeRevealState = (prev: RoomState, latestAnswers: RoomState['quiz']['answers']): RoomState => {
    const q = prev.quiz.questions[prev.quiz.currentIndex];
    if (!q) return prev;

    const { answerers: prevAnswerers } = resolveQuizRoles(prev.players, prev.quiz.quizMasterId);
    const nextStreaks = { ...prev.quiz.streaks };
    const roundPoints: Record<string, number> = {};
    const totalGamePoints = { ...prev.quiz.totalGamePoints };
    const correctCounts = { ...prev.quiz.correctCounts };

    for (const p of prevAnswerers) {
      const ans = latestAnswers[p.id];
      const isCorrect = ans && ans.choiceIndex === q.correctIndex;
      if (isCorrect) {
        const streak = (nextStreaks[p.id] || 0) + 1;
        nextStreaks[p.id] = streak;
        const speedBonus = Math.round((ans.timeLeft / prev.quiz.timerSeconds) * 50);
        const streakBonus = streak > 1 ? (streak - 1) * 25 : 0;
        const earned = 100 + speedBonus + streakBonus;
        roundPoints[p.id] = earned;
        totalGamePoints[p.id] = (totalGamePoints[p.id] || 0) + earned;
        correctCounts[p.id] = (correctCounts[p.id] || 0) + 1;
      } else {
        nextStreaks[p.id] = 0;
        roundPoints[p.id] = 0;
      }
    }

    return {
      ...prev,
      quiz: {
        ...prev.quiz,
        phase: 'reveal',
        answers: latestAnswers,
        streaks: nextStreaks,
        roundPoints,
        totalGamePoints,
        correctCounts,
      },
    };
  };

  const revealQuestionRound = () => {
    onUpdateRoom((prev) => {
      if (prev.quiz.phase !== 'playing') return prev;
      return computeRevealState(prev, prev.quiz.answers);
    });
  };

  const handleLockAnswer = (choiceIndex: number, remainingSeconds = secondsLeft) => {
    const q = currentQuestion;
    if (!q) return;
    if (isLocalQuizMaster) return;

    if (choiceIndex === q.correctIndex) {
      sfx.correct();
    } else {
      sfx.click();
    }

    onUpdateRoom((prev) => {
      if (prev.quiz.phase !== 'playing') return prev;
      const { answerers: prevAnswerers } = resolveQuizRoles(prev.players, prev.quiz.quizMasterId);
      const nextAnswers = {
        ...prev.quiz.answers,
        [actingPlayerId]: {
          choiceIndex,
          timeLeft: Math.max(0, remainingSeconds),
        },
      };

      if (prev.connectionMode === 'passplay') {
        const nextTurn = prev.quiz.passPlayTurnIndex + 1;
        if (nextTurn < prevAnswerers.length) {
          return {
            ...prev,
            quiz: {
              ...prev.quiz,
              answers: nextAnswers,
              passPlayTurnIndex: nextTurn,
              passPlayReady: false,
            },
          };
        }
        return computeRevealState(prev, nextAnswers);
      }

      return {
        ...prev,
        quiz: {
          ...prev.quiz,
          answers: nextAnswers,
        },
      };
    });
  };

  const handleNextQuestion = () => {
    sfx.click();
    lastTickRef.current = -1;
    onUpdateRoom((prev) => {
      const { answerers: prevAnswerers } = resolveQuizRoles(prev.players, prev.quiz.quizMasterId);
      const nextIdx = prev.quiz.currentIndex + 1;
      if (nextIdx < prev.quiz.questions.length) {
        return {
          ...prev,
          quiz: {
            ...prev.quiz,
            phase: 'playing',
            currentIndex: nextIdx,
            questionStartedAt: Date.now(),
            answers: {},
            roundPoints: {},
            passPlayTurnIndex: 0,
            // In 2P Pass & Play (1 answerer), keep them right in the flow after Q1 handover
            passPlayReady: prev.connectionMode === 'passplay' && prevAnswerers.length === 1,
          },
        };
      }

      // Final Results — score & compatibility are calculated strictly from the answering player(s)!
      sfx.win();
      const totalPossibleAnswers = prev.quiz.questions.length * Math.max(1, prevAnswerers.length);
      const totalCorrect = prevAnswerers.reduce(
        (sum, p) => sum + (prev.quiz.correctCounts[p.id] || 0),
        0
      );
      const quizCompat = Math.round((totalCorrect / Math.max(1, totalPossibleAnswers)) * 100);
      const blendedCompat =
        prev.compatibilitySamples === 0
          ? quizCompat
          : Math.round(
              (prev.compatibilityScore * prev.compatibilitySamples + quizCompat) /
                (prev.compatibilitySamples + 1)
            );

      const updatedPlayers = prev.quiz.scoreCommitted
        ? prev.players
        : prev.players.map((p) => ({
            ...p,
            score: p.score + (prev.quiz.totalGamePoints[p.id] || 0),
          }));

      return {
        ...prev,
        players: updatedPlayers,
        compatibilityScore: prev.mode === 'couples' ? blendedCompat : prev.compatibilityScore,
        compatibilitySamples: prev.mode === 'couples' ? prev.compatibilitySamples + 1 : prev.compatibilitySamples,
        quiz: {
          ...prev.quiz,
          phase: 'results',
          scoreCommitted: true,
        },
      };
    });
  };

  const handleBackToStudio = () => {
    sfx.click();
    onUpdateRoom((prev) => ({
      ...prev,
      quiz: {
        ...prev.quiz,
        phase: 'setup',
        currentIndex: 0,
        answers: {},
        streaks: {},
        roundPoints: {},
        totalGamePoints: {},
        correctCounts: {},
        passPlayTurnIndex: 0,
        passPlayReady: false,
        scoreCommitted: false,
      },
    }));
  };

  const handleSwapRolesAndEdit = () => {
    sfx.click();
    onUpdateRoom((prev) => {
      const { resolvedMasterId: currentMaster } = resolveQuizRoles(
        prev.players,
        prev.quiz.quizMasterId
      );
      const currIdx = prev.players.findIndex((p) => p.id === currentMaster);
      const nextMaster =
        prev.players.length > 1
          ? prev.players[(currIdx + 1) % prev.players.length]
          : prev.players[0];

      return {
        ...prev,
        quiz: {
          ...prev.quiz,
          quizMasterId: nextMaster?.id ?? currentMaster,
          phase: 'setup',
          currentIndex: 0,
          answers: {},
          streaks: {},
          roundPoints: {},
          totalGamePoints: {},
          correctCounts: {},
          passPlayTurnIndex: 0,
          passPlayReady: false,
          scoreCommitted: false,
        },
      };
    });
  };

  // ==================== PHASE 1: QUIZ SETUP STUDIO ====================
  if (quiz.phase === 'setup') {
    // Online / Multi-device Answerer Waiting Screen (keeps questions & answers secret!)
    if (isLocalWaitingForSetup) {
      return (
        <main className="max-w-xl mx-auto px-4 py-10 pb-20 space-y-6">
          <button
            type="button"
            onClick={onExitToHub}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-stone-500 dark:text-slate-400 hover:text-stone-900 dark:hover:text-white cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Back to Game Hub
          </button>

          <section className={`rounded-3xl p-7 sm:p-8 text-center space-y-6 ${theme.surface}`}>
            <div className="text-5xl">{quizMaster?.avatar ?? '🦊'}</div>
            <div className="space-y-2">
              <p className={`text-xs font-semibold ${theme.accentText}`}>
                Custom Quiz Show · Your Turn to Answer
              </p>
              <h1 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight">
                {quizMaster?.name ?? 'Host'} is setting the questions
              </h1>
              <p className="text-sm text-stone-600 dark:text-slate-300 leading-relaxed max-w-md mx-auto">
                Questions and answers stay hidden while {quizMaster?.name ?? 'the host'} prepares your quiz. As soon as they launch it, you’ll answer to earn points and compatibility!
              </p>
            </div>

            <div className={`rounded-2xl p-4 flex items-center justify-center gap-4 text-xs font-semibold text-stone-600 dark:text-slate-300 ${theme.surfaceSubtle}`}>
              <span className="truncate max-w-[180px] text-stone-900 dark:text-white">
                {quiz.title || 'Custom Quiz'}
              </span>
              <span className="text-stone-400">·</span>
              <span className="font-mono tabular-nums">{validQuestions.length} ready</span>
              <span className="text-stone-400">·</span>
              <span className="font-mono tabular-nums">{quiz.timerSeconds}s timer</span>
            </div>

            <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
              <button
                type="button"
                onClick={() => setQuizMaster(localPlayerId)}
                className={`min-h-[44px] px-5 rounded-xl text-xs font-semibold flex items-center gap-2 cursor-pointer ${theme.secondaryBtn}`}
              >
                <ArrowLeftRight className="w-4 h-4" />
                <span>Switch Roles — I’ll Set Questions</span>
              </button>
            </div>
          </section>
        </main>
      );
    }

    const answererNames = answerers.map((p) => `${p.avatar} ${p.name}`).join(', ');

    return (
      <main className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-6 pb-20 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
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
              Quiz Setup Studio
            </h1>
            <p className="text-sm text-stone-600 dark:text-slate-300 mt-0.5">
              {hasSeparateQuizMaster
                ? `${quizMaster?.name ?? 'You'} set the questions & right answers — ${answerers.map((p) => p.name).join(', ')} will answer for score & compatibility.`
                : 'Customize questions, set your timer, or generate a starter pack with Gemini AI before launching.'}
            </p>
          </div>

          <button
            type="button"
            onClick={launchQuiz}
            disabled={validQuestions.length === 0}
            className={`min-h-[48px] px-6 rounded-xl font-semibold text-sm flex items-center gap-2 cursor-pointer disabled:opacity-50 whitespace-nowrap ${theme.primaryBtn}`}
          >
            <Play className="w-4 h-4 fill-current" />
            <span>Launch Live Quiz ({validQuestions.length})</span>
          </button>
        </div>

        {/* Role Selector Bar: Pick who sets questions vs who answers */}
        {room.players.length > 1 && (
          <div className={`rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3 ${theme.surface}`}>
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-bold text-stone-700 dark:text-slate-200 mr-1">
                Question Setter:
              </span>
              {room.players.map((p) => {
                const selected = p.id === resolvedMasterId;
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => setQuizMaster(p.id)}
                    aria-pressed={selected}
                    className={`min-h-[36px] px-3 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-all cursor-pointer ${
                      selected
                        ? theme.primaryBtn
                        : 'bg-stone-100 dark:bg-slate-800/80 text-stone-700 dark:text-slate-300 hover:bg-stone-200 dark:hover:bg-slate-700'
                    }`}
                  >
                    <span>{p.avatar}</span>
                    <span>{p.name}</span>
                  </button>
                );
              })}
            </div>
            <div className="text-xs text-stone-500 dark:text-slate-400">
              <span className="font-semibold text-stone-700 dark:text-slate-200">Answering:</span>{' '}
              {answererNames}
              {isPassPlay && (
                <span className="ml-2 text-stone-400 dark:text-slate-500">
                  · Keep screen hidden until launch
                </span>
              )}
            </div>
          </div>
        )}

        {/* Studio Top Controls: Title + Timer + Gemini AI Generator */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className={`lg:col-span-7 rounded-2xl p-5 space-y-4 ${theme.surface}`}>
            <div className="space-y-1.5">
              <label htmlFor="quiz-title-input" className="block text-xs font-semibold text-stone-600 dark:text-slate-300">
                Quiz Title
              </label>
              <input
                id="quiz-title-input"
                type="text"
                maxLength={70}
                value={quiz.title}
                onChange={(e) => updateQuizTitle(e.target.value)}
                placeholder="Enter your quiz title..."
                className="w-full min-h-[46px] px-4 rounded-xl text-base font-bold bg-stone-50 dark:bg-slate-900/70 border border-stone-200 dark:border-slate-700 focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <div className="flex items-center gap-2 text-sm font-semibold">
                <Clock className={`w-4 h-4 ${theme.accentText}`} />
                <span>Per-Question Timer</span>
              </div>
              <div className={`inline-flex p-1 rounded-xl ${theme.surfaceSubtle}`}>
                {([10, 20, 30] as const).map((sec) => (
                  <button
                    key={sec}
                    type="button"
                    onClick={() => updateTimer(sec)}
                    className={`min-h-[38px] px-4 rounded-lg text-xs font-mono font-bold transition-all cursor-pointer ${
                      quiz.timerSeconds === sec
                        ? 'bg-white dark:bg-slate-900 text-stone-900 dark:text-white shadow-xs'
                        : 'text-stone-600 dark:text-slate-400 hover:text-stone-900 dark:hover:text-white'
                    }`}
                  >
                    {sec}s
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Gemini AI Auto-Generator */}
          <div className={`lg:col-span-5 rounded-2xl p-5 space-y-3 ${theme.surface}`}>
            <div className="flex items-center gap-2">
              <Wand2 className={`w-4 h-4 ${theme.accentText}`} />
              <h2 className="font-display text-base font-bold">Generate with AI</h2>
            </div>
            <p className="text-xs text-stone-600 dark:text-slate-300 leading-relaxed">
              {room.mode === 'couples'
                ? 'Auto-create "How Well Do You Know Me?" templates, then personalize the right answers.'
                : 'Auto-create fresh themed trivia questions tailored to your crew.'}
            </p>
            <div className="flex items-center gap-2">
              <input
                type="text"
                maxLength={60}
                value={aiTopic}
                onChange={(e) => setAiTopic(e.target.value)}
                placeholder={
                  room.mode === 'couples'
                    ? 'Optional theme (e.g., Travel, First Dates)'
                    : 'Optional topic (e.g., 2000s Music, Movies)'
                }
                className="flex-1 min-h-[44px] px-3.5 rounded-xl text-sm bg-stone-50 dark:bg-slate-900/70 border border-stone-200 dark:border-slate-700 focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
              <button
                type="button"
                onClick={handleGenerateAi}
                disabled={aiLoading}
                className={`min-h-[44px] px-4 rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap disabled:opacity-60 ${theme.primaryBtn}`}
              >
                {aiLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Wand2 className="w-4 h-4" />}
                <span>{aiLoading ? 'Creating...' : 'Generate'}</span>
              </button>
            </div>
            {aiNotice && (
              <p className="text-xs text-stone-600 dark:text-slate-300 pt-1">{aiNotice}</p>
            )}
          </div>
        </div>

        {/* Question Editor List */}
        <section className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-lg font-bold">
              Questions ({quiz.questions.length})
            </h2>
            <button
              type="button"
              onClick={addQuestion}
              className={`min-h-[42px] px-4 rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${theme.secondaryBtn}`}
            >
              <Plus className="w-4 h-4" />
              <span>Add Question</span>
            </button>
          </div>

          <div className="space-y-4">
            {quiz.questions.map((q, qIdx) => (
              <article key={q.id} className={`rounded-2xl p-5 space-y-4 ${theme.surface}`}>
                <div className="flex items-start gap-3">
                  <span className="font-mono text-xs font-bold text-stone-400 dark:text-slate-500 pt-3 w-6 shrink-0">
                    {String(qIdx + 1).padStart(2, '0')}
                  </span>
                  <input
                    type="text"
                    value={q.prompt}
                    onChange={(e) => updateQuestion(q.id, { prompt: e.target.value })}
                    placeholder="Type your quiz question here..."
                    className="flex-1 min-h-[44px] px-3.5 rounded-xl text-sm font-semibold bg-stone-50 dark:bg-slate-900/70 border border-stone-200 dark:border-slate-700 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                  {quiz.questions.length > 1 && (
                    <button
                      type="button"
                      onClick={() => deleteQuestion(q.id)}
                      aria-label={`Delete question ${qIdx + 1}`}
                      className="min-h-[44px] min-w-[44px] rounded-xl flex items-center justify-center text-stone-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer shrink-0"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pl-0 sm:pl-9">
                  {q.options.map((opt, optIdx) => {
                    const isCorrect = q.correctIndex === optIdx;
                    return (
                      <div key={optIdx} className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            sfx.click();
                            updateQuestion(q.id, { correctIndex: optIdx });
                          }}
                          aria-label={`Mark option ${OPTION_LABELS[optIdx]} as correct`}
                          aria-pressed={isCorrect}
                          className={`min-h-[42px] min-w-[42px] rounded-xl font-mono text-xs font-bold flex items-center justify-center transition-colors cursor-pointer shrink-0 ${
                            isCorrect
                              ? 'bg-emerald-600 text-white'
                              : 'bg-stone-100 dark:bg-slate-800 text-stone-500 dark:text-slate-400 hover:bg-stone-200 dark:hover:bg-slate-700'
                          }`}
                        >
                          {isCorrect ? <Check className="w-4 h-4" /> : OPTION_LABELS[optIdx]}
                        </button>
                        <input
                          type="text"
                          value={opt}
                          onChange={(e) => updateOption(q.id, optIdx, e.target.value)}
                          placeholder={`Option ${OPTION_LABELS[optIdx]}`}
                          className={`flex-1 min-h-[42px] px-3 rounded-xl text-sm bg-stone-50 dark:bg-slate-900/70 border focus:outline-none focus:ring-2 focus:ring-indigo-500 ${
                            isCorrect
                              ? 'border-emerald-400 dark:border-emerald-700'
                              : 'border-stone-200 dark:border-slate-700'
                          }`}
                        />
                      </div>
                    );
                  })}
                </div>
                <p className="text-[11px] text-stone-500 dark:text-slate-400 pl-0 sm:pl-9">
                  Tap A, B, C, or D on the left to mark the correct answer (highlighted in green).
                </p>
              </article>
            ))}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
            <button
              type="button"
              onClick={addQuestion}
              className={`min-h-[46px] px-5 rounded-xl text-sm font-semibold flex items-center gap-2 cursor-pointer ${theme.secondaryBtn}`}
            >
              <Plus className="w-4 h-4" />
              <span>Add Another Question</span>
            </button>

            <button
              type="button"
              onClick={launchQuiz}
              disabled={validQuestions.length === 0}
              className={`min-h-[48px] px-7 rounded-xl text-sm font-semibold flex items-center gap-2 cursor-pointer disabled:opacity-50 ${theme.primaryBtn}`}
            >
              <Play className="w-4 h-4 fill-current" />
              <span>Start Quiz Show</span>
            </button>
          </div>
        </section>
      </main>
    );
  }

  // ==================== PHASE 2: LIVE GAMEPLAY ====================
  if (quiz.phase === 'playing' && currentQuestion) {
    // Pass & Play Privacy Screen before each answering player answers
    if (isPassPlay && !quiz.passPlayReady && activePassPlayer) {
      return (
        <main className="max-w-xl mx-auto px-4 py-12">
          <div className={`rounded-3xl p-8 text-center space-y-6 ${theme.surface}`}>
            <div className="text-xs font-semibold text-stone-500 dark:text-slate-400">
              Question {quiz.currentIndex + 1} of {quiz.questions.length} · Pass &amp; Play
            </div>
            <div className="text-6xl">{activePassPlayer.avatar}</div>
            <div className="space-y-1">
              <h1 className="font-display text-2xl font-extrabold">
                Pass to {activePassPlayer.name}
              </h1>
              <p className="text-sm text-stone-600 dark:text-slate-300">
                {hasSeparateQuizMaster && quizMaster
                  ? `${quizMaster.avatar} ${quizMaster.name} set this quiz for you—your ${quiz.timerSeconds}s timer begins as soon as you tap ready.`
                  : `Make sure no one else is peeking—your ${quiz.timerSeconds}s timer begins as soon as you tap ready.`}
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                sfx.click();
                lastTickRef.current = -1;
                onUpdateRoom((prev) => ({
                  ...prev,
                  quiz: {
                    ...prev.quiz,
                    passPlayReady: true,
                    questionStartedAt: Date.now(),
                  },
                }));
              }}
              className={`w-full min-h-[52px] rounded-xl font-semibold text-sm cursor-pointer ${theme.primaryBtn}`}
            >
              I’m {activePassPlayer.name} — Show Question
            </button>
          </div>
        </main>
      );
    }

    const myAnswer = quiz.answers[actingPlayerId];
    const progressPct = Math.max(0, Math.min(100, (secondsLeft / quiz.timerSeconds) * 100));
    const answeredPlayersCount = answerers.filter((p) => quiz.answers[p.id] !== undefined).length;

    // Online / Multi-Device Question Setter Live Watch View (does NOT answer their own questions)
    if (isLocalQuizMaster) {
      return (
        <main className="max-w-3xl mx-auto px-4 sm:px-6 py-6 pb-16 space-y-6">
          {/* Progress Header */}
          <div className="flex items-center justify-between gap-4">
            <div className="text-sm font-semibold text-stone-600 dark:text-slate-300">
              <span>{quiz.title}</span>
              <span className="mx-2 text-stone-400">·</span>
              <span className="font-mono tabular-nums">
                Q{quiz.currentIndex + 1}/{quiz.questions.length}
              </span>
            </div>
            <span
              className={`font-mono text-lg font-bold tabular-nums ${
                secondsLeft <= 5 ? 'text-rose-600 dark:text-rose-400' : theme.accentText
              }`}
            >
              {Math.ceil(secondsLeft)}s
            </span>
          </div>

          {/* Countdown Progress Bar */}
          <div className="h-2.5 rounded-full bg-stone-200 dark:bg-slate-800 overflow-hidden">
            <div
              className={`h-full rounded-full transition-all duration-150 ${
                secondsLeft <= 5 ? 'bg-rose-500' : theme.progressFill
              }`}
              style={{ width: `${progressPct}%` }}
            />
          </div>

          <section className={`rounded-3xl p-6 sm:p-8 space-y-6 ${theme.surface}`}>
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-stone-500 dark:text-slate-400">
              <span className="inline-flex items-center gap-1.5 font-semibold text-stone-700 dark:text-slate-200">
                <Eye className={`w-3.5 h-3.5 ${theme.accentText}`} />
                You set this question — watching {answerers.map((p) => p.name).join(', ')} answer
              </span>
              <span className="tabular-nums font-semibold">
                {answeredPlayersCount}/{answerers.length} locked in
              </span>
            </div>

            <h2 className="font-display text-2xl sm:text-3xl font-bold leading-snug [text-wrap:balance]">
              {currentQuestion.prompt}
            </h2>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {currentQuestion.options.map((opt, idx) => {
                const isCorrect = idx === currentQuestion.correctIndex;
                return (
                  <div
                    key={idx}
                    className={`min-h-[64px] p-4 rounded-2xl text-left flex items-center justify-between gap-3 border ${
                      isCorrect
                        ? 'bg-emerald-50 dark:bg-emerald-950/35 border-emerald-400 dark:border-emerald-700'
                        : 'bg-stone-50/80 dark:bg-slate-900/50 border-stone-200 dark:border-slate-800 opacity-80'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span
                        className={`w-9 h-9 rounded-xl font-mono text-sm font-bold flex items-center justify-center shrink-0 ${
                          isCorrect
                            ? 'bg-emerald-600 text-white'
                            : 'bg-white dark:bg-slate-800 text-stone-700 dark:text-slate-200 border border-stone-200 dark:border-slate-700'
                        }`}
                      >
                        {OPTION_LABELS[idx]}
                      </span>
                      <span className="text-sm sm:text-base font-semibold leading-snug">{opt}</span>
                    </div>
                    {isCorrect && (
                      <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                    )}
                  </div>
                );
              })}
            </div>

            <div className="pt-3 border-t border-stone-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                {answerers.map((p) => {
                  const locked = quiz.answers[p.id] !== undefined;
                  return (
                    <span
                      key={p.id}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg font-semibold ${
                        locked
                          ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300'
                          : 'bg-stone-100 dark:bg-slate-800 text-stone-600 dark:text-slate-300'
                      }`}
                    >
                      <span>{p.avatar}</span>
                      <span>{p.name}</span>
                      <span>· {locked ? 'Locked in' : 'Thinking...'}</span>
                    </span>
                  );
                })}
              </div>
              <button
                type="button"
                onClick={revealQuestionRound}
                className={`min-h-[40px] px-4 rounded-xl text-xs font-semibold cursor-pointer ${theme.secondaryBtn}`}
              >
                Reveal Now
              </button>
            </div>
          </section>
        </main>
      );
    }

    return (
      <main className="max-w-3xl mx-auto px-4 sm:px-6 py-6 pb-16 space-y-6">
        {/* Progress Header */}
        <div className="flex items-center justify-between gap-4">
          <div className="text-sm font-semibold text-stone-600 dark:text-slate-300">
            <span>{quiz.title}</span>
            <span className="mx-2 text-stone-400">·</span>
            <span className="font-mono tabular-nums">
              Q{quiz.currentIndex + 1}/{quiz.questions.length}
            </span>
          </div>
          <div className="flex items-center gap-2">
            {(quiz.streaks[actingPlayerId] || 0) >= 2 && (
              <span className="inline-flex items-center gap-1 text-xs font-bold text-amber-600 dark:text-amber-400">
                <Flame className="w-3.5 h-3.5" />
                {quiz.streaks[actingPlayerId]} streak
              </span>
            )}
            <span
              className={`font-mono text-lg font-bold tabular-nums ${
                secondsLeft <= 5 ? 'text-rose-600 dark:text-rose-400' : theme.accentText
              }`}
            >
              {Math.ceil(secondsLeft)}s
            </span>
          </div>
        </div>

        {/* Countdown Progress Bar */}
        <div className="h-2.5 rounded-full bg-stone-200 dark:bg-slate-800 overflow-hidden">
          <div
            className={`h-full rounded-full transition-all duration-150 ${
              secondsLeft <= 5 ? 'bg-rose-500' : theme.progressFill
            }`}
            style={{ width: `${progressPct}%` }}
          />
        </div>

        {/* Question Card */}
        <section className={`rounded-3xl p-6 sm:p-8 space-y-6 ${theme.surface}`}>
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-stone-500 dark:text-slate-400">
            <span>
              Answering as {actingPlayer?.avatar}{' '}
              <strong className="text-stone-800 dark:text-white">{actingPlayer?.name}</strong>
              {hasSeparateQuizMaster && quizMaster && (
                <span className="ml-2">
                  · Quiz by {quizMaster.avatar} {quizMaster.name}
                </span>
              )}
            </span>
            {!isPassPlay && (
              <span className="tabular-nums">
                {answeredPlayersCount}/{answerers.length} locked in
              </span>
            )}
          </div>

          <h2 className="font-display text-2xl sm:text-3xl font-bold leading-snug [text-wrap:balance]">
            {currentQuestion.prompt}
          </h2>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {currentQuestion.options.map((opt, idx) => {
              const isSelected = myAnswer?.choiceIndex === idx;
              const disabled = myAnswer !== undefined;
              return (
                <button
                  key={idx}
                  type="button"
                  disabled={disabled}
                  onClick={() => handleLockAnswer(idx)}
                  className={`min-h-[64px] p-4 rounded-2xl text-left flex items-center gap-3 transition-all cursor-pointer disabled:cursor-default ${
                    isSelected
                      ? `${theme.accentSoftBg} ${theme.accentBorder} border-2`
                      : 'bg-stone-50 dark:bg-slate-900/70 border border-stone-200 dark:border-slate-700 hover:border-stone-400 dark:hover:border-slate-500 active:scale-[0.99]'
                  }`}
                >
                  <span
                    className={`w-9 h-9 rounded-xl font-mono text-sm font-bold flex items-center justify-center shrink-0 ${
                      isSelected
                        ? theme.primaryBtn
                        : 'bg-white dark:bg-slate-800 text-stone-700 dark:text-slate-200 border border-stone-200 dark:border-slate-700'
                    }`}
                  >
                    {OPTION_LABELS[idx]}
                  </span>
                  <span className="text-sm sm:text-base font-semibold leading-snug">{opt}</span>
                </button>
              );
            })}
          </div>

          {myAnswer !== undefined && !isPassPlay && (
            <div className="pt-2 flex flex-wrap items-center justify-between gap-3 border-t border-stone-100 dark:border-slate-800">
              <p className="text-sm font-medium text-stone-600 dark:text-slate-300">
                Answer locked in! {answeredPlayersCount < answerers.length ? 'Waiting for other players...' : 'Revealing answer...'}
              </p>
              <button
                type="button"
                onClick={revealQuestionRound}
                className={`min-h-[40px] px-4 rounded-xl text-xs font-semibold cursor-pointer ${theme.secondaryBtn}`}
              >
                Reveal Now
              </button>
            </div>
          )}
        </section>
      </main>
    );
  }

  // ==================== PHASE 3: QUESTION REVEAL ====================
  if (quiz.phase === 'reveal' && currentQuestion) {
    const isLast = quiz.currentIndex >= quiz.questions.length - 1;
    return (
      <main className="max-w-3xl mx-auto px-4 sm:px-6 py-6 pb-16 space-y-6">
        <div className="flex items-center justify-between">
          <span className="text-sm font-semibold text-stone-500 dark:text-slate-400">
            Question {quiz.currentIndex + 1} of {quiz.questions.length} · Results
          </span>
          <button
            type="button"
            onClick={handleNextQuestion}
            className={`min-h-[46px] px-6 rounded-xl text-sm font-semibold cursor-pointer ${theme.primaryBtn}`}
          >
            {isLast ? 'See Final Results' : 'Next Question →'}
          </button>
        </div>

        <section className={`rounded-3xl p-6 sm:p-8 space-y-6 ${theme.surface}`}>
          <h2 className="font-display text-xl sm:text-2xl font-bold [text-wrap:balance]">
            {currentQuestion.prompt}
          </h2>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {currentQuestion.options.map((opt, idx) => {
              const isCorrect = idx === currentQuestion.correctIndex;
              const voters = answerers.filter((p) => quiz.answers[p.id]?.choiceIndex === idx);
              return (
                <div
                  key={idx}
                  className={`p-4 rounded-2xl border space-y-2 ${
                    isCorrect
                      ? 'bg-emerald-50 dark:bg-emerald-950/35 border-emerald-400 dark:border-emerald-700'
                      : 'bg-stone-50/70 dark:bg-slate-900/40 border-stone-200/80 dark:border-slate-800 opacity-75'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <span className="font-mono text-xs font-bold">{OPTION_LABELS[idx]}</span>
                      <span className="text-sm font-semibold">{opt}</span>
                    </div>
                    {isCorrect && <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0" />}
                  </div>
                  {voters.length > 0 && (
                    <div className="flex flex-wrap items-center gap-2 pt-1 text-xs text-stone-600 dark:text-slate-300">
                      {voters.map((v) => (
                        <span key={v.id} className="inline-flex items-center gap-1">
                          <span>{v.avatar}</span>
                          <span>{v.name}</span>
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          <div className="pt-4 border-t border-stone-100 dark:border-slate-800 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs font-semibold text-stone-500 dark:text-slate-400">
                Points Earned This Round
              </h3>
              {hasSeparateQuizMaster && quizMaster && (
                <span className="text-xs text-stone-500 dark:text-slate-400">
                  Question by {quizMaster.avatar} {quizMaster.name}
                </span>
              )}
            </div>
            <div className="divide-y divide-stone-100 dark:divide-slate-800">
              {answerers.map((p) => {
                const earned = quiz.roundPoints[p.id] || 0;
                const streak = quiz.streaks[p.id] || 0;
                return (
                  <div key={p.id} className="py-2.5 flex items-center justify-between text-sm">
                    <div className="flex items-center gap-2">
                      <span>{p.avatar}</span>
                      <span className="font-semibold">{p.name}</span>
                      {streak >= 2 && (
                        <span className="text-xs font-semibold text-amber-600 dark:text-amber-400">
                          · {streak} streak
                        </span>
                      )}
                    </div>
                    <span
                      className={`font-mono font-bold tabular-nums ${
                        earned > 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-stone-400'
                      }`}
                    >
                      +{earned} pts
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </section>
      </main>
    );
  }

  // ==================== PHASE 4: FINAL RESULTS ====================
  const sortedStandings = [...answerers].sort(
    (a, b) => (quiz.totalGamePoints[b.id] || 0) - (quiz.totalGamePoints[a.id] || 0)
  );
  const totalPossible = quiz.questions.length * Math.max(1, answerers.length);
  const totalRight = answerers.reduce((sum, p) => sum + (quiz.correctCounts[p.id] || 0), 0);
  const compatibilityPct = Math.round((totalRight / Math.max(1, totalPossible)) * 100);

  return (
    <main className="max-w-3xl mx-auto px-4 sm:px-6 py-8 pb-20 space-y-6">
      <section className={`rounded-3xl p-7 sm:p-9 text-center space-y-6 ${theme.surface}`}>
        {room.mode === 'couples' ? (
          <>
            <div className="inline-flex items-center justify-center w-14 h-14 rounded-2xl bg-rose-100 dark:bg-rose-950/60 text-rose-600 dark:text-rose-400 mx-auto">
              <Heart className="w-7 h-7 fill-current" />
            </div>
            <div className="space-y-1">
              <p className="text-xs font-semibold text-rose-600 dark:text-rose-400">
                Quiz Complete · {quiz.title}
                {hasSeparateQuizMaster && quizMaster ? ` · Set by ${quizMaster.name}` : ''}
              </p>
              <h1 className="font-display text-4xl sm:text-5xl font-extrabold font-mono tabular-nums">
                {compatibilityPct}% Sync
              </h1>
              <p className="text-sm text-stone-600 dark:text-slate-300 max-w-md mx-auto">
                {compatibilityPct >= 80
                  ? `Soulmate wavelength unlocked! ${answerers[0]?.name ?? 'Your partner'} knows ${quizMaster?.name ?? 'you'} inside and out.`
                  : compatibilityPct >= 50
                  ? 'Solid chemistry with a few fun surprises along the way!'
                  : 'Plenty of new things to discover about each other tonight!'}
              </p>
            </div>
          </>
        ) : (
          <>
            <div className="inline-flex items-center justify-center w-14 h-14 rounded-2xl bg-amber-100 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400 mx-auto">
              <Trophy className="w-7 h-7" />
            </div>
            <div className="space-y-1">
              <p className="text-xs font-semibold text-indigo-600 dark:text-indigo-400">
                Final Podium · {quiz.title}
                {hasSeparateQuizMaster && quizMaster ? ` · Hosted by ${quizMaster.name}` : ''}
              </p>
              <h1 className="font-display text-3xl sm:text-4xl font-extrabold">
                {sortedStandings[0]?.avatar} {sortedStandings[0]?.name} Wins!
              </h1>
            </div>

            {/* Friends Podium Visual */}
            <div className="grid grid-cols-3 gap-3 items-end max-w-md mx-auto pt-4">
              {[sortedStandings[1], sortedStandings[0], sortedStandings[2]].map((player, visualIdx) => {
                const rank = visualIdx === 1 ? 1 : visualIdx === 0 ? 2 : 3;
                const heightCls = rank === 1 ? 'h-32' : rank === 2 ? 'h-24' : 'h-20';
                if (!player) return <div key={rank} />;
                return (
                  <div key={player.id} className="flex flex-col items-center gap-1.5">
                    <span className="text-2xl">{player.avatar}</span>
                    <span className="text-xs font-bold truncate max-w-full">{player.name}</span>
                    <div
                      className={`w-full ${heightCls} rounded-t-2xl flex flex-col items-center justify-center p-2 ${
                        rank === 1
                          ? 'bg-amber-400/90 dark:bg-amber-500/80 text-slate-950'
                          : rank === 2
                          ? 'bg-slate-200 dark:bg-slate-700 text-slate-900 dark:text-white'
                          : 'bg-teal-200/80 dark:bg-teal-800/70 text-slate-900 dark:text-white'
                      }`}
                    >
                      <span className="font-display text-lg font-extrabold">#{rank}</span>
                      <span className="font-mono text-xs font-bold tabular-nums">
                        {quiz.totalGamePoints[player.id] || 0}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )}

        {/* Standings List (Answerers + Quiz Setter Credit) */}
        <div className="text-left pt-4 border-t border-stone-100 dark:border-slate-800 divide-y divide-stone-100 dark:divide-slate-800">
          {sortedStandings.map((p, idx) => (
            <div key={p.id} className="py-3 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <span className="font-mono text-xs font-bold text-stone-400 w-5 tabular-nums">
                  #{idx + 1}
                </span>
                <span className="text-xl">{p.avatar}</span>
                <div>
                  <div className="text-sm font-bold">{p.name}</div>
                  <div className="text-xs text-stone-500 dark:text-slate-400">
                    {quiz.correctCounts[p.id] || 0}/{quiz.questions.length} correct
                  </div>
                </div>
              </div>
              <span className={`font-mono text-base font-bold tabular-nums ${theme.accentText}`}>
                +{quiz.totalGamePoints[p.id] || 0} pts
              </span>
            </div>
          ))}
          {hasSeparateQuizMaster && quizMaster && (
            <div className="py-3 flex items-center justify-between text-xs text-stone-500 dark:text-slate-400">
              <div className="flex items-center gap-2.5">
                <span className="text-lg">{quizMaster.avatar}</span>
                <span>
                  <strong className="text-stone-700 dark:text-slate-200">{quizMaster.name}</strong>{' '}
                  set the questions for this round
                </span>
              </div>
              <span className="font-semibold">Quiz Setter</span>
            </div>
          )}
        </div>

        {/* Actions */}
        <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
          {room.players.length > 1 && (
            <button
              type="button"
              onClick={handleSwapRolesAndEdit}
              className={`min-h-[46px] px-5 rounded-xl text-sm font-semibold flex items-center gap-2 cursor-pointer ${theme.primaryBtn}`}
            >
              <ArrowLeftRight className="w-4 h-4" />
              <span>Swap Roles</span>
            </button>
          )}
          <button
            type="button"
            onClick={launchQuiz}
            className={`min-h-[46px] px-5 rounded-xl text-sm font-semibold flex items-center gap-2 cursor-pointer ${
              room.players.length > 1 ? theme.secondaryBtn : theme.primaryBtn
            }`}
          >
            <RotateCcw className="w-4 h-4" />
            <span>Play Again</span>
          </button>
          <button
            type="button"
            onClick={handleBackToStudio}
            className={`min-h-[46px] px-5 rounded-xl text-sm font-semibold flex items-center gap-2 cursor-pointer ${theme.secondaryBtn}`}
          >
            <Edit3 className="w-4 h-4" />
            <span>Edit Quiz</span>
          </button>
          <button
            type="button"
            onClick={onExitToHub}
            className="min-h-[46px] px-4 rounded-xl text-sm font-semibold text-stone-600 dark:text-slate-300 hover:bg-stone-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            All Games
          </button>
        </div>
      </section>
    </main>
  );
}
