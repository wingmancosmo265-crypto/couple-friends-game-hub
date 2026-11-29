import { useEffect, useState } from 'react';
import { ArrowRight, Check, Hourglass, Lock, Sparkles, Unlock } from 'lucide-react';
import { getModeTheme } from '../../../../components/ThemeHelpers';
import { sfx } from '../../../../lib/sound';
import { TIME_CAPSULE_PROMPTS } from '../../../data/specialPrompts';
import { applyVerifiedPointDeltas, rankPlayers } from '../../../engine/scoring';
import type { HubGameComponentProps } from '../../../types';
import { PassPlayGate, hubCategoryToGroupMode } from '../../PassPlayGate';

interface CapsuleNote {
  id: string;
  authorId: string;
  promptLabel: string;
  text: string;
  unlockYear: number;
}

interface TimeCapsulePayload {
  phase: 'seal' | 'locked' | 'guess' | 'reveal';
  sealedBy: Record<string, boolean>;
  notes: CapsuleNote[];
  shuffledNotes: CapsuleNote[];
  noteIndex: number;
  votes: Record<string, string>;
  lastLines: string[];
  highlights: string[];
}

const UNLOCK_YEARS = [2027, 2028, 2030, 2035];

function getInitialPayload(): TimeCapsulePayload {
  return {
    phase: 'seal',
    sealedBy: {},
    notes: [],
    shuffledNotes: [],
    noteIndex: 0,
    votes: {},
    lastLines: [],
    highlights: [],
  };
}

function shuffleNotes(items: CapsuleNote[]): CapsuleNote[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export function TimeCapsuleGame({
  session,
  localPlayerId,
  isHost,
  onUpdateSession,
  onFinishGame,
}: HubGameComponentProps) {
  const theme = getModeTheme(hubCategoryToGroupMode(session.category));
  const [predictionText, setPredictionText] = useState('');
  const [wishText, setWishText] = useState('');
  const [unlockYear, setUnlockYear] = useState<number>(2028);
  const [gateOpenFor, setGateOpenFor] = useState<string | null>(null);

  const raw = session.payload as Partial<TimeCapsulePayload>;
  const initialized = typeof raw.phase === 'string' && Array.isArray(raw.notes);
  const state: TimeCapsulePayload = initialized
    ? { ...getInitialPayload(), ...(raw as TimeCapsulePayload) }
    : getInitialPayload();

  useEffect(() => {
    if (!initialized && (session.playMode === 'passplay' || isHost)) {
      onUpdateSession((prev) => ({
        ...prev,
        round: 1,
        turnPlayerId: prev.players[0]?.id ?? '',
        payload: getInitialPayload() as unknown as Record<string, unknown>,
      }));
    }
  }, [initialized, session.playMode, isHost, onUpdateSession]);

  const activePlayers = session.players.filter((p) => p.status !== 'disconnected');
  const playersForRound = activePlayers.length >= 2 ? activePlayers : session.players;

  const pendingSealer = playersForRound.find((p) => !state.sealedBy[p.id]);
  const currentNote = state.shuffledNotes[state.noteIndex] ?? null;
  const eligibleVoters = currentNote
    ? playersForRound.filter((p) => p.id !== currentNote.authorId)
    : [];
  const pendingVoter = eligibleVoters.find((p) => !state.votes[p.id]);

  const handleSealNotes = (playerId: string) => {
    const p1 = predictionText.trim();
    const p2 = wishText.trim();
    if (!p1 || !p2) return;
    sfx.join();
    setPredictionText('');
    setWishText('');
    setGateOpenFor(null);

    onUpdateSession((prev) => {
      const curr = prev.payload as unknown as TimeCapsulePayload;
      if (curr.sealedBy[playerId]) return prev;

      const added: CapsuleNote[] = [
        {
          id: `tc-${playerId}-1`,
          authorId: playerId,
          promptLabel: TIME_CAPSULE_PROMPTS[0].label,
          text: p1.slice(0, 180),
          unlockYear,
        },
        {
          id: `tc-${playerId}-2`,
          authorId: playerId,
          promptLabel: TIME_CAPSULE_PROMPTS[1].label,
          text: p2.slice(0, 180),
          unlockYear,
        },
      ];
      const nextSealedBy = { ...curr.sealedBy, [playerId]: true };
      const nextNotes = [...curr.notes, ...added];
      const allSealed = playersForRound.every((p) => Boolean(nextSealedBy[p.id]));

      return {
        ...prev,
        payload: {
          ...curr,
          sealedBy: nextSealedBy,
          notes: nextNotes,
          shuffledNotes: allSealed ? shuffleNotes(nextNotes) : curr.shuffledNotes,
          phase: allSealed ? 'locked' : 'seal',
        } as unknown as Record<string, unknown>,
      };
    });
  };

  const handleUnsealVault = () => {
    if (session.playMode === 'online' && !isHost) return;
    sfx.win();
    setGateOpenFor(null);
    onUpdateSession((prev) => ({
      ...prev,
      payload: {
        ...(prev.payload as unknown as TimeCapsulePayload),
        phase: 'guess',
        noteIndex: 0,
        votes: {},
        lastLines: [],
      } as unknown as Record<string, unknown>,
    }));
  };

  const handleCastGuess = (voterId: string, guessedAuthorId: string) => {
    if (!currentNote || voterId === currentNote.authorId) return;
    sfx.click();
    setGateOpenFor(null);

    onUpdateSession((prev) => {
      const curr = prev.payload as unknown as TimeCapsulePayload;
      const note = curr.shuffledNotes[curr.noteIndex];
      if (!note) return prev;
      const nextVotes = { ...curr.votes, [voterId]: guessedAuthorId };
      const voters = playersForRound.filter((p) => p.id !== note.authorId);
      const allVoted = voters.every((v) => Boolean(nextVotes[v.id]));

      if (!allVoted) {
        return {
          ...prev,
          payload: {
            ...curr,
            votes: nextVotes,
          } as unknown as Record<string, unknown>,
        };
      }

      const deltas: Record<string, number> = {};
      const lines: string[] = [];
      const author = prev.players.find((p) => p.id === note.authorId);

      for (const v of voters) {
        if (nextVotes[v.id] === note.authorId) {
          deltas[v.id] = (deltas[v.id] || 0) + 100;
          lines.push(`${v.avatar} ${v.name} recognized ${author?.name ?? 'the author'} (+100 pts)`);
        }
      }

      if (author) {
        deltas[author.id] = (deltas[author.id] || 0) + 40;
        lines.push(`${author.avatar} ${author.name} earned +40 pts for sealing a capsule memory`);
      }

      const updatedPlayers = applyVerifiedPointDeltas(prev.players, deltas);
      const highlight = `[${note.unlockYear}] "${note.text.slice(0, 68)}${note.text.length > 68 ? '…' : ''}" — ${author?.avatar ?? ''} ${author?.name ?? 'Player'}`;

      return {
        ...prev,
        players: updatedPlayers,
        payload: {
          ...curr,
          votes: nextVotes,
          phase: 'reveal',
          lastLines: lines,
          highlights: [...curr.highlights.slice(-5), highlight],
        } as unknown as Record<string, unknown>,
      };
    });
  };

  const handleNextNote = () => {
    if (session.playMode === 'online' && !isHost) return;
    sfx.click();
    setGateOpenFor(null);
    const nextIdx = state.noteIndex + 1;
    if (nextIdx >= state.shuffledNotes.length) {
      const ranked = rankPlayers(session.players);
      const winner = ranked[0];
      onFinishGame(
        {
          headline: `Time Capsule Sealed & Uncovered!`,
          subheadline: `${winner?.avatar ?? '⏳'} ${winner?.name ?? 'Champion'} led the vault guessing across ${state.shuffledNotes.length} future memories.`,
          highlights: state.highlights,
        },
        session.players
      );
      return;
    }

    onUpdateSession((prev) => ({
      ...prev,
      round: nextIdx + 1,
      payload: {
        ...(prev.payload as unknown as TimeCapsulePayload),
        noteIndex: nextIdx,
        votes: {},
        lastLines: [],
        phase: 'guess',
      } as unknown as Record<string, unknown>,
    }));
  };

  // ==================== SEAL PHASE ====================
  if (state.phase === 'seal') {
    if (session.playMode === 'passplay') {
      if (!pendingSealer) return null;
      if (gateOpenFor !== `seal-${pendingSealer.id}`) {
        return (
          <PassPlayGate
            player={pendingSealer}
            category={session.category}
            subtitle="Privately seal your 2 Time Capsule notes before passing the device."
            onReady={() => setGateOpenFor(`seal-${pendingSealer.id}`)}
          />
        );
      }

      return (
        <div className="max-w-2xl mx-auto">
          <div className={`rounded-3xl p-6 sm:p-8 space-y-5 ${theme.surface}`}>
            <div className="flex items-center justify-between text-xs font-semibold">
              <span className={`uppercase tracking-wider flex items-center gap-1.5 ${theme.accentText}`}>
                <Hourglass className="w-4 h-4" />
                Seal Your Time Capsule
              </span>
              <span className="text-stone-500 dark:text-slate-400">
                {pendingSealer.avatar} {pendingSealer.name}
              </span>
            </div>

            <div className="space-y-4">
              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-stone-700 dark:text-slate-200">
                  1. {TIME_CAPSULE_PROMPTS[0].label}
                </label>
                <textarea
                  rows={2}
                  maxLength={180}
                  value={predictionText}
                  onChange={(e) => setPredictionText(e.target.value)}
                  placeholder={TIME_CAPSULE_PROMPTS[0].placeholder}
                  className="w-full p-3 rounded-xl text-sm bg-stone-50 dark:bg-slate-950/60 border border-stone-200 dark:border-slate-700 focus:outline-none focus:ring-2 focus:ring-indigo-500 dark:text-white"
                />
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-stone-700 dark:text-slate-200">
                  2. {TIME_CAPSULE_PROMPTS[1].label}
                </label>
                <textarea
                  rows={2}
                  maxLength={180}
                  value={wishText}
                  onChange={(e) => setWishText(e.target.value)}
                  placeholder={TIME_CAPSULE_PROMPTS[1].placeholder}
                  className="w-full p-3 rounded-xl text-sm bg-stone-50 dark:bg-slate-950/60 border border-stone-200 dark:border-slate-700 focus:outline-none focus:ring-2 focus:ring-indigo-500 dark:text-white"
                />
              </div>

              <div className="space-y-1.5">
                <span className="block text-xs font-bold text-stone-700 dark:text-slate-200">
                  Target Unlock Year
                </span>
                <div className="flex flex-wrap gap-2">
                  {UNLOCK_YEARS.map((yr) => (
                    <button
                      key={yr}
                      type="button"
                      onClick={() => {
                        sfx.click();
                        setUnlockYear(yr);
                      }}
                      className={`min-h-[38px] px-4 rounded-xl font-mono text-xs font-bold cursor-pointer ${
                        unlockYear === yr ? theme.primaryBtn : theme.secondaryBtn
                      }`}
                    >
                      {yr}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <button
              type="button"
              disabled={!predictionText.trim() || !wishText.trim()}
              onClick={() => handleSealNotes(pendingSealer.id)}
              className={`w-full min-h-[48px] px-6 rounded-xl font-semibold text-sm flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 ${theme.primaryBtn}`}
            >
              <Lock className="w-4 h-4" />
              <span>Seal Into Digital Vault</span>
            </button>
          </div>
        </div>
      );
    }

    // Online simultaneous sealing
    const alreadySealed = Boolean(state.sealedBy[localPlayerId]);
    const sealedCount = playersForRound.filter((p) => Boolean(state.sealedBy[p.id])).length;

    return (
      <div className="max-w-2xl mx-auto">
        <div className={`rounded-3xl p-6 sm:p-8 space-y-5 ${theme.surface}`}>
          <div className="flex items-center justify-between text-xs font-semibold">
            <span className={`uppercase tracking-wider flex items-center gap-1.5 ${theme.accentText}`}>
              <Hourglass className="w-4 h-4" />
              Time Capsule Vault
            </span>
            <span className="text-stone-500 dark:text-slate-400">
              {sealedCount}/{playersForRound.length} sealed
            </span>
          </div>

          {alreadySealed ? (
            <div className={`rounded-2xl p-6 text-center space-y-2 ${theme.surfaceSubtle}`}>
              <Check className="w-7 h-7 mx-auto text-emerald-500" />
              <h3 className="font-display text-lg font-bold text-stone-900 dark:text-white">
                Your 2 notes are locked in the vault!
              </h3>
              <p className="text-xs text-stone-500 dark:text-slate-400">
                Waiting for everyone else to seal their Time Capsule...
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-stone-700 dark:text-slate-200">
                  1. {TIME_CAPSULE_PROMPTS[0].label}
                </label>
                <textarea
                  rows={2}
                  maxLength={180}
                  value={predictionText}
                  onChange={(e) => setPredictionText(e.target.value)}
                  placeholder={TIME_CAPSULE_PROMPTS[0].placeholder}
                  className="w-full p-3 rounded-xl text-sm bg-stone-50 dark:bg-slate-950/60 border border-stone-200 dark:border-slate-700 focus:outline-none focus:ring-2 focus:ring-indigo-500 dark:text-white"
                />
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-stone-700 dark:text-slate-200">
                  2. {TIME_CAPSULE_PROMPTS[1].label}
                </label>
                <textarea
                  rows={2}
                  maxLength={180}
                  value={wishText}
                  onChange={(e) => setWishText(e.target.value)}
                  placeholder={TIME_CAPSULE_PROMPTS[1].placeholder}
                  className="w-full p-3 rounded-xl text-sm bg-stone-50 dark:bg-slate-950/60 border border-stone-200 dark:border-slate-700 focus:outline-none focus:ring-2 focus:ring-indigo-500 dark:text-white"
                />
              </div>

              <div className="space-y-1.5">
                <span className="block text-xs font-bold text-stone-700 dark:text-slate-200">
                  Target Unlock Year
                </span>
                <div className="flex flex-wrap gap-2">
                  {UNLOCK_YEARS.map((yr) => (
                    <button
                      key={yr}
                      type="button"
                      onClick={() => {
                        sfx.click();
                        setUnlockYear(yr);
                      }}
                      className={`min-h-[38px] px-4 rounded-xl font-mono text-xs font-bold cursor-pointer ${
                        unlockYear === yr ? theme.primaryBtn : theme.secondaryBtn
                      }`}
                    >
                      {yr}
                    </button>
                  ))}
                </div>
              </div>

              <button
                type="button"
                disabled={!predictionText.trim() || !wishText.trim()}
                onClick={() => handleSealNotes(localPlayerId)}
                className={`w-full min-h-[48px] px-6 rounded-xl font-semibold text-sm flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 ${theme.primaryBtn}`}
              >
                <Lock className="w-4 h-4" />
                <span>Seal Into Digital Vault</span>
              </button>
            </div>
          )}
        </div>
      </div>
    );
  }

  // ==================== VAULT LOCKED INTERMISSION ====================
  if (state.phase === 'locked') {
    return (
      <div className="max-w-2xl mx-auto">
        <div className={`rounded-3xl p-8 text-center space-y-5 ${theme.surface}`}>
          <div className={`w-16 h-16 rounded-2xl mx-auto flex items-center justify-center ${theme.accentSoftBg} ${theme.accentText}`}>
            <Lock className="w-8 h-8" />
          </div>
          <div className="space-y-2">
            <p className={`text-xs font-semibold uppercase tracking-wider ${theme.accentText}`}>
              Vault Sealed Successfully
            </p>
            <h3 className="font-display text-2xl sm:text-3xl font-extrabold text-stone-900 dark:text-white">
              {state.shuffledNotes.length} Memories Locked Inside
            </h3>
            <p className="text-sm text-stone-600 dark:text-slate-300 max-w-md mx-auto">
              Ready for a sneak peek from the future? Unseal the notes anonymously one by one and guess who sealed each prediction and wish!
            </p>
          </div>
          {session.playMode === 'passplay' || isHost ? (
            <button
              type="button"
              onClick={handleUnsealVault}
              className={`w-full min-h-[50px] px-6 rounded-xl font-semibold text-sm flex items-center justify-center gap-2 cursor-pointer ${theme.primaryBtn}`}
            >
              <Unlock className="w-4 h-4" />
              <span>Unseal Vault &amp; Guess Authors</span>
            </button>
          ) : (
            <p className="text-xs text-stone-500 dark:text-slate-400">
              Waiting for the host to unseal the vault...
            </p>
          )}
        </div>
      </div>
    );
  }

  // ==================== GUESS PHASE ====================
  if (state.phase === 'guess' && currentNote) {
    if (session.playMode === 'passplay') {
      if (!pendingVoter) return null;
      if (gateOpenFor !== `guess-${state.noteIndex}-${pendingVoter.id}`) {
        return (
          <PassPlayGate
            player={pendingVoter}
            category={session.category}
            subtitle="Read the unsealed Time Capsule note and guess who wrote it."
            onReady={() => setGateOpenFor(`guess-${state.noteIndex}-${pendingVoter.id}`)}
          />
        );
      }

      return (
        <div className="max-w-2xl mx-auto">
          <div className={`rounded-3xl p-6 sm:p-8 space-y-5 ${theme.surface}`}>
            <div className="flex items-center justify-between text-xs font-semibold">
              <span className={`uppercase tracking-wider ${theme.accentText}`}>
                Capsule {state.noteIndex + 1}/{state.shuffledNotes.length} · Unlock {currentNote.unlockYear}
              </span>
              <span className="text-stone-500 dark:text-slate-400">
                {pendingVoter.avatar} {pendingVoter.name}
              </span>
            </div>

            <div className={`rounded-2xl p-5 space-y-2 border ${theme.surfaceSubtle}`}>
              <div className="text-xs font-semibold text-stone-500 dark:text-slate-400">
                {currentNote.promptLabel}
              </div>
              <p className="font-display text-lg sm:text-xl font-bold text-stone-900 dark:text-white leading-snug">
                “{currentNote.text}”
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {playersForRound
                .filter((p) => p.id !== pendingVoter.id)
                .map((candidate) => (
                  <button
                    key={candidate.id}
                    type="button"
                    onClick={() => handleCastGuess(pendingVoter.id, candidate.id)}
                    className={`min-h-[48px] px-4 rounded-xl text-sm font-semibold flex items-center gap-2.5 cursor-pointer ${theme.secondaryBtn}`}
                  >
                    <span className="text-lg">{candidate.avatar}</span>
                    <span className="truncate">{candidate.name}</span>
                  </button>
                ))}
            </div>
          </div>
        </div>
      );
    }

    // Online guess
    const isAuthor = currentNote.authorId === localPlayerId;
    const myVote = state.votes[localPlayerId];
    const votedCount = eligibleVoters.filter((v) => Boolean(state.votes[v.id])).length;

    return (
      <div className="max-w-2xl mx-auto">
        <div className={`rounded-3xl p-6 sm:p-8 space-y-5 ${theme.surface}`}>
          <div className="flex items-center justify-between text-xs font-semibold">
            <span className={`uppercase tracking-wider ${theme.accentText}`}>
              Capsule {state.noteIndex + 1}/{state.shuffledNotes.length} · Year {currentNote.unlockYear}
            </span>
            <span className="text-stone-500 dark:text-slate-400">
              {votedCount}/{eligibleVoters.length} guessed
            </span>
          </div>

          <div className={`rounded-2xl p-5 space-y-2 border ${theme.surfaceSubtle}`}>
            <div className="text-xs font-semibold text-stone-500 dark:text-slate-400">
              {currentNote.promptLabel}
            </div>
            <p className="font-display text-lg sm:text-xl font-bold text-stone-900 dark:text-white leading-snug">
              “{currentNote.text}”
            </p>
          </div>

          {isAuthor ? (
            <div className={`rounded-2xl p-5 text-center space-y-1 ${theme.surfaceSubtle}`}>
              <p className="text-sm font-bold text-stone-900 dark:text-white">
                This is your sealed note!
              </p>
              <p className="text-xs text-stone-500 dark:text-slate-400">
                See if anyone recognizes your future wish...
              </p>
            </div>
          ) : myVote ? (
            <div className={`rounded-2xl p-5 text-center space-y-1.5 ${theme.surfaceSubtle}`}>
              <Check className="w-6 h-6 mx-auto text-emerald-500" />
              <p className="text-sm font-semibold text-stone-900 dark:text-white">
                Guess locked! Waiting for everyone else...
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {playersForRound
                .filter((p) => p.id !== localPlayerId)
                .map((candidate) => (
                  <button
                    key={candidate.id}
                    type="button"
                    onClick={() => handleCastGuess(localPlayerId, candidate.id)}
                    className={`min-h-[48px] px-4 rounded-xl text-sm font-semibold flex items-center gap-2.5 cursor-pointer ${theme.secondaryBtn}`}
                  >
                    <span className="text-lg">{candidate.avatar}</span>
                    <span className="truncate">{candidate.name}</span>
                  </button>
                ))}
            </div>
          )}
        </div>
      </div>
    );
  }

  // ==================== REVEAL PHASE ====================
  const author = currentNote
    ? session.players.find((p) => p.id === currentNote.authorId)
    : null;
  const isLastNote = state.noteIndex + 1 >= state.shuffledNotes.length;

  return (
    <div className="max-w-2xl mx-auto">
      <div className={`rounded-3xl p-6 sm:p-8 space-y-5 ${theme.surface}`}>
        <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-stone-500 dark:text-slate-400">
          <Sparkles className={`w-4 h-4 ${theme.accentText}`} />
          <span>Memory Unsealed</span>
        </div>

        {currentNote && (
          <div className={`rounded-2xl p-5 space-y-3 border ${theme.surfaceSubtle}`}>
            <div className="flex items-center justify-between text-xs font-semibold text-stone-500 dark:text-slate-400">
              <span>{currentNote.promptLabel}</span>
              <span className="font-mono font-bold">Unlock {currentNote.unlockYear}</span>
            </div>
            <p className="font-display text-lg font-bold text-stone-900 dark:text-white">
              “{currentNote.text}”
            </p>
            <div className="pt-2 border-t border-stone-200/70 dark:border-slate-700/70 flex items-center gap-2">
              <span className="text-xl">{author?.avatar ?? '⏳'}</span>
              <span className="text-sm font-extrabold text-stone-900 dark:text-white">
                Sealed by {author?.name ?? 'Player'}
              </span>
            </div>
          </div>
        )}

        <div className="space-y-1.5">
          {state.lastLines.map((line, i) => (
            <div
              key={i}
              className="text-xs sm:text-sm font-medium text-emerald-700 dark:text-emerald-300 bg-emerald-50/70 dark:bg-emerald-950/40 rounded-xl px-3.5 py-2"
            >
              {line}
            </div>
          ))}
        </div>

        {session.playMode === 'passplay' || isHost ? (
          <button
            type="button"
            onClick={handleNextNote}
            className={`w-full min-h-[48px] px-6 rounded-xl font-semibold text-sm flex items-center justify-center gap-2 cursor-pointer ${theme.primaryBtn}`}
          >
            <span>{isLastNote ? 'Complete Time Capsule & View Standings' : 'Unseal Next Note'}</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        ) : (
          <p className="text-center text-xs text-stone-500 dark:text-slate-400">
            Waiting for the host to unseal the next note...
          </p>
        )}
      </div>
    </div>
  );
}
