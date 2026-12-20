import { useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, Settings2 } from 'lucide-react';
import { toTimestampMs } from '../lib/dates';
import { computeEarnedValue } from '../lib/earnedValue';
import type { PortfolioPadItem } from '../lib/portfolioExport';
import type { AlertThresholds } from '../types/wellpad';

const STORAGE_KEY = 'mln_alert_thresholds';

export const DEFAULT_THRESHOLDS: AlertThresholds = {
  minSpi: 0.9,
  minCpi: 0.9,
  maxSlipDays: 7,
  staleDays: 3,
};

function loadThresholds(): AlertThresholds {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_THRESHOLDS;
    const parsed = JSON.parse(raw) as Partial<AlertThresholds>;
    return {
      minSpi: typeof parsed.minSpi === 'number' && parsed.minSpi > 0 && parsed.minSpi <= 2 ? parsed.minSpi : DEFAULT_THRESHOLDS.minSpi,
      minCpi: typeof parsed.minCpi === 'number' && parsed.minCpi > 0 && parsed.minCpi <= 2 ? parsed.minCpi : DEFAULT_THRESHOLDS.minCpi,
      maxSlipDays: typeof parsed.maxSlipDays === 'number' && parsed.maxSlipDays >= 0 && parsed.maxSlipDays <= 180 ? parsed.maxSlipDays : DEFAULT_THRESHOLDS.maxSlipDays,
      staleDays: typeof parsed.staleDays === 'number' && parsed.staleDays >= 1 && parsed.staleDays <= 90 ? parsed.staleDays : DEFAULT_THRESHOLDS.staleDays,
    };
  } catch {
    return DEFAULT_THRESHOLDS;
  }
}

interface AlertFlag {
  padId: string;
  code: string;
  name: string;
  reasons: { label: string; severity: 'critical' | 'warning' }[];
}

interface ThresholdAlertsPanelProps {
  items: PortfolioPadItem[];
  onSelectPad: (padId: string) => void;
}

export function ThresholdAlertsPanel({ items, onSelectPad }: ThresholdAlertsPanelProps) {
  const [thresholds, setThresholds] = useState<AlertThresholds>(() => loadThresholds());
  const [settingsOpen, setSettingsOpen] = useState(false);

  const updateThreshold = (key: keyof AlertThresholds, raw: string) => {
    const val = Number(raw);
    if (!Number.isFinite(val)) return;
    setThresholds((prev) => {
      const next = { ...prev, [key]: val };
      try {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      } catch {
        // Ignore storage error
      }
      return next;
    });
  };

  const flaggedPads = useMemo<AlertFlag[]>(() => {
    const nowMs = Date.now();
    const out: AlertFlag[] = [];

    for (const { pad, analytics } of items) {
      if (pad.status === 'completed') continue;
      const reasons: { label: string; severity: 'critical' | 'warning' }[] = [];

      if (analytics.plannedToDatePct > 0 && analytics.spi < thresholds.minSpi) {
        reasons.push({
          label: `SPI ${analytics.spi.toFixed(2)} (< ${thresholds.minSpi.toFixed(2)})`,
          severity: analytics.spi < thresholds.minSpi - 0.1 ? 'critical' : 'warning',
        });
      }

      const slip = analytics.activeForecast.slipDays;
      if (slip !== null && slip > thresholds.maxSlipDays) {
        reasons.push({
          label: `+${slip}d behind (> ${thresholds.maxSlipDays}d)`,
          severity: slip > thresholds.maxSlipDays * 2 ? 'critical' : 'warning',
        });
      }

      const ev = computeEarnedValue(pad, analytics);
      if (ev.hasCostData && ev.cpi !== null && ev.cpi < thresholds.minCpi) {
        reasons.push({
          label: `CPI ${ev.cpi.toFixed(2)} (< ${thresholds.minCpi.toFixed(2)})`,
          severity: ev.cpi < thresholds.minCpi - 0.1 ? 'critical' : 'warning',
        });
      }

      if (!pad.isPreview) {
        const updatedMs = toTimestampMs(pad.updatedAt);
        if (updatedMs !== null) {
          const daysSince = Math.floor((nowMs - updatedMs) / (1000 * 60 * 60 * 24));
          if (daysSince >= thresholds.staleDays) {
            reasons.push({
              label: `No update in ${daysSince}d`,
              severity: 'warning',
            });
          }
        }
      }

      if (reasons.length > 0) {
        out.push({ padId: pad.id, code: pad.code, name: pad.name, reasons });
      }
    }

    return out.sort((a, b) => b.reasons.length - a.reasons.length);
  }, [items, thresholds]);

  return (
    <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
      <div className="px-5 sm:px-6 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          {flaggedPads.length > 0 ? (
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
          ) : (
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          )}
          <div>
            <h2 className="font-display text-sm font-semibold text-slate-900">
              Threshold Alerts Summary
            </h2>
            <p className="text-xs text-slate-500">
              {flaggedPads.length === 0
                ? 'All open well pads are currently within configured schedule, cost, and freshness thresholds.'
                : `${flaggedPads.length} well ${flaggedPads.length === 1 ? 'pad crosses' : 'pads cross'} configured alert thresholds.`}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setSettingsOpen((o) => !o)}
          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 whitespace-nowrap"
        >
          <Settings2 className="w-3.5 h-3.5" />
          Rules
        </button>
      </div>

      {settingsOpen && (
        <div className="px-5 sm:px-6 py-3.5 bg-slate-50 border-b border-slate-200 grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
          <label className="block">
            <span className="text-slate-600 font-medium block mb-1">Min SPI</span>
            <input
              type="number"
              step="0.05"
              min={0.1}
              max={1.5}
              value={thresholds.minSpi}
              onChange={(e) => updateThreshold('minSpi', e.target.value)}
              className="w-full px-2.5 py-1.5 font-mono bg-white border border-slate-200 rounded-md"
            />
          </label>
          <label className="block">
            <span className="text-slate-600 font-medium block mb-1">Min CPI</span>
            <input
              type="number"
              step="0.05"
              min={0.1}
              max={1.5}
              value={thresholds.minCpi}
              onChange={(e) => updateThreshold('minCpi', e.target.value)}
              className="w-full px-2.5 py-1.5 font-mono bg-white border border-slate-200 rounded-md"
            />
          </label>
          <label className="block">
            <span className="text-slate-600 font-medium block mb-1">Max Slip (days)</span>
            <input
              type="number"
              min={0}
              max={120}
              value={thresholds.maxSlipDays}
              onChange={(e) => updateThreshold('maxSlipDays', e.target.value)}
              className="w-full px-2.5 py-1.5 font-mono bg-white border border-slate-200 rounded-md"
            />
          </label>
          <label className="block">
            <span className="text-slate-600 font-medium block mb-1">Stale After (days)</span>
            <input
              type="number"
              min={1}
              max={90}
              value={thresholds.staleDays}
              onChange={(e) => updateThreshold('staleDays', e.target.value)}
              className="w-full px-2.5 py-1.5 font-mono bg-white border border-slate-200 rounded-md"
            />
          </label>
        </div>
      )}

      {flaggedPads.length > 0 && (
        <div className="divide-y divide-slate-100">
          {flaggedPads.map((flag) => (
            <button
              key={flag.padId}
              type="button"
              onClick={() => onSelectPad(flag.padId)}
              className="w-full text-left px-5 sm:px-6 py-3 hover:bg-amber-50/40 transition-colors flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="font-mono text-xs font-semibold text-slate-900 shrink-0">{flag.code}</span>
                <span className="text-xs text-slate-600 truncate">{flag.name}</span>
              </div>
              <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                {flag.reasons.map((r, i) => (
                  <span
                    key={i}
                    className={`px-2 py-0.5 text-[11px] font-mono font-medium border rounded-sm whitespace-nowrap ${
                      r.severity === 'critical'
                        ? 'text-red-800 bg-red-50 border-red-200'
                        : 'text-amber-800 bg-amber-50 border-amber-200'
                    }`}
                  >
                    {r.label}
                  </span>
                ))}
              </div>
            </button>
          ))}
        </div>
      )}
    </section>
  );
}
