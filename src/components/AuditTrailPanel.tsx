import { History } from 'lucide-react';
import { formatLastUpdated, toTimestampMs } from '../lib/dates';
import type { AuditAction, AuditEntry } from '../types/wellpad';

interface AuditTrailPanelProps {
  entries: AuditEntry[];
  loading: boolean;
  isPreview: boolean;
}

const ACTION_LABELS: Record<AuditAction, string> = {
  matrix_saved: 'Matrix Updated',
  wbs_added: 'WBS Added',
  wbs_updated: 'WBS Edited',
  wbs_deleted: 'WBS Deleted',
  params_updated: 'Parameters Edited',
  cost_updated: 'Cost Ledger',
  milestone_updated: 'Milestone Updated',
  log_updated: 'Daily Log',
  pad_reopened: 'Pad Reopened',
};

export function AuditTrailPanel({ entries, loading, isPreview }: AuditTrailPanelProps) {
  return (
    <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
      <div className="px-5 sm:px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-base font-semibold text-slate-900">
            Change History / Audit Trail
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Chronological record of who updated progress matrices, WBS weights, parameters, costs, milestones, or logs.
          </p>
        </div>
        <span className="font-mono text-xs tabular-nums text-slate-500 whitespace-nowrap">
          {entries.length} {entries.length === 1 ? 'event' : 'events'}
        </span>
      </div>

      {isPreview ? (
        <div className="p-6 text-xs text-slate-500">
          Save this reference pad to your workspace to track edit history across collaborators.
        </div>
      ) : loading ? (
        <div className="p-6 text-xs text-slate-400">Loading change history…</div>
      ) : entries.length === 0 ? (
        <div className="p-6 text-center text-xs text-slate-500 flex items-center justify-center gap-2">
          <History className="w-4 h-4 text-slate-300" />
          No changes logged yet. Future edits by owners and approved editors will appear here automatically.
        </div>
      ) : (
        <div className="divide-y divide-slate-100 max-h-[300px] overflow-y-auto">
          {entries.slice(0, 40).map((entry) => {
            const ts = toTimestampMs(entry.createdAt);
            return (
              <div
                key={entry.id}
                className="px-5 sm:px-6 py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-xs hover:bg-slate-50/70"
              >
                <div className="flex flex-wrap items-center gap-2 min-w-0">
                  <span className="px-1.5 py-0.5 text-[10px] font-semibold bg-slate-100 text-slate-700 border border-slate-200 rounded-sm whitespace-nowrap">
                    {ACTION_LABELS[entry.action] || entry.action}
                  </span>
                  <span className="text-slate-800 truncate">{entry.summary}</span>
                </div>
                <div className="flex items-center gap-2 text-[11px] text-slate-500 shrink-0 whitespace-nowrap">
                  <span className="font-medium text-slate-700">
                    {entry.actorName || 'Authorized editor'}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">
                    {ts !== null ? formatLastUpdated(ts) : 'Just now'}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
