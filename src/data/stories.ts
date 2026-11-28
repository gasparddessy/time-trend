import type {
  AxisMode,
  Story,
  StoryTheme,
  TimeWindowId,
  Trend,
} from "../types/trend";
import { formatValueHuman } from "../utils/formatters";

export type StoryPresetId =
  | "weapons"
  | "information"
  | "great_acceleration"
  | "energy";

export const DEFAULT_FRAME_LINE =
  "2 million years of human history on one fair log scale, where every era gets room.";

export interface StoryPreset extends Story {
  id: StoryPresetId;
  presetId: StoryPresetId;
  subheading: string;
}

export const STORY_PRESETS: readonly StoryPreset[] = [
  {
    id: "weapons",
    presetId: "weapons",
    label: "Weapons vs. People",
    shortLabel: "Weapons",
    trendIds: ["weapon_power", "global_population"],
    pinnedTrendIds: ["weapon_power", "global_population"],
    yOffsets: {},
    timeWindow: "full",
    yMode: "multi",
    yRatio: 1.0,
    p: 0.55,
    hook: "Weapons got 25× stronger in 2 million years. Then 3,000× in one summer.",
    headline:
      "1945: from the biggest conventional bomb to the atomic bomb in five months.",
    frameLine: DEFAULT_FRAME_LINE,
    subheading: "Fair 1:1 log scale · 2M ya → Present",
    theme: "dark",
    showCredit: true,
    source: "human",
  },
  {
    id: "information",
    presetId: "information",
    label: "Information Explosion",
    shortLabel: "Information",
    trendIds: ["stored_information", "global_population"],
    pinnedTrendIds: ["stored_information", "global_population"],
    yOffsets: {},
    timeWindow: "holocene",
    yMode: "relative",
    yRatio: 1.0,
    p: 0.55,
    hook: "Population grew. Knowledge exploded.",
    headline:
      "Stored information grew 21 orders of magnitude, far outpacing people.",
    frameLine: DEFAULT_FRAME_LINE,
    subheading: "Shared growth scale · 10k ya → Present",
    theme: "dark",
    showCredit: true,
    source: "human",
  },
  {
    id: "great_acceleration",
    presetId: "great_acceleration",
    label: "The Great Acceleration",
    shortLabel: "Great Acceleration",
    trendIds: ["global_gdp", "livestock_population", "global_energy"],
    pinnedTrendIds: ["global_gdp", "livestock_population"],
    yOffsets: {},
    timeWindow: "modern",
    yMode: "relative",
    yRatio: 1.0,
    p: 0.55,
    hook: "Almost everything on this chart happened in the last 0.01% of human history.",
    headline:
      "Since 1800, world GDP grew 145× while livestock reached 36 billion.",
    frameLine: DEFAULT_FRAME_LINE,
    subheading: "Shared growth scale · 1800 → Present",
    theme: "dark",
    showCredit: true,
    source: "human",
  },
  {
    id: "energy",
    presetId: "energy",
    label: "Energy & Light",
    shortLabel: "Energy",
    trendIds: ["global_energy", "artificial_light"],
    pinnedTrendIds: ["global_energy", "artificial_light"],
    yOffsets: {},
    timeWindow: "full",
    yMode: "multi",
    yRatio: 1.0,
    p: 0.55,
    hook: "From campfires to LEDs, your hour of work buys 80 million× more light.",
    headline:
      "Artificial light became 80 million× cheaper per hour of labour since 40,000 years ago.",
    frameLine: DEFAULT_FRAME_LINE,
    subheading: "Fair 1:1 log scale · 2M ya → Present",
    theme: "dark",
    showCredit: true,
    source: "human",
  },
];

export function getStoryPresetById(id: string | null | undefined): StoryPreset | null {
  if (!id) return null;
  const clean = id.trim().toLowerCase();
  return STORY_PRESETS.find((s) => s.id === clean) ?? null;
}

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

export function getOomGain(trend: Trend): number {
  if (trend.points.length < 2) return 0;
  const first = Math.max(1e-12, trend.points[0].value);
  const last = Math.max(1e-12, trend.points[trend.points.length - 1].value);
  return Math.log10(last / first);
}

function formatOomPlain(oom: number): string {
  const abs = Math.abs(oom);
  const rounded =
    abs >= 10 ? Math.round(abs).toString() : abs.toFixed(1).replace(/\.0$/, "");
  const word = rounded === "1" ? "order" : "orders";
  return `${oom >= 0 ? "grew" : "fell"} ${rounded} ${word} of magnitude`;
}

export function buildPlainHook(
  activeTrends: Trend[],
  matchedStory: StoryPreset | null = null
): string {
  if (matchedStory) return matchedStory.hook;
  if (activeTrends.length === 0) {
    return "2 million years of human progress, on one fair log scale.";
  }
  if (activeTrends.length === 1) {
    const t = activeTrends[0];
    const oom = getOomGain(t);
    return `${t.name} ${formatOomPlain(oom)} from ${t.points[0].timeLabel} to today.`;
  }
  const sorted = [...activeTrends].sort((a, b) => getOomGain(b) - getOomGain(a));
  const top = sorted[0];
  const second = sorted[1];
  const diff = Math.round(Math.abs(getOomGain(top) - getOomGain(second)));
  if (diff >= 2) {
    return `${top.name} outpaced ${second.name} by ${diff} orders of magnitude.`;
  }
  return `${top.name} and ${second.name} surged together on a fair log scale.`;
}

/**
 * Generates a quotable, plain-language headline directly from the active datasets.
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
    return `${t.name} ${formatOomPlain(oom)} (reaching ${formatValueHuman(last.value, t.shortUnit)} today).`;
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

  const sorted = [...activeTrends].sort((a, b) => getOomGain(b) - getOomGain(a));
  const top = sorted[0];
  return `Comparing ${activeTrends.length} trends: ${top.name} leads (${formatOomPlain(getOomGain(top))}).`;
}

/**
 * Computes a deterministic short hash for any custom Story combination
 * (used for share URLs, Supabase Storage OG keys, and AI story caching).
 */
export function hashStoryKey(input: {
  trendIds: readonly string[];
  timeWindow: TimeWindowId;
  yMode: AxisMode;
  p: number;
  yOffsets?: Record<string, number>;
}): string {
  const sortedIds = [...input.trendIds].sort().join(",");
  const offsets = Object.entries(input.yOffsets ?? {})
    .filter(([, v]) => v !== 0)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([k, v]) => `${k}:${v}`)
    .join(",");
  const raw = `${sortedIds}|${input.timeWindow}|${input.yMode}|${input.p.toFixed(2)}|${offsets}`;
  let h = 2166136261;
  for (let i = 0; i < raw.length; i++) {
    h ^= raw.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(36).padStart(7, "0");
}

/**
 * Builds the canonical live Story object for the current chart state,
 * optionally overlaying user/Studio overrides or AI-generated copy.
 */
export function buildActiveStory(params: {
  activeTrends: Trend[];
  pinnedTrendIds: string[];
  yOffsets?: Record<string, number>;
  timeWindow: TimeWindowId;
  yMode: AxisMode;
  yRatio: number;
  p: number;
  matchedStory: StoryPreset | null;
  customHook?: string | null;
  customHeadline?: string | null;
  pinnedCallouts?: string[];
  theme?: StoryTheme;
  showCredit?: boolean;
}): Story {
  const {
    activeTrends,
    pinnedTrendIds,
    yOffsets = {},
    timeWindow,
    yMode,
    yRatio,
    p,
    matchedStory,
    customHook,
    customHeadline,
    pinnedCallouts,
    theme = "dark",
    showCredit = true,
  } = params;

  const trendIds = activeTrends.map((t) => t.id);
  const hasOverrides =
    Boolean(customHook) ||
    Boolean(customHeadline) ||
    Object.values(yOffsets).some((v) => v !== 0) ||
    Math.abs(yRatio - 1.0) > 0.02 ||
    (matchedStory ? Math.abs(p - matchedStory.p) > 0.02 : false);

  const presetId = matchedStory && !hasOverrides ? matchedStory.id : undefined;
  const id =
    presetId ??
    hashStoryKey({ trendIds, timeWindow, yMode, p, yOffsets });

  return {
    id,
    presetId,
    label:
      matchedStory?.label ??
      (activeTrends.length > 0
        ? activeTrends.map((t) => t.name).join(" vs. ")
        : "Humanity Curve"),
    shortLabel: matchedStory?.shortLabel ?? "Custom",
    trendIds,
    pinnedTrendIds,
    yOffsets,
    timeWindow,
    p,
    yMode,
    yRatio,
    hook: (customHook?.trim() || buildPlainHook(activeTrends, matchedStory)),
    headline: (customHeadline?.trim() || buildPlainHeadline(activeTrends, matchedStory)),
    frameLine: matchedStory?.frameLine ?? DEFAULT_FRAME_LINE,
    pinnedCallouts,
    theme,
    showCredit,
    source: matchedStory ? "human" : "template",
  };
}
