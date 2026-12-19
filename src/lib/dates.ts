/**
 * Timezone-safe ISO date utilities (YYYY-MM-DD) for drilling project controls.
 * Avoids UTC/local drift by operating on UTC noon timestamps.
 */

export function parseIsoDate(dateStr: string): Date {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(Date.UTC(y || 2026, (m || 1) - 1, d || 1, 12, 0, 0));
}

export function formatIsoDate(date: Date): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function addDays(dateStr: string, days: number): string {
  const dt = parseIsoDate(dateStr);
  dt.setUTCDate(dt.getUTCDate() + days);
  return formatIsoDate(dt);
}

export function diffDays(startStr: string, endStr: string): number {
  const ms = parseIsoDate(endStr).getTime() - parseIsoDate(startStr).getTime();
  return Math.round(ms / 86_400_000);
}

export function generateDateRange(startStr: string, endStr: string): string[] {
  if (endStr < startStr) return [startStr];
  const count = Math.min(diffDays(startStr, endStr) + 1, 366);
  const out: string[] = [];
  for (let i = 0; i < count; i++) {
    out.push(addDays(startStr, i));
  }
  return out;
}

const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function formatDisplayDate(dateStr: string): string {
  if (!dateStr || dateStr.length < 10) return '—';
  const [y, m, d] = dateStr.split('-').map(Number);
  if (!y || !m || !d) return dateStr;
  return `${d}-${MONTHS_SHORT[m - 1]}-${String(y).slice(-2)}`;
}

export function formatFullDate(dateStr: string): string {
  if (!dateStr || dateStr.length < 10) return '—';
  const [y, m, d] = dateStr.split('-').map(Number);
  if (!y || !m || !d) return dateStr;
  return `${MONTHS_SHORT[m - 1]} ${d}, ${y}`;
}

export function formatMatrixHeaderDate(dateStr: string): string {
  if (!dateStr || dateStr.length < 10) return dateStr;
  const [y, m, d] = dateStr.split('-').map(Number);
  return `${m}/${d}/${y}`;
}

export function formatShortChartDate(dateStr: string): string {
  if (!dateStr || dateStr.length < 10) return dateStr;
  const [, m, d] = dateStr.split('-').map(Number);
  return `${MONTHS_SHORT[m - 1]} ${d}`;
}

export function isValidIsoDate(val: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(val);
}

export function formatCurrency(amount: number): string {
  if (!Number.isFinite(amount) || amount <= 0) return '$0';
  if (amount >= 1_000_000) return `$${(amount / 1_000_000).toFixed(2)}M`;
  if (amount >= 1_000) return `$${(amount / 1_000).toFixed(0)}K`;
  return `$${amount.toFixed(0)}`;
}

export function sanitizeId(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 64) || `id_${Date.now()}`;
}
