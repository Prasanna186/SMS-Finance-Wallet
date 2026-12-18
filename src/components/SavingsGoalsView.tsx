import { useState, type FormEvent } from 'react';
import { Target, Plus, Trash2, CircleCheckBig } from 'lucide-react';
import type { AccountRecord, SavingsGoalRecord } from '../../shared/types.ts';
import { walletDate } from '../../shared/financeEngine.ts';
import { goalPlan } from '../../shared/savings.ts';
import { api } from '../lib/api';
import { formatInrFromPaise, formatShortDate } from '../lib/format';
import { GoalCreateSheet } from './GoalCreateSheet';
import { goalVisualFor } from '../lib/goalVisuals';
type Props = {
  goals:SavingsGoalRecord[]; accounts:AccountRecord[]; hideBalances:boolean;
  dateFormat:'DD/MM/YYYY'|'YYYY-MM-DD'; onRefresh:()=>Promise<void>;
};
type Panel = {kind:'create'} | {kind:'deposit'|'delete';goal:SavingsGoalRecord};

export function SavingsGoalsView({goals,accounts,hideBalances,dateFormat,onRefresh}:Props) {
  const [panel,setPanel]=useState<Panel|null>(null);
  const [error,setError]=useState('');
  const [message,setMessage]=useState('');
  const [busy,setBusy]=useState(false);
  const [showCompleted,setShowCompleted]=useState(false);
  const today=walletDate();
  const money=(n:number)=>formatInrFromPaise(n,hideBalances);
  const date=(d:string)=>formatShortDate(d,dateFormat);
  const visible=goals.filter(g=>showCompleted === (g.savedAmountPaise>=g.targetAmountPaise))
    .sort((a,b)=>a.targetDate.localeCompare(b.targetDate));
  function open(next:Panel) {
    setMessage(''); setError(''); setPanel(next);
  }
  async function createGoal(payload: Parameters<typeof api.createGoal>[0]) {
    await api.createGoal(payload);
    setPanel(null); setShowCompleted(false); setMessage('Goal created.');
    window.scrollTo(0, 0);
    await onRefresh();
  }
  async function submit(e:FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!panel || panel.kind==='create' || busy) return;
    const form=new FormData(e.currentTarget);
    const field=(key:string)=>String(form.get(key)??'').trim();
    setError(''); setBusy(true);
    try {
      if (panel.kind==='delete') {
        await api.deleteGoal(panel.goal.id);
        setMessage('Goal removed.');
      } else {
        const result=await api.contributeGoal(panel.goal.id,{amountInr:Number(field('amount')),accountId:field('account'),note:field('note')});
        setMessage(result.goal.savedAmountPaise>=result.goal.targetAmountPaise?'Target reached!':'Contribution recorded.');
      }
      setPanel(null); setShowCompleted(false); window.scrollTo(0,0);
      await onRefresh();
    } catch(err) { setError(err instanceof Error ? err.message : 'Unable to save changes.'); }
    finally { setBusy(false); }
  }
  return <div className="space-y-4">
    <div className="flex items-center justify-between gap-2">
      <h1 className="text-xl font-semibold">Goals</h1>
      <div className="flex items-center gap-2">
        <button type="button" aria-label="Add goal" title="Add goal" onClick={()=>open({kind:'create'})}
          className="grid size-9 place-items-center rounded-full border border-[var(--fw-border)] text-[var(--fw-secondary)] hover:bg-[var(--fw-secondary-soft)]"><Plus size={18}/></button>
        <button type="button" aria-label="Completed goals" title="Completed goals" aria-pressed={showCompleted}
          onClick={()=>setShowCompleted(value=>!value)}
          className={'grid size-9 place-items-center rounded-full border border-[var(--fw-border)] text-[var(--fw-secondary)] hover:bg-[var(--fw-secondary-soft)] '+(showCompleted?'bg-[var(--fw-secondary-soft)]':'')}><CircleCheckBig size={18}/></button>
      </div>
    </div>
    {message && <p role="status" className="text-sm text-emerald-700 dark:text-emerald-300">{message}</p>}
    {showCompleted && <h2 className="text-base font-semibold">Completed goals</h2>}
    {!visible.length && <div className="fw-card p-6 text-center">
      <Target className="mx-auto mb-3 text-blue-500" size={32}/>
      <h2 className="font-semibold">{showCompleted?'No completed goals yet':!goals.length?'What are you saving for?':'No active goals yet'}</h2>
      {!goals.length && !showCompleted && <p className="mt-2 text-sm">Tap + to set a goal and see how much to save each month.</p>}
    </div>}
    <div className="grid items-start gap-4 md:grid-cols-2">
      {visible.map(g=>{
        const p=goalPlan(g.targetAmountPaise,g.savedAmountPaise,g.targetDate,today);
        const { label, Icon } = goalVisualFor(g.name, g.goalType, true);
        const opening=g.savedAmountPaise-g.contributions.reduce((s,c)=>s+c.amountPaise,0);
        const timing=!p.remaining?'Completed':p.days<0?Math.abs(p.days)+' days overdue':p.days===0?'Due today':p.days+' days left';
        return <article key={g.id} className="fw-card min-w-0 space-y-4 p-4">
          <div className="flex items-center gap-3">
            <span className="rounded-2xl bg-blue-100 p-3 text-blue-700"><Icon size={21}/></span>
            <div className="min-w-0 flex-1"><h2 className="break-words font-semibold">{g.name}</h2>
              <p className="text-xs opacity-75">{label} · {date(g.targetDate)}</p></div>
            <button aria-label={'Delete '+g.name} className="p-3 text-slate-500" onClick={()=>open({kind:'delete',goal:g})}><Trash2 size={17}/></button>
          </div>
          <div>
            <div className="mb-2 flex flex-wrap justify-between gap-1 text-sm"><span><strong>{money(g.savedAmountPaise)}</strong> of {money(g.targetAmountPaise)}</span><strong>{p.pct}%</strong></div>
            <div role="progressbar" aria-label={g.name} aria-valuenow={p.pct} className="h-2 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700">
              <div className={'h-full rounded-full '+(p.remaining?'bg-blue-500':'bg-emerald-500')} style={{width:p.pct+'%'}}/>
            </div>
            <div className="mt-2 flex flex-wrap justify-between gap-2 text-xs">
              <span className={p.remaining && p.days<0?'text-red-500':''}>{timing}</span>
              {p.remaining>0 && <span>{money(p.remaining)} left</span>}
            </div>
          </div>
          {p.remaining>0 && <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-sm">{p.days>0?money(p.monthly)+' / month':'Target outstanding'}</span>
            <button className="fw-btn-primary min-h-11 px-3 text-sm" onClick={()=>open({kind:'deposit',goal:g})}>Add savings</button>
          </div>}
          <details className="border-t border-slate-400/20 pt-2 text-sm">
            <summary className="cursor-pointer py-2">Contribution history ({g.contributions.length})</summary>
            {g.contributions.map(c=><div className="flex justify-between gap-2 border-t border-slate-400/20 py-3" key={c.id}>
              <div className="min-w-0"><p className="break-words">{c.note||'Contribution'}</p>
                <span className="text-xs opacity-75">{date(c.date)} · {c.accountId ? accounts.find(a=>a.id===c.accountId)?.name??'Former account':'Unlinked'}</span></div>
              <strong>{money(c.amountPaise)}</strong>
            </div>)}
            {opening>0 && <p className="flex justify-between py-2"><span>Earlier savings</span>{money(opening)}</p>}
            {!opening && !g.contributions.length && <p className="py-2 opacity-75">No contributions yet.</p>}
          </details>
        </article>;
      })}
    </div>
    {panel?.kind==='create' && <GoalCreateSheet onClose={()=>setPanel(null)} onCreate={createGoal}/>}
    {panel && panel.kind!=='create' && <div className="fixed inset-0 z-[70] flex items-end justify-center bg-slate-950/60 sm:items-center">
      <form role="dialog" aria-modal="true" aria-label="Savings goal" onSubmit={submit}
        onKeyDown={e=>{if(e.key==='Escape'&&!busy)setPanel(null);}}
        className="max-h-[92dvh] w-full max-w-md space-y-4 overflow-y-auto rounded-t-3xl bg-white p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] text-sm sm:rounded-3xl dark:bg-[#101C2E] [&_input]:mt-1 [&_select]:mt-1 [&_label]:block">
        <h2 className="break-words text-lg font-semibold">{panel.goal.name}</h2>
        {panel.kind==='delete'?<p>Delete this goal and its contribution history permanently? Account balances stay unchanged.</p>:<>
          <p>Record savings you have already set aside. This does not transfer money or change your account balance.</p>
          <label>Amount (INR)<input className="fw-input w-full" name="amount" type="number" step="0.01" inputMode="decimal" min="0.01" max={(panel.goal.targetAmountPaise-panel.goal.savedAmountPaise)/100} required/></label>
          <label>Source account<select className="fw-input w-full" name="account"><option value="">Unlinked</option>
            {accounts.filter(a=>!a.archived && a.type!=='CREDIT_CARD').map(a=><option key={a.id} value={a.id}>{a.name}</option>)}</select></label>
          <label>Note (optional)<input className="fw-input w-full" name="note" maxLength={200}/></label>
        </>}
        {error && <p role="alert" className="text-red-500">{error}</p>}
        <div className="flex justify-end gap-2">
          <button type="button" disabled={busy} className="fw-btn-secondary min-h-11 px-4" onClick={()=>setPanel(null)}>Cancel</button>
          <button disabled={busy} className={'min-h-11 rounded-xl px-4 font-medium text-white '+(panel.kind==='delete'?'bg-red-600':'bg-blue-600')}>
            {busy?'Saving…':panel.kind==='delete'?'Delete permanently':'Record savings'}
          </button>
        </div>
      </form>
    </div>}
  </div>;
}
