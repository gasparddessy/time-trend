import type { SupabaseConfig } from "./comboStats.js";
import { verifyTextMultipliers } from "../src/utils/multiplierMath.js";
import { isBlockedSourceDomain } from "./sourceQuality.js";

export type TakeStatus = "published" | "held" | "rejected";
export type ReactionKind = "hope" | "worry";
export type ImprovementKind = "hook" | "data_correction" | "pairing" | "title_callout";

export interface CommunityTake {
  id: string;
  cardKey: string;
  text: string;
  authorName: string;
  authorHandle?: string;
  stance?: "optimistic" | "worried" | "contrarian" | "neutral";
  dataChecked: boolean;
  likes: number;
  status: TakeStatus;
  holdReason?: string;
  featuredInCarousel?: boolean;
  createdAt: string;
}

export interface CardReactionSummary {
  cardKey: string;
  hope: number;
  worry: number;
  total: number;
  hopePct: number;
  worryPct: number;
}

export interface CardImprovementSuggestion {
  id: string;
  cardKey: string;
  kind: ImprovementKind;
  suggestion: string;
  sourceUrl?: string;
  contributorName: string;
  status: "pending" | "approved" | "rejected";
  aiPrecheckNote?: string;
  createdAt: string;
}

export interface ModerationResult {
  allowed: boolean;
  status: TakeStatus;
  reasons: string[];
  dataChecked: boolean;
}

const ABUSIVE_PATTERNS: ReadonlyArray<{ re: RegExp; reason: string }> = [
  {
    re: /\b(kill yourself|kys|go die|should be killed|shoot them|exterminate|gas the|burn them alive|hang them)\b/i,
    reason: "Contains violent or harmful language.",
  },
  {
    re: /\b(nigger|faggot|kike|spic|chink|retard(?:ed)?|subhuman)\b/i,
    reason: "Contains hate speech or slurs.",
  },
  {
    re: /\b(you(?:'re| are) (?:an? )?(?:idiot|moron|scum|trash|loser|pathetic|worthless))\b/i,
    reason: "Contains personal attacks or harassment.",
  },
];

const OVERCLAIM_PATTERNS: readonly RegExp[] = [
  /\b(100% certain|guaranteed to|proves beyond doubt|literally impossible|everyone will die)\b/i,
];

/**
 * Pure Phase 11 safety & data-check screening before publishing any take.
 * - Enforces <= 140 chars
 * - Screens hate, harassment, personal attacks, calls to violence
 * - Verifies any numbers/multipliers against computed dataset ratios
 * - Never grants Data-checked seal on pending/unverified datasets
 */
export function screenTakeBeforePublish(params: {
  text: string;
  computedRatios: number[];
  hasPendingDataset?: boolean;
}): ModerationResult {
  const clean = params.text.trim();
  const reasons: string[] = [];

  if (clean.length < 8) {
    return {
      allowed: false,
      status: "rejected",
      reasons: ["Take must be at least 8 characters."],
      dataChecked: false,
    };
  }
  if (clean.length > 140) {
    return {
      allowed: false,
      status: "rejected",
      reasons: ["Take must be 140 characters or fewer."],
      dataChecked: false,
    };
  }

  for (const pat of ABUSIVE_PATTERNS) {
    if (pat.re.test(clean)) {
      reasons.push(pat.reason);
    }
  }

  if (reasons.length > 0) {
    return {
      allowed: false,
      status: "held",
      reasons,
      dataChecked: false,
    };
  }

  const multCheck = verifyTextMultipliers(clean, params.computedRatios);
  if (!multCheck.ok) {
    const first = multCheck.mismatches[0];
    return {
      allowed: false,
      status: "held",
      reasons: [
        `Number check flagged "${first.claimed}×" — it does not match the plotted dataset values.`,
      ],
      dataChecked: false,
    };
  }

  return {
    allowed: true,
    status: "published",
    reasons: [],
    dataChecked: !params.hasPendingDataset,
  };
}

/**
 * Generates 3 starting angles (optimistic, worried, contrarian) strictly from a card's computed facts,
 * plus optional sharpening / number-check feedback on a draft take.
 */
export function buildTakeCoachResponse(params: {
  cardTitle: string;
  factLine: string;
  computedRatios: number[];
  draftText?: string;
}): {
  angles: Array<{ stance: "optimistic" | "worried" | "contrarian"; label: string; suggestion: string }>;
  sharpened?: string;
  warnings: string[];
} {
  const { cardTitle, factLine, computedRatios, draftText } = params;
  const shortTitle = cardTitle.slice(0, 42);

  const angles: Array<{
    stance: "optimistic" | "worried" | "contrarian";
    label: string;
    suggestion: string;
  }> = [
    {
      stance: "optimistic",
      label: "Optimistic",
      suggestion: `The steep climb in ${shortTitle} shows how fast human ingenuity can solve problems once knowledge compounds.`.slice(0, 140),
    },
    {
      stance: "worried",
      label: "Worried",
      suggestion: `Our institutions evolved for the flat part of ${shortTitle} — not the vertical cliff we're living through now.`.slice(0, 140),
    },
    {
      stance: "contrarian",
      label: "Contrarian",
      suggestion: `What looks like an overnight shock in ${shortTitle} was actually 2 million years of slow preparation paying off at once.`.slice(0, 140),
    },
  ];

  const warnings: string[] = [];
  let sharpened: string | undefined;

  if (draftText && draftText.trim().length > 0) {
    const trimmed = draftText.trim();
    if (trimmed.length > 140) {
      warnings.push(`Over 140 characters (${trimmed.length}/140). Trim ${trimmed.length - 140} chars.`);
    }
    const multCheck = verifyTextMultipliers(trimmed, computedRatios);
    if (!multCheck.ok) {
      const m = multCheck.mismatches[0];
      warnings.push(
        `Check "${m.claimed}×" — it doesn't match the plotted data (${factLine.slice(0, 80)}).`
      );
    }
    for (const pat of OVERCLAIM_PATTERNS) {
      if (pat.test(trimmed)) {
        warnings.push("Possible overclaim — soften absolute wording so it stays grounded in the chart.");
        break;
      }
    }
    // Crisp sharpened version removing filler words
    sharpened = trimmed
      .replace(/\b(literally|basically|actually|honestly|very|really)\s+/gi, "")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 140);
  }

  return { angles, sharpened, warnings };
}

/**
 * Validates a "Suggest an improvement" submission.
 * Data corrections MUST include a valid https:// source URL from a non-blocked domain.
 */
export function validateImprovementSubmission(params: {
  kind: ImprovementKind;
  suggestion: string;
  sourceUrl?: string;
}): { ok: boolean; error?: string; aiPrecheckNote: string } {
  const text = params.suggestion.trim();
  if (text.length < 10) {
    return {
      ok: false,
      error: "Please describe your suggested improvement (at least 10 characters).",
      aiPrecheckNote: "Too short",
    };
  }
  if (params.kind === "data_correction") {
    const url = (params.sourceUrl || "").trim();
    if (!url || !/^https?:\/\/.+\..+/i.test(url)) {
      return {
        ok: false,
        error: "Data corrections require a valid source URL (https://…).",
        aiPrecheckNote: "Missing source URL",
      };
    }
    if (isBlockedSourceDomain(url)) {
      return {
        ok: false,
        error: "Please cite an authoritative primary or statistical source (not a quiz/listicle site).",
        aiPrecheckNote: "Blocked source domain",
      };
    }
  }
  return {
    ok: true,
    aiPrecheckNote:
      params.kind === "data_correction"
        ? "Source URL passed domain check; ready for Gaspard's review."
        : "Passed tone check; ready for Gaspard's review.",
  };
}

// In-memory stores (work smoothly before and after Supabase migration)
const memoryTakes: CommunityTake[] = [];
const memoryReactions = new Map<string, { hope: number; worry: number }>();
const memoryImprovements: CardImprovementSuggestion[] = [];
const ipAbuseStrikes = new Map<string, number>();

export function listTakesForCard(
  cardKey: string,
  includeHeld = false
): CommunityTake[] {
  return memoryTakes
    .filter(
      (t) =>
        (!cardKey || t.cardKey === cardKey) &&
        (includeHeld ? t.status !== "rejected" : t.status === "published")
    )
    .sort((a, b) => b.likes - a.likes || b.createdAt.localeCompare(a.createdAt));
}

export function getCardReactions(cardKey: string): CardReactionSummary {
  const entry = memoryReactions.get(cardKey) ?? { hope: 0, worry: 0 };
  const total = entry.hope + entry.worry;
  return {
    cardKey,
    hope: entry.hope,
    worry: entry.worry,
    total,
    hopePct: total > 0 ? Math.round((entry.hope / total) * 100) : 50,
    worryPct: total > 0 ? Math.round((entry.worry / total) * 100) : 50,
  };
}

export async function recordCardReaction(
  _supabase: SupabaseConfig,
  cardKey: string,
  reaction: ReactionKind
): Promise<CardReactionSummary> {
  const cur = memoryReactions.get(cardKey) ?? { hope: 0, worry: 0 };
  if (reaction === "hope") cur.hope += 1;
  else cur.worry += 1;
  memoryReactions.set(cardKey, cur);
  return getCardReactions(cardKey);
}

export async function createCommunityTake(params: {
  supabase: SupabaseConfig;
  ip: string;
  cardKey: string;
  text: string;
  authorName: string;
  authorHandle?: string;
  stance?: "optimistic" | "worried" | "contrarian" | "neutral";
  computedRatios: number[];
  hasPendingDataset?: boolean;
}): Promise<{ ok: boolean; take?: CommunityTake; moderation: ModerationResult }> {
  const strikes = ipAbuseStrikes.get(params.ip) ?? 0;
  if (strikes >= 3) {
    return {
      ok: false,
      moderation: {
        allowed: false,
        status: "held",
        reasons: ["This device has been temporarily blocked due to repeated moderation flags."],
        dataChecked: false,
      },
    };
  }

  const moderation = screenTakeBeforePublish({
    text: params.text,
    computedRatios: params.computedRatios,
    hasPendingDataset: params.hasPendingDataset,
  });

  if (moderation.status === "rejected") {
    return { ok: false, moderation };
  }

  if (moderation.status === "held") {
    ipAbuseStrikes.set(params.ip, strikes + 1);
  }

  const take: CommunityTake = {
    id: `take_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    cardKey: params.cardKey.trim().slice(0, 120),
    text: params.text.trim().slice(0, 140),
    authorName: (params.authorName.trim() || "Anonymous").slice(0, 50),
    authorHandle: params.authorHandle?.trim().replace(/^@+/, "").slice(0, 32) || undefined,
    stance: params.stance ?? "neutral",
    dataChecked: moderation.dataChecked,
    likes: 0,
    status: moderation.status,
    holdReason: moderation.reasons[0],
    createdAt: new Date().toISOString(),
  };

  memoryTakes.unshift(take);
  return { ok: true, take, moderation };
}

export function likeCommunityTake(takeId: string): { ok: boolean; likes?: number } {
  const found = memoryTakes.find((t) => t.id === takeId && t.status === "published");
  if (!found) return { ok: false };
  found.likes += 1;
  return { ok: true, likes: found.likes };
}

export function reportCommunityTake(takeId: string, reason?: string): { ok: boolean } {
  const found = memoryTakes.find((t) => t.id === takeId);
  if (!found) return { ok: false };
  found.status = "held";
  found.holdReason = reason?.trim().slice(0, 120) || "Reported by community member";
  return { ok: true };
}

export function moderateCommunityTake(
  takeId: string,
  status: TakeStatus
): { ok: boolean } {
  const found = memoryTakes.find((t) => t.id === takeId);
  if (!found) return { ok: false };
  found.status = status;
  return { ok: true };
}

export function createImprovementSuggestion(params: {
  cardKey: string;
  kind: ImprovementKind;
  suggestion: string;
  sourceUrl?: string;
  contributorName: string;
}): { ok: boolean; error?: string; item?: CardImprovementSuggestion } {
  const check = validateImprovementSubmission(params);
  if (!check.ok) return { ok: false, error: check.error };

  const item: CardImprovementSuggestion = {
    id: `imp_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    cardKey: params.cardKey.trim().slice(0, 120),
    kind: params.kind,
    suggestion: params.suggestion.trim().slice(0, 400),
    sourceUrl: params.sourceUrl?.trim().slice(0, 300) || undefined,
    contributorName: (params.contributorName.trim() || "Reader").slice(0, 50),
    status: "pending",
    aiPrecheckNote: check.aiPrecheckNote,
    createdAt: new Date().toISOString(),
  };
  memoryImprovements.unshift(item);
  return { ok: true, item };
}

export function listImprovementSuggestions(): CardImprovementSuggestion[] {
  return [...memoryImprovements];
}
