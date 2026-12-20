import { useEffect, useState } from 'react';
import { FileDown, X } from 'lucide-react';
import type { SinglePadPdfOptions } from '../lib/pdfReport';
import type { PortfolioPadItem, PortfolioPdfOptions } from '../lib/portfolioExport';

interface SinglePadModalProps {
  mode: 'pad';
  open: boolean;
  padCode: string;
  padName: string;
  hasNotes: boolean;
  hasLogs?: boolean;
  hasMilestones?: boolean;
  onClose: () => void;
  onExport: (options: SinglePadPdfOptions) => void;
}

interface PortfolioModalProps {
  mode: 'portfolio';
  open: boolean;
  allItems: PortfolioPadItem[];
  defaultSelectedIds: string[];
  defaultWeightMode: 'equal' | 'budget';
  onClose: () => void;
  onExport: (selectedIds: string[], weightMode: 'equal' | 'budget', options: PortfolioPdfOptions) => void;
}

type ExportPdfModalProps = SinglePadModalProps | PortfolioModalProps;

const SINGLE_SECTIONS: { key: keyof Omit<SinglePadPdfOptions, 'customSubtitle'>; label: string; desc: string }[] = [
  { key: 'includeParameters', label: 'Project Parameters', desc: 'Contractor, target depth, baseline dates & scope count' },
  { key: 'includeKpis', label: 'Executive KPI Strip', desc: 'Earned, plan, variance, SPI, prognose finish & run rate' },
  { key: 'includeSCurve', label: 'S-Curve & Prognose Chart', desc: 'Vector cumulative baseline, actual & forecast curve' },
  { key: 'includeForecastTable', label: 'Forecast Model Comparison', desc: 'Rolling 14d, SPI-based & linear finish predictions' },
  { key: 'includeCostEv', label: 'Cost & Earned Value (EV)', desc: 'PV, EV, AC, Cost Variance, CPI & EAC summary strip' },
  { key: 'includeMilestones', label: 'Rig-Ready Milestones', desc: 'Key gate dates with countdown or slip vs. target' },
  { key: 'includeDailyLogs', label: 'Daily Log Remarks', desc: 'Dated field remarks with tags, lost hours & authors' },
  { key: 'includeNotes', label: 'Site Notes & Constraints', desc: 'Engineering remarks recorded on this pad' },
  { key: 'includeCategoryTable', label: 'WBS Category Progress Table', desc: 'Weight, planned %, actual %, done % & variance by phase' },
  { key: 'includeDailyBars', label: 'Daily Output vs Plan Chart', desc: 'Trailing 35-day daily progress increment bar chart' },
  { key: 'includeWatchlist', label: 'Schedule Variance Watchlist', desc: 'Top delayed WBS items behind baseline' },
  { key: 'includeActivityRegister', label: 'Complete WBS Activity Register', desc: 'Full line-by-line schedule & earned-value table' },
];

const PORTFOLIO_SECTIONS: { key: keyof Omit<PortfolioPdfOptions, 'customTitle' | 'customSubtitle'>; label: string; desc: string }[] = [
  { key: 'includeKpis', label: 'Portfolio KPI Summary Strip', desc: 'Aggregate earned, plan, variance, SPI & budget' },
  { key: 'includeComparisonChart', label: 'Actual vs. Plan Bar Chart', desc: 'Side-by-side comparison chart with direct data labels' },
  { key: 'includeLeaderboard', label: 'Pad Performance Leaderboard', desc: 'All metrics, forecast dates, slip days & budgets' },
  { key: 'includeCategoryHeatmap', label: 'WBS Category Completion Heatmap', desc: 'Cross-pad completion % matrix by construction phase' },
  { key: 'includePadOverviews', label: 'Selected Pad Overview & S-Curve', desc: 'Adds parameters, KPIs, S-curve & forecast page per pad' },
  { key: 'includePadWbsDetails', label: 'Selected Pad WBS Diagnostics', desc: 'Adds category table, daily output bars & watchlist per pad' },
];

export function ExportPdfModal(props: ExportPdfModalProps) {
  const { open, onClose } = props;

  // Single-pad state
  const [padOpts, setPadOpts] = useState<Required<SinglePadPdfOptions>>({
    includeParameters: true,
    includeKpis: true,
    includeSCurve: true,
    includeForecastTable: true,
    includeNotes: true,
    includeDailyLogs: true,
    includeCostEv: true,
    includeMilestones: true,
    includeCategoryTable: true,
    includeDailyBars: true,
    includeWatchlist: true,
    includeActivityRegister: true,
    customSubtitle: '',
  });

  // Portfolio state
  const [portOpts, setPortOpts] = useState<Required<PortfolioPdfOptions>>({
    includeKpis: true,
    includeComparisonChart: true,
    includeLeaderboard: true,
    includeCategoryHeatmap: true,
    includePadOverviews: true,
    includePadWbsDetails: false,
    customTitle: 'Well Pad Portfolio Performance Comparison',
    customSubtitle: '',
  });
  const [selectedPadIds, setSelectedPadIds] = useState<Set<string>>(new Set());
  const [weightMode, setWeightMode] = useState<'equal' | 'budget'>('equal');

  const portfolioDefaultIdsKey = props.mode === 'portfolio' ? props.defaultSelectedIds.join('|') : '';
  const portfolioDefaultWeight = props.mode === 'portfolio' ? props.defaultWeightMode : 'equal';

  useEffect(() => {
    if (!open || props.mode !== 'portfolio') return;
    setSelectedPadIds(new Set(props.defaultSelectedIds));
    setWeightMode(portfolioDefaultWeight);
  }, [open, props.mode, portfolioDefaultIdsKey, portfolioDefaultWeight]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  if (props.mode === 'pad') {
    const selectedCount = SINGLE_SECTIONS.filter((s) => {
      if (s.key === 'includeNotes') return padOpts[s.key] && props.hasNotes;
      if (s.key === 'includeDailyLogs') return padOpts[s.key] && (props.hasLogs ?? false);
      if (s.key === 'includeMilestones') return padOpts[s.key] && (props.hasMilestones ?? false);
      return padOpts[s.key];
    }).length;

    const applyPreset = (preset: 'full' | 'exec' | 'wbs') => {
      if (preset === 'full') {
        setPadOpts((p) => ({
          ...p,
          includeParameters: true,
          includeKpis: true,
          includeSCurve: true,
          includeForecastTable: true,
          includeNotes: true,
          includeDailyLogs: true,
          includeCostEv: true,
          includeMilestones: true,
          includeCategoryTable: true,
          includeDailyBars: true,
          includeWatchlist: true,
          includeActivityRegister: true,
        }));
      } else if (preset === 'exec') {
        setPadOpts((p) => ({
          ...p,
          includeParameters: true,
          includeKpis: true,
          includeSCurve: true,
          includeForecastTable: true,
          includeNotes: true,
          includeDailyLogs: true,
          includeCostEv: true,
          includeMilestones: true,
          includeCategoryTable: true,
          includeDailyBars: false,
          includeWatchlist: true,
          includeActivityRegister: false,
        }));
      } else {
        setPadOpts((p) => ({
          ...p,
          includeParameters: false,
          includeKpis: false,
          includeSCurve: false,
          includeForecastTable: false,
          includeNotes: false,
          includeDailyLogs: false,
          includeCostEv: false,
          includeMilestones: false,
          includeCategoryTable: true,
          includeDailyBars: false,
          includeWatchlist: false,
          includeActivityRegister: true,
        }));
      }
    };

    const canExport = SINGLE_SECTIONS.some((s) => padOpts[s.key]);

    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
        <div className="fixed inset-0 bg-slate-950/45" onClick={onClose} />
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="export-pdf-title"
          className="relative z-10 w-full max-w-xl bg-white border border-slate-200 rounded-xl shadow-lg overflow-hidden flex flex-col max-h-[90vh]"
        >
          <div className="flex items-start justify-between gap-3 px-5 py-4 border-b border-slate-200">
            <div>
              <h2 id="export-pdf-title" className="font-display text-base font-semibold text-slate-900">
                Export PDF Report
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Choose sections to include for <span className="font-mono font-medium text-slate-700">{props.padCode}</span> — {props.padName}
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close export modal"
              className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg hover:bg-slate-100"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="p-5 overflow-y-auto space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-medium text-slate-700">Quick Presets</span>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => applyPreset('full')}
                  className="px-2.5 py-1 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md"
                >
                  Full Report
                </button>
                <button
                  type="button"
                  onClick={() => applyPreset('exec')}
                  className="px-2.5 py-1 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md"
                >
                  Executive Summary
                </button>
                <button
                  type="button"
                  onClick={() => applyPreset('wbs')}
                  className="px-2.5 py-1 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md"
                >
                  WBS Tables Only
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {SINGLE_SECTIONS.map((s) => {
                const disabled =
                  (s.key === 'includeNotes' && !props.hasNotes) ||
                  (s.key === 'includeDailyLogs' && !(props.hasLogs ?? false)) ||
                  (s.key === 'includeMilestones' && !(props.hasMilestones ?? false));
                const checked = !disabled && padOpts[s.key];
                const disabledHint =
                  s.key === 'includeNotes'
                    ? 'No site notes entered for this pad'
                    : s.key === 'includeDailyLogs'
                      ? 'No daily log remarks recorded yet'
                      : 'No milestones added for this pad yet';
                return (
                  <label
                    key={s.key}
                    className={`flex items-start gap-2.5 p-2.5 rounded-lg border transition-colors ${
                      disabled
                        ? 'bg-slate-50 border-slate-100 opacity-60 cursor-not-allowed'
                        : checked
                        ? 'theme-pad-selected cursor-pointer'
                        : 'bg-white border-slate-200 hover:bg-slate-50 cursor-pointer'
                    }`}
                  >
                    <input
                      type="checkbox"
                      disabled={disabled}
                      checked={checked}
                      onChange={(e) => setPadOpts((prev) => ({ ...prev, [s.key]: e.target.checked }))}
                      className="mt-0.5 h-3.5 w-3.5 rounded border-slate-300 accent-slate-900 shrink-0"
                    />
                    <div className="min-w-0">
                      <div className="text-xs font-medium text-slate-900">{s.label}</div>
                      <div className="text-[11px] text-slate-500 leading-snug">
                        {disabled ? disabledHint : s.desc}
                      </div>
                    </div>
                  </label>
                );
              })}
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Optional Report Subtitle / Note
              </label>
              <input
                type="text"
                maxLength={80}
                placeholder="e.g., Weekly Operations Review — Rev 2"
                value={padOpts.customSubtitle}
                onChange={(e) => setPadOpts((prev) => ({ ...prev, customSubtitle: e.target.value }))}
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
          </div>

          <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex items-center justify-between gap-3">
            <span className="text-xs text-slate-500 tabular-nums">
              {selectedCount} section{selectedCount === 1 ? '' : 's'} selected
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={!canExport}
                onClick={() => {
                  props.onExport(padOpts);
                  onClose();
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium theme-btn-primary rounded-lg disabled:bg-slate-300 transition-colors"
              >
                <FileDown className="w-3.5 h-3.5" />
                Generate PDF
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // Portfolio mode
  const selectedSectionCount = PORTFOLIO_SECTIONS.filter((s) => portOpts[s.key]).length;
  const togglePad = (id: string) => {
    setSelectedPadIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };
  const canExport = selectedPadIds.size > 0 && selectedSectionCount > 0;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="fixed inset-0 bg-slate-950/45" onClick={onClose} />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="export-portfolio-pdf-title"
        className="relative z-10 w-full max-w-xl bg-white border border-slate-200 rounded-xl shadow-lg overflow-hidden flex flex-col max-h-[90vh]"
      >
        <div className="flex items-start justify-between gap-3 px-5 py-4 border-b border-slate-200">
          <div>
            <h2 id="export-portfolio-pdf-title" className="font-display text-base font-semibold text-slate-900">
              Export Portfolio PDF
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Select which well pads, weighting, and sections to include in your report.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close export modal"
            className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg hover:bg-slate-100"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Report Title</label>
              <input
                type="text"
                maxLength={70}
                value={portOpts.customTitle}
                onChange={(e) => setPortOpts((prev) => ({ ...prev, customTitle: e.target.value }))}
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Subtitle / Note (optional)</label>
              <input
                type="text"
                maxLength={80}
                placeholder="e.g., Q4 Executive Summary"
                value={portOpts.customSubtitle}
                onChange={(e) => setPortOpts((prev) => ({ ...prev, customSubtitle: e.target.value }))}
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
          </div>

          {/* Weighting */}
          <div className="flex items-center justify-between gap-3">
            <span className="text-xs font-medium text-slate-700">Portfolio KPI Weighting</span>
            <div className="inline-flex items-center p-1 bg-slate-100 rounded-lg">
              <button
                type="button"
                onClick={() => setWeightMode('equal')}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors ${
                  weightMode === 'equal' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Equal Weight
              </button>
              <button
                type="button"
                onClick={() => setWeightMode('budget')}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors ${
                  weightMode === 'budget' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Budget Weighted
              </button>
            </div>
          </div>

          {/* Well Pads Selection */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <span className="text-xs font-medium text-slate-700">
                Well Pads ({selectedPadIds.size} of {props.allItems.length})
              </span>
              <div className="flex items-center gap-2 text-xs">
                <button
                  type="button"
                  onClick={() => setSelectedPadIds(new Set(props.allItems.map((x) => x.pad.id)))}
                  className="theme-link font-medium"
                >
                  Select all
                </button>
                <span className="text-slate-300">|</span>
                <button
                  type="button"
                  onClick={() => setSelectedPadIds(new Set())}
                  className="text-slate-500 hover:text-slate-800 font-medium"
                >
                  Clear
                </button>
              </div>
            </div>
            <div className="max-h-36 overflow-y-auto border border-slate-200 rounded-lg divide-y divide-slate-100">
              {props.allItems.map(({ pad, analytics }) => {
                const checked = selectedPadIds.has(pad.id);
                return (
                  <label
                    key={pad.id}
                    className={`flex items-center justify-between gap-3 px-3 py-2 cursor-pointer transition-colors ${
                      checked ? 'theme-pad-selected' : 'hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => togglePad(pad.id)}
                        className="h-3.5 w-3.5 rounded border-slate-300 accent-slate-900 shrink-0"
                      />
                      <span className="font-mono text-xs font-semibold text-slate-900 shrink-0">{pad.code}</span>
                      <span className="text-xs text-slate-600 truncate">{pad.name}</span>
                    </div>
                    <span className="font-mono text-xs tabular-nums text-slate-500 shrink-0">
                      {analytics.actualToDatePct.toFixed(1)}%
                    </span>
                  </label>
                );
              })}
            </div>
          </div>

          {/* Sections Selection */}
          <div>
            <span className="block text-xs font-medium text-slate-700 mb-1.5">Report Sections</span>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {PORTFOLIO_SECTIONS.map((s) => {
                const checked = portOpts[s.key];
                return (
                  <label
                    key={s.key}
                    className={`flex items-start gap-2.5 p-2.5 rounded-lg border cursor-pointer transition-colors ${
                      checked ? 'theme-pad-selected' : 'bg-white border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={(e) => setPortOpts((prev) => ({ ...prev, [s.key]: e.target.checked }))}
                      className="mt-0.5 h-3.5 w-3.5 rounded border-slate-300 accent-slate-900 shrink-0"
                    />
                    <div className="min-w-0">
                      <div className="text-xs font-medium text-slate-900">{s.label}</div>
                      <div className="text-[11px] text-slate-500 leading-snug">{s.desc}</div>
                    </div>
                  </label>
                );
              })}
            </div>
          </div>
        </div>

        <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex items-center justify-between gap-3">
          <span className="text-xs text-slate-500 tabular-nums">
            {selectedPadIds.size} pad{selectedPadIds.size === 1 ? '' : 's'} · {selectedSectionCount} section{selectedSectionCount === 1 ? '' : 's'}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={!canExport}
              onClick={() => {
                props.onExport(Array.from(selectedPadIds), weightMode, portOpts);
                onClose();
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium theme-btn-primary rounded-lg disabled:bg-slate-300 transition-colors"
            >
              <FileDown className="w-3.5 h-3.5" />
              Generate PDF
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
