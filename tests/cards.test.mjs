import test from 'node:test';
import assert from 'node:assert/strict';
import { cardBilling } from '../shared/cardBilling.ts';
import { buildLedgerForTransaction, computeAccountBalances, getNextMonthlyOccurrence } from '../shared/financeEngine.ts';

const card = {id:'card', statementDay:15, openingBalancePaise:0, userId:'u'};
const spend = (date,amountPaise) => ({accountId:'card',type:'EXPENSE',amountPaise,date,userId:'u'});
const payment = (date,amountPaise) => ({accountId:'bank',toAccountId:'card',type:'CREDIT_CARD_PAYMENT',amountPaise,date,userId:'u'});

test('later payment settles closed charges before current purchases', () => {
  const tx = [spend('2026-12-15',5000),spend('2026-12-16',900),payment('2026-12-17',4000)];
  const result = cardBilling(card,tx,'2026-12-18');
  assert.equal(result.billed,1000);
  assert.equal(result.unbilled,900);
  const paid = cardBilling(card,[...tx,payment('2026-12-18',1000)],'2026-12-18');
  assert.equal(paid.history[1].status,'Settled');
  assert.equal(paid.unbilled,900);
});

test('opening debt, refunds, overpayment and future credits', () => {
  const tx = [spend('2026-01-01',400), {...spend('2026-01-02',100),type:'REFUND'},payment('2026-01-03',500),payment('2026-02-01',2000)];
  const result = cardBilling({...card,openingBalancePaise:-1000},tx,'2026-01-05');
  assert.equal(result.billed,400);
  assert.equal(result.unbilled,400);
  assert.equal(cardBilling(card,tx,'2026-01-05').unbilled,0);
});

test('28th closing date handles short months, leap years and year rollover', () => {
  const cycle = date => cardBilling({...card,statementDay:28},[spend(date,10)],date).history[0];
  assert.equal(cycle('2024-03-10').rangeLabel,'29 Feb – 28 Mar');
  assert.equal(cycle('2025-03-10').rangeLabel,'1 Mar – 28 Mar');
  assert.equal(cycle('2025-12-31').cycleKey,'2026-01');
});

test('month-end billing dates clamp to the last day of short months', () => {
  assert.equal(getNextMonthlyOccurrence(31, new Date(2025, 1, 20)).isoDate, '2025-02-28');
  assert.equal(getNextMonthlyOccurrence(31, new Date(2024, 1, 29)).isoDate, '2024-02-29');
  assert.equal(getNextMonthlyOccurrence(31, new Date(2025, 1, 28, 18)).isoDate, '2025-02-28');
  assert.equal(getNextMonthlyOccurrence(30, new Date(2025, 1, 28, 18)).isoDate, '2025-02-28');
  const cycle = cardBilling({...card, statementDay:31}, [spend('2025-03-01',100)], '2025-03-01').history[0];
  assert.equal(cycle.rangeLabel, '1 Mar – 31 Mar');
});

test('bank transfers and card payments preserve combined balances to the paise', () => {
  for (const type of ['TRANSFER','CREDIT_CARD_PAYMENT']) {
    const tx = {...payment('2026-01-01',12345),type,id:'payment'};
    const ledgerEntries = buildLedgerForTransaction(tx);
    const accounts = [{...card,id:'bank',openingBalancePaise:20000},{...card,openingBalancePaise:-15000}];
    const balances = computeAccountBalances({accounts,ledgerEntries},'u');
    assert.deepEqual(balances.map(a=>a.currentBalancePaise),[7655,-2655]);
  }
});
