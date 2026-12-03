# RastIQ — Staging Deployment & Live Integration Validation (`STAGING_VALIDATION.md`)

**Validation Date:** 2026-12-03  
**Phase:** Frontend-Only Firebase Hosting Preview Deployed (Spark Plan); Full-Stack Cloud Run Staging Blocked at Billing Gate  
**Frontend-Only Preview URL:** https://rastiq-preview-2026.web.app  
**Firebase Preview Project:** `rastiq-preview-2026` (Spark / no-cost plan; Hosting only deployed)  
**Full-Stack Cloud Run URL / Revision:** *Not deployed — no active billing account*  
**Storage Bucket:** *Not provisioned (requires Blaze billing)*  
**Gemini Model Configured:** `gemini-4-hydrogen` (disabled in static preview because no backend server is deployed)

---

## 1. Executive Summary & Status Matrix

| Validation Area | Status | Notes |
| :--- | :--- | :--- |
| **Step 1 — Pre-deployment Code Audit** | **Passed** | Identified and fixed 5 pre-deployment defects (named Firestore DB ID in Admin SDK, non-moderator `lastObservedAt` rule alignment, async auth hang in `GET /api/uploads/:filename`, Cloud Run same-origin CORS, and `SafeImage` auth-hydration race). |
| **Step 2 — Staging Environment Readiness** | **Blocked (Credentials)** | Local CLIs (`gcloud`, `firebase`, `java`) are present, but no staging GCP/Firebase project is designated, Docker daemon is not running locally, and `GEMINI_API_KEY` / `GCS_BUCKET_NAME` / `UPLOAD_SIGNING_SECRET` / `ADMIN_BOOTSTRAP_SECRET` are not yet provisioned. |
| **Step 3 — Firebase Auth & Firestore Rules** | **Passed (Emulator)** | Executed 3 integration suites via real Firebase Auth + Firestore Emulators (`npm run test:rules`) plus static lint (`npm run lint:rules`). Live staging project deploy not yet run. |
| **Step 4 — Persistent Image Storage (GCS)** | **Partial (Local Passed / Live GCS Blocked)** | Magic-byte validation, EXIF/XMP/IPTC stripping, HMAC signed URL verification, and `401` auth enforcement passed locally (`npm test`). Live staging GCS bucket upload/read/delete/restart persistence is blocked pending `GCS_BUCKET_NAME` + GCP credentials. |
| **Step 5 — Gemini AI Integration** | **Partial (Guardrails Passed / Live API Blocked)** | Confirmed `gemini-4-hydrogen` model availability via Google documentation; `400`/`503`/`429` error handling and Zod schema guardrails passed locally (`npm test`). Live Gemini API calls are blocked pending a staging `GEMINI_API_KEY`. |
| **Step 6 — Cloud Run Staging Deployment** | **Not Tested (Blocked)** | Multi-stage `Dockerfile` and `.github/workflows/ci-cd.yml` are ready, and compiled `dist-server/server.mjs` passed local smoke testing (`200 OK` on `/api/health`, clean `SIGTERM` exit). Live Cloud Run deployment awaits user authorization and staging project setup. |
| **Step 7 — Live Staging E2E User Journey** | **Not Tested (Blocked)** | Blocked until staging Firebase Auth, Firestore, GCS, Gemini, and Cloud Run are deployed. |
| **Step 8 — Browser Accessibility & Security** | **Passed (Local Build)** | Executed Playwright + `@axe-core/playwright` against compiled production server + Google Chrome (`npm run test:e2e`): fixed 13 WCAG AA color-contrast issues (`#4778E8` -> `#2E5EC9`, `#32B89A` -> `#1D7A65` on light backgrounds); passed with **0 critical/serious Axe violations** on `/` and `/routes`, keyboard Tab test, 375px mobile overflow check, auth form `role="alert"`, `/admin` isolation, and `401` protected API checks. |

---

## 2. Step 1 — Pre-Deployment Audit Findings & Fixes Applied

During pre-deployment inspection of all Phase 1–5 changes, five concrete issues were found and fixed:

1. **Named Firestore Database Mismatch (`src/server/authMiddleware.ts`, `src/server/env.ts`, `src/services/firebase.ts`):**
   - `firebase-applet-config.json` uses named Firestore database `ai-studio-9c879106-77d1-4f3c-a48e-a7ad5254a328`, but `getAdminFirestore()` previously called `getFirestore(app)` (the `(default)` database). Updated `env.ts` and `authMiddleware.ts` to read `FIRESTORE_DATABASE_ID` (defaulting to `firebase-applet-config.json`) and pass it to `getFirestore(app, databaseId)`. Also added `VITE_FIREBASE_*` overrides in `firebase.ts` and `Dockerfile` so staging can target a completely isolated Firebase project.
2. **Non-Moderator `routeSegments.lastObservedAt` Rule Rejection (`firestore.rules`):**
   - `RastIQContext.tsx` writes `lastObservedAt` when updating a linked segment on report creation, which was omitted from the non-moderator `affectedKeys().hasOnly(...)` list in `firestore.rules`. Updated via `firestore-rules-author` and verified in the Firestore Emulator.
3. **Async Auth Hang on `GET /api/uploads/:filename` (`server.ts`):**
   - The previous Promise wrapper around async `verifyFirebaseAuth` checked `res.headersSent` synchronously, which would hang on invalid Bearer tokens. Replaced with direct `await auth.authenticateRequest(req)` returning `401` deterministically.
4. **First-Deploy Same-Origin CORS Block (`server.ts`):**
   - Browsers send an `Origin` header on same-origin `POST` requests. Updated CORS middleware to allow same-origin requests (`origin === \`${req.protocol}://${req.get('host')}\``) in addition to `APP_URL` / `CORS_ALLOWED_ORIGINS` while blocking untrusted cross-origin API calls (`403 CORS_DENIED`).
5. **`SafeImage` Auth-Hydration Race (`src/components/SafeImage.tsx`):**
   - Reloading a protected report page directly could trigger image fetch before Firebase restored `auth.currentUser`. Added `onAuthStateChanged` subscription in `SafeImage` so protected `/api/uploads/*` images re-fetch cleanly once auth hydrates.

---

## 3. Step 2 — Staging Environment Readiness Checklist

Before deploying staging, configure an isolated staging GCP/Firebase project (separate from production `gen-lang-client-0577871396`):

- [ ] **Staging Firebase Project ID** (`FIREBASE_PROJECT_ID`, `VITE_FIREBASE_PROJECT_ID`, and web config `VITE_FIREBASE_*`)
- [ ] **Firebase Authentication Providers:** Enable **Email/Password** and **Google** in Firebase Console > Authentication
- [ ] **Cloud Firestore Database & Rules:** Create Firestore database, deploy [firestore.rules](firestore.rules) and [firestore.indexes.json](firestore.indexes.json)
- [ ] **Cloud Storage Bucket & Rules:** Create private staging GCS bucket (`GCS_BUCKET_NAME`), deploy [storage.rules](storage.rules), and grant the Cloud Run service account `roles/storage.objectAdmin` on the staging bucket
- [ ] **Staging Secrets (Google Secret Manager):**
  - `GEMINI_API_KEY` (staging quota key)
  - `UPLOAD_SIGNING_SECRET` (`openssl rand -hex 32`)
  - `ADMIN_BOOTSTRAP_SECRET` (`openssl rand -hex 24`, for initial `POST /api/admin/bootstrap`)
- [ ] **Cloud Run Service (`rastiq-staging`):** Authorize Cloud Run deployment with `--set-env-vars` and `--set-secrets` as documented in [DEPLOYMENT.md](DEPLOYMENT.md)

**Local Environment & GCP/Firebase Discovery (Verified Read-Only):**
- Checked local `gcloud` and `firebase` CLI configurations: existing accessible projects and closed billing accounts belong to unrelated projects and were left completely untouched.
- **Enabled APIs / Cloud Run / Artifact Registry / IAM on RastIQ Cloud Run project:** Not provisioned because no active Google Cloud billing account is available for Cloud Run staging.
- **Bundle Secret Scan (`dist/`):** Verified zero server secrets (`GEMINI_API_KEY` value, `ADMIN_BOOTSTRAP_SECRET`, `UPLOAD_SIGNING_SECRET`) are bundled in `dist/`.
- **Deployment Preparation Verified Locally:**
  - Updated `scripts/deploy-staging.sh`, `.github/workflows/ci-cd.yml`, and `DEPLOYMENT.md` to use **Artifact Registry** (`<region>-docker.pkg.dev/<project>/rastiq/...`) with `gcloud help`-validated flags.
  - Added optional `hosting` configuration to [firebase.json](firebase.json) for a Spark-plan frontend-only preview (explicitly noting Express `/api/*`, uploads, and server endpoints are unavailable in static hosting).
  - Verified compiled production server `dist-server/server.mjs` locally: `GET /api/health` (`200 OK`), `GET /api/does-not-exist` (`404 application/json`), `GET /routes` (`200 text/html`), and clean `SIGTERM` shutdown.

---

## 4. Detailed Validation Results

### 4.1 Firebase Validation (`npm run test:rules` & `npm run lint:rules`)
- **Static Rules Lint (`eslint firestore.rules`):** **Passed** (0 errors).
- **Firebase Auth + Firestore Emulator Suite (`tests/firestoreRules.emulator.mjs`):** **Passed (3/3 suites)**:
  - Anonymous access denied for `/users/{uid}` reads and `/reports` creates.
  - Self-admin signup (`role: 'admin'`), cross-user `/users` PII reads, profile role escalation (`role: 'moderator'`), and non-admin `/admins` writes all denied with `PERMISSION_DENIED`; admin `/admins` writes succeeded.
  - Unverified email report creation denied; non-moderator `isSynthetic: true` spoofing denied; verified user report creation + segment `temporarily_obstructed` update (including `lastObservedAt`) succeeded; non-moderator setting segment `verified_accessible` or report `resolved` denied; author self-confirmation and non-deterministic verification IDs denied; independent user deterministic `${reportId}_${uid}` confirmation succeeded; moderator resolution and `abuseReports` access controls verified.
- **Storage Rules (`storage.rules`) & Live Staging Project:** **Not Tested** against live Firebase Storage Emulator / staging bucket (Storage Emulator test not yet added; staging project not yet designated).

### 4.2 GCS & Upload Security Validation (`npm test`)
- **Passed Locally:** Magic-byte verification (`JPEG`/`PNG`/`WebP`), spoofed SVG rejection (`400`), JPEG `APP1` / PNG `eXIf` metadata stripping, HMAC signed token verification + expiration + tamper rejection, and `401` enforcement on `POST /api/uploads/image` and `GET /api/uploads/:filename`.
- **Blocked (Missing Staging Bucket):** Live GCS upload, retrieval, deletion, and persistence across Cloud Run restarts.

### 4.3 Gemini AI Validation (`npm test` + Docs Check)
- **Passed Locally:** Verified `gemini-4-hydrogen` is an active supported Gemini model; verified `400` invalid magic-byte rejection, `503 GEMINI_NOT_CONFIGURED` graceful fallback, `429` rate limit enforcement, and Zod schema guardrails (`requires_human_verification: true`, `human_confirmation_required: true`, confidence <= `0.95`).
- **Blocked (Missing Staging API Key):** Live Gemini image analysis, timeout/quota behavior against live API, and live before/after resolution comparison.

### 4.4 Browser Accessibility & Security Validation (`npm run test:e2e`)
- **Passed (2/2 tests in headless Google Chrome against `dist-server/server.mjs`):**
  - **Landing Page (`/`):** Loaded without page errors; `Tab` reached focusable control; 375x812 mobile viewport had no horizontal overflow; `@axe-core/playwright` (`wcag2a`, `wcag2aa`, `wcag21a`, `wcag21aa`) passed with **0 critical/serious violations** after fixing 13 color-contrast tokens (`text-[#4778E8]` -> `text-[#2E5EC9]`, `text-[#32B89A]` -> `text-[#1D7A65]` on light backgrounds).
  - **Auth, Admin Isolation, Protected APIs, & Routes (`/auth`, `/admin`, `/routes`):** Short-password validation announced via `role="alert"`; `/admin` blocked standard Demo user role; unauthenticated browser `fetch('/api/uploads/image')` and `fetch('/api/uploads/rastiq_123_abc.jpg')` returned `401`; `/routes` rendered recommended route and passed Axe WCAG 2.0 A/AA with **0 critical/serious violations**.

### 4.5 Live Frontend-Only Preview Verification (`https://rastiq-preview-2026.web.app`)
- **Deployed Scope:** Firebase Hosting only (`npx -y firebase-tools@latest deploy --only hosting --project rastiq-preview-2026`), built with `VITE_FRONTEND_ONLY=true` and `rastiq-preview-2026` Web App config. No Cloud Run, GCS, Cloud Build, or paid services were deployed; Firestore/Storage rules were not weakened.
- **Verified Live in Headless Google Chrome (`2026-12-03`):**
  1. Landing page (`/`) rendered cleanly.
  2. `/auth` loaded with compiled client config pointing to `rastiq-preview-2026.firebaseapp.com` (zero server secrets in bundle). Note: Firebase Console Authentication providers (Email/Password, Google) and Firestore database creation are left to enable on `rastiq-preview-2026` if live sign-in beyond Demo Mode is desired.
  3. SPA client routing (`/routes`, `/scanner`, `/map`) resolved cleanly via Firebase Hosting rewrites.
  4. Leaflet + OpenStreetMap map (`[data-testid="rastiq-leaflet-map"]`) rendered on `/routes` and `/map`.
  5. `/scanner` clearly displayed `"Frontend-only preview mode"` and disabled Gemini AI (`"Gemini AI Unavailable (Frontend-Only Preview)"`) and server image uploads.
  6. Mobile `375x812` viewport on `/map` had zero horizontal overflow (`overflow: false`) and zero uncaught page errors.

---

## 5. Zero-Billing Local Mode & Paid Service Audit

RastIQ now runs end-to-end in **local development mode** with zero active GCP billing, while preserving all production infrastructure code (`Dockerfile`, `cloudbuild.yaml`, `storageAdapter.ts`, `firestore.rules`, `storage.rules`, `.github/workflows/ci-cd.yml`):

| Service / Feature | Cloud / Billing Dependency | Local Zero-Billing Behavior | Verified |
| :--- | :--- | :--- | :--- |
| **App Server & Frontend** | Cloud Run (when deployed) | `npm run dev` / `npm start` on `localhost:3000` | Yes (`dist-server/server.mjs`, `test:e2e`) |
| **Auth & Database** | Live Firebase Blaze / Firestore | Demo Mode (`localStorage`) OR Firebase Auth & Firestore Emulators (`VITE_USE_FIREBASE_EMULATOR=true`, `npm run emulators:start`) | Yes (`npm run test:rules` 3/3 passed) |
| **Image Uploads** | Cloud Storage (`GCS_BUCKET_NAME`) | Local disk adapter (`./uploads/` + `.meta.json` + HMAC signed URLs + EXIF stripping + magic-byte validation) | Yes (`npm test` 18/18 passed) |
| **AI Issue Scan & Resolution Compare** | Gemini API (`GEMINI_API_KEY`) | Optional: `/api/health` signals `geminiConfigured: false`; Scanner & Report Detail show calm manual-mode banner and `503` never blocks reporting/resolution | Yes (`npm test`, `npm run test:e2e`) |
| **Maps & Routing** | Google Maps JS API (`VITE_GOOGLE_MAPS_API_KEY`) | Automatically defaults to free **Leaflet + OpenStreetMap** tiles (`[data-testid="rastiq-leaflet-map"]`) and client-side DFS Living Accessibility Graph | Yes (`npm run test:e2e`) |

### Latest Local Verification Run
- `npm run lint` (`tsc --noEmit`): **Passed** (0 errors)
- `npm run lint:rules` (`eslint firestore.rules`): **Passed** (0 errors)
- `npm test`: **18/18 Passed** (domain graph, OSM importer, AI validation, image security, local storage adapter, HTTP auth/CORS/rate-limit)
- `npm run test:rules`: **3/3 Passed** (Firebase Auth + Firestore Emulator rules verification)
- `npm run test:e2e`: **2/2 Passed** (Playwright + Axe WCAG 2.1 A/AA, Leaflet OSM map, graceful optional AI fallback, `/admin` protection)
- `npm run build`: **Passed** (`dist/` + `dist-server/server.mjs`), no secrets bundled in `dist/`

---

## 6. Known Issues & Remaining Launch Blockers


1. **Staging Project & Credentials Missing (Launch Blocker):** Need user-designated staging Firebase/GCP project ID, `GEMINI_API_KEY`, `GCS_BUCKET_NAME`, `UPLOAD_SIGNING_SECRET`, `ADMIN_BOOTSTRAP_SECRET`, and explicit authorization to deploy to Cloud Run staging.
2. **Docker Daemon Not Running Locally:** Local container build verification (`docker build`) could not run because Docker Desktop daemon is stopped; Cloud Run `--source .` (Cloud Build) or starting Docker locally will validate the `Dockerfile` container image.
3. **Storage Rules Emulator & Live E2E Journey Pending:** Once staging Firebase & Cloud Run are deployed, run the 14-step live staging browser journey (registration, verified email, GCS image upload, live Gemini scan, independent second-account verification, moderator resolution, reroute, and Cloud Run restart persistence check).
4. **Full Screen-Reader Manual Pass:** Automated Axe checks cover programmatic WCAG 2.1 A/AA rules (~30–50% of WCAG criteria); manual VoiceOver/NVDA walkthrough across all interactive map/scanner drawers is still recommended before public pilot.
