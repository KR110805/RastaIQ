# RastIQ — Testing & Verification Guide (`TESTING.md`)

## 1. Automated Verification Commands

| Command | Scope | Tooling |
| :--- | :--- | :--- |
| `npm run lint` | TypeScript compilation across frontend, domain, and server | `tsc --noEmit` |
| `npm run lint:rules` | Static security audit of `firestore.rules` | `eslint` + `@firebase/eslint-plugin-security-rules` |
| `npm test` | Domain unit tests + HTTP API security integration tests | `tsx --test src/domain/*.test.ts src/server/*.test.ts` |
| `npm run test:rules` | Real Auth + Firestore Emulator security rules tests | `firebase emulators:exec` + `tests/firestoreRules.emulator.mjs` |
| `npm run test:e2e` | Headless Chrome E2E security + Axe WCAG A/AA tests | `playwright` + `@axe-core/playwright` (`tests/browser.e2e.mjs`) |
| `npm run build` | Production Vite client bundle (`dist/`) + esbuild server bundle (`dist-server/server.mjs`) | `vite` + `esbuild` |

---

## 2. Current Automated Test Coverage (17 Tests)

### Domain & Geospatial (`src/domain/accessibilityGraph.test.ts`, `osmImporter.test.ts`)
- `haversineMeters`: Validates Pune geodesic distance calculation.
- `evaluateSegmentFreshness`: Confirms unknown segments never appear fresh and temporary obstructions expire faster (24h/72h) than permanent infrastructure (30d/90d).
- `detectPotentialDuplicates`: Matches open same-category reports within 75m/72h while ignoring resolved reports.
- `evaluateVerificationOutcome`: Requires 2 independent community confirmations or 1 moderator/admin vote; deduplicates repeated votes by the same `userId`.
- `computeCandidateRoutes`: Verifies wheelchair rerouting around blocked FC Road segment and automatic return to the shorter route once resolved.
- `findNearestSegment` / `pointToSegmentMeters`: Confirms GPS snapping within 45m and rejection of distant unrelated roads.
- `importOsmPedestrianNetwork`: Verifies OSM Overpass tag mapping, ODbL attribution, and strict rule that unverified OSM imports never default to `verified_accessible`.

### AI & Input Validation (`src/domain/aiValidation.test.ts`)
- `parseAndValidateGeminiAnalysis`: Enforces `requires_human_verification: true`, clamps confidence to `<= 0.95`, populates default uncertainty, and rejects malformed payloads.
- `parseAndValidateResolutionComparison`: Enforces `human_confirmation_required: true` and default uncertainty notes.
- `validateBase64Image` & `sanitizeUserText`: Validates MIME/size bounds and strips angle brackets/control characters.

### Server Security & Storage (`src/server/server.test.ts`)
- `imageSecurity`: Verifies JPEG/PNG/WebP magic bytes, rejects spoofed SVG payloads, and strips JPEG `APP1` (EXIF/GPS) and PNG `eXIf` metadata chunks.
- `storageAdapter`: Verifies HMAC-SHA256 signed upload access tokens, expiration enforcement, and filename tamper rejection.
- **HTTP API Security Integration (`createApp`):**
  - Verifies `/api/health` returns `200` with security headers (`X-Content-Type-Options`, `X-Frame-Options`).
  - Verifies untrusted CORS `Origin` returns `403 CORS_DENIED`.
  - Verifies unauthenticated calls to `/api/uploads/image`, `/api/uploads/:filename`, `/api/ai/analyze-image`, and `/api/admin/bootstrap` return `401`.
  - Verifies invalid filename returns `400`.
  - Verifies AI endpoint magic-byte validation (`400`), missing API key fallback (`503 GEMINI_NOT_CONFIGURED`), and sliding-window rate limiting (`429` + `Retry-After`).

---

## 3. Not Yet Automated (Requires External Emulator / Live Environment)
- **Firebase Emulator Rules Unit Tests:** Testing `security_spec.md` ("Dirty Dozen" attack payloads) against a running Firestore Emulator with `@firebase/rules-unit-testing`.
- **Live Gemini API Integration:** Requires a valid `GEMINI_API_KEY`.
- **Live GCS Bucket Persistence:** Requires a provisioned `GCS_BUCKET_NAME` and Google Cloud credentials.
- **End-to-End Browser / Accessibility Audit:** Automated Playwright/Axe keyboard and screen-reader checks against the running UI.
