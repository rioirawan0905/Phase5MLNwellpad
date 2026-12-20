import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Calendar, Copy, Download, Eraser, Pencil, Plus, Save, Trash2, X } from 'lucide-react';
import { diffDays, formatDisplayDate, formatFullDate, formatMatrixHeaderDate } from '../lib/dates';
import { distributePlanEvenly } from '../lib/seedData';
import { exportMatrixToCsv } from '../lib/csvExport';
import { EditActivityModal, type ActivityMetadataUpdate } from './EditActivityModal';
import type { ActivityComputed, PadAnalytics, WbsActivity, WellPad } from '../types/wellpad';

export interface MatrixCellPatch {
  activityId: string;
  rowType: 'plan' | 'actual';
  date: string;
  value: number | null;
}

interface DailyMatrixViewProps {
  pad: WellPad;
  analytics: PadAnalytics;
  initialCategoryFilter?: string;
  isEditable: boolean;
  isSaving: boolean;
  dirtyCount: number;
  onCellChange: (activityId: string, rowType: 'plan' | 'actual', date: string, value: number | null) => void;
  onBulkCellChange: (changes: MatrixCellPatch[]) => void;
  onSaveChanges: () => void;
  onNotify?: (message: string, tone?: 'ok' | 'error') => void;
  onAddActivity: (activity: Omit<WbsActivity, 'id' | 'ownerId' | 'wellPadId' | 'createdAt' | 'updatedAt'>) => Promise<void>;
  onUpdateActivity: (activityId: string, update: ActivityMetadataUpdate) => Promise<void>;
  onDeleteActivity: (activityId: string) => Promise<void>;
  onRequireSignIn: () => void;
}

type RowMode = 'both' | 'plan' | 'actual';

interface CellCoord {
  rowIdx: number;
  colIdx: number;
}

interface VisibleRow {
  rowIdx: number;
  activityId: string;
  rowType: 'plan' | 'actual';
  activity: PadAnalytics['activities'][number];
}

interface NormalizedRange {
  r1: number;
  r2: number;
  c1: number;
  c2: number;
}

function normalizeRange(a: CellCoord | null, b: CellCoord | null): NormalizedRange | null {
  if (!a || !b) return null;
  return {
    r1: Math.min(a.rowIdx, b.rowIdx),
    r2: Math.max(a.rowIdx, b.rowIdx),
    c1: Math.min(a.colIdx, b.colIdx),
    c2: Math.max(a.colIdx, b.colIdx),
  };
}

/**
 * Parses a single Excel/Sheets clipboard cell string into a valid percentage (0–100) or null (empty).
 * Returns `undefined` when the string is non-numeric and should be skipped safely.
 */
function parseExcelCellValue(raw: string): number | null | undefined {
  const cleaned = raw.trim().replace(/%/g, '').replace(/\s+/g, '');
  if (cleaned === '' || cleaned === '-') return null;

  let normalized = cleaned;
  if (normalized.includes(',') && !normalized.includes('.')) {
    // Support decimal comma (e.g. Excel locales using "0,5%")
    normalized = normalized.replace(',', '.');
  } else {
    // Strip thousands separators
    normalized = normalized.replace(/,/g, '');
  }

  const num = Number(normalized);
  if (!Number.isFinite(num)) return undefined;
  const clamped = Math.min(100, Math.max(0, num));
  return Math.round(clamped * 100) / 100;
}

/** Splits TSV clipboard text from Excel / Google Sheets into a 2D array of raw cell strings. */
function parseTsvMatrix(text: string): string[][] {
  const unified = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  // Strip single trailing newline emitted by Excel/Sheets copy
  const trimmed = unified.endsWith('\n') ? unified.slice(0, -1) : unified;
  if (trimmed === '') return [];
  return trimmed.split('\n').map((line) => line.split('\t'));
}

export function DailyMatrixView({
  pad,
  analytics,
  initialCategoryFilter = 'all',
  isEditable,
  isSaving,
  dirtyCount,
  onCellChange,
  onBulkCellChange,
  onSaveChanges,
  onNotify,
  onAddActivity,
  onUpdateActivity,
  onDeleteActivity,
  onRequireSignIn,
}: DailyMatrixViewProps) {
  const [categoryFilter, setCategoryFilter] = useState<string>(initialCategoryFilter);
  const [rowMode, setRowMode] = useState<RowMode>('both');
  const [editingCell, setEditingCell] = useState<{
    activityId: string;
    rowType: 'plan' | 'actual';
    date: string;
    rowIdx: number;
    colIdx: number;
    draft: string;
  } | null>(null);

  // Excel-style rectangular selection state
  const [anchor, setAnchor] = useState<CellCoord | null>(null);
  const [focus, setFocus] = useState<CellCoord | null>(null);
  const isDraggingRef = useRef(false);

  const [showAddForm, setShowAddForm] = useState(false);
  const [editingActivity, setEditingActivity] = useState<ActivityComputed | null>(null);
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

  const gridFocusRef = useRef<HTMLDivElement>(null);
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

  // Clear selection when pad, filter, or rowMode changes
  useEffect(() => {
    setAnchor(null);
    setFocus(null);
    setEditingCell(null);
  }, [pad.id, categoryFilter, rowMode]);

  // Global mouseup to end drag-selection reliably even outside table
  useEffect(() => {
    const handleMouseUp = () => {
      isDraggingRef.current = false;
    };
    window.addEventListener('mouseup', handleMouseUp);
    return () => window.removeEventListener('mouseup', handleMouseUp);
  }, []);

  const visibleCategories = useMemo(() => {
    if (categoryFilter === 'all') return analytics.categories;
    return analytics.categories.filter((c) => c.categoryCode === categoryFilter);
  }, [analytics.categories, categoryFilter]);

  // Flat ordered visible grid rows matching rendered table rows 1:1
  const { visibleRows, rowIndexLookup } = useMemo(() => {
    const rows: VisibleRow[] = [];
    const lookup = new Map<string, number>();
    const showPlan = rowMode === 'both' || rowMode === 'plan';
    const showActual = rowMode === 'both' || rowMode === 'actual';

    for (const cat of visibleCategories) {
      for (const act of cat.activities) {
        if (showPlan) {
          const idx = rows.length;
          rows.push({ rowIdx: idx, activityId: act.id, rowType: 'plan', activity: act });
          lookup.set(`${act.id}:plan`, idx);
        }
        if (showActual) {
          const idx = rows.length;
          rows.push({ rowIdx: idx, activityId: act.id, rowType: 'actual', activity: act });
          lookup.set(`${act.id}:actual`, idx);
        }
      }
    }
    return { visibleRows: rows, rowIndexLookup: lookup };
  }, [visibleCategories, rowMode]);

  const selectionRange = useMemo(() => normalizeRange(anchor, focus), [anchor, focus]);

  const selectionStats = useMemo(() => {
    if (!selectionRange) return null;
    const rowsCount = selectionRange.r2 - selectionRange.r1 + 1;
    const colsCount = selectionRange.c2 - selectionRange.c1 + 1;
    const cellCount = rowsCount * colsCount;
    let numericCount = 0;
    let sum = 0;
    for (let r = selectionRange.r1; r <= selectionRange.r2; r++) {
      const row = visibleRows[r];
      if (!row) continue;
      const map = row.rowType === 'plan' ? row.activity.planDays : row.activity.actualDays;
      for (let c = selectionRange.c1; c <= selectionRange.c2; c++) {
        const dt = analytics.dates[c];
        const v = map[dt];
        if (v !== undefined && Number.isFinite(v)) {
          sum += v;
          numericCount++;
        }
      }
    }
    return {
      rowsCount,
      colsCount,
      cellCount,
      numericCount,
      sum: Math.round(sum * 100) / 100,
      avg: numericCount > 0 ? Math.round((sum / numericCount) * 100) / 100 : 0,
    };
  }, [selectionRange, visibleRows, analytics.dates]);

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

  const buildSelectionTsv = useCallback((): string => {
    if (!selectionRange) return '';
    const lines: string[] = [];
    for (let r = selectionRange.r1; r <= selectionRange.r2; r++) {
      const row = visibleRows[r];
      if (!row) continue;
      const map = row.rowType === 'plan' ? row.activity.planDays : row.activity.actualDays;
      const cols: string[] = [];
      for (let c = selectionRange.c1; c <= selectionRange.c2; c++) {
        const dt = analytics.dates[c];
        const v = map[dt];
        cols.push(v !== undefined && Number.isFinite(v) ? String(v) : '');
      }
      lines.push(cols.join('\t'));
    }
    return lines.join('\n');
  }, [selectionRange, visibleRows, analytics.dates]);

  const copySelectionToClipboard = useCallback(async () => {
    if (!selectionRange || !selectionStats) return;
    const tsv = buildSelectionTsv();
    if (!tsv && selectionStats.cellCount === 0) return;
    try {
      await navigator.clipboard.writeText(tsv);
      onNotify?.(
        `Copied ${selectionStats.rowsCount}×${selectionStats.colsCount} cell${selectionStats.cellCount === 1 ? '' : 's'} (Excel format).`
      );
    } catch {
      onNotify?.('Use Ctrl+C (or Cmd+C) to copy the selected cells.', 'error');
    }
  }, [selectionRange, selectionStats, buildSelectionTsv, onNotify]);

  const clearSelection = useCallback(() => {
    if (!isEditable || !selectionRange) return;
    const patches: MatrixCellPatch[] = [];
    for (let r = selectionRange.r1; r <= selectionRange.r2; r++) {
      const row = visibleRows[r];
      if (!row) continue;
      for (let c = selectionRange.c1; c <= selectionRange.c2; c++) {
        const dt = analytics.dates[c];
        if (!dt) continue;
        patches.push({
          activityId: row.activityId,
          rowType: row.rowType,
          date: dt,
          value: null,
        });
      }
    }
    if (patches.length > 0) {
      onBulkCellChange(patches);
      onNotify?.(`Cleared ${patches.length} cell${patches.length === 1 ? '' : 's'}.`);
    }
  }, [isEditable, selectionRange, visibleRows, analytics.dates, onBulkCellChange, onNotify]);

  const applyPastedTsv = useCallback(
    (tsvText: string, startCoord: CellCoord) => {
      if (!isEditable) {
        if (pad.isPreview) onRequireSignIn();
        return;
      }

      const matrix = parseTsvMatrix(tsvText);
      if (matrix.length === 0) return;

      const isSingleClipboardCell = matrix.length === 1 && matrix[0].length === 1;
      const activeRange = normalizeRange(anchor, focus);
      const fillSelectedRange =
        isSingleClipboardCell && activeRange && (activeRange.r2 > activeRange.r1 || activeRange.c2 > activeRange.c1);

      const patches: MatrixCellPatch[] = [];
      let skippedInvalid = 0;

      if (fillSelectedRange && activeRange) {
        const parsed = parseExcelCellValue(matrix[0][0]);
        if (parsed === undefined) {
          onNotify?.('Clipboard value is not a valid number (0–100).', 'error');
          return;
        }
        for (let r = activeRange.r1; r <= activeRange.r2; r++) {
          const row = visibleRows[r];
          if (!row) continue;
          for (let c = activeRange.c1; c <= activeRange.c2; c++) {
            const dt = analytics.dates[c];
            if (!dt) continue;
            patches.push({ activityId: row.activityId, rowType: row.rowType, date: dt, value: parsed });
          }
        }
      } else {
        let maxRow = startCoord.rowIdx;
        let maxCol = startCoord.colIdx;
        for (let dr = 0; dr < matrix.length; dr++) {
          const rIdx = startCoord.rowIdx + dr;
          const row = visibleRows[rIdx];
          if (!row) break;
          const line = matrix[dr];
          for (let dc = 0; dc < line.length; dc++) {
            const cIdx = startCoord.colIdx + dc;
            const dt = analytics.dates[cIdx];
            if (!dt) break;
            const parsed = parseExcelCellValue(line[dc]);
            if (parsed === undefined) {
              skippedInvalid++;
              continue;
            }
            patches.push({ activityId: row.activityId, rowType: row.rowType, date: dt, value: parsed });
            if (rIdx > maxRow) maxRow = rIdx;
            if (cIdx > maxCol) maxCol = cIdx;
          }
        }
        setAnchor(startCoord);
        setFocus({ rowIdx: maxRow, colIdx: maxCol });
      }

      if (patches.length > 0) {
        onBulkCellChange(patches);
        onNotify?.(
          skippedInvalid > 0
            ? `Pasted ${patches.length} cells (${skippedInvalid} non-numeric skipped).`
            : `Pasted ${patches.length} cell${patches.length === 1 ? '' : 's'} from clipboard.`
        );
      } else if (skippedInvalid > 0) {
        onNotify?.('No numeric values found to paste (expecting 0–100%).', 'error');
      }
    },
    [isEditable, pad.isPreview, onRequireSignIn, anchor, focus, visibleRows, analytics.dates, onBulkCellChange, onNotify]
  );

  const commitEdit = useCallback(
    (moveDir?: 'down' | 'right' | 'left' | 'up') => {
      if (!editingCell) return;
      const parsed = parseExcelCellValue(editingCell.draft);
      if (parsed !== undefined) {
        onCellChange(editingCell.activityId, editingCell.rowType, editingCell.date, parsed);
      }
      const nextRow = editingCell.rowIdx;
      const nextCol = editingCell.colIdx;
      setEditingCell(null);

      if (moveDir) {
        const dr = moveDir === 'down' ? 1 : moveDir === 'up' ? -1 : 0;
        const dc = moveDir === 'right' ? 1 : moveDir === 'left' ? -1 : 0;
        const target = {
          rowIdx: Math.max(0, Math.min(visibleRows.length - 1, nextRow + dr)),
          colIdx: Math.max(0, Math.min(analytics.dates.length - 1, nextCol + dc)),
        };
        setAnchor(target);
        setFocus(target);
      }
      gridFocusRef.current?.focus();
    },
    [editingCell, onCellChange, visibleRows.length, analytics.dates.length]
  );

  const handleStartEdit = useCallback(
    (rowIdx: number, colIdx: number, initialDraft?: string) => {
      if (!isEditable) {
        if (pad.isPreview) onRequireSignIn();
        return;
      }
      const row = visibleRows[rowIdx];
      const dt = analytics.dates[colIdx];
      if (!row || !dt) return;
      const map = row.rowType === 'plan' ? row.activity.planDays : row.activity.actualDays;
      const currentVal = map[dt];
      setAnchor({ rowIdx, colIdx });
      setFocus({ rowIdx, colIdx });
      setEditingCell({
        activityId: row.activityId,
        rowType: row.rowType,
        date: dt,
        rowIdx,
        colIdx,
        draft: initialDraft !== undefined ? initialDraft : currentVal !== undefined ? String(currentVal) : '',
      });
    },
    [isEditable, pad.isPreview, onRequireSignIn, visibleRows, analytics.dates]
  );

  const handleCellMouseDown = useCallback(
    (rowIdx: number, colIdx: number, e: React.MouseEvent) => {
      if (e.button !== 0) return;
      // Ignore if clicking directly inside an active input
      if (editingCell && editingCell.rowIdx === rowIdx && editingCell.colIdx === colIdx) return;

      e.preventDefault();
      if (editingCell) {
        commitEdit();
      }
      if (e.shiftKey && anchor) {
        setFocus({ rowIdx, colIdx });
      } else {
        setAnchor({ rowIdx, colIdx });
        setFocus({ rowIdx, colIdx });
        isDraggingRef.current = true;
      }
      gridFocusRef.current?.focus();
    },
    [editingCell, anchor, commitEdit]
  );

  const handleCellMouseEnter = useCallback((rowIdx: number, colIdx: number) => {
    if (!isDraggingRef.current) return;
    setFocus({ rowIdx, colIdx });
  }, []);

  const handleGridCopy = (e: React.ClipboardEvent) => {
    if (editingCell) return; // Allow normal text copy inside active input
    if (!selectionRange) return;
    const tsv = buildSelectionTsv();
    e.preventDefault();
    e.clipboardData.setData('text/plain', tsv);
    if (selectionStats) {
      onNotify?.(
        `Copied ${selectionStats.rowsCount}×${selectionStats.colsCount} cell${selectionStats.cellCount === 1 ? '' : 's'} (Excel format).`
      );
    }
  };

  const handleGridCut = (e: React.ClipboardEvent) => {
    if (editingCell) return;
    if (!selectionRange) return;
    const tsv = buildSelectionTsv();
    e.preventDefault();
    e.clipboardData.setData('text/plain', tsv);
    if (isEditable) {
      clearSelection();
    } else if (pad.isPreview) {
      onRequireSignIn();
    }
  };

  const handleGridPaste = (e: React.ClipboardEvent) => {
    const text = e.clipboardData.getData('text/plain');
    if (!text) return;

    // Inside inline editor: let normal single-cell text paste work, intercept multi-cell Excel grids
    if (editingCell) {
      if (text.includes('\t') || text.includes('\n') || text.includes('\r')) {
        e.preventDefault();
        const start = { rowIdx: editingCell.rowIdx, colIdx: editingCell.colIdx };
        setEditingCell(null);
        applyPastedTsv(text, start);
        gridFocusRef.current?.focus();
      }
      return;
    }

    if (!selectionRange) return;
    e.preventDefault();
    applyPastedTsv(text, { rowIdx: selectionRange.r1, colIdx: selectionRange.c1 });
  };

  const handleGridKeyDown = (e: React.KeyboardEvent) => {
    if (editingCell) return;
    if (!focus) return;

    const maxR = visibleRows.length - 1;
    const maxC = analytics.dates.length - 1;
    if (maxR < 0 || maxC < 0) return;

    // Navigation keys
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault();
      const dr = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0;
      const dc = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
      const next = {
        rowIdx: Math.max(0, Math.min(maxR, focus.rowIdx + dr)),
        colIdx: Math.max(0, Math.min(maxC, focus.colIdx + dc)),
      };
      if (e.shiftKey) {
        setFocus(next);
      } else {
        setAnchor(next);
        setFocus(next);
      }
      return;
    }

    if (e.key === 'Tab') {
      e.preventDefault();
      const dc = e.shiftKey ? -1 : 1;
      const next = {
        rowIdx: focus.rowIdx,
        colIdx: Math.max(0, Math.min(maxC, focus.colIdx + dc)),
      };
      setAnchor(next);
      setFocus(next);
      return;
    }

    if (e.key === 'Enter' || e.key === 'F2') {
      e.preventDefault();
      handleStartEdit(focus.rowIdx, focus.colIdx);
      return;
    }

    if (e.key === 'Delete' || e.key === 'Backspace') {
      e.preventDefault();
      clearSelection();
      return;
    }

    if (e.key === 'Escape') {
      setAnchor(null);
      setFocus(null);
      return;
    }

    // Typing a number or decimal directly starts editing like Excel
    if (!e.ctrlKey && !e.metaKey && !e.altKey && /^[0-9.]$/.test(e.key)) {
      e.preventDefault();
      handleStartEdit(focus.rowIdx, focus.colIdx, e.key);
    }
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
                  ? 'Drag to select · Ctrl+C / Ctrl+V works 1:1 with Excel · Double-click WBS row info to edit'
                  : 'Select & copy with Ctrl+C · Sign in to paste or edit'}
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

      {/* Excel-style Selection Status Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 bg-slate-100/80 border border-slate-200 rounded-lg text-xs text-slate-600 min-h-[36px]">
        {selectionStats ? (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono tabular-nums text-[11px] text-slate-800">
            <span>
              <strong>{selectionStats.rowsCount}×{selectionStats.colsCount}</strong>{' '}
              ({selectionStats.cellCount} {selectionStats.cellCount === 1 ? 'cell' : 'cells'})
            </span>
            <span className="text-slate-300" aria-hidden="true">|</span>
            <span>Sum: <strong>{selectionStats.sum.toFixed(2)}%</strong></span>
            {selectionStats.numericCount > 1 && (
              <>
                <span className="text-slate-300" aria-hidden="true">|</span>
                <span>Avg: <strong>{selectionStats.avg.toFixed(2)}%</strong></span>
              </>
            )}
          </div>
        ) : (
          <span className="text-xs text-slate-500">
            Click a cell or drag to select a range. Each cell copies and pastes 1:1 with Excel.
          </span>
        )}

        <div className="flex items-center gap-2">
          {selectionStats && (
            <>
              <button
                type="button"
                onClick={() => void copySelectionToClipboard()}
                className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50"
              >
                <Copy className="w-3 h-3" />
                Copy
              </button>
              {isEditable && (
                <button
                  type="button"
                  onClick={clearSelection}
                  className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-red-50 hover:text-red-700 hover:border-red-200"
                >
                  <Eraser className="w-3 h-3" />
                  Clear
                </button>
              )}
            </>
          )}
        </div>
      </div>

      {/* Spreadsheet Matrix */}
      <div
        ref={gridFocusRef}
        tabIndex={0}
        onCopy={handleGridCopy}
        onCut={handleGridCut}
        onPaste={handleGridPaste}
        onKeyDown={handleGridKeyDown}
        className="bg-white border border-slate-300 rounded-xl overflow-hidden focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600/40"
      >
        <div ref={scrollContainerRef} className="overflow-auto max-h-[66vh] matrix-scroll relative">
          <table className="border-collapse text-[11px] tabular-nums w-max min-w-full">
            <thead className="sticky top-0 z-30 bg-slate-100 text-slate-700">
              <tr>
                <th className="sticky left-0 z-40 bg-slate-100 border-b border-r border-slate-300 px-2 py-2.5 text-left font-semibold w-[44px] min-w-[44px] max-w-[44px] overflow-hidden">
                  No
                </th>
                <th className="sticky left-[44px] z-40 bg-slate-100 border-b border-r border-slate-300 px-2.5 py-2.5 text-left font-semibold w-[196px] min-w-[196px] max-w-[196px] overflow-hidden">
                  Activities
                </th>
                <th className="hidden md:table-cell sticky left-[240px] z-40 bg-slate-100 border-b border-r border-slate-300 px-2 py-2.5 text-center font-semibold w-[74px] min-w-[74px] max-w-[74px] overflow-hidden">
                  Plan Start
                </th>
                <th className="hidden md:table-cell sticky left-[314px] z-40 bg-slate-100 border-b border-r border-slate-300 px-2 py-2.5 text-center font-semibold w-[74px] min-w-[74px] max-w-[74px] overflow-hidden">
                  Plan Finish
                </th>
                <th className="hidden lg:table-cell sticky left-[388px] z-40 bg-slate-100 border-b border-r border-slate-300 px-1.5 py-2.5 text-center font-semibold w-[44px] min-w-[44px] max-w-[44px] overflow-hidden">
                  Dur
                </th>
                <th className="sticky left-[240px] md:left-[388px] lg:left-[432px] z-40 bg-slate-100 border-b border-r border-slate-300 px-1.5 py-2.5 text-right font-semibold w-[52px] min-w-[52px] max-w-[52px] overflow-hidden">
                  Wt
                </th>
                <th className="sticky left-[292px] md:left-[440px] lg:left-[484px] z-40 bg-slate-100 border-b border-r border-slate-300 px-2 py-2.5 text-left font-semibold w-[64px] min-w-[64px] max-w-[64px] overflow-hidden">
                  Metric
                </th>
                <th className="sticky left-[356px] md:left-[504px] lg:left-[548px] z-40 bg-slate-100 border-b border-r-2 border-slate-400 px-2 py-2.5 text-right font-semibold w-[62px] min-w-[62px] max-w-[62px] overflow-hidden shadow-[4px_0_6px_-2px_rgba(15,23,42,0.12)]">
                  Cumm %
                </th>

                {analytics.dates.map((dt) => {
                  const isRep = dt === pad.reportingDate;
                  return (
                    <th
                      key={dt}
                      ref={isRep ? reportingHeaderRef : undefined}
                      className={`border-b border-r border-slate-300 px-0.5 py-1.5 font-mono text-[10px] font-medium w-[44px] min-w-[44px] h-[72px] align-bottom select-none ${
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
                  rowIndexLookup={rowIndexLookup}
                  isEditable={isEditable}
                  editingCell={editingCell}
                  selectionRange={selectionRange}
                  activeAnchor={anchor}
                  onCellMouseDown={handleCellMouseDown}
                  onCellMouseEnter={handleCellMouseEnter}
                  onStartEdit={handleStartEdit}
                  onChangeDraft={(draft) => setEditingCell((prev) => (prev ? { ...prev, draft } : null))}
                  onCommitEdit={commitEdit}
                  onCancelEdit={() => {
                    setEditingCell(null);
                    gridFocusRef.current?.focus();
                  }}
                  onEditActivity={(act) => setEditingActivity(act)}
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
      <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-slate-600 px-1">
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
          <span className="flex items-center gap-1.5">
            <span className="inline-block w-3.5 h-3.5 bg-orange-100 border border-orange-300 rounded-xs" /> Planned active day
          </span>
          <span className="flex items-center gap-1.5">
            <span className="inline-block w-3.5 h-3.5 bg-teal-50 border border-teal-300 rounded-xs" /> Actual earned day
          </span>
          <span className="flex items-center gap-1.5">
            <span className="inline-block w-3.5 h-3.5 bg-amber-200 border border-amber-500 rounded-xs" /> Reporting cut-off column
          </span>
          <span className="flex items-center gap-1.5">
            <span className="inline-block w-3.5 h-3.5 bg-blue-600/15 border border-blue-600 rounded-xs" /> Selected range
          </span>
        </div>
        <span className="text-[11px] text-slate-500">
          Double-click or press Enter to edit · Delete clears selected range
        </span>
      </div>

      <EditActivityModal
        activity={editingActivity}
        categories={existingCategoryOptions}
        isSaving={isSaving}
        onClose={() => setEditingActivity(null)}
        onSave={onUpdateActivity}
      />
    </div>
  );
}

interface CategoryBlockProps {
  category: PadAnalytics['categories'][number];
  dates: string[];
  reportingDate: string;
  rowMode: RowMode;
  rowIndexLookup: Map<string, number>;
  isEditable: boolean;
  editingCell: {
    activityId: string;
    rowType: 'plan' | 'actual';
    date: string;
    rowIdx: number;
    colIdx: number;
    draft: string;
  } | null;
  selectionRange: NormalizedRange | null;
  activeAnchor: CellCoord | null;
  onCellMouseDown: (rowIdx: number, colIdx: number, e: React.MouseEvent) => void;
  onCellMouseEnter: (rowIdx: number, colIdx: number) => void;
  onStartEdit: (rowIdx: number, colIdx: number) => void;
  onChangeDraft: (draft: string) => void;
  onCommitEdit: (moveDir?: 'down' | 'right' | 'left' | 'up') => void;
  onCancelEdit: () => void;
  onEditActivity: (activity: ActivityComputed) => void;
  onDeleteActivity: (activityId: string) => Promise<void>;
}

function CategoryBlock({
  category,
  dates,
  reportingDate,
  rowMode,
  rowIndexLookup,
  isEditable,
  editingCell,
  selectionRange,
  activeAnchor,
  onCellMouseDown,
  onCellMouseEnter,
  onStartEdit,
  onChangeDraft,
  onCommitEdit,
  onCancelEdit,
  onEditActivity,
  onDeleteActivity,
}: CategoryBlockProps) {
  return (
    <>
      <tr className="bg-amber-50 border-t border-b border-slate-300 font-semibold text-slate-900">
        <td className="sticky left-0 z-20 bg-amber-50 border-r border-slate-300 px-2 py-2 font-mono w-[44px] min-w-[44px] max-w-[44px] overflow-hidden">
          {category.categoryCode}
        </td>
        <td className="sticky left-[44px] z-20 bg-amber-50 border-r border-slate-300 px-2.5 py-2 truncate w-[196px] min-w-[196px] max-w-[196px] overflow-hidden">
          {category.categoryName}
        </td>
        <td className="hidden md:table-cell sticky left-[240px] z-20 bg-amber-50 border-r border-slate-300 w-[74px] min-w-[74px] max-w-[74px]" />
        <td className="hidden md:table-cell sticky left-[314px] z-20 bg-amber-50 border-r border-slate-300 w-[74px] min-w-[74px] max-w-[74px]" />
        <td className="hidden lg:table-cell sticky left-[388px] z-20 bg-amber-50 border-r border-slate-300 w-[44px] min-w-[44px] max-w-[44px]" />
        <td className="sticky left-[240px] md:left-[388px] lg:left-[432px] z-20 bg-amber-50 border-r border-slate-300 px-1.5 py-2 text-right font-mono w-[52px] min-w-[52px] max-w-[52px] overflow-hidden">
          {category.weight.toFixed(0)}%
        </td>
        <td className="sticky left-[292px] md:left-[440px] lg:left-[484px] z-20 bg-amber-50 border-r border-slate-300 px-2 py-2 text-slate-600 text-[10px] w-[64px] min-w-[64px] max-w-[64px] overflow-hidden">
          Rollup
        </td>
        <td className="sticky left-[356px] md:left-[504px] lg:left-[548px] z-20 bg-amber-50 border-r-2 border-slate-400 px-2 py-2 text-right font-mono text-slate-900 w-[62px] min-w-[62px] max-w-[62px] overflow-hidden shadow-[4px_0_6px_-2px_rgba(15,23,42,0.12)]">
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
            planRowIdx={rowIndexLookup.get(`${act.id}:plan`) ?? -1}
            actualRowIdx={rowIndexLookup.get(`${act.id}:actual`) ?? -1}
            span={span}
            isEditable={isEditable}
            editingCell={editingCell}
            selectionRange={selectionRange}
            activeAnchor={activeAnchor}
            onCellMouseDown={onCellMouseDown}
            onCellMouseEnter={onCellMouseEnter}
            onStartEdit={onStartEdit}
            onChangeDraft={onChangeDraft}
            onCommitEdit={onCommitEdit}
            onCancelEdit={onCancelEdit}
            onEditActivity={onEditActivity}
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
  planRowIdx: number;
  actualRowIdx: number;
  span: number;
  isEditable: boolean;
  editingCell: {
    activityId: string;
    rowType: 'plan' | 'actual';
    date: string;
    rowIdx: number;
    colIdx: number;
    draft: string;
  } | null;
  selectionRange: NormalizedRange | null;
  activeAnchor: CellCoord | null;
  onCellMouseDown: (rowIdx: number, colIdx: number, e: React.MouseEvent) => void;
  onCellMouseEnter: (rowIdx: number, colIdx: number) => void;
  onStartEdit: (rowIdx: number, colIdx: number) => void;
  onChangeDraft: (draft: string) => void;
  onCommitEdit: (moveDir?: 'down' | 'right' | 'left' | 'up') => void;
  onCancelEdit: () => void;
  onEditActivity: (activity: ActivityComputed) => void;
  onDeleteActivity: (activityId: string) => Promise<void>;
}

function ActivityRowPair({
  act,
  dates,
  reportingDate,
  showPlan,
  showActual,
  planRowIdx,
  actualRowIdx,
  span,
  isEditable,
  editingCell,
  selectionRange,
  activeAnchor,
  onCellMouseDown,
  onCellMouseEnter,
  onStartEdit,
  onChangeDraft,
  onCommitEdit,
  onCancelEdit,
  onEditActivity,
  onDeleteActivity,
}: ActivityRowPairProps) {
  const renderSharedMetaCells = () => (
    <>
      <td
        rowSpan={span}
        onDoubleClick={() => isEditable && onEditActivity(act)}
        title={isEditable ? 'Double-click to edit WBS row' : undefined}
        className={`sticky left-0 z-20 bg-white border-b border-r border-slate-300 px-2 py-1.5 font-mono text-slate-600 align-middle w-[44px] min-w-[44px] max-w-[44px] overflow-hidden ${isEditable ? 'cursor-pointer' : ''}`}
      >
        {act.code}.
      </td>
      <td
        rowSpan={span}
        onDoubleClick={() => isEditable && onEditActivity(act)}
        className="sticky left-[44px] z-20 bg-white border-b border-r border-slate-300 px-2.5 py-1.5 align-middle group w-[196px] min-w-[196px] max-w-[196px] overflow-hidden"
      >
        <div className="flex items-center justify-between gap-1 w-full overflow-hidden">
          <span className="font-medium text-slate-900 truncate" title={act.name}>
            {act.name}
          </span>
          {isEditable && (
            <div className="flex items-center gap-0.5 shrink-0">
              <button
                type="button"
                onClick={() => onEditActivity(act)}
                aria-label={`Edit ${act.name}`}
                title="Edit WBS activity, dates & weight"
                className="opacity-70 lg:opacity-0 lg:group-hover:opacity-100 focus:opacity-100 text-slate-400 hover:text-blue-700 transition-opacity p-0.5"
              >
                <Pencil className="w-3 h-3" />
              </button>
              <button
                type="button"
                onClick={() => void onDeleteActivity(act.id)}
                aria-label={`Delete ${act.name}`}
                title="Delete WBS activity"
                className="opacity-70 lg:opacity-0 lg:group-hover:opacity-100 focus:opacity-100 text-slate-400 hover:text-red-600 transition-opacity p-0.5"
              >
                <Trash2 className="w-3 h-3" />
              </button>
            </div>
          )}
        </div>
      </td>
      <td
        rowSpan={span}
        onDoubleClick={() => isEditable && onEditActivity(act)}
        title={isEditable ? 'Double-click to edit Plan Start' : undefined}
        className={`hidden md:table-cell sticky left-[240px] z-20 bg-white border-b border-r border-slate-300 px-1.5 py-1.5 text-center font-mono text-[10px] text-slate-600 align-middle whitespace-nowrap w-[74px] min-w-[74px] max-w-[74px] overflow-hidden ${isEditable ? 'cursor-pointer hover:bg-slate-50' : ''}`}
      >
        {formatDisplayDate(act.planStart)}
      </td>
      <td
        rowSpan={span}
        onDoubleClick={() => isEditable && onEditActivity(act)}
        title={isEditable ? 'Double-click to edit Plan Finish' : undefined}
        className={`hidden md:table-cell sticky left-[314px] z-20 bg-white border-b border-r border-slate-300 px-1.5 py-1.5 text-center font-mono text-[10px] text-slate-600 align-middle whitespace-nowrap w-[74px] min-w-[74px] max-w-[74px] overflow-hidden ${isEditable ? 'cursor-pointer hover:bg-slate-50' : ''}`}
      >
        {formatDisplayDate(act.planFinish)}
      </td>
      <td
        rowSpan={span}
        onDoubleClick={() => isEditable && onEditActivity(act)}
        className="hidden lg:table-cell sticky left-[388px] z-20 bg-white border-b border-r border-slate-300 px-1.5 py-1.5 text-center font-mono text-slate-700 align-middle w-[44px] min-w-[44px] max-w-[44px] overflow-hidden"
      >
        {act.durationDays}
      </td>
      <td
        rowSpan={span}
        onDoubleClick={() => isEditable && onEditActivity(act)}
        title={isEditable ? 'Double-click to edit Weight (Wt %)' : undefined}
        className={`sticky left-[240px] md:left-[388px] lg:left-[432px] z-20 bg-white border-b border-r border-slate-300 px-1.5 py-1.5 text-right font-mono font-medium text-slate-900 align-middle w-[52px] min-w-[52px] max-w-[52px] overflow-hidden ${isEditable ? 'cursor-pointer hover:bg-slate-50' : ''}`}
      >
        {act.weighting.toFixed(0)}%
      </td>
    </>
  );

  const renderDayCells = (rowType: 'plan' | 'actual', rowIdx: number) => {
    const map = rowType === 'plan' ? act.planDays : act.actualDays;
    return dates.map((dt, colIdx) => {
      const val = map[dt];
      const hasValue = val !== undefined && Number.isFinite(val);
      const isRep = dt === reportingDate;
      const isEditing =
        editingCell?.activityId === act.id &&
        editingCell.rowType === rowType &&
        editingCell.date === dt;

      const inSelection =
        selectionRange !== null &&
        rowIdx >= selectionRange.r1 &&
        rowIdx <= selectionRange.r2 &&
        colIdx >= selectionRange.c1 &&
        colIdx <= selectionRange.c2;

      const isAnchor =
        activeAnchor !== null && activeAnchor.rowIdx === rowIdx && activeAnchor.colIdx === colIdx;

      const onSelTop = inSelection && selectionRange && rowIdx === selectionRange.r1;
      const onSelBottom = inSelection && selectionRange && rowIdx === selectionRange.r2;
      const onSelLeft = inSelection && selectionRange && colIdx === selectionRange.c1;
      const onSelRight = inSelection && selectionRange && colIdx === selectionRange.c2;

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
      if (inSelection && !isAnchor && !isEditing) {
        bgClass = 'bg-blue-100/85 text-slate-950';
      }

      const selBorderClasses = [
        onSelTop ? 'border-t-2 border-t-blue-600' : 'border-t-transparent',
        onSelBottom ? 'border-b-2 border-b-blue-600' : 'border-b border-b-slate-200',
        onSelLeft ? 'border-l-2 border-l-blue-600' : isRep ? 'border-l-2 border-l-amber-400' : '',
        onSelRight ? 'border-r-2 border-r-blue-600' : isRep ? 'border-r-2 border-r-amber-400' : 'border-r border-r-slate-200',
      ].join(' ');

      return (
        <td
          key={dt}
          onMouseDown={(e) => onCellMouseDown(rowIdx, colIdx, e)}
          onMouseEnter={() => onCellMouseEnter(rowIdx, colIdx)}
          onDoubleClick={() => !isEditing && onStartEdit(rowIdx, colIdx)}
          className={`relative p-0 text-center font-mono text-[10px] w-[44px] min-w-[44px] h-[24px] select-none cursor-cell ${bgClass} ${selBorderClasses} ${
            isAnchor && !isEditing ? 'outline-2 -outline-offset-2 outline-blue-700 z-[5]' : ''
          }`}
        >
          {isEditing ? (
            <input
              type="text"
              inputMode="decimal"
              autoFocus
              value={editingCell.draft}
              onChange={(e) => onChangeDraft(e.target.value)}
              onBlur={() => onCommitEdit()}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  onCommitEdit(e.shiftKey ? 'up' : 'down');
                } else if (e.key === 'Tab') {
                  e.preventDefault();
                  onCommitEdit(e.shiftKey ? 'left' : 'right');
                } else if (e.key === 'Escape') {
                  e.preventDefault();
                  onCancelEdit();
                }
              }}
              className="matrix-input w-full h-full px-0.5 text-center text-[10px] font-mono bg-white border-2 border-blue-600 focus:outline-none text-slate-900"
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
          <td className="sticky left-[292px] md:left-[440px] lg:left-[484px] z-20 bg-orange-50 border-b border-r border-slate-300 px-2 py-1 text-[10px] font-medium text-slate-700 whitespace-nowrap w-[64px] min-w-[64px] max-w-[64px] overflow-hidden">
            % Plan
          </td>
          <td className="sticky left-[356px] md:left-[504px] lg:left-[548px] z-20 bg-orange-50 border-b border-r-2 border-slate-400 px-2 py-1 text-right font-mono text-[10px] text-slate-800 w-[62px] min-w-[62px] max-w-[62px] overflow-hidden shadow-[4px_0_6px_-2px_rgba(15,23,42,0.12)]">
            {act.planTotalPct.toFixed(1)}%
          </td>
          {renderDayCells('plan', planRowIdx)}
        </tr>
      )}

      {showActual && (
        <tr>
          {!showPlan && renderSharedMetaCells()}
          <td className="sticky left-[292px] md:left-[440px] lg:left-[484px] z-20 bg-white border-b border-r border-slate-300 px-2 py-1 text-[10px] font-medium text-teal-800 whitespace-nowrap w-[64px] min-w-[64px] max-w-[64px] overflow-hidden">
            % Actual
          </td>
          <td className="sticky left-[356px] md:left-[504px] lg:left-[548px] z-20 bg-white border-b border-r-2 border-slate-400 px-2 py-1 text-right font-mono text-[10px] font-medium text-teal-900 w-[62px] min-w-[62px] max-w-[62px] overflow-hidden shadow-[4px_0_6px_-2px_rgba(15,23,42,0.12)]">
            {act.actualToDatePct.toFixed(1)}%
          </td>
          {renderDayCells('actual', actualRowIdx)}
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
  const rowBg = isActualRow ? 'bg-teal-50' : isHighlighted ? 'bg-blue-50' : 'bg-slate-100';
  return (
    <tr className={`${rowBg} border-b border-slate-300 font-semibold text-slate-900`}>
      <td className={`sticky left-0 z-30 ${rowBg} border-r border-slate-300 px-2 py-1.5 w-[44px] min-w-[44px] max-w-[44px]`} />
      <td className={`sticky left-[44px] z-30 ${rowBg} border-r border-slate-300 px-2.5 py-1.5 w-[196px] min-w-[196px] max-w-[196px]`} />
      <td className={`hidden md:table-cell sticky left-[240px] z-30 ${rowBg} border-r border-slate-300 w-[74px] min-w-[74px] max-w-[74px]`} />
      <td className={`hidden md:table-cell sticky left-[314px] z-30 ${rowBg} border-r border-slate-300 w-[74px] min-w-[74px] max-w-[74px]`} />
      <td className={`hidden lg:table-cell sticky left-[388px] z-30 ${rowBg} border-r border-slate-300 w-[44px] min-w-[44px] max-w-[44px]`} />
      <td className={`sticky left-[240px] md:left-[388px] lg:left-[432px] z-30 ${rowBg} border-r border-slate-300 px-1.5 py-1.5 text-right w-[52px] min-w-[52px] max-w-[52px]`}>
        {weightLabel}
      </td>
      <td className={`sticky left-[292px] md:left-[440px] lg:left-[484px] z-30 ${rowBg} border-r-2 border-slate-400 px-2 py-1.5 whitespace-nowrap w-[126px] min-w-[126px] max-w-[126px] overflow-hidden shadow-[4px_0_6px_-2px_rgba(15,23,42,0.12)]`} colSpan={2}>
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
