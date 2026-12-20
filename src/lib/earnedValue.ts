import { formatShortChartDate } from './dates';
import type { CostEntry, PadAnalytics, WellPad } from '../types/wellpad';

export interface EvSeriesPoint {
  date: string;
  label: string;
  pvUsd: number;
  evUsd: number | null;
  acUsd: number | null;
}

export interface EarnedValueSummary {
  bacUsd: number;
  pvUsd: number;
  evUsd: number;
  acUsd: number;
  cvUsd: number;
  svUsd: number;
  cpi: number | null;
  spi: number;
  eacUsd: number;
  vacUsd: number;
  burnPct: number;
  hasCostData: boolean;
  series: EvSeriesPoint[];
}

export function computeEarnedValue(
  pad: WellPad,
  analytics: PadAnalytics,
  costs?: CostEntry[]
): EarnedValueSummary {
  const bacUsd = Math.max(0, pad.budgetUsd || 0);
  const pvUsd = Math.round(bacUsd * (Math.min(100, Math.max(0, analytics.plannedToDatePct)) / 100));
  const evUsd = Math.round(bacUsd * (Math.min(100, Math.max(0, analytics.actualToDatePct)) / 100));
  const hasCostData = Boolean((costs && costs.length > 0) || (pad.actualCostUsd ?? 0) > 0);
  const acUsd = Math.round(
    costs && costs.length > 0
      ? costs.reduce((s, c) => s + (Number.isFinite(c.amountUsd) ? c.amountUsd : 0), 0)
      : Math.max(0, pad.actualCostUsd || 0)
  );
  const cvUsd = evUsd - acUsd;
  const svUsd = evUsd - pvUsd;
  const cpi = acUsd > 0 ? Math.round((evUsd / acUsd) * 100) / 100 : null;
  const eacUsd =
    bacUsd > 0
      ? cpi !== null && cpi > 0.05
        ? Math.round(bacUsd / cpi)
        : Math.max(bacUsd, acUsd)
      : acUsd;
  const vacUsd = bacUsd - eacUsd;
  const burnPct = bacUsd > 0 ? Math.round((acUsd / bacUsd) * 1000) / 10 : 0;

  // Build cumulative PV / EV / AC daily curve
  const costByDate = new Map<string, number>();
  if (costs && costs.length > 0) {
    for (const entry of costs) {
      const prev = costByDate.get(entry.costDate) || 0;
      costByDate.set(entry.costDate, prev + entry.amountUsd);
    }
  }

  let runningAc = 0;
  const sortedDates = Array.from(costByDate.keys()).sort();
  let costCursor = 0;

  const basePoints = analytics.chartSeries.filter((p) => !p.isForecastExtension);
  const series: EvSeriesPoint[] = basePoints.map((pt) => {
    const pvPoint = Math.round(bacUsd * (Math.min(100, Math.max(0, pt.planCum)) / 100));
    const evPoint =
      pt.actualCum !== null
        ? Math.round(bacUsd * (Math.min(100, Math.max(0, pt.actualCum)) / 100))
        : null;

    let acPoint: number | null = null;
    if (costs && costs.length > 0) {
      while (costCursor < sortedDates.length && sortedDates[costCursor] <= pt.date) {
        runningAc += costByDate.get(sortedDates[costCursor]) || 0;
        costCursor++;
      }
      if (pt.isPastOrReporting || pt.date <= sortedDates[sortedDates.length - 1]) {
        acPoint = Math.round(runningAc);
      }
    } else if (acUsd > 0 && pt.isReportingDate) {
      acPoint = acUsd;
    }

    return {
      date: pt.date,
      label: formatShortChartDate(pt.date),
      pvUsd: pvPoint,
      evUsd: evPoint,
      acUsd: acPoint,
    };
  });

  // If no detailed ledger exists but pad has a cached actualCostUsd, linearly interpolate AC from start to cut-off
  if ((!costs || costs.length === 0) && acUsd > 0 && series.length > 0) {
    const repIdx = series.findIndex((s) => s.date >= pad.reportingDate);
    const endIdx = repIdx >= 0 ? repIdx : series.length - 1;
    for (let i = 0; i <= endIdx; i++) {
      const frac = endIdx > 0 ? i / endIdx : 1;
      series[i].acUsd = Math.round(acUsd * frac);
    }
  }

  return {
    bacUsd,
    pvUsd,
    evUsd,
    acUsd,
    cvUsd,
    svUsd,
    cpi,
    spi: analytics.spi,
    eacUsd,
    vacUsd,
    burnPct,
    hasCostData,
    series,
  };
}

export function formatUsdCompact(value: number): string {
  const abs = Math.abs(value);
  const sign = value < 0 ? '-' : '';
  if (abs >= 1_000_000) return `${sign}$${(abs / 1_000_000).toFixed(2)}M`;
  if (abs >= 1_000) return `${sign}$${(abs / 1_000).toFixed(0)}k`;
  return `${sign}$${Math.round(abs).toLocaleString('en-US')}`;
}
