import React, { useMemo, useState } from 'react';
import { netWorthHistory } from '../../shared/netWorthHistory.ts';
import type { AccountRecord, TransactionRecord } from '../../shared/types.ts';
import { formatInrFromPaise } from '../lib/format.ts';

function monthLabel(month: string, long = false) {
  return new Date(month + '-01T12:00:00Z').toLocaleDateString('en-IN', {
    month: long ? 'long' : 'short', year: 'numeric', timeZone: 'UTC',
  });
}

export function NetWorthHistory({ accounts, transactions, today, hidden }: {
  accounts: AccountRecord[]; transactions: TransactionRecord[]; today: string; hidden: boolean;
}) {
  const [months, setMonths] = useState(6);
  const [selectedMonth, setSelectedMonth] = useState<string | null>(null);
  const points = useMemo(() => netWorthHistory(accounts, transactions, today, months), [accounts, transactions, today, months]);
  const selected = points.find(p => p.month === selectedMonth) ?? points.at(-1);
  const values = points.map(p => p.netWorthPaise);
  const low = Math.min(...values, 0);
  const high = Math.max(...values, 0);
  const span = Math.max(1, high - low);
  const coords = points.map((p, i) => ({
    x: points.length === 1 ? 150 : 8 + i * 284 / (points.length - 1),
    y: 106 - (p.netWorthPaise - low) / span * 94,
  }));
  const money = (amount: number) => formatInrFromPaise(amount, hidden);
  const selectedIndex = selected ? points.indexOf(selected) : -1;
  const previous = selectedIndex > 0 ? points[selectedIndex - 1] : undefined;
  return (
    <section className="fw-card space-y-4 p-4 sm:p-5" aria-label="Net worth history">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-display text-base font-semibold">Net Worth History</h2>
          <p className="text-xs text-[var(--fw-text-muted)]">Estimated monthly balances from recorded activity.</p>
        </div>
        <div className="flex gap-1 rounded-lg bg-slate-400/10 p-1">
          {[3, 6, 12].map(n => <button key={n} type="button" aria-pressed={months === n}
            onClick={() => { setMonths(n); setSelectedMonth(null); }}
            className={'rounded-md px-2.5 py-1 text-xs ' + (months === n ? 'bg-blue-500/20 font-semibold' : '')}>{n}M</button>)}
        </div>
      </div>
      {!selected ? <p className="text-sm text-[var(--fw-text-muted)]">Include an account in totals to see net worth history.</p> : <>
        <div>
          <p className="text-xs text-[var(--fw-text-muted)]">{monthLabel(selected.month, true)} · as of {selected.asOf}</p>
          <p className="font-mono-num text-2xl font-bold">{money(selected.netWorthPaise)}</p>
          {previous && !hidden && <p className="text-xs text-[var(--fw-text-muted)]">
            {selected.netWorthPaise >= previous.netWorthPaise ? '+' : ''}{money(selected.netWorthPaise - previous.netWorthPaise)} from previous month
          </p>}
        </div>
        {hidden ? <p className="text-xs text-[var(--fw-text-muted)]">Chart hidden while balances are private.</p> : (
          <svg viewBox="0 0 300 120" className="h-36 w-full" preserveAspectRatio="none" role="img" aria-label="Monthly net worth trend">
            <line x1="8" x2="292" y1="106" y2="106" stroke="currentColor" opacity=".15" />
            {coords.length > 1 && <polyline points={coords.map(p => p.x + ',' + p.y).join(' ')}
              fill="none" stroke="var(--fw-secondary)" strokeWidth="2.5" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />}
            {coords.map((p, i) => <circle key={points[i].month} cx={p.x} cy={p.y} r={i === selectedIndex ? 4 : 2.5} fill="var(--fw-secondary)" />)}
          </svg>
        )}
        <label className="flex items-center gap-2 text-xs text-[var(--fw-text-muted)]">
          View month
          <select className="fw-input px-2 py-1.5" value={selected.month} onChange={e => setSelectedMonth(e.target.value)}>
            {points.map(p => <option key={p.month} value={p.month}>{monthLabel(p.month)}</option>)}
          </select>
        </label>
        <div className="grid grid-cols-2 gap-3 border-t border-slate-400/20 pt-3">
          <div><p className="text-xs text-[var(--fw-text-muted)]">Tracked assets</p><p className="font-mono-num font-semibold">{money(selected.assetsPaise)}</p></div>
          <div><p className="text-xs text-[var(--fw-text-muted)]">Card debt</p><p className="font-mono-num font-semibold">{money(selected.cardDebtPaise)}</p></div>
        </div>
      </>}
      <p className="text-[11px] text-[var(--fw-text-muted)]">
        Estimates use currently included, unarchived accounts, opening balances and recorded transactions through each date. Changes to account settings can affect earlier estimates.
      </p>
    </section>
  );
}
