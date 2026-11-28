export interface SupabaseConfig {
  url: string;
  apiKey: string;
}

export type ComboEventType =
  | "view"
  | "explore"
  | "studio"
  | "share"
  | "link_open";

export const COMBO_EVENT_WEIGHTS: Record<ComboEventType, number> = {
  view: 1,
  explore: 2,
  studio: 3,
  share: 8,
  link_open: 5,
};

export interface ComboStatRow {
  combo_key: string;
  trend_ids: string[];
  time_window: string;
  y_mode: string;
  story_id: string | null;
  view_count: number;
  explore_count: number;
  studio_count: number;
  share_count: number;
  link_open_count: number;
  first_seen_at: string;
  last_seen_at: string;
}

export interface RankedCombo extends ComboStatRow {
  topScore: number;
  trendingScore: number;
  shareRate: number;
}

export function isValidComboEvent(raw: unknown): raw is ComboEventType {
  return (
    raw === "view" ||
    raw === "explore" ||
    raw === "studio" ||
    raw === "share" ||
    raw === "link_open"
  );
}

/**
 * Canonical combination key: sorted dataset ids + time window + axis mode.
 * Example: `global_population+weapon_power|full|multi`
 */
export function buildComboKey(
  trendIds: readonly string[],
  timeWindow: string,
  yMode: string
): string {
  const sorted = [...new Set(trendIds.map((s) => s.trim()).filter(Boolean))].sort();
  const win = (timeWindow || "full").trim().toLowerCase();
  const mode = (yMode || "multi").trim().toLowerCase();
  return `${sorted.join("+")}|${win}|${mode}`;
}

/**
 * Computes interest score:
 * - Top: weighted sum with no decay
 * - Trending: weighted sum with 7-day half-life decay based on last_seen_at
 * - Share rate breaks ties so small high-shareability combinations can rise
 */
export function computeComboScores(
  row: Pick<
    ComboStatRow,
    | "view_count"
    | "explore_count"
    | "studio_count"
    | "share_count"
    | "link_open_count"
    | "last_seen_at"
  >,
  nowMs = Date.now()
): { topScore: number; trendingScore: number; shareRate: number } {
  const rawScore =
    (row.view_count || 0) * COMBO_EVENT_WEIGHTS.view +
    (row.explore_count || 0) * COMBO_EVENT_WEIGHTS.explore +
    (row.studio_count || 0) * COMBO_EVENT_WEIGHTS.studio +
    (row.share_count || 0) * COMBO_EVENT_WEIGHTS.share +
    (row.link_open_count || 0) * COMBO_EVENT_WEIGHTS.link_open;

  const lastMs = Date.parse(row.last_seen_at || "");
  const ageDays = Number.isFinite(lastMs)
    ? Math.max(0, (nowMs - lastMs) / (1000 * 60 * 60 * 24))
    : 0;
  const decay = Math.pow(0.5, ageDays / 7);

  const shareRate =
    (row.share_count || 0) / Math.max(1, row.view_count || 0);

  return {
    topScore: Number(rawScore.toFixed(2)),
    trendingScore: Number((rawScore * decay).toFixed(2)),
    shareRate: Number(shareRate.toFixed(4)),
  };
}

export function rankCombos(
  rows: ComboStatRow[],
  sort: "trending" | "top" | "new" = "trending",
  nowMs = Date.now()
): RankedCombo[] {
  const enriched: RankedCombo[] = rows.map((r) => ({
    ...r,
    ...computeComboScores(r, nowMs),
  }));

  return enriched.sort((a, b) => {
    if (sort === "new") {
      return Date.parse(b.first_seen_at || "") - Date.parse(a.first_seen_at || "");
    }
    const primaryA = sort === "top" ? a.topScore : a.trendingScore;
    const primaryB = sort === "top" ? b.topScore : b.trendingScore;
    if (Math.abs(primaryB - primaryA) > 0.05) return primaryB - primaryA;
    // Tie-breaker: share rate (shares / views)
    return b.shareRate - a.shareRate;
  });
}

// Per-IP per-hour deduplication & rate limiting (in-memory for fast edge/serverless guard)
const ipEventSeen = new Map<string, number>();
const ipHourlyBurst = new Map<string, { count: number; resetAt: number }>();
const memoryCombos = new Map<string, ComboStatRow>();

const ONE_HOUR_MS = 60 * 60 * 1000;
const MAX_COMBO_EVENTS_PER_IP_PER_HOUR = 180;

export function checkComboIpDedupeAndRateLimit(
  ip: string,
  comboKey: string,
  event: ComboEventType,
  nowMs = Date.now()
): { allowed: boolean; deduplicated: boolean } {
  const cleanIp = (ip || "unknown").trim();

  // Periodic cleanup to keep map bounded
  if (ipEventSeen.size > 4000) {
    for (const [k, exp] of ipEventSeen) {
      if (exp <= nowMs) ipEventSeen.delete(k);
    }
  }

  const dedupeKey = `${cleanIp}|${comboKey}|${event}`;
  const seenUntil = ipEventSeen.get(dedupeKey) ?? 0;
  if (seenUntil > nowMs) {
    return { allowed: true, deduplicated: true };
  }

  const burst = ipHourlyBurst.get(cleanIp);
  if (burst && burst.resetAt > nowMs) {
    if (burst.count >= MAX_COMBO_EVENTS_PER_IP_PER_HOUR) {
      return { allowed: false, deduplicated: false };
    }
    burst.count += 1;
  } else {
    ipHourlyBurst.set(cleanIp, { count: 1, resetAt: nowMs + ONE_HOUR_MS });
  }

  ipEventSeen.set(dedupeKey, nowMs + ONE_HOUR_MS);
  return { allowed: true, deduplicated: false };
}

function recordInMemory(params: {
  comboKey: string;
  trendIds: string[];
  timeWindow: string;
  yMode: string;
  event: ComboEventType;
  storyId?: string | null;
}) {
  const nowIso = new Date().toISOString();
  const existing = memoryCombos.get(params.comboKey);
  const row: ComboStatRow = existing
    ? { ...existing, last_seen_at: nowIso }
    : {
        combo_key: params.comboKey,
        trend_ids: params.trendIds,
        time_window: params.timeWindow,
        y_mode: params.yMode,
        story_id: params.storyId ?? null,
        view_count: 0,
        explore_count: 0,
        studio_count: 0,
        share_count: 0,
        link_open_count: 0,
        first_seen_at: nowIso,
        last_seen_at: nowIso,
      };

  if (params.storyId && !row.story_id) row.story_id = params.storyId;
  if (params.event === "view") row.view_count += 1;
  else if (params.event === "explore") row.explore_count += 1;
  else if (params.event === "studio") row.studio_count += 1;
  else if (params.event === "share") row.share_count += 1;
  else if (params.event === "link_open") row.link_open_count += 1;

  memoryCombos.set(params.comboKey, row);
}

export async function recordComboEvent(
  config: SupabaseConfig,
  params: {
    trendIds: string[];
    timeWindow: string;
    yMode: string;
    event: ComboEventType;
    storyId?: string | null;
    ip: string;
  }
): Promise<{ ok: boolean; comboKey: string; deduplicated?: boolean; persisted?: boolean }> {
  const sortedIds = [...new Set(params.trendIds.map((s) => s.trim()).filter(Boolean))].sort();
  if (sortedIds.length === 0) {
    return { ok: false, comboKey: "" };
  }

  const comboKey = buildComboKey(sortedIds, params.timeWindow, params.yMode);
  const guard = checkComboIpDedupeAndRateLimit(params.ip, comboKey, params.event);
  if (!guard.allowed) {
    return { ok: false, comboKey };
  }
  if (guard.deduplicated) {
    return { ok: true, comboKey, deduplicated: true, persisted: false };
  }

  recordInMemory({
    comboKey,
    trendIds: sortedIds,
    timeWindow: params.timeWindow,
    yMode: params.yMode,
    event: params.event,
    storyId: params.storyId,
  });

  if (!config.url.trim() || !config.apiKey.trim()) {
    return { ok: true, comboKey, persisted: false };
  }

  try {
    const base = config.url.replace(/\/+$/, "");
    const res = await fetch(`${base}/rest/v1/rpc/increment_combo_stat`, {
      method: "POST",
      headers: {
        apikey: config.apiKey,
        Authorization: `Bearer ${config.apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        p_combo_key: comboKey,
        p_trend_ids: sortedIds,
        p_time_window: params.timeWindow,
        p_y_mode: params.yMode,
        p_event: params.event,
        p_story_id: params.storyId ?? null,
      }),
    });
    return { ok: true, comboKey, persisted: res.ok };
  } catch {
    return { ok: true, comboKey, persisted: false };
  }
}

export async function listRankedCombos(
  config: SupabaseConfig,
  sort: "trending" | "top" | "new" = "trending",
  limit = 24
): Promise<RankedCombo[]> {
  if (config.url.trim() && config.apiKey.trim()) {
    try {
      const base = config.url.replace(/\/+$/, "");
      const res = await fetch(
        `${base}/rest/v1/combo_stats?select=*&order=last_seen_at.desc&limit=100`,
        {
          headers: {
            apikey: config.apiKey,
            Authorization: `Bearer ${config.apiKey}`,
          },
        }
      );
      if (res.ok) {
        const rows = (await res.json()) as ComboStatRow[];
        if (Array.isArray(rows)) {
          return rankCombos(rows, sort).slice(0, limit);
        }
      }
    } catch {
      // Fall back to in-memory rows gracefully
    }
  }
  return rankCombos(Array.from(memoryCombos.values()), sort).slice(0, limit);
}
