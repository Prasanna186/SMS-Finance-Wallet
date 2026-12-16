import { walletDate } from '../../shared/financeEngine';
import { budgetPercent } from '../../shared/monthlyBudget.ts';
import { BudgetHistory } from './BudgetHistory';
import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertOctagon,
  AlertTriangle,
  Bot,
  CheckCircle2,
  Loader2,
  Pencil,
  Plus,
  Sparkles,
  Trash2,
} from 'lucide-react';
import {
  checkBudgetCategoryExceeded,
  getExpenseCategoryBreakdown,
} from '../../shared/financeEngine.ts';
import type {
  AiBudgetAdviceResult,
  AiBudgetCategorySuggestion,
  BudgetRecommendation,
  BudgetRecord,
  CategoryRecord,
  DashboardResponse,
  TransactionRecord,
} from '../../shared/types.ts';
import { api } from '../lib/api.ts';
import {
  formatInrFromPaise,
  formatInrLiveInput,
  parseInrInputToNumber,
} from '../lib/format.ts';

interface BudgetsGoalsViewProps {
  dashboard: DashboardResponse;
  budgets: BudgetRecord[];
  recommendations: BudgetRecommendation[];
  onGoals: () => void;
  categories: CategoryRecord[];
  transactions?: TransactionRecord[];
  hideBalances: boolean;
  onRefresh: () => void;
}

type CategoryFilterMode = 'ALL' | 'WITH_LIMIT' | 'UNBUDGETED';

function toLiveInrText(paise: number): string {
  if (!Number.isFinite(paise) || paise <= 0) return '';
  return formatInrLiveInput(String(Math.round(paise) / 100));
}

export const BudgetsGoalsView: React.FC<BudgetsGoalsViewProps> = ({
  dashboard,
  budgets,
  recommendations,
  onGoals,
  categories,
  transactions,
  hideBalances,
  onRefresh,
}) => {
  const currentMonthKey = walletDate().slice(0, 7);
  const currentMonthLabel = useMemo(() => {
    const [y, m] = currentMonthKey.split('-').map(Number);
    if (!y || !m) return currentMonthKey;
    return new Date(y, m - 1, 1).toLocaleDateString('en-IN', {
      month: 'long',
      year: 'numeric',
    });
  }, [currentMonthKey]);

  const currentBudget =
    budgets.find((b) => b.monthKey === currentMonthKey);

  const [editingBudget, setEditingBudget] = useState(false);
  const [totalLimitInr, setTotalLimitInr] = useState(() =>
    currentBudget ? toLiveInrText(currentBudget.totalLimitPaise) : '50,000'
  );
  const [carryOver, setCarryOver] = useState(currentBudget?.carryOverUnused ?? true);
  const [catLimits, setCatLimits] = useState<Record<string, string>>(() => {
    const map: Record<string, string> = {};
    for (const cl of currentBudget?.categoryLimits ?? []) {
      if (cl.limitPaise > 0) {
        map[cl.categoryId] = toLiveInrText(cl.limitPaise);
      }
    }
    return map;
  });

  // Inline single-category limit editor state
  const [inlineEditCatId, setInlineEditCatId] = useState<string | null>(null);
  const [inlineLimitText, setInlineLimitText] = useState('');
  const [catFilter, setCatFilter] = useState<CategoryFilterMode>('ALL');

  const [showAddCat, setShowAddCat] = useState(false);
  const [newCatName, setNewCatName] = useState('');
  const [newCatKeywords, setNewCatKeywords] = useState('');

  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const [aiStyle, setAiStyle] = useState<'BALANCED' | 'SAVE_MORE' | 'TRIM_EXTRAS'>('BALANCED');
  const [aiCustomFocus, setAiCustomFocus] = useState('');
  const [aiAdvice, setAiAdvice] = useState<AiBudgetAdviceResult | null>(null);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);

  const expenseCategories = useMemo(
    () => categories.filter((c) => c.kind === 'EXPENSE'),
    [categories]
  );

  const recByCategoryId = useMemo(() => {
    const map = new Map<string, BudgetRecommendation>();
    for (const r of recommendations) {
      map.set(r.categoryId, r);
    }
    return map;
  }, [recommendations]);

  // Always compute current calendar month's actual category spend so limits reflect
  // monthly progress accurately regardless of dashboard date preset.
  const currentMonthSpendByCat = useMemo(() => {
    if (transactions) {
      const monthExpenses = transactions.filter(
        (t) => t.type === 'EXPENSE' && t.date.startsWith(currentMonthKey)
      );
      return getExpenseCategoryBreakdown(monthExpenses, categories);
    }
    const map = new Map<string, number>();
    for (const item of dashboard.spendingByCategory) {
      map.set(item.categoryId, item.amountPaise);
    }
    for (const b of dashboard.budgetUtilization.categoryBreakdown) {
      map.set(b.categoryId, b.spentPaise);
    }
    return map;
  }, [
    transactions,
    currentMonthKey,
    categories,
    dashboard.spendingByCategory,
    dashboard.budgetUtilization.categoryBreakdown,
  ]);

  useEffect(() => {
    if (editingBudget) return;
    setTotalLimitInr(
      currentBudget ? toLiveInrText(currentBudget.totalLimitPaise) : '50,000'
    );
    setCarryOver(currentBudget?.carryOverUnused ?? true);
    const map: Record<string, string> = {};
    for (const cl of currentBudget?.categoryLimits ?? []) {
      if (cl.limitPaise > 0) {
        map[cl.categoryId] = toLiveInrText(cl.limitPaise);
      }
    }
    setCatLimits(map);
  }, [currentBudget, editingBudget]);

  const savedLimitMap = useMemo(() => {
    const map = new Map<string, number>();
    for (const cl of currentBudget?.categoryLimits ?? []) {
      if (cl.limitPaise > 0) {
        map.set(cl.categoryId, cl.limitPaise);
      }
    }
    return map;
  }, [currentBudget]);

  const buildEffectiveTotalLimitInr = (
    categoryLimitsPayload: Array<{ categoryId: string; limitInr: number }>
  ): number => {
    const parsedOverall = parseInrInputToNumber(totalLimitInr);
    const allocatedSum = categoryLimitsPayload.reduce((sum, c) => sum + c.limitInr, 0);
    if (currentBudget && currentBudget.totalLimitPaise > 0) {
      return Number.isFinite(parsedOverall) && parsedOverall > 0
        ? parsedOverall
        : currentBudget.totalLimitPaise / 100;
    }
    if (Number.isFinite(parsedOverall) && parsedOverall > 0) {
      return Math.max(parsedOverall, allocatedSum);
    }
    return Math.max(50000, allocatedSum);
  };

  const handleSaveBudget = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setStatusMsg(null);
    const limitNum = parseInrInputToNumber(totalLimitInr);
    if (!Number.isFinite(limitNum) || limitNum <= 0) {
      setError('Enter an overall monthly budget limit greater than ₹0.');
      return;
    }

    const categoryLimits = Object.entries(catLimits)
      .map(([categoryId, val]) => {
        const parsed = parseInrInputToNumber(val);
        return {
          categoryId,
          limitInr: Number.isFinite(parsed) && parsed > 0 ? parsed : 0,
        };
      })
      .filter((c) => c.limitInr > 0);

    setBusy(true);
    try {
      await api.saveBudget({
        name: currentBudget?.name ?? 'Monthly Core Budget',
        monthKey: currentMonthKey,
        totalLimitInr: limitNum,
        carryOverUnused: carryOver,
        categoryLimits,
      });
      setEditingBudget(false);
      setStatusMsg('Monthly budget and category limits updated.');
      onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save monthly budget.');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveSingleCategoryLimit = async (
    categoryId: string,
    categoryName: string,
    limitInr: number
  ) => {
    setError(null);
    setStatusMsg(null);

    const nextMap: Record<string, string> = {};
    for (const [id, paise] of savedLimitMap.entries()) {
      nextMap[id] = toLiveInrText(paise);
    }
    if (limitInr > 0) {
      nextMap[categoryId] = formatInrLiveInput(String(limitInr));
    } else {
      delete nextMap[categoryId];
    }

    const categoryLimits = Object.entries(nextMap)
      .map(([id, val]) => {
        const parsed = parseInrInputToNumber(val);
        return {
          categoryId: id,
          limitInr: Number.isFinite(parsed) && parsed > 0 ? parsed : 0,
        };
      })
      .filter((c) => c.limitInr > 0);

    const overallInr = buildEffectiveTotalLimitInr(categoryLimits);

    setBusy(true);
    try {
      await api.saveBudget({
        name: currentBudget?.name ?? 'Monthly Core Budget',
        monthKey: currentMonthKey,
        totalLimitInr: overallInr,
        carryOverUnused: carryOver,
        categoryLimits,
      });
      setCatLimits(nextMap);
      setTotalLimitInr(formatInrLiveInput(String(overallInr)));
      setInlineEditCatId(null);
      setInlineLimitText('');
      setStatusMsg(
        limitInr > 0
          ? `Set ${categoryName} monthly limit to ${formatInrFromPaise(Math.round(limitInr * 100))}.`
          : `Removed monthly limit for ${categoryName}.`
      );
      onRefresh();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : `Unable to update ${categoryName} limit.`
      );
    } finally {
      setBusy(false);
    }
  };

  const handleSyncOverallToAllocated = async (allocatedPaise: number) => {
    if (allocatedPaise <= 0) return;
    setError(null);
    setStatusMsg(null);

    const categoryLimits = Array.from(savedLimitMap.entries()).map(
      ([categoryId, limitPaise]) => ({
        categoryId,
        limitInr: limitPaise / 100,
      })
    );
    const rollover = Math.max(0,dashboard.budgetUtilization.totalLimitPaise - (currentBudget?.totalLimitPaise ?? 0));
    const nextOverallInr = (allocatedPaise - rollover) / 100;

    setBusy(true);
    try {
      await api.saveBudget({
        name: currentBudget?.name ?? 'Monthly Core Budget',
        monthKey: currentMonthKey,
        totalLimitInr: nextOverallInr,
        carryOverUnused: carryOver,
        categoryLimits,
      });
      setTotalLimitInr(toLiveInrText(allocatedPaise - rollover));
      setStatusMsg(
        `Matched overall monthly cap to ${formatInrFromPaise(allocatedPaise)}.`
      );
      onRefresh();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to sync overall monthly cap.'
      );
    } finally {
      setBusy(false);
    }
  };

  const handleApplyRecommendation = async (rec: BudgetRecommendation) => {
    await handleSaveSingleCategoryLimit(
      rec.categoryId,
      rec.categoryName,
      rec.recommendedLimitPaise / 100
    );
  };

  const handleApplyAllRecommendationsToEditor = () => {
    const next = { ...catLimits };
    for (const rec of recommendations) {
      next[rec.categoryId] = toLiveInrText(rec.recommendedLimitPaise);
    }
    setCatLimits(next);
  };

  const handleRunAiAdvisor = async () => {
    setAiError(null);
    setError(null);
    setStatusMsg(null);
    setAiLoading(true);
    try {
      const res = await api.adviseMonthlyBudget({
        goalStyle: aiStyle,
        customFocus: aiCustomFocus.trim(),
      });
      setAiAdvice(res);
    } catch (err) {
      setAiError(
        err instanceof Error
          ? err.message
          : 'Unable to generate AI monthly budget recommendations right now.'
      );
    } finally {
      setAiLoading(false);
    }
  };

  const handleApplyAiSuggestion = async (item: AiBudgetCategorySuggestion) => {
    await handleSaveSingleCategoryLimit(
      item.categoryId,
      item.categoryName,
      item.suggestedLimitInr
    );
  };

  const handleApplyAllAiPlan = async () => {
    if (!aiAdvice) return;
    setError(null);
    setStatusMsg(null);

    const nextMap: Record<string, string> = {};
    for (const [id, paise] of savedLimitMap.entries()) {
      nextMap[id] = toLiveInrText(paise);
    }
    for (const item of aiAdvice.categorySuggestions) {
      if (item.suggestedLimitInr > 0) {
        nextMap[item.categoryId] = formatInrLiveInput(String(item.suggestedLimitInr));
      }
    }

    const categoryLimits = Object.entries(nextMap)
      .map(([categoryId, val]) => {
        const parsed = parseInrInputToNumber(val);
        return {
          categoryId,
          limitInr: Number.isFinite(parsed) && parsed > 0 ? parsed : 0,
        };
      })
      .filter((c) => c.limitInr > 0);

    const mergedSumInr = categoryLimits.reduce((s, c) => s + c.limitInr, 0);
    const nextOverallInr = Math.max(aiAdvice.overallMonthlyLimitInr, mergedSumInr);

    setBusy(true);
    try {
      await api.saveBudget({
        name: currentBudget?.name ?? 'Monthly Core Budget',
        monthKey: currentMonthKey,
        totalLimitInr: nextOverallInr,
        carryOverUnused: carryOver,
        categoryLimits,
      });
      setCatLimits(nextMap);
      setTotalLimitInr(formatInrLiveInput(String(nextOverallInr)));
      setStatusMsg(
        `Applied AI monthly budget plan (${formatInrFromPaise(Math.round(nextOverallInr * 100))} overall across ${categoryLimits.length} categories).`
      );
      onRefresh();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to apply AI monthly budget plan.'
      );
    } finally {
      setBusy(false);
    }
  };

  const handleCreateCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setStatusMsg(null);
    if (!newCatName.trim()) {
      setError('Enter a category name.');
      return;
    }
    setBusy(true);
    try {
      await api.createCategory({
        name: newCatName.trim(),
        kind: 'EXPENSE',
        color: '#2563EB',
        merchantKeywords: newCatKeywords
          .split(',')
          .map((k) => k.trim())
          .filter(Boolean),
      });
      setNewCatName('');
      setNewCatKeywords('');
      setShowAddCat(false);
      setStatusMsg('Custom category added with auto-tagging keywords.');
      onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create category.');
    } finally {
      setBusy(false);
    }
  };

  const openInlineEditor = (categoryId: string, savedPaise: number, spentPaise: number) => {
    setError(null);
    setStatusMsg(null);
    setInlineEditCatId(categoryId);
    if (savedPaise > 0) {
      setInlineLimitText(toLiveInrText(savedPaise));
    } else {
      const rec = recByCategoryId.get(categoryId);
      if (rec && rec.recommendedLimitPaise > 0) {
        setInlineLimitText(toLiveInrText(rec.recommendedLimitPaise));
      } else if (spentPaise > 0) {
        const roundedRupees = Math.max(500, Math.ceil((spentPaise / 100) * 1.15 / 100) * 100);
        setInlineLimitText(formatInrLiveInput(String(roundedRupees)));
      } else {
        setInlineLimitText('5,000');
      }
    }
  };

  // Build unified list of expense categories with current-month spend + configured limit + meter status
  const categoryRows = useMemo(() => {
    const seen = new Set<string>();
    const items: Array<{
      categoryId: string;
      categoryName: string;
      color: string;
      spentPaise: number;
      savedLimitPaise: number;
      check: ReturnType<typeof checkBudgetCategoryExceeded> | null;
    }> = [];

    for (const cat of expenseCategories) {
      seen.add(cat.id);
      const spentPaise = currentMonthSpendByCat.get(cat.id) ?? 0;
      const savedLimitPaise = savedLimitMap.get(cat.id) ?? 0;
      const check =
        savedLimitPaise > 0
          ? checkBudgetCategoryExceeded({
              categoryId: cat.id,
              categoryName: cat.name,
              limitPaise: savedLimitPaise,
              spentPaise,
              monthKey: currentMonthKey,
            })
          : null;
      items.push({
        categoryId: cat.id,
        categoryName: cat.name,
        color: cat.color || '#64748B',
        spentPaise,
        savedLimitPaise,
        check,
      });
    }

    for (const b of dashboard.budgetUtilization.categoryBreakdown) {
      if (seen.has(b.categoryId)) continue;
      seen.add(b.categoryId);
      const check =
        b.limitPaise > 0
          ? checkBudgetCategoryExceeded({
              categoryId: b.categoryId,
              categoryName: b.categoryName,
              limitPaise: b.limitPaise,
              spentPaise: b.spentPaise,
              monthKey: currentMonthKey,
            })
          : null;
      items.push({
        categoryId: b.categoryId,
        categoryName: b.categoryName,
        color: b.color || '#64748B',
        spentPaise: b.spentPaise,
        savedLimitPaise: b.limitPaise,
        check,
      });
    }

    return items.sort((a, b) => {
      if (a.savedLimitPaise > 0 && b.savedLimitPaise === 0) return -1;
      if (a.savedLimitPaise === 0 && b.savedLimitPaise > 0) return 1;
      if (a.check && b.check) {
        return (
          b.check.utilizationPct - a.check.utilizationPct ||
          b.spentPaise - a.spentPaise
        );
      }
      return b.spentPaise - a.spentPaise || a.categoryName.localeCompare(b.categoryName);
    });
  }, [
    expenseCategories,
    currentMonthSpendByCat,
    savedLimitMap,
    currentMonthKey,
    dashboard.budgetUtilization.categoryBreakdown,
  ]);

  const limitedCount = categoryRows.filter((r) => r.savedLimitPaise > 0).length;
  const unbudgetedCount = categoryRows.length - limitedCount;
  const allocatedTotalPaise = categoryRows.reduce((s, r) => s + r.savedLimitPaise, 0);

  const filteredCategoryRows = useMemo(() => {
    if (catFilter === 'WITH_LIMIT') {
      return categoryRows.filter((r) => r.savedLimitPaise > 0);
    }
    if (catFilter === 'UNBUDGETED') {
      return categoryRows.filter((r) => r.savedLimitPaise === 0);
    }
    return categoryRows;
  }, [categoryRows, catFilter]);

  const exceededChecks = categoryRows
    .map((r) => r.check)
    .filter((c): c is NonNullable<typeof c> => Boolean(c && c.isExceeded));
  const approachingChecks = categoryRows
    .map((r) => r.check)
    .filter((c): c is NonNullable<typeof c> => Boolean(c && c.isApproachingLimit));

  const reached = approachingChecks.filter(c=>c.spentPaise===c.limitPaise);
  const near = approachingChecks.filter(c=>c.spentPaise<c.limitPaise);

  const bulkAllocatedSumInr = useMemo(
    () =>
      Object.values(catLimits).reduce((sum, val) => {
        const parsed = parseInrInputToNumber(val);
        return sum + (Number.isFinite(parsed) && parsed > 0 ? parsed : 0);
      }, 0),
    [catLimits]
  );
  const bulkOverallInr = parseInrInputToNumber(totalLimitInr);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-xl font-semibold text-[#172033] dark:text-[#F3F6FC]">
            Budgets
          </h1>
          <p className="text-sm text-[#64748B] dark:text-[#A4B1C4]">
            Manage limits for {currentMonthLabel}.
          </p>
        </div>
        <div className="flex w-full flex-wrap gap-2 sm:w-auto sm:gap-2.5">
          <button
            type="button"
            onClick={() => setShowAddCat(!showAddCat)}
            className="fw-btn-secondary min-h-[40px] flex-1 px-3 py-2 text-xs sm:flex-initial sm:px-3.5"
          >
            + Category
          </button>
          <button
            type="button"
            onClick={() => setEditingBudget(!editingBudget)}
            className="fw-btn-secondary min-h-[40px] flex-1 px-3 py-2 text-xs sm:flex-initial sm:px-3.5"
          >
            {editingBudget ? 'Close editor' : currentBudget ? 'Edit limits' : 'Set budget'}
          </button>
          <button
            type="button"
            onClick={onGoals}
            className="fw-btn-primary inline-flex min-h-[40px] flex-1 items-center justify-center gap-1.5 px-3 py-2 text-xs sm:flex-initial sm:px-3.5"
          >
            <Plus className="h-3.5 w-3.5" /> Goals
          </button>
        </div>
      </div>

      {!editingBudget && !showAddCat && <BudgetHistory categories={categories} budgets={budgets} transactions={transactions ?? []} today={walletDate()} hidden={hideBalances}/>}

      {statusMsg && (
        <div className="flex items-center gap-2 rounded-[10px] border border-[#12805C]/30 bg-[#12805C]/10 px-4 py-3 text-sm text-[#12805C] dark:border-[#35D399]/30 dark:bg-[#35D399]/10 dark:text-[#35D399]">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{statusMsg}</span>
        </div>
      )}

      {error && (
        <div className="rounded-[10px] border border-[#DC2626]/30 bg-[#DC2626]/10 px-4 py-3 text-sm text-[#DC2626] dark:border-[#F87171]/30 dark:bg-[#F87171]/10 dark:text-[#F87171]">
          {error}
        </div>
      )}

      {showAddCat && (
        <form onSubmit={handleCreateCategory} className="fw-card p-4 sm:p-5">
          <h2 className="font-display mb-3 text-sm font-semibold text-[#172033] dark:text-[#F3F6FC]">
            Create Custom Expense Category
          </h2>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <input
              type="text"
              required
              value={newCatName}
              onChange={(e) => setNewCatName(e.target.value)}
              placeholder="Category name (e.g. Pets, Hobbies)"
              className="fw-input px-3 py-2 text-sm"
            />
            <input
              type="text"
              value={newCatKeywords}
              onChange={(e) => setNewCatKeywords(e.target.value)}
              placeholder="Auto-match keywords (e.g. heads up for tails, petco)"
              className="fw-input px-3 py-2 text-sm"
            />
            <button
              type="submit"
              disabled={busy}
              className="fw-btn-primary px-4 py-2 text-sm disabled:opacity-50"
            >
              Save Category
            </button>
          </div>
        </form>
      )}

      {editingBudget && (
        <form onSubmit={handleSaveBudget} className="fw-card p-4 sm:p-6">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-base font-semibold text-[#172033] dark:text-[#F3F6FC]">
                Monthly Budget & Category Limits ({currentMonthLabel})
              </h2>
              <p className="text-xs text-[var(--fw-text-muted)]">
                Set an overall spending cap and customize monthly limits for any expense
                category.
              </p>
            </div>
            {recommendations.length > 0 && (
              <button
                type="button"
                onClick={handleApplyAllRecommendationsToEditor}
                className="fw-btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs"
              >
                <Sparkles className="h-3.5 w-3.5 text-[var(--fw-secondary)]" />
                Fill Smart Suggestions
              </button>
            )}
          </div>

          <div className="mb-5 grid grid-cols-1 gap-4 border-b border-[var(--fw-border)] pb-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-[#172033] dark:text-[#F3F6FC]">
                Base monthly limit before rollover (INR)
              </label>
              <div className="relative">
                <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-sm font-medium text-[var(--fw-text-muted)]">
                  ₹
                </span>
                <input
                  type="text"
                  inputMode="decimal"
                  required
                  value={totalLimitInr}
                  onChange={(e) => setTotalLimitInr(formatInrLiveInput(e.target.value))}
                  placeholder="50,000"
                  className="fw-input font-mono-num w-full py-2 pr-3 pl-7 text-sm"
                />
              </div>
            </div>
            <div className="flex items-end justify-between gap-3 pb-1.5">
              <label className="inline-flex items-center gap-2 text-sm text-[#172033] dark:text-[#F3F6FC]">
                <input
                  type="checkbox"
                  checked={carryOver}
                  onChange={(e) => setCarryOver(e.target.checked)}
                  className="h-4 w-4 accent-[var(--fw-primary)] dark:accent-[var(--fw-primary)]"
                />
                Roll unused overall funds into next month. Category limits stay fixed.
              </label>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
            {expenseCategories.map((c) => {
              const spentPaise = currentMonthSpendByCat.get(c.id) ?? 0;
              const draftInr = parseInrInputToNumber(catLimits[c.id] ?? '');
              const draftLimitPaise =
                Number.isFinite(draftInr) && draftInr > 0 ? Math.round(draftInr * 100) : 0;
              const draftPct =
                draftLimitPaise > 0
                  ? budgetPercent(spentPaise,draftLimitPaise)
                  : null;

              return (
                <div
                  key={c.id}
                  className="space-y-1.5 rounded-[10px] border border-[var(--fw-border)] p-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex min-w-0 items-center gap-2 text-xs font-semibold text-[#172033] dark:text-[#F3F6FC]">
                      <span
                        className="h-2.5 w-2.5 shrink-0 rounded-full"
                        style={{ backgroundColor: c.color || '#64748B' }}
                      />
                      <span className="truncate">{c.name}</span>
                    </span>
                    <span className="font-mono-num shrink-0 text-[11px] text-[var(--fw-text-muted)]">
                      Spent: {formatInrFromPaise(spentPaise, hideBalances)}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <div className="relative flex-1">
                      <span className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-xs font-medium text-[var(--fw-text-muted)]">
                        ₹
                      </span>
                      <input
                        type="text"
                        inputMode="decimal"
                        aria-label={`Monthly limit for ${c.name}`}
                        placeholder="No limit"
                        value={catLimits[c.id] ?? ''}
                        onChange={(e) =>
                          setCatLimits({
                            ...catLimits,
                            [c.id]: formatInrLiveInput(e.target.value),
                          })
                        }
                        className="fw-input font-mono-num w-full py-1.5 pr-2.5 pl-6 text-xs"
                      />
                    </div>
                    {draftPct !== null && (
                      <span
                        className={`font-mono-num shrink-0 text-[11px] font-semibold ${
                          draftPct >= 90
                            ? 'text-[var(--fw-expense)]'
                            : draftPct >= 70
                              ? 'text-[var(--fw-warning)]'
                              : 'text-[var(--fw-income)]'
                        }`}
                      >
                        {draftPct}%
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-[var(--fw-border)] pt-4">
            <div className="text-xs text-[var(--fw-text-muted)]">
              Allocated category sum:{' '}
              <span className="font-mono-num font-semibold text-[var(--fw-text)]">
                {formatInrFromPaise(Math.round(bulkAllocatedSumInr * 100), hideBalances)}
              </span>
              {Number.isFinite(bulkOverallInr) && bulkOverallInr > 0 && (
                <>
                  {' '}
                  of{' '}
                  <span className="font-mono-num font-medium text-[var(--fw-text)]">
                    {formatInrFromPaise(Math.round(bulkOverallInr * 100), hideBalances)}
                  </span>{' '}
                  overall cap
                  {bulkAllocatedSumInr > bulkOverallInr && (
                    <button
                      type="button"
                      onClick={() =>
                        setTotalLimitInr(
                          formatInrLiveInput(String(Math.round(bulkAllocatedSumInr)))
                        )
                      }
                      className="ml-2 font-medium text-[var(--fw-secondary)] hover:underline"
                    >
                      Match overall cap to sum
                    </button>
                  )}
                </>
              )}
            </div>
            <div className="flex gap-3">
              <button
                type="button"
                onClick={() => setEditingBudget(false)}
                className="fw-btn-secondary px-4 py-2 text-xs"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy}
                className="fw-btn-primary px-4 py-2 text-xs disabled:opacity-50"
              >
                Save Monthly Budget
              </button>
            </div>
          </div>
        </form>
      )}

      {/* Category Spending Limits & Smart Recommendations */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="fw-card p-4 sm:p-6 lg:col-span-7">
          {(() => {
            const totalLimit = dashboard.budgetUtilization.totalLimitPaise;
            const totalSpent = dashboard.budgetUtilization.totalSpentPaise;
            const totalPct = dashboard.budgetUtilization.utilizationPct;
            const isOverallOver = totalLimit > 0 && totalSpent > totalLimit;
            const isOverallNear = !isOverallOver && totalLimit > 0 && totalPct >= 70;
            const overallStatusText =
              totalLimit === 0
                ? 'No overall cap set'
                : isOverallOver
                  ? 'Over budget'
                  : totalPct === 100 ? 'Limit reached' : isOverallNear
                    ? 'Near limit'
                    : 'On track';

            return (
              <div className="mb-5 space-y-3 border-b border-[var(--fw-border)] pb-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <h2 className="font-display text-base font-semibold text-[var(--fw-text)]">
                      {currentMonthLabel} category limits
                    </h2>
                    <p className="mt-0.5 text-xs text-[var(--fw-text-muted)]">
                      {currentMonthLabel} overall spent:{' '}
                      <span className="font-mono-num font-medium text-[var(--fw-text)]">
                        {formatInrFromPaise(totalSpent, hideBalances)}
                      </span>{' '}
                      of{' '}
                      <span className="font-mono-num font-medium text-[var(--fw-text)]">
                        {totalLimit > 0
                          ? formatInrFromPaise(totalLimit, hideBalances)
                          : 'No monthly cap'}
                      </span>
                    </p>
                  </div>
                  <div className="text-right">
                    <span
                      className={`font-mono-num text-xs font-semibold ${
                        totalLimit === 0
                          ? 'text-[var(--fw-text-muted)]'
                          : totalPct >= 90
                            ? 'text-[var(--fw-expense)]'
                            : isOverallNear
                              ? 'text-[var(--fw-warning)]'
                              : 'text-[var(--fw-income)]'
                      }`}
                    >
                      {totalLimit > 0
                        ? `${dashboard.budgetUtilization.utilizationPct}% · ${overallStatusText}`
                        : overallStatusText}
                    </span>
                    <div className="mt-0.5 text-[11px] text-[var(--fw-text-muted)]">
                      Allocated across {limitedCount} of {categoryRows.length} categories:{' '}
                      <span className="font-mono-num font-medium text-[var(--fw-text)]">
                        {formatInrFromPaise(allocatedTotalPaise, hideBalances)}
                      </span>
                    </div>
                  </div>
                </div>

                {totalLimit > 0 && (
                  <div
                    role="progressbar"
                    aria-label="Overall monthly budget utilization"
                    aria-valuenow={Math.min(100, Math.max(0, totalPct))}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    className="relative h-2.5 w-full overflow-hidden rounded-full bg-[var(--fw-surface-subtle)]"
                  >
                    <div
                      className={`h-full rounded-full transition-all duration-300 ease-out ${
                        totalPct >= 90
                          ? 'bg-[var(--fw-expense)]'
                          : isOverallNear
                            ? 'bg-[var(--fw-warning)]'
                            : 'bg-[var(--fw-income)]'
                      }`}
                      style={{ width: `${Math.min(100, Math.max(0, totalPct))}%` }}
                    />
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute top-0 bottom-0 left-[90%] w-px bg-[var(--fw-text-muted)]/35"
                    />
                  </div>
                )}

                {totalLimit > 0 && allocatedTotalPaise > totalLimit && (
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--fw-warning)]">
                    <span>
                      Category limits sum to{' '}
                      <span className="font-mono-num font-semibold">
                        {formatInrFromPaise(allocatedTotalPaise, hideBalances)}
                      </span>
                      , exceeding your overall cap.
                    </span>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleSyncOverallToAllocated(allocatedTotalPaise)}
                      className="font-medium text-[var(--fw-secondary)] hover:underline disabled:opacity-50"
                    >
                      Sync overall cap
                    </button>
                  </div>
                )}

                {categoryRows.length > 0 && (
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <div className="flex items-center gap-4 border-b border-transparent text-xs">
                      {(
                        [
                          { id: 'ALL', label: `All (${categoryRows.length})` },
                          { id: 'WITH_LIMIT', label: `With Limits (${limitedCount})` },
                          { id: 'UNBUDGETED', label: `Needs Limit (${unbudgetedCount})` },
                        ] as Array<{ id: CategoryFilterMode; label: string }>
                      ).map((tab) => {
                        const active = catFilter === tab.id;
                        return (
                          <button
                            key={tab.id}
                            type="button"
                            onClick={() => setCatFilter(tab.id)}
                            className={`border-b-2 pb-1 font-medium transition-colors ${
                              active
                                ? 'border-[var(--fw-secondary)] text-[var(--fw-text)]'
                                : 'border-transparent text-[var(--fw-text-muted)] hover:text-[var(--fw-text)]'
                            }`}
                          >
                            {tab.label}
                          </button>
                        );
                      })}
                    </div>
                    <span className="text-[11px] text-[var(--fw-text-muted)]">
                      Alerts at 50%, 80%, 90% and 100%
                    </span>
                  </div>
                )}
              </div>
            );
          })()}

          {categoryRows.length === 0 ? (
            <div className="py-6 text-center">
              <p className="text-sm text-[var(--fw-text-muted)]">
                No expense categories available yet.
              </p>
              <button
                type="button"
                onClick={() => setShowAddCat(true)}
                className="mt-2 text-xs font-medium text-[var(--fw-secondary)] hover:underline"
              >
                Create your first expense category
              </button>
            </div>
          ) : (
            <div className="space-y-4">
              {(exceededChecks.length > 0 || approachingChecks.length > 0) && (
                <div
                  role="status"
                  className={`flex items-start gap-2.5 rounded-[10px] border px-3.5 py-2.5 text-xs ${
                    exceededChecks.length > 0
                      ? 'border-[#DC2626]/30 bg-[#DC2626]/8 text-[#DC2626] dark:border-[#F87171]/30 dark:bg-[#F87171]/10 dark:text-[#F87171]'
                      : 'border-[#D97706]/30 bg-[#D97706]/8 text-[#D97706] dark:border-[#FBBF24]/30 dark:bg-[#FBBF24]/10 dark:text-[#FBBF24]'
                  }`}
                >
                  {exceededChecks.length > 0 ? (
                    <AlertOctagon className="mt-0.5 h-4 w-4 shrink-0" />
                  ) : (
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                  )}
                  <div className="space-y-0.5">
                    {exceededChecks.length > 0 && (
                      <p className="font-medium">
                        Over budget ·{' '}
                        {exceededChecks
                          .map(
                            (c) =>
                              `${c.categoryName} (+${formatInrFromPaise(c.overagePaise, hideBalances)})`
                          )
                          .join(', ')}
                      </p>
                    )}
                    {reached.length > 0 && (
                      <p className="font-medium text-[var(--fw-expense)]">
                        Limit reached · {reached.map(c=>c.categoryName).join(', ')}
                      </p>
                    )}
                    {near.length > 0 && (
                      <p className="font-medium text-[#D97706] dark:text-[#FBBF24]">
                        Near limit ·{' '}
                        {near
                          .map((c) => `${c.categoryName} (${c.utilizationPct}%)`)
                          .join(', ')}
                      </p>
                    )}
                  </div>
                </div>
              )}

              {filteredCategoryRows.length === 0 ? (
                <p className="py-6 text-center text-xs text-[var(--fw-text-muted)]">
                  {catFilter === 'WITH_LIMIT'
                    ? 'No categories have a custom monthly limit yet. Switch to All to set your first limit.'
                    : 'Every expense category already has a monthly spending limit configured.'}
                </p>
              ) : (
                <div className="divide-y divide-[var(--fw-border)]">
                  {filteredCategoryRows.map((row) => {
                    const isEditingRow = inlineEditCatId === row.categoryId;
                    const draftInr = isEditingRow
                      ? parseInrInputToNumber(inlineLimitText)
                      : Number.NaN;
                    const effectiveLimitPaise = isEditingRow
                      ? Number.isFinite(draftInr) && draftInr > 0
                        ? Math.round(draftInr * 100)
                        : 0
                      : row.savedLimitPaise;

                    const effectiveCheck =
                      effectiveLimitPaise > 0
                        ? checkBudgetCategoryExceeded({
                            categoryId: row.categoryId,
                            categoryName: row.categoryName,
                            limitPaise: effectiveLimitPaise,
                            spentPaise: row.spentPaise,
                            monthKey: currentMonthKey,
                          })
                        : null;

                    const statusText = effectiveCheck
                      ? effectiveCheck.isExceeded
                        ? 'Over budget'
                        : effectiveCheck.utilizationPct === 100 ? 'Limit reached' : effectiveCheck.isApproachingLimit
                          ? 'Near limit'
                          : 'On track'
                      : 'No limit set';

                    const statusToneClass = effectiveCheck
                      ? effectiveCheck.utilizationPct >= 90
                        ? 'text-[var(--fw-expense)]'
                        : effectiveCheck.isApproachingLimit
                          ? 'text-[var(--fw-warning)]'
                          : 'text-[var(--fw-income)]'
                      : 'text-[var(--fw-text-muted)]';

                    const barFillClass = effectiveCheck
                      ? effectiveCheck.utilizationPct >= 90
                        ? 'bg-[var(--fw-expense)]'
                        : effectiveCheck.isApproachingLimit
                          ? 'bg-[var(--fw-warning)]'
                          : 'bg-[var(--fw-income)]'
                      : 'bg-[#CBD5E1] dark:bg-[#334155]';

                    const meterPct = effectiveCheck
                      ? Math.min(100, Math.max(0, effectiveCheck.utilizationPct))
                      : 0;

                    const rec = recByCategoryId.get(row.categoryId);

                    return (
                      <div
                        key={row.categoryId}
                        className="space-y-2.5 py-3.5 first:pt-0 last:pb-0"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                          <div className="flex min-w-0 items-center gap-2">
                            <span
                              className="h-2.5 w-2.5 shrink-0 rounded-full"
                              style={{ backgroundColor: row.color }}
                            />
                            <span className="truncate font-semibold text-[var(--fw-text)]">
                              {row.categoryName}
                            </span>
                            <span className={`font-semibold ${statusToneClass}`}>
                              {effectiveCheck
                                ? `· ${statusText} (${effectiveCheck.utilizationPct}%)`
                                : `· ${statusText}`}
                            </span>
                          </div>

                          <div className="flex items-center gap-3">
                            <span className="font-mono-num text-[var(--fw-text-muted)]">
                              {effectiveCheck ? (
                                <>
                                  {formatInrFromPaise(row.spentPaise, hideBalances)} /{' '}
                                  {formatInrFromPaise(effectiveLimitPaise, hideBalances)} ·{' '}
                                  {effectiveCheck.isExceeded ? (
                                    <span className="font-medium text-[var(--fw-expense)]">
                                      Over by{' '}
                                      {formatInrFromPaise(
                                        effectiveCheck.overagePaise,
                                        hideBalances
                                      )}
                                    </span>
                                  ) : (
                                    <span>
                                      Remaining:{' '}
                                      {formatInrFromPaise(
                                        Math.max(0, effectiveCheck.remainingPaise),
                                        hideBalances
                                      )}
                                    </span>
                                  )}
                                </>
                              ) : (
                                <>
                                  Spent:{' '}
                                  <span className="font-medium text-[var(--fw-text)]">
                                    {formatInrFromPaise(row.spentPaise, hideBalances)}
                                  </span>
                                </>
                              )}
                            </span>

                            {!isEditingRow && (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() =>
                                  openInlineEditor(
                                    row.categoryId,
                                    row.savedLimitPaise,
                                    row.spentPaise
                                  )
                                }
                                className="inline-flex items-center gap-1 font-medium text-[var(--fw-secondary)] hover:underline disabled:opacity-50"
                              >
                                <Pencil className="h-3 w-3" />
                                {row.savedLimitPaise > 0 ? 'Edit' : 'Set Limit'}
                              </button>
                            )}
                          </div>
                        </div>

                        <div
                          role="progressbar"
                          aria-label={`${row.categoryName} monthly spending meter`}
                          aria-valuenow={meterPct}
                          aria-valuemin={0}
                          aria-valuemax={100}
                          className="relative h-2.5 w-full overflow-hidden rounded-full bg-[var(--fw-surface-subtle)]"
                        >
                          <div
                            className={`h-full rounded-full transition-all duration-300 ease-out ${barFillClass}`}
                            style={{ width: `${meterPct}%` }}
                          />
                          {effectiveCheck && (
                            <span
                              aria-hidden="true"
                              className="pointer-events-none absolute top-0 bottom-0 left-[90%] w-px bg-[var(--fw-text-muted)]/35"
                            />
                          )}
                        </div>

                        {isEditingRow && (
                          <div className="space-y-2.5 rounded-[10px] bg-[var(--fw-surface-subtle)]/75 p-3">
                            <div className="flex flex-wrap items-center gap-2">
                              <label className="text-[11px] font-medium text-[var(--fw-text)]">
                                Monthly Limit (INR):
                              </label>
                              <div className="relative w-36">
                                <span className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-xs font-medium text-[var(--fw-text-muted)]">
                                  ₹
                                </span>
                                <input
                                  type="text"
                                  inputMode="decimal"
                                  autoFocus
                                  aria-label={`Custom monthly limit for ${row.categoryName}`}
                                  value={inlineLimitText}
                                  onChange={(e) =>
                                    setInlineLimitText(formatInrLiveInput(e.target.value))
                                  }
                                  onKeyDown={(e) => {
                                    if (e.key === 'Enter') {
                                      e.preventDefault();
                                      const parsed = parseInrInputToNumber(inlineLimitText);
                                      if (Number.isFinite(parsed) && parsed > 0) {
                                        void handleSaveSingleCategoryLimit(
                                          row.categoryId,
                                          row.categoryName,
                                          parsed
                                        );
                                      }
                                    } else if (e.key === 'Escape') {
                                      setInlineEditCatId(null);
                                      setInlineLimitText('');
                                    }
                                  }}
                                  placeholder="e.g. 12,000"
                                  className="fw-input font-mono-num w-full py-1.5 pr-2.5 pl-6 text-xs"
                                />
                              </div>

                              <button
                                type="button"
                                disabled={
                                  busy ||
                                  !Number.isFinite(draftInr) ||
                                  draftInr <= 0
                                }
                                onClick={() => {
                                  if (Number.isFinite(draftInr) && draftInr > 0) {
                                    void handleSaveSingleCategoryLimit(
                                      row.categoryId,
                                      row.categoryName,
                                      draftInr
                                    );
                                  }
                                }}
                                className="fw-btn-primary px-3 py-1.5 text-xs disabled:opacity-50"
                              >
                                Save Limit
                              </button>

                              {row.savedLimitPaise > 0 && (
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() =>
                                    void handleSaveSingleCategoryLimit(
                                      row.categoryId,
                                      row.categoryName,
                                      0
                                    )
                                  }
                                  className="inline-flex items-center gap-1 rounded-[8px] px-2.5 py-1.5 text-xs font-medium text-[var(--fw-expense)] hover:bg-[var(--fw-expense)]/10 disabled:opacity-50"
                                >
                                  <Trash2 className="h-3 w-3" />
                                  Remove
                                </button>
                              )}

                              <button
                                type="button"
                                onClick={() => {
                                  setInlineEditCatId(null);
                                  setInlineLimitText('');
                                }}
                                className="fw-btn-secondary px-2.5 py-1.5 text-xs"
                              >
                                Cancel
                              </button>
                            </div>

                            <div className="flex flex-wrap items-center gap-3 text-[11px] text-[var(--fw-text-muted)]">
                              <span>
                                Meter previews live as you adjust the monthly limit.
                              </span>
                              {rec && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setInlineLimitText(
                                      toLiveInrText(rec.recommendedLimitPaise)
                                    )
                                  }
                                  className="font-medium text-[var(--fw-secondary)] hover:underline"
                                >
                                  Use suggested (
                                  {formatInrFromPaise(
                                    rec.recommendedLimitPaise,
                                    hideBalances
                                  )}
                                  )
                                </button>
                              )}
                              {row.spentPaise > 0 && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    const buffered = Math.max(
                                      500,
                                      Math.ceil((row.spentPaise / 100) * 1.15 / 100) * 100
                                    );
                                    setInlineLimitText(
                                      formatInrLiveInput(String(buffered))
                                    );
                                  }}
                                  className="font-medium text-[var(--fw-secondary)] hover:underline"
                                >
                                  Set +15% buffer above spend
                                </button>
                              )}
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>

        <div className="space-y-6 lg:col-span-5">
          {/* AI Monthly Budget Advisor */}
          <div className="fw-card p-4 sm:p-6">
            <div className="mb-4 flex items-start justify-between gap-2">
              <div className="flex items-start gap-2.5">
                <Bot className="mt-0.5 h-5 w-5 shrink-0 text-[var(--fw-secondary)]" />
                <div>
                  <h2 className="font-display text-base font-semibold text-[#172033] dark:text-[#F3F6FC]">
                    AI Monthly Budget Advisor
                  </h2>
                  <p className="mt-0.5 text-xs text-[var(--fw-text-muted)]">
                    Analyzes your multi-month spending habits, income, and recurring bills to
                    tailor category limits in INR.
                  </p>
                </div>
              </div>
            </div>

            <div className="space-y-3">
              <div className="flex flex-wrap gap-2">
                {(
                  [
                    { id: 'BALANCED', label: 'Balanced' },
                    { id: 'SAVE_MORE', label: 'Maximize Savings' },
                    { id: 'TRIM_EXTRAS', label: 'Trim Discretionary' },
                  ] as Array<{
                    id: 'BALANCED' | 'SAVE_MORE' | 'TRIM_EXTRAS';
                    label: string;
                  }>
                ).map((mode) => {
                  const active = aiStyle === mode.id;
                  return (
                    <button
                      key={mode.id}
                      type="button"
                      disabled={aiLoading}
                      onClick={() => setAiStyle(mode.id)}
                      className={`rounded-[8px] border px-2.5 py-1.5 text-xs font-medium transition-colors ${
                        active
                          ? 'border-[var(--fw-secondary)] bg-[var(--fw-secondary)]/10 text-[var(--fw-secondary)]'
                          : 'border-[var(--fw-border)] text-[var(--fw-text-muted)] hover:text-[var(--fw-text)]'
                      }`}
                    >
                      {mode.label}
                    </button>
                  );
                })}
              </div>

              <div className="flex flex-col gap-2 sm:flex-row">
                <input
                  type="text"
                  maxLength={240}
                  value={aiCustomFocus}
                  onChange={(e) => setAiCustomFocus(e.target.value)}
                  placeholder="Optional focus (e.g. cut food delivery, save ₹20k/mo)"
                  className="fw-input flex-1 px-3 py-2 text-xs"
                />
                <button
                  type="button"
                  disabled={aiLoading || expenseCategories.length === 0}
                  onClick={() => void handleRunAiAdvisor()}
                  className="fw-btn-primary inline-flex shrink-0 items-center justify-center gap-1.5 px-3.5 py-2 text-xs disabled:opacity-50"
                >
                  {aiLoading ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      Analyzing...
                    </>
                  ) : (
                    <>
                      <Sparkles className="h-3.5 w-3.5" />
                      {aiAdvice ? 'Refresh Advice' : 'Suggest Limits'}
                    </>
                  )}
                </button>
              </div>

              {aiError && (
                <div
                  role="alert"
                  className="rounded-[10px] border border-[#DC2626]/30 bg-[#DC2626]/10 px-3 py-2.5 text-xs text-[#DC2626] dark:border-[#F87171]/30 dark:bg-[#F87171]/10 dark:text-[#F87171]"
                >
                  {aiError}
                </div>
              )}

              {aiAdvice && (
                <div className="space-y-4 pt-1">
                  <div className="space-y-2.5 rounded-[12px] bg-[var(--fw-surface-subtle)]/75 p-3.5">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div>
                        <span className="text-[var(--fw-text-muted)]">Suggested Cap: </span>
                        <span className="font-mono-num font-semibold text-[var(--fw-text)]">
                          {formatInrFromPaise(
                            aiAdvice.overallMonthlyLimitInr * 100,
                            hideBalances
                          )}
                          /mo
                        </span>
                      </div>
                      <div>
                        <span className="text-[var(--fw-text-muted)]">Est. Savings: </span>
                        <span className="font-mono-num font-semibold text-[var(--fw-income)]">
                          {formatInrFromPaise(
                            aiAdvice.targetSavingsInr * 100,
                            hideBalances
                          )}
                          /mo
                        </span>
                      </div>
                    </div>

                    <p className="text-xs leading-relaxed text-[var(--fw-text)]">
                      {aiAdvice.summary}
                    </p>

                    {aiAdvice.spendingInsights.length > 0 && (
                      <ul className="space-y-1 border-t border-[var(--fw-border)] pt-2 text-[11px] text-[var(--fw-text-muted)]">
                        {aiAdvice.spendingInsights.map((insight, idx) => (
                          <li key={idx} className="flex items-start gap-1.5">
                            <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--fw-secondary)]" />
                            <span>{insight}</span>
                          </li>
                        ))}
                      </ul>
                    )}

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleApplyAllAiPlan()}
                        className="fw-btn-primary px-3 py-1.5 text-xs disabled:opacity-50"
                      >
                        Apply Full AI Plan
                      </button>
                      <button
                        type="button"
                        onClick={() => setAiAdvice(null)}
                        className="text-[11px] text-[var(--fw-text-muted)] hover:underline"
                      >
                        Dismiss
                      </button>
                    </div>
                  </div>

                  <div className="divide-y divide-[var(--fw-border)]">
                    {aiAdvice.categorySuggestions.map((item) => {
                      const savedPaise = savedLimitMap.get(item.categoryId) ?? 0;
                      const isAlreadyApplied =
                        savedPaise > 0 &&
                        Math.round(savedPaise / 100) === item.suggestedLimitInr;
                      const prioLabel =
                        item.priority === 'HIGH'
                          ? 'High impact'
                          : item.priority === 'LOW'
                            ? 'Essential'
                            : 'Moderate';
                      const prioTone =
                        item.priority === 'HIGH'
                          ? 'text-[var(--fw-warning)]'
                          : item.priority === 'LOW'
                            ? 'text-[var(--fw-text-muted)]'
                            : 'text-[var(--fw-secondary)]';

                      return (
                        <div
                          key={item.categoryId}
                          className="space-y-1.5 py-3 first:pt-0 last:pb-0"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                            <span className="font-semibold text-[var(--fw-text)]">
                              {item.categoryName}{' '}
                              <span className={`font-medium ${prioTone}`}>
                                · {prioLabel}
                              </span>
                            </span>
                            <span className="font-mono-num font-semibold text-[var(--fw-income)]">
                              {formatInrFromPaise(
                                item.suggestedLimitInr * 100,
                                hideBalances
                              )}
                              /mo
                            </span>
                          </div>

                          <div className="flex flex-wrap items-center gap-3 font-mono-num text-[11px] text-[var(--fw-text-muted)]">
                            <span>
                              3M Avg:{' '}
                              {formatInrFromPaise(
                                item.recentMonthlyAvgInr * 100,
                                hideBalances
                              )}
                            </span>
                            <span>
                              This month:{' '}
                              {formatInrFromPaise(
                                item.currentMonthSpentInr * 100,
                                hideBalances
                              )}
                            </span>
                            {item.currentLimitInr > 0 && (
                              <span>
                                Current:{' '}
                                {formatInrFromPaise(
                                  item.currentLimitInr * 100,
                                  hideBalances
                                )}
                              </span>
                            )}
                          </div>

                          <p className="text-xs leading-relaxed text-[var(--fw-text-muted)]">
                            {item.rationale}
                          </p>

                          <div className="pt-0.5">
                            {isAlreadyApplied ? (
                              <span className="inline-flex items-center gap-1 text-xs font-medium text-[var(--fw-income)]">
                                <CheckCircle2 className="h-3.5 w-3.5" />
                                Applied to budget
                              </span>
                            ) : (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => void handleApplyAiSuggestion(item)}
                                className="text-xs font-medium text-[var(--fw-secondary)] hover:underline disabled:opacity-50"
                              >
                                Apply{' '}
                                {formatInrFromPaise(item.suggestedLimitInr * 100)} Limit
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Deterministic 3-Month Average Suggestions */}
          <div className="fw-card p-4 sm:p-6">
            <div className="mb-4 flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-[var(--fw-secondary)] dark:text-[var(--fw-secondary)]" />
              <h2 className="font-display text-base font-semibold text-[#172033] dark:text-[#F3F6FC]">
                3-Month Average Benchmarks
              </h2>
            </div>
            {recommendations.length === 0 ? (
              <p className="text-xs text-[#64748B] dark:text-[#A4B1C4]">
                Record at least one month of expenses to receive historical average benchmarks.
              </p>
            ) : (
              <div className="divide-y divide-[#E2E8F0] dark:divide-[#26364D]">
                {recommendations.map((rec) => (
                  <div key={rec.categoryId} className="space-y-2 py-3.5 first:pt-0 last:pb-0">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-[#172033] dark:text-[#F3F6FC]">
                        {rec.categoryName}
                      </span>
                      <span className="fw-text-income font-mono-num font-medium">
                        Suggested:{' '}
                        {formatInrFromPaise(rec.recommendedLimitPaise, hideBalances)}
                      </span>
                    </div>
                    <p className="text-xs leading-relaxed text-[#64748B] dark:text-[#A4B1C4]">
                      {rec.explanation}
                    </p>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleApplyRecommendation(rec)}
                      className="text-xs font-medium text-[var(--fw-secondary)] hover:underline disabled:opacity-50 dark:text-[var(--fw-secondary)]"
                    >
                      Apply {formatInrFromPaise(rec.recommendedLimitPaise)} Limit
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

    </div>
  );
};
