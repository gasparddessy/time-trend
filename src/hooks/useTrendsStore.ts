import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  cloneBuiltinTrends,
  getTimeWindow,
  resolveLuminousColor,
} from "../data/builtinTrends";
import {
  buildActiveStory,
  findMatchingStory,
  getStoryPresetById,
  orderTrendsForStory,
  STORY_PRESETS,
  type StoryPreset,
} from "../data/stories";
import type {
  AxisMode,
  CardPatch,
  RawTrendInput,
  ShareFormat,
  Story,
  StoryTheme,
  TimeWindowId,
  Trend,
} from "../types/trend";
import { autoFit } from "../utils/autoFit";
import { setAnalyticsStoryContext, trackEvent } from "../utils/analytics";
import { recordComboClientEvent } from "../utils/comboTracker";
import { MAX_PINNED_RAILS } from "../utils/scales";
import type { PublicRankedItem } from "../utils/cardMetrics";
import {
  advanceFeedToIndex,
  applyLateRankingsToFeed,
  createInitialFeedBatch,
  filterApprovedCommunityCards,
  setApprovedCommunityCards,
  type FeedBatchState,
  type RawPublicCommunityStory,
} from "../utils/feedBatches";
import {
  readLastStoryId,
  readSeenStoryMap,
  selectSessionStories,
  type SessionStoryPlan,
} from "../utils/storySelection";
import { sanitizeTrendInput } from "../utils/trendSanitizer";
import {
  decodeViewFromUrl,
  encodeStoryPath,
  rewriteLegacyStoryQuery,
  type DecodedUrlView,
} from "../utils/urlState";

function resolvePinnedTrendIds(
  activeTrends: Trend[],
  currentPinned: string[]
): string[] {
  if (activeTrends.length === 0) return [];
  const activeSet = new Set(activeTrends.map((t) => t.id));
  const kept = currentPinned
    .filter((id) => activeSet.has(id))
    .slice(0, MAX_PINNED_RAILS);

  if (kept.length > 0) return kept;
  return activeTrends.slice(0, Math.min(2, activeTrends.length)).map((t) => t.id);
}

function getStoredAdminToken(): string {
  try {
    return typeof window !== "undefined"
      ? (window.sessionStorage.getItem("hucurve_admin_token") || "").trim()
      : "";
  } catch {
    return "";
  }
}

function getInitialUrlState(): DecodedUrlView | null {
  if (typeof window === "undefined") return null;
  return decodeViewFromUrl(window.location.pathname, window.location.search);
}

function readSeedParam(): number | undefined {
  if (typeof window === "undefined") return undefined;
  const raw = new URLSearchParams(window.location.search).get("seed");
  if (!raw) return undefined;
  const num = Number(raw);
  return Number.isFinite(num) ? Math.floor(num) : undefined;
}

export function useTrendsStore() {
  const initialUrlRef = useRef<DecodedUrlView | null>(getInitialUrlState());
  const sessionPlanRef = useRef<SessionStoryPlan | null>(null);
  if (sessionPlanRef.current === null) {
    const directSlug = initialUrlRef.current?.presetId ?? null;
    sessionPlanRef.current = selectSessionStories({
      directSlug,
      seenMap: readSeenStoryMap(),
      lastStoryId: readLastStoryId(),
      seed: readSeedParam(),
    });
  }

  // Phase 17 Part G: Stable endless feed starting with 8 cards; never inserts or reorders at/before current position
  const [feedState, setFeedState] = useState<FeedBatchState>(() =>
    createInitialFeedBatch({
      directSlug: initialUrlRef.current?.presetId ?? null,
      seenMap: readSeenStoryMap(),
      lastStoryId: readLastStoryId(),
      seed: readSeedParam(),
    })
  );
  const carouselOrder = feedState.loaded;
  const [continueStory, setContinueStory] = useState<StoryPreset | null>(
    () => sessionPlanRef.current!.continueStory
  );

  const initialPreset = initialUrlRef.current?.presetId
    ? getStoryPresetById(initialUrlRef.current.presetId)
    : initialUrlRef.current?.trendIds
      ? null
      : sessionPlanRef.current.openingStory;

  // Record opening story assignment once on mount
  useEffect(() => {
    const plan = sessionPlanRef.current;
    if (plan && !initialUrlRef.current) {
      setAnalyticsStoryContext(plan.openingStory.id);
      if (plan.situation === "first_visit") {
        trackEvent("first_story_assigned", { storyId: plan.openingStory.id });
      }
    }
  }, []);

  const [trends, setTrends] = useState<Trend[]>(() => {
    const base = cloneBuiltinTrends();
    const init = initialUrlRef.current;
    const targetIds = init?.trendIds ?? initialPreset?.trendIds;
    if (targetIds && targetIds.length > 0) {
      const set = new Set(targetIds);
      return base.map((t) => ({ ...t, active: set.has(t.id) }));
    }
    return base;
  });

  const [dbSource, setDbSource] = useState<"loading" | "supabase" | "fallback">(
    "loading"
  );
  const [dbWarning, setDbWarning] = useState<string | null>(null);
  const [adminToken] = useState<string>(getStoredAdminToken);

  const [yMode, setYMode] = useState<AxisMode>(
    () => initialUrlRef.current?.yMode ?? initialPreset?.yMode ?? "multi"
  );
  const [pinnedTrendIds, setPinnedTrendIds] = useState<string[]>(() => {
    if (initialUrlRef.current?.pinnedTrendIds?.length) {
      return initialUrlRef.current.pinnedTrendIds;
    }
    if (initialPreset?.pinnedTrendIds?.length) {
      return [...initialPreset.pinnedTrendIds];
    }
    return ["weapon_power", "global_population"];
  });
  const [yRatio, setYRatio] = useState<number>(
    () => initialUrlRef.current?.yRatio ?? initialPreset?.yRatio ?? 1.0
  );
  const [p, setP] = useState<number>(
    () => initialUrlRef.current?.p ?? initialPreset?.p ?? 0.55
  );
  const [timeWindow, setTimeWindow] = useState<TimeWindowId>(
    () => initialUrlRef.current?.timeWindow ?? initialPreset?.timeWindow ?? "full"
  );
  const [yOffsets, setYOffsets] = useState<Record<string, number>>(
    () => initialUrlRef.current?.yOffsets ?? {}
  );
  const [customHook, setCustomHook] = useState<string | null>(
    () => initialUrlRef.current?.hook ?? null
  );
  const [customHeadline, setCustomHeadline] = useState<string | null>(
    () => initialUrlRef.current?.headline ?? null
  );
  const [personalHeadline, setPersonalHeadline] = useState<boolean>(
    () => Boolean(initialUrlRef.current?.personalHeadline)
  );
  const [headlineAuthor, setHeadlineAuthor] = useState<string | undefined>(
    () => initialUrlRef.current?.headlineAuthor
  );
  const [theme, setTheme] = useState<StoryTheme>(
    () => initialUrlRef.current?.theme ?? "light"
  );
  const [scaleMode, setScaleMode] = useState<"auto" | "linear" | "log">(
    () => initialUrlRef.current?.scaleMode ?? "auto"
  );
  const [showCredit, setShowCredit] = useState<boolean>(
    () => initialUrlRef.current?.showCredit ?? true
  );
  const [remixedFrom, setRemixedFrom] = useState<string | undefined>(
    () => initialUrlRef.current?.remixedFrom
  );
  const [heroTrendId, setHeroTrendId] = useState<string | null>(
    () =>
      initialPreset?.accentTrendId ??
      initialUrlRef.current?.trendIds?.[0] ??
      null
  );
  const [undoStack, setUndoStack] = useState<
    Array<{
      label: string;
      activeIds: string[];
      heroTrendId: string | null;
      pinnedTrendIds: string[];
      timeWindow: TimeWindowId;
      yMode: AxisMode;
      yRatio: number;
      p: number;
      yOffsets: Record<string, number>;
      customHook: string | null;
      customHeadline: string | null;
      theme: StoryTheme;
      remixedFrom?: string;
    }>
  >([]);
  const [isAutoFit, setIsAutoFit] = useState<boolean>(true);
  const [hasUserNavigated, setHasUserNavigated] = useState<boolean>(() =>
    Boolean(initialUrlRef.current)
  );

  // Hydrate shared trend library from Supabase backend on mount (preserving URL-requested active IDs!)
  useEffect(() => {
    let cancelled = false;
    fetch("/api/trends")
      .then((res) => (res.ok ? res.json() : null))
      .then(
        (
          data: {
            trends?: Trend[];
            source?: "supabase" | "fallback";
            warning?: string;
          } | null
        ) => {
          if (cancelled || !data) return;
          if (Array.isArray(data.trends) && data.trends.length > 0) {
            const init = initialUrlRef.current;
            const urlPreset = init?.presetId
              ? getStoryPresetById(init.presetId)
              : null;
            const requestedIds = init?.trendIds ?? urlPreset?.trendIds;
            const requestedSet = requestedIds ? new Set(requestedIds) : null;

            setTrends((prev) => {
              const prevActive = new Set(
                prev.filter((t) => t.active).map((t) => t.id)
              );
              return data.trends!.map((t) => ({
                ...t,
                color: resolveLuminousColor(t.color),
                active: requestedSet
                  ? requestedSet.has(t.id)
                  : prevActive.size > 0
                    ? prevActive.has(t.id)
                    : t.active,
              }));
            });
          }
          setDbSource(data.source === "supabase" ? "supabase" : "fallback");
          setDbWarning(data.warning ?? null);
        }
      )
      .catch(() => {
        if (!cancelled) {
          setDbSource("fallback");
        }
      });

    return () => {
      cancelled = true;
    };
  }, []);

  const rawActiveTrends = useMemo(() => trends.filter((t) => t.active), [trends]);
  const timeWindowOption = useMemo(() => getTimeWindow(timeWindow), [timeWindow]);
  const activeStoryPreset = useMemo(
    () => findMatchingStory(rawActiveTrends, timeWindow, yMode),
    [rawActiveTrends, timeWindow, yMode]
  );
  // WP3a + Co-Editor: Always order activeTrends so explicit heroTrendId (or preset accentTrendId) is index 0
  const effectiveHeroId = useMemo(() => {
    if (heroTrendId && rawActiveTrends.some((t) => t.id === heroTrendId)) {
      return heroTrendId;
    }
    return activeStoryPreset?.accentTrendId ?? null;
  }, [heroTrendId, rawActiveTrends, activeStoryPreset]);

  const activeTrends = useMemo(
    () => orderTrendsForStory(rawActiveTrends, activeStoryPreset, effectiveHeroId),
    [rawActiveTrends, activeStoryPreset, effectiveHeroId]
  );

  const resolvedPinnedIds = useMemo(
    () => resolvePinnedTrendIds(activeTrends, pinnedTrendIds),
    [activeTrends, pinnedTrendIds]
  );

  const currentStory: Story = useMemo(
    () =>
      buildActiveStory({
        activeTrends,
        pinnedTrendIds: resolvedPinnedIds,
        yOffsets,
        timeWindow,
        yMode,
        yRatio,
        p,
        matchedStory: activeStoryPreset,
        customHook,
        customHeadline,
        personalHeadline,
        headlineAuthor,
        theme,
        scaleMode,
        showCredit,
        remixedFrom,
        heroTrendId: effectiveHeroId,
      }),
    [
      activeTrends,
      resolvedPinnedIds,
      yOffsets,
      timeWindow,
      yMode,
      yRatio,
      p,
      activeStoryPreset,
      customHook,
      customHeadline,
      personalHeadline,
      headlineAuthor,
      theme,
      scaleMode,
      showCredit,
      remixedFrom,
      effectiveHeroId,
    ]
  );

  // Keep analytics storyId context synced with the active story
  useEffect(() => {
    setAnalyticsStoryContext(currentStory.id);
  }, [currentStory.id]);

  // Automatic combination memory: fire `view` event after combination stays on screen >= 5s
  useEffect(() => {
    if (activeTrends.length === 0) return;
    const trendIds = activeTrends.map((t) => t.id);
    const timer = window.setTimeout(() => {
      recordComboClientEvent({
        trendIds,
        timeWindow,
        yMode,
        event: "view",
        storyId: currentStory.id,
      });
    }, 5000);
    return () => window.clearTimeout(timer);
  }, [activeTrends, timeWindow, yMode, currentStory.id]);

  // WP14.1: Immediately rewrite legacy `/?s=<slug>` URLs to `/s/<slug>` on load
  useEffect(() => {
    if (typeof window === "undefined") return;
    const rewritten = rewriteLegacyStoryQuery(
      window.location.pathname,
      window.location.search
    );
    if (rewritten) {
      window.history.replaceState(null, "", rewritten);
    }
  }, []);

  // WP14.1: Sync story path (`/s/<slug>`) via history.replaceState + update document.title
  const initialStoryIdRef = useRef<string>(currentStory.id);
  useEffect(() => {
    if (typeof document !== "undefined" && currentStory.hook) {
      document.title = `${currentStory.hook} — Humanity Curve`;
    }
    if (typeof window === "undefined") return;
    if (
      window.location.pathname.startsWith("/stories") ||
      window.location.pathname.startsWith("/story") ||
      window.location.pathname.startsWith("/scroll") ||
      window.location.pathname.startsWith("/why") ||
      window.location.pathname.startsWith("/terms") ||
      new URLSearchParams(window.location.search).get("mode") === "classroom" ||
      new URLSearchParams(window.location.search).get("embed") === "1"
    ) {
      return;
    }
    if (!hasUserNavigated && !window.location.pathname.startsWith("/s/")) {
      return;
    }
    const existingTake = new URLSearchParams(window.location.search).get("take");
    const preserveTakeId =
      existingTake && currentStory.id === initialStoryIdRef.current
        ? existingTake
        : null;
    const nextUrl = encodeStoryPath(currentStory, { preserveTakeId });
    const curUrl = `${window.location.pathname}${window.location.search}`;
    if (curUrl !== nextUrl) {
      window.history.replaceState(null, "", nextUrl);
    }
  }, [currentStory, hasUserNavigated]);

  const toggleTrend = useCallback((id: string) => {
    setHasUserNavigated(true);
    setCustomHook(null);
    setCustomHeadline(null);
    setTrends((prev) =>
      prev.map((t) => (t.id === id ? { ...t, active: !t.active } : t))
    );
  }, []);

  const togglePinScale = useCallback(
    (id: string) => {
      setHasUserNavigated(true);
      setPinnedTrendIds((prev) => {
        const current = resolvePinnedTrendIds(activeTrends, prev);
        if (current.includes(id)) {
          if (current.length <= 1) return current;
          return current.filter((x) => x !== id);
        }
        if (current.length < MAX_PINNED_RAILS) {
          return [...current, id];
        }
        return [...current.slice(0, MAX_PINNED_RAILS - 1), id];
      });
    },
    [activeTrends]
  );

  const shiftTrendOffset = useCallback((id: string, deltaDecades: number) => {
    setHasUserNavigated(true);
    setIsAutoFit(false);
    setYOffsets((prev) => {
      const next = Math.max(-10, Math.min(10, (prev[id] ?? 0) + deltaDecades));
      return { ...prev, [id]: next };
    });
  }, []);

  const applyAutoFit = useCallback(
    (format: ShareFormat | "workspace" = "workspace") => {
      if (activeTrends.length === 0) return;
      setHasUserNavigated(true);
      const fit = autoFit(activeTrends, format);
      setTimeWindow(fit.timeWindow);
      setP(fit.p);
      setYMode(fit.yMode);
      setPinnedTrendIds(fit.pinnedTrendIds);
      setYOffsets(fit.yOffsets);
      setYRatio(1.0);
      setIsAutoFit(true);
    },
    [activeTrends]
  );

  const compareWithTrend = useCallback(
    (trendId: string) => {
      setHasUserNavigated(true);
      setCustomHook(null);
      setCustomHeadline(null);
      const nextTrends = trends.map((t) =>
        t.id === trendId ? { ...t, active: true } : t
      );
      setTrends(nextTrends);
      const nextActive = nextTrends.filter((t) => t.active);
      if (nextActive.length > 0) {
        const fit = autoFit(nextActive, "workspace");
        const hasMixedUnits =
          nextActive.length > 1 &&
          new Set(
            nextActive.map((t) =>
              (t.shortUnit || t.unit || "").trim().toLowerCase().replace(/\s+/g, "")
            )
          ).size > 1;
        setTimeWindow(fit.timeWindow);
        setP(fit.p);
        setYMode(hasMixedUnits ? "relative" : fit.yMode);
        setPinnedTrendIds(fit.pinnedTrendIds);
        setYOffsets(fit.yOffsets);
        setYRatio(1.0);
        setIsAutoFit(true);
      }
    },
    [trends]
  );

  const removeCustomTrend = useCallback(
    (id: string) => {
      if (!adminToken) return;
      setHasUserNavigated(true);
      setTrends((prev) => prev.filter((t) => t.id !== id));
      setPinnedTrendIds((prev) => prev.filter((x) => x !== id));
      fetch(`/api/trends?id=${encodeURIComponent(id)}`, {
        method: "DELETE",
        headers: {
          Authorization: `Bearer ${adminToken}`,
        },
      }).catch(() => {
        // Ignore network error on background delete
      });
    },
    [adminToken]
  );

  const addAiTrend = useCallback(
    (payload: Trend | RawTrendInput): Trend => {
      setHasUserNavigated(true);
      setCustomHook(null);
      setCustomHeadline(null);
      const created: Trend =
        "id" in payload && typeof payload.id === "string"
          ? {
              ...payload,
              color: resolveLuminousColor(payload.color),
              active: true,
              isCustom: true,
            }
          : sanitizeTrendInput(payload, trends);

      setTrends((prev) => {
        if (prev.some((t) => t.id === created.id)) {
          return prev.map((t) =>
            t.id === created.id ? { ...created, active: true } : t
          );
        }
        return [...prev, created];
      });

      setPinnedTrendIds((prev) => {
        if (prev.includes(created.id)) return prev;
        if (prev.length < MAX_PINNED_RAILS) return [...prev, created.id];
        return prev;
      });

      return created;
    },
    [trends]
  );

  const activateExistingTrend = useCallback((existing: Trend): Trend => {
    setHasUserNavigated(true);
    setCustomHook(null);
    setCustomHeadline(null);
    setTrends((prev) => {
      if (prev.some((t) => t.id === existing.id)) {
        return prev.map((t) =>
          t.id === existing.id ? { ...t, active: true } : t
        );
      }
      return [
        ...prev,
        { ...existing, color: resolveLuminousColor(existing.color), active: true },
      ];
    });
    setPinnedTrendIds((prev) => {
      if (prev.includes(existing.id)) return prev;
      if (prev.length < MAX_PINNED_RAILS) return [...prev, existing.id];
      return prev;
    });
    return { ...existing, active: true };
  }, []);

  const pushUndoSnapshot = useCallback(
    (label: string) => {
      const snap = {
        label,
        activeIds: trends.filter((t) => t.active).map((t) => t.id),
        heroTrendId: effectiveHeroId,
        pinnedTrendIds: [...resolvedPinnedIds],
        timeWindow,
        yMode,
        yRatio,
        p,
        yOffsets: { ...yOffsets },
        customHook,
        customHeadline,
        theme,
        remixedFrom,
      };
      setUndoStack((prev) => [...prev.slice(-9), snap]);
    },
    [
      trends,
      effectiveHeroId,
      resolvedPinnedIds,
      timeWindow,
      yMode,
      yRatio,
      p,
      yOffsets,
      customHook,
      customHeadline,
      theme,
      remixedFrom,
    ]
  );

  const undoLastChange = useCallback((): string | null => {
    const last = undoStack[undoStack.length - 1];
    if (!last) return null;
    setUndoStack((prev) => prev.slice(0, -1));
    const activeSet = new Set(last.activeIds);
    setTrends((prev) =>
      prev.map((t) => ({ ...t, active: activeSet.has(t.id) }))
    );
    setHeroTrendId(last.heroTrendId);
    setPinnedTrendIds(last.pinnedTrendIds);
    setTimeWindow(last.timeWindow);
    setYMode(last.yMode);
    setYRatio(last.yRatio);
    setP(last.p);
    setYOffsets(last.yOffsets);
    setCustomHook(last.customHook);
    setCustomHeadline(last.customHeadline);
    setTheme(last.theme);
    setRemixedFrom(last.remixedFrom);
    setIsAutoFit(true);
    return last.label;
  }, [undoStack]);

  const removeTrendFromCard = useCallback(
    (id: string) => {
      const currentActive = trends.filter((t) => t.active);
      if (currentActive.length <= 1) return;
      const target = currentActive.find((t) => t.id === id);
      if (!target) return;
      pushUndoSnapshot(`Removed ${target.name}`);
      setHasUserNavigated(true);
      const nextTrends = trends.map((t) =>
        t.id === id ? { ...t, active: false } : t
      );
      setTrends(nextTrends);
      const nextActive = nextTrends.filter((t) => t.active);
      const nextHero =
        effectiveHeroId === id || !nextActive.some((t) => t.id === effectiveHeroId)
          ? nextActive[0]?.id ?? null
          : effectiveHeroId;
      setHeroTrendId(nextHero);
      setCustomHook(null);
      setCustomHeadline(null);
      if (nextActive.length > 0) {
        const fit = autoFit(nextActive, "workspace");
        const hasMixedUnits =
          nextActive.length > 1 &&
          new Set(
            nextActive.map((t) =>
              (t.shortUnit || t.unit || "").trim().toLowerCase().replace(/\s+/g, "")
            )
          ).size > 1;
        setTimeWindow(fit.timeWindow);
        setP(fit.p);
        setYMode(hasMixedUnits ? "relative" : fit.yMode);
        setPinnedTrendIds(fit.pinnedTrendIds);
        setYOffsets(fit.yOffsets);
        setYRatio(1.0);
        setIsAutoFit(true);
      }
    },
    [trends, effectiveHeroId, pushUndoSnapshot]
  );

  const promoteHeroTrend = useCallback(
    (id: string) => {
      const target = trends.find((t) => t.id === id && t.active);
      if (!target || effectiveHeroId === id) return;
      pushUndoSnapshot(`Made ${target.name} main curve`);
      setHasUserNavigated(true);
      setHeroTrendId(id);
      setPinnedTrendIds((prev) => {
        const rest = prev.filter((x) => x !== id);
        return [id, ...rest].slice(0, MAX_PINNED_RAILS);
      });
    },
    [trends, effectiveHeroId, pushUndoSnapshot]
  );

  const applyAiCard = useCallback(
    (opts: {
      newTrends: Array<Trend | RawTrendInput>;
      existingTrends: Trend[];
      replaceActive: boolean;
      suggestedHook?: string;
      suggestedHeadline?: string;
    }): Trend[] => {
      pushUndoSnapshot(
        opts.replaceActive ? "Created new card" : "Added curve to card"
      );
      setHasUserNavigated(true);
      let workingTrends = [...trends];
      const plottedIds = new Set<string>();
      const plottedList: Trend[] = [];

      for (const item of opts.newTrends) {
        const created: Trend =
          "id" in item && typeof item.id === "string"
            ? {
                ...item,
                color: resolveLuminousColor(item.color),
                active: true,
                isCustom: true,
              }
            : sanitizeTrendInput(item, workingTrends);

        if (workingTrends.some((t) => t.id === created.id)) {
          workingTrends = workingTrends.map((t) =>
            t.id === created.id ? { ...created, active: true } : t
          );
        } else {
          workingTrends = [...workingTrends, created];
        }
        plottedIds.add(created.id);
        plottedList.push(created);
      }

      for (const ex of opts.existingTrends) {
        const resolved: Trend = {
          ...ex,
          color: resolveLuminousColor(ex.color),
          active: true,
        };
        if (workingTrends.some((t) => t.id === resolved.id)) {
          workingTrends = workingTrends.map((t) =>
            t.id === resolved.id ? { ...t, active: true } : t
          );
        } else {
          workingTrends = [...workingTrends, resolved];
        }
        plottedIds.add(resolved.id);
        if (!plottedList.some((p) => p.id === resolved.id)) {
          plottedList.push(resolved);
        }
      }

      if (opts.replaceActive && plottedIds.size > 0) {
        workingTrends = workingTrends.map((t) => ({
          ...t,
          active: plottedIds.has(t.id),
        }));
      }

      const primaryHeroId =
        opts.replaceActive && plottedList.length > 0
          ? plottedList[0].id
          : effectiveHeroId && workingTrends.some((t) => t.id === effectiveHeroId && t.active)
            ? effectiveHeroId
            : plottedList[0]?.id ?? null;

      setTrends(workingTrends);
      setHeroTrendId(primaryHeroId);

      const nextActive = workingTrends.filter((t) => t.active);
      if (nextActive.length > 0) {
        const orderedNext = primaryHeroId
          ? [
              ...nextActive.filter((t) => t.id === primaryHeroId),
              ...nextActive.filter((t) => t.id !== primaryHeroId),
            ]
          : nextActive;
        const fit = autoFit(orderedNext, "workspace");
        setTimeWindow(fit.timeWindow);
        setP(fit.p);
        setYMode(fit.yMode);
        setPinnedTrendIds(
          primaryHeroId
            ? [
                primaryHeroId,
                ...fit.pinnedTrendIds.filter((id) => id !== primaryHeroId),
              ].slice(0, MAX_PINNED_RAILS)
            : fit.pinnedTrendIds
        );
        setYOffsets(fit.yOffsets);
        setYRatio(1.0);
        setIsAutoFit(true);
      }

      setCustomHook(opts.suggestedHook?.trim() || null);
      setCustomHeadline(opts.suggestedHeadline?.trim() || null);
      if (opts.replaceActive) {
        setRemixedFrom(undefined);
      }
      return plottedList;
    },
    [trends, effectiveHeroId, pushUndoSnapshot]
  );

  const applyCardPatch = useCallback(
    (patch: CardPatch, summary?: string): Trend[] => {
      pushUndoSnapshot(summary || "Edited card with AI");
      setHasUserNavigated(true);
      let workingTrends = [...trends];
      const addedList: Trend[] = [];
      const newlyActivatedIds = new Set<string>();

      const incomingNew: Array<Trend | RawTrendInput> =
        patch.savedNewTrends && patch.savedNewTrends.length > 0
          ? patch.savedNewTrends
          : patch.addNewTrends ?? [];

      for (const item of incomingNew) {
        const created: Trend =
          "id" in item && typeof item.id === "string"
            ? {
                ...item,
                color: resolveLuminousColor(item.color),
                active: true,
                isCustom: true,
              }
            : sanitizeTrendInput(item, workingTrends);

        if (workingTrends.some((t) => t.id === created.id)) {
          workingTrends = workingTrends.map((t) =>
            t.id === created.id ? { ...created, active: true } : t
          );
        } else {
          workingTrends = [...workingTrends, created];
        }
        newlyActivatedIds.add(created.id);
        addedList.push(created);
      }

      for (const existingId of patch.addExistingTrendIds ?? []) {
        const match = workingTrends.find((t) => t.id === existingId);
        if (match) {
          workingTrends = workingTrends.map((t) =>
            t.id === existingId ? { ...t, active: true } : t
          );
          newlyActivatedIds.add(existingId);
          if (!addedList.some((x) => x.id === existingId)) {
            addedList.push({ ...match, active: true });
          }
        }
      }

      if (patch.replaceAllTrends && newlyActivatedIds.size > 0) {
        workingTrends = workingTrends.map((t) => ({
          ...t,
          active: newlyActivatedIds.has(t.id),
        }));
      }

      if (patch.removeTrendIds && patch.removeTrendIds.length > 0) {
        const removeSet = new Set(patch.removeTrendIds);
        const remainingCount = workingTrends.filter(
          (t) => t.active && !removeSet.has(t.id)
        ).length;
        if (remainingCount > 0) {
          workingTrends = workingTrends.map((t) =>
            removeSet.has(t.id) ? { ...t, active: false } : t
          );
        }
      }

      const nextActive = workingTrends.filter((t) => t.active);
      let nextHero = effectiveHeroId;
      if (patch.heroTrendId && nextActive.some((t) => t.id === patch.heroTrendId)) {
        nextHero = patch.heroTrendId;
      } else if (patch.replaceAllTrends && addedList[0]) {
        nextHero = addedList[0].id;
      } else if (!nextHero || !nextActive.some((t) => t.id === nextHero)) {
        nextHero = addedList[0]?.id ?? nextActive[0]?.id ?? null;
      }

      setTrends(workingTrends);
      setHeroTrendId(nextHero);

      const curvesChanged =
        Boolean(patch.replaceAllTrends) ||
        (patch.removeTrendIds?.length ?? 0) > 0 ||
        (patch.addExistingTrendIds?.length ?? 0) > 0 ||
        incomingNew.length > 0;
      const curvesAdded =
        (patch.addExistingTrendIds?.length ?? 0) > 0 || incomingNew.length > 0;
      const hasMixedUnits =
        nextActive.length > 1 &&
        new Set(
          nextActive.map((t) =>
            (t.shortUnit || t.unit || "").trim().toLowerCase().replace(/\s+/g, "")
          )
        ).size > 1;

      if (nextActive.length > 0 && (patch.autoFit ?? curvesChanged)) {
        const orderedNext = nextHero
          ? [
              ...nextActive.filter((t) => t.id === nextHero),
              ...nextActive.filter((t) => t.id !== nextHero),
            ]
          : nextActive;
        const fit = autoFit(orderedNext, "workspace");
        setTimeWindow(patch.timeWindow ?? fit.timeWindow);
        setP(fit.p);
        // #2: When a visitor adds a curve with a different unit, plot both on a single honest relative change axis (× / ÷)
        setYMode(patch.yMode ?? (curvesAdded && hasMixedUnits ? "relative" : fit.yMode));
        setPinnedTrendIds(
          nextHero
            ? [
                nextHero,
                ...fit.pinnedTrendIds.filter((id) => id !== nextHero),
              ].slice(0, MAX_PINNED_RAILS)
            : fit.pinnedTrendIds
        );
        setYOffsets(fit.yOffsets);
        setYRatio(1.0);
        setIsAutoFit(true);
      } else {
        if (patch.timeWindow) {
          setTimeWindow(patch.timeWindow);
          setIsAutoFit(false);
        }
        if (patch.yMode) {
          setYMode(patch.yMode);
          setIsAutoFit(false);
        }
        if (nextHero && patch.heroTrendId) {
          setPinnedTrendIds((prev) =>
            [nextHero!, ...prev.filter((id) => id !== nextHero)].slice(
              0,
              MAX_PINNED_RAILS
            )
          );
        }
      }

      if (patch.scaleMode) {
        setScaleMode(patch.scaleMode);
      }
      if (patch.theme) setTheme(patch.theme);
      // Guardrail: any card edited by a visitor becomes their own version — never credits Gaspard
      if (
        patch.isVisitorVersion ||
        patch.hook !== undefined ||
        patch.headline !== undefined ||
        curvesChanged ||
        patch.timeWindow ||
        patch.scaleMode ||
        patch.yMode
      ) {
        setShowCredit(false);
        if (!remixedFrom && activeStoryPreset?.id) {
          setRemixedFrom(activeStoryPreset.id);
        }
      }
      if (patch.hook !== undefined) {
        setCustomHook(patch.hook ? patch.hook.trim() : null);
      } else if (curvesChanged && patch.removeTrendIds?.length) {
        setCustomHook(null);
      }
      if (patch.headline !== undefined) {
        setCustomHeadline(patch.headline ? patch.headline.trim() : null);
      } else if (curvesChanged && patch.removeTrendIds?.length) {
        setCustomHeadline(null);
      }
      if (patch.personalHeadline !== undefined) {
        setPersonalHeadline(Boolean(patch.personalHeadline));
      } else if (patch.hook === null || patch.headline === null) {
        setPersonalHeadline(false);
      }
      if (patch.headlineAuthor !== undefined) {
        setHeadlineAuthor(patch.headlineAuthor?.trim() || undefined);
      } else if (patch.hook === null || patch.headline === null) {
        setHeadlineAuthor(undefined);
      }
      if (patch.replaceAllTrends) {
        setRemixedFrom(undefined);
      }

      return addedList;
    },
    [trends, effectiveHeroId, pushUndoSnapshot, remixedFrom, activeStoryPreset]
  );

  const polishCurrentCard = useCallback(() => {
    if (activeTrends.length === 0) return;
    setHasUserNavigated(true);
    const fit = autoFit(activeTrends, "workspace");
    setTimeWindow(fit.timeWindow);
    setP(fit.p);
    setYMode(fit.yMode);
    setPinnedTrendIds(fit.pinnedTrendIds);
    setYOffsets(fit.yOffsets);
    setYRatio(1.0);
    setIsAutoFit(true);
  }, [activeTrends]);

  const applyStoryPreset = useCallback((story: StoryPreset | Story) => {
    setHasUserNavigated(true);
    const targetSet = new Set(story.trendIds);
    setTrends((prev) =>
      prev.map((t) => ({
        ...t,
        active: targetSet.has(t.id),
      }))
    );
    setHeroTrendId(story.accentTrendId ?? story.trendIds[0] ?? null);
    setPinnedTrendIds([...story.pinnedTrendIds]);
    setTimeWindow(story.timeWindow);
    setYMode(story.yMode);
    setYRatio(story.yRatio ?? 1.0);
    setP(story.p);
    setYOffsets({ ...(story.yOffsets ?? {}) });
    setCustomHook(story.presetId ? null : story.hook);
    setCustomHeadline(story.presetId ? null : story.headline);
    setPersonalHeadline(Boolean(story.personalHeadline));
    setHeadlineAuthor(story.headlineAuthor);
    setRemixedFrom(story.remixedFrom);
    setTheme(story.theme ?? "light");
    setScaleMode(story.scaleMode ?? "auto");
    setShowCredit(story.showCredit ?? true);
    setIsAutoFit(true);
  }, []);

  const startRemix = useCallback((sourceId: string) => {
    setHasUserNavigated(true);
    setRemixedFrom(sourceId);
    trackEvent("remix_clicked", { storyId: sourceId });
  }, []);

  const surpriseMe = useCallback(() => {
    const surprisePairs: ReadonlyArray<[string, string]> = [
      ["travel_speed", "farthest_reach"],
      ["stored_information", "global_population"],
      ["weapon_range", "travel_speed"],
      ["global_gdp", "artificial_light"],
      ["livestock_population", "global_energy"],
      ["weapon_power", "farthest_reach"],
      ["stored_information", "global_energy"],
    ];
    const currentKey = activeTrends
      .map((t) => t.id)
      .sort()
      .join("+");
    const candidates = surprisePairs.filter(
      (pair) => [...pair].sort().join("+") !== currentKey
    );
    const chosen =
      candidates[Math.floor(Math.random() * candidates.length)] ??
      surprisePairs[0];
    const chosenSet = new Set<string>(chosen);
    const nextTrends = trends.map((t) => ({
      ...t,
      active: chosenSet.has(t.id),
    }));
    const nextActive = nextTrends.filter((t) => t.active);
    if (nextActive.length === 0) return;

    setHasUserNavigated(true);
    setCustomHook(null);
    setCustomHeadline(null);
    setRemixedFrom(undefined);
    setHeroTrendId(chosen[0]);
    setTrends(nextTrends);

    const fit = autoFit(nextActive, "workspace");
    setTimeWindow(fit.timeWindow);
    setP(fit.p);
    setYMode(fit.yMode);
    setPinnedTrendIds(fit.pinnedTrendIds);
    setYOffsets(fit.yOffsets);
    setYRatio(1.0);
    setIsAutoFit(true);
    trackEvent("surprise_me_clicked", { pair: chosen.join("+") });
  }, [activeTrends, trends]);

  const resetView = useCallback(() => {
    setHasUserNavigated(true);
    setTrends((prev) =>
      prev.map((t) => ({
        ...t,
        active: t.id === "weapon_power" || t.id === "global_population",
      }))
    );
    setYMode("multi");
    setHeroTrendId("weapon_power");
    setPinnedTrendIds(["weapon_power", "global_population"]);
    setYRatio(1.0);
    setP(0.55);
    setTimeWindow("full");
    setYOffsets({});
    setCustomHook(null);
    setCustomHeadline(null);
    setRemixedFrom(undefined);
    setTheme("light");
    setShowCredit(true);
    setIsAutoFit(true);
  }, []);

  // WP14.2: Apply server ranking & Curve of the Week to carousel order (and opener for fresh visits before interaction)
  // Phase 17 Part G: Late-arriving rankings NEVER mutate the current card or already-loaded cards;
  // they apply strictly to the next batch of 8.
  const applyRankingsToSession = useCallback(
    (rankedCards: readonly PublicRankedItem[]) => {
      if (!rankedCards || rankedCards.length === 0) return;
      setFeedState((prev) => applyLateRankingsToFeed(prev, rankedCards));
    },
    []
  );

  const advanceFeedIndex = useCallback((nextIdx: number) => {
    setFeedState((prev) => advanceFeedToIndex(prev, nextIdx));
  }, []);

  const loadApprovedCommunityIntoFeed = useCallback(
    (rows: readonly RawPublicCommunityStory[]) => {
      if (!rows || rows.length === 0) return;
      const validIds = new Set(trends.map((t) => t.id));
      const curatedIds = new Set(STORY_PRESETS.map((s) => s.id));
      const approved = filterApprovedCommunityCards(rows, validIds, curatedIds);
      if (approved.length > 0) {
        setFeedState((prev) => setApprovedCommunityCards(prev, approved));
      }
    },
    [trends]
  );

  const dismissContinueStory = useCallback(() => {
    setContinueStory(null);
  }, []);

  return {
    trends,
    carouselOrder,
    feedCurrentIndex: feedState.currentIndex,
    feedBatchCount: feedState.batchLoadsAfterInitial,
    advanceFeedIndex,
    loadApprovedCommunityIntoFeed,
    continueStory,
    dismissContinueStory,
    applyRankingsToSession,
    activeTrends,
    dbSource,
    dbWarning,
    isAdmin: Boolean(adminToken),
    adminToken,
    isAutoFit,
    applyAutoFit,
    compareWithTrend,
    startRemix,
    surpriseMe,
    remixedFrom,
    yMode,
    setYMode: (m: AxisMode) => {
      setHasUserNavigated(true);
      setIsAutoFit(false);
      setYMode(m);
    },
    pinnedTrendIds: resolvedPinnedIds,
    setPinnedTrendIds: (ids: string[]) => {
      setHasUserNavigated(true);
      setIsAutoFit(false);
      setPinnedTrendIds(ids);
    },
    togglePinScale,
    yRatio,
    setYRatio: (r: number) => {
      setHasUserNavigated(true);
      setIsAutoFit(false);
      setYRatio(r);
    },
    p,
    setP: (val: number) => {
      setHasUserNavigated(true);
      setIsAutoFit(false);
      setP(val);
    },
    timeWindow,
    setTimeWindow: (w: TimeWindowId) => {
      setHasUserNavigated(true);
      setIsAutoFit(false);
      setTimeWindow(w);
    },
    yOffsets,
    setYOffsets: (off: Record<string, number>) => {
      setHasUserNavigated(true);
      setIsAutoFit(false);
      setYOffsets(off);
    },
    shiftTrendOffset,
    customHook,
    setCustomHook: (val: string | null) => {
      setHasUserNavigated(true);
      setCustomHook(val);
    },
    customHeadline,
    setCustomHeadline: (val: string | null) => {
      setHasUserNavigated(true);
      setCustomHeadline(val);
    },
    theme,
    setTheme: (val: StoryTheme) => {
      setHasUserNavigated(true);
      setTheme(val);
    },
    showCredit,
    setShowCredit: (val: boolean) => {
      setHasUserNavigated(true);
      setShowCredit(val);
    },
    timeWindowOption,
    activeStory: activeStoryPreset,
    currentStory,
    applyStoryPreset,
    toggleTrend,
    removeTrendFromCard,
    promoteHeroTrend,
    heroTrendId: effectiveHeroId,
    removeCustomTrend,
    addAiTrend,
    applyAiCard,
    applyCardPatch,
    undoLastChange,
    canUndo: undoStack.length > 0,
    lastUndoLabel: undoStack[undoStack.length - 1]?.label ?? null,
    polishCurrentCard,
    activateExistingTrend,
    resetView,
  };
}
