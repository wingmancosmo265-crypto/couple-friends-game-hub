import { initializeApp } from 'firebase/app';
import {
  browserLocalPersistence,
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  setPersistence,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  getDocFromServer,
  getFirestore,
  limit,
  onSnapshot,
  query,
  runTransaction,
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
  AuthUserSummary,
  ChatMessageItem,
  ConnectionMode,
  FloatingReaction,
  GameId,
  GroupMode,
  Player,
  RoomState,
  UserProfileData,
} from '../types';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);

// Persist Google sign-in sessions reliably across browser refreshes
setPersistence(auth, browserLocalPersistence).catch(() => {
  // Fallback to default persistence if browser storage is restricted
});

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
  authInfo: {
    userId: string | undefined;
    email: string | null | undefined;
    emailVerified: boolean | undefined;
    isAnonymous: boolean | undefined;
    tenantId: string | null | undefined;
    providerInfo: {
      providerId: string;
      displayName: string | null;
      email: string | null;
      photoUrl: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData.map((provider) => ({
          providerId: provider.providerId,
          displayName: provider.displayName,
          email: provider.email,
          photoUrl: provider.photoURL,
        })) || [],
    },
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
const PROFILE_ID_REGEX = /^[a-zA-Z0-9_-]{20,64}$/;
const SAFE_ID_REGEX = /^[a-zA-Z0-9_-]+$/;

const PROFILE_ID_STORAGE_KEY = 'bondbox_profile_id_v1';
const PROFILE_CACHE_STORAGE_KEY = 'bondbox_profile_cache_v1';

function normalizeRoomCode(roomCode: string): string {
  return roomCode.trim().toUpperCase();
}

function clampString(val: string, maxLen: number, fallback: string): string {
  const cleaned = val.trim().slice(0, maxLen);
  return cleaned.length > 0 ? cleaned : fallback;
}

function stripUndefined<T>(value: T): T {
  if (value === null || typeof value !== 'object') {
    return value;
  }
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

function sanitizePlayersForCloud(players: Player[], maxLen: number): Player[] {
  return players.slice(0, maxLen).map((p, idx) => ({
    id: clampString(String(p.id || `p-${idx}`), 64, `p-${idx}`),
    name: clampString(String(p.name || `Player ${idx + 1}`), 30, `Player ${idx + 1}`),
    avatar: clampString(String(p.avatar || '🦊'), 12, '🦊'),
    score: Math.max(0, Math.round(Number(p.score) || 0)),
    isHost: Boolean(p.isHost),
    joinedAt: Math.max(0, Math.round(Number(p.joinedAt) || Date.now())),
  }));
}

function sanitizeReactionForCloud(reaction: FloatingReaction | null): FloatingReaction | null {
  if (!reaction) return null;
  return {
    id: clampString(String(reaction.id || `rx-${Date.now()}`), 64, `rx-${Date.now()}`),
    emoji: clampString(String(reaction.emoji || '🎉'), 12, '🎉'),
    senderName: clampString(String(reaction.senderName || 'Player'), 30, 'Player'),
    x: Number.isFinite(reaction.x) ? reaction.x : 50,
    driftX: Number.isFinite(reaction.driftX) ? reaction.driftX : 0,
    createdAt: Math.max(0, Math.round(Number(reaction.createdAt) || Date.now())),
  };
}

function parseCloudRoomDoc(
  data: Record<string, unknown>,
  fallbackCode: string
): { state: RoomState; lastReaction: FloatingReaction | null } | null {
  if (!data || typeof data.gameState !== 'object' || !data.gameState) return null;
  const gs = data.gameState as Record<string, unknown>;
  if (!gs.quiz || !gs.tictactoe || !gs.wyr || !gs.tod || !gs.twotruths) return null;

  const mode: GroupMode = data.mode === 'friends' ? 'friends' : 'couples';
  const connRaw = data.connectionMode;
  const connectionMode: ConnectionMode =
    connRaw === 'passplay' || connRaw === 'local' || connRaw === 'webrtc' ? connRaw : 'webrtc';
  const gameRaw = data.activeGame;
  const activeGame: GameId =
    gameRaw === 'hub' ||
    gameRaw === 'quiz' ||
    gameRaw === 'tictactoe' ||
    gameRaw === 'wyr' ||
    gameRaw === 'tod' ||
    gameRaw === 'twotruths'
      ? gameRaw
      : 'hub';

  const rawPlayers = Array.isArray(data.players) ? (data.players as Player[]) : [];
  if (rawPlayers.length === 0) return null;

  const createdAt =
    data.createdAt instanceof Timestamp ? data.createdAt.toMillis() : Date.now();
  const updatedAt = Math.max(
    0,
    Math.round(Number(data.clientUpdatedAt) || createdAt)
  );

  const state: RoomState = {
    roomCode: normalizeRoomCode(String(data.roomCode || fallbackCode)),
    mode,
    connectionMode,
    activeGame,
    players: sanitizePlayersForCloud(rawPlayers, mode === 'couples' ? 2 : 8),
    chatMessages: [],
    compatibilityScore: Math.max(0, Math.min(100, Math.round(Number(data.compatibilityScore) || 84))),
    compatibilitySamples: Math.max(0, Math.round(Number(data.compatibilitySamples) || 0)),
    createdAt,
    updatedAt,
    quiz: gs.quiz as RoomState['quiz'],
    tictactoe: gs.tictactoe as RoomState['tictactoe'],
    wyr: gs.wyr as RoomState['wyr'],
    tod: gs.tod as RoomState['tod'],
    twotruths: gs.twotruths as RoomState['twotruths'],
  };

  const rawRx = data.lastReaction as FloatingReaction | null | undefined;
  const lastReaction = rawRx && typeof rawRx === 'object' ? sanitizeReactionForCloud(rawRx) : null;

  return { state, lastReaction };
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

// ==================== FIREBASE AUTHENTICATION (GOOGLE SIGN-IN) ====================

export function toAuthUserSummary(user: User): AuthUserSummary {
  const fallbackName = user.email ? user.email.split('@')[0] : 'Player';
  return {
    uid: user.uid,
    displayName: clampString(user.displayName || fallbackName, 60, 'Player'),
    email: clampString(user.email || '', 120, ''),
    photoURL: (user.photoURL || '').trim().slice(0, 500),
    emailVerified: Boolean(user.emailVerified),
  };
}

export function mapAuthErrorMessage(error: unknown): string {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: unknown }).code || '')
      : '';
  switch (code) {
    case 'auth/popup-blocked':
      return 'Your browser blocked the Google sign-in popup. Please allow popups for this site and try again.';
    case 'auth/popup-closed-by-user':
      return 'Sign-in was canceled before completion. Click Continue with Google to try again.';
    case 'auth/cancelled-popup-request':
      return 'Another sign-in window is already open. Please finish signing in there or try again.';
    case 'auth/unauthorized-domain':
      return 'This domain is not authorized for Google Sign-In yet. Please open the app from its hosted URL.';
    case 'auth/network-request-failed':
      return 'Network error while connecting to Google Sign-In. Check your internet connection and retry.';
    case 'auth/account-exists-with-different-credential':
      return 'An account already exists with this email using a different sign-in method.';
    default:
      return error instanceof Error && error.message
        ? error.message
        : 'Unable to sign in right now. Please try again.';
  }
}

export async function syncAuthenticatedUserDoc(user: User): Promise<void> {
  if (!user.uid || !user.email || !user.emailVerified) return;
  const path = `users/${user.uid}`;
  const ref = doc(db, 'users', user.uid);
  const summary = toAuthUserSummary(user);

  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      await updateDoc(ref, {
        displayName: summary.displayName,
        email: summary.email,
        photoURL: summary.photoURL,
        lastLoginAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        uid: user.uid,
        displayName: summary.displayName,
        email: summary.email,
        photoURL: summary.photoURL,
        lastLoginAt: serverTimestamp(),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    console.warn(`[BondBox Auth] Could not sync ${path} account doc:`, error);
  }
}

export async function signInWithGoogle(): Promise<AuthUserSummary> {
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  const credential = await signInWithPopup(auth, provider);
  const user = credential.user;
  await syncAuthenticatedUserDoc(user);
  return toAuthUserSummary(user);
}

export async function signOutUser(): Promise<void> {
  await signOut(auth);
}

export function subscribeAuthState(
  callback: (user: AuthUserSummary | null) => void
): Unsubscribe {
  return onAuthStateChanged(auth, (firebaseUser) => {
    if (!firebaseUser) {
      callback(null);
      return;
    }
    syncAuthenticatedUserDoc(firebaseUser).catch(() => {});
    callback(toAuthUserSummary(firebaseUser));
  });
}

export async function loadAndSyncAuthPlayerProfile(
  authUser: AuthUserSummary,
  guestProfile: UserProfileData
): Promise<UserProfileData> {
  const preferredName = clampString(
    authUser.displayName || guestProfile.displayName || 'Player',
    40,
    'Player'
  );
  const loaded = await loadOrCreatePlayerProfile(authUser.uid, {
    displayName: preferredName,
    avatar: guestProfile.avatar || '🦊',
    favoriteMode: guestProfile.favoriteMode || 'couples',
  });

  // Carry over any higher guest stats/achievements monotonically on sign-in
  const mergedStats = {
    gamesPlayed: Math.max(loaded.gamesPlayed, guestProfile.gamesPlayed),
    totalScore: Math.max(loaded.totalScore, guestProfile.totalScore),
    quizzesWon: Math.max(loaded.quizzesWon, guestProfile.quizzesWon),
    ticTacToeWins: Math.max(loaded.ticTacToeWins, guestProfile.ticTacToeWins),
    wyrMatches: Math.max(loaded.wyrMatches, guestProfile.wyrMatches),
    truthsDaresCompleted: Math.max(
      loaded.truthsDaresCompleted,
      guestProfile.truthsDaresCompleted
    ),
    twoTruthsBluffs: Math.max(loaded.twoTruthsBluffs, guestProfile.twoTruthsBluffs),
    messagesSent: Math.max(loaded.messagesSent, guestProfile.messagesSent),
  };

  const combinedAchievements = sanitizeAchievementIds([
    ...loaded.unlockedAchievements,
    ...guestProfile.unlockedAchievements,
  ]);
  const { unlockedIds } = evaluateAchievements(mergedStats, combinedAchievements);

  const statsImproved =
    mergedStats.gamesPlayed > loaded.gamesPlayed ||
    mergedStats.totalScore > loaded.totalScore ||
    mergedStats.quizzesWon > loaded.quizzesWon ||
    mergedStats.ticTacToeWins > loaded.ticTacToeWins ||
    mergedStats.wyrMatches > loaded.wyrMatches ||
    mergedStats.truthsDaresCompleted > loaded.truthsDaresCompleted ||
    mergedStats.twoTruthsBluffs > loaded.twoTruthsBluffs ||
    mergedStats.messagesSent > loaded.messagesSent ||
    unlockedIds.length > loaded.unlockedAchievements.length;

  let finalDisplayName = loaded.displayName;
  if (finalDisplayName === 'Player' && preferredName !== 'Player') {
    finalDisplayName = preferredName;
    try {
      await updatePlayerProfilePreferences(authUser.uid, {
        displayName: finalDisplayName,
        avatar: loaded.avatar,
        favoriteMode: loaded.favoriteMode,
      });
    } catch {
      // Non-blocking name sync
    }
  }

  if (statsImproved && PROFILE_ID_REGEX.test(authUser.uid)) {
    try {
      await updateDoc(doc(db, 'profiles', authUser.uid), {
        ...mergedStats,
        unlockedAchievements: unlockedIds,
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      console.warn('[BondBox Auth] Could not merge guest stats into account profile:', error);
    }
  }

  const finalProfile: UserProfileData = {
    ...loaded,
    displayName: finalDisplayName,
    ...mergedStats,
    unlockedAchievements: unlockedIds,
  };
  writeCachedProfile(finalProfile);
  return finalProfile;
}

// ==================== CROSS-DEVICE CLOUD ROOM SYNC (FIRESTORE) ====================

async function waitForRoomDocument(
  roomRef: ReturnType<typeof doc>,
  options?: { maxAttempts?: number; retryDelaysMs?: number[]; timeoutMs?: number }
) {
  const maxAttempts = options?.maxAttempts ?? 4;
  const retryDelaysMs = options?.retryDelaysMs ?? [250, 500, 900];
  const timeoutMs = options?.timeoutMs ?? 4000;
  const deadline = Date.now() + timeoutMs;

  const readOnceWithRemainingTimeout = async () => {
    const remaining = Math.max(100, deadline - Date.now());
    const readPromise = getDocFromServer(roomRef).catch(() => getDoc(roomRef));
    let timerId: ReturnType<typeof setTimeout> | undefined;
    try {
      return await Promise.race([
        readPromise,
        new Promise<null>((resolve) => {
          timerId = setTimeout(() => resolve(null), remaining);
        }),
      ]);
    } finally {
      if (timerId !== undefined) clearTimeout(timerId);
    }
  };

  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    const snap = await readOnceWithRemainingTimeout();
    if (snap && snap.exists()) {
      return snap;
    }

    const remaining = deadline - Date.now();
    if (attempt >= maxAttempts - 1 || remaining <= 0) {
      break;
    }

    const delay = Math.min(retryDelaysMs[attempt] ?? 900, remaining);
    await new Promise((resolve) => setTimeout(resolve, delay));
  }

  return null;
}

export async function createCloudRoom(
  room: RoomState,
  hostProfileId: string
): Promise<void> {
  const code = normalizeRoomCode(room.roomCode);
  if (!ROOM_CODE_REGEX.test(code) || !PROFILE_ID_REGEX.test(hostProfileId)) {
    throw new Error(`Invalid room code "${code}" or profile ID.`);
  }

  const path = `rooms/${code}`;
  const roomRef = doc(db, 'rooms', code);
  const maxMembers = room.mode === 'couples' ? 2 : 8;

  try {
    await setDoc(roomRef, {
      roomCode: code,
      hostId: hostProfileId,
      mode: room.mode,
      status: 'active',
      connectionMode: room.connectionMode,
      activeGame: room.activeGame,
      memberIds: [hostProfileId],
      players: sanitizePlayersForCloud(room.players, maxMembers),
      compatibilityScore: Math.max(0, Math.min(100, Math.round(room.compatibilityScore))),
      compatibilitySamples: Math.max(0, Math.round(room.compatibilitySamples)),
      gameState: stripUndefined({
        quiz: room.quiz,
        tictactoe: room.tictactoe,
        wyr: room.wyr,
        tod: room.tod,
        twotruths: room.twotruths,
      }),
      lastReaction: null,
      clientUpdatedAt: Math.max(0, Math.round(room.updatedAt)),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    // Verify full Firestore propagation with exponential backoff starting at 500ms
    // before the host device attaches live listeners or other players join.
    const maxAttempts = 5;
    let delayMs = 500;
    let propagated = false;

    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      try {
        const snap = await getDocFromServer(roomRef).catch(() => getDoc(roomRef));
        if (snap.exists()) {
          const data = snap.data();
          if (data.roomCode === code && data.status === 'active') {
            propagated = true;
            break;
          }
        }
      } catch {
        // Retry until attempts are exhausted
      }

      if (attempt < maxAttempts - 1) {
        await new Promise((resolve) => setTimeout(resolve, delayMs));
        delayMs *= 2;
      }
    }

    if (!propagated) {
      throw new Error(`Timed out waiting for room "${code}" to propagate in Firestore.`);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function joinCloudRoom(params: {
  roomCode: string;
  player: Player;
  profileId: string;
}): Promise<{ ok: true; state: RoomState } | { ok: false; error: string; status: number }> {
  const code = normalizeRoomCode(params.roomCode);
  if (!ROOM_CODE_REGEX.test(code) || !PROFILE_ID_REGEX.test(params.profileId)) {
    return { ok: false, error: `Invalid room code "${code}".`, status: 400 };
  }

  const roomRef = doc(db, 'rooms', code);

  try {
    // Retry briefly with backoff & timeout ceiling to handle Firestore propagation delay
    // if a player enters the room code immediately after the host creates the room.
    const verifiedSnap = await waitForRoomDocument(roomRef, {
      maxAttempts: 4,
      retryDelaysMs: [250, 500, 900],
      timeoutMs: 4000,
    });
    if (!verifiedSnap) {
      return {
        ok: false,
        error: `Room "${code}" wasn’t found. Double-check the 6-character code or ask the host to create a room first.`,
        status: 404,
      };
    }

    return await runTransaction(db, async (tx) => {
      const snap = await tx.get(roomRef);
      if (!snap.exists()) {
        return {
          ok: false as const,
          error: `Room "${code}" wasn’t found. Double-check the 6-character code or ask the host to create a room first.`,
          status: 404,
        };
      }

      const data = snap.data();
      if (data.status !== 'active') {
        return {
          ok: false as const,
          error: `Room "${code}" has already ended. Ask the host to create a new room.`,
          status: 410,
        };
      }

      const parsed = parseCloudRoomDoc(data, code);
      if (!parsed) {
        return {
          ok: false as const,
          error: `Room "${code}" could not be loaded. Ask the host to create a new room.`,
          status: 500,
        };
      }

      const maxMembers = parsed.state.mode === 'couples' ? 2 : 8;
      const nextPlayers = [...parsed.state.players];
      const alreadyIn = nextPlayers.some((p) => p.id === params.player.id);

      if (!alreadyIn) {
        const placeholderIdx = nextPlayers.findIndex(
          (p) => p.id.startsWith('p-local-') && !p.isHost
        );
        if (placeholderIdx !== -1 && parsed.state.connectionMode === 'passplay') {
          nextPlayers.splice(placeholderIdx, 1, params.player);
        } else if (nextPlayers.length >= maxMembers) {
          return {
            ok: false as const,
            error: `Room "${code}" is full (${maxMembers}/${maxMembers} players).`,
            status: 409,
          };
        } else {
          nextPlayers.push(params.player);
        }
      }

      const existingMemberIds: string[] = Array.isArray(data.memberIds)
        ? data.memberIds.filter((u: unknown): u is string => typeof u === 'string')
        : [];
      const nextMemberIds = existingMemberIds.includes(params.profileId)
        ? existingMemberIds.slice(0, maxMembers)
        : [...existingMemberIds, params.profileId].slice(0, maxMembers);

      const nextConn: ConnectionMode =
        parsed.state.connectionMode === 'passplay' ? 'webrtc' : parsed.state.connectionMode;
      const nextUpdatedAt = Math.max(Date.now(), parsed.state.updatedAt + 1);

      const sanitizedPlayers = sanitizePlayersForCloud(nextPlayers, maxMembers);

      tx.update(roomRef, {
        connectionMode: nextConn,
        memberIds: nextMemberIds,
        players: sanitizedPlayers,
        clientUpdatedAt: nextUpdatedAt,
        updatedAt: serverTimestamp(),
      });

      return {
        ok: true as const,
        state: {
          ...parsed.state,
          roomCode: code,
          connectionMode: nextConn,
          players: sanitizedPlayers,
          updatedAt: nextUpdatedAt,
        },
      };
    });
  } catch (error) {
    console.warn('[BondBox Cloud Room] Join lookup failed:', error);
    return {
      ok: false,
      error: 'Could not reach cloud room right now.',
      status: 0,
    };
  }
}

export async function publishCloudRoomState(room: RoomState): Promise<void> {
  const code = normalizeRoomCode(room.roomCode);
  if (!ROOM_CODE_REGEX.test(code)) return;

  const path = `rooms/${code}`;
  const maxMembers = room.mode === 'couples' ? 2 : 8;

  try {
    await updateDoc(doc(db, 'rooms', code), {
      connectionMode: room.connectionMode,
      activeGame: room.activeGame,
      players: sanitizePlayersForCloud(room.players, maxMembers),
      compatibilityScore: Math.max(0, Math.min(100, Math.round(room.compatibilityScore))),
      compatibilitySamples: Math.max(0, Math.round(room.compatibilitySamples)),
      gameState: stripUndefined({
        quiz: room.quiz,
        tictactoe: room.tictactoe,
        wyr: room.wyr,
        tod: room.tod,
        twotruths: room.twotruths,
      }),
      clientUpdatedAt: Math.max(0, Math.round(room.updatedAt)),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function sendCloudReaction(
  roomCode: string,
  reaction: FloatingReaction
): Promise<void> {
  const code = normalizeRoomCode(roomCode);
  if (!ROOM_CODE_REGEX.test(code)) return;
  try {
    await updateDoc(doc(db, 'rooms', code), {
      lastReaction: sanitizeReactionForCloud(reaction),
      updatedAt: serverTimestamp(),
    });
  } catch {
    // Non-blocking for reactions
  }
}

export function subscribeCloudRoom(
  roomCode: string,
  onRoomUpdate: (state: RoomState, lastReaction: FloatingReaction | null) => void,
  onError?: (err: unknown) => void
): Unsubscribe {
  const code = normalizeRoomCode(roomCode);
  if (!ROOM_CODE_REGEX.test(code)) {
    onError?.(new Error(`Invalid room code "${code}"`));
    return () => {};
  }
  const roomPath = `rooms/${code}`;
  return onSnapshot(
    doc(db, 'rooms', code),
    (snap) => {
      if (!snap.exists()) return;
      const data = snap.data();
      if (data.status !== 'active') return;
      const parsed = parseCloudRoomDoc(data, code);
      if (parsed) {
        onRoomUpdate(parsed.state, parsed.lastReaction);
      }
    },
    (error) => {
      if (onError) {
        onError(error);
      } else {
        handleFirestoreError(error, OperationType.GET, roomPath);
      }
    }
  );
}

export function subscribeCloudChat(
  roomCode: string,
  onMessages: (messages: ChatMessageItem[]) => void,
  onError?: (err: unknown) => void
): Unsubscribe {
  const code = normalizeRoomCode(roomCode);
  if (!ROOM_CODE_REGEX.test(code)) {
    onError?.(new Error(`Invalid room code "${code}"`));
    return () => {};
  }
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
  const code = normalizeRoomCode(params.roomCode);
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
  playerId?: string;
}): Promise<void> {
  const code = normalizeRoomCode(params.roomCode);
  if (!ROOM_CODE_REGEX.test(code) || !PROFILE_ID_REGEX.test(params.profileId)) return;
  const roomRef = doc(db, 'rooms', code);

  try {
    const snap = await getDoc(roomRef);
    if (!snap.exists()) return;
    const data = snap.data();
    if (data.status !== 'active') return;

    const maxMembers = data.mode === 'couples' ? 2 : 8;
    const ids: string[] = Array.isArray(data.memberIds) ? data.memberIds : [];
    const remainingIds = ids.filter((u) => u !== params.profileId);

    const players: Player[] = Array.isArray(data.players) ? (data.players as Player[]) : [];
    const remainingPlayers = params.playerId
      ? players.filter((p) => p.id !== params.playerId)
      : players;

    if (remainingPlayers.length === 0 || remainingIds.length === 0) {
      await updateDoc(roomRef, { status: 'closed', updatedAt: serverTimestamp() });
    } else {
      await updateDoc(roomRef, {
        memberIds: remainingIds,
        players: sanitizePlayersForCloud(remainingPlayers, maxMembers),
        clientUpdatedAt: Math.max(Date.now(), Number(data.clientUpdatedAt || 0) + 1),
        updatedAt: serverTimestamp(),
      });
    }
  } catch {
    // Non-blocking cleanup on room exit
  }
}
