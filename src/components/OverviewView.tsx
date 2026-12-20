import { useMemo, useState } from 'react';
import {
  Area,
  Bar,
  BarChart,
  CartesianGrid,
  ComposedChart,
  LabelList,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ArrowRight, Calendar, Clock, Info, TrendingDown, TrendingUp } from 'lucide-react';
import { formatCurrency, formatDisplayDate, formatFullDate, formatLastUpdated, toTimestampMs } from '../lib/dates';
import { getForecastAssumption } from '../lib/forecasting';
import { getThemePalette, type ThemePalette } from '../lib/themes';
import { DailyLogsPanel, type DailyLogInput } from './DailyLogsPanel';
import { CostEvPanel, type CostEntryInput } from './CostEvPanel';
import { MilestonesPanel } from './MilestonesPanel';
import { AuditTrailPanel } from './AuditTrailPanel';
import type { MilestoneInput } from '../lib/firestoreService';
import type {
  AuditEntry,
  CostEntry,
  DailyLog,
  ForecastMethod,
  PadAnalytics,
  PadMilestone,
  WellPad,
} from '../types/wellpad';

interface OverviewViewProps {
  pad: WellPad;
  analytics: PadAnalytics;
  theme?: ThemePalette;
  logs?: DailyLog[];
  loadingLogs?: boolean;
  costs?: CostEntry[];
  loadingCosts?: boolean;
  milestones?: PadMilestone[];
  loadingMilestones?: boolean;
  auditEntries?: AuditEntry[];
  loadingAudit?: boolean;
  isEditable?: boolean;
  isSignedIn?: boolean;
  onAddLog?: (input: DailyLogInput) => Promise<void>;
  onUpdateLog?: (logId: string, input: DailyLogInput) => Promise<void>;
  onDeleteLog?: (logId: string) => Promise<void>;
  onAddCost?: (input: CostEntryInput) => Promise<void>;
  onUpdateCost?: (costId: string, input: CostEntryInput) => Promise<void>;
  onDeleteCost?: (costId: string) => Promise<void>;
  onAddMilestone?: (input: MilestoneInput) => Promise<void>;
  onSeedMilestones?: () => Promise<void>;
  onUpdateMilestone?: (milestoneId: string, input: MilestoneInput) => Promise<void>;
  onDeleteMilestone?: (milestoneId: string) => Promise<void>;
  onRequireSignIn?: () => void;
  onChangeForecastMethod: (method: ForecastMethod) => void;
  onNavigateToMatrix: (categoryCode?: string) => void;
  onNavigateToAnalytics: () => void;
}

type WindowFilter = 'full' | 'recent' | 'remaining';

export function OverviewView({
  pad,
  analytics,
  theme,
  logs = [],
  loadingLogs = false,
  costs = [],
  loadingCosts = false,
  milestones = [],
  loadingMilestones = false,
  auditEntries = [],
  loadingAudit = false,
  isEditable = false,
  isSignedIn = false,
  onAddLog,
  onUpdateLog,
  onDeleteLog,
  onAddCost,
  onUpdateCost,
  onDeleteCost,
  onAddMilestone,
  onSeedMilestones,
  onUpdateMilestone,
  onDeleteMilestone,
  onRequireSignIn,
  onChangeForecastMethod,
  onNavigateToMatrix,
  onNavigateToAnalytics,
}: OverviewViewProps) {
  const palette = theme || getThemePalette('ocean');
  const [chartWindow, setChartWindow] = useState<WindowFilter>('full');

  const {
    chartSeries,
    categories,
    activities,
    plannedToDatePct,
    actualToDatePct,
    variancePts,
    spi,
    activeForecast,
    forecasts,
    avgDailyRate,
    rolling14Rate,
    rolling7Rate,
    requiredDailyRate,
    elapsedDays,
    totalPlannedDays,
    remainingPlannedDays,
  } = analytics;

  const filteredSCurve = useMemo(() => {
    if (chartWindow === 'full') return chartSeries;
    const repIdx = chartSeries.findIndex((d) => d.date === pad.reportingDate);
    if (repIdx === -1) return chartSeries;
    if (chartWindow === 'recent') {
      return chartSeries.slice(Math.max(0, repIdx - 21), Math.min(chartSeries.length, repIdx + 22));
    }
    return chartSeries.slice(Math.max(0, repIdx - 7));
  }, [chartSeries, chartWindow, pad.reportingDate]);

  const dailyBarsData = useMemo(() => {
    return chartSeries.filter((p) => !p.isForecastExtension && p.date <= pad.endDate).slice(-45);
  }, [chartSeries, pad.endDate]);

  const criticalWatchlist = useMemo(() => {
    return [...activities]
      .filter((a) => a.variancePts < -0.25 || a.daysOverdue > 0)
      .sort((a, b) => a.variancePts - b.variancePts)
      .slice(0, 6);
  }, [activities]);

  const varianceColor = variancePts >= 0 ? 'text-emerald-700' : variancePts > -10 ? 'text-amber-700' : 'text-red-700';
  const spiLabel = spi >= 1 ? 'On or ahead of plan' : spi >= 0.9 ? 'Minor variance' : 'Behind baseline';
  const slipText =
    activeForecast.slipDays === null
      ? '—'
      : activeForecast.slipDays === 0
        ? 'On baseline'
        : activeForecast.slipDays > 0
          ? `+${activeForecast.slipDays}d behind plan`
          : `${activeForecast.slipDays}d ahead of plan`;

  const assumption = useMemo(() => getForecastAssumption(pad, analytics), [pad, analytics]);

  const lastUpdatedMs = useMemo(() => {
    const candidates: number[] = [];
    const padMs = toTimestampMs(pad.updatedAt);
    if (padMs !== null) candidates.push(padMs);
    for (const log of logs) {
      const logMs = toTimestampMs(log.updatedAt);
      if (logMs !== null) candidates.push(logMs);
    }
    for (const c of costs) {
      const cMs = toTimestampMs(c.updatedAt);
      if (cMs !== null) candidates.push(cMs);
    }
    for (const m of milestones) {
      const mMs = toTimestampMs(m.updatedAt);
      if (mMs !== null) candidates.push(mMs);
    }
    for (const a of auditEntries) {
      const aMs = toTimestampMs(a.createdAt);
      if (aMs !== null) candidates.push(aMs);
    }
    return candidates.length > 0 ? Math.max(...candidates) : null;
  }, [pad.updatedAt, logs, costs, milestones, auditEntries]);

  return (
    <div className="space-y-8">
      {/* Quiet unboxed project parameter metadata strip */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500">
            <span className="font-mono font-medium text-slate-700">{pad.code}</span>
            <span aria-hidden="true">·</span>
            <span>{pad.field || 'Unspecified Field'}</span>
            <span aria-hidden="true">·</span>
            <span>{pad.rigName || 'Unassigned Rig'}</span>
            <span aria-hidden="true">·</span>
            <span>{pad.wellCount} {pad.wellCount === 1 ? 'well' : 'wells'}</span>
            {pad.budgetUsd > 0 && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums">{formatCurrency(pad.budgetUsd)} budget</span>
              </>
            )}
          </div>
          <h1 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-slate-900">
            {pad.name}
          </h1>
          <div className="inline-flex items-center gap-1.5 text-xs text-slate-500 pt-0.5">
            <Clock className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            <span>
              Last updated:{' '}
              <strong className="font-mono font-medium text-slate-700">
                {pad.isPreview ? 'Reference matrix' : lastUpdatedMs !== null ? formatLastUpdated(lastUpdatedMs) : '—'}
              </strong>
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-slate-600">
          <Calendar className="w-4 h-4 text-amber-600 shrink-0" />
          <span>
            Start: <strong className="font-mono font-medium text-slate-900">{formatFullDate(pad.startDate)}</strong>
          </span>
          <span aria-hidden="true" className="text-slate-300">|</span>
          <span>
            Plan Finish: <strong className="font-mono font-medium text-slate-900">{formatFullDate(pad.endDate)}</strong>
          </span>
          <span aria-hidden="true" className="text-slate-300">|</span>
          <span>
            Cut-off: <strong className="font-mono font-medium text-slate-900">{formatFullDate(pad.reportingDate)}</strong>
          </span>
          <span aria-hidden="true" className="text-slate-300">|</span>
          <span>
            Day <span className="font-mono tabular-nums font-medium text-slate-900">{elapsedDays}</span> of{' '}
            <span className="font-mono tabular-nums">{totalPlannedDays}</span>
          </span>
        </div>
      </div>

      {/* Full-width KPI summary strip — single flat row separated by hairlines */}
      <section className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 bg-white border border-slate-200 rounded-xl divide-y md:divide-y-0 md:divide-x divide-slate-200">
        <div className="p-5">
          <div className="text-xs font-medium text-slate-500 mb-1.5">Actual Earned</div>
          <div className="font-mono text-2xl font-semibold tabular-nums text-slate-900">
            {actualToDatePct.toFixed(1)}%
          </div>
          <div className="text-xs text-slate-500 mt-1 tabular-nums">
            of {analytics.totalWeight.toFixed(0)}% scope
          </div>
        </div>

        <div className="p-5">
          <div className="text-xs font-medium text-slate-500 mb-1.5">Planned Baseline</div>
          <div className="font-mono text-2xl font-semibold tabular-nums text-slate-900">
            {plannedToDatePct.toFixed(1)}%
          </div>
          <div className="text-xs text-slate-500 mt-1 tabular-nums">
            {remainingPlannedDays}d left to baseline
          </div>
        </div>

        <div className="p-5">
          <div className="text-xs font-medium text-slate-500 mb-1.5">Schedule Variance</div>
          <div className={`font-mono text-2xl font-semibold tabular-nums flex items-center gap-1.5 ${varianceColor}`}>
            <span>{variancePts >= 0 ? `+${variancePts.toFixed(1)}` : variancePts.toFixed(1)}%</span>
            {variancePts >= 0 ? (
              <TrendingUp className="w-4 h-4 shrink-0" />
            ) : (
              <TrendingDown className="w-4 h-4 shrink-0" />
            )}
          </div>
          <div className="text-xs text-slate-500 mt-1">Actual minus plan</div>
        </div>

        <div className="p-5">
          <div className="text-xs font-medium text-slate-500 mb-1.5">SPI Index</div>
          <div className={`font-mono text-2xl font-semibold tabular-nums ${spi >= 1 ? 'text-emerald-700' : spi >= 0.9 ? 'text-amber-700' : 'text-red-700'}`}>
            {spi.toFixed(2)}
          </div>
          <div className="text-xs text-slate-500 mt-1">{spiLabel}</div>
        </div>

        <div
          className={`p-5 ${
            activeForecast.onTrack
              ? 'bg-emerald-50/70'
              : 'bg-amber-50/80'
          }`}
        >
          <div className={`text-xs font-semibold mb-1.5 ${activeForecast.onTrack ? 'text-emerald-800' : 'text-amber-800'}`}>
            Prognose Finish
          </div>
          <div className={`font-mono text-xl font-bold tabular-nums ${activeForecast.onTrack ? 'text-emerald-950' : 'text-amber-950'}`}>
            {activeForecast.predictedFinishDate ? formatDisplayDate(activeForecast.predictedFinishDate) : '—'}
          </div>
          <div className={`text-xs font-medium mt-1 tabular-nums ${activeForecast.onTrack ? 'text-emerald-700' : 'text-amber-700'}`}>
            {slipText}
          </div>
        </div>

        <div className="p-5">
          <div className="text-xs font-medium text-slate-500 mb-1.5">Daily Run Rate</div>
          <div className="font-mono text-2xl font-semibold tabular-nums text-slate-900">
            {rolling14Rate.toFixed(2)}%
          </div>
          <div className="text-xs text-slate-500 mt-1 tabular-nums">
            Need {requiredDailyRate.toFixed(2)}%/d to recover
          </div>
        </div>
      </section>

      {/* Primary Focal Anchor: Interactive S-Curve & Automatic Prognose */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 mb-6">
          <div>
            <h2 className="font-display text-lg font-semibold text-slate-900">
              S-Curve Progress & Automatic Prognose
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Cumulative baseline plan, earned actual progress through {formatFullDate(pad.reportingDate)}, and projected completion curve.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {/* Forecast method segmented switcher */}
            <div className="inline-flex items-center p-1 bg-slate-100 rounded-lg">
              {(['rolling14', 'spi', 'linear'] as ForecastMethod[]).map((method) => (
                <button
                  key={method}
                  type="button"
                  onClick={() => onChangeForecastMethod(method)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    pad.forecastMethod === method
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {forecasts[method].shortLabel}
                </button>
              ))}
            </div>

            {/* Time window segmented switcher */}
            <div className="inline-flex items-center p-1 bg-slate-100 rounded-lg">
              {([
                { id: 'full', label: 'Full' },
                { id: 'recent', label: '±3 Wks' },
                { id: 'remaining', label: 'Outlook' },
              ] as { id: WindowFilter; label: string }[]).map((win) => (
                <button
                  key={win.id}
                  type="button"
                  onClick={() => setChartWindow(win.id)}
                  className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    chartWindow === win.id
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {win.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Highlighted Prognose Finish & Prediction Assumption Callout */}
        <div
          className={`mb-5 rounded-lg border px-4 py-3.5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3 ${
            activeForecast.onTrack
              ? 'bg-emerald-50/60 border-emerald-200'
              : 'bg-amber-50/70 border-amber-200'
          }`}
        >
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
            <div>
              <div className={`text-[11px] font-semibold uppercase tracking-wide ${activeForecast.onTrack ? 'text-emerald-800' : 'text-amber-800'}`}>
                Prognose Finish ({activeForecast.shortLabel})
              </div>
              <div className="flex items-baseline gap-2.5 mt-0.5">
                <span className={`font-mono text-lg sm:text-xl font-bold tabular-nums ${activeForecast.onTrack ? 'text-emerald-950' : 'text-amber-950'}`}>
                  {activeForecast.predictedFinishDate ? formatFullDate(activeForecast.predictedFinishDate) : '—'}
                </span>
                <span className={`font-mono text-xs font-semibold tabular-nums ${activeForecast.onTrack ? 'text-emerald-700' : 'text-amber-700'}`}>
                  {slipText}
                </span>
              </div>
            </div>
            <div className="hidden sm:block h-8 w-px bg-slate-200" aria-hidden="true" />
            <div className="text-xs text-slate-600 space-y-0.5">
              <div>
                Start: <span className="font-mono font-medium text-slate-900">{formatFullDate(pad.startDate)}</span>
              </div>
              <div>
                Baseline Finish: <span className="font-mono font-medium text-slate-900">{formatFullDate(pad.endDate)}</span>
              </div>
            </div>
          </div>

          <div className="flex items-start gap-2 lg:max-w-[52%] text-xs text-slate-700">
            <Info className={`w-4 h-4 shrink-0 mt-0.5 ${activeForecast.onTrack ? 'text-emerald-700' : 'text-amber-700'}`} />
            <div className="space-y-0.5 leading-snug">
              <div className="font-semibold text-slate-900">
                Assumption: {assumption.methodLabel} · {assumption.rateBasis}
              </div>
              <div className="text-slate-600">
                {assumption.assumptionText}
              </div>
            </div>
          </div>
        </div>

        {/* Inline legend */}
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-slate-600 mb-4">
          <div className="flex items-center gap-2">
            <span className="inline-block w-5 h-0.5" style={{ backgroundColor: palette.primary }} />
            <span>Plan Cumulative (%)</span>
          </div>
          <div className="flex items-center gap-2">
            <span className="inline-block w-5 h-0.5" style={{ backgroundColor: palette.actual }} />
            <span>Actual Earned (%)</span>
          </div>
          <div className="flex items-center gap-2">
            <span className="inline-block w-5 border-t-2 border-dashed" style={{ borderColor: palette.forecast }} />
            <span>Prognose ({activeForecast.shortLabel})</span>
          </div>
          <div className="flex items-center gap-2">
            <span className="inline-block w-3 h-3 border-l border-dashed border-amber-500" />
            <span>Cut-Off ({formatDisplayDate(pad.reportingDate)})</span>
          </div>
        </div>

        <div className="h-[340px] sm:h-[380px] w-full">
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={filteredSCurve} margin={{ top: 24, right: 34, left: 0, bottom: 8 }}>
              <defs>
                <linearGradient id="actualFill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor={palette.actual} stopOpacity={0.14} />
                  <stop offset="95%" stopColor={palette.actual} stopOpacity={0.01} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
              <XAxis
                dataKey="label"
                tick={{ fontSize: 11, fill: '#64748b', fontFamily: 'JetBrains Mono' }}
                tickLine={false}
                axisLine={{ stroke: '#cbd5e1' }}
                minTickGap={28}
              />
              <YAxis
                domain={[0, 100]}
                tick={{ fontSize: 11, fill: '#64748b', fontFamily: 'JetBrains Mono' }}
                tickLine={false}
                axisLine={false}
                tickFormatter={(v) => `${v}%`}
                width={44}
              />
              <Tooltip
                contentStyle={{
                  backgroundColor: '#0f172a',
                  border: '1px solid #1e293b',
                  borderRadius: '8px',
                  fontSize: '12px',
                  color: '#f8fafc',
                  fontFamily: 'JetBrains Mono',
                }}
                itemStyle={{ color: '#f8fafc', padding: '1px 0' }}
                labelStyle={{ color: '#94a3b8', marginBottom: '4px', fontWeight: 500 }}
                labelFormatter={(_, payload) => {
                  const raw = payload?.[0]?.payload?.date;
                  return raw ? formatFullDate(raw) : '';
                }}
                formatter={(value, name) => {
                  if (value === null || value === undefined) return ['—', String(name ?? '')];
                  const num = Number(value);
                  if (name === 'planCum') return [`${num.toFixed(2)}%`, 'Plan Cumm.'];
                  if (name === 'actualCum') return [`${num.toFixed(2)}%`, 'Actual Cumm.'];
                  if (name === 'forecastCum') return [`${num.toFixed(2)}%`, `Prognose (${activeForecast.shortLabel})`];
                  return [`${num.toFixed(2)}%`, String(name ?? '')];
                }}
              />
              <ReferenceLine
                x={chartSeries.find((p) => p.date === pad.startDate)?.label}
                stroke="#64748b"
                strokeWidth={1}
                strokeDasharray="3 3"
                label={{
                  value: 'Start',
                  position: 'insideBottomLeft',
                  fill: '#475569',
                  fontSize: 10.5,
                  fontFamily: 'JetBrains Mono',
                }}
              />
              <ReferenceLine
                x={chartSeries.find((p) => p.isReportingDate)?.label}
                stroke="#d97706"
                strokeWidth={1.5}
                strokeDasharray="4 4"
                label={{
                  value: 'Cut-off',
                  position: 'insideTopLeft',
                  fill: '#b45309',
                  fontSize: 11,
                  fontFamily: 'JetBrains Mono',
                }}
              />
              <ReferenceLine
                x={chartSeries.find((p) => p.isPlanFinish)?.label}
                stroke={palette.primary}
                strokeWidth={1}
                strokeDasharray="3 3"
                label={{
                  value: 'Plan Finish',
                  position: 'insideTopRight',
                  fill: palette.primary,
                  fontSize: 11,
                  fontFamily: 'JetBrains Mono',
                }}
              />
              <Area
                type="monotone"
                dataKey="actualCum"
                stroke={palette.actual}
                strokeWidth={2.5}
                fill="url(#actualFill)"
                connectNulls={false}
                isAnimationActive={false}
                label={(props) => {
                  const i = Number(props.index ?? -1);
                  const val = props.value;
                  if (val === null || val === undefined || i < 0) return null;
                  const pt = filteredSCurve[i];
                  const step = Math.max(8, Math.ceil(filteredSCurve.length / 8));
                  const show = pt?.isReportingDate || (i % step === 0 && i > 0);
                  if (!show) return null;
                  return (
                    <text
                      x={Number(props.x ?? 0)}
                      y={Number(props.y ?? 0) + 14}
                      textAnchor="middle"
                      fill={palette.actual}
                      fontSize={9.5}
                      fontWeight={600}
                      fontFamily="JetBrains Mono"
                    >
                      {`${Number(val).toFixed(1)}%`}
                    </text>
                  );
                }}
              />
              <Line
                type="monotone"
                dataKey="planCum"
                stroke={palette.primary}
                strokeWidth={2}
                dot={false}
                isAnimationActive={false}
                label={(props) => {
                  const i = Number(props.index ?? -1);
                  const val = props.value;
                  if (val === null || val === undefined || i < 0) return null;
                  const pt = filteredSCurve[i];
                  const step = Math.max(8, Math.ceil(filteredSCurve.length / 8));
                  const show = pt?.isReportingDate || pt?.isPlanFinish || (i % step === 0 && i > 0);
                  if (!show) return null;
                  return (
                    <text
                      x={Number(props.x ?? 0)}
                      y={Number(props.y ?? 0) - 8}
                      textAnchor="middle"
                      fill={palette.primary}
                      fontSize={9.5}
                      fontWeight={500}
                      fontFamily="JetBrains Mono"
                    >
                      {`${Number(val).toFixed(1)}%`}
                    </text>
                  );
                }}
              />
              <Line
                type="monotone"
                dataKey="forecastCum"
                stroke={palette.forecast}
                strokeWidth={2.2}
                strokeDasharray="6 4"
                dot={false}
                connectNulls={false}
                isAnimationActive={false}
                label={(props) => {
                  const i = Number(props.index ?? -1);
                  const val = props.value;
                  if (val === null || val === undefined || i < 0) return null;
                  const isLast = i === filteredSCurve.length - 1;
                  const step = Math.max(8, Math.ceil(filteredSCurve.length / 8));
                  const pt = filteredSCurve[i];
                  const show = isLast || (pt && !pt.isReportingDate && !pt.isPlanFinish && i % step === 0);
                  if (!show) return null;
                  return (
                    <text
                      x={Number(props.x ?? 0) + (isLast ? -4 : 0)}
                      y={Number(props.y ?? 0) - 7}
                      textAnchor={isLast ? 'end' : 'middle'}
                      fill={palette.forecast}
                      fontSize={9.5}
                      fontWeight={600}
                      fontFamily="JetBrains Mono"
                    >
                      {`${Number(val).toFixed(0)}%`}
                    </text>
                  );
                }}
              />
            </ComposedChart>
          </ResponsiveContainer>
        </div>

        {/* Automatic Prognose Model Comparison Strip */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-5 mt-5 border-t border-slate-200">
          {(['rolling14', 'spi', 'linear'] as ForecastMethod[]).map((method) => {
            const m = forecasts[method];
            const isSelected = pad.forecastMethod === method;
            return (
              <button
                key={method}
                type="button"
                onClick={() => onChangeForecastMethod(method)}
                className={`text-left p-4 rounded-lg border transition-colors ${
                  isSelected
                    ? 'bg-amber-50/60 border-amber-300'
                    : 'bg-slate-50/70 border-slate-200 hover:bg-slate-100/70'
                }`}
              >
                <div className="flex items-center justify-between gap-2 mb-1">
                  <span className="text-xs font-semibold text-slate-900">{m.label}</span>
                  <span className={`font-mono text-xs tabular-nums ${m.onTrack ? 'text-emerald-700' : 'text-amber-700'}`}>
                    {m.slipDays !== null ? (m.slipDays > 0 ? `+${m.slipDays}d` : `${m.slipDays}d`) : '—'}
                  </span>
                </div>
                <div className="flex items-baseline justify-between gap-2">
                  <span className="font-mono text-base font-semibold tabular-nums text-slate-900">
                    {m.predictedFinishDate ? formatFullDate(m.predictedFinishDate) : '—'}
                  </span>
                  <span className="font-mono text-xs tabular-nums text-slate-600">
                    {m.dailyRate.toFixed(2)}%/d
                  </span>
                </div>
                <p className="text-xs text-slate-500 mt-1.5 leading-relaxed">{m.description}</p>
              </button>
            );
          })}
        </div>
      </section>

      {/* Cost & Earned Value Tracking (PV / EV / AC, CV, CPI, EAC) */}
      <CostEvPanel
        pad={pad}
        analytics={analytics}
        theme={palette}
        costs={costs}
        loading={loadingCosts}
        isEditable={isEditable}
        isSignedIn={isSignedIn}
        onAddCost={onAddCost || (async () => {})}
        onUpdateCost={onUpdateCost || (async () => {})}
        onDeleteCost={onDeleteCost || (async () => {})}
        onRequireSignIn={onRequireSignIn || (() => {})}
      />

      {/* Milestone & Rig-Ready Tracker */}
      <MilestonesPanel
        pad={pad}
        milestones={milestones}
        loading={loadingMilestones}
        isEditable={isEditable}
        isSignedIn={isSignedIn}
        onAddMilestone={onAddMilestone || (async () => {})}
        onSeedDefaults={onSeedMilestones || (async () => {})}
        onUpdateMilestone={onUpdateMilestone || (async () => {})}
        onDeleteMilestone={onDeleteMilestone || (async () => {})}
        onRequireSignIn={onRequireSignIn || (() => {})}
      />

      {/* Daily Log Remarks */}
      <DailyLogsPanel
        padCode={pad.code}
        defaultDate={pad.reportingDate}
        isPreview={Boolean(pad.isPreview)}
        isEditable={isEditable}
        isSignedIn={isSignedIn}
        logs={logs}
        loading={loadingLogs}
        onAddLog={onAddLog || (async () => {})}
        onUpdateLog={onUpdateLog || (async () => {})}
        onDeleteLog={onDeleteLog || (async () => {})}
        onRequireSignIn={onRequireSignIn || (() => {})}
      />

      {/* Secondary Balanced 2-Column Row: Daily Output Bars + WBS Category Progress */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-stretch">
        <section className="xl:col-span-7 bg-white border border-slate-200 rounded-xl p-5 sm:p-6 flex flex-col">
          <div className="flex items-center justify-between gap-3 mb-4">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900">
                Daily Progress Output vs Plan
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Trailing 45-day planned increments vs actual daily progress logged.
              </p>
            </div>
            <div className="text-xs text-slate-500 font-mono tabular-nums whitespace-nowrap">
              7d avg: {rolling7Rate.toFixed(2)}%/d
            </div>
          </div>

          <div className="h-[270px] w-full mt-auto">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={dailyBarsData} margin={{ top: 20, right: 8, left: -10, bottom: 0 }} barGap={1}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                <XAxis
                  dataKey="shortLabel"
                  tick={{ fontSize: 10, fill: '#64748b', fontFamily: 'JetBrains Mono' }}
                  tickLine={false}
                  axisLine={{ stroke: '#cbd5e1' }}
                  minTickGap={22}
                />
                <YAxis
                  tick={{ fontSize: 10, fill: '#64748b', fontFamily: 'JetBrains Mono' }}
                  tickLine={false}
                  axisLine={false}
                  tickFormatter={(v) => `${v}%`}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0f172a',
                    border: '1px solid #1e293b',
                    borderRadius: '8px',
                    fontSize: '12px',
                    color: '#f8fafc',
                    fontFamily: 'JetBrains Mono',
                  }}
                  itemStyle={{ color: '#f8fafc' }}
                  labelStyle={{ color: '#94a3b8', marginBottom: '4px' }}
                  formatter={(v, name) => [
                    v === null || v === undefined ? '—' : `${Number(v).toFixed(2)}%`,
                    name === 'planDaily' ? 'Plan Daily' : 'Actual Daily',
                  ]}
                />
                <Bar dataKey="planDaily" fill={palette.planLight} radius={[2, 2, 0, 0]} isAnimationActive={false}>
                  <LabelList
                    dataKey="planDaily"
                    content={(props) => {
                      const val = Number(props.value ?? 0);
                      const i = Number(props.index ?? 0);
                      if (val < 0.2 || i % 3 !== 0) return null;
                      return (
                        <text
                          x={Number(props.x ?? 0) + Number(props.width ?? 0) / 2}
                          y={Number(props.y ?? 0) - 4}
                          textAnchor="middle"
                          fill="#64748b"
                          fontSize={8.5}
                          fontFamily="JetBrains Mono"
                        >
                          {val.toFixed(1)}
                        </text>
                      );
                    }}
                  />
                </Bar>
                <Bar dataKey="actualDaily" fill={palette.actual} radius={[2, 2, 0, 0]} isAnimationActive={false}>
                  <LabelList
                    dataKey="actualDaily"
                    content={(props) => {
                      const val = props.value;
                      if (val === null || val === undefined || Number(val) < 0.2) return null;
                      return (
                        <text
                          x={Number(props.x ?? 0) + Number(props.width ?? 0) / 2}
                          y={Number(props.y ?? 0) - 4}
                          textAnchor="middle"
                          fill={palette.actual}
                          fontSize={8.5}
                          fontWeight={600}
                          fontFamily="JetBrains Mono"
                        >
                          {Number(val).toFixed(1)}
                        </text>
                      );
                    }}
                  />
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
          <div className="flex items-center justify-between gap-3 pt-4 mt-4 border-t border-slate-100 text-xs text-slate-500">
            <div className="flex items-center gap-4">
              <span className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs inline-block" style={{ backgroundColor: palette.planLight }} /> Plan Daily
              </span>
              <span className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs inline-block" style={{ backgroundColor: palette.actual }} /> Actual Daily
              </span>
            </div>
            <span className="font-mono tabular-nums">Elapsed avg: {avgDailyRate.toFixed(2)}%/d</span>
          </div>
        </section>

        {/* WBS Category Progress */}
        <section className="xl:col-span-5 bg-white border border-slate-200 rounded-xl p-5 sm:p-6 flex flex-col">
          <div className="flex items-center justify-between gap-2 mb-4">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900">
                WBS Category Progress
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">Click any category to inspect daily matrix rows.</p>
            </div>
            <button
              type="button"
              onClick={() => onNavigateToMatrix()}
              className="text-xs font-medium text-blue-700 hover:text-blue-800 inline-flex items-center gap-1 whitespace-nowrap shrink-0"
            >
              Open matrix
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="divide-y divide-slate-100 flex-1">
            {categories.map((cat) => (
              <button
                key={cat.categoryCode}
                type="button"
                onClick={() => onNavigateToMatrix(cat.categoryCode)}
                className="w-full py-2.5 text-left hover:bg-slate-50 -mx-2 px-2 rounded-md transition-colors"
              >
                <div className="flex items-baseline justify-between gap-2 mb-1.5">
                  <span className="text-xs font-medium text-slate-800 truncate">
                    <span className="font-mono text-slate-400 mr-1.5">{cat.categoryCode}.</span>
                    {cat.categoryName}
                  </span>
                  <span className="font-mono text-xs tabular-nums text-slate-900 shrink-0">
                    {cat.categoryProgressPct.toFixed(1)}%
                    <span className="text-slate-400 ml-1">({cat.weight.toFixed(0)}%)</span>
                  </span>
                </div>
                <div className="relative h-2 bg-slate-100 rounded-sm overflow-hidden">
                  {/* Planned marker bar */}
                  <div
                    className="absolute inset-y-0 left-0 bg-blue-200/80"
                    style={{ width: `${Math.min(100, cat.categoryPlannedPct)}%` }}
                  />
                  {/* Actual bar */}
                  <div
                    className={`absolute inset-y-0 left-0 ${
                      cat.variancePts >= -0.25 ? 'bg-teal-600' : cat.actualEarned > 0 ? 'bg-amber-500' : 'bg-slate-300'
                    }`}
                    style={{ width: `${Math.min(100, cat.categoryProgressPct)}%` }}
                  />
                </div>
              </button>
            ))}
          </div>
        </section>
      </div>

      {/* Critical Variance Watchlist */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="flex items-center justify-between gap-4 px-5 sm:px-6 py-4 border-b border-slate-200">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900">
              Schedule Variance Watchlist
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Highest-impact WBS activities behind baseline as of {formatFullDate(pad.reportingDate)}.
            </p>
          </div>
          <button
            type="button"
            onClick={onNavigateToAnalytics}
            className="text-xs font-medium text-blue-700 hover:text-blue-800 inline-flex items-center gap-1 whitespace-nowrap shrink-0"
          >
            Full breakdown
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        {criticalWatchlist.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">
            No activities are currently behind their baseline schedule.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-left text-xs font-medium text-slate-500">
                  <th className="py-2.5 px-4 sm:px-6">WBS</th>
                  <th className="py-2.5 px-3">Activity</th>
                  <th className="py-2.5 px-3">Plan Finish</th>
                  <th className="py-2.5 px-3 text-right">Weight</th>
                  <th className="py-2.5 px-3 text-right">Plan to Date</th>
                  <th className="py-2.5 px-3 text-right">Actual</th>
                  <th className="py-2.5 px-3 text-right">Variance</th>
                  <th className="py-2.5 px-4 sm:px-6 text-right">Days Past</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {criticalWatchlist.map((act) => (
                  <tr key={act.id} className="hover:bg-slate-50/70 transition-colors">
                    <td className="py-2.5 px-4 sm:px-6 font-mono text-xs text-slate-600">{act.code}</td>
                    <td className="py-2.5 px-3">
                      <div className="font-medium text-slate-900">{act.name}</div>
                      <div className="text-xs text-slate-500">{act.categoryName}</div>
                    </td>
                    <td className="py-2.5 px-3 font-mono text-xs tabular-nums text-slate-600 whitespace-nowrap">
                      {formatDisplayDate(act.planFinish)}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono text-xs tabular-nums text-slate-700">
                      {act.weighting.toFixed(1)}%
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono text-xs tabular-nums text-slate-700">
                      {act.plannedToDatePct.toFixed(2)}%
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono text-xs tabular-nums text-slate-900 font-medium">
                      {act.actualToDatePct.toFixed(2)}%
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono text-xs tabular-nums font-medium text-red-700">
                      {act.variancePts.toFixed(2)}%
                    </td>
                    <td className="py-2.5 px-4 sm:px-6 text-right font-mono text-xs tabular-nums text-amber-700">
                      {act.daysOverdue > 0 ? `${act.daysOverdue}d` : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Change History / Audit Trail */}
      <AuditTrailPanel
        entries={auditEntries}
        loading={loadingAudit}
        isPreview={Boolean(pad.isPreview)}
      />
    </div>
  );
}
