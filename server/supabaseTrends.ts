import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { cloneBuiltinTrends } from "../src/data/builtinTrends.js";
import type { MarkerShape, MilestonePoint, RawTrendInput, SourceCitation, Trend } from "../src/types/trend";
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
      points: cleanPoints,
      sources: sanitizeSources(row.sources),
    };
  } catch {
    return null;
  }
}

function trendToRow(trend: Trend): TrendDbRow {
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
  config: SupabaseServerConfig
): Promise<ListTrendsResult> {
  const client = getClient(config);
  if (!client) {
    return {
      trends: cloneBuiltinTrends(),
      source: "fallback",
      warning: "Supabase is not configured; using built-in datasets.",
    };
  }

  const { data, error } = await client
    .from("trends")
    .select("*")
    .order("is_custom", { ascending: true })
    .order("created_at", { ascending: true });

  if (error) {
    return {
      trends: cloneBuiltinTrends(),
      source: "fallback",
      warning: error.message,
    };
  }

  let rows = (data ?? []) as TrendDbRow[];

  // Auto-seed any missing curated built-in datasets into Supabase without touching custom rows
  const existingIds = new Set(rows.map((r) => r.id));
  const missingBuiltins = cloneBuiltinTrends().filter((b) => !existingIds.has(b.id));
  if (missingBuiltins.length > 0) {
    const seedRows = missingBuiltins.map((t) => trendToRow(t));
    const { error: seedError } = await client
      .from("trends")
      .upsert(seedRows, { onConflict: "id" });
    if (!seedError) {
      const refetch = await client
        .from("trends")
        .select("*")
        .order("is_custom", { ascending: true })
        .order("created_at", { ascending: true });
      if (!refetch.error && refetch.data) {
        rows = refetch.data as TrendDbRow[];
      }
    }
  }

  const parsed = rows.map(rowToTrend).filter((t): t is Trend => t !== null);
  return {
    trends: parsed.length > 0 ? parsed : cloneBuiltinTrends(),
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
  const existingResult = await listTrendsFromDb(config);
  const similar = findSimilarTrend(rawTrend, existingResult.trends);
  if (similar) {
    return {
      trend: similar,
      persisted: false,
      duplicateOf: similar,
    };
  }

  const created = sanitizeTrendInput(rawTrend, existingResult.trends);

  const client = getClient(config);
  if (!client) {
    return {
      trend: created,
      persisted: false,
      warning: "Supabase not configured.",
    };
  }

  const row = trendToRow({ ...created, active: false });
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
