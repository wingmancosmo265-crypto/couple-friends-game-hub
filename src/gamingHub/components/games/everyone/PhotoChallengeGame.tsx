import { useState } from 'react';
import { Camera, CheckCircle2, Image as ImageIcon, ThumbsUp } from 'lucide-react';
import { getModeTheme } from '../../../../components/ThemeHelpers';
import { sfx } from '../../../../lib/sound';
import { PHOTO_CHALLENGE_PROMPTS } from '../../../data/everyonePrompts';
import { applyVerifiedPointDeltas } from '../../../engine/scoring';
import type { HubGameComponentProps } from '../../../types';
import { PassPlayGate } from '../../PassPlayGate';

interface PhotoEntry {
  playerId: string;
  playerName: string;
  playerAvatar: string;
  caption: string;
  imageDataUrl: string | null;
}

interface PhotoChallengePayload {
  roundIndex: number;
  phase: 'capture' | 'vote' | 'reveal';
  entries: Record<string, PhotoEntry>;
  votes: Record<string, string>; // voterId -> targetPlayerId
  passIndex: number;
  passReady: boolean;
}

const TOTAL_ROUNDS = 3;

function readPayload(raw: Record<string, unknown>): PhotoChallengePayload {
  return {
    roundIndex: Number(raw.roundIndex) || 0,
    phase: raw.phase === 'vote' || raw.phase === 'reveal' ? raw.phase : 'capture',
    entries: (raw.entries as Record<string, PhotoEntry>) || {},
    votes: (raw.votes as Record<string, string>) || {},
    passIndex: Number(raw.passIndex) || 0,
    passReady: Boolean(raw.passReady),
  };
}

/**
 * Compresses an uploaded image file to a lightweight JPEG data URL (~20-40KB)
 * so real photos sync instantaneously across Firestore rooms without ever nearing doc size limits.
 */
async function compressPhotoFile(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read photo'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Invalid image file'));
      img.onload = () => {
        const maxDim = 420;
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas unavailable'));
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL('image/jpeg', 0.62));
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

export function PhotoChallengeGame({
  session,
  localPlayerId,
  onUpdateSession,
  onFinishGame,
}: HubGameComponentProps) {
  const theme = getModeTheme('friends');
  const state = readPayload(session.payload);
  const prompt = PHOTO_CHALLENGE_PROMPTS[state.roundIndex % PHOTO_CHALLENGE_PROMPTS.length];

  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [caption, setCaption] = useState('');
  const [uploadError, setUploadError] = useState<string | null>(null);

  const isPassPlay = session.playMode === 'passplay';
  const activePlayer = isPassPlay
    ? session.players[state.passIndex % session.players.length]
    : session.players.find((p) => p.id === localPlayerId) ?? session.players[0];

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadError(null);
    try {
      const compressed = await compressPhotoFile(file);
      setPreviewUrl(compressed);
    } catch {
      setUploadError('Could not process that image. Try another photo or submit a caption.');
    }
  };

  const submitEntry = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activePlayer || (!previewUrl && !caption.trim())) return;
    sfx.click();

    const entry: PhotoEntry = {
      playerId: activePlayer.id,
      playerName: activePlayer.name,
      playerAvatar: activePlayer.avatar,
      caption: caption.trim().slice(0, 90) || 'Snapshot entry!',
      imageDataUrl: previewUrl,
    };

    setPreviewUrl(null);
    setCaption('');
    setUploadError(null);

    onUpdateSession((prev) => {
      const cur = readPayload(prev.payload);
      const nextEntries = { ...cur.entries, [activePlayer.id]: entry };
      const allIn = prev.players.every((p) => Boolean(nextEntries[p.id]));
      return {
        ...prev,
        payload: {
          ...cur,
          entries: nextEntries,
          phase: allIn ? 'vote' : 'capture',
          passIndex: allIn ? 0 : Math.min(prev.players.length - 1, cur.passIndex + 1),
          passReady: false,
        },
      };
    });
  };

  const castPhotoVote = (targetPlayerId: string) => {
    if (!activePlayer || state.phase !== 'vote') return;
    sfx.click();

    onUpdateSession((prev) => {
      const cur = readPayload(prev.payload);
      const nextVotes = { ...cur.votes, [activePlayer.id]: targetPlayerId };
      const allVoted = prev.players.every((p) => Boolean(nextVotes[p.id]));
      let nextPlayers = prev.players;

      if (allVoted) {
        const deltas: Record<string, number> = {};
        for (const p of prev.players) deltas[p.id] = 40; // submission base
        for (const targetId of Object.values(nextVotes)) {
          deltas[targetId] = (deltas[targetId] || 0) + 100;
        }
        nextPlayers = applyVerifiedPointDeltas(prev.players, deltas);
        sfx.win();
      }

      return {
        ...prev,
        players: nextPlayers,
        payload: {
          ...cur,
          votes: nextVotes,
          phase: allVoted ? 'reveal' : 'vote',
          passIndex: allVoted ? 0 : Math.min(prev.players.length - 1, cur.passIndex + 1),
          passReady: false,
        },
      };
    });
  };

  const nextRound = () => {
    sfx.click();
    if (state.roundIndex + 1 >= TOTAL_ROUNDS) {
      onFinishGame(
        {
          headline: 'Gallery Exhibition Closed!',
          subheadline: `Completed ${TOTAL_ROUNDS} creative Photo Challenge rounds.`,
          highlights: [
            `Shot and judged ${TOTAL_ROUNDS} live photo challenges.`,
            'Each gallery vote awarded +100 Best Shot points.',
          ],
        },
        session.players
      );
      return;
    }

    onUpdateSession((prev) => ({
      ...prev,
      round: state.roundIndex + 1,
      payload: {
        roundIndex: state.roundIndex + 1,
        phase: 'capture',
        entries: {},
        votes: {},
        passIndex: 0,
        passReady: false,
      },
    }));
  };

  if (isPassPlay && state.phase !== 'reveal' && !state.passReady && activePlayer) {
    return (
      <PassPlayGate
        player={activePlayer}
        category="everyone"
        subtitle={
          state.phase === 'capture'
            ? `Challenge ${state.roundIndex + 1}/${TOTAL_ROUNDS} · Snap or upload your photo entry.`
            : 'Browse the gallery and vote for the best shot!'
        }
        onReady={() =>
          onUpdateSession((prev) => ({
            ...prev,
            payload: { ...readPayload(prev.payload), passReady: true },
          }))
        }
      />
    );
  }

  const entryList = Object.values(state.entries);

  return (
    <div className="max-w-2xl mx-auto space-y-5">
      <div className="flex items-center justify-between text-xs font-semibold text-stone-500 dark:text-slate-400">
        <span>Challenge {state.roundIndex + 1} of {TOTAL_ROUNDS}</span>
        <span className={theme.accentText}>Photo Challenge</span>
      </div>

      <div className={`rounded-3xl p-6 sm:p-8 space-y-5 ${theme.surface}`}>
        <div className="text-center space-y-1.5">
          <div className={`w-11 h-11 rounded-2xl mx-auto flex items-center justify-center ${theme.accentSoftBg} ${theme.accentText}`}>
            <Camera className="w-5 h-5" />
          </div>
          <h2 className="font-display text-xl sm:text-2xl font-extrabold text-stone-900 dark:text-white">
            {prompt.prompt}
          </h2>
          <p className="text-xs text-stone-500 dark:text-slate-400">{prompt.tip}</p>
        </div>

        {state.phase === 'capture' && (
          !isPassPlay && activePlayer && state.entries[activePlayer.id] ? (
            <div className={`rounded-2xl p-6 text-center space-y-2 ${theme.surfaceSubtle}`}>
              <CheckCircle2 className="w-7 h-7 mx-auto text-emerald-500" />
              <p className="text-sm font-bold text-stone-900 dark:text-white">Photo submitted to gallery!</p>
              <p className="text-xs text-stone-500">
                {entryList.length}/{session.players.length} entries uploaded...
              </p>
            </div>
          ) : (
            <form onSubmit={submitEntry} className="space-y-4">
              <label className={`block rounded-2xl border-2 border-dashed border-slate-300 dark:border-slate-700 p-5 text-center cursor-pointer hover:border-indigo-400 transition-colors ${theme.surfaceSubtle}`}>
                <input
                  type="file"
                  accept="image/*"
                  capture="environment"
                  onChange={handleFileChange}
                  className="hidden"
                />
                {previewUrl ? (
                  <img
                    src={previewUrl}
                    alt="Uploaded challenge preview"
                    className="max-h-56 mx-auto rounded-xl object-cover"
                  />
                ) : (
                  <div className="space-y-1.5 py-4">
                    <ImageIcon className="w-8 h-8 mx-auto text-stone-400" />
                    <div className="text-sm font-bold text-stone-800 dark:text-white">
                      Tap to Snap or Upload a Photo
                    </div>
                    <div className="text-xs text-stone-500 dark:text-slate-400">
                      Auto-compressed for fast room sync (or add a caption only)
                    </div>
                  </div>
                )}
              </label>

              {uploadError && <p className="text-xs text-rose-500 font-semibold">{uploadError}</p>}

              <input
                type="text"
                maxLength={90}
                value={caption}
                onChange={(e) => setCaption(e.target.value)}
                placeholder="Add a witty title or caption for your shot..."
                className="w-full min-h-[46px] px-4 rounded-xl text-sm bg-stone-50 dark:bg-slate-950/60 border border-stone-200 dark:border-slate-700 dark:text-white"
              />

              <button
                type="submit"
                disabled={!previewUrl && !caption.trim()}
                className={`w-full min-h-[48px] rounded-xl font-semibold text-sm cursor-pointer disabled:opacity-50 ${theme.primaryBtn}`}
              >
                Submit Photo Entry
              </button>
            </form>
          )
        )}

        {(state.phase === 'vote' || state.phase === 'reveal') && (
          <div className="space-y-4">
            {state.phase === 'vote' && !isPassPlay && activePlayer && state.votes[activePlayer.id] ? (
              <div className={`rounded-2xl p-6 text-center space-y-2 ${theme.surfaceSubtle}`}>
                <CheckCircle2 className="w-7 h-7 mx-auto text-emerald-500" />
                <p className="text-sm font-bold text-stone-900 dark:text-white">Vote submitted!</p>
                <p className="text-xs text-stone-500">
                  {Object.keys(state.votes).length}/{session.players.length} votes in...
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {entryList.map((entry) => {
                  const voteCount = Object.values(state.votes).filter((v) => v === entry.playerId).length;
                  const canVoteThis =
                    state.phase === 'vote' &&
                    (session.players.length <= 2 || entry.playerId !== activePlayer?.id);
                  return (
                    <div
                      key={entry.playerId}
                      className={`rounded-2xl overflow-hidden border border-slate-200 dark:border-slate-800 flex flex-col justify-between ${theme.surfaceSubtle}`}
                    >
                      {entry.imageDataUrl ? (
                        <img
                          src={entry.imageDataUrl}
                          alt={entry.caption}
                          className="w-full h-44 object-cover"
                        />
                      ) : (
                        <div className="h-32 flex items-center justify-center text-4xl bg-indigo-50 dark:bg-indigo-950/40">
                          {entry.playerAvatar}
                        </div>
                      )}
                      <div className="p-3.5 space-y-2.5">
                        <div>
                          <div className="text-xs font-semibold text-stone-500 dark:text-slate-400">
                            {entry.playerAvatar} {entry.playerName}
                          </div>
                          <div className="text-sm font-bold text-stone-900 dark:text-white">
                            “{entry.caption}”
                          </div>
                        </div>
                        {state.phase === 'vote' ? (
                          <button
                            type="button"
                            disabled={!canVoteThis}
                            onClick={() => castPhotoVote(entry.playerId)}
                            className={`w-full min-h-[38px] rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-40 ${theme.primaryBtn}`}
                          >
                            <ThumbsUp className="w-3.5 h-3.5" />
                            <span>{canVoteThis ? 'Vote Best Shot' : 'Your Entry'}</span>
                          </button>
                        ) : (
                          <div className="text-xs font-bold text-indigo-600 dark:text-indigo-400">
                            ★ {voteCount} {voteCount === 1 ? 'vote' : 'votes'} (+{40 + voteCount * 100} pts)
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {state.phase === 'reveal' && (
              <button
                type="button"
                onClick={nextRound}
                className={`w-full min-h-[48px] rounded-xl font-semibold text-sm cursor-pointer ${theme.primaryBtn}`}
              >
                {state.roundIndex + 1 >= TOTAL_ROUNDS ? 'See Photo Champions' : 'Next Photo Challenge →'}
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
