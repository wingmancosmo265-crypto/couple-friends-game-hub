import {
  FALLBACK_AI_QUIZZES,
  FALLBACK_BONUS_TOD,
  FALLBACK_BONUS_WYR,
} from '../data/prompts';
import type { GroupMode, QuizQuestion, TodCard, TodIntensity, WyrPrompt } from '../types';

export interface AiQuizResponse {
  title: string;
  questions: QuizQuestion[];
  usedFallback: boolean;
  notice?: string;
}

export interface AiWyrResponse {
  prompts: WyrPrompt[];
  usedFallback: boolean;
  notice?: string;
}

export interface AiTodResponse {
  cards: TodCard[];
  usedFallback: boolean;
  notice?: string;
}

export async function generateAiQuiz(
  mode: GroupMode,
  topic: string,
  playerNames: string[],
  count = 5
): Promise<AiQuizResponse> {
  try {
    const res = await fetch('/api/ai/quiz', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mode, topic, playerNames, count }),
    });
    const data = await res.json();
    if (!res.ok || !Array.isArray(data?.questions) || data.questions.length === 0) {
      throw new Error(data?.error || 'AI generation unavailable');
    }
    const now = Date.now();
    return {
      title: data.title,
      questions: data.questions.map(
        (q: { prompt: string; options: string[]; correctIndex: number }, idx: number) => ({
          id: `ai-q-${now}-${idx}`,
          prompt: q.prompt,
          options: [
            q.options[0] ?? 'Option A',
            q.options[1] ?? 'Option B',
            q.options[2] ?? 'Option C',
            q.options[3] ?? 'Option D',
          ] as [string, string, string, string],
          correctIndex: Math.min(3, Math.max(0, Number(q.correctIndex) || 0)),
        })
      ),
      usedFallback: false,
    };
  } catch (err) {
    const fallbackPack = FALLBACK_AI_QUIZZES[mode][0];
    const now = Date.now();
    return {
      title: topic.trim() ? `${topic.trim()} Quiz` : fallbackPack.title,
      questions: fallbackPack.questions.map((q, idx) => ({
        ...q,
        id: `fb-q-${now}-${idx}`,
      })),
      usedFallback: true,
      notice:
        err instanceof Error
          ? `${err.message} Loaded curated offline quiz pack instead.`
          : 'Loaded curated offline quiz pack.',
    };
  }
}

export async function generateAiWyr(
  mode: GroupMode,
  vibe = '',
  count = 6
): Promise<AiWyrResponse> {
  try {
    const res = await fetch('/api/ai/wyr', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mode, vibe, count }),
    });
    const data = await res.json();
    if (!res.ok || !Array.isArray(data?.prompts) || data.prompts.length === 0) {
      throw new Error(data?.error || 'AI generation unavailable');
    }
    const now = Date.now();
    return {
      prompts: data.prompts.map(
        (p: { optionA: string; optionB: string; category: string }, idx: number) => ({
          id: `ai-wyr-${now}-${idx}`,
          optionA: p.optionA,
          optionB: p.optionB,
          category: p.category || (mode === 'couples' ? 'Date Night' : 'Party'),
          isAi: true,
        })
      ),
      usedFallback: false,
    };
  } catch (err) {
    const now = Date.now();
    return {
      prompts: FALLBACK_BONUS_WYR[mode].map((p, idx) => ({
        ...p,
        id: `fb-wyr-${now}-${idx}`,
      })),
      usedFallback: true,
      notice:
        err instanceof Error
          ? `${err.message} Added curated bonus dilemmas instead.`
          : 'Added curated bonus dilemmas.',
    };
  }
}

export async function generateAiTod(
  mode: GroupMode,
  intensity: TodIntensity,
  count = 6
): Promise<AiTodResponse> {
  try {
    const res = await fetch('/api/ai/tod', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mode, intensity, count }),
    });
    const data = await res.json();
    if (!res.ok || !Array.isArray(data?.cards) || data.cards.length === 0) {
      throw new Error(data?.error || 'AI generation unavailable');
    }
    const now = Date.now();
    return {
      cards: data.cards.map(
        (c: { kind: 'truth' | 'dare'; text: string }, idx: number) => ({
          id: `ai-tod-${now}-${idx}`,
          kind: c.kind === 'dare' ? 'dare' : 'truth',
          text: c.text,
          intensity,
          isAi: true,
        })
      ),
      usedFallback: false,
    };
  } catch (err) {
    const now = Date.now();
    return {
      cards: FALLBACK_BONUS_TOD[mode][intensity].map((c, idx) => ({
        ...c,
        id: `fb-tod-${now}-${idx}`,
      })),
      usedFallback: true,
      notice:
        err instanceof Error
          ? `${err.message} Added curated bonus cards instead.`
          : 'Added curated bonus cards.',
    };
  }
}
