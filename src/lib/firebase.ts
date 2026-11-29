import { initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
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
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import type { ChatMessageItem, GroupMode, UserProfileData } from '../types';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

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
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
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
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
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
const SAFE_ID_REGEX = /^[a-zA-Z0-9_-]+$/;

function clampString(val: string, maxLen: number, fallback: string): string {
  const cleaned = val.trim().slice(0, maxLen);
  return cleaned.length > 0 ? cleaned : fallback;
}

export async function signInWithGoogle(): Promise<User> {
  const credential = await signInWithPopup(auth, googleProvider);
  return credential.user;
}

export async function signOutUser(): Promise<void> {
  await signOut(auth);
}

export async function loadOrCreateUserProfile(
  user: User,
  defaults: { avatar: string; favoriteMode: GroupMode }
): Promise<UserProfileData> {
  const path = `users/${user.uid}`;
  const ref = doc(db, 'users', user.uid);

  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      const data = snap.data();
      return {
        uid: user.uid,
        displayName: String(data.displayName || user.displayName || 'Player').slice(0, 40),
        avatar: String(data.avatar || defaults.avatar).slice(0, 12),
        favoriteMode: data.favoriteMode === 'friends' ? 'friends' : 'couples',
        email: String(data.email || user.email || '').slice(0, 120),
        gamesPlayed: Number(data.gamesPlayed) || 0,
        totalScore: Number(data.totalScore) || 0,
      };
    }

    const displayName = clampString(
      user.displayName || user.email?.split('@')[0] || 'Player',
      40,
      'Player'
    );
    const avatar = clampString(defaults.avatar, 12, '🦊');
    const email = (user.email || '').trim().slice(0, 120);

    await setDoc(ref, {
      uid: user.uid,
      displayName,
      avatar,
      favoriteMode: defaults.favoriteMode,
      email,
      gamesPlayed: 0,
      totalScore: 0,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    return {
      uid: user.uid,
      displayName,
      avatar,
      favoriteMode: defaults.favoriteMode,
      email,
      gamesPlayed: 0,
      totalScore: 0,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function updateUserProfilePreferences(
  uid: string,
  updates: { displayName: string; avatar: string; favoriteMode: GroupMode }
): Promise<void> {
  if (!SAFE_ID_REGEX.test(uid)) return;
  const path = `users/${uid}`;
  try {
    await updateDoc(doc(db, 'users', uid), {
      displayName: clampString(updates.displayName, 40, 'Player'),
      avatar: clampString(updates.avatar, 12, '🦊'),
      favoriteMode: updates.favoriteMode === 'friends' ? 'friends' : 'couples',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function recordUserSessionStats(
  uid: string,
  currentProfile: UserProfileData,
  deltaScore: number
): Promise<UserProfileData> {
  if (!SAFE_ID_REGEX.test(uid) || deltaScore < 0) return currentProfile;
  const path = `users/${uid}`;
  const nextGames = Math.min(100000, currentProfile.gamesPlayed + 1);
  const nextScore = Math.min(10000000, currentProfile.totalScore + Math.max(0, Math.round(deltaScore)));
  try {
    await updateDoc(doc(db, 'users', uid), {
      gamesPlayed: nextGames,
      totalScore: nextScore,
      updatedAt: serverTimestamp(),
    });
    return { ...currentProfile, gamesPlayed: nextGames, totalScore: nextScore };
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function syncCloudRoomMembership(params: {
  roomCode: string;
  mode: GroupMode;
  uid: string;
  displayName: string;
  avatar: string;
}): Promise<string[]> {
  const code = params.roomCode.toUpperCase();
  if (!ROOM_CODE_REGEX.test(code) || !SAFE_ID_REGEX.test(params.uid)) {
    return [params.uid];
  }

  const roomPath = `rooms/${code}`;
  const roomRef = doc(db, 'rooms', code);
  const memberRef = doc(db, 'rooms', code, 'members', params.uid);
  const safeName = clampString(params.displayName, 24, 'Player');
  const safeAvatar = clampString(params.avatar, 12, '🦊');

  try {
    const snap = await getDoc(roomRef);

    if (!snap.exists()) {
      // Atomic room + host member creation
      const batch = writeBatch(db);
      batch.set(roomRef, {
        roomCode: code,
        hostUid: params.uid,
        mode: params.mode,
        status: 'active',
        memberUids: [params.uid],
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      batch.set(memberRef, {
        uid: params.uid,
        roomCode: code,
        displayName: safeName,
        avatar: safeAvatar,
        joinedAt: serverTimestamp(),
      });
      await batch.commit();
      return [params.uid];
    }

    const data = snap.data();
    const existingUids: string[] = Array.isArray(data.memberUids)
      ? data.memberUids.filter((u: unknown): u is string => typeof u === 'string')
      : [];

    if (data.status !== 'active') {
      return existingUids;
    }

    const maxMembers = data.mode === 'couples' ? 2 : 8;
    if (!existingUids.includes(params.uid)) {
      if (existingUids.length >= maxMembers) {
        return existingUids;
      }
      const nextUids = [...existingUids, params.uid];
      const batch = writeBatch(db);
      batch.set(memberRef, {
        uid: params.uid,
        roomCode: code,
        displayName: safeName,
        avatar: safeAvatar,
        joinedAt: serverTimestamp(),
      });
      batch.update(roomRef, {
        memberUids: nextUids,
        updatedAt: serverTimestamp(),
      });
      await batch.commit();
      return nextUids;
    }

    // Already a member: ensure member doc exists
    const memberSnap = await getDoc(memberRef);
    if (!memberSnap.exists()) {
      await setDoc(memberRef, {
        uid: params.uid,
        roomCode: code,
        displayName: safeName,
        avatar: safeAvatar,
        joinedAt: serverTimestamp(),
      });
    }
    return existingUids;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, roomPath);
  }
}

export function subscribeCloudRoomMembers(
  roomCode: string,
  onMembersChange: (memberUids: string[]) => void,
  onError?: (err: unknown) => void
): Unsubscribe {
  const code = roomCode.toUpperCase();
  const roomPath = `rooms/${code}`;
  return onSnapshot(
    doc(db, 'rooms', code),
    (snap) => {
      if (snap.exists()) {
        const data = snap.data();
        const uids = Array.isArray(data.memberUids)
          ? data.memberUids.filter((u: unknown): u is string => typeof u === 'string')
          : [];
        onMembersChange(uids);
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
  currentUid: string,
  onMessages: (messages: ChatMessageItem[]) => void,
  onError?: (err: unknown) => void
): Unsubscribe {
  const code = roomCode.toUpperCase();
  const path = `rooms/${code}/messages`;
  // Uses where('participantUids', 'array-contains', currentUid) without orderBy to avoid composite index requirements
  const q = query(
    collection(db, 'rooms', code, 'messages'),
    where('participantUids', 'array-contains', currentUid),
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
          senderId: String(d.senderUid || ''),
          senderUid: String(d.senderUid || ''),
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
  senderUid: string;
  senderName: string;
  senderAvatar: string;
  text: string;
  kind: 'chat' | 'quick';
  participantUids: string[];
}): Promise<void> {
  const code = params.roomCode.toUpperCase();
  const msgId = params.messageId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64) || `m-${Date.now()}`;
  const path = `rooms/${code}/messages/${msgId}`;

  const uniqueUids = Array.from(new Set([params.senderUid, ...params.participantUids]))
    .filter((u) => SAFE_ID_REGEX.test(u))
    .slice(0, 8);

  const safeText = clampString(params.text, 400, '');
  if (!safeText || !ROOM_CODE_REGEX.test(code)) return;

  try {
    await setDoc(doc(db, 'rooms', code, 'messages', msgId), {
      roomCode: code,
      senderUid: params.senderUid,
      senderName: clampString(params.senderName, 24, 'Player'),
      senderAvatar: clampString(params.senderAvatar, 12, '🦊'),
      text: safeText,
      kind: params.kind === 'quick' ? 'quick' : 'chat',
      participantUids: uniqueUids,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function leaveCloudRoom(params: {
  roomCode: string;
  uid: string;
}): Promise<void> {
  const code = params.roomCode.toUpperCase();
  if (!ROOM_CODE_REGEX.test(code) || !SAFE_ID_REGEX.test(params.uid)) return;
  const roomRef = doc(db, 'rooms', code);
  const memberRef = doc(db, 'rooms', code, 'members', params.uid);

  try {
    const snap = await getDoc(roomRef);
    if (!snap.exists()) return;
    const data = snap.data();
    const uids: string[] = Array.isArray(data.memberUids) ? data.memberUids : [];
    const batch = writeBatch(db);
    batch.delete(memberRef);

    if (data.status === 'active') {
      const remaining = uids.filter((u) => u !== params.uid);
      if (remaining.length === 0 && data.hostUid === params.uid) {
        batch.update(roomRef, { status: 'closed', updatedAt: serverTimestamp() });
      } else if (remaining.length > 0 && remaining.length !== uids.length) {
        batch.update(roomRef, { memberUids: remaining, updatedAt: serverTimestamp() });
      }
    }
    await batch.commit();
  } catch {
    // Non-blocking cleanup on room exit
  }
}
