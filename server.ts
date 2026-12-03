import 'dotenv/config';
import crypto from 'node:crypto';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import express, { type NextFunction, type Request, type Response } from 'express';
import { GoogleGenAI, Type } from '@google/genai';
import { getAuth } from 'firebase-admin/auth';
import { FieldValue } from 'firebase-admin/firestore';
import {
  parseAndValidateGeminiAnalysis,
  parseAndValidateResolutionComparison,
  sanitizeUserText,
  validateBase64Image,
} from './src/domain/aiValidation';
import { evaluateVerificationOutcome } from './src/domain/accessibilityGraph';
import type { VerificationDecision, VerificationRecord } from './src/types/rastiq';
import {
  createAuthMiddleware,
  getAdminFirestore,
  getFirebaseAdminApp,
  type RequestWithAuth,
} from './src/server/authMiddleware';
import { loadServerConfig, type ServerConfig } from './src/server/env';
import { sanitizeImageBuffer } from './src/server/imageSecurity';
import { logEvent } from './src/server/logger';
import { createRateLimiter } from './src/server/rateLimit';
import {
  createStorageAdapter,
  isSafeFilename,
  verifyUploadAccessToken,
} from './src/server/storageAdapter';

function getGeminiClient(apiKey: string | null): GoogleGenAI | null {
  if (!apiKey) return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'rastiq-production-server',
      },
    },
  });
}

async function withTimeout<T>(promise: Promise<T>, timeoutMs: number, label: string): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<T>((_, reject) => {
        timer = setTimeout(() => {
          reject(new Error(`${label} timed out after ${timeoutMs}ms`));
        }, timeoutMs);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

const ACCESSIBILITY_SCAN_SYSTEM_INSTRUCTION = `You are RastIQ's Urban Accessibility Vision Analyst assisting civic accessibility reviewers in Pune, India.
STRICT SAFETY & HONESTY RULES:
1. Describe ONLY what is visually supported in the submitted photograph.
2. Clearly separate visible_evidence from unknowns/assumptions.
3. NEVER invent physical measurements (do not guess exact widths in cm or slope degrees unless a measuring tool is clearly readable).
4. NEVER claim a location or route is safe or fully accessible based on a single photograph.
5. NEVER identify, name, or describe identifiable personal traits of people in the photograph; ignore bystanders.
6. NEVER claim to have filed government complaints or verified real-world conditions beyond this image.
7. Always set requires_human_verification to true.
8. Include concrete unknowns (e.g., exact clear width, surrounding route continuity, whether an obstruction is temporary or recurring).
9. Return strictly valid JSON matching the requested schema.`;

const ACCESSIBILITY_SCAN_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    issue_detected: { type: Type.BOOLEAN },
    issue_type: {
      type: Type.STRING,
      enum: [
        'blocked_ramp',
        'missing_ramp',
        'stairs_on_route',
        'broken_footpath',
        'construction_barrier',
        'parked_vehicle',
        'narrow_passage',
        'damaged_tactile_paving',
        'missing_crossing',
        'other_barrier',
      ],
    },
    description: { type: Type.STRING },
    severity: { type: Type.STRING, enum: ['low', 'medium', 'high', 'critical'] },
    visible_evidence: { type: Type.ARRAY, items: { type: Type.STRING } },
    affected_users: {
      type: Type.ARRAY,
      items: {
        type: Type.STRING,
        enum: [
          'wheelchair_users',
          'limited_mobility',
          'elderly_pedestrians',
          'visually_impaired',
          'stroller_caregivers',
          'general_pedestrians',
        ],
      },
    },
    confidence: { type: Type.NUMBER },
    requires_human_verification: { type: Type.BOOLEAN },
    unknowns: { type: Type.ARRAY, items: { type: Type.STRING } },
    suggested_action: { type: Type.STRING },
  },
  required: [
    'issue_detected',
    'issue_type',
    'description',
    'severity',
    'visible_evidence',
    'affected_users',
    'confidence',
    'requires_human_verification',
    'unknowns',
    'suggested_action',
  ],
};

const RESOLUTION_COMPARE_SYSTEM_INSTRUCTION = `You are RastIQ's Proof of Resolution Reviewer Assistant.
You are comparing a BEFORE photograph (originally reported accessibility barrier) with an AFTER photograph (submitted as evidence of resolution).
STRICT RULES:
1. Describe ONLY visible differences between the two photographs.
2. Never guarantee that the route is permanently safe or completely resolved based solely on photographs.
3. Explicitly note remaining concerns and unknowns (e.g., lighting angle, camera framing differences, temporary vehicle movement).
4. Always set human_confirmation_required to true.
5. Never identify people in either photograph.`;

const RESOLUTION_COMPARE_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    apparent_change_detected: { type: Type.BOOLEAN },
    summary: { type: Type.STRING },
    visible_differences: { type: Type.ARRAY, items: { type: Type.STRING } },
    remaining_concerns: { type: Type.ARRAY, items: { type: Type.STRING } },
    unknowns: { type: Type.ARRAY, items: { type: Type.STRING } },
    recommended_review_outcome: {
      type: Type.STRING,
      enum: ['likely_resolved', 'partially_cleared', 'still_obstructed', 'inconclusive'],
    },
    human_confirmation_required: { type: Type.BOOLEAN },
  },
  required: [
    'apparent_change_detected',
    'summary',
    'visible_differences',
    'remaining_concerns',
    'unknowns',
    'recommended_review_outcome',
    'human_confirmation_required',
  ],
};

export function createApp(overrideConfig?: Partial<ServerConfig>) {
  const { config: baseConfig, warnings } = loadServerConfig();
  const config: ServerConfig = { ...baseConfig, ...overrideConfig };
  const app = express();

  const auth = createAuthMiddleware(config);
  const storage = createStorageAdapter(config);

  const generalLimiter = createRateLimiter({
    windowMs: config.rateLimitWindowMs,
    maxRequests: config.rateLimitMaxGeneral,
    name: 'general API',
  });
  const uploadLimiter = createRateLimiter({
    windowMs: config.rateLimitWindowMs,
    maxRequests: config.rateLimitMaxUpload,
    name: 'image uploads',
  });
  const aiLimiter = createRateLimiter({
    windowMs: config.rateLimitWindowMs,
    maxRequests: config.rateLimitMaxAi,
    name: 'AI analysis',
  });

  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use(express.json({ limit: '8mb' }));

  // Request ID, structured access logging, CORS allowlist, & Security Headers
  app.use((req: Request, res: Response, next: NextFunction) => {
    const requestId = crypto.randomUUID();
    const start = Date.now();
    res.setHeader('X-Request-Id', requestId);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Cross-Origin-Resource-Policy', 'same-site');
    res.setHeader('Permissions-Policy', 'camera=(self), geolocation=(self)');
    if (config.isProd) {
      res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    }

    const origin = req.headers.origin?.replace(/\/$/, '');
    const host = req.get('host');
    const sameOrigin = host ? `${req.protocol}://${host}` : null;
    if (origin) {
      if (config.corsAllowedOrigins.includes(origin) || (sameOrigin && origin === sameOrigin)) {
        res.setHeader('Access-Control-Allow-Origin', origin);
        res.setHeader('Vary', 'Origin');
        res.setHeader('Access-Control-Allow-Methods', 'GET, POST, DELETE, OPTIONS');
        res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
      } else if (req.path.startsWith('/api/')) {
        res.status(403).json({ error: 'Origin not permitted by CORS policy.', code: 'CORS_DENIED' });
        return;
      }
    }

    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }

    res.on('finish', () => {
      if (req.path.startsWith('/api/')) {
        logEvent(res.statusCode >= 500 ? 'error' : 'info', 'API request', {
          requestId,
          method: req.method,
          path: req.path,
          status: res.statusCode,
          durationMs: Date.now() - start,
        });
      }
    });

    next();
  });

  app.use('/api/', generalLimiter);

  // Health check endpoint (does not expose private infrastructure details)
  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({
      status: 'ok',
      service: 'rastiq-api',
      timestamp: new Date().toISOString(),
      uptimeSeconds: Math.round(process.uptime()),
      capabilities: {
        geminiConfigured: Boolean(config.geminiApiKey),
        mapsConfigured: Boolean(process.env.VITE_GOOGLE_MAPS_API_KEY),
        storageMode: storage.storageMode,
        authRequiredForAi: !config.allowUnauthenticatedDemoAi,
      },
    });
  });

  // Authenticated Image Upload with binary magic-byte check & EXIF/metadata stripping
  app.post(
    '/api/uploads/image',
    uploadLimiter,
    auth.verifyFirebaseAuth(true),
    async (req: RequestWithAuth, res: Response) => {
      try {
        const { imageBase64, mimeType } = req.body ?? {};
        const validation = validateBase64Image(imageBase64, mimeType);
        if (!validation.valid || !validation.base64Data || !validation.mimeType) {
          res.status(400).json({ error: validation.error ?? 'Invalid image upload.' });
          return;
        }

        const rawBuffer = Buffer.from(validation.base64Data, 'base64');
        const sanitized = sanitizeImageBuffer(rawBuffer, validation.mimeType);
        if (!sanitized.valid) {
          res.status(400).json({ error: sanitized.error, code: 'INVALID_IMAGE_SIGNATURE' });
          return;
        }

        const stored = await storage.saveImage({
          buffer: sanitized.buffer,
          mimeType: sanitized.mimeType,
          ownerId: req.authUser!.uid,
          retentionDays: 180,
        });

        res.status(201).json({
          url: stored.url,
          signedUrl: stored.signedUrl,
          filename: stored.filename,
          mimeType: stored.mimeType,
          bytes: stored.bytes,
          storageBackend: stored.storageBackend,
        });
      } catch (err) {
        logEvent('error', 'Image upload failed', {
          error: err instanceof Error ? err.message : String(err),
        });
        res.status(500).json({ error: 'Unable to save uploaded image.' });
      }
    }
  );

  // Authenticated URL signing helper for existing uploaded evidence
  app.post(
    '/api/uploads/sign',
    auth.verifyFirebaseAuth(true),
    (req: RequestWithAuth, res: Response) => {
      const filename = String(req.body?.filename || '').trim();
      if (!isSafeFilename(filename)) {
        res.status(400).json({ error: 'Invalid filename.' });
        return;
      }
      res.json({ signedUrl: storage.buildSignedProxyUrl(filename) });
    }
  );

  // Authorized image retrieval (requires valid Firebase Bearer token OR valid short-lived HMAC signature)
  app.get('/api/uploads/:filename', async (req: RequestWithAuth, res: Response) => {
    const filename = String(req.params.filename || '');
    if (!isSafeFilename(filename)) {
      res.status(400).json({ error: 'Invalid filename.' });
      return;
    }

    const exp = typeof req.query.exp === 'string' ? req.query.exp : undefined;
    const sig = typeof req.query.sig === 'string' ? req.query.sig : undefined;
    const hasValidSig = verifyUploadAccessToken(filename, exp, sig, config.signingSecret);

    if (!hasValidSig) {
      try {
        const user = await auth.authenticateRequest(req);
        if (!user) {
          res.status(401).json({
            error: 'Authentication required. Please sign in with a valid Firebase account.',
            code: 'AUTH_REQUIRED',
          });
          return;
        }
        req.authUser = user;
      } catch {
        res.status(401).json({
          error: 'Invalid or expired authentication token.',
          code: 'AUTH_INVALID_TOKEN',
        });
        return;
      }
    }

    const stored = await storage.readImage(filename);
    if (!stored) {
      res.status(404).json({ error: 'Image not found.' });
      return;
    }

    res.setHeader('Content-Type', stored.mimeType);
    res.setHeader('Cache-Control', 'private, max-age=3600');
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    res.send(stored.buffer);
  });

  // Authorized image deletion (owner or admin only)
  app.delete(
    '/api/uploads/:filename',
    auth.verifyFirebaseAuth(true),
    async (req: RequestWithAuth, res: Response) => {
      const filename = String(req.params.filename || '');
      if (!isSafeFilename(filename)) {
        res.status(400).json({ error: 'Invalid filename.' });
        return;
      }

      const result = await storage.deleteImage(
        filename,
        req.authUser!.uid,
        req.authUser!.role === 'admin'
      );
      if (!result.deleted) {
        if (result.reason === 'forbidden') {
          res.status(403).json({ error: 'Not authorized to delete this image.' });
          return;
        }
        res.status(404).json({ error: 'Image not found.' });
        return;
      }

      res.json({ deleted: true, filename });
    }
  );

  // Server-Side Gemini Multimodal Accessibility Scanner
  app.post(
    '/api/ai/analyze-image',
    aiLimiter,
    auth.optionalFirebaseAuth(config.allowUnauthenticatedDemoAi),
    async (req: RequestWithAuth, res: Response) => {
      const { imageBase64, mimeType, userNote, locality } = req.body ?? {};
      const validation = validateBase64Image(imageBase64, mimeType);
      if (!validation.valid || !validation.base64Data || !validation.mimeType) {
        res.status(400).json({ error: validation.error ?? 'Invalid image input.' });
        return;
      }

      const sanitized = sanitizeImageBuffer(
        Buffer.from(validation.base64Data, 'base64'),
        validation.mimeType
      );
      if (!sanitized.valid) {
        res.status(400).json({ error: sanitized.error, code: 'INVALID_IMAGE_SIGNATURE' });
        return;
      }

      const ai = getGeminiClient(config.geminiApiKey);
      if (!ai) {
        res.status(503).json({
          error:
            'Live Gemini API is not configured on this server (GEMINI_API_KEY missing). You can still submit your observation manually.',
          code: 'GEMINI_NOT_CONFIGURED',
        });
        return;
      }

      const cleanNote = userNote ? sanitizeUserText(String(userNote), 400) : '';
      const cleanLocality = locality ? sanitizeUserText(String(locality), 160) : 'Pune, Maharashtra';

      const promptText = [
        'Inspect this street/footpath photograph for potential urban accessibility barriers affecting wheelchair users, elderly pedestrians, people with limited mobility, or visually impaired pedestrians.',
        `Context locality: ${cleanLocality}.`,
        cleanNote ? `Reporter note: "${cleanNote}"` : '',
        'Classify the primary visible condition, list strictly visible evidence, list key unknowns/uncertainties, and suggest a human verification step.',
      ]
        .filter(Boolean)
        .join('\n');

      let lastError = 'Gemini returned an unreadable response.';
      for (let attempt = 1; attempt <= 2; attempt++) {
        try {
          const response = await withTimeout(
            ai.models.generateContent({
              model: config.geminiModel,
              contents: {
                parts: [
                  {
                    inlineData: {
                      mimeType: sanitized.mimeType,
                      data: sanitized.buffer.toString('base64'),
                    },
                  },
                  { text: promptText },
                ],
              },
              config: {
                systemInstruction: ACCESSIBILITY_SCAN_SYSTEM_INSTRUCTION,
                responseMimeType: 'application/json',
                responseSchema: ACCESSIBILITY_SCAN_SCHEMA,
              },
            }),
            config.aiTimeoutMs,
            'Gemini analyze-image'
          );

          const rawText = (response.text ?? '').trim();
          const parsedJson = JSON.parse(rawText);
          const validated = parseAndValidateGeminiAnalysis(parsedJson, config.geminiModel);

          if (validated.ok) {
            res.json({ analysis: validated.data });
            return;
          }
          lastError = `AI output failed schema validation: ${validated.error}`;
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err);
          logEvent('warn', 'Gemini analyze-image attempt failed', { attempt, error: msg });
          lastError = msg;

          if (msg.includes('timed out')) {
            if (attempt === 2) {
              res.status(504).json({
                error: 'Gemini analysis timed out. Please try again or enter observation details manually.',
                code: 'GEMINI_TIMEOUT',
              });
              return;
            }
            continue;
          }
          if (msg.includes('API_KEY_INVALID') || msg.includes('PERMISSION_DENIED')) {
            res.status(403).json({
              error: 'Gemini API key was rejected. Verify GEMINI_API_KEY configuration.',
              code: 'GEMINI_AUTH_ERROR',
            });
            return;
          }
          if (msg.includes('RESOURCE_EXHAUSTED')) {
            res.status(429).json({
              error: 'Gemini API rate limit reached. Please try again in a moment or submit manually.',
              code: 'GEMINI_QUOTA_ERROR',
            });
            return;
          }
        }
      }

      res.status(502).json({
        error: `Unable to validate Gemini analysis after retry: ${lastError}`,
        code: 'GEMINI_VALIDATION_FAILED',
      });
    }
  );

  // Server-Side Gemini Before/After Proof of Resolution Comparison
  app.post(
    '/api/ai/compare-resolution',
    aiLimiter,
    auth.optionalFirebaseAuth(config.allowUnauthenticatedDemoAi),
    async (req: RequestWithAuth, res: Response) => {
      const { beforeImageBase64, beforeMimeType, afterImageBase64, afterMimeType, issueSummary } =
        req.body ?? {};

      const afterValidation = validateBase64Image(afterImageBase64, afterMimeType);
      if (!afterValidation.valid || !afterValidation.base64Data || !afterValidation.mimeType) {
        res.status(400).json({
          error: afterValidation.error ?? 'Valid follow-up photograph is required.',
        });
        return;
      }

      const afterSanitized = sanitizeImageBuffer(
        Buffer.from(afterValidation.base64Data, 'base64'),
        afterValidation.mimeType
      );
      if (!afterSanitized.valid) {
        res.status(400).json({ error: afterSanitized.error, code: 'INVALID_IMAGE_SIGNATURE' });
        return;
      }

      const ai = getGeminiClient(config.geminiApiKey);
      if (!ai) {
        res.status(503).json({
          error:
            'Live Gemini API is not configured on this server (GEMINI_API_KEY missing). A human reviewer can still inspect the before-and-after photos directly.',
          code: 'GEMINI_NOT_CONFIGURED',
        });
        return;
      }

      const parts: Array<
        { inlineData: { mimeType: string; data: string } } | { text: string }
      > = [];

      if (beforeImageBase64) {
        const beforeValidation = validateBase64Image(beforeImageBase64, beforeMimeType);
        if (beforeValidation.valid && beforeValidation.base64Data && beforeValidation.mimeType) {
          const beforeSanitized = sanitizeImageBuffer(
            Buffer.from(beforeValidation.base64Data, 'base64'),
            beforeValidation.mimeType
          );
          if (beforeSanitized.valid) {
            parts.push({ text: 'BEFORE PHOTOGRAPH (Original Reported Barrier):' });
            parts.push({
              inlineData: {
                mimeType: beforeSanitized.mimeType,
                data: beforeSanitized.buffer.toString('base64'),
              },
            });
          }
        }
      }

      parts.push({ text: 'AFTER PHOTOGRAPH (Submitted Resolution Evidence):' });
      parts.push({
        inlineData: {
          mimeType: afterSanitized.mimeType,
          data: afterSanitized.buffer.toString('base64'),
        },
      });

      const cleanSummary = issueSummary
        ? sanitizeUserText(String(issueSummary), 400)
        : 'Reported urban accessibility barrier';
      parts.push({
        text: `Original issue summary: "${cleanSummary}". Compare the visible accessibility conditions and summarize visible changes, remaining concerns, and unknowns for a human reviewer.`,
      });

      let lastError = 'Comparison failed.';
      for (let attempt = 1; attempt <= 2; attempt++) {
        try {
          const response = await withTimeout(
            ai.models.generateContent({
              model: config.geminiModel,
              contents: { parts },
              config: {
                systemInstruction: RESOLUTION_COMPARE_SYSTEM_INSTRUCTION,
                responseMimeType: 'application/json',
                responseSchema: RESOLUTION_COMPARE_SCHEMA,
              },
            }),
            config.aiTimeoutMs,
            'Gemini compare-resolution'
          );

          const rawText = (response.text ?? '').trim();
          const parsedJson = JSON.parse(rawText);
          const validated = parseAndValidateResolutionComparison(parsedJson, config.geminiModel);
          if (validated.ok) {
            res.json({ comparison: validated.data });
            return;
          }
          lastError = validated.error;
        } catch (err) {
          lastError = err instanceof Error ? err.message : String(err);
          logEvent('warn', 'Gemini compare-resolution attempt failed', { attempt, error: lastError });
          if (lastError.includes('timed out') && attempt === 2) {
            res.status(504).json({
              error: 'Gemini comparison timed out. A human reviewer can inspect the photos directly.',
              code: 'GEMINI_TIMEOUT',
            });
            return;
          }
          if (lastError.includes('RESOURCE_EXHAUSTED')) {
            res.status(429).json({
              error: 'Gemini API rate limit reached. Try again later or proceed with manual review.',
              code: 'GEMINI_QUOTA_ERROR',
            });
            return;
          }
        }
      }

      res.status(502).json({
        error: `Unable to complete before-and-after comparison: ${lastError}`,
        code: 'GEMINI_COMPARISON_FAILED',
      });
    }
  );

  // Secure First-Admin Provisioning (replaces hardcoded personal email bootstrap)
  app.post(
    '/api/admin/bootstrap',
    auth.verifyFirebaseAuth(true),
    async (req: RequestWithAuth, res: Response) => {
      if (!config.adminBootstrapSecret) {
        res.status(503).json({
          error: 'ADMIN_BOOTSTRAP_SECRET is not configured on this server.',
          code: 'BOOTSTRAP_NOT_CONFIGURED',
        });
        return;
      }

      const provided = String(req.body?.bootstrapSecret || '');
      const a = Buffer.from(provided, 'utf8');
      const b = Buffer.from(config.adminBootstrapSecret, 'utf8');
      if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
        logEvent('warn', 'Invalid admin bootstrap attempt', { uid: req.authUser?.uid });
        res.status(403).json({ error: 'Invalid bootstrap secret.', code: 'INVALID_SECRET' });
        return;
      }

      const fsDb = getAdminFirestore(config);
      const adminApp = getFirebaseAdminApp(config.firebaseProjectId);
      if (!fsDb || !adminApp) {
        res.status(503).json({
          error: 'Firebase Admin Firestore credentials are not configured on this server.',
          code: 'ADMIN_SDK_UNAVAILABLE',
        });
        return;
      }

      try {
        const existingAdmins = await fsDb.collection('admins').where('role', '==', 'admin').limit(1).get();
        if (!existingAdmins.empty) {
          res.status(409).json({
            error: 'An administrator already exists. Use the Admin Console to manage roles.',
            code: 'ADMIN_ALREADY_EXISTS',
          });
          return;
        }

        const uid = req.authUser!.uid;
        await fsDb.collection('admins').doc(uid).set({
          uid,
          role: 'admin',
          grantedBy: 'bootstrap',
          createdAt: FieldValue.serverTimestamp(),
        });
        await fsDb.collection('users').doc(uid).set(
          {
            role: 'admin',
            updatedAt: FieldValue.serverTimestamp(),
          },
          { merge: true }
        );
        await fsDb.collection('publicProfiles').doc(uid).set(
          {
            role: 'admin',
            updatedAt: FieldValue.serverTimestamp(),
          },
          { merge: true }
        );
        await getAuth(adminApp).setCustomUserClaims(uid, { role: 'admin' });

        logEvent('info', 'Bootstrapped initial administrator', { uid });
        res.json({ ok: true, uid, role: 'admin' });
      } catch (err) {
        logEvent('error', 'Admin bootstrap failed', {
          error: err instanceof Error ? err.message : String(err),
        });
        res.status(500).json({ error: 'Failed to provision administrator.' });
      }
    }
  );

  // Server-Side Atomic Verification Consensus Endpoint (prevents client Sybil/tampering)
  app.post(
    '/api/reports/:reportId/verify',
    auth.verifyFirebaseAuth(true),
    async (req: RequestWithAuth, res: Response) => {
      const reportId = String(req.params.reportId || '').trim();
      const decision = String(req.body?.decision || '') as VerificationDecision;
      const explanation = sanitizeUserText(String(req.body?.explanation || ''), 1000);
      const allowed: VerificationDecision[] = [
        'confirmed',
        'incorrect',
        'partially_correct',
        'condition_changed',
        'more_info_needed',
      ];
      if (!/^[a-zA-Z0-9_\-]{1,128}$/.test(reportId) || !allowed.includes(decision)) {
        res.status(400).json({ error: 'Invalid reportId or verification decision.' });
        return;
      }

      const fsDb = getAdminFirestore(config);
      if (!fsDb) {
        res.status(503).json({
          error: 'Server-side Firestore Admin SDK is unavailable in this environment.',
          code: 'ADMIN_SDK_UNAVAILABLE',
        });
        return;
      }

      const actor = req.authUser!;
      const verId = `${reportId}_${actor.uid}`;

      try {
        const result = await fsDb.runTransaction(async (tx) => {
          const reportRef = fsDb.collection('reports').doc(reportId);
          const reportSnap = await tx.get(reportRef);
          if (!reportSnap.exists) {
            throw Object.assign(new Error('Report not found.'), { status: 404 });
          }
          const reportData = reportSnap.data()!;
          if (reportData.userId === actor.uid && decision === 'confirmed' && actor.role === 'user') {
            throw Object.assign(
              new Error('Report authors cannot confirm their own report as an independent verifier.'),
              { status: 403 }
            );
          }

          const verQuery = fsDb.collection('verifications').where('reportId', '==', reportId);
          const verSnap = await tx.get(verQuery);

          const existingVotes: VerificationRecord[] = verSnap.docs
            .filter((d) => d.id !== verId)
            .map((d) => ({ ...(d.data() as VerificationRecord), id: d.id }));

          const newVote: VerificationRecord = {
            id: verId,
            reportId,
            userId: actor.uid,
            reviewerName: actor.name || actor.email || 'Verified Member',
            reviewerRole: actor.role,
            decision,
            explanation: explanation || 'Verification recorded.',
            createdAt: new Date().toISOString(),
          };

          const outcome = evaluateVerificationOutcome([...existingVotes, newVote]);
          const verRef = fsDb.collection('verifications').doc(verId);
          tx.set(verRef, {
            id: verId,
            reportId,
            userId: actor.uid,
            reviewerName: newVote.reviewerName.slice(0, 120),
            reviewerRole: actor.role,
            decision,
            explanation: newVote.explanation,
            createdAt: FieldValue.serverTimestamp(),
          });

          tx.update(reportRef, {
            verificationStatus: outcome.nextVerificationStatus,
            reportStatus: outcome.nextReportStatus,
            updatedAt: FieldValue.serverTimestamp(),
          });

          const histId = `hist_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
          tx.set(fsDb.collection('issueHistory').doc(histId), {
            id: histId,
            reportId,
            previousStatus: String(reportData.reportStatus || 'submitted'),
            newStatus: outcome.nextReportStatus,
            evidenceId: verId,
            note: `${newVote.reviewerName} voted "${decision.replace('_', ' ')}": ${newVote.explanation.slice(0, 240)}`,
            updatedBy: actor.uid,
            updatedByName: newVote.reviewerName.slice(0, 120),
            createdAt: FieldValue.serverTimestamp(),
          });

          if (outcome.nextReportStatus === 'verified' && reportData.segmentId) {
            const segRef = fsDb.collection('routeSegments').doc(String(reportData.segmentId));
            const segSnap = await tx.get(segRef);
            if (segSnap.exists) {
              tx.update(segRef, {
                accessibilityStatus:
                  reportData.temporaryOrPermanent === 'temporary'
                    ? 'temporarily_obstructed'
                    : 'reported_barrier',
                freshnessStatus: 'fresh',
                updatedAt: FieldValue.serverTimestamp(),
              });
            }
          }

          return outcome;
        });

        res.json({ ok: true, outcome: result });
      } catch (err) {
        const status = (err as { status?: number })?.status || 500;
        const msg = err instanceof Error ? err.message : 'Verification failed.';
        res.status(status).json({ error: msg });
      }
    }
  );

  // Unknown API route handler
  app.use('/api/*', (_req: Request, res: Response) => {
    res.status(404).json({ error: 'API route not found.' });
  });

  return { app, config, warnings };
}

async function startServer() {
  const { app, config, warnings } = createApp();

  for (const w of warnings) {
    logEvent('warn', w);
  }

  if (!config.isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir, { maxAge: '1h', index: false }));
    app.get('*', (req: Request, res: Response) => {
      if (req.path.startsWith('/api/')) {
        res.status(404).json({ error: 'API route not found.' });
        return;
      }
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const server = app.listen(config.port, '0.0.0.0', () => {
    logEvent('info', `RastIQ server listening on http://0.0.0.0:${config.port}`, {
      env: config.nodeEnv,
      geminiModel: config.geminiModel,
    });
  });

  server.requestTimeout = 45_000;
  server.headersTimeout = 50_000;

  const shutdown = (signal: string) => {
    logEvent('info', `Received ${signal}, shutting down HTTP server gracefully`);
    server.close(() => {
      logEvent('info', 'HTTP server closed cleanly');
      process.exit(0);
    });
    setTimeout(() => process.exit(1), 10_000).unref();
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

const isMainModule =
  Boolean(process.argv[1]) && import.meta.url === pathToFileURL(process.argv[1]).href;

if (isMainModule) {
  startServer().catch((err) => {
    logEvent('error', 'Failed to start RastIQ server', {
      error: err instanceof Error ? err.message : String(err),
    });
    process.exit(1);
  });
}
