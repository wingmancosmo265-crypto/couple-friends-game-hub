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

export function normalizeRoomCode(roomCode: string): string {
  return roomCode.trim().toUpperCase();
}

export function isSyntheticLocalPlayer(player: Player): boolean {
  return player.id.startsWith('p-local-') && !player.isHost;
}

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

  const normalizedCode = normalizeRoomCode(roomCode);

  return {
    roomCode: normalizedCode,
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
      quizMasterId: hostPlayer.id,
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
    const code = normalizeRoomCode(roomCode);
    if (!code) return null;
    const raw = localStorage.getItem(`${ROOM_STORAGE_PREFIX}${code}`);
    if (!raw) return null;
    return JSON.parse(raw) as RoomState;
  } catch {
    return null;
  }
}

export function saveRoomToStorage(state: RoomState): void {
  try {
    const code = normalizeRoomCode(state.roomCode);
    if (!code) return;
    localStorage.setItem(`${ROOM_STORAGE_PREFIX}${code}`, JSON.stringify({ ...state, roomCode: code }));
  } catch {
    // Ignore quota errors
  }
}

export async function joinRoomViaServer(
  roomCode: string,
  player: Player
): Promise<{ ok: true; state: RoomState } | { ok: false; error: string; status: number }> {
  const code = normalizeRoomCode(roomCode);
  try {
    const res = await fetch(`/api/rooms/${encodeURIComponent(code)}/join`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ player }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data?.state) {
      return {
        ok: false,
        error: typeof data?.error === 'string' ? data.error : `Room "${code}" was not found.`,
        status: res.status,
      };
    }
    return { ok: true, state: data.state as RoomState };
  } catch {
    return {
      ok: false,
      error: 'Could not reach room server right now.',
      status: 0,
    };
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
  private eventSource: EventSource | null = null;
  private sseConnected = false;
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
    this.roomCode = normalizeRoomCode(params.roomCode);
    this.localPlayerId = params.localPlayerId;
    this.isHost = params.isHost;
    this.connectionMode = params.connectionMode;
    this.latestState = params.initialState
      ? { ...params.initialState, roomCode: this.roomCode }
      : null;
    this.callbacks = params.callbacks;

    this.init();
  }

  private init() {
    if (this.latestState) {
      saveRoomToStorage(this.latestState);
    }

    // 1. Always initialize BroadcastChannel + localStorage listener so tabs always stay in sync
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

    // 2. Always attach same-origin SSE room relay so cross-device & incognito joins work seamlessly
    this.initServerRelay();

    if (this.connectionMode === 'passplay') {
      this.callbacks.onStatusChange('passplay');
      return;
    }

    if (this.connectionMode === 'local') {
      this.callbacks.onStatusChange('local');
      if (!this.isHost) {
        this.broadcastLocal({ type: 'STATE_REQUEST', senderId: this.localPlayerId });
      }
      return;
    }

    // 3. PeerJS WebRTC cross-device sync (enhanced by SSE relay fallback)
    this.initWebRTC();
  }

  private initServerRelay() {
    if (typeof EventSource === 'undefined') return;
    try {
      const es = new EventSource(`/api/rooms/${encodeURIComponent(this.roomCode)}/events`);
      this.eventSource = es;

      es.onopen = () => {
        if (this.destroyed) return;
        this.sseConnected = true;
        if (this.connectionMode === 'webrtc') {
          this.callbacks.onStatusChange(this.isHost ? 'webrtc-host' : 'webrtc-connected');
        }
      };

      es.onmessage = (event) => {
        if (this.destroyed || !event.data) return;
        try {
          const msg = JSON.parse(event.data) as SyncMessage;
          if (!msg || msg.senderId === this.localPlayerId) return;
          this.handleIncomingMessage(msg);
        } catch {
          // Ignore malformed frame
        }
      };

      es.onerror = () => {
        this.sseConnected = false;
      };
    } catch {
      // Non-fatal if EventSource unavailable
    }
  }

  private initWebRTC() {
    this.callbacks.onStatusChange(this.sseConnected ? (this.isHost ? 'webrtc-host' : 'webrtc-connected') : 'connecting');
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
              this.callbacks.onStatusChange(this.sseConnected ? 'webrtc-connected' : 'webrtc-fallback');
            }
          }, 5000);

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
              this.callbacks.onStatusChange(this.sseConnected ? 'webrtc-connected' : 'webrtc-fallback');
            }
          });

          conn.on('close', () => {
            if (!this.destroyed) {
              this.callbacks.onStatusChange(this.sseConnected ? 'webrtc-connected' : 'webrtc-fallback');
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

      peer.on('error', () => {
        if (this.destroyed) return;
        // Seamless server SSE relay remains active even if PeerJS public broker is unreachable
        this.callbacks.onStatusChange(
          this.sseConnected ? (this.isHost ? 'webrtc-host' : 'webrtc-connected') : 'webrtc-fallback'
        );
      });
    } catch {
      this.callbacks.onStatusChange(
        this.sseConnected ? (this.isHost ? 'webrtc-host' : 'webrtc-connected') : 'webrtc-fallback'
      );
    }
  }

  private handleIncomingMessage(msg: SyncMessage, fromPeerId?: string) {
    if (msg.type === 'STATE_SYNC') {
      if (!this.latestState || msg.state.updatedAt >= this.latestState.updatedAt) {
        this.latestState = msg.state;
        this.connectionMode = msg.state.connectionMode;
        saveRoomToStorage(msg.state);
        this.callbacks.onState(msg.state);
      }
      // If host receives a state update from a WebRTC client, relay to other WebRTC clients
      if (this.isHost && fromPeerId) {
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
        let nextPlayers = [...this.latestState.players];

        if (!exists) {
          const placeholderIdx = nextPlayers.findIndex(isSyntheticLocalPlayer);
          if (placeholderIdx !== -1 && this.latestState.connectionMode === 'passplay') {
            nextPlayers.splice(placeholderIdx, 1, msg.player);
          } else if (nextPlayers.length < maxPlayers) {
            nextPlayers.push(msg.player);
          }
        }

        const nextConnMode: ConnectionMode =
          this.latestState.connectionMode === 'passplay' ? 'local' : this.latestState.connectionMode;

        const nextState: RoomState = {
          ...this.latestState,
          roomCode: this.roomCode,
          connectionMode: nextConnMode,
          players: nextPlayers,
          updatedAt: Math.max(Date.now(), this.latestState.updatedAt + 1),
        };
        this.connectionMode = nextConnMode;
        this.callbacks.onState(nextState);
        this.publishState(nextState);
      }
    } else if (msg.type === 'PLAYER_LEAVE') {
      if (this.latestState && this.isHost) {
        const filtered = this.latestState.players.filter((p) => p.id !== msg.playerId);
        if (filtered.length !== this.latestState.players.length && filtered.length > 0) {
          const nextState: RoomState = {
            ...this.latestState,
            roomCode: this.roomCode,
            players: filtered,
            updatedAt: Math.max(Date.now(), this.latestState.updatedAt + 1),
          };
          this.callbacks.onState(nextState);
          this.publishState(nextState);
        }
      }
    } else if (msg.type === 'REACTION') {
      this.callbacks.onReaction(msg.reaction);
      if (this.isHost && fromPeerId) {
        this.relayWebRTC(msg, fromPeerId);
      }
    } else if (msg.type === 'CHAT_MESSAGE') {
      this.callbacks.onChatMessage?.(msg.message);
      if (this.isHost && fromPeerId) {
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

  private pushStateToServer(nextState: RoomState) {
    fetch(`/api/rooms/${encodeURIComponent(this.roomCode)}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ state: nextState, senderId: this.localPlayerId }),
    }).catch(() => {
      // Non-blocking fallback if offline
    });
  }

  private pushSignalToServer(msg: SyncMessage) {
    fetch(`/api/rooms/${encodeURIComponent(this.roomCode)}/signal`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(msg),
    }).catch(() => {
      // Non-blocking fallback if offline
    });
  }

  public syncExternalState(nextState: RoomState) {
    const normalized: RoomState = { ...nextState, roomCode: this.roomCode };
    if (
      !this.latestState ||
      normalized.updatedAt >= this.latestState.updatedAt ||
      normalized.players.length !== this.latestState.players.length
    ) {
      this.latestState = normalized;
      this.connectionMode = normalized.connectionMode;
      saveRoomToStorage(normalized);
    }
  }

  public publishState(nextState: RoomState) {
    const normalized: RoomState = { ...nextState, roomCode: this.roomCode };
    this.latestState = normalized;
    saveRoomToStorage(normalized);
    this.pushStateToServer(normalized);

    const msg: SyncMessage = {
      type: 'STATE_SYNC',
      state: normalized,
      senderId: this.localPlayerId,
    };
    this.broadcastLocal(msg);
    if (this.connectionMode !== 'passplay') {
      this.relayWebRTC(msg);
    }
  }

  public announceJoin(player: Player) {
    const msg: SyncMessage = {
      type: 'PLAYER_JOIN',
      player,
      senderId: this.localPlayerId,
    };
    this.broadcastLocal(msg);
    this.relayWebRTC(msg);
  }

  public announceLeave(playerId: string) {
    const msg: SyncMessage = {
      type: 'PLAYER_LEAVE',
      playerId,
      senderId: this.localPlayerId,
    };
    this.broadcastLocal(msg);
    this.relayWebRTC(msg);
    fetch(`/api/rooms/${encodeURIComponent(this.roomCode)}/leave`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ playerId }),
      keepalive: true,
    }).catch(() => {});
  }

  public sendReaction(reaction: FloatingReaction) {
    const msg: SyncMessage = {
      type: 'REACTION',
      reaction,
      senderId: this.localPlayerId,
    };
    this.broadcastLocal(msg);
    this.relayWebRTC(msg);
    this.pushSignalToServer(msg);
  }

  public sendChatMessage(message: ChatMessageItem) {
    const msg: SyncMessage = {
      type: 'CHAT_MESSAGE',
      message,
      senderId: this.localPlayerId,
    };
    this.broadcastLocal(msg);
    this.relayWebRTC(msg);
    this.pushSignalToServer(msg);
  }

  public destroy() {
    this.destroyed = true;
    try {
      this.eventSource?.close();
    } catch {
      // Ignore
    }
    this.eventSource = null;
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
