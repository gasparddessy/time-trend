import type { Trend } from "../types/trend";
import { formatValueHuman } from "./formatters";

export interface LiveGrowthRate {
  trendId: string;
  trendName: string;
  shortUnit: string;
  color: string;
  /** Units added per second derived strictly from the dataset's latest historical segment */
  perSecond: number;
  labelVerb: string;
}

const SECONDS_PER_YEAR = 365.25 * 24 * 3600;

/**
 * Computes a dataset-grounded real-time growth rate from the latest segment of the active trends
 * (skipping flat ceiling curves like Apollo 10 speed or Tsar Bomba yield where delta == 0).
 */
export function computeLiveGrowthRate(
  activeTrends: Trend[]
): LiveGrowthRate | null {
  for (const trend of activeTrends) {
    if (trend.points.length < 2) continue;
    const prev = trend.points[trend.points.length - 2];
    const last = trend.points[trend.points.length - 1];
    const deltaVal = last.value - prev.value;
    const deltaYears = prev.yearsBeforePresent - last.yearsBeforePresent;
    if (deltaVal <= 0 || deltaYears <= 0) continue;

    const perSecond = deltaVal / (deltaYears * SECONDS_PER_YEAR);
    if (!Number.isFinite(perSecond) || perSecond <= 0) continue;

    let labelVerb = "added";
    if (trend.id === "global_population") labelVerb = "gained";
    else if (trend.id === "global_gdp") labelVerb = "produced";
    else if (trend.id === "stored_information") labelVerb = "created";

    return {
      trendId: trend.id,
      trendName: trend.name,
      shortUnit: trend.shortUnit,
      color: trend.color,
      perSecond,
      labelVerb,
    };
  }
  return null;
}

/**
 * Phase 10 Part C (Issue #7): Per-dataset natural English sentence templates.
 */
export function formatLiveGrowthLine(
  rate: LiveGrowthRate,
  elapsedSeconds: number
): string {
  const gained = rate.perSecond * Math.max(1, elapsedSeconds);
  const formatted =
    gained < 1000
      ? `~${Math.max(1, Math.round(gained)).toLocaleString("en-US")} ${rate.shortUnit}`
      : `~${formatValueHuman(gained, rate.shortUnit)}`;

  switch (rate.trendId) {
    case "global_population":
      return `Since you opened this page, Earth's population grew by ${formatted}.`;
    case "global_gdp":
      return `Since you opened this page, the world economy produced ${formatted} in new output.`;
    case "stored_information":
      return `Since you opened this page, humanity created ${formatted} of new information.`;
    case "livestock_population":
      return `Since you opened this page, global farm animal herds added ${formatted}.`;
    case "global_energy":
      return `Since you opened this page, world primary power capacity grew by ${formatted}.`;
    case "farthest_reach":
      return `Since you opened this page, Voyager 1 travelled ${formatted} farther from Earth.`;
    case "artificial_light":
      return `Since you opened this page, an hour of work bought ${formatted} more light.`;
    default:
      return `Since you opened this page, ${rate.trendName} ${rate.labelVerb} ${formatted}.`;
  }
}
