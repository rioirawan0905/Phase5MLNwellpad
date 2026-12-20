import { useCallback, useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import {
  BarChart3,
  FileDown,
  Grid3X3,
  Layers,
  LayoutDashboard,
  LogIn,
  LogOut,
  Menu,
  Palette,
  Plus,
  Settings2,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { auth, googleProvider } from './lib/firebase';
import {
  addActivityToPad,
  addCostEntry,
  addDailyLog,
  addMilestone,
  addPadEditor,
  checkIsPadEditor,
  createWellPadWithActivities,
  deleteActivityFromPad,
  deleteCostEntry,
  deleteDailyLog,
  deleteMilestone,
  deleteWellPadWithActivities,
  listPadActivities,
  listPadAudit,
  listPadCosts,
  listPadEditors,
  listPadLogs,
  listPadMilestones,
  listPublicPadActivities,
  listPublicWellPads,
  logAuditEvent,
  removePadEditor,
  reopenCompletedPad,
  saveActivityChangesBatch,
  seedDefaultMilestones,
  updateActivityInPad,
  updateCostEntry,
  updateDailyLog,
  updateMilestone,
  updateWellPadParams,
  type CreateWellPadInput,
  type MilestoneInput,
} from './lib/firestoreService';
import { computePadAnalytics } from './lib/forecasting';
import { buildPreviewPadAndActivities, buildReferenceActivities, distributePlanEvenly, REFERENCE_WELL_PAD_BASE } from './lib/seedData';
import { exportWellPadPdfReport } from './lib/pdfReport';
import { OverviewView } from './components/OverviewView';
import { DailyMatrixView } from './components/DailyMatrixView';
import type { ActivityMetadataUpdate } from './components/EditActivityModal';
import type { DailyLogInput } from './components/DailyLogsPanel';
import type { CostEntryInput } from './components/CostEvPanel';
import { AnalyticsView } from './components/AnalyticsView';
import { ParametersView } from './components/ParametersView';
import { PortfolioView } from './components/PortfolioView';
import { NewWellPadModal } from './components/NewWellPadModal';
import { DeleteWellPadModal } from './components/DeleteWellPadModal';
import { ExportPdfModal } from './components/ExportPdfModal';
import {
  getThemePalette,
  loadStoredTheme,
  THEME_STORAGE_KEY,
  THEMES,
  type ThemeId,
} from './lib/themes';
import type {
  AppView,
  AuditAction,
  AuditEntry,
  CostEntry,
  DailyLog,
  ForecastMethod,
  PadEditor,
  PadMilestone,
  WbsActivity,
  WellPad,
} from './types/wellpad';

const NAV_ITEMS: { id: AppView; label: string; icon: typeof LayoutDashboard }[] = [
  { id: 'portfolio', label: 'Portfolio Compare', icon: Layers },
  { id: 'overview', label: 'Overview & S-Curve', icon: LayoutDashboard },
  { id: 'matrix', label: 'Daily Matrix', icon: Grid3X3 },
  { id: 'analytics', label: 'WBS Analytics', icon: BarChart3 },
  { id: 'parameters', label: 'Parameters', icon: Settings2 },
];

export default function App() {
  const previewBundle = useMemo(() => buildPreviewPadAndActivities(), []);

  const [user, setUser] = useState<User | null>(null);

  const [pads, setPads] = useState<WellPad[]>([previewBundle.pad]);
  const [activePadId, setActivePadId] = useState<string>(previewBundle.pad.id);
  const [activitiesByPad, setActivitiesByPad] = useState<Record<string, WbsActivity[]>>({
    [previewBundle.pad.id]: previewBundle.activities,
  });

  const [dirtyActivityIds, setDirtyActivityIds] = useState<Set<string>>(new Set());
  const [activeView, setActiveView] = useState<AppView>('portfolio');
  const [themeId, setThemeId] = useState<ThemeId>(() => loadStoredTheme());
  const activeTheme = useMemo(() => getThemePalette(themeId), [themeId]);
  const [matrixCategoryFilter, setMatrixCategoryFilter] = useState<string>('all');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [newPadModalOpen, setNewPadModalOpen] = useState(false);
  const [padToDelete, setPadToDelete] = useState<WellPad | null>(null);
  const [exportPdfModalOpen, setExportPdfModalOpen] = useState(false);

  const [loadingPads, setLoadingPads] = useState(false);
  const [loadingActivities, setLoadingActivities] = useState(false);
  const [loadingEditors, setLoadingEditors] = useState(false);
  const [loadingLogs, setLoadingLogs] = useState(false);
  const [loadingCosts, setLoadingCosts] = useState(false);
  const [loadingMilestones, setLoadingMilestones] = useState(false);
  const [loadingAudit, setLoadingAudit] = useState(false);
  const [logsByPad, setLogsByPad] = useState<Record<string, DailyLog[]>>({});
  const [costsByPad, setCostsByPad] = useState<Record<string, CostEntry[]>>({});
  const [milestonesByPad, setMilestonesByPad] = useState<Record<string, PadMilestone[]>>({});
  const [auditByPad, setAuditByPad] = useState<Record<string, AuditEntry[]>>({});
  const [editorPadIds, setEditorPadIds] = useState<Set<string>>(new Set());
  const [editorsByPad, setEditorsByPad] = useState<Record<string, PadEditor[]>>({});
  const [isSaving, setIsSaving] = useState(false);
  const [toast, setToast] = useState<{ message: string; tone: 'ok' | 'error' } | null>(null);

  const notify = useCallback((message: string, tone: 'ok' | 'error' = 'ok') => {
    setToast({ message, tone });
    window.setTimeout(() => {
      setToast((curr) => (curr?.message === message ? null : curr));
    }, 3600);
  }, []);

  // Apply selected color theme globally and persist preference
  useEffect(() => {
    document.documentElement.dataset.theme = themeId;
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, themeId);
    } catch {
      // Ignore storage access errors
    }
  }, [themeId]);

  // Auth listener
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
    });
    return unsub;
  }, []);

  // Load stored well pads directly from Firebase (no sign-in required for viewing)
  useEffect(() => {
    let cancelled = false;
    setLoadingPads(true);
    listPublicWellPads()
      .then((cloudPads) => {
        if (cancelled) return;
        const sorted = [...cloudPads].sort((a, b) => a.code.localeCompare(b.code));
        if (sorted.length > 0) {
          setPads(sorted);
          setActivePadId((prev) => (sorted.some((p) => p.id === prev) ? prev : sorted[0].id));
        } else {
          setPads([previewBundle.pad]);
          setActivePadId(previewBundle.pad.id);
          setActivitiesByPad((prev) => ({
            ...prev,
            [previewBundle.pad.id]: previewBundle.activities,
          }));
        }
      })
      .catch((err) => {
        if (!cancelled) {
          notify(err instanceof Error ? err.message : 'Unable to load well pads from Firebase.', 'error');
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingPads(false);
      });

    return () => {
      cancelled = true;
    };
  }, [previewBundle, notify]);

  // Load activities directly from Firebase for the selected well pad
  useEffect(() => {
    if (!activePadId || activePadId === previewBundle.pad.id) return;
    if (activitiesByPad[activePadId]) return;

    let cancelled = false;
    setLoadingActivities(true);
    listPublicPadActivities(activePadId)
      .then((acts) => {
        if (cancelled) return;
        setActivitiesByPad((prev) => ({ ...prev, [activePadId]: acts }));
      })
      .catch((err) => {
        if (!cancelled) {
          notify(err instanceof Error ? err.message : 'Unable to load WBS activities.', 'error');
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingActivities(false);
      });

    return () => {
      cancelled = true;
    };
  }, [activePadId, previewBundle.pad.id, activitiesByPad, notify]);

  // Load activities for all pads when entering the combined Portfolio Compare view
  const [loadingPortfolio, setLoadingPortfolio] = useState(false);
  useEffect(() => {
    if (activeView !== 'portfolio') return;
    const missing = pads.filter((p) => !p.isPreview && !activitiesByPad[p.id]);
    if (missing.length === 0) return;

    let cancelled = false;
    setLoadingPortfolio(true);
    Promise.all(
      missing.map(async (p) => {
        const acts = await listPublicPadActivities(p.id);
        return [p.id, acts] as const;
      })
    )
      .then((pairs) => {
        if (cancelled) return;
        setActivitiesByPad((prev) => {
          const next = { ...prev };
          for (const [id, acts] of pairs) next[id] = acts;
          return next;
        });
      })
      .catch((err) => {
        if (!cancelled) {
          notify(err instanceof Error ? err.message : 'Unable to load some well pad activities.', 'error');
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingPortfolio(false);
      });

    return () => {
      cancelled = true;
    };
  }, [activeView, pads, activitiesByPad, notify]);

  // Load milestones across pads when viewing Portfolio Compare (powers cross-pad timeline)
  useEffect(() => {
    if (activeView !== 'portfolio') return;
    const missingMs = pads.filter((p) => !p.isPreview && milestonesByPad[p.id] === undefined);
    if (missingMs.length === 0) return;

    let cancelled = false;
    Promise.all(
      missingMs.map(async (p) => {
        try {
          const list = await listPadMilestones(p.id);
          return [p.id, list] as const;
        } catch {
          return [p.id, [] as PadMilestone[]] as const;
        }
      })
    ).then((pairs) => {
      if (cancelled) return;
      setMilestonesByPad((prev) => {
        const next = { ...prev };
        for (const [id, list] of pairs) next[id] = list;
        return next;
      });
    });

    return () => {
      cancelled = true;
    };
  }, [activeView, pads, milestonesByPad]);

  const portfolioItems = useMemo(
    () =>
      pads.map((pad) => ({
        pad,
        analytics: computePadAnalytics(pad, activitiesByPad[pad.id] || []),
        logs: logsByPad[pad.id] || [],
        costs: costsByPad[pad.id] || [],
        milestones: milestonesByPad[pad.id] || [],
      })),
    [pads, activitiesByPad, logsByPad, costsByPad, milestonesByPad]
  );

  const activePad = useMemo(
    () => pads.find((p) => p.id === activePadId) || previewBundle.pad,
    [pads, activePadId, previewBundle.pad]
  );

  const activeActivities = useMemo(
    () => activitiesByPad[activePad.id] || [],
    [activitiesByPad, activePad.id]
  );

  const analytics = useMemo(
    () => computePadAnalytics(activePad, activeActivities),
    [activePad, activeActivities]
  );

  const isPadOwner = Boolean(
    user && !activePad.isPreview && activePad.ownerId === user.uid
  );
  const isPadEditor = Boolean(
    user && !activePad.isPreview && !isPadOwner && editorPadIds.has(activePad.id)
  );
  const isPadEditable = Boolean(
    (isPadOwner || isPadEditor) && activePad.status !== 'completed'
  );
  const cloudPads = useMemo(() => pads.filter((p) => !p.isPreview), [pads]);

  // Load public daily log remarks when a cloud pad is active
  useEffect(() => {
    if (activePad.isPreview) return;
    if (logsByPad[activePad.id] !== undefined) return;

    let cancelled = false;
    setLoadingLogs(true);
    listPadLogs(activePad.id)
      .then((entries) => {
        if (!cancelled) {
          setLogsByPad((prev) => ({ ...prev, [activePad.id]: entries }));
        }
      })
      .catch((err) => {
        if (!cancelled) {
          notify(err instanceof Error ? err.message : 'Unable to load daily log remarks.', 'error');
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingLogs(false);
      });

    return () => {
      cancelled = true;
    };
  }, [activePad.id, activePad.isPreview, logsByPad, notify]);

  // Load cost ledger, milestones, and audit history for the active cloud pad
  useEffect(() => {
    if (activePad.isPreview) return;
    const padId = activePad.id;

    let cancelled = false;

    if (costsByPad[padId] === undefined) {
      setLoadingCosts(true);
      listPadCosts(padId)
        .then((list) => {
          if (!cancelled) setCostsByPad((prev) => ({ ...prev, [padId]: list }));
        })
        .catch(() => {})
        .finally(() => {
          if (!cancelled) setLoadingCosts(false);
        });
    }

    if (milestonesByPad[padId] === undefined) {
      setLoadingMilestones(true);
      listPadMilestones(padId)
        .then((list) => {
          if (!cancelled) setMilestonesByPad((prev) => ({ ...prev, [padId]: list }));
        })
        .catch(() => {})
        .finally(() => {
          if (!cancelled) setLoadingMilestones(false);
        });
    }

    if (auditByPad[padId] === undefined) {
      setLoadingAudit(true);
      listPadAudit(padId)
        .then((list) => {
          if (!cancelled) setAuditByPad((prev) => ({ ...prev, [padId]: list }));
        })
        .catch(() => {})
        .finally(() => {
          if (!cancelled) setLoadingAudit(false);
        });
    }

    return () => {
      cancelled = true;
    };
  }, [activePad.id, activePad.isPreview, costsByPad, milestonesByPad, auditByPad]);

  const recordAudit = useCallback(
    async (action: AuditAction, summary: string) => {
      if (!user || activePad.isPreview) return;
      const entry = await logAuditEvent(activePad.id, activePad.ownerId, action, summary);
      if (entry) {
        setAuditByPad((prev) => ({
          ...prev,
          [activePad.id]: [entry, ...(prev[activePad.id] || [])].slice(0, 100),
        }));
      }
    },
    [user, activePad.id, activePad.isPreview, activePad.ownerId]
  );

  // Check approved-editor access on pads owned by other users
  useEffect(() => {
    const email = user?.email;
    if (!user || !email) {
      setEditorPadIds(new Set());
      return;
    }
    const foreignPads = pads.filter((p) => !p.isPreview && p.ownerId !== user.uid);
    if (foreignPads.length === 0) {
      setEditorPadIds(new Set());
      return;
    }

    let cancelled = false;
    Promise.all(
      foreignPads.map(async (p) => {
        const ok = await checkIsPadEditor(p.id, email);
        return ok ? p.id : null;
      })
    ).then((ids) => {
      if (cancelled) return;
      setEditorPadIds(new Set(ids.filter((id): id is string => Boolean(id))));
    });

    return () => {
      cancelled = true;
    };
  }, [user, pads]);

  // Load approved editors list when the pad owner opens Parameters
  useEffect(() => {
    if (!isPadOwner || activeView !== 'parameters') return;
    if (editorsByPad[activePad.id]) return;

    let cancelled = false;
    setLoadingEditors(true);
    listPadEditors(activePad.id)
      .then((list) => {
        if (!cancelled) {
          setEditorsByPad((prev) => ({ ...prev, [activePad.id]: list }));
        }
      })
      .catch((err) => {
        if (!cancelled) {
          notify(err instanceof Error ? err.message : 'Unable to load approved editors.', 'error');
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingEditors(false);
      });

    return () => {
      cancelled = true;
    };
  }, [isPadOwner, activeView, activePad.id, editorsByPad, notify]);

  const handleSignIn = async () => {
    try {
      await signInWithPopup(auth, googleProvider);
      notify('Signed in with Google.');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Google sign-in was cancelled.', 'error');
    }
  };

  const handleSignOut = async () => {
    try {
      await signOut(auth);
      notify('Signed out.');
    } catch {
      notify('Failed to sign out.', 'error');
    }
  };

  const handleCreateWellPad = async (input: CreateWellPadInput) => {
    if (!user) {
      await handleSignIn();
      return;
    }
    setIsSaving(true);
    try {
      const tempPad: WellPad = {
        ...input,
        id: 'temp',
        ownerId: user.uid,
        activityCount: input.activities.length,
        actualProgressPct: 0,
        plannedProgressPct: 0,
        spi: 0,
      };
      const tempActs: WbsActivity[] = input.activities.map((a, idx) => ({
        ...a,
        id: `t_${idx}`,
        ownerId: user.uid,
        wellPadId: 'temp',
      }));
      const summary = computePadAnalytics(tempPad, tempActs);

      const { pad, activities } = await createWellPadWithActivities(input, {
        actualProgressPct: summary.actualToDatePct,
        plannedProgressPct: summary.plannedToDatePct,
        spi: summary.spi,
      });

      setPads((prev) => [...prev, pad]);
      setActivitiesByPad((prev) => ({ ...prev, [pad.id]: activities }));
      setActivePadId(pad.id);
      setDirtyActivityIds(new Set());
      setActiveView('overview');
      notify(`Created ${pad.name}.`);
    } finally {
      setIsSaving(false);
    }
  };

  const handleImportReferenceToCloud = async () => {
    if (!user) {
      await handleSignIn();
      return;
    }
    try {
      await handleCreateWellPad({
        name: REFERENCE_WELL_PAD_BASE.name.replace(' (Reference Matrix)', ''),
        code: `${REFERENCE_WELL_PAD_BASE.code}-${cloudPads.length + 1}`,
        field: REFERENCE_WELL_PAD_BASE.field,
        contractor: REFERENCE_WELL_PAD_BASE.contractor,
        rigName: REFERENCE_WELL_PAD_BASE.rigName,
        targetDepth: REFERENCE_WELL_PAD_BASE.targetDepth,
        wellCount: REFERENCE_WELL_PAD_BASE.wellCount,
        budgetUsd: REFERENCE_WELL_PAD_BASE.budgetUsd,
        startDate: REFERENCE_WELL_PAD_BASE.startDate,
        endDate: REFERENCE_WELL_PAD_BASE.endDate,
        reportingDate: REFERENCE_WELL_PAD_BASE.reportingDate,
        forecastMethod: REFERENCE_WELL_PAD_BASE.forecastMethod,
        status: 'active',
        notes: REFERENCE_WELL_PAD_BASE.notes,
        activities: buildReferenceActivities(),
      });
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to save reference well pad.', 'error');
    }
  };

  const handleChangeForecastMethod = async (method: ForecastMethod) => {
    setPads((prev) => prev.map((p) => (p.id === activePad.id ? { ...p, forecastMethod: method } : p)));
    if (isPadEditable) {
      try {
        await updateWellPadParams(activePad.id, {
          forecastMethod: method,
          actualProgressPct: analytics.actualToDatePct,
          plannedProgressPct: analytics.plannedToDatePct,
          spi: analytics.spi,
        });
      } catch (err) {
        notify(err instanceof Error ? err.message : 'Unable to save forecast mode.', 'error');
      }
    }
  };

  const handleCellChange = (
    activityId: string,
    rowType: 'plan' | 'actual',
    date: string,
    value: number | null
  ) => {
    if (!isPadEditable) return;
    setActivitiesByPad((prev) => {
      const list = prev[activePad.id] || [];
      const next = list.map((act) => {
        if (act.id !== activityId) return act;
        const targetMap = { ...(rowType === 'plan' ? act.planDays : act.actualDays) };
        if (value === null) {
          delete targetMap[date];
        } else {
          targetMap[date] = value;
        }
        return rowType === 'plan'
          ? { ...act, planDays: targetMap }
          : { ...act, actualDays: targetMap };
      });
      return { ...prev, [activePad.id]: next };
    });
    setDirtyActivityIds((prev) => {
      const copy = new Set(prev);
      copy.add(activityId);
      return copy;
    });
  };

  const handleBulkCellChange = (
    changes: { activityId: string; rowType: 'plan' | 'actual'; date: string; value: number | null }[]
  ) => {
    if (!isPadEditable || changes.length === 0) return;

    const byActivity = new Map<string, { plan: Record<string, number | null>; actual: Record<string, number | null> }>();
    for (const c of changes) {
      let entry = byActivity.get(c.activityId);
      if (!entry) {
        entry = { plan: {}, actual: {} };
        byActivity.set(c.activityId, entry);
      }
      entry[c.rowType][c.date] = c.value;
    }

    setActivitiesByPad((prev) => {
      const list = prev[activePad.id] || [];
      const next = list.map((act) => {
        const patch = byActivity.get(act.id);
        if (!patch) return act;

        const planDays = Object.keys(patch.plan).length > 0 ? { ...act.planDays } : act.planDays;
        for (const [d, v] of Object.entries(patch.plan)) {
          if (v === null) delete planDays[d];
          else planDays[d] = v;
        }

        const actualDays = Object.keys(patch.actual).length > 0 ? { ...act.actualDays } : act.actualDays;
        for (const [d, v] of Object.entries(patch.actual)) {
          if (v === null) delete actualDays[d];
          else actualDays[d] = v;
        }

        return { ...act, planDays, actualDays };
      });
      return { ...prev, [activePad.id]: next };
    });

    setDirtyActivityIds((prev) => {
      const copy = new Set(prev);
      byActivity.forEach((_val, actId) => copy.add(actId));
      return copy;
    });
  };

  const handleSaveMatrixChanges = async () => {
    if (!isPadEditable || dirtyActivityIds.size === 0) return;
    const modified = activeActivities.filter((a) => dirtyActivityIds.has(a.id));
    setIsSaving(true);
    try {
      await saveActivityChangesBatch(activePad.id, modified, {
        activityCount: activeActivities.length,
        actualProgressPct: analytics.actualToDatePct,
        plannedProgressPct: analytics.plannedToDatePct,
        spi: analytics.spi,
      });
      setPads((prev) =>
        prev.map((p) =>
          p.id === activePad.id
            ? {
                ...p,
                actualProgressPct: analytics.actualToDatePct,
                plannedProgressPct: analytics.plannedToDatePct,
                spi: analytics.spi,
                updatedAt: new Date(),
              }
            : p
        )
      );
      setDirtyActivityIds(new Set());
      void recordAudit('matrix_saved', `Updated daily progress for ${modified.length} WBS row${modified.length === 1 ? '' : 's'}`);
      notify(`Saved ${modified.length} updated WBS row${modified.length === 1 ? '' : 's'}.`);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to save daily changes.', 'error');
    } finally {
      setIsSaving(false);
    }
  };

  const handleAddActivity = async (
    act: Omit<WbsActivity, 'id' | 'ownerId' | 'wellPadId' | 'createdAt' | 'updatedAt'>
  ) => {
    if (!isPadEditable) return;
    setIsSaving(true);
    try {
      const created = await addActivityToPad(activePad.id, activePad.ownerId, act, activeActivities.length + 1);
      setActivitiesByPad((prev) => ({
        ...prev,
        [activePad.id]: [...(prev[activePad.id] || []), created],
      }));
      setPads((prev) =>
        prev.map((p) => (p.id === activePad.id ? { ...p, activityCount: activeActivities.length + 1 } : p))
      );
      void recordAudit('wbs_added', `Added WBS ${created.code} ${created.name} (Wt ${created.weighting}%)`);
      notify(`Added WBS ${created.code} ${created.name}.`);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to add WBS activity.', 'error');
    } finally {
      setIsSaving(false);
    }
  };

  const handleUpdateActivity = async (activityId: string, update: ActivityMetadataUpdate) => {
    if (!isPadEditable) return;
    const target = activeActivities.find((a) => a.id === activityId);
    if (!target) return;

    const nextPlanDays = update.redistributePlan
      ? distributePlanEvenly(update.planStart, update.planFinish, update.weighting)
      : undefined;

    const updatedAct: WbsActivity = {
      ...target,
      code: update.code,
      categoryCode: update.categoryCode,
      categoryName: update.categoryName,
      name: update.name,
      planStart: update.planStart,
      planFinish: update.planFinish,
      durationDays: update.durationDays,
      weighting: update.weighting,
      ...(nextPlanDays !== undefined ? { planDays: nextPlanDays } : {}),
    };

    const nextList = activeActivities.map((a) => (a.id === activityId ? updatedAct : a));
    const nextStats = computePadAnalytics(activePad, nextList);

    setIsSaving(true);
    try {
      await updateActivityInPad(
        activePad.id,
        activityId,
        {
          code: update.code,
          categoryCode: update.categoryCode,
          categoryName: update.categoryName,
          name: update.name,
          planStart: update.planStart,
          planFinish: update.planFinish,
          durationDays: update.durationDays,
          weighting: update.weighting,
          ...(nextPlanDays !== undefined ? { planDays: nextPlanDays } : {}),
        },
        {
          actualProgressPct: nextStats.actualToDatePct,
          plannedProgressPct: nextStats.plannedToDatePct,
          spi: nextStats.spi,
        }
      );
      setActivitiesByPad((prev) => ({ ...prev, [activePad.id]: nextList }));
      setPads((prev) =>
        prev.map((p) =>
          p.id === activePad.id
            ? {
                ...p,
                actualProgressPct: nextStats.actualToDatePct,
                plannedProgressPct: nextStats.plannedToDatePct,
                spi: nextStats.spi,
                updatedAt: new Date(),
              }
            : p
        )
      );
      void recordAudit('wbs_updated', `Edited WBS ${update.code} ${update.name} (Wt ${update.weighting}%)`);
      notify(`Updated WBS ${update.code} ${update.name}.`);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to update WBS activity.', 'error');
    } finally {
      setIsSaving(false);
    }
  };

  const handleDeleteActivity = async (activityId: string) => {
    if (!isPadEditable) return;
    const remaining = activeActivities.filter((a) => a.id !== activityId);
    const nextStats = computePadAnalytics(activePad, remaining);
    setIsSaving(true);
    try {
      await deleteActivityFromPad(activePad.id, activityId, {
        activityCount: remaining.length,
        actualProgressPct: nextStats.actualToDatePct,
        plannedProgressPct: nextStats.plannedToDatePct,
        spi: nextStats.spi,
      });
      setActivitiesByPad((prev) => ({ ...prev, [activePad.id]: remaining }));
      setDirtyActivityIds((prev) => {
        const next = new Set(prev);
        next.delete(activityId);
        return next;
      });
      void recordAudit('wbs_deleted', 'Removed a WBS activity row');
      notify('Removed WBS activity.');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to delete WBS activity.', 'error');
    } finally {
      setIsSaving(false);
    }
  };

  const handleSavePadParams = async (updates: Partial<WellPad>) => {
    if (!isPadEditable) return;
    setIsSaving(true);
    try {
      const merged: WellPad = { ...activePad, ...updates };
      const recalculated = computePadAnalytics(merged, activeActivities);
      const payload = {
        ...updates,
        actualProgressPct: recalculated.actualToDatePct,
        plannedProgressPct: recalculated.plannedToDatePct,
        spi: recalculated.spi,
      };
      await updateWellPadParams(activePad.id, payload);
      setPads((prev) => prev.map((p) => (p.id === activePad.id ? { ...p, ...payload, updatedAt: new Date() } : p)));
      void recordAudit('params_updated', 'Updated project parameters');
      notify('Project parameters saved.');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to save parameters.', 'error');
    } finally {
      setIsSaving(false);
    }
  };

  const handleReopenPad = async () => {
    if (!user || activePad.isPreview || activePad.ownerId !== user.uid) return;
    setIsSaving(true);
    try {
      await reopenCompletedPad(activePad.id);
      setPads((prev) => prev.map((p) => (p.id === activePad.id ? { ...p, status: 'active' } : p)));
      void recordAudit('pad_reopened', 'Reopened completed well pad for editing');
      notify('Well pad reopened for editing.');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to reopen well pad.', 'error');
    } finally {
      setIsSaving(false);
    }
  };

  const handleDuplicatePad = async () => {
    if (!user) return;
    try {
      await handleCreateWellPad({
        name: `${activePad.name.replace(' (Reference Matrix)', '')} Copy`,
        code: `${activePad.code}-C${cloudPads.length + 1}`,
        field: activePad.field,
        contractor: activePad.contractor,
        rigName: activePad.rigName,
        targetDepth: activePad.targetDepth,
        wellCount: activePad.wellCount,
        budgetUsd: activePad.budgetUsd,
        startDate: activePad.startDate,
        endDate: activePad.endDate,
        reportingDate: activePad.reportingDate,
        forecastMethod: activePad.forecastMethod,
        status: 'active',
        notes: activePad.notes,
        activities: activeActivities.map(({ id: _i, ownerId: _o, wellPadId: _w, createdAt: _c, updatedAt: _u, ...rest }) => rest),
      });
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to duplicate well pad.', 'error');
    }
  };

  const handleDeletePad = async (targetPad: WellPad = activePad) => {
    if (!user || targetPad.isPreview || targetPad.ownerId !== user.uid) return;
    setIsSaving(true);
    try {
      let activityIds: string[];
      if (activitiesByPad[targetPad.id]) {
        activityIds = activitiesByPad[targetPad.id].map((a) => a.id);
      } else {
        const fetched = await listPadActivities(targetPad.id, user.uid);
        activityIds = fetched.map((a) => a.id);
      }

      const existingEditors = editorsByPad[targetPad.id]
        ? editorsByPad[targetPad.id]
        : await listPadEditors(targetPad.id);
      const editorIds = existingEditors.map((e) => e.id);

      const existingLogs = logsByPad[targetPad.id]
        ? logsByPad[targetPad.id]
        : await listPadLogs(targetPad.id);
      const logIds = existingLogs.map((l) => l.id);

      const existingCosts = costsByPad[targetPad.id]
        ? costsByPad[targetPad.id]
        : await listPadCosts(targetPad.id);
      const costIds = existingCosts.map((c) => c.id);

      const existingMilestones = milestonesByPad[targetPad.id]
        ? milestonesByPad[targetPad.id]
        : await listPadMilestones(targetPad.id);
      const milestoneIds = existingMilestones.map((m) => m.id);

      const existingAudit = auditByPad[targetPad.id]
        ? auditByPad[targetPad.id]
        : await listPadAudit(targetPad.id);
      const auditIds = existingAudit.map((a) => a.id);

      await deleteWellPadWithActivities(
        targetPad.id,
        activityIds,
        editorIds,
        logIds,
        costIds,
        milestoneIds,
        auditIds
      );
      const remaining = pads.filter((p) => p.id !== targetPad.id);
      setPads(remaining);
      setActivitiesByPad((prev) => {
        const next = { ...prev };
        delete next[targetPad.id];
        return next;
      });
      setEditorsByPad((prev) => {
        const next = { ...prev };
        delete next[targetPad.id];
        return next;
      });
      setLogsByPad((prev) => {
        const next = { ...prev };
        delete next[targetPad.id];
        return next;
      });
      setCostsByPad((prev) => {
        const next = { ...prev };
        delete next[targetPad.id];
        return next;
      });
      setMilestonesByPad((prev) => {
        const next = { ...prev };
        delete next[targetPad.id];
        return next;
      });
      setAuditByPad((prev) => {
        const next = { ...prev };
        delete next[targetPad.id];
        return next;
      });
      if (activePadId === targetPad.id) {
        const nextCloud = remaining.find((p) => !p.isPreview);
        setActivePadId(nextCloud?.id || remaining[0]?.id || previewBundle.pad.id);
        setDirtyActivityIds(new Set());
        setActiveView('overview');
      }
      setPadToDelete(null);
      notify(`Deleted ${targetPad.code}.`);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to delete well pad.', 'error');
    } finally {
      setIsSaving(false);
    }
  };

  const handleAddEditor = async (email: string, label: string) => {
    if (!isPadOwner || activePad.isPreview) return;
    const added = await addPadEditor(activePad.id, email, label);
    setEditorsByPad((prev) => {
      const current = prev[activePad.id] || [];
      const next = [...current.filter((e) => e.id !== added.id), added].sort((a, b) =>
        a.email.localeCompare(b.email)
      );
      return { ...prev, [activePad.id]: next };
    });
    notify(`Added ${added.email} as an approved editor.`);
  };

  const handleRemoveEditor = async (editorKey: string) => {
    if (!isPadOwner || activePad.isPreview) return;
    await removePadEditor(activePad.id, editorKey);
    setEditorsByPad((prev) => ({
      ...prev,
      [activePad.id]: (prev[activePad.id] || []).filter((e) => e.id !== editorKey),
    }));
    notify('Removed editor access.');
  };

  const handleAddLog = async (input: DailyLogInput) => {
    if (!isPadEditable) return;
    const created = await addDailyLog(activePad.id, activePad.ownerId, input);
    const localEntry: DailyLog = { ...created, updatedAt: new Date() };
    setLogsByPad((prev) => {
      const next = [...(prev[activePad.id] || []), localEntry].sort((a, b) => {
        if (a.logDate !== b.logDate) return b.logDate.localeCompare(a.logDate);
        return b.id.localeCompare(a.id);
      });
      return { ...prev, [activePad.id]: next };
    });
    void recordAudit('log_updated', `Added daily log for ${input.logDate}${input.category ? ` [${input.category}]` : ''}`);
    notify(`Saved daily log for ${input.logDate}.`);
  };

  const handleUpdateLog = async (logId: string, input: DailyLogInput) => {
    if (!isPadEditable) return;
    await updateDailyLog(activePad.id, logId, input);
    setLogsByPad((prev) => {
      const next = (prev[activePad.id] || [])
        .map((l) =>
          l.id === logId
            ? {
                ...l,
                logDate: input.logDate,
                remark: input.remark,
                category: input.category,
                lostHours: input.lostHours,
                updatedAt: new Date(),
              }
            : l
        )
        .sort((a, b) => {
          if (a.logDate !== b.logDate) return b.logDate.localeCompare(a.logDate);
          return b.id.localeCompare(a.id);
        });
      return { ...prev, [activePad.id]: next };
    });
    void recordAudit('log_updated', `Updated daily log for ${input.logDate}`);
    notify('Updated daily log remark.');
  };

  const handleDeleteLog = async (logId: string) => {
    if (!isPadEditable) return;
    await deleteDailyLog(activePad.id, logId);
    setLogsByPad((prev) => ({
      ...prev,
      [activePad.id]: (prev[activePad.id] || []).filter((l) => l.id !== logId),
    }));
    void recordAudit('log_updated', 'Deleted a daily log remark');
    notify('Deleted daily log remark.');
  };

  // Cost Ledger handlers (atomic actualCostUsd sync)
  const handleAddCost = async (input: CostEntryInput) => {
    if (!isPadEditable) return;
    const current = costsByPad[activePad.id] || [];
    const nextTotal = current.reduce((s, c) => s + c.amountUsd, 0) + input.amountUsd;
    const created = await addCostEntry(activePad.id, activePad.ownerId, input, nextTotal);
    const localEntry: CostEntry = { ...created, updatedAt: new Date() };
    setCostsByPad((prev) => ({
      ...prev,
      [activePad.id]: [localEntry, ...(prev[activePad.id] || [])].sort((a, b) =>
        a.costDate !== b.costDate ? b.costDate.localeCompare(a.costDate) : b.id.localeCompare(a.id)
      ),
    }));
    setPads((prev) =>
      prev.map((p) => (p.id === activePad.id ? { ...p, actualCostUsd: nextTotal, updatedAt: new Date() } : p))
    );
    void recordAudit('cost_updated', `Logged $${input.amountUsd.toLocaleString('en-US')} (${input.category}) on ${input.costDate}`);
    notify('Recorded actual cost entry.');
  };

  const handleUpdateCost = async (costId: string, input: CostEntryInput) => {
    if (!isPadEditable) return;
    const current = costsByPad[activePad.id] || [];
    const nextList = current
      .map((c) => (c.id === costId ? { ...c, ...input, updatedAt: new Date() } : c))
      .sort((a, b) => (a.costDate !== b.costDate ? b.costDate.localeCompare(a.costDate) : b.id.localeCompare(a.id)));
    const nextTotal = nextList.reduce((s, c) => s + c.amountUsd, 0);
    await updateCostEntry(activePad.id, costId, input, nextTotal);
    setCostsByPad((prev) => ({ ...prev, [activePad.id]: nextList }));
    setPads((prev) =>
      prev.map((p) => (p.id === activePad.id ? { ...p, actualCostUsd: nextTotal, updatedAt: new Date() } : p))
    );
    void recordAudit('cost_updated', `Updated cost entry to $${input.amountUsd.toLocaleString('en-US')}`);
    notify('Updated cost entry.');
  };

  const handleDeleteCost = async (costId: string) => {
    if (!isPadEditable) return;
    const current = costsByPad[activePad.id] || [];
    const nextList = current.filter((c) => c.id !== costId);
    const nextTotal = nextList.reduce((s, c) => s + c.amountUsd, 0);
    await deleteCostEntry(activePad.id, costId, nextTotal);
    setCostsByPad((prev) => ({ ...prev, [activePad.id]: nextList }));
    setPads((prev) =>
      prev.map((p) => (p.id === activePad.id ? { ...p, actualCostUsd: nextTotal, updatedAt: new Date() } : p))
    );
    void recordAudit('cost_updated', 'Deleted a cost ledger entry');
    notify('Deleted cost entry.');
  };

  // Milestone handlers
  const handleAddMilestone = async (input: MilestoneInput) => {
    if (!isPadEditable) return;
    const created = await addMilestone(activePad.id, activePad.ownerId, input);
    const localMs: PadMilestone = { ...created, updatedAt: new Date() };
    setMilestonesByPad((prev) => ({
      ...prev,
      [activePad.id]: [...(prev[activePad.id] || []), localMs].sort(
        (a, b) => a.sortOrder - b.sortOrder || a.targetDate.localeCompare(b.targetDate)
      ),
    }));
    void recordAudit('milestone_updated', `Added gate "${input.title}" (target ${input.targetDate})`);
    notify(`Added milestone ${input.title}.`);
  };

  const handleSeedMilestones = async () => {
    if (!isPadEditable) return;
    const seeded = await seedDefaultMilestones(
      activePad.id,
      activePad.ownerId,
      activePad.startDate,
      activePad.endDate
    );
    setMilestonesByPad((prev) => ({ ...prev, [activePad.id]: seeded }));
    void recordAudit('milestone_updated', 'Loaded 6 standard rig-readiness gates');
    notify('Loaded standard well pad milestone gates.');
  };

  const handleUpdateMilestone = async (milestoneId: string, input: MilestoneInput) => {
    if (!isPadEditable) return;
    await updateMilestone(activePad.id, milestoneId, input);
    setMilestonesByPad((prev) => ({
      ...prev,
      [activePad.id]: (prev[activePad.id] || [])
        .map((m) => (m.id === milestoneId ? { ...m, ...input, updatedAt: new Date() } : m))
        .sort((a, b) => a.sortOrder - b.sortOrder || a.targetDate.localeCompare(b.targetDate)),
    }));
    void recordAudit('milestone_updated', `Updated gate "${input.title}" (${input.status})`);
    notify(`Updated milestone ${input.title}.`);
  };

  const handleDeleteMilestone = async (milestoneId: string) => {
    if (!isPadEditable) return;
    await deleteMilestone(activePad.id, milestoneId);
    setMilestonesByPad((prev) => ({
      ...prev,
      [activePad.id]: (prev[activePad.id] || []).filter((m) => m.id !== milestoneId),
    }));
    void recordAudit('milestone_updated', 'Removed a milestone gate');
    notify('Deleted milestone.');
  };

  const handleSelectPad = (padId: string) => {
    setActivePadId(padId);
    setDirtyActivityIds(new Set());
    setMatrixCategoryFilter('all');
    setMobileMenuOpen(false);
  };

  const sidebarContent = (
    <div className="flex flex-col h-full">
      <div className="px-5 py-4 border-b border-slate-200">
        <span className="block font-display text-[15px] font-bold leading-snug tracking-tight text-slate-900 pr-6 lg:pr-0">
          MLN Phase 5 Wellpads Monitoring
        </span>
      </div>

      <nav className="px-3 py-4 space-y-1">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = activeView === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setActiveView(item.id);
                setMobileMenuOpen(false);
              }}
              className={`w-full flex items-center gap-2.5 px-3 py-2 text-sm font-medium rounded-lg transition-colors whitespace-nowrap ${
                active
                  ? 'theme-nav-active'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Well Pads Selector */}
      <div className="px-3 pt-4 border-t border-slate-200 flex-1 overflow-y-auto">
        <div className="px-2 flex items-center justify-between mb-2">
          <span className="text-xs font-semibold text-slate-500">Well Pads ({pads.length})</span>
          <button
            type="button"
            onClick={() => {
              if (!user) {
                void handleSignIn();
              } else {
                setNewPadModalOpen(true);
              }
              setMobileMenuOpen(false);
            }}
            className="text-xs font-medium theme-link inline-flex items-center gap-0.5"
          >
            <Plus className="w-3.5 h-3.5" /> New
          </button>
        </div>

        <div className="space-y-1">
          {loadingPads && (
            <div className="px-2 py-3 text-xs text-slate-400">Loading workspace…</div>
          )}
          {pads.map((pad) => {
            const selected = pad.id === activePad.id;
            return (
              <div
                key={pad.id}
                className={`group flex items-center gap-1 rounded-lg transition-colors border ${
                  selected
                    ? 'theme-pad-selected text-slate-900'
                    : 'bg-transparent border-transparent hover:bg-slate-100 text-slate-700'
                }`}
              >
                <button
                  type="button"
                  onClick={() => handleSelectPad(pad.id)}
                  className="flex-1 min-w-0 text-left px-3 py-2.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-xs font-semibold text-slate-900 truncate">
                      {pad.code}
                    </span>
                    <span className="font-mono text-xs tabular-nums text-slate-600 shrink-0">
                      {(pad.id === activePad.id ? analytics.actualToDatePct : pad.actualProgressPct).toFixed(1)}%
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2 text-xs text-slate-500 mt-0.5">
                    <span className="truncate">
                      {pad.isPreview ? 'Reference Matrix (Preview)' : pad.name}
                    </span>
                    {user && !pad.isPreview && pad.ownerId !== user.uid && editorPadIds.has(pad.id) && (
                      <span className="text-[10px] font-semibold text-blue-700 shrink-0">Editor</span>
                    )}
                  </div>
                </button>
                {user && !pad.isPreview && pad.ownerId === user.uid && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setPadToDelete(pad);
                      setMobileMenuOpen(false);
                    }}
                    aria-label={`Delete ${pad.code}`}
                    title={`Delete ${pad.code}`}
                    className={`mr-1.5 p-1.5 rounded-md text-slate-400 hover:text-red-600 hover:bg-red-50 transition-all shrink-0 ${
                      selected ? 'opacity-100' : 'opacity-100 lg:opacity-0 lg:group-hover:opacity-100 focus:opacity-100'
                    }`}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            );
          })}
        </div>

        {user && cloudPads.length === 0 && (
          <div className="mt-4 mx-1 p-3 bg-slate-50 border border-slate-200 rounded-lg space-y-2">
            <p className="text-xs text-slate-600 leading-relaxed">
              No saved well pads in your cloud workspace yet.
            </p>
            <button
              type="button"
              onClick={() => void handleImportReferenceToCloud()}
              className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800"
            >
              <Upload className="w-3.5 h-3.5" />
              Save Reference Pad
            </button>
          </div>
        )}
      </div>

      {/* Color Theme Switcher */}
      <div className="px-4 py-3 border-t border-slate-200">
        <div className="flex items-center justify-between gap-2 mb-2">
          <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-500">
            <Palette className="w-3.5 h-3.5" />
            Theme
          </span>
          <span className="text-[11px] font-medium text-slate-700">{activeTheme.name}</span>
        </div>
        <div className="flex items-center gap-2">
          {THEMES.map((t) => {
            const selected = t.id === themeId;
            return (
              <button
                key={t.id}
                type="button"
                title={t.name}
                aria-label={`Switch to ${t.name} theme`}
                aria-pressed={selected}
                onClick={() => setThemeId(t.id)}
                className={`w-6 h-6 rounded-full transition-transform shrink-0 ${
                  selected ? 'ring-2 ring-offset-2 ring-slate-900 scale-105' : 'hover:scale-110 opacity-85 hover:opacity-100'
                }`}
                style={{ backgroundColor: t.swatch }}
              />
            );
          })}
        </div>
      </div>

      {/* Account Footer */}
      <div className="p-4 border-t border-slate-200">
        {user ? (
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="text-xs font-medium text-slate-900 truncate">
                {user.displayName || 'Project Engineer'}
              </div>
              <div className="text-[11px] text-slate-500 truncate">{user.email}</div>
            </div>
            <button
              type="button"
              onClick={() => void handleSignOut()}
              aria-label="Sign out"
              className="p-2 text-slate-400 hover:text-slate-700 rounded-lg hover:bg-slate-100 shrink-0"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => void handleSignIn()}
            className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-slate-900 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors"
          >
            <LogIn className="w-4 h-4" />
            Sign in with Google
          </button>
        )}
      </div>
    </div>
  );

  return (
    <div className="min-h-screen theme-page-bg flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:flex-col w-[256px] shrink-0 bg-white border-r border-slate-200 sticky top-0 h-screen">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-950/40"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative z-10 w-[272px] max-w-[85vw] bg-white h-full border-r border-slate-200 flex flex-col">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(false)}
              aria-label="Close navigation"
              className="absolute top-4 right-3 p-1.5 text-slate-500 hover:text-slate-900"
            >
              <X className="w-5 h-5" />
            </button>
            {sidebarContent}
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Bar Contract (single row, compact height <= 15% on mobile) */}
        <header className="sticky top-0 z-30 h-16 bg-white border-b border-slate-200 px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open menu"
              className="lg:hidden p-2 -ml-2 text-slate-600 hover:text-slate-900 rounded-lg hover:bg-slate-100"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              {activeView === 'portfolio' ? (
                <>
                  <span className="hidden sm:inline text-slate-400 whitespace-nowrap">Well Pads</span>
                  <span className="hidden sm:inline text-slate-300">/</span>
                  <span className="font-semibold text-slate-900 truncate">Portfolio Compare</span>
                </>
              ) : (
                <>
                  <span className="hidden sm:inline text-slate-400 whitespace-nowrap">Well Pads</span>
                  <span className="hidden sm:inline text-slate-300">/</span>
                  <span className="font-mono font-semibold text-slate-900 truncate">{activePad.code}</span>
                  <span className="text-slate-300 hidden md:inline">/</span>
                  <span className="hidden md:inline text-slate-600 whitespace-nowrap">
                    {NAV_ITEMS.find((n) => n.id === activeView)?.label}
                  </span>
                </>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {activeView !== 'portfolio' && (
              <button
                type="button"
                onClick={() => setExportPdfModalOpen(true)}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
              >
                <FileDown className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Export PDF</span>
                <span className="sm:hidden">PDF</span>
              </button>
            )}
            {!user && (
              <button
                type="button"
                onClick={() => void handleSignIn()}
                className="hidden sm:inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 whitespace-nowrap shrink-0"
              >
                <LogIn className="w-3.5 h-3.5" />
                Sign in
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                if (!user) {
                  void handleSignIn();
                } else {
                  setNewPadModalOpen(true);
                }
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium theme-btn-primary rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              New Well Pad
            </button>
          </div>
        </header>

        {/* Notice bar for preview matrix or read-only Firebase view */}
        {activePad.isPreview ? (
          <div className="bg-amber-50 border-b border-amber-200 px-4 sm:px-6 lg:px-8 py-2 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-900">
            <span>
              Viewing the reference WP-14 matrix transcribed from your attached spreadsheet.{' '}
              {user
                ? 'Save it to your workspace or insert a new well pad to edit daily progress.'
                : 'Sign in with Google to save new well pads and edit daily progress.'}
            </span>
            {user ? (
              <button
                type="button"
                onClick={() => void handleImportReferenceToCloud()}
                className="font-semibold text-amber-950 underline hover:no-underline whitespace-nowrap"
              >
                Save copy to workspace
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void handleSignIn()}
                className="font-semibold text-amber-950 underline hover:no-underline whitespace-nowrap"
              >
                Sign in to save
              </button>
            )}
          </div>
        ) : !user ? (
          <div className="bg-slate-100 border-b border-slate-200 px-4 sm:px-6 lg:px-8 py-2 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-700">
            <span>Read-only view loaded from Firebase. Sign in with Google to edit daily progress or manage well pads.</span>
            <button
              type="button"
              onClick={() => void handleSignIn()}
              className="font-semibold text-slate-900 underline hover:no-underline whitespace-nowrap"
            >
              Sign in to edit
            </button>
          </div>
        ) : isPadEditor ? (
          <div className="bg-blue-50/70 border-b border-blue-200 px-4 sm:px-6 lg:px-8 py-2 flex flex-wrap items-center justify-between gap-2 text-xs text-blue-900">
            <span>
              Signed in as an approved <strong>Editor</strong> for {activePad.code}. You can update daily progress, WBS activities, and parameters.
            </span>
          </div>
        ) : !isPadOwner ? (
          <div className="bg-slate-100 border-b border-slate-200 px-4 sm:px-6 lg:px-8 py-2 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-700">
            <span>
              Read-only view for {activePad.code}. You can create your own well pads, or ask the pad owner to add <strong>{user.email}</strong> as an approved editor.
            </span>
          </div>
        ) : null}

        {/* Active View Viewport */}
        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1600px] w-full mx-auto">
          {loadingActivities ? (
            <div className="space-y-4">
              <div className="h-10 w-64 bg-slate-200 rounded-lg animate-pulse" />
              <div className="grid grid-cols-2 lg:grid-cols-6 gap-4">
                {Array.from({ length: 6 }).map((_, i) => (
                  <div key={i} className="h-24 bg-slate-200/80 rounded-xl animate-pulse" />
                ))}
              </div>
              <div className="h-[380px] bg-slate-200/70 rounded-xl animate-pulse" />
            </div>
          ) : activeView === 'portfolio' ? (
            <PortfolioView
              items={portfolioItems}
              loading={loadingPortfolio}
              theme={activeTheme}
              onSelectPad={(padId) => {
                handleSelectPad(padId);
                setActiveView('overview');
              }}
              onNotify={notify}
            />
          ) : activeView === 'overview' ? (
            <OverviewView
              pad={activePad}
              analytics={analytics}
              theme={activeTheme}
              logs={logsByPad[activePad.id] || []}
              loadingLogs={loadingLogs}
              costs={costsByPad[activePad.id] || []}
              loadingCosts={loadingCosts}
              milestones={milestonesByPad[activePad.id] || []}
              loadingMilestones={loadingMilestones}
              auditEntries={auditByPad[activePad.id] || []}
              loadingAudit={loadingAudit}
              isEditable={isPadEditable}
              isSignedIn={Boolean(user)}
              onAddLog={handleAddLog}
              onUpdateLog={handleUpdateLog}
              onDeleteLog={handleDeleteLog}
              onAddCost={handleAddCost}
              onUpdateCost={handleUpdateCost}
              onDeleteCost={handleDeleteCost}
              onAddMilestone={handleAddMilestone}
              onSeedMilestones={handleSeedMilestones}
              onUpdateMilestone={handleUpdateMilestone}
              onDeleteMilestone={handleDeleteMilestone}
              onRequireSignIn={() => void handleSignIn()}
              onChangeForecastMethod={(m) => void handleChangeForecastMethod(m)}
              onNavigateToMatrix={(cat) => {
                setMatrixCategoryFilter(cat || 'all');
                setActiveView('matrix');
              }}
              onNavigateToAnalytics={() => setActiveView('analytics')}
            />
          ) : activeView === 'matrix' ? (
            <DailyMatrixView
              pad={activePad}
              analytics={analytics}
              initialCategoryFilter={matrixCategoryFilter}
              isEditable={isPadEditable}
              isSaving={isSaving}
              dirtyCount={dirtyActivityIds.size}
              onCellChange={handleCellChange}
              onBulkCellChange={handleBulkCellChange}
              onSaveChanges={() => void handleSaveMatrixChanges()}
              onNotify={notify}
              onAddActivity={handleAddActivity}
              onUpdateActivity={handleUpdateActivity}
              onDeleteActivity={handleDeleteActivity}
              onRequireSignIn={() => void handleSignIn()}
            />
          ) : activeView === 'analytics' ? (
            <AnalyticsView pad={activePad} analytics={analytics} theme={activeTheme} />
          ) : (
            <ParametersView
              pad={activePad}
              analytics={analytics}
              isEditable={isPadEditable}
              isOwner={isPadOwner}
              isEditor={isPadEditor}
              isSignedIn={Boolean(user)}
              ownerEmail={user?.email}
              editors={editorsByPad[activePad.id] || []}
              loadingEditors={loadingEditors}
              isSaving={isSaving}
              onSaveParams={handleSavePadParams}
              onReopenPad={handleReopenPad}
              onDuplicatePad={handleDuplicatePad}
              onDeletePad={async () => setPadToDelete(activePad)}
              onAddEditor={handleAddEditor}
              onRemoveEditor={handleRemoveEditor}
              onRequireSignIn={() => void handleSignIn()}
            />
          )}
        </main>
      </div>

      {/* New Well Pad Creation Modal */}
      <NewWellPadModal
        open={newPadModalOpen}
        onClose={() => setNewPadModalOpen(false)}
        onCreate={handleCreateWellPad}
        isSubmitting={isSaving}
      />

      {/* Delete Well Pad Confirmation Modal */}
      <DeleteWellPadModal
        pad={padToDelete}
        progressPct={padToDelete?.id === activePad.id ? analytics.actualToDatePct : padToDelete?.actualProgressPct}
        isDeleting={isSaving}
        onCancel={() => setPadToDelete(null)}
        onConfirm={(pad) => void handleDeletePad(pad)}
      />

      {/* Interactive Single-Pad PDF Export Modal */}
      <ExportPdfModal
        mode="pad"
        open={exportPdfModalOpen}
        padCode={activePad.code}
        padName={activePad.name}
        hasNotes={Boolean(activePad.notes && activePad.notes.trim())}
        hasLogs={(logsByPad[activePad.id] || []).length > 0}
        hasMilestones={(milestonesByPad[activePad.id] || []).length > 0}
        onClose={() => setExportPdfModalOpen(false)}
        onExport={(opts) => {
          exportWellPadPdfReport(activePad, analytics, opts, {
            logs: logsByPad[activePad.id] || [],
            costs: costsByPad[activePad.id] || [],
            milestones: milestonesByPad[activePad.id] || [],
          });
          notify(`Exported PDF report for ${activePad.code}.`);
        }}
      />

      {/* Non-intrusive toast notification */}
      {toast && (
        <div
          className={`fixed bottom-5 right-5 z-50 px-4 py-2.5 rounded-lg text-xs font-medium shadow-md border ${
            toast.tone === 'error'
              ? 'bg-red-950 text-red-50 border-red-800'
              : 'bg-slate-900 text-slate-50 border-slate-700'
          }`}
        >
          {toast.message}
        </div>
      )}
    </div>
  );
}
