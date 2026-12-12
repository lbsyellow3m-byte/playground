# Firestore Security Specification (`security_spec.md`)

## 1. Data Invariants
1. **Owner-Only PII Isolation**: `/users/{userId}` stores PII (`email`, `address`) and private wallet/inventory state. Only the authenticated owner (`request.auth.uid == userId`) with a verified email (`request.auth.token.email_verified == true`) may read or write their own document. No blanket `list` on `/users` is permitted.
2. **Master Gate on Subcollections**: Every document in `/users/{userId}/friends/{friendDocId}` and `/users/{userId}/transactions/{txId}` requires the parent `/users/{userId}` document to exist (`exists(...)`), `request.auth.uid == userId`, and `ownerId == request.auth.uid`.
3. **Immutable Audit Ledger**: `/users/{userId}/transactions/{txId}` is append-only (`create` allowed by verified owner with strict schema validation; `update` and `delete` are permanently denied).
4. **Non-PII Public Card Split**: `/publicProfiles/{userId}` contains strictly non-PII public fields (`ownerId`, `gameUid`, `nickname`, `gender`, `mbti`, `oneLiner`, `createdAt`, `updatedAt`). Blanket `list` scraping is denied; only direct `get` by authenticated users is permitted.
5. **Temporal & Identity Immutability**: `ownerId` and `createdAt` can never be changed after creation. `createdAt == request.time` on create and `updatedAt == request.time` on create/update.
6. **Bounded Fields & Lists**: Every string field enforces strict `.size()` caps, every ID path variable enforces `isValidId(id)` (`^[a-zA-Z0-9_\-]+$`, max 128 chars), and every list enforces `.size() <= MAX` plus element type validation.

## 2. The "Dirty Dozen" Adversarial Payloads (All Must Return `PERMISSION_DENIED`)
1. **Unauthenticated Read of Private Account**: `get(/users/alice)` with `auth = null`.
2. **Cross-User PII Theft**: `get(/users/alice)` signed in as `bob` (`bob != alice`).
3. **Unverified Email Write Spoofing**: `create(/users/alice)` where `auth.uid = 'alice'` but `auth.token.email_verified = false`.
4. **Identity Spoofing on Create**: `create(/users/alice)` with `ownerId: 'bob'`.
5. **Shadow / Ghost Field Injection (Privilege Escalation)**: `update(/users/alice)` adding undeclared field `isAdmin: true` or `role: 'admin'`.
6. **Immortal Field Mutation**: `update(/users/alice)` modifying `createdAt` or `ownerId`.
7. **Client Forged Timestamp**: `create(/users/alice)` passing a client date instead of `serverTimestamp()` (`request.time`).
8. **ID Poisoning Attack**: `create(/users/../../admin!bad_id)` or a 200-char document ID failing `isValidId()`.
9. **Value / Size Poisoning (Denial of Wallet)**: `update(/users/alice)` setting `nickname` to a 500-char string or `unlocked` to > 160 items or non-string element `[12345]`.
10. **Orphaned Subcollection Write (Master Gate Bypass)**: `create(/users/ghostUser/friends/f1)` when `/users/ghostUser` does not exist.
11. **Ledger Tampering**: `update` or `delete` on `/users/alice/transactions/tx1` by `alice`.
12. **Blanket Collection Scraping**: `list(/users)` or `list(/publicProfiles)` by any signed-in user, or `list(/users/alice/friends)` by `bob`.
