import { SwipeRow, CategoryIcon } from './MobileControls';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  Copy,
  Edit3,
  Filter,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import type {
  AccountRecord,
  CategoryRecord,
  TransactionRecord,
  TransactionType,
} from '../../shared/types.ts';
import { api } from '../lib/api.ts';
import { emptyTransactionFilters, hasTransactionFilters, matchesTransactionFilters } from '../lib/transactionFilters';
import { TransactionFilterDropdown } from './TransactionFilterDropdown';
import { formatTransactionAmount, transactionTone } from '../lib/transactionTone';
import {
  formatInrFromPaise,
  formatShortDate,
  formatTransactionTime,
} from '../lib/format.ts';

function normalizeSearchText(value: string): string {
  return value.toLowerCase().trim().replace(/\s+/g, ' ');
}

function levenshteinDistance(a: string, b: string, maxLimit: number): number {
  const m = a.length;
  const n = b.length;
  if (Math.abs(m - n) > maxLimit) return maxLimit + 1;
  if (m === 0) return n;
  if (n === 0) return m;

  let prev = new Array<number>(n + 1);
  let curr = new Array<number>(n + 1);
  for (let j = 0; j <= n; j++) prev[j] = j;

  for (let i = 1; i <= m; i++) {
    curr[0] = i;
    let rowMin = curr[0];
    const aChar = a.charCodeAt(i - 1);
    for (let j = 1; j <= n; j++) {
      const cost = aChar === b.charCodeAt(j - 1) ? 0 : 1;
      const val = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
      curr[j] = val;
      if (val < rowMin) rowMin = val;
    }
    if (rowMin > maxLimit) return maxLimit + 1;
    [prev, curr] = [curr, prev];
  }
  return prev[n];
}

function compactSubsequenceScore(token: string, word: string): number {
  if (token.length < 3 || word.length < token.length) return 0;
  let ti = 0;
  let firstIdx = -1;
  let lastIdx = -1;
  for (let wi = 0; wi < word.length && ti < token.length; wi++) {
    if (word[wi] === token[ti]) {
      if (firstIdx === -1) firstIdx = wi;
      lastIdx = wi;
      ti += 1;
    }
  }
  if (ti < token.length) return 0;
  const span = lastIdx - firstIdx + 1;
  if (span > Math.ceil(token.length * 2.1)) return 0;
  const density = token.length / span;
  return Math.round(52 + density * 22);
}

export function fuzzyScoreText(token: string, rawField: string): number {
  const q = normalizeSearchText(token);
  const field = normalizeSearchText(rawField);
  if (!q || !field) return 0;

  if (field === q) return 110;
  const subIdx = field.indexOf(q);
  if (subIdx !== -1) {
    const atWordBoundary = subIdx === 0 || /[\s&/,._-]/.test(field[subIdx - 1]);
    return atWordBoundary ? 100 : 88;
  }

  if (q.length <= 2) return 0;

  const words = field.split(/[\s&/,._-]+/).filter(Boolean);
  const maxEdits = q.length <= 4 ? 1 : q.length <= 7 ? 2 : 3;
  let best = 0;

  for (const word of words) {
    if (word.startsWith(q)) {
      best = Math.max(best, 96);
      continue;
    }
    if (word.includes(q)) {
      best = Math.max(best, 86);
      continue;
    }

    const dist = levenshteinDistance(q, word, maxEdits);
    if (dist <= maxEdits) {
      const ratio = 1 - dist / Math.max(q.length, word.length);
      best = Math.max(best, Math.round(58 + ratio * 30));
    }

    const subseq = compactSubsequenceScore(q, word);
    if (subseq > best) best = subseq;

    // Also allow typo match against prefix of longer compound words (e.g. "grocry" -> "groceries")
    if (word.length > q.length + 1) {
      const prefixSlice = word.slice(0, Math.min(word.length, q.length + 1));
      const prefixDist = levenshteinDistance(q, prefixSlice, maxEdits);
      if (prefixDist <= maxEdits) {
        const prefixRatio = 1 - prefixDist / prefixSlice.length;
        best = Math.max(best, Math.round(54 + prefixRatio * 28));
      }
    }
  }

  return best;
}

export function getTransactionSearchScore(
  tx: TransactionRecord,
  categoryNames: string[],
  query: string
): number {
  const normalizedQuery = normalizeSearchText(query);
  if (!normalizedQuery) return 1;

  const tokens = normalizedQuery.split(' ').filter(Boolean);
  if (tokens.length === 0) return 1;

  const primaryFields: Array<{ text: string; weight: number }> = [
    { text: tx.merchant, weight: 1.05 },
    { text: tx.description, weight: 1.0 },
    ...categoryNames.map((name) => ({ text: name, weight: 1.0 })),
  ];
  const secondaryFields: Array<{ text: string; weight: number }> = [
    { text: tx.notes, weight: 0.85 },
    ...tx.tags.map((tag) => ({ text: tag, weight: 0.9 })),
    { text: tx.paymentMethod, weight: 0.8 },
  ];
  const allFields = [...primaryFields, ...secondaryFields];

  let totalScore = 0;
  for (const tok of tokens) {
    let tokenBest = 0;
    for (const f of allFields) {
      if (!f.text) continue;
      const s = fuzzyScoreText(tok, f.text);
      if (s > 0) {
        tokenBest = Math.max(tokenBest, Math.round(s * f.weight));
      }
    }
    if (tokenBest === 0) return 0;
    totalScore += tokenBest;
  }

  return Math.round(totalScore / tokens.length);
}

interface TransactionsViewProps {
  transactions: TransactionRecord[];
  accounts: AccountRecord[];
  categories: CategoryRecord[];
  hideBalances: boolean;
  dateFormat: 'DD/MM/YYYY' | 'YYYY-MM-DD';
  timezone?: string;
  initialFilterIds?: string[] | null;
  initialCategoryId?: string | null;
  onClearFilterIds?: () => void;
  onClearCategoryFilter?: () => void;
  onAddNew: (initialType?: TransactionType) => void;
  onEdit: (tx: TransactionRecord) => void;
  onRefresh: () => void;
}

export const TransactionsView: React.FC<TransactionsViewProps> = ({
  transactions,
  accounts,
  categories,
  hideBalances,
  dateFormat,
  timezone,
  initialFilterIds,
  initialCategoryId,
  onClearFilterIds,
  onClearCategoryFilter,
  onAddNew,
  onEdit,
  onRefresh,
}) => {
  const [filtersOpen, setFiltersOpen] = useState(false);
  const filterTrigger = useRef<HTMLButtonElement>(null);
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState(initialCategoryId ?? '');
  const [appliedFilters, setAppliedFilters] = useState(emptyTransactionFilters);
  const resetFilters = () => {
    setSearch(''); setCategoryFilter(''); setAppliedFilters(emptyTransactionFilters());
    onClearCategoryFilter?.(); onClearFilterIds?.();
  };
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const deleteDialog = useRef<HTMLDialogElement>(null);
  const [pendingDelete, setPendingDelete] = useState<string | null>(null);

  function requestDelete(id: string) {
    setPendingDelete(id);
    deleteDialog.current?.showModal();
  }

  useEffect(() => {
    setCategoryFilter(initialCategoryId ?? '');
  }, [initialCategoryId]);

  const categoryNameById = useMemo(
    () => new Map(categories.map((c) => [c.id, c.name])),
    [categories]
  );

  const hasSearchQuery = search.trim().length > 0;
  const filtered = useMemo(() => {
    let list = transactions.filter(tx => matchesTransactionFilters(tx, appliedFilters, accounts));
    if (initialFilterIds && initialFilterIds.length > 0) {
      const idSet = new Set(initialFilterIds);
      list = list.filter(t => idSet.has(t.id));
    }
    if (categoryFilter) {
      list = list.filter(t => t.categoryId === categoryFilter || t.splits?.some(s => s.categoryId === categoryFilter));
    }
    const getCategoryNamesForTx = (t: TransactionRecord): string[] => {
      if (t.type === 'TRANSFER') return ['Internal Transfer', 'Transfer'];
      if (t.type === 'CREDIT_CARD_PAYMENT') return ['Card Settlement', 'Credit Card Payment'];
      if (t.type === 'ADJUSTMENT') return ['Reconciliation Adjustment', 'Adjustment'];
      if (t.type === 'GOAL_FUNDING') return ['Goal funding', 'Savings'];
      if (t.splits && t.splits.length > 0) {
        return [
          'Split Expense',
          ...t.splits.map((s) => categoryNameById.get(s.categoryId) ?? '').filter(Boolean),
        ];
      }
      const cat = t.categoryId ? categoryNameById.get(t.categoryId) : undefined;
      return [cat ?? 'Uncategorized'];
    };

    const scored = list
      .map((t) => ({
        tx: t,
        score: hasSearchQuery
          ? getTransactionSearchScore(t, getCategoryNamesForTx(t), search)
          : 1,
      }))
      .filter((entry) => entry.score > 0);

    if (hasSearchQuery) {
      scored.sort((a, b) => b.score - a.score || b.tx.date.localeCompare(a.tx.date));
    } else {
      scored.sort((a, b) => b.tx.date.localeCompare(a.tx.date));
    }
    return scored.map(entry => entry.tx);
  }, [transactions, accounts, appliedFilters, initialFilterIds, categoryFilter, search, hasSearchQuery, categoryNameById]);

  const handleDelete = async (id: string) => {
    setError(null);
    setStatusMsg(null);
    setBusyId(id);
    try {
      await api.deleteTransaction(id);
      setStatusMsg('Moved to recycle bin. Balances recalculated.');
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to delete transaction.');
    } finally {
      setBusyId(null);
    }
  };

  const handleDuplicate = async (tx: TransactionRecord) => {
    if (tx.type === 'ADJUSTMENT') {
      setError('Balance reconciliation adjustments cannot be duplicated.');
      return;
    }
    setError(null);
    setStatusMsg(null);
    setBusyId(tx.id);
    const today = new Date().toISOString().slice(0, 10);
    try {
      if ((tx.type === 'TRANSFER' || tx.type === 'CREDIT_CARD_PAYMENT') && tx.toAccountId) {
        const isSelf =
          tx.accountId === tx.toAccountId ||
          tx.tags.some((tag) => tag.toLowerCase() === 'self transaction');
        await api.createTransfer({
          fromAccountId: tx.accountId,
          toAccountId: tx.toAccountId,
          amountInr: tx.amountPaise / 100,
          date: today,
          description: `${tx.description} (Copy)`,
          isCreditCardPayment: tx.type === 'CREDIT_CARD_PAYMENT',
          isSelfTransaction: isSelf,
        });
      } else {
        await api.createTransaction({
          type: tx.type,
          amountInr: tx.amountPaise / 100,
          date: today,
          accountId: tx.accountId,
          categoryId: tx.splits?.length ? undefined : tx.categoryId,
          merchant: tx.merchant,
          description: `${tx.description} (Copy)`,
          paymentMethod: tx.paymentMethod,
          tags: tx.tags,
          notes: tx.notes,
          splits: tx.splits?.length
            ? tx.splits.map((s) => ({
                categoryId: s.categoryId,
                amountInr: s.amountPaise / 100,
                note: s.note,
              }))
            : undefined,
        });
      }
      setStatusMsg('Transaction duplicated to today.');
      onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to duplicate transaction.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-5">
      <div className="relative flex items-center justify-between gap-3">
        <h1 className="font-display text-xl font-semibold text-[#172033] dark:text-[#F3F6FC]">Transactions</h1>
        <div className="flex shrink-0 items-center gap-2">
          <button ref={filterTrigger} type="button" data-transaction-filter-trigger aria-label="Filter transactions" title="Filter transactions"
            aria-expanded={filtersOpen} aria-controls="transaction-filters"
            onClick={() => setFiltersOpen(open => !open)}
            className="relative inline-flex h-9 w-9 items-center justify-center rounded-full border border-[var(--fw-border)] text-[var(--fw-secondary)] hover:bg-[var(--fw-secondary-soft)]">
            <Filter size={18}/>
            {hasTransactionFilters(appliedFilters) && <span aria-label="Filters active" className="absolute right-0 top-0 size-2 rounded-full bg-[var(--fw-secondary)]"/>}
          </button>
          <button type="button" aria-label="Add transaction" title="Add transaction" onClick={() => onAddNew('EXPENSE')}
            className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-[var(--fw-border)] text-[var(--fw-secondary)] hover:bg-[var(--fw-secondary-soft)]">
            <Plus size={19}/>
          </button>
        </div>
        {filtersOpen && <TransactionFilterDropdown anchorRef={filterTrigger} value={appliedFilters} accounts={accounts} categories={categories}
          onClose={() => setFiltersOpen(false)} onApply={filters => {
            setAppliedFilters(filters); setCategoryFilter(''); onClearCategoryFilter?.(); setFiltersOpen(false);
          }}/>}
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

      {initialFilterIds && initialFilterIds.length > 0 && (
        <div className="flex items-center justify-between rounded-[10px] border border-[var(--fw-secondary)]/30 bg-[var(--fw-secondary)]/10 px-4 py-2.5 text-xs text-[var(--fw-primary)] dark:border-[var(--fw-secondary)]/30 dark:bg-[var(--fw-secondary)]/15 dark:text-[#F3F6FC]">
          <span>
            Showing {filtered.length} supporting transaction(s) linked to the selected insight.
          </span>
          <button
            type="button"
            onClick={onClearFilterIds}
            className="font-medium text-[var(--fw-secondary)] underline dark:text-[var(--fw-secondary)]"
          >
            Show All Transactions
          </button>
        </div>
      )}

      {initialCategoryId && categoryFilter === initialCategoryId && (
        <div className="flex items-center justify-between rounded-[10px] border border-[var(--fw-secondary)]/30 bg-[var(--fw-secondary)]/10 px-4 py-2.5 text-xs text-[var(--fw-primary)] dark:border-[var(--fw-secondary)]/30 dark:bg-[var(--fw-secondary)]/15 dark:text-[#F3F6FC]">
          <span>
            Filtered by category:{' '}
            <strong>
              {categories.find((c) => c.id === categoryFilter)?.name ?? 'Selected Category'}
            </strong>{' '}
            ({filtered.length} matching transaction{filtered.length === 1 ? '' : 's'})
          </span>
          <button
            type="button"
            onClick={() => {
              setCategoryFilter('');
              onClearCategoryFilter?.();
            }}
            className="font-medium text-[var(--fw-secondary)] underline dark:text-[var(--fw-secondary)]"
          >
            Clear Category Filter
          </button>
        </div>
      )}

      <div className="relative w-full max-w-[16rem]">
        <Search className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-[var(--fw-text-muted)]"/>
        <input type="text" aria-label="Search transactions" placeholder="Search transactions" value={search}
          onChange={e => setSearch(e.target.value)} className="fw-input w-full py-2 pr-9 pl-9 text-sm"/>
        {search && <button type="button" aria-label="Clear search" onClick={() => setSearch('')}
          className="absolute top-2 right-2.5 rounded p-0.5 text-[var(--fw-text-muted)]"><X size={16}/></button>}
      </div>

      {/* High-Density Financial Data Grid (Desktop) & Mobile Card List */}
      <div className={filtered.length === 0 ? 'fw-card overflow-hidden' : ''}>
        {filtered.length === 0 ? (
          <div className="space-y-2 p-10 text-center text-sm text-[#64748B] dark:text-[#A4B1C4]">
            <p>No transactions match the current filters.</p>
            {(hasSearchQuery || categoryFilter || hasTransactionFilters(appliedFilters)) && (
              <button
                type="button"
                onClick={resetFilters}
                className="text-xs font-medium text-[var(--fw-secondary)] hover:underline dark:text-[var(--fw-secondary)]"
              >
                Reset Search &amp; Filters
              </button>
            )}
          </div>
        ) : (
          <>
            {/* Mobile transaction cards */}
            <div className="flex w-full min-w-0 flex-col gap-2.5 py-1 md:hidden">
              {filtered.map(tx => {
                const fromName = accounts.find(a => a.id === tx.accountId)?.name ?? 'Account';
                const toName = tx.toAccountId ? accounts.find(a => a.id === tx.toAccountId)?.name ?? 'Account' : '';
                const isTransfer = tx.type === 'TRANSFER' || tx.type === 'CREDIT_CARD_PAYMENT';
                const accountName = isTransfer && toName && tx.accountId !== tx.toAccountId ? `${fromName} → ${toName}` : fromName;
                const categoryName = tx.type === 'GOAL_FUNDING' ? 'Goal funding' : tx.type === 'CREDIT_CARD_PAYMENT' ? 'Card Settlement'
                  : tx.type === 'TRANSFER' ? (tx.accountId === tx.toAccountId || tx.tags.some(t => t.toLowerCase() === 'self transaction') ? 'Self Transaction' : 'Internal Transfer')
                  : tx.splits?.length ? 'Split Expense'
                  : categories.find(c => c.id === tx.categoryId)?.name ?? 'Uncategorized';
                const time = formatTransactionTime(tx.date, tx.createdAt, timezone, tx.time);
                return <div key={tx.id} className="transaction-mobile-card">
                  <SwipeRow compact reverseActions disabled={!!busyId || tx.type === 'GOAL_FUNDING'} edit={() => onEdit(tx)} remove={() => requestDelete(tx.id)}>
                    <div className="flex items-start gap-2.5 p-3">
                      <CategoryIcon name={categoryName} color={categories.find(c => c.id === tx.categoryId)?.color}/>
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex items-start justify-between gap-2">
                          <span className="min-w-0 truncate text-sm font-semibold text-[var(--fw-text)]" title={tx.description?.trim() || tx.merchant || 'Transaction'}>
                            {tx.description?.trim() || tx.merchant || 'Transaction'}
                          </span>
                          <span className={`font-mono-num shrink-0 text-sm font-semibold ${transactionTone(tx)}`}>{formatTransactionAmount(tx, hideBalances)}</span>
                        </div>
                        <div className="flex flex-wrap gap-x-2 text-xs text-[var(--fw-text-muted)]">
                          <span>{formatShortDate(tx.date, dateFormat)}</span>
                          {time && <span title={tx.time || tx.date.includes('T') ? 'Transaction time' : 'Recorded time'}>{time}</span>}
                        </div>
                        <div className="flex min-w-0 gap-x-2 text-xs text-[var(--fw-text-muted)]">
                          <span className="truncate" title={accountName}>{accountName}</span>
                          {tx.paymentMethod && <span className="shrink-0">{tx.paymentMethod}</span>}
                        </div>
                        <div className="text-xs font-medium text-[var(--fw-text)]">{categoryName}</div>
                        {tx.type === 'GOAL_FUNDING' && <button type="button" onClick={() => onEdit(tx)} className="text-xs text-[var(--fw-secondary)] underline">Manage in Goals</button>}
                      </div>
                    </div>
                  </SwipeRow>
                </div>;
              })}
            </div>

            {/* Desktop Table */}
            <div className="fw-card hidden overflow-x-auto md:block">
              <table className="w-full border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-[#E2E8F0] bg-[#EEF2F9] text-xs font-medium text-[#64748B] dark:border-[#26364D] dark:bg-[#16243A] dark:text-[#A4B1C4]">
                    <th className="px-4 py-3">Date</th>
                    <th className="px-4 py-3">Merchant & Description</th>
                    <th className="px-4 py-3">Category</th>
                    <th className="px-4 py-3">Account</th>
                    <th className="px-4 py-3 text-right">Amount (INR)</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8F0] dark:divide-[#26364D]">
                  {filtered.map((tx) => {
                    const fromAccName = accounts.find((a) => a.id === tx.accountId)?.name ?? 'Account';
                    const toAccName = tx.toAccountId
                      ? accounts.find((a) => a.id === tx.toAccountId)?.name ?? 'Account'
                      : '';
                    const isSelfTx =
                      tx.type === 'TRANSFER' &&
                      (tx.accountId === tx.toAccountId ||
                        tx.tags.some((tag) => tag.toLowerCase() === 'self transaction'));
                    const accDisplay =
                      tx.toAccountId && (tx.type === 'TRANSFER' || tx.type === 'CREDIT_CARD_PAYMENT')
                        ? tx.accountId === tx.toAccountId
                          ? `${fromAccName} (Self)`
                          : `${fromAccName} → ${toAccName}`
                        : fromAccName;
                    const catLabel = tx.type === 'GOAL_FUNDING' ? 'Goal funding' :
                      tx.type === 'TRANSFER'
                        ? isSelfTx
                          ? 'Self Transaction'
                          : 'Internal Transfer'
                        : tx.type === 'CREDIT_CARD_PAYMENT'
                          ? 'Card Settlement'
                          : tx.splits?.length
                            ? tx.splits
                                .map(
                                  (s) =>
                                    `${categories.find((c) => c.id === s.categoryId)?.name ?? 'Split'} (${formatInrFromPaise(s.amountPaise, hideBalances)})`
                                )
                                .join(' · ')
                            : categories.find((c) => c.id === tx.categoryId)?.name ?? 'Uncategorized';

                    return (
                      <tr
                        key={tx.id}
                        className="transition-colors duration-150 hover:bg-[#F5F7FC] dark:hover:bg-[#16243A]/60"
                      >
                        <td className="font-mono-num px-4 py-3 whitespace-nowrap text-xs text-[#64748B] dark:text-[#A4B1C4]">
                          {formatShortDate(tx.date, dateFormat)}
                        </td>
                        <td className="px-4 py-3">
                          <div className="font-medium text-[#172033] dark:text-[#F3F6FC]">
                            {tx.merchant || tx.description}
                          </div>
                          <div className="text-xs text-[#64748B] dark:text-[#A4B1C4]">
                            {tx.description !== tx.merchant ? `${tx.description} · ` : ''}
                            {tx.paymentMethod}
                            {tx.source !== 'MANUAL' ? ` · ${tx.source.replace('_', ' ')}` : ''}
                            {tx.tags.length > 0 ? ` · ${tx.tags.join(', ')}` : ''}
                          </div>
                        </td>
                        <td className="px-4 py-3 text-xs text-[#172033] dark:text-[#F3F6FC]">
                          {catLabel}
                        </td>
                        <td className="px-4 py-3 text-xs text-[#64748B] dark:text-[#A4B1C4]">
                          {accDisplay}
                        </td>
                        <td
                          className={`font-mono-num px-4 py-3 text-right font-semibold whitespace-nowrap ${transactionTone(tx)}`}
                        >
{formatTransactionAmount(tx, hideBalances)}
                        </td>
                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          {tx.type === 'GOAL_FUNDING' ? <button type="button" onClick={() => onEdit(tx)} className="text-xs text-[var(--fw-secondary)] underline">Manage in Goals</button> : <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              disabled={!!busyId}
                              onClick={() => onEdit(tx)}
                              title="Edit transaction"
                              className="rounded-[8px] p-1.5 text-[#64748B] hover:bg-[#EEF2F9] hover:text-[#172033] disabled:opacity-40 dark:text-[#A4B1C4] dark:hover:bg-[#16243A] dark:hover:text-[#F3F6FC]"
                            >
                              <Edit3 className="h-3.5 w-3.5" />
                            </button>
                            {tx.type !== 'ADJUSTMENT' && (
                              <button
                                type="button"
                                disabled={!!busyId}
                                onClick={() => handleDuplicate(tx)}
                                title="Duplicate transaction"
                                className="rounded-[8px] p-1.5 text-[#64748B] hover:bg-[#EEF2F9] hover:text-[#172033] disabled:opacity-40 dark:text-[#A4B1C4] dark:hover:bg-[#16243A] dark:hover:text-[#F3F6FC]"
                              >
                                <Copy className="h-3.5 w-3.5" />
                              </button>
                            )}
                            <button
                              type="button"
                              disabled={!!busyId}
                              onClick={() => requestDelete(tx.id)}
                              title="Move to recycle bin"
                              className="rounded-[8px] p-1.5 text-[#64748B] hover:bg-[#DC2626]/10 hover:text-[#DC2626] disabled:opacity-40 dark:text-[#A4B1C4] dark:hover:bg-[#F87171]/15 dark:hover:text-[#F87171]"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>

      <dialog ref={deleteDialog} aria-labelledby="delete-transaction-title" onClose={() => setPendingDelete(null)}
        className="fixed inset-0 m-auto w-[min(18rem,calc(100%-2rem))] rounded-2xl border border-[var(--fw-border)] bg-[var(--fw-surface)] p-4 text-[var(--fw-text)] shadow-xl backdrop:bg-black/35">
        <h2 id="delete-transaction-title" className="text-base font-semibold">Delete transaction?</h2>
        <p className="mt-1 text-sm text-[var(--fw-text-muted)]">This will move it to the recycle bin.</p>
        <div className="mt-4 flex justify-end gap-2">
          <button type="button" className="rounded-lg border border-[var(--fw-border)] px-3 py-1.5 text-sm" onClick={() => deleteDialog.current?.close()}>Cancel</button>
          <button type="button" className="rounded-lg bg-red-600 px-3 py-1.5 text-sm font-semibold text-white" onClick={() => {
            const id = pendingDelete;
            deleteDialog.current?.close();
            if (id) void handleDelete(id);
          }}>Delete</button>
        </div>
      </dialog>
    </div>
  );
};
