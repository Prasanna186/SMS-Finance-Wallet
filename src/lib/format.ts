export function formatInrFromPaise(
  paise: number,
  hideBalances = false,
  showPlus = false
): string {
  if (hideBalances) return '₹•••••';
  const rupees = paise / 100;
  const sign = rupees < 0 ? '-' : showPlus && rupees > 0 ? '+' : '';
  const hasFraction = Math.abs(paise) % 100 !== 0;
  const formatted = Math.abs(rupees).toLocaleString('en-IN', {
    minimumFractionDigits: hasFraction ? 2 : 0,
    maximumFractionDigits: 2,
  });
  return `${sign}₹${formatted}`;
}

export function formatShortDate(isoDate: string, dateFormat: 'DD/MM/YYYY' | 'YYYY-MM-DD' = 'DD/MM/YYYY'): string {
  if (!isoDate) return '';
  if (dateFormat === 'YYYY-MM-DD') return isoDate.slice(0, 10);
  const parts = isoDate.slice(0, 10).split('-');
  if (parts.length !== 3) return isoDate;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

export function formatTransactionTime(date: string, createdAt: string, timezone?: string, time?: string): string | null {
  if (time && /^([01]\d|2[0-3]):[0-5]\d$/.test(time)) {
    return new Intl.DateTimeFormat('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true, timeZone: 'UTC' })
      .format(new Date('2000-01-01T' + time + ':00Z'));
  }
  const timestamp = date.includes('T') ? date : createdAt;
  if (!timestamp?.includes('T')) return null;
  const instant = new Date(timestamp);
  if (Number.isNaN(instant.getTime())) return null;
  try {
    return new Intl.DateTimeFormat('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true, timeZone: timezone }).format(instant);
  } catch {
    return new Intl.DateTimeFormat('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true }).format(instant);
  }
}

export function formatCompactInr(paise: number): string {
  const abs = Math.abs(paise / 100);
  const sign = paise < 0 ? '-' : '';
  if (abs >= 10000000) return `${sign}₹${(abs / 10000000).toFixed(2)}Cr`;
  if (abs >= 100000) return `${sign}₹${(abs / 100000).toFixed(1)}L`;
  if (abs >= 1000) return `${sign}₹${(abs / 1000).toFixed(1)}k`;
  return `${sign}₹${Math.round(abs)}`;
}

export function parseInrInputToNumber(raw: string): number {
  const cleaned = raw.replace(/[^0-9.]/g, '');
  if (!cleaned || cleaned === '.') return Number.NaN;
  const parsed = Number(cleaned);
  return Number.isFinite(parsed) ? parsed : Number.NaN;
}

export function formatInrLiveInput(raw: string): string {
  const stripped = raw.replace(/[^0-9.]/g, '');
  if (!stripped) return '';

  const firstDot = stripped.indexOf('.');
  let intPart = firstDot >= 0 ? stripped.slice(0, firstDot) : stripped;
  const decPart =
    firstDot >= 0 ? stripped.slice(firstDot + 1).replace(/\./g, '').slice(0, 2) : null;

  intPart = intPart.replace(/^0+(?=\d)/, '');
  if (!intPart && decPart !== null) intPart = '0';

  const formattedInt = intPart ? Number(intPart).toLocaleString('en-IN') : '';
  if (decPart !== null) {
    return `${formattedInt}.${decPart}`;
  }
  return formattedInt;
}

export function formatInrScaleSummary(rupees: number): string {
  if (!Number.isFinite(rupees) || rupees <= 0) return '';
  const annual = rupees * 12;
  const formatUnit = (val: number) => {
    if (val >= 10000000) return `₹${(val / 10000000).toFixed(2)} Cr`;
    if (val >= 100000) return `₹${(val / 100000).toFixed(2)} Lakhs`;
    return `₹${Math.round(val).toLocaleString('en-IN')}`;
  };
  const monthlyFormatted = rupees.toLocaleString('en-IN', {
    minimumFractionDigits: Math.round(rupees * 100) % 100 !== 0 ? 2 : 0,
    maximumFractionDigits: 2,
  });
  const parts = [`₹${monthlyFormatted}/mo`];
  if (rupees >= 100000) {
    parts.push(formatUnit(rupees));
  }
  parts.push(`Annual: ${formatUnit(annual)}`);
  return parts.join(' · ');
}

export function formatAccountTypeLabel(type: string): string {
  switch (type) {
    case 'BANK':
      return 'Bank';
    case 'SAVINGS':
      return 'Savings';
    case 'CASH':
      return 'Cash';
    case 'UPI':
      return 'UPI';
    case 'CREDIT_CARD':
      return 'Credit Card';
    case 'DIGITAL_WALLET':
      return 'Wallet';
    default:
      return 'Other';
  }
}

export function formatAccountOptionLabel(
  account: {
    name: string;
    institution?: string;
    type: string;
    accountMask?: string;
    currentBalancePaise?: number;
  },
  options?: { includeBalance?: boolean; hideBalances?: boolean }
): string {
  const typeLabel = formatAccountTypeLabel(account.type);
  const inst = account.institution?.trim();
  const mask = account.accountMask?.trim();
  const detailParts: string[] = [];
  if (inst && inst.toLowerCase() !== account.name.trim().toLowerCase()) {
    detailParts.push(inst);
  }
  if (mask) {
    detailParts.push(`••${mask}`);
  }
  detailParts.push(typeLabel);
  const base = `${account.name} (${detailParts.join(' · ')})`;
  if (options?.includeBalance && account.currentBalancePaise !== undefined) {
    return `${base} — ${formatInrFromPaise(account.currentBalancePaise, Boolean(options.hideBalances))}`;
  }
  return base;
}

