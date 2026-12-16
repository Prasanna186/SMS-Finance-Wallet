import test from 'node:test';
import assert from 'node:assert/strict';
import { buildTransactionsCsv } from '../shared/financeEngine.ts';
import { generateTransactionsLedgerPdf } from '../src/lib/pdfExport.ts';

const transaction = {
  id: 'tx1', accountId: 'acc1', type: 'EXPENSE', amountPaise: 12345,
  date: '2026-12-15', createdAt: '2026-12-15T10:00:00Z',
  merchant: '  =HYPERLINK("bad")', description: 'Lunch, "special"',
  tags: [], notes: 'line one\nline two', paymentMethod: 'UPI', source: 'MANUAL',
};

test('CSV escapes quoted text and neutralizes formulas with leading whitespace', () => {
  const csv = buildTransactionsCsv([transaction], [{ id: 'acc1', name: 'Bank' }], []);
  assert.ok(csv.includes('"\'  =HYPERLINK(""bad"")"'));
  assert.ok(csv.includes('"Lunch, ""special"""'));
  assert.ok(csv.includes('123.45'));
});

test('ledger PDF can be returned as an attachment without browser download', () => {
  const result = generateTransactionsLedgerPdf({
    transactions: [transaction], accounts: [{ id: 'acc1', name: 'Bank' }],
    categories: [], returnBase64: true, hideBalances: true,
  });
  assert.equal(result.transactionCount, 1);
  assert.match(result.fileName, /\.pdf$/);
  assert.equal(Buffer.from(result.base64, 'base64').subarray(0, 5).toString(), '%PDF-');
});
