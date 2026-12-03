import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { getApps, initializeApp as initAdminApp } from 'firebase-admin/app';
import { getAuth as getAdminAuth } from 'firebase-admin/auth';
import { FieldValue, getFirestore as getAdminFirestore } from 'firebase-admin/firestore';
import { deleteApp, initializeApp as initClientApp } from 'firebase/app';
import { connectAuthEmulator, getAuth, signInWithEmailAndPassword, signOut } from 'firebase/auth';
import {
  connectFirestoreEmulator,
  doc,
  getDoc,
  getFirestore,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';

const PROJECT_ID = process.env.GCLOUD_PROJECT || 'rastiq-emulator-test';

let adminApp;
let adminAuth;
let adminDb;

const PASSWORD = 'TestPassword123!';
const USERS = {
  userA: { uid: 'user_a', email: 'usera@rastiq.test', verified: true },
  userB: { uid: 'user_b', email: 'userb@rastiq.test', verified: true },
  unverified: { uid: 'user_unverified', email: 'unverified@rastiq.test', verified: false },
  moderator: { uid: 'mod_user', email: 'mod@rastiq.test', verified: true },
  admin: { uid: 'admin_user', email: 'admin@rastiq.test', verified: true },
};

async function createClientFor(email) {
  const app = initClientApp(
    { projectId: PROJECT_ID, apiKey: 'fake-emulator-api-key', authDomain: `${PROJECT_ID}.firebaseapp.com` },
    `client_${email}_${Math.random().toString(36).slice(2, 7)}`
  );
  const auth = getAuth(app);
  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
  const db = getFirestore(app);
  connectFirestoreEmulator(db, '127.0.0.1', 8080);
  if (email) {
    await signInWithEmailAndPassword(auth, email, PASSWORD);
  }
  return {
    app,
    auth,
    db,
    cleanup: async () => {
      await signOut(auth).catch(() => {});
      await deleteApp(app);
    },
  };
}

async function assertDenied(promise, label) {
  let failed = false;
  try {
    await promise;
  } catch (err) {
    failed = true;
    const msg = String(err?.code || err?.message || err);
    assert.ok(
      msg.includes('permission-denied') || msg.includes('PERMISSION_DENIED'),
      `${label}: expected permission-denied, got ${msg}`
    );
  }
  assert.equal(failed, true, `${label}: expected operation to be DENIED, but it succeeded`);
}

before(async () => {
  adminApp = getApps()[0] || initAdminApp({ projectId: PROJECT_ID });
  adminAuth = getAdminAuth(adminApp);
  adminDb = getAdminFirestore(adminApp);

  for (const u of Object.values(USERS)) {
    await adminAuth
      .createUser({
        uid: u.uid,
        email: u.email,
        password: PASSWORD,
        emailVerified: u.verified,
        displayName: u.uid,
      })
      .catch(async () => {
        await adminAuth.updateUser(u.uid, { emailVerified: u.verified, password: PASSWORD });
      });
  }

  await adminDb.collection('admins').doc(USERS.moderator.uid).set({
    uid: USERS.moderator.uid,
    role: 'moderator',
    grantedBy: USERS.admin.uid,
    createdAt: FieldValue.serverTimestamp(),
  });
  await adminDb.collection('admins').doc(USERS.admin.uid).set({
    uid: USERS.admin.uid,
    role: 'admin',
    grantedBy: 'bootstrap',
    createdAt: FieldValue.serverTimestamp(),
  });
  await adminDb.collection('routeSegments').doc('seg_test_fc').set({
    id: 'seg_test_fc',
    startNodeId: 'n1',
    endNodeId: 'n2',
    startLatitude: 18.5229,
    startLongitude: 73.8414,
    endLatitude: 18.5174,
    endLongitude: 73.8418,
    streetName: 'FC Road Test Segment',
    locality: 'Shivajinagar, Pune',
    distanceMeters: 620,
    accessibilityStatus: 'verified_accessible',
    freshnessStatus: 'fresh',
    isSynthetic: false,
    createdAt: FieldValue.serverTimestamp(),
    updatedAt: FieldValue.serverTimestamp(),
  });
});

after(async () => {
  // Emulator shuts down with firebase emulators:exec
});

test('Anonymous access is denied for private profiles and all writes', async () => {
  const anon = await createClientFor(null);
  try {
    await assertDenied(getDoc(doc(anon.db, 'users', USERS.userA.uid)), 'anon read user');
    await assertDenied(
      setDoc(doc(anon.db, 'reports', 'rep_anon'), {
        id: 'rep_anon',
        userId: 'anon',
        locality: 'Pune',
        category: 'blocked_ramp',
        issueType: 'blocked_ramp',
        description: 'Anonymous attempt',
        latitude: 18.52,
        longitude: 73.84,
        severity: 'high',
        verificationStatus: 'unverified',
        reportStatus: 'submitted',
        temporaryOrPermanent: 'temporary',
        isSynthetic: false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      }),
      'anon create report'
    );
  } finally {
    await anon.cleanup();
  }
});

test('PII isolation and role-escalation prevention on /users and /admins', async () => {
  const clientA = await createClientFor(USERS.userA.email);
  const clientB = await createClientFor(USERS.userB.email);
  const adminClient = await createClientFor(USERS.admin.email);
  try {
    // Self-admin elevation on signup must fail
    await assertDenied(
      setDoc(doc(clientA.db, 'users', USERS.userA.uid), {
        id: USERS.userA.uid,
        name: 'User A',
        email: USERS.userA.email,
        role: 'admin',
        language: 'en',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      }),
      'self-admin signup'
    );

    // Valid user creation with role: 'user' succeeds
    await setDoc(doc(clientA.db, 'users', USERS.userA.uid), {
      id: USERS.userA.uid,
      name: 'User A',
      email: USERS.userA.email,
      role: 'user',
      language: 'en',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    // Cross-user PII read must fail
    await assertDenied(getDoc(doc(clientB.db, 'users', USERS.userA.uid)), 'cross-user PII read');

    // Role escalation via profile update must fail
    await assertDenied(
      updateDoc(doc(clientA.db, 'users', USERS.userA.uid), {
        role: 'moderator',
        updatedAt: serverTimestamp(),
      }),
      'role escalation update'
    );

    // Non-admin writing /admins must fail; admin writing /admins succeeds
    await assertDenied(
      setDoc(doc(clientA.db, 'admins', USERS.userA.uid), {
        uid: USERS.userA.uid,
        role: 'admin',
        grantedBy: USERS.userA.uid,
        createdAt: serverTimestamp(),
      }),
      'non-admin /admins write'
    );
    await setDoc(doc(adminClient.db, 'admins', USERS.userB.uid), {
      uid: USERS.userB.uid,
      role: 'moderator',
      grantedBy: USERS.admin.uid,
      createdAt: serverTimestamp(),
    });
    // Cleanup temporary promotion of userB
    await adminDb.collection('admins').doc(USERS.userB.uid).delete();
  } finally {
    await clientA.cleanup();
    await clientB.cleanup();
    await adminClient.cleanup();
  }
});

test('Report lifecycle, anti-Sybil verifications, segment restrictions, and moderator resolution', async () => {
  const unverified = await createClientFor(USERS.unverified.email);
  const clientA = await createClientFor(USERS.userA.email);
  const clientB = await createClientFor(USERS.userB.email);
  const modClient = await createClientFor(USERS.moderator.email);

  try {
    // Unverified email cannot create reports
    await assertDenied(
      setDoc(doc(unverified.db, 'reports', 'rep_unver'), {
        id: 'rep_unver',
        userId: USERS.unverified.uid,
        locality: 'FC Road, Pune',
        category: 'blocked_ramp',
        issueType: 'blocked_ramp',
        description: 'Unverified test',
        latitude: 18.52,
        longitude: 73.84,
        severity: 'high',
        verificationStatus: 'under_verification',
        reportStatus: 'submitted',
        temporaryOrPermanent: 'temporary',
        isSynthetic: false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      }),
      'unverified email create report'
    );

    // Non-moderator cannot forge isSynthetic: true
    await assertDenied(
      setDoc(doc(clientA.db, 'reports', 'rep_synth_spoof'), {
        id: 'rep_synth_spoof',
        userId: USERS.userA.uid,
        locality: 'FC Road, Pune',
        category: 'blocked_ramp',
        issueType: 'blocked_ramp',
        description: 'Synthetic spoof',
        latitude: 18.52,
        longitude: 73.84,
        severity: 'high',
        verificationStatus: 'under_verification',
        reportStatus: 'submitted',
        temporaryOrPermanent: 'temporary',
        isSynthetic: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      }),
      'non-moderator isSynthetic spoof'
    );

    // Verified User A creates valid report
    await setDoc(doc(clientA.db, 'reports', 'rep_fc_1'), {
      id: 'rep_fc_1',
      userId: USERS.userA.uid,
      reporterName: 'User A',
      segmentId: 'seg_test_fc',
      locality: 'FC Road, Pune',
      category: 'blocked_ramp',
      issueType: 'blocked_ramp',
      description: 'Scooter blocking ramp entrance',
      latitude: 18.5201,
      longitude: 73.8416,
      severity: 'high',
      verificationStatus: 'under_verification',
      reportStatus: 'awaiting_verification',
      temporaryOrPermanent: 'temporary',
      affectedUsers: ['wheelchair_users'],
      isSynthetic: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    // User A can flag linked segment as temporarily_obstructed (including lastObservedAt)
    await updateDoc(doc(clientA.db, 'routeSegments', 'seg_test_fc'), {
      accessibilityStatus: 'temporarily_obstructed',
      latestObservationId: 'obs_1',
      lastObservedAt: new Date().toISOString(),
      freshnessStatus: 'fresh',
      updatedAt: serverTimestamp(),
    });

    // User A CANNOT promote segment back to verified_accessible
    await assertDenied(
      updateDoc(doc(clientA.db, 'routeSegments', 'seg_test_fc'), {
        accessibilityStatus: 'verified_accessible',
        latestObservationId: 'obs_2',
        lastObservedAt: new Date().toISOString(),
        freshnessStatus: 'fresh',
        updatedAt: serverTimestamp(),
      }),
      'non-moderator mark segment verified_accessible'
    );

    // User A CANNOT resolve their own report
    await assertDenied(
      updateDoc(doc(clientA.db, 'reports', 'rep_fc_1'), {
        verificationStatus: 'resolved',
        reportStatus: 'resolved',
        updatedAt: serverTimestamp(),
      }),
      'non-moderator resolve report'
    );

    // User A CANNOT confirm their own report
    await assertDenied(
      setDoc(doc(clientA.db, 'verifications', `rep_fc_1_${USERS.userA.uid}`), {
        id: `rep_fc_1_${USERS.userA.uid}`,
        reportId: 'rep_fc_1',
        userId: USERS.userA.uid,
        reviewerName: 'User A',
        reviewerRole: 'user',
        decision: 'confirmed',
        explanation: 'Self confirmation attempt',
        createdAt: serverTimestamp(),
      }),
      'author self-confirmation'
    );

    // User B CANNOT submit a non-deterministic verification ID (prevents duplicate voting)
    await assertDenied(
      setDoc(doc(clientB.db, 'verifications', 'ver_random_sybil'), {
        id: 'ver_random_sybil',
        reportId: 'rep_fc_1',
        userId: USERS.userB.uid,
        reviewerName: 'User B',
        reviewerRole: 'user',
        decision: 'confirmed',
        explanation: 'Random ID attempt',
        createdAt: serverTimestamp(),
      }),
      'non-deterministic verification ID'
    );

    // Independent User B submits valid deterministic verification
    await setDoc(doc(clientB.db, 'verifications', `rep_fc_1_${USERS.userB.uid}`), {
      id: `rep_fc_1_${USERS.userB.uid}`,
      reportId: 'rep_fc_1',
      userId: USERS.userB.uid,
      reviewerName: 'User B',
      reviewerRole: 'user',
      decision: 'confirmed',
      explanation: 'Confirmed scooter blocks ramp on site',
      createdAt: serverTimestamp(),
    });

    // Moderator resolves report & restores segment
    await updateDoc(doc(modClient.db, 'reports', 'rep_fc_1'), {
      verificationStatus: 'resolved',
      reportStatus: 'resolved',
      updatedAt: serverTimestamp(),
    });
    await updateDoc(doc(modClient.db, 'routeSegments', 'seg_test_fc'), {
      accessibilityStatus: 'verified_accessible',
      latestObservationId: 'obs_res_1',
      lastObservedAt: new Date().toISOString(),
      freshnessStatus: 'fresh',
      updatedAt: serverTimestamp(),
    });

    // Abuse reporting permissions: User A creates, User B cannot read, Moderator can review
    await setDoc(doc(clientA.db, 'abuseReports', 'abuse_1'), {
      id: 'abuse_1',
      userId: USERS.userA.uid,
      targetType: 'report',
      targetId: 'rep_fc_1',
      reason: 'Contains visible vehicle license plate',
      status: 'open',
      createdAt: serverTimestamp(),
    });
    await assertDenied(getDoc(doc(clientB.db, 'abuseReports', 'abuse_1')), 'cross-user abuseReport read');
    await updateDoc(doc(modClient.db, 'abuseReports', 'abuse_1'), { status: 'reviewed' });
  } finally {
    await unverified.cleanup();
    await clientA.cleanup();
    await clientB.cleanup();
    await modClient.cleanup();
  }
});
