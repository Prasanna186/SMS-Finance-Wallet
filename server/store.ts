import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type {
  AccountRecord,
  BudgetRecord,
  CategoryRecord,
  ImportBatchRecord,
  LedgerEntry,
  LoanRecord,
  NotificationItem,
  RecurringPaymentRecord,
  SavingsGoalRecord,
  ScenarioResult,
  TransactionRecord,
  UserPreferences,
  UserProfile,
} from '../shared/types.ts';

export interface StoredUser extends UserProfile {
  passwordHash: string;
  passwordSalt: string;
  firebaseUid?: string;
}

export interface SessionRecord {
  tokenHash: string;
  userId: string;
  expiresAt: string;
  createdAt: string;
}

export interface WalletDatabase {
  users: StoredUser[];
  sessions: SessionRecord[];
  accounts: AccountRecord[];
  categories: CategoryRecord[];
  recycled?: TransactionRecord[];
  transactions: TransactionRecord[];
  ledgerEntries: LedgerEntry[];
  budgets: BudgetRecord[];
  goals: SavingsGoalRecord[];
  loans?: LoanRecord[];
  recurringPayments: RecurringPaymentRecord[];
  scenarios: ScenarioResult[];
  importBatches: ImportBatchRecord[];
  notifications: NotificationItem[];
}

const DATA_DIR = process.env.WALLET_DATA_DIR
  ? path.resolve(process.env.WALLET_DATA_DIR)
  : path.resolve(process.cwd(), 'data');
const DB_PATH = path.resolve(DATA_DIR, 'wallet-db.json');
const BACKUP_DB_PATH = path.resolve(DATA_DIR, 'wallet-db.bak.json');

if (!DB_PATH.startsWith(DATA_DIR + path.sep) || !BACKUP_DB_PATH.startsWith(DATA_DIR + path.sep)) {
  throw new Error('Invalid database path confinement');
}

const EMPTY_DB: WalletDatabase = {
  users: [],
  sessions: [],
  accounts: [],
  categories: [],
  transactions: [],
  ledgerEntries: [],
  budgets: [],
  goals: [],
  recurringPayments: [],
  scenarios: [],
  importBatches: [],
  notifications: [],
};

let dbCache: WalletDatabase | null = null;
let writeQueue: Promise<void> = Promise.resolve();

function normalizeParsedDb(parsed: Partial<WalletDatabase>): WalletDatabase {
  return {
    users: Array.isArray(parsed.users) ? parsed.users : [],
    sessions: Array.isArray(parsed.sessions) ? parsed.sessions : [],
    accounts: Array.isArray(parsed.accounts) ? parsed.accounts : [],
    categories: Array.isArray(parsed.categories) ? parsed.categories : [],
    recycled: Array.isArray(parsed.recycled) ? parsed.recycled : [],
    transactions: Array.isArray(parsed.transactions) ? parsed.transactions : [],
    ledgerEntries: Array.isArray(parsed.ledgerEntries) ? parsed.ledgerEntries : [],
    budgets: Array.isArray(parsed.budgets) ? parsed.budgets : [],
    goals: Array.isArray(parsed.goals) ? parsed.goals : [],
    loans: Array.isArray(parsed.loans) ? parsed.loans : [],
    recurringPayments: Array.isArray(parsed.recurringPayments) ? parsed.recurringPayments : [],
    scenarios: Array.isArray(parsed.scenarios) ? parsed.scenarios : [],
    importBatches: Array.isArray(parsed.importBatches) ? parsed.importBatches : [],
    notifications: Array.isArray(parsed.notifications) ? parsed.notifications : [],
  };
}

function tryReadDbFile(filePath: string): WalletDatabase | null {
  if (!fs.existsSync(filePath)) return null;
  try {
    const raw = fs.readFileSync(filePath, 'utf-8');
    if (!raw.trim()) return null;
    const parsed = JSON.parse(raw) as Partial<WalletDatabase>;
    return normalizeParsedDb(parsed);
  } catch {
    return null;
  }
}

export function loadDb(): WalletDatabase {
  if (dbCache) return dbCache;
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  const primary = tryReadDbFile(DB_PATH);
  if (primary) {
    dbCache = primary;
    return dbCache;
  }

  // Automatic recovery from secondary backup snapshot if primary is missing/corrupted
  const recovered = tryReadDbFile(BACKUP_DB_PATH);
  if (recovered) {
    dbCache = recovered;
    fs.writeFileSync(DB_PATH, JSON.stringify(dbCache, null, 2), 'utf-8');
    return dbCache;
  }

  dbCache = structuredClone(EMPTY_DB);
  fs.writeFileSync(DB_PATH, JSON.stringify(dbCache, null, 2), 'utf-8');
  return dbCache;
}

export async function saveDb(db: WalletDatabase): Promise<void> {
  dbCache = db;
  writeQueue = writeQueue.then(async () => {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    const serialized = JSON.stringify(db, null, 2);
    const tmpPath = `${DB_PATH}.tmp`;
    await fs.promises.writeFile(tmpPath, serialized, 'utf-8');
    await fs.promises.rename(tmpPath, DB_PATH);

    const bakTmpPath = `${BACKUP_DB_PATH}.tmp`;
    await fs.promises.writeFile(bakTmpPath, serialized, 'utf-8');
    await fs.promises.rename(bakTmpPath, BACKUP_DB_PATH);
  });
  return writeQueue;
}

export {
  buildLedgerForTransaction,
  createDefaultCategoriesForUser,
  defaultPreferences,
  generateId,
} from '../shared/financeEngine.ts';

export function hashPassword(password: string, salt?: string): { hash: string; salt: string } {
  const actualSalt = salt ?? crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, actualSalt, 64).toString('hex');
  return { hash: derived, salt: actualSalt };
}

export function verifyPassword(password: string, expectedHash: string, salt: string): boolean {
  const { hash } = hashPassword(password, salt);
  const a = Buffer.from(hash, 'hex');
  const b = Buffer.from(expectedHash, 'hex');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export function createSession(db: WalletDatabase, userId: string): string {
  const rawToken = crypto.randomBytes(32).toString('hex');
  const now = new Date();
  const expires = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);
  // Prune expired sessions
  db.sessions = db.sessions.filter((s) => new Date(s.expiresAt).getTime() > now.getTime());
  db.sessions.push({
    tokenHash: hashToken(rawToken),
    userId,
    createdAt: now.toISOString(),
    expiresAt: expires.toISOString(),
  });
  return rawToken;
}

export function sanitizeUser(user: StoredUser): UserProfile {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    isDemo: user.isDemo,
    authProvider: user.authProvider ?? 'password',
    avatarUrl: user.avatarUrl,
    createdAt: user.createdAt,
    preferences: user.preferences,
  };
}

