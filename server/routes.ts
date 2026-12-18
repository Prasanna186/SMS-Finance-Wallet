import { nextRecurringDate } from '../shared/recurring.ts';
import { isTransactionTime, validTransactionTime } from '../shared/transactionTime.ts';
import { goalContributionDetails, goalError, goalFundingTransaction, linkLegacyGoalFunding, recordSavings, removeGoalFunding, updatedGoalDetails } from '../shared/savings.ts';
import { recordLoanInstallment, undoLoanInstallment, validateLoanDetails, type LoanDetails } from '../shared/loans.ts';
import { walletDate } from '../shared/financeEngine.ts';
import crypto from 'node:crypto';
import type { Express, NextFunction, Request, Response } from 'express';
import type {
  AccountRecord,
  AccountType,
  BudgetAdvisorContextPayload,
  BudgetRecord,
  CategoryRecord,
  LedgerEntry,
  LoanRecord,
  RecurringPaymentRecord,
  SavingsGoalRecord,
  ScenarioInput,
  TimeRangePreset,
  TransactionRecord,
  TransactionSplit,
  TransactionType,
  WorkspaceBackupBundle,
} from '../shared/types.ts';
import {
  buildAnalytics,
  buildBudgetAdvisorContextPayload,
  buildBudgetRecommendations,
  buildDashboard,
  buildDemoDatasetForUser,
  buildExplainableInsights,
  buildForecast,
  buildHealthScore,
  buildTransactionsCsv,
  computeAccountBalances,
  DEMO_ID_PREFIX,
  detectDuplicateTransaction,
  evaluateBudgetLimitNotifications,
  evaluateCreditCardDueNotifications,
  formatInr,
  normalizeCardColor,
  normalizeCardMonthYear,
  parseCsvStatement,
  parseSmsMessages,
  runSimulation,
  sanitizeWorkspaceBackupBundle,
} from './financeEngine.ts';
import { verifyFirebaseIdToken } from './firebaseAdmin.ts';
import { createRateLimiter } from './security.ts';
import {
  adviseMonthlyBudgetWithAi,
  queryFinancialAssistant,
  queryFinancialAssistantWithContext,
  suggestTransactionCategoryWithAi,
  type CategorySuggestionCandidate,
} from './geminiService.ts';
import {
  buildLedgerForTransaction,
  createDefaultCategoriesForUser,
  createSession,
  defaultPreferences,
  generateId,
  hashPassword,
  hashToken,
  loadDb,
  sanitizeUser,
  saveDb,
  verifyPassword,
} from './store.ts';

interface AuthedRequest extends Request {
  userId?: string;
  tokenHash?: string;
}

const authRateLimit = createRateLimiter(30, 60000);
const aiRateLimit = createRateLimiter(20, 60000);
function checkAuthRateLimit(ip: string): boolean {
  return authRateLimit(ip).allowed;
}

function allowAiRequest(userId: string, res: Response): boolean {
  const result = aiRateLimit(userId);
  if (!result.allowed) {
    res.setHeader('Retry-After', String(result.retryAfter));
    res.status(429).json({ error: 'Too many AI requests. Please try again shortly.' });
  }
  return result.allowed;
}

function hasOversizedAiContext(value: unknown): boolean {
  return value != null && Buffer.byteLength(JSON.stringify(value), 'utf8') > 64 * 1024;
}

const SESSION_COOKIE_NAME = 'fw_session';

function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!cookieHeader) return out;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (!key) continue;
    try {
      out[key] = decodeURIComponent(val);
    } catch {
      out[key] = val;
    }
  }
  return out;
}

function isHttpsRequest(req: Request): boolean {
  const xfProto = String(req.headers['x-forwarded-proto'] ?? '').toLowerCase();
  return req.secure || xfProto.includes('https');
}

function setSessionCookie(res: Response, req: Request, token: string): void {
  const https = isHttpsRequest(req);
  const parts = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    `Max-Age=${7 * 24 * 60 * 60}`,
    https ? 'SameSite=None' : 'SameSite=Lax',
  ];
  if (https) {
    parts.push('Secure', 'Partitioned');
  }
  res.setHeader('Set-Cookie', parts.join('; '));
}

function clearSessionCookie(res: Response, req: Request): void {
  const https = isHttpsRequest(req);
  const parts = [
    `${SESSION_COOKIE_NAME}=`,
    'Path=/',
    'HttpOnly',
    'Max-Age=0',
    https ? 'SameSite=None' : 'SameSite=Lax',
  ];
  if (https) {
    parts.push('Secure', 'Partitioned');
  }
  res.setHeader('Set-Cookie', parts.join('; '));
}

function extractRawToken(req: Request): { rawToken: string | null; fromCookie: boolean } {
  const header = req.headers.authorization;
  if (header && header.startsWith('Bearer ')) {
    const bearer = header.slice(7).trim();
    if (bearer) return { rawToken: bearer, fromCookie: false };
  }
  const cookies = parseCookies(req.headers.cookie);
  const cookieToken = cookies[SESSION_COOKIE_NAME];
  if (cookieToken) return { rawToken: cookieToken, fromCookie: true };
  return { rawToken: null, fromCookie: false };
}

function hasValidCookieMutationCsrf(req: Request): boolean {
  if (req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS') {
    return true;
  }
  if (req.headers['x-requested-with'] === 'SMSFinanceWallet') {
    return true;
  }
  const origin = req.headers.origin;
  const host = String(req.headers['x-forwarded-host'] || req.headers.host || '').split(',')[0].trim();
  if (origin && host) {
    try {
      return new URL(origin).host === host;
    } catch {
      return false;
    }
  }
  return false;
}

function requireAuth(req: AuthedRequest, res: Response, next: NextFunction): void {
  const { rawToken, fromCookie } = extractRawToken(req);
  if (!rawToken) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }
  if (fromCookie && !hasValidCookieMutationCsrf(req)) {
    res.status(403).json({ error: 'Invalid request origin for session cookie.' });
    return;
  }
  const db = loadDb();
  const tHash = hashToken(rawToken);
  const now = Date.now();
  const session = db.sessions.find(
    (s) => s.tokenHash === tHash && new Date(s.expiresAt).getTime() > now
  );
  if (!session) {
    res.status(401).json({ error: 'Session expired or invalid. Please sign in again.' });
    return;
  }
  const user = db.users.find((u) => u.id === session.userId);
  if (!user) {
    res.status(401).json({ error: 'User account not found.' });
    return;
  }
  req.userId = user.id;
  req.tokenHash = tHash;
  next();
}

function toPaise(val: unknown): number {
  const num = Number(val);
  if (!Number.isFinite(num)) return 0;
  return Math.round(num * 100);
}

export function registerApiRoutes(app: Express): void {
  app.get('/api/v1/healthz', (_req, res) => {
    res.json({ status: 'ok' });
  });

  // --- Module 01: Authentication & User Management ---
  app.post('/api/v1/auth/register', async (req, res) => {
    const ip = req.ip ?? 'unknown';
    if (!checkAuthRateLimit(ip)) {
      res.status(429).json({ error: 'Too many requests. Please wait a minute.' });
      return;
    }

    const name = String(req.body?.name ?? '').trim();
    const email = String(req.body?.email ?? '').trim().toLowerCase();
    const password = String(req.body?.password ?? '');
    const monthlyIncomeInr = Number(req.body?.monthlyIncomeInr ?? 0);

    if (!name || name.length < 2) {
      res.status(400).json({ error: 'Full name must be at least 2 characters.' });
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      res.status(400).json({ error: 'Please enter a valid email address.' });
      return;
    }
    if (password.length < 8) {
      res.status(400).json({ error: 'Password must be at least 8 characters.' });
      return;
    }

    const db = loadDb();
    if (db.users.some((u) => u.email === email)) {
      res.status(409).json({ error: 'An account with this email already exists.' });
      return;
    }

    const userId = generateId('usr');
    const { hash, salt } = hashPassword(password);
    const prefs = defaultPreferences();
    if (Number.isFinite(monthlyIncomeInr) && monthlyIncomeInr > 0) {
      prefs.monthlyIncomeTargetPaise = Math.round(monthlyIncomeInr * 100);
    }

    const newUser = {
      id: userId,
      name,
      email,
      isDemo: false,
      authProvider: 'password' as const,
      avatarUrl: '/src/assets/images/avatar_indian_professional_1796641853566.jpg',
      createdAt: new Date().toISOString(),
      passwordHash: hash,
      passwordSalt: salt,
      preferences: prefs,
    };

    db.users.push(newUser);
    db.categories.push(...createDefaultCategoriesForUser(userId));
    const token = createSession(db, userId);
    await saveDb(db);

    setSessionCookie(res, req, token);
    res.status(201).json({ token, user: sanitizeUser(newUser) });
  });

  app.post('/api/v1/auth/login', async (req, res) => {
    const ip = req.ip ?? 'unknown';
    if (!checkAuthRateLimit(ip)) {
      res.status(429).json({ error: 'Too many login attempts. Please wait a minute.' });
      return;
    }

    const email = String(req.body?.email ?? '').trim().toLowerCase();
    const password = String(req.body?.password ?? '');

    if (!email || !password) {
      res.status(400).json({ error: 'Email and password are required.' });
      return;
    }

    const db = loadDb();
    const user = db.users.find((u) => u.email === email);
    if (!user || !verifyPassword(password, user.passwordHash, user.passwordSalt)) {
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }

    const token = createSession(db, user.id);
    await saveDb(db);
    setSessionCookie(res, req, token);
    res.json({ token, user: sanitizeUser(user) });
  });

  app.post('/api/v1/auth/google', async (req, res) => {
    const ip = req.ip ?? 'unknown';
    if (!checkAuthRateLimit(ip)) {
      res.status(429).json({ error: 'Too many login attempts. Please wait a minute.' });
      return;
    }

    const idToken = String(req.body?.idToken ?? '').trim();
    if (!idToken) {
      res.status(400).json({ error: 'Google ID token is required.' });
      return;
    }

    try {
      const decoded = await verifyFirebaseIdToken(idToken);
      const email = decoded.email?.trim().toLowerCase();
      if (!email || !decoded.email_verified) {
        res.status(401).json({ error: 'Verified Google email is required to sign in.' });
        return;
      }

      const db = loadDb();
      let user = db.users.find(
        (u) => u.firebaseUid === decoded.uid || u.email === email
      );

      if (!user) {
        const userId = generateId('usr');
        const { hash, salt } = hashPassword(crypto.randomBytes(32).toString('hex'));
        const displayName =
          decoded.name?.trim() || email.split('@')[0] || 'Google User';
        user = {
          id: userId,
          name: displayName.slice(0, 120),
          email,
          isDemo: false,
          authProvider: 'google',
          firebaseUid: decoded.uid,
          avatarUrl:
            decoded.picture ||
            '/src/assets/images/avatar_indian_professional_1796641853566.jpg',
          createdAt: new Date().toISOString(),
          passwordHash: hash,
          passwordSalt: salt,
          preferences: defaultPreferences(),
        };
        db.users.push(user);
        db.categories.push(...createDefaultCategoriesForUser(userId));
      } else {
        user.firebaseUid = decoded.uid;
        if (!user.authProvider) user.authProvider = 'google';
        if (decoded.picture) user.avatarUrl = decoded.picture;
      }

      const token = createSession(db, user.id);
      await saveDb(db);
      setSessionCookie(res, req, token);
      res.json({ token, user: sanitizeUser(user) });
    } catch {
      res.status(401).json({ error: 'Unable to verify Google Sign-In session.' });
    }
  });

  app.post('/api/v1/auth/logout', async (req: AuthedRequest, res) => {
    const { rawToken, fromCookie } = extractRawToken(req);
    if (fromCookie && !hasValidCookieMutationCsrf(req)) {
      res.status(403).json({ error: 'Invalid request origin.' });
      return;
    }
    if (rawToken) {
      const db = loadDb();
      const tHash = hashToken(rawToken);
      db.sessions = db.sessions.filter((s) => s.tokenHash !== tHash);
      await saveDb(db);
    }
    clearSessionCookie(res, req);
    res.json({ ok: true });
  });

  app.get('/api/v1/users/me', requireAuth, (req: AuthedRequest, res) => {
    const db = loadDb();
    const user = db.users.find((u) => u.id === req.userId);
    if (!user) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }
    res.json({ user: sanitizeUser(user) });
  });

  app.put('/api/v1/users/me', requireAuth, async (req: AuthedRequest, res) => {
    const db = loadDb();
    const user = db.users.find((u) => u.id === req.userId);
    if (!user) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }
    if (req.body?.name !== undefined) {
      if (typeof req.body.name !== 'string' || req.body.name.trim().length < 2) {
        res.status(400).json({ error: 'Full name must be at least 2 characters.' });
        return;
      }
      user.name = req.body.name.trim().slice(0, 120);
    }
    if (req.body?.preferences && typeof req.body.preferences === 'object') {
      const p = req.body.preferences;
      user.preferences = {
        ...user.preferences,
        country:
          typeof p.country === 'string' && p.country.trim()
            ? p.country.trim().slice(0, 64)
            : user.preferences.country,
        currency:
          typeof p.currency === 'string' && p.currency.trim()
            ? p.currency.trim().slice(0, 16)
            : user.preferences.currency,
        timezone:
          typeof p.timezone === 'string' && p.timezone.trim()
            ? p.timezone.trim().slice(0, 64)
            : user.preferences.timezone,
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
    await saveDb(db);
    res.json({ user: sanitizeUser(user) });
  });

  app.delete('/api/v1/users/me', async (req: AuthedRequest, res, next) => {
    if (!req.body?.firebaseIdToken) { requireAuth(req, res, next); return; }
    try {
      const decoded = await verifyFirebaseIdToken(String(req.body.firebaseIdToken));
      if (!decoded.email_verified || !Number.isFinite(decoded.auth_time) ||
          Math.abs(Date.now() / 1000 - decoded.auth_time) > 300) throw new Error('Recent sign-in required');
      const account = loadDb().users.find(u => u.firebaseUid === decoded.uid);
      // A previous attempt may already have removed the linked server account.
      if (!account) { res.json({ deleted: true }); return; }
      req.userId = account.id;
      next();
    } catch {
      res.status(401).json({ error: 'Sign in again before deleting your account.' });
    }
  }, async (req: AuthedRequest, res) => {
    const db = loadDb();
    const uid = req.userId!;
    const account = db.users.find(u => u.id === uid);
    if (!account || account.isDemo) {
      res.status(403).json({ error: 'This account cannot be deleted here.' });
      return;
    }
    if (!req.body?.firebaseIdToken && (account.authProvider === 'google' || typeof req.body?.password !== 'string' ||
      !verifyPassword(req.body.password, account.passwordHash, account.passwordSalt))) {
      res.status(401).json({ error: 'Confirm your account credentials before deleting.' });
      return;
    }
    db.users = db.users.filter((u) => u.id !== uid);
    db.sessions = db.sessions.filter((s) => s.userId !== uid);
    db.accounts = db.accounts.filter((a) => a.userId !== uid);
    db.categories = db.categories.filter((c) => c.userId !== uid);
    db.recycled = db.recycled?.filter(t => t.userId !== uid);
    db.transactions = db.transactions.filter((t) => t.userId !== uid);
    db.ledgerEntries = db.ledgerEntries.filter((l) => l.userId !== uid);
    db.budgets = db.budgets.filter((b) => b.userId !== uid);
    db.goals = db.goals.filter((g) => g.userId !== uid);
    db.loans = (db.loans ?? []).filter(l => l.userId !== uid);
    db.recurringPayments = db.recurringPayments.filter((r) => r.userId !== uid);
    db.scenarios = db.scenarios.filter((s) => s.userId !== uid);
    db.importBatches = db.importBatches.filter((i) => i.userId !== uid);
    db.notifications = db.notifications.filter((n) => n.userId !== uid);
    await saveDb(db);
    clearSessionCookie(res, req);
    res.json({ deleted: true });
  });

  app.get('/api/v1/sync/legacy-export', requireAuth, (req: AuthedRequest, res) => {
    const db = loadDb();
    const uid = req.userId!;
    const user = db.users.find((u) => u.id === uid);
    res.json({
      preferences: user?.preferences ?? defaultPreferences(),
      accounts: db.accounts.filter((a) => a.userId === uid),
      categories: db.categories.filter((c) => c.userId === uid),
      transactions: db.transactions.filter((t) => t.userId === uid),
      ledgerEntries: db.ledgerEntries.filter((l) => l.userId === uid),
      budgets: db.budgets.filter((b) => b.userId === uid),
      goals: db.goals.filter((g) => g.userId === uid),
      recurringPayments: db.recurringPayments.filter((r) => r.userId === uid),
      scenarios: db.scenarios.filter((s) => s.userId === uid),
      importBatches: db.importBatches.filter((i) => i.userId === uid),
      notifications: db.notifications.filter((n) => n.userId === uid),
    });
  });

  // --- Module 02: Dashboard ---
  app.get('/api/v1/dashboard', requireAuth, async (req: AuthedRequest, res) => {
    const db = loadDb();
    const cardNotifs = evaluateCreditCardDueNotifications(db, req.userId!);
    if (cardNotifs.length > 0) {
      db.notifications.unshift(...cardNotifs);
      await saveDb(db);
    }
    const range = (String(req.query.range ?? 'month') as TimeRangePreset) || 'month';
    const start = req.query.start ? String(req.query.start) : undefined;
    const end = req.query.end ? String(req.query.end) : undefined;
    const payload = buildDashboard(db, req.userId!, range, start, end);
    res.json(payload);
  });

  // --- Module 03: Accounts & Double-Entry Transfers ---
  app.get('/api/v1/accounts', requireAuth, (req: AuthedRequest, res) => {
    const db = loadDb();
    res.json({ accounts: computeAccountBalances(db, req.userId!) });
  });

  app.post('/api/v1/accounts', requireAuth, async (req: AuthedRequest, res) => {
    const name = String(req.body?.name ?? '').trim().slice(0, 120);
    const institution =
      (String(req.body?.institution ?? '').trim() || 'Bank / Wallet').slice(0, 120);
    const rawType = String(req.body?.type ?? 'BANK');
    const validAccountTypes: AccountType[] = [
      'BANK',
      'SAVINGS',
      'CASH',
      'UPI',
      'CREDIT_CARD',
      'DIGITAL_WALLET',
      'OTHER',
    ];
    if (!validAccountTypes.includes(rawType as AccountType)) {
      res.status(400).json({ error: 'Invalid account type specified.' });
      return;
    }
    const type = rawType as AccountType;
    const accountMask = String(req.body?.accountMask ?? '').trim().slice(0, 8) || '0000';
    const openingBalancePaise = toPaise(req.body?.openingBalanceInr ?? 0);
    const creditLimitPaise =
      req.body?.creditLimitInr !== undefined && Number(req.body.creditLimitInr) > 0
        ? toPaise(req.body.creditLimitInr)
        : undefined;
    const rawNetwork = String(req.body?.cardNetwork ?? '');
    const cardNetwork = (['Visa', 'Mastercard', 'RuPay', 'Amex', 'Other'] as const).includes(
      rawNetwork as 'Visa' | 'Mastercard' | 'RuPay' | 'Amex' | 'Other'
    )
      ? (rawNetwork as AccountRecord['cardNetwork'])
      : undefined;
    const cardVariant =
      typeof req.body?.cardVariant === 'string' && req.body.cardVariant.trim()
        ? req.body.cardVariant.trim().slice(0, 120)
        : undefined;
    const cardColor = normalizeCardColor(req.body?.cardColor);
    const validFrom = normalizeCardMonthYear(req.body?.validFrom);
    const validThru = normalizeCardMonthYear(req.body?.validThru);
    const statementDayRaw = Number(req.body?.statementDay);
    const dueDayRaw = Number(req.body?.dueDay);
    const emiDayRaw = Number(req.body?.emiDay);
    const statementDay =
      Number.isInteger(statementDayRaw) && statementDayRaw >= 1 && statementDayRaw <= 28
        ? statementDayRaw
        : undefined;
    const dueDay =
      Number.isInteger(dueDayRaw) && dueDayRaw >= 1 && dueDayRaw <= 28
        ? dueDayRaw
        : undefined;
    const emiDay =
      Number.isInteger(emiDayRaw) && emiDayRaw >= 1 && emiDayRaw <= 28
        ? emiDayRaw
        : undefined;
    const emiAmountPaise =
      req.body?.emiAmountInr !== undefined && Number(req.body.emiAmountInr) > 0
        ? toPaise(req.body.emiAmountInr)
        : undefined;
    const includeInTotals = req.body?.includeInTotals !== false;

    if (!name) {
      res.status(400).json({ error: 'Account name is required.' });
      return;
    }

    const db = loadDb();
    const acc: AccountRecord = {
      id: generateId('acc'),
      userId: req.userId!,
      name,
      institution,
      type,
      accountMask,
      openingBalancePaise,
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
      includeInTotals,
      archived: false,
      createdAt: new Date().toISOString(),
    };
    db.accounts.push(acc);
    if (acc.type === 'CREDIT_CARD') {
      const cardNotifs = evaluateCreditCardDueNotifications(db, req.userId!);
      if (cardNotifs.length > 0) {
        db.notifications.unshift(...cardNotifs);
      }
    }
    await saveDb(db);

    const updated = computeAccountBalances(db, req.userId!).find((a) => a.id === acc.id);
    res.status(201).json({ account: updated });
  });

  app.put('/api/v1/accounts/:id', requireAuth, async (req: AuthedRequest, res) => {
    const db = loadDb();
    const acc = db.accounts.find((a) => a.id === req.params.id && a.userId === req.userId);
    if (!acc) {
      res.status(404).json({ error: 'Account not found.' });
      return;
    }
    if (typeof req.body?.name === 'string' && req.body.name.trim()) {
      acc.name = req.body.name.trim();
    }
    if (typeof req.body?.institution === 'string' && req.body.institution.trim()) {
      acc.institution = req.body.institution.trim();
    }
    if (typeof req.body?.includeInTotals === 'boolean') {
      acc.includeInTotals = req.body.includeInTotals;
    }
    if (typeof req.body?.accountMask === 'string') {
      acc.accountMask = req.body.accountMask.trim().slice(0, 8);
    }
    if (req.body?.creditLimitInr !== undefined) {
      const limitVal = Number(req.body.creditLimitInr);
      if (Number.isFinite(limitVal) && limitVal >= 0) {
        acc.creditLimitPaise = limitVal > 0 ? toPaise(limitVal) : undefined;
      }
    }
    if (typeof req.body?.cardNetwork === 'string') {
      const validNets = ['Visa', 'Mastercard', 'RuPay', 'Amex', 'Other'] as const;
      if (validNets.includes(req.body.cardNetwork as (typeof validNets)[number])) {
        acc.cardNetwork = req.body.cardNetwork as AccountRecord['cardNetwork'];
      }
    }
    if (req.body?.cardVariant !== undefined) {
      if (req.body.cardVariant === null || !String(req.body.cardVariant).trim()) {
        delete acc.cardVariant;
      } else {
        acc.cardVariant = String(req.body.cardVariant).trim().slice(0, 120);
      }
    }
    if (req.body?.cardColor !== undefined) {
      const cleanColor = normalizeCardColor(req.body.cardColor);
      if (req.body.cardColor === null || !cleanColor) {
        delete acc.cardColor;
      } else {
        acc.cardColor = cleanColor;
      }
    }
    if (req.body?.validFrom !== undefined) {
      const cleanFrom = normalizeCardMonthYear(req.body.validFrom);
      if (req.body.validFrom === null || !cleanFrom) {
        delete acc.validFrom;
      } else {
        acc.validFrom = cleanFrom;
      }
    }
    if (req.body?.validThru !== undefined) {
      const cleanThru = normalizeCardMonthYear(req.body.validThru);
      if (req.body.validThru === null || !cleanThru) {
        delete acc.validThru;
      } else {
        acc.validThru = cleanThru;
      }
    }
    if (req.body?.statementDay !== undefined) {
      const sd = Number(req.body.statementDay);
      if (Number.isInteger(sd) && sd >= 1 && sd <= 28) acc.statementDay = sd;
    }
    if (req.body?.dueDay !== undefined) {
      const dd = Number(req.body.dueDay);
      if (Number.isInteger(dd) && dd >= 1 && dd <= 28) acc.dueDay = dd;
    }
    if (req.body?.emiDay !== undefined) {
      if (req.body.emiDay === null || Number(req.body.emiDay) <= 0) {
        delete acc.emiDay;
      } else {
        const ed = Number(req.body.emiDay);
        if (Number.isInteger(ed) && ed >= 1 && ed <= 28) acc.emiDay = ed;
      }
    }
    if (req.body?.emiAmountInr !== undefined) {
      if (req.body.emiAmountInr === null || Number(req.body.emiAmountInr) <= 0) {
        delete acc.emiAmountPaise;
      } else {
        const amtPaise = toPaise(req.body.emiAmountInr);
        if (amtPaise > 0) acc.emiAmountPaise = amtPaise;
      }
    }
    if (acc.type === 'CREDIT_CARD') {
      const cardNotifs = evaluateCreditCardDueNotifications(db, req.userId!);
      if (cardNotifs.length > 0) {
        db.notifications.unshift(...cardNotifs);
      }
    }
    await saveDb(db);
    const updated = computeAccountBalances(db, req.userId!).find((a) => a.id === acc.id);
    res.json({ account: updated });
  });

  app.delete('/api/v1/accounts/:id', requireAuth, async (req: AuthedRequest, res) => {
    const db = loadDb();
    const acc = db.accounts.find((a) => a.id === req.params.id && a.userId === req.userId);
    if (!acc) {
      res.status(404).json({ error: 'Account not found.' });
      return;
    }
    acc.archived = true;
    await saveDb(db);
    res.json({ archived: true });
  });

  app.get('/api/v1/accounts/archived', requireAuth, (req: AuthedRequest, res) => {
    const db = loadDb();
    const ledger = db.ledgerEntries.filter((l) => l.userId === req.userId);
    const deltaMap = new Map<string, number>();
    for (const entry of ledger) {
      deltaMap.set(
        entry.accountId,
        (deltaMap.get(entry.accountId) ?? 0) + entry.creditPaise - entry.debitPaise
      );
    }
    const archived = db.accounts
      .filter((a) => a.userId === req.userId && a.archived)
      .map((a) => ({
        ...a,
        currentBalancePaise: a.openingBalancePaise + (deltaMap.get(a.id) ?? 0),
      }));
    res.json({ accounts: archived });
  });

  app.post('/api/v1/accounts/:id/restore', requireAuth, async (req: AuthedRequest, res) => {
    const db = loadDb();
    const acc = db.accounts.find((a) => a.id === req.params.id && a.userId === req.userId);
    if (!acc) {
      res.status(404).json({ error: 'Archived account not found.' });
      return;
    }
    acc.archived = false;
    await saveDb(db);
    res.json({ restored: true });
  });

  app.post('/api/v1/accounts/:id/reconcile', requireAuth, async (req: AuthedRequest, res) => {
    const requestedBalance = req.body?.statementBalanceInr;
    if (typeof requestedBalance !== 'number' || !Number.isFinite(requestedBalance) ||
        !Number.isSafeInteger(Math.round(requestedBalance * 100))) {
      res.status(400).json({ error: 'Enter a valid statement balance.' });
      return;
    }
    const db = loadDb();
    const acc = computeAccountBalances(db, req.userId!).find(
      (a) => a.id === req.params.id && a.userId === req.userId
    );
    if (!acc) {
      res.status(404).json({ error: 'Account not found.' });
      return;
    }
    const targetPaise = toPaise(req.body?.statementBalanceInr);
    const diffPaise = targetPaise - (acc.currentBalancePaise ?? 0);
    if (diffPaise === 0) {
      res.json({ reconciled: true, adjustmentPaise: 0 });
      return;
    }
    const tx: TransactionRecord = {
      id: generateId('tx'),
      userId: req.userId!,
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
    db.transactions.push(tx);
    db.ledgerEntries.push(...buildLedgerForTransaction(tx));
    await saveDb(db);
    res.json({ reconciled: true, adjustmentPaise: diffPaise, transaction: tx });
  });

  app.post('/api/v1/transfers', requireAuth, async (req: AuthedRequest, res) => {
    if (!isTransactionTime(req.body?.time)) { res.status(400).json({ error: 'Invalid transaction time.' }); return; }
    const fromAccountId = String(req.body?.fromAccountId ?? '');
    const toAccountId = String(req.body?.toAccountId ?? '');
    const amountPaise = toPaise(req.body?.amountInr);
    const date = String(req.body?.date ?? new Date().toISOString().slice(0, 10));
    const rawDescription = String(req.body?.description ?? '').trim();
    const isCreditCardPayment = Boolean(req.body?.isCreditCardPayment);
    const isSameAccount = Boolean(fromAccountId && toAccountId && fromAccountId === toAccountId);
    const isSelfTransaction = Boolean(req.body?.isSelfTransaction) || isSameAccount;

    if (!fromAccountId || !toAccountId) {
      res.status(400).json({ error: 'Select source and destination accounts.' });
      return;
    }
    if (amountPaise <= 0) {
      res.status(400).json({ error: 'Transfer amount must be greater than ₹0.' });
      return;
    }

    const db = loadDb();
    const fromAcc = db.accounts.find((a) => a.id === fromAccountId && a.userId === req.userId && !a.archived);
    const toAcc = db.accounts.find((a) => a.id === toAccountId && a.userId === req.userId && !a.archived);
    if (!fromAcc || !toAcc) {
      res.status(404).json({ error: 'Source or destination account not found.' });
      return;
    }

    const txType: TransactionType =
      !isSameAccount && (isCreditCardPayment || toAcc.type === 'CREDIT_CARD')
        ? 'CREDIT_CARD_PAYMENT'
        : 'TRANSFER';

    const description = (
      rawDescription || (isSelfTransaction ? 'Self Transaction' : 'Internal Account Transfer')
    ).slice(0, 300);
    const merchant = isSameAccount
      ? `Self Transaction · ${fromAcc.name}`
      : `${fromAcc.name} → ${toAcc.name}`;

    const tx: TransactionRecord = {
      id: generateId('tx'),
      userId: req.userId!,
      accountId: fromAccountId,
      toAccountId,
      transferGroupId: generateId('trf'),
      type: txType,
      amountPaise,
      currency: 'INR',
      date,
      time: validTransactionTime(req.body?.time),
      description,
      merchant: merchant.slice(0, 160),
      paymentMethod: isSelfTransaction ? 'Self Transaction' : 'Internal Transfer',
      tags: isSelfTransaction
        ? ['Self Transaction']
        : [txType === 'CREDIT_CARD_PAYMENT' ? 'Card Settlement' : 'Transfer'],
      notes: String(req.body?.notes ?? ''),
      source: 'MANUAL',
      createdAt: new Date().toISOString(),
    };

    db.transactions.push(tx);
    db.ledgerEntries.push(...buildLedgerForTransaction(tx));
    await saveDb(db);

    res.status(201).json({ transaction: tx, accounts: computeAccountBalances(db, req.userId!) });
  });

  // --- Module 04: Transactions ---
  app.get('/api/v1/transactions', requireAuth, (req: AuthedRequest, res) => {
    const db = loadDb();
    let list = db.transactions
      .filter((t) => t.userId === req.userId)
      .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt));

    const search = String(req.query.search ?? '').trim().toLowerCase();
    const accountId = String(req.query.accountId ?? '').trim();
    const categoryId = String(req.query.categoryId ?? '').trim();
    const type = String(req.query.type ?? '').trim();
    const startDate = String(req.query.startDate ?? '').trim();
    const endDate = String(req.query.endDate ?? '').trim();

    if (search) {
      list = list.filter(
        (t) =>
          t.merchant.toLowerCase().includes(search) ||
          t.description.toLowerCase().includes(search) ||
          t.notes.toLowerCase().includes(search) ||
          t.tags.some((tag) => tag.toLowerCase().includes(search))
      );
    }
    if (accountId) {
      list = list.filter((t) => t.accountId === accountId || t.toAccountId === accountId);
    }
    if (categoryId) {
      list = list.filter(
        (t) => t.categoryId === categoryId || t.splits?.some((s) => s.categoryId === categoryId)
      );
    }
    if (type) {
      list = list.filter((t) => t.type === type);
    }
    if (startDate) {
      list = list.filter((t) => t.date >= startDate);
    }
    if (endDate) {
      list = list.filter((t) => t.date <= endDate);
    }

    res.json({ transactions: list });
  });

  app.post('/api/v1/transactions/categorize', async (req: AuthedRequest, res) => {
    const { rawToken, fromCookie } = extractRawToken(req);
    if (!rawToken) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    if (fromCookie && !hasValidCookieMutationCsrf(req)) {
      res.status(403).json({ error: 'Invalid request origin for session cookie.' });
      return;
    }

    const description = String(req.body?.description ?? '').trim().slice(0, 300);
    const merchant = String(req.body?.merchant ?? '').trim().slice(0, 160);
    if (!description && !merchant) {
      res.status(400).json({
        error: 'Enter a transaction description or merchant name for AI categorization.',
      });
      return;
    }

    const rawType = String(req.body?.txType ?? 'EXPENSE').toUpperCase();
    const txType: TransactionType =
      rawType === 'INCOME' || rawType === 'REFUND' ? (rawType as TransactionType) : 'EXPENSE';

    const rawAmount = Number(req.body?.amountInr);
    const amountInr = Number.isFinite(rawAmount) && rawAmount > 0 ? rawAmount : undefined;

    const rawCategories = Array.isArray(req.body?.categories) ? req.body.categories : [];
    const clientCategories: CategorySuggestionCandidate[] = rawCategories
      .slice(0, 60)
      .map((c: unknown) => {
        const obj = (c && typeof c === 'object' ? c : {}) as Record<string, unknown>;
        return {
          id: String(obj.id ?? '').trim().slice(0, 120),
          name: String(obj.name ?? '').trim().slice(0, 80),
          kind: obj.kind === 'INCOME' ? ('INCOME' as const) : ('EXPENSE' as const),
          merchantKeywords: Array.isArray(obj.merchantKeywords)
            ? obj.merchantKeywords.slice(0, 12).map((k) => String(k).trim().slice(0, 40))
            : [],
        };
      })
      .filter((c: CategorySuggestionCandidate) => Boolean(c.id && c.name));

    const db = loadDb();
    const tHash = hashToken(rawToken);
    const now = Date.now();
    const session = db.sessions.find(
      (s) => s.tokenHash === tHash && new Date(s.expiresAt).getTime() > now
    );

    if (session) {
      if (!allowAiRequest(`legacy:${session.userId}`, res)) return;
      const serverCategories: CategorySuggestionCandidate[] =
        clientCategories.length > 0
          ? clientCategories
          : db.categories
              .filter((c) => c.userId === session.userId)
              .map((c) => ({
                id: c.id,
                name: c.name,
                kind: c.kind,
                merchantKeywords: c.merchantKeywords,
              }));

      try {
        const suggestion = await suggestTransactionCategoryWithAi({
          description,
          merchant,
          txType,
          amountInr,
          categories: serverCategories,
        });
        res.json(suggestion);
        return;
      } catch (err) {
        res.status(502).json({ error: 'Unable to suggest a category right now.' });
        return;
      }
    }

    let authenticated = false;
    try {
      const decoded = await verifyFirebaseIdToken(rawToken);
      if (!decoded.uid || !decoded.email_verified) {
        res.status(401).json({ error: 'Verified authentication session required.' });
        return;
      }
      authenticated = true;
      if (clientCategories.length === 0) {
        res.status(400).json({ error: 'Category options are required for AI classification.' });
        return;
      }
      if (!allowAiRequest(`firebase:${decoded.uid}`, res)) return;
      const suggestion = await suggestTransactionCategoryWithAi({
        description,
        merchant,
        txType,
        amountInr,
        categories: clientCategories,
      });
      res.json(suggestion);
    } catch (err) {
      res.status(authenticated ? 502 : 401).json({
        error: authenticated ? 'Unable to suggest a category right now.' : 'Authentication failed.',
      });
    }
  });

  app.post('/api/v1/transactions', requireAuth, async (req: AuthedRequest, res) => {
    if (!isTransactionTime(req.body?.time)) { res.status(400).json({ error: 'Invalid transaction time.' }); return; }
    const rawType = String(req.body?.type ?? 'EXPENSE');
    const validTxTypes: TransactionType[] = [
      'INCOME',
      'EXPENSE',
      'TRANSFER',
      'REFUND',
      'CREDIT_CARD_PAYMENT',
      'ADJUSTMENT',
    ];
    if (!validTxTypes.includes(rawType as TransactionType)) {
      res.status(400).json({ error: 'Invalid transaction type.' });
      return;
    }
    const type = rawType as TransactionType;
    const amountPaise = toPaise(req.body?.amountInr);
    const rawDate = String(req.body?.date ?? new Date().toISOString().slice(0, 10)).trim().slice(0, 10);
    const date = /^\d{4}-\d{2}-\d{2}$/.test(rawDate)
      ? rawDate
      : new Date().toISOString().slice(0, 10);
    const accountId = String(req.body?.accountId ?? '').slice(0, 128);
    const categoryId = req.body?.categoryId ? String(req.body.categoryId).slice(0, 128) : undefined;
    const merchant = (String(req.body?.merchant ?? '').trim() || 'General Merchant').slice(0, 160);
    const description = (String(req.body?.description ?? '').trim() || merchant).slice(0, 300);
    const paymentMethod = (String(req.body?.paymentMethod ?? 'UPI').trim() || 'UPI').slice(0, 80);
    const referenceNumber = req.body?.referenceNumber
      ? String(req.body.referenceNumber).trim().slice(0, 80)
      : undefined;
    const tags = Array.isArray(req.body?.tags)
      ? req.body.tags.map((t: unknown) => String(t).trim().slice(0, 40)).filter(Boolean).slice(0, 20)
      : [];
    const notes = String(req.body?.notes ?? '').trim().slice(0, 500);
    const rawSplits = Array.isArray(req.body?.splits) ? req.body.splits.slice(0, 20) : undefined;

    if (amountPaise <= 0) {
      res.status(400).json({ error: 'Transaction amount must be greater than ₹0.' });
      return;
    }

    const db = loadDb();
    const account = db.accounts.find((a) => a.id === accountId && a.userId === req.userId && !a.archived);
    if (!account) {
      res.status(404).json({ error: 'Selected account not found.' });
      return;
    }

    let splits: TransactionSplit[] | undefined;
    if (rawSplits && rawSplits.length > 0) {
      const parsedSplits: TransactionSplit[] = rawSplits.map(
        (s: { categoryId: string; amountInr: number; note?: string }) => ({
          id: generateId('spl'),
          categoryId: String(s.categoryId ?? '').trim(),
          amountPaise: toPaise(s.amountInr),
          note: s.note ? String(s.note).trim() : undefined,
        })
      );
      if (parsedSplits.some((s) => !s.categoryId || s.amountPaise <= 0)) {
        res.status(400).json({
          error: 'Each split row must have a category and an amount greater than ₹0.',
        });
        return;
      }
      const splitSum = parsedSplits.reduce((sum, s) => sum + s.amountPaise, 0);
      if (splitSum !== amountPaise) {
        res.status(400).json({
          error: `Split amounts (${formatInr(splitSum)}) must equal total transaction amount (${formatInr(amountPaise)}).`,
        });
        return;
      }
      splits = parsedSplits;
    }

    const userTxs = db.transactions.filter((t) => t.userId === req.userId);
    const dup = detectDuplicateTransaction(userTxs, {
      accountId,
      amountPaise,
      date,
      referenceNumber,
      merchant,
    });

    const tx: TransactionRecord = {
      id: generateId('tx'),
      userId: req.userId!,
      accountId,
      type,
      amountPaise,
      currency: 'INR',
      date,
      time: validTransactionTime(req.body?.time),
      categoryId: splits ? splits[0].categoryId : categoryId,
      splits,
      description,
      merchant,
      paymentMethod,
      referenceNumber,
      tags,
      notes,
      source: 'MANUAL',
      isDuplicateWarning: dup.isDuplicate,
      createdAt: new Date().toISOString(),
    };

    db.transactions.push(tx);
    db.ledgerEntries.push(...buildLedgerForTransaction(tx));

    // Check large expense alert (> ₹15,000)
    if (type === 'EXPENSE' && amountPaise >= 1500000) {
      db.notifications.unshift({
        id: generateId('ntf'),
        userId: req.userId!,
        category: 'TRANSACTION',
        severity: 'INFO',
        title: `Large expense recorded: ${formatInr(amountPaise)}`,
        message: `${merchant} on ${date} via ${account.name}.`,
        read: false,
        createdAt: new Date().toISOString(),
      });
    }

    // Check budget category approaching/exceeded thresholds
    if (type === 'EXPENSE') {
      const budgetNotifs = evaluateBudgetLimitNotifications(db, req.userId!, {
        monthKey: date.slice(0, 7),
      });
      if (budgetNotifs.length > 0) {
        db.notifications.unshift(...budgetNotifs);
      }
    }

    await saveDb(db);
    res.status(201).json({ transaction: tx, duplicateWarning: dup.isDuplicate ? dup.reason : null });
  });

  app.put('/api/v1/transactions/:id', requireAuth, async (req: AuthedRequest, res) => {
    if (!isTransactionTime(req.body?.time)) { res.status(400).json({ error: 'Invalid transaction time.' }); return; }
    const db = loadDb();
    const tx = db.transactions.find((t) => t.id === req.params.id && t.userId === req.userId);
    if (!tx) {
      res.status(404).json({ error: 'Transaction not found.' });
      return;
    }
    if (tx.type === 'GOAL_FUNDING') return void res.status(409).json({ error: 'Manage goal funding from the Goals screen.' });

    if (typeof req.body?.accountId === 'string' && req.body.accountId.trim()) {
      const nextAccountId = req.body.accountId.trim().slice(0, 128);
      const nextAcc = db.accounts.find(
        (a) => a.id === nextAccountId && a.userId === req.userId && !a.archived
      );
      if (!nextAcc) {
        res.status(404).json({ error: 'Selected account not found.' });
        return;
      }
      tx.accountId = nextAccountId;
    }
    if (
      typeof req.body?.toAccountId === 'string' &&
      req.body.toAccountId.trim() &&
      (tx.type === 'TRANSFER' || tx.type === 'CREDIT_CARD_PAYMENT')
    ) {
      const nextToAccountId = req.body.toAccountId.trim().slice(0, 128);
      const nextToAcc = db.accounts.find(
        (a) => a.id === nextToAccountId && a.userId === req.userId && !a.archived
      );
      if (!nextToAcc) {
        res.status(404).json({ error: 'Selected destination account not found.' });
        return;
      }
      tx.toAccountId = nextToAccountId;
    }

    if (req.body?.amountInr !== undefined) {
      const nextPaise = toPaise(req.body.amountInr);
      if (nextPaise <= 0) {
        res.status(400).json({ error: 'Amount must be greater than ₹0.' });
        return;
      }
      tx.amountPaise = nextPaise;
    }
    if (typeof req.body?.date === 'string') tx.date = req.body.date;
    if (req.body?.time !== undefined) tx.time = validTransactionTime(req.body.time);
    if (typeof req.body?.merchant === 'string') tx.merchant = req.body.merchant.trim();
    if (typeof req.body?.description === 'string') tx.description = req.body.description.trim();
    if (typeof req.body?.categoryId === 'string') tx.categoryId = req.body.categoryId;
    if (typeof req.body?.paymentMethod === 'string') tx.paymentMethod = req.body.paymentMethod;
    if (typeof req.body?.notes === 'string') tx.notes = req.body.notes;
    if (Array.isArray(req.body?.tags)) tx.tags = req.body.tags.map(String);

    if (req.body?.splits === null || (Array.isArray(req.body?.splits) && req.body.splits.length === 0)) {
      tx.splits = undefined;
    } else if (Array.isArray(req.body?.splits) && req.body.splits.length > 0) {
      const parsedSplits: TransactionSplit[] = req.body.splits.map(
        (s: { categoryId: string; amountInr: number; note?: string }) => ({
          id: generateId('spl'),
          categoryId: String(s.categoryId ?? '').trim(),
          amountPaise: toPaise(s.amountInr),
          note: s.note ? String(s.note).trim() : undefined,
        })
      );
      if (parsedSplits.some((s) => !s.categoryId || s.amountPaise <= 0)) {
        res.status(400).json({
          error: 'Each split row must have a category and an amount greater than ₹0.',
        });
        return;
      }
      const splitSum = parsedSplits.reduce((sum, s) => sum + s.amountPaise, 0);
      if (splitSum !== tx.amountPaise) {
        res.status(400).json({
          error: `Split amounts (${formatInr(splitSum)}) must equal total transaction amount (${formatInr(tx.amountPaise)}).`,
        });
        return;
      }
      tx.splits = parsedSplits;
      tx.categoryId = parsedSplits[0].categoryId;
    } else if (tx.splits && tx.splits.length > 0) {
      const existingSplitSum = tx.splits.reduce((sum, s) => sum + s.amountPaise, 0);
      if (existingSplitSum !== tx.amountPaise) {
        res.status(400).json({
          error: `Update category splits to match the new total (${formatInr(tx.amountPaise)}).`,
        });
        return;
      }
    }

    // Rebuild ledger entries for this transaction cleanly
    db.ledgerEntries = db.ledgerEntries.filter((l) => l.userId !== tx.userId || l.transactionId !== tx.id);
    db.ledgerEntries.push(...buildLedgerForTransaction(tx));

    if (tx.type === 'EXPENSE') {
      const budgetNotifs = evaluateBudgetLimitNotifications(db, req.userId!, {
        monthKey: tx.date.slice(0, 7),
      });
      if (budgetNotifs.length > 0) {
        db.notifications.unshift(...budgetNotifs);
      }
    }

    await saveDb(db);
    res.json({ transaction: tx });
  });

  app.delete('/api/v1/transactions/:id', requireAuth, async (req: AuthedRequest, res) => {
    const db = loadDb();
    const tx = db.transactions.find((t) => t.id === req.params.id && t.userId === req.userId);
    if (!tx) {
      res.status(404).json({ error: 'Transaction not found.' });
      return;
    }
    if (tx.type === 'GOAL_FUNDING') return void res.status(409).json({ error: 'Undo this funding from the Goals screen.' });
    (db.recycled ??= []).push(tx);
    db.transactions = db.transactions.filter(t => t !== tx);
    db.ledgerEntries = db.ledgerEntries.filter((l) => l.userId !== tx.userId || l.transactionId !== tx.id);
    await saveDb(db);
    res.json({ deleted: true });
  });

  app.get('/api/v1/recycled', requireAuth, (req: AuthedRequest, res) => {
    res.json((loadDb().recycled ?? []).filter(t => t.userId === req.userId));
  });

  app.post('/api/v1/recycled/:id', requireAuth, async (req: AuthedRequest, res) => {
    const db = loadDb();
    const tx = db.recycled?.find(t => t.userId === req.userId && t.id === req.params.id);
    if (!tx) return void res.status(404).json({ error: 'Entry no longer in bin.' });
    if (req.body.action === 'restore') {
      if (db.transactions.some(t => t.id === tx.id) ||
          [tx.accountId, tx.toAccountId].some(id => id && !db.accounts.some(a => a.id === id && a.userId === req.userId))) {
        return void res.status(409).json({ error: 'Transaction already exists or account unavailable.' });
      }
      db.transactions.push(tx);
      db.ledgerEntries.push(...buildLedgerForTransaction(tx));
    } else if (req.body.action !== 'purge') {
      return void res.status(400).json({ error: 'Invalid action.' });
    }
    db.recycled = db.recycled?.filter(t => t !== tx);
    await saveDb(db);
    res.json({ ok: true });
  });

  // --- Module 05: SMS Parser & CSV Bank Statement Import ---
  app.post('/api/v1/imports/sms/parse', requireAuth, (req: AuthedRequest, res) => {
    const rawText = String(req.body?.rawText ?? '').trim();
    if (!rawText) {
      res.status(400).json({ error: 'Paste one or more bank SMS messages to parse.' });
      return;
    }
    const db = loadDb();
    const user = db.users.find((u) => u.id === req.userId);
    if (user && !user.preferences.smsDetectionConsent) {
      res.status(403).json({
        error: 'SMS parsing consent is disabled in your privacy settings. Enable it to parse messages.',
      });
      return;
    }
    const accounts = computeAccountBalances(db, req.userId!);
    const categories = db.categories.filter((c) => c.userId === req.userId);
    const existing = db.transactions.filter((t) => t.userId === req.userId);
    const candidates = parseSmsMessages(rawText, accounts, categories, existing);
    res.json({ candidates });
  });

  app.post('/api/v1/imports/csv/parse', requireAuth, (req: AuthedRequest, res) => {
    const csvText = String(req.body?.csvText ?? '').trim();
    const accountId = String(req.body?.accountId ?? '');
    if (!csvText) {
      res.status(400).json({ error: 'Statement CSV content is empty.' });
      return;
    }
    const db = loadDb();
    const categories = db.categories.filter((c) => c.userId === req.userId);
    const existing = db.transactions.filter((t) => t.userId === req.userId);
    const rows = parseCsvStatement(csvText, accountId, categories, existing);
    res.json({ rows });
  });

  app.post('/api/v1/imports', requireAuth, async (req: AuthedRequest, res) => {
    const source = req.body?.source === 'CSV' ? 'CSV' : 'SMS';
    const fileName = req.body?.fileName ? String(req.body.fileName) : undefined;
    const records = Array.isArray(req.body?.records) ? req.body.records : [];
    if (records.length === 0) {
      res.status(400).json({ error: 'No records selected for import.' });
      return;
    }

    const db = loadDb();
    const userAccounts = db.accounts.filter((a) => a.userId === req.userId && !a.archived);
    if (userAccounts.length === 0) {
      res.status(400).json({ error: 'Create at least one financial account before importing.' });
      return;
    }

    let importedCount = 0;
    let duplicatesSkipped = 0;
    const created: TransactionRecord[] = [];

    for (const r of records) {
      const accountId =
        userAccounts.find((a) => a.id === r.accountId)?.id ?? userAccounts[0].id;
      const amountPaise = Math.round(Number(r.amountPaise ?? 0));
      if (amountPaise <= 0) continue;
      const date = String(r.date ?? new Date().toISOString().slice(0, 10));
      const merchant = String(r.merchant ?? 'Imported Merchant').trim();
      const referenceNumber = r.referenceNumber ? String(r.referenceNumber) : undefined;

      const existing = db.transactions.filter((t) => t.userId === req.userId);
      const dup = detectDuplicateTransaction(existing, {
        accountId,
        amountPaise,
        date,
        referenceNumber,
        merchant,
      });

      if (dup.isDuplicate && !r.forceImport) {
        duplicatesSkipped += 1;
        continue;
      }

      const tx: TransactionRecord = {
        id: generateId('tx'),
        userId: req.userId!,
        accountId,
        type: r.type === 'INCOME' ? 'INCOME' : 'EXPENSE',
        amountPaise,
        currency: 'INR',
        date,
        categoryId: r.categoryId ? String(r.categoryId) : undefined,
        description: String(r.description ?? merchant),
        merchant,
        paymentMethod: source === 'SMS' ? 'UPI / Bank Alert' : 'Bank Statement',
        referenceNumber,
        tags: [source === 'SMS' ? 'SMS Import' : 'Statement Import'],
        notes: 'Imported via review pipeline',
        source: source === 'SMS' ? 'SMS_IMPORT' : 'CSV_IMPORT',
        createdAt: new Date().toISOString(),
      };
      db.transactions.push(tx);
      db.ledgerEntries.push(...buildLedgerForTransaction(tx));
      created.push(tx);
      importedCount += 1;
    }

    db.importBatches.unshift({
      id: generateId('imp'),
      userId: req.userId!,
      source,
      fileName,
      totalParsed: records.length,
      importedCount,
      duplicatesSkipped,
      createdAt: new Date().toISOString(),
    });

    const expenseMonths = Array.from(
      new Set(created.filter((t) => t.type === 'EXPENSE').map((t) => t.date.slice(0, 7)))
    );
    for (const mKey of expenseMonths) {
      const budgetNotifs = evaluateBudgetLimitNotifications(db, req.userId!, { monthKey: mKey });
      if (budgetNotifs.length > 0) {
        db.notifications.unshift(...budgetNotifs);
      }
    }

    await saveDb(db);
    res.status(201).json({
      importedCount,
      duplicatesSkipped,
      transactions: created,
    });
  });

  app.get('/api/v1/imports', requireAuth, (req: AuthedRequest, res) => {
    const db = loadDb();
    res.json({
      batches: db.importBatches.filter((b) => b.userId === req.userId),
    });
  });

  // --- Module 06: Categories ---
  app.get('/api/v1/categories', requireAuth, (req: AuthedRequest, res) => {
    const db = loadDb();
    res.json({
      categories: db.categories.filter((c) => c.userId === req.userId),
    });
  });

  app.patch('/api/v1/categories/:id/keywords', requireAuth, async (req: AuthedRequest, res) => {
    const input = req.body?.keywords;
    if (!Array.isArray(input) || input.some((k: unknown) => typeof k !== 'string' || k.trim().length > 60) || input.length > 40) {
      res.status(400).json({ error: 'Use up to 40 keywords of 60 characters each.' });
      return;
    }
    const db = loadDb();
    const category = db.categories.find(c => c.id === req.params.id && c.userId === req.userId);
    if (!category) { res.status(404).json({ error: 'Category not found.' }); return; }
    category.merchantKeywords = [...new Set<string>(input.map((k: string) => k.trim().toLowerCase()).filter(Boolean))];
    await saveDb(db);
    res.json({ category });
  });

  app.post('/api/v1/categories', requireAuth, async (req: AuthedRequest, res) => {
    const name = String(req.body?.name ?? '').trim();
    const kind = req.body?.kind === 'INCOME' ? 'INCOME' : 'EXPENSE';
    const color = String(req.body?.color ?? '#059669');
    const keywords = Array.isArray(req.body?.merchantKeywords)
      ? req.body.merchantKeywords.map((k: unknown) => String(k).trim()).filter(Boolean)
      : [];

    if (!name) {
      res.status(400).json({ error: 'Category name is required.' });
      return;
    }

    const db = loadDb();
    const cat: CategoryRecord = {
      id: generateId('cat'),
      userId: req.userId!,
      name,
      kind,
      color,
      icon: 'Tag',
      merchantKeywords: keywords,
      isDefault: false,
    };
    db.categories.push(cat);
    await saveDb(db);
    res.status(201).json({ category: cat });
  });

  // --- Module 07: Budgets ---
  app.get('/api/v1/budgets', requireAuth, (req: AuthedRequest, res) => {
    const db = loadDb();
    const budgets = db.budgets.filter((b) => b.userId === req.userId);
    const recommendations = buildBudgetRecommendations(db, req.userId!);
    res.json({ budgets, recommendations });
  });

  app.post('/api/v1/budgets', requireAuth, async (req: AuthedRequest, res) => {
    const name = String(req.body?.name ?? 'Monthly Core Budget').trim();
    const monthKey = String(req.body?.monthKey ?? new Date().toISOString().slice(0, 7));
    const totalLimitPaise = toPaise(req.body?.totalLimitInr);
    const carryOverUnused = Boolean(req.body?.carryOverUnused);
    const categoryLimits = Array.isArray(req.body?.categoryLimits)
      ? req.body.categoryLimits.map((c: { categoryId: string; limitInr: number }) => ({
          categoryId: String(c.categoryId),
          limitPaise: toPaise(c.limitInr),
        }))
      : [];

    if (totalLimitPaise <= 0) {
      res.status(400).json({ error: 'Total monthly budget limit must be positive.' });
      return;
    }

    const db = loadDb();
    const existing = db.budgets.find(
      (b) => b.userId === req.userId && b.monthKey === monthKey
    );

    if (existing) {
      existing.name = name;
      existing.totalLimitPaise = totalLimitPaise;
      existing.carryOverUnused = carryOverUnused;
      existing.categoryLimits = categoryLimits;
      const budgetNotifs = evaluateBudgetLimitNotifications(db, req.userId!, { monthKey });
      if (budgetNotifs.length > 0) {
        db.notifications.unshift(...budgetNotifs);
      }
      await saveDb(db);
      res.json({ budget: existing });
      return;
    }

    const budget: BudgetRecord = {
      id: generateId('bud'),
      userId: req.userId!,
      name,
      period: 'MONTHLY',
      monthKey,
      totalLimitPaise,
      carryOverUnused,
      categoryLimits,
      createdAt: new Date().toISOString(),
    };
    db.budgets.push(budget);
    const budgetNotifs = evaluateBudgetLimitNotifications(db, req.userId!, { monthKey });
    if (budgetNotifs.length > 0) {
      db.notifications.unshift(...budgetNotifs);
    }
    await saveDb(db);
    res.status(201).json({ budget });
  });

  app.delete('/api/v1/budgets/:id', requireAuth, async (req: AuthedRequest, res) => {
    const db = loadDb();
    const index = db.budgets.findIndex(b => b.id === req.params.id && b.userId === req.userId);
    if (index < 0) { res.status(404).json({ error: 'Budget not found.' }); return; }
    db.budgets.splice(index, 1);
    await saveDb(db);
    res.json({ deleted: true });
  });

  app.post('/api/v1/budgets/ai-advisor', async (req: AuthedRequest, res) => {
    const { rawToken, fromCookie } = extractRawToken(req);
    if (!rawToken) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    if (fromCookie && !hasValidCookieMutationCsrf(req)) {
      res.status(403).json({ error: 'Invalid request origin for session cookie.' });
      return;
    }

    if (hasOversizedAiContext(req.body?.advisorContext)) {
      res.status(413).json({ error: 'Financial context is too large.' });
      return;
    }
    const goalStyle = String(req.body?.goalStyle ?? 'BALANCED').trim().slice(0, 40);
    const customFocus = String(req.body?.customFocus ?? '').trim().slice(0, 240);
    const rawContext = req.body?.advisorContext as BudgetAdvisorContextPayload | undefined;
    const hasClientContext =
      rawContext &&
      typeof rawContext === 'object' &&
      Array.isArray(rawContext.categories) &&
      rawContext.categories.length > 0;

    const db = loadDb();
    const tHash = hashToken(rawToken);
    const now = Date.now();
    const session = db.sessions.find(
      (s) => s.tokenHash === tHash && new Date(s.expiresAt).getTime() > now
    );

    if (session) {
      if (!allowAiRequest(`legacy:${session.userId}`, res)) return;
      try {
        const contextPayload = hasClientContext
          ? {
              ...rawContext,
              categories: rawContext.categories.slice(0, 14),
            }
          : buildBudgetAdvisorContextPayload(db, session.userId);
        const advice = await adviseMonthlyBudgetWithAi(contextPayload, {
          goalStyle,
          customFocus,
        });
        res.json(advice);
        return;
      } catch (err) {
        const needsCategory = err instanceof Error && err.message === 'Add at least one expense category before running the AI budget advisor.';
        res.status(needsCategory ? 400 : 502).json({ error: needsCategory
          ? 'Add at least one expense category before running the AI budget advisor.'
          : 'Unable to generate budget recommendations right now.' });
        return;
      }
    }

    let authenticated = false;
    try {
      const decoded = await verifyFirebaseIdToken(rawToken);
      if (!decoded.uid || !decoded.email_verified) {
        res.status(401).json({ error: 'Verified authentication session required.' });
        return;
      }
      authenticated = true;
      if (!hasClientContext) {
        res.status(400).json({
          error: 'Expense spending context is required to generate tailored budget suggestions.',
        });
        return;
      }
      if (!allowAiRequest(`firebase:${decoded.uid}`, res)) return;
      const advice = await adviseMonthlyBudgetWithAi(
        {
          ...rawContext,
          categories: rawContext.categories.slice(0, 14),
        },
        { goalStyle, customFocus }
      );
      res.json(advice);
    } catch (err) {
      res.status(authenticated ? 502 : 401).json({ error: authenticated
        ? 'Unable to generate budget recommendations right now.' : 'Authentication failed.' });
    }
  });

  // --- Module 08: Analytics ---
  app.get('/api/v1/analytics/summary', requireAuth, (req: AuthedRequest, res) => {
    const db = loadDb();
    const range = (String(req.query.range ?? '3m') as TimeRangePreset) || '3m';
    const start = req.query.start ? String(req.query.start) : undefined;
    const end = req.query.end ? String(req.query.end) : undefined;
    res.json(buildAnalytics(db, req.userId!, range, start, end));
  });

  // --- Module 09: Explainable AI Insights & Assistant ---
  app.get('/api/v1/insights', requireAuth, (req: AuthedRequest, res) => {
    const db = loadDb();
    res.json({ insights: buildExplainableInsights(db, req.userId!) });
  });

  app.post('/api/v1/assistant/query', async (req: AuthedRequest, res) => {
    const { rawToken, fromCookie } = extractRawToken(req);
    if (!rawToken) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    if (fromCookie && !hasValidCookieMutationCsrf(req)) {
      res.status(403).json({ error: 'Invalid request origin for session cookie.' });
      return;
    }

    if (hasOversizedAiContext(req.body?.financialContext)) {
      res.status(413).json({ error: 'Financial context is too large.' });
      return;
    }
    const question = String(req.body?.question ?? '').trim().slice(0, 800);
    if (!question) {
      res.status(400).json({ error: 'Please enter a financial question.' });
      return;
    }

    const db = loadDb();
    const tHash = hashToken(rawToken);
    const now = Date.now();
    const session = db.sessions.find(
      (s) => s.tokenHash === tHash && new Date(s.expiresAt).getTime() > now
    );

    const clientContext = req.body?.financialContext;
    const hasClientContext =
      clientContext &&
      typeof clientContext === 'object' &&
      typeof clientContext.contextPayload === 'object' &&
      clientContext.contextPayload !== null &&
      Array.isArray(clientContext.groundedFacts);

    if (session) {
      if (!allowAiRequest(`legacy:${session.userId}`, res)) return;
      try {
        if (hasClientContext) {
          const safeFacts = clientContext.groundedFacts
            .slice(0, 6)
            .map((f: unknown) => String(f).slice(0, 220));
          const reply = await queryFinancialAssistantWithContext(
            {
              contextPayload: clientContext.contextPayload as Record<string, unknown>,
              groundedFacts: safeFacts,
            },
            question
          );
          res.json(reply);
          return;
        }
        const reply = await queryFinancialAssistant(db, session.userId, question);
        res.json(reply);
        return;
      } catch (err) {
        res.status(502).json({ error: 'Unable to query the AI assistant right now.' });
        return;
      }
    }

    // Fallback: verify Firebase ID token directly (for Firestore-first sessions)
    let authenticated = false;
    try {
      const decoded = await verifyFirebaseIdToken(rawToken);
      if (!decoded.uid || !decoded.email_verified) {
        res.status(401).json({ error: 'Verified authentication session required.' });
        return;
      }
      authenticated = true;
      if (!hasClientContext) {
        res.status(400).json({ error: 'Grounded financial context is required.' });
        return;
      }
      if (!allowAiRequest(`firebase:${decoded.uid}`, res)) return;
      const safeFacts = clientContext.groundedFacts
        .slice(0, 6)
        .map((f: unknown) => String(f).slice(0, 220));
      const reply = await queryFinancialAssistantWithContext(
        {
          contextPayload: clientContext.contextPayload as Record<string, unknown>,
          groundedFacts: safeFacts,
        },
        question
      );
      res.json(reply);
    } catch (err) {
      res.status(authenticated ? 502 : 401).json({ error: authenticated
        ? 'Unable to query the AI assistant right now.' : 'Authentication failed.' });
    }
  });

  // --- Module 10: Forecast ---
  app.get('/api/v1/forecast', requireAuth, (req: AuthedRequest, res) => {
    const db = loadDb();
    res.json({ forecast: buildForecast(db, req.userId!) });
  });

  // --- Module 11: Financial Future Simulator ---
  app.get('/api/v1/scenarios', requireAuth, (req: AuthedRequest, res) => {
    const db = loadDb();
    res.json({
      scenarios: db.scenarios
        .filter((s) => s.userId === req.userId)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    });
  });

  app.post('/api/v1/scenarios', requireAuth, async (req: AuthedRequest, res) => {
    const raw = req.body ?? {};
    const scenarioType = String(raw.scenarioType ?? 'MAJOR_PURCHASE');
    const name = String(raw.name ?? 'Custom Financial Scenario').trim();
    const input: ScenarioInput = {
      name,
      scenarioType: scenarioType as ScenarioInput['scenarioType'],
      amountPaise: raw.amountInr ? toPaise(raw.amountInr) : 0,
      monthlyDeltaPaise: raw.monthlyDeltaInr ? toPaise(raw.monthlyDeltaInr) : 0,
      durationMonths: raw.durationMonths ? Number(raw.durationMonths) : 6,
      salaryChangePct: raw.salaryChangePct ? Number(raw.salaryChangePct) : undefined,
    };

    const db = loadDb();
    const result = runSimulation(db, req.userId!, input);
    if (req.body?.save !== false) {
      db.scenarios.unshift(result);
      await saveDb(db);
    }
    res.status(201).json({ scenario: result });
  });

  app.delete('/api/v1/scenarios/:id', requireAuth, async (req: AuthedRequest, res) => {
    const db = loadDb();
    db.scenarios = db.scenarios.filter(
      (s) => !(s.id === req.params.id && s.userId === req.userId)
    );
    await saveDb(db);
    res.json({ deleted: true });
  });

  // --- Module 12: Savings Goals ---
  app.get('/api/v1/goals', requireAuth, (req: AuthedRequest, res) => {
    const db = loadDb();
    res.json({ goals: db.goals.filter((g) => g.userId === req.userId) });
  });

  app.post('/api/v1/goals', requireAuth, async (req: AuthedRequest, res) => {
    const name = String(req.body?.name ?? '').trim();
    const targetAmountPaise = toPaise(req.body?.targetAmountInr);
    const savedAmountPaise = toPaise(req.body?.savedAmountInr ?? 0);
    const targetDate = String(req.body?.targetDate ?? '');
    const goalType = (req.body?.goalType ?? 'GENERAL') as SavingsGoalRecord['goalType'];

    const invalid = goalError(name,targetAmountPaise,savedAmountPaise,targetDate,walletDate());
    if (invalid) return void res.status(400).json({error:invalid});

    const db = loadDb();
    const goal: SavingsGoalRecord = {
      id: generateId('goal'),
      userId: req.userId!,
      name,
      goalType,
      targetAmountPaise,
      savedAmountPaise,
      targetDate,
      contributions: [],
      createdAt: new Date().toISOString(),
    };
    db.goals.push(goal);
    await saveDb(db);
    res.status(201).json({ goal });
  });

  app.patch('/api/v1/goals/:id', requireAuth, async (req: AuthedRequest, res) => {
    const db = loadDb();
    const goal = db.goals.find(g => g.id === req.params.id && g.userId === req.userId);
    if (!goal) return void res.status(404).json({error:'Goal not found.'});
    try {
      Object.assign(goal, updatedGoalDetails(goal, req.body, walletDate()));
      await saveDb(db);
      res.json({goal});
    } catch (err) { res.status(400).json({error:err instanceof Error ? err.message : 'Invalid goal.'}); }
  });

  app.post('/api/v1/goals/:id/contribute', requireAuth, async (req: AuthedRequest, res) => {
    const db = loadDb();
    const goal = db.goals.find((g) => g.id === req.params.id && g.userId === req.userId);
    if (!goal) {
      res.status(404).json({ error: 'Savings goal not found.' });
      return;
    }
    const amountPaise = toPaise(req.body?.amountInr);
    const accountId = String(req.body?.accountId ?? '');
    const note = String(req.body?.note ?? 'Goal contribution').trim();
    if (amountPaise <= 0) {
      res.status(400).json({ error: 'Contribution amount must be positive.' });
      return;
    }

    if (!accountId || !db.accounts.some(a=>a.id===accountId && a.userId===req.userId && !a.archived && a.type!=='CREDIT_CARD')) {
      return void res.status(400).json({error:'Select an active savings source.'});
    }
    try {
      const entry = {id:generateId('gc'),goalId:goal.id,accountId,amountPaise,transactionId:generateId('tx'),
        ...goalContributionDetails(req.body ?? {}, walletDate()),note:(note || 'Goal contribution').slice(0,200)};
      const next = recordSavings(goal, entry);
      const tx = goalFundingTransaction(next, entry, entry.transactionId);
      const ledgers = buildLedgerForTransaction(tx);
      Object.assign(goal, next);
      db.transactions.push(tx);
      db.ledgerEntries.push(...ledgers);
    } catch (err) {
      return void res.status(400).json({error:err instanceof Error ? err.message : 'Invalid contribution.'});
    }

    if (goal.savedAmountPaise >= goal.targetAmountPaise) {
      db.notifications.unshift({
        id: generateId('ntf'),
        userId: req.userId!,
        category: 'SAVINGS',
        severity: 'SUCCESS',
        title: `Goal achieved: ${goal.name}`,
        message: 'You reached your savings target.',
        read: false,
        createdAt: new Date().toISOString(),
      });
    }

    await saveDb(db);
    res.json({ goal });
  });

  app.post('/api/v1/goals/:id/contributions/:contributionId/debit', requireAuth, async (req: AuthedRequest, res) => {
    const db = loadDb();
    const goal = db.goals.find(g => g.id === req.params.id && g.userId === req.userId);
    const accountId = String(req.body?.accountId ?? '');
    if (!goal) return void res.status(404).json({error:'Goal not found.'});
    if (!db.accounts.some(a => a.id === accountId && a.userId === req.userId && !a.archived && a.type !== 'CREDIT_CARD')) {
      return void res.status(400).json({error:'Select an active savings source.'});
    }
    try {
      const transactionId = 'tx_goal_' + req.params.contributionId;
      if (db.transactions.some(t => t.id === transactionId && t.userId === req.userId)) throw new Error('This debit is already recorded.');
      const { entry, goal: next } = linkLegacyGoalFunding(goal, req.params.contributionId, accountId, transactionId);
      const tx = goalFundingTransaction(next, entry, transactionId);
      const ledgers = buildLedgerForTransaction(tx);
      Object.assign(goal, next);
      db.transactions.push(tx); db.ledgerEntries.push(...ledgers);
      await saveDb(db);
      res.json({goal});
    } catch (err) { res.status(400).json({error:err instanceof Error ? err.message : 'Unable to record debit.'}); }
  });

  app.delete('/api/v1/goals/:id/contributions/:contributionId', requireAuth, async (req: AuthedRequest, res) => {
    const db = loadDb();
    const goal = db.goals.find(g => g.id === req.params.id && g.userId === req.userId);
    if (!goal) return void res.status(404).json({ error: 'Goal not found.' });
    try {
      const { entry, goal: next } = removeGoalFunding(goal, req.params.contributionId);
      const tx = db.transactions.find(t => t.id === entry.transactionId && t.userId === req.userId && t.type === 'GOAL_FUNDING');
      if (!tx) throw new Error('Funding debit is unavailable.');
      Object.assign(goal, next);
      db.transactions = db.transactions.filter(t => t !== tx);
      db.ledgerEntries = db.ledgerEntries.filter(l => l.userId !== req.userId || l.transactionId !== tx.id);
      await saveDb(db);
      res.json({ goal });
    } catch (err) { res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to undo funding.' }); }
  });

  app.delete('/api/v1/goals/:id', requireAuth, async (req: AuthedRequest, res) => {
    const db = loadDb();
    if (db.goals.some(g => g.id === req.params.id && g.userId === req.userId && g.contributions.some(c => c.transactionId))) {
      return void res.status(409).json({ error: 'Undo funded contributions before deleting this goal.' });
    }
    db.goals = db.goals.filter(
      (g) => !(g.id === req.params.id && g.userId === req.userId)
    );
    await saveDb(db);
    res.json({ deleted: true });
  });

  // --- Module 13: Subscriptions & Recurring Payments ---
  app.get('/api/v1/loans', requireAuth, (req: AuthedRequest, res) => {
    res.json((loadDb().loans ?? []).filter(l => l.userId === req.userId));
  });
  app.post('/api/v1/loans', requireAuth, async (req: AuthedRequest, res) => {
    try {
      const db = loadDb();
      const loan: LoanRecord = { ...validateLoanDetails(req.body as LoanDetails), id: 'loan_' + crypto.randomUUID().replace(/-/g, ''),
        userId: req.userId!, payments: [], createdAt: new Date().toISOString() };
      (db.loans ??= []).push(loan);
      await saveDb(db);
      res.status(201).json(loan);
    } catch (err) { res.status(400).json({ error: err instanceof Error ? err.message : 'Invalid loan.' }); }
  });
  app.patch('/api/v1/loans/:id', requireAuth, async (req: AuthedRequest, res) => {
    const db = loadDb();
    const index = (db.loans ?? []).findIndex(l => l.id === req.params.id && l.userId === req.userId);
    if (index < 0 || !db.loans) { res.status(404).json({ error: 'Loan not found.' }); return; }
    try {
      const loan = db.loans[index];
      const { action, data } = req.body ?? {};
      let updated: LoanRecord;
      if (action === 'edit') updated = { ...loan, ...validateLoanDetails(data as LoanDetails) };
      else if (action === 'undo') updated = undoLoanInstallment(loan);
      else if (action === 'pay') updated = recordLoanInstallment(loan, data?.amountPaise, data?.date, 'lp_' + crypto.randomUUID().replace(/-/g, ''));
      else throw new Error('Invalid loan action.');
      db.loans[index] = updated;
      await saveDb(db);
      res.json(updated);
    } catch (err) { res.status(400).json({ error: err instanceof Error ? err.message : 'Invalid loan update.' }); }
  });
  app.delete('/api/v1/loans/:id', requireAuth, async (req: AuthedRequest, res) => {
    const db = loadDb();
    if (!(db.loans ?? []).some(l => l.id === req.params.id && l.userId === req.userId)) {
      res.status(404).json({ error: 'Loan not found.' }); return;
    }
    db.loans = (db.loans ?? []).filter(l => l.id !== req.params.id || l.userId !== req.userId);
    await saveDb(db);
    res.json({ deleted: true });
  });

  app.get('/api/v1/recurring', requireAuth, (req: AuthedRequest, res) => {
    const db = loadDb();
    res.json({
      recurringPayments: db.recurringPayments.filter((r) => r.userId === req.userId),
    });
  });

  app.post('/api/v1/recurring', requireAuth, async (req: AuthedRequest, res) => {
    const name = String(req.body?.name ?? '').trim();
    const merchant = String(req.body?.merchant ?? name).trim();
    const amountPaise = toPaise(req.body?.amountInr);
    const categoryId = String(req.body?.categoryId ?? '');
    const requestedAccountId = String(req.body?.accountId ?? '').trim();
    const frequency = (req.body?.frequency ?? 'MONTHLY') as RecurringPaymentRecord['frequency'];
    const nextDueDate = String(req.body?.nextDueDate ?? '');
    const isEssential = Boolean(req.body?.isEssential);

    const db = loadDb();
    const userAccounts = db.accounts.filter((a) => a.userId === req.userId && !a.archived);
    const accountId =
      (requestedAccountId && userAccounts.find((a) => a.id === requestedAccountId)?.id) ||
      (!requestedAccountId ? userAccounts[0]?.id : '') ||
      '';

    if (!accountId) {
      res.status(400).json({ error: 'Please add an active account first before scheduling a recurring payment.' });
      return;
    }
    if (!name || amountPaise <= 0 || !nextDueDate) {
      res.status(400).json({ error: 'Name, positive amount, and next due date are required.' });
      return;
    }

    const rec: RecurringPaymentRecord = {
      id: generateId('rec'),
      userId: req.userId!,
      name,
      merchant,
      categoryId,
      accountId,
      amountPaise,
      frequency,
      nextDueDate,
      isEssential,
      active: true,
      paymentMethod: String(req.body?.paymentMethod ?? 'UPI Mandate'),
    };
    db.recurringPayments.push(rec);
    await saveDb(db);
    res.status(201).json({ recurringPayment: rec });
  });

  app.post('/api/v1/recurring/:id/toggle', requireAuth, async (req: AuthedRequest, res) => {
    const db = loadDb();
    const rec = db.recurringPayments.find(
      (r) => r.id === req.params.id && r.userId === req.userId
    );
    if (!rec) {
      res.status(404).json({ error: 'Recurring payment not found.' });
      return;
    }
    rec.active = !rec.active;
    await saveDb(db);
    res.json({ recurringPayment: rec });
  });

  app.post('/api/v1/recurring/:id/pay', requireAuth, async (req: AuthedRequest, res) => {
    const db = loadDb();
    const rec = db.recurringPayments.find(
      (r) => r.id === req.params.id && r.userId === req.userId
    );
    if (!rec || !rec.active) {
      res.status(404).json({ error: 'Recurring payment not found.' });
      return;
    }
    const account = db.accounts.find(
      (a) => a.id === rec.accountId && a.userId === req.userId && !a.archived
    );
    if (!account) {
      res.status(400).json({ error: 'Linked payment account is archived or missing.' });
      return;
    }

    const today = new Date().toISOString().slice(0, 10);
    const tx: TransactionRecord = {
      id: generateId('tx'),
      userId: req.userId!,
      accountId: rec.accountId,
      type: 'EXPENSE',
      amountPaise: rec.amountPaise,
      currency: 'INR',
      date: today,
      categoryId: rec.categoryId,
      description: `${rec.name} (${rec.frequency.toLowerCase()} payment)`,
      merchant: rec.merchant,
      paymentMethod: rec.paymentMethod,
      tags: ['Recurring'],
      notes: 'Recurring schedule: '+rec.id,
      source: 'RECURRING',
      createdAt: new Date().toISOString(),
    };
    db.transactions.push(tx);
    db.ledgerEntries.push(...buildLedgerForTransaction(tx));
    rec.lastPaidDate = today;

    // Advance nextDueDate
    rec.nextDueDate = nextRecurringDate(rec.nextDueDate, rec.frequency);

    const budgetNotifs = evaluateBudgetLimitNotifications(db, req.userId!, {
      monthKey: today.slice(0, 7),
    });
    if (budgetNotifs.length > 0) {
      db.notifications.unshift(...budgetNotifs);
    }

    await saveDb(db);
    res.json({ transaction: tx, recurringPayment: rec });
  });

  // --- Module 14: Financial Health Score ---
  app.get('/api/v1/health-score', requireAuth, (req: AuthedRequest, res) => {
    const db = loadDb();
    res.json({ healthScore: buildHealthScore(db, req.userId!) });
  });

  // --- Module 15: Notifications ---
  app.get('/api/v1/notifications', requireAuth, async (req: AuthedRequest, res) => {
    const db = loadDb();
    const cardNotifs = evaluateCreditCardDueNotifications(db, req.userId!);
    if (cardNotifs.length > 0) {
      db.notifications.unshift(...cardNotifs);
      await saveDb(db);
    }
    res.json({
      notifications: db.notifications
        .filter((n) => n.userId === req.userId)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    });
  });

  app.post('/api/v1/notifications/read-all', requireAuth, async (req: AuthedRequest, res) => {
    const db = loadDb();
    for (const n of db.notifications) {
      if (n.userId === req.userId) n.read = true;
    }
    await saveDb(db);
    res.json({ ok: true });
  });

  // --- Module 16: Reports & CSV Export ---
  app.get('/api/v1/reports/export', requireAuth, (req: AuthedRequest, res) => {
    const db = loadDb();
    const startDate = req.query.startDate ? String(req.query.startDate) : undefined;
    const endDate = req.query.endDate ? String(req.query.endDate) : undefined;
    const accountId = req.query.accountId ? String(req.query.accountId) : undefined;

    let txs = db.transactions
      .filter((t) => t.userId === req.userId)
      .sort((a, b) => b.date.localeCompare(a.date));

    if (startDate) txs = txs.filter((t) => t.date >= startDate);
    if (endDate) txs = txs.filter((t) => t.date <= endDate);
    if (accountId) txs = txs.filter((t) => t.accountId === accountId || t.toAccountId === accountId);

    const accounts = db.accounts.filter((a) => a.userId === req.userId);
    const categories = db.categories.filter((c) => c.userId === req.userId);
    const csv = buildTransactionsCsv(txs, accounts, categories);

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="sms-finance-wallet-report.csv"');
    res.send(csv);
  });

  // --- Module 17: Demo Workspace Seeding & Instant Demo Sign-In ---
  app.post('/api/v1/auth/demo', async (req, res) => {
    const db = loadDb();
    const demoEmail = 'demo@smsfinancewallet.in';
    let user = db.users.find((u) => u.email === demoEmail);
    if (!user) {
      const userId = generateId('usr_demo');
      const { hash, salt } = hashPassword(crypto.randomBytes(16).toString('hex'));
      user = {
        id: userId,
        name: 'Aarav Mehta (Demo)',
        email: demoEmail,
        isDemo: true,
        authProvider: 'password',
        avatarUrl: '/src/assets/images/avatar_indian_professional_1796641853566.jpg',
        createdAt: new Date().toISOString(),
        passwordHash: hash,
        passwordSalt: salt,
        preferences: defaultPreferences(),
      };
      db.users.push(user);
      const cats = createDefaultCategoriesForUser(userId);
      db.categories.push(...cats);

      const bundle = buildDemoDatasetForUser(userId, cats);
      user.preferences.monthlyIncomeTargetPaise = bundle.monthlyIncomeTargetPaise;
      db.accounts.push(...bundle.accounts);
      db.transactions.push(...bundle.transactions);
      db.ledgerEntries.push(...bundle.ledgerEntries);
      db.budgets.push(...bundle.budgets);
      db.goals.push(...bundle.goals);
      db.recurringPayments.push(...bundle.recurringPayments);
      const cardNotifs = evaluateCreditCardDueNotifications(db, userId);
      const budgetNotifs = evaluateBudgetLimitNotifications(db, userId, {
        monthKey: new Date().toISOString().slice(0, 7),
      });
      db.notifications.unshift(...cardNotifs, ...budgetNotifs);
    }

    const token = createSession(db, user.id);
    await saveDb(db);
    setSessionCookie(res, req, token);
    res.json({ token, user: sanitizeUser(user) });
  });

  app.post('/api/v1/demo/seed', requireAuth, async (req: AuthedRequest, res) => {
    const db = loadDb();
    const uid = req.userId!;
    const user = db.users.find((u) => u.id === uid);
    if (!user) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }

    const alreadyHasDemo =
      db.accounts.some((a) => a.userId === uid && a.id.startsWith(DEMO_ID_PREFIX)) ||
      db.transactions.some((t) => t.userId === uid && t.id.startsWith(DEMO_ID_PREFIX));

    if (alreadyHasDemo) {
      res.json({
        seeded: false,
        user: sanitizeUser(user),
        message: 'Sample INR demo data is already loaded in your workspace.',
      });
      return;
    }

    const categories = db.categories.filter((c) => c.userId === uid);
    const bundle = buildDemoDatasetForUser(uid, categories);
    if (user.preferences.monthlyIncomeTargetPaise === 0) {
      user.preferences.monthlyIncomeTargetPaise = bundle.monthlyIncomeTargetPaise;
    }
    db.accounts.push(...bundle.accounts);
    db.transactions.push(...bundle.transactions);
    db.ledgerEntries.push(...bundle.ledgerEntries);
    db.budgets.push(...bundle.budgets);
    db.goals.push(...bundle.goals);
    db.recurringPayments.push(...bundle.recurringPayments);

    const cardNotifs = evaluateCreditCardDueNotifications(db, uid);
    const budgetNotifs = evaluateBudgetLimitNotifications(db, uid, {
      monthKey: new Date().toISOString().slice(0, 7),
    });
    if (cardNotifs.length > 0 || budgetNotifs.length > 0) {
      db.notifications.unshift(...cardNotifs, ...budgetNotifs);
    }

    await saveDb(db);
    res.json({
      seeded: true,
      user: sanitizeUser(user),
      message: 'Loaded sample Indian Rupee accounts, cards, transactions, budgets, and alerts.',
    });
  });

  app.delete('/api/v1/demo/seed', requireAuth, async (req: AuthedRequest, res) => {
    const db = loadDb();
    const uid = req.userId!;
    const user = db.users.find((u) => u.id === uid);
    if (!user) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }

    const isDemoDoc = (userId: string, id: string) =>
      userId === uid && id.startsWith(DEMO_ID_PREFIX);

    const beforeCount =
      db.accounts.filter((a) => isDemoDoc(a.userId, a.id)).length +
      db.transactions.filter((t) => isDemoDoc(t.userId, t.id)).length;

    if (beforeCount === 0) {
      res.json({
        cleared: false,
        user: sanitizeUser(user),
        message: 'No demo records found to remove.',
      });
      return;
    }

    db.accounts = db.accounts.filter((a) => !isDemoDoc(a.userId, a.id));
    db.transactions = db.transactions.filter((t) => !isDemoDoc(t.userId, t.id));
    db.ledgerEntries = db.ledgerEntries.filter((l) => !isDemoDoc(l.userId, l.id));
    db.budgets = db.budgets.filter((b) => !isDemoDoc(b.userId, b.id));
    db.goals = db.goals.filter((g) => !isDemoDoc(g.userId, g.id));
    db.recurringPayments = db.recurringPayments.filter((r) => !isDemoDoc(r.userId, r.id));
    db.notifications = db.notifications.filter(
      (n) =>
        !(
          n.userId === uid &&
          (n.title.includes('HDFC Millennia Card') || n.title.includes('SBI SimplyCLICK Card'))
        )
    );

    if (
      db.accounts.filter((a) => a.userId === uid).length === 0 &&
      db.transactions.filter((t) => t.userId === uid).length === 0 &&
      user.preferences.monthlyIncomeTargetPaise === 12500000
    ) {
      user.preferences.monthlyIncomeTargetPaise = 0;
    }

    await saveDb(db);
    res.json({
      cleared: true,
      user: sanitizeUser(user),
      message: 'Removed all sample demo records from your workspace.',
    });
  });

  // --- Module 18: Full Workspace Backup Export & Recovery Restore ---
  app.get('/api/v1/backup/export', requireAuth, (req: AuthedRequest, res) => {
    const db = loadDb();
    const uid = req.userId!;
    const user = db.users.find((u) => u.id === uid);
    if (!user) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }

    const bundle: WorkspaceBackupBundle = {
      schemaVersion: 2,
      exportedAt: new Date().toISOString(),
      user: {
        name: user.name,
        email: user.email,
        preferences: user.preferences,
      },
      accounts: db.accounts.filter((a) => a.userId === uid),
      categories: db.categories.filter((c) => c.userId === uid),
      transactions: db.transactions.filter((t) => t.userId === uid),
      budgets: db.budgets.filter((b) => b.userId === uid),
      goals: db.goals.filter((g) => g.userId === uid),
      recurringPayments: db.recurringPayments.filter((r) => r.userId === uid),
      recycled: (db.recycled ?? []).filter(t => t.userId === uid),
      scenarios: db.scenarios.filter(s => s.userId === uid),
      loans: (db.loans ?? []).filter(l => l.userId === uid),
    };
    res.json(bundle);
  });

  app.post('/api/v1/backup/restore', requireAuth, async (req: AuthedRequest, res) => {
    const db = loadDb();
    const uid = req.userId!;
    const user = db.users.find((u) => u.id === uid);
    if (!user) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }

    try {
      const clean = sanitizeWorkspaceBackupBundle(req.body, uid);
      const existingCatIds = new Set(db.categories.filter((c) => c.userId === uid).map((c) => c.id));
      const existingAccIds = new Set(db.accounts.filter((a) => a.userId === uid).map((a) => a.id));
      const existingTxIds = new Set([...db.transactions, ...(db.recycled ?? [])].filter(t => t.userId === uid).map(t => t.id));
      const existingBudIds = new Set(db.budgets.filter((b) => b.userId === uid).map((b) => b.id));
      const existingGoalIds = new Set(db.goals.filter((g) => g.userId === uid).map((g) => g.id));
      const existingRecIds = new Set(
        db.recurringPayments.filter((r) => r.userId === uid).map((r) => r.id)
      );
      const existingScenarioIds = new Set(db.scenarios.filter(s => s.userId === uid).map(s => s.id));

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
      for (const tx of newTxs) {
        newLedgers.push(...buildLedgerForTransaction(tx));
      }
      const newBudgets = clean.budgets.filter((b) => !existingBudIds.has(b.id));
      const newRecycled = (clean.recycled ?? []).filter(t => !existingTxIds.has(t.id));
      const newScenarios = (clean.scenarios ?? []).filter(s => !existingScenarioIds.has(s.id));
      const existingLoanIds = new Set((db.loans ?? []).filter(l => l.userId === uid).map(l => l.id));
      const newLoans = (clean.loans ?? []).filter(l => !existingLoanIds.has(l.id));
      const newGoals = clean.goals.filter((g) => !existingGoalIds.has(g.id));
      const newRecs = clean.recurringPayments.filter(
        (r) => !existingRecIds.has(r.id) && validAccountIds.has(r.accountId)
      );

      db.categories.push(...newCats);
      db.accounts.push(...newAccs);
      db.transactions.push(...newTxs);
      (db.recycled ??= []).push(...newRecycled);
      db.scenarios.push(...newScenarios);
      (db.loans ??= []).push(...newLoans);
      db.ledgerEntries.push(...newLedgers);
      db.budgets.push(...newBudgets);
      db.goals.push(...newGoals);
      db.recurringPayments.push(...newRecs);

      let preferencesRestored = false;
      if (req.query.preferences === '1') {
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
        preferencesRestored = true;
      }

      await saveDb(db);

      const totalRestored =
        newAccs.length +
        newCats.length +
        newTxs.length +
        newBudgets.length +
        newGoals.length +
        newRecs.length + newRecycled.length + newScenarios.length + newLoans.length;

      res.json({
        restoredAccounts: newAccs.length,
        restoredCategories: newCats.length,
        restoredTransactions: newTxs.length,
        restoredBudgets: newBudgets.length,
        restoredGoals: newGoals.length,
        restoredRecurring: newRecs.length,
        restoredRecycled: newRecycled.length,
        restoredScenarios: newScenarios.length,
        restoredLoans: newLoans.length,
        totalRestored,
        preferencesRestored,
        message:
          totalRestored > 0 || preferencesRestored
            ? `Recovered ${totalRestored} missing record${totalRestored === 1 ? '' : 's'} into your wallet database.`
            : 'All records from this backup are already present in your wallet.',
      });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Invalid wallet backup payload.',
      });
    }
  });
}
