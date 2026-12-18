import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Loader2, Plus, Sparkles, Trash2, X } from 'lucide-react';
import type {
  AccountRecord,
  CategoryRecord,
  TransactionRecord,
  TransactionType,
} from '../../shared/types.ts';
import { api } from '../lib/api.ts';
import { matchMerchantCategory } from '../../shared/financeEngine.ts';
import { ForeignCurrencyInput } from './ForeignCurrencyInput';
import { formatAccountOptionLabel } from '../lib/format.ts';
import { SwipeToSave } from './SwipeToSave';
import { TransactionTimeInput } from './TransactionTimeInput';

interface TransactionModalProps {
  accounts: AccountRecord[];
  categories: CategoryRecord[];
  editingTx?: TransactionRecord | null;
  initialType?: TransactionType;
  onClose: () => void;
  onSaved: () => void;
  onGoToAccounts?: () => void;
}

export const TransactionModal: React.FC<TransactionModalProps> = ({
  accounts,
  categories,
  editingTx,
  initialType = 'EXPENSE',
  onClose,
  onSaved,
  onGoToAccounts,
}) => {
  const [txType, setTxType] = useState<TransactionType>(editingTx?.type ?? initialType);
  const [amountInr, setAmountInr] = useState(
    editingTx ? String(editingTx.amountPaise / 100) : ''
  );
  const [date, setDate] = useState(
    editingTx?.date.slice(0, 10) ?? new Date().toLocaleDateString('sv-SE')
  );
  const [time, setTime] = useState(editingTx?.time ?? (editingTx ? '' : new Date().toTimeString().slice(0, 5)));
  const [accountId, setAccountId] = useState(
    editingTx?.accountId ?? accounts[0]?.id ?? ''
  );
  const [toAccountId, setToAccountId] = useState(
    editingTx?.toAccountId ??
      (initialType === 'TRANSFER'
        ? accounts[0]?.id ?? ''
        : accounts[1]?.id ?? accounts[0]?.id ?? '')
  );
  const [categoryId, setCategoryId] = useState(
    editingTx?.categoryId ??
      categories.find((c) => c.kind === (txType === 'INCOME' ? 'INCOME' : 'EXPENSE'))?.id ??
      ''
  );
  const [merchant, setMerchant] = useState(editingTx?.merchant ?? '');
  const [description, setDescription] = useState(editingTx?.description ?? '');
  const [paymentMethod, setPaymentMethod] = useState(editingTx?.paymentMethod ?? 'UPI');
  const [tagsInput, setTagsInput] = useState(editingTx?.tags.join(', ') ?? '');
  const [notes, setNotes] = useState(editingTx?.notes ?? '');
  const [fxDetails, setFxDetails] = useState('');
  const [useSplit, setUseSplit] = useState(Boolean(editingTx?.splits?.length));
  const [splits, setSplits] = useState<Array<{ categoryId: string; amountInr: string }>>(
    editingTx?.splits?.map((s) => ({
      categoryId: s.categoryId,
      amountInr: String(s.amountPaise / 100),
    })) ?? [
      { categoryId: categories.find((c) => c.kind === 'EXPENSE')?.id ?? '', amountInr: '' },
      { categoryId: categories.find((c) => c.kind === 'EXPENSE')?.id ?? '', amountInr: '' },
    ]
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [aiBusy, setAiBusy] = useState(false);
  const [aiSuggestion, setAiSuggestion] = useState<{
    categoryId: string;
    categoryName: string;
    confidence: 'HIGH' | 'MEDIUM' | 'LOW';
    reasoning: string;
  } | null>(null);
  const [aiError, setAiError] = useState<string | null>(null);
  const [manualCategoryPicked, setManualCategoryPicked] = useState(false);
  const [quickCreatedAccounts, setQuickCreatedAccounts] = useState<AccountRecord[]>([]);
  const [creatingDefaultAccount, setCreatingDefaultAccount] = useState(false);
  const [quickAccountError, setQuickAccountError] = useState<string | null>(null);
  const aiRequestSeqRef = useRef(0);
  const lastAutoKeyRef = useRef('');
  const dialogRef = useRef<HTMLDialogElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const previousOverflow = document.body.style.overflow;
    dialog.showModal();
    document.body.style.overflow = 'hidden';
    headingRef.current?.focus();
    return () => {
      if (dialog.open) dialog.close();
      document.body.style.overflow = previousOverflow;
      previousFocus?.focus();
    };
  }, []);

  const effectiveAccounts = useMemo(() => {
    if (quickCreatedAccounts.length === 0) return accounts;
    const seen = new Set(accounts.map((a) => a.id));
    return [...accounts, ...quickCreatedAccounts.filter((qa) => !seen.has(qa.id))];
  }, [accounts, quickCreatedAccounts]);

  const filteredCategories = useMemo(
    () =>
      categories.filter((c) =>
        txType === 'INCOME' || txType === 'REFUND' ? c.kind === 'INCOME' : c.kind === 'EXPENSE'
      ),
    [categories, txType]
  );

  const canAiCategorize =
    !useSplit &&
    (txType === 'EXPENSE' || txType === 'INCOME' || txType === 'REFUND') &&
    filteredCategories.length > 0;

  useEffect(() => {
    if (effectiveAccounts.length > 0 && !effectiveAccounts.some((a) => a.id === accountId)) {
      setAccountId(effectiveAccounts[0].id);
    }
    if (effectiveAccounts.length === 0) return;

    const toExists = effectiveAccounts.some((a) => a.id === toAccountId);
    if (!toExists) {
      const nextTo =
        txType === 'CREDIT_CARD_PAYMENT' && effectiveAccounts.length > 1
          ? effectiveAccounts.find((a) => a.id !== (accountId || effectiveAccounts[0]?.id))?.id ??
            effectiveAccounts[0]?.id ??
            ''
          : effectiveAccounts[0]?.id ?? '';
      if (nextTo && toAccountId !== nextTo) {
        setToAccountId(nextTo);
      }
    } else if (
      txType === 'CREDIT_CARD_PAYMENT' &&
      effectiveAccounts.length > 1 &&
      toAccountId === accountId
    ) {
      const altCard =
        effectiveAccounts.find((a) => a.type === 'CREDIT_CARD' && a.id !== accountId)?.id ??
        effectiveAccounts.find((a) => a.id !== accountId)?.id;
      if (altCard && altCard !== toAccountId) {
        setToAccountId(altCard);
      }
    }
  }, [effectiveAccounts, accountId, toAccountId, txType]);

  useEffect(() => {
    if (txType === 'TRANSFER' || txType === 'CREDIT_CARD_PAYMENT' || txType === 'ADJUSTMENT') {
      return;
    }
    if (!useSplit && filteredCategories.length > 0 && !filteredCategories.some((c) => c.id === categoryId)) {
      setCategoryId(filteredCategories[0].id);
    }
  }, [filteredCategories, categoryId, txType, useSplit]);

  const runAiCategorize = useCallback(
    async (explicit: boolean) => {
      if (!canAiCategorize) return;
      const trimmedDesc = description.trim();
      const trimmedMerchant = merchant.trim();
      if (!trimmedDesc && !trimmedMerchant) {
        if (explicit) {
          setAiError('Enter a merchant or description first for AI categorization.');
        }
        return;
      }

      const seq = ++aiRequestSeqRef.current;
      setAiBusy(true);
      setAiError(null);
      try {
        const numAmt = Number(amountInr);
        const result = await api.suggestTransactionCategory({
          description: trimmedDesc,
          merchant: trimmedMerchant || undefined,
          txType,
          amountInr: Number.isFinite(numAmt) && numAmt > 0 ? numAmt : undefined,
          categories: filteredCategories.map((c) => ({
            id: c.id,
            name: c.name,
            kind: c.kind,
            merchantKeywords: c.merchantKeywords,
          })),
        });
        if (seq !== aiRequestSeqRef.current) return;
        setCategoryId(result.categoryId);
        setManualCategoryPicked(false);
        setAiSuggestion({
          categoryId: result.categoryId,
          categoryName: result.categoryName,
          confidence: result.confidence,
          reasoning: result.reasoning,
        });
      } catch (err) {
        if (seq !== aiRequestSeqRef.current) return;
        setAiError(
          err instanceof Error ? err.message : 'Unable to suggest category right now.'
        );
      } finally {
        if (seq === aiRequestSeqRef.current) {
          setAiBusy(false);
        }
      }
    },
    [amountInr, canAiCategorize, description, filteredCategories, merchant, txType]
  );

  const matchedRuleCategory = useMemo(() => {
    if (!canAiCategorize) return undefined;
    const kind = txType === 'INCOME' || txType === 'REFUND' ? 'INCOME' : 'EXPENSE';
    return matchMerchantCategory(filteredCategories, `${merchant} ${description}`, kind);
  }, [canAiCategorize, txType, filteredCategories, merchant, description]);

  useEffect(() => {
    if (editingTx || manualCategoryPicked || !matchedRuleCategory) return;
    aiRequestSeqRef.current++;
    setAiBusy(false);
    setAiSuggestion(null);
    setCategoryId(matchedRuleCategory);
  }, [editingTx, manualCategoryPicked, matchedRuleCategory]);

  useEffect(() => {
    if (editingTx || !canAiCategorize || manualCategoryPicked || matchedRuleCategory) {
      return;
    }
    const combined = [merchant.trim(), description.trim()].filter(Boolean).join(' ');
    if (combined.length < 4) {
      return;
    }
    const autoKey = `${txType}|${merchant.trim().toLowerCase()}|${description.trim().toLowerCase()}`;
    if (lastAutoKeyRef.current === autoKey) {
      return;
    }

    const timer = window.setTimeout(() => {
      lastAutoKeyRef.current = autoKey;
      void runAiCategorize(false);
    }, 800);

    return () => {
      window.clearTimeout(timer);
    };
  }, [editingTx, canAiCategorize, manualCategoryPicked, matchedRuleCategory, merchant, description, txType, runAiCategorize]);

  const handleTypeChange = (next: TransactionType) => {
    setFxDetails('');
    setTxType(next);
    setAiSuggestion(null);
    setAiError(null);
    setManualCategoryPicked(false);
    lastAutoKeyRef.current = '';
    if (next !== 'EXPENSE') {
      setUseSplit(false);
    }
    const matching = categories.filter((c) =>
      next === 'INCOME' || next === 'REFUND' ? c.kind === 'INCOME' : c.kind === 'EXPENSE'
    );
    if (matching.length > 0) setCategoryId(matching[0].id);
  };

  const handleQuickCreateAccount = async () => {
    setQuickAccountError(null);
    setCreatingDefaultAccount(true);
    try {
      const res = await api.createAccount({
        name: 'Primary Bank Account',
        institution: 'Indian Bank / UPI',
        type: 'BANK',
        accountMask: '0001',
        openingBalanceInr: 0,
        includeInTotals: true,
      });
      setQuickCreatedAccounts((prev) => [...prev, res.account]);
      setAccountId(res.account.id);
      onSaved();
    } catch (err) {
      setQuickAccountError(
        err instanceof Error ? err.message : 'Unable to create primary account right now.'
      );
    } finally {
      setCreatingDefaultAccount(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const numAmt = Number(amountInr);
    const effectiveNotes = fxDetails ? [fxDetails, notes.trim()].filter(Boolean).join(' ') : notes;
    if (effectiveNotes.length > 500) { setError('Notes and currency details must fit within 500 characters.'); return; }
    if (!Number.isFinite(numAmt) || numAmt <= 0) {
      setError('Enter a valid amount greater than ₹0.');
      return;
    }
    if (!accountId) {
      setError('Please create or select an account first.');
      return;
    }

    if (!editingTx && txType === 'CREDIT_CARD_PAYMENT') {
      if (!toAccountId || toAccountId === accountId) {
        setError('Please select a different destination card account for card settlement.');
        return;
      }
    }
    if (!editingTx && txType === 'TRANSFER' && !toAccountId) {
      setError('Please select a destination account for this self transaction.');
      return;
    }

    let parsedSplits: Array<{ categoryId: string; amountInr: number }> | undefined;
    if (useSplit && txType === 'EXPENSE') {
      if (splits.length < 2) {
        setError('A split transaction requires at least two category rows.');
        return;
      }
      parsedSplits = splits.map((s) => ({
        categoryId: s.categoryId,
        amountInr: Number(s.amountInr),
      }));
      for (const s of parsedSplits) {
        if (!s.categoryId) {
          setError('Select a category for every split row.');
          return;
        }
        if (!Number.isFinite(s.amountInr) || s.amountInr <= 0) {
          setError('Every split row must have an amount greater than ₹0.');
          return;
        }
      }
      const splitPaise = parsedSplits.reduce((sum, s) => sum + Math.round(s.amountInr * 100), 0);
      if (splitPaise !== Math.round(numAmt * 100)) {
        setError(`Split amounts must sum exactly to ₹${numAmt.toFixed(2)}.`);
        return;
      }
    }

    const effectiveCategoryId =
      txType === 'ADJUSTMENT' || txType === 'TRANSFER' || txType === 'CREDIT_CARD_PAYMENT' || useSplit
        ? undefined
        : categoryId || filteredCategories[0]?.id;

    setSaving(true);
    try {
      if (editingTx) {
        await api.updateTransaction(editingTx.id, {
          accountId,
          toAccountId:
            txType === 'TRANSFER' || txType === 'CREDIT_CARD_PAYMENT' ? toAccountId : undefined,
          amountInr: numAmt,
          date,
          time,
          merchant: merchant.trim() || 'Merchant',
          description: description.trim() || merchant.trim() || 'Transaction',
          categoryId: effectiveCategoryId,
          paymentMethod,
          notes: effectiveNotes,
          tags: tagsInput
            .split(',')
            .map((t) => t.trim())
            .filter(Boolean),
          splits: txType === 'EXPENSE' ? (useSplit ? parsedSplits : null) : undefined,
        });
      } else if (txType === 'TRANSFER' || txType === 'CREDIT_CARD_PAYMENT') {
        await api.createTransfer({
          fromAccountId: accountId,
          toAccountId,
          amountInr: numAmt,
          date,
          time,
          description:
            description.trim() ||
            (txType === 'TRANSFER' ? 'Self Transaction' : 'Credit Card Payment'),
          isCreditCardPayment: txType === 'CREDIT_CARD_PAYMENT',
          isSelfTransaction: txType === 'TRANSFER',
        });
      } else {
        await api.createTransaction({
          type: txType,
          amountInr: numAmt,
          date,
          time,
          accountId,
          categoryId: effectiveCategoryId,
          merchant: merchant.trim() || 'General Merchant',
          description: description.trim() || merchant.trim() || 'Transaction',
          paymentMethod,
          tags: tagsInput
            .split(',')
            .map((t) => t.trim())
            .filter(Boolean),
          notes: effectiveNotes,
          splits: useSplit ? parsedSplits : undefined,
        });
      }
      onSaved();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save transaction.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <dialog ref={dialogRef} className={'transaction-sheet' + (editingTx ? ' transaction-edit-sheet' : '')} aria-labelledby="transaction-sheet-title"
      onCancel={e => { e.preventDefault(); if (!saving && !creatingDefaultAccount) onClose(); }}>
      <div className={editingTx ? 'transaction-edit-content' : undefined}>
        <div className="transaction-sheet-header">
          <div aria-hidden="true" className="transaction-sheet-handle" />
          <h2 id="transaction-sheet-title" ref={headingRef} tabIndex={-1} className="font-display text-lg font-semibold">
            {editingTx ? 'Edit transaction' : 'Add transaction'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            disabled={saving || creatingDefaultAccount}
            className="sheet-close"
            aria-label={editingTx ? 'Cancel editing transaction' : 'Close modal'}
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {effectiveAccounts.length === 0 ? (
          <div className="space-y-4 py-4 text-center">
            <p className="text-sm text-[#64748B] dark:text-[#A4B1C4]">
              Add your first bank, UPI, or cash account before recording transactions, or quick-create a primary bank account now.
            </p>
            {quickAccountError && (
              <div className="rounded-[10px] border border-[#DC2626]/30 bg-[#DC2626]/10 px-3.5 py-2 text-xs text-[#DC2626] dark:border-[#F87171]/30 dark:bg-[#F87171]/10 dark:text-[#F87171]">
                {quickAccountError}
              </div>
            )}
            <div className="flex flex-wrap justify-center gap-2.5">
              <button
                type="button"
                onClick={onClose}
                className="fw-btn-secondary px-4 py-2 text-xs"
              >
                Cancel
              </button>
              {onGoToAccounts && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onGoToAccounts();
                  }}
                  className="fw-btn-secondary px-4 py-2 text-xs"
                >
                  Custom Account
                </button>
              )}
              <button
                type="button"
                disabled={creatingDefaultAccount}
                onClick={() => void handleQuickCreateAccount()}
                className="fw-btn-primary inline-flex items-center gap-1.5 px-4 py-2 text-xs disabled:opacity-50"
              >
                {creatingDefaultAccount ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Plus className="h-3.5 w-3.5" />
                )}
                {creatingDefaultAccount
                  ? 'Creating Account...'
                  : 'Quick-Create Primary Account & Record'}
              </button>
            </div>
          </div>
        ) : (
          <>
            {!editingTx && (
              <div className="mb-5 grid grid-cols-2 gap-1 rounded-[10px] border border-[#E2E8F0] bg-[#EEF2F9] p-1 sm:grid-cols-4 dark:border-[#26364D] dark:bg-[#08111F]">
                {(
                  [
                    ['EXPENSE', 'Expense'],
                    ['INCOME', 'Income'],
                    ['TRANSFER', 'Self Transaction'],
                    ['CREDIT_CARD_PAYMENT', 'Card Pay'],
                  ] as const
                ).map(([val, label]) => (
                  <button
                    key={val}
                    type="button"
                    onClick={() => handleTypeChange(val)}
                    aria-pressed={txType === val}
                    className={`rounded-[8px] px-1 py-1.5 text-xs font-medium whitespace-nowrap transition-colors duration-150 ${
                      txType === val
                        ? 'bg-white text-[var(--fw-primary)] shadow-xs dark:bg-[#101C2E] dark:text-[var(--fw-primary)]'
                        : 'text-[#64748B] hover:text-[#172033] dark:text-[#A4B1C4] dark:hover:text-[#F3F6FC]'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            )}

            {error && (
              <div className="mb-4 rounded-[10px] border border-[#DC2626]/30 bg-[#DC2626]/10 px-3.5 py-2.5 text-sm text-[#DC2626] dark:border-[#F87171]/30 dark:bg-[#F87171]/10 dark:text-[#F87171]">
                {error}
              </div>
            )}

            <form ref={formRef} onSubmit={handleSubmit} className="space-y-4">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="tx-amount" className="mb-1 block text-xs font-medium text-[#172033] dark:text-[#F3F6FC]">
                    Amount (INR ₹)
                  </label>
                  <input
                    id="tx-amount"
                    type="number"
                    step="0.01"
                    min="0.01"
                    required
                    value={amountInr}
                    onChange={(e) => { setAmountInr(e.target.value); setFxDetails(''); }}
                    placeholder="850"
                    className="fw-input font-mono-num w-full px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label htmlFor="tx-date" className="mb-1 block text-xs font-medium text-[#172033] dark:text-[#F3F6FC]">
                    Date
                  </label>
                  <input
                    id="tx-date"
                    type="date"
                    required
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                    className="fw-input w-full px-3 py-2 text-sm"
                  />
                </div>
              </div>
              <TransactionTimeInput value={time} onChange={setTime}/>
              {!editingTx && ['EXPENSE', 'INCOME', 'REFUND'].includes(txType) &&
                <ForeignCurrencyInput onApply={(paise, details) => { setAmountInr((paise / 100).toFixed(2)); setFxDetails(details); }} />}
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="tx-account" className="mb-1 block text-xs font-medium text-[#172033] dark:text-[#F3F6FC]">
                    {txType === 'TRANSFER' || txType === 'CREDIT_CARD_PAYMENT'
                      ? 'From Account'
                      : 'Account'}
                  </label>
                  <select
                    id="tx-account"
                    value={accountId}
                    onChange={(e) => setAccountId(e.target.value)}
                    className="fw-input w-full px-3 py-2 text-sm"
                  >
                    {effectiveAccounts.map((a) => (
                      <option key={a.id} value={a.id}>
                        {formatAccountOptionLabel(a)}
                      </option>
                    ))}
                  </select>
                </div>

                {txType === 'TRANSFER' || txType === 'CREDIT_CARD_PAYMENT' ? (
                  <div>
                    <label htmlFor="tx-to-account" className="mb-1 block text-xs font-medium text-[#172033] dark:text-[#F3F6FC]">
                      To Account
                    </label>
                    <select
                      id="tx-to-account"
                      value={toAccountId}
                      onChange={(e) => setToAccountId(e.target.value)}
                      className="fw-input w-full px-3 py-2 text-sm"
                    >
                      {effectiveAccounts.map((a) => (
                        <option key={a.id} value={a.id}>
                          {formatAccountOptionLabel(a)}
                          {txType === 'TRANSFER' && a.id === accountId ? ' · Same Account' : ''}
                        </option>
                      ))}
                    </select>
                  </div>
                ) : txType === 'ADJUSTMENT' ? (
                  <div className="flex items-end pb-2 text-xs text-[#64748B] dark:text-[#A4B1C4]">
                    Reconciliation balance adjustment (no category assigned).
                  </div>
                ) : (
                  <div>
                    <div className="mb-1 flex items-center justify-between gap-2">
                      <label htmlFor="tx-category" className="text-xs font-medium text-[#172033] dark:text-[#F3F6FC]">
                        Category
                      </label>
                      <div className="flex items-center gap-2.5">
                        {!useSplit && filteredCategories.length > 0 && (
                          <button
                            type="button"
                            onClick={() => void runAiCategorize(true)}
                            disabled={aiBusy}
                            title="Analyze merchant & description with Gemini AI"
                            className="inline-flex items-center gap-1 text-xs font-medium text-[#12805C] transition-colors hover:text-[#0E684A] disabled:opacity-50 dark:text-[#35D399] dark:hover:text-[#6EE7B7]"
                          >
                            {aiBusy ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                              <Sparkles className="h-3.5 w-3.5" />
                            )}
                            <span>{aiBusy ? 'Matching...' : 'AI Suggest'}</span>
                          </button>
                        )}
                        {txType === 'EXPENSE' && (
                          <button
                            type="button"
                            onClick={() => {
                              const next = !useSplit;
                              setUseSplit(next);
                              if (next && splits.length < 2) {
                                const fallbackCat = filteredCategories[0]?.id ?? '';
                                setSplits([
                                  { categoryId: categoryId || fallbackCat, amountInr: '' },
                                  { categoryId: fallbackCat, amountInr: '' },
                                ]);
                              }
                            }}
                            className="text-xs font-medium text-[var(--fw-secondary)] hover:underline dark:text-[var(--fw-secondary)]"
                          >
                            {useSplit ? 'Single Category' : 'Split Transaction'}
                          </button>
                        )}
                      </div>
                    </div>
                    {!useSplit && (
                      <>
                        <select
                          id="tx-category"
                          value={categoryId}
                          onChange={(e) => {
                            const nextId = e.target.value;
                            aiRequestSeqRef.current++;
                            setAiBusy(false);
                            setCategoryId(nextId);
                            setManualCategoryPicked(true);
                            setAiError(null);
                            if (aiSuggestion && aiSuggestion.categoryId !== nextId) {
                              setAiSuggestion(null);
                            }
                          }}
                          className="fw-input w-full px-3 py-2 text-sm"
                        >
                          {filteredCategories.map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.name}
                            </option>
                          ))}
                        </select>
                        {aiSuggestion && aiSuggestion.categoryId === categoryId && (
                          <p className="mt-1.5 flex items-start gap-1.5 text-[11px] leading-snug text-[#12805C] dark:text-[#35D399]">
                            <Sparkles className="mt-0.5 h-3 w-3 shrink-0" />
                            <span>
                              AI matched <strong>{aiSuggestion.categoryName}</strong> (
                              {aiSuggestion.confidence.toLowerCase()} confidence) —{' '}
                              {aiSuggestion.reasoning}
                            </span>
                          </p>
                        )}
                        {aiError && (
                          <p className="mt-1.5 text-[11px] leading-snug text-[#D97706] dark:text-[#FBBF24]">
                            {aiError}
                          </p>
                        )}
                      </>
                    )}
                  </div>
                )}
              </div>

              {useSplit && txType === 'EXPENSE' && (
                <div className="space-y-2 rounded-[10px] border border-[#E2E8F0] bg-[#F5F7FC] p-3 dark:border-[#26364D] dark:bg-[#08111F]">
                  <div className="flex items-center justify-between text-xs font-medium text-[#64748B] dark:text-[#A4B1C4]">
                    <span>Split Categories (must sum to ₹{amountInr || '0'})</span>
                    <button
                      type="button"
                      onClick={() =>
                        setSplits([
                          ...splits,
                          { categoryId: filteredCategories[0]?.id ?? '', amountInr: '' },
                        ])
                      }
                      className="inline-flex items-center gap-1 text-[var(--fw-secondary)] hover:underline dark:text-[var(--fw-secondary)]"
                    >
                      <Plus className="h-3.5 w-3.5" /> Add Split
                    </button>
                  </div>
                  {splits.map((s, idx) => (
                    <div key={idx} className="flex items-center gap-2">
                      <select
                        aria-label={`Split ${idx + 1} category`}
                        value={s.categoryId}
                        onChange={(e) => {
                          const next = [...splits];
                          next[idx].categoryId = e.target.value;
                          setSplits(next);
                        }}
                        className="fw-input flex-1 px-2.5 py-1.5 text-xs"
                      >
                        {filteredCategories.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.name}
                          </option>
                        ))}
                      </select>
                      <input
                        aria-label={`Split ${idx + 1} amount`}
                        type="number"
                        placeholder="₹"
                        value={s.amountInr}
                        onChange={(e) => {
                          const next = [...splits];
                          next[idx].amountInr = e.target.value;
                          setSplits(next);
                        }}
                        className="fw-input font-mono-num w-28 px-2.5 py-1.5 text-xs"
                      />
                      {splits.length > 2 && (
                        <button
                          type="button"
                          onClick={() => setSplits(splits.filter((_, i) => i !== idx))}
                          className="p-1 text-[#64748B] hover:text-[#DC2626] dark:text-[#A4B1C4] dark:hover:text-[#F87171]"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}

              {txType !== 'TRANSFER' && txType !== 'CREDIT_CARD_PAYMENT' && (
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label htmlFor="tx-merchant" className="mb-1 block text-xs font-medium text-[#172033] dark:text-[#F3F6FC]">
                      Merchant / Payee
                    </label>
                    <input
                      id="tx-merchant"
                      type="text"
                      value={merchant}
                      onChange={(e) => setMerchant(e.target.value)}
                      placeholder="Swiggy, Uber, TechCorp..."
                      className="fw-input w-full px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label htmlFor="tx-method" className="mb-1 block text-xs font-medium text-[#172033] dark:text-[#F3F6FC]">
                      Payment Method
                    </label>
                    <select
                      id="tx-method"
                      value={paymentMethod}
                      onChange={(e) => setPaymentMethod(e.target.value)}
                      className="fw-input w-full px-3 py-2 text-sm"
                    >
                      <option value="UPI">UPI</option>
                      <option value="Debit Card">Debit Card</option>
                      <option value="Credit Card">Credit Card</option>
                      <option value="NEFT / IMPS">NEFT / IMPS</option>
                      <option value="NetBanking">NetBanking</option>
                      <option value="Cash">Cash</option>
                    </select>
                  </div>
                </div>
              )}

              <div>
                <label htmlFor="tx-description" className="mb-1 block text-xs font-medium text-[#172033] dark:text-[#F3F6FC]">
                  Description
                </label>
                <input
                  id="tx-description"
                  type="text"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder={
                    txType === 'TRANSFER'
                      ? 'Self transfer, ATM withdrawal, savings move...'
                      : 'Dinner order, monthly rent, salary...'
                  }
                  className="fw-input w-full px-3 py-2 text-sm"
                />
              </div>

              <details className="transaction-extra" open={editingTx && (editingTx.tags.length > 0 || !!editingTx.notes) ? true : undefined}>
                <summary>Tags and notes <span>Optional</span></summary>
              <div className="mt-3 grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="tx-tags" className="mb-1 block text-xs font-medium text-[#172033] dark:text-[#F3F6FC]">
                    Tags (comma separated)
                  </label>
                  <input
                    id="tx-tags"
                    type="text"
                    value={tagsInput}
                    onChange={(e) => setTagsInput(e.target.value)}
                    placeholder="Work, Personal, Vacation"
                    className="fw-input w-full px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label htmlFor="tx-notes" className="mb-1 block text-xs font-medium text-[#172033] dark:text-[#F3F6FC]">
                    Notes
                  </label>
                  <input
                    id="tx-notes"
                    type="text"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Optional memo"
                    className="fw-input w-full px-3 py-2 text-sm"
                  />
                </div>
              </div>
              </details>

              {editingTx ? <div className="transaction-sheet-footer transaction-edit-footer">
                <SwipeToSave disabled={saving} onComplete={() => formRef.current?.requestSubmit()}/>
              </div> : <div className="transaction-sheet-footer">
                <button
                  type="button"
                  onClick={onClose}
                  className="fw-btn-secondary px-4 py-2 text-sm"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="fw-btn-primary px-5 py-2 text-sm disabled:opacity-50"
                >
                  {saving ? 'Saving...' : editingTx ? 'Save Changes' : 'Save Transaction'}
                </button>
              </div>}
            </form>
          </>
        )}
      </div>
    </dialog>
  );
};
