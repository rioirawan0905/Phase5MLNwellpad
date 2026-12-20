import { useEffect, useState } from 'react';
import { Check, Flag, Pencil, Plus, Trash2, X } from 'lucide-react';
import { diffDays, formatFullDate } from '../lib/dates';
import type { MilestoneInput } from '../lib/firestoreService';
import type { MilestoneStatus, PadMilestone, WellPad } from '../types/wellpad';

interface MilestonesPanelProps {
  pad: WellPad;
  milestones: PadMilestone[];
  loading: boolean;
  isEditable: boolean;
  isSignedIn: boolean;
  onAddMilestone: (input: MilestoneInput) => Promise<void>;
  onSeedDefaults: () => Promise<void>;
  onUpdateMilestone: (milestoneId: string, input: MilestoneInput) => Promise<void>;
  onDeleteMilestone: (milestoneId: string) => Promise<void>;
  onRequireSignIn: () => void;
}

const STATUS_META: Record<MilestoneStatus, { label: string; style: string }> = {
  completed: { label: 'Completed', style: 'text-emerald-800 bg-emerald-50 border-emerald-200' },
  in_progress: { label: 'In Progress', style: 'text-blue-800 bg-blue-50 border-blue-200' },
  delayed: { label: 'Delayed', style: 'text-red-800 bg-red-50 border-red-200' },
  pending: { label: 'Pending', style: 'text-slate-700 bg-slate-100 border-slate-200' },
};

function computeGateDelta(ms: PadMilestone, referenceDate: string): { label: string; tone: string } {
  if (ms.actualDate) {
    const varDays = diffDays(ms.targetDate, ms.actualDate);
    if (varDays === 0) return { label: 'Hit target', tone: 'text-emerald-700' };
    return varDays > 0
      ? { label: `+${varDays}d late`, tone: 'text-red-700' }
      : { label: `${varDays}d early`, tone: 'text-emerald-700' };
  }
  if (ms.forecastDate) {
    const slip = diffDays(ms.targetDate, ms.forecastDate);
    if (slip === 0) return { label: 'On target', tone: 'text-emerald-700' };
    return slip > 0
      ? { label: `+${slip}d slip`, tone: 'text-amber-700' }
      : { label: `${slip}d ahead`, tone: 'text-emerald-700' };
  }
  const remaining = diffDays(referenceDate, ms.targetDate);
  if (ms.status === 'completed') return { label: 'Completed', tone: 'text-emerald-700' };
  if (remaining < 0) return { label: `${Math.abs(remaining)}d overdue`, tone: 'text-red-700' };
  if (remaining === 0) return { label: 'Due today', tone: 'text-amber-700' };
  return { label: `${remaining}d left`, tone: 'text-slate-600' };
}

export function MilestonesPanel({
  pad,
  milestones,
  loading,
  isEditable,
  isSignedIn,
  onAddMilestone,
  onSeedDefaults,
  onUpdateMilestone,
  onDeleteMilestone,
  onRequireSignIn,
}: MilestonesPanelProps) {
  const [title, setTitle] = useState('');
  const [targetDate, setTargetDate] = useState(pad.endDate || pad.reportingDate);
  const [forecastDate, setForecastDate] = useState('');
  const [actualDate, setActualDate] = useState('');
  const [status, setStatus] = useState<MilestoneStatus>('pending');
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState<MilestoneInput | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  useEffect(() => {
    setTargetDate(pad.endDate || pad.reportingDate);
    setEditingId(null);
    setEditDraft(null);
    setConfirmDeleteId(null);
    setError('');
  }, [pad.id, pad.endDate, pad.reportingDate]);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!title.trim()) {
      setError('Enter a milestone name.');
      return;
    }
    setSubmitting(true);
    try {
      await onAddMilestone({
        title: title.trim(),
        targetDate,
        ...(forecastDate ? { forecastDate } : {}),
        ...(actualDate ? { actualDate } : {}),
        status: actualDate ? 'completed' : status,
        sortOrder: milestones.length + 1,
        ...(note.trim() ? { note: note.trim() } : {}),
      });
      setTitle('');
      setForecastDate('');
      setActualDate('');
      setStatus('pending');
      setNote('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to add milestone.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSeed = async () => {
    setSubmitting(true);
    setError('');
    try {
      await onSeedDefaults();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load standard gates.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSaveEdit = async (id: string) => {
    if (!editDraft || !editDraft.title.trim()) {
      setError('Milestone title cannot be empty.');
      return;
    }
    setSubmitting(true);
    setError('');
    try {
      await onUpdateMilestone(id, {
        ...editDraft,
        title: editDraft.title.trim(),
        status: editDraft.actualDate ? 'completed' : editDraft.status,
      });
      setEditingId(null);
      setEditDraft(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update milestone.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (id: string) => {
    setSubmitting(true);
    try {
      await onDeleteMilestone(id);
      setConfirmDeleteId(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to delete milestone.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
      <div className="px-5 sm:px-6 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h2 className="font-display text-base font-semibold text-slate-900">
            Milestone &amp; Rig-Ready Tracker
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Track key gate dates (Platform Ready, Cellar Complete, Rig Move-In, Spud Date) with automatic countdown or slip vs. target.
          </p>
        </div>
        <div className="flex items-center gap-2">
          {isEditable && milestones.length === 0 && (
            <button
              type="button"
              disabled={submitting}
              onClick={() => void handleSeed()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg whitespace-nowrap"
            >
              <Flag className="w-3.5 h-3.5" />
              Load standard gates
            </button>
          )}
          <span className="font-mono text-xs tabular-nums text-slate-500 whitespace-nowrap">
            {milestones.filter((m) => m.status === 'completed').length} / {milestones.length} complete
          </span>
        </div>
      </div>

      {/* Add form */}
      {isEditable ? (
        <form onSubmit={handleAdd} className="px-5 sm:px-6 py-3.5 bg-slate-50/70 border-b border-slate-200 space-y-2.5">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5 items-end">
            <div className="md:col-span-3">
              <label className="block text-xs font-medium text-slate-700 mb-1">Gate Name</label>
              <input
                type="text"
                maxLength={80}
                placeholder="e.g., Rig Move-In"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="w-full px-2.5 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
            <div className="md:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">Target Date</label>
              <input
                type="date"
                required
                value={targetDate}
                onChange={(e) => setTargetDate(e.target.value)}
                className="w-full px-2 py-2 text-xs font-mono bg-white border border-slate-200 rounded-lg"
              />
            </div>
            <div className="md:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">Forecast (opt.)</label>
              <input
                type="date"
                value={forecastDate}
                onChange={(e) => setForecastDate(e.target.value)}
                className="w-full px-2 py-2 text-xs font-mono bg-white border border-slate-200 rounded-lg"
              />
            </div>
            <div className="md:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">Actual (opt.)</label>
              <input
                type="date"
                value={actualDate}
                onChange={(e) => setActualDate(e.target.value)}
                className="w-full px-2 py-2 text-xs font-mono bg-white border border-slate-200 rounded-lg"
              />
            </div>
            <div className="md:col-span-1">
              <label className="block text-xs font-medium text-slate-700 mb-1">Status</label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as MilestoneStatus)}
                className="w-full px-1.5 py-2 text-xs bg-white border border-slate-200 rounded-lg"
              >
                <option value="pending">Pending</option>
                <option value="in_progress">Active</option>
                <option value="delayed">Delayed</option>
                <option value="completed">Done</option>
              </select>
            </div>
            <div className="md:col-span-2 flex md:justify-end">
              <button
                type="submit"
                disabled={submitting || !title.trim()}
                className="w-full md:w-auto inline-flex items-center justify-center gap-1 px-3 py-2 text-xs font-medium theme-btn-primary rounded-lg disabled:opacity-50 whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                Add Gate
              </button>
            </div>
          </div>
          {error && <p className="text-xs text-red-700">{error}</p>}
        </form>
      ) : (
        <div className="px-5 sm:px-6 py-2.5 bg-slate-50/70 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
          <span>
            {pad.isPreview
              ? 'Save this reference pad to your workspace to track rig-readiness milestones.'
              : isSignedIn
                ? 'Read-only view — only the pad owner or an approved editor can edit milestones.'
                : 'Sign in with Google as the pad owner or an approved editor to edit milestones.'}
          </span>
          {!isSignedIn && !pad.isPreview && (
            <button type="button" onClick={onRequireSignIn} className="font-semibold theme-link hover:underline whitespace-nowrap">
              Sign in to edit
            </button>
          )}
        </div>
      )}

      {/* Milestones table */}
      {loading ? (
        <div className="p-6 text-xs text-slate-400">Loading rig-readiness milestones…</div>
      ) : milestones.length === 0 ? (
        <div className="p-6 text-center text-xs text-slate-500">
          No milestones defined yet.{isEditable ? ' Click “Load standard gates” above to seed the 6 standard well pad gates.' : ''}
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-left text-slate-500">
                <th className="py-2.5 px-5 sm:px-6">Milestone Gate</th>
                <th className="py-2.5 px-3">Target</th>
                <th className="py-2.5 px-3">Forecast</th>
                <th className="py-2.5 px-3">Actual</th>
                <th className="py-2.5 px-3">Status</th>
                <th className="py-2.5 px-3 text-right">Countdown / Slip</th>
                {isEditable && <th className="py-2.5 px-5 sm:px-6 text-right w-24">Actions</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {milestones.map((ms) => {
                const isEditing = editingId === ms.id && editDraft !== null;
                const isConfirmingDelete = confirmDeleteId === ms.id;
                const delta = computeGateDelta(ms, pad.reportingDate);
                const meta = STATUS_META[ms.status];

                return (
                  <tr key={ms.id} className="hover:bg-slate-50/70">
                    {isEditing && editDraft ? (
                      <>
                        <td className="py-2 px-5 sm:px-6">
                          <input
                            type="text"
                            maxLength={80}
                            value={editDraft.title}
                            onChange={(e) => setEditDraft({ ...editDraft, title: e.target.value })}
                            className="w-full px-2 py-1 text-xs border border-slate-200 rounded"
                          />
                        </td>
                        <td className="py-2 px-3">
                          <input
                            type="date"
                            value={editDraft.targetDate}
                            onChange={(e) => setEditDraft({ ...editDraft, targetDate: e.target.value })}
                            className="px-2 py-1 text-xs font-mono border border-slate-200 rounded"
                          />
                        </td>
                        <td className="py-2 px-3">
                          <input
                            type="date"
                            value={editDraft.forecastDate || ''}
                            onChange={(e) => setEditDraft({ ...editDraft, forecastDate: e.target.value || undefined })}
                            className="px-2 py-1 text-xs font-mono border border-slate-200 rounded"
                          />
                        </td>
                        <td className="py-2 px-3">
                          <input
                            type="date"
                            value={editDraft.actualDate || ''}
                            onChange={(e) => setEditDraft({ ...editDraft, actualDate: e.target.value || undefined })}
                            className="px-2 py-1 text-xs font-mono border border-slate-200 rounded"
                          />
                        </td>
                        <td className="py-2 px-3">
                          <select
                            value={editDraft.status}
                            onChange={(e) => setEditDraft({ ...editDraft, status: e.target.value as MilestoneStatus })}
                            className="px-2 py-1 text-xs bg-white border border-slate-200 rounded"
                          >
                            <option value="pending">Pending</option>
                            <option value="in_progress">In Progress</option>
                            <option value="delayed">Delayed</option>
                            <option value="completed">Completed</option>
                          </select>
                        </td>
                        <td className="py-2 px-3 text-right text-slate-400">—</td>
                        <td className="py-2 px-5 sm:px-6 text-right">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              disabled={submitting}
                              onClick={() => void handleSaveEdit(ms.id)}
                              className="p-1 text-emerald-700 hover:bg-emerald-50 rounded"
                              aria-label="Save milestone"
                            >
                              <Check className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => { setEditingId(null); setEditDraft(null); }}
                              className="p-1 text-slate-500 hover:bg-slate-100 rounded"
                              aria-label="Cancel milestone edit"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </>
                    ) : (
                      <>
                        <td className="py-2.5 px-5 sm:px-6 font-medium text-slate-900">
                          <span className="inline-flex items-center gap-2">
                            <Flag className={`w-3.5 h-3.5 shrink-0 ${ms.status === 'completed' ? 'text-emerald-600' : ms.status === 'delayed' ? 'text-red-600' : 'text-slate-400'}`} />
                            {ms.title}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 font-mono tabular-nums text-slate-700 whitespace-nowrap">
                          {formatFullDate(ms.targetDate)}
                        </td>
                        <td className="py-2.5 px-3 font-mono tabular-nums text-slate-600 whitespace-nowrap">
                          {ms.forecastDate ? formatFullDate(ms.forecastDate) : '—'}
                        </td>
                        <td className="py-2.5 px-3 font-mono tabular-nums text-slate-900 font-medium whitespace-nowrap">
                          {ms.actualDate ? formatFullDate(ms.actualDate) : '—'}
                        </td>
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          <span className={`px-2 py-0.5 text-[11px] font-medium border rounded-sm ${meta.style}`}>
                            {meta.label}
                          </span>
                        </td>
                        <td className={`py-2.5 px-3 text-right font-mono font-semibold tabular-nums whitespace-nowrap ${delta.tone}`}>
                          {delta.label}
                        </td>
                        {isEditable && (
                          <td className="py-2.5 px-5 sm:px-6 text-right whitespace-nowrap">
                            {isConfirmingDelete ? (
                              <div className="inline-flex items-center gap-1">
                                <button
                                  type="button"
                                  disabled={submitting}
                                  onClick={() => void handleDelete(ms.id)}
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
                                    setEditingId(ms.id);
                                    setEditDraft({
                                      title: ms.title,
                                      targetDate: ms.targetDate,
                                      forecastDate: ms.forecastDate,
                                      actualDate: ms.actualDate,
                                      status: ms.status,
                                      sortOrder: ms.sortOrder,
                                      note: ms.note,
                                    });
                                    setConfirmDeleteId(null);
                                  }}
                                  className="p-1 text-slate-400 hover:text-blue-700 hover:bg-blue-50 rounded"
                                  aria-label="Edit milestone"
                                >
                                  <Pencil className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(ms.id)}
                                  className="p-1 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded"
                                  aria-label="Delete milestone"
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
