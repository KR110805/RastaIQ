# RastIQ — Know Before You Go

**A community-driven pedestrian accessibility mapping platform.**

- **Live Preview (Frontend-Only):** https://rastiq-preview-2026.web.app
- **Initial Mapping Area:** Pune, Maharashtra, India (expandable to any OpenStreetMap-mapped city)

---

## Table of Contents

1. [Overview & Purpose](#overview--purpose)
2. [Problem Statement & Solution](#problem-statement--solution)
3. [Key Features](#key-features)
4. [Technology Stack](#technology-stack)
5. [Architecture Overview](#architecture-overview)
6. [Local Installation & Setup](#local-installation--setup)
7. [Environment Configuration](#environment-configuration)
8. [Testing & Verification](#testing--verification)
9. [Current Deployment Limitations](#current-deployment-limitations)

---

## Overview & Purpose

RastIQ helps pedestrians, wheelchair users, older adults, caregivers, and people with temporary mobility needs understand real-world sidewalk conditions **before** starting a trip. Instead of treating every road as equally walkable, RastIQ collects geotagged barrier and surface observations from the community, verifies them through multi-user consensus and moderation, and scores candidate pedestrian routes by accessibility, safety, and freshness.

---

## Problem Statement & Solution

### Problem Statement

Standard navigation apps optimize primarily for distance or vehicular speed. On the ground, however, a short street segment may be impassable for a wheelchair or mobility aid due to missing curb ramps, blocked sidewalks, construction debris, uneven paving, steep slopes, or open drains—and street conditions change frequently.

### Our Solution

RastIQ models urban walkways as a **Living Accessibility Graph** (`routeSegments`) enriched by community field reports:

1. **Report Barriers & Surface Conditions:** Contributors submit geotagged accessibility reports with severity, permanence (temporary vs. permanent), affected user profiles, descriptions, and optional photo evidence.
2. **Verify Through Community Consensus:** Reports enter a verification queue where independent community members confirm or dispute findings (2 independent confirmations or 1 moderator/admin confirmation promote a finding), with deterministic verification records (`{reportId}_{uid}`) preventing duplicate self-votes.
3. **Track Freshness & Resolution:** Obstructions are tagged as temporary or permanent with freshness decay windows, and contributors or moderators can submit before/after resolution evidence to reopen segments when barriers are cleared.
4. **Compare Routes Before Leaving:** The route engine computes and ranks candidate pedestrian paths across personalized mobility profiles (wheelchair, elderly, stroller, visually impaired, temporary injury, standard), weighting distance against verified accessibility penalties and unverified/stale segment risk.

---

## Key Features

- **Interactive Accessibility Map (`/map`):** Visualizes color-coded pedestrian segments (`verified_accessible`, `caution`, `temporarily_obstructed`, `inaccessible`, `unverified`) and accessibility reports, with automatic fallback from Google Maps JavaScript API to **Leaflet + OpenStreetMap** tiles when no Google Maps browser key is configured.
- **Personalized Route Comparison (`/routes`):** Compares accessible vs. shortest candidate routes using a DFS graph router (`src/domain/accessibilityGraph.ts`), showing accessibility scores, detour distance/time tradeoffs, and known hazards along each path.
- **Field Issue Reporting (`/scanner`):** Structured barrier capture across surface, obstruction, ramp, crossing, and lighting categories with GPS segment snapping (`findNearestSegment`), spatial/temporal duplicate detection (`detectPotentialDuplicates`), input sanitization, and optional server-side photo upload/inspection when running the full-stack server.
- **Community Verification Queue (`/verify`):** Independent peer confirmation workflow with dispute/endorse actions, duplicate prevention, and moderator escalation.
- **Report Detail, Audit History & Resolution (`/reports/:id`):** Append-only status history (`issueHistory`), community comments, abuse flagging (`abuseReports`), and before/after resolution evidence tracking.
- **Role-Aware Dashboard, Demo Mode & Admin Controls (`/dashboard`, `/demo`, `/profile`, `/admin`):**
  - Isolated local **Demo Workspace** backed by `localStorage` so evaluators can explore Pune corridors offline without signing in.
  - **Live Firebase Mode** with Email/Password and Google Sign-In, custom-claim / `/admins`-backed RBAC (`user`, `moderator`, `admin`), and scoped Firestore security rules (`firestore.rules`).
  - Multilingual UI support (`en`, `mr`, `hi`) and user accessibility profile preferences.
- **OpenStreetMap Importer (`src/domain/osmImporter.ts`):** Converts OpenStreetMap Overpass pedestrian features into `routeSegments` while ensuring unverified OSM imports never default to `verified_accessible`.

---

## Technology Stack

| Layer | Technologies |
| :--- | :--- |
| **Frontend** | React 19, TypeScript, Vite 8, React Router 7, Tailwind CSS v4, Lucide Icons, Motion, Recharts |
| **Maps & Geospatial** | Leaflet + OpenStreetMap (default zero-billing tile layer), optional `@vis.gl/react-google-maps`, custom Haversine & DFS Living Accessibility Graph engine |
| **Backend Server** | Node.js, Express 4 (`server.ts`, bundled with `esbuild` to `dist-server/server.mjs`), Zod schema validation, sliding-window rate limiting |
| **Auth & Database** | Firebase Authentication (Email/Password + Google), Cloud Firestore + `firebase-admin`, Local Firebase Emulators |
| **Media & Storage** | Magic-byte validation + JPEG/PNG/WebP EXIF metadata stripping (`src/server/imageSecurity.ts`), HMAC-SHA256 signed upload URLs, GCS or local `./uploads` disk adapter (`src/server/storageAdapter.ts`) |
| **Testing & Quality** | TypeScript (`tsc --noEmit`), ESLint (`@firebase/eslint-plugin-security-rules`), Node `tsx --test`, Firebase Auth/Firestore Emulator integration tests, Playwright + `@axe-core/playwright` E2E & WCAG 2.1 A/AA checks |
| **Deployment Ready** | Firebase Hosting (`firebase.json`), multi-stage `Dockerfile`, `cloudbuild.yaml`, Cloud Run staging script (`scripts/deploy-staging.sh`), GitHub Actions (`.github/workflows/ci-cd.yml`) |

---

## Architecture Overview

```text
+-------------------------------------------------------------------------+
|                    Browser Client (React 19 + TS)                       |
|  Pages: /, /auth, /dashboard, /map, /scanner, /routes, /verify,         |
|         /reports/:id, /profile, /admin, /demo                           |
|  State: RastIQContext (Isolated Demo Workspace <-> Live Firebase Mode)  |
|  Domain: src/domain/accessibilityGraph.ts, osmImporter.ts               |
|  Maps:   Leaflet + OpenStreetMap (or optional Google Maps JS API)       |
+-------------------+---------------------------------+-------------------+
                    |                                 |
    HTTPS + Bearer  |                                 | Firebase Web SDK
    ID Token (/api) |                                 | (Auth + Firestore)
                    v                                 v
+--------------------------------------+  +-------------------------------+
|       Express Server (server.ts)     |  |       Firebase Platform       |
|  - Firebase ID token auth middleware |  |  - Authentication             |
|  - CORS & sliding-window rate limits |  |  - Cloud Firestore            |
|  - Image EXIF strip + magic bytes    |  |  - firestore.rules & indexes  |
|  - GCS or local disk upload adapter  |  |  - storage.rules              |
|  - Optional server-side analysis API |  +-------------------------------+
+--------------------------------------+
```

See [ARCHITECTURE.md](ARCHITECTURE.md) and [SECURITY.md](SECURITY.md) for deeper technical details.

---

## Local Installation & Setup

### Prerequisites

- **Node.js** (v20+ recommended) and **npm**
- **Java JDK** (only required if running local Firebase Emulators via `npm run test:rules` or `npm run emulators:start`)
- **Google Chrome** (optional, required for headless browser checks in `npm run test:e2e`)

### 1. Clone and install dependencies

```bash
git clone <repository-url>
cd rastiq
npm install
```

### 2. Configure local environment variables

Copy the zero-billing local template to `.env.local` (never commit `.env.local`):

```bash
cp .env.local.example .env.local
```

RastIQ works locally **without** paid Google Cloud billing, Google Maps API keys, or external storage buckets:
- **Maps** automatically use free **Leaflet + OpenStreetMap** tiles when `VITE_GOOGLE_MAPS_API_KEY` is blank.
- **Image uploads** fall back to the local `./uploads` directory when `GCS_BUCKET_NAME` is blank.
- **Demo Mode** runs out of the box in `localStorage`, or you can connect to **Firebase Auth & Firestore Emulators**.

### 3. Run in local development mode

Option A — Express + Vite full-stack dev server:

```bash
npm run dev
```

Open `http://localhost:3000`.

Option B — With Firebase Auth & Firestore Emulators (in two terminals):

```bash
# Terminal 1: Start local Firebase Emulators
npm run emulators:start

# Terminal 2: Start RastIQ (with VITE_USE_FIREBASE_EMULATOR="true" in .env.local)
npm run dev
```

### 4. Production local build & start

```bash
npm run build
npm start
```

---

## Environment Configuration

Template files provided in the repository contain **only safe placeholder or local-dev values**:

- [`.env.example`](.env.example) — Complete variable reference for server runtime, storage, Firebase, maps, and rate limits
- [`.env.local.example`](.env.local.example) — Zero-billing local development + Firebase Emulator preset
- [`.env.staging.example`](.env.staging.example) — Staging deployment variable template
- [`.env.production.example`](.env.production.example) — Production deployment variable template

Key variables from `.env.example`:

```dotenv
# Server Runtime
NODE_ENV="development"
PORT="3000"
APP_URL="http://localhost:3000"
CORS_ALLOWED_ORIGINS=""

# Persistent Image Storage & Signed URL Security
GCS_BUCKET_NAME=""
LOCAL_UPLOADS_DIR="uploads"
UPLOAD_SIGNING_SECRET=""

# Firebase & Admin Provisioning
FIREBASE_PROJECT_ID=""
FIRESTORE_DATABASE_ID=""
VITE_FIREBASE_PROJECT_ID=""
VITE_FIREBASE_API_KEY=""
VITE_FIREBASE_AUTH_DOMAIN=""
VITE_FIREBASE_APP_ID=""
VITE_FIREBASE_DATABASE_ID=""
VITE_FIREBASE_STORAGE_BUCKET=""
VITE_FIREBASE_MESSAGING_SENDER_ID=""
ADMIN_BOOTSTRAP_SECRET=""

# Optional Server Photo Analysis Endpoint (Server-Side Only)
GEMINI_API_KEY=""
GEMINI_MODEL="gemini-4-hydrogen"
AI_REQUEST_TIMEOUT_MS="25000"

# Frontend Preview / Maps
VITE_FRONTEND_ONLY="false"
VITE_GOOGLE_MAPS_API_KEY=""
```

**Security Rules:**
- Never commit `.env`, `.env.local`, service account JSON credentials, or `ADMIN_BOOTSTRAP_SECRET` / `UPLOAD_SIGNING_SECRET` / `GEMINI_API_KEY`.
- Server-only secrets are never prefixed with `VITE_` and are excluded from the Vite client bundle (`dist/`).

---

## Testing & Verification

Run all verification checks locally:

```bash
# 1. TypeScript type-check across frontend, domain engine, and Express backend
npm run lint

# 2. Static security lint on firestore.rules
npm run lint:rules

# 3. Domain logic & HTTP API security unit/integration tests
npm test

# 4. Firebase Auth & Firestore Emulator security rules suite
npm run test:rules

# 5. Headless browser E2E & WCAG 2.1 A/AA accessibility checks (requires Chrome + Playwright)
npm run test:e2e

# 6. Production client + server build
npm run build
```

See [TESTING.md](TESTING.md) and [STAGING_VALIDATION.md](STAGING_VALIDATION.md) for detailed coverage notes.

---

## Current Deployment Limitations

The public deployment at **https://rastiq-preview-2026.web.app** is currently a **frontend-only preview** hosted on Firebase Hosting (Spark no-cost plan, project `rastiq-preview-2026`):

- **No Backend Server Deployed:** The Express backend (`server.ts` / Cloud Run) and Cloud Storage bucket (`GCS_BUCKET_NAME`) are not deployed because no active billing account is enabled.
- **Disabled Backend-Dependent Features in Public Preview:** Server-backed persistent image uploads (`/api/uploads/image`), signed upload retrieval (`/api/uploads/:filename`), admin provisioning (`POST /api/admin/bootstrap`), and optional server-side photo analysis endpoints are explicitly disabled (`VITE_FRONTEND_ONLY=true`) and labeled offline in the UI.
- **Available in Public Preview:** Landing experience, Demo Mode (`localStorage`) with interactive Pune accessibility corridors, Leaflet + OpenStreetMap mapping, personalized route comparison, and responsive WCAG-checked UI. Full-stack features (live uploads, persistent server storage, and authenticated API endpoints) work when running the Node/Express server locally or when deployed to Cloud Run with Firebase Blaze billing.
- **License:** [MIT License](LICENSE)

---

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md) for development workflow, verification requirements, and security guidelines.
