import type { GuessCardOverlay, Trend } from "../types/trend";
import { formatValueHuman } from "./formatters";
import { interpolateTrendValueAtYbp } from "./lifetimeStats";

/** Hide the last 300 years of history for "Guess the curve" */
export const GUESS_CUTOFF_YBP = 300;

export interface GuessScoreResult {
  errorOom: number;
  direction: "under" | "over" | "spot_on";
  trueEndValue: number;
  guessEndValue: number;
  hook: string;
  headline: string;
  overlay: GuessCardOverlay;
}

/**
 * Computes the user's prediction error in orders of magnitude (log10 units)
 * strictly from the dataset's actual present value vs. their drawn endpoint.
 */
export function computeGuessScore(params: {
  trend: Trend;
  guessPoints: Array<{ yearsBeforePresent: number; value: number }>;
  cutoffYbp?: number;
}): GuessScoreResult {
  const { trend, guessPoints, cutoffYbp = GUESS_CUTOFF_YBP } = params;
  const trueEndValue = Math.max(
    1e-12,
    trend.points[trend.points.length - 1]?.value ?? 1
  );

  // Ensure guessPoints starts cleanly at the cutoff anchor value
  const anchorValue = interpolateTrendValueAtYbp(trend, cutoffYbp);
  const sortedGuess = [...guessPoints]
    .filter((pt) => Number.isFinite(pt.value) && pt.value > 0)
    .sort((a, b) => b.yearsBeforePresent - a.yearsBeforePresent);

  const normalizedPoints: Array<{ yearsBeforePresent: number; value: number }> = [
    { yearsBeforePresent: cutoffYbp, value: anchorValue },
    ...sortedGuess.filter((pt) => pt.yearsBeforePresent < cutoffYbp),
  ];

  const lastGuess = normalizedPoints[normalizedPoints.length - 1];
  const guessEndValue = Math.max(1e-12, lastGuess?.value ?? anchorValue);

  const signedDiff = Math.log10(trueEndValue) - Math.log10(guessEndValue);
  const errorOom = Number(Math.abs(signedDiff).toFixed(1));
  const direction: "under" | "over" | "spot_on" =
    errorOom < 0.35 ? "spot_on" : signedDiff > 0 ? "under" : "over";

  const oomLabel = errorOom === 1 ? "order" : "orders";
  const hook =
    direction === "spot_on"
      ? `I nailed ${trend.name} within ${errorOom} ${oomLabel} of magnitude!`
      : `I was off by ${errorOom} ${oomLabel} of magnitude on ${trend.name}.`;

  const dirPhrase =
    direction === "under"
      ? "underestimated"
      : direction === "over"
        ? "overestimated"
        : "matched";

  const headline = `I ${dirPhrase} the last ${cutoffYbp} years: guessed ${formatValueHuman(guessEndValue, trend.shortUnit)} vs. actual ${formatValueHuman(trueEndValue, trend.shortUnit)}.`;

  return {
    errorOom,
    direction,
    trueEndValue,
    guessEndValue,
    hook,
    headline,
    overlay: {
      trendId: trend.id,
      cutoffYbp,
      guessPoints: normalizedPoints,
      errorOom,
      direction,
      trueEndValue,
      guessEndValue,
    },
  };
}
