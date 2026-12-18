export function isTransactionTime(value: unknown): boolean {
  return value === undefined || value === null || value === '' ||
    (typeof value === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(value));
}

export function validTransactionTime(value: unknown): string | undefined {
  if (value === undefined || value === null || value === '') return undefined;
  if (typeof value !== 'string' || !isTransactionTime(value)) {
    throw new Error('Enter a valid time in HH:mm format.');
  }
  return value;
}
