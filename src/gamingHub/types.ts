export type HubCategory = 'couples' | 'friends' | 'everyone' | 'special';

export type HubGameId =
  // Couples Games (1-6)
  | 'mind_sync'
  | 'decode_my_mind'
  | 'choose_our_fate'
  | 'draw_our_memory'
  | 'complete_my_sentence'
  | 'relationship_detective'
  // Friends Games (7-12)
  | 'whos_most_likely'
  | 'bluff_master'
  | 'silent_chaos'
  | 'friend_memory_test'
  | 'chaos_wheel'
  | 'secret_identity'
  // Games for Everyone (13-22)
  | 'emoji_decode'
  | 'never_have_i_ever'
  | 'rapid_fire'
  | 'hub_two_truths'
  | 'prediction_game'
  | 'word_association'
  | 'memory_match'
  | 'story_builder'
  | 'hot_takes'
  | 'photo_challenge'
  // Special Games (23-26)
  | 'dare_roulette'
  | 'who_said_that'
  | 'time_capsule'
  | 'the_impostor';

export type HubPlayMode = 'passplay' | 'online';

export type HubRoomStatus = 'lobby' | 'playing' | 'results' | 'closed';

export type HubPlayerStatus = 'online' | 'away' | 'disconnected';

export interface HubPlayer {
  id: string;
  profileId: string;
  name: string;
  avatar: string;
  score: number;
  isHost: boolean;
  status: HubPlayerStatus;
  lastSeenAt: number;
  joinedAt: number;
}

export interface HubGameMeta {
  id: HubGameId;
  number: number;
  title: string;
  category: HubCategory;
  tagline: string;
  instructions: string[];
  minPlayers: number;
  maxPlayers: number;
  estimatedMinutes: string;
  defaultRounds: number;
  supportsTimer: boolean;
  iconName: string;
}

export interface HubSessionState {
  roomCode: string;
  hostId: string;
  gameId: HubGameId;
  category: HubCategory;
  playMode: HubPlayMode;
  status: HubRoomStatus;
  memberIds: string[];
  players: HubPlayer[];
  round: number;
  turnPlayerId: string;
  payload: Record<string, unknown>;
  rematchCount: number;
  clientUpdatedAt: number;
  createdAt: number;
}

export interface HubHistoryEntry {
  id: string;
  gameId: HubGameId;
  gameTitle: string;
  category: HubCategory;
  playMode: HubPlayMode;
  playerCount: number;
  winnerName: string;
  myScore: number;
  topScore: number;
  completedAt: number;
}

export interface HubHistoryRecord {
  profileId: string;
  totalMatches: number;
  totalWins: number;
  totalPoints: number;
  entries: HubHistoryEntry[];
}

export interface HubGameResultSummary {
  headline: string;
  subheadline: string;
  compatibilityPercent?: number;
  highlights: string[];
}

export interface HubGameComponentProps {
  session: HubSessionState;
  localPlayerId: string;
  isHost: boolean;
  onUpdateSession: (updater: (prev: HubSessionState) => HubSessionState) => void;
  onFinishGame: (summary: HubGameResultSummary, finalPlayers: HubPlayer[]) => void;
}
