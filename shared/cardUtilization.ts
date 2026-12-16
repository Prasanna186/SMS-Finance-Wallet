export function cardUtilization(balancePaise: number, limitPaise?: number) {
  const outstanding = Math.max(0, -balancePaise);
  const credit = Math.max(0, balancePaise);
  if (!limitPaise || !Number.isFinite(limitPaise) || limitPaise < 0) {
    return { outstanding, credit, limit: null, available: null, percent: null, level: 'unknown' as const };
  }
  const percent = outstanding / limitPaise * 100;
  const level = percent > 100 ? 'over' : percent >= 60 ? 'high' : percent >= 30 ? 'moderate' : 'low';
  return { outstanding, credit, limit: limitPaise, available: Math.max(0, limitPaise - outstanding + credit), percent, level };
}

/** Parse a manually entered rupee amount without rounding away extra decimals. */
export function parseCardBalanceInput(value: string, kind: 'outstanding' | 'credit'): number | null {
  const text = value.trim();
  if (!/^\d+(?:\.\d{1,2})?$/.test(text)) return null;
  const [whole, fraction = ''] = text.split('.');
  const paise = Number(whole) * 100 + Number(fraction.padEnd(2, '0'));
  if (!Number.isSafeInteger(paise)) return null;
  return kind === 'outstanding' && paise !== 0 ? -paise : paise;
}
