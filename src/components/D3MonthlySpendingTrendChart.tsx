import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as d3 from 'd3';
import { CalendarRange, TrendingDown, TrendingUp } from 'lucide-react';
import type { AnalyticsResponse } from '../../shared/types.ts';
import { formatCompactInr, formatInrFromPaise } from '../lib/format.ts';

export type MonthlyTrendInput = AnalyticsResponse['monthlyTrends'][number];

export interface MonthlySpendingMoMPoint {
  monthKey: string;
  label: string;
  expensePaise: number;
  incomePaise: number;
  savingsPaise: number;
  momDeltaPaise: number | null;
  momDeltaPct: number | null;
  vsAvgPct: number;
}

export interface MonthlySpendingMoMSummary {
  points: MonthlySpendingMoMPoint[];
  avgExpensePaise: number;
  peakMonth: MonthlySpendingMoMPoint | null;
  lowestMonth: MonthlySpendingMoMPoint | null;
  latestMoMPaise: number | null;
  latestMoMPct: number | null;
}

export function computeMonthlySpendingMoM(
  monthlyTrends: MonthlyTrendInput[]
): MonthlySpendingMoMSummary {
  const window = monthlyTrends.slice(-6);
  const avgExpensePaise =
    window.length > 0
      ? Math.round(window.reduce((sum, m) => sum + m.expensePaise, 0) / window.length)
      : 0;

  const points: MonthlySpendingMoMPoint[] = window.map((m, idx) => {
    const prev = idx > 0 ? window[idx - 1] : null;
    const momDeltaPaise = prev ? m.expensePaise - prev.expensePaise : null;
    let momDeltaPct: number | null = null;
    if (prev && momDeltaPaise !== null) {
      if (prev.expensePaise > 0) {
        momDeltaPct = Math.round((momDeltaPaise / prev.expensePaise) * 1000) / 10;
      } else {
        momDeltaPct = m.expensePaise > 0 ? 100 : 0;
      }
    }

    const vsAvgPct =
      avgExpensePaise > 0
        ? Math.round(((m.expensePaise - avgExpensePaise) / avgExpensePaise) * 1000) / 10
        : 0;

    return {
      monthKey: m.monthKey,
      label: m.label,
      expensePaise: m.expensePaise,
      incomePaise: m.incomePaise,
      savingsPaise: m.savingsPaise,
      momDeltaPaise,
      momDeltaPct,
      vsAvgPct,
    };
  });

  const nonZeroOrAll = points.some((p) => p.expensePaise > 0)
    ? points.filter((p) => p.expensePaise > 0)
    : points;

  const peakMonth =
    nonZeroOrAll.length > 0
      ? nonZeroOrAll.reduce((max, cur) => (cur.expensePaise > max.expensePaise ? cur : max))
      : null;

  const lowestMonth =
    nonZeroOrAll.length > 0
      ? nonZeroOrAll.reduce((min, cur) => (cur.expensePaise < min.expensePaise ? cur : min))
      : null;

  const latest = points[points.length - 1] ?? null;

  return {
    points,
    avgExpensePaise,
    peakMonth,
    lowestMonth,
    latestMoMPaise: latest?.momDeltaPaise ?? null,
    latestMoMPct: latest?.momDeltaPct ?? null,
  };
}

interface D3MonthlySpendingTrendChartProps {
  monthlyTrends: MonthlyTrendInput[];
  hideBalances?: boolean;
}

export const D3MonthlySpendingTrendChart: React.FC<D3MonthlySpendingTrendChartProps> = ({
  monthlyTrends,
  hideBalances = false,
}) => {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [metricMode, setMetricMode] = useState<'spend' | 'mom_pct'>('spend');
  const [activeIdx, setActiveIdx] = useState<number | null>(null);

  const summary = useMemo(() => computeMonthlySpendingMoM(monthlyTrends), [monthlyTrends]);
  const { points, avgExpensePaise, peakMonth, lowestMonth, latestMoMPct } = summary;

  useEffect(() => {
    const svgEl = svgRef.current;
    if (!svgEl || points.length === 0) return;

    const width = 640;
    const height = 236;
    const margin = { top: 24, right: 26, bottom: 32, left: 56 };
    const innerWidth = width - margin.left - margin.right;
    const innerHeight = height - margin.top - margin.bottom;

    const svg = d3.select(svgEl);
    svg.selectAll('*').remove();

    const defs = svg.append('defs');
    const areaGrad = defs
      .append('linearGradient')
      .attr('id', 'd3MomAreaGrad')
      .attr('x1', '0')
      .attr('y1', '0')
      .attr('x2', '0')
      .attr('y2', '1');
    areaGrad
      .append('stop')
      .attr('offset', '0%')
      .attr('stop-color', metricMode === 'spend' ? 'var(--fw-expense)' : 'var(--fw-secondary)')
      .attr('stop-opacity', 0.16);
    areaGrad
      .append('stop')
      .attr('offset', '100%')
      .attr('stop-color', metricMode === 'spend' ? 'var(--fw-expense)' : 'var(--fw-secondary)')
      .attr('stop-opacity', 0.01);

    const g = svg
      .attr('viewBox', `0 0 ${width} ${height}`)
      .append('g')
      .attr('transform', `translate(${margin.left}, ${margin.top})`);

    const xScale = d3
      .scalePoint<string>()
      .domain(points.map((p) => p.monthKey))
      .range([0, innerWidth])
      .padding(0.18);

    const getValue = (p: MonthlySpendingMoMPoint): number =>
      metricMode === 'spend' ? p.expensePaise : (p.momDeltaPct ?? 0);

    const values = points.map(getValue);
    let yMin = 0;
    let yMax = 100000;
    if (metricMode === 'spend') {
      const maxSpend = Math.max(100000, ...values, avgExpensePaise);
      yMin = 0;
      yMax = Math.ceil(maxSpend * 1.15);
    } else {
      const minPct = Math.min(-10, ...values);
      const maxPct = Math.max(10, ...values);
      const pad = Math.max(5, Math.round((maxPct - minPct) * 0.18));
      yMin = minPct - pad;
      yMax = maxPct + pad;
    }

    const yScale = d3.scaleLinear().domain([yMin, yMax]).nice(4).range([innerHeight, 0]);

    // Horizontal gridlines
    const yTicks = yScale.ticks(4);
    g.selectAll('line.y-grid')
      .data(yTicks)
      .enter()
      .append('line')
      .attr('class', 'y-grid')
      .attr('x1', 0)
      .attr('x2', innerWidth)
      .attr('y1', (d) => yScale(d))
      .attr('y2', (d) => yScale(d))
      .attr('stroke', 'var(--fw-border)')
      .attr('stroke-dasharray', '3 3')
      .attr('opacity', 0.85);

    // Y-axis tick labels
    g.selectAll('text.y-label')
      .data(yTicks)
      .enter()
      .append('text')
      .attr('class', 'y-label font-mono-num')
      .attr('x', -8)
      .attr('y', (d) => yScale(d) + 3.5)
      .attr('text-anchor', 'end')
      .attr('fill', 'var(--fw-text-muted)')
      .style('font-size', '10px')
      .text((d) => {
        if (metricMode === 'mom_pct') {
          return `${d > 0 ? '+' : ''}${Math.round(d)}%`;
        }
        return hideBalances ? '••••' : formatCompactInr(d);
      });

    // Reference benchmark line: 6-month avg in spend mode, or 0% in MoM % mode
    const refValue = metricMode === 'spend' ? avgExpensePaise : 0;
    const refY = yScale(refValue);
    if (refY >= 0 && refY <= innerHeight) {
      g.append('line')
        .attr('x1', 0)
        .attr('x2', innerWidth)
        .attr('y1', refY)
        .attr('y2', refY)
        .attr('stroke', 'var(--fw-text-muted)')
        .attr('stroke-width', 1.25)
        .attr('stroke-dasharray', '5 4')
        .attr('opacity', 0.9);

      g.append('text')
        .attr('x', innerWidth)
        .attr('y', Math.max(10, refY - 5))
        .attr('text-anchor', 'end')
        .attr('fill', 'var(--fw-text-muted)')
        .style('font-size', '10px')
        .style('font-weight', '600')
        .text(
          metricMode === 'spend'
            ? `6M Avg ${hideBalances ? '••••' : formatCompactInr(avgExpensePaise)}`
            : '0% No Change'
        );
    }

    // Baseline area
    const baselineY = metricMode === 'spend' ? yScale(0) : yScale(0);
    const areaGen = d3
      .area<MonthlySpendingMoMPoint>()
      .x((d) => xScale(d.monthKey) ?? 0)
      .y0(baselineY)
      .y1((d) => yScale(getValue(d)))
      .curve(d3.curveMonotoneX);

    g.append('path')
      .datum(points)
      .attr('fill', 'url(#d3MomAreaGrad)')
      .attr('d', areaGen);

    // Trend line with smooth D3 draw animation
    const lineGen = d3
      .line<MonthlySpendingMoMPoint>()
      .x((d) => xScale(d.monthKey) ?? 0)
      .y((d) => yScale(getValue(d)))
      .curve(d3.curveMonotoneX);

    const strokeColor =
      metricMode === 'spend' ? 'var(--fw-expense)' : 'var(--fw-secondary)';

    const linePath = g
      .append('path')
      .datum(points)
      .attr('fill', 'none')
      .attr('stroke', strokeColor)
      .attr('stroke-width', 2.5)
      .attr('stroke-linecap', 'round')
      .attr('d', lineGen);

    const totalLen = linePath.node()?.getTotalLength() ?? 0;
    if (totalLen > 0) {
      linePath
        .attr('stroke-dasharray', `${totalLen} ${totalLen}`)
        .attr('stroke-dashoffset', totalLen)
        .transition()
        .duration(620)
        .ease(d3.easeCubicOut)
        .attr('stroke-dashoffset', 0)
        .on('end', () => {
          linePath.attr('stroke-dasharray', null);
        });
    }

    // X-axis month labels
    g.selectAll('text.x-label')
      .data(points)
      .enter()
      .append('text')
      .attr('class', 'x-label')
      .attr('x', (d) => xScale(d.monthKey) ?? 0)
      .attr('y', innerHeight + 20)
      .attr('text-anchor', 'middle')
      .attr('fill', 'var(--fw-text-muted)')
      .style('font-size', '10.5px')
      .style('font-weight', '500')
      .text((d) => d.label);

    // Crosshair group (updated dynamically in second effect)
    g.append('line')
      .attr('class', 'mom-crosshair')
      .attr('y1', 0)
      .attr('y2', innerHeight)
      .attr('stroke', strokeColor)
      .attr('stroke-dasharray', '3 3')
      .attr('opacity', 0);

    // Interactive point markers + MoM % badge labels
    const nodeGroups = g
      .selectAll<SVGGElement, MonthlySpendingMoMPoint>('g.mom-node')
      .data(points, (d) => d.monthKey)
      .enter()
      .append('g')
      .attr('class', 'mom-node')
      .attr('transform', (d) => `translate(${xScale(d.monthKey) ?? 0}, ${yScale(getValue(d))})`)
      .attr('tabindex', 0)
      .attr('role', 'button')
      .attr('aria-label', (d) => {
        const momTxt =
          d.momDeltaPct === null
            ? 'baseline month'
            : `${d.momDeltaPct > 0 ? '+' : ''}${d.momDeltaPct}% month-over-month`;
        return `${d.label}: ${formatInrFromPaise(d.expensePaise, hideBalances)}, ${momTxt}`;
      })
      .style('cursor', 'pointer')
      .on('mouseenter', (_e, d) => {
        const idx = points.findIndex((p) => p.monthKey === d.monthKey);
        if (idx >= 0) setActiveIdx(idx);
      })
      .on('focus', (_e, d) => {
        const idx = points.findIndex((p) => p.monthKey === d.monthKey);
        if (idx >= 0) setActiveIdx(idx);
      })
      .on('click', (_e, d) => {
        const idx = points.findIndex((p) => p.monthKey === d.monthKey);
        if (idx >= 0) setActiveIdx((prev) => (prev === idx ? null : idx));
      });

    // Invisible generous hit target for mobile touch
    nodeGroups.append('circle').attr('r', 16).attr('fill', 'transparent');

    nodeGroups
      .append('circle')
      .attr('class', 'mom-dot')
      .attr('r', 4.5)
      .attr('fill', (d) => {
        if (d.momDeltaPct === null) return strokeColor;
        return d.momDeltaPct > 0 ? 'var(--fw-expense)' : 'var(--fw-income)';
      })
      .attr('stroke', 'var(--fw-surface)')
      .attr('stroke-width', 2);

    // Compact MoM % label floating near each point (months 2-6)
    nodeGroups
      .filter((d) => d.momDeltaPct !== null)
      .append('text')
      .attr('class', 'font-mono-num')
      .attr('y', -11)
      .attr('text-anchor', 'middle')
      .attr('fill', (d) =>
        (d.momDeltaPct ?? 0) > 0
          ? 'var(--fw-expense)'
          : (d.momDeltaPct ?? 0) < 0
            ? 'var(--fw-income)'
            : 'var(--fw-text-muted)'
      )
      .style('font-size', '9.5px')
      .style('font-weight', '600')
      .style('pointer-events', 'none')
      .text((d) => {
        const pct = d.momDeltaPct ?? 0;
        return `${pct > 0 ? '+' : ''}${pct}%`;
      });
  }, [points, avgExpensePaise, metricMode, hideBalances]);

  // Update active crosshair & dot radius smoothly when hovering or selecting from the cards
  useEffect(() => {
    const svgEl = svgRef.current;
    if (!svgEl || points.length === 0) return;

    const svg = d3.select(svgEl);
    const activePoint = activeIdx !== null ? points[activeIdx] : null;
    const width = 640;
    const margin = { left: 56, right: 26 };
    const innerWidth = width - margin.left - margin.right;

    const xScale = d3
      .scalePoint<string>()
      .domain(points.map((p) => p.monthKey))
      .range([0, innerWidth])
      .padding(0.18);

    const crosshair = svg.select<SVGLineElement>('line.mom-crosshair');
    if (activePoint) {
      const cx = xScale(activePoint.monthKey) ?? 0;
      crosshair.attr('x1', cx).attr('x2', cx).attr('opacity', 0.45);
    } else {
      crosshair.attr('opacity', 0);
    }

    svg
      .selectAll<SVGGElement, MonthlySpendingMoMPoint>('g.mom-node')
      .each(function (d, i) {
        const isFocused = activeIdx === i;
        d3.select(this)
          .select('circle.mom-dot')
          .transition()
          .duration(140)
          .attr('r', isFocused ? 6.5 : 4.5);
      });
  }, [activeIdx, points]);

  const focusedPoint =
    activeIdx !== null && points[activeIdx]
      ? points[activeIdx]
      : points[points.length - 1] ?? null;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-display flex items-center gap-2 text-base font-semibold text-[#172033] dark:text-[#F3F6FC]">
            <CalendarRange className="h-4 w-4 text-[#2563EB] dark:text-[#5B91FF]" />
            6-Month Spending Trend &amp; Seasonal MoM Changes
          </h2>
          <p className="text-xs text-[#64748B] dark:text-[#A4B1C4]">
            Track month-over-month expense shifts against your 6-month average to spot seasonal
            spikes and dips.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center gap-1 rounded-[10px] border border-[#E2E8F0] bg-[#EEF2F9] p-1 dark:border-[#26364D] dark:bg-[#08111F]">
            <button
              type="button"
              onClick={() => setMetricMode('spend')}
              className={`rounded-[8px] px-2.5 py-1 text-xs font-medium whitespace-nowrap transition-colors ${
                metricMode === 'spend'
                  ? 'bg-white text-[#0B1F4D] shadow-xs dark:bg-[#101C2E] dark:text-[#8AB4FF]'
                  : 'text-[#64748B] hover:text-[#172033] dark:text-[#A4B1C4] dark:hover:text-[#F3F6FC]'
              }`}
            >
              Spend (₹)
            </button>
            <button
              type="button"
              onClick={() => setMetricMode('mom_pct')}
              className={`rounded-[8px] px-2.5 py-1 text-xs font-medium whitespace-nowrap transition-colors ${
                metricMode === 'mom_pct'
                  ? 'bg-white text-[#0B1F4D] shadow-xs dark:bg-[#101C2E] dark:text-[#8AB4FF]'
                  : 'text-[#64748B] hover:text-[#172033] dark:text-[#A4B1C4] dark:hover:text-[#F3F6FC]'
              }`}
            >
              MoM % Change
            </button>
          </div>
        </div>
      </div>

      {/* Seasonal Summary Pills */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="rounded-xl border border-[#E2E8F0] bg-[#F5F7FC] px-3.5 py-2.5 dark:border-[#26364D] dark:bg-[#08111F]">
          <div className="text-[11px] text-[#64748B] dark:text-[#A4B1C4]">
            6-Month Avg Spend
          </div>
          <div className="font-mono-num mt-0.5 text-sm font-semibold text-[#172033] dark:text-[#F3F6FC]">
            {formatInrFromPaise(avgExpensePaise, hideBalances)} / mo
          </div>
        </div>

        <div className="rounded-xl border border-[#E2E8F0] bg-[#F5F7FC] px-3.5 py-2.5 dark:border-[#26364D] dark:bg-[#08111F]">
          <div className="text-[11px] text-[#64748B] dark:text-[#A4B1C4]">
            Seasonal Peak vs. Low
          </div>
          <div className="font-mono-num mt-0.5 text-xs font-semibold text-[#172033] dark:text-[#F3F6FC]">
            {peakMonth ? (
              <>
                <span className="fw-text-expense">{peakMonth.label}</span> (
                {formatInrFromPaise(peakMonth.expensePaise, hideBalances)}) ·{' '}
                <span className="fw-text-income">{lowestMonth?.label}</span> (
                {formatInrFromPaise(lowestMonth?.expensePaise ?? 0, hideBalances)})
              </>
            ) : (
              'No expense data'
            )}
          </div>
        </div>

        <div className="rounded-xl border border-[#E2E8F0] bg-[#F5F7FC] px-3.5 py-2.5 dark:border-[#26364D] dark:bg-[#08111F]">
          <div className="text-[11px] text-[#64748B] dark:text-[#A4B1C4]">
            Latest MoM Shift ({points[points.length - 1]?.label ?? 'Current'})
          </div>
          <div
            className={`font-mono-num mt-0.5 flex items-center gap-1 text-sm font-semibold ${
              latestMoMPct === null || latestMoMPct === 0
                ? 'text-[#172033] dark:text-[#F3F6FC]'
                : latestMoMPct > 0
                  ? 'fw-text-expense'
                  : 'fw-text-income'
            }`}
          >
            {latestMoMPct !== null && latestMoMPct > 0 && <TrendingUp className="h-3.5 w-3.5" />}
            {latestMoMPct !== null && latestMoMPct < 0 && <TrendingDown className="h-3.5 w-3.5" />}
            {latestMoMPct === null
              ? 'Baseline'
              : `${latestMoMPct > 0 ? '+' : ''}${latestMoMPct}% (${formatInrFromPaise(summary.latestMoMPaise ?? 0, hideBalances, true)})`}
          </div>
        </div>
      </div>

      {/* Focused Month Detail Strip */}
      {focusedPoint && (
        <div className="font-mono-num flex flex-wrap items-center justify-between gap-2 rounded-[10px] border border-[#E2E8F0] bg-[#F5F7FC] px-3.5 py-2 text-xs text-[#172033] dark:border-[#26364D] dark:bg-[#08111F] dark:text-[#F3F6FC]">
          <span className="font-semibold">{focusedPoint.label}</span>
          <div className="flex flex-wrap items-center gap-3">
            <span>
              Spent:{' '}
              <strong>{formatInrFromPaise(focusedPoint.expensePaise, hideBalances)}</strong>
            </span>
            <span
              className={
                focusedPoint.momDeltaPct === null
                  ? 'text-[#64748B] dark:text-[#A4B1C4]'
                  : focusedPoint.momDeltaPct > 0
                    ? 'fw-text-expense'
                    : focusedPoint.momDeltaPct < 0
                      ? 'fw-text-income'
                      : 'text-[#64748B] dark:text-[#A4B1C4]'
              }
            >
              MoM:{' '}
              {focusedPoint.momDeltaPct === null
                ? 'Baseline month'
                : `${focusedPoint.momDeltaPct > 0 ? '+' : ''}${focusedPoint.momDeltaPct}% (${formatInrFromPaise(focusedPoint.momDeltaPaise ?? 0, hideBalances, true)})`}
            </span>
            <span className="text-[#64748B] dark:text-[#A4B1C4]">
              vs 6M Avg:{' '}
              {focusedPoint.vsAvgPct > 0 ? `+${focusedPoint.vsAvgPct}%` : `${focusedPoint.vsAvgPct}%`}
            </span>
          </div>
        </div>
      )}

      {/* D3 Trend Line SVG */}
      <div className="w-full">
        <svg
          ref={svgRef}
          className="h-auto w-full select-none"
          role="img"
          aria-label="D3 6-month spending and month-over-month change trend line chart"
          onMouseLeave={() => setActiveIdx(null)}
        />
      </div>

      {/* 6-Month MoM Breakdown Strip */}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
        {points.map((pt, idx) => {
          const isSelected = activeIdx === idx;
          const deltaPct = pt.momDeltaPct;
          return (
            <button
              key={pt.monthKey}
              type="button"
              onClick={() => setActiveIdx(isSelected ? null : idx)}
              onMouseEnter={() => setActiveIdx(idx)}
              onMouseLeave={() => setActiveIdx(null)}
              className={`rounded-[10px] border px-2.5 py-2 text-left transition-colors ${
                isSelected
                  ? 'border-[#2563EB]/50 bg-[#EEF2F9] dark:border-[#5B91FF]/50 dark:bg-[#16243A]'
                  : 'border-[#E2E8F0] bg-[#F5F7FC]/70 hover:bg-[#EEF2F9]/70 dark:border-[#26364D] dark:bg-[#08111F]/70 dark:hover:bg-[#16243A]/60'
              }`}
            >
              <div className="text-[11px] font-medium text-[#64748B] dark:text-[#A4B1C4]">
                {pt.label}
              </div>
              <div className="font-mono-num mt-0.5 truncate text-xs font-semibold text-[#172033] dark:text-[#F3F6FC]">
                {hideBalances ? '••••' : formatCompactInr(pt.expensePaise)}
              </div>
              <div
                className={`font-mono-num mt-0.5 text-[11px] font-medium ${
                  deltaPct === null || deltaPct === 0
                    ? 'text-[#64748B] dark:text-[#A4B1C4]'
                    : deltaPct > 0
                      ? 'fw-text-expense'
                      : 'fw-text-income'
                }`}
              >
                {deltaPct === null
                  ? 'Baseline'
                  : `${deltaPct > 0 ? '▲ +' : '▼ '}${deltaPct}% MoM`}
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
};
