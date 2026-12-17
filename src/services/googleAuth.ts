import { getApps, initializeApp } from 'firebase/app';
import {
  createUserWithEmailAndPassword,
  getAuth,
  getRedirectResult,
  GoogleAuthProvider,
  onAuthStateChanged,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signInWithRedirect,
  type User,
} from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';
import { auth } from './firebaseClient';

export const SCOPES = [
  'https://www.googleapis.com/auth/spreadsheets.readonly',
  'https://www.googleapis.com/auth/drive.readonly',
];

// Basic login provider (no sensitive Workspace scopes) for everyday team sign-in
const loginProvider = new GoogleAuthProvider();
loginProvider.setCustomParameters({ prompt: 'select_account' });

// Incremental Google Workspace provider (Sheets + Drive readonly) for live data & unit photos
const sheetsProvider = new GoogleAuthProvider();
for (const scope of SCOPES) {
  sheetsProvider.addScope(scope);
}
sheetsProvider.setCustomParameters({
  prompt: 'consent select_account',
  include_granted_scopes: 'true',
});

let isSigningIn = false;
// Access token is cached strictly in memory (never localStorage or sessionStorage).
let cachedAccessToken: string | null = null;
const tokenListeners = new Set<(token: string | null) => void>();

function setCachedAccessToken(token: string | null) {
  cachedAccessToken = token;
  for (const listener of tokenListeners) {
    listener(token);
  }
}

export function formatFirebaseAuthError(err: unknown): string {
  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code?: unknown }).code || '')
      : '';
  const msg = err instanceof Error ? err.message : String(err || '');

  if (code === 'auth/operation-not-allowed' || msg.includes('OPERATION_NOT_ALLOWED')) {
    return 'يرجى تفعيل تسجيل الدخول بالبريد وكلمة المرور من Firebase Console: Authentication → Sign-in method → Email/Password → Enable.';
  }
  if (
    code === 'auth/invalid-credential' ||
    code === 'auth/wrong-password' ||
    code === 'auth/user-not-found'
  ) {
    return 'البريد الإلكتروني أو كلمة المرور غير صحيحة. إذا كنت تسجّل لأول مرة اختر تبويب "تفعيل حساب لأول مرة".';
  }
  if (code === 'auth/email-already-in-use') {
    return 'هذا البريد مسجّل بالفعل — استخدم تبويب "تسجيل الدخول" بكلمة مرورك.';
  }
  if (code === 'auth/weak-password') {
    return 'كلمة المرور ضعيفة — يرجى إدخال 6 أحرف على الأقل.';
  }
  if (code === 'auth/invalid-email') {
    return 'صيغة البريد الإلكتروني غير صحيحة.';
  }
  if (code === 'auth/too-many-requests') {
    return 'محاولات متكررة كثيرة — يرجى الانتظار قليلاً ثم المحاولة مرة أخرى.';
  }
  if (code === 'auth/popup-closed-by-user') {
    return 'تم إغلاق نافذة تسجيل الدخول قبل إتمام العملية.';
  }
  if (code === 'auth/unauthorized-domain') {
    const host = typeof window !== 'undefined' ? window.location.hostname : 'vercel.app';
    return `النطاق (${host}) غير مضاف بعد في Firebase Authorized Domains. أضفه من Firebase Console → Authentication → Settings → Authorized domains ثم حاول مجدداً.`;
  }
  return msg || 'تعذر إتمام تسجيل الدخول. حاول مرة أخرى.';
}

export function subscribeGoogleAccessToken(listener: (token: string | null) => void): () => void {
  tokenListeners.add(listener);
  listener(cachedAccessToken);
  return () => {
    tokenListeners.delete(listener);
  };
}

export function initCompanyGoogleAuth(
  onUserChanged: (user: User | null, accessToken: string | null) => void
) {
  // Capture any Google OAuth redirect result on mobile browsers / standalone PWAs
  getRedirectResult(auth)
    .then((res) => {
      if (res) {
        const cred = GoogleAuthProvider.credentialFromResult(res);
        if (cred?.accessToken) {
          setCachedAccessToken(cred.accessToken);
        }
      }
    })
    .catch(() => {
      // Ignore stale redirect errors on initial boot
    });

  return onAuthStateChanged(auth, (user: User | null) => {
    if (!user) {
      setCachedAccessToken(null);
      onUserChanged(null, null);
      return;
    }
    onUserChanged(user, cachedAccessToken);
  });
}

export function initGoogleWorkspaceAuth(
  onAuthSuccess?: (user: User, token: string) => void,
  onAuthFailure?: () => void
) {
  return onAuthStateChanged(auth, (user: User | null) => {
    if (user) {
      if (cachedAccessToken) {
        onAuthSuccess?.(user, cachedAccessToken);
      } else if (!isSigningIn) {
        onAuthFailure?.();
      }
    } else {
      setCachedAccessToken(null);
      onAuthFailure?.();
    }
  });
}

export async function signInWithEmailAccount(
  email: string,
  password: string
): Promise<{ user: User }> {
  try {
    isSigningIn = true;
    const result = await signInWithEmailAndPassword(auth, email.trim().toLowerCase(), password);
    return { user: result.user };
  } catch (err) {
    throw new Error(formatFirebaseAuthError(err));
  } finally {
    isSigningIn = false;
  }
}

export async function registerEmailAccount(
  email: string,
  password: string
): Promise<{ user: User }> {
  try {
    isSigningIn = true;
    const result = await createUserWithEmailAndPassword(auth, email.trim().toLowerCase(), password);
    return { user: result.user };
  } catch (err) {
    throw new Error(formatFirebaseAuthError(err));
  } finally {
    isSigningIn = false;
  }
}

export async function sendAccountPasswordReset(email: string): Promise<void> {
  try {
    await sendPasswordResetEmail(auth, email.trim().toLowerCase());
  } catch (err) {
    throw new Error(formatFirebaseAuthError(err));
  }
}

/**
 * Allows CEO/Admin to provision a Firebase Email/Password login account for a new team member
 * via a secondary Firebase App instance without signing out the active CEO/Admin session.
 */
export async function provisionTeamEmailAuthAccount(
  email: string,
  password: string
): Promise<{ status: 'CREATED' | 'ALREADY_EXISTS' | 'PROVIDER_DISABLED'; message?: string }> {
  const secondaryName = 'topdeal-team-provisioner';
  const secondaryApp =
    getApps().find((a) => a.name === secondaryName) || initializeApp(firebaseConfig, secondaryName);
  const secondaryAuth = getAuth(secondaryApp);

  try {
    await createUserWithEmailAndPassword(secondaryAuth, email.trim().toLowerCase(), password);
    await secondaryAuth.signOut();
    return { status: 'CREATED' };
  } catch (err) {
    const code =
      typeof err === 'object' && err !== null && 'code' in err
        ? String((err as { code?: unknown }).code || '')
        : '';
    if (code === 'auth/email-already-in-use') {
      return { status: 'ALREADY_EXISTS' };
    }
    if (code === 'auth/operation-not-allowed') {
      return {
        status: 'PROVIDER_DISABLED',
        message: formatFirebaseAuthError(err),
      };
    }
    throw new Error(formatFirebaseAuthError(err));
  }
}

export async function signInWithCompanyGoogle(): Promise<{
  user: User;
  accessToken: string | null;
}> {
  try {
    isSigningIn = true;
    const result = await signInWithPopup(auth, loginProvider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (credential?.accessToken && !cachedAccessToken) {
      setCachedAccessToken(credential.accessToken);
    }
    return { user: result.user, accessToken: cachedAccessToken };
  } catch (err) {
    const code =
      typeof err === 'object' && err !== null && 'code' in err
        ? String((err as { code?: unknown }).code || '')
        : '';
    if (
      code === 'auth/popup-blocked' ||
      code === 'auth/operation-not-supported-in-this-environment'
    ) {
      await signInWithRedirect(auth, loginProvider);
      return new Promise(() => {
        // Browser navigates to Google OAuth redirect
      });
    }
    throw new Error(formatFirebaseAuthError(err));
  } finally {
    isSigningIn = false;
  }
}

export async function signInWithGoogleSheets(): Promise<{
  user: User;
  accessToken: string;
}> {
  try {
    isSigningIn = true;
    const result = await signInWithPopup(auth, sheetsProvider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    const token = credential?.accessToken ?? null;
    if (!token) {
      throw new Error('تعذر الحصول على تصريح القراءة من Google Sheets.');
    }
    setCachedAccessToken(token);
    return { user: result.user, accessToken: token };
  } catch (err) {
    const code =
      typeof err === 'object' && err !== null && 'code' in err
        ? String((err as { code?: unknown }).code || '')
        : '';
    if (
      code === 'auth/popup-blocked' ||
      code === 'auth/operation-not-supported-in-this-environment'
    ) {
      await signInWithRedirect(auth, sheetsProvider);
      return new Promise(() => {
        // Browser navigates to Google OAuth redirect
      });
    }
    throw new Error(formatFirebaseAuthError(err));
  } finally {
    isSigningIn = false;
  }
}

export function getCachedGoogleAccessToken(): string | null {
  return cachedAccessToken;
}

export function clearCachedGoogleAccessToken(): void {
  setCachedAccessToken(null);
}

export async function signOutCompanyGoogle(): Promise<void> {
  await auth.signOut();
  setCachedAccessToken(null);
}

export const signInWithGoogleWorkspace = signInWithGoogleSheets;
export const signOutGoogleSheets = signOutCompanyGoogle;
