# RastIQ — System Architecture (`ARCHITECTURE.md`)

## 1. Architectural Overview

RastIQ is a modular full-stack web application designed around a **Living Accessibility Graph**, **server-side Gemini multimodal analysis**, **Firebase Auth & Cloud Firestore**, and **Google Cloud Storage / Cloud Run** hosting.

```text
+------------------------------------------------------------------------------+
|                         Browser Client (React 19 + TS)                       |
|                                                                              |
|  - Route-split Pages (React.lazy): Landing, Auth, Dashboard, Map, Scanner,   |
|    RouteComparison, Verification, ReportDetail, Profile, Admin, GuidedDemo   |
|  - State Layer: RastIQContext                                                |
|      * Demo Workspace (localStorage: synthetic Pune dataset, isolated)       |
|      * Live Firebase Mode (Firestore onSnapshot with limit(200))             |
|  - Domain Engine (src/domain/):                                              |
|      * accessibilityGraph.ts (Haversine, point-to-segment snap, freshness,   |
|        duplicate detection, consensus, DFS personalized route comparison)    |
|      * osmImporter.ts (Overpass OSM pedestrian validator & attribute mapper) |
|      * aiValidation.ts (Zod schema & base64 validation)                      |
|  - Maps: AccessibilityMapCanvas (@vis.gl/react-google-maps + Leaflet/OSM)    |
+--------------------+----------------------------------+----------------------+
                     |                                  |
     HTTPS + Bearer  |                                  | Firebase Web SDK
     Firebase ID     |                                  | (Email/Google Auth +
     Token (/api/*)  |                                  |  Firestore Rules)
                     v                                  v
+----------------------------------------+   +---------------------------------+
|      Express Server (server.ts)        |   |       Firebase Platform         |
|  - env.ts (config & startup checks)    |   |  - Firebase Authentication      |
|  - authMiddleware.ts (firebase-admin   |   |  - Cloud Firestore              |
|    verifyIdToken + /admins + claims)   |   |  - firestore.rules & indexes    |
|  - rateLimit.ts (sliding-window)       |   |  - storage.rules                |
|  - imageSecurity.ts (magic bytes +     |   +---------------------------------+
|    JPEG/PNG/WebP EXIF/metadata strip)  |
|  - storageAdapter.ts (GCS or local fs  |
|    + HMAC short-lived signed read URL) |
|  - logger.ts (JSON redacted logs)      |
|  - Static dist/ SPA in production      |
+--------------------+-------------------+
                     |
      @google/genai  | (Server-side GEMINI_API_KEY + timeout + Zod)
                     v
+----------------------------------------+
|      Google Gemini API                 |
|      (gemini-4-hydrogen)               |
+----------------------------------------+
```

---

## 2. Component Responsibilities

### 2.1 Frontend (`src/`)
- **Routing (`src/App.tsx`):** Code-split routes using `React.lazy` and `Suspense`, wrapped in `ErrorBoundary` and `RastIQProvider`.
- **Context (`src/context/RastIQContext.tsx`):** Isolates Demo Workspace (`isDemoMode`) from Live Firebase Mode (`usingFirestore`). Live writes attach the user's Firebase ID token (`getFirebaseIdToken()`) for backend API calls and enforce deterministic verification IDs (`${reportId}_${uid}`).
- **Protected Media Rendering (`src/components/SafeImage.tsx`):** Automatically fetches `/api/uploads/*` URLs with the signed-in user's Bearer token when no short-lived `?sig=` query parameter is present, revoking created Blob URLs on unmount.

### 2.2 Backend (`server.ts` & `src/server/`)
- **Environment & Startup (`src/server/env.ts`):** Validates configuration, enforces production safeguards (ignoring `ALLOW_UNAUTHENTICATED_DEMO_AI` when `NODE_ENV=production`), and logs warnings for missing optional integrations.
- **Authentication & RBAC (`src/server/authMiddleware.ts`):** Verifies Firebase ID tokens via `firebase-admin/auth`, checks `email_verified`, and resolves authoritative roles from Firebase Custom Claims or `/admins/{uid}`.
- **Image Pipeline (`src/server/imageSecurity.ts` & `src/server/storageAdapter.ts`):**
  1. Validates base64 format and 5 MB ceiling (`aiValidation.ts`).
  2. Verifies binary magic bytes (`FF D8 FF`, `89 50 4E 47`, `RIFF....WEBP`).
  3. Strips EXIF, XMP, IPTC, and comment segments to protect reporter/bystander privacy.
  4. Persists to Google Cloud Storage (`evidence/{filename}` with `ownerId` and `retentionDays` metadata) when `GCS_BUCKET_NAME` and GCP credentials exist, or local `./uploads/` with `.meta.json` in local dev.
  5. Issues short-lived HMAC-SHA256 signed proxy URLs and requires authentication or valid signature on `GET /api/uploads/:filename`.
- **AI Endpoints (`server.ts`):** Wraps `@google/genai` calls in explicit timeouts (`AI_REQUEST_TIMEOUT_MS`), 2-attempt retry, Zod schema enforcement, and safe HTTP error codes (`503`, `504`, `429`, `502`).

### 2.3 Database & Storage Rules
- **`firestore.rules`:** Enforces schema validation, PII isolation (`/users/{uid}` vs `/publicProfiles/{uid}`), deterministic 1-vote-per-user verifications, non-author confirmation checks, moderator-gated terminal state updates (`resolved`, `verified`, `rejected`), and `/abuseReports`.
- **`storage.rules`:** Enforces verified-user reads, owner-tagged <= 5 MB image writes, and owner/admin deletions for `evidence/{filename}`.
