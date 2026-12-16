import type { DashboardResponse, ForecastPoint, ForecastRecurringEvent, ForecastSummary, LoanRecord, RecurrenceFrequency, RecurringPaymentRecord } from './types.ts';
import { loanInstallmentsThrough } from './loans.ts';

export type ForecastHorizonOption = 'MONTH_END' | '90D' | '180D' | '365D';
export type RecurringProjectionFilter = 'ALL_ACTIVE' | 'ESSENTIAL_ONLY' | 'NONE';

export interface RecurringProjectionOptions {
  horizon?: ForecastHorizonOption;
  filterMode?: RecurringProjectionFilter;
  monthlySeries?: DashboardResponse['monthlySeries'];
  monthlyIncomeTargetPaise?: number;
  loans?: LoanRecord[];
}

export interface RecurringProjectionSummary {
  horizon: ForecastHorizonOption;
  horizonLabel: string;
  horizonEndDate: string;
  filterMode: RecurringProjectionFilter;
  projectedEndPaise: number;
  bestCaseEndPaise: number;
  conservativeEndPaise: number;
  baselineWithoutRecurringEndPaise: number;
  totalProjectedRecurringPaise: number;
  totalProjectedLoanPaise: number;
  projectedRecurringCount: number;
  monthlyRecurringRunRatePaise: number;
  lowestBalancePaise: number;
  lowestBalanceDate: string | null;
  shortageWarning: string | null;
  upcomingEvents: ForecastRecurringEvent[];
  assumptions: string[];
  series: ForecastPoint[];
}

function addDaysIso(dateStr: string, days: number): string {
  const d = new Date(`${dateStr}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function addMonthsClampedIso(anchorDateStr: string, monthsToAdd: number): string {
  const [yearStr, monthStr, dayStr] = anchorDateStr.split('-');
  const baseYear = Number(yearStr);
  const baseMonthIndex = Number(monthStr) - 1;
  const anchorDay = Number(dayStr);

  const totalMonths = baseYear * 12 + baseMonthIndex + monthsToAdd;
  const targetYear = Math.floor(totalMonths / 12);
  const targetMonthIndex = totalMonths % 12;
  const daysInTargetMonth = new Date(Date.UTC(targetYear, targetMonthIndex + 1, 0)).getUTCDate();
  const clampedDay = Math.min(anchorDay, daysInTargetMonth);

  return `${targetYear}-${String(targetMonthIndex + 1).padStart(2, '0')}-${String(clampedDay).padStart(2, '0')}`;
}

function advanceOccurrenceFromAnchor(
  anchorDateStr: string,
  stepIndex: number,
  frequency: RecurrenceFrequency
): string {
  if (stepIndex === 0) return anchorDateStr;
  switch (frequency) {
    case 'DAILY':
      return addDaysIso(anchorDateStr, stepIndex);
    case 'WEEKLY':
      return addDaysIso(anchorDateStr, stepIndex * 7);
    case 'QUARTERLY':
      return addMonthsClampedIso(anchorDateStr, stepIndex * 3);
    case 'HALF_YEARLY':
      return addMonthsClampedIso(anchorDateStr, stepIndex * 6);
    case 'YEARLY':
      return addMonthsClampedIso(anchorDateStr, stepIndex * 12);
    case 'MONTHLY':
    default:
      return addMonthsClampedIso(anchorDateStr, stepIndex);
  }
}

function normalizeMonthlyRecurringPaise(r: RecurringPaymentRecord): number {
  if (r.frequency === 'DAILY') return r.amountPaise * 30;
  if (r.frequency === 'WEEKLY') return Math.round((r.amountPaise * 52) / 12);
  if (r.frequency === 'QUARTERLY') return Math.round(r.amountPaise / 3);
  if (r.frequency === 'HALF_YEARLY') return Math.round(r.amountPaise / 6);
  if (r.frequency === 'YEARLY') return Math.round(r.amountPaise / 12);
  return r.amountPaise;
}

function diffDaysIso(startStr: string, endStr: string): number {
  const start = new Date(`${startStr}T12:00:00Z`).getTime();
  const end = new Date(`${endStr}T12:00:00Z`).getTime();
  return Math.round((end - start) / 86400000);
}

function formatInrCompactLabel(paise: number): string {
  return `₹${Math.round(paise / 100).toLocaleString('en-IN')}`;
}

export function projectRecurringPaymentsOntoForecast(
  baseForecast: ForecastSummary,
  recurringPayments: RecurringPaymentRecord[],
  options: RecurringProjectionOptions = {}
): RecurringProjectionSummary {
  const horizon: ForecastHorizonOption = options.horizon ?? '90D';
  const filterMode: RecurringProjectionFilter = options.filterMode ?? 'ALL_ACTIVE';
  const monthlySeries = options.monthlySeries ?? [];
  const todayStr = baseForecast.series[0]?.date ?? new Date().toISOString().slice(0, 10);

  const [curY, curM] = todayStr.split('-').map(Number);
  const curMonthLastDay = new Date(Date.UTC(curY, curM, 0)).getUTCDate();
  const curMonthEndStr = `${curY}-${String(curM).padStart(2, '0')}-${String(curMonthLastDay).padStart(2, '0')}`;
  const daysRemainingInCurMonth = Math.max(0, diffDaysIso(todayStr, curMonthEndStr));

  const horizonDaysMap: Record<ForecastHorizonOption, number> = {
    MONTH_END: Math.max(1, daysRemainingInCurMonth),
    '90D': 90,
    '180D': 180,
    '365D': 365,
  };
  const horizonLabelMap: Record<ForecastHorizonOption, string> = {
    MONTH_END: 'Month-End',
    '90D': '3-Month (90d)',
    '180D': '6-Month (180d)',
    '365D': '12-Month (1yr)',
  };

  const totalDays = horizonDaysMap[horizon];
  const horizonEndDate = addDaysIso(todayStr, totalDays);

  const activeRecurring = recurringPayments.filter((r) => {
    if (!r.active) return false;
    if (filterMode === 'NONE') return false;
    if (filterMode === 'ESSENTIAL_ONLY') return r.isEssential;
    return true;
  });

  const monthlyRecurringRunRatePaise = activeRecurring.reduce(
    (sum, r) => sum + normalizeMonthlyRecurringPaise(r),
    0
  );

  // Estimate daily discretionary burn rate & expected monthly income
  let avgDailyDiscretionaryPaise = 0;
  if (daysRemainingInCurMonth > 0 && baseForecast.expectedDiscretionaryPaise > 0) {
    avgDailyDiscretionaryPaise = Math.round(
      baseForecast.expectedDiscretionaryPaise / daysRemainingInCurMonth
    );
  } else if (monthlySeries.length > 0) {
    const activeExpMonths = monthlySeries.slice(-3).filter((m) => m.expensePaise > 0);
    if (activeExpMonths.length > 0) {
      const avgMonthlyExp =
        activeExpMonths.reduce((s, m) => s + m.expensePaise, 0) / activeExpMonths.length;
      const estimatedDiscretionaryMonthly = Math.max(
        0,
        avgMonthlyExp - monthlyRecurringRunRatePaise
      );
      avgDailyDiscretionaryPaise = Math.round(estimatedDiscretionaryMonthly / 30);
    }
  }

  let monthlyExpectedIncomePaise = options.monthlyIncomeTargetPaise ?? 0;
  if (monthlyExpectedIncomePaise <= 0 && monthlySeries.length > 0) {
    const activeIncMonths = monthlySeries.slice(-3).filter((m) => m.incomePaise > 0);
    if (activeIncMonths.length > 0) {
      monthlyExpectedIncomePaise = Math.round(
        activeIncMonths.reduce((s, m) => s + m.incomePaise, 0) / activeIncMonths.length
      );
    }
  }
  if (monthlyExpectedIncomePaise <= 0 && baseForecast.expectedRemainingIncomePaise > 0) {
    monthlyExpectedIncomePaise = baseForecast.expectedRemainingIncomePaise;
  }

  // Expand all recurring schedules into future occurrence dates within [todayStr, horizonEndDate]
  const occurrencesByDate = new Map<string, ForecastRecurringEvent[]>();
  const upcomingEvents: ForecastRecurringEvent[] = [];

  for (const rec of activeRecurring) {
    if (!rec.nextDueDate) continue;
    let stepIndex = 0;
    let occDate = rec.nextDueDate;
    let guard = 0;

    while (occDate < todayStr && guard < 400) {
      stepIndex += 1;
      occDate = advanceOccurrenceFromAnchor(rec.nextDueDate, stepIndex, rec.frequency);
      guard += 1;
    }

    while (occDate <= horizonEndDate && guard < 800) {
      const evt: ForecastRecurringEvent = {
        id: rec.id,
        name: rec.name,
        amountPaise: rec.amountPaise,
        date: occDate,
        frequency: rec.frequency,
        isEssential: rec.isEssential,
      };
      upcomingEvents.push(evt);
      const list = occurrencesByDate.get(occDate) ?? [];
      list.push(evt);
      occurrencesByDate.set(occDate, list);

      stepIndex += 1;
      occDate = advanceOccurrenceFromAnchor(rec.nextDueDate, stepIndex, rec.frequency);
      guard += 1;
    }
  }

  const loanEvents = loanInstallmentsThrough(options.loans ?? [], horizonEndDate, todayStr);
  for (const loan of loanEvents) {
    const date = loan.dueDate < todayStr ? todayStr : loan.dueDate;
    const event: ForecastRecurringEvent = { id: 'loan:' + loan.loanId, name: loan.name, amountPaise: loan.amountPaise,
      date, frequency: 'MONTHLY', isEssential: true, kind: 'LOAN', overdue: loan.dueDate < todayStr };
    const list = occurrencesByDate.get(date) ?? [];
    list.push(event);
    occurrencesByDate.set(date, list);
    upcomingEvents.push(event);
  }

  upcomingEvents.sort((a, b) => a.date.localeCompare(b.date));

  const startBalance = baseForecast.currentLiquidBalancePaise;
  let runningExpected = startBalance;
  let runningBest = startBalance;
  let runningCons = startBalance;
  let runningBaseline = startBalance;

  let lowestBalancePaise = startBalance;
  let lowestBalanceDate: string | null = todayStr;
  let totalProjectedRecurringPaise = 0;
  let totalProjectedLoanPaise = 0;
  const countOutflows = (events: ForecastRecurringEvent[]) => {
    for (const event of events) {
      if (event.kind === 'LOAN') totalProjectedLoanPaise += event.amountPaise;
      else totalProjectedRecurringPaise += event.amountPaise;
    }
  };

  const series: ForecastPoint[] = [
    {
      date: todayStr,
      label: 'Today',
      expectedPaise: startBalance,
      bestCasePaise: startBalance,
      conservativePaise: startBalance,
      baselineWithoutRecurringPaise: startBalance,
      recurringOutflowPaise: 0,
      recurringEvents: [],
      isActual: true,
    },
  ];

  const stride =
    horizon === 'MONTH_END' ? 2 : horizon === '90D' ? 5 : horizon === '180D' ? 7 : 14;

  let pendingEvents: ForecastRecurringEvent[] = [];
  let pendingRecurringPaise = 0;

  // Include any bills due on todayStr on step 1 or immediately in running balance if totalDays >= 1
  const todayEvents = occurrencesByDate.get(todayStr) ?? [];
  if (todayEvents.length > 0) {
    const todayRecurring = todayEvents.reduce((s, e) => s + e.amountPaise, 0);
    pendingEvents.push(...todayEvents);
    pendingRecurringPaise += todayRecurring;
    countOutflows(todayEvents);
    runningExpected -= todayRecurring;
    runningBest -= todayRecurring;
    runningCons -= todayRecurring;
    if (runningExpected < lowestBalancePaise) {
      lowestBalancePaise = runningExpected;
      lowestBalanceDate = todayStr;
    }
  }

  for (let step = 1; step <= totalDays; step++) {
    const dStr = addDaysIso(todayStr, step);
    const dObj = new Date(`${dStr}T12:00:00Z`);
    const dayOfMonth = dObj.getUTCDate();

    let incToday = 0;
    if (dStr <= curMonthEndStr) {
      if (dStr === curMonthEndStr) {
        incToday = baseForecast.expectedRemainingIncomePaise;
      }
    } else if (dayOfMonth === 1) {
      incToday = monthlyExpectedIncomePaise;
    }

    const dayEvents = occurrencesByDate.get(dStr) ?? [];
    const recurringToday = dayEvents.reduce((s, e) => s + e.amountPaise, 0);
    if (dayEvents.length > 0) {
      pendingEvents.push(...dayEvents);
      pendingRecurringPaise += recurringToday;
      countOutflows(dayEvents);
    }

    runningBaseline += incToday - avgDailyDiscretionaryPaise;
    runningExpected += incToday - recurringToday - avgDailyDiscretionaryPaise;
    runningBest += incToday - recurringToday - Math.round(avgDailyDiscretionaryPaise * 0.75);
    runningCons +=
      Math.round(incToday * 0.85) -
      recurringToday -
      Math.round(avgDailyDiscretionaryPaise * 1.25);

    if (runningExpected < lowestBalancePaise) {
      lowestBalancePaise = runningExpected;
      lowestBalanceDate = dStr;
    }

    const isMonthBoundary = dStr === curMonthEndStr || dayOfMonth === 1;
    const shouldEmitForBill =
      (horizon === 'MONTH_END' || horizon === '90D') && recurringToday > 0;
    const isCheckpoint =
      step === totalDays || step % stride === 0 || isMonthBoundary || shouldEmitForBill;

    if (isCheckpoint) {
      const label =
        horizon === '365D' || horizon === '180D'
          ? dObj.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })
          : dObj.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });

      series.push({
        date: dStr,
        label,
        expectedPaise: runningExpected,
        bestCasePaise: runningBest,
        conservativePaise: runningCons,
        baselineWithoutRecurringPaise: runningBaseline,
        recurringOutflowPaise: pendingRecurringPaise,
        recurringEvents: pendingEvents,
        isActual: false,
      });
      pendingEvents = [];
      pendingRecurringPaise = 0;
    }
  }

  let shortageWarning: string | null = null;
  const hasForecastSignals =
    startBalance !== 0 || totalProjectedRecurringPaise > 0 || avgDailyDiscretionaryPaise > 0;
  if (lowestBalancePaise < 0 && lowestBalanceDate) {
    shortageWarning = `Projected cash-flow shortfall of ${formatInrCompactLabel(Math.abs(lowestBalancePaise))} around ${lowestBalanceDate} after upcoming recurring commitments.`;
  } else if (hasForecastSignals && lowestBalancePaise < 500000 && lowestBalanceDate) {
    shortageWarning = `Projected liquid balance dips to ${formatInrCompactLabel(lowestBalancePaise)} around ${lowestBalanceDate}, below a ₹5,000 safety buffer.`;
  }

  const assumptions = [
    `Starting liquid balance across bank, savings & cash accounts: ${formatInrCompactLabel(startBalance)}.`,
    filterMode === 'NONE'
      ? 'Recurring payments excluded from projection.'
      : `${upcomingEvents.filter(e => !e.kind).length} scheduled recurring occurrence(s) totaling ${formatInrCompactLabel(totalProjectedRecurringPaise)} projected through ${horizonEndDate} (${formatInrCompactLabel(monthlyRecurringRunRatePaise)}/mo run-rate).`,
    'Overdue next loan installments are assumed paid today. Future loan installments use estimated reducing-balance schedules.',
    horizon === 'MONTH_END'
      ? `Remaining expected income this month: ${formatInrCompactLabel(baseForecast.expectedRemainingIncomePaise)}.`
      : monthlyExpectedIncomePaise > 0
        ? `Expected monthly income modeled at ${formatInrCompactLabel(monthlyExpectedIncomePaise)}/mo on the 1st of future months (plus ${formatInrCompactLabel(baseForecast.expectedRemainingIncomePaise)} remaining this month).`
        : 'No monthly income target or historical salary detected—projection reflects outflows against existing reserves.',
    avgDailyDiscretionaryPaise > 0
      ? `30-day discretionary burn rate applied: ${formatInrCompactLabel(avgDailyDiscretionaryPaise)}/day (Best Case 0.75×, Conservative 1.25×).`
      : 'Discretionary daily spend baseline is ₹0/day based on recent 30-day ledger activity.',
  ];

  return {
    horizon,
    horizonLabel: horizonLabelMap[horizon],
    horizonEndDate,
    filterMode,
    projectedEndPaise: runningExpected,
    bestCaseEndPaise: runningBest,
    conservativeEndPaise: runningCons,
    baselineWithoutRecurringEndPaise: runningBaseline,
    totalProjectedRecurringPaise,
    totalProjectedLoanPaise,
    projectedRecurringCount: upcomingEvents.filter(e => !e.kind).length,
    monthlyRecurringRunRatePaise,
    lowestBalancePaise,
    lowestBalanceDate,
    shortageWarning,
    upcomingEvents,
    assumptions,
    series,
  };
}

