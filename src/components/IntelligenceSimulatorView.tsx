import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Bot,
  CalendarClock,
  ChevronRight,
  Compass,
  Lightbulb,
  Repeat,
  Send,
  Sparkles,
  Trash2,
} from 'lucide-react';
import type {
  DashboardResponse,
  FinancialInsight,
  ForecastSummary,
  LoanRecord,
  RecurringPaymentRecord,
  ScenarioInput,
  ScenarioResult,
  ScenarioType,
} from '../../shared/types.ts';
import { projectRecurringPaymentsOntoForecast, type ForecastHorizonOption, type RecurringProjectionFilter } from '../../shared/cashFlowProjection.ts';
import { api } from '../lib/api.ts';
import { formatInrFromPaise, formatShortDate } from '../lib/format.ts';
import { ForecastLineChart, ScenarioCompareChart } from './Charts.tsx';

interface IntelligenceSimulatorViewProps {
  loanRevision?: number;
  insights: FinancialInsight[];
  forecast: ForecastSummary;
  recurringPayments?: RecurringPaymentRecord[];
  monthlySeries?: DashboardResponse['monthlySeries'];
  monthlyIncomeTargetPaise?: number;
  savedScenarios: ScenarioResult[];
  hideBalances: boolean;
  dateFormat: 'DD/MM/YYYY' | 'YYYY-MM-DD';
  onInspectInsight: (insight: FinancialInsight) => void;
  onRefreshScenarios: () => void;
}

const QUICK_QUESTIONS = [
  'How much did I spend this month and where did most of it go?',
  'Can I afford a ₹65,000 laptop right now?',
  'What are my largest recurring expenses annually?',
  'How can I increase my monthly savings rate?',
];

const SCENARIO_OPTIONS: Array<{ value: ScenarioType; label: string; defaultName: string }> = [
  { value: 'MAJOR_PURCHASE', label: 'Major Purchase', defaultName: 'Buy a ₹65,000 Laptop' },
  { value: 'SALARY_CHANGE', label: 'Salary Change (%)', defaultName: '20% Salary Increment' },
  { value: 'JOB_GAP', label: 'Job Change / No Salary', defaultName: '2-Month Career Break' },
  { value: 'RELOCATION', label: 'City Relocation', defaultName: 'Move to Bengaluru (+Rent)' },
  { value: 'SAVINGS_BOOST', label: 'Monthly Savings Boost', defaultName: 'Save ₹5,000 Extra/mo' },
  { value: 'NEW_EMI', label: 'New Loan / EMI', defaultName: '₹10,000 Monthly EMI' },
  { value: 'VACATION', label: 'Travel / Vacation', defaultName: '₹40,000 Ladakh Trip' },
];

export const IntelligenceSimulatorView: React.FC<IntelligenceSimulatorViewProps> = ({
  loanRevision,
  insights,
  forecast,
  recurringPayments = [],
  monthlySeries = [],
  monthlyIncomeTargetPaise = 0,
  savedScenarios,
  hideBalances,
  dateFormat,
  onInspectInsight,
  onRefreshScenarios,
}) => {
  const [forecastHorizon, setForecastHorizon] = useState<ForecastHorizonOption>('90D');
  const [recurringFilter, setRecurringFilter] = useState<RecurringProjectionFilter>('ALL_ACTIVE');
  const [includeLoans, setIncludeLoans] = useState(true);
  const [loans, setLoans] = useState<LoanRecord[]>([]);
  const [loanStatus, setLoanStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [loanReload, setLoanReload] = useState(0);
  const [question, setQuestion] = useState('');
  const [chatHistory, setChatHistory] = useState<
    Array<{ role: 'user' | 'assistant'; text: string; facts?: string[]; error?: boolean }>
  >([]);
  const [asking, setAsking] = useState(false);

  const [scenarioType, setScenarioType] = useState<ScenarioType>('MAJOR_PURCHASE');
  const [scenarioName, setScenarioName] = useState('Buy a ₹65,000 Laptop');
  const [amountInr, setAmountInr] = useState('65000');
  const [monthlyDeltaInr, setMonthlyDeltaInr] = useState('10000');
  const [salaryChangePct, setSalaryChangePct] = useState('20');
  const [durationMonths, setDurationMonths] = useState('6');
  const [activeResult, setActiveResult] = useState<ScenarioResult | null>(
    savedScenarios[0] ?? null
  );
  const [simulating, setSimulating] = useState(false);
  const [simError, setSimError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoanStatus('loading');
    api.getLoans().then(data => {
      if (active) { setLoans(data); setLoanStatus('ready'); }
    }).catch(() => {
      if (active) { setLoans([]); setLoanStatus('error'); }
    });
    return () => { active = false; };
  }, [loanReload, loanRevision]);

  useEffect(() => {
    if (!activeResult && savedScenarios.length > 0) {
      setActiveResult(savedScenarios[0]);
    }
  }, [activeResult, savedScenarios]);

  const projectedForecast = useMemo(
    () =>
      projectRecurringPaymentsOntoForecast(forecast, recurringPayments, {
        horizon: forecastHorizon,
        filterMode: recurringFilter,
        monthlySeries,
        monthlyIncomeTargetPaise,
        loans: includeLoans ? loans : [],
      }),
    [
      forecast,
      recurringPayments,
      forecastHorizon,
      recurringFilter,
      monthlySeries,
      monthlyIncomeTargetPaise,
      includeLoans,
      loans,
    ]
  );

  const handleAsk = async (qText?: string) => {
    const q = (qText ?? question).trim();
    if (!q || asking) return;
    setQuestion('');
    setChatHistory((prev) => [...prev, { role: 'user', text: q }]);
    setAsking(true);
    try {
      const res = await api.askAssistant(q);
      setChatHistory((prev) => [
        ...prev,
        { role: 'assistant', text: res.answer, facts: res.groundedFacts },
      ]);
    } catch (err) {
      setChatHistory((prev) => [
        ...prev,
        {
          role: 'assistant',
          text:
            err instanceof Error
              ? err.message
              : 'Unable to reach AI assistant. Verify GEMINI_API_KEY in Settings > Secrets.',
          error: true,
        },
      ]);
    } finally {
      setAsking(false);
    }
  };

  const handleRunSimulation = async (save: boolean) => {
    setSimError(null);
    setSimulating(true);
    try {
      const payload: {
        name: string;
        scenarioType: ScenarioInput['scenarioType'];
        amountInr?: number;
        monthlyDeltaInr?: number;
        durationMonths?: number;
        salaryChangePct?: number;
        save: boolean;
      } = {
        name: scenarioName.trim() || 'Financial Scenario',
        scenarioType,
        amountInr: Number(amountInr) || 0,
        monthlyDeltaInr: Number(monthlyDeltaInr) || 0,
        durationMonths: Number(durationMonths) || 6,
        salaryChangePct: Number(salaryChangePct) || 0,
        save,
      };
      const res = await api.runScenario(payload);
      setActiveResult(res.scenario);
      if (save) onRefreshScenarios();
    } catch (err) {
      setSimError(err instanceof Error ? err.message : 'Unable to run scenario simulation.');
    } finally {
      setSimulating(false);
    }
  };

  const handleDeleteScenario = async (id: string) => {
    setSimError(null);
    try {
      await api.deleteScenario(id);
      if (activeResult?.id === id) setActiveResult(null);
      onRefreshScenarios();
    } catch (err) {
      setSimError(err instanceof Error ? err.message : 'Unable to delete scenario.');
    }
  };

  return (
    <div className="space-y-8">
      <div>
        <h1 className="font-display text-xl font-semibold text-[#172033] dark:text-[#F3F6FC]">
          AI Financial Intelligence, Forecasting & Future Simulator
        </h1>
        <p className="text-sm text-[#64748B] dark:text-[#A4B1C4]">
          Explainable spending diagnostics, grounded AI Q&A, month-end cash flow projection, and
          what-if decision modeling.
        </p>
      </div>

      {/* Top Grid: AI Assistant + Explainable Insights */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* AI Financial Assistant */}
        <div className="fw-card flex flex-col p-4 sm:p-6 lg:col-span-7">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Bot className="h-4 w-4 text-[var(--fw-primary)] dark:text-[var(--fw-primary)]" />
              <h2 className="font-display text-base font-semibold text-[#172033] dark:text-[#F3F6FC]">
                AI Financial Assistant
              </h2>
            </div>
            <span className="text-xs text-[#64748B] dark:text-[#A4B1C4]">
              Grounded in verified ledger totals
            </span>
          </div>

          <div className="mb-4 flex flex-wrap gap-1.5">
            {QUICK_QUESTIONS.map((q) => (
              <button
                key={q}
                type="button"
                onClick={() => handleAsk(q)}
                disabled={asking}
                className="rounded-[10px] border border-[#E2E8F0] bg-[#F5F7FC] px-2.5 py-1.5 text-left text-xs text-[#172033] transition-colors duration-150 hover:border-[var(--fw-secondary)] hover:bg-[#EEF2F9] dark:border-[#26364D] dark:bg-[#08111F] dark:text-[#F3F6FC] dark:hover:border-[var(--fw-secondary)] dark:hover:bg-[#16243A]"
              >
                {q}
              </button>
            ))}
          </div>

          <div className="mb-4 min-h-[220px] max-h-[340px] flex-1 space-y-3 overflow-y-auto rounded-[12px] border border-[#E2E8F0] bg-[#F5F7FC] p-4 dark:border-[#26364D] dark:bg-[#08111F]">
            {chatHistory.length === 0 ? (
              <div className="flex h-full min-h-[180px] flex-col items-center justify-center text-center text-xs text-[#64748B] dark:text-[#A4B1C4]">
                <Sparkles className="mb-2 h-5 w-5 text-[var(--fw-secondary)] dark:text-[var(--fw-secondary)]" />
                <p className="max-w-sm">
                  Ask any question about your spending, savings rate, recurring commitments, or
                  affordability. Calculations come strictly from your recorded ledger.
                </p>
              </div>
            ) : (
              chatHistory.map((m, idx) => (
                <div
                  key={idx}
                  className={`rounded-[12px] p-3 text-xs leading-relaxed ${
                    m.role === 'user'
                      ? 'ml-4 bg-[var(--fw-primary)] text-white sm:ml-8 dark:border dark:border-[#26364D] dark:bg-[#16243A] dark:text-[#F3F6FC]'
                      : m.error
                        ? 'mr-2 border border-[#DC2626]/30 bg-[#DC2626]/10 text-[#DC2626] sm:mr-4 dark:border-[#F87171]/30 dark:bg-[#F87171]/10 dark:text-[#F87171]'
                        : 'mr-2 border border-[#E2E8F0] bg-white text-[#172033] sm:mr-4 dark:border-[#26364D] dark:bg-[#101C2E] dark:text-[#F3F6FC]'
                  }`}
                >
                  <div className="whitespace-pre-wrap">{m.text}</div>
                  {m.facts && m.facts.length > 0 && (
                    <div className="mt-2.5 border-t border-[#E2E8F0] pt-2 text-[11px] text-[#64748B] dark:border-[#26364D] dark:text-[#A4B1C4]">
                      <span className="font-semibold">Deterministic Basis:</span>{' '}
                      {m.facts.join(' · ')}
                    </div>
                  )}
                </div>
              ))
            )}
            {asking && (
              <div className="text-xs text-[#64748B] dark:text-[#A4B1C4]">
                Analyzing deterministic ledger metrics and generating explanation...
              </div>
            )}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleAsk();
            }}
            className="flex flex-wrap gap-2 sm:flex-nowrap"
          >
            <input
              type="text"
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder="Ask e.g. Why did my expenses increase?"
              className="fw-input min-w-0 flex-1 px-3.5 py-2 text-sm"
            />
            <button
              type="submit"
              disabled={asking || !question.trim()}
              className="fw-btn-primary inline-flex shrink-0 items-center gap-1.5 px-4 py-2 text-sm disabled:opacity-50"
            >
              <Send className="h-4 w-4" /> Ask
            </button>
          </form>
        </div>

        {/* Explainable Insights List */}
        <div className="fw-card p-4 sm:p-6 lg:col-span-5">
          <h2 className="font-display mb-1 text-base font-semibold text-[#172033] dark:text-[#F3F6FC]">
            Proactive Explainable Insights
          </h2>
          <p className="mb-4 text-xs text-[#64748B] dark:text-[#A4B1C4]">
            Select any insight to view its supporting transactions.
          </p>
          <div className="divide-y divide-[#E2E8F0] dark:divide-[#26364D]">
            {insights.map((ins) => (
              <button
                key={ins.id}
                type="button"
                onClick={() => onInspectInsight(ins)}
                className="flex w-full items-start justify-between gap-3 rounded-[10px] py-3.5 text-left transition-colors duration-150 hover:bg-[#F5F7FC] first:pt-0 last:pb-0 dark:hover:bg-[#16243A]/60"
              >
                <div className="space-y-1">
                  <div className="flex items-center gap-2 text-xs font-semibold text-[#172033] dark:text-[#F3F6FC]">
                    <Lightbulb
                      className={`h-3.5 w-3.5 shrink-0 ${
                        ins.severity === 'CRITICAL'
                          ? 'fw-text-expense'
                          : ins.severity === 'WARNING'
                            ? 'fw-text-warning'
                            : 'fw-text-transfer'
                      }`}
                    />
                    {ins.title}
                  </div>
                  <p className="text-xs text-[#64748B] dark:text-[#A4B1C4]">{ins.observation}</p>
                  <p className="font-mono-num text-[11px] text-[#64748B] dark:text-[#A4B1C4]">
                    {ins.calculation} · {ins.period} · Confidence: {ins.confidence}
                  </p>
                </div>
                <ChevronRight className="mt-1 h-4 w-4 shrink-0 text-[#64748B] dark:text-[#A4B1C4]" />
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Cash Flow Forecasting Engine with Long-Term Recurring Projection */}
      <div className="fw-card p-4 sm:p-6">
        <div className="mb-4 flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <Repeat className="h-4 w-4 text-[var(--fw-secondary)] dark:text-[var(--fw-secondary)]" />
              <h2 className="font-display text-base font-semibold text-[#172033] dark:text-[#F3F6FC]">
                Cash Flow Forecast &amp; Recurring Projection
              </h2>
            </div>
            <p className="text-xs text-[#64748B] dark:text-[#A4B1C4]">
              Projects scheduled bills and loan installments onto your cash flow forecast.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center gap-1 rounded-[10px] border border-[#E2E8F0] bg-[#EEF2F9] p-1 dark:border-[#26364D] dark:bg-[#08111F]">
              {(
                [
                  ['MONTH_END', 'Month-End'],
                  ['90D', '3 Months'],
                  ['180D', '6 Months'],
                  ['365D', '1 Year'],
                ] as const
              ).map(([val, label]) => (
                <button
                  key={val}
                  type="button"
                  onClick={() => setForecastHorizon(val)}
                  className={`rounded-[8px] px-2.5 py-1 text-xs font-medium whitespace-nowrap transition-colors ${
                    forecastHorizon === val
                      ? 'bg-white text-[var(--fw-primary)] shadow-xs dark:bg-[#101C2E] dark:text-[var(--fw-primary)]'
                      : 'text-[#64748B] hover:text-[#172033] dark:text-[#A4B1C4] dark:hover:text-[#F3F6FC]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <select
              aria-label="Recurring payment filter"
              value={recurringFilter}
              onChange={(e) => setRecurringFilter(e.target.value as RecurringProjectionFilter)}
              className="fw-input px-2.5 py-1.5 text-xs"
            >
              <option value="ALL_ACTIVE">All Active Recurring</option>
              <option value="ESSENTIAL_ONLY">Essential Bills Only</option>
              <option value="NONE">Exclude Recurring</option>
            </select>
          </div>
        </div>

        <div className="mb-4 space-y-1 text-xs text-[var(--fw-text-muted)]">
          <label className="inline-flex items-center gap-2">
            <input type="checkbox" checked={includeLoans} onChange={e => setIncludeLoans(e.target.checked)} />
            Include tracked loan installments
          </label>
          {includeLoans && loanStatus === 'loading' && <p>Loading loans…</p>}
          {includeLoans && loanStatus === 'error' && <p role="alert">Loan data is unavailable. <button type="button" className="underline" onClick={() => setLoanReload(n => n + 1)}>Retry</button></p>}
          <p>Turn this off if the same loan is already entered as a recurring payment.</p>
        </div>

        <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          <div className="rounded-xl border border-[#E2E8F0] bg-[#F5F7FC] px-3.5 py-2.5 dark:border-[#26364D] dark:bg-[#08111F]">
            <div className="text-[11px] text-[#64748B] dark:text-[#A4B1C4]">
              Expected ({projectedForecast.horizonLabel})
            </div>
            <div className="font-mono-num mt-0.5 text-base font-bold text-[#172033] dark:text-[#F3F6FC]">
              {formatInrFromPaise(projectedForecast.projectedEndPaise, hideBalances)}
            </div>
          </div>

          <div className="rounded-xl border border-[#E2E8F0] bg-[#F5F7FC] px-3.5 py-2.5 dark:border-[#26364D] dark:bg-[#08111F]">
            <div className="text-[11px] text-[#64748B] dark:text-[#A4B1C4]">Best Case</div>
            <div className="fw-text-income font-mono-num mt-0.5 text-sm font-semibold">
              {formatInrFromPaise(projectedForecast.bestCaseEndPaise, hideBalances)}
            </div>
          </div>

          <div className="rounded-xl border border-[#E2E8F0] bg-[#F5F7FC] px-3.5 py-2.5 dark:border-[#26364D] dark:bg-[#08111F]">
            <div className="text-[11px] text-[#64748B] dark:text-[#A4B1C4]">Conservative</div>
            <div className="fw-text-warning font-mono-num mt-0.5 text-sm font-semibold">
              {formatInrFromPaise(projectedForecast.conservativeEndPaise, hideBalances)}
            </div>
          </div>

          <div className="rounded-xl border border-[#E2E8F0] bg-[#F5F7FC] px-3.5 py-2.5 dark:border-[#26364D] dark:bg-[#08111F]">
            <div className="text-[11px] text-[#64748B] dark:text-[#A4B1C4]">
              Recurring Projected ({projectedForecast.projectedRecurringCount})
            </div>
            <div className="fw-text-expense font-mono-num mt-0.5 text-sm font-semibold">
              -{formatInrFromPaise(projectedForecast.totalProjectedRecurringPaise, hideBalances)}
            </div>
          </div>
          <div className="rounded-xl border border-[#E2E8F0] bg-[#F5F7FC] px-3.5 py-2.5 dark:border-[#26364D] dark:bg-[#08111F]">
            <div className="text-[11px] text-[#64748B] dark:text-[#A4B1C4]">Loan installments</div>
            <div className="fw-text-expense font-mono-num mt-0.5 text-sm font-semibold">-{formatInrFromPaise(projectedForecast.totalProjectedLoanPaise, hideBalances)}</div>
          </div>
        </div>

        {projectedForecast.shortageWarning && (
          <div className="mb-4 flex items-center gap-2 rounded-[10px] border border-[#D97706]/30 bg-[#D97706]/10 px-4 py-2.5 text-xs text-[#D97706] dark:border-[#FBBF24]/30 dark:bg-[#FBBF24]/10 dark:text-[#FBBF24]">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>{projectedForecast.shortageWarning}</span>
          </div>
        )}

        <ForecastLineChart series={projectedForecast.series} hideBalances={hideBalances} />

        {projectedForecast.upcomingEvents.length > 0 && (
          <div className="mt-4 border-t border-[#E2E8F0] pt-4 dark:border-[#26364D]">
            <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#172033] dark:text-[#F3F6FC]">
                <CalendarClock className="h-3.5 w-3.5 text-[var(--fw-secondary)] dark:text-[var(--fw-secondary)]" />
                Next Projected Recurring Commitments
              </span>
              <span className="font-mono-num text-[11px] text-[#64748B] dark:text-[#A4B1C4]">
                Monthly run-rate:{' '}
                {formatInrFromPaise(projectedForecast.monthlyRecurringRunRatePaise, hideBalances)}/mo
              </span>
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {projectedForecast.upcomingEvents.slice(0, 6).map((evt, idx) => (
                <div
                  key={`${evt.id}-${evt.date}-${idx}`}
                  className="flex items-center justify-between gap-2 rounded-[10px] border border-[#E2E8F0] bg-[#F5F7FC] px-3 py-2 text-xs dark:border-[#26364D] dark:bg-[#08111F]"
                >
                  <div className="min-w-0">
                    <div className="truncate font-medium text-[#172033] dark:text-[#F3F6FC]">
                      {evt.name}
                    </div>
                    <div className="text-[11px] text-[#64748B] dark:text-[#A4B1C4]">
                      {formatShortDate(evt.date, dateFormat)} ·{' '}
                      {evt.kind === 'LOAN' ? (evt.overdue ? 'Overdue loan · assumed today' : 'Loan EMI') : evt.isEssential ? 'Essential' : 'Subscription'}
                    </div>
                  </div>
                  <span className="fw-text-expense font-mono-num shrink-0 font-semibold">
                    -{formatInrFromPaise(evt.amountPaise, hideBalances)}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

        <div className="mt-4 grid grid-cols-1 gap-2 border-t border-[#E2E8F0] pt-4 text-xs text-[#64748B] md:grid-cols-2 dark:border-[#26364D] dark:text-[#A4B1C4]">
          {projectedForecast.assumptions.map((a, idx) => (
            <div key={idx}>• {a}</div>
          ))}
        </div>
      </div>

      {/* Financial Future Simulator */}
      <div className="fw-card p-4 sm:p-6">
        <div className="mb-5 flex items-center gap-2">
          <Compass className="h-5 w-5 text-[var(--fw-secondary)] dark:text-[var(--fw-secondary)]" />
          <div>
            <h2 className="font-display text-base font-semibold text-[#172033] dark:text-[#F3F6FC]">
              Financial Future Simulator
            </h2>
            <p className="text-xs text-[#64748B] dark:text-[#A4B1C4]">
              Test major purchases, salary changes, job gaps, relocations, or new EMIs before
              committing.
            </p>
          </div>
        </div>

        {simError && (
          <div className="mb-4 rounded-[10px] border border-[#DC2626]/30 bg-[#DC2626]/10 px-4 py-3 text-sm text-[#DC2626] dark:border-[#F87171]/30 dark:bg-[#F87171]/10 dark:text-[#F87171]">
            {simError}
          </div>
        )}

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="space-y-4 lg:col-span-4">
            <div>
              <label className="mb-1 block text-xs font-medium text-[#172033] dark:text-[#F3F6FC]">
                Scenario Type
              </label>
              <select
                value={scenarioType}
                onChange={(e) => {
                  const val = e.target.value as ScenarioType;
                  setScenarioType(val);
                  const opt = SCENARIO_OPTIONS.find((o) => o.value === val);
                  if (opt) setScenarioName(opt.defaultName);
                }}
                className="fw-input w-full px-3 py-2 text-sm"
              >
                {SCENARIO_OPTIONS.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-[#172033] dark:text-[#F3F6FC]">
                Scenario Title
              </label>
              <input
                type="text"
                value={scenarioName}
                onChange={(e) => setScenarioName(e.target.value)}
                className="fw-input w-full px-3 py-2 text-sm"
              />
            </div>

            {(scenarioType === 'MAJOR_PURCHASE' ||
              scenarioType === 'VACATION' ||
              scenarioType === 'RELOCATION') && (
              <div>
                <label className="mb-1 block text-xs font-medium text-[#172033] dark:text-[#F3F6FC]">
                  One-Time Outflow / Moving Cost (₹)
                </label>
                <input
                  type="number"
                  value={amountInr}
                  onChange={(e) => setAmountInr(e.target.value)}
                  className="fw-input font-mono-num w-full px-3 py-2 text-sm"
                />
              </div>
            )}

            {(scenarioType === 'RELOCATION' ||
              scenarioType === 'SAVINGS_BOOST' ||
              scenarioType === 'NEW_EMI') && (
              <div>
                <label className="mb-1 block text-xs font-medium text-[#172033] dark:text-[#F3F6FC]">
                  {scenarioType === 'SAVINGS_BOOST'
                    ? 'Extra Monthly Savings (₹/mo)'
                    : scenarioType === 'NEW_EMI'
                      ? 'Monthly EMI Amount (₹/mo)'
                      : 'Additional Monthly Cost (₹/mo)'}
                </label>
                <input
                  type="number"
                  value={monthlyDeltaInr}
                  onChange={(e) => setMonthlyDeltaInr(e.target.value)}
                  className="fw-input font-mono-num w-full px-3 py-2 text-sm"
                />
              </div>
            )}

            {scenarioType === 'SALARY_CHANGE' && (
              <div>
                <label className="mb-1 block text-xs font-medium text-[#172033] dark:text-[#F3F6FC]">
                  Salary Change (%)
                </label>
                <input
                  type="number"
                  value={salaryChangePct}
                  onChange={(e) => setSalaryChangePct(e.target.value)}
                  className="fw-input font-mono-num w-full px-3 py-2 text-sm"
                />
              </div>
            )}

            <div>
              <label className="mb-1 block text-xs font-medium text-[#172033] dark:text-[#F3F6FC]">
                Horizon / Duration (Months)
              </label>
              <input
                type="number"
                min="1"
                max="24"
                value={durationMonths}
                onChange={(e) => setDurationMonths(e.target.value)}
                className="fw-input font-mono-num w-full px-3 py-2 text-sm"
              />
            </div>

            <div className="flex gap-2.5 pt-1">
              <button
                type="button"
                disabled={simulating}
                onClick={() => handleRunSimulation(false)}
                className="fw-btn-secondary flex-1 px-3 py-2 text-xs"
              >
                Run Preview
              </button>
              <button
                type="button"
                disabled={simulating}
                onClick={() => handleRunSimulation(true)}
                className="fw-btn-primary flex-1 px-3 py-2 text-xs"
              >
                Simulate & Save
              </button>
            </div>
          </div>

          <div className="lg:col-span-8">
            {!activeResult ? (
              <div className="flex h-full min-h-[260px] items-center justify-center rounded-2xl border border-dashed border-[#E2E8F0] p-8 text-center text-sm text-[#64748B] dark:border-[#26364D] dark:text-[#A4B1C4]">
                Configure a scenario on the left and click &ldquo;Run Preview&rdquo; or
                &ldquo;Simulate &amp; Save&rdquo; to compare trajectories.
              </div>
            ) : (
              <div className="space-y-5">
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                  <div className="rounded-2xl border border-[#E2E8F0] bg-[#F5F7FC] p-4 dark:border-[#26364D] dark:bg-[#08111F]">
                    <div className="text-xs text-[#64748B] dark:text-[#A4B1C4]">
                      Without Scenario (Month-End)
                    </div>
                    <div className="font-mono-num mt-1 text-lg font-semibold text-[#172033] dark:text-[#F3F6FC]">
                      {formatInrFromPaise(activeResult.baselineMonthEndPaise, hideBalances)}
                    </div>
                  </div>
                  <div className="rounded-2xl border border-[#E2E8F0] bg-[#F5F7FC] p-4 dark:border-[#26364D] dark:bg-[#08111F]">
                    <div className="text-xs text-[#64748B] dark:text-[#A4B1C4]">
                      After Scenario (Month-End)
                    </div>
                    <div
                      className={`font-mono-num mt-1 text-lg font-semibold ${
                        activeResult.simulatedMonthEndPaise >= 0
                          ? 'fw-text-income'
                          : 'fw-text-expense'
                      }`}
                    >
                      {formatInrFromPaise(activeResult.simulatedMonthEndPaise, hideBalances)}
                    </div>
                  </div>
                  <div className="rounded-2xl border border-[#E2E8F0] bg-[#F5F7FC] p-4 dark:border-[#26364D] dark:bg-[#08111F]">
                    <div className="text-xs text-[#64748B] dark:text-[#A4B1C4]">
                      Readiness & Rebuild
                    </div>
                    <div className="mt-1 text-sm font-semibold text-[#172033] dark:text-[#F3F6FC]">
                      {activeResult.affordableNow ? 'Buffer Preserved' : 'Tight Buffer'} ·{' '}
                      <span className="font-mono-num">
                        {activeResult.monthsToRebuildSavings} mo rebuild
                      </span>
                    </div>
                    <div className="text-[11px] text-[#64748B] dark:text-[#A4B1C4]">
                      Safe date: {formatShortDate(activeResult.recommendedPurchaseDate, dateFormat)}
                    </div>
                  </div>
                </div>

                <ScenarioCompareChart
                  trajectory={activeResult.trajectory}
                  hideBalances={hideBalances}
                />

                <div className="space-y-1.5 border-t border-[#E2E8F0] pt-3 text-xs text-[#64748B] dark:border-[#26364D] dark:text-[#A4B1C4]">
                  {activeResult.summaryPoints.map((pt, i) => (
                    <div key={i}>• {pt}</div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Saved Scenarios Side-by-Side Comparison */}
        {savedScenarios.length > 0 && (
          <div className="mt-6 border-t border-[#E2E8F0] pt-5 dark:border-[#26364D]">
            <h3 className="font-display mb-3 text-sm font-semibold text-[#172033] dark:text-[#F3F6FC]">
              Saved Scenarios Comparison ({savedScenarios.length})
            </h3>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[#E2E8F0] text-[#64748B] dark:border-[#26364D] dark:text-[#A4B1C4]">
                    <th className="py-2 pr-4">Scenario</th>
                    <th className="py-2 pr-4">Type</th>
                    <th className="py-2 pr-4 text-right">Baseline Month-End</th>
                    <th className="py-2 pr-4 text-right">Simulated Month-End</th>
                    <th className="py-2 pr-4 text-right">Rebuild</th>
                    <th className="py-2 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8F0] dark:divide-[#26364D]">
                  {savedScenarios.map((sc) => (
                    <tr key={sc.id}>
                      <td className="py-2.5 pr-4 font-medium text-[#172033] dark:text-[#F3F6FC]">
                        <button
                          type="button"
                          onClick={() => setActiveResult(sc)}
                          className="hover:text-[var(--fw-secondary)] hover:underline dark:hover:text-[var(--fw-secondary)]"
                        >
                          {sc.input.name}
                        </button>
                      </td>
                      <td className="py-2.5 pr-4 text-[#64748B] dark:text-[#A4B1C4]">
                        {sc.input.scenarioType.replace('_', ' ')}
                      </td>
                      <td className="font-mono-num py-2.5 pr-4 text-right text-[#172033] dark:text-[#F3F6FC]">
                        {formatInrFromPaise(sc.baselineMonthEndPaise, hideBalances)}
                      </td>
                      <td
                        className={`font-mono-num py-2.5 pr-4 text-right font-semibold ${
                          sc.simulatedMonthEndPaise >= 0 ? 'fw-text-income' : 'fw-text-expense'
                        }`}
                      >
                        {formatInrFromPaise(sc.simulatedMonthEndPaise, hideBalances)}
                      </td>
                      <td className="font-mono-num py-2.5 pr-4 text-right text-[#172033] dark:text-[#F3F6FC]">
                        {sc.monthsToRebuildSavings} mo
                      </td>
                      <td className="py-2.5 text-right">
                        <button
                          type="button"
                          onClick={() => handleDeleteScenario(sc.id)}
                          className="text-[#64748B] hover:text-[#DC2626] dark:text-[#A4B1C4] dark:hover:text-[#F87171]"
                          title="Delete scenario"
                        >
                          <Trash2 className="inline h-3.5 w-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
