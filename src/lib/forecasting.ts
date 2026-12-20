import { addDays, diffDays, formatFullDate, formatShortChartDate, generateDateRange } from './dates';
import type {
  ActivityComputed,
  CategorySummary,
  DailySeriesPoint,
  ForecastMethod,
  ForecastModelResult,
  PadAnalytics,
  WbsActivity,
  WellPad,
} from '../types/wellpad';

const ROUND2 = (n: number) => Math.round(n * 100) / 100;
const ROUND3 = (n: number) => Math.round(n * 1000) / 1000;

/**
 * Deterministic Project Controls & Automatic Prognose Forecasting Engine.
 * Calculates cumulative S-curve, WBS category rollups, earned schedule variance,
 * and three forecasting models (14-Day Rolling Velocity, SPI-Weighted, Elapsed Linear).
 * Blank cells are treated strictly as 0 (unexpended/unearned).
 */
export function computePadAnalytics(pad: WellPad, rawActivities: WbsActivity[]): PadAnalytics {
  const sorted = [...rawActivities].sort((a, b) => a.sortOrder - b.sortOrder);

  // Determine matrix date span covering baseline AND any actuals logged outside baseline
  let minDate = pad.startDate;
  let maxDate = pad.endDate;
  for (const act of sorted) {
    if (act.planStart && act.planStart < minDate) minDate = act.planStart;
    if (act.planFinish && act.planFinish > maxDate) maxDate = act.planFinish;
    for (const d of Object.keys(act.planDays || {})) {
      if (d < minDate) minDate = d;
      if (d > maxDate) maxDate = d;
    }
    for (const d of Object.keys(act.actualDays || {})) {
      if (d < minDate) minDate = d;
      if (d > maxDate) maxDate = d;
    }
  }
  const dates = generateDateRange(minDate, maxDate);
  const reportingDate = pad.reportingDate;

  // Daily aggregate maps
  const planByDate: Record<string, number> = {};
  const actualByDate: Record<string, number> = {};
  for (const act of sorted) {
    for (const [d, v] of Object.entries(act.planDays || {})) {
      if (Number.isFinite(v) && v > 0) planByDate[d] = (planByDate[d] || 0) + v;
    }
    for (const [d, v] of Object.entries(act.actualDays || {})) {
      if (Number.isFinite(v) && v > 0) actualByDate[d] = (actualByDate[d] || 0) + v;
    }
  }

  // Activity-level computations
  const computedActivities: ActivityComputed[] = sorted.map((act) => {
    let planTotal = 0;
    let plannedToDate = 0;
    let actualToDate = 0;
    let actualTotal = 0;

    for (const [d, v] of Object.entries(act.planDays || {})) {
      const val = Number.isFinite(v) ? v : 0;
      planTotal += val;
      if (d <= reportingDate) plannedToDate += val;
    }
    for (const [d, v] of Object.entries(act.actualDays || {})) {
      const val = Number.isFinite(v) ? v : 0;
      actualTotal += val;
      if (d <= reportingDate) actualToDate += val;
    }

    const weight = act.weighting || 0;
    const completionPct = weight > 0 ? Math.min(100, (actualToDate / weight) * 100) : 0;
    const variancePts = actualToDate - plannedToDate;
    const isComplete = weight > 0 && actualToDate >= weight - 0.01;
    const daysPastFinish = reportingDate > act.planFinish ? diffDays(act.planFinish, reportingDate) : 0;
    const daysOverdue = !isComplete && daysPastFinish > 0 ? daysPastFinish : 0;

    let status: ActivityComputed['status'] = 'not_started';
    if (isComplete) {
      status = 'completed';
    } else if (actualToDate > 0) {
      status = variancePts < -0.5 || daysOverdue > 0 ? 'delayed' : 'in_progress';
    } else if (plannedToDate > 0.05 || daysOverdue > 0) {
      status = 'delayed';
    } else {
      status = 'not_started';
    }

    return {
      ...act,
      planTotalPct: ROUND2(planTotal),
      plannedToDatePct: ROUND2(plannedToDate),
      actualToDatePct: ROUND2(actualToDate),
      actualTotalPct: ROUND2(actualTotal),
      completionPct: ROUND2(completionPct),
      variancePts: ROUND2(variancePts),
      daysOverdue,
      status,
    };
  });

  // Category rollups preserving insertion order
  const catMap = new Map<string, CategorySummary>();
  for (const act of computedActivities) {
    let group = catMap.get(act.categoryCode);
    if (!group) {
      group = {
        categoryCode: act.categoryCode,
        categoryName: act.categoryName,
        weight: 0,
        plannedEarned: 0,
        actualEarned: 0,
        categoryProgressPct: 0,
        categoryPlannedPct: 0,
        variancePts: 0,
        activities: [],
      };
      catMap.set(act.categoryCode, group);
    }
    group.weight = ROUND2(group.weight + act.weighting);
    group.plannedEarned = ROUND2(group.plannedEarned + act.plannedToDatePct);
    group.actualEarned = ROUND2(group.actualEarned + act.actualToDatePct);
    group.activities.push(act);
  }
  const categories = Array.from(catMap.values()).map((c) => ({
    ...c,
    categoryProgressPct: c.weight > 0 ? ROUND2(Math.min(100, (c.actualEarned / c.weight) * 100)) : 0,
    categoryPlannedPct: c.weight > 0 ? ROUND2(Math.min(100, (c.plannedEarned / c.weight) * 100)) : 0,
    variancePts: ROUND2(c.actualEarned - c.plannedEarned),
  }));

  const totalWeight = ROUND2(computedActivities.reduce((s, a) => s + a.weighting, 0));
  const plannedToDatePct = ROUND2(computedActivities.reduce((s, a) => s + a.plannedToDatePct, 0));
  const actualToDatePct = ROUND2(computedActivities.reduce((s, a) => s + a.actualToDatePct, 0));
  const variancePts = ROUND2(actualToDatePct - plannedToDatePct);
  const spi = plannedToDatePct > 0 ? ROUND3(actualToDatePct / plannedToDatePct) : actualToDatePct > 0 ? 1 : 0;

  const targetTotal = totalWeight > 0 ? totalWeight : 100;
  const elapsedDays = Math.max(1, diffDays(pad.startDate, reportingDate) + 1);
  const totalPlannedDays = Math.max(1, diffDays(pad.startDate, pad.endDate) + 1);
  const remainingPlannedDays = Math.max(0, diffDays(reportingDate, pad.endDate));
  const remainingWork = Math.max(0, targetTotal - actualToDatePct);

  // Velocities
  const avgDailyRate = ROUND3(actualToDatePct / elapsedDays);

  let sum7 = 0;
  let count7 = 0;
  for (let i = 0; i < 7; i++) {
    const dt = addDays(reportingDate, -i);
    if (dt >= pad.startDate) {
      sum7 += actualByDate[dt] || 0;
      count7++;
    }
  }
  const rolling7Rate = count7 > 0 ? ROUND3(sum7 / count7) : 0;

  let sum14 = 0;
  let count14 = 0;
  for (let i = 0; i < 14; i++) {
    const dt = addDays(reportingDate, -i);
    if (dt >= pad.startDate) {
      sum14 += actualByDate[dt] || 0;
      count14++;
    }
  }
  const rolling14Rate = count14 > 0 ? ROUND3(sum14 / count14) : 0;

  const requiredDailyRate = remainingPlannedDays > 0 ? ROUND3(remainingWork / remainingPlannedDays) : remainingWork;

  // Compute remaining planned increments curve after reportingDate
  const effectiveRollingRate = rolling14Rate > 0.05 ? rolling14Rate : avgDailyRate > 0.05 ? avgDailyRate : Math.max(0.5, requiredDailyRate);
  const effectiveLinearRate = avgDailyRate > 0.05 ? avgDailyRate : Math.max(0.5, requiredDailyRate);
  const effectiveSpi = spi > 0.1 ? Math.min(2.5, spi) : 1.0;
  const spiTailRate = Math.max(0.15, (targetTotal / totalPlannedDays) * effectiveSpi);

  // Helper: project completion date for each method
  const projectSeries = (
    method: ForecastMethod
  ): { values: Record<string, number>; finishDate: string | null; atPlanFinish: number } => {
    const values: Record<string, number> = {};
    if (remainingWork <= 0.01) {
      return { values: { [reportingDate]: actualToDatePct }, finishDate: reportingDate, atPlanFinish: actualToDatePct };
    }

    let cum = actualToDatePct;
    let finishDate: string | null = null;
    let atPlanFinish = actualToDatePct;
    values[reportingDate] = ROUND2(actualToDatePct);

    const maxExtensionDays = 180;
    for (let step = 1; step <= maxExtensionDays; step++) {
      const dt = addDays(reportingDate, step);
      let inc = 0;
      if (method === 'rolling14') {
        inc = effectiveRollingRate;
      } else if (method === 'linear') {
        inc = effectiveLinearRate;
      } else {
        const plannedToday = planByDate[dt] || 0;
        if (dt <= pad.endDate && plannedToday > 0) {
          inc = plannedToday * effectiveSpi;
        } else if (dt > pad.endDate) {
          inc = spiTailRate;
        } else {
          // Small baseline gap inside plan window
          inc = Math.max(0.05, spiTailRate * 0.35);
        }
      }

      cum = Math.min(targetTotal, cum + inc);
      values[dt] = ROUND2(cum);
      if (dt === pad.endDate) {
        atPlanFinish = ROUND2(cum);
      }
      if (!finishDate && cum >= targetTotal - 0.01) {
        finishDate = dt;
        if (dt >= pad.endDate) break;
      }
      if (step === maxExtensionDays && !finishDate) {
        finishDate = dt;
      }
    }

    if (pad.endDate <= reportingDate) {
      atPlanFinish = actualToDatePct;
    }

    return { values, finishDate, atPlanFinish };
  };

  const projRolling = projectSeries('rolling14');
  const projSpi = projectSeries('spi');
  const projLinear = projectSeries('linear');

  const makeModelResult = (
    method: ForecastMethod,
    label: string,
    shortLabel: string,
    description: string,
    dailyRate: number,
    proj: { finishDate: string | null; atPlanFinish: number }
  ): ForecastModelResult => {
    const slipDays = proj.finishDate ? diffDays(pad.endDate, proj.finishDate) : null;
    return {
      method,
      label,
      shortLabel,
      description,
      dailyRate: ROUND3(dailyRate),
      predictedFinishDate: proj.finishDate,
      slipDays,
      progressAtPlanFinish: ROUND2(proj.atPlanFinish),
      onTrack: slipDays !== null ? slipDays <= 0 : false,
    };
  };

  const forecasts: Record<ForecastMethod, ForecastModelResult> = {
    rolling14: makeModelResult(
      'rolling14',
      '14-Day Rolling Velocity',
      '14d Velocity',
      'Projects remaining scope using the trailing 14-day average earned rate.',
      effectiveRollingRate,
      projRolling
    ),
    spi: makeModelResult(
      'spi',
      'SPI-Weighted Curve',
      'SPI-Weighted',
      `Scales remaining planned daily increments by current SPI (${spi.toFixed(2)}).`,
      spiTailRate,
      projSpi
    ),
    linear: makeModelResult(
      'linear',
      'Elapsed Linear Average',
      'Linear Avg',
      'Extrapolates cumulative progress divided by elapsed days since start.',
      effectiveLinearRate,
      projLinear
    ),
  };

  const activeForecast = forecasts[pad.forecastMethod] || forecasts.rolling14;

  // Build unified chart timeline extending to predicted completion of active forecast (capped at +90d past endDate)
  let chartEnd = pad.endDate;
  if (activeForecast.predictedFinishDate && activeForecast.predictedFinishDate > chartEnd) {
    const capped = addDays(pad.endDate, 90);
    chartEnd = activeForecast.predictedFinishDate < capped ? activeForecast.predictedFinishDate : capped;
  }
  const chartDates = generateDateRange(minDate, chartEnd);

  let planCum = 0;
  let actualCum = 0;
  const chartSeries: DailySeriesPoint[] = chartDates.map((dt, idx) => {
    const pDay = ROUND2(planByDate[dt] || 0);
    planCum = Math.min(targetTotal, ROUND2(planCum + pDay));
    const isPastOrReporting = dt <= reportingDate;
    const isReportingDate = dt === reportingDate;
    const isPlanFinish = dt === pad.endDate;
    const isForecastExtension = dt > pad.endDate;

    let aDay: number | null = null;
    let aCum: number | null = null;
    let vCum: number | null = null;
    let r7: number | null = null;

    if (isPastOrReporting) {
      aDay = ROUND2(actualByDate[dt] || 0);
      actualCum = Math.min(targetTotal, ROUND2(actualCum + aDay));
      aCum = actualCum;
      vCum = ROUND2(actualCum - planCum);

      let s = 0;
      let c = 0;
      for (let k = 0; k < 7; k++) {
        const back = addDays(dt, -k);
        if (back >= minDate) {
          s += actualByDate[back] || 0;
          c++;
        }
      }
      r7 = c > 0 ? ROUND2(s / c) : 0;
    }

    const fRolling = dt >= reportingDate && projRolling.values[dt] !== undefined ? projRolling.values[dt] : null;
    const fSpi = dt >= reportingDate && projSpi.values[dt] !== undefined ? projSpi.values[dt] : null;
    const fLinear = dt >= reportingDate && projLinear.values[dt] !== undefined ? projLinear.values[dt] : null;

    const fActive =
      pad.forecastMethod === 'rolling14'
        ? fRolling
        : pad.forecastMethod === 'spi'
          ? fSpi
          : fLinear;

    return {
      date: dt,
      label: formatShortChartDate(dt),
      shortLabel: formatShortChartDate(dt),
      dayIndex: idx + 1,
      planDaily: dt <= maxDate ? pDay : 0,
      planCum: ROUND2(planCum),
      actualDaily: aDay,
      actualCum: aCum,
      varianceCum: vCum,
      rolling7Rate: r7,
      forecastCum: fActive,
      forecastRolling14: fRolling,
      forecastSpi: fSpi,
      forecastLinear: fLinear,
      requiredDailyRate: dt >= reportingDate && dt <= pad.endDate ? ROUND2(requiredDailyRate) : null,
      isPastOrReporting,
      isReportingDate,
      isPlanFinish,
      isForecastExtension,
    };
  });

  const completedCount = computedActivities.filter((a) => a.status === 'completed').length;
  const delayedCount = computedActivities.filter((a) => a.status === 'delayed').length;
  const inProgressCount = computedActivities.filter((a) => a.status === 'in_progress').length;
  const notStartedCount = computedActivities.filter((a) => a.status === 'not_started').length;

  return {
    dates,
    chartSeries,
    categories,
    activities: computedActivities,
    totalWeight,
    plannedToDatePct,
    actualToDatePct,
    variancePts,
    spi,
    elapsedDays,
    totalPlannedDays,
    remainingPlannedDays,
    avgDailyRate,
    rolling7Rate,
    rolling14Rate,
    requiredDailyRate,
    forecasts,
    activeForecast,
    completedCount,
    delayedCount,
    inProgressCount,
    notStartedCount,
  };
}

export interface ForecastAssumptionSummary {
  methodLabel: string;
  remainingWorkPct: number;
  estDaysFromCutoff: number | null;
  rateBasis: string;
  assumptionText: string;
}

export function getForecastAssumption(pad: WellPad, analytics: PadAnalytics): ForecastAssumptionSummary {
  const { activeForecast, totalWeight, actualToDatePct, rolling14Rate, avgDailyRate, elapsedDays, spi } = analytics;
  const targetTotal = totalWeight > 0 ? totalWeight : 100;
  const remainingWorkPct = ROUND2(Math.max(0, targetTotal - actualToDatePct));
  const estDaysFromCutoff =
    activeForecast.predictedFinishDate !== null
      ? Math.max(0, diffDays(pad.reportingDate, activeForecast.predictedFinishDate))
      : null;

  if (remainingWorkPct <= 0.01) {
    return {
      methodLabel: activeForecast.label,
      remainingWorkPct: 0,
      estDaysFromCutoff: 0,
      rateBasis: '100% of planned scope earned',
      assumptionText: `Scope complete as of ${formatFullDate(pad.reportingDate)}. No remaining projection required.`,
    };
  }

  let rateBasis = '';
  let assumptionText = '';

  if (pad.forecastMethod === 'rolling14') {
    if (rolling14Rate > 0.05) {
      rateBasis = `Trailing 14-day avg rate (${rolling14Rate.toFixed(2)}%/d)`;
    } else if (avgDailyRate > 0.05) {
      rateBasis = `Fallback to elapsed avg (${avgDailyRate.toFixed(2)}%/d; 14d rate <= 0.05%/d)`;
    } else {
      rateBasis = `Fallback baseline rate (${activeForecast.dailyRate.toFixed(2)}%/d)`;
    }
    assumptionText = `Assumes remaining ${remainingWorkPct.toFixed(1)}% completes at ${activeForecast.dailyRate.toFixed(2)}%/d from cut-off ${formatFullDate(pad.reportingDate)} (${estDaysFromCutoff ?? '—'}d).`;
  } else if (pad.forecastMethod === 'spi') {
    const clampedSpi = spi > 0.1 ? Math.min(2.5, spi) : 1.0;
    const clampNote = Math.abs(spi - clampedSpi) > 0.005 ? ` (clamped to ${clampedSpi.toFixed(2)})` : '';
    rateBasis = `Baseline increments x SPI ${spi.toFixed(2)}${clampNote}; tail ${activeForecast.dailyRate.toFixed(2)}%/d`;
    assumptionText = `Assumes remaining baseline increments scale by SPI ${clampedSpi.toFixed(2)} through ${formatFullDate(pad.endDate)}, then ${activeForecast.dailyRate.toFixed(2)}%/d past plan finish (${remainingWorkPct.toFixed(1)}% left).`;
  } else {
    if (avgDailyRate > 0.05) {
      rateBasis = `Elapsed avg (${actualToDatePct.toFixed(1)}% / ${elapsedDays}d = ${avgDailyRate.toFixed(2)}%/d)`;
    } else {
      rateBasis = `Fallback baseline rate (${activeForecast.dailyRate.toFixed(2)}%/d)`;
    }
    assumptionText = `Assumes linear continuation of pace since ${formatFullDate(pad.startDate)} (${activeForecast.dailyRate.toFixed(2)}%/d) for remaining ${remainingWorkPct.toFixed(1)}%.`;
  }

  return {
    methodLabel: activeForecast.label,
    remainingWorkPct,
    estDaysFromCutoff,
    rateBasis,
    assumptionText,
  };
}
