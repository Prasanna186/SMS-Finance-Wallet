import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowLeftRight,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Plus,
  RefreshCw,
  Repeat,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import type { AccountRecord, AccountType, TransactionRecord } from '../../shared/types.ts';
import { api } from '../lib/api.ts';
import { walletDate } from '../../shared/financeEngine.ts';
import {
  formatAccountOptionLabel,
  formatAccountTypeLabel,
  formatInrFromPaise,
  formatShortDate,
} from '../lib/format.ts';

interface AccountsViewProps {
  accounts: AccountRecord[];
  transactions?: TransactionRecord[];
  hideBalances: boolean;
  dateFormat?: 'DD/MM/YYYY' | 'YYYY-MM-DD';
  onRefresh: () => void;
}

const ACCOUNT_TYPES: Array<{ value: AccountType; label: string }> = [
  { value: 'BANK', label: 'Bank Account' },
  { value: 'SAVINGS', label: 'Savings Account' },
  { value: 'CASH', label: 'Cash Wallet' },
  { value: 'UPI', label: 'UPI-Linked Account' },
  { value: 'CREDIT_CARD', label: 'Credit Card' },
  { value: 'DIGITAL_WALLET', label: 'Digital Wallet' },
  { value: 'OTHER', label: 'Other' },
];

type TransferEntryMode = 'SELF' | 'TRANSFER';

export const AccountsView: React.FC<AccountsViewProps> = ({
  accounts,
  transactions = [],
  hideBalances,
  dateFormat = 'DD/MM/YYYY',
  onRefresh,
}) => {
  const [showAdd, setShowAdd] = useState(accounts.length === 0);
  const [name, setName] = useState('');
  const [institution, setInstitution] = useState('');
  const [type, setType] = useState<AccountType>('BANK');
  const [accountMask, setAccountMask] = useState('');
  const [openingBalanceInr, setOpeningBalanceInr] = useState('0');
  const [creditLimitInr, setCreditLimitInr] = useState('');
  const [includeInTotals, setIncludeInTotals] = useState(true);

  const [entryMode, setEntryMode] = useState<TransferEntryMode>('TRANSFER');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [transferNotice, setTransferNotice] = useState('');
  const [fromId, setFromId] = useState(accounts[0]?.id ?? '');
  const [toId, setToId] = useState(accounts[1]?.id ?? accounts[0]?.id ?? '');
  const [transferAmountInr, setTransferAmountInr] = useState('');
  const [transferDesc, setTransferDesc] = useState('Internal account transfer');
  const [transferDate, setTransferDate] = useState(walletDate);

  const [accountTypeFilter, setAccountTypeFilter] = useState<'ALL' | AccountType>('ALL');
  const [reconcileId, setReconcileId] = useState<string | null>(null);
  const [statementBalInr, setStatementBalInr] = useState('');
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [archivedAccounts, setArchivedAccounts] = useState<AccountRecord[]>([]);
  const [showArchived, setShowArchived] = useState(false);
  const [restoringId, setRestoringId] = useState<string | null>(null);

  const loadArchivedAccounts = useCallback(async () => {
    try {
      const res = await api.getArchivedAccounts();
      setArchivedAccounts(res.accounts);
    } catch {
      // ignore transient archived fetch error
    }
  }, []);

  useEffect(() => {
    void loadArchivedAccounts();
  }, [accounts, loadArchivedAccounts]);

  useEffect(() => {
    if (accounts.length === 0) {
      if (fromId) setFromId('');
      if (toId) setToId('');
      return;
    }
    const nextFrom = accounts.some((a) => a.id === fromId) ? fromId : accounts[0].id;
    if (nextFrom !== fromId) {
      setFromId(nextFrom);
    }
    if (entryMode === 'TRANSFER' && accounts.length > 1) {
      const validTo = accounts.some((a) => a.id === toId) && toId !== nextFrom;
      if (!validTo) {
        const alt = accounts.find((a) => a.id !== nextFrom)?.id ?? '';
        if (alt !== toId) setToId(alt);
      }
    } else if (!accounts.some((a) => a.id === toId)) {
      const fallbackTo =
        entryMode === 'SELF'
          ? accounts[0].id
          : accounts.find((a) => a.id !== nextFrom)?.id ?? accounts[0].id;
      if (fallbackTo !== toId) setToId(fallbackTo);
    }
  }, [accounts, entryMode, fromId, toId]);

  const handleModeChange = (mode: TransferEntryMode) => {
    setEntryMode(mode);
    setTransferNotice('');
    setError(null);
    if (mode === 'SELF') {
      if (transferDesc.trim() === 'Internal account transfer' || !transferDesc.trim()) {
        setTransferDesc('Self transaction');
      }
      if (!toId && accounts[0]) {
        setToId(accounts[0].id);
      }
    } else {
      if (transferDesc.trim() === 'Self transaction' || !transferDesc.trim()) {
        setTransferDesc('Internal account transfer');
      }
      if (accounts.length > 1 && (!toId || toId === fromId)) {
        const alt = accounts.find((a) => a.id !== fromId)?.id ?? accounts[1]?.id ?? '';
        if (alt) setToId(alt);
      }
    }
  };

  const availableTypes = useMemo(() => {
    const counts = new Map<AccountType, number>();
    for (const acc of accounts) {
      counts.set(acc.type, (counts.get(acc.type) ?? 0) + 1);
    }
    return Array.from(counts.entries());
  }, [accounts]);

  const displayedAccounts = useMemo(() => {
    if (accountTypeFilter === 'ALL') return accounts;
    return accounts.filter((a) => a.type === accountTypeFilter);
  }, [accounts, accountTypeFilter]);

  useEffect(() => {
    if (
      accountTypeFilter !== 'ALL' &&
      !accounts.some((a) => a.type === accountTypeFilter)
    ) {
      setAccountTypeFilter('ALL');
    }
  }, [accounts, accountTypeFilter]);

  const totalAssetsPaise = useMemo(
    () =>
      accounts.reduce((sum, acc) => {
        return acc.includeInTotals && acc.type !== 'CREDIT_CARD'
          ? sum + (acc.currentBalancePaise ?? acc.openingBalancePaise) : sum;
      }, 0),
    [accounts]
  );

  const recentSelfAndTransfers = useMemo(
    () =>
      transactions
        .filter(
          (t) =>
            t.type === 'TRANSFER' ||
            t.type === 'CREDIT_CARD_PAYMENT' ||
            t.tags.some((tag) => tag.toLowerCase() === 'self transaction')
        )
        .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt))
        .slice(0, 8),
    [transactions]
  );

  const handleAddAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setStatusMsg(null);
    const parsedOpening = Number(openingBalanceInr || '0');
    if (!Number.isFinite(parsedOpening)) {
      setError('Enter a valid numeric opening balance.');
      return;
    }
    setBusy(true);
    try {
      await api.createAccount({
        name,
        institution,
        type,
        accountMask: accountMask || '0000',
        openingBalanceInr: type === 'CREDIT_CARD' ? -Math.abs(parsedOpening) : parsedOpening,
        creditLimitInr:
          type === 'CREDIT_CARD' && Number(creditLimitInr) > 0
            ? Number(creditLimitInr)
            : undefined,
        includeInTotals,
      });
      setName('');
      setInstitution('');
      setAccountMask('');
      setOpeningBalanceInr('0');
      setCreditLimitInr('');
      setShowAdd(false);
      setStatusMsg('Account added to your double-entry ledger.');
      onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create account.');
    } finally {
      setBusy(false);
    }
  };

  const handleTransfer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setTransferNotice('');
    setError(null);
    setStatusMsg(null);
    const src = fromId || accounts[0]?.id;
    const dst = entryMode === 'SELF' ? src : toId;
    if (!src || !dst) {
      setError('Please select source and destination accounts.');
      return;
    }
    if (entryMode === 'TRANSFER' && src === dst) {
      setError('Select two different accounts for an account transfer, or switch to Self Transaction.');
      return;
    }
    const amt = Number(transferAmountInr);
    if (!Number.isFinite(amt) || amt <= 0) {
      setError('Enter a valid amount greater than ₹0.');
      return;
    }
    setBusy(true);
    try {
      await api.createTransfer({
        fromAccountId: src,
        toAccountId: dst,
        amountInr: amt,
        date: transferDate,
        description:
          transferDesc.trim() ||
          (entryMode === 'SELF' ? 'Self transaction' : 'Internal account transfer'),
        isSelfTransaction: entryMode === 'SELF' || src === dst,
      });
      setTransferAmountInr('');
      setTransferNotice(entryMode === 'SELF' ? 'Self transaction saved. Balance unchanged.' : 'Transfer recorded. No funds were sent.');
      await onRefresh();
    } catch (err) {
      setTransferNotice('Could not record this transfer. Check your connection and try again.');
    } finally {
      setBusy(false);
    }
  };

  const editAccount = async (e: React.FormEvent<HTMLFormElement>, acc: AccountRecord) => {
    e.preventDefault();
    const fields = new FormData(e.currentTarget);
    const name = String(fields.get('name')).trim();
    const institution = String(fields.get('institution')).trim();
    if (!name || !institution) return setError('Enter an account name and institution.');
    setBusy(true);
    setError(null);
    try {
      await api.updateAccount(acc.id, { name, institution, accountMask: String(fields.get('mask')) });
      setEditingId(null);
      await onRefresh();
    } catch {
      setError('Could not update this account. Please try again.');
    } finally { setBusy(false); }
  };

  const startTransfer = (id?: string) => {
    handleModeChange('TRANSFER');
    setTransferNotice('');
    if (id) setFromId(id);
    document.getElementById('record-transfer')?.scrollIntoView({block:'start'});
  };
  const source = accounts.find(a => a.id === fromId);
  const destination = accounts.find(a => a.id === toId);
  const delta = Math.round(Number(transferAmountInr) * 100);

  const handleToggleInclude = async (acc: AccountRecord) => {
    setError(null);
    setStatusMsg(null);
    setBusy(true);
    try {
      await api.updateAccount(acc.id, { includeInTotals: !acc.includeInTotals });
      setStatusMsg(
        !acc.includeInTotals
          ? `${acc.name} included in Net Worth totals.`
          : `${acc.name} excluded from Net Worth totals.`
      );
      onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update account visibility.');
    } finally {
      setBusy(false);
    }
  };

  const handleReconcile = async (accId: string) => {
    setError(null);
    setStatusMsg(null);
    const balNum = Number(statementBalInr);
    if (statementBalInr.trim() === '' || !Number.isFinite(balNum)) {
      setError('Enter a valid statement balance to reconcile.');
      return;
    }
    setBusy(true);
    try {
      await api.reconcileAccount(accId, balNum);
      setReconcileId(null);
      setStatementBalInr('');
      setStatusMsg('Account balance reconciled against statement.');
      onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Reconciliation failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleArchive = async (acc: AccountRecord) => {
    setError(null);
    setStatusMsg(null);
    setBusy(true);
    try {
      await api.deleteAccountById(acc.id);
      setStatusMsg(`${acc.name} archived. You can recover it anytime below.`);
      await loadArchivedAccounts();
      onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to archive account.');
    } finally {
      setBusy(false);
    }
  };

  const handleRestore = async (acc: AccountRecord) => {
    setError(null);
    setStatusMsg(null);
    setRestoringId(acc.id);
    try {
      await api.restoreAccountById(acc.id);
      setStatusMsg(`${acc.name} restored to your active accounts.`);
      await loadArchivedAccounts();
      onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to restore account.');
    } finally {
      setRestoringId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-xl font-semibold text-[#172033] dark:text-[#F3F6FC]">
            Accounts & Transfers
          </h1>
          <p className="text-sm text-[#64748B] dark:text-[#A4B1C4]">
            Manage balances and record transfers between your accounts.
          </p>
        </div>
        <div className="flex gap-2">
        {accounts.length > 1 && <button className="fw-btn-secondary px-4 text-sm" onClick={() => startTransfer()}>Transfer</button>}
        <button
          type="button"
          onClick={() => setShowAdd(!showAdd)}
          className="fw-btn-primary inline-flex min-h-[40px] items-center gap-2 px-4 py-2 text-sm"
        >
          <Plus className="h-4 w-4" />
          {showAdd ? 'Close form' : 'Add account'}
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

      {showAdd && (
        <form onSubmit={handleAddAccount} className="fw-card p-4 sm:p-6">
          <h2 className="font-display mb-4 text-base font-semibold text-[#172033] dark:text-[#F3F6FC]">
            New Financial Account
          </h2>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-[#172033] dark:text-[#F3F6FC]">
                Account Name
              </label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="HDFC Salary Account"
                className="fw-input w-full px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-[#172033] dark:text-[#F3F6FC]">
                Bank / Provider
              </label>
              <input
                type="text"
                value={institution}
                onChange={(e) => setInstitution(e.target.value)}
                placeholder="HDFC Bank"
                className="fw-input w-full px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-[#172033] dark:text-[#F3F6FC]">
                Account Type
              </label>
              <select
                value={type}
                onChange={(e) => setType(e.target.value as AccountType)}
                className="fw-input w-full px-3 py-2 text-sm"
              >
                {ACCOUNT_TYPES.map((t) => (
                  <option key={t.value} value={t.value}>
                    {t.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-[#172033] dark:text-[#F3F6FC]">
                Last 4 Digits (for SMS matching)
              </label>
              <input
                type="text"
                maxLength={4}
                inputMode="numeric"
                pattern="[0-9]{4}"
                required={type !== 'CASH'}
                value={accountMask}
                onChange={(e) => setAccountMask(e.target.value)}
                placeholder="4821"
                className="fw-input font-mono-num w-full px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-[#172033] dark:text-[#F3F6FC]">
                {type === 'CREDIT_CARD'
                  ? 'Amount owed (₹)'
                  : 'Opening Balance (INR ₹)'}
              </label>
              <input
                type="number"
                step="0.01"
                value={openingBalanceInr}
                onChange={(e) => setOpeningBalanceInr(e.target.value)}
                className="fw-input font-mono-num w-full px-3 py-2 text-sm"
              />
            </div>
            {type === 'CREDIT_CARD' && (
              <div>
                <label className="mb-1 block text-xs font-medium text-[#172033] dark:text-[#F3F6FC]">
                  Credit Limit (INR ₹)
                </label>
                <input
                  type="number"
                  step="1"
                  min="0"
                  value={creditLimitInr}
                  onChange={(e) => setCreditLimitInr(e.target.value)}
                  placeholder="150000"
                  className="fw-input font-mono-num w-full px-3 py-2 text-sm"
                />
              </div>
            )}
            <div className="flex items-end pb-2">
              <label className="inline-flex items-center gap-2 text-sm text-[#172033] dark:text-[#F3F6FC]">
                <input
                  type="checkbox"
                  checked={includeInTotals}
                  onChange={(e) => setIncludeInTotals(e.target.checked)}
                  className="h-4 w-4 accent-[var(--fw-primary)] dark:accent-[var(--fw-primary)]"
                />
                Include in Dashboard Totals
              </label>
            </div>
          </div>
          <div className="mt-4 flex justify-end gap-3">
            <button
              type="button"
              onClick={() => setShowAdd(false)}
              className="fw-btn-secondary px-4 py-2 text-sm"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy}
              className="fw-btn-primary px-4 py-2 text-sm disabled:opacity-50"
            >
              Create Account
            </button>
          </div>
        </form>
      )}

      {/* All Available Accounts Summary Bar */}
      <div className="fw-card flex flex-wrap items-center justify-between gap-4 px-5 py-4">
        <div>
          <div className="text-xs font-medium text-[#64748B] dark:text-[#A4B1C4]">
            All Available Accounts ({accounts.length})
            {archivedAccounts.length > 0 ? ` · ${archivedAccounts.length} archived` : ''}
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#172033] dark:text-[#F3F6FC]">
            {availableTypes.length === 0 ? (
              <span className="text-[#64748B] dark:text-[#A4B1C4]">No accounts added yet</span>
            ) : (
              availableTypes.map(([accType, count]) => (
                <span key={accType} className="font-medium">
                  {formatAccountTypeLabel(accType)}: <span className="font-mono-num">{count}</span>
                </span>
              ))
            )}
          </div>
        </div>
        <div className="text-right">
          <div className="text-xs text-[#64748B] dark:text-[#A4B1C4]">Included balances · excluding cards</div>
          <div className="font-mono-num text-lg font-bold text-[#172033] dark:text-[#F3F6FC]">
            {formatInrFromPaise(totalAssetsPaise, hideBalances)}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="space-y-4 lg:col-span-7">
          {availableTypes.length > 1 && (
            <div className="flex flex-wrap items-center gap-4 border-b border-[#E2E8F0] pb-2 text-xs dark:border-[#26364D]">
              <button
                type="button"
                onClick={() => setAccountTypeFilter('ALL')}
                className={`border-b-2 pb-1.5 font-medium transition-colors ${
                  accountTypeFilter === 'ALL'
                    ? 'border-[var(--fw-primary)] text-[var(--fw-primary)] dark:border-[var(--fw-primary)] dark:text-[var(--fw-primary)]'
                    : 'border-transparent text-[#64748B] hover:text-[#172033] dark:text-[#A4B1C4] dark:hover:text-[#F3F6FC]'
                }`}
              >
                All Accounts ({accounts.length})
              </button>
              {availableTypes.map(([accType, count]) => (
                <button
                  key={accType}
                  type="button"
                  onClick={() => setAccountTypeFilter(accType)}
                  className={`border-b-2 pb-1.5 font-medium transition-colors ${
                    accountTypeFilter === accType
                      ? 'border-[var(--fw-primary)] text-[var(--fw-primary)] dark:border-[var(--fw-primary)] dark:text-[var(--fw-primary)]'
                      : 'border-transparent text-[#64748B] hover:text-[#172033] dark:text-[#A4B1C4] dark:hover:text-[#F3F6FC]'
                  }`}
                >
                  {formatAccountTypeLabel(accType)} ({count})
                </button>
              ))}
            </div>
          )}

          {displayedAccounts.length === 0 ? (
            <div className="fw-card p-8 text-center text-sm text-[#64748B] dark:text-[#A4B1C4]">
              No active accounts yet. Click &ldquo;Add Account&rdquo; above to get started.
            </div>
          ) : (
            displayedAccounts.map((acc) => (
              <div key={acc.id} className="fw-card fw-card-glow p-5">
                {editingId === acc.id && <form className="mb-4 grid gap-3 text-sm" onSubmit={e => editAccount(e,acc)}>
                  <label>Account name<input name="name" className="fw-input mt-1 min-h-11 w-full px-3" defaultValue={acc.name} required maxLength={80}/></label>
                  <label>Institution<input name="institution" className="fw-input mt-1 min-h-11 w-full px-3" defaultValue={acc.institution} required maxLength={80}/></label>
                  <label>Last four digits<input name="mask" className="fw-input mt-1 min-h-11 w-full px-3" defaultValue={acc.accountMask.slice(-4)} required inputMode="numeric" pattern="[0-9]{4}" maxLength={4}/></label>
                  {error && <p role="alert">{error}</p>}
                  <div className="flex gap-3"><button disabled={busy} className="fw-btn-primary min-h-11 px-4">Save changes</button>
                    <button type="button" onClick={()=>setEditingId(null)}>Cancel</button></div>
                </form>}
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div>
                    <h3 className="font-display text-base font-semibold text-[#172033] dark:text-[#F3F6FC]">
                      {acc.name}
                    </h3>
                    <p className="mt-0.5 text-xs text-[#64748B] dark:text-[#A4B1C4]">
                      {acc.institution} · {formatAccountTypeLabel(acc.type)} · Account ••
                      {acc.accountMask} ·{' '}
                      {acc.includeInTotals ? 'Included in totals' : 'Excluded from totals'}
                    </p>
                  </div>
                  <div className="text-right">
                    <div
                      className={`font-mono-num text-xl font-bold ${
                        (acc.currentBalancePaise ?? 0) < 0
                          ? 'fw-text-expense'
                          : 'text-[#172033] dark:text-[#F3F6FC]'
                      }`}
                    >
                      {formatInrFromPaise(acc.currentBalancePaise ?? 0, hideBalances)}
                    </div>
                    <div className="font-mono-num text-xs text-[#64748B] dark:text-[#A4B1C4]">
                      {acc.type === 'CREDIT_CARD' && acc.creditLimitPaise
                        ? `Limit: ${formatInrFromPaise(acc.creditLimitPaise, hideBalances)}`
                        : `Opening: ${formatInrFromPaise(acc.openingBalancePaise, hideBalances)}`}
                    </div>
                  </div>
                </div>

                {reconcileId === acc.id ? (
                  <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-[#E2E8F0] pt-3 dark:border-[#26364D]">
                    <input
                      type="number"
                      step="0.01"
                      placeholder="Actual bank statement balance (₹)"
                      value={statementBalInr}
                      onChange={(e) => setStatementBalInr(e.target.value)}
                      className="fw-input font-mono-num flex-1 px-3 py-1.5 text-xs"
                    />
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleReconcile(acc.id)}
                      className="fw-btn-primary px-3 py-1.5 text-xs disabled:opacity-50"
                    >
                      Post Adjustment
                    </button>
                    <button
                      type="button"
                      onClick={() => setReconcileId(null)}
                      className="fw-btn-secondary px-3 py-1.5 text-xs"
                    >
                      Cancel
                    </button>
                  </div>
                ) : (
                  <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-[#E2E8F0] pt-2 text-xs dark:border-[#26364D] [&_button]:min-h-10">
                    {acc.type !== 'CREDIT_CARD' && <>
                      <button disabled={busy} onClick={()=>{setEditingId(acc.id);setError(null)}}>Edit account</button>
                      {accounts.length > 1 && <button disabled={busy} onClick={()=>startTransfer(acc.id)}>Transfer from here</button>}
                    </>}
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => {
                        setReconcileId(acc.id);
                        setStatementBalInr(String((acc.currentBalancePaise ?? 0) / 100));
                      }}
                      className="inline-flex items-center gap-1.5 font-medium text-[var(--fw-secondary)] hover:underline disabled:opacity-50 dark:text-[var(--fw-secondary)]"
                    >
                      <RefreshCw className="h-3.5 w-3.5" /> Reconcile Balance
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleToggleInclude(acc)}
                      className="font-medium text-[#64748B] hover:text-[#172033] disabled:opacity-50 dark:text-[#A4B1C4] dark:hover:text-[#F3F6FC]"
                    >
                      {acc.includeInTotals ? 'Exclude from Totals' : 'Include in Totals'}
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleArchive(acc)}
                      className="ml-auto inline-flex items-center gap-1 text-[#64748B] hover:text-[#DC2626] disabled:opacity-50 dark:text-[#A4B1C4] dark:hover:text-[#F87171]"
                    >
                      <Trash2 className="h-3.5 w-3.5" /> Archive
                    </button>
                  </div>
                )}
              </div>
            ))
          )}
        </div>

        {/* Self Transactions & Account Transfers Panel */}
        <div className="space-y-5 lg:col-span-5">
          <form id="record-transfer" onSubmit={handleTransfer} className="fw-card scroll-mt-20 p-4 sm:p-6">
            <div className="mb-3 flex items-center gap-2">
              {entryMode === 'SELF' ? (
                <Repeat className="fw-text-transfer h-4 w-4" />
              ) : (
                <ArrowLeftRight className="fw-text-transfer h-4 w-4" />
              )}
              <h2 className="font-display text-base font-semibold text-[#172033] dark:text-[#F3F6FC]">
                Record a transfer
              </h2>
            </div>

            <div className="mb-4 grid grid-cols-2 gap-1 rounded-[10px] border border-[#E2E8F0] bg-[#EEF2F9] p-1 dark:border-[#26364D] dark:bg-[#08111F]">
              <button
                type="button"
                onClick={() => handleModeChange('SELF')}
                className={`rounded-[8px] py-1.5 text-xs font-medium transition-colors ${
                  entryMode === 'SELF'
                    ? 'bg-white text-[var(--fw-primary)] shadow-xs dark:bg-[#101C2E] dark:text-[var(--fw-primary)]'
                    : 'text-[#64748B] hover:text-[#172033] dark:text-[#A4B1C4] dark:hover:text-[#F3F6FC]'
                }`}
              >
                Self Transaction
              </button>
              <button
                type="button"
                onClick={() => handleModeChange('TRANSFER')}
                className={`rounded-[8px] py-1.5 text-xs font-medium transition-colors ${
                  entryMode === 'TRANSFER'
                    ? 'bg-white text-[var(--fw-primary)] shadow-xs dark:bg-[#101C2E] dark:text-[var(--fw-primary)]'
                    : 'text-[#64748B] hover:text-[#172033] dark:text-[#A4B1C4] dark:hover:text-[#F3F6FC]'
                }`}
              >
                Account Transfer
              </button>
            </div>

            <p className="mb-4 text-xs text-[#64748B] dark:text-[#A4B1C4]">
              {entryMode === 'SELF'
                ? 'Record a note within one account. Its balance will stay the same.'
                : 'Log a transfer you already made. This does not move money or count as spending.'}
            </p>

            {accounts.length === 0 ? (
              <p className="text-xs text-[#64748B] dark:text-[#A4B1C4]">
                Add at least one account above to record self transactions or transfers.
              </p>
            ) : entryMode === 'TRANSFER' && accounts.length < 2 ? (
              <div className="space-y-2 text-xs text-[#64748B] dark:text-[#A4B1C4]">
                <p>Add a second account to transfer between two accounts, or record a Self Transaction instead.</p>
                <button
                  type="button"
                  onClick={() => handleModeChange('SELF')}
                  className="font-medium text-[var(--fw-secondary)] hover:underline dark:text-[var(--fw-secondary)]"
                >
                  Switch to Self Transaction
                </button>
              </div>
            ) : (
              <div className="space-y-4">
                <div>
                  <label className="mb-1 block text-xs font-medium text-[#172033] dark:text-[#F3F6FC]">
                    From Account
                  </label>
                  <select
                    aria-label="From account"
                    value={fromId || accounts[0]?.id}
                    onChange={(e) => { setFromId(e.target.value); setTransferNotice(''); }}
                    className="fw-input w-full px-3 py-2 text-sm"
                  >
                    {accounts.map((a) => (
                      <option key={a.id} value={a.id}>
                        {formatAccountOptionLabel(a, { includeBalance: true, hideBalances })}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium text-[#172033] dark:text-[#F3F6FC]">
                    To Account
                  </label>
                  <select
                    aria-label="To account"
                    disabled={entryMode === 'SELF'}
                    value={entryMode === 'SELF' ? fromId : toId}
                    onChange={(e) => { setToId(e.target.value); setTransferNotice(''); }}
                    className="fw-input w-full px-3 py-2 text-sm"
                  >
                    {accounts.map((a) => (
                      <option key={a.id} value={a.id} disabled={entryMode === 'TRANSFER' && a.id === fromId}>
                        {formatAccountOptionLabel(a, { includeBalance: true, hideBalances })}
                        {entryMode === 'SELF' && a.id === (fromId || accounts[0]?.id)
                          ? ' · Same Account'
                          : ''}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-[#172033] dark:text-[#F3F6FC]">
                      Amount (₹)
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min="0.01"
                      aria-label="Transfer amount"
                      required
                      value={transferAmountInr}
                      onChange={(e) => { setTransferAmountInr(e.target.value); setTransferNotice(''); }}
                      placeholder="5000"
                      className="fw-input font-mono-num w-full px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-[#172033] dark:text-[#F3F6FC]">
                      Date
                    </label>
                    <input
                      type="date"
                      required max={walletDate()} aria-label="Transfer date"
                      value={transferDate}
                      onChange={(e) => setTransferDate(e.target.value)}
                      className="fw-input w-full px-3 py-2 text-sm"
                    />
                  </div>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium text-[#172033] dark:text-[#F3F6FC]">
                    Memo / Purpose
                  </label>
                  <input
                    type="text"
                    value={transferDesc}
                    onChange={(e) => setTransferDesc(e.target.value)}
                    placeholder={
                      entryMode === 'SELF'
                        ? 'Self transfer, ATM withdrawal, savings move...'
                        : 'Internal account transfer'
                    }
                    className="fw-input w-full px-3 py-2 text-sm"
                  />
                </div>

                {entryMode === 'TRANSFER' && source && destination && source.id !== destination.id && delta > 0 &&
                  <div className="space-y-2 rounded-xl bg-emerald-500/10 p-3 text-sm" aria-live="polite">
                    <strong>Balances after recording</strong>
                    {([ [source,-delta], [destination,delta] ] as const).map(([a,change]) => {
                      const value = (a.currentBalancePaise ?? a.openingBalancePaise) + change;
                      return <div key={a.id} className="flex flex-wrap justify-between gap-2"><span>{a.name}</span><strong>{formatInrFromPaise(value,hideBalances)}</strong></div>;
                    })}
                  </div>}
                {transferNotice && <p role="status" className="text-sm">{transferNotice}</p>}
                <button
                  type="submit"
                  disabled={busy}
                  className="fw-btn-primary w-full px-4 py-2.5 text-sm disabled:opacity-50"
                >
                  {busy
                    ? 'Saving...'
                    : entryMode === 'SELF'
                      ? 'Add Self Transaction'
                      : destination?.type === 'CREDIT_CARD' ? 'Record card payment' : 'Record transfer'}
                </button>
              </div>
            )}
          </form>

          {/* Recent Self Transactions & Transfers */}
          <div className="fw-card p-4 sm:p-5">
            <h3 className="font-display mb-3 text-sm font-semibold text-[#172033] dark:text-[#F3F6FC]">
              Recent Self Transactions & Transfers
            </h3>
            {recentSelfAndTransfers.length === 0 ? (
              <p className="text-xs text-[#64748B] dark:text-[#A4B1C4]">
                No self transactions or internal transfers recorded yet.
              </p>
            ) : (
              <div className="divide-y divide-[#E2E8F0] dark:divide-[#26364D]">
                {recentSelfAndTransfers.map((tx) => {
                  const isSelf =
                    tx.accountId === tx.toAccountId ||
                    tx.tags.some((tag) => tag.toLowerCase() === 'self transaction');
                  return (
                    <div key={tx.id} className="flex items-start justify-between gap-3 py-2.5 first:pt-0 last:pb-0">
                      <div className="min-w-0">
                        <div className="truncate text-xs font-semibold text-[#172033] dark:text-[#F3F6FC]">
                          {tx.merchant || tx.description}
                        </div>
                        <div className="mt-0.5 truncate text-[11px] text-[#64748B] dark:text-[#A4B1C4]">
                          {formatShortDate(tx.date, dateFormat)} ·{' '}
                          {isSelf
                            ? 'Self Transaction'
                            : tx.type === 'CREDIT_CARD_PAYMENT'
                              ? 'Card Settlement'
                              : 'Internal Transfer'}
                          {tx.description && tx.description !== tx.merchant
                            ? ` · ${tx.description}`
                            : ''}
                        </div>
                      </div>
                      <span className="font-mono-num fw-text-transfer shrink-0 text-xs font-semibold">
                        {formatInrFromPaise(tx.amountPaise, hideBalances)}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>

      {archivedAccounts.length > 0 && (
        <div className="fw-card p-4 sm:p-5">
          <button
            type="button"
            onClick={() => setShowArchived((prev) => !prev)}
            aria-expanded={showArchived}
            className="flex w-full items-center justify-between gap-3 text-left"
          >
            <div className="flex items-center gap-2.5">
              <RotateCcw className="h-4 w-4 text-[var(--fw-secondary)] dark:text-[var(--fw-secondary)]" />
              <div>
                <h2 className="font-display text-sm font-semibold text-[#172033] dark:text-[#F3F6FC]">
                  Recover Archived Accounts ({archivedAccounts.length})
                </h2>
                <p className="text-xs text-[#64748B] dark:text-[#A4B1C4]">
                  Restore accidentally archived bank accounts or credit cards along with their ledger history.
                </p>
              </div>
            </div>
            {showArchived ? (
              <ChevronUp className="h-4 w-4 shrink-0 text-[#64748B] dark:text-[#A4B1C4]" />
            ) : (
              <ChevronDown className="h-4 w-4 shrink-0 text-[#64748B] dark:text-[#A4B1C4]" />
            )}
          </button>

          {showArchived && (
            <div className="mt-4 divide-y divide-[#E2E8F0] border-t border-[#E2E8F0] pt-3 dark:divide-[#26364D] dark:border-[#26364D]">
              {archivedAccounts.map((acc) => (
                <div
                  key={acc.id}
                  className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-1 last:pb-0"
                >
                  <div>
                    <div className="text-sm font-medium text-[#172033] dark:text-[#F3F6FC]">
                      {acc.name}
                    </div>
                    <div className="text-xs text-[#64748B] dark:text-[#A4B1C4]">
                      {acc.institution} · {formatAccountTypeLabel(acc.type)} · Account ••
                      {acc.accountMask} ·{' '}
                      <span className="font-mono-num">
                        {formatInrFromPaise(acc.currentBalancePaise ?? 0, hideBalances)}
                      </span>
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={restoringId === acc.id}
                    onClick={() => void handleRestore(acc)}
                    className="fw-btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs disabled:opacity-50"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    {restoringId === acc.id ? 'Restoring...' : 'Restore Account'}
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
