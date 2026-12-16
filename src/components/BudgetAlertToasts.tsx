import { budgetTier } from '../../shared/monthlyBudget.ts';
import React from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { AlertOctagon, AlertTriangle, ArrowRight, CalendarClock, X } from 'lucide-react';
import type { BudgetCategoryCheckResult, CreditCardScheduleAlert } from '../../shared/types.ts';
import { formatInrFromPaise } from '../lib/format.ts';

interface BudgetAlertToastsProps {
  alerts: BudgetCategoryCheckResult[];
  cardAlerts?: CreditCardScheduleAlert[];
  hideBalances: boolean;
  onDismiss: (alertKey: string) => void;
  onDismissCardAlert?: (alertKey: string) => void;
  onDismissAll: () => void;
  onViewBudgets: () => void;
  onViewCards?: () => void;
}

export function getBudgetAlertKey(item: BudgetCategoryCheckResult): string {
  return `${item.monthKey}:${item.categoryId}:${budgetTier(item.utilizationPct)}`;
}

export const BudgetAlertToasts: React.FC<BudgetAlertToastsProps> = ({
  alerts,
  cardAlerts = [],
  hideBalances,
  onDismiss,
  onDismissCardAlert,
  onDismissAll,
  onViewBudgets,
  onViewCards,
}) => {
  const totalCount = alerts.length + cardAlerts.length;
  if (totalCount === 0) return null;

  const visibleCardAlerts = cardAlerts.slice(0, 2);
  const remainingSlots = Math.max(1, 3 - visibleCardAlerts.length);
  const visibleBudgetAlerts = alerts.slice(0, remainingSlots);
  const hiddenCount = Math.max(
    0,
    totalCount - (visibleCardAlerts.length + visibleBudgetAlerts.length)
  );

  return (
    <aside
      aria-label="Financial & Credit Card Notifications"
      aria-live="polite"
      className="no-print pointer-events-none fixed right-6 bottom-6 z-40 hidden w-96 flex-col gap-2.5 lg:flex"
    >
      <AnimatePresence initial={false}>
        {visibleCardAlerts.map((alert) => {
          const isUrgent = alert.severity === 'ALERT';
          const kindLabel =
            alert.kind === 'EMI_DUE'
              ? 'Card EMI Alert'
              : alert.kind === 'BILL_DUE'
                ? 'Card Bill Due'
                : 'Bill Statement';
          return (
            <motion.div
              key={alert.key}
              initial={{ opacity: 0, y: 16, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 10, scale: 0.97 }}
              transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
              role="status"
              className={`pointer-events-auto rounded-2xl border bg-white p-4 shadow-lg dark:bg-[#101C2E] ${
                isUrgent
                  ? 'border-[#DC2626]/35 dark:border-[#F87171]/35'
                  : 'border-[#D97706]/35 dark:border-[#FBBF24]/35'
              }`}
            >
              <div className="flex items-start gap-3">
                <div
                  className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px] ${
                    isUrgent
                      ? 'bg-[#DC2626]/10 text-[#DC2626] dark:bg-[#F87171]/15 dark:text-[#F87171]'
                      : 'bg-[#D97706]/10 text-[#D97706] dark:bg-[#FBBF24]/15 dark:text-[#FBBF24]'
                  }`}
                >
                  <CalendarClock className="h-4 w-4" />
                </div>

                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`text-[11px] font-semibold uppercase tracking-wide ${
                        isUrgent
                          ? 'text-[#DC2626] dark:text-[#F87171]'
                          : 'text-[#D97706] dark:text-[#FBBF24]'
                      }`}
                    >
                      {kindLabel}
                    </span>
                    <button
                      type="button"
                      onClick={() => onDismissCardAlert?.(alert.key)}
                      aria-label={`Dismiss ${alert.cardName} notification`}
                      className="rounded-lg p-1 text-[#64748B] transition-colors hover:bg-[#F5F7FC] hover:text-[#172033] dark:text-[#A4B1C4] dark:hover:bg-[#16243A] dark:hover:text-[#F3F6FC]"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>

                  <p className="mt-0.5 text-sm font-semibold text-[#172033] dark:text-[#F3F6FC]">
                    {alert.title}
                  </p>
                  <p className="mt-1 text-xs leading-relaxed text-[#64748B] dark:text-[#A4B1C4]">
                    {alert.message}
                  </p>

                  <div className="mt-2.5 flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        onDismissCardAlert?.(alert.key);
                        onViewCards?.();
                      }}
                      className="inline-flex items-center gap-1 text-xs font-medium text-[var(--fw-secondary)] hover:underline dark:text-[var(--fw-secondary)]"
                    >
                      Open Credit Cards <ArrowRight className="h-3 w-3" />
                    </button>
                    {totalCount > 1 && (
                      <button
                        type="button"
                        onClick={onDismissAll}
                        className="text-[11px] font-medium text-[#64748B] hover:text-[#172033] dark:text-[#A4B1C4] dark:hover:text-[#F3F6FC]"
                      >
                        Dismiss all{hiddenCount > 0 ? ` (+${hiddenCount} more)` : ''}
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </motion.div>
          );
        })}

        {visibleBudgetAlerts.map((item) => {
          const alertKey = getBudgetAlertKey(item);
          const isExceeded = item.isExceeded;

          return (
            <motion.div
              key={alertKey}
              initial={{ opacity: 0, y: 16, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 10, scale: 0.97 }}
              transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
              role="status"
              className={`pointer-events-auto rounded-2xl border bg-white p-4 shadow-lg dark:bg-[#101C2E] ${
                isExceeded
                  ? 'border-[#DC2626]/35 dark:border-[#F87171]/35'
                  : 'border-[#D97706]/35 dark:border-[#FBBF24]/35'
              }`}
            >
              <div className="flex items-start gap-3">
                <div
                  className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px] ${
                    isExceeded
                      ? 'bg-[#DC2626]/10 text-[#DC2626] dark:bg-[#F87171]/15 dark:text-[#F87171]'
                      : 'bg-[#D97706]/10 text-[#D97706] dark:bg-[#FBBF24]/15 dark:text-[#FBBF24]'
                  }`}
                >
                  {isExceeded ? (
                    <AlertOctagon className="h-4 w-4" />
                  ) : (
                    <AlertTriangle className="h-4 w-4" />
                  )}
                </div>

                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`text-[11px] font-semibold uppercase tracking-wide ${
                        isExceeded
                          ? 'text-[#DC2626] dark:text-[#F87171]'
                          : 'text-[#D97706] dark:text-[#FBBF24]'
                      }`}
                    >
                      {isExceeded ? 'Budget Exceeded' : 'Budget progress'}
                    </span>
                    <button
                      type="button"
                      onClick={() => onDismiss(alertKey)}
                      aria-label={`Dismiss ${item.categoryName} budget alert`}
                      className="rounded-lg p-1 text-[#64748B] transition-colors hover:bg-[#F5F7FC] hover:text-[#172033] dark:text-[#A4B1C4] dark:hover:bg-[#16243A] dark:hover:text-[#F3F6FC]"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>

                  <p className="mt-0.5 text-sm font-semibold text-[#172033] dark:text-[#F3F6FC]">
                    {item.categoryName}{' '}
                    <span className="font-mono-num text-xs font-medium text-[#64748B] dark:text-[#A4B1C4]">
                      ({item.utilizationPct}%)
                    </span>
                  </p>

                  <p className="font-mono-num mt-1 text-xs leading-relaxed text-[#64748B] dark:text-[#A4B1C4]">
                    {isExceeded ? (
                      <>
                        Spent {formatInrFromPaise(item.spentPaise, hideBalances)} of{' '}
                        {formatInrFromPaise(item.limitPaise, hideBalances)} ·{' '}
                        <span className="font-semibold text-[var(--fw-accent)]">
                          Over by {formatInrFromPaise(item.overagePaise, hideBalances)}
                        </span>
                      </>
                    ) : (
                      <>
                        {formatInrFromPaise(item.spentPaise, hideBalances)} of{' '}
                        {formatInrFromPaise(item.limitPaise, hideBalances)} used ·{' '}
                        {formatInrFromPaise(Math.max(0, item.remainingPaise), hideBalances)} left
                      </>
                    )}
                  </p>

                  <div className="mt-2.5 flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        onDismiss(alertKey);
                        onViewBudgets();
                      }}
                      className="inline-flex items-center gap-1 text-xs font-medium text-[var(--fw-secondary)] hover:underline dark:text-[var(--fw-secondary)]"
                    >
                      View Budgets <ArrowRight className="h-3 w-3" />
                    </button>
                    {totalCount > 1 && (
                      <button
                        type="button"
                        onClick={onDismissAll}
                        className="text-[11px] font-medium text-[#64748B] hover:text-[#172033] dark:text-[#A4B1C4] dark:hover:text-[#F3F6FC]"
                      >
                        Dismiss all{hiddenCount > 0 ? ` (+${hiddenCount} more)` : ''}
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </motion.div>
          );
        })}
      </AnimatePresence>
    </aside>
  );
};
