import type { SavingsGoalRecord, SavingsGoalContribution } from './types.ts';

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

export function recordSavings(goal:SavingsGoalRecord, entry:SavingsGoalContribution) {
  if (entry.goalId!==goal.id || !Number.isSafeInteger(entry.amountPaise) || entry.amountPaise<=0)
    throw new Error('Enter a positive contribution.');
  const savedAmountPaise=goal.savedAmountPaise+entry.amountPaise;
  if (savedAmountPaise>goal.targetAmountPaise) throw new Error('Contribution exceeds the remaining target.');
  if (goal.contributions.length>=200) throw new Error('This goal has 200 contributions. Create another goal to keep all history.');
  return {...goal,savedAmountPaise,contributions:[entry,...goal.contributions]};
}
