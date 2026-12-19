# Security Specification — RigPad Controls

## 1. Data Invariants
- Every `/wellPads/{wellPadId}` document belongs to exactly one authenticated, email-verified user (`ownerId == request.auth.uid`).
- Every `/wellPads/{wellPadId}/activities/{activityId}` document references an existing (or atomically batch-created via `getAfter`) parent `/wellPads/{wellPadId}` owned by the same `request.auth.uid`.
- `ownerId`, `wellPadId`, and `createdAt` are strictly immutable after creation.
- All timestamps (`createdAt`, `updatedAt`) must equal server `request.time`.
- Document IDs must match `^[a-zA-Z0-9_\-]+$` and be at most 128 characters.
- No PII (email, phone, address) is stored in any Firestore document.
- Progress percentages are bounded between `0` and `100`; `durationDays` between `1` and `365`; `wellCount` between `1` and `50`; `planDays`/`actualDays` maps bounded to at most `366` keys.
- All updates use strict `affectedKeys().hasOnly(...)` action branches wrapped by the entity validation helper.
- Once a well pad reaches `status == 'completed'`, metadata/schedule updates are locked except explicitly reopening via the `reopen` action branch? To keep terminal state locking strict, no further activity edits or schedule updates are allowed once `status == 'completed'` unless the user explicitly transitions `status` back to `'active'` via the status transition action.

## 2. Dirty Dozen Attack Payloads (All Must Return PERMISSION_DENIED)
1. **Unauthenticated read/write** to `/wellPads/wp_1`.
2. **Identity spoofing**: Creating `/wellPads/wp_spoof` with `ownerId: "victim_uid"`.
3. **Unverified email write**: Creating `/wellPads/wp_unv` with `request.auth.token.email_verified == false`.
4. **Shadow field injection on create**: Creating `/wellPads/wp_shadow` with an extra key `isAdmin: true`.
5. **Shadow field injection on update**: Updating `/wellPads/wp_1` with `{ name: "Pad X", role: "admin" }`.
6. **Cross-tenant list query**: Listing `/wellPads` without `where('ownerId', '==', uid)`.
7. **Cross-tenant activity creation**: Creating `/wellPads/victim_pad/activities/act_1` under another user's well pad.
8. **Orphaned activity creation**: Creating `/wellPads/nonexistent_pad/activities/act_1`.
9. **Immutable owner tampering**: Updating `/wellPads/wp_1` to change `ownerId` or `createdAt`.
10. **Client-forged timestamp**: Creating `/wellPads/wp_time` with `createdAt: Timestamp(2020-01-01)`.
11. **Value poisoning / oversized string**: Updating `/wellPads/wp_1` with `name` of 200 characters or `actualProgressPct: 999`.
12. **ID poisoning**: Creating `/wellPads/<150-char-junk-id>` or invalid characters.
