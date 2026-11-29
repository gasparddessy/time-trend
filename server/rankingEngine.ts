import type { SupabaseConfig } from "./comboStats.js";

export type CardMetricEventType =
  | "impression"
  | "view_5s"
  | "dwell_seconds"
  | "explore"
  | "edit"
  | "polish"
  | "studio"
  | "share_link"
  | "share_image"
  | "save_image"
  | "video"
  | "remix"
  | "link_open"
  | "game_played";

export const VALID_CARD_METRIC_EVENTS: ReadonlySet<CardMetricEventType> = new Set([
  "impression",
  "view_5s",
  "dwell_seconds",
  "explore",
  "edit",
  "polish",
  "studio",
  "share_link",
  "share_image",
  "save_image",
  "video",
  "remix",
  "link_open",
  "game_played",
]);

export function isValidCardMetricEvent(raw: unknown): raw is CardMetricEventType {
  return typeof raw === "string" && VALID_CARD_METRIC_EVENTS.has(raw as CardMetricEventType);
}

export interface DailyMetricRow {
  entityId: string;
  day: string; // YYYY-MM-DD (UTC)
  impression: number;
  view_5s: number;
  dwell_seconds: number;
  explore: number;
  edit: number;
  polish: number;
  studio: number;
  share_link: number;
  share_image: number;
  save_image: number;
  video: number;
  remix: number;
  link_open: number;
  game_played: number;
}

export interface EditorialControl {
  entityId: string;
  editorialRank: number; // 1 = highest editorial priority
  pinned: boolean;
  hidden: boolean;
  isNewcomer?: boolean;
}

export interface TakeLikeSignal {
  cardKey: string;
  takeId?: string;
  actorKey: string;
  createdAt: string; // ISO timestamp or YYYY-MM-DD
}

export interface AdminHeadlineMetrics14d {
  takesPer100Visitors: number;
  votesPer100Visitors: number;
  sharesPer100Visitors: number;
  takes14d: number;
  votes14d: number;
  shares14d: number;
  visitors14d: number;
}

export interface RankedEntitySummary {
  id: string;
  rank: number;
  editorialRank: number;
  pinned: boolean;
  hidden: boolean;
  isNewcomerSlot: boolean;
  impressions14d: number;
  view5s14d: number;
  avgDwellSeconds: number;
  shares14d: number;
  shareRate: number;
  linkOpens14d: number;
  linkOpensPerShare: number;
  remixes14d: number;
  takeLikes14d: number;
  popularityScore: number;
  finalScore: number;
  /** 7-day daily engagement sparkline (oldest -> newest) */
  sparkline: number[];
}

export interface PublicRankedEntitySummary {
  id: string;
  rank: number;
  pinned: boolean;
  isNewcomerSlot: boolean;
}

/**
 * WP4e: Public rankings only expose ordering metadata — never private traffic,
 * dwell, share-rate, or sparkline metrics.
 */
export function toPublicRankingSummary(
  item: RankedEntitySummary
): PublicRankedEntitySummary {
  return {
    id: item.id,
    rank: item.rank,
    pinned: item.pinned,
    isNewcomerSlot: item.isNewcomerSlot,
  };
}

const VIRTUAL_IMPRESSIONS = 50;
const BLEND_K = 200;
const HALF_LIFE_DAYS = 7;
const MAX_DWELL_PER_VIEW_S = 120;
/** WP16.3: Cap decayed deduped take likes per card so take likes boost ranking without drowning out views/shares. */
export const MAX_TAKE_LIKES_PER_CARD = 40;
const TAKE_LIKE_WEIGHT = 6;

function utcDayString(nowMs = Date.now()): string {
  return new Date(nowMs).toISOString().slice(0, 10);
}

function daysAgo(dayStr: string, nowMs: number): number {
  const dayMs = Date.parse(`${dayStr}T00:00:00Z`);
  if (!Number.isFinite(dayMs)) return 0;
  return Math.max(0, (nowMs - dayMs) / (1000 * 60 * 60 * 24));
}

function rowWeightedEngagement(r: DailyMetricRow): number {
  const shares =
    (r.share_link || 0) +
    (r.share_image || 0) +
    (r.save_image || 0) +
    (r.video || 0);
  return (
    1 * (r.view_5s || 0) +
    2 * (r.explore || 0) +
    3 * (r.studio || 0) +
    3 * (r.remix || 0) +
    8 * shares +
    5 * (r.link_open || 0) +
    (r.dwell_seconds || 0) / 60
  );
}

/**
 * Pure Phase 10 Part A popularity + editorial ranking engine.
 * - 14-day window with 7-day half-life decay
 * - Smoothed engagement per impression with 50 virtual impressions toward site average
 * - Final score = w * popularity + (1 - w) * editorial, where w = impressions / (impressions + 200)
 * - Pinned items come first; hidden items excluded when includeHidden = false
 * - 1 slot in every 5 (indices 4, 9, 14...) reserved for a recent/under-shown approved newcomer
 */
export function computeEntityRankings(params: {
  entities: EditorialControl[];
  dailyRows: DailyMetricRow[];
  takeLikeSignals?: TakeLikeSignal[];
  nowMs?: number;
  includeHidden?: boolean;
}): RankedEntitySummary[] {
  const {
    entities,
    dailyRows,
    takeLikeSignals = [],
    nowMs = Date.now(),
    includeHidden = false,
  } = params;
  const visibleEntities = includeHidden
    ? entities
    : entities.filter((e) => !e.hidden);

  if (visibleEntities.length === 0) return [];

  // WP16.3: Deduplicate take likes per (cardKey, takeId, actorKey) & decay over 14-day window (7d half-life), capped per card
  const takeLikesByCard = new Map<string, { raw14d: number; decayedCapped: number }>();
  if (takeLikeSignals.length > 0) {
    const seenActorKeys = new Set<string>();
    const rawDecayed = new Map<string, { raw14d: number; decayed: number }>();
    for (const sig of takeLikeSignals) {
      if (!sig.cardKey || !sig.actorKey) continue;
      const dedupeKey = `${sig.cardKey}:${sig.takeId || "any"}:${sig.actorKey}`;
      if (seenActorKeys.has(dedupeKey)) continue;
      seenActorKeys.add(dedupeKey);
      const ts = Date.parse(sig.createdAt);
      const ageDays = Number.isFinite(ts)
        ? Math.max(0, (nowMs - ts) / (1000 * 60 * 60 * 24))
        : daysAgo(sig.createdAt.slice(0, 10), nowMs);
      if (ageDays > 14.5) continue;
      const decay = Math.pow(0.5, ageDays / HALF_LIFE_DAYS);
      const prev = rawDecayed.get(sig.cardKey) ?? { raw14d: 0, decayed: 0 };
      prev.raw14d += 1;
      prev.decayed += decay;
      rawDecayed.set(sig.cardKey, prev);
    }
    for (const [cardKey, agg] of rawDecayed.entries()) {
      takeLikesByCard.set(cardKey, {
        raw14d: agg.raw14d,
        decayedCapped: Math.min(MAX_TAKE_LIKES_PER_CARD, agg.decayed),
      });
    }
  }

  // Build 7-day bucket labels for sparkline
  const sparkDays: string[] = [];
  for (let d = 6; d >= 0; d--) {
    sparkDays.push(utcDayString(nowMs - d * 24 * 60 * 60 * 1000));
  }

  // Group 14-day rows per entity
  const rowsByEntity = new Map<string, DailyMetricRow[]>();
  for (const r of dailyRows) {
    const age = daysAgo(r.day, nowMs);
    if (age > 14.5) continue;
    const list = rowsByEntity.get(r.entityId) ?? [];
    list.push(r);
    rowsByEntity.set(r.entityId, list);
  }

  // Aggregate decayed impressions & engagement across site to compute site average
  let siteDecayedImp = 0;
  let siteDecayedEng = 0;

  interface RawAgg {
    entity: EditorialControl;
    decayedImp: number;
    decayedEng: number;
    impressions14d: number;
    view5s14d: number;
    dwell14d: number;
    shares14d: number;
    linkOpens14d: number;
    remixes14d: number;
    takeLikes14d: number;
    sparkline: number[];
  }

  const aggs: RawAgg[] = visibleEntities.map((entity) => {
    const rows = rowsByEntity.get(entity.entityId) ?? [];
    let decayedImp = 0;
    let decayedEng = 0;
    let impressions14d = 0;
    let view5s14d = 0;
    let dwell14d = 0;
    let shares14d = 0;
    let linkOpens14d = 0;
    let remixes14d = 0;
    const sparkMap = new Map<string, number>();

    for (const r of rows) {
      const age = daysAgo(r.day, nowMs);
      const decay = Math.pow(0.5, age / HALF_LIFE_DAYS);
      const eng = rowWeightedEngagement(r);
      const imp = r.impression || 0;
      const sh =
        (r.share_link || 0) +
        (r.share_image || 0) +
        (r.save_image || 0) +
        (r.video || 0);

      decayedImp += imp * decay;
      decayedEng += eng * decay;
      impressions14d += imp;
      view5s14d += r.view_5s || 0;
      dwell14d += r.dwell_seconds || 0;
      shares14d += sh;
      linkOpens14d += r.link_open || 0;
      remixes14d += r.remix || 0;
      sparkMap.set(r.day, (sparkMap.get(r.day) ?? 0) + Math.round(eng));
    }

    const likeAgg = takeLikesByCard.get(entity.entityId);
    const takeLikes14d = likeAgg?.raw14d ?? 0;
    if (likeAgg && likeAgg.decayedCapped > 0) {
      decayedEng += likeAgg.decayedCapped * TAKE_LIKE_WEIGHT;
    }

    siteDecayedImp += decayedImp;
    siteDecayedEng += decayedEng;

    return {
      entity,
      decayedImp,
      decayedEng,
      impressions14d,
      view5s14d,
      dwell14d,
      shares14d,
      linkOpens14d,
      remixes14d,
      takeLikes14d,
      sparkline: sparkDays.map((d) => sparkMap.get(d) ?? 0),
    };
  });

  const siteAvgEngPerImp =
    siteDecayedImp > 0 ? siteDecayedEng / siteDecayedImp : 0.2;

  // Compute smoothed popularity per entity & normalize to 0..1 for clean blending with editorial rank
  const smoothedPops = aggs.map(
    (a) =>
      (a.decayedEng + VIRTUAL_IMPRESSIONS * siteAvgEngPerImp) /
      (a.decayedImp + VIRTUAL_IMPRESSIONS)
  );
  const maxPop = Math.max(0.001, ...smoothedPops);

  const maxEdRank = Math.max(
    1,
    ...visibleEntities.map((e) => Math.max(1, e.editorialRank))
  );

  const scored: RankedEntitySummary[] = aggs.map((a, idx) => {
    const rawPop = smoothedPops[idx];
    const normPop = rawPop / maxPop; // 0..1
    // Editorial score in 0..1 (rank 1 => 1.0, higher rank number => lower score)
    const normEditorial =
      maxEdRank === 1
        ? 1
        : 1 - (Math.max(1, a.entity.editorialRank) - 1) / Math.max(1, maxEdRank);
    const w = a.impressions14d / (a.impressions14d + BLEND_K);
    const finalScore = w * normPop + (1 - w) * normEditorial;

    return {
      id: a.entity.entityId,
      rank: 0,
      editorialRank: a.entity.editorialRank,
      pinned: a.entity.pinned,
      hidden: a.entity.hidden,
      isNewcomerSlot: false,
      impressions14d: a.impressions14d,
      view5s14d: a.view5s14d,
      avgDwellSeconds:
        a.impressions14d > 0
          ? Number((a.dwell14d / a.impressions14d).toFixed(1))
          : 0,
      shares14d: a.shares14d,
      shareRate:
        a.impressions14d > 0
          ? Number((a.shares14d / a.impressions14d).toFixed(4))
          : 0,
      linkOpens14d: a.linkOpens14d,
      linkOpensPerShare:
        a.shares14d > 0
          ? Number((a.linkOpens14d / a.shares14d).toFixed(2))
          : 0,
      remixes14d: a.remixes14d,
      takeLikes14d: a.takeLikes14d,
      popularityScore: Number(rawPop.toFixed(4)),
      finalScore: Number(finalScore.toFixed(5)),
      sparkline: a.sparkline,
    };
  });

  // Separate pinned (always first, ordered by editorialRank) and regular ranked items
  const pinnedItems = scored
    .filter((s) => s.pinned)
    .sort((a, b) => a.editorialRank - b.editorialRank || b.finalScore - a.finalScore);

  const regularItems = scored
    .filter((s) => !s.pinned)
    .sort((a, b) => {
      if (Math.abs(b.finalScore - a.finalScore) > 1e-6) {
        return b.finalScore - a.finalScore;
      }
      return a.editorialRank - b.editorialRank;
    });

  // Room for newcomers: 1 slot in every 5 (indices 4, 9, 14...) goes to an under-shown (<50 imp) or flagged newcomer
  const combined = [...pinnedItems, ...regularItems];
  const entityMap = new Map(visibleEntities.map((e) => [e.entityId, e]));
  const newcomerPool = regularItems.filter(
    (item) =>
      item.impressions14d < 50 || Boolean(entityMap.get(item.id)?.isNewcomer)
  );

  // Only interleave newcomer slots when there is meaningful traffic so zero-traffic follows editorial order exactly
  const hasRealTraffic = siteDecayedImp >= 50;
  const finalList: RankedEntitySummary[] = [];
  if (!hasRealTraffic || newcomerPool.length === 0 || combined.length < 5) {
    finalList.push(...combined);
  } else {
    const used = new Set<string>();
    const mainQueue = [...combined];
    const newQueue = [...newcomerPool].reverse(); // under-shown items from further down

    while (finalList.length < combined.length) {
      const slotIdx = finalList.length;
      const isNewcomerPosition = (slotIdx + 1) % 5 === 0;
      if (isNewcomerPosition) {
        const pick = newQueue.find((n) => !used.has(n.id));
        if (pick) {
          used.add(pick.id);
          finalList.push({ ...pick, isNewcomerSlot: true });
          continue;
        }
      }
      const nextMain = mainQueue.find((m) => !used.has(m.id));
      if (!nextMain) break;
      used.add(nextMain.id);
      finalList.push(nextMain);
    }
  }

  return finalList.map((item, idx) => ({ ...item, rank: idx + 1 }));
}

// In-memory store + IP rate limit guard (works smoothly before or after Supabase migration)
const memoryCardDaily = new Map<string, DailyMetricRow>();
const memoryDatasetDaily = new Map<string, DailyMetricRow>();
const memoryEditorial = new Map<string, EditorialControl>();
const ipBurstMap = new Map<string, { count: number; resetAt: number }>();

function makeEmptyDaily(entityId: string, day: string): DailyMetricRow {
  return {
    entityId,
    day,
    impression: 0,
    view_5s: 0,
    dwell_seconds: 0,
    explore: 0,
    edit: 0,
    polish: 0,
    studio: 0,
    share_link: 0,
    share_image: 0,
    save_image: 0,
    video: 0,
    remix: 0,
    link_open: 0,
    game_played: 0,
  };
}

function incrementDailyMap(
  map: Map<string, DailyMetricRow>,
  entityId: string,
  day: string,
  event: CardMetricEventType,
  dwellSeconds: number
) {
  const key = `${entityId}|${day}`;
  const row = map.get(key) ?? makeEmptyDaily(entityId, day);
  if (event === "dwell_seconds") {
    row.dwell_seconds += Math.max(0, Math.min(MAX_DWELL_PER_VIEW_S, Math.round(dwellSeconds)));
  } else {
    row[event] += 1;
  }
  map.set(key, row);
}

export async function recordCardMetric(params: {
  supabase: SupabaseConfig;
  ip: string;
  cardKey: string;
  trendIds: string[];
  event: CardMetricEventType;
  dwellSeconds?: number;
}): Promise<{ ok: boolean; rateLimited?: boolean }> {
  const { supabase, ip, cardKey, trendIds, event, dwellSeconds = 0 } = params;
  const now = Date.now();
  const cleanIp = (ip || "unknown").trim();
  const burst = ipBurstMap.get(cleanIp);
  if (burst && burst.resetAt > now) {
    if (burst.count >= 360) {
      return { ok: false, rateLimited: true };
    }
    burst.count += 1;
  } else {
    ipBurstMap.set(cleanIp, { count: 1, resetAt: now + 60 * 60 * 1000 });
  }

  const cleanCard = cardKey.trim().slice(0, 140);
  if (!cleanCard) return { ok: false };
  const cleanTrends = [...new Set(trendIds.map((t) => t.trim()).filter(Boolean))].slice(0, 6);
  const clampedDwell = Math.max(0, Math.min(MAX_DWELL_PER_VIEW_S, Math.round(dwellSeconds)));

  // Always update in-memory mirror for instant local/dev responsiveness
  const day = utcDayString(now);
  incrementDailyMap(memoryCardDaily, cleanCard, day, event, clampedDwell);
  for (const ds of cleanTrends) {
    incrementDailyMap(memoryDatasetDaily, ds, day, event, clampedDwell);
  }

  if (supabase.url && supabase.apiKey) {
    try {
      await fetch(`${supabase.url.replace(/\/+$/, "")}/rest/v1/rpc/record_card_metric`, {
        method: "POST",
        headers: {
          apikey: supabase.apiKey,
          Authorization: `Bearer ${supabase.apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          p_card_key: cleanCard,
          p_trend_ids: cleanTrends,
          p_event: event,
          p_dwell_seconds: clampedDwell,
        }),
      });
    } catch {
      // Graceful fallback if table/RPC not migrated yet
    }
  }

  return { ok: true };
}

export async function fetchDailyMetricRows(
  supabase: SupabaseConfig,
  type: "card" | "dataset"
): Promise<DailyMetricRow[]> {
  const memRows = Array.from(
    (type === "card" ? memoryCardDaily : memoryDatasetDaily).values()
  );

  if (!supabase.url || !supabase.apiKey) {
    return memRows;
  }

  const sinceDay = utcDayString(Date.now() - 14 * 24 * 60 * 60 * 1000);
  const table = type === "card" ? "card_stats_daily" : "dataset_stats_daily";
  const idCol = type === "card" ? "card_key" : "dataset_id";

  try {
    const res = await fetch(
      `${supabase.url.replace(/\/+$/, "")}/rest/v1/${table}?day=gte.${sinceDay}&select=*&limit=2000`,
      {
        headers: {
          apikey: supabase.apiKey,
          Authorization: `Bearer ${supabase.apiKey}`,
        },
      }
    );
    if (!res.ok) return memRows;
    const raw = (await res.json()) as Array<Record<string, unknown>>;
    if (!Array.isArray(raw)) return memRows;
    return raw.map((r) => ({
      entityId: String(r[idCol] ?? ""),
      day: String(r.day ?? ""),
      impression: Number(r.impression ?? 0),
      view_5s: Number(r.view_5s ?? 0),
      dwell_seconds: Number(r.dwell_seconds ?? 0),
      explore: Number(r.explore ?? 0),
      edit: Number(r.edit ?? 0),
      polish: Number(r.polish ?? 0),
      studio: Number(r.studio ?? 0),
      share_link: Number(r.share_link ?? 0),
      share_image: Number(r.share_image ?? 0),
      save_image: Number(r.save_image ?? 0),
      video: Number(r.video ?? 0),
      remix: Number(r.remix ?? 0),
      link_open: Number(r.link_open ?? 0),
      game_played: Number(r.game_played ?? 0),
    }));
  } catch {
    return memRows;
  }
}

export async function fetchEditorialOverrides(
  supabase: SupabaseConfig,
  type: "card" | "dataset"
): Promise<Map<string, EditorialControl>> {
  const result = new Map<string, EditorialControl>();
  for (const [key, val] of memoryEditorial) {
    if (key.startsWith(`${type}:`)) {
      result.set(val.entityId, val);
    }
  }

  if (!supabase.url || !supabase.apiKey) return result;
  try {
    const res = await fetch(
      `${supabase.url.replace(/\/+$/, "")}/rest/v1/editorial_controls?entity_type=eq.${type}&select=*`,
      {
        headers: {
          apikey: supabase.apiKey,
          Authorization: `Bearer ${supabase.apiKey}`,
        },
      }
    );
    if (!res.ok) return result;
    const rows = (await res.json()) as Array<Record<string, unknown>>;
    if (Array.isArray(rows)) {
      for (const r of rows) {
        const entityId = String(r.entity_id ?? "");
        if (!entityId) continue;
        result.set(entityId, {
          entityId,
          editorialRank: Number(r.editorial_rank ?? 100),
          pinned: Boolean(r.pinned),
          hidden: Boolean(r.hidden),
        });
      }
    }
  } catch {
    // Graceful fallback if table not migrated yet
  }
  return result;
}

export async function saveEditorialControl(
  supabase: SupabaseConfig,
  type: "card" | "dataset",
  control: EditorialControl
): Promise<{ ok: boolean }> {
  memoryEditorial.set(`${type}:${control.entityId}`, control);

  if (supabase.url && supabase.apiKey) {
    try {
      await fetch(
        `${supabase.url.replace(/\/+$/, "")}/rest/v1/editorial_controls?on_conflict=entity_type,entity_id`,
        {
          method: "POST",
          headers: {
            apikey: supabase.apiKey,
            Authorization: `Bearer ${supabase.apiKey}`,
            "Content-Type": "application/json",
            Prefer: "resolution=merge-duplicates",
          },
          body: JSON.stringify({
            entity_type: type,
            entity_id: control.entityId,
            editorial_rank: control.editorialRank,
            pinned: control.pinned,
            hidden: control.hidden,
            updated_at: new Date().toISOString(),
          }),
        }
      );
    } catch {
      // Graceful fallback
    }
  }
  return { ok: true };
}

/**
 * WP16.3: Pure helper computing the 3 Admin 14-day headline metrics per 100 visitors.
 */
export function computeAdminHeadlineMetrics(params: {
  visitors14d: number;
  takes14d: number;
  votes14d: number;
  shares14d: number;
}): AdminHeadlineMetrics14d {
  const denom = Math.max(0, params.visitors14d);
  const per100 = (n: number) =>
    denom > 0 ? Number(((Math.max(0, n) / denom) * 100).toFixed(1)) : 0;
  return {
    takesPer100Visitors: per100(params.takes14d),
    votesPer100Visitors: per100(params.votes14d),
    sharesPer100Visitors: per100(params.shares14d),
    takes14d: Math.max(0, params.takes14d),
    votes14d: Math.max(0, params.votes14d),
    shares14d: Math.max(0, params.shares14d),
    visitors14d: denom,
  };
}

/**
 * WP16.3: Fetches 14-day deduplicated per-actor take likes from Supabase (`take_likes` + `takes`)
 * so liked takes feed into card ranking cleanly.
 */
export async function fetchCardTakeLikeSignals(
  supabase: SupabaseConfig,
  nowMs = Date.now()
): Promise<TakeLikeSignal[]> {
  if (!supabase.url || !supabase.apiKey) return [];
  const cutoffIso = new Date(nowMs - 14 * 24 * 60 * 60 * 1000).toISOString();
  const baseUrl = supabase.url.replace(/\/+$/, "");
  const headers = {
    apikey: supabase.apiKey,
    Authorization: `Bearer ${supabase.apiKey}`,
  };
  try {
    const [likesRes, takesRes] = await Promise.all([
      fetch(
        `${baseUrl}/rest/v1/take_likes?created_at=gte.${encodeURIComponent(cutoffIso)}&select=take_id,actor_key,created_at&limit=5000`,
        { headers }
      ),
      fetch(
        `${baseUrl}/rest/v1/takes?status=eq.published&select=id,card_key&limit=2000`,
        { headers }
      ),
    ]);
    if (!likesRes.ok || !takesRes.ok) return [];
    const likeRows = (await likesRes.json()) as Array<Record<string, unknown>>;
    const takeRows = (await takesRes.json()) as Array<Record<string, unknown>>;
    const cardByTakeId = new Map<string, string>();
    for (const t of takeRows) {
      if (t.id && t.card_key) cardByTakeId.set(String(t.id), String(t.card_key));
    }
    const signals: TakeLikeSignal[] = [];
    for (const r of likeRows) {
      const takeId = String(r.take_id ?? "");
      const cardKey = cardByTakeId.get(takeId);
      if (!cardKey) continue;
      signals.push({
        cardKey,
        takeId,
        actorKey: String(r.actor_key ?? ""),
        createdAt: String(r.created_at ?? new Date(nowMs).toISOString()),
      });
    }
    return signals;
  } catch {
    return [];
  }
}

/**
 * WP16.3: Fetches 14-day Admin headline metrics (takes, votes, and shares per 100 visitors).
 */
export async function fetchAdmin14dHeadlineMetrics(
  supabase: SupabaseConfig,
  rankings: RankedEntitySummary[],
  nowMs = Date.now()
): Promise<AdminHeadlineMetrics14d> {
  const visitors14d = rankings.reduce((sum, r) => sum + r.impressions14d, 0);
  const shares14d = rankings.reduce((sum, r) => sum + r.shares14d, 0);
  let takes14d = 0;
  let votes14d = 0;

  if (supabase.url && supabase.apiKey) {
    const cutoffIso = new Date(nowMs - 14 * 24 * 60 * 60 * 1000).toISOString();
    const baseUrl = supabase.url.replace(/\/+$/, "");
    const headers = {
      apikey: supabase.apiKey,
      Authorization: `Bearer ${supabase.apiKey}`,
    };
    try {
      const [takesRes, votesRes] = await Promise.all([
        fetch(
          `${baseUrl}/rest/v1/takes?created_at=gte.${encodeURIComponent(cutoffIso)}&status=eq.published&select=id&limit=5000`,
          { headers }
        ),
        fetch(
          `${baseUrl}/rest/v1/card_votes?created_at=gte.${encodeURIComponent(cutoffIso)}&select=card_key&limit=10000`,
          { headers }
        ),
      ]);
      if (takesRes.ok) {
        const rows = (await takesRes.json()) as unknown[];
        if (Array.isArray(rows)) takes14d = rows.length;
      }
      if (votesRes.ok) {
        const rows = (await votesRes.json()) as unknown[];
        if (Array.isArray(rows)) votes14d = rows.length;
      }
    } catch {
      // Graceful zero fallback
    }
  }

  return computeAdminHeadlineMetrics({
    visitors14d,
    takes14d,
    votes14d,
    shares14d,
  });
}
