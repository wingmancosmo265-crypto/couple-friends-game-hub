import { initializeApp } from 'firebase/app';
import {
  collection,
  doc,
  getDoc,
  getDocFromServer,
  getFirestore,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  type Unsubscribe,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import {
  applyStatsDelta,
  EMPTY_ACHIEVEMENT_STATS,
  evaluateAchievements,
  sanitizeAchievementIds,
  type AchievementDefinition,
} from '../data/achievements';
import type {
  AchievementStatsDelta,
  ChatMessageItem,
  GroupMode,
  UserProfileData,
} from '../types';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

// Mandatory startup connectivity check
async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}
testConnection();

// Blueprint-synchronized validators & sanitizers
const ROOM_CODE_REGEX = /^[A-Z0-9]{4,8}$/;
const PROFILE_ID_REGEX = /^[a-zA-Z0-9_-]{24,64}$/;
const SAFE_ID_REGEX = /^[a-zA-Z0-9_-]+$/;

const PROFILE_ID_STORAGE_KEY = 'bondbox_profile_id_v1';
const PROFILE_CACHE_STORAGE_KEY = 'bondbox_profile_cache_v1';

function clampString(val: string, maxLen: number, fallback: string): string {
  const cleaned = val.trim().slice(0, maxLen);
  return cleaned.length > 0 ? cleaned : fallback;
}

export function getOrCreateLocalProfileId(): string {
  try {
    const existing = localStorage.getItem(PROFILE_ID_STORAGE_KEY);
    if (existing && PROFILE_ID_REGEX.test(existing)) {
      return existing;
    }
  } catch {
    // Ignore storage read error
  }

  let randomPart = '';
  try {
    const bytes = new Uint8Array(16);
    crypto.getRandomValues(bytes);
    randomPart = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  } catch {
    randomPart =
      Date.now().toString(36).padStart(10, '0') +
      Math.random().toString(36).slice(2).padEnd(22, 'x').slice(0, 22);
  }

  const generated = `bb_${randomPart}`;
  try {
    localStorage.setItem(PROFILE_ID_STORAGE_KEY, generated);
  } catch {
    // Ignore storage write error
  }
  return generated;
}

export function createDefaultProfile(
  profileId: string,
  favoriteMode: GroupMode = 'couples'
): UserProfileData {
  return {
    profileId,
    displayName: 'Player',
    avatar: favoriteMode === 'couples' ? '🦊' : '⚡',
    favoriteMode,
    ...EMPTY_ACHIEVEMENT_STATS,
    unlockedAchievements: [],
  };
}

export function readCachedProfile(profileId: string): UserProfileData {
  const fallback = createDefaultProfile(profileId);
  try {
    const raw = localStorage.getItem(PROFILE_CACHE_STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<UserProfileData>;
    if (parsed.profileId !== profileId) return fallback;
    const stats = {
      gamesPlayed: Math.max(0, Number(parsed.gamesPlayed) || 0),
      totalScore: Math.max(0, Number(parsed.totalScore) || 0),
      quizzesWon: Math.max(0, Number(parsed.quizzesWon) || 0),
      ticTacToeWins: Math.max(0, Number(parsed.ticTacToeWins) || 0),
      wyrMatches: Math.max(0, Number(parsed.wyrMatches) || 0),
      truthsDaresCompleted: Math.max(0, Number(parsed.truthsDaresCompleted) || 0),
      twoTruthsBluffs: Math.max(0, Number(parsed.twoTruthsBluffs) || 0),
      messagesSent: Math.max(0, Number(parsed.messagesSent) || 0),
    };
    const existingUnlocked = sanitizeAchievementIds(parsed.unlockedAchievements);
    const { unlockedIds } = evaluateAchievements(stats, existingUnlocked);
    return {
      profileId,
      displayName: clampString(String(parsed.displayName || 'Player'), 40, 'Player'),
      avatar: clampString(String(parsed.avatar || '🦊'), 12, '🦊'),
      favoriteMode: parsed.favoriteMode === 'friends' ? 'friends' : 'couples',
      ...stats,
      unlockedAchievements: unlockedIds,
    };
  } catch {
    return fallback;
  }
}

export function writeCachedProfile(profile: UserProfileData): void {
  try {
    localStorage.setItem(PROFILE_CACHE_STORAGE_KEY, JSON.stringify(profile));
  } catch {
    // Ignore storage write error
  }
}

export async function loadOrCreatePlayerProfile(
  profileId: string,
  defaults: { displayName: string; avatar: string; favoriteMode: GroupMode }
): Promise<UserProfileData> {
  if (!PROFILE_ID_REGEX.test(profileId)) {
    return createDefaultProfile(profileId, defaults.favoriteMode);
  }
  const path = `profiles/${profileId}`;
  const ref = doc(db, 'profiles', profileId);

  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      const data = snap.data();
      const baseStats = {
        gamesPlayed: Number(data.gamesPlayed) || 0,
        totalScore: Number(data.totalScore) || 0,
        quizzesWon: Number(data.quizzesWon) || 0,
        ticTacToeWins: Number(data.ticTacToeWins) || 0,
        wyrMatches: Number(data.wyrMatches) || 0,
        truthsDaresCompleted: Number(data.truthsDaresCompleted) || 0,
        twoTruthsBluffs: Number(data.twoTruthsBluffs) || 0,
        messagesSent: Number(data.messagesSent) || 0,
      };
      const existingUnlocked = sanitizeAchievementIds(data.unlockedAchievements);
      const { unlockedIds } = evaluateAchievements(baseStats, existingUnlocked);

      const loaded: UserProfileData = {
        profileId,
        displayName: clampString(String(data.displayName || defaults.displayName), 40, 'Player'),
        avatar: clampString(String(data.avatar || defaults.avatar), 12, '🦊'),
        favoriteMode: data.favoriteMode === 'friends' ? 'friends' : 'couples',
        ...baseStats,
        unlockedAchievements: unlockedIds,
      };
      writeCachedProfile(loaded);
      return loaded;
    }

    const displayName = clampString(defaults.displayName, 40, 'Player');
    const avatar = clampString(defaults.avatar, 12, '🦊');

    await setDoc(ref, {
      profileId,
      displayName,
      avatar,
      favoriteMode: defaults.favoriteMode,
      gamesPlayed: 0,
      totalScore: 0,
      quizzesWon: 0,
      ticTacToeWins: 0,
      wyrMatches: 0,
      truthsDaresCompleted: 0,
      twoTruthsBluffs: 0,
      messagesSent: 0,
      unlockedAchievements: [],
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    const created: UserProfileData = {
      profileId,
      displayName,
      avatar,
      favoriteMode: defaults.favoriteMode,
      ...EMPTY_ACHIEVEMENT_STATS,
      unlockedAchievements: [],
    };
    writeCachedProfile(created);
    return created;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function updatePlayerProfilePreferences(
  profileId: string,
  updates: { displayName: string; avatar: string; favoriteMode: GroupMode }
): Promise<void> {
  if (!PROFILE_ID_REGEX.test(profileId)) return;
  const path = `profiles/${profileId}`;
  try {
    await updateDoc(doc(db, 'profiles', profileId), {
      displayName: clampString(updates.displayName, 40, 'Player'),
      avatar: clampString(updates.avatar, 12, '🦊'),
      favoriteMode: updates.favoriteMode === 'friends' ? 'friends' : 'couples',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function persistAchievementStats(
  profileId: string,
  currentProfile: UserProfileData,
  delta: AchievementStatsDelta
): Promise<{ updatedProfile: UserProfileData; newlyUnlocked: AchievementDefinition[] }> {
  if (!PROFILE_ID_REGEX.test(profileId)) {
    return { updatedProfile: currentProfile, newlyUnlocked: [] };
  }
  const path = `profiles/${profileId}`;
  const nextStats = applyStatsDelta(currentProfile, delta);
  const { unlockedIds, newlyUnlocked } = evaluateAchievements(
    nextStats,
    currentProfile.unlockedAchievements
  );

  const updatedProfile: UserProfileData = {
    ...currentProfile,
    ...nextStats,
    unlockedAchievements: unlockedIds,
  };
  writeCachedProfile(updatedProfile);

  try {
    await updateDoc(doc(db, 'profiles', profileId), {
      gamesPlayed: nextStats.gamesPlayed,
      totalScore: nextStats.totalScore,
      quizzesWon: nextStats.quizzesWon,
      ticTacToeWins: nextStats.ticTacToeWins,
      wyrMatches: nextStats.wyrMatches,
      truthsDaresCompleted: nextStats.truthsDaresCompleted,
      twoTruthsBluffs: nextStats.twoTruthsBluffs,
      messagesSent: nextStats.messagesSent,
      unlockedAchievements: unlockedIds,
      updatedAt: serverTimestamp(),
    });

    return { updatedProfile, newlyUnlocked };
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function syncCloudRoomMembership(params: {
  roomCode: string;
  mode: GroupMode;
  profileId: string;
}): Promise<string[]> {
  const code = params.roomCode.toUpperCase();
  if (!ROOM_CODE_REGEX.test(code) || !PROFILE_ID_REGEX.test(params.profileId)) {
    return [params.profileId];
  }

  const roomPath = `rooms/${code}`;
  const roomRef = doc(db, 'rooms', code);

  try {
    const snap = await getDoc(roomRef);

    if (!snap.exists()) {
      await setDoc(roomRef, {
        roomCode: code,
        hostId: params.profileId,
        mode: params.mode,
        status: 'active',
        memberIds: [params.profileId],
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      return [params.profileId];
    }

    const data = snap.data();
    const existingIds: string[] = Array.isArray(data.memberIds)
      ? data.memberIds.filter((u: unknown): u is string => typeof u === 'string')
      : [];

    if (data.status !== 'active') {
      return existingIds;
    }

    const maxMembers = data.mode === 'couples' ? 2 : 8;
    if (!existingIds.includes(params.profileId) && existingIds.length < maxMembers) {
      const nextIds = [...existingIds, params.profileId];
      await updateDoc(roomRef, {
        memberIds: nextIds,
        updatedAt: serverTimestamp(),
      });
      return nextIds;
    }

    return existingIds;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, roomPath);
  }
}

export function subscribeCloudChat(
  roomCode: string,
  onMessages: (messages: ChatMessageItem[]) => void,
  onError?: (err: unknown) => void
): Unsubscribe {
  const code = roomCode.toUpperCase();
  const path = `rooms/${code}/messages`;
  const q = query(
    collection(db, 'rooms', code, 'messages'),
    where('roomCode', '==', code),
    limit(100)
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const items: ChatMessageItem[] = snapshot.docs.map((docSnap) => {
        const d = docSnap.data();
        const ts = d.createdAt instanceof Timestamp ? d.createdAt.toMillis() : Date.now();
        return {
          id: docSnap.id,
          senderId: String(d.senderId || ''),
          senderName: String(d.senderName || 'Player'),
          senderAvatar: String(d.senderAvatar || '🦊'),
          text: String(d.text || ''),
          kind: d.kind === 'quick' ? 'quick' : 'chat',
          createdAt: ts,
          source: 'cloud',
        };
      });
      items.sort((a, b) => a.createdAt - b.createdAt);
      onMessages(items);
    },
    (error) => {
      if (onError) {
        onError(error);
      } else {
        handleFirestoreError(error, OperationType.LIST, path);
      }
    }
  );
}

export async function sendCloudChatMessage(params: {
  roomCode: string;
  messageId: string;
  senderId: string;
  senderName: string;
  senderAvatar: string;
  text: string;
  kind: 'chat' | 'quick';
}): Promise<void> {
  const code = params.roomCode.toUpperCase();
  const msgId = params.messageId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64) || `m-${Date.now()}`;
  const path = `rooms/${code}/messages/${msgId}`;

  const safeSenderId = params.senderId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64);
  const safeText = clampString(params.text, 400, '');
  if (!safeText || !ROOM_CODE_REGEX.test(code) || !SAFE_ID_REGEX.test(safeSenderId)) return;

  try {
    await setDoc(doc(db, 'rooms', code, 'messages', msgId), {
      roomCode: code,
      senderId: safeSenderId,
      senderName: clampString(params.senderName, 24, 'Player'),
      senderAvatar: clampString(params.senderAvatar, 12, '🦊'),
      text: safeText,
      kind: params.kind === 'quick' ? 'quick' : 'chat',
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function leaveCloudRoom(params: {
  roomCode: string;
  profileId: string;
}): Promise<void> {
  const code = params.roomCode.toUpperCase();
  if (!ROOM_CODE_REGEX.test(code) || !PROFILE_ID_REGEX.test(params.profileId)) return;
  const roomRef = doc(db, 'rooms', code);

  try {
    const snap = await getDoc(roomRef);
    if (!snap.exists()) return;
    const data = snap.data();
    const ids: string[] = Array.isArray(data.memberIds) ? data.memberIds : [];
    if (data.status !== 'active') return;

    const remaining = ids.filter((u) => u !== params.profileId);
    if (remaining.length === 0) {
      await updateDoc(roomRef, { status: 'closed', updatedAt: serverTimestamp() });
    } else if (remaining.length !== ids.length) {
      await updateDoc(roomRef, { memberIds: remaining, updatedAt: serverTimestamp() });
    }
  } catch {
    // Non-blocking cleanup on room exit
  }
}
