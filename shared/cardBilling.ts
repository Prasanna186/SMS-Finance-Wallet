import type { AccountRecord, TransactionRecord } from './types.ts';
import { walletDate } from './financeEngine.ts';

export interface CardStatementCycle {
  cycleKey: string;
  cycleTitle: string;
  rangeLabel: string;
  chargesPaise: number;
  settledPaise: number;
  netBilledPaise: number;
  txCount: number;
  status: 'Current' | 'Settled' | 'Billed';
}

const MONTH_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function getClosingYearMonth(year: number, month: number, day: number, statementDay: number): {
  closingYear: number;
  closingMonth: number;
} {
  const closingDay = Math.min(statementDay, new Date(Date.UTC(year, month, 0)).getUTCDate());
  if (day > closingDay) {
    return month === 12
      ? { closingYear: year + 1, closingMonth: 1 }
      : { closingYear: year, closingMonth: month + 1 };
  }
  return { closingYear: year, closingMonth: month };
}

/** Estimate remaining charges by applying recorded credits to the oldest debt first.
 * Opening debt predates the tracked cycles. A credit balance carries forward. */
export function cardBilling(
  card: Pick<AccountRecord, 'id' | 'statementDay' | 'openingBalancePaise'>,
  transactions: TransactionRecord[],
  today = walletDate()
) {
  const day = Math.min(31, Math.max(1, card.statementDay ?? 15));
  const cycles = new Map<string, CardStatementCycle>();
  let balance = card.openingBalancePaise ?? 0;
  for (const tx of transactions) {
    if (tx.date > today || (tx.accountId !== card.id && tx.toAccountId !== card.id)) continue;
    let delta = 0;
    if (tx.type === 'TRANSFER' || tx.type === 'CREDIT_CARD_PAYMENT') {
      if (tx.toAccountId === tx.accountId || !tx.toAccountId) continue;
      delta = tx.toAccountId === card.id ? tx.amountPaise : -tx.amountPaise;
    } else if (tx.accountId === card.id) {
      delta = tx.type === 'EXPENSE' ? -tx.amountPaise : tx.amountPaise;
    }
    if (!delta) continue;
    balance += delta;
    if (delta > 0) continue;
    const [year, month, date] = tx.date.split('-').map(Number);
    const {closingYear:y, closingMonth:m} = getClosingYearMonth(year,month,date,day);
    const key = y + '-' + String(m).padStart(2,'0');
    const endDay = Math.min(day, new Date(Date.UTC(y,m,0)).getUTCDate());
    const previousEndDay = Math.min(day, new Date(Date.UTC(y,m-1,0)).getUTCDate());
    const start = new Date(Date.UTC(y,m-2,previousEndDay+1));
    const end = key + '-' + String(endDay).padStart(2,'0');
    const cycle: CardStatementCycle = cycles.get(key) ?? {
      cycleKey:key, cycleTitle:MONTH_SHORT[m-1]+' '+y,
      rangeLabel:start.getUTCDate()+' '+MONTH_SHORT[start.getUTCMonth()]+' – '+endDay+' '+MONTH_SHORT[m-1],
      chargesPaise:0, settledPaise:0, netBilledPaise:0, txCount:0,
      status:end >= today ? 'Current' : 'Billed',
    };
    cycle.chargesPaise -= delta;
    cycle.txCount++;
    cycles.set(key,cycle);
  }
  const history = [...cycles.values()].sort((a,b)=>b.cycleKey.localeCompare(a.cycleKey));
  let remaining = Math.max(0,-balance);
  let unbilled = 0;
  for (const cycle of history) {
    cycle.netBilledPaise = Math.min(remaining,cycle.chargesPaise);
    cycle.settledPaise = cycle.chargesPaise - cycle.netBilledPaise;
    remaining -= cycle.netBilledPaise;
    if (cycle.status === 'Current') unbilled += cycle.netBilledPaise;
    else if (!cycle.netBilledPaise) cycle.status = 'Settled';
  }
  return {history, unbilled, billed:Math.max(0,-balance)-unbilled};
}
