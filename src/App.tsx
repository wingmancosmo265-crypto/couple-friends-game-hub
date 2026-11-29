import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { LogIn, Moon, Sun, Volume2, VolumeX } from 'lucide-react';
import { AuthModal } from './components/AuthModal';
import { FloatingReactionsOverlay } from './components/FloatingReactionsOverlay';
import { HomeScreen } from './components/HomeScreen';
import { RoomChatDrawer } from './components/RoomChatDrawer';
import { PersistentRoomBar, RoomHub } from './components/RoomHub';
import { getModeTheme } from './components/ThemeHelpers';
import { CustomQuizGame } from './components/games/CustomQuizGame';
import { TicTacToeGame } from './components/games/TicTacToeGame';
import { TruthOrDareGame } from './components/games/TruthOrDareGame';
import { TwoTruthsLieGame } from './components/games/TwoTruthsLieGame';
import { WouldYouRatherGame } from './components/games/WouldYouRatherGame';
import {
  auth,
  leaveCloudRoom,
  loadOrCreateUserProfile,
  recordUserSessionStats,
  sendCloudChatMessage,
  signInWithGoogle,
  signOutUser,
  subscribeCloudChat,
  subscribeCloudRoomMembers,
  syncCloudRoomMembership,
  updateUserProfilePreferences,
} from './lib/firebase';
import {
  createInitialRoomState,
  generateRoomCode,
  loadRoomFromStorage,
  RoomSyncManager,
} from './lib/roomSync';
import { getSoundMuted, setSoundMuted, sfx } from './lib/sound';
import type {
  ChatMessageItem,
  ConnectionMode,
  FloatingReaction,
  GameId,
  GroupMode,
  Player,
  RoomState,
  SyncStatus,
  UserProfileData,
} from './types';

function createPlayerId(): string {
  return `p-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

export default function App() {
  const [darkMode, setDarkMode] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem('bondbox_theme');
      if (saved === 'dark') return true;
      if (saved === 'light') return false;
      return window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? false;
    } catch {
      return false;
    }
  });
  const [muted, setMuted] = useState<boolean>(() => getSoundMuted());
  const [homeMode, setHomeMode] = useState<GroupMode>('couples');

  // Firebase Auth & Profile state
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState<boolean>(false);
  const [userProfile, setUserProfile] = useState<UserProfileData | null>(null);
  const [authModalOpen, setAuthModalOpen] = useState<boolean>(false);
  const [authLoading, setAuthLoading] = useState<boolean>(false);
  const [authError, setAuthError] = useState<string | null>(null);

  // Room & Multiplayer state
  const [room, setRoom] = useState<RoomState | null>(null);
  const [localPlayerId, setLocalPlayerId] = useState<string>('');
  const [isHost, setIsHost] = useState<boolean>(false);
  const [syncStatus, setSyncStatus] = useState<SyncStatus>('idle');
  const [joinError, setJoinError] = useState<string | null>(null);
  const [copiedCode, setCopiedCode] = useState<boolean>(false);
  const [reactions, setReactions] = useState<FloatingReaction[]>([]);

  // Live In-Game Chat state (combines Firestore cloud chat + local/WebRTC room chat)
  const [chatOpen, setChatOpen] = useState<boolean>(false);
  const [unreadChatCount, setUnreadChatCount] = useState<boolean | number>(0);
  const [cloudMessages, setCloudMessages] = useState<ChatMessageItem[]>([]);
  const [cloudMemberUids, setCloudMemberUids] = useState<string[]>([]);
  const [cloudChatConnected, setCloudChatConnected] = useState<boolean>(false);

  const syncRef = useRef<RoomSyncManager | null>(null);
  const chatOpenRef = useRef<boolean>(false);
  const seenMsgIdsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    chatOpenRef.current = chatOpen;
    if (chatOpen) {
      setUnreadChatCount(0);
    }
  }, [chatOpen]);

  // Sync dark mode class on <html>
  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
    try {
      localStorage.setItem('bondbox_theme', darkMode ? 'dark' : 'light');
    } catch {
      // Ignore
    }
  }, [darkMode]);

  // Firebase Auth listener & automatic profile hydration
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      setAuthReady(true);

      if (!user) {
        setUserProfile(null);
        setCloudMessages([]);
        setCloudMemberUids([]);
        setCloudChatConnected(false);
        return;
      }

      try {
        const loaded = await loadOrCreateUserProfile(user, {
          avatar: '🦊',
          favoriteMode: homeMode,
        });
        setUserProfile(loaded);
        setHomeMode((prev) => (room ? prev : loaded.favoriteMode));
      } catch (err) {
        console.warn('[BondBox Auth] Could not load profile:', err);
      }
    });
    return () => unsub();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Cloud Firestore real-time room chat subscription when signed in & inside a room
  useEffect(() => {
    if (!authReady || !firebaseUser || !room?.roomCode) {
      setCloudMessages([]);
      setCloudMemberUids([]);
      setCloudChatConnected(false);
      return;
    }

    let cancelled = false;
    let unsubRoom: (() => void) | null = null;
    let unsubChat: (() => void) | null = null;

    const currentLocalPlayer =
      room.players.find((p) => p.id === localPlayerId) ?? room.players[0];
    const displayName = currentLocalPlayer?.name || userProfile?.displayName || 'Player';
    const avatar = currentLocalPlayer?.avatar || userProfile?.avatar || '🦊';

    (async () => {
      try {
        const uids = await syncCloudRoomMembership({
          roomCode: room.roomCode,
          mode: room.mode,
          uid: firebaseUser.uid,
          displayName,
          avatar,
        });
        if (cancelled) return;
        setCloudMemberUids(uids);
        setCloudChatConnected(true);

        unsubRoom = subscribeCloudRoomMembers(
          room.roomCode,
          (liveUids) => {
            if (!cancelled) setCloudMemberUids(liveUids);
          },
          () => {
            if (!cancelled) setCloudChatConnected(false);
          }
        );

        unsubChat = subscribeCloudChat(
          room.roomCode,
          firebaseUser.uid,
          (incomingCloud) => {
            if (cancelled) return;
            let newForeignCount = 0;
            for (const m of incomingCloud) {
              if (!seenMsgIdsRef.current.has(m.id)) {
                seenMsgIdsRef.current.add(m.id);
                if (m.senderUid !== firebaseUser.uid && !chatOpenRef.current) {
                  newForeignCount += 1;
                }
              }
            }
            if (newForeignCount > 0) {
              sfx.reaction();
              setUnreadChatCount((c) => Number(c) + newForeignCount);
            }
            setCloudMessages(incomingCloud);
          },
          () => {
            if (!cancelled) setCloudChatConnected(false);
          }
        );
      } catch (err) {
        console.warn('[BondBox Cloud Chat] Falling back to local room chat:', err);
        if (!cancelled) setCloudChatConnected(false);
      }
    })();

    return () => {
      cancelled = true;
      unsubRoom?.();
      unsubChat?.();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authReady, firebaseUser?.uid, room?.roomCode]);

  // Merge local/WebRTC room chatMessages + Firestore cloudMessages deduplicated by ID
  const mergedMessages = useMemo(() => {
    const map = new Map<string, ChatMessageItem>();
    for (const m of room?.chatMessages ?? []) {
      map.set(m.id, m);
    }
    for (const m of cloudMessages) {
      map.set(m.id, m);
    }
    return Array.from(map.values()).sort((a, b) => a.createdAt - b.createdAt);
  }, [room?.chatMessages, cloudMessages]);

  // Prune expired floating reactions
  useEffect(() => {
    if (reactions.length === 0) return;
    const t = window.setInterval(() => {
      const cutoff = Date.now() - 2200;
      setReactions((prev) => prev.filter((r) => r.createdAt > cutoff));
    }, 500);
    return () => window.clearInterval(t);
  }, [reactions.length]);

  const spawnReactionLocally = useCallback((reaction: FloatingReaction) => {
    setReactions((prev) => [...prev.slice(-18), reaction]);
  }, []);

  const teardownSync = useCallback(() => {
    if (syncRef.current) {
      syncRef.current.destroy();
      syncRef.current = null;
    }
    setSyncStatus('idle');
  }, []);

  useEffect(() => {
    return () => teardownSync();
  }, [teardownSync]);

  const appendLocalChatMessage = useCallback((msg: ChatMessageItem, isIncoming: boolean) => {
    const isNew = !seenMsgIdsRef.current.has(msg.id);
    seenMsgIdsRef.current.add(msg.id);

    setRoom((prev) => {
      if (!prev) return prev;
      const existing = prev.chatMessages ?? [];
      if (existing.some((m) => m.id === msg.id)) return prev;
      return {
        ...prev,
        chatMessages: [...existing.slice(-99), msg],
      };
    });

    if (isIncoming && isNew && !chatOpenRef.current) {
      sfx.reaction();
      setUnreadChatCount((c) => Number(c) + 1);
    }
  }, []);

  const attachSync = useCallback(
    (params: {
      roomCode: string;
      playerId: string;
      host: boolean;
      connectionMode: ConnectionMode;
      initialState: RoomState | null;
      joiningPlayer?: Player;
    }) => {
      teardownSync();
      const manager = new RoomSyncManager({
        roomCode: params.roomCode,
        localPlayerId: params.playerId,
        isHost: params.host,
        connectionMode: params.connectionMode,
        initialState: params.initialState,
        callbacks: {
          onState: (incoming) => {
            setRoom({
              ...incoming,
              chatMessages: Array.isArray(incoming.chatMessages) ? incoming.chatMessages : [],
            });
            setHomeMode(incoming.mode);
            setJoinError(null);
          },
          onReaction: (reaction) => {
            sfx.reaction();
            spawnReactionLocally(reaction);
          },
          onChatMessage: (message) => {
            appendLocalChatMessage(message, true);
          },
          onStatusChange: (status) => {
            setSyncStatus(status);
            if (
              params.joiningPlayer &&
              (status === 'local' || status === 'webrtc-connected')
            ) {
              manager.announceJoin(params.joiningPlayer);
            }
          },
        },
      });
      syncRef.current = manager;
      if (params.joiningPlayer && params.connectionMode === 'local') {
        manager.announceJoin(params.joiningPlayer);
      }
    },
    [appendLocalChatMessage, spawnReactionLocally, teardownSync]
  );

  const updateRoom = useCallback((updater: (prev: RoomState) => RoomState) => {
    setRoom((prev) => {
      if (!prev) return prev;
      const next = { ...updater(prev), updatedAt: Date.now() };
      syncRef.current?.publishState(next);
      return next;
    });
  }, []);

  const handleSignInGoogle = async () => {
    setAuthLoading(true);
    setAuthError(null);
    try {
      await signInWithGoogle();
      sfx.join();
      setAuthModalOpen(false);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Google sign-in was cancelled.';
      if (!msg.includes('popup-closed-by-user')) {
        setAuthError('Could not complete Google sign-in. Please allow popups and try again.');
      }
    } finally {
      setAuthLoading(false);
    }
  };

  const handleSignOut = async () => {
    await signOutUser();
    setUserProfile(null);
  };

  const handleSaveProfile = async (updates: {
    displayName: string;
    avatar: string;
    favoriteMode: GroupMode;
  }) => {
    if (!firebaseUser || !userProfile) return;
    await updateUserProfilePreferences(firebaseUser.uid, updates);
    setUserProfile({
      ...userProfile,
      displayName: updates.displayName,
      avatar: updates.avatar,
      favoriteMode: updates.favoriteMode,
    });
    if (!room) {
      setHomeMode(updates.favoriteMode);
    }
  };

  const handleCreateRoom = ({
    mode,
    nickname,
    avatar,
    connectionMode,
  }: {
    mode: GroupMode;
    nickname: string;
    avatar: string;
    connectionMode: ConnectionMode;
  }) => {
    const code = generateRoomCode();
    const playerId = createPlayerId();
    const hostPlayer: Player = {
      id: playerId,
      name: nickname,
      avatar,
      score: 0,
      isHost: true,
      joinedAt: Date.now(),
    };

    const initialState = createInitialRoomState({
      roomCode: code,
      mode,
      connectionMode,
      hostPlayer,
    });

    seenMsgIdsRef.current.clear();
    setUnreadChatCount(0);
    setChatOpen(false);
    setJoinError(null);
    setLocalPlayerId(playerId);
    setIsHost(true);
    setHomeMode(mode);
    setRoom(initialState);

    attachSync({
      roomCode: code,
      playerId,
      host: true,
      connectionMode,
      initialState,
    });
    syncRef.current?.publishState(initialState);
  };

  const handleJoinRoom = ({
    roomCode,
    nickname,
    avatar,
    connectionMode,
  }: {
    roomCode: string;
    nickname: string;
    avatar: string;
    connectionMode: ConnectionMode;
  }) => {
    const code = roomCode.trim().toUpperCase();
    const playerId = createPlayerId();
    const joiningPlayer: Player = {
      id: playerId,
      name: nickname,
      avatar,
      score: 0,
      isHost: false,
      joinedAt: Date.now(),
    };

    seenMsgIdsRef.current.clear();
    setUnreadChatCount(0);
    setChatOpen(false);

    const cached = loadRoomFromStorage(code);

    if (connectionMode === 'local') {
      if (!cached) {
        setJoinError(
          `Room "${code}" wasn’t found in this browser. Create the room in another tab first, or switch to Cross-Device (WebRTC).`
        );
        return;
      }

      const maxPlayers = cached.mode === 'couples' ? 2 : 8;
      if (cached.players.length >= maxPlayers) {
        setJoinError(`Room "${code}" is full (${maxPlayers}/${maxPlayers} players).`);
        return;
      }

      const updated: RoomState = {
        ...cached,
        chatMessages: Array.isArray(cached.chatMessages) ? cached.chatMessages : [],
        connectionMode: cached.connectionMode === 'passplay' ? 'local' : cached.connectionMode,
        players: [...cached.players, joiningPlayer],
        updatedAt: Date.now(),
      };

      setJoinError(null);
      setLocalPlayerId(playerId);
      setIsHost(false);
      setHomeMode(updated.mode);
      setRoom(updated);

      attachSync({
        roomCode: code,
        playerId,
        host: false,
        connectionMode: 'local',
        initialState: updated,
        joiningPlayer,
      });
      syncRef.current?.publishState(updated);
      return;
    }

    setJoinError(null);
    setLocalPlayerId(playerId);
    setIsHost(false);

    if (cached) {
      const maxPlayers = cached.mode === 'couples' ? 2 : 8;
      const alreadyIn = cached.players.some((p) => p.id === playerId);
      const nextRoom: RoomState =
        !alreadyIn && cached.players.length < maxPlayers
          ? {
              ...cached,
              chatMessages: Array.isArray(cached.chatMessages) ? cached.chatMessages : [],
              players: [...cached.players, joiningPlayer],
              updatedAt: Date.now(),
            }
          : {
              ...cached,
              chatMessages: Array.isArray(cached.chatMessages) ? cached.chatMessages : [],
            };
      setRoom(nextRoom);
      setHomeMode(nextRoom.mode);
      attachSync({
        roomCode: code,
        playerId,
        host: false,
        connectionMode: 'webrtc',
        initialState: nextRoom,
        joiningPlayer,
      });
      syncRef.current?.publishState(nextRoom);
    } else {
      const placeholder = createInitialRoomState({
        roomCode: code,
        mode: homeMode,
        connectionMode: 'webrtc',
        hostPlayer: joiningPlayer,
      });
      setRoom(placeholder);
      attachSync({
        roomCode: code,
        playerId,
        host: false,
        connectionMode: 'webrtc',
        initialState: null,
        joiningPlayer,
      });
    }
  };

  const handleLeaveRoom = async () => {
    if (room && firebaseUser) {
      // Save earned session score to persistent user profile if points > 0
      const me = room.players.find((p) => p.id === localPlayerId);
      if (userProfile && me && me.score > 0) {
        recordUserSessionStats(firebaseUser.uid, userProfile, me.score)
          .then((updated) => setUserProfile(updated))
          .catch(() => {});
      }
      leaveCloudRoom({ roomCode: room.roomCode, uid: firebaseUser.uid }).catch(() => {});
    }

    teardownSync();
    setChatOpen(false);
    setUnreadChatCount(0);
    setCloudMessages([]);
    setCloudMemberUids([]);
    setRoom(null);
    setIsHost(false);
    setLocalPlayerId('');
  };

  const handleCopyCode = async () => {
    if (!room) return;
    sfx.click();
    try {
      await navigator.clipboard.writeText(room.roomCode);
    } catch {
      const input = document.createElement('input');
      input.value = room.roomCode;
      document.body.appendChild(input);
      input.select();
      document.execCommand('copy');
      document.body.removeChild(input);
    }
    setCopiedCode(true);
    window.setTimeout(() => setCopiedCode(false), 1800);
  };

  const handleSendReaction = (emoji: string) => {
    if (!room) return;
    sfx.reaction();
    const sender = room.players.find((p) => p.id === localPlayerId) ?? room.players[0];
    const reaction: FloatingReaction = {
      id: `rx-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      emoji,
      senderName: sender?.name ?? 'Player',
      x: 15 + Math.random() * 70,
      driftX: Math.round((Math.random() - 0.5) * 60),
      createdAt: Date.now(),
    };
    spawnReactionLocally(reaction);
    syncRef.current?.sendReaction(reaction);
  };

  const handleSendChatMessage = ({
    text,
    kind,
    sender,
  }: {
    text: string;
    kind: 'chat' | 'quick';
    sender: Player;
  }) => {
    if (!room) return;
    const messageId = `msg-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
    const item: ChatMessageItem = {
      id: messageId,
      senderId: sender.id,
      senderUid: firebaseUser?.uid,
      senderName: sender.name.slice(0, 24),
      senderAvatar: sender.avatar.slice(0, 12),
      text: text.trim().slice(0, 400),
      kind,
      createdAt: Date.now(),
      source: cloudChatConnected && firebaseUser ? 'cloud' : 'local',
    };

    // Immediate optimistic local + BroadcastChannel/WebRTC broadcast
    seenMsgIdsRef.current.add(messageId);
    updateRoom((prev) => ({
      ...prev,
      chatMessages: [...(prev.chatMessages ?? []).slice(-99), item],
    }));
    syncRef.current?.sendChatMessage(item);

    // Real-time cloud persistence via Firestore when signed in
    if (firebaseUser && cloudChatConnected) {
      sendCloudChatMessage({
        roomCode: room.roomCode,
        messageId,
        senderUid: firebaseUser.uid,
        senderName: item.senderName,
        senderAvatar: item.senderAvatar,
        text: item.text,
        kind: item.kind,
        participantUids:
          cloudMemberUids.length > 0 ? cloudMemberUids : [firebaseUser.uid],
      }).catch((err) => {
        console.warn('[BondBox Cloud Chat] Send failed, kept in local room sync:', err);
      });
    }
  };

  const handleToggleConnectionMode = (nextConn: ConnectionMode) => {
    if (!room) return;
    const maxPlayers = room.mode === 'couples' ? 2 : 8;
    let nextPlayers = room.players;
    if (nextConn === 'passplay' && nextPlayers.length < 2) {
      nextPlayers = [
        ...nextPlayers,
        {
          id: createPlayerId(),
          name: room.mode === 'couples' ? 'Partner' : 'Player 2',
          avatar: room.mode === 'couples' ? '🦋' : '🐼',
          score: 0,
          isHost: false,
          joinedAt: Date.now(),
        },
      ].slice(0, maxPlayers);
    }

    const nextRoom: RoomState = {
      ...room,
      connectionMode: nextConn,
      players: nextPlayers,
      updatedAt: Date.now(),
    };

    setRoom(nextRoom);
    attachSync({
      roomCode: nextRoom.roomCode,
      playerId: localPlayerId,
      host: isHost,
      connectionMode: nextConn,
      initialState: nextRoom,
    });
    syncRef.current?.publishState(nextRoom);
  };

  const handleAddLocalPlayer = (name: string, avatar: string) => {
    updateRoom((prev) => {
      const maxPlayers = prev.mode === 'couples' ? 2 : 8;
      if (prev.players.length >= maxPlayers) return prev;
      return {
        ...prev,
        players: [
          ...prev.players,
          {
            id: createPlayerId(),
            name,
            avatar,
            score: 0,
            isHost: false,
            joinedAt: Date.now(),
          },
        ],
      };
    });
  };

  const handleRemoveLocalPlayer = (playerId: string) => {
    updateRoom((prev) => {
      if (prev.players.length <= 2) return prev;
      return {
        ...prev,
        players: prev.players.filter((p) => p.id !== playerId),
      };
    });
  };

  const handleRenameLocalPlayer = (playerId: string, name: string) => {
    updateRoom((prev) => ({
      ...prev,
      players: prev.players.map((p) => (p.id === playerId ? { ...p, name } : p)),
    }));
  };

  const handleSelectGame = (game: GameId) => {
    updateRoom((prev) => ({
      ...prev,
      activeGame: game,
    }));
  };

  const activeMode = room?.mode ?? homeMode;
  const theme = getModeTheme(activeMode);

  const navItems: Array<{ id: GameId; label: string }> = [
    { id: 'hub', label: 'Lobby' },
    { id: 'quiz', label: 'Quiz Show' },
    { id: 'tictactoe', label: 'Tic-Tac-Toe' },
    { id: 'wyr', label: 'Would You Rather' },
    { id: 'tod', label: 'Truth or Dare' },
    { id: 'twotruths', label: 'Two Truths' },
  ];

  return (
    <div className={`min-h-screen transition-colors duration-300 ${theme.pageBg}`}>
      {/* Single-Row Compact Top Bar (56px height, 3-zone contract) */}
      <header
        className={`sticky top-0 z-40 h-14 backdrop-blur-md bg-white/85 dark:bg-slate-950/80 border-b ${theme.border}`}
      >
        <div className="max-w-6xl mx-auto h-full px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4 sm:gap-6">
          {/* Zone 1: Single-line Brand Wordmark */}
          <button
            type="button"
            onClick={() => {
              sfx.click();
              if (room) {
                handleSelectGame('hub');
              }
            }}
            className="font-display text-xl font-extrabold tracking-tight whitespace-nowrap shrink-0 cursor-pointer flex items-center gap-1.5"
          >
            <span className={theme.accentText}>Bond</span>
            <span>Box</span>
          </button>

          {/* Zone 2: Clean Single-Line Text Nav Links */}
          {room ? (
            <nav
              aria-label="Room game navigation"
              className="hidden md:flex items-center gap-5 text-sm font-medium overflow-x-auto"
            >
              {navItems.map((item) => {
                const active = room.activeGame === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      sfx.click();
                      handleSelectGame(item.id);
                    }}
                    className={`whitespace-nowrap shrink-0 transition-colors cursor-pointer py-1 ${
                      active
                        ? `${theme.accentText} font-semibold underline decoration-2 underline-offset-6`
                        : 'text-stone-600 dark:text-slate-300 hover:text-stone-900 dark:hover:text-white'
                    }`}
                  >
                    {item.label}
                  </button>
                );
              })}
            </nav>
          ) : (
            <nav
              aria-label="Mode preview navigation"
              className="hidden sm:flex items-center gap-6 text-sm font-medium"
            >
              <button
                type="button"
                onClick={() => {
                  sfx.click();
                  setHomeMode('couples');
                }}
                className={`whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  homeMode === 'couples'
                    ? 'text-rose-600 dark:text-rose-400 font-semibold underline decoration-2 underline-offset-6'
                    : 'text-stone-600 dark:text-slate-300 hover:text-stone-900 dark:hover:text-white'
                }`}
              >
                Couples Mode
              </button>
              <button
                type="button"
                onClick={() => {
                  sfx.click();
                  setHomeMode('friends');
                }}
                className={`whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  homeMode === 'friends'
                    ? 'text-indigo-600 dark:text-indigo-400 font-semibold underline decoration-2 underline-offset-6'
                    : 'text-stone-600 dark:text-slate-300 hover:text-stone-900 dark:hover:text-white'
                }`}
              >
                Friends Mode
              </button>
            </nav>
          )}

          {/* Zone 3: Sound Mute, Theme Toggle & Google Account */}
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => {
                const nextMuted = !muted;
                setMuted(nextMuted);
                setSoundMuted(nextMuted);
                if (!nextMuted) sfx.click();
              }}
              aria-label={muted ? 'Unmute sound effects' : 'Mute sound effects'}
              title={muted ? 'Unmute sounds' : 'Mute sounds'}
              className="min-h-[40px] min-w-[40px] rounded-xl flex items-center justify-center text-stone-600 dark:text-slate-300 hover:bg-stone-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
            >
              {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
            </button>

            <button
              type="button"
              onClick={() => {
                sfx.click();
                setDarkMode((d) => !d);
              }}
              aria-label={darkMode ? 'Switch to light mode' : 'Switch to dark mode'}
              title={darkMode ? 'Light mode' : 'Dark mode'}
              className="min-h-[40px] min-w-[40px] rounded-xl flex items-center justify-center text-stone-600 dark:text-slate-300 hover:bg-stone-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
            >
              {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>

            <button
              type="button"
              onClick={() => {
                sfx.click();
                setAuthError(null);
                setAuthModalOpen(true);
              }}
              className={`min-h-[40px] px-3 rounded-xl text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                userProfile ? theme.secondaryBtn : theme.primaryBtn
              }`}
            >
              {userProfile ? (
                <>
                  <span className="text-base leading-none">{userProfile.avatar}</span>
                  <span className="max-w-[84px] truncate">{userProfile.displayName}</span>
                </>
              ) : (
                <>
                  <LogIn className="w-3.5 h-3.5" />
                  <span>Sign In</span>
                </>
              )}
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      {!room ? (
        <HomeScreen
          selectedMode={homeMode}
          onSelectMode={setHomeMode}
          onCreateRoom={handleCreateRoom}
          onJoinRoom={handleJoinRoom}
          joinError={joinError}
          onClearJoinError={() => setJoinError(null)}
          userProfile={userProfile}
          onOpenAuthModal={() => {
            setAuthError(null);
            setAuthModalOpen(true);
          }}
        />
      ) : (
        <>
          <PersistentRoomBar
            room={room}
            localPlayerId={localPlayerId}
            syncStatus={syncStatus}
            onCopyCode={handleCopyCode}
            copiedCode={copiedCode}
            onSendReaction={handleSendReaction}
            onSelectGame={handleSelectGame}
            onLeaveRoom={handleLeaveRoom}
          />

          {room.activeGame === 'hub' && (
            <RoomHub
              room={room}
              localPlayerId={localPlayerId}
              isHost={isHost}
              onSelectGame={handleSelectGame}
              onToggleConnectionMode={handleToggleConnectionMode}
              onAddLocalPlayer={handleAddLocalPlayer}
              onRemoveLocalPlayer={handleRemoveLocalPlayer}
              onRenameLocalPlayer={handleRenameLocalPlayer}
            />
          )}

          {room.activeGame === 'quiz' && (
            <CustomQuizGame
              room={room}
              localPlayerId={localPlayerId}
              onUpdateRoom={updateRoom}
              onExitToHub={() => handleSelectGame('hub')}
            />
          )}

          {room.activeGame === 'tictactoe' && (
            <TicTacToeGame
              room={room}
              localPlayerId={localPlayerId}
              onUpdateRoom={updateRoom}
              onExitToHub={() => handleSelectGame('hub')}
            />
          )}

          {room.activeGame === 'wyr' && (
            <WouldYouRatherGame
              room={room}
              localPlayerId={localPlayerId}
              onUpdateRoom={updateRoom}
              onExitToHub={() => handleSelectGame('hub')}
            />
          )}

          {room.activeGame === 'tod' && (
            <TruthOrDareGame
              room={room}
              localPlayerId={localPlayerId}
              onUpdateRoom={updateRoom}
              onExitToHub={() => handleSelectGame('hub')}
            />
          )}

          {room.activeGame === 'twotruths' && (
            <TwoTruthsLieGame
              room={room}
              localPlayerId={localPlayerId}
              onUpdateRoom={updateRoom}
              onExitToHub={() => handleSelectGame('hub')}
            />
          )}

          {/* Live In-Game Room Chat Drawer (available across lobby & all 5 games) */}
          <RoomChatDrawer
            room={room}
            messages={mergedMessages}
            localPlayerId={localPlayerId}
            signedInUid={firebaseUser?.uid ?? null}
            cloudConnected={cloudChatConnected}
            isOpen={chatOpen}
            unreadCount={Number(unreadChatCount)}
            onOpenChange={setChatOpen}
            onSendMessage={handleSendChatMessage}
            onOpenAuthModal={() => {
              setAuthError(null);
              setAuthModalOpen(true);
            }}
          />
        </>
      )}

      {/* Synced Floating Emoji Reactions */}
      <FloatingReactionsOverlay reactions={reactions} />

      {/* Google Login & Player Profile Modal */}
      <AuthModal
        isOpen={authModalOpen}
        onClose={() => setAuthModalOpen(false)}
        mode={activeMode}
        profile={userProfile}
        authLoading={authLoading}
        authError={authError}
        onSignInGoogle={handleSignInGoogle}
        onSignOut={handleSignOut}
        onSaveProfile={handleSaveProfile}
      />
    </div>
  );
}
