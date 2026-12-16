import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Eye, EyeOff, Lock } from 'lucide-react';
import { api, setAuthToken } from '../lib/api.ts';
import { Capacitor } from '@capacitor/core';
import {
  createUserWithEmailAndPassword, signInWithEmailAndPassword,
  sendEmailVerification, sendPasswordResetEmail, updateProfile, signOut,
} from 'firebase/auth';
import {
  auth,
  signInWithGoogle,
  syncUserLoginToFirestore,
} from '../lib/firebase.ts';
import {
  applyThemeMode,
  getStoredThemeMode,
  type ThemeMode,
} from '../lib/theme.ts';
import type { UserProfile } from '../../shared/types.ts';
import { BrandLogo } from './BrandLogo.tsx';
import { ThemeSwitcher } from './ThemeSwitcher.tsx';

interface AuthScreenProps {
  onAuthenticated: (user: UserProfile) => void;
}

function loginError(error: unknown): string {
  const code = error && typeof error === 'object' && 'code' in error ? String(error.code) : '';
  switch (code) {
    case 'auth/unauthorized-domain': return 'Google sign-in is unavailable on ' + location.hostname + '. Add this host to Firebase Authentication authorized domains.';
    case 'auth/popup-blocked': return 'Allow pop-ups for this site and try Google again.';
    case 'auth/operation-not-allowed': return 'This sign-in method needs to be enabled in Firebase Authentication.';
    case 'auth/invalid-login-credentials':
    case 'auth/invalid-credential':
    case 'auth/user-not-found':
    case 'auth/wrong-password': return 'Check your email and password, or reset your password.';
    case 'auth/invalid-email': return 'Enter a valid email address.';
    case 'auth/email-already-in-use': return 'This email already has an account. Try signing in instead.';
    case 'auth/too-many-requests': return 'Too many attempts. Wait a few minutes before trying again.';
    case 'auth/network-request-failed': return 'Check your connection and try again.';
    case 'google/config': return 'Google sign-in is unavailable. Check your Google account and the Android signing configuration.';
    case 'permission-denied': return 'Your account could not access the wallet. Check the Firestore permissions.';
    default: return 'Could not open your wallet. Please try again.';
  }
}

const native = Capacitor.isNativePlatform();

export const AuthScreen: React.FC<AuthScreenProps> = ({ onAuthenticated }) => {
  const [stage, setStage] = useState<'splash' | 'signin'>('splash');
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [demoLoading, setDemoLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [legacy, setLegacy] = useState(false);
  const busy = loading || googleLoading || demoLoading;
  const [notice, setNotice] = useState('');
  const [themeMode, setThemeMode] = useState<ThemeMode>(() => getStoredThemeMode());

  useEffect(() => {
    applyThemeMode(themeMode, true);
  }, [themeMode]);

  useEffect(() => {
    if (stage !== 'splash') return;
    const timer = window.setTimeout(() => {
      setStage('signin');
    }, 1500);
    return () => window.clearTimeout(timer);
  }, [stage]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setError(null);
    setNotice('');
    setLoading(true);
    try {
      if (mode === 'register' && name.trim().length < 2) {
        setError('Enter a name with at least two characters.');
        return;
      }
      if (!legacy) {
        const { user } = mode === 'register'
          ? await createUserWithEmailAndPassword(auth, email.trim(), password)
          : await signInWithEmailAndPassword(auth, email.trim(), password);
        if (!user.emailVerified) {
          try {
            if (mode === 'register') await updateProfile(user, { displayName: name.trim() });
            await sendEmailVerification(user);
            setNotice('Check your inbox and verify your email, then sign in to open your wallet.');
            setMode('login');
          } finally {
            await signOut(auth);
          }
          return;
        }
        await syncUserLoginToFirestore(user);
        const result = await api.getMe();
        onAuthenticated(result.user);
        return;
      }
      const res = await api.login({ email: email.trim(), password });
      setAuthToken(res.token);
      onAuthenticated(res.user);
    } catch (err) {
      setError(loginError(err));
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setError(null);
    setNotice('');
    setGoogleLoading(true);
    try {
      const fbUser = await signInWithGoogle();
      if (!fbUser.emailVerified) throw new Error('Unverified Google email');
      const idToken = await fbUser.getIdToken();
      await syncUserLoginToFirestore(fbUser, { theme: themeMode }, true);
      const res = await api.loginWithGoogle(idToken);
      setAuthToken(res.token);
      onAuthenticated(res.user);
    } catch (err: unknown) {
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as { code?: string }).code)
          : '';
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        setError(null);
      } else {
        setError(loginError(err));
      }
    } finally {
      setGoogleLoading(false);
    }
  };

  const handleDemoSignIn = async () => {
    setError(null);
    setNotice('');
    setDemoLoading(true);
    try {
      const res = await api.loginDemo();
      setAuthToken(res.token);
      onAuthenticated(res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to start demo workspace.');
    } finally {
      setDemoLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F5F7FC] text-[#172033] dark:bg-[#08111F] dark:text-[#F3F6FC]">
      <AnimatePresence mode="wait">
        {stage === 'splash' ? (
          <motion.main
            key="splash-screen"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
            onClick={() => setStage('signin')}
            className="flex min-h-screen cursor-pointer flex-col items-center justify-center px-6"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.94 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ duration: 0.4, ease: [0.16, 1, 0.3, 1] }}
              className="flex flex-col items-center gap-6"
            >
              <BrandLogo size="xl" showWordmark centered />
              <div className="h-1 w-32 overflow-hidden rounded-full bg-[#E2E8F0] dark:bg-[#26364D]">
                <motion.div
                  initial={{ scaleX: 0 }}
                  animate={{ scaleX: 1 }}
                  transition={{ duration: 1.35, ease: [0.22, 1, 0.36, 1] }}
                  className="h-full origin-left rounded-full bg-[var(--fw-primary)] dark:bg-[var(--fw-primary)]"
                />
              </div>
            </motion.div>
          </motion.main>
        ) : (
          <motion.main
            key="signin-screen"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
            className="relative flex min-h-screen flex-col items-center justify-center px-4 pt-16 pb-6"
          >
            <div className="absolute top-4 right-4 sm:top-6 sm:right-6">
              <ThemeSwitcher value={themeMode} onChange={setThemeMode} compact />
            </div>

            <div className="w-full max-w-md space-y-6">
              <div className="flex justify-center">
                <BrandLogo size="md" centered />
              </div>

              <div className="fw-card p-5 sm:p-7">
                <div className="mb-6 flex gap-1 rounded-[10px] border border-[#E2E8F0] bg-[#F5F7FC] p-1 dark:border-[#26364D] dark:bg-[#08111F]">
                  <button
                    type="button"
                    onClick={() => {
                      setMode('login');
                      setLegacy(false); setError(null); setNotice(''); setShowPassword(false);
                    }}
                    disabled={busy}
                    className={`flex-1 rounded-[8px] py-2 text-sm font-medium transition-all duration-150 ${
                      mode === 'login'
                        ? 'bg-white text-[var(--fw-primary)] shadow-xs dark:bg-[#101C2E] dark:text-[var(--fw-primary)]'
                        : 'text-[#64748B] hover:text-[#172033] dark:text-[#A4B1C4] dark:hover:text-[#F3F6FC]'
                    }`}
                  >
                    Sign In
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMode('register');
                      setLegacy(false); setError(null); setNotice(''); setShowPassword(false);
                    }}
                    disabled={busy}
                    className={`flex-1 rounded-[8px] py-2 text-sm font-medium transition-all duration-150 ${
                      mode === 'register'
                        ? 'bg-white text-[var(--fw-primary)] shadow-xs dark:bg-[#101C2E] dark:text-[var(--fw-primary)]'
                        : 'text-[#64748B] hover:text-[#172033] dark:text-[#A4B1C4] dark:hover:text-[#F3F6FC]'
                    }`}
                  >
                    Create Account
                  </button>
                </div>

                {legacy && <p className="mb-4 text-sm">Older web accounts use this server only. Cloud sync is unavailable.</p>}
                {error && (
                  <div role="alert" className="mb-4 rounded-[10px] border border-[#DC2626]/25 bg-[#DC2626]/8 px-3.5 py-2.5 text-sm text-[#DC2626] dark:border-[#F87171]/30 dark:bg-[#F87171]/10 dark:text-[#F87171]">
                    {error}
                  </div>
                )}

                {notice && <p role="status" className="mb-4 text-sm">{notice}</p>}
                {!legacy && <>
                <button
                  type="button"
                  onClick={handleGoogleSignIn}
                  disabled={busy}
                  className="fw-btn-secondary inline-flex min-h-[44px] w-full items-center justify-center gap-2.5 px-4 py-2.5 text-sm disabled:opacity-50"
                >
                  <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                    <path
                      fill="#4285F4"
                      d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                    />
                    <path
                      fill="#34A853"
                      d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                    />
                    <path
                      fill="#FBBC05"
                      d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
                    />
                    <path
                      fill="#EA4335"
                      d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
                    />
                  </svg>
                  {googleLoading ? 'Connecting Google...' : 'Sign in with Google'}
                </button>

                <div className="my-5 flex items-center gap-3">
                  <div className="h-px flex-1 bg-[#E2E8F0] dark:bg-[#26364D]" />
                  <span className="text-xs font-medium text-[#64748B] dark:text-[#A4B1C4]">or</span>
                  <div className="h-px flex-1 bg-[#E2E8F0] dark:bg-[#26364D]" />
                </div>

                </>}
                <form onSubmit={handleSubmit} className="space-y-4">
                  {mode === 'register' && (
                    <div>
                      <label htmlFor="wallet-name" className="mb-1.5 block text-xs font-medium text-[#172033] dark:text-[#F3F6FC]">
                        Full Name
                      </label>
                      <input
                        type="text"
                        required
                        id="wallet-name" disabled={busy} autoComplete="name" value={name}
                        onChange={(e) => setName(e.target.value)}
                        placeholder="Priya Nair"
                        className="fw-input min-h-[44px] w-full px-3.5 py-2.5 text-sm"
                      />
                    </div>
                  )}

                  <div>
                    <label htmlFor="wallet-email" className="mb-1.5 block text-xs font-medium text-[#172033] dark:text-[#F3F6FC]">
                      Email Address
                    </label>
                    <input
                      type="email"
                      required
                      id="wallet-email" disabled={busy} autoComplete="email" value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="you@example.com"
                      className="fw-input min-h-[44px] w-full px-3.5 py-2.5 text-sm"
                    />
                  </div>

                  <div>
                    <label htmlFor="wallet-password" className="mb-1.5 block text-xs font-medium text-[#172033] dark:text-[#F3F6FC]">
                      Password
                    </label>
                    <div className="relative">
                      <input
                        type={showPassword ? 'text' : 'password'}
                        required
                        minLength={mode === 'register' ? 8 : 1}
                        id="wallet-password" disabled={busy} autoComplete={mode === 'register' ? 'new-password' : 'current-password'} value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder={mode === 'register' ? 'Minimum 8 characters' : 'Enter your password'}
                        className="fw-input min-h-[44px] w-full py-2.5 pr-11 pl-3.5 text-sm"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword(!showPassword)}
                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                        className="absolute top-1.5 right-1.5 flex h-8 w-8 items-center justify-center rounded-[8px] text-[#64748B] transition-colors hover:text-[#172033] dark:text-[#A4B1C4] dark:hover:text-[#F3F6FC]"
                      >
                        {showPassword ? (
                          <EyeOff className="h-4 w-4" />
                        ) : (
                          <Eye className="h-4 w-4" />
                        )}
                      </button>
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={loading || googleLoading || demoLoading}
                    className="fw-btn-primary inline-flex min-h-[44px] w-full items-center justify-center gap-2 px-4 py-2.5 text-sm disabled:opacity-50"
                  >
                    <Lock className="h-4 w-4" />
                    {loading
                      ? 'Please wait...'
                      : mode === 'login'
                        ? 'Sign In'
                        : 'Create Account'}
                  </button>
                </form>

                {!legacy && mode === 'login' && (
                  <button type="button" className="mt-2 min-h-11 w-full text-sm" disabled={busy}
                    onClick={async () => {
                      setNotice('');
                      setError(null);
                      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) return setError('Enter a valid email address first.');
                      setLoading(true);
                      try {
                        await sendPasswordResetEmail(auth, email.trim());
                        setNotice('If this email has an account, check your inbox for a reset link.');
                      } catch {
                        setError('Could not request a reset. Check your email address and connection.');
                      } finally {
                        setLoading(false);
                      }
                    }}>Forgot password?</button>
                )}
                {!native && <div className="mt-4 border-t border-[#E2E8F0] pt-4 dark:border-[#26364D]">
                  {mode === 'login' && <button type="button" disabled={busy}
                    className="mb-2 min-h-10 w-full text-xs underline"
                    onClick={() => { setLegacy(!legacy); setPassword(''); setError(null); setNotice(''); }}>
                    {legacy ? 'Return to cloud sign-in' : 'Use an older web account'}
                  </button>}
                  <button
                    type="button"
                    onClick={handleDemoSignIn}
                    disabled={loading || googleLoading || demoLoading}
                    className="fw-btn-secondary inline-flex min-h-[42px] w-full items-center justify-center gap-2 px-4 py-2 text-xs font-medium disabled:opacity-50"
                  >
                    {demoLoading ? 'Preparing INR Demo Workspace...' : 'Explore with Instant Demo Account (₹ INR)'}
                  </button>
                </div>}
              </div>
            </div>
          </motion.main>
        )}
      </AnimatePresence>
    </div>
  );
};
