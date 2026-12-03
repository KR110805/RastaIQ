#!/usr/bin/env bash
set -euo pipefail

# RastIQ Staging Deployment Script
# Usage:
#   STAGING_PROJECT_ID="rastiq-staging-xxxx" \
#   STAGING_GCS_BUCKET="rastiq-staging-evidence" \
#   VITE_FIREBASE_API_KEY="..." \
#   VITE_FIREBASE_APP_ID="..." \
#   VITE_FIREBASE_MESSAGING_SENDER_ID="..." \
#   ./scripts/deploy-staging.sh

: "${STAGING_PROJECT_ID:?STAGING_PROJECT_ID is required}"
: "${STAGING_GCS_BUCKET:?STAGING_GCS_BUCKET is required}"
: "${VITE_FIREBASE_API_KEY:?VITE_FIREBASE_API_KEY is required}"
: "${VITE_FIREBASE_APP_ID:?VITE_FIREBASE_APP_ID is required}"

REGION="${STAGING_REGION:-asia-south1}"
SERVICE_NAME="${STAGING_SERVICE_NAME:-rastiq-staging}"
ARTIFACT_REPO="${STAGING_ARTIFACT_REPO:-rastiq}"
DATABASE_ID="${FIRESTORE_DATABASE_ID:-(default)}"
IMAGE_URI="${REGION}-docker.pkg.dev/${STAGING_PROJECT_ID}/${ARTIFACT_REPO}/${SERVICE_NAME}:$(date +%Y%m%d-%H%M%S)"

# Guard against accidental production overwrite
if [[ "${STAGING_PROJECT_ID}" == "gen-lang-client-0577871396" || "${STAGING_PROJECT_ID}" == *"prod"* ]]; then
  echo "ERROR: Refusing to run staging deployment against production-like project '${STAGING_PROJECT_ID}'." >&2
  exit 1
fi

echo "==> 1. Running local validation gates..."
npm run lint
npm run lint:rules
npm test
npm run build

echo "==> 2. Deploying Firestore rules, indexes, and Storage rules to staging (${STAGING_PROJECT_ID})..."
npx firebase-tools@latest deploy \
  --only firestore:rules,firestore:indexes,storage \
  --project "${STAGING_PROJECT_ID}" \
  --non-interactive

echo "==> 3. Building staging container image via Cloud Build..."
gcloud builds submit \
  --project "${STAGING_PROJECT_ID}" \
  --region "${REGION}" \
  --config cloudbuild.yaml \
  --quiet \
  --substitutions="_IMAGE_URI=${IMAGE_URI},_VITE_FIREBASE_PROJECT_ID=${STAGING_PROJECT_ID},_VITE_FIREBASE_API_KEY=${VITE_FIREBASE_API_KEY},_VITE_FIREBASE_AUTH_DOMAIN=${STAGING_PROJECT_ID}.firebaseapp.com,_VITE_FIREBASE_APP_ID=${VITE_FIREBASE_APP_ID},_VITE_FIREBASE_DATABASE_ID=${DATABASE_ID},_VITE_FIREBASE_STORAGE_BUCKET=${STAGING_PROJECT_ID}.firebasestorage.app,_VITE_FIREBASE_MESSAGING_SENDER_ID=${VITE_FIREBASE_MESSAGING_SENDER_ID:-},_VITE_GOOGLE_MAPS_API_KEY=${VITE_GOOGLE_MAPS_API_KEY:-}" \
  .

echo "==> 4. Deploying Cloud Run staging service (${SERVICE_NAME})..."
gcloud run deploy "${SERVICE_NAME}" \
  --project "${STAGING_PROJECT_ID}" \
  --image "${IMAGE_URI}" \
  --region "${REGION}" \
  --allow-unauthenticated \
  --min-instances 0 \
  --max-instances 5 \
  --timeout 60 \
  --quiet \
  --set-env-vars "NODE_ENV=production,FIREBASE_PROJECT_ID=${STAGING_PROJECT_ID},FIRESTORE_DATABASE_ID=${DATABASE_ID},GCS_BUCKET_NAME=${STAGING_GCS_BUCKET}" \
  --set-secrets "GEMINI_API_KEY=GEMINI_API_KEY:latest,UPLOAD_SIGNING_SECRET=UPLOAD_SIGNING_SECRET:latest,ADMIN_BOOTSTRAP_SECRET=ADMIN_BOOTSTRAP_SECRET:latest"

STAGING_URL="$(gcloud run services describe "${SERVICE_NAME}" --project "${STAGING_PROJECT_ID}" --region "${REGION}" --format='value(status.url)' --quiet)"
echo "==> 5. Staging deployed at: ${STAGING_URL}"
curl -fsS "${STAGING_URL}/api/health"
echo ""
