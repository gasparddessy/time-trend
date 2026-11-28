import type { AxisMode, TimeWindowId, Trend } from "../types/trend";
import { formatValueHuman } from "../utils/formatters";

export type StoryPresetId =
  | "weapons"
  | "energy"
  | "information"
  | "great_acceleration";

export interface StoryPreset {
  id: StoryPresetId;
  label: string;
  shortLabel: string;
  trendIds: readonly string[];
  pinnedTrendIds: readonly string[];
  timeWindow: TimeWindowId;
  yMode: AxisMode;
  p: number;
  headline: string;
  subheading: string;
}

export const STORY_PRESETS: readonly StoryPreset[] = [
  {
    id: "weapons",
    label: "Weapons vs. People",
    shortLabel: "Weapons",
    trendIds: ["weapon_power", "global_population"],
    pinnedTrendIds: ["weapon_power", "global_population"],
    timeWindow: "full",
    yMode: "multi",
    p: 0.55,
    headline: "Weapon power grew 15 orders of magnitude; population grew 5.",
    subheading: "Fair 1:1 log scale · 2M ya → Present",
  },
  {
    id: "energy",
    label: "Energy & Light",
    shortLabel: "Energy",
    trendIds: ["global_energy", "artificial_light"],
    pinnedTrendIds: ["global_energy", "artificial_light"],
    timeWindow: "holocene",
    yMode: "multi",
    p: 0.55,
    headline: "Artificial light grew 80 million× cheaper per hour of work.",
    subheading: "Fair 1:1 log scale · 10k ya → Present",
  },
  {
    id: "information",
    label: "Information Explosion",
    shortLabel: "Information",
    trendIds: ["stored_information", "global_population"],
    pinnedTrendIds: ["stored_information", "global_population"],
    timeWindow: "holocene",
    yMode: "relative",
    p: 0.55,
    headline: "Stored knowledge grew 21 orders of magnitude—far outpacing population.",
    subheading: "Shared growth scale (anchored at 0) · 10k ya → Present",
  },
  {
    id: "great_acceleration",
    label: "The Great Acceleration",
    shortLabel: "Great Acceleration",
    trendIds: ["global_gdp", "livestock_population", "global_energy"],
    pinnedTrendIds: ["global_gdp", "livestock_population", "global_energy"],
    timeWindow: "modern",
    yMode: "relative",
    p: 0.55,
    headline: "Since 1800, world GDP jumped 145× while livestock reached 36 billion.",
    subheading: "Shared growth scale · 1800 → Present",
  },
];

export function findMatchingStory(
  activeTrends: Trend[],
  timeWindow: TimeWindowId,
  yMode: AxisMode
): StoryPreset | null {
  const activeIds = new Set(activeTrends.map((t) => t.id));
  for (const story of STORY_PRESETS) {
    if (
      story.timeWindow === timeWindow &&
      story.yMode === yMode &&
      story.trendIds.length === activeIds.size &&
      story.trendIds.every((id) => activeIds.has(id))
    ) {
      return story;
    }
  }
  return null;
}

function getOomGain(trend: Trend): number {
  if (trend.points.length < 2) return 0;
  const first = Math.max(1e-12, trend.points[0].value);
  const last = Math.max(1e-12, trend.points[trend.points.length - 1].value);
  return Math.log10(last / first);
}

function formatOomPlain(oom: number): string {
  const abs = Math.abs(oom);
  const rounded = abs >= 10 ? Math.round(abs).toString() : abs.toFixed(1).replace(/\.0$/, "");
  const word = rounded === "1" ? "order" : "orders";
  return `${oom >= 0 ? "grew" : "fell"} ${rounded} ${word} of magnitude`;
}

/**
 * Generates a quotable, plain-language headline directly from the active datasets.
 * Used in both the live chart header and Phase 4 share cards / draft posts.
 */
export function buildPlainHeadline(
  activeTrends: Trend[],
  matchedStory: StoryPreset | null = null
): string {
  if (matchedStory) return matchedStory.headline;

  if (activeTrends.length === 0) {
    return "Select a dataset or story to explore human progress";
  }

  if (activeTrends.length === 1) {
    const t = activeTrends[0];
    const last = t.points[t.points.length - 1];
    const oom = getOomGain(t);
    return `${t.name} ${formatOomPlain(oom)} (to ${formatValueHuman(last.value, t.shortUnit)}).`;
  }

  if (activeTrends.length === 2) {
    const [a, b] = activeTrends;
    const oomA = getOomGain(a);
    const oomB = getOomGain(b);
    const numB =
      Math.abs(oomB) >= 10
        ? Math.round(Math.abs(oomB)).toString()
        : Math.abs(oomB).toFixed(1).replace(/\.0$/, "");
    return `${a.name} ${formatOomPlain(oomA)}; ${b.name} ${oomB >= 0 ? "grew" : "fell"} ${numB}.`;
  }

  // 3+ datasets: highlight the fastest-growing curve
  const sorted = [...activeTrends].sort((a, b) => getOomGain(b) - getOomGain(a));
  const top = sorted[0];
  return `Comparing ${activeTrends.length} trends: ${top.name} leads (${formatOomPlain(getOomGain(top))}).`;
}
