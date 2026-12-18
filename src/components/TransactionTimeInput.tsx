import { useId } from 'react';

export function TransactionTimeInput({ value, onChange, compact = false }: { value: string; onChange: (time: string) => void; compact?: boolean }) {
  const id = useId();
  const [rawHour, minute = '00'] = value ? value.split(':') : ['', '00'];
  const hour24 = rawHour === '' ? null : Number(rawHour);
  const hour = hour24 === null ? '' : String(hour24 % 12 || 12);
  const period = hour24 !== null && hour24 >= 12 ? 'PM' : 'AM';
  function update(nextHour: string, nextMinute: string, nextPeriod: string) {
    if (!nextHour) { onChange(''); return; }
    const h = Number(nextHour) % 12 + (nextPeriod === 'PM' ? 12 : 0);
    onChange(String(h).padStart(2, '0') + ':' + nextMinute);
  }
  const selectClass = 'fw-input min-w-0 flex-1 ' + (compact ? 'appearance-none px-1 py-2 text-center text-xs' : 'px-2 py-2 text-sm');
  return <fieldset className="min-w-0">
    <legend className="mb-1 text-xs font-medium text-[var(--fw-text)]">Time</legend>
    <div className={'flex ' + (compact ? 'gap-1' : 'gap-2')}>
      <select id={id} aria-label="Hour" value={hour} onChange={e => update(e.target.value, minute, period)} className={selectClass}>
        <option value="">Hour</option>
        {Array.from({ length: 12 }, (_, i) => <option key={i + 1} value={i + 1}>{i + 1}</option>)}
      </select>
      <select aria-label="Minute" value={minute} onChange={e => update(hour || '12', e.target.value, period)} className={selectClass}>
        {Array.from({ length: 60 }, (_, i) => { const m = String(i).padStart(2, '0'); return <option key={m} value={m}>{m}</option>; })}
      </select>
      <select aria-label="AM or PM" value={period} onChange={e => update(hour || '12', minute, e.target.value)} className={selectClass}>
        <option>AM</option><option>PM</option>
      </select>
    </div>
  </fieldset>;
}
