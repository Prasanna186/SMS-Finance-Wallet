import React, { useEffect, useRef, useState } from 'react';
import { CheckCircle2, IndianRupee, Pencil, X } from 'lucide-react';
import type { CategoryRecord, UserProfile } from '../../shared/types.ts';
import { api } from '../lib/api.ts';
import {
  formatInrFromPaise,
  formatInrLiveInput,
  formatInrScaleSummary,
  parseInrInputToNumber,
} from '../lib/format.ts';

interface IncomeQuickSetupBannerProps {
  user: UserProfile;
  periodIncomePaise: number;
  hideBalances: boolean;
  incomeCategories: CategoryRecord[];
  preferredAccountId: string;
  onEnsureAccountId: () => Promise<string>;
  onUserUpdated: (user: UserProfile) => void;
  onRefresh: () => Promise<void> | void;
  forceOpenSignal?: number;
}

const INR_PRESETS = [30000, 50000, 100000, 200000, 500000];

export const IncomeQuickSetupBanner: React.FC<IncomeQuickSetupBannerProps> = ({
  user,
  periodIncomePaise,
  hideBalances,
  incomeCategories,
  preferredAccountId,
  onEnsureAccountId,
  onUserUpdated,
  onRefresh,
  forceOpenSignal = 0,
}) => {
  const configuredPaise = user.preferences.monthlyIncomeTargetPaise;
  const needsOnboarding = configuredPaise <= 0;

  const [dismissed, setDismissed] = useState(false);
  const [expanded, setExpanded] = useState(needsOnboarding);
  const [formattedInput, setFormattedInput] = useState(() =>
    configuredPaise > 0 ? formatInrLiveInput(String(Math.round(configuredPaise / 100))) : ''
  );
  const [alsoLogEntry, setAlsoLogEntry] = useState(periodIncomePaise === 0);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (configuredPaise > 0) {
      setFormattedInput(formatInrLiveInput(String(Math.round(configuredPaise / 100))));
    } else {
      setExpanded(true);
      setDismissed(false);
    }
  }, [configuredPaise]);

  useEffect(() => {
    setAlsoLogEntry(periodIncomePaise === 0);
  }, [periodIncomePaise]);

  useEffect(() => {
    if (forceOpenSignal > 0) {
      setDismissed(false);
      setExpanded(true);
      setFeedback(null);
      setError(null);
      requestAnimationFrame(() => inputRef.current?.focus());
    }
  }, [forceOpenSignal]);

  const parsedRupees = parseInrInputToNumber(formattedInput);
  const isValidAmount = Number.isFinite(parsedRupees) && parsedRupees > 0;
  const scalePreview = isValidAmount ? formatInrScaleSummary(parsedRupees) : '';

  const handleFormattedChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const rawValue = e.target.value;
    const selectionStart = e.target.selectionStart ?? rawValue.length;
    const tokensBeforeCursor = rawValue
      .slice(0, selectionStart)
      .replace(/[^0-9.]/g, '').length;

    const nextFormatted = formatInrLiveInput(rawValue);
    setFormattedInput(nextFormatted);
    setError(null);
    setFeedback(null);

    requestAnimationFrame(() => {
      const el = inputRef.current;
      if (!el) return;
      let count = 0;
      let nextPos = 0;
      while (nextPos < nextFormatted.length && count < tokensBeforeCursor) {
        if (/[0-9.]/.test(nextFormatted[nextPos])) {
          count++;
        }
        nextPos++;
      }
      el.setSelectionRange(nextPos, nextPos);
    });
  };

  const applyPreset = (amount: number) => {
    setFormattedInput(formatInrLiveInput(String(amount)));
    setError(null);
    setFeedback(null);
    requestAnimationFrame(() => inputRef.current?.focus());
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setFeedback(null);

    if (!isValidAmount) {
      setError('Enter a monthly income greater than ₹0.');
      return;
    }

    setBusy(true);
    try {
      const targetPaise = Math.round(parsedRupees * 100);
      const res = await api.updateMe({
        preferences: { monthlyIncomeTargetPaise: targetPaise },
      });
      onUserUpdated(res.user);

      if (alsoLogEntry) {
        const accountId = preferredAccountId || (await onEnsureAccountId());
        const salaryCategory =
          incomeCategories.find((c) => c.name.toLowerCase().includes('salary')) ??
          incomeCategories[0];
        await api.createTransaction({
          type: 'INCOME',
          amountInr: parsedRupees,
          date: new Date().toISOString().slice(0, 10),
          accountId,
          categoryId: salaryCategory?.id,
          merchant: 'Monthly Income',
          description: 'Monthly income setup (INR)',
          paymentMethod: 'Bank Credit',
        });
      }

      setFeedback(
        `Saved monthly income baseline: ₹${parsedRupees.toLocaleString('en-IN')}/mo${
          alsoLogEntry ? ' and added to this month’s ledger' : ''
        }.`
      );
      setExpanded(false);
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save monthly income.');
    } finally {
      setBusy(false);
    }
  };

  if (dismissed && !feedback) {
    return null;
  }

  // Compact configured strip
  if (!expanded && configuredPaise > 0) {
    return (
      <section
        aria-label="Monthly Income Quick Setup"
        className="fw-card flex flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-5"
      >
        <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 text-xs sm:text-sm">
          <span className="font-medium text-[#172033] dark:text-[#F3F6FC]">
            Monthly Income Baseline
          </span>
          <span aria-hidden="true" className="text-[#CBD5E1] dark:text-[#334155]">
            ·
          </span>
          <span className="fw-text-income font-mono-num font-semibold">
            {formatInrFromPaise(configuredPaise, hideBalances)} / month
          </span>
          {!hideBalances && (
            <>
              <span aria-hidden="true" className="hidden text-[#CBD5E1] sm:inline dark:text-[#334155]">
                ·
              </span>
              <span className="hidden text-xs text-[#64748B] sm:inline dark:text-[#A4B1C4]">
                {formatInrScaleSummary(configuredPaise / 100)}
              </span>
            </>
          )}
          {feedback && (
            <span className="inline-flex items-center gap-1 text-xs font-medium text-[#12805C] dark:text-[#35D399]">
              <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
              {feedback}
            </span>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setExpanded(true);
              setFeedback(null);
              requestAnimationFrame(() => inputRef.current?.focus());
            }}
            className="fw-btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs whitespace-nowrap shrink-0"
          >
            <Pencil className="h-3.5 w-3.5" />
            Update Income (₹)
          </button>
          <button
            type="button"
            onClick={() => {
              setFeedback(null);
              setDismissed(true);
            }}
            aria-label="Dismiss monthly income bar"
            className="inline-flex h-8 w-8 items-center justify-center rounded-[8px] text-[#64748B] transition-colors hover:bg-[#EEF2F9] hover:text-[#172033] dark:text-[#A4B1C4] dark:hover:bg-[#16243A] dark:hover:text-[#F3F6FC]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </section>
    );
  }

  return (
    <section
      aria-label="Monthly Income Onboarding Setup"
      className="fw-card border-[#12805C]/30 bg-gradient-to-br from-[#12805C]/[0.06] via-[#FFFFFF] to-[var(--fw-secondary)]/[0.04] p-5 sm:p-6 dark:border-[#35D399]/30 dark:from-[#35D399]/[0.08] dark:via-[#101C2E] dark:to-[var(--fw-secondary)]/[0.05]"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="max-w-2xl">
          <p className="text-xs font-medium text-[#12805C] dark:text-[#35D399]">
            {needsOnboarding ? 'Quick Setup · Step 1 of Your INR Profile' : 'Quick Income Update · INR'}
          </p>
          <h2 className="font-display mt-1 text-lg font-semibold text-[#172033] text-balance dark:text-[#F3F6FC]">
            {needsOnboarding
              ? 'What is your monthly income in Indian Rupees (₹)?'
              : 'Update your monthly income in Indian Rupees (₹)'}
          </h2>
          <p className="mt-1 text-xs leading-relaxed text-[#64748B] dark:text-[#A4B1C4]">
            Numbers format automatically in the Indian numbering system (Lakhs &amp; Crores) as you type to calibrate your monthly savings rate and budgets.
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            if (needsOnboarding) {
              setDismissed(true);
            } else {
              setExpanded(false);
            }
          }}
          className="inline-flex items-center gap-1 rounded-[8px] px-2.5 py-1.5 text-xs font-medium text-[#64748B] transition-colors hover:bg-[#EEF2F9] hover:text-[#172033] whitespace-nowrap shrink-0 dark:text-[#A4B1C4] dark:hover:bg-[#16243A] dark:hover:text-[#F3F6FC]"
        >
          <X className="h-3.5 w-3.5" />
          {needsOnboarding ? 'Skip for now' : 'Cancel'}
        </button>
      </div>

      {error && (
        <div className="mt-3 rounded-[10px] border border-[#DC2626]/30 bg-[#DC2626]/10 px-3 py-2 text-xs text-[#DC2626] dark:border-[#F87171]/30 dark:bg-[#F87171]/10 dark:text-[#F87171]">
          {error}
        </div>
      )}

      <form onSubmit={handleSave} className="mt-4 space-y-3.5">
        <div className="flex flex-col gap-3 md:flex-row md:items-end">
          <div className="flex-1">
            <label
              htmlFor="onboarding-inr-income"
              className="mb-1.5 block text-xs font-medium text-[#172033] dark:text-[#F3F6FC]"
            >
              Monthly Take-Home Income (₹ INR)
            </label>
            <div className="relative">
              <IndianRupee className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[#12805C] dark:text-[#35D399]" />
              <input
                ref={inputRef}
                id="onboarding-inr-income"
                type="text"
                inputMode="decimal"
                autoComplete="off"
                value={formattedInput}
                onChange={handleFormattedChange}
                placeholder="e.g. 1,25,000"
                className="fw-input font-mono-num w-full py-2.5 pr-4 pl-9 text-base font-semibold tracking-tight"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={busy || !isValidAmount}
            className="fw-btn-accent inline-flex h-[44px] items-center justify-center gap-2 px-5 text-sm font-medium whitespace-nowrap shrink-0 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <CheckCircle2 className="h-4 w-4" />
            {busy ? 'Saving...' : 'Save Monthly Income'}
          </button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="mr-1 text-xs text-[#64748B] dark:text-[#A4B1C4]">Quick pick:</span>
            {INR_PRESETS.map((preset) => {
              const isSelected = isValidAmount && Math.round(parsedRupees) === preset;
              return (
                <button
                  key={preset}
                  type="button"
                  onClick={() => applyPreset(preset)}
                  className={`font-mono-num rounded-[8px] border px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    isSelected
                      ? 'border-[#12805C] bg-[#12805C]/12 text-[#12805C] dark:border-[#35D399] dark:bg-[#35D399]/15 dark:text-[#35D399]'
                      : 'border-[#E2E8F0] bg-white text-[#172033] hover:bg-[#EEF2F9] dark:border-[#26364D] dark:bg-[#101C2E] dark:text-[#F3F6FC] dark:hover:bg-[#16243A]'
                  }`}
                >
                  ₹{preset.toLocaleString('en-IN')}
                </button>
              );
            })}
          </div>

          {scalePreview && (
            <div className="font-mono-num text-xs font-medium text-[#12805C] dark:text-[#35D399]">
              {scalePreview}
            </div>
          )}
        </div>

        <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-[#64748B] select-none dark:text-[#A4B1C4]">
          <input
            type="checkbox"
            checked={alsoLogEntry}
            onChange={(e) => setAlsoLogEntry(e.target.checked)}
            className="h-4 w-4 rounded border-[#CBD5E1] accent-[#12805C] dark:border-[#334155] dark:accent-[#35D399]"
          />
          <span>Also record this amount as this month’s income entry</span>
        </label>
      </form>
    </section>
  );
};
