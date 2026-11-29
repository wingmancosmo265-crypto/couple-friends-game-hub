import { useEffect, useRef, useState } from 'react';
import { Cloud, LogIn, MessageCircle, Send, X } from 'lucide-react';
import { sfx } from '../lib/sound';
import type { ChatMessageItem, Player, RoomState } from '../types';
import { getModeTheme } from './ThemeHelpers';

interface RoomChatDrawerProps {
  room: RoomState;
  messages: ChatMessageItem[];
  localPlayerId: string;
  signedInUid: string | null;
  cloudConnected: boolean;
  isOpen: boolean;
  unreadCount: number;
  onOpenChange: (open: boolean) => void;
  onSendMessage: (params: { text: string; kind: 'chat' | 'quick'; sender: Player }) => void;
  onOpenAuthModal: () => void;
}

const QUICK_CHATS = {
  couples: ['You know me so well ❤️', 'No peeking! 👀', 'Best match ✨', 'Rematch!'],
  friends: ['No way! 😱', 'Sus 👀', 'Clutch win 🔥', 'Rematch right now!'],
};

function formatTime(ms: number): string {
  try {
    return new Date(ms).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  } catch {
    return '';
  }
}

export function RoomChatDrawer({
  room,
  messages,
  localPlayerId,
  signedInUid,
  cloudConnected,
  isOpen,
  unreadCount,
  onOpenChange,
  onSendMessage,
  onOpenAuthModal,
}: RoomChatDrawerProps) {
  const theme = getModeTheme(room.mode);
  const [draft, setDraft] = useState('');
  const [selectedSenderId, setSelectedSenderId] = useState<string>(localPlayerId);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  const isPassPlay = room.connectionMode === 'passplay';

  // Keep Pass & Play sender valid
  useEffect(() => {
    if (!room.players.some((p) => p.id === selectedSenderId)) {
      setSelectedSenderId(room.players[0]?.id ?? localPlayerId);
    }
  }, [room.players, selectedSenderId, localPlayerId]);

  // Auto-scroll on new messages when open
  useEffect(() => {
    if (isOpen) {
      bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages.length, isOpen]);

  const activeSender =
    (isPassPlay
      ? room.players.find((p) => p.id === selectedSenderId)
      : room.players.find((p) => p.id === localPlayerId)) ?? room.players[0];

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = draft.trim().slice(0, 400);
    if (!cleaned || !activeSender) return;
    sfx.click();
    onSendMessage({ text: cleaned, kind: 'chat', sender: activeSender });
    setDraft('');
  };

  const handleQuickChat = (text: string) => {
    if (!activeSender) return;
    sfx.reaction();
    onSendMessage({ text, kind: 'quick', sender: activeSender });
  };

  return (
    <>
      {/* Floating Chat Trigger Button (bottom-right, compact) */}
      {!isOpen && (
        <button
          type="button"
          onClick={() => {
            sfx.click();
            onOpenChange(true);
          }}
          aria-label={`Open room chat${unreadCount > 0 ? `, ${unreadCount} unread messages` : ''}`}
          className={`fixed bottom-5 right-5 z-40 min-h-[50px] px-4 rounded-2xl font-semibold text-sm flex items-center gap-2 shadow-lg transition-transform hover:scale-[1.03] active:scale-95 cursor-pointer ${theme.primaryBtn}`}
        >
          <MessageCircle className="w-5 h-5 shrink-0" />
          <span>Chat</span>
          {unreadCount > 0 && (
            <span className="font-mono text-xs font-extrabold tabular-nums bg-white text-stone-900 rounded-lg px-1.5 py-0.5 leading-none">
              {unreadCount > 9 ? '9+' : unreadCount}
            </span>
          )}
        </button>
      )}

      {/* Slide-Over Chat Drawer (Desktop) / Bottom Sheet (Mobile) */}
      {isOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-stretch sm:justify-end bg-black/35 backdrop-blur-[2px]"
          onClick={() => onOpenChange(false)}
        >
          <aside
            role="dialog"
            aria-label="Room live chat"
            onClick={(e) => e.stopPropagation()}
            className={`w-full sm:w-[380px] h-[74vh] sm:h-full rounded-t-3xl sm:rounded-none sm:border-l flex flex-col shadow-2xl ${theme.surface}`}
          >
            {/* Header */}
            <div className={`px-5 py-4 border-b ${theme.border} flex items-center justify-between gap-3 shrink-0`}>
              <div>
                <div className="flex items-center gap-2">
                  <h2 className="font-display text-base font-extrabold">Room Chat</h2>
                  <span className="font-mono text-xs font-semibold text-stone-500 dark:text-slate-400">
                    {room.roomCode}
                  </span>
                </div>
                <div className="text-xs text-stone-500 dark:text-slate-400 flex items-center gap-1.5 mt-0.5">
                  <Cloud className="w-3.5 h-3.5" />
                  <span>
                    {cloudConnected
                      ? 'Cloud real-time synced'
                      : room.connectionMode === 'passplay'
                      ? 'Pass & Play table chat'
                      : 'Local & P2P live chat'}
                  </span>
                </div>
              </div>

              <button
                type="button"
                onClick={() => {
                  sfx.click();
                  onOpenChange(false);
                }}
                aria-label="Close room chat"
                className="min-h-[40px] min-w-[40px] rounded-xl flex items-center justify-center text-stone-500 hover:bg-stone-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Optional subtle sign-in invite for cross-device cloud chat */}
            {!signedInUid && (
              <div className={`px-4 py-2.5 border-b ${theme.border} ${theme.surfaceSubtle} flex items-center justify-between gap-2 text-xs`}>
                <span className="text-stone-600 dark:text-slate-300">
                  Sign in for cloud-saved cross-device chat
                </span>
                <button
                  type="button"
                  onClick={onOpenAuthModal}
                  className={`font-semibold inline-flex items-center gap-1 whitespace-nowrap cursor-pointer ${theme.accentText} hover:underline`}
                >
                  <LogIn className="w-3.5 h-3.5" />
                  <span>Sign In</span>
                </button>
              </div>
            )}

            {/* Pass & Play Sender Switcher */}
            {isPassPlay && room.players.length > 1 && (
              <div className={`px-4 py-2.5 border-b ${theme.border} flex items-center gap-2 overflow-x-auto shrink-0`}>
                <span className="text-[11px] font-semibold text-stone-500 dark:text-slate-400 shrink-0">
                  Chat as:
                </span>
                {room.players.map((p) => {
                  const active = p.id === activeSender?.id;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => {
                        sfx.click();
                        setSelectedSenderId(p.id);
                      }}
                      className={`min-h-[32px] px-2.5 rounded-lg text-xs font-semibold flex items-center gap-1 shrink-0 cursor-pointer transition-colors ${
                        active
                          ? theme.primaryBtn
                          : 'bg-stone-100 dark:bg-slate-800 text-stone-700 dark:text-slate-300'
                      }`}
                    >
                      <span>{p.avatar}</span>
                      <span>{p.name}</span>
                    </button>
                  );
                })}
              </div>
            )}

            {/* Messages Feed */}
            <div className="flex-1 overflow-y-auto px-4 py-4 space-y-3">
              {messages.length === 0 ? (
                <div className="h-full flex flex-col items-center justify-center text-center px-6 space-y-2 text-stone-500 dark:text-slate-400">
                  <MessageCircle className="w-8 h-8 opacity-40" />
                  <p className="text-sm font-semibold text-stone-700 dark:text-slate-200">
                    Chat while you play!
                  </p>
                  <p className="text-xs leading-relaxed">
                    Send banter, hints, or quick reactions without ever leaving your game.
                  </p>
                </div>
              ) : (
                messages.map((msg) => {
                  const isMine =
                    (signedInUid && msg.senderUid === signedInUid) ||
                    msg.senderId === (isPassPlay ? activeSender?.id : localPlayerId);

                  return (
                    <div
                      key={msg.id}
                      className={`flex flex-col ${isMine ? 'items-end' : 'items-start'} gap-1`}
                    >
                      <div className="flex items-center gap-1.5 text-[11px] text-stone-500 dark:text-slate-400 px-1">
                        <span>{msg.senderAvatar}</span>
                        <span className="font-semibold">{msg.senderName}</span>
                        <span aria-hidden="true">·</span>
                        <span className="tabular-nums">{formatTime(msg.createdAt)}</span>
                      </div>
                      <div
                        className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed break-words ${
                          isMine
                            ? `${theme.primaryBtn} rounded-tr-sm`
                            : `${theme.surfaceSubtle} text-stone-900 dark:text-slate-100 rounded-tl-sm`
                        }`}
                      >
                        {msg.text}
                      </div>
                    </div>
                  );
                })
              )}
              <div ref={bottomRef} />
            </div>

            {/* Quick Callout Buttons */}
            <div className={`px-4 pt-2.5 pb-1.5 border-t ${theme.border} flex items-center gap-1.5 overflow-x-auto shrink-0`}>
              {QUICK_CHATS[room.mode].map((qText) => (
                <button
                  key={qText}
                  type="button"
                  onClick={() => handleQuickChat(qText)}
                  className={`min-h-[34px] px-3 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors ${theme.secondaryBtn}`}
                >
                  {qText}
                </button>
              ))}
            </div>

            {/* Message Composer */}
            <form
              onSubmit={handleSubmit}
              className="p-3.5 pt-2 flex items-center gap-2 shrink-0"
            >
              <input
                type="text"
                maxLength={400}
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                placeholder={`Message ${room.roomCode}...`}
                aria-label="Type a chat message"
                className="flex-1 min-h-[44px] px-3.5 rounded-xl text-sm bg-stone-50 dark:bg-slate-900/70 border border-stone-200 dark:border-slate-700 focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
              <button
                type="submit"
                disabled={!draft.trim()}
                aria-label="Send message"
                className={`min-h-[44px] min-w-[44px] rounded-xl flex items-center justify-center cursor-pointer disabled:opacity-45 ${theme.primaryBtn}`}
              >
                <Send className="w-4 h-4" />
              </button>
            </form>
          </aside>
        </div>
      )}
    </>
  );
}
