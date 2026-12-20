import { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  LabelList,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ArrowDown, ArrowUp, ArrowUpDown, Download, FileDown } from 'lucide-react';
import {
  diffDays,
  formatCurrency,
  formatDisplayDate,
  formatFullDate,
  formatShortChartDate,
  generateDateRange,
} from '../lib/dates';
import { computeEarnedValue, formatUsdCompact } from '../lib/earnedValue';
import { exportPortfolioPdfReport, exportPortfolioToCsv, type PortfolioPadItem } from '../lib/portfolioExport';
import { getThemePalette, type ThemePalette } from '../lib/themes';
import { ExportPdfModal } from './ExportPdfModal';
import { ThresholdAlertsPanel } from './ThresholdAlertsPanel';
import type { WellPadStatus } from '../types/wellpad';

interface PortfolioViewProps {
  items: PortfolioPadItem[];
  loading: boolean;
  theme?: ThemePalette;
  onSelectPad: (padId: string) => void;
  onNotify?: (message: string, tone?: 'ok' | 'error') => void;
}

type StatusFilter = 'all' | WellPadStatus;
type WeightMode = 'equal' | 'budget';
type CurveAxisMode = 'normalized' | 'calendar';
type CurveDataMode = 'actual' | 'prognose';
type SortKey = 'code' | 'actual' | 'plan' | 'variance' | 'spi' | 'velocity' | 'slip' | 'budget';

function getHeatClass(pct: number | null): string {
  if (pct === null) return 'bg-slate-50 text-slate-300';
  if (pct >= 99.5) return 'bg-emerald-100 text-emerald-900 font-semibold';
  if (pct >= 70) return 'bg-teal-50 text-teal-900 font-medium';
  if (pct >= 30) return 'bg-blue-50 text-blue-900';
  if (pct > 0) return 'bg-amber-50 text-amber-900';
  return 'bg-slate-100/70 text-slate-500';
}

export function PortfolioView({ items, loading, theme, onSelectPad, onNotify }: PortfolioViewProps) {
  const palette = theme || getThemePalette('ocean');
  const SERIES_COLORS = palette.series;
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [fieldFilter, setFieldFilter] = useState<string>('all');
  const [excludedIds, setExcludedIds] = useState<Set<string>>(new Set());
  const [weightMode, setWeightMode] = useState<WeightMode>('equal');
  const [axisMode, setAxisMode] = useState<CurveAxisMode>('normalized');
  const [curveMode, setCurveMode] = useState<CurveDataMode>('prognose');
  const [sortKey, setSortKey] = useState<SortKey>('spi');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const [pdfModalOpen, setPdfModalOpen] = useState(false);

  const fieldOptions = useMemo(() => {
    const set = new Set<string>();
    items.forEach(({ pad }) => {
      if (pad.field && pad.field.trim()) set.add(pad.field.trim());
    });
    return Array.from(set).sort();
  }, [items]);

  const filteredItems = useMemo(() => {
    return items.filter(({ pad }) => {
      if (statusFilter !== 'all' && pad.status !== statusFilter) return false;
      if (fieldFilter !== 'all' && (pad.field || '').trim() !== fieldFilter) return false;
      return true;
    });
  }, [items, statusFilter, fieldFilter]);

  const activeItems = useMemo(
    () => filteredItems.filter(({ pad }) => !excludedIds.has(pad.id)),
    [filteredItems, excludedIds]
  );

  const togglePad = (padId: string) => {
    setExcludedIds((prev) => {
      const next = new Set(prev);
      if (next.has(padId)) next.delete(padId);
      else next.add(padId);
      return next;
    });
  };

  // Portfolio aggregate KPIs
  const summary = useMemo(() => {
    const count = activeItems.length;
    if (count === 0) {
      return {
        count: 0,
        activeCount: 0,
        delayedCount: 0,
        totalBudget: 0,
        totalWells: 0,
        avgActual: 0,
        avgPlan: 0,
        variance: 0,
        spi: 0,
        avgVelocity: 0,
      };
    }

    const totalBudget = activeItems.reduce((s, x) => s + (x.pad.budgetUsd || 0), 0);
    const totalWells = activeItems.reduce((s, x) => s + (x.pad.wellCount || 0), 0);
    const useBudgetWeights = weightMode === 'budget' && totalBudget > 0;

    let actualSum = 0;
    let planSum = 0;
    let weightSum = 0;
    let velocitySum = 0;
    let activeCount = 0;
    let delayedCount = 0;

    activeItems.forEach(({ pad, analytics }) => {
      const w = useBudgetWeights ? Math.max(0, pad.budgetUsd || 0) : 1;
      actualSum += analytics.actualToDatePct * w;
      planSum += analytics.plannedToDatePct * w;
      weightSum += w;
      velocitySum += analytics.rolling14Rate;
      if (pad.status === 'active') activeCount++;
      if (analytics.variancePts < -0.5) delayedCount++;
    });

    const avgActual = weightSum > 0 ? actualSum / weightSum : 0;
    const avgPlan = weightSum > 0 ? planSum / weightSum : 0;
    const variance = avgActual - avgPlan;
    const spi = avgPlan > 0 ? avgActual / avgPlan : avgActual > 0 ? 1 : 0;

    return {
      count,
      activeCount,
      delayedCount,
      totalBudget,
      totalWells,
      avgActual: Math.round(avgActual * 100) / 100,
      avgPlan: Math.round(avgPlan * 100) / 100,
      variance: Math.round(variance * 100) / 100,
      spi: Math.round(spi * 100) / 100,
      avgVelocity: Math.round((velocitySum / count) * 100) / 100,
    };
  }, [activeItems, weightMode]);

  // Combined Multi-Pad S-Curve chart series
  const combinedCurveData = useMemo(() => {
    if (activeItems.length === 0) return [];

    if (axisMode === 'normalized') {
      const maxLen = Math.min(
        180,
        Math.max(...activeItems.map((x) => x.analytics.chartSeries.length), 1)
      );
      const rows: Record<string, string | number | null>[] = [];
      for (let i = 0; i < maxLen; i++) {
        const row: Record<string, string | number | null> = {
          label: `D${i + 1}`,
          day: i + 1,
        };
        activeItems.forEach(({ pad, analytics }) => {
          const pt = analytics.chartSeries[i];
          if (!pt) {
            row[pad.id] = null;
          } else if (curveMode === 'actual') {
            row[pad.id] = pt.actualCum;
          } else {
            row[pad.id] = pt.actualCum !== null ? pt.actualCum : pt.forecastCum;
          }
        });
        rows.push(row);
      }
      return rows;
    }

    // Calendar date aligned
    let minDate = activeItems[0].analytics.chartSeries[0]?.date || activeItems[0].pad.startDate;
    let maxDate = activeItems[0].analytics.chartSeries[activeItems[0].analytics.chartSeries.length - 1]?.date || activeItems[0].pad.endDate;

    const mapByPad = new Map<string, Map<string, { actual: number | null; combined: number | null }>>();
    activeItems.forEach(({ pad, analytics }) => {
      const m = new Map<string, { actual: number | null; combined: number | null }>();
      analytics.chartSeries.forEach((pt) => {
        if (pt.date < minDate) minDate = pt.date;
        if (pt.date > maxDate) maxDate = pt.date;
        m.set(pt.date, {
          actual: pt.actualCum,
          combined: pt.actualCum !== null ? pt.actualCum : pt.forecastCum,
        });
      });
      mapByPad.set(pad.id, m);
    });

    const allDates = generateDateRange(minDate, maxDate).slice(0, 240);
    return allDates.map((dt) => {
      const row: Record<string, string | number | null> = {
        label: formatShortChartDate(dt),
        date: dt,
      };
      activeItems.forEach(({ pad }) => {
        const pt = mapByPad.get(pad.id)?.get(dt);
        row[pad.id] = pt ? (curveMode === 'actual' ? pt.actual : pt.combined) : null;
      });
      return row;
    });
  }, [activeItems, axisMode, curveMode]);

  // Actual vs Plan grouped bar data
  const comparisonBars = useMemo(
    () =>
      activeItems.map(({ pad, analytics }, idx) => ({
        id: pad.id,
        code: pad.code,
        name: pad.name,
        planned: analytics.plannedToDatePct,
        actual: analytics.actualToDatePct,
        spi: analytics.spi,
        slipDays: analytics.activeForecast.slipDays ?? 0,
        velocity: analytics.rolling14Rate,
        color: SERIES_COLORS[idx % SERIES_COLORS.length],
      })),
    [activeItems, SERIES_COLORS]
  );

  // Track last valid data index per pad so end-of-line data labels render cleanly
  const lastValidIndexByPad = useMemo(() => {
    const map: Record<string, number> = {};
    activeItems.forEach(({ pad }) => {
      let lastIdx = -1;
      for (let i = 0; i < combinedCurveData.length; i++) {
        if (combinedCurveData[i][pad.id] !== null && combinedCurveData[i][pad.id] !== undefined) {
          lastIdx = i;
        }
      }
      map[pad.id] = lastIdx;
    });
    return map;
  }, [activeItems, combinedCurveData]);

  // Cross-Pad WBS Category Heatmap
  const categoryHeatmap = useMemo(() => {
    const catMap = new Map<string, { code: string; name: string; byPad: Record<string, number> }>();
    activeItems.forEach(({ pad, analytics }) => {
      analytics.categories.forEach((c) => {
        let entry = catMap.get(c.categoryCode);
        if (!entry) {
          entry = { code: c.categoryCode, name: c.categoryName, byPad: {} };
          catMap.set(c.categoryCode, entry);
        }
        entry.byPad[pad.id] = c.categoryProgressPct;
      });
    });
    return Array.from(catMap.values()).sort((a, b) => a.code.localeCompare(b.code, undefined, { numeric: true }));
  }, [activeItems]);

  // Executive highlights (top performer, most behind, weakest shared category)
  const highlights = useMemo(() => {
    if (activeItems.length === 0) return null;
    const bySpi = [...activeItems].sort((a, b) => b.analytics.spi - a.analytics.spi);
    const byVel = [...activeItems].sort((a, b) => b.analytics.rolling14Rate - a.analytics.rolling14Rate);

    let weakestCat: { name: string; avgPct: number } | null = null;
    for (const row of categoryHeatmap) {
      const vals = activeItems.map((x) => row.byPad[x.pad.id]).filter((v): v is number => v !== undefined);
      if (vals.length === 0) continue;
      const avg = vals.reduce((s, v) => s + v, 0) / vals.length;
      if (!weakestCat || avg < weakestCat.avgPct) {
        weakestCat = { name: `${row.code}. ${row.name}`, avgPct: Math.round(avg * 10) / 10 };
      }
    }

    return {
      leader: bySpi[0],
      mostBehind: bySpi[bySpi.length - 1],
      fastest: byVel[0],
      weakestCat,
    };
  }, [activeItems, categoryHeatmap]);

  // Portfolio Earned Value (PV / EV / AC / CV / CPI / EAC) roll-up
  const portfolioEv = useMemo(() => {
    let bac = 0;
    let pv = 0;
    let ev = 0;
    let ac = 0;
    let anyCost = false;
    const perPad = activeItems.map(({ pad, analytics, costs }) => {
      const s = computeEarnedValue(pad, analytics, costs);
      bac += s.bacUsd;
      pv += s.pvUsd;
      ev += s.evUsd;
      ac += s.acUsd;
      if (s.hasCostData) anyCost = true;
      return {
        id: pad.id,
        code: pad.code,
        pv: Math.round((s.pvUsd / 1_000_000) * 100) / 100,
        ev: Math.round((s.evUsd / 1_000_000) * 100) / 100,
        ac: Math.round((s.acUsd / 1_000_000) * 100) / 100,
        cpi: s.cpi,
        eac: s.eacUsd,
      };
    });
    const cv = ev - ac;
    const cpi = ac > 0 ? Math.round((ev / ac) * 100) / 100 : null;
    const eac = bac > 0 && cpi !== null && cpi > 0.05 ? Math.round(bac / cpi) : bac;
    return { bac, pv, ev, ac, cv, cpi, eac, anyCost, perPad };
  }, [activeItems]);

  // Cross-Pad Milestone & Rig-Ready Timeline Matrix
  const milestoneMatrix = useMemo(() => {
    const titleSet = new Map<string, number>();
    activeItems.forEach(({ milestones }) => {
      (milestones || []).forEach((m) => {
        const key = m.title.trim();
        if (!titleSet.has(key) || m.sortOrder < (titleSet.get(key) ?? 99)) {
          titleSet.set(key, m.sortOrder);
        }
      });
    });
    const gates = Array.from(titleSet.entries())
      .sort((a, b) => a[1] - b[1] || a[0].localeCompare(b[0]))
      .map(([title]) => title);
    return { gates };
  }, [activeItems]);

  // Sortable Leaderboard
  const sortedLeaderboard = useMemo(() => {
    const dir = sortDir === 'asc' ? 1 : -1;
    return [...activeItems].sort((a, b) => {
      switch (sortKey) {
        case 'code':
          return a.pad.code.localeCompare(b.pad.code) * dir;
        case 'actual':
          return (a.analytics.actualToDatePct - b.analytics.actualToDatePct) * dir;
        case 'plan':
          return (a.analytics.plannedToDatePct - b.analytics.plannedToDatePct) * dir;
        case 'variance':
          return (a.analytics.variancePts - b.analytics.variancePts) * dir;
        case 'spi':
          return (a.analytics.spi - b.analytics.spi) * dir;
        case 'velocity':
          return (a.analytics.rolling14Rate - b.analytics.rolling14Rate) * dir;
        case 'slip':
          return ((a.analytics.activeForecast.slipDays ?? 0) - (b.analytics.activeForecast.slipDays ?? 0)) * dir;
        case 'budget':
          return ((a.pad.budgetUsd || 0) - (b.pad.budgetUsd || 0)) * dir;
      }
    });
  }, [activeItems, sortKey, sortDir]);

  const handleSort = (key: SortKey) => {
    if (sortKey === key) setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    else {
      setSortKey(key);
      setSortDir(key === 'code' || key === 'slip' ? 'asc' : 'desc');
    }
  };

  const renderSortIcon = (key: SortKey) => {
    if (sortKey !== key) return <ArrowUpDown className="w-3 h-3 text-slate-300" />;
    return sortDir === 'asc' ? <ArrowUp className="w-3 h-3 text-slate-700" /> : <ArrowDown className="w-3 h-3 text-slate-700" />;
  };

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col lg:flex-row lg:items-end lg:justify-between gap-4 border-b border-slate-200 pb-4">
        <div>
          <div className="text-xs text-slate-500 mb-1">
            Combined Multi-Pad Analytics · {summary.count} of {items.length} well {items.length === 1 ? 'pad' : 'pads'} shown
          </div>
          <h1 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-slate-900">
            Portfolio Performance Comparison
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center p-1 bg-slate-100 rounded-lg">
            <button
              type="button"
              onClick={() => setWeightMode('equal')}
              className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                weightMode === 'equal' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Equal Weight
            </button>
            <button
              type="button"
              onClick={() => setWeightMode('budget')}
              className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                weightMode === 'budget' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Budget Weighted
            </button>
          </div>

          <button
            type="button"
            disabled={activeItems.length === 0}
            onClick={() => {
              exportPortfolioToCsv(activeItems);
              onNotify?.('Exported portfolio comparison CSV.');
            }}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            CSV
          </button>

          <button
            type="button"
            disabled={items.length === 0}
            onClick={() => setPdfModalOpen(true)}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium theme-btn-primary rounded-lg disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
          >
            <FileDown className="w-3.5 h-3.5" />
            Portfolio PDF
          </button>
        </div>
      </div>

      {/* Filters & Pad Toggle Strip */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center p-1 bg-slate-100 rounded-lg">
            {([
              { id: 'all', label: 'All' },
              { id: 'active', label: 'Active' },
              { id: 'planning', label: 'Planning' },
              { id: 'on_hold', label: 'On Hold' },
              { id: 'completed', label: 'Completed' },
            ] as { id: StatusFilter; label: string }[]).map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => setStatusFilter(s.id)}
                className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  statusFilter === s.id ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {s.label}
              </button>
            ))}
          </div>

          {fieldOptions.length > 0 && (
            <select
              value={fieldFilter}
              onChange={(e) => setFieldFilter(e.target.value)}
              className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
            >
              <option value="all">All fields ({fieldOptions.length})</option>
              {fieldOptions.map((f) => (
                <option key={f} value={f}>
                  {f}
                </option>
              ))}
            </select>
          )}
        </div>

        {/* Interactive pad inclusion toggle buttons */}
        {filteredItems.length > 1 && (
          <div className="flex flex-wrap items-center gap-1.5">
            {filteredItems.map(({ pad }, idx) => {
              const included = !excludedIds.has(pad.id);
              const color = SERIES_COLORS[idx % SERIES_COLORS.length];
              return (
                <button
                  key={pad.id}
                  type="button"
                  onClick={() => togglePad(pad.id)}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-mono rounded-md border transition-colors whitespace-nowrap shrink-0 ${
                    included
                      ? 'bg-white border-slate-300 text-slate-900'
                      : 'bg-slate-100 border-slate-200 text-slate-400 line-through'
                  }`}
                >
                  <span
                    className="inline-block w-2 h-2 rounded-full"
                    style={{ backgroundColor: included ? color : '#cbd5e1' }}
                  />
                  {pad.code}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {loading && (
        <div className="px-4 py-2.5 bg-blue-50 border border-blue-200 rounded-lg text-xs text-blue-900">
          Loading WBS activity matrices for all well pads…
        </div>
      )}

      {/* Configurable Threshold Alerts Summary */}
      {items.length > 0 && (
        <ThresholdAlertsPanel items={filteredItems} onSelectPad={onSelectPad} />
      )}

      {/* Portfolio KPI Summary Row */}
      <section className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 bg-white border border-slate-200 rounded-xl divide-y md:divide-y-0 md:divide-x divide-slate-200">
        <div className="p-5">
          <div className="text-xs font-medium text-slate-500 mb-1.5">Pads Active</div>
          <div className="font-mono text-2xl font-semibold tabular-nums text-slate-900">
            {summary.activeCount}
            <span className="text-sm font-normal text-slate-400"> / {summary.count}</span>
          </div>
          <div className="text-xs text-slate-500 mt-1 tabular-nums">{summary.delayedCount} behind baseline</div>
        </div>

        <div className="p-5">
          <div className="text-xs font-medium text-slate-500 mb-1.5">Portfolio Earned</div>
          <div className="font-mono text-2xl font-semibold tabular-nums text-slate-900">
            {summary.avgActual.toFixed(1)}%
          </div>
          <div className="text-xs text-slate-500 mt-1">
            {weightMode === 'budget' ? 'Budget-weighted avg' : 'Equal-weighted avg'}
          </div>
        </div>

        <div className="p-5">
          <div className="text-xs font-medium text-slate-500 mb-1.5">Portfolio Plan</div>
          <div className="font-mono text-2xl font-semibold tabular-nums text-slate-900">
            {summary.avgPlan.toFixed(1)}%
          </div>
          <div className="text-xs text-slate-500 mt-1">Combined cut-off target</div>
        </div>

        <div className="p-5">
          <div className="text-xs font-medium text-slate-500 mb-1.5">Net Variance</div>
          <div
            className={`font-mono text-2xl font-semibold tabular-nums ${
              summary.variance >= 0 ? 'text-emerald-700' : summary.variance > -10 ? 'text-amber-700' : 'text-red-700'
            }`}
          >
            {summary.variance >= 0 ? `+${summary.variance.toFixed(1)}` : summary.variance.toFixed(1)}%
          </div>
          <div className="text-xs text-slate-500 mt-1">Earned minus plan</div>
        </div>

        <div className="p-5">
          <div className="text-xs font-medium text-slate-500 mb-1.5">Portfolio SPI</div>
          <div
            className={`font-mono text-2xl font-semibold tabular-nums ${
              summary.spi >= 1 ? 'text-emerald-700' : summary.spi >= 0.9 ? 'text-amber-700' : 'text-red-700'
            }`}
          >
            {summary.spi.toFixed(2)}
          </div>
          <div className="text-xs text-slate-500 mt-1 tabular-nums">Avg velocity: {summary.avgVelocity.toFixed(2)}%/d</div>
        </div>

        <div className="p-5">
          <div className="text-xs font-medium text-slate-500 mb-1.5">Combined Budget</div>
          <div className="font-mono text-2xl font-semibold tabular-nums text-slate-900">
            {formatCurrency(summary.totalBudget)}
          </div>
          <div className="text-xs text-slate-500 mt-1 tabular-nums">
            {summary.totalWells} planned {summary.totalWells === 1 ? 'well' : 'wells'}
          </div>
        </div>
      </section>

      {/* Executive Highlights Row */}
      {highlights && activeItems.length > 0 && (
        <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          <button
            type="button"
            onClick={() => onSelectPad(highlights.leader.pad.id)}
            className="text-left bg-white border border-slate-200 rounded-xl p-4 hover:border-teal-300 transition-colors"
          >
            <div className="text-xs text-slate-500 mb-1">Top SPI Performer</div>
            <div className="flex items-baseline justify-between gap-2">
              <span className="font-mono text-base font-semibold text-slate-900 truncate">{highlights.leader.pad.code}</span>
              <span className="font-mono text-sm font-semibold tabular-nums text-teal-700">
                SPI {highlights.leader.analytics.spi.toFixed(2)}
              </span>
            </div>
            <div className="text-xs text-slate-500 truncate mt-0.5">{highlights.leader.pad.name}</div>
          </button>

          <button
            type="button"
            onClick={() => onSelectPad(highlights.mostBehind.pad.id)}
            className="text-left bg-white border border-slate-200 rounded-xl p-4 hover:border-red-300 transition-colors"
          >
            <div className="text-xs text-slate-500 mb-1">Needs Most Attention</div>
            <div className="flex items-baseline justify-between gap-2">
              <span className="font-mono text-base font-semibold text-slate-900 truncate">{highlights.mostBehind.pad.code}</span>
              <span className="font-mono text-sm font-semibold tabular-nums text-red-700">
                {highlights.mostBehind.analytics.variancePts.toFixed(1)}%
              </span>
            </div>
            <div className="text-xs text-slate-500 truncate mt-0.5">{highlights.mostBehind.pad.name}</div>
          </button>

          <button
            type="button"
            onClick={() => onSelectPad(highlights.fastest.pad.id)}
            className="text-left bg-white border border-slate-200 rounded-xl p-4 hover:border-blue-300 transition-colors"
          >
            <div className="text-xs text-slate-500 mb-1">Fastest 14d Run Rate</div>
            <div className="flex items-baseline justify-between gap-2">
              <span className="font-mono text-base font-semibold text-slate-900 truncate">{highlights.fastest.pad.code}</span>
              <span className="font-mono text-sm font-semibold tabular-nums text-blue-700">
                {highlights.fastest.analytics.rolling14Rate.toFixed(2)}%/d
              </span>
            </div>
            <div className="text-xs text-slate-500 truncate mt-0.5">{highlights.fastest.pad.name}</div>
          </button>

          <div className="bg-white border border-slate-200 rounded-xl p-4">
            <div className="text-xs text-slate-500 mb-1">Slowest Shared Category</div>
            {highlights.weakestCat ? (
              <>
                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-sm font-semibold text-slate-900 truncate">{highlights.weakestCat.name}</span>
                  <span className="font-mono text-sm font-semibold tabular-nums text-amber-700 shrink-0">
                    {highlights.weakestCat.avgPct.toFixed(1)}%
                  </span>
                </div>
                <div className="text-xs text-slate-500 mt-0.5">Average across compared pads</div>
              </>
            ) : (
              <div className="text-sm text-slate-400">—</div>
            )}
          </div>
        </section>
      )}

      {activeItems.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-12 text-center text-sm text-slate-500">
          No well pads match your current filter selection.
        </div>
      ) : (
        <>
          {/* Combined Multi-Pad S-Curve Comparison */}
          <section className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6">
            <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 mb-4">
              <div>
                <h2 className="font-display text-lg font-semibold text-slate-900">
                  Combined Multi-Pad S-Curve Overlay
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Overlay cumulative progress curves across well pads by normalized project day or calendar date.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="inline-flex items-center p-1 bg-slate-100 rounded-lg">
                  <button
                    type="button"
                    onClick={() => setAxisMode('normalized')}
                    className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                      axisMode === 'normalized' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Day 1 → N
                  </button>
                  <button
                    type="button"
                    onClick={() => setAxisMode('calendar')}
                    className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                      axisMode === 'calendar' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Calendar Dates
                  </button>
                </div>

                <div className="inline-flex items-center p-1 bg-slate-100 rounded-lg">
                  <button
                    type="button"
                    onClick={() => setCurveMode('actual')}
                    className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                      curveMode === 'actual' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Actuals Only
                  </button>
                  <button
                    type="button"
                    onClick={() => setCurveMode('prognose')}
                    className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                      curveMode === 'prognose' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    With Prognose
                  </button>
                </div>
              </div>
            </div>

            <div className="h-[360px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={combinedCurveData} margin={{ top: 20, right: 86, left: 0, bottom: 8 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                  <XAxis
                    dataKey="label"
                    tick={{ fontSize: 11, fill: '#64748b', fontFamily: 'JetBrains Mono' }}
                    tickLine={false}
                    axisLine={{ stroke: '#cbd5e1' }}
                    minTickGap={26}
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
                    labelStyle={{ color: '#94a3b8', marginBottom: '4px' }}
                    formatter={(value, name) => {
                      if (value === null || value === undefined) return ['—', String(name ?? '')];
                      const pad = activeItems.find((x) => x.pad.id === name)?.pad;
                      return [`${Number(value).toFixed(2)}%`, pad ? pad.code : String(name ?? '')];
                    }}
                  />
                  {activeItems.map(({ pad }, idx) => {
                    const color = SERIES_COLORS[idx % SERIES_COLORS.length];
                    const lastIdx = lastValidIndexByPad[pad.id] ?? -1;
                    const step = Math.max(10, Math.ceil(combinedCurveData.length / 5));
                    return (
                      <Line
                        key={pad.id}
                        type="monotone"
                        dataKey={pad.id}
                        name={pad.code}
                        stroke={color}
                        strokeWidth={2.2}
                        dot={false}
                        connectNulls={false}
                        isAnimationActive={false}
                        label={(props) => {
                          const i = Number(props.index ?? -1);
                          const val = props.value;
                          if (val === null || val === undefined || i < 0) return null;
                          const isEnd = i === lastIdx;
                          const isMilestone = i > 0 && i % step === 0 && lastIdx - i > Math.max(3, Math.floor(step * 0.45));
                          if (!isEnd && !isMilestone) return null;
                          const px = Number(props.x ?? 0);
                          const py = Number(props.y ?? 0);
                          const pct = Number(val).toFixed(0);
                          if (isEnd) {
                            return (
                              <text
                                x={px + 6}
                                y={py + 3}
                                fill={color}
                                fontSize={10}
                                fontWeight={600}
                                fontFamily="JetBrains Mono"
                              >
                                {`${pad.code} ${Number(val).toFixed(1)}%`}
                              </text>
                            );
                          }
                          const yOffset = idx % 2 === 0 ? -8 : 13;
                          return (
                            <text
                              x={px}
                              y={py + yOffset}
                              textAnchor="middle"
                              fill={color}
                              fontSize={9.5}
                              fontWeight={500}
                              fontFamily="JetBrains Mono"
                            >
                              {`${pct}%`}
                            </text>
                          );
                        }}
                      />
                    );
                  })}
                </LineChart>
              </ResponsiveContainer>
            </div>
          </section>

          {/* Two-Column Balanced Comparison Charts */}
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
            <section className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6">
              <h2 className="font-display text-base font-semibold text-slate-900 mb-1">
                Actual Earned vs. Baseline Plan
              </h2>
              <p className="text-xs text-slate-500 mb-4">
                Side-by-side cumulative progress at each well pad&apos;s reporting cut-off date.
              </p>
              <div className="h-[280px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={comparisonBars} margin={{ top: 24, right: 12, left: -10, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                    <XAxis
                      dataKey="code"
                      tick={{ fontSize: 11, fill: '#475569', fontFamily: 'JetBrains Mono' }}
                      tickLine={false}
                      axisLine={{ stroke: '#cbd5e1' }}
                    />
                    <YAxis
                      domain={[0, 108]}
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
                      formatter={(v, name) => [`${Number(v ?? 0).toFixed(1)}%`, name === 'planned' ? 'Planned' : 'Actual']}
                    />
                    <Bar dataKey="planned" fill={palette.planLight} radius={[3, 3, 0, 0]} isAnimationActive={false}>
                      <LabelList
                        dataKey="planned"
                        position="top"
                        formatter={(v) => `${Number(v ?? 0).toFixed(1)}%`}
                        style={{ fontSize: 10, fill: '#475569', fontFamily: 'JetBrains Mono' }}
                      />
                    </Bar>
                    <Bar dataKey="actual" fill={palette.actual} radius={[3, 3, 0, 0]} isAnimationActive={false}>
                      <LabelList
                        dataKey="actual"
                        position="top"
                        formatter={(v) => `${Number(v ?? 0).toFixed(1)}%`}
                        style={{ fontSize: 10, fill: '#0f172a', fontWeight: 600, fontFamily: 'JetBrains Mono' }}
                      />
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
              <div className="flex items-center gap-4 text-xs text-slate-500 mt-3 pt-3 border-t border-slate-100">
                <span className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-xs inline-block" style={{ backgroundColor: palette.planLight }} />
                  Baseline Plan
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-xs inline-block" style={{ backgroundColor: palette.actual }} />
                  Actual Earned
                </span>
              </div>
            </section>

            <section className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6">
              <h2 className="font-display text-base font-semibold text-slate-900 mb-1">
                Forecast Schedule Slip vs. Plan Finish (Days)
              </h2>
              <p className="text-xs text-slate-500 mb-4">
                Positive values indicate predicted days behind baseline; negative values are ahead of plan.
              </p>
              <div className="h-[280px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={comparisonBars} margin={{ top: 24, right: 12, left: -10, bottom: 18 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                    <XAxis
                      dataKey="code"
                      tick={{ fontSize: 11, fill: '#475569', fontFamily: 'JetBrains Mono' }}
                      tickLine={false}
                      axisLine={{ stroke: '#cbd5e1' }}
                    />
                    <YAxis
                      tick={{ fontSize: 11, fill: '#64748b', fontFamily: 'JetBrains Mono' }}
                      tickLine={false}
                      axisLine={false}
                      tickFormatter={(v) => `${v}d`}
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
                      formatter={(v) => {
                        const n = Number(v ?? 0);
                        return [n > 0 ? `+${n}d behind` : n < 0 ? `${n}d ahead` : 'On track', 'Forecast Slip'];
                      }}
                    />
                    <ReferenceLine y={0} stroke="#475569" strokeDasharray="3 3" />
                    <Bar dataKey="slipDays" radius={[3, 3, 0, 0]} isAnimationActive={false}>
                      {comparisonBars.map((entry) => (
                        <Cell
                          key={entry.id}
                          fill={entry.slipDays <= 0 ? palette.actual : entry.slipDays <= 7 ? palette.forecast : '#dc2626'}
                        />
                      ))}
                      <LabelList
                        dataKey="slipDays"
                        content={(props) => {
                          const val = Number(props.value ?? 0);
                          const x = Number(props.x ?? 0);
                          const w = Number(props.width ?? 0);
                          const y = Number(props.y ?? 0);
                          const h = Number(props.height ?? 0);
                          const cx = x + w / 2;
                          const isNeg = val < 0;
                          const ly = isNeg ? y + Math.abs(h) + 13 : y - 6;
                          const color = val <= 0 ? palette.actual : val <= 7 ? palette.forecast : '#dc2626';
                          const text = val > 0 ? `+${val}d` : `${val}d`;
                          return (
                            <text
                              x={cx}
                              y={ly}
                              textAnchor="middle"
                              fill={color}
                              fontSize={10.5}
                              fontWeight={600}
                              fontFamily="JetBrains Mono"
                            >
                              {text}
                            </text>
                          );
                        }}
                      />
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </section>
          </div>

          {/* Portfolio Cost & Earned Value Comparison (PV / EV / AC) */}
          {portfolioEv.bac > 0 && (
            <section className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6">
              <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3 mb-4">
                <div>
                  <h2 className="font-display text-base font-semibold text-slate-900">
                    Portfolio Cost &amp; Earned Value (PV / EV / AC)
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Budget baseline vs. earned value vs. actual spend ($M USD) across compared pads.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-xs font-mono tabular-nums">
                  <span className="text-slate-600">PV <strong className="text-slate-900">{formatUsdCompact(portfolioEv.pv)}</strong></span>
                  <span className="text-slate-600">EV <strong className="text-slate-900">{formatUsdCompact(portfolioEv.ev)}</strong></span>
                  <span className="text-slate-600">AC <strong className="text-slate-900">{portfolioEv.anyCost ? formatUsdCompact(portfolioEv.ac) : '—'}</strong></span>
                  <span className={portfolioEv.cpi === null ? 'text-slate-500' : portfolioEv.cpi >= 1 ? 'text-emerald-700' : portfolioEv.cpi >= 0.9 ? 'text-amber-700' : 'text-red-700'}>
                    CPI <strong>{portfolioEv.cpi !== null ? portfolioEv.cpi.toFixed(2) : '—'}</strong>
                  </span>
                  <span className="text-slate-600">
                    EAC <strong className="text-slate-900">{formatUsdCompact(portfolioEv.eac)}</strong>
                  </span>
                </div>
              </div>
              <div className="h-[250px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={portfolioEv.perPad} margin={{ top: 22, right: 12, left: -4, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                    <XAxis
                      dataKey="code"
                      tick={{ fontSize: 11, fill: '#475569', fontFamily: 'JetBrains Mono' }}
                      tickLine={false}
                      axisLine={{ stroke: '#cbd5e1' }}
                    />
                    <YAxis
                      tick={{ fontSize: 11, fill: '#64748b', fontFamily: 'JetBrains Mono' }}
                      tickLine={false}
                      axisLine={false}
                      tickFormatter={(v) => `$${Number(v ?? 0).toFixed(1)}M`}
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
                        `$${Number(v ?? 0).toFixed(2)}M`,
                        name === 'pv' ? 'PV (Planned)' : name === 'ev' ? 'EV (Earned)' : 'AC (Actual)',
                      ]}
                    />
                    <Bar dataKey="pv" fill={palette.planLight} radius={[3, 3, 0, 0]} isAnimationActive={false}>
                      <LabelList dataKey="pv" position="top" formatter={(v) => `$${Number(v ?? 0).toFixed(1)}`} style={{ fontSize: 9.5, fill: '#475569', fontFamily: 'JetBrains Mono' }} />
                    </Bar>
                    <Bar dataKey="ev" fill={palette.actual} radius={[3, 3, 0, 0]} isAnimationActive={false}>
                      <LabelList dataKey="ev" position="top" formatter={(v) => `$${Number(v ?? 0).toFixed(1)}`} style={{ fontSize: 9.5, fill: '#0f172a', fontWeight: 600, fontFamily: 'JetBrains Mono' }} />
                    </Bar>
                    <Bar dataKey="ac" fill="#e11d48" radius={[3, 3, 0, 0]} isAnimationActive={false}>
                      <LabelList
                        dataKey="ac"
                        position="top"
                        formatter={(v) => (Number(v ?? 0) > 0 ? `$${Number(v ?? 0).toFixed(1)}` : '')}
                        style={{ fontSize: 9.5, fill: '#be123c', fontWeight: 600, fontFamily: 'JetBrains Mono' }}
                      />
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
              <div className="flex flex-wrap items-center gap-4 text-xs text-slate-500 mt-3 pt-3 border-t border-slate-100">
                <span className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-xs inline-block" style={{ backgroundColor: palette.planLight }} /> Planned Value (PV)
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-xs inline-block" style={{ backgroundColor: palette.actual }} /> Earned Value (EV)
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-xs inline-block bg-rose-600" /> Actual Cost (AC)
                </span>
              </div>
            </section>
          )}

          {/* Cross-Pad Milestone & Rig-Ready Timeline Matrix */}
          {milestoneMatrix.gates.length > 0 && (
            <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-5 sm:px-6 py-4 border-b border-slate-200">
                <h2 className="font-display text-base font-semibold text-slate-900">
                  Portfolio Milestone &amp; Rig-Ready Timeline
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Key gate target/actual dates and days remaining or slip across all compared well pads.
                </p>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-xs tabular-nums">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-left font-medium text-slate-500">
                      <th className="py-2.5 px-4 sm:px-6 min-w-[180px]">Well Pad</th>
                      {milestoneMatrix.gates.map((g) => (
                        <th key={g} className="py-2.5 px-3 text-center whitespace-nowrap text-slate-700 min-w-[116px]">
                          {g}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {activeItems.map(({ pad, milestones }) => {
                      const byTitle = new Map((milestones || []).map((m) => [m.title.trim(), m]));
                      return (
                        <tr
                          key={pad.id}
                          onClick={() => onSelectPad(pad.id)}
                          className="hover:bg-blue-50/40 cursor-pointer"
                        >
                          <td className="py-2.5 px-4 sm:px-6 font-mono font-semibold text-slate-900 whitespace-nowrap">
                            {pad.code}
                            <span className="block font-sans text-[11px] font-normal text-slate-500 truncate max-w-[160px]">
                              {pad.name}
                            </span>
                          </td>
                          {milestoneMatrix.gates.map((g) => {
                            const m = byTitle.get(g);
                            if (!m) {
                              return <td key={g} className="py-2.5 px-3 text-center text-slate-300">—</td>;
                            }
                            const dateStr = m.actualDate || m.forecastDate || m.targetDate;
                            let delta = '';
                            let tone = 'text-slate-600';
                            if (m.actualDate) {
                              const d = diffDays(m.targetDate, m.actualDate);
                              delta = d === 0 ? 'Done' : d > 0 ? `+${d}d late` : `${d}d early`;
                              tone = d > 0 ? 'text-red-700' : 'text-emerald-700';
                            } else if (m.forecastDate) {
                              const d = diffDays(m.targetDate, m.forecastDate);
                              delta = d === 0 ? 'On plan' : d > 0 ? `+${d}d slip` : `${d}d ahead`;
                              tone = d > 0 ? 'text-amber-700' : 'text-emerald-700';
                            } else {
                              const rem = diffDays(pad.reportingDate, m.targetDate);
                              delta = rem < 0 ? `${Math.abs(rem)}d overdue` : `${rem}d left`;
                              tone = rem < 0 ? 'text-red-700' : 'text-slate-500';
                            }
                            return (
                              <td key={g} className="py-2.5 px-3 text-center whitespace-nowrap">
                                <div className="font-mono text-slate-900 font-medium">{formatDisplayDate(dateStr)}</div>
                                <div className={`font-mono text-[10px] font-semibold ${tone}`}>{delta}</div>
                              </td>
                            );
                          })}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          {/* Cross-Pad WBS Category Completion Heatmap */}
          {categoryHeatmap.length > 0 && (
            <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-5 sm:px-6 py-4 border-b border-slate-200">
                <h2 className="font-display text-base font-semibold text-slate-900">
                  Cross-Pad WBS Category Heatmap
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Completion percentage by construction phase across every compared well pad.
                </p>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-xs tabular-nums">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-left font-medium text-slate-500">
                      <th className="py-2.5 px-4 sm:px-6 min-w-[220px]">WBS Category</th>
                      {activeItems.map(({ pad }) => (
                        <th key={pad.id} className="py-2.5 px-3 text-center font-mono text-slate-700 min-w-[84px]">
                          {pad.code}
                        </th>
                      ))}
                      <th className="py-2.5 px-4 text-right font-semibold text-slate-700 min-w-[84px]">Avg</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {categoryHeatmap.map((row) => {
                      const vals = activeItems.map((x) => row.byPad[x.pad.id]).filter((v): v is number => v !== undefined);
                      const avg = vals.length > 0 ? vals.reduce((s, v) => s + v, 0) / vals.length : null;
                      return (
                        <tr key={row.code}>
                          <td className="py-2.5 px-4 sm:px-6 font-medium text-slate-800">
                            <span className="font-mono text-slate-400 mr-1.5">{row.code}.</span>
                            {row.name}
                          </td>
                          {activeItems.map(({ pad }) => {
                            const val = row.byPad[pad.id] ?? null;
                            return (
                              <td
                                key={pad.id}
                                className={`py-2.5 px-3 text-center font-mono border-l border-white ${getHeatClass(val)}`}
                              >
                                {val !== null ? `${val.toFixed(1)}%` : '—'}
                              </td>
                            );
                          })}
                          <td className="py-2.5 px-4 text-right font-mono font-semibold text-slate-900 bg-slate-50/70">
                            {avg !== null ? `${avg.toFixed(1)}%` : '—'}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          {/* Sortable Pad Performance Leaderboard */}
          <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 sm:px-6 py-4 border-b border-slate-200">
              <h2 className="font-display text-base font-semibold text-slate-900">
                Well Pad Leaderboard
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Click any column header to sort, or click a row to open that well pad&apos;s detailed dashboard.
              </p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-left text-xs font-medium text-slate-500">
                    <th className="py-2.5 px-4 sm:px-6">
                      <button type="button" onClick={() => handleSort('code')} className="inline-flex items-center gap-1 hover:text-slate-900">
                        Pad {renderSortIcon('code')}
                      </button>
                    </th>
                    <th className="py-2.5 px-3">Field / Rig</th>
                    <th className="py-2.5 px-3">Cut-off</th>
                    <th className="py-2.5 px-3 text-right">
                      <button type="button" onClick={() => handleSort('actual')} className="inline-flex items-center gap-1 hover:text-slate-900">
                        Earned {renderSortIcon('actual')}
                      </button>
                    </th>
                    <th className="py-2.5 px-3 text-right">
                      <button type="button" onClick={() => handleSort('plan')} className="inline-flex items-center gap-1 hover:text-slate-900">
                        Plan {renderSortIcon('plan')}
                      </button>
                    </th>
                    <th className="py-2.5 px-3 text-right">
                      <button type="button" onClick={() => handleSort('variance')} className="inline-flex items-center gap-1 hover:text-slate-900">
                        Var {renderSortIcon('variance')}
                      </button>
                    </th>
                    <th className="py-2.5 px-3 text-right">
                      <button type="button" onClick={() => handleSort('spi')} className="inline-flex items-center gap-1 hover:text-slate-900">
                        SPI {renderSortIcon('spi')}
                      </button>
                    </th>
                    <th className="py-2.5 px-3 text-right">
                      <button type="button" onClick={() => handleSort('velocity')} className="inline-flex items-center gap-1 hover:text-slate-900">
                        14d Rate {renderSortIcon('velocity')}
                      </button>
                    </th>
                    <th className="py-2.5 px-3 text-right">
                      <button type="button" onClick={() => handleSort('slip')} className="inline-flex items-center gap-1 hover:text-slate-900">
                        Prognose {renderSortIcon('slip')}
                      </button>
                    </th>
                    <th className="py-2.5 px-4 sm:px-6 text-right">
                      <button type="button" onClick={() => handleSort('budget')} className="inline-flex items-center gap-1 hover:text-slate-900">
                        Budget {renderSortIcon('budget')}
                      </button>
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {sortedLeaderboard.map(({ pad, analytics }) => {
                    const slip = analytics.activeForecast.slipDays;
                    return (
                      <tr
                        key={pad.id}
                        onClick={() => onSelectPad(pad.id)}
                        className="hover:bg-blue-50/50 cursor-pointer transition-colors"
                      >
                        <td className="py-3 px-4 sm:px-6">
                          <div className="font-mono text-xs font-semibold text-slate-900">{pad.code}</div>
                          <div className="text-xs text-slate-500 truncate max-w-[180px]">{pad.name}</div>
                        </td>
                        <td className="py-3 px-3 text-xs text-slate-600">
                          <div className="truncate max-w-[150px]">{pad.field || '—'}</div>
                          <div className="text-slate-400 truncate max-w-[150px]">{pad.rigName || '—'}</div>
                        </td>
                        <td className="py-3 px-3 font-mono text-xs text-slate-600 whitespace-nowrap tabular-nums">
                          {formatFullDate(pad.reportingDate)}
                        </td>
                        <td className="py-3 px-3 text-right font-mono text-xs font-semibold tabular-nums text-slate-900">
                          {analytics.actualToDatePct.toFixed(1)}%
                        </td>
                        <td className="py-3 px-3 text-right font-mono text-xs tabular-nums text-slate-600">
                          {analytics.plannedToDatePct.toFixed(1)}%
                        </td>
                        <td
                          className={`py-3 px-3 text-right font-mono text-xs font-medium tabular-nums ${
                            analytics.variancePts >= 0 ? 'text-emerald-700' : 'text-red-700'
                          }`}
                        >
                          {analytics.variancePts >= 0 ? `+${analytics.variancePts.toFixed(1)}` : analytics.variancePts.toFixed(1)}%
                        </td>
                        <td
                          className={`py-3 px-3 text-right font-mono text-xs font-semibold tabular-nums ${
                            analytics.spi >= 1 ? 'text-emerald-700' : analytics.spi >= 0.9 ? 'text-amber-700' : 'text-red-700'
                          }`}
                        >
                          {analytics.spi.toFixed(2)}
                        </td>
                        <td className="py-3 px-3 text-right font-mono text-xs tabular-nums text-slate-700">
                          {analytics.rolling14Rate.toFixed(2)}%/d
                        </td>
                        <td className="py-3 px-3 text-right font-mono text-xs tabular-nums whitespace-nowrap">
                          <div className="text-slate-900">
                            {analytics.activeForecast.predictedFinishDate
                              ? formatDisplayDate(analytics.activeForecast.predictedFinishDate)
                              : '—'}
                          </div>
                          <div className={`text-[11px] ${slip !== null && slip <= 0 ? 'text-emerald-700' : 'text-amber-700'}`}>
                            {slip === null ? '—' : slip > 0 ? `+${slip}d` : `${slip}d`}
                          </div>
                        </td>
                        <td className="py-3 px-4 sm:px-6 text-right font-mono text-xs tabular-nums text-slate-700">
                          {formatCurrency(pad.budgetUsd)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}

      <ExportPdfModal
        mode="portfolio"
        open={pdfModalOpen}
        allItems={items}
        defaultSelectedIds={activeItems.map((x) => x.pad.id)}
        defaultWeightMode={weightMode}
        onClose={() => setPdfModalOpen(false)}
        onExport={(selectedIds, wm, opts) => {
          const selectedSet = new Set(selectedIds);
          const chosen = items.filter((x) => selectedSet.has(x.pad.id));
          if (chosen.length === 0) return;

          const totalBudget = chosen.reduce((s, x) => s + (x.pad.budgetUsd || 0), 0);
          const totalWells = chosen.reduce((s, x) => s + (x.pad.wellCount || 0), 0);
          const useBudgetWeights = wm === 'budget' && totalBudget > 0;

          let actualSum = 0;
          let planSum = 0;
          let weightSum = 0;
          chosen.forEach(({ pad, analytics }) => {
            const w = useBudgetWeights ? Math.max(0, pad.budgetUsd || 0) : 1;
            actualSum += analytics.actualToDatePct * w;
            planSum += analytics.plannedToDatePct * w;
            weightSum += w;
          });

          const avgActual = weightSum > 0 ? actualSum / weightSum : 0;
          const avgPlan = weightSum > 0 ? planSum / weightSum : 0;
          const variance = avgActual - avgPlan;
          const spi = avgPlan > 0 ? avgActual / avgPlan : avgActual > 0 ? 1 : 0;

          exportPortfolioPdfReport(
            chosen,
            {
              weightedLabel: wm === 'budget' ? 'Budget Weighted' : 'Equal Weight',
              avgActual: Math.round(avgActual * 100) / 100,
              avgPlan: Math.round(avgPlan * 100) / 100,
              variance: Math.round(variance * 100) / 100,
              spi: Math.round(spi * 100) / 100,
              totalBudget,
              totalWells,
            },
            opts
          );
          onNotify?.(`Exported PDF for ${chosen.length} well pad${chosen.length === 1 ? '' : 's'}.`);
        }}
      />
    </div>
  );
}
