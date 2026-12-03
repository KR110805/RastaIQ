import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { once } from 'node:events';
import type { AddressInfo } from 'node:net';
import { createApp } from '../../server';
import {
  detectImageMagicMime,
  sanitizeImageBuffer,
  stripJpegMetadata,
  stripPngMetadata,
} from './imageSecurity';
import {
  createStorageAdapter,
  signUploadAccessToken,
  verifyUploadAccessToken,
} from './storageAdapter';
import { loadServerConfig } from './env';

function buildMinimalJpegWithExif(): Buffer {
  // SOI + APP1 (EXIF) + APP0 (JFIF) + SOS + data + EOI
  const soi = Buffer.from([0xff, 0xd8]);
  const exifBody = Buffer.from('Exif\0\0FAKE_GPS_DATA', 'ascii');
  const app1Header = Buffer.alloc(4);
  app1Header.writeUInt16BE(0xffe1, 0);
  app1Header.writeUInt16BE(exifBody.length + 2, 2);

  const jfifBody = Buffer.from('JFIF\0\x01\x01\0\0\x01\0\x01\0\0', 'binary');
  const app0Header = Buffer.alloc(4);
  app0Header.writeUInt16BE(0xffe0, 0);
  app0Header.writeUInt16BE(jfifBody.length + 2, 2);

  const sos = Buffer.from([0xff, 0xda, 0x00, 0x08, 0x01, 0x01, 0x00, 0x00, 0x3f, 0x00, 0xaa, 0xbb, 0xff, 0xd9]);
  return Buffer.concat([soi, app1Header, exifBody, app0Header, jfifBody, sos]);
}

function buildMinimalPngWithExif(): Buffer {
  const sig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const makeChunk = (type: string, data: Buffer) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length, 0);
    const t = Buffer.from(type, 'ascii');
    const crc = Buffer.alloc(4);
    return Buffer.concat([len, t, data, crc]);
  };
  const ihdr = makeChunk('IHDR', Buffer.alloc(13));
  const exif = makeChunk('eXIf', Buffer.from('FAKE_GPS_EXIF', 'ascii'));
  const iend = makeChunk('IEND', Buffer.alloc(0));
  return Buffer.concat([sig, ihdr, exif, iend]);
}

test('imageSecurity detects magic bytes, rejects spoofed SVG, and strips JPEG/PNG EXIF metadata', () => {
  const spoofed = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>', 'utf8');
  assert.equal(detectImageMagicMime(spoofed), null);
  assert.equal(sanitizeImageBuffer(spoofed, 'image/jpeg').valid, false);

  const jpegWithExif = buildMinimalJpegWithExif();
  assert.equal(detectImageMagicMime(jpegWithExif), 'image/jpeg');
  const strippedJpeg = stripJpegMetadata(jpegWithExif);
  assert.equal(strippedJpeg.includes(Buffer.from('FAKE_GPS_DATA')), false);
  assert.equal(strippedJpeg.includes(Buffer.from('JFIF')), true);

  const pngWithExif = buildMinimalPngWithExif();
  assert.equal(detectImageMagicMime(pngWithExif), 'image/png');
  const strippedPng = stripPngMetadata(pngWithExif);
  assert.equal(strippedPng.includes(Buffer.from('eXIf')), false);
  assert.equal(strippedPng.includes(Buffer.from('IHDR')), true);
});

test('storageAdapter HMAC signed URL tokens validate expiry and reject tampering', () => {
  const secret = 'test-secret-key-12345';
  const filename = 'rastiq_123_abc.jpg';
  const exp = Date.now() + 60_000;
  const sig = signUploadAccessToken(filename, exp, secret);

  assert.equal(verifyUploadAccessToken(filename, String(exp), sig, secret), true);
  assert.equal(verifyUploadAccessToken('other.jpg', String(exp), sig, secret), false);
  assert.equal(verifyUploadAccessToken(filename, String(Date.now() - 1000), sig, secret), false);
});

test('local storageAdapter saves, reads, enforces owner deletion, and serves signed HTTP URLs', async () => {
  const tempUploads = fs.mkdtempSync(path.join(os.tmpdir(), 'rastiq-local-storage-'));
  const { config: base } = loadServerConfig();
  const testConfig = {
    ...base,
    nodeEnv: 'development' as const,
    isProd: false,
    gcsBucketName: null,
    localUploadsDir: tempUploads,
    signingSecret: 'local-test-signing-secret-012345',
  };
  const storage = createStorageAdapter(testConfig);
  const { app } = createApp(testConfig);
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const port = (server.address() as AddressInfo).port;
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    const cleanJpeg = stripJpegMetadata(buildMinimalJpegWithExif());
    const saved = await storage.saveImage({
      buffer: cleanJpeg,
      mimeType: 'image/jpeg',
      ownerId: 'user_owner_1',
    });
    assert.equal(saved.storageBackend, 'local');
    assert.ok(fs.existsSync(path.join(tempUploads, saved.filename)));

    const readBack = await storage.readImage(saved.filename);
    assert.ok(readBack);
    assert.equal(readBack.meta?.ownerId, 'user_owner_1');
    assert.equal(readBack.buffer.equals(cleanJpeg), true);

    // Valid signed URL serves image over HTTP without Bearer header
    const signedRes = await fetch(`${baseUrl}${saved.signedUrl}`);
    assert.equal(signedRes.status, 200);
    assert.equal(signedRes.headers.get('content-type'), 'image/jpeg');
    const fetchedBuf = Buffer.from(await signedRes.arrayBuffer());
    assert.equal(fetchedBuf.equals(cleanJpeg), true);

    // Expired signed URL is rejected with 401
    const expiredSig = signUploadAccessToken(saved.filename, Date.now() - 1000, testConfig.signingSecret);
    const expiredRes = await fetch(
      `${baseUrl}/api/uploads/${saved.filename}?exp=${Date.now() - 1000}&sig=${expiredSig}`
    );
    assert.equal(expiredRes.status, 401);

    // Non-owner delete is forbidden; owner delete succeeds
    const forbiddenDel = await storage.deleteImage(saved.filename, 'other_user', false);
    assert.deepEqual(forbiddenDel, { deleted: false, reason: 'forbidden' });

    const ownerDel = await storage.deleteImage(saved.filename, 'user_owner_1', false);
    assert.deepEqual(ownerDel, { deleted: true });
    assert.equal(await storage.readImage(saved.filename), null);
  } finally {
    server.closeAllConnections?.();
    await new Promise<void>((resolve) => server.close(() => resolve()));
    fs.rmSync(tempUploads, { recursive: true, force: true });
  }
});

test('HTTP API enforces authentication, CORS allowlist, rate limits, and safe AI degradation', async () => {
  const tempUploads = fs.mkdtempSync(path.join(os.tmpdir(), 'rastiq-test-uploads-'));
  const { app } = createApp({
    nodeEnv: 'production',
    isProd: true,
    geminiApiKey: null,
    localUploadsDir: tempUploads,
    corsAllowedOrigins: ['https://rastiq.example.com'],
    allowUnauthenticatedDemoAi: false,
    rateLimitWindowMs: 60_000,
    rateLimitMaxGeneral: 50,
    rateLimitMaxAi: 3,
    rateLimitMaxUpload: 5,
  });

  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const port = (server.address() as AddressInfo).port;
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    // 1. Health endpoint succeeds and sets security headers
    const healthRes = await fetch(`${baseUrl}/api/health`);
    assert.equal(healthRes.status, 200);
    assert.equal(healthRes.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(healthRes.headers.get('x-frame-options'), 'DENY');
    const healthJson = (await healthRes.json()) as {
      status: string;
      capabilities: { geminiConfigured: boolean; authRequiredForAi: boolean };
    };
    assert.equal(healthJson.status, 'ok');
    assert.equal(healthJson.capabilities.geminiConfigured, false);
    assert.equal(healthJson.capabilities.authRequiredForAi, true);

    // 2. CORS rejects untrusted Origin
    const corsRes = await fetch(`${baseUrl}/api/health`, {
      headers: { Origin: 'https://evil.attacker.test' },
    });
    assert.equal(corsRes.status, 403);

    // 3. Unauthenticated upload/read/delete/AI/bootstrap are blocked with 401
    const uploadRes = await fetch(`${baseUrl}/api/uploads/image`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ imageBase64: 'data:image/jpeg;base64,AAAA' }),
    });
    assert.equal(uploadRes.status, 401);

    const readImgRes = await fetch(`${baseUrl}/api/uploads/rastiq_123_abc.jpg`);
    assert.equal(readImgRes.status, 401);

    const badFilenameRes = await fetch(`${baseUrl}/api/uploads/bad..name.jpg`);
    assert.equal(badFilenameRes.status, 400);

    const aiRes = await fetch(`${baseUrl}/api/ai/analyze-image`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ imageBase64: 'data:image/jpeg;base64,AAAA' }),
    });
    assert.equal(aiRes.status, 401);

    const bootstrapRes = await fetch(`${baseUrl}/api/admin/bootstrap`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ bootstrapSecret: 'anything' }),
    });
    assert.equal(bootstrapRes.status, 401);
  } finally {
    server.closeAllConnections?.();
    await new Promise<void>((resolve) => server.close(() => resolve()));
    fs.rmSync(tempUploads, { recursive: true, force: true });
  }
});

test('AI endpoint validates magic bytes and returns 503 when Gemini key is absent in demo-AI mode', async () => {
  const tempUploads = fs.mkdtempSync(path.join(os.tmpdir(), 'rastiq-test-ai-'));
  const { app } = createApp({
    nodeEnv: 'development',
    isProd: false,
    geminiApiKey: null,
    localUploadsDir: tempUploads,
    corsAllowedOrigins: ['http://localhost:3000'],
    allowUnauthenticatedDemoAi: true,
    rateLimitWindowMs: 60_000,
    rateLimitMaxGeneral: 50,
    rateLimitMaxAi: 2,
    rateLimitMaxUpload: 5,
  });

  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const port = (server.address() as AddressInfo).port;
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    // Spoofed SVG disguised as JPEG must be rejected with 400
    const spoofedB64 = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>').toString('base64');
    const badSigRes = await fetch(`${baseUrl}/api/ai/analyze-image`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ imageBase64: `data:image/jpeg;base64,${spoofedB64}` }),
    });
    assert.equal(badSigRes.status, 400);

    // Valid JPEG returns 503 GEMINI_NOT_CONFIGURED when key is missing
    const validJpegB64 = buildMinimalJpegWithExif().toString('base64');
    const unconfRes = await fetch(`${baseUrl}/api/ai/analyze-image`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ imageBase64: `data:image/jpeg;base64,${validJpegB64}` }),
    });
    assert.equal(unconfRes.status, 503);

    // 3rd request hits rateLimitMaxAi = 2 -> 429
    const limitedRes = await fetch(`${baseUrl}/api/ai/analyze-image`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ imageBase64: `data:image/jpeg;base64,${validJpegB64}` }),
    });
    assert.equal(limitedRes.status, 429);
    assert.ok(limitedRes.headers.get('retry-after'));
  } finally {
    server.closeAllConnections?.();
    await new Promise<void>((resolve) => server.close(() => resolve()));
    fs.rmSync(tempUploads, { recursive: true, force: true });
  }
});
