import test from 'node:test';
import assert from 'node:assert/strict';
import {nextRecurringDate,recurringSummary,recurringHistory} from '../shared/recurring.ts';

test('recurrence clamps month ends and leap years',()=>{
  assert.equal(nextRecurringDate('2027-01-31','MONTHLY'),'2027-02-28');
  assert.equal(nextRecurringDate('2028-02-29','YEARLY'),'2029-02-28');
  assert.equal(nextRecurringDate('2026-12-30','WEEKLY'),'2027-01-06');
  assert.equal(nextRecurringDate('2026-11-30','QUARTERLY'),'2027-02-28');
  assert.throws(()=>nextRecurringDate('2027-02-31','MONTHLY'));
});

test('upcoming includes overdue and excludes paused and distant bills',()=>{
  const r=(id,date,active=true)=>({id,nextDueDate:date,active,frequency:'MONTHLY',amountPaise:1200});
  const summary=recurringSummary([r('a','2026-12-15'),r('b','2026-12-23'),r('c','2026-12-24'),r('d','2026-12-16',false)],'2026-12-16');
  assert.deepEqual(summary.upcoming.map(x=>x.id),['a','b']);
  assert.equal(summary.monthly,3600);
});

test('history links only the selected recurring schedule',()=>{
  const tx=(id,notes,source='RECURRING')=>({id,notes,source,date:'2026-12-16',createdAt:'2026-12-16'});
  assert.deepEqual(recurringHistory({id:'a'},[tx('1','Recurring schedule: a'),tx('2','Recurring schedule: b'),tx('3','Recurring schedule: a','MANUAL')]).map(t=>t.id),['1']);
});
