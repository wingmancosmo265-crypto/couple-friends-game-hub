export type GroupMode = 'couples' | 'friends';

export type ConnectionMode = 'local' | 'webrtc' | 'passplay';

export type GameId = 'hub' | 'quiz' | 'tictactoe' | 'wyr' | 'tod' | 'twotruths';

export type TodIntensity = 'chill' | 'fun' | 'bold';

export interface Player {
  id: string;
  name: string;
  avatar: string;
  score: number;
  isHost: boolean;
  joinedAt: number;
}

export interface FloatingReaction {
  id: string;
  emoji: string;
  senderName: string;
  x: number;
  driftX: number;
  createdAt: number;
}

export interface QuizQuestion {
  id: string;
  prompt: string;
  options: [string, string, string, string];
  correctIndex: number;
}

export interface QuizAnswer {
  choiceIndex: number;
  timeLeft: number;
}

export interface QuizState {
  phase: 'setup' | 'playing' | 'reveal' | 'results';
  title: string;
  timerSeconds: 10 | 20 | 30;
  questions: QuizQuestion[];
  currentIndex: number;
  questionStartedAt: number;
  answers: Record<string, QuizAnswer>;
  streaks: Record<string, number>;
  roundPoints: Record<string, number>;
  totalGamePoints: Record<string, number>;
  correctCounts: Record<string, number>;
  passPlayTurnIndex: number;
  passPlayReady: boolean;
  scoreCommitted: boolean;
}

export interface TicTacToeState {
  board: (string | null)[];
  infiniteMode: boolean;
  movesByPlayer: Record<string, number[]>;
  activePlayers: [string, string];
  queue: string[];
  currentTurnIndex: 0 | 1;
  winnerId: string | null;
  winningLine: number[] | null;
  isDraw: boolean;
  roundWins: Record<string, number>;
  roundNumber: number;
}

export interface WyrPrompt {
  id: string;
  optionA: string;
  optionB: string;
  category: string;
  isAi?: boolean;
}

export interface WyrState {
  deck: WyrPrompt[];
  currentIndex: number;
  votes: Record<string, 'A' | 'B'>;
  revealed: boolean;
  matchesCount: number;
  roundsCompleted: number;
  passPlayTurnIndex: number;
  passPlayReady: boolean;
}

export interface TodCard {
  id: string;
  kind: 'truth' | 'dare';
  text: string;
  intensity: TodIntensity;
  isAi?: boolean;
}

export interface TodState {
  intensity: TodIntensity;
  activePlayerId: string | null;
  chosenKind: 'truth' | 'dare' | null;
  currentCard: TodCard | null;
  cardFlipped: boolean;
  wheelAngle: number;
  isSpinning: boolean;
  usedCardIds: string[];
  extraCards: TodCard[];
  completedCount: number;
  turnCounter: number;
}

export interface TwoTruthsSubmission {
  playerId: string;
  statements: [string, string, string];
  lieIndex: number; // 0, 1, or 2 in statements (always 2 before shuffle)
  shuffledOrder: [number, number, number]; // displayIndex -> original statements index
}

export interface TwoTruthsState {
  phase: 'submit' | 'vote' | 'reveal' | 'summary';
  submissions: Record<string, TwoTruthsSubmission>;
  spotlightOrder: string[];
  spotlightIndex: number;
  votes: Record<string, number>; // voterId -> displayIndex (0, 1, or 2)
  roundPoints: Record<string, number>;
  totalGamePoints: Record<string, number>;
  passPlayIndex: number;
  passPlayReady: boolean;
  scoreCommitted: boolean;
}

export interface ChatMessageItem {
  id: string;
  senderId: string;
  senderName: string;
  senderAvatar: string;
  text: string;
  kind: 'chat' | 'quick';
  createdAt: number;
  source?: 'cloud' | 'local';
}

export type AchievementId =
  | 'first_spark'
  | 'played_10_games'
  | 'quiz_rookie'
  | 'won_5_quizzes'
  | 'grid_tactician'
  | 'mind_reader'
  | 'fearless_spirit'
  | 'master_bluffer'
  | 'table_chatter'
  | 'score_legend';

export interface AchievementStats {
  gamesPlayed: number;
  totalScore: number;
  quizzesWon: number;
  ticTacToeWins: number;
  wyrMatches: number;
  truthsDaresCompleted: number;
  twoTruthsBluffs: number;
  messagesSent: number;
}

export type AchievementStatsDelta = Partial<AchievementStats>;

export interface UserProfileData extends AchievementStats {
  profileId: string;
  displayName: string;
  avatar: string;
  favoriteMode: GroupMode;
  unlockedAchievements: AchievementId[];
}

export interface AuthUserSummary {
  uid: string;
  displayName: string;
  email: string;
  photoURL: string;
  emailVerified: boolean;
}

export interface RoomState {
  roomCode: string;
  mode: GroupMode;
  connectionMode: ConnectionMode;
  activeGame: GameId;
  players: Player[];
  chatMessages: ChatMessageItem[];
  compatibilityScore: number; // 0-100 rolling couple sync score
  compatibilitySamples: number;
  createdAt: number;
  updatedAt: number;
  quiz: QuizState;
  tictactoe: TicTacToeState;
  wyr: WyrState;
  tod: TodState;
  twotruths: TwoTruthsState;
}

export type SyncStatus = 'idle' | 'local' | 'connecting' | 'webrtc-host' | 'webrtc-connected' | 'webrtc-fallback' | 'passplay';

export type SyncMessage =
  | { type: 'STATE_SYNC'; state: RoomState; senderId: string }
  | { type: 'STATE_REQUEST'; senderId: string }
  | { type: 'PLAYER_JOIN'; player: Player; senderId: string }
  | { type: 'PLAYER_LEAVE'; playerId: string; senderId: string }
  | { type: 'REACTION'; reaction: FloatingReaction; senderId: string }
  | { type: 'CHAT_MESSAGE'; message: ChatMessageItem; senderId: string };
