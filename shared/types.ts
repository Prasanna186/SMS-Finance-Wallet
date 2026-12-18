import type { CardNetwork } from './cardNetworks';

export type AccountType =
  | 'BANK'
  | 'SAVINGS'
  | 'CASH'
  | 'UPI'
  | 'CREDIT_CARD'
  | 'DIGITAL_WALLET'
  | 'OTHER';

export type TransactionType =
  | 'INCOME'
  | 'EXPENSE'
  | 'TRANSFER'
  | 'REFUND'
  | 'CREDIT_CARD_PAYMENT'
  | 'GOAL_FUNDING'
  | 'ADJUSTMENT';

export type CategoryKind = 'INCOME' | 'EXPENSE';

export type TimeRangePreset =
  | 'today'
  | 'week'
  | 'month'
  | 'last_month'
  | '3m'
  | '6m'
  | 'year'
  | 'custom';

export type RecurrenceFrequency =
  | 'DAILY'
  | 'WEEKLY'
  | 'MONTHLY'
  | 'QUARTERLY'
  | 'HALF_YEARLY'
  | 'YEARLY';

export type ScenarioType =
  | 'MAJOR_PURCHASE'
  | 'SALARY_CHANGE'
  | 'JOB_GAP'
  | 'RELOCATION'
  | 'SAVINGS_BOOST'
  | 'NEW_EMI'
  | 'VACATION';

export interface UserPreferences {
  country: string;
  currency: string;
  timezone: string;
  dateFormat: 'DD/MM/YYYY' | 'YYYY-MM-DD';
  theme: 'light' | 'dark' | 'system';
  monthlyIncomeTargetPaise: number;
  privacyHideBalances: boolean;
  smsDetectionConsent: boolean;
  smsAutoSaveHighConfidence: boolean;
  notifyBudgetAlerts: boolean;
  notifyUpcomingBills: boolean;
  notifyLowBalance: boolean;
}

export interface UserProfile {
  id: string;
  name: string;
  email: string;
  isDemo: boolean;
  authProvider?: 'google' | 'password';
  avatarUrl: string;
  hasCustomAvatar?: boolean;
  dateOfBirth?: string;
  createdAt: string;
  preferences: UserPreferences;
}

export interface AccountRecord {
  id: string;
  userId: string;
  name: string;
  institution: string;
  type: AccountType;
  accountMask: string; // e.g. "4821"
  openingBalancePaise: number;
  currentBalancePaise?: number; // Computed dynamically from ledger
  creditLimitPaise?: number;
  cardNetwork?: CardNetwork;
  cardVariant?: string;
  cardColor?: string;
  validFrom?: string;
  validThru?: string;
  statementDay?: number;
  dueDay?: number;
  emiDay?: number;
  emiAmountPaise?: number;
  includeInTotals: boolean;
  archived: boolean;
  createdAt: string;
}

export type CreditCardAlertKind = 'BILL_DUE' | 'EMI_DUE' | 'BILL_STATEMENT';

export interface CreditCardScheduleAlert {
  key: string;
  cardId: string;
  cardName: string;
  kind: CreditCardAlertKind;
  dayOfMonth: number;
  nextDate: string;
  daysUntil: number;
  amountPaise: number;
  severity: 'ALERT' | 'WARNING' | 'INFO';
  title: string;
  message: string;
}

export interface CategoryRecord {
  id: string;
  userId: string;
  name: string;
  kind: CategoryKind;
  color: string;
  icon: string;
  merchantKeywords: string[];
  isDefault: boolean;
}

export interface TransactionSplit {
  id: string;
  categoryId: string;
  amountPaise: number;
  note?: string;
}

export interface TransactionRecord {
  id: string;
  userId: string;
  accountId: string;
  toAccountId?: string;
  transferGroupId?: string;
  type: TransactionType;
  amountPaise: number;
  currency: string;
  date: string; // ISO YYYY-MM-DD
  time?: string; // Local transaction time, HH:mm
  categoryId?: string;
  splits?: TransactionSplit[];
  description: string;
  merchant: string;
  paymentMethod: string;
  referenceNumber?: string;
  tags: string[];
  notes: string;
  source: 'MANUAL' | 'SMS_IMPORT' | 'CSV_IMPORT' | 'RECURRING' | 'RECONCILIATION';
  isDuplicateWarning?: boolean;
  createdAt: string;
}

export interface LedgerEntry {
  id: string;
  userId: string;
  transactionId: string;
  accountId: string;
  debitPaise: number;
  creditPaise: number;
  date: string;
  entryKind: TransactionType;
  memo: string;
}

export interface BudgetCategoryLimit {
  categoryId: string;
  limitPaise: number;
}

export interface BudgetRecord {
  id: string;
  userId: string;
  name: string;
  period: 'MONTHLY' | 'WEEKLY' | 'CUSTOM';
  monthKey: string; // YYYY-MM
  totalLimitPaise: number;
  carryOverUnused: boolean;
  categoryLimits: BudgetCategoryLimit[];
  createdAt: string;
}

export interface BudgetRecommendation {
  categoryId: string;
  categoryName: string;
  threeMonthAvgPaise: number;
  recommendedLimitPaise: number;
  currentLimitPaise: number;
  explanation: string;
}

export type BudgetCategoryStatusKind = 'ON_TRACK' | 'APPROACHING_LIMIT' | 'EXCEEDED';

export interface BudgetCategoryCheckResult {
  categoryId: string;
  categoryName: string;
  monthKey: string;
  limitPaise: number;
  spentPaise: number;
  remainingPaise: number;
  overagePaise: number;
  utilizationPct: number;
  warningThresholdPct: number;
  isApproachingLimit: boolean;
  isExceeded: boolean;
  status: BudgetCategoryStatusKind;
}

export interface BudgetAdvisorCategoryContext {
  categoryId: string;
  categoryName: string;
  currentLimitInr: number;
  currentMonthSpentInr: number;
  threeMonthAvgSpentInr: number;
  monthlyHistory: Array<{ monthKey: string; spentInr: number }>;
  topMerchants: string[];
}

export interface BudgetAdvisorContextPayload {
  monthKey: string;
  monthlyIncomeTargetInr: number;
  avgMonthlyIncomeInr: number;
  currentOverallLimitInr: number;
  currentMonthExpenseInr: number;
  avgMonthlyExpenseInr: number;
  monthlyRecurringCommitmentsInr: number;
  monthlySavingsGoalsTargetInr: number;
  categories: BudgetAdvisorCategoryContext[];
}

export interface AiBudgetCategorySuggestion {
  categoryId: string;
  categoryName: string;
  currentLimitInr: number;
  recentMonthlyAvgInr: number;
  currentMonthSpentInr: number;
  suggestedLimitInr: number;
  deltaInr: number;
  rationale: string;
  priority: 'HIGH' | 'MEDIUM' | 'LOW';
}

export interface AiBudgetAdviceResult {
  overallMonthlyLimitInr: number;
  targetSavingsInr: number;
  summary: string;
  spendingInsights: string[];
  categorySuggestions: AiBudgetCategorySuggestion[];
  modelUsed: string;
  generatedAt: string;
}

export interface SavingsGoalContribution {
  id: string;
  goalId: string;
  accountId: string;
  transactionId?: string;
  amountPaise: number;
  date: string;
  time?: string;
  paymentMethod?: string;
  note: string;
}

export interface SavingsGoalRecord {
  id: string;
  userId: string;
  name: string;
  goalType:
    | 'EMERGENCY_FUND'
    | 'LAPTOP'
    | 'VACATION'
    | 'VEHICLE'
    | 'EDUCATION'
    | 'HOME'
    | 'GENERAL';
  targetAmountPaise: number;
  savedAmountPaise: number;
  targetDate: string; // YYYY-MM-DD
  contributions: SavingsGoalContribution[];
  createdAt: string;
}

export interface RecurringPaymentRecord {
  id: string;
  userId: string;
  name: string;
  merchant: string;
  categoryId: string;
  accountId: string;
  amountPaise: number;
  previousAmountPaise?: number;
  frequency: RecurrenceFrequency;
  nextDueDate: string; // YYYY-MM-DD
  isEssential: boolean;
  active: boolean;
  lastPaidDate?: string;
  paymentMethod: string;
}

export interface LoanPayment {
  id: string;
  date: string;
  dueDate: string;
  amountPaise: number;
  interestPaise: number;
  principalPaise: number;
}

export interface LoanRecord {
  id: string;
  userId: string;
  name: string;
  principalPaise: number;
  outstandingPaise: number;
  annualRatePct: number;
  emiPaise: number;
  tenureMonths: number;
  nextDueDate: string;
  payments: LoanPayment[];
  createdAt: string;
}

export interface ScenarioInput {
  name: string;
  scenarioType: ScenarioType;
  amountPaise?: number;
  monthlyDeltaPaise?: number;
  durationMonths?: number;
  targetDate?: string;
  paymentAccountId?: string;
  salaryChangePct?: number;
}

export interface ScenarioMonthPoint {
  monthLabel: string;
  baselineBalancePaise: number;
  simulatedBalancePaise: number;
}

export interface ScenarioResult {
  id: string;
  userId: string;
  input: ScenarioInput;
  baselineMonthEndPaise: number;
  simulatedMonthEndPaise: number;
  impactDeltaPaise: number;
  monthsToRebuildSavings: number;
  affordableNow: boolean;
  recommendedPurchaseDate: string;
  summaryPoints: string[];
  trajectory: ScenarioMonthPoint[];
  createdAt: string;
}

export interface FinancialInsight {
  id: string;
  title: string;
  category: 'SPENDING' | 'SUBSCRIPTIONS' | 'SAVINGS' | 'CASHFLOW' | 'BUDGET';
  severity: 'INFO' | 'WARNING' | 'CRITICAL' | 'POSITIVE';
  observation: string;
  supportingData: string;
  calculation: string;
  period: string;
  confidence: 'HIGH' | 'MEDIUM' | 'LOW';
  relatedTransactionIds: string[];
}

export interface ForecastRecurringEvent {
  id: string;
  name: string;
  amountPaise: number;
  date: string;
  frequency: RecurrenceFrequency;
  isEssential: boolean;
  kind?: 'LOAN';
  overdue?: boolean;
}

export interface ForecastPoint {
  date: string;
  label: string;
  expectedPaise: number;
  bestCasePaise: number;
  conservativePaise: number;
  baselineWithoutRecurringPaise?: number;
  recurringOutflowPaise?: number;
  recurringEvents?: ForecastRecurringEvent[];
  isActual: boolean;
}

export interface ForecastSummary {
  currentLiquidBalancePaise: number;
  expectedRemainingIncomePaise: number;
  upcomingBillsPaise: number;
  expectedDiscretionaryPaise: number;
  projectedMonthEndPaise: number;
  bestCaseMonthEndPaise: number;
  conservativeMonthEndPaise: number;
  expectedMonthlySavingsPaise: number;
  shortageWarning: string | null;
  assumptions: string[];
  series: ForecastPoint[];
}

export interface HealthScoreComponent {
  key: 'SAVINGS_RATE' | 'EMERGENCY_FUND' | 'DEBT_OBLIGATIONS' | 'CASHFLOW_STABILITY' | 'BUDGET_DISCIPLINE';
  label: string;
  weightPct: number;
  score: number; // 0-100
  weightedPoints: number;
  status: 'STRONG' | 'MODERATE' | 'NEEDS_ATTENTION';
  detail: string;
}

export interface FinancialHealthScore {
  overallScore: number;
  previousScore: number;
  delta: number;
  dataCompletenessPct: number;
  missingSignals: string[];
  components: HealthScoreComponent[];
  recommendations: string[];
  disclaimer: string;
}

export interface NotificationItem {
  id: string;
  userId: string;
  category: 'TRANSACTION' | 'BUDGET' | 'PAYMENT' | 'SAVINGS' | 'INTELLIGENCE';
  severity: 'INFO' | 'WARNING' | 'ALERT' | 'SUCCESS';
  title: string;
  message: string;
  read: boolean;
  createdAt: string;
}

export interface ParsedSmsCandidate {
  rawText: string;
  isFinancialTransaction: boolean;
  blockedReason?: string;
  direction?: 'DEBIT' | 'CREDIT';
  amountPaise?: number;
  date?: string;
  merchant?: string;
  accountMask?: string;
  matchedAccountId?: string;
  suggestedCategoryId?: string;
  referenceNumber?: string;
  isPotentialDuplicate: boolean;
  duplicateReason?: string;
  confidence: 'HIGH' | 'MEDIUM' | 'LOW';
}

export interface CsvImportCandidate {
  rowIndex: number;
  date: string;
  description: string;
  merchant: string;
  type: 'INCOME' | 'EXPENSE';
  amountPaise: number;
  referenceNumber?: string;
  suggestedCategoryId: string;
  isPotentialDuplicate: boolean;
  duplicateReason?: string;
  selected: boolean;
}

export interface ImportBatchRecord {
  id: string;
  userId: string;
  source: 'SMS' | 'CSV';
  fileName?: string;
  totalParsed: number;
  importedCount: number;
  duplicatesSkipped: number;
  createdAt: string;
}

export interface DashboardResponse {
  range: TimeRangePreset;
  startDate: string;
  endDate: string;
  totalTrackedAssetsPaise: number;
  creditCardOutstandingPaise: number;
  netWorthPaise: number;
  periodIncomePaise: number;
  periodExpensePaise: number;
  netCashFlowPaise: number;
  prevPeriodIncomePaise: number;
  prevPeriodExpensePaise: number;
  accounts: AccountRecord[];
  spendingByCategory: Array<{
    categoryId: string;
    categoryName: string;
    color: string;
    amountPaise: number;
    sharePct: number;
  }>;
  monthlySeries: Array<{
    monthKey: string;
    label: string;
    incomePaise: number;
    expensePaise: number;
    savingsPaise: number;
  }>;
  budgetUtilization: {
    totalLimitPaise: number;
    totalSpentPaise: number;
    utilizationPct: number;
    categoryBreakdown: Array<{
      categoryId: string;
      categoryName: string;
      color: string;
      limitPaise: number;
      spentPaise: number;
      remainingPaise: number;
    }>;
  };
  upcomingBills: RecurringPaymentRecord[];
  recentTransactions: TransactionRecord[];
  goals: SavingsGoalRecord[];
  insights: FinancialInsight[];
  forecast: ForecastSummary;
  healthScore: FinancialHealthScore;
}

export interface AnalyticsResponse {
  startDate: string;
  endDate: string;
  incomeTotalPaise: number;
  expenseTotalPaise: number;
  savingsTotalPaise: number;
  savingsRatePct: number;
  salaryIncomePaise: number;
  additionalIncomePaise: number;
  categoryBreakdown: Array<{
    categoryId: string;
    name: string;
    color: string;
    amountPaise: number;
    txCount: number;
    pctOfExpense: number;
  }>;
  topMerchants: Array<{
    merchant: string;
    amountPaise: number;
    txCount: number;
  }>;
  monthlyTrends: Array<{
    monthKey: string;
    label: string;
    incomePaise: number;
    expensePaise: number;
    savingsPaise: number;
    savingsRatePct: number;
  }>;
  dailySpending: Array<{
    date: string;
    amountPaise: number;
  }>;
  behavioral: {
    weekdayExpensePaise: number;
    weekendExpensePaise: number;
    smallPurchaseCount: number;
    smallPurchaseTotalPaise: number;
    highestSpendDay: { date: string; amountPaise: number } | null;
    avgDailySpendPaise: number;
  };
}

export interface WorkspaceBackupBundle {
  walletExtras?: import('./walletExtras.ts').WalletExtras;
  schemaVersion: 1 | 2;
  exportedAt: string;
  user: {
    name: string;
    email: string;
    preferences: UserPreferences;
  };
  accounts: AccountRecord[];
  categories: CategoryRecord[];
  transactions: TransactionRecord[];
  budgets: BudgetRecord[];
  goals: SavingsGoalRecord[];
  recurringPayments: RecurringPaymentRecord[];
  recycled?: TransactionRecord[];
  scenarios?: ScenarioResult[];
  loans?: LoanRecord[];
}

export interface WorkspaceRestoreSummary {
  restoredAccounts: number;
  restoredCategories: number;
  restoredTransactions: number;
  restoredBudgets: number;
  restoredGoals: number;
  restoredRecurring: number;
  restoredRecycled?: number;
  restoredScenarios?: number;
  restoredLoans?: number;
  restoredSharedExpenses?: number;
  totalRestored: number;
  preferencesRestored: boolean;
  message: string;
}

