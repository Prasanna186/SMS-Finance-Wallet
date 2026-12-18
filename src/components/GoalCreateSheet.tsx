import { useEffect, useRef, useState } from 'react';
import { Check, ChevronDown, X } from 'lucide-react';
import type { SavingsGoalRecord } from '../../shared/types';
import { walletDate } from '../../shared/financeEngine';
import { goalError } from '../../shared/savings';
import { formatGoalAmountInput, parseGoalAmount } from '../../shared/goalAmount';
import { api } from '../lib/api';
import { SwipeToSave } from './SwipeToSave';
import { goalKinds, goalVisualFor, suggestGoalVisual } from '../lib/goalVisuals';

export function GoalCreateSheet({ onClose, onCreate, goal, onUpdate }: {
  onClose: () => void; onCreate: (payload: Parameters<typeof api.createGoal>[0]) => Promise<void>;
  goal?: SavingsGoalRecord; onUpdate?: (payload: Parameters<typeof api.createGoal>[0]) => Promise<void>;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const form = useRef<HTMLFormElement>(null);
  const iconTrigger = useRef<HTMLButtonElement>(null);
  const [name, setName] = useState(goal?.name ?? '');
  const [kind, setKind] = useState<SavingsGoalRecord['goalType']>(goal?.goalType ?? 'GENERAL');
  const [manualKind, setManualKind] = useState(!!goal);
  const [iconsOpen, setIconsOpen] = useState(false);
  const [target, setTarget] = useState(goal ? formatGoalAmountInput(String(goal.targetAmountPaise / 100)) ?? '' : '');
  const [saved, setSaved] = useState('');
  const [date, setDate] = useState(goal?.targetDate ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const today = walletDate();
  const { Icon, label: iconLabel } = goalVisualFor(name, kind);

  useEffect(() => {
    const element = dialog.current;
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    element?.showModal();
    return () => { if (element?.open) element.close(); previous?.focus(); };
  }, []);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const targetInr = parseGoalAmount(target), savedInr = parseGoalAmount(saved);
    const invalid = goalError(name, Math.round(targetInr * 100), goal?.savedAmountPaise ?? Math.round(savedInr * 100), date,
      goal && date === goal.targetDate && date < today ? date : today);
    if (invalid) { setError(invalid); return; }
    setError(''); setBusy(true);
    try {
      const payload = { name: name.trim(), goalType: kind, targetAmountInr: targetInr,
        savedAmountInr: goal ? goal.savedAmountPaise / 100 : savedInr, targetDate: date };
      if (goal && onUpdate) await onUpdate(payload); else await onCreate(payload);
    }
    catch (err) { setError(err instanceof Error ? err.message : 'Unable to create goal.'); }
    finally { setBusy(false); }
  }
  function updateAmount(value: string, setter: (value: string) => void) {
    const formatted = formatGoalAmountInput(value);
    if (formatted !== null) setter(formatted);
  }
  return <dialog ref={dialog} className="transaction-sheet transaction-form-sheet" aria-labelledby="goal-create-title"
    onCancel={event => { event.preventDefault(); if (!busy) onClose(); }}>
    <div className="transaction-form-content">
      <div className="transaction-sheet-header">
        <h2 id="goal-create-title" className="text-lg font-semibold">{goal ? 'Edit goal' : 'Add goal'}</h2>
        <button type="button" className="sheet-close" aria-label="Cancel goal" disabled={busy} onClick={onClose}><X size={20}/></button>
      </div>
      <form ref={form} onSubmit={submit} className="space-y-4">
        <div className="flex items-end gap-2">
          <label className="min-w-0 flex-1 text-xs font-medium">Goal name
            <input autoFocus required maxLength={120} value={name} onChange={e => {
              const next = e.target.value;
              setName(next);
              if (!manualKind) setKind(suggestGoalVisual(next)?.kind ?? 'GENERAL');
            }}
              placeholder="e.g. Emergency fund" className="fw-input mt-1 block min-h-11 w-full px-3 text-sm"/>
          </label>
          <div className="relative">
            <button ref={iconTrigger} type="button" aria-label={'Select goal icon, current: ' + iconLabel}
              aria-expanded={iconsOpen} onClick={() => setIconsOpen(open => !open)}
              className="fw-input flex min-h-11 items-center gap-1 px-2 text-[var(--fw-secondary)]">
              <Icon size={21}/><ChevronDown size={14}/>
            </button>
          </div>
        </div>
        {iconsOpen && <div className="grid grid-cols-2 gap-1.5 rounded-xl border border-[var(--fw-border)] p-2">
          {(Object.keys(goalKinds) as SavingsGoalRecord['goalType'][]).map(key => {
            const { label, Icon: ItemIcon } = goalVisualFor(name, key);
            return (
            <button key={key} type="button" aria-pressed={kind === key} onClick={() => {
              setKind(key); setManualKind(true); setIconsOpen(false); iconTrigger.current?.focus();
            }} className={'flex min-h-10 items-center gap-2 rounded-lg px-2 text-left text-xs ' + (kind === key ? 'bg-[var(--fw-secondary-soft)] text-[var(--fw-secondary)]' : 'hover:bg-[var(--fw-surface-subtle)]')}>
              <ItemIcon size={17} className="shrink-0"/><span className="flex-1">{label}</span>{kind === key && <Check size={14}/>}
            </button>);
          })}
        </div>}
        <div className="grid grid-cols-2 gap-3">
          <label className="min-w-0 text-xs font-medium">Target amount (₹)
            <input required inputMode="decimal" value={target} onChange={e => updateAmount(e.target.value, setTarget)}
              placeholder="0.00" className="fw-input mt-1 block min-h-11 w-full px-2 text-sm"/>
          </label>
          {!goal && <label className="min-w-0 text-xs font-medium">Saved amount (₹)
            <input inputMode="decimal" value={saved} onChange={e => updateAmount(e.target.value, setSaved)}
              placeholder="0.00" className="fw-input mt-1 block min-h-11 w-full px-2 text-sm"/>
          </label>}
        </div>
        <label className="block text-xs font-medium">Target date
          <input type="date" required min={goal && goal.targetDate < today ? goal.targetDate : today} value={date} onChange={e => setDate(e.target.value)}
            onClick={e => { try { e.currentTarget.showPicker?.(); } catch { /* Native date input remains available. */ } }}
            className="fw-input mt-1 block min-h-11 w-full px-3 text-sm"/>
        </label>
        {error && <p role="alert" className="text-sm text-red-600 dark:text-red-400">{error}</p>}
        <div className="transaction-sheet-footer transaction-swipe-footer">
          <SwipeToSave disabled={busy} label={goal ? 'Swipe right to save changes' : 'Swipe right to add goal'} actionLabel={goal ? 'Save changes' : 'Add goal'} onComplete={() => form.current?.requestSubmit()}/>
        </div>
      </form>
    </div>
  </dialog>;
}
