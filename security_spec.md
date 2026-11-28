# Magic Mind Firestore Security Specification (Phase 0 TDD)

## 1. Data Invariants
1. **PII Isolation**: `/magicians/{magicianId}` contains personal `email`. Only the authenticated owner with `request.auth.uid == magicianId` and `request.auth.token.email_verified == true` may `get`, `create`, or `update` their own profile. Blanket `list` on `/magicians` is permanently denied.
2. **Master Gate Parent Existence**: No `preset`, `customEffect`, or `sessionLog` can be created or updated unless the parent `/magicians/{magicianId}` document exists and `magicianId == request.auth.uid`.
3. **Immutable Ownership & Timestamps**: `uid`, `ownerId`, and `createdAt` can never be mutated after creation. `createdAt` on create and `updatedAt` on create/update must strictly equal `request.time`.
4. **Terminal State Locking**: Once a `SessionLog` document transitions to `status == 'completed'` or `status == 'expired'`, no further updates are permitted.
5. **Strict Schema & Array Bounds**: No shadow fields allowed (`hasOnly`), every string has a strict `.size()` limit, `choices` array is bounded to `<= 12` elements, and all path IDs must match `^[a-zA-Z0-9_\-]+$` with length `<= 128`.

## 2. The "Dirty Dozen" Attack Payloads (Must Return PERMISSION_DENIED)
1. **PII Cross-Read**: User B calls `get` on `/magicians/userA`.
2. **Magician Collection Scrape**: User A calls `list` on `/magicians`.
3. **Unverified Email Write**: Authenticated user with `email_verified: false` creates `/magicians/userA`.
4. **Identity Spoofing on Profile**: User A creates `/magicians/userA` with `uid: "userB"`.
5. **Shadow Field Injection (Ghost Key)**: User A creates a preset with extra field `isAdmin: true`.
6. **Orphaned Subcollection Write**: User A creates `/magicians/userA/presets/p1` when parent `/magicians/userA` does not exist.
7. **Owner Reassignment Update**: User A updates a custom effect changing `ownerId` to `"userB"`.
8. **Timestamp Forgery**: User A creates a preset with client-supplied past timestamp instead of `request.time`.
9. **Array Bomb / Exhaustion**: User A creates a custom effect with 50 choices (`choices.size() > 12`).
10. **ID Poisoning**: User A writes to `/magicians/userA/presets/../../../bad$id!` (invalid characters or >128 bytes).
11. **Terminal State Violation**: User A tries to mutate a `sessionLog` whose `existing().status == 'completed'` back to `'active'`.
12. **Value Poisoning on Update**: User A updates only `name` on a preset (allowed key) but sets `name` to a boolean or 500-char string.
