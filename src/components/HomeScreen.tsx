import { useEffect, useState } from 'react';
import {
  ArrowRight,
  Globe,
  Heart,
  Loader2,
  MonitorSmartphone,
  Smartphone,
  Users,
} from 'lucide-react';
import { AVATAR_OPTIONS } from '../data/prompts';
import { sfx } from '../lib/sound';
import type { AuthUserSummary, ConnectionMode, GroupMode, UserProfileData } from '../types';
import { getModeTheme } from './ThemeHelpers';

const COUPLES_ART = '/src/assets/images/couples_mode_art_1795938761433.jpg';
const FRIENDS_ART = '/src/assets/images/friends_mode_art_1795938761090.jpg';

interface HomeScreenProps {
  selectedMode: GroupMode;
  onSelectMode: (mode: GroupMode) => void;
  onCreateRoom: (params: {
    mode: GroupMode;
    nickname: string;
    avatar: string;
    connectionMode: ConnectionMode;
  }) => void;
  onJoinRoom: (params: {
    roomCode: string;
    nickname: string;
    avatar: string;
    connectionMode: ConnectionMode;
  }) => void;
  joinError: string | null;
  joiningRoom?: boolean;
  onClearJoinError: () => void;
  userProfile: UserProfileData;
  onOpenProfileModal: () => void;
  authUser?: AuthUserSummary | null;
  onOpenLogin?: () => void;
}

export function HomeScreen({
  selectedMode,
  onSelectMode,
  onCreateRoom,
  onJoinRoom,
  joinError,
  joiningRoom = false,
  onClearJoinError,
  userProfile,
  onOpenProfileModal,
  authUser = null,
  onOpenLogin,
}: HomeScreenProps) {
  const [actionTab, setActionTab] = useState<'create' | 'join'>('create');
  const [nickname, setNickname] = useState(
    userProfile.displayName === 'Player' ? '' : userProfile.displayName
  );
  const [avatar, setAvatar] = useState(userProfile.avatar);
  const [connectionMode, setConnectionMode] = useState<ConnectionMode>('passplay');
  const [joinCode, setJoinCode] = useState('');
  const [joinTransport, setJoinTransport] = useState<'local' | 'webrtc'>('webrtc');
  const [couplesImgFailed, setCouplesImgFailed] = useState(false);
  const [friendsImgFailed, setFriendsImgFailed] = useState(false);

  useEffect(() => {
    if (userProfile.displayName !== 'Player') {
      setNickname((prev) => (prev.trim() ? prev : userProfile.displayName));
    }
    setAvatar(userProfile.avatar);
  }, [userProfile.displayName, userProfile.avatar]);

  const theme = getModeTheme(selectedMode);

  const handleModePick = (mode: GroupMode) => {
    sfx.click();
    onSelectMode(mode);
  };

  const handleCreateSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    sfx.join();
    onCreateRoom({
      mode: selectedMode,
      nickname: nickname.trim() || (selectedMode === 'couples' ? 'Alex' : 'Host'),
      avatar,
      connectionMode,
    });
  };

  const handleJoinSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = joinCode.replace(/[^A-Za-z0-9]/g, '').toUpperCase().slice(0, 6);
    if (cleaned.length < 4) return;
    sfx.join();
    onJoinRoom({
      roomCode: cleaned,
      nickname: nickname.trim() || 'Player',
      avatar,
      connectionMode: joinTransport,
    });
  };

  return (
    <main className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 pt-6 pb-16 space-y-10">
      {/* Hero Title Section */}
      <section className="max-w-3xl space-y-3">
        <p className={`text-sm font-semibold ${theme.accentText}`}>
          Online &amp; Pass-and-Play Party Box · 5 Live Multiplayer Games
        </p>
        <h1 className="font-display text-3xl sm:text-5xl font-extrabold tracking-tight leading-[1.08] [text-wrap:balance]">
          One room code. Five games built for {selectedMode === 'couples' ? 'two.' : 'your whole crew.'}
        </h1>
        <p className="text-base sm:text-lg text-stone-600 dark:text-slate-300 leading-relaxed max-w-2xl">
          Pick your vibe below to adapt colors, rules, and prompts—then create a room to play across devices, across browser tabs, or right on one screen.
        </p>
      </section>

      {/* Main Responsive Split: Mode Selector Cards (Left/Top) + Room Studio (Right/Bottom) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Left 7 cols: Couples Mode vs Friends Mode Cards */}
        <section className="lg:col-span-7 space-y-4" aria-label="Choose game mode">
          <div className="flex items-baseline justify-between">
            <h2 className="font-display text-lg font-bold tracking-tight">1. Choose your mode</h2>
            <span className="text-xs text-stone-500 dark:text-slate-400">
              Adapts colors, scoring &amp; prompts
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {/* Couples Mode Card */}
            <button
              type="button"
              onClick={() => handleModePick('couples')}
              aria-pressed={selectedMode === 'couples'}
              className={`group text-left rounded-2xl overflow-hidden transition-all duration-200 cursor-pointer flex flex-col ${
                selectedMode === 'couples'
                  ? 'bg-white dark:bg-[#221927] ring-2 ring-rose-500 shadow-lg shadow-rose-500/10'
                  : 'bg-white/80 dark:bg-[#191520] border border-stone-200 dark:border-slate-800 hover:border-rose-300 dark:hover:border-rose-800'
              }`}
            >
              <div className="relative aspect-[16/9] w-full overflow-hidden bg-[#FCEAE5] dark:bg-[#2C1E2B]">
                {!couplesImgFailed ? (
                  <img
                    src={COUPLES_ART}
                    alt="Couples Mode tabletop cards and ceramic mugs artwork"
                    referrerPolicy="no-referrer"
                    onError={() => setCouplesImgFailed(true)}
                    className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                  />
                ) : (
                  <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-rose-100 via-orange-50 to-violet-100 dark:from-rose-950 dark:to-violet-950">
                    <Heart className="w-12 h-12 text-rose-500" />
                  </div>
                )}
              </div>

              <div className="p-5 flex-1 flex flex-col justify-between gap-3">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="font-display text-xl font-bold text-stone-900 dark:text-white">
                      Couples Mode
                    </h3>
                    <Heart
                      className={`w-5 h-5 shrink-0 transition-colors ${
                        selectedMode === 'couples'
                          ? 'text-rose-500 fill-rose-500'
                          : 'text-stone-400 dark:text-slate-500'
                      }`}
                    />
                  </div>
                  <p className="text-xs font-medium text-rose-600 dark:text-rose-400">
                    2 Players · Compatibility Meter · Hearts vs. Stars
                  </p>
                  <p className="text-sm text-stone-600 dark:text-slate-300 leading-relaxed pt-1">
                    Warm rose, coral, and soft violet palette with date-night dilemmas, romantic truths, and partner sync scoring.
                  </p>
                </div>

                <div className="pt-2 border-t border-stone-100 dark:border-slate-800/80 flex items-center justify-between text-xs font-semibold">
                  <span className={selectedMode === 'couples' ? 'text-rose-600 dark:text-rose-400' : 'text-stone-500 dark:text-slate-400'}>
                    {selectedMode === 'couples' ? 'Selected mode' : 'Tap to preview'}
                  </span>
                  <span className="text-stone-400 dark:text-slate-500">2P</span>
                </div>
              </div>
            </button>

            {/* Friends Mode Card */}
            <button
              type="button"
              onClick={() => handleModePick('friends')}
              aria-pressed={selectedMode === 'friends'}
              className={`group text-left rounded-2xl overflow-hidden transition-all duration-200 cursor-pointer flex flex-col ${
                selectedMode === 'friends'
                  ? 'bg-white dark:bg-[#151E30] ring-2 ring-indigo-500 shadow-lg shadow-indigo-500/10'
                  : 'bg-white/80 dark:bg-[#131926] border border-slate-200 dark:border-slate-800 hover:border-indigo-300 dark:hover:border-indigo-800'
              }`}
            >
              <div className="relative aspect-[16/9] w-full overflow-hidden bg-[#EEF3F9] dark:bg-[#182238]">
                {!friendsImgFailed ? (
                  <img
                    src={FRIENDS_ART}
                    alt="Friends Mode party game spinner, dice, and lightning cards artwork"
                    referrerPolicy="no-referrer"
                    onError={() => setFriendsImgFailed(true)}
                    className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                  />
                ) : (
                  <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-indigo-100 via-teal-50 to-amber-100 dark:from-indigo-950 dark:to-teal-950">
                    <Users className="w-12 h-12 text-indigo-500" />
                  </div>
                )}
              </div>

              <div className="p-5 flex-1 flex flex-col justify-between gap-3">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="font-display text-xl font-bold text-slate-900 dark:text-white">
                      Friends Mode
                    </h3>
                    <Users
                      className={`w-5 h-5 shrink-0 transition-colors ${
                        selectedMode === 'friends'
                          ? 'text-indigo-500'
                          : 'text-slate-400 dark:text-slate-500'
                      }`}
                    />
                  </div>
                  <p className="text-xs font-medium text-indigo-600 dark:text-indigo-400">
                    2–8 Players · Live Leaderboard · Spin Wheel &amp; Queue
                  </p>
                  <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed pt-1">
                    Energetic indigo, teal, and amber palette with chaotic trivia, majority-vote debates, and winner-stays queues.
                  </p>
                </div>

                <div className="pt-2 border-t border-slate-100 dark:border-slate-800/80 flex items-center justify-between text-xs font-semibold">
                  <span className={selectedMode === 'friends' ? 'text-indigo-600 dark:text-indigo-400' : 'text-slate-500 dark:text-slate-400'}>
                    {selectedMode === 'friends' ? 'Selected mode' : 'Tap to preview'}
                  </span>
                  <span className="text-slate-400 dark:text-slate-500">2–8P</span>
                </div>
              </div>
            </button>
          </div>

          {/* What's Inside the Box - Clean typographic list, no card nesting */}
          <div className="pt-4 border-t border-stone-200/70 dark:border-slate-800/80">
            <h3 className="font-display text-sm font-bold text-stone-800 dark:text-slate-200 mb-3">
              Included in every room
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-2.5 text-sm text-stone-600 dark:text-slate-300">
              <div>
                <span className="font-semibold text-stone-900 dark:text-white">01. Custom Quiz Show</span> — Build &amp; edit questions or generate with AI
              </div>
              <div>
                <span className="font-semibold text-stone-900 dark:text-white">02. Infinite Tic-Tac-Toe</span> — 3-mark twist + Winner-Stays queue
              </div>
              <div>
                <span className="font-semibold text-stone-900 dark:text-white">03. Would You Rather</span> — Secret votes, match score &amp; fresh AI deck
              </div>
              <div>
                <span className="font-semibold text-stone-900 dark:text-white">04. Truth or Dare</span> — 3D card flip, intensity filter &amp; spin wheel
              </div>
              <div className="sm:col-span-2">
                <span className="font-semibold text-stone-900 dark:text-white">05. Two Truths &amp; a Lie</span> — Private submission, spotlight voting &amp; bluff scoring
              </div>
            </div>
          </div>
        </section>

        {/* Right 5 cols: Create / Join Room Panel */}
        <section
          id="room-studio"
          className={`lg:col-span-5 rounded-3xl p-6 sm:p-7 shadow-sm ${theme.surface}`}
        >
          {/* Player Profile & Milestones strip inside Room Studio */}
          <div className="flex items-center justify-between gap-2 pb-4 mb-4 border-b border-stone-100 dark:border-slate-800/80 text-xs">
            <span className="text-stone-600 dark:text-slate-300 truncate">
              <strong className="text-stone-900 dark:text-white">
                {userProfile.avatar} {userProfile.displayName}
              </strong>
              {' · '}
              <span className="tabular-nums">{userProfile.unlockedAchievements.length}/10 milestones</span>
              {' · '}
              <span className="tabular-nums">{userProfile.totalScore} pts</span>
            </span>
            <div className="flex items-center gap-3 shrink-0">
              {!authUser && onOpenLogin && (
                <button
                  type="button"
                  onClick={() => {
                    sfx.click();
                    onOpenLogin();
                  }}
                  className="font-semibold whitespace-nowrap cursor-pointer text-stone-600 dark:text-slate-300 hover:text-stone-900 dark:hover:text-white hover:underline"
                >
                  Sign In
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  sfx.click();
                  onOpenProfileModal();
                }}
                className={`font-semibold whitespace-nowrap cursor-pointer hover:underline ${theme.accentText}`}
              >
                Profile Card
              </button>
            </div>
          </div>

          {/* Segmented Create / Join Control */}
          <div className={`grid grid-cols-2 p-1 rounded-xl mb-6 ${theme.surfaceSubtle}`}>
            <button
              type="button"
              onClick={() => {
                sfx.click();
                setActionTab('create');
                onClearJoinError();
              }}
              className={`min-h-[44px] rounded-lg text-sm font-semibold transition-all whitespace-nowrap cursor-pointer ${
                actionTab === 'create'
                  ? 'bg-white dark:bg-slate-900 text-stone-900 dark:text-white shadow-xs'
                  : 'text-stone-600 dark:text-slate-400 hover:text-stone-900 dark:hover:text-white'
              }`}
            >
              Create Room
            </button>
            <button
              type="button"
              onClick={() => {
                sfx.click();
                setActionTab('join');
                onClearJoinError();
              }}
              className={`min-h-[44px] rounded-lg text-sm font-semibold transition-all whitespace-nowrap cursor-pointer ${
                actionTab === 'join'
                  ? 'bg-white dark:bg-slate-900 text-stone-900 dark:text-white shadow-xs'
                  : 'text-stone-600 dark:text-slate-400 hover:text-stone-900 dark:hover:text-white'
              }`}
            >
              Join Room
            </button>
          </div>

          <form
            onSubmit={actionTab === 'create' ? handleCreateSubmit : handleJoinSubmit}
            className="space-y-5"
          >
            {/* Room Code field for Join */}
            {actionTab === 'join' && (
              <div className="space-y-1.5">
                <label
                  htmlFor="join-room-code"
                  className="block text-sm font-semibold text-stone-800 dark:text-slate-200"
                >
                  6-Character Room Code
                </label>
                <input
                  id="join-room-code"
                  type="text"
                  maxLength={6}
                  required
                  value={joinCode}
                  onChange={(e) => {
                    onClearJoinError();
                    setJoinCode(e.target.value.replace(/[^A-Za-z0-9]/g, '').toUpperCase());
                  }}
                  placeholder="FUN482"
                  className="w-full min-h-[48px] px-4 rounded-xl font-mono text-lg font-bold tracking-[0.22em] uppercase bg-stone-50 dark:bg-slate-950/60 border border-stone-200 dark:border-slate-700 focus:outline-none focus:ring-2 focus:ring-offset-0 focus:ring-rose-500 dark:text-white"
                />
              </div>
            )}

            {/* Nickname */}
            <div className="space-y-1.5">
              <label
                htmlFor="player-nickname"
                className="block text-sm font-semibold text-stone-800 dark:text-slate-200"
              >
                Your Nickname
              </label>
              <input
                id="player-nickname"
                type="text"
                maxLength={18}
                value={nickname}
                onChange={(e) => setNickname(e.target.value)}
                placeholder={selectedMode === 'couples' ? 'e.g., Maya' : 'e.g., Jordan'}
                className="w-full min-h-[46px] px-4 rounded-xl text-sm font-medium bg-stone-50 dark:bg-slate-950/60 border border-stone-200 dark:border-slate-700 focus:outline-none focus:ring-2 focus:ring-indigo-500 dark:text-white"
              />
            </div>

            {/* Avatar Picker */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-sm font-semibold text-stone-800 dark:text-slate-200">
                  Pick an Avatar
                </span>
                <span className="text-xs text-stone-500 dark:text-slate-400">
                  Selected: {avatar}
                </span>
              </div>
              <div className="grid grid-cols-8 gap-1.5">
                {AVATAR_OPTIONS.map((em) => (
                  <button
                    key={em}
                    type="button"
                    onClick={() => {
                      sfx.click();
                      setAvatar(em);
                    }}
                    aria-label={`Select avatar ${em}`}
                    aria-pressed={avatar === em}
                    className={`min-h-[42px] rounded-xl text-xl flex items-center justify-center transition-transform cursor-pointer ${
                      avatar === em
                        ? `${theme.accentSoftBg} ${theme.accentRing} scale-105`
                        : 'bg-stone-50 dark:bg-slate-900/60 hover:bg-stone-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    {em}
                  </button>
                ))}
              </div>
            </div>

            {/* Connection & Play Mode */}
            {actionTab === 'create' ? (
              <div className="space-y-2">
                <span className="block text-sm font-semibold text-stone-800 dark:text-slate-200">
                  How are you playing?
                </span>
                <div className="grid grid-cols-3 gap-2">
                  {[
                    {
                      id: 'passplay' as ConnectionMode,
                      label: 'Pass & Play',
                      desc: '1 device',
                      Icon: Smartphone,
                    },
                    {
                      id: 'local' as ConnectionMode,
                      label: 'Local Tabs',
                      desc: 'Same browser',
                      Icon: MonitorSmartphone,
                    },
                    {
                      id: 'webrtc' as ConnectionMode,
                      label: 'Online P2P',
                      desc: 'WebRTC',
                      Icon: Globe,
                    },
                  ].map(({ id, label, desc, Icon }) => {
                    const active = connectionMode === id;
                    return (
                      <button
                        key={id}
                        type="button"
                        onClick={() => {
                          sfx.click();
                          setConnectionMode(id);
                        }}
                        aria-pressed={active}
                        className={`min-h-[64px] px-2 py-2.5 rounded-xl text-left transition-all cursor-pointer flex flex-col justify-between ${
                          active
                            ? `${theme.accentSoftBg} ${theme.accentBorder} border-2`
                            : 'bg-stone-50 dark:bg-slate-900/60 border border-stone-200 dark:border-slate-800 hover:border-stone-300 dark:hover:border-slate-700'
                        }`}
                      >
                        <Icon className={`w-4 h-4 ${active ? theme.accentText : 'text-stone-500 dark:text-slate-400'}`} />
                        <div>
                          <div className="text-xs font-bold leading-tight whitespace-nowrap">{label}</div>
                          <div className="text-[11px] text-stone-500 dark:text-slate-400 leading-tight">{desc}</div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : (
              <div className="space-y-2">
                <span className="block text-sm font-semibold text-stone-800 dark:text-slate-200">
                  Room Connection
                </span>
                <div className="grid grid-cols-2 gap-2">
                  {[
                    { id: 'local' as const, label: 'Same Browser Tab', Icon: MonitorSmartphone },
                    { id: 'webrtc' as const, label: 'Cross-Device (WebRTC)', Icon: Globe },
                  ].map(({ id, label, Icon }) => {
                    const active = joinTransport === id;
                    return (
                      <button
                        key={id}
                        type="button"
                        onClick={() => {
                          sfx.click();
                          setJoinTransport(id);
                          onClearJoinError();
                        }}
                        aria-pressed={active}
                        className={`min-h-[46px] px-3 py-2 rounded-xl flex items-center gap-2 text-xs font-semibold transition-all cursor-pointer ${
                          active
                            ? `${theme.accentSoftBg} ${theme.accentBorder} border-2`
                            : 'bg-stone-50 dark:bg-slate-900/60 border border-stone-200 dark:border-slate-800'
                        }`}
                      >
                        <Icon className={`w-4 h-4 shrink-0 ${active ? theme.accentText : 'text-stone-400'}`} />
                        <span className="truncate">{label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {joinError && actionTab === 'join' && (
              <p
                role="alert"
                className="text-xs font-medium text-rose-600 dark:text-rose-400 bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-900/70 rounded-xl px-3.5 py-2.5"
              >
                {joinError}
              </p>
            )}

            <button
              type="submit"
              disabled={actionTab === 'join' && (joinCode.trim().length < 4 || joiningRoom)}
              className={`w-full min-h-[50px] px-6 rounded-xl font-semibold text-sm flex items-center justify-center gap-2 transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${theme.primaryBtn}`}
            >
              {actionTab === 'join' && joiningRoom ? (
                <>
                  <Loader2 className="w-4 h-4 shrink-0 animate-spin" />
                  <span>Joining Room...</span>
                </>
              ) : (
                <>
                  <span>
                    {actionTab === 'create'
                      ? `Create ${selectedMode === 'couples' ? 'Couples' : 'Friends'} Room`
                      : 'Join Game Room'}
                  </span>
                  <ArrowRight className="w-4 h-4 shrink-0" />
                </>
              )}
            </button>
          </form>
        </section>
      </div>
    </main>
  );
}
