import { useEffect, useMemo, useState } from 'react';
import { CalendarDays, Check, MessageSquarePlus, Pencil, Search, Trash2, X } from 'lucide-react';
import { formatFullDate } from '../lib/dates';
import type { DailyLog } from '../types/wellpad';

interface DailyLogsPanelProps {
  padCode: string;
  defaultDate: string;
  isPreview: boolean;
  isEditable: boolean;
  isSignedIn: boolean;
  logs: DailyLog[];
  loading: boolean;
  onAddLog: (input: { logDate: string; remark: string }) => Promise<void>;
  onUpdateLog: (logId: string, input: { logDate: string; remark: string }) => Promise<void>;
  onDeleteLog: (logId: string) => Promise<void>;
  onRequireSignIn: () => void;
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
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDate, setEditDate] = useState('');
  const [editRemark, setEditRemark] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState('');

  useEffect(() => {
    setLogDate(defaultDate || new Date().toISOString().slice(0, 10));
    setEditingId(null);
    setConfirmDeleteId(null);
    setError('');
  }, [padCode, defaultDate]);

  const filteredLogs = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return logs;
    return logs.filter(
      (l) =>
        l.remark.toLowerCase().includes(q) ||
        l.logDate.includes(q) ||
        (l.authorName || '').toLowerCase().includes(q)
    );
  }, [logs, searchTerm]);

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
    setSubmitting(true);
    try {
      await onAddLog({ logDate, remark: trimmed });
      setRemark('');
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
    setSubmitting(true);
    setError('');
    try {
      await onUpdateLog(logId, { logDate: editDate, remark: trimmed });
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
      <div className="px-5 sm:px-6 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h2 className="font-display text-base font-semibold text-slate-900">
            Daily Log Remarks
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Free-text field notes, weather, rig readiness, or constraint logs recorded by date for {padCode}.
          </p>
        </div>

        <div className="flex items-center gap-3">
          {logs.length > 4 && (
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Filter logs…"
                className="pl-8 pr-2.5 py-1.5 text-xs border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 w-40 sm:w-48"
              />
            </div>
          )}
          <span className="font-mono text-xs tabular-nums text-slate-500 whitespace-nowrap">
            {logs.length} {logs.length === 1 ? 'entry' : 'entries'}
          </span>
        </div>
      </div>

      {/* Entry Form */}
      {isEditable ? (
        <form onSubmit={handleSubmit} className="px-5 sm:px-6 py-4 bg-slate-50/70 border-b border-slate-200 space-y-3">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-start">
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

            <div className="md:col-span-7">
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
                className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 resize-y min-h-[62px]"
              />
            </div>

            <div className="md:col-span-2 md:pt-5 flex md:justify-end">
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
                    <div className="sm:w-36 shrink-0 flex sm:flex-col items-center sm:items-start gap-2 sm:gap-0.5">
                      <span className="inline-flex items-center gap-1.5 font-mono text-xs font-semibold tabular-nums text-slate-900">
                        <CalendarDays className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        {formatFullDate(entry.logDate)}
                      </span>
                      {entry.authorName && (
                        <span className="text-[11px] text-slate-500 truncate max-w-[140px]">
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
