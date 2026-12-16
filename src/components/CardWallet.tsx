import type { ReactNode } from 'react';
import type { AccountRecord } from '../../shared/types';
import { formatInrFromPaise, formatShortDate } from '../lib/format';

interface WalletProps {
  cards: AccountRecord[];
  selected: AccountRecord;
  select: (id:string)=>void;
  face: ReactNode;
  outstanding: number;
  billed?: number;
  nextDue: string | null;
  history: Array<{cycleKey:string;cycleTitle:string;status:string;netBilledPaise:number}>;
  hidden: boolean;
  dateFormat: 'DD/MM/YYYY'|'YYYY-MM-DD';
  pay: ()=>void;
  manage: ()=>void;
}

export function CardWallet({cards,selected,select,face,outstanding,billed,nextDue,history,hidden,dateFormat,pay,manage}:WalletProps) {
  const index=cards.findIndex(c=>c.id===selected.id);
  const money=(n:number)=>formatInrFromPaise(n,hidden);
  return <section aria-label="Credit card wallet" className="fw-card space-y-5 p-4 sm:p-6">
    <div className="grid gap-3 sm:grid-cols-3">
      <div className="rounded-2xl bg-slate-100 p-3 dark:bg-slate-800"><p className="text-xs opacity-75">Outstanding</p><strong className="text-lg">{money(outstanding)}</strong></div>
      <div className="rounded-2xl bg-slate-100 p-3 dark:bg-slate-800"><p className="text-xs opacity-75">Estimated billed</p><strong className="text-lg">{billed===undefined?'Set bill date':money(billed)}</strong></div>
      <div className="rounded-2xl bg-slate-100 p-3 dark:bg-slate-800"><p className="text-xs opacity-75">Next due</p><strong className="text-lg">{nextDue?formatShortDate(nextDue,dateFormat):'Set due date'}</strong></div>
    </div>
    <div className="flex flex-wrap gap-2">
      <button className="fw-btn-primary min-h-11 px-4 text-sm" onClick={pay}>Record payment</button>
      <button className="fw-btn-secondary min-h-11 px-4 text-sm" onClick={manage}>Manage card</button>
    </div>
    {history.length>0 && <details><summary className="cursor-pointer py-2 text-sm font-medium">Billing history</summary>
      {history.map(c=><div key={c.cycleKey} className="flex justify-between gap-2 border-t border-slate-400/25 py-2 text-sm">
        <span>{c.cycleTitle} · {c.status}</span><strong>{money(c.netBilledPaise)}</strong>
      </div>)}
    </details>}
    <p className="text-xs opacity-70">Billing amounts are estimates. Check your issuer’s statement for the exact amount due.</p>
  </section>;
}
