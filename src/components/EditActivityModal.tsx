import { useEffect, useState } from 'react';
import { Save, X } from 'lucide-react';
import { diffDays } from '../lib/dates';
import type { ActivityComputed } from '../types/wellpad';

export interface ActivityMetadataUpdate {
  categoryCode: string;
  categoryName: string;
  code: string;
  name: string;
  planStart: string;
  planFinish: string;
  durationDays: number;
  weighting: number;
  redistributePlan: boolean;
}

interface EditActivityModalProps {
  activity: ActivityComputed | null;
  categories: { code: string; name: string }[];
  isSaving: boolean;
  onClose: () => void;
  onSave: (activityId: string, update: ActivityMetadataUpdate) => Promise<void>;
}

export function EditActivityModal({
  activity,
  categories,
  isSaving,
  onClose,
  onSave,
}: EditActivityModalProps) {
  const [categoryCode, setCategoryCode] = useState('1');
  const [categoryName, setCategoryName] = useState('');
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [planStart, setPlanStart] = useState('');
  const [planFinish, setPlanFinish] = useState('');
  const [weighting, setWeighting] = useState('');
  const [redistributePlan, setRedistributePlan] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!activity) return;
    setCategoryCode(activity.categoryCode);
    setCategoryName(activity.categoryName);
    setCode(activity.code);
    setName(activity.name);
    setPlanStart(activity.planStart);
    setPlanFinish(activity.planFinish);
    setWeighting(String(activity.weighting));
    setRedistributePlan(false);
    setError('');
  }, [activity]);

  useEffect(() => {
    if (!activity) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isSaving) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [activity, isSaving, onClose]);

  if (!activity) return null;

  const durationDays =
    planStart && planFinish && planFinish >= planStart
      ? Math.max(1, diffDays(planStart, planFinish) + 1)
      : 0;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!code.trim() || !name.trim()) {
      setError('Please enter both a WBS code and activity name.');
      return;
    }
    if (!categoryCode.trim() || !categoryName.trim()) {
      setError('Please enter both a category code and name.');
      return;
    }
    if (!planStart || !planFinish || planFinish < planStart) {
      setError('Plan Finish must be on or after Plan Start.');
      return;
    }
    const parsedWt = Number(weighting);
    if (!Number.isFinite(parsedWt) || parsedWt < 0 || parsedWt > 100) {
      setError('Weight (Wt %) must be a number between 0 and 100.');
      return;
    }

    await onSave(activity.id, {
      categoryCode: categoryCode.trim(),
      categoryName: categoryName.trim().toUpperCase(),
      code: code.trim(),
      name: name.trim(),
      planStart,
      planFinish,
      durationDays: Math.max(1, diffDays(planStart, planFinish) + 1),
      weighting: Math.round(parsedWt * 100) / 100,
      redistributePlan,
    });
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div
        className="fixed inset-0 bg-slate-950/45"
        onClick={() => !isSaving && onClose()}
      />
      <form
        onSubmit={handleSubmit}
        role="dialog"
        aria-modal="true"
        aria-labelledby="edit-wbs-title"
        className="relative z-10 w-full max-w-lg bg-white border border-slate-200 rounded-xl shadow-lg overflow-hidden"
      >
        <div className="flex items-start justify-between gap-3 px-5 py-4 border-b border-slate-200">
          <div>
            <h2 id="edit-wbs-title" className="font-display text-base font-semibold text-slate-900">
              Edit WBS Activity
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Update activity details, baseline dates, or weight for{' '}
              <span className="font-mono font-medium text-slate-700">{activity.code}</span>.
            </p>
          </div>
          <button
            type="button"
            disabled={isSaving}
            onClick={onClose}
            aria-label="Close edit modal"
            className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg hover:bg-slate-100"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Category Preset
              </label>
              <select
                value={categories.some((c) => c.code === categoryCode) ? categoryCode : ''}
                onChange={(e) => {
                  const match = categories.find((c) => c.code === e.target.value);
                  if (match) {
                    setCategoryCode(match.code);
                    setCategoryName(match.name);
                  }
                }}
                className="w-full px-2.5 py-2 text-xs border border-slate-200 rounded-lg bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
              >
                <option value="">Custom…</option>
                {categories.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.code}. {c.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Cat. Code
              </label>
              <input
                type="text"
                maxLength={8}
                value={categoryCode}
                onChange={(e) => setCategoryCode(e.target.value)}
                className="w-full px-2.5 py-2 text-xs font-mono border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                WBS Code
              </label>
              <input
                type="text"
                maxLength={16}
                value={code}
                onChange={(e) => setCode(e.target.value)}
                className="w-full px-2.5 py-2 text-xs font-mono border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Category Name
            </label>
            <input
              type="text"
              maxLength={80}
              value={categoryName}
              onChange={(e) => setCategoryName(e.target.value)}
              className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Activity Name
            </label>
            <input
              type="text"
              maxLength={120}
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Plan Start
              </label>
              <input
                type="date"
                value={planStart}
                onChange={(e) => setPlanStart(e.target.value)}
                className="w-full px-2.5 py-2 text-xs font-mono border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Plan Finish
              </label>
              <input
                type="date"
                value={planFinish}
                onChange={(e) => setPlanFinish(e.target.value)}
                className="w-full px-2.5 py-2 text-xs font-mono border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Weight (Wt %)
              </label>
              <input
                type="number"
                step="any"
                min={0}
                max={100}
                value={weighting}
                onChange={(e) => setWeighting(e.target.value)}
                className="w-full px-2.5 py-2 text-xs font-mono tabular-nums border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-50 border border-slate-200 px-3 py-2.5 text-xs">
            <label className="inline-flex items-center gap-2 text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={redistributePlan}
                onChange={(e) => setRedistributePlan(e.target.checked)}
                className="rounded border-slate-300 accent-slate-900"
              />
              <span>Redistribute daily % Plan evenly across new dates &amp; weight</span>
            </label>
            <span className="font-mono tabular-nums text-slate-500">
              Dur: <strong className="text-slate-900">{durationDays > 0 ? `${durationDays}d` : '—'}</strong>
            </span>
          </div>

          {error && <p className="text-xs text-red-700">{error}</p>}
        </div>

        <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2">
          <button
            type="button"
            disabled={isSaving}
            onClick={onClose}
            className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={isSaving}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium theme-btn-primary rounded-lg disabled:opacity-50 transition-colors"
          >
            <Save className="w-3.5 h-3.5" />
            {isSaving ? 'Saving…' : 'Save Changes'}
          </button>
        </div>
      </form>
    </div>
  );
}
