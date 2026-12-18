export const FOREIGN_CURRENCIES = ['USD', 'EUR', 'GBP', 'AED', 'SGD', 'AUD', 'CAD'] as const;
export type ForeignCurrency = typeof FOREIGN_CURRENCIES[number];

export const FOREIGN_CURRENCY_NAMES: Record<ForeignCurrency, string> = {
  USD: 'US Dollar', EUR: 'Euro', GBP: 'British Pound', AED: 'UAE Dirham',
  SGD: 'Singapore Dollar', AUD: 'Australian Dollar', CAD: 'Canadian Dollar',
};

export function searchForeignCurrencies(query: string): ForeignCurrency[] {
  const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  return FOREIGN_CURRENCIES.filter(code => terms.every(term =>
    `${code} ${FOREIGN_CURRENCY_NAMES[code]}`.toLowerCase().includes(term)));
}

/** Convert a two-decimal foreign amount using a user-supplied INR rate, rounded to paise. */
export function foreignToPaise(amount: string, rate: string): number | null {
  const a = /^(\d{1,10})(?:\.(\d{1,2}))?$/.exec(amount.trim());
  const r = /^(\d{1,6})(?:\.(\d{1,6}))?$/.exec(rate.trim());
  if (!a || !r) return null;
  const minor = BigInt(a[1]) * 100n + BigInt((a[2] ?? '').padEnd(2, '0'));
  const scaledRate = BigInt(r[1]) * 1000000n + BigInt((r[2] ?? '').padEnd(6, '0'));
  const result = (minor * scaledRate + 500000n) / 1000000n;
  if (result <= 0n || result > BigInt(Number.MAX_SAFE_INTEGER)) return null;
  return Number(result);
}
