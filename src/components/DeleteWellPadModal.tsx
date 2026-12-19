import { AlertTriangle, Trash2, X } from 'lucide-react';
import type { WellPad } from '../types/wellpad';

interface DeleteWellPadModalProps {
  pad: WellPad | null;
  progressPct?: number;
  isDeleting: boolean;
  onCancel: () => void;
  onConfirm: (pad: WellPad) => void;
}

export function DeleteWellPadModal({
  pad,
  progressPct,
  isDeleting,
  onCancel,
  onConfirm,
}: DeleteWellPadModalProps) {
  if (!pad) return null;

  const displayedPct = progressPct ?? pad.actualProgressPct;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/50 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="delete-pad-title"
    >
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-md overflow-hidden">
        <div className="flex items-start justify-between gap-3 px-6 py-4 border-b border-slate-200">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-lg bg-red-50 text-red-700 shrink-0">
              <AlertTriangle className="w-4 h-4" />
            </div>
            <div>
              <h2 id="delete-pad-title" className="font-display text-base font-semibold text-slate-900">
                Delete well pad?
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">This action cannot be undone.</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onCancel}
            disabled={isDeleting}
            aria-label="Close modal"
            className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg hover:bg-slate-100 disabled:opacity-50"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-6 py-5 space-y-4">
          <p className="text-sm text-slate-600 leading-relaxed">
            Permanently remove <strong className="font-semibold text-slate-900">{pad.name}</strong> and all of its
            WBS activities and daily progress records from your cloud workspace.
          </p>

          <div className="bg-slate-50 border border-slate-200 rounded-lg p-3.5 text-xs space-y-1">
            <div className="flex items-center justify-between gap-2">
              <span className="text-slate-500">Pad Code</span>
              <span className="font-mono font-semibold text-slate-900">{pad.code}</span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-slate-500">Actual Earned</span>
              <span className="font-mono tabular-nums text-slate-900">{displayedPct.toFixed(1)}%</span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-slate-500">WBS Activities</span>
              <span className="font-mono tabular-nums text-slate-900">{pad.activityCount}</span>
            </div>
          </div>
        </div>

        <div className="flex items-center justify-end gap-2.5 px-6 py-4 bg-slate-50 border-t border-slate-200">
          <button
            type="button"
            onClick={onCancel}
            disabled={isDeleting}
            className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-100 transition-colors disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => onConfirm(pad)}
            disabled={isDeleting}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-red-600 rounded-lg hover:bg-red-700 transition-colors disabled:bg-red-400"
          >
            <Trash2 className="w-3.5 h-3.5" />
            {isDeleting ? 'Deleting…' : 'Delete Well Pad'}
          </button>
        </div>
      </div>
    </div>
  );
}
