import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { SupabaseServerConfig } from "./supabaseTrends.js";

export type StoredStoryStatus = "auto" | "approved" | "featured" | "rejected";

export interface StoredStoryRecord {
  id: string;
  trend_ids: string[];
  time_window: string;
  story_json: {
    hook: string;
    headline: string;
    title?: string;
    suggestedMode?: "multi" | "relative" | "normalized";
    frameLine?: string;
  };
  source: "human" | "ai";
  status: StoredStoryStatus;
  share_count: number;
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

export async function getCachedStoryFromDb(
  config: SupabaseServerConfig,
  id: string
): Promise<StoredStoryRecord | null> {
  const client = getClient(config);
  if (!client || !id) return null;
  const { data, error } = await client
    .from("stories")
    .select("*")
    .eq("id", id)
    .neq("status", "rejected")
    .maybeSingle();
  if (error || !data) return null;
  return data as StoredStoryRecord;
}

export async function saveStoryToDb(
  config: SupabaseServerConfig,
  record: Omit<StoredStoryRecord, "share_count" | "created_at">
): Promise<{ saved: boolean; error?: string }> {
  const client = getClient(config);
  if (!client) return { saved: false };
  const { error } = await client
    .from("stories")
    .upsert(record, { onConflict: "id" });
  if (error) return { saved: false, error: error.message };
  return { saved: true };
}

export async function listStoriesFromDb(
  config: SupabaseServerConfig,
  options: { includeAll?: boolean; limit?: number } = {}
): Promise<StoredStoryRecord[]> {
  const client = getClient(config);
  if (!client) return [];
  let query = client
    .from("stories")
    .select("*")
    .order("share_count", { ascending: false })
    .order("created_at", { ascending: false })
    .limit(options.limit ?? 30);

  if (!options.includeAll) {
    query = query.in("status", ["featured", "approved", "auto"]);
  }

  const { data, error } = await query;
  if (error || !data) return [];
  return data as StoredStoryRecord[];
}

export async function updateStoryStatusInDb(
  config: SupabaseServerConfig,
  id: string,
  status: StoredStoryStatus
): Promise<{ ok: boolean; error?: string }> {
  const client = getClient(config);
  if (!client || !id.trim()) return { ok: false, error: "Invalid request" };
  const { error } = await client
    .from("stories")
    .update({ status })
    .eq("id", id.trim());
  if (error) return { ok: false, error: error.message };
  return { ok: true };
}

export async function incrementStoryShareCount(
  config: SupabaseServerConfig,
  id: string
): Promise<void> {
  const client = getClient(config);
  if (!client || !id.trim()) return;
  try {
    await client.rpc("increment_story_share", { p_id: id.trim() });
  } catch {
    // Best-effort share analytics increment
  }
}
