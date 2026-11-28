import { useCallback, useEffect, useMemo, useState } from "react";
import {
  cloneBuiltinTrends,
  getTimeWindow,
  resolveLuminousColor,
} from "../data/builtinTrends";
import { findMatchingStory, type StoryPreset } from "../data/stories";
import type { AxisMode, RawTrendInput, TimeWindowId, Trend } from "../types/trend";
import { MAX_PINNED_RAILS } from "../utils/scales";
import { sanitizeTrendInput } from "../utils/trendSanitizer";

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

export function useTrendsStore() {
  const [trends, setTrends] = useState<Trend[]>(cloneBuiltinTrends);
  const [dbSource, setDbSource] = useState<"loading" | "supabase" | "fallback">(
    "loading"
  );
  const [dbWarning, setDbWarning] = useState<string | null>(null);
  const [adminToken] = useState<string>(getStoredAdminToken);

  const [yMode, setYMode] = useState<AxisMode>("multi");
  const [pinnedTrendIds, setPinnedTrendIds] = useState<string[]>([
    "weapon_power",
    "global_population",
  ]);
  const [yRatio, setYRatio] = useState<number>(1.0);
  const [p, setP] = useState<number>(0.55);
  const [timeWindow, setTimeWindow] = useState<TimeWindowId>("full");

  // Hydrate shared trend library from Supabase backend on mount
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
            setTrends(
              data.trends.map((t) => ({
                ...t,
                color: resolveLuminousColor(t.color),
              }))
            );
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

  const activeTrends = useMemo(() => trends.filter((t) => t.active), [trends]);
  const timeWindowOption = useMemo(() => getTimeWindow(timeWindow), [timeWindow]);
  const activeStory = useMemo(
    () => findMatchingStory(activeTrends, timeWindow, yMode),
    [activeTrends, timeWindow, yMode]
  );

  const resolvedPinnedIds = useMemo(
    () => resolvePinnedTrendIds(activeTrends, pinnedTrendIds),
    [activeTrends, pinnedTrendIds]
  );

  const toggleTrend = useCallback((id: string) => {
    setTrends((prev) =>
      prev.map((t) => (t.id === id ? { ...t, active: !t.active } : t))
    );
  }, []);

  const togglePinScale = useCallback(
    (id: string) => {
      setPinnedTrendIds((prev) => {
        const current = resolvePinnedTrendIds(activeTrends, prev);
        if (current.includes(id)) {
          // Always keep at least 1 pinned rail when trends are active
          if (current.length <= 1) return current;
          return current.filter((x) => x !== id);
        }
        if (current.length < MAX_PINNED_RAILS) {
          return [...current, id];
        }
        // Replace the last slot so pinning a new scale is always 1-click
        return [...current.slice(0, MAX_PINNED_RAILS - 1), id];
      });
    },
    [activeTrends]
  );

  const removeCustomTrend = useCallback(
    (id: string) => {
      if (!adminToken) return;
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

      // Auto-pin the newly researched trend if fewer than 3 scales are pinned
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
    setTrends((prev) => {
      if (prev.some((t) => t.id === existing.id)) {
        return prev.map((t) =>
          t.id === existing.id ? { ...t, active: true } : t
        );
      }
      return [...prev, { ...existing, active: true }];
    });
    setPinnedTrendIds((prev) => {
      if (prev.includes(existing.id)) return prev;
      if (prev.length < MAX_PINNED_RAILS) return [...prev, existing.id];
      return prev;
    });
    return { ...existing, active: true };
  }, []);

  const applyStoryPreset = useCallback((story: StoryPreset) => {
    const targetSet = new Set(story.trendIds);
    setTrends((prev) =>
      prev.map((t) => ({
        ...t,
        active: targetSet.has(t.id),
      }))
    );
    setPinnedTrendIds([...story.pinnedTrendIds]);
    setTimeWindow(story.timeWindow);
    setYMode(story.yMode);
    setYRatio(1.0);
    setP(story.p);
  }, []);

  const resetView = useCallback(() => {
    setTrends((prev) =>
      prev.map((t) => ({
        ...t,
        active: t.id === "weapon_power" || t.id === "global_population",
      }))
    );
    setYMode("multi");
    setPinnedTrendIds(["weapon_power", "global_population"]);
    setYRatio(1.0);
    setP(0.55);
    setTimeWindow("full");
  }, []);

  return {
    trends,
    activeTrends,
    dbSource,
    dbWarning,
    isAdmin: Boolean(adminToken),
    yMode,
    setYMode,
    pinnedTrendIds: resolvedPinnedIds,
    togglePinScale,
    yRatio,
    setYRatio,
    p,
    setP,
    timeWindow,
    setTimeWindow,
    timeWindowOption,
    activeStory,
    applyStoryPreset,
    toggleTrend,
    removeCustomTrend,
    addAiTrend,
    activateExistingTrend,
    resetView,
  };
}
