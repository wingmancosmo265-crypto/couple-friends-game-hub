import Peer, { type DataConnection } from 'peerjs';
import { createStarterQuiz, WYR_DECKS } from '../data/prompts';
import type {
  ChatMessageItem,
  ConnectionMode,
  FloatingReaction,
  GroupMode,
  Player,
  RoomState,
  SyncMessage,
  SyncStatus,
} from '../types';

const ROOM_STORAGE_PREFIX = 'bondbox_room_v1_';
const CHANNEL_PREFIX = 'bondbox_sync_v1_';
const PEER_PREFIX = 'bondbox-room-v1-';

export function generateRoomCode(): string {
  const letters = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const digits = '23456789';
  let code = '';
  for (let i = 0; i < 3; i++) {
    code += letters[Math.floor(Math.random() * letters.length)];
  }
  for (let i = 0; i < 3; i++) {
    code += digits[Math.floor(Math.random() * digits.length)];
  }
  return code;
}

export function createInitialRoomState(params: {
  roomCode: string;
  mode: GroupMode;
  connectionMode: ConnectionMode;
  hostPlayer: Player;
}): RoomState {
  const { roomCode, mode, connectionMode, hostPlayer } = params;
  const now = Date.now();
  const starterQuiz = createStarterQuiz(mode);

  const initialPlayers: Player[] =
    connectionMode === 'passplay'
      ? [
          hostPlayer,
          {
            id: `p-local-${now + 1}`,
            name: mode === 'couples' ? 'Partner' : 'Player 2',
            avatar: mode === 'couples' ? '🦋' : '🐼',
            score: 0,
            isHost: false,
            joinedAt: now + 1,
          },
        ]
      : [hostPlayer];

  const p0 = initialPlayers[0].id;
  const p1 = initialPlayers[1]?.id ?? '';

  return {
    roomCode,
    mode,
    connectionMode,
    activeGame: 'hub',
    players: initialPlayers,
    chatMessages: [],
    compatibilityScore: 84,
    compatibilitySamples: 0,
    createdAt: now,
    updatedAt: now,
    quiz: {
      phase: 'setup',
      title: starterQuiz.title,
      timerSeconds: 20,
      questions: starterQuiz.questions,
      currentIndex: 0,
      questionStartedAt: 0,
      answers: {},
      streaks: {},
      roundPoints: {},
      totalGamePoints: {},
      correctCounts: {},
      passPlayTurnIndex: 0,
      passPlayReady: false,
      scoreCommitted: false,
    },
    tictactoe: {
      board: Array(9).fill(null),
      infiniteMode: true,
      movesByPlayer: {},
      activePlayers: [p0, p1],
      queue: [],
      currentTurnIndex: 0,
      winnerId: null,
      winningLine: null,
      isDraw: false,
      roundWins: {},
      roundNumber: 1,
    },
    wyr: {
      deck: [...WYR_DECKS[mode]],
      currentIndex: 0,
      votes: {},
      revealed: false,
      matchesCount: 0,
      roundsCompleted: 0,
      passPlayTurnIndex: 0,
      passPlayReady: false,
    },
    tod: {
      intensity: 'fun',
      activePlayerId: p0,
      chosenKind: null,
      currentCard: null,
      cardFlipped: false,
      wheelAngle: 0,
      isSpinning: false,
      usedCardIds: [],
      extraCards: [],
      completedCount: 0,
      turnCounter: 0,
    },
    twotruths: {
      phase: 'submit',
      submissions: {},
      spotlightOrder: [],
      spotlightIndex: 0,
      votes: {},
      roundPoints: {},
      totalGamePoints: {},
      passPlayIndex: 0,
      passPlayReady: false,
      scoreCommitted: false,
    },
  };
}

export function loadRoomFromStorage(roomCode: string): RoomState | null {
  try {
    const raw = localStorage.getItem(`${ROOM_STORAGE_PREFIX}${roomCode.toUpperCase()}`);
    if (!raw) return null;
    return JSON.parse(raw) as RoomState;
  } catch {
    return null;
  }
}

export function saveRoomToStorage(state: RoomState): void {
  try {
    localStorage.setItem(`${ROOM_STORAGE_PREFIX}${state.roomCode.toUpperCase()}`, JSON.stringify(state));
  } catch {
    // Ignore quota errors
  }
}

export interface RoomSyncCallbacks {
  onState: (state: RoomState) => void;
  onReaction: (reaction: FloatingReaction) => void;
  onChatMessage?: (message: ChatMessageItem) => void;
  onStatusChange: (status: SyncStatus) => void;
  onError?: (msg: string) => void;
}

export class RoomSyncManager {
  private roomCode: string;
  private localPlayerId: string;
  private isHost: boolean;
  private connectionMode: ConnectionMode;
  private callbacks: RoomSyncCallbacks;
  private channel: BroadcastChannel | null = null;
  private peer: Peer | null = null;
  private hostConn: DataConnection | null = null;
  private clientConns: Map<string, DataConnection> = new Map();
  private storageHandler: ((e: StorageEvent) => void) | null = null;
  private destroyed = false;
  private latestState: RoomState | null = null;

  constructor(params: {
    roomCode: string;
    localPlayerId: string;
    isHost: boolean;
    connectionMode: ConnectionMode;
    initialState: RoomState | null;
    callbacks: RoomSyncCallbacks;
  }) {
    this.roomCode = params.roomCode.toUpperCase();
    this.localPlayerId = params.localPlayerId;
    this.isHost = params.isHost;
    this.connectionMode = params.connectionMode;
    this.latestState = params.initialState;
    this.callbacks = params.callbacks;

    this.init();
  }

  private init() {
    if (this.connectionMode === 'passplay') {
      if (this.latestState) saveRoomToStorage(this.latestState);
      this.callbacks.onStatusChange('passplay');
      return;
    }

    // 1. Always initialize BroadcastChannel + localStorage listener for instant multi-tab sync
    if (typeof BroadcastChannel !== 'undefined') {
      this.channel = new BroadcastChannel(`${CHANNEL_PREFIX}${this.roomCode}`);
      this.channel.onmessage = (event: MessageEvent<SyncMessage>) => {
        if (!event.data || event.data.senderId === this.localPlayerId) return;
        this.handleIncomingMessage(event.data);
      };
    }

    this.storageHandler = (e: StorageEvent) => {
      if (e.key === `${ROOM_STORAGE_PREFIX}${this.roomCode}` && e.newValue) {
        try {
          const next = JSON.parse(e.newValue) as RoomState;
          if (!this.latestState || next.updatedAt > this.latestState.updatedAt) {
            this.latestState = next;
            this.callbacks.onState(next);
          }
        } catch {
          // Ignore malformed JSON
        }
      }
    };
    window.addEventListener('storage', this.storageHandler);

    if (this.connectionMode === 'local') {
      this.callbacks.onStatusChange('local');
      if (!this.isHost) {
        this.broadcastLocal({ type: 'STATE_REQUEST', senderId: this.localPlayerId });
      }
      return;
    }

    // 2. PeerJS WebRTC cross-device sync
    this.initWebRTC();
  }

  private initWebRTC() {
    this.callbacks.onStatusChange('connecting');
    const hostPeerId = `${PEER_PREFIX}${this.roomCode}`;

    try {
      const peer = this.isHost ? new Peer(hostPeerId) : new Peer();
      this.peer = peer;

      peer.on('open', () => {
        if (this.destroyed) return;
        if (this.isHost) {
          this.callbacks.onStatusChange('webrtc-host');
        } else {
          const conn = peer.connect(hostPeerId, { reliable: true });
          this.hostConn = conn;

          const connectTimeout = window.setTimeout(() => {
            if (!conn.open && !this.destroyed) {
              this.callbacks.onStatusChange('webrtc-fallback');
            }
          }, 7000);

          conn.on('open', () => {
            window.clearTimeout(connectTimeout);
            if (this.destroyed) return;
            this.callbacks.onStatusChange('webrtc-connected');
            conn.send({ type: 'STATE_REQUEST', senderId: this.localPlayerId } satisfies SyncMessage);
          });

          conn.on('data', (raw) => {
            const msg = raw as SyncMessage;
            if (!msg || msg.senderId === this.localPlayerId) return;
            this.handleIncomingMessage(msg);
          });

          conn.on('error', () => {
            window.clearTimeout(connectTimeout);
            if (!this.destroyed) {
              this.callbacks.onStatusChange('webrtc-fallback');
            }
          });

          conn.on('close', () => {
            if (!this.destroyed) {
              this.callbacks.onStatusChange('webrtc-fallback');
            }
          });
        }
      });

      if (this.isHost) {
        peer.on('connection', (conn) => {
          this.clientConns.set(conn.peer, conn);
          conn.on('open', () => {
            if (this.latestState) {
              conn.send({
                type: 'STATE_SYNC',
                state: this.latestState,
                senderId: this.localPlayerId,
              } satisfies SyncMessage);
            }
          });
          conn.on('data', (raw) => {
            const msg = raw as SyncMessage;
            if (!msg || msg.senderId === this.localPlayerId) return;
            this.handleIncomingMessage(msg, conn.peer);
          });
          conn.on('close', () => {
            this.clientConns.delete(conn.peer);
          });
        });
      }

      peer.on('error', (err) => {
        if (this.destroyed) return;
        console.warn('[BondBox WebRTC]', err?.type || err);
        this.callbacks.onStatusChange('webrtc-fallback');
        if (this.callbacks.onError) {
          this.callbacks.onError('Cross-device WebRTC unavailable right now — local multi-tab sync remains active.');
        }
      });
    } catch {
      this.callbacks.onStatusChange('webrtc-fallback');
    }
  }

  private handleIncomingMessage(msg: SyncMessage, fromPeerId?: string) {
    if (msg.type === 'STATE_SYNC') {
      if (!this.latestState || msg.state.updatedAt >= this.latestState.updatedAt) {
        this.latestState = msg.state;
        saveRoomToStorage(msg.state);
        this.callbacks.onState(msg.state);
      }
      // If host receives a state update from a client, relay to all other WebRTC clients
      if (this.isHost) {
        this.relayWebRTC(msg, fromPeerId);
      }
    } else if (msg.type === 'STATE_REQUEST') {
      if (this.latestState && (this.isHost || this.connectionMode === 'local')) {
        const reply: SyncMessage = {
          type: 'STATE_SYNC',
          state: this.latestState,
          senderId: this.localPlayerId,
        };
        this.broadcastLocal(reply);
        if (fromPeerId) {
          const conn = this.clientConns.get(fromPeerId);
          if (conn?.open) conn.send(reply);
        }
      }
    } else if (msg.type === 'PLAYER_JOIN') {
      if (this.latestState && this.isHost) {
        const exists = this.latestState.players.some((p) => p.id === msg.player.id);
        const maxPlayers = this.latestState.mode === 'couples' ? 2 : 8;
        if (!exists && this.latestState.players.length < maxPlayers) {
          const nextState: RoomState = {
            ...this.latestState,
            players: [...this.latestState.players, msg.player],
            updatedAt: Date.now(),
          };
          this.publishState(nextState);
        } else {
          this.publishState(this.latestState);
        }
      }
    } else if (msg.type === 'PLAYER_LEAVE') {
      if (this.latestState && this.isHost) {
        const filtered = this.latestState.players.filter((p) => p.id !== msg.playerId);
        if (filtered.length !== this.latestState.players.length && filtered.length > 0) {
          const nextState: RoomState = {
            ...this.latestState,
            players: filtered,
            updatedAt: Date.now(),
          };
          this.publishState(nextState);
        }
      }
    } else if (msg.type === 'REACTION') {
      this.callbacks.onReaction(msg.reaction);
      if (this.isHost) {
        this.relayWebRTC(msg, fromPeerId);
      }
    } else if (msg.type === 'CHAT_MESSAGE') {
      this.callbacks.onChatMessage?.(msg.message);
      if (this.isHost) {
        this.relayWebRTC(msg, fromPeerId);
      }
    }
  }

  private broadcastLocal(msg: SyncMessage) {
    try {
      this.channel?.postMessage(msg);
    } catch {
      // Ignore closed channel
    }
  }

  private relayWebRTC(msg: SyncMessage, excludePeerId?: string) {
    if (this.isHost) {
      for (const [peerId, conn] of this.clientConns.entries()) {
        if (peerId !== excludePeerId && conn.open) {
          try {
            conn.send(msg);
          } catch {
            // Ignore dropped peer
          }
        }
      }
    } else if (this.hostConn?.open) {
      try {
        this.hostConn.send(msg);
      } catch {
        // Ignore
      }
    }
  }

  public publishState(nextState: RoomState) {
    this.latestState = nextState;
    saveRoomToStorage(nextState);
    if (this.connectionMode === 'passplay') return;

    const msg: SyncMessage = {
      type: 'STATE_SYNC',
      state: nextState,
      senderId: this.localPlayerId,
    };
    this.broadcastLocal(msg);
    this.relayWebRTC(msg);
  }

  public announceJoin(player: Player) {
    if (this.connectionMode === 'passplay') return;
    const msg: SyncMessage = {
      type: 'PLAYER_JOIN',
      player,
      senderId: this.localPlayerId,
    };
    this.broadcastLocal(msg);
    this.relayWebRTC(msg);
  }

  public sendReaction(reaction: FloatingReaction) {
    if (this.connectionMode === 'passplay') return;
    const msg: SyncMessage = {
      type: 'REACTION',
      reaction,
      senderId: this.localPlayerId,
    };
    this.broadcastLocal(msg);
    this.relayWebRTC(msg);
  }

  public sendChatMessage(message: ChatMessageItem) {
    if (this.connectionMode === 'passplay') return;
    const msg: SyncMessage = {
      type: 'CHAT_MESSAGE',
      message,
      senderId: this.localPlayerId,
    };
    this.broadcastLocal(msg);
    this.relayWebRTC(msg);
  }

  public destroy() {
    this.destroyed = true;
    try {
      this.channel?.close();
    } catch {
      // Ignore
    }
    if (this.storageHandler) {
      window.removeEventListener('storage', this.storageHandler);
    }
    for (const conn of this.clientConns.values()) {
      try {
        conn.close();
      } catch {
        // Ignore
      }
    }
    this.clientConns.clear();
    try {
      this.hostConn?.close();
    } catch {
      // Ignore
    }
    try {
      this.peer?.destroy();
    } catch {
      // Ignore
    }
  }
}
