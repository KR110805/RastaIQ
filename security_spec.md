# RastIQ Firestore Security Specification (Phase 0 TDD)

## 1. Data Invariants
1. **PII Isolation**: `/users/{userId}` contains `email` and preferences and is readable/writable ONLY by `request.auth.uid == userId` or verified admins (`isAdmin()`). Public contributor names live in `/publicProfiles/{userId}` with zero email or precise home address fields.
2. **Role Escalation Prevention**: Users can only create `/users/{userId}` with `role == 'user'`. Modifying `role` or writing to `/admins/{userId}` is restricted strictly to `isAdmin()`.
3. **Ownership & Auth Integrity**: Creating a report, verification, comment, or observation requires `request.auth != null && request.auth.token.email_verified == true` and `incoming().userId == request.auth.uid`.
4. **Relational Referential Integrity**: Every `/verifications/{id}`, `/comments/{id}`, `/observations/{id}`, and `/issueHistory/{id}` write verifies via `exists()` that its parent `/reports/{reportId}` exists.
5. **Immutable Audit & Terminal State Locking**: `createdAt`, `id`, and `userId` are immutable on updates. `/issueHistory` is append-only for non-admins. Rejected reports cannot be mutated by non-admins.
6. **Temporal Integrity & Bounded Payloads**: All string and list fields enforce strict `.size()` limits, document IDs match `^[a-zA-Z0-9_\-]+$`, and timestamps equal `request.time`.

## 2. The "Dirty Dozen" Attack Payloads (Expected: PERMISSION_DENIED)
1. **Self-Admin Elevation on Signup**: `create /users/uid1` with `{ role: "admin" }`.
2. **Role Escalation via Profile Update**: `update /users/uid1` changing `role` from `"user"` to `"moderator"`.
3. **Cross-User PII Read**: `get /users/uid2` authenticated as `uid1`.
4. **Unverified Admin Email Spoof**: `update /admins/uid1` where `token.email == "kshitijpatil1119@gmail.com"` but `token.email_verified == false`.
5. **Shadow Field Injection on Report**: `create /reports/rep1` including ghost field `autoApproved: true`.
6. **Identity Spoofing on Report**: `create /reports/rep1` with `userId: "other-uid"`.
7. **ID Poisoning**: `create /reports/<200-char-junk-id!@#>` violating `isValidId()`.
8. **Denial-of-Wallet Oversized String**: `create /comments/c1` with 10,000-character `message`.
9. **Orphan Verification Write**: `create /verifications/v1` referencing nonexistent `reportId: "does_not_exist"`.
10. **Immutable History Tampering**: Non-admin `update /issueHistory/h1` altering `newStatus`.
11. **Terminal State Bypass**: Non-admin `update /reports/repRejected` where `existing().reportStatus == "rejected"`.
12. **Client-Trusted Notification Scraping**: `list /notifications` querying another user's `userId`.
