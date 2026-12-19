import { useEffect, useState } from 'react';
import { Copy, RotateCcw, Save, Trash2 } from 'lucide-react';
import type { PadAnalytics, WellPad, WellPadStatus } from '../types/wellpad';

interface ParametersViewProps {
  pad: WellPad;
  analytics: PadAnalytics;
  isEditable: boolean;
  isSignedIn: boolean;
  isSaving: boolean;
  onSaveParams: (updates: Partial<WellPad>) => Promise<void>;
  onReopenPad: () => Promise<void>;
  onDuplicatePad: () => Promise<void>;
  onDeletePad: () => Promise<void>;
  onRequireSignIn: () => void;
}

export function ParametersView({
  pad,
  analytics,
  isEditable,
  isSignedIn,
  isSaving,
  onSaveParams,
  onReopenPad,
  onDuplicatePad,
  onDeletePad,
  onRequireSignIn,
}: ParametersViewProps) {
  const [form, setForm] = useState({
    name: pad.name,
    code: pad.code,
    field: pad.field,
    contractor: pad.contractor,
    rigName: pad.rigName,
    targetDepth: pad.targetDepth,
    wellCount: pad.wellCount,
    budgetUsd: pad.budgetUsd,
    startDate: pad.startDate,
    endDate: pad.endDate,
    reportingDate: pad.reportingDate,
    status: pad.status,
    notes: pad.notes,
  });
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [savedNotice, setSavedNotice] = useState('');

  useEffect(() => {
    setForm({
      name: pad.name,
      code: pad.code,
      field: pad.field,
      contractor: pad.contractor,
      rigName: pad.rigName,
      targetDepth: pad.targetDepth,
      wellCount: pad.wellCount,
      budgetUsd: pad.budgetUsd,
      startDate: pad.startDate,
      endDate: pad.endDate,
      reportingDate: pad.reportingDate,
      status: pad.status,
      notes: pad.notes,
    });
    setConfirmDelete(false);
  }, [pad]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isEditable) {
      if (pad.isPreview) onRequireSignIn();
      return;
    }
    await onSaveParams({
      ...form,
      wellCount: Math.max(1, Math.min(50, Number(form.wellCount) || 1)),
      budgetUsd: Math.max(0, Number(form.budgetUsd) || 0),
    });
    setSavedNotice('Parameters updated.');
    window.setTimeout(() => setSavedNotice(''), 2500);
  };

  return (
    <div className="space-y-6 max-w-4xl">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-200 pb-4">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-slate-900">
            Project Parameters
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Configure well pad metadata, schedule baseline dates, and active reporting cut-off date.
          </p>
        </div>

        {pad.status === 'completed' && !pad.isPreview && (
          <button
            type="button"
            onClick={() => void onReopenPad()}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-amber-800 bg-amber-50 border border-amber-200 rounded-lg hover:bg-amber-100"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Reopen Well Pad
          </button>
        )}
      </div>

      <form onSubmit={handleSubmit} className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-5">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Well Pad Name</label>
            <input
              type="text"
              disabled={!isEditable}
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg disabled:bg-slate-50 disabled:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Pad Code</label>
            <input
              type="text"
              disabled={!isEditable}
              value={form.code}
              onChange={(e) => setForm({ ...form, code: e.target.value })}
              className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg disabled:bg-slate-50 disabled:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Field / Basin</label>
            <input
              type="text"
              disabled={!isEditable}
              value={form.field}
              onChange={(e) => setForm({ ...form, field: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg disabled:bg-slate-50 disabled:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Civil Contractor</label>
            <input
              type="text"
              disabled={!isEditable}
              value={form.contractor}
              onChange={(e) => setForm({ ...form, contractor: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg disabled:bg-slate-50 disabled:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Target Drilling Rig</label>
            <input
              type="text"
              disabled={!isEditable}
              value={form.rigName}
              onChange={(e) => setForm({ ...form, rigName: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg disabled:bg-slate-50 disabled:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Target Depth</label>
            <input
              type="text"
              disabled={!isEditable}
              value={form.targetDepth}
              onChange={(e) => setForm({ ...form, targetDepth: e.target.value })}
              className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg disabled:bg-slate-50 disabled:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Planned Wells</label>
            <input
              type="number"
              min={1}
              max={50}
              disabled={!isEditable}
              value={form.wellCount}
              onChange={(e) => setForm({ ...form, wellCount: Number(e.target.value) })}
              className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-200 rounded-lg disabled:bg-slate-50 disabled:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Budget (USD)</label>
            <input
              type="number"
              min={0}
              step={10000}
              disabled={!isEditable}
              value={form.budgetUsd}
              onChange={(e) => setForm({ ...form, budgetUsd: Number(e.target.value) })}
              className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-200 rounded-lg disabled:bg-slate-50 disabled:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>
        </div>

        <div className="pt-4 border-t border-slate-200 grid grid-cols-1 sm:grid-cols-4 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Plan Start</label>
            <input
              type="date"
              disabled={!isEditable}
              value={form.startDate}
              onChange={(e) => setForm({ ...form, startDate: e.target.value })}
              className="w-full px-3 py-2 text-xs font-mono border border-slate-200 rounded-lg disabled:bg-slate-50 focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Plan Finish</label>
            <input
              type="date"
              disabled={!isEditable}
              value={form.endDate}
              onChange={(e) => setForm({ ...form, endDate: e.target.value })}
              className="w-full px-3 py-2 text-xs font-mono border border-slate-200 rounded-lg disabled:bg-slate-50 focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-amber-800 mb-1">Reporting Cut-off</label>
            <input
              type="date"
              disabled={!isEditable}
              value={form.reportingDate}
              onChange={(e) => setForm({ ...form, reportingDate: e.target.value })}
              className="w-full px-3 py-2 text-xs font-mono border border-amber-300 bg-amber-50/40 rounded-lg disabled:bg-slate-50 focus:outline-none focus:ring-2 focus:ring-amber-500"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Status</label>
            <select
              disabled={!isEditable}
              value={form.status}
              onChange={(e) => setForm({ ...form, status: e.target.value as WellPadStatus })}
              className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white disabled:bg-slate-50 focus:outline-none focus:ring-2 focus:ring-blue-600"
            >
              <option value="planning">Planning</option>
              <option value="active">Active</option>
              <option value="on_hold">On Hold</option>
              <option value="completed">Completed</option>
            </select>
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">Site Notes & Constraints</label>
          <textarea
            rows={3}
            disabled={!isEditable}
            value={form.notes}
            onChange={(e) => setForm({ ...form, notes: e.target.value })}
            className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg disabled:bg-slate-50 focus:outline-none focus:ring-2 focus:ring-blue-600"
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
          <div className="text-xs text-slate-500">
            Total WBS scope weighting:{' '}
            <strong className={`font-mono ${Math.abs(analytics.totalWeight - 100) < 0.05 ? 'text-emerald-700' : 'text-amber-700'}`}>
              {analytics.totalWeight.toFixed(1)}%
            </strong>
            {savedNotice && <span className="ml-3 text-emerald-700 font-medium">{savedNotice}</span>}
          </div>

          <button
            type="submit"
            disabled={isSaving || (pad.status === 'completed' && !pad.isPreview)}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:bg-slate-300 transition-colors"
          >
            <Save className="w-4 h-4" />
            {pad.isPreview ? 'Sign in to save changes' : isSaving ? 'Saving…' : 'Save Parameters'}
          </button>
        </div>
      </form>

      {/* Secondary Lifecycle Actions */}
      {isSignedIn && (
        <section className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h2 className="font-display text-sm font-semibold text-slate-900">Pad Actions</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Clone this schedule structure into a new well pad or permanently remove this record.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void onDuplicatePad()}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50"
            >
              <Copy className="w-3.5 h-3.5" />
              Duplicate to Cloud
            </button>

            {!pad.isPreview && !confirmDelete && (
              <button
                type="button"
                onClick={() => setConfirmDelete(true)}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-red-700 bg-white border border-red-200 rounded-lg hover:bg-red-50"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Delete Pad
              </button>
            )}

            {!pad.isPreview && confirmDelete && (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void onDeletePad()}
                  className="px-3 py-2 text-xs font-medium text-white bg-red-600 rounded-lg hover:bg-red-700"
                >
                  Confirm Delete
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDelete(false)}
                  className="px-2.5 py-2 text-xs font-medium text-slate-600 hover:text-slate-900"
                >
                  Cancel
                </button>
              </div>
            )}
          </div>
        </section>
      )}
    </div>
  );
}
