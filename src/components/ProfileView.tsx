import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Capacitor, registerPlugin } from '@capacitor/core';
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Download,
  LogOut,
  RefreshCw,
  Upload,
  ChevronRight,
  Cloud,
  Pencil,
  ShieldCheck,
  SlidersHorizontal,
  History,
  UserRound,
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
import { cloudSnapshotsEnabled, createCloudSnapshot, listCloudSnapshots, readCloudSnapshot, setCloudSnapshotsEnabled } from '../lib/cloudSnapshots';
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
import { ThemeSwitcher } from './ThemeSwitcher.tsx';
import { ProfileDialog } from './ProfileDialog.tsx';
import { UpdateSettings } from './UpdateSettings';
import { PersonalizationSettings } from './PersonalizationSettings';
import { ProfilePhotoEditor } from './ProfilePhotoEditor';
import { ProfileEmailEditor } from './ProfileEmailEditor';
import { SwipeToSave } from './SwipeToSave';
import { validDateOfBirth } from '../../shared/profileDetails';
import type { WalletPersonalization } from '../../shared/personalization';

interface ProfileViewProps {
  user: UserProfile;
  personalization: WalletPersonalization;
  onPersonalizationChange: (value: WalletPersonalization) => boolean;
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

function ProfileAction({ icon: Icon, title, description, onClick, disabled = false }: {
  icon: typeof Download; title: string; description: string; onClick: () => void; disabled?: boolean;
}) {
  return <button type="button" disabled={disabled} onClick={onClick}
    className="flex min-h-16 w-full items-center gap-3 rounded-lg py-2 text-left hover:bg-slate-400/10 disabled:opacity-50">
    <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-[var(--fw-secondary-soft)] text-[var(--fw-secondary)]"><Icon size={19} /></span>
    <span className="min-w-0 flex-1"><span className="block text-sm font-semibold">{title}</span><span className="block text-xs text-[var(--fw-text-muted)]">{description}</span></span>
    <ChevronRight size={17} className="shrink-0 text-[var(--fw-text-muted)]" />
  </button>;
}

function ProfileSelect({ label, value, onChange, children }: {
  label: string; value: string; onChange: (value: string) => void; children: React.ReactNode;
}) {
  return <label className="block text-sm font-medium">{label}
    <span className="relative mt-1.5 block">
      <select value={value} onChange={e => onChange(e.target.value)}
        className="fw-input block w-full appearance-none px-3 py-2.5 pr-10 text-sm">{children}</select>
      <ChevronDown size={16} aria-hidden className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-[var(--fw-text-muted)]"/>
    </span>
  </label>;
}

export const ProfileView: React.FC<ProfileViewProps> = ({
  user,
  personalization,
  onPersonalizationChange,
  accounts,
  transactions,
  onUserUpdated,
  onNavigate,
  onLoggedOut,
  onRefresh,
}) => {
  const [fullName, setFullName] = useState(user.name);
  const [dateOfBirth, setDateOfBirth] = useState(user.dateOfBirth || '');
  const [emailPending, setEmailPending] = useState(false);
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
  const [editing, setEditing] = useState(false);
  const [prefBusy, setPrefBusy] = useState(false);
  const [demoBusy, setDemoBusy] = useState(false);
  const [syncBusy, setSyncBusy] = useState(false);
  const [backupBusy, setBackupBusy] = useState(false);
  const [restoreBusy, setRestoreBusy] = useState(false);
  const [restoreSummary, setRestoreSummary] = useState<WorkspaceRestoreSummary | null>(null);
  const [pendingBackup, setPendingBackup] = useState<WorkspaceBackupBundle | null>(null);
  const [restorePreferences, setRestorePreferences] = useState(false);
  const [showBackupOptions, setShowBackupOptions] = useState(false);
  const [snapshotsEnabled, setSnapshotsEnabled] = useState(() => cloudSnapshotsEnabled(user.id));
  const [snapshotList, setSnapshotList] = useState<Array<{ id: string; updatedAt: string }> | null>(null);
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
  const profileFormRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (editing) return;
    setFullName(user.name);
    setDateOfBirth(user.dateOfBirth || '');
    setCountry(user.preferences.country || 'India');
    setTimezone(user.preferences.timezone || 'Asia/Kolkata');
    setDateFormat(user.preferences.dateFormat);
    setIncomeTargetInr(
      user.preferences.monthlyIncomeTargetPaise > 0
        ? String(Math.round(user.preferences.monthlyIncomeTargetPaise / 100))
        : ''
    );
    setAvatarFailed(false);
  }, [user, editing]);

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
    if (emailPending) {
      setErrorMsg('Send the email verification first, or restore your current email address.');
      return;
    }
    const trimmedName = fullName.trim();
    if (trimmedName.length < 2) {
      setErrorMsg('Full name must be at least 2 characters.');
      return;
    }
    if (!validDateOfBirth(dateOfBirth)) {
      setErrorMsg('Enter a valid date of birth between 1900 and today.');
      return;
    }

    setSaving(true);
    try {
      const targetPaise = Math.max(0, Math.round((Number(incomeTargetInr) || 0) * 100));
      const res = await api.updateMe({
        name: trimmedName,
        dateOfBirth,
        preferences: {
          country,
          timezone,
          dateFormat,
          monthlyIncomeTargetPaise: targetPaise,
        },
      });
      onUserUpdated(user.isDemo ? { ...res.user, dateOfBirth, avatarUrl: user.avatarUrl, hasCustomAvatar: user.hasCustomAvatar } : res.user);
      setEditing(false);
      setStatusMsg('Profile updated.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to save profile.');
    } finally {
      setSaving(false);
    }
  };

  const handleQuickPrefToggle = async (patch: Partial<UserProfile['preferences']>) => {
    setErrorMsg(null);
    setStatusMsg(null);
    setPrefBusy(true);
    try {
      const res = await api.updateMe({ preferences: patch });
      onUserUpdated(res.user);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to update preference.');
    } finally { setPrefBusy(false); }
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

  const handleVerifyCloudData = async () => {
    setErrorMsg(null);
    setStatusMsg(null);
    setSyncBusy(true);
    try {
      const result = await api.verifyCloudData();
      setStatusMsg(`Cloud verified. ${result.documents} wallet documents are readable from the server.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to verify cloud data.');
    } finally {
      setSyncBusy(false);
    }
  };

  const toggleCloudSnapshots = async (enabled: boolean) => {
    setErrorMsg(null); setStatusMsg(null); setSyncBusy(true);
    try {
      if (enabled) await createCloudSnapshot();
      setCloudSnapshotsEnabled(user.id, enabled);
      setSnapshotsEnabled(enabled);
      setStatusMsg(enabled ? 'Daily snapshots enabled while the app is open.' : 'Automatic snapshots turned off. Existing snapshots remain available.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to enable cloud snapshots.');
    } finally { setSyncBusy(false); }
  };

  const openCloudSnapshots = async () => {
    setErrorMsg(null); setStatusMsg(null); setSyncBusy(true);
    try { setSnapshotList(await listCloudSnapshots()); }
    catch (err) { setErrorMsg(err instanceof Error ? err.message : 'Unable to load cloud snapshots.'); }
    finally { setSyncBusy(false); }
  };

  const reviewCloudSnapshot = async (id: string) => {
    setRestoreBusy(true); setErrorMsg(null);
    try {
      const bundle = await readCloudSnapshot(id);
      setRestorePreferences(false); setSnapshotList(null); setPendingBackup(bundle);
    } catch (err) { setErrorMsg(err instanceof Error ? err.message : 'Unable to read cloud snapshot.'); }
    finally { setRestoreBusy(false); }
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

  const openEdit = () => {
    setEmailPending(false);
    setFullName(user.name);
    setDateOfBirth(user.dateOfBirth || '');
    setCountry(user.preferences.country || 'India');
    setTimezone(user.preferences.timezone || 'Asia/Kolkata');
    setDateFormat(user.preferences.dateFormat);
    setIncomeTargetInr(user.preferences.monthlyIncomeTargetPaise > 0 ? String(user.preferences.monthlyIncomeTargetPaise / 100) : '');
    setErrorMsg(null);
    setEditing(true);
  };
  const openExport = () => {
    setEncryptedBackup(null); setPendingBackup(null); setCryptoError(null);
    setBackupPassword(''); setConfirmPassword(''); setErrorMsg(null); setShowBackupOptions(true);
  };
  const closeExport = () => {
    setShowBackupOptions(false); setBackupPassword(''); setConfirmPassword(''); setCryptoError(null);
  };
  const closeImport = () => {
    setEncryptedBackup(null); setPendingBackup(null); setUnlockPassword(''); setCryptoError(null); setErrorMsg(null);
  };
  const fieldClass = 'fw-input mt-1.5 w-full px-3 py-2.5 text-sm';
  return <div className="mx-auto max-w-2xl space-y-4 pb-6">
    <header className="mb-5">
      <h1 className="font-display text-2xl font-semibold">Profile</h1>
      <p className="mt-1 text-sm text-[var(--fw-text-muted)]">Manage your account, appearance and wallet data.</p>
    </header>
    {statusMsg && <p role="status" className="rounded-xl bg-emerald-500/10 px-4 py-3 text-sm text-[var(--fw-accent)]"><CheckCircle2 size={16} className="mr-2 inline" />{statusMsg}</p>}
    {errorMsg && <p role="alert" className="rounded-xl bg-red-500/10 px-4 py-3 text-sm text-[var(--fw-expense)]">{errorMsg}</p>}

    <section className="fw-card flex items-center gap-3 p-4 sm:p-5">
      <div className="grid size-14 shrink-0 place-items-center overflow-hidden rounded-2xl bg-[var(--fw-primary-soft)] text-lg font-semibold text-[var(--fw-primary)]">
        {user.avatarUrl && !avatarFailed ? <img src={user.avatarUrl} alt="" referrerPolicy="no-referrer" onError={() => setAvatarFailed(true)} className="size-full object-cover" /> : initials}
      </div>
      <div className="min-w-0 flex-1">
        <h2 className="truncate font-semibold">{user.name}</h2>
        <p className="truncate text-sm text-[var(--fw-text-muted)]">{user.email}</p>
        <p className="mt-0.5 text-xs text-[var(--fw-text-muted)]">{user.authProvider === 'google' ? 'Google account' : 'Email account'}</p>
      </div>
      <button type="button" onClick={openEdit} className="fw-btn-secondary inline-flex min-h-11 shrink-0 items-center gap-1.5 px-3 text-sm"><Pencil size={15} /> Edit</button>
    </section>

    <section className="fw-card space-y-4 p-4 sm:p-5">
      <div className="flex items-center gap-2"><SlidersHorizontal size={18} className="text-[var(--fw-secondary)]" /><h2 className="font-semibold">Appearance</h2></div>
      <div>
        <p className="mb-2 text-sm text-[var(--fw-text-muted)]">Theme</p>
        <ThemeSwitcher value={user.preferences.theme} disabled={prefBusy} onChange={theme => void handleQuickPrefToggle({ theme })} />
      </div>
      <label className="flex min-h-11 cursor-pointer items-center justify-between gap-4 border-t border-slate-400/20 pt-3">
        <span><span className="block text-sm font-medium">Hide balances</span><span className="block text-xs text-[var(--fw-text-muted)]">Mask amounts across the wallet</span></span>
        <input type="checkbox" role="switch" checked={user.preferences.privacyHideBalances} disabled={prefBusy} onChange={e => void handleQuickPrefToggle({ privacyHideBalances: e.target.checked })} className="size-5 accent-[var(--fw-secondary)]" />
      </label>
    </section>

    <PersonalizationSettings value={personalization} onChange={onPersonalizationChange} />

    <section className="fw-card overflow-hidden">
      <div className="px-4 pt-4 sm:px-5 sm:pt-5">
        <h2 className="font-semibold">Your data</h2>
        <p className="mt-1 text-xs text-[var(--fw-text-muted)]">Save a recovery copy or restore an existing backup.</p>
      </div>
      <div className="mt-2 divide-y divide-slate-400/15 px-4 pb-2 sm:px-5">
        <ProfileAction icon={Download} title="Export data" description="Save a JSON backup, with optional encryption" onClick={openExport} disabled={backupBusy} />
        <ProfileAction icon={Upload} title="Import data" description="Review and restore a backup file" onClick={() => restoreInputRef.current?.click()} disabled={restoreBusy} />
        <ProfileAction icon={Cloud} title="Refresh cloud data" description="Reload your wallet from the cloud" onClick={() => void handleRefreshFromDb()} disabled={syncBusy} />
        <ProfileAction icon={ShieldCheck} title="Verify cloud data" description="Read wallet records from the server to check access" onClick={() => void handleVerifyCloudData()} disabled={syncBusy} />
        <label className="flex min-h-16 items-center justify-between gap-3 py-2 text-sm">
          <span><strong className="block">Automatic cloud snapshots</strong><span className="block text-xs text-[var(--fw-text-muted)]">Up to 3 daily snapshots while this app is open. Uses Firestore quota.</span></span>
          <input type="checkbox" role="switch" className="size-5 accent-[var(--fw-secondary)]" checked={snapshotsEnabled} disabled={syncBusy} onChange={e => void toggleCloudSnapshots(e.target.checked)} />
        </label>
        <ProfileAction icon={History} title="Recover cloud snapshot" description="Review a saved snapshot before merging" onClick={() => void openCloudSnapshots()} disabled={syncBusy} />
      </div>
      <input ref={restoreInputRef} type="file" accept="application/json,.json" onChange={e => void handleRestoreBackupFile(e)} className="hidden" />
    </section>

    <section className="fw-card overflow-hidden">
      <div className="px-4 pt-4 sm:px-5 sm:pt-5"><h2 className="font-semibold">Account &amp; security</h2></div>
      <div className="px-4 pb-2 sm:px-5">
        <ProfileAction icon={ShieldCheck} title="Privacy & security" description="Privacy controls, account deletion and alerts" onClick={() => onNavigate('settings')} />
        {loginHistory.length > 0 && <div className="border-t border-slate-400/15">
          <button type="button" onClick={() => setShowLogins(v => !v)} aria-expanded={showLogins} className="flex min-h-14 w-full items-center gap-3 py-2 text-left">
            <History size={18} className="text-[var(--fw-text-muted)]" /><span className="flex-1 text-sm font-medium">Recent sign-ins</span>{showLogins ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
          </button>
          {showLogins && <div className="space-y-2 pb-3">
            {loginHistory.slice(0, 5).map(item => <div key={item.id} className="flex justify-between gap-2 text-xs text-[var(--fw-text-muted)]">
              <span>{item.provider === 'google' ? 'Google' : 'Password'} · {summarizeBrowser(item.userAgent)}</span>
              <span>{item.loggedInAt ? new Date(item.loggedInAt).toLocaleDateString('en-IN') : 'Active'}</span>
            </div>)}
          </div>}
        </div>}
      </div>
    </section>
    <details className="fw-card px-4 sm:px-5">
      <summary className="flex min-h-14 cursor-pointer items-center gap-3 text-sm font-medium"><UserRound size={18} /> Sample data</summary>
      <div className="pb-4">
        <p className="mb-3 text-xs text-[var(--fw-text-muted)]">Add or remove sample records for testing.</p>
        <button type="button" disabled={demoBusy} onClick={() => void (hasDemoData ? handleClearDemo() : handleLoadDemo())} className="fw-btn-secondary px-3 py-2 text-sm">
          {hasDemoData ? 'Remove sample data' : 'Load sample data'}
        </button>
      </div>
    </details>
    <UpdateSettings />
    <button type="button" onClick={onLoggedOut} className="fw-btn-secondary flex min-h-11 w-full items-center justify-center gap-2 text-sm"><LogOut size={16} /> Sign out</button>

    {editing && <ProfileDialog title="Edit profile" onClose={() => setEditing(false)} busy={saving} curved>
      <ProfilePhotoEditor user={user} onUpdated={onUserUpdated} />
      <form ref={profileFormRef} onSubmit={handleSaveProfile} className="space-y-3">
        <label className="block text-sm font-medium">Full name<input required value={fullName} onChange={e => setFullName(e.target.value)} className={fieldClass} /></label>
        <label className="block text-sm font-medium">Date of birth (optional)<input type="date" min="1900-01-01" max={new Date().toISOString().slice(0, 10)}
          value={dateOfBirth} onChange={e => setDateOfBirth(e.target.value)} className={fieldClass}/></label>
        <ProfileEmailEditor key={user.email} user={user} onPendingChange={setEmailPending}/>
        <ProfileSelect label="Country" value={country} onChange={setCountry}>
          {[...new Set([...COUNTRY_OPTIONS, country])].map(c => <option key={c}>{c}</option>)}
        </ProfileSelect>
        <ProfileSelect label="Timezone" value={timezone} onChange={setTimezone}>
          {!TIMEZONE_OPTIONS.some(tz => tz.value === timezone) && <option value={timezone}>{timezone}</option>}
          {TIMEZONE_OPTIONS.map(tz => <option key={tz.value} value={tz.value}>{tz.label}</option>)}
        </ProfileSelect>
        <ProfileSelect label="Date format" value={dateFormat} onChange={value => setDateFormat(value as typeof dateFormat)}>
          <option value="DD/MM/YYYY">DD/MM/YYYY</option><option value="YYYY-MM-DD">YYYY-MM-DD</option>
        </ProfileSelect>
        <label className="block text-sm font-medium">Monthly Income (₹)<input type="number" min="0" step="0.01" placeholder="Optional" value={incomeTargetInr} onChange={e => setIncomeTargetInr(e.target.value)} className={fieldClass} /></label>
        {errorMsg && <p role="alert" className="text-sm text-[var(--fw-expense)]">{errorMsg}</p>}
        <SwipeToSave disabled={saving} onComplete={() => profileFormRef.current?.requestSubmit()}/>
      </form>
    </ProfileDialog>}
    {showBackupOptions && <ProfileDialog title="Export data" onClose={closeExport} busy={backupBusy}>
      <form onSubmit={handleEncryptedExport} className="space-y-4">
        <p className="text-sm text-[var(--fw-text-muted)]">Protect your backup with a password of at least 12 characters. Keep it safe because it cannot be recovered.</p>
        <label className="block text-sm font-medium">Backup password<input type="password" autoComplete="new-password" maxLength={256} required value={backupPassword} onChange={e => setBackupPassword(e.target.value)} className={fieldClass} /></label>
        <label className="block text-sm font-medium">Confirm password<input type="password" autoComplete="new-password" maxLength={256} required value={confirmPassword} onChange={e => setConfirmPassword(e.target.value)} className={fieldClass} /></label>
        {(cryptoError || errorMsg) && <p role="alert" className="text-sm text-[var(--fw-expense)]">{cryptoError || errorMsg}</p>}
        <button type="submit" disabled={backupBusy} className="fw-btn-primary min-h-11 w-full px-4 text-sm">{backupBusy ? 'Saving…' : 'Save encrypted backup'}</button>
        <button type="button" disabled={backupBusy} onClick={() => void handleDownloadBackup()} className="fw-btn-secondary min-h-11 w-full px-4 text-sm">Save unencrypted JSON</button>
        <p className="text-xs text-[var(--fw-text-muted)]">Unencrypted files can be read by anyone who has a copy.</p>
      </form>
    </ProfileDialog>}
    {encryptedBackup && <ProfileDialog title="Unlock backup" onClose={closeImport} busy={restoreBusy}>
      <form onSubmit={e => void handleUnlockBackup(e)} className="space-y-4">
        <label className="block text-sm font-medium">Backup password<input type="password" autoComplete="current-password" maxLength={256} required value={unlockPassword} onChange={e => setUnlockPassword(e.target.value)} className={fieldClass} /></label>
        {cryptoError && <p role="alert" className="text-sm text-[var(--fw-expense)]">{cryptoError}</p>}
        <button type="submit" disabled={restoreBusy} className="fw-btn-primary min-h-11 w-full px-4 text-sm">{restoreBusy ? 'Unlocking…' : 'Unlock and review'}</button>
      </form>
    </ProfileDialog>}
    {snapshotList && <ProfileDialog title="Cloud snapshots" onClose={() => setSnapshotList(null)} busy={restoreBusy}>
      <div className="space-y-3 text-sm">
        {snapshotList.length === 0 && <p>No cloud snapshots yet.</p>}
        {snapshotList.map(snapshot => <button key={snapshot.id} type="button" disabled={restoreBusy} onClick={() => void reviewCloudSnapshot(snapshot.id)} className="fw-btn-secondary block min-h-11 w-full px-3 text-left">Review {new Date(snapshot.updatedAt).toLocaleString()}</button>)}
        {errorMsg && <p role="alert">{errorMsg}</p>}
      </div>
    </ProfileDialog>}
    {pendingBackup && <ProfileDialog title="Review import" onClose={closeImport} busy={restoreBusy}>
      <div className="space-y-4 text-sm">
        <p className="text-[var(--fw-text-muted)]">Backup from {formatShortDate(pendingBackup.exportedAt.slice(0, 10))}. Existing records with matching IDs are kept.</p>
        <div className="grid grid-cols-2 gap-2">
          {[
            ['Accounts', pendingBackup.accounts.length], ['Categories', pendingBackup.categories.length],
            ['Transactions', pendingBackup.transactions.length], ['Recycle bin', pendingBackup.recycled?.length ?? 0],
            ['Budgets', pendingBackup.budgets.length], ['Goals', pendingBackup.goals.length],
            ['Recurring payments', pendingBackup.recurringPayments.length], ['Scenarios', pendingBackup.scenarios?.length ?? 0],
            ['Loans', pendingBackup.loans?.length ?? 0], ['Shared expenses', pendingBackup.walletExtras?.sharedExpenses.length ?? 0],
          ].map(([label, count]) => <div key={label} className="rounded-lg bg-slate-400/10 p-2"><strong className="block">{count}</strong><span className="text-xs">{label}</span></div>)}
        </div>
        {pendingBackup.schemaVersion === 1 && <p className="text-xs">This older backup lacks recycle-bin and scenario data.</p>}
        <label className="flex items-start gap-2 text-xs"><input type="checkbox" checked={restorePreferences} onChange={e => setRestorePreferences(e.target.checked)} /> Restore display, region and income preferences</label>
        {errorMsg && <p role="alert" className="text-[var(--fw-expense)]">{errorMsg}</p>}
        <button type="button" disabled={restoreBusy} onClick={() => void handleConfirmRestore()} className="fw-btn-primary min-h-11 w-full px-4 text-sm">{restoreBusy ? 'Importing…' : 'Confirm import'}</button>
      </div>
    </ProfileDialog>}
  </div>;
};
