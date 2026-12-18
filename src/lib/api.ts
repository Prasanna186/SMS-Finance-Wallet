import { apiUrl } from './apiUrl';
import type { LoanDetails } from '../../shared/loans.ts';
import type {
  AccountRecord,
  AiBudgetAdviceResult,
  AnalyticsResponse,
  BudgetRecommendation,
  BudgetRecord,
  CategoryRecord,
  CsvImportCandidate,
  DashboardResponse,
  FinancialHealthScore,
  FinancialInsight,
  ForecastSummary,
  ImportBatchRecord,
  LoanRecord,
  NotificationItem,
  ParsedSmsCandidate,
  RecurringPaymentRecord,
  SavingsGoalRecord,
  ScenarioInput,
  ScenarioResult,
  TimeRangePreset,
  TransactionRecord,
  TransactionType,
  UserPreferences,
  UserProfile,
  WorkspaceBackupBundle,
  WorkspaceRestoreSummary,
} from '../../shared/types.ts';
import { auth, deleteFirebaseLogin, reauthenticateForDeletion, setAccountDeletionInProgress, type DeletionProvider } from './firebase.ts';
import {
  clearFirestoreCache,
  firestoreDb,
  registerLegacyTokenGetter,
  subscribeToUserWorkspace,
  type WorkspaceSyncStatus,
} from './firestoreDb.ts';

let authToken: string | null = null;

export function setAuthToken(token: string | null): void {
  authToken = token;
}

export function getAuthToken(): string | null {
  return authToken;
}

registerLegacyTokenGetter(() => authToken);

export function isFirestoreSession(): boolean {
  return Boolean(auth.currentUser && auth.currentUser.emailVerified);
}

let pendingGoogleLogin: {
  idToken: string;
  promise: Promise<{ token: string; user: UserProfile }>;
} | null = null;

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const headers: Record<string, string> = {
    'X-Requested-With': 'SMSFinanceWallet',
    ...(options.headers as Record<string, string> | undefined),
  };
  if (options.body && !headers['Content-Type']) {
    headers['Content-Type'] = 'application/json';
  }
  if (authToken && !headers.Authorization) {
    headers.Authorization = `Bearer ${authToken}`;
  }

  const res = await fetch(apiUrl(path), {
    ...options,
    credentials: 'same-origin',
    headers,
  });
  if (!res.ok) {
    let errMsg = `Request failed (${res.status})`;
    try {
      const body = (await res.json()) as { error?: string };
      if (body.error) errMsg = body.error;
    } catch {
      // keep status error
    }
    throw new Error(errMsg);
  }
  return (await res.json()) as T;
}

export const api = {
  verifyCloudData: () => isFirestoreSession()
    ? firestoreDb.verifyCloudData()
    : Promise.reject(new Error('Sign in to your Firebase account to verify cloud data.')),
  getLoans: () => isFirestoreSession()
    ? firestoreDb.getLoans()
    : request<LoanRecord[]>('/api/v1/loans'),
  createLoan: (details: LoanDetails) => isFirestoreSession()
    ? firestoreDb.createLoan(details)
    : request<LoanRecord>('/api/v1/loans', { method: 'POST', body: JSON.stringify(details) }),
  changeLoan: (id: string, action: 'edit' | 'pay' | 'undo', data?: LoanDetails | { amountPaise: number; date: string }) => isFirestoreSession()
    ? firestoreDb.changeLoan(id, action, data)
    : request<LoanRecord>('/api/v1/loans/' + encodeURIComponent(id), { method: 'PATCH', body: JSON.stringify({ action, data }) }),
  deleteLoan: (id: string) => isFirestoreSession()
    ? firestoreDb.deleteLoan(id)
    : request<{ deleted: boolean }>('/api/v1/loans/' + encodeURIComponent(id), { method: 'DELETE' }).then(() => {}),
  register: (payload: { name: string; email: string; password: string; monthlyIncomeInr?: number }) => {
    clearFirestoreCache();
    return request<{ token: string; user: UserProfile }>('/api/v1/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  login: (payload: { email: string; password: string }) => {
    clearFirestoreCache();
    return request<{ token: string; user: UserProfile }>('/api/v1/auth/login', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  loginDemo: () => {
    clearFirestoreCache();
    return request<{ token: string; user: UserProfile }>('/api/v1/auth/demo', {
      method: 'POST',
    });
  },

  loginWithGoogle: async (idToken: string): Promise<{ token: string; user: UserProfile }> => {
    if (pendingGoogleLogin && pendingGoogleLogin.idToken === idToken) {
      return pendingGoogleLogin.promise;
    }

    const promise = (async () => {
      clearFirestoreCache();
      if (isFirestoreSession()) {
        const { user } = await firestoreDb.getMe();
        return { token: '', user };
      }
      let token = '';
      try {
        const res = await request<{ token: string; user: UserProfile }>('/api/v1/auth/google', {
          method: 'POST',
          body: JSON.stringify({ idToken }),
        });
        token = res.token;
        setAuthToken(token);
        if (!isFirestoreSession()) {
          return res;
        }
      } catch (err) {
        if (!isFirestoreSession()) {
          throw err;
        }
      }
      const { user } = await firestoreDb.getMe();
      return { token, user };
    })();

    pendingGoogleLogin = { idToken, promise };
    try {
      return await promise;
    } finally {
      if (pendingGoogleLogin?.idToken === idToken) {
        pendingGoogleLogin = null;
      }
    }
  },

  logout: async () => {
    clearFirestoreCache();
    return request<{ ok: boolean }>('/api/v1/auth/logout', { method: 'POST' });
  },

  getMe: () =>
    isFirestoreSession()
      ? firestoreDb.getMe()
      : request<{ user: UserProfile }>('/api/v1/users/me'),

  setProfilePhoto: (photo: string | null) => {
    if (!isFirestoreSession()) throw new Error('Sign in with a verified account to update your photo.');
    return firestoreDb.setProfilePhoto(photo);
  },

  updateMe: (payload: { name?: string; dateOfBirth?: string; preferences?: Partial<UserPreferences> }) =>
    isFirestoreSession()
      ? firestoreDb.updateMe(payload)
      : request<{ user: UserProfile }>('/api/v1/users/me', {
          method: 'PUT',
          body: JSON.stringify(payload),
        }),

  deleteAccount: async (provider: DeletionProvider, password?: string) => {
    if (isFirestoreSession()) {
      const user = await reauthenticateForDeletion(provider, password);
      setAccountDeletionInProgress(true);
      try {
      // Google sign-in may also have created a legacy server account.
      if (authToken) {
        const firebaseIdToken = await user.getIdToken(true);
        await request<{ deleted: boolean }>('/api/v1/users/me', { method: 'DELETE', body: JSON.stringify({ firebaseIdToken }) });
      }
      await firestoreDb.deleteAccount();
      await deleteFirebaseLogin(user);
      return { deleted: true };
      } finally { setAccountDeletionInProgress(false); }
    }
    return request<{ deleted: boolean }>('/api/v1/users/me', { method: 'DELETE', body: JSON.stringify({ password }) });
  },

  getDashboard: (range: TimeRangePreset, start?: string, end?: string) => {
    if (isFirestoreSession()) {
      return firestoreDb.getDashboard(range, start, end);
    }
    const params = new URLSearchParams({ range });
    if (start) params.set('start', start);
    if (end) params.set('end', end);
    return request<DashboardResponse>(`/api/v1/dashboard?${params.toString()}`);
  },

  getAccounts: () =>
    isFirestoreSession()
      ? firestoreDb.getAccounts()
      : request<{ accounts: AccountRecord[] }>('/api/v1/accounts'),

  createAccount: (payload: {
    name: string;
    institution: string;
    type: AccountRecord['type'];
    accountMask: string;
    openingBalanceInr: number;
    creditLimitInr?: number;
    cardNetwork?: AccountRecord['cardNetwork'];
    cardVariant?: string;
    cardColor?: string;
    validFrom?: string;
    validThru?: string;
    statementDay?: number;
    dueDay?: number;
    emiDay?: number;
    emiAmountInr?: number;
    includeInTotals: boolean;
  }) =>
    isFirestoreSession()
      ? firestoreDb.createAccount(payload)
      : request<{ account: AccountRecord }>('/api/v1/accounts', {
          method: 'POST',
          body: JSON.stringify(payload),
        }),

  updateAccount: (
    id: string,
    payload: Partial<{
      name: string;
      institution: string;
      includeInTotals: boolean;
      accountMask: string;
      creditLimitInr: number;
      cardNetwork: AccountRecord['cardNetwork'];
      cardVariant: string | null;
      cardColor: string | null;
      validFrom: string | null;
      validThru: string | null;
      statementDay: number;
      dueDay: number;
      emiDay: number | null;
      emiAmountInr: number | null;
    }>
  ) =>
    isFirestoreSession()
      ? firestoreDb.updateAccount(id, payload)
      : request<{ account: AccountRecord }>(`/api/v1/accounts/${id}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        }),

  deleteAccountById: (id: string) =>
    isFirestoreSession()
      ? firestoreDb.deleteAccountById(id)
      : request<{ archived: boolean }>(`/api/v1/accounts/${id}`, { method: 'DELETE' }),

  getArchivedAccounts: () =>
    isFirestoreSession()
      ? firestoreDb.getArchivedAccounts()
      : request<{ accounts: AccountRecord[] }>('/api/v1/accounts/archived'),

  restoreAccountById: (id: string) =>
    isFirestoreSession()
      ? firestoreDb.restoreAccountById(id)
      : request<{ restored: boolean }>(`/api/v1/accounts/${id}/restore`, { method: 'POST' }),

  reconcileAccount: (id: string, statementBalanceInr: number) =>
    isFirestoreSession()
      ? firestoreDb.reconcileAccount(id, statementBalanceInr)
      : request<{ reconciled: boolean; adjustmentPaise: number }>(
          `/api/v1/accounts/${id}/reconcile`,
          {
            method: 'POST',
            body: JSON.stringify({ statementBalanceInr }),
          }
        ),

  createTransfer: (payload: {
    fromAccountId: string;
    toAccountId: string;
    amountInr: number;
    date: string;
    time?: string;
    description: string;
    isCreditCardPayment?: boolean;
    isSelfTransaction?: boolean;
  }) =>
    isFirestoreSession()
      ? firestoreDb.createTransfer(payload)
      : request<{ transaction: TransactionRecord; accounts: AccountRecord[] }>(
          '/api/v1/transfers',
          {
            method: 'POST',
            body: JSON.stringify(payload),
          }
        ),

  getTransactions: (
    filters: {
      search?: string;
      accountId?: string;
      categoryId?: string;
      type?: string;
      startDate?: string;
      endDate?: string;
    } = {}
  ) => {
    if (isFirestoreSession()) {
      return firestoreDb.getTransactions(filters);
    }
    const params = new URLSearchParams();
    Object.entries(filters).forEach(([k, v]) => {
      if (v) params.set(k, v);
    });
    return request<{ transactions: TransactionRecord[] }>(
      `/api/v1/transactions?${params.toString()}`
    );
  },

  createTransaction: (payload: {
    type: TransactionRecord['type'];
    amountInr: number;
    date: string;
    time?: string;
    accountId: string;
    categoryId?: string;
    merchant: string;
    description: string;
    paymentMethod: string;
    referenceNumber?: string;
    tags?: string[];
    notes?: string;
    splits?: Array<{ categoryId: string; amountInr: number; note?: string }>;
  }) =>
    isFirestoreSession()
      ? firestoreDb.createTransaction(payload)
      : request<{ transaction: TransactionRecord; duplicateWarning: string | null }>(
          '/api/v1/transactions',
          {
            method: 'POST',
            body: JSON.stringify(payload),
          }
        ),

  updateTransaction: (
    id: string,
    payload: Partial<{
      accountId: string;
      toAccountId: string;
      amountInr: number;
      date: string;
      time: string;
      merchant: string;
      description: string;
      categoryId: string;
      paymentMethod: string;
      notes: string;
      tags: string[];
      splits: Array<{ categoryId: string; amountInr: number; note?: string }> | null;
    }>
  ) =>
    isFirestoreSession()
      ? firestoreDb.updateTransaction(id, payload)
      : request<{ transaction: TransactionRecord }>(`/api/v1/transactions/${id}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        }),

  recycled: () => isFirestoreSession() ? firestoreDb.recycled() : request<TransactionRecord[]>('/api/v1/recycled'),
  manageRecycled: (id: string, action: 'restore' | 'purge') => isFirestoreSession()
    ? firestoreDb.manageRecycled(id, action)
    : request('/api/v1/recycled/' + encodeURIComponent(id), { method: 'POST', body: JSON.stringify({ action }) }),

  deleteTransaction: (id: string) =>
    isFirestoreSession()
      ? firestoreDb.deleteTransaction(id)
      : request<{ deleted: boolean }>(`/api/v1/transactions/${id}`, { method: 'DELETE' }),

  getCategories: () =>
    isFirestoreSession()
      ? firestoreDb.getCategories()
      : request<{ categories: CategoryRecord[] }>('/api/v1/categories'),

  updateCategoryKeywords: (id: string, keywords: string[]) =>
    isFirestoreSession()
      ? firestoreDb.updateCategoryKeywords(id, keywords)
      : request<{ category: CategoryRecord }>(`/api/v1/categories/${encodeURIComponent(id)}/keywords`, {
          method: 'PATCH', body: JSON.stringify({ keywords }),
        }),

  createCategory: (payload: {
    name: string;
    kind: 'INCOME' | 'EXPENSE';
    color: string;
    merchantKeywords: string[];
  }) =>
    isFirestoreSession()
      ? firestoreDb.createCategory(payload)
      : request<{ category: CategoryRecord }>('/api/v1/categories', {
          method: 'POST',
          body: JSON.stringify(payload),
        }),

  parseSms: (rawText: string) =>
    isFirestoreSession()
      ? firestoreDb.parseSms(rawText)
      : request<{ candidates: ParsedSmsCandidate[] }>('/api/v1/imports/sms/parse', {
          method: 'POST',
          body: JSON.stringify({ rawText }),
        }),

  parseCsv: (csvText: string, accountId: string) =>
    isFirestoreSession()
      ? firestoreDb.parseCsv(csvText, accountId)
      : request<{ rows: CsvImportCandidate[] }>('/api/v1/imports/csv/parse', {
          method: 'POST',
          body: JSON.stringify({ csvText, accountId }),
        }),

  commitImport: (payload: {
    source: 'SMS' | 'CSV';
    fileName?: string;
    records: Array<{
      accountId: string;
      type: 'INCOME' | 'EXPENSE';
      amountPaise: number;
      date: string;
      merchant: string;
      description: string;
      categoryId?: string;
      referenceNumber?: string;
      forceImport?: boolean;
    }>;
  }) =>
    isFirestoreSession()
      ? firestoreDb.commitImport(payload)
      : request<{ importedCount: number; duplicatesSkipped: number }>('/api/v1/imports', {
          method: 'POST',
          body: JSON.stringify(payload),
        }),

  getImportBatches: () =>
    isFirestoreSession()
      ? firestoreDb.getImportBatches()
      : request<{ batches: ImportBatchRecord[] }>('/api/v1/imports'),

  getBudgets: () =>
    isFirestoreSession()
      ? firestoreDb.getBudgets()
      : request<{ budgets: BudgetRecord[]; recommendations: BudgetRecommendation[] }>(
          '/api/v1/budgets'
        ),

  saveBudget: (payload: {
    name: string;
    monthKey: string;
    totalLimitInr: number;
    carryOverUnused: boolean;
    categoryLimits: Array<{ categoryId: string; limitInr: number }>;
  }) =>
    isFirestoreSession()
      ? firestoreDb.saveBudget(payload)
      : request<{ budget: BudgetRecord }>('/api/v1/budgets', {
          method: 'POST',
          body: JSON.stringify(payload),
        }),

  deleteBudget: (id: string) => isFirestoreSession()
    ? firestoreDb.deleteBudget(id)
    : request<{ deleted: boolean }>(`/api/v1/budgets/${encodeURIComponent(id)}`, { method: 'DELETE' }),

  adviseMonthlyBudget: async (options?: {
    goalStyle?: 'BALANCED' | 'SAVE_MORE' | 'TRIM_EXTRAS';
    customFocus?: string;
  }) => {
    if (isFirestoreSession()) {
      const advisorContext = await firestoreDb.getBudgetAdvisorContext();
      const token = authToken || (await auth.currentUser!.getIdToken());
      return request<AiBudgetAdviceResult>('/api/v1/budgets/ai-advisor', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          advisorContext,
          goalStyle: options?.goalStyle ?? 'BALANCED',
          customFocus: options?.customFocus ?? '',
        }),
      });
    }
    return request<AiBudgetAdviceResult>('/api/v1/budgets/ai-advisor', {
      method: 'POST',
      body: JSON.stringify({
        goalStyle: options?.goalStyle ?? 'BALANCED',
        customFocus: options?.customFocus ?? '',
      }),
    });
  },

  getAnalytics: (range: TimeRangePreset = '3m', start?: string, end?: string) => {
    if (isFirestoreSession()) {
      return firestoreDb.getAnalytics(range, start, end);
    }
    const params = new URLSearchParams({ range });
    if (start) params.set('start', start);
    if (end) params.set('end', end);
    return request<AnalyticsResponse>(`/api/v1/analytics/summary?${params.toString()}`);
  },

  getInsights: () =>
    isFirestoreSession()
      ? firestoreDb.getInsights()
      : request<{ insights: FinancialInsight[] }>('/api/v1/insights'),

  askAssistant: async (question: string) => {
    if (isFirestoreSession()) {
      const financialContext = await firestoreDb.getAssistantContext();
      const token = authToken || (await auth.currentUser!.getIdToken());
      return request<{ answer: string; groundedFacts: string[]; modelUsed: string }>(
        '/api/v1/assistant/query',
        {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}` },
          body: JSON.stringify({ question, financialContext }),
        }
      );
    }
    return request<{ answer: string; groundedFacts: string[]; modelUsed: string }>(
      '/api/v1/assistant/query',
      {
        method: 'POST',
        body: JSON.stringify({ question }),
      }
    );
  },

  suggestTransactionCategory: async (payload: {
    description: string;
    merchant?: string;
    txType: TransactionType;
    amountInr?: number;
    categories: Array<{
      id: string;
      name: string;
      kind: 'INCOME' | 'EXPENSE';
      merchantKeywords: string[];
    }>;
  }) => {
    if (isFirestoreSession()) {
      const token = authToken || (await auth.currentUser!.getIdToken());
      return request<{
        categoryId: string;
        categoryName: string;
        confidence: 'HIGH' | 'MEDIUM' | 'LOW';
        reasoning: string;
        modelUsed: string;
      }>('/api/v1/transactions/categorize', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify(payload),
      });
    }
    return request<{
      categoryId: string;
      categoryName: string;
      confidence: 'HIGH' | 'MEDIUM' | 'LOW';
      reasoning: string;
      modelUsed: string;
    }>('/api/v1/transactions/categorize', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  getForecast: () =>
    isFirestoreSession()
      ? firestoreDb.getForecast()
      : request<{ forecast: ForecastSummary }>('/api/v1/forecast'),

  getScenarios: () =>
    isFirestoreSession()
      ? firestoreDb.getScenarios()
      : request<{ scenarios: ScenarioResult[] }>('/api/v1/scenarios'),

  runScenario: (payload: {
    name: string;
    scenarioType: ScenarioInput['scenarioType'];
    amountInr?: number;
    monthlyDeltaInr?: number;
    durationMonths?: number;
    salaryChangePct?: number;
    save?: boolean;
  }) =>
    isFirestoreSession()
      ? firestoreDb.runScenario(payload)
      : request<{ scenario: ScenarioResult }>('/api/v1/scenarios', {
          method: 'POST',
          body: JSON.stringify(payload),
        }),

  deleteScenario: (id: string) =>
    isFirestoreSession()
      ? firestoreDb.deleteScenario(id)
      : request<{ deleted: boolean }>(`/api/v1/scenarios/${id}`, { method: 'DELETE' }),

  getGoals: () =>
    isFirestoreSession()
      ? firestoreDb.getGoals()
      : request<{ goals: SavingsGoalRecord[] }>('/api/v1/goals'),

  createGoal: (payload: {
    name: string;
    goalType: SavingsGoalRecord['goalType'];
    targetAmountInr: number;
    savedAmountInr: number;
    targetDate: string;
  }) =>
    isFirestoreSession()
      ? firestoreDb.createGoal(payload)
      : request<{ goal: SavingsGoalRecord }>('/api/v1/goals', {
          method: 'POST',
          body: JSON.stringify(payload),
        }),

  updateGoal: (id: string, payload: Parameters<typeof firestoreDb.createGoal>[0]) =>
    isFirestoreSession() ? firestoreDb.updateGoal(id, payload)
      : request<{ goal: SavingsGoalRecord }>(`/api/v1/goals/${id}`, { method: 'PATCH', body: JSON.stringify(payload) }),

  contributeGoal: (id: string, payload: { amountInr: number; accountId: string; note: string; date?: string; time?: string; paymentMethod?: string }) =>
    isFirestoreSession()
      ? firestoreDb.contributeGoal(id, payload)
      : request<{ goal: SavingsGoalRecord }>(`/api/v1/goals/${id}/contribute`, {
          method: 'POST',
          body: JSON.stringify(payload),
        }),

  undoGoalFunding: (id: string, contributionId: string) =>
    isFirestoreSession() ? firestoreDb.undoGoalFunding(id, contributionId)
      : request<{ goal: SavingsGoalRecord }>(`/api/v1/goals/${id}/contributions/${contributionId}`, { method: 'DELETE' }),

  linkLegacyGoalFunding: (id: string, contributionId: string, accountId: string) =>
    isFirestoreSession() ? firestoreDb.linkLegacyGoalFunding(id, contributionId, accountId)
      : request<{ goal: SavingsGoalRecord }>(`/api/v1/goals/${id}/contributions/${contributionId}/debit`, {
          method: 'POST', body: JSON.stringify({ accountId }),
        }),

  deleteGoal: (id: string) =>
    isFirestoreSession()
      ? firestoreDb.deleteGoal(id)
      : request<{ deleted: boolean }>(`/api/v1/goals/${id}`, { method: 'DELETE' }),

  getRecurring: () =>
    isFirestoreSession()
      ? firestoreDb.getRecurring()
      : request<{ recurringPayments: RecurringPaymentRecord[] }>('/api/v1/recurring'),

  createRecurring: (payload: {
    name: string;
    merchant: string;
    categoryId: string;
    accountId: string;
    amountInr: number;
    frequency: RecurringPaymentRecord['frequency'];
    nextDueDate: string;
    isEssential: boolean;
    paymentMethod: string;
  }) =>
    isFirestoreSession()
      ? firestoreDb.createRecurring(payload)
      : request<{ recurringPayment: RecurringPaymentRecord }>('/api/v1/recurring', {
          method: 'POST',
          body: JSON.stringify(payload),
        }),

  toggleRecurring: (id: string) =>
    isFirestoreSession()
      ? firestoreDb.toggleRecurring(id)
      : request<{ recurringPayment: RecurringPaymentRecord }>(`/api/v1/recurring/${id}/toggle`, {
          method: 'POST',
        }),

  payRecurringNow: (id: string) =>
    isFirestoreSession()
      ? firestoreDb.payRecurringNow(id)
      : request<{ transaction: TransactionRecord; recurringPayment: RecurringPaymentRecord }>(
          `/api/v1/recurring/${id}/pay`,
          { method: 'POST' }
        ),

  getHealthScore: () =>
    isFirestoreSession()
      ? firestoreDb.getHealthScore()
      : request<{ healthScore: FinancialHealthScore }>('/api/v1/health-score'),

  getNotifications: () =>
    isFirestoreSession()
      ? firestoreDb.getNotifications()
      : request<{ notifications: NotificationItem[] }>('/api/v1/notifications'),

  markNotificationsRead: () =>
    isFirestoreSession()
      ? firestoreDb.markNotificationsRead()
      : request<{ ok: boolean }>('/api/v1/notifications/read-all', { method: 'POST' }),

  downloadCsvReport: async (
    filters: { startDate?: string; endDate?: string; accountId?: string } = {}
  ) => {
    if (isFirestoreSession()) {
      return firestoreDb.downloadCsvReport(filters);
    }
    const params = new URLSearchParams();
    if (filters.startDate) params.set('startDate', filters.startDate);
    if (filters.endDate) params.set('endDate', filters.endDate);
    if (filters.accountId) params.set('accountId', filters.accountId);
    const res = await fetch(apiUrl(`/api/v1/reports/export?${params.toString()}`), {
      credentials: 'same-origin',
      headers: authToken ? { Authorization: `Bearer ${authToken}` } : {},
    });
    if (!res.ok) throw new Error('Failed to export CSV report.');
    return res.text();
  },

  loadDemoData: () =>
    isFirestoreSession()
      ? firestoreDb.loadDemoData()
      : request<{ seeded: boolean; user: UserProfile; message: string }>('/api/v1/demo/seed', {
          method: 'POST',
        }),

  clearDemoData: () =>
    isFirestoreSession()
      ? firestoreDb.clearDemoData()
      : request<{ cleared: boolean; user: UserProfile; message: string }>('/api/v1/demo/seed', {
          method: 'DELETE',
        }),

  exportBackup: () =>
    isFirestoreSession()
      ? firestoreDb.exportBackup()
      : request<WorkspaceBackupBundle>('/api/v1/backup/export'),

  restoreBackup: (bundle: unknown, restorePreferences = false) =>
    isFirestoreSession()
      ? firestoreDb.restoreBackup(bundle, restorePreferences)
      : request<WorkspaceRestoreSummary>(`/api/v1/backup/restore?preferences=${restorePreferences ? '1' : '0'}`, {
          method: 'POST',
          body: JSON.stringify(bundle),
        }),

  refreshCloudCache: () => {
    clearFirestoreCache();
  },

  subscribeRealtimeSync: (onRemoteChange: () => void, onStatus?: (status: WorkspaceSyncStatus) => void, onLoansChanged?: () => void) =>
    isFirestoreSession() ? subscribeToUserWorkspace(onRemoteChange, onStatus, onLoansChanged) : () => {},
};
