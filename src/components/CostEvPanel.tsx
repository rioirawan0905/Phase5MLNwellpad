import { useEffect, useMemo, useState } from 'react';
import {
  CartesianGrid,
  ComposedChart,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Check, DollarSign, Pencil, Plus, Trash2, X } from 'lucide-react';
import { formatCurrency, formatFullDate } from '../lib/dates';
import { computeEarnedValue, formatUsdCompact } from '../lib/earnedValue';
import { getThemePalette, type ThemePalette } from '../lib/themes';
import type { CostCategory, CostEntry, PadAnalytics, WellPad } from '../types/wellpad';

export interface CostEntryInput {
  costDate: string;
  amountUsd: number;
  category: CostCategory;
  note?: string;
}

interface CostEvPanelProps {
  pad: WellPad;
  analytics: PadAnalytics;
  theme?: ThemePalette;
  costs: CostEntry[];
  loading: boolean;
  isEditable: boolean;
  isSignedIn: boolean;
  onAddCost: (input: CostEntryInput) => Promise<void>;
  onUpdateCost: (costId: string, input: CostEntryInput) => Promise<void>;
  onDeleteCost: (costId: string) => Promise<void>;
  onRequireSignIn: () => void;
}

const COST_CATEGORIES: { id: CostCategory; label: string }[] = [
  { id: 'civil', label: 'Civil Works' },
  { id: 'materials', label: 'Materials' },
  { id: 'equipment', label: 'Equipment / Fleet' },
  { id: 'labor', label: 'Labor' },
  { id: 'subcontract', label: 'Subcontract' },
  { id: 'other', label: 'Other' },
];

export function CostEvPanel({
  pad,
  analytics,
  theme,
  costs,
  loading,
  isEditable,
  isSignedIn,
  onAddCost,
  onUpdateCost,
  onDeleteCost,
  onRequireSignIn,
}: CostEvPanelProps) {
  const palette = theme || getThemePalette('ocean');
  const ev = useMemo(() => computeEarnedValue(pad, analytics, costs), [pad, analytics, costs]);

  const [costDate, setCostDate] = useState(pad.reportingDate || new Date().toISOString().slice(0, 10));
  const [amountStr, setAmountStr] = useState('');
  const [category, setCategory] = useState<CostCategory>('civil');
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDate, setEditDate] = useState('');
  const [editAmountStr, setEditAmountStr] = useState('');
  const [editCategory, setEditCategory] = useState<CostCategory>('civil');
  const [editNote, setEditNote] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  useEffect(() => {
    setCostDate(pad.reportingDate || new Date().toISOString().slice(0, 10));
    setEditingId(null);
    setConfirmDeleteId(null);
    setError('');
  }, [pad.id, pad.reportingDate]);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const amount = Number(amountStr);
    if (!Number.isFinite(amount) || amount < 0) {
      setError('Enter a valid non-negative USD amount.');
      return;
    }
    setSubmitting(true);
    try {
      await onAddCost({
        costDate,
        amountUsd: amount,
        category,
        ...(note.trim() ? { note: note.trim() } : {}),
      });
      setAmountStr('');
      setNote('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to record cost entry.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSaveEdit = async (costId: string) => {
    setError('');
    const amount = Number(editAmountStr);
    if (!Number.isFinite(amount) || amount < 0) {
      setError('Enter a valid non-negative USD amount.');
      return;
    }
    setSubmitting(true);
    try {
      await onUpdateCost(costId, {
        costDate: editDate,
        amountUsd: amount,
        category: editCategory,
        ...(editNote.trim() ? { note: editNote.trim() } : {}),
      });
      setEditingId(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update cost entry.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (costId: string) => {
    setSubmitting(true);
    setError('');
    try {
      await onDeleteCost(costId);
      setConfirmDeleteId(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to delete cost entry.');
    } finally {
      setSubmitting(false);
    }
  };

  const cpiTone =
    ev.cpi === null
      ? 'text-slate-500'
      : ev.cpi >= 1
        ? 'text-emerald-700'
        : ev.cpi >= 0.9
          ? 'text-amber-700'
          : 'text-red-700';

  const cvTone =
    !ev.hasCostData
      ? 'text-slate-500'
      : ev.cvUsd >= 0
        ? 'text-emerald-700'
        : ev.cvUsd > -ev.bacUsd * 0.08
          ? 'text-amber-700'
          : 'text-red-700';

  const repLabel = ev.series.find((s) => s.date === pad.reportingDate)?.label;

  return (
    <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
      <div className="px-5 sm:px-6 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
        <div>
          <h2 className="font-display text-base font-semibold text-slate-900">
            Cost &amp; Earned Value Tracking (PV / EV / AC)
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Compare baseline budget ({formatCurrency(ev.bacUsd)}), earned value, and actual spend to compute CV, CPI, and Estimate at Completion (EAC).
          </p>
        </div>
        <span className="font-mono text-xs tabular-nums text-slate-500 whitespace-nowrap">
          {ev.hasCostData ? `${ev.burnPct.toFixed(1)}% budget spent` : 'No actual spend logged yet'}
        </span>
      </div>

      {/* EV KPI Strip */}
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 divide-y md:divide-y-0 md:divide-x divide-slate-200 border-b border-slate-200 bg-slate-50/40">
        <div className="p-4">
          <div className="text-[11px] font-medium text-slate-500 mb-1">Planned Value (PV)</div>
          <div className="font-mono text-lg font-semibold tabular-nums text-slate-900">
            {formatUsdCompact(ev.pvUsd)}
          </div>
          <div className="text-[11px] text-slate-500 tabular-nums">{analytics.plannedToDatePct.toFixed(1)}% of BAC</div>
        </div>

        <div className="p-4">
          <div className="text-[11px] font-medium text-slate-500 mb-1">Earned Value (EV)</div>
          <div className="font-mono text-lg font-semibold tabular-nums text-slate-900">
            {formatUsdCompact(ev.evUsd)}
          </div>
          <div className="text-[11px] text-slate-500 tabular-nums">{analytics.actualToDatePct.toFixed(1)}% of BAC</div>
        </div>

        <div className="p-4">
          <div className="text-[11px] font-medium text-slate-500 mb-1">Actual Cost (AC)</div>
          <div className="font-mono text-lg font-semibold tabular-nums text-slate-900">
            {ev.hasCostData ? formatUsdCompact(ev.acUsd) : '—'}
          </div>
          <div className="text-[11px] text-slate-500 tabular-nums">
            {costs.length} ledger {costs.length === 1 ? 'entry' : 'entries'}
          </div>
        </div>

        <div className="p-4">
          <div className="text-[11px] font-medium text-slate-500 mb-1">Cost Variance (CV)</div>
          <div className={`font-mono text-lg font-semibold tabular-nums ${cvTone}`}>
            {ev.hasCostData ? `${ev.cvUsd >= 0 ? '+' : ''}${formatUsdCompact(ev.cvUsd)}` : '—'}
          </div>
          <div className="text-[11px] text-slate-500">EV minus AC</div>
        </div>

        <div className="p-4">
          <div className="text-[11px] font-medium text-slate-500 mb-1">CPI Index</div>
          <div className={`font-mono text-lg font-semibold tabular-nums ${cpiTone}`}>
            {ev.cpi !== null ? ev.cpi.toFixed(2) : '—'}
          </div>
          <div className="text-[11px] text-slate-500">
            {ev.cpi === null ? 'Awaiting spend' : ev.cpi >= 1 ? 'Under budget' : ev.cpi >= 0.9 ? 'Minor overrun' : 'Over budget'}
          </div>
        </div>

        <div className="p-4">
          <div className="text-[11px] font-medium text-slate-500 mb-1">Est. at Completion (EAC)</div>
          <div className="font-mono text-lg font-semibold tabular-nums text-slate-900">
            {ev.hasCostData ? formatUsdCompact(ev.eacUsd) : formatUsdCompact(ev.bacUsd)}
          </div>
          <div className={`text-[11px] tabular-nums ${ev.hasCostData ? (ev.vacUsd >= 0 ? 'text-emerald-700' : 'text-red-700') : 'text-slate-500'}`}>
            {ev.hasCostData
              ? `VAC ${ev.vacUsd >= 0 ? '+' : ''}${formatUsdCompact(ev.vacUsd)}`
              : 'Baseline BAC'}
          </div>
        </div>
      </div>

      {/* PV / EV / AC Curve */}
      <div className="p-5 sm:p-6 border-b border-slate-200">
        {ev.bacUsd <= 0 ? (
          <div className="py-8 text-center text-xs text-slate-500">
            Set a positive budget in Parameters to generate the PV / EV / AC earned value chart.
          </div>
        ) : (
          <>
            <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-slate-600 mb-3">
              <span className="flex items-center gap-2">
                <span className="inline-block w-5 h-0.5" style={{ backgroundColor: palette.primary }} />
                Planned Value (PV)
              </span>
              <span className="flex items-center gap-2">
                <span className="inline-block w-5 h-0.5" style={{ backgroundColor: palette.actual }} />
                Earned Value (EV)
              </span>
              <span className="flex items-center gap-2">
                <span className="inline-block w-5 border-t-2 border-dashed border-rose-600" />
                Actual Cost (AC)
              </span>
            </div>
            <div className="h-[250px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={ev.series} margin={{ top: 18, right: 24, left: 4, bottom: 4 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                  <XAxis
                    dataKey="label"
                    tick={{ fontSize: 10.5, fill: '#64748b', fontFamily: 'JetBrains Mono' }}
                    tickLine={false}
                    axisLine={{ stroke: '#cbd5e1' }}
                    minTickGap={26}
                  />
                  <YAxis
                    tick={{ fontSize: 10.5, fill: '#64748b', fontFamily: 'JetBrains Mono' }}
                    tickLine={false}
                    axisLine={false}
                    tickFormatter={(v) => formatUsdCompact(Number(v ?? 0))}
                    width={62}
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
                    formatter={(val, name) => {
                      if (val === null || val === undefined) return ['—', String(name ?? '')];
                      const label =
                        name === 'pvUsd' ? 'PV (Planned)' : name === 'evUsd' ? 'EV (Earned)' : 'AC (Actual)';
                      return [formatCurrency(Number(val)), label];
                    }}
                  />
                  {repLabel && (
                    <ReferenceLine
                      x={repLabel}
                      stroke="#d97706"
                      strokeDasharray="4 4"
                      label={{ value: 'Cut-off', position: 'insideTopLeft', fill: '#b45309', fontSize: 10, fontFamily: 'JetBrains Mono' }}
                    />
                  )}
                  <Line
                    type="monotone"
                    dataKey="pvUsd"
                    stroke={palette.primary}
                    strokeWidth={2}
                    dot={false}
                    isAnimationActive={false}
                    label={(props) => {
                      const i = Number(props.index ?? -1);
                      const val = props.value;
                      if (val === null || val === undefined || i !== ev.series.length - 1) return null;
                      return (
                        <text x={Number(props.x ?? 0) - 4} y={Number(props.y ?? 0) - 7} textAnchor="end" fill={palette.primary} fontSize={9.5} fontWeight={600} fontFamily="JetBrains Mono">
                          {formatUsdCompact(Number(val))}
                        </text>
                      );
                    }}
                  />
                  <Line
                    type="monotone"
                    dataKey="evUsd"
                    stroke={palette.actual}
                    strokeWidth={2.2}
                    dot={false}
                    connectNulls={false}
                    isAnimationActive={false}
                    label={(props) => {
                      const i = Number(props.index ?? -1);
                      const val = props.value;
                      if (val === null || val === undefined || i < 0) return null;
                      const pt = ev.series[i];
                      const step = Math.max(10, Math.ceil(ev.series.length / 5));
                      if (pt?.date !== pad.reportingDate && (i === 0 || i % step !== 0)) return null;
                      return (
                        <text x={Number(props.x ?? 0)} y={Number(props.y ?? 0) + 12} textAnchor="middle" fill={palette.actual} fontSize={9} fontWeight={600} fontFamily="JetBrains Mono">
                          {formatUsdCompact(Number(val))}
                        </text>
                      );
                    }}
                  />
                  <Line
                    type="monotone"
                    dataKey="acUsd"
                    stroke="#e11d48"
                    strokeWidth={2.2}
                    strokeDasharray="5 3"
                    dot={false}
                    connectNulls={false}
                    isAnimationActive={false}
                    label={(props) => {
                      const i = Number(props.index ?? -1);
                      const val = props.value;
                      if (val === null || val === undefined || Number(val) <= 0) return null;
                      const pt = ev.series[i];
                      if (pt?.date !== pad.reportingDate) return null;
                      return (
                        <text x={Number(props.x ?? 0)} y={Number(props.y ?? 0) - 8} textAnchor="middle" fill="#be123c" fontSize={9.5} fontWeight={700} fontFamily="JetBrains Mono">
                          {formatUsdCompact(Number(val))}
                        </text>
                      );
                    }}
                  />
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          </>
        )}
      </div>

      {/* Actual Spend Entry Form */}
      {isEditable ? (
        <form onSubmit={handleAdd} className="px-5 sm:px-6 py-4 bg-slate-50/70 border-b border-slate-200 space-y-2.5">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
            <div className="md:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">Spend Date</label>
              <input
                type="date"
                required
                value={costDate}
                onChange={(e) => setCostDate(e.target.value)}
                className="w-full px-2.5 py-2 text-xs font-mono bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
            <div className="md:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">Amount (USD)</label>
              <input
                type="number"
                required
                min={0}
                step="0.01"
                placeholder="25000"
                value={amountStr}
                onChange={(e) => setAmountStr(e.target.value)}
                className="w-full px-2.5 py-2 text-xs font-mono tabular-nums bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
            <div className="md:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">Cost Category</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as CostCategory)}
                className="w-full px-2.5 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              >
                {COST_CATEGORIES.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.label}
                  </option>
                ))}
              </select>
            </div>
            <div className="md:col-span-4">
              <label className="block text-xs font-medium text-slate-700 mb-1">Reference / Invoice Note</label>
              <input
                type="text"
                maxLength={240}
                placeholder="e.g., Crushed stone delivery INV-408"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                className="w-full px-2.5 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
            <div className="md:col-span-2 flex md:justify-end">
              <button
                type="submit"
                disabled={submitting || !amountStr}
                className="w-full md:w-auto inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-medium theme-btn-primary rounded-lg disabled:opacity-50 whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                {submitting ? 'Saving…' : 'Log Spend'}
              </button>
            </div>
          </div>
          {error && <p className="text-xs text-red-700">{error}</p>}
        </form>
      ) : (
        <div className="px-5 sm:px-6 py-2.5 bg-slate-50/70 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
          <span>
            {pad.isPreview
              ? 'Save this reference pad to your workspace to log actual expenditures.'
              : isSignedIn
                ? 'Read-only view — only the pad owner or an approved editor can record actual costs.'
                : 'Sign in with Google as the pad owner or an approved editor to record actual spend.'}
          </span>
          {!isSignedIn && !pad.isPreview && (
            <button type="button" onClick={onRequireSignIn} className="font-semibold theme-link hover:underline whitespace-nowrap">
              Sign in to log cost
            </button>
          )}
        </div>
      )}

      {/* Cost Ledger Table */}
      {loading ? (
        <div className="p-6 text-xs text-slate-400">Loading actual spend ledger…</div>
      ) : costs.length === 0 ? (
        <div className="p-6 text-center text-xs text-slate-500 flex items-center justify-center gap-2">
          <DollarSign className="w-4 h-4 text-slate-300" />
          No actual spend entries recorded yet. Log invoices or monthly accruals to calculate CPI and EAC.
        </div>
      ) : (
        <div className="overflow-x-auto max-h-[300px] overflow-y-auto">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-left text-slate-500 sticky top-0">
              <tr>
                <th className="py-2 px-5 sm:px-6">Date</th>
                <th className="py-2 px-3">Category</th>
                <th className="py-2 px-3">Reference / Note</th>
                <th className="py-2 px-3 text-right">Amount (USD)</th>
                {isEditable && <th className="py-2 px-5 sm:px-6 text-right w-24">Actions</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {costs.map((entry) => {
                const isEditing = editingId === entry.id;
                const isConfirmingDelete = confirmDeleteId === entry.id;
                const catLabel = COST_CATEGORIES.find((c) => c.id === entry.category)?.label || entry.category;
                return (
                  <tr key={entry.id} className="hover:bg-slate-50/70">
                    {isEditing ? (
                      <>
                        <td className="py-2 px-5 sm:px-6">
                          <input
                            type="date"
                            value={editDate}
                            onChange={(e) => setEditDate(e.target.value)}
                            className="px-2 py-1 text-xs font-mono border border-slate-200 rounded"
                          />
                        </td>
                        <td className="py-2 px-3">
                          <select
                            value={editCategory}
                            onChange={(e) => setEditCategory(e.target.value as CostCategory)}
                            className="px-2 py-1 text-xs bg-white border border-slate-200 rounded"
                          >
                            {COST_CATEGORIES.map((c) => (
                              <option key={c.id} value={c.id}>{c.label}</option>
                            ))}
                          </select>
                        </td>
                        <td className="py-2 px-3">
                          <input
                            type="text"
                            maxLength={240}
                            value={editNote}
                            onChange={(e) => setEditNote(e.target.value)}
                            className="w-full px-2 py-1 text-xs border border-slate-200 rounded"
                          />
                        </td>
                        <td className="py-2 px-3 text-right">
                          <input
                            type="number"
                            min={0}
                            step="0.01"
                            value={editAmountStr}
                            onChange={(e) => setEditAmountStr(e.target.value)}
                            className="w-28 text-right px-2 py-1 text-xs font-mono border border-slate-200 rounded"
                          />
                        </td>
                        <td className="py-2 px-5 sm:px-6 text-right">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              disabled={submitting}
                              onClick={() => void handleSaveEdit(entry.id)}
                              className="p-1 text-emerald-700 hover:bg-emerald-50 rounded"
                              aria-label="Save cost"
                            >
                              <Check className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingId(null)}
                              className="p-1 text-slate-500 hover:bg-slate-100 rounded"
                              aria-label="Cancel edit"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </>
                    ) : (
                      <>
                        <td className="py-2.5 px-5 sm:px-6 font-mono tabular-nums text-slate-700 whitespace-nowrap">
                          {formatFullDate(entry.costDate)}
                        </td>
                        <td className="py-2.5 px-3 text-slate-700 whitespace-nowrap">{catLabel}</td>
                        <td className="py-2.5 px-3 text-slate-600">{entry.note || '—'}</td>
                        <td className="py-2.5 px-3 text-right font-mono font-semibold tabular-nums text-slate-900 whitespace-nowrap">
                          {formatCurrency(entry.amountUsd)}
                        </td>
                        {isEditable && (
                          <td className="py-2.5 px-5 sm:px-6 text-right whitespace-nowrap">
                            {isConfirmingDelete ? (
                              <div className="inline-flex items-center gap-1">
                                <button
                                  type="button"
                                  disabled={submitting}
                                  onClick={() => void handleDelete(entry.id)}
                                  className="px-2 py-0.5 text-[11px] font-medium text-white bg-red-600 hover:bg-red-700 rounded"
                                >
                                  Delete
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(null)}
                                  className="px-2 py-0.5 text-[11px] font-medium text-slate-600 border border-slate-200 rounded"
                                >
                                  Cancel
                                </button>
                              </div>
                            ) : (
                              <div className="inline-flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingId(entry.id);
                                    setEditDate(entry.costDate);
                                    setEditAmountStr(String(entry.amountUsd));
                                    setEditCategory(entry.category);
                                    setEditNote(entry.note || '');
                                    setConfirmDeleteId(null);
                                  }}
                                  className="p-1 text-slate-400 hover:text-blue-700 hover:bg-blue-50 rounded"
                                  aria-label="Edit cost entry"
                                >
                                  <Pencil className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(entry.id)}
                                  className="p-1 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded"
                                  aria-label="Delete cost entry"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            )}
                          </td>
                        )}
                      </>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
