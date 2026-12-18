import type { BudgetRecord } from './types';

export function changeBudgetCategory(budget: BudgetRecord, categoryId: string, limitPaise: number | null) {
  const oldSum = budget.categoryLimits.reduce((sum, item) => sum + item.limitPaise, 0);
  const categoryLimits = budget.categoryLimits.filter(item => item.categoryId !== categoryId);
  if (limitPaise !== null) categoryLimits.push({ categoryId, limitPaise });
  const newSum = categoryLimits.reduce((sum, item) => sum + item.limitPaise, 0);
  const totalLimitPaise = budget.totalLimitPaise === oldSum ? newSum : Math.max(budget.totalLimitPaise, newSum);
  return { categoryLimits, totalLimitPaise, removeBudget: totalLimitPaise === 0 && categoryLimits.length === 0 };
}
