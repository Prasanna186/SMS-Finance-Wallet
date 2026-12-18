import test from 'node:test';
import assert from 'node:assert/strict';
import { changeBudgetCategory } from '../shared/budgetCategoryChanges.ts';

const budget = { totalLimitPaise: 30000, categoryLimits: [
  { categoryId: 'food', limitPaise: 10000 }, { categoryId: 'travel', limitPaise: 20000 },
] };

test('editing and removing category limits preserves other categories', () => {
  assert.deepEqual(changeBudgetCategory(budget, 'food', 15000), {
    totalLimitPaise: 35000, removeBudget: false,
    categoryLimits: [{ categoryId: 'travel', limitPaise: 20000 }, { categoryId: 'food', limitPaise: 15000 }],
  });
  assert.equal(changeBudgetCategory(budget, 'food', null).totalLimitPaise, 20000);
  assert.equal(changeBudgetCategory({ totalLimitPaise: 10000, categoryLimits: [budget.categoryLimits[0]] }, 'food', null).removeBudget, true);
  assert.equal(changeBudgetCategory({ ...budget, totalLimitPaise: 50000 }, 'food', null).totalLimitPaise, 50000);
});
