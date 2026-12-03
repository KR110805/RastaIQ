import type {
  GeminiAnalysisResult,
  ResolutionComparisonResult,
  VerificationDecision,
} from '../types/rastiq';
import { getFirebaseIdToken } from './firebase';

export interface HealthStatus {
  status: string;
  service: string;
  timestamp: string;
  uptimeSeconds?: number;
  capabilities: {
    geminiConfigured: boolean;
    mapsConfigured: boolean;
    storageMode?: 'gcs' | 'local';
    authRequiredForAi?: boolean;
  };
}

export const IS_FRONTEND_ONLY_BUILD = import.meta.env.VITE_FRONTEND_ONLY === 'true';

async function buildAuthHeaders(extra: Record<string, string> = {}): Promise<Record<string, string>> {
  const token = await getFirebaseIdToken();
  return {
    ...extra,
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
}

async function parseJsonResponse(res: Response): Promise<Record<string, unknown>> {
  const ct = res.headers.get('content-type') || '';
  if (!ct.includes('application/json')) {
    throw new Error(
      'Backend API is unavailable in this frontend-only preview deployment.'
    );
  }
  return (await res.json()) as Record<string, unknown>;
}

export async function fetchHealthStatus(): Promise<HealthStatus | null> {
  if (IS_FRONTEND_ONLY_BUILD) return null;
  try {
    const res = await fetch('/api/health');
    const ct = res.headers.get('content-type') || '';
    if (!res.ok || !ct.includes('application/json')) return null;
    const data = (await res.json()) as HealthStatus;
    if (!data || data.service !== 'rastiq-api') return null;
    return data;
  } catch {
    return null;
  }
}

export function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const allowed = ['image/jpeg', 'image/png', 'image/webp'];
    if (!allowed.includes(file.type)) {
      reject(new Error('Unsupported file type. Please choose a JPEG, PNG, or WebP photograph.'));
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      reject(new Error('Image exceeds the 5 MB upload limit. Please select a smaller photograph.'));
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Could not read image file.'));
      }
    };
    reader.onerror = () => reject(new Error('Failed to read selected file.'));
    reader.readAsDataURL(file);
  });
}

export async function fetchImageUrlAsDataUrl(url: string): Promise<string> {
  const headers = url.startsWith('/api/uploads/') ? await buildAuthHeaders() : {};
  const res = await fetch(url, { headers });
  if (!res.ok) {
    throw new Error('Could not load image asset for analysis.');
  }
  const blob = await res.blob();
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Failed to convert image.'));
      }
    };
    reader.onerror = () => reject(new Error('Failed to read image data.'));
    reader.readAsDataURL(blob);
  });
}

export async function fetchProtectedImageObjectUrl(url: string): Promise<string | null> {
  if (!url.startsWith('/api/uploads/')) return url;
  try {
    const headers = await buildAuthHeaders();
    const res = await fetch(url, { headers });
    const ct = res.headers.get('content-type') || '';
    if (!res.ok || ct.includes('text/html')) return null;
    const blob = await res.blob();
    return URL.createObjectURL(blob);
  } catch {
    return null;
  }
}

export async function uploadImageToServer(
  imageBase64: string,
  mimeType?: string
): Promise<{ url: string; signedUrl?: string; filename: string; bytes: number }> {
  if (IS_FRONTEND_ONLY_BUILD) {
    throw new Error('Server image uploads are disabled in this frontend-only preview.');
  }
  const headers = await buildAuthHeaders({ 'Content-Type': 'application/json' });
  const res = await fetch('/api/uploads/image', {
    method: 'POST',
    headers,
    body: JSON.stringify({ imageBase64, mimeType }),
  });
  const data = await parseJsonResponse(res);
  if (!res.ok) {
    throw new Error(String(data.error || 'Failed to upload image.'));
  }
  return {
    url: String(data.url),
    signedUrl: typeof data.signedUrl === 'string' ? data.signedUrl : undefined,
    filename: String(data.filename),
    bytes: Number(data.bytes),
  };
}

export async function deleteUploadedImage(imageUrl: string): Promise<void> {
  if (IS_FRONTEND_ONLY_BUILD) return;
  const match = imageUrl.match(/^\/api\/uploads\/([a-zA-Z0-9_\-]+\.(?:jpg|jpeg|png|webp))(?:\?.*)?$/);
  if (!match) return;
  const headers = await buildAuthHeaders();
  if (!headers.Authorization) return;
  await fetch(`/api/uploads/${match[1]}`, {
    method: 'DELETE',
    headers,
  }).catch(() => undefined);
}

export async function analyzeImageWithGemini(payload: {
  imageBase64: string;
  mimeType?: string;
  userNote?: string;
  locality?: string;
}): Promise<GeminiAnalysisResult> {
  if (IS_FRONTEND_ONLY_BUILD) {
    throw new Error('Gemini AI analysis is disabled in this frontend-only preview.');
  }
  const headers = await buildAuthHeaders({ 'Content-Type': 'application/json' });
  const res = await fetch('/api/ai/analyze-image', {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
  });
  const data = await parseJsonResponse(res);
  if (!res.ok) {
    throw new Error(String(data.error || 'Gemini image analysis failed.'));
  }
  return data.analysis as GeminiAnalysisResult;
}

export async function compareResolutionWithGemini(payload: {
  beforeImageBase64?: string;
  beforeMimeType?: string;
  afterImageBase64: string;
  afterMimeType?: string;
  issueSummary: string;
}): Promise<ResolutionComparisonResult> {
  if (IS_FRONTEND_ONLY_BUILD) {
    throw new Error('Gemini resolution comparison is disabled in this frontend-only preview.');
  }
  const headers = await buildAuthHeaders({ 'Content-Type': 'application/json' });
  const res = await fetch('/api/ai/compare-resolution', {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
  });
  const data = await parseJsonResponse(res);
  if (!res.ok) {
    throw new Error(String(data.error || 'Gemini resolution comparison failed.'));
  }
  return data.comparison as ResolutionComparisonResult;
}

export async function submitServerVerification(
  reportId: string,
  decision: VerificationDecision,
  explanation: string
): Promise<{ ok: boolean; status: number; error?: string }> {
  if (IS_FRONTEND_ONLY_BUILD) {
    return { ok: false, status: 503, error: 'Backend API unavailable in frontend-only preview.' };
  }
  const headers = await buildAuthHeaders({ 'Content-Type': 'application/json' });
  const res = await fetch(`/api/reports/${encodeURIComponent(reportId)}/verify`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ decision, explanation }),
  });
  const ct = res.headers.get('content-type') || '';
  if (!ct.includes('application/json')) {
    return { ok: false, status: 503, error: 'Backend API unavailable in frontend-only preview.' };
  }
  const data = (await res.json().catch(() => ({}))) as { error?: string };
  return {
    ok: res.ok,
    status: res.status,
    error: data.error,
  };
}
