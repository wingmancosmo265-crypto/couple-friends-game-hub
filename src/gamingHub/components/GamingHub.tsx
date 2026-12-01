import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  BookOpen,
  Brain,
  Camera,
  Check,
  ChevronDown,
  ChevronUp,
  Compass,
  Copy,
  Crown,
  Dices,
  Disc,
  Drama,
  Feather,
  Flame,
  Gamepad2,
  Globe,
  Hand,
  HelpCircle,
  History,
  Hourglass,
  LayoutGrid,
  Link2,
  LogOut,
  MessageSquareQuote,
  Palette,
  PenLine,
  Play,
  Plus,
  Search,
  ShieldAlert,
  Smartphone,
  Smile,
  Sparkles,
  Target,
  Theater,
  Timer,
  UserCheck,
  UserCog,
  Users,
  Vote,
  X,
  Zap,
  type LucideIcon,
} from 'lucide-react';
import { getModeTheme } from '../../components/ThemeHelpers';
import { sfx } from '../../lib/sound';
import type { GroupMode, UserProfileData } from '../../types';
import { HUB_CATEGORIES, HUB_GAMES, getHubGameMeta } from '../catalog';
import { rankPlayers } from '../engine/scoring';
import {
  buildHubInviteLink,
  clearHubRoomCodeFromUrl,
  createOnlineHubRoom,
  generateHubRoomCode,
  heartbeatHubPresence,
  joinOnlineHubRoom,
  leaveOnlineHubRoom,
  loadHubHistory,
  normalizeHubRoomCode,
  publishOnlineHubRoom,
  readCachedHubHistory,
  readHubRoomCodeFromUrl,
  recordHubMatchHistory,
  subscribeOnlineHubRoom,
} from '../services/hubFirebase';
import type {
  HubCategory,
  HubGameId,
  HubGameMeta,
  HubGameResultSummary,
  HubHistoryRecord,
  HubPlayer,
  HubSessionState,
} from '../types';
import { GameResultsView } from './GameResultsView';
import { HubHistoryModal } from './HubHistoryModal';
import { hubCategoryToGroupMode } from './PassPlayGate';
import { PassPlaySetup } from './PassPlaySetup';

// Couples Games (1–6)
import { MindSyncGame } from './games/couples/MindSyncGame';
import { DecodeMyMindGame } from './games/couples/DecodeMyMindGame';
import { ChooseOurFateGame } from './games/couples/ChooseOurFateGame';
import { DrawOurMemoryGame } from './games/couples/DrawOurMemoryGame';
import { CompleteMySentenceGame } from './games/couples/CompleteMySentenceGame';
import { RelationshipDetectiveGame } from './games/couples/RelationshipDetectiveGame';

// Friends Games (7–12)
import { WhosMostLikelyGame } from './games/friends/WhosMostLikelyGame';
import { BluffMasterGame } from './games/friends/BluffMasterGame';
import { SilentChaosGame } from './games/friends/SilentChaosGame';
import { FriendMemoryTestGame } from './games/friends/FriendMemoryTestGame';
import { ChaosWheelGame } from './games/friends/ChaosWheelGame';
import { SecretIdentityGame } from './games/friends/SecretIdentityGame';

// Games for Everyone (13–22)
import { EmojiDecodeGame } from './games/everyone/EmojiDecodeGame';
import { NeverHaveIEverGame } from './games/everyone/NeverHaveIEverGame';
import { RapidFireGame } from './games/everyone/RapidFireGame';
import { HubTwoTruthsGame } from './games/everyone/HubTwoTruthsGame';
import { PredictionGame } from './games/everyone/PredictionGame';
import { WordAssociationGame } from './games/everyone/WordAssociationGame';
import { MemoryMatchGame } from './games/everyone/MemoryMatchGame';
import { StoryBuilderGame } from './games/everyone/StoryBuilderGame';
import { HotTakesGame } from './games/everyone/HotTakesGame';
import { PhotoChallengeGame } from './games/everyone/PhotoChallengeGame';

// Special Games (23–26)
import { DareRouletteGame } from './games/special/DareRouletteGame';
import { WhoSaidThatGame } from './games/special/WhoSaidThatGame';
import { TimeCapsuleGame } from './games/special/TimeCapsuleGame';
import { TheImpostorGame } from './games/special/TheImpostorGame';

const ICON_MAP: Record<string, LucideIcon> = {
  Sparkles,
  Brain,
  Compass,
  Palette,
  PenLine,
  Search,
  Vote,
  Drama,
  Theater,
  BookOpen,
  Dices,
  UserCheck,
  Smile,
  Hand,
  Zap,
  HelpCircle,
  Target,
  Link2,
  LayoutGrid,
  Feather,
  Flame,
  Camera,
  Disc,
  MessageSquareQuote,
  Hourglass,
  ShieldAlert,
};

function createHubPlayerId(): string {
  return `hp-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

async function copyToClipboard(text: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    const el = document.createElement('input');
    el.value = text;
    document.body.appendChild(el);
    el.select();
    document.execCommand('copy');
    document.body.removeChild(el);
  }
}

interface GamingHubProps {
  userProfile: UserProfileData;
  profileId: string;
  activeMode: GroupMode;
  onClose: () => void;
}

type PassPlayModalState =
  | { kind: 'closed' }
  | { kind: 'crew' }
  | { kind: 'game'; game: HubGameMeta };

export function GamingHub({
  userProfile,
  profileId,
  activeMode,
  onClose,
}: GamingHubProps) {
  const [selectedCategory, setSelectedCategory] = useState<'all' | HubCategory>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [fitsRoomOnly, setFitsRoomOnly] = useState(false);
  const [expandedRulesId, setExpandedRulesId] = useState<HubGameId | null>(null);
  const [spotlightGameId, setSpotlightGameId] = useState<HubGameId | null>(null);
  const [spinningGameId, setSpinningGameId] = useState<HubGameId | null>(null);

  const [joinCodeInput, setJoinCodeInput] = useState<string>(
    () => readHubRoomCodeFromUrl() ?? ''
  );
  const [joinError, setJoinError] = useState<string | null>(null);
  const [roomNotice, setRoomNotice] = useState<string | null>(null);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedInvite, setCopiedInvite] = useState(false);

  // Pass & Play setup screen (either general crew setup/edit or direct game launch)
  const [passPlayModal, setPassPlayModal] = useState<PassPlayModalState>({ kind: 'closed' });

  // Active persistent session (online OR passplay)
  const [session, setSession] = useState<HubSessionState | null>(null);
  const [localPlayerId, setLocalPlayerId] = useState<string>('');
  const [isHost, setIsHost] = useState<boolean>(false);

  // Isolated Gaming Hub history
  const [history, setHistory] = useState<HubHistoryRecord>(() =>
    readCachedHubHistory(profileId)
  );
  const [historyOpen, setHistoryOpen] = useState(false);

  const cloudChainRef = useRef<Promise<void>>(Promise.resolve());
  const latestUpdatedAtRef = useRef<number>(0);
  const recordedResultKeysRef = useRef<Set<string>>(new Set());
  const autoJoinAttemptedRef = useRef<boolean>(false);
  const activeSessionRef = useRef<HubSessionState | null>(null);
  const localPlayerIdRef = useRef<string>('');
  const spinTimerRef = useRef<number | null>(null);

  useEffect(() => {
    activeSessionRef.current = session;
  }, [session]);

  useEffect(() => {
    localPlayerIdRef.current = localPlayerId;
  }, [localPlayerId]);

  useEffect(() => {
    return () => {
      if (spinTimerRef.current !== null) {
        window.clearTimeout(spinTimerRef.current);
      }
    };
  }, []);

  // Hydrate Gaming Hub history from Firestore
  useEffect(() => {
    let cancelled = false;
    loadHubHistory(profileId).then((rec) => {
      if (!cancelled) setHistory(rec);
    });
    return () => {
      cancelled = true;
    };
  }, [profileId]);

  const queueCloudPublish = useCallback((next: HubSessionState) => {
    if (next.playMode !== 'online') return;
    cloudChainRef.current = cloudChainRef.current
      .catch(() => {})
      .then(() =>
        publishOnlineHubRoom(next).catch((err) => {
          console.warn('[Gaming Hub] Cloud state publish failed:', err);
        })
      );
  }, []);

  const handleUpdateSession = useCallback(
    (updater: (prev: HubSessionState) => HubSessionState) => {
      setSession((prev) => {
        if (!prev) return prev;
        const nextUpdatedAt = Math.max(Date.now(), prev.clientUpdatedAt + 1);
        const next: HubSessionState = {
          ...updater(prev),
          clientUpdatedAt: nextUpdatedAt,
        };
        latestUpdatedAtRef.current = Math.max(latestUpdatedAtRef.current, nextUpdatedAt);
        if (next.playMode === 'online') {
          queueCloudPublish(next);
        }
        return next;
      });
    },
    [queueCloudPublish]
  );

  // Real-time Firestore room subscription & presence heartbeat for online sessions
  const onlineRoomCode =
    session?.playMode === 'online' ? normalizeHubRoomCode(session.roomCode) : null;

  useEffect(() => {
    if (!onlineRoomCode) return;
    let cancelled = false;
    let unsub: (() => void) | null = null;

    (async () => {
      await cloudChainRef.current.catch(() => {});
      if (cancelled) return;

      unsub = subscribeOnlineHubRoom(
        onlineRoomCode,
        (incoming) => {
          if (cancelled) return;
          setSession((prev) => {
            if (
              !prev ||
              normalizeHubRoomCode(prev.roomCode) !== normalizeHubRoomCode(incoming.roomCode)
            ) {
              return prev;
            }
            const rosterOrPresenceChanged =
              incoming.players.length !== prev.players.length ||
              incoming.players.some(
                (p, i) =>
                  prev.players[i]?.id !== p.id || prev.players[i]?.status !== p.status
              );
            const gameOrMatchChanged =
              incoming.gameId !== prev.gameId ||
              incoming.rematchCount !== prev.rematchCount ||
              incoming.status !== prev.status;

            if (
              incoming.clientUpdatedAt < prev.clientUpdatedAt &&
              !rosterOrPresenceChanged &&
              !gameOrMatchChanged
            ) {
              return prev;
            }
            latestUpdatedAtRef.current = Math.max(
              latestUpdatedAtRef.current,
              incoming.clientUpdatedAt
            );
            return incoming;
          });
          // Keep host flag in sync if host migrated after a leave
          const myPlayer = incoming.players.find(
            (p) => p.id === localPlayerIdRef.current || p.profileId === profileId
          );
          if (myPlayer) {
            setIsHost(myPlayer.isHost);
          }
        },
        () => {
          if (cancelled) return;
          setRoomNotice('The online game room has closed.');
          setSession(null);
          setLocalPlayerId('');
          setIsHost(false);
          clearHubRoomCodeFromUrl();
        },
        (err) => {
          console.warn('[Gaming Hub] Live room subscription warning:', err);
        }
      );
    })();

    const sendPresence = () => {
      const pid = localPlayerIdRef.current;
      if (!pid) return;
      heartbeatHubPresence({
        roomCode: onlineRoomCode,
        playerId: pid,
        status: document.hidden ? 'away' : 'online',
      }).catch(() => {});
    };

    const intervalId = window.setInterval(sendPresence, 25_000);
    const onVisibility = () => sendPresence();
    const onBeforeUnload = () => {
      const curr = activeSessionRef.current;
      const pid = localPlayerIdRef.current;
      if (curr?.playMode === 'online' && pid) {
        leaveOnlineHubRoom({
          roomCode: curr.roomCode,
          profileId,
          playerId: pid,
        }).catch(() => {});
      }
    };

    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('beforeunload', onBeforeUnload);

    return () => {
      cancelled = true;
      unsub?.();
      window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('beforeunload', onBeforeUnload);
    };
  }, [onlineRoomCode, profileId]);

  // Automatically record Gaming Hub match history once per finished match
  useEffect(() => {
    if (!session || session.status !== 'results') return;
    const matchKey = `${session.roomCode}:${session.gameId}:${session.rematchCount}`;
    if (recordedResultKeysRef.current.has(matchKey)) return;
    recordedResultKeysRef.current.add(matchKey);

    const meta = getHubGameMeta(session.gameId);
    const ranked = rankPlayers(session.players);
    const topPlayer = ranked[0];
    const myPlayer =
      session.playMode === 'online'
        ? session.players.find((p) => p.id === localPlayerId || p.profileId === profileId)
        : session.players[0];

    const myScore =
      session.playMode === 'passplay'
        ? topPlayer?.score ?? 0
        : myPlayer?.score ?? 0;
    const topScore = topPlayer?.score ?? 0;
    const didWin =
      session.playMode === 'passplay'
        ? topScore > 0
        : Boolean(myPlayer && topPlayer && myPlayer.score >= topPlayer.score && topScore > 0);

    recordHubMatchHistory(
      profileId,
      {
        id: `hub-${session.roomCode}-${session.rematchCount}-${Date.now().toString(36)}`,
        gameId: session.gameId,
        gameTitle: meta.title,
        category: session.category,
        playMode: session.playMode,
        playerCount: session.players.length,
        winnerName: topPlayer?.name ?? 'Champion',
        myScore,
        topScore,
        completedAt: Date.now(),
      },
      didWin
    ).then((updated) => setHistory(updated));
  }, [session, localPlayerId, profileId]);

  /**
   * Creates ONE persistent online Gaming Hub room (supports up to 8 players in lobby).
   * Optionally queues a specific game so players see it as "Next Up" while inviting friends.
   */
  const handleCreateOnlineRoom = async (initialGame?: HubGameMeta) => {
    if (busyAction) return;
    sfx.join();
    setJoinError(null);
    setRoomNotice(null);
    setBusyAction(initialGame ? `create:${initialGame.id}` : 'create:hub');

    try {
      const code = generateHubRoomCode();
      const playerId = createHubPlayerId();
      const now = Date.now();
      const hostPlayer: HubPlayer = {
        id: playerId,
        profileId,
        name: userProfile.displayName || 'Player',
        avatar: userProfile.avatar || '🦊',
        score: 0,
        isHost: true,
        status: 'online',
        lastSeenAt: now,
        joinedAt: now,
      };

      const initialSession: HubSessionState = {
        roomCode: code,
        hostId: profileId,
        gameId: initialGame ? initialGame.id : 'emoji_decode',
        // Always start lobby as 'everyone' so 2–8 players can join freely before picking a game
        category: 'everyone',
        playMode: 'online',
        status: 'lobby',
        memberIds: [profileId],
        players: [hostPlayer],
        round: 0,
        turnPlayerId: playerId,
        payload: initialGame ? { __queuedGameId: initialGame.id } : {},
        rematchCount: 0,
        clientUpdatedAt: now,
        createdAt: now,
      };

      const committedCode = await createOnlineHubRoom(initialSession);
      const committedSession: HubSessionState = {
        ...initialSession,
        roomCode: committedCode,
      };
      cloudChainRef.current = Promise.resolve();

      setPassPlayModal({ kind: 'closed' });
      setLocalPlayerId(playerId);
      setIsHost(true);
      setSession(committedSession);
      if (initialGame) {
        setRoomNotice(
          `Room ${committedCode} is open with ${initialGame.title} queued. Share your code — once friends join, play any of the 26 games without rejoining!`
        );
      } else {
        setRoomNotice(
          `Room ${committedCode} is live! Share the code or invite link once, then play any game together.`
        );
      }
    } catch (err) {
      console.warn('[Gaming Hub] Could not create online room:', err);
      setJoinError('Could not create online game room right now. Please try again.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleJoinOnlineRoom = useCallback(
    async (rawCode?: string) => {
      const code = normalizeHubRoomCode(rawCode ?? joinCodeInput);
      if (!code || busyAction) return;
      setJoinError(null);
      setRoomNotice(null);
      setBusyAction('join');

      try {
        const playerId = createHubPlayerId();
        const now = Date.now();
        const player: HubPlayer = {
          id: playerId,
          profileId,
          name: userProfile.displayName || 'Player',
          avatar: userProfile.avatar || '🦊',
          score: 0,
          isHost: false,
          status: 'online',
          lastSeenAt: now,
          joinedAt: now,
        };

        const res = await joinOnlineHubRoom({ roomCode: code, player });
        if (!res.ok) {
          setJoinError(res.error);
          return;
        }

        sfx.join();
        const matchedMe =
          res.session.players.find((p) => p.profileId === profileId) ?? player;
        latestUpdatedAtRef.current = res.session.clientUpdatedAt;
        setPassPlayModal({ kind: 'closed' });
        setLocalPlayerId(matchedMe.id);
        setIsHost(matchedMe.isHost);
        setSession(res.session);
        setJoinCodeInput('');
        clearHubRoomCodeFromUrl();
        setRoomNotice(
          `Connected to room ${res.session.roomCode}! Pick any game below to play together.`
        );
      } finally {
        setBusyAction(null);
      }
    },
    [busyAction, joinCodeInput, profileId, userProfile.avatar, userProfile.displayName]
  );

  // Auto-join when arriving via a ?hubRoom=CODE invite link
  useEffect(() => {
    if (autoJoinAttemptedRef.current || session) return;
    const inviteCode = readHubRoomCodeFromUrl();
    if (inviteCode) {
      autoJoinAttemptedRef.current = true;
      handleJoinOnlineRoom(inviteCode);
    }
  }, [handleJoinOnlineRoom, session]);

  /**
   * Starts or updates a persistent Pass & Play crew session.
   * If `game` is provided, launches straight into that game; otherwise opens the 26-game hub with the crew ready.
   */
  const handleConfirmPassPlay = (game: HubGameMeta | null, players: HubPlayer[]) => {
    const now = Date.now();
    if (session && session.playMode === 'passplay') {
      handleUpdateSession((prev) => ({
        ...prev,
        players,
        turnPlayerId: players[0]?.id ?? '',
        ...(game
          ? {
              gameId: game.id,
              category: game.category,
              status: 'playing',
              round: 1,
              payload: {},
              rematchCount: prev.rematchCount + 1,
            }
          : {
              status: 'lobby',
              category: 'everyone',
              round: 0,
              payload: {},
            }),
      }));
      setLocalPlayerId(players[0]?.id ?? 'pp-1');
      setPassPlayModal({ kind: 'closed' });
      setRoomNotice(null);
      return;
    }

    const localSession: HubSessionState = {
      roomCode: `LOCAL-${now.toString(36).toUpperCase().slice(-5)}`,
      hostId: profileId,
      gameId: game ? game.id : 'emoji_decode',
      category: game ? game.category : 'everyone',
      playMode: 'passplay',
      status: game ? 'playing' : 'lobby',
      memberIds: [profileId],
      players,
      round: game ? 1 : 0,
      turnPlayerId: players[0]?.id ?? '',
      payload: {},
      rematchCount: game ? 1 : 0,
      clientUpdatedAt: now,
      createdAt: now,
    };

    latestUpdatedAtRef.current = now;
    setPassPlayModal({ kind: 'closed' });
    setLocalPlayerId(players[0]?.id ?? 'pp-1');
    setIsHost(true);
    setSession(localSession);
    setRoomNotice(null);
  };

  /**
   * Launches ANY of the 26 games directly inside the ALREADY-CONNECTED room!
   * No leaving, no re-entering room codes — all players transition together in real time.
   */
  const handleLaunchGameInSession = (game: HubGameMeta) => {
    if (!session) return;
    setJoinError(null);
    setRoomNotice(null);

    const activePlayers = session.players.filter((p) => p.status !== 'disconnected');

    if (activePlayers.length > game.maxPlayers) {
      setJoinError(
        `${game.title} supports up to ${game.maxPlayers} players, and there are currently ${activePlayers.length} active players in your room.`
      );
      return;
    }

    if (activePlayers.length < game.minPlayers) {
      // Queue this game as "Next Up" in the room so everyone sees what's ready when friends arrive
      sfx.click();
      handleUpdateSession((prev) => ({
        ...prev,
        gameId: game.id,
        category: 'everyone',
        status: 'lobby',
        payload: {
          ...prev.payload,
          __queuedGameId: game.id,
        },
      }));
      const needed = game.minPlayers - activePlayers.length;
      setRoomNotice(
        `${game.title} is queued! Share room code ${session.roomCode} — waiting for ${needed} more ${needed === 1 ? 'player' : 'players'} to join.`
      );
      return;
    }

    sfx.join();
    setSpotlightGameId(null);
    handleUpdateSession((prev) => {
      const cleanedPlayers = prev.players.filter((p) => p.status !== 'disconnected');
      const finalPlayers = (cleanedPlayers.length > 0 ? cleanedPlayers : prev.players).map(
        (p, idx) => ({
          ...p,
          score: 0,
          isHost: cleanedPlayers.some((cp) => cp.isHost) ? p.isHost : idx === 0,
        })
      );
      const nextMemberIds = Array.from(
        new Set(finalPlayers.map((p) => p.profileId).filter(Boolean))
      );

      return {
        ...prev,
        gameId: game.id,
        category: game.category,
        status: 'playing',
        round: 1,
        turnPlayerId: finalPlayers[0]?.id ?? '',
        payload: {},
        rematchCount: prev.rematchCount + 1,
        players: finalPlayers,
        memberIds: nextMemberIds.length > 0 ? nextMemberIds : prev.memberIds,
      };
    });
  };

  /**
   * Returns the ENTIRE room back to the interactive 26-game Hub WITHOUT disconnecting anyone.
   * Works for both Online Rooms and Pass & Play crews.
   */
  const handleSwitchGameInRoom = () => {
    if (!session) return;
    sfx.click();
    setJoinError(null);
    setRoomNotice(null);

    handleUpdateSession((prev) => {
      const activePlayers = prev.players.filter((p) => p.status !== 'disconnected');
      const keptPlayers = (activePlayers.length > 0 ? activePlayers : prev.players).map(
        (p, idx) => ({
          ...p,
          score: 0,
          isHost: activePlayers.some((ap) => ap.isHost) ? p.isHost : idx === 0,
        })
      );
      const nextMemberIds = Array.from(
        new Set(keptPlayers.map((p) => p.profileId).filter(Boolean))
      );

      return {
        ...prev,
        status: 'lobby',
        // Return lobby category to 'everyone' so additional friends (up to 8) can join seamlessly
        category: 'everyone',
        round: 0,
        payload: {},
        players: keptPlayers,
        memberIds: nextMemberIds.length > 0 ? nextMemberIds : prev.memberIds,
      };
    });
  };

  const handleFinishGame = useCallback(
    (summary: HubGameResultSummary, finalPlayers: HubPlayer[]) => {
      sfx.win();
      handleUpdateSession((prev) => ({
        ...prev,
        status: 'results',
        players: finalPlayers,
        payload: {
          ...prev.payload,
          __resultSummary: summary,
        },
      }));
    },
    [handleUpdateSession]
  );

  const handleRematch = () => {
    sfx.join();
    handleUpdateSession((prev) => ({
      ...prev,
      status: 'playing',
      round: 1,
      turnPlayerId: prev.players[0]?.id ?? '',
      payload: {},
      rematchCount: prev.rematchCount + 1,
      players: prev.players.map((p) => ({ ...p, score: 0 })),
    }));
  };

  const handleLeaveRoom = async () => {
    if (session?.playMode === 'online') {
      await leaveOnlineHubRoom({
        roomCode: session.roomCode,
        profileId,
        playerId: localPlayerId,
      });
      clearHubRoomCodeFromUrl();
    }
    setSession(null);
    setPassPlayModal({ kind: 'closed' });
    setLocalPlayerId('');
    setIsHost(false);
    setFitsRoomOnly(false);
    setRoomNotice(null);
    setJoinError(null);
  };

  const handleCopyCode = async () => {
    if (!session || session.playMode !== 'online') return;
    sfx.click();
    await copyToClipboard(session.roomCode);
    setCopiedCode(true);
    window.setTimeout(() => setCopiedCode(false), 1800);
  };

  const handleCopyInvite = async () => {
    if (!session || session.playMode !== 'online') return;
    sfx.click();
    await copyToClipboard(buildHubInviteLink(session.roomCode));
    setCopiedInvite(true);
    window.setTimeout(() => setCopiedInvite(false), 1800);
  };

  const roomPlayerCount = session ? session.players.length : 0;
  const activeOnlineCount = session
    ? session.players.filter((p) => p.status !== 'disconnected').length
    : 0;

  const filteredGames = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return HUB_GAMES.filter((g) => {
      if (selectedCategory !== 'all' && g.category !== selectedCategory) return false;
      if (fitsRoomOnly && session && roomPlayerCount > g.maxPlayers) return false;
      if (!q) return true;
      return (
        g.title.toLowerCase().includes(q) ||
        g.tagline.toLowerCase().includes(q) ||
        g.category.toLowerCase().includes(q)
      );
    });
  }, [selectedCategory, searchQuery, fitsRoomOnly, session, roomPlayerCount]);

  /**
   * Tactile "Surprise Me" random game picker with quick roulette highlight ticks.
   */
  const handleSurpriseMe = () => {
    const compatiblePool = filteredGames.filter(
      (g) => !session || roomPlayerCount <= g.maxPlayers
    );
    const pool = compatiblePool.length > 0 ? compatiblePool : HUB_GAMES;
    if (pool.length === 0) return;

    if (spinTimerRef.current !== null) {
      window.clearTimeout(spinTimerRef.current);
    }

    let step = 0;
    const totalSteps = 7;

    const tick = () => {
      const candidate = pool[Math.floor(Math.random() * pool.length)];
      setSpinningGameId(candidate.id);
      if (step < totalSteps) {
        sfx.click();
        step += 1;
        spinTimerRef.current = window.setTimeout(tick, 65 + step * 16);
      } else {
        sfx.join();
        setSpinningGameId(null);
        setSpotlightGameId(candidate.id);
        spinTimerRef.current = null;
      }
    };

    tick();
  };

  const queuedGameId =
    session?.status === 'lobby' &&
    typeof session.payload?.__queuedGameId === 'string'
      ? (session.payload.__queuedGameId as HubGameId)
      : null;

  const queuedGame = queuedGameId ? getHubGameMeta(queuedGameId) : null;
  const spotlightGame = spotlightGameId ? getHubGameMeta(spotlightGameId) : null;

  const theme = getModeTheme(
    session && session.status !== 'lobby'
      ? hubCategoryToGroupMode(session.category)
      : activeMode
  );

  const renderActiveGame = (activeSession: HubSessionState) => {
    const commonProps = {
      session: activeSession,
      localPlayerId,
      isHost,
      onUpdateSession: handleUpdateSession,
      onFinishGame: handleFinishGame,
    };

    const key = `${activeSession.roomCode}-${activeSession.gameId}-${activeSession.rematchCount}`;

    switch (activeSession.gameId as HubGameId) {
      // Couples (1–6)
      case 'mind_sync':
        return <MindSyncGame key={key} {...commonProps} />;
      case 'decode_my_mind':
        return <DecodeMyMindGame key={key} {...commonProps} />;
      case 'choose_our_fate':
        return <ChooseOurFateGame key={key} {...commonProps} />;
      case 'draw_our_memory':
        return <DrawOurMemoryGame key={key} {...commonProps} />;
      case 'complete_my_sentence':
        return <CompleteMySentenceGame key={key} {...commonProps} />;
      case 'relationship_detective':
        return <RelationshipDetectiveGame key={key} {...commonProps} />;
      // Friends (7–12)
      case 'whos_most_likely':
        return <WhosMostLikelyGame key={key} {...commonProps} />;
      case 'bluff_master':
        return <BluffMasterGame key={key} {...commonProps} />;
      case 'silent_chaos':
        return <SilentChaosGame key={key} {...commonProps} />;
      case 'friend_memory_test':
        return <FriendMemoryTestGame key={key} {...commonProps} />;
      case 'chaos_wheel':
        return <ChaosWheelGame key={key} {...commonProps} />;
      case 'secret_identity':
        return <SecretIdentityGame key={key} {...commonProps} />;
      // Everyone (13–22)
      case 'emoji_decode':
        return <EmojiDecodeGame key={key} {...commonProps} />;
      case 'never_have_i_ever':
        return <NeverHaveIEverGame key={key} {...commonProps} />;
      case 'rapid_fire':
        return <RapidFireGame key={key} {...commonProps} />;
      case 'hub_two_truths':
        return <HubTwoTruthsGame key={key} {...commonProps} />;
      case 'prediction_game':
        return <PredictionGame key={key} {...commonProps} />;
      case 'word_association':
        return <WordAssociationGame key={key} {...commonProps} />;
      case 'memory_match':
        return <MemoryMatchGame key={key} {...commonProps} />;
      case 'story_builder':
        return <StoryBuilderGame key={key} {...commonProps} />;
      case 'hot_takes':
        return <HotTakesGame key={key} {...commonProps} />;
      case 'photo_challenge':
        return <PhotoChallengeGame key={key} {...commonProps} />;
      // Special (23–26)
      case 'dare_roulette':
        return <DareRouletteGame key={key} {...commonProps} />;
      case 'who_said_that':
        return <WhoSaidThatGame key={key} {...commonProps} />;
      case 'time_capsule':
        return <TimeCapsuleGame key={key} {...commonProps} />;
      case 'the_impostor':
        return <TheImpostorGame key={key} {...commonProps} />;
      default:
        return null;
    }
  };

  // ==================== VIEW 1: PASS & PLAY CREW / GAME SETUP ====================
  if (passPlayModal.kind !== 'closed') {
    return (
      <main className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-10">
        <PassPlaySetup
          game={passPlayModal.kind === 'game' ? passPlayModal.game : null}
          activeMode={activeMode}
          defaultPlayerName={userProfile.displayName}
          defaultPlayerAvatar={userProfile.avatar}
          profileId={profileId}
          initialPlayers={
            session?.playMode === 'passplay' ? session.players : undefined
          }
          onBack={() => setPassPlayModal({ kind: 'closed' })}
          onStart={(players) =>
            handleConfirmPassPlay(
              passPlayModal.kind === 'game' ? passPlayModal.game : null,
              players
            )
          }
        />
      </main>
    );
  }

  // ==================== VIEW 2: ACTIVE GAMEPLAY OR RESULTS (STAY IN SAME ROOM) ====================
  if (session && (session.status === 'playing' || session.status === 'results')) {
    const meta = getHubGameMeta(session.gameId);

    if (session.status === 'results') {
      const storedSummary = session.payload.__resultSummary as
        | HubGameResultSummary
        | undefined;
      const fallbackRanked = rankPlayers(session.players);
      const summary: HubGameResultSummary = storedSummary ?? {
        headline: `${fallbackRanked[0]?.avatar ?? '🏆'} ${fallbackRanked[0]?.name ?? 'Champion'} Wins!`,
        subheadline: `Completed ${meta.title}.`,
        highlights: [],
      };

      return (
        <main className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-10">
          <GameResultsView
            game={meta}
            players={session.players}
            localPlayerId={localPlayerId}
            playMode={session.playMode}
            roomCode={session.roomCode}
            summary={summary}
            onRematch={handleRematch}
            onSwitchGame={handleSwitchGameInRoom}
            onLeaveRoom={handleLeaveRoom}
          />
        </main>
      );
    }

    // Active Gameplay View with In-Room Switch Game Bar
    return (
      <main className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-5 sm:py-8 space-y-5">
        <div className={`rounded-2xl p-3.5 sm:px-5 flex flex-wrap items-center justify-between gap-3 ${theme.surface}`}>
          <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
            <button
              type="button"
              onClick={handleSwitchGameInRoom}
              className={`min-h-[40px] px-3.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 ${theme.secondaryBtn}`}
            >
              <LayoutGrid className="w-3.5 h-3.5" />
              <span>Switch Game</span>
            </button>

            <div className="min-w-0">
              <div className="font-display text-sm sm:text-base font-extrabold text-stone-900 dark:text-white truncate">
                {meta.title}
              </div>
              <div className="text-[11px] font-medium text-stone-500 dark:text-slate-400 flex items-center gap-2 flex-wrap">
                <span className="font-mono">
                  {session.playMode === 'online' ? `Room ${session.roomCode}` : 'Pass & Play'}
                </span>
                {session.playMode === 'online' && (
                  <button
                    type="button"
                    onClick={handleCopyInvite}
                    className={`inline-flex items-center gap-1 font-semibold hover:underline cursor-pointer whitespace-nowrap ${theme.accentText}`}
                  >
                    {copiedInvite ? (
                      <>
                        <Check className="w-3 h-3 text-emerald-500" />
                        <span>Invite Copied</span>
                      </>
                    ) : (
                      <>
                        <Link2 className="w-3 h-3" />
                        <span>Copy Invite</span>
                      </>
                    )}
                  </button>
                )}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Live Player Scores & Real Presence */}
            {rankPlayers(session.players).map((p) => {
              const statusDot =
                p.status === 'online'
                  ? 'bg-emerald-500'
                  : p.status === 'away'
                  ? 'bg-amber-400'
                  : 'bg-stone-400';
              return (
                <div
                  key={p.id}
                  className={`px-2.5 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 border ${
                    p.id === localPlayerId && session.playMode === 'online'
                      ? `${theme.accentSoftBg} ${theme.accentText} border-current/20`
                      : 'bg-stone-50 dark:bg-slate-900/70 text-stone-700 dark:text-slate-200 border-stone-200/70 dark:border-slate-700/70'
                  }`}
                >
                  {session.playMode === 'online' && (
                    <span
                      className={`w-1.5 h-1.5 rounded-full shrink-0 ${statusDot}`}
                      title={`Status: ${p.status}`}
                    />
                  )}
                  <span>{p.avatar}</span>
                  <span className="max-w-[76px] truncate">{p.name}</span>
                  <span className="font-mono font-bold tabular-nums">{p.score}</span>
                </div>
              );
            })}

            <button
              type="button"
              onClick={() => {
                sfx.click();
                handleLeaveRoom();
              }}
              aria-label={session.playMode === 'online' ? 'Leave room' : 'End session'}
              title={session.playMode === 'online' ? 'Leave Room' : 'End Session'}
              className="min-h-[38px] px-2.5 rounded-xl text-xs font-semibold text-stone-500 hover:text-rose-600 dark:text-slate-400 dark:hover:text-rose-400 hover:bg-stone-100 dark:hover:bg-slate-800 flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0 transition-colors"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Leave</span>
            </button>
          </div>
        </div>

        {/* Active Game Component */}
        {renderActiveGame(session)}
      </main>
    );
  }

  // ==================== VIEW 3: INTERACTIVE GAMING HUB & PERSISTENT ROOM CONSOLE ====================
  const isConnectedOnline = session?.playMode === 'online';
  const isConnectedPassPlay = session?.playMode === 'passplay';

  return (
    <main className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 space-y-6">
      {/* TOP COMMAND CENTER: Either Live Connected Room Console OR Quick Room Entry Dock */}
      {session ? (
        <section className={`rounded-3xl p-5 sm:p-6 space-y-5 ${theme.surface}`}>
          {/* Top Row: Room Identity + Code Copy + Leave */}
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-stone-200/70 dark:border-slate-800/80">
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-2.5">
                <span
                  className={`inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider ${
                    isConnectedOnline
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : theme.accentText
                  }`}
                >
                  {isConnectedOnline ? (
                    <Globe className="w-4 h-4" />
                  ) : (
                    <Smartphone className="w-4 h-4" />
                  )}
                  <span>
                    {isConnectedOnline
                      ? 'Connected Online Room'
                      : 'Pass & Play Crew Active'}
                  </span>
                </span>
                <span className="text-xs text-stone-400 dark:text-slate-500">·</span>
                <span className="text-xs font-semibold text-stone-600 dark:text-slate-300 tabular-nums">
                  {activeOnlineCount}/{isConnectedOnline ? 8 : 8} Players Ready
                </span>
              </div>

              <h1 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight text-stone-900 dark:text-white">
                Pick Any Game — Everyone Plays Together
              </h1>
              <p className="text-xs sm:text-sm text-stone-600 dark:text-slate-300">
                {isConnectedOnline
                  ? 'Tap Play Now on any game card below and everyone in this room jumps in together. Switch games anytime without leaving.'
                  : 'Tap Play Now on any game card below to start immediately with your crew — no need to re-enter player names.'}
              </p>
            </div>

            {/* Room Code / Crew Controls */}
            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              {isConnectedOnline ? (
                <div
                  className={`rounded-2xl px-4 py-2.5 flex flex-wrap items-center gap-3 ${theme.surfaceSubtle}`}
                >
                  <div>
                    <div className="text-[10px] font-bold uppercase tracking-wider text-stone-500 dark:text-slate-400">
                      Room Code
                    </div>
                    <div className="font-mono text-xl font-extrabold tracking-[0.18em] text-stone-900 dark:text-white leading-tight">
                      {session.roomCode}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={handleCopyCode}
                      className={`min-h-[40px] px-3 rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${theme.secondaryBtn}`}
                    >
                      {copiedCode ? (
                        <Check className="w-3.5 h-3.5 text-emerald-500" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                      <span>{copiedCode ? 'Copied' : 'Code'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleCopyInvite}
                      className={`min-h-[40px] px-3 rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${theme.primaryBtn}`}
                    >
                      {copiedInvite ? (
                        <Check className="w-3.5 h-3.5" />
                      ) : (
                        <Link2 className="w-3.5 h-3.5" />
                      )}
                      <span>{copiedInvite ? 'Link Copied' : 'Invite Link'}</span>
                    </button>
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    sfx.click();
                    setPassPlayModal({ kind: 'crew' });
                  }}
                  className={`min-h-[42px] px-4 rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${theme.secondaryBtn}`}
                >
                  <UserCog className="w-4 h-4" />
                  <span>Edit Crew ({session.players.length})</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  sfx.click();
                  setHistoryOpen(true);
                }}
                className={`min-h-[42px] px-3.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${theme.secondaryBtn}`}
              >
                <History className="w-4 h-4" />
                <span className="tabular-nums">{history.totalMatches}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  sfx.click();
                  handleLeaveRoom();
                }}
                className="min-h-[42px] px-3.5 rounded-xl text-xs font-semibold text-stone-600 dark:text-slate-300 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50/70 dark:hover:bg-rose-950/40 flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors"
              >
                <LogOut className="w-4 h-4" />
                <span>{isConnectedOnline ? 'Leave Room' : 'End Crew'}</span>
              </button>
            </div>
          </div>

          {/* Connected Players Roster Strip */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-bold uppercase tracking-wider text-stone-500 dark:text-slate-400 mr-1 flex items-center gap-1.5">
                <Users className="w-3.5 h-3.5" />
                <span>In Room</span>
              </span>
              {session.players.map((p) => {
                const isSelf = isConnectedOnline && p.id === localPlayerId;
                const statusColor =
                  p.status === 'online'
                    ? 'bg-emerald-500'
                    : p.status === 'away'
                    ? 'bg-amber-400'
                    : 'bg-stone-400';
                return (
                  <div
                    key={p.id}
                    className={`px-3 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 border ${
                      isSelf
                        ? `${theme.accentSoftBg} ${theme.accentText} border-current/25`
                        : 'bg-stone-50/90 dark:bg-slate-900/70 text-stone-800 dark:text-slate-200 border-stone-200/80 dark:border-slate-700/80'
                    }`}
                  >
                    {isConnectedOnline && (
                      <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${statusColor}`} />
                    )}
                    <span className="text-sm leading-none">{p.avatar}</span>
                    <span className="max-w-[110px] truncate">
                      {p.name}
                      {isSelf ? ' (You)' : ''}
                    </span>
                    {p.isHost && (
                      <Crown
                        className="w-3 h-3 text-amber-500 shrink-0"
                        aria-label="Room Host"
                      />
                    )}
                  </div>
                );
              })}

              {isConnectedOnline && activeOnlineCount < 2 && (
                <span className="text-xs font-medium text-amber-700 dark:text-amber-300 ml-1">
                  Waiting for at least 1 friend to join code {session.roomCode}
                </span>
              )}
            </div>
          </div>

          {/* Queued "Next Up" Game Banner (when someone picked a game while waiting for friends) */}
          {queuedGame && (
            <div
              className={`rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 border border-stone-200/80 dark:border-slate-700/70 ${theme.surfaceSubtle}`}
            >
              <div className="flex items-center gap-3 min-w-0">
                <div
                  className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${theme.accentSoftBg} ${theme.accentText}`}
                >
                  {(() => {
                    const QIcon = ICON_MAP[queuedGame.iconName] ?? Gamepad2;
                    return <QIcon className="w-5 h-5" />;
                  })()}
                </div>
                <div className="min-w-0">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-stone-500 dark:text-slate-400">
                    Next Up in Room · {queuedGame.minPlayers}–{queuedGame.maxPlayers}P
                  </div>
                  <div className="font-display text-base font-extrabold text-stone-900 dark:text-white truncate">
                    {queuedGame.title}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {activeOnlineCount >= queuedGame.minPlayers &&
                roomPlayerCount <= queuedGame.maxPlayers ? (
                  <button
                    type="button"
                    onClick={() => handleLaunchGameInSession(queuedGame)}
                    className={`min-h-[42px] px-4 rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${theme.primaryBtn}`}
                  >
                    <Play className="w-3.5 h-3.5 fill-current" />
                    <span>Launch {queuedGame.title}</span>
                  </button>
                ) : (
                  <span className="text-xs font-semibold text-stone-600 dark:text-slate-300 tabular-nums">
                    {roomPlayerCount > queuedGame.maxPlayers
                      ? `Max ${queuedGame.maxPlayers} players`
                      : `Need ${queuedGame.minPlayers - activeOnlineCount} more player${queuedGame.minPlayers - activeOnlineCount === 1 ? '' : 's'}`}
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => {
                    sfx.click();
                    handleUpdateSession((prev) => {
                      const nextPayload = { ...prev.payload };
                      delete nextPayload.__queuedGameId;
                      return { ...prev, payload: nextPayload };
                    });
                  }}
                  aria-label="Clear queued game"
                  className="min-h-[38px] min-w-[38px] rounded-xl flex items-center justify-center text-stone-400 hover:text-stone-700 dark:hover:text-white hover:bg-stone-200/60 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}

          {(joinError || roomNotice) && (
            <div
              role="alert"
              className={`rounded-xl px-4 py-3 text-xs sm:text-sm font-medium flex items-center justify-between gap-3 ${
                joinError
                  ? 'bg-rose-50 text-rose-700 border border-rose-200 dark:bg-rose-950/50 dark:text-rose-300 dark:border-rose-800/60'
                  : 'bg-emerald-50 text-emerald-800 border border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-200 dark:border-emerald-800/60'
              }`}
            >
              <span>{joinError || roomNotice}</span>
              <button
                type="button"
                onClick={() => {
                  setJoinError(null);
                  setRoomNotice(null);
                }}
                aria-label="Dismiss notice"
                className="shrink-0 opacity-70 hover:opacity-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}
        </section>
      ) : (
        /* STATE A: NOT IN A ROOM YET — Interactive Join-Once Command Dock */
        <section className={`rounded-3xl p-6 sm:p-7 space-y-6 ${theme.surface}`}>
          <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-5">
            <div className="space-y-2 max-w-2xl">
              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    sfx.click();
                    onClose();
                  }}
                  className="min-h-[36px] px-3 rounded-xl text-xs font-semibold text-stone-600 dark:text-slate-300 hover:bg-stone-100 dark:hover:bg-slate-800 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Home</span>
                </button>
                <span className="text-stone-300 dark:text-slate-700">·</span>
                <span
                  className={`text-xs font-bold uppercase tracking-wider inline-flex items-center gap-1.5 ${theme.accentText}`}
                >
                  <Gamepad2 className="w-4 h-4" />
                  <span>26 Interactive Games</span>
                </span>
              </div>

              <h1 className="font-display text-3xl sm:text-4xl font-extrabold tracking-tight text-stone-900 dark:text-white">
                Couples &amp; Friends Gaming Hub
              </h1>
              <p className="text-sm sm:text-base text-stone-600 dark:text-slate-300 leading-relaxed">
                Open or join a room <strong>once</strong>, then jump freely across all 26 games together — or set up a Pass &amp; Play crew on one screen.
              </p>
            </div>

            <button
              type="button"
              onClick={() => {
                sfx.click();
                setHistoryOpen(true);
              }}
              className={`min-h-[42px] px-4 rounded-xl text-xs font-semibold flex items-center gap-2.5 cursor-pointer whitespace-nowrap shrink-0 self-start ${theme.secondaryBtn}`}
            >
              <History className="w-4 h-4" />
              <span>Match History</span>
              <span className="font-mono text-[11px] tabular-nums opacity-75">
                {history.totalMatches} · {history.totalWins}W
              </span>
            </button>
          </div>

          {/* 3-Column Interactive Room Entry Dock */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
            {/* 1. Create Persistent Online Room */}
            <button
              type="button"
              disabled={Boolean(busyAction)}
              onClick={() => handleCreateOnlineRoom()}
              className={`group rounded-2xl p-4 text-left flex flex-col justify-between gap-3 cursor-pointer transition-all duration-150 hover:-translate-y-0.5 active:scale-[0.99] disabled:opacity-60 ${theme.primaryBtn}`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="w-9 h-9 rounded-xl bg-white/15 flex items-center justify-center">
                  <Plus className="w-5 h-5" />
                </span>
                <span className="text-[11px] font-bold uppercase tracking-wider opacity-85">
                  2–8 Players
                </span>
              </div>
              <div>
                <div className="font-display text-base font-extrabold">
                  {busyAction === 'create:hub' ? 'Opening Room…' : 'Create Online Room'}
                </div>
                <div className="text-xs opacity-90 mt-0.5">
                  One code for all 26 games — switch anytime
                </div>
              </div>
            </button>

            {/* 2. Join Existing Room by Code */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleJoinOnlineRoom();
              }}
              className={`rounded-2xl p-4 flex flex-col justify-between gap-3 border border-stone-200/80 dark:border-slate-700/70 ${theme.surfaceSubtle}`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-stone-800 dark:text-slate-100 flex items-center gap-1.5">
                  <Globe className={`w-4 h-4 ${theme.accentText}`} />
                  <span>Join Existing Room</span>
                </span>
                <span className="text-[11px] font-medium text-stone-500 dark:text-slate-400">
                  6-char code
                </span>
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  maxLength={8}
                  value={joinCodeInput}
                  onChange={(e) => {
                    setJoinCodeInput(e.target.value.toUpperCase());
                    if (joinError) setJoinError(null);
                  }}
                  placeholder="HUB482"
                  aria-label="Enter Gaming Hub room code"
                  className="flex-1 min-w-0 min-h-[42px] px-3 rounded-xl font-mono text-sm uppercase tracking-widest bg-white dark:bg-slate-950/70 border border-stone-200 dark:border-slate-700 focus:outline-none focus:ring-2 focus:ring-indigo-500 dark:text-white"
                />
                <button
                  type="submit"
                  disabled={!joinCodeInput.trim() || busyAction === 'join'}
                  className={`min-h-[42px] px-4 rounded-xl text-xs font-semibold cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0 ${theme.primaryBtn}`}
                >
                  {busyAction === 'join' ? 'Joining…' : 'Join'}
                </button>
              </div>
            </form>

            {/* 3. Start Reusable Pass & Play Crew */}
            <button
              type="button"
              disabled={Boolean(busyAction)}
              onClick={() => {
                sfx.click();
                setPassPlayModal({ kind: 'crew' });
              }}
              className={`group rounded-2xl p-4 text-left flex flex-col justify-between gap-3 cursor-pointer transition-all duration-150 hover:-translate-y-0.5 active:scale-[0.99] border border-stone-200/80 dark:border-slate-700/70 ${theme.surfaceSubtle} hover:border-stone-300 dark:hover:border-slate-600`}
            >
              <div className="flex items-center justify-between gap-2">
                <span
                  className={`w-9 h-9 rounded-xl flex items-center justify-center ${theme.accentSoftBg} ${theme.accentText}`}
                >
                  <Smartphone className="w-5 h-5" />
                </span>
                <span className="text-[11px] font-bold uppercase tracking-wider text-stone-500 dark:text-slate-400">
                  One Device
                </span>
              </div>
              <div>
                <div className="font-display text-base font-extrabold text-stone-900 dark:text-white">
                  Pass &amp; Play Crew
                </div>
                <div className="text-xs text-stone-600 dark:text-slate-300 mt-0.5">
                  Add players once and hop between games
                </div>
              </div>
            </button>
          </div>

          {(joinError || roomNotice) && (
            <div
              role="alert"
              className={`rounded-xl px-4 py-3 text-xs sm:text-sm font-medium ${
                joinError
                  ? 'bg-rose-50 text-rose-700 border border-rose-200 dark:bg-rose-950/50 dark:text-rose-300 dark:border-rose-800/60'
                  : 'bg-amber-50 text-amber-800 border border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800/60'
              }`}
            >
              {joinError || roomNotice}
            </div>
          )}
        </section>
      )}

      {/* INTERACTIVE "SURPRISE ME" SPOTLIGHT DRAWER (when spun) */}
      {spotlightGame && (
        <section
          className={`rounded-3xl p-5 sm:p-6 border-2 border-amber-400/70 dark:border-amber-500/50 transition-all ${theme.surface}`}
        >
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-5">
            <div className="flex items-start gap-4 min-w-0">
              <div
                className={`w-13 h-13 rounded-2xl flex items-center justify-center shrink-0 ${
                  getModeTheme(hubCategoryToGroupMode(spotlightGame.category)).accentSoftBg
                } ${getModeTheme(hubCategoryToGroupMode(spotlightGame.category)).accentText}`}
              >
                {(() => {
                  const SIcon = ICON_MAP[spotlightGame.iconName] ?? Gamepad2;
                  return <SIcon className="w-6 h-6" />;
                })()}
              </div>
              <div className="space-y-1.5 min-w-0">
                <div className="flex flex-wrap items-center gap-2 text-xs font-bold uppercase tracking-wider text-amber-600 dark:text-amber-400">
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Random Pick</span>
                  <span className="text-stone-400">·</span>
                  <span className="font-mono tabular-nums text-stone-500 dark:text-slate-400">
                    #{String(spotlightGame.number).padStart(2, '0')} · {spotlightGame.minPlayers}–{spotlightGame.maxPlayers}P · {spotlightGame.estimatedMinutes}
                  </span>
                </div>
                <h2 className="font-display text-xl sm:text-2xl font-extrabold text-stone-900 dark:text-white">
                  {spotlightGame.title}
                </h2>
                <p className="text-sm text-stone-600 dark:text-slate-300">
                  {spotlightGame.tagline}
                </p>
                <ol className="pt-1 space-y-0.5 text-xs text-stone-500 dark:text-slate-400 list-decimal list-inside">
                  {spotlightGame.instructions.slice(0, 3).map((step, idx) => (
                    <li key={idx}>{step}</li>
                  ))}
                </ol>
              </div>
            </div>

            <div className="flex flex-wrap md:flex-col items-stretch gap-2 shrink-0 md:min-w-[180px]">
              {session ? (
                <button
                  type="button"
                  disabled={roomPlayerCount > spotlightGame.maxPlayers}
                  onClick={() => handleLaunchGameInSession(spotlightGame)}
                  className={`min-h-[44px] px-4 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap disabled:opacity-50 ${
                    getModeTheme(hubCategoryToGroupMode(spotlightGame.category)).primaryBtn
                  }`}
                >
                  <Play className="w-4 h-4 fill-current" />
                  <span>
                    {roomPlayerCount > spotlightGame.maxPlayers
                      ? `Max ${spotlightGame.maxPlayers}P`
                      : activeOnlineCount < spotlightGame.minPlayers
                      ? 'Queue in Room'
                      : 'Play Now'}
                  </span>
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    disabled={Boolean(busyAction)}
                    onClick={() => handleCreateOnlineRoom(spotlightGame)}
                    className={`min-h-[42px] px-4 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap ${
                      getModeTheme(hubCategoryToGroupMode(spotlightGame.category)).primaryBtn
                    }`}
                  >
                    <Globe className="w-4 h-4" />
                    <span>Open Online Room</span>
                  </button>
                  <button
                    type="button"
                    disabled={Boolean(busyAction)}
                    onClick={() => {
                      sfx.click();
                      setPassPlayModal({ kind: 'game', game: spotlightGame });
                    }}
                    className={`min-h-[42px] px-4 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap ${theme.secondaryBtn}`}
                  >
                    <Smartphone className="w-4 h-4" />
                    <span>Pass &amp; Play</span>
                  </button>
                </>
              )}

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleSurpriseMe}
                  className={`flex-1 min-h-[38px] px-3 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap ${theme.secondaryBtn}`}
                >
                  <Dices className="w-3.5 h-3.5" />
                  <span>Spin Again</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    sfx.click();
                    setSpotlightGameId(null);
                  }}
                  aria-label="Close random pick"
                  className="min-h-[38px] min-w-[38px] rounded-xl flex items-center justify-center text-stone-400 hover:text-stone-700 dark:hover:text-white hover:bg-stone-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* INTERACTIVE FILTER RAIL: Categories + Search + Fits Room + Surprise Me */}
      <section className="space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          {/* Category Tabs */}
          <div
            className="flex items-center gap-2 overflow-x-auto pb-1 -mb-1"
            role="tablist"
            aria-label="Game categories"
          >
            <button
              type="button"
              role="tab"
              aria-selected={selectedCategory === 'all'}
              onClick={() => {
                sfx.click();
                setSelectedCategory('all');
              }}
              className={`min-h-[40px] px-4 rounded-xl text-xs sm:text-sm font-semibold cursor-pointer transition-colors whitespace-nowrap shrink-0 tabular-nums ${
                selectedCategory === 'all' ? theme.primaryBtn : theme.secondaryBtn
              }`}
            >
              All ({HUB_GAMES.length})
            </button>

            {HUB_CATEGORIES.map((cat) => {
              const count = HUB_GAMES.filter((g) => g.category === cat.id).length;
              const active = selectedCategory === cat.id;
              const catTheme = getModeTheme(hubCategoryToGroupMode(cat.id));
              return (
                <button
                  key={cat.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => {
                    sfx.click();
                    setSelectedCategory(cat.id);
                  }}
                  className={`min-h-[40px] px-4 rounded-xl text-xs sm:text-sm font-semibold cursor-pointer transition-colors whitespace-nowrap shrink-0 tabular-nums ${
                    active ? catTheme.primaryBtn : theme.secondaryBtn
                  }`}
                >
                  {cat.shortLabel} ({count})
                </button>
              );
            })}
          </div>

          {/* Search + Fits Room Toggle + Surprise Me Dice */}
          <div className="flex flex-wrap sm:flex-nowrap items-center gap-2">
            <div className="relative flex-1 sm:w-56">
              <Search className="w-4 h-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search games..."
                aria-label="Search games"
                className="w-full min-h-[40px] pl-9 pr-8 rounded-xl text-sm bg-white/90 dark:bg-slate-900/90 border border-stone-200 dark:border-slate-700 focus:outline-none focus:ring-2 focus:ring-indigo-500 dark:text-white"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="Clear search"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-stone-400 hover:text-stone-700 dark:hover:text-white cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {session && roomPlayerCount > 2 && (
              <button
                type="button"
                aria-pressed={fitsRoomOnly}
                onClick={() => {
                  sfx.click();
                  setFitsRoomOnly((v) => !v);
                }}
                className={`min-h-[40px] px-3.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 tabular-nums transition-colors ${
                  fitsRoomOnly ? theme.primaryBtn : theme.secondaryBtn
                }`}
              >
                <Users className="w-3.5 h-3.5" />
                <span>Fits {roomPlayerCount}P</span>
              </button>
            )}

            <button
              type="button"
              disabled={spinningGameId !== null}
              onClick={handleSurpriseMe}
              className={`min-h-[40px] px-3.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 transition-transform active:scale-95 ${theme.secondaryBtn}`}
            >
              <Dices
                className={`w-4 h-4 ${
                  spinningGameId ? 'animate-spin' : ''
                } ${theme.accentText}`}
              />
              <span>{spinningGameId ? 'Picking…' : 'Surprise Me'}</span>
            </button>
          </div>
        </div>

        {/* Category Subtitle & Count */}
        {selectedCategory !== 'all' && (
          <p className="text-xs sm:text-sm text-stone-600 dark:text-slate-300 px-1">
            {HUB_CATEGORIES.find((c) => c.id === selectedCategory)?.description}
          </p>
        )}
      </section>

      {/* INTERACTIVE 26-GAME CARDS GRID */}
      {filteredGames.length === 0 ? (
        <div className={`rounded-3xl p-10 text-center space-y-3 ${theme.surface}`}>
          <p className="font-display text-lg font-bold text-stone-900 dark:text-white">
            No matching games found
          </p>
          <p className="text-xs sm:text-sm text-stone-500 dark:text-slate-400">
            Try clearing your search or switching back to All Games.
          </p>
          <button
            type="button"
            onClick={() => {
              sfx.click();
              setSearchQuery('');
              setSelectedCategory('all');
              setFitsRoomOnly(false);
            }}
            className={`min-h-[40px] px-4 rounded-xl text-xs font-semibold cursor-pointer ${theme.secondaryBtn}`}
          >
            Reset Filters
          </button>
        </div>
      ) : (
        <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-5">
          {filteredGames.map((game) => {
            const Icon = ICON_MAP[game.iconName] ?? Gamepad2;
            const cardTheme = getModeTheme(hubCategoryToGroupMode(game.category));
            const categoryLabel =
              HUB_CATEGORIES.find((c) => c.id === game.category)?.shortLabel ??
              game.category;
            const creatingThis = busyAction === `create:${game.id}`;
            const rulesOpen = expandedRulesId === game.id;
            const isSpinHighlight =
              spinningGameId === game.id || spotlightGameId === game.id;
            const isQueuedThis = queuedGameId === game.id;

            // Player-count fit calculation when already in a room
            const tooManyPlayers = Boolean(session && roomPlayerCount > game.maxPlayers);
            const needsMorePlayers = Boolean(
              session &&
                !tooManyPlayers &&
                activeOnlineCount < game.minPlayers
            );
            const missingCount = game.minPlayers - activeOnlineCount;

            return (
              <article
                key={game.id}
                className={`group rounded-2xl p-5 flex flex-col justify-between gap-4 transition-all duration-200 ${
                  tooManyPlayers
                    ? 'opacity-70'
                    : 'hover:-translate-y-1 hover:shadow-lg'
                } ${
                  isSpinHighlight
                    ? 'ring-2 ring-amber-400 dark:ring-amber-400'
                    : isQueuedThis
                    ? 'ring-2 ring-emerald-500/70 dark:ring-emerald-400/70'
                    : ''
                } ${cardTheme.surface}`}
              >
                <div className="space-y-3">
                  {/* Top Meta Row: Icon + Unboxed Typographic Metadata */}
                  <div className="flex items-start justify-between gap-3">
                    <div
                      className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 transition-transform duration-200 group-hover:scale-105 ${cardTheme.accentSoftBg} ${cardTheme.accentText}`}
                    >
                      <Icon className="w-5 h-5" />
                    </div>

                    <div className="text-right space-y-0.5">
                      <div className="font-mono text-[11px] font-bold text-stone-400 dark:text-slate-500 tabular-nums">
                        #{String(game.number).padStart(2, '0')} · {categoryLabel}
                      </div>
                      <div className="flex items-center justify-end gap-2 text-[11px] font-semibold text-stone-500 dark:text-slate-400 tabular-nums">
                        <span className="inline-flex items-center gap-1">
                          <Users className="w-3 h-3" />
                          {game.minPlayers === game.maxPlayers
                            ? `${game.minPlayers}P`
                            : `${game.minPlayers}–${game.maxPlayers}P`}
                        </span>
                        <span>·</span>
                        <span className="inline-flex items-center gap-1">
                          <Timer className="w-3 h-3" />
                          {game.estimatedMinutes}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Title & Description */}
                  <div className="space-y-1">
                    <h2 className="font-display text-lg font-extrabold text-stone-900 dark:text-white leading-snug">
                      {game.title}
                    </h2>
                    <p className="text-xs sm:text-sm text-stone-600 dark:text-slate-300 leading-relaxed">
                      {game.tagline}
                    </p>
                  </div>

                  {/* Interactive Expandable "How to Play" Peek */}
                  <div>
                    <button
                      type="button"
                      aria-expanded={rulesOpen}
                      onClick={() => {
                        sfx.click();
                        setExpandedRulesId((curr) => (curr === game.id ? null : game.id));
                      }}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-stone-500 hover:text-stone-800 dark:text-slate-400 dark:hover:text-slate-100 cursor-pointer transition-colors"
                    >
                      <span>{rulesOpen ? 'Hide rules' : 'How to play'}</span>
                      {rulesOpen ? (
                        <ChevronUp className="w-3.5 h-3.5" />
                      ) : (
                        <ChevronDown className="w-3.5 h-3.5" />
                      )}
                    </button>

                    {rulesOpen && (
                      <ol
                        className={`mt-2.5 rounded-xl p-3 space-y-1 text-xs text-stone-600 dark:text-slate-300 list-decimal list-inside ${cardTheme.surfaceSubtle}`}
                      >
                        {game.instructions.map((step, idx) => (
                          <li key={idx} className="leading-relaxed">
                            {step}
                          </li>
                        ))}
                      </ol>
                    )}
                  </div>
                </div>

                {/* Smart Context-Aware Footer Actions */}
                <div className="pt-3 border-t border-stone-100 dark:border-slate-800/80">
                  {session ? (
                    <button
                      type="button"
                      disabled={tooManyPlayers}
                      onClick={() => handleLaunchGameInSession(game)}
                      className={`w-full min-h-[42px] px-4 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition-transform active:scale-[0.98] disabled:opacity-55 disabled:cursor-not-allowed whitespace-nowrap ${
                        tooManyPlayers
                          ? cardTheme.secondaryBtn
                          : needsMorePlayers
                          ? cardTheme.secondaryBtn
                          : cardTheme.primaryBtn
                      }`}
                    >
                      {tooManyPlayers ? (
                        <>
                          <Users className="w-3.5 h-3.5 shrink-0" />
                          <span>
                            {game.maxPlayers}P Max ({roomPlayerCount} in room)
                          </span>
                        </>
                      ) : needsMorePlayers ? (
                        <>
                          <Play className="w-3.5 h-3.5 shrink-0" />
                          <span>
                            {isQueuedThis
                              ? `Queued · Need ${missingCount} More`
                              : `Queue Game (Need ${missingCount} More)`}
                          </span>
                        </>
                      ) : (
                        <>
                          <Play className="w-3.5 h-3.5 fill-current shrink-0" />
                          <span>
                            {isConnectedPassPlay ? 'Play with Crew' : 'Play Now in Room'}
                          </span>
                        </>
                      )}
                    </button>
                  ) : (
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        disabled={Boolean(busyAction)}
                        onClick={() => {
                          sfx.click();
                          setPassPlayModal({ kind: 'game', game });
                        }}
                        className={`min-h-[40px] px-3 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 whitespace-nowrap ${cardTheme.secondaryBtn}`}
                      >
                        <Smartphone className="w-3.5 h-3.5 shrink-0" />
                        <span>Pass &amp; Play</span>
                      </button>
                      <button
                        type="button"
                        disabled={Boolean(busyAction)}
                        onClick={() => handleCreateOnlineRoom(game)}
                        className={`min-h-[40px] px-3 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 whitespace-nowrap ${cardTheme.primaryBtn}`}
                      >
                        <Globe className="w-3.5 h-3.5 shrink-0" />
                        <span>{creatingThis ? 'Opening…' : 'Play Online'}</span>
                      </button>
                    </div>
                  )}
                </div>
              </article>
            );
          })}
        </section>
      )}

      {/* Match History Modal */}
      <HubHistoryModal
        isOpen={historyOpen}
        onClose={() => setHistoryOpen(false)}
        mode={activeMode}
        history={history}
      />
    </main>
  );
}
