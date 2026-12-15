import React, { useEffect, useMemo, useState } from 'react';
import { motion } from 'motion/react';
import {
  ArrowDownRight,
  ArrowUpRight,
  ChevronRight,
  Landmark, CreditCard, PiggyBank, MessageSquareText,
  Plus,
  Repeat,
} from 'lucide-react';
import type {
  AccountRecord,
  CategoryRecord,
  DashboardResponse,
  FinancialInsight,
  TimeRangePreset,
  TransactionRecord,
  TransactionType,
  UserProfile,
} from '../../shared/types.ts';
import { getCreditCardDueAlerts } from '../../shared/financeEngine.ts';
import { formatInrFromPaise, formatShortDate } from '../lib/format.ts';
import { AnimatedInr } from './AnimatedNumber.tsx';
import { RechartsCategoryPieChart } from './RechartsCategoryPieChart.tsx';

interface DashboardViewProps {
  user: UserProfile;
  data: DashboardResponse;
  categories: CategoryRecord[];
  transactions: TransactionRecord[];
  range: TimeRangePreset;
  customStart: string;
  customEnd: string;
  hideBalances: boolean;
  dateFormat: 'DD/MM/YYYY' | 'YYYY-MM-DD';
  onRangeChange: (next: TimeRangePreset) => void;
  onCustomDatesChange: (start: string, end: string) => void;
  onNavigate: (tab: string) => void;
  onOpenAddTransaction: (initialType?: TransactionType) => void;
  onInspectInsight: (insight: FinancialInsight) => void;
  onInspectTransaction: (tx: TransactionRecord) => void;
  onOpenCategoryTransactions?: (categoryId: string) => void;
  onUserUpdated: (user: UserProfile) => void;
  onRefresh: () => Promise<void> | void;
}

const TIME_PRESETS: Array<{ value: TimeRangePreset; label: string }> = [
  { value: 'month', label: 'This Month' },
  { value: 'today', label: 'Today' },
  { value: 'week', label: 'This Week' },
  { value: 'last_month', label: 'Last Month' },
  { value: '3m', label: '3M' },
  { value: '6m', label: '6M' },
  { value: 'year', label: 'Year' },
  { value: 'custom', label: 'Custom' },
];

export const DashboardView: React.FC<DashboardViewProps> = ({
  user,
  data,
  categories,
  transactions,
  range,
  customStart,
  customEnd,
  hideBalances,
  dateFormat,
  onRangeChange,
  onCustomDatesChange,
  onNavigate,
  onOpenAddTransaction,
  onInspectTransaction,
}) => {
  const [selectedCategoryId, setSelectedCategoryId] = useState<string | null>(null);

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

  const topSpendCategory = data.spendingByCategory[0] ?? null;

  const upcomingCardAlerts = useMemo(
    () =>
      user.preferences.notifyUpcomingBills === false
        ? []
        : getCreditCardDueAlerts(creditCards, new Date(), 5),
    [creditCards, user.preferences.notifyUpcomingBills]
  );

  const periodNetPaise = data.periodIncomePaise - data.periodExpensePaise;

  return (
    <div className="space-y-6">
      {/* Top Toolbar: Period Switcher & Primary Add Action */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 sm:gap-3">
        <div className="no-scrollbar flex w-full items-center gap-1 overflow-x-auto rounded-[10px] border border-[#E2E8F0] bg-[#EEF2F9] p-1 sm:w-auto dark:border-[#26364D] dark:bg-[#16243A]">
          {TIME_PRESETS.map((p) => (
            <button
              key={p.value}
              type="button"
              onClick={() => onRangeChange(p.value)}
              className={`shrink-0 rounded-[8px] px-2.5 py-1.5 text-xs font-medium whitespace-nowrap transition-colors duration-150 sm:px-3 ${
                range === p.value
                  ? 'bg-white text-[#0B1F4D] shadow-xs dark:bg-[#101C2E] dark:text-[#8AB4FF]'
                  : 'text-[#64748B] hover:text-[#172033] dark:text-[#A4B1C4] dark:hover:text-[#F3F6FC]'
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>

        <div className="flex w-full flex-wrap items-center justify-between gap-2.5 sm:w-auto sm:justify-end sm:gap-3">
          {range === 'custom' && (
            <div className="grid w-full grid-cols-[1fr_auto_1fr] items-center gap-1.5 sm:flex sm:w-auto">
              <input
                type="date"
                value={customStart}
                onChange={(e) => onCustomDatesChange(e.target.value, customEnd)}
                className="fw-input min-w-0 px-2.5 py-1.5 text-xs"
              />
              <span className="text-center text-xs text-[#64748B] dark:text-[#A4B1C4]">to</span>
              <input
                type="date"
                value={customEnd}
                onChange={(e) => onCustomDatesChange(customStart, e.target.value)}
                className="fw-input min-w-0 px-2.5 py-1.5 text-xs"
              />
            </div>
          )}

          <span className="font-mono-num text-xs text-[#64748B] dark:text-[#A4B1C4]">
            {formatShortDate(data.startDate, dateFormat)} – {formatShortDate(data.endDate, dateFormat)}
          </span>

          <button
            type="button"
            onClick={() => onOpenAddTransaction('EXPENSE')}
            className="fw-btn-primary hidden items-center gap-1.5 px-3.5 py-1.5 text-xs sm:inline-flex"
          >
            <Plus className="h-3.5 w-3.5" />
            Add Entry
          </button>
        </div>
      </div>

      <section aria-label="Balance overview" className="wallet-summary grid grid-cols-2 rounded-3xl p-2 sm:grid-cols-4">
        <div className="fw-card p-3.5 sm:px-5 sm:py-4">
          <div className="text-xs font-medium text-[#64748B] dark:text-[#A4B1C4]">Income</div>
          <div className="font-mono-num fw-text-income mt-1 text-lg font-bold tracking-tight sm:mt-1.5 sm:text-2xl">
            <AnimatedInr paise={data.periodIncomePaise} hideBalances={hideBalances} />
          </div>
          <div className="mt-1 truncate text-[11px] text-[#64748B] sm:text-xs dark:text-[#A4B1C4]">
            {user.preferences.monthlyIncomeTargetPaise > 0
              ? `Target ${formatInrFromPaise(user.preferences.monthlyIncomeTargetPaise, hideBalances)}`
              : 'Period credits'}
          </div>
        </div>

        <div className="fw-card p-3.5 sm:px-5 sm:py-4">
          <div className="text-xs font-medium text-[#64748B] dark:text-[#A4B1C4]">Expenditure</div>
          <div className="font-mono-num fw-text-expense mt-1 text-lg font-bold tracking-tight sm:mt-1.5 sm:text-2xl">
            <AnimatedInr paise={data.periodExpensePaise} hideBalances={hideBalances} />
          </div>
          <div className="mt-1 truncate text-[11px] text-[#64748B] sm:text-xs dark:text-[#A4B1C4]">
            {topSpendCategory
              ? `Top: ${topSpendCategory.categoryName} (${topSpendCategory.sharePct}%)`
              : 'No expenses in period'}
          </div>
        </div>

        <button
          type="button"
          onClick={() => onNavigate('accounts')}
          className="fw-card fw-card-interactive p-3.5 text-left sm:px-5 sm:py-4"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[#64748B] dark:text-[#A4B1C4]">
              Net Balance
            </span>
            <ChevronRight className="h-3.5 w-3.5 shrink-0 text-[#64748B] dark:text-[#A4B1C4]" />
          </div>
          <div className="font-mono-num mt-1 text-lg font-bold tracking-tight text-[#172033] sm:mt-1.5 sm:text-2xl dark:text-[#F3F6FC]">
            <AnimatedInr paise={data.netWorthPaise} hideBalances={hideBalances} />
          </div>
          <div className="mt-1 truncate text-[11px] text-[#64748B] sm:text-xs dark:text-[#A4B1C4]">
            Period:{' '}
            <span
              className={`font-mono-num font-semibold ${
                periodNetPaise >= 0 ? 'fw-text-income' : 'fw-text-expense'
              }`}
            >
              {periodNetPaise >= 0 ? '+' : ''}
              {formatInrFromPaise(periodNetPaise, hideBalances)}
            </span>
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('credit-cards')}
          className="fw-card fw-card-interactive p-3.5 text-left sm:px-5 sm:py-4"
        >
          <div className="flex items-center justify-between">
            <span className="truncate text-xs font-medium text-[#64748B] dark:text-[#A4B1C4]">
              Card Dues
            </span>
            <ChevronRight className="h-3.5 w-3.5 shrink-0 text-[#64748B] dark:text-[#A4B1C4]" />
          </div>
          <div
            className={`font-mono-num mt-1 text-lg font-bold tracking-tight sm:mt-1.5 sm:text-2xl ${
              data.creditCardOutstandingPaise > 0 ? 'fw-text-expense' : 'fw-text-income'
            }`}
          >
            <AnimatedInr paise={data.creditCardOutstandingPaise} hideBalances={hideBalances} />
          </div>
          <div className="mt-1 flex items-center gap-1.5 truncate text-[11px] text-[#64748B] sm:text-xs dark:text-[#A4B1C4]">
            {upcomingCardAlerts.length > 0 ? (
              <span className="truncate font-medium text-[#D97706] dark:text-[#FBBF24]">
                {upcomingCardAlerts.length} due within 5 days
              </span>
            ) : (
              <span>
                {creditCards.length} card{creditCards.length === 1 ? '' : 's'} tracked
              </span>
            )}
          </div>
        </button>
      </section>

      <nav aria-label="Quick actions" className="grid grid-cols-4 gap-2 lg:hidden">
        {([
          ['accounts','Accounts',Landmark], ['credit-cards','Cards',CreditCard],
          ['budgets','Budgets',PiggyBank], ['imports','Import',MessageSquareText],
        ] as const).map(([id,label,Icon]) => (
          <button key={id} onClick={() => onNavigate(id)} className="flex flex-col items-center gap-2 text-xs font-medium">
            <span className="rounded-2xl bg-emerald-100 p-3 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200"><Icon size={22}/></span>
            {label}
          </button>
        ))}
      </nav>
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left: Spending Breakdown */}
        <motion.section
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.18 }}
          className="fw-card p-5 lg:col-span-7"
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
              className="inline-flex items-center gap-1 text-xs font-medium text-[#2563EB] hover:underline dark:text-[#5B91FF]"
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
                          <span
                            className="h-2.5 w-2.5 shrink-0 rounded-[3px]"
                            style={{ backgroundColor: cat.color }}
                          />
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
        </motion.section>

        {/* Right: Recent Activity */}
        <motion.section
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.18, delay: 0.04 }}
          className="fw-card order-first flex flex-col p-4 lg:order-none lg:col-span-5"
        >
          <div className="mb-4 flex items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-[#172033] dark:text-[#F3F6FC]">
                Recent Activity
              </h2>
              <p className="text-xs text-[#64748B] dark:text-[#A4B1C4]">
                {selectedCategory
                  ? `Filtered: ${selectedCategory.categoryName}`
                  : 'Latest income, expenses & transfers'}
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
                className="inline-flex items-center gap-1 text-xs font-medium text-[#2563EB] hover:underline dark:text-[#5B91FF]"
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
                  className="text-xs font-medium text-[#2563EB] hover:underline dark:text-[#5B91FF]"
                >
                  Record your first entry →
                </button>
              )}
            </div>
          ) : (
            <div className="divide-y divide-[#E2E8F0] dark:divide-[#26364D]">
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
                  <button
                    key={tx.id}
                    type="button"
                    onClick={() => onInspectTransaction(tx)}
                    className="flex w-full items-center justify-between gap-3 py-3 text-left transition-colors hover:bg-[#F5F7FC] dark:hover:bg-[#16243A]/60"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <span
                        className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${
                          isIncome
                            ? 'bg-[#12805C]/10 text-[#12805C] dark:bg-[#35D399]/15 dark:text-[#35D399]'
                            : isSelfOrTransfer
                              ? 'bg-[#2563EB]/10 text-[#2563EB] dark:bg-[#5B91FF]/15 dark:text-[#5B91FF]'
                              : 'bg-[#DC2626]/10 text-[#DC2626] dark:bg-[#F87171]/15 dark:text-[#F87171]'
                        }`}
                      >
                        {isIncome ? (
                          <ArrowUpRight className="h-4 w-4" />
                        ) : isSelfOrTransfer ? (
                          <Repeat className="h-4 w-4" />
                        ) : (
                          <ArrowDownRight className="h-4 w-4" />
                        )}
                      </span>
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
                            ? 'text-[#2563EB] dark:text-[#5B91FF]'
                            : 'fw-text-expense'
                      }`}
                    >
                      {isIncome ? '+' : isSelfOrTransfer ? '' : '-'}
                      {formatInrFromPaise(tx.amountPaise, hideBalances)}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </motion.section>
      </div>
    </div>
  );
};
