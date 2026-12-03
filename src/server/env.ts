import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export interface ServerConfig {
  nodeEnv: 'development' | 'production' | 'test';
  isProd: boolean;
  port: number;
  geminiApiKey: string | null;
  geminiModel: string;
  aiTimeoutMs: number;
  firebaseProjectId: string;
  firestoreDatabaseId: string;
  gcsBucketName: string | null;
  localUploadsDir: string;
  corsAllowedOrigins: string[];
  signingSecret: string;
  allowUnauthenticatedDemoAi: boolean;
  adminBootstrapSecret: string | null;
  rateLimitWindowMs: number;
  rateLimitMaxAi: number;
  rateLimitMaxUpload: number;
  rateLimitMaxGeneral: number;
}

function readDefaultFirebaseConfig(): { projectId: string; firestoreDatabaseId: string } {
  try {
    const cfgPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
    if (fs.existsSync(cfgPath)) {
      const parsed = JSON.parse(fs.readFileSync(cfgPath, 'utf8')) as {
        projectId?: string;
        firestoreDatabaseId?: string;
      };
      return {
        projectId: parsed.projectId || '',
        firestoreDatabaseId: parsed.firestoreDatabaseId || '(default)',
      };
    }
  } catch {
    // Ignore read error
  }
  return { projectId: '', firestoreDatabaseId: '(default)' };
}

function parsePositiveInt(raw: string | undefined, fallback: number): number {
  const n = Number(raw);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : fallback;
}

export function loadServerConfig(): { config: ServerConfig; warnings: string[] } {
  const warnings: string[] = [];
  const rawEnv = (process.env.NODE_ENV || 'development').toLowerCase();
  const nodeEnv: ServerConfig['nodeEnv'] =
    rawEnv === 'production' ? 'production' : rawEnv === 'test' ? 'test' : 'development';
  const isProd = nodeEnv === 'production';

  const port = parsePositiveInt(process.env.PORT, 3000);

  const rawGeminiKey = process.env.GEMINI_API_KEY?.trim() || '';
  const geminiApiKey =
    rawGeminiKey && rawGeminiKey !== 'MY_GEMINI_API_KEY' ? rawGeminiKey : null;
  if (!geminiApiKey) {
    warnings.push('GEMINI_API_KEY is not configured; AI scan and resolution comparison will return 503.');
  }

  const geminiModel = (process.env.GEMINI_MODEL || 'gemini-4-hydrogen').trim();
  const aiTimeoutMs = parsePositiveInt(process.env.AI_REQUEST_TIMEOUT_MS, 25000);

  const defaultFb = readDefaultFirebaseConfig();
  const firebaseProjectId =
    process.env.FIREBASE_PROJECT_ID?.trim() ||
    process.env.GOOGLE_CLOUD_PROJECT?.trim() ||
    defaultFb.projectId;
  const isCustomProject = Boolean(defaultFb.projectId && firebaseProjectId !== defaultFb.projectId);
  const firestoreDatabaseId =
    process.env.FIRESTORE_DATABASE_ID?.trim() ||
    (isCustomProject ? '(default)' : defaultFb.firestoreDatabaseId || '(default)');

  const gcsBucketName =
    process.env.GCS_BUCKET_NAME?.trim() ||
    process.env.FIREBASE_STORAGE_BUCKET?.trim() ||
    null;

  if (isProd && !gcsBucketName) {
    warnings.push(
      'GCS_BUCKET_NAME is not configured in production; falling back to local filesystem uploads (ephemeral on Cloud Run).'
    );
  }

  const localUploadsDir = path.resolve(
    process.cwd(),
    process.env.LOCAL_UPLOADS_DIR?.trim() || 'uploads'
  );

  const origins = new Set<string>();
  if (process.env.APP_URL?.trim()) {
    origins.add(process.env.APP_URL.trim().replace(/\/$/, ''));
  }
  if (process.env.CORS_ALLOWED_ORIGINS?.trim()) {
    for (const o of process.env.CORS_ALLOWED_ORIGINS.split(',')) {
      const clean = o.trim().replace(/\/$/, '');
      if (clean) origins.add(clean);
    }
  }
  if (!isProd) {
    origins.add(`http://localhost:${port}`);
    origins.add(`http://127.0.0.1:${port}`);
    origins.add('http://localhost:3000');
    origins.add('http://127.0.0.1:3000');
  }

  let signingSecret = process.env.UPLOAD_SIGNING_SECRET?.trim() || '';
  if (!signingSecret) {
    signingSecret = crypto.randomBytes(32).toString('hex');
    if (isProd) {
      warnings.push(
        'UPLOAD_SIGNING_SECRET not set; generated ephemeral per-process secret (signed URLs will invalidate on container restart).'
      );
    }
  }

  const allowUnauthenticatedDemoAi =
    process.env.ALLOW_UNAUTHENTICATED_DEMO_AI === 'true' && !isProd;
  if (process.env.ALLOW_UNAUTHENTICATED_DEMO_AI === 'true' && isProd) {
    warnings.push(
      'ALLOW_UNAUTHENTICATED_DEMO_AI is ignored in production; Firebase authentication is mandatory for AI endpoints.'
    );
  }

  const adminBootstrapSecret = process.env.ADMIN_BOOTSTRAP_SECRET?.trim() || null;

  return {
    config: {
      nodeEnv,
      isProd,
      port,
      geminiApiKey,
      geminiModel,
      aiTimeoutMs,
      firebaseProjectId,
      firestoreDatabaseId,
      gcsBucketName,
      localUploadsDir,
      corsAllowedOrigins: Array.from(origins),
      signingSecret,
      allowUnauthenticatedDemoAi,
      adminBootstrapSecret,
      rateLimitWindowMs: parsePositiveInt(process.env.RATE_LIMIT_WINDOW_MS, 60_000),
      rateLimitMaxAi: parsePositiveInt(process.env.RATE_LIMIT_MAX_AI, 20),
      rateLimitMaxUpload: parsePositiveInt(process.env.RATE_LIMIT_MAX_UPLOAD, 30),
      rateLimitMaxGeneral: parsePositiveInt(process.env.RATE_LIMIT_MAX_GENERAL, 120),
    },
    warnings,
  };
}
