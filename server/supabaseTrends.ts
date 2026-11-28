import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { cloneBuiltinTrends } from "../src/data/builtinTrends.js";
import type {
  MarkerShape,
  MilestonePoint,
  RawTrendInput,
  SourceCitation,
  Trend,
  TrendStatus,
} from "../src/types/trend";
import {
  findSimilarTrend,
  sanitizePoints,
  sanitizeSources,
  sanitizeTrendInput,
} from "../src/utils/trendSanitizer.js";

export interface SupabaseServerConfig {
  url: string;
  apiKey: string;
}

interface TrendDbRow {
  id: string;
  name: string;
  unit: string;
  short_unit: string;
  description: string;
  color: string;
  marker: string;
  is_custom: boolean;
  default_active: boolean;
  status?: string;
  points: unknown;
  sources: unknown;
  created_at?: string;
}

function getClient(config: SupabaseServerConfig): SupabaseClient | null {
  const url = config.url.trim();
  const key = config.apiKey.trim();
  if (!url || !key) return null;
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

function parseTrendStatus(raw: unknown): TrendStatus {
  if (raw === "pending" || raw === "rejected" || raw === "approved") {
    return raw;
  }
  return "approved";
}

function rowToTrend(row: TrendDbRow): Trend | null {
  if (!row || !row.id || !row.name || !Array.isArray(row.points)) return null;
  try {
    const cleanPoints: MilestonePoint[] = sanitizePoints(row.points);
    const marker: MarkerShape =
      row.marker === "circle" ||
      row.marker === "diamond" ||
      row.marker === "triangle" ||
      row.marker === "square"
        ? row.marker
        : "circle";
    return {
      id: row.id,
      name: row.name,
      unit: row.unit,
      shortUnit: row.short_unit,
      description: row.description ?? "",
      color: row.color || "#2563eb",
      marker,
      isCustom: Boolean(row.is_custom),
      active: Boolean(row.default_active),
      status: parseTrendStatus(row.status),
      points: cleanPoints,
      sources: sanitizeSources(row.sources),
    };
  } catch {
    return null;
  }
}

function trendToRow(trend: Trend, status: TrendStatus = "approved"): TrendDbRow {
  return {
    id: trend.id,
    name: trend.name,
    unit: trend.unit,
    short_unit: trend.shortUnit,
    description: trend.description,
    color: trend.color,
    marker: trend.marker,
    is_custom: trend.isCustom,
    default_active: trend.active,
    status,
    points: trend.points,
    sources: (trend.sources as SourceCitation[] | undefined) ?? null,
  };
}

export function isSupabaseConfigured(config: SupabaseServerConfig): boolean {
  return Boolean(config.url.trim() && config.apiKey.trim());
}

export interface ListTrendsResult {
  trends: Trend[];
  source: "supabase" | "fallback";
  warning?: string;
}

export async function listTrendsFromDb(
  config: SupabaseServerConfig,
  options: { status?: TrendStatus | "all" } = {}
): Promise<ListTrendsResult> {
  const statusFilter = options.status ?? "approved";
  const client = getClient(config);
  if (!client) {
    return {
      trends: statusFilter === "pending" || statusFilter === "rejected" ? [] : cloneBuiltinTrends(),
      source: "fallback",
      warning: "Supabase is not configured; using built-in datasets.",
    };
  }

  let query = client
    .from("trends")
    .select("*")
    .order("is_custom", { ascending: true })
    .order("created_at", { ascending: true });

  if (statusFilter !== "all") {
    query = query.eq("status", statusFilter);
  }

  const { data, error } = await query;

  if (error) {
    return {
      trends: statusFilter === "approved" || statusFilter === "all" ? cloneBuiltinTrends() : [],
      source: "fallback",
      warning: error.message,
    };
  }

  let rows = (data ?? []) as TrendDbRow[];

  // Auto-seed any missing curated built-in datasets into Supabase without touching custom rows
  if (statusFilter === "approved" || statusFilter === "all") {
    const existingIds = new Set(rows.map((r) => r.id));
    const missingBuiltins = cloneBuiltinTrends().filter((b) => !existingIds.has(b.id));
    if (missingBuiltins.length > 0) {
      const seedRows = missingBuiltins.map((t) => trendToRow(t, "approved"));
      const { error: seedError } = await client
        .from("trends")
        .upsert(seedRows, { onConflict: "id" });
      if (!seedError) {
        let refetchQuery = client
          .from("trends")
          .select("*")
          .order("is_custom", { ascending: true })
          .order("created_at", { ascending: true });
        if (statusFilter !== "all") {
          refetchQuery = refetchQuery.eq("status", statusFilter);
        }
        const refetch = await refetchQuery;
        if (!refetch.error && refetch.data) {
          rows = refetch.data as TrendDbRow[];
        }
      }
    }
  }

  const parsed = rows.map(rowToTrend).filter((t): t is Trend => t !== null);
  return {
    trends:
      parsed.length > 0 || statusFilter === "pending" || statusFilter === "rejected"
        ? parsed
        : cloneBuiltinTrends(),
    source: "supabase",
  };
}

export async function saveAiTrendToDb(
  config: SupabaseServerConfig,
  rawTrend: RawTrendInput
): Promise<{
  trend: Trend;
  persisted: boolean;
  duplicateOf?: Trend;
  warning?: string;
}> {
  const existingResult = await listTrendsFromDb(config, { status: "approved" });
  const similar = findSimilarTrend(rawTrend, existingResult.trends);
  if (similar) {
    return {
      trend: similar,
      persisted: false,
      duplicateOf: similar,
    };
  }

  // Also check IDs across all statuses so we never collide on primary key
  const allResult = await listTrendsFromDb(config, { status: "all" });
  const created: Trend = {
    ...sanitizeTrendInput(rawTrend, allResult.trends),
    status: "pending",
  };

  const client = getClient(config);
  if (!client) {
    return {
      trend: created,
      persisted: false,
      warning: "Supabase not configured.",
    };
  }

  // New AI datasets enter the moderation queue as 'pending' so public library stays clean
  const row = trendToRow({ ...created, active: false }, "pending");
  const { error } = await client.from("trends").insert(row);
  if (error) {
    return {
      trend: created,
      persisted: false,
      warning: error.message,
    };
  }

  return { trend: created, persisted: true };
}

export async function updateTrendStatusInDb(
  config: SupabaseServerConfig,
  id: string,
  status: TrendStatus
): Promise<{ ok: boolean; error?: string }> {
  const trimmed = id.trim();
  if (!trimmed) return { ok: false, error: "Missing trend id." };

  const client = getClient(config);
  if (!client) return { ok: false, error: "Supabase not configured." };

  const { error } = await client
    .from("trends")
    .update({ status })
    .eq("id", trimmed);

  if (error) return { ok: false, error: error.message };
  return { ok: true };
}

export async function deleteCustomTrendFromDb(
  config: SupabaseServerConfig,
  id: string
): Promise<{ ok: boolean; error?: string }> {
  const trimmed = id.trim();
  if (!trimmed) return { ok: false, error: "Missing trend id." };

  const client = getClient(config);
  if (!client) return { ok: true };

  const { error } = await client
    .from("trends")
    .delete()
    .eq("id", trimmed)
    .eq("is_custom", true);

  if (error) return { ok: false, error: error.message };
  return { ok: true };
}
