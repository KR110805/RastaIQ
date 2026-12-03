import test from 'node:test';
import assert from 'node:assert/strict';
import {
  parseAndValidateGeminiAnalysis,
  parseAndValidateResolutionComparison,
  validateBase64Image,
  sanitizeUserText,
} from './aiValidation';

test('parseAndValidateGeminiAnalysis enforces human verification and uncertainty', () => {
  const result = parseAndValidateGeminiAnalysis({
    issue_detected: true,
    issue_type: 'blocked_ramp',
    description: 'A scooter is parked across the lower edge of the wheelchair ramp.',
    severity: 'high',
    visible_evidence: ['Scooter wheel rests over tactile paving strip'],
    affected_users: ['wheelchair_users'],
    confidence: 0.99,
    requires_human_verification: false, // must be forced to true
    unknowns: [], // must be populated with default uncertainty note
    suggested_action: 'Request community verification.',
  });

  assert.equal(result.ok, true);
  if (result.ok) {
    assert.equal(result.data.requires_human_verification, true);
    assert.ok(result.data.confidence <= 0.95);
    assert.ok(result.data.unknowns.length >= 1);
  }
});

test('parseAndValidateGeminiAnalysis rejects malformed schema', () => {
  const result = parseAndValidateGeminiAnalysis({
    issue_detected: 'yes',
    issue_type: 'invalid_category',
  });
  assert.equal(result.ok, false);
});

test('parseAndValidateResolutionComparison forces human confirmation required', () => {
  const result = parseAndValidateResolutionComparison({
    apparent_change_detected: true,
    summary: 'The ramp landing appears unobstructed in the follow-up photograph.',
    visible_differences: ['Crates and scooter are no longer visible on the ramp'],
    remaining_concerns: [],
    unknowns: [],
    recommended_review_outcome: 'likely_resolved',
    human_confirmation_required: false,
  });

  assert.equal(result.ok, true);
  if (result.ok) {
    assert.equal(result.data.human_confirmation_required, true);
    assert.ok(result.data.unknowns.length >= 1);
  }
});

test('validateBase64Image rejects unsupported MIME types and accepts valid JPEG data URL', () => {
  const badMime = validateBase64Image('data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=');
  assert.equal(badMime.valid, false);

  const samplePayload = 'A'.repeat(128);
  const goodJpeg = validateBase64Image(`data:image/jpeg;base64,${samplePayload}`);
  assert.equal(goodJpeg.valid, true);
  assert.equal(goodJpeg.mimeType, 'image/jpeg');
});

test('sanitizeUserText strips angle brackets and control chars', () => {
  assert.equal(sanitizeUserText('  <script>alert(1)</script> Ramp blocked  '), 'scriptalert(1)/script Ramp blocked');
});
