import type { RecurrenceFrequency, RecurringPaymentRecord, TransactionRecord } from './types.ts';

export function nextRecurringDate(date:string, frequency:RecurrenceFrequency):string {
  const d = new Date(date+'T12:00:00Z');
  if (!Number.isFinite(d.getTime()) || d.toISOString().slice(0,10)!==date) throw new Error('Invalid due date.');
  if (frequency==='DAILY' || frequency==='WEEKLY') {
    d.setUTCDate(d.getUTCDate()+(frequency==='DAILY'?1:7));
  } else {
    const months = {MONTHLY:1,QUARTERLY:3,HALF_YEARLY:6,YEARLY:12}[frequency];
    const day=d.getUTCDate();
    d.setUTCDate(1);
    d.setUTCMonth(d.getUTCMonth()+months);
    const end=new Date(Date.UTC(d.getUTCFullYear(),d.getUTCMonth()+1,0)).getUTCDate();
    d.setUTCDate(Math.min(day,end));
  }
  return d.toISOString().slice(0,10);
}

export function recurringSummary(records:RecurringPaymentRecord[], today:string) {
  const days=(date:string)=>Math.round((Date.parse(date)-Date.parse(today))/86400000);
  const active=records.filter(r=>r.active);
  const factors:Record<RecurrenceFrequency,number>={DAILY:365,WEEKLY:52,MONTHLY:12,QUARTERLY:4,HALF_YEARLY:2,YEARLY:1};
  const annual=active.reduce((sum,r)=>sum+r.amountPaise*factors[r.frequency],0);
  return {annual,monthly:Math.round(annual/12),upcoming:active.filter(r=>days(r.nextDueDate)<=7)
    .sort((a,b)=>a.nextDueDate.localeCompare(b.nextDueDate)),days};
}

export function recurringHistory(record:RecurringPaymentRecord, transactions:TransactionRecord[]) {
  return transactions.filter(t=>t.source==='RECURRING' && t.notes==='Recurring schedule: '+record.id)
    .sort((a,b)=>b.date.localeCompare(a.date)||b.createdAt.localeCompare(a.createdAt));
}
