import { z } from 'zod';
import type { GeminiAnalysisResult, ResolutionComparisonResult } from '../types/rastiq';

export const ALLOWED_IMAGE_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MB

export const ISSUE_CATEGORIES = [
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
] as const;

export const SEVERITY_LEVELS = ['low', 'medium', 'high', 'critical'] as const;

export const GeminiAnalysisSchema = z.object({
  issue_detected: z.boolean(),
  issue_type: z.enum(ISSUE_CATEGORIES),
  description: z.string().trim().min(5).max(1000),
  severity: z.enum(SEVERITY_LEVELS),
  visible_evidence: z.array(z.string().trim().min(2).max(300)).min(1).max(8),
  affected_users: z.array(z.string().trim().min(2).max(80)).min(1).max(6),
  confidence: z.number().min(0).max(1),
  requires_human_verification: z.boolean(),
  unknowns: z.array(z.string().trim().min(2).max(300)).max(8),
  suggested_action: z.string().trim().min(4).max(400),
});

export const ResolutionComparisonSchema = z.object({
  apparent_change_detected: z.boolean(),
  summary: z.string().trim().min(5).max(1000),
  visible_differences: z.array(z.string().trim().min(2).max(300)).min(1).max(8),
  remaining_concerns: z.array(z.string().trim().min(2).max(300)).max(8),
  unknowns: z.array(z.string().trim().min(2).max(300)).max(8),
  recommended_review_outcome: z.enum([
    'likely_resolved',
    'partially_cleared',
    'still_obstructed',
    'inconclusive',
  ]),
  human_confirmation_required: z.boolean(),
});

/**
 * Parses and normalizes Gemini accessibility scan JSON.
 * Enforces AI safety invariants:
 * - Always requires human verification.
 * - Always includes at least one explicit uncertainty statement (a single photo cannot verify full route clearance or physical measurements).
 * - Clamps confidence to [0, 0.95] so outputs are never presented as 100% certain proof.
 */
export function parseAndValidateGeminiAnalysis(
  raw: unknown,
  modelUsed?: string
): { ok: true; data: GeminiAnalysisResult } | { ok: false; error: string } {
  const parsed = GeminiAnalysisSchema.safeParse(raw);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; '),
    };
  }

  const unknowns =
    parsed.data.unknowns.length > 0
      ? parsed.data.unknowns
      : [
          'Exact physical dimensions, slope gradient, and surrounding route conditions cannot be verified from a single photograph.',
        ];

  return {
    ok: true,
    data: {
      ...parsed.data,
      confidence: Math.min(0.95, Math.max(0.05, Number(parsed.data.confidence.toFixed(2)))),
      requires_human_verification: true,
      unknowns,
      model_used: modelUsed,
      analyzed_at: new Date().toISOString(),
    },
  };
}

export function parseAndValidateResolutionComparison(
  raw: unknown,
  modelUsed?: string
): { ok: true; data: ResolutionComparisonResult } | { ok: false; error: string } {
  const parsed = ResolutionComparisonSchema.safeParse(raw);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; '),
    };
  }

  const unknowns =
    parsed.data.unknowns.length > 0
      ? parsed.data.unknowns
      : [
          'A photograph cannot confirm whether the route remains unobstructed outside the camera frame or over time.',
        ];

  return {
    ok: true,
    data: {
      ...parsed.data,
      unknowns,
      human_confirmation_required: true,
      model_used: modelUsed,
      analyzed_at: new Date().toISOString(),
    },
  };
}

export interface ImageValidationResult {
  valid: boolean;
  error?: string;
  mimeType?: (typeof ALLOWED_IMAGE_MIME_TYPES)[number];
  base64Data?: string;
  byteLength?: number;
}

/**
 * Validates a data URL or raw base64 image + MIME type before uploading or sending to Gemini.
 */
export function validateBase64Image(
  imageBase64: string,
  declaredMimeType?: string
): ImageValidationResult {
  if (!imageBase64 || typeof imageBase64 !== 'string') {
    return { valid: false, error: 'Image payload is required.' };
  }

  let mime = declaredMimeType?.toLowerCase().trim();
  let rawBase64 = imageBase64.trim();

  const dataUrlMatch = rawBase64.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,([A-Za-z0-9+/=\s]+)$/);
  if (dataUrlMatch) {
    mime = dataUrlMatch[1].toLowerCase();
    rawBase64 = dataUrlMatch[2].replace(/\s+/g, '');
  } else {
    rawBase64 = rawBase64.replace(/\s+/g, '');
  }

  if (
    !mime ||
    !(ALLOWED_IMAGE_MIME_TYPES as readonly string[]).includes(mime)
  ) {
    return {
      valid: false,
      error: 'Unsupported file format. Please upload a JPEG, PNG, or WebP photograph.',
    };
  }

  if (!/^[A-Za-z0-9+/]+=*$/.test(rawBase64) || rawBase64.length < 32) {
    return { valid: false, error: 'Malformed image encoding.' };
  }

  // Approximate decoded byte size
  const padding = rawBase64.endsWith('==') ? 2 : rawBase64.endsWith('=') ? 1 : 0;
  const byteLength = Math.floor((rawBase64.length * 3) / 4) - padding;

  if (byteLength <= 0 || byteLength > MAX_IMAGE_BYTES) {
    return {
      valid: false,
      error: `Image size (${(byteLength / (1024 * 1024)).toFixed(2)} MB) exceeds the 5 MB limit.`,
    };
  }

  return {
    valid: true,
    mimeType: mime as (typeof ALLOWED_IMAGE_MIME_TYPES)[number],
    base64Data: rawBase64,
    byteLength,
  };
}

export function sanitizeUserText(input: string, maxLength = 1000): string {
  return input
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .replace(/[<>]/g, '')
    .trim()
    .slice(0, maxLength);
}
