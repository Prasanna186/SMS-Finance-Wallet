import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Capacitor, registerPlugin } from '@capacitor/core';
import {
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Database,
  Download,
  LogOut,
  RefreshCw,
  RotateCcw,
  Upload,
} from 'lucide-react';
import { DEMO_ID_PREFIX, sanitizeWorkspaceBackupBundle } from '../../shared/financeEngine.ts';
import type {
  AccountRecord,
  DashboardResponse,
  RecurringPaymentRecord,
  SavingsGoalRecord,
  TransactionRecord,
  UserProfile,
  WorkspaceRestoreSummary,
  WorkspaceBackupBundle,
} from '../../shared/types.ts';
import { api } from '../lib/api.ts';
import {
  decryptBackup, encryptBackup, isEncryptedBackup, MAX_BACKUP_BYTES, MAX_BACKUP_FILE_BYTES,
  type EncryptedBackup,
} from '../lib/backupCrypto.ts';
import {
  auth,
  fetchRecentLoginHistoryFromFirestore,
  type FirestoreLoginHistoryItem,
} from '../lib/firebase.ts';
import { formatShortDate } from '../lib/format.ts';
import { AnimatedInr } from './AnimatedNumber.tsx';
import { ThemeSwitcher } from './ThemeSwitcher.tsx';

interface ProfileViewProps {
  user: UserProfile;
  dashboard: DashboardResponse;
  accounts: AccountRecord[];
  transactions: TransactionRecord[];
  goals: SavingsGoalRecord[];
  recurringPayments: RecurringPaymentRecord[];
  hideBalances: boolean;
  onUserUpdated: (user: UserProfile) => void;
  onNavigate: (tab: 'accounts' | 'credit-cards' | 'budgets' | 'settings') => void;
  onLoggedOut: () => void;
  onRefresh?: () => Promise<void> | void;
}

const COUNTRY_OPTIONS = ['India', 'United States', 'United Kingdom', 'Singapore', 'UAE'];
const backupDevice = registerPlugin<{
  saveBackup(options: { filename: string; content: string }): Promise<void>;
}>('WalletDevice');
const TIMEZONE_OPTIONS = [
  { value: 'Asia/Kolkata', label: 'Asia/Kolkata (IST, UTC+5:30)' },
  { value: 'UTC', label: 'UTC' },
  { value: 'Asia/Singapore', label: 'Asia/Singapore (SGT)' },
  { value: 'Asia/Dubai', label: 'Asia/Dubai (GST)' },
  { value: 'Europe/London', label: 'Europe/London (GMT/BST)' },
  { value: 'America/New_York', label: 'America/New_York (EST/EDT)' },
];

function summarizeBrowser(ua: string): string {
  if (!ua) return 'Web Session';
  if (ua.includes('Edg/')) return 'Microsoft Edge';
  if (ua.includes('Chrome/')) return 'Google Chrome';
  if (ua.includes('Firefox/')) return 'Mozilla Firefox';
  if (ua.includes('Safari/') && !ua.includes('Chrome/')) return 'Apple Safari';
  return 'Web Browser';
}

export const ProfileView: React.FC<ProfileViewProps> = ({
  user,
  dashboard,
  accounts,
  transactions,
  hideBalances,
  onUserUpdated,
  onNavigate,
  onLoggedOut,
  onRefresh,
}) => {
  const [fullName, setFullName] = useState(user.name);
  const [country, setCountry] = useState(user.preferences.country || 'India');
  const [timezone, setTimezone] = useState(user.preferences.timezone || 'Asia/Kolkata');
  const [dateFormat, setDateFormat] = useState<'DD/MM/YYYY' | 'YYYY-MM-DD'>(
    user.preferences.dateFormat
  );
  const [incomeTargetInr, setIncomeTargetInr] = useState(
    user.preferences.monthlyIncomeTargetPaise > 0
      ? String(Math.round(user.preferences.monthlyIncomeTargetPaise / 100))
      : ''
  );

  const [avatarFailed, setAvatarFailed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [demoBusy, setDemoBusy] = useState(false);
  const [syncBusy, setSyncBusy] = useState(false);
  const [backupBusy, setBackupBusy] = useState(false);
  const [restoreBusy, setRestoreBusy] = useState(false);
  const [restoreSummary, setRestoreSummary] = useState<WorkspaceRestoreSummary | null>(null);
  const [pendingBackup, setPendingBackup] = useState<WorkspaceBackupBundle | null>(null);
  const [restorePreferences, setRestorePreferences] = useState(false);
  const [showBackupOptions, setShowBackupOptions] = useState(false);
  const [backupPassword, setBackupPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [encryptedBackup, setEncryptedBackup] = useState<EncryptedBackup | null>(null);
  const [unlockPassword, setUnlockPassword] = useState('');
  const [cryptoError, setCryptoError] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [loginHistory, setLoginHistory] = useState<FirestoreLoginHistoryItem[]>([]);
  const [showLogins, setShowLogins] = useState(false);
  const restoreInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setFullName(user.name);
    setCountry(user.preferences.country || 'India');
    setTimezone(user.preferences.timezone || 'Asia/Kolkata');
    setDateFormat(user.preferences.dateFormat);
    setIncomeTargetInr(
      user.preferences.monthlyIncomeTargetPaise > 0
        ? String(Math.round(user.preferences.monthlyIncomeTargetPaise / 100))
        : ''
    );
    setAvatarFailed(false);
  }, [user]);

  useEffect(() => {
    let active = true;
    if (!auth.currentUser) return;
    void fetchRecentLoginHistoryFromFirestore()
      .then((items) => {
        if (active) setLoginHistory(items);
      })
      .catch(() => {
        // Ignore silent history fetch failures
      });
    return () => {
      active = false;
    };
  }, [user.id]);

  const initials = useMemo(() => {
    const parts = user.name.trim().split(/\s+/).filter(Boolean);
    if (parts.length === 0) return 'U';
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
  }, [user.name]);

  const hasDemoData = useMemo(
    () =>
      accounts.some((a) => a.id.startsWith(DEMO_ID_PREFIX)) ||
      transactions.some((t) => t.id.startsWith(DEMO_ID_PREFIX)),
    [accounts, transactions]
  );

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setStatusMsg(null);
    const trimmedName = fullName.trim();
    if (trimmedName.length < 2) {
      setErrorMsg('Full name must be at least 2 characters.');
      return;
    }

    setSaving(true);
    try {
      const targetPaise = Math.max(0, Math.round((Number(incomeTargetInr) || 0) * 100));
      const res = await api.updateMe({
        name: trimmedName,
        preferences: {
          country,
          timezone,
          dateFormat,
          monthlyIncomeTargetPaise: targetPaise,
        },
      });
      onUserUpdated(res.user);
      setStatusMsg('Profile updated.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to save profile.');
    } finally {
      setSaving(false);
    }
  };

  const handleQuickPrefToggle = async (patch: Partial<UserProfile['preferences']>) => {
    setErrorMsg(null);
    try {
      const res = await api.updateMe({ preferences: patch });
      onUserUpdated(res.user);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to update preference.');
    }
  };

  const handleLoadDemo = async () => {
    setErrorMsg(null);
    setStatusMsg(null);
    setDemoBusy(true);
    try {
      const res = await api.loadDemoData();
      onUserUpdated(res.user);
      setStatusMsg(res.message);
      await onRefresh?.();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to load demo data.');
    } finally {
      setDemoBusy(false);
    }
  };

  const handleClearDemo = async () => {
    setErrorMsg(null);
    setStatusMsg(null);
    setDemoBusy(true);
    try {
      const res = await api.clearDemoData();
      onUserUpdated(res.user);
      setStatusMsg(res.message);
      await onRefresh?.();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to remove demo data.');
    } finally {
      setDemoBusy(false);
    }
  };

  const handleRefreshFromDb = async () => {
    setErrorMsg(null);
    setStatusMsg(null);
    setSyncBusy(true);
    try {
      api.refreshCloudCache();
      const meRes = await api.getMe();
      onUserUpdated(meRes.user);
      await onRefresh?.();
      setStatusMsg('Data synced from database.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to refresh data.');
    } finally {
      setSyncBusy(false);
    }
  };

  const handleDownloadBackup = async (password?: string) => {
    setErrorMsg(null);
    setStatusMsg(null);
    setBackupBusy(true);
    try {
      const bundle = await api.exportBackup();
      const plainText = JSON.stringify(bundle);
      if (new Blob([plainText]).size > MAX_BACKUP_BYTES) {
        throw new Error('This wallet exceeds the 20 MB backup limit.');
      }
      const jsonText = password ? JSON.stringify(await encryptBackup(plainText, password)) : plainText;
      const blob = new Blob([jsonText], { type: 'application/json;charset=utf-8' });
      const filename = `sms-finance-wallet-backup-${new Date().toISOString().slice(0, 10)}${password ? '-encrypted' : ''}.json`;
      if (Capacitor.getPlatform() === 'android') {
        await backupDevice.saveBackup({ filename, content: jsonText });
        setStatusMsg('Backup saved to your selected location.');
        setShowBackupOptions(false);
        return;
      }
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      setStatusMsg(
        `Backup downloaded (${bundle.accounts.length} accounts, ${bundle.transactions.length} transactions).`
      );
      setShowBackupOptions(false);
    } catch (err) {
      if (typeof err === 'object' && err !== null && 'code' in err && err.code === 'CANCELLED') return;
      setErrorMsg(err instanceof Error ? err.message : 'Unable to export backup.');
    } finally {
      setBackupPassword('');
      setConfirmPassword('');
      setBackupBusy(false);
    }
  };

  const handleEncryptedExport = (e: React.FormEvent) => {
    e.preventDefault();
    setCryptoError(null);
    if (backupPassword.length < 12) {
      setCryptoError('Use at least 12 characters.');
      return;
    }
    if (backupPassword !== confirmPassword) {
      setCryptoError('Passwords do not match.');
      return;
    }
    void handleDownloadBackup(backupPassword);
  };

  const handleRestoreBackupFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setErrorMsg(null);
    setStatusMsg(null);
    setRestoreSummary(null);
    setPendingBackup(null);
    setEncryptedBackup(null);
    setShowBackupOptions(false);
    setBackupPassword('');
    setConfirmPassword('');
    setUnlockPassword('');
    setCryptoError(null);
    setRestorePreferences(false);

    if (file.size > MAX_BACKUP_FILE_BYTES) {
      setErrorMsg('Backup file exceeds the 28 MB limit.');
      return;
    }

    setRestoreBusy(true);
    try {
      const rawText = await file.text();
      const parsed: unknown = JSON.parse(rawText);
      if (isEncryptedBackup(parsed)) {
        setEncryptedBackup(parsed);
      } else {
        if (file.size > MAX_BACKUP_BYTES) throw new Error('Unencrypted backups must be 20 MB or smaller.');
        setPendingBackup(sanitizeWorkspaceBackupBundle(parsed, user.id));
      }
    } catch (err) {
      setErrorMsg(err instanceof SyntaxError ? 'This file is not valid JSON.' : err instanceof Error ? err.message : 'Unable to read backup file.');
    } finally {
      setRestoreBusy(false);
    }
  };

  const handleUnlockBackup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!encryptedBackup || restoreBusy) return;
    setCryptoError(null);
    setRestoreBusy(true);
    try {
      const parsed = await decryptBackup(encryptedBackup, unlockPassword);
      setPendingBackup(sanitizeWorkspaceBackupBundle(parsed, user.id));
      setEncryptedBackup(null);
    } catch (err) {
      setCryptoError(err instanceof Error ? err.message : 'Unable to unlock backup.');
    } finally {
      setUnlockPassword('');
      setRestoreBusy(false);
    }
  };

  const handleConfirmRestore = async () => {
    if (!pendingBackup || restoreBusy) return;
    setErrorMsg(null);
    setStatusMsg(null);
    setRestoreBusy(true);
    try {
      const summary = await api.restoreBackup(pendingBackup, restorePreferences);
      setRestoreSummary(summary);
      setPendingBackup(null);
      api.refreshCloudCache();
      const meRes = await api.getMe();
      onUserUpdated(meRes.user);
      await onRefresh?.();
      setStatusMsg(summary.message);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to restore backup file.');
    } finally {
      setRestoreBusy(false);
    }
  };

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      {/* Status Feedback */}
      {statusMsg && (
        <div className="flex items-center gap-2 rounded-[10px] border border-[#12805C]/30 bg-[#12805C]/10 px-4 py-3 text-sm text-[#12805C] dark:border-[#35D399]/30 dark:bg-[#35D399]/10 dark:text-[#35D399]">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{statusMsg}</span>
        </div>
      )}

      {errorMsg && (
        <div className="rounded-[10px] border border-[#DC2626]/30 bg-[#DC2626]/10 px-4 py-3 text-sm text-[#DC2626] dark:border-[#F87171]/30 dark:bg-[#F87171]/10 dark:text-[#F87171]">
          {errorMsg}
        </div>
      )}

      {/* 1. Clean Identity Header */}
      <section className="fw-card flex flex-wrap items-center justify-between gap-4 p-5 sm:p-6">
        <div className="flex min-w-0 items-center gap-4">
          <div className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-2xl border border-[#E2E8F0] bg-[#EEF2F9] text-lg font-semibold text-[#0B1F4D] dark:border-[#26364D] dark:bg-[#16243A] dark:text-[#8AB4FF]">
            {user.avatarUrl && !avatarFailed ? (
              <img
                src={user.avatarUrl}
                alt={user.name}
                referrerPolicy="no-referrer"
                onError={() => setAvatarFailed(true)}
                className="h-full w-full object-cover"
              />
            ) : (
              <span className="font-display">{initials}</span>
            )}
          </div>

          <div className="min-w-0">
            <h1 className="font-display truncate text-xl font-semibold text-[#172033] dark:text-[#F3F6FC]">
              {user.name}
            </h1>
            <p className="mt-0.5 truncate text-xs text-[#64748B] dark:text-[#A4B1C4]">
              {user.email} · {user.authProvider === 'google' ? 'Google Account' : 'Email Account'} ·
              Joined {formatShortDate(user.createdAt.slice(0, 10), user.preferences.dateFormat)}
            </p>
          </div>
        </div>

        <div className="flex w-full items-center justify-between gap-4 border-t border-[#E2E8F0] pt-3.5 sm:w-auto sm:justify-end sm:border-t-0 sm:pt-0 dark:border-[#26364D]">
          <div className="text-left sm:text-right">
            <div className="text-[11px] font-medium text-[#64748B] dark:text-[#A4B1C4]">
              Net Worth
            </div>
            <div className="font-mono-num text-lg font-bold text-[#172033] dark:text-[#F3F6FC]">
              <AnimatedInr paise={dashboard.netWorthPaise} hideBalances={hideBalances} />
            </div>
          </div>

          <button
            type="button"
            onClick={onLoggedOut}
            className="fw-btn-secondary inline-flex min-h-[40px] items-center gap-1.5 px-3.5 py-2 text-xs"
          >
            <LogOut className="h-3.5 w-3.5" />
            Sign Out
          </button>
        </div>
      </section>

      {/* 2. Two-Column Core: Personal Info (Left) + Preferences & Backup (Right) */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left: Personal & Regional Details */}
        <form onSubmit={handleSaveProfile} className="fw-card p-5 sm:p-6 lg:col-span-7">
          <h2 className="font-display mb-4 text-base font-semibold text-[#172033] dark:text-[#F3F6FC]">
            Personal Details
          </h2>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-[#64748B] dark:text-[#A4B1C4]">
                Full Name
              </label>
              <input
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="fw-input w-full px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-[#64748B] dark:text-[#A4B1C4]">
                Email Address
              </label>
              <input
                type="email"
                disabled
                value={user.email}
                className="w-full cursor-not-allowed rounded-[10px] border border-[#E2E8F0] bg-[#EEF2F9] px-3 py-2 text-sm text-[#64748B] dark:border-[#26364D] dark:bg-[#08111F] dark:text-[#A4B1C4]"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-[#64748B] dark:text-[#A4B1C4]">
                Country
              </label>
              <select
                value={country}
                onChange={(e) => setCountry(e.target.value)}
                className="fw-input w-full px-3 py-2 text-sm"
              >
                {COUNTRY_OPTIONS.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-[#64748B] dark:text-[#A4B1C4]">
                Timezone
              </label>
              <select
                value={timezone}
                onChange={(e) => setTimezone(e.target.value)}
                className="fw-input w-full px-3 py-2 text-sm"
              >
                {TIMEZONE_OPTIONS.map((tz) => (
                  <option key={tz.value} value={tz.value}>
                    {tz.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-[#64748B] dark:text-[#A4B1C4]">
                Date Format
              </label>
              <select
                value={dateFormat}
                onChange={(e) => setDateFormat(e.target.value as 'DD/MM/YYYY' | 'YYYY-MM-DD')}
                className="fw-input w-full px-3 py-2 text-sm"
              >
                <option value="DD/MM/YYYY">DD/MM/YYYY (India)</option>
                <option value="YYYY-MM-DD">YYYY-MM-DD (ISO)</option>
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-[#64748B] dark:text-[#A4B1C4]">
                Monthly Income Target (₹)
              </label>
              <input
                type="number"
                min="0"
                step="1"
                value={incomeTargetInr}
                onChange={(e) => setIncomeTargetInr(e.target.value)}
                placeholder="Optional"
                className="fw-input font-mono-num w-full px-3 py-2 text-sm"
              />
            </div>
          </div>

          <div className="mt-5 flex items-center justify-between border-t border-[#E2E8F0] pt-4 dark:border-[#26364D]">
            <span className="text-xs text-[#64748B] dark:text-[#A4B1C4]">
              Currency: {user.preferences.currency}
            </span>
            <button
              type="submit"
              disabled={saving}
              className="fw-btn-primary px-4 py-2 text-xs disabled:opacity-50"
            >
              {saving ? 'Saving...' : 'Save Changes'}
            </button>
          </div>
        </form>

        {/* Right: Preferences & Data Backup */}
        <div className="space-y-6 lg:col-span-5">
          {/* Preferences */}
          <section className="fw-card p-5 sm:p-6">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="font-display text-base font-semibold text-[#172033] dark:text-[#F3F6FC]">
                Preferences
              </h2>
              <button
                type="button"
                onClick={() => onNavigate('settings')}
                className="inline-flex items-center gap-1 text-xs font-medium text-[#2563EB] hover:underline dark:text-[#5B91FF]"
              >
                More settings <ArrowRight className="h-3 w-3" />
              </button>
            </div>

            <div className="space-y-4 text-sm">
              <div className="space-y-1.5">
                <span className="block text-xs font-medium text-[#64748B] dark:text-[#A4B1C4]">
                  Theme
                </span>
                <ThemeSwitcher
                  value={user.preferences.theme}
                  onChange={(theme) => handleQuickPrefToggle({ theme })}
                />
              </div>

              <label className="flex cursor-pointer items-center justify-between gap-3 border-t border-[#E2E8F0] pt-3 dark:border-[#26364D]">
                <span className="text-xs font-medium text-[#172033] dark:text-[#F3F6FC]">
                  Mask ₹ Balances
                </span>
                <input
                  type="checkbox"
                  checked={user.preferences.privacyHideBalances}
                  onChange={(e) =>
                    handleQuickPrefToggle({ privacyHideBalances: e.target.checked })
                  }
                  className="h-4 w-4 accent-[#0B1F4D] dark:accent-[#8AB4FF]"
                />
              </label>

              <label className="flex cursor-pointer items-center justify-between gap-3 border-t border-[#E2E8F0] pt-3 dark:border-[#26364D]">
                <span className="text-xs font-medium text-[#172033] dark:text-[#F3F6FC]">
                  SMS Detection Consent
                </span>
                <input
                  type="checkbox"
                  checked={user.preferences.smsDetectionConsent}
                  onChange={(e) =>
                    handleQuickPrefToggle({ smsDetectionConsent: e.target.checked })
                  }
                  className="h-4 w-4 accent-[#0B1F4D] dark:accent-[#8AB4FF]"
                />
              </label>
            </div>
          </section>

          {/* Data, Backup & Activity */}
          <section className="fw-card p-5 sm:p-6">
            <h2 className="font-display mb-3 text-base font-semibold text-[#172033] dark:text-[#F3F6FC]">
              Data &amp; Backup
            </h2>
            <p className="mb-3 text-xs text-[#64748B] dark:text-[#A4B1C4]">
              Protect your financial data with a password when saving a recovery copy.
            </p>

            <input
              ref={restoreInputRef}
              type="file"
              accept="application/json,.json"
              onChange={(e) => void handleRestoreBackupFile(e)}
              className="hidden"
            />

            <div className="divide-y divide-[#E2E8F0] text-xs dark:divide-[#26364D]">
              <button
                type="button"
                onClick={() => void handleRefreshFromDb()}
                disabled={syncBusy}
                className="flex w-full items-center justify-between py-2.5 text-left text-[#172033] hover:text-[#2563EB] disabled:opacity-50 dark:text-[#F3F6FC] dark:hover:text-[#5B91FF]"
              >
                <span className="inline-flex items-center gap-2 font-medium">
                  <RefreshCw className={`h-3.5 w-3.5 ${syncBusy ? 'animate-spin' : ''}`} />
                  {syncBusy ? 'Syncing...' : 'Sync Live Data'}
                </span>
                <span className="text-[#64748B] dark:text-[#A4B1C4]">Cloud DB</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setShowBackupOptions(true);
                  setEncryptedBackup(null);
                  setUnlockPassword('');
                  setPendingBackup(null);
                  setCryptoError(null);
                  setErrorMsg(null);
                }}
                disabled={backupBusy}
                className="flex w-full items-center justify-between py-2.5 text-left text-[#172033] hover:text-[#2563EB] disabled:opacity-50 dark:text-[#F3F6FC] dark:hover:text-[#5B91FF]"
              >
                <span className="inline-flex items-center gap-2 font-medium">
                  <Download className="h-3.5 w-3.5" />
                  {backupBusy ? 'Preparing...' : 'Create Backup'}
                </span>
                <span className="text-[#64748B] dark:text-[#A4B1C4]">Export</span>
              </button>

              <button
                type="button"
                onClick={() => restoreInputRef.current?.click()}
                disabled={restoreBusy}
                className="flex w-full items-center justify-between py-2.5 text-left text-[#172033] hover:text-[#2563EB] disabled:opacity-50 dark:text-[#F3F6FC] dark:hover:text-[#5B91FF]"
              >
                <span className="inline-flex items-center gap-2 font-medium">
                  <Upload className="h-3.5 w-3.5" />
                  {restoreBusy ? 'Restoring...' : 'Restore from Backup'}
                </span>
                <span className="text-[#64748B] dark:text-[#A4B1C4]">Import JSON</span>
              </button>

              <button
                type="button"
                onClick={hasDemoData ? handleClearDemo : handleLoadDemo}
                disabled={demoBusy}
                className="flex w-full items-center justify-between py-2.5 text-left text-[#172033] hover:text-[#2563EB] disabled:opacity-50 dark:text-[#F3F6FC] dark:hover:text-[#5B91FF]"
              >
                <span className="inline-flex items-center gap-2 font-medium">
                  {hasDemoData ? (
                    <RotateCcw className="h-3.5 w-3.5" />
                  ) : (
                    <Database className="h-3.5 w-3.5" />
                  )}
                  {demoBusy
                    ? 'Updating...'
                    : hasDemoData
                      ? 'Remove Sample Demo Data'
                      : 'Load Sample Demo Data'}
                </span>
                <span className="text-[#64748B] dark:text-[#A4B1C4]">
                  {hasDemoData ? 'Active' : 'Testing'}
                </span>
              </button>

              {loginHistory.length > 0 && (
                <div className="pt-2.5">
                  <button
                    type="button"
                    onClick={() => setShowLogins((v) => !v)}
                    className="flex w-full items-center justify-between text-left text-[#64748B] hover:text-[#172033] dark:text-[#A4B1C4] dark:hover:text-[#F3F6FC]"
                  >
                    <span className="font-medium">Recent Sign-In Activity</span>
                    {showLogins ? (
                      <ChevronUp className="h-3.5 w-3.5" />
                    ) : (
                      <ChevronDown className="h-3.5 w-3.5" />
                    )}
                  </button>

                  {showLogins && (
                    <div className="mt-2 space-y-1.5 border-t border-[#E2E8F0] pt-2 dark:border-[#26364D]">
                      {loginHistory.slice(0, 4).map((item) => (
                        <div
                          key={item.id}
                          className="flex items-center justify-between gap-2 text-[11px] text-[#64748B] dark:text-[#A4B1C4]"
                        >
                          <span className="truncate">
                            {item.provider === 'google' ? 'Google' : 'Password'} ·{' '}
                            {summarizeBrowser(item.userAgent)}
                          </span>
                          <span className="font-mono-num shrink-0">
                            {item.loggedInAt
                              ? new Date(item.loggedInAt).toLocaleDateString('en-IN')
                              : 'Active'}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>

            {showBackupOptions && (
              <form onSubmit={handleEncryptedExport} className="mt-3 space-y-3 rounded-xl border border-[#CBD5E1] p-3 text-xs dark:border-[#26364D]">
                <h3 className="text-sm font-semibold">Password-protected backup</h3>
                <p>Use at least 12 characters. Keep the password safe. It cannot be recovered.</p>
                <label className="block space-y-1">
                  <span>Backup password</span>
                  <input type="password" autoComplete="new-password" maxLength={256} required value={backupPassword}
                    onChange={e => setBackupPassword(e.target.value)} className="w-full rounded-lg border bg-transparent px-3 py-2" />
                </label>
                <label className="block space-y-1">
                  <span>Confirm password</span>
                  <input type="password" autoComplete="new-password" maxLength={256} required value={confirmPassword}
                    onChange={e => setConfirmPassword(e.target.value)} className="w-full rounded-lg border bg-transparent px-3 py-2" />
                </label>
                {cryptoError && <p role="alert" className="text-red-600 dark:text-red-400">{cryptoError}</p>}
                <div className="flex flex-wrap gap-2">
                  <button type="submit" disabled={backupBusy} className="rounded-lg bg-[#0B1F4D] px-3 py-2 font-semibold text-white disabled:opacity-50">
                    {backupBusy ? 'Saving...' : 'Save encrypted backup'}
                  </button>
                  <button type="button" disabled={backupBusy} onClick={() => {
                    setShowBackupOptions(false); setBackupPassword(''); setConfirmPassword(''); setCryptoError(null);
                  }} className="rounded-lg border px-3 py-2">Cancel</button>
                </div>
                <button type="button" disabled={backupBusy} onClick={() => void handleDownloadBackup()}
                  className="underline text-[#64748B] dark:text-[#A4B1C4]">Save unencrypted JSON instead</button>
                <p>Unencrypted files can be read by anyone who has a copy.</p>
              </form>
            )}

            {encryptedBackup && (
              <form onSubmit={e => void handleUnlockBackup(e)} className="mt-3 space-y-3 rounded-xl border border-[#CBD5E1] p-3 text-xs dark:border-[#26364D]">
                <h3 className="text-sm font-semibold">Unlock backup</h3>
                <label className="block space-y-1">
                  <span>Backup password</span>
                  <input type="password" autoComplete="current-password" maxLength={256} required value={unlockPassword}
                    onChange={e => setUnlockPassword(e.target.value)} className="w-full rounded-lg border bg-transparent px-3 py-2" />
                </label>
                {cryptoError && <p role="alert" className="text-red-600 dark:text-red-400">{cryptoError}</p>}
                <div className="flex gap-2">
                  <button type="submit" disabled={restoreBusy} className="rounded-lg bg-[#0B1F4D] px-3 py-2 font-semibold text-white disabled:opacity-50">
                    {restoreBusy ? 'Unlocking...' : 'Unlock and review'}
                  </button>
                  <button type="button" disabled={restoreBusy} onClick={() => {
                    setEncryptedBackup(null); setUnlockPassword(''); setCryptoError(null);
                  }} className="rounded-lg border px-3 py-2">Cancel</button>
                </div>
              </form>
            )}

            {pendingBackup && (
              <div className="mt-3 space-y-3 rounded-xl border border-[#CBD5E1] p-3 text-xs dark:border-[#26364D]">
                <h3 className="text-sm font-semibold">Review backup</h3>
                <p>Backup version {pendingBackup.schemaVersion} · {formatShortDate(pendingBackup.exportedAt.slice(0, 10))}</p>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                  {[
                    ['Accounts', pendingBackup.accounts.length],
                    ['Categories', pendingBackup.categories.length],
                    ['Transactions', pendingBackup.transactions.length],
                    ['Recycle bin', pendingBackup.recycled?.length ?? 0],
                    ['Budgets', pendingBackup.budgets.length],
                    ['Goals', pendingBackup.goals.length],
                    ['Recurring payments', pendingBackup.recurringPayments.length],
                    ['Saved scenarios', pendingBackup.scenarios?.length ?? 0],
                    ['Loans', pendingBackup.loans?.length ?? 0],
                  ].map(([label, count]) => (
                    <div key={label} className="rounded-lg bg-black/5 px-2 py-2 dark:bg-white/5">
                      <span className="block font-semibold">{count}</span>{label}
                    </div>
                  ))}
                </div>
                <p>Existing records with matching IDs are kept. Only missing records are added.</p>
                {pendingBackup.schemaVersion === 1 && <p>This older backup does not include the recycle bin or saved scenarios.</p>}
                <label className="flex items-start gap-2">
                  <input type="checkbox" checked={restorePreferences} onChange={e => setRestorePreferences(e.target.checked)} />
                  Restore display, region and income preferences
                </label>
                <p>Keep this JSON file private. It contains financial information.</p>
                <div className="flex gap-3">
                  <button type="button" disabled={restoreBusy} onClick={() => void handleConfirmRestore()} className="rounded-lg bg-[#0B1F4D] px-3 py-2 font-semibold text-white disabled:opacity-50">
                    {restoreBusy ? 'Restoring...' : 'Confirm restore'}
                  </button>
                  <button type="button" disabled={restoreBusy} onClick={() => setPendingBackup(null)} className="rounded-lg border px-3 py-2">Cancel</button>
                </div>
              </div>
            )}

            {restoreSummary && (
              <p className="mt-3 border-t border-[#E2E8F0] pt-2.5 text-[11px] text-[#64748B] dark:border-[#26364D] dark:text-[#A4B1C4]">
                Restored +{restoreSummary.restoredAccounts} accounts, +
                {restoreSummary.restoredTransactions} transactions, +{restoreSummary.restoredBudgets}{' '}
                budgets, +{restoreSummary.restoredGoals} goals.
              </p>
            )}
          </section>
        </div>
      </div>
    </div>
  );
};
