import { api } from '../lib/api';
import { CategoryIcon, SwipeRow } from './MobileControls';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'motion/react';
import {
  ArrowDownRight,
  ArrowUpRight,
  ChevronRight,
  ChevronsDown, ChevronsUp,
  Landmark, Plus, Wallet,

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
import { formatInrFromPaise, formatShortDate } from '../lib/format.ts';
import { formatTransactionAmount, transactionTone } from '../lib/transactionTone';
import { AnimatedInr } from './AnimatedNumber.tsx';
import { RechartsCategoryPieChart } from './RechartsCategoryPieChart.tsx';
import { WalletGreeting } from './WalletGreeting';
import { DeleteAccountDialog, HomeAccountCard } from './HomeAccountCard';
import { BankAccountSheet } from './BankAccountSheet';
import type { WalletPersonalization } from '../../shared/personalization';
import { GOAL_FUNDING_CATEGORY, homeOutflowBreakdown } from '../../shared/savings';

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
  const [deleteAccount, setDeleteAccount] = useState<AccountRecord | null>(null);
  const [editAccount, setEditAccount] = useState<AccountRecord | null>(null);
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
      setNotice('Moved to Transactions → Recycle bin.');
      await onRefresh();
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Could not recycle transaction.');
    } finally { setRecycling(false); }
  }
  const [selectedCategoryId, setSelectedCategoryId] = useState<string | null>(null);
  const [categoriesExpanded, setCategoriesExpanded] = useState(false);
  const outflows = useMemo(() => homeOutflowBreakdown(data, transactions), [data, transactions]);
  useEffect(() => {
    if (!personalization.sections.spending) setSelectedCategoryId(null);
  }, [personalization.sections.spending]);

  useEffect(() => {
    if (
      selectedCategoryId &&
      !outflows.items.some((c) => c.categoryId === selectedCategoryId)
    ) {
      setSelectedCategoryId(null);
    }
  }, [outflows.items, selectedCategoryId]);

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
    () => outflows.items.find((c) => c.categoryId === selectedCategoryId) ?? null,
    [outflows.items, selectedCategoryId]
  );

  const recentActivity = useMemo(() => {
    const base = transactions.filter((t) => {
      const inRange = t.date >= data.startDate && t.date <= data.endDate;
      if (!inRange) return false;
      if (!selectedCategoryId) return true;
      if (selectedCategoryId === GOAL_FUNDING_CATEGORY) return t.type === 'GOAL_FUNDING';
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

  const money = (amount: number) => formatInrFromPaise(amount, hideBalances);

  return (
    <div className="wallet-dashboard mx-auto flex w-[94%] min-w-0 flex-col gap-3 sm:gap-4">
      <WalletGreeting name={user.name} timezone={user.preferences.timezone} />
      <section aria-label="Balance overview" className="wallet-summary w-full rounded-3xl p-4 text-white sm:p-5">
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
          <div className="min-w-0 space-y-0.5 fw-text-income"><span className="flex items-center gap-1 text-sm leading-5"><ArrowDownRight size={16} className="shrink-0"/>Income</span>
            <strong className="block text-lg leading-tight">{money(data.periodIncomePaise)}</strong>
          </div>
          <div className="min-w-0 space-y-0.5 fw-text-expense"><span className="flex items-center gap-1 text-sm leading-5"><ArrowUpRight size={16} className="shrink-0"/>Expenses</span>
            <strong className="block text-lg leading-tight">{money(data.periodExpensePaise)}</strong>
          </div>
        </div>
      </section>

      {personalization.sections.shortcuts && <nav aria-label="Accounts" className="flex w-full items-center gap-2">
        <div ref={accountStrip} className="flex min-w-0 flex-1 items-center gap-1.5 overflow-x-auto py-0.5 [scrollbar-width:none]">
          {homeAccounts.map(account => (
            <HomeAccountCard key={account.id} account={account}
              balance={money(account.currentBalancePaise ?? account.openingBalancePaise)}
              onOpen={() => onNavigate('accounts')} onEdit={() => setEditAccount(account)}
              onDelete={() => setDeleteAccount(account)}/>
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
      {deleteAccount && <DeleteAccountDialog account={deleteAccount} onClose={() => setDeleteAccount(null)}
        onDeleted={() => { setDeleteAccount(null); void onRefresh(); }}/>}
      {editAccount && <BankAccountSheet account={editAccount} onClose={() => setEditAccount(null)} onSaved={onRefresh}/>}

      {(personalization.sections.spending || personalization.sections.activity) && <div className="grid grid-cols-1 items-start gap-3 lg:grid-cols-12 lg:gap-4">
        {/* Left: Spending Breakdown */}
        {personalization.sections.spending && <motion.section
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.18 }}
          className={'fw-card min-w-0 p-3 sm:p-4 ' + (personalization.sections.activity ? 'lg:col-span-7' : 'lg:col-span-12')}
        >
          <div className="mb-2 flex items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-[#172033] dark:text-[#F3F6FC]">
                {outflows.funding ? 'Spending & savings' : 'Spending Breakdown'}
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

          {outflows.items.length === 0 ? (
            <div className="py-12 text-center text-sm text-[#64748B] dark:text-[#A4B1C4]">
              No expenses recorded in this period yet.
            </div>
          ) : (
            <div className="flex flex-col gap-2">
              <RechartsCategoryPieChart
                items={outflows.items.map((c) => ({
                  categoryId: c.categoryId,
                  categoryName: c.categoryName,
                  amountPaise: c.amountPaise,
                  sharePct: c.sharePct,
                  color: c.color,
                }))}
                totalExpensePaise={outflows.total}
                totalLabel={outflows.funding ? 'Total outflow' : 'Total Spend'}
                showAll
                selectedCategoryId={selectedCategoryId}
                onSelectCategory={setSelectedCategoryId}
                hideBalances={hideBalances}
                compact
              />

              <div className="flex justify-center">
                <button type="button" aria-label={categoriesExpanded ? 'Hide category progress bars' : 'Show category progress bars'}
                  aria-expanded={categoriesExpanded} aria-controls="home-category-progress"
                  onClick={() => setCategoriesExpanded(expanded => !expanded)}
                  className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-[var(--fw-border)] text-[var(--fw-secondary)] hover:bg-[var(--fw-secondary-soft)]">
                  {categoriesExpanded ? <ChevronsUp size={18}/> : <ChevronsDown size={18}/>}
                </button>
              </div>
              <div id="home-category-progress" hidden={!categoriesExpanded} className="divide-y divide-[#E2E8F0] border-t border-[#E2E8F0] dark:divide-[#26364D] dark:border-[#26364D]">
                {outflows.items.map((cat) => {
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
          className={'fw-card flex min-w-0 flex-col p-3 sm:p-4 ' + (personalization.sections.spending ? 'lg:col-span-5' : 'lg:col-span-12')}
        >
          <div className="mb-2 flex items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-[#172033] dark:text-[#F3F6FC]">
                Recent Activity
              </h2>
              {selectedCategory && <p className="text-xs text-[#64748B] dark:text-[#A4B1C4]">
                Filtered: {selectedCategory.categoryName}
              </p>}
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
                    : (tx.type === 'GOAL_FUNDING' ? 'Goal funding' : cat?.name ?? (isIncome ? 'Income' : 'Expense')),
                  !isSelfOrTransfer ? acc?.name : null,
                ].filter(Boolean);

                return (
                  <SwipeRow key={tx.id} compact disabled={recycling || tx.type === 'GOAL_FUNDING'} edit={()=>onInspectTransaction(tx)} remove={()=>void recycle(tx.id)}>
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
                      className={`font-mono-num shrink-0 text-sm font-semibold ${transactionTone(tx)}`}
                    >
                      {formatTransactionAmount(tx, hideBalances)}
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
