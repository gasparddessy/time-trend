import { useCallback, useEffect, useMemo, useState } from "react";
import {
  BUILTIN_OVERRIDES_KEY,
  cloneBuiltinTrends,
  getTimeWindow,
  MAX_YBP,
  STORAGE_KEY,
} from "../data/builtinTrends";
import type {
  AxisMode,
  MilestonePoint,
  RawTrendInput,
  TimeWindowId,
  Trend,
} from "../types/trend";
import { formatYbpFallback } from "../utils/formatters";
import {
  sanitizeSources,
  sanitizeTrendInput,
  sanitizeTrendUpdate,
} from "../utils/trendSanitizer";

function parseStoredTrends(raw: string | null, forceCustom: boolean): Trend[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];

    const validTrends: Trend[] = [];
    for (const item of parsed) {
      if (
        !item ||
        typeof item !== "object" ||
        !item.id ||
        !item.name ||
        !Array.isArray(item.points)
      ) {
        continue;
      }
      const cleanPoints: MilestonePoint[] = item.points
        .map((pt: Partial<MilestonePoint>) => {
          const ybp = Math.max(
            1,
            Math.min(MAX_YBP, Number(pt?.yearsBeforePresent))
          );
          const value = Number(pt?.value);
          const timeLabel = String(
            pt?.timeLabel || formatYbpFallback(ybp)
          ).trim();
          return {
            yearsBeforePresent: ybp,
            timeLabel,
            era: String(pt?.era || timeLabel || "Historical Era").trim(),
            milestone: String(pt?.milestone || "Milestone").trim(),
            value,
            note: String(pt?.note || "").trim(),
          };
        })
        .filter(
          (pt: MilestonePoint) =>
            Number.isFinite(pt.yearsBeforePresent) &&
            Number.isFinite(pt.value) &&
            pt.value > 0
        )
        .sort(
          (a: MilestonePoint, b: MilestonePoint) =>
            b.yearsBeforePresent - a.yearsBeforePresent
        );

      if (cleanPoints.length < 2) continue;

      validTrends.push({
        id: String(item.id),
        name: String(item.name).trim(),
        unit: String(item.unit || item.shortUnit || "Units").trim(),
        shortUnit: String(item.shortUnit || item.unit || "u")
          .trim()
          .slice(0, 10),
        description: String(item.description || "").trim(),
        color: typeof item.color === "string" ? item.color : "#e11d48",
        marker:
          item.marker === "circle" ||
          item.marker === "diamond" ||
          item.marker === "triangle" ||
          item.marker === "square"
            ? item.marker
            : "circle",
        isCustom: forceCustom ? true : Boolean(item.isCustom),
        active: Boolean(item.active),
        points: cleanPoints,
        sources: sanitizeSources(item.sources),
      });
    }
    return validTrends;
  } catch {
    return [];
  }
}

function loadInitialTrends(): Trend[] {
  const builtins = cloneBuiltinTrends();
  let overrides: Trend[] = [];
  let customs: Trend[] = [];
  try {
    overrides = parseStoredTrends(
      localStorage.getItem(BUILTIN_OVERRIDES_KEY),
      false
    );
    customs = parseStoredTrends(localStorage.getItem(STORAGE_KEY), true);
  } catch {
    // ignore storage errors
  }

  const overrideMap = new Map(overrides.map((t) => [t.id, t]));
  const mergedBuiltins = builtins.map((b) => {
    const edited = overrideMap.get(b.id);
    return edited ? { ...edited, isCustom: false } : b;
  });

  return [...mergedBuiltins, ...customs];
}

function resolveAxisSelections(
  trends: Trend[],
  currentLeft: string | null,
  currentRight: string | null
): { leftTrendId: string | null; rightTrendId: string | null } {
  const active = trends.filter((t) => t.active);
  if (active.length === 0) {
    return { leftTrendId: null, rightTrendId: null };
  }

  const leftTrendId = active.some((t) => t.id === currentLeft)
    ? currentLeft
    : active[0].id;

  if (active.length === 1) {
    return { leftTrendId, rightTrendId: null };
  }

  let rightTrendId = currentRight;
  if (!active.some((t) => t.id === rightTrendId) || rightTrendId === leftTrendId) {
    const other = active.find((t) => t.id !== leftTrendId);
    rightTrendId = other ? other.id : null;
  }

  return { leftTrendId, rightTrendId };
}

export function useTrendsStore() {
  const [trends, setTrends] = useState<Trend[]>(loadInitialTrends);
  const [yMode, setYMode] = useState<AxisMode>("dual");
  const [leftTrendId, setLeftTrendId] = useState<string | null>("weapon_power");
  const [rightTrendId, setRightTrendId] = useState<string | null>(
    "global_population"
  );
  const [yRatio, setYRatio] = useState<number>(1.0);
  const [p, setP] = useState<number>(0.55);
  const [timeWindow, setTimeWindow] = useState<TimeWindowId>("full");

  const activeTrends = useMemo(() => trends.filter((t) => t.active), [trends]);
  const timeWindowOption = useMemo(() => getTimeWindow(timeWindow), [timeWindow]);

  const resolvedAxes = useMemo(
    () => resolveAxisSelections(trends, leftTrendId, rightTrendId),
    [trends, leftTrendId, rightTrendId]
  );

  // Persist custom trends and edited built-ins
  useEffect(() => {
    try {
      const customs = trends.filter((t) => t.isCustom);
      localStorage.setItem(STORAGE_KEY, JSON.stringify(customs));

      const builtinMap = new Map(cloneBuiltinTrends().map((b) => [b.id, b]));
      const editedBuiltins = trends.filter((t) => {
        if (t.isCustom) return false;
        const orig = builtinMap.get(t.id);
        if (!orig) return false;
        return (
          orig.name !== t.name ||
          orig.unit !== t.unit ||
          orig.shortUnit !== t.shortUnit ||
          orig.description !== t.description ||
          JSON.stringify(orig.points) !== JSON.stringify(t.points)
        );
      });
      if (editedBuiltins.length > 0) {
        localStorage.setItem(
          BUILTIN_OVERRIDES_KEY,
          JSON.stringify(editedBuiltins)
        );
      } else {
        localStorage.removeItem(BUILTIN_OVERRIDES_KEY);
      }
    } catch {
      // Ignore storage quota errors gracefully
    }
  }, [trends]);

  const toggleTrend = useCallback((id: string) => {
    setTrends((prev) =>
      prev.map((t) => (t.id === id ? { ...t, active: !t.active } : t))
    );
  }, []);

  const removeCustomTrend = useCallback((id: string) => {
    setTrends((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const addTrend = useCallback(
    (rawTrend: RawTrendInput): Trend => {
      const created = sanitizeTrendInput(rawTrend, trends);
      const nextActiveCount = trends.filter((t) => t.active).length + 1;
      setTrends((prev) => [...prev, created]);
      if (nextActiveCount === 1) {
        setLeftTrendId(created.id);
      } else if (nextActiveCount === 2) {
        setRightTrendId(created.id);
      }
      return created;
    },
    [trends]
  );

  const importTrends = useCallback(
    (rawTrends: RawTrendInput[]): Trend[] => {
      const added: Trend[] = [];
      let working = [...trends];
      for (const raw of rawTrends) {
        const created = sanitizeTrendInput(raw, working);
        added.push(created);
        working = [...working, created];
      }
      if (added.length > 0) {
        setTrends(working);
      }
      return added;
    },
    [trends]
  );

  const updateTrend = useCallback(
    (id: string, updates: RawTrendInput): Trend => {
      const existing = trends.find((t) => t.id === id);
      if (!existing) {
        throw new Error("Trend not found.");
      }
      const updated = sanitizeTrendUpdate(existing, updates);
      setTrends((prev) => prev.map((t) => (t.id === id ? updated : t)));
      return updated;
    },
    [trends]
  );

  const selectLeftAxis = useCallback(
    (newLeftId: string) => {
      if (newLeftId === resolvedAxes.rightTrendId) {
        setRightTrendId(resolvedAxes.leftTrendId);
      }
      setLeftTrendId(newLeftId);
    },
    [resolvedAxes.leftTrendId, resolvedAxes.rightTrendId]
  );

  const selectRightAxis = useCallback(
    (newRightId: string) => {
      if (newRightId === resolvedAxes.leftTrendId) {
        setLeftTrendId(resolvedAxes.rightTrendId);
      }
      setRightTrendId(newRightId);
    },
    [resolvedAxes.leftTrendId, resolvedAxes.rightTrendId]
  );

  const resetDefaults = useCallback(() => {
    try {
      localStorage.removeItem(STORAGE_KEY);
      localStorage.removeItem(BUILTIN_OVERRIDES_KEY);
    } catch {
      // ignore
    }
    setTrends(cloneBuiltinTrends());
    setYMode("dual");
    setLeftTrendId("weapon_power");
    setRightTrendId("global_population");
    setYRatio(1.0);
    setP(0.55);
    setTimeWindow("full");
  }, []);

  return {
    trends,
    activeTrends,
    yMode,
    setYMode,
    leftTrendId: resolvedAxes.leftTrendId,
    rightTrendId: resolvedAxes.rightTrendId,
    selectLeftAxis,
    selectRightAxis,
    yRatio,
    setYRatio,
    p,
    setP,
    timeWindow,
    setTimeWindow,
    timeWindowOption,
    toggleTrend,
    removeCustomTrend,
    addTrend,
    importTrends,
    updateTrend,
    resetDefaults,
  };
}
