# Security Specification — Burn Noticer Gov (Firestore)

## 1. Data Invariants
1. **Default-Deny Catch-All**: Any path not explicitly matched under `/databases/{database}/documents` is denied for reads and writes.
2. **Verified Identity**: All write operations require `request.auth != null && request.auth.token.email_verified == true`.
3. **Strict Owner Isolation**: All workspace data (`users/{userId}`, `private`, `agencyPartners`, `agencyBurnNotices`, `receipts`, `directives`) belongs strictly to `{userId}`. Every document stores `ownerId` (or `uid`) equal to `{userId}` and `request.auth.uid`.
4. **PII Isolation**: User email addresses are stored strictly in `/users/{userId}/private/info`, readable and writable only by the verified owner (`isOwner(userId)`) or verified bootstrapped admin (`isAdmin()`).
5. **Master Gate Relational Sync**: Every receipt under `/users/{userId}/agencyBurnNotices/{noticeId}/receipts/{agencyId}` verifies its parent notice exists via `exists(...)` on create and inherits ownership from `{userId}`.
6. **Immutable Metadata & Server Timestamps**: `ownerId`, `uid`, `id`, and `createdAt` cannot be modified on update; `createdAt` on create and `updatedAt` on create/update must equal `request.time`.
7. **Terminal State Locking**: Once an `AgencyBurnNotice` reaches `status == 'RETIRED'`, non-admin clients cannot update it.
8. **No Shadow Fields**: Every create enforces `keys().hasAll(...) && keys().hasOnly(...)`. Every update enforces `isValid[Entity](incoming())` AND `incoming().diff(existing()).affectedKeys().hasOnly(...)`.
9. **Path Hardening & Size Limits**: Every document ID matches `^[a-zA-Z0-9_\-]+$` with length `<= 128`. Every string field has an explicit `.size()` cap matching `firebase-blueprint.json`.

## 2. The "Dirty Dozen" Attack Payloads (All Must Be Denied)
1. **Unauthenticated read** of `/users/alice/agencyPartners/ag-tx-dps`.
2. **Cross-tenant read** of `/users/alice/private/info` by authenticated user `bob`.
3. **Email spoofing**: Unverified user (`email_verified: false`) presenting `email: "jonwilliambrammer1@gmail.com"` attempting admin access.
4. **Privilege escalation**: User creating `/users/alice` with `role: "admin"` (outside `['member', 'operator']`).
5. **Shadow / Ghost field injection** on create: adding `isVerified: true` to `/users/alice/agencyPartners/ag-1`.
6. **Shadow update** on existing `AgencyPartner`: updating `notes` alongside unexpected `ownerId: "bob"`.
7. **Identity spoofing on create**: `bob` writing `/users/alice/directives/d1` with `ownerId: "bob"` or `ownerId: "alice"`.
8. **Client timestamp forgery**: creating `AgencyBurnNotice` with `createdAt: "2020-01-01T00:00:00Z"` instead of `request.time`.
9. **ID poisoning**: creating `/users/alice/agencyPartners/${'a'.repeat(200)}` or ID containing spaces/slashes.
10. **Value poisoning**: updating `AgencyBurnNotice.title` with a 5,000-character string or non-string boolean.
11. **Terminal state bypass**: non-admin updating a `RETIRED` `AgencyBurnNotice` back to `ACTIVE`.
12. **Orphaned receipt**: creating `/users/alice/agencyBurnNotices/missing-id/receipts/ag-1` when the parent notice document does not exist.
