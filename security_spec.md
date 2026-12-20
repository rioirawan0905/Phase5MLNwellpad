# Security Specification — MLN Phase 5 Wellpads Monitoring

## 1. Data Invariants
- `/wellPads/{wellPadId}`, `/wellPads/{wellPadId}/activities/{activityId}`, and `/wellPads/{wellPadId}/logs/{logId}` are publicly readable (bounded by `limit <= 50`, `limit <= 100`, and `limit <= 200` respectively) so stakeholders can inspect dashboards without signing in.
- Every well pad belongs to one owner (`ownerId`), immutable after creation.
- **Tier 1 (Owner)** has full write access when open, can reopen completed pads, delete pads, and manage `/wellPads/{wellPadId}/editors/{editorKey}`.
- **Tier 2 (Approved Editor)** is granted via a PII-isolated document under `/wellPads/{wellPadId}/editors/{editorKey}` keyed by `email.lower().replace('[^a-z0-9]', '_')`. Verified editors can update pad parameters (except `status` and `ownerId`), edit daily progress maps, add/edit/delete WBS activities, and add/edit/delete daily log remarks while the pad is not `completed`.
- Daily logs never store email addresses (only optional `authorName` display label and immutable `authorUid`).
- Editors cannot list or read other editors' email addresses, cannot change `status` or `ownerId`, cannot reopen completed pads, and cannot delete the pad.
- Removing an editor document immediately revokes access on the next Firestore request.
- All timestamps (`createdAt`, `updatedAt`) must equal server `request.time`.
- Document IDs must match `^[a-zA-Z0-9_\-]+$` and be at most 128 characters.

## 2. Attack Payloads (All Must Return PERMISSION_DENIED)
1. **Unauthenticated write** to `/wellPads/wp_1`, `/wellPads/wp_1/editors/foo`, or `/wellPads/wp_1/logs/log_1`.
2. **Identity spoofing**: Creating `/wellPads/wp_spoof` with `ownerId: "victim_uid"` or a daily log with `authorUid: "victim_uid"`.
3. **Unverified email write**: Any write or editor grant check with `request.auth.token.email_verified == false`.
4. **Shadow field injection**: Creating a pad, activity, editor, or daily log with extra unexpected fields.
5. **Editor list enumeration**: Non-owner attempting to `list` `/wellPads/wp_1/editors`.
6. **Cross-user editor email read**: Verified user A attempting to `get` `/wellPads/wp_1/editors/<user_b_key>`.
7. **Privilege escalation by editor**: Approved editor attempting to add/remove editors, delete the pad, change `ownerId`, or modify `status`.
8. **Activity or log owner spoofing by editor**: Approved editor creating an activity or log with their own UID instead of the parent pad's `ownerId`.
9. **Completed pad mutation by editor**: Approved editor updating a completed pad, its activities, or its daily logs.
10. **Mismatched editor key**: Owner creating `/editors/wrong_key` whose `email` does not normalize to `wrong_key`.
11. **Value poisoning / oversized string**: `name` > 80 chars, `email` > 120 chars, `remark` > 1500 chars, `actualProgressPct: 999`.
12. **ID poisoning**: Creating documents with IDs > 128 chars or containing disallowed characters.
