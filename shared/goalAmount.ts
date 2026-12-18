/** Format a decimal input using Indian digit grouping while retaining a trailing decimal point. */
export function formatGoalAmountInput(value: string): string | null {
  const raw = value.replace(/[,\s₹]/g, '');
  if (!/^\d{0,12}(?:\.\d{0,2})?$/.test(raw)) return null;
  const [whole, fraction] = raw.split('.');
  const grouped = whole.replace(/\B(?=(\d{2})*\d{3}(?!\d))/g, ',');
  return fraction === undefined ? grouped : (grouped || '0') + '.' + fraction;
}

export function parseGoalAmount(value: string): number {
  return Number(value.replace(/,/g, ''));
}
