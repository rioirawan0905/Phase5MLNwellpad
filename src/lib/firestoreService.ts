import {
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from './firebase';
import { addDays, diffDays, sanitizeId } from './dates';
import type {
  AuditAction,
  AuditEntry,
  CostCategory,
  CostEntry,
  DailyLog,
  DailyLogCategory,
  ForecastMethod,
  MilestoneStatus,
  PadEditor,
  PadMilestone,
  WbsActivity,
  WellPad,
  WellPadStatus,
} from '../types/wellpad';

function clampStr(val: string | undefined, max: number): string {
  return (val || '').trim().slice(0, max);
}

function clampCode(val: string | undefined): string {
  const cleaned = (val || 'WP-01').trim().replace(/[^a-zA-Z0-9_\-. ]+/g, '');
  return (cleaned || 'WP-01').slice(0, 32);
}

function clampNum(val: number | undefined, min: number, max: number, fallback = 0): number {
  if (typeof val !== 'number' || !Number.isFinite(val)) return fallback;
  return Math.min(max, Math.max(min, val));
}

function sanitizeDayMap(map: Record<string, number> | undefined): Record<string, number> {
  const out: Record<string, number> = {};
  if (!map) return out;
  const entries = Object.entries(map).filter(([dt, val]) => /^\d{4}-\d{2}-\d{2}$/.test(dt) && typeof val === 'number' && Number.isFinite(val) && val >= 0);
  entries.slice(0, 366).forEach(([dt, val]) => {
    out[dt] = Math.round(clampNum(val, 0, 100) * 1000) / 1000;
  });
  return out;
}

const PUBLIC_PAD_STATUSES: WellPadStatus[] = ['planning', 'active', 'completed', 'on_hold'];

export async function listPublicWellPads(): Promise<WellPad[]> {
  const path = 'wellPads';
  try {
    const q = query(
      collection(db, path),
      where('status', 'in', PUBLIC_PAD_STATUSES),
      limit(30)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<WellPad, 'id'>) }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function listPublicPadActivities(wellPadId: string): Promise<WbsActivity[]> {
  const path = `wellPads/${wellPadId}/activities`;
  try {
    const q = query(collection(db, path), limit(100));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<WbsActivity, 'id'>) }))
      .sort((a, b) => a.sortOrder - b.sortOrder);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function listUserWellPads(uid: string): Promise<WellPad[]> {
  const path = 'wellPads';
  try {
    const q = query(collection(db, path), where('ownerId', '==', uid), limit(30));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<WellPad, 'id'>) }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function listPadActivities(wellPadId: string, uid: string): Promise<WbsActivity[]> {
  const path = `wellPads/${wellPadId}/activities`;
  try {
    const q = query(collection(db, path), where('ownerId', '==', uid), limit(100));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<WbsActivity, 'id'>) }))
      .sort((a, b) => a.sortOrder - b.sortOrder);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export function emailToEditorKey(email: string): string {
  return email.trim().toLowerCase().replace(/[^a-z0-9]/g, '_').slice(0, 128);
}

export async function checkIsPadEditor(wellPadId: string, email: string): Promise<boolean> {
  const cleanEmail = email.trim().toLowerCase();
  if (!cleanEmail || cleanEmail.length < 3 || cleanEmail.length > 120) return false;
  const key = emailToEditorKey(cleanEmail);
  try {
    const snap = await getDoc(doc(db, 'wellPads', wellPadId, 'editors', key));
    return snap.exists();
  } catch {
    return false;
  }
}

export async function listPadEditors(wellPadId: string): Promise<PadEditor[]> {
  const path = `wellPads/${wellPadId}/editors`;
  try {
    const q = query(collection(db, path), limit(50));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<PadEditor, 'id'>) }))
      .sort((a, b) => a.email.localeCompare(b.email));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function addPadEditor(
  wellPadId: string,
  email: string,
  label?: string
): Promise<PadEditor> {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('You must be signed in as the pad owner to add editors.');

  const normalizedEmail = email.trim().toLowerCase();
  if (
    normalizedEmail.length < 3 ||
    normalizedEmail.length > 120 ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)
  ) {
    throw new Error('Please enter a valid Google email address.');
  }

  const editorKey = emailToEditorKey(normalizedEmail);
  const path = `wellPads/${wellPadId}/editors/${editorKey}`;
  const cleanLabel = clampStr(label, 60);

  const payload: {
    ownerId: string;
    wellPadId: string;
    email: string;
    label?: string;
    role: 'editor';
    addedBy: string;
    createdAt: ReturnType<typeof serverTimestamp>;
  } = {
    ownerId: uid,
    wellPadId,
    email: normalizedEmail,
    role: 'editor',
    addedBy: uid,
    createdAt: serverTimestamp(),
  };
  if (cleanLabel) {
    payload.label = cleanLabel;
  }

  try {
    await setDoc(doc(db, 'wellPads', wellPadId, 'editors', editorKey), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }

  return { id: editorKey, ...payload };
}

export async function removePadEditor(wellPadId: string, editorKey: string): Promise<void> {
  const path = `wellPads/${wellPadId}/editors/${editorKey}`;
  try {
    await deleteDoc(doc(db, 'wellPads', wellPadId, 'editors', editorKey));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export interface CreateWellPadInput {
  name: string;
  code: string;
  field: string;
  contractor: string;
  rigName: string;
  targetDepth: string;
  wellCount: number;
  budgetUsd: number;
  startDate: string;
  endDate: string;
  reportingDate: string;
  forecastMethod: ForecastMethod;
  status: WellPadStatus;
  notes: string;
  activities: Omit<WbsActivity, 'id' | 'ownerId' | 'wellPadId' | 'createdAt' | 'updatedAt'>[];
}

export async function createWellPadWithActivities(
  input: CreateWellPadInput,
  summary: { actualProgressPct: number; plannedProgressPct: number; spi: number }
): Promise<{ pad: WellPad; activities: WbsActivity[] }> {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('You must be signed in to create a well pad.');

  const padId = `wp_${sanitizeId(input.code)}_${Date.now().toString(36)}`;
  const batch = writeBatch(db);
  const padRef = doc(db, 'wellPads', padId);

  const safeActivities = input.activities.slice(0, 100);
  const padPayload = {
    ownerId: uid,
    name: clampStr(input.name, 80) || 'New Well Pad',
    code: clampCode(input.code),
    field: clampStr(input.field, 80),
    contractor: clampStr(input.contractor, 80),
    rigName: clampStr(input.rigName, 60),
    targetDepth: clampStr(input.targetDepth, 40),
    wellCount: Math.round(clampNum(input.wellCount, 1, 50, 1)),
    budgetUsd: Math.round(clampNum(input.budgetUsd, 0, 500_000_000, 0)),
    startDate: input.startDate,
    endDate: input.endDate,
    reportingDate: input.reportingDate,
    forecastMethod: input.forecastMethod,
    status: input.status,
    notes: clampStr(input.notes, 1000),
    activityCount: safeActivities.length,
    actualProgressPct: clampNum(summary.actualProgressPct, 0, 100, 0),
    plannedProgressPct: clampNum(summary.plannedProgressPct, 0, 100, 0),
    spi: clampNum(summary.spi, 0, 10, 0),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  batch.set(padRef, padPayload);

  const createdActivities: WbsActivity[] = [];
  safeActivities.forEach((act, idx) => {
    const actId = `act_${sanitizeId(act.code)}_${idx + 1}`;
    const actRef = doc(db, 'wellPads', padId, 'activities', actId);
    const actPayload = {
      ownerId: uid,
      wellPadId: padId,
      code: clampStr(act.code, 16) || `${idx + 1}`,
      categoryCode: clampStr(act.categoryCode, 8) || '1',
      categoryName: clampStr(act.categoryName, 80) || 'GENERAL',
      name: clampStr(act.name, 120) || 'Activity',
      sortOrder: Math.round(clampNum(act.sortOrder, 0, 1000, idx + 1)),
      planStart: act.planStart,
      planFinish: act.planFinish,
      durationDays: Math.round(clampNum(act.durationDays, 1, 365, 1)),
      weighting: clampNum(act.weighting, 0, 100, 0),
      planDays: sanitizeDayMap(act.planDays),
      actualDays: sanitizeDayMap(act.actualDays),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    batch.set(actRef, actPayload);
    createdActivities.push({ id: actId, ...actPayload });
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `wellPads/${padId}`);
  }

  return {
    pad: { id: padId, ...padPayload },
    activities: createdActivities,
  };
}

export async function updateWellPadParams(
  padId: string,
  updates: Partial<{
    name: string;
    code: string;
    field: string;
    contractor: string;
    rigName: string;
    targetDepth: string;
    wellCount: number;
    budgetUsd: number;
    startDate: string;
    endDate: string;
    reportingDate: string;
    forecastMethod: ForecastMethod;
    status: WellPadStatus;
    notes: string;
    activityCount: number;
    actualProgressPct: number;
    plannedProgressPct: number;
    spi: number;
  }>
): Promise<void> {
  const path = `wellPads/${padId}`;
  const clean: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (updates.name !== undefined) clean.name = clampStr(updates.name, 80) || 'Well Pad';
  if (updates.code !== undefined) clean.code = clampCode(updates.code);
  if (updates.field !== undefined) clean.field = clampStr(updates.field, 80);
  if (updates.contractor !== undefined) clean.contractor = clampStr(updates.contractor, 80);
  if (updates.rigName !== undefined) clean.rigName = clampStr(updates.rigName, 60);
  if (updates.targetDepth !== undefined) clean.targetDepth = clampStr(updates.targetDepth, 40);
  if (updates.wellCount !== undefined) clean.wellCount = Math.round(clampNum(updates.wellCount, 1, 50, 1));
  if (updates.budgetUsd !== undefined) clean.budgetUsd = Math.round(clampNum(updates.budgetUsd, 0, 500_000_000, 0));
  if (updates.startDate !== undefined) clean.startDate = updates.startDate;
  if (updates.endDate !== undefined) clean.endDate = updates.endDate;
  if (updates.reportingDate !== undefined) clean.reportingDate = updates.reportingDate;
  if (updates.forecastMethod !== undefined) clean.forecastMethod = updates.forecastMethod;
  if (updates.status !== undefined) clean.status = updates.status;
  if (updates.notes !== undefined) clean.notes = clampStr(updates.notes, 1000);
  if (updates.activityCount !== undefined) clean.activityCount = Math.round(clampNum(updates.activityCount, 0, 100, 0));
  if (updates.actualProgressPct !== undefined) clean.actualProgressPct = clampNum(updates.actualProgressPct, 0, 100, 0);
  if (updates.plannedProgressPct !== undefined) clean.plannedProgressPct = clampNum(updates.plannedProgressPct, 0, 100, 0);
  if (updates.spi !== undefined) clean.spi = clampNum(updates.spi, 0, 10, 0);

  try {
    await updateDoc(doc(db, 'wellPads', padId), clean);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function reopenCompletedPad(padId: string): Promise<void> {
  const path = `wellPads/${padId}`;
  try {
    await updateDoc(doc(db, 'wellPads', padId), {
      status: 'active',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function saveActivityChangesBatch(
  padId: string,
  modifiedActivities: WbsActivity[],
  summary: { activityCount: number; actualProgressPct: number; plannedProgressPct: number; spi: number }
): Promise<void> {
  if (modifiedActivities.length === 0) return;
  const batch = writeBatch(db);
  modifiedActivities.forEach((act) => {
    const ref = doc(db, 'wellPads', padId, 'activities', act.id);
    batch.update(ref, {
      planDays: sanitizeDayMap(act.planDays),
      actualDays: sanitizeDayMap(act.actualDays),
      updatedAt: serverTimestamp(),
    });
  });
  batch.update(doc(db, 'wellPads', padId), {
    activityCount: Math.round(clampNum(summary.activityCount, 0, 100, 0)),
    actualProgressPct: clampNum(summary.actualProgressPct, 0, 100, 0),
    plannedProgressPct: clampNum(summary.plannedProgressPct, 0, 100, 0),
    spi: clampNum(summary.spi, 0, 10, 0),
    updatedAt: serverTimestamp(),
  });
  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `wellPads/${padId}`);
  }
}

export async function addActivityToPad(
  padId: string,
  padOwnerId: string,
  act: Omit<WbsActivity, 'id' | 'ownerId' | 'wellPadId' | 'createdAt' | 'updatedAt'>,
  newActivityCount: number
): Promise<WbsActivity> {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('You must be signed in to add activities.');

  const actId = `act_${sanitizeId(act.code)}_${Date.now().toString(36)}`;
  const batch = writeBatch(db);
  const actPayload = {
    ownerId: padOwnerId,
    wellPadId: padId,
    code: clampStr(act.code, 16) || 'NEW',
    categoryCode: clampStr(act.categoryCode, 8) || '1',
    categoryName: clampStr(act.categoryName, 80) || 'GENERAL',
    name: clampStr(act.name, 120) || 'New Activity',
    sortOrder: Math.round(clampNum(act.sortOrder, 0, 1000, 99)),
    planStart: act.planStart,
    planFinish: act.planFinish,
    durationDays: Math.round(clampNum(act.durationDays, 1, 365, 1)),
    weighting: clampNum(act.weighting, 0, 100, 0),
    planDays: sanitizeDayMap(act.planDays),
    actualDays: sanitizeDayMap(act.actualDays),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  batch.set(doc(db, 'wellPads', padId, 'activities', actId), actPayload);
  batch.update(doc(db, 'wellPads', padId), {
    activityCount: Math.round(clampNum(newActivityCount, 0, 100, 0)),
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `wellPads/${padId}/activities/${actId}`);
  }
  return { id: actId, ...actPayload };
}

export async function updateActivityInPad(
  padId: string,
  activityId: string,
  updates: {
    code: string;
    categoryCode: string;
    categoryName: string;
    name: string;
    planStart: string;
    planFinish: string;
    durationDays: number;
    weighting: number;
    planDays?: Record<string, number>;
  },
  summary: { actualProgressPct: number; plannedProgressPct: number; spi: number }
): Promise<void> {
  const batch = writeBatch(db);
  const payload: Record<string, unknown> = {
    code: clampStr(updates.code, 16) || 'NEW',
    categoryCode: clampStr(updates.categoryCode, 8) || '1',
    categoryName: clampStr(updates.categoryName, 80) || 'GENERAL',
    name: clampStr(updates.name, 120) || 'Activity',
    planStart: updates.planStart,
    planFinish: updates.planFinish,
    durationDays: Math.round(clampNum(updates.durationDays, 1, 365, 1)),
    weighting: clampNum(updates.weighting, 0, 100, 0),
    updatedAt: serverTimestamp(),
  };
  if (updates.planDays !== undefined) {
    payload.planDays = sanitizeDayMap(updates.planDays);
  }
  batch.update(doc(db, 'wellPads', padId, 'activities', activityId), payload);
  batch.update(doc(db, 'wellPads', padId), {
    actualProgressPct: clampNum(summary.actualProgressPct, 0, 100, 0),
    plannedProgressPct: clampNum(summary.plannedProgressPct, 0, 100, 0),
    spi: clampNum(summary.spi, 0, 10, 0),
    updatedAt: serverTimestamp(),
  });
  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `wellPads/${padId}/activities/${activityId}`);
  }
}

export async function deleteActivityFromPad(
  padId: string,
  activityId: string,
  summary: { activityCount: number; actualProgressPct: number; plannedProgressPct: number; spi: number }
): Promise<void> {
  const batch = writeBatch(db);
  batch.delete(doc(db, 'wellPads', padId, 'activities', activityId));
  batch.update(doc(db, 'wellPads', padId), {
    activityCount: Math.round(clampNum(summary.activityCount, 0, 100, 0)),
    actualProgressPct: clampNum(summary.actualProgressPct, 0, 100, 0),
    plannedProgressPct: clampNum(summary.plannedProgressPct, 0, 100, 0),
    spi: clampNum(summary.spi, 0, 10, 0),
    updatedAt: serverTimestamp(),
  });
  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `wellPads/${padId}/activities/${activityId}`);
  }
}

export async function listPadLogs(padId: string): Promise<DailyLog[]> {
  const path = `wellPads/${padId}/logs`;
  try {
    const q = query(collection(db, 'wellPads', padId, 'logs'), limit(200));
    const snap = await getDocs(q);
    const items = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<DailyLog, 'id'>) }));
    return items.sort((a, b) => {
      if (a.logDate !== b.logDate) return b.logDate.localeCompare(a.logDate);
      return b.id.localeCompare(a.id);
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
    return [];
  }
}

export async function addDailyLog(
  padId: string,
  padOwnerId: string,
  input: { logDate: string; remark: string; category?: DailyLogCategory; lostHours?: number }
): Promise<DailyLog> {
  const user = auth.currentUser;
  if (!user) throw new Error('You must be signed in to add daily logs.');

  const remark = clampStr(input.remark, 1500);
  if (!remark) throw new Error('Remark text cannot be empty.');
  const logDate = /^\d{4}-\d{2}-\d{2}$/.test(input.logDate)
    ? input.logDate
    : new Date().toISOString().slice(0, 10);

  const logId = `log_${logDate.replace(/-/g, '')}_${Date.now().toString(36)}`;
  const path = `wellPads/${padId}/logs/${logId}`;
  const authorName = clampStr(user.displayName || '', 60);
  const hasLostHours = typeof input.lostHours === 'number' && Number.isFinite(input.lostHours) && input.lostHours >= 0;
  const lostHours = hasLostHours ? Math.round(clampNum(input.lostHours, 0, 24, 0) * 10) / 10 : undefined;

  const payload: Record<string, unknown> = {
    ownerId: padOwnerId,
    wellPadId: padId,
    logDate,
    remark,
    authorUid: user.uid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (authorName) payload.authorName = authorName;
  if (input.category) payload.category = input.category;
  if (lostHours !== undefined) payload.lostHours = lostHours;

  try {
    await setDoc(doc(db, 'wellPads', padId, 'logs', logId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }

  return {
    id: logId,
    ownerId: padOwnerId,
    wellPadId: padId,
    logDate,
    remark,
    authorUid: user.uid,
    ...(authorName ? { authorName } : {}),
    ...(input.category ? { category: input.category } : {}),
    ...(lostHours !== undefined ? { lostHours } : {}),
  };
}

export async function updateDailyLog(
  padId: string,
  logId: string,
  input: { logDate: string; remark: string; category?: DailyLogCategory; lostHours?: number }
): Promise<void> {
  const remark = clampStr(input.remark, 1500);
  if (!remark) throw new Error('Remark text cannot be empty.');
  const logDate = /^\d{4}-\d{2}-\d{2}$/.test(input.logDate)
    ? input.logDate
    : new Date().toISOString().slice(0, 10);

  const hasLostHours = typeof input.lostHours === 'number' && Number.isFinite(input.lostHours) && input.lostHours >= 0;
  const lostHours = hasLostHours ? Math.round(clampNum(input.lostHours, 0, 24, 0) * 10) / 10 : undefined;

  const path = `wellPads/${padId}/logs/${logId}`;
  try {
    await updateDoc(doc(db, 'wellPads', padId, 'logs', logId), {
      logDate,
      remark,
      category: input.category ?? deleteField(),
      lostHours: lostHours !== undefined ? lostHours : deleteField(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteDailyLog(padId: string, logId: string): Promise<void> {
  const path = `wellPads/${padId}/logs/${logId}`;
  try {
    await deleteDoc(doc(db, 'wellPads', padId, 'logs', logId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// ---- Cost Ledger (Actual Spend / EV / CPI / EAC) ----

export async function listPadCosts(padId: string): Promise<CostEntry[]> {
  const path = `wellPads/${padId}/costs`;
  try {
    const q = query(collection(db, 'wellPads', padId, 'costs'), limit(200));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<CostEntry, 'id'>) }))
      .sort((a, b) => {
        if (a.costDate !== b.costDate) return b.costDate.localeCompare(a.costDate);
        return b.id.localeCompare(a.id);
      });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
    return [];
  }
}

export async function addCostEntry(
  padId: string,
  padOwnerId: string,
  input: { costDate: string; amountUsd: number; category: CostCategory; note?: string },
  nextTotalUsd: number
): Promise<CostEntry> {
  const user = auth.currentUser;
  if (!user) throw new Error('You must be signed in to record actual costs.');

  const costDate = /^\d{4}-\d{2}-\d{2}$/.test(input.costDate)
    ? input.costDate
    : new Date().toISOString().slice(0, 10);
  const amountUsd = Math.round(clampNum(input.amountUsd, 0, 500_000_000, 0) * 100) / 100;
  const note = clampStr(input.note, 240);
  const authorName = clampStr(user.displayName || '', 60);
  const costId = `cost_${costDate.replace(/-/g, '')}_${Date.now().toString(36)}`;
  const safeTotal = Math.round(clampNum(nextTotalUsd, 0, 500_000_000, 0) * 100) / 100;

  const payload: Record<string, unknown> = {
    ownerId: padOwnerId,
    wellPadId: padId,
    costDate,
    amountUsd,
    category: input.category,
    authorUid: user.uid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (note) payload.note = note;
  if (authorName) payload.authorName = authorName;

  const batch = writeBatch(db);
  batch.set(doc(db, 'wellPads', padId, 'costs', costId), payload);
  batch.update(doc(db, 'wellPads', padId), {
    actualCostUsd: safeTotal,
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `wellPads/${padId}/costs/${costId}`);
  }

  return {
    id: costId,
    ownerId: padOwnerId,
    wellPadId: padId,
    costDate,
    amountUsd,
    category: input.category,
    ...(note ? { note } : {}),
    authorUid: user.uid,
    ...(authorName ? { authorName } : {}),
  };
}

export async function updateCostEntry(
  padId: string,
  costId: string,
  input: { costDate: string; amountUsd: number; category: CostCategory; note?: string },
  nextTotalUsd: number
): Promise<void> {
  const costDate = /^\d{4}-\d{2}-\d{2}$/.test(input.costDate)
    ? input.costDate
    : new Date().toISOString().slice(0, 10);
  const amountUsd = Math.round(clampNum(input.amountUsd, 0, 500_000_000, 0) * 100) / 100;
  const note = clampStr(input.note, 240);
  const safeTotal = Math.round(clampNum(nextTotalUsd, 0, 500_000_000, 0) * 100) / 100;

  const batch = writeBatch(db);
  batch.update(doc(db, 'wellPads', padId, 'costs', costId), {
    costDate,
    amountUsd,
    category: input.category,
    note: note ? note : deleteField(),
    updatedAt: serverTimestamp(),
  });
  batch.update(doc(db, 'wellPads', padId), {
    actualCostUsd: safeTotal,
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `wellPads/${padId}/costs/${costId}`);
  }
}

export async function deleteCostEntry(
  padId: string,
  costId: string,
  nextTotalUsd: number
): Promise<void> {
  const safeTotal = Math.round(clampNum(nextTotalUsd, 0, 500_000_000, 0) * 100) / 100;
  const batch = writeBatch(db);
  batch.delete(doc(db, 'wellPads', padId, 'costs', costId));
  batch.update(doc(db, 'wellPads', padId), {
    actualCostUsd: safeTotal,
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `wellPads/${padId}/costs/${costId}`);
  }
}

// ---- Rig-Readiness Milestones ----

export async function listPadMilestones(padId: string): Promise<PadMilestone[]> {
  const path = `wellPads/${padId}/milestones`;
  try {
    const q = query(collection(db, 'wellPads', padId, 'milestones'), limit(50));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<PadMilestone, 'id'>) }))
      .sort((a, b) => a.sortOrder - b.sortOrder || a.targetDate.localeCompare(b.targetDate));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
    return [];
  }
}

export interface MilestoneInput {
  title: string;
  targetDate: string;
  forecastDate?: string;
  actualDate?: string;
  status: MilestoneStatus;
  sortOrder: number;
  note?: string;
}

export async function addMilestone(
  padId: string,
  padOwnerId: string,
  input: MilestoneInput
): Promise<PadMilestone> {
  const user = auth.currentUser;
  if (!user) throw new Error('You must be signed in to add milestones.');

  const title = clampStr(input.title, 80);
  if (!title) throw new Error('Milestone title cannot be empty.');
  const targetDate = /^\d{4}-\d{2}-\d{2}$/.test(input.targetDate)
    ? input.targetDate
    : new Date().toISOString().slice(0, 10);
  const forecastDate = input.forecastDate && /^\d{4}-\d{2}-\d{2}$/.test(input.forecastDate) ? input.forecastDate : undefined;
  const actualDate = input.actualDate && /^\d{4}-\d{2}-\d{2}$/.test(input.actualDate) ? input.actualDate : undefined;
  const note = clampStr(input.note, 240);
  const sortOrder = Math.round(clampNum(input.sortOrder, 0, 100, 1));
  const milestoneId = `ms_${sanitizeId(title)}_${Date.now().toString(36)}`;

  const payload: Record<string, unknown> = {
    ownerId: padOwnerId,
    wellPadId: padId,
    title,
    targetDate,
    status: input.status,
    sortOrder,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (forecastDate) payload.forecastDate = forecastDate;
  if (actualDate) payload.actualDate = actualDate;
  if (note) payload.note = note;

  try {
    await setDoc(doc(db, 'wellPads', padId, 'milestones', milestoneId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `wellPads/${padId}/milestones/${milestoneId}`);
  }

  return {
    id: milestoneId,
    ownerId: padOwnerId,
    wellPadId: padId,
    title,
    targetDate,
    ...(forecastDate ? { forecastDate } : {}),
    ...(actualDate ? { actualDate } : {}),
    status: input.status,
    sortOrder,
    ...(note ? { note } : {}),
  };
}

export async function seedDefaultMilestones(
  padId: string,
  padOwnerId: string,
  startDate: string,
  endDate: string
): Promise<PadMilestone[]> {
  const user = auth.currentUser;
  if (!user) throw new Error('You must be signed in to add milestones.');

  const totalDays = Math.max(10, diffDays(startDate, endDate));
  const gates = [
    { title: 'Access Road Complete', frac: 0.25, sortOrder: 1 },
    { title: 'Platform Ready', frac: 0.55, sortOrder: 2 },
    { title: 'Cellar Complete', frac: 0.72, sortOrder: 3 },
    { title: 'Conductor Set', frac: 0.85, sortOrder: 4 },
    { title: 'Rig Move-In', frac: 0.94, sortOrder: 5 },
    { title: 'Spud Date', frac: 1.0, sortOrder: 6 },
  ];

  const batch = writeBatch(db);
  const created: PadMilestone[] = [];
  const stamp = Date.now().toString(36);

  gates.forEach((g) => {
    const milestoneId = `ms_gate_${g.sortOrder}_${stamp}`;
    const targetDate = addDays(startDate, Math.round(totalDays * g.frac));
    const payload = {
      ownerId: padOwnerId,
      wellPadId: padId,
      title: g.title,
      targetDate,
      status: 'pending' as MilestoneStatus,
      sortOrder: g.sortOrder,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    batch.set(doc(db, 'wellPads', padId, 'milestones', milestoneId), payload);
    created.push({
      id: milestoneId,
      ownerId: padOwnerId,
      wellPadId: padId,
      title: g.title,
      targetDate,
      status: 'pending',
      sortOrder: g.sortOrder,
    });
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `wellPads/${padId}/milestones`);
  }

  return created;
}

export async function updateMilestone(
  padId: string,
  milestoneId: string,
  input: MilestoneInput
): Promise<void> {
  const title = clampStr(input.title, 80);
  if (!title) throw new Error('Milestone title cannot be empty.');
  const targetDate = /^\d{4}-\d{2}-\d{2}$/.test(input.targetDate)
    ? input.targetDate
    : new Date().toISOString().slice(0, 10);
  const forecastDate = input.forecastDate && /^\d{4}-\d{2}-\d{2}$/.test(input.forecastDate) ? input.forecastDate : undefined;
  const actualDate = input.actualDate && /^\d{4}-\d{2}-\d{2}$/.test(input.actualDate) ? input.actualDate : undefined;
  const note = clampStr(input.note, 240);

  try {
    await updateDoc(doc(db, 'wellPads', padId, 'milestones', milestoneId), {
      title,
      targetDate,
      forecastDate: forecastDate ?? deleteField(),
      actualDate: actualDate ?? deleteField(),
      status: input.status,
      sortOrder: Math.round(clampNum(input.sortOrder, 0, 100, 1)),
      note: note ? note : deleteField(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `wellPads/${padId}/milestones/${milestoneId}`);
  }
}

export async function deleteMilestone(padId: string, milestoneId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'wellPads', padId, 'milestones', milestoneId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `wellPads/${padId}/milestones/${milestoneId}`);
  }
}

// ---- Immutable Change History / Audit Trail ----

export async function listPadAudit(padId: string): Promise<AuditEntry[]> {
  const path = `wellPads/${padId}/audit`;
  try {
    const q = query(collection(db, 'wellPads', padId, 'audit'), limit(100));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<AuditEntry, 'id'>) }))
      .sort((a, b) => b.id.localeCompare(a.id));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
    return [];
  }
}

export async function logAuditEvent(
  padId: string,
  padOwnerId: string,
  action: AuditAction,
  summary: string
): Promise<AuditEntry | null> {
  const user = auth.currentUser;
  if (!user) return null;
  const safeSummary = clampStr(summary, 240);
  if (!safeSummary) return null;
  const actorName = clampStr(user.displayName || '', 60);
  const entryId = `aud_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;

  const payload: Record<string, unknown> = {
    ownerId: padOwnerId,
    wellPadId: padId,
    action,
    summary: safeSummary,
    actorUid: user.uid,
    createdAt: serverTimestamp(),
  };
  if (actorName) payload.actorName = actorName;

  try {
    await setDoc(doc(db, 'wellPads', padId, 'audit', entryId), payload);
    return {
      id: entryId,
      ownerId: padOwnerId,
      wellPadId: padId,
      action,
      summary: safeSummary,
      actorUid: user.uid,
      ...(actorName ? { actorName } : {}),
      createdAt: new Date(),
    };
  } catch {
    // Non-blocking: never fail primary save if audit write fails
    return null;
  }
}

export async function deleteWellPadWithActivities(
  padId: string,
  activityIds: string[],
  editorIds: string[] = [],
  logIds: string[] = [],
  costIds: string[] = [],
  milestoneIds: string[] = [],
  auditIds: string[] = []
): Promise<void> {
  const batch = writeBatch(db);
  activityIds.forEach((aid) => {
    batch.delete(doc(db, 'wellPads', padId, 'activities', aid));
  });
  editorIds.forEach((eid) => {
    batch.delete(doc(db, 'wellPads', padId, 'editors', eid));
  });
  logIds.forEach((lid) => {
    batch.delete(doc(db, 'wellPads', padId, 'logs', lid));
  });
  costIds.forEach((cid) => {
    batch.delete(doc(db, 'wellPads', padId, 'costs', cid));
  });
  milestoneIds.forEach((mid) => {
    batch.delete(doc(db, 'wellPads', padId, 'milestones', mid));
  });
  auditIds.forEach((audId) => {
    batch.delete(doc(db, 'wellPads', padId, 'audit', audId));
  });
  batch.delete(doc(db, 'wellPads', padId));
  try {
    await batch.commit();
  } catch (error) {
    // Fallback delete parent doc if subcollection already empty
    try {
      await deleteDoc(doc(db, 'wellPads', padId));
    } catch {
      handleFirestoreError(error, OperationType.DELETE, `wellPads/${padId}`);
    }
  }
}
