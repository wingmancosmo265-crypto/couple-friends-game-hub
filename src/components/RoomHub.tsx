import { useState } from 'react';
import {
  Check,
  Copy,
  Flame,
  Grid3X3,
  Heart,
  HelpCircle,
  ListChecks,
  LogOut,
  Plus,
  Scale,
  Smartphone,
  Trash2,
  Trophy,
  UserPlus,
  Users,
  Wifi,
} from 'lucide-react';
import { AVATAR_OPTIONS, REACTION_EMOJIS } from '../data/prompts';
import { sfx } from '../lib/sound';
import type { ConnectionMode, GameId, Player, RoomState, SyncStatus } from '../types';
import { getModeTheme } from './ThemeHelpers';

interface RoomHubHeaderProps {
  room: RoomState;
  localPlayerId: string;
  syncStatus: SyncStatus;
  onCopyCode: () => void;
  copiedCode: boolean;
  onSendReaction: (emoji: string) => void;
  onSelectGame: (game: GameId) => void;
  onLeaveRoom: () => void;
}

export function PersistentRoomBar({
  room,
  localPlayerId,
  syncStatus,
  onCopyCode,
  copiedCode,
  onSendReaction,
  onSelectGame,
  onLeaveRoom,
}: RoomHubHeaderProps) {
  const theme = getModeTheme(room.mode);
  const sortedPlayers = [...room.players].sort((a, b) => b.score - a.score);
  const leader = sortedPlayers[0];

  const connectionLabel =
    room.connectionMode === 'passplay'
      ? 'Pass & Play'
      : syncStatus === 'webrtc-host' || syncStatus === 'webrtc-connected'
      ? 'WebRTC Online'
      : syncStatus === 'connecting'
      ? 'Connecting...'
      : 'Local Sync';

  return (
    <section
      aria-label="Room status and scores"
      className={`border-b ${theme.border} bg-white/75 dark:bg-slate-950/40`}
    >
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-3.5 space-y-3">
        {/* Top Row: Room Code + Mode Metric + Leave */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <div className="flex items-center gap-2">
              <span className="text-xs font-medium text-stone-500 dark:text-slate-400">Room</span>
              <span className="font-mono text-base font-bold tracking-[0.14em] text-stone-900 dark:text-white">
                {room.roomCode}
              </span>
              <button
                type="button"
                onClick={onCopyCode}
                className={`min-h-[36px] px-2.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${theme.secondaryBtn}`}
              >
                {copiedCode ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-500" />
                    <span>Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    <span>Copy Code</span>
                  </>
                )}
              </button>
            </div>

            <div className="hidden sm:flex items-center gap-2 text-xs text-stone-500 dark:text-slate-400">
              <span>{theme.label}</span>
              <span aria-hidden="true">·</span>
              <span>{connectionLabel}</span>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">
                {room.players.length}/{room.mode === 'couples' ? 2 : 8} players
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {room.activeGame !== 'hub' && (
              <button
                type="button"
                onClick={() => {
                  sfx.click();
                  onSelectGame('hub');
                }}
                className={`min-h-[38px] px-3 rounded-lg text-xs font-semibold cursor-pointer whitespace-nowrap ${theme.secondaryBtn}`}
              >
                Lobby
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                sfx.click();
                onLeaveRoom();
              }}
              aria-label="Leave room"
              className="min-h-[38px] px-3 rounded-lg text-xs font-semibold text-stone-600 dark:text-slate-300 hover:bg-stone-100 dark:hover:bg-slate-800 flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Leave</span>
            </button>
          </div>
        </div>

        {/* Bottom Row: Players & Cumulative Scores + Mode Signature Meter + Quick Reactions */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pt-2 border-t border-stone-200/60 dark:border-slate-800/70">
          {/* Players + Scores */}
          <div className="flex items-center gap-3 overflow-x-auto pb-0.5">
            {sortedPlayers.map((p, idx) => (
              <div
                key={p.id}
                className="flex items-center gap-2 shrink-0 pr-3 border-r last:border-r-0 border-stone-200/70 dark:border-slate-800"
              >
                <span className="text-lg leading-none" aria-hidden="true">
                  {p.avatar}
                </span>
                <div className="leading-tight">
                  <div className="text-xs font-semibold text-stone-900 dark:text-white flex items-center gap-1">
                    <span className="max-w-[90px] truncate">{p.name}</span>
                    {p.id === localPlayerId && room.connectionMode !== 'passplay' && (
                      <span className="text-[11px] font-normal text-stone-400">(you)</span>
                    )}
                    {room.mode === 'friends' && idx === 0 && p.score > 0 && (
                      <Trophy className="w-3 h-3 text-amber-500 shrink-0" />
                    )}
                  </div>
                  <div className="font-mono text-[11px] font-semibold tabular-nums text-stone-500 dark:text-slate-400">
                    {p.score} pts
                  </div>
                </div>
              </div>
            ))}

            {/* Couples Compatibility Meter Inline */}
            {room.mode === 'couples' && (
              <div className="flex items-center gap-2.5 pl-1 shrink-0">
                <Heart className="w-4 h-4 text-rose-500 fill-rose-500 shrink-0" />
                <div className="w-24 sm:w-28">
                  <div className="flex items-center justify-between text-[11px] font-semibold mb-1">
                    <span className="text-stone-600 dark:text-slate-300">Sync</span>
                    <span className="font-mono tabular-nums text-rose-600 dark:text-rose-400">
                      {room.compatibilityScore}%
                    </span>
                  </div>
                  <div className="h-1.5 rounded-full bg-rose-100 dark:bg-rose-950 overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all duration-500 ${theme.progressFill}`}
                      style={{ width: `${Math.max(8, Math.min(100, room.compatibilityScore))}%` }}
                    />
                  </div>
                </div>
              </div>
            )}

            {/* Friends Mode Leader Callout */}
            {room.mode === 'friends' && leader && leader.score > 0 && (
              <div className="hidden lg:flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400 shrink-0 pl-1">
                <Trophy className="w-3.5 h-3.5 text-amber-500" />
                <span>Leader: {leader.name}</span>
              </div>
            )}
          </div>

          {/* Floating Reactions Bar */}
          <div className="flex items-center gap-1 shrink-0" aria-label="Send floating emoji reaction">
            {REACTION_EMOJIS.map((emoji) => (
              <button
                key={emoji}
                type="button"
                onClick={() => onSendReaction(emoji)}
                aria-label={`React with ${emoji}`}
                className="w-9 h-9 rounded-lg hover:bg-stone-100 dark:hover:bg-slate-800 active:scale-90 text-base flex items-center justify-center transition-transform cursor-pointer"
              >
                {emoji}
              </button>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}

interface RoomHubProps {
  room: RoomState;
  localPlayerId: string;
  isHost: boolean;
  onSelectGame: (game: GameId) => void;
  onToggleConnectionMode: (mode: ConnectionMode) => void;
  onAddLocalPlayer: (name: string, avatar: string) => void;
  onRemoveLocalPlayer: (playerId: string) => void;
  onRenameLocalPlayer: (playerId: string, name: string) => void;
}

const GAME_CATALOG: Array<{
  id: Exclude<GameId, 'hub'>;
  number: string;
  title: string;
  couplesDesc: string;
  friendsDesc: string;
  couplesMeta: string;
  friendsMeta: string;
  Icon: typeof HelpCircle;
}> = [
  {
    id: 'quiz',
    number: '01',
    title: 'Custom Quiz Show',
    couplesDesc: 'Build "How Well Do You Know Me?" quizzes or generate with AI, then race the clock for Compatibility %.',
    friendsDesc: 'Craft custom trivia rounds or auto-generate themed packs with AI and compete for the live Podium.',
    couplesMeta: 'Setup Studio · AI Generator · Compatibility %',
    friendsMeta: 'Setup Studio · AI Generator · Podium Leaderboard',
    Icon: ListChecks,
  },
  {
    id: 'tictactoe',
    number: '02',
    title: 'Tic-Tac-Toe',
    couplesDesc: 'Hearts vs. Stars with an optional Infinite 3-mark twist that eliminates boring draws forever.',
    friendsDesc: 'Fire vs. Bolt with Infinite 3-mark rules and an automatic Winner-Stays queue for 3–8 players.',
    couplesMeta: 'Classic & Infinite Twist · Instant Rematch',
    friendsMeta: 'Infinite Twist · Winner-Stays Queue',
    Icon: Grid3X3,
  },
  {
    id: 'wyr',
    number: '03',
    title: 'Would You Rather',
    couplesDesc: 'Sweet and deep date-night dilemmas with secret picks, synced reveal, and a live Match Score.',
    friendsDesc: 'Wild party scenarios with secret voting, majority vs. minority splits, and infinite AI prompts.',
    couplesMeta: 'Secret Picks · Match Score · AI Prompts',
    friendsMeta: 'Majority Breakdown · Secret Picks · AI Prompts',
    Icon: Scale,
  },
  {
    id: 'tod',
    number: '04',
    title: 'Truth or Dare',
    couplesDesc: 'Animated 3D card flips with Chill, Fun, and Bold couple decks plus on-demand AI cards.',
    friendsDesc: 'Spin the player wheel, pick Truth or Dare across 3 intensity levels, and generate fresh AI cards.',
    couplesMeta: '3D Card Flip · Chill / Fun / Bold',
    friendsMeta: 'Spin Wheel · 3D Card Flip · AI Deck',
    Icon: Flame,
  },
  {
    id: 'twotruths',
    number: '05',
    title: 'Two Truths & a Lie',
    couplesDesc: 'Privately enter 2 true statements and 1 bluff, then try to spot your partner’s poker face.',
    friendsDesc: 'Take turns in the spotlight while everyone votes on the lie—earn points for guesses and bluffs.',
    couplesMeta: 'Private Entry · Bluff Scoring',
    friendsMeta: 'Spotlight Turns · Group Bluff Voting',
    Icon: HelpCircle,
  },
];

export function RoomHub({
  room,
  localPlayerId,
  isHost,
  onSelectGame,
  onToggleConnectionMode,
  onAddLocalPlayer,
  onRemoveLocalPlayer,
  onRenameLocalPlayer,
}: RoomHubProps) {
  const theme = getModeTheme(room.mode);
  const [newPlayerName, setNewPlayerName] = useState('');
  const [newPlayerAvatar, setNewPlayerAvatar] = useState(
    AVATAR_OPTIONS[room.players.length % AVATAR_OPTIONS.length]
  );

  const maxPlayers = room.mode === 'couples' ? 2 : 8;
  const canAddMore = room.players.length < maxPlayers;
  const sortedPlayers = [...room.players].sort((a, b) => b.score - a.score);

  const handleAddPlayer = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canAddMore) return;
    sfx.join();
    const fallbackName = `Player ${room.players.length + 1}`;
    onAddLocalPlayer(newPlayerName.trim() || fallbackName, newPlayerAvatar);
    setNewPlayerName('');
    setNewPlayerAvatar(AVATAR_OPTIONS[(room.players.length + 2) % AVATAR_OPTIONS.length]);
  };

  return (
    <main className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Left 8 cols: Game Library */}
        <section className="lg:col-span-8 space-y-5">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h1 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight">
                Pick a game to launch
              </h1>
              <p className="text-sm text-stone-600 dark:text-slate-300 mt-1">
                Everyone in room <span className="font-mono font-bold">{room.roomCode}</span> switches games together while scores stay saved.
              </p>
            </div>
            {room.players.length < 2 && (
              <span className="text-xs font-semibold text-amber-700 dark:text-amber-400">
                Tip: Open a second tab or switch to Pass &amp; Play to add a 2nd player
              </span>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {GAME_CATALOG.map((game) => {
              const Icon = game.Icon;
              const desc = room.mode === 'couples' ? game.couplesDesc : game.friendsDesc;
              const meta = room.mode === 'couples' ? game.couplesMeta : game.friendsMeta;

              return (
                <button
                  key={game.id}
                  type="button"
                  onClick={() => {
                    sfx.click();
                    onSelectGame(game.id);
                  }}
                  className={`group text-left rounded-2xl p-5 transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md cursor-pointer flex flex-col justify-between gap-4 ${theme.surface}`}
                >
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between gap-3">
                      <div
                        className={`w-10 h-10 rounded-xl flex items-center justify-center ${theme.accentSoftBg} ${theme.accentText}`}
                      >
                        <Icon className="w-5 h-5" />
                      </div>
                      <span className="font-mono text-xs font-semibold text-stone-400 dark:text-slate-500">
                        {game.number}
                      </span>
                    </div>

                    <div>
                      <h2 className="font-display text-lg font-bold text-stone-900 dark:text-white group-hover:underline decoration-2 underline-offset-4">
                        {game.title}
                      </h2>
                      <p className="text-xs text-stone-500 dark:text-slate-400 mt-0.5">
                        {meta}
                      </p>
                    </div>

                    <p className="text-sm text-stone-600 dark:text-slate-300 leading-relaxed">
                      {desc}
                    </p>
                  </div>

                  <div className="pt-3 border-t border-stone-100 dark:border-slate-800/80 flex items-center justify-between">
                    <span className={`text-xs font-bold ${theme.accentText}`}>
                      {game.id === 'quiz' ? 'Open Quiz Studio' : 'Play Now'}
                    </span>
                    <span className="text-xs text-stone-400 group-hover:translate-x-0.5 transition-transform">
                      →
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </section>

        {/* Right 4 cols: Lobby Control Center (Joined Players, Play Mode, Leaderboard / Compatibility) */}
        <aside className="lg:col-span-4 space-y-5">
          {/* Joined Players Roster Card (always shows names of players who joined the room) */}
          <div className={`rounded-2xl p-5 space-y-3.5 ${theme.surface}`}>
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Users className={`w-4 h-4 shrink-0 ${theme.accentText}`} />
                <h2 className="font-display text-base font-bold">Players in Room</h2>
              </div>
              <span className="font-mono text-xs font-semibold tabular-nums text-stone-500 dark:text-slate-400">
                {room.players.length}/{maxPlayers} joined
              </span>
            </div>

            <ul className="divide-y divide-stone-100 dark:divide-slate-800/80" aria-label="Players who joined this room">
              {room.players.map((p) => {
                const isSelf = p.id === localPlayerId;
                return (
                  <li key={p.id} className="py-2.5 first:pt-0 last:pb-0 flex items-center justify-between gap-2.5">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="text-lg leading-none shrink-0" aria-hidden="true">
                        {p.avatar}
                      </span>
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-stone-900 dark:text-white truncate">
                          {p.name}
                        </div>
                        <div className="text-[11px] text-stone-500 dark:text-slate-400">
                          {p.isHost ? 'Room Host' : 'Joined room'}
                          {isSelf && room.connectionMode !== 'passplay' ? ' · You' : ''}
                        </div>
                      </div>
                    </div>
                    <span className="text-[11px] font-semibold text-emerald-600 dark:text-emerald-400 shrink-0">
                      Ready
                    </span>
                  </li>
                );
              })}
            </ul>
          </div>

          {/* Mode Signature Card */}
          <div className={`rounded-2xl p-5 space-y-4 ${theme.surface}`}>
            {room.mode === 'couples' ? (
              <>
                <div className="flex items-center justify-between">
                  <h2 className="font-display text-base font-bold">Compatibility Meter</h2>
                  <span className="font-mono text-xl font-bold tabular-nums text-rose-600 dark:text-rose-400">
                    {room.compatibilityScore}%
                  </span>
                </div>
                <div className="h-3 rounded-full bg-rose-100 dark:bg-rose-950/70 overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all duration-500 ${theme.progressFill}`}
                    style={{ width: `${Math.max(10, Math.min(100, room.compatibilityScore))}%` }}
                  />
                </div>
                <p className="text-xs text-stone-500 dark:text-slate-400 leading-relaxed">
                  Grows dynamically as you match answers in Would You Rather and ace Custom Quiz rounds together.
                </p>
              </>
            ) : (
              <>
                <div className="flex items-center justify-between">
                  <h2 className="font-display text-base font-bold">Group Leaderboard</h2>
                  <Trophy className="w-4 h-4 text-amber-500" />
                </div>
                <div className="divide-y divide-stone-100 dark:divide-slate-800/80">
                  {sortedPlayers.map((p: Player, idx: number) => (
                    <div key={p.id} className="py-2.5 flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span className="font-mono text-xs font-bold w-4 text-stone-400 tabular-nums">
                          {idx + 1}
                        </span>
                        <span className="text-lg leading-none">{p.avatar}</span>
                        <span className="text-sm font-semibold truncate">{p.name}</span>
                      </div>
                      <span className="font-mono text-sm font-bold tabular-nums text-indigo-600 dark:text-indigo-400 shrink-0">
                        {p.score}
                      </span>
                    </div>
                  ))}
                </div>
              </>
            )}
          </div>

          {/* Connection & Pass & Play Lobby Toggle */}
          <div className={`rounded-2xl p-5 space-y-4 ${theme.surface}`}>
            <div className="space-y-1">
              <h2 className="font-display text-base font-bold">Play Mode</h2>
              <p className="text-xs text-stone-500 dark:text-slate-400">
                Switch between Same-Device Pass &amp; Play, Multi-Tab Local Sync, or WebRTC Online.
              </p>
            </div>

            <div className={`grid grid-cols-3 p-1 rounded-xl gap-1 ${theme.surfaceSubtle}`}>
              {[
                { id: 'passplay' as ConnectionMode, label: 'Pass & Play', Icon: Smartphone },
                { id: 'local' as ConnectionMode, label: 'Local Tabs', Icon: Wifi },
                { id: 'webrtc' as ConnectionMode, label: 'WebRTC', Icon: Wifi },
              ].map(({ id, label }) => {
                const active = room.connectionMode === id;
                return (
                  <button
                    key={id}
                    type="button"
                    disabled={!isHost && room.connectionMode !== 'passplay'}
                    onClick={() => {
                      sfx.click();
                      onToggleConnectionMode(id);
                    }}
                    className={`min-h-[40px] px-2 rounded-lg text-xs font-semibold transition-all whitespace-nowrap cursor-pointer disabled:opacity-60 ${
                      active
                        ? 'bg-white dark:bg-slate-900 text-stone-900 dark:text-white shadow-xs'
                        : 'text-stone-600 dark:text-slate-400 hover:text-stone-900 dark:hover:text-white'
                    }`}
                  >
                    {label}
                  </button>
                );
              })}
            </div>

            {/* Pass & Play Player Roster Editor */}
            {room.connectionMode === 'passplay' ? (
              <div className="space-y-3 pt-2 border-t border-stone-100 dark:border-slate-800/80">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-stone-700 dark:text-slate-300">
                    Same-Device Players ({room.players.length}/{maxPlayers})
                  </span>
                </div>

                <div className="space-y-2">
                  {room.players.map((p, idx) => (
                    <div key={p.id} className="flex items-center gap-2">
                      <span className="text-lg w-8 text-center shrink-0">{p.avatar}</span>
                      <input
                        type="text"
                        maxLength={18}
                        value={p.name}
                        onChange={(e) => onRenameLocalPlayer(p.id, e.target.value)}
                        aria-label={`Player ${idx + 1} name`}
                        className="flex-1 min-h-[40px] px-3 rounded-lg text-sm font-medium bg-stone-50 dark:bg-slate-900/70 border border-stone-200 dark:border-slate-700 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                      />
                      {room.players.length > 2 && !p.isHost && (
                        <button
                          type="button"
                          onClick={() => {
                            sfx.click();
                            onRemoveLocalPlayer(p.id);
                          }}
                          aria-label={`Remove ${p.name}`}
                          className="min-h-[40px] min-w-[40px] rounded-lg flex items-center justify-center text-stone-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/50 cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  ))}
                </div>

                {canAddMore && (
                  <form onSubmit={handleAddPlayer} className="flex items-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        sfx.click();
                        const nextIdx = (AVATAR_OPTIONS.indexOf(newPlayerAvatar) + 1) % AVATAR_OPTIONS.length;
                        setNewPlayerAvatar(AVATAR_OPTIONS[nextIdx]);
                      }}
                      title="Tap to change avatar"
                      className="min-h-[42px] min-w-[42px] rounded-lg bg-stone-100 dark:bg-slate-800 text-lg flex items-center justify-center cursor-pointer"
                    >
                      {newPlayerAvatar}
                    </button>
                    <input
                      type="text"
                      maxLength={18}
                      value={newPlayerName}
                      onChange={(e) => setNewPlayerName(e.target.value)}
                      placeholder="Add player name..."
                      className="flex-1 min-h-[42px] px-3 rounded-lg text-sm bg-stone-50 dark:bg-slate-900/70 border border-stone-200 dark:border-slate-700 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    />
                    <button
                      type="submit"
                      aria-label="Add player"
                      className={`min-h-[42px] min-w-[42px] rounded-lg flex items-center justify-center cursor-pointer ${theme.primaryBtn}`}
                    >
                      <Plus className="w-4 h-4" />
                    </button>
                  </form>
                )}
              </div>
            ) : (
              <div className="pt-2 border-t border-stone-100 dark:border-slate-800/80 space-y-2 text-xs text-stone-600 dark:text-slate-300">
                <div className="flex items-start gap-2">
                  <UserPlus className={`w-4 h-4 shrink-0 mt-0.5 ${theme.accentText}`} />
                  <p className="leading-relaxed">
                    Share code <span className="font-mono font-bold text-stone-900 dark:text-white">{room.roomCode}</span> with{' '}
                    {room.mode === 'couples' ? 'your partner' : 'up to 7 friends'}. Open a second browser tab to test instant sync right away.
                  </p>
                </div>
              </div>
            )}
          </div>
        </aside>
      </div>
    </main>
  );
}
