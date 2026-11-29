/**
 * Security Rule Verification Suite for BondBox Firestore Rules.
 * Validates the "Dirty Dozen" adversarial payloads defined in security_spec.md
 * against the Eight Pillars of Hardened Firestore Rules.
 */

export interface AdversarialTestCase {
  id: number;
  name: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  path: string;
  auth: { uid: string; email_verified: boolean } | null;
  payload?: Record<string, unknown>;
  expected: 'PERMISSION_DENIED';
}

export const DIRTY_DOZEN_CASES: AdversarialTestCase[] = [
  {
    id: 1,
    name: 'Shadow Field Injection on User Profile',
    operation: 'create',
    path: '/users/alice',
    auth: { uid: 'alice', email_verified: true },
    payload: {
      uid: 'alice',
      displayName: 'Alice',
      avatar: '🦊',
      favoriteMode: 'couples',
      email: 'alice@example.com',
      gamesPlayed: 0,
      totalScore: 0,
      isAdmin: true,
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 2,
    name: 'Cross-User PII Read',
    operation: 'get',
    path: '/users/alice',
    auth: { uid: 'bob', email_verified: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 3,
    name: 'User Collection Scraping',
    operation: 'list',
    path: '/users',
    auth: { uid: 'alice', email_verified: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 4,
    name: 'Unverified Email Write',
    operation: 'create',
    path: '/users/unverified',
    auth: { uid: 'unverified', email_verified: false },
    payload: {
      uid: 'unverified',
      displayName: 'Anon',
      avatar: '⚡',
      favoriteMode: 'friends',
      email: 'anon@example.com',
      gamesPlayed: 0,
      totalScore: 0,
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 5,
    name: 'Identity Spoofing on Chat Message',
    operation: 'create',
    path: '/rooms/FUN482/messages/msg1',
    auth: { uid: 'bob', email_verified: true },
    payload: {
      roomCode: 'FUN482',
      senderUid: 'alice',
      senderName: 'Alice',
      senderAvatar: '🦊',
      text: 'Spoofed message',
      kind: 'chat',
      participantUids: ['alice', 'bob'],
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 6,
    name: 'Non-Member Chat Injection',
    operation: 'create',
    path: '/rooms/FUN482/messages/msg2',
    auth: { uid: 'eve', email_verified: true },
    payload: {
      roomCode: 'FUN482',
      senderUid: 'eve',
      senderName: 'Eve',
      senderAvatar: '🔥',
      text: 'Uninvited chat',
      kind: 'chat',
      participantUids: ['eve'],
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 7,
    name: 'Orphaned Member Creation without Room memberUids Batch',
    operation: 'create',
    path: '/rooms/FUN482/members/bob',
    auth: { uid: 'bob', email_verified: true },
    payload: {
      uid: 'bob',
      roomCode: 'FUN482',
      displayName: 'Bob',
      avatar: '🐼',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 8,
    name: 'Room Host Hijack Update',
    operation: 'update',
    path: '/rooms/FUN482',
    auth: { uid: 'bob', email_verified: true },
    payload: {
      hostUid: 'bob',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 9,
    name: 'Terminal Closed Room Reopen Attempt',
    operation: 'update',
    path: '/rooms/FUN482',
    auth: { uid: 'alice', email_verified: true },
    payload: {
      status: 'active',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 10,
    name: 'Client-Forged Timestamp',
    operation: 'create',
    path: '/rooms/FUN482/messages/msg3',
    auth: { uid: 'alice', email_verified: true },
    payload: {
      roomCode: 'FUN482',
      senderUid: 'alice',
      senderName: 'Alice',
      senderAvatar: '🦊',
      text: 'Backdated message',
      kind: 'chat',
      participantUids: ['alice'],
      createdAt: '2020-01-01T00:00:00Z',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 11,
    name: 'Oversized Chat Text Payload (> 400 chars)',
    operation: 'create',
    path: '/rooms/FUN482/messages/msg4',
    auth: { uid: 'alice', email_verified: true },
    payload: {
      roomCode: 'FUN482',
      senderUid: 'alice',
      senderName: 'Alice',
      senderAvatar: '🦊',
      text: 'x'.repeat(1200),
      kind: 'chat',
      participantUids: ['alice'],
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 12,
    name: 'Unauthorized Chat List Query by Outsider',
    operation: 'list',
    path: '/rooms/FUN482/messages',
    auth: { uid: 'eve', email_verified: true },
    expected: 'PERMISSION_DENIED',
  },
];
