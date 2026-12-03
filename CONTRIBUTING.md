# Contributing to RastIQ

Thank you for contributing to **RastIQ** (*Know Before You Go*), a community-driven pedestrian accessibility mapping platform.

---

## Development Setup

1. Fork or branch from `main`.
2. Install dependencies:
   ```bash
   npm install
   ```
3. Copy the local environment template:
   ```bash
   cp .env.local.example .env.local
   ```
4. Start the local server:
   ```bash
   npm run dev
   ```

---

## Required Checks Before Opening a Pull Request

Every change must pass all local verification commands:

```bash
npm run lint        # TypeScript check (tsc --noEmit)
npm run lint:rules  # Static security lint for firestore.rules
npm test            # Domain & backend security tests
npm run test:rules  # Firebase Auth + Firestore Emulator rules suite
npm run test:e2e    # Playwright + Axe WCAG 2.1 A/AA E2E suite
npm run build       # Vite client build + esbuild server build
```

---

## Security & Privacy Guidelines

1. **Never commit secrets or local artifacts:**
   - Do not commit `.env`, `.env.local`, service account JSON keys, private keys, tokens, `uploads/`, `.firebase/`, or `dist/` build artifacts.
   - Never expose server-only environment variables with a `VITE_` prefix.
2. **Preserve Firestore & Storage security rules:**
   - Keep default-deny rules intact in [`firestore.rules`](firestore.rules) and [`storage.rules`](storage.rules).
   - Any rule change must pass `npm run lint:rules` and be covered by emulator tests in [`tests/firestoreRules.emulator.mjs`](tests/firestoreRules.emulator.mjs).
3. **Accessibility First:**
   - Maintain keyboard navigability, semantic landmarks/alerts (`role="alert"`), and WCAG 2.1 AA contrast compliance verified by `npm run test:e2e`.
4. **Community Trust Invariants:**
   - Imported OpenStreetMap segments must never default directly to `verified_accessible`.
   - Verification consensus requires independent peer confirmations or moderator/admin confirmation (`{reportId}_{uid}`), never author self-confirmation.
