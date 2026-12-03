# RastIQ — Environment Configuration (`ENVIRONMENT.md`)

All environment variables are documented in [.env.example](file:///Users/kshitijrenge/Downloads/rastiq/.env.example), with environment-specific templates in [.env.local.example](file:///Users/kshitijrenge/Downloads/rastiq/.env.local.example), [.env.staging.example](file:///Users/kshitijrenge/Downloads/rastiq/.env.staging.example), and [.env.production.example](file:///Users/kshitijrenge/Downloads/rastiq/.env.production.example), parsed in [src/server/env.ts](file:///Users/kshitijrenge/Downloads/rastiq/src/server/env.ts). Never commit `.env` or `.env.local` files containing real secrets.

## Server-Side Variables (Never Exposed to Browser)

| Variable | Default | Required in Prod | Description |
| :--- | :--- | :--- | :--- |
| `NODE_ENV` | `development` | Yes (`production`) | Enables production static serving (`dist/`), HSTS header, and strict auth enforcement. |
| `PORT` | `3000` | Yes (injected by Cloud Run) | HTTP listen port for Express. |
| `APP_URL` | — | Yes | Primary public origin allowed by CORS (e.g., `https://rastiq.example.com`). |
| `CORS_ALLOWED_ORIGINS` | `""` | Optional | Comma-separated additional allowed origins for `/api/*` requests. |
| `GEMINI_API_KEY` | — | Recommended | Google Gemini API key used by `/api/ai/*`. If omitted, AI endpoints return `503 GEMINI_NOT_CONFIGURED`. |
| `GEMINI_MODEL` | `gemini-4-hydrogen` | Optional | Target Gemini model ID passed to `@google/genai`. |
| `AI_REQUEST_TIMEOUT_MS` | `25000` | Optional | Timeout per Gemini API attempt in milliseconds. |
| `FIREBASE_PROJECT_ID` | From `firebase-applet-config.json` | Optional | Firebase/GCP project ID for Admin SDK token verification and Firestore. |
| `GCS_BUCKET_NAME` | — | Yes (for Cloud Run persistence) | Google Cloud Storage / Firebase Storage bucket name for persistent uploaded photos. Falls back to `FIREBASE_STORAGE_BUCKET`. |
| `LOCAL_UPLOADS_DIR` | `uploads` | Optional (local dev) | Local directory used when `GCS_BUCKET_NAME` / GCP credentials are absent. |
| `UPLOAD_SIGNING_SECRET` | Random ephemeral per boot | Yes | 32+ byte hex secret for HMAC-SHA256 signed upload access URLs. |
| `ADMIN_BOOTSTRAP_SECRET` | — | Optional (initial setup) | One-time secret protecting `POST /api/admin/bootstrap` for provisioning the first administrator. |
| `RATE_LIMIT_WINDOW_MS` | `60000` | Optional | Sliding rate-limit window duration (ms). |
| `RATE_LIMIT_MAX_AI` | `20` | Optional | Max `/api/ai/*` requests per user/IP per window. |
| `RATE_LIMIT_MAX_UPLOAD` | `30` | Optional | Max `/api/uploads/image` requests per user/IP per window. |
| `RATE_LIMIT_MAX_GENERAL` | `120` | Optional | Max `/api/*` requests per user/IP per window. |
| `ALLOW_UNAUTHENTICATED_DEMO_AI` | `false` | Never in prod | When `'true'` in non-production, permits Demo Mode testing of `/api/ai/*` without Firebase sign-in. Ignored when `NODE_ENV=production`. |

## Client-Side Variables (Bundled by Vite — Public Only, Never Put Secrets Here)

| Variable | Default | Required | Description |
| :--- | :--- | :--- | :--- |
| `VITE_FIREBASE_PROJECT_ID` | From `firebase-applet-config.json` | Staging/Prod override | Target Firebase project ID baked into client bundle (`cloudbuild.yaml`). |
| `VITE_FIREBASE_API_KEY` | From `firebase-applet-config.json` | Staging/Prod override | Public Firebase Web API key for the target project. |
| `VITE_FIREBASE_AUTH_DOMAIN` | `<projectId>.firebaseapp.com` | Staging/Prod override | Firebase Auth domain for Google/Email sign-in. |
| `VITE_FIREBASE_APP_ID` | From `firebase-applet-config.json` | Staging/Prod override | Public Firebase Web App ID. |
| `VITE_FIREBASE_DATABASE_ID` | `(default)` (for custom project) | Optional | Target Firestore database ID in client SDK. |
| `VITE_FIREBASE_STORAGE_BUCKET` | `<projectId>.firebasestorage.app` | Optional | Firebase Storage bucket reference. |
| `VITE_FIREBASE_MESSAGING_SENDER_ID` | From `firebase-applet-config.json` | Optional | Firebase sender ID. |
| `VITE_GOOGLE_MAPS_API_KEY` | — | Optional | Browser-scoped Google Maps JS API key. When omitted, `AccessibilityMapCanvas` automatically renders Leaflet + OpenStreetMap tiles. |
| `VITE_USE_FIREBASE_EMULATOR` | `false` | Optional (local dev) | When `'true'`, connects Firebase Web Auth and Firestore SDKs to local emulators (`127.0.0.1:9099` / `127.0.0.1:8080`). |
| `VITE_FIREBASE_AUTH_EMULATOR_URL` | `http://127.0.0.1:9099` | Optional (local dev) | Local Auth Emulator URL used when `VITE_USE_FIREBASE_EMULATOR=true`. |
| `VITE_FIRESTORE_EMULATOR_HOST` | `127.0.0.1:8080` | Optional (local dev) | Local Firestore Emulator host:port used when `VITE_USE_FIREBASE_EMULATOR=true`. |
| `DISABLE_HMR` | `false` | Optional | Disables Vite HMR and file watching when `'true'`. |
