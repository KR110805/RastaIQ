import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { getStorage } from 'firebase-admin/storage';
import { getFirebaseAdminApp } from './authMiddleware';
import type { ServerConfig } from './env';
import type { SupportedImageMime } from './imageSecurity';
import { logEvent } from './logger';

export interface StoredImageResult {
  filename: string;
  url: string;
  signedUrl: string;
  mimeType: SupportedImageMime;
  bytes: number;
  storageBackend: 'gcs' | 'local';
}

export interface StoredImageMeta {
  ownerId: string;
  mimeType: SupportedImageMime;
  bytes: number;
  createdAt: string;
  retentionDays: number;
}

const SAFE_FILENAME_REGEX = /^[a-zA-Z0-9_\-]+\.(jpg|jpeg|png|webp)$/;

export function isSafeFilename(filename: string): boolean {
  return SAFE_FILENAME_REGEX.test(filename);
}

export function signUploadAccessToken(
  filename: string,
  expiresAtMs: number,
  secret: string
): string {
  const payload = `${filename}:${expiresAtMs}`;
  return crypto.createHmac('sha256', secret).update(payload).digest('hex');
}

export function verifyUploadAccessToken(
  filename: string,
  expRaw: string | undefined,
  sigRaw: string | undefined,
  secret: string,
  nowMs: number = Date.now()
): boolean {
  if (!expRaw || !sigRaw || !isSafeFilename(filename)) return false;
  const exp = Number(expRaw);
  if (!Number.isFinite(exp) || exp < nowMs) return false;
  const expected = signUploadAccessToken(filename, exp, secret);
  const a = Buffer.from(expected, 'utf8');
  const b = Buffer.from(sigRaw, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function createStorageAdapter(config: ServerConfig) {
  if (!fs.existsSync(config.localUploadsDir)) {
    fs.mkdirSync(config.localUploadsDir, { recursive: true });
  }

  const useGcs = Boolean(
    config.gcsBucketName &&
      (process.env.GOOGLE_APPLICATION_CREDENTIALS || process.env.K_SERVICE)
  );

  function getGcsBucket() {
    const app = getFirebaseAdminApp(config.firebaseProjectId);
    if (!app || !config.gcsBucketName) return null;
    return getStorage(app).bucket(config.gcsBucketName);
  }

  function buildSignedProxyUrl(filename: string, ttlMs = 3600_000): string {
    const exp = Date.now() + ttlMs;
    const sig = signUploadAccessToken(filename, exp, config.signingSecret);
    return `/api/uploads/${filename}?exp=${exp}&sig=${sig}`;
  }

  async function saveImage(params: {
    buffer: Buffer;
    mimeType: SupportedImageMime;
    ownerId: string;
    retentionDays?: number;
  }): Promise<StoredImageResult> {
    const extMap: Record<SupportedImageMime, string> = {
      'image/jpeg': '.jpg',
      'image/png': '.png',
      'image/webp': '.webp',
    };
    const ext = extMap[params.mimeType] ?? '.jpg';
    const filename = `rastiq_${Date.now()}_${crypto.randomBytes(6).toString('hex')}${ext}`;
    const retentionDays = params.retentionDays ?? 180;

    if (useGcs) {
      const bucket = getGcsBucket();
      if (bucket) {
        const objectKey = `evidence/${filename}`;
        const file = bucket.file(objectKey);
        await file.save(params.buffer, {
          resumable: false,
          metadata: {
            contentType: params.mimeType,
            cacheControl: 'private, max-age=3600',
            metadata: {
              ownerId: params.ownerId,
              retentionDays: String(retentionDays),
              uploadedAt: new Date().toISOString(),
            },
          },
        });
        logEvent('info', 'Stored image in Cloud Storage', {
          filename,
          bytes: params.buffer.byteLength,
          ownerId: params.ownerId,
        });
        return {
          filename,
          url: `/api/uploads/${filename}`,
          signedUrl: buildSignedProxyUrl(filename),
          mimeType: params.mimeType,
          bytes: params.buffer.byteLength,
          storageBackend: 'gcs',
        };
      }
    }

    const targetPath = path.resolve(config.localUploadsDir, filename);
    if (!targetPath.startsWith(config.localUploadsDir + path.sep)) {
      throw new Error('Invalid upload destination path.');
    }

    fs.writeFileSync(targetPath, params.buffer);
    const meta: StoredImageMeta = {
      ownerId: params.ownerId,
      mimeType: params.mimeType,
      bytes: params.buffer.byteLength,
      createdAt: new Date().toISOString(),
      retentionDays,
    };
    fs.writeFileSync(`${targetPath}.meta.json`, JSON.stringify(meta));

    return {
      filename,
      url: `/api/uploads/${filename}`,
      signedUrl: buildSignedProxyUrl(filename),
      mimeType: params.mimeType,
      bytes: params.buffer.byteLength,
      storageBackend: 'local',
    };
  }

  async function readImage(filename: string): Promise<{
    buffer: Buffer;
    mimeType: string;
    meta: StoredImageMeta | null;
  } | null> {
    if (!isSafeFilename(filename)) return null;

    if (useGcs) {
      const bucket = getGcsBucket();
      if (bucket) {
        try {
          const match = bucket.file(`evidence/${filename}`);
          const [exists] = await match.exists();
          if (exists) {
            const [buf] = await match.download();
            const [metadata] = await match.getMetadata();
            const customMeta = (metadata.metadata || {}) as Record<string, string>;
            return {
              buffer: buf,
              mimeType: String(metadata.contentType || 'image/jpeg'),
              meta: customMeta.ownerId
                ? {
                    ownerId: customMeta.ownerId,
                    mimeType: (metadata.contentType as SupportedImageMime) || 'image/jpeg',
                    bytes: buf.byteLength,
                    createdAt: String(customMeta.uploadedAt || metadata.timeCreated || ''),
                    retentionDays: Number(customMeta.retentionDays || 180),
                  }
                : null,
            };
          }
        } catch (err) {
          logEvent('warn', 'GCS readImage failed', {
            filename,
            error: err instanceof Error ? err.message : String(err),
          });
        }
      }
    }

    const resolvedPath = path.resolve(config.localUploadsDir, filename);
    if (!resolvedPath.startsWith(config.localUploadsDir + path.sep) || !fs.existsSync(resolvedPath)) {
      return null;
    }

    const buffer = fs.readFileSync(resolvedPath);
    let meta: StoredImageMeta | null = null;
    const metaPath = `${resolvedPath}.meta.json`;
    if (fs.existsSync(metaPath)) {
      try {
        meta = JSON.parse(fs.readFileSync(metaPath, 'utf8')) as StoredImageMeta;
      } catch {
        meta = null;
      }
    }

    const ext = path.extname(filename).toLowerCase();
    const mimeType =
      meta?.mimeType ||
      (ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : 'image/jpeg');

    return { buffer, mimeType, meta };
  }

  async function deleteImage(
    filename: string,
    requesterUid: string,
    isAdmin: boolean
  ): Promise<{ deleted: boolean; reason?: 'not_found' | 'forbidden' }> {
    if (!isSafeFilename(filename)) return { deleted: false, reason: 'not_found' };

    if (useGcs) {
      const bucket = getGcsBucket();
      if (bucket) {
        const match = bucket.file(`evidence/${filename}`);
        const [exists] = await match.exists();
        if (exists) {
          const [metadata] = await match.getMetadata();
          const ownerId = (metadata.metadata as Record<string, string> | undefined)?.ownerId;
          if (!isAdmin && ownerId && ownerId !== requesterUid) {
            return { deleted: false, reason: 'forbidden' };
          }
          await match.delete();
          return { deleted: true };
        }
      }
    }

    const resolvedPath = path.resolve(config.localUploadsDir, filename);
    if (!resolvedPath.startsWith(config.localUploadsDir + path.sep) || !fs.existsSync(resolvedPath)) {
      return { deleted: false, reason: 'not_found' };
    }

    const metaPath = `${resolvedPath}.meta.json`;
    if (fs.existsSync(metaPath)) {
      try {
        const meta = JSON.parse(fs.readFileSync(metaPath, 'utf8')) as StoredImageMeta;
        if (!isAdmin && meta.ownerId !== requesterUid) {
          return { deleted: false, reason: 'forbidden' };
        }
      } catch {
        if (!isAdmin) return { deleted: false, reason: 'forbidden' };
      }
    } else if (!isAdmin) {
      return { deleted: false, reason: 'forbidden' };
    }

    fs.unlinkSync(resolvedPath);
    if (fs.existsSync(metaPath)) fs.unlinkSync(metaPath);
    return { deleted: true };
  }

  return {
    storageMode: useGcs ? ('gcs' as const) : ('local' as const),
    buildSignedProxyUrl,
    saveImage,
    readImage,
    deleteImage,
  };
}
