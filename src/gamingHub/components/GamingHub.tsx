import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  BookOpen,
  Brain,
  Camera,
  Check,
  Compass,
  Copy,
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
  Search,
  ShieldAlert,
  Smartphone,
  Smile,
  Sparkles,
  Target,
  Theater,
  Timer,
  UserCheck,
  Users,
  Vote,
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
import { HubLobby } from './HubLobby';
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

interface GamingHubProps {
  userProfile: UserProfileData;
  profileId: string;
  activeMode: GroupMode;
  onClose: () => void;
}

export function GamingHub({
  userProfile,
  profileId,
  activeMode,
  onClose,
}: GamingHubProps) {
  const [selectedCategory, setSelectedCategory] = useState<'all' | HubCategory>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [joinCodeInput, setJoinCodeInput] = useState<string>(
    () => readHubRoomCodeFromUrl() ?? ''
  );
  const [joinError, setJoinError] = useState<string | null>(null);
  const [roomNotice, setRoomNotice] = useState<string | null>(null);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [copiedInvite, setCopiedInvite] = useState(false);

  // Active Pass & Play setup target OR live session (online/passplay)
  const [passPlayTarget, setPassPlayTarget] = useState<HubGameMeta | null>(null);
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

  useEffect(() => {
    activeSessionRef.current = session;
  }, [session]);

  useEffect(() => {
    localPlayerIdRef.current = localPlayerId;
  }, [localPlayerId]);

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
            if (!prev || normalizeHubRoomCode(prev.roomCode) !== normalizeHubRoomCode(incoming.roomCode)) {
              return prev;
            }
            const rosterOrPresenceChanged =
              incoming.players.length !== prev.players.length ||
              incoming.players.some(
                (p, i) =>
                  prev.players[i]?.id !== p.id || prev.players[i]?.status !== p.status
              );
            if (
              incoming.clientUpdatedAt < prev.clientUpdatedAt &&
              !rosterOrPresenceChanged &&
              incoming.status === prev.status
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

  const handleCreateOnlineRoom = async (game: HubGameMeta) => {
    if (busyAction) return;
    sfx.join();
    setJoinError(null);
    setRoomNotice(null);
    setBusyAction(`create:${game.id}`);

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
        gameId: game.id,
        category: game.category,
        playMode: 'online',
        status: 'lobby',
        memberIds: [profileId],
        players: [hostPlayer],
        round: 0,
        turnPlayerId: playerId,
        payload: {},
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

      setPassPlayTarget(null);
      setLocalPlayerId(playerId);
      setIsHost(true);
      setSession(committedSession);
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
        setPassPlayTarget(null);
        setLocalPlayerId(matchedMe.id);
        setIsHost(matchedMe.isHost);
        setSession(res.session);
        setJoinCodeInput('');
        clearHubRoomCodeFromUrl();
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

  const handleStartPassPlay = (game: HubGameMeta, players: HubPlayer[]) => {
    const now = Date.now();
    const localSession: HubSessionState = {
      roomCode: `LOCAL-${now.toString(36).toUpperCase().slice(-5)}`,
      hostId: profileId,
      gameId: game.id,
      category: game.category,
      playMode: 'passplay',
      status: 'playing',
      memberIds: [profileId],
      players,
      round: 1,
      turnPlayerId: players[0]?.id ?? '',
      payload: {},
      rematchCount: 0,
      clientUpdatedAt: now,
      createdAt: now,
    };

    latestUpdatedAtRef.current = now;
    setPassPlayTarget(null);
    setLocalPlayerId(players[0]?.id ?? 'pp-1');
    setIsHost(true);
    setSession(localSession);
  };

  const handleStartOnlineGame = () => {
    handleUpdateSession((prev) => ({
      ...prev,
      status: 'playing',
      round: 1,
      turnPlayerId: prev.players[0]?.id ?? '',
      payload: {},
      players: prev.players.map((p) => ({ ...p, score: 0 })),
    }));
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

  const handleBackToLobby = () => {
    if (!session || session.playMode !== 'online') return;
    handleUpdateSession((prev) => ({
      ...prev,
      status: 'lobby',
      round: 0,
      payload: {},
      players: prev.players.map((p) => ({ ...p, score: 0 })),
    }));
  };

  const handleExitSession = async () => {
    if (session?.playMode === 'online') {
      await leaveOnlineHubRoom({
        roomCode: session.roomCode,
        profileId,
        playerId: localPlayerId,
      });
      clearHubRoomCodeFromUrl();
    }
    setSession(null);
    setPassPlayTarget(null);
    setLocalPlayerId('');
    setIsHost(false);
  };

  const handleCopyInvite = async () => {
    if (!session || session.playMode !== 'online') return;
    sfx.click();
    const link = buildHubInviteLink(session.roomCode);
    try {
      await navigator.clipboard.writeText(link);
    } catch {
      const el = document.createElement('input');
      el.value = link;
      document.body.appendChild(el);
      el.select();
      document.execCommand('copy');
      document.body.removeChild(el);
    }
    setCopiedInvite(true);
    window.setTimeout(() => setCopiedInvite(false), 1800);
  };

  const filteredGames = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return HUB_GAMES.filter((g) => {
      if (selectedCategory !== 'all' && g.category !== selectedCategory) return false;
      if (!q) return true;
      return (
        g.title.toLowerCase().includes(q) ||
        g.tagline.toLowerCase().includes(q) ||
        g.category.toLowerCase().includes(q)
      );
    });
  }, [selectedCategory, searchQuery]);

  const theme = getModeTheme(
    session ? hubCategoryToGroupMode(session.category) : activeMode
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

  // ==================== VIEW 1: PASS & PLAY PLAYER SETUP ====================
  if (passPlayTarget && !session) {
    return (
      <main className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-10">
        <PassPlaySetup
          game={passPlayTarget}
          defaultPlayerName={userProfile.displayName}
          defaultPlayerAvatar={userProfile.avatar}
          profileId={profileId}
          onBack={() => setPassPlayTarget(null)}
          onStart={(players) => handleStartPassPlay(passPlayTarget, players)}
        />
      </main>
    );
  }

  // ==================== VIEW 2: ACTIVE ONLINE LOBBY / GAME / RESULTS ====================
  if (session) {
    const meta = getHubGameMeta(session.gameId);

    if (session.status === 'lobby') {
      return (
        <main className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-10">
          <HubLobby
            session={session}
            game={meta}
            localPlayerId={localPlayerId}
            isHost={isHost}
            onStartGame={handleStartOnlineGame}
            onLeaveRoom={handleExitSession}
          />
        </main>
      );
    }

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
            isHost={isHost}
            playMode={session.playMode}
            summary={summary}
            onRematch={handleRematch}
            onBackToCatalogue={handleExitSession}
            onBackToLobby={
              session.playMode === 'online' && isHost ? handleBackToLobby : undefined
            }
          />
        </main>
      );
    }

    // Active Gameplay View with Compact Session Score Bar
    return (
      <main className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-5 sm:py-8 space-y-5">
        {/* Persistent Gaming Hub Match Header */}
        <div className={`rounded-2xl p-3.5 sm:px-5 flex flex-wrap items-center justify-between gap-3 ${theme.surface}`}>
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => {
                sfx.click();
                handleExitSession();
              }}
              className="min-h-[36px] px-3 rounded-xl text-xs font-semibold text-stone-600 dark:text-slate-300 hover:bg-stone-100 dark:hover:bg-slate-800 flex items-center gap-1.5 cursor-pointer shrink-0"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Exit</span>
            </button>
            <div className="min-w-0">
              <div className="font-display text-sm sm:text-base font-extrabold text-stone-900 dark:text-white truncate">
                {meta.title}
              </div>
              <div className="text-[11px] font-medium text-stone-500 dark:text-slate-400 flex items-center gap-2">
                <span>{session.playMode === 'online' ? `Room ${session.roomCode}` : 'Pass & Play'}</span>
                {session.playMode === 'online' && (
                  <button
                    type="button"
                    onClick={handleCopyInvite}
                    className={`inline-flex items-center gap-1 font-semibold hover:underline cursor-pointer ${theme.accentText}`}
                  >
                    {copiedInvite ? (
                      <>
                        <Check className="w-3 h-3 text-emerald-500" />
                        <span>Invite Copied</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3 h-3" />
                        <span>Copy Invite</span>
                      </>
                    )}
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Live Player Scores & Online Presence */}
          <div className="flex flex-wrap items-center gap-2">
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
                  className={`px-2.5 py-1 rounded-xl text-xs font-semibold flex items-center gap-1.5 border ${
                    p.id === localPlayerId && session.playMode === 'online'
                      ? `${theme.accentSoftBg} ${theme.accentText} border-current/20`
                      : 'bg-stone-50 dark:bg-slate-900/70 text-stone-700 dark:text-slate-200 border-stone-200/70 dark:border-slate-700/70'
                  }`}
                >
                  {session.playMode === 'online' && (
                    <span className={`w-1.5 h-1.5 rounded-full ${statusDot}`} />
                  )}
                  <span>{p.avatar}</span>
                  <span className="max-w-[72px] truncate">{p.name}</span>
                  <span className="font-mono font-bold tabular-nums">{p.score}</span>
                </div>
              );
            })}
          </div>
        </div>

        {/* Active Game Component */}
        {renderActiveGame(session)}
      </main>
    );
  }

  // ==================== VIEW 3: GAMING HUB 26-GAME CATALOGUE ====================
  return (
    <main className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-10 space-y-8">
      {/* Header Banner */}
      <section className={`rounded-3xl p-6 sm:p-8 space-y-6 ${theme.surface}`}>
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-5">
          <div className="space-y-2 max-w-2xl">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  sfx.click();
                  onClose();
                }}
                className="min-h-[34px] px-3 rounded-xl text-xs font-semibold text-stone-600 dark:text-slate-300 hover:bg-stone-100 dark:hover:bg-slate-800 inline-flex items-center gap-1.5 cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Home</span>
              </button>
              <span className={`text-xs font-bold uppercase tracking-wider inline-flex items-center gap-1.5 ${theme.accentText}`}>
                <Gamepad2 className="w-4 h-4" />
                <span>Play Together · 26 Interactive Games</span>
              </span>
            </div>

            <h1 className="font-display text-3xl sm:text-4xl font-extrabold tracking-tight text-stone-900 dark:text-white">
              Couples &amp; Friends Gaming Hub
            </h1>
            <p className="text-sm sm:text-base text-stone-600 dark:text-slate-300 leading-relaxed">
              Launch any game in real-time <strong>Online Rooms</strong> with shareable codes and invite links, or play right away on one screen with <strong>Pass &amp; Play</strong>.
            </p>
          </div>

          <div className="flex flex-col sm:flex-row lg:flex-col gap-3 shrink-0 lg:w-80">
            {/* Join Online Game Room by Code */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleJoinOnlineRoom();
              }}
              className="flex items-center gap-2"
            >
              <input
                type="text"
                maxLength={8}
                value={joinCodeInput}
                onChange={(e) => {
                  setJoinCodeInput(e.target.value.toUpperCase());
                  if (joinError) setJoinError(null);
                }}
                placeholder="Room code (e.g. HUB482)"
                aria-label="Enter Gaming Hub room code"
                className="flex-1 min-h-[44px] px-3.5 rounded-xl font-mono text-sm uppercase tracking-wider bg-stone-50 dark:bg-slate-950/60 border border-stone-200 dark:border-slate-700 focus:outline-none focus:ring-2 focus:ring-indigo-500 dark:text-white"
              />
              <button
                type="submit"
                disabled={!joinCodeInput.trim() || busyAction === 'join'}
                className={`min-h-[44px] px-4 rounded-xl text-xs font-semibold cursor-pointer disabled:opacity-50 shrink-0 ${theme.primaryBtn}`}
              >
                {busyAction === 'join' ? 'Joining…' : 'Join Room'}
              </button>
            </form>

            <button
              type="button"
              onClick={() => {
                sfx.click();
                setHistoryOpen(true);
              }}
              className={`min-h-[42px] px-4 rounded-xl text-xs font-semibold flex items-center justify-between gap-2 cursor-pointer ${theme.secondaryBtn}`}
            >
              <span className="flex items-center gap-2">
                <History className="w-4 h-4" />
                <span>Match History</span>
              </span>
              <span className="font-mono text-[11px] tabular-nums opacity-80">
                {history.totalMatches} played · {history.totalWins} won
              </span>
            </button>
          </div>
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

      {/* Category Filter Tabs & Search */}
      <section className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2" role="tablist" aria-label="Game categories">
          <button
            type="button"
            role="tab"
            aria-selected={selectedCategory === 'all'}
            onClick={() => {
              sfx.click();
              setSelectedCategory('all');
            }}
            className={`min-h-[40px] px-4 rounded-xl text-xs sm:text-sm font-semibold cursor-pointer transition-colors ${
              selectedCategory === 'all' ? theme.primaryBtn : theme.secondaryBtn
            }`}
          >
            All Games ({HUB_GAMES.length})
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
                className={`min-h-[40px] px-4 rounded-xl text-xs sm:text-sm font-semibold cursor-pointer transition-colors ${
                  active ? catTheme.primaryBtn : theme.secondaryBtn
                }`}
              >
                {cat.label} ({count})
              </button>
            );
          })}
        </div>

        <div className="relative w-full md:w-64 shrink-0">
          <Search className="w-4 h-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search 26 games..."
            aria-label="Search games"
            className="w-full min-h-[40px] pl-9 pr-3.5 rounded-xl text-sm bg-white/90 dark:bg-slate-900/90 border border-stone-200 dark:border-slate-700 focus:outline-none focus:ring-2 focus:ring-indigo-500 dark:text-white"
          />
        </div>
      </section>

      {/* Active Category Description */}
      {selectedCategory !== 'all' && (
        <div className="flex items-center justify-between gap-3 px-1">
          <p className="text-sm text-stone-600 dark:text-slate-300">
            {HUB_CATEGORIES.find((c) => c.id === selectedCategory)?.description}
          </p>
        </div>
      )}

      {/* 26-Game Cards Grid */}
      {filteredGames.length === 0 ? (
        <div className={`rounded-3xl p-10 text-center space-y-2 ${theme.surface}`}>
          <p className="font-display text-lg font-bold text-stone-900 dark:text-white">
            No matching games found
          </p>
          <p className="text-xs text-stone-500 dark:text-slate-400">
            Try clearing your search or switching back to All Games.
          </p>
        </div>
      ) : (
        <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {filteredGames.map((game) => {
            const Icon = ICON_MAP[game.iconName] ?? Gamepad2;
            const cardTheme = getModeTheme(hubCategoryToGroupMode(game.category));
            const categoryLabel =
              HUB_CATEGORIES.find((c) => c.id === game.category)?.shortLabel ?? game.category;
            const creatingThis = busyAction === `create:${game.id}`;

            return (
              <article
                key={game.id}
                className={`rounded-2xl p-5 flex flex-col justify-between gap-5 transition-transform duration-200 hover:-translate-y-0.5 ${cardTheme.surface}`}
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div
                      className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 ${cardTheme.accentSoftBg} ${cardTheme.accentText}`}
                    >
                      <Icon className="w-5 h-5" />
                    </div>
                    <div className="text-right">
                      <div className="font-mono text-[11px] font-bold text-stone-400 dark:text-slate-500">
                        #{String(game.number).padStart(2, '0')} · {categoryLabel}
                      </div>
                      <div className="flex items-center justify-end gap-2 text-[11px] font-semibold text-stone-500 dark:text-slate-400 mt-0.5">
                        <span className="inline-flex items-center gap-1">
                          <Users className="w-3 h-3" />
                          {game.minPlayers === game.maxPlayers
                            ? `${game.minPlayers}P`
                            : `${game.minPlayers}–${game.maxPlayers}P`}
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <Timer className="w-3 h-3" />
                          {game.estimatedMinutes}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="space-y-1">
                    <h2 className="font-display text-lg font-extrabold text-stone-900 dark:text-white leading-snug">
                      {game.title}
                    </h2>
                    <p className="text-xs sm:text-sm text-stone-600 dark:text-slate-300 leading-relaxed">
                      {game.tagline}
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2 pt-3 border-t border-stone-100 dark:border-slate-800/80">
                  <button
                    type="button"
                    disabled={Boolean(busyAction)}
                    onClick={() => {
                      sfx.click();
                      setPassPlayTarget(game);
                    }}
                    className={`min-h-[40px] px-3 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 ${cardTheme.secondaryBtn}`}
                  >
                    <Smartphone className="w-3.5 h-3.5 shrink-0" />
                    <span>Pass &amp; Play</span>
                  </button>
                  <button
                    type="button"
                    disabled={Boolean(busyAction)}
                    onClick={() => handleCreateOnlineRoom(game)}
                    className={`min-h-[40px] px-3 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 ${cardTheme.primaryBtn}`}
                  >
                    <Globe className="w-3.5 h-3.5 shrink-0" />
                    <span>{creatingThis ? 'Opening…' : 'Online Room'}</span>
                  </button>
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
