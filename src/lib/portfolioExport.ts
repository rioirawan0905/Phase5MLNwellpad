import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { formatCurrency, formatDisplayDate, formatFullDate } from './dates';
import type { PadAnalytics, WellPad } from '../types/wellpad';

export interface PortfolioPadItem {
  pad: WellPad;
  analytics: PadAnalytics;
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
  }
): void {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const margin = 12;
  const contentW = pageW - margin * 2;

  const INK: [number, number, number] = [15, 23, 42];
  const TEAL: [number, number, number] = [15, 118, 110];
  const BLUE: [number, number, number] = [29, 78, 216];
  const AMBER: [number, number, number] = [217, 119, 6];
  const RED: [number, number, number] = [185, 28, 28];
  const LINE: [number, number, number] = [226, 232, 240];
  const MUTED: [number, number, number] = [100, 116, 139];

  // Header band
  doc.setFillColor(...INK);
  doc.rect(0, 0, pageW, 20, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.setTextColor(255, 255, 255);
  doc.text('Well Pad Portfolio Performance Comparison', margin, 9.5);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.8);
  doc.setTextColor(203, 213, 225);
  doc.text(
    `${items.length} well pad${items.length === 1 ? '' : 's'} compared  ·  ${summary.weightedLabel}  ·  ${summary.totalWells} planned wells  ·  ${formatCurrency(summary.totalBudget)} total budget`,
    margin,
    15.2
  );
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(251, 191, 36);
  doc.text('MLN PHASE 5 WELLPADS MONITORING', pageW - margin, 9.2, { align: 'right' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(226, 232, 240);
  doc.text(`Generated ${formatFullDate(new Date().toISOString().slice(0, 10))}`, pageW - margin, 15.2, { align: 'right' });

  // KPI band
  let y = 26;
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

  // Leaderboard table
  y += 24;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(...INK);
  doc.text('Pad Performance Leaderboard', margin, y);

  autoTable(doc, {
    startY: y + 3,
    margin: { left: margin, right: margin },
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

  // Footer
  const totalPages = doc.getNumberOfPages();
  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i);
    doc.setDrawColor(...LINE);
    doc.setLineWidth(0.2);
    doc.line(margin, pageH - 10, pageW - margin, pageH - 10);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.8);
    doc.setTextColor(...MUTED);
    doc.text('MLN Phase 5 Wellpads Monitoring — Portfolio Summary Report', margin, pageH - 6);
    doc.text(`Page ${i} of ${totalPages}`, pageW - margin, pageH - 6, { align: 'right' });
  }

  doc.save(`portfolio_comparison_${new Date().toISOString().slice(0, 10)}.pdf`);
}
