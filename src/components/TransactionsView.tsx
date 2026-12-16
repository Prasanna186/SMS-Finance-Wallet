import { SwipeRow, CategoryIcon } from './MobileControls';
import { DuplicateReview } from './DuplicateReview.tsx';
import React, { useEffect, useMemo, useState } from 'react';
import {
  Calendar,
  CheckCircle2,
  Copy,
  Download,
  Edit3,
  FileText,
  Plus,
  Repeat,
  Search,
  Share2,
  Trash2,
  X,
} from 'lucide-react';
import type {
  AccountRecord,
  CategoryRecord,
  TransactionRecord,
  TransactionType,
} from '../../shared/types.ts';
import { buildTransactionsCsv } from '../../shared/financeEngine.ts';
import { api } from '../lib/api.ts';
import {
  formatAccountOptionLabel,
  formatInrFromPaise,
  formatShortDate,
} from '../lib/format.ts';
import { generateTransactionsLedgerPdf } from '../lib/pdfExport.ts';
import { isAndroidReportDevice, isReportCancelled, saveAndroidPdfReport, saveCsvReport, shareCsvReport, sharePdfReport } from '../lib/reportFiles.ts';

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
  initialFilterIds,
  initialCategoryId,
  onClearFilterIds,
  onClearCategoryFilter,
  onAddNew,
  onEdit,
  onRefresh,
}) => {
  const [bin, setBin] = useState<TransactionRecord[] | null>(null);
  const [min, setMin] = useState('');
  const [max, setMax] = useState('');
  const [source, setSource] = useState('');
  const [method, setMethod] = useState('');
  const narrowed = useMemo(() => transactions.filter(t =>
    (!source || source === t.source) && (!method || method === t.paymentMethod) &&
    (!min || t.amountPaise >= Math.round(Number(min) * 100)) &&
    (!max || t.amountPaise <= Math.round(Number(max) * 100))
  ), [transactions, min, max, method, source]);

  const resetFilters = () => {
    setMin(''); setMax(''); setSource(''); setMethod('');
    setSearch(''); setAccountFilter(''); setCategoryFilter(''); setTypeFilter('');
    setDateFrom(''); setDateTo(''); setUserPickedSort(false); setSortDir('date_desc');
    onClearCategoryFilter?.(); onClearFilterIds?.();
  };
  const [search, setSearch] = useState('');
  const [accountFilter, setAccountFilter] = useState('');
  const [categoryFilter, setCategoryFilter] = useState(initialCategoryId ?? '');
  const [typeFilter, setTypeFilter] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [sortDir, setSortDir] = useState<'date_desc' | 'amt_desc' | 'amt_asc' | 'relevance'>('date_desc');
  const [userPickedSort, setUserPickedSort] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);
  const [showExportModal, setShowExportModal] = useState(false);
  const [exportPreset, setExportPreset] = useState<
    'all' | 'this_month' | 'last_month' | 'last_30' | 'last_3m' | 'this_year' | 'custom'
  >('all');
  const [exportFromDate, setExportFromDate] = useState('');
  const [exportToDate, setExportToDate] = useState('');
  const [exportRespectFilters, setExportRespectFilters] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  useEffect(() => {
    setCategoryFilter(initialCategoryId ?? '');
  }, [initialCategoryId]);

  const categoryNameById = useMemo(
    () => new Map(categories.map((c) => [c.id, c.name])),
    [categories]
  );

  const hasSearchQuery = search.trim().length > 0;
  const effectiveSort = hasSearchQuery && !userPickedSort ? 'relevance' : sortDir;

  const filtered = useMemo(() => {
    let list = narrowed;
    if (initialFilterIds && initialFilterIds.length > 0) {
      const idSet = new Set(initialFilterIds);
      list = list.filter((t) => idSet.has(t.id));
    }
    if (dateFrom) {
      list = list.filter((t) => t.date >= dateFrom);
    }
    if (dateTo) {
      list = list.filter((t) => t.date <= dateTo);
    }
    if (accountFilter) {
      list = list.filter((t) => t.accountId === accountFilter || t.toAccountId === accountFilter);
    }
    if (categoryFilter) {
      list = list.filter(
        (t) =>
          t.categoryId === categoryFilter ||
          t.splits?.some((s) => s.categoryId === categoryFilter)
      );
    }
    if (typeFilter) {
      list = list.filter((t) => t.type === typeFilter);
    }

    const getCategoryNamesForTx = (t: TransactionRecord): string[] => {
      if (t.type === 'TRANSFER') return ['Internal Transfer', 'Transfer'];
      if (t.type === 'CREDIT_CARD_PAYMENT') return ['Card Settlement', 'Credit Card Payment'];
      if (t.type === 'ADJUSTMENT') return ['Reconciliation Adjustment', 'Adjustment'];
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

    if (effectiveSort === 'amt_desc') {
      scored.sort((a, b) => b.tx.amountPaise - a.tx.amountPaise);
    } else if (effectiveSort === 'amt_asc') {
      scored.sort((a, b) => a.tx.amountPaise - b.tx.amountPaise);
    } else if (effectiveSort === 'relevance' && hasSearchQuery) {
      scored.sort(
        (a, b) => b.score - a.score || b.tx.date.localeCompare(a.tx.date)
      );
    } else {
      scored.sort((a, b) => b.tx.date.localeCompare(a.tx.date));
    }

    return scored.map((entry) => entry.tx);
  }, [
    narrowed, transactions,
    initialFilterIds,
    dateFrom,
    dateTo,
    search,
    hasSearchQuery,
    accountFilter,
    categoryFilter,
    typeFilter,
    effectiveSort,
    categoryNameById,
  ]);

  const manageBin = async (id?: string, action: 'restore' | 'purge' = 'restore') => {
    if (id && action === 'purge' && !window.confirm('Delete permanently? This cannot be undone.')) return;
    setError(null);
    setStatusMsg(null);
    setBusyId(id ?? 'loading');
    try {
      if (id) {
        await api.manageRecycled(id, action);
        setStatusMsg(action === 'restore' ? 'Transaction restored.' : 'Permanently deleted.');
        onRefresh();
      }
      setBin(await api.recycled());
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update recycle bin.');
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (id: string) => {
    setError(null);
    setStatusMsg(null);
    setBusyId(id);
    try {
      await api.deleteTransaction(id);
      setStatusMsg('Moved to recycle bin. Balances recalculated.');
      if (bin) setBin(await api.recycled());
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

  const hasNonDateLedgerFilters = Boolean(
    hasSearchQuery ||
      accountFilter ||
      categoryFilter ||
      typeFilter ||
      (initialFilterIds && initialFilterIds.length > 0)
  );

  const hasActiveFilters = Boolean(hasNonDateLedgerFilters || dateFrom || dateTo);

  const computeExportPresetRange = (
    preset: 'all' | 'this_month' | 'last_month' | 'last_30' | 'last_3m' | 'this_year'
  ): { from: string; to: string } => {
    const now = new Date();
    const toIso = (d: Date) => {
      const yyyy = d.getFullYear();
      const mm = String(d.getMonth() + 1).padStart(2, '0');
      const dd = String(d.getDate()).padStart(2, '0');
      return `${yyyy}-${mm}-${dd}`;
    };
    if (preset === 'all') {
      return { from: '', to: '' };
    }
    if (preset === 'this_month') {
      return {
        from: toIso(new Date(now.getFullYear(), now.getMonth(), 1)),
        to: toIso(now),
      };
    }
    if (preset === 'last_month') {
      return {
        from: toIso(new Date(now.getFullYear(), now.getMonth() - 1, 1)),
        to: toIso(new Date(now.getFullYear(), now.getMonth(), 0)),
      };
    }
    if (preset === 'last_30') {
      const start = new Date(now);
      start.setDate(start.getDate() - 29);
      return { from: toIso(start), to: toIso(now) };
    }
    if (preset === 'last_3m') {
      const start = new Date(now.getFullYear(), now.getMonth() - 2, 1);
      return { from: toIso(start), to: toIso(now) };
    }
    return {
      from: toIso(new Date(now.getFullYear(), 0, 1)),
      to: toIso(now),
    };
  };

  const openExportDialog = () => {
    setError(null);
    setStatusMsg(null);
    if (dateFrom || dateTo) {
      setExportPreset('custom');
      setExportFromDate(dateFrom);
      setExportToDate(dateTo);
    } else {
      setExportPreset('all');
      setExportFromDate('');
      setExportToDate('');
    }
    setExportRespectFilters(hasNonDateLedgerFilters);
    setShowExportModal(true);
  };

  const handleSelectExportPreset = (
    preset: 'all' | 'this_month' | 'last_month' | 'last_30' | 'last_3m' | 'this_year' | 'custom'
  ) => {
    setExportPreset(preset);
    if (preset === 'custom') return;
    const range = computeExportPresetRange(preset);
    setExportFromDate(range.from);
    setExportToDate(range.to);
  };

  const isExportDateRangeInvalid = Boolean(
    exportFromDate && exportToDate && exportFromDate > exportToDate
  );

  const exportTransactionsList = useMemo(() => {
    if (isExportDateRangeInvalid) return [];
    let list = transactions;
    if (exportRespectFilters) {
      list = narrowed;
      if (initialFilterIds && initialFilterIds.length > 0) {
        const idSet = new Set(initialFilterIds);
        list = list.filter((t) => idSet.has(t.id));
      }
      if (accountFilter) {
        list = list.filter((t) => t.accountId === accountFilter || t.toAccountId === accountFilter);
      }
      if (categoryFilter) {
        list = list.filter(
          (t) =>
            t.categoryId === categoryFilter ||
            t.splits?.some((s) => s.categoryId === categoryFilter)
        );
      }
      if (typeFilter) {
        list = list.filter((t) => t.type === typeFilter);
      }
      if (hasSearchQuery) {
        list = list.filter((t) => {
          const catNames = t.splits?.length
            ? t.splits.map((s) => categoryNameById.get(s.categoryId) ?? '').filter(Boolean)
            : [t.categoryId ? categoryNameById.get(t.categoryId) ?? '' : 'Uncategorized'];
          return getTransactionSearchScore(t, catNames, search) > 0;
        });
      }
    }
    if (exportFromDate) {
      list = list.filter((t) => t.date >= exportFromDate);
    }
    if (exportToDate) {
      list = list.filter((t) => t.date <= exportToDate);
    }
    return [...list].sort(
      (a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt)
    );
  }, [
    narrowed, transactions,
    isExportDateRangeInvalid,
    exportRespectFilters,
    initialFilterIds,
    accountFilter,
    categoryFilter,
    typeFilter,
    hasSearchQuery,
    categoryNameById,
    search,
    exportFromDate,
    exportToDate,
  ]);

  const exportSummary = useMemo(() => {
    let incomePaise = 0;
    let expensePaise = 0;
    for (const tx of exportTransactionsList) {
      if (tx.type === 'INCOME' || tx.type === 'REFUND') {
        incomePaise += tx.amountPaise;
      } else if (tx.type === 'EXPENSE') {
        expensePaise += tx.amountPaise;
      }
    }
    return { incomePaise, expensePaise };
  }, [exportTransactionsList]);

  useEffect(() => {
    if (!showExportModal) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShowExportModal(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [showExportModal]);

  const handleConfirmExportCsv = async (share = false) => {
    setError(null);
    setStatusMsg(null);
    if (isExportDateRangeInvalid) {
      setError('Start date cannot be after end date.');
      return;
    }
    if (exportTransactionsList.length === 0) {
      setError('No transactions found in the selected date range to export.');
      return;
    }
    setExporting(true);
    try {
      const csv = buildTransactionsCsv(exportTransactionsList, accounts, categories);
      const dateStamp = new Date().toISOString().slice(0, 10);
      const rangeSuffix =
        exportFromDate && exportToDate
          ? `${exportFromDate}-to-${exportToDate}`
          : exportFromDate
            ? `from-${exportFromDate}`
            : exportToDate
              ? `until-${exportToDate}`
              : `all-${dateStamp}`;
      const filename = `sms-finance-wallet-transactions-${rangeSuffix}.csv`;
      if (share) await shareCsvReport(filename, csv);
      else await saveCsvReport(filename, csv);
      setShowExportModal(false);
      if (share) {
        setStatusMsg('Share sheet opened for the CSV report.');
        return;
      }
      setStatusMsg(
        `Exported ${exportTransactionsList.length} transaction${
          exportTransactionsList.length === 1 ? '' : 's'
        } to CSV.`
      );
    } catch (err) {
      if (isReportCancelled(err)) return;
      setError(err instanceof Error ? err.message : 'Unable to export CSV report.');
    } finally {
      setExporting(false);
    }
  };

  const handleConfirmExportPdf = async (share = false) => {
    setError(null);
    setStatusMsg(null);
    if (isExportDateRangeInvalid) {
      setError('Start date cannot be after end date.');
      return;
    }
    if (exportTransactionsList.length === 0) {
      setError('No transactions found in the selected date range to export.');
      return;
    }
    setExporting(true);
    try {
      const result = generateTransactionsLedgerPdf({
        transactions: exportTransactionsList,
        accounts,
        categories,
        startDate: exportFromDate,
        endDate: exportToDate,
        dateFormat,
        hideBalances,
        returnBase64: share || isAndroidReportDevice(),
      });
      if (share && result.base64) await sharePdfReport(result.fileName, result.base64);
      else if (result.base64) await saveAndroidPdfReport(result.fileName, result.base64);
      setShowExportModal(false);
      if (share) {
        setStatusMsg('Share sheet opened for the PDF report.');
        return;
      }
      setStatusMsg(
        `Exported ${result.transactionCount} transaction${
          result.transactionCount === 1 ? '' : 's'
        } to PDF (${result.fileName}).`
      );
    } catch (err) {
      if (isReportCancelled(err)) return;
      setError(err instanceof Error ? err.message : 'Unable to export PDF report.');
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-xl font-semibold text-[#172033] dark:text-[#F3F6FC]">
            Transaction Ledger
          </h1>
          <p className="text-sm text-[#64748B] dark:text-[#A4B1C4]">
            <span className="sm:hidden">Swipe right to edit or left for Recycle.</span><span className="hidden sm:inline">Search, filter and export your activity.</span>
          </p>
        </div>
        <div className="grid w-full grid-cols-3 gap-2 sm:flex sm:w-auto sm:flex-wrap sm:items-center sm:gap-2.5">
          <button
            type="button"
            disabled={exporting || transactions.length === 0}
            onClick={openExportDialog}
            title="Select date range to list and export transactions as CSV or PDF"
            className="fw-btn-secondary inline-flex min-h-[40px] items-center justify-center gap-1.5 px-2.5 py-2 text-xs sm:px-3.5 sm:text-sm disabled:opacity-50"
          >
            <Download className="h-3.5 w-3.5 shrink-0 sm:h-4 sm:w-4" />
            <span className="truncate">{exporting ? 'Export...' : 'Export'}</span>
            <span className="hidden sm:inline">CSV / PDF</span>
          </button>
          <button
            type="button"
            onClick={() => onAddNew('TRANSFER')}
            className="fw-btn-secondary inline-flex min-h-[40px] items-center justify-center gap-1.5 px-2.5 py-2 text-xs sm:px-3.5 sm:text-sm"
          >
            <Repeat className="h-3.5 w-3.5 shrink-0 text-[var(--fw-secondary)] sm:h-4 sm:w-4 dark:text-[var(--fw-secondary)]" />
            <span className="truncate sm:hidden">Self Tx</span>
            <span className="hidden sm:inline">Self Transaction</span>
          </button>
          <button
            type="button"
            onClick={() => onAddNew('EXPENSE')}
            className="fw-btn-primary inline-flex min-h-[40px] items-center justify-center gap-1.5 px-2.5 py-2 text-xs sm:px-4 sm:text-sm"
          >
            <Plus className="h-3.5 w-3.5 shrink-0 sm:h-4 sm:w-4" />
            <span className="sm:hidden">Add</span>
            <span className="hidden sm:inline">Add Transaction</span>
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

      <DuplicateReview transactions={transactions} accounts={accounts} categories={categories}
        hidden={hideBalances} dateFormat={dateFormat} busy={!!busyId} onEdit={onEdit} onRecycle={handleDelete} />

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

      <div className="flex justify-between text-sm">
        <button className="fw-btn-secondary px-3 py-2" disabled={!!busyId} onClick={() => bin ? setBin(null) : void manageBin()}>
          {bin ? 'Close recycle bin' : 'Recycle bin'}
        </button>
        <button className="px-3 text-blue-600 dark:text-blue-400" onClick={resetFilters}>Reset filters</button>
      </div>
      {bin && <section className="fw-card space-y-3 p-4 text-sm">
        <h2 className="font-semibold">Recycle bin ({bin.length})</h2>
        <p className="text-xs">Deleted entries stay here until restored or permanently deleted. They are excluded from balances and exports.</p>
        {bin.map(t => <div key={t.id} className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-400/20 pt-3">
          <div className="min-w-0 break-words">
            <strong>{t.merchant || t.description || t.type}</strong>
            <div className="text-xs">{formatShortDate(t.date, dateFormat)} · {accounts.find(a => a.id === t.accountId)?.name} · {formatInrFromPaise(t.amountPaise, hideBalances)}</div>
          </div>
          <div className="flex gap-3 text-xs font-medium">
            <button className="py-3 text-blue-600 dark:text-blue-400" disabled={!!busyId} onClick={() => manageBin(t.id)}>Restore</button>
            <button className="py-3 text-red-600 dark:text-red-400" disabled={!!busyId} onClick={() => manageBin(t.id, 'purge')}>Delete forever</button>
          </div>
        </div>)}
      </section>}

      {/* Filters Bar */}
      <div className="fw-card space-y-2.5 p-4">
          <div className="relative">
            <Search className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-[#64748B] dark:text-[#A4B1C4]" />
            <input
              type="text"
              aria-label="Fuzzy search transactions"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                if (!e.target.value.trim()) {
                  setUserPickedSort(false);
                }
              }}
              placeholder="Search description, merchant, or category (fuzzy)..."
              className="fw-input w-full py-2 pr-9 pl-9 text-sm"
            />
            {search && (
              <button
                type="button"
                aria-label="Clear search"
                onClick={() => {
                  setSearch('');
                  setUserPickedSort(false);
                }}
                className="absolute top-2 right-2.5 rounded-[6px] p-0.5 text-[#64748B] hover:bg-[#EEF2F9] hover:text-[#172033] dark:text-[#A4B1C4] dark:hover:bg-[#16243A] dark:hover:text-[#F3F6FC]"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
        <details>
          <summary className="cursor-pointer py-3 text-sm font-semibold">
            Filters &amp; sorting {Boolean(min || max || source || method || accountFilter || categoryFilter || typeFilter || dateFrom || dateTo) && '· Active'}
          </summary>
          <div className="mb-3 grid gap-3 lg:grid-cols-3">
          <select
            value={accountFilter}
            onChange={(e) => setAccountFilter(e.target.value)}
            className="fw-input px-3 py-2 text-sm"
          >
            <option value="">All Accounts</option>
            {accounts.map((a) => (
              <option key={a.id} value={a.id}>
                {formatAccountOptionLabel(a)}
              </option>
            ))}
          </select>
          <select
            value={categoryFilter}
            onChange={(e) => {
              setCategoryFilter(e.target.value);
              if (!e.target.value) onClearCategoryFilter?.();
            }}
            className="fw-input px-3 py-2 text-sm"
          >
            <option value="">All Categories</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
          <div className="flex gap-2">
            <select
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value)}
              className="fw-input flex-1 px-2.5 py-2 text-sm"
            >
              <option value="">All Types</option>
              <option value="EXPENSE">Expense</option>
              <option value="INCOME">Income</option>
              <option value="TRANSFER">Self / Transfer</option>
              <option value="CREDIT_CARD_PAYMENT">Card Pay</option>
            </select>
            <select
              value={effectiveSort}
              onChange={(e) => {
                setSortDir(e.target.value as typeof sortDir);
                setUserPickedSort(true);
              }}
              className="fw-input px-2.5 py-2 text-sm"
            >
              {hasSearchQuery && <option value="relevance">Best Match</option>}
              <option value="date_desc">Newest</option>
              <option value="amt_desc">Highest ₹</option>
              <option value="amt_asc">Lowest ₹</option>
            </select>
          </div>
        </div>
        <div className="flex flex-col gap-2.5 border-t border-[#E2E8F0] pt-2.5 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:gap-3 dark:border-[#26364D]">
          <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
            <div className="flex items-center justify-between sm:justify-start">
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#64748B] dark:text-[#A4B1C4]">
                <Calendar className="h-3.5 w-3.5" />
                Date Range
              </span>
              {(dateFrom || dateTo) && (
                <button
                  type="button"
                  onClick={() => {
                    setDateFrom('');
                    setDateTo('');
                  }}
                  className="text-xs font-medium text-[var(--fw-secondary)] hover:underline sm:hidden dark:text-[var(--fw-secondary)]"
                >
                  Clear Dates
                </button>
              )}
            </div>
            <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-1.5 sm:flex sm:gap-2">
              <input
                type="date"
                aria-label="Filter from date"
                value={dateFrom}
                onChange={(e) => setDateFrom(e.target.value)}
                className="fw-input min-w-0 px-2.5 py-1.5 text-xs"
              />
              <span className="text-center text-xs text-[#64748B] dark:text-[#A4B1C4]">to</span>
              <input
                type="date"
                aria-label="Filter to date"
                value={dateTo}
                onChange={(e) => setDateTo(e.target.value)}
                className="fw-input min-w-0 px-2.5 py-1.5 text-xs"
              />
            </div>
            {(dateFrom || dateTo) && (
              <button
                type="button"
                onClick={() => {
                  setDateFrom('');
                  setDateTo('');
                }}
                className="hidden text-xs font-medium text-[var(--fw-secondary)] hover:underline sm:inline dark:text-[var(--fw-secondary)]"
              >
                Clear Dates
              </button>
            )}
          </div>
          <span className="font-mono-num text-xs text-[#64748B] dark:text-[#A4B1C4]">
            Showing {filtered.length} of {transactions.length} entries
          </span>
        </div>
        <div className="grid grid-cols-2 gap-2 pt-3 sm:grid-cols-4">
          <input className="fw-input min-w-0 text-xs" type="number" step="0.01" min="0" placeholder="Min INR" aria-label="Minimum INR" value={min} onChange={e => setMin(e.target.value)} />
          <input className="fw-input min-w-0 text-xs" type="number" step="0.01" min="0" placeholder="Max INR" aria-label="Maximum INR" value={max} onChange={e => setMax(e.target.value)} />
          <select className="fw-input min-w-0 text-xs" aria-label="Source" value={source} onChange={e => setSource(e.target.value)}>
            <option value="">All sources</option>
            {[...new Set(transactions.map(t => t.source))].sort().map(v => <option key={v} value={v}>{v.replaceAll('_', ' ')}</option>)}
          </select>
          <select className="fw-input min-w-0 text-xs" aria-label="Payment method" value={method} onChange={e => setMethod(e.target.value)}>
            <option value="">All methods</option>
            {[...new Set(transactions.map(t => t.paymentMethod))].sort().map(v => <option key={v}>{v}</option>)}
          </select>
        </div>
        {min && max && Number(min) > Number(max) && <p role="alert" className="text-xs text-red-500">Minimum exceeds maximum.</p>}
        </details>
        {hasSearchQuery && (
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#64748B] dark:text-[#A4B1C4]">
            <span>
              Fuzzy matching across descriptions, merchants, and categories:{' '}
              <strong className="font-mono-num text-[#172033] dark:text-[#F3F6FC]">
                {filtered.length}
              </strong>{' '}
              result{filtered.length === 1 ? '' : 's'}
            </span>
            <button
              type="button"
              onClick={() => {
                setSearch('');
                setUserPickedSort(false);
              }}
              className="font-medium text-[var(--fw-secondary)] hover:underline dark:text-[var(--fw-secondary)]"
            >
              Clear Search
            </button>
          </div>
        )}
      </div>

      {/* High-Density Financial Data Grid (Desktop) & Mobile Card List */}
      <div className="fw-card overflow-hidden">
        {filtered.length === 0 ? (
          <div className="space-y-2 p-10 text-center text-sm text-[#64748B] dark:text-[#A4B1C4]">
            <p>No transactions match the current filters.</p>
            {(hasSearchQuery || accountFilter || categoryFilter || typeFilter || dateFrom || dateTo) && (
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
            {/* Mobile Stacked Transactions */}
            <div className="divide-y divide-[#E2E8F0] md:hidden dark:divide-[#26364D]">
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
                const catLabel =
                  tx.type === 'TRANSFER'
                    ? isSelfTx
                      ? 'Self Transaction'
                      : 'Internal Transfer'
                    : tx.type === 'CREDIT_CARD_PAYMENT'
                      ? 'Card Settlement'
                      : tx.splits?.length
                        ? 'Split Expense'
                        : categories.find((c) => c.id === tx.categoryId)?.name ?? 'Uncategorized';

                return (
                  <SwipeRow key={tx.id} disabled={!!busyId} edit={() => onEdit(tx)} remove={() => void handleDelete(tx.id)}>
                    <div className="flex items-start justify-between gap-3">
                      <CategoryIcon name={catLabel} color={categories.find(c=>c.id===tx.categoryId)?.color}/>
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-sm font-medium text-[#172033] dark:text-[#F3F6FC]">
                          {tx.merchant || tx.description}
                        </div>
                        <div className="mt-0.5 text-xs text-[#64748B] dark:text-[#A4B1C4]">
                          {formatShortDate(tx.date, dateFormat)} · {catLabel} · {accDisplay}
                        </div>
                      </div>
                      <div
                        className={`font-mono-num shrink-0 text-sm font-semibold ${
                          tx.type === 'INCOME' || tx.type === 'REFUND'
                            ? 'fw-text-income'
                            : tx.type === 'TRANSFER' || tx.type === 'CREDIT_CARD_PAYMENT'
                              ? 'fw-text-transfer'
                              : 'fw-text-expense'
                        }`}
                      >
                        {tx.type === 'INCOME' || tx.type === 'REFUND'
                          ? formatInrFromPaise(tx.amountPaise, hideBalances, true)
                          : tx.type === 'EXPENSE'
                            ? `-${formatInrFromPaise(tx.amountPaise, hideBalances)}`
                            : formatInrFromPaise(tx.amountPaise, hideBalances)}
                      </div>
                    </div>
                    <div className="flex items-center justify-between text-xs text-[#64748B] dark:text-[#A4B1C4]">
                      <span className="truncate">{tx.paymentMethod}</span>
                      <div className="inline-flex items-center gap-1 [&>button]:size-10 [&>button]:grid [&>button]:place-items-center">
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
                          onClick={() => handleDelete(tx.id)}
                          title="Move to recycle bin"
                          className="rounded-[8px] p-1.5 text-[#64748B] hover:bg-[#DC2626]/10 hover:text-[#DC2626] disabled:opacity-40 dark:text-[#A4B1C4] dark:hover:bg-[#F87171]/15 dark:hover:text-[#F87171]"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  </SwipeRow>
                );
              })}
            </div>

            {/* Desktop Table */}
            <div className="hidden overflow-x-auto md:block">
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
                    const catLabel =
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
                          className={`font-mono-num px-4 py-3 text-right font-semibold whitespace-nowrap ${
                            tx.type === 'INCOME' || tx.type === 'REFUND'
                              ? 'fw-text-income'
                              : tx.type === 'TRANSFER' || tx.type === 'CREDIT_CARD_PAYMENT'
                                ? 'fw-text-transfer'
                                : 'fw-text-expense'
                          }`}
                        >
                          {tx.type === 'INCOME' || tx.type === 'REFUND'
                            ? formatInrFromPaise(tx.amountPaise, hideBalances, true)
                            : tx.type === 'EXPENSE'
                              ? `-${formatInrFromPaise(tx.amountPaise, hideBalances)}`
                              : formatInrFromPaise(tx.amountPaise, hideBalances)}
                        </td>
                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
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
                              onClick={() => handleDelete(tx.id)}
                              title="Move to recycle bin"
                              className="rounded-[8px] p-1.5 text-[#64748B] hover:bg-[#DC2626]/10 hover:text-[#DC2626] disabled:opacity-40 dark:text-[#A4B1C4] dark:hover:bg-[#F87171]/15 dark:hover:text-[#F87171]"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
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

      {/* Export CSV Date Range & Preview Modal */}
      {showExportModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-[2px]"
          onClick={() => setShowExportModal(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="export-csv-modal-title"
            className="fw-card flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div className="flex items-start justify-between gap-4 border-b border-[#E2E8F0] px-5 py-4 dark:border-[#26364D]">
              <div>
                <h2
                  id="export-csv-modal-title"
                  className="font-display text-lg font-semibold text-[#172033] dark:text-[#F3F6FC]"
                >
                  Export Transactions (CSV &amp; PDF)
                </h2>
                <p className="mt-0.5 text-xs text-[#64748B] dark:text-[#A4B1C4]">
                  Choose a timespan to list all matching transactions and export as CSV or PDF.
                </p>
              </div>
              <button
                type="button"
                aria-label="Close export modal"
                onClick={() => setShowExportModal(false)}
                className="rounded-[8px] p-1.5 text-[#64748B] hover:bg-[#EEF2F9] hover:text-[#172033] dark:text-[#A4B1C4] dark:hover:bg-[#16243A] dark:hover:text-[#F3F6FC]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Modal Body */}
            <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
              {/* Timespan Presets */}
              <p className="text-xs text-[#64748B] dark:text-[#A4B1C4]">
                CSV files include amounts, references and notes even when balances are hidden. Share only with trusted recipients.
              </p>
              {error && <p role="alert" className="text-xs text-red-600 dark:text-red-400">{error}</p>}
              <div>
                <div className="mb-2 text-xs font-medium text-[#64748B] dark:text-[#A4B1C4]">
                  Timespan Preset
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {(
                    [
                      { id: 'all', label: 'All Dates' },
                      { id: 'this_month', label: 'This Month' },
                      { id: 'last_month', label: 'Last Month' },
                      { id: 'last_30', label: 'Last 30 Days' },
                      { id: 'last_3m', label: 'Last 3 Months' },
                      { id: 'this_year', label: 'This Year' },
                      { id: 'custom', label: 'Custom Range' },
                    ] as const
                  ).map((preset) => (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => handleSelectExportPreset(preset.id)}
                      className={`rounded-[8px] border px-3 py-1.5 text-xs font-medium transition-colors ${
                        exportPreset === preset.id
                          ? 'border-[var(--fw-secondary)] bg-[var(--fw-secondary)]/10 text-[var(--fw-primary)] dark:border-[var(--fw-secondary)] dark:bg-[var(--fw-secondary)]/15 dark:text-[var(--fw-primary)]'
                          : 'border-[#E2E8F0] bg-white text-[#64748B] hover:text-[#172033] dark:border-[#26364D] dark:bg-[#101C2E] dark:text-[#A4B1C4] dark:hover:text-[#F3F6FC]'
                      }`}
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* From & To Date Inputs */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-[#64748B] dark:text-[#A4B1C4]">
                    From Date
                  </label>
                  <input
                    type="date"
                    value={exportFromDate}
                    onChange={(e) => {
                      setExportPreset('custom');
                      setExportFromDate(e.target.value);
                    }}
                    className="fw-input w-full px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-[#64748B] dark:text-[#A4B1C4]">
                    To Date
                  </label>
                  <input
                    type="date"
                    value={exportToDate}
                    onChange={(e) => {
                      setExportPreset('custom');
                      setExportToDate(e.target.value);
                    }}
                    className="fw-input w-full px-3 py-2 text-sm"
                  />
                </div>
              </div>

              {hasNonDateLedgerFilters && (
                <label className="flex items-center gap-2 text-xs text-[#172033] dark:text-[#F3F6FC]">
                  <input
                    type="checkbox"
                    checked={exportRespectFilters}
                    onChange={(e) => setExportRespectFilters(e.target.checked)}
                    className="h-4 w-4 rounded border-[#E2E8F0] accent-[var(--fw-secondary)]"
                  />
                  Apply active ledger filters (account, category, type, or search)
                </label>
              )}

              {isExportDateRangeInvalid && (
                <div className="rounded-[10px] border border-[#DC2626]/30 bg-[#DC2626]/10 px-3.5 py-2.5 text-xs text-[#DC2626] dark:border-[#F87171]/30 dark:bg-[#F87171]/10 dark:text-[#F87171]">
                  From Date cannot be later than To Date. Please select a valid timespan.
                </div>
              )}

              {/* Summary Strip */}
              <div className="grid grid-cols-2 gap-3 border-y border-[#E2E8F0] py-3 sm:grid-cols-4 dark:border-[#26364D]">
                <div>
                  <div className="text-[11px] font-medium text-[#64748B] dark:text-[#A4B1C4]">
                    Transactions
                  </div>
                  <div className="font-mono-num mt-0.5 text-sm font-semibold text-[#172033] dark:text-[#F3F6FC]">
                    {exportTransactionsList.length}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] font-medium text-[#64748B] dark:text-[#A4B1C4]">
                    Income
                  </div>
                  <div className="font-mono-num fw-text-income mt-0.5 text-sm font-semibold">
                    {formatInrFromPaise(exportSummary.incomePaise, hideBalances)}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] font-medium text-[#64748B] dark:text-[#A4B1C4]">
                    Expenses
                  </div>
                  <div className="font-mono-num fw-text-expense mt-0.5 text-sm font-semibold">
                    {formatInrFromPaise(exportSummary.expensePaise, hideBalances)}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] font-medium text-[#64748B] dark:text-[#A4B1C4]">
                    Timespan
                  </div>
                  <div className="font-mono-num mt-0.5 truncate text-xs font-medium text-[#172033] dark:text-[#F3F6FC]">
                    {exportFromDate || exportToDate
                      ? `${exportFromDate ? formatShortDate(exportFromDate, dateFormat) : 'Start'} – ${
                          exportToDate ? formatShortDate(exportToDate, dateFormat) : 'Present'
                        }`
                      : 'All recorded dates'}
                  </div>
                </div>
              </div>

              {/* Listed Transactions Preview */}
              <div className="overflow-hidden rounded-[12px] border border-[#E2E8F0] dark:border-[#26364D]">
                {exportTransactionsList.length === 0 ? (
                  <div className="px-4 py-8 text-center text-xs text-[#64748B] dark:text-[#A4B1C4]">
                    No transactions found in the selected date range.
                  </div>
                ) : (
                  <div className="max-h-[280px] overflow-y-auto">
                    <table className="w-full border-collapse text-left text-xs">
                      <thead className="sticky top-0 border-b border-[#E2E8F0] bg-[#EEF2F9] text-[11px] font-medium text-[#64748B] dark:border-[#26364D] dark:bg-[#16243A] dark:text-[#A4B1C4]">
                        <tr>
                          <th className="px-3 py-2.5">Date</th>
                          <th className="px-3 py-2.5">Merchant &amp; Description</th>
                          <th className="hidden px-3 py-2.5 sm:table-cell">Category</th>
                          <th className="hidden px-3 py-2.5 sm:table-cell">Account</th>
                          <th className="px-3 py-2.5 text-right">Amount</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#E2E8F0] dark:divide-[#26364D]">
                        {exportTransactionsList.map((tx) => {
                          const fromAccName =
                            accounts.find((a) => a.id === tx.accountId)?.name ?? 'Account';
                          const toAccName = tx.toAccountId
                            ? accounts.find((a) => a.id === tx.toAccountId)?.name ?? 'Account'
                            : '';
                          const isSelfTx =
                            tx.type === 'TRANSFER' &&
                            (tx.accountId === tx.toAccountId ||
                              tx.tags.some((tag) => tag.toLowerCase() === 'self transaction'));
                          const accDisplay =
                            tx.toAccountId &&
                            (tx.type === 'TRANSFER' || tx.type === 'CREDIT_CARD_PAYMENT')
                              ? tx.accountId === tx.toAccountId
                                ? `${fromAccName} (Self)`
                                : `${fromAccName} → ${toAccName}`
                              : fromAccName;
                          const catDisplay =
                            tx.type === 'TRANSFER'
                              ? isSelfTx
                                ? 'Self Transaction'
                                : 'Internal Transfer'
                              : tx.type === 'CREDIT_CARD_PAYMENT'
                                ? 'Card Settlement'
                                : tx.splits?.length
                                  ? 'Split Expense'
                                  : categories.find((c) => c.id === tx.categoryId)?.name ??
                                    'Uncategorized';

                          return (
                            <tr
                              key={tx.id}
                              className="hover:bg-[#F5F7FC] dark:hover:bg-[#16243A]/60"
                            >
                              <td className="font-mono-num px-3 py-2 whitespace-nowrap text-[#64748B] dark:text-[#A4B1C4]">
                                {formatShortDate(tx.date, dateFormat)}
                              </td>
                              <td className="max-w-[200px] truncate px-3 py-2 font-medium text-[#172033] dark:text-[#F3F6FC]">
                                {tx.merchant || tx.description}
                              </td>
                              <td className="hidden px-3 py-2 text-[#64748B] sm:table-cell dark:text-[#A4B1C4]">
                                {catDisplay}
                              </td>
                              <td className="hidden px-3 py-2 text-[#64748B] sm:table-cell dark:text-[#A4B1C4]">
                                {accDisplay}
                              </td>
                              <td
                                className={`font-mono-num px-3 py-2 text-right font-semibold whitespace-nowrap ${
                                  tx.type === 'INCOME' || tx.type === 'REFUND'
                                    ? 'fw-text-income'
                                    : tx.type === 'TRANSFER' || tx.type === 'CREDIT_CARD_PAYMENT'
                                      ? 'fw-text-transfer'
                                      : 'fw-text-expense'
                                }`}
                              >
                                {tx.type === 'INCOME' || tx.type === 'REFUND'
                                  ? formatInrFromPaise(tx.amountPaise, hideBalances, true)
                                  : tx.type === 'EXPENSE'
                                    ? `-${formatInrFromPaise(tx.amountPaise, hideBalances)}`
                                    : formatInrFromPaise(tx.amountPaise, hideBalances)}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>

            {/* Modal Footer */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#E2E8F0] px-5 py-3.5 dark:border-[#26364D]">
              <button
                type="button"
                disabled={isExportDateRangeInvalid}
                onClick={() => {
                  setDateFrom(exportFromDate);
                  setDateTo(exportToDate);
                  setShowExportModal(false);
                }}
                className="text-xs font-medium text-[var(--fw-secondary)] hover:underline disabled:opacity-40 dark:text-[var(--fw-secondary)]"
              >
                Apply Date Range to Ledger
              </button>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowExportModal(false)}
                  className="fw-btn-secondary px-3.5 py-2 text-xs"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={
                    exporting || isExportDateRangeInvalid || exportTransactionsList.length === 0
                  }
                  onClick={() => void handleConfirmExportCsv()}
                  className="fw-btn-secondary inline-flex items-center gap-1.5 px-3.5 py-2 text-xs disabled:opacity-50"
                >
                  <Download className="h-3.5 w-3.5" />
                  {exporting
                    ? 'Exporting...'
                    : `Export CSV (${exportTransactionsList.length})`}
                </button>
                <button
                  type="button"
                  disabled={
                    exporting || isExportDateRangeInvalid || exportTransactionsList.length === 0
                  }
                  onClick={() => void handleConfirmExportCsv(true)}
                  className="fw-btn-secondary inline-flex items-center gap-1.5 px-3.5 py-2 text-xs disabled:opacity-50"
                >
                  <Share2 className="h-3.5 w-3.5" /> Share CSV
                </button>
                <button
                  type="button"
                  disabled={
                    exporting || isExportDateRangeInvalid || exportTransactionsList.length === 0
                  }
                  onClick={() => void handleConfirmExportPdf(true)}
                  className="fw-btn-secondary inline-flex items-center gap-1.5 px-3.5 py-2 text-xs disabled:opacity-50"
                >
                  <Share2 className="h-3.5 w-3.5" /> Share PDF
                </button>
                <button
                  type="button"
                  disabled={
                    exporting || isExportDateRangeInvalid || exportTransactionsList.length === 0
                  }
                  onClick={() => void handleConfirmExportPdf()}
                  className="fw-btn-primary inline-flex items-center gap-1.5 px-4 py-2 text-xs disabled:opacity-50"
                >
                  <FileText className="h-3.5 w-3.5" />
                  {exporting
                    ? 'Exporting...'
                    : `Export PDF (${exportTransactionsList.length})`}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
