import type {
  AccessibilityPreferences,
  AccessibilityReport,
  CandidateRoute,
  DuplicateSuggestion,
  FreshnessStatus,
  GraphNode,
  MobilityProfile,
  RouteSegment,
  SeverityLevel,
  VerificationRecord,
} from '../types/rastiq';

export interface FreshnessRulesConfig {
  temporaryFreshHours: number;
  temporaryStaleHours: number;
  permanentFreshDays: number;
  permanentStaleDays: number;
}

export const DEFAULT_FRESHNESS_RULES: FreshnessRulesConfig = {
  temporaryFreshHours: 24,
  temporaryStaleHours: 72,
  permanentFreshDays: 30,
  permanentStaleDays: 90,
};

/**
 * Great-circle distance in meters using the Haversine formula.
 */
export function haversineMeters(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const R = 6371000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c);
}

/**
 * Computes perpendicular distance (in meters) from a GPS point to a line segment.
 * Uses local equirectangular projection suitable for city-scale distances.
 */
export function pointToSegmentMeters(
  lat: number,
  lng: number,
  segment: Pick<RouteSegment, 'startLatitude' | 'startLongitude' | 'endLatitude' | 'endLongitude'>
): number {
  const refLatRad = ((lat + segment.startLatitude + segment.endLatitude) / 3) * (Math.PI / 180);
  const metersPerDegLat = 111132.92;
  const metersPerDegLng = 111412.84 * Math.cos(refLatRad);

  const px = lng * metersPerDegLng;
  const py = lat * metersPerDegLat;
  const ax = segment.startLongitude * metersPerDegLng;
  const ay = segment.startLatitude * metersPerDegLat;
  const bx = segment.endLongitude * metersPerDegLng;
  const by = segment.endLatitude * metersPerDegLat;

  const dx = bx - ax;
  const dy = by - ay;
  const lenSq = dx * dx + dy * dy;

  if (lenSq === 0) {
    return Math.round(Math.hypot(px - ax, py - ay));
  }

  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / lenSq));
  const projX = ax + t * dx;
  const projY = ay + t * dy;
  return Math.round(Math.hypot(px - projX, py - projY));
}

/**
 * Matches GPS coordinates to the nearest pedestrian RouteSegment within a safe snap radius.
 * Returns null when no segment is within maxSnapMeters to avoid snapping to unrelated roads.
 */
export function findNearestSegment(
  lat: number,
  lng: number,
  segments: RouteSegment[],
  maxSnapMeters = 45
): { segment: RouteSegment; distanceMeters: number } | null {
  let best: { segment: RouteSegment; distanceMeters: number } | null = null;
  for (const seg of segments) {
    const dist = pointToSegmentMeters(lat, lng, seg);
    if (dist <= maxSnapMeters && (!best || dist < best.distanceMeters)) {
      best = { segment: seg, distanceMeters: dist };
    }
  }
  return best;
}

/**
 * Evaluates observation freshness for a pedestrian segment based on configurable temporal rules.
 * Unknown segments are never marked fresh or accessible.
 */
export function evaluateSegmentFreshness(
  segment: RouteSegment,
  nowMs: number = Date.now(),
  rules: FreshnessRulesConfig = DEFAULT_FRESHNESS_RULES
): { status: FreshnessStatus; ageHours: number | null; ruleNote: string } {
  if (segment.accessibilityStatus === 'unknown' || !segment.lastObservedAt) {
    return {
      status: 'unknown',
      ageHours: null,
      ruleNote: 'No verified observation timestamp on file. Unknown segments are never assumed accessible.',
    };
  }

  const observedMs = Date.parse(segment.lastObservedAt);
  if (Number.isNaN(observedMs)) {
    return {
      status: 'unknown',
      ageHours: null,
      ruleNote: 'Observation timestamp unavailable.',
    };
  }

  const ageHours = Math.max(0, (nowMs - observedMs) / (1000 * 60 * 60));
  const isTemporary =
    segment.accessibilityStatus === 'temporarily_obstructed' ||
    segment.accessibilityAttributes.temporaryOrPermanentCondition === 'temporary';

  if (isTemporary) {
    if (ageHours <= rules.temporaryFreshHours) {
      return {
        status: 'fresh',
        ageHours: Number(ageHours.toFixed(1)),
        ruleNote: `Temporary condition observed ${ageHours.toFixed(1)}h ago (revalidation window: ${rules.temporaryFreshHours}h).`,
      };
    }
    if (ageHours <= rules.temporaryStaleHours) {
      return {
        status: 'aging',
        ageHours: Number(ageHours.toFixed(1)),
        ruleNote: `Temporary condition is ${Math.round(ageHours)}h old — community re-check recommended.`,
      };
    }
    return {
      status: 'stale',
      ageHours: Number(ageHours.toFixed(1)),
      ruleNote: `Stale temporary observation (>${rules.temporaryStaleHours}h old) — condition may have changed.`,
    };
  }

  const ageDays = ageHours / 24;
  if (ageDays <= rules.permanentFreshDays) {
    return {
      status: 'fresh',
      ageHours: Number(ageHours.toFixed(1)),
      ruleNote: `Infrastructure observation is ${Math.round(ageDays)}d old (within ${rules.permanentFreshDays}-day window).`,
    };
  }
  if (ageDays <= rules.permanentStaleDays) {
    return {
      status: 'aging',
      ageHours: Number(ageHours.toFixed(1)),
      ruleNote: `Infrastructure observation is ${Math.round(ageDays)}d old — periodic revalidation advised.`,
    };
  }
  return {
    status: 'stale',
    ageHours: Number(ageHours.toFixed(1)),
    ruleNote: `Stale observation (>${rules.permanentStaleDays}d old) — re-verification needed.`,
  };
}

/**
 * Detects nearby reports with the same category within a distance and time window.
 * Suggests potential duplicates rather than auto-merging.
 */
export function detectPotentialDuplicates(
  candidate: {
    latitude: number;
    longitude: number;
    category: string;
    createdAtMs?: number;
  },
  existingReports: AccessibilityReport[],
  options: { maxDistanceMeters?: number; maxAgeHours?: number } = {}
): DuplicateSuggestion[] {
  const maxDist = options.maxDistanceMeters ?? 75;
  const maxAgeHours = options.maxAgeHours ?? 72;
  const nowMs = candidate.createdAtMs ?? Date.now();

  const matches: DuplicateSuggestion[] = [];
  for (const report of existingReports) {
    if (report.reportStatus === 'resolved' || report.reportStatus === 'rejected') {
      continue;
    }
    if (report.category !== candidate.category) {
      continue;
    }
    const dist = haversineMeters(
      candidate.latitude,
      candidate.longitude,
      report.latitude,
      report.longitude
    );
    if (dist > maxDist) {
      continue;
    }
    const reportMs = Date.parse(report.createdAt);
    const ageHours = Number.isNaN(reportMs)
      ? 0
      : Math.abs(nowMs - reportMs) / (1000 * 60 * 60);
    if (ageHours <= maxAgeHours) {
      matches.push({
        report,
        distanceMeters: dist,
        ageHours: Number(ageHours.toFixed(1)),
      });
    }
  }

  return matches.sort((a, b) => a.distanceMeters - b.distanceMeters);
}

/**
 * Evaluates auditable community verification consensus.
 * Never treats a single unqualified vote as definitive proof.
 */
export function evaluateVerificationOutcome(
  verifications: VerificationRecord[]
): {
  nextVerificationStatus: 'unverified' | 'under_verification' | 'verified' | 'disputed';
  nextReportStatus: 'awaiting_verification' | 'verified' | 'disputed';
  confirmCount: number;
  disputeCount: number;
  moderatorConfirmed: boolean;
  summary: string;
} {
  let confirmCount = 0;
  let disputeCount = 0;
  let moderatorConfirmed = false;
  let moderatorDisputed = false;

  // Deduplicate by userId (latest vote wins) so a single user cannot cast multiple independent votes
  const uniqueByUser = new Map<string, VerificationRecord>();
  const sorted = [...verifications].sort(
    (a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt)
  );
  for (const v of sorted) {
    uniqueByUser.set(v.userId, v);
  }

  for (const v of uniqueByUser.values()) {
    if (v.decision === 'confirmed') {
      confirmCount += 1;
      if (v.reviewerRole === 'moderator' || v.reviewerRole === 'admin') {
        moderatorConfirmed = true;
      }
    } else if (v.decision === 'incorrect' || v.decision === 'condition_changed') {
      disputeCount += 1;
      if (v.reviewerRole === 'moderator' || v.reviewerRole === 'admin') {
        moderatorDisputed = true;
      }
    }
  }

  if (moderatorDisputed || (disputeCount >= 2 && disputeCount >= confirmCount)) {
    return {
      nextVerificationStatus: 'disputed',
      nextReportStatus: 'disputed',
      confirmCount,
      disputeCount,
      moderatorConfirmed,
      summary: 'Disputed by reviewers — requires moderator inspection or fresh evidence.',
    };
  }

  if (moderatorConfirmed || (confirmCount >= 2 && disputeCount === 0)) {
    return {
      nextVerificationStatus: 'verified',
      nextReportStatus: 'verified',
      confirmCount,
      disputeCount,
      moderatorConfirmed,
      summary: moderatorConfirmed
        ? 'Verified with moderator/admin confirmation.'
        : `Verified by ${confirmCount} independent community confirmations.`,
    };
  }

  return {
    nextVerificationStatus: verifications.length > 0 ? 'under_verification' : 'unverified',
    nextReportStatus: 'awaiting_verification',
    confirmCount,
    disputeCount,
    moderatorConfirmed,
    summary:
      confirmCount === 1
        ? '1 community confirmation recorded. At least 1 more independent check or moderator review is required before marking verified.'
        : 'Awaiting independent community verification.',
  };
}

const PROFILE_SPEED_MPS: Record<MobilityProfile, number> = {
  wheelchair_user: 1.05,
  limited_mobility: 0.85,
  elderly_pedestrian: 0.95,
  general_pedestrian: 1.35,
};

interface SegmentCostResult {
  weight: number;
  barriers: CandidateRoute['knownBarriers'];
  isUnknown: boolean;
  isStale: boolean;
  isVerifiedAccessible: boolean;
}

/**
 * Evaluates a single segment's travel cost and transparent barrier reasons for a specific user profile.
 * Never produces an arbitrary universal accessibility score.
 */
export function evaluateSegmentForProfile(
  segment: RouteSegment,
  activeReports: AccessibilityReport[],
  preferences: AccessibilityPreferences,
  nowMs: number = Date.now()
): SegmentCostResult {
  let weight = segment.distanceMeters;
  const barriers: CandidateRoute['knownBarriers'] = [];
  const freshness = evaluateSegmentFreshness(segment, nowMs);
  const isStale = freshness.status === 'stale';
  const isUnknown = segment.accessibilityStatus === 'unknown';
  const isVerifiedAccessible = segment.accessibilityStatus === 'verified_accessible';

  const linkedReports = activeReports.filter(
    (r) =>
      r.segmentId === segment.id &&
      r.reportStatus !== 'resolved' &&
      r.reportStatus !== 'rejected'
  );

  // Active reported barriers on this segment
  for (const r of linkedReports) {
    const severityPenalty: Record<SeverityLevel, number> = {
      low: 180,
      medium: 450,
      high: 1100,
      critical: 2400,
    };
    const multiplier =
      preferences.avoidObstructions || preferences.profile === 'wheelchair_user' ? 1.5 : 1.0;
    weight += severityPenalty[r.severity] * multiplier;
    barriers.push({
      segmentId: segment.id,
      streetName: segment.streetName,
      reason: `${r.description} (${r.verificationStatus.replace('_', ' ')})`,
      severity: r.severity,
      reportId: r.id,
    });
  }

  // Segment status penalties when no separate linked report already added it
  if (linkedReports.length === 0) {
    if (segment.accessibilityStatus === 'reported_barrier') {
      weight += preferences.avoidObstructions ? 1600 : 900;
      barriers.push({
        segmentId: segment.id,
        streetName: segment.streetName,
        reason: 'Reported accessibility barrier on segment',
        severity: 'high',
      });
    } else if (segment.accessibilityStatus === 'temporarily_obstructed') {
      weight += preferences.avoidObstructions ? 950 : 500;
      barriers.push({
        segmentId: segment.id,
        streetName: segment.streetName,
        reason: 'Temporary footpath obstruction reported',
        severity: 'medium',
      });
    } else if (segment.accessibilityStatus === 'not_suitable') {
      weight += 2200;
      barriers.push({
        segmentId: segment.id,
        streetName: segment.streetName,
        reason: 'Segment marked not suitable for mobility aids',
        severity: 'high',
      });
    }
  }

  const attrs = segment.accessibilityAttributes;

  // Stairs constraint
  if (attrs.hasStairs === true) {
    if (preferences.avoidStairs || preferences.profile === 'wheelchair_user') {
      weight += 3200;
      barriers.push({
        segmentId: segment.id,
        streetName: segment.streetName,
        reason: 'Stairs present along pedestrian path',
        severity: 'critical',
      });
    } else if (preferences.profile === 'limited_mobility' || preferences.profile === 'elderly_pedestrian') {
      weight += 800;
      barriers.push({
        segmentId: segment.id,
        streetName: segment.streetName,
        reason: 'Steps on footpath may slow mobility',
        severity: 'medium',
      });
    }
  }

  // Ramp preference
  if (preferences.preferRamps && attrs.hasRamp === false) {
    weight += preferences.profile === 'wheelchair_user' ? 1400 : 550;
    barriers.push({
      segmentId: segment.id,
      streetName: segment.streetName,
      reason: 'Curb ramp missing at crossing',
      severity: preferences.profile === 'wheelchair_user' ? 'high' : 'medium',
    });
  }

  // Passage width check (only when measured!)
  if (
    preferences.preferWiderPassages &&
    attrs.clearPassageWidthCm !== null &&
    attrs.clearPassageWidthCm < 110
  ) {
    weight += 700;
    barriers.push({
      segmentId: segment.id,
      streetName: segment.streetName,
      reason: `Measured clear width is narrow (~${attrs.clearPassageWidthCm} cm)`,
      severity: 'medium',
    });
  }

  // Surface condition
  if (attrs.surfaceCondition === 'damaged' && preferences.profile !== 'general_pedestrian') {
    weight += 650;
  } else if (attrs.surfaceCondition === 'uneven' && preferences.profile === 'wheelchair_user') {
    weight += 320;
  }

  // Unknown segments are penalized honestly — never treated as verified accessible
  if (isUnknown) {
    weight += preferences.preferVerifiedSegments ? 650 : 280;
  }

  // Stale observations carry moderate uncertainty penalty
  if (isStale) {
    weight += 240;
  }

  return {
    weight,
    barriers,
    isUnknown,
    isStale,
    isVerifiedAccessible,
  };
}

/**
 * Graph-based Personalized Route Comparison Engine.
 * Finds up to 3 distinct simple paths between startNodeId and endNodeId in the Living Accessibility Graph
 * and ranks them transparently with explicit reasons and cautions.
 */
export function computeCandidateRoutes(
  nodes: GraphNode[],
  segments: RouteSegment[],
  reports: AccessibilityReport[],
  startNodeId: string,
  endNodeId: string,
  preferences: AccessibilityPreferences,
  nowMs: number = Date.now()
): CandidateRoute[] {
  if (!startNodeId || !endNodeId || startNodeId === endNodeId) {
    return [];
  }

  const nodeMap = new Map<string, GraphNode>();
  for (const n of nodes) {
    nodeMap.set(n.id, n);
  }
  if (!nodeMap.has(startNodeId) || !nodeMap.has(endNodeId)) {
    return [];
  }

  // Build undirected adjacency list
  const adjacency = new Map<
    string,
    Array<{ to: string; segment: RouteSegment; reversed: boolean }>
  >();
  for (const seg of segments) {
    const forward = adjacency.get(seg.startNodeId) ?? [];
    forward.push({ to: seg.endNodeId, segment: seg, reversed: false });
    adjacency.set(seg.startNodeId, forward);

    const backward = adjacency.get(seg.endNodeId) ?? [];
    backward.push({ to: seg.startNodeId, segment: seg, reversed: true });
    adjacency.set(seg.endNodeId, backward);
  }

  // Enumerate simple paths up to depth 7 (safe for civic corridor graph)
  const rawPaths: Array<{
    segments: Array<{ segment: RouteSegment; reversed: boolean }>;
  }> = [];
  const visited = new Set<string>([startNodeId]);

  function dfs(
    current: string,
    path: Array<{ segment: RouteSegment; reversed: boolean }>
  ) {
    if (rawPaths.length >= 25) return;
    if (current === endNodeId) {
      rawPaths.push({ segments: [...path] });
      return;
    }
    if (path.length >= 7) return;

    const neighbors = adjacency.get(current) ?? [];
    for (const edge of neighbors) {
      if (!visited.has(edge.to)) {
        visited.add(edge.to);
        path.push({ segment: edge.segment, reversed: edge.reversed });
        dfs(edge.to, path);
        path.pop();
        visited.delete(edge.to);
      }
    }
  }

  dfs(startNodeId, []);

  if (rawPaths.length === 0) {
    return [];
  }

  const speedMps = PROFILE_SPEED_MPS[preferences.profile] ?? 1.1;

  const evaluated = rawPaths.map((p, idx) => {
    let totalCost = 0;
    let totalDistanceMeters = 0;
    let unknownSegmentsCount = 0;
    let staleSegmentsCount = 0;
    let verifiedSegmentsCount = 0;
    const knownBarriers: CandidateRoute['knownBarriers'] = [];
    const pathCoordinates: Array<{ lat: number; lng: number }> = [];

    p.segments.forEach((entry, sIdx) => {
      const seg = entry.segment;
      totalDistanceMeters += seg.distanceMeters;
      const evalRes = evaluateSegmentForProfile(seg, reports, preferences, nowMs);
      totalCost += evalRes.weight;
      if (evalRes.isUnknown) unknownSegmentsCount += 1;
      if (evalRes.isStale) staleSegmentsCount += 1;
      if (evalRes.isVerifiedAccessible) verifiedSegmentsCount += 1;
      knownBarriers.push(...evalRes.barriers);

      const startPt = entry.reversed
        ? { lat: seg.endLatitude, lng: seg.endLongitude }
        : { lat: seg.startLatitude, lng: seg.startLongitude };
      const endPt = entry.reversed
        ? { lat: seg.startLatitude, lng: seg.startLongitude }
        : { lat: seg.endLatitude, lng: seg.endLongitude };
      if (sIdx === 0) {
        pathCoordinates.push(startPt);
      }
      pathCoordinates.push(endPt);
    });

    const totalSegs = p.segments.length;
    const verificationCoveragePct =
      totalSegs > 0 ? Math.round((verifiedSegmentsCount / totalSegs) * 100) : 0;
    const estimatedMinutes = Math.max(1, Math.round(totalDistanceMeters / speedMps / 60));

    return {
      idx,
      totalCost,
      totalDistanceMeters,
      estimatedMinutes,
      segments: p.segments.map((e) => e.segment),
      segmentIds: p.segments.map((e) => e.segment.id),
      pathCoordinates,
      knownBarriers,
      unknownSegmentsCount,
      staleSegmentsCount,
      verifiedSegmentsCount,
      verificationCoveragePct,
      isSyntheticDemoRoute: p.segments.some((e) => e.segment.isSynthetic),
    };
  });

  // Sort by personalized accessibility-weighted cost, then pick top 3 distinct corridor options
  evaluated.sort((a, b) => a.totalCost - b.totalCost || a.totalDistanceMeters - b.totalDistanceMeters);

  // Also ensure the shortest distance route is included for transparent comparison if different
  const shortestByDistance = [...evaluated].sort(
    (a, b) => a.totalDistanceMeters - b.totalDistanceMeters
  )[0];

  const selected: typeof evaluated = [];
  for (const item of evaluated) {
    if (selected.length >= 3) break;
    const key = item.segmentIds.join('|');
    if (!selected.some((s) => s.segmentIds.join('|') === key)) {
      selected.push(item);
    }
  }
  if (
    shortestByDistance &&
    !selected.some(
      (s) => s.segmentIds.join('|') === shortestByDistance.segmentIds.join('|')
    )
  ) {
    if (selected.length >= 3) {
      selected[2] = shortestByDistance;
    } else {
      selected.push(shortestByDistance);
    }
  }

  return selected.map((item, rank) => {
    const isRecommended = rank === 0;
    const streetSummary = Array.from(new Set(item.segments.map((s) => s.streetName)))
      .slice(0, 2)
      .join(' → ');

    const recommendationReasons: string[] = [];
    const cautions: string[] = [];

    if (item.knownBarriers.length === 0) {
      recommendationReasons.push('No active accessibility barriers reported along these segments.');
    } else {
      cautions.push(
        `${item.knownBarriers.length} active barrier${item.knownBarriers.length > 1 ? 's' : ''} reported along this corridor.`
      );
    }

    if (item.verificationCoveragePct >= 60) {
      recommendationReasons.push(
        `${item.verificationCoveragePct}% of segments (${item.verifiedSegmentsCount}/${item.segments.length}) have verified accessibility observations.`
      );
    } else {
      cautions.push(
        `Limited verification coverage (${item.verificationCoveragePct}% verified).`
      );
    }

    if (item.unknownSegmentsCount > 0) {
      cautions.push(
        `${item.unknownSegmentsCount} segment${item.unknownSegmentsCount > 1 ? 's have' : ' has'} unknown accessibility status and cannot be assumed clear.`
      );
    }

    if (item.staleSegmentsCount > 0) {
      cautions.push(
        `${item.staleSegmentsCount} segment observation${item.staleSegmentsCount > 1 ? 's are' : ' is'} stale and need revalidation.`
      );
    }

    if (
      rank === 0 &&
      selected.length > 1 &&
      item.totalDistanceMeters > selected[1].totalDistanceMeters &&
      item.knownBarriers.length < selected[1].knownBarriers.length
    ) {
      const extraM = item.totalDistanceMeters - selected[1].totalDistanceMeters;
      recommendationReasons.push(
        `Adds ${extraM}m compared to the shorter path to bypass reported barriers.`
      );
    }

    if (rank > 0 && item.totalDistanceMeters < selected[0].totalDistanceMeters) {
      recommendationReasons.push(
        `Shorter by ${selected[0].totalDistanceMeters - item.totalDistanceMeters}m, but carries higher barrier or uncertainty risk.`
      );
    }

    const label = isRecommended
      ? `Recommended: via ${streetSummary}`
      : `Alternative ${rank}: via ${streetSummary}`;

    return {
      id: `route-${rank + 1}-${item.segmentIds[0]}`,
      label,
      segmentIds: item.segmentIds,
      segments: item.segments,
      pathCoordinates: item.pathCoordinates,
      totalDistanceMeters: item.totalDistanceMeters,
      estimatedMinutes: item.estimatedMinutes,
      knownBarriers: item.knownBarriers,
      unknownSegmentsCount: item.unknownSegmentsCount,
      staleSegmentsCount: item.staleSegmentsCount,
      verifiedSegmentsCount: item.verifiedSegmentsCount,
      verificationCoveragePct: item.verificationCoveragePct,
      isRecommended,
      recommendationReasons,
      cautions,
      isSyntheticDemoRoute: item.isSyntheticDemoRoute,
    };
  });
}
