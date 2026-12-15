import test from 'node:test';
import assert from 'node:assert/strict';
import { parseSmsMessages } from '../shared/financeEngine.ts';

const accounts=[{id:'bank',accountMask:'4821'}];
const categories=[{id:'food',kind:'EXPENSE',merchantKeywords:['swiggy']},
  {id:'work',kind:'INCOME',merchantKeywords:['freelance']}];
const debit='A/C X4821 debited INR 1,250.50 info SWIGGY on 2026-12-15 Ref 634991827312';
const parse=(text,existing=[])=>parseSmsMessages(text,accounts,categories,existing);

test('debits and credits match the correct account and merchant keywords',()=>{
  const [a,b]=parse(debit+'\n\nYour A/C X4821 credited by Rs. 500 info FREELANCE PAY on 06-12-26 Ref 88812255');
  assert.equal(a.amountPaise,125050);
  assert.equal(a.matchedAccountId,'bank');
  assert.equal(a.merchant,'SWIGGY');
  assert.equal(a.suggestedCategoryId,'food');
  assert.equal(b.date,'2026-12-06');
  assert.equal(b.direction,'CREDIT');
  assert.equal(b.suggestedCategoryId,'work');
});
test('verification, failed, pending and scheduled messages cannot become ledger entries',()=>{
  for(const prefix of ['OTP 123456','Verification code','Failed','Not debited','Pending','Scheduled','Request']){
    const [c]=parse(prefix+' '+debit);
    assert.equal(c.isFinancialTransaction,false);
    assert.equal(c.rawText,'');
  }
});
test('unmatched and ambiguous accounts are never assigned silently',()=>{
  assert.equal(parse('Paid INR 420 to SWIGGY')[0].matchedAccountId,undefined);
  assert.equal(parseSmsMessages(debit,[...accounts,{id:'b',accountMask:'4821'}],categories,[])[0].matchedAccountId,undefined);
});
test('reference duplicates are marked within one batch and against the ledger',()=>{
  assert.equal(parse(debit+'\n\n'+debit)[1].isPotentialDuplicate,true);
  const tx={accountId:'bank',amountPaise:125050,date:'2026-12-15',referenceNumber:'634991827312'};
  assert.equal(parse(debit,[tx])[0].isPotentialDuplicate,true);
  assert.equal(parse(debit.replace('634991827312','777777777777'),[tx])[0].isPotentialDuplicate,false);
});
