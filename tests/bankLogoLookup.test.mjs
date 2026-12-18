import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { bankLogoForName } from '../src/components/BankLogo.tsx';
import { INDIAN_BANK_NAMES } from '../shared/financeEngine.ts';

test('every selectable card issuer resolves to a bundled logo', () => {
  for (const name of INDIAN_BANK_NAMES) {
    const logo = bankLogoForName(name);
    assert.ok(logo, name);
    assert.ok(existsSync(`public/bank-logos/${logo.slug}.svg`), name);
  }
});

test('common issuer names resolve to the correct artwork', () => {
  for (const [name, slug] of Object.entries({ SBI: 'sbin', 'HDFC Bank': 'hdfc',
    'ICICI Bank': 'icic', 'Axis Bank': 'utib', 'HSBC India': 'hsbc',
    'American Express': 'amex', 'Bank of Baroda (BOBCARD)': 'barb' })) {
    assert.equal(bankLogoForName(name)?.slug, slug, name);
  }
  assert.equal(bankLogoForName('Unknown issuer'), undefined);
});
