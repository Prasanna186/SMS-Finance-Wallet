import React, { useMemo, useState } from 'react';
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from 'recharts';
import { formatCompactInr, formatInrFromPaise } from '../lib/format.ts';

export interface RechartsCategoryPieItem {
  categoryId: string;
  categoryName: string;
  amountPaise: number;
  sharePct: number;
  color: string;
}

interface RechartsCategoryPieChartProps {
  items: RechartsCategoryPieItem[];
  totalExpensePaise: number;
  selectedCategoryId: string | null;
  onSelectCategory: (categoryId: string | null) => void;
  hideBalances?: boolean;
  compact?: boolean;
  totalLabel?: string;
  showAll?: boolean;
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

interface CustomTooltipPayloadEntry {
  payload?: RechartsCategoryPieItem;
}

interface CustomTooltipProps {
  active?: boolean;
  payload?: readonly CustomTooltipPayloadEntry[];
  hideBalances: boolean;
}

const CategoryPieTooltip: React.FC<CustomTooltipProps> = ({
  active,
  payload,
  hideBalances,
}) => {
  if (!active || !payload || payload.length === 0) return null;
  const item = payload[0]?.payload;
  if (!item) return null;

  return (
    <div className="rounded-[10px] border border-[#E2E8F0] bg-white px-3 py-2 text-xs shadow-md dark:border-[#26364D] dark:bg-[#101C2E]">
      <div className="flex items-center gap-2 font-semibold text-[#172033] dark:text-[#F3F6FC]">
        <span
          className="inline-block h-2.5 w-2.5 shrink-0 rounded-[3px]"
          style={{ backgroundColor: item.color }}
        />
        <span>{item.categoryName}</span>
      </div>
      <div className="font-mono-num mt-1 text-[#64748B] dark:text-[#A4B1C4]">
        {formatInrFromPaise(item.amountPaise, hideBalances)} · {item.sharePct}% share
      </div>
    </div>
  );
};

export const RechartsCategoryPieChart: React.FC<RechartsCategoryPieChartProps> = ({
  items,
  totalExpensePaise,
  selectedCategoryId,
  onSelectCategory,
  hideBalances = false,
  compact = false,
  totalLabel = 'Total Spend',
  showAll = false,
}) => {
  const [hoveredId, setHoveredId] = useState<string | null>(null);

  const chartItems = useMemo(() => {
    const positive = items.filter((i) => i.amountPaise > 0);
    return (showAll ? positive : positive.slice(0, 8)).map((item, idx) => ({
      ...item,
      color: item.color || FALLBACK_PALETTE[idx % FALLBACK_PALETTE.length],
    }));
  }, [items, showAll]);

  const activeId = hoveredId ?? selectedCategoryId;
  const activeItem = chartItems.find((i) => i.categoryId === activeId) ?? null;

  if (chartItems.length === 0) {
    return null;
  }

  return (
    <div className={'flex flex-col ' + (compact ? 'gap-1' : 'justify-between gap-4')}>
      <div className={'relative w-full min-w-0 ' + (compact ? 'h-[200px] sm:h-[220px]' : 'h-[250px] sm:h-[270px]')}>
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie
              data={chartItems}
              dataKey="amountPaise"
              nameKey="categoryName"
              cx="50%"
              cy="50%"
              innerRadius="56%"
              outerRadius="86%"
              paddingAngle={2}
              cornerRadius={4}
              stroke="var(--fw-surface)"
              strokeWidth={2}
              isAnimationActive={true}
              animationDuration={450}
              onClick={(_data, idx) => {
                const clicked = chartItems[idx];
                if (!clicked) return;
                onSelectCategory(
                  selectedCategoryId === clicked.categoryId ? null : clicked.categoryId
                );
              }}
              onMouseEnter={(_data, idx) => {
                const hovered = chartItems[idx];
                if (hovered) setHoveredId(hovered.categoryId);
              }}
              onMouseLeave={() => setHoveredId(null)}
            >
              {chartItems.map((entry) => {
                const isFocused = activeId === entry.categoryId;
                const isDimmed = Boolean(activeId) && !isFocused;
                return (
                  <Cell
                    key={entry.categoryId}
                    fill={entry.color}
                    fillOpacity={isDimmed ? 0.35 : 1}
                    style={{ cursor: 'pointer', outline: 'none' }}
                  />
                );
              })}
            </Pie>
            <Tooltip
              content={({ active, payload }) => (
                <CategoryPieTooltip
                  active={active}
                  payload={payload as readonly CustomTooltipPayloadEntry[] | undefined}
                  hideBalances={hideBalances}
                />
              )}
            />
          </PieChart>
        </ResponsiveContainer>

        {/* Centered Donut Readout */}
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center px-10 text-center">
          {activeItem ? (
            <>
              <span className="max-w-[130px] truncate text-[11px] font-medium text-[#64748B] dark:text-[#A4B1C4]">
                {activeItem.categoryName}
              </span>
              <span className="font-mono-num mt-0.5 text-base font-bold text-[#172033] dark:text-[#F3F6FC]">
                {hideBalances ? '₹••••' : formatCompactInr(activeItem.amountPaise)}
              </span>
              <span className="font-mono-num text-[11px] font-medium text-[#64748B] dark:text-[#A4B1C4]">
                {activeItem.sharePct}% share
              </span>
            </>
          ) : (
            <>
              <span className="text-[11px] font-medium text-[#64748B] dark:text-[#A4B1C4]">
                {totalLabel}
              </span>
              <span className="font-mono-num mt-0.5 text-base font-bold text-[#172033] dark:text-[#F3F6FC]">
                {hideBalances ? '₹••••' : formatCompactInr(totalExpensePaise)}
              </span>
              <span className="text-[11px] text-[#64748B] dark:text-[#A4B1C4]">
                Click slice to filter
              </span>
            </>
          )}
        </div>
      </div>

      {/* Clear Color Indicators Legend */}
      <div className={'flex flex-wrap items-center justify-center ' + (compact ? 'gap-1.5' : 'gap-2 pt-1')}>
        {chartItems.map((cat) => {
          const isSelected = selectedCategoryId === cat.categoryId;
          return (
            <button
              key={cat.categoryId}
              type="button"
              onClick={() => onSelectCategory(isSelected ? null : cat.categoryId)}
              onMouseEnter={() => setHoveredId(cat.categoryId)}
              onMouseLeave={() => setHoveredId(null)}
              aria-pressed={isSelected}
              className={`inline-flex items-center gap-1.5 rounded-[8px] border px-2.5 py-1 text-xs transition-colors whitespace-nowrap shrink-0 ${
                isSelected
                  ? 'border-[var(--fw-secondary)]/50 bg-[#EEF2F9] font-semibold text-[var(--fw-primary)] dark:border-[var(--fw-secondary)]/50 dark:bg-[#16243A] dark:text-[var(--fw-primary)]'
                  : 'border-[#E2E8F0] bg-white text-[#172033] hover:bg-[#F5F7FC] dark:border-[#26364D] dark:bg-[#101C2E] dark:text-[#F3F6FC] dark:hover:bg-[#16243A]'
              }`}
            >
              <span
                className="h-2.5 w-2.5 shrink-0 rounded-[3px]"
                style={{ backgroundColor: cat.color }}
                aria-hidden="true"
              />
              <span className="max-w-[110px] truncate">{cat.categoryName}</span>
              <span className="font-mono-num text-[11px] text-[#64748B] dark:text-[#A4B1C4]">
                {cat.sharePct}%
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
};
