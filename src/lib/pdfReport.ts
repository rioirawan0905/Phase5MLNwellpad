import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
  diffDays,
  formatCurrency,
  formatDisplayDate,
  formatFullDate,
  formatLastUpdated,
  formatShortChartDate,
  toTimestampMs,
} from './dates';
import { computeEarnedValue, formatUsdCompact } from './earnedValue';
import { getForecastAssumption } from './forecasting';
import type { CostEntry, DailyLog, ForecastMethod, PadAnalytics, PadMilestone, WellPad } from '../types/wellpad';

type RGB = [number, number, number];

const INK: RGB = [15, 23, 42];        // slate-900
const SLATE: RGB = [71, 85, 105];     // slate-600
const MUTED: RGB = [100, 116, 139];   // slate-500
const LINE: RGB = [226, 232, 240];    // slate-200
const SURFACE: RGB = [248, 250, 252]; // slate-50
const BLUE: RGB = [29, 78, 216];      // blue-700
const BLUE_LIGHT: RGB = [147, 197, 253]; // blue-300
const TEAL: RGB = [15, 118, 110];     // teal-700
const AMBER: RGB = [217, 119, 6];     // amber-600
const RED: RGB = [185, 28, 28];       // red-700

const STATUS_LABELS: Record<string, string> = {
  completed: 'Completed',
  in_progress: 'In progress',
  delayed: 'Behind plan',
  not_started: 'Scheduled',
};

function drawSectionHeader(doc: jsPDF, title: string, subtitle: string | undefined, x: number, y: number): number {
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(...INK);
  doc.text(title, x, y);
  if (subtitle) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(...MUTED);
    doc.text(subtitle, x, y + 4);
    return y + 7;
  }
  return y + 4;
}

function drawSCurveChart(
  doc: jsPDF,
  analytics: PadAnalytics,
  pad: WellPad,
  x: number,
  y: number,
  w: number,
  h: number
) {
  const padL = 12;
  const padR = 5;
  const padT = 8;
  const padB = 10;
  const plotX = x + padL;
  const plotY = y + padT;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;

  // Container frame
  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(...LINE);
  doc.setLineWidth(0.3);
  doc.roundedRect(x, y, w, h, 2, 2, 'FD');

  // Inline legend at top
  doc.setFontSize(6.8);
  doc.setFont('helvetica', 'normal');
  let lx = plotX;
  const ly = y + 5;

  doc.setDrawColor(...BLUE);
  doc.setLineWidth(0.8);
  doc.line(lx, ly - 0.8, lx + 5, ly - 0.8);
  doc.setTextColor(...SLATE);
  doc.text('Plan Cumm. (%)', lx + 6.5, ly);
  lx += 30;

  doc.setDrawColor(...TEAL);
  doc.setLineWidth(0.9);
  doc.line(lx, ly - 0.8, lx + 5, ly - 0.8);
  doc.text('Actual Earned (%)', lx + 6.5, ly);
  lx += 34;

  doc.setDrawColor(...AMBER);
  doc.setLineWidth(0.8);
  doc.setLineDashPattern([1.6, 1.2], 0);
  doc.line(lx, ly - 0.8, lx + 5, ly - 0.8);
  doc.setLineDashPattern([], 0);
  doc.text(`Prognose (${analytics.activeForecast.shortLabel})`, lx + 6.5, ly);
  lx += 48;

  doc.setDrawColor(...AMBER);
  doc.setLineWidth(0.4);
  doc.setLineDashPattern([1, 1], 0);
  doc.line(lx, ly - 2.6, lx, ly + 0.6);
  doc.setLineDashPattern([], 0);
  doc.text(`Cut-Off (${formatDisplayDate(pad.reportingDate)})`, lx + 2.5, ly);

  const series = analytics.chartSeries;
  if (series.length < 2) return;

  const toX = (i: number) => plotX + (i / (series.length - 1)) * plotW;
  const toY = (pct: number) => plotY + plotH - (Math.min(100, Math.max(0, pct)) / 100) * plotH;

  // Horizontal gridlines & Y ticks
  doc.setFontSize(6.5);
  doc.setFont('helvetica', 'normal');
  for (let pct = 0; pct <= 100; pct += 20) {
    const gy = toY(pct);
    doc.setDrawColor(...LINE);
    doc.setLineWidth(0.2);
    doc.line(plotX, gy, plotX + plotW, gy);
    doc.setTextColor(...MUTED);
    doc.text(`${pct}%`, plotX - 2, gy + 1.2, { align: 'right' });
  }

  // X axis labels (~8 evenly spaced)
  const step = Math.max(1, Math.floor((series.length - 1) / 8));
  doc.setTextColor(...MUTED);
  for (let i = 0; i < series.length; i += step) {
    const gx = toX(i);
    doc.text(formatShortChartDate(series[i].date), gx, plotY + plotH + 4.5, { align: 'center' });
  }
  const lastIdx = series.length - 1;
  if (lastIdx % step > step / 2) {
    doc.text(formatShortChartDate(series[lastIdx].date), toX(lastIdx), plotY + plotH + 4.5, { align: 'right' });
  }

  // Start date, Reporting date & Plan Finish vertical lines
  const startIdx = series.findIndex((p) => p.date === pad.startDate);
  if (startIdx >= 0) {
    const sx = toX(startIdx);
    doc.setDrawColor(...SLATE);
    doc.setLineWidth(0.35);
    doc.setLineDashPattern([1, 1.2], 0);
    doc.line(sx, plotY, sx, plotY + plotH);
    doc.setLineDashPattern([], 0);
    doc.setFontSize(5.8);
    doc.setTextColor(...SLATE);
    doc.text('Start', sx + 1, plotY + plotH - 1.5);
  }

  const repIdx = series.findIndex((p) => p.isReportingDate);
  if (repIdx >= 0) {
    const rx = toX(repIdx);
    doc.setDrawColor(...AMBER);
    doc.setLineWidth(0.45);
    doc.setLineDashPattern([1.5, 1.2], 0);
    doc.line(rx, plotY, rx, plotY + plotH);
    doc.setLineDashPattern([], 0);
    doc.setFontSize(5.8);
    doc.setTextColor(...AMBER);
    doc.text('Cut-off', rx + 1, plotY + 2.8);
  }

  const finIdx = series.findIndex((p) => p.isPlanFinish);
  if (finIdx >= 0) {
    const fx = toX(finIdx);
    doc.setDrawColor(...BLUE);
    doc.setLineWidth(0.35);
    doc.setLineDashPattern([1, 1.2], 0);
    doc.line(fx, plotY, fx, plotY + plotH);
    doc.setLineDashPattern([], 0);
    doc.setFontSize(5.8);
    doc.setTextColor(...BLUE);
    doc.text('Plan Finish', Math.min(fx + 1, plotX + plotW - 14), plotY + plotH - 1.5);
  }

  // Plan line (blue)
  doc.setDrawColor(...BLUE);
  doc.setLineWidth(0.75);
  for (let i = 1; i < series.length; i++) {
    doc.line(toX(i - 1), toY(series[i - 1].planCum), toX(i), toY(series[i].planCum));
  }

  // Actual earned line (teal)
  doc.setDrawColor(...TEAL);
  doc.setLineWidth(0.95);
  let prevActual: { x: number; y: number } | null = null;
  for (let i = 0; i < series.length; i++) {
    const v = series[i].actualCum;
    if (v === null || v === undefined) {
      prevActual = null;
      continue;
    }
    const pt = { x: toX(i), y: toY(v) };
    if (prevActual) {
      doc.line(prevActual.x, prevActual.y, pt.x, pt.y);
    }
    prevActual = pt;
  }

  // Prognose line (amber dashed)
  doc.setDrawColor(...AMBER);
  doc.setLineWidth(0.8);
  doc.setLineDashPattern([2, 1.4], 0);
  let prevF: { x: number; y: number } | null = null;
  for (let i = 0; i < series.length; i++) {
    const v = series[i].forecastCum;
    if (v === null || v === undefined) {
      prevF = null;
      continue;
    }
    const pt = { x: toX(i), y: toY(v) };
    if (prevF) {
      doc.line(prevF.x, prevF.y, pt.x, pt.y);
    }
    prevF = pt;
  }
  doc.setLineDashPattern([], 0);

  // Axis baseline
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.3);
  doc.line(plotX, plotY + plotH, plotX + plotW, plotY + plotH);
}

function drawDailyBarsChart(
  doc: jsPDF,
  analytics: PadAnalytics,
  pad: WellPad,
  x: number,
  y: number,
  w: number,
  h: number
) {
  const data = analytics.chartSeries.filter((p) => !p.isForecastExtension && p.date <= pad.endDate).slice(-35);
  const padL = 10;
  const padR = 4;
  const padT = 8;
  const padB = 9;
  const plotX = x + padL;
  const plotY = y + padT;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;

  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(...LINE);
  doc.setLineWidth(0.3);
  doc.roundedRect(x, y, w, h, 2, 2, 'FD');

  // Legend
  doc.setFontSize(6.5);
  doc.setFont('helvetica', 'normal');
  doc.setFillColor(...BLUE_LIGHT);
  doc.rect(plotX, y + 3, 3.2, 2.2, 'F');
  doc.setTextColor(...SLATE);
  doc.text('Plan Daily (%)', plotX + 4.5, y + 5);

  doc.setFillColor(...TEAL);
  doc.rect(plotX + 26, y + 3, 3.2, 2.2, 'F');
  doc.text('Actual Daily (%)', plotX + 30.5, y + 5);

  if (data.length === 0) return;

  const maxVal = Math.max(
    1,
    ...data.map((d) => Math.max(d.planDaily || 0, d.actualDaily || 0))
  );
  const yMax = Math.ceil(maxVal * 1.15);

  for (let i = 0; i <= 4; i++) {
    const val = (yMax / 4) * i;
    const gy = plotY + plotH - (val / yMax) * plotH;
    doc.setDrawColor(...LINE);
    doc.setLineWidth(0.2);
    doc.line(plotX, gy, plotX + plotW, gy);
    doc.setFontSize(6);
    doc.setTextColor(...MUTED);
    doc.text(`${val.toFixed(1)}%`, plotX - 1.5, gy + 1.2, { align: 'right' });
  }

  const slotW = plotW / data.length;
  const barW = Math.max(0.8, slotW * 0.36);

  data.forEach((d, idx) => {
    const bx = plotX + idx * slotW + slotW * 0.12;
    const planH = (Math.max(0, d.planDaily || 0) / yMax) * plotH;
    if (planH > 0) {
      doc.setFillColor(...BLUE_LIGHT);
      doc.rect(bx, plotY + plotH - planH, barW, planH, 'F');
    }
    if (d.actualDaily !== null && d.actualDaily > 0) {
      const actH = (d.actualDaily / yMax) * plotH;
      doc.setFillColor(...TEAL);
      doc.rect(bx + barW + 0.25, plotY + plotH - actH, barW, actH, 'F');
    }
  });

  // X ticks
  const step = Math.max(1, Math.floor(data.length / 7));
  doc.setFontSize(5.8);
  doc.setTextColor(...MUTED);
  for (let i = 0; i < data.length; i += step) {
    doc.text(formatShortChartDate(data[i].date), plotX + i * slotW + slotW / 2, plotY + plotH + 4, { align: 'center' });
  }
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.3);
  doc.line(plotX, plotY + plotH, plotX + plotW, plotY + plotH);
}

export interface SinglePadPdfExtras {
  logs?: DailyLog[];
  costs?: CostEntry[];
  milestones?: PadMilestone[];
}

export interface SinglePadPdfOptions {
  includeParameters?: boolean;
  includeKpis?: boolean;
  includeSCurve?: boolean;
  includeForecastTable?: boolean;
  includeNotes?: boolean;
  includeDailyLogs?: boolean;
  includeCostEv?: boolean;
  includeMilestones?: boolean;
  includeCategoryTable?: boolean;
  includeDailyBars?: boolean;
  includeWatchlist?: boolean;
  includeActivityRegister?: boolean;
  customSubtitle?: string;
}

export function appendSinglePadPages(
  doc: jsPDF,
  pad: WellPad,
  analytics: PadAnalytics,
  options: SinglePadPdfOptions = {},
  startOnNewPage = false,
  extras: SinglePadPdfExtras = {}
): boolean {
  const logs = extras.logs || [];
  const costs = extras.costs || [];
  const milestones = extras.milestones || [];

  const opts = {
    includeParameters: options.includeParameters ?? true,
    includeKpis: options.includeKpis ?? true,
    includeSCurve: options.includeSCurve ?? true,
    includeForecastTable: options.includeForecastTable ?? true,
    includeNotes: options.includeNotes ?? true,
    includeDailyLogs: options.includeDailyLogs ?? true,
    includeCostEv: options.includeCostEv ?? true,
    includeMilestones: options.includeMilestones ?? true,
    includeCategoryTable: options.includeCategoryTable ?? true,
    includeDailyBars: options.includeDailyBars ?? true,
    includeWatchlist: options.includeWatchlist ?? true,
    includeActivityRegister: options.includeActivityRegister ?? true,
    customSubtitle: (options.customSubtitle || '').trim(),
  };

  const hasEvSection = opts.includeCostEv && pad.budgetUsd > 0;
  const hasMilestoneSection = opts.includeMilestones && milestones.length > 0;
  const hasLogsSection = opts.includeDailyLogs && logs.length > 0;

  const hasPage1 =
    opts.includeParameters ||
    opts.includeKpis ||
    opts.includeSCurve ||
    opts.includeForecastTable ||
    (opts.includeNotes && Boolean(pad.notes && pad.notes.trim()));
  const hasExtraPage = hasEvSection || hasMilestoneSection || hasLogsSection;
  const hasPage2 = opts.includeCategoryTable || opts.includeDailyBars || opts.includeWatchlist;
  const hasPage3 = opts.includeActivityRegister;

  if (!hasPage1 && !hasExtraPage && !hasPage2 && !hasPage3) {
    return false;
  }

  if (startOnNewPage) {
    doc.addPage();
  }

  const pageW = doc.internal.pageSize.getWidth();  // 297
  const pageH = doc.internal.pageSize.getHeight(); // 210
  const margin = 12;
  const contentW = pageW - margin * 2;
  let needNewPage = false;

  // Top dark accent band helper on first page
  const drawTopHeader = () => {
    doc.setFillColor(...INK);
    doc.rect(0, 0, pageW, 20, 'F');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(13);
    doc.setTextColor(255, 255, 255);
    doc.text(`${pad.code} — ${pad.name}`, margin, 9.5);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.8);
    doc.setTextColor(203, 213, 225);
    const metaParts = [
      opts.customSubtitle || null,
      pad.field || 'Unspecified Field',
      pad.rigName || 'Unassigned Rig',
      `${pad.wellCount} ${pad.wellCount === 1 ? 'well' : 'wells'}`,
      pad.budgetUsd > 0 ? `${formatCurrency(pad.budgetUsd)} budget` : null,
    ].filter(Boolean);
    doc.text(metaParts.join('  ·  '), margin, 15.2);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(251, 191, 36); // amber-400
    doc.text('MLN PHASE 5 WELLPADS MONITORING', pageW - margin, 9.2, { align: 'right' });
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(226, 232, 240);
    const updatedMs = toTimestampMs(pad.updatedAt);
    const updatedTag = pad.isPreview
      ? 'Reference matrix'
      : updatedMs !== null
        ? formatLastUpdated(updatedMs)
        : '—';
    doc.text(
      `Start: ${formatDisplayDate(pad.startDate)}  |  Cut-off: ${formatDisplayDate(pad.reportingDate)}  |  Updated: ${updatedTag}`,
      pageW - margin,
      15.2,
      { align: 'right' }
    );
  };

  drawTopHeader();

  // ========== PAGE 1: EXECUTIVE SUMMARY & S-CURVE ==========
  if (hasPage1) {
    let y = 25;

    if (opts.includeParameters) {
      doc.setFillColor(...SURFACE);
      doc.setDrawColor(...LINE);
      doc.setLineWidth(0.25);
      doc.roundedRect(margin, y, contentW, 10, 1.5, 1.5, 'FD');

      const paramCols = [
        { label: 'Contractor', value: pad.contractor || '—' },
        { label: 'Target Depth', value: pad.targetDepth || '—' },
        { label: 'Plan Start', value: formatDisplayDate(pad.startDate) },
        { label: 'Plan Finish', value: formatDisplayDate(pad.endDate) },
        { label: 'Status', value: pad.status.replace('_', ' ').replace(/\b\w/g, (c) => c.toUpperCase()) },
        { label: 'WBS Scope', value: `${analytics.activities.length} rows (${analytics.totalWeight.toFixed(0)}%)` },
      ];
      const pw = contentW / paramCols.length;
      paramCols.forEach((p, idx) => {
        const px = margin + idx * pw + 3;
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(6.2);
        doc.setTextColor(...MUTED);
        doc.text(p.label, px, y + 3.6);
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(7.6);
        doc.setTextColor(...INK);
        doc.text(p.value, px, y + 7.7, { maxWidth: pw - 5 });
      });
      y += 14;
    }

    if (opts.includeKpis) {
      const slipDays = analytics.activeForecast.slipDays;
      const slipText =
        slipDays === null ? '—' : slipDays === 0 ? 'On baseline' : slipDays > 0 ? `+${slipDays}d behind` : `${slipDays}d ahead`;

      const kpis = [
        {
          label: 'Actual Earned',
          value: `${analytics.actualToDatePct.toFixed(1)}%`,
          sub: `of ${analytics.totalWeight.toFixed(0)}% scope`,
          color: TEAL,
        },
        {
          label: 'Planned Baseline',
          value: `${analytics.plannedToDatePct.toFixed(1)}%`,
          sub: `${analytics.remainingPlannedDays}d to baseline`,
          color: BLUE,
        },
        {
          label: 'Schedule Variance',
          value: `${analytics.variancePts >= 0 ? '+' : ''}${analytics.variancePts.toFixed(1)}%`,
          sub: 'Actual minus plan',
          color: analytics.variancePts >= 0 ? TEAL : analytics.variancePts > -10 ? AMBER : RED,
        },
        {
          label: 'SPI Index',
          value: analytics.spi.toFixed(2),
          sub: analytics.spi >= 1 ? 'Ahead / on track' : analytics.spi >= 0.9 ? 'Minor variance' : 'Behind baseline',
          color: analytics.spi >= 1 ? TEAL : analytics.spi >= 0.9 ? AMBER : RED,
        },
        {
          label: 'Prognose Finish',
          value: analytics.activeForecast.predictedFinishDate
            ? formatDisplayDate(analytics.activeForecast.predictedFinishDate)
            : '—',
          sub: slipText,
          color: analytics.activeForecast.onTrack ? TEAL : AMBER,
        },
        {
          label: 'Daily Run Rate',
          value: `${analytics.rolling14Rate.toFixed(2)}%/d`,
          sub: `Need ${analytics.requiredDailyRate.toFixed(2)}%/d`,
          color: INK,
        },
      ];

      const kpiGap = 3;
      const kpiW = (contentW - kpiGap * 5) / 6;
      kpis.forEach((k, idx) => {
        const kx = margin + idx * (kpiW + kpiGap);
        const isPrognose = idx === 4;
        const bg: RGB = isPrognose
          ? analytics.activeForecast.onTrack
            ? [236, 253, 245]
            : [255, 251, 235]
          : [255, 255, 255];
        const border: RGB = isPrognose
          ? analytics.activeForecast.onTrack
            ? TEAL
            : AMBER
          : LINE;
        doc.setFillColor(...bg);
        doc.setDrawColor(...border);
        doc.setLineWidth(isPrognose ? 0.65 : 0.3);
        doc.roundedRect(kx, y, kpiW, 18.5, 1.5, 1.5, 'FD');

        doc.setFont('helvetica', isPrognose ? 'bold' : 'normal');
        doc.setFontSize(6.6);
        doc.setTextColor(...(isPrognose ? k.color : MUTED));
        doc.text(k.label, kx + 3, y + 5);

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(12);
        doc.setTextColor(...k.color);
        doc.text(k.value, kx + 3, y + 11.5);

        doc.setFont('helvetica', isPrognose ? 'bold' : 'normal');
        doc.setFontSize(6.4);
        doc.setTextColor(...(isPrognose ? k.color : SLATE));
        doc.text(k.sub, kx + 3, y + 15.8);
      });
      y += 23.5;
    }

    if (opts.includeSCurve) {
      y = drawSectionHeader(
        doc,
        'S-Curve Progress & Automatic Prognose',
        `Start ${formatFullDate(pad.startDate)} · Baseline Finish ${formatFullDate(pad.endDate)} · Cut-off ${formatFullDate(pad.reportingDate)} · Model: ${analytics.activeForecast.label}.`,
        margin,
        y
      );
      const curveH = Math.min(opts.includeForecastTable ? 72 : 98, Math.max(60, pageH - y - 38));
      drawSCurveChart(doc, analytics, pad, margin, y, contentW, curveH);
      y += curveH + 3.5;

      // Highlighted Prognose Finish & Assumption Callout
      const assumption = getForecastAssumption(pad, analytics);
      const boxBg: RGB = analytics.activeForecast.onTrack ? [236, 253, 245] : [255, 251, 235];
      const boxBorder: RGB = analytics.activeForecast.onTrack ? TEAL : AMBER;
      const slipDays = analytics.activeForecast.slipDays;
      const slipLabel =
        slipDays === null ? '—' : slipDays === 0 ? 'On baseline' : slipDays > 0 ? `+${slipDays}d behind plan` : `${slipDays}d ahead of plan`;
      const finishStr = analytics.activeForecast.predictedFinishDate
        ? formatFullDate(analytics.activeForecast.predictedFinishDate)
        : '—';

      doc.setFillColor(...boxBg);
      doc.setDrawColor(...boxBorder);
      doc.setLineWidth(0.5);
      doc.roundedRect(margin, y, contentW, 12.5, 1.5, 1.5, 'FD');

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.2);
      doc.setTextColor(...boxBorder);
      doc.text(`PROGNOSE FINISH (${analytics.activeForecast.shortLabel.toUpperCase()})`, margin + 3.5, y + 4.4);
      doc.setFontSize(9.5);
      doc.setTextColor(...INK);
      doc.text(`${finishStr}  (${slipLabel})`, margin + 3.5, y + 9.4);

      const rightX = margin + 96;
      doc.setDrawColor(...LINE);
      doc.setLineWidth(0.3);
      doc.line(rightX - 4, y + 2, rightX - 4, y + 10.5);

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.8);
      doc.setTextColor(...INK);
      doc.text(`Assumption: ${assumption.methodLabel} · ${assumption.rateBasis}`, rightX, y + 4.4, {
        maxWidth: contentW - 100,
      });
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.5);
      doc.setTextColor(...SLATE);
      doc.text(assumption.assumptionText, rightX, y + 8.6, {
        maxWidth: contentW - 100,
      });

      y += 16;
    }

    if (opts.includeForecastTable) {
      const forecastOrder: ForecastMethod[] = ['rolling14', 'spi', 'linear'];
      autoTable(doc, {
        startY: y,
        margin: { left: margin, right: margin },
        head: [['Forecast Model', 'Methodology', 'Daily Rate', 'Predicted Finish', 'Variance vs Plan', 'At Plan Finish']],
        body: forecastOrder.map((mKey) => {
          const m = analytics.forecasts[mKey];
          const isSelected = pad.forecastMethod === mKey;
          const varStr =
            m.slipDays === null ? '—' : m.slipDays === 0 ? '0d (On track)' : m.slipDays > 0 ? `+${m.slipDays}d behind` : `${m.slipDays}d ahead`;
          return [
            isSelected ? `${m.label} (Active)` : m.label,
            m.description,
            `${m.dailyRate.toFixed(2)}%/d`,
            m.predictedFinishDate ? formatFullDate(m.predictedFinishDate) : '—',
            varStr,
            `${m.progressAtPlanFinish.toFixed(1)}%`,
          ];
        }),
        theme: 'grid',
        styles: { fontSize: 7.2, cellPadding: 2.2, textColor: INK, lineColor: LINE, lineWidth: 0.2 },
        headStyles: { fillColor: INK, textColor: 255, fontStyle: 'bold', fontSize: 7.1 },
        columnStyles: {
          0: { fontStyle: 'bold', cellWidth: 46 },
          1: { cellWidth: 108, textColor: SLATE },
          2: { halign: 'right', font: 'courier', cellWidth: 24 },
          3: { halign: 'center', font: 'courier', cellWidth: 32 },
          4: { halign: 'center', font: 'courier', cellWidth: 32 },
          5: { halign: 'right', font: 'courier', cellWidth: 25 },
        },
      });
      y = ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? y + 28) + 4;
    }

    if (opts.includeNotes && pad.notes && pad.notes.trim()) {
      if (y + 10 < pageH - 12) {
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(7.2);
        doc.setTextColor(...SLATE);
        doc.text('Site Notes & Constraints:', margin, y + 3);
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(7.2);
        doc.setTextColor(...MUTED);
        const wrapped = doc.splitTextToSize(pad.notes.trim(), contentW - 36);
        doc.text(wrapped.slice(0, 4), margin + 35, y + 3);
      }
    }

    needNewPage = true;
  }

  // ========== OPTIONAL PAGE: COST/EV, MILESTONES & DAILY LOG REMARKS ==========
  if (hasExtraPage) {
    let ye = 25;
    if (needNewPage) {
      doc.addPage();
      ye = 16;
    }

    if (hasEvSection) {
      const ev = computeEarnedValue(pad, analytics, costs);
      ye = drawSectionHeader(
        doc,
        'Cost & Earned Value Summary (PV / EV / AC)',
        `Baseline budget (BAC): ${formatCurrency(ev.bacUsd)}  ·  As of cut-off ${formatFullDate(pad.reportingDate)}.`,
        margin,
        ye
      );
      const evItems = [
        { label: 'Budget (BAC)', value: formatUsdCompact(ev.bacUsd), color: INK },
        { label: 'Planned Value (PV)', value: formatUsdCompact(ev.pvUsd), color: BLUE },
        { label: 'Earned Value (EV)', value: formatUsdCompact(ev.evUsd), color: TEAL },
        { label: 'Actual Cost (AC)', value: ev.hasCostData ? formatUsdCompact(ev.acUsd) : '—', color: INK },
        {
          label: 'Cost Var (CV)',
          value: ev.hasCostData ? `${ev.cvUsd >= 0 ? '+' : ''}${formatUsdCompact(ev.cvUsd)}` : '—',
          color: !ev.hasCostData ? MUTED : ev.cvUsd >= 0 ? TEAL : RED,
        },
        {
          label: 'CPI',
          value: ev.cpi !== null ? ev.cpi.toFixed(2) : '—',
          color: ev.cpi === null ? MUTED : ev.cpi >= 1 ? TEAL : ev.cpi >= 0.9 ? AMBER : RED,
        },
        {
          label: 'EAC Forecast',
          value: ev.hasCostData ? formatUsdCompact(ev.eacUsd) : formatUsdCompact(ev.bacUsd),
          color: !ev.hasCostData ? MUTED : ev.vacUsd >= 0 ? TEAL : RED,
        },
      ];
      const gap = 2.5;
      const boxW = (contentW - gap * (evItems.length - 1)) / evItems.length;
      evItems.forEach((item, idx) => {
        const bx = margin + idx * (boxW + gap);
        doc.setFillColor(...SURFACE);
        doc.setDrawColor(...LINE);
        doc.setLineWidth(0.25);
        doc.roundedRect(bx, ye, boxW, 13.5, 1.5, 1.5, 'FD');
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(6.2);
        doc.setTextColor(...MUTED);
        doc.text(item.label, bx + 2.5, ye + 4.3);
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(10);
        doc.setTextColor(...item.color);
        doc.text(item.value, bx + 2.5, ye + 10.2);
      });
      ye += 19;
    }

    if (hasMilestoneSection) {
      if (ye + 24 > pageH - 16) {
        doc.addPage();
        ye = 16;
      }
      ye = drawSectionHeader(
        doc,
        'Milestone & Rig-Ready Gates',
        `${milestones.filter((m) => m.status === 'completed').length} of ${milestones.length} gates completed.`,
        margin,
        ye
      );
      autoTable(doc, {
        startY: ye,
        margin: { left: margin, right: margin, bottom: 16 },
        head: [['Gate Name', 'Target Date', 'Forecast', 'Actual', 'Status', 'Variance / Countdown']],
        body: milestones.map((m) => {
          let delta = '—';
          if (m.actualDate) {
            const d = diffDays(m.targetDate, m.actualDate);
            delta = d === 0 ? 'On target' : d > 0 ? `+${d}d late` : `${d}d early`;
          } else if (m.forecastDate) {
            const d = diffDays(m.targetDate, m.forecastDate);
            delta = d === 0 ? 'On target' : d > 0 ? `+${d}d slip` : `${d}d ahead`;
          } else if (m.status !== 'completed') {
            const rem = diffDays(pad.reportingDate, m.targetDate);
            delta = rem < 0 ? `${Math.abs(rem)}d overdue` : `${rem}d left`;
          }
          return [
            m.title,
            formatFullDate(m.targetDate),
            m.forecastDate ? formatFullDate(m.forecastDate) : '—',
            m.actualDate ? formatFullDate(m.actualDate) : '—',
            m.status.replace('_', ' ').replace(/\b\w/g, (c) => c.toUpperCase()),
            delta,
          ];
        }),
        theme: 'grid',
        styles: { fontSize: 7.2, cellPadding: 2.2, textColor: INK, lineColor: LINE, lineWidth: 0.2 },
        headStyles: { fillColor: INK, textColor: 255, fontStyle: 'bold' },
      });
      ye = ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? ye + 28) + 8;
    }

    if (hasLogsSection) {
      if (ye + 24 > pageH - 16) {
        doc.addPage();
        ye = 16;
      }
      const totalLost = logs.reduce((s, l) => s + (typeof l.lostHours === 'number' ? l.lostHours : 0), 0);
      ye = drawSectionHeader(
        doc,
        'Daily Log Remarks',
        `${logs.length} dated ${logs.length === 1 ? 'entry' : 'entries'}${totalLost > 0 ? `  ·  ${totalLost.toFixed(1)}h total lost time` : ''}.`,
        margin,
        ye
      );
      autoTable(doc, {
        startY: ye,
        margin: { left: margin, right: margin, bottom: 16 },
        head: [['Date', 'Tag', 'Lost Hrs', 'Author', 'Remark']],
        body: logs.map((l) => [
          formatFullDate(l.logDate),
          l.category ? l.category.toUpperCase() : '—',
          typeof l.lostHours === 'number' && l.lostHours > 0 ? `${l.lostHours.toFixed(1)}h` : '—',
          l.authorName || '—',
          l.remark,
        ]),
        theme: 'striped',
        styles: { fontSize: 7.1, cellPadding: 2.2, textColor: INK, lineColor: LINE, lineWidth: 0.15, overflow: 'linebreak' },
        headStyles: { fillColor: [30, 41, 59], textColor: 255, fontStyle: 'bold' },
        columnStyles: {
          0: { cellWidth: 26, font: 'courier' },
          1: { cellWidth: 22, halign: 'center' },
          2: { cellWidth: 16, halign: 'right', font: 'courier' },
          3: { cellWidth: 32, textColor: SLATE },
          4: { cellWidth: contentW - 96 },
        },
      });
    }

    needNewPage = true;
  }

  // ========== PAGE 2: WBS CATEGORY ROLLUP, DAILY OUTPUT & WATCHLIST ==========
  if (hasPage2) {
    let y2 = 25;
    if (needNewPage) {
      doc.addPage();
      y2 = 16;
    }

    y2 = drawSectionHeader(
      doc,
      'WBS Category Progress & Daily Output Diagnostics',
      `Category rollup and trailing 35-day output comparison as of ${formatFullDate(pad.reportingDate)}.`,
      margin,
      y2
    );

    let watchY = y2;

    if (opts.includeCategoryTable && opts.includeDailyBars) {
      const leftW = 136;
      const rightX = margin + leftW + 6;
      const rightW = contentW - leftW - 6;

      autoTable(doc, {
        startY: y2,
        margin: { left: margin, right: pageW - (margin + leftW) },
        tableWidth: leftW,
        head: [['No', 'WBS Category', 'Wt %', 'Plan %', 'Actual %', 'Done %', 'Var']],
        body: [
          ...analytics.categories.map((c) => [
            c.categoryCode,
            c.categoryName,
            `${c.weight.toFixed(0)}%`,
            `${c.plannedEarned.toFixed(1)}%`,
            `${c.actualEarned.toFixed(1)}%`,
            `${c.categoryProgressPct.toFixed(1)}%`,
            `${c.variancePts >= 0 ? '+' : ''}${c.variancePts.toFixed(1)}%`,
          ]),
          [
            '',
            'TOTAL',
            `${analytics.totalWeight.toFixed(0)}%`,
            `${analytics.plannedToDatePct.toFixed(1)}%`,
            `${analytics.actualToDatePct.toFixed(1)}%`,
            `${analytics.totalWeight > 0 ? ((analytics.actualToDatePct / analytics.totalWeight) * 100).toFixed(1) : '0.0'}%`,
            `${analytics.variancePts >= 0 ? '+' : ''}${analytics.variancePts.toFixed(1)}%`,
          ],
        ],
        theme: 'grid',
        styles: { fontSize: 6.9, cellPadding: 2.2, textColor: INK, lineColor: LINE, lineWidth: 0.2 },
        headStyles: { fillColor: INK, textColor: 255, fontStyle: 'bold' },
        columnStyles: {
          0: { cellWidth: 8, halign: 'center', font: 'courier' },
          1: { cellWidth: 52 },
          2: { cellWidth: 13, halign: 'right', font: 'courier' },
          3: { cellWidth: 15, halign: 'right', font: 'courier' },
          4: { cellWidth: 16, halign: 'right', font: 'courier' },
          5: { cellWidth: 16, halign: 'right', font: 'courier' },
          6: { cellWidth: 16, halign: 'right', font: 'courier' },
        },
        didParseCell(hook) {
          if (hook.section === 'body' && hook.row.index === analytics.categories.length) {
            hook.cell.styles.fillColor = [241, 245, 249];
            hook.cell.styles.fontStyle = 'bold';
          }
          if (hook.section === 'body' && hook.column.index === 6) {
            const txt = String(hook.cell.raw || '');
            if (txt.startsWith('-')) hook.cell.styles.textColor = RED;
            else if (txt.startsWith('+')) hook.cell.styles.textColor = TEAL;
          }
        },
      });

      drawDailyBarsChart(doc, analytics, pad, rightX, y2, rightW, 64);
      const catTableBottom = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? y2 + 64;
      watchY = Math.max(catTableBottom, y2 + 64) + 10;
    } else if (opts.includeCategoryTable) {
      autoTable(doc, {
        startY: y2,
        margin: { left: margin, right: margin },
        head: [['No', 'WBS Category', 'Weight %', 'Plan Earned %', 'Actual Earned %', 'Completion %', 'Variance']],
        body: [
          ...analytics.categories.map((c) => [
            c.categoryCode,
            c.categoryName,
            `${c.weight.toFixed(1)}%`,
            `${c.plannedEarned.toFixed(2)}%`,
            `${c.actualEarned.toFixed(2)}%`,
            `${c.categoryProgressPct.toFixed(1)}%`,
            `${c.variancePts >= 0 ? '+' : ''}${c.variancePts.toFixed(2)}%`,
          ]),
          [
            '',
            'TOTAL',
            `${analytics.totalWeight.toFixed(1)}%`,
            `${analytics.plannedToDatePct.toFixed(2)}%`,
            `${analytics.actualToDatePct.toFixed(2)}%`,
            `${analytics.totalWeight > 0 ? ((analytics.actualToDatePct / analytics.totalWeight) * 100).toFixed(1) : '0.0'}%`,
            `${analytics.variancePts >= 0 ? '+' : ''}${analytics.variancePts.toFixed(2)}%`,
          ],
        ],
        theme: 'grid',
        styles: { fontSize: 7.4, cellPadding: 2.5, textColor: INK, lineColor: LINE, lineWidth: 0.2 },
        headStyles: { fillColor: INK, textColor: 255, fontStyle: 'bold' },
        didParseCell(hook) {
          if (hook.section === 'body' && hook.row.index === analytics.categories.length) {
            hook.cell.styles.fillColor = [241, 245, 249];
            hook.cell.styles.fontStyle = 'bold';
          }
          if (hook.section === 'body' && hook.column.index === 6) {
            const txt = String(hook.cell.raw || '');
            if (txt.startsWith('-')) hook.cell.styles.textColor = RED;
            else if (txt.startsWith('+')) hook.cell.styles.textColor = TEAL;
          }
        },
      });
      watchY = ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? y2 + 64) + 10;
    } else if (opts.includeDailyBars) {
      drawDailyBarsChart(doc, analytics, pad, margin, y2, contentW, 74);
      watchY = y2 + 84;
    }

    if (opts.includeWatchlist) {
      const watchlist = [...analytics.activities]
        .filter((a) => a.variancePts < -0.25 || a.daysOverdue > 0)
        .sort((a, b) => a.variancePts - b.variancePts)
        .slice(0, 12);

      watchY = drawSectionHeader(
        doc,
        'Schedule Variance Watchlist (Behind Baseline)',
        `${watchlist.length} highest-impact WBS items requiring recovery attention.`,
        margin,
        watchY
      );

      if (watchlist.length === 0) {
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(8.5);
        doc.setTextColor(...TEAL);
        doc.text('All WBS activities are currently on or ahead of baseline schedule.', margin, watchY + 6);
      } else {
        autoTable(doc, {
          startY: watchY,
          margin: { left: margin, right: margin },
          head: [['WBS', 'Category', 'Activity', 'Plan Finish', 'Weight', 'Plan to Date', 'Actual', 'Variance', 'Days Past']],
          body: watchlist.map((a) => [
            a.code,
            a.categoryName,
            a.name,
            formatDisplayDate(a.planFinish),
            `${a.weighting.toFixed(1)}%`,
            `${a.plannedToDatePct.toFixed(2)}%`,
            `${a.actualToDatePct.toFixed(2)}%`,
            `${a.variancePts.toFixed(2)}%`,
            a.daysOverdue > 0 ? `${a.daysOverdue}d` : '—',
          ]),
          theme: 'striped',
          styles: { fontSize: 7, cellPadding: 2.1, textColor: INK, lineColor: LINE, lineWidth: 0.15 },
          headStyles: { fillColor: [30, 41, 59], textColor: 255, fontStyle: 'bold' },
          columnStyles: {
            0: { cellWidth: 14, font: 'courier' },
            1: { cellWidth: 50, textColor: SLATE },
            2: { cellWidth: 66, fontStyle: 'bold' },
            3: { cellWidth: 24, halign: 'center', font: 'courier' },
            4: { cellWidth: 19, halign: 'right', font: 'courier' },
            5: { cellWidth: 25, halign: 'right', font: 'courier' },
            6: { cellWidth: 23, halign: 'right', font: 'courier' },
            7: { cellWidth: 24, halign: 'right', font: 'courier', textColor: RED },
            8: { cellWidth: 22, halign: 'right', font: 'courier', textColor: AMBER },
          },
        });
      }
    }

    needNewPage = true;
  }

  // ========== PAGE 3+: COMPLETE WBS ACTIVITY REGISTER ==========
  if (hasPage3) {
    let y3 = 25;
    if (needNewPage) {
      doc.addPage();
      y3 = 16;
    }
    y3 = drawSectionHeader(
      doc,
      'Complete WBS Activity Register',
      `All ${analytics.activities.length} line items — Completed: ${analytics.completedCount} · Behind plan: ${analytics.delayedCount} · In progress: ${analytics.inProgressCount} · Scheduled: ${analytics.notStartedCount}.`,
      margin,
      y3
    );

    autoTable(doc, {
      startY: y3,
      margin: { left: margin, right: margin, bottom: 16 },
      head: [['WBS', 'Category', 'Activity', 'Start', 'Finish', 'Dur', 'Weight', 'Plan TD', 'Actual', 'Done %', 'Var', 'Status']],
      body: analytics.activities.map((a) => [
        a.code,
        a.categoryName,
        a.name,
        formatDisplayDate(a.planStart),
        formatDisplayDate(a.planFinish),
        `${a.durationDays}d`,
        `${a.weighting.toFixed(1)}%`,
        `${a.plannedToDatePct.toFixed(2)}%`,
        `${a.actualToDatePct.toFixed(2)}%`,
        `${a.completionPct.toFixed(0)}%`,
        `${a.variancePts >= 0 ? '+' : ''}${a.variancePts.toFixed(2)}%`,
        STATUS_LABELS[a.status] || a.status,
      ]),
      theme: 'grid',
      styles: { fontSize: 6.7, cellPadding: 1.9, textColor: INK, lineColor: LINE, lineWidth: 0.15 },
      headStyles: { fillColor: INK, textColor: 255, fontStyle: 'bold' },
      alternateRowStyles: { fillColor: [248, 250, 252] },
      columnStyles: {
        0: { cellWidth: 12, font: 'courier' },
        1: { cellWidth: 44, textColor: SLATE },
        2: { cellWidth: 53 },
        3: { cellWidth: 19, halign: 'center', font: 'courier' },
        4: { cellWidth: 19, halign: 'center', font: 'courier' },
        5: { cellWidth: 11, halign: 'right', font: 'courier' },
        6: { cellWidth: 15, halign: 'right', font: 'courier' },
        7: { cellWidth: 17, halign: 'right', font: 'courier' },
        8: { cellWidth: 17, halign: 'right', font: 'courier' },
        9: { cellWidth: 15, halign: 'right', font: 'courier' },
        10: { cellWidth: 18, halign: 'right', font: 'courier' },
        11: { cellWidth: 27 },
      },
      didParseCell(hook) {
        if (hook.section !== 'body') return;
        if (hook.column.index === 10) {
          const txt = String(hook.cell.raw || '');
          if (txt.startsWith('-')) hook.cell.styles.textColor = RED;
          else if (txt.startsWith('+')) hook.cell.styles.textColor = TEAL;
        }
        if (hook.column.index === 11) {
          const txt = String(hook.cell.raw || '');
          if (txt === 'Behind plan') hook.cell.styles.textColor = RED;
          else if (txt === 'Completed') hook.cell.styles.textColor = TEAL;
          else if (txt === 'In progress') hook.cell.styles.textColor = BLUE;
        }
      },
    });
  }

  return true;
}

export function exportWellPadPdfReport(
  pad: WellPad,
  analytics: PadAnalytics,
  options: SinglePadPdfOptions = {},
  extras: SinglePadPdfExtras = {}
): void {
  const doc = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: 'a4',
  });

  const added = appendSinglePadPages(doc, pad, analytics, options, false, extras);
  if (!added) return;

  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const margin = 12;

  // Stamp running header/footer page numbers & Last updated timestamp across every page
  const totalPages = doc.getNumberOfPages();
  const updatedMs = toTimestampMs(pad.updatedAt);
  const lastUpdatedLabel = pad.isPreview
    ? 'Reference matrix'
    : updatedMs !== null
      ? `Last updated ${formatLastUpdated(updatedMs)}`
      : null;
  const generatedLabel = `Generated ${new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}`;
  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i);
    doc.setDrawColor(...LINE);
    doc.setLineWidth(0.2);
    doc.line(margin, pageH - 10, pageW - margin, pageH - 10);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.8);
    doc.setTextColor(...MUTED);
    const leftText = [
      `${pad.code} — ${pad.name}`,
      lastUpdatedLabel,
      generatedLabel,
    ].filter(Boolean).join('  ·  ');
    doc.text(leftText, margin, pageH - 6);
    doc.text(`Page ${i} of ${totalPages}`, pageW - margin, pageH - 6, { align: 'right' });
  }

  const fileSafeCode = pad.code.replace(/[^a-zA-Z0-9_-]+/g, '_');
  doc.save(`${fileSafeCode}_report_${pad.reportingDate}.pdf`);
}
