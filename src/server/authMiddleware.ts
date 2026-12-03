import type { NextFunction, Request, Response } from 'express';
import { getApps, initializeApp, type App } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore, type Firestore } from 'firebase-admin/firestore';
import type { UserRole } from '../types/rastiq';
import type { ServerConfig } from './env';
import { logEvent } from './logger';

export interface AuthenticatedUser {
  uid: string;
  email: string;
  emailVerified: boolean;
  role: UserRole;
  name?: string;
}

export interface RequestWithAuth extends Request {
  authUser?: AuthenticatedUser;
}

let cachedAdminApp: App | null = null;
let cachedFirestore: Firestore | null = null;

export function getFirebaseAdminApp(projectId: string): App | null {
  if (cachedAdminApp) return cachedAdminApp;
  try {
    const existing = getApps();
    if (existing.length > 0) {
      cachedAdminApp = existing[0];
      return cachedAdminApp;
    }
    cachedAdminApp = initializeApp(projectId ? { projectId } : undefined);
    return cachedAdminApp;
  } catch (err) {
    logEvent('warn', 'Firebase Admin SDK initialization failed', {
      error: err instanceof Error ? err.message : String(err),
    });
    return null;
  }
}

export function getAdminFirestore(config: ServerConfig): Firestore | null {
  if (cachedFirestore) return cachedFirestore;
  const app = getFirebaseAdminApp(config.firebaseProjectId);
  if (!app) return null;
  // Admin Firestore writes require ADC or GOOGLE_APPLICATION_CREDENTIALS
  const hasCreds = Boolean(
    process.env.GOOGLE_APPLICATION_CREDENTIALS ||
      process.env.K_SERVICE || // Google Cloud Run ADC
      process.env.FIRESTORE_EMULATOR_HOST
  );
  if (!hasCreds) return null;
  try {
    cachedFirestore =
      config.firestoreDatabaseId && config.firestoreDatabaseId !== '(default)'
        ? getFirestore(app, config.firestoreDatabaseId)
        : getFirestore(app);
    return cachedFirestore;
  } catch {
    return null;
  }
}

export function extractBearerToken(authHeader: string | undefined): string | null {
  if (!authHeader || typeof authHeader !== 'string') return null;
  const trimmed = authHeader.trim();
  if (!trimmed.toLowerCase().startsWith('bearer ')) return null;
  const token = trimmed.slice(7).trim();
  return token.length > 20 ? token : null;
}

async function resolveAuthoritativeRole(
  config: ServerConfig,
  uid: string,
  claims: Record<string, unknown>
): Promise<UserRole> {
  if (claims.role === 'admin' || claims.admin === true) return 'admin';
  if (claims.role === 'moderator' || claims.moderator === true) return 'moderator';

  const fsDb = getAdminFirestore(config);
  if (fsDb) {
    try {
      const snap = await fsDb.collection('admins').doc(uid).get();
      if (snap.exists) {
        const data = snap.data();
        if (data?.role === 'admin' || data?.role === 'moderator') {
          return data.role;
        }
      }
    } catch {
      // Fall back to user role on read error
    }
  }
  return 'user';
}

export function createAuthMiddleware(config: ServerConfig) {
  async function authenticateRequest(req: Request): Promise<AuthenticatedUser | null> {
    const token = extractBearerToken(req.headers.authorization);
    if (!token) return null;

    const app = getFirebaseAdminApp(config.firebaseProjectId);
    if (!app) {
      throw new Error('Firebase Admin Auth is not initialized.');
    }

    const decoded = await getAuth(app).verifyIdToken(token, true);
    const email = typeof decoded.email === 'string' ? decoded.email : '';
    const emailVerified = Boolean(decoded.email_verified);
    const role = await resolveAuthoritativeRole(
      config,
      decoded.uid,
      decoded as Record<string, unknown>
    );

    return {
      uid: decoded.uid,
      email,
      emailVerified,
      role,
      name: typeof decoded.name === 'string' ? decoded.name : undefined,
    };
  }

  function verifyFirebaseAuth(requireVerifiedEmail = true) {
    return async (req: RequestWithAuth, res: Response, next: NextFunction): Promise<void> => {
      try {
        const user = await authenticateRequest(req);
        if (!user) {
          res.status(401).json({
            error: 'Authentication required. Please sign in with a valid Firebase account.',
            code: 'AUTH_REQUIRED',
          });
          return;
        }
        if (requireVerifiedEmail && !user.emailVerified) {
          res.status(403).json({
            error: 'Verified email address required before performing this action.',
            code: 'EMAIL_NOT_VERIFIED',
          });
          return;
        }
        req.authUser = user;
        next();
      } catch (err) {
        logEvent('warn', 'Firebase ID token verification failed', {
          error: err instanceof Error ? err.message : String(err),
        });
        res.status(401).json({
          error: 'Invalid or expired authentication token.',
          code: 'AUTH_INVALID_TOKEN',
        });
      }
    };
  }

  function optionalFirebaseAuth(allowUnauthenticated: boolean) {
    return async (req: RequestWithAuth, res: Response, next: NextFunction): Promise<void> => {
      const token = extractBearerToken(req.headers.authorization);
      if (!token) {
        if (allowUnauthenticated) {
          next();
          return;
        }
        res.status(401).json({
          error: 'Authentication required to access AI services.',
          code: 'AUTH_REQUIRED',
        });
        return;
      }

      try {
        const user = await authenticateRequest(req);
        if (!user) {
          res.status(401).json({ error: 'Invalid authentication token.', code: 'AUTH_INVALID_TOKEN' });
          return;
        }
        req.authUser = user;
        next();
      } catch {
        res.status(401).json({
          error: 'Invalid or expired authentication token.',
          code: 'AUTH_INVALID_TOKEN',
        });
      }
    };
  }

  function requireModeratorOrAdmin(req: RequestWithAuth, res: Response, next: NextFunction): void {
    if (!req.authUser || (req.authUser.role !== 'moderator' && req.authUser.role !== 'admin')) {
      res.status(403).json({
        error: 'Moderator or administrator permissions are required.',
        code: 'FORBIDDEN_ROLE',
      });
      return;
    }
    next();
  }

  function requireAdmin(req: RequestWithAuth, res: Response, next: NextFunction): void {
    if (!req.authUser || req.authUser.role !== 'admin') {
      res.status(403).json({
        error: 'Administrator permissions are required.',
        code: 'FORBIDDEN_ADMIN',
      });
      return;
    }
    next();
  }

  return {
    authenticateRequest,
    verifyFirebaseAuth,
    optionalFirebaseAuth,
    requireModeratorOrAdmin,
    requireAdmin,
  };
}
