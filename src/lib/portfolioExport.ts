import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { formatCurrency, formatDisplayDate, formatFullDate } from './dates';
import { appendSinglePadPages } from './pdfReport';
import type { CostEntry, DailyLog, PadAnalytics, PadMilestone, WellPad } from '../types/wellpad';

export interface PortfolioPadItem {
  pad: WellPad;
  analytics: PadAnalytics;
  logs?: DailyLog[];
  costs?: CostEntry[];
  milestones?: PadMilestone[];
}

function escapeCsvCell(val: string | number): string {
  const s = String(val ?? '');
  if (s.includes(',') || s.includes('"') || s.includes('\n')) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export function exportPortfolioToCsv(items: PortfolioPadItem[]): void {
  const header = [
    'Code',
    'Name',
    'Field',
    'Rig',
    'Status',
    'Wells',
    'Budget USD',
    'Plan Start',
    'Plan Finish',
    'Cut-Off Date',
    'Actual Earned %',
    'Planned %',
    'Variance pts',
    'SPI',
    '14d Velocity %/d',
    'Required Rate %/d',
    'Prognose Finish',
    'Slip Days',
    'Delayed Rows',
    'Completed Rows',
  ];

  const rows = items.map(({ pad, analytics }) => [
    pad.code,
    pad.name,
    pad.field || '',
    pad.rigName || '',
    pad.status,
    pad.wellCount,
    pad.budgetUsd,
    pad.startDate,
    pad.endDate,
    pad.reportingDate,
    analytics.actualToDatePct.toFixed(2),
    analytics.plannedToDatePct.toFixed(2),
    analytics.variancePts.toFixed(2),
    analytics.spi.toFixed(2),
    analytics.rolling14Rate.toFixed(2),
    analytics.requiredDailyRate.toFixed(2),
    analytics.activeForecast.predictedFinishDate || '',
    analytics.activeForecast.slipDays ?? '',
    analytics.delayedCount,
    analytics.completedCount,
  ]);

  const csv = [header, ...rows].map((r) => r.map(escapeCsvCell).join(',')).join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `portfolio_wellpad_comparison_${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export interface PortfolioPdfOptions {
  includeKpis?: boolean;
  includeComparisonChart?: boolean;
  includeLeaderboard?: boolean;
  includeCategoryHeatmap?: boolean;
  includePadOverviews?: boolean;
  includePadWbsDetails?: boolean;
  customTitle?: string;
  customSubtitle?: string;
}

export function exportPortfolioPdfReport(
  items: PortfolioPadItem[],
  summary: {
    weightedLabel: string;
    avgActual: number;
    avgPlan: number;
    variance: number;
    spi: number;
    totalBudget: number;
    totalWells: number;
  },
  options: PortfolioPdfOptions = {}
): void {
  const opts = {
    includeKpis: options.includeKpis ?? true,
    includeComparisonChart: options.includeComparisonChart ?? true,
    includeLeaderboard: options.includeLeaderboard ?? true,
    includeCategoryHeatmap: options.includeCategoryHeatmap ?? true,
    includePadOverviews: options.includePadOverviews ?? false,
    includePadWbsDetails: options.includePadWbsDetails ?? false,
    customTitle: (options.customTitle || '').trim() || 'Well Pad Portfolio Performance Comparison',
    customSubtitle: (options.customSubtitle || '').trim(),
  };

  const hasPortfolioSection =
    opts.includeKpis || opts.includeComparisonChart || opts.includeLeaderboard || opts.includeCategoryHeatmap;
  const hasPadPages = opts.includePadOverviews || opts.includePadWbsDetails;

  if (items.length === 0 || (!hasPortfolioSection && !hasPadPages)) {
    return;
  }

  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const margin = 12;
  const contentW = pageW - margin * 2;

  const INK: [number, number, number] = [15, 23, 42];
  const TEAL: [number, number, number] = [15, 118, 110];
  const BLUE: [number, number, number] = [29, 78, 216];
  const BLUE_LIGHT: [number, number, number] = [147, 197, 253];
  const AMBER: [number, number, number] = [217, 119, 6];
  const RED: [number, number, number] = [185, 28, 28];
  const LINE: [number, number, number] = [226, 232, 240];
  const MUTED: [number, number, number] = [100, 116, 139];

  let y = 26;

  if (hasPortfolioSection) {
    // Header band
    doc.setFillColor(...INK);
    doc.rect(0, 0, pageW, 20, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(13);
    doc.setTextColor(255, 255, 255);
    doc.text(opts.customTitle, margin, 9.5);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.8);
    doc.setTextColor(203, 213, 225);
    const subParts = [
      opts.customSubtitle || null,
      `${items.length} well pad${items.length === 1 ? '' : 's'} compared`,
      summary.weightedLabel,
      `${summary.totalWells} planned wells`,
      `${formatCurrency(summary.totalBudget)} total budget`,
    ].filter(Boolean);
    doc.text(subParts.join('  ·  '), margin, 15.2);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(251, 191, 36);
    doc.text('MLN PHASE 5 WELLPADS MONITORING', pageW - margin, 9.2, { align: 'right' });
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(226, 232, 240);
    doc.text(`Generated ${formatFullDate(new Date().toISOString().slice(0, 10))}`, pageW - margin, 15.2, { align: 'right' });
  }

  // KPI band
  if (opts.includeKpis) {
    const kpis = [
      { label: 'Pads Compared', value: String(items.length), color: INK },
      { label: 'Portfolio Earned', value: `${summary.avgActual.toFixed(1)}%`, color: TEAL },
      { label: 'Portfolio Plan', value: `${summary.avgPlan.toFixed(1)}%`, color: BLUE },
      {
        label: 'Schedule Variance',
        value: `${summary.variance >= 0 ? '+' : ''}${summary.variance.toFixed(1)}%`,
        color: summary.variance >= 0 ? TEAL : summary.variance > -10 ? AMBER : RED,
      },
      { label: 'Portfolio SPI', value: summary.spi.toFixed(2), color: summary.spi >= 1 ? TEAL : summary.spi >= 0.9 ? AMBER : RED },
      { label: 'Total Budget', value: formatCurrency(summary.totalBudget), color: INK },
    ];
    const gap = 3;
    const kpiW = (contentW - gap * 5) / 6;
    kpis.forEach((k, idx) => {
      const kx = margin + idx * (kpiW + gap);
      doc.setFillColor(255, 255, 255);
      doc.setDrawColor(...LINE);
      doc.setLineWidth(0.3);
      doc.roundedRect(kx, y, kpiW, 17, 1.5, 1.5, 'FD');
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.6);
      doc.setTextColor(...MUTED);
      doc.text(k.label, kx + 3, y + 5);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(12);
      doc.setTextColor(...k.color);
      doc.text(k.value, kx + 3, y + 12.2);
    });
    y += 23;
  }

  // Vector bar comparison chart (Planned vs Actual with data labels)
  if (opts.includeComparisonChart) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.setTextColor(...INK);
    doc.text('Actual Earned vs. Baseline Plan (%)', margin, y);
    y += 3;

    const chartH = 54;
    doc.setFillColor(255, 255, 255);
    doc.setDrawColor(...LINE);
    doc.setLineWidth(0.3);
    doc.roundedRect(margin, y, contentW, chartH, 1.8, 1.8, 'FD');

    // Legend
    doc.setFillColor(...BLUE_LIGHT);
    doc.rect(margin + 10, y + 3.2, 3.2, 2.6, 'F');
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.5);
    doc.setTextColor(...MUTED);
    doc.text('Baseline Plan', margin + 14.5, y + 5.4);
    doc.setFillColor(...TEAL);
    doc.rect(margin + 35, y + 3.2, 3.2, 2.6, 'F');
    doc.text('Actual Earned', margin + 39.5, y + 5.4);

    const plotX = margin + 12;
    const plotY = y + 9;
    const plotW = contentW - 18;
    const plotH = chartH - 17;

    // Grid lines
    [0, 25, 50, 75, 100].forEach((pct) => {
      const gy = plotY + plotH - (pct / 100) * plotH;
      doc.setDrawColor(...LINE);
      doc.setLineWidth(0.18);
      doc.line(plotX, gy, plotX + plotW, gy);
      doc.setFont('courier', 'normal');
      doc.setFontSize(6);
      doc.setTextColor(...MUTED);
      doc.text(`${pct}%`, plotX - 1.5, gy + 1.5, { align: 'right' });
    });

    const slotW = plotW / items.length;
    const barW = Math.min(11, Math.max(3.5, slotW * 0.28));
    items.forEach(({ pad, analytics }, idx) => {
      const cx = plotX + idx * slotW + slotW / 2;
      const planPct = Math.min(100, Math.max(0, analytics.plannedToDatePct));
      const actPct = Math.min(100, Math.max(0, analytics.actualToDatePct));
      const planH = (planPct / 100) * plotH;
      const actH = (actPct / 100) * plotH;

      doc.setFillColor(...BLUE_LIGHT);
      doc.rect(cx - barW - 0.6, plotY + plotH - planH, barW, planH, 'F');
      doc.setFillColor(...TEAL);
      doc.rect(cx + 0.6, plotY + plotH - actH, barW, actH, 'F');

      // Direct data labels above bars
      doc.setFont('courier', 'normal');
      doc.setFontSize(5.5);
      doc.setTextColor(...MUTED);
      doc.text(`${planPct.toFixed(0)}%`, cx - barW / 2 - 0.6, plotY + plotH - planH - 1, { align: 'center' });
      doc.setFont('courier', 'bold');
      doc.setTextColor(...INK);
      doc.text(`${actPct.toFixed(1)}%`, cx + barW / 2 + 0.6, plotY + plotH - actH - 1, { align: 'center' });

      // X-axis label
      doc.setFont('courier', 'normal');
      doc.setFontSize(6.2);
      doc.setTextColor(...INK);
      doc.text(pad.code.slice(0, 10), cx, plotY + plotH + 4, { align: 'center' });
    });

    y += chartH + 7;
  }

  // Leaderboard table
  if (opts.includeLeaderboard) {
    if (y + 30 > pageH - 16) {
      doc.addPage();
      y = 16;
    }
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.setTextColor(...INK);
    doc.text('Pad Performance Leaderboard', margin, y);

    autoTable(doc, {
      startY: y + 3,
      margin: { left: margin, right: margin, bottom: 16 },
      head: [['Code', 'Well Pad Name', 'Field', 'Status', 'Actual', 'Plan', 'Var', 'SPI', '14d Rate', 'Prognose', 'Slip', 'Budget']],
      body: items.map(({ pad, analytics }) => [
        pad.code,
        pad.name,
        pad.field || '—',
        pad.status.replace('_', ' '),
        `${analytics.actualToDatePct.toFixed(1)}%`,
        `${analytics.plannedToDatePct.toFixed(1)}%`,
        `${analytics.variancePts >= 0 ? '+' : ''}${analytics.variancePts.toFixed(1)}%`,
        analytics.spi.toFixed(2),
        `${analytics.rolling14Rate.toFixed(2)}%/d`,
        analytics.activeForecast.predictedFinishDate ? formatDisplayDate(analytics.activeForecast.predictedFinishDate) : '—',
        analytics.activeForecast.slipDays === null
          ? '—'
          : analytics.activeForecast.slipDays > 0
            ? `+${analytics.activeForecast.slipDays}d`
            : `${analytics.activeForecast.slipDays}d`,
        formatCurrency(pad.budgetUsd),
      ]),
      theme: 'grid',
      styles: { fontSize: 7.2, cellPadding: 2.3, textColor: INK, lineColor: LINE, lineWidth: 0.2 },
      headStyles: { fillColor: INK, textColor: 255, fontStyle: 'bold' },
      columnStyles: {
        0: { cellWidth: 18, font: 'courier', fontStyle: 'bold' },
        1: { cellWidth: 50 },
        2: { cellWidth: 34 },
        3: { cellWidth: 18 },
        4: { cellWidth: 17, halign: 'right', font: 'courier' },
        5: { cellWidth: 17, halign: 'right', font: 'courier' },
        6: { cellWidth: 18, halign: 'right', font: 'courier' },
        7: { cellWidth: 14, halign: 'right', font: 'courier' },
        8: { cellWidth: 21, halign: 'right', font: 'courier' },
        9: { cellWidth: 24, halign: 'center', font: 'courier' },
        10: { cellWidth: 16, halign: 'right', font: 'courier' },
        11: { cellWidth: 22, halign: 'right', font: 'courier' },
      },
      didParseCell(hook) {
        if (hook.section !== 'body') return;
        if (hook.column.index === 6) {
          const txt = String(hook.cell.raw || '');
          if (txt.startsWith('-')) hook.cell.styles.textColor = RED;
          else if (txt.startsWith('+')) hook.cell.styles.textColor = TEAL;
        }
        if (hook.column.index === 10) {
          const txt = String(hook.cell.raw || '');
          if (txt.startsWith('+')) hook.cell.styles.textColor = AMBER;
        }
      },
    });
    y = ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? y + 30) + 9;
  }

  // Cross-Pad WBS Category Completion Heatmap
  if (opts.includeCategoryHeatmap) {
    const catMap = new Map<string, { code: string; name: string; byPad: Record<string, number> }>();
    items.forEach(({ pad, analytics }) => {
      analytics.categories.forEach((c) => {
        let entry = catMap.get(c.categoryCode);
        if (!entry) {
          entry = { code: c.categoryCode, name: c.categoryName, byPad: {} };
          catMap.set(c.categoryCode, entry);
        }
        entry.byPad[pad.id] = c.categoryProgressPct;
      });
    });
    const rows = Array.from(catMap.values()).sort((a, b) =>
      a.code.localeCompare(b.code, undefined, { numeric: true })
    );

    if (rows.length > 0) {
      if (y + 42 > pageH - 16) {
        doc.addPage();
        y = 16;
      }
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(10.5);
      doc.setTextColor(...INK);
      doc.text('Cross-Pad WBS Category Completion (%)', margin, y);

      autoTable(doc, {
        startY: y + 3,
        margin: { left: margin, right: margin, bottom: 16 },
        head: [['WBS Category', ...items.map(({ pad }) => pad.code), 'Avg']],
        body: rows.map((row) => {
          const vals = items.map((x) => row.byPad[x.pad.id]).filter((v): v is number => v !== undefined);
          const avg = vals.length > 0 ? vals.reduce((s, v) => s + v, 0) / vals.length : null;
          return [
            `${row.code}. ${row.name}`,
            ...items.map(({ pad }) => {
              const v = row.byPad[pad.id];
              return v !== undefined ? `${v.toFixed(1)}%` : '—';
            }),
            avg !== null ? `${avg.toFixed(1)}%` : '—',
          ];
        }),
        theme: 'grid',
        styles: { fontSize: 6.9, cellPadding: 2, textColor: INK, lineColor: LINE, lineWidth: 0.18 },
        headStyles: { fillColor: INK, textColor: 255, fontStyle: 'bold' },
        didParseCell(hook) {
          if (hook.section !== 'body') return;
          if (hook.column.index === 0) return;
          hook.cell.styles.halign = 'center';
          hook.cell.styles.font = 'courier';
          const txt = String(hook.cell.raw || '');
          const num = parseFloat(txt);
          if (!Number.isFinite(num)) return;
          if (num >= 99.5) hook.cell.styles.fillColor = [209, 250, 229];
          else if (num >= 70) hook.cell.styles.fillColor = [240, 253, 250];
          else if (num >= 30) hook.cell.styles.fillColor = [239, 246, 255];
          else if (num > 0) hook.cell.styles.fillColor = [255, 251, 235];
          else hook.cell.styles.fillColor = [248, 250, 252];
        },
      });
    }
  }

  // Append per-pad Overview & S-Curve (and optional WBS diagnostics, logs, EV & milestones) pages
  if (hasPadPages) {
    let anyPageWritten = hasPortfolioSection;
    items.forEach(({ pad, analytics, logs, costs, milestones }) => {
      const added = appendSinglePadPages(
        doc,
        pad,
        analytics,
        {
          includeParameters: opts.includePadOverviews,
          includeKpis: opts.includePadOverviews,
          includeSCurve: opts.includePadOverviews,
          includeForecastTable: opts.includePadOverviews,
          includeNotes: opts.includePadOverviews,
          includeCostEv: opts.includePadOverviews,
          includeMilestones: opts.includePadOverviews,
          includeDailyLogs: opts.includePadOverviews,
          includeCategoryTable: opts.includePadWbsDetails,
          includeDailyBars: opts.includePadWbsDetails,
          includeWatchlist: opts.includePadWbsDetails,
          includeActivityRegister: false,
          customSubtitle: opts.customSubtitle,
        },
        anyPageWritten,
        { logs, costs, milestones }
      );
      if (added) anyPageWritten = true;
    });
  }

  // Footer
  const totalPages = doc.getNumberOfPages();
  const footerTitle = hasPortfolioSection
    ? 'MLN Phase 5 Wellpads Monitoring — Portfolio Summary Report'
    : 'MLN Phase 5 Wellpads Monitoring — Selected Well Pads Report';
  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i);
    doc.setDrawColor(...LINE);
    doc.setLineWidth(0.2);
    doc.line(margin, pageH - 10, pageW - margin, pageH - 10);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.8);
    doc.setTextColor(...MUTED);
    doc.text(footerTitle, margin, pageH - 6);
    doc.text(`Page ${i} of ${totalPages}`, pageW - margin, pageH - 6, { align: 'right' });
  }

  doc.save(`portfolio_comparison_${new Date().toISOString().slice(0, 10)}.pdf`);
}
