import { readWalletExtras, restoreWalletExtras } from './walletExtras';
import { validTransactionTime } from '../../shared/transactionTime';
import { nextRecurringDate } from '../../shared/recurring.ts';
import { isProfilePhoto } from '../../shared/profilePhoto';
import { getWorkspaceSyncStatus, shouldRefreshLoanSnapshot, type CollectionSyncState, type WorkspaceSyncStatus } from '../../shared/workspaceSync';
export type { WorkspaceSyncStatus } from '../../shared/workspaceSync';
import { goalContributionDetails, goalError, goalFundingTransaction, linkLegacyGoalFunding, recordSavings, removeGoalFunding, updatedGoalDetails } from '../../shared/savings.ts';
import { recordLoanInstallment, undoLoanInstallment, validateLoanBackup, validateLoanDetails, type LoanDetails } from '../../shared/loans.ts';
import { validDateOfBirth } from '../../shared/profileDetails';
import { walletDate } from '../../shared/financeEngine.ts';
import { apiUrl } from './apiUrl';
import {
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  getDocsFromServer,
  onSnapshot,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  waitForPendingWrites,
  writeBatch,
  type Timestamp,
  type Unsubscribe,
  type WriteBatch,
} from 'firebase/firestore';
import type {
  AccountRecord,
  AnalyticsResponse,
  BudgetAdvisorContextPayload,
  BudgetCategoryLimit,
  BudgetRecommendation,
  BudgetRecord,
  CategoryRecord,
  CsvImportCandidate,
  DashboardResponse,
  FinancialHealthScore,
  FinancialInsight,
  ForecastSummary,
  ImportBatchRecord,
  LedgerEntry,
  LoanRecord,
  NotificationItem,
  ParsedSmsCandidate,
  RecurringPaymentRecord,
  SavingsGoalRecord,
  ScenarioInput,
  ScenarioResult,
  TimeRangePreset,
  TransactionRecord,
  UserPreferences,
  UserProfile,
  WorkspaceBackupBundle,
  WorkspaceRestoreSummary,
} from '../../shared/types.ts';
import {
  buildAnalytics,
  buildAssistantContextPayload,
  buildBudgetAdvisorContextPayload,
  buildBudgetRecommendations,
  buildDashboard,
  buildDemoDatasetForUser,
  buildExplainableInsights,
  buildForecast,
  buildHealthScore,
  buildLedgerForTransaction,
  buildTransactionsCsv,
  computeAccountBalances,
  createDefaultCategoriesForUser,
  defaultPreferences,
  DEMO_ID_PREFIX,
  detectDuplicateTransaction,
  evaluateBudgetLimitNotifications,
  evaluateCreditCardDueNotifications,
  formatInr,
  generateId,
  normalizeCardColor,
  normalizeCardMonthYear,
  parseCsvStatement,
  parseSmsMessages,
  runSimulation,
  sanitizeWorkspaceBackupBundle,
  suggestCategoryForText,
  type AssistantGroundedContext,
  type WalletDataStore,
} from '../../shared/financeEngine.ts';
import {
  OperationType,
  auth,
  db,
  deleteUserFromFirestore,
  getUserProfileFromFirestore,
  handleFirestoreError,
  isAccountDeletionInProgress,
  syncUserLoginToFirestore,
  syncUserPreferencesToFirestore,
} from './firebase.ts';

function sanitizeUid(uid: string): string {
  return uid.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
}

function toPaise(val: unknown): number {
  const num = Number(val);
  if (!Number.isFinite(num)) return 0;
  return Math.round(num * 100);
}

function isoDate(val: unknown, fallback = new Date().toISOString().slice(0, 10)): string {
  const s = typeof val === 'string' ? val.trim().slice(0, 10) : '';
  return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : fallback;
}

function tsToIso(val: unknown): string {
  if (typeof val === 'string' && val) return val;
  const ts = val as Timestamp | undefined;
  if (ts && typeof ts.toDate === 'function') {
    return ts.toDate().toISOString();
  }
  return new Date().toISOString();
}

function requireUid(): string {
  if (isAccountDeletionInProgress()) throw new Error('Account deletion is in progress.');
  const fbUser = auth.currentUser;
  if (!fbUser || !fbUser.emailVerified) {
    throw new Error('Verified sign-in session is required.');
  }
  return sanitizeUid(fbUser.uid);
}

// --- Serializers matching firestore.rules ---

function toAccountDoc(acc: AccountRecord, isCreate: boolean): Record<string, unknown> {
  const docData: Record<string, unknown> = {
    id: acc.id,
    userId: acc.userId,
    name: acc.name.trim().slice(0, 120) || 'Account',
    institution: acc.institution.trim().slice(0, 120) || 'Bank / Wallet',
    type: acc.type,
    accountMask: (acc.accountMask || '0000').trim().slice(0, 8),
    openingBalancePaise: Math.round(acc.openingBalancePaise),
    includeInTotals: Boolean(acc.includeInTotals),
    archived: Boolean(acc.archived),
    updatedAt: serverTimestamp(),
  };
  if (isCreate) {
    docData.createdAt = serverTimestamp();
  }
  if (typeof acc.creditLimitPaise === 'number' && Number.isFinite(acc.creditLimitPaise) && acc.creditLimitPaise >= 0) {
    docData.creditLimitPaise = Math.round(acc.creditLimitPaise);
  }
  if (acc.cardNetwork) {
    docData.cardNetwork = acc.cardNetwork;
  }
  if (acc.cardVariant && acc.cardVariant.trim()) {
    docData.cardVariant = acc.cardVariant.trim().slice(0, 120);
  }
  const safeColor = normalizeCardColor(acc.cardColor);
  if (safeColor) {
    docData.cardColor = safeColor;
  }
  const safeFrom = normalizeCardMonthYear(acc.validFrom);
  if (safeFrom) {
    docData.validFrom = safeFrom;
  }
  const safeThru = normalizeCardMonthYear(acc.validThru);
  if (safeThru) {
    docData.validThru = safeThru;
  }
  if (typeof acc.statementDay === 'number' && acc.statementDay >= 1 && acc.statementDay <= 28) {
    docData.statementDay = acc.statementDay;
  }
  if (typeof acc.dueDay === 'number' && acc.dueDay >= 1 && acc.dueDay <= 28) {
    docData.dueDay = acc.dueDay;
  }
  if (typeof acc.emiDay === 'number' && acc.emiDay >= 1 && acc.emiDay <= 28) {
    docData.emiDay = acc.emiDay;
  }
  if (typeof acc.emiAmountPaise === 'number' && Number.isFinite(acc.emiAmountPaise) && acc.emiAmountPaise >= 0) {
    docData.emiAmountPaise = Math.round(acc.emiAmountPaise);
  }
  return docData;
}

function toCategoryDoc(cat: CategoryRecord): Record<string, unknown> {
  return {
    id: cat.id,
    userId: cat.userId,
    name: cat.name.trim().slice(0, 80) || 'Category',
    kind: cat.kind === 'INCOME' ? 'INCOME' : 'EXPENSE',
    color: (cat.color || '#64748B').slice(0, 32),
    icon: (cat.icon || 'Tag').slice(0, 40),
    merchantKeywords: (cat.merchantKeywords ?? [])
      .map((k) => String(k).trim().slice(0, 60))
      .filter(Boolean)
      .slice(0, 40),
    isDefault: Boolean(cat.isDefault),
    createdAt: serverTimestamp(),
  };
}

function toTransactionDoc(tx: TransactionRecord, isCreate: boolean): Record<string, unknown> {
  const docData: Record<string, unknown> = {
    id: tx.id,
    userId: tx.userId,
    accountId: tx.accountId,
    type: tx.type,
    amountPaise: Math.round(tx.amountPaise),
    currency: 'INR',
    date: isoDate(tx.date),
    description: (tx.description ?? '').slice(0, 300),
    merchant: (tx.merchant ?? '').slice(0, 160),
    paymentMethod: (tx.paymentMethod || 'UPI').trim().slice(0, 80) || 'UPI',
    tags: (tx.tags ?? [])
      .map((t) => String(t).trim().slice(0, 40))
      .filter(Boolean)
      .slice(0, 20),
    notes: (tx.notes ?? '').slice(0, 500),
    source: tx.source,
    updatedAt: serverTimestamp(),
  };
  if (isCreate) {
    docData.createdAt = serverTimestamp();
  }
  if (tx.toAccountId) docData.toAccountId = tx.toAccountId;
  if (tx.time) docData.time = validTransactionTime(tx.time);
  if (tx.transferGroupId) docData.transferGroupId = tx.transferGroupId;
  if (tx.categoryId) docData.categoryId = tx.categoryId.slice(0, 128);
  if (tx.splits && tx.splits.length > 0) {
    docData.splits = tx.splits.slice(0, 20).map((s) => {
      const item: Record<string, unknown> = {
        id: s.id,
        categoryId: s.categoryId,
        amountPaise: Math.round(s.amountPaise),
      };
      if (s.note) item.note = s.note.slice(0, 160);
      return item;
    });
  }
  if (tx.referenceNumber) docData.referenceNumber = tx.referenceNumber.slice(0, 80);
  if (typeof tx.isDuplicateWarning === 'boolean') {
    docData.isDuplicateWarning = tx.isDuplicateWarning;
  }
  return docData;
}

function toLedgerEntryDoc(entry: LedgerEntry): Record<string, unknown> {
  return {
    id: entry.id,
    userId: entry.userId,
    transactionId: entry.transactionId,
    accountId: entry.accountId,
    debitPaise: Math.max(0, Math.round(entry.debitPaise)),
    creditPaise: Math.max(0, Math.round(entry.creditPaise)),
    date: isoDate(entry.date),
    entryKind: entry.entryKind,
    memo: (entry.memo ?? '').slice(0, 300),
    createdAt: serverTimestamp(),
  };
}

function toBudgetDoc(b: BudgetRecord, isCreate: boolean): Record<string, unknown> {
  const docData: Record<string, unknown> = {
    id: b.id,
    userId: b.userId,
    name: b.name.trim().slice(0, 120) || 'Monthly Core Budget',
    period: b.period,
    monthKey: b.monthKey.slice(0, 10),
    totalLimitPaise: Math.max(1, Math.round(b.totalLimitPaise)),
    carryOverUnused: Boolean(b.carryOverUnused),
    categoryLimits: b.categoryLimits.slice(0, 50).map((cl) => ({
      categoryId: String(cl.categoryId),
      limitPaise: Math.max(0, Math.round(cl.limitPaise)),
    })),
    updatedAt: serverTimestamp(),
  };
  if (isCreate) {
    docData.createdAt = serverTimestamp();
  }
  return docData;
}

function toGoalDoc(g: SavingsGoalRecord, isCreate: boolean): Record<string, unknown> {
  const docData: Record<string, unknown> = {
    id: g.id,
    userId: g.userId,
    name: g.name.trim().slice(0, 120) || 'Savings Goal',
    goalType: g.goalType,
    targetAmountPaise: Math.max(1, Math.round(g.targetAmountPaise)),
    savedAmountPaise: Math.max(0, Math.round(g.savedAmountPaise)),
    targetDate: isoDate(g.targetDate),
    contributions: g.contributions.slice(0, 200).map((c) => ({
      id: c.id,
      goalId: c.goalId,
      accountId: c.accountId,
      ...(c.transactionId ? { transactionId: c.transactionId } : {}),
      amountPaise: Math.max(0, Math.round(c.amountPaise)),
      date: isoDate(c.date),
      ...(c.time ? { time: c.time } : {}),
      ...(c.paymentMethod ? { paymentMethod: c.paymentMethod } : {}),
      note: (c.note ?? '').slice(0, 200),
    })),
    updatedAt: serverTimestamp(),
  };
  if (isCreate) {
    docData.createdAt = serverTimestamp();
  }
  return docData;
}

function toRecurringDoc(r: RecurringPaymentRecord, isCreate: boolean): Record<string, unknown> {
  const docData: Record<string, unknown> = {
    id: r.id,
    userId: r.userId,
    name: r.name.trim().slice(0, 120) || 'Recurring Payment',
    merchant: r.merchant.trim().slice(0, 120) || 'Merchant',
    categoryId: (r.categoryId ?? '').slice(0, 128),
    accountId: r.accountId,
    amountPaise: Math.max(1, Math.round(r.amountPaise)),
    frequency: r.frequency,
    nextDueDate: isoDate(r.nextDueDate),
    isEssential: Boolean(r.isEssential),
    active: Boolean(r.active),
    paymentMethod: (r.paymentMethod || 'UPI Mandate').trim().slice(0, 80) || 'UPI Mandate',
    updatedAt: serverTimestamp(),
  };
  if (isCreate) {
    docData.createdAt = serverTimestamp();
  }
  if (typeof r.previousAmountPaise === 'number' && r.previousAmountPaise >= 0) {
    docData.previousAmountPaise = Math.round(r.previousAmountPaise);
  }
  if (r.lastPaidDate) {
    docData.lastPaidDate = r.lastPaidDate.slice(0, 20);
  }
  return docData;
}

function toScenarioDoc(s: ScenarioResult): Record<string, unknown> {
  const cleanInput: Record<string, unknown> = {
    name: (s.input.name || 'Custom Scenario').slice(0, 120),
    scenarioType: s.input.scenarioType,
  };
  if (typeof s.input.amountPaise === 'number') cleanInput.amountPaise = Math.round(s.input.amountPaise);
  if (typeof s.input.monthlyDeltaPaise === 'number') {
    cleanInput.monthlyDeltaPaise = Math.round(s.input.monthlyDeltaPaise);
  }
  if (typeof s.input.durationMonths === 'number') cleanInput.durationMonths = s.input.durationMonths;
  if (s.input.targetDate) cleanInput.targetDate = s.input.targetDate;
  if (s.input.paymentAccountId) cleanInput.paymentAccountId = s.input.paymentAccountId;
  if (typeof s.input.salaryChangePct === 'number') cleanInput.salaryChangePct = s.input.salaryChangePct;

  return {
    id: s.id,
    userId: s.userId,
    input: cleanInput,
    baselineMonthEndPaise: Math.round(s.baselineMonthEndPaise),
    simulatedMonthEndPaise: Math.round(s.simulatedMonthEndPaise),
    impactDeltaPaise: Math.round(s.impactDeltaPaise),
    monthsToRebuildSavings: Math.max(0, Math.round(s.monthsToRebuildSavings)),
    affordableNow: Boolean(s.affordableNow),
    recommendedPurchaseDate: s.recommendedPurchaseDate.slice(0, 20),
    summaryPoints: s.summaryPoints.map((p) => String(p).slice(0, 300)).slice(0, 15),
    trajectory: s.trajectory.slice(0, 36).map((t) => ({
      monthLabel: t.monthLabel,
      baselineBalancePaise: Math.round(t.baselineBalancePaise),
      simulatedBalancePaise: Math.round(t.simulatedBalancePaise),
    })),
    createdAt: serverTimestamp(),
  };
}

function toImportBatchDoc(b: ImportBatchRecord): Record<string, unknown> {
  const docData: Record<string, unknown> = {
    id: b.id,
    userId: b.userId,
    source: b.source,
    totalParsed: Math.max(0, Math.round(b.totalParsed)),
    importedCount: Math.max(0, Math.round(b.importedCount)),
    duplicatesSkipped: Math.max(0, Math.round(b.duplicatesSkipped)),
    createdAt: serverTimestamp(),
  };
  if (b.fileName) {
    docData.fileName = b.fileName.slice(0, 200);
  }
  return docData;
}

function toNotificationDoc(n: NotificationItem, isCreate: boolean): Record<string, unknown> {
  const docData: Record<string, unknown> = {
    id: n.id,
    userId: n.userId,
    category: n.category,
    severity: n.severity,
    title: n.title.slice(0, 200) || 'Alert',
    message: n.message.slice(0, 600) || 'Update recorded.',
    read: Boolean(n.read),
    updatedAt: serverTimestamp(),
  };
  if (isCreate) {
    docData.createdAt = serverTimestamp();
  }
  return docData;
}

// --- Batch Helper (chunks <= 350 ops to stay well below Firestore's 500 cap) ---
let suppressSnapshotUntil = 0;
function markLocalFirestoreWrite(): void {
  suppressSnapshotUntil = Date.now() + 1800;
}

async function commitOperationsInChunks(
  uid: string,
  ops: Array<(batch: WriteBatch) => void>,
  opPath: string,
  chunkSize = 350
): Promise<void> {
  if (ops.length === 0) return;
  markLocalFirestoreWrite();
  const CHUNK = chunkSize;
  for (let i = 0; i < ops.length; i += CHUNK) {
    const slice = ops.slice(i, i + CHUNK);
    const batch = writeBatch(db);
    for (const fn of slice) fn(batch);
    try {
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `users/${uid}/${opPath}`);
    }
  }
}

// --- In-memory Cache & Real-Time Workspace Sync ---
let cachedUid: string | null = null;
let cachedStore: WalletDataStore | null = null;
let loadingPromise: Promise<WalletDataStore> | null = null;
let legacyTokenGetter: (() => string | null) | null = null;

const workspaceCollections = [
  'accounts', 'categories', 'transactions', 'ledgerEntries', 'budgets', 'goals',
  'recurringPayments', 'scenarios', 'importBatches', 'notifications', 'loans',
] as const;

export function registerLegacyTokenGetter(getter: () => string | null): void {
  legacyTokenGetter = getter;
}

export function clearFirestoreCache(): void {
  cachedUid = null;
  cachedStore = null;
  loadingPromise = null;
}

function cacheGoalFunding(store: WalletDataStore, goal: SavingsGoalRecord, tx: TransactionRecord, ledgers: LedgerEntry[], notice?: NotificationItem) {
  if (cachedStore !== store) { clearFirestoreCache(); return; }
  store.goals = store.goals.map(g => g.id === goal.id ? goal : g);
  if (!store.transactions.some(t => t.id === tx.id)) store.transactions.push(tx);
  for (const ledger of ledgers) {
    if (!store.ledgerEntries.some(l => l.id === ledger.id)) store.ledgerEntries.push(ledger);
  }
  if (notice && !store.notifications.some(n => n.id === notice.id)) store.notifications.unshift(notice);
}

export function subscribeToUserWorkspace(
  onRemoteChange: () => void,
  onStatus?: (status: WorkspaceSyncStatus) => void,
  onLoansChanged?: () => void
): () => void {
  const fbUser = auth.currentUser;
  if (!fbUser || !fbUser.emailVerified) {
    return () => {};
  }
  const uid = sanitizeUid(fbUser.uid);
  const subscriptions = workspaceCollections;
  const states = new Map<string, CollectionSyncState>();
  const reportStatus = () => {
    onStatus?.(getWorkspaceSyncStatus([...states.values()], subscriptions.length));
  };

  let debounceTimer: number | null = null;
  const triggerSync = () => {
    if (isAccountDeletionInProgress()) return;
    if (Date.now() < suppressSnapshotUntil) return;
    if (debounceTimer !== null && typeof window !== 'undefined') {
      window.clearTimeout(debounceTimer);
    }
    const fire = () => {
      if (isAccountDeletionInProgress()) return;
      clearFirestoreCache();
      onRemoteChange();
    };
    if (typeof window !== 'undefined') {
      debounceTimer = window.setTimeout(fire, 350);
    } else {
      fire();
    }
  };

  const unsubs: Unsubscribe[] = subscriptions.map((subName) => {
    let isInitial = true;
    let hadPendingWrites = false;
    const subPath = `users/${uid}/${subName}`;
    const q = query(
      collection(db, 'users', uid, subName),
      where('userId', '==', uid)
    );
    return onSnapshot(
      q,
      { includeMetadataChanges: true },
      (snapshot) => {
        states.set(subName, { fromCache: snapshot.metadata.fromCache, pending: snapshot.metadata.hasPendingWrites });
        reportStatus();
        if (subName === 'loans') {
          const confirmedChange = shouldRefreshLoanSnapshot(
            { fromCache: snapshot.metadata.fromCache, pending: snapshot.metadata.hasPendingWrites },
            snapshot.docChanges().length, hadPendingWrites
          );
          if (!snapshot.metadata.fromCache) hadPendingWrites = snapshot.metadata.hasPendingWrites;
          else if (snapshot.metadata.hasPendingWrites) hadPendingWrites = true;
          if (confirmedChange) onLoansChanged?.();
          isInitial = false;
          return;
        }
        if (isInitial) {
          isInitial = false;
          return;
        }
        if (snapshot.metadata.hasPendingWrites || snapshot.docChanges().length === 0) {
          return;
        }
        triggerSync();
      },
      (error) => {
        states.set(subName, { fromCache: true, pending: false, error: true });
        reportStatus();
        try {
          handleFirestoreError(error, OperationType.LIST, subPath);
        } catch {
          // The sync indicator reports the error.
        }
      }
    );
  });

  return () => {
    if (debounceTimer !== null && typeof window !== 'undefined') {
      window.clearTimeout(debounceTimer);
    }
    for (const unsub of unsubs) {
      unsub();
    }
  };
}

async function fetchSubcollectionDocs<T>(
  uid: string,
  subName: string,
  mapper: (raw: Record<string, unknown>, id: string) => T
): Promise<T[]> {
  const path = `users/${uid}/${subName}`;
  try {
    const q = query(
      collection(db, 'users', uid, subName),
      where('userId', '==', uid)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => mapper(d.data() as Record<string, unknown>, d.id));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

async function ensureStoreLoaded(): Promise<{ uid: string; store: WalletDataStore }> {
  const uid = requireUid();
  if (cachedUid === uid && cachedStore) {
    return { uid, store: cachedStore };
  }
  if (cachedUid === uid && loadingPromise) {
    const store = await loadingPromise;
    return { uid, store };
  }

  cachedUid = uid;
  loadingPromise = (async () => {
    const fbUser = auth.currentUser!;
    let userProfile = await getUserProfileFromFirestore();
    if (!userProfile) {
      await syncUserLoginToFirestore(fbUser, undefined, false);
      userProfile = await getUserProfileFromFirestore();
    }
    if (!userProfile) {
      throw new Error('Unable to initialize user profile in Cloud Firestore.');
    }

    // Check raw user doc flag for categoriesSeeded
    let categoriesSeeded = false;
    try {
      const snap = await getDoc(doc(db, 'users', uid));
      categoriesSeeded = Boolean(snap.data()?.categoriesSeeded);
    } catch (error) {
      handleFirestoreError(error, OperationType.GET, `users/${uid}`);
    }

    const [
      accounts,
      categories,
      transactions,
      ledgerEntries,
      budgets,
      goals,
      recurringPayments,
      scenarios,
      importBatches,
      notifications,
    ] = await Promise.all([
      fetchSubcollectionDocs<AccountRecord>(uid, 'accounts', (d, id) => ({
        id: String(d.id ?? id),
        userId: uid,
        name: String(d.name ?? 'Account'),
        institution: String(d.institution ?? 'Bank'),
        type: (d.type as AccountRecord['type']) ?? 'BANK',
        accountMask: String(d.accountMask ?? '0000'),
        openingBalancePaise: Number(d.openingBalancePaise ?? 0),
        creditLimitPaise:
          typeof d.creditLimitPaise === 'number' && d.creditLimitPaise > 0
            ? d.creditLimitPaise
            : undefined,
        cardNetwork: d.cardNetwork as AccountRecord['cardNetwork'] | undefined,
        cardVariant: typeof d.cardVariant === 'string' && d.cardVariant.trim() ? d.cardVariant : undefined,
        cardColor: normalizeCardColor(d.cardColor),
        validFrom: normalizeCardMonthYear(d.validFrom),
        validThru: normalizeCardMonthYear(d.validThru),
        statementDay: typeof d.statementDay === 'number' ? d.statementDay : undefined,
        dueDay: typeof d.dueDay === 'number' ? d.dueDay : undefined,
        emiDay: typeof d.emiDay === 'number' ? d.emiDay : undefined,
        emiAmountPaise:
          typeof d.emiAmountPaise === 'number' && d.emiAmountPaise >= 0
            ? d.emiAmountPaise
            : undefined,
        includeInTotals: d.includeInTotals !== false,
        archived: Boolean(d.archived),
        createdAt: tsToIso(d.createdAt),
      })),
      fetchSubcollectionDocs<CategoryRecord>(uid, 'categories', (d, id) => ({
        id: String(d.id ?? id),
        userId: uid,
        name: String(d.name ?? 'Category'),
        kind: d.kind === 'INCOME' ? 'INCOME' : 'EXPENSE',
        color: String(d.color ?? '#64748B'),
        icon: String(d.icon ?? 'Tag'),
        merchantKeywords: Array.isArray(d.merchantKeywords)
          ? d.merchantKeywords.map(String)
          : [],
        isDefault: Boolean(d.isDefault),
      })),
      fetchSubcollectionDocs<TransactionRecord>(uid, 'transactions', (d, id) => ({
        id: String(d.id ?? id),
        userId: uid,
        accountId: String(d.accountId ?? ''),
        toAccountId: typeof d.toAccountId === 'string' ? d.toAccountId : undefined,
        transferGroupId: typeof d.transferGroupId === 'string' ? d.transferGroupId : undefined,
        type: (d.type as TransactionRecord['type']) ?? 'EXPENSE',
        amountPaise: Number(d.amountPaise ?? 0),
        currency: String(d.currency ?? 'INR'),
        date: String(d.date ?? new Date().toISOString().slice(0, 10)),
        time: typeof d.time === 'string' ? d.time : undefined,
        categoryId: typeof d.categoryId === 'string' ? d.categoryId : undefined,
        splits: Array.isArray(d.splits) ? (d.splits as TransactionRecord['splits']) : undefined,
        description: String(d.description ?? ''),
        merchant: String(d.merchant ?? ''),
        paymentMethod: String(d.paymentMethod ?? 'UPI'),
        referenceNumber: typeof d.referenceNumber === 'string' ? d.referenceNumber : undefined,
        tags: Array.isArray(d.tags) ? d.tags.map(String) : [],
        notes: String(d.notes ?? ''),
        source: (d.source as TransactionRecord['source']) ?? 'MANUAL',
        isDuplicateWarning:
          typeof d.isDuplicateWarning === 'boolean' ? d.isDuplicateWarning : undefined,
        createdAt: tsToIso(d.createdAt),
      })),
      fetchSubcollectionDocs<LedgerEntry>(uid, 'ledgerEntries', (d, id) => ({
        id: String(d.id ?? id),
        userId: uid,
        transactionId: String(d.transactionId ?? ''),
        accountId: String(d.accountId ?? ''),
        debitPaise: Number(d.debitPaise ?? 0),
        creditPaise: Number(d.creditPaise ?? 0),
        date: String(d.date ?? ''),
        entryKind: (d.entryKind as LedgerEntry['entryKind']) ?? 'EXPENSE',
        memo: String(d.memo ?? ''),
      })),
      fetchSubcollectionDocs<BudgetRecord>(uid, 'budgets', (d, id) => ({
        id: String(d.id ?? id),
        userId: uid,
        name: String(d.name ?? 'Monthly Core Budget'),
        period: (d.period as BudgetRecord['period']) ?? 'MONTHLY',
        monthKey: String(d.monthKey ?? new Date().toISOString().slice(0, 7)),
        totalLimitPaise: Number(d.totalLimitPaise ?? 0),
        carryOverUnused: Boolean(d.carryOverUnused),
        categoryLimits: Array.isArray(d.categoryLimits)
          ? (d.categoryLimits as BudgetCategoryLimit[])
          : [],
        createdAt: tsToIso(d.createdAt),
      })),
      fetchSubcollectionDocs<SavingsGoalRecord>(uid, 'goals', (d, id) => ({
        id: String(d.id ?? id),
        userId: uid,
        name: String(d.name ?? 'Savings Goal'),
        goalType: (d.goalType as SavingsGoalRecord['goalType']) ?? 'GENERAL',
        targetAmountPaise: Number(d.targetAmountPaise ?? 0),
        savedAmountPaise: Number(d.savedAmountPaise ?? 0),
        targetDate: String(d.targetDate ?? ''),
        contributions: Array.isArray(d.contributions)
          ? (d.contributions as SavingsGoalRecord['contributions'])
          : [],
        createdAt: tsToIso(d.createdAt),
      })),
      fetchSubcollectionDocs<RecurringPaymentRecord>(uid, 'recurringPayments', (d, id) => ({
        id: String(d.id ?? id),
        userId: uid,
        name: String(d.name ?? ''),
        merchant: String(d.merchant ?? ''),
        categoryId: String(d.categoryId ?? ''),
        accountId: String(d.accountId ?? ''),
        amountPaise: Number(d.amountPaise ?? 0),
        previousAmountPaise:
          typeof d.previousAmountPaise === 'number' ? d.previousAmountPaise : undefined,
        frequency: (d.frequency as RecurringPaymentRecord['frequency']) ?? 'MONTHLY',
        nextDueDate: String(d.nextDueDate ?? ''),
        isEssential: Boolean(d.isEssential),
        active: d.active !== false,
        lastPaidDate: typeof d.lastPaidDate === 'string' ? d.lastPaidDate : undefined,
        paymentMethod: String(d.paymentMethod ?? 'UPI Mandate'),
      })),
      fetchSubcollectionDocs<ScenarioResult>(uid, 'scenarios', (d, id) => ({
        id: String(d.id ?? id),
        userId: uid,
        input: d.input as ScenarioInput,
        baselineMonthEndPaise: Number(d.baselineMonthEndPaise ?? 0),
        simulatedMonthEndPaise: Number(d.simulatedMonthEndPaise ?? 0),
        impactDeltaPaise: Number(d.impactDeltaPaise ?? 0),
        monthsToRebuildSavings: Number(d.monthsToRebuildSavings ?? 0),
        affordableNow: Boolean(d.affordableNow),
        recommendedPurchaseDate: String(d.recommendedPurchaseDate ?? ''),
        summaryPoints: Array.isArray(d.summaryPoints) ? d.summaryPoints.map(String) : [],
        trajectory: Array.isArray(d.trajectory)
          ? (d.trajectory as ScenarioResult['trajectory'])
          : [],
        createdAt: tsToIso(d.createdAt),
      })),
      fetchSubcollectionDocs<ImportBatchRecord>(uid, 'importBatches', (d, id) => ({
        id: String(d.id ?? id),
        userId: uid,
        source: d.source === 'CSV' ? 'CSV' : 'SMS',
        fileName: typeof d.fileName === 'string' ? d.fileName : undefined,
        totalParsed: Number(d.totalParsed ?? 0),
        importedCount: Number(d.importedCount ?? 0),
        duplicatesSkipped: Number(d.duplicatesSkipped ?? 0),
        createdAt: tsToIso(d.createdAt),
      })),
      fetchSubcollectionDocs<NotificationItem>(uid, 'notifications', (d, id) => ({
        id: String(d.id ?? id),
        userId: uid,
        category: (d.category as NotificationItem['category']) ?? 'TRANSACTION',
        severity: (d.severity as NotificationItem['severity']) ?? 'INFO',
        title: String(d.title ?? ''),
        message: String(d.message ?? ''),
        read: Boolean(d.read),
        createdAt: tsToIso(d.createdAt),
      })),
    ]);

    const store: WalletDataStore = {
      users: [userProfile],
      accounts,
      categories,
      // Keep archived records under the same per-user collection rules.
      recycled: transactions.filter(t => t.id.startsWith('recycle_')).map(t => ({ ...t, id: t.id.slice(8) })),
      transactions: transactions.filter(t => !t.id.startsWith('recycle_')),
      ledgerEntries,
      budgets,
      goals,
      recurringPayments,
      scenarios,
      importBatches,
      notifications,
    };

    // One-time legacy Express store migration if Firestore is completely empty
    const firestoreIsEmpty =
      store.accounts.length === 0 &&
      store.categories.length === 0 &&
      store.transactions.length === 0 &&
      store.budgets.length === 0 &&
      store.goals.length === 0 &&
      store.recurringPayments.length === 0;

    let migratedLegacy = false;
    const legacyToken = legacyTokenGetter?.() ?? null;
    if (firestoreIsEmpty && !categoriesSeeded && legacyToken) {
      try {
        const res = await fetch(apiUrl('/api/v1/sync/legacy-export'), {
          headers: { Authorization: `Bearer ${legacyToken}` },
        });
        if (res.ok) {
          const legacy = (await res.json()) as {
            preferences?: UserPreferences;
            accounts?: AccountRecord[];
            categories?: CategoryRecord[];
            transactions?: TransactionRecord[];
            ledgerEntries?: LedgerEntry[];
            budgets?: BudgetRecord[];
            goals?: SavingsGoalRecord[];
            recurringPayments?: RecurringPaymentRecord[];
            scenarios?: ScenarioResult[];
            importBatches?: ImportBatchRecord[];
            notifications?: NotificationItem[];
          };

          const hasLegacyRecords =
            (legacy.accounts?.length ?? 0) > 0 ||
            (legacy.transactions?.length ?? 0) > 0 ||
            (legacy.budgets?.length ?? 0) > 0 ||
            (legacy.goals?.length ?? 0) > 0 ||
            (legacy.recurringPayments?.length ?? 0) > 0 ||
            (legacy.scenarios?.length ?? 0) > 0;

          if (hasLegacyRecords) {
            migratedLegacy = true;
            const ops: Array<(batch: WriteBatch) => void> = [];

            const catsToMigrate = (legacy.categories ?? []).map((c) => ({ ...c, userId: uid }));
            store.categories.push(...catsToMigrate);
            catsToMigrate.forEach((c) =>
              ops.push((b) => b.set(doc(db, 'users', uid, 'categories', c.id), toCategoryDoc(c)))
            );

            const accsToMigrate = (legacy.accounts ?? []).map((a) => ({ ...a, userId: uid }));
            store.accounts.push(...accsToMigrate);
            accsToMigrate.forEach((a) =>
              ops.push((b) => b.set(doc(db, 'users', uid, 'accounts', a.id), toAccountDoc(a, true)))
            );

            const txsToMigrate = (legacy.transactions ?? []).map((t) => ({ ...t, userId: uid }));
            store.transactions.push(...txsToMigrate);
            txsToMigrate.forEach((t) =>
              ops.push((b) =>
                b.set(doc(db, 'users', uid, 'transactions', t.id), toTransactionDoc(t, true))
              )
            );

            const ledgersToMigrate = (legacy.ledgerEntries ?? []).map((l) => ({
              ...l,
              userId: uid,
            }));
            store.ledgerEntries.push(...ledgersToMigrate);
            ledgersToMigrate.forEach((l) =>
              ops.push((b) =>
                b.set(doc(db, 'users', uid, 'ledgerEntries', l.id), toLedgerEntryDoc(l))
              )
            );

            const budsToMigrate = (legacy.budgets ?? []).map((bg) => ({ ...bg, userId: uid }));
            store.budgets.push(...budsToMigrate);
            budsToMigrate.forEach((bg) =>
              ops.push((b) => b.set(doc(db, 'users', uid, 'budgets', bg.id), toBudgetDoc(bg, true)))
            );

            const goalsToMigrate = (legacy.goals ?? []).map((g) => ({ ...g, userId: uid }));
            store.goals.push(...goalsToMigrate);
            goalsToMigrate.forEach((g) =>
              ops.push((b) => b.set(doc(db, 'users', uid, 'goals', g.id), toGoalDoc(g, true)))
            );

            const recToMigrate = (legacy.recurringPayments ?? []).map((r) => ({
              ...r,
              userId: uid,
            }));
            store.recurringPayments.push(...recToMigrate);
            recToMigrate.forEach((r) =>
              ops.push((b) =>
                b.set(doc(db, 'users', uid, 'recurringPayments', r.id), toRecurringDoc(r, true))
              )
            );

            const scnToMigrate = (legacy.scenarios ?? []).map((s) => ({ ...s, userId: uid }));
            store.scenarios.push(...scnToMigrate);
            scnToMigrate.forEach((s) =>
              ops.push((b) => b.set(doc(db, 'users', uid, 'scenarios', s.id), toScenarioDoc(s)))
            );

            const impToMigrate = (legacy.importBatches ?? []).map((ib) => ({ ...ib, userId: uid }));
            store.importBatches.push(...impToMigrate);
            impToMigrate.forEach((ib) =>
              ops.push((b) =>
                b.set(doc(db, 'users', uid, 'importBatches', ib.id), toImportBatchDoc(ib))
              )
            );

            const ntfToMigrate = (legacy.notifications ?? []).map((n) => ({ ...n, userId: uid }));
            store.notifications.push(...ntfToMigrate);
            ntfToMigrate.forEach((n) =>
              ops.push((b) =>
                b.set(doc(db, 'users', uid, 'notifications', n.id), toNotificationDoc(n, true))
              )
            );

            await commitOperationsInChunks(uid, ops, 'migration');

            if (legacy.preferences) {
              userProfile.preferences = { ...defaultPreferences(), ...legacy.preferences };
              await syncUserPreferencesToFirestore(userProfile);
            }
            await updateDoc(doc(db, 'users', uid), {
              categoriesSeeded: true,
              updatedAt: serverTimestamp(),
            });
          }
        }
      } catch {
        // Non-blocking: proceed to normal category seeding if migration is skipped
      }
    }

    // Seed default INR categories once for brand-new accounts
    if (!migratedLegacy && store.categories.length === 0 && !categoriesSeeded) {
      const defaults = createDefaultCategoriesForUser(uid);
      store.categories.push(...defaults);
      const ops = defaults.map(
        (cat) => (batch: WriteBatch) =>
          batch.set(doc(db, 'users', uid, 'categories', cat.id), toCategoryDoc(cat))
      );
      ops.push((batch: WriteBatch) =>
        batch.update(doc(db, 'users', uid), {
          categoriesSeeded: true,
          updatedAt: serverTimestamp(),
        })
      );
      await commitOperationsInChunks(uid, ops, 'categories');
    }

    const cardDueNotifs = evaluateCreditCardDueNotifications(store, uid);
    if (cardDueNotifs.length > 0) {
      await commitOperationsInChunks(
        uid,
        cardDueNotifs.map(
          (cn) => (batch: WriteBatch) =>
            batch.set(doc(db, 'users', uid, 'notifications', cn.id), toNotificationDoc(cn, true))
        ),
        'notifications'
      );
      store.notifications.unshift(...cardDueNotifs);
    }

    cachedStore = store;
    return store;
  })();

  try {
    const store = await loadingPromise;
    return { uid, store };
  } catch (err) {
    loadingPromise = null;
    cachedStore = null;
    throw err;
  } finally {
    loadingPromise = null;
  }
}

function loanFromDoc(data: Record<string, unknown>, id: string, uid: string): LoanRecord {
  return validateLoanBackup([{ ...data, id, createdAt: tsToIso(data.createdAt) }], uid)[0];
}

async function fetchLoans(uid: string): Promise<LoanRecord[]> {
  const snapshot = await getDocs(query(collection(db, 'users', uid, 'loans'), where('userId', '==', uid)));
  return snapshot.docs.map(d => loanFromDoc(d.data(), d.id, uid));
}

function loanFields(loan: LoanDetails & { payments: LoanRecord['payments'] }) {
  return { ...validateLoanDetails(loan), payments: loan.payments, updatedAt: serverTimestamp() };
}

export const firestoreDb = {
  async verifyCloudData(): Promise<{ documents: number; checkedAt: string }> {
    const uid = requireUid();
    let timeout: ReturnType<typeof setTimeout> | undefined;
    try {
      await Promise.race([
        waitForPendingWrites(db),
        new Promise<never>((_, reject) => {
          timeout = setTimeout(() => reject(new Error('Changes are still waiting to sync. Connect to the internet and try again.')), 15000);
        }),
      ]);
    } finally {
      if (timeout) clearTimeout(timeout);
    }
    const [profile, ...collections] = await Promise.all([
      getDocFromServer(doc(db, 'users', uid)),
      ...workspaceCollections.map(name => getDocsFromServer(query(
        collection(db, 'users', uid, name), where('userId', '==', uid)
      ))),
    ]);
    if (requireUid() !== uid) throw new Error('Your session changed. Sign in again.');
    if (!profile.exists()) throw new Error('Your cloud profile was not found.');
    if (profile.metadata.hasPendingWrites || collections.some(snapshot => snapshot.metadata.hasPendingWrites)) {
      throw new Error('Changes are still waiting to sync. Try again shortly.');
    }
    return { documents: 1 + collections.reduce((sum, snapshot) => sum + snapshot.size, 0), checkedAt: new Date().toISOString() };
  },
  async getLoans(): Promise<LoanRecord[]> {
    const { uid } = await ensureStoreLoaded();
    return fetchLoans(uid);
  },
  async createLoan(details: LoanDetails): Promise<LoanRecord> {
    const { uid } = await ensureStoreLoaded();
    const id = generateId('loan');
    const loan: LoanRecord = { ...validateLoanDetails(details), id, userId: uid, payments: [], createdAt: new Date().toISOString() };
    await setDoc(doc(db, 'users', uid, 'loans', id), { id, userId: uid, ...loanFields(loan), createdAt: serverTimestamp() });
    return loan;
  },
  async changeLoan(id: string, action: 'edit' | 'pay' | 'undo', data?: LoanDetails | { amountPaise: number; date: string }): Promise<LoanRecord> {
    const { uid } = await ensureStoreLoaded();
    const ref = doc(db, 'users', uid, 'loans', id);
    return runTransaction(db, async tx => {
      const snap = await tx.get(ref);
      if (!snap.exists()) throw new Error('Loan not found.');
      const loan = loanFromDoc(snap.data(), id, uid);
      const updated = action === 'edit'
        ? { ...loan, ...validateLoanDetails(data as LoanDetails) }
        : action === 'undo' ? undoLoanInstallment(loan)
        : recordLoanInstallment(loan, (data as { amountPaise: number }).amountPaise, (data as { date: string }).date, generateId('lp'));
      tx.update(ref, loanFields(updated));
      return updated;
    });
  },
  async deleteLoan(id: string): Promise<void> {
    const { uid } = await ensureStoreLoaded();
    await deleteDoc(doc(db, 'users', uid, 'loans', id));
  },
  // --- Users ---
  async setProfilePhoto(photo: string | null): Promise<{ user: UserProfile }> {
    if (photo !== null && !isProfilePhoto(photo)) throw new Error('Invalid profile photo.');
    const { uid, store } = await ensureStoreLoaded();
    const user = store.users.find(u => u.id === uid);
    if (!user || auth.currentUser?.uid !== uid) throw new Error('Sign in to update your photo.');
    const ref = doc(db, 'users', uid, 'profileImages', 'avatar');
    if (photo) await setDoc(ref, { userId: uid, dataUrl: photo, updatedAt: serverTimestamp() });
    else {
      await updateDoc(doc(db, 'users', uid), { photoUrl: '', updatedAt: serverTimestamp() });
      await deleteDoc(ref);
    }
    user.hasCustomAvatar = !!photo;
    user.avatarUrl = photo || '';
    return { user: { ...user } };
  },
  async getMe(): Promise<{ user: UserProfile }> {
    const { uid, store } = await ensureStoreLoaded();
    const user = store.users.find((u) => u.id === uid);
    if (!user) throw new Error('User profile not found.');
    return { user };
  },

  async updateMe(payload: {
    name?: string;
    dateOfBirth?: string;
    preferences?: Partial<UserPreferences>;
  }): Promise<{ user: UserProfile }> {
    const { uid, store } = await ensureStoreLoaded();
    const user = store.users.find((u) => u.id === uid);
    if (!user) throw new Error('User profile not found.');

    if (payload.dateOfBirth !== undefined) {
      if (!validDateOfBirth(payload.dateOfBirth)) throw new Error('Enter a valid date of birth between 1900 and today.');
      user.dateOfBirth = payload.dateOfBirth;
    }

    if (payload.name !== undefined) {
      if (typeof payload.name !== 'string' || payload.name.trim().length < 2) {
        throw new Error('Full name must be at least 2 characters.');
      }
      user.name = payload.name.trim().slice(0, 120);
    }
    if (payload.preferences && typeof payload.preferences === 'object') {
      const p = payload.preferences;
      user.preferences = {
        ...user.preferences,
        country: typeof p.country === 'string' && p.country.trim() ? p.country.trim().slice(0, 64) : user.preferences.country,
        currency: typeof p.currency === 'string' && p.currency.trim() ? p.currency.trim().slice(0, 16) : user.preferences.currency,
        timezone: typeof p.timezone === 'string' && p.timezone.trim() ? p.timezone.trim().slice(0, 64) : user.preferences.timezone,
        dateFormat:
          p.dateFormat === 'YYYY-MM-DD' || p.dateFormat === 'DD/MM/YYYY'
            ? p.dateFormat
            : user.preferences.dateFormat,
        theme:
          p.theme === 'dark' || p.theme === 'light' || p.theme === 'system'
            ? p.theme
            : user.preferences.theme,
        monthlyIncomeTargetPaise:
          typeof p.monthlyIncomeTargetPaise === 'number' &&
          Number.isFinite(p.monthlyIncomeTargetPaise) &&
          p.monthlyIncomeTargetPaise >= 0
            ? Math.round(p.monthlyIncomeTargetPaise)
            : user.preferences.monthlyIncomeTargetPaise,
        privacyHideBalances:
          typeof p.privacyHideBalances === 'boolean'
            ? p.privacyHideBalances
            : user.preferences.privacyHideBalances,
        smsDetectionConsent:
          typeof p.smsDetectionConsent === 'boolean'
            ? p.smsDetectionConsent
            : user.preferences.smsDetectionConsent,
        smsAutoSaveHighConfidence:
          typeof p.smsAutoSaveHighConfidence === 'boolean'
            ? p.smsAutoSaveHighConfidence
            : user.preferences.smsAutoSaveHighConfidence,
        notifyBudgetAlerts:
          typeof p.notifyBudgetAlerts === 'boolean'
            ? p.notifyBudgetAlerts
            : user.preferences.notifyBudgetAlerts,
        notifyUpcomingBills:
          typeof p.notifyUpcomingBills === 'boolean'
            ? p.notifyUpcomingBills
            : user.preferences.notifyUpcomingBills,
        notifyLowBalance:
          typeof p.notifyLowBalance === 'boolean'
            ? p.notifyLowBalance
            : user.preferences.notifyLowBalance,
      };
    }

    await syncUserPreferencesToFirestore(user);
    return { user };
  },

  async deleteAccount(): Promise<{ deleted: boolean }> {
    await deleteUserFromFirestore();
    clearFirestoreCache();
    return { deleted: true };
  },

  // --- Dashboard ---
  async getDashboard(
    range: TimeRangePreset,
    start?: string,
    end?: string
  ): Promise<DashboardResponse> {
    const { uid, store } = await ensureStoreLoaded();
    return buildDashboard(store, uid, range, start, end);
  },

  // --- Accounts & Transfers ---
  async getAccounts(): Promise<{ accounts: AccountRecord[] }> {
    const { uid, store } = await ensureStoreLoaded();
    return { accounts: computeAccountBalances(store, uid) };
  },

  async createAccount(payload: {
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
  }): Promise<{ account: AccountRecord }> {
    const { uid, store } = await ensureStoreLoaded();
    const name = payload.name.trim();
    if (!name) throw new Error('Account name is required.');

    const creditLimitPaise =
      payload.creditLimitInr !== undefined && Number(payload.creditLimitInr) > 0
        ? toPaise(payload.creditLimitInr)
        : undefined;
    const validNets = ['Visa', 'Mastercard', 'RuPay', 'Amex', 'Other'] as const;
    const cardNetwork = validNets.includes(
      payload.cardNetwork as (typeof validNets)[number]
    )
      ? payload.cardNetwork
      : undefined;
    const cardVariant =
      typeof payload.cardVariant === 'string' && payload.cardVariant.trim()
        ? payload.cardVariant.trim().slice(0, 120)
        : undefined;
    const cardColor = normalizeCardColor(payload.cardColor);
    const validFrom = normalizeCardMonthYear(payload.validFrom);
    const validThru = normalizeCardMonthYear(payload.validThru);
    const statementDay =
      Number.isInteger(payload.statementDay) &&
      payload.statementDay! >= 1 &&
      payload.statementDay! <= 28
        ? payload.statementDay
        : undefined;
    const dueDay =
      Number.isInteger(payload.dueDay) && payload.dueDay! >= 1 && payload.dueDay! <= 28
        ? payload.dueDay
        : undefined;
    const emiDay =
      Number.isInteger(payload.emiDay) && payload.emiDay! >= 1 && payload.emiDay! <= 28
        ? payload.emiDay
        : undefined;
    const emiAmountPaise =
      payload.emiAmountInr !== undefined && Number(payload.emiAmountInr) > 0
        ? toPaise(payload.emiAmountInr)
        : undefined;

    const acc: AccountRecord = {
      id: generateId('acc'),
      userId: uid,
      name: name.slice(0, 120),
      institution: (payload.institution.trim() || 'Bank / Wallet').slice(0, 120),
      type: payload.type,
      accountMask: (payload.accountMask.trim() || '0000').slice(0, 8),
      openingBalancePaise: toPaise(payload.openingBalanceInr ?? 0),
      creditLimitPaise,
      cardNetwork,
      cardVariant,
      cardColor,
      validFrom,
      validThru,
      statementDay,
      dueDay,
      emiDay,
      emiAmountPaise,
      includeInTotals: payload.includeInTotals !== false,
      archived: false,
      createdAt: new Date().toISOString(),
    };

    const path = `users/${uid}/accounts/${acc.id}`;
    markLocalFirestoreWrite();
    try {
      await setDoc(doc(db, 'users', uid, 'accounts', acc.id), toAccountDoc(acc, true));
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, path);
    }

    store.accounts.push(acc);
    if (acc.type === 'CREDIT_CARD') {
      const cardNotifs = evaluateCreditCardDueNotifications(store, uid);
      if (cardNotifs.length > 0) {
        await commitOperationsInChunks(
          uid,
          cardNotifs.map(
            (cn) => (batch: WriteBatch) =>
              batch.set(doc(db, 'users', uid, 'notifications', cn.id), toNotificationDoc(cn, true))
          ),
          'notifications'
        );
        store.notifications.unshift(...cardNotifs);
      }
    }
    const updated = computeAccountBalances(store, uid).find((a) => a.id === acc.id)!;
    return { account: updated };
  },

  async updateAccount(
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
  ): Promise<{ account: AccountRecord }> {
    const { uid, store } = await ensureStoreLoaded();
    const acc = store.accounts.find((a) => a.id === id && a.userId === uid);
    if (!acc) throw new Error('Account not found.');

    const patch: Record<string, unknown> = {
      updatedAt: serverTimestamp(),
    };
    if (typeof payload.name === 'string' && payload.name.trim()) {
      acc.name = payload.name.trim().slice(0, 120);
      patch.name = acc.name;
    }
    if (typeof payload.institution === 'string' && payload.institution.trim()) {
      acc.institution = payload.institution.trim().slice(0, 120);
      patch.institution = acc.institution;
    }
    if (typeof payload.includeInTotals === 'boolean') {
      acc.includeInTotals = payload.includeInTotals;
      patch.includeInTotals = acc.includeInTotals;
    }
    if (typeof payload.accountMask === 'string') {
      acc.accountMask = payload.accountMask.trim().slice(0, 8);
      patch.accountMask = acc.accountMask;
    }
    if (payload.creditLimitInr !== undefined) {
      const limitVal = Number(payload.creditLimitInr);
      if (Number.isFinite(limitVal) && limitVal >= 0) {
        acc.creditLimitPaise = limitVal > 0 ? toPaise(limitVal) : undefined;
        patch.creditLimitPaise = limitVal > 0 ? toPaise(limitVal) : 0;
      }
    }
    if (typeof payload.cardNetwork === 'string') {
      const validNets = ['Visa', 'Mastercard', 'RuPay', 'Amex', 'Other'] as const;
      if (validNets.includes(payload.cardNetwork as (typeof validNets)[number])) {
        acc.cardNetwork = payload.cardNetwork;
        patch.cardNetwork = payload.cardNetwork;
      }
    }
    if (payload.cardVariant !== undefined) {
      if (payload.cardVariant === null || !payload.cardVariant.trim()) {
        delete acc.cardVariant;
        patch.cardVariant = deleteField();
      } else {
        acc.cardVariant = payload.cardVariant.trim().slice(0, 120);
        patch.cardVariant = acc.cardVariant;
      }
    }
    if (payload.cardColor !== undefined) {
      const cleanColor = normalizeCardColor(payload.cardColor);
      if (payload.cardColor === null || !cleanColor) {
        delete acc.cardColor;
        patch.cardColor = deleteField();
      } else {
        acc.cardColor = cleanColor;
        patch.cardColor = cleanColor;
      }
    }
    if (payload.validFrom !== undefined) {
      const cleanFrom = normalizeCardMonthYear(payload.validFrom);
      if (payload.validFrom === null || !cleanFrom) {
        delete acc.validFrom;
        patch.validFrom = deleteField();
      } else {
        acc.validFrom = cleanFrom;
        patch.validFrom = cleanFrom;
      }
    }
    if (payload.validThru !== undefined) {
      const cleanThru = normalizeCardMonthYear(payload.validThru);
      if (payload.validThru === null || !cleanThru) {
        delete acc.validThru;
        patch.validThru = deleteField();
      } else {
        acc.validThru = cleanThru;
        patch.validThru = cleanThru;
      }
    }
    if (payload.statementDay !== undefined) {
      const sd = Number(payload.statementDay);
      if (Number.isInteger(sd) && sd >= 1 && sd <= 28) {
        acc.statementDay = sd;
        patch.statementDay = sd;
      }
    }
    if (payload.dueDay !== undefined) {
      const dd = Number(payload.dueDay);
      if (Number.isInteger(dd) && dd >= 1 && dd <= 28) {
        acc.dueDay = dd;
        patch.dueDay = dd;
      }
    }
    if (payload.emiDay !== undefined) {
      if (payload.emiDay === null || Number(payload.emiDay) <= 0) {
        delete acc.emiDay;
        patch.emiDay = deleteField();
      } else {
        const ed = Number(payload.emiDay);
        if (Number.isInteger(ed) && ed >= 1 && ed <= 28) {
          acc.emiDay = ed;
          patch.emiDay = ed;
        }
      }
    }
    if (payload.emiAmountInr !== undefined) {
      if (payload.emiAmountInr === null || Number(payload.emiAmountInr) <= 0) {
        delete acc.emiAmountPaise;
        patch.emiAmountPaise = deleteField();
      } else {
        const amtPaise = toPaise(payload.emiAmountInr);
        if (amtPaise > 0) {
          acc.emiAmountPaise = amtPaise;
          patch.emiAmountPaise = amtPaise;
        }
      }
    }

    const path = `users/${uid}/accounts/${id}`;
    markLocalFirestoreWrite();
    try {
      await updateDoc(doc(db, 'users', uid, 'accounts', id), patch);
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }

    if (acc.type === 'CREDIT_CARD') {
      const cardNotifs = evaluateCreditCardDueNotifications(store, uid);
      if (cardNotifs.length > 0) {
        await commitOperationsInChunks(
          uid,
          cardNotifs.map(
            (cn) => (batch: WriteBatch) =>
              batch.set(doc(db, 'users', uid, 'notifications', cn.id), toNotificationDoc(cn, true))
          ),
          'notifications'
        );
        store.notifications.unshift(...cardNotifs);
      }
    }

    const updated = computeAccountBalances(store, uid).find((a) => a.id === id)!;
    return { account: updated };
  },

  async deleteAccountById(id: string): Promise<{ archived: boolean }> {
    const { uid, store } = await ensureStoreLoaded();
    const acc = store.accounts.find((a) => a.id === id && a.userId === uid);
    if (!acc) throw new Error('Account not found.');

    const path = `users/${uid}/accounts/${id}`;
    markLocalFirestoreWrite();
    try {
      await updateDoc(doc(db, 'users', uid, 'accounts', id), {
        archived: true,
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }

    acc.archived = true;
    return { archived: true };
  },

  async getArchivedAccounts(): Promise<{ accounts: AccountRecord[] }> {
    const { uid, store } = await ensureStoreLoaded();
    const ledger = store.ledgerEntries.filter((l) => l.userId === uid);
    const deltaMap = new Map<string, number>();
    for (const entry of ledger) {
      deltaMap.set(
        entry.accountId,
        (deltaMap.get(entry.accountId) ?? 0) + entry.creditPaise - entry.debitPaise
      );
    }
    const archived = store.accounts
      .filter((a) => a.userId === uid && a.archived)
      .map((a) => ({
        ...a,
        currentBalancePaise: a.openingBalancePaise + (deltaMap.get(a.id) ?? 0),
      }));
    return { accounts: archived };
  },

  async restoreAccountById(id: string): Promise<{ restored: boolean }> {
    const { uid, store } = await ensureStoreLoaded();
    const acc = store.accounts.find((a) => a.id === id && a.userId === uid);
    if (!acc) throw new Error('Archived account not found.');

    const path = `users/${uid}/accounts/${id}`;
    markLocalFirestoreWrite();
    try {
      await updateDoc(doc(db, 'users', uid, 'accounts', id), {
        archived: false,
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }

    acc.archived = false;
    return { restored: true };
  },

  async reconcileAccount(
    id: string,
    statementBalanceInr: number
  ): Promise<{ reconciled: boolean; adjustmentPaise: number }> {
    const { uid, store } = await ensureStoreLoaded();
    const acc = computeAccountBalances(store, uid).find((a) => a.id === id && a.userId === uid);
    if (!acc) throw new Error('Account not found.');

    if (!Number.isFinite(statementBalanceInr) || !Number.isSafeInteger(Math.round(statementBalanceInr * 100))) {
      throw new Error('Enter a valid statement balance.');
    }
    const targetPaise = toPaise(statementBalanceInr);
    const diffPaise = targetPaise - (acc.currentBalancePaise ?? 0);
    if (diffPaise === 0) {
      return { reconciled: true, adjustmentPaise: 0 };
    }

    const tx: TransactionRecord = {
      id: generateId('tx'),
      userId: uid,
      accountId: acc.id,
      type: 'ADJUSTMENT',
      amountPaise: diffPaise,
      currency: 'INR',
      date: walletDate(),
      description: 'Account balance reconciliation adjustment',
      merchant: 'Balance Reconciliation',
      paymentMethod: 'Ledger Adjustment',
      tags: ['Reconciliation'],
      notes: `Adjusted by ${formatInr(diffPaise)} to match statement balance ${formatInr(targetPaise)}.`,
      source: 'RECONCILIATION',
      createdAt: new Date().toISOString(),
    };
    const entries = buildLedgerForTransaction(tx);

    const ops: Array<(batch: WriteBatch) => void> = [
      (b) => b.set(doc(db, 'users', uid, 'transactions', tx.id), toTransactionDoc(tx, true)),
      ...entries.map(
        (e) => (b: WriteBatch) =>
          b.set(doc(db, 'users', uid, 'ledgerEntries', e.id), toLedgerEntryDoc(e))
      ),
    ];
    await commitOperationsInChunks(uid, ops, `transactions/${tx.id}`);

    store.transactions.push(tx);
    store.ledgerEntries.push(...entries);
    return { reconciled: true, adjustmentPaise: diffPaise };
  },

  async createTransfer(payload: {
    fromAccountId: string;
    toAccountId: string;
    amountInr: number;
    date: string;
    time?: string;
    description: string;
    isCreditCardPayment?: boolean;
    isSelfTransaction?: boolean;
  }): Promise<{ transaction: TransactionRecord; accounts: AccountRecord[] }> {
    const { uid, store } = await ensureStoreLoaded();
    const { fromAccountId, toAccountId } = payload;
    const amountPaise = toPaise(payload.amountInr);

    if (!fromAccountId || !toAccountId) {
      throw new Error('Select source and destination accounts.');
    }
    if (amountPaise <= 0) {
      throw new Error('Transfer amount must be greater than ₹0.');
    }

    const fromAcc = store.accounts.find(
      (a) => a.id === fromAccountId && a.userId === uid && !a.archived
    );
    const toAcc = store.accounts.find(
      (a) => a.id === toAccountId && a.userId === uid && !a.archived
    );
    if (!fromAcc || !toAcc) {
      throw new Error('Source or destination account not found.');
    }

    const isSameAccount = fromAccountId === toAccountId;
    const isSelfTransaction = Boolean(payload.isSelfTransaction) || isSameAccount;

    const txType: TransactionRecord['type'] =
      !isSameAccount && (payload.isCreditCardPayment || toAcc.type === 'CREDIT_CARD')
        ? 'CREDIT_CARD_PAYMENT'
        : 'TRANSFER';

    const defaultDesc = isSelfTransaction ? 'Self Transaction' : 'Internal Account Transfer';
    const merchantLabel = isSameAccount
      ? `Self Transaction · ${fromAcc.name}`
      : `${fromAcc.name} → ${toAcc.name}`;

    const tx: TransactionRecord = {
      id: generateId('tx'),
      userId: uid,
      accountId: fromAccountId,
      toAccountId,
      transferGroupId: generateId('trf'),
      type: txType,
      amountPaise,
      currency: 'INR',
      date: isoDate(payload.date),
      time: validTransactionTime(payload.time),
      description: (payload.description.trim() || defaultDesc).slice(0, 300),
      merchant: merchantLabel.slice(0, 160),
      paymentMethod: isSelfTransaction ? 'Self Transaction' : 'Internal Transfer',
      tags: isSelfTransaction
        ? ['Self Transaction']
        : [txType === 'CREDIT_CARD_PAYMENT' ? 'Card Settlement' : 'Transfer'],
      notes: '',
      source: 'MANUAL',
      createdAt: new Date().toISOString(),
    };
    const entries = buildLedgerForTransaction(tx);

    const ops: Array<(batch: WriteBatch) => void> = [
      (b) => b.set(doc(db, 'users', uid, 'transactions', tx.id), toTransactionDoc(tx, true)),
      ...entries.map(
        (e) => (b: WriteBatch) =>
          b.set(doc(db, 'users', uid, 'ledgerEntries', e.id), toLedgerEntryDoc(e))
      ),
    ];
    await commitOperationsInChunks(uid, ops, `transactions/${tx.id}`);

    store.transactions.push(tx);
    store.ledgerEntries.push(...entries);
    return { transaction: tx, accounts: computeAccountBalances(store, uid) };
  },

  // --- Transactions ---
  async getTransactions(
    filters: {
      search?: string;
      accountId?: string;
      categoryId?: string;
      type?: string;
      startDate?: string;
      endDate?: string;
    } = {}
  ): Promise<{ transactions: TransactionRecord[] }> {
    const { uid, store } = await ensureStoreLoaded();
    let list = store.transactions
      .filter((t) => t.userId === uid)
      .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt));

    const search = (filters.search ?? '').trim().toLowerCase();
    if (search) {
      list = list.filter(
        (t) =>
          t.merchant.toLowerCase().includes(search) ||
          t.description.toLowerCase().includes(search) ||
          t.notes.toLowerCase().includes(search) ||
          t.tags.some((tag) => tag.toLowerCase().includes(search))
      );
    }
    if (filters.accountId) {
      list = list.filter(
        (t) => t.accountId === filters.accountId || t.toAccountId === filters.accountId
      );
    }
    if (filters.categoryId) {
      list = list.filter(
        (t) =>
          t.categoryId === filters.categoryId ||
          t.splits?.some((s) => s.categoryId === filters.categoryId)
      );
    }
    if (filters.type) {
      list = list.filter((t) => t.type === filters.type);
    }
    if (filters.startDate) {
      list = list.filter((t) => t.date >= filters.startDate!);
    }
    if (filters.endDate) {
      list = list.filter((t) => t.date <= filters.endDate!);
    }

    return { transactions: list };
  },

  async createTransaction(payload: {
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
  }): Promise<{ transaction: TransactionRecord; duplicateWarning: string | null }> {
    if (payload.type === 'GOAL_FUNDING') throw new Error('Add funds from the Goals screen.');
    const { uid, store } = await ensureStoreLoaded();
    const amountPaise = toPaise(payload.amountInr);
    if (!payload.accountId || amountPaise <= 0) {
      throw new Error('Account and positive INR amount are required.');
    }

    const userAccounts = store.accounts.filter((a) => a.userId === uid && !a.archived);
    if (!userAccounts.some((a) => a.id === payload.accountId)) {
      throw new Error('Selected account not found.');
    }

    const userCats = store.categories.filter((c) => c.userId === uid);
    const kind = payload.type === 'INCOME' || payload.type === 'REFUND' ? 'INCOME' : 'EXPENSE';
    const merchant = (payload.merchant.trim() || 'Merchant').slice(0, 160);
    const description = (payload.description.trim() || merchant).slice(0, 300);
    const date = isoDate(payload.date);
    const referenceNumber = payload.referenceNumber?.trim()
      ? payload.referenceNumber.trim().slice(0, 80)
      : undefined;

    const categoryId =
      payload.categoryId ||
      suggestCategoryForText(userCats, `${merchant} ${description}`, kind);

    let splits: TransactionRecord['splits'];
    if (Array.isArray(payload.splits) && payload.splits.length > 0) {
      splits = payload.splits.map((s) => ({
        id: generateId('spl'),
        categoryId: String(s.categoryId ?? '').trim(),
        amountPaise: toPaise(s.amountInr),
        note: s.note ? String(s.note).trim().slice(0, 160) : undefined,
      }));
      if (splits.some((s) => !s.categoryId || s.amountPaise <= 0)) {
        throw new Error('Each split row must have a category and an amount greater than ₹0.');
      }
      const splitSum = splits.reduce((acc, s) => acc + s.amountPaise, 0);
      if (splitSum !== amountPaise) {
        throw new Error('Split category amounts must equal the transaction total.');
      }
    }

    const dup = detectDuplicateTransaction(
      store.transactions.filter((t) => t.userId === uid),
      {
        accountId: payload.accountId,
        amountPaise,
        date,
        referenceNumber,
        merchant,
      }
    );

    const tx: TransactionRecord = {
      id: generateId('tx'),
      userId: uid,
      accountId: payload.accountId,
      type: payload.type,
      amountPaise,
      currency: 'INR',
      date,
      time: validTransactionTime(payload.time),
      categoryId: splits ? undefined : categoryId,
      splits,
      description,
      merchant,
      paymentMethod: (payload.paymentMethod.trim() || 'UPI').slice(0, 80),
      referenceNumber,
      tags: Array.isArray(payload.tags) ? payload.tags.map(String).slice(0, 20) : [],
      notes: (payload.notes ?? '').slice(0, 500),
      source: 'MANUAL',
      isDuplicateWarning: dup.isDuplicate,
      createdAt: new Date().toISOString(),
    };
    const entries = buildLedgerForTransaction(tx);

    let alertNotif: NotificationItem | null = null;
    if (tx.type === 'EXPENSE' && amountPaise >= 1500000) {
      alertNotif = {
        id: generateId('ntf'),
        userId: uid,
        category: 'TRANSACTION',
        severity: 'WARNING',
        title: `Large expense recorded: ${formatInr(amountPaise)}`,
        message: `${merchant} on ${date} exceeded your ₹15,000 single-transaction alert threshold.`,
        read: false,
        createdAt: new Date().toISOString(),
      };
    }

    const budgetNotifs =
      tx.type === 'EXPENSE'
        ? evaluateBudgetLimitNotifications(
            { ...store, transactions: [...store.transactions, tx] },
            uid,
            { monthKey: date.slice(0, 7) }
          )
        : [];

    const ops: Array<(batch: WriteBatch) => void> = [
      (b) => b.set(doc(db, 'users', uid, 'transactions', tx.id), toTransactionDoc(tx, true)),
      ...entries.map(
        (e) => (b: WriteBatch) =>
          b.set(doc(db, 'users', uid, 'ledgerEntries', e.id), toLedgerEntryDoc(e))
      ),
    ];
    if (alertNotif) {
      ops.push((b) =>
        b.set(
          doc(db, 'users', uid, 'notifications', alertNotif!.id),
          toNotificationDoc(alertNotif!, true)
        )
      );
    }
    for (const bn of budgetNotifs) {
      ops.push((b) =>
        b.set(doc(db, 'users', uid, 'notifications', bn.id), toNotificationDoc(bn, true))
      );
    }

    await commitOperationsInChunks(uid, ops, `transactions/${tx.id}`);

    store.transactions.push(tx);
    store.ledgerEntries.push(...entries);
    if (alertNotif) {
      store.notifications.unshift(alertNotif);
    }
    if (budgetNotifs.length > 0) {
      store.notifications.unshift(...budgetNotifs);
    }

    return {
      transaction: tx,
      duplicateWarning: dup.isDuplicate ? dup.reason ?? null : null,
    };
  },

  async updateTransaction(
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
  ): Promise<{ transaction: TransactionRecord }> {
    const { uid, store } = await ensureStoreLoaded();
    const tx = store.transactions.find((t) => t.id === id && t.userId === uid);
    if (!tx) throw new Error('Transaction not found.');
    if (tx.type === 'GOAL_FUNDING') throw new Error('Manage goal funding from the Goals screen.');

    const patch: Record<string, unknown> = {
      updatedAt: serverTimestamp(),
    };
    if (payload.time !== undefined) {
      const time = validTransactionTime(payload.time);
      tx.time = time;
      patch.time = time ?? deleteField();
    }

    if (typeof payload.accountId === 'string' && payload.accountId.trim()) {
      const nextAccountId = payload.accountId.trim().slice(0, 128);
      const nextAccount = store.accounts.find(
        (a) => a.id === nextAccountId && a.userId === uid && !a.archived
      );
      if (!nextAccount) {
        throw new Error('Selected account not found.');
      }
      if (nextAccountId !== tx.accountId) {
        tx.accountId = nextAccountId;
        patch.accountId = nextAccountId;
      }
    }

    if (
      typeof payload.toAccountId === 'string' &&
      payload.toAccountId.trim() &&
      (tx.type === 'TRANSFER' || tx.type === 'CREDIT_CARD_PAYMENT')
    ) {
      const nextToAccountId = payload.toAccountId.trim().slice(0, 128);
      const nextToAccount = store.accounts.find(
        (a) => a.id === nextToAccountId && a.userId === uid && !a.archived
      );
      if (!nextToAccount) {
        throw new Error('Selected destination account not found.');
      }
      if (nextToAccountId !== tx.toAccountId) {
        tx.toAccountId = nextToAccountId;
        patch.toAccountId = nextToAccountId;
      }
    }

    let nextAmountPaise = tx.amountPaise;
    if (payload.amountInr !== undefined) {
      const paise = toPaise(payload.amountInr);
      if (paise <= 0) {
        throw new Error('Transaction amount must be greater than ₹0.');
      }
      nextAmountPaise = paise;
      patch.amountPaise = paise;
    }

    let nextSplits = tx.splits;
    if (payload.splits === null || (Array.isArray(payload.splits) && payload.splits.length === 0)) {
      nextSplits = undefined;
      patch.splits = deleteField();
    } else if (Array.isArray(payload.splits) && payload.splits.length > 0) {
      const parsedSplits = payload.splits.slice(0, 20).map((s) => ({
        id: generateId('spl'),
        categoryId: String(s.categoryId ?? '').trim(),
        amountPaise: toPaise(s.amountInr),
        note: s.note ? String(s.note).trim().slice(0, 160) : undefined,
      }));
      if (parsedSplits.some((s) => !s.categoryId || s.amountPaise <= 0)) {
        throw new Error('Each split row must have a category and an amount greater than ₹0.');
      }
      const splitSum = parsedSplits.reduce((acc, s) => acc + s.amountPaise, 0);
      if (splitSum !== nextAmountPaise) {
        throw new Error('Split category amounts must equal the transaction total.');
      }
      nextSplits = parsedSplits;
      patch.splits = parsedSplits.map((s) => {
        const item: Record<string, unknown> = {
          id: s.id,
          categoryId: s.categoryId,
          amountPaise: s.amountPaise,
        };
        if (s.note) item.note = s.note;
        return item;
      });
    } else if (tx.splits && tx.splits.length > 0) {
      const existingSplitSum = tx.splits.reduce((acc, s) => acc + s.amountPaise, 0);
      if (existingSplitSum !== nextAmountPaise) {
        throw new Error('Update category splits to match the new total.');
      }
    }

    tx.amountPaise = nextAmountPaise;
    tx.splits = nextSplits;

    if (typeof payload.date === 'string' && payload.date) {
      tx.date = isoDate(payload.date, tx.date);
      patch.date = tx.date;
    }
    if (typeof payload.merchant === 'string') {
      tx.merchant = payload.merchant.trim().slice(0, 160);
      patch.merchant = tx.merchant;
    }
    if (typeof payload.description === 'string') {
      tx.description = payload.description.trim().slice(0, 300);
      patch.description = tx.description;
    }
    if (nextSplits && nextSplits.length > 0) {
      tx.categoryId = nextSplits[0].categoryId.slice(0, 128);
      patch.categoryId = tx.categoryId;
    } else if (typeof payload.categoryId === 'string' && payload.categoryId) {
      tx.categoryId = payload.categoryId.slice(0, 128);
      patch.categoryId = tx.categoryId;
    }
    if (typeof payload.paymentMethod === 'string' && payload.paymentMethod.trim()) {
      tx.paymentMethod = payload.paymentMethod.trim().slice(0, 80);
      patch.paymentMethod = tx.paymentMethod;
    }
    if (typeof payload.notes === 'string') {
      tx.notes = payload.notes.slice(0, 500);
      patch.notes = tx.notes;
    }
    if (Array.isArray(payload.tags)) {
      tx.tags = payload.tags.map((t) => String(t).trim().slice(0, 40)).filter(Boolean).slice(0, 20);
      patch.tags = tx.tags;
    }

    const oldLedgers = store.ledgerEntries.filter(
      (l) => l.transactionId === tx.id && l.userId === uid
    );
    const newLedgers = buildLedgerForTransaction(tx);

    const budgetNotifs =
      tx.type === 'EXPENSE'
        ? evaluateBudgetLimitNotifications(store, uid, { monthKey: tx.date.slice(0, 7) })
        : [];

    const ops: Array<(batch: WriteBatch) => void> = [
      (b) => b.update(doc(db, 'users', uid, 'transactions', tx.id), patch),
      ...oldLedgers.map(
        (l) => (b: WriteBatch) => b.delete(doc(db, 'users', uid, 'ledgerEntries', l.id))
      ),
      ...newLedgers.map(
        (nl) => (b: WriteBatch) =>
          b.set(doc(db, 'users', uid, 'ledgerEntries', nl.id), toLedgerEntryDoc(nl))
      ),
      ...budgetNotifs.map(
        (bn) => (b: WriteBatch) =>
          b.set(doc(db, 'users', uid, 'notifications', bn.id), toNotificationDoc(bn, true))
      ),
    ];

    await commitOperationsInChunks(uid, ops, `transactions/${tx.id}`);

    store.ledgerEntries = store.ledgerEntries.filter((l) => l.transactionId !== tx.id);
    store.ledgerEntries.push(...newLedgers);
    if (budgetNotifs.length > 0) {
      store.notifications.unshift(...budgetNotifs);
    }
    return { transaction: tx };
  },

  async deleteTransaction(id: string): Promise<{ deleted: boolean }> {
    const { uid, store } = await ensureStoreLoaded();
    const tx = store.transactions.find((t) => t.id === id && t.userId === uid);
    if (!tx) throw new Error('Transaction not found.');
    if (tx.type === 'GOAL_FUNDING') throw new Error('Undo this funding from the Goals screen.');

    const linkedLedgers = store.ledgerEntries.filter(
      (l) => l.transactionId === id && l.userId === uid
    );
    const active = doc(db, 'users', uid, 'transactions', id);
    const archived = doc(db, 'users', uid, 'transactions', 'recycle_' + id);
    await runTransaction(db, async batch => {
      const current = await batch.get(active);
      if (!current.exists() || (await batch.get(archived)).exists()) throw new Error('Refresh the ledger before deleting.');
      batch.set(archived, { ...current.data(), id: archived.id, createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
      batch.delete(active);
      for (const entry of linkedLedgers) batch.delete(doc(db, 'users', uid, 'ledgerEntries', entry.id));
    });
    (store.recycled ??= []).push(tx);
    store.transactions = store.transactions.filter((t) => t.id !== id);
    store.ledgerEntries = store.ledgerEntries.filter((l) => l.transactionId !== id);
    return { deleted: true };
  },

  async recycled() {
    return (await ensureStoreLoaded()).store.recycled ?? [];
  },

  async manageRecycled(id: string, action: 'restore' | 'purge') {
    const { uid, store } = await ensureStoreLoaded();
    const tx = store.recycled?.find(t => t.id === id);
    if (!tx) throw new Error('Entry no longer in bin.');
    const active = doc(db, 'users', uid, 'transactions', id);
    const archived = doc(db, 'users', uid, 'transactions', 'recycle_' + id);
    await runTransaction(db, async batch => {
      const saved = await batch.get(archived);
      if (!saved.exists()) throw new Error('Entry no longer in bin.');
      if (action === 'restore') {
        if ((await batch.get(active)).exists()) throw new Error('Already in the ledger.');
        const record = { ...saved.data(), id } as TransactionRecord;
        for (const key of [record.accountId, record.toAccountId]) {
          if (key && !(await batch.get(doc(db, 'users', uid, 'accounts', key))).exists()) throw new Error('Original account unavailable.');
        }
        batch.set(active, { ...saved.data(), id, createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
        for (const entry of buildLedgerForTransaction(record)) {
          batch.set(doc(db, 'users', uid, 'ledgerEntries', entry.id), toLedgerEntryDoc(entry));
        }
      }
      batch.delete(archived);
    });
    clearFirestoreCache();
  },

  // --- Categories ---
  async getCategories(): Promise<{ categories: CategoryRecord[] }> {
    const { uid, store } = await ensureStoreLoaded();
    return { categories: store.categories.filter((c) => c.userId === uid) };
  },

  async updateCategoryKeywords(id: string, keywords: string[]): Promise<{ category: CategoryRecord }> {
    const { uid, store } = await ensureStoreLoaded();
    const category = store.categories.find(c => c.id === id && c.userId === uid);
    if (!category) throw new Error('Category not found.');
    const cleaned = [...new Set(keywords.map(k => k.trim().toLowerCase()).filter(Boolean))];
    if (cleaned.length > 40 || cleaned.some(k => k.length > 60)) throw new Error('Use up to 40 keywords of 60 characters each.');
    markLocalFirestoreWrite();
    await updateDoc(doc(db, 'users', uid, 'categories', id), { merchantKeywords: cleaned });
    category.merchantKeywords = cleaned;
    return { category: { ...category } };
  },

  async createCategory(payload: {
    name: string;
    kind: 'INCOME' | 'EXPENSE';
    color: string;
    merchantKeywords: string[];
  }): Promise<{ category: CategoryRecord }> {
    const { uid, store } = await ensureStoreLoaded();
    const name = payload.name.trim();
    if (!name) throw new Error('Category name is required.');

    const cat: CategoryRecord = {
      id: generateId('cat'),
      userId: uid,
      name: name.slice(0, 80),
      kind: payload.kind === 'INCOME' ? 'INCOME' : 'EXPENSE',
      color: (payload.color || '#64748B').slice(0, 32),
      icon: 'Tag',
      merchantKeywords: (payload.merchantKeywords ?? [])
        .map((k) => k.trim().slice(0, 60))
        .filter(Boolean)
        .slice(0, 40),
      isDefault: false,
    };

    const path = `users/${uid}/categories/${cat.id}`;
    markLocalFirestoreWrite();
    try {
      await setDoc(doc(db, 'users', uid, 'categories', cat.id), toCategoryDoc(cat));
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, path);
    }

    store.categories.push(cat);
    return { category: cat };
  },

  // --- SMS & CSV Imports ---
  async parseSms(rawText: string): Promise<{ candidates: ParsedSmsCandidate[] }> {
    const { uid, store } = await ensureStoreLoaded();
    const user = store.users.find((u) => u.id === uid);
    if (!user?.preferences.smsDetectionConsent) {
      throw new Error('SMS parsing is paused in Settings. Enable SMS consent to parse alerts.');
    }
    const candidates = parseSmsMessages(
      rawText,
      store.accounts.filter((a) => a.userId === uid && !a.archived),
      store.categories.filter((c) => c.userId === uid),
      store.transactions.filter((t) => t.userId === uid)
    );
    return { candidates };
  },

  async parseCsv(
    csvText: string,
    accountId: string
  ): Promise<{ rows: CsvImportCandidate[] }> {
    const { uid, store } = await ensureStoreLoaded();
    const rows = parseCsvStatement(
      csvText,
      accountId,
      store.categories.filter((c) => c.userId === uid),
      store.transactions.filter((t) => t.userId === uid)
    );
    return { rows };
  },

  async commitImport(payload: {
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
  }): Promise<{ importedCount: number; duplicatesSkipped: number }> {
    const { uid, store } = await ensureStoreLoaded();
    if (!Array.isArray(payload.records) || payload.records.length === 0) {
      throw new Error('No records selected for import.');
    }

    const existingTxs = store.transactions.filter((t) => t.userId === uid);
    const cats = store.categories.filter((c) => c.userId === uid);
    const newTxs: TransactionRecord[] = [];
    const newLedgers: LedgerEntry[] = [];
    let duplicatesSkipped = 0;

    for (const r of payload.records) {
      const amountPaise = Math.round(Number(r.amountPaise) || 0);
      if (amountPaise <= 0 || !r.accountId) continue;
      const date = isoDate(r.date);
      const merchant = (r.merchant || 'Merchant').slice(0, 160);
      const description = (r.description || merchant).slice(0, 300);

      const dup = detectDuplicateTransaction([...existingTxs, ...newTxs], {
        accountId: r.accountId,
        amountPaise,
        date,
        referenceNumber: r.referenceNumber,
        merchant,
      });

      if (dup.isDuplicate && !r.forceImport) {
        duplicatesSkipped++;
        continue;
      }

      const tx: TransactionRecord = {
        id: generateId('tx'),
        userId: uid,
        accountId: r.accountId,
        type: r.type === 'INCOME' ? 'INCOME' : 'EXPENSE',
        amountPaise,
        currency: 'INR',
        date,
        categoryId:
          r.categoryId ||
          suggestCategoryForText(cats, `${merchant} ${description}`, r.type),
        description,
        merchant,
        paymentMethod: payload.source === 'SMS' ? 'UPI / SMS' : 'Bank Transfer',
        referenceNumber: r.referenceNumber?.trim()
          ? r.referenceNumber.trim().slice(0, 80)
          : undefined,
        tags: [payload.source === 'SMS' ? 'SMS Import' : 'CSV Import'],
        notes: 'Verified and imported by user',
        source: payload.source === 'SMS' ? 'SMS_IMPORT' : 'CSV_IMPORT',
        createdAt: new Date().toISOString(),
      };
      newTxs.push(tx);
      newLedgers.push(...buildLedgerForTransaction(tx));
    }

    const batchRecord: ImportBatchRecord = {
      id: generateId('imp'),
      userId: uid,
      source: payload.source,
      fileName: payload.fileName ? payload.fileName.slice(0, 200) : undefined,
      totalParsed: payload.records.length,
      importedCount: newTxs.length,
      duplicatesSkipped,
      createdAt: new Date().toISOString(),
    };

    const snapshotStore = {
      ...store,
      transactions: [...store.transactions, ...newTxs],
    };
    const expenseMonths = Array.from(
      new Set(newTxs.filter((t) => t.type === 'EXPENSE').map((t) => t.date.slice(0, 7)))
    );
    const budgetNotifs: NotificationItem[] = [];
    for (const mKey of expenseMonths) {
      budgetNotifs.push(
        ...evaluateBudgetLimitNotifications(
          { ...snapshotStore, notifications: [...budgetNotifs, ...store.notifications] },
          uid,
          { monthKey: mKey }
        )
      );
    }

    const ops: Array<(batch: WriteBatch) => void> = [
      ...newTxs.map(
        (tx) => (b: WriteBatch) =>
          b.set(doc(db, 'users', uid, 'transactions', tx.id), toTransactionDoc(tx, true))
      ),
      ...newLedgers.map(
        (le) => (b: WriteBatch) =>
          b.set(doc(db, 'users', uid, 'ledgerEntries', le.id), toLedgerEntryDoc(le))
      ),
      ...budgetNotifs.map(
        (bn) => (b: WriteBatch) =>
          b.set(doc(db, 'users', uid, 'notifications', bn.id), toNotificationDoc(bn, true))
      ),
      (b) =>
        b.set(
          doc(db, 'users', uid, 'importBatches', batchRecord.id),
          toImportBatchDoc(batchRecord)
        ),
    ];

    await commitOperationsInChunks(uid, ops, 'imports');

    store.transactions.push(...newTxs);
    store.ledgerEntries.push(...newLedgers);
    store.importBatches.unshift(batchRecord);
    if (budgetNotifs.length > 0) {
      store.notifications.unshift(...budgetNotifs);
    }

    return { importedCount: newTxs.length, duplicatesSkipped };
  },

  async getImportBatches(): Promise<{ batches: ImportBatchRecord[] }> {
    const { uid, store } = await ensureStoreLoaded();
    const batches = store.importBatches
      .filter((b) => b.userId === uid)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    return { batches };
  },

  // --- Budgets ---
  async getBudgets(): Promise<{
    budgets: BudgetRecord[];
    recommendations: BudgetRecommendation[];
  }> {
    const { uid, store } = await ensureStoreLoaded();
    return {
      budgets: store.budgets.filter((b) => b.userId === uid),
      recommendations: buildBudgetRecommendations(store, uid),
    };
  },

  async saveBudget(payload: {
    name: string;
    monthKey: string;
    totalLimitInr: number;
    carryOverUnused: boolean;
    categoryLimits: Array<{ categoryId: string; limitInr: number }>;
  }): Promise<{ budget: BudgetRecord }> {
    const { uid, store } = await ensureStoreLoaded();
    const name = (payload.name.trim() || 'Monthly Core Budget').slice(0, 120);
    const monthKey = (payload.monthKey || new Date().toISOString().slice(0, 7)).slice(0, 10);
    const totalLimitPaise = toPaise(payload.totalLimitInr);
    if (totalLimitPaise <= 0) {
      throw new Error('Total monthly budget limit must be positive.');
    }

    const categoryLimits: BudgetCategoryLimit[] = Array.isArray(payload.categoryLimits)
      ? payload.categoryLimits.slice(0, 50).map((c) => ({
          categoryId: String(c.categoryId),
          limitPaise: toPaise(c.limitInr),
        }))
      : [];

    const existing = store.budgets.find((b) => b.userId === uid && b.monthKey === monthKey);
    if (existing) {
      const budget = { ...existing, name, totalLimitPaise, carryOverUnused: Boolean(payload.carryOverUnused), categoryLimits };
      const budgets = store.budgets.map(b => b === existing ? budget : b);
      const alerts = evaluateBudgetLimitNotifications({ ...store, budgets }, uid, { monthKey });
      const batch = writeBatch(db);
      batch.update(doc(db,'users',uid,'budgets',budget.id), {
        name, totalLimitPaise, carryOverUnused: budget.carryOverUnused, categoryLimits, updatedAt: serverTimestamp(),
      });
      for (const alert of alerts) {
        batch.set(doc(db,'users',uid,'notifications',alert.id),toNotificationDoc(alert,true));
      }
      markLocalFirestoreWrite();
      await batch.commit();
      store.budgets = budgets;
      store.notifications.unshift(...alerts);
      return { budget };
    }

    const budget: BudgetRecord = {
      id: generateId('bud'),
      userId: uid,
      name,
      period: 'MONTHLY',
      monthKey,
      totalLimitPaise,
      carryOverUnused: Boolean(payload.carryOverUnused),
      categoryLimits,
      createdAt: new Date().toISOString(),
    };

    const budgetNotifs = evaluateBudgetLimitNotifications(
      { ...store, budgets: [...store.budgets, budget] },
      uid,
      { monthKey }
    );

    const ops: Array<(batch: WriteBatch) => void> = [
      (b) => b.set(doc(db, 'users', uid, 'budgets', budget.id), toBudgetDoc(budget, true)),
      ...budgetNotifs.map(
        (bn) => (b: WriteBatch) =>
          b.set(doc(db, 'users', uid, 'notifications', bn.id), toNotificationDoc(bn, true))
      ),
    ];
    await commitOperationsInChunks(uid, ops, `budgets/${budget.id}`);

    store.budgets.push(budget);
    if (budgetNotifs.length > 0) {
      store.notifications.unshift(...budgetNotifs);
    }
    return { budget };
  },

  async deleteBudget(id: string): Promise<{ deleted: boolean }> {
    const { uid, store } = await ensureStoreLoaded();
    if (!store.budgets.some(b => b.id === id && b.userId === uid)) throw new Error('Budget not found.');
    markLocalFirestoreWrite();
    await deleteDoc(doc(db, 'users', uid, 'budgets', id));
    store.budgets = store.budgets.filter(b => !(b.id === id && b.userId === uid));
    return { deleted: true };
  },

  // --- Analytics, Insights, Forecast, Health Score ---
  async getAnalytics(
    range: TimeRangePreset = '3m',
    start?: string,
    end?: string
  ): Promise<AnalyticsResponse> {
    const { uid, store } = await ensureStoreLoaded();
    return buildAnalytics(store, uid, range, start, end);
  },

  async getInsights(): Promise<{ insights: FinancialInsight[] }> {
    const { uid, store } = await ensureStoreLoaded();
    return { insights: buildExplainableInsights(store, uid) };
  },

  async getForecast(): Promise<{ forecast: ForecastSummary }> {
    const { uid, store } = await ensureStoreLoaded();
    return { forecast: buildForecast(store, uid) };
  },

  async getHealthScore(): Promise<{ healthScore: FinancialHealthScore }> {
    const { uid, store } = await ensureStoreLoaded();
    return { healthScore: buildHealthScore(store, uid) };
  },

  async getAssistantContext(): Promise<AssistantGroundedContext> {
    const { uid, store } = await ensureStoreLoaded();
    return buildAssistantContextPayload(store, uid);
  },

  async getBudgetAdvisorContext(): Promise<BudgetAdvisorContextPayload> {
    const { uid, store } = await ensureStoreLoaded();
    return buildBudgetAdvisorContextPayload(store, uid);
  },

  // --- Scenarios ---
  async getScenarios(): Promise<{ scenarios: ScenarioResult[] }> {
    const { uid, store } = await ensureStoreLoaded();
    const scenarios = store.scenarios
      .filter((s) => s.userId === uid)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    return { scenarios };
  },

  async runScenario(payload: {
    name: string;
    scenarioType: ScenarioInput['scenarioType'];
    amountInr?: number;
    monthlyDeltaInr?: number;
    durationMonths?: number;
    salaryChangePct?: number;
    save?: boolean;
  }): Promise<{ scenario: ScenarioResult }> {
    const { uid, store } = await ensureStoreLoaded();
    const input: ScenarioInput = {
      name: (payload.name.trim() || 'Custom Financial Scenario').slice(0, 120),
      scenarioType: payload.scenarioType,
      amountPaise: payload.amountInr ? toPaise(payload.amountInr) : 0,
      monthlyDeltaPaise: payload.monthlyDeltaInr ? toPaise(payload.monthlyDeltaInr) : 0,
      durationMonths: payload.durationMonths ? Number(payload.durationMonths) : 6,
      salaryChangePct: payload.salaryChangePct ? Number(payload.salaryChangePct) : undefined,
    };

    const result = runSimulation(store, uid, input);
    if (payload.save !== false) {
      const path = `users/${uid}/scenarios/${result.id}`;
      markLocalFirestoreWrite();
      try {
        await setDoc(doc(db, 'users', uid, 'scenarios', result.id), toScenarioDoc(result));
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, path);
      }
      store.scenarios.unshift(result);
    }
    return { scenario: result };
  },

  async deleteScenario(id: string): Promise<{ deleted: boolean }> {
    const { uid, store } = await ensureStoreLoaded();
    const path = `users/${uid}/scenarios/${id}`;
    markLocalFirestoreWrite();
    try {
      await deleteDoc(doc(db, 'users', uid, 'scenarios', id));
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, path);
    }
    store.scenarios = store.scenarios.filter((s) => !(s.id === id && s.userId === uid));
    return { deleted: true };
  },

  // --- Savings Goals ---
  async getGoals(): Promise<{ goals: SavingsGoalRecord[] }> {
    const { uid, store } = await ensureStoreLoaded();
    return { goals: store.goals.filter((g) => g.userId === uid) };
  },

  async createGoal(payload: {
    name: string;
    goalType: SavingsGoalRecord['goalType'];
    targetAmountInr: number;
    savedAmountInr: number;
    targetDate: string;
  }): Promise<{ goal: SavingsGoalRecord }> {
    const { uid, store } = await ensureStoreLoaded();
    const name = payload.name.trim();
    const targetAmountPaise = toPaise(payload.targetAmountInr);
    const savedAmountPaise = toPaise(payload.savedAmountInr ?? 0);
    const targetDate = payload.targetDate;

    const invalid = goalError(name,targetAmountPaise,savedAmountPaise,targetDate,walletDate());
    if (invalid) throw new Error(invalid);

    const goal: SavingsGoalRecord = {
      id: generateId('goal'),
      userId: uid,
      name: name.slice(0, 120),
      goalType: payload.goalType ?? 'GENERAL',
      targetAmountPaise,
      savedAmountPaise,
      targetDate,
      contributions: [],
      createdAt: new Date().toISOString(),
    };

    const path = `users/${uid}/goals/${goal.id}`;
    markLocalFirestoreWrite();
    try {
      await setDoc(doc(db, 'users', uid, 'goals', goal.id), toGoalDoc(goal, true));
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, path);
    }

    store.goals.push(goal);
    return { goal };
  },

  async updateGoal(id: string, payload: Parameters<typeof updatedGoalDetails>[1]): Promise<{ goal: SavingsGoalRecord }> {
    const { uid, store } = await ensureStoreLoaded();
    const cached = store.goals.find(g => g.id === id && g.userId === uid);
    if (!cached) throw new Error('Goal not found.');
    markLocalFirestoreWrite();
    const goal = await runTransaction(db, async batch => {
      const ref = doc(db, 'users', uid, 'goals', id);
      const live = await batch.get(ref);
      if (!live.exists() || live.data().userId !== uid) throw new Error('Goal not found.');
      const current = { ...cached, savedAmountPaise: live.data().savedAmountPaise, contributions: live.data().contributions };
      const details = updatedGoalDetails(current, payload, walletDate());
      batch.update(ref, { ...details, updatedAt: serverTimestamp() });
      return { ...current, ...details };
    });
    clearFirestoreCache();
    return { goal };
  },

  async contributeGoal(
    id: string,
    payload: { amountInr: number; accountId: string; note: string; date?: string; time?: string; paymentMethod?: string }
  ): Promise<{ goal: SavingsGoalRecord }> {
    const { uid, store } = await ensureStoreLoaded();
    const goal = store.goals.find((g) => g.id === id && g.userId === uid);
    if (!goal) throw new Error('Savings goal not found.');

    const amountPaise = toPaise(payload.amountInr);
    if (amountPaise <= 0) {
      throw new Error('Contribution amount must be positive.');
    }

    const accountId = payload.accountId || '';
    if (!accountId || !store.accounts.some(a=>a.id===accountId && a.userId===uid && !a.archived && a.type!=='CREDIT_CARD')) {
      throw new Error('Select an active savings source.');
    }
    const entry = { id:generateId('gc'),goalId:id,accountId,amountPaise,transactionId:generateId('tx'),...goalContributionDetails(payload, walletDate()),
      note:(payload.note.trim() || 'Goal contribution').slice(0,200) };
    const ref = doc(db,'users',uid,'goals',id);
    markLocalFirestoreWrite();
    const result = await runTransaction(db,async batch=>{
      const live = await batch.get(ref);
      if (!live.exists() || live.data().userId!==uid) throw new Error('Goal no longer available.');
      const source = await batch.get(doc(db,'users',uid,'accounts',accountId));
      if (!source.exists() || source.data().userId !== uid || source.data().archived || source.data().type === 'CREDIT_CARD') {
        throw new Error('Select an active savings source.');
      }
      const saved = recordSavings({...goal,savedAmountPaise:live.data().savedAmountPaise,
        contributions:live.data().contributions},entry);
      batch.update(ref,{savedAmountPaise:saved.savedAmountPaise,contributions:saved.contributions,updatedAt:serverTimestamp()});
      const tx = goalFundingTransaction(saved, entry, entry.transactionId);
      const ledgers = buildLedgerForTransaction(tx);
      batch.set(doc(db,'users',uid,'transactions',tx.id),toTransactionDoc(tx,true));
      for (const ledger of ledgers) {
        batch.set(doc(db,'users',uid,'ledgerEntries',ledger.id),toLedgerEntryDoc(ledger));
      }
      let notice: NotificationItem | undefined;
      if (saved.savedAmountPaise===saved.targetAmountPaise) {
        notice = {id:generateId('ntf'),userId:uid,category:'SAVINGS',severity:'SUCCESS',
          title:'Goal achieved: '+saved.name,message:'You reached your savings target.',read:false,createdAt:new Date().toISOString()};
        batch.set(doc(db,'users',uid,'notifications',notice.id),toNotificationDoc(notice,true));
      }
      return { goal:saved, tx, ledgers, notice };
    });
    cacheGoalFunding(store, result.goal, result.tx, result.ledgers, result.notice);
    return {goal:result.goal};
  },

  async linkLegacyGoalFunding(id: string, contributionId: string, accountId: string): Promise<{ goal: SavingsGoalRecord }> {
    const { uid, store } = await ensureStoreLoaded();
    const cached = store.goals.find(g => g.id === id && g.userId === uid);
    if (!cached) throw new Error('Goal not found.');
    const transactionId = 'tx_goal_' + contributionId;
    markLocalFirestoreWrite();
    const result = await runTransaction(db, async batch => {
      const ref = doc(db,'users',uid,'goals',id);
      const live = await batch.get(ref);
      const account = await batch.get(doc(db,'users',uid,'accounts',accountId));
      const txRef = doc(db,'users',uid,'transactions',transactionId);
      const ledgerRef = doc(db,'users',uid,'ledgerEntries','goal_' + transactionId);
      const existingTx = await batch.get(txRef), existingLedger = await batch.get(ledgerRef);
      if (!live.exists() || live.data().userId !== uid) throw new Error('Goal not found.');
      if (!account.exists() || account.data().userId !== uid || account.data().archived || account.data().type === 'CREDIT_CARD') {
        throw new Error('Select an active savings source.');
      }
      if (existingTx.exists() || existingLedger.exists()) throw new Error('This debit is already recorded.');
      const { entry, goal } = linkLegacyGoalFunding({ ...cached, savedAmountPaise:live.data().savedAmountPaise,
        contributions:live.data().contributions } as SavingsGoalRecord,
        contributionId, accountId, transactionId);
      const tx = goalFundingTransaction(goal, entry, transactionId);
      const ledgers = buildLedgerForTransaction(tx);
      batch.update(ref, { contributions:goal.contributions, updatedAt:serverTimestamp() });
      batch.set(txRef, toTransactionDoc(tx,true));
      for (const ledger of ledgers) batch.set(ledgerRef, toLedgerEntryDoc(ledger));
      return { goal, tx, ledgers };
    });
    cacheGoalFunding(store, result.goal, result.tx, result.ledgers);
    return { goal:result.goal };
  },

  async undoGoalFunding(id: string, contributionId: string): Promise<{ goal: SavingsGoalRecord }> {
    const { uid, store } = await ensureStoreLoaded();
    const cached = store.goals.find(g => g.id === id && g.userId === uid);
    if (!cached) throw new Error('Goal not found.');
    const ref = doc(db,'users',uid,'goals',id);
    const goal = await runTransaction(db, async batch => {
      const live = await batch.get(ref);
      if (!live.exists() || live.data().userId !== uid) throw new Error('Goal not found.');
      const { entry, goal: next } = removeGoalFunding({...cached, savedAmountPaise:live.data().savedAmountPaise,
        contributions:live.data().contributions}, contributionId);
      const txRef = doc(db,'users',uid,'transactions',entry.transactionId!);
      const ledgerRef = doc(db,'users',uid,'ledgerEntries','goal_' + entry.transactionId);
      const tx = await batch.get(txRef), ledger = await batch.get(ledgerRef);
      if (!tx.exists() || !ledger.exists() || tx.data().type !== 'GOAL_FUNDING' ||
          ledger.data().transactionId !== entry.transactionId || ledger.data().debitPaise !== entry.amountPaise) {
        throw new Error('Funding debit is unavailable. Refresh and try again.');
      }
      batch.update(ref,{savedAmountPaise:next.savedAmountPaise,contributions:next.contributions,updatedAt:serverTimestamp()});
      batch.delete(txRef); batch.delete(ledgerRef);
      return next;
    });
    clearFirestoreCache();
    return { goal };
  },

  async deleteGoal(id: string): Promise<{ deleted: boolean }> {
    const { uid, store } = await ensureStoreLoaded();
    const path = `users/${uid}/goals/${id}`;
    markLocalFirestoreWrite();
    try {
      await runTransaction(db, async batch => {
        const ref = doc(db, 'users', uid, 'goals', id);
        const live = await batch.get(ref);
        if (!live.exists()) throw new Error('Goal not found.');
        if ((live.data().contributions as SavingsGoalRecord['contributions']).some(c => c.transactionId)) {
          throw new Error('Undo funded contributions before deleting this goal.');
        }
        batch.delete(ref);
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, path);
    }
    store.goals = store.goals.filter((g) => !(g.id === id && g.userId === uid));
    return { deleted: true };
  },

  // --- Recurring Payments ---
  async getRecurring(): Promise<{ recurringPayments: RecurringPaymentRecord[] }> {
    const { uid, store } = await ensureStoreLoaded();
    return { recurringPayments: store.recurringPayments.filter((r) => r.userId === uid) };
  },

  async createRecurring(payload: {
    name: string;
    merchant: string;
    categoryId: string;
    accountId: string;
    amountInr: number;
    frequency: RecurringPaymentRecord['frequency'];
    nextDueDate: string;
    isEssential: boolean;
    paymentMethod: string;
  }): Promise<{ recurringPayment: RecurringPaymentRecord }> {
    const { uid, store } = await ensureStoreLoaded();
    const name = payload.name.trim();
    const amountPaise = toPaise(payload.amountInr);
    const nextDueDate = isoDate(payload.nextDueDate, '');
    const accountId =
      payload.accountId || store.accounts.find((a) => a.userId === uid && !a.archived)?.id || '';

    if (!accountId) {
      throw new Error('Please add an account first before scheduling a recurring payment.');
    }
    if (!name || amountPaise <= 0 || !nextDueDate) {
      throw new Error('Name, positive amount, and next due date are required.');
    }

    const rec: RecurringPaymentRecord = {
      id: generateId('rec'),
      userId: uid,
      name: name.slice(0, 120),
      merchant: (payload.merchant.trim() || name).slice(0, 120),
      categoryId: (payload.categoryId ?? '').slice(0, 128),
      accountId,
      amountPaise,
      frequency: payload.frequency ?? 'MONTHLY',
      nextDueDate,
      isEssential: Boolean(payload.isEssential),
      active: true,
      paymentMethod: (payload.paymentMethod.trim() || 'UPI Mandate').slice(0, 80),
    };

    const path = `users/${uid}/recurringPayments/${rec.id}`;
    markLocalFirestoreWrite();
    try {
      await setDoc(doc(db, 'users', uid, 'recurringPayments', rec.id), toRecurringDoc(rec, true));
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, path);
    }

    store.recurringPayments.push(rec);
    return { recurringPayment: rec };
  },

  async toggleRecurring(id: string): Promise<{ recurringPayment: RecurringPaymentRecord }> {
    const { uid, store } = await ensureStoreLoaded();
    const rec = store.recurringPayments.find((r) => r.id === id && r.userId === uid);
    if (!rec) throw new Error('Recurring payment not found.');

    const nextActive = !rec.active;
    const path = `users/${uid}/recurringPayments/${rec.id}`;
    markLocalFirestoreWrite();
    try {
      await updateDoc(doc(db, 'users', uid, 'recurringPayments', rec.id), {
        active: nextActive,
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }

    rec.active = nextActive;
    return { recurringPayment: rec };
  },

  async payRecurringNow(
    id: string
  ): Promise<{ transaction: TransactionRecord; recurringPayment: RecurringPaymentRecord }> {
    const { uid, store } = await ensureStoreLoaded();
    const rec = store.recurringPayments.find((r) => r.id === id && r.userId === uid);
    if (!rec || !rec.active) throw new Error('Recurring payment is missing or paused.');
    const account = store.accounts.find(
      (a) => a.id === rec.accountId && a.userId === uid && !a.archived
    );
    if (!account) {
      throw new Error('Linked payment account is archived or missing.');
    }

    const today = new Date().toISOString().slice(0, 10);
    const tx: TransactionRecord = {
      id: generateId('tx'),
      userId: uid,
      accountId: rec.accountId,
      type: 'EXPENSE',
      amountPaise: rec.amountPaise,
      currency: 'INR',
      date: today,
      categoryId: rec.categoryId || undefined,
      description: `${rec.name} (${rec.frequency.toLowerCase()} payment)`.slice(0, 300),
      merchant: rec.merchant.slice(0, 160),
      paymentMethod: rec.paymentMethod || 'UPI Mandate',
      tags: ['Recurring'],
      notes: 'Recurring schedule: '+rec.id,
      source: 'RECURRING',
      createdAt: new Date().toISOString(),
    };
    const entries = buildLedgerForTransaction(tx);

    const nextDueDate = nextRecurringDate(rec.nextDueDate, rec.frequency);

    const budgetNotifs = evaluateBudgetLimitNotifications(
      { ...store, transactions: [...store.transactions, tx] },
      uid,
      { monthKey: today.slice(0, 7) }
    );

    const ops: Array<(batch: WriteBatch) => void> = [
      (b) => b.set(doc(db, 'users', uid, 'transactions', tx.id), toTransactionDoc(tx, true)),
      ...entries.map(
        (e) => (b: WriteBatch) =>
          b.set(doc(db, 'users', uid, 'ledgerEntries', e.id), toLedgerEntryDoc(e))
      ),
      ...budgetNotifs.map(
        (bn) => (b: WriteBatch) =>
          b.set(doc(db, 'users', uid, 'notifications', bn.id), toNotificationDoc(bn, true))
      ),
      (b) =>
        b.update(doc(db, 'users', uid, 'recurringPayments', rec.id), {
          lastPaidDate: today,
          nextDueDate,
          updatedAt: serverTimestamp(),
        }),
    ];

    await commitOperationsInChunks(uid, ops, `recurringPayments/${rec.id}`);

    rec.lastPaidDate = today;
    rec.nextDueDate = nextDueDate;
    store.transactions.push(tx);
    store.ledgerEntries.push(...entries);
    if (budgetNotifs.length > 0) {
      store.notifications.unshift(...budgetNotifs);
    }
    return { transaction: tx, recurringPayment: rec };
  },

  // --- Notifications ---
  async getNotifications(): Promise<{ notifications: NotificationItem[] }> {
    const { uid, store } = await ensureStoreLoaded();
    const notifications = store.notifications
      .filter((n) => n.userId === uid)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    return { notifications };
  },

  async markNotificationsRead(): Promise<{ ok: boolean }> {
    const { uid, store } = await ensureStoreLoaded();
    const unread = store.notifications.filter((n) => n.userId === uid && !n.read);
    if (unread.length === 0) return { ok: true };

    const ops = unread.map(
      (n) => (b: WriteBatch) =>
        b.update(doc(db, 'users', uid, 'notifications', n.id), {
          read: true,
          updatedAt: serverTimestamp(),
        })
    );
    await commitOperationsInChunks(uid, ops, 'notifications');

    for (const n of unread) {
      n.read = true;
    }
    return { ok: true };
  },

  // --- CSV Export ---
  async downloadCsvReport(
    filters: { startDate?: string; endDate?: string; accountId?: string } = {}
  ): Promise<string> {
    const { uid, store } = await ensureStoreLoaded();
    let txs = store.transactions
      .filter((t) => t.userId === uid)
      .sort((a, b) => b.date.localeCompare(a.date));

    if (filters.startDate) txs = txs.filter((t) => t.date >= filters.startDate!);
    if (filters.endDate) txs = txs.filter((t) => t.date <= filters.endDate!);
    if (filters.accountId) {
      txs = txs.filter(
        (t) => t.accountId === filters.accountId || t.toAccountId === filters.accountId
      );
    }

    const accounts = store.accounts.filter((a) => a.userId === uid);
    const categories = store.categories.filter((c) => c.userId === uid);
    return buildTransactionsCsv(txs, accounts, categories);
  },

  // --- Demo Data Seeding (Explicit User Action Only, Idempotent) ---
  async loadDemoData(): Promise<{ seeded: boolean; user: UserProfile; message: string }> {
    const { uid, store } = await ensureStoreLoaded();
    const user = store.users.find((u) => u.id === uid);
    if (!user) throw new Error('User profile not found.');

    const alreadyHasDemo =
      store.accounts.some((a) => a.userId === uid && a.id.startsWith(DEMO_ID_PREFIX)) ||
      store.transactions.some((t) => t.userId === uid && t.id.startsWith(DEMO_ID_PREFIX));

    if (alreadyHasDemo) {
      return {
        seeded: false,
        user,
        message: 'Sample INR demo data is already loaded in your workspace.',
      };
    }

    const categories = store.categories.filter((c) => c.userId === uid);
    const bundle = buildDemoDatasetForUser(uid, categories);

    const nextStore: WalletDataStore = {
      ...store,
      accounts: [...store.accounts, ...bundle.accounts],
      transactions: [...store.transactions, ...bundle.transactions],
      ledgerEntries: [...store.ledgerEntries, ...bundle.ledgerEntries],
      budgets: [...store.budgets, ...bundle.budgets],
      goals: [...store.goals, ...bundle.goals],
      recurringPayments: [...store.recurringPayments, ...bundle.recurringPayments],
    };

    const cardNotifs = evaluateCreditCardDueNotifications(nextStore, uid);
    const budgetNotifs = evaluateBudgetLimitNotifications(
      { ...nextStore, notifications: [...store.notifications, ...cardNotifs] },
      uid,
      { monthKey: new Date().toISOString().slice(0, 7) }
    );
    const allNewNotifs = [...cardNotifs, ...budgetNotifs];

    const ops: Array<(batch: WriteBatch) => void> = [
      ...bundle.accounts.map(
        (a) => (b: WriteBatch) => b.set(doc(db, 'users', uid, 'accounts', a.id), toAccountDoc(a, true))
      ),
      ...bundle.transactions.map(
        (t) => (b: WriteBatch) =>
          b.set(doc(db, 'users', uid, 'transactions', t.id), toTransactionDoc(t, true))
      ),
      ...bundle.ledgerEntries.map(
        (l) => (b: WriteBatch) =>
          b.set(doc(db, 'users', uid, 'ledgerEntries', l.id), toLedgerEntryDoc(l))
      ),
      ...bundle.budgets.map(
        (bg) => (b: WriteBatch) =>
          b.set(doc(db, 'users', uid, 'budgets', bg.id), toBudgetDoc(bg, true))
      ),
      ...bundle.goals.map(
        (g) => (b: WriteBatch) => b.set(doc(db, 'users', uid, 'goals', g.id), toGoalDoc(g, true))
      ),
      ...bundle.recurringPayments.map(
        (r) => (b: WriteBatch) =>
          b.set(doc(db, 'users', uid, 'recurringPayments', r.id), toRecurringDoc(r, true))
      ),
      ...allNewNotifs.map(
        (n) => (b: WriteBatch) =>
          b.set(doc(db, 'users', uid, 'notifications', n.id), toNotificationDoc(n, true))
      ),
    ];

    await commitOperationsInChunks(uid, ops, 'demoSeed');

    if (user.preferences.monthlyIncomeTargetPaise === 0) {
      user.preferences = {
        ...user.preferences,
        monthlyIncomeTargetPaise: bundle.monthlyIncomeTargetPaise,
      };
      await syncUserPreferencesToFirestore(user);
    }

    store.accounts.push(...bundle.accounts);
    store.transactions.push(...bundle.transactions);
    store.ledgerEntries.push(...bundle.ledgerEntries);
    store.budgets.push(...bundle.budgets);
    store.goals.push(...bundle.goals);
    store.recurringPayments.push(...bundle.recurringPayments);
    if (allNewNotifs.length > 0) {
      store.notifications.unshift(...allNewNotifs);
    }

    return {
      seeded: true,
      user,
      message: 'Loaded sample Indian Rupee accounts, cards, transactions, budgets, and alerts.',
    };
  },

  async clearDemoData(): Promise<{ cleared: boolean; user: UserProfile; message: string }> {
    const { uid, store } = await ensureStoreLoaded();
    const user = store.users.find((u) => u.id === uid);
    if (!user) throw new Error('User profile not found.');

    const isDemoId = (id: string) => id.startsWith(DEMO_ID_PREFIX);
    const demoAccs = store.accounts.filter((a) => a.userId === uid && isDemoId(a.id));
    const demoTxs = store.transactions.filter((t) => t.userId === uid && isDemoId(t.id));
    const demoLedgers = store.ledgerEntries.filter((l) => l.userId === uid && isDemoId(l.id));
    const demoBudgets = store.budgets.filter((b) => b.userId === uid && isDemoId(b.id));
    const demoGoals = store.goals.filter((g) => g.userId === uid && isDemoId(g.id));
    const demoRecs = store.recurringPayments.filter((r) => r.userId === uid && isDemoId(r.id));
    const demoNotifs = store.notifications.filter(
      (n) =>
        n.userId === uid &&
        (n.title.includes('HDFC Millennia Card') || n.title.includes('SBI SimplyCLICK Card'))
    );

    const ops: Array<(batch: WriteBatch) => void> = [
      ...demoAccs.map((a) => (b: WriteBatch) => b.delete(doc(db, 'users', uid, 'accounts', a.id))),
      ...demoTxs.map(
        (t) => (b: WriteBatch) => b.delete(doc(db, 'users', uid, 'transactions', t.id))
      ),
      ...demoLedgers.map(
        (l) => (b: WriteBatch) => b.delete(doc(db, 'users', uid, 'ledgerEntries', l.id))
      ),
      ...demoBudgets.map((bg) => (b: WriteBatch) => b.delete(doc(db, 'users', uid, 'budgets', bg.id))),
      ...demoGoals.map((g) => (b: WriteBatch) => b.delete(doc(db, 'users', uid, 'goals', g.id))),
      ...demoRecs.map(
        (r) => (b: WriteBatch) => b.delete(doc(db, 'users', uid, 'recurringPayments', r.id))
      ),
      ...demoNotifs.map(
        (n) => (b: WriteBatch) => b.delete(doc(db, 'users', uid, 'notifications', n.id))
      ),
    ];

    if (ops.length === 0) {
      return { cleared: false, user, message: 'No demo records found to remove.' };
    }

    await commitOperationsInChunks(uid, ops, 'demoClear');

    store.accounts = store.accounts.filter((a) => !(a.userId === uid && isDemoId(a.id)));
    store.transactions = store.transactions.filter((t) => !(t.userId === uid && isDemoId(t.id)));
    store.ledgerEntries = store.ledgerEntries.filter((l) => !(l.userId === uid && isDemoId(l.id)));
    store.budgets = store.budgets.filter((b) => !(b.userId === uid && isDemoId(b.id)));
    store.goals = store.goals.filter((g) => !(g.userId === uid && isDemoId(g.id)));
    store.recurringPayments = store.recurringPayments.filter(
      (r) => !(r.userId === uid && isDemoId(r.id))
    );
    const demoNotifIds = new Set(demoNotifs.map((n) => n.id));
    store.notifications = store.notifications.filter((n) => !demoNotifIds.has(n.id));

    if (
      store.accounts.filter((a) => a.userId === uid).length === 0 &&
      store.transactions.filter((t) => t.userId === uid).length === 0 &&
      user.preferences.monthlyIncomeTargetPaise === 12500000
    ) {
      user.preferences = { ...user.preferences, monthlyIncomeTargetPaise: 0 };
      await syncUserPreferencesToFirestore(user);
    }

    return {
      cleared: true,
      user,
      message: 'Removed all sample demo records from your workspace.',
    };
  },

  // --- Full Workspace Backup Export & Recovery Restore ---
  async exportBackup(): Promise<WorkspaceBackupBundle> {
    clearFirestoreCache();
    const { uid, store } = await ensureStoreLoaded();
    const user = store.users.find((u) => u.id === uid);
    if (!user) throw new Error('User profile not found.');

    return {
      schemaVersion: 2,
      exportedAt: new Date().toISOString(),
      user: {
        name: user.name,
        email: user.email,
        preferences: user.preferences,
      },
      accounts: store.accounts.filter((a) => a.userId === uid),
      categories: store.categories.filter((c) => c.userId === uid),
      transactions: store.transactions.filter((t) => t.userId === uid),
      budgets: store.budgets.filter((b) => b.userId === uid),
      goals: store.goals.filter((g) => g.userId === uid),
      recurringPayments: store.recurringPayments.filter((r) => r.userId === uid),
      recycled: (store.recycled ?? []).filter((t) => t.userId === uid),
      scenarios: store.scenarios.filter((s) => s.userId === uid),
      loans: await fetchLoans(uid),
      walletExtras: await readWalletExtras(uid),
    };
  },

  async restoreBackup(rawBundle: unknown, restorePreferences = false): Promise<WorkspaceRestoreSummary> {
    const { uid, store } = await ensureStoreLoaded();
    const user = store.users.find((u) => u.id === uid);
    if (!user) throw new Error('User profile not found.');

    const clean = sanitizeWorkspaceBackupBundle(rawBundle, uid);
    const ops: Array<(batch: WriteBatch) => void> = [];

    const existingCatIds = new Set(store.categories.map((c) => c.id));
    const existingAccIds = new Set(store.accounts.map((a) => a.id));
    const existingTxIds = new Set([...store.transactions, ...(store.recycled ?? [])].map(t => t.id));
    const existingBudIds = new Set(store.budgets.map((b) => b.id));
    const existingGoalIds = new Set(store.goals.map((g) => g.id));
    const existingRecIds = new Set(store.recurringPayments.map((r) => r.id));
    const existingScenarioIds = new Set(store.scenarios.map((s) => s.id));
    const existingLoanIds = new Set((await fetchLoans(uid)).map(l => l.id));

    const newCats = clean.categories.filter((c) => !existingCatIds.has(c.id));
    const newAccs = clean.accounts.filter((a) => !existingAccIds.has(a.id));
    const validAccountIds = new Set([...existingAccIds, ...newAccs.map((a) => a.id)]);
    const newTxs = clean.transactions.filter(
      (t) =>
        !t.id.startsWith('recycle_') && !existingTxIds.has(t.id) &&
        validAccountIds.has(t.accountId) &&
        (!t.toAccountId || validAccountIds.has(t.toAccountId))
    );
    const newLedgers: LedgerEntry[] = [];
    const ledgersByTransaction = new Map<string, LedgerEntry[]>();
    for (const tx of newTxs) {
      const entries = buildLedgerForTransaction(tx);
      ledgersByTransaction.set(tx.id, entries);
      newLedgers.push(...entries);
    }
    const newBudgets = clean.budgets.filter((b) => !existingBudIds.has(b.id));
    const newRecycled = (clean.recycled ?? []).filter(t => !existingTxIds.has(t.id));
    const newScenarios = (clean.scenarios ?? []).filter(s => !existingScenarioIds.has(s.id));
    const newLoans = (clean.loans ?? []).filter(l => !existingLoanIds.has(l.id));
    const newGoals = clean.goals.filter((g) => !existingGoalIds.has(g.id));
    const newRecs = clean.recurringPayments.filter(
      (r) => !existingRecIds.has(r.id) && validAccountIds.has(r.accountId)
    );

    for (const c of newCats) {
      ops.push((b) => b.set(doc(db, 'users', uid, 'categories', c.id), toCategoryDoc(c)));
    }
    for (const a of newAccs) {
      ops.push((b) => b.set(doc(db, 'users', uid, 'accounts', a.id), toAccountDoc(a, true)));
    }
    for (const t of newTxs) {
      ops.push((b) => {
        b.set(doc(db, 'users', uid, 'transactions', t.id), toTransactionDoc(t, true));
        for (const l of ledgersByTransaction.get(t.id) ?? []) {
          b.set(doc(db, 'users', uid, 'ledgerEntries', l.id), toLedgerEntryDoc(l));
        }
      });
    }
    for (const t of newRecycled) {
      const archived = { ...t, id: 'recycle_' + t.id };
      ops.push((b) => b.set(doc(db, 'users', uid, 'transactions', archived.id), toTransactionDoc(archived, true)));
    }
    for (const s of newScenarios) {
      ops.push((b) => b.set(doc(db, 'users', uid, 'scenarios', s.id), toScenarioDoc(s)));
    }
    for (const l of newLoans) {
      ops.push(b => b.set(doc(db, 'users', uid, 'loans', l.id), {
        id: l.id, userId: uid, ...loanFields(l), createdAt: serverTimestamp(),
      }));
    }
    for (const bg of newBudgets) {
      ops.push((b) => b.set(doc(db, 'users', uid, 'budgets', bg.id), toBudgetDoc(bg, true)));
    }
    for (const g of newGoals) {
      ops.push((b) => b.set(doc(db, 'users', uid, 'goals', g.id), toGoalDoc(g, true)));
    }
    for (const r of newRecs) {
      ops.push((b) => b.set(doc(db, 'users', uid, 'recurringPayments', r.id), toRecurringDoc(r, true)));
    }

    await commitOperationsInChunks(uid, ops, 'backupRestore', 100);
    let restoredSharedExpenses = 0;
    if (clean.walletExtras) {
      const before = await readWalletExtras(uid);
      const after = await restoreWalletExtras(uid, clean.walletExtras, restorePreferences);
      restoredSharedExpenses = Math.max(0, after.sharedExpenses.length - before.sharedExpenses.length);
    }

    let preferencesRestored = false;
    if (restorePreferences) {
      const prefs = clean.user.preferences;
      user.preferences = {
        ...user.preferences,
        country: prefs.country,
        currency: prefs.currency,
        timezone: prefs.timezone,
        dateFormat: prefs.dateFormat,
        theme: prefs.theme,
        monthlyIncomeTargetPaise: prefs.monthlyIncomeTargetPaise,
        privacyHideBalances: prefs.privacyHideBalances,
      };
      await syncUserPreferencesToFirestore(user);
      preferencesRestored = true;
    }

    store.categories.push(...newCats);
    store.accounts.push(...newAccs);
    store.transactions.push(...newTxs);
    (store.recycled ??= []).push(...newRecycled);
    store.scenarios.push(...newScenarios);
    store.ledgerEntries.push(...newLedgers);
    store.budgets.push(...newBudgets);
    store.goals.push(...newGoals);
    store.recurringPayments.push(...newRecs);

    const totalRestored =
      newAccs.length +
      newCats.length +
      newTxs.length +
      newBudgets.length +
      newGoals.length +
      newRecs.length + newRecycled.length + newScenarios.length + newLoans.length + restoredSharedExpenses;

    return {
      restoredAccounts: newAccs.length,
      restoredCategories: newCats.length,
      restoredTransactions: newTxs.length,
      restoredBudgets: newBudgets.length,
      restoredGoals: newGoals.length,
      restoredRecurring: newRecs.length,
      restoredRecycled: newRecycled.length,
      restoredScenarios: newScenarios.length,
      restoredLoans: newLoans.length,
      restoredSharedExpenses,
      totalRestored,
      preferencesRestored,
      message:
        totalRestored > 0 || preferencesRestored
          ? `Recovered ${totalRestored} missing record${totalRestored === 1 ? '' : 's'} into Cloud Firestore.`
          : 'All records from this backup are already present in your Cloud Firestore workspace.',
    };
  },
};
