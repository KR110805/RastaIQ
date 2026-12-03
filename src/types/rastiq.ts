export type UserRole = 'user' | 'moderator' | 'admin';

export type LanguageCode = 'en' | 'mr' | 'hi';

export type MobilityProfile =
  | 'wheelchair_user'
  | 'limited_mobility'
  | 'elderly_pedestrian'
  | 'general_pedestrian';

export interface AccessibilityPreferences {
  profile: MobilityProfile;
  avoidStairs: boolean;
  preferRamps: boolean;
  avoidObstructions: boolean;
  preferVerifiedSegments: boolean;
  preferWiderPassages: boolean;
}

export interface UserProfile {
  id: string;
  name: string;
  email: string;
  photoURL?: string;
  role: UserRole;
  language: LanguageCode;
  accessibilityPreferences: AccessibilityPreferences;
  createdAt: string;
  updatedAt: string;
  isDemoAccount?: boolean;
}

export interface PublicProfile {
  id: string;
  displayName: string;
  role: UserRole;
  verifiedContributions: number;
  updatedAt: string;
}

export type IssueCategory =
  | 'blocked_ramp'
  | 'missing_ramp'
  | 'stairs_on_route'
  | 'broken_footpath'
  | 'construction_barrier'
  | 'parked_vehicle'
  | 'narrow_passage'
  | 'damaged_tactile_paving'
  | 'missing_crossing'
  | 'other_barrier';

export type SeverityLevel = 'low' | 'medium' | 'high' | 'critical';

export type VerificationStatus =
  | 'unverified'
  | 'under_verification'
  | 'verified'
  | 'disputed'
  | 'resolved';

export type ReportStatus =
  | 'draft'
  | 'submitted'
  | 'ai_analysed'
  | 'awaiting_verification'
  | 'verified'
  | 'disputed'
  | 'resolved'
  | 'rejected';

export type SegmentStatus =
  | 'verified_accessible'
  | 'reported_barrier'
  | 'temporarily_obstructed'
  | 'under_verification'
  | 'unknown'
  | 'not_suitable';

export type FreshnessStatus = 'fresh' | 'aging' | 'stale' | 'unknown';

export type VerificationDecision =
  | 'confirmed'
  | 'incorrect'
  | 'partially_correct'
  | 'condition_changed'
  | 'more_info_needed';

export interface GeminiAnalysisResult {
  issue_detected: boolean;
  issue_type: IssueCategory;
  description: string;
  severity: SeverityLevel;
  visible_evidence: string[];
  affected_users: string[];
  confidence: number;
  requires_human_verification: true;
  unknowns: string[];
  suggested_action: string;
  model_used?: string;
  analyzed_at?: string;
}

export interface ResolutionComparisonResult {
  apparent_change_detected: boolean;
  summary: string;
  visible_differences: string[];
  remaining_concerns: string[];
  unknowns: string[];
  recommended_review_outcome: 'likely_resolved' | 'partially_cleared' | 'still_obstructed' | 'inconclusive';
  human_confirmation_required: true;
  model_used?: string;
  analyzed_at?: string;
}

export interface AccessibilityReport {
  id: string;
  userId: string;
  reporterName: string;
  segmentId?: string;
  locality: string;
  category: IssueCategory;
  issueType: IssueCategory;
  description: string;
  latitude: number;
  longitude: number;
  imageURL?: string;
  resolutionImageURL?: string;
  severity: SeverityLevel;
  aiAnalysis?: GeminiAnalysisResult;
  resolutionComparison?: ResolutionComparisonResult;
  verificationStatus: VerificationStatus;
  reportStatus: ReportStatus;
  temporaryOrPermanent: 'temporary' | 'permanent';
  affectedUsers: string[];
  isSynthetic: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface SegmentAttributes {
  surfaceCondition: 'smooth' | 'uneven' | 'damaged' | 'unknown';
  hasRamp: boolean | null;
  clearPassageWidthCm: number | null;
  hasStairs: boolean | null;
  hasObstruction: boolean | null;
  hasTactilePaving: boolean | null;
  crossingAvailable: boolean | null;
  temporaryOrPermanentCondition: 'temporary' | 'permanent' | 'unknown';
}

export interface GraphNode {
  id: string;
  name: string;
  locality: string;
  latitude: number;
  longitude: number;
}

export interface RouteSegment {
  id: string;
  startNodeId: string;
  endNodeId: string;
  startLatitude: number;
  startLongitude: number;
  endLatitude: number;
  endLongitude: number;
  streetName: string;
  locality: string;
  distanceMeters: number;
  accessibilityStatus: SegmentStatus;
  accessibilityAttributes: SegmentAttributes;
  latestObservationId?: string;
  lastObservedAt?: string;
  freshnessStatus: FreshnessStatus;
  sourceAttribution?: string;
  isSynthetic: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface AbuseReport {
  id: string;
  userId: string;
  targetType: 'report' | 'comment';
  targetId: string;
  reason: string;
  status: 'open' | 'reviewed' | 'dismissed';
  createdAt: string;
}

export interface ObservationRecord {
  id: string;
  reportId: string;
  segmentId: string;
  userId: string;
  imageURL?: string;
  verificationStatus: VerificationStatus;
  sourceType: 'community_report' | 'resolution_check' | 'moderator_audit' | 'synthetic_demo';
  createdAt: string;
}

export interface VerificationRecord {
  id: string;
  reportId: string;
  userId: string;
  reviewerName: string;
  reviewerRole: UserRole;
  decision: VerificationDecision;
  explanation: string;
  createdAt: string;
}

export interface IssueHistoryEntry {
  id: string;
  reportId: string;
  previousStatus: string;
  newStatus: string;
  evidenceId?: string;
  note?: string;
  updatedBy: string;
  updatedByName: string;
  createdAt: string;
}

export interface ReportComment {
  id: string;
  reportId: string;
  userId: string;
  authorName: string;
  message: string;
  createdAt: string;
}

export interface AppNotification {
  id: string;
  userId: string;
  type: 'verification' | 'resolution' | 'comment' | 'moderation' | 'alert';
  message: string;
  reportId?: string;
  read: boolean;
  createdAt: string;
}

export interface DuplicateSuggestion {
  report: AccessibilityReport;
  distanceMeters: number;
  ageHours: number;
}

export interface CandidateRoute {
  id: string;
  label: string;
  segmentIds: string[];
  segments: RouteSegment[];
  pathCoordinates: Array<{ lat: number; lng: number }>;
  totalDistanceMeters: number;
  estimatedMinutes: number;
  knownBarriers: Array<{
    segmentId: string;
    streetName: string;
    reason: string;
    severity: SeverityLevel;
    reportId?: string;
  }>;
  unknownSegmentsCount: number;
  staleSegmentsCount: number;
  verifiedSegmentsCount: number;
  verificationCoveragePct: number;
  isRecommended: boolean;
  recommendationReasons: string[];
  cautions: string[];
  isSyntheticDemoRoute: boolean;
}

export const ISSUE_CATEGORY_LABELS: Record<IssueCategory, string> = {
  blocked_ramp: 'Blocked Wheelchair Ramp',
  missing_ramp: 'Missing Curb Ramp',
  stairs_on_route: 'Stairs on Pedestrian Route',
  broken_footpath: 'Broken or Uneven Footpath',
  construction_barrier: 'Temporary Construction Barrier',
  parked_vehicle: 'Parked Vehicle Obstructing Path',
  narrow_passage: 'Narrow or Obstructed Passage',
  damaged_tactile_paving: 'Damaged Tactile Paving',
  missing_crossing: 'Missing or Difficult Crossing',
  other_barrier: 'Other Accessibility Barrier',
};

export const AFFECTED_USER_LABELS: Record<string, string> = {
  wheelchair_users: 'Wheelchair users',
  limited_mobility: 'Limited mobility pedestrians',
  elderly_pedestrians: 'Elderly pedestrians',
  visually_impaired: 'Visually impaired pedestrians',
  stroller_caregivers: 'Caregivers & strollers',
  general_pedestrians: 'General pedestrians',
};

export const SEGMENT_STATUS_META: Record<
  SegmentStatus,
  { label: string; shortLabel: string; colorHex: string; textClass: string; bgTintClass: string }
> = {
  verified_accessible: {
    label: 'Verified suitable for criteria',
    shortLabel: 'Verified Suitable',
    colorHex: '#32B89A',
    textClass: 'text-[#1D7A65]',
    bgTintClass: 'bg-[#32B89A]/12',
  },
  reported_barrier: {
    label: 'Reported barrier',
    shortLabel: 'Reported Barrier',
    colorHex: '#DC5B61',
    textClass: 'text-[#B5373D]',
    bgTintClass: 'bg-[#DC5B61]/12',
  },
  temporarily_obstructed: {
    label: 'Temporarily obstructed',
    shortLabel: 'Temp. Obstructed',
    colorHex: '#E8A43B',
    textClass: 'text-[#9A630D]',
    bgTintClass: 'bg-[#E8A43B]/15',
  },
  under_verification: {
    label: 'Under verification',
    shortLabel: 'Under Verification',
    colorHex: '#4778E8',
    textClass: 'text-[#2853B8]',
    bgTintClass: 'bg-[#4778E8]/12',
  },
  unknown: {
    label: 'Unknown (never assumed accessible)',
    shortLabel: 'Unknown',
    colorHex: '#747B91',
    textClass: 'text-[#52586B]',
    bgTintClass: 'bg-[#747B91]/12',
  },
  not_suitable: {
    label: 'Not suitable for selected profile',
    shortLabel: 'Not Suitable',
    colorHex: '#B5373D',
    textClass: 'text-[#96282D]',
    bgTintClass: 'bg-[#DC5B61]/15',
  },
};
