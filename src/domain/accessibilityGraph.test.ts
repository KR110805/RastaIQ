import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeCandidateRoutes,
  detectPotentialDuplicates,
  evaluateSegmentFreshness,
  evaluateVerificationOutcome,
  findNearestSegment,
  haversineMeters,
  pointToSegmentMeters,
} from './accessibilityGraph';
import {
  createSeedReports,
  createSeedRouteSegments,
  SEED_GRAPH_NODES,
} from './seedData';
import type { AccessibilityPreferences, VerificationRecord } from '../types/rastiq';

test('haversineMeters computes accurate Pune distance', () => {
  const dist = haversineMeters(18.5229, 73.8414, 18.5174, 73.8418);
  assert.ok(dist > 580 && dist < 660, `Expected ~613m, got ${dist}m`);
});

test('evaluateSegmentFreshness never treats unknown segments as fresh and expires temporary faster than permanent', () => {
  const segments = createSeedRouteSegments();
  const unknownSeg = segments.find((s) => s.accessibilityStatus === 'unknown')!;
  const tempSeg = segments.find((s) => s.id === 'seg_fc_goodluck')!;
  const permSeg = segments.find((s) => s.id === 'seg_goodluck_deccan')!;

  const now = Date.now();
  assert.equal(evaluateSegmentFreshness(unknownSeg, now).status, 'unknown');

  // 80 hours later: temporary is stale (>72h), permanent is still fresh (<30d)
  const future80h = now + 80 * 3600 * 1000;
  assert.equal(evaluateSegmentFreshness(tempSeg, future80h).status, 'stale');
  assert.equal(evaluateSegmentFreshness(permSeg, future80h).status, 'fresh');
});

test('detectPotentialDuplicates suggests nearby same-category open reports within 75m and ignores resolved ones', () => {
  const reports = createSeedReports();
  const matches = detectPotentialDuplicates(
    {
      latitude: 18.5202,
      longitude: 73.8416,
      category: 'blocked_ramp',
    },
    reports
  );
  assert.equal(matches.length, 1);
  assert.equal(matches[0].report.id, 'rep_demo_fc_ramp');
  assert.ok(matches[0].distanceMeters < 30);

  // Resolved report should not trigger duplicate warning
  const resolvedMatches = detectPotentialDuplicates(
    {
      latitude: 18.5219,
      longitude: 73.8482,
      category: 'construction_barrier',
    },
    reports
  );
  assert.equal(resolvedMatches.length, 0);
});

test('evaluateVerificationOutcome does not verify on single unqualified vote but verifies on 2 confirmations or moderator vote', () => {
  const singleVote: VerificationRecord[] = [
    {
      id: 'v1',
      reportId: 'r1',
      userId: 'u1',
      reviewerName: 'User 1',
      reviewerRole: 'user',
      decision: 'confirmed',
      explanation: 'Confirmed',
      createdAt: new Date().toISOString(),
    },
  ];
  const singleOutcome = evaluateVerificationOutcome(singleVote);
  assert.equal(singleOutcome.nextVerificationStatus, 'under_verification');

  const twoVotes: VerificationRecord[] = [
    ...singleVote,
    {
      id: 'v2',
      reportId: 'r1',
      userId: 'u2',
      reviewerName: 'User 2',
      reviewerRole: 'user',
      decision: 'confirmed',
      explanation: 'Confirmed too',
      createdAt: new Date().toISOString(),
    },
  ];
  assert.equal(evaluateVerificationOutcome(twoVotes).nextVerificationStatus, 'verified');

  const modVote: VerificationRecord[] = [
    {
      id: 'v3',
      reportId: 'r1',
      userId: 'm1',
      reviewerName: 'Mod',
      reviewerRole: 'moderator',
      decision: 'confirmed',
      explanation: 'Verified on site',
      createdAt: new Date().toISOString(),
    },
  ];
  assert.equal(evaluateVerificationOutcome(modVote).nextVerificationStatus, 'verified');
});

test('computeCandidateRoutes reroutes wheelchair user around blocked FC Road ramp and updates once resolved', () => {
  const segments = createSeedRouteSegments();
  const reports = createSeedReports();
  const wheelchairPrefs: AccessibilityPreferences = {
    profile: 'wheelchair_user',
    avoidStairs: true,
    preferRamps: true,
    avoidObstructions: true,
    preferVerifiedSegments: true,
    preferWiderPassages: true,
  };

  const routesBefore = computeCandidateRoutes(
    SEED_GRAPH_NODES,
    segments,
    reports,
    'node_fc_gate',
    'node_deccan_bus',
    wheelchairPrefs
  );

  assert.ok(routesBefore.length >= 2, 'Should return at least 2 candidate routes');
  // Recommended route should bypass the blocked FC Road segment via JM Road verified segments
  assert.equal(routesBefore[0].knownBarriers.length, 0);
  assert.ok(!routesBefore[0].segmentIds.includes('seg_fc_goodluck'));

  // Now simulate resolving the FC Road blocked ramp
  const updatedSegments = segments.map((s) =>
    s.id === 'seg_fc_goodluck'
      ? {
          ...s,
          accessibilityStatus: 'verified_accessible' as const,
          accessibilityAttributes: { ...s.accessibilityAttributes, hasObstruction: false },
        }
      : s
  );
  const updatedReports = reports.map((r) =>
    r.id === 'rep_demo_fc_ramp'
      ? { ...r, reportStatus: 'resolved' as const, verificationStatus: 'resolved' as const }
      : r
  );

  const routesAfter = computeCandidateRoutes(
    SEED_GRAPH_NODES,
    updatedSegments,
    updatedReports,
    'node_fc_gate',
    'node_deccan_bus',
    wheelchairPrefs
  );
  assert.ok(routesAfter.length >= 2);
  // Now the shorter direct FC Road route has 0 barriers and becomes recommended!
  assert.ok(routesAfter[0].segmentIds.includes('seg_fc_goodluck'));
  assert.equal(routesAfter[0].knownBarriers.length, 0);
});

test('evaluateVerificationOutcome deduplicates multiple votes from the same userId', () => {
  const duplicateUserVotes: VerificationRecord[] = [
    {
      id: 'rep_u1_a',
      reportId: 'r1',
      userId: 'u1',
      reviewerName: 'User 1',
      reviewerRole: 'user',
      decision: 'confirmed',
      explanation: 'First vote',
      createdAt: new Date(Date.now() - 1000).toISOString(),
    },
    {
      id: 'rep_u1_b',
      reportId: 'r1',
      userId: 'u1',
      reviewerName: 'User 1',
      reviewerRole: 'user',
      decision: 'confirmed',
      explanation: 'Second vote by same user',
      createdAt: new Date().toISOString(),
    },
  ];
  const outcome = evaluateVerificationOutcome(duplicateUserVotes);
  assert.equal(outcome.confirmCount, 1);
  assert.equal(outcome.nextVerificationStatus, 'under_verification');
});

test('findNearestSegment snaps within 45m and avoids unrelated distant roads', () => {
  const segments = createSeedRouteSegments();
  // Point right on FC Road segment (between 18.5229,73.8414 and 18.5174,73.8418)
  const nearFc = findNearestSegment(18.5201, 73.8416, segments, 45);
  assert.ok(nearFc);
  assert.equal(nearFc.segment.id, 'seg_fc_goodluck');
  assert.ok(nearFc.distanceMeters <= 45);

  // Far point (~5 km away in Pune) must not snap
  const far = findNearestSegment(18.56, 73.91, segments, 45);
  assert.equal(far, null);

  const dist = pointToSegmentMeters(18.5201, 73.8416, nearFc.segment);
  assert.equal(dist, nearFc.distanceMeters);
});
