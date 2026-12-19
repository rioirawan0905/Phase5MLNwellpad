import { formatMatrixHeaderDate } from './dates';
import type { PadAnalytics, WellPad } from '../types/wellpad';

function escapeCsvCell(val: string | number): string {
  const s = String(val ?? '');
  if (s.includes(',') || s.includes('"') || s.includes('\n')) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export function exportMatrixToCsv(pad: WellPad, analytics: PadAnalytics): void {
  const { dates, categories, chartSeries } = analytics;
  const rows: string[] = [];

  rows.push(
    [
      'No',
      'Activities',
      'Plan Start',
      'Plan Finish',
      'Duration (Day)',
      'Weighting (%)',
      'Metric',
      'Cumm (%)',
      ...dates.map((d) => formatMatrixHeaderDate(d)),
    ]
      .map(escapeCsvCell)
      .join(',')
  );

  for (const cat of categories) {
    rows.push(
      [cat.categoryCode, cat.categoryName, '', '', '', cat.weight.toFixed(1), `${cat.categoryProgressPct.toFixed(2)}%`, '', ...dates.map(() => '')]
        .map(escapeCsvCell)
        .join(',')
    );
    for (const act of cat.activities) {
      rows.push(
        [
          act.code,
          act.name,
          act.planStart,
          act.planFinish,
          act.durationDays,
          act.weighting.toFixed(1),
          '% Plan',
          act.planTotalPct.toFixed(2),
          ...dates.map((d) => (act.planDays[d] !== undefined ? act.planDays[d].toFixed(2) : '')),
        ]
          .map(escapeCsvCell)
          .join(',')
      );
      rows.push(
        [
          '',
          '',
          '',
          '',
          '',
          '',
          '% Actual',
          act.actualToDatePct.toFixed(2),
          ...dates.map((d) => (act.actualDays[d] !== undefined ? act.actualDays[d].toFixed(2) : '')),
        ]
          .map(escapeCsvCell)
          .join(',')
      );
    }
  }

  const byDate = new Map(chartSeries.map((p) => [p.date, p]));
  rows.push(['', 'TOTAL', '', '', '', analytics.totalWeight.toFixed(1), '% Total Plan', '', ...dates.map((d) => (byDate.get(d)?.planDaily ?? 0).toFixed(2))].map(escapeCsvCell).join(','));
  rows.push(['', '', '', '', '', '', '% Plan - Cumm.', '', ...dates.map((d) => (byDate.get(d)?.planCum ?? 0).toFixed(2))].map(escapeCsvCell).join(','));
  rows.push(['', '', '', '', '', '', '% Total Actual', '', ...dates.map((d) => { const v = byDate.get(d)?.actualDaily; return v !== null && v !== undefined ? v.toFixed(2) : ''; })].map(escapeCsvCell).join(','));
  rows.push(['', '', '', '', '', '', '% Actual - Cumm.', '', ...dates.map((d) => { const v = byDate.get(d)?.actualCum; return v !== null && v !== undefined ? v.toFixed(2) : ''; })].map(escapeCsvCell).join(','));

  const blob = new Blob([rows.join('\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${pad.code.replace(/\s+/g, '_')}_progress_matrix_${pad.reportingDate}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
