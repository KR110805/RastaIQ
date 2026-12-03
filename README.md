# RastIQ — Know Before You Go

**A community-driven pedestrian accessibility mapping platform.**

- **Live Web App:** https://rastiq-preview-2026.web.app
- **Backend API (Cloud Run):** https://rastiq-api-207883835412.asia-south1.run.app
- **Initial Mapping Area:** Pune, Maharashtra, India

---

## The Problem

Standard navigation apps optimize for distance or vehicle speed, ignoring ground-level barriers such as blocked curb ramps, broken footpaths, construction debris, narrow passages, and missing crossings. For wheelchair users, older adults, caregivers, and pedestrians with temporary mobility needs, a single impassable 20-meter segment can break an entire journey.

## What RastIQ Does

RastIQ models urban walkways as a **Living Accessibility Graph** (`routeSegments`) updated by community field reports:

1. **Report Barriers:** Contributors pin street conditions with severity, duration (temporary vs. permanent), affected mobility profiles, and optional photo evidence (with EXIF GPS/device metadata stripped on upload).
2. **Community Verification:** Independent peer confirmations or moderator reviews govern status transitions (`{reportId}_{uid}` deterministic records prevent duplicate self-votes).
3. **Compare Accessible Routes:** A client-side graph router compares candidate pedestrian paths across mobility profiles (`wheelchair_user`, `limited_mobility`, `elderly_pedestrian`, `general_pedestrian`), explaining tradeoffs instead of showing opaque scores.
4. **Proof of Resolution:** Contributors attach follow-up photos for side-by-side moderator inspection before reopening cleared segments.

---

## Key Features

- **Interactive Accessibility Map (`/map`):** Color-coded pedestrian segments with **Leaflet + OpenStreetMap** (zero-billing default) or optional Google Maps JS API.
- **Personalized Route Comparison (`/routes`):** Side-by-side accessible vs. shortest route ranking with hazard explanations.
- **Community Issue Reporter (`/scanner`):** Street evidence upload, GPS segment snapping, and nearby duplicate detection.
- **Community Verification Queue (`/verify`):** Auditable peer corroboration and dispute workflow.
- **Report Detail & Resolution (`/reports/:id`):** Append-only status history, community comments, abuse flagging, and before/after resolution evidence.
- **Demo Mode & Role-Based Workspace (`/demo`, `/dashboard`, `/admin`):** Offline-capable `localStorage` Pune demo alongside Firebase Auth/Firestore + Express backend.

---

## Technology Stack

- **Frontend:** React 19, TypeScript, Vite 8, React Router 7, Tailwind CSS v4, Lucide Icons
- **Maps & Routing:** Leaflet + OpenStreetMap, custom Haversine & DFS Living Accessibility Graph (`src/domain/accessibilityGraph.ts`), OpenStreetMap Overpass importer (`src/domain/osmImporter.ts`)
- **Backend:** Node.js, Express 4 (`server.ts`), Zod validation, sliding-window rate limiting
- **Data & Storage:** Firebase Authentication, Cloud Firestore (`firestore.rules` & `firestore.indexes.json`), Google Cloud Storage (`rastiq-preview-2026-evidence`) with HMAC-signed URLs and local `./uploads` fallback
- **Testing:** TypeScript (`tsc --noEmit`), ESLint (`@firebase/eslint-plugin-security-rules`), `tsx --test`, Firebase Auth/Firestore Emulators, Playwright + `@axe-core/playwright` (WCAG 2.1 A/AA)

---

## Local Setup

### Prerequisites
- **Node.js** (v20+) and **npm**
- **Java JDK** (only for `npm run test:rules` / `npm run emulators:start`)

### Run Locally
```bash
git clone https://github.com/KR110805/RastaIQ.git
cd RastaIQ
npm install
cp .env.local.example .env.local
npm run dev
```
Open `http://localhost:3000`. RastIQ runs locally without paid cloud billing (uses `localStorage` Demo Mode or local Firebase Emulators, `./uploads`, and Leaflet + OpenStreetMap).

### Run Tests & Build
```bash
npm run lint        # TypeScript check
npm run lint:rules  # Static security lint on firestore.rules
npm test            # Domain & server security unit/integration tests
npm run test:rules  # Firebase Auth + Firestore Emulator rules suite
npm run build       # Production Vite + esbuild bundle
npm run test:e2e    # Playwright + Axe WCAG 2.1 A/AA E2E suite
```

---

## Known Limitations

- **Firebase Authentication Activation Pending:** Live Firebase sign-up/sign-in (`Email/Password` and `Google`) on `rastiq-preview-2026` requires accepting Firebase Terms of Service and enabling sign-in providers in Firebase Console before authenticated live Firestore writes and GCS uploads can be exercised by end users.
- **Demo Mode Available:** Until live sign-in is enabled in Firebase Console, evaluators can explore all mapping, reporting, verification, and route-comparison workflows in **Demo Mode** at https://rastiq-preview-2026.web.app.

---

## License

Licensed under the [MIT License](LICENSE).
