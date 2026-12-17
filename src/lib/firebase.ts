import { initializeApp } from 'firebase/app';
import { configureAppCheck } from './appCheck';
import { Capacitor, registerPlugin } from '@capacitor/core';
import {
  GoogleAuthProvider,
  EmailAuthProvider,
  deleteUser,
  getAuth,
  onAuthStateChanged,
  signInWithPopup,
  reauthenticateWithCredential,
  reauthenticateWithPopup,
  signInWithCredential,
  signOut,
  verifyBeforeUpdateEmail,
  type User as FirebaseUser,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  getDocsFromServer,
  getFirestore,
  initializeFirestore,
  limit,
  orderBy,
  persistentLocalCache,
  persistentMultipleTabManager,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
  where,
  type Firestore,
  type Timestamp,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import type { UserProfile } from '../../shared/types.ts';
import { isProfilePhoto } from '../../shared/profilePhoto';

const app = initializeApp(firebaseConfig);
configureAppCheck(app);

function createFirestoreInstance(): Firestore {
  try {
    return initializeFirestore(
      app,
      {
        localCache: persistentLocalCache({
          tabManager: persistentMultipleTabManager(),
        }),
      },
      firebaseConfig.firestoreDatabaseId
    );
  } catch {
    return getFirestore(app, firebaseConfig.firestoreDatabaseId);
  }
}

export const db = createFirestoreInstance();
export const auth = getAuth(app);

const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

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
  _path: string | null
): never {
  const code = typeof error === 'object' && error !== null && 'code' in error
    ? String(error.code).replace(/[^a-z0-9/_-]/gi, '').slice(0, 64)
    : 'unknown';
  // Keep account identifiers and document paths out of error messages.
  throw new Error(`Firestore ${operationType} failed (${code}).`);
}


export interface FirestoreLoginHistoryItem {
  id: string;
  uid: string;
  email: string;
  provider: 'google' | 'password';
  userAgent: string;
  loggedInAt: string;
}

const recordedLoginSessionUids = new Set<string>();
const pendingLoginSyncs = new Map<string, Promise<void>>();
let accountDeletionInProgress = false;
export const isAccountDeletionInProgress = () => accountDeletionInProgress;
export const setAccountDeletionInProgress = (value: boolean) => { accountDeletionInProgress = value; };

function sanitizeUid(uid: string): string {
  return uid.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
}

function sanitizeName(name: string | null | undefined, email: string): string {
  const fallback = email.split('@')[0] || 'User';
  const cleaned = (name || fallback).trim();
  return (cleaned || 'User').slice(0, 120);
}

const walletGoogle = registerPlugin<{
  signIn(options: { clientId: string }): Promise<{ idToken: string }>;
}>('WalletGoogle');

export async function signInWithGoogle(): Promise<FirebaseUser> {
  if (Capacitor.getPlatform() === 'android') {
    const { idToken } = await walletGoogle.signIn({ clientId: firebaseConfig.oAuthClientId });
    return (await signInWithCredential(auth, GoogleAuthProvider.credential(idToken))).user;
  }
  const credential = await signInWithPopup(auth, googleProvider);
  return credential.user;
}

export type DeletionProvider = 'google' | 'password';

export async function reauthenticateForDeletion(provider: DeletionProvider, password?: string): Promise<FirebaseUser> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) throw new Error('Sign in to your verified account first.');
  if (!user.providerData.some(p => p.providerId === (provider === 'google' ? 'google.com' : 'password'))) {
    throw new Error('This sign-in method is not linked to your account.');
  }
  if (provider === 'password') {
    if (!user.email || !password) throw new Error('Enter your password to continue.');
    await reauthenticateWithCredential(user, EmailAuthProvider.credential(user.email, password));
  } else if (Capacitor.getPlatform() === 'android') {
    const { idToken } = await walletGoogle.signIn({ clientId: firebaseConfig.oAuthClientId });
    await reauthenticateWithCredential(user, GoogleAuthProvider.credential(idToken));
  } else {
    await reauthenticateWithPopup(user, googleProvider);
  }
  if (auth.currentUser?.uid !== user.uid) throw new Error('Your session changed. Sign in again.');
  return user;
}

export async function deleteFirebaseLogin(user: FirebaseUser): Promise<void> {
  if (auth.currentUser?.uid !== user.uid) throw new Error('Your session changed. Sign in again.');
  await deleteUser(user);
  recordedLoginSessionUids.clear();
  pendingLoginSyncs.clear();
}

export async function requestEmailChange(email: string, provider: DeletionProvider, password?: string): Promise<void> {
  const user = await reauthenticateForDeletion(provider, password);
  await verifyBeforeUpdateEmail(user, email);
}

export async function signOutFirebase(): Promise<void> {
  recordedLoginSessionUids.clear();
  pendingLoginSyncs.clear();
  await signOut(auth);
}

export function subscribeFirebaseAuth(
  callback: (user: FirebaseUser | null) => void
): () => void {
  return onAuthStateChanged(auth, callback);
}

function extractFullPreferences(
  data: Record<string, unknown> | undefined
): UserProfile['preferences'] {
  return {
    country:
      typeof data?.country === 'string' && data.country.trim() ? data.country : 'India',
    currency:
      typeof data?.currency === 'string' && data.currency.trim() ? data.currency : 'INR',
    timezone:
      typeof data?.timezone === 'string' && data.timezone.trim()
        ? data.timezone
        : 'Asia/Kolkata',
    dateFormat: data?.dateFormat === 'YYYY-MM-DD' ? 'YYYY-MM-DD' : 'DD/MM/YYYY',
    theme:
      data?.theme === 'dark' || data?.theme === 'light' || data?.theme === 'system'
        ? data.theme
        : 'system',
    monthlyIncomeTargetPaise:
      typeof data?.monthlyIncomeTargetPaise === 'number' &&
      Number.isFinite(data.monthlyIncomeTargetPaise) &&
      data.monthlyIncomeTargetPaise >= 0
        ? Math.round(data.monthlyIncomeTargetPaise)
        : 0,
    privacyHideBalances: Boolean(data?.privacyHideBalances ?? false),
    smsDetectionConsent: Boolean(data?.smsDetectionConsent ?? true),
    smsAutoSaveHighConfidence: Boolean(data?.smsAutoSaveHighConfidence ?? false),
    notifyBudgetAlerts: Boolean(data?.notifyBudgetAlerts ?? true),
    notifyUpcomingBills: Boolean(data?.notifyUpcomingBills ?? true),
    notifyLowBalance: Boolean(data?.notifyLowBalance ?? true),
  };
}

export async function syncUserLoginToFirestore(
  fbUser: FirebaseUser,
  preferences?: Partial<UserProfile['preferences']>,
  recordLoginEvent = true
): Promise<void> {
  if (!fbUser.uid || !fbUser.email || !fbUser.emailVerified) return;

  const uid = sanitizeUid(fbUser.uid);
  const existingPromise = pendingLoginSyncs.get(uid);
  if (existingPromise) {
    return existingPromise;
  }

  const run = (async () => {
    const email = fbUser.email!.trim().slice(0, 254);
    const name = sanitizeName(fbUser.displayName, email);
    const photoUrl = (fbUser.photoURL ?? '').slice(0, 1024);
    const userPath = `users/${uid}`;
    const userRef = doc(db, 'users', uid);

    let existingData: Record<string, unknown> | undefined;
    let existsInFirestore = false;
    try {
      const snap = await getDoc(userRef);
      existsInFirestore = snap.exists();
      existingData = snap.data() as Record<string, unknown> | undefined;
    } catch (error) {
      handleFirestoreError(error, OperationType.GET, userPath);
    }

    if (!existsInFirestore) {
      try {
        await setDoc(userRef, {
          uid,
          email,
          name,
          photoUrl,
          authProvider: fbUser.providerData.some(p => p.providerId === 'password') ? 'password' : 'google',
          country: (preferences?.country ?? 'India').slice(0, 64),
          currency: (preferences?.currency ?? 'INR').slice(0, 16),
          timezone: (preferences?.timezone ?? 'Asia/Kolkata').slice(0, 64),
          dateFormat: preferences?.dateFormat === 'YYYY-MM-DD' ? 'YYYY-MM-DD' : 'DD/MM/YYYY',
          theme:
            preferences?.theme === 'dark' ||
            preferences?.theme === 'light' ||
            preferences?.theme === 'system'
              ? preferences.theme
              : 'system',
          monthlyIncomeTargetPaise: Math.max(
            0,
            Math.round(preferences?.monthlyIncomeTargetPaise ?? 0)
          ),
          privacyHideBalances: Boolean(preferences?.privacyHideBalances ?? false),
          smsDetectionConsent: Boolean(preferences?.smsDetectionConsent ?? true),
          smsAutoSaveHighConfidence: Boolean(preferences?.smsAutoSaveHighConfidence ?? false),
          notifyBudgetAlerts: Boolean(preferences?.notifyBudgetAlerts ?? true),
          notifyUpcomingBills: Boolean(preferences?.notifyUpcomingBills ?? true),
          notifyLowBalance: Boolean(preferences?.notifyLowBalance ?? true),
          categoriesSeeded: false,
          createdAt: serverTimestamp(),
          lastLoginAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, userPath);
      }
    } else if ((recordLoginEvent && !recordedLoginSessionUids.has(uid)) || existingData?.email !== email) {
      const patch: Record<string, unknown> = {
        name: typeof existingData?.name === 'string' && existingData.name.trim() ? existingData.name : name,
        email,
        photoUrl: typeof existingData?.photoUrl === 'string' ? existingData.photoUrl : photoUrl,
        lastLoginAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (typeof existingData?.country !== 'string') patch.country = 'India';
      if (typeof existingData?.currency !== 'string') patch.currency = 'INR';
      if (typeof existingData?.timezone !== 'string') patch.timezone = 'Asia/Kolkata';
      if (typeof existingData?.dateFormat !== 'string') patch.dateFormat = 'DD/MM/YYYY';
      if (typeof existingData?.monthlyIncomeTargetPaise !== 'number') {
        patch.monthlyIncomeTargetPaise = 0;
      }
      if (typeof existingData?.smsAutoSaveHighConfidence !== 'boolean') {
        patch.smsAutoSaveHighConfidence = false;
      }
      if (typeof existingData?.notifyBudgetAlerts !== 'boolean') {
        patch.notifyBudgetAlerts = true;
      }
      if (typeof existingData?.notifyUpcomingBills !== 'boolean') {
        patch.notifyUpcomingBills = true;
      }
      if (typeof existingData?.notifyLowBalance !== 'boolean') {
        patch.notifyLowBalance = true;
      }
      if (typeof existingData?.categoriesSeeded !== 'boolean') {
        patch.categoriesSeeded = false;
      }

      try {
        await updateDoc(userRef, patch);
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, userPath);
      }
    }

    if (recordLoginEvent && !recordedLoginSessionUids.has(uid)) {
      recordedLoginSessionUids.add(uid);
      const eventId = `evt_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
      const eventPath = `users/${uid}/loginHistory/${eventId}`;
      const userAgent =
        typeof navigator !== 'undefined' ? navigator.userAgent.slice(0, 300) : 'Web Browser';
      try {
        await setDoc(doc(db, 'users', uid, 'loginHistory', eventId), {
          uid,
          email,
          provider: fbUser.providerData.some(p => p.providerId === 'password') ? 'password' : 'google',
          userAgent,
          loggedInAt: serverTimestamp(),
        });
      } catch (error) {
        recordedLoginSessionUids.delete(uid);
        handleFirestoreError(error, OperationType.CREATE, eventPath);
      }
    }
  })();

  pendingLoginSyncs.set(uid, run);
  try {
    await run;
  } finally {
    pendingLoginSyncs.delete(uid);
  }
}

export async function getUserProfileFromFirestore(): Promise<UserProfile | null> {
  const fbUser = auth.currentUser;
  if (!fbUser || !fbUser.emailVerified || !fbUser.email) return null;

  const uid = sanitizeUid(fbUser.uid);
  const userPath = `users/${uid}`;
  try {
    const snap = await getDoc(doc(db, 'users', uid));
    if (!snap.exists()) return null;
    const data = snap.data() as Record<string, unknown>;
    let customPhoto = '';
    try {
      const photo = await getDoc(doc(db, 'users', uid, 'profileImages', 'avatar'));
      const value = photo.data()?.dataUrl;
      if (isProfilePhoto(value)) customPhoto = value;
    } catch {
      // Older deployed rules may not yet allow profile photos.
    }
    const createdAtTs = data.createdAt as Timestamp | undefined;
    const email = typeof data.email === 'string' ? data.email : fbUser.email.trim();
    return {
      id: uid,
      name: sanitizeName(typeof data.name === 'string' ? data.name : fbUser.displayName, email),
      email,
      isDemo: false,
      authProvider: data.authProvider === 'password' ? 'password' : 'google',
      hasCustomAvatar: !!customPhoto,
      dateOfBirth: typeof data.dateOfBirth === 'string' ? data.dateOfBirth : '',
      avatarUrl: customPhoto ||
        (typeof data.photoUrl === 'string' ? data.photoUrl : fbUser.photoURL || ''),
      createdAt: createdAtTs?.toDate ? createdAtTs.toDate().toISOString() : new Date().toISOString(),
      preferences: extractFullPreferences(data),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, userPath);
  }
}

export async function syncUserPreferencesToFirestore(user: UserProfile): Promise<void> {
  const fbUser = auth.currentUser;
  if (!fbUser || !fbUser.emailVerified) return;

  const uid = sanitizeUid(fbUser.uid);
  const userPath = `users/${uid}`;
  const userRef = doc(db, 'users', uid);

  try {
    await updateDoc(userRef, {
      name: sanitizeName(user.name, user.email),
      dateOfBirth: user.dateOfBirth || '',
      country: (user.preferences.country || 'India').slice(0, 64),
      currency: (user.preferences.currency || 'INR').slice(0, 16),
      timezone: (user.preferences.timezone || 'Asia/Kolkata').slice(0, 64),
      dateFormat: user.preferences.dateFormat === 'YYYY-MM-DD' ? 'YYYY-MM-DD' : 'DD/MM/YYYY',
      theme:
        user.preferences.theme === 'dark' ||
        user.preferences.theme === 'light' ||
        user.preferences.theme === 'system'
          ? user.preferences.theme
          : 'system',
      monthlyIncomeTargetPaise: Math.max(
        0,
        Math.round(user.preferences.monthlyIncomeTargetPaise || 0)
      ),
      privacyHideBalances: Boolean(user.preferences.privacyHideBalances),
      smsDetectionConsent: Boolean(user.preferences.smsDetectionConsent),
      smsAutoSaveHighConfidence: Boolean(user.preferences.smsAutoSaveHighConfidence),
      notifyBudgetAlerts: Boolean(user.preferences.notifyBudgetAlerts),
      notifyUpcomingBills: Boolean(user.preferences.notifyUpcomingBills),
      notifyLowBalance: Boolean(user.preferences.notifyLowBalance),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, userPath);
  }
}

export async function fetchRecentLoginHistoryFromFirestore(): Promise<FirestoreLoginHistoryItem[]> {
  const fbUser = auth.currentUser;
  if (!fbUser || !fbUser.emailVerified) return [];

  const uid = sanitizeUid(fbUser.uid);
  const historyPath = `users/${uid}/loginHistory`;

  try {
    const q = query(
      collection(db, 'users', uid, 'loginHistory'),
      where('uid', '==', uid),
      orderBy('loggedInAt', 'desc'),
      limit(5)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data() as {
        uid: string;
        email: string;
        provider: 'google' | 'password';
        userAgent: string;
        loggedInAt?: Timestamp;
      };
      return {
        id: d.id,
        uid: data.uid,
        email: data.email,
        provider: data.provider,
        userAgent: data.userAgent,
        loggedInAt: data.loggedInAt?.toDate ? data.loggedInAt.toDate().toISOString() : '',
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, historyPath);
  }
}

const USER_SUBCOLLECTIONS = [
  { name: 'loginHistory', ownerField: 'uid' },
  { name: 'accounts', ownerField: 'userId' },
  { name: 'categories', ownerField: 'userId' },
  { name: 'transactions', ownerField: 'userId' },
  { name: 'ledgerEntries', ownerField: 'userId' },
  { name: 'budgets', ownerField: 'userId' },
  { name: 'goals', ownerField: 'userId' },
  { name: 'loans', ownerField: 'userId' },
  { name: 'recurringPayments', ownerField: 'userId' },
  { name: 'scenarios', ownerField: 'userId' },
  { name: 'importBatches', ownerField: 'userId' },
  { name: 'notifications', ownerField: 'userId' },
  { name: 'cloudSnapshots', ownerField: 'userId' },
  { name: 'profileImages', ownerField: 'userId' },
  { name: 'walletExtras', ownerField: 'userId' },
] as const;

export async function deleteUserFromFirestore(): Promise<void> {
  const fbUser = auth.currentUser;
  if (!fbUser || !fbUser.emailVerified) throw new Error('Sign in to delete your account.');

  const uid = sanitizeUid(fbUser.uid);

  for (const sub of USER_SUBCOLLECTIONS) {
    try {
      while (true) {
        const q = query(
          collection(db, 'users', uid, sub.name),
          where(sub.ownerField, '==', uid),
          limit(200)
        );
        const snap = await getDocsFromServer(q);
        if (snap.empty) break;
        const batch = writeBatch(db);
        snap.docs.forEach(d => batch.delete(d.ref));
        await batch.commit();
      }
    } catch {
      throw new Error('Unable to remove wallet data from the server. Check your connection and retry.');
    }
  }

  try {
    await deleteDoc(doc(db, 'users', uid));
  } catch {
    throw new Error('Unable to remove the wallet profile. Retry deletion.');
  }
}
