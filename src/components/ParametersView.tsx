import { useEffect, useState } from 'react';
import { Copy, RotateCcw, Save, Trash2, UserPlus, Users } from 'lucide-react';
import type { PadAnalytics, PadEditor, WellPad, WellPadStatus } from '../types/wellpad';

interface ParametersViewProps {
  pad: WellPad;
  analytics: PadAnalytics;
  isEditable: boolean;
  isOwner: boolean;
  isEditor: boolean;
  isSignedIn: boolean;
  ownerEmail?: string | null;
  editors: PadEditor[];
  loadingEditors: boolean;
  isSaving: boolean;
  onSaveParams: (updates: Partial<WellPad>) => Promise<void>;
  onReopenPad: () => Promise<void>;
  onDuplicatePad: () => Promise<void>;
  onDeletePad: () => Promise<void>;
  onAddEditor: (email: string, label: string) => Promise<void>;
  onRemoveEditor: (editorKey: string) => Promise<void>;
  onRequireSignIn: () => void;
}

export function ParametersView({
  pad,
  analytics,
  isEditable,
  isOwner,
  isEditor,
  isSignedIn,
  ownerEmail,
  editors,
  loadingEditors,
  isSaving,
  onSaveParams,
  onReopenPad,
  onDuplicatePad,
  onDeletePad,
  onAddEditor,
  onRemoveEditor,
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
  const [savedNotice, setSavedNotice] = useState('');
  const [editorEmail, setEditorEmail] = useState('');
  const [editorLabel, setEditorLabel] = useState('');
  const [editorError, setEditorError] = useState('');
  const [editorBusy, setEditorBusy] = useState(false);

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
  }, [pad]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isEditable) {
      if (pad.isPreview || !isSignedIn) onRequireSignIn();
      return;
    }

    const payload: Partial<WellPad> = {
      name: form.name,
      code: form.code,
      field: form.field,
      contractor: form.contractor,
      rigName: form.rigName,
      targetDepth: form.targetDepth,
      wellCount: Math.max(1, Math.min(50, Number(form.wellCount) || 1)),
      budgetUsd: Math.max(0, Number(form.budgetUsd) || 0),
      startDate: form.startDate,
      endDate: form.endDate,
      reportingDate: form.reportingDate,
      notes: form.notes,
    };

    // Only the pad owner can transition lifecycle status (enforced in Firestore rules)
    if (isOwner) {
      payload.status = form.status;
    }

    await onSaveParams(payload);
    setSavedNotice('Parameters updated.');
    window.setTimeout(() => setSavedNotice(''), 2500);
  };

  const handleAddEditorSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setEditorError('');
    const normalized = editorEmail.trim().toLowerCase();
    if (!normalized || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized)) {
      setEditorError('Enter a valid Google email address.');
      return;
    }
    if (ownerEmail && normalized === ownerEmail.trim().toLowerCase()) {
      setEditorError('You are already the owner of this well pad.');
      return;
    }
    if (editors.some((ed) => ed.email.toLowerCase() === normalized)) {
      setEditorError('This email already has editor access.');
      return;
    }

    setEditorBusy(true);
    try {
      await onAddEditor(normalized, editorLabel.trim());
      setEditorEmail('');
      setEditorLabel('');
    } catch (err) {
      setEditorError(err instanceof Error ? err.message : 'Unable to add editor.');
    } finally {
      setEditorBusy(false);
    }
  };

  const handleRemove = async (editorKey: string) => {
    setEditorError('');
    setEditorBusy(true);
    try {
      await onRemoveEditor(editorKey);
    } catch (err) {
      setEditorError(err instanceof Error ? err.message : 'Unable to remove editor.');
    } finally {
      setEditorBusy(false);
    }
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

        {pad.status === 'completed' && !pad.isPreview && isOwner && (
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

      {isEditor && !isOwner && (
        <div className="bg-blue-50/70 border border-blue-200 rounded-xl px-4 py-3 text-xs text-blue-900">
          You have <strong>Editor</strong> access on this well pad. You can update parameters, daily progress, and WBS activities. Changing status, reopening, deleting, and managing team access are restricted to the pad owner.
        </div>
      )}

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
              max={500000000}
              step="any"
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
              disabled={!isEditable || !isOwner}
              value={form.status}
              onChange={(e) => setForm({ ...form, status: e.target.value as WellPadStatus })}
              className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white disabled:bg-slate-50 disabled:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-600"
            >
              <option value="planning">Planning</option>
              <option value="active">Active</option>
              <option value="on_hold">On Hold</option>
              <option value="completed">Completed</option>
            </select>
            {isEditor && !isOwner && (
              <p className="text-[11px] text-slate-500 mt-1">Owner only</p>
            )}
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
            disabled={isSaving || (!isEditable && !pad.isPreview && isSignedIn) || (pad.status === 'completed' && !pad.isPreview)}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:bg-slate-300 transition-colors"
          >
            <Save className="w-4 h-4" />
            {pad.isPreview || !isSignedIn
              ? 'Sign in to save changes'
              : !isEditable && pad.status !== 'completed'
              ? 'Read-only access'
              : isSaving
              ? 'Saving…'
              : 'Save Parameters'}
          </button>
        </div>
      </form>

      {/* Owner-only Approved Editors Management */}
      {isOwner && !pad.isPreview && (
        <section className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-4">
          <div className="flex items-start gap-3">
            <Users className="w-4 h-4 text-slate-700 mt-0.5 shrink-0" />
            <div>
              <h2 className="font-display text-sm font-semibold text-slate-900">
                Approved Editors
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Add teammates by Google email so they can update this pad’s daily matrix, WBS activities, and parameters when signed in. Only you can change status, delete the pad, or manage editors.
              </p>
            </div>
          </div>

          <form onSubmit={handleAddEditorSubmit} className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
            <input
              type="email"
              required
              placeholder="teammate@company.com"
              value={editorEmail}
              onChange={(e) => {
                setEditorEmail(e.target.value);
                if (editorError) setEditorError('');
              }}
              className="sm:col-span-6 px-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
            <input
              type="text"
              maxLength={60}
              placeholder="Role / label (optional)"
              value={editorLabel}
              onChange={(e) => setEditorLabel(e.target.value)}
              className="sm:col-span-4 px-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
            <button
              type="submit"
              disabled={editorBusy}
              className="sm:col-span-2 inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-white bg-blue-700 rounded-lg hover:bg-blue-800 disabled:bg-slate-300 whitespace-nowrap shrink-0"
            >
              <UserPlus className="w-3.5 h-3.5" />
              Add
            </button>
          </form>

          {editorError && (
            <p className="text-xs text-red-700 font-medium">{editorError}</p>
          )}

          <div className="border-t border-slate-200 pt-3">
            {loadingEditors ? (
              <p className="text-xs text-slate-400">Loading approved editors…</p>
            ) : editors.length === 0 ? (
              <p className="text-xs text-slate-500">
                No external editors added yet. Only your owner account can currently edit this well pad.
              </p>
            ) : (
              <ul className="divide-y divide-slate-100">
                {editors.map((ed) => (
                  <li key={ed.id} className="flex items-center justify-between gap-3 py-2.5">
                    <div className="min-w-0">
                      <div className="font-mono text-xs font-medium text-slate-900 truncate">
                        {ed.email}
                      </div>
                      <div className="text-[11px] text-slate-500 truncate">
                        {ed.label ? `${ed.label} · Editor` : 'Approved Editor'}
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={editorBusy}
                      onClick={() => void handleRemove(ed.id)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-red-700 bg-white border border-red-200 rounded-md hover:bg-red-50 disabled:opacity-50 whitespace-nowrap shrink-0"
                    >
                      <Trash2 className="w-3 h-3" />
                      Remove
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>
      )}

      {/* Secondary Lifecycle Actions */}
      {isSignedIn && (
        <section className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h2 className="font-display text-sm font-semibold text-slate-900">Pad Actions</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {isOwner
                ? 'Clone this schedule structure into a new well pad or permanently remove this record.'
                : 'Clone this well pad schedule structure into a new well pad owned by your account.'}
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

            {!pad.isPreview && isOwner && (
              <button
                type="button"
                onClick={() => void onDeletePad()}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-red-700 bg-white border border-red-200 rounded-lg hover:bg-red-50"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Delete Pad
              </button>
            )}
          </div>
        </section>
      )}
    </div>
  );
}
