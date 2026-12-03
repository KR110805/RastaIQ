# RastIQ — Data Migration Guide (`DATA_MIGRATION.md`)

This document describes safe migration steps when upgrading an existing Firestore or local-upload RastIQ deployment to the hardened production schema.

> **Safety Rule:** Never modify or delete existing production data without taking a Cloud Firestore export (`gcloud firestore export`) and backing up existing files first.

---

## 1. Legacy `/api/uploads/:filename` Local Files -> Cloud Storage

### Background
Earlier versions saved uploaded evidence images directly to `./uploads/<filename>` and wrote `imageURL: "/api/uploads/<filename>"` into Firestore `reports` documents.

### Safe Migration Strategy
1. **Back up `./uploads/`** from the legacy host before decommissioning it.
2. **Upload existing files to the GCS bucket** under the `evidence/<filename>` prefix, preserving the exact filename so existing `/api/uploads/<filename>` URLs continue to resolve via the backend proxy:
   ```bash
   gsutil -m cp -n ./uploads/*.jpg ./uploads/*.png ./uploads/*.webp gs://<GCS_BUCKET_NAME>/evidence/
   ```
3. **Do not delete local backups** until you verify all active `reports.imageURL` and `reports.resolutionImageURL` assets return `200 OK` from the Cloud Run `/api/uploads/:filename` proxy while signed in.

---

## 2. Hardcoded Admin Email -> `/admins/{uid}` + Custom Claims

### Background
`firestore.rules` previously relied on a hardcoded email (`kshitijpatil1119@gmail.com`). That bootstrap bypass has been removed.

### Migration Steps
1. Deploy the updated `firestore.rules` and `server.ts`.
2. Ensure the intended initial administrator signs in with a verified email and provisions their record via `POST /api/admin/bootstrap` (using `ADMIN_BOOTSTRAP_SECRET`) or via Firebase Admin SDK (`admins/{uid}` + `{ role: 'admin' }` custom claim).
3. Verify existing moderators/admins have matching documents in `/admins/{uid}` with `{ uid, role, grantedBy, createdAt }`.

---

## 3. Verification Document IDs (`ver_*` -> `${reportId}_${uid}`)

### Background
Updated `firestore.rules` enforce deterministic verification document IDs (`${reportId}_${uid}`) to prevent duplicate votes by a single user.

### Compatibility
- Historical `ver_*` verification documents remain readable for audit trails and UI rendering (`VerificationRecord[]`).
- New votes created after deploying the updated rules and client automatically use `${reportId}_${uid}`.
- `evaluateVerificationOutcome()` deduplicates by `userId` (keeping the latest vote), so legacy duplicate votes from the same user are safely collapsed during consensus evaluation.
