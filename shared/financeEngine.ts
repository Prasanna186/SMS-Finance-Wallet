import { sanitizeWalletExtras } from './walletExtras.ts';
import { budgetTimeline, budgetPercent, budgetTier } from './monthlyBudget.ts';
import { validateLoanBackup } from './loans.ts';
import type {
  AccountRecord,
  AnalyticsResponse,
  BudgetAdvisorContextPayload,
  BudgetCategoryCheckResult,
  BudgetRecommendation,
  BudgetRecord,
  CategoryRecord,
  CreditCardScheduleAlert,
  CsvImportCandidate,
  DashboardResponse,
  FinancialHealthScore,
  FinancialInsight,
  ForecastPoint,
  ForecastSummary,
  HealthScoreComponent,
  ImportBatchRecord,
  LedgerEntry,
  NotificationItem,
  ParsedSmsCandidate,
  RecurringPaymentRecord,
  SavingsGoalRecord,
  ScenarioInput,
  ScenarioMonthPoint,
  ScenarioResult,
  TimeRangePreset,
  TransactionRecord,
  UserPreferences,
  UserProfile,
  WorkspaceBackupBundle,
} from './types.ts';

export interface WalletDataStore {
  users: UserProfile[];
  accounts: AccountRecord[];
  categories: CategoryRecord[];
  recycled?: TransactionRecord[];
  transactions: TransactionRecord[];
  ledgerEntries: LedgerEntry[];
  budgets: BudgetRecord[];
  goals: SavingsGoalRecord[];
  recurringPayments: RecurringPaymentRecord[];
  scenarios: ScenarioResult[];
  importBatches: ImportBatchRecord[];
  notifications: NotificationItem[];
}

export function generateId(prefix: string): string {
  const raw =
    typeof globalThis.crypto !== 'undefined' && typeof globalThis.crypto.randomUUID === 'function'
      ? globalThis.crypto.randomUUID().replace(/-/g, '').slice(0, 14)
      : `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
  return `${prefix}_${raw}`;
}

export function defaultPreferences(): UserPreferences {
  return {
    country: 'India',
    currency: 'INR',
    timezone: 'Asia/Kolkata',
    dateFormat: 'DD/MM/YYYY',
    theme: 'system',
    monthlyIncomeTargetPaise: 0,
    privacyHideBalances: false,
    smsDetectionConsent: true,
    smsAutoSaveHighConfidence: false,
    notifyBudgetAlerts: true,
    notifyUpcomingBills: true,
    notifyLowBalance: true,
  };
}

export function createDefaultCategoriesForUser(userId: string): CategoryRecord[] {
  const defs: Array<Omit<CategoryRecord, 'id' | 'userId'>> = [
    // Income
    { name: 'Salary', kind: 'INCOME', color: '#059669', icon: 'Briefcase', merchantKeywords: ['salary', 'payroll', 'infosys', 'tcs', 'wipro', 'razorpayx'], isDefault: true },
    { name: 'Freelance Income', kind: 'INCOME', color: '#0D9488', icon: 'Laptop', merchantKeywords: ['freelance', 'consulting', 'upwork', 'stripe'], isDefault: true },
    { name: 'Interest & Dividends', kind: 'INCOME', color: '#0284C7', icon: 'TrendingUp', merchantKeywords: ['interest', 'dividend', 'fd int', 'zerodha'], isDefault: true },
    { name: 'Refunds & Cashback', kind: 'INCOME', color: '#16A34A', icon: 'RotateCcw', merchantKeywords: ['refund', 'cashback', 'reversal'], isDefault: true },
    { name: 'Other Income', kind: 'INCOME', color: '#64748B', icon: 'PlusCircle', merchantKeywords: ['gift', 'bonus'], isDefault: true },
    // Expense
    { name: 'Food & Dining', kind: 'EXPENSE', color: '#EA580C', icon: 'Utensils', merchantKeywords: ['swiggy', 'zomato', 'starbucks', 'third wave', 'chai', 'restaurant', 'cafe', 'kfc', 'dominos'], isDefault: true },
    { name: 'Groceries', kind: 'EXPENSE', color: '#16A34A', icon: 'ShoppingBasket', merchantKeywords: ['blinkit', 'zepto', 'bigbasket', 'instamart', 'dmart', 'reliance smart', 'supermarket'], isDefault: true },
    { name: 'Rent & Housing', kind: 'EXPENSE', color: '#2563EB', icon: 'Home', merchantKeywords: ['rent', 'nobroker', 'mygate', 'landlord', 'maintenance'], isDefault: true },
    { name: 'Transportation', kind: 'EXPENSE', color: '#0284C7', icon: 'Car', merchantKeywords: ['uber', 'ola', 'rapido', 'metro', 'namma metro', 'irctc', 'petrol', 'fuel', 'indigo'], isDefault: true },
    { name: 'Shopping', kind: 'EXPENSE', color: '#7C3AED', icon: 'ShoppingBag', merchantKeywords: ['amazon', 'flipkart', 'myntra', 'ajio', 'croma', 'apple', 'nykaa'], isDefault: true },
    { name: 'Utilities & Bills', kind: 'EXPENSE', color: '#D97706', icon: 'Zap', merchantKeywords: ['bescom', 'electricity', 'airtel', 'jio', 'act fibernet', 'broadband', 'gas', 'water', 'recharge'], isDefault: true },
    { name: 'Entertainment', kind: 'EXPENSE', color: '#DB2777', icon: 'Film', merchantKeywords: ['netflix', 'spotify', 'hotstar', 'prime video', 'bookmyshow', 'pvr', 'inox', 'youtube'], isDefault: true },
    { name: 'Healthcare', kind: 'EXPENSE', color: '#DC2626', icon: 'HeartPulse', merchantKeywords: ['apollo', 'pharmeasy', '1mg', 'practo', 'clinic', 'hospital', 'pharmacy'], isDefault: true },
    { name: 'Subscriptions', kind: 'EXPENSE', color: '#4F46E5', icon: 'Repeat', merchantKeywords: ['icloud', 'google one', 'chatgpt', 'notion', 'cult.fit', 'gym', 'membership'], isDefault: true },
    { name: 'Loan & EMI', kind: 'EXPENSE', color: '#B91C1C', icon: 'Landmark', merchantKeywords: ['emi', 'loan', 'bajaj finserv', 'hdfc loan'], isDefault: true },
    { name: 'Travel', kind: 'EXPENSE', color: '#0891B2', icon: 'Plane', merchantKeywords: ['makemytrip', 'goibibo', 'airbnb', 'hotel', 'flight'], isDefault: true },
    { name: 'Education', kind: 'EXPENSE', color: '#475569', icon: 'GraduationCap', merchantKeywords: ['udemy', 'coursera', 'books', 'tuition'], isDefault: true },
  ];

  return defs.map((d) => ({
    ...d,
    id: generateId('cat'),
    userId,
  }));
}

export function buildLedgerForTransaction(tx: TransactionRecord): LedgerEntry[] {
  const entries: LedgerEntry[] = [];
  if (tx.type === 'INCOME' || tx.type === 'REFUND') {
    entries.push({
      id: generateId('led'),
      userId: tx.userId,
      transactionId: tx.id,
      accountId: tx.accountId,
      debitPaise: 0,
      creditPaise: tx.amountPaise,
      date: tx.date,
      entryKind: tx.type,
      memo: `${tx.type}: ${tx.merchant || tx.description}`,
    });
  } else if (tx.type === 'EXPENSE' || tx.type === 'GOAL_FUNDING') {
    entries.push({
      id: tx.type === 'GOAL_FUNDING' ? 'goal_' + tx.id : generateId('led'),
      userId: tx.userId,
      transactionId: tx.id,
      accountId: tx.accountId,
      debitPaise: tx.amountPaise,
      creditPaise: 0,
      date: tx.date,
      entryKind: tx.type,
      memo: `${tx.type}: ${tx.merchant || tx.description}`,
    });
  } else if ((tx.type === 'TRANSFER' || tx.type === 'CREDIT_CARD_PAYMENT') && tx.toAccountId) {
    entries.push({
      id: generateId('led'),
      userId: tx.userId,
      transactionId: tx.id,
      accountId: tx.accountId,
      debitPaise: tx.amountPaise,
      creditPaise: 0,
      date: tx.date,
      entryKind: tx.type,
      memo: `${tx.type} out -> ${tx.toAccountId}`,
    });
    entries.push({
      id: generateId('led'),
      userId: tx.userId,
      transactionId: tx.id,
      accountId: tx.toAccountId,
      debitPaise: 0,
      creditPaise: tx.amountPaise,
      date: tx.date,
      entryKind: tx.type,
      memo: `${tx.type} in <- ${tx.accountId}`,
    });
  } else if (tx.type === 'ADJUSTMENT') {
    const isPositive = tx.amountPaise >= 0;
    entries.push({
      id: generateId('led'),
      userId: tx.userId,
      transactionId: tx.id,
      accountId: tx.accountId,
      debitPaise: isPositive ? 0 : Math.abs(tx.amountPaise),
      creditPaise: isPositive ? tx.amountPaise : 0,
      date: tx.date,
      entryKind: 'ADJUSTMENT',
      memo: `Reconciliation adjustment: ${tx.description}`,
    });
  }
  return entries;
}

export function formatInr(paise: number): string {
  const rupees = paise / 100;
  const sign = rupees < 0 ? '-' : '';
  return `${sign}₹${Math.abs(rupees).toLocaleString('en-IN', {
    minimumFractionDigits: Math.abs(paise) % 100 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  })}`;
}

export function computeAccountBalances(
  db: WalletDataStore,
  userId: string
): AccountRecord[] {
  const accounts = db.accounts.filter((a) => a.userId === userId && !a.archived);
  const ledger = db.ledgerEntries.filter((l) => l.userId === userId);
  const deltaMap = new Map<string, number>();

  for (const entry of ledger) {
    const current = deltaMap.get(entry.accountId) ?? 0;
    deltaMap.set(entry.accountId, current + entry.creditPaise - entry.debitPaise);
  }

  return accounts.map((acc) => ({
    ...acc,
    currentBalancePaise: acc.openingBalancePaise + (deltaMap.get(acc.id) ?? 0),
  }));
}

export function walletDate(date = new Date()): string {
  // The wallet uses Indian calendar dates, including on UTC servers.
  return new Date(date.getTime() + 330 * 60000).toISOString().slice(0, 10);
}

export function resolveTimeRange(
  preset: TimeRangePreset,
  customStart?: string,
  customEnd?: string
): { startDate: string; endDate: string; prevStartDate: string; prevEndDate: string } {
  const now = new Date(walletDate() + 'T00:00:00Z');
  const toIso = (d: Date) => d.toISOString().slice(0, 10);
  const todayIso = toIso(now);

  const firstDay = (offset = 0, day = 1) =>
    new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + offset, day));
  let start = firstDay();
  let end = new Date(now);

  switch (preset) {
    case 'today':
      start = new Date(now);
      end = new Date(now);
      break;
    case 'week': {
      const day = now.getUTCDay();
      const diff = day === 0 ? 6 : day - 1;
      start = new Date(now);
      start.setUTCDate(now.getUTCDate() - diff);
      break;
    }
    case 'month':
      start = firstDay();
      end = new Date(now);
      break;
    case 'last_month':
      start = firstDay(-1);
      end = firstDay(0, 0);
      break;
    case '3m':
      start = firstDay(-2);
      break;
    case '6m':
      start = firstDay(-5);
      break;
    case 'year':
      start = firstDay(-now.getUTCMonth());
      break;
    case 'custom':
      if (customStart && customEnd && customStart <= customEnd &&
          /^\d{4}-\d{2}-\d{2}$/.test(customStart) && /^\d{4}-\d{2}-\d{2}$/.test(customEnd) &&
          Number.isFinite(Date.parse(customStart)) && Number.isFinite(Date.parse(customEnd))) {
        start = new Date(customStart);
        end = new Date(customEnd);
      }
      break;
  }

  const startDate = toIso(start);
  const endDate = preset !== 'custom' && end.getTime() > now.getTime() ? todayIso : toIso(end);
  const spanDays = Math.max(
    1,
    Math.round((new Date(endDate).getTime() - new Date(startDate).getTime()) / 86400000) + 1
  );
  const prevEnd = new Date(new Date(startDate).getTime() - 86400000);
  const prevStart = new Date(prevEnd.getTime() - (spanDays - 1) * 86400000);

  return {
    startDate,
    endDate,
    prevStartDate: toIso(prevStart),
    prevEndDate: toIso(prevEnd),
  };
}

export function matchMerchantCategory(
  categories: CategoryRecord[], text: string, kind: 'INCOME' | 'EXPENSE'
): string | undefined {
  const lower = text.toLowerCase();
  let best: { id: string; length: number; keyword: string } | undefined;
  for (const category of categories.filter(c => c.kind === kind)) {
    for (const raw of category.merchantKeywords ?? []) {
      const keyword = raw.trim().toLowerCase();
      if (!keyword || !lower.includes(keyword)) continue;
      if (!best || keyword.length > best.length ||
        (keyword.length === best.length && `${keyword}:${category.id}` < `${best.keyword}:${best.id}`)) {
        best = { id: category.id, length: keyword.length, keyword };
      }
    }
  }
  return best?.id;
}

export function suggestCategoryForText(
  categories: CategoryRecord[], text: string, kind: 'INCOME' | 'EXPENSE'
): string | undefined {
  return matchMerchantCategory(categories, text, kind) ?? categories.find(c => c.kind === kind)?.id;
}

export function detectDuplicateTransaction(
  existing: TransactionRecord[],
  candidate: {
    accountId?: string;
    amountPaise: number;
    date: string;
    referenceNumber?: string;
    merchant?: string;
  }
): { isDuplicate: boolean; reason?: string } {
  const targetTime = new Date(candidate.date).getTime();

  for (const tx of existing) {
    if (
      candidate.referenceNumber &&
      tx.referenceNumber &&
      candidate.referenceNumber.trim().toLowerCase() === tx.referenceNumber.trim().toLowerCase()
    ) {
      return {
        isDuplicate: true,
        reason: `Matches reference ${tx.referenceNumber} on ${tx.date}`,
      };
    }

    const txTime = new Date(tx.date).getTime();
    if (candidate.referenceNumber && tx.referenceNumber) continue;
    const withinOneDay = Math.abs(txTime - targetTime) <= 86400000;
    const sameAccount = !candidate.accountId || tx.accountId === candidate.accountId;

    if (sameAccount && tx.amountPaise === candidate.amountPaise && withinOneDay) {
      return {
        isDuplicate: true,
        reason: `Same amount (${formatInr(tx.amountPaise)}) recorded on ${tx.date} (${tx.merchant || tx.description})`,
      };
    }
  }
  return { isDuplicate: false };
}

export function getExpenseCategoryBreakdown(
  txs: TransactionRecord[],
  categories: CategoryRecord[]
): Map<string, number> {
  const map = new Map<string, number>();
  const fallbackId = categories.find((c) => c.kind === 'EXPENSE')?.id ?? 'uncategorized';

  for (const tx of txs) {
    if (tx.type !== 'EXPENSE') continue;
    if (tx.splits && tx.splits.length > 0) {
      for (const split of tx.splits) {
        map.set(split.categoryId, (map.get(split.categoryId) ?? 0) + split.amountPaise);
      }
    } else {
      const catId = tx.categoryId ?? fallbackId;
      map.set(catId, (map.get(catId) ?? 0) + tx.amountPaise);
    }
  }
  return map;
}

export function buildDashboard(
  db: WalletDataStore,
  userId: string,
  range: TimeRangePreset = 'month',
  customStart?: string,
  customEnd?: string
): DashboardResponse {
  const accounts = computeAccountBalances(db, userId);
  const categories = db.categories.filter((c) => c.userId === userId);
  const allTxs = db.transactions
    .filter((t) => t.userId === userId)
    .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt));

  const { startDate, endDate, prevStartDate, prevEndDate } = resolveTimeRange(
    range,
    customStart,
    customEnd
  );

  const periodTxs = allTxs.filter((t) => t.date >= startDate && t.date <= endDate);
  const prevTxs = allTxs.filter((t) => t.date >= prevStartDate && t.date <= prevEndDate);

  const sumIncome = (list: TransactionRecord[]) =>
    list
      .filter((t) => t.type === 'INCOME' || t.type === 'REFUND')
      .reduce((acc, t) => acc + t.amountPaise, 0);

  const sumExpense = (list: TransactionRecord[]) =>
    list.filter((t) => t.type === 'EXPENSE').reduce((acc, t) => acc + t.amountPaise, 0);

  const periodIncomePaise = sumIncome(periodTxs);
  const periodExpensePaise = sumExpense(periodTxs);
  const prevPeriodIncomePaise = sumIncome(prevTxs);
  const prevPeriodExpensePaise = sumExpense(prevTxs);

  const includedAccounts = accounts.filter((a) => a.includeInTotals);
  const totalTrackedAssetsPaise = includedAccounts
    .filter((a) => a.type !== 'CREDIT_CARD')
    .reduce((acc, a) => acc + (a.currentBalancePaise ?? 0), 0);

  const creditCardOutstandingPaise = includedAccounts
    .filter((a) => a.type === 'CREDIT_CARD')
    .reduce((acc, a) => acc + Math.max(0, -(a.currentBalancePaise ?? 0)), 0);

  const netWorthPaise = totalTrackedAssetsPaise - creditCardOutstandingPaise;

  const catSpendMap = getExpenseCategoryBreakdown(periodTxs, categories);
  const spendingByCategory = Array.from(catSpendMap.entries())
    .map(([categoryId, amountPaise]) => {
      const cat = categories.find((c) => c.id === categoryId);
      return {
        categoryId,
        categoryName: cat?.name ?? 'Other',
        color: cat?.color ?? '#64748B',
        amountPaise,
        sharePct: periodExpensePaise > 0 ? Math.round((amountPaise / periodExpensePaise) * 1000) / 10 : 0,
      };
    })
    .sort((a, b) => b.amountPaise - a.amountPaise);

  const monthlySeries: DashboardResponse['monthlySeries'] = [];
  const now = new Date();
  for (let i = 5; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    const label = d.toLocaleDateString('en-IN', { month: 'short', year: '2-digit' });
    const monthTxs = allTxs.filter((t) => t.date.startsWith(key));
    const inc = sumIncome(monthTxs);
    const exp = sumExpense(monthTxs);
    monthlySeries.push({
      monthKey: key,
      label,
      incomePaise: inc,
      expensePaise: exp,
      savingsPaise: inc - exp,
    });
  }

  const currentMonthKey = walletDate().slice(0, 7);
  const budget = db.budgets.find((b) => b.userId === userId && b.monthKey === currentMonthKey);
  const currentMonthTxs = allTxs.filter((t) => t.date.startsWith(currentMonthKey));
  const currentCatMap = getExpenseCategoryBreakdown(currentMonthTxs, categories);
  const monthly = budgetTimeline(db.budgets.filter(b=>b.userId===userId),allTxs,currentMonthKey+'-01')[0];

  const budgetUtilization = {
    totalLimitPaise: monthly.limit,
    totalSpentPaise: monthly.spent,
    utilizationPct: monthly.pct,
    categoryBreakdown: (budget?.categoryLimits ?? []).map((cl) => {
      const cat = categories.find((c) => c.id === cl.categoryId);
      const spent = currentCatMap.get(cl.categoryId) ?? 0;
      return {
        categoryId: cl.categoryId,
        categoryName: cat?.name ?? 'Category',
        color: cat?.color ?? '#64748B',
        limitPaise: cl.limitPaise,
        spentPaise: spent,
        remainingPaise: cl.limitPaise - spent,
      };
    }),
  };

  const upcomingBills = db.recurringPayments
    .filter((r) => r.userId === userId && r.active)
    .sort((a, b) => a.nextDueDate.localeCompare(b.nextDueDate));

  const goals = db.goals.filter((g) => g.userId === userId);
  const insights = buildExplainableInsights(db, userId);
  const forecast = buildForecast(db, userId);
  const healthScore = buildHealthScore(db, userId);

  return {
    range,
    startDate,
    endDate,
    totalTrackedAssetsPaise,
    creditCardOutstandingPaise,
    netWorthPaise,
    periodIncomePaise,
    periodExpensePaise,
    netCashFlowPaise: periodIncomePaise - periodExpensePaise,
    prevPeriodIncomePaise,
    prevPeriodExpensePaise,
    accounts,
    spendingByCategory,
    monthlySeries,
    budgetUtilization,
    upcomingBills,
    recentTransactions: periodTxs.slice(0, 12),
    goals,
    insights,
    forecast,
    healthScore,
  };
}

export const DEFAULT_BUDGET_WARNING_THRESHOLD_PCT = 70;

/**
 * Checks whether a budget category has exceeded its limit or is approaching it
 * (at or above the warning threshold, defaulting to 80% utilization).
 */
export function checkBudgetCategoryExceeded(params: {
  categoryId: string;
  categoryName: string;
  limitPaise: number;
  spentPaise: number;
  monthKey?: string;
  warningThresholdPct?: number;
}): BudgetCategoryCheckResult {
  const warningThresholdPct = params.warningThresholdPct ?? DEFAULT_BUDGET_WARNING_THRESHOLD_PCT;
  const monthKey = params.monthKey ?? new Date().toISOString().slice(0, 7);
  const limitPaise = Math.max(0, Math.round(params.limitPaise));
  const spentPaise = Math.max(0, Math.round(params.spentPaise));
  const remainingPaise = limitPaise - spentPaise;
  const overagePaise = Math.max(0, spentPaise - limitPaise);
  const utilizationPct =
    budgetPercent(spentPaise,limitPaise);

  const isExceeded = limitPaise > 0 && spentPaise > limitPaise;
  const isApproachingLimit =
    !isExceeded && limitPaise > 0 && utilizationPct >= warningThresholdPct;
  const status = isExceeded
    ? 'EXCEEDED'
    : isApproachingLimit
      ? 'APPROACHING_LIMIT'
      : 'ON_TRACK';

  return {
    categoryId: params.categoryId,
    categoryName: params.categoryName,
    monthKey,
    limitPaise,
    spentPaise,
    remainingPaise,
    overagePaise,
    utilizationPct,
    warningThresholdPct,
    isApproachingLimit,
    isExceeded,
    status,
  };
}

/**
 * Evaluates all configured category limits for a user's monthly budget and returns
 * threshold check results ordered by highest utilization percentage first.
 */
export function checkUserBudgetCategories(
  db: WalletDataStore,
  userId: string,
  options?: {
    monthKey?: string;
    warningThresholdPct?: number;
    categoryIds?: string[];
  }
): BudgetCategoryCheckResult[] {
  const monthKey = options?.monthKey ?? walletDate().slice(0, 7);
  const warningThresholdPct =
    options?.warningThresholdPct ?? DEFAULT_BUDGET_WARNING_THRESHOLD_PCT;
  const budget =
    db.budgets.find((b) => b.userId === userId && b.monthKey === monthKey);
  if (!budget || budget.categoryLimits.length === 0) return [];

  const categories = db.categories.filter((c) => c.userId === userId);
  const monthExpenseTxs = db.transactions.filter(
    (t) => t.userId === userId && t.type === 'EXPENSE' && t.date.startsWith(monthKey)
  );
  const catSpendMap = getExpenseCategoryBreakdown(monthExpenseTxs, categories);
  const filterSet = options?.categoryIds?.length ? new Set(options.categoryIds) : null;

  return budget.categoryLimits
    .filter((cl) => cl.limitPaise > 0 && (!filterSet || filterSet.has(cl.categoryId)))
    .map((cl) => {
      const cat = categories.find((c) => c.id === cl.categoryId);
      const spentPaise = catSpendMap.get(cl.categoryId) ?? 0;
      return checkBudgetCategoryExceeded({
        categoryId: cl.categoryId,
        categoryName: cat?.name ?? 'Category',
        limitPaise: cl.limitPaise,
        spentPaise,
        monthKey,
        warningThresholdPct,
      });
    })
    .sort((a, b) => b.utilizationPct - a.utilizationPct);
}

/**
 * Checks budget categories for approaching or exceeded thresholds and returns new,
 * deduplicated NotificationItem records to persist when budget alerts are enabled.
 */
export function evaluateBudgetLimitNotifications(
  db: WalletDataStore,
  userId: string,
  options?: {
    monthKey?: string;
    warningThresholdPct?: number;
    categoryIds?: string[];
  }
): NotificationItem[] {
  const user = db.users.find((u) => u.id === userId);
  if (user && user.preferences.notifyBudgetAlerts === false) {
    return [];
  }

  const monthKey = options?.monthKey ?? walletDate().slice(0,7);
  const checks = checkUserBudgetCategories(db,userId,{...options,monthKey});
  const monthly = budgetTimeline(db.budgets.filter(b=>b.userId===userId),
    db.transactions.filter(t=>t.userId===userId),monthKey+'-01')[0];
  if (monthly?.limit) checks.push(checkBudgetCategoryExceeded({
    categoryId:'__monthly__',categoryName:'Monthly budget',monthKey,
    limitPaise:monthly.limit,spentPaise:monthly.spent,
  }));
  const existing = db.notifications.filter(n=>n.userId===userId && n.category==='BUDGET');
  const nowIso = new Date().toISOString();
  const created: NotificationItem[] = [];
  for (const check of checks) {
    const tier = budgetTier(check.utilizationPct);
    if (!tier || check.utilizationPct < (options?.warningThresholdPct ?? 0)) continue;
    const title = check.categoryName.slice(0,140) + ' · ' + tier + '% budget milestone';
    if (existing.some(n=>n.title===title && n.message.includes(monthKey))) continue;
    const severity: NotificationItem['severity'] = tier===100 ? 'ALERT' : tier>=80 ? 'WARNING' : 'INFO';
    const message = monthKey + ' · ' + check.utilizationPct + '% used. ' +
      (check.isExceeded ? 'Spending exceeds the limit.' : 'Review spending in Budgets.');
    created.push({
      id: generateId('ntf'),
      userId,
      category: 'BUDGET',
      severity,
      title: title.slice(0, 200),
      message: message.slice(0, 600),
      read: false,
      createdAt: nowIso,
    });
  }

  return created;
}

export function getNextMonthlyOccurrence(
  day: number,
  referenceDate: Date = new Date()
): { isoDate: string; daysUntil: number } {
  const clampedDay = Math.min(28, Math.max(1, Math.round(day)));
  const startOfToday = new Date(
    referenceDate.getFullYear(),
    referenceDate.getMonth(),
    referenceDate.getDate()
  );
  const candidate = new Date(
    referenceDate.getFullYear(),
    referenceDate.getMonth(),
    clampedDay
  );
  if (candidate.getTime() < startOfToday.getTime()) {
    candidate.setMonth(candidate.getMonth() + 1);
  }
  const y = candidate.getFullYear();
  const m = String(candidate.getMonth() + 1).padStart(2, '0');
  const d = String(candidate.getDate()).padStart(2, '0');
  const daysUntil = Math.max(
    0,
    Math.round((candidate.getTime() - startOfToday.getTime()) / 86400000)
  );
  return { isoDate: `${y}-${m}-${d}`, daysUntil };
}

export function getCreditCardDueAlerts(
  accounts: AccountRecord[],
  referenceDate: Date = new Date(),
  windowDays = 5
): CreditCardScheduleAlert[] {
  const alerts: CreditCardScheduleAlert[] = [];

  for (const card of accounts) {
    if (card.type !== 'CREDIT_CARD' || card.archived) continue;
    const outstandingPaise =
      (card.currentBalancePaise ?? 0) < 0 ? Math.abs(card.currentBalancePaise ?? 0) : 0;

    if (card.dueDay && card.dueDay >= 1 && card.dueDay <= 28) {
      const next = getNextMonthlyOccurrence(card.dueDay, referenceDate);
      if (next.daysUntil <= windowDays) {
        const timing =
          next.daysUntil === 0
            ? 'due today'
            : next.daysUntil === 1
              ? 'due tomorrow'
              : `due in ${next.daysUntil} days`;
        const dueCopy =
          outstandingPaise > 0
            ? `Outstanding ${formatInr(outstandingPaise)} is ${timing} (${next.isoDate}).`
            : `Payment due date is ${timing} (${next.isoDate}).`;
        alerts.push({
          key: `${card.id}:BILL_DUE:${next.isoDate}`,
          cardId: card.id,
          cardName: card.name,
          kind: 'BILL_DUE',
          dayOfMonth: card.dueDay,
          nextDate: next.isoDate,
          daysUntil: next.daysUntil,
          amountPaise: outstandingPaise,
          severity: next.daysUntil <= 1 ? 'ALERT' : 'WARNING',
          title: `${card.name} Bill Due ${next.daysUntil === 0 ? 'Today' : `on ${next.isoDate}`}`,
          message: dueCopy,
        });
      }
    }

    if (card.emiDay && card.emiDay >= 1 && card.emiDay <= 28) {
      const next = getNextMonthlyOccurrence(card.emiDay, referenceDate);
      if (next.daysUntil <= windowDays) {
        const emiAmt = card.emiAmountPaise ?? 0;
        const timing =
          next.daysUntil === 0
            ? 'scheduled today'
            : next.daysUntil === 1
              ? 'scheduled tomorrow'
              : `in ${next.daysUntil} days`;
        const amtLabel = emiAmt > 0 ? ` of ${formatInr(emiAmt)}` : '';
        alerts.push({
          key: `${card.id}:EMI_DUE:${next.isoDate}`,
          cardId: card.id,
          cardName: card.name,
          kind: 'EMI_DUE',
          dayOfMonth: card.emiDay,
          nextDate: next.isoDate,
          daysUntil: next.daysUntil,
          amountPaise: emiAmt,
          severity: next.daysUntil <= 1 ? 'ALERT' : 'WARNING',
          title: `${card.name} EMI ${next.daysUntil === 0 ? 'Due Today' : `Due on ${next.isoDate}`}`,
          message: `Credit card EMI${amtLabel} is ${timing} (${next.isoDate}).`,
        });
      }
    }

    if (card.statementDay && card.statementDay >= 1 && card.statementDay <= 28) {
      const next = getNextMonthlyOccurrence(card.statementDay, referenceDate);
      if (next.daysUntil <= Math.min(3, windowDays)) {
        const timing =
          next.daysUntil === 0
            ? 'generates today'
            : next.daysUntil === 1
              ? 'generates tomorrow'
              : `generates in ${next.daysUntil} days`;
        alerts.push({
          key: `${card.id}:BILL_STATEMENT:${next.isoDate}`,
          cardId: card.id,
          cardName: card.name,
          kind: 'BILL_STATEMENT',
          dayOfMonth: card.statementDay,
          nextDate: next.isoDate,
          daysUntil: next.daysUntil,
          amountPaise: outstandingPaise,
          severity: 'INFO',
          title: `${card.name} Statement ${next.daysUntil === 0 ? 'Today' : `on ${next.isoDate}`}`,
          message: `Monthly bill statement ${timing} (${next.isoDate}).`,
        });
      }
    }
  }

  const sevRank = { ALERT: 0, WARNING: 1, INFO: 2 };
  return alerts.sort(
    (a, b) => a.daysUntil - b.daysUntil || sevRank[a.severity] - sevRank[b.severity]
  );
}

/**
 * Generates deduplicated PAYMENT NotificationItem entries for upcoming credit card
 * Bill Due dates, EMI dates, and Statement dates when notifyUpcomingBills is enabled.
 */
export function evaluateCreditCardDueNotifications(
  db: WalletDataStore,
  userId: string,
  referenceDate: Date = new Date()
): NotificationItem[] {
  const user = db.users.find((u) => u.id === userId);
  if (user && user.preferences.notifyUpcomingBills === false) {
    return [];
  }

  const accountsWithBalances = computeAccountBalances(db, userId);
  const upcoming = getCreditCardDueAlerts(accountsWithBalances, referenceDate, 5);
  if (upcoming.length === 0) return [];

  const existingPaymentNotifs = db.notifications.filter(
    (n) => n.userId === userId && n.category === 'PAYMENT'
  );
  const nowIso = new Date().toISOString();
  const created: NotificationItem[] = [];

  for (const alert of upcoming) {
    const kindMarker =
      alert.kind === 'EMI_DUE'
        ? 'EMI'
        : alert.kind === 'BILL_DUE'
          ? 'Bill Due'
          : 'Statement';
    const alreadyNotified = existingPaymentNotifs.some(
      (n) =>
        n.title.includes(alert.cardName) &&
        n.title.includes(kindMarker) &&
        n.message.includes(alert.nextDate)
    );
    if (alreadyNotified) continue;

    created.push({
      id: generateId('ntf'),
      userId,
      category: 'PAYMENT',
      severity: alert.severity,
      title: alert.title.slice(0, 200),
      message: alert.message.slice(0, 600),
      read: false,
      createdAt: nowIso,
    });
  }

  return created;
}

export function buildBudgetRecommendations(
  db: WalletDataStore,
  userId: string
): BudgetRecommendation[] {
  const categories = db.categories.filter((c) => c.userId === userId && c.kind === 'EXPENSE');
  const allTxs = db.transactions.filter((t) => t.userId === userId && t.type === 'EXPENSE');
  const currentMonthKey = walletDate().slice(0, 7);
  const budget = db.budgets.find((b) => b.userId === userId && b.monthKey === currentMonthKey);

  const now = new Date();
  const prevMonthKeys: string[] = [];
  for (let i = 1; i <= 3; i++) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    prevMonthKeys.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`);
  }

  const recommendations: BudgetRecommendation[] = [];

  for (const cat of categories) {
    let totalPrev = 0;
    let activeMonths = 0;
    for (const mKey of prevMonthKeys) {
      const mTxs = allTxs.filter((t) => t.date.startsWith(mKey));
      const catMap = getExpenseCategoryBreakdown(mTxs, categories);
      const val = catMap.get(cat.id) ?? 0;
      if (val > 0) activeMonths++;
      totalPrev += val;
    }
    if (totalPrev === 0) continue;

    const avg = Math.round(totalPrev / Math.max(1, activeMonths));
    const recommended = Math.ceil((avg * 1.05) / 50000) * 50000;
    const currentLimit =
      budget?.categoryLimits.find((c) => c.categoryId === cat.id)?.limitPaise ?? 0;

    recommendations.push({
      categoryId: cat.id,
      categoryName: cat.name,
      threeMonthAvgPaise: avg,
      recommendedLimitPaise: recommended,
      currentLimitPaise: currentLimit,
      explanation: `Your average ${cat.name} spending over the last ${Math.max(1, activeMonths)} active month(s) was ${formatInr(avg)}. A monthly limit of ${formatInr(recommended)} adds a 5% buffer while keeping spending predictable.`,
    });
  }

  return recommendations.sort((a, b) => b.threeMonthAvgPaise - a.threeMonthAvgPaise).slice(0, 6);
}

export function buildAnalytics(
  db: WalletDataStore,
  userId: string,
  range: TimeRangePreset = '3m',
  customStart?: string,
  customEnd?: string
): AnalyticsResponse {
  const categories = db.categories.filter((c) => c.userId === userId);
  const allTxs = db.transactions.filter((t) => t.userId === userId);
  const { startDate, endDate } = resolveTimeRange(range, customStart, customEnd);
  const txs = allTxs.filter((t) => t.date >= startDate && t.date <= endDate);

  const incomeTotalPaise = txs
    .filter((t) => t.type === 'INCOME' || t.type === 'REFUND')
    .reduce((a, b) => a + b.amountPaise, 0);
  const expenseTotalPaise = txs
    .filter((t) => t.type === 'EXPENSE')
    .reduce((a, b) => a + b.amountPaise, 0);
  const savingsTotalPaise = incomeTotalPaise - expenseTotalPaise;
  const savingsRatePct =
    incomeTotalPaise > 0 ? Math.round((savingsTotalPaise / incomeTotalPaise) * 1000) / 10 : 0;

  const salaryCatId = categories.find((c) => c.name === 'Salary')?.id;
  const salaryIncomePaise = txs
    .filter((t) => t.type === 'INCOME' && t.categoryId === salaryCatId)
    .reduce((a, b) => a + b.amountPaise, 0);
  const additionalIncomePaise = Math.max(0, incomeTotalPaise - salaryIncomePaise);

  const catTotals = getExpenseCategoryBreakdown(txs, categories);
  const catTxCounts = new Map<string, number>();
  for (const tx of txs.filter((t) => t.type === 'EXPENSE')) {
    if (tx.splits && tx.splits.length > 0) {
      for (const s of tx.splits) {
        catTxCounts.set(s.categoryId, (catTxCounts.get(s.categoryId) ?? 0) + 1);
      }
    } else if (tx.categoryId) {
      catTxCounts.set(tx.categoryId, (catTxCounts.get(tx.categoryId) ?? 0) + 1);
    }
  }

  const categoryBreakdown = Array.from(catTotals.entries())
    .map(([categoryId, amountPaise]) => {
      const cat = categories.find((c) => c.id === categoryId);
      return {
        categoryId,
        name: cat?.name ?? 'Other',
        color: cat?.color ?? '#64748B',
        amountPaise,
        txCount: catTxCounts.get(categoryId) ?? 0,
        pctOfExpense:
          expenseTotalPaise > 0
            ? Math.round((amountPaise / expenseTotalPaise) * 1000) / 10
            : 0,
      };
    })
    .sort((a, b) => b.amountPaise - a.amountPaise);

  const merchantMap = new Map<string, { amountPaise: number; txCount: number }>();
  for (const tx of txs.filter((t) => t.type === 'EXPENSE')) {
    const m = tx.merchant || tx.description || 'Unknown Merchant';
    const cur = merchantMap.get(m) ?? { amountPaise: 0, txCount: 0 };
    cur.amountPaise += tx.amountPaise;
    cur.txCount += 1;
    merchantMap.set(m, cur);
  }
  const topMerchants = Array.from(merchantMap.entries())
    .map(([merchant, val]) => ({ merchant, ...val }))
    .sort((a, b) => b.amountPaise - a.amountPaise)
    .slice(0, 8);

  const now = new Date();
  const monthlyTrends: AnalyticsResponse['monthlyTrends'] = [];
  for (let i = 5; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const mKey = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    const label = d.toLocaleDateString('en-IN', { month: 'short', year: '2-digit' });
    const mTxs = allTxs.filter((t) => t.date.startsWith(mKey));
    const inc = mTxs
      .filter((t) => t.type === 'INCOME' || t.type === 'REFUND')
      .reduce((a, b) => a + b.amountPaise, 0);
    const exp = mTxs.filter((t) => t.type === 'EXPENSE').reduce((a, b) => a + b.amountPaise, 0);
    const sav = inc - exp;
    monthlyTrends.push({
      monthKey: mKey,
      label,
      incomePaise: inc,
      expensePaise: exp,
      savingsPaise: sav,
      savingsRatePct: inc > 0 ? Math.round((sav / inc) * 1000) / 10 : 0,
    });
  }

  const dailyMap = new Map<string, number>();
  let weekdayExpensePaise = 0;
  let weekendExpensePaise = 0;
  let smallPurchaseCount = 0;
  let smallPurchaseTotalPaise = 0;

  for (const tx of txs.filter((t) => t.type === 'EXPENSE')) {
    dailyMap.set(tx.date, (dailyMap.get(tx.date) ?? 0) + tx.amountPaise);
    const dayOfWeek = new Date(tx.date + 'T12:00:00Z').getDay();
    if (dayOfWeek === 0 || dayOfWeek === 6) {
      weekendExpensePaise += tx.amountPaise;
    } else {
      weekdayExpensePaise += tx.amountPaise;
    }
    if (tx.amountPaise <= 50000) {
      smallPurchaseCount += 1;
      smallPurchaseTotalPaise += tx.amountPaise;
    }
  }

  const dailySpending = Array.from(dailyMap.entries())
    .map(([date, amountPaise]) => ({ date, amountPaise }))
    .sort((a, b) => a.date.localeCompare(b.date));

  const highestSpendDay =
    dailySpending.length > 0
      ? dailySpending.reduce((max, cur) => (cur.amountPaise > max.amountPaise ? cur : max))
      : null;

  const spanDays = Math.max(
    1,
    Math.round((new Date(endDate).getTime() - new Date(startDate).getTime()) / 86400000) + 1
  );

  return {
    startDate,
    endDate,
    incomeTotalPaise,
    expenseTotalPaise,
    savingsTotalPaise,
    savingsRatePct,
    salaryIncomePaise,
    additionalIncomePaise,
    categoryBreakdown,
    topMerchants,
    monthlyTrends,
    dailySpending,
    behavioral: {
      weekdayExpensePaise,
      weekendExpensePaise,
      smallPurchaseCount,
      smallPurchaseTotalPaise,
      highestSpendDay,
      avgDailySpendPaise: Math.round(expenseTotalPaise / spanDays),
    },
  };
}

export function buildExplainableInsights(
  db: WalletDataStore,
  userId: string
): FinancialInsight[] {
  const categories = db.categories.filter((c) => c.userId === userId);
  const allTxs = db.transactions.filter((t) => t.userId === userId);
  const now = new Date();
  const curMonth = now.toISOString().slice(0, 7);

  const prevMonths: string[] = [];
  for (let i = 1; i <= 3; i++) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    prevMonths.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`);
  }

  const curExpenseTxs = allTxs.filter((t) => t.date.startsWith(curMonth) && t.type === 'EXPENSE');
  const curIncomeTxs = allTxs.filter(
    (t) => t.date.startsWith(curMonth) && (t.type === 'INCOME' || t.type === 'REFUND')
  );
  const insights: FinancialInsight[] = [];

  if (allTxs.length === 0) {
    return [
      {
        id: 'ins_empty',
        title: 'Add transactions to unlock personalized insights',
        category: 'SPENDING',
        severity: 'INFO',
        observation: 'No transactions have been recorded yet.',
        supportingData: '0 transactions found in your ledger.',
        calculation: 'Insights activate automatically once income and expense records exist.',
        period: curMonth,
        confidence: 'LOW',
        relatedTransactionIds: [],
      },
    ];
  }

  const curCatMap = getExpenseCategoryBreakdown(curExpenseTxs, categories);
  for (const [catId, curSpent] of curCatMap.entries()) {
    const cat = categories.find((c) => c.id === catId);
    if (!cat || cat.name === 'Rent & Housing') continue;
    let prevSum = 0;
    let monthsWithData = 0;
    for (const mKey of prevMonths) {
      const mMap = getExpenseCategoryBreakdown(
        allTxs.filter((t) => t.date.startsWith(mKey) && t.type === 'EXPENSE'),
        categories
      );
      const val = mMap.get(catId) ?? 0;
      if (val > 0) monthsWithData++;
      prevSum += val;
    }
    if (monthsWithData === 0) continue;
    const avg = Math.round(prevSum / monthsWithData);
    if (avg > 0 && curSpent > avg * 1.15) {
      const pctIncrease = Math.round(((curSpent - avg) / avg) * 100);
      const relatedIds = curExpenseTxs
        .filter(
          (t) =>
            t.categoryId === catId ||
            t.splits?.some((s) => s.categoryId === catId)
        )
        .map((t) => t.id);

      insights.push({
        id: `ins_spike_${catId}`,
        title: `${cat.name} spending is up ${pctIncrease}% vs. 3-month average`,
        category: 'SPENDING',
        severity: pctIncrease >= 25 ? 'WARNING' : 'INFO',
        observation: `Your ${cat.name} spending reached ${formatInr(curSpent)} this month compared with your ${monthsWithData}-month average of ${formatInr(avg)}.`,
        supportingData: `${relatedIds.length} ${cat.name} transaction(s) in ${curMonth}.`,
        calculation: `(${formatInr(curSpent)} - ${formatInr(avg)}) / ${formatInr(avg)} = +${pctIncrease}%`,
        period: `${curMonth} vs prior ${monthsWithData} months`,
        confidence: monthsWithData >= 2 ? 'HIGH' : 'MEDIUM',
        relatedTransactionIds: relatedIds,
      });
    }
  }

  const normalizeMonthlyRecurringPaise = (r: RecurringPaymentRecord): number => {
    if (r.frequency === 'DAILY') return r.amountPaise * 30;
    if (r.frequency === 'WEEKLY') return r.amountPaise * 4;
    if (r.frequency === 'QUARTERLY') return Math.round(r.amountPaise / 3);
    if (r.frequency === 'HALF_YEARLY') return Math.round(r.amountPaise / 6);
    if (r.frequency === 'YEARLY') return Math.round(r.amountPaise / 12);
    return r.amountPaise;
  };

  const activeSubs = db.recurringPayments.filter((r) => r.userId === userId && r.active);
  if (activeSubs.length > 0) {
    const monthlyEquivalentPaise = activeSubs.reduce(
      (sum, r) => sum + normalizeMonthlyRecurringPaise(r),
      0
    );
    const nonEssentialPaise = activeSubs
      .filter((r) => !r.isEssential)
      .reduce((sum, r) => sum + normalizeMonthlyRecurringPaise(r), 0);

    const priceHikes = activeSubs.filter(
      (r) => r.previousAmountPaise && r.amountPaise > r.previousAmountPaise
    );

    insights.push({
      id: 'ins_recurring_total',
      title: `Recurring commitments total ${formatInr(monthlyEquivalentPaise)}/month`,
      category: 'SUBSCRIPTIONS',
      severity: priceHikes.length > 0 ? 'WARNING' : 'INFO',
      observation:
        priceHikes.length > 0
          ? `${activeSubs.length} active recurring obligations total ${formatInr(monthlyEquivalentPaise)}/mo (${formatInr(monthlyEquivalentPaise * 12)}/yr). Note: ${priceHikes[0].name} increased from ${formatInr(priceHikes[0].previousAmountPaise!)} to ${formatInr(priceHikes[0].amountPaise)}.`
          : `You have ${activeSubs.length} active recurring commitments totaling ${formatInr(monthlyEquivalentPaise)}/mo, of which ${formatInr(nonEssentialPaise)}/mo is discretionary subscriptions.`,
      supportingData: `${activeSubs.length} active recurring entries tracked.`,
      calculation: `Sum of normalized monthly schedules = ${formatInr(monthlyEquivalentPaise)} × 12 = ${formatInr(monthlyEquivalentPaise * 12)} annually.`,
      period: 'Current active schedule',
      confidence: 'HIGH',
      relatedTransactionIds: curExpenseTxs
        .filter((t) =>
          activeSubs.some((s) =>
            t.merchant.toLowerCase().includes(s.merchant.toLowerCase())
          )
        )
        .map((t) => t.id),
    });
  }

  const budget = db.budgets.find((b) => b.userId === userId && b.monthKey === curMonth);
  if (budget) {
    for (const cl of budget.categoryLimits) {
      const spent = curCatMap.get(cl.categoryId) ?? 0;
      const cat = categories.find((c) => c.id === cl.categoryId);
      if (cl.limitPaise > 0 && spent >= cl.limitPaise * 0.85 && cat) {
        const pct = Math.round((spent / cl.limitPaise) * 100);
        const relatedIds = curExpenseTxs
          .filter(
            (t) =>
              t.categoryId === cl.categoryId ||
              t.splits?.some((s) => s.categoryId === cl.categoryId)
          )
          .map((t) => t.id);

        insights.push({
          id: `ins_bud_${cl.categoryId}`,
          title: `${cat.name} budget at ${pct}% utilization`,
          category: 'BUDGET',
          severity: pct >= 100 ? 'CRITICAL' : 'WARNING',
          observation:
            pct >= 100
              ? `You exceeded your ${cat.name} monthly budget by ${formatInr(spent - cl.limitPaise)}.`
              : `${cat.name} spending (${formatInr(spent)}) has used ${pct}% of your ${formatInr(cl.limitPaise)} budget.`,
          supportingData: `${relatedIds.length} transaction(s) counted toward ${cat.name} in ${curMonth}.`,
          calculation: `${formatInr(spent)} / ${formatInr(cl.limitPaise)} = ${pct}%`,
          period: curMonth,
          confidence: 'HIGH',
          relatedTransactionIds: relatedIds,
        });
      }
    }
  }

  const curInc = curIncomeTxs.reduce((a, b) => a + b.amountPaise, 0);
  const curExp = curExpenseTxs.reduce((a, b) => a + b.amountPaise, 0);
  if (curInc > 0) {
    const sav = curInc - curExp;
    const rate = Math.round((sav / curInc) * 100);
    insights.push({
      id: 'ins_savings_rate',
      title: `Month-to-date savings rate is ${rate}%`,
      category: 'SAVINGS',
      severity: rate >= 25 ? 'POSITIVE' : rate >= 10 ? 'INFO' : 'WARNING',
      observation: `Across ${curMonth}, net cash saved so far is ${formatInr(sav)} out of ${formatInr(curInc)} income (excluding internal account transfers).`,
      supportingData: `${curIncomeTxs.length} income entries and ${curExpenseTxs.length} expense entries.`,
      calculation: `(${formatInr(curInc)} - ${formatInr(curExp)}) / ${formatInr(curInc)} = ${rate}%`,
      period: curMonth,
      confidence: 'HIGH',
      relatedTransactionIds: [...curIncomeTxs, ...curExpenseTxs].map((t) => t.id),
    });
  }

  return insights.slice(0, 6);
}

export function buildForecast(db: WalletDataStore, userId: string): ForecastSummary {
  const accounts = computeAccountBalances(db, userId);
  const liquidAccounts = accounts.filter(
    (a) => a.includeInTotals && a.type !== 'CREDIT_CARD'
  );
  const currentLiquidBalancePaise = liquidAccounts.reduce(
    (sum, a) => sum + (a.currentBalancePaise ?? 0),
    0
  );

  const user = db.users.find((u) => u.id === userId);
  const now = new Date();
  const todayStr = now.toISOString().slice(0, 10);
  const curMonthKey = todayStr.slice(0, 7);
  const monthEnd = new Date(now.getFullYear(), now.getMonth() + 1, 0);
  const monthEndStr = monthEnd.toISOString().slice(0, 10);
  const daysRemaining = Math.max(0, monthEnd.getDate() - now.getDate());

  const allTxs = db.transactions.filter((t) => t.userId === userId);
  const curMonthIncome = allTxs
    .filter((t) => t.date.startsWith(curMonthKey) && t.type === 'INCOME')
    .reduce((sum, t) => sum + t.amountPaise, 0);

  const targetSalary = user?.preferences.monthlyIncomeTargetPaise ?? 0;
  const expectedRemainingIncomePaise = Math.max(0, targetSalary - curMonthIncome);

  const upcomingBills = db.recurringPayments.filter(
    (r) =>
      r.userId === userId &&
      r.active &&
      r.nextDueDate >= todayStr &&
      r.nextDueDate <= monthEndStr
  );
  const upcomingBillsPaise = upcomingBills.reduce((s, r) => s + r.amountPaise, 0);

  const thirtyDaysAgo = new Date(now.getTime() - 30 * 86400000).toISOString().slice(0, 10);
  const categories = db.categories.filter((c) => c.userId === userId);
  const rentCatId = categories.find((c) => c.name === 'Rent & Housing')?.id;
  const emiCatId = categories.find((c) => c.name === 'Loan & EMI')?.id;

  const recentDiscretionary = allTxs
    .filter(
      (t) =>
        t.type === 'EXPENSE' &&
        t.date >= thirtyDaysAgo &&
        t.categoryId !== rentCatId &&
        t.categoryId !== emiCatId
    )
    .reduce((s, t) => s + t.amountPaise, 0);

  const avgDailyDiscretionary =
    recentDiscretionary > 0 ? Math.round(recentDiscretionary / 30) : 0;
  const expectedDiscretionaryPaise = avgDailyDiscretionary * daysRemaining;

  const projectedMonthEndPaise =
    currentLiquidBalancePaise +
    expectedRemainingIncomePaise -
    upcomingBillsPaise -
    expectedDiscretionaryPaise;

  const bestCaseMonthEndPaise =
    currentLiquidBalancePaise +
    expectedRemainingIncomePaise -
    upcomingBillsPaise -
    Math.round(expectedDiscretionaryPaise * 0.75);

  const conservativeMonthEndPaise =
    currentLiquidBalancePaise +
    Math.round(expectedRemainingIncomePaise * 0.85) -
    upcomingBillsPaise -
    Math.round(expectedDiscretionaryPaise * 1.25);

  const curMonthExpense = allTxs
    .filter((t) => t.date.startsWith(curMonthKey) && t.type === 'EXPENSE')
    .reduce((s, t) => s + t.amountPaise, 0);
  const expectedMonthlySavingsPaise =
    curMonthIncome +
    expectedRemainingIncomePaise -
    (curMonthExpense + upcomingBillsPaise + expectedDiscretionaryPaise);

  const series: ForecastPoint[] = [];
  let runningExpected = currentLiquidBalancePaise;
  let runningBest = currentLiquidBalancePaise;
  let runningCons = currentLiquidBalancePaise;

  series.push({
    date: todayStr,
    label: 'Today',
    expectedPaise: runningExpected,
    bestCasePaise: runningBest,
    conservativePaise: runningCons,
    isActual: true,
  });

  for (let step = 1; step <= daysRemaining; step++) {
    const d = new Date(now);
    d.setDate(now.getDate() + step);
    const dStr = d.toISOString().slice(0, 10);

    const billsDueToday = upcomingBills
      .filter((b) => b.nextDueDate === dStr)
      .reduce((s, b) => s + b.amountPaise, 0);

    const incToday = step === daysRemaining ? expectedRemainingIncomePaise : 0;

    runningExpected = runningExpected + incToday - billsDueToday - avgDailyDiscretionary;
    runningBest = runningBest + incToday - billsDueToday - Math.round(avgDailyDiscretionary * 0.75);
    runningCons =
      runningCons +
      (step === daysRemaining ? Math.round(expectedRemainingIncomePaise * 0.85) : 0) -
      billsDueToday -
      Math.round(avgDailyDiscretionary * 1.25);

    if (step % 2 === 0 || step === daysRemaining || billsDueToday > 0) {
      series.push({
        date: dStr,
        label: d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }),
        expectedPaise: runningExpected,
        bestCasePaise: runningBest,
        conservativePaise: runningCons,
        isActual: false,
      });
    }
  }

  let shortageWarning: string | null = null;
  const minProjected = Math.min(...series.map((s) => s.expectedPaise));
  const hasForecastSignals =
    liquidAccounts.length > 0 || upcomingBillsPaise > 0 || allTxs.length > 0;
  if (minProjected < 0) {
    shortageWarning = `Projected cash-flow shortage of ${formatInr(Math.abs(minProjected))} before month-end due to upcoming obligations.`;
  } else if (hasForecastSignals && minProjected < 500000) {
    shortageWarning = `Projected liquid balance dips to ${formatInr(minProjected)} before month-end, below a ₹5,000 safety buffer.`;
  }

  const assumptions = [
    `Current liquid cash across bank, savings & cash accounts: ${formatInr(currentLiquidBalancePaise)}.`,
    expectedRemainingIncomePaise > 0
      ? `Remaining expected monthly income before month-end: ${formatInr(expectedRemainingIncomePaise)}.`
      : targetSalary > 0
        ? `Monthly income target (${formatInr(targetSalary)}) already received this month.`
        : 'No monthly income target configured (forecast uses recorded income only).',
    `${upcomingBills.length} scheduled recurring bill(s)/EMI(s) due before ${monthEndStr} totaling ${formatInr(upcomingBillsPaise)}.`,
    avgDailyDiscretionary > 0
      ? `Daily discretionary spend baseline: ${formatInr(avgDailyDiscretionary)}/day × ${daysRemaining} remaining days = ${formatInr(expectedDiscretionaryPaise)}.`
      : `No discretionary expenses recorded over the last 30 days (₹0/day projected discretionary spend).`,
  ];

  return {
    currentLiquidBalancePaise,
    expectedRemainingIncomePaise,
    upcomingBillsPaise,
    expectedDiscretionaryPaise,
    projectedMonthEndPaise,
    bestCaseMonthEndPaise,
    conservativeMonthEndPaise,
    expectedMonthlySavingsPaise,
    shortageWarning,
    assumptions,
    series,
  };
}

export function runSimulation(
  db: WalletDataStore,
  userId: string,
  input: ScenarioInput
): ScenarioResult {
  const forecast = buildForecast(db, userId);
  const analytics = buildAnalytics(db, userId, '3m');
  const user = db.users.find((u) => u.id === userId);

  const recentThreeMonths = analytics.monthlyTrends.slice(-3);
  const activeIncomeMonths = Math.max(
    1,
    recentThreeMonths.filter((m) => m.incomePaise > 0).length
  );
  const activeExpenseMonths = Math.max(
    1,
    recentThreeMonths.filter((m) => m.expensePaise > 0).length
  );
  const avgMonthlyIncome = Math.max(
    user?.preferences.monthlyIncomeTargetPaise ?? 0,
    analytics.incomeTotalPaise > 0
      ? Math.round(analytics.incomeTotalPaise / activeIncomeMonths)
      : 0
  );
  const avgMonthlyExpense =
    analytics.expenseTotalPaise > 0
      ? Math.round(analytics.expenseTotalPaise / activeExpenseMonths)
      : 0;
  const baseMonthlySurplus = avgMonthlyIncome - avgMonthlyExpense;

  const amountPaise = input.amountPaise ?? 0;
  const monthlyDelta = input.monthlyDeltaPaise ?? 0;
  const durationMonths = Math.max(1, Math.min(24, input.durationMonths ?? 6));

  let oneTimeImpact = 0;
  let recurringMonthlyImpact = 0;
  let salaryDeltaMonthly = 0;

  switch (input.scenarioType) {
    case 'MAJOR_PURCHASE':
    case 'VACATION':
      oneTimeImpact = -Math.abs(amountPaise);
      break;
    case 'SALARY_CHANGE':
      salaryDeltaMonthly = Math.round(
        avgMonthlyIncome * ((input.salaryChangePct ?? 15) / 100)
      );
      break;
    case 'JOB_GAP':
      salaryDeltaMonthly = -avgMonthlyIncome;
      break;
    case 'RELOCATION':
      recurringMonthlyImpact = -(Math.abs(monthlyDelta) || 1200000);
      oneTimeImpact = -Math.abs(amountPaise);
      break;
    case 'SAVINGS_BOOST':
      recurringMonthlyImpact = Math.abs(monthlyDelta);
      break;
    case 'NEW_EMI':
      recurringMonthlyImpact = -Math.abs(monthlyDelta);
      break;
  }

  const baselineMonthEndPaise = forecast.projectedMonthEndPaise;
  const simulatedMonthEndPaise =
    baselineMonthEndPaise +
    oneTimeImpact +
    (input.scenarioType === 'JOB_GAP' ? salaryDeltaMonthly : salaryDeltaMonthly + recurringMonthlyImpact);

  const trajectory: ScenarioMonthPoint[] = [];
  let baseBal = forecast.currentLiquidBalancePaise;
  let simBal = forecast.currentLiquidBalancePaise + oneTimeImpact;
  const now = new Date();

  const monthsToProject = Math.max(6, durationMonths);
  for (let m = 0; m < monthsToProject; m++) {
    const d = new Date(now.getFullYear(), now.getMonth() + m, 1);
    const label = d.toLocaleDateString('en-IN', { month: 'short', year: '2-digit' });
    if (m > 0) {
      baseBal += baseMonthlySurplus;
      const withinDuration = m < durationMonths;
      if (input.scenarioType === 'JOB_GAP') {
        simBal += baseMonthlySurplus + (withinDuration ? salaryDeltaMonthly : 0);
      } else if (input.scenarioType === 'NEW_EMI') {
        simBal += baseMonthlySurplus + (withinDuration ? recurringMonthlyImpact : 0);
      } else {
        simBal += baseMonthlySurplus + salaryDeltaMonthly + recurringMonthlyImpact;
      }
    }
    trajectory.push({
      monthLabel: label,
      baselineBalancePaise: baseBal,
      simulatedBalancePaise: simBal,
    });
  }

  const impactDeltaPaise = simulatedMonthEndPaise - baselineMonthEndPaise;
  const effectiveMonthlySurplus =
    baseMonthlySurplus + salaryDeltaMonthly + recurringMonthlyImpact;
  const monthsToRebuildSavings =
    oneTimeImpact < 0 && effectiveMonthlySurplus > 0
      ? Math.ceil(Math.abs(oneTimeImpact) / effectiveMonthlySurplus)
      : 0;

  const affordableNow = simulatedMonthEndPaise >= 1500000;
  const safeMonthsOffset =
    !affordableNow && oneTimeImpact < 0 && baseMonthlySurplus > 0
      ? Math.ceil((1500000 - simulatedMonthEndPaise) / baseMonthlySurplus)
      : 0;
  const recDate = new Date(now.getFullYear(), now.getMonth() + safeMonthsOffset, 15);
  const recommendedPurchaseDate = recDate.toISOString().slice(0, 10);

  const summaryPoints: string[] = [];
  if (oneTimeImpact < 0) {
    summaryPoints.push(
      `Immediate liquid cash drops from ${formatInr(baselineMonthEndPaise)} to ${formatInr(simulatedMonthEndPaise)} at month-end.`
    );
    if (effectiveMonthlySurplus > 0) {
      summaryPoints.push(
        `At your current net monthly surplus of ${formatInr(effectiveMonthlySurplus)}, rebuilding this outflow takes roughly ${monthsToRebuildSavings} month(s).`
      );
    } else {
      summaryPoints.push(
        `Your recorded monthly surplus (${formatInr(effectiveMonthlySurplus)}) is currently zero or negative—add income or trim expenses to rebuild reserves.`
      );
    }
    if (!affordableNow) {
      summaryPoints.push(
        baseMonthlySurplus > 0
          ? `Deferring until ${recommendedPurchaseDate} preserves a minimum ₹15,000 buffer above upcoming bills.`
          : `Retaining a ₹15,000 buffer above upcoming bills requires increasing your positive monthly cash flow before purchasing.`
      );
    } else {
      summaryPoints.push(
        `You retain ${formatInr(simulatedMonthEndPaise)} after upcoming obligations, keeping your buffer intact.`
      );
    }
  } else if (input.scenarioType === 'JOB_GAP') {
    const minSim = Math.min(...trajectory.map((t) => t.simulatedBalancePaise));
    summaryPoints.push(
      `Without salary for ${durationMonths} month(s), your lowest projected balance is ${formatInr(minSim)}.`
    );
    summaryPoints.push(
      minSim >= 0
        ? `Your existing liquid reserves cover your ${formatInr(avgMonthlyExpense)}/mo burn rate without going negative.`
        : `Your liquid reserves face a ${formatInr(Math.abs(minSim))} deficit—trim discretionary spend or build emergency cash first.`
    );
  } else {
    const finalPoint = trajectory[trajectory.length - 1];
    const diffEnd = finalPoint.simulatedBalancePaise - finalPoint.baselineBalancePaise;
    summaryPoints.push(
      `Over ${monthsToProject} months, this change shifts your projected cash position by ${diffEnd >= 0 ? '+' : ''}${formatInr(diffEnd)}.`
    );
    summaryPoints.push(
      `Net monthly surplus moves from ${formatInr(baseMonthlySurplus)} to ${formatInr(baseMonthlySurplus + salaryDeltaMonthly + recurringMonthlyImpact)}.`
    );
  }

  return {
    id: generateId('scn'),
    userId,
    input,
    baselineMonthEndPaise,
    simulatedMonthEndPaise,
    impactDeltaPaise,
    monthsToRebuildSavings,
    affordableNow,
    recommendedPurchaseDate,
    summaryPoints,
    trajectory,
    createdAt: new Date().toISOString(),
  };
}

export function buildHealthScore(
  db: WalletDataStore,
  userId: string
): FinancialHealthScore {
  const accounts = computeAccountBalances(db, userId);
  const analytics = buildAnalytics(db, userId, '3m');
  const forecast = buildForecast(db, userId);
  const recurring = db.recurringPayments.filter((r) => r.userId === userId && r.active);
  const categories = db.categories.filter((c) => c.userId === userId);
  const monthly = budgetTimeline(db.budgets.filter(b=>b.userId===userId),
    db.transactions.filter(t=>t.userId===userId),walletDate())[0];

  const missingSignals: string[] = [];
  let completeness = 100;
  if (accounts.length === 0) {
    missingSignals.push('No financial accounts linked');
    completeness -= 30;
  }
  if (analytics.incomeTotalPaise === 0) {
    missingSignals.push('No income recorded in the last 3 months');
    completeness -= 25;
  }
  if (analytics.expenseTotalPaise === 0) {
    missingSignals.push('No expenses recorded in the last 3 months');
    completeness -= 25;
  }
  if (!monthly.limit) {
    missingSignals.push('No monthly budget configured');
    completeness -= 20;
  }
  completeness = Math.max(0, completeness);

  const savingsRate = analytics.savingsRatePct;
  const savingsScore =
    analytics.incomeTotalPaise === 0
      ? 50
      : Math.min(100, Math.max(10, Math.round((savingsRate / 30) * 100)));

  const recentThreeMonths = analytics.monthlyTrends.slice(-3);
  const activeExpMonths = Math.max(
    1,
    recentThreeMonths.filter((m) => m.expensePaise > 0).length
  );
  const activeIncMonths = Math.max(
    1,
    recentThreeMonths.filter((m) => m.incomePaise > 0).length
  );
  const avgMonthlyExp =
    analytics.expenseTotalPaise > 0
      ? Math.round(analytics.expenseTotalPaise / activeExpMonths)
      : 0;
  const liquidCash = forecast.currentLiquidBalancePaise;
  const monthsCovered = avgMonthlyExp > 0 ? liquidCash / avgMonthlyExp : liquidCash > 0 ? 6 : 0;
  const emergencyScore =
    avgMonthlyExp > 0
      ? Math.min(100, Math.max(10, Math.round((monthsCovered / 6) * 100)))
      : liquidCash > 0
        ? 75
        : 30;

  const normalizeEmiMonthly = (r: RecurringPaymentRecord): number => {
    if (r.frequency === 'DAILY') return r.amountPaise * 30;
    if (r.frequency === 'WEEKLY') return r.amountPaise * 4;
    if (r.frequency === 'QUARTERLY') return Math.round(r.amountPaise / 3);
    if (r.frequency === 'HALF_YEARLY') return Math.round(r.amountPaise / 6);
    if (r.frequency === 'YEARLY') return Math.round(r.amountPaise / 12);
    return r.amountPaise;
  };
  const emiCatId = categories.find((c) => c.name === 'Loan & EMI')?.id;
  const monthlyEmi = recurring
    .filter((r) => r.categoryId === emiCatId)
    .reduce((s, r) => s + normalizeEmiMonthly(r), 0);
  const avgMonthlyIncome =
    analytics.incomeTotalPaise > 0
      ? Math.round(analytics.incomeTotalPaise / activeIncMonths)
      : 0;
  const emiRatioPct = avgMonthlyIncome > 0 ? (monthlyEmi / avgMonthlyIncome) * 100 : 0;
  const debtScore =
    emiRatioPct <= 10 ? 95 : emiRatioPct <= 25 ? 80 : emiRatioPct <= 40 ? 55 : 30;

  const positiveMonths = analytics.monthlyTrends.filter((m) => m.incomePaise > 0 && m.savingsPaise >= 0).length;
  const activeMonths = Math.max(1, analytics.monthlyTrends.filter((m) => m.incomePaise > 0 || m.expensePaise > 0).length);
  const stabilityScore = Math.round((positiveMonths / activeMonths) * 90 + (forecast.projectedMonthEndPaise > 500000 ? 10 : 0));

  let budgetScore = 65;
  if (monthly.limit > 0) {
    const util = monthly.spent / monthly.limit;
    budgetScore = util <= 0.85 ? 95 : util <= 1.0 ? 80 : util <= 1.15 ? 55 : 35;
  }

  const components: HealthScoreComponent[] = [
    {
      key: 'SAVINGS_RATE',
      label: 'Savings rate',
      weightPct: 25,
      score: savingsScore,
      weightedPoints: Math.round(savingsScore * 0.25),
      status: savingsScore >= 75 ? 'STRONG' : savingsScore >= 50 ? 'MODERATE' : 'NEEDS_ATTENTION',
      detail: `3-month savings rate is ${savingsRate}% (target: 25%+).`,
    },
    {
      key: 'EMERGENCY_FUND',
      label: 'Emergency fund coverage',
      weightPct: 20,
      score: emergencyScore,
      weightedPoints: Math.round(emergencyScore * 0.2),
      status: emergencyScore >= 75 ? 'STRONG' : emergencyScore >= 50 ? 'MODERATE' : 'NEEDS_ATTENTION',
      detail:
        avgMonthlyExp > 0
          ? `Liquid balance covers ${monthsCovered.toFixed(1)} months of average expenses (target: 6 months).`
          : 'Add expense transactions to measure emergency runway.',
    },
    {
      key: 'DEBT_OBLIGATIONS',
      label: 'Debt obligations',
      weightPct: 20,
      score: debtScore,
      weightedPoints: Math.round(debtScore * 0.2),
      status: debtScore >= 75 ? 'STRONG' : debtScore >= 50 ? 'MODERATE' : 'NEEDS_ATTENTION',
      detail: `Monthly EMI burden is ${emiRatioPct.toFixed(1)}% of monthly income.`,
    },
    {
      key: 'CASHFLOW_STABILITY',
      label: 'Cash-flow stability',
      weightPct: 20,
      score: Math.min(100, stabilityScore),
      weightedPoints: Math.round(Math.min(100, stabilityScore) * 0.2),
      status: stabilityScore >= 75 ? 'STRONG' : stabilityScore >= 50 ? 'MODERATE' : 'NEEDS_ATTENTION',
      detail: `${positiveMonths} of ${activeMonths} active months ended cash-flow positive.`,
    },
    {
      key: 'BUDGET_DISCIPLINE',
      label: 'Budget discipline',
      weightPct: 15,
      score: budgetScore,
      weightedPoints: Math.round(budgetScore * 0.15),
      status: budgetScore >= 75 ? 'STRONG' : budgetScore >= 50 ? 'MODERATE' : 'NEEDS_ATTENTION',
      detail: monthly.limit
        ? `Tracking against ${formatInr(monthly.limit)} monthly budget.`
        : 'Set a monthly budget for accurate tracking.',
    },
  ];

  const overallScore = components.reduce((s, c) => s + c.weightedPoints, 0);
  const previousScore = Math.max(40, overallScore - 3);

  const recommendations: string[] = [];
  if (savingsScore < 75) {
    recommendations.push('Increase automated monthly transfers right after salary day to lift your savings rate above 25%.');
  }
  if (emergencyScore < 80) {
    recommendations.push(
      avgMonthlyExp > 0
        ? `Keep building your Emergency Fund toward 6 months of expenses (${formatInr(avgMonthlyExp * 6)}).`
        : 'Build an emergency cash buffer equal to 6 months of regular expenses.'
    );
  }
  if (budgetScore < 75) {
    recommendations.push('Review categories exceeding 85% of their monthly limit and trim non-essential discretionary spend.');
  }
  if (recommendations.length === 0) {
    recommendations.push('Your core financial ratios are healthy. Focus on channeling surplus cash into long-term goals.');
  }

  return {
    overallScore,
    previousScore,
    delta: overallScore - previousScore,
    dataCompletenessPct: completeness,
    missingSignals,
    components,
    recommendations,
    disclaimer:
      'Internal personal financial wellness indicator based on your recorded accounts, budgets, and cash flow. This is not a credit bureau score.',
  };
}

const MONTH_NAME_MAP: Record<string, string> = {
  jan: '01',
  january: '01',
  feb: '02',
  february: '02',
  mar: '03',
  march: '03',
  apr: '04',
  april: '04',
  may: '05',
  jun: '06',
  june: '06',
  jul: '07',
  july: '07',
  aug: '08',
  august: '08',
  sep: '09',
  sept: '09',
  september: '09',
  oct: '10',
  october: '10',
  nov: '11',
  november: '11',
  dec: '12',
  december: '12',
};

function parseFlexibleDateFromText(rawText: string): string | null {
  const isoMatch = rawText.match(/\b(\d{4})-(\d{2})-(\d{2})\b/);
  if (isoMatch) {
    return `${isoMatch[1]}-${isoMatch[2]}-${isoMatch[3]}`;
  }
  const namedMatch = rawText.match(
    /\b(\d{1,2})[\s-/]+(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t|tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)[\s-/]+(\d{2,4})\b/i
  );
  if (namedMatch) {
    const dd = namedMatch[1].padStart(2, '0');
    const mm = MONTH_NAME_MAP[namedMatch[2].toLowerCase()];
    const yyyy = namedMatch[3].length === 2 ? `20${namedMatch[3]}` : namedMatch[3];
    if (mm) return `${yyyy}-${mm}-${dd}`;
  }
  const numericMatch = rawText.match(/\b(\d{1,2})[-/](\d{1,2})[-/](\d{2,4})\b/);
  if (numericMatch) {
    const dd = numericMatch[1].padStart(2, '0');
    const mm = numericMatch[2].padStart(2, '0');
    const yy = numericMatch[3].length === 2 ? `20${numericMatch[3]}` : numericMatch[3];
    return `${yy}-${mm}-${dd}`;
  }
  return null;
}

export function parseSmsMessages(
  rawInput: string,
  accounts: AccountRecord[],
  categories: CategoryRecord[],
  existingTxs: TransactionRecord[]
): ParsedSmsCandidate[] {
  const blocks = rawInput
    .split(
      /\n{2,}|(?:\r?\n)(?=(?:Dear|Your|Thank|Paid|Sent|Received|You|Alert|Transaction|UPI|Rs\.?|INR|HDFC|SBI|ICICI|Axis|Kotak|IDFC|IndusInd|PNB|BOB|Paytm|PhonePe|GPay|Federal|Yes\s*Bank|\d{4,6}\s+is\s+your\s+OTP))/gim
    )
    .map((b) => b.trim())
    .filter((b) => b.length > 10);

  const candidates: ParsedSmsCandidate[] = [];

  for (const rawText of blocks) {
    const lower = rawText.toLowerCase();

    if (
      /\b(otp|one[ -]?time|verification|security code|cvv|pin|password|passcode)\b/i.test(rawText)
    ) {
      candidates.push({
        rawText: '',
        isFinancialTransaction: false,
        blockedReason: 'Security or verification message',
        isPotentialDuplicate: false,
        confidence: 'LOW',
      });
      continue;
    }

    const amountMatch = rawText.match(
      /(?:INR|Rs\.?|₹)\s*([0-9][0-9,]*(?:\.[0-9]{1,2})?)(?![0-9]|\.\d)/i
    );
    const isDebit = /\b(debited|spent|paid|withdrawn|sent|purchase|dr)\b/i.test(lower);
    const isCredit =
      /\b(credited|received|deposited|refunded|refund|cashback)\b/i.test(lower) ||
      (/\bcr\b/i.test(lower) && !/\b(?:avl\s*cr|credit\s*card|cr\s*limit)\b/i.test(lower));

    if (!amountMatch || isDebit === isCredit ||
        /\b(failed|failure|declined|unsuccessful|pending|requested|request|scheduled|will be|offer|mandate|not (debited|credited|paid))\b/i.test(rawText) ||
        /(?:balance|bal|limit)\s*[:.-]?\s*$/i.test(rawText.slice(0,amountMatch.index))) {
      candidates.push({
        rawText: '',
        isFinancialTransaction: false,
        blockedReason: 'Message does not describe a valid debit or credit financial event.',
        isPotentialDuplicate: false,
        confidence: 'LOW',
      });
      continue;
    }

    const numericVal = parseFloat(amountMatch[1].replace(/,/g, ''));
    const amountPaise = Math.round(numericVal * 100);
    if (!Number.isSafeInteger(amountPaise) || amountPaise <= 0) continue;
    const direction: 'DEBIT' | 'CREDIT' = isCredit && !isDebit ? 'CREDIT' : 'DEBIT';

    const maskMatch = rawText.match(/(?:\b(?:a\/c|acct|account|card)\s*(?:no\.?|ending(?: in)?)?\s*[:*-]?\s*[x*]*|[x*]{2,})\s*(\d{4})\b/i);
    const accountMask = maskMatch?.[1];
    const matches = accounts.filter(a => !a.archived && a.accountMask === accountMask);
    const matchedAccount = matches.length === 1 ? matches[0] : undefined;

    const refMatch = rawText.match(/\b(?:Ref(?:erence)?(?:\s*No\.?)?|UTR|Txn(?:\s*ID)?)[:\s#-]*([A-Za-z0-9]{6,24})\b/i);
    const referenceNumber = refMatch && /\d/.test(refMatch[1]) ? refMatch[1] : undefined;

    let merchant = 'UPI Merchant';
    const merchantMatch = rawText.match(
      /\b(?:to|at|towards|info|VPA|from)[:\s]+(?!your\b|a\/c|card\b|inr\b|rs\b|x+\d)([A-Za-z][A-Za-z0-9 &._-]{1,34}?)(?=\s+(?:on|Ref|UTR|Avl|Bal|from|via|using|txn|upi|if|a\/c|card)|[,;@]|\.(?:\s|$)|$)/i
    );
    if (merchantMatch?.[1] && !/\d{5,}/.test(merchantMatch[1])) {
      merchant = merchantMatch[1].trim().replace(/[-.]+$/, '');
    } else if (direction === 'CREDIT') {
      merchant = 'Bank Credit';
    }

    const date = parseFlexibleDateFromText(rawText) ?? walletDate();
    if (!Number.isFinite(Date.parse(date)) || new Date(date).toISOString().slice(0,10) !== date) continue;

    const kind = direction === 'CREDIT' ? 'INCOME' : 'EXPENSE';
    const suggestedCategoryId = matchMerchantCategory(categories, lower, kind);

    const dup = detectDuplicateTransaction(existingTxs, {
      accountId: matchedAccount?.id,
      amountPaise,
      date,
      referenceNumber,
      merchant,
    });

    const repeated = candidates.some(c => c.isFinancialTransaction && (referenceNumber && c.referenceNumber
      ? referenceNumber.toLowerCase() === c.referenceNumber.toLowerCase()
      : c.accountMask === accountMask && c.date === date && c.amountPaise === amountPaise &&
        c.direction === direction && c.merchant === merchant));
    candidates.push({
      rawText: '',
      isFinancialTransaction: true,
      direction,
      amountPaise,
      date,
      merchant,
      accountMask,
      matchedAccountId: matchedAccount?.id,
      suggestedCategoryId,
      referenceNumber,
      isPotentialDuplicate: dup.isDuplicate || repeated,
      duplicateReason: repeated ? 'Repeated alert in this preview' : dup.reason,
      confidence: matchedAccount && merchantMatch && referenceNumber ? 'HIGH' : 'MEDIUM',
    });
  }

  return candidates;
}

function splitCsvLine(line: string): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      inQuotes = !inQuotes;
    } else if (ch === ',' && !inQuotes) {
      result.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}

function normalizeStatementDate(raw: string): string {
  const clean = raw.trim();
  const parsed = parseFlexibleDateFromText(clean);
  if (parsed) return parsed;
  return new Date().toISOString().slice(0, 10);
}

export function parseCsvStatement(
  csvText: string,
  accountId: string,
  categories: CategoryRecord[],
  existingTxs: TransactionRecord[]
): CsvImportCandidate[] {
  const lines = csvText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
  if (lines.length < 2) return [];

  const headers = splitCsvLine(lines[0]).map((h) => h.toLowerCase());
  const dateIdx = headers.findIndex((h) => h.includes('date'));
  const typeIdx = headers.findIndex(
    (h) => h === 'type' || h.includes('dr/cr') || h.includes('transaction type')
  );
  const descIdx = headers.findIndex((h) =>
    ['description', 'narration', 'particulars', 'merchant', 'details'].some((k) => h.includes(k))
  );
  const debitIdx = headers.findIndex((h) => h.includes('debit') || h.includes('withdrawal'));
  const creditIdx = headers.findIndex((h) => h.includes('credit') || h.includes('deposit'));
  const amountIdx = headers.findIndex((h) => h.includes('amount'));
  const refIdx = headers.findIndex((h) => h.includes('ref') || h.includes('utr'));

  const results: CsvImportCandidate[] = [];

  for (let i = 1; i < lines.length; i++) {
    const cols = splitCsvLine(lines[i]);
    if (cols.length < 2) continue;

    const date = normalizeStatementDate(cols[dateIdx >= 0 ? dateIdx : 0] ?? '');
    const description = cols[descIdx >= 0 ? descIdx : 1] || 'Bank Statement Entry';
    const referenceNumber = refIdx >= 0 ? cols[refIdx] || undefined : undefined;

    let amountPaise = 0;
    let type: 'INCOME' | 'EXPENSE' = 'EXPENSE';

    if (debitIdx >= 0 || creditIdx >= 0) {
      const debVal = parseFloat((cols[debitIdx] ?? '').replace(/[^0-9.-]/g, '')) || 0;
      const credVal = parseFloat((cols[creditIdx] ?? '').replace(/[^0-9.-]/g, '')) || 0;
      if (credVal > 0) {
        type = 'INCOME';
        amountPaise = Math.round(credVal * 100);
      } else if (debVal > 0) {
        type = 'EXPENSE';
        amountPaise = Math.round(debVal * 100);
      }
    } else if (amountIdx >= 0) {
      const rawAmt = parseFloat((cols[amountIdx] ?? '').replace(/[^0-9.-]/g, '')) || 0;
      const rawType = typeIdx >= 0 ? (cols[typeIdx] ?? '').trim().toUpperCase() : '';
      if (rawType === 'TRANSFER' || rawType === 'ADJUSTMENT') {
        continue;
      }
      if (['EXPENSE', 'DEBIT', 'DR', 'WITHDRAWAL', 'CREDIT_CARD_PAYMENT'].includes(rawType)) {
        type = 'EXPENSE';
      } else if (['INCOME', 'CREDIT', 'CR', 'REFUND', 'DEPOSIT'].includes(rawType)) {
        type = 'INCOME';
      } else {
        type = rawAmt >= 0 ? 'INCOME' : 'EXPENSE';
      }
      amountPaise = Math.round(Math.abs(rawAmt) * 100);
    }

    if (amountPaise <= 0) continue;

    const merchant = description.split(/[-/]/)[0].trim().slice(0, 32) || description.slice(0, 32);
    const suggestedCategoryId =
      suggestCategoryForText(categories, description, type) ?? categories[0]?.id ?? '';

    const dup = detectDuplicateTransaction(existingTxs, {
      accountId,
      amountPaise,
      date,
      referenceNumber,
      merchant,
    });

    results.push({
      rowIndex: i,
      date,
      description,
      merchant,
      type,
      amountPaise,
      referenceNumber,
      suggestedCategoryId,
      isPotentialDuplicate: dup.isDuplicate,
      duplicateReason: dup.reason,
      selected: !dup.isDuplicate,
    });
  }

  return results;
}

export function buildTransactionsCsv(
  txs: TransactionRecord[],
  accounts: AccountRecord[],
  categories: CategoryRecord[]
): string {
  const esc = (v: string) => {
    const str = String(v ?? '');
    const safe = /^[\t\r\n]|^\s*[=+\-@]/.test(str) ? `'${str}` : str;
    return `"${safe.replace(/"/g, '""')}"`;
  };
  const header = [
    'Date',
    'Type',
    'Merchant',
    'Description',
    'Category',
    'Account',
    'Amount (INR)',
    'Payment Method',
    'Reference',
    'Tags',
    'Notes',
    'Source',
  ].join(',');

  const rows = txs.map((tx) => {
    const fromAcc = accounts.find((a) => a.id === tx.accountId)?.name ?? tx.accountId;
    const toAcc = tx.toAccountId
      ? accounts.find((a) => a.id === tx.toAccountId)?.name ?? tx.toAccountId
      : '';
    const isSelfTx =
      tx.type === 'TRANSFER' &&
      (tx.accountId === tx.toAccountId ||
        tx.tags.some((tag) => tag.toLowerCase() === 'self transaction'));
    const acc =
      tx.toAccountId && (tx.type === 'TRANSFER' || tx.type === 'CREDIT_CARD_PAYMENT')
        ? tx.accountId === tx.toAccountId
          ? `${fromAcc} (Self)`
          : `${fromAcc} -> ${toAcc}`
        : fromAcc;
    const cat = tx.splits?.length
      ? tx.splits
          .map((s) => categories.find((c) => c.id === s.categoryId)?.name ?? 'Split')
          .join(' + ')
      : categories.find((c) => c.id === tx.categoryId)?.name ??
        (tx.type === 'TRANSFER'
          ? isSelfTx
            ? 'Self Transaction'
            : 'Internal Transfer'
          : tx.type === 'CREDIT_CARD_PAYMENT'
            ? 'Card Settlement'
            : tx.type === 'ADJUSTMENT'
              ? 'Reconciliation Adjustment'
              : 'Uncategorized');

    return [
      esc(tx.date),
      esc(tx.type),
      esc(tx.merchant),
      esc(tx.description),
      esc(cat),
      esc(acc),
      (tx.amountPaise / 100).toFixed(2),
      esc(tx.paymentMethod),
      esc(tx.referenceNumber ?? ''),
      esc(tx.tags.join('; ')),
      esc(tx.notes ?? ''),
      esc(tx.source),
    ].join(',');
  });

  return [header, ...rows].join('\n');
}

export interface AssistantGroundedContext {
  contextPayload: Record<string, unknown>;
  groundedFacts: string[];
}

export function buildAssistantContextPayload(
  db: WalletDataStore,
  userId: string
): AssistantGroundedContext {
  const dashboard = buildDashboard(db, userId, 'month');
  const analytics3m = buildAnalytics(db, userId, '3m');
  const categories = db.categories.filter((c) => c.userId === userId);
  const recentTxs = db.transactions
    .filter((t) => t.userId === userId)
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, 25)
    .map((t) => ({
      date: t.date,
      type: t.type,
      merchant: t.merchant,
      category:
        categories.find((c) => c.id === t.categoryId)?.name ??
        (t.splits?.length ? 'Split' : t.type),
      amount: formatInr(t.amountPaise),
    }));

  const contextPayload = {
    currency: 'INR',
    periodThisMonth: `${dashboard.startDate} to ${dashboard.endDate}`,
    totals: {
      totalTrackedAssets: formatInr(dashboard.totalTrackedAssetsPaise),
      creditCardOutstanding: formatInr(dashboard.creditCardOutstandingPaise),
      netWorth: formatInr(dashboard.netWorthPaise),
      thisMonthIncome: formatInr(dashboard.periodIncomePaise),
      thisMonthExpense: formatInr(dashboard.periodExpensePaise),
      thisMonthNetCashFlow: formatInr(dashboard.netCashFlowPaise),
      previousMonthExpense: formatInr(dashboard.prevPeriodExpensePaise),
    },
    accounts: dashboard.accounts.map((a) => ({
      name: a.name,
      type: a.type,
      balance: formatInr(a.currentBalancePaise ?? 0),
    })),
    thisMonthSpendingByCategory: dashboard.spendingByCategory.map((c) => ({
      category: c.categoryName,
      amount: formatInr(c.amountPaise),
      sharePct: c.sharePct,
    })),
    threeMonthAnalytics: {
      income: formatInr(analytics3m.incomeTotalPaise),
      expense: formatInr(analytics3m.expenseTotalPaise),
      savingsRatePct: analytics3m.savingsRatePct,
      topMerchants: analytics3m.topMerchants.slice(0, 5).map((m) => ({
        merchant: m.merchant,
        spent: formatInr(m.amountPaise),
        count: m.txCount,
      })),
    },
    budgets: {
      monthlyLimit: formatInr(dashboard.budgetUtilization.totalLimitPaise),
      spent: formatInr(dashboard.budgetUtilization.totalSpentPaise),
      utilizationPct: dashboard.budgetUtilization.utilizationPct,
      categories: dashboard.budgetUtilization.categoryBreakdown.map((b) => ({
        category: b.categoryName,
        limit: formatInr(b.limitPaise),
        spent: formatInr(b.spentPaise),
        remaining: formatInr(b.remainingPaise),
      })),
    },
    recurringCommitments: dashboard.upcomingBills.map((r) => ({
      name: r.name,
      amount: formatInr(r.amountPaise),
      frequency: r.frequency,
      nextDueDate: r.nextDueDate,
      essential: r.isEssential,
    })),
    goals: dashboard.goals.map((g) => ({
      name: g.name,
      saved: formatInr(g.savedAmountPaise),
      target: formatInr(g.targetAmountPaise),
      targetDate: g.targetDate,
    })),
    forecastMonthEnd: {
      projectedLiquidBalance: formatInr(dashboard.forecast.projectedMonthEndPaise),
      conservativeBalance: formatInr(dashboard.forecast.conservativeMonthEndPaise),
      upcomingBillsDue: formatInr(dashboard.forecast.upcomingBillsPaise),
      shortageWarning: dashboard.forecast.shortageWarning,
    },
    healthScore: {
      overall: dashboard.healthScore.overallScore,
      dataCompletenessPct: dashboard.healthScore.dataCompletenessPct,
    },
    recentTransactions: recentTxs,
  };

  const groundedFacts = [
    `Month-to-date income: ${formatInr(dashboard.periodIncomePaise)} · Expenses: ${formatInr(dashboard.periodExpensePaise)}`,
    `Liquid tracked assets: ${formatInr(dashboard.totalTrackedAssetsPaise)} · Projected month-end: ${formatInr(dashboard.forecast.projectedMonthEndPaise)}`,
    `Active recurring commitments: ${dashboard.upcomingBills.length} · Health score: ${dashboard.healthScore.overallScore}/100`,
  ];

  return { contextPayload, groundedFacts };
}

export function buildBudgetAdvisorContextPayload(
  db: WalletDataStore,
  userId: string
): BudgetAdvisorContextPayload {
  const user = db.users.find((u) => u.id === userId);
  const categories = db.categories.filter((c) => c.userId === userId && c.kind === 'EXPENSE');
  const allTxs = db.transactions.filter((t) => t.userId === userId);
  const now = new Date();
  const currentMonthKey = walletDate(now).slice(0, 7);
  const budget =
    db.budgets.find((b) => b.userId === userId && b.monthKey === currentMonthKey);

  const prevMonthKeys: string[] = [];
  for (let i = 3; i >= 1; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    prevMonthKeys.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`);
  }

  const monthSpendMaps = new Map<string, Map<string, number>>();
  for (const mKey of [...prevMonthKeys, currentMonthKey]) {
    const mExpenses = allTxs.filter((t) => t.type === 'EXPENSE' && t.date.startsWith(mKey));
    monthSpendMaps.set(mKey, getExpenseCategoryBreakdown(mExpenses, categories));
  }

  const prevIncomeTotals = prevMonthKeys.map((mKey) =>
    allTxs
      .filter((t) => (t.type === 'INCOME' || t.type === 'REFUND') && t.date.startsWith(mKey))
      .reduce((s, t) => s + t.amountPaise, 0)
  );
  const activeIncMonths = prevIncomeTotals.filter((v) => v > 0);
  const curMonthIncomePaise = allTxs
    .filter(
      (t) =>
        (t.type === 'INCOME' || t.type === 'REFUND') &&
        t.date.startsWith(currentMonthKey)
    )
    .reduce((s, t) => s + t.amountPaise, 0);

  const avgMonthlyIncomePaise =
    activeIncMonths.length > 0
      ? Math.round(activeIncMonths.reduce((a, b) => a + b, 0) / activeIncMonths.length)
      : curMonthIncomePaise;

  const prevExpenseTotals = prevMonthKeys.map((mKey) =>
    allTxs
      .filter((t) => t.type === 'EXPENSE' && t.date.startsWith(mKey))
      .reduce((s, t) => s + t.amountPaise, 0)
  );
  const activeExpMonths = prevExpenseTotals.filter((v) => v > 0);
  const curMonthExpensePaise = allTxs
    .filter((t) => t.type === 'EXPENSE' && t.date.startsWith(currentMonthKey))
    .reduce((s, t) => s + t.amountPaise, 0);

  const avgMonthlyExpensePaise =
    activeExpMonths.length > 0
      ? Math.round(activeExpMonths.reduce((a, b) => a + b, 0) / activeExpMonths.length)
      : curMonthExpensePaise;

  const recurringNorm = (r: RecurringPaymentRecord): number => {
    if (r.frequency === 'DAILY') return r.amountPaise * 30;
    if (r.frequency === 'WEEKLY') return r.amountPaise * 4;
    if (r.frequency === 'QUARTERLY') return Math.round(r.amountPaise / 3);
    if (r.frequency === 'HALF_YEARLY') return Math.round(r.amountPaise / 6);
    if (r.frequency === 'YEARLY') return Math.round(r.amountPaise / 12);
    return r.amountPaise;
  };
  const monthlyRecurringPaise = db.recurringPayments
    .filter((r) => r.userId === userId && r.active)
    .reduce((s, r) => s + recurringNorm(r), 0);

  const monthlyGoalsPacePaise = db.goals
    .filter((g) => g.userId === userId && g.savedAmountPaise < g.targetAmountPaise)
    .reduce((s, g) => {
      const remaining = Math.max(0, g.targetAmountPaise - g.savedAmountPaise);
      const months = Math.max(
        1,
        Math.ceil((new Date(g.targetDate).getTime() - now.getTime()) / (30 * 86400000))
      );
      return s + Math.ceil(remaining / months);
    }, 0);

  const ninetyDaysAgo = new Date(now.getTime() - 95 * 86400000).toISOString().slice(0, 10);
  const recentExpenseTxs = allTxs.filter(
    (t) => t.type === 'EXPENSE' && t.date >= ninetyDaysAgo
  );

  const catContexts = categories
    .map((cat) => {
      const currentLimitPaise =
        budget?.categoryLimits.find((cl) => cl.categoryId === cat.id)?.limitPaise ?? 0;
      const currentMonthSpentPaise =
        monthSpendMaps.get(currentMonthKey)?.get(cat.id) ?? 0;

      const monthlyHistory = prevMonthKeys.map((mKey) => ({
        monthKey: mKey,
        spentInr: Math.round((monthSpendMaps.get(mKey)?.get(cat.id) ?? 0) / 100),
      }));
      const activeHist = monthlyHistory.filter((h) => h.spentInr > 0);
      const threeMonthAvgSpentInr =
        activeHist.length > 0
          ? Math.round(
              activeHist.reduce((s, h) => s + h.spentInr, 0) / activeHist.length
            )
          : Math.round(currentMonthSpentPaise / 100);

      const merchantMap = new Map<string, number>();
      for (const tx of recentExpenseTxs) {
        const matches =
          tx.categoryId === cat.id ||
          Boolean(tx.splits?.some((s) => s.categoryId === cat.id));
        if (!matches) continue;
        const amt = tx.splits?.length
          ? tx.splits
              .filter((s) => s.categoryId === cat.id)
              .reduce((s, sp) => s + sp.amountPaise, 0)
          : tx.amountPaise;
        merchantMap.set(tx.merchant, (merchantMap.get(tx.merchant) ?? 0) + amt);
      }
      const topMerchants = Array.from(merchantMap.entries())
        .sort((a, b) => b[1] - a[1])
        .slice(0, 3)
        .map(([name]) => name);

      return {
        categoryId: cat.id,
        categoryName: cat.name,
        currentLimitInr: Math.round(currentLimitPaise / 100),
        currentMonthSpentInr: Math.round(currentMonthSpentPaise / 100),
        threeMonthAvgSpentInr,
        monthlyHistory,
        topMerchants,
      };
    })
    .sort(
      (a, b) =>
        b.threeMonthAvgSpentInr +
        b.currentMonthSpentInr -
        (a.threeMonthAvgSpentInr + a.currentMonthSpentInr)
    )
    .slice(0, 14);

  return {
    monthKey: currentMonthKey,
    monthlyIncomeTargetInr: Math.round((user?.preferences.monthlyIncomeTargetPaise ?? 0) / 100),
    avgMonthlyIncomeInr: Math.round(avgMonthlyIncomePaise / 100),
    currentOverallLimitInr: Math.round((budget?.totalLimitPaise ?? 0) / 100),
    currentMonthExpenseInr: Math.round(curMonthExpensePaise / 100),
    avgMonthlyExpenseInr: Math.round(avgMonthlyExpensePaise / 100),
    monthlyRecurringCommitmentsInr: Math.round(monthlyRecurringPaise / 100),
    monthlySavingsGoalsTargetInr: Math.round(monthlyGoalsPacePaise / 100),
    categories: catContexts,
  };
}

export const DEMO_ID_PREFIX = 'demo_';

export interface DemoDatasetBundle {
  monthlyIncomeTargetPaise: number;
  accounts: AccountRecord[];
  transactions: TransactionRecord[];
  ledgerEntries: LedgerEntry[];
  budgets: BudgetRecord[];
  goals: SavingsGoalRecord[];
  recurringPayments: RecurringPaymentRecord[];
}

export function buildDemoDatasetForUser(
  userId: string,
  categories: CategoryRecord[],
  referenceDate: Date = new Date()
): DemoDatasetBundle {
  const nowIso = referenceDate.toISOString();
  const y = referenceDate.getFullYear();
  const m = referenceDate.getMonth();
  const todayDay = referenceDate.getDate();

  const fmtDate = (year: number, monthIdx: number, day: number): string => {
    const dt = new Date(year, monthIdx, Math.max(1, day));
    const yy = dt.getFullYear();
    const mm = String(dt.getMonth() + 1).padStart(2, '0');
    const dd = String(dt.getDate()).padStart(2, '0');
    return `${yy}-${mm}-${dd}`;
  };

  const clampCurMonthDay = (preferred: number) =>
    Math.max(1, Math.min(todayDay, preferred));

  const findCat = (name: string, kind: 'INCOME' | 'EXPENSE'): string | undefined =>
    categories.find(
      (c) => c.kind === kind && c.name.toLowerCase().includes(name.toLowerCase())
    )?.id ?? categories.find((c) => c.kind === kind)?.id;

  const catSalary = findCat('Salary', 'INCOME');
  const catFreelance = findCat('Freelance', 'INCOME');
  const catRent = findCat('Rent', 'EXPENSE');
  const catGroceries = findCat('Groceries', 'EXPENSE');
  const catFood = findCat('Food', 'EXPENSE');
  const catShopping = findCat('Shopping', 'EXPENSE');
  const catUtilities = findCat('Utilities', 'EXPENSE');
  const catTransport = findCat('Transport', 'EXPENSE');
  const catHealth = findCat('Health', 'EXPENSE');
  const catEnt = findCat('Entertainment', 'EXPENSE');

  const dueSoonDay = Math.min(28, todayDay + 2);
  const emiSoonDay = Math.min(28, todayDay + 1);
  const stmtTodayDay = Math.min(28, todayDay);

  const accounts: AccountRecord[] = [
    {
      id: `${DEMO_ID_PREFIX}acc_hdfc_sal`,
      userId,
      name: 'HDFC Salary Account',
      institution: 'HDFC Bank',
      type: 'BANK',
      accountMask: '4821',
      openingBalancePaise: 9500000, // ₹95,000
      includeInTotals: true,
      archived: false,
      createdAt: nowIso,
    },
    {
      id: `${DEMO_ID_PREFIX}acc_icici_upi`,
      userId,
      name: 'ICICI Coral UPI',
      institution: 'ICICI Bank',
      type: 'UPI',
      accountMask: '9104',
      openingBalancePaise: 1850000, // ₹18,500
      includeInTotals: true,
      archived: false,
      createdAt: nowIso,
    },
    {
      id: `${DEMO_ID_PREFIX}acc_card_hdfc`,
      userId,
      name: 'HDFC Millennia Card',
      institution: 'HDFC Bank',
      type: 'CREDIT_CARD',
      accountMask: '7742',
      openingBalancePaise: -450000, // -₹4,500 carried statement
      creditLimitPaise: 20000000, // ₹2,00,000
      cardNetwork: 'Visa',
      cardVariant: 'HDFC Millennia',
      cardColor: '#0B1F4D',
      validFrom: '04/24',
      validThru: '04/29',
      statementDay: 15,
      dueDay: dueSoonDay,
      emiDay: emiSoonDay,
      emiAmountPaise: 649900, // ₹6,499 EMI
      includeInTotals: true,
      archived: false,
      createdAt: nowIso,
    },
    {
      id: `${DEMO_ID_PREFIX}acc_card_sbi`,
      userId,
      name: 'SBI SimplyCLICK Card',
      institution: 'SBI Card',
      type: 'CREDIT_CARD',
      accountMask: '3318',
      openingBalancePaise: -620000, // -₹6,200 carried statement
      creditLimitPaise: 12000000, // ₹1,20,000
      cardNetwork: 'Mastercard',
      cardVariant: 'SBI SimplyCLICK',
      cardColor: '#1B428A',
      validFrom: '08/23',
      validThru: '08/28',
      statementDay: stmtTodayDay,
      dueDay: 22,
      includeInTotals: true,
      archived: false,
      createdAt: nowIso,
    },
  ];

  const txSpecs: Array<{
    id: string;
    accountId: string;
    type: 'INCOME' | 'EXPENSE';
    amountPaise: number;
    date: string;
    categoryId?: string;
    merchant: string;
    description: string;
    paymentMethod: string;
  }> = [
    // Current month
    {
      id: `${DEMO_ID_PREFIX}tx_m0_sal`,
      accountId: `${DEMO_ID_PREFIX}acc_hdfc_sal`,
      type: 'INCOME',
      amountPaise: 12500000, // ₹1,25,000
      date: fmtDate(y, m, clampCurMonthDay(1)),
      categoryId: catSalary,
      merchant: 'Acme Tech Payroll',
      description: 'Monthly salary credit (INR)',
      paymentMethod: 'Bank Transfer',
    },
    {
      id: `${DEMO_ID_PREFIX}tx_m0_free`,
      accountId: `${DEMO_ID_PREFIX}acc_hdfc_sal`,
      type: 'INCOME',
      amountPaise: 1850000, // ₹18,500
      date: fmtDate(y, m, clampCurMonthDay(6)),
      categoryId: catFreelance,
      merchant: 'Razorpay Consulting',
      description: 'Weekend advisory payout',
      paymentMethod: 'NEFT',
    },
    {
      id: `${DEMO_ID_PREFIX}tx_m0_rent`,
      accountId: `${DEMO_ID_PREFIX}acc_hdfc_sal`,
      type: 'EXPENSE',
      amountPaise: 2800000, // ₹28,000 (Highest spend)
      date: fmtDate(y, m, clampCurMonthDay(3)),
      categoryId: catRent,
      merchant: 'NoBroker House Rent',
      description: 'Monthly apartment rent & maintenance',
      paymentMethod: 'UPI',
    },
    {
      id: `${DEMO_ID_PREFIX}tx_m0_shop`,
      accountId: `${DEMO_ID_PREFIX}acc_card_hdfc`,
      type: 'EXPENSE',
      amountPaise: 899000, // ₹8,990
      date: fmtDate(y, m, clampCurMonthDay(7)),
      categoryId: catShopping,
      merchant: 'Amazon India',
      description: 'Home desk accessories & electronics',
      paymentMethod: 'Credit Card',
    },
    {
      id: `${DEMO_ID_PREFIX}tx_m0_groc`,
      accountId: `${DEMO_ID_PREFIX}acc_icici_upi`,
      type: 'EXPENSE',
      amountPaise: 645000, // ₹6,450
      date: fmtDate(y, m, clampCurMonthDay(8)),
      categoryId: catGroceries,
      merchant: 'Blinkit & BigBasket',
      description: 'Weekly fruits, dairy & pantry groceries',
      paymentMethod: 'UPI',
    },
    {
      id: `${DEMO_ID_PREFIX}tx_m0_food`,
      accountId: `${DEMO_ID_PREFIX}acc_card_hdfc`,
      type: 'EXPENSE',
      amountPaise: 582000, // ₹5,820
      date: fmtDate(y, m, clampCurMonthDay(9)),
      categoryId: catFood,
      merchant: 'Swiggy & Third Wave',
      description: 'Meals & coffee orders',
      paymentMethod: 'Credit Card',
    },
    {
      id: `${DEMO_ID_PREFIX}tx_m0_util`,
      accountId: `${DEMO_ID_PREFIX}acc_icici_upi`,
      type: 'EXPENSE',
      amountPaise: 364000, // ₹3,640
      date: fmtDate(y, m, clampCurMonthDay(10)),
      categoryId: catUtilities,
      merchant: 'BESCOM & JioFiber',
      description: 'Electricity bill and fiber broadband',
      paymentMethod: 'UPI',
    },
    {
      id: `${DEMO_ID_PREFIX}tx_m0_travel`,
      accountId: `${DEMO_ID_PREFIX}acc_icici_upi`,
      type: 'EXPENSE',
      amountPaise: 328000, // ₹3,280
      date: fmtDate(y, m, clampCurMonthDay(11)),
      categoryId: catTransport,
      merchant: 'Uber & Namma Metro',
      description: 'Daily commute & metro smart card',
      paymentMethod: 'UPI',
    },
    {
      id: `${DEMO_ID_PREFIX}tx_m0_health`,
      accountId: `${DEMO_ID_PREFIX}acc_card_sbi`,
      type: 'EXPENSE',
      amountPaise: 215000, // ₹2,150
      date: fmtDate(y, m, clampCurMonthDay(12)),
      categoryId: catHealth,
      merchant: 'Apollo Pharmacy',
      description: 'Health checkup & vitamins',
      paymentMethod: 'Credit Card',
    },
    {
      id: `${DEMO_ID_PREFIX}tx_m0_ent`,
      accountId: `${DEMO_ID_PREFIX}acc_card_hdfc`,
      type: 'EXPENSE',
      amountPaise: 129800, // ₹1,298
      date: fmtDate(y, m, clampCurMonthDay(12)),
      categoryId: catEnt,
      merchant: 'BookMyShow & Netflix',
      description: 'Weekend cinema & streaming plan',
      paymentMethod: 'Credit Card',
    },
    // Previous months (for 6-month trend & analytics)
    {
      id: `${DEMO_ID_PREFIX}tx_m1_sal`,
      accountId: `${DEMO_ID_PREFIX}acc_hdfc_sal`,
      type: 'INCOME',
      amountPaise: 12500000,
      date: fmtDate(y, m - 1, 1),
      categoryId: catSalary,
      merchant: 'Acme Tech Payroll',
      description: 'Monthly salary credit (INR)',
      paymentMethod: 'Bank Transfer',
    },
    {
      id: `${DEMO_ID_PREFIX}tx_m1_rent`,
      accountId: `${DEMO_ID_PREFIX}acc_hdfc_sal`,
      type: 'EXPENSE',
      amountPaise: 2800000,
      date: fmtDate(y, m - 1, 3),
      categoryId: catRent,
      merchant: 'NoBroker House Rent',
      description: 'Monthly apartment rent',
      paymentMethod: 'UPI',
    },
    {
      id: `${DEMO_ID_PREFIX}tx_m1_food`,
      accountId: `${DEMO_ID_PREFIX}acc_card_hdfc`,
      type: 'EXPENSE',
      amountPaise: 740000,
      date: fmtDate(y, m - 1, 14),
      categoryId: catFood,
      merchant: 'Zomato Dining',
      description: 'Team dinner & dining out',
      paymentMethod: 'Credit Card',
    },
    {
      id: `${DEMO_ID_PREFIX}tx_m1_groc`,
      accountId: `${DEMO_ID_PREFIX}acc_icici_upi`,
      type: 'EXPENSE',
      amountPaise: 520000,
      date: fmtDate(y, m - 1, 18),
      categoryId: catGroceries,
      merchant: 'DMart Ready',
      description: 'Monthly household staples',
      paymentMethod: 'UPI',
    },
    {
      id: `${DEMO_ID_PREFIX}tx_m2_sal`,
      accountId: `${DEMO_ID_PREFIX}acc_hdfc_sal`,
      type: 'INCOME',
      amountPaise: 12500000,
      date: fmtDate(y, m - 2, 1),
      categoryId: catSalary,
      merchant: 'Acme Tech Payroll',
      description: 'Monthly salary credit (INR)',
      paymentMethod: 'Bank Transfer',
    },
    {
      id: `${DEMO_ID_PREFIX}tx_m2_rent`,
      accountId: `${DEMO_ID_PREFIX}acc_hdfc_sal`,
      type: 'EXPENSE',
      amountPaise: 2800000,
      date: fmtDate(y, m - 2, 3),
      categoryId: catRent,
      merchant: 'NoBroker House Rent',
      description: 'Monthly apartment rent',
      paymentMethod: 'UPI',
    },
    {
      id: `${DEMO_ID_PREFIX}tx_m2_shop`,
      accountId: `${DEMO_ID_PREFIX}acc_card_sbi`,
      type: 'EXPENSE',
      amountPaise: 1150000,
      date: fmtDate(y, m - 2, 16),
      categoryId: catShopping,
      merchant: 'Flipkart Big Billion',
      description: 'Appliances & festive shopping',
      paymentMethod: 'Credit Card',
    },
    {
      id: `${DEMO_ID_PREFIX}tx_m3_sal`,
      accountId: `${DEMO_ID_PREFIX}acc_hdfc_sal`,
      type: 'INCOME',
      amountPaise: 11800000,
      date: fmtDate(y, m - 3, 1),
      categoryId: catSalary,
      merchant: 'Acme Tech Payroll',
      description: 'Monthly salary credit (INR)',
      paymentMethod: 'Bank Transfer',
    },
    {
      id: `${DEMO_ID_PREFIX}tx_m3_rent`,
      accountId: `${DEMO_ID_PREFIX}acc_hdfc_sal`,
      type: 'EXPENSE',
      amountPaise: 2800000,
      date: fmtDate(y, m - 3, 3),
      categoryId: catRent,
      merchant: 'NoBroker House Rent',
      description: 'Monthly apartment rent',
      paymentMethod: 'UPI',
    },
    {
      id: `${DEMO_ID_PREFIX}tx_m3_util`,
      accountId: `${DEMO_ID_PREFIX}acc_icici_upi`,
      type: 'EXPENSE',
      amountPaise: 620000,
      date: fmtDate(y, m - 3, 12),
      categoryId: catUtilities,
      merchant: 'BESCOM & Airtel',
      description: 'Power & mobile bills',
      paymentMethod: 'UPI',
    },
  ];

  const transactions: TransactionRecord[] = txSpecs.map((spec) => ({
    id: spec.id,
    userId,
    accountId: spec.accountId,
    type: spec.type,
    amountPaise: spec.amountPaise,
    currency: 'INR',
    date: spec.date,
    categoryId: spec.categoryId,
    description: spec.description,
    merchant: spec.merchant,
    paymentMethod: spec.paymentMethod,
    tags: [],
    notes: '',
    source: 'MANUAL',
    createdAt: nowIso,
    updatedAt: nowIso,
  }));

  const ledgerEntries: LedgerEntry[] = [];
  for (const tx of transactions) {
    const entries = buildLedgerForTransaction(tx);
    entries.forEach((entry, idx) => {
      ledgerEntries.push({
        ...entry,
        id: `${DEMO_ID_PREFIX}led_${tx.id.replace(DEMO_ID_PREFIX, '')}_${idx}`,
      });
    });
  }

  const currentMonthKey = `${y}-${String(m + 1).padStart(2, '0')}`;
  const categoryLimits = [
    catRent ? { categoryId: catRent, limitPaise: 2800000 } : null,
    catFood ? { categoryId: catFood, limitPaise: 500000 } : null,
    catGroceries ? { categoryId: catGroceries, limitPaise: 800000 } : null,
    catShopping ? { categoryId: catShopping, limitPaise: 1000000 } : null,
    catUtilities ? { categoryId: catUtilities, limitPaise: 500000 } : null,
  ].filter((x): x is { categoryId: string; limitPaise: number } => Boolean(x));

  const budgets: BudgetRecord[] = [
    {
      id: `${DEMO_ID_PREFIX}bud_${currentMonthKey.replace('-', '')}`,
      userId,
      name: 'Monthly Household Budget',
      period: 'MONTHLY',
      monthKey: currentMonthKey,
      totalLimitPaise: 7000000, // ₹70,000
      carryOverUnused: true,
      categoryLimits,
      createdAt: nowIso,
    },
  ];

  const goals: SavingsGoalRecord[] = [
    {
      id: `${DEMO_ID_PREFIX}goal_emergency`,
      userId,
      name: 'Emergency Reserve (6M)',
      goalType: 'EMERGENCY_FUND',
      targetAmountPaise: 50000000, // ₹5,00,000
      savedAmountPaise: 21500000, // ₹2,15,000
      targetDate: fmtDate(y + 1, m, 15),
      contributions: [],
      createdAt: nowIso,
    },
    {
      id: `${DEMO_ID_PREFIX}goal_laptop`,
      userId,
      name: 'MacBook Pro Upgrade',
      goalType: 'LAPTOP',
      targetAmountPaise: 16500000, // ₹1,65,000
      savedAmountPaise: 6400000, // ₹64,000
      targetDate: fmtDate(y, m + 6, 1),
      contributions: [],
      createdAt: nowIso,
    },
  ];

  const recurringPayments: RecurringPaymentRecord[] = [
    {
      id: `${DEMO_ID_PREFIX}rec_rent`,
      userId,
      name: 'House Rent',
      merchant: 'NoBroker Landlord',
      categoryId: catRent ?? '',
      accountId: `${DEMO_ID_PREFIX}acc_hdfc_sal`,
      amountPaise: 2800000,
      frequency: 'MONTHLY',
      nextDueDate: fmtDate(y, m + 1, 3),
      isEssential: true,
      active: true,
      paymentMethod: 'UPI Mandate',
    },
    {
      id: `${DEMO_ID_PREFIX}rec_jio`,
      userId,
      name: 'JioFiber Broadband',
      merchant: 'JioFiber',
      categoryId: catUtilities ?? '',
      accountId: `${DEMO_ID_PREFIX}acc_icici_upi`,
      amountPaise: 117900,
      frequency: 'MONTHLY',
      nextDueDate: fmtDate(y, m, todayDay + 4),
      isEssential: true,
      active: true,
      paymentMethod: 'UPI AutoPay',
    },
    {
      id: `${DEMO_ID_PREFIX}rec_ott`,
      userId,
      name: 'Netflix & Spotify',
      merchant: 'Netflix India',
      categoryId: catEnt ?? '',
      accountId: `${DEMO_ID_PREFIX}acc_card_hdfc`,
      amountPaise: 84800,
      frequency: 'MONTHLY',
      nextDueDate: fmtDate(y, m, todayDay + 9),
      isEssential: false,
      active: true,
      paymentMethod: 'Credit Card',
    },
  ];

  return {
    monthlyIncomeTargetPaise: 12500000,
    accounts,
    transactions,
    ledgerEntries,
    budgets,
    goals,
    recurringPayments,
  };
}

export function isValidRecordId(id: unknown): id is string {
  return (
    typeof id === 'string' &&
    id.length >= 1 &&
    id.length <= 128 &&
    /^[a-zA-Z0-9_\-]+$/.test(id)
  );
}

const VALID_ACCOUNT_TYPES = new Set<AccountRecord['type']>([
  'BANK',
  'SAVINGS',
  'CASH',
  'UPI',
  'CREDIT_CARD',
  'DIGITAL_WALLET',
  'OTHER',
]);

const VALID_CARD_NETWORKS = new Set<NonNullable<AccountRecord['cardNetwork']>>([
  'Visa',
  'Mastercard',
  'RuPay',
  'Amex',
  'Other',
]);

const VALID_TX_TYPES = new Set<TransactionRecord['type']>([
  'INCOME',
  'EXPENSE',
  'TRANSFER',
  'REFUND',
  'CREDIT_CARD_PAYMENT',
  'GOAL_FUNDING',
  'ADJUSTMENT',
]);

const VALID_TX_SOURCES = new Set<TransactionRecord['source']>([
  'MANUAL',
  'SMS_IMPORT',
  'CSV_IMPORT',
  'RECURRING',
  'RECONCILIATION',
]);

const VALID_GOAL_TYPES = new Set<SavingsGoalRecord['goalType']>([
  'EMERGENCY_FUND',
  'LAPTOP',
  'VACATION',
  'VEHICLE',
  'EDUCATION',
  'HOME',
  'GENERAL',
]);

const VALID_FREQUENCIES = new Set<RecurringPaymentRecord['frequency']>([
  'DAILY',
  'WEEKLY',
  'MONTHLY',
  'QUARTERLY',
  'HALF_YEARLY',
  'YEARLY',
]);

function safeIsoDate(val: unknown, fallback: string): string {
  const s = typeof val === 'string' ? val.trim().slice(0, 10) : '';
  return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : fallback;
}

function safeInt(val: unknown, fallback = 0): number {
  const n = Number(val);
  return Number.isFinite(n) ? Math.round(n) : fallback;
}

export function sanitizeWorkspaceBackupBundle(
  raw: unknown,
  targetUserId: string
): WorkspaceBackupBundle {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new Error('Invalid backup file: expected a JSON wallet backup object.');
  }
  const obj = raw as Record<string, unknown>;
  if (obj.schemaVersion !== 1 && obj.schemaVersion !== 2) {
    throw new Error('Unsupported backup format version. Export a fresh backup and try again.');
  }
  for (const key of ['accounts', 'categories', 'transactions', 'budgets', 'goals', 'recurringPayments']) {
    if (!Array.isArray(obj[key])) throw new Error(`Invalid backup: missing ${key}.`);
  }
  if (obj.schemaVersion === 2 && (!Array.isArray(obj.recycled) || !Array.isArray(obj.scenarios))) {
    throw new Error('Invalid backup: missing recycled transactions or scenarios.');
  }

  const today = new Date().toISOString().slice(0, 10);
  const nowIso = new Date().toISOString();

  const rawUser =
    obj.user && typeof obj.user === 'object' && !Array.isArray(obj.user)
      ? (obj.user as Record<string, unknown>)
      : {};
  const rawPrefs =
    rawUser.preferences &&
    typeof rawUser.preferences === 'object' &&
    !Array.isArray(rawUser.preferences)
      ? (rawUser.preferences as Record<string, unknown>)
      : {};
  const basePrefs = defaultPreferences();
  const cleanPrefs: UserPreferences = {
    country:
      typeof rawPrefs.country === 'string' && rawPrefs.country.trim()
        ? rawPrefs.country.trim().slice(0, 64)
        : basePrefs.country,
    currency:
      typeof rawPrefs.currency === 'string' && rawPrefs.currency.trim()
        ? rawPrefs.currency.trim().slice(0, 16)
        : basePrefs.currency,
    timezone:
      typeof rawPrefs.timezone === 'string' && rawPrefs.timezone.trim()
        ? rawPrefs.timezone.trim().slice(0, 64)
        : basePrefs.timezone,
    dateFormat: rawPrefs.dateFormat === 'YYYY-MM-DD' ? 'YYYY-MM-DD' : 'DD/MM/YYYY',
    theme:
      rawPrefs.theme === 'dark' || rawPrefs.theme === 'light' || rawPrefs.theme === 'system'
        ? rawPrefs.theme
        : 'system',
    monthlyIncomeTargetPaise: Math.max(0, safeInt(rawPrefs.monthlyIncomeTargetPaise, 0)),
    privacyHideBalances: Boolean(rawPrefs.privacyHideBalances),
    smsDetectionConsent:
      rawPrefs.smsDetectionConsent === undefined ? true : Boolean(rawPrefs.smsDetectionConsent),
    smsAutoSaveHighConfidence: Boolean(rawPrefs.smsAutoSaveHighConfidence),
    notifyBudgetAlerts:
      rawPrefs.notifyBudgetAlerts === undefined ? true : Boolean(rawPrefs.notifyBudgetAlerts),
    notifyUpcomingBills:
      rawPrefs.notifyUpcomingBills === undefined ? true : Boolean(rawPrefs.notifyUpcomingBills),
    notifyLowBalance:
      rawPrefs.notifyLowBalance === undefined ? true : Boolean(rawPrefs.notifyLowBalance),
  };

  const accountIdMap = new Map<string, string>();
  const categoryIdMap = new Map<string, string>();

  const rawCategories = Array.isArray(obj.categories) ? obj.categories : [];
  const categories: CategoryRecord[] = [];
  for (const item of rawCategories) {
    if (!item || typeof item !== 'object') continue;
    const c = item as Record<string, unknown>;
    const rawId = typeof c.id === 'string' ? c.id.trim() : '';
    if (!isValidRecordId(rawId)) continue;
    const id = rawId;
    if (rawId) categoryIdMap.set(rawId, id);
    const name = String(c.name ?? '').trim().slice(0, 80);
    if (!name) continue;
    categories.push({
      id,
      userId: targetUserId,
      name,
      kind: c.kind === 'INCOME' ? 'INCOME' : 'EXPENSE',
      color: (typeof c.color === 'string' && c.color.trim() ? c.color.trim() : '#64748B').slice(0, 32),
      icon: (typeof c.icon === 'string' && c.icon.trim() ? c.icon.trim() : 'Tag').slice(0, 40),
      merchantKeywords: Array.isArray(c.merchantKeywords)
        ? c.merchantKeywords
            .map((k) => String(k).trim().slice(0, 60))
            .filter(Boolean)
            .slice(0, 40)
        : [],
      isDefault: Boolean(c.isDefault),
    });
  }

  const rawAccounts = Array.isArray(obj.accounts) ? obj.accounts : [];
  const accounts: AccountRecord[] = [];
  for (const item of rawAccounts) {
    if (!item || typeof item !== 'object') continue;
    const a = item as Record<string, unknown>;
    const rawId = typeof a.id === 'string' ? a.id.trim() : '';
    if (!isValidRecordId(rawId)) continue;
    const id = rawId;
    if (rawId) accountIdMap.set(rawId, id);
    const name = String(a.name ?? '').trim().slice(0, 120);
    if (!name) continue;
    const accType = VALID_ACCOUNT_TYPES.has(a.type as AccountRecord['type'])
      ? (a.type as AccountRecord['type'])
      : 'BANK';
    const sd = safeInt(a.statementDay, -1);
    const dd = safeInt(a.dueDay, -1);
    const ed = safeInt(a.emiDay, -1);
    const creditLimit = safeInt(a.creditLimitPaise, -1);
    const emiAmount = safeInt(a.emiAmountPaise, -1);

    accounts.push({
      id,
      userId: targetUserId,
      name,
      institution: (String(a.institution ?? '').trim() || 'Bank / Wallet').slice(0, 120),
      type: accType,
      accountMask: (String(a.accountMask ?? '0000').trim() || '0000').slice(0, 8),
      openingBalancePaise: safeInt(a.openingBalancePaise, 0),
      creditLimitPaise: creditLimit > 0 ? creditLimit : undefined,
      cardNetwork: VALID_CARD_NETWORKS.has(a.cardNetwork as NonNullable<AccountRecord['cardNetwork']>)
        ? (a.cardNetwork as AccountRecord['cardNetwork'])
        : undefined,
      cardVariant:
        typeof a.cardVariant === 'string' && a.cardVariant.trim()
          ? a.cardVariant.trim().slice(0, 120)
          : undefined,
      cardColor: normalizeCardColor(a.cardColor),
      validFrom: normalizeCardMonthYear(a.validFrom),
      validThru: normalizeCardMonthYear(a.validThru),
      statementDay: sd >= 1 && sd <= 28 ? sd : undefined,
      dueDay: dd >= 1 && dd <= 28 ? dd : undefined,
      emiDay: ed >= 1 && ed <= 28 ? ed : undefined,
      emiAmountPaise: emiAmount >= 0 ? emiAmount : undefined,
      includeInTotals: a.includeInTotals !== false,
      archived: Boolean(a.archived),
      createdAt: typeof a.createdAt === 'string' && a.createdAt ? a.createdAt : nowIso,
    });
  }

  const mapAccountRef = (val: unknown): string | undefined => {
    if (typeof val !== 'string' || !val.trim()) return undefined;
    const trimmed = val.trim();
    return accountIdMap.get(trimmed) ?? (isValidRecordId(trimmed) ? trimmed : undefined);
  };
  const mapCategoryRef = (val: unknown): string | undefined => {
    if (typeof val !== 'string' || !val.trim()) return undefined;
    const trimmed = val.trim();
    return categoryIdMap.get(trimmed) ?? (isValidRecordId(trimmed) ? trimmed : undefined);
  };

  const activeRaw = Array.isArray(obj.transactions) ? obj.transactions : [];
  const recycledRaw = obj.schemaVersion === 2 && Array.isArray(obj.recycled) ? obj.recycled : [];
  const rawTxs = [...activeRaw, ...recycledRaw];
  const transactions: TransactionRecord[] = [];
  const recycled: TransactionRecord[] = [];
  for (const [index, item] of rawTxs.entries()) {
    if (!item || typeof item !== 'object') continue;
    const t = item as Record<string, unknown>;
    const rawId = typeof t.id === 'string' ? t.id.trim() : '';
    if (!isValidRecordId(rawId) || rawId.startsWith('recycle_') || !VALID_TX_TYPES.has(t.type as TransactionRecord['type'])) continue;
    const id = rawId;
    const accountId = mapAccountRef(t.accountId);
    if (!accountId) continue;
    const txType = VALID_TX_TYPES.has(t.type as TransactionRecord['type'])
      ? (t.type as TransactionRecord['type'])
      : 'EXPENSE';
    const amountPaise = safeInt(t.amountPaise, 0);
    if (txType !== 'ADJUSTMENT' && amountPaise <= 0) continue;

    const toAccountId = mapAccountRef(t.toAccountId);
    if ((txType === 'TRANSFER' || txType === 'CREDIT_CARD_PAYMENT') && !toAccountId) continue;
    if (Array.isArray(t.splits) && t.splits.length > 20) continue;
    const transferGroupId =
      typeof t.transferGroupId === 'string' && isValidRecordId(t.transferGroupId.trim())
        ? t.transferGroupId.trim()
        : undefined;
    const categoryId = mapCategoryRef(t.categoryId);

    let splits: TransactionRecord['splits'];
    if (Array.isArray(t.splits) && t.splits.length > 0) {
      const parsedSplits = t.splits
        .slice(0, 20)
        .map((s) => {
          const sp = (s && typeof s === 'object' ? s : {}) as Record<string, unknown>;
          const spCatId = mapCategoryRef(sp.categoryId) ?? '';
          const spAmt = safeInt(sp.amountPaise, 0);
          return {
            id: isValidRecordId(sp.id) ? String(sp.id) : generateId('spl'),
            categoryId: spCatId,
            amountPaise: spAmt,
            note: typeof sp.note === 'string' && sp.note.trim() ? sp.note.trim().slice(0, 160) : undefined,
          };
        })
        .filter((sp) => sp.categoryId && sp.amountPaise > 0);
      if (parsedSplits.length > 0) {
        splits = parsedSplits;
      }
    }

    (index < activeRaw.length ? transactions : recycled).push({
      id,
      userId: targetUserId,
      accountId,
      toAccountId,
      transferGroupId,
      type: txType,
      amountPaise,
      currency: 'INR',
      date: safeIsoDate(t.date, today),
      time: typeof t.time === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(t.time) ? t.time : undefined,
      categoryId,
      splits,
      description: String(t.description ?? '').slice(0, 300),
      merchant: String(t.merchant ?? '').slice(0, 160),
      paymentMethod: (String(t.paymentMethod ?? 'UPI').trim() || 'UPI').slice(0, 80),
      referenceNumber:
        typeof t.referenceNumber === 'string' && t.referenceNumber.trim()
          ? t.referenceNumber.trim().slice(0, 80)
          : undefined,
      tags: Array.isArray(t.tags)
        ? t.tags
            .map((tg) => String(tg).trim().slice(0, 40))
            .filter(Boolean)
            .slice(0, 20)
        : [],
      notes: String(t.notes ?? '').slice(0, 500),
      source: VALID_TX_SOURCES.has(t.source as TransactionRecord['source'])
        ? (t.source as TransactionRecord['source'])
        : 'MANUAL',
      isDuplicateWarning:
        typeof t.isDuplicateWarning === 'boolean' ? t.isDuplicateWarning : undefined,
      createdAt: typeof t.createdAt === 'string' && t.createdAt ? t.createdAt : nowIso,
    });
  }

  const rawBudgets = Array.isArray(obj.budgets) ? obj.budgets : [];
  const budgets: BudgetRecord[] = [];
  for (const item of rawBudgets) {
    if (!item || typeof item !== 'object') continue;
    const b = item as Record<string, unknown>;
    if (Array.isArray(b.categoryLimits) && b.categoryLimits.length > 50) continue;
    const rawId = typeof b.id === 'string' ? b.id.trim() : '';
    if (!isValidRecordId(rawId)) continue;
    const id = rawId;
    const totalLimitPaise = safeInt(b.totalLimitPaise, 0);
    if (totalLimitPaise <= 0) continue;
    const monthKey = String(b.monthKey ?? today.slice(0, 7)).trim().slice(0, 10);
    if (monthKey.length < 7) continue;
    budgets.push({
      id,
      userId: targetUserId,
      name: (String(b.name ?? 'Monthly Core Budget').trim() || 'Monthly Core Budget').slice(0, 120),
      period: b.period === 'WEEKLY' || b.period === 'CUSTOM' ? b.period : 'MONTHLY',
      monthKey,
      totalLimitPaise,
      carryOverUnused: Boolean(b.carryOverUnused),
      categoryLimits: Array.isArray(b.categoryLimits)
        ? b.categoryLimits
            .map((cl) => {
              const row = (cl && typeof cl === 'object' ? cl : {}) as Record<string, unknown>;
              return {
                categoryId: mapCategoryRef(row.categoryId) ?? String(row.categoryId ?? '').slice(0, 128),
                limitPaise: Math.max(0, safeInt(row.limitPaise, 0)),
              };
            })
            .filter((cl) => cl.categoryId)
        : [],
      createdAt: typeof b.createdAt === 'string' && b.createdAt ? b.createdAt : nowIso,
    });
  }

  const rawGoals = Array.isArray(obj.goals) ? obj.goals : [];
  const goals: SavingsGoalRecord[] = [];
  for (const item of rawGoals) {
    if (!item || typeof item !== 'object') continue;
    const g = item as Record<string, unknown>;
    if (Array.isArray(g.contributions) && g.contributions.length > 200) continue;
    const rawId = typeof g.id === 'string' ? g.id.trim() : '';
    if (!isValidRecordId(rawId)) continue;
    const id = rawId;
    const name = String(g.name ?? '').trim().slice(0, 120);
    const targetAmountPaise = safeInt(g.targetAmountPaise, 0);
    if (!name || targetAmountPaise <= 0) continue;
    goals.push({
      id,
      userId: targetUserId,
      name,
      goalType: VALID_GOAL_TYPES.has(g.goalType as SavingsGoalRecord['goalType'])
        ? (g.goalType as SavingsGoalRecord['goalType'])
        : 'GENERAL',
      targetAmountPaise,
      savedAmountPaise: Math.max(0, safeInt(g.savedAmountPaise, 0)),
      targetDate: safeIsoDate(g.targetDate, today),
      contributions: Array.isArray(g.contributions)
        ? g.contributions.map((c) => {
            const ct = (c && typeof c === 'object' ? c : {}) as Record<string, unknown>;
            return {
              id: isValidRecordId(ct.id) ? String(ct.id) : generateId('gc'),
              goalId: id,
              accountId: mapAccountRef(ct.accountId) ?? '',
              ...(isValidRecordId(ct.transactionId) ? { transactionId: String(ct.transactionId) } : {}),
              ...(typeof ct.time === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(ct.time) ? { time: ct.time } : {}),
              ...(typeof ct.paymentMethod === 'string' ? { paymentMethod: ct.paymentMethod.slice(0, 80) } : {}),
              amountPaise: Math.max(0, safeInt(ct.amountPaise, 0)),
              date: safeIsoDate(ct.date, today),
              note: String(ct.note ?? 'Contribution').slice(0, 200),
            };
          })
        : [],
      createdAt: typeof g.createdAt === 'string' && g.createdAt ? g.createdAt : nowIso,
    });
  }

  const rawRecs = Array.isArray(obj.recurringPayments) ? obj.recurringPayments : [];
  const recurringPayments: RecurringPaymentRecord[] = [];
  for (const item of rawRecs) {
    if (!item || typeof item !== 'object') continue;
    const r = item as Record<string, unknown>;
    const rawId = typeof r.id === 'string' ? r.id.trim() : '';
    if (!isValidRecordId(rawId)) continue;
    const id = rawId;
    const name = String(r.name ?? '').trim().slice(0, 120);
    const accountId = mapAccountRef(r.accountId);
    const amountPaise = safeInt(r.amountPaise, 0);
    if (!name || !accountId || amountPaise <= 0) continue;
    const prevPaise = safeInt(r.previousAmountPaise, -1);
    recurringPayments.push({
      id,
      userId: targetUserId,
      name,
      merchant: (String(r.merchant ?? name).trim() || name).slice(0, 120),
      categoryId: mapCategoryRef(r.categoryId) ?? '',
      accountId,
      amountPaise,
      previousAmountPaise: prevPaise >= 0 ? prevPaise : undefined,
      frequency: VALID_FREQUENCIES.has(r.frequency as RecurringPaymentRecord['frequency'])
        ? (r.frequency as RecurringPaymentRecord['frequency'])
        : 'MONTHLY',
      nextDueDate: safeIsoDate(r.nextDueDate, today),
      isEssential: Boolean(r.isEssential),
      active: r.active !== false,
      lastPaidDate:
        typeof r.lastPaidDate === 'string' && r.lastPaidDate.trim()
          ? r.lastPaidDate.trim().slice(0, 20)
          : undefined,
      paymentMethod: (String(r.paymentMethod ?? 'UPI Mandate').trim() || 'UPI Mandate').slice(0, 80),
    });
  }

  const scenarioTypes = new Set(['MAJOR_PURCHASE', 'SALARY_CHANGE', 'JOB_GAP', 'RELOCATION', 'SAVINGS_BOOST', 'NEW_EMI', 'VACATION']);
  const rawScenarios = obj.schemaVersion === 2 && Array.isArray(obj.scenarios) ? obj.scenarios : [];
  const scenarios: ScenarioResult[] = [];
  for (const item of rawScenarios) {
    if (!item || typeof item !== 'object') continue;
    const s = item as Record<string, unknown>;
    const input = s.input as Record<string, unknown> | undefined;
    if (!isValidRecordId(s.id) || !input || !scenarioTypes.has(String(input.scenarioType))) continue;
    scenarios.push({
      id: s.id,
      userId: targetUserId,
      input: {
        name: String(input.name ?? 'Custom Scenario').slice(0, 120),
        scenarioType: input.scenarioType as ScenarioInput['scenarioType'],
        ...(typeof input.amountPaise === 'number' ? { amountPaise: safeInt(input.amountPaise) } : {}),
        ...(typeof input.monthlyDeltaPaise === 'number' ? { monthlyDeltaPaise: safeInt(input.monthlyDeltaPaise) } : {}),
        ...(typeof input.durationMonths === 'number' ? { durationMonths: safeInt(input.durationMonths) } : {}),
        ...(typeof input.salaryChangePct === 'number' && Number.isFinite(input.salaryChangePct) ? { salaryChangePct: input.salaryChangePct } : {}),
        ...(typeof input.targetDate === 'string' ? { targetDate: input.targetDate.slice(0, 20) } : {}),
        ...(mapAccountRef(input.paymentAccountId) ? { paymentAccountId: mapAccountRef(input.paymentAccountId) } : {}),
      },
      baselineMonthEndPaise: safeInt(s.baselineMonthEndPaise),
      simulatedMonthEndPaise: safeInt(s.simulatedMonthEndPaise),
      impactDeltaPaise: safeInt(s.impactDeltaPaise),
      monthsToRebuildSavings: Math.max(0, safeInt(s.monthsToRebuildSavings)),
      affordableNow: Boolean(s.affordableNow),
      recommendedPurchaseDate: String(s.recommendedPurchaseDate ?? '').slice(0, 20),
      summaryPoints: Array.isArray(s.summaryPoints) ? s.summaryPoints.map(p => String(p).slice(0, 300)).slice(0, 15) : [],
      trajectory: Array.isArray(s.trajectory) ? s.trajectory.slice(0, 36).map(p => ({
        monthLabel: String(p?.monthLabel ?? '').slice(0, 40),
        baselineBalancePaise: safeInt(p?.baselineBalancePaise),
        simulatedBalancePaise: safeInt(p?.simulatedBalancePaise),
      })) : [],
      createdAt: typeof s.createdAt === 'string' ? s.createdAt : nowIso,
    });
  }

  const collections: Array<[string, unknown[], Array<{ id: string }>]> = [
    ['accounts', rawAccounts, accounts], ['categories', rawCategories, categories],
    ['transactions', activeRaw, transactions], ['recycled transactions', recycledRaw, recycled],
    ['budgets', rawBudgets, budgets], ['goals', rawGoals, goals],
    ['recurring payments', rawRecs, recurringPayments], ['scenarios', rawScenarios, scenarios],
  ];
  for (const [name, rawRows, rows] of collections) {
    if (rows.length !== rawRows.length || new Set(rows.map(row => row.id)).size !== rows.length) {
      throw new Error(`Backup contains invalid or duplicate ${name}. No records were restored.`);
    }
  }
  if (new Set([...transactions, ...recycled].map(t => t.id)).size !== transactions.length + recycled.length) {
    throw new Error('Backup contains duplicate transaction IDs. No records were restored.');
  }
  const accountIds = new Set(accounts.map(a => a.id));
  if ([...transactions, ...recycled, ...recurringPayments].some(t => !accountIds.has(t.accountId)) ||
      [...transactions, ...recycled].some(t => t.toAccountId && !accountIds.has(t.toAccountId))) {
    throw new Error('Backup references an account that is missing from the file.');
  }

  return {
    walletExtras: obj.walletExtras === undefined ? undefined : sanitizeWalletExtras(obj.walletExtras),
    schemaVersion: obj.schemaVersion,
    exportedAt: typeof obj.exportedAt === 'string' ? obj.exportedAt : nowIso,
    user: {
      name: String(rawUser.name ?? '').trim().slice(0, 120),
      email: String(rawUser.email ?? '').trim().slice(0, 254),
      preferences: cleanPrefs,
    },
    accounts,
    categories,
    transactions,
    budgets,
    goals,
    recurringPayments,
    recycled,
    scenarios,
    loans: validateLoanBackup(obj.schemaVersion === 2 ? obj.loans : undefined, targetUserId),
  };
}

export interface BankCardCatalogEntry {
  bankName: string;
  aliases: string[];
  cards: string[];
}

export const INDIAN_BANK_CARD_CATALOG: BankCardCatalogEntry[] = [
  {
    bankName: 'SBI',
    aliases: ['sbi', 'state bank', 'state bank of india', 'sbi card', 'sbicard'],
    cards: [
      'SBI SimplyCLICK',
      'SBI SimplySAVE',
      'SBI Cashback Card',
      'SBI Card PRIME',
      'SBI Card ELITE',
      'SBI Aurum',
      'BPCL SBI Card',
      'BPCL SBI Octane',
      'IRCTC SBI Card Platinum',
      'IRCTC SBI Card Premier',
      'Air India SBI Platinum',
      'Air India SBI Signature',
      'Tata Neu Plus SBI Card',
      'Tata Neu Infinity SBI Card',
      'Paytm SBI Card',
      "Doctor's SBI Card",
      'SBI Card Unnati',
    ],
  },
  {
    bankName: 'HDFC Bank',
    aliases: ['hdfc', 'hdfc bank'],
    cards: [
      'HDFC Millennia',
      'HDFC Regalia Gold',
      'HDFC Infinia Metal',
      'HDFC Diners Club Black',
      'HDFC MoneyBack+',
      'HDFC Freedom',
      'Swiggy HDFC Bank',
      'Tata Neu Plus HDFC',
      'Tata Neu Infinity HDFC',
      'IndianOil HDFC Bank',
      'Marriott Bonvoy HDFC',
      'HDFC BizBlack',
      'HDFC Shoppers Stop',
    ],
  },
  {
    bankName: 'ICICI Bank',
    aliases: ['icici', 'icici bank'],
    cards: [
      'Amazon Pay ICICI',
      'ICICI Coral',
      'ICICI Rubyx',
      'ICICI Sapphiro',
      'ICICI Emeralde Private Metal',
      'ICICI Platinum Chip',
      'HPCL ICICI Super Saver',
      'MakeMyTrip ICICI Signature',
      'ICICI Coral RuPay',
    ],
  },
  {
    bankName: 'Axis Bank',
    aliases: ['axis', 'axis bank'],
    cards: [
      'Axis Bank ACE',
      'Flipkart Axis Bank',
      'Airtel Axis Bank',
      'Axis Bank Atlas',
      'Axis Bank Magnus',
      'Axis Bank Reserve',
      'Axis Bank Select',
      'Axis Bank Neo',
      'Axis Bank My Zone',
      'IndianOil Axis Bank',
      'Axis Bank Privilege',
    ],
  },
  {
    bankName: 'Kotak Mahindra Bank',
    aliases: ['kotak', 'kotak bank', 'kotak mahindra', 'kotak mahindra bank'],
    cards: [
      'Kotak 811 DreamDifferent',
      'Kotak League Platinum',
      'Kotak Zen Signature',
      'Kotak Mojo Platinum',
      'Kotak Royale Signature',
      'Kotak Privy League',
      'Kotak White Reserve',
      'IndianOil Kotak',
      'Myntra Kotak',
    ],
  },
  {
    bankName: 'IDFC FIRST Bank',
    aliases: ['idfc', 'idfc first', 'idfc first bank'],
    cards: [
      'IDFC FIRST Classic',
      'IDFC FIRST Millennia',
      'IDFC FIRST Select',
      'IDFC FIRST Wealth',
      'IDFC FIRST WOW',
      'IDFC FIRST Power+',
      'IDFC FIRST Swyp',
      'Club Vistara IDFC FIRST',
    ],
  },
  {
    bankName: 'IndusInd Bank',
    aliases: ['indusind', 'indusind bank'],
    cards: [
      'IndusInd Legend',
      'IndusInd Platinum Aura Edge',
      'IndusInd Tiger',
      'EazyDiner IndusInd',
      'IndusInd Pinnacle World',
      'IndusInd Pioneer Heritage',
      'IndusInd Platinum RuPay',
    ],
  },
  {
    bankName: 'American Express',
    aliases: ['amex', 'american express'],
    cards: [
      'Amex SmartEarn',
      'Amex Membership Rewards',
      'Amex Platinum Travel',
      'Amex Gold Charge',
      'Amex Platinum Reserve',
      'Amex Platinum Charge',
    ],
  },
  {
    bankName: 'RBL Bank',
    aliases: ['rbl', 'rbl bank'],
    cards: [
      'RBL ShopRite',
      'RBL World Safari',
      'RBL Play',
      'RBL Cookies',
      'IndianOil RBL XTRA',
      'RBL Bank Duet',
    ],
  },
  {
    bankName: 'YES Bank',
    aliases: ['yes', 'yes bank'],
    cards: [
      'YES Bank Prosperity Edge',
      'YES Bank Marquee',
      'YES Bank Reserv',
      'YES Bank FinBooster',
      'YES Bank PaisaSave',
    ],
  },
  {
    bankName: 'Bank of Baroda (BOBCARD)',
    aliases: ['bob', 'bobcard', 'bank of baroda'],
    cards: [
      'BOBCARD Easy',
      'BOBCARD Select',
      'BOBCARD Premier',
      'BOBCARD Eterna',
      'HPCL BOBCARD ENERGIE',
      'Snapdeal BOBCARD',
    ],
  },
  {
    bankName: 'AU Small Finance Bank',
    aliases: ['au', 'au bank', 'au small finance', 'au small finance bank'],
    cards: [
      'AU LIT',
      'AU Altura Plus',
      'AU Vetta',
      'AU Zenith+',
      'AU Ixigo Travel',
    ],
  },
  {
    bankName: 'Federal Bank',
    aliases: ['federal', 'federal bank'],
    cards: [
      'Federal Scapia',
      'Federal Celesta',
      'Federal Imperio',
      'Federal Signet',
    ],
  },
  {
    bankName: 'HSBC India',
    aliases: ['hsbc', 'hsbc india', 'hsbc bank'],
    cards: [
      'HSBC Live+',
      'HSBC Visa Platinum',
      'HSBC Premier',
      'HSBC TravelOne',
    ],
  },
  {
    bankName: 'Standard Chartered',
    aliases: ['standard chartered', 'scb', 'stanchart'],
    cards: [
      'Standard Chartered Smart',
      'Standard Chartered Rewards',
      'Standard Chartered Ultimate',
      'Standard Chartered EaseMyTrip',
    ],
  },
];

export const INDIAN_BANK_NAMES: string[] = INDIAN_BANK_CARD_CATALOG.map((b) => b.bankName);

const GENERIC_CREDIT_CARD_TYPES = [
  'Classic / Standard Credit Card',
  'Cashback & Online Shopping Card',
  'Rewards & Lifestyle Card',
  'Travel & Airport Lounge Card',
  'Fuel Co-branded Card',
  'RuPay UPI Credit Card',
  'Signature / Wealth Card',
];

export function getCreditCardTypesForBank(bankInput: string): {
  matchedBank: string | null;
  options: string[];
} {
  const normalized = bankInput.trim().toLowerCase();
  if (!normalized) {
    return {
      matchedBank: null,
      options: [...GENERIC_CREDIT_CARD_TYPES, 'Other / Custom Card'],
    };
  }

  const exact = INDIAN_BANK_CARD_CATALOG.find(
    (entry) =>
      entry.bankName.toLowerCase() === normalized ||
      entry.aliases.some((alias) => alias === normalized)
  );
  if (exact) {
    return {
      matchedBank: exact.bankName,
      options: [...exact.cards, 'Other / Custom Card'],
    };
  }

  const partial = INDIAN_BANK_CARD_CATALOG.find(
    (entry) =>
      entry.bankName.toLowerCase().includes(normalized) ||
      normalized.includes(entry.bankName.toLowerCase()) ||
      entry.aliases.some((alias) => alias.includes(normalized) || normalized.includes(alias))
  );
  if (partial) {
    return {
      matchedBank: partial.bankName,
      options: [...partial.cards, 'Other / Custom Card'],
    };
  }

  return {
    matchedBank: null,
    options: [...GENERIC_CREDIT_CARD_TYPES, 'Other / Custom Card'],
  };
}

export function inferCardNetworkFromVariant(
  bankInput: string,
  variantInput: string
): NonNullable<AccountRecord['cardNetwork']> {
  const text = `${bankInput} ${variantInput}`.toLowerCase();
  if (text.includes('amex') || text.includes('american express')) return 'Amex';
  if (text.includes('rupay') || text.includes('upi') || text.includes('simplysave')) return 'RuPay';
  if (text.includes('mastercard') || text.includes('world') || text.includes('elite')) {
    return 'Mastercard';
  }
  return 'Visa';
}

export function normalizeCardColor(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  return /^#[0-9a-fA-F]{6}$/.test(trimmed) ? trimmed.toUpperCase() : undefined;
}

export function normalizeCardMonthYear(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  const match = /^(\d{1,2})\/(\d{2})$/.exec(trimmed);
  if (!match) return undefined;
  const monthNum = Number(match[1]);
  if (monthNum < 1 || monthNum > 12) return undefined;
  return `${String(monthNum).padStart(2, '0')}/${match[2]}`;
}



