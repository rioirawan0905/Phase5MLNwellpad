import { addDays, diffDays } from './dates';
import type { WbsActivity, WellPad } from '../types/wellpad';

/** Helper to populate a contiguous date range with a daily percentage increment. */
function fillRange(
  start: string,
  end: string,
  value: number,
  target: Record<string, number> = {}
): Record<string, number> {
  const days = diffDays(start, end) + 1;
  for (let i = 0; i < days; i++) {
    target[addDays(start, i)] = value;
  }
  return target;
}

export const REFERENCE_WELL_PAD_BASE: Omit<WellPad, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'> = {
  name: 'Well Pad WP-14 (Reference Matrix)',
  code: 'WP-14',
  field: 'Central Basin Sector B',
  contractor: 'PT GeoCivil Drilling Services',
  rigName: 'Rig #27 — 1500 HP',
  targetDepth: '3,200 m TVD',
  wellCount: 4,
  budgetUsd: 1_850_000,
  startDate: '2026-11-01',
  endDate: '2027-01-19',
  reportingDate: '2026-12-19',
  forecastMethod: 'rolling14',
  status: 'active',
  notes:
    'Loaded from baseline daily tracking matrix (Nov 1, 2026 – Jan 19, 2027). Concrete Cellar Box and Surface Concrete Pad require recovery scheduling following conductor casing surge on Dec 17–19.',
  activityCount: 23,
  actualProgressPct: 57.0,
  plannedProgressPct: 70.6,
  spi: 0.81,
};

type ActivitySeed = Omit<WbsActivity, 'id' | 'ownerId' | 'wellPadId' | 'createdAt' | 'updatedAt'>;

/**
 * Exact WBS matrix transcribed from the attached well pad construction tracking spreadsheet.
 * Total weighting = 100.0%. Total actual earned through 2026-12-19 = 57.0%. Total plan through 2026-12-19 = 70.6%.
 */
export function buildReferenceActivities(): ActivitySeed[] {
  // 1.1 Earthwork (17%)
  const p11 = fillRange('2026-11-07', '2026-11-10', 2.0, fillRange('2026-11-01', '2026-11-06', 1.5));
  const a11 = fillRange(
    '2026-11-11',
    '2026-11-21',
    0.5,
    fillRange(
      '2026-11-07',
      '2026-11-10',
      1.0,
      fillRange('2026-11-02', '2026-11-06', 0.5, { '2026-11-01': 5.0 })
    )
  ); // 5.0 + 2.5 + 4.0 + 5.5 = 17.0%

  // 1.2 Gypsum 1st Layer (8%)
  const p12 = fillRange('2026-11-15', '2026-11-22', 1.0);
  const a12 = {
    ...fillRange('2026-11-23', '2026-11-27', 0.5),
    '2026-11-28': 0.8,
    '2026-11-29': 0.8,
    '2026-11-30': 0.0,
    '2026-12-01': 0.0,
    '2026-12-02': 0.0,
    ...fillRange('2026-12-03', '2026-12-11', 0.4),
    '2026-12-12': 0.3,
  }; // 2.5 + 1.6 + 3.6 + 0.3 = 8.0%

  // 1.3 Gypsum 2nd Layer (8%)
  const p13 = fillRange('2026-11-22', '2026-11-29', 1.0);
  const a13 = {
    ...fillRange('2026-11-27', '2026-11-29', 0.5),
    ...fillRange('2026-11-30', '2026-12-05', 0.0),
    '2026-12-06': 0.2,
    '2026-12-07': 0.0,
    ...fillRange('2026-12-08', '2026-12-19', 0.4),
  }; // 1.5 + 0.2 + 4.8 = 6.5%

  // 2.1 Earthwork (8%)
  const p21 = fillRange('2026-11-03', '2026-11-10', 1.0);
  const a21 = {
    ...fillRange('2026-11-08', '2026-11-13', 1.0),
    ...fillRange('2026-12-15', '2026-12-19', 0.1),
  }; // 6.0 + 0.5 = 6.5%

  // 2.2 Gypsum 1st Layer (5%)
  const p22 = {
    '2026-11-10': 0.5,
    '2026-11-11': 0.5,
    '2026-11-12': 1.0,
    '2026-11-13': 1.5,
    '2026-11-14': 1.5,
  };
  const a22 = {
    ...fillRange('2026-11-17', '2026-11-25', 0.2),
    '2026-11-26': 1.0,
    '2026-11-27': 1.0,
    ...fillRange('2026-12-07', '2026-12-09', 0.4),
  }; // 1.8 + 2.0 + 1.2 = 5.0%

  // 2.3 Gypsum 2nd Layer (5%)
  const p23 = {
    '2027-01-03': 1.0,
    '2027-01-04': 2.0,
    '2027-01-05': 2.0,
  };
  const a23 = {
    '2026-11-29': 0.2,
    '2026-11-30': 0.2,
    '2026-12-01': 0.0,
    '2026-12-02': 0.0,
    '2026-12-03': 0.0,
    '2026-12-04': 0.2,
    '2026-12-05': 0.2,
    '2026-12-06': 0.5,
    '2026-12-07': 0.5,
    ...fillRange('2026-12-08', '2026-12-15', 0.4),
  }; // 0.4 + 0.4 + 1.0 + 3.2 = 5.0%

  // 3.1 Excavation (2%)
  const p31 = {
    '2026-11-04': 0.2,
    ...fillRange('2026-11-05', '2026-11-10', 0.3),
  };
  const a31 = {
    ...fillRange('2026-11-12', '2026-11-16', 0.2),
    '2026-12-04': 0.3,
    '2026-12-05': 0.3,
    '2026-12-17': 0.4,
  }; // 1.0 + 0.6 + 0.4 = 2.0%

  // 3.2 Conductor Casing Installation (5%)
  const p32 = {
    ...fillRange('2026-11-11', '2026-11-13', 1.2),
    '2026-11-14': 1.4,
  };
  const a32 = {
    '2026-12-17': 2.0,
    '2026-12-18': 2.0,
    '2026-12-19': 1.0,
  }; // 5.0%

  // 3.3 Backfilling (2%)
  const p33 = {
    '2026-11-15': 0.6,
    '2026-11-16': 0.7,
    '2026-11-17': 0.7,
  };
  const a33 = {
    '2026-12-19': 2.0,
  }; // 2.0%

  // 4. Concrete Cellar Box (11%)
  const p41 = fillRange('2026-11-18', '2026-11-19', 0.5);
  const p42 = {
    ...fillRange('2026-11-20', '2026-11-22', 0.7),
    '2026-11-23': 0.9,
  };
  const p43 = {
    ...fillRange('2026-11-24', '2026-11-28', 0.4),
    ...fillRange('2026-11-29', '2026-12-04', 0.5),
  }; // 2.0 + 3.0 = 5.0%
  const p44 = fillRange('2026-12-05', '2026-12-12', 0.25); // 2.0%

  // 5. Surface Concrete Pad (10%)
  const p51 = { '2026-12-12': 0.6, '2026-12-13': 0.7, '2026-12-14': 0.7 };
  const p52 = { '2026-12-15': 0.6, '2026-12-16': 0.7, '2026-12-17': 0.7 };
  const p53 = {
    '2026-12-17': 0.2,
    '2026-12-18': 0.2,
    '2026-12-19': 0.2,
    '2026-12-20': 0.4,
    '2026-12-21': 0.5,
    ...fillRange('2026-12-22', '2026-12-27', 0.6),
    '2026-12-28': 0.9,
  }; // 0.6 + 0.4 + 0.5 + 3.6 + 0.9 = 6.0%

  // 6. Concrete Drainage (6%)
  const p61 = fillRange('2026-12-29', '2026-12-31', 1.0);
  const p62 = fillRange('2027-01-01', '2027-01-03', 1.0);

  // 7. Pits Construction (13%)
  const p71 = fillRange('2027-01-04', '2027-01-13', 0.5);
  const p72 = fillRange('2027-01-14', '2027-01-17', 0.5);
  const p73 = fillRange('2027-01-16', '2027-01-19', 0.5);
  const p74 = fillRange('2027-01-16', '2027-01-19', 0.5);
  const p75 = fillRange('2027-01-16', '2027-01-19', 0.5);

  return [
    { code: '1.1', categoryCode: '1', categoryName: 'WELL PAD PLATFORM', name: 'Earthwork', sortOrder: 1, planStart: '2026-11-01', planFinish: '2026-11-10', durationDays: 10, weighting: 17, planDays: p11, actualDays: a11 },
    { code: '1.2', categoryCode: '1', categoryName: 'WELL PAD PLATFORM', name: 'Gypsum 1st Layer', sortOrder: 2, planStart: '2026-11-15', planFinish: '2026-11-22', durationDays: 8, weighting: 8, planDays: p12, actualDays: a12 },
    { code: '1.3', categoryCode: '1', categoryName: 'WELL PAD PLATFORM', name: 'Gypsum 2nd Layer', sortOrder: 3, planStart: '2026-11-22', planFinish: '2026-11-29', durationDays: 8, weighting: 8, planDays: p13, actualDays: a13 },

    { code: '2.1', categoryCode: '2', categoryName: 'ACCESS ROAD', name: 'Earthwork', sortOrder: 4, planStart: '2026-11-03', planFinish: '2026-11-10', durationDays: 8, weighting: 8, planDays: p21, actualDays: a21 },
    { code: '2.2', categoryCode: '2', categoryName: 'ACCESS ROAD', name: 'Gypsum 1st Layer', sortOrder: 5, planStart: '2026-11-10', planFinish: '2026-11-14', durationDays: 5, weighting: 5, planDays: p22, actualDays: a22 },
    { code: '2.3', categoryCode: '2', categoryName: 'ACCESS ROAD', name: 'Gypsum 2nd Layer', sortOrder: 6, planStart: '2027-01-03', planFinish: '2027-01-05', durationDays: 3, weighting: 5, planDays: p23, actualDays: a23 },

    { code: '3.1', categoryCode: '3', categoryName: 'WELL CONDUCTOR INSTALLATION', name: 'Excavation', sortOrder: 7, planStart: '2026-11-04', planFinish: '2026-11-10', durationDays: 7, weighting: 2, planDays: p31, actualDays: a31 },
    { code: '3.2', categoryCode: '3', categoryName: 'WELL CONDUCTOR INSTALLATION', name: 'Conductor Casing Installation', sortOrder: 8, planStart: '2026-11-11', planFinish: '2026-11-14', durationDays: 4, weighting: 5, planDays: p32, actualDays: a32 },
    { code: '3.3', categoryCode: '3', categoryName: 'WELL CONDUCTOR INSTALLATION', name: 'Backfilling', sortOrder: 9, planStart: '2026-11-15', planFinish: '2026-11-17', durationDays: 3, weighting: 2, planDays: p33, actualDays: a33 },

    { code: '4.1', categoryCode: '4', categoryName: 'CONCRETE CELLAR BOX', name: 'Lean Concrete', sortOrder: 10, planStart: '2026-11-18', planFinish: '2026-11-19', durationDays: 2, weighting: 1, planDays: p41, actualDays: {} },
    { code: '4.2', categoryCode: '4', categoryName: 'CONCRETE CELLAR BOX', name: 'Reinforced Concrete', sortOrder: 11, planStart: '2026-11-20', planFinish: '2026-11-23', durationDays: 4, weighting: 3, planDays: p42, actualDays: {} },
    { code: '4.3', categoryCode: '4', categoryName: 'CONCRETE CELLAR BOX', name: 'Reinforced Concrete Walls', sortOrder: 12, planStart: '2026-11-24', planFinish: '2026-12-04', durationDays: 11, weighting: 5, planDays: p43, actualDays: {} },
    { code: '4.4', categoryCode: '4', categoryName: 'CONCRETE CELLAR BOX', name: 'Backfilling', sortOrder: 13, planStart: '2026-12-05', planFinish: '2026-12-12', durationDays: 8, weighting: 2, planDays: p44, actualDays: {} },

    { code: '5.1', categoryCode: '5', categoryName: 'SURFACE CONCRETE PAD', name: 'Gypsum 1st Layer', sortOrder: 14, planStart: '2026-12-12', planFinish: '2026-12-14', durationDays: 3, weighting: 2, planDays: p51, actualDays: {} },
    { code: '5.2', categoryCode: '5', categoryName: 'SURFACE CONCRETE PAD', name: 'Gypsum 2nd Layer', sortOrder: 15, planStart: '2026-12-15', planFinish: '2026-12-17', durationDays: 3, weighting: 2, planDays: p52, actualDays: {} },
    { code: '5.3', categoryCode: '5', categoryName: 'SURFACE CONCRETE PAD', name: 'Reinforced Concrete Pad', sortOrder: 16, planStart: '2026-12-17', planFinish: '2026-12-28', durationDays: 12, weighting: 6, planDays: p53, actualDays: {} },

    { code: '6.1', categoryCode: '6', categoryName: 'CONCRETE DRAINAGE', name: 'Reinforced Concrete Base', sortOrder: 17, planStart: '2026-12-29', planFinish: '2026-12-31', durationDays: 3, weighting: 3, planDays: p61, actualDays: {} },
    { code: '6.2', categoryCode: '6', categoryName: 'CONCRETE DRAINAGE', name: 'Reinforced Concrete Walls', sortOrder: 18, planStart: '2027-01-01', planFinish: '2027-01-03', durationDays: 3, weighting: 3, planDays: p62, actualDays: {} },

    { code: '7.1', categoryCode: '7', categoryName: 'PITS CONSTRUCTION', name: 'Flare Pit', sortOrder: 19, planStart: '2027-01-04', planFinish: '2027-01-13', durationDays: 10, weighting: 5, planDays: p71, actualDays: {} },
    { code: '7.2', categoryCode: '7', categoryName: 'PITS CONSTRUCTION', name: '2 x Water Pit', sortOrder: 20, planStart: '2027-01-14', planFinish: '2027-01-17', durationDays: 4, weighting: 2, planDays: p72, actualDays: {} },
    { code: '7.3', categoryCode: '7', categoryName: 'PITS CONSTRUCTION', name: 'Wet Pit', sortOrder: 21, planStart: '2027-01-16', planFinish: '2027-01-19', durationDays: 4, weighting: 2, planDays: p73, actualDays: {} },
    { code: '7.4', categoryCode: '7', categoryName: 'PITS CONSTRUCTION', name: 'Dry Pit', sortOrder: 22, planStart: '2027-01-16', planFinish: '2027-01-19', durationDays: 4, weighting: 2, planDays: p74, actualDays: {} },
    { code: '7.5', categoryCode: '7', categoryName: 'PITS CONSTRUCTION', name: 'All other pits', sortOrder: 23, planStart: '2027-01-16', planFinish: '2027-01-19', durationDays: 4, weighting: 2, planDays: p75, actualDays: {} },
  ];
}

export function buildPreviewPadAndActivities(): { pad: WellPad; activities: WbsActivity[] } {
  const padId = 'preview_wp_14';
  const pad: WellPad = {
    ...REFERENCE_WELL_PAD_BASE,
    id: padId,
    ownerId: 'preview',
    isPreview: true,
  };
  const activities: WbsActivity[] = buildReferenceActivities().map((item, idx) => ({
    ...item,
    id: `preview_act_${idx + 1}`,
    ownerId: 'preview',
    wellPadId: padId,
  }));
  return { pad, activities };
}

/**
 * Generates a fresh WBS schedule shifted to a new plan start date with empty actuals.
 */
export function buildShiftedTemplateActivities(
  newStartDate: string,
  includeReferenceActuals = false
): { activities: ActivitySeed[]; endDate: string } {
  const baseStart = REFERENCE_WELL_PAD_BASE.startDate;
  const offset = diffDays(baseStart, newStartDate);
  const refs = buildReferenceActivities();

  let maxFinish = newStartDate;
  const activities = refs.map((a) => {
    const planStart = addDays(a.planStart, offset);
    const planFinish = addDays(a.planFinish, offset);
    if (planFinish > maxFinish) maxFinish = planFinish;

    const shiftedPlan: Record<string, number> = {};
    for (const [dt, val] of Object.entries(a.planDays)) {
      shiftedPlan[addDays(dt, offset)] = val;
    }

    const shiftedActual: Record<string, number> = {};
    if (includeReferenceActuals) {
      for (const [dt, val] of Object.entries(a.actualDays)) {
        shiftedActual[addDays(dt, offset)] = val;
      }
    }

    return {
      ...a,
      planStart,
      planFinish,
      planDays: shiftedPlan,
      actualDays: shiftedActual,
    };
  });

  return { activities, endDate: maxFinish };
}

/**
 * Evenly distributes an activity's weighting percentage across its planned date window.
 */
export function distributePlanEvenly(
  planStart: string,
  planFinish: string,
  weighting: number
): Record<string, number> {
  const days = Math.max(1, diffDays(planStart, planFinish) + 1);
  const base = Math.floor((weighting / days) * 100) / 100;
  const map: Record<string, number> = {};
  let sum = 0;
  for (let i = 0; i < days; i++) {
    const dt = addDays(planStart, i);
    if (i === days - 1) {
      map[dt] = Number(Math.max(0, weighting - sum).toFixed(2));
    } else {
      map[dt] = base;
      sum += base;
    }
  }
  return map;
}
