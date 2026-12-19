import { useEffect, useMemo, useRef, useState } from 'react';
import { Calendar, Download, Plus, Save, Trash2, X } from 'lucide-react';
import { diffDays, formatDisplayDate, formatFullDate, formatMatrixHeaderDate } from '../lib/dates';
import { distributePlanEvenly } from '../lib/seedData';
import { exportMatrixToCsv } from '../lib/csvExport';
import type { PadAnalytics, WbsActivity, WellPad } from '../types/wellpad';

interface DailyMatrixViewProps {
  pad: WellPad;
  analytics: PadAnalytics;
  initialCategoryFilter?: string;
  isEditable: boolean;
  isSaving: boolean;
  dirtyCount: number;
  onCellChange: (activityId: string, rowType: 'plan' | 'actual', date: string, value: number | null) => void;
  onSaveChanges: () => void;
  onAddActivity: (activity: Omit<WbsActivity, 'id' | 'ownerId' | 'wellPadId' | 'createdAt' | 'updatedAt'>) => Promise<void>;
  onDeleteActivity: (activityId: string) => Promise<void>;
  onRequireSignIn: () => void;
}

type RowMode = 'both' | 'plan' | 'actual';

export function DailyMatrixView({
  pad,
  analytics,
  initialCategoryFilter = 'all',
  isEditable,
  isSaving,
  dirtyCount,
  onCellChange,
  onSaveChanges,
  onAddActivity,
  onDeleteActivity,
  onRequireSignIn,
}: DailyMatrixViewProps) {
  const [categoryFilter, setCategoryFilter] = useState<string>(initialCategoryFilter);
  const [rowMode, setRowMode] = useState<RowMode>('both');
  const [editingCell, setEditingCell] = useState<{
    activityId: string;
    rowType: 'plan' | 'actual';
    date: string;
    draft: string;
  } | null>(null);
  const [showAddForm, setShowAddForm] = useState(false);
  const [newAct, setNewAct] = useState({
    categoryCode: '1',
    categoryName: 'WELL PAD PLATFORM',
    code: '',
    name: '',
    planStart: pad.startDate,
    planFinish: pad.endDate,
    weighting: 2,
    autoDistribute: true,
  });
  const [addError, setAddError] = useState('');

  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const reportingHeaderRef = useRef<HTMLTableCellElement>(null);

  useEffect(() => {
    setCategoryFilter(initialCategoryFilter);
  }, [initialCategoryFilter]);

  const jumpToReportingDate = () => {
    if (reportingHeaderRef.current && scrollContainerRef.current) {
      const container = scrollContainerRef.current;
      const cellLeft = reportingHeaderRef.current.offsetLeft;
      container.scrollTo({
        left: Math.max(0, cellLeft - 520),
        behavior: 'smooth',
      });
    }
  };

  useEffect(() => {
    const timer = window.setTimeout(jumpToReportingDate, 120);
    return () => window.clearTimeout(timer);
  }, [pad.id]);

  const visibleCategories = useMemo(() => {
    if (categoryFilter === 'all') return analytics.categories;
    return analytics.categories.filter((c) => c.categoryCode === categoryFilter);
  }, [analytics.categories, categoryFilter]);

  const totalsByDate = useMemo(() => {
    const map = new Map<string, { planDaily: number; planCum: number; actualDaily: number | null; actualCum: number | null }>();
    analytics.chartSeries.forEach((p) => {
      map.set(p.date, {
        planDaily: p.planDaily,
        planCum: p.planCum,
        actualDaily: p.actualDaily,
        actualCum: p.actualCum,
      });
    });
    return map;
  }, [analytics.chartSeries]);

  const commitEdit = () => {
    if (!editingCell) return;
    const raw = editingCell.draft.trim();
    if (raw === '') {
      onCellChange(editingCell.activityId, editingCell.rowType, editingCell.date, null);
    } else {
      const num = Number(raw);
      if (Number.isFinite(num) && num >= 0 && num <= 100) {
        onCellChange(editingCell.activityId, editingCell.rowType, editingCell.date, Math.round(num * 100) / 100);
      }
    }
    setEditingCell(null);
  };

  const handleStartEdit = (activityId: string, rowType: 'plan' | 'actual', date: string, currentVal: number | undefined) => {
    if (!isEditable) {
      if (pad.isPreview) onRequireSignIn();
      return;
    }
    setEditingCell({
      activityId,
      rowType,
      date,
      draft: currentVal !== undefined ? String(currentVal) : '',
    });
  };

  const handleAddSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAddError('');
    if (!newAct.code.trim() || !newAct.name.trim()) {
      setAddError('Provide both a WBS code and activity name.');
      return;
    }
    if (newAct.planFinish < newAct.planStart) {
      setAddError('Plan Finish must be on or after Plan Start.');
      return;
    }
    const weight = Math.max(0, Math.min(100, Number(newAct.weighting) || 0));
    const durationDays = Math.max(1, diffDays(newAct.planStart, newAct.planFinish) + 1);
    const planDays = newAct.autoDistribute ? distributePlanEvenly(newAct.planStart, newAct.planFinish, weight) : {};
    await onAddActivity({
      code: newAct.code.trim(),
      categoryCode: newAct.categoryCode.trim() || '1',
      categoryName: newAct.categoryName.trim().toUpperCase() || 'GENERAL',
      name: newAct.name.trim(),
      sortOrder: analytics.activities.length + 1,
      planStart: newAct.planStart,
      planFinish: newAct.planFinish,
      durationDays,
      weighting: weight,
      planDays,
      actualDays: {},
    });
    setShowAddForm(false);
    setNewAct({ ...newAct, code: '', name: '' });
  };

  const existingCategoryOptions = analytics.categories.map((c) => ({ code: c.categoryCode, name: c.categoryName }));

  return (
    <div className="space-y-4">
      {/* Header & Controls */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 border-b border-slate-200 pb-4">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-slate-900">
            Daily Progress Tracking Matrix
          </h1>
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500 mt-1">
            <span>{pad.code}</span>
            <span aria-hidden="true">·</span>
            <span>Cut-off highlighted: <strong className="font-mono text-amber-700">{formatFullDate(pad.reportingDate)}</strong></span>
            <span aria-hidden="true">·</span>
            <span>
              {pad.status === 'completed'
                ? 'Pad completed (read-only)'
                : isEditable
                  ? 'Click any daily cell to log % Plan or % Actual'
                  : 'Sign in to save edits to cloud'}
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={jumpToReportingDate}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
          >
            <Calendar className="w-3.5 h-3.5 text-amber-600" />
            Cut-off date
          </button>

          <button
            type="button"
            onClick={() => exportMatrixToCsv(pad, analytics)}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            Export CSV
          </button>

          {isEditable && (
            <button
              type="button"
              onClick={() => setShowAddForm((prev) => !prev)}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              Add WBS row
            </button>
          )}

          {isEditable && (
            <button
              type="button"
              onClick={onSaveChanges}
              disabled={dirtyCount === 0 || isSaving}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                dirtyCount > 0
                  ? 'bg-blue-700 text-white hover:bg-blue-800'
                  : 'bg-slate-100 text-slate-400 cursor-not-allowed'
              }`}
            >
              <Save className="w-3.5 h-3.5" />
              {isSaving ? 'Saving…' : dirtyCount > 0 ? `Save (${dirtyCount})` : 'Saved'}
            </button>
          )}
        </div>
      </div>

      {/* Inline Add Activity Form */}
      {showAddForm && (
        <form
          onSubmit={handleAddSubmit}
          className="bg-white border border-slate-200 rounded-xl p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 items-end"
        >
          <div className="lg:col-span-2">
            <label className="block text-xs font-medium text-slate-600 mb-1">Category</label>
            <select
              value={newAct.categoryCode}
              onChange={(e) => {
                const match = existingCategoryOptions.find((c) => c.code === e.target.value);
                setNewAct({
                  ...newAct,
                  categoryCode: e.target.value,
                  categoryName: match ? match.name : newAct.categoryName,
                });
              }}
              className="w-full px-2.5 py-2 text-xs border border-slate-200 rounded-lg bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
            >
              {existingCategoryOptions.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.code}. {c.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">WBS Code</label>
            <input
              type="text"
              placeholder="e.g. 7.6"
              value={newAct.code}
              onChange={(e) => setNewAct({ ...newAct, code: e.target.value })}
              className="w-full px-2.5 py-2 text-xs border border-slate-200 rounded-lg font-mono focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>
          <div className="lg:col-span-2">
            <label className="block text-xs font-medium text-slate-600 mb-1">Activity Name</label>
            <input
              type="text"
              placeholder="e.g. Perimeter Fencing"
              value={newAct.name}
              onChange={(e) => setNewAct({ ...newAct, name: e.target.value })}
              className="w-full px-2.5 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Weight (%)</label>
            <input
              type="number"
              step="0.5"
              min="0"
              max="100"
              value={newAct.weighting}
              onChange={(e) => setNewAct({ ...newAct, weighting: Number(e.target.value) })}
              className="w-full px-2.5 py-2 text-xs border border-slate-200 rounded-lg font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Plan Start</label>
            <input
              type="date"
              value={newAct.planStart}
              onChange={(e) => setNewAct({ ...newAct, planStart: e.target.value })}
              className="w-full px-2.5 py-2 text-xs border border-slate-200 rounded-lg font-mono focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Plan Finish</label>
            <input
              type="date"
              value={newAct.planFinish}
              onChange={(e) => setNewAct({ ...newAct, planFinish: e.target.value })}
              className="w-full px-2.5 py-2 text-xs border border-slate-200 rounded-lg font-mono focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>
          <div className="lg:col-span-2 flex items-center gap-2 py-2">
            <input
              id="autoDist"
              type="checkbox"
              checked={newAct.autoDistribute}
              onChange={(e) => setNewAct({ ...newAct, autoDistribute: e.target.checked })}
              className="rounded border-slate-300 text-blue-700 focus:ring-blue-600"
            />
            <label htmlFor="autoDist" className="text-xs text-slate-600">
              Evenly distribute % Plan across date range
            </label>
          </div>
          <div className="lg:col-span-2 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowAddForm(false)}
              className="px-3 py-2 text-xs font-medium text-slate-600 hover:text-slate-900 inline-flex items-center gap-1"
            >
              <X className="w-3.5 h-3.5" /> Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800"
            >
              Add Activity
            </button>
          </div>
          {addError && <p className="col-span-full text-xs text-red-700">{addError}</p>}
        </form>
      )}

      {/* Filter Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto max-w-full">
          <button
            type="button"
            onClick={() => setCategoryFilter('all')}
            className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              categoryFilter === 'all' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            All ({analytics.categories.length})
          </button>
          {analytics.categories.map((cat) => (
            <button
              key={cat.categoryCode}
              type="button"
              onClick={() => setCategoryFilter(cat.categoryCode)}
              className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                categoryFilter === cat.categoryCode
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {cat.categoryCode}. {cat.categoryName.split(' ')[0]}
            </button>
          ))}
        </div>

        <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
          {([
            { id: 'both', label: 'Plan & Actual' },
            { id: 'plan', label: 'Plan Only' },
            { id: 'actual', label: 'Actual Only' },
          ] as { id: RowMode; label: string }[]).map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => setRowMode(m.id)}
              className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                rowMode === m.id ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>
      </div>

      {/* Spreadsheet Matrix */}
      <div className="bg-white border border-slate-300 rounded-xl overflow-hidden">
        <div ref={scrollContainerRef} className="overflow-auto max-h-[68vh] matrix-scroll relative">
          <table className="border-collapse text-[11px] tabular-nums w-max min-w-full">
            <thead className="sticky top-0 z-30 bg-slate-100 text-slate-700">
              <tr>
                <th className="sticky left-0 z-40 bg-slate-100 border-b border-r border-slate-300 px-2 py-2.5 text-left font-semibold w-[44px] min-w-[44px]">
                  No
                </th>
                <th className="sticky left-[44px] z-40 bg-slate-100 border-b border-r border-slate-300 px-2.5 py-2.5 text-left font-semibold w-[196px] min-w-[196px]">
                  Activities
                </th>
                <th className="hidden md:table-cell sticky left-[240px] z-40 bg-slate-100 border-b border-r border-slate-300 px-2 py-2.5 text-center font-semibold w-[74px] min-w-[74px]">
                  Plan Start
                </th>
                <th className="hidden md:table-cell sticky left-[314px] z-40 bg-slate-100 border-b border-r border-slate-300 px-2 py-2.5 text-center font-semibold w-[74px] min-w-[74px]">
                  Plan Finish
                </th>
                <th className="hidden lg:table-cell sticky left-[388px] z-40 bg-slate-100 border-b border-r border-slate-300 px-1.5 py-2.5 text-center font-semibold w-[44px] min-w-[44px]">
                  Dur
                </th>
                <th className="sticky left-[240px] md:left-[388px] lg:left-[432px] z-40 bg-slate-100 border-b border-r border-slate-300 px-1.5 py-2.5 text-right font-semibold w-[52px] min-w-[52px]">
                  Wt
                </th>
                <th className="sticky left-[292px] md:left-[440px] lg:left-[484px] z-40 bg-slate-100 border-b border-r border-slate-300 px-2 py-2.5 text-left font-semibold w-[64px] min-w-[64px]">
                  Metric
                </th>
                <th className="sticky left-[356px] md:left-[504px] lg:left-[548px] z-40 bg-slate-100 border-b border-r-2 border-slate-400 px-2 py-2.5 text-right font-semibold w-[62px] min-w-[62px]">
                  Cumm %
                </th>

                {analytics.dates.map((dt) => {
                  const isRep = dt === pad.reportingDate;
                  return (
                    <th
                      key={dt}
                      ref={isRep ? reportingHeaderRef : undefined}
                      className={`border-b border-r border-slate-300 px-0.5 py-1.5 font-mono text-[10px] font-medium w-[44px] min-w-[44px] h-[72px] align-bottom ${
                        isRep
                          ? 'bg-amber-300 text-slate-950 font-semibold border-r-2 border-l-2 border-amber-500'
                          : 'bg-slate-50 text-slate-600'
                      }`}
                    >
                      <div className="[writing-mode:vertical-rl] rotate-180 mx-auto leading-none py-1">
                        {formatMatrixHeaderDate(dt)}
                      </div>
                    </th>
                  );
                })}
              </tr>
            </thead>

            <tbody>
              {visibleCategories.map((cat) => (
                <CategoryBlock
                  key={cat.categoryCode}
                  category={cat}
                  dates={analytics.dates}
                  reportingDate={pad.reportingDate}
                  rowMode={rowMode}
                  isEditable={isEditable}
                  editingCell={editingCell}
                  onStartEdit={handleStartEdit}
                  onChangeDraft={(draft) => setEditingCell((prev) => (prev ? { ...prev, draft } : null))}
                  onCommitEdit={commitEdit}
                  onCancelEdit={() => setEditingCell(null)}
                  onDeleteActivity={onDeleteActivity}
                />
              ))}
            </tbody>

            <tfoot className="sticky bottom-0 z-20 bg-slate-100 border-t-2 border-slate-400 text-[10px] font-mono">
              <SummaryRow
                label="% Total Plan"
                weightLabel={`${analytics.totalWeight.toFixed(0)}%`}
                dates={analytics.dates}
                reportingDate={pad.reportingDate}
                getValue={(d) => {
                  const v = totalsByDate.get(d)?.planDaily;
                  return v && v > 0 ? `${v.toFixed(1)}%` : '';
                }}
              />
              <SummaryRow
                label="% Plan - Cumm."
                dates={analytics.dates}
                reportingDate={pad.reportingDate}
                isHighlighted
                getValue={(d) => {
                  const v = totalsByDate.get(d)?.planCum;
                  return v !== undefined ? `${v.toFixed(1)}%` : '';
                }}
              />
              <SummaryRow
                label="% Total Actual"
                dates={analytics.dates}
                reportingDate={pad.reportingDate}
                getValue={(d) => {
                  const v = totalsByDate.get(d)?.actualDaily;
                  return v !== null && v !== undefined && v > 0 ? `${v.toFixed(1)}%` : '';
                }}
              />
              <SummaryRow
                label="% Actual - Cumm."
                dates={analytics.dates}
                reportingDate={pad.reportingDate}
                isActualRow
                getValue={(d) => {
                  const v = totalsByDate.get(d)?.actualCum;
                  return v !== null && v !== undefined ? `${v.toFixed(1)}%` : '';
                }}
              />
            </tfoot>
          </table>
        </div>
      </div>

      {/* Subtle Matrix Legend */}
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-slate-600 px-1">
        <span className="flex items-center gap-1.5">
          <span className="inline-block w-3.5 h-3.5 bg-orange-100 border border-orange-300 rounded-xs" /> Planned active day
        </span>
        <span className="flex items-center gap-1.5">
          <span className="inline-block w-3.5 h-3.5 bg-teal-50 border border-teal-300 rounded-xs" /> Actual earned day
        </span>
        <span className="flex items-center gap-1.5">
          <span className="inline-block w-3.5 h-3.5 bg-amber-200 border border-amber-500 rounded-xs" /> Reporting cut-off column
        </span>
      </div>
    </div>
  );
}

interface CategoryBlockProps {
  category: PadAnalytics['categories'][number];
  dates: string[];
  reportingDate: string;
  rowMode: RowMode;
  isEditable: boolean;
  editingCell: { activityId: string; rowType: 'plan' | 'actual'; date: string; draft: string } | null;
  onStartEdit: (activityId: string, rowType: 'plan' | 'actual', date: string, currentVal: number | undefined) => void;
  onChangeDraft: (draft: string) => void;
  onCommitEdit: () => void;
  onCancelEdit: () => void;
  onDeleteActivity: (activityId: string) => Promise<void>;
}

function CategoryBlock({
  category,
  dates,
  reportingDate,
  rowMode,
  isEditable,
  editingCell,
  onStartEdit,
  onChangeDraft,
  onCommitEdit,
  onCancelEdit,
  onDeleteActivity,
}: CategoryBlockProps) {
  return (
    <>
      {/* Category Header Row mirroring spreadsheet orange banner */}
      <tr className="bg-amber-50 border-t border-b border-slate-300 font-semibold text-slate-900">
        <td className="sticky left-0 z-20 bg-amber-50 border-r border-slate-300 px-2 py-2 font-mono">
          {category.categoryCode}
        </td>
        <td className="sticky left-[44px] z-20 bg-amber-50 border-r border-slate-300 px-2.5 py-2 truncate max-w-[196px]">
          {category.categoryName}
        </td>
        <td className="hidden md:table-cell sticky left-[240px] z-20 bg-amber-50 border-r border-slate-300" />
        <td className="hidden md:table-cell sticky left-[314px] z-20 bg-amber-50 border-r border-slate-300" />
        <td className="hidden lg:table-cell sticky left-[388px] z-20 bg-amber-50 border-r border-slate-300" />
        <td className="sticky left-[240px] md:left-[388px] lg:left-[432px] z-20 bg-amber-50 border-r border-slate-300 px-1.5 py-2 text-right font-mono">
          {category.weight.toFixed(0)}%
        </td>
        <td className="sticky left-[292px] md:left-[440px] lg:left-[484px] z-20 bg-amber-50 border-r border-slate-300 px-2 py-2 text-slate-600 text-[10px]">
          Rollup
        </td>
        <td className="sticky left-[356px] md:left-[504px] lg:left-[548px] z-20 bg-amber-50 border-r-2 border-slate-400 px-2 py-2 text-right font-mono text-slate-900">
          {category.categoryProgressPct.toFixed(2)}%
        </td>
        {dates.map((dt) => (
          <td
            key={dt}
            className={`border-r border-slate-200 ${
              dt === reportingDate ? 'bg-amber-200/70 border-r-2 border-l-2 border-amber-400' : 'bg-amber-50/70'
            }`}
          />
        ))}
      </tr>

      {/* Activity Rows */}
      {category.activities.map((act) => {
        const showPlan = rowMode === 'both' || rowMode === 'plan';
        const showActual = rowMode === 'both' || rowMode === 'actual';
        const span = showPlan && showActual ? 2 : 1;

        return (
          <ActivityRowPair
            key={act.id}
            act={act}
            dates={dates}
            reportingDate={reportingDate}
            showPlan={showPlan}
            showActual={showActual}
            span={span}
            isEditable={isEditable}
            editingCell={editingCell}
            onStartEdit={onStartEdit}
            onChangeDraft={onChangeDraft}
            onCommitEdit={onCommitEdit}
            onCancelEdit={onCancelEdit}
            onDeleteActivity={onDeleteActivity}
          />
        );
      })}
    </>
  );
}

interface ActivityRowPairProps {
  act: PadAnalytics['activities'][number];
  dates: string[];
  reportingDate: string;
  showPlan: boolean;
  showActual: boolean;
  span: number;
  isEditable: boolean;
  editingCell: { activityId: string; rowType: 'plan' | 'actual'; date: string; draft: string } | null;
  onStartEdit: (activityId: string, rowType: 'plan' | 'actual', date: string, currentVal: number | undefined) => void;
  onChangeDraft: (draft: string) => void;
  onCommitEdit: () => void;
  onCancelEdit: () => void;
  onDeleteActivity: (activityId: string) => Promise<void>;
}

function ActivityRowPair({
  act,
  dates,
  reportingDate,
  showPlan,
  showActual,
  span,
  isEditable,
  editingCell,
  onStartEdit,
  onChangeDraft,
  onCommitEdit,
  onCancelEdit,
  onDeleteActivity,
}: ActivityRowPairProps) {
  const renderSharedMetaCells = () => (
    <>
      <td rowSpan={span} className="sticky left-0 z-10 bg-white border-b border-r border-slate-300 px-2 py-1.5 font-mono text-slate-600 align-middle">
        {act.code}.
      </td>
      <td rowSpan={span} className="sticky left-[44px] z-10 bg-white border-b border-r border-slate-300 px-2.5 py-1.5 align-middle group">
        <div className="flex items-center justify-between gap-1">
          <span className="font-medium text-slate-900 truncate max-w-[155px]" title={act.name}>
            {act.name}
          </span>
          {isEditable && (
            <button
              type="button"
              onClick={() => void onDeleteActivity(act.id)}
              aria-label={`Delete ${act.name}`}
              className="opacity-0 group-hover:opacity-100 text-slate-400 hover:text-red-600 transition-opacity p-0.5 shrink-0"
            >
              <Trash2 className="w-3 h-3" />
            </button>
          )}
        </div>
      </td>
      <td rowSpan={span} className="hidden md:table-cell sticky left-[240px] z-10 bg-white border-b border-r border-slate-300 px-1.5 py-1.5 text-center font-mono text-[10px] text-slate-600 align-middle whitespace-nowrap">
        {formatDisplayDate(act.planStart)}
      </td>
      <td rowSpan={span} className="hidden md:table-cell sticky left-[314px] z-10 bg-white border-b border-r border-slate-300 px-1.5 py-1.5 text-center font-mono text-[10px] text-slate-600 align-middle whitespace-nowrap">
        {formatDisplayDate(act.planFinish)}
      </td>
      <td rowSpan={span} className="hidden lg:table-cell sticky left-[388px] z-10 bg-white border-b border-r border-slate-300 px-1.5 py-1.5 text-center font-mono text-slate-700 align-middle">
        {act.durationDays}
      </td>
      <td rowSpan={span} className="sticky left-[240px] md:left-[388px] lg:left-[432px] z-10 bg-white border-b border-r border-slate-300 px-1.5 py-1.5 text-right font-mono font-medium text-slate-900 align-middle">
        {act.weighting.toFixed(0)}%
      </td>
    </>
  );

  const renderDayCells = (rowType: 'plan' | 'actual') => {
    const map = rowType === 'plan' ? act.planDays : act.actualDays;
    return dates.map((dt) => {
      const val = map[dt];
      const hasValue = val !== undefined && Number.isFinite(val);
      const isRep = dt === reportingDate;
      const isEditing =
        editingCell?.activityId === act.id &&
        editingCell.rowType === rowType &&
        editingCell.date === dt;

      let bgClass = 'bg-white';
      if (rowType === 'plan' && hasValue && val > 0) {
        bgClass = 'bg-orange-100/80 text-slate-900';
      } else if (rowType === 'actual' && hasValue && val > 0) {
        bgClass = 'bg-teal-50 text-teal-900 font-medium';
      } else if (rowType === 'actual' && hasValue && val === 0) {
        bgClass = 'bg-slate-50 text-slate-400';
      }
      if (isRep) {
        bgClass = hasValue && val > 0
          ? rowType === 'plan'
            ? 'bg-amber-200 text-slate-950 font-semibold'
            : 'bg-amber-200/90 text-teal-950 font-semibold'
          : 'bg-amber-100/60';
      }

      return (
        <td
          key={dt}
          onClick={() => !isEditing && onStartEdit(act.id, rowType, dt, val)}
          className={`border-b border-r border-slate-200 p-0 text-center font-mono text-[10px] w-[44px] min-w-[44px] h-[24px] select-none ${bgClass} ${
            isRep ? 'border-l-2 border-r-2 border-amber-400' : ''
          } ${isEditable ? 'cursor-pointer hover:ring-1 hover:ring-inset hover:ring-blue-500' : ''}`}
        >
          {isEditing ? (
            <input
              type="number"
              step="0.1"
              min="0"
              max="100"
              autoFocus
              value={editingCell.draft}
              onChange={(e) => onChangeDraft(e.target.value)}
              onBlur={onCommitEdit}
              onKeyDown={(e) => {
                if (e.key === 'Enter') onCommitEdit();
                if (e.key === 'Escape') onCancelEdit();
              }}
              className="matrix-input w-full h-full px-0.5 text-center text-[10px] font-mono bg-white border border-blue-600 focus:outline-none text-slate-900"
            />
          ) : hasValue ? (
            <span>{val.toFixed(1)}%</span>
          ) : null}
        </td>
      );
    });
  };

  return (
    <>
      {showPlan && (
        <tr>
          {renderSharedMetaCells()}
          <td className="sticky left-[292px] md:left-[440px] lg:left-[484px] z-10 bg-orange-50/70 border-b border-r border-slate-300 px-2 py-1 text-[10px] font-medium text-slate-700 whitespace-nowrap">
            % Plan
          </td>
          <td className="sticky left-[356px] md:left-[504px] lg:left-[548px] z-10 bg-orange-50/70 border-b border-r-2 border-slate-400 px-2 py-1 text-right font-mono text-[10px] text-slate-800">
            {act.planTotalPct.toFixed(1)}%
          </td>
          {renderDayCells('plan')}
        </tr>
      )}

      {showActual && (
        <tr>
          {!showPlan && renderSharedMetaCells()}
          <td className="sticky left-[292px] md:left-[440px] lg:left-[484px] z-10 bg-white border-b border-r border-slate-300 px-2 py-1 text-[10px] font-medium text-teal-800 whitespace-nowrap">
            % Actual
          </td>
          <td className="sticky left-[356px] md:left-[504px] lg:left-[548px] z-10 bg-white border-b border-r-2 border-slate-400 px-2 py-1 text-right font-mono text-[10px] font-medium text-teal-900">
            {act.actualToDatePct.toFixed(1)}%
          </td>
          {renderDayCells('actual')}
        </tr>
      )}
    </>
  );
}

function SummaryRow({
  label,
  weightLabel = '',
  dates,
  reportingDate,
  getValue,
  isHighlighted = false,
  isActualRow = false,
}: {
  label: string;
  weightLabel?: string;
  dates: string[];
  reportingDate: string;
  getValue: (d: string) => string;
  isHighlighted?: boolean;
  isActualRow?: boolean;
}) {
  const rowBg = isActualRow ? 'bg-teal-50' : isHighlighted ? 'bg-blue-50/70' : 'bg-slate-100';
  return (
    <tr className={`${rowBg} border-b border-slate-300 font-semibold text-slate-900`}>
      <td className={`sticky left-0 z-30 ${rowBg} border-r border-slate-300 px-2 py-1.5`} />
      <td className={`sticky left-[44px] z-30 ${rowBg} border-r border-slate-300 px-2.5 py-1.5`} />
      <td className={`hidden md:table-cell sticky left-[240px] z-30 ${rowBg} border-r border-slate-300`} />
      <td className={`hidden md:table-cell sticky left-[314px] z-30 ${rowBg} border-r border-slate-300`} />
      <td className={`hidden lg:table-cell sticky left-[388px] z-30 ${rowBg} border-r border-slate-300`} />
      <td className={`sticky left-[240px] md:left-[388px] lg:left-[432px] z-30 ${rowBg} border-r border-slate-300 px-1.5 py-1.5 text-right`}>
        {weightLabel}
      </td>
      <td className={`sticky left-[292px] md:left-[440px] lg:left-[484px] z-30 ${rowBg} border-r border-slate-300 px-2 py-1.5 whitespace-nowrap`} colSpan={2}>
        {label}
      </td>
      {dates.map((dt) => {
        const isRep = dt === reportingDate;
        return (
          <td
            key={dt}
            className={`border-r border-slate-300 px-0.5 py-1.5 text-center text-[9px] ${
              isRep ? 'bg-amber-300 border-l-2 border-r-2 border-amber-500 text-slate-950 font-bold' : ''
            }`}
          >
            {getValue(dt)}
          </td>
        );
      })}
    </tr>
  );
}
