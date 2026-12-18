import type { TransactionRecord } from '../../shared/types';
import { formatInrFromPaise } from './format';

/** Color a movement from the viewed account's perspective when available. */
export function transactionTone(
  tx: Pick<TransactionRecord, 'type' | 'amountPaise' | 'accountId' | 'toAccountId'>,
  viewedAccountId?: string,
): string {
  if (tx.type === 'INCOME' || tx.type === 'REFUND') return 'fw-text-income';
  if (tx.type === 'EXPENSE' || tx.type === 'GOAL_FUNDING') return 'fw-text-expense';
  if (tx.type === 'ADJUSTMENT') return tx.amountPaise < 0 ? 'fw-text-expense' : 'fw-text-income';
  if (viewedAccountId && tx.accountId !== tx.toAccountId) {
    if (viewedAccountId === tx.toAccountId) return 'fw-text-income';
    if (viewedAccountId === tx.accountId) return 'fw-text-expense';
  }
  // In the combined activity feed, transfers show the destination credit.
  if (tx.toAccountId && tx.toAccountId !== tx.accountId) return 'fw-text-income';
  return 'fw-text-transfer';
}

export function formatTransactionAmount(
  tx: Pick<TransactionRecord, 'type' | 'amountPaise' | 'accountId' | 'toAccountId'>,
  hidden: boolean,
  viewedAccountId?: string,
): string {
  const tone = transactionTone(tx, viewedAccountId);
  const amount = formatInrFromPaise(Math.abs(tx.amountPaise), hidden);
  return (tone === 'fw-text-income' ? '+' : tone === 'fw-text-expense' ? '-' : '') + amount;
}
