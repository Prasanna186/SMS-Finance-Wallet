import { api } from '../lib/api';
import { CategoryIcon, SwipeRow } from './MobileControls';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'motion/react';
import {
  ArrowDownRight,
  ArrowUpRight,
  ChevronRight,
  Landmark, PiggyBank, Plus, Wallet,

  Repeat,
} from 'lucide-react';
import type {
  AccountRecord,
  CategoryRecord,
  DashboardResponse,
  FinancialInsight,
  TransactionRecord,
  TransactionType,
  UserProfile,
} from '../../shared/types.ts';
import { getCreditCardDueAlerts, walletDate } from '../../shared/financeEngine.ts';
import { formatInrFromPaise, formatShortDate } from '../lib/format.ts';
import { AnimatedInr } from './AnimatedNumber.tsx';
import { RechartsCategoryPieChart } from './RechartsCategoryPieChart.tsx';
import { WalletGreeting } from './WalletGreeting';
import { BankLogo, bankLogoFromVariant } from './BankLogo';
import type { WalletPersonalization } from '../../shared/personalization';

interface DashboardViewProps {
  user: UserProfile;
  personalization: WalletPersonalization;
  data: DashboardResponse;
  categories: CategoryRecord[];
  transactions: TransactionRecord[];
  onToggleBalance: () => void;
  hideBalances: boolean;
  dateFormat: 'DD/MM/YYYY' | 'YYYY-MM-DD';
  onNavigate: (tab: string) => void;
  onAddAccount: () => void;
  onOpenAddTransaction: (initialType?: TransactionType) => void;
  onInspectInsight: (insight: FinancialInsight) => void;
  onInspectTransaction: (tx: TransactionRecord) => void;
  onOpenCategoryTransactions?: (categoryId: string) => void;
  onUserUpdated: (user: UserProfile) => void;
  onRefresh: () => Promise<void> | void;
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  user,
  personalization,
  data,
  categories,
  transactions,
  hideBalances, onToggleBalance,
  dateFormat,
  onNavigate,
  onAddAccount,
  onOpenAddTransaction,
  onInspectTransaction, onRefresh,
}) => {
  const [recycling,setRecycling] = useState(false);
  const accountStrip = useRef<HTMLDivElement>(null);
  const homeAccounts = useMemo(() => data.accounts
    .filter(account => !account.archived && account.type !== 'CREDIT_CARD' && account.type !== 'CASH')
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt)), [data.accounts]);
  const newestAccountId = homeAccounts[0]?.id;
  useEffect(() => {
    if (accountStrip.current) accountStrip.current.scrollLeft = 0;
  }, [newestAccountId]);
  const [notice,setNotice] = useState('');
  async function recycle(id:string) {
    setRecycling(true);
    try {
      await api.deleteTransaction(id);
      setNotice('Moved to Activity → Recycle bin.');
      await onRefresh();
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Could not recycle transaction.');
    } finally { setRecycling(false); }
  }
  const [selectedCategoryId, setSelectedCategoryId] = useState<string | null>(null);
  useEffect(() => {
    if (!personalization.sections.spending) setSelectedCategoryId(null);
  }, [personalization.sections.spending]);

  const creditCards = useMemo(
    () => data.accounts.filter((a) => a.type === 'CREDIT_CARD'),
    [data.accounts]
  );

  useEffect(() => {
    if (
      selectedCategoryId &&
      !data.spendingByCategory.some((c) => c.categoryId === selectedCategoryId)
    ) {
      setSelectedCategoryId(null);
    }
  }, [data.spendingByCategory, selectedCategoryId]);

  const accountLookup = useMemo(() => {
    const map = new Map<string, AccountRecord>();
    for (const acc of data.accounts) {
      map.set(acc.id, acc);
    }
    return map;
  }, [data.accounts]);

  const categoryLookup = useMemo(() => {
    const map = new Map<string, CategoryRecord>();
    for (const cat of categories) {
      map.set(cat.id, cat);
    }
    return map;
  }, [categories]);

  const selectedCategory = useMemo(
    () => data.spendingByCategory.find((c) => c.categoryId === selectedCategoryId) ?? null,
    [data.spendingByCategory, selectedCategoryId]
  );

  const recentActivity = useMemo(() => {
    const base = transactions.filter((t) => {
      const inRange = t.date >= data.startDate && t.date <= data.endDate;
      if (!inRange) return false;
      if (!selectedCategoryId) return true;
      return (
        t.type === 'EXPENSE' &&
        (t.categoryId === selectedCategoryId ||
          t.splits?.some((s) => s.categoryId === selectedCategoryId))
      );
    });
    return base
      .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt))
      .slice(0, 7);
  }, [transactions, data.startDate, data.endDate, selectedCategoryId]);

  const today = walletDate();
  const money = (amount: number) => formatInrFromPaise(amount, hideBalances);
  const budget = data.budgetUtilization;
  const left = budget.totalLimitPaise - budget.totalSpentPaise;
  const month = new Date(today).toLocaleDateString('en-IN', {month:'long',timeZone:'UTC'});
  const payments = [
    ...data.upcomingBills.filter(b => b.active).map(b => ({
      id: b.id, date: b.nextDueDate, label: b.name, amount: b.amountPaise, tab: 'recurring',
    })),
    ...getCreditCardDueAlerts(creditCards, new Date(today + 'T12:00:00'), 31)
      .filter(a => a.kind === 'EMI_DUE' || (a.kind === 'BILL_DUE' && a.amountPaise > 0))
      .map(a => ({
        id: a.key, date: a.nextDate, label: a.cardName + (a.kind === 'BILL_DUE' ? ' · Outstanding' : ' · EMI'),
        amount: a.amountPaise, tab: 'credit-cards',
      })),
  ].sort((a,b) => a.date.localeCompare(b.date));

  return (
    <div className="wallet-dashboard space-y-4 sm:space-y-5">
      <WalletGreeting name={user.name} timezone={user.preferences.timezone} />
      <section aria-label="Balance overview" className="wallet-summary mx-auto w-[94%] max-w-lg rounded-3xl p-4 text-white sm:p-5">
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0 space-y-1">
            <button onClick={() => onNavigate('accounts')} className="block text-left text-sm leading-5 text-slate-200">Net balance</button>
            <button onClick={onToggleBalance} aria-label={hideBalances ? "Show balances" : "Hide balances"} className="block text-left">
              <strong className="block text-2xl leading-tight tracking-tight sm:text-4xl"><AnimatedInr paise={data.netWorthPaise} hideBalances={hideBalances}/></strong>
            </button>
          </div>
          <span aria-hidden="true" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-white/20 bg-white/10 text-blue-100">
            <Wallet size={23} strokeWidth={1.7}/>
          </span>
        </div>
        <div className="mt-3 grid grid-cols-2 gap-3 border-t border-white/20 pt-3">
          <div className="min-w-0 space-y-0.5"><span className="flex items-center gap-1 text-sm leading-5 text-emerald-200"><ArrowDownRight size={16} className="shrink-0"/>Income</span>
            <strong className="block text-lg leading-tight">{money(data.periodIncomePaise)}</strong>
          </div>
          <div className="min-w-0 space-y-0.5"><span className="flex items-center gap-1 text-sm leading-5 text-orange-200"><ArrowUpRight size={16} className="shrink-0"/>Expenses</span>
            <strong className="block text-lg leading-tight">{money(data.periodExpensePaise)}</strong>
          </div>
        </div>
      </section>

      {personalization.sections.shortcuts && <nav aria-label="Accounts" className="flex w-full items-center gap-2">
        <div ref={accountStrip} className="flex min-w-0 flex-1 items-center gap-1.5 overflow-x-auto py-0.5 [scrollbar-width:none]">
          {homeAccounts.map(account => (
            <button key={account.id} type="button" onClick={() => onNavigate('accounts')}
              style={account.cardColor && /^#[0-9a-f]{6}$/i.test(account.cardColor) ? { borderLeftColor: account.cardColor, borderLeftWidth: 3 } : undefined}
              className="flex min-w-[108px] max-w-[150px] shrink-0 items-center gap-1.5 rounded-lg border border-[var(--fw-border)] bg-[var(--fw-surface)] px-1.5 py-1.5 text-left hover:bg-[var(--fw-surface-subtle)]">
              <BankLogo slug={bankLogoFromVariant(account.cardVariant, account.institution)?.slug} size={24}/>
              <span className="min-w-0">
                <span className="block truncate text-[11px] font-semibold leading-4 text-[var(--fw-text)]">{account.name}</span>
                <span className="block truncate text-[11px] leading-4 text-[var(--fw-text-muted)]">{money(account.currentBalancePaise ?? account.openingBalancePaise)}</span>
              </span>
            </button>
          ))}
          {homeAccounts.length === 0 &&
            <button onClick={() => onNavigate('accounts')} className="flex items-center gap-2 rounded-xl border border-[var(--fw-border)] px-2.5 py-2 text-xs font-semibold">
              <Landmark size={17} aria-hidden="true"/> Accounts
            </button>}
        </div>
        <button type="button" onClick={onAddAccount} aria-label="Add account" title="Add account"
          className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-[var(--fw-border)] text-[var(--fw-secondary)] hover:bg-[var(--fw-secondary-soft)]">
          <Plus size={17} aria-hidden="true" />
        </button>
      </nav>}

      {(personalization.sections.budget || personalization.sections.payments) && <div className={'grid gap-4 ' + (personalization.sections.budget && personalization.sections.payments ? 'md:grid-cols-2' : '')}>
        {personalization.sections.budget && <button className="fw-card fw-card-interactive flex min-w-0 flex-col justify-center gap-3 p-4 text-left sm:p-5" onClick={() => onNavigate('budgets')}>
          <span className="flex w-full items-center gap-2 font-semibold"><PiggyBank size={19}/>{month} budget<ChevronRight className="ml-auto" size={16}/></span>
          {budget.totalLimitPaise > 0 ? <>
            <span className="flex w-full flex-wrap justify-between gap-1 text-sm">
              <strong>{money(Math.abs(left))} {left < 0 ? 'over budget' : 'left'}</strong>
              <span>{budget.utilizationPct}% used</span>
            </span>
            <span className="h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-700">
              <span role="progressbar" aria-label="Monthly budget used" aria-valuenow={Math.min(100,budget.utilizationPct)} className={'block h-full rounded-full ' + (budget.utilizationPct >= 90 ? 'bg-rose-500' : budget.utilizationPct >= 70 ? 'bg-amber-500' : 'bg-emerald-500')}
                style={{width: Math.min(100,budget.utilizationPct) + '%'}}/>
            </span>
            <span className="text-xs text-slate-500 dark:text-slate-300">{money(budget.totalSpentPaise)} spent of {money(budget.totalLimitPaise)}</span>
          </> : <span className="text-sm">Set a spending limit for this month →</span>}
        </button>}
        {personalization.sections.payments && <section className="fw-card min-w-0 p-4 sm:p-5">
          <div className="mb-1 flex items-center justify-between gap-2">
            <h2 className="font-semibold">Upcoming payments</h2>
            <button onClick={() => onNavigate('recurring')} className="py-2 text-xs font-medium text-blue-600 dark:text-blue-300">Manage bills</button>
          </div>
          {!payments.length && <p className="py-3 text-sm text-slate-500 dark:text-slate-300">No payments scheduled.</p>}
          {payments.slice(0,3).map(p => (
            <button key={p.tab + p.id} onClick={() => onNavigate(p.tab)} className="flex min-h-11 w-full items-center gap-3 py-1 text-left text-sm">
              <span className="min-w-0 flex-1"><span className="block truncate">{p.label}</span>
                <span className={p.date <= today ? 'text-xs text-amber-700 dark:text-amber-300' : 'text-xs text-slate-500 dark:text-slate-300'}>
                  {p.date === today ? 'Due today' : (p.date < today ? 'Overdue · ' : '') + formatShortDate(p.date,dateFormat)}
                </span>
              </span>
              <strong>{p.amount ? money(p.amount) : 'View'}</strong><ChevronRight size={14}/>
            </button>
          ))}
        </section>}
      </div>}
      {(personalization.sections.spending || personalization.sections.activity) && <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left: Spending Breakdown */}
        {personalization.sections.spending && <motion.section
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.18 }}
          className={'fw-card p-5 ' + (personalization.sections.activity ? 'lg:col-span-7' : 'lg:col-span-12')}
        >
          <div className="mb-4 flex items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-[#172033] dark:text-[#F3F6FC]">
                Spending Breakdown
              </h2>
              <p className="text-xs text-[#64748B] dark:text-[#A4B1C4]">
                Select a category to filter activity
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('analytics')}
              className="inline-flex items-center gap-1 text-xs font-medium text-[var(--fw-secondary)] hover:underline dark:text-[var(--fw-secondary)]"
            >
              Analytics
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>

          {data.spendingByCategory.length === 0 ? (
            <div className="py-12 text-center text-sm text-[#64748B] dark:text-[#A4B1C4]">
              No expenses recorded in this period yet.
            </div>
          ) : (
            <div className="space-y-5">
              <RechartsCategoryPieChart
                items={data.spendingByCategory.map((c) => ({
                  categoryId: c.categoryId,
                  categoryName: c.categoryName,
                  amountPaise: c.amountPaise,
                  sharePct: c.sharePct,
                  color: c.color,
                }))}
                totalExpensePaise={data.periodExpensePaise}
                selectedCategoryId={selectedCategoryId}
                onSelectCategory={setSelectedCategoryId}
                hideBalances={hideBalances}
              />

              <div className="divide-y divide-[#E2E8F0] border-t border-[#E2E8F0] dark:divide-[#26364D] dark:border-[#26364D]">
                {data.spendingByCategory.slice(0, 6).map((cat) => {
                  const isSelected = selectedCategoryId === cat.categoryId;
                  return (
                    <button
                      key={cat.categoryId}
                      type="button"
                      onClick={() => setSelectedCategoryId(isSelected ? null : cat.categoryId)}
                      className={`flex w-full items-center justify-between gap-4 py-2.5 text-left transition-colors hover:bg-[#F5F7FC] dark:hover:bg-[#16243A]/60 ${
                        isSelected ? 'bg-[#EEF2F9]/70 dark:bg-[#16243A]' : ''
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <CategoryIcon name={cat.categoryName} color={cat.color}/>
                          <span className="truncate text-sm font-medium text-[#172033] dark:text-[#F3F6FC]">
                            {cat.categoryName}
                          </span>
                          <span className="font-mono-num text-xs text-[#64748B] dark:text-[#A4B1C4]">
                            {cat.sharePct}%
                          </span>
                        </div>
                        <div className="mt-1.5 h-1 w-full overflow-hidden rounded-full bg-[#EEF2F9] dark:bg-[#16243A]">
                          <div
                            className="h-full rounded-full"
                            style={{
                              width: `${Math.max(cat.sharePct, 2)}%`,
                              backgroundColor: cat.color,
                            }}
                          />
                        </div>
                      </div>
                      <span className="font-mono-num shrink-0 text-sm font-semibold text-[#172033] dark:text-[#F3F6FC]">
                        {formatInrFromPaise(cat.amountPaise, hideBalances)}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </motion.section>}

        {/* Right: Recent Activity */}
        {personalization.sections.activity && <motion.section
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.18, delay: 0.04 }}
          className={'fw-card order-first flex flex-col p-4 lg:order-none ' + (personalization.sections.spending ? 'lg:col-span-5' : 'lg:col-span-12')}
        >
          <div className="mb-4 flex items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-[#172033] dark:text-[#F3F6FC]">
                Recent Activity
              </h2>
              <p className="text-xs text-[#64748B] dark:text-[#A4B1C4]">
                {selectedCategory
                  ? `Filtered: ${selectedCategory.categoryName}`
                  : 'Swipe right to edit or left for Recycle'}
              </p>
            </div>
            <div className="flex items-center gap-3">
              {selectedCategory && (
                <button
                  type="button"
                  onClick={() => setSelectedCategoryId(null)}
                  className="text-xs font-medium text-[#64748B] hover:text-[#172033] dark:text-[#A4B1C4] dark:hover:text-[#F3F6FC]"
                >
                  Clear
                </button>
              )}
              <button
                type="button"
                onClick={() => onNavigate('transactions')}
                className="inline-flex items-center gap-1 text-xs font-medium text-[var(--fw-secondary)] hover:underline dark:text-[var(--fw-secondary)]"
              >
                View All
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          {recentActivity.length === 0 ? (
            <div className="flex flex-1 flex-col items-center justify-center gap-2 py-12 text-center text-sm text-[#64748B] dark:text-[#A4B1C4]">
              <p>
                {selectedCategory
                  ? `No transactions under ${selectedCategory.categoryName} in this range.`
                  : 'No transactions recorded in this period yet.'}
              </p>
              {!selectedCategory && (
                <button
                  type="button"
                  onClick={() => onOpenAddTransaction('EXPENSE')}
                  className="text-xs font-medium text-[var(--fw-secondary)] hover:underline dark:text-[var(--fw-secondary)]"
                >
                  Record your first entry →
                </button>
              )}
            </div>
          ) : (
            <div className="divide-y divide-[#E2E8F0] dark:divide-[#26364D]">
              {notice && <p role="status" className="py-2 text-sm">{notice}</p>}
              {recentActivity.map((tx) => {
                const isIncome = tx.type === 'INCOME' || tx.type === 'REFUND';
                const isSelfOrTransfer =
                  tx.type === 'TRANSFER' || tx.type === 'CREDIT_CARD_PAYMENT';
                const cat = tx.categoryId ? categoryLookup.get(tx.categoryId) : undefined;
                const acc = accountLookup.get(tx.accountId);
                const toAcc = tx.toAccountId ? accountLookup.get(tx.toAccountId) : undefined;

                const sublineParts = [
                  formatShortDate(tx.date, dateFormat),
                  isSelfOrTransfer
                    ? toAcc && toAcc.id !== acc?.id
                      ? `${acc?.name ?? 'Account'} → ${toAcc.name}`
                      : `Self (${acc?.name ?? 'Account'})`
                    : (cat?.name ?? (isIncome ? 'Income' : 'Expense')),
                  !isSelfOrTransfer ? acc?.name : null,
                ].filter(Boolean);

                return (
                  <SwipeRow key={tx.id} compact disabled={recycling} edit={()=>onInspectTransaction(tx)} remove={()=>void recycle(tx.id)}>
                  <button
                    type="button"
                    onClick={() => onInspectTransaction(tx)}
                    className="flex w-full items-center justify-between gap-3 py-3 text-left transition-colors hover:bg-[#F5F7FC] dark:hover:bg-[#16243A]/60"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <CategoryIcon name={isSelfOrTransfer ? (tx.type==='TRANSFER'?'Transfer':'Card') : cat?.name ?? (isIncome?'Income':'Expense')} color={cat?.color}/>
                      <div className="min-w-0">
                        <div className="truncate text-sm font-medium text-[#172033] dark:text-[#F3F6FC]">
                          {tx.merchant || tx.description}
                        </div>
                        <div className="truncate text-xs text-[#64748B] dark:text-[#A4B1C4]">
                          {sublineParts.join(' · ')}
                        </div>
                      </div>
                    </div>
                    <span
                      className={`font-mono-num shrink-0 text-sm font-semibold ${
                        isIncome
                          ? 'fw-text-income'
                          : isSelfOrTransfer
                            ? 'text-[var(--fw-secondary)] dark:text-[var(--fw-secondary)]'
                            : 'fw-text-expense'
                      }`}
                    >
                      {isIncome ? '+' : isSelfOrTransfer ? '' : '-'}
                      {formatInrFromPaise(tx.amountPaise, hideBalances)}
                    </span>
                  </button>
                  </SwipeRow>
                );
              })}
            </div>
          )}
        </motion.section>}
      </div>}
    </div>
  );
};
