# RastIQ — Deployment Guide (`DEPLOYMENT.md`)

RastIQ supports two deployment topologies:
1. **Full-Stack Production / Staging on Google Cloud Run + Firebase** (requires an active GCP Billing Account).
2. **Frontend-Only Preview on Firebase Hosting (Spark / No-Cost Plan)** (works without billing, with backend Express APIs unavailable).

> **Safety Notice:** Never deploy to live staging/production, create paid resources, or overwrite existing Firestore data without explicit authorization and verified backups.

---

## 1. Billing & Service Feasibility Matrix

| Service | Works Without Billing? | Free Tier Exists? | Notes & Costs Beyond Free Quotas |
| :--- | :--- | :--- | :--- |
| **Firebase Hosting (Static SPA)** | **Yes (Spark Plan)** | Yes (10 GB storage, 360 MB/day transfer) | Serves `dist/` static frontend only; Cloud Run/Functions rewrites require Blaze billing. |
| **Firebase Authentication** | **Yes (Spark Plan)** | Yes (Email/Password, Google Sign-In) | Standard providers require no billing. |
| **Cloud Firestore** | **Yes (Spark Plan)** | Yes (1 GiB stored, 50k reads / 20k writes / 20k deletes per day) | Blaze billing required only above Spark quotas or for multi-database / scheduled exports. |
| **Google Cloud Run** | **No** | Yes (2M requests, 360k vCPU-sec, 180k GiB-sec/month) | Requires an active billing account linked to the project before `run.googleapis.com` can be used. |
| **Cloud Build** | **No** | Yes (120 build-minutes/day) | Requires an active billing account. |
| **Artifact Registry** | **No** | Yes (0.5 GB storage/month) | Requires an active billing account. |
| **Secret Manager** | **No** | Yes (6 active secret versions, 10k ops/month) | Requires an active billing account. |
| **Cloud Storage / Firebase Storage** | **No** | Legacy/Blaze-gated | Requires Blaze (active billing account) for Cloud Storage buckets. |
| **Gemini API (`GEMINI_API_KEY`)** | **Yes (Google AI Studio Free Tier)** | Yes (rate-limited) | Free-tier key works from a local server (`npm run dev`), **not** from static Firebase Hosting without a backend. |

---

## 2. Pre-Deployment Validation

Run all local verification gates (also enforced in [.github/workflows/ci-cd.yml](file:///Users/kshitijrenge/Downloads/rastiq/.github/workflows/ci-cd.yml) and [Dockerfile](file:///Users/kshitijrenge/Downloads/rastiq/Dockerfile)):

```bash
npm ci
npm run lint
npm run lint:rules
npm test
npm run test:rules
npm run build
npm run test:e2e
```

---

## 3. Option A — Full-Stack Deployment (Cloud Run + Firebase + GCS) [Requires Active Billing]

### 3.1 Enable APIs & Create Artifact Registry Repository (Explicit User Approval Required)
1. Link an active billing account to a **dedicated** RastIQ staging/production project (never reuse unrelated personal projects).
2. Enable required APIs: `run.googleapis.com`, `cloudbuild.googleapis.com`, `artifactregistry.googleapis.com`, `secretmanager.googleapis.com`, `storage.googleapis.com`, `firestore.googleapis.com`, `generativelanguage.googleapis.com`.
3. Create an Artifact Registry Docker repository:
   ```bash
   gcloud artifacts repositories create rastiq \
     --project=<PROJECT_ID> \
     --location=asia-south1 \
     --repository-format=docker \
     --quiet
   ```

### 3.2 Deploy Firebase Rules & Indexes
```bash
npx firebase-tools@latest deploy \
  --only firestore:rules,firestore:indexes,storage \
  --project <PROJECT_ID> \
  --non-interactive
```

### 3.3 Provision Secrets (Google Secret Manager)
```bash
printf "%s" "<YOUR_GEMINI_API_KEY>" | gcloud secrets create GEMINI_API_KEY --project=<PROJECT_ID> --data-file=- --quiet
openssl rand -hex 32 | gcloud secrets create UPLOAD_SIGNING_SECRET --project=<PROJECT_ID> --data-file=- --quiet
openssl rand -hex 24 | gcloud secrets create ADMIN_BOOTSTRAP_SECRET --project=<PROJECT_ID> --data-file=- --quiet
```
Grant the Cloud Run runtime service account `roles/secretmanager.secretAccessor`, `roles/storage.objectAdmin` (scoped to `<BUCKET_NAME>`), and `roles/datastore.user`.

### 3.4 Build Container & Deploy to Cloud Run
Using [cloudbuild.yaml](file:///Users/kshitijrenge/Downloads/rastiq/cloudbuild.yaml) ensures `VITE_FIREBASE_*` public client variables are baked into `dist/` for the target project:

```bash
gcloud builds submit . \
  --project=<PROJECT_ID> \
  --region=asia-south1 \
  --config=cloudbuild.yaml \
  --quiet \
  --substitutions="_IMAGE_URI=asia-south1-docker.pkg.dev/<PROJECT_ID>/rastiq/rastiq-staging:v1,_VITE_FIREBASE_PROJECT_ID=<PROJECT_ID>,_VITE_FIREBASE_API_KEY=<WEB_API_KEY>,_VITE_FIREBASE_AUTH_DOMAIN=<PROJECT_ID>.firebaseapp.com,_VITE_FIREBASE_APP_ID=<WEB_APP_ID>,_VITE_FIREBASE_DATABASE_ID=(default),_VITE_FIREBASE_STORAGE_BUCKET=<BUCKET_NAME>,_VITE_FIREBASE_MESSAGING_SENDER_ID=<SENDER_ID>"

gcloud run deploy rastiq-staging \
  --project=<PROJECT_ID> \
  --image=asia-south1-docker.pkg.dev/<PROJECT_ID>/rastiq/rastiq-staging:v1 \
  --region=asia-south1 \
  --allow-unauthenticated \
  --min-instances=0 \
  --max-instances=5 \
  --timeout=60 \
  --quiet \
  --set-env-vars="NODE_ENV=production,FIREBASE_PROJECT_ID=<PROJECT_ID>,FIRESTORE_DATABASE_ID=(default),GCS_BUCKET_NAME=<BUCKET_NAME>" \
  --set-secrets="GEMINI_API_KEY=GEMINI_API_KEY:latest,UPLOAD_SIGNING_SECRET=UPLOAD_SIGNING_SECRET:latest,ADMIN_BOOTSTRAP_SECRET=ADMIN_BOOTSTRAP_SECRET:latest"
```
Verify `/api/health`:
```bash
curl -fsS https://<SERVICE_URL>/api/health
```

### 3.5 First Administrator Provisioning
Sign in via `/auth` with a verified email, then call `POST /api/admin/bootstrap`:
```bash
curl -X POST https://<SERVICE_URL>/api/admin/bootstrap \
  -H "Authorization: Bearer <FIREBASE_ID_TOKEN>" \
  -H "Content-Type: application/json" \
  -d '{"bootstrapSecret":"<ADMIN_BOOTSTRAP_SECRET>"}'
```
Rotate or remove `ADMIN_BOOTSTRAP_SECRET` afterward.

---

## 4. Option B — Frontend-Only Preview on Firebase Hosting (Spark Plan / Zero Billing)

[firebase.json](file:///Users/kshitijrenge/Downloads/rastiq/firebase.json) includes a `hosting` block serving `dist/` with SPA rewrites:
```bash
npm run build
npx firebase-tools@latest deploy --only hosting,firestore:rules,firestore:indexes --project <SPARK_STAGING_PROJECT_ID> --non-interactive
```

**Important Limitations of Frontend-Only Preview:**
- Express backend routes (`/api/health`, `/api/uploads/*`, `/api/ai/*`, `/api/admin/bootstrap`, `/api/reports/:id/verify`) are **not** deployed and remain unavailable.
- **Persistent image uploads and Gemini AI analysis are disabled** (manual observation entry and Leaflet + OpenStreetMap routing still work, and Firebase Auth + Firestore work on Spark).
- **Do not** treat a frontend-only Firebase Hosting preview as a complete production deployment.

---

## 5. Backup & Rollback Procedures
- **Cloud Run Rollback:** `gcloud run services update-traffic rastiq-staging --project=<PROJECT_ID> --region=asia-south1 --to-revisions=<PREVIOUS_REVISION>=100 --quiet`
- **Firestore Backups:** Schedule Cloud Firestore exports to a backup GCS bucket (`gcloud firestore export gs://<BACKUP_BUCKET> --project=<PROJECT_ID>`).
- **Storage Retention:** Configure a Cloud Storage lifecycle policy aligned with the 180-day `retentionDays` object metadata.
