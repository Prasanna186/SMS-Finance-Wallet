export function parseStatementBalance(input: string): number | null {
  const match = /^(-?)(\d+)(?:\.(\d{1,2}))?$/.exec(input.trim());
  if (!match) return null;
  const paise = Number(match[2]) * 100 + Number((match[3] ?? '').padEnd(2, '0'));
  if (!Number.isSafeInteger(paise)) return null;
  return match[1] ? -paise : paise;
}

export function reconciliationDifference(currentPaise: number, statementPaise: number): number | null {
  if (!Number.isSafeInteger(currentPaise) || !Number.isSafeInteger(statementPaise)) return null;
  const difference = statementPaise - currentPaise;
  return Number.isSafeInteger(difference) ? difference : null;
}
