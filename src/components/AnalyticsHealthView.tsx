import React, { useState } from 'react';
import { motion } from 'motion/react';
import { Activity, AlertCircle, CheckCircle2, Info, TrendingUp } from 'lucide-react';
import type {
  AccountRecord,
  AnalyticsResponse,
  CategoryRecord,
  TransactionRecord,
  FinancialHealthScore,
  TimeRangePreset,
} from '../../shared/types.ts';
import { formatInrFromPaise, formatShortDate } from '../lib/format.ts';
import { AnimatedInr, AnimatedPercent } from './AnimatedNumber.tsx';
import { CategoryDonutChart, MonthlyCashFlowChart, RadialGauge } from './Charts.tsx';
import { D3MonthlySpendingTrendChart } from './D3MonthlySpendingTrendChart.tsx';
import { SpendingChanges } from './SpendingChanges';
import { NetWorthHistory } from './NetWorthHistory.tsx';
import { walletDate } from '../../shared/financeEngine.ts';

interface AnalyticsHealthViewProps {
  analytics: AnalyticsResponse;
  healthScore: FinancialHealthScore;
  range: TimeRangePreset;
  hideBalances: boolean;
  dateFormat: 'DD/MM/YYYY' | 'YYYY-MM-DD';
  onRangeChange: (next: TimeRangePreset) => void;
  transactions: TransactionRecord[];
  accounts: AccountRecord[];
  categories: CategoryRecord[];
  userId: string;
  onInspectTransactions: (ids: string[]) => void;
}

export const AnalyticsHealthView: React.FC<AnalyticsHealthViewProps> = ({
  analytics,
  healthScore,
  range,
  hideBalances,
  dateFormat,
  onRangeChange,
  transactions, accounts, categories, userId, onInspectTransactions,
}) => {
  const [hoveredDayIdx, setHoveredDayIdx] = useState<number | null>(null);

  const totalDaySplit =
    analytics.behavioral.weekdayExpensePaise + analytics.behavioral.weekendExpensePaise;
  const weekendShare =
    totalDaySplit > 0
      ? Math.round((analytics.behavioral.weekendExpensePaise / totalDaySplit) * 100)
      : 0;

  const dailySeries = analytics.dailySpending.slice(-14);
  const maxDailyPaise = Math.max(10000, ...dailySeries.map((d) => d.amountPaise));

  const donutItems = analytics.categoryBreakdown.map((c) => ({
    categoryId: c.categoryId,
    categoryName: c.name,
    amountPaise: c.amountPaise,
    sharePct: c.pctOfExpense,
    color: c.color,
  }));

  const healthTone =
    healthScore.overallScore >= 75
      ? 'emerald'
      : healthScore.overallScore >= 50
        ? 'amber'
        : 'red';

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-xl font-semibold text-[#172033] dark:text-[#F3F6FC]">
            Financial Analytics & Wellness Score
          </h1>
          <p className="text-sm text-[#64748B] dark:text-[#A4B1C4]">
            Analyze income composition, daily burn velocity, merchant concentration, and financial
            resilience.
          </p>
        </div>
        <div className="flex w-full items-center gap-1 overflow-x-auto rounded-[10px] border border-[#E2E8F0] bg-[#EEF2F9] p-1 sm:w-auto dark:border-[#26364D] dark:bg-[#16243A]">
          {(
            [
              ['month', 'This Month'],
              ['3m', '3 Months'],
              ['6m', '6 Months'],
              ['year', 'This Year'],
            ] as const
          ).map(([val, label]) => (
            <button
              key={val}
              type="button"
              onClick={() => onRangeChange(val)}
              className={`shrink-0 rounded-[8px] px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors duration-150 ${
                range === val
                  ? 'bg-white text-[var(--fw-primary)] shadow-xs dark:bg-[#101C2E] dark:text-[var(--fw-primary)]'
                  : 'text-[#64748B] hover:text-[#172033] dark:text-[#A4B1C4] dark:hover:text-[#F3F6FC]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <SpendingChanges transactions={transactions} categories={categories} userId={userId} hidden={hideBalances} inspect={onInspectTransactions}/>
      <NetWorthHistory accounts={accounts} transactions={transactions} today={walletDate()} hidden={hideBalances} />
      {/* Income, Expense, Savings Rate Strip */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="fw-card p-5">
          <div className="text-xs font-medium text-[#64748B] dark:text-[#A4B1C4]">
            Total Period Income
          </div>
          <div className="fw-text-income mt-1.5 text-xl font-bold">
            <AnimatedInr paise={analytics.incomeTotalPaise} hideBalances={hideBalances} />
          </div>
          <div className="mt-1 text-xs text-[#64748B] dark:text-[#A4B1C4]">
            Salary: {formatInrFromPaise(analytics.salaryIncomePaise, hideBalances)} · Extra:{' '}
            {formatInrFromPaise(analytics.additionalIncomePaise, hideBalances)}
          </div>
        </div>

        <div className="fw-card p-5">
          <div className="text-xs font-medium text-[#64748B] dark:text-[#A4B1C4]">
            Total Period Expenses
          </div>
          <div className="fw-text-expense mt-1.5 text-xl font-bold">
            <AnimatedInr paise={analytics.expenseTotalPaise} hideBalances={hideBalances} />
          </div>
          <div className="mt-1 text-xs text-[#64748B] dark:text-[#A4B1C4]">
            Avg daily burn: {formatInrFromPaise(analytics.behavioral.avgDailySpendPaise, hideBalances)}
          </div>
        </div>

        <div className="rounded-2xl border border-[var(--fw-primary)] bg-[var(--fw-primary)] p-5 text-white shadow-sm dark:border-[#26364D] dark:bg-[#132238] dark:text-[#F3F6FC]">
          <div className="text-xs font-medium text-white/75 dark:text-[#A4B1C4]">
            Net Savings & Savings Rate
          </div>
          <div className="mt-1.5 flex items-baseline gap-2 text-xl font-bold text-white">
            <AnimatedInr paise={analytics.savingsTotalPaise} hideBalances={hideBalances} />
            <span className="text-sm font-medium text-[#35D399]">
              (<AnimatedPercent value={analytics.savingsRatePct} />)
            </span>
          </div>
          <div className="mt-1 text-xs text-white/75 dark:text-[#A4B1C4]">
            Benchmark target: 25%+ of income
          </div>
        </div>

        <div className="fw-card p-5">
          <div className="text-xs font-medium text-[#64748B] dark:text-[#A4B1C4]">
            Frequent Small Purchases (≤ ₹500)
          </div>
          <div className="font-mono-num mt-1.5 text-xl font-bold text-[#172033] dark:text-[#F3F6FC]">
            {analytics.behavioral.smallPurchaseCount} txns
          </div>
          <div className="mt-1 text-xs text-[#64748B] dark:text-[#A4B1C4]">
            Totaling {formatInrFromPaise(analytics.behavioral.smallPurchaseTotalPaise, hideBalances)}
          </div>
        </div>
      </div>

      {/* Cash Flow & Category Donut */}
      <div className="grid grid-cols-1 gap-4 sm:gap-6 lg:grid-cols-12">
        <div className="fw-card p-4 sm:p-6 lg:col-span-7">
          <h2 className="font-display mb-4 text-base font-semibold text-[#172033] dark:text-[#F3F6FC]">
            6-Month Income, Expenses & Savings Trajectory
          </h2>
          <MonthlyCashFlowChart data={analytics.monthlyTrends} hideBalances={hideBalances} />
        </div>

        <div className="fw-card p-4 sm:p-6 lg:col-span-5">
          <h2 className="font-display mb-4 text-base font-semibold text-[#172033] dark:text-[#F3F6FC]">
            Category Outflow Breakdown
          </h2>
          {donutItems.length === 0 ? (
            <div className="py-12 text-center text-xs text-[#64748B] dark:text-[#A4B1C4]">
              No categorized expenses recorded in this period.
            </div>
          ) : (
            <CategoryDonutChart
              items={donutItems}
              totalExpensePaise={analytics.expenseTotalPaise}
              hideBalances={hideBalances}
            />
          )}
        </div>
      </div>

      {/* D3 Month-over-Month Seasonal Spending Trend */}
      <div className="fw-card p-4 sm:p-6">
        <D3MonthlySpendingTrendChart
          monthlyTrends={analytics.monthlyTrends}
          hideBalances={hideBalances}
        />
      </div>

      {/* Daily Burn & Behavioral Signals */}
      <div className="grid grid-cols-1 gap-4 sm:gap-6 lg:grid-cols-12">
        <div className="fw-card p-4 sm:p-6 lg:col-span-7">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-base font-semibold text-[#172033] dark:text-[#F3F6FC]">
                Daily Spend Velocity (Last 14 Active Days)
              </h2>
              <p className="text-xs text-[#64748B] dark:text-[#A4B1C4]">
                Tap or hover bars to inspect daily outflow spikes
              </p>
            </div>
            {hoveredDayIdx !== null && dailySeries[hoveredDayIdx] && (
              <div className="font-mono-num rounded-[8px] border border-[#E2E8F0] bg-[#F5F7FC] px-2.5 py-1 text-xs text-[#172033] dark:border-[#26364D] dark:bg-[#08111F] dark:text-[#F3F6FC]">
                {formatShortDate(dailySeries[hoveredDayIdx].date, dateFormat)} ·{' '}
                {formatInrFromPaise(dailySeries[hoveredDayIdx].amountPaise, hideBalances)}
              </div>
            )}
          </div>
          {dailySeries.length === 0 ? (
            <div className="py-12 text-center text-xs text-[#64748B] dark:text-[#A4B1C4]">
              No daily expense activity in this range yet.
            </div>
          ) : (
            <div className="flex h-36 items-end gap-1 pt-2 sm:gap-2">
              {dailySeries.map((day, idx) => {
                const heightPct = Math.max(6, Math.round((day.amountPaise / maxDailyPaise) * 100));
                const isPeak =
                  analytics.behavioral.highestSpendDay?.date === day.date;
                return (
                  <button
                    key={day.date}
                    type="button"
                    onClick={() => setHoveredDayIdx(idx)}
                    onMouseEnter={() => setHoveredDayIdx(idx)}
                    onMouseLeave={() => setHoveredDayIdx(null)}
                    className="group flex flex-1 flex-col items-center gap-1.5"
                  >
                    <div className="flex h-28 w-full items-end justify-center rounded-[8px] border border-[#E2E8F0] bg-[#F5F7FC] px-0.5 pt-2 sm:px-1 dark:border-[#26364D] dark:bg-[#08111F]">
                      <motion.div
                        initial={{ scaleY: 0 }}
                        animate={{ scaleY: 1 }}
                        transition={{ duration: 0.35, delay: idx * 0.02, ease: [0.16, 1, 0.3, 1] }}
                        style={{ height: `${heightPct}%`, transformOrigin: 'bottom' }}
                        className={`w-full max-w-[20px] rounded-t-xs transition-opacity ${
                          isPeak
                            ? 'bg-[#D97706] dark:bg-[#FBBF24]'
                            : 'bg-[var(--fw-secondary)]/85 group-hover:bg-[var(--fw-secondary)] dark:bg-[var(--fw-secondary)]/85 dark:group-hover:bg-[var(--fw-secondary)]'
                        }`}
                      />
                    </div>
                    <span className="font-mono-num text-[9px] text-[#64748B] sm:text-[10px] dark:text-[#A4B1C4]">
                      {day.date.slice(8)}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <div className="fw-card p-4 sm:p-6 lg:col-span-5">
          <h2 className="font-display mb-4 text-base font-semibold text-[#172033] dark:text-[#F3F6FC]">
            Behavioral Spending Signals
          </h2>
          <div className="space-y-4 text-xs">
            <div className="space-y-1.5">
              <div className="flex justify-between text-[#172033] dark:text-[#F3F6FC]">
                <span>Weekday vs. Weekend Spending</span>
                <span className="font-mono-num">
                  Weekend {weekendShare}% · Weekday {100 - weekendShare}%
                </span>
              </div>
              <div className="flex h-2.5 overflow-hidden rounded-full bg-[#EEF2F9] dark:bg-[#16243A]">
                <motion.div
                  initial={{ scaleX: 0 }}
                  animate={{ scaleX: 1 }}
                  transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
                  className="bg-[var(--fw-primary)] dark:bg-[var(--fw-primary)]"
                  style={{ width: `${100 - weekendShare}%`, transformOrigin: 'left' }}
                />
                <motion.div
                  initial={{ scaleX: 0 }}
                  animate={{ scaleX: 1 }}
                  transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
                  className="bg-[var(--fw-secondary)] dark:bg-[var(--fw-secondary)]"
                  style={{ width: `${weekendShare}%`, transformOrigin: 'left' }}
                />
              </div>
              <div className="font-mono-num flex justify-between text-[#64748B] dark:text-[#A4B1C4]">
                <span>
                  Weekdays: {formatInrFromPaise(analytics.behavioral.weekdayExpensePaise, hideBalances)}
                </span>
                <span>
                  Weekends: {formatInrFromPaise(analytics.behavioral.weekendExpensePaise, hideBalances)}
                </span>
              </div>
            </div>

            {analytics.behavioral.highestSpendDay && (
              <div className="border-t border-[#E2E8F0] pt-3 dark:border-[#26364D]">
                <div className="text-[#64748B] dark:text-[#A4B1C4]">Highest Spending Day</div>
                <div className="font-mono-num mt-1 text-sm font-semibold text-[#172033] dark:text-[#F3F6FC]">
                  {formatShortDate(analytics.behavioral.highestSpendDay.date, dateFormat)} ·{' '}
                  {formatInrFromPaise(analytics.behavioral.highestSpendDay.amountPaise, hideBalances)}
                </div>
              </div>
            )}

            <div className="border-t border-[#E2E8F0] pt-3 dark:border-[#26364D]">
              <div className="mb-2 font-medium text-[#172033] dark:text-[#F3F6FC]">
                Top Merchants by Outflow
              </div>
              {analytics.topMerchants.length === 0 ? (
                <p className="text-[#64748B] dark:text-[#A4B1C4]">No merchant outflows yet.</p>
              ) : (
                <div className="space-y-2">
                  {analytics.topMerchants.slice(0, 5).map((m) => (
                    <div key={m.merchant} className="flex items-center justify-between">
                      <span className="truncate text-[#64748B] dark:text-[#A4B1C4]">
                        {m.merchant} ({m.txCount}x)
                      </span>
                      <span className="font-mono-num font-medium text-[#172033] dark:text-[#F3F6FC]">
                        {formatInrFromPaise(m.amountPaise, hideBalances)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Financial Health Score */}
      <div className="fw-card p-4 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#E2E8F0] pb-5 dark:border-[#26364D]">
          <div className="flex items-center gap-5">
            <RadialGauge value={healthScore.overallScore} label="of 100" size={82} tone={healthTone} />
            <div>
              <h2 className="font-display flex items-center gap-2 text-lg font-semibold text-[#172033] dark:text-[#F3F6FC]">
                <Activity className="h-4 w-4 text-[var(--fw-primary)] dark:text-[var(--fw-primary)]" />
                Financial Health Score
              </h2>
              <p className="text-xs text-[#64748B] dark:text-[#A4B1C4]">
                Data completeness: {healthScore.dataCompletenessPct}% · Change vs prior check:{' '}
                <span className="fw-text-income font-mono-num font-medium">
                  {healthScore.delta >= 0 ? '+' : ''}
                  {healthScore.delta} pts
                </span>
              </p>
            </div>
          </div>

          <div className="max-w-md text-xs text-[#64748B] dark:text-[#A4B1C4]">
            <div className="flex items-start gap-1.5">
              <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>{healthScore.disclaimer}</span>
            </div>
          </div>
        </div>

        {healthScore.missingSignals.length > 0 && (
          <div className="mt-4 flex items-start gap-2 rounded-[10px] border border-[#D97706]/30 bg-[#D97706]/10 px-4 py-2.5 text-xs text-[#D97706] dark:border-[#FBBF24]/30 dark:bg-[#FBBF24]/10 dark:text-[#FBBF24]">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>
              Score incomplete ({healthScore.dataCompletenessPct}% data):{' '}
              {healthScore.missingSignals.join(' · ')}.
            </span>
          </div>
        )}

        <div className="mt-5 grid grid-cols-1 gap-5 md:grid-cols-5">
          {healthScore.components.map((comp) => (
            <div key={comp.key} className="space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-[#172033] dark:text-[#F3F6FC]">
                  {comp.label}
                </span>
                <span className="font-mono-num text-[#64748B] dark:text-[#A4B1C4]">{comp.weightPct}%</span>
              </div>
              <div className="font-mono-num text-lg font-semibold text-[#172033] dark:text-[#F3F6FC]">
                {comp.score}/100
              </div>
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#EEF2F9] dark:bg-[#16243A]">
                <motion.div
                  initial={{ scaleX: 0 }}
                  animate={{ scaleX: 1 }}
                  transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
                  className={`h-full rounded-full ${
                    comp.status === 'STRONG'
                      ? 'bg-[#12805C] dark:bg-[#35D399]'
                      : comp.status === 'MODERATE'
                        ? 'bg-[#D97706] dark:bg-[#FBBF24]'
                        : 'bg-[#DC2626] dark:bg-[#F87171]'
                  }`}
                  style={{ width: `${comp.score}%`, transformOrigin: 'left' }}
                />
              </div>
              <p className="text-[11px] leading-relaxed text-[#64748B] dark:text-[#A4B1C4]">
                {comp.detail}
              </p>
            </div>
          ))}
        </div>

        <div className="mt-6 border-t border-[#E2E8F0] pt-4 dark:border-[#26364D]">
          <div className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-[#172033] dark:text-[#F3F6FC]">
            <TrendingUp className="fw-text-income h-3.5 w-3.5" />
            Priority Improvements
          </div>
          <ul className="space-y-1.5 text-xs text-[#64748B] dark:text-[#A4B1C4]">
            {healthScore.recommendations.map((rec, i) => (
              <li key={i} className="flex items-start gap-2">
                <CheckCircle2 className="fw-text-income mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span>{rec}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
};
