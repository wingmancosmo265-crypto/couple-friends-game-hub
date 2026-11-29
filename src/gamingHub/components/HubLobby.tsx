import { useState } from 'react';
import {
  Check,
  Copy,
  Globe,
  Link2,
  LogOut,
  Play,
  Users,
} from 'lucide-react';
import { getModeTheme } from '../../components/ThemeHelpers';
import { sfx } from '../../lib/sound';
import { buildHubInviteLink } from '../services/hubFirebase';
import type { HubGameMeta, HubSessionState } from '../types';
import { hubCategoryToGroupMode } from './PassPlayGate';

interface HubLobbyProps {
  session: HubSessionState;
  game: HubGameMeta;
  localPlayerId: string;
  isHost: boolean;
  onStartGame: () => void;
  onLeaveRoom: () => void;
}

export function HubLobby({
  session,
  game,
  localPlayerId,
  isHost,
  onStartGame,
  onLeaveRoom,
}: HubLobbyProps) {
  const theme = getModeTheme(hubCategoryToGroupMode(game.category));
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);

  const onlinePlayers = session.players.filter((p) => p.status !== 'disconnected');
  const canStart = onlinePlayers.length >= game.minPlayers;

  const copyText = async (value: string, setter: (v: boolean) => void) => {
    sfx.click();
    try {
      await navigator.clipboard.writeText(value);
    } catch {
      const el = document.createElement('input');
      el.value = value;
      document.body.appendChild(el);
      el.select();
      document.execCommand('copy');
      document.body.removeChild(el);
    }
    setter(true);
    window.setTimeout(() => setter(false), 1800);
  };

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-xs font-semibold text-emerald-600 dark:text-emerald-400">
          <Globe className="w-4 h-4" />
          <span>Online Private Room · Real-Time Cloud Sync</span>
        </div>
        <button
          type="button"
          onClick={() => {
            sfx.click();
            onLeaveRoom();
          }}
          className="min-h-[38px] px-3 rounded-xl text-xs font-semibold text-stone-600 dark:text-slate-300 hover:bg-stone-100 dark:hover:bg-slate-800 flex items-center gap-1.5 cursor-pointer"
        >
          <LogOut className="w-3.5 h-3.5" />
          <span>Leave Room</span>
        </button>
      </div>

      <div className={`rounded-3xl p-6 sm:p-8 space-y-6 ${theme.surface}`}>
        {/* Header & Room Code / Invite Link */}
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-5 border-b border-stone-100 dark:border-slate-800/80">
          <div className="space-y-1">
            <p className={`text-xs font-semibold uppercase tracking-wider ${theme.accentText}`}>
              Game #{String(game.number).padStart(2, '0')} · {game.minPlayers}–{game.maxPlayers} Players
            </p>
            <h2 className="font-display text-2xl sm:text-3xl font-extrabold text-stone-900 dark:text-white">
              {game.title}
            </h2>
            <p className="text-sm text-stone-600 dark:text-slate-300">{game.tagline}</p>
          </div>

          <div className={`rounded-2xl p-4 space-y-2.5 shrink-0 sm:min-w-[220px] ${theme.surfaceSubtle}`}>
            <div className="text-[11px] font-semibold uppercase tracking-wider text-stone-500 dark:text-slate-400">
              Room Code
            </div>
            <div className="font-mono text-2xl font-extrabold tracking-[0.2em] text-stone-900 dark:text-white">
              {session.roomCode}
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => copyText(session.roomCode, setCopiedCode)}
                className={`flex-1 min-h-[36px] px-2.5 rounded-lg text-xs font-semibold flex items-center justify-center gap-1 cursor-pointer ${theme.secondaryBtn}`}
              >
                {copiedCode ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedCode ? 'Copied' : 'Code'}</span>
              </button>
              <button
                type="button"
                onClick={() => copyText(buildHubInviteLink(session.roomCode), setCopiedLink)}
                className={`flex-1 min-h-[36px] px-2.5 rounded-lg text-xs font-semibold flex items-center justify-center gap-1 cursor-pointer ${theme.secondaryBtn}`}
              >
                {copiedLink ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Link2 className="w-3.5 h-3.5" />}
                <span>{copiedLink ? 'Copied' : 'Invite'}</span>
              </button>
            </div>
          </div>
        </div>

        {/* Instructions */}
        <div className={`rounded-2xl p-4 space-y-2 ${theme.surfaceSubtle}`}>
          <h3 className="text-xs font-bold uppercase tracking-wider text-stone-700 dark:text-slate-200">
            How to Play
          </h3>
          <ol className="space-y-1 text-sm text-stone-600 dark:text-slate-300 list-decimal list-inside">
            {game.instructions.map((step, i) => (
              <li key={i}>{step}</li>
            ))}
          </ol>
        </div>

        {/* Connected Players List */}
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="font-display text-base font-bold flex items-center gap-2 text-stone-900 dark:text-white">
              <Users className={`w-4 h-4 ${theme.accentText}`} />
              <span>Players in Room ({session.players.length}/{game.maxPlayers})</span>
            </h3>
            <span className="text-xs text-stone-500 dark:text-slate-400">
              Minimum {game.minPlayers} players required
            </span>
          </div>

          <ul className="divide-y divide-stone-100 dark:divide-slate-800/80">
            {session.players.map((p) => {
              const isSelf = p.id === localPlayerId;
              const statusColor =
                p.status === 'online'
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : p.status === 'away'
                  ? 'text-amber-600 dark:text-amber-400'
                  : 'text-stone-400';
              return (
                <li key={p.id} className="py-2.5 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="text-xl leading-none">{p.avatar}</span>
                    <div className="min-w-0">
                      <div className="text-sm font-bold text-stone-900 dark:text-white truncate">
                        {p.name} {isSelf ? '(You)' : ''}
                      </div>
                      <div className="text-xs text-stone-500 dark:text-slate-400">
                        {p.isHost ? 'Room Host' : 'Joined Online'}
                      </div>
                    </div>
                  </div>
                  <span className={`text-xs font-semibold capitalize ${statusColor}`}>
                    {p.status}
                  </span>
                </li>
              );
            })}
          </ul>
        </div>

        {/* Start Action */}
        {isHost ? (
          <div className="space-y-2">
            <button
              type="button"
              disabled={!canStart}
              onClick={() => {
                sfx.join();
                onStartGame();
              }}
              className={`w-full min-h-[50px] px-6 rounded-xl font-semibold text-sm flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${theme.primaryBtn}`}
            >
              <Play className="w-4 h-4 fill-current" />
              <span>
                {canStart
                  ? `Start ${game.title} Now`
                  : `Waiting for ${game.minPlayers - onlinePlayers.length} more player(s)...`}
              </span>
            </button>
          </div>
        ) : (
          <div className="rounded-xl p-4 text-center text-sm font-medium bg-stone-50 dark:bg-slate-900/60 text-stone-600 dark:text-slate-300">
            Waiting for the host to launch <strong className="text-stone-900 dark:text-white">{game.title}</strong>...
          </div>
        )}
      </div>
    </div>
  );
}
