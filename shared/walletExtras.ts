export const NOTIFICATION_TYPES = ['budget', 'payment', 'bank', 'savings', 'insight'] as const;
export type NotificationType = typeof NOTIFICATION_TYPES[number];
export type NotificationPreferences = Record<NotificationType, boolean>;
export interface SharedExpense {
  id: string;
  person: string;
  description: string;
  date: string;
  totalPaise: number;
  yourSharePaise: number;
  paidBy: 'you' | 'person';
  settled: boolean;
}
export interface WalletExtras {
  version: 1;
  sharedExpenses: SharedExpense[];
  notificationTypes: NotificationPreferences;
}
export function defaultWalletExtras(): WalletExtras {
  return { version: 1, sharedExpenses: [], notificationTypes: {
    budget: true, payment: true, bank: true, savings: true, insight: true,
  } };
}
export function validSharedExpense(value: unknown): value is SharedExpense {
  if (!value || typeof value !== 'object') return false;
  const v = value as SharedExpense;
  return typeof v.id === 'string' && /^[a-zA-Z0-9_-]{1,100}$/.test(v.id) &&
    typeof v.person === 'string' && v.person.trim().length > 0 && v.person.length <= 80 &&
    typeof v.description === 'string' && v.description.trim().length > 0 && v.description.length <= 120 &&
    typeof v.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v.date) &&
    Number.isFinite(Date.parse(v.date)) && new Date(v.date).toISOString().slice(0, 10) === v.date &&
    Number.isSafeInteger(v.totalPaise) && v.totalPaise > 0 &&
    Number.isSafeInteger(v.yourSharePaise) && v.yourSharePaise >= 0 && v.yourSharePaise <= v.totalPaise &&
    (v.paidBy === 'you' || v.paidBy === 'person') && typeof v.settled === 'boolean';
}
export function sanitizeWalletExtras(value: unknown): WalletExtras {
  const clean = defaultWalletExtras();
  if (!value || typeof value !== 'object') return clean;
  const raw = value as Partial<WalletExtras>;
  if (raw.version !== 1) return clean;
  const ids = new Set<string>();
  if (Array.isArray(raw.sharedExpenses)) for (const item of raw.sharedExpenses.slice(0, 200)) {
    if (!validSharedExpense(item) || ids.has(item.id)) continue;
    ids.add(item.id);
    clean.sharedExpenses.push({ id: item.id, person: item.person.trim(), description: item.description.trim(),
      date: item.date, totalPaise: item.totalPaise, yourSharePaise: item.yourSharePaise,
      paidBy: item.paidBy, settled: item.settled });
  }
  for (const key of NOTIFICATION_TYPES) {
    if (typeof raw.notificationTypes?.[key] === 'boolean') clean.notificationTypes[key] = raw.notificationTypes[key];
  }
  return clean;
}
export function sharedBalance(item: SharedExpense): number {
  if (item.settled) return 0;
  return item.paidBy === 'you' ? item.totalPaise - item.yourSharePaise : -item.yourSharePaise;
}
export function mergeWalletExtras(current: WalletExtras, incoming: WalletExtras, restorePreferences: boolean): WalletExtras {
  const ids = new Set(current.sharedExpenses.map(e => e.id));
  const additions = incoming.sharedExpenses.filter(e => !ids.has(e.id));
  if (current.sharedExpenses.length + additions.length > 200) throw new Error('Shared expense limit exceeded.');
  return { version: 1, sharedExpenses: [...current.sharedExpenses, ...additions],
    notificationTypes: restorePreferences ? incoming.notificationTypes : current.notificationTypes };
}
