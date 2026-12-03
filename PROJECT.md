# RastIQ — Living Accessibility Intelligence Platform

> **"Know Before You Go"** — An AI-assisted civic accessibility mapping, community verification, and personalized pedestrian route-comparison application focused on urban mobility in Pune, India.

  - **Database & Security:** Removed hardcoded personal admin email bootstrap in favor of `ADMIN_BOOTSTRAP_SECRET` + `/admins/{uid}` + Firebase Custom Claims; hardened `firestore.rules` (`lastObservedAt` fix, deterministic `${reportId}_${uid}` anti-Sybil verification IDs, non-author confirmation rules, moderator-gated resolution/segment promotion, and `/abuseReports`); added `storage.rules`, `firebase.json`, and `firestore.indexes.json`.
  - **Backend & Storage:** Modularized Express backend under `src/server/` with Firebase ID token verification (`firebase-admin`), sliding-window rate limiting, strict CORS allowlist, security headers, binary magic-byte validation, EXIF/XMP/IPTC metadata stripping, and Google Cloud Storage + HMAC signed URL support (`storageAdapter.ts`).
  - **Geospatial & Lifecycle:** Added GPS-to-segment spatial matching (`pointToSegmentMeters`, `findNearestSegment`), OpenStreetMap Overpass pedestrian importer (`src/domain/osmImporter.ts`), `observations` writes in Firestore mode, abuse flagging (`flagAbuse`), and route-level `React.lazy` code splitting.
  - **Deployment & CI/CD:** Added `Dockerfile`, `.dockerignore`, `.github/workflows/ci-cd.yml`, and production documentation (`PRODUCTION_AUDIT.md`, `PRODUCTION_ROADMAP.md`, `ARCHITECTURE.md`, `SECURITY.md`, `DEPLOYMENT.md`, `ENVIRONMENT.md`, `TESTING.md`, `DATA_MIGRATION.md`).

---

## 1. Project Overview

**RastIQ** is a full-stack web application built with React, TypeScript, Express, Firebase (Auth + Cloud Firestore), and the Google Gemini API (`@google/genai`). It helps pedestrians with diverse mobility needs—such as wheelchair users, elderly pedestrians, and people with limited mobility—evaluate whether a street corridor is suitable *before* they travel.

Instead of relying on static accessibility checklists or assuming unmapped streets are clear, RastIQ models pedestrian corridors as a **Living Accessibility Graph** of connected street segments (`RouteSegment`) linked to timestamped field reports (`AccessibilityReport`), community verification votes (`VerificationRecord`), and before-and-after resolution checks.

The application ships with two operating modes:
- **Demo Workspace (Local Mode):** Pre-seeded with synthetic Pune corridor data (FC Road, Deccan Gymkhana, JM Road, Bhandarkar Road, Prabhat Road, Law College Road, Garware Bridge) persisted in browser `localStorage` (`rastiq_demo_workspace_v1`), allowing instant evaluation without signing in.
- **Live Firebase Mode:** Authenticated via Firebase Authentication (Email/Password and Google Sign-In) with real-time Cloud Firestore synchronization enforced by strict security rules.

---

## 2. Problem Statement

Urban street accessibility changes constantly due to temporary obstructions (parked vehicles, construction barriers, street-level blockages) and permanent infrastructure gaps (missing curb ramps, broken footpaths, stairs on pedestrian routes). Standard navigation apps optimize for shortest distance or vehicular traffic and lack:

1. **Granular pedestrian barrier visibility** (e.g., whether a curb ramp is blocked or a footpath is uneven).
2. **Honest uncertainty handling**—unmapped segments are often implicitly treated as walkable, which creates safety risks for wheelchair and limited-mobility users.
3. **Temporal freshness tracking**—a temporary obstruction from 4 hours ago behaves differently from a permanent structural issue reported 45 days ago.
4. **Verifiable resolution tracking**—when a barrier is cleared, there is rarely an auditable before-and-after record confirming the path is usable again.

---

## 3. Our Solution

RastIQ addresses these gaps through four connected mechanisms implemented in the current codebase:

1. **AI-Assisted Multimodal Issue Scanning:** Users upload a street/footpath photograph (or load built-in Pune sample photos). A server-side Express endpoint calls Google Gemini (`gemini-4-hydrogen`) with strict safety and honesty instructions to extract structured JSON (`issue_type`, `severity`, `visible_evidence`, `unknowns`, `suggested_action`)—while always requiring human review before publishing.
2. **Living Accessibility Graph & Personalized Route Comparison:** A client-side graph engine (`src/domain/accessibilityGraph.ts`) models 9 Pune intersections (`GraphNode`) and connected `RouteSegment` edges. Rather than assigning a single universal "accessibility score," it computes up to 3 candidate routes tailored to the user's `MobilityProfile` and preferences, exposing exact barrier reasons, verification coverage percentage, unknown segments, and stale observations.
3. **Auditable Community Verification:** Observations enter an `awaiting_verification` / `under_verification` state. A single unqualified user vote cannot mark a report `verified`; it requires either **2 independent community confirmations** (with 0 disputes) or **1 moderator/admin confirmation**. Every state transition is logged in an append-only `issueHistory` timeline.
4. **Before-and-After Proof of Resolution:** Anyone inspecting a report can upload a follow-up "after" photograph and run a Gemini before-and-after comparison (`/api/ai/compare-resolution`). Once a human reviewer explicitly checks the confirmation box, the report transitions to `resolved` and the linked `RouteSegment` updates back to `verified_accessible`.

---

## 4. Key Features

### Implemented Features
- **Landing & Auth Pages (`/`, `/auth`):**
  - Product overview and direct entry into either the Demo Workspace or Firebase Authentication (Email/Password registration, login, password reset, email verification prompt, and Google Sign-In).
- **Dashboard (`/dashboard`):**
  - Displays summary counts (total reports, verified, pending verification, resolved, unknown segments), nearby observations sorted by Haversine distance from a selected Pune locality or browser geolocation, and quick navigation to key workflows.
- **Interactive Accessibility Map (`/map`):**
  - Dual map provider support via `AccessibilityMapCanvas`: renders **Google Maps** (`@vis.gl/react-google-maps` with `AdvancedMarker`, `Pin`, and `google.maps.Polyline`) when `VITE_GOOGLE_MAPS_API_KEY` is configured, and automatically falls back to **Leaflet + OpenStreetMap** tiles when omitted or when Google Maps quota is exceeded (`gmp-quota-exceeded` event).
  - Color-coded and dashed polylines for segment status (`verified_accessible`, `reported_barrier`, `temporarily_obstructed`, `under_verification`, `unknown`, `not_suitable`) plus report markers and an inspection drawer.
- **AI Accessibility Scanner (`/scanner`):**
  - Accepts JPEG, PNG, or WebP images up to 5 MB (`readFileAsDataUrl`), or built-in sample images (`DEMO_IMAGES`).
  - Uploads images to `/api/uploads/image` (avoiding Firestore's 1 MB document limit) and optionally runs `/api/ai/analyze-image` via Gemini.
  - Detects potential duplicate reports within **75 meters** and **72 hours** (`detectPotentialDuplicates`) with the same category.
  - Allows the user to review, edit, or override AI-suggested fields before submitting, and pick exact coordinates on the map.
- **Personalized Route Comparison (`/routes`):**
  - Compares up to 3 simple paths (DFS up to depth 7, capped at 25 raw paths) between any two `GraphNode` landmarks in Pune.
  - Supports 4 mobility profiles (`wheelchair_user`, `limited_mobility`, `elderly_pedestrian`, `general_pedestrian`) and 5 preference toggles (`avoidStairs`, `preferRamps`, `avoidObstructions`, `preferVerifiedSegments`, `preferWiderPassages`).
  - Highlights candidate routes on the map with distance, estimated walking/rolling time, verification coverage %, known barriers, and explicit cautions.
- **Community Verification Queue (`/verify`):**
  - Filterable queue (`pending`, `disputed`, `all`) where users and moderators submit structured decisions (`confirmed`, `partially_correct`, `condition_changed`, `more_info_needed`, `incorrect`) with explanations.
- **Report Detail & Proof of Resolution (`/reports/:id`):**
  - Shows full report metadata, uploaded photo, AI analysis breakdown (`visible_evidence`, `unknowns`), community comments, verification votes, immutable `issueHistory` timeline, and the Before/After Proof of Resolution workflow.
- **Guided End-to-End Demo (`/demo`):**
  - Interactive 6-step walkthrough banner and checklist guiding judges/users through inspecting a Pune route, scanning a blocked ramp, viewing it on the map, verifying as a moderator, seeing the reroute, and resolving with a cleared ramp photo.
- **Profile & Settings (`/profile`):**
  - Edit display name, default mobility profile/preferences, language preference (`en`, `mr`, `hi`), view/mark user-scoped notifications as read, and delete one's own reports.
- **Admin & Moderator Console (`/admin`):**
  - Role-gated to `moderator` and `admin`. Displays Recharts visualizations (reports by category, status, over time, and verification turnaround), moderation actions (`verified`, `disputed`, `resolved`, `rejected`), role management (`admin` only), demo data reset, and a one-click seed utility to push demo segments/reports into Firestore.

---

## 5. How It Works

### Typical User Workflow
1. **Enter Workspace:** A user lands on `/` and either signs in via `/auth` (Firebase) or enters the Demo Workspace (`/dashboard` or `/demo`).
2. **Check Routes Before Leaving (`/routes`):** The user selects an origin (e.g., *Fergusson College Main Gate*) and destination (e.g., *Deccan Gymkhana PMPML Hub*) and chooses their mobility profile (e.g., *Wheelchair User*). RastIQ ranks up to 3 corridors and explains any barriers or unknown segments.
3. **Report a Barrier (`/scanner`):** If the user encounters an obstruction, they upload a photo, select or pick coordinates on the map, and optionally click **Analyze with Gemini AI**. They review the AI's `visible_evidence` and `unknowns`, check for nearby duplicate reports, edit any fields, and submit.
4. **Verify as Community / Moderator (`/verify`):** Other community members or a moderator review the pending report in `/verify` and submit a verification decision. Once consensus is reached (2 community confirmations or 1 moderator/admin confirmation), the report and its linked `RouteSegment` status update automatically.
5. **Resolve with Proof (`/reports/:id`):** When the barrier is cleared, a user uploads an "after" photo, runs Gemini before-and-after comparison, confirms the resolution as a human reviewer, and the segment returns to `verified_accessible`.

---

## 6. AI Integration

RastIQ integrates the **Google Gemini API** using the official `@google/genai` SDK exclusively on the **server side** (`server.ts`) so `GEMINI_API_KEY` is never exposed to the browser.

- **Configured Model:** `gemini-4-hydrogen` (`GEMINI_MODEL` constant in `server.ts`).
- **Structured Output & Validation:** Both AI endpoints request `responseMimeType: 'application/json'` with a strict `responseSchema`, then validate and normalize the response using **Zod** schemas in `src/domain/aiValidation.ts` (with up to 2 attempts on failure).

### AI Responsibilities & Guardrails
1. **Single-Image Accessibility Scan (`/api/ai/analyze-image`):**
   - **Responsibilities:** Classifies the primary barrier (`issue_type` from 10 enum categories), estimates `severity` (`low` | `medium` | `high` | `critical`), extracts `visible_evidence` bullet points, identifies `affected_users`, lists `unknowns`, and suggests a human verification step.
   - **Enforced Safety Invariants (`parseAndValidateGeminiAnalysis`):**
     - `requires_human_verification` is forcibly set to `true`.
     - `confidence` is clamped to `[0.05, 0.95]` so AI output is never presented as 100% certainty.
     - `unknowns` is guaranteed to contain at least one explicit uncertainty statement.
     - System instructions prohibit inventing exact physical measurements (cm/slope degrees), identifying bystanders, or claiming a route is safe from one photo.
2. **Before/After Resolution Comparison (`/api/ai/compare-resolution`):**
   - **Responsibilities:** Compares an optional "before" photo with a required "after" photo against the original `issueSummary`, returning `apparent_change_detected`, `visible_differences`, `remaining_concerns`, `unknowns`, and `recommended_review_outcome` (`likely_resolved`, `partially_cleared`, `still_obstructed`, `inconclusive`).
   - **Enforced Safety Invariants (`parseAndValidateResolutionComparison`):**
     - `human_confirmation_required` is forcibly set to `true`.
     - `unknowns` always includes at least one limitation statement.

> **Graceful Degradation:** If `GEMINI_API_KEY` is missing or invalid, the API returns HTTP `503` (`GEMINI_NOT_CONFIGURED`) or `403` (`GEMINI_AUTH_ERROR`), and the UI allows users to enter observations and perform human before-and-after reviews manually.

---

## 7. Technology Stack

| Layer | Technologies & Libraries |
| :--- | :--- |
| **Frontend** | React 19 (`react`, `react-dom`), TypeScript (`^7.0.2`), React Router (`react-router-dom` v7), Tailwind CSS v4 (`@tailwindcss/vite`, `tailwindcss`), Lucide React (`lucide-react`), Motion (`motion`), Recharts (`recharts`) |
| **Maps** | Google Maps JavaScript API via `@vis.gl/react-google-maps` (primary when `VITE_GOOGLE_MAPS_API_KEY` is set) + Leaflet (`leaflet`) with OpenStreetMap tiles (automatic fallback) |
| **Backend** | Node.js, Express 4 (`express`), `tsx` (TypeScript execution), `dotenv`, Vite 8 (`vite` in middleware mode during development) |
| **AI** | Google GenAI SDK (`@google/genai`), Zod (`zod`) for strict schema validation |
| **Database & Auth** | Firebase Authentication (Email/Password + Google OAuth), Cloud Firestore (`firebase` v13), Firebase Admin SDK (`firebase-admin`), Cloud Storage (`storage.rules`) |
| **Testing & Linting** | Node/TSX built-in test runner (`tsx --test`), TypeScript (`tsc --noEmit`), ESLint (`eslint` + `@firebase/eslint-plugin-security-rules` for `firestore.rules`) |
| **Deployment & CI/CD** | Multi-stage `Dockerfile` (Cloud Run), `.github/workflows/ci-cd.yml`, `firebase.json`, `firestore.indexes.json` |

---

## 8. System Architecture

RastIQ uses a **unified Node.js/Express + Vite SPA** architecture:

```text
+-------------------------------------------------------------------+
|                        Browser Client (React)                     |
|  Pages (Landing, Dashboard, Map, Scanner, Routes, Verify, Admin)  |
|  State: RastIQContext (Demo localStorage OR Live Firestore Sync)  |
|  Domain Engine: accessibilityGraph.ts (DFS routing, freshness)    |
+-------------------+-------------------------------+---------------+
                    |                               |
     REST / JSON    |                               | Firebase SDK
     (/api/*)       |                               | (Auth + Realtime)
                    v                               v
+-----------------------------------+   +---------------------------+
|      Express Server (server.ts)   |   |    Firebase Platform      |
|  - /api/health                    |   |  - Firebase Auth          |
|  - /api/uploads/image (local fs)  |   |  - Cloud Firestore        |
|  - /api/ai/analyze-image          |   |  - firestore.rules        |
|  - /api/ai/compare-resolution     |   +---------------------------+
|  - Vite dev middleware / dist/    |
+-------------------+---------------+
                    |
                    | @google/genai
                    v
+-----------------------------------+
|       Google Gemini API           |
|      (gemini-4-hydrogen)          |
+-----------------------------------+
```

- **Development (`npm run dev`):** `server.ts` mounts Vite in middleware mode, serving both the React SPA and `/api/*` routes on port `3000`.
- **Production (`npm start`):** `server.ts` serves static assets from `dist/` and handles `/api/*` routes on the same Express server.
- **Image Storage:** Uploaded photos are posted as base64 to `/api/uploads/image`, validated (`validateBase64Image`), written to the local `./uploads/` directory, and served via `/api/uploads/:filename`. Only the URL path is stored in Firestore to stay well under Firestore's 1 MB document limit.

---

## 9. Data Flow

1. **Authentication & State Hydration (`RastIQContext.tsx`):**
   - If no Firebase user is signed in, `RastIQContext` runs in **Demo Mode**, loading seeded Pune nodes, segments, reports, verifications, comments, and history from `localStorage`.
   - When a Firebase user signs in, `RastIQContext` subscribes via `onSnapshot` to `reports`, `routeSegments`, `verifications`, `issueHistory`, `comments`, `publicProfiles`, and user-scoped `notifications`.
2. **Report Creation Flow:**
   - User selects image -> `readFileAsDataUrl` validates MIME/size (< 5 MB) -> optional `POST /api/ai/analyze-image` -> user reviews/edits form -> `POST /api/uploads/image` saves image and returns `/api/uploads/...` -> `createReport()` writes to `reports`, creates an `observations` record, logs an initial `issueHistory` entry, and updates the linked `routeSegments` status (`temporarily_obstructed` or `reported_barrier`).
3. **Verification Flow:**
   - Reviewer submits vote in `/verify` -> `submitVerification()` writes to `verifications` -> `evaluateVerificationOutcome()` recalculates consensus -> updates `reports.verificationStatus` & `reportStatus` -> appends `issueHistory` -> updates linked `routeSegments.accessibilityStatus` and notifies the reporter.
4. **Resolution Flow:**
   - Reviewer uploads "after" photo -> optional `POST /api/ai/compare-resolution` -> human checks confirmation box -> `submitResolution()` uploads after-image, updates `reports` (`reportStatus: 'resolved'`, `verificationStatus: 'resolved'`), appends `issueHistory`, creates a `resolution_check` observation, and restores the linked `RouteSegment` to `verified_accessible`.

---

## 10. Living Accessibility Graph

### What Is Currently Implemented
The **Living Accessibility Graph** is implemented in `src/domain/accessibilityGraph.ts` and `src/domain/seedData.ts`:
- **Graph Topology:** 9 fixed Pune `GraphNode` landmarks (`SEED_GRAPH_NODES`) connected by 12 `RouteSegment` edges (`createSeedRouteSegments`) across FC Road, JM Road, Deccan Gymkhana, Bhandarkar Road, Prabhat Road, Law College Road, and Garware Bridge.
- **Segment Attributes:** Each `RouteSegment` tracks `accessibilityStatus`, `accessibilityAttributes` (`surfaceCondition`, `hasRamp`, `clearPassageWidthCm`, `hasStairs`, `hasObstruction`, `hasTactilePaving`, `crossingAvailable`, `temporaryOrPermanentCondition`), `lastObservedAt`, and `freshnessStatus`.
- **Temporal Freshness Rules (`evaluateSegmentFreshness`):**
  - *Temporary conditions:* `fresh` <= 24 hours, `aging` <= 72 hours, `stale` > 72 hours.
  - *Permanent infrastructure:* `fresh` <= 30 days, `aging` <= 90 days, `stale` > 90 days.
  - *Unknown segments:* Never marked fresh or assumed accessible.
- **Profile-Aware Route Search (`computeCandidateRoutes`):**
  - Builds an undirected adjacency list and runs a bounded DFS (max depth 7, max 25 paths) between `startNodeId` and `endNodeId`.
  - Scores each segment with `evaluateSegmentForProfile()`, adding weighted penalties for active linked reports (by severity), stairs, missing ramps, narrow passages (< 110 cm when measured), damaged/uneven surfaces, unknown segments, and stale observations.
  - Returns up to 3 distinct candidate routes, ensuring the shortest-distance route is also surfaced for transparent comparison.

### Future Scope (Not Yet Implemented)
- Arbitrary address-to-address or dynamic street-network graph ingestion (currently limited to the 9 Pune landmark nodes and 12 segments).
- Automatic snap-to-nearest-segment geometry matching for arbitrary GPS coordinates (currently users pick a segment or default segment in the scanner).

---

## 11. User Roles

Three roles are defined across `src/types/rastiq.ts`, `firestore.rules`, and `src/context/RastIQContext.tsx`:

| Role | Capabilities & Permissions |
| :--- | :--- |
| **`user`** (Default) | View map, routes, and reports; run AI scans; create reports; comment on reports; submit community verification votes; submit proof-of-resolution checks; edit own profile/preferences; delete own non-rejected reports. Single user confirmation moves a report to `under_verification`, not `verified`. |
| **`moderator`** | All `user` permissions, plus: single verification vote immediately marks a report `verified` or `disputed`; access to `/admin` console to moderate report statuses (`verified`, `disputed`, `resolved`, `rejected`) and seed demo data to Firestore. |
| **`admin`** | All `moderator` permissions, plus: manage user roles (`user`, `moderator`, `admin`) via the `/admins/{uid}` directory, delete any report, and update `publicProfiles`. Bootstrapped admin email in `firestore.rules` and `firebase.ts`: `kshitijpatil1119@gmail.com` (requires `email_verified == true`). |

> **Demo Mode Note:** In Demo Mode, a role-switcher dropdown in the sidebar footer allows instant switching between `user`, `moderator`, and `admin` for evaluation. In Live Firebase Mode, roles are strictly enforced by `firestore.rules` and cannot be self-elevated.

---

## 12. Project Setup

### Prerequisites
- **Node.js** (tested on v22.14.0; note that some Firebase/OpenTelemetry transitive packages emit engine warnings for Node < 24.12.0)
- **npm** (or `bun`, as `bun.lock` is present in the repo)

### Installation & Local Run
1. **Install dependencies:**
   ```bash
   npm install --legacy-peer-deps
   ```
   *(Note: `--legacy-peer-deps` is required with npm due to an optional `esbuild` peer dependency range in `vite@8.4.1` vs `package.json`.)*
   If `recharts` reports a missing `react-is` module during build/dev, install it explicitly:
   ```bash
   npm install react-is --legacy-peer-deps
   ```
2. **Configure environment variables:**
   Copy `.env.example` to `.env.local` (or `.env`) and add your `GEMINI_API_KEY`:
   ```bash
   cp .env.example .env.local
   ```
3. **Start the development server:**
   ```bash
   npm run dev
   ```
   The server listens on **http://localhost:3000**.
4. **Run automated tests:**
   ```bash
   npm test
   ```
   Runs 10 unit tests covering `accessibilityGraph.ts` and `aiValidation.ts`.
5. **Lint Firestore security rules:**
   ```bash
   npm run lint:rules
   ```

---

## 13. Environment Variables

Defined in `.env.example` and consumed by `server.ts` / Vite:

| Variable | Required | Purpose |
| :--- | :--- | :--- |
| `GEMINI_API_KEY` | Required for live AI | Server-side API key for Google Gemini (`@google/genai`). Never exposed to the client. If omitted, AI endpoints return `503 GEMINI_NOT_CONFIGURED`. |
| `PORT` | Optional (default `3000`) | HTTP port for the Express server. |
| `APP_URL` | Optional | Public URL where the app is hosted (e.g., `http://localhost:3000`). |
| `VITE_GOOGLE_MAPS_API_KEY` | Optional | Browser-scoped Google Maps JavaScript API key. If omitted, RastIQ automatically uses Leaflet + OpenStreetMap tiles. |
| `DISABLE_HMR` | Optional | When set to `'true'` (e.g., in AI Studio), disables Vite HMR and file watching in `vite.config.ts`. |

---

## 14. API Documentation

All backend endpoints are defined in `server.ts`:

### `GET /api/health`
Health and capability check (used by Cloud Run and the client UI).
- **Response (`200 OK`):**
  ```json
  {
    "status": "ok",
    "service": "rastiq-api",
    "timestamp": "2026-12-03T08:45:00.000Z",
    "capabilities": {
      "geminiConfigured": true,
      "mapsConfigured": false
    }
  }
  ```

### `POST /api/uploads/image`
Validates and stores a base64-encoded image on disk under `./uploads/`.
- **Request Body (JSON):**
  - `imageBase64` (string, required): Data URL or raw base64 string (JPEG, PNG, or WebP, max 5 MB decoded).
  - `mimeType` (string, optional if provided in data URL): `image/jpeg` | `image/png` | `image/webp`.
- **Response (`201 Created`):**
  ```json
  {
    "url": "/api/uploads/rastiq_1733210000000_a1b2c3d4e5f6.jpg",
    "filename": "rastiq_1733210000000_a1b2c3d4e5f6.jpg",
    "mimeType": "image/jpeg",
    "bytes": 142850
  }
  ```
- **Errors:** `400` (invalid format/size), `500` (filesystem write error).

### `GET /api/uploads/:filename`
Serves a validated image file from `./uploads/` (filename must match `^[a-zA-Z0-9_\-]+\.(jpg|jpeg|png|webp)$`).
- **Responses:** `200` (image file with `Cache-Control: private, max-age=3600`), `400` (invalid filename), `404` (not found).

### `POST /api/ai/analyze-image`
Runs server-side Gemini multimodal analysis on a street/footpath photograph.
- **Request Body (JSON):**
  - `imageBase64` (string, required)
  - `mimeType` (string, optional)
  - `userNote` (string, optional, sanitized to 400 chars)
  - `locality` (string, optional, sanitized to 160 chars, defaults to `"Pune, Maharashtra"`)
- **Response (`200 OK`):** `{ "analysis": GeminiAnalysisResult }`
- **Errors:** `400` (invalid image), `503` (`GEMINI_NOT_CONFIGURED`), `403` (`GEMINI_AUTH_ERROR`), `429` (`GEMINI_QUOTA_ERROR`), `502` (`GEMINI_VALIDATION_FAILED`).

### `POST /api/ai/compare-resolution`
Compares a before-and-after photograph pair using Gemini to assist human resolution review.
- **Request Body (JSON):**
  - `beforeImageBase64` (string, optional)
  - `beforeMimeType` (string, optional)
  - `afterImageBase64` (string, required)
  - `afterMimeType` (string, optional)
  - `issueSummary` (string, optional, sanitized to 400 chars)
- **Response (`200 OK`):** `{ "comparison": ResolutionComparisonResult }`
- **Errors:** `400` (invalid after-image), `503` (`GEMINI_NOT_CONFIGURED`), `502` (`GEMINI_COMPARISON_FAILED`).

---

## 15. Database Structure

Defined in `firebase-blueprint.json` and enforced by `firestore.rules` (using named Firestore database `ai-studio-9c879106-77d1-4f3c-a48e-a7ad5254a328` in `firebase-applet-config.json`):

| Collection | Purpose | Key Fields |
| :--- | :--- | :--- |
| `/users/{userId}` | Private user profile & preferences (owner/admin read-write only) | `id`, `name`, `email`, `role`, `language`, `accessibilityPreferences`, `createdAt`, `updatedAt` |
| `/publicProfiles/{userId}` | Public non-PII contributor attribution | `id`, `displayName`, `role`, `verifiedContributions`, `updatedAt` |
| `/admins/{userId}` | Trusted moderator/admin role directory (admin-managed) | `uid`, `role` (`moderator` \| `admin`), `grantedBy`, `createdAt` |
| `/reports/{reportId}` | Accessibility barrier reports & AI/resolution metadata | `id`, `userId`, `segmentId`, `locality`, `category`, `issueType`, `description`, `latitude`, `longitude`, `imageURL`, `resolutionImageURL`, `severity`, `aiAnalysis`, `resolutionComparison`, `verificationStatus`, `reportStatus`, `temporaryOrPermanent`, `isSynthetic`, `createdAt`, `updatedAt` |
| `/routeSegments/{segmentId}` | Pedestrian segments in the Living Accessibility Graph | `id`, `startNodeId`, `endNodeId`, `startLatitude`, `startLongitude`, `endLatitude`, `endLongitude`, `streetName`, `locality`, `distanceMeters`, `accessibilityStatus`, `accessibilityAttributes`, `latestObservationId`, `freshnessStatus`, `isSynthetic`, `createdAt`, `updatedAt` |
| `/observations/{observationId}` | Timestamped field observations linked to reports & segments | `id`, `reportId`, `segmentId`, `userId`, `imageURL`, `verificationStatus`, `sourceType`, `createdAt` |
| `/verifications/{verificationId}` | Community/moderator verification votes | `id`, `reportId`, `userId`, `reviewerName`, `reviewerRole`, `decision`, `explanation`, `createdAt` |
| `/issueHistory/{historyId}` | Append-only audit log of report status changes | `id`, `reportId`, `previousStatus`, `newStatus`, `evidenceId`, `note`, `updatedBy`, `updatedByName`, `createdAt` |
| `/comments/{commentId}` | Community comments on reports | `id`, `reportId`, `userId`, `authorName`, `message`, `createdAt` |
| `/notifications/{notificationId}` | User-scoped alerts for verifications, resolutions, comments | `id`, `userId`, `type`, `message`, `reportId`, `read`, `createdAt` |

---

## 16. Deployment

The repository is configured for **Node.js / Google Cloud Run** and **Firebase**:
- **Build Command:** `npm run build` runs `vite build`, outputting the client bundle to `dist/` and copying `src/assets` into `dist/src/assets` via the custom `copy-unbundled-src-assets` plugin in `vite.config.ts`.
- **Start Command:** `npm start` runs `NODE_ENV=production tsx server.ts`, which serves `dist/` as static files with SPA fallback alongside `/api/*` endpoints on `0.0.0.0:$PORT` (default `3000`).
- **Health Check:** `GET /api/health` is provided specifically for Cloud Run readiness/liveness checks.
- **Firebase Config:** `firebase-applet-config.json` and `firestore.rules` are included in the root; `firebase.json` is not present in the repository, so Firebase Hosting/Firestore rule deployment requires standard Firebase CLI initialization or console upload if deploying outside AI Studio.

---

## 17. Current Limitations

- **Static Graph Coverage:** Routing currently operates over 9 seeded Pune landmarks and 12 segments (`SEED_GRAPH_NODES` / `createSeedRouteSegments`). While `src/domain/osmImporter.ts` provides a validated OpenStreetMap Overpass importer, live city-wide OSM ingestion into Firestore has not yet been run.
- **UI Localization:** `ProfileSettingsPage` allows selecting `en`, `mr`, or `hi` as a profile preference, but UI copy is currently in English only (no translation dictionary is implemented).
- **External Service Configuration Needed for Live Production:** A valid `GEMINI_API_KEY`, a provisioned `GCS_BUCKET_NAME` with GCP credentials, `UPLOAD_SIGNING_SECRET`, `ADMIN_BOOTSTRAP_SECRET`, and deploying `firestore.rules` / `storage.rules` to Firebase.
- **Emulator Rules Suite:** `npm run lint:rules` statically lints `firestore.rules`, and `npm test` covers domain, geospatial, and Express HTTP security tests, while live Firestore Emulator unit tests (`@firebase/rules-unit-testing`) for `security_spec.md` are not yet included.

---

## 18. Future Scope

- **City-Wide Pedestrian Graph Ingestion:** Import OpenStreetMap pedestrian ways and curb-ramp tags into `routeSegments` with spatial snapping for GPS reports.
- **Cloud Storage for Evidence Photos:** Migrate `/api/uploads/image` to Firebase Cloud Storage with signed URLs and automatic EXIF stripping.
- **Full Marathi & Hindi UI Localization:** Wire the stored `language` preference (`mr`, `hi`) to translated UI strings and localized Gemini prompts.
- **Automated Firestore Rules & E2E Tests:** Add `@firebase/rules-unit-testing` to verify the 12 attack vectors in `security_spec.md` in CI, and install `@types/google.maps` to make `npm run lint` pass cleanly.
- **Offline / PWA Support:** Cache recent corridor segments and allow queued field reporting in low-connectivity areas.

---

## 19. Hackathon Demo Flow

The repository includes a built-in **Guided Demo** (`/demo`) that walks through working end-to-end features in ~3–4 minutes:

1. **Open `/demo` and start the Guided Walkthrough:** Click **Open Route Comparison** (`/routes`) with *Fergusson College Main Gate* -> *Deccan Gymkhana PMPML Hub* and the *Wheelchair User* profile. Point out how RastIQ compares corridors transparently rather than showing a single opaque score.
2. **Scan a Blocked Ramp (`/scanner`):** Click **Load Blocked Ramp (FC Road)** to load the bundled sample image, optionally click **Analyze with Gemini AI** (if `GEMINI_API_KEY` is set) or review the pre-filled observation, note the duplicate check, and submit the report.
3. **Inspect on the Living Accessibility Map (`/map`):** Show the updated FC Road segment color/status and open the inspection drawer.
4. **Verify as a Community Moderator (`/verify`):** Switch the Demo Workspace role in the sidebar footer to **Moderator** and confirm the observation. Show how consensus updates both the report and the segment, and creates an immutable `issueHistory` entry.
5. **Observe Automatic Rerouting (`/routes`):** Re-check *FC Road -> Deccan* to show the Wheelchair User profile recommending the JM Road corridor and explaining the barrier penalty on FC Road.
6. **Proof of Resolution (`/reports/:id`):** Open the report detail page, load the **Cleared Ramp Sample Photo**, run Gemini before-and-after comparison (if configured), check **Human Reviewer Confirmation**, and submit to restore the segment to `verified_accessible`.
