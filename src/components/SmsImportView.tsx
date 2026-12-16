import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  FileSpreadsheet,
  MessageSquareText,
  Shield,
  Upload,
} from 'lucide-react';
import type {
  AccountRecord,
  CategoryRecord,
  CsvImportCandidate,
  ImportBatchRecord,
  ParsedSmsCandidate,
} from '../../shared/types.ts';
import {parseSmsMessages} from '../../shared/financeEngine';
import {androidAlerts, bankAlerts} from '../lib/bankAlerts';
import { api, isFirestoreSession } from '../lib/api.ts';
import { formatAccountOptionLabel, formatInrFromPaise } from '../lib/format.ts';

interface SmsImportViewProps {
  accounts: AccountRecord[];
  categories: CategoryRecord[];
  batches: ImportBatchRecord[];
  smsConsent: boolean;
  uid: string;
  transactions: import('../../shared/types').TransactionRecord[];
  pendingCount: number;
  onPending: (count:number)=>void;
  onRefresh: () => void;
}

const SAMPLE_SMS_PAYLOAD = `Dear UPI user A/C X4821 debited by Rs 640.00 on 06-12-2026 trf to SWIGGY Refno 634991827312. If not done by you call 1800111109.

Your ICICI Bank Credit Card XX7712 has been spent for INR 1,890.00 at AMAZON INDIA on 06-12-2026 Ref 88210491.

Your A/C X4821 is credited by INR 3,500.00 on 06-12-2026 info FREELANCE PAY Ref 77412901.

749201 is your OTP for HDFC NetBanking login. Do not share OTP with anyone.`;

const SAMPLE_CSV_PAYLOAD = `Date,Narration,Debit,Credit,RefNo
06/12/2026,UPI/ZEPTO GROCERIES,920.00,,UTR90128341
05/12/2026,UPI/UBER INDIA RIDE,345.00,,UTR90128119
04/12/2026,NEFT/TECHCORP BONUS,,12000.00,NEFT7721004`;

export const SmsImportView: React.FC<SmsImportViewProps> = ({
  accounts,
  categories,
  batches,
  smsConsent, uid, transactions, pendingCount, onPending,
  onRefresh,
}) => {
  const [tab, setTab] = useState<'sms' | 'csv'>('sms');
  const [smsText, setSmsText] = useState('');
  const [smsCandidates, setSmsCandidates] = useState<ParsedSmsCandidate[]>([]);
  const [smsSelection, setSmsSelection] = useState<Record<number, boolean>>({});
  const [smsCategoryOverride, setSmsCategoryOverride] = useState<Record<number, string>>({});
  const [smsAccountOverride, setSmsAccountOverride] = useState<Record<number, string>>({});

  const [csvAccountId, setCsvAccountId] = useState(accounts[0]?.id ?? '');
  const [csvFileName, setCsvFileName] = useState('bank-statement.csv');
  const [csvText, setCsvText] = useState('');
  const [csvRows, setCsvRows] = useState<CsvImportCandidate[]>([]);

  const [busy, setBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (accounts.length === 0) {
      if (csvAccountId) setCsvAccountId('');
      return;
    }
    if (!accounts.some((a) => a.id === csvAccountId)) {
      setCsvAccountId(accounts[0].id);
    }
  }, [accounts, csvAccountId]);

  const [enabled,setEnabled] = useState(false);
  const [reviewIds,setReviewIds] = useState<string[]>([]);
  const native = androidAlerts && isFirestoreSession();
  useEffect(()=>{
    if (!native || !smsConsent) return;
    let active = true;
    bankAlerts.review({uid}).then(state=>{
      if(active){setEnabled(state.enabled);onPending(state.count);}
    }).catch(()=>{if(active)setError('Cannot read pending bank alerts.');});
    return ()=>{ active=false; };
  },[native,smsConsent,uid,pendingCount,onPending]);

  async function changeDetection(){
    setBusy(true);
    setError(null);
    try {
      if(enabled){
        if(pendingCount && !confirm('Stop detection and discard pending alerts?')) return;
        await bankAlerts.disable();
        setEnabled(false);
        onPending(0);
        setReviewIds([]);
        setSmsCandidates([]);
      } else {
        const state=await bankAlerts.enable({uid});
        setEnabled(state.enabled);
        onPending(state.count);
      }
    } catch {setError('Check SMS access in Android settings or paste alerts below.');}
    finally {setBusy(false);}
  }

  async function dismiss(idx:number){
    setBusy(true);
    try {
      const state=await bankAlerts.review({uid,remove:[reviewIds[idx]]});
      onPending(state.count);
      setReviewIds(ids=>ids.map((id,i)=>i===idx?'':id));
      setSmsSelection(sel=>({...sel,[idx]:false}));
      setSmsCandidates(rows=>rows.map((row,i)=>i===idx?{...row,isFinancialTransaction:false,blockedReason:'Dismissed'}:row));
    } catch {setError('Unable to dismiss alert.');} finally {setBusy(false);}
  }

  const handleParseSms = async (incoming=false) => {
    if(!smsConsent || busy) return;
    setError(null);
    setStatusMsg(null);
    setBusy(true);
    try {
      const alerts = incoming ? (await bankAlerts.review({uid,includeAlerts:true})).alerts : [];
      const input = incoming ? alerts.map(a=>a.text).join('\n\n') : smsText;
      const res = { candidates: parseSmsMessages(input,accounts,categories,transactions) };
      if(incoming && res.candidates.length!==alerts.length) throw Error('Invalid alert. Turn detection off to clear the queue.');
      setReviewIds(alerts.map(a=>a.id));
      if(!incoming) setSmsText('');
      if(!res.candidates.length) setStatusMsg('No matching alerts to review.');
      setSmsCandidates(res.candidates);
      const sel: Record<number, boolean> = {};
      const catMap: Record<number, string> = {};
      const accMap: Record<number, string> = {};
      res.candidates.forEach((c, idx) => {
        sel[idx] = Boolean(c.isFinancialTransaction && !c.isPotentialDuplicate && c.matchedAccountId && c.suggestedCategoryId);
        if (c.suggestedCategoryId) catMap[idx] = c.suggestedCategoryId;
        if (c.matchedAccountId) accMap[idx] = c.matchedAccountId;
      });
      setSmsSelection(sel);
      setSmsCategoryOverride(catMap);
      setSmsAccountOverride(accMap);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to parse SMS text.');
    } finally {
      setBusy(false);
    }
  };

  const handleCommitSms = async () => {
    if (!smsConsent || busy) return;
    setError(null);
    if (accounts.length === 0) {
      setError('Create an account in Accounts before importing SMS transactions.');
      return;
    }
    setBusy(true);
    try {
      const selected = smsCandidates
        .map((c, idx) => ({ c, idx }))
        .filter(({ c, idx }) => c.isFinancialTransaction && smsSelection[idx]);
      if (selected.length === 0) {
        setError('Select at least one parsed financial message to import.');
        setBusy(false);
        return;
      }

      if(selected.some(({idx})=>!smsAccountOverride[idx] || !smsCategoryOverride[idx])){
        setError('Choose an account and category for every selected alert.');
        return;
      }
      const res = await api.commitImport({
        source: 'SMS',
        records: selected.map(({ c, idx }) => ({
          accountId: smsAccountOverride[idx],
          type: c.direction === 'CREDIT' ? 'INCOME' : 'EXPENSE',
          amountPaise: c.amountPaise ?? 0,
          date: c.date ?? new Date().toISOString().slice(0, 10),
          merchant: c.merchant ?? 'UPI Merchant',
          description: c.merchant || 'Bank alert',
          categoryId: smsCategoryOverride[idx] || c.suggestedCategoryId,
          referenceNumber: c.referenceNumber,
          forceImport: false,
        })),
      });
      setStatusMsg(
        `Imported ${res.importedCount} transaction(s) from SMS alerts (${res.duplicatesSkipped} duplicate skipped).`
      );
      if(reviewIds.length){
        try {
          const state=await bankAlerts.review({uid,remove:selected.map(({idx})=>reviewIds[idx])});
          onPending(state.count);
        } catch {setError('Import completed, but pending alerts could not be cleared.');}
      }
      setReviewIds([]);
      setSmsCandidates([]);
      setSmsText('');
      onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to import SMS transactions.');
    } finally {
      setBusy(false);
    }
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setCsvFileName(file.name);
    const reader = new FileReader();
    reader.onload = () => {
      setCsvText(String(reader.result ?? ''));
    };
    reader.readAsText(file);
  };

  const handleParseCsv = async () => {
    setError(null);
    setStatusMsg(null);
    setBusy(true);
    try {
      const res = await api.parseCsv(csvText, csvAccountId || accounts[0]?.id || '');
      setCsvRows(res.rows);
      if (res.rows.length === 0) {
        setError('No valid transaction rows detected. Ensure CSV has Date, Narration, Debit/Credit or Amount columns.');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to parse CSV statement.');
    } finally {
      setBusy(false);
    }
  };

  const handleCommitCsv = async () => {
    setError(null);
    if (accounts.length === 0) {
      setError('Create an account in Accounts before importing statement transactions.');
      return;
    }
    setBusy(true);
    try {
      const chosen = csvRows.filter((r) => r.selected);
      if (chosen.length === 0) {
        setError('Select at least one statement row to import.');
        setBusy(false);
        return;
      }
      const res = await api.commitImport({
        source: 'CSV',
        fileName: csvFileName,
        records: chosen.map((r) => ({
          accountId: csvAccountId || accounts[0]?.id || '',
          type: r.type,
          amountPaise: r.amountPaise,
          date: r.date,
          merchant: r.merchant,
          description: r.description,
          categoryId: r.suggestedCategoryId,
          referenceNumber: r.referenceNumber,
          forceImport: r.isPotentialDuplicate,
        })),
      });
      setStatusMsg(
        `Imported ${res.importedCount} record(s) from ${csvFileName} (${res.duplicatesSkipped} duplicate skipped).`
      );
      setCsvRows([]);
      setCsvText('');
      onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Statement import failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-xl font-semibold text-[#172033] dark:text-[#F3F6FC]">
            SMS Detection & Statement Import
          </h1>
          <p className="text-sm text-[#64748B] dark:text-[#A4B1C4]">
            Extract structured INR transactions from bank SMS alerts or CSV statements with automatic
            duplicate detection.
          </p>
        </div>

        <div className="grid w-full grid-cols-2 gap-1 rounded-[10px] border border-[#E2E8F0] bg-[#EEF2F9] p-1 sm:flex sm:w-auto dark:border-[#26364D] dark:bg-[#16243A]">
          <button
            type="button"
            onClick={() => setTab('sms')}
            className={`inline-flex items-center justify-center gap-2 rounded-[8px] px-3 py-1.5 text-xs font-medium transition-colors duration-150 sm:px-3.5 ${
              tab === 'sms'
                ? 'bg-white text-[var(--fw-primary)] shadow-xs dark:bg-[#101C2E] dark:text-[var(--fw-primary)]'
                : 'text-[#64748B] hover:text-[#172033] dark:text-[#A4B1C4] dark:hover:text-[#F3F6FC]'
            }`}
          >
            <MessageSquareText className="h-3.5 w-3.5 shrink-0" /> SMS Parser
          </button>
          <button
            type="button"
            onClick={() => setTab('csv')}
            className={`inline-flex items-center justify-center gap-2 rounded-[8px] px-3 py-1.5 text-xs font-medium transition-colors duration-150 sm:px-3.5 ${
              tab === 'csv'
                ? 'bg-white text-[var(--fw-primary)] shadow-xs dark:bg-[#101C2E] dark:text-[var(--fw-primary)]'
                : 'text-[#64748B] hover:text-[#172033] dark:text-[#A4B1C4] dark:hover:text-[#F3F6FC]'
            }`}
          >
            <FileSpreadsheet className="h-3.5 w-3.5 shrink-0" /> CSV Import
          </button>
        </div>
      </div>

      {/* Privacy Guarantee Notice */}
      <div className="fw-card flex items-start gap-3 p-4 text-xs text-[#64748B] dark:text-[#A4B1C4]">
        <Shield className="fw-text-income mt-0.5 h-4 w-4 shrink-0" />
        <div>
          <span className="font-semibold text-[#172033] dark:text-[#F3F6FC]">
            Review before saving
          </span>{' '}
          Alerts are parsed on this device. Only confirmed details enter your wallet. Never paste passwords or verification codes.
          {!smsConsent && (
            <span className="fw-text-warning ml-1 font-semibold">
              (SMS consent is currently paused in Settings.)
            </span>
          )}
        </div>
      </div>

      {accounts.length === 0 && (
        <div className="flex items-center gap-2 rounded-[10px] border border-[#D97706]/30 bg-[#D97706]/10 px-4 py-3 text-sm text-[#D97706] dark:border-[#FBBF24]/30 dark:bg-[#FBBF24]/10 dark:text-[#FBBF24]">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>
            You can preview SMS and CSV parsing right now, and add an account in Accounts when ready to import records into your ledger.
          </span>
        </div>
      )}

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

      {tab === 'sms' ? (
        <div className="space-y-6">
          <div className="fw-card p-4 sm:p-6">
            <section className="mb-5 space-y-3 border-b border-slate-400/25 pb-5 text-sm">
              <h2 className="font-semibold">Incoming bank alerts</h2>
              {native ? <>
                <p>Android delivers new SMS messages to this app, including in the background. It filters for bank alerts without reading your inbox. Up to 100 encrypted summaries are kept locally. Entries older than seven days are removed on review.</p>
                <p>Turning off detection, pausing consent or signing out clears pending alerts. Check the amounts and dates before importing.</p>
                <div className="flex flex-wrap gap-2">
                  <button type="button" disabled={busy || !smsConsent} onClick={changeDetection} className="fw-btn-secondary min-h-11 px-4">{enabled?'Turn off detection':'Enable SMS detection'}</button>
                  {enabled && <button type="button" disabled={busy || !smsConsent} onClick={()=>handleParseSms(true)} className="fw-btn-primary min-h-11 px-4">Review alerts ({pendingCount})</button>}
                </div>
              </> : <p>Automatic detection is available in the Android app after sign-in. Paste messages below to preview them here.</p>}
            </section>
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <label className="text-sm font-medium text-[#172033] dark:text-[#F3F6FC]">
                Paste Indian Bank / UPI / Card SMS Messages
              </label>
              <button
                type="button"
                onClick={() => setSmsText(SAMPLE_SMS_PAYLOAD)}
                className="text-xs font-medium text-[var(--fw-secondary)] hover:underline dark:text-[var(--fw-secondary)]"
              >
                Load Sample Bank SMS Alerts (incl. OTP guard test)
              </button>
            </div>
            <textarea
              rows={6}
              value={smsText}
              onChange={(e) => setSmsText(e.target.value)}
              placeholder='Example: "Dear UPI user A/C X4821 debited by Rs 850.00 on 06-12-2026 trf to SWIGGY Refno 634109283712"'
              className="fw-input font-mono-num w-full bg-[#F5F7FC] p-3.5 text-xs dark:bg-[#08111F]"
            />
            <div className="mt-4 flex justify-end">
              <button
                type="button"
                disabled={busy || !smsConsent || !smsText.trim()}
                onClick={()=>handleParseSms()}
                className="fw-btn-primary px-4 py-2 text-sm disabled:opacity-50"
              >
                {busy ? 'Parsing...' : 'Parse & Preview Messages'}
              </button>
            </div>
          </div>

          {smsCandidates.length > 0 && (
            <div className="fw-card p-4 sm:p-6">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-display text-base font-semibold text-[#172033] dark:text-[#F3F6FC]">
                  Extracted SMS Review ({smsCandidates.length})
                </h2>
                <button
                  type="button"
                  onClick={handleCommitSms}
                  disabled={busy || !smsConsent || accounts.length === 0 || !Object.values(smsSelection).some(Boolean)}
                  className="fw-btn-primary px-4 py-2 text-xs disabled:opacity-50"
                >
                  Confirm & Import Selected
                </button>
              </div>
              <div className="divide-y divide-[#E2E8F0] dark:divide-[#26364D]">
                {smsCandidates.map((c, idx) => (
                  <div key={idx} className="py-4 first:pt-0 last:pb-0">
                    {reviewIds[idx] && <button className="mb-2 text-xs underline" disabled={busy} onClick={()=>dismiss(idx)}>Dismiss alert</button>}
                    {!c.isFinancialTransaction ? (
                      <div className="flex items-start gap-2.5 text-xs text-[#64748B] dark:text-[#A4B1C4]">
                        <Shield className="fw-text-warning mt-0.5 h-4 w-4 shrink-0" />
                        <div>
                          <div className="font-medium text-[#172033] dark:text-[#F3F6FC]">
                            Filtered Out — {c.blockedReason}
                          </div>

                        </div>
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 items-center gap-3 md:grid-cols-12">
                        <div className="flex items-start gap-3 md:col-span-5">
                          <input
                            type="checkbox"
                            checked={Boolean(smsSelection[idx])}
                            aria-label={'Import '+c.merchant}
                            disabled={busy || c.isPotentialDuplicate}
                            onChange={(e) =>
                              setSmsSelection({ ...smsSelection, [idx]: e.target.checked })
                            }
                            className="mt-1 h-4 w-4 accent-[var(--fw-primary)] dark:accent-[var(--fw-primary)]"
                          />
                          <div className="min-w-0">
                            <div className="text-sm font-medium text-[#172033] dark:text-[#F3F6FC]">
                              {c.merchant}
                            </div>
                            <div className="font-mono-num text-xs text-[#64748B] dark:text-[#A4B1C4]">
                              {c.date} · {c.direction} · Mask ••{c.accountMask ?? 'N/A'} · Ref{' '}
                              {c.referenceNumber ?? '—'} · Confidence: {c.confidence}
                            </div>
                            {c.isPotentialDuplicate && (
                              <div className="fw-text-warning mt-1 flex items-center gap-1 text-xs font-medium">
                                <AlertTriangle className="h-3.5 w-3.5" />
                                Potential duplicate: {c.duplicateReason}
                              </div>
                            )}
                          </div>
                        </div>

                        <div className="md:col-span-3">
                          <select
                            aria-label="Destination account" value={smsAccountOverride[idx] ?? c.matchedAccountId ?? ''}
                            onChange={(e) =>
                              setSmsAccountOverride({ ...smsAccountOverride, [idx]: e.target.value })
                            }
                            className="fw-input w-full px-2.5 py-1.5 text-xs"
                          >
                            <option value="">Choose account</option>
                            {accounts.map((a) => (
                              <option key={a.id} value={a.id}>
                                {formatAccountOptionLabel(a)}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div className="md:col-span-2">
                          <select
                            aria-label="Transaction category" value={smsCategoryOverride[idx] ?? c.suggestedCategoryId ?? ''}
                            onChange={(e) =>
                              setSmsCategoryOverride({
                                ...smsCategoryOverride,
                                [idx]: e.target.value,
                              })
                            }
                            className="fw-input w-full px-2.5 py-1.5 text-xs"
                          >
                            <option value="">Choose category</option>
                            {categories
                              .filter((cat) =>
                                c.direction === 'CREDIT'
                                  ? cat.kind === 'INCOME'
                                  : cat.kind === 'EXPENSE'
                              )
                              .map((cat) => (
                                <option key={cat.id} value={cat.id}>
                                  {cat.name}
                                </option>
                              ))}
                          </select>
                        </div>

                        <div
                          className={`font-mono-num text-right text-sm font-semibold md:col-span-2 ${
                            c.direction === 'CREDIT' ? 'fw-text-income' : 'fw-text-expense'
                          }`}
                        >
                          {c.direction === 'CREDIT' ? '+' : '-'}
                          {formatInrFromPaise(c.amountPaise ?? 0)}
                        </div>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-6">
          <div className="fw-card p-4 sm:p-6">
            <div className="mb-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-[#172033] dark:text-[#F3F6FC]">
                  Target Account for Statement
                </label>
                <select
                  value={csvAccountId || accounts[0]?.id}
                  onChange={(e) => setCsvAccountId(e.target.value)}
                  className="fw-input w-full px-3 py-2 text-sm"
                >
                  {accounts.map((a) => (
                    <option key={a.id} value={a.id}>
                      {formatAccountOptionLabel(a)}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-[#172033] dark:text-[#F3F6FC]">
                  Upload Bank Statement CSV
                </label>
                <label className="flex cursor-pointer items-center justify-center gap-2 rounded-[10px] border border-dashed border-[#E2E8F0] px-3 py-2 text-xs font-medium text-[#172033] transition-colors hover:bg-[#EEF2F9] dark:border-[#26364D] dark:text-[#F3F6FC] dark:hover:bg-[#16243A]">
                  <Upload className="h-4 w-4" />
                  <span>{csvFileName || 'Choose .csv file'}</span>
                  <input type="file" accept=".csv,text/csv" onChange={handleFileUpload} className="hidden" />
                </label>
              </div>
            </div>

            <div className="mb-2 flex items-center justify-between">
              <span className="text-xs font-medium text-[#64748B] dark:text-[#A4B1C4]">
                CSV Content Preview
              </span>
              <button
                type="button"
                onClick={() => {
                  setCsvText(SAMPLE_CSV_PAYLOAD);
                  setCsvFileName('sbi-dec-statement.csv');
                }}
                className="text-xs font-medium text-[var(--fw-secondary)] hover:underline dark:text-[var(--fw-secondary)]"
              >
                Load Sample Bank Statement CSV
              </button>
            </div>
            <textarea
              rows={5}
              value={csvText}
              onChange={(e) => setCsvText(e.target.value)}
              placeholder="Date,Narration,Debit,Credit,RefNo"
              className="fw-input font-mono-num w-full bg-[#F5F7FC] p-3 text-xs dark:bg-[#08111F]"
            />
            <div className="mt-4 flex justify-end">
              <button
                type="button"
                disabled={busy || !csvText.trim()}
                onClick={handleParseCsv}
                className="fw-btn-primary px-4 py-2 text-sm disabled:opacity-50"
              >
                Analyze & Detect Duplicates
              </button>
            </div>
          </div>

          {csvRows.length > 0 && (
            <div className="fw-card p-4 sm:p-6">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-display text-base font-semibold text-[#172033] dark:text-[#F3F6FC]">
                  Statement Import Preview ({csvRows.length} rows)
                </h2>
                <button
                  type="button"
                  onClick={handleCommitCsv}
                  disabled={busy || accounts.length === 0}
                  className="fw-btn-primary px-4 py-2 text-xs disabled:opacity-50"
                >
                  Import Confirmed Records
                </button>
              </div>
              <div className="divide-y divide-[#E2E8F0] dark:divide-[#26364D]">
                {csvRows.map((row, idx) => (
                  <div key={row.rowIndex} className="grid grid-cols-1 items-center gap-3 py-3 md:grid-cols-12">
                    <div className="flex items-start gap-3 md:col-span-6">
                      <input
                        type="checkbox"
                        checked={row.selected}
                        onChange={(e) => {
                          const next = [...csvRows];
                          next[idx] = { ...row, selected: e.target.checked };
                          setCsvRows(next);
                        }}
                        className="mt-1 h-4 w-4 accent-[var(--fw-primary)] dark:accent-[var(--fw-primary)]"
                      />
                      <div>
                        <div className="text-sm font-medium text-[#172033] dark:text-[#F3F6FC]">
                          {row.merchant}
                        </div>
                        <div className="font-mono-num text-xs text-[#64748B] dark:text-[#A4B1C4]">
                          {row.date} · {row.description}
                        </div>
                        {row.isPotentialDuplicate && (
                          <div className="fw-text-warning mt-1 text-xs font-medium">
                            Duplicate detected: {row.duplicateReason}
                          </div>
                        )}
                      </div>
                    </div>
                    <div className="md:col-span-4">
                      <select
                        value={row.suggestedCategoryId}
                        onChange={(e) => {
                          const next = [...csvRows];
                          next[idx] = { ...row, suggestedCategoryId: e.target.value };
                          setCsvRows(next);
                        }}
                        className="fw-input w-full px-2.5 py-1.5 text-xs"
                      >
                        {categories
                          .filter((c) => c.kind === (row.type === 'INCOME' ? 'INCOME' : 'EXPENSE'))
                          .map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.name}
                            </option>
                          ))}
                      </select>
                    </div>
                    <div
                      className={`font-mono-num text-right text-sm font-semibold md:col-span-2 ${
                        row.type === 'INCOME' ? 'fw-text-income' : 'fw-text-expense'
                      }`}
                    >
                      {row.type === 'INCOME' ? '+' : '-'}
                      {formatInrFromPaise(row.amountPaise)}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {batches.length > 0 && (
        <div className="fw-card p-4 sm:p-6">
          <h2 className="font-display mb-3 text-sm font-semibold text-[#172033] dark:text-[#F3F6FC]">
            Recent Import History
          </h2>
          <div className="divide-y divide-[#E2E8F0] text-xs dark:divide-[#26364D]">
            {batches.slice(0, 5).map((b) => (
              <div key={b.id} className="flex flex-wrap items-center justify-between gap-1 py-2.5 sm:gap-4">
                <span className="text-[#172033] dark:text-[#F3F6FC]">
                  {b.source} Import{b.fileName ? ` (${b.fileName})` : ''} ·{' '}
                  {new Date(b.createdAt).toLocaleString('en-IN')}
                </span>
                <span className="font-mono-num text-[#64748B] dark:text-[#A4B1C4]">
                  {b.importedCount} imported · {b.duplicatesSkipped} duplicate skipped
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
