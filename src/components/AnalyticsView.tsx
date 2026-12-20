import { useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  LabelList,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Search } from 'lucide-react';
import { formatDisplayDate, formatFullDate } from '../lib/dates';
import { getThemePalette, type ThemePalette } from '../lib/themes';
import type { ActivityComputed, PadAnalytics, WellPad } from '../types/wellpad';

interface AnalyticsViewProps {
  pad: WellPad;
  analytics: PadAnalytics;
  theme?: ThemePalette;
}

type StatusFilter = 'all' | ActivityComputed['status'];

const STATUS_LABELS: Record<ActivityComputed['status'], string> = {
  completed: 'Completed',
  in_progress: 'In progress',
  delayed: 'Behind plan',
  not_started: 'Scheduled',
};

const STATUS_COLORS: Record<ActivityComputed['status'], string> = {
  completed: 'text-emerald-700',
  in_progress: 'text-blue-700',
  delayed: 'text-red-700',
  not_started: 'text-slate-500',
};

export function AnalyticsView({ pad, analytics, theme }: AnalyticsViewProps) {
  const palette = theme || getThemePalette('ocean');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');

  const categoryChartData = useMemo(
    () =>
      analytics.categories.map((c) => ({
        name: `${c.categoryCode}. ${c.categoryName.split(' ').slice(0, 2).join(' ')}`,
        planned: c.plannedEarned,
        actual: c.actualEarned,
        weight: c.weight,
      })),
    [analytics.categories]
  );

  const varianceSeries = useMemo(
    () => analytics.chartSeries.filter((p) => p.isPastOrReporting && p.varianceCum !== null),
    [analytics.chartSeries]
  );

  const velocitySeries = useMemo(
    () =>
      analytics.chartSeries
        .filter((p) => p.isPastOrReporting && p.rolling7Rate !== null)
        .map((p) => ({
          label: p.shortLabel,
          date: p.date,
          rolling7: p.rolling7Rate,
          required: analytics.requiredDailyRate,
        })),
    [analytics.chartSeries, analytics.requiredDailyRate]
  );

  const filteredActivities = useMemo(() => {
    const q = search.trim().toLowerCase();
    return analytics.activities.filter((a) => {
      if (statusFilter !== 'all' && a.status !== statusFilter) return false;
      if (!q) return true;
      return (
        a.name.toLowerCase().includes(q) ||
        a.code.toLowerCase().includes(q) ||
        a.categoryName.toLowerCase().includes(q)
      );
    });
  }, [analytics.activities, search, statusFilter]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3 border-b border-slate-200 pb-4">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-slate-900">
            WBS Variance & Velocity Analytics
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Detailed earned-value breakdown for {pad.code} as of {formatFullDate(pad.reportingDate)}.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600 tabular-nums">
          <span>Completed: <strong className="font-mono text-emerald-700">{analytics.completedCount}</strong></span>
          <span>Behind: <strong className="font-mono text-red-700">{analytics.delayedCount}</strong></span>
          <span>In progress: <strong className="font-mono text-blue-700">{analytics.inProgressCount}</strong></span>
          <span>Scheduled: <strong className="font-mono text-slate-700">{analytics.notStartedCount}</strong></span>
        </div>
      </div>

      {/* Category Earned vs Planned */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6">
        <h2 className="font-display text-base font-semibold text-slate-900 mb-1">
          Category Earned Progress vs. Baseline Plan (% of Total Scope)
        </h2>
        <p className="text-xs text-slate-500 mb-4">
          Compares earned contribution against planned cumulative contribution and total category weight.
        </p>
        <div className="h-[310px] w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={categoryChartData} margin={{ top: 22, right: 16, left: -12, bottom: 20 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
              <XAxis
                dataKey="name"
                tick={{ fontSize: 10, fill: '#475569' }}
                tickLine={false}
                axisLine={{ stroke: '#cbd5e1' }}
                interval={0}
                angle={-15}
                textAnchor="end"
              />
              <YAxis
                tick={{ fontSize: 11, fill: '#64748b', fontFamily: 'JetBrains Mono' }}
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
                  `${Number(v ?? 0).toFixed(2)}%`,
                  name === 'weight' ? 'Total Weight' : name === 'planned' ? 'Planned to Date' : 'Actual Earned',
                ]}
              />
              <Bar dataKey="weight" fill="#cbd5e1" radius={[2, 2, 0, 0]} isAnimationActive={false}>
                <LabelList
                  dataKey="weight"
                  position="top"
                  formatter={(v) => `${Number(v ?? 0).toFixed(0)}%`}
                  style={{ fontSize: 9.5, fill: '#64748b', fontFamily: 'JetBrains Mono' }}
                />
              </Bar>
              <Bar dataKey="planned" fill={palette.primary} radius={[2, 2, 0, 0]} isAnimationActive={false}>
                <LabelList
                  dataKey="planned"
                  position="top"
                  formatter={(v) => `${Number(v ?? 0).toFixed(1)}%`}
                  style={{ fontSize: 9.5, fill: palette.primary, fontFamily: 'JetBrains Mono' }}
                />
              </Bar>
              <Bar dataKey="actual" fill={palette.actual} radius={[2, 2, 0, 0]} isAnimationActive={false}>
                <LabelList
                  dataKey="actual"
                  position="top"
                  formatter={(v) => `${Number(v ?? 0).toFixed(1)}%`}
                  style={{ fontSize: 9.5, fill: palette.actual, fontWeight: 600, fontFamily: 'JetBrains Mono' }}
                />
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
        <div className="flex flex-wrap items-center gap-5 text-xs text-slate-600 mt-2">
          <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 bg-slate-300 rounded-xs inline-block" /> Total Weight</span>
          <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-xs inline-block" style={{ backgroundColor: palette.primary }} /> Planned to Date</span>
          <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-xs inline-block" style={{ backgroundColor: palette.actual }} /> Actual Earned</span>
        </div>
      </section>

      {/* Two-Column Diagnostic Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6">
          <h2 className="font-display text-base font-semibold text-slate-900 mb-1">
            Cumulative Schedule Variance (SV%)
          </h2>
          <p className="text-xs text-slate-500 mb-4">
            Positive values indicate ahead of baseline; negative values indicate slippage.
          </p>
          <div className="h-[250px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={varianceSeries} margin={{ top: 20, right: 32, left: -12, bottom: 0 }}>
                <defs>
                  <linearGradient id="svFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor={palette.forecast} stopOpacity={0.22} />
                    <stop offset="95%" stopColor={palette.forecast} stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                <XAxis
                  dataKey="shortLabel"
                  tick={{ fontSize: 10, fill: '#64748b', fontFamily: 'JetBrains Mono' }}
                  tickLine={false}
                  axisLine={{ stroke: '#cbd5e1' }}
                  minTickGap={26}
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
                  formatter={(v: unknown) => [`${Number(v) >= 0 ? '+' : ''}${Number(v).toFixed(2)}%`, 'SV%']}
                />
                <ReferenceLine y={0} stroke="#475569" strokeDasharray="3 3" />
                <Area
                  type="monotone"
                  dataKey="varianceCum"
                  stroke={palette.forecast}
                  strokeWidth={2}
                  fill="url(#svFill)"
                  isAnimationActive={false}
                  label={(props) => {
                    const i = Number(props.index ?? -1);
                    const val = props.value;
                    if (val === null || val === undefined || i < 0) return null;
                    const step = Math.max(7, Math.ceil(varianceSeries.length / 6));
                    const isLast = i === varianceSeries.length - 1;
                    const show = isLast || (i % step === 0 && varianceSeries.length - 1 - i > Math.floor(step * 0.4));
                    if (!show) return null;
                    const num = Number(val);
                    return (
                      <text
                        x={Number(props.x ?? 0)}
                        y={Number(props.y ?? 0) + (num < 0 ? 13 : -7)}
                        textAnchor={isLast ? 'end' : 'middle'}
                        fill={palette.forecast}
                        fontSize={9.5}
                        fontWeight={600}
                        fontFamily="JetBrains Mono"
                      >
                        {`${num >= 0 ? '+' : ''}${num.toFixed(1)}%`}
                      </text>
                    );
                  }}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </section>

        <section className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6">
          <h2 className="font-display text-base font-semibold text-slate-900 mb-1">
            7-Day Velocity vs. Required Recovery Rate
          </h2>
          <p className="text-xs text-slate-500 mb-4">
            Compares trailing weekly daily output against the rate required to hit {formatDisplayDate(pad.endDate)}.
          </p>
          <div className="h-[250px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={velocitySeries} margin={{ top: 20, right: 56, left: -12, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                <XAxis
                  dataKey="label"
                  tick={{ fontSize: 10, fill: '#64748b', fontFamily: 'JetBrains Mono' }}
                  tickLine={false}
                  axisLine={{ stroke: '#cbd5e1' }}
                  minTickGap={26}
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
                  formatter={(v, name) => [
                    `${Number(v ?? 0).toFixed(2)}%/d`,
                    name === 'rolling7' ? '7d Actual Rate' : 'Required Rate',
                  ]}
                />
                <Line
                  type="monotone"
                  dataKey="rolling7"
                  stroke={palette.actual}
                  strokeWidth={2}
                  dot={false}
                  isAnimationActive={false}
                  label={(props) => {
                    const i = Number(props.index ?? -1);
                    const val = props.value;
                    if (val === null || val === undefined || i < 0) return null;
                    const step = Math.max(7, Math.ceil(velocitySeries.length / 6));
                    const isLast = i === velocitySeries.length - 1;
                    const show = isLast || (i % step === 0 && velocitySeries.length - 1 - i > Math.floor(step * 0.4));
                    if (!show) return null;
                    return (
                      <text
                        x={Number(props.x ?? 0) + (isLast ? 5 : 0)}
                        y={Number(props.y ?? 0) + (isLast ? 3 : -7)}
                        textAnchor={isLast ? 'start' : 'middle'}
                        fill={palette.actual}
                        fontSize={9.5}
                        fontWeight={600}
                        fontFamily="JetBrains Mono"
                      >
                        {`${Number(val).toFixed(2)}`}
                      </text>
                    );
                  }}
                />
                <Line
                  type="monotone"
                  dataKey="required"
                  stroke="#dc2626"
                  strokeWidth={1.8}
                  strokeDasharray="5 4"
                  dot={false}
                  isAnimationActive={false}
                  label={(props) => {
                    const i = Number(props.index ?? -1);
                    if (i !== velocitySeries.length - 1) return null;
                    return (
                      <text
                        x={Number(props.x ?? 0) + 5}
                        y={Number(props.y ?? 0) + 3}
                        fill="#dc2626"
                        fontSize={9.5}
                        fontWeight={600}
                        fontFamily="JetBrains Mono"
                      >
                        {`Req ${Number(props.value ?? 0).toFixed(2)}`}
                      </text>
                    );
                  }}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </section>
      </div>

      {/* Full WBS Line-Item Audit Table */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 px-5 sm:px-6 py-4 border-b border-slate-200">
          <h2 className="font-display text-base font-semibold text-slate-900">
            All WBS Activities ({filteredActivities.length})
          </h2>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Search WBS or activity..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="pl-8 pr-3 py-1.5 text-xs border border-slate-200 rounded-lg bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-600 w-52"
              />
            </div>

            <div className="inline-flex items-center p-1 bg-slate-100 rounded-lg">
              {([
                { id: 'all', label: 'All' },
                { id: 'delayed', label: 'Behind' },
                { id: 'completed', label: 'Done' },
                { id: 'not_started', label: 'Scheduled' },
              ] as { id: StatusFilter; label: string }[]).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setStatusFilter(f.id)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    statusFilter === f.id ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-left text-xs font-medium text-slate-500">
                <th className="py-2.5 px-4">WBS</th>
                <th className="py-2.5 px-3">Activity</th>
                <th className="py-2.5 px-3">Window</th>
                <th className="py-2.5 px-3 text-right">Weight</th>
                <th className="py-2.5 px-3 text-right">Plan to Date</th>
                <th className="py-2.5 px-3 text-right">Actual</th>
                <th className="py-2.5 px-3 text-right">Complete</th>
                <th className="py-2.5 px-3 text-right">Variance</th>
                <th className="py-2.5 px-4 text-left">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredActivities.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-8 text-center text-xs text-slate-500">
                    No WBS activities match your current filter.
                  </td>
                </tr>
              ) : (
                filteredActivities.map((act) => (
                  <tr key={act.id} className="hover:bg-slate-50/70 transition-colors">
                    <td className="py-2.5 px-4 font-mono text-xs text-slate-600">{act.code}</td>
                    <td className="py-2.5 px-3">
                      <div className="font-medium text-slate-900">{act.name}</div>
                      <div className="text-xs text-slate-500">{act.categoryName}</div>
                    </td>
                    <td className="py-2.5 px-3 font-mono text-xs text-slate-600 whitespace-nowrap tabular-nums">
                      {formatDisplayDate(act.planStart)} – {formatDisplayDate(act.planFinish)}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono text-xs tabular-nums text-slate-700">
                      {act.weighting.toFixed(1)}%
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono text-xs tabular-nums text-slate-700">
                      {act.plannedToDatePct.toFixed(2)}%
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono text-xs tabular-nums font-medium text-slate-900">
                      {act.actualToDatePct.toFixed(2)}%
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono text-xs tabular-nums text-slate-700">
                      {act.completionPct.toFixed(0)}%
                    </td>
                    <td
                      className={`py-2.5 px-3 text-right font-mono text-xs tabular-nums font-medium ${
                        act.variancePts >= 0 ? 'text-emerald-700' : 'text-red-700'
                      }`}
                    >
                      {act.variancePts >= 0 ? `+${act.variancePts.toFixed(2)}` : act.variancePts.toFixed(2)}%
                    </td>
                    <td className={`py-2.5 px-4 text-xs font-medium whitespace-nowrap ${STATUS_COLORS[act.status]}`}>
                      {STATUS_LABELS[act.status]}
                      {act.daysOverdue > 0 && <span className="font-mono text-slate-500 ml-1">({act.daysOverdue}d)</span>}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
