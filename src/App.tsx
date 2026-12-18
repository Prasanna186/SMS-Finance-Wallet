import { SavingsGoalsView } from './components/SavingsGoalsView';
import { DeviceSettings, device } from './components/DeviceSettings';
import { WorkspaceSyncIndicator } from './components/WorkspaceSyncIndicator';
import type { WorkspaceSyncStatus } from './lib/firestoreDb';
import { PullRefresh } from './components/MobileControls';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { androidAlerts, bankAlerts } from './lib/bankAlerts';
import {
  Activity,
  ArrowDownUp,
  ArrowLeftRight,
  Bell,
  Compass,
  CreditCard,
  Landmark,
  FileText,
  House,
  LogOut,
  Menu,
  MessageSquareText,
  Monitor,
  Moon,
  PiggyBank, Target,
  Plus,
  RefreshCw,
  Repeat,
  Settings,
  Sun,
  User,
  X,
} from 'lucide-react';
import {
  checkBudgetCategoryExceeded,
  walletDate,
  getCreditCardDueAlerts,
} from '../shared/financeEngine.ts';
import type {
  AnalyticsResponse,
  BudgetCategoryCheckResult,
  CategoryRecord,
  CreditCardScheduleAlert,
  DashboardResponse,
  FinancialInsight,
  ImportBatchRecord,
  NotificationItem,
  RecurringPaymentRecord,
  SavingsGoalRecord,
  ScenarioResult,
  TimeRangePreset,
  TransactionRecord,
  TransactionType,
  UserProfile,
} from '../shared/types.ts';
import { BankAccountSheet } from './components/BankAccountSheet';
import { LoansView } from './components/LoansView.tsx';
import { loanReminderDates } from '../shared/loans.ts';
import { notificationRoute } from '../shared/systemNotifications.ts';
import { AnalyticsHealthView } from './components/AnalyticsHealthView.tsx';
import { AuthScreen } from './components/AuthScreen.tsx';
import { BrandLogo } from './components/BrandLogo.tsx';
import { BudgetAlertToasts, getBudgetAlertKey } from './components/BudgetAlertToasts.tsx';
import { BudgetCreateSheet } from './components/BudgetCreateSheet';
import { CreditCardsView } from './components/CreditCardsView.tsx';
import { DashboardView } from './components/DashboardView.tsx';
import { IntelligenceSimulatorView } from './components/IntelligenceSimulatorView.tsx';
import { ProfileView } from './components/ProfileView.tsx';
import { SharedExpensesView } from './components/SharedExpensesView';
import { NotificationPreferences } from './components/NotificationPreferences';
import { useWalletExtras } from './lib/walletExtras';
import { MerchantRulesSettings } from './components/MerchantRulesSettings.tsx';
import { RecurringReportsSettingsView } from './components/RecurringReportsSettingsView.tsx';
import { SmsImportView } from './components/SmsImportView.tsx';
import { TransactionModal } from './components/TransactionModal.tsx';
import { TransactionsView } from './components/TransactionsView.tsx';
import { api, getAuthToken, setAuthToken } from './lib/api.ts';
import { cloudSnapshotsEnabled, createCloudSnapshot } from './lib/cloudSnapshots';
import { useWalletPersonalization } from './lib/personalization';
import { formatInrFromPaise } from './lib/format.ts';
import {
  signOutFirebase,
  subscribeFirebaseAuth,
  syncUserLoginToFirestore,
} from './lib/firebase.ts';
import {
  applyThemeMode,
  getStoredThemeMode,
  type ThemeMode,
} from './lib/theme.ts';

type NavTab =
  | 'dashboard'
  | 'credit-cards'
  | 'loans'
  | 'transactions'
  | 'shared-expenses'
  | 'imports'
  | 'goals'
  | 'budgets'
  | 'analytics'
  | 'intelligence'
  | 'recurring'
  | 'reports'
  | 'profile'
  | 'settings';

const NAV_ITEMS: Array<{
  id: NavTab;
  label: string;
  section: 'Overview' | 'Money & Cards' | 'Planning & Insights' | 'Account';
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'dashboard', label: 'Dashboard', section: 'Overview', icon: House },
  { id: 'transactions', label: 'Transactions', section: 'Overview', icon: ArrowDownUp },
  { id: 'reports', label: 'Reports & Export', section: 'Overview', icon: FileText },
  { id: 'shared-expenses', label: 'Shared expenses', section: 'Money & Cards', icon: ArrowLeftRight },
  { id: 'credit-cards', label: 'Credit Cards', section: 'Money & Cards', icon: CreditCard },
  { id: 'loans', label: 'Loans & EMIs', section: 'Money & Cards', icon: Landmark },
  { id: 'imports', label: 'SMS & Imports', section: 'Money & Cards', icon: MessageSquareText },
  { id: 'goals', label: 'Goals', section: 'Planning & Insights', icon: Target },
  { id: 'budgets', label: 'Budgets', section: 'Planning & Insights', icon: PiggyBank },
  { id: 'recurring', label: 'Subscriptions & EMIs', section: 'Planning & Insights', icon: Repeat },
  { id: 'analytics', label: 'Analytics & Health', section: 'Planning & Insights', icon: Activity },
  { id: 'intelligence', label: 'AI & Simulator', section: 'Planning & Insights', icon: Compass },
  { id: 'profile', label: 'Profile', section: 'Account', icon: User },
  { id: 'settings', label: 'Settings & Alerts', section: 'Account', icon: Settings },
];

const NAV_SECTIONS: Array<'Overview' | 'Money & Cards' | 'Planning & Insights' | 'Account'> = [
  'Overview',
  'Money & Cards',
  'Planning & Insights',
  'Account',
];

const MORE_MENU_ITEMS: NavTab[] = ['budgets', 'credit-cards', 'loans'];

export default function App() {
  const [user, setUser] = useState<UserProfile | null>(null);
  const { personalization, updatePersonalization } = useWalletPersonalization(user?.id);
  const walletExtras = useWalletExtras(user && !user.isDemo ? user.id : undefined);
  const [loanSyncRevision, setLoanSyncRevision] = useState(0);
  const [workspaceSync, setWorkspaceSync] = useState<{ uid: string; status: WorkspaceSyncStatus }>();
  const [pendingAlerts, setPendingAlerts] = useState(0);
  useEffect(() => {
    if (!androidAlerts) return;
    let active = true;
    setPendingAlerts(0);
    if (!user) return;
    if (!user.preferences.smsDetectionConsent || user.isDemo) {
      void bankAlerts.disable().catch(() => {});
      return;
    }
    const refresh = async () => {
      if (document.hidden) return;
      try {
        const state = await bankAlerts.review({uid:user.id});
        if (active) setPendingAlerts(state.count);
      } catch { /* The import screen reports storage errors. */ }
    };
    void refresh();
    document.addEventListener('visibilitychange',refresh);
    const timer = window.setInterval(refresh, 15000);
    return () => {
      active = false;
      document.removeEventListener('visibilitychange',refresh);
      window.clearInterval(timer);
    };
  }, [user?.id,user?.preferences.smsDetectionConsent,user?.isDemo]);
  const [activeTab, setActiveTab] = useState<NavTab>('dashboard');
  const [showBankAccountSheet, setShowBankAccountSheet] = useState(false);
  const [showBudgetSheet, setShowBudgetSheet] = useState(false);
  const [budgetNotice, setBudgetNotice] = useState('');
  const [notificationRevision, setNotificationRevision] = useState(0);
  useEffect(() => {
    if (!androidAlerts) return;
    const refresh = () => { if (!document.hidden) setNotificationRevision(n => n + 1); };
    window.addEventListener('walletNotificationsChanged', refresh);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      window.removeEventListener('walletNotificationsChanged', refresh);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, []);
  useEffect(() => {
    if (!androidAlerts || !user) return;
    let active = true;
    let remove: (() => Promise<void>) | undefined;
    const routes: NavTab[] = ['dashboard', 'imports', 'budgets', 'credit-cards', 'loans', 'goals', 'analytics', 'recurring', 'settings'];
    const open = async () => {
      try {
        const { route } = await device.consumeNotificationRoute();
        if (active && routes.includes(route as NavTab)) {
          setActiveTab(route as NavTab);
          setMobileMenuOpen(false);
        }
      } catch { /* The notification can be opened again from the shade. */ }
    };
    void open();
    void device.addListener('walletNotificationOpened', () => { void open(); }).then(handle => {
      if (active) remove = () => handle.remove();
      else void handle.remove();
    }).catch(() => {});
    return () => { active = false; if (remove) void remove(); };
  }, [user?.id]);
  useEffect(() => { window.scrollTo(0, 0); }, [activeTab]);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const moreCloseRef = useRef<HTMLButtonElement>(null);
  const moreTriggerRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!moreMenuOpen) return;
    moreCloseRef.current?.focus();
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMoreMenuOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = previousOverflow;
      moreTriggerRef.current?.focus();
    };
  }, [moreMenuOpen]);

  const [analyticsRange, setAnalyticsRange] = useState<TimeRangePreset>('3m');

  const [dashboard, setDashboard] = useState<DashboardResponse | null>(null);
  const [workspaceDataOwner, setWorkspaceDataOwner] = useState<string | null>(null);
  const [categories, setCategories] = useState<CategoryRecord[]>([]);
  const [transactions, setTransactions] = useState<TransactionRecord[]>([]);
  const [goals, setGoals] = useState<SavingsGoalRecord[]>([]);
  const [analytics, setAnalytics] = useState<AnalyticsResponse | null>(null);
  const [recurringPayments, setRecurringPayments] = useState<RecurringPaymentRecord[]>([]);
  const [scenarios, setScenarios] = useState<ScenarioResult[]>([]);
  const [importBatches, setImportBatches] = useState<ImportBatchRecord[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);

  const [authRestoring, setAuthRestoring] = useState(true);
  useEffect(() => {
    if (androidAlerts && !authRestoring && !user) void device.clearNotifications().catch(() => {});
  }, [authRestoring, user?.id]);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [showTxModal, setShowTxModal] = useState(false);
  const [txModalInitialType, setTxModalInitialType] = useState<TransactionType>('EXPENSE');
  const [editingTx, setEditingTx] = useState<TransactionRecord | null>(null);
  const [insightFilterIds, setInsightFilterIds] = useState<string[] | null>(null);
  const [txCategoryFilter, setTxCategoryFilter] = useState<string | null>(null);
  const [dismissedBudgetAlerts, setDismissedBudgetAlerts] = useState<Set<string>>(() => new Set());
  const [dismissedCardAlerts, setDismissedCardAlerts] = useState<Set<string>>(() => new Set());
  const [alertsMenuOpen, setAlertsMenuOpen] = useState(false);
  const alertsMenuRef = useRef<HTMLDivElement | null>(null);
  const [themeMenuOpen, setThemeMenuOpen] = useState(false);
  const themeMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    let active = true;
    let initialSession = true;
    const unsubscribe = subscribeFirebaseAuth(async (fbUser) => {
      if (!active) return;
      // Interactive sign-ins are completed by AuthScreen, including error handling.
      if (!initialSession) {
        if (!fbUser && !getAuthToken()) {
          if (androidAlerts) void bankAlerts.disable().catch(() => {});
          setUser(null);
        }
        return;
      }
      initialSession = false;
      if (androidAlerts && !fbUser) void bankAlerts.disable().catch(() => {});
      if (fbUser && fbUser.emailVerified && !getAuthToken()) {
        try {
          const idToken = await fbUser.getIdToken();
          await syncUserLoginToFirestore(fbUser, undefined, true);
          const res = fbUser.providerData.some(p => p.providerId === 'password')
            ? { token: '', ...(await api.getMe()) }
            : await api.loginWithGoogle(idToken);
          if (active) {
            if (res.token) setAuthToken(res.token);
            setUser(res.user);
          }
        } catch {
          // Leave on AuthScreen if session exchange fails
        }
      } else if (!fbUser && !getAuthToken()) {
        try {
          const res = await api.getMe();
          if (active) {
            setUser(res.user);
          }
        } catch {
          // No active HttpOnly session cookie
        }
      }
      if (active) {
        setAuthRestoring(false);
      }
    });
    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  // Sync HTML .dark class with user preference (Light / Dark / System) + OS media listener
  const activeThemeMode: ThemeMode = user?.preferences.theme ?? getStoredThemeMode();

  useEffect(() => {
    applyThemeMode(activeThemeMode, Boolean(user));
    if (activeThemeMode !== 'system' || typeof window === 'undefined' || !window.matchMedia) {
      return;
    }
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const handleChange = () => {
      applyThemeMode('system', false);
    };
    mq.addEventListener('change', handleChange);
    return () => mq.removeEventListener('change', handleChange);
  }, [activeThemeMode, user]);

  const loadWorkspaceData = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    setLoadError(null);
    try {
      const [
        dashRes,
        catRes,
        txRes,
        goalRes,
        anaRes,
        recRes,
        scnRes,
        impRes,
        ntfRes,
      ] = await Promise.all([
        api.getDashboard('month'),
        api.getCategories(),
        api.getTransactions(),
        api.getGoals(),
        api.getAnalytics(analyticsRange),
        api.getRecurring(),
        api.getScenarios(),
        api.getImportBatches(),
        api.getNotifications(),
      ]);

      setDashboard(dashRes);
      setWorkspaceDataOwner(user.id);
      setCategories(catRes.categories);
      setTransactions(txRes.transactions);
      setGoals(goalRes.goals);
      setAnalytics(anaRes);
      setRecurringPayments(recRes.recurringPayments);
      setScenarios(scnRes.scenarios);
      setImportBatches(impRes.batches);
      setNotifications(ntfRes.notifications);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Unable to load financial data.');
    } finally {
      setLoading(false);
    }
  }, [user, analyticsRange]);

  const loadWorkspaceRef = useRef(loadWorkspaceData);
  useEffect(() => {
    loadWorkspaceRef.current = loadWorkspaceData;
  }, [loadWorkspaceData]);

  useEffect(() => {
    loadWorkspaceData();
  }, [loadWorkspaceData]);

  useEffect(() => {
    if (!user?.id) return;
    const uid = user.id;
    return api.subscribeRealtimeSync(() => {
      void loadWorkspaceRef.current();
    }, status => setWorkspaceSync({ uid, status }), () => setLoanSyncRevision(n => n + 1));
  }, [user?.id]);

  const cloudReady = workspaceSync?.uid === user?.id && workspaceSync?.status === 'connected';
  useEffect(() => {
    if (!user?.id || !cloudReady) return;
    const uid = user.id;
    const attempt = () => {
      try {
        if (navigator.onLine && cloudSnapshotsEnabled(uid)) void createCloudSnapshot().catch(() => {});
      } catch { /* Storage may be unavailable in private browsing. */ }
    };
    attempt();
    const timer = window.setInterval(attempt, 60 * 60 * 1000);
    window.addEventListener('online', attempt);
    document.addEventListener('visibilitychange', attempt);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('online', attempt);
      document.removeEventListener('visibilitychange', attempt);
    };
  }, [user?.id, cloudReady]);

  const handleToggleHideBalances = async () => {
    if (!user) return;
    const nextHide = !user.preferences.privacyHideBalances;
    setUser({
      ...user,
      preferences: { ...user.preferences, privacyHideBalances: nextHide },
    });
    try {
      const res = await api.updateMe({ preferences: { privacyHideBalances: nextHide } });
      setUser(res.user);
    } catch {
      // keep optimistic UI state
    }
  };

  const handleSetTheme = async (nextMode: ThemeMode) => {
    if (!user) return;
    setThemeMenuOpen(false);
    setUser({
      ...user,
      preferences: { ...user.preferences, theme: nextMode },
    });
    try {
      const res = await api.updateMe({ preferences: { theme: nextMode } });
      setUser(res.user);
    } catch {
      // keep optimistic UI state
    }
  };

  const handleCycleTheme = () => {
    if (!user) return;
    const order: ThemeMode[] = ['light', 'dark', 'system'];
    void handleSetTheme(order[(order.indexOf(user.preferences.theme) + 1) % order.length]);
  };

  const handleLogout = async () => {
    if (androidAlerts) {
      await device.clearNotifications().catch(()=>{});
      await device.syncDays({days:''}).catch(()=>{});
      await device.syncLoanDates({dates:''}).catch(()=>{});
      await device.reminders({enable:false}).catch(()=>{});
    }
    if (androidAlerts) await bankAlerts.disable().catch(() => {});
    try {
      await api.logout();
    } catch {
      // ignore logout transport error
    }
    try {
      await signOutFirebase();
    } catch {
      // ignore Firebase signOut error
    }
    setAuthToken(null);
    setUser(null);
    setDashboard(null);
    setWorkspaceDataOwner(null);
    applyThemeMode(getStoredThemeMode(), false);
  };

  const handleInspectInsight = (insight: FinancialInsight) => {
    setInsightFilterIds(insight.relatedTransactionIds);
    setActiveTab('transactions');
  };

  useEffect(() => {
    if (!alertsMenuOpen) return;
    const onDocClick = (e: MouseEvent) => {
      if (alertsMenuRef.current && !alertsMenuRef.current.contains(e.target as Node)) {
        setAlertsMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, [alertsMenuOpen]);

  useEffect(() => {
    if (!themeMenuOpen) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!themeMenuRef.current?.contains(event.target as Node)) setThemeMenuOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setThemeMenuOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [themeMenuOpen]);

  const currentMonthKey = walletDate().slice(0, 7);
  const budgetCategoryAlerts = useMemo<BudgetCategoryCheckResult[]>(() => {
    if (!dashboard || !user || !user.preferences.notifyBudgetAlerts) return [];
    const usage = dashboard.budgetUtilization;
    return [{categoryId:'__monthly__',categoryName:'Monthly budget',limitPaise:usage.totalLimitPaise,spentPaise:usage.totalSpentPaise}, ...usage.categoryBreakdown]
      .map((b) =>
        checkBudgetCategoryExceeded({
          categoryId: b.categoryId,
          categoryName: b.categoryName,
          limitPaise: b.limitPaise,
          spentPaise: b.spentPaise,
          monthKey: currentMonthKey,
        })
      )
      .filter((c) => c.utilizationPct >= 50)
      .sort((a, b) => Number(b.isExceeded) - Number(a.isExceeded) || b.utilizationPct - a.utilizationPct);
  }, [dashboard, user, currentMonthKey]);

  const billDays = user && dashboard && user.preferences.notifyUpcomingBills !== false && walletExtras.value.notificationTypes.payment
    ? [...new Set(dashboard.accounts.filter(a => a.type === 'CREDIT_CARD' && !a.archived && a.dueDay).map(a => a.dueDay))].join(',')
    : '';
  useEffect(() => {
    if (androidAlerts && !authRestoring && (!user || dashboard)) {
      void device.syncDays({days:billDays}).catch(()=>{});
    }
  },[billDays,authRestoring,user,dashboard]);

  const reminderUserId = user?.id;
  const loanRemindersEnabled = !!user && user.preferences.notifyUpcomingBills !== false && walletExtras.value.notificationTypes.payment;
  useEffect(() => {
    if (!androidAlerts || authRestoring) return;
    let active = true;
    void device.syncLoanDates({ dates: '' }).catch(() => {});
    const sync = async () => {
      if (!reminderUserId || !loanRemindersEnabled) {
        await device.syncLoanDates({ dates: '' }).catch(() => {});
        return;
      }
      try {
        const loans = await api.getLoans();
        if (active) await device.syncLoanDates({ dates: loanReminderDates(loans).join(',') });
      } catch {
        if (active) await device.syncLoanDates({ dates: '' }).catch(() => {});
      }
    };
    void sync();
    const onVisible = () => { if (document.visibilityState === 'visible') void sync(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => { active = false; document.removeEventListener('visibilitychange', onVisible); };
  }, [authRestoring, reminderUserId, loanRemindersEnabled, loanSyncRevision]);

  const creditCardAlerts = useMemo<CreditCardScheduleAlert[]>(() => {
    if (!dashboard || !user || user.preferences.notifyUpcomingBills === false) return [];
    return getCreditCardDueAlerts(dashboard.accounts, new Date(), 5);
  }, [dashboard, user]);

  const activeToastAlerts = useMemo(
    () =>
      budgetCategoryAlerts.filter((item) => !dismissedBudgetAlerts.has(getBudgetAlertKey(item))),
    [budgetCategoryAlerts, dismissedBudgetAlerts]
  );

  useEffect(() => {
    if (!androidAlerts || !user || !walletExtras.ready) return;
    void device.syncNotificationTypes({ bank: walletExtras.value.notificationTypes.bank,
      payment: walletExtras.value.notificationTypes.payment }).catch(() => {});
  }, [user?.id, walletExtras.ready, walletExtras.value.notificationTypes]);

  useEffect(() => {
    if (!androidAlerts) return;
    if (!user || !dashboard || user.isDemo || workspaceDataOwner !== user.id) {
      void device.clearWidget().catch(() => {});
      return;
    }
    const hidden = user.preferences.privacyHideBalances;
    const usage = dashboard.budgetUtilization;
    const budget = hidden ? 'Balances hidden' : usage.totalLimitPaise > 0
      ? `Monthly budget · ${Math.round(usage.totalSpentPaise / usage.totalLimitPaise * 100)}% used` : 'No monthly budget set';
    const cards = new Set(getCreditCardDueAlerts(dashboard.accounts, new Date(), 5).map(a => a.cardId)).size;
    let active = true;
    void (async () => {
      const status = await device.status();
      if (!active) return;
      await device.syncWidget({ budget, payments: hidden ? 'Open wallet for details' : `${cards} upcoming card alerts`,
        balance: !hidden && status.widgetBalances ? `Tracked assets · ${formatInrFromPaise(dashboard.totalTrackedAssetsPaise)}` : '' });
    })().catch(() => {});
    if (hidden) void device.clearWidget().catch(() => {});
    return () => { active = false; };
  }, [user?.id, user?.preferences.privacyHideBalances, dashboard, workspaceDataOwner, notificationRevision]);

  const activeCardToastAlerts = useMemo(
    () => creditCardAlerts.filter((item) => !dismissedCardAlerts.has(item.key)),
    [creditCardAlerts, dismissedCardAlerts]
  );

  useEffect(() => {
    if (!androidAlerts || !user || user.isDemo || !walletExtras.ready || workspaceDataOwner !== user.id) return;
    let active = true;
    const deliver = async () => {
      try {
        if (!(await device.status()).systemNotifications || !active) return;
        if (user.preferences.notifyBudgetAlerts && walletExtras.value.notificationTypes.budget) {
          for (const alert of budgetCategoryAlerts.slice(0, 3)) {
            if (!active) return;
            await device.notificationEvent({ owner: user.id, key: getBudgetAlertKey(alert), route: 'budgets' });
          }
        }
        for (const item of notifications.filter(n => notificationRoute(n, user.id)).slice(0, 3)) {
          if (!active) return;
          const route = notificationRoute(item, user.id);
          if (route && (route === 'recurring' ? walletExtras.value.notificationTypes.payment : route === 'goals' ? walletExtras.value.notificationTypes.savings : walletExtras.value.notificationTypes.insight))
            await device.notificationEvent({ owner: user.id, key: item.id, route });
        }
      } catch { /* Android may revoke notification access at any time. */ }
    };
    void deliver();
    return () => { active = false; };
  }, [user?.id, user?.isDemo, user?.preferences.notifyBudgetAlerts, budgetCategoryAlerts, notifications, notificationRevision, walletExtras.ready, workspaceDataOwner, walletExtras.value.notificationTypes]);

  const handleDismissBudgetAlert = (alertKey: string) => {
    setDismissedBudgetAlerts((prev) => {
      const next = new Set(prev);
      next.add(alertKey);
      return next;
    });
  };

  const handleDismissCardAlert = (alertKey: string) => {
    setDismissedCardAlerts((prev) => {
      const next = new Set(prev);
      next.add(alertKey);
      return next;
    });
  };

  const handleDismissAllBudgetAlerts = () => {
    setDismissedBudgetAlerts((prev) => {
      const next = new Set(prev);
      for (const item of budgetCategoryAlerts) {
        next.add(getBudgetAlertKey(item));
      }
      return next;
    });
    setDismissedCardAlerts((prev) => {
      const next = new Set(prev);
      for (const item of creditCardAlerts) {
        next.add(item.key);
      }
      return next;
    });
  };

  const handleMarkAllAlertsRead = async () => {
    try {
      await api.markNotificationsRead();
      setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
    } catch {
      // ignore transient error
    }
  };

  if (authRestoring && !user) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F5F7FC] dark:bg-[#08111F]">
        <BrandLogo size="xl" showWordmark centered />
      </div>
    );
  }

  if (!user) {
    return <AuthScreen onAuthenticated={(u) => setUser(u)} />;
  }

  const hideBalances = user.preferences.privacyHideBalances;
  const unreadCount = notifications.filter((n) => !n.read).length;
  const totalAlertBadgeCount = Math.max(
    unreadCount,
    activeToastAlerts.length + activeCardToastAlerts.length
  );
  const ThemeIcon =
    user.preferences.theme === 'dark'
      ? Moon
      : user.preferences.theme === 'light'
        ? Sun
        : Monitor;
  const themeLabel =
    user.preferences.theme === 'dark'
      ? 'Dark'
      : user.preferences.theme === 'light'
        ? 'Light'
        : 'System';

  return (
    <div className="min-h-screen overflow-x-clip bg-[#F5F7FC] text-[#172033] dark:bg-[#08111F] dark:text-[#F3F6FC]">
      <div className="flex min-h-screen">
        {/* Desktop Sidebar */}
        <aside className="no-print hidden w-64 shrink-0 flex-col border-r border-[#E2E8F0] bg-white lg:flex dark:border-[#26364D] dark:bg-[#101C2E]">
          <div className="flex h-16 items-center border-b border-[#E2E8F0] px-5 dark:border-[#26364D]">
            <BrandLogo size="sm" />
          </div>

          <nav className="flex-1 space-y-1 p-3">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    if (item.id !== 'transactions') {
                      setInsightFilterIds(null);
                      setTxCategoryFilter(null);
                    }
                    setActiveTab(item.id);
                  }}
                  className={`relative flex w-full items-center justify-between rounded-[10px] px-3 py-2 text-left text-sm font-medium transition-colors duration-150 whitespace-nowrap ${
                    isActive
                      ? 'text-[var(--fw-primary)] dark:text-[var(--fw-primary)]'
                      : 'text-[#64748B] hover:bg-[#F5F7FC] hover:text-[#172033] dark:text-[#A4B1C4] dark:hover:bg-[#16243A] dark:hover:text-[#F3F6FC]'
                  }`}
                >
                  {isActive && (
                    <motion.span
                      layoutId="activeNavIndicator"
                      transition={{ type: 'spring', stiffness: 380, damping: 32 }}
                      className="absolute inset-0 rounded-[10px] border border-[var(--fw-secondary)]/20 bg-[var(--fw-secondary-soft)]"
                    />
                  )}
                  <span className="relative z-10 inline-flex items-center gap-2.5">
                    <Icon
                      className={`h-4 w-4 shrink-0 ${
                        isActive ? 'text-[var(--fw-secondary)] dark:text-[var(--fw-secondary)]' : ''
                      }`}
                    />
                    <span>{item.label}</span>
                  </span>
                  {item.id === 'settings' && unreadCount > 0 && (
                    <span className="font-mono-num relative z-10 text-xs font-semibold text-[#D97706] dark:text-[#FBBF24]">
                      {unreadCount}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          <div className="border-t border-[#E2E8F0] p-4 dark:border-[#26364D]">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setActiveTab('profile')}
                className="flex min-w-0 flex-1 items-center gap-3 rounded-[10px] p-1 text-left transition-colors hover:bg-[#F5F7FC] dark:hover:bg-[#16243A]"
                title="Open Profile"
              >
                <div className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-full border border-[#E2E8F0] bg-[#EEF2F9] dark:border-[#26364D] dark:bg-[#16243A]">
                  {user.avatarUrl ? <img
                    src={user.avatarUrl}
                    alt={user.name}
                    referrerPolicy="no-referrer"
                    className="h-full w-full object-cover"
                  /> : <User className="size-5" aria-label={user.name} />}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-medium text-[#172033] dark:text-[#F3F6FC]">
                    {user.name}
                  </div>
                  <div className="truncate text-xs text-[#64748B] dark:text-[#A4B1C4]">
                    {user.preferences.currency} · {user.preferences.country}
                  </div>
                </div>
              </button>
              <button
                type="button"
                onClick={handleLogout}
                title="Sign out"
                className="rounded-[10px] p-2 text-[#64748B] transition-colors hover:bg-[#F5F7FC] hover:text-[#172033] dark:text-[#A4B1C4] dark:hover:bg-[#16243A] dark:hover:text-[#F3F6FC]"
              >
                <LogOut className="h-4 w-4" />
              </button>
            </div>
          </div>
        </aside>

        {/* Mobile Drawer */}
        <AnimatePresence>
          {mobileMenuOpen && (
            <div className="fixed inset-0 z-50 flex lg:hidden">
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                className="fixed inset-0 bg-[#08111F]/55 backdrop-blur-xs"
                onClick={() => setMobileMenuOpen(false)}
              />
              <motion.div
                initial={{ x: '-100%' }}
                animate={{ x: 0 }}
                exit={{ x: '-100%' }}
                transition={{ type: 'spring', stiffness: 360, damping: 34 }}
                className="relative z-10 flex w-72 max-w-[85vw] flex-col border-r border-[#E2E8F0] bg-white p-4 shadow-xl dark:border-[#26364D] dark:bg-[#101C2E]"
              >
                <div className="mb-4 flex items-center justify-between border-b border-[#E2E8F0] pb-3 dark:border-[#26364D]">
                  <BrandLogo size="sm" />
                  <button
                    type="button"
                    onClick={() => setMobileMenuOpen(false)}
                    aria-label="Close navigation"
                    className="flex h-9 w-9 items-center justify-center rounded-[10px] text-[#64748B] hover:bg-[#F5F7FC] dark:text-[#A4B1C4] dark:hover:bg-[#16243A]"
                  >
                    <X className="h-5 w-5" />
                  </button>
                </div>
                <nav className="no-scrollbar flex-1 space-y-4 overflow-y-auto pr-1">
                  {NAV_SECTIONS.map((section) => {
                    const sectionItems = NAV_ITEMS.filter((item) => item.section === section);
                    return (
                      <div key={section}>
                        <div className="mb-1.5 px-3 text-[11px] font-semibold tracking-wider uppercase text-[#64748B] dark:text-[#A4B1C4]">
                          {section}
                        </div>
                        <div className="space-y-0.5">
                          {sectionItems.map((item) => {
                            const Icon = item.icon;
                            const isCurrent = activeTab === item.id;
                            return (
                              <button
                                key={item.id}
                                type="button"
                                onClick={() => {
                                  if (item.id !== 'transactions') {
                                    setInsightFilterIds(null);
                                    setTxCategoryFilter(null);
                                  }
                                  setActiveTab(item.id);
                                  setMobileMenuOpen(false);
                                }}
                                className={`flex min-h-[44px] w-full items-center justify-between rounded-[10px] px-3 py-2 text-sm font-medium transition-colors ${
                                  isCurrent
                                    ? 'border border-[var(--fw-secondary)]/20 bg-[var(--fw-secondary-soft)] text-[var(--fw-primary)]'
                                    : 'text-[#64748B] hover:bg-[#F5F7FC] dark:text-[#A4B1C4] dark:hover:bg-[#16243A]/60'
                                }`}
                              >
                                <span className="inline-flex items-center gap-2.5">
                                  <Icon
                                    className={`h-4 w-4 shrink-0 ${
                                      isCurrent ? 'text-[var(--fw-secondary)] dark:text-[var(--fw-secondary)]' : ''
                                    }`}
                                  />
                                  <span>{item.label}</span>
                                </span>
                                {item.id === 'settings' && unreadCount > 0 && (
                                  <span className="font-mono-num text-xs font-semibold text-[#D97706] dark:text-[#FBBF24]">
                                    {unreadCount}
                                  </span>
                                )}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </nav>
                <div className="mt-3 space-y-2 border-t border-[#E2E8F0] pt-3 dark:border-[#26364D]">
                  <button
                    type="button"
                    onClick={() => {
                      setActiveTab('profile');
                      setMobileMenuOpen(false);
                    }}
                    className="flex w-full items-center gap-2.5 rounded-[10px] px-2 py-1.5 text-left hover:bg-[#F5F7FC] dark:hover:bg-[#16243A]"
                  >
                    <div className="h-9 w-9 shrink-0 overflow-hidden rounded-full border border-[#E2E8F0] bg-[#EEF2F9] dark:border-[#26364D] dark:bg-[#16243A]">
                      {user.avatarUrl ? <img
                        src={user.avatarUrl}
                        alt={user.name}
                        referrerPolicy="no-referrer"
                        className="h-full w-full object-cover"
                      /> : <User className="m-2 size-5" aria-label={user.name} />}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-xs font-semibold text-[#172033] dark:text-[#F3F6FC]">
                        {user.name}
                      </div>
                      <div className="truncate text-[11px] text-[#64748B] dark:text-[#A4B1C4]">
                        View Profile
                      </div>
                    </div>
                  </button>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={handleCycleTheme}
                      className="fw-btn-secondary flex min-h-[40px] items-center justify-center gap-1.5 px-3 py-2 text-xs"
                    >
                      <ThemeIcon className="h-3.5 w-3.5 text-[var(--fw-secondary)] dark:text-[var(--fw-secondary)]" />
                      {themeLabel}
                    </button>
                    <button
                      type="button"
                      onClick={handleLogout}
                      className="fw-btn-secondary flex min-h-[40px] items-center justify-center gap-1.5 px-3 py-2 text-xs"
                    >
                      <LogOut className="h-3.5 w-3.5" /> Sign Out
                    </button>
                  </div>
                </div>
              </motion.div>
            </div>
          )}
        </AnimatePresence>

        {/* More opens its own right-side menu on mobile. */}
        <AnimatePresence>
          {moreMenuOpen && <div className="no-print fixed inset-0 z-[60] lg:hidden">
            <motion.button type="button" aria-label="Close More menu" onClick={()=>setMoreMenuOpen(false)}
              initial={{opacity:0}} animate={{opacity:1}} exit={{opacity:0}}
              className="absolute inset-0 bg-[#08111F]/50"/>
            <motion.aside role="dialog" aria-modal="true" aria-labelledby="more-menu-title"
              onKeyDown={event=>{
                if (event.key !== 'Tab') return;
                const buttons = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('button:not([disabled])'));
                const first = buttons[0], last = buttons[buttons.length-1];
                if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
                else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
              }}
              initial={{x:'100%'}} animate={{x:0}} exit={{x:'100%'}}
              transition={{type:'spring',stiffness:360,damping:34}}
              className="absolute inset-y-0 right-0 flex w-72 max-w-[85vw] flex-col border-l border-[var(--fw-border)] bg-[var(--fw-surface)] p-4 pb-[max(1rem,env(safe-area-inset-bottom))] shadow-xl">
              <div className="mb-3 flex items-center justify-between border-b border-[var(--fw-border)] pb-3">
                <h2 id="more-menu-title" className="text-lg font-semibold">More</h2>
                <button ref={moreCloseRef} type="button" aria-label="Close More menu" onClick={()=>setMoreMenuOpen(false)}
                  className="grid size-9 place-items-center rounded-xl text-[var(--fw-text-muted)] hover:bg-[var(--fw-secondary-soft)]"><X size={19}/></button>
              </div>
              <nav aria-label="More sections" className="no-scrollbar flex-1 space-y-4 overflow-y-auto">
                {!MORE_MENU_ITEMS.length && <p className="px-2 py-2 text-sm text-[var(--fw-text-muted)]">No items added yet.</p>}
                {MORE_MENU_ITEMS.map(id=>{
                      const item = NAV_ITEMS.find(entry=>entry.id===id);
                      if (!item) return null;
                      const Icon = item.icon;
                      return <button key={item.id} type="button" aria-current={activeTab===item.id?'page':undefined}
                        onClick={()=>{
                          setInsightFilterIds(null); setTxCategoryFilter(null);
                          setActiveTab(item.id); setMoreMenuOpen(false);
                        }}
                        className={'flex min-h-11 w-full items-center gap-3 rounded-xl px-2 text-left text-sm font-medium ' +
                          (activeTab===item.id?'bg-[var(--fw-secondary-soft)] text-[var(--fw-secondary)]':'hover:bg-[var(--fw-secondary-soft)] text-[var(--fw-text)]')}>
                        <Icon className="size-5 shrink-0"/>{item.label}
                      </button>;
                })}
              </nav>
            </motion.aside>
          </div>}
        </AnimatePresence>

        {/* Main Viewport */}
        <div className="flex min-w-0 flex-1 flex-col">
          {/* Top Bar */}
          <header className="no-print sticky top-0 z-30 flex h-14 items-center justify-between gap-2 border-b border-[#E2E8F0] bg-white/95 px-3 backdrop-blur-xs sm:h-16 sm:gap-4 sm:px-8 dark:border-[#26364D] dark:bg-[#101C2E]/95">
            <div className="flex min-w-0 items-center gap-2 sm:gap-3">
              <button
                type="button"
                onClick={() => setMobileMenuOpen(true)}
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[10px] text-[#64748B] hover:bg-[#F5F7FC] lg:hidden dark:text-[#A4B1C4] dark:hover:bg-[#16243A]"
                aria-label="Open navigation"
              >
                <Menu className="h-5 w-5" />
              </button>
              <span className="truncate text-lg font-bold text-[#172033] sm:text-xl dark:text-[#F3F6FC]">
                SMS Finance Wallet
              </span>
            </div>

            <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
              <div ref={alertsMenuRef} className="relative">
                <button
                  type="button"
                  onClick={() => setAlertsMenuOpen((prev) => !prev)}
                  aria-label={`Notifications (${totalAlertBadgeCount} active)`}
                  aria-expanded={alertsMenuOpen}
                  title="Budget & Financial Alerts"
                  className="fw-btn-secondary inline-flex h-9 w-9 items-center justify-center"
                >
                  <span className="relative inline-flex h-4 w-4">
                    <Bell className="h-4 w-4 text-[var(--fw-primary)]" />
                    {totalAlertBadgeCount > 0 && (
                      <span aria-hidden="true" className="font-mono-num absolute right-0 top-0 translate-x-1/2 -translate-y-1/2">
                        <span className="notification-count inline-flex h-[16px] min-w-[16px] items-center justify-center rounded-full border border-white bg-[#DC2626] px-0.5 text-[9px] font-bold leading-none text-white dark:border-[#101C2E]">
                          {totalAlertBadgeCount > 99 ? '99+' : totalAlertBadgeCount}
                        </span>
                      </span>
                    )}
                  </span>
                </button>

                <AnimatePresence>
                  {alertsMenuOpen && (
                    <motion.div
                      initial={{ opacity: 0, y: 6, scale: 0.98 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: 4, scale: 0.98 }}
                      transition={{ duration: 0.15 }}
                      className="fixed inset-x-3 top-16 z-50 rounded-2xl border border-[#E2E8F0] bg-white p-4 shadow-xl sm:absolute sm:inset-x-auto sm:top-auto sm:right-0 sm:mt-2 sm:w-96 dark:border-[#26364D] dark:bg-[#101C2E]"
                    >
                      <div className="mb-3 flex items-center justify-between border-b border-[#E2E8F0] pb-2.5 dark:border-[#26364D]">
                        <span className="text-xs font-semibold text-[#172033] dark:text-[#F3F6FC]">
                          Budget & Financial Alerts
                        </span>
                        <div className="flex items-center gap-3">
                          {unreadCount > 0 && (
                            <button
                              type="button"
                              onClick={handleMarkAllAlertsRead}
                              className="text-[11px] font-medium text-[var(--fw-secondary)] hover:underline dark:text-[var(--fw-secondary)]"
                            >
                              Mark all read
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              setAlertsMenuOpen(false);
                              setActiveTab('budgets');
                            }}
                            className="text-[11px] font-medium text-[#64748B] hover:text-[#172033] dark:text-[#A4B1C4] dark:hover:text-[#F3F6FC]"
                          >
                            Budgets
                          </button>
                        </div>
                      </div>

                      {notifications.length === 0 &&
                      budgetCategoryAlerts.length === 0 &&
                      creditCardAlerts.length === 0 ? (
                        <p className="py-4 text-center text-xs text-[#64748B] dark:text-[#A4B1C4]">
                          All budgets, bills, and card EMI dates are clear right now.
                        </p>
                      ) : (
                        <div className="max-h-72 space-y-2.5 overflow-y-auto pr-1">
                          {creditCardAlerts.map((c) => (
                            <button
                              key={c.key}
                              type="button"
                              onClick={() => {
                                setAlertsMenuOpen(false);
                                setActiveTab('credit-cards');
                              }}
                              className={`w-full rounded-[10px] border p-2.5 text-left text-xs transition-colors ${
                                c.severity === 'ALERT'
                                  ? 'border-[#DC2626]/25 bg-[#DC2626]/6 hover:bg-[#DC2626]/10 dark:border-[#F87171]/30 dark:bg-[#F87171]/10'
                                  : 'border-[#D97706]/25 bg-[#D97706]/6 hover:bg-[#D97706]/10 dark:border-[#FBBF24]/30 dark:bg-[#FBBF24]/10'
                              }`}
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-semibold text-[#172033] dark:text-[#F3F6FC]">
                                  {c.title}
                                </span>
                                <span
                                  className={`font-mono-num text-[11px] font-semibold ${
                                    c.severity === 'ALERT'
                                      ? 'text-[#DC2626] dark:text-[#F87171]'
                                      : 'text-[#D97706] dark:text-[#FBBF24]'
                                  }`}
                                >
                                  {c.daysUntil === 0
                                    ? 'Today'
                                    : c.daysUntil === 1
                                      ? 'Tomorrow'
                                      : `In ${c.daysUntil}d`}
                                </span>
                              </div>
                              <p className="mt-0.5 text-[11px] text-[#64748B] dark:text-[#A4B1C4]">
                                {hideBalances ? c.nextDate : c.message}
                              </p>
                            </button>
                          ))}

                          {budgetCategoryAlerts.map((b) => (
                            <div
                              key={getBudgetAlertKey(b)}
                              className={`rounded-[10px] border p-2.5 text-xs ${
                                b.isExceeded
                                  ? 'border-[#DC2626]/25 bg-[#DC2626]/6 dark:border-[#F87171]/30 dark:bg-[#F87171]/10'
                                  : 'border-[#D97706]/25 bg-[#D97706]/6 dark:border-[#FBBF24]/30 dark:bg-[#FBBF24]/10'
                              }`}
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-semibold text-[#172033] dark:text-[#F3F6FC]">
                                  {b.categoryName}
                                </span>
                                <span
                                  className={`font-mono-num text-[11px] font-semibold ${
                                    b.isExceeded
                                      ? 'text-[#DC2626] dark:text-[#F87171]'
                                      : 'text-[#D97706] dark:text-[#FBBF24]'
                                  }`}
                                >
                                  {b.isExceeded ? 'Exceeded' : 'Used'} · {b.utilizationPct}%
                                </span>
                              </div>
                              <p className="mt-0.5 text-[11px] text-[#64748B] dark:text-[#A4B1C4]">
                                {b.isExceeded
                                  ? `Limit exceeded by ${formatInrFromPaise(b.overagePaise, hideBalances)}.`
                                  : `${b.monthKey} · ${formatInrFromPaise(b.remainingPaise,hideBalances)} remaining.`}
                              </p>
                            </div>
                          ))}

                          {notifications.slice(0, 6).map((n) => (
                            <div
                              key={n.id}
                              className="rounded-[10px] border border-[#E2E8F0] p-2.5 text-xs dark:border-[#26364D]"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span
                                  className={`font-medium ${
                                    n.read
                                      ? 'text-[#64748B] dark:text-[#A4B1C4]'
                                      : 'text-[#172033] dark:text-[#F3F6FC]'
                                  }`}
                                >
                                  {n.title}
                                </span>
                                {!n.read && (
                                  <span className="text-[10px] font-semibold text-[#D97706] dark:text-[#FBBF24]">
                                    Unread
                                  </span>
                                )}
                              </div>
                              <p className="mt-0.5 text-[11px] text-[#64748B] dark:text-[#A4B1C4]">
                                {n.message}
                              </p>
                            </div>
                          ))}
                        </div>
                      )}
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>

              <div ref={themeMenuRef} className="relative">
                <button
                  type="button"
                  onClick={() => { setThemeMenuOpen(open => !open); setAlertsMenuOpen(false); }}
                  aria-label={`Appearance: ${themeLabel}`}
                  aria-expanded={themeMenuOpen}
                  title="Appearance"
                  className="fw-btn-secondary inline-flex h-9 w-9 items-center justify-center"
                >
                  <Moon className="h-4 w-4 text-[var(--fw-secondary)]" />
                </button>
                {themeMenuOpen && (
                  <div className="absolute right-0 z-50 mt-2 w-40 rounded-xl border border-[#E2E8F0] bg-white p-1.5 shadow-lg dark:border-[#26364D] dark:bg-[#101C2E]" aria-label="Appearance options">
                    {([{ mode: 'light', label: 'Light', icon: Sun }, { mode: 'dark', label: 'Dark', icon: Moon }, { mode: 'system', label: 'System', icon: Monitor }] as const).map(({ mode, label, icon: Icon }) => (
                      <button key={mode} type="button" onClick={() => void handleSetTheme(mode)} aria-pressed={user.preferences.theme === mode}
                        className={`flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm ${user.preferences.theme === mode ? 'bg-[var(--fw-secondary-soft)] font-semibold text-[var(--fw-secondary)]' : 'hover:bg-[#F5F7FC] dark:hover:bg-[#16243A]'}`}>
                        <Icon className="h-4 w-4" />{label}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={() => {
                  setEditingTx(null);
                  setTxModalInitialType('EXPENSE');
                  setShowTxModal(true);
                }}
                className={'fw-btn-primary hidden min-h-[38px] shrink-0 items-center gap-1.5 px-4 py-2 text-xs whitespace-nowrap ' + (activeTab === 'dashboard' ? '' : 'sm:inline-flex')}
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Add Transaction</span>
              </button>
            </div>
          </header>

          {/* Content Area */}
          <PullRefresh refresh={async () => { api.refreshCloudCache(); await loadWorkspaceData(); }}>
          <main className={'mx-auto w-full max-w-7xl flex-1 px-3.5 py-4 sm:p-8 ' + (activeTab === 'dashboard' ? 'pb-36 sm:pb-36 lg:pb-24' : 'pb-24 lg:pb-8')}>
            <WorkspaceSyncIndicator status={workspaceSync?.uid === user.id ? workspaceSync.status : undefined}/>
            {loadError && (
              <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-[10px] border border-[#DC2626]/25 bg-[#DC2626]/8 px-4 py-3 text-sm text-[#DC2626] dark:border-[#F87171]/30 dark:bg-[#F87171]/10 dark:text-[#F87171]">
                <span>{loadError}</span>
                <button
                  type="button"
                  onClick={() => {
                    api.refreshCloudCache();
                    void loadWorkspaceData();
                  }}
                  disabled={loading}
                  className="inline-flex items-center gap-1.5 rounded-[8px] border border-[#DC2626]/30 bg-white/80 px-3 py-1.5 text-xs font-medium text-[#DC2626] transition-colors hover:bg-white disabled:opacity-50 dark:border-[#F87171]/35 dark:bg-[#101C2E] dark:text-[#F87171] dark:hover:bg-[#16243A]"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
                  Retry Sync
                </button>
              </div>
            )}

            {!dashboard && loading ? (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
                {[1, 2, 3, 4].map((i) => (
                  <div
                    key={i}
                    className="fw-card h-28 animate-pulse"
                  />
                ))}
              </div>
            ) : dashboard ? (
              <AnimatePresence mode="wait">
                <motion.div
                  key={activeTab}
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -4 }}
                  transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                >
                {activeTab === 'dashboard' && (
                  pendingAlerts > 0 && <button className="fw-card mb-4 flex min-h-12 w-full items-center justify-between px-4 text-sm"
                    onClick={()=>setActiveTab('imports')}>
                    <span>{pendingAlerts} bank alerts to review</span><strong>Review →</strong>
                  </button>
                )}
                {activeTab === 'dashboard' && (
                  <DashboardView onToggleBalance={handleToggleHideBalances}
                    onAddAccount={() => setShowBankAccountSheet(true)}
                    personalization={personalization}
                    user={user}
                    data={dashboard}
                    categories={categories}
                    transactions={transactions}
                    hideBalances={hideBalances}
                    dateFormat={user.preferences.dateFormat}
                    onNavigate={(tab) => setActiveTab(tab as NavTab)}
                    onOpenAddTransaction={(initialType = 'EXPENSE') => {
                      setEditingTx(null);
                      setTxModalInitialType(initialType);
                      setShowTxModal(true);
                    }}
                    onInspectInsight={handleInspectInsight}
                    onInspectTransaction={(tx) => {
                      if (tx.type === 'GOAL_FUNDING') { setActiveTab('goals'); return; }
                      setEditingTx(tx);
                      setShowTxModal(true);
                    }}
                    onOpenCategoryTransactions={(categoryId) => {
                      setInsightFilterIds(null);
                      setTxCategoryFilter(categoryId);
                      setActiveTab('transactions');
                    }}
                    onUserUpdated={setUser}
                    onRefresh={loadWorkspaceData}
                  />
                )}

                {activeTab === 'loans' && <LoansView hidden={hideBalances} dateFormat={user.preferences.dateFormat} loanRevision={loanSyncRevision} onLoansChanged={() => setLoanSyncRevision(n => n + 1)} />}

                {activeTab === 'credit-cards' && (
                  <CreditCardsView
                    accounts={dashboard.accounts}
                    transactions={transactions}
                    categories={categories}
                    hideBalances={hideBalances}
                    dateFormat={user.preferences.dateFormat}
                    onAddAccount={() => setShowBankAccountSheet(true)}
                    onRefresh={loadWorkspaceData}
                  />
                )}

                {activeTab === 'transactions' && (
                  <TransactionsView
                    transactions={transactions}
                    accounts={dashboard.accounts}
                    categories={categories}
                    hideBalances={hideBalances}
                    dateFormat={user.preferences.dateFormat}
                    timezone={user.preferences.timezone}
                    initialFilterIds={insightFilterIds}
                    initialCategoryId={txCategoryFilter}
                    onClearFilterIds={() => setInsightFilterIds(null)}
                    onClearCategoryFilter={() => setTxCategoryFilter(null)}
                    onAddNew={(initialType = 'EXPENSE') => {
                      setEditingTx(null);
                      setTxModalInitialType(initialType);
                      setShowTxModal(true);
                    }}
                    onEdit={(tx) => {
                      if (tx.type === 'GOAL_FUNDING') { setActiveTab('goals'); return; }
                      setEditingTx(tx);
                      setShowTxModal(true);
                    }}
                    onRefresh={loadWorkspaceData}
                  />
                )}

                {activeTab === 'imports' && (
                  <SmsImportView
                    key={user.id}
                    uid={user.id}
                    transactions={transactions}
                    pendingCount={pendingAlerts}
                    onPending={setPendingAlerts}
                    accounts={dashboard.accounts}
                    categories={categories}
                    batches={importBatches}
                    smsConsent={user.preferences.smsDetectionConsent}
                    onRefresh={loadWorkspaceData}
                  />
                )}

                {activeTab === 'goals' && (
                  <SavingsGoalsView goals={goals} accounts={dashboard.accounts} hideBalances={hideBalances}
                    dateFormat={user.preferences.dateFormat} onRefresh={loadWorkspaceData} />
                )}
                {activeTab === 'budgets' && (
                  <section aria-label="Budgets">
                    <div className="flex items-center justify-between">
                      <h1 className="font-display text-xl font-semibold text-[var(--fw-text)]">Budgets</h1>
                      <button type="button" aria-label="Add budget" title="Add budget" onClick={() => { setBudgetNotice(''); setShowBudgetSheet(true); }}
                        className="grid size-9 place-items-center rounded-full border border-[var(--fw-border)] text-[var(--fw-secondary)] hover:bg-[var(--fw-secondary-soft)]">
                        <Plus size={18}/>
                      </button>
                    </div>
                    {budgetNotice && <p role="status" className="mt-2 text-sm text-[var(--fw-secondary)]">{budgetNotice}</p>}
                    {showBudgetSheet && <BudgetCreateSheet categories={categories} onClose={() => setShowBudgetSheet(false)}
                      onCreated={async () => { setBudgetNotice('Budget set for this month.'); await loadWorkspaceData(); }}/>}
                  </section>
                )}

                {activeTab === 'analytics' && analytics && (
                  <AnalyticsHealthView
                    analytics={analytics}
                    accounts={dashboard.accounts}
                    transactions={transactions} categories={categories} userId={user.id}
                    onInspectTransactions={ids=>{setInsightFilterIds(ids); setActiveTab('transactions');}}
                    healthScore={dashboard.healthScore}
                    range={analyticsRange}
                    hideBalances={hideBalances}
                    dateFormat={user.preferences.dateFormat}
                    onRangeChange={setAnalyticsRange}
                  />
                )}

                {activeTab === 'intelligence' && (
                  <IntelligenceSimulatorView
                    loanRevision={loanSyncRevision}
                    insights={dashboard.insights}
                    forecast={dashboard.forecast}
                    recurringPayments={recurringPayments}
                    monthlySeries={dashboard.monthlySeries}
                    monthlyIncomeTargetPaise={user.preferences.monthlyIncomeTargetPaise}
                    savedScenarios={scenarios}
                    hideBalances={hideBalances}
                    dateFormat={user.preferences.dateFormat}
                    onInspectInsight={handleInspectInsight}
                    onRefreshScenarios={loadWorkspaceData}
                  />
                )}

                {activeTab === 'shared-expenses' && <SharedExpensesView uid={user.id} extras={walletExtras.value} ready={walletExtras.ready} error={walletExtras.error || (user.isDemo ? 'Sign in to sync shared expenses.' : undefined)} hidden={hideBalances} />}
                {activeTab === 'settings' && <NotificationPreferences uid={user.id} extras={walletExtras.value} ready={walletExtras.ready} error={walletExtras.error} />}
                {activeTab === 'settings' && <MerchantRulesSettings categories={categories} onRefresh={loadWorkspaceData} />}
                {activeTab === 'settings' && androidAlerts && <DeviceSettings bills={user.preferences.notifyUpcomingBills !== false && walletExtras.value.notificationTypes.payment}/>}
                {activeTab === 'profile' && (
                  <ProfileView
                    user={user}
                    personalization={personalization}
                    onPersonalizationChange={updatePersonalization}
                    dashboard={dashboard}
                    accounts={dashboard.accounts}
                    transactions={transactions}
                    goals={goals}
                    recurringPayments={recurringPayments}
                    hideBalances={hideBalances}
                    onUserUpdated={setUser}
                    onNavigate={(tab) => setActiveTab(tab)}
                    onLoggedOut={handleLogout}
                    onRefresh={loadWorkspaceData}
                  />
                )}

                {(activeTab === 'recurring' ||
                  activeTab === 'reports' ||
                  activeTab === 'settings') && (
                  <RecurringReportsSettingsView
                    loanRevision={loanSyncRevision}
                    activeSection={activeTab}
                    user={user}
                    dashboard={dashboard}
                    recurringPayments={recurringPayments}
                    notifications={notifications}
                    accounts={dashboard.accounts}
                    categories={categories}
                    transactions={transactions}
                    hideBalances={hideBalances}
                    onUserUpdated={setUser}
                    onLoggedOut={handleLogout}
                    onRefresh={loadWorkspaceData}
                  />
                )}
                </motion.div>
              </AnimatePresence>
            ) : null}
          </main></PullRefresh>
        </div>
      </div>

      {activeTab === 'dashboard' && dashboard && <button type="button" aria-label="Add transaction" title="Add transaction"
        onClick={() => {
          setEditingTx(null);
          setTxModalInitialType('EXPENSE');
          setShowTxModal(true);
        }}
        className="no-print fixed right-4 bottom-[calc(4.75rem+env(safe-area-inset-bottom))] z-35 grid size-11 place-items-center rounded-full bg-[var(--fw-primary)] text-white shadow-md transition-transform active:scale-95 lg:right-6 lg:bottom-6 dark:text-[#08111F]">
        <Plus size={21} aria-hidden="true"/>
      </button>}

      {/* Classic Mobile Bottom Navigation Dock */}
      <nav
        aria-label="Quick navigation"
        className="no-print fixed inset-x-0 bottom-0 z-40 grid grid-cols-5 items-end border-t border-[#E2E8F0] bg-white/95 px-2 pt-1.5 pb-[max(0.5rem,env(safe-area-inset-bottom))] shadow-[0_-4px_20px_rgba(11,31,77,0.06)] backdrop-blur-md lg:hidden dark:border-[#26364D] dark:bg-[#101C2E]/95 dark:shadow-[0_-4px_20px_rgba(0,0,0,0.35)]"
      >
        {(
          [
            { id: 'dashboard', label: 'Home', icon: House },
            { id: 'transactions', label: 'Transactions', icon: ArrowDownUp },
            { id: 'reports', label: 'Reports', icon: FileText },
            { id: 'goals', label: 'Goals', icon: Target },
            { id: 'more', label: 'More', icon: Menu },
          ] as const
        ).map((item) => {
          const Icon = item.icon;
          const isCurrent = item.id === 'more' ? !['dashboard','transactions','reports','goals'].includes(activeTab) : activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              aria-current={isCurrent && item.id !== 'more' ? 'page' : undefined}
              ref={item.id === 'more' ? moreTriggerRef : undefined}
              aria-expanded={item.id === 'more' ? moreMenuOpen : undefined}
              onClick={() => {
                if (item.id === 'more') return setMoreMenuOpen(true);
                if (item.id !== 'transactions') {
                  setInsightFilterIds(null);
                  setTxCategoryFilter(null);
                }
                setActiveTab(item.id);
              }}
              className={`relative flex min-h-[48px] flex-col items-center justify-center gap-1 py-1 text-[11px] font-medium transition-colors ${
                isCurrent
                  ? 'text-[var(--fw-primary)] dark:text-[var(--fw-primary)]'
                  : 'text-[#64748B] dark:text-[#A4B1C4]'
              }`}
            >
              {isCurrent && (
                <span
                  aria-hidden="true"
                  className="absolute top-0 h-0.5 w-6 rounded-full bg-[var(--fw-secondary)] dark:bg-[var(--fw-secondary)]"
                />
              )}
              <Icon className={'h-5 w-5 ' + (item.id === 'dashboard' && isCurrent ? 'fill-[var(--fw-secondary-soft)]' : '')} />
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>

      <BudgetAlertToasts
        alerts={activeToastAlerts}
        cardAlerts={activeCardToastAlerts}
        hideBalances={hideBalances}
        onDismiss={handleDismissBudgetAlert}
        onDismissCardAlert={handleDismissCardAlert}
        onDismissAll={handleDismissAllBudgetAlerts}
        onViewBudgets={() => setActiveTab('budgets')}
        onViewCards={() => setActiveTab('credit-cards')}
      />

      {showBankAccountSheet && <BankAccountSheet onClose={() => setShowBankAccountSheet(false)} onSaved={loadWorkspaceData}/>}

      {showTxModal && dashboard && (
        <TransactionModal
          accounts={dashboard.accounts}
          categories={categories}
          editingTx={editingTx}
          initialType={txModalInitialType}
          onClose={() => {
            setShowTxModal(false);
            setEditingTx(null);
            setTxModalInitialType('EXPENSE');
          }}
          onSaved={loadWorkspaceData}
          onAddAccount={() => setShowBankAccountSheet(true)}
        />
      )}
    </div>
  );
}
