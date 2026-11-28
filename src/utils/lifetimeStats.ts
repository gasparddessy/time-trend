import type { Trend } from "../types/trend";
import { formatValueHuman } from "./formatters";

export interface TrendLifetimeBreakdown {
  trendId: string;
  trendName: string;
  color: string;
  shortUnit: string;
  valueAtBirth: number;
  currentValue: number;
  startValue: number;
  /** Percentage of total linear change from start -> Present that happened since birthYear */
  linearGrowthSharePct: number;
  /** Percentage of total log10 (order-of-magnitude) change that happened since birthYear */
  logGrowthSharePct: number;
  /** Factor increase during lifetime (currentValue / valueAtBirth) */
  multiplierSinceBirth: number;
}

export interface LifetimeSummary {
  birthYear: number;
  birthYbp: number;
  breakdowns: TrendLifetimeBreakdown[];
  primary: TrendLifetimeBreakdown | null;
  hook: string;
  headline: string;
}

/**
 * Log-linearly interpolates a dataset's value at a specific `yearsBeforePresent`.
 * Assumes `trend.points` is sorted oldest (largest ybp) to newest (smallest ybp).
 */
export function interpolateTrendValueAtYbp(trend: Trend, ybp: number): number {
  const pts = trend.points;
  if (pts.length === 0) return 1;
  if (pts.length === 1) return pts[0].value;
  if (ybp >= pts[0].yearsBeforePresent) return pts[0].value;
  if (ybp <= pts[pts.length - 1].yearsBeforePresent) {
    return pts[pts.length - 1].value;
  }

  for (let i = 0; i < pts.length - 1; i++) {
    const older = pts[i];
    const newer = pts[i + 1];
    if (ybp <= older.yearsBeforePresent && ybp >= newer.yearsBeforePresent) {
      const span = older.yearsBeforePresent - newer.yearsBeforePresent;
      if (span <= 0) return newer.value;
      // Interpolate linearly in calendar years and logarithmically in value (exponential growth between eras)
      const t = (older.yearsBeforePresent - ybp) / span;
      const logA = Math.log10(Math.max(1e-12, older.value));
      const logB = Math.log10(Math.max(1e-12, newer.value));
      return Math.pow(10, logA + (logB - logA) * t);
    }
  }
  return pts[pts.length - 1].value;
}

/**
 * Computes exact, dataset-grounded lifetime statistics for a given birth year.
 */
export function computeLifetimeSummary(
  activeTrends: Trend[],
  birthYear: number,
  currentYear = new Date().getFullYear()
): LifetimeSummary {
  const safeBirth = Math.max(1900, Math.min(currentYear - 1, Math.round(birthYear)));
  const birthYbp = Math.max(1, currentYear - safeBirth);

  const breakdowns: TrendLifetimeBreakdown[] = activeTrends
    .filter((t) => t.points.length >= 2)
    .map((trend) => {
      const startValue = Math.max(1e-12, trend.points[0].value);
      const currentValue = Math.max(
        1e-12,
        trend.points[trend.points.length - 1].value
      );
      const valueAtBirth = Math.max(
        1e-12,
        interpolateTrendValueAtYbp(trend, birthYbp)
      );

      const linearTotal = currentValue - startValue;
      const linearSinceBirth = currentValue - valueAtBirth;
      const linearGrowthSharePct =
        linearTotal > 0
          ? Math.max(0, Math.min(100, Math.round((linearSinceBirth / linearTotal) * 100)))
          : 0;

      const logTotal = Math.log10(currentValue / startValue);
      const logSinceBirth = Math.log10(currentValue / valueAtBirth);
      const logGrowthSharePct =
        logTotal > 0.001
          ? Math.max(0, Math.min(100, Math.round((logSinceBirth / logTotal) * 100)))
          : 0;

      const multiplierSinceBirth = currentValue / valueAtBirth;

      return {
        trendId: trend.id,
        trendName: trend.name,
        color: trend.color,
        shortUnit: trend.shortUnit,
        valueAtBirth,
        currentValue,
        startValue,
        linearGrowthSharePct,
        logGrowthSharePct,
        multiplierSinceBirth,
      };
    });

  // Pick the curve with the most meaningful lifetime share to headline
  const primary =
    [...breakdowns].sort(
      (a, b) => b.linearGrowthSharePct - a.linearGrowthSharePct
    )[0] ?? null;

  if (!primary) {
    return {
      birthYear: safeBirth,
      birthYbp,
      breakdowns,
      primary: null,
      hook: `My lifetime on Humanity Curve (${safeBirth}–Present).`,
      headline: "Select a dataset to see how much changed while you were alive.",
    };
  }

  const pct = primary.linearGrowthSharePct;
  const hook =
    pct >= 1
      ? `${pct}% of ${primary.trendName}'s growth happened while I was alive.`
      : `${primary.trendName} reached its peak before ${safeBirth} — holding at ${formatValueHuman(primary.currentValue, primary.shortUnit)}.`;

  const multStr =
    primary.multiplierSinceBirth >= 1.05
      ? ` (${primary.multiplierSinceBirth >= 100 ? `${Math.round(primary.multiplierSinceBirth).toLocaleString("en-US")}×` : `${primary.multiplierSinceBirth.toFixed(1).replace(/\.0$/, "")}×`} since ${safeBirth})`
      : "";

  const headline = `Born in ${safeBirth}: from ${formatValueHuman(primary.valueAtBirth, primary.shortUnit)} to ${formatValueHuman(primary.currentValue, primary.shortUnit)}${multStr}.`;

  return {
    birthYear: safeBirth,
    birthYbp,
    breakdowns,
    primary,
    hook,
    headline,
  };
}
