# Security Specification — MLN Phase 5 Wellpads Monitoring

## 1. Data Invariants
- `/wellPads/{wellPadId}` and its public operational subcollections (`activities`, `logs`, `costs`, `milestones`, `audit`) are publicly readable with bounded list limits (`50`, `100`, `200`, `200`, `50`, `100`) so stakeholders can inspect dashboards without signing in.
- Every well pad belongs to one owner (`ownerId`), immutable after creation.
- **Tier 1 (Owner)** has full write access when open, can reopen completed pads, delete pads (cascade-deleting subcollections), and manage `/wellPads/{wellPadId}/editors/{editorKey}`.
- **Tier 2 (Approved Editor)** is granted via a PII-isolated document under `/wellPads/{wellPadId}/editors/{editorKey}` keyed by `email.lower().replace('[^a-z0-9]', '_')`. Verified editors can update pad parameters (except `status` and `ownerId`), edit daily progress maps, add/edit/delete WBS activities, manage daily log remarks (with optional `category` and `lostHours`), manage actual spend entries, manage milestones, and append audit entries while the pad is not `completed`.
- Daily logs, cost entries, milestones, and audit entries never store email addresses (only optional display names and immutable UIDs).
- Audit entries are strictly append-only (`allow update: if false;`, delete only by owner during pad cascade delete).
- Editors cannot list or read other editors' email addresses, cannot change `status` or `ownerId`, cannot reopen completed pads, and cannot delete the pad.
- Removing an editor document immediately revokes access on the next Firestore request.
- All timestamps (`createdAt`, `updatedAt`) must equal server `request.time`.
- Document IDs must match `^[a-zA-Z0-9_\-]+$` and be at most 128 characters.

## 2. Attack Payloads (All Must Return PERMISSION_DENIED)
1. **Unauthenticated write** to `/wellPads/wp_1`, `/editors`, `/logs`, `/costs`, `/milestones`, or `/audit`.
2. **Identity spoofing**: Creating a pad with spoofed `ownerId`, or a log/cost/audit entry with spoofed `authorUid`/`actorUid`.
3. **Unverified email write**: Any write or editor grant check with `request.auth.token.email_verified == false`.
4. **Shadow field injection**: Creating any document with extra unexpected fields.
5. **Editor list enumeration**: Non-owner attempting to `list` `/wellPads/wp_1/editors`.
6. **Cross-user editor email read**: Verified user A attempting to `get` `/wellPads/wp_1/editors/<user_b_key>`.
7. **Privilege escalation by editor**: Approved editor attempting to add/remove editors, delete the pad, change `ownerId`, or modify `status`.
8. **Audit tampering**: Any user attempting to `update` an `/audit` entry, or an editor attempting to delete an `/audit` entry.
9. **Completed pad mutation by editor**: Approved editor updating a completed pad or any of its subcollections.
10. **Mismatched editor key**: Owner creating `/editors/wrong_key` whose `email` does not normalize to `wrong_key`.
11. **Value poisoning / oversized string**: `remark` > 1500 chars, `lostHours: 99`, `amountUsd: -500`, `summary` > 240 chars.
12. **ID poisoning**: Creating documents with IDs > 128 chars or containing disallowed characters.
