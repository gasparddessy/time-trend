import { getTimeWindow } from "../src/data/builtinTrends.js";
import type { AxisMode, TimeWindowId, Trend } from "../src/types/trend";
import type { ComputedStoryFacts } from "../src/utils/autoFit";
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

function hashStoryKeyLocal(input: {
  trendIds: string[];
  timeWindow: TimeWindowId;
  yMode: AxisMode;
  p: number;
}): string {
  const canonical = `${[...input.trendIds].sort().join(",")}|${input.timeWindow}|${input.yMode}|${input.p.toFixed(2)}`;
  let hash = 2166136261;
  for (let i = 0; i < canonical.length; i++) {
    hash ^= canonical.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return `c_${(hash >>> 0).toString(36)}`;
}

function extractMinimalFacts(
  activeTrends: Trend[],
  windowLabel: string
): ComputedStoryFacts {
  const trends = activeTrends.map((t) => {
    const first = t.points[0];
    const last = t.points[t.points.length - 1];
    const startValue = Math.max(1e-12, first?.value ?? 1);
    const endValue = Math.max(1e-12, last?.value ?? 1);
    const multiplier = endValue / startValue;
    const oomGain = Number(Math.log10(multiplier).toFixed(1));
    let biggestJump: {
      fromLabel: string;
      toLabel: string;
      milestone: string;
      multiplier: number;
      oomJump: number;
    } | null = null;
    for (let i = 1; i < t.points.length; i++) {
      const a = t.points[i - 1];
      const b = t.points[i];
      const jumpMult = Math.max(1e-12, b.value) / Math.max(1e-12, a.value);
      const oomJump = Number(Math.abs(Math.log10(jumpMult)).toFixed(1));
      if (!biggestJump || oomJump > biggestJump.oomJump) {
        biggestJump = {
          fromLabel: a.timeLabel,
          toLabel: b.timeLabel,
          milestone: b.milestone,
          multiplier: jumpMult,
          oomJump,
        };
      }
    }
    return {
      id: t.id,
      name: t.name,
      unit: t.unit,
      shortUnit: t.shortUnit,
      oomGain,
      multiplier,
      startLabel: first?.timeLabel ?? "",
      startValue,
      endLabel: last?.timeLabel ?? "",
      endValue,
      biggestJump,
    };
  });

  return {
    timeWindowLabel: windowLabel,
    trends,
  };
}

/**
 * Checks if a rising combination has passed the interest threshold (>= 30) and has no story yet.
 * Self-contained server module (safe under Vercel Node ESM without transitive Vite imports).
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

    const approved = await listTrendsFromDb(supabase, { status: "approved" });
    const trendById = new Map<string, Trend>(
      approved.trends.map((t) => [t.id, t])
    );
    const activeTrends: Trend[] = [];
    for (const id of combo.trend_ids) {
      const found = trendById.get(id);
      if (!found) return { generated: false };
      activeTrends.push(found);
    }
    if (activeTrends.length === 0) return { generated: false };

    const win = getTimeWindow(combo.time_window);
    const facts = extractMinimalFacts(activeTrends, win.label);
    const generated = await generateAiStoryCopy({
      facts,
      apiKey: geminiApiKey,
      model: geminiModel || "gemini-2.5-flash-lite",
    });

    const storyId = hashStoryKeyLocal({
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
