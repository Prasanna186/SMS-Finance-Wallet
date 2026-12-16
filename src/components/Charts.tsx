import React, { useState } from 'react';
import { motion } from 'motion/react';
import type { ForecastPoint, ScenarioMonthPoint } from '../../shared/types.ts';
import { formatCompactInr, formatInrFromPaise } from '../lib/format.ts';

interface MonthlySeriesPoint {
  monthKey: string;
  label: string;
  incomePaise: number;
  expensePaise: number;
  savingsPaise: number;
}

export const MonthlyCashFlowChart: React.FC<{
  data: MonthlySeriesPoint[];
  hideBalances?: boolean;
}> = ({ data, hideBalances = false }) => {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const maxVal = Math.max(
    100000,
    ...data.flatMap((d) => [d.incomePaise, d.expensePaise])
  );

  const activePoint =
    hoveredIdx !== null ? data[hoveredIdx] : data[data.length - 1] ?? null;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#64748B] dark:text-[#A4B1C4]">
        <div className="flex items-center gap-5">
          <span className="inline-flex items-center gap-2">
            <span className="h-2.5 w-2.5 rounded-xs bg-[#12805C] dark:bg-[#35D399]" />
            Income
          </span>
          <span className="inline-flex items-center gap-2">
            <span className="h-2.5 w-2.5 rounded-xs bg-[#DC2626] dark:bg-[#F87171]" />
            Expenses
          </span>
        </div>
        {activePoint && (
          <div className="font-mono-num rounded-[8px] border border-[#E2E8F0] bg-[#F5F7FC] px-2.5 py-1 text-[11px] text-[#172033] dark:border-[#26364D] dark:bg-[#08111F] dark:text-[#F3F6FC]">
            {activePoint.label} · In {formatInrFromPaise(activePoint.incomePaise, hideBalances)} · Out{' '}
            {formatInrFromPaise(activePoint.expensePaise, hideBalances)} · Net{' '}
            {formatInrFromPaise(activePoint.savingsPaise, hideBalances, true)}
          </div>
        )}
      </div>

      <div className="grid grid-cols-6 gap-1 pt-1 sm:gap-3">
        {data.map((item, idx) => {
          const incRatio = Math.min(1, item.incomePaise / maxVal);
          const expRatio = Math.min(1, item.expensePaise / maxVal);
          const isFocused = hoveredIdx === idx;
          const savingsPositive = item.savingsPaise >= 0;

          return (
            <button
              key={item.monthKey}
              type="button"
              onClick={() => setHoveredIdx(idx)}
              onMouseEnter={() => setHoveredIdx(idx)}
              onMouseLeave={() => setHoveredIdx(null)}
              onFocus={() => setHoveredIdx(idx)}
              className={`group flex flex-col items-center gap-1.5 rounded-[10px] p-1 text-center transition-colors duration-150 sm:gap-2 sm:p-1.5 ${
                isFocused
                  ? 'bg-[#EEF2F9] dark:bg-[#16243A]'
                  : 'hover:bg-[#F5F7FC] dark:hover:bg-[#16243A]/60'
              }`}
            >
              <div className="relative flex h-36 w-full items-end justify-center gap-1 rounded-[10px] border border-[#E2E8F0] bg-[#F5F7FC]/75 px-1 pt-3 sm:h-44 sm:gap-1.5 sm:px-2 sm:pt-4 dark:border-[#26364D] dark:bg-[#08111F]/65">
                <div className="pointer-events-none absolute inset-x-1 top-1/2 border-t border-dashed border-[#E2E8F0] sm:inset-x-2 dark:border-[#26364D]" />
                <motion.div
                  initial={{ scaleY: 0 }}
                  animate={{ scaleY: 1 }}
                  transition={{ duration: 0.4, delay: idx * 0.04, ease: [0.16, 1, 0.3, 1] }}
                  style={{
                    height: `${Math.max(4, Math.round(incRatio * 100))}%`,
                    transformOrigin: 'bottom',
                  }}
                  className="w-2.5 rounded-t-xs bg-[#12805C] transition-opacity group-hover:opacity-90 sm:w-4 dark:bg-[#35D399]"
                />
                <motion.div
                  initial={{ scaleY: 0 }}
                  animate={{ scaleY: 1 }}
                  transition={{ duration: 0.4, delay: idx * 0.04 + 0.05, ease: [0.16, 1, 0.3, 1] }}
                  style={{
                    height: `${Math.max(4, Math.round(expRatio * 100))}%`,
                    transformOrigin: 'bottom',
                  }}
                  className="w-2.5 rounded-t-xs bg-[#DC2626] transition-opacity group-hover:opacity-90 sm:w-4 dark:bg-[#F87171]"
                />
              </div>
              <div className="min-w-0">
                <div className="text-[11px] font-medium text-[#172033] sm:text-xs dark:text-[#F3F6FC]">
                  {item.label}
                </div>
                <div
                  className={`font-mono-num text-[10px] font-medium sm:text-[11px] ${
                    savingsPositive
                      ? 'fw-text-income'
                      : 'fw-text-expense'
                  }`}
                >
                  {hideBalances ? '••••' : formatCompactInr(item.savingsPaise)}
                </div>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
};

export interface CategorySliceItem {
  categoryId: string;
  categoryName: string;
  amountPaise: number;
  sharePct: number;
  color: string;
}

export const CategoryDonutChart: React.FC<{
  items: CategorySliceItem[];
  totalExpensePaise: number;
  hideBalances?: boolean;
}> = ({ items, totalExpensePaise, hideBalances = false }) => {
  const [activeId, setActiveId] = useState<string | null>(null);
  const topItems = items.slice(0, 6);
  const activeItem = topItems.find((i) => i.categoryId === activeId) ?? null;

  const radius = 58;
  const circumference = 2 * Math.PI * radius;
  const totalSliceSum = Math.max(
    1,
    topItems.reduce((sum, i) => sum + i.amountPaise, 0)
  );

  let cumulativeOffset = 0;

  return (
    <div className="grid grid-cols-1 items-center gap-5 sm:grid-cols-12">
      <div className="relative mx-auto flex h-40 w-40 items-center justify-center sm:col-span-5">
        <svg viewBox="0 0 150 150" className="h-full w-full -rotate-90">
          <circle
            cx="75"
            cy="75"
            r={radius}
            fill="none"
            strokeWidth="16"
            className="stroke-[#EEF2F9] dark:stroke-[#16243A]"
          />
          {topItems.map((cat, idx) => {
            const fraction = cat.amountPaise / totalSliceSum;
            const dashLength = Math.max(2, fraction * circumference - 2);
            const dashOffset = -cumulativeOffset;
            cumulativeOffset += fraction * circumference;
            const isHighlighted = activeId === cat.categoryId;

            return (
              <motion.circle
                key={cat.categoryId}
                cx="75"
                cy="75"
                r={radius}
                fill="none"
                stroke={cat.color}
                strokeWidth={isHighlighted ? 20 : 16}
                strokeDasharray={`${dashLength} ${circumference}`}
                strokeDashoffset={dashOffset}
                strokeLinecap="butt"
                initial={{ opacity: 0 }}
                animate={{ opacity: activeId && !isHighlighted ? 0.45 : 1 }}
                transition={{ duration: 0.25, delay: idx * 0.04 }}
                onClick={() => setActiveId(isHighlighted ? null : cat.categoryId)}
                onMouseEnter={() => setActiveId(cat.categoryId)}
                onMouseLeave={() => setActiveId(null)}
                className="cursor-pointer transition-all"
              />
            );
          })}
        </svg>

        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center px-4 text-center">
          <span className="max-w-[92px] truncate text-[11px] font-medium text-[#64748B] dark:text-[#A4B1C4]">
            {activeItem ? activeItem.categoryName : 'Total Spend'}
          </span>
          <span className="font-mono-num mt-0.5 text-sm font-semibold text-[#172033] dark:text-[#F3F6FC]">
            {hideBalances
              ? '••••'
              : formatCompactInr(activeItem ? activeItem.amountPaise : totalExpensePaise)}
          </span>
          {activeItem && (
            <span className="font-mono-num text-[11px] font-medium text-[var(--fw-secondary)] dark:text-[var(--fw-secondary)]">
              {activeItem.sharePct}%
            </span>
          )}
        </div>
      </div>

      <div className="space-y-2.5 sm:col-span-7">
        {topItems.map((cat) => {
          const isHighlighted = activeId === cat.categoryId;
          return (
            <div
              key={cat.categoryId}
              onClick={() => setActiveId(isHighlighted ? null : cat.categoryId)}
              onMouseEnter={() => setActiveId(cat.categoryId)}
              onMouseLeave={() => setActiveId(null)}
              className={`cursor-pointer rounded-[10px] px-2.5 py-1.5 transition-colors duration-150 ${
                isHighlighted
                  ? 'bg-[#EEF2F9] dark:bg-[#16243A]'
                  : 'hover:bg-[#F5F7FC] dark:hover:bg-[#16243A]/60'
              }`}
            >
              <div className="mb-1 flex items-center justify-between text-xs">
                <span className="inline-flex items-center gap-2 font-medium text-[#172033] dark:text-[#F3F6FC]">
                  <span
                    className="h-2.5 w-2.5 shrink-0 rounded-xs"
                    style={{ backgroundColor: cat.color }}
                  />
                  <span className="truncate">{cat.categoryName}</span>
                </span>
                <span className="font-mono-num text-[#64748B] dark:text-[#A4B1C4]">
                  {formatInrFromPaise(cat.amountPaise, hideBalances)} · {cat.sharePct}%
                </span>
              </div>
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#EEF2F9] dark:bg-[#16243A]">
                <motion.div
                  initial={{ scaleX: 0 }}
                  animate={{ scaleX: 1 }}
                  transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
                  style={{
                    width: `${Math.min(100, cat.sharePct)}%`,
                    backgroundColor: cat.color,
                    transformOrigin: 'left',
                  }}
                  className="h-full rounded-full"
                />
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

export const RadialGauge: React.FC<{
  value: number;
  label: string;
  size?: number;
  tone?: 'emerald' | 'amber' | 'red';
  inverted?: boolean;
}> = ({ value, label, size = 84, tone = 'emerald', inverted = false }) => {
  const clamped = Math.max(0, Math.min(100, value));
  const strokeWidth = 8;
  const r = (size - strokeWidth) / 2;
  const circ = 2 * Math.PI * r;
  const dashOffset = circ - (clamped / 100) * circ;

  const strokeClass =
    tone === 'red'
      ? 'stroke-[#DC2626] dark:stroke-[#F87171]'
      : tone === 'amber'
        ? 'stroke-[#D97706] dark:stroke-[#FBBF24]'
        : 'stroke-[#12805C] dark:stroke-[#35D399]';

  return (
    <div
      className="relative inline-flex shrink-0 items-center justify-center"
      style={{ width: size, height: size }}
    >
      <svg width={size} height={size} className="-rotate-90">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          strokeWidth={strokeWidth}
          className={
            inverted
              ? 'stroke-white/20 dark:stroke-[#26364D]'
              : 'stroke-[#E2E8F0] dark:stroke-[#26364D]'
          }
        />
        <motion.circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeDasharray={circ}
          initial={{ strokeDashoffset: circ }}
          animate={{ strokeDashoffset: dashOffset }}
          transition={{ duration: 0.65, ease: [0.16, 1, 0.3, 1] }}
          className={strokeClass}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
        <span
          className={`font-mono-num text-base font-bold ${
            inverted ? 'text-white dark:text-[#F3F6FC]' : 'text-[#172033] dark:text-[#F3F6FC]'
          }`}
        >
          {clamped}
        </span>
        <span
          className={`text-[10px] font-medium ${
            inverted ? 'text-white/75 dark:text-[#A4B1C4]' : 'text-[#64748B] dark:text-[#A4B1C4]'
          }`}
        >
          {label}
        </span>
      </div>
    </div>
  );
};

export const ForecastLineChart: React.FC<{
  series: ForecastPoint[];
  hideBalances?: boolean;
}> = ({ series, hideBalances = false }) => {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  if (series.length < 2) {
    return (
      <div className="flex h-48 items-center justify-center text-sm text-[#64748B] dark:text-[#A4B1C4]">
        Forecast horizon is complete for this month.
      </div>
    );
  }

  const hasBaselineWithoutRecurring = series.some(
    (p) =>
      typeof p.baselineWithoutRecurringPaise === 'number' &&
      p.baselineWithoutRecurringPaise !== p.expectedPaise
  );
  const hasRecurringMarkers = series.some((p) => (p.recurringOutflowPaise ?? 0) > 0);

  const width = 640;
  const height = 228;
  const padX = 52;
  const padY = 22;
  const allVals = series.flatMap((p) => {
    const base = [p.bestCasePaise, p.expectedPaise, p.conservativePaise, 0];
    if (typeof p.baselineWithoutRecurringPaise === 'number') {
      base.push(p.baselineWithoutRecurringPaise);
    }
    return base;
  });
  const minVal = Math.min(...allVals);
  const maxVal = Math.max(...allVals);
  const span = Math.max(100000, maxVal - minVal);

  const toX = (i: number) => padX + (i / (series.length - 1)) * (width - padX * 2);
  const toY = (v: number) => height - padY - ((v - minVal) / span) * (height - padY * 2);

  const pathFor = (getter: (p: ForecastPoint) => number) =>
    series
      .map((p, i) => `${i === 0 ? 'M' : 'L'} ${toX(i).toFixed(1)} ${toY(getter(p)).toFixed(1)}`)
      .join(' ');

  const expectedPath = pathFor((p) => p.expectedPaise);
  const areaPath = `${expectedPath} L ${toX(series.length - 1).toFixed(1)} ${(height - padY).toFixed(1)} L ${toX(0).toFixed(1)} ${(height - padY).toFixed(1)} Z`;
  const baselinePath = hasBaselineWithoutRecurring
    ? pathFor((p) => p.baselineWithoutRecurringPaise ?? p.expectedPaise)
    : null;
  const zeroY = toY(0);
  const active = hoverIdx !== null ? series[hoverIdx] : null;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#64748B] dark:text-[#A4B1C4]">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-0.5 w-3.5 rounded-full bg-[var(--fw-secondary)] dark:bg-[var(--fw-secondary)]" />
            Expected (incl. Recurring)
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-0.5 w-3.5 border-t-2 border-dashed border-[#12805C] dark:border-[#35D399]" />
            Best Case
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-0.5 w-3.5 border-t-2 border-dashed border-[#D97706] dark:border-[#FBBF24]" />
            Conservative
          </span>
          {hasBaselineWithoutRecurring && (
            <span className="inline-flex items-center gap-1.5">
              <span className="h-0.5 w-3.5 border-t-2 border-dotted border-[#64748B] dark:border-[#A4B1C4]" />
              Excl. Recurring
            </span>
          )}
          {hasRecurringMarkers && (
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full border-2 border-[#D97706] bg-white dark:border-[#FBBF24] dark:bg-[#101C2E]" />
              Recurring Due
            </span>
          )}
        </div>
      </div>

      {active && (
        <div className="font-mono-num space-y-1 rounded-[10px] border border-[#E2E8F0] bg-[#F5F7FC] px-3 py-2 text-xs text-[#172033] dark:border-[#26364D] dark:bg-[#08111F] dark:text-[#F3F6FC]">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-medium">
              {active.label} ({active.date})
            </span>
            <span>
              Expected: {formatInrFromPaise(active.expectedPaise, hideBalances)} · Best:{' '}
              {formatInrFromPaise(active.bestCasePaise, hideBalances)} · Conservative:{' '}
              {formatInrFromPaise(active.conservativePaise, hideBalances)}
            </span>
          </div>
          {typeof active.baselineWithoutRecurringPaise === 'number' &&
            active.baselineWithoutRecurringPaise !== active.expectedPaise && (
              <div className="text-[11px] text-[#64748B] dark:text-[#A4B1C4]">
                Excl. recurring baseline:{' '}
                {formatInrFromPaise(active.baselineWithoutRecurringPaise, hideBalances)} (impact:{' '}
                {formatInrFromPaise(
                  active.expectedPaise - active.baselineWithoutRecurringPaise,
                  hideBalances,
                  true
                )}
                )
              </div>
            )}
          {active.recurringEvents && active.recurringEvents.length > 0 && (
            <div className="text-[11px] text-[#D97706] dark:text-[#FBBF24]">
              Scheduled bills ({active.recurringEvents.length}):{' '}
              {active.recurringEvents
                .slice(0, 4)
                .map((ev) => `${ev.name} (-${formatInrFromPaise(ev.amountPaise, hideBalances)})`)
                .join(', ')}
              {active.recurringEvents.length > 4
                ? ` +${active.recurringEvents.length - 4} more`
                : ''}
            </div>
          )}
        </div>
      )}

      <div className="w-full">
        <svg viewBox={`0 0 ${width} ${height}`} className="h-auto w-full">
          <defs>
            <linearGradient id="forecastAreaGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--fw-secondary)" stopOpacity="0.14" />
              <stop offset="100%" stopColor="var(--fw-secondary)" stopOpacity="0.01" />
            </linearGradient>
          </defs>
          <line
            x1={padX}
            y1={zeroY}
            x2={width - padX}
            y2={zeroY}
            stroke="currentColor"
            className="text-[#E2E8F0] dark:text-[#26364D]"
            strokeDasharray="4 4"
          />
          <text
            x={4}
            y={toY(maxVal) + 4}
            className="fill-[#64748B] text-[10px] font-mono-num dark:fill-[#A4B1C4]"
          >
            {hideBalances ? '••••' : formatCompactInr(maxVal)}
          </text>
          <text
            x={4}
            y={zeroY + 3}
            className="fill-[#64748B] text-[10px] font-mono-num dark:fill-[#A4B1C4]"
          >
            ₹0
          </text>
          <path d={areaPath} fill="url(#forecastAreaGrad)" />
          {baselinePath && (
            <path
              d={baselinePath}
              fill="none"
              stroke="var(--fw-text-muted)"
              strokeWidth="1.5"
              strokeDasharray="2 4"
              strokeOpacity="0.8"
            />
          )}
          <path
            d={pathFor((p) => p.bestCasePaise)}
            fill="none"
            stroke="var(--fw-accent)"
            strokeWidth="1.75"
            strokeDasharray="5 4"
          />
          <path
            d={pathFor((p) => p.conservativePaise)}
            fill="none"
            stroke="var(--fw-warning)"
            strokeWidth="1.75"
            strokeDasharray="5 4"
          />
          <motion.path
            d={expectedPath}
            fill="none"
            stroke="var(--fw-secondary)"
            strokeWidth="2.5"
            initial={{ pathLength: 0 }}
            animate={{ pathLength: 1 }}
            transition={{ duration: 0.7, ease: [0.16, 1, 0.3, 1] }}
          />
          {series.map((p, idx) => {
            const hasRecurring = (p.recurringOutflowPaise ?? 0) > 0;
            const labelStride = Math.max(1, Math.ceil(series.length / 5));
            const showLabel =
              idx === 0 || idx === series.length - 1 || idx % labelStride === 0;

            return (
              <g key={`${p.date}-${idx}`}>
                {hoverIdx === idx && (
                  <line
                    x1={toX(idx)}
                    y1={padY}
                    x2={toX(idx)}
                    y2={height - padY}
                    stroke="var(--fw-secondary)"
                    strokeOpacity="0.35"
                    strokeDasharray="3 3"
                  />
                )}
                {hasRecurring && (
                  <circle
                    cx={toX(idx)}
                    cy={toY(p.expectedPaise)}
                    r={hoverIdx === idx ? 7.5 : 5.5}
                    fill="none"
                    stroke="var(--fw-warning)"
                    strokeWidth="1.75"
                  />
                )}
                <circle
                  cx={toX(idx)}
                  cy={toY(p.expectedPaise)}
                  r={hoverIdx === idx ? 5 : 3}
                  fill="var(--fw-secondary)"
                  className="cursor-pointer transition-all"
                  onClick={() => setHoverIdx(hoverIdx === idx ? null : idx)}
                  onMouseEnter={() => setHoverIdx(idx)}
                  onMouseLeave={() => setHoverIdx(null)}
                />
                {showLabel && (
                  <text
                    x={toX(idx)}
                    y={height - 4}
                    textAnchor="middle"
                    className="fill-[#64748B] text-[10px] dark:fill-[#A4B1C4]"
                  >
                    {p.label}
                  </text>
                )}
              </g>
            );
          })}
        </svg>
      </div>
    </div>
  );
};

export const ScenarioCompareChart: React.FC<{
  trajectory: ScenarioMonthPoint[];
  hideBalances?: boolean;
}> = ({ trajectory, hideBalances = false }) => {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  if (trajectory.length < 2) return null;
  const width = 620;
  const height = 220;
  const padX = 54;
  const padY = 22;

  const vals = trajectory.flatMap((t) => [t.baselineBalancePaise, t.simulatedBalancePaise, 0]);
  const minVal = Math.min(...vals);
  const maxVal = Math.max(...vals);
  const span = Math.max(100000, maxVal - minVal);

  const toX = (i: number) => padX + (i / (trajectory.length - 1)) * (width - padX * 2);
  const toY = (v: number) => height - padY - ((v - minVal) / span) * (height - padY * 2);

  const basePath = trajectory
    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${toX(i).toFixed(1)} ${toY(p.baselineBalancePaise).toFixed(1)}`)
    .join(' ');
  const simPath = trajectory
    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${toX(i).toFixed(1)} ${toY(p.simulatedBalancePaise).toFixed(1)}`)
    .join(' ');
  const simArea = `${simPath} L ${toX(trajectory.length - 1).toFixed(1)} ${(height - padY).toFixed(1)} L ${toX(0).toFixed(1)} ${(height - padY).toFixed(1)} Z`;

  const active = hoverIdx !== null ? trajectory[hoverIdx] : null;

  return (
    <div className="space-y-2">
      {active && (
        <div className="font-mono-num flex flex-wrap items-center justify-between gap-2 rounded-[10px] border border-[#E2E8F0] bg-[#F5F7FC] px-3 py-1.5 text-xs text-[#172033] dark:border-[#26364D] dark:bg-[#08111F] dark:text-[#F3F6FC]">
          <span className="font-medium">{active.monthLabel}</span>
          <span>
            Baseline: {formatInrFromPaise(active.baselineBalancePaise, hideBalances)} · Simulated:{' '}
            {formatInrFromPaise(active.simulatedBalancePaise, hideBalances)}
          </span>
        </div>
      )}
      <div className="w-full">
        <svg viewBox={`0 0 ${width} ${height}`} className="h-auto w-full">
          <defs>
            <linearGradient id="simAreaGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--fw-secondary)" stopOpacity="0.14" />
              <stop offset="100%" stopColor="var(--fw-secondary)" stopOpacity="0.01" />
            </linearGradient>
          </defs>
          <line
            x1={padX}
            y1={toY(0)}
            x2={width - padX}
            y2={toY(0)}
            stroke="currentColor"
            className="text-[#E2E8F0] dark:text-[#26364D]"
            strokeDasharray="4 4"
          />
          <text x={4} y={toY(maxVal) + 4} className="fill-[#64748B] text-[10px] dark:fill-[#A4B1C4]">
            {hideBalances ? '••••' : formatCompactInr(maxVal)}
          </text>
          <text x={4} y={toY(minVal) + 4} className="fill-[#64748B] text-[10px] dark:fill-[#A4B1C4]">
            {hideBalances ? '••••' : formatCompactInr(minVal)}
          </text>
          <path d={simArea} fill="url(#simAreaGrad)" />
          <path d={basePath} fill="none" stroke="var(--fw-text-muted)" strokeWidth="2" strokeDasharray="5 4" />
          <motion.path
            d={simPath}
            fill="none"
            stroke="var(--fw-secondary)"
            strokeWidth="2.5"
            initial={{ pathLength: 0 }}
            animate={{ pathLength: 1 }}
            transition={{ duration: 0.65, ease: [0.16, 1, 0.3, 1] }}
          />
          {trajectory.map((t, idx) => (
            <g key={t.monthLabel}>
              <circle cx={toX(idx)} cy={toY(t.baselineBalancePaise)} r="3" fill="var(--fw-text-muted)" />
              <circle
                cx={toX(idx)}
                cy={toY(t.simulatedBalancePaise)}
                r={hoverIdx === idx ? 5.5 : 3.5}
                fill="var(--fw-secondary)"
                className="cursor-pointer transition-all"
                onMouseEnter={() => setHoverIdx(idx)}
                onMouseLeave={() => setHoverIdx(null)}
              />
              <text
                x={toX(idx)}
                y={height - 4}
                textAnchor="middle"
                className="fill-[#64748B] text-[10px] dark:fill-[#A4B1C4]"
              >
                {t.monthLabel}
              </text>
            </g>
          ))}
        </svg>
      </div>
    </div>
  );
};
