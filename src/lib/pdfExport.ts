import { jsPDF } from 'jspdf';
import { checkBudgetCategoryExceeded } from '../../shared/financeEngine.ts';
import type {
  AccountRecord,
  CategoryRecord,
  DashboardResponse,
  TransactionRecord,
  UserProfile,
} from '../../shared/types.ts';
import { formatShortDate } from './format.ts';

export interface MonthlyPdfExportOptions {
  user: UserProfile;
  dashboard: DashboardResponse;
  accounts: AccountRecord[];
  categories: CategoryRecord[];
  transactions: TransactionRecord[];
  startDate?: string;
  endDate?: string;
  accountId?: string;
  hideBalances?: boolean;
}

/**
 * Formats paise using ASCII-safe "INR" prefix so standard PDF fonts render cleanly
 * without missing Unicode glyph artifacts.
 */
function formatPdfInr(paise: number, hide = false): string {
  if (hide) return 'INR *****';
  const rupees = paise / 100;
  const sign = rupees < 0 ? '-' : '';
  const absFormatted = Math.abs(rupees).toLocaleString('en-IN', {
    minimumFractionDigits: Math.abs(paise) % 100 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  });
  return `${sign}INR ${absFormatted}`;
}

function truncateText(value: string, maxLen: number): string {
  const clean = value.replace(/\s+/g, ' ').trim();
  if (clean.length <= maxLen) return clean;
  return `${clean.slice(0, Math.max(1, maxLen - 3))}...`;
}

export function generateMonthlySummaryPdf(options: MonthlyPdfExportOptions): {
  fileName: string;
  transactionCount: number;
} {
  const {
    user,
    dashboard,
    accounts,
    categories,
    transactions,
    startDate,
    endDate,
    accountId,
    hideBalances = false,
  } = options;

  const effectiveStart = startDate || dashboard.startDate;
  const effectiveEnd = endDate || dashboard.endDate;
  const selectedAccount = accountId
    ? accounts.find((a) => a.id === accountId)
    : undefined;

  const filteredTxs = transactions
    .filter((t) => {
      if (effectiveStart && t.date < effectiveStart) return false;
      if (effectiveEnd && t.date > effectiveEnd) return false;
      if (accountId && t.accountId !== accountId && t.toAccountId !== accountId) {
        return false;
      }
      return true;
    })
    .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt));

  const useCustomMetrics = Boolean(startDate || endDate || accountId);
  const periodIncomePaise = useCustomMetrics
    ? filteredTxs
        .filter((t) => t.type === 'INCOME' || t.type === 'REFUND')
        .reduce((sum, t) => sum + t.amountPaise, 0)
    : dashboard.periodIncomePaise;

  const periodExpensePaise = useCustomMetrics
    ? filteredTxs
        .filter((t) => t.type === 'EXPENSE')
        .reduce((sum, t) => sum + t.amountPaise, 0)
    : dashboard.periodExpensePaise;

  const netCashFlowPaise = periodIncomePaise - periodExpensePaise;

  const categorySpendMap = new Map<string, number>();
  for (const tx of filteredTxs) {
    if (tx.type !== 'EXPENSE') continue;
    if (tx.splits && tx.splits.length > 0) {
      for (const s of tx.splits) {
        categorySpendMap.set(
          s.categoryId,
          (categorySpendMap.get(s.categoryId) ?? 0) + s.amountPaise
        );
      }
    } else if (tx.categoryId) {
      categorySpendMap.set(
        tx.categoryId,
        (categorySpendMap.get(tx.categoryId) ?? 0) + tx.amountPaise
      );
    }
  }

  const categoryBreakdown = useCustomMetrics
    ? Array.from(categorySpendMap.entries())
        .map(([catId, amountPaise]) => {
          const cat = categories.find((c) => c.id === catId);
          return {
            categoryId: catId,
            categoryName: cat?.name ?? 'Other',
            amountPaise,
            sharePct:
              periodExpensePaise > 0
                ? Math.round((amountPaise / periodExpensePaise) * 1000) / 10
                : 0,
          };
        })
        .sort((a, b) => b.amountPaise - a.amountPaise)
    : dashboard.spendingByCategory;

  const doc = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const marginX = 40;
  const contentWidth = pageWidth - marginX * 2;
  let y = 0;

  const ensureSpace = (neededHeight: number) => {
    if (y + neededHeight <= pageHeight - 48) return;
    doc.addPage();
    y = 44;
  };

  const drawSectionHeading = (title: string, subtitle?: string) => {
    ensureSpace(38);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(11, 31, 77); // Deep Navy #0B1F4D
    doc.text(title, marginX, y);
    if (subtitle) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.5);
      doc.setTextColor(100, 116, 139); // #64748B
      doc.text(subtitle, pageWidth - marginX, y, { align: 'right' });
    }
    y += 6;
    doc.setDrawColor(226, 232, 240); // #E2E8F0
    doc.setLineWidth(0.75);
    doc.line(marginX, y, pageWidth - marginX, y);
    y += 14;
  };

  // Top Brand Header Banner
  doc.setFillColor(11, 31, 77); // #0B1F4D
  doc.rect(0, 0, pageWidth, 88, 'F');

  doc.setFillColor(18, 128, 92); // #12805C accent rule
  doc.rect(0, 88, pageWidth, 3, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(17);
  doc.setTextColor(255, 255, 255);
  doc.text('SMS Finance Wallet', marginX, 34);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(203, 213, 225);
  doc.text('Executive Monthly Financial Summary Statement', marginX, 52);

  doc.setFontSize(8.5);
  doc.text(
    `Prepared for: ${truncateText(user.name, 36)} (${truncateText(user.email, 42)})`,
    marginX,
    70
  );

  const periodLabel = `${formatShortDate(effectiveStart, user.preferences.dateFormat)} to ${formatShortDate(effectiveEnd, user.preferences.dateFormat)}`;
  const scopeLabel = selectedAccount
    ? `${selectedAccount.name} (${selectedAccount.accountMask})`
    : 'All Included Accounts';
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(255, 255, 255);
  doc.text(periodLabel, pageWidth - marginX, 34, { align: 'right' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(203, 213, 225);
  doc.text(`Scope: ${truncateText(scopeLabel, 34)}`, pageWidth - marginX, 50, {
    align: 'right',
  });
  doc.text(
    `Generated: ${new Date().toLocaleDateString('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    })}`,
    pageWidth - marginX,
    66,
    { align: 'right' }
  );

  y = 114;

  // KPI Summary Cards Row
  const kpiGap = 10;
  const cardWidth = (contentWidth - kpiGap * 3) / 4;
  const kpiCards: Array<{
    label: string;
    value: string;
    subtext: string;
    rgb: [number, number, number];
  }> = [
    {
      label: 'NET WORTH',
      value: formatPdfInr(dashboard.netWorthPaise, hideBalances),
      subtext: `Health: ${dashboard.healthScore.overallScore}/100`,
      rgb: [11, 31, 77],
    },
    {
      label: 'PERIOD INCOME',
      value: formatPdfInr(periodIncomePaise, hideBalances),
      subtext: `${filteredTxs.filter((t) => t.type === 'INCOME' || t.type === 'REFUND').length} credit entries`,
      rgb: [18, 128, 92],
    },
    {
      label: 'PERIOD EXPENSES',
      value: formatPdfInr(periodExpensePaise, hideBalances),
      subtext: `${filteredTxs.filter((t) => t.type === 'EXPENSE').length} debit entries`,
      rgb: [220, 38, 38],
    },
    {
      label: 'NET CASH FLOW',
      value: formatPdfInr(netCashFlowPaise, hideBalances),
      subtext: netCashFlowPaise >= 0 ? 'Positive surplus' : 'Net deficit',
      rgb: netCashFlowPaise >= 0 ? [37, 99, 235] : [220, 38, 38],
    },
  ];

  kpiCards.forEach((card, idx) => {
    const x = marginX + idx * (cardWidth + kpiGap);
    doc.setFillColor(245, 247, 252); // #F5F7FC
    doc.setDrawColor(226, 232, 240);
    doc.roundedRect(x, y, cardWidth, 58, 6, 6, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7);
    doc.setTextColor(100, 116, 139);
    doc.text(card.label, x + 9, y + 16);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.setTextColor(...card.rgb);
    doc.text(truncateText(card.value, 18), x + 9, y + 34);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text(card.subtext, x + 9, y + 48);
  });

  y += 78;

  // Section 1: Category Expenditure Breakdown
  drawSectionHeading(
    'Category Expenditure Breakdown',
    `Total Expense: ${formatPdfInr(periodExpensePaise, hideBalances)}`
  );

  if (categoryBreakdown.length === 0) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(100, 116, 139);
    doc.text('No expenses recorded within the selected reporting period.', marginX, y);
    y += 22;
  } else {
    // Table Header
    doc.setFillColor(238, 242, 249);
    doc.rect(marginX, y - 10, contentWidth, 18, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(23, 32, 51);
    doc.text('Category', marginX + 8, y + 2);
    doc.text('Amount', pageWidth - marginX - 75, y + 2, { align: 'right' });
    doc.text('Share', pageWidth - marginX - 8, y + 2, { align: 'right' });
    y += 16;

    categoryBreakdown.forEach((cat, idx) => {
      ensureSpace(20);
      if (idx % 2 === 1) {
        doc.setFillColor(248, 250, 252);
        doc.rect(marginX, y - 10, contentWidth, 17, 'F');
      }
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.5);
      doc.setTextColor(23, 32, 51);
      doc.text(truncateText(cat.categoryName, 40), marginX + 8, y + 1);
      doc.text(formatPdfInr(cat.amountPaise, hideBalances), pageWidth - marginX - 75, y + 1, {
        align: 'right',
      });
      doc.setTextColor(100, 116, 139);
      doc.text(`${cat.sharePct}%`, pageWidth - marginX - 8, y + 1, { align: 'right' });
      y += 17;
    });
    y += 10;
  }

  // Section 2: Monthly Budget Utilization
  const monthKey = effectiveStart.slice(0, 7);
  const budgetChecks = dashboard.budgetUtilization.categoryBreakdown.map((b) =>
    checkBudgetCategoryExceeded({
      categoryId: b.categoryId,
      categoryName: b.categoryName,
      limitPaise: b.limitPaise,
      spentPaise: b.spentPaise,
      monthKey,
    })
  );

  if (dashboard.budgetUtilization.totalLimitPaise > 0 || budgetChecks.length > 0) {
    drawSectionHeading(
      'Monthly Budget Utilization',
      `Overall: ${formatPdfInr(dashboard.budgetUtilization.totalSpentPaise, hideBalances)} / ${formatPdfInr(dashboard.budgetUtilization.totalLimitPaise, hideBalances)} (${dashboard.budgetUtilization.utilizationPct}%)`
    );

    if (budgetChecks.length === 0) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9);
      doc.setTextColor(100, 116, 139);
      doc.text('No individual category limits configured for this month.', marginX, y);
      y += 22;
    } else {
      doc.setFillColor(238, 242, 249);
      doc.rect(marginX, y - 10, contentWidth, 18, 'F');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8);
      doc.setTextColor(23, 32, 51);
      doc.text('Category', marginX + 8, y + 2);
      doc.text('Spent', marginX + 225, y + 2, { align: 'right' });
      doc.text('Limit', marginX + 325, y + 2, { align: 'right' });
      doc.text('Status', pageWidth - marginX - 8, y + 2, { align: 'right' });
      y += 16;

      budgetChecks.forEach((b, idx) => {
        ensureSpace(20);
        if (idx % 2 === 1) {
          doc.setFillColor(248, 250, 252);
          doc.rect(marginX, y - 10, contentWidth, 17, 'F');
        }
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(8.5);
        doc.setTextColor(23, 32, 51);
        doc.text(truncateText(b.categoryName, 26), marginX + 8, y + 1);
        doc.text(formatPdfInr(b.spentPaise, hideBalances), marginX + 225, y + 1, {
          align: 'right',
        });
        doc.text(formatPdfInr(b.limitPaise, hideBalances), marginX + 325, y + 1, {
          align: 'right',
        });

        const statusStr = b.isExceeded
          ? `Over (${b.utilizationPct}%)`
          : b.isApproachingLimit
            ? `Near limit (${b.utilizationPct}%)`
            : `On track (${b.utilizationPct}%)`;
        if (b.isExceeded) {
          doc.setTextColor(18, 128, 92); // Accent token in light theme (#12805C)
        } else if (b.isApproachingLimit) {
          doc.setTextColor(37, 99, 235);
        } else {
          doc.setTextColor(11, 31, 77);
        }
        doc.setFont('helvetica', 'bold');
        doc.text(statusStr, pageWidth - marginX - 8, y + 1, { align: 'right' });
        y += 17;
      });
      y += 10;
    }
  }

  // Section 3: Account Balances Snapshot
  const scopedAccounts = selectedAccount ? [selectedAccount] : accounts;
  if (scopedAccounts.length > 0) {
    drawSectionHeading(
      'Accounts Balance Snapshot',
      `Tracked Liquid Assets: ${formatPdfInr(dashboard.totalTrackedAssetsPaise, hideBalances)}`
    );

    doc.setFillColor(238, 242, 249);
    doc.rect(marginX, y - 10, contentWidth, 18, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(23, 32, 51);
    doc.text('Account', marginX + 8, y + 2);
    doc.text('Institution / Type', marginX + 200, y + 2);
    doc.text('Balance', pageWidth - marginX - 8, y + 2, { align: 'right' });
    y += 16;

    scopedAccounts.forEach((acc, idx) => {
      ensureSpace(20);
      if (idx % 2 === 1) {
        doc.setFillColor(248, 250, 252);
        doc.rect(marginX, y - 10, contentWidth, 17, 'F');
      }
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.5);
      doc.setTextColor(23, 32, 51);
      doc.text(
        truncateText(`${acc.name}${acc.accountMask ? ` (xx${acc.accountMask})` : ''}`, 30),
        marginX + 8,
        y + 1
      );
      doc.setTextColor(100, 116, 139);
      doc.text(
        truncateText(`${acc.institution} - ${acc.type.replace(/_/g, ' ')}`, 32),
        marginX + 200,
        y + 1
      );
      const bal = acc.currentBalancePaise ?? acc.openingBalancePaise;
      doc.setTextColor(bal < 0 ? 220 : 23, bal < 0 ? 38 : 32, bal < 0 ? 38 : 51);
      doc.text(formatPdfInr(bal, hideBalances), pageWidth - marginX - 8, y + 1, {
        align: 'right',
      });
      y += 17;
    });
    y += 10;
  }

  // Section 4: Period Transaction Ledger (up to 45 entries)
  const displayTxs = filteredTxs.slice(0, 45);
  drawSectionHeading(
    'Period Transactions Ledger',
    `Showing ${displayTxs.length} of ${filteredTxs.length} entry(s)`
  );

  if (displayTxs.length === 0) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(100, 116, 139);
    doc.text('No transactions matched the selected date and account filters.', marginX, y);
  } else {
    doc.setFillColor(238, 242, 249);
    doc.rect(marginX, y - 10, contentWidth, 18, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(23, 32, 51);
    doc.text('Date', marginX + 8, y + 2);
    doc.text('Merchant / Description', marginX + 78, y + 2);
    doc.text('Category', marginX + 260, y + 2);
    doc.text('Type', marginX + 365, y + 2);
    doc.text('Amount', pageWidth - marginX - 8, y + 2, { align: 'right' });
    y += 16;

    displayTxs.forEach((tx, idx) => {
      ensureSpace(20);
      if (idx % 2 === 1) {
        doc.setFillColor(248, 250, 252);
        doc.rect(marginX, y - 10, contentWidth, 17, 'F');
      }
      const catName = tx.splits?.length
        ? 'Split'
        : categories.find((c) => c.id === tx.categoryId)?.name ??
          (tx.type === 'TRANSFER' ? 'Transfer' : 'Other');

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8);
      doc.setTextColor(100, 116, 139);
      doc.text(formatShortDate(tx.date, user.preferences.dateFormat), marginX + 8, y + 1);

      doc.setTextColor(23, 32, 51);
      doc.text(truncateText(tx.merchant || tx.description, 28), marginX + 78, y + 1);

      doc.setTextColor(100, 116, 139);
      doc.text(truncateText(catName, 17), marginX + 260, y + 1);
      doc.text(tx.type === 'CREDIT_CARD_PAYMENT' ? 'CC PAY' : tx.type, marginX + 365, y + 1);

      if (tx.type === 'INCOME' || tx.type === 'REFUND') {
        doc.setTextColor(18, 128, 92);
      } else if (tx.type === 'EXPENSE') {
        doc.setTextColor(220, 38, 38);
      } else {
        doc.setTextColor(37, 99, 235);
      }
      doc.setFont('helvetica', 'bold');
      doc.text(formatPdfInr(tx.amountPaise, hideBalances), pageWidth - marginX - 8, y + 1, {
        align: 'right',
      });
      y += 17;
    });
  }

  // Page numbers & clean footer on every page
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.5);
    doc.line(marginX, pageHeight - 32, pageWidth - marginX, pageHeight - 32);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text(
      'SMS Finance Wallet - Monthly Financial Summary Statement',
      marginX,
      pageHeight - 20
    );
    doc.text(`Page ${p} of ${totalPages}`, pageWidth - marginX, pageHeight - 20, {
      align: 'right',
    });
  }

  const fileSlug = `${effectiveStart.slice(0, 7) || 'monthly'}-financial-summary.pdf`;
  const fileName = `sms-finance-wallet-${fileSlug}`;
  doc.save(fileName);

  return { fileName, transactionCount: filteredTxs.length };
}

export interface LedgerPdfExportOptions {
  returnBase64?: boolean;
  transactions: TransactionRecord[];
  accounts: AccountRecord[];
  categories: CategoryRecord[];
  startDate?: string;
  endDate?: string;
  dateFormat?: 'DD/MM/YYYY' | 'YYYY-MM-DD';
  hideBalances?: boolean;
}

export function generateTransactionsLedgerPdf(options: LedgerPdfExportOptions): {
  fileName: string;
  transactionCount: number;
  base64?: string;
} {
  const {
    transactions,
    accounts,
    categories,
    startDate = '',
    endDate = '',
    dateFormat = 'DD/MM/YYYY',
    hideBalances = false,
  } = options;

  let incomePaise = 0;
  let expensePaise = 0;
  for (const tx of transactions) {
    if (tx.type === 'INCOME' || tx.type === 'REFUND') {
      incomePaise += tx.amountPaise;
    } else if (tx.type === 'EXPENSE') {
      expensePaise += tx.amountPaise;
    }
  }
  const netPaise = incomePaise - expensePaise;

  const doc = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const marginX = 36;
  const contentWidth = pageWidth - marginX * 2;
  let y = 0;

  // Header Banner
  doc.setFillColor(11, 31, 77); // #0B1F4D
  doc.rect(0, 0, pageWidth, 82, 'F');
  doc.setFillColor(18, 128, 92); // #12805C
  doc.rect(0, 82, pageWidth, 3, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.setTextColor(255, 255, 255);
  doc.text('SMS Finance Wallet', marginX, 34);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(203, 213, 225);
  doc.text('Transaction Ledger Export Statement', marginX, 52);

  const periodLabel =
    startDate || endDate
      ? `${startDate ? formatShortDate(startDate, dateFormat) : 'Start'} to ${
          endDate ? formatShortDate(endDate, dateFormat) : 'Present'
        }`
      : 'All Recorded Dates';

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(255, 255, 255);
  doc.text(periodLabel, pageWidth - marginX, 34, { align: 'right' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(203, 213, 225);
  doc.text(
    `Generated: ${new Date().toLocaleDateString('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    })}`,
    pageWidth - marginX,
    52,
    { align: 'right' }
  );

  y = 104;

  // 4-Card Summary Row
  const kpiGap = 10;
  const cardWidth = (contentWidth - kpiGap * 3) / 4;
  const summaryCards: Array<{
    label: string;
    value: string;
    rgb: [number, number, number];
  }> = [
    {
      label: 'TRANSACTIONS',
      value: `${transactions.length}`,
      rgb: [11, 31, 77],
    },
    {
      label: 'TOTAL INCOME',
      value: formatPdfInr(incomePaise, hideBalances),
      rgb: [18, 128, 92],
    },
    {
      label: 'TOTAL EXPENSES',
      value: formatPdfInr(expensePaise, hideBalances),
      rgb: [220, 38, 38],
    },
    {
      label: 'NET FLOW',
      value: formatPdfInr(netPaise, hideBalances),
      rgb: netPaise >= 0 ? [37, 99, 235] : [220, 38, 38],
    },
  ];

  summaryCards.forEach((card, idx) => {
    const x = marginX + idx * (cardWidth + kpiGap);
    doc.setFillColor(245, 247, 252);
    doc.setDrawColor(226, 232, 240);
    doc.roundedRect(x, y, cardWidth, 48, 5, 5, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7);
    doc.setTextColor(100, 116, 139);
    doc.text(card.label, x + 9, y + 15);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.setTextColor(...card.rgb);
    doc.text(truncateText(card.value, 18), x + 9, y + 34);
  });

  y += 68;

  const drawTableHeader = () => {
    doc.setFillColor(238, 242, 249);
    doc.rect(marginX, y - 10, contentWidth, 18, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(23, 32, 51);
    doc.text('Date', marginX + 6, y + 2);
    doc.text('Merchant / Description', marginX + 66, y + 2);
    doc.text('Category', marginX + 240, y + 2);
    doc.text('Account', marginX + 340, y + 2);
    doc.text('Amount', pageWidth - marginX - 6, y + 2, { align: 'right' });
    y += 16;
  };

  drawTableHeader();

  transactions.forEach((tx, idx) => {
    if (y + 20 > pageHeight - 44) {
      doc.addPage();
      y = 44;
      drawTableHeader();
    }

    if (idx % 2 === 1) {
      doc.setFillColor(248, 250, 252);
      doc.rect(marginX, y - 10, contentWidth, 17, 'F');
    }

    const fromAcc = accounts.find((a) => a.id === tx.accountId)?.name ?? 'Account';
    const toAcc = tx.toAccountId
      ? accounts.find((a) => a.id === tx.toAccountId)?.name ?? 'Account'
      : '';
    const isSelfTx =
      tx.type === 'TRANSFER' &&
      (tx.accountId === tx.toAccountId ||
        tx.tags.some((tag) => tag.toLowerCase() === 'self transaction'));

    const accDisplay =
      tx.toAccountId && (tx.type === 'TRANSFER' || tx.type === 'CREDIT_CARD_PAYMENT')
        ? tx.accountId === tx.toAccountId
          ? `${fromAcc} (Self)`
          : `${fromAcc} -> ${toAcc}`
        : fromAcc;

    const catDisplay =
      tx.type === 'TRANSFER'
        ? isSelfTx
          ? 'Self Transaction'
          : 'Internal Transfer'
        : tx.type === 'CREDIT_CARD_PAYMENT'
          ? 'Card Settlement'
          : tx.splits?.length
            ? 'Split Expense'
            : categories.find((c) => c.id === tx.categoryId)?.name ?? 'Uncategorized';

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(100, 116, 139);
    doc.text(formatShortDate(tx.date, dateFormat), marginX + 6, y + 1);

    doc.setTextColor(23, 32, 51);
    doc.text(truncateText(tx.merchant || tx.description, 30), marginX + 66, y + 1);

    doc.setTextColor(100, 116, 139);
    doc.text(truncateText(catDisplay, 17), marginX + 240, y + 1);
    doc.text(truncateText(accDisplay, 20), marginX + 340, y + 1);

    if (tx.type === 'INCOME' || tx.type === 'REFUND') {
      doc.setTextColor(18, 128, 92);
    } else if (tx.type === 'EXPENSE') {
      doc.setTextColor(220, 38, 38);
    } else {
      doc.setTextColor(37, 99, 235);
    }
    doc.setFont('helvetica', 'bold');
    const amountPrefix =
      tx.type === 'INCOME' || tx.type === 'REFUND'
        ? '+'
        : tx.type === 'EXPENSE'
          ? '-'
          : '';
    doc.text(
      `${amountPrefix}${formatPdfInr(tx.amountPaise, hideBalances)}`,
      pageWidth - marginX - 6,
      y + 1,
      { align: 'right' }
    );
    y += 17;
  });

  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.5);
    doc.line(marginX, pageHeight - 32, pageWidth - marginX, pageHeight - 32);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text('SMS Finance Wallet - Transaction Ledger Statement', marginX, pageHeight - 20);
    doc.text(`Page ${p} of ${totalPages}`, pageWidth - marginX, pageHeight - 20, {
      align: 'right',
    });
  }

  const dateStamp = new Date().toISOString().slice(0, 10);
  const rangeSuffix =
    startDate && endDate
      ? `${startDate}-to-${endDate}`
      : startDate
        ? `from-${startDate}`
        : endDate
          ? `until-${endDate}`
          : `all-${dateStamp}`;
  const fileName = `sms-finance-wallet-transactions-${rangeSuffix}.pdf`;
  if (options.returnBase64) {
    const dataUri = doc.output('datauristring');
    return { fileName, transactionCount: transactions.length, base64: dataUri.slice(dataUri.indexOf(',') + 1) };
  }
  doc.save(fileName);
  return { fileName, transactionCount: transactions.length };
}

