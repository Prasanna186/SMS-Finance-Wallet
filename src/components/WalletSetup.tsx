import React, { useState } from 'react';
import { ArrowRight, Check, Wallet, ShieldCheck, CalendarDays, UserRound } from 'lucide-react';
import type { AccountRecord, UserProfile } from '../../shared/types';
import { api, isFirestoreSession } from '../lib/api';

const steps = [
  ['Your profile', UserRound],
  ['Monthly plan', CalendarDays],
  ['Your accounts', Wallet],
  ['Privacy & alerts', ShieldCheck],
] as const;
const kinds = { BANK: 'Bank account', CASH: 'Cash', CREDIT_CARD: 'Credit card', UPI: 'UPI-linked account' };
const input = 'fw-input mt-1.5 min-h-12 w-full px-3 text-base';
const amount = { type: 'number', min: 0, max: 999999999, step: '0.01', className: input, inputMode: 'decimal' as const };
export const setupKey = (id: string) => 'wallet:setup:v1:' + id;
export const salaryKey = (id: string) => 'wallet:salary-day:' + id;
export const walletMonth = () => new Date(Date.now() + 330 * 60000).toISOString().slice(0,7);

export function WalletSetup({user, accounts, hasBudget, hasGoal, done, update}: {
  user: UserProfile; accounts: AccountRecord[]; hasBudget: boolean; hasGoal: boolean;
  done: () => void; update: (u: UserProfile) => void;
}) {
  const [step, setStep] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [added, setAdded] = useState<AccountRecord[]>([]);
  const [kind, setKind] = useState<keyof typeof kinds>('BANK');
  const [budgetSaved, setBudgetSaved] = useState(false);
  const [goalSaved, setGoalSaved] = useState(false);
  const prefs = user.preferences;
  const [title, Icon] = steps[step];
  const key = walletMonth();
  const goalName = 'Savings · ' + key;
  const next = () => {
    setError('');
    if (step === 3) done();
    else setStep(step + 1);
    window.scrollTo(0,0);
  };
  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = event.currentTarget;
    const data = new FormData(form);
    const get = (key: string) => String(data.get(key) ?? '').trim();
    setBusy(true);
    setError('');
    try {
      if (step === 0) {
        if (get('name').length < 2) throw Error('Enter at least two characters for your name.');
        update((await api.updateMe({name:get('name'),preferences:{theme:get('theme') as typeof prefs.theme}})).user);
      } else if (step === 1) {
        const day = get('day');
        if (day) localStorage.setItem(salaryKey(user.id),day);
        else localStorage.removeItem(salaryKey(user.id));
        if (get('income')) update((await api.updateMe({preferences:{monthlyIncomeTargetPaise:Math.round(Number(get('income'))*100)}})).user);
        if (!hasBudget && !budgetSaved && get('budget')) {
          await api.saveBudget({name:'Monthly spending',monthKey:key,totalLimitInr:Number(get('budget')),carryOverUnused:false,categoryLimits:[]});
          setBudgetSaved(true);
        }
        if (!hasGoal && !goalSaved && get('goal')) {
          const [year,m] = key.split('-').map(Number);
          await api.createGoal({name:goalName,goalType:'GENERAL',targetAmountInr:Number(get('goal')),savedAmountInr:0,
            targetDate:new Date(Date.UTC(year,m,0)).toISOString().slice(0,10)});
          setGoalSaved(true);
        }
      } else if (step === 2) {
        const name = get('account');
        if (!name) throw Error('Enter an account name.');
        if ([...accounts,...added].some(a => a.name.toLowerCase() === name.toLowerCase())) throw Error('This account name already exists.');
        const balance = Number(get('balance'));
        const {account} = await api.createAccount({name,institution:kind==='CASH'?'Cash':name,type:kind,
          accountMask:get('mask') || '0000',openingBalanceInr:kind==='CREDIT_CARD' ? -balance : balance,
          includeInTotals:true});
        setAdded(prev=>[...prev,account]);
        form.reset();
        setKind('BANK');
        return;
      } else {
        update((await api.updateMe({preferences:{privacyHideBalances:data.has('hide'),notifyBudgetAlerts:data.has('alerts'),notifyUpcomingBills:data.has('bills')}})).user);
      }
      next();
    } catch (err) {
      const message = err instanceof Error ? err.message : '';
      setError(message && message.length < 140 && !message.includes('{') ? message : 'Could not finish this step. Check your connection and retry.');
    } finally { setBusy(false); }
  }
  return <main className="min-h-dvh bg-slate-50 px-4 py-6 text-slate-900 sm:py-12 dark:bg-[#08111F] dark:text-slate-100">
    <div className="mx-auto max-w-md">
      <div className="mb-4 flex items-center justify-between text-sm">
        <strong>SMS Finance Wallet</strong>
        <button disabled={busy} className="min-h-11 underline underline-offset-4" onClick={done}>Exit setup</button>
      </div>
      <div className="fw-card overflow-hidden">
        <header className="bg-gradient-to-br from-[#102442] to-[#11675f] p-6 text-white">
          <div className="mb-6 flex gap-2" aria-hidden>{steps.map(([name],i)=><span key={name} className={'h-1 flex-1 rounded '+(i<=step?'bg-emerald-300':'bg-white/25')}/>)}</div>
          <div className="flex items-center gap-3">
            <Icon size={28}/><div><p className="text-xs text-emerald-100">Step {step+1} of 4</p><h1 className="text-2xl font-semibold">{title}</h1></div>
          </div>
        </header>
        <form key={step} onSubmit={save} className="p-5 text-sm sm:p-6">
          <fieldset disabled={busy} className="grid min-w-0 gap-4">
          {step===0 && <>
            <div className="flex items-center gap-3"><img className="size-12 rounded-full object-cover" referrerPolicy="no-referrer" src={user.avatarUrl} alt=""/><div className="min-w-0"><strong>Welcome, {user.name.split(' ')[0]}</strong><p className="truncate">{user.email}</p></div></div>
            <label>Display name<input className={input} name="name" required maxLength={120} defaultValue={user.name}/></label>
            <label>Appearance<select className={input} name="theme" defaultValue={prefs.theme}><option value="system">Use device setting</option><option value="light">Light</option><option value="dark">Dark</option></select></label>
            <p>Currency · Indian rupee (₹ INR)</p>
          </>}
          {step===1 && <>
            <p>Plan this month in rupees. These targets won’t add transactions.</p>
            <label>Monthly income (₹)<input {...amount} name="income" defaultValue={prefs.monthlyIncomeTargetPaise/100 || ''}/></label>
            <label>Salary day (1–31, saved on this device)<input {...amount} min={1} max={31} step={1} name="day" defaultValue={localStorage.getItem(salaryKey(user.id)) || ''}/></label>
            {hasBudget || budgetSaved ? <p>✓ This month’s budget is already set.</p> : <label>Spending limit (₹)<input {...amount} min="0.01" name="budget"/></label>}
            {hasGoal || goalSaved ? <p>✓ This month’s savings goal is set.</p> : <label>Save by month end (₹)<input {...amount} min="0.01" name="goal"/></label>}
          </>}
          {step===2 && <>
            {[...accounts,...added.filter(a=>!accounts.some(b=>a.id===b.id))].map(a=><p key={a.id} className="flex gap-2"><Check size={18}/>{a.name}</p>)}
            <label>Account type<select className={input} value={kind} onChange={e=>setKind(e.target.value as typeof kind)}>{Object.entries(kinds).map(([id,text])=><option key={id} value={id}>{text}</option>)}</select></label>
            {kind==='UPI' && <p>Only add a linked account if its bank balance isn’t already included.</p>}
            <label>Account name<input name="account" className={input} required maxLength={60} placeholder="e.g. Everyday spending"/></label>
            {kind!=='CASH' && <label>Last four digits only<input className={input} inputMode="numeric" name="mask" required maxLength={4} pattern="[0-9]{4}"/></label>}
            <label>{kind==='CREDIT_CARD'?'Amount owed':'Opening balance'} (₹)<input {...amount} name="balance" placeholder="0"/></label>
          </>}
          {step===3 && <>
            <label><input type="checkbox" name="hide" defaultChecked={prefs.privacyHideBalances}/> Hide balances</label>
            <label><input type="checkbox" name="alerts" defaultChecked={prefs.notifyBudgetAlerts}/> Show budget alerts in the app</label>
            <label><input type="checkbox" name="bills" defaultChecked={prefs.notifyUpcomingBills}/> Show upcoming bill reminders</label>
            <p>{isFirestoreSession()?'Your wallet uses Firestore sync. Deleted items may also disappear from other devices.':'This server account does not sync to Firebase.'}</p>
            <p>On Android, enable incoming bank alerts in SMS &amp; Imports and review each transaction before saving. You can enable device reminders and biometric lock in Settings, and cloud snapshots in Profile.</p>
          </>}
          {error && <p role="alert" className="text-red-600 dark:text-red-300">{error}</p>}
          <button type="submit" className="fw-btn-primary mt-1 flex min-h-12 items-center justify-center gap-2">{busy?'Saving…':step===2?'Add account':step===3?'Finish setup':'Save and continue'}<ArrowRight size={17}/></button>
          <button type="button" className="min-h-11" onClick={next}>{step===2 && added.length?'Continue':'Skip for now'}</button>
          </fieldset>
        </form>
      </div>
      <p className="mt-4 text-center text-xs">Saved changes stay in your wallet. Reopen setup from Profile.</p>
    </div>
  </main>;
}
