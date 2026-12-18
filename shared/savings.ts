import type { DashboardResponse, SavingsGoalRecord, SavingsGoalContribution, TransactionRecord } from './types.ts';
import { validTransactionTime } from './transactionTime.ts';

export const GOAL_PAYMENT_METHODS = ['UPI', 'Debit Card', 'Bank Transfer', 'Cash', 'Net Banking', 'Other'] as const;

export const GOAL_FUNDING_CATEGORY = '__goal_funding__';

/** Home shows savings debits alongside spending without counting them as expenses. */
export function homeOutflowBreakdown(dashboard: Pick<DashboardResponse,
  'spendingByCategory' | 'periodExpensePaise' | 'startDate' | 'endDate'>, transactions: TransactionRecord[]) {
  const funding = transactions.filter(t => t.type === 'GOAL_FUNDING' &&
    t.date >= dashboard.startDate && t.date <= dashboard.endDate)
    .reduce((sum, t) => sum + t.amountPaise, 0);
  const total = dashboard.periodExpensePaise + funding;
  const items = dashboard.spendingByCategory.map(c => ({ ...c }));
  if (funding > 0) items.push({ categoryId: GOAL_FUNDING_CATEGORY, categoryName: 'Goal funding',
    color: '#0891B2', amountPaise: funding, sharePct: 0 });
  return { total, funding, items: items.map(c => ({ ...c,
    sharePct: total > 0 ? Math.round(c.amountPaise / total * 1000) / 10 : 0,
  })).sort((a, b) => b.amountPaise - a.amountPaise) };
}

export function goalContributionDetails(input: { date?: unknown; time?: unknown; paymentMethod?: unknown }, today: string) {
  const date = input.date === undefined || input.date === '' ? today : input.date;
  if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
      !Number.isFinite(Date.parse(date)) || new Date(date).toISOString().slice(0, 10) !== date || date > today) {
    throw new Error('Choose a valid funding date today or earlier.');
  }
  const time = validTransactionTime(input.time);
  const method = input.paymentMethod;
  if (method !== undefined && (typeof method !== 'string' || !GOAL_PAYMENT_METHODS.some(m => m === method))) {
    throw new Error('Choose a valid payment method.');
  }
  return { date, ...(time ? { time } : {}), ...(typeof method === 'string' ? { paymentMethod: method } : {}) };
}

export function goalFundingTransaction(goal: SavingsGoalRecord, entry: SavingsGoalContribution, transactionId: string): TransactionRecord {
  return {
    id: transactionId, userId: goal.userId, accountId: entry.accountId, type: 'GOAL_FUNDING',
    amountPaise: entry.amountPaise, currency: 'INR', date: entry.date,
    ...(entry.time ? { time: entry.time } : {}), description: `Goal funding: ${goal.name}`.slice(0, 300),
    merchant: goal.name.slice(0, 160), paymentMethod: entry.paymentMethod || 'Other',
    tags: ['Goal funding'], notes: '', source: 'MANUAL', createdAt: new Date().toISOString(),
  };
}

export function removeGoalFunding(goal: SavingsGoalRecord, contributionId: string) {
  const entry = goal.contributions.find(c => c.id === contributionId && c.transactionId);
  if (!entry || goal.savedAmountPaise < entry.amountPaise) throw new Error('Funded contribution not found.');
  return { entry, goal: { ...goal, savedAmountPaise: goal.savedAmountPaise - entry.amountPaise,
    contributions: goal.contributions.filter(c => c.id !== contributionId) } };
}

/** Link an older contribution without adding its amount to the goal a second time. */
export function linkLegacyGoalFunding(goal: SavingsGoalRecord, contributionId: string, accountId: string, transactionId: string) {
  const entry = goal.contributions.find(c => c.id === contributionId);
  if (!entry || entry.transactionId || !Number.isSafeInteger(entry.amountPaise) || entry.amountPaise <= 0) {
    throw new Error('Unlinked contribution not found.');
  }
  if (!accountId) throw new Error('Select an account for the debit.');
  const linked = { ...entry, accountId, transactionId };
  return { entry: linked, goal: { ...goal, contributions: goal.contributions.map(c => c.id === contributionId ? linked : c) } };
}

export function goalPlan(target:number, saved:number, deadline:string, today:string) {
  const remaining = Math.max(0,target-saved);
  const days = Math.round((Date.parse(deadline)-Date.parse(today))/86400000);
  const first = new Date(today), last = new Date(deadline);
  // Count one deposit in each calendar month, including this one and the deadline month.
  const months = Math.max(1,1+(last.getUTCFullYear()-first.getUTCFullYear())*12+last.getUTCMonth()-first.getUTCMonth());
  return {remaining,days,months,monthly:Math.ceil(remaining/months),
    pct:target>0 ? Math.min(100,Math.floor(saved*100/target)) : 0};
}

export function goalError(name:string, target:number, saved:number, date:string, today:string) {
  if (!name.trim() || name.length>120) return 'Enter a goal name up to 120 characters.';
  if (!Number.isSafeInteger(target) || target<=0) return 'Enter a positive target.';
  if (!Number.isSafeInteger(saved) || saved<0 || saved>target) return 'Starting savings must be between zero and the target.';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(Date.parse(date)) ||
      new Date(date).toISOString().slice(0,10)!==date || date<today) return 'Choose a valid deadline today or later.';
}

export function updatedGoalDetails(goal: SavingsGoalRecord, payload: {
  name: string; goalType: SavingsGoalRecord['goalType']; targetAmountInr: number; targetDate: string;
}, today: string) {
  const name = String(payload.name ?? '').trim();
  const targetAmountPaise = Math.round(Number(payload.targetAmountInr) * 100);
  const kinds = ['EMERGENCY_FUND','LAPTOP','VACATION','VEHICLE','EDUCATION','HOME','GENERAL'];
  if (!kinds.includes(payload.goalType)) throw new Error('Choose a valid goal icon.');
  const invalid = goalError(name, targetAmountPaise, goal.savedAmountPaise, payload.targetDate,
    payload.targetDate === goal.targetDate && goal.targetDate < today ? goal.targetDate : today);
  if (invalid) throw new Error(invalid);
  return { name, goalType: payload.goalType, targetAmountPaise, targetDate: payload.targetDate };
}

export function recordSavings(goal:SavingsGoalRecord, entry:SavingsGoalContribution) {
  if (entry.goalId!==goal.id || !Number.isSafeInteger(entry.amountPaise) || entry.amountPaise<=0)
    throw new Error('Enter a positive contribution.');
  const savedAmountPaise=goal.savedAmountPaise+entry.amountPaise;
  if (savedAmountPaise>goal.targetAmountPaise) throw new Error('Contribution exceeds the remaining target.');
  if (goal.contributions.length>=200) throw new Error('This goal has 200 contributions. Create another goal to keep all history.');
  return {...goal,savedAmountPaise,contributions:[entry,...goal.contributions]};
}
