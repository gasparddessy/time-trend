import type {
  AxisMode,
  Story,
  StoryTheme,
  TimeWindowId,
  Trend,
} from "../types/trend";
import { formatValueHuman } from "../utils/formatters";
import { yearsBeforePresentPrecise, yearsSinceYear } from "./builtinTrends";

export type StoryPresetId =
  | "speed"
  | "livestock_people"
  | "weapons"
  | "compute"
  | "reach"
  | "energy"
  | "great_acceleration"
  | "information"
  | "child_survival"
  | "malaria"
  | "extreme_poverty"
  | "famine"
  | "literacy"
  | "wealth_per_person"
  | "carbon_emissions"
  | "solar_power_price"
  | "reading_genes"
  | "plastic"
  | "ai_math_proofs"
  | "cyber_vulnerabilities";

export const DEFAULT_FRAME_LINE =
  "2 million years of human history on one fair log scale, where every era gets room.";

export interface StoryPreset extends Story {
  id: StoryPresetId;
  presetId: StoryPresetId;
  subheading: string;
  order: number;
  /** True when awaiting dataset verification / opening take approval before public featuring */
  hidden?: boolean;
  /** Eligible for the opening-story 2-week rotation test (stories 1–5) */
  inOpeningRotation?: boolean;
  /** ISO date when this story was added (shows "New" badge for 14 days & counts as unseen) */
  addedAt?: string;
  /** Placeholder wording for opening take awaiting Gaspard's approval */
  openingTakePlaceholder?: string;
}

export const ALL_STORY_PRESETS: readonly StoryPreset[] = (
  [
  {
    id: "weapons",
    presetId: "weapons",
    order: 1,
    inOpeningRotation: true,
    label: "Weapons vs. People",
    shortLabel: "Weapons",
    trendIds: ["weapon_power", "global_population"],
    accentTrendId: "weapon_power",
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
    keyMoment: {
      year: 1945,
      label: "1945",
      ybp: yearsSinceYear(1945.6),
      milestone: "Fat Man Atomic Bomb",
    },
    theme: "light",
    showCredit: true,
    source: "human",
  },
  {
    id: "information",
    presetId: "information",
    order: 2,
    inOpeningRotation: true,
    label: "Information Explosion",
    shortLabel: "Information",
    trendIds: ["stored_information", "global_population"],
    accentTrendId: "stored_information",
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
    keyMoment: {
      year: 1455,
      label: "1455",
      ybp: yearsSinceYear(1455),
      milestone: "Gutenberg Printing Press",
    },
    theme: "light",
    showCredit: true,
    source: "human",
  },
  {
    id: "reach",
    presetId: "reach",
    order: 3,
    inOpeningRotation: true,
    label: "Human Reach",
    shortLabel: "Reach",
    trendIds: ["farthest_reach"],
    accentTrendId: "farthest_reach",
    pinnedTrendIds: ["farthest_reach"],
    yOffsets: {},
    timeWindow: "full",
    yMode: "multi",
    yRatio: 1.0,
    p: 0.55,
    hook: "From a 2-metre throw to 25 billion km away.",
    headline: "From surface vantage points to Voyager 1 in interstellar space.",
    frameLine: DEFAULT_FRAME_LINE,
    subheading: "Fair 1:1 log scale · 2M ya → Present",
    keyMoment: {
      year: 1959,
      label: "1959",
      ybp: yearsSinceYear(1959),
      milestone: "Luna 1 Passes the Moon",
    },
    theme: "light",
    showCredit: true,
    source: "human",
  },
  {
    id: "energy",
    presetId: "energy",
    order: 4,
    inOpeningRotation: true,
    label: "Light",
    shortLabel: "Light",
    trendIds: ["artificial_light", "global_energy"],
    accentTrendId: "artificial_light",
    pinnedTrendIds: ["artificial_light", "global_energy"],
    yOffsets: {},
    timeWindow: "full",
    yMode: "multi",
    yRatio: 1.0,
    p: 0.55,
    hook: "Your hour of work buys 80 million× more light.",
    headline:
      "Artificial light became 80 million× cheaper per hour of labour since 40,000 years ago.",
    frameLine: DEFAULT_FRAME_LINE,
    subheading: "Fair 1:1 log scale · 2M ya → Present",
    keyMoment: {
      year: 1900,
      label: "1900",
      ybp: yearsSinceYear(1900),
      milestone: "Incandescent Electric Bulb",
    },
    theme: "light",
    showCredit: true,
    source: "human",
  },
  {
    id: "great_acceleration",
    presetId: "great_acceleration",
    order: 5,
    inOpeningRotation: true,
    label: "The Great Acceleration",
    shortLabel: "Great Acceleration",
    trendIds: ["global_gdp", "livestock_population", "global_energy"],
    accentTrendId: "global_gdp",
    pinnedTrendIds: ["global_gdp", "livestock_population"],
    yOffsets: {},
    timeWindow: "modern",
    yMode: "relative",
    yRatio: 1.0,
    p: 0.55,
    hook: "Almost everything here happened in the last 0.01% of history.",
    headline:
      "Since 1800, world GDP grew 145× while livestock reached 36 billion.",
    frameLine: DEFAULT_FRAME_LINE,
    subheading: "Shared growth scale · 1800 → Present",
    keyMoment: {
      year: 1950,
      label: "1950",
      ybp: yearsSinceYear(1950),
      milestone: "Global Industrial Boom",
    },
    theme: "light",
    showCredit: true,
    source: "human",
  },
  {
    id: "livestock_people",
    presetId: "livestock_people",
    order: 6,
    label: "Farm animals vs people",
    shortLabel: "Farm animals",
    trendIds: ["livestock_population", "global_population"],
    accentTrendId: "livestock_population",
    pinnedTrendIds: ["livestock_population", "global_population"],
    yOffsets: {},
    timeWindow: "holocene",
    yMode: "multi",
    yRatio: 1.0,
    p: 0.55,
    hook: "There are now 4 farm animals for every human on Earth.",
    headline:
      "36 billion domesticated farm animals vs. 8.2 billion people today.",
    frameLine: DEFAULT_FRAME_LINE,
    subheading: "Fair 1:1 log scale · 10k ya → Present",
    keyMoment: {
      year: 1961,
      label: "1961",
      ybp: yearsSinceYear(1961),
      milestone: "Intensive Poultry",
    },
    theme: "light",
    showCredit: true,
    source: "human",
  },
  {
    id: "speed",
    presetId: "speed",
    order: 7,
    label: "Max Human Speed",
    shortLabel: "Speed",
    trendIds: ["travel_speed"],
    accentTrendId: "travel_speed",
    pinnedTrendIds: ["travel_speed"],
    yOffsets: {},
    timeWindow: "full",
    yMode: "multi",
    yRatio: 1.0,
    p: 0.55,
    hook: "For almost all of history we moved at walking pace. Today, 8,000× faster.",
    headline:
      "From 5 km/h walking to Apollo 10's 39,897 km/h return speed.",
    frameLine: DEFAULT_FRAME_LINE,
    subheading: "Fair 1:1 log scale · 2M ya → Present",
    keyMoment: {
      year: 1961,
      label: "1961",
      ybp: yearsSinceYear(1961),
      milestone: "Vostok 1 Orbital Spacecraft",
    },
    theme: "light",
    showCredit: true,
    source: "human",
  },
  {
    id: "compute",
    presetId: "compute",
    order: 8,
    addedAt: "2026-11-29",
    label: "Compute per Dollar",
    shortLabel: "Compute",
    trendIds: ["compute_per_dollar"],
    accentTrendId: "compute_per_dollar",
    pinnedTrendIds: ["compute_per_dollar"],
    yOffsets: {},
    timeWindow: "modern",
    yMode: "multi",
    yRatio: 1.0,
    p: 0.55,
    hook: "A dollar buys about 10²² times more computing than in 1890.",
    headline:
      "Computing power per dollar climbed from mechanical tabulators to modern AI clusters.",
    frameLine: DEFAULT_FRAME_LINE,
    subheading: "Fair 1:1 log scale · 1800 → Present",
    keyMoment: {
      year: 1946,
      label: "1946",
      ybp: yearsSinceYear(1946),
      milestone: "ENIAC Electronic Computer",
    },
    theme: "light",
    showCredit: true,
    source: "human",
  },
  {
    id: "child_survival",
    presetId: "child_survival",
    order: 9,
    addedAt: "2026-11-29",
    label: "Child Survival",
    shortLabel: "Child survival",
    trendIds: ["child_mortality"],
    accentTrendId: "child_mortality",
    pinnedTrendIds: ["child_mortality"],
    yOffsets: {},
    timeWindow: "modern",
    yMode: "multi",
    yRatio: 1.0,
    p: 0.55,
    hook: "For most of history, almost half of children died before 15.",
    headline:
      "Global mortality before age 15 fell 10× from 43.3% in 1800 to 4.3% today.",
    frameLine: DEFAULT_FRAME_LINE,
    subheading: "Fair 1:1 log scale · 1800 → Present",
    keyMoment: {
      year: 1950,
      label: "1950",
      ybp: yearsSinceYear(1950),
      milestone: "Penicillin & Early Vaccines",
    },
    theme: "light",
    showCredit: true,
    source: "human",
  },
  {
    id: "malaria",
    presetId: "malaria",
    order: 10,
    addedAt: "2026-11-29",
    label: "Malaria Deaths",
    shortLabel: "Malaria",
    trendIds: ["malaria_death_rate"],
    accentTrendId: "malaria_death_rate",
    pinnedTrendIds: ["malaria_death_rate"],
    yOffsets: {},
    timeWindow: "century",
    yMode: "multi",
    yRatio: 1.0,
    p: 0.55,
    hook: "Malaria deaths per person fell 26× since 1900.",
    headline:
      "Global malaria mortality dropped from ~194 deaths per 100,000 people in 1900 to 7.4 today.",
    frameLine: DEFAULT_FRAME_LINE,
    subheading: "Fair 1:1 log scale · 1900 → Present",
    keyMoment: {
      year: 1950,
      label: "1950",
      ybp: yearsSinceYear(1950),
      milestone: "US & Europe Elimination",
    },
    theme: "light",
    showCredit: true,
    source: "human",
  },
  {
    id: "extreme_poverty",
    presetId: "extreme_poverty",
    order: 11,
    addedAt: "2026-11-29",
    label: "Extreme Poverty",
    shortLabel: "Poverty",
    trendIds: ["extreme_poverty_share"],
    accentTrendId: "extreme_poverty_share",
    pinnedTrendIds: ["extreme_poverty_share"],
    yOffsets: {},
    timeWindow: "modern",
    yMode: "multi",
    yRatio: 1.0,
    p: 0.55,
    hook: "In 1820, 84% of humanity lived in extreme poverty. Today, 8.5%.",
    headline:
      "The share of people living under $2.15/day fell 10× across two centuries.",
    frameLine: DEFAULT_FRAME_LINE,
    subheading: "Fair 1:1 log scale · 1800 → Present",
    keyMoment: {
      year: 1970,
      label: "1970",
      ybp: yearsSinceYear(1970),
      milestone: "Below Half Worldwide",
    },
    theme: "light",
    showCredit: true,
    source: "human",
  },
  {
    id: "famine",
    presetId: "famine",
    order: 12,
    addedAt: "2026-11-29",
    label: "Famine Deaths",
    shortLabel: "Famine",
    trendIds: ["famine_death_rate"],
    accentTrendId: "famine_death_rate",
    pinnedTrendIds: ["famine_death_rate"],
    yOffsets: {},
    timeWindow: "modern",
    yMode: "multi",
    yRatio: 1.0,
    p: 0.55,
    hook: "Deaths from famine per person fell over 200× since the 1870s.",
    headline:
      "Decade-average global famine mortality dropped from ~50 per 100,000/yr in the 1870s to ~0.2 today.",
    frameLine: DEFAULT_FRAME_LINE,
    subheading: "Fair 1:1 log scale · 1800 → Present",
    keyMoment: {
      year: 1975,
      label: "1975",
      ybp: yearsSinceYear(1975),
      milestone: "High-Yield Crops",
    },
    theme: "light",
    showCredit: true,
    source: "human",
  },
  {
    id: "wealth_per_person",
    presetId: "wealth_per_person",
    order: 13,
    addedAt: "2026-11-29",
    label: "Wealth per Person",
    shortLabel: "Wealth",
    trendIds: ["gdp_per_capita"],
    accentTrendId: "gdp_per_capita",
    pinnedTrendIds: ["gdp_per_capita"],
    yOffsets: {},
    timeWindow: "holocene",
    yMode: "multi",
    yRatio: 1.0,
    p: 0.55,
    hook: "The average person is over 15× richer than in 1820.",
    headline:
      "Average world GDP per person rose from $1,102 in 1820 to $16,600 today.",
    frameLine: DEFAULT_FRAME_LINE,
    subheading: "Fair 1:1 log scale · 10k ya → Present",
    keyMoment: {
      year: 1950,
      label: "1950",
      ybp: yearsSinceYear(1950),
      milestone: "Mass Industrialization",
    },
    theme: "light",
    showCredit: true,
    source: "human",
  },
  {
    id: "carbon_emissions",
    presetId: "carbon_emissions",
    order: 14,
    addedAt: "2026-11-29",
    label: "Carbon Emissions",
    shortLabel: "Carbon",
    trendIds: ["co2_emissions"],
    accentTrendId: "co2_emissions",
    pinnedTrendIds: ["co2_emissions"],
    yOffsets: {},
    timeWindow: "modern",
    yMode: "multi",
    yRatio: 1.0,
    p: 0.55,
    hook: "Fossil CO₂ went from almost nothing to 37 billion tonnes a year.",
    headline:
      "Annual fossil CO₂ emissions rose over 4,000× from 0.009 Gt in 1750 to 37.4 Gt today.",
    frameLine: DEFAULT_FRAME_LINE,
    subheading: "Fair 1:1 log scale · 1800 → Present",
    keyMoment: {
      year: 1950,
      label: "1950",
      ybp: yearsSinceYear(1950),
      milestone: "6 Gt Motorization",
    },
    theme: "light",
    showCredit: true,
    source: "human",
  },
  {
    id: "solar_power_price",
    presetId: "solar_power_price",
    order: 15,
    addedAt: "2026-11-29",
    label: "Solar Power Price",
    shortLabel: "Solar",
    trendIds: ["solar_pv_price"],
    accentTrendId: "solar_pv_price",
    pinnedTrendIds: ["solar_pv_price"],
    yOffsets: {},
    timeWindow: "century",
    yMode: "multi",
    yRatio: 1.0,
    p: 0.55,
    hook: "Solar panels got 99% cheaper in one lifetime.",
    headline:
      "Solar PV module prices fell ÷480 from $125/W in 1976 to $0.26/W today.",
    frameLine: DEFAULT_FRAME_LINE,
    subheading: "Fair 1:1 log scale · 1900 → Present",
    keyMoment: {
      year: 2015,
      label: "2015",
      ybp: yearsSinceYear(2015),
      milestone: "Below $1 per Watt",
    },
    theme: "light",
    showCredit: true,
    source: "human",
  },
  {
    id: "reading_genes",
    presetId: "reading_genes",
    order: 16,
    addedAt: "2026-11-29",
    label: "Reading Your Genes",
    shortLabel: "Genes",
    trendIds: ["genome_sequencing_cost"],
    accentTrendId: "genome_sequencing_cost",
    pinnedTrendIds: ["genome_sequencing_cost"],
    yOffsets: {},
    timeWindow: "century",
    yMode: "multi",
    yRatio: 1.0,
    p: 0.55,
    hook: "Reading a human genome fell from $95M to $500.",
    headline:
      "DNA sequencing cost per human genome dropped nearly 200,000× since 2001.",
    frameLine: DEFAULT_FRAME_LINE,
    subheading: "Fair 1:1 log scale · 1900 → Present",
    keyMoment: {
      year: 2009,
      label: "2009",
      ybp: yearsSinceYear(2009),
      milestone: "NGS Cliff ($150k)",
    },
    theme: "light",
    showCredit: true,
    source: "human",
  },
  {
    id: "plastic",
    presetId: "plastic",
    order: 17,
    addedAt: "2026-11-29",
    label: "Plastic Production",
    shortLabel: "Plastic",
    trendIds: ["plastic_production"],
    accentTrendId: "plastic_production",
    pinnedTrendIds: ["plastic_production"],
    yOffsets: {},
    timeWindow: "century",
    yMode: "multi",
    yRatio: 1.0,
    p: 0.55,
    hook: "We made 2 million tonnes of plastic in 1950. Now 460 million a year.",
    headline:
      "Global annual plastic production climbed 230× from 2 Mt in 1950 to 460 Mt today.",
    frameLine: DEFAULT_FRAME_LINE,
    subheading: "Fair 1:1 log scale · 1900 → Present",
    keyMoment: {
      year: 1970,
      label: "1970",
      ybp: yearsSinceYear(1970),
      milestone: "35 Mt Annual Output",
    },
    theme: "light",
    showCredit: true,
    source: "human",
  },
  {
    id: "literacy",
    presetId: "literacy",
    order: 18,
    addedAt: "2026-11-29",
    label: "Global Literacy",
    shortLabel: "Literacy",
    trendIds: ["adult_illiteracy_rate"],
    accentTrendId: "adult_illiteracy_rate",
    pinnedTrendIds: ["adult_illiteracy_rate"],
    yOffsets: {},
    timeWindow: "modern",
    yMode: "multi",
    yRatio: 1.0,
    p: 0.55,
    hook: "In 1800, 88% of adults couldn't read. Today, 87% can.",
    headline:
      "Global adult illiteracy fell nearly 7× from 88% in 1800 to 13% today.",
    frameLine: DEFAULT_FRAME_LINE,
    subheading: "Fair 1:1 log scale · 1800 → Present",
    keyMoment: {
      year: 1970,
      label: "1970",
      ybp: yearsSinceYear(1970),
      milestone: "Global Majority Reads",
    },
    theme: "light",
    showCredit: true,
    source: "human",
  },
  {
    id: "ai_math_proofs",
    presetId: "ai_math_proofs",
    order: 19,
    addedAt: "2026-11-29",
    label: "AI & Erdős Math Proofs",
    shortLabel: "AI Math",
    trendIds: ["erdos_lean_proofs"],
    accentTrendId: "erdos_lean_proofs",
    pinnedTrendIds: ["erdos_lean_proofs"],
    yOffsets: {},
    timeWindow: "century",
    yMode: "multi",
    yRatio: 1.0,
    p: 0.55,
    hook: "From 1 to 322 machine-verified Erdős proofs in 21 months.",
    headline:
      "Formal Lean-verified proofs in the Erdős open-problems database surged 322× between Feb 2025 and Nov 2026.",
    frameLine: "Verified monthly from teorth/erdosproblems (Thomas Bloom & Terence Tao).",
    subheading: "Linear months · Feb 2025 → Nov 2026",
    inflection: {
      ybp: yearsBeforePresentPrecise(2025, 12),
      label: "AI + Lean wave, Dec 2025",
      shiftRegimeColor: false,
    },
    keyMoment: {
      year: 2025,
      label: "Dec 2025",
      ybp: yearsBeforePresentPrecise(2025, 12),
      milestone: "AI + Lean Wave",
    },
    showMilestoneStems: false,
    showAreaFill: false,
    theme: "light",
    showCredit: true,
    source: "human",
  },
  {
    id: "cyber_vulnerabilities",
    presetId: "cyber_vulnerabilities",
    order: 20,
    addedAt: "2026-11-29",
    label: "Software Vulnerabilities Surge",
    shortLabel: "Cyber CVEs",
    trendIds: ["cve_vulnerabilities"],
    accentTrendId: "cve_vulnerabilities",
    pinnedTrendIds: ["cve_vulnerabilities"],
    yOffsets: {},
    timeWindow: "century",
    yMode: "multi",
    yRatio: 1.0,
    p: 0.55,
    hook: "Software flaws jumped from 321 a year to 72,812 in 9 months.",
    headline:
      "Official published CVE records rose 227× since 1999 — with Q1–Q3 2026 already 51% above all of 2025.",
    frameLine: "Official CVE Program published metrics (cve.org) · 1999 → Q3 2026.",
    subheading: "Linear years · 1999 → Q3 2026",
    inflection: {
      ybp: yearsSinceYear(2024),
      label: "AI-assisted discovery, 2024",
      shiftRegimeColor: false,
    },
    keyMoment: {
      year: 2024,
      label: "2024",
      ybp: yearsBeforePresentPrecise(2024, 6),
      milestone: "40k/yr Crossed",
    },
    showMilestoneStems: false,
    showAreaFill: false,
    theme: "light",
    showCredit: true,
    source: "human",
  },
] as StoryPreset[]
).map((preset) => ({
  ...preset,
  // Phase 17 Part B: Merge hook + headline into one canonical headline (strong hook wording);
  // preserve the old fact sentence in `factLine` for the Sources sheet.
  headline: preset.hook,
  hook: preset.hook,
  factLine: preset.headline,
}));

/**
 * WP3a + Co-Editor: Orders active trends so the explicit heroTrendId (for custom/edited cards)
 * or the story's accentTrendId (and story.trendIds order) is ALWAYS index 0 — guaranteeing
 * the right curve gets burnt-vermilion (#C2410C), primary Y-axis rail, endpoint badge,
 * key year, and legend first row everywhere.
 */
export function orderTrendsForStory(
  activeTrends: Trend[],
  story?: Pick<Story, "accentTrendId" | "trendIds"> | null,
  explicitHeroTrendId?: string | null
): Trend[] {
  if (activeTrends.length <= 1) return activeTrends;
  const preferredOrder = [
    ...(explicitHeroTrendId ? [explicitHeroTrendId] : []),
    ...(story?.accentTrendId ? [story.accentTrendId] : []),
    ...(story?.trendIds ?? []),
  ];
  if (preferredOrder.length === 0) return activeTrends;
  const rankOf = (id: string) => {
    const idx = preferredOrder.indexOf(id);
    return idx >= 0 ? idx : 999;
  };
  return [...activeTrends].sort((a, b) => rankOf(a.id) - rankOf(b.id));
}

/** Visible curated first-set stories (excludes unverified/hidden presets such as Compute) */
export const STORY_PRESETS: readonly StoryPreset[] = ALL_STORY_PRESETS.filter(
  (s) => !s.hidden
);

/** Visible opening-rotation candidates from stories 1–5 */
export const OPENING_ROTATION_STORIES: readonly StoryPreset[] =
  STORY_PRESETS.filter((s) => s.inOpeningRotation);

export function getStoryPresetById(
  id: string | null | undefined
): StoryPreset | null {
  if (!id) return null;
  const clean = id.trim().toLowerCase();
  return ALL_STORY_PRESETS.find((s) => s.id === clean) ?? null;
}

export function findMatchingStory(
  activeTrends: Trend[],
  timeWindow: TimeWindowId,
  yMode: AxisMode
): StoryPreset | null {
  const activeIds = new Set(activeTrends.map((t) => t.id));
  for (const story of ALL_STORY_PRESETS) {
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

function getVisibleWindowPoints(trend: Trend, timeWindow?: TimeWindowId) {
  if (!timeWindow || timeWindow === "full") return trend.points;
  const maxYbp =
    timeWindow === "holocene"
      ? 10_000
      : timeWindow === "modern"
        ? yearsSinceYear(1800)
        : yearsSinceYear(1900);
  const visible = trend.points.filter((pt) => pt.yearsBeforePresent <= maxYbp * 1.05);
  return visible.length >= 2 ? visible : trend.points;
}

function formatSimpleMultiplier(startVal: number, endVal: number): string {
  if (startVal <= 0 || endVal <= 0) return "";
  const ratio = endVal / startVal;
  if (ratio >= 1.5) {
    if (ratio >= 1e9) return `×${Math.round(ratio / 1e9)}B`;
    if (ratio >= 1e6) return `×${Math.round(ratio / 1e6)}M`;
    if (ratio >= 1e4) return `×${Math.round(ratio / 1e3)}k`;
    if (ratio >= 10) return `×${Math.round(ratio).toLocaleString("en-US")}`;
    return `×${ratio.toFixed(1).replace(/\.0$/, "")}`;
  }
  if (ratio <= 0.67) {
    const inv = 1 / ratio;
    if (inv >= 10) return `÷${Math.round(inv).toLocaleString("en-US")}`;
    return `÷${inv.toFixed(1).replace(/\.0$/, "")}`;
  }
  return "";
}

function doesZoomInvalidateHeadline(
  headline: string,
  fromWindow: TimeWindowId,
  toWindow: TimeWindowId
): boolean {
  if (fromWindow === toWindow) return false;
  if ((toWindow === "modern" || toWindow === "century") && /2 million years|for almost all of history|for most of history/i.test(headline)) {
    return true;
  }
  if (toWindow === "century" && /\b(1750|1800|1820|1870)\b/.test(headline)) {
    return true;
  }
  return false;
}

export function buildPlainHook(
  activeTrends: Trend[],
  matchedStory: StoryPreset | null = null,
  timeWindow?: TimeWindowId
): string {
  if (matchedStory) {
    const effWindow = timeWindow ?? matchedStory.timeWindow;
    if (!doesZoomInvalidateHeadline(matchedStory.headline, matchedStory.timeWindow, effWindow)) {
      return matchedStory.headline;
    }
    // Zoom invalidated the original deep-time span phrase: build a calm, complete sentence from visible data
    const primary = activeTrends[0];
    if (primary) {
      const pts = getVisibleWindowPoints(primary, effWindow);
      const first = pts[0];
      const last = pts[pts.length - 1];
      const startText = formatValueHuman(first.value, primary.shortUnit);
      const endText = formatValueHuman(last.value, primary.shortUnit);
      const direction = last.value >= first.value ? "rose" : "fell";
      return `From ${first.timeLabel} to ${last.timeLabel.toLowerCase() === "present" ? "today" : last.timeLabel}, ${primary.name} ${direction} from ${startText} to ${endText}.`;
    }
  }
  if (activeTrends.length === 0) {
    return "2 million years of human progress, on one fair scale.";
  }
  const primary = activeTrends[0];
  const pts = getVisibleWindowPoints(primary, timeWindow);
  const first = pts[0];
  const last = pts[pts.length - 1];
  const startText = formatValueHuman(first.value, primary.shortUnit);
  const endText = formatValueHuman(last.value, primary.shortUnit);
  const endTime = last.timeLabel.toLowerCase() === "present" ? "today" : last.timeLabel;
  if (activeTrends.length === 1) {
    const direction = last.value >= first.value ? "rose" : "fell";
    return `${primary.name} ${direction} from ${startText} in ${first.timeLabel} to ${endText} ${endTime}.`;
  }
  const second = activeTrends[1];
  const multA = formatSimpleMultiplier(first.value, last.value);
  const ptsB = getVisibleWindowPoints(second, timeWindow);
  const multB = formatSimpleMultiplier(ptsB[0].value, ptsB[ptsB.length - 1].value);
  if (multA && multB) {
    return `${primary.name} (${multA}) alongside ${second.name} (${multB}) since ${first.timeLabel}.`;
  }
  return `${primary.name} alongside ${second.name}, from ${first.timeLabel} to ${endTime}.`;
}

/**
 * Generates a complete, data-grounded factual summary line shown inside the Sources sheet.
 */
export function buildFactLine(
  activeTrends: Trend[],
  matchedStory: StoryPreset | null = null,
  timeWindow?: TimeWindowId
): string {
  if (
    matchedStory?.factLine &&
    (!timeWindow || !doesZoomInvalidateHeadline(matchedStory.factLine, matchedStory.timeWindow, timeWindow))
  ) {
    return matchedStory.factLine;
  }

  if (activeTrends.length === 0) {
    return "Curated historical data plotted across time.";
  }

  if (activeTrends.length === 1) {
    const t = activeTrends[0];
    const pts = getVisibleWindowPoints(t, timeWindow);
    const first = pts[0];
    const last = pts[pts.length - 1];
    const oom = Math.log10(Math.max(1e-12, last.value) / Math.max(1e-12, first.value));
    return `${t.name} ${formatOomPlain(oom)}, from ${formatValueHuman(first.value, t.shortUnit)} (${first.timeLabel}) to ${formatValueHuman(last.value, t.shortUnit)} (${last.timeLabel}).`;
  }

  if (activeTrends.length === 2) {
    const [a, b] = activeTrends;
    const ptsA = getVisibleWindowPoints(a, timeWindow);
    const ptsB = getVisibleWindowPoints(b, timeWindow);
    const oomA = Math.log10(
      Math.max(1e-12, ptsA[ptsA.length - 1].value) / Math.max(1e-12, ptsA[0].value)
    );
    const oomB = Math.log10(
      Math.max(1e-12, ptsB[ptsB.length - 1].value) / Math.max(1e-12, ptsB[0].value)
    );
    return `${a.name} ${formatOomPlain(oomA)}; ${b.name} ${formatOomPlain(oomB)}.`;
  }

  const sorted = [...activeTrends].sort((a, b) => getOomGain(b) - getOomGain(a));
  const top = sorted[0];
  return `Comparing ${activeTrends.length} trends: ${top.name} leads (${formatOomPlain(getOomGain(top))}).`;
}

/** Backwards-compatible alias kept for legacy imports */
export function buildPlainHeadline(
  activeTrends: Trend[],
  matchedStory: StoryPreset | null = null,
  timeWindow?: TimeWindowId
): string {
  return buildFactLine(activeTrends, matchedStory, timeWindow);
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
  personalHeadline?: boolean;
  headlineAuthor?: string;
  pinnedCallouts?: string[];
  theme?: StoryTheme;
  scaleMode?: "auto" | "linear" | "log";
  showCredit?: boolean;
  remixedFrom?: string;
  heroTrendId?: string | null;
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
    personalHeadline,
    headlineAuthor,
    pinnedCallouts,
    theme = "light",
    scaleMode,
    showCredit = true,
    remixedFrom,
    heroTrendId,
  } = params;

  const trendIds = activeTrends.map((t) => t.id);
  const heroDiffersFromPreset =
    Boolean(heroTrendId) &&
    Boolean(matchedStory?.accentTrendId) &&
    heroTrendId !== matchedStory?.accentTrendId;
  const hasOverrides =
    Boolean(customHook) ||
    Boolean(customHeadline) ||
    Boolean(remixedFrom) ||
    Boolean(scaleMode && scaleMode !== "auto") ||
    showCredit === false ||
    heroDiffersFromPreset ||
    Object.values(yOffsets).some((v) => v !== 0) ||
    Math.abs(yRatio - 1.0) > 0.02 ||
    (matchedStory ? Math.abs(p - matchedStory.p) > 0.02 : false);

  const presetId = matchedStory && !hasOverrides ? matchedStory.id : undefined;
  const id =
    presetId ??
    hashStoryKey({
      trendIds,
      timeWindow,
      yMode,
      p,
      yOffsets: {
        ...yOffsets,
        ...(scaleMode && scaleMode !== "auto" ? { [`__sc_${scaleMode}`]: 1 } : {}),
        ...(customHeadline || customHook
          ? {
              [`__h_${(customHeadline || customHook || "").trim().slice(0, 32)}`]: 1,
            }
          : {}),
      },
    });

  const singleHeadline =
    customHook?.trim() ||
    customHeadline?.trim() ||
    buildPlainHook(activeTrends, matchedStory, timeWindow);
  const factLine = buildFactLine(activeTrends, matchedStory, timeWindow);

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
    accentTrendId:
      heroTrendId ?? matchedStory?.accentTrendId ?? activeTrends[0]?.id,
    pinnedTrendIds,
    yOffsets,
    timeWindow,
    p,
    yMode,
    yRatio,
    hook: singleHeadline,
    headline: singleHeadline,
    personalHeadline: personalHeadline || undefined,
    headlineAuthor: personalHeadline ? headlineAuthor || "Reader's take" : undefined,
    factLine,
    frameLine: matchedStory?.frameLine ?? DEFAULT_FRAME_LINE,
    pinnedCallouts,
    inflection: matchedStory?.inflection,
    keyMoment: matchedStory?.keyMoment,
    showMilestoneStems: matchedStory?.showMilestoneStems,
    showAreaFill: matchedStory?.showAreaFill,
    scaleMode: scaleMode && scaleMode !== "auto" ? scaleMode : undefined,
    theme,
    showCredit,
    source: matchedStory ? "human" : "template",
    remixedFrom,
  };
}
