import { initializeApp } from 'firebase/app';
import { connectAuthEmulator, getAuth, GoogleAuthProvider } from 'firebase/auth';
import {
  connectFirestoreEmulator,
  doc,
  getDocFromServer,
  getFirestore,
} from 'firebase/firestore';
import defaultFirebaseConfig from '../../firebase-applet-config.json';

const useEmulator = import.meta.env.VITE_USE_FIREBASE_EMULATOR === 'true';

const effectiveProjectId =
  import.meta.env.VITE_FIREBASE_PROJECT_ID ||
  (useEmulator ? 'rastiq-local' : defaultFirebaseConfig.projectId);
const isCustomProject =
  Boolean(import.meta.env.VITE_FIREBASE_PROJECT_ID) &&
  import.meta.env.VITE_FIREBASE_PROJECT_ID !== defaultFirebaseConfig.projectId;

const firebaseConfig = {
  projectId: effectiveProjectId,
  appId:
    import.meta.env.VITE_FIREBASE_APP_ID ||
    (useEmulator ? '1:000000000000:web:local' : isCustomProject ? '' : defaultFirebaseConfig.appId),
  apiKey:
    import.meta.env.VITE_FIREBASE_API_KEY ||
    (useEmulator ? 'local-emulator-api-key' : isCustomProject ? '' : defaultFirebaseConfig.apiKey),
  authDomain:
    import.meta.env.VITE_FIREBASE_AUTH_DOMAIN ||
    (isCustomProject || useEmulator
      ? `${effectiveProjectId}.firebaseapp.com`
      : defaultFirebaseConfig.authDomain),
  firestoreDatabaseId:
    import.meta.env.VITE_FIREBASE_DATABASE_ID ||
    (isCustomProject || useEmulator ? '(default)' : defaultFirebaseConfig.firestoreDatabaseId),
  storageBucket:
    import.meta.env.VITE_FIREBASE_STORAGE_BUCKET ||
    (isCustomProject || useEmulator
      ? `${effectiveProjectId}.firebasestorage.app`
      : defaultFirebaseConfig.storageBucket),
  messagingSenderId:
    import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID ||
    (isCustomProject || useEmulator ? '' : defaultFirebaseConfig.messagingSenderId),
};

const app = initializeApp(firebaseConfig);
export const db =
  firebaseConfig.firestoreDatabaseId && firebaseConfig.firestoreDatabaseId !== '(default)'
    ? getFirestore(app, firebaseConfig.firestoreDatabaseId)
    : getFirestore(app);
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();

// Connect Web SDK to local Firebase Emulators when VITE_USE_FIREBASE_EMULATOR=true
const globalAny = globalThis as typeof globalThis & { __rastiqEmulatorsConnected?: boolean };
if (useEmulator && !globalAny.__rastiqEmulatorsConnected) {
  const authEmuUrl =
    import.meta.env.VITE_FIREBASE_AUTH_EMULATOR_URL || 'http://127.0.0.1:9099';
  const fsHostPort = (import.meta.env.VITE_FIRESTORE_EMULATOR_HOST || '127.0.0.1:8080').split(':');
  const fsHost = fsHostPort[0] || '127.0.0.1';
  const fsPort = Number(fsHostPort[1] || 8080);

  connectAuthEmulator(auth, authEmuUrl, { disableWarnings: true });
  connectFirestoreEmulator(db, fsHost, fsPort);
  globalAny.__rastiqEmulatorsConnected = true;
}

export async function getFirebaseIdToken(): Promise<string | null> {
  const user = auth.currentUser;
  if (!user) return null;
  try {
    return await user.getIdToken();
  } catch {
    return null;
  }
}

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid ?? null,
      email: auth.currentUser?.email ?? null,
      emailVerified: auth.currentUser?.emailVerified ?? null,
      isAnonymous: auth.currentUser?.isAnonymous ?? null,
      tenantId: auth.currentUser?.tenantId ?? null,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export async function testFirestoreConnection(): Promise<boolean> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    return true;
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration (Firestore client is offline).');
      return false;
    }
    return true;
  }
}

// Run startup connectivity validation
void testFirestoreConnection();
