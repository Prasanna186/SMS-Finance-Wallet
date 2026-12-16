import { recurringSummary, recurringHistory } from '../../shared/recurring';
import { BillCalendar } from './BillCalendar.tsx';
import { walletDate } from '../../shared/financeEngine';
import React, { useEffect, useState } from 'react';
import {
  Bell,
  CheckCircle2,
  Download,
  FileDown,
  Plus,
  Printer,
  Repeat,
  ShieldAlert,
} from 'lucide-react';
import type {
  AccountRecord,
  CategoryRecord,
  DashboardResponse,
  NotificationItem,
  RecurringPaymentRecord,
  TransactionRecord,
  UserProfile,
} from '../../shared/types.ts';
import { api } from '../lib/api.ts';
import {
  auth,
  fetchRecentLoginHistoryFromFirestore,
  signOutFirebase,
  type FirestoreLoginHistoryItem,
} from '../lib/firebase.ts';
import { formatAccountOptionLabel, formatInrFromPaise, formatShortDate } from '../lib/format.ts';
import { generateMonthlySummaryPdf } from '../lib/pdfExport.ts';
import { ThemeSwitcher } from './ThemeSwitcher.tsx';

interface RecurringReportsSettingsViewProps {
  activeSection: 'recurring' | 'reports' | 'settings';
  user: UserProfile;
  dashboard: DashboardResponse;
  recurringPayments: RecurringPaymentRecord[];
  notifications: NotificationItem[];
  accounts: AccountRecord[];
  categories: CategoryRecord[];
  transactions: TransactionRecord[];
  hideBalances: boolean;
  onUserUpdated: (u: UserProfile) => void;
  onLoggedOut: () => void;
  onRefresh: () => void;
}

export const RecurringReportsSettingsView: React.FC<RecurringReportsSettingsViewProps> = ({
  activeSection,
  user,
  dashboard,
  recurringPayments,
  notifications,
  accounts,
  categories,
  transactions,
  hideBalances,
  onUserUpdated,
  onLoggedOut,
  onRefresh,
}) => {
  const [showAddRec, setShowAddRec] = useState(false);
  const [recName, setRecName] = useState('');
  const [recAmountInr, setRecAmountInr] = useState('499');
  const [recFreq, setRecFreq] = useState<RecurringPaymentRecord['frequency']>('MONTHLY');
  const [recDate, setRecDate] = useState(
    new Date(Date.now() + 5 * 86400000).toISOString().slice(0, 10)
  );
  const [recCatId, setRecCatId] = useState(
    categories.find((c) => c.name === 'Subscriptions')?.id ??
      categories.find((c) => c.kind === 'EXPENSE')?.id ??
      ''
  );
  const [recAccId, setRecAccId] = useState(accounts[0]?.id ?? '');
  const [recEssential, setRecEssential] = useState(false);

  const [reportStart, setReportStart] = useState('');
  const [reportEnd, setReportEnd] = useState('');
  const [reportAccountId, setReportAccountId] = useState('');

  const [profileName, setProfileName] = useState(user.name);
  const [incomeTargetInr, setIncomeTargetInr] = useState(
    String(user.preferences.monthlyIncomeTargetPaise / 100)
  );
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [loginHistory, setLoginHistory] = useState<FirestoreLoginHistoryItem[]>([]);

  useEffect(() => {
    setProfileName(user.name);
    setIncomeTargetInr(String(user.preferences.monthlyIncomeTargetPaise / 100));
  }, [user.name, user.preferences.monthlyIncomeTargetPaise]);

  useEffect(() => {
    const expenseCats = categories.filter((c) => c.kind === 'EXPENSE');
    if (expenseCats.length > 0 && !expenseCats.some((c) => c.id === recCatId)) {
      const preferred = expenseCats.find((c) => c.name === 'Subscriptions') ?? expenseCats[0];
      setRecCatId(preferred.id);
    }
  }, [categories, recCatId]);

  useEffect(() => {
    if (accounts.length > 0 && !accounts.some((a) => a.id === recAccId)) {
      setRecAccId(accounts[0].id);
    } else if (accounts.length === 0 && recAccId) {
      setRecAccId('');
    }
  }, [accounts, recAccId]);

  useEffect(() => {
    let mounted = true;
    if (activeSection !== 'settings' || !auth.currentUser) return;
    void fetchRecentLoginHistoryFromFirestore()
      .then((items) => {
        if (mounted) setLoginHistory(items);
      })
      .catch(() => {
        // Error surfaced cleanly via boundary if needed
      });
    return () => {
      mounted = false;
    };
  }, [activeSection]);


  const handleAddRecurring = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setStatusMsg(null);
    const accountId = recAccId || accounts[0]?.id || '';
    if (!accountId) {
      setError('Add an account in Accounts before scheduling recurring payments.');
      return;
    }
    const amt = Number(recAmountInr);
    if (!Number.isFinite(amt) || amt <= 0) {
      setError('Enter a recurring amount greater than ₹0.');
      return;
    }
    setBusy(true);
    try {
      await api.createRecurring({
        name: recName.trim(),
        merchant: recName.trim(),
        categoryId: recCatId,
        accountId,
        amountInr: amt,
        frequency: recFreq,
        nextDueDate: recDate,
        isEssential: recEssential,
        paymentMethod: 'UPI Mandate',
      });
      setRecName('');
      setShowAddRec(false);
      setStatusMsg('Recurring schedule added.');
      onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to add recurring schedule.');
    } finally {
      setBusy(false);
    }
  };

  const handlePayNow = async (id: string) => {
    setError(null);
    setStatusMsg(null);
    setBusy(true);
    try {
      await api.payRecurringNow(id);
      setStatusMsg('Payment posted to your ledger and next due date advanced.');
      onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to log recurring payment.');
    } finally {
      setBusy(false);
    }
  };

  const handleToggleRec = async (id: string) => {
    setError(null);
    setStatusMsg(null);
    setBusy(true);
    try {
      await api.toggleRecurring(id);
      onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update schedule status.');
    } finally {
      setBusy(false);
    }
  };

  const handleDownloadReport = async () => {
    setError(null);
    setBusy(true);
    try {
      const csv = await api.downloadCsvReport({
        startDate: reportStart || undefined,
        endDate: reportEnd || undefined,
        accountId: reportAccountId || undefined,
      });
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.setAttribute('download', 'sms-finance-wallet-statement.csv');
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to export CSV report.');
    } finally {
      setBusy(false);
    }
  };

  const handleDownloadPdfReport = () => {
    setError(null);
    setStatusMsg(null);
    setBusy(true);
    try {
      const result = generateMonthlySummaryPdf({
        user,
        dashboard,
        accounts,
        categories,
        transactions,
        startDate: reportStart || undefined,
        endDate: reportEnd || undefined,
        accountId: reportAccountId || undefined,
        hideBalances,
      });
      setStatusMsg(
        `Monthly financial summary PDF downloaded (${result.transactionCount} transaction${result.transactionCount === 1 ? '' : 's'}).`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to generate PDF report.');
    } finally {
      setBusy(false);
    }
  };

  const handleUpdatePrefs = async (
    patch: Partial<UserProfile['preferences']>,
    nextName?: string
  ) => {
    setError(null);
    setStatusMsg(null);
    if (nextName !== undefined && nextName.trim().length < 2) {
      setError('Display name must be at least 2 characters.');
      return;
    }
    setBusy(true);
    try {
      const res = await api.updateMe({
        name: nextName?.trim(),
        preferences: patch,
      });
      onUserUpdated(res.user);
      setStatusMsg('Preferences saved.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save settings.');
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteAccount = async () => {
    setError(null);
    setBusy(true);
    try {
      await api.deleteAccount();
      if (auth.currentUser) {
        await signOutFirebase().catch(() => {});
      }
      onLoggedOut();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to delete account.');
    } finally {
      setBusy(false);
    }
  };

  const schedule = recurringSummary(recurringPayments, walletDate());
  const monthlyRecurringTotal = schedule.monthly;
  if (activeSection === 'recurring') {
    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="font-display text-xl font-semibold text-[#172033] dark:text-[#F3F6FC]">
              Subscriptions & Recurring Payments
            </h1>
            <p className="text-sm text-[#64748B] dark:text-[#A4B1C4]">
              Normalized monthly commitment:{' '}
              <span className="font-mono-num font-semibold text-[#172033] dark:text-[#F3F6FC]">
                {formatInrFromPaise(monthlyRecurringTotal, hideBalances)}/mo
              </span>{' '}
              ({formatInrFromPaise(monthlyRecurringTotal * 12, hideBalances)}/year)
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowAddRec(!showAddRec)}
            className="fw-btn-primary inline-flex min-h-[40px] items-center gap-2 px-4 py-2 text-sm"
          >
            <Plus className="h-4 w-4" /> Add Recurring
          </button>
        </div>

        {statusMsg && (
          <div className="flex items-center gap-2 rounded-[10px] border border-[#12805C]/30 bg-[#12805C]/10 px-4 py-3 text-sm text-[#12805C] dark:border-[#35D399]/30 dark:bg-[#35D399]/10 dark:text-[#35D399]">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>{statusMsg}</span>
          </div>
        )}

        {error && (
          <div className="rounded-[10px] border border-[#DC2626]/30 bg-[#DC2626]/10 px-4 py-3 text-sm text-[#DC2626] dark:border-[#F87171]/30 dark:bg-[#F87171]/10 dark:text-[#F87171]">
            {error}
          </div>
        )}

        {showAddRec && (
          <form onSubmit={handleAddRecurring} className="fw-card p-4 sm:p-6">
            <h2 className="font-display mb-4 text-base font-semibold text-[#172033] dark:text-[#F3F6FC]">
              New Recurring Commitment
            </h2>
            {accounts.length === 0 ? (
              <p className="text-xs text-[#64748B] dark:text-[#A4B1C4]">
                Add at least one account in Accounts before scheduling recurring payments.
              </p>
            ) : (
              <>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                  <input
                    type="text"
                    required
                    value={recName}
                    onChange={(e) => setRecName(e.target.value)}
                    placeholder="Name (e.g. Netflix, Home EMI)"
                    className="fw-input px-3 py-2 text-sm"
                  />
                  <input
                    type="number"
                    required
                    value={recAmountInr}
                    onChange={(e) => setRecAmountInr(e.target.value)}
                    placeholder="Amount ₹"
                    className="fw-input font-mono-num px-3 py-2 text-sm"
                  />
                  <select
                    value={recFreq}
                    onChange={(e) => setRecFreq(e.target.value as RecurringPaymentRecord['frequency'])}
                    className="fw-input px-3 py-2 text-sm"
                  >
                    <option value="MONTHLY">Monthly</option>
                    <option value="DAILY">Daily</option>
                    <option value="WEEKLY">Weekly</option>
                    <option value="QUARTERLY">Quarterly</option>
                    <option value="HALF_YEARLY">Half-Yearly</option>
                    <option value="YEARLY">Yearly</option>
                  </select>
                  <select
                    value={recCatId}
                    onChange={(e) => setRecCatId(e.target.value)}
                    className="fw-input px-3 py-2 text-sm"
                  >
                    {categories
                      .filter((c) => c.kind === 'EXPENSE')
                      .map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                  </select>
                  <select
                    value={recAccId || accounts[0]?.id}
                    onChange={(e) => setRecAccId(e.target.value)}
                    className="fw-input px-3 py-2 text-sm"
                  >
                    {accounts.map((a) => (
                      <option key={a.id} value={a.id}>
                        {formatAccountOptionLabel(a)}
                      </option>
                    ))}
                  </select>
                  <input
                    type="date"
                    required
                    value={recDate}
                    onChange={(e) => setRecDate(e.target.value)}
                    className="fw-input px-3 py-2 text-sm"
                  />
                </div>
                <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
                  <label className="inline-flex items-center gap-2 text-xs text-[#172033] dark:text-[#F3F6FC]">
                    <input
                      type="checkbox"
                      checked={recEssential}
                      onChange={(e) => setRecEssential(e.target.checked)}
                      className="h-4 w-4 accent-[#0B1F4D] dark:accent-[#8AB4FF]"
                    />
                    Essential obligation (Rent, Utility, Loan EMI)
                  </label>
                  <button
                    type="submit"
                    disabled={busy}
                    className="fw-btn-primary px-4 py-2 text-xs disabled:opacity-50"
                  >
                    Save Schedule
                  </button>
                </div>
              </>
            )}
          </form>
        )}

        <BillCalendar recurring={recurringPayments} accounts={accounts} today={walletDate()}
          hideBalances={hideBalances} dateFormat={user.preferences.dateFormat} />

        <div className="fw-card">
          <section className="fw-card mb-4 space-y-3 p-4">
            <h2 className="font-semibold">Upcoming bills · next 7 days</h2>
            <p className="text-xs text-slate-500">Includes overdue active schedules. Reminders appear here while using the app.</p>
            {schedule.upcoming.length ? schedule.upcoming.map(r=><div key={r.id} className="flex flex-wrap justify-between gap-2 border-t border-slate-400/20 pt-2 text-sm">
              <span>{r.name} · {schedule.days(r.nextDueDate)<0?'Overdue':schedule.days(r.nextDueDate)===0?'Today':schedule.days(r.nextDueDate)+' days'}</span>
              <strong>{formatInrFromPaise(r.amountPaise,hideBalances)}</strong>
            </div>):<p className="text-sm">No bills due soon.</p>}
          </section>
          {recurringPayments.length === 0 ? (
            <div className="p-8 text-center text-sm text-[#64748B] dark:text-[#A4B1C4]">
              No recurring payments tracked yet.
            </div>
          ) : (
            <div className="divide-y divide-[#E2E8F0] dark:divide-[#26364D]">
              {recurringPayments.map((r) => {
                const catName = categories.find((c) => c.id === r.categoryId)?.name ?? 'Bill';
                const accName = accounts.find((a) => a.id === r.accountId)?.name ?? 'Account';
                const hasPriceHike = r.previousAmountPaise && r.amountPaise > r.previousAmountPaise;
                return (
                  <div
                    key={r.id}
                    className="flex flex-wrap items-center justify-between gap-3 p-4 sm:gap-4 sm:p-5"
                  >
                    <div className="flex items-start gap-3">
                      <Repeat className="mt-0.5 h-4 w-4 text-[#2563EB] dark:text-[#5B91FF]" />
                      <div>
                        <div className="text-sm font-semibold text-[#172033] dark:text-[#F3F6FC]">
                          {r.name}{' '}
                          <span className="font-normal text-[#64748B] dark:text-[#A4B1C4]">
                            · {r.isEssential ? 'Essential' : 'Discretionary'} ·{' '}
                            {r.active ? 'Active' : 'Paused'}
                          </span>
                        </div>
                        <div className="text-xs text-[#64748B] dark:text-[#A4B1C4]">
                          {catName} · {accName} · {r.frequency} · Next due:{' '}
                          <span className="font-mono-num">
                            {formatShortDate(r.nextDueDate, user.preferences.dateFormat)}
                          </span>
                        </div>
                        {hasPriceHike && (
                          <div className="fw-text-warning mt-1 text-xs font-medium">
                            Price hike detected: previously{' '}
                            {formatInrFromPaise(r.previousAmountPaise!, hideBalances)}
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-3 sm:gap-4">
                      <div className="font-mono-num text-right text-sm font-semibold text-[#172033] dark:text-[#F3F6FC]">
                        {formatInrFromPaise(r.amountPaise, hideBalances)}
                      </div>
                      <details className="text-xs">
                        <summary className="cursor-pointer">Payment history</summary>
                        {recurringHistory(r,transactions).length ? recurringHistory(r,transactions).map(t=><p key={t.id} className="py-1">{t.date} · {formatInrFromPaise(t.amountPaise,hideBalances)}</p>):<p className="py-1">No linked payments yet.</p>}
                      </details>
                      <button
                        type="button"
                        disabled={busy || !r.active}
                        onClick={() => handlePayNow(r.id)}
                        className="fw-btn-secondary px-3 py-1.5 text-xs disabled:opacity-50"
                      >
                        Log Payment
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleToggleRec(r.id)}
                        className="text-xs font-medium text-[#64748B] hover:text-[#172033] disabled:opacity-50 dark:text-[#A4B1C4] dark:hover:text-[#F3F6FC]"
                      >
                        {r.active ? 'Pause' : 'Resume'}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    );
  }

  if (activeSection === 'reports') {
    const effectiveStart = reportStart || dashboard.startDate;
    const effectiveEnd = reportEnd || dashboard.endDate;
    const hasCustomFilter = Boolean(reportStart || reportEnd || reportAccountId);
    const filteredTxs = transactions.filter((t) => {
      if (effectiveStart && t.date < effectiveStart) return false;
      if (effectiveEnd && t.date > effectiveEnd) return false;
      if (reportAccountId && t.accountId !== reportAccountId && t.toAccountId !== reportAccountId) {
        return false;
      }
      return true;
    });

    const periodIncomePaise = hasCustomFilter
      ? filteredTxs
          .filter((t) => t.type === 'INCOME' || t.type === 'REFUND')
          .reduce((sum, t) => sum + t.amountPaise, 0)
      : dashboard.periodIncomePaise;

    const periodExpensePaise = hasCustomFilter
      ? filteredTxs
          .filter((t) => t.type === 'EXPENSE')
          .reduce((sum, t) => sum + t.amountPaise, 0)
      : dashboard.periodExpensePaise;

    const categorySpendMap = new Map<string, number>();
    if (hasCustomFilter) {
      for (const tx of filteredTxs) {
        if (tx.type !== 'EXPENSE') continue;
        if (tx.splits && tx.splits.length > 0) {
          for (const s of tx.splits) {
            categorySpendMap.set(
              s.categoryId,
              (categorySpendMap.get(s.categoryId) ?? 0) + s.amountPaise
            );
          }
        } else if (tx.categoryId) {
          categorySpendMap.set(
            tx.categoryId,
            (categorySpendMap.get(tx.categoryId) ?? 0) + tx.amountPaise
          );
        }
      }
    }

    const previewCategoryBreakdown = hasCustomFilter
      ? Array.from(categorySpendMap.entries())
          .map(([catId, amountPaise]) => {
            const cat = categories.find((c) => c.id === catId);
            return {
              categoryId: catId,
              categoryName: cat?.name ?? 'Other',
              amountPaise,
              sharePct:
                periodExpensePaise > 0
                  ? Math.round((amountPaise / periodExpensePaise) * 1000) / 10
                  : 0,
            };
          })
          .sort((a, b) => b.amountPaise - a.amountPaise)
      : dashboard.spendingByCategory;

    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="font-display text-xl font-semibold text-[#172033] dark:text-[#F3F6FC]">
              Financial Reports & Exports
            </h1>
            <p className="text-sm text-[#64748B] dark:text-[#A4B1C4]">
              Download executive monthly summary PDFs, filtered CSV ledgers, or print statements.
            </p>
          </div>
          <div className="no-print flex w-full flex-wrap gap-2.5 sm:w-auto">
            <button
              type="button"
              onClick={() => window.print()}
              className="fw-btn-secondary inline-flex min-h-[40px] flex-1 items-center justify-center gap-2 px-3.5 py-2 text-xs sm:flex-initial"
            >
              <Printer className="h-4 w-4" /> Print Summary
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={handleDownloadReport}
              className="fw-btn-secondary inline-flex min-h-[40px] flex-1 items-center justify-center gap-2 px-3.5 py-2 text-xs disabled:opacity-50 sm:flex-initial"
            >
              <Download className="h-4 w-4" /> Export CSV
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={handleDownloadPdfReport}
              className="fw-btn-primary inline-flex min-h-[40px] flex-1 items-center justify-center gap-2 px-4 py-2 text-xs disabled:opacity-50 sm:flex-initial"
            >
              <FileDown className="h-4 w-4" /> Export PDF
            </button>
          </div>
        </div>

        {statusMsg && (
          <div className="flex items-center gap-2 rounded-[10px] border border-[#12805C]/30 bg-[#12805C]/10 px-4 py-3 text-sm text-[#12805C] dark:border-[#35D399]/30 dark:bg-[#35D399]/10 dark:text-[#35D399]">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>{statusMsg}</span>
          </div>
        )}

        {error && (
          <div className="rounded-[10px] border border-[#DC2626]/30 bg-[#DC2626]/10 px-4 py-3 text-sm text-[#DC2626] dark:border-[#F87171]/30 dark:bg-[#F87171]/10 dark:text-[#F87171]">
            {error}
          </div>
        )}

        <div className="no-print fw-card grid grid-cols-1 gap-4 p-4 sm:grid-cols-3 sm:p-5">
          <div>
            <label className="mb-1 block text-xs font-medium text-[#64748B] dark:text-[#A4B1C4]">
              Start Date
            </label>
            <input
              type="date"
              value={reportStart}
              onChange={(e) => setReportStart(e.target.value)}
              className="fw-input w-full px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-[#64748B] dark:text-[#A4B1C4]">
              End Date
            </label>
            <input
              type="date"
              value={reportEnd}
              onChange={(e) => setReportEnd(e.target.value)}
              className="fw-input w-full px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-[#64748B] dark:text-[#A4B1C4]">
              Account Scope
            </label>
            <select
              value={reportAccountId}
              onChange={(e) => setReportAccountId(e.target.value)}
              className="fw-input w-full px-3 py-2 text-sm"
            >
              <option value="">All Accounts</option>
              {accounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {formatAccountOptionLabel(a)}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Printable Monthly Statement Summary */}
        <div className="fw-card p-4 sm:p-6">
          <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="font-display text-base font-semibold text-[#172033] dark:text-[#F3F6FC]">
              Executive Monthly Financial Statement ({user.name})
            </h2>
            <span className="font-mono-num text-xs text-[#64748B] dark:text-[#A4B1C4]">
              {formatShortDate(effectiveStart, user.preferences.dateFormat)} –{' '}
              {formatShortDate(effectiveEnd, user.preferences.dateFormat)} · {filteredTxs.length}{' '}
              entries
            </span>
          </div>
          <div className="grid grid-cols-2 gap-4 border-b border-[#E2E8F0] pb-4 text-xs sm:grid-cols-4 dark:border-[#26364D]">
            <div>
              <span className="text-[#64748B] dark:text-[#A4B1C4]">Net Worth</span>
              <div className="font-mono-num mt-1 text-base font-semibold text-[#172033] dark:text-[#F3F6FC]">
                {formatInrFromPaise(dashboard.netWorthPaise, hideBalances)}
              </div>
            </div>
            <div>
              <span className="text-[#64748B] dark:text-[#A4B1C4]">Period Income</span>
              <div className="fw-text-income font-mono-num mt-1 text-base font-semibold">
                {formatInrFromPaise(periodIncomePaise, hideBalances)}
              </div>
            </div>
            <div>
              <span className="text-[#64748B] dark:text-[#A4B1C4]">Period Expense</span>
              <div className="fw-text-expense font-mono-num mt-1 text-base font-semibold">
                {formatInrFromPaise(periodExpensePaise, hideBalances)}
              </div>
            </div>
            <div>
              <span className="text-[#64748B] dark:text-[#A4B1C4]">Health Score</span>
              <div className="font-mono-num mt-1 text-base font-semibold text-[#172033] dark:text-[#F3F6FC]">
                {dashboard.healthScore.overallScore} / 100
              </div>
            </div>
          </div>

          <h3 className="mt-5 mb-3 text-xs font-semibold text-[#172033] dark:text-[#F3F6FC]">
            Category Expenditure Summary
          </h3>
          {previewCategoryBreakdown.length === 0 ? (
            <p className="text-xs text-[#64748B] dark:text-[#A4B1C4]">
              No expense entries in this selected scope.
            </p>
          ) : (
            <div className="divide-y divide-[#E2E8F0] text-xs dark:divide-[#26364D]">
              {previewCategoryBreakdown.map((c) => (
                <div key={c.categoryId} className="flex justify-between py-2">
                  <span className="text-[#172033] dark:text-[#F3F6FC]">{c.categoryName}</span>
                  <span className="font-mono-num text-[#172033] dark:text-[#F3F6FC]">
                    {formatInrFromPaise(c.amountPaise, hideBalances)} ({c.sharePct}%)
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    );
  }

  // Settings, Notifications & Privacy
  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-xl font-semibold text-[#172033] dark:text-[#F3F6FC]">
          Settings, Notifications & Privacy
        </h1>
        <p className="text-sm text-[#64748B] dark:text-[#A4B1C4]">
          Manage your profile, alert channels, SMS consent, theme, and personal data controls.
        </p>
      </div>

      {statusMsg && (
        <div className="flex items-center gap-2 rounded-[10px] border border-[#12805C]/30 bg-[#12805C]/10 px-4 py-3 text-sm text-[#12805C] dark:border-[#35D399]/30 dark:bg-[#35D399]/10 dark:text-[#35D399]">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{statusMsg}</span>
        </div>
      )}

      {error && (
        <div className="rounded-[10px] border border-[#DC2626]/30 bg-[#DC2626]/10 px-4 py-3 text-sm text-[#DC2626] dark:border-[#F87171]/30 dark:bg-[#F87171]/10 dark:text-[#F87171]">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="space-y-6 lg:col-span-7">
          <div className="fw-card p-4 sm:p-6">
            <h2 className="font-display mb-4 text-base font-semibold text-[#172033] dark:text-[#F3F6FC]">
              Profile & Regional Preferences
            </h2>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-[#172033] dark:text-[#F3F6FC]">
                  Full Name
                </label>
                <input
                  type="text"
                  value={profileName}
                  onChange={(e) => setProfileName(e.target.value)}
                  className="fw-input w-full px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-[#172033] dark:text-[#F3F6FC]">
                  Monthly Income Target (INR ₹)
                </label>
                <input
                  type="number"
                  value={incomeTargetInr}
                  onChange={(e) => setIncomeTargetInr(e.target.value)}
                  className="fw-input font-mono-num w-full px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-[#172033] dark:text-[#F3F6FC]">
                  Date Display Format
                </label>
                <select
                  value={user.preferences.dateFormat}
                  onChange={(e) =>
                    handleUpdatePrefs({
                      dateFormat: e.target.value as 'DD/MM/YYYY' | 'YYYY-MM-DD',
                    })
                  }
                  className="fw-input w-full px-3 py-2 text-sm"
                >
                  <option value="DD/MM/YYYY">DD/MM/YYYY (India)</option>
                  <option value="YYYY-MM-DD">YYYY-MM-DD (ISO)</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-[#172033] dark:text-[#F3F6FC]">
                  Appearance Theme
                </label>
                <ThemeSwitcher
                  value={user.preferences.theme}
                  onChange={(theme) => handleUpdatePrefs({ theme })}
                />
              </div>
            </div>
            <div className="mt-4 flex justify-end">
              <button
                type="button"
                disabled={busy}
                onClick={() =>
                  handleUpdatePrefs(
                    { monthlyIncomeTargetPaise: Math.max(0, Math.round((Number(incomeTargetInr) || 0) * 100)) },
                    profileName
                  )
                }
                className="fw-btn-primary px-4 py-2 text-xs disabled:opacity-50"
              >
                Save Profile Settings
              </button>
            </div>
          </div>

          <div className="fw-card p-4 sm:p-6">
            <h2 className="font-display mb-4 text-base font-semibold text-[#172033] dark:text-[#F3F6FC]">
              Privacy, SMS Consent & Notifications
            </h2>
            <div className="space-y-3 text-sm">
              <label className="flex cursor-pointer items-center justify-between gap-3">
                <span className="text-[#172033] dark:text-[#F3F6FC]">
                  Mask sensitive ₹ balances in dashboard views
                </span>
                <input
                  type="checkbox"
                  checked={user.preferences.privacyHideBalances}
                  onChange={(e) =>
                    handleUpdatePrefs({ privacyHideBalances: e.target.checked })
                  }
                  className="h-4 w-4 accent-[#0B1F4D] dark:accent-[#8AB4FF]"
                />
              </label>
              <label className="flex cursor-pointer items-center justify-between gap-3">
                <span className="text-[#172033] dark:text-[#F3F6FC]">
                  Enable SMS transaction parsing (OTP messages always blocked)
                </span>
                <input
                  type="checkbox"
                  checked={user.preferences.smsDetectionConsent}
                  onChange={(e) =>
                    handleUpdatePrefs({ smsDetectionConsent: e.target.checked })
                  }
                  className="h-4 w-4 accent-[#0B1F4D] dark:accent-[#8AB4FF]"
                />
              </label>
              <label className="flex cursor-pointer items-center justify-between gap-3">
                <span className="text-[#172033] dark:text-[#F3F6FC]">
                  Budget threshold alerts (50%, 80%, 100%)
                </span>
                <input
                  type="checkbox"
                  checked={user.preferences.notifyBudgetAlerts}
                  onChange={(e) =>
                    handleUpdatePrefs({ notifyBudgetAlerts: e.target.checked })
                  }
                  className="h-4 w-4 accent-[#0B1F4D] dark:accent-[#8AB4FF]"
                />
              </label>
              <label className="flex cursor-pointer items-center justify-between gap-3">
                <span className="text-[#172033] dark:text-[#F3F6FC]">
                  Upcoming recurring bill & EMI reminders
                </span>
                <input
                  type="checkbox"
                  checked={user.preferences.notifyUpcomingBills}
                  onChange={(e) =>
                    handleUpdatePrefs({ notifyUpcomingBills: e.target.checked })
                  }
                  className="h-4 w-4 accent-[#0B1F4D] dark:accent-[#8AB4FF]"
                />
              </label>
            </div>

            <div className="mt-6 border-t border-[#E2E8F0] pt-4 dark:border-[#26364D]">
              <div className="mb-4">
                <div className="text-sm font-semibold text-[#172033] dark:text-[#F3F6FC]">
                  Saved Login Details
                </div>
                <div className="mt-1.5 space-y-1 text-xs text-[#64748B] dark:text-[#A4B1C4]">
                  <div>
                    Email:{' '}
                    <span className="font-medium text-[#172033] dark:text-[#F3F6FC]">
                      {user.email}
                    </span>
                  </div>
                  <div>
                    Sign-in Method:{' '}
                    <span className="font-medium text-[#172033] dark:text-[#F3F6FC]">
                      {user.authProvider === 'google' ? 'Google (Cloud Firestore)' : 'Email & Password'}
                    </span>
                  </div>
                </div>
                {loginHistory.length > 0 && (
                  <div className="mt-3 space-y-1 border-t border-[#E2E8F0] pt-2.5 text-xs dark:border-[#26364D]">
                    <div className="font-medium text-[#172033] dark:text-[#F3F6FC]">
                      Recent Saved Sign-Ins
                    </div>
                    {loginHistory.map((item) => (
                      <div
                        key={item.id}
                        className="flex items-center justify-between text-[#64748B] dark:text-[#A4B1C4]"
                      >
                        <span>{item.provider === 'google' ? 'Google Sign-In' : 'Password'}</span>
                        <span className="font-mono-num">
                          {item.loggedInAt
                            ? new Date(item.loggedInAt).toLocaleString('en-IN')
                            : 'Just now'}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#E2E8F0] pt-4 dark:border-[#26364D]">
                <div>
                  <div className="fw-text-expense flex items-center gap-1.5 text-sm font-semibold">
                    <ShieldAlert className="h-4 w-4" /> Delete Account & Financial Data
                  </div>
                  <p className="text-xs text-[#64748B] dark:text-[#A4B1C4]">
                    Permanently removes your profile, accounts, ledger entries, and scenarios.
                  </p>
                </div>
                {!confirmDelete ? (
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(true)}
                    className="rounded-[10px] border border-[#DC2626]/40 px-3 py-1.5 text-xs font-medium text-[#DC2626] transition-colors hover:bg-[#DC2626]/10 dark:border-[#F87171]/40 dark:text-[#F87171] dark:hover:bg-[#F87171]/10"
                  >
                    Delete Data
                  </button>
                ) : (
                  <div className="flex gap-2">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={handleDeleteAccount}
                      className="rounded-[10px] bg-[#DC2626] px-3 py-1.5 text-xs font-medium text-white hover:opacity-90 disabled:opacity-50 dark:bg-[#F87171] dark:text-[#08111F]"
                    >
                      Confirm Permanent Delete
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDelete(false)}
                      className="fw-btn-secondary px-3 py-1.5 text-xs"
                    >
                      Cancel
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Notifications Feed */}
        <div className="fw-card p-4 sm:p-6 lg:col-span-5">
          <div className="mb-4 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Bell className="h-4 w-4 text-[#0B1F4D] dark:text-[#8AB4FF]" />
              <h2 className="font-display text-base font-semibold text-[#172033] dark:text-[#F3F6FC]">
                Financial Alerts ({notifications.filter((n) => !n.read).length} unread)
              </h2>
            </div>
            <button
              type="button"
              disabled={busy}
              onClick={async () => {
                setError(null);
                setStatusMsg(null);
                setBusy(true);
                try {
                  await api.markNotificationsRead();
                  onRefresh();
                } catch (err) {
                  setError(err instanceof Error ? err.message : 'Unable to mark notifications read.');
                } finally {
                  setBusy(false);
                }
              }}
              className="text-xs font-medium text-[#2563EB] hover:underline disabled:opacity-50 dark:text-[#5B91FF]"
            >
              Mark all read
            </button>
          </div>
          {notifications.length === 0 ? (
            <p className="text-xs text-[#64748B] dark:text-[#A4B1C4]">No active notifications.</p>
          ) : (
            <div className="divide-y divide-[#E2E8F0] dark:divide-[#26364D]">
              {notifications.map((n) => (
                <div key={n.id} className="py-3 first:pt-0 last:pb-0">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span
                      className={`font-semibold ${
                        n.read
                          ? 'text-[#64748B] dark:text-[#A4B1C4]'
                          : 'text-[#172033] dark:text-[#F3F6FC]'
                      }`}
                    >
                      {n.title}
                    </span>
                    <span className="text-[11px] text-[#64748B] dark:text-[#A4B1C4]">
                      {n.category} {!n.read && '· Unread'}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-[#64748B] dark:text-[#A4B1C4]">{n.message}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
