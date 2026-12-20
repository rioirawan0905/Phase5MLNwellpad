import { useEffect, useMemo, useState } from 'react';
import { CalendarDays, Check, Clock, MessageSquarePlus, Pencil, Search, Tag, Trash2, X } from 'lucide-react';
import { formatFullDate } from '../lib/dates';
import type { DailyLog, DailyLogCategory } from '../types/wellpad';

export interface DailyLogInput {
  logDate: string;
  remark: string;
  category?: DailyLogCategory;
  lostHours?: number;
}

interface DailyLogsPanelProps {
  padCode: string;
  defaultDate: string;
  isPreview: boolean;
  isEditable: boolean;
  isSignedIn: boolean;
  logs: DailyLog[];
  loading: boolean;
  onAddLog: (input: DailyLogInput) => Promise<void>;
  onUpdateLog: (logId: string, input: DailyLogInput) => Promise<void>;
  onDeleteLog: (logId: string) => Promise<void>;
  onRequireSignIn: () => void;
}

export const LOG_CATEGORIES: { id: DailyLogCategory; label: string; style: string }[] = [
  { id: 'progress', label: 'Progress', style: 'text-emerald-800 bg-emerald-50 border-emerald-200' },
  { id: 'weather', label: 'Weather', style: 'text-sky-800 bg-sky-50 border-sky-200' },
  { id: 'hse', label: 'HSE', style: 'text-red-800 bg-red-50 border-red-200' },
  { id: 'material', label: 'Material', style: 'text-amber-800 bg-amber-50 border-amber-200' },
  { id: 'equipment', label: 'Equipment', style: 'text-orange-800 bg-orange-50 border-orange-200' },
  { id: 'other', label: 'Other', style: 'text-slate-700 bg-slate-100 border-slate-200' },
];

export function getLogCategoryMeta(cat?: DailyLogCategory) {
  return LOG_CATEGORIES.find((c) => c.id === cat) || null;
}

export function DailyLogsPanel({
  padCode,
  defaultDate,
  isPreview,
  isEditable,
  isSignedIn,
  logs,
  loading,
  onAddLog,
  onUpdateLog,
  onDeleteLog,
  onRequireSignIn,
}: DailyLogsPanelProps) {
  const [logDate, setLogDate] = useState(defaultDate || new Date().toISOString().slice(0, 10));
  const [remark, setRemark] = useState('');
  const [category, setCategory] = useState<DailyLogCategory | ''>('');
  const [lostHoursStr, setLostHoursStr] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDate, setEditDate] = useState('');
  const [editRemark, setEditRemark] = useState('');
  const [editCategory, setEditCategory] = useState<DailyLogCategory | ''>('');
  const [editLostHoursStr, setEditLostHoursStr] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'all' | DailyLogCategory>('all');

  useEffect(() => {
    setLogDate(defaultDate || new Date().toISOString().slice(0, 10));
    setEditingId(null);
    setConfirmDeleteId(null);
    setCategoryFilter('all');
    setError('');
  }, [padCode, defaultDate]);

  const delaySummary = useMemo(() => {
    let totalLostHours = 0;
    const byCat = new Map<DailyLogCategory, { count: number; hours: number }>();
    for (const l of logs) {
      const hrs = typeof l.lostHours === 'number' && Number.isFinite(l.lostHours) ? l.lostHours : 0;
      totalLostHours += hrs;
      if (l.category) {
        const curr = byCat.get(l.category) || { count: 0, hours: 0 };
        byCat.set(l.category, { count: curr.count + 1, hours: curr.hours + hrs });
      }
    }
    const breakdown = LOG_CATEGORIES.map((c) => {
      const stat = byCat.get(c.id);
      return stat ? { ...c, ...stat } : null;
    }).filter((x): x is NonNullable<typeof x> => x !== null);
    return { totalLostHours: Math.round(totalLostHours * 10) / 10, breakdown };
  }, [logs]);

  const filteredLogs = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return logs.filter((l) => {
      if (categoryFilter !== 'all' && l.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        l.remark.toLowerCase().includes(q) ||
        l.logDate.includes(q) ||
        (l.authorName || '').toLowerCase().includes(q) ||
        (l.category || '').toLowerCase().includes(q)
      );
    });
  }, [logs, searchTerm, categoryFilter]);

  const parseLostHours = (raw: string): number | undefined => {
    const trimmed = raw.trim();
    if (!trimmed) return undefined;
    const num = Number(trimmed);
    if (!Number.isFinite(num) || num < 0 || num > 24) return NaN;
    return Math.round(num * 10) / 10;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const trimmed = remark.trim();
    if (!trimmed) {
      setError('Please enter a remark before saving.');
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(logDate)) {
      setError('Please choose a valid date.');
      return;
    }
    const parsedHours = parseLostHours(lostHoursStr);
    if (Number.isNaN(parsedHours)) {
      setError('Lost hours must be between 0 and 24.');
      return;
    }
    setSubmitting(true);
    try {
      await onAddLog({
        logDate,
        remark: trimmed,
        ...(category ? { category } : {}),
        ...(parsedHours !== undefined ? { lostHours: parsedHours } : {}),
      });
      setRemark('');
      setCategory('');
      setLostHoursStr('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save daily log.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSaveEdit = async (logId: string) => {
    const trimmed = editRemark.trim();
    if (!trimmed) {
      setError('Remark text cannot be empty.');
      return;
    }
    const parsedHours = parseLostHours(editLostHoursStr);
    if (Number.isNaN(parsedHours)) {
      setError('Lost hours must be between 0 and 24.');
      return;
    }
    setSubmitting(true);
    setError('');
    try {
      await onUpdateLog(logId, {
        logDate: editDate,
        remark: trimmed,
        ...(editCategory ? { category: editCategory } : {}),
        ...(parsedHours !== undefined ? { lostHours: parsedHours } : {}),
      });
      setEditingId(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update log.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (logId: string) => {
    setSubmitting(true);
    setError('');
    try {
      await onDeleteLog(logId);
      setConfirmDeleteId(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to delete log.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
      <div className="px-5 sm:px-6 py-4 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
        <div>
          <h2 className="font-display text-base font-semibold text-slate-900">
            Daily Log Remarks
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Dated field notes with optional cause tags and lost hours for {padCode}. Included in exported PDF reports.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {logs.length > 0 && delaySummary.breakdown.length > 0 && (
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value as 'all' | DailyLogCategory)}
              aria-label="Filter logs by category"
              className="px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
            >
              <option value="all">All tags</option>
              {LOG_CATEGORIES.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.label}
                </option>
              ))}
            </select>
          )}
          {logs.length > 3 && (
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Filter logs…"
                className="pl-8 pr-2.5 py-1.5 text-xs border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 w-36 sm:w-44"
              />
            </div>
          )}
          <span className="font-mono text-xs tabular-nums text-slate-500 whitespace-nowrap">
            {logs.length} {logs.length === 1 ? 'entry' : 'entries'}
          </span>
        </div>
      </div>

      {/* Delay-cause rollup strip */}
      {delaySummary.breakdown.length > 0 && (
        <div className="px-5 sm:px-6 py-2.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs">
          <span className="font-medium text-slate-600 inline-flex items-center gap-1.5">
            <Tag className="w-3.5 h-3.5 text-slate-400" />
            Summary:
          </span>
          {delaySummary.breakdown.map((b) => (
            <button
              key={b.id}
              type="button"
              onClick={() => setCategoryFilter((prev) => (prev === b.id ? 'all' : b.id))}
              className={`inline-flex items-center gap-1.5 px-2 py-0.5 border rounded-sm font-medium transition-colors ${
                categoryFilter === b.id ? 'ring-1 ring-slate-900' : ''
              } ${b.style}`}
            >
              <span>{b.label}</span>
              <span className="font-mono tabular-nums">({b.count})</span>
              {b.hours > 0 && (
                <span className="font-mono tabular-nums opacity-85">· {b.hours.toFixed(1)}h</span>
              )}
            </button>
          ))}
          {delaySummary.totalLostHours > 0 && (
            <span className="ml-auto font-mono text-xs font-semibold tabular-nums text-amber-800 inline-flex items-center gap-1">
              <Clock className="w-3.5 h-3.5" />
              {delaySummary.totalLostHours.toFixed(1)}h total lost
            </span>
          )}
        </div>
      )}

      {/* Entry Form */}
      {isEditable ? (
        <form onSubmit={handleSubmit} className="px-5 sm:px-6 py-4 bg-slate-50/70 border-b border-slate-200 space-y-3">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
            <div className="md:col-span-3">
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Log Date
              </label>
              <input
                type="date"
                required
                value={logDate}
                onChange={(e) => setLogDate(e.target.value)}
                className="w-full px-3 py-2 text-xs font-mono bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            <div className="md:col-span-3">
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Category Tag (optional)
              </label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as DailyLogCategory | '')}
                className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              >
                <option value="">No tag</option>
                {LOG_CATEGORIES.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="md:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Lost Hrs (optional)
              </label>
              <input
                type="number"
                step="0.5"
                min={0}
                max={24}
                placeholder="0.0"
                value={lostHoursStr}
                onChange={(e) => setLostHoursStr(e.target.value)}
                className="w-full px-3 py-2 text-xs font-mono tabular-nums bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            <div className="md:col-span-4 flex md:justify-end">
              <button
                type="submit"
                disabled={submitting || !remark.trim()}
                className="w-full md:w-auto inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-medium theme-btn-primary rounded-lg disabled:opacity-50 transition-colors whitespace-nowrap"
              >
                <MessageSquarePlus className="w-3.5 h-3.5" />
                {submitting ? 'Saving…' : 'Add Log'}
              </button>
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-xs font-medium text-slate-700">
                Remark / Field Update
              </label>
              <span className="font-mono text-[11px] tabular-nums text-slate-400">
                {remark.length}/1500
              </span>
            </div>
            <textarea
              rows={2}
              maxLength={1500}
              placeholder="e.g., Heavy rain halted cellar excavation from 13:00–17:00. Backfill crew mobilized for access road compaction."
              value={remark}
              onChange={(e) => setRemark(e.target.value)}
              className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 resize-y min-h-[60px]"
            />
          </div>

          {error && <p className="text-xs text-red-700">{error}</p>}
        </form>
      ) : (
        <div className="px-5 sm:px-6 py-2.5 bg-slate-50/70 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
          <span>
            {isPreview
              ? 'Save this reference pad to your workspace to record daily log remarks.'
              : isSignedIn
                ? 'Read-only view — only the pad owner or an approved editor can add daily log remarks while the pad is open.'
                : 'Sign in with Google as the pad owner or an approved editor to add daily log remarks.'}
          </span>
          {!isSignedIn && !isPreview && (
            <button
              type="button"
              onClick={onRequireSignIn}
              className="font-semibold theme-link hover:underline whitespace-nowrap"
            >
              Sign in to log
            </button>
          )}
        </div>
      )}

      {/* Recorded Log Timeline */}
      {loading ? (
        <div className="p-6 text-xs text-slate-400">Loading daily log remarks…</div>
      ) : filteredLogs.length === 0 ? (
        <div className="p-8 text-center text-xs text-slate-500">
          {logs.length === 0
            ? 'No daily log remarks recorded for this well pad yet.'
            : 'No log entries match your filter.'}
        </div>
      ) : (
        <div className="divide-y divide-slate-100 max-h-[420px] overflow-y-auto">
          {filteredLogs.map((entry) => {
            const isEditing = editingId === entry.id;
            const isConfirmingDelete = confirmDeleteId === entry.id;
            const catMeta = getLogCategoryMeta(entry.category);

            return (
              <div
                key={entry.id}
                className="px-5 sm:px-6 py-3.5 hover:bg-slate-50/70 transition-colors"
              >
                {isEditing ? (
                  <div className="space-y-2.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        type="date"
                        value={editDate}
                        onChange={(e) => setEditDate(e.target.value)}
                        className="px-2.5 py-1.5 text-xs font-mono border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                      />
                      <select
                        value={editCategory}
                        onChange={(e) => setEditCategory(e.target.value as DailyLogCategory | '')}
                        className="px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                      >
                        <option value="">No tag</option>
                        {LOG_CATEGORIES.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.label}
                          </option>
                        ))}
                      </select>
                      <input
                        type="number"
                        step="0.5"
                        min={0}
                        max={24}
                        placeholder="Lost hrs"
                        value={editLostHoursStr}
                        onChange={(e) => setEditLostHoursStr(e.target.value)}
                        className="w-24 px-2.5 py-1.5 text-xs font-mono tabular-nums border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                      />
                      <span className="font-mono text-[11px] tabular-nums text-slate-400">
                        {editRemark.length}/1500
                      </span>
                    </div>
                    <textarea
                      rows={3}
                      maxLength={1500}
                      value={editRemark}
                      onChange={(e) => setEditRemark(e.target.value)}
                      className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 resize-y"
                    />
                    <div className="flex items-center justify-end gap-2">
                      <button
                        type="button"
                        disabled={submitting}
                        onClick={() => setEditingId(null)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-600 bg-white border border-slate-200 rounded-md hover:bg-slate-50"
                      >
                        <X className="w-3.5 h-3.5" /> Cancel
                      </button>
                      <button
                        type="button"
                        disabled={submitting || !editRemark.trim()}
                        onClick={() => void handleSaveEdit(entry.id)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium theme-btn-primary rounded-md disabled:opacity-50"
                      >
                        <Check className="w-3.5 h-3.5" /> Save
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="flex flex-col sm:flex-row sm:items-start gap-2 sm:gap-5">
                    <div className="sm:w-40 shrink-0 flex sm:flex-col items-center sm:items-start gap-2 sm:gap-1">
                      <span className="inline-flex items-center gap-1.5 font-mono text-xs font-semibold tabular-nums text-slate-900">
                        <CalendarDays className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        {formatFullDate(entry.logDate)}
                      </span>
                      <div className="flex flex-wrap items-center gap-1.5">
                        {catMeta && (
                          <span className={`px-1.5 py-0.5 text-[10px] font-semibold border rounded-sm ${catMeta.style}`}>
                            {catMeta.label}
                          </span>
                        )}
                        {typeof entry.lostHours === 'number' && entry.lostHours > 0 && (
                          <span className="font-mono text-[10px] font-semibold tabular-nums text-amber-800 bg-amber-50 border border-amber-200 px-1.5 py-0.5 rounded-sm">
                            {entry.lostHours.toFixed(1)}h lost
                          </span>
                        )}
                      </div>
                      {entry.authorName && (
                        <span className="text-[11px] text-slate-500 truncate max-w-[155px]">
                          {entry.authorName}
                        </span>
                      )}
                    </div>

                    <p className="flex-1 text-xs sm:text-[13px] leading-relaxed text-slate-800 whitespace-pre-wrap break-words min-w-0">
                      {entry.remark}
                    </p>

                    {isEditable && (
                      <div className="flex items-center gap-1 shrink-0 self-end sm:self-start">
                        {isConfirmingDelete ? (
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={submitting}
                              onClick={() => void handleDelete(entry.id)}
                              className="px-2 py-1 text-[11px] font-medium text-white bg-red-600 hover:bg-red-700 rounded-md"
                            >
                              Delete
                            </button>
                            <button
                              type="button"
                              disabled={submitting}
                              onClick={() => setConfirmDeleteId(null)}
                              className="px-2 py-1 text-[11px] font-medium text-slate-600 bg-white border border-slate-200 hover:bg-slate-50 rounded-md"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <>
                            <button
                              type="button"
                              onClick={() => {
                                setEditingId(entry.id);
                                setEditDate(entry.logDate);
                                setEditRemark(entry.remark);
                                setEditCategory(entry.category || '');
                                setEditLostHoursStr(
                                  typeof entry.lostHours === 'number' ? String(entry.lostHours) : ''
                                );
                                setConfirmDeleteId(null);
                              }}
                              aria-label="Edit log remark"
                              title="Edit remark"
                              className="p-1.5 text-slate-400 hover:text-blue-700 hover:bg-blue-50 rounded-md transition-colors"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(entry.id)}
                              aria-label="Delete log remark"
                              title="Delete remark"
                              className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-md transition-colors"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
