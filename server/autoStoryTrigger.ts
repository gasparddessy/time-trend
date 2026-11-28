import { getTimeWindow } from "../src/data/builtinTrends.js";
import { hashStoryKey } from "../src/data/stories.js";
import type { AxisMode, TimeWindowId, Trend } from "../src/types/trend.js";
import { extractStoryFacts } from "../src/utils/autoFit.js";
import {
  computeComboScores,
  type ComboStatRow,
  type SupabaseConfig,
} from "./comboStats.js";
import { generateAiStoryCopy } from "./storyGenerator.js";
import { saveStoryToDb } from "./supabaseStories.js";
import { listTrendsFromDb } from "./supabaseTrends.js";

export const AUTO_STORY_SCORE_THRESHOLD = 30;

const inFlightCombos = new Set<string>();

/**
 * Checks if a rising combination has passed the interest threshold (>= 30) and has no story yet.
 * If all of its datasets are approved, generates a verified Flash-Lite story and saves it as `auto`
 * so the gallery's Trending tab populates automatically.
 */
export async function maybeGenerateAutoStoryForCombo(params: {
  supabase: SupabaseConfig;
  geminiApiKey: string;
  geminiModel?: string;
  comboKey: string;
}): Promise<{ generated: boolean; storyId?: string }> {
  const { supabase, geminiApiKey, geminiModel, comboKey } = params;
  if (!supabase.url.trim() || !supabase.apiKey.trim() || !comboKey) {
    return { generated: false };
  }
  if (inFlightCombos.has(comboKey)) return { generated: false };
  inFlightCombos.add(comboKey);

  try {
    const base = supabase.url.replace(/\/+$/, "");
    const res = await fetch(
      `${base}/rest/v1/combo_stats?combo_key=eq.${encodeURIComponent(comboKey)}&select=*&limit=1`,
      {
        headers: {
          apikey: supabase.apiKey,
          Authorization: `Bearer ${supabase.apiKey}`,
        },
      }
    );
    if (!res.ok) return { generated: false };
    const rows = (await res.json()) as ComboStatRow[];
    const combo = rows[0];
    if (!combo || combo.story_id) return { generated: false };

    const { topScore } = computeComboScores(combo);
    if (topScore < AUTO_STORY_SCORE_THRESHOLD) {
      return { generated: false };
    }

    // Verify ALL datasets in this combination are approved before auto-publishing!
    const approved = await listTrendsFromDb(supabase, { status: "approved" });
    const trendById = new Map<string, Trend>(
      approved.trends.map((t) => [t.id, t])
    );
    const activeTrends: Trend[] = [];
    for (const id of combo.trend_ids) {
      const found = trendById.get(id);
      if (!found) {
        // Contains an unapproved/missing trend -> do not auto-publish
        return { generated: false };
      }
      activeTrends.push(found);
    }
    if (activeTrends.length === 0) return { generated: false };

    const win = getTimeWindow(combo.time_window);
    const facts = extractStoryFacts(activeTrends, win.label);
    const generated = await generateAiStoryCopy({
      facts,
      apiKey: geminiApiKey,
      model: geminiModel || "gemini-2.5-flash-lite",
    });

    const storyId = hashStoryKey({
      trendIds: combo.trend_ids,
      timeWindow: (combo.time_window as TimeWindowId) || "full",
      yMode: (combo.y_mode as AxisMode) || "multi",
      p: 0.55,
    });

    await saveStoryToDb(supabase, {
      id: storyId,
      trend_ids: combo.trend_ids,
      time_window: combo.time_window,
      story_json: {
        hook: generated.hook,
        headline: generated.headline,
        title: generated.title,
        suggestedMode: generated.suggestedMode,
      },
      source: "ai",
      status: "auto",
    });

    // Link story_id back on combo_stats so we never regenerate for this combination
    await fetch(
      `${base}/rest/v1/combo_stats?combo_key=eq.${encodeURIComponent(comboKey)}`,
      {
        method: "PATCH",
        headers: {
          apikey: supabase.apiKey,
          Authorization: `Bearer ${supabase.apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ story_id: storyId }),
      }
    );

    return { generated: true, storyId };
  } catch {
    return { generated: false };
  } finally {
    inFlightCombos.delete(comboKey);
  }
}
