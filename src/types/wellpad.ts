export type ForecastMethod = 'rolling14' | 'spi' | 'linear';

export type WellPadStatus = 'planning' | 'active' | 'completed' | 'on_hold';

export type AppView = 'portfolio' | 'overview' | 'matrix' | 'analytics' | 'parameters';

export interface WellPad {
  id: string;
  ownerId: string;
  name: string;
  code: string;
  field: string;
  contractor: string;
  rigName: string;
  targetDepth: string;
  wellCount: number;
  budgetUsd: number;
  startDate: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD
  reportingDate: string; // YYYY-MM-DD
  forecastMethod: ForecastMethod;
  status: WellPadStatus;
  notes: string;
  activityCount: number;
  actualProgressPct: number;
  plannedProgressPct: number;
  spi: number;
  isPreview?: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface PadEditor {
  id: string;
  ownerId: string;
  wellPadId: string;
  email: string;
  label?: string;
  role: 'editor';
  addedBy: string;
  createdAt?: unknown;
}

export interface DailyLog {
  id: string;
  ownerId: string;
  wellPadId: string;
  logDate: string; // YYYY-MM-DD
  remark: string;
  authorUid: string;
  authorName?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface WbsActivity {
  id: string;
  ownerId: string;
  wellPadId: string;
  code: string;
  categoryCode: string;
  categoryName: string;
  name: string;
  sortOrder: number;
  planStart: string; // YYYY-MM-DD
  planFinish: string; // YYYY-MM-DD
  durationDays: number;
  weighting: number;
  planDays: Record<string, number>;
  actualDays: Record<string, number>;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface DailySeriesPoint {
  date: string;
  label: string;
  shortLabel: string;
  dayIndex: number;
  planDaily: number;
  planCum: number;
  actualDaily: number | null;
  actualCum: number | null;
  varianceCum: number | null;
  rolling7Rate: number | null;
  forecastCum: number | null;
  forecastRolling14: number | null;
  forecastSpi: number | null;
  forecastLinear: number | null;
  requiredDailyRate: number | null;
  isPastOrReporting: boolean;
  isReportingDate: boolean;
  isPlanFinish: boolean;
  isForecastExtension: boolean;
}

export interface CategorySummary {
  categoryCode: string;
  categoryName: string;
  weight: number;
  plannedEarned: number;
  actualEarned: number;
  categoryProgressPct: number;
  categoryPlannedPct: number;
  variancePts: number;
  activities: ActivityComputed[];
}

export interface ActivityComputed extends WbsActivity {
  planTotalPct: number;
  plannedToDatePct: number;
  actualToDatePct: number;
  actualTotalPct: number;
  completionPct: number;
  variancePts: number;
  daysOverdue: number;
  status: 'completed' | 'in_progress' | 'delayed' | 'not_started';
}

export interface ForecastModelResult {
  method: ForecastMethod;
  label: string;
  shortLabel: string;
  description: string;
  dailyRate: number;
  predictedFinishDate: string | null;
  slipDays: number | null;
  progressAtPlanFinish: number;
  onTrack: boolean;
}

export interface PadAnalytics {
  dates: string[];
  chartSeries: DailySeriesPoint[];
  categories: CategorySummary[];
  activities: ActivityComputed[];
  totalWeight: number;
  plannedToDatePct: number;
  actualToDatePct: number;
  variancePts: number;
  spi: number;
  elapsedDays: number;
  totalPlannedDays: number;
  remainingPlannedDays: number;
  avgDailyRate: number;
  rolling7Rate: number;
  rolling14Rate: number;
  requiredDailyRate: number;
  forecasts: Record<ForecastMethod, ForecastModelResult>;
  activeForecast: ForecastModelResult;
  completedCount: number;
  delayedCount: number;
  inProgressCount: number;
  notStartedCount: number;
}
