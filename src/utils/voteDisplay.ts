export const MIN_VOTES_FOR_PERCENTAGES = 20;

export function formatVoteCount(count: number): string {
  const n = Math.max(0, Math.round(count));
  return `${n.toLocaleString("en-US")} ${n === 1 ? "vote" : "votes"}`;
}

export function formatTakeCount(count: number): string {
  const n = Math.max(0, Math.round(count));
  return `${n.toLocaleString("en-US")} ${n === 1 ? "take" : "takes"}`;
}

export function shouldShowReactionPercentages(totalVotes: number): boolean {
  return totalVotes >= MIN_VOTES_FOR_PERCENTAGES;
}

export function formatReactionSummaryLine(params: {
  loaded: boolean;
  userReaction: "hope" | "worry" | null;
  total: number;
  hopePct: number;
  worryPct: number;
  takesCount: number;
}): string {
  if (!params.loaded) {
    return "Loading community views…";
  }

  const takesSuffix =
    params.takesCount > 0
      ? ` · ${formatTakeCount(params.takesCount)} on this curve`
      : "";

  if (!params.userReaction) {
    return params.takesCount > 0
      ? `Answer to see what others think${takesSuffix}`
      : "Answer to see what others think · Be the first to share your take";
  }

  if (!shouldShowReactionPercentages(params.total)) {
    const votePart =
      params.total > 0 ? ` · ${formatVoteCount(params.total)}` : "";
    return `You're one of the first to answer${votePart}${takesSuffix}`;
  }

  return `${params.hopePct}% hope · ${params.worryPct}% worry (${formatVoteCount(params.total)})${takesSuffix}`;
}

export function getVoteToTakePrompt(reaction: "hope" | "worry"): {
  label: string;
  stance: "optimistic" | "worried";
} {
  if (reaction === "hope") {
    return { label: "Why hope? Add your take →", stance: "optimistic" };
  }
  return { label: "Why worry? Add your take →", stance: "worried" };
}

export function applyCoachMultiplierFix(
  draft: string,
  fix: { wrongText: string; rightText: string }
): string {
  if (!fix.wrongText) return draft;
  const idx = draft.indexOf(fix.wrongText);
  if (idx >= 0) {
    return (
      draft.slice(0, idx) +
      fix.rightText +
      draft.slice(idx + fix.wrongText.length)
    );
  }
  const escaped = fix.wrongText.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return draft.replace(new RegExp(escaped, "i"), fix.rightText);
}

/**
 * WP11: Finds the top Hope (optimistic) and Worry (worried) takes on a curve
 * for the Split Card ("Two takes") feature. Returns null unless both stances exist.
 */
export function findOpposingTakesPair<
  T extends { id: string; stance?: string; likes: number; text: string; authorName: string }
>(takes: T[]): { hope: T; worry: T } | null {
  const hopeTakes = takes
    .filter((t) => t.stance === "optimistic")
    .sort((a, b) => b.likes - a.likes);
  const worryTakes = takes
    .filter((t) => t.stance === "worried")
    .sort((a, b) => b.likes - a.likes);
  if (hopeTakes.length === 0 || worryTakes.length === 0) return null;
  return { hope: hopeTakes[0], worry: worryTakes[0] };
}
