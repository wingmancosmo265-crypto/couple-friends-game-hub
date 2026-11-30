# BondBox Firestore Security Specification

## Data Invariants

1. **Private User Profile Isolation**: A document at `/users/{userId}` can ONLY be created, read, updated, or deleted by the verified authenticated user whose `request.auth.uid == userId`. No `list` queries are permitted on `/users`.
2. **Room Integrity & Bounded Membership**: A `/rooms/{roomCode}` document must use an uppercase alphanumeric code (`^[A-Z0-9]{4,8}$`), start with `status == 'active'`, `hostUid == request.auth.uid`, and `memberUids == [request.auth.uid]`. Once `status == 'closed'`, the room is terminally locked against all further updates.
3. **Atomic Room Membership**: Joining `/rooms/{roomCode}` requires creating `/rooms/{roomCode}/members/{request.auth.uid}` and adding ONLY `request.auth.uid` to `/rooms/{roomCode}.memberUids` atomically in the same batch (`existsAfter` / `getAfter`), keeping `memberUids.size() <= 8` (and `<= 2` in couples mode).
4. **Master Gate Chat Security**: Creating a chat message at `/rooms/{roomCode}/messages/{messageId}` requires the parent `/rooms/{roomCode}` to exist with `status == 'active'`, requires the author to hold an active membership doc at `/rooms/{roomCode}/members/{request.auth.uid}`, and requires `senderUid == request.auth.uid` with `createdAt == request.time`.
5. **Zero-Trust Chat List Queries**: Listing `/rooms/{roomCode}/messages` enforces `request.auth.uid in resource.data.participantUids` directly against `resource.data` without `get()` or `exists()` lookups.
6. **Strict Immutability & Server Timestamps**: `uid`, `hostUid`, `roomCode`, `senderUid`, `createdAt`, and `joinedAt` are immutable after creation; timestamps must equal `request.time`.

## The "Dirty Dozen" Adversarial Payloads (Must All Return `PERMISSION_DENIED`)

1. **Shadow Field Injection on User Profile**: Creating `/users/alice` with an extra `"isAdmin": true` ghost field.
2. **Cross-User PII Read**: User `bob` attempting `get('/users/alice')` to read Alice's email.
3. **User Collection Scraping**: User `alice` attempting `list('/users')`.
4. **Unverified Email Write**: Authenticated user with `email_verified: false` attempting to create `/users/unverified`.
5. **Identity Spoofing on Chat Message**: User `bob` creating `/rooms/FUN482/messages/m1` with `senderUid: "alice"`.
6. **Non-Member Chat Injection**: User `eve` (not in `/rooms/FUN482/members`) creating a message in `/rooms/FUN482/messages/m2`.
7. **Orphaned Member Creation (Atomicity Bypass)**: User `bob` creating `/rooms/FUN482/members/bob` without atomically updating `/rooms/FUN482.memberUids`.
8. **Room Hijack / Host Spoofing**: User `bob` updating `/rooms/FUN482` to change `hostUid` to `"bob"`.
9. **Terminal State Mutation**: Host `alice` attempting to reopen `/rooms/FUN482` after `status` is `'closed'`.
10. **Client-Forged Timestamp**: User `alice` creating a message with a backdated client timestamp instead of `serverTimestamp()`.
11. **Oversized Payload / ID Poisoning**: User `alice` creating a message with a 1,500-character text or invalid path ID containing spaces/symbols.
12. **Unscoped Chat List Query**: User `eve` attempting `list('/rooms/FUN482/messages')` without being included in `participantUids`.

## Gaming Hub Isolated Collection Invariants (`/hubRooms/{roomCode}` & `/hubHistories/{profileId}`)

7. **Isolated Gaming Hub Rooms**: `/hubRooms/{roomCode}` is non-enumerable (`allow list: if false`), requires uppercase alphanumeric room codes (`^[A-Z0-9]{4,8}$`), strictly validates `gameId` against the 26-game allowlist, enforces bounded `memberIds` and `players` lists (`<= 2` for Couples games, `<= 8` for Friends/Everyone/Special), enforces `createdAt == request.time` and `updatedAt == request.time`, locks `roomCode`, `hostId`, and `createdAt` as immutable, and terminally locks `status == 'closed'`.
8. **Isolated Gaming Hub History**: `/hubHistories/{profileId}` is non-enumerable (`allow list: if false`), keyed by high-entropy `profileId`, enforces monotonic `totalMatches`, `totalWins`, and `totalPoints`, and bounds `entries` to at most 30 recent match summaries.

## Authenticated Google Account Collection (`/users/{userId}`)

9. **Strict Owner-Only PII Isolation**: `/users/{userId}` requires `request.auth != null && request.auth.uid == userId` for `get`, denies `list` and `delete`, requires `request.auth.token.email_verified == true` for `create` and `update`, enforces `uid == userId == request.auth.uid` and exact `hasAll`/`hasOnly` keys (`uid`, `displayName`, `email`, `photoURL`, `lastLoginAt`, `createdAt`, `updatedAt`), locks `uid` and `createdAt` as immutable, and mandates `request.time` for `createdAt`, `updatedAt`, and `lastLoginAt`.
