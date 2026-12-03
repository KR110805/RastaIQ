# RastIQ — Production Engineering Roadmap (`PRODUCTION_ROADMAP.md`)

This roadmap translates [PRODUCTION_AUDIT.md](./PRODUCTION_AUDIT.md) into phased, testable engineering milestones while preserving RastIQ's core principle: **Unknown is not accessible. AI is not verification. A map is not proof of accessibility.**

---

## Phase 0 — Repository Audit (Complete)
- Full inspection of frontend, Express backend, domain engine, Firestore rules, and build configuration.
- Baseline execution of `npm test`, `npm run lint`, `npm run lint:rules`, and `npm run build`.
- Deliverables: `PRODUCTION_AUDIT.md`, `PRODUCTION_ROADMAP.md`.

## Phase 1 — Stabilization
- **Dependencies & Build:**
  - Align `esbuild` and `vite` versions in `package.json` so `npm install` succeeds cleanly without `--legacy-peer-deps`.
  - Add `react-is` (required by `recharts`) and `@types/google.maps` (required by `AccessibilityMapCanvas.tsx`).
  - Move runtime server dependencies (`tsx` or compiled JS output via `esbuild`/`tsc`) so production builds do not rely on `devDependencies`.
- **TypeScript & Config:**
  - Fix all 5 `tsc --noEmit` errors in `src/components/AccessibilityMapCanvas.tsx`.
  - Add startup environment validation and graceful shutdown (`SIGTERM`/`SIGINT`) in `server.ts`.
- **AI Resilience:**
  - Make `GEMINI_MODEL` configurable via env (defaulting to verified `gemini-4-hydrogen`), enforce explicit request timeouts via `AbortSignal` / timeout wrapper, and preserve structured Zod validation.

## Phase 2 — Security & Persistent Storage
- **Authentication & Role Security:**
  - Remove hardcoded personal email (`kshitijpatil1119@gmail.com`) from `src/services/firebase.ts`, `RastIQContext.tsx`, and `firestore.rules`.
  - Add backend Firebase ID token verification middleware (`verifyFirebaseToken`) and role checks (`requireModeratorOrAdmin`) using `firebase-admin`.
  - Provision first admin via secure server-side bootstrap secret (`ADMIN_BOOTSTRAP_SECRET` + CLI/API bootstrap) or Firebase Custom Claims + `/admins/{uid}` record.
- **Firestore Rules Hardening:**
  - Add `lastObservedAt` to `isValidRouteSegment` so segment updates and seeding succeed cleanly.
  - Prevent single-user Sybil verification (deterministic verification doc ID `${reportId}_${uid}` enforced in `firestore.rules` + block report author self-verification).
  - Restrict terminal `resolved` / `verified` / `rejected` report transitions and `routeSegments` status promotions so regular `user` accounts cannot bypass moderation/consensus.
  - Add `abuseReports` collection rules for flagging problematic reports/comments.
- **Persistent Image Storage & Media Security:**
  - Validate real binary file signatures (JPEG, PNG, WebP magic bytes) in addition to MIME/base64 checks.
  - Strip EXIF/metadata segments (e.g., APP1/EXIF/GPS markers in JPEG and metadata chunks in PNG/WebP) before persistence so bystander/reporter GPS metadata is not leaked.
  - Implement a storage adapter supporting **Google Cloud Storage / Firebase Cloud Storage** in production (private bucket + short-lived signed URLs or authenticated `/api/uploads/:filename` proxy) with safe local-disk fallback only in non-production development.
  - Add image deletion endpoint (`DELETE /api/uploads/:filename`) authorized by owner or admin.
- **API Hardening:**
  - Add per-IP/user rate limiting, strict CORS allowlist (`APP_URL` / `CORS_ALLOWED_ORIGINS`), security headers, request timeouts, and structured JSON logging (without leaking secrets or tokens).

## Phase 3 — Core Product Reliability
- **Complete Lifecycle & Parity Between Demo & Live Modes:**
  - Write `observations` records on report creation and resolution in Firestore mode.
  - Update `routeSegments` consistently on verification consensus and resolution in Firestore mode.
  - Enforce one vote per user per report and prevent report creators from confirming their own reports.
  - Restrict final `confirmResolved` resolution confirmation to moderators/admins (preserving non-moderator follow-up photo submission as `awaiting_verification`).
  - Add report/abuse flagging workflow (`reportAbuse`) on `ReportDetailPage`.
  - Add route-level `React.lazy` code splitting in `App.tsx` to shrink the initial bundle.

## Phase 4 — Geospatial Expansion (Incremental & Honest)
- **GPS-to-Segment Spatial Matching:**
  - Implement exact point-to-segment perpendicular projection distance (`pointToSegmentMeters` and `findNearestSegment`) in `src/domain/accessibilityGraph.ts` with a strict max snap radius (e.g., 45m) so GPS reports do not snap to unrelated roads.
  - Wire automatic nearest-segment suggestion in `ScannerPage.tsx`.
- **OpenStreetMap Pedestrian Importer & Validation:**
  - Add a pure, tested OSM Overpass/GeoJSON pedestrian segment importer (`src/domain/osmImporter.ts`) that validates geometry, preserves OpenStreetMap ODbL attribution, maps explicit OSM tags (`footway`, `sidewalk`, `kerb`, `tactile_paving`, `surface`, `width`), and marks imported attributes as **unverified map data** (`accessibilityStatus: 'unknown'` unless field-verified) so unverified OSM data is never assumed accessible.
- **Bounded Route Engine Enhancements:**
  - Handle disconnected graphs and missing/low-confidence routes with explicit "No sufficiently reliable route found" explanations rather than fabricating paths.

## Phase 5 — Deployment, CI/CD & Documentation
- **Containerization & Cloud Run:**
  - Create `Dockerfile` (multi-stage build, non-root user, compiled/bundled production server) and `.dockerignore`.
  - Create `firebase.json`, `storage.rules`, and `firestore.indexes.json`.
  - Create `.github/workflows/ci-cd.yml` running `npm ci`, `tsc --noEmit`, `npm run lint:rules`, `npm test`, `npm run build`, and gated Cloud Run deploy.
- **Complete Documentation Suite:**
  - `ARCHITECTURE.md`, `SECURITY.md`, `DEPLOYMENT.md`, `ENVIRONMENT.md`, `TESTING.md`, `DATA_MIGRATION.md`, and updated `PROJECT.md`.

## Phase 6 — Local-First Verification & Pilot Readiness (Current Status)
- **Completed Locally (Zero Cloud Billing):**
  - Local Firebase Auth & Firestore Emulator wiring (`VITE_USE_FIREBASE_EMULATOR=true`, `npm run emulators:start`) and automated emulator security rules tests (`npm run test:rules`, 3/3 passed).
  - Local image storage adapter tests (magic-byte checks, EXIF stripping, HMAC signed URLs, owner-only deletion) in `npm test` (18/18 passed).
  - Graceful optional Gemini AI fallback banners on `/scanner` and `/reports/:id` when `GEMINI_API_KEY` is absent, plus zero-key OpenStreetMap + Leaflet map/routing verification (`npm run test:e2e`, 2/2 passed with 0 critical/serious Axe WCAG 2.1 A/AA violations).
  - Separate environment templates: [.env.local.example](file:///Users/kshitijrenge/Downloads/rastiq/.env.local.example), [.env.staging.example](file:///Users/kshitijrenge/Downloads/rastiq/.env.staging.example), [.env.production.example](file:///Users/kshitijrenge/Downloads/rastiq/.env.production.example).
- **Current Limitations & External Prerequisites (Deferred Until Authorized Cloud Infrastructure):**
  - **Active Billing Required for Full Stack:** Cloud Run, Cloud Build, Artifact Registry, Secret Manager, and Cloud Storage all require an active GCP billing account (checked local accounts currently report `open: false` billing).
  - **Spark-Plan Frontend Preview Option:** [firebase.json](file:///Users/kshitijrenge/Downloads/rastiq/firebase.json) supports a no-billing static SPA preview via Firebase Hosting (`dist/`) plus Spark Auth/Firestore, but Express `/api/*` endpoints (image uploads, Gemini AI, admin bootstrap) remain unavailable without Cloud Run.
  - Live Gemini API (`gemini-4-hydrogen`) calls and live Firebase Storage rules deployment require a dedicated authorized GCP/Firebase project and credentials.
  - Graph coverage remains limited to the 9 seeded Pune nodes / 12 segments until imported OSM pedestrian data (`src/domain/osmImporter.ts`) is persisted into a live Firestore instance.
  - UI copy is English-only (language preference is persisted per user profile without translated dictionaries yet).
  - Manual VoiceOver/NVDA assistive technology testing is still recommended prior to public pilot launch.
