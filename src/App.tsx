import { useCallback, useEffect, useRef, useState } from 'react';
import { Moon, Sun, Volume2, VolumeX } from 'lucide-react';
import { FloatingReactionsOverlay } from './components/FloatingReactionsOverlay';
import { HomeScreen } from './components/HomeScreen';
import { PersistentRoomBar, RoomHub } from './components/RoomHub';
import { getModeTheme } from './components/ThemeHelpers';
import { CustomQuizGame } from './components/games/CustomQuizGame';
import { TicTacToeGame } from './components/games/TicTacToeGame';
import { TruthOrDareGame } from './components/games/TruthOrDareGame';
import { TwoTruthsLieGame } from './components/games/TwoTruthsLieGame';
import { WouldYouRatherGame } from './components/games/WouldYouRatherGame';
import {
  createInitialRoomState,
  generateRoomCode,
  loadRoomFromStorage,
  RoomSyncManager,
} from './lib/roomSync';
import { getSoundMuted, setSoundMuted, sfx } from './lib/sound';
import type {
  ConnectionMode,
  FloatingReaction,
  GameId,
  GroupMode,
  Player,
  RoomState,
  SyncStatus,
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

  const [room, setRoom] = useState<RoomState | null>(null);
  const [localPlayerId, setLocalPlayerId] = useState<string>('');
  const [isHost, setIsHost] = useState<boolean>(false);
  const [syncStatus, setSyncStatus] = useState<SyncStatus>('idle');
  const [joinError, setJoinError] = useState<string | null>(null);
  const [copiedCode, setCopiedCode] = useState<boolean>(false);
  const [reactions, setReactions] = useState<FloatingReaction[]>([]);

  const syncRef = useRef<RoomSyncManager | null>(null);

  // Sync dark mode class on <html>
  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
    try {
      localStorage.setItem('bondbox_theme', darkMode ? 'dark' : 'light');
    } catch {
      // Ignore
    }
  }, [darkMode]);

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

  // Tear down existing sync transport cleanly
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
            setRoom(incoming);
            setHomeMode(incoming.mode);
            setJoinError(null);
          },
          onReaction: (reaction) => {
            sfx.reaction();
            spawnReactionLocally(reaction);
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
    [spawnReactionLocally, teardownSync]
  );

  // Authoritative state update helper that persists + broadcasts
  const updateRoom = useCallback((updater: (prev: RoomState) => RoomState) => {
    setRoom((prev) => {
      if (!prev) return prev;
      const next = { ...updater(prev), updatedAt: Date.now() };
      syncRef.current?.publishState(next);
      return next;
    });
  }, []);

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

    // WebRTC join flow: if already in same browser storage use it immediately, else connect via PeerJS
    setJoinError(null);
    setLocalPlayerId(playerId);
    setIsHost(false);

    if (cached) {
      const maxPlayers = cached.mode === 'couples' ? 2 : 8;
      const alreadyIn = cached.players.some((p) => p.id === playerId);
      const nextRoom: RoomState =
        !alreadyIn && cached.players.length < maxPlayers
          ? { ...cached, players: [...cached.players, joiningPlayer], updatedAt: Date.now() }
          : cached;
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
      // Wait for host WebRTC state sync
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

  const handleLeaveRoom = () => {
    teardownSync();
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
      // Fallback copy via temporary input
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
        <div className="max-w-6xl mx-auto h-full px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-6">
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

          {/* Zone 3: Sound Mute & Light/Dark Toggle */}
          <div className="flex items-center gap-1 shrink-0">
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
              className="min-h-[44px] min-w-[44px] rounded-xl flex items-center justify-center text-stone-600 dark:text-slate-300 hover:bg-stone-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
            >
              {muted ? <VolumeX className="w-5 h-5" /> : <Volume2 className="w-5 h-5" />}
            </button>

            <button
              type="button"
              onClick={() => {
                sfx.click();
                setDarkMode((d) => !d);
              }}
              aria-label={darkMode ? 'Switch to light mode' : 'Switch to dark mode'}
              title={darkMode ? 'Light mode' : 'Dark mode'}
              className="min-h-[44px] min-w-[44px] rounded-xl flex items-center justify-center text-stone-600 dark:text-slate-300 hover:bg-stone-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
            >
              {darkMode ? <Sun className="w-5 h-5" /> : <Moon className="w-5 h-5" />}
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
        </>
      )}

      {/* Synced Floating Emoji Reactions */}
      <FloatingReactionsOverlay reactions={reactions} />
    </div>
  );
}
