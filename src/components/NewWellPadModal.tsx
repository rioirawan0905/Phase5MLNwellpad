import { useState } from 'react';
import { Plus, Trash2, X } from 'lucide-react';
import { addDays, diffDays } from '../lib/dates';
import { buildShiftedTemplateActivities, distributePlanEvenly } from '../lib/seedData';
import type { CreateWellPadInput } from '../lib/firestoreService';

interface NewWellPadModalProps {
  open: boolean;
  onClose: () => void;
  onCreate: (input: CreateWellPadInput) => Promise<void>;
  isSubmitting: boolean;
}

type TemplateMode = 'standard' | 'reference' | 'custom';

interface DraftCustomRow {
  code: string;
  categoryCode: string;
  categoryName: string;
  name: string;
  planStart: string;
  planFinish: string;
  weighting: number;
}

export function NewWellPadModal({ open, onClose, onCreate, isSubmitting }: NewWellPadModalProps) {
  const [templateMode, setTemplateMode] = useState<TemplateMode>('standard');
  const [name, setName] = useState('Well Pad North-18');
  const [code, setCode] = useState('WP-18');
  const [field, setField] = useState('Central Basin Sector C');
  const [contractor, setContractor] = useState('');
  const [rigName, setRigName] = useState('Rig #32 — 1500 HP');
  const [targetDepth, setTargetDepth] = useState('3,100 m TVD');
  const [wellCount, setWellCount] = useState(4);
  const [budgetUsd, setBudgetUsd] = useState(1800000);
  const [startDate, setStartDate] = useState('2026-12-20');
  const [reportingDate, setReportingDate] = useState('2026-12-20');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState('');

  const [customRows, setCustomRows] = useState<DraftCustomRow[]>([
    { code: '1.1', categoryCode: '1', categoryName: 'WELL PAD PLATFORM', name: 'Earthwork', planStart: '2026-12-20', planFinish: '2026-12-30', weighting: 40 },
    { code: '2.1', categoryCode: '2', categoryName: 'ACCESS ROAD', name: 'Road Grading & Base', planStart: '2026-12-25', planFinish: '2027-01-05', weighting: 30 },
    { code: '3.1', categoryCode: '3', categoryName: 'WELL CONDUCTOR INSTALLATION', name: 'Conductor & Cellar Box', planStart: '2027-01-06', planFinish: '2027-01-16', weighting: 30 },
  ]);

  if (!open) return null;

  const customTotalWeight = customRows.reduce((s, r) => s + (Number(r.weighting) || 0), 0);

  const handleTemplateSwitch = (mode: TemplateMode) => {
    setTemplateMode(mode);
    if (mode === 'reference') {
      setStartDate('2026-11-01');
      setReportingDate('2026-12-19');
      setName('Well Pad WP-14 Copy');
      setCode('WP-14B');
    } else if (mode === 'standard') {
      setStartDate('2026-12-20');
      setReportingDate('2026-12-20');
      setName('Well Pad North-18');
      setCode('WP-18');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!name.trim() || !code.trim()) {
      setError('Please enter a well pad name and code.');
      return;
    }

    let activities: CreateWellPadInput['activities'] = [];
    let endDate = addDays(startDate, 79);

    if (templateMode === 'standard') {
      const shifted = buildShiftedTemplateActivities(startDate, false);
      activities = shifted.activities;
      endDate = shifted.endDate;
    } else if (templateMode === 'reference') {
      const shifted = buildShiftedTemplateActivities(startDate, true);
      activities = shifted.activities;
      endDate = shifted.endDate;
    } else {
      if (customRows.length === 0) {
        setError('Add at least one WBS activity row.');
        return;
      }
      let maxFinish = startDate;
      activities = customRows.map((row, idx) => {
        const ps = row.planStart || startDate;
        const pf = row.planFinish >= ps ? row.planFinish : ps;
        if (pf > maxFinish) maxFinish = pf;
        const w = Math.max(0, Math.min(100, Number(row.weighting) || 0));
        return {
          code: row.code.trim() || `${idx + 1}`,
          categoryCode: row.categoryCode.trim() || '1',
          categoryName: row.categoryName.trim().toUpperCase() || 'GENERAL',
          name: row.name.trim() || 'Activity',
          sortOrder: idx + 1,
          planStart: ps,
          planFinish: pf,
          durationDays: Math.max(1, diffDays(ps, pf) + 1),
          weighting: w,
          planDays: distributePlanEvenly(ps, pf, w),
          actualDays: {},
        };
      });
      endDate = maxFinish;
    }

    const safeReporting = reportingDate < startDate ? startDate : reportingDate > endDate ? endDate : reportingDate;

    try {
      await onCreate({
        name: name.trim(),
        code: code.trim(),
        field: field.trim(),
        contractor: contractor.trim(),
        rigName: rigName.trim(),
        targetDepth: targetDepth.trim(),
        wellCount: Math.max(1, Math.min(50, Number(wellCount) || 1)),
        budgetUsd: Math.max(0, Number(budgetUsd) || 0),
        startDate,
        endDate,
        reportingDate: safeReporting,
        forecastMethod: 'rolling14',
        status: templateMode === 'reference' ? 'active' : 'planning',
        notes: notes.trim(),
        activities,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create well pad.');
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/50 backdrop-blur-[1px]">
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-3xl max-h-[90vh] flex flex-col overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
          <div>
            <h2 className="font-display text-lg font-semibold text-slate-900">Insert New Well Pad</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Create a new construction tracker from the standard WBS template, spreadsheet reference, or custom rows.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="p-2 text-slate-400 hover:text-slate-700 rounded-lg hover:bg-slate-100"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="overflow-y-auto px-6 py-5 space-y-5">
          {/* Template Selector */}
          <div>
            <div className="text-xs font-medium text-slate-700 mb-2">Schedule Initialization</div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              {([
                {
                  id: 'standard',
                  title: 'Standard 7-Category',
                  desc: '23 WBS rows auto-shifted to start date, ready for daily actuals.',
                },
                {
                  id: 'reference',
                  title: 'Reference Matrix (WP-14)',
                  desc: 'Exact spreadsheet baseline plus historical actuals for forecasting.',
                },
                {
                  id: 'custom',
                  title: 'Custom WBS',
                  desc: 'Define your own activities, durations, and weightings.',
                },
              ] as { id: TemplateMode; title: string; desc: string }[]).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => handleTemplateSwitch(opt.id)}
                  className={`text-left p-3 rounded-lg border transition-colors ${
                    templateMode === opt.id
                      ? 'bg-blue-50/70 border-blue-400'
                      : 'bg-slate-50 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  <div className="text-xs font-semibold text-slate-900">{opt.title}</div>
                  <div className="text-[11px] text-slate-500 mt-1 leading-snug">{opt.desc}</div>
                </button>
              ))}
            </div>
          </div>

          {/* Core Parameters */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">Well Pad Name</label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Code</label>
              <input
                type="text"
                required
                value={code}
                onChange={(e) => setCode(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Field / Basin</label>
              <input
                type="text"
                value={field}
                onChange={(e) => setField(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Contractor</label>
              <input
                type="text"
                placeholder="Civil contractor"
                value={contractor}
                onChange={(e) => setContractor(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Target Rig</label>
              <input
                type="text"
                value={rigName}
                onChange={(e) => setRigName(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Plan Start Date</label>
              <input
                type="date"
                required
                value={startDate}
                onChange={(e) => {
                  setStartDate(e.target.value);
                  if (templateMode !== 'reference') setReportingDate(e.target.value);
                }}
                className="w-full px-3 py-2 text-xs font-mono border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Reporting Cut-off</label>
              <input
                type="date"
                required
                value={reportingDate}
                onChange={(e) => setReportingDate(e.target.value)}
                className="w-full px-3 py-2 text-xs font-mono border border-amber-300 bg-amber-50/40 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-500"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Wells</label>
                <input
                  type="number"
                  min={1}
                  max={50}
                  value={wellCount}
                  onChange={(e) => setWellCount(Number(e.target.value))}
                  className="w-full px-2.5 py-2 text-xs font-mono tabular-nums border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Budget ($)</label>
                <input
                  type="number"
                  min={0}
                  max={500000000}
                  step="any"
                  value={budgetUsd}
                  onChange={(e) => setBudgetUsd(Number(e.target.value))}
                  className="w-full px-2.5 py-2 text-xs font-mono tabular-nums border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
            </div>
          </div>

          {/* Custom WBS Editor */}
          {templateMode === 'custom' && (
            <div className="border-t border-slate-200 pt-4 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-900">
                  Custom WBS Activities (Total Weight:{' '}
                  <span className={`font-mono ${Math.abs(customTotalWeight - 100) < 0.01 ? 'text-emerald-700' : 'text-amber-700'}`}>
                    {customTotalWeight.toFixed(1)}%
                  </span>
                  )
                </span>
                <button
                  type="button"
                  onClick={() =>
                    setCustomRows([
                      ...customRows,
                      {
                        code: `${customRows.length + 1}.1`,
                        categoryCode: String(customRows.length + 1),
                        categoryName: 'CONSTRUCTION PHASE',
                        name: 'New Activity',
                        planStart: startDate,
                        planFinish: addDays(startDate, 7),
                        weighting: 0,
                      },
                    ])
                  }
                  className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:text-blue-800"
                >
                  <Plus className="w-3.5 h-3.5" /> Add row
                </button>
              </div>

              <div className="space-y-2">
                {customRows.map((r, i) => (
                  <div key={i} className="grid grid-cols-12 gap-2 items-center">
                    <input
                      className="col-span-2 px-2 py-1.5 text-xs font-mono border border-slate-200 rounded-md"
                      value={r.code}
                      placeholder="1.1"
                      onChange={(e) => {
                        const copy = [...customRows];
                        copy[i] = { ...r, code: e.target.value };
                        setCustomRows(copy);
                      }}
                    />
                    <input
                      className="col-span-4 px-2 py-1.5 text-xs border border-slate-200 rounded-md"
                      value={r.name}
                      placeholder="Activity name"
                      onChange={(e) => {
                        const copy = [...customRows];
                        copy[i] = { ...r, name: e.target.value };
                        setCustomRows(copy);
                      }}
                    />
                    <input
                      type="date"
                      className="col-span-2 px-1.5 py-1.5 text-[11px] font-mono border border-slate-200 rounded-md"
                      value={r.planStart}
                      onChange={(e) => {
                        const copy = [...customRows];
                        copy[i] = { ...r, planStart: e.target.value };
                        setCustomRows(copy);
                      }}
                    />
                    <input
                      type="date"
                      className="col-span-2 px-1.5 py-1.5 text-[11px] font-mono border border-slate-200 rounded-md"
                      value={r.planFinish}
                      onChange={(e) => {
                        const copy = [...customRows];
                        copy[i] = { ...r, planFinish: e.target.value };
                        setCustomRows(copy);
                      }}
                    />
                    <input
                      type="number"
                      min={0}
                      max={100}
                      step={0.5}
                      className="col-span-1 px-1.5 py-1.5 text-xs font-mono text-right border border-slate-200 rounded-md"
                      value={r.weighting}
                      onChange={(e) => {
                        const copy = [...customRows];
                        copy[i] = { ...r, weighting: Number(e.target.value) };
                        setCustomRows(copy);
                      }}
                    />
                    <button
                      type="button"
                      onClick={() => setCustomRows(customRows.filter((_, idx) => idx !== i))}
                      className="col-span-1 flex justify-center text-slate-400 hover:text-red-600"
                      aria-label="Remove row"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Notes</label>
            <input
              type="text"
              placeholder="Optional site notes or mobilization constraints"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          {error && <div className="text-xs text-red-700 font-medium">{error}</div>}

          <div className="flex items-center justify-end gap-3 pt-2 border-t border-slate-200">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm font-medium text-slate-600 hover:text-slate-900"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="px-5 py-2 text-sm font-medium text-white bg-blue-700 rounded-lg hover:bg-blue-800 disabled:bg-slate-400 transition-colors"
            >
              {isSubmitting ? 'Creating…' : 'Create Well Pad'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
