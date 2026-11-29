import type { AchievementId, AchievementStats, AchievementStatsDelta } from '../types';

export interface AchievementDefinition {
  id: AchievementId;
  title: string;
  description: string;
  statKey: keyof AchievementStats;
  target: number;
  icon: 'sparkles' | 'gamepad' | 'brain' | 'trophy' | 'grid' | 'heart' | 'flame' | 'eye' | 'chat' | 'crown';
}

export const EMPTY_ACHIEVEMENT_STATS: AchievementStats = {
  gamesPlayed: 0,
  totalScore: 0,
  quizzesWon: 0,
  ticTacToeWins: 0,
  wyrMatches: 0,
  truthsDaresCompleted: 0,
  twoTruthsBluffs: 0,
  messagesSent: 0,
};

export const ACHIEVEMENTS: AchievementDefinition[] = [
  {
    id: 'first_spark',
    title: 'First Round',
    description: 'Complete your very first BondBox game round.',
    statKey: 'gamesPlayed',
    target: 1,
    icon: 'sparkles',
  },
  {
    id: 'played_10_games',
    title: 'Played 10 Games',
    description: 'Finish 10 game rounds across any BondBox title.',
    statKey: 'gamesPlayed',
    target: 10,
    icon: 'gamepad',
  },
  {
    id: 'quiz_rookie',
    title: 'Quiz Rookie',
    description: 'Win a Custom Quiz Show or hit 70%+ Couple Sync.',
    statKey: 'quizzesWon',
    target: 1,
    icon: 'brain',
  },
  {
    id: 'won_5_quizzes',
    title: 'Won 5 Quizzes',
    description: 'Claim victory in 5 Custom Quiz Show matches.',
    statKey: 'quizzesWon',
    target: 5,
    icon: 'trophy',
  },
  {
    id: 'grid_tactician',
    title: 'Grid Tactician',
    description: 'Win 3 rounds of Classic or Infinite Tic-Tac-Toe.',
    statKey: 'ticTacToeWins',
    target: 3,
    icon: 'grid',
  },
  {
    id: 'mind_reader',
    title: 'Mind Reader',
    description: 'Match 5 times in Would You Rather.',
    statKey: 'wyrMatches',
    target: 5,
    icon: 'heart',
  },
  {
    id: 'fearless_spirit',
    title: 'Fearless Spirit',
    description: 'Complete 5 Truth or Dare cards.',
    statKey: 'truthsDaresCompleted',
    target: 5,
    icon: 'flame',
  },
  {
    id: 'master_bluffer',
    title: 'Master Bluffer',
    description: 'Spot a lie or land a bluff 3 times in Two Truths & a Lie.',
    statKey: 'twoTruthsBluffs',
    target: 3,
    icon: 'eye',
  },
  {
    id: 'table_chatter',
    title: 'Table Chatter',
    description: 'Send 5 messages in live in-game room chat.',
    statKey: 'messagesSent',
    target: 5,
    icon: 'chat',
  },
  {
    id: 'score_legend',
    title: 'Score Legend',
    description: 'Earn 1,000 lifetime points across sessions.',
    statKey: 'totalScore',
    target: 1000,
    icon: 'crown',
  },
];

export const VALID_ACHIEVEMENT_ID_SET = new Set<AchievementId>(ACHIEVEMENTS.map((a) => a.id));

export function sanitizeAchievementIds(raw: unknown): AchievementId[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<AchievementId>();
  const out: AchievementId[] = [];
  for (const item of raw) {
    if (typeof item === 'string' && VALID_ACHIEVEMENT_ID_SET.has(item as AchievementId)) {
      const id = item as AchievementId;
      if (!seen.has(id)) {
        seen.add(id);
        out.push(id);
      }
    }
  }
  return out.slice(0, 16);
}

export function applyStatsDelta(
  base: AchievementStats,
  delta: AchievementStatsDelta
): AchievementStats {
  const clamp = (val: number, max: number) => Math.min(max, Math.max(0, Math.round(val)));
  return {
    gamesPlayed: clamp(base.gamesPlayed + Math.max(0, delta.gamesPlayed || 0), 100000),
    totalScore: clamp(base.totalScore + Math.max(0, delta.totalScore || 0), 10000000),
    quizzesWon: clamp(base.quizzesWon + Math.max(0, delta.quizzesWon || 0), 100000),
    ticTacToeWins: clamp(base.ticTacToeWins + Math.max(0, delta.ticTacToeWins || 0), 100000),
    wyrMatches: clamp(base.wyrMatches + Math.max(0, delta.wyrMatches || 0), 100000),
    truthsDaresCompleted: clamp(
      base.truthsDaresCompleted + Math.max(0, delta.truthsDaresCompleted || 0),
      100000
    ),
    twoTruthsBluffs: clamp(base.twoTruthsBluffs + Math.max(0, delta.twoTruthsBluffs || 0), 100000),
    messagesSent: clamp(base.messagesSent + Math.max(0, delta.messagesSent || 0), 100000),
  };
}

export function evaluateAchievements(
  stats: AchievementStats,
  existingUnlocked: AchievementId[]
): {
  unlockedIds: AchievementId[];
  newlyUnlocked: AchievementDefinition[];
} {
  const unlockedSet = new Set<AchievementId>(sanitizeAchievementIds(existingUnlocked));
  const newlyUnlocked: AchievementDefinition[] = [];

  for (const def of ACHIEVEMENTS) {
    const progress = stats[def.statKey] || 0;
    if (progress >= def.target && !unlockedSet.has(def.id)) {
      unlockedSet.add(def.id);
      newlyUnlocked.push(def);
    }
  }

  return {
    unlockedIds: Array.from(unlockedSet),
    newlyUnlocked,
  };
}
