import { formatInrFromPaise, formatShortDate } from '../lib/format';
import type { cardUtilization } from '../../shared/cardUtilization';

interface WalletProps {
  outstanding: number;
  utilization: ReturnType<typeof cardUtilization>;
  billed?: number;
  nextDue: string | null;
  history: Array<{cycleKey:string;cycleTitle:string;status:string;netBilledPaise:number}>;
  hidden: boolean;
  dateFormat: 'DD/MM/YYYY'|'YYYY-MM-DD';
  pay: ()=>void;
  manage: ()=>void;
  adjust: ()=>void;
}

export function CardWallet({outstanding,utilization,billed,nextDue,history,hidden,dateFormat,pay,manage,adjust}:WalletProps) {
  const money=(n:number)=>formatInrFromPaise(n,hidden);
  const usageLabel = {unknown:'Set a credit limit to view usage', low:'Low usage', moderate:'Moderate usage', high:'High usage', over:'Over limit'}[utilization.level];
  const barColor = utilization.level === 'over' || utilization.level === 'high' ? 'bg-red-500'
    : utilization.level === 'moderate' ? 'bg-amber-500' : 'bg-emerald-500';
  return <section aria-label="Credit card wallet" className="fw-card space-y-5 p-4 sm:p-6">
    <div className="grid gap-3 sm:grid-cols-3">
      <div className="rounded-2xl bg-slate-100 p-3 dark:bg-slate-800"><p className="text-xs opacity-75">Outstanding</p><strong className="text-lg">{money(outstanding)}</strong></div>
      <div className="rounded-2xl bg-slate-100 p-3 dark:bg-slate-800"><p className="text-xs opacity-75">Estimated billed</p><strong className="text-lg">{billed===undefined?'Set bill date':money(billed)}</strong></div>
      <div className="rounded-2xl bg-slate-100 p-3 dark:bg-slate-800"><p className="text-xs opacity-75">Next due</p><strong className="text-lg">{nextDue?formatShortDate(nextDue,dateFormat):'Set due date'}</strong></div>
    </div>
    <div className="space-y-3 rounded-2xl border border-slate-400/25 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold">Credit utilization</h3>
        <span className="text-xs opacity-75">{hidden ? 'Hidden' : usageLabel}</span>
      </div>
      {utilization.percent !== null && !hidden && <>
        <div className="flex items-center justify-between text-sm"><strong>{utilization.percent.toFixed(1).replace(/\.0$/, '')}% used</strong></div>
        <div className="h-2 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700" role="progressbar"
          aria-label="Credit utilization" aria-valuenow={Math.min(100, utilization.percent)} aria-valuemin={0} aria-valuemax={100}
          aria-valuetext={`${utilization.percent.toFixed(1)} percent used`}>
          <div className={`h-full rounded-full ${barColor}`} style={{width:`${Math.min(100, utilization.percent)}%`}}/>
        </div>
      </>}
      <div className="grid grid-cols-2 gap-3 text-sm">
        <div><p className="text-xs opacity-75">Available credit</p><strong>{utilization.available === null ? 'Not set' : money(utilization.available)}</strong></div>
        <div><p className="text-xs opacity-75">Credit limit</p><strong>{utilization.limit === null ? 'Not set' : money(utilization.limit)}</strong></div>
      </div>
      <p className="text-xs opacity-70">Based on your recorded balance and credit limit.</p>
    </div>
    <div className="flex flex-wrap gap-2">
      <button className="fw-btn-primary min-h-11 px-4 text-sm" onClick={pay}>Record payment</button>
      <button className="fw-btn-secondary min-h-11 px-4 text-sm" onClick={adjust}>Update balance</button>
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
