import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as d3 from 'd3';
import { formatCompactInr, formatInrFromPaise } from '../lib/format.ts';

export interface D3CategoryPieItem {
  categoryId: string;
  categoryName: string;
  amountPaise: number;
  sharePct: number;
  color: string;
}

interface D3CategoryPieChartProps {
  items: D3CategoryPieItem[];
  totalExpensePaise: number;
  selectedCategoryId: string | null;
  onSelectCategory: (categoryId: string | null) => void;
  hideBalances?: boolean;
}

const FALLBACK_PALETTE = [
  '#0B1F4D',
  '#2563EB',
  '#12805C',
  '#D97706',
  '#7C3AED',
  '#DB2777',
  '#0891B2',
  '#DC2626',
];

export const D3CategoryPieChart: React.FC<D3CategoryPieChartProps> = ({
  items,
  totalExpensePaise,
  selectedCategoryId,
  onSelectCategory,
  hideBalances = false,
}) => {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const onSelectRef = useRef(onSelectCategory);
  onSelectRef.current = onSelectCategory;
  const selectedIdRef = useRef(selectedCategoryId);
  selectedIdRef.current = selectedCategoryId;

  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [tooltipPos, setTooltipPos] = useState<{ x: number; y: number } | null>(null);

  const chartItems = useMemo(() => {
    const positive = items.filter((i) => i.amountPaise > 0);
    return positive.slice(0, 8).map((item, idx) => ({
      ...item,
      color: item.color || FALLBACK_PALETTE[idx % FALLBACK_PALETTE.length],
    }));
  }, [items]);

  const activeId = hoveredId ?? selectedCategoryId;
  const activeItem = chartItems.find((i) => i.categoryId === activeId) ?? null;

  // Render and animate the D3 pie geometry whenever data changes
  useEffect(() => {
    const svgEl = svgRef.current;
    if (!svgEl || chartItems.length === 0) return;

    const size = 220;
    const outerRadius = 92;
    const svg = d3.select(svgEl);
    svg.selectAll('*').remove();

    const g = svg
      .attr('viewBox', `0 0 ${size} ${size}`)
      .append('g')
      .attr('transform', `translate(${size / 2}, ${size / 2})`);

    const pie = d3
      .pie<D3CategoryPieItem>()
      .value((d) => d.amountPaise)
      .sort(null)
      .padAngle(0.02);

    const baseArc = d3
      .arc<d3.PieArcDatum<D3CategoryPieItem>>()
      .innerRadius(0)
      .outerRadius(outerRadius)
      .cornerRadius(3);

    const activeArc = d3
      .arc<d3.PieArcDatum<D3CategoryPieItem>>()
      .innerRadius(0)
      .outerRadius(outerRadius + 8)
      .cornerRadius(4);

    const labelArc = d3
      .arc<d3.PieArcDatum<D3CategoryPieItem>>()
      .innerRadius(outerRadius * 0.62)
      .outerRadius(outerRadius * 0.62);

    const arcs = pie(chartItems);

    const sliceGroups = g
      .selectAll<SVGGElement, d3.PieArcDatum<D3CategoryPieItem>>('g.pie-slice')
      .data(arcs, (d) => d.data.categoryId)
      .enter()
      .append('g')
      .attr('class', 'pie-slice')
      .attr('role', 'button')
      .attr('tabindex', 0)
      .attr(
        'aria-label',
        (d) =>
          `${d.data.categoryName}: ${formatInrFromPaise(d.data.amountPaise, hideBalances)} (${d.data.sharePct}%)`
      )
      .style('cursor', 'pointer');

    const paths = sliceGroups
      .append('path')
      .attr('fill', (d) => d.data.color)
      .attr('stroke', 'var(--fw-surface)')
      .attr('stroke-width', 2)
      .on('mouseenter', function (_event, d) {
        setHoveredId(d.data.categoryId);
        d3.select(this)
          .transition()
          .duration(160)
          .attr('d', activeArc(d) ?? '');
      })
      .on('mousemove', (event) => {
        const rect = svgEl.getBoundingClientRect();
        setTooltipPos({
          x: event.clientX - rect.left,
          y: event.clientY - rect.top,
        });
      })
      .on('mouseleave', function (_event, d) {
        setHoveredId(null);
        setTooltipPos(null);
        const isSelected = d.data.categoryId === selectedIdRef.current;
        d3.select(this)
          .transition()
          .duration(160)
          .attr('d', (isSelected ? activeArc(d) : baseArc(d)) ?? '');
      })
      .on('click', (_event, d) => {
        const next =
          selectedIdRef.current === d.data.categoryId ? null : d.data.categoryId;
        onSelectRef.current(next);
      })
      .on('keydown', (event: KeyboardEvent, d) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          const next =
            selectedIdRef.current === d.data.categoryId ? null : d.data.categoryId;
          onSelectRef.current(next);
        }
      });

    // Smooth D3 arc sweep entrance animation
    paths
      .transition()
      .duration(520)
      .ease(d3.easeCubicOut)
      .attrTween('d', function (d) {
        const start = { ...d, endAngle: d.startAngle };
        const interp = d3.interpolate(start, d);
        const targetArc =
          d.data.categoryId === selectedIdRef.current ? activeArc : baseArc;
        return (t) => targetArc(interp(t)) ?? '';
      });

    // Slice percentage labels for larger wedges
    sliceGroups
      .filter((d) => d.endAngle - d.startAngle >= 0.42)
      .append('text')
      .attr('transform', (d) => `translate(${labelArc.centroid(d)})`)
      .attr('text-anchor', 'middle')
      .attr('dy', '0.35em')
      .attr('fill', '#FFFFFF')
      .style('font-size', '10px')
      .style('font-weight', '600')
      .style('pointer-events', 'none')
      .style('opacity', 0)
      .text((d) => `${Math.round(d.data.sharePct)}%`)
      .transition()
      .delay(280)
      .duration(220)
      .style('opacity', 0.95);
  }, [chartItems, hideBalances]);

  // Synchronize hover/selected radius & opacity cleanly without re-running sweep animation
  useEffect(() => {
    const svgEl = svgRef.current;
    if (!svgEl || chartItems.length === 0) return;

    const outerRadius = 92;
    const baseArc = d3
      .arc<d3.PieArcDatum<D3CategoryPieItem>>()
      .innerRadius(0)
      .outerRadius(outerRadius)
      .cornerRadius(3);

    const activeArc = d3
      .arc<d3.PieArcDatum<D3CategoryPieItem>>()
      .innerRadius(0)
      .outerRadius(outerRadius + 8)
      .cornerRadius(4);

    const focusId = hoveredId ?? selectedCategoryId;

    d3.select(svgEl)
      .selectAll<SVGGElement, d3.PieArcDatum<D3CategoryPieItem>>('g.pie-slice')
      .each(function (d) {
        const isHighlighted = d.data.categoryId === focusId;
        const isDimmed = Boolean(focusId) && !isHighlighted;
        d3.select(this)
          .select('path')
          .transition()
          .duration(160)
          .attr('opacity', isDimmed ? 0.42 : 1)
          .attr('d', (isHighlighted ? activeArc(d) : baseArc(d)) ?? '');
      });
  }, [hoveredId, selectedCategoryId, chartItems.length]);

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-1 items-center gap-4 sm:grid-cols-12">
        <div className="relative mx-auto flex w-full max-w-[220px] flex-col items-center sm:col-span-5">
          <svg
            ref={svgRef}
            className="h-52 w-52 select-none"
            role="img"
            aria-label="Interactive D3 spending by category pie chart"
          />

          {hoveredId && activeItem && tooltipPos && (
            <div
              className="pointer-events-none absolute z-20 rounded-[10px] border border-[var(--fw-border)] bg-[var(--fw-surface)] px-2.5 py-1.5 text-[11px] shadow-md whitespace-nowrap"
              style={{
                left: Math.max(8, Math.min(tooltipPos.x, 140)),
                top: Math.max(0, tooltipPos.y - 42),
              }}
            >
              <div className="font-semibold text-[var(--fw-text)]">
                {activeItem.categoryName}
              </div>
              <div className="font-mono-num text-[var(--fw-text-muted)]">
                {formatInrFromPaise(activeItem.amountPaise, hideBalances)} · {activeItem.sharePct}%
              </div>
            </div>
          )}

          <div className="mt-1 text-center text-[11px] text-[var(--fw-text-muted)]">
            {activeItem ? (
              <span>
                <strong className="text-[var(--fw-text)]">{activeItem.categoryName}</strong>:{' '}
                <span className="font-mono-num">
                  {hideBalances ? '••••' : formatCompactInr(activeItem.amountPaise)}
                </span>{' '}
                ({activeItem.sharePct}%)
              </span>
            ) : (
              <span>
                Total:{' '}
                <span className="font-mono-num font-semibold text-[var(--fw-text)]">
                  {hideBalances ? '••••' : formatCompactInr(totalExpensePaise)}
                </span>{' '}
                · Click slice to filter
              </span>
            )}
          </div>
        </div>

        <div className="space-y-1.5 sm:col-span-7">
          {chartItems.map((cat) => {
            const isSelected = selectedCategoryId === cat.categoryId;
            const isHighlighted = (hoveredId ?? selectedCategoryId) === cat.categoryId;
            return (
              <button
                key={cat.categoryId}
                type="button"
                onClick={() => onSelectCategory(isSelected ? null : cat.categoryId)}
                onMouseEnter={() => setHoveredId(cat.categoryId)}
                onMouseLeave={() => setHoveredId(null)}
                aria-pressed={isSelected}
                className={`w-full cursor-pointer rounded-[10px] border px-2.5 py-1.5 text-left transition-colors duration-150 ${
                  isSelected
                    ? 'border-[var(--fw-secondary)]/45 bg-[#EEF2F9] dark:border-[var(--fw-secondary)]/50 dark:bg-[#16243A]'
                    : isHighlighted
                      ? 'border-transparent bg-[#F5F7FC] dark:bg-[#16243A]/70'
                      : 'border-transparent hover:bg-[#F5F7FC] dark:hover:bg-[#16243A]/50'
                }`}
              >
                <div className="mb-1 flex items-center justify-between gap-2 text-xs">
                  <span className="inline-flex min-w-0 items-center gap-2 font-medium text-[var(--fw-text)]">
                    <span
                      className="h-2.5 w-2.5 shrink-0 rounded-xs"
                      style={{ backgroundColor: cat.color }}
                    />
                    <span className="truncate">{cat.categoryName}</span>
                  </span>
                  <span className="font-mono-num shrink-0 text-[var(--fw-text-muted)]">
                    {formatInrFromPaise(cat.amountPaise, hideBalances)} · {cat.sharePct}%
                  </span>
                </div>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--fw-surface-subtle)]">
                  <div
                    className="h-full rounded-full transition-all duration-300"
                    style={{
                      width: `${Math.min(100, cat.sharePct)}%`,
                      backgroundColor: cat.color,
                    }}
                  />
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};
