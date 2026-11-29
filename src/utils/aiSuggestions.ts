import type {
  AxisMode,
  CardPatch,
  Story,
  StoryTheme,
  TimeWindowId,
  Trend,
} from "../types/trend";
import { buildHookStyleVariants } from "./hookStyles";

export interface OneTapAiSuggestion {
  id: string;
  label: string;
  summary: string;
  kind: "compare" | "remove" | "keep_only" | "window" | "ymode" | "theme" | "hook";
  patch: CardPatch;
}

/** Curated domain-smart comparison pairings for 1-curve stories */
const SMART_COMPARE_PAIRS: Readonly<Record<string, string[]>> = {
  extreme_poverty_share: ["gdp_per_capita", "global_population", "life_expectancy"],
  child_mortality: ["life_expectancy", "extreme_poverty_share", "gdp_per_capita"],
  malaria_death_rate: ["child_mortality", "life_expectancy", "gdp_per_capita"],
  famine_death_rate: ["global_population", "extreme_poverty_share", "gdp_per_capita"],
  adult_illiteracy_rate: ["extreme_poverty_share", "gdp_per_capita", "stored_information"],
  plastic_production: ["co2_emissions", "global_population", "gdp_per_capita"],
  co2_emissions: ["solar_cost", "gdp_per_capita", "global_population"],
  solar_cost: ["co2_emissions", "compute_per_dollar", "artificial_light"],
  genome_cost: ["compute_per_dollar", "life_expectancy", "child_mortality"],
  compute_per_dollar: ["solar_cost", "genome_cost", "stored_information"],
  gdp_per_capita: ["extreme_poverty_share", "child_mortality", "co2_emissions"],
  weapon_power: ["farthest_reach", "travel_speed", "global_population"],
  stored_information: ["global_population", "compute_per_dollar", "adult_illiteracy_rate"],
  farthest_reach: ["travel_speed", "weapon_power", "global_population"],
  artificial_light: ["gdp_per_capita", "solar_cost", "global_population"],
  travel_speed: ["farthest_reach", "global_population", "compute_per_dollar"],
  livestock_population: ["global_population", "co2_emissions", "gdp_per_capita"],
};

function shortTrendChipName(name: string): string {
  const map: Record<string, string> = {
    "GDP per Capita": "GDP/person",
    "Global Population": "Population",
    "Extreme Poverty Share": "Extreme Poverty",
    "Child Mortality Before Age 15": "Child Mortality",
    "Malaria Death Rate": "Malaria",
    "Famine Death Rate": "Famine",
    "Global Adult Illiteracy": "Illiteracy",
    "Global Plastic Production": "Plastic",
    "Fossil CO₂ Emissions": "CO₂",
    "Solar Panel Cost": "Solar Cost",
    "Human Genome Sequencing Cost": "Genome Cost",
    "Compute per Dollar": "Compute",
    "Life Expectancy": "Life Expectancy",
    "Weapon Power": "Weapon Power",
    "Stored Information": "Information",
    "Farthest Reach": "Space Reach",
    "Artificial Light": "Light",
    "Travel Speed": "Travel Speed",
  };
  return map[name] ?? (name.length > 18 ? `${name.slice(0, 17).trim()}…` : name);
}

/**
 * Generates up to 3 calm, contextual 1-tap AI improvement chips tailored to the
 * exact card currently on screen (curves, visual framing, and headline/quote).
 * Applying any chip mutates the card live with 1-tap Undo — zero typing required.
 */
export function buildOneTapAiSuggestions(params: {
  activeTrends: readonly Trend[];
  allTrends: readonly Trend[];
  currentStory: Story;
  timeWindow: TimeWindowId;
  yMode: AxisMode;
  theme: StoryTheme;
  hookCycleIndex?: number;
}): OneTapAiSuggestion[] {
  const {
    activeTrends,
    allTrends,
    currentStory,
    timeWindow,
    yMode,
    theme,
    hookCycleIndex = 0,
  } = params;

  if (activeTrends.length === 0) return [];

  const suggestions: OneTapAiSuggestion[] = [];
  const activeIds = new Set(activeTrends.map((t) => t.id));
  const primary = activeTrends[0];

  // Slot 1: Curve improvement (clean up unwanted curves, focus 1 curve, or smart compare)
  const hasUnrelatedWeapon =
    activeTrends.length > 1 &&
    !currentStory.presetId &&
    activeTrends.some((t) => t.id === "weapon_power") &&
    activeTrends.some((t) => t.isCustom || t.id !== "global_population");

  if (hasUnrelatedWeapon) {
    const remaining = activeTrends.filter((t) => t.id !== "weapon_power");
    suggestions.push({
      id: "remove_weapon_power",
      label: "Remove Weapon Power",
      summary: "Removed Weapon Power",
      kind: "remove",
      patch: {
        removeTrendIds: ["weapon_power"],
        heroTrendId: remaining[0]?.id,
        autoFit: true,
      },
    });
  } else if (activeTrends.length >= 3) {
    const others = activeTrends.slice(1).map((t) => t.id);
    suggestions.push({
      id: `keep_only_${primary.id}`,
      label: `Only ${shortTrendChipName(primary.name)}`,
      summary: `Kept only ${primary.name}`,
      kind: "keep_only",
      patch: {
        removeTrendIds: others,
        heroTrendId: primary.id,
        autoFit: true,
      },
    });
  } else {
    // Pick best domain-paired comparison curve not yet active
    const preferredIds = SMART_COMPARE_PAIRS[primary.id] ?? [
      "gdp_per_capita",
      "global_population",
      "extreme_poverty_share",
      "solar_cost",
    ];
    let compareTarget: Trend | undefined;
    for (const pid of preferredIds) {
      if (!activeIds.has(pid)) {
        const found = allTrends.find((t) => t.id === pid);
        if (found) {
          compareTarget = found;
          break;
        }
      }
    }
    if (!compareTarget) {
      compareTarget = allTrends.find((t) => !activeIds.has(t.id) && !t.isCustom);
    }
    if (compareTarget) {
      suggestions.push({
        id: `compare_${compareTarget.id}`,
        label: `+ ${shortTrendChipName(compareTarget.name)}`,
        summary: `Added ${compareTarget.name}`,
        kind: "compare",
        patch: {
          addExistingTrendIds: [compareTarget.id],
          autoFit: true,
        },
      });
    }
  }

  // Slot 2: Visual / framing improvement (time zoom, relative growth, or dark/light card)
  const oldestYbp = Math.max(
    ...activeTrends.map((t) => t.points[0]?.yearsBeforePresent ?? 1)
  );
  if (activeTrends.length >= 2 && yMode === "multi") {
    suggestions.push({
      id: "switch_relative",
      label: "Compare growth",
      summary: "Switched to Relative growth",
      kind: "ymode",
      patch: { yMode: "relative" },
    });
  } else if (timeWindow !== "century" && oldestYbp > 140) {
    suggestions.push({
      id: "zoom_century",
      label: "Zoom 1900–Today",
      summary: "Zoomed to 1900–Today",
      kind: "window",
      patch: { timeWindow: "century" },
    });
  } else {
    const nextTheme: StoryTheme = theme === "light" ? "dark" : "light";
    suggestions.push({
      id: `theme_${nextTheme}`,
      label: nextTheme === "dark" ? "Dark card" : "Light card",
      summary: `Switched to ${nextTheme} card`,
      kind: "theme",
      patch: { theme: nextTheme },
    });
  }

  // Slot 3: Quote / headline polish (cycles through data-grounded editorial hook variants)
  const variants = buildHookStyleVariants(currentStory, [...activeTrends]);
  const styleOrder: Array<{ key: "shocking" | "optimistic" | "contrarian"; label: string }> = [
    { key: "shocking", label: "Sharper quote" },
    { key: "optimistic", label: "Hopeful angle" },
    { key: "contrarian", label: "Contrarian angle" },
  ];
  const chosen = styleOrder[hookCycleIndex % styleOrder.length];
  const nextHook = variants[chosen.key];
  if (nextHook && nextHook !== currentStory.hook) {
    suggestions.push({
      id: `hook_${chosen.key}_${hookCycleIndex}`,
      label: chosen.label,
      summary: `Updated quote (${chosen.label.toLowerCase()})`,
      kind: "hook",
      patch: { hook: nextHook },
    });
  } else {
    const alt = styleOrder[(hookCycleIndex + 1) % styleOrder.length];
    suggestions.push({
      id: `hook_${alt.key}_${hookCycleIndex}`,
      label: alt.label,
      summary: `Updated quote (${alt.label.toLowerCase()})`,
      kind: "hook",
      patch: { hook: variants[alt.key] },
    });
  }

  return suggestions.slice(0, 3);
}
