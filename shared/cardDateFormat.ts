const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

export function formatCardBillingDate(date: string): string {
  const [, month, day] = date.split('-').map(Number);
  if (!month || month > 12 || !day || day > 31) return '';
  const suffix = day >= 11 && day <= 13 ? 'th' : ({ 1: 'st', 2: 'nd', 3: 'rd' } as Record<number, string>)[day % 10] ?? 'th';
  return `${day}${suffix} ${MONTH_NAMES[month - 1]}`;
}
