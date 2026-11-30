import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { LogIn, Moon, Sun, Volume2, VolumeX } from 'lucide-react';
import { AchievementToast } from './components/AchievementToast';
import { FloatingReactionsOverlay } from './components/FloatingReactionsOverlay';
import { HomeScreen } from './components/HomeScreen';
import { LoginModal } from './components/LoginModal';
import { PlayerJoinToast, type PlayerActivityNotice } from './components/PlayerJoinToast';
import { ProfileModal } from './components/ProfileModal';
import { RoomChatDrawer } from './components/RoomChatDrawer';
import { PersistentRoomBar, RoomHub } from './components/RoomHub';
import { getModeTheme } from './components/ThemeHelpers';
import { CustomQuizGame } from './components/games/CustomQuizGame';
import { TicTacToeGame } from './components/games/TicTacToeGame';
import { TruthOrDareGame } from './components/games/TruthOrDareGame';
import { TwoTruthsLieGame } from './components/games/TwoTruthsLieGame';
import { GamingHub } from './gamingHub/components/GamingHub';
import { readHubRoomCodeFromUrl } from './gamingHub/services/hubFirebase';
import { WouldYouRatherGame } from './components/games/WouldYouRatherGame';
import {
  ACHIEVEMENTS,
  applyStatsDelta,
  evaluateAchievements,
  type AchievementDefinition,
} from './data/achievements';
import {
  createCloudRoom,
  getOrCreateLocalProfileId,
  joinCloudRoom,
  leaveCloudRoom,
  loadAndSyncAuthPlayerProfile,
  loadOrCreatePlayerProfile,
  persistAchievementStats,
  publishCloudRoomState,
  readCachedProfile,
  sendCloudChatMessage,
  sendCloudReaction,
  signOutUser,
  subscribeAuthState,
  subscribeCloudChat,
  subscribeCloudRoom,
  updatePlayerProfilePreferences,
  writeCachedProfile,
} from './lib/firebase';
import {
  createInitialRoomState,
  generateRoomCode,
  isSyntheticLocalPlayer,
  joinRoomViaServer,
  loadRoomFromStorage,
  RoomSyncManager,
} from './lib/roomSync';
import { getSoundMuted, setSoundMuted, sfx } from './lib/sound';
import type {
  AchievementStatsDelta,
  AuthUserSummary,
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
  const [gamingHubOpen, setGamingHubOpen] = useState<boolean>(() =>
    Boolean(readHubRoomCodeFromUrl())
  );

  // Persistent Firebase Authentication & Profile / Achievements state
  const [guestProfileId] = useState<string>(() => getOrCreateLocalProfileId());
  const [authUser, setAuthUser] = useState<AuthUserSummary | null>(null);
  const [loginModalOpen, setLoginModalOpen] = useState<boolean>(false);
  const [signingOut, setSigningOut] = useState<boolean>(false);
  const [headerPhotoFailed, setHeaderPhotoFailed] = useState<boolean>(false);
  const profileId = authUser ? authUser.uid : guestProfileId;

  const [userProfile, setUserProfile] = useState<UserProfileData>(() =>
    readCachedProfile(guestProfileId)
  );
  const [profileCloudSynced, setProfileCloudSynced] = useState<boolean>(false);
  const [profileModalOpen, setProfileModalOpen] = useState<boolean>(false);
  const [toastQueue, setToastQueue] = useState<AchievementDefinition[]>([]);
  const [playerNotices, setPlayerNotices] = useState<PlayerActivityNotice[]>([]);

  // Room & Multiplayer state
  const [room, setRoom] = useState<RoomState | null>(null);
  const [localPlayerId, setLocalPlayerId] = useState<string>('');
  const [isHost, setIsHost] = useState<boolean>(false);
  const [syncStatus, setSyncStatus] = useState<SyncStatus>('idle');
  const [joinError, setJoinError] = useState<string | null>(null);
  const [joiningRoom, setJoiningRoom] = useState<boolean>(false);
  const [copiedCode, setCopiedCode] = useState<boolean>(false);
  const [reactions, setReactions] = useState<FloatingReaction[]>([]);

  // Live In-Game Chat state
  const [chatOpen, setChatOpen] = useState<boolean>(false);
  const [unreadChatCount, setUnreadChatCount] = useState<number>(0);
  const [cloudMessages, setCloudMessages] = useState<ChatMessageItem[]>([]);
  const [cloudChatConnected, setCloudChatConnected] = useState<boolean>(false);

  const syncRef = useRef<RoomSyncManager | null>(null);
  const chatOpenRef = useRef<boolean>(false);
  const seenMsgIdsRef = useRef<Set<string>>(new Set());
  const seenReactionIdsRef = useRef<Set<string>>(new Set());
  const userProfileRef = useRef<UserProfileData>(userProfile);
  const guestProfileSnapshotRef = useRef<UserProfileData>(userProfile);
  const persistChainRef = useRef<Promise<void>>(Promise.resolve());
  const roomCloudChainRef = useRef<Promise<void>>(Promise.resolve());
  const latestRoomUpdatedAtRef = useRef<number>(0);
  const lastQueuedCloudPublishRef = useRef<number>(0);
  const prevRoomRosterRef = useRef<{ roomCode: string; players: Player[] } | null>(null);

  // Idempotent game milestone trackers
  const recordedQuizKeyRef = useRef<string>('');
  const recordedTttKeyRef = useRef<string>('');
  const recordedWyrKeyRef = useRef<string>('');
  const lastTodCompletedRef = useRef<number>(0);
  const recordedTwoTruthsKeyRef = useRef<string>('');

  useEffect(() => {
    userProfileRef.current = userProfile;
    if (!authUser && userProfile.profileId === guestProfileId) {
      guestProfileSnapshotRef.current = userProfile;
    }
  }, [userProfile, authUser, guestProfileId]);

  // Subscribe to Firebase Auth Google sign-in state
  useEffect(() => {
    const unsubscribe = subscribeAuthState((user) => {
      setHeaderPhotoFailed(false);
      setAuthUser(user);
    });
    return () => unsubscribe();
  }, []);

  // Desktop keyboard shortcuts: 't' toggles theme, 'm' toggles sound mute/unmute
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (target) {
        const tag = target.tagName;
        if (
          tag === 'INPUT' ||
          tag === 'TEXTAREA' ||
          tag === 'SELECT' ||
          target.isContentEditable
        ) {
          return;
        }
      }

      const key = e.key.toLowerCase();
      if (key === 't') {
        e.preventDefault();
        sfx.click();
        setDarkMode((d) => !d);
      } else if (key === 'm') {
        e.preventDefault();
        setMuted((prev) => {
          const next = !prev;
          setSoundMuted(next);
          if (!next) sfx.click();
          return next;
        });
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  // Track players joining or leaving the active room and announce their names
  useEffect(() => {
    if (!room) {
      prevRoomRosterRef.current = null;
      setPlayerNotices([]);
      return;
    }

    const prev = prevRoomRosterRef.current;
    if (!prev || prev.roomCode !== room.roomCode) {
      prevRoomRosterRef.current = {
        roomCode: room.roomCode,
        players: room.players,
      };
      return;
    }

    const prevIds = new Set(prev.players.map((p) => p.id));
    const currIds = new Set(room.players.map((p) => p.id));

    const joined = room.players.filter(
      (p) => !prevIds.has(p.id) && p.id !== localPlayerId
    );
    const left = prev.players.filter(
      (p) => !currIds.has(p.id) && p.id !== localPlayerId && !isSyntheticLocalPlayer(p)
    );

    prevRoomRosterRef.current = {
      roomCode: room.roomCode,
      players: room.players,
    };

    if (joined.length === 0 && left.length === 0) return;

    const newNotices: PlayerActivityNotice[] = [
      ...joined.map((p) => ({
        id: `join-${p.id}-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        playerName: p.name,
        playerAvatar: p.avatar,
        kind: 'joined' as const,
      })),
      ...left.map((p) => ({
        id: `left-${p.id}-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        playerName: p.name,
        playerAvatar: p.avatar,
        kind: 'left' as const,
      })),
    ];

    if (joined.length > 0) {
      sfx.join();
    }

    setPlayerNotices((curr) => [...curr.slice(-4), ...newNotices]);

    for (const notice of newNotices) {
      window.setTimeout(() => {
        setPlayerNotices((curr) => curr.filter((n) => n.id !== notice.id));
      }, 4200);
    }
  }, [room, localPlayerId]);

  useEffect(() => {
    chatOpenRef.current = chatOpen;
    if (chatOpen) {
      setUnreadChatCount(0);
    }
  }, [chatOpen]);

  // Auto-dismiss active achievement toast after 4.5s
  const activeToast = toastQueue[0] ?? null;
  useEffect(() => {
    if (!activeToast) return;
    const t = window.setTimeout(() => {
      setToastQueue((q) => q.slice(1));
    }, 4500);
    return () => window.clearTimeout(t);
  }, [activeToast]);

  // Core milestone recording helper (updates local cache immediately + persists monotonically to Firebase)
  const recordMilestone = useCallback(
    (delta: AchievementStatsDelta) => {
      const currentProf = userProfileRef.current;
      const nextStats = applyStatsDelta(currentProf, delta);
      const { unlockedIds, newlyUnlocked } = evaluateAchievements(
        nextStats,
        currentProf.unlockedAchievements
      );
      const optimisticProfile: UserProfileData = {
        ...currentProf,
        ...nextStats,
        unlockedAchievements: unlockedIds,
      };
      userProfileRef.current = optimisticProfile;
      setUserProfile(optimisticProfile);
      writeCachedProfile(optimisticProfile);

      if (newlyUnlocked.length > 0) {
        sfx.win();
        setToastQueue((prev) => [...prev, ...newlyUnlocked]);
      }

      // Serialize Firestore writes in order so concurrent events stay monotonic
      persistChainRef.current = persistChainRef.current.then(async () => {
        try {
          await persistAchievementStats(profileId, currentProf, delta);
          setProfileCloudSynced(true);
        } catch (err) {
          console.warn('[BondBox Achievements] Cloud save failed:', err);
        }
      });
    },
    [profileId]
  );

  // Sync dark mode class on <html>
  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
    try {
      localStorage.setItem('bondbox_theme', darkMode ? 'dark' : 'light');
    } catch {
      // Ignore
    }
  }, [darkMode]);

  // Hydrate persistent Firebase player profile on mount and whenever Google Auth state changes
  useEffect(() => {
    let cancelled = false;
    setProfileCloudSynced(false);

    (async () => {
      try {
        if (authUser) {
          const loaded = await loadAndSyncAuthPlayerProfile(
            authUser,
            guestProfileSnapshotRef.current
          );
          if (cancelled) return;
          userProfileRef.current = loaded;
          setUserProfile(loaded);
          setProfileCloudSynced(true);
          setHomeMode((prev) => (room ? prev : loaded.favoriteMode));
          return;
        }

        const cachedGuest = readCachedProfile(guestProfileId);
        if (!cancelled) {
          userProfileRef.current = cachedGuest;
          setUserProfile(cachedGuest);
        }

        const loaded = await loadOrCreatePlayerProfile(guestProfileId, {
          displayName: cachedGuest.displayName,
          avatar: cachedGuest.avatar,
          favoriteMode: cachedGuest.favoriteMode,
        });
        if (cancelled) return;
        userProfileRef.current = loaded;
        guestProfileSnapshotRef.current = loaded;
        setUserProfile(loaded);
        setProfileCloudSynced(true);
        setHomeMode((prev) => (room ? prev : loaded.favoriteMode));
      } catch (err) {
        console.warn('[BondBox Profile] Cloud hydration fell back to local cache:', err);
      }
    })();

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authUser, guestProfileId]);

  // ==================== AUTOMATIC GAME MILESTONE WATCHERS ====================

  // 1. Custom Quiz Show completion
  useEffect(() => {
    if (!room || room.quiz.phase !== 'results') return;
    const key = `${room.roomCode}:quiz:${room.quiz.questionStartedAt}:${room.quiz.questions.length}`;
    if (recordedQuizKeyRef.current === key) return;
    recordedQuizKeyRef.current = key;

    const allPoints = Object.values(room.quiz.totalGamePoints);
    const maxPts = allPoints.length > 0 ? Math.max(...allPoints) : 0;
    const myPts =
      room.connectionMode === 'passplay'
        ? maxPts
        : room.quiz.totalGamePoints[localPlayerId] || 0;

    let didWin = false;
    if (room.mode === 'couples') {
      const totalPossible = Math.max(1, room.quiz.questions.length * room.players.length);
      const totalRight = Object.values(room.quiz.correctCounts).reduce((a, b) => a + b, 0);
      didWin = totalRight / totalPossible >= 0.7;
    } else {
      didWin = myPts > 0 && myPts >= maxPts;
    }

    recordMilestone({
      gamesPlayed: 1,
      totalScore: myPts,
      quizzesWon: didWin ? 1 : 0,
    });
  }, [room, localPlayerId, recordMilestone]);

  // 2. Tic-Tac-Toe round finish
  useEffect(() => {
    if (!room) return;
    const { winnerId, isDraw, roundNumber } = room.tictactoe;
    if (!winnerId && !isDraw) return;
    const key = `${room.roomCode}:ttt:${roundNumber}:${winnerId ?? 'draw'}`;
    if (recordedTttKeyRef.current === key) return;
    recordedTttKeyRef.current = key;

    const didWin = Boolean(
      winnerId && (room.connectionMode === 'passplay' || winnerId === localPlayerId)
    );
    recordMilestone({
      gamesPlayed: 1,
      ticTacToeWins: didWin ? 1 : 0,
      totalScore: didWin ? 100 : 0,
    });
  }, [room, localPlayerId, recordMilestone]);

  // 3. Would You Rather round reveal
  useEffect(() => {
    if (!room || !room.wyr.revealed || room.wyr.roundsCompleted === 0) return;
    const key = `${room.roomCode}:wyr:${room.wyr.roundsCompleted}`;
    if (recordedWyrKeyRef.current === key) return;
    recordedWyrKeyRef.current = key;

    const votersA = room.players.filter((p) => room.wyr.votes[p.id] === 'A').length;
    const votersB = room.players.filter((p) => room.wyr.votes[p.id] === 'B').length;
    const totalVoted = votersA + votersB;

    let matched = false;
    let pts = 0;
    if (room.mode === 'couples') {
      matched = totalVoted >= 2 && (votersA === totalVoted || votersB === totalVoted);
      pts = matched ? 50 : 0;
    } else if (totalVoted > 0) {
      if (votersA === totalVoted || votersB === totalVoted) {
        matched = true;
        pts = 75;
      } else if (votersA !== votersB) {
        const majoritySide = votersA > votersB ? 'A' : 'B';
        const myVote = room.wyr.votes[localPlayerId];
        matched = room.connectionMode === 'passplay' || myVote === majoritySide;
        pts = matched ? 50 : 0;
      }
    }

    recordMilestone({
      gamesPlayed: 1,
      wyrMatches: matched ? 1 : 0,
      totalScore: pts,
    });
  }, [room, localPlayerId, recordMilestone]);

  // 4. Truth or Dare card completion
  useEffect(() => {
    if (!room) {
      lastTodCompletedRef.current = 0;
      return;
    }
    const count = room.tod.completedCount;
    if (count > lastTodCompletedRef.current) {
      const deltaCount = count - lastTodCompletedRef.current;
      lastTodCompletedRef.current = count;
      recordMilestone({
        gamesPlayed: deltaCount,
        truthsDaresCompleted: deltaCount,
        totalScore: deltaCount * 100,
      });
    } else if (count < lastTodCompletedRef.current) {
      lastTodCompletedRef.current = count;
    }
  }, [room, recordMilestone]);

  // 5. Two Truths & a Lie summary completion
  useEffect(() => {
    if (!room || room.twotruths.phase !== 'summary') return;
    const sumPts = Object.values(room.twotruths.totalGamePoints).reduce((a, b) => a + b, 0);
    const key = `${room.roomCode}:tt:${room.twotruths.spotlightOrder.join(',')}:${sumPts}`;
    if (recordedTwoTruthsKeyRef.current === key) return;
    recordedTwoTruthsKeyRef.current = key;

    const myPts =
      room.connectionMode === 'passplay'
        ? Math.max(0, ...Object.values(room.twotruths.totalGamePoints))
        : room.twotruths.totalGamePoints[localPlayerId] || 0;

    recordMilestone({
      gamesPlayed: 1,
      twoTruthsBluffs: myPts > 0 ? 1 : 0,
      totalScore: myPts,
    });
  }, [room, localPlayerId, recordMilestone]);

  // Cloud Firestore real-time room state, reactions & chat subscriptions across devices
  useEffect(() => {
    if (!room?.roomCode) {
      setCloudMessages([]);
      setCloudChatConnected(false);
      return;
    }

    const activeCode = room.roomCode;
    let cancelled = false;
    let unsubRoom: (() => void) | null = null;
    let unsubChat: (() => void) | null = null;

    (async () => {
      try {
        // Ensure initial room creation write settles before subscribing
        await roomCloudChainRef.current.catch(() => {});
        if (cancelled) return;

        unsubRoom = subscribeCloudRoom(
          activeCode,
          (cloudState, lastReaction) => {
            if (cancelled) return;

            setRoom((prev) => {
              if (!prev || prev.roomCode !== cloudState.roomCode) return prev;
              const rosterChanged =
                prev.players.length !== cloudState.players.length ||
                prev.players.some((p, i) => cloudState.players[i]?.id !== p.id);
              if (cloudState.updatedAt < prev.updatedAt && !rosterChanged) return prev;
              if (
                cloudState.updatedAt === prev.updatedAt &&
                !rosterChanged &&
                prev.activeGame === cloudState.activeGame
              ) {
                return prev;
              }
              latestRoomUpdatedAtRef.current = Math.max(
                latestRoomUpdatedAtRef.current,
                cloudState.updatedAt
              );
              const nextRoom: RoomState = {
                ...cloudState,
                chatMessages: prev.chatMessages ?? [],
              };
              syncRef.current?.syncExternalState(nextRoom);
              return nextRoom;
            });
            setHomeMode(cloudState.mode);

            if (
              lastReaction &&
              !seenReactionIdsRef.current.has(lastReaction.id) &&
              Date.now() - lastReaction.createdAt < 6000
            ) {
              seenReactionIdsRef.current.add(lastReaction.id);
              sfx.reaction();
              setReactions((prev) => [...prev.slice(-18), lastReaction]);
            }
          },
          (err) => {
            console.warn('[BondBox Cloud Room] Live room subscription fallback:', err);
          }
        );

        setCloudChatConnected(true);

        unsubChat = subscribeCloudChat(
          activeCode,
          (incomingCloud) => {
            if (cancelled) return;
            let newForeignCount = 0;
            for (const m of incomingCloud) {
              if (!seenMsgIdsRef.current.has(m.id)) {
                seenMsgIdsRef.current.add(m.id);
                if (m.senderId !== localPlayerId && m.senderId !== profileId && !chatOpenRef.current) {
                  newForeignCount += 1;
                }
              }
            }
            if (newForeignCount > 0) {
              sfx.reaction();
              setUnreadChatCount((c) => c + newForeignCount);
            }
            setCloudMessages(incomingCloud);
          },
          () => {
            if (!cancelled) setCloudChatConnected(false);
          }
        );
      } catch (err) {
        console.warn('[BondBox Cloud Sync] Falling back to local room sync:', err);
        if (!cancelled) setCloudChatConnected(false);
      }
    })();

    return () => {
      cancelled = true;
      unsubRoom?.();
      unsubChat?.();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profileId, room?.roomCode]);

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
      setUnreadChatCount((c) => c + 1);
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
            if (incoming.updatedAt < latestRoomUpdatedAtRef.current) return;
            latestRoomUpdatedAtRef.current = Math.max(
              latestRoomUpdatedAtRef.current,
              incoming.updatedAt
            );
            setRoom((prev) => ({
              ...incoming,
              chatMessages: Array.isArray(incoming.chatMessages)
                ? incoming.chatMessages
                : prev?.chatMessages ?? [],
            }));
            setHomeMode(incoming.mode);
            setJoinError(null);
          },
          onReaction: (reaction) => {
            if (seenReactionIdsRef.current.has(reaction.id)) return;
            seenReactionIdsRef.current.add(reaction.id);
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

  const queueCloudRoomPublish = useCallback((next: RoomState) => {
    if (lastQueuedCloudPublishRef.current === next.updatedAt) return;
    lastQueuedCloudPublishRef.current = next.updatedAt;
    roomCloudChainRef.current = roomCloudChainRef.current
      .catch(() => {})
      .then(() =>
        publishCloudRoomState(next).catch((err) => {
          console.warn('[BondBox Cloud Room] State publish failed:', err);
        })
      );
  }, []);

  const updateRoom = useCallback(
    (updater: (prev: RoomState) => RoomState) => {
      setRoom((prev) => {
        if (!prev) return prev;
        const nextUpdatedAt = Math.max(Date.now(), prev.updatedAt + 1);
        const next: RoomState = { ...updater(prev), updatedAt: nextUpdatedAt };
        latestRoomUpdatedAtRef.current = Math.max(latestRoomUpdatedAtRef.current, nextUpdatedAt);
        syncRef.current?.publishState(next);
        queueCloudRoomPublish(next);
        return next;
      });
    },
    [queueCloudRoomPublish]
  );

  const handleSaveProfile = async (updates: {
    displayName: string;
    avatar: string;
    favoriteMode: GroupMode;
  }) => {
    const nextProf: UserProfileData = {
      ...userProfileRef.current,
      displayName: updates.displayName,
      avatar: updates.avatar,
      favoriteMode: updates.favoriteMode,
    };
    userProfileRef.current = nextProf;
    setUserProfile(nextProf);
    writeCachedProfile(nextProf);
    if (!room) {
      setHomeMode(updates.favoriteMode);
    }
    try {
      await updatePlayerProfilePreferences(profileId, updates);
      setProfileCloudSynced(true);
    } catch (err) {
      console.warn('[BondBox Profile] Could not sync preferences to cloud:', err);
    }
  };

  const handleSignOut = async () => {
    if (signingOut) return;
    setSigningOut(true);
    try {
      await signOutUser();
      setProfileModalOpen(false);
    } catch (err) {
      console.warn('[BondBox Auth] Sign out failed:', err);
    } finally {
      setSigningOut(false);
    }
  };

  const resetRoomTrackers = (initialTodCount = 0) => {
    recordedQuizKeyRef.current = '';
    recordedTttKeyRef.current = '';
    recordedWyrKeyRef.current = '';
    lastTodCompletedRef.current = initialTodCount;
    recordedTwoTruthsKeyRef.current = '';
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
    seenReactionIdsRef.current.clear();
    latestRoomUpdatedAtRef.current = initialState.updatedAt;
    lastQueuedCloudPublishRef.current = initialState.updatedAt;
    resetRoomTrackers(0);
    setUnreadChatCount(0);
    setChatOpen(false);
    setJoinError(null);
    // Queue initial Firestore room creation BEFORE triggering setRoom so the subscription
    // effect always awaits the host's initial write before attaching onSnapshot.
    roomCloudChainRef.current = roomCloudChainRef.current
      .catch(() => {})
      .then(() =>
        createCloudRoom(initialState, profileId).catch((err) => {
          console.warn('[BondBox Cloud Room] Initial cloud room creation failed:', err);
        })
      );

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

  const handleJoinRoom = async ({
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
    if (joiningRoom) return;
    setJoiningRoom(true);

    try {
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
      seenReactionIdsRef.current.clear();
      setUnreadChatCount(0);
      setChatOpen(false);

      // 1. Primary: Firebase Firestore shared room lookup so any two devices find the room reliably
      const cloudJoin = await joinCloudRoom({
        roomCode: code,
        player: joiningPlayer,
        profileId,
      });

      if (cloudJoin.ok) {
        const resolvedConn: ConnectionMode =
          connectionMode === 'webrtc' || cloudJoin.state.connectionMode === 'webrtc'
            ? 'webrtc'
            : 'local';
        const syncedRoom: RoomState = {
          ...cloudJoin.state,
          connectionMode: resolvedConn,
          chatMessages: [],
        };

        latestRoomUpdatedAtRef.current = syncedRoom.updatedAt;
        lastQueuedCloudPublishRef.current = syncedRoom.updatedAt;
        resetRoomTrackers(syncedRoom.tod.completedCount);
        setJoinError(null);
        setLocalPlayerId(playerId);
        setIsHost(false);
        setHomeMode(syncedRoom.mode);
        setRoom(syncedRoom);

        attachSync({
          roomCode: code,
          playerId,
          host: false,
          connectionMode: resolvedConn,
          initialState: syncedRoom,
          joiningPlayer,
        });
        syncRef.current?.publishState(syncedRoom);
        return;
      }

      if (cloudJoin.status === 409 || cloudJoin.status === 410) {
        setJoinError(cloudJoin.error);
        return;
      }

      // 2. Fallback: Express server room relay (same Cloud Run instance)
      const serverJoin = await joinRoomViaServer(code, joiningPlayer);
      if (serverJoin.ok) {
        const syncedRoom: RoomState = {
          ...serverJoin.state,
          chatMessages: Array.isArray(serverJoin.state.chatMessages)
            ? serverJoin.state.chatMessages
            : [],
        };
        const resolvedConn: ConnectionMode =
          connectionMode === 'webrtc' || syncedRoom.connectionMode === 'webrtc' ? 'webrtc' : 'local';
        const nextRoom = { ...syncedRoom, connectionMode: resolvedConn };

        latestRoomUpdatedAtRef.current = nextRoom.updatedAt;
        lastQueuedCloudPublishRef.current = nextRoom.updatedAt;
        resetRoomTrackers(nextRoom.tod.completedCount);
        setJoinError(null);
        setLocalPlayerId(playerId);
        setIsHost(false);
        setHomeMode(nextRoom.mode);
        setRoom(nextRoom);

        attachSync({
          roomCode: code,
          playerId,
          host: false,
          connectionMode: resolvedConn,
          initialState: nextRoom,
          joiningPlayer,
        });
        syncRef.current?.publishState(nextRoom);
        return;
      }

      if (serverJoin.status === 409) {
        setJoinError(serverJoin.error);
        return;
      }

      // 3. Fallback: same-browser localStorage cache
      const cached = loadRoomFromStorage(code);
      if (cached) {
        const maxPlayers = cached.mode === 'couples' ? 2 : 8;
        const nextPlayers = [...cached.players];
        const placeholderIdx = nextPlayers.findIndex(isSyntheticLocalPlayer);

        if (placeholderIdx !== -1 && cached.connectionMode === 'passplay') {
          nextPlayers.splice(placeholderIdx, 1, joiningPlayer);
        } else if (nextPlayers.length >= maxPlayers) {
          setJoinError(`Room "${code}" is full (${maxPlayers}/${maxPlayers} players).`);
          return;
        } else {
          nextPlayers.push(joiningPlayer);
        }

        const resolvedConn: ConnectionMode =
          connectionMode === 'webrtc' ? 'webrtc' : 'local';
        const updated: RoomState = {
          ...cached,
          chatMessages: Array.isArray(cached.chatMessages) ? cached.chatMessages : [],
          connectionMode: resolvedConn,
          players: nextPlayers,
          updatedAt: Math.max(Date.now(), cached.updatedAt + 1),
        };

        latestRoomUpdatedAtRef.current = updated.updatedAt;
        lastQueuedCloudPublishRef.current = updated.updatedAt;
        resetRoomTrackers(updated.tod.completedCount);
        setJoinError(null);
        setLocalPlayerId(playerId);
        setIsHost(false);
        setHomeMode(updated.mode);
        setRoom(updated);

        attachSync({
          roomCode: code,
          playerId,
          host: false,
          connectionMode: resolvedConn,
          initialState: updated,
          joiningPlayer,
        });
        syncRef.current?.publishState(updated);
        return;
      }

      setJoinError(
        `Room "${code}" wasn’t found. Double-check the 6-character code or ask the host to create a room first.`
      );
    } finally {
      setJoiningRoom(false);
    }
  };

  const handleLeaveRoom = async () => {
    if (room) {
      syncRef.current?.announceLeave(localPlayerId);
      leaveCloudRoom({
        roomCode: room.roomCode,
        profileId,
        playerId: localPlayerId,
      }).catch(() => {});
    }

    teardownSync();
    resetRoomTrackers(0);
    latestRoomUpdatedAtRef.current = 0;
    lastQueuedCloudPublishRef.current = 0;
    seenReactionIdsRef.current.clear();
    setChatOpen(false);
    setUnreadChatCount(0);
    setCloudMessages([]);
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
    seenReactionIdsRef.current.add(reaction.id);
    spawnReactionLocally(reaction);
    syncRef.current?.sendReaction(reaction);
    sendCloudReaction(room.roomCode, reaction).catch(() => {});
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
    const senderKey = room.connectionMode === 'passplay' ? sender.id : profileId;
    const item: ChatMessageItem = {
      id: messageId,
      senderId: senderKey,
      senderName: sender.name.slice(0, 24),
      senderAvatar: sender.avatar.slice(0, 12),
      text: text.trim().slice(0, 400),
      kind,
      createdAt: Date.now(),
      source: cloudChatConnected ? 'cloud' : 'local',
    };

    appendLocalChatMessage(item, false);
    syncRef.current?.sendChatMessage(item);

    // Track live chat milestone
    recordMilestone({ messagesSent: 1 });

    if (cloudChatConnected) {
      sendCloudChatMessage({
        roomCode: room.roomCode,
        messageId,
        senderId: senderKey,
        senderName: item.senderName,
        senderAvatar: item.senderAvatar,
        text: item.text,
        kind: item.kind,
      }).catch((err) => {
        console.warn('[BondBox Cloud Chat] Send failed, kept in local room sync:', err);
      });
    }
  };

  const handleToggleConnectionMode = (nextConn: ConnectionMode) => {
    if (!room) return;
    const maxPlayers = room.mode === 'couples' ? 2 : 8;
    let nextPlayers = [...room.players];

    if (nextConn === 'passplay' && nextPlayers.length < 2) {
      nextPlayers = [
        ...nextPlayers,
        {
          id: `p-local-${Date.now()}`,
          name: room.mode === 'couples' ? 'Partner' : 'Player 2',
          avatar: room.mode === 'couples' ? '🦋' : '🐼',
          score: 0,
          isHost: false,
          joinedAt: Date.now(),
        },
      ].slice(0, maxPlayers);
    } else if (nextConn !== 'passplay') {
      // Remove synthetic local placeholders so real partners/friends can join freely
      const realPlayers = nextPlayers.filter((p) => !isSyntheticLocalPlayer(p));
      if (realPlayers.length > 0) {
        nextPlayers = realPlayers;
      }
    }

    const nextUpdatedAt = Math.max(Date.now(), room.updatedAt + 1);
    const nextRoom: RoomState = {
      ...room,
      connectionMode: nextConn,
      players: nextPlayers,
      updatedAt: nextUpdatedAt,
    };

    latestRoomUpdatedAtRef.current = nextUpdatedAt;
    setRoom(nextRoom);
    attachSync({
      roomCode: nextRoom.roomCode,
      playerId: localPlayerId,
      host: isHost,
      connectionMode: nextConn,
      initialState: nextRoom,
    });
    syncRef.current?.publishState(nextRoom);
    queueCloudRoomPublish(nextRoom);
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
            id: `p-local-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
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
  const unlockedMilestoneCount = userProfile.unlockedAchievements.length;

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
              } else {
                setGamingHubOpen(false);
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
              className="flex items-center gap-4 sm:gap-6 text-sm font-medium"
            >
              <button
                type="button"
                onClick={() => {
                  sfx.click();
                  setGamingHubOpen(false);
                  setHomeMode('couples');
                }}
                className={`hidden sm:inline-block whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  !gamingHubOpen && homeMode === 'couples'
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
                  setGamingHubOpen(false);
                  setHomeMode('friends');
                }}
                className={`hidden sm:inline-block whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  !gamingHubOpen && homeMode === 'friends'
                    ? 'text-indigo-600 dark:text-indigo-400 font-semibold underline decoration-2 underline-offset-6'
                    : 'text-stone-600 dark:text-slate-300 hover:text-stone-900 dark:hover:text-white'
                }`}
              >
                Friends Mode
              </button>
              <button
                type="button"
                onClick={() => {
                  sfx.click();
                  setGamingHubOpen((open) => !open);
                }}
                className={`whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  gamingHubOpen
                    ? `${theme.accentText} font-semibold underline decoration-2 underline-offset-6`
                    : 'text-stone-600 dark:text-slate-300 hover:text-stone-900 dark:hover:text-white'
                }`}
              >
                Games
              </button>
            </nav>
          )}

          {/* Zone 3: Sound Mute, Theme Toggle & Profile / Achievements Button */}
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => {
                const nextMuted = !muted;
                setMuted(nextMuted);
                setSoundMuted(nextMuted);
                if (!nextMuted) sfx.click();
              }}
              aria-label={muted ? 'Unmute sound effects (Shortcut: M)' : 'Mute sound effects (Shortcut: M)'}
              aria-keyshortcuts="m"
              title={muted ? 'Unmute sounds (M)' : 'Mute sounds (M)'}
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
              aria-label={darkMode ? 'Switch to light mode (Shortcut: T)' : 'Switch to dark mode (Shortcut: T)'}
              aria-keyshortcuts="t"
              title={darkMode ? 'Light mode (T)' : 'Dark mode (T)'}
              className="min-h-[40px] min-w-[40px] rounded-xl flex items-center justify-center text-stone-600 dark:text-slate-300 hover:bg-stone-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
            >
              {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>

            {!authUser && (
              <button
                type="button"
                onClick={() => {
                  sfx.click();
                  setLoginModalOpen(true);
                }}
                aria-label="Sign in with Google"
                className={`min-h-[40px] px-3 rounded-xl text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-all cursor-pointer ${theme.primaryBtn}`}
              >
                <LogIn className="w-3.5 h-3.5 shrink-0" />
                <span>Sign In</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                sfx.click();
                setProfileModalOpen(true);
              }}
              aria-label="Open player profile and achievements"
              className={`min-h-[40px] px-3 rounded-xl text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer ${theme.secondaryBtn}`}
            >
              {authUser?.photoURL && !headerPhotoFailed ? (
                <img
                  src={authUser.photoURL}
                  alt=""
                  referrerPolicy="no-referrer"
                  onError={() => setHeaderPhotoFailed(true)}
                  className="w-5 h-5 rounded-full object-cover shrink-0 ring-1 ring-emerald-500/70"
                />
              ) : (
                <span className="text-base leading-none">{userProfile.avatar}</span>
              )}
              <span className="max-w-[84px] truncate">{userProfile.displayName}</span>
              <span className="hidden sm:inline font-mono text-[11px] tabular-nums text-stone-500 dark:text-slate-400">
                · {unlockedMilestoneCount}/{ACHIEVEMENTS.length}
              </span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      {!room ? (
        gamingHubOpen ? (
          <GamingHub
            userProfile={userProfile}
            profileId={profileId}
            activeMode={homeMode}
            onClose={() => setGamingHubOpen(false)}
          />
        ) : (
          <HomeScreen
            selectedMode={homeMode}
            onSelectMode={setHomeMode}
            onCreateRoom={handleCreateRoom}
            onJoinRoom={handleJoinRoom}
            joinError={joinError}
            joiningRoom={joiningRoom}
            onClearJoinError={() => setJoinError(null)}
            userProfile={userProfile}
            onOpenProfileModal={() => setProfileModalOpen(true)}
            authUser={authUser}
            onOpenLogin={() => setLoginModalOpen(true)}
          />
        )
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

          {/* Live In-Game Room Chat Drawer */}
          <RoomChatDrawer
            room={room}
            messages={mergedMessages}
            localPlayerId={localPlayerId}
            profileId={profileId}
            cloudConnected={cloudChatConnected}
            isOpen={chatOpen}
            unreadCount={unreadChatCount}
            onOpenChange={setChatOpen}
            onSendMessage={handleSendChatMessage}
          />
        </>
      )}

      {/* Synced Floating Emoji Reactions */}
      <FloatingReactionsOverlay reactions={reactions} />

      {/* Live Player Join / Leave Notifications */}
      <PlayerJoinToast
        notices={playerNotices}
        mode={activeMode}
        onDismiss={(id) => setPlayerNotices((curr) => curr.filter((n) => n.id !== id))}
      />

      {/* Achievement Unlocked Notification Toast */}
      <AchievementToast
        achievement={activeToast}
        mode={activeMode}
        onDismiss={() => setToastQueue((q) => q.slice(1))}
        onOpenProfile={() => setProfileModalOpen(true)}
      />

      {/* Profile Card & Milestones Modal */}
      <ProfileModal
        isOpen={profileModalOpen}
        onClose={() => setProfileModalOpen(false)}
        mode={activeMode}
        profile={userProfile}
        cloudSynced={profileCloudSynced}
        authUser={authUser}
        signingOut={signingOut}
        onOpenLogin={() => setLoginModalOpen(true)}
        onSignOut={handleSignOut}
        onSaveProfile={handleSaveProfile}
      />

      {/* Google Sign-In Modal */}
      <LoginModal
        isOpen={loginModalOpen}
        onClose={() => setLoginModalOpen(false)}
        mode={activeMode}
      />
    </div>
  );
}
