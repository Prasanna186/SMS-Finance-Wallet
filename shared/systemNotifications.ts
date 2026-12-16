import type { NotificationItem } from './types.ts';

export function notificationRoute(item: NotificationItem, owner: string, now = Date.now()):
  'recurring' | 'goals' | 'analytics' | undefined {
  const age = now - Date.parse(item.createdAt);
  if (item.userId !== owner || item.read || !Number.isFinite(age) || age < 0 || age >= 86400000) return;
  if (item.category === 'PAYMENT') return 'recurring';
  if (item.category === 'SAVINGS') return 'goals';
  if (item.category === 'INTELLIGENCE') return 'analytics';
}
