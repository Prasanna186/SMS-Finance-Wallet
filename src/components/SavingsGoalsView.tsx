import { useState, type FormEvent } from 'react';
import { Target, Plus, ChevronDown, CircleCheckBig, ArrowLeft } from 'lucide-react';
import type { AccountRecord, SavingsGoalContribution, SavingsGoalRecord } from '../../shared/types.ts';
import { walletDate } from '../../shared/financeEngine.ts';
import { goalPlan } from '../../shared/savings.ts';
import { api } from '../lib/api';
import { formatInrFromPaise, formatShortDate } from '../lib/format';
import { GoalCreateSheet } from './GoalCreateSheet';
import { GoalFundsSheet } from './GoalFundsSheet';
import { goalVisualFor } from '../lib/goalVisuals';
import { SwipeRow } from './MobileControls';
type Props = {
  goals:SavingsGoalRecord[]; accounts:AccountRecord[]; hideBalances:boolean;
  dateFormat:'DD/MM/YYYY'|'YYYY-MM-DD'; onRefresh:()=>Promise<void>;
};
type Panel = {kind:'create'} | {kind:'deposit'|'delete'|'edit';goal:SavingsGoalRecord};

function LegacyFundingDebit({ entry, accounts, busy, onRecord }: {
  entry: SavingsGoalContribution; accounts: AccountRecord[]; busy: boolean; onRecord: (accountId:string)=>Promise<void>;
}) {
  const sources = accounts.filter(a => !a.archived && a.type !== 'CREDIT_CARD');
  const [open,setOpen] = useState(false);
  const [account,setAccount] = useState(sources.some(a => a.id === entry.accountId) ? entry.accountId : '');
  return open ? <div className="mt-2 space-y-1 text-xs">
    <label className="block">Debit account
      <select className="fw-input mt-1 w-full p-1" value={account} onChange={e=>setAccount(e.target.value)}>
        <option value="">Select account</option>
        {sources.map(a=><option key={a.id} value={a.id}>{a.name}</option>)}
      </select>
    </label>
    <div className="flex gap-2">
      <button type="button" disabled={busy || !account} className="text-[var(--fw-secondary)] underline disabled:opacity-50"
        onClick={async()=>{
          if (!window.confirm('Record this debit only if it has not already been entered in Transactions. This reduces the selected wallet balance. Continue?')) return;
          try { await onRecord(account); setOpen(false); } catch { /* Error is shown by the goal view. */ }
        }}>Confirm debit</button>
      <button type="button" onClick={()=>setOpen(false)}>Cancel</button>
    </div>
  </div> : <button type="button" disabled={busy} onClick={()=>setOpen(true)}
    className="mt-1 text-xs text-[var(--fw-secondary)] underline">Record debit</button>;
}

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
    const { goal } = await api.createGoal(payload);
    setPanel(null); setShowCompleted(goal.savedAmountPaise >= goal.targetAmountPaise); setMessage('Goal created.');
    window.scrollTo(0, 0);
    await onRefresh();
  }
  async function addFunds(goal: SavingsGoalRecord, payload: Parameters<typeof api.contributeGoal>[1]) {
    const result = await api.contributeGoal(goal.id, payload);
    const achieved = result.goal.savedAmountPaise >= result.goal.targetAmountPaise;
    setPanel(null); setShowCompleted(achieved);
    setMessage(achieved ? 'Goal achieved!' : 'Funds recorded.');
    await onRefresh();
  }
  async function updateGoal(goal: SavingsGoalRecord, payload: Parameters<typeof api.createGoal>[0]) {
    const { goal: updated } = await api.updateGoal(goal.id, payload);
    setPanel(null); setShowCompleted(updated.savedAmountPaise >= updated.targetAmountPaise); setMessage('Goal updated.');
    await onRefresh();
  }
  async function undoFunds(goalId: string, contributionId: string) {
    if (busy || !window.confirm('Undo this funding entry and restore the wallet account balance?')) return;
    setBusy(true); setError(''); setMessage('');
    try {
      await api.undoGoalFunding(goalId, contributionId);
      setShowCompleted(false); setMessage('Funding undone. Account balance restored.');
      await onRefresh();
    } catch (err) { setError(err instanceof Error ? err.message : 'Unable to undo funding.'); }
    finally { setBusy(false); }
  }
  async function linkFunds(goalId:string, contributionId:string, accountId:string) {
    setBusy(true); setError(''); setMessage('');
    try {
      await api.linkLegacyGoalFunding(goalId, contributionId, accountId);
      setMessage('Debit recorded. Account balance updated.');
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to record debit.');
      throw err;
    } finally { setBusy(false); }
  }
  async function submit(e:FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!panel || panel.kind!=='delete' || busy) return;
    setError(''); setBusy(true);
    try {
      await api.deleteGoal(panel.goal.id);
      setMessage('Goal removed.');
      setPanel(null); setShowCompleted(false); window.scrollTo(0,0);
      await onRefresh();
    } catch(err) { setError(err instanceof Error ? err.message : 'Unable to save changes.'); }
    finally { setBusy(false); }
  }
  return <div className="space-y-4">
    <div className="flex items-center justify-between gap-2">
      <div className="flex items-center gap-2">
        {showCompleted && <button type="button" aria-label="Back to goals" title="Back to goals"
          onClick={()=>setShowCompleted(false)}
          className="grid size-8 place-items-center rounded-full border border-[var(--fw-border)] text-[var(--fw-secondary)] hover:bg-[var(--fw-secondary-soft)]"><ArrowLeft size={17}/></button>}
        <h1 className="text-xl font-semibold">{showCompleted?'Completed goals':'Goals'}</h1>
      </div>
      {!showCompleted && <div className="flex items-center gap-2">
        <button type="button" aria-label="Add goal" title="Add goal" onClick={()=>open({kind:'create'})}
          className="grid size-9 place-items-center rounded-full border border-[var(--fw-border)] text-[var(--fw-secondary)] hover:bg-[var(--fw-secondary-soft)]"><Plus size={18}/></button>
        <button type="button" aria-label="Completed goals" title="Completed goals" aria-pressed={showCompleted}
          onClick={()=>setShowCompleted(value=>!value)}
          className={'grid size-9 place-items-center rounded-full border border-[var(--fw-border)] text-[var(--fw-secondary)] hover:bg-[var(--fw-secondary-soft)] '+(showCompleted?'bg-[var(--fw-secondary-soft)]':'')}><CircleCheckBig size={18}/></button>
      </div>}
    </div>
    {message && <p role="status" className="text-sm text-emerald-700 dark:text-emerald-300">{message}</p>}
    {error && !panel && <p role="alert" className="text-sm text-red-600">{error}</p>}
    {!visible.length && <div className="fw-card p-6 text-center">
      <Target className="mx-auto mb-3 text-blue-500" size={32}/>
      <h2 className="font-semibold">{showCompleted?'No completed goals yet':!goals.length?'What are you saving for?':'No active goals yet'}</h2>
      {!goals.length && !showCompleted && <p className="mt-2 text-sm">Tap + to set a goal and see how much to save each month.</p>}
    </div>}
    <div className="grid items-start gap-3 md:grid-cols-2">
      {visible.map(g=>{
        const p=goalPlan(g.targetAmountPaise,g.savedAmountPaise,g.targetDate,today);
        const { Icon } = goalVisualFor(g.name, g.goalType, true);
        const opening=g.savedAmountPaise-g.contributions.reduce((s,c)=>s+c.amountPaise,0);
        const timing=!p.remaining?'Completed':p.days<0?Math.abs(p.days)+' days overdue':p.days===0?'Due today':p.days+' days left';
        return <div key={g.id} className="mx-auto w-[calc(100%-1rem)] max-w-sm overflow-hidden rounded-2xl border border-[var(--fw-border)] shadow-[6px_2px_12px_-5px_color-mix(in_srgb,var(--fw-secondary)_55%,transparent)]">
          <SwipeRow compact reverseActions label={g.name + ' goal'} disabled={busy} edit={()=>open({kind:'edit',goal:g})} remove={()=>open({kind:'delete',goal:g})}>
          <article className="min-w-0 space-y-3 p-3">
          <div className="flex items-center gap-3">
            <span className="rounded-xl bg-[var(--fw-secondary-soft)] p-2.5 text-[var(--fw-secondary)]"><Icon size={19}/></span>
            <div className="min-w-0 flex-1"><h2 className="break-words font-semibold">{g.name}</h2>
              <p className="text-xs text-[var(--fw-text-muted)]" title="Created date – target date">
                {date(g.createdAt)} – {date(g.targetDate)}
              </p></div>
            {!p.remaining && <span className="shrink-0 -rotate-12 rounded border-2 border-double border-emerald-600 px-1.5 py-0.5 text-[10px] font-extrabold tracking-wide text-emerald-700 dark:border-emerald-400 dark:text-emerald-400">
              ACHIEVED
            </span>}
            {p.remaining>0 && <button type="button" aria-label={'Add funds to ' + g.name} title="Add funds"
              className="grid size-8 shrink-0 place-items-center rounded-full border border-[var(--fw-border)] bg-[var(--fw-secondary-soft)] text-[var(--fw-secondary)] hover:brightness-95"
              onClick={()=>open({kind:'deposit',goal:g})}><Plus size={16}/></button>}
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
          <details className="group border-t border-slate-400/20 pt-1 text-sm">
            <summary className="flex cursor-pointer list-none items-center justify-center gap-1.5 py-0.5 text-xs [&::-webkit-details-marker]:hidden">
              <span>History ({g.contributions.length})</span>
              <span aria-hidden="true" className="flex size-5 flex-col items-center justify-center rounded-full border border-[var(--fw-border)] text-[var(--fw-secondary)] transition-transform group-open:rotate-180">
                <ChevronDown size={11} className="-mb-1.5"/><ChevronDown size={11}/>
              </span>
            </summary>
            {g.contributions.map(c=><div className="flex justify-between gap-2 border-t border-slate-400/20 py-3" key={c.id}>
              <div className="min-w-0"><p className="break-words">{c.note||'Contribution'}</p>
                <span className="text-xs opacity-75">{date(c.date)}{c.time ? ' · ' + c.time : ''} · {c.accountId ? accounts.find(a=>a.id===c.accountId)?.name??'Former account':'Unlinked'}{c.paymentMethod ? ' · ' + c.paymentMethod : ''}</span></div>
              <div className="shrink-0 text-right"><strong>{money(c.amountPaise)}</strong>
                {c.transactionId && <button type="button" disabled={busy} onClick={()=>void undoFunds(g.id,c.id)}
                  className="block text-xs text-[var(--fw-secondary)] underline">Undo</button>}
                {!c.transactionId && <LegacyFundingDebit entry={c} accounts={accounts} busy={busy}
                  onRecord={accountId=>linkFunds(g.id,c.id,accountId)}/>}
              </div>
            </div>)}
            {opening>0 && <p className="flex justify-between py-2"><span>Earlier savings</span>{money(opening)}</p>}
            {!opening && !g.contributions.length && <p className="py-2 opacity-75">No contributions yet.</p>}
          </details>
          </article>
          </SwipeRow>
        </div>;
      })}
    </div>
    {panel?.kind==='create' && <GoalCreateSheet onClose={()=>setPanel(null)} onCreate={createGoal}/>}
    {panel?.kind==='edit' && <GoalCreateSheet goal={panel.goal} onClose={()=>setPanel(null)} onCreate={createGoal} onUpdate={payload=>updateGoal(panel.goal,payload)}/>}
    {panel?.kind==='deposit' && <GoalFundsSheet goal={panel.goal} accounts={accounts} onClose={()=>setPanel(null)} onAdd={payload=>addFunds(panel.goal,payload)}/>}
    {panel?.kind==='delete' && <div className="fixed inset-0 z-[70] flex items-end justify-center bg-slate-950/60 sm:items-center">
      <form role="dialog" aria-modal="true" aria-label="Savings goal" onSubmit={submit}
        onKeyDown={e=>{if(e.key==='Escape'&&!busy)setPanel(null);}}
        className="max-h-[92dvh] w-full max-w-md space-y-4 overflow-y-auto rounded-t-3xl bg-white p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] text-sm sm:rounded-3xl dark:bg-[#101C2E] [&_input]:mt-1 [&_select]:mt-1 [&_label]:block">
        <h2 className="break-words text-lg font-semibold">{panel.goal.name}</h2>
        <p>{panel.goal.contributions.some(c=>c.transactionId)
          ? 'Undo funded contributions before deleting this goal.'
          : 'Delete this goal and its contribution history permanently? Account balances stay unchanged.'}</p>
        {error && <p role="alert" className="text-red-500">{error}</p>}
        <div className="flex justify-end gap-2">
          <button type="button" disabled={busy} className="fw-btn-secondary min-h-11 px-4" onClick={()=>setPanel(null)}>Cancel</button>
          <button disabled={busy || panel.goal.contributions.some(c=>c.transactionId)} className="min-h-11 rounded-xl bg-red-600 px-4 font-medium text-white disabled:opacity-50">
            {busy?'Saving…':'Delete permanently'}
          </button>
        </div>
      </form>
    </div>}
  </div>;
}
