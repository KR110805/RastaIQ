# RastIQ — Security Architecture & Controls (`SECURITY.md`)

## 1. Threat Model & Key Mitigations

| Risk Area | Mitigation Implemented |
| :--- | :--- |
| **Hardcoded Admin Backdoor** | Removed hardcoded email (`BOOTSTRAPPED_ADMIN_EMAIL`) from client code and `firestore.rules`. Admin/moderator roles resolve strictly from `/admins/{uid}` or Firebase Custom Claims (`role`). Initial admin provisioning uses `POST /api/admin/bootstrap` gated by `ADMIN_BOOTSTRAP_SECRET` (`crypto.timingSafeEqual`) and only succeeds when zero admins exist. |
| **Unauthenticated API Abuse** | `/api/uploads/image`, `/api/uploads/sign`, `DELETE /api/uploads/:filename`, `/api/admin/bootstrap`, and `/api/reports/:reportId/verify` require verified Firebase ID tokens (`verifyFirebaseAuth(true)`). `/api/ai/*` requires Firebase Auth in production (`ALLOW_UNAUTHENTICATED_DEMO_AI` is ignored when `NODE_ENV=production`). |
| **Spoofed / Malicious Uploads** | Server checks both base64 length (< 5 MB) and real binary magic bytes (JPEG/PNG/WebP) in `src/server/imageSecurity.ts`, rejecting HTML/SVG/scripts disguised as images. |
| **Location / Device PII Leakage in Photos** | `sanitizeImageBuffer()` strips JPEG `APP1` (EXIF/XMP/GPS), `APP13` (IPTC), `COM`, PNG `eXIf`/`tEXt`/`zTXt`/`iTXt`/`tIME`, and WebP `EXIF`/`XMP ` chunks before storage or AI analysis. |
| **Unrestricted Public Evidence URLs** | `GET /api/uploads/:filename` requires either a valid Firebase Bearer token or a short-lived HMAC-SHA256 signed query (`?exp=...&sig=...` verified with `timingSafeEqual`). GCS bucket uploads do not grant public ACLs. |
| **Sybil & Self-Verification** | `verifications/{verificationId}` requires deterministic ID `${reportId}_${uid}`, blocking multiple votes per user. Non-moderator authors cannot confirm their own reports (`firestore.rules` + `server.ts` + `RastIQContext.tsx`). `evaluateVerificationOutcome()` also deduplicates by `userId`. |
| **Client-Side Status Tampering** | `firestore.rules` prevents non-moderators from setting `reportStatus` to `verified`, `resolved`, or `rejected`, or setting `routeSegments.accessibilityStatus` to `verified_accessible`. |
| **CORS, Headers, & Rate Limiting** | Strict origin allowlist (`CORS_ALLOWED_ORIGINS` / `APP_URL`), `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Cross-Origin-Resource-Policy: same-site`, HSTS in production, and sliding-window per-user/IP rate limiters (`429` + `Retry-After`). |
| **Secret Exposure in Logs** | `src/server/logger.ts` redacts `authorization`, `apiKey`, `token`, `password`, `secret`, and base64 image payloads before writing structured JSON logs. |

---

## 2. Demo Mode Isolation

- Demo Mode (`isDemoMode`) stores synthetic Pune records in browser `localStorage` (`rastiq_demo_workspace_v1`).
- Switching roles in Demo Mode (`switchDemoRole`) only affects local UI preview state and **never** grants Firebase Auth tokens, custom claims, or Firestore permissions.
- In `NODE_ENV=production`, unauthenticated demo sessions cannot call server-side AI or upload endpoints.

---

## 3. Incident Response & Verification

- **Firestore Rules Static Analysis:** `npm run lint:rules` (`@firebase/eslint-plugin-security-rules`).
- **HTTP Security Integration Tests:** `npm test` verifies `401` auth enforcement, `403` CORS rejection, `400` magic-byte spoof rejection, `429` rate limiting, and `503` graceful AI degradation.
- **Secret Rotation:** Rotate `GEMINI_API_KEY`, `UPLOAD_SIGNING_SECRET`, or `ADMIN_BOOTSTRAP_SECRET` in Google Secret Manager and redeploy Cloud Run revisions. Rotating `UPLOAD_SIGNING_SECRET` immediately invalidates any previously issued signed upload URLs.
