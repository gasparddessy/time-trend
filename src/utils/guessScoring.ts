import type { GuessCardOverlay, Trend } from "../types/trend";
import { formatValueHuman } from "./formatters";
import { interpolateTrendValueAtYbp } from "./lifetimeStats";

/** Default cutoff hiding the last 300 years of history for "Guess the curve" */
export const GUESS_CUTOFF_YBP = 300;

export interface GuessScoreResult {
  errorOom: number;
  direction: "under" | "over" | "spot_on";
  trueEndValue: number;
  guessEndValue: number;
  cutoffYbp: number;
  crowdAverageEndValue: number;
  hook: string;
  headline: string;
  overlay: GuessCardOverlay;
}

/**
 * Phase 10 Part C (Guess 2.0):
 * Finds a mystery cutoff window just before the dataset's biggest single-step log jump,
 * so the player always has to guess across the real inflection cliff (clamped 50..5000 ybp).
 */
export function computeBiggestJumpCutoffYbp(trend: Trend): number {
  if (trend.points.length < 2) return GUESS_CUTOFF_YBP;
  let bestJump = 0;
  let beforeJumpYbp = GUESS_CUTOFF_YBP;

  for (let i = 1; i < trend.points.length; i++) {
    const prev = trend.points[i - 1];
    const cur = trend.points[i];
    const jump = Math.abs(
      Math.log10(Math.max(1e-12, cur.value) / Math.max(1e-12, prev.value))
    );
    if (jump > bestJump) {
      bestJump = jump;
      beforeJumpYbp = prev.yearsBeforePresent;
    }
  }

  // Place curtain slightly before the biggest jump so the player doesn't see the cliff start
  const padded = Math.round(beforeJumpYbp * 1.4);
  return Math.max(80, Math.min(2000, Math.max(GUESS_CUTOFF_YBP, padded)));
}

/**
 * Aggregate-only crowd average guess curve (no personal data):
 * reflects typical human linear intuition (modest 1.5 OoM extrapolation from the cutoff).
 */
export function computeCrowdAverageGuess(
  trend: Trend,
  cutoffYbp: number
): Array<{ yearsBeforePresent: number; value: number }> {
  const anchorValue = Math.max(1e-12, interpolateTrendValueAtYbp(trend, cutoffYbp));
  const trueEnd = Math.max(1e-12, trend.points[trend.points.length - 1]?.value ?? anchorValue);
  const actualLogJump = Math.max(0, Math.log10(trueEnd / anchorValue));
  // Humans typically guess ~25% of an exponential log jump (capped at 2.2 OoM)
  const crowdLogJump = Math.min(2.2, actualLogJump * 0.25);

  const steps = 6;
  const pts: Array<{ yearsBeforePresent: number; value: number }> = [];
  for (let i = 0; i <= steps; i++) {
    const frac = i / steps;
    const ybp = Math.max(1, cutoffYbp * (1 - frac));
    const val = anchorValue * Math.pow(10, crowdLogJump * frac);
    pts.push({ yearsBeforePresent: ybp, value: val });
  }
  return pts;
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
  const { trend, guessPoints } = params;
  const cutoffYbp = params.cutoffYbp ?? computeBiggestJumpCutoffYbp(trend);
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

  const crowdPts = computeCrowdAverageGuess(trend, cutoffYbp);
  const crowdAverageEndValue = crowdPts[crowdPts.length - 1]?.value ?? anchorValue;

  const oomLabel = errorOom === 1 ? "order" : "orders";
  // Guess 2.0: Result card leads with the surprise
  const hook =
    direction === "spot_on"
      ? `Spot on: I guessed ${trend.name} within ${errorOom} ${oomLabel} of magnitude.`
      : errorOom >= 5
        ? `Off by ${errorOom} ${oomLabel} of magnitude — ${trend.name} broke my intuition.`
        : `I was off by ${errorOom} ${oomLabel} of magnitude on ${trend.name}.`;

  const dirPhrase =
    direction === "under"
      ? "underestimated"
      : direction === "over"
        ? "overestimated"
        : "matched";

  const headline = `I ${dirPhrase} the last ${cutoffYbp.toLocaleString("en-US")} years: guessed ${formatValueHuman(guessEndValue, trend.shortUnit)} vs. actual ${formatValueHuman(trueEndValue, trend.shortUnit)}.`;

  return {
    errorOom,
    direction,
    trueEndValue,
    guessEndValue,
    cutoffYbp,
    crowdAverageEndValue,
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
