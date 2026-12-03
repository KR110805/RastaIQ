# RastIQ — Production Readiness Audit (`PRODUCTION_AUDIT.md`)

**Audit Date:** 2026-12-03  
**Audited Revision:** Current workspace (`/Users/kshitijrenge/Downloads/rastiq`)  
**Baseline Checks Executed:**
- `npm install` (standard): **FAILED** (`ERESOLVE` conflict: `vite@8.4.1` optional peer `esbuild@"^0.27.0 || ^0.28.0"` vs `esbuild@"^0.25.0"` in `package.json`). Succeeded only with `--legacy-peer-deps` + explicit `react-is` installation.
- `npm test`: **PASSED** (10/10 unit tests in `accessibilityGraph.test.ts` and `aiValidation.test.ts`).
- `npm run lint` (`tsc --noEmit`): **FAILED** (5 TypeScript errors in `src/components/AccessibilityMapCanvas.tsx`: missing `google` / `google.maps` type declarations).
- `npm run lint:rules` (`eslint firestore.rules`): **PASSED** (0 errors).
- `npm run build` (`vite build`): Initially **FAILED** due to missing `react-is` required by `recharts`; **PASSED** after installing `react-is` (`dist/assets/index-*.js` built at ~1.64 MB, triggering Vite chunk size warning).

---

## 1. Existing Architecture

RastIQ is currently structured as a single-process Node.js + Express (`server.ts`) and React 19 SPA (`src/`) application:
- **Client State (`src/context/RastIQContext.tsx`):** Dual-mode React Context switching between local `localStorage` (`rastiq_demo_workspace_v1`) in Demo Mode and direct client-side Cloud Firestore `onSnapshot` listeners in Live Mode.
- **Domain Engine (`src/domain/accessibilityGraph.ts`, `src/domain/aiValidation.ts`):** Pure TypeScript modules for Haversine distance, observation freshness, duplicate report detection, verification consensus, DFS route comparison, and Zod AI output validation.
- **Backend (`server.ts`):** Serves the Vite dev middleware (dev) or `dist/` (prod), plus 5 REST endpoints (`/api/health`, `/api/uploads/image`, `/api/uploads/:filename`, `/api/ai/analyze-image`, `/api/ai/compare-resolution`).
- **Database & Auth:** Firebase Web SDK (`src/services/firebase.ts`) + `firestore.rules` + `firebase-blueprint.json`.

---

## 2. Working Features

- **Core Graph & Validation Logic:** All 10 domain unit tests pass (`haversineMeters`, `evaluateSegmentFreshness`, `detectPotentialDuplicates`, `evaluateVerificationOutcome`, `computeCandidateRoutes`, `parseAndValidateGeminiAnalysis`, `parseAndValidateResolutionComparison`, `validateBase64Image`, `sanitizeUserText`).
- **Dual-Provider Map Canvas (`src/components/AccessibilityMapCanvas.tsx`):** Leaflet + OpenStreetMap fallback works cleanly when `VITE_GOOGLE_MAPS_API_KEY` is absent or quota-exceeded; Google Maps integration via `@vis.gl/react-google-maps` is wired.
- **Demo Workspace & Guided Walkthrough:** Full 6-step Pune demo (`FC Road -> Deccan Gymkhana`) works end-to-end in browser `localStorage` with synthetic seed data clearly marked (`isSynthetic: true`).
- **Firestore Security Rules Baseline:** `firestore.rules` validates schemas, key allowlists, ID format, and timestamps, and passes `@firebase/eslint-plugin-security-rules`.

---

## 3. Incomplete Features

1. **Image Storage Persistence (`server.ts`):** Images are written to local `./uploads/` disk rather than Cloud Storage / Firebase Storage; no deletion, retention, EXIF stripping, or magic-byte verification exists.
2. **Real Geospatial Network (`src/domain/seedData.ts`):** Only 9 hardcoded Pune nodes and 12 segments exist. There is no GPS-to-segment snapping helper, no OpenStreetMap pedestrian import pipeline, and `LandingPage` / `DashboardPage` do not enforce spatial coverage disclaimers consistently when empty/unknown.
3. **Observations Collection Synchronization (`src/context/RastIQContext.tsx`):** `observations` is defined in `firebase-blueprint.json`, `firestore.rules`, and `rastiq.ts`, but `createReport()` and `submitResolution()` in `RastIQContext.tsx` never write `observations` documents.
4. **Live Mode Segment Updates on Verification (`src/context/RastIQContext.tsx:883-913`):** In Demo Mode, confirming a verification updates `routeSegments` (`lastObservedAt`, `freshnessStatus`, `accessibilityStatus`). In Live Firestore Mode, `submitVerification()` updates `verifications`, `reports`, and `issueHistory`, **but omits `routeSegments` updates**.
5. **Multilingual UI (`ProfileSettingsPage.tsx`):** Users can store `language` (`en`, `mr`, `hi`), but no UI translation strings exist outside English.
6. **Observability & Operations:** No structured logging, request IDs, rate limiting, CORS policy, graceful shutdown, `Dockerfile`, or CI/CD pipeline.

---

## 4. Broken Functionality

| ID | Severity | Location | Issue |
| :--- | :--- | :--- | :--- |
| B-01 | **P1** | `package.json` / `node_modules` | `npm install` fails with `ERESOLVE` (`vite@8.4.1` vs `esbuild@^0.25.0`), and `react-is` is missing from `package.json`, breaking `npm run build` and Vite dev pre-transform for `recharts`. |
| B-02 | **P1** | `src/components/AccessibilityMapCanvas.tsx:62-111` | `npm run lint` (`tsc --noEmit`) fails with 5 errors (`Cannot find name 'google'` / `Cannot find namespace 'google'`) because `@types/google.maps` is missing. |
| B-03 | **P1** | `src/context/RastIQContext.tsx:1374-1381` & `firestore.rules:133-138` | `seedDemoDataToFirestore()` spreads `createSeedRouteSegments()` which includes `lastObservedAt`, a field **not** in `isValidRouteSegment`'s `hasOnly([...])` list in `firestore.rules` — causing `PERMISSION_DENIED` in live mode! |
| B-04 | **P1** | `package.json:8,44` | `"start": "NODE_ENV=production tsx server.ts"` depends on `tsx`, which is listed under `devDependencies` instead of `dependencies` (or compiled output), breaking production container builds using `--omit=dev`. |
| B-05 | **P2** | `src/context/RastIQContext.tsx:1036` | `submitResolution` in Firestore mode only updates `routeSegments` if `fsSegments.some(...)` matches, and never creates an `observations` record; `deleteReport` does not clean up associated uploaded image files. |

---

## 5. Security Vulnerabilities

| ID | Severity | Location | Finding |
| :--- | :--- | :--- | :--- |
| S-01 | **P0** | `server.ts:64-119, 189-399` | **Unauthenticated Backend Endpoints & Cost/Storage DoS:** `/api/uploads/image`, `/api/uploads/:filename`, `/api/ai/analyze-image`, and `/api/ai/compare-resolution` have **no authentication, no authorization, and no rate limiting**. Any anonymous caller can fill server disk, enumerate/read private evidence photos, and exhaust `GEMINI_API_KEY` quota. |
| S-02 | **P0** | `src/services/firebase.ts:6`, `firestore.rules:31-32`, `RastIQContext.tsx:318,398` | **Hardcoded Admin Bootstrap Email + Unverified Catch Fallback:** `kshitijpatil1119@gmail.com` is hardcoded in client code and Firestore rules. Worse, `RastIQContext.tsx:398` grants `'admin'` in the `catch` fallback without verifying `fbUser.emailVerified`. |
| S-03 | **P0** | `firestore.rules:337-340, 364` | **Client-Side Report Resolution & Segment Tampering:** Any verified user can update `reports/{reportId}` (`reportStatus` -> `'resolved'` or `'verified'`) and `routeSegments/{segmentId}` (`accessibilityStatus` -> `'verified_accessible'`) directly via Firestore client SDK without moderator/admin authorization or server-side consensus enforcement. |
| S-04 | **P0** | `src/context/RastIQContext.tsx:855-869` | **Sybil / Self-Confirm Verification Bypass:** `submitVerification()` creates a new random `ver_*` doc ID each vote and does not prevent the same `userId` (or the report author!) from submitting 2 confirmations to self-verify a report. |
| S-05 | **P0** | `server.ts:64-96`, `src/domain/aiValidation.ts:131-181` | **Missing Magic-Byte Signature Validation & EXIF Stripping:** `validateBase64Image` trusts the declared MIME type / data URL prefix without inspecting binary magic bytes (JPEG/PNG/WebP), and does not strip EXIF metadata (which can contain sensitive GPS/camera PII). |
| S-06 | **P1** | `server.ts:24-31` | **Missing CORS Restrictions, CSP/Security Headers, & Body/Timeout Controls:** Express lacks explicit CORS allowlisting, request timeouts, `X-Frame-Options` / `Cross-Origin-Resource-Policy`, and structured audit logging. |
| S-07 | **P1** | `src/pages/ScannerPage.tsx:221-240` | **Frontend-Supplied `isSynthetic` Flag:** Client passes `isSynthetic` to `createReport`, and Firestore rules allow any verified user to write `isSynthetic: true` or `false` arbitrarily. |

---

## 6. Data Persistence Risks

| ID | Severity | Finding |
| :--- | :--- | :--- |
| D-01 | **P0** | **Ephemeral Local Uploads on Cloud Run:** Writing images to `./uploads/` in `server.ts` guarantees permanent data loss whenever a Cloud Run instance scales down, restarts, or redeploys. Must use Google Cloud Storage / Firebase Cloud Storage (with safe fallback/adapter for local dev). |
| D-02 | **P1** | **Unbounded Firestore Listeners (`RastIQContext.tsx:422-584`):** Every authenticated user opens 7 real-time `onSnapshot` listeners without `limit()` or pagination, causing unbounded read costs and slow startup as data grows. |
| D-03 | **P1** | **Missing Audit Log & Observation Completeness:** `createReport` and `submitResolution` skip writing `/observations` in Firestore; `deleteReport` leaves orphaned `verifications`, `comments`, `issueHistory`, and image files. |

---

## 7. Performance Problems

- **P2 — Large Single JS Bundle (`dist/assets/index-*.js` ~1.64 MB / 473 KB gzip):** All pages (including `recharts`, `leaflet`, `@vis.gl/react-google-maps`, and `firebase`) are eagerly imported in `src/App.tsx` without route-level `React.lazy` code splitting.
- **P2 — Client-Side O(N) Filtering & Unindexed Queries:** Full-collection snapshots are downloaded and sorted/filtered in memory on every update.

---

## 8. Deployment Blockers

1. **P1:** No `Dockerfile` or `.dockerignore` for Google Cloud Run container builds.
2. **P1:** `tsx` is in `devDependencies`, not `dependencies`, and there is no compiled server entrypoint (`dist-server/`) or production start verification.
3. **P1:** `npm install` fails without `--legacy-peer-deps` (`esbuild` conflict) and `react-is` was missing from `package.json`.
4. **P1:** `tsc --noEmit` fails (`@types/google.maps` missing), blocking CI validation gates.
5. **P1:** No Cloud Run health/timeout/graceful shutdown handling (`SIGTERM` / `SIGINT`), and no environment validation at startup.
6. **P1:** No `firebase.json` / `storage.rules` / `firestore.indexes.json` for reproducible Firebase configuration deployment, and no GitHub Actions CI/CD workflow.

---

## 9. Required Infrastructure

- **Google Cloud Run:** Container hosting for the Express + built React frontend service (`PORT`, dynamic request timeouts, non-root container user).
- **Google Secret Manager (or Cloud Run env secrets):** Secure injection of `GEMINI_API_KEY`, optional `ADMIN_BOOTSTRAP_TOKEN` / `ADMIN_EMAILS`, and `GCS_BUCKET_NAME`.
- **Firebase Authentication & Cloud Firestore:** Existing project (`gen-lang-client-0577871396`, database `ai-studio-9c879106-77d1-4f3c-a48e-a7ad5254a328`), with Email/Password and Google Sign-In enabled in Firebase Console.
- **Google Cloud Storage / Firebase Storage:** Persistent bucket (`GCS_BUCKET_NAME` / `storageBucket`) with private ACLs and signed-URL or authenticated proxy retrieval (requires Cloud Run service account Storage permissions in production).

---

## 10. Prioritized Remediation Plan

- **Phase 1 (Stabilization — P1):** Fix `package.json` (`react-is`, `@types/google.maps`, `esbuild` range, `tsx`/server build), fix `tsconfig.json` and `AccessibilityMapCanvas.tsx` TS errors, validate env config at startup, verify Gemini model & timeout/retry handling.
- **Phase 2 (Security & Persistence — P0/P1):** Add Firebase ID token verification middleware (`firebase-admin` / JWKS), remove hardcoded personal admin email bootstrap in favor of env-configured/CLI-provisioned admin claims & `/admins`, enforce server-side rate limiting, CORS, magic-byte image validation, EXIF stripping, GCS storage adapter + signed/authenticated URLs, and tighten `firestore.rules` (fix `lastObservedAt`, prevent self-verification/Sybil votes, restrict resolution/segment status mutations to moderators/admins or server endpoints).
- **Phase 3 (Core Product Reliability — P1/P2):** Unify `observations` + `issueHistory` + `routeSegments` updates across Demo and Live modes, enforce one-vote-per-user-per-report and author self-verification block, add report abuse flagging, add `React.lazy` route splitting, and keep AI strictly advisory.
- **Phase 4 (Geospatial Expansion — P2):** Add coordinate-to-segment spatial matching (point-to-segment distance with safe snap threshold), OSM pedestrian data import/validation schema & importer utility (preserving attribution & distinguishing OSM tags from field-verified observations), and explicit uncertainty/no-reliable-route explanations.
- **Phase 5 (CI/CD, Deployment & Observability — P1/P2):** Add `Dockerfile`, `.dockerignore`, `firebase.json`, `storage.rules`, `firestore.indexes.json`, GitHub Actions CI/CD pipeline, structured logging, graceful shutdown, and comprehensive test suite + documentation (`ARCHITECTURE.md`, `SECURITY.md`, `DEPLOYMENT.md`, `ENVIRONMENT.md`, `TESTING.md`, `DATA_MIGRATION.md`, updated `PROJECT.md`).
