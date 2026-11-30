import {
  doc,
  getDoc,
  onSnapshot,
  runTransaction,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  type Unsubscribe,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../../lib/firebase';
import { getHubGameMeta } from '../catalog';
import type {
  HubCategory,
  HubGameId,
  HubHistoryEntry,
  HubHistoryRecord,
  HubPlayer,
  HubRoomStatus,
  HubSessionState,
} from '../types';

const ROOM_CODE_REGEX = /^[A-Z0-9]{4,8}$/;
const PROFILE_ID_REGEX = /^[a-zA-Z0-9_-]{20,64}$/;
const HUB_HISTORY_CACHE_KEY = 'bondbox_hub_history_v1';

function clampStr(val: string, maxLen: number, fallback: string): string {
  const cleaned = val.trim().slice(0, maxLen);
  return cleaned.length > 0 ? cleaned : fallback;
}

function stripUndefined<T>(value: T): T {
  if (value === null || typeof value !== 'object') return value;
  if (Array.isArray(value)) {
    return value.map((item) => stripUndefined(item)) as unknown as T;
  }
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    if (v !== undefined) {
      out[k] = stripUndefined(v);
    }
  }
  return out as T;
}

export function generateHubRoomCode(): string {
  const letters = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const digits = '23456789';
  let code = '';
  for (let i = 0; i < 3; i++) {
    code += letters[Math.floor(Math.random() * letters.length)];
  }
  for (let i = 0; i < 3; i++) {
    code += digits[Math.floor(Math.random() * digits.length)];
  }
  return code;
}

export function normalizeHubRoomCode(roomCode: string): string {
  return roomCode.trim().toUpperCase();
}

export function buildHubInviteLink(roomCode: string): string {
  const code = normalizeHubRoomCode(roomCode);
  try {
    const url = new URL(window.location.href);
    url.searchParams.set('hubRoom', code);
    return url.toString();
  } catch {
    return `?hubRoom=${code}`;
  }
}

export function readHubRoomCodeFromUrl(): string | null {
  try {
    const url = new URL(window.location.href);
    const raw = url.searchParams.get('hubRoom');
    if (!raw) return null;
    const cleaned = normalizeHubRoomCode(raw);
    return ROOM_CODE_REGEX.test(cleaned) ? cleaned : null;
  } catch {
    return null;
  }
}

export function clearHubRoomCodeFromUrl(): void {
  try {
    const url = new URL(window.location.href);
    if (url.searchParams.has('hubRoom')) {
      url.searchParams.delete('hubRoom');
      window.history.replaceState({}, '', url.toString());
    }
  } catch {
    // Ignore history error
  }
}

function sanitizeHubPlayers(players: HubPlayer[], maxLen: number): HubPlayer[] {
  return players.slice(0, maxLen).map((p, idx) => ({
    id: clampStr(String(p.id || `hp-${idx}`), 64, `hp-${idx}`),
    profileId: clampStr(String(p.profileId || `local-${idx}`), 64, `local-${idx}`),
    name: clampStr(String(p.name || `Player ${idx + 1}`), 30, `Player ${idx + 1}`),
    avatar: clampStr(String(p.avatar || '🦊'), 12, '🦊'),
    score: Math.min(100000, Math.max(0, Math.round(Number(p.score) || 0))),
    isHost: Boolean(p.isHost),
    status:
      p.status === 'away' || p.status === 'disconnected' ? p.status : 'online',
    lastSeenAt: Math.max(0, Math.round(Number(p.lastSeenAt) || Date.now())),
    joinedAt: Math.max(0, Math.round(Number(p.joinedAt) || Date.now())),
  }));
}

function parseHubRoomDoc(
  data: Record<string, unknown>,
  fallbackCode: string
): HubSessionState | null {
  if (!data || typeof data.payload !== 'object' || !data.payload) return null;
  const gameId = String(data.gameId || 'mind_sync') as HubGameId;
  const meta = getHubGameMeta(gameId);
  const category = (data.category || meta.category) as HubCategory;
  const maxMembers = category === 'couples' ? 2 : 8;
  const rawPlayers = Array.isArray(data.players) ? (data.players as HubPlayer[]) : [];
  if (rawPlayers.length === 0) return null;

  const statusRaw = String(data.status || 'lobby');
  const status: HubRoomStatus =
    statusRaw === 'playing' || statusRaw === 'results' || statusRaw === 'closed'
      ? statusRaw
      : 'lobby';

  const createdAt =
    data.createdAt instanceof Timestamp ? data.createdAt.toMillis() : Date.now();

  return {
    roomCode: normalizeHubRoomCode(String(data.roomCode || fallbackCode)),
    hostId: String(data.hostId || ''),
    gameId,
    category,
    playMode: 'online',
    status,
    memberIds: Array.isArray(data.memberIds)
      ? data.memberIds.filter((x): x is string => typeof x === 'string').slice(0, maxMembers)
      : [],
    players: sanitizeHubPlayers(rawPlayers, maxMembers),
    round: Math.max(0, Math.round(Number(data.round) || 0)),
    turnPlayerId: String(data.turnPlayerId || ''),
    payload: (data.payload as Record<string, unknown>) || {},
    rematchCount: Math.max(0, Math.round(Number(data.rematchCount) || 0)),
    clientUpdatedAt: Math.max(0, Math.round(Number(data.clientUpdatedAt) || createdAt)),
    createdAt,
  };
}

export async function createOnlineHubRoom(
  session: HubSessionState
): Promise<string> {
  const code = normalizeHubRoomCode(session.roomCode);
  if (!ROOM_CODE_REGEX.test(code) || !PROFILE_ID_REGEX.test(session.hostId)) {
    throw new Error(`Invalid Gaming Hub room code "${code}" or host profile ID.`);
  }
  const path = `hubRooms/${code}`;
  const maxMembers = session.category === 'couples' ? 2 : 8;

  try {
    await setDoc(doc(db, 'hubRooms', code), {
      roomCode: code,
      hostId: session.hostId,
      gameId: session.gameId,
      category: session.category,
      status: 'lobby',
      memberIds: [session.hostId],
      players: sanitizeHubPlayers(session.players, maxMembers),
      round: 0,
      turnPlayerId: clampStr(session.turnPlayerId, 64, ''),
      payload: stripUndefined(session.payload || {}),
      rematchCount: 0,
      clientUpdatedAt: Math.max(0, Math.round(session.clientUpdatedAt)),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return code;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function joinOnlineHubRoom(params: {
  roomCode: string;
  player: HubPlayer;
}): Promise<{ ok: true; session: HubSessionState } | { ok: false; error: string; status: number }> {
  const code = normalizeHubRoomCode(params.roomCode);
  if (!ROOM_CODE_REGEX.test(code) || !PROFILE_ID_REGEX.test(params.player.profileId)) {
    return { ok: false, error: `Invalid room code "${code}".`, status: 400 };
  }

  const ref = doc(db, 'hubRooms', code);
  try {
    return await runTransaction(db, async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists()) {
        return {
          ok: false as const,
          error: `Gaming Hub room "${code}" wasn’t found. Check the 6-character code or invite link.`,
          status: 404,
        };
      }

      const data = snap.data();
      if (data.status === 'closed') {
        return {
          ok: false as const,
          error: `Room "${code}" has already closed. Ask the host to open a new room.`,
          status: 410,
        };
      }

      const parsed = parseHubRoomDoc(data, code);
      if (!parsed) {
        return { ok: false as const, error: `Could not load room "${code}".`, status: 500 };
      }

      const maxMembers = parsed.category === 'couples' ? 2 : 8;
      const nextPlayers = [...parsed.players];
      const existingByProfile = nextPlayers.findIndex(
        (p) => p.profileId === params.player.profileId
      );

      if (existingByProfile !== -1) {
        nextPlayers[existingByProfile] = {
          ...nextPlayers[existingByProfile],
          name: params.player.name,
          avatar: params.player.avatar,
          status: 'online',
          lastSeenAt: Date.now(),
        };
      } else if (nextPlayers.length >= maxMembers) {
        return {
          ok: false as const,
          error: `Room "${code}" is full (${maxMembers}/${maxMembers} players).`,
          status: 409,
        };
      } else {
        nextPlayers.push({
          ...params.player,
          status: 'online',
          lastSeenAt: Date.now(),
        });
      }

      const nextMemberIds = parsed.memberIds.includes(params.player.profileId)
        ? parsed.memberIds.slice(0, maxMembers)
        : [...parsed.memberIds, params.player.profileId].slice(0, maxMembers);

      const sanitizedPlayers = sanitizeHubPlayers(nextPlayers, maxMembers);
      const nextUpdatedAt = Math.max(Date.now(), parsed.clientUpdatedAt + 1);

      tx.update(ref, {
        memberIds: nextMemberIds,
        players: sanitizedPlayers,
        clientUpdatedAt: nextUpdatedAt,
        updatedAt: serverTimestamp(),
      });

      const resolvedLocalPlayer =
        sanitizedPlayers.find((p) => p.profileId === params.player.profileId) ??
        params.player;

      return {
        ok: true as const,
        session: {
          ...parsed,
          roomCode: code,
          memberIds: nextMemberIds,
          players: sanitizedPlayers,
          clientUpdatedAt: nextUpdatedAt,
          turnPlayerId: parsed.turnPlayerId || resolvedLocalPlayer.id,
        },
      };
    });
  } catch (error) {
    console.warn('[Gaming Hub] Join room failed:', error);
    return {
      ok: false,
      error: 'Unable to reach online room right now. Please try again.',
      status: 0,
    };
  }
}

export async function publishOnlineHubRoom(session: HubSessionState): Promise<void> {
  const code = normalizeHubRoomCode(session.roomCode);
  if (!ROOM_CODE_REGEX.test(code)) return;
  const path = `hubRooms/${code}`;
  const maxMembers = session.category === 'couples' ? 2 : 8;

  try {
    await updateDoc(doc(db, 'hubRooms', code), {
      gameId: session.gameId,
      category: session.category,
      status: session.status,
      memberIds: session.memberIds.slice(0, maxMembers),
      players: sanitizeHubPlayers(session.players, maxMembers),
      round: Math.min(500, Math.max(0, Math.round(session.round))),
      turnPlayerId: clampStr(session.turnPlayerId, 64, ''),
      payload: stripUndefined(session.payload || {}),
      rematchCount: Math.min(500, Math.max(0, Math.round(session.rematchCount))),
      clientUpdatedAt: Math.max(0, Math.round(session.clientUpdatedAt)),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export function subscribeOnlineHubRoom(
  roomCode: string,
  onUpdate: (session: HubSessionState) => void,
  onClosed?: () => void,
  onError?: (err: unknown) => void
): Unsubscribe {
  const code = normalizeHubRoomCode(roomCode);
  if (!ROOM_CODE_REGEX.test(code)) {
    onError?.(new Error(`Invalid Gaming Hub room code "${code}"`));
    return () => {};
  }
  const path = `hubRooms/${code}`;
  return onSnapshot(
    doc(db, 'hubRooms', code),
    (snap) => {
      if (!snap.exists()) return;
      const data = snap.data();
      if (data.status === 'closed') {
        onClosed?.();
        return;
      }
      const parsed = parseHubRoomDoc(data, code);
      if (parsed) {
        onUpdate(parsed);
      }
    },
    (error) => {
      if (onError) {
        onError(error);
      } else {
        handleFirestoreError(error, OperationType.GET, path);
      }
    }
  );
}

export async function leaveOnlineHubRoom(params: {
  roomCode: string;
  profileId: string;
  playerId: string;
  closeIfHost?: boolean;
}): Promise<void> {
  const code = normalizeHubRoomCode(params.roomCode);
  if (!ROOM_CODE_REGEX.test(code)) return;
  const ref = doc(db, 'hubRooms', code);

  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists()) return;
      const data = snap.data();
      if (data.status === 'closed') return;

      const maxMembers = data.category === 'couples' ? 2 : 8;
      const rawPlayers: HubPlayer[] = Array.isArray(data.players)
        ? (data.players as HubPlayer[])
        : [];
      const rawMembers: string[] = Array.isArray(data.memberIds)
        ? (data.memberIds as string[])
        : [];

      // During active gameplay, mark player disconnected so scores & turns remain intact;
      // in lobby, remove them cleanly. If everyone leaves, close room.
      const isPlaying = data.status === 'playing';
      let nextPlayers: HubPlayer[];
      let nextMembers: string[];

      if (isPlaying) {
        nextPlayers = rawPlayers.map((p) =>
          p.id === params.playerId || p.profileId === params.profileId
            ? { ...p, status: 'disconnected' as const, lastSeenAt: Date.now() }
            : p
        );
        nextMembers = rawMembers;
        const anyOnline = nextPlayers.some((p) => p.status === 'online');
        if (!anyOnline) {
          tx.update(ref, { status: 'closed', updatedAt: serverTimestamp() });
          return;
        }
      } else {
        nextPlayers = rawPlayers.filter(
          (p) => p.id !== params.playerId && p.profileId !== params.profileId
        );
        nextMembers = rawMembers.filter((m) => m !== params.profileId);
        if (nextPlayers.length === 0 || nextMembers.length === 0) {
          tx.update(ref, { status: 'closed', updatedAt: serverTimestamp() });
          return;
        }
        if (!nextPlayers.some((p) => p.isHost)) {
          nextPlayers[0] = { ...nextPlayers[0], isHost: true };
        }
      }

      tx.update(ref, {
        memberIds: nextMembers.slice(0, maxMembers),
        players: sanitizeHubPlayers(nextPlayers, maxMembers),
        clientUpdatedAt: Math.max(Date.now(), Number(data.clientUpdatedAt || 0) + 1),
        updatedAt: serverTimestamp(),
      });
    });
  } catch {
    // Non-blocking cleanup
  }
}

export async function heartbeatHubPresence(params: {
  roomCode: string;
  playerId: string;
  status: 'online' | 'away';
}): Promise<void> {
  const code = normalizeHubRoomCode(params.roomCode);
  if (!ROOM_CODE_REGEX.test(code)) return;
  const ref = doc(db, 'hubRooms', code);
  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists()) return;
      const data = snap.data();
      if (data.status === 'closed') return;
      const maxMembers = data.category === 'couples' ? 2 : 8;
      const rawPlayers: HubPlayer[] = Array.isArray(data.players)
        ? (data.players as HubPlayer[])
        : [];
      const now = Date.now();
      let changed = false;
      const updatedPlayers = rawPlayers.map((p) => {
        if (p.id === params.playerId) {
          changed = true;
          return { ...p, status: params.status, lastSeenAt: now };
        }
        // Mark players stale > 90s as away
        if (p.status === 'online' && now - (p.lastSeenAt || now) > 90_000) {
          changed = true;
          return { ...p, status: 'away' as const };
        }
        return p;
      });
      if (!changed) return;
      tx.update(ref, {
        players: sanitizeHubPlayers(updatedPlayers, maxMembers),
        clientUpdatedAt: Math.max(now, Number(data.clientUpdatedAt || 0) + 1),
        updatedAt: serverTimestamp(),
      });
    });
  } catch {
    // Best-effort presence update
  }
}

// ==================== ISOLATED GAMING HUB HISTORY (/hubHistories/{profileId}) ====================

export function readCachedHubHistory(profileId: string): HubHistoryRecord {
  const empty: HubHistoryRecord = {
    profileId,
    totalMatches: 0,
    totalWins: 0,
    totalPoints: 0,
    entries: [],
  };
  try {
    const raw = localStorage.getItem(HUB_HISTORY_CACHE_KEY);
    if (!raw) return empty;
    const parsed = JSON.parse(raw) as Partial<HubHistoryRecord>;
    if (parsed.profileId !== profileId) return empty;
    return {
      profileId,
      totalMatches: Math.max(0, Number(parsed.totalMatches) || 0),
      totalWins: Math.max(0, Number(parsed.totalWins) || 0),
      totalPoints: Math.max(0, Number(parsed.totalPoints) || 0),
      entries: Array.isArray(parsed.entries) ? parsed.entries.slice(0, 30) : [],
    };
  } catch {
    return empty;
  }
}

function writeCachedHubHistory(record: HubHistoryRecord): void {
  try {
    localStorage.setItem(HUB_HISTORY_CACHE_KEY, JSON.stringify(record));
  } catch {
    // Ignore
  }
}

export async function loadHubHistory(profileId: string): Promise<HubHistoryRecord> {
  const cached = readCachedHubHistory(profileId);
  if (!PROFILE_ID_REGEX.test(profileId)) return cached;

  try {
    const snap = await getDoc(doc(db, 'hubHistories', profileId));
    if (!snap.exists()) return cached;
    const d = snap.data();
    const record: HubHistoryRecord = {
      profileId,
      totalMatches: Math.max(0, Number(d.totalMatches) || 0),
      totalWins: Math.max(0, Number(d.totalWins) || 0),
      totalPoints: Math.max(0, Number(d.totalPoints) || 0),
      entries: Array.isArray(d.entries) ? (d.entries as HubHistoryEntry[]).slice(0, 30) : [],
    };
    writeCachedHubHistory(record);
    return record;
  } catch {
    return cached;
  }
}

export async function recordHubMatchHistory(
  profileId: string,
  entry: HubHistoryEntry,
  didWin: boolean
): Promise<HubHistoryRecord> {
  const current = readCachedHubHistory(profileId);
  const sanitizedEntry: HubHistoryEntry = {
    id: clampStr(entry.id, 64, `hist-${Date.now()}`),
    gameId: entry.gameId,
    gameTitle: clampStr(entry.gameTitle, 60, 'Game'),
    category: entry.category,
    playMode: entry.playMode === 'online' ? 'online' : 'passplay',
    playerCount: Math.max(1, Math.min(8, Math.round(entry.playerCount))),
    winnerName: clampStr(entry.winnerName, 40, 'Winner'),
    myScore: Math.max(0, Math.min(100000, Math.round(entry.myScore))),
    topScore: Math.max(0, Math.min(100000, Math.round(entry.topScore))),
    completedAt: Math.max(0, Math.round(entry.completedAt || Date.now())),
  };

  // Deduplicate by entry.id
  if (current.entries.some((e) => e.id === sanitizedEntry.id)) {
    return current;
  }

  const nextRecord: HubHistoryRecord = {
    profileId,
    totalMatches: current.totalMatches + 1,
    totalWins: current.totalWins + (didWin ? 1 : 0),
    totalPoints: Math.min(10000000, current.totalPoints + sanitizedEntry.myScore),
    entries: [sanitizedEntry, ...current.entries].slice(0, 30),
  };
  writeCachedHubHistory(nextRecord);

  if (!PROFILE_ID_REGEX.test(profileId)) return nextRecord;

  const ref = doc(db, 'hubHistories', profileId);
  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        profileId,
        totalMatches: nextRecord.totalMatches,
        totalWins: nextRecord.totalWins,
        totalPoints: nextRecord.totalPoints,
        entries: nextRecord.entries,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      const existingData = snap.data();
      const existingEntries = Array.isArray(existingData.entries)
        ? (existingData.entries as HubHistoryEntry[])
        : [];
      if (existingEntries.some((e) => e.id === sanitizedEntry.id)) {
        return nextRecord;
      }
      const merged: HubHistoryRecord = {
        profileId,
        totalMatches: Math.max(Number(existingData.totalMatches) || 0, current.totalMatches) + 1,
        totalWins: Math.max(Number(existingData.totalWins) || 0, current.totalWins) + (didWin ? 1 : 0),
        totalPoints: Math.min(
          10000000,
          Math.max(Number(existingData.totalPoints) || 0, current.totalPoints) + sanitizedEntry.myScore
        ),
        entries: [sanitizedEntry, ...existingEntries].slice(0, 30),
      };
      writeCachedHubHistory(merged);
      await updateDoc(ref, {
        totalMatches: merged.totalMatches,
        totalWins: merged.totalWins,
        totalPoints: merged.totalPoints,
        entries: merged.entries,
        updatedAt: serverTimestamp(),
      });
      return merged;
    }
  } catch (err) {
    console.warn('[Gaming Hub History] Cloud history save failed, kept in local cache:', err);
  }
  return nextRecord;
}
