import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  type User as FirebaseUser,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  auth,
  db,
  googleProvider,
  handleFirestoreError,
  OperationType,
} from '../services/firebase';
import { deleteUploadedImage, submitServerVerification } from '../services/api';
import {
  createSeedComments,
  createSeedHistory,
  createSeedNotifications,
  createSeedPublicProfiles,
  createSeedReports,
  createSeedRouteSegments,
  createSeedVerifications,
  SEED_GRAPH_NODES,
} from '../domain/seedData';
import { evaluateVerificationOutcome } from '../domain/accessibilityGraph';
import type {
  AccessibilityPreferences,
  AccessibilityReport,
  AppNotification,
  GeminiAnalysisResult,
  GraphNode,
  IssueCategory,
  IssueHistoryEntry,
  LanguageCode,
  PublicProfile,
  ReportComment,
  ReportStatus,
  ResolutionComparisonResult,
  RouteSegment,
  SegmentStatus,
  SeverityLevel,
  UserProfile,
  UserRole,
  VerificationDecision,
  VerificationRecord,
} from '../types/rastiq';

const DEMO_STORAGE_KEY = 'rastiq_demo_workspace_v1';

export const DEFAULT_ACCESSIBILITY_PREFERENCES: AccessibilityPreferences = {
  profile: 'wheelchair_user',
  avoidStairs: true,
  preferRamps: true,
  avoidObstructions: true,
  preferVerifiedSegments: true,
  preferWiderPassages: true,
};

interface DemoStoreState {
  reports: AccessibilityReport[];
  routeSegments: RouteSegment[];
  verifications: VerificationRecord[];
  issueHistory: IssueHistoryEntry[];
  comments: ReportComment[];
  publicProfiles: PublicProfile[];
  notifications: AppNotification[];
  demoRole: UserRole;
  demoUserName: string;
  demoLanguage: LanguageCode;
  demoPrefs: AccessibilityPreferences;
  guidedDemoActive: boolean;
  guidedDemoStep: number;
  guidedDemoReportId: string | null;
}

export interface ToastMessage {
  id: string;
  type: 'success' | 'error' | 'info' | 'warning';
  message: string;
}

function createInitialDemoState(): DemoStoreState {
  return {
    reports: createSeedReports(),
    routeSegments: createSeedRouteSegments(),
    verifications: createSeedVerifications(),
    issueHistory: createSeedHistory(),
    comments: createSeedComments(),
    publicProfiles: createSeedPublicProfiles(),
    notifications: createSeedNotifications('demo_user_ananya'),
    demoRole: 'user',
    demoUserName: 'Ananya Deshmukh',
    demoLanguage: 'en',
    demoPrefs: { ...DEFAULT_ACCESSIBILITY_PREFERENCES },
    guidedDemoActive: false,
    guidedDemoStep: 0,
    guidedDemoReportId: null,
  };
}

function loadDemoState(): DemoStoreState {
  try {
    const raw = window.localStorage.getItem(DEMO_STORAGE_KEY);
    if (!raw) return createInitialDemoState();
    const parsed = JSON.parse(raw) as Partial<DemoStoreState>;
    const fallback = createInitialDemoState();
    return {
      ...fallback,
      ...parsed,
      reports: Array.isArray(parsed.reports) && parsed.reports.length > 0 ? parsed.reports : fallback.reports,
      routeSegments:
        Array.isArray(parsed.routeSegments) && parsed.routeSegments.length > 0
          ? parsed.routeSegments
          : fallback.routeSegments,
      verifications: Array.isArray(parsed.verifications) ? parsed.verifications : fallback.verifications,
      issueHistory: Array.isArray(parsed.issueHistory) ? parsed.issueHistory : fallback.issueHistory,
      comments: Array.isArray(parsed.comments) ? parsed.comments : fallback.comments,
      publicProfiles: Array.isArray(parsed.publicProfiles) ? parsed.publicProfiles : fallback.publicProfiles,
      notifications: Array.isArray(parsed.notifications) ? parsed.notifications : fallback.notifications,
      demoPrefs: parsed.demoPrefs ?? fallback.demoPrefs,
    };
  } catch {
    return createInitialDemoState();
  }
}

function tsToIso(val: unknown): string {
  if (!val) return new Date().toISOString();
  if (typeof val === 'string') return val;
  if (val instanceof Timestamp) return val.toDate().toISOString();
  if (typeof val === 'object' && val !== null && 'toDate' in val && typeof (val as { toDate: () => Date }).toDate === 'function') {
    return (val as { toDate: () => Date }).toDate().toISOString();
  }
  return new Date().toISOString();
}

function makeId(prefix: string): string {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

export interface CreateReportInput {
  locality: string;
  category: IssueCategory;
  description: string;
  latitude: number;
  longitude: number;
  imageURL?: string;
  severity: SeverityLevel;
  temporaryOrPermanent: 'temporary' | 'permanent';
  affectedUsers: string[];
  segmentId?: string;
  aiAnalysis?: GeminiAnalysisResult;
  isSynthetic?: boolean;
}

interface RastIQContextValue {
  authReady: boolean;
  firebaseUser: FirebaseUser | null;
  currentUser: UserProfile | null;
  isDemoMode: boolean;
  enterDemoMode: (role?: UserRole) => void;
  exitDemoMode: () => void;
  switchDemoRole: (role: UserRole) => void;
  signInWithGoogle: () => Promise<void>;
  loginWithEmail: (email: string, password: string) => Promise<void>;
  registerWithEmail: (name: string, email: string, password: string) => Promise<void>;
  sendResetPassword: (email: string) => Promise<void>;
  logout: () => Promise<void>;

  graphNodes: GraphNode[];
  routeSegments: RouteSegment[];
  reports: AccessibilityReport[];
  verifications: VerificationRecord[];
  issueHistory: IssueHistoryEntry[];
  comments: ReportComment[];
  publicProfiles: PublicProfile[];
  notifications: AppNotification[];
  dataLoading: boolean;

  createReport: (input: CreateReportInput) => Promise<AccessibilityReport>;
  submitVerification: (
    reportId: string,
    decision: VerificationDecision,
    explanation: string
  ) => Promise<void>;
  addComment: (reportId: string, message: string) => Promise<void>;
  submitResolution: (
    reportId: string,
    resolutionImageURL: string,
    comparison: ResolutionComparisonResult | undefined,
    confirmResolved: boolean,
    reviewerNote: string
  ) => Promise<void>;
  moderateReport: (reportId: string, nextStatus: ReportStatus, note: string) => Promise<void>;
  deleteReport: (reportId: string) => Promise<void>;
  updateUserProfile: (updates: {
    name?: string;
    language?: LanguageCode;
    accessibilityPreferences?: AccessibilityPreferences;
  }) => Promise<void>;
  updateUserRole: (targetUserId: string, newRole: UserRole) => Promise<void>;
  markNotificationRead: (notificationId: string) => Promise<void>;
  deleteOwnReports: () => Promise<number>;
  flagAbuse: (targetType: 'report' | 'comment', targetId: string, reason: string) => Promise<void>;
  resetDemoData: () => void;
  seedDemoDataToFirestore: () => Promise<void>;

  // Guided Demo Flow
  guidedDemoActive: boolean;
  guidedDemoStep: number;
  guidedDemoReportId: string | null;
  startGuidedDemo: () => void;
  setGuidedDemoStep: (step: number, reportId?: string | null) => void;
  stopGuidedDemo: () => void;

  // Toasts
  toasts: ToastMessage[];
  notify: (type: ToastMessage['type'], message: string) => void;
  dismissToast: (id: string) => void;
}

const RastIQContext = createContext<RastIQContextValue | null>(null);

export const RastIQProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [firebaseProfile, setFirebaseProfile] = useState<UserProfile | null>(null);
  const [isDemoMode, setIsDemoMode] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem('rastiq_demo_active') !== 'false';
    } catch {
      return true;
    }
  });

  const [demoState, setDemoState] = useState<DemoStoreState>(() => loadDemoState());
  const [fsReports, setFsReports] = useState<AccessibilityReport[]>([]);
  const [fsSegments, setFsSegments] = useState<RouteSegment[]>([]);
  const [fsVerifications, setFsVerifications] = useState<VerificationRecord[]>([]);
  const [fsHistory, setFsHistory] = useState<IssueHistoryEntry[]>([]);
  const [fsComments, setFsComments] = useState<ReportComment[]>([]);
  const [fsPublicProfiles, setFsPublicProfiles] = useState<PublicProfile[]>([]);
  const [fsNotifications, setFsNotifications] = useState<AppNotification[]>([]);
  const [dataLoading, setDataLoading] = useState(false);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const notify = useCallback((type: ToastMessage['type'], message: string) => {
    const id = makeId('toast');
    setToasts((prev) => [...prev.slice(-3), { id, type, message }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4500);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  // Persist demo state across page refreshes
  useEffect(() => {
    try {
      window.localStorage.setItem(DEMO_STORAGE_KEY, JSON.stringify(demoState));
    } catch {
      // Ignore storage quota issues
    }
  }, [demoState]);

  useEffect(() => {
    try {
      window.localStorage.setItem('rastiq_demo_active', String(isDemoMode));
    } catch {
      // Ignore
    }
  }, [isDemoMode]);

  // Listen to Firebase Auth state
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (fbUser) => {
      setFirebaseUser(fbUser);
      if (!fbUser) {
        setFirebaseProfile(null);
        setAuthReady(true);
        return;
      }

      setIsDemoMode(false);
      try {
        const userRef = doc(db, 'users', fbUser.uid);
        const snap = await getDoc(userRef);

        // Determine authoritative role strictly from verified token claims or /admins/{uid}
        let role: UserRole = 'user';
        try {
          const tokenResult = await fbUser.getIdTokenResult();
          if (tokenResult.claims?.role === 'admin' || tokenResult.claims?.admin === true) {
            role = 'admin';
          } else if (
            tokenResult.claims?.role === 'moderator' ||
            tokenResult.claims?.moderator === true
          ) {
            role = 'moderator';
          }
        } catch {
          // Ignore token claim read failure
        }

        if (role === 'user' && fbUser.emailVerified) {
          try {
            const adminSnap = await getDoc(doc(db, 'admins', fbUser.uid));
            if (adminSnap.exists()) {
              const adminRole = adminSnap.data().role;
              if (adminRole === 'admin' || adminRole === 'moderator') {
                role = adminRole;
              }
            }
          } catch {
            // Non-admin cannot read other admin docs; safe fallback
          }
        }

        if (snap.exists()) {
          const data = snap.data();
          setFirebaseProfile({
            id: fbUser.uid,
            name: data.name || fbUser.displayName || 'RastIQ Member',
            email: data.email || fbUser.email || '',
            photoURL: data.photoURL || fbUser.photoURL || '',
            role,
            language: (data.language as LanguageCode) || 'en',
            accessibilityPreferences:
              (data.accessibilityPreferences as AccessibilityPreferences) ||
              DEFAULT_ACCESSIBILITY_PREFERENCES,
            createdAt: tsToIso(data.createdAt),
            updatedAt: tsToIso(data.updatedAt),
            isDemoAccount: false,
          });
        } else {
          const nowIso = new Date().toISOString();
          const newProfile: UserProfile = {
            id: fbUser.uid,
            name: fbUser.displayName || fbUser.email?.split('@')[0] || 'RastIQ Member',
            email: fbUser.email || '',
            photoURL: fbUser.photoURL || '',
            role,
            language: 'en',
            accessibilityPreferences: { ...DEFAULT_ACCESSIBILITY_PREFERENCES },
            createdAt: nowIso,
            updatedAt: nowIso,
            isDemoAccount: false,
          };

          if (fbUser.emailVerified) {
            try {
              await setDoc(userRef, {
                id: fbUser.uid,
                name: newProfile.name.slice(0, 120),
                email: newProfile.email.slice(0, 200),
                photoURL: (newProfile.photoURL || '').slice(0, 500),
                role: 'user',
                language: 'en',
                accessibilityPreferences: newProfile.accessibilityPreferences,
                createdAt: serverTimestamp(),
                updatedAt: serverTimestamp(),
              });
              await setDoc(doc(db, 'publicProfiles', fbUser.uid), {
                id: fbUser.uid,
                displayName: newProfile.name.slice(0, 120),
                role: 'user',
                verifiedContributions: 0,
                updatedAt: serverTimestamp(),
              });
            } catch (err) {
              console.warn('Could not initialize Firestore profile doc yet:', err);
            }
          }
          setFirebaseProfile(newProfile);
        }
      } catch (err) {
        console.error('Error loading Firebase profile:', err);
        setFirebaseProfile({
          id: fbUser.uid,
          name: fbUser.displayName || 'RastIQ Member',
          email: fbUser.email || '',
          photoURL: fbUser.photoURL || '',
          role: 'user',
          language: 'en',
          accessibilityPreferences: { ...DEFAULT_ACCESSIBILITY_PREFERENCES },
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
          isDemoAccount: false,
        });
      } finally {
        setAuthReady(true);
      }
    });

    return () => unsub();
  }, []);

  // Attach live Firestore snapshots ONLY when authenticated with Firebase
  useEffect(() => {
    if (!authReady || !firebaseUser) {
      return;
    }
    setDataLoading(true);

    const unsubs: Array<() => void> = [];

    const reportsQ = query(
      collection(db, 'reports'),
      where('reportStatus', '!=', 'draft'),
      limit(200)
    );
    unsubs.push(
      onSnapshot(
        reportsQ,
        (snap) => {
          const items: AccessibilityReport[] = snap.docs.map((d) => {
            const data = d.data();
            return {
              ...(data as AccessibilityReport),
              id: d.id,
              createdAt: tsToIso(data.createdAt),
              updatedAt: tsToIso(data.updatedAt),
            };
          });
          items.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
          setFsReports(items);
          setDataLoading(false);
        },
        (error) => {
          setDataLoading(false);
          handleFirestoreError(error, OperationType.LIST, 'reports');
        }
      )
    );

    const segmentsQ = query(
      collection(db, 'routeSegments'),
      where('isSynthetic', 'in', [true, false]),
      limit(200)
    );
    unsubs.push(
      onSnapshot(
        segmentsQ,
        (snap) => {
          const items: RouteSegment[] = snap.docs.map((d) => {
            const data = d.data();
            return {
              ...(data as RouteSegment),
              id: d.id,
              createdAt: tsToIso(data.createdAt),
              updatedAt: tsToIso(data.updatedAt),
            };
          });
          setFsSegments(items);
        },
        (error) => handleFirestoreError(error, OperationType.LIST, 'routeSegments')
      )
    );

    const verQ = query(
      collection(db, 'verifications'),
      where('decision', 'in', [
        'confirmed',
        'incorrect',
        'partially_correct',
        'condition_changed',
        'more_info_needed',
      ]),
      limit(200)
    );
    unsubs.push(
      onSnapshot(
        verQ,
        (snap) => {
          const items: VerificationRecord[] = snap.docs.map((d) => {
            const data = d.data();
            return {
              ...(data as VerificationRecord),
              id: d.id,
              createdAt: tsToIso(data.createdAt),
            };
          });
          setFsVerifications(items);
        },
        (error) => handleFirestoreError(error, OperationType.LIST, 'verifications')
      )
    );

    const histQ = query(collection(db, 'issueHistory'), where('reportId', '>=', ''), limit(200));
    unsubs.push(
      onSnapshot(
        histQ,
        (snap) => {
          const items: IssueHistoryEntry[] = snap.docs.map((d) => {
            const data = d.data();
            return {
              ...(data as IssueHistoryEntry),
              id: d.id,
              createdAt: tsToIso(data.createdAt),
            };
          });
          items.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
          setFsHistory(items);
        },
        (error) => handleFirestoreError(error, OperationType.LIST, 'issueHistory')
      )
    );

    const commentsQ = query(collection(db, 'comments'), where('reportId', '>=', ''), limit(200));
    unsubs.push(
      onSnapshot(
        commentsQ,
        (snap) => {
          const items: ReportComment[] = snap.docs.map((d) => {
            const data = d.data();
            return {
              ...(data as ReportComment),
              id: d.id,
              createdAt: tsToIso(data.createdAt),
            };
          });
          items.sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt));
          setFsComments(items);
        },
        (error) => handleFirestoreError(error, OperationType.LIST, 'comments')
      )
    );

    const profilesQ = query(
      collection(db, 'publicProfiles'),
      where('role', 'in', ['user', 'moderator', 'admin'])
    );
    unsubs.push(
      onSnapshot(
        profilesQ,
        (snap) => {
          const items: PublicProfile[] = snap.docs.map((d) => {
            const data = d.data();
            return {
              ...(data as PublicProfile),
              id: d.id,
              updatedAt: tsToIso(data.updatedAt),
            };
          });
          setFsPublicProfiles(items);
        },
        (error) => handleFirestoreError(error, OperationType.LIST, 'publicProfiles')
      )
    );

    const notifQ = query(
      collection(db, 'notifications'),
      where('userId', '==', firebaseUser.uid),
      limit(100)
    );
    unsubs.push(
      onSnapshot(
        notifQ,
        (snap) => {
          const items: AppNotification[] = snap.docs.map((d) => {
            const data = d.data();
            return {
              ...(data as AppNotification),
              id: d.id,
              createdAt: tsToIso(data.createdAt),
            };
          });
          items.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
          setFsNotifications(items);
        },
        (error) => handleFirestoreError(error, OperationType.LIST, 'notifications')
      )
    );

    return () => {
      unsubs.forEach((u) => u());
    };
  }, [authReady, firebaseUser]);

  const demoUserProfile: UserProfile = useMemo(() => {
    const roleMap: Record<UserRole, { id: string; name: string; email: string }> = {
      user: {
        id: 'demo_user_ananya',
        name: demoState.demoUserName || 'Ananya Deshmukh',
        email: 'ananya.demo@rastiq.local',
      },
      moderator: {
        id: 'demo_mod_priya',
        name: 'Priya Nair (Demo Moderator)',
        email: 'priya.mod@rastiq.local',
      },
      admin: {
        id: 'demo_admin_kshitij',
        name: 'Civic Admin (Demo)',
        email: 'admin.demo@rastiq.local',
      },
    };
    const identity = roleMap[demoState.demoRole];
    return {
      id: identity.id,
      name: identity.name,
      email: identity.email,
      role: demoState.demoRole,
      language: demoState.demoLanguage,
      accessibilityPreferences: demoState.demoPrefs,
      createdAt: new Date(Date.now() - 14 * 86400 * 1000).toISOString(),
      updatedAt: new Date().toISOString(),
      isDemoAccount: true,
    };
  }, [demoState.demoRole, demoState.demoUserName, demoState.demoLanguage, demoState.demoPrefs]);

  const usingFirestore = Boolean(firebaseUser && !isDemoMode);
  const currentUser = usingFirestore ? firebaseProfile : isDemoMode ? demoUserProfile : null;

  // Use live Firestore collections when authenticated; if Firestore has no segments yet, keep demo segments clearly labelled synthetic until seeded
  const reports = usingFirestore ? fsReports : demoState.reports;
  const routeSegments = usingFirestore
    ? fsSegments.length > 0
      ? fsSegments
      : demoState.routeSegments
    : demoState.routeSegments;
  const verifications = usingFirestore ? fsVerifications : demoState.verifications;
  const issueHistory = usingFirestore ? fsHistory : demoState.issueHistory;
  const comments = usingFirestore ? fsComments : demoState.comments;
  const publicProfiles = usingFirestore ? fsPublicProfiles : demoState.publicProfiles;
  const notifications = usingFirestore ? fsNotifications : demoState.notifications;

  const enterDemoMode = useCallback(
    (role: UserRole = 'user') => {
      setIsDemoMode(true);
      setDemoState((prev) => ({ ...prev, demoRole: role }));
      notify('info', `Demo Mode active (${role} role). Synthetic Pune records are clearly labelled.`);
    },
    [notify]
  );

  const exitDemoMode = useCallback(() => {
    setIsDemoMode(false);
  }, []);

  const switchDemoRole = useCallback(
    (role: UserRole) => {
      setDemoState((prev) => ({ ...prev, demoRole: role }));
      notify('info', `Switched Demo Mode view to ${role} role.`);
    },
    [notify]
  );

  const signInWithGoogle = useCallback(async () => {
    await signInWithPopup(auth, googleProvider);
    setIsDemoMode(false);
    notify('success', 'Signed in with Google.');
  }, [notify]);

  const loginWithEmail = useCallback(
    async (email: string, password: string) => {
      await signInWithEmailAndPassword(auth, email, password);
      setIsDemoMode(false);
      notify('success', 'Signed in successfully.');
    },
    [notify]
  );

  const registerWithEmail = useCallback(
    async (name: string, email: string, password: string) => {
      const cred = await createUserWithEmailAndPassword(auth, email, password);
      await updateProfile(cred.user, { displayName: name });
      try {
        await sendEmailVerification(cred.user);
      } catch {
        // Non-blocking
      }
      setIsDemoMode(false);
      notify('success', 'Account created. Please verify your email address for full Firestore writes.');
    },
    [notify]
  );

  const sendResetPassword = useCallback(
    async (email: string) => {
      await sendPasswordResetEmail(auth, email);
      notify('success', 'Password reset email sent.');
    },
    [notify]
  );

  const logout = useCallback(async () => {
    if (firebaseUser) {
      await signOut(auth);
    }
    setIsDemoMode(false);
    notify('info', 'Signed out.');
  }, [firebaseUser, notify]);

  // --- Mutations ---

  const createReport = useCallback(
    async (input: CreateReportInput): Promise<AccessibilityReport> => {
      const actor = currentUser ?? demoUserProfile;
      const reportId = makeId('rep');
      const nowIso = new Date().toISOString();
      const reportStatus: ReportStatus = input.aiAnalysis
        ? 'awaiting_verification'
        : 'submitted';
      const newReport: AccessibilityReport = {
        id: reportId,
        userId: actor.id,
        reporterName: actor.name,
        segmentId: input.segmentId,
        locality: input.locality.trim().slice(0, 160),
        category: input.category,
        issueType: input.category,
        description: input.description.trim().slice(0, 2000),
        latitude: input.latitude,
        longitude: input.longitude,
        imageURL: input.imageURL?.slice(0, 500),
        severity: input.severity,
        aiAnalysis: input.aiAnalysis,
        verificationStatus: 'under_verification',
        reportStatus,
        temporaryOrPermanent: input.temporaryOrPermanent,
        affectedUsers:
          input.affectedUsers.length > 0 ? input.affectedUsers.slice(0, 10) : ['wheelchair_users'],
        isSynthetic: Boolean(input.isSynthetic ?? !usingFirestore),
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      const nextSegmentStatus: SegmentStatus =
        input.temporaryOrPermanent === 'temporary'
          ? 'temporarily_obstructed'
          : 'reported_barrier';

      const histId = makeId('hist');
      const histEntry: IssueHistoryEntry = {
        id: histId,
        reportId,
        previousStatus: 'draft',
        newStatus: reportStatus,
        note: input.aiAnalysis
          ? `Report submitted after Gemini analysis (${input.category}). Human verification required.`
          : `Community accessibility report submitted (${input.category}).`,
        updatedBy: actor.id,
        updatedByName: actor.name,
        createdAt: nowIso,
      };

      const obsId = makeId('obs');
      if (usingFirestore && firebaseUser) {
        try {
          await setDoc(doc(db, 'reports', reportId), {
            id: reportId,
            userId: firebaseUser.uid,
            reporterName: actor.name.slice(0, 120),
            ...(input.segmentId ? { segmentId: input.segmentId } : {}),
            locality: newReport.locality,
            category: newReport.category,
            issueType: newReport.issueType,
            description: newReport.description,
            latitude: newReport.latitude,
            longitude: newReport.longitude,
            ...(newReport.imageURL ? { imageURL: newReport.imageURL } : {}),
            severity: newReport.severity,
            ...(newReport.aiAnalysis ? { aiAnalysis: newReport.aiAnalysis } : {}),
            verificationStatus: newReport.verificationStatus,
            reportStatus: newReport.reportStatus,
            temporaryOrPermanent: newReport.temporaryOrPermanent,
            affectedUsers: newReport.affectedUsers,
            isSynthetic: false,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });

          if (input.segmentId && fsSegments.some((s) => s.id === input.segmentId)) {
            await setDoc(doc(db, 'observations', obsId), {
              id: obsId,
              reportId,
              segmentId: input.segmentId,
              userId: firebaseUser.uid,
              ...(newReport.imageURL ? { imageURL: newReport.imageURL } : {}),
              verificationStatus: newReport.verificationStatus,
              sourceType: 'community_report',
              createdAt: serverTimestamp(),
            });

            await updateDoc(doc(db, 'routeSegments', input.segmentId), {
              accessibilityStatus: nextSegmentStatus,
              latestObservationId: obsId,
              lastObservedAt: nowIso,
              freshnessStatus: 'fresh',
              updatedAt: serverTimestamp(),
            });
          }

          await setDoc(doc(db, 'issueHistory', histId), {
            id: histId,
            reportId,
            previousStatus: histEntry.previousStatus,
            newStatus: histEntry.newStatus,
            note: (histEntry.note || '').slice(0, 500),
            updatedBy: firebaseUser.uid,
            updatedByName: actor.name.slice(0, 120),
            createdAt: serverTimestamp(),
          });
        } catch (error) {
          handleFirestoreError(error, OperationType.CREATE, `reports/${reportId}`);
        }
      } else {
        setDemoState((prev) => ({
          ...prev,
          reports: [newReport, ...prev.reports],
          issueHistory: [histEntry, ...prev.issueHistory],
          routeSegments: prev.routeSegments.map((seg) =>
            seg.id === input.segmentId
              ? {
                  ...seg,
                  accessibilityStatus: nextSegmentStatus,
                  accessibilityAttributes: {
                    ...seg.accessibilityAttributes,
                    hasObstruction: true,
                    temporaryOrPermanentCondition: input.temporaryOrPermanent,
                  },
                  latestObservationId: reportId,
                  lastObservedAt: nowIso,
                  freshnessStatus: 'fresh',
                  updatedAt: nowIso,
                }
              : seg
          ),
          notifications: [
            {
              id: makeId('notif'),
              userId: actor.id,
              type: 'alert',
              message: `New report submitted at ${newReport.locality}. Awaiting community verification.`,
              reportId,
              read: false,
              createdAt: nowIso,
            },
            ...prev.notifications,
          ],
        }));
      }

      notify('success', 'Accessibility report published to the Living Accessibility Graph.');
      return newReport;
    },
    [currentUser, demoUserProfile, usingFirestore, firebaseUser, fsSegments, notify]
  );

  const submitVerification = useCallback(
    async (reportId: string, decision: VerificationDecision, explanation: string) => {
      const actor = currentUser ?? demoUserProfile;
      const target = reports.find((r) => r.id === reportId);
      if (!target) throw new Error('Report not found.');

      if (target.userId === actor.id && decision === 'confirmed' && actor.role === 'user') {
        throw new Error(
          'Report authors cannot confirm their own report as an independent community verifier.'
        );
      }

      // Deterministic ID prevents a single user from submitting multiple independent votes
      const verId = `${reportId}_${actor.id}`;
      const nowIso = new Date().toISOString();
      const newVer: VerificationRecord = {
        id: verId,
        reportId,
        userId: actor.id,
        reviewerName: actor.name,
        reviewerRole: actor.role,
        decision,
        explanation: explanation.trim().slice(0, 1000),
        createdAt: nowIso,
      };

      const existingForReport = verifications.filter(
        (v) => v.reportId === reportId && v.userId !== actor.id
      );
      const outcome = evaluateVerificationOutcome([...existingForReport, newVer]);
      const histId = makeId('hist');
      const histEntry: IssueHistoryEntry = {
        id: histId,
        reportId,
        previousStatus: target.reportStatus,
        newStatus: outcome.nextReportStatus,
        evidenceId: verId,
        note: `${actor.name} voted "${decision.replace('_', ' ')}": ${explanation.trim().slice(0, 260)}`,
        updatedBy: actor.id,
        updatedByName: actor.name,
        createdAt: nowIso,
      };

      if (usingFirestore && firebaseUser) {
        // Prefer atomic server-side verification consensus when Admin SDK is available
        const serverRes = await submitServerVerification(
          reportId,
          decision,
          newVer.explanation
        ).catch(() => ({ ok: false, status: 503, error: undefined }));

        if (serverRes.ok) {
          notify('success', outcome.summary);
          return;
        }
        if (serverRes.status && serverRes.status !== 503) {
          throw new Error(serverRes.error || 'Verification rejected by server.');
        }

        try {
          await setDoc(doc(db, 'verifications', verId), {
            id: verId,
            reportId,
            userId: firebaseUser.uid,
            reviewerName: actor.name.slice(0, 120),
            reviewerRole: actor.role,
            decision,
            explanation: newVer.explanation,
            createdAt: serverTimestamp(),
          });
          if (actor.role === 'moderator' || actor.role === 'admin') {
            await updateDoc(doc(db, 'reports', reportId), {
              verificationStatus: outcome.nextVerificationStatus,
              reportStatus: outcome.nextReportStatus,
              updatedAt: serverTimestamp(),
            });
            if (
              outcome.nextReportStatus === 'verified' &&
              target.segmentId &&
              fsSegments.some((s) => s.id === target.segmentId)
            ) {
              await updateDoc(doc(db, 'routeSegments', target.segmentId), {
                accessibilityStatus:
                  target.temporaryOrPermanent === 'temporary'
                    ? 'temporarily_obstructed'
                    : 'reported_barrier',
                lastObservedAt: nowIso,
                freshnessStatus: 'fresh',
                updatedAt: serverTimestamp(),
              });
            }
          }
          await setDoc(doc(db, 'issueHistory', histId), {
            id: histId,
            reportId,
            previousStatus: target.reportStatus,
            newStatus:
              actor.role === 'moderator' || actor.role === 'admin'
                ? outcome.nextReportStatus
                : 'awaiting_verification',
            evidenceId: verId,
            note: (histEntry.note || '').slice(0, 500),
            updatedBy: firebaseUser.uid,
            updatedByName: actor.name.slice(0, 120),
            createdAt: serverTimestamp(),
          });
        } catch (error) {
          handleFirestoreError(error, OperationType.WRITE, `verifications/${verId}`);
        }
      } else {
        setDemoState((prev) => ({
          ...prev,
          verifications: [newVer, ...prev.verifications.filter((v) => v.id !== verId)],
          issueHistory: [histEntry, ...prev.issueHistory],
          reports: prev.reports.map((r) =>
            r.id === reportId
              ? {
                  ...r,
                  verificationStatus: outcome.nextVerificationStatus,
                  reportStatus: outcome.nextReportStatus,
                  updatedAt: nowIso,
                }
              : r
          ),
          routeSegments: prev.routeSegments.map((seg) => {
            if (seg.id !== target.segmentId) return seg;
            if (outcome.nextReportStatus === 'verified') {
              return {
                ...seg,
                accessibilityStatus:
                  target.temporaryOrPermanent === 'temporary'
                    ? 'temporarily_obstructed'
                    : 'reported_barrier',
                lastObservedAt: nowIso,
                freshnessStatus: 'fresh',
                updatedAt: nowIso,
              };
            }
            return seg;
          }),
          notifications: [
            {
              id: makeId('notif'),
              userId: actor.id,
              type: 'verification',
              message: `Verification recorded on ${target.locality}: ${outcome.summary}`,
              reportId,
              read: false,
              createdAt: nowIso,
            },
            ...prev.notifications,
          ],
        }));
      }

      notify('success', outcome.summary);
    },
    [currentUser, demoUserProfile, reports, verifications, usingFirestore, firebaseUser, notify]
  );

  const addComment = useCallback(
    async (reportId: string, message: string) => {
      const clean = message.trim().slice(0, 1000);
      if (!clean) return;
      const actor = currentUser ?? demoUserProfile;
      const cmtId = makeId('cmt');
      const nowIso = new Date().toISOString();
      const newComment: ReportComment = {
        id: cmtId,
        reportId,
        userId: actor.id,
        authorName: actor.name,
        message: clean,
        createdAt: nowIso,
      };

      if (usingFirestore && firebaseUser) {
        try {
          await setDoc(doc(db, 'comments', cmtId), {
            id: cmtId,
            reportId,
            userId: firebaseUser.uid,
            authorName: actor.name.slice(0, 120),
            message: clean,
            createdAt: serverTimestamp(),
          });
        } catch (error) {
          handleFirestoreError(error, OperationType.CREATE, `comments/${cmtId}`);
        }
      } else {
        setDemoState((prev) => ({
          ...prev,
          comments: [...prev.comments, newComment],
        }));
      }
      notify('success', 'Comment posted.');
    },
    [currentUser, demoUserProfile, usingFirestore, firebaseUser, notify]
  );

  const submitResolution = useCallback(
    async (
      reportId: string,
      resolutionImageURL: string,
      comparison: ResolutionComparisonResult | undefined,
      confirmResolved: boolean,
      reviewerNote: string
    ) => {
      const actor = currentUser ?? demoUserProfile;
      const target = reports.find((r) => r.id === reportId);
      if (!target) throw new Error('Report not found.');

      const canConfirm = actor.role === 'moderator' || actor.role === 'admin';
      if (confirmResolved && !canConfirm) {
        throw new Error(
          'Only a Community Moderator or Administrator can mark a report as finally resolved. You can still submit follow-up photo evidence for review.'
        );
      }

      const nowIso = new Date().toISOString();
      const nextReportStatus: ReportStatus = confirmResolved ? 'resolved' : 'awaiting_verification';
      const nextVerStatus = confirmResolved ? 'resolved' : 'under_verification';
      const histId = makeId('hist');
      const obsId = makeId('obs');
      const histEntry: IssueHistoryEntry = {
        id: histId,
        reportId,
        previousStatus: target.reportStatus,
        newStatus: nextReportStatus,
        note: confirmResolved
          ? `Resolution confirmed by human reviewer (${actor.name}): ${reviewerNote || 'Obstruction verified cleared.'}`
          : `Follow-up photo uploaded by ${actor.name}; pending moderator confirmation.`,
        updatedBy: actor.id,
        updatedByName: actor.name,
        createdAt: nowIso,
      };

      if (usingFirestore && firebaseUser) {
        try {
          await updateDoc(doc(db, 'reports', reportId), {
            resolutionImageURL: resolutionImageURL.slice(0, 500),
            ...(comparison ? { resolutionComparison: comparison } : {}),
            verificationStatus: nextVerStatus,
            reportStatus: nextReportStatus,
            updatedAt: serverTimestamp(),
          });
          if (target.segmentId) {
            await setDoc(doc(db, 'observations', obsId), {
              id: obsId,
              reportId,
              segmentId: target.segmentId,
              userId: firebaseUser.uid,
              imageURL: resolutionImageURL.slice(0, 500),
              verificationStatus: nextVerStatus,
              sourceType: 'resolution_check',
              createdAt: serverTimestamp(),
            });
          }
          await setDoc(doc(db, 'issueHistory', histId), {
            id: histId,
            reportId,
            previousStatus: target.reportStatus,
            newStatus: nextReportStatus,
            note: (histEntry.note || '').slice(0, 500),
            updatedBy: firebaseUser.uid,
            updatedByName: actor.name.slice(0, 120),
            createdAt: serverTimestamp(),
          });
          if (confirmResolved && target.segmentId && fsSegments.some((s) => s.id === target.segmentId)) {
            await updateDoc(doc(db, 'routeSegments', target.segmentId), {
              accessibilityStatus: 'verified_accessible',
              latestObservationId: obsId,
              lastObservedAt: nowIso,
              freshnessStatus: 'fresh',
              updatedAt: serverTimestamp(),
            });
          }
        } catch (error) {
          handleFirestoreError(error, OperationType.UPDATE, `reports/${reportId}`);
        }
      } else {
        setDemoState((prev) => ({
          ...prev,
          reports: prev.reports.map((r) =>
            r.id === reportId
              ? {
                  ...r,
                  resolutionImageURL,
                  resolutionComparison: comparison ?? r.resolutionComparison,
                  verificationStatus: nextVerStatus,
                  reportStatus: nextReportStatus,
                  updatedAt: nowIso,
                }
              : r
          ),
          issueHistory: [histEntry, ...prev.issueHistory],
          routeSegments: prev.routeSegments.map((seg) => {
            if (!confirmResolved || seg.id !== target.segmentId) return seg;
            return {
              ...seg,
              accessibilityStatus: 'verified_accessible',
              accessibilityAttributes: {
                ...seg.accessibilityAttributes,
                hasObstruction: false,
              },
              lastObservedAt: nowIso,
              freshnessStatus: 'fresh',
              updatedAt: nowIso,
            };
          }),
          notifications: [
            {
              id: makeId('notif'),
              userId: actor.id,
              type: 'resolution',
              message: confirmResolved
                ? `Issue at ${target.locality} confirmed resolved and route graph updated.`
                : `Resolution photo uploaded for ${target.locality}; awaiting reviewer confirmation.`,
              reportId,
              read: false,
              createdAt: nowIso,
            },
            ...prev.notifications,
          ],
        }));
      }

      notify(
        'success',
        confirmResolved
          ? 'Issue marked resolved after human review and segment updated.'
          : 'Follow-up evidence saved for reviewer confirmation.'
      );
    },
    [currentUser, demoUserProfile, reports, usingFirestore, firebaseUser, fsSegments, notify]
  );

  const moderateReport = useCallback(
    async (reportId: string, nextStatus: ReportStatus, note: string) => {
      const actor = currentUser ?? demoUserProfile;
      if (actor.role !== 'admin' && actor.role !== 'moderator') {
        throw new Error('Moderator or Administrator permission required.');
      }
      const target = reports.find((r) => r.id === reportId);
      if (!target) throw new Error('Report not found.');

      const nowIso = new Date().toISOString();
      const nextVerStatus =
        nextStatus === 'verified'
          ? 'verified'
          : nextStatus === 'resolved'
            ? 'resolved'
            : nextStatus === 'disputed'
              ? 'disputed'
              : 'unverified';
      const histId = makeId('hist');
      const histEntry: IssueHistoryEntry = {
        id: histId,
        reportId,
        previousStatus: target.reportStatus,
        newStatus: nextStatus,
        note: `Moderation action by ${actor.name}: ${note || `Status updated to ${nextStatus}`}`,
        updatedBy: actor.id,
        updatedByName: actor.name,
        createdAt: nowIso,
      };

      if (usingFirestore && firebaseUser) {
        try {
          await updateDoc(doc(db, 'reports', reportId), {
            reportStatus: nextStatus,
            verificationStatus: nextVerStatus,
            updatedAt: serverTimestamp(),
          });
          await setDoc(doc(db, 'issueHistory', histId), {
            id: histId,
            reportId,
            previousStatus: target.reportStatus,
            newStatus: nextStatus,
            note: (histEntry.note || '').slice(0, 500),
            updatedBy: firebaseUser.uid,
            updatedByName: actor.name.slice(0, 120),
            createdAt: serverTimestamp(),
          });
        } catch (error) {
          handleFirestoreError(error, OperationType.UPDATE, `reports/${reportId}`);
        }
      } else {
        setDemoState((prev) => ({
          ...prev,
          reports: prev.reports.map((r) =>
            r.id === reportId
              ? {
                  ...r,
                  reportStatus: nextStatus,
                  verificationStatus: nextVerStatus,
                  updatedAt: nowIso,
                }
              : r
          ),
          issueHistory: [histEntry, ...prev.issueHistory],
          routeSegments: prev.routeSegments.map((seg) => {
            if (seg.id !== target.segmentId) return seg;
            if (nextStatus === 'resolved' || nextStatus === 'rejected') {
              return {
                ...seg,
                accessibilityStatus: 'verified_accessible',
                accessibilityAttributes: { ...seg.accessibilityAttributes, hasObstruction: false },
                lastObservedAt: nowIso,
                freshnessStatus: 'fresh',
                updatedAt: nowIso,
              };
            }
            return seg;
          }),
        }));
      }

      notify('success', `Report updated to "${nextStatus}".`);
    },
    [currentUser, demoUserProfile, reports, usingFirestore, firebaseUser, notify]
  );

  const deleteReport = useCallback(
    async (reportId: string) => {
      const actor = currentUser ?? demoUserProfile;
      const target = reports.find((r) => r.id === reportId);
      if (!target) return;
      if (target.userId !== actor.id && actor.role !== 'admin') {
        throw new Error('You do not have permission to delete this report.');
      }

      if (usingFirestore && firebaseUser) {
        try {
          await deleteDoc(doc(db, 'reports', reportId));
          if (target.imageURL) {
            await deleteUploadedImage(target.imageURL);
          }
          if (target.resolutionImageURL) {
            await deleteUploadedImage(target.resolutionImageURL);
          }
        } catch (error) {
          handleFirestoreError(error, OperationType.DELETE, `reports/${reportId}`);
        }
      } else {
        setDemoState((prev) => ({
          ...prev,
          reports: prev.reports.filter((r) => r.id !== reportId),
        }));
      }
      notify('info', 'Report deleted.');
    },
    [currentUser, demoUserProfile, reports, usingFirestore, firebaseUser, notify]
  );

  const updateUserProfile = useCallback(
    async (updates: {
      name?: string;
      language?: LanguageCode;
      accessibilityPreferences?: AccessibilityPreferences;
    }) => {
      if (usingFirestore && firebaseUser && firebaseProfile) {
        try {
          await updateDoc(doc(db, 'users', firebaseUser.uid), {
            name: (updates.name ?? firebaseProfile.name).trim().slice(0, 120),
            language: updates.language ?? firebaseProfile.language,
            accessibilityPreferences:
              updates.accessibilityPreferences ?? firebaseProfile.accessibilityPreferences,
            updatedAt: serverTimestamp(),
          });
          setFirebaseProfile((prev) =>
            prev
              ? {
                  ...prev,
                  name: updates.name ?? prev.name,
                  language: updates.language ?? prev.language,
                  accessibilityPreferences:
                    updates.accessibilityPreferences ?? prev.accessibilityPreferences,
                  updatedAt: new Date().toISOString(),
                }
              : prev
          );
        } catch (error) {
          handleFirestoreError(error, OperationType.UPDATE, `users/${firebaseUser.uid}`);
        }
      } else {
        setDemoState((prev) => ({
          ...prev,
          demoUserName: updates.name ?? prev.demoUserName,
          demoLanguage: updates.language ?? prev.demoLanguage,
          demoPrefs: updates.accessibilityPreferences ?? prev.demoPrefs,
        }));
      }
      notify('success', 'Profile & accessibility preferences saved.');
    },
    [usingFirestore, firebaseUser, firebaseProfile, notify]
  );

  const updateUserRole = useCallback(
    async (targetUserId: string, newRole: UserRole) => {
      const actor = currentUser ?? demoUserProfile;
      if (actor.role !== 'admin') {
        throw new Error('Only Administrators can modify user roles.');
      }

      if (usingFirestore && firebaseUser) {
        try {
          if (newRole === 'user') {
            await deleteDoc(doc(db, 'admins', targetUserId));
          } else {
            await setDoc(doc(db, 'admins', targetUserId), {
              uid: targetUserId,
              role: newRole,
              grantedBy: firebaseUser.uid,
              createdAt: serverTimestamp(),
            });
          }
          await updateDoc(doc(db, 'publicProfiles', targetUserId), {
            role: newRole,
            updatedAt: serverTimestamp(),
          });
        } catch (error) {
          handleFirestoreError(error, OperationType.WRITE, `admins/${targetUserId}`);
        }
      } else {
        setDemoState((prev) => ({
          ...prev,
          publicProfiles: prev.publicProfiles.map((p) =>
            p.id === targetUserId
              ? { ...p, role: newRole, updatedAt: new Date().toISOString() }
              : p
          ),
        }));
      }
      notify('success', `Updated role to ${newRole}.`);
    },
    [currentUser, demoUserProfile, usingFirestore, firebaseUser, notify]
  );

  const markNotificationRead = useCallback(
    async (notificationId: string) => {
      if (usingFirestore && firebaseUser) {
        try {
          await updateDoc(doc(db, 'notifications', notificationId), { read: true });
        } catch (error) {
          handleFirestoreError(error, OperationType.UPDATE, `notifications/${notificationId}`);
        }
      } else {
        setDemoState((prev) => ({
          ...prev,
          notifications: prev.notifications.map((n) =>
            n.id === notificationId ? { ...n, read: true } : n
          ),
        }));
      }
    },
    [usingFirestore, firebaseUser]
  );

  const deleteOwnReports = useCallback(async (): Promise<number> => {
    const actor = currentUser ?? demoUserProfile;
    const own = reports.filter((r) => r.userId === actor.id);
    if (usingFirestore && firebaseUser) {
      for (const r of own) {
        try {
          await deleteDoc(doc(db, 'reports', r.id));
          if (r.imageURL) await deleteUploadedImage(r.imageURL);
          if (r.resolutionImageURL) await deleteUploadedImage(r.resolutionImageURL);
        } catch (error) {
          handleFirestoreError(error, OperationType.DELETE, `reports/${r.id}`);
        }
      }
    } else {
      setDemoState((prev) => ({
        ...prev,
        reports: prev.reports.filter((r) => r.userId !== actor.id),
      }));
    }
    notify('info', `Removed ${own.length} report(s) submitted by your account.`);
    return own.length;
  }, [currentUser, demoUserProfile, reports, usingFirestore, firebaseUser, notify]);

  const flagAbuse = useCallback(
    async (targetType: 'report' | 'comment', targetId: string, reason: string) => {
      const clean = reason.trim().slice(0, 500);
      if (clean.length < 5) {
        throw new Error('Please provide at least 5 characters explaining the issue.');
      }
      const abuseId = makeId('abuse');
      if (usingFirestore && firebaseUser) {
        try {
          await setDoc(doc(db, 'abuseReports', abuseId), {
            id: abuseId,
            userId: firebaseUser.uid,
            targetType,
            targetId,
            reason: clean,
            status: 'open',
            createdAt: serverTimestamp(),
          });
        } catch (error) {
          handleFirestoreError(error, OperationType.CREATE, `abuseReports/${abuseId}`);
        }
      }
      notify('info', 'Thank you. Moderation flag recorded for review.');
    },
    [currentUser, demoUserProfile, usingFirestore, firebaseUser, notify]
  );

  const resetDemoData = useCallback(() => {
    const fresh = createInitialDemoState();
    setDemoState((prev) => ({
      ...fresh,
      demoRole: prev.demoRole,
    }));
    notify('success', 'Demo dataset reset to clean synthetic Pune scenario.');
  }, [notify]);

  const seedDemoDataToFirestore = useCallback(async () => {
    if (!usingFirestore || !firebaseUser) {
      resetDemoData();
      return;
    }
    if (currentUser?.role !== 'admin' && currentUser?.role !== 'moderator') {
      throw new Error('Moderator or Administrator permission required to seed Firestore.');
    }
    const seedSegments = createSeedRouteSegments();
    const seedReports = createSeedReports();
    try {
      for (const seg of seedSegments) {
        await setDoc(doc(db, 'routeSegments', seg.id), {
          ...seg,
          isSynthetic: true,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      for (const rep of seedReports) {
        await setDoc(doc(db, 'reports', rep.id), {
          ...rep,
          userId: firebaseUser.uid,
          isSynthetic: true,
          reportStatus: 'awaiting_verification',
          verificationStatus: 'under_verification',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      notify('success', 'Seeded clearly labelled synthetic Pune demo records to Firestore.');
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'routeSegments/reports');
    }
  }, [usingFirestore, firebaseUser, resetDemoData, notify]);

  const startGuidedDemo = useCallback(() => {
    setIsDemoMode(true);
    setDemoState((prev) => ({
      ...prev,
      guidedDemoActive: true,
      guidedDemoStep: 1,
      guidedDemoReportId: null,
    }));
    notify('info', 'Guided Judge Walkthrough started: Pune FC Road → Deccan Gymkhana.');
  }, [notify]);

  const setGuidedDemoStep = useCallback((step: number, reportId?: string | null) => {
    setDemoState((prev) => ({
      ...prev,
      guidedDemoStep: step,
      guidedDemoReportId: reportId !== undefined ? reportId : prev.guidedDemoReportId,
    }));
  }, []);

  const stopGuidedDemo = useCallback(() => {
    setDemoState((prev) => ({
      ...prev,
      guidedDemoActive: false,
      guidedDemoStep: 0,
    }));
  }, []);

  const value: RastIQContextValue = {
    authReady,
    firebaseUser,
    currentUser,
    isDemoMode,
    enterDemoMode,
    exitDemoMode,
    switchDemoRole,
    signInWithGoogle,
    loginWithEmail,
    registerWithEmail,
    sendResetPassword,
    logout,
    graphNodes: SEED_GRAPH_NODES,
    routeSegments,
    reports,
    verifications,
    issueHistory,
    comments,
    publicProfiles,
    notifications,
    dataLoading,
    createReport,
    submitVerification,
    addComment,
    submitResolution,
    moderateReport,
    deleteReport,
    updateUserProfile,
    updateUserRole,
    markNotificationRead,
    deleteOwnReports,
    flagAbuse,
    resetDemoData,
    seedDemoDataToFirestore,
    guidedDemoActive: demoState.guidedDemoActive,
    guidedDemoStep: demoState.guidedDemoStep,
    guidedDemoReportId: demoState.guidedDemoReportId,
    startGuidedDemo,
    setGuidedDemoStep,
    stopGuidedDemo,
    toasts,
    notify,
    dismissToast,
  };

  return <RastIQContext.Provider value={value}>{children}</RastIQContext.Provider>;
};

export function useRastIQ(): RastIQContextValue {
  const ctx = useContext(RastIQContext);
  if (!ctx) {
    throw new Error('useRastIQ must be used within a RastIQProvider');
  }
  return ctx;
}
