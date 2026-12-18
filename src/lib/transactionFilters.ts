import type { AccountRecord, TransactionRecord } from '../../shared/types';

export type FilterType = 'income' | 'expense' | 'transfer' | 'goal';
export type FilterMethod = 'upi' | 'card' | 'cash';
export interface TransactionFilters {
  types: FilterType[];
  accountIds: string[];
  categoryIds: string[];
  methods: FilterMethod[];
  cardIds: string[];
}

export const emptyTransactionFilters = (): TransactionFilters => ({
  types: [], accountIds: [], categoryIds: [], methods: [], cardIds: [],
});

export function hasTransactionFilters(f: TransactionFilters): boolean {
  return Boolean(f.types.length || f.accountIds.length || f.categoryIds.length || f.methods.length || f.cardIds.length);
}

export function matchesTransactionFilters(tx: TransactionRecord, f: TransactionFilters, accounts: AccountRecord[]): boolean {
  const type: FilterType | undefined = tx.type === 'INCOME' || tx.type === 'REFUND' ? 'income'
    : tx.type === 'EXPENSE' ? 'expense'
    : tx.type === 'GOAL_FUNDING' ? 'goal'
    : tx.type === 'TRANSFER' || tx.type === 'CREDIT_CARD_PAYMENT' ? 'transfer' : undefined;
  if (f.types.length && (!type || !f.types.includes(type))) return false;
  if (f.accountIds.length && !f.accountIds.some(id => id === tx.accountId || id === tx.toAccountId)) return false;
  if (f.categoryIds.length && !f.categoryIds.some(id => id === tx.categoryId || tx.splits?.some(s => s.categoryId === id))) return false;
  if (f.methods.length) {
    const method = tx.paymentMethod.toLowerCase();
    const isCard = /card|visa|mastercard|rupay/.test(method) ||
      ((tx.type === 'EXPENSE' || tx.type === 'REFUND') && accounts.some(a => a.id === tx.accountId && a.type === 'CREDIT_CARD'));
    const isCash = /cash/.test(method);
    const isUpi = /upi|gpay|phonepe|paytm/.test(method);
    const matchesCard = isCard && (!f.cardIds.length || f.cardIds.some(id => id === tx.accountId || id === tx.toAccountId));
    if (!f.methods.some(m => m === 'upi' ? isUpi : m === 'cash' ? isCash : matchesCard)) return false;
  }
  return true;
}
