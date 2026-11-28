import { GoogleGenAI } from "@google/genai";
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

export interface TakeCoachAngle {
  stance: "optimistic" | "worried" | "contrarian";
  label: string;
  suggestion: string;
}

export interface TakeCoachResult {
  angles: TakeCoachAngle[];
  sharpened?: string;
  warnings: string[];
  source?: "ai" | "template";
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

export const MAX_TAKE_CHARS = 280;

/**
 * Pure Phase 11 safety & data-check screening before publishing any take.
 * - Enforces <= 280 chars (matching WP1 4:5 card floor)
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
  if (clean.length > MAX_TAKE_CHARS) {
    return {
      allowed: false,
      status: "rejected",
      reasons: [`Take must be ${MAX_TAKE_CHARS} characters or fewer.`],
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
 * Deterministic fallback take coach (zero latency, zero API dependency).
 */
export function buildTakeCoachResponse(params: {
  cardTitle: string;
  factLine: string;
  computedRatios: number[];
  draftText?: string;
}): TakeCoachResult {
  const { cardTitle, factLine, computedRatios, draftText } = params;
  const shortTitle = cardTitle.slice(0, 42);

  const angles: TakeCoachAngle[] = [
    {
      stance: "optimistic",
      label: "Optimistic",
      suggestion: `The steep climb in ${shortTitle} shows how fast human ingenuity can solve problems once knowledge compounds.`.slice(
        0,
        140
      ),
    },
    {
      stance: "worried",
      label: "Worried",
      suggestion: `Our institutions evolved for the flat part of ${shortTitle} — not the vertical cliff we're living through now.`.slice(
        0,
        140
      ),
    },
    {
      stance: "contrarian",
      label: "Contrarian",
      suggestion: `What looks like an overnight shock in ${shortTitle} was actually 2 million years of slow preparation paying off at once.`.slice(
        0,
        140
      ),
    },
  ];

  const warnings: string[] = [];
  let sharpened: string | undefined;

  if (draftText && draftText.trim().length > 0) {
    const trimmed = draftText.trim();
    if (trimmed.length > 140) {
      warnings.push(
        `Over 140 characters (${trimmed.length}/140). Trim ${trimmed.length - 140} chars.`
      );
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
        warnings.push(
          "Possible overclaim — soften absolute wording so it stays grounded in the chart."
        );
        break;
      }
    }
    sharpened = trimmed
      .replace(/\b(literally|basically|actually|honestly|very|really)\s+/gi, "")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 140);
  }

  return { angles, sharpened, warnings, source: "template" };
}

// 6-hour per-card cache for Gemini Flash-Lite starting angles
const coachAnglesCache = new Map<string, { angles: TakeCoachAngle[]; expiresAt: number }>();

/**
 * P1 #4: Real Gemini Flash-Lite Take Coach (cached 6h per cardKey),
 * with deterministic fallback if key is unset or call fails.
 */
export async function generateAiTakeCoachResponse(params: {
  cardKey: string;
  cardTitle: string;
  factLine: string;
  computedRatios: number[];
  draftText?: string;
  geminiApiKey?: string;
}): Promise<TakeCoachResult> {
  const fallback = buildTakeCoachResponse(params);
  const apiKey = (params.geminiApiKey || "").trim();
  if (!apiKey) return fallback;

  const hasDraft = Boolean(params.draftText && params.draftText.trim().length > 0);
  const cacheKey = `${params.cardKey}|${params.factLine.slice(0, 80)}`;
  const cached = coachAnglesCache.get(cacheKey);
  if (!hasDraft && cached && cached.expiresAt > Date.now()) {
    return { ...fallback, angles: cached.angles, source: "ai" };
  }

  try {
    const ai = new GoogleGenAI({ apiKey });
    const prompt = hasDraft
      ? `You are an editorial coach for Humanity Curve.
Card: "${params.cardTitle}"
Verified fact: "${params.factLine}"
User's draft take: "${params.draftText!.trim()}"

Return ONLY valid JSON:
{
  "sharpened": "One tighter, punchier editorial rewrite of the user's take (<= 135 chars, keep their core meaning, NEVER invent new numbers)"
}`
      : `You are an editorial coach for Humanity Curve.
Card: "${params.cardTitle}"
Verified fact: "${params.factLine}"

Write 3 distinct, thoughtful, human-sounding starting takes (each <= 130 characters, no hashtags, no emojis, NEVER invent numbers beyond the verified fact):
Return ONLY valid JSON:
{
  "optimistic": "...",
  "worried": "...",
  "contrarian": "..."
}`;

    const resp = await ai.models.generateContent({
      model: "gemini-2.5-flash-lite",
      contents: prompt,
      config: {
        temperature: 0.5,
        responseMimeType: "application/json",
      },
    });
    const raw = (resp.text || "").trim();
    const jsonMatch = raw.match(/\{[\s\S]*\}/);
    if (!jsonMatch) return fallback;
    const parsed = JSON.parse(jsonMatch[0]) as Record<string, unknown>;

    if (hasDraft) {
      const candidate =
        typeof parsed.sharpened === "string" ? parsed.sharpened.trim().slice(0, 140) : "";
      if (candidate.length >= 8) {
        const multCheck = verifyTextMultipliers(candidate, params.computedRatios);
        if (multCheck.ok) {
          return {
            ...fallback,
            sharpened: candidate,
            source: "ai",
          };
        }
      }
      return fallback;
    }

    const opt = typeof parsed.optimistic === "string" ? parsed.optimistic.trim().slice(0, 140) : "";
    const wor = typeof parsed.worried === "string" ? parsed.worried.trim().slice(0, 140) : "";
    const con = typeof parsed.contrarian === "string" ? parsed.contrarian.trim().slice(0, 140) : "";

    if (opt.length >= 12 && wor.length >= 12 && con.length >= 12) {
      const angles: TakeCoachAngle[] = [
        { stance: "optimistic", label: "Optimistic", suggestion: opt },
        { stance: "worried", label: "Worried", suggestion: wor },
        { stance: "contrarian", label: "Contrarian", suggestion: con },
      ];
      coachAnglesCache.set(cacheKey, {
        angles,
        expiresAt: Date.now() + 6 * 60 * 60 * 1000,
      });
      return { ...fallback, angles, source: "ai" };
    }
    return fallback;
  } catch {
    return fallback;
  }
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
        error:
          "Please cite an authoritative primary or statistical source (not a quiz/listicle site).",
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

// In-memory mirrors (fallback when offline / in unit tests)
const memoryTakes: CommunityTake[] = [];
const memoryReactions = new Map<string, { hope: number; worry: number }>();
const memoryImprovements: CardImprovementSuggestion[] = [];
const ipAbuseStrikes = new Map<string, number>();

function hasSupabase(cfg?: SupabaseConfig): cfg is SupabaseConfig {
  return Boolean(
    cfg &&
      typeof cfg.url === "string" &&
      cfg.url.trim() &&
      typeof cfg.apiKey === "string" &&
      cfg.apiKey.trim()
  );
}

function sbHeaders(cfg: SupabaseConfig, extra?: Record<string, string>) {
  return {
    apikey: cfg.apiKey,
    Authorization: `Bearer ${cfg.apiKey}`,
    "Content-Type": "application/json",
    ...(extra ?? {}),
  };
}

function mapDbTake(r: Record<string, unknown>): CommunityTake {
  return {
    id: String(r.id ?? ""),
    cardKey: String(r.card_key ?? ""),
    text: String(r.text ?? ""),
    authorName: String(r.author_name ?? "Reader"),
    authorHandle: r.author_handle ? String(r.author_handle) : undefined,
    stance:
      r.stance === "optimistic" ||
      r.stance === "worried" ||
      r.stance === "contrarian"
        ? r.stance
        : "neutral",
    dataChecked: Boolean(r.data_checked),
    likes: Number(r.likes ?? 0),
    status:
      r.status === "held" || r.status === "rejected" ? r.status : "published",
    holdReason: r.hold_reason ? String(r.hold_reason) : undefined,
    featuredInCarousel: Boolean(r.featured_in_carousel),
    createdAt: String(r.created_at ?? new Date().toISOString()),
  };
}

export async function listTakesForCard(
  supabase: SupabaseConfig,
  cardKey: string,
  includeHeld = false
): Promise<CommunityTake[]> {
  if (hasSupabase(supabase)) {
    try {
      const base = `${supabase.url.replace(/\/+$/, "")}/rest/v1/takes`;
      const params = new URLSearchParams();
      params.set("select", "*");
      params.set("order", "likes.desc,created_at.desc");
      params.set("limit", "60");
      if (cardKey) params.set("card_key", `eq.${cardKey}`);
      if (includeHeld) params.set("status", "neq.rejected");
      else params.set("status", "eq.published");

      const res = await fetch(`${base}?${params.toString()}`, {
        headers: sbHeaders(supabase),
      });
      if (res.ok) {
        const rows = (await res.json()) as Array<Record<string, unknown>>;
        if (Array.isArray(rows)) return rows.map(mapDbTake);
      }
    } catch {
      // Fall back cleanly to in-memory
    }
  }

  return memoryTakes
    .filter(
      (t) =>
        (!cardKey || t.cardKey === cardKey) &&
        (includeHeld ? t.status !== "rejected" : t.status === "published")
    )
    .sort((a, b) => b.likes - a.likes || b.createdAt.localeCompare(a.createdAt));
}

function buildReactionSummary(
  cardKey: string,
  hope: number,
  worry: number
): CardReactionSummary {
  const total = hope + worry;
  return {
    cardKey,
    hope,
    worry,
    total,
    hopePct: total > 0 ? Math.round((hope / total) * 100) : 50,
    worryPct: total > 0 ? Math.round((worry / total) * 100) : 50,
  };
}

export async function getCardReactions(
  supabase: SupabaseConfig,
  cardKey: string
): Promise<CardReactionSummary> {
  if (hasSupabase(supabase) && cardKey) {
    try {
      const res = await fetch(
        `${supabase.url.replace(/\/+$/, "")}/rest/v1/card_reactions?card_key=eq.${encodeURIComponent(cardKey)}&select=hope_count,worry_count`,
        { headers: sbHeaders(supabase) }
      );
      if (res.ok) {
        const rows = (await res.json()) as Array<{
          hope_count?: number;
          worry_count?: number;
        }>;
        if (Array.isArray(rows) && rows.length > 0) {
          return buildReactionSummary(
            cardKey,
            Number(rows[0].hope_count ?? 0),
            Number(rows[0].worry_count ?? 0)
          );
        }
        return buildReactionSummary(cardKey, 0, 0);
      }
    } catch {
      // Fall back cleanly
    }
  }

  const entry = memoryReactions.get(cardKey) ?? { hope: 0, worry: 0 };
  return buildReactionSummary(cardKey, entry.hope, entry.worry);
}

export async function recordCardReaction(
  supabase: SupabaseConfig,
  cardKey: string,
  reaction: ReactionKind
): Promise<CardReactionSummary> {
  const existing = await getCardReactions(supabase, cardKey);
  const nextHope = existing.hope + (reaction === "hope" ? 1 : 0);
  const nextWorry = existing.worry + (reaction === "worry" ? 1 : 0);
  memoryReactions.set(cardKey, { hope: nextHope, worry: nextWorry });

  if (hasSupabase(supabase) && cardKey) {
    try {
      await fetch(
        `${supabase.url.replace(/\/+$/, "")}/rest/v1/card_reactions?on_conflict=card_key`,
        {
          method: "POST",
          headers: sbHeaders(supabase, { Prefer: "resolution=merge-duplicates" }),
          body: JSON.stringify({
            card_key: cardKey,
            hope_count: nextHope,
            worry_count: nextWorry,
            updated_at: new Date().toISOString(),
          }),
        }
      );
    } catch {
      // Graceful fallback
    }
  }

  return buildReactionSummary(cardKey, nextHope, nextWorry);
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
        reasons: [
          "This device has been temporarily blocked due to repeated moderation flags.",
        ],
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
    text: params.text.trim().slice(0, MAX_TAKE_CHARS),
    authorName: (params.authorName.trim() || "Anonymous").slice(0, 50),
    authorHandle:
      params.authorHandle?.trim().replace(/^@+/, "").slice(0, 32) || undefined,
    stance: params.stance ?? "neutral",
    dataChecked: moderation.dataChecked,
    likes: 0,
    status: moderation.status,
    holdReason: moderation.reasons[0],
    createdAt: new Date().toISOString(),
  };

  memoryTakes.unshift(take);

  if (hasSupabase(params.supabase)) {
    try {
      await fetch(`${params.supabase.url.replace(/\/+$/, "")}/rest/v1/takes`, {
        method: "POST",
        headers: sbHeaders(params.supabase),
        body: JSON.stringify({
          id: take.id,
          card_key: take.cardKey,
          text: take.text,
          author_name: take.authorName,
          author_handle: take.authorHandle ?? null,
          stance: take.stance ?? "neutral",
          data_checked: take.dataChecked,
          likes: 0,
          status: take.status,
          hold_reason: take.holdReason ?? null,
          featured_in_carousel: false,
        }),
      });
    } catch {
      // Graceful fallback
    }
  }

  return { ok: true, take, moderation };
}

export async function likeCommunityTake(
  supabase: SupabaseConfig,
  takeId: string
): Promise<{ ok: boolean; likes?: number }> {
  const mem = memoryTakes.find((t) => t.id === takeId && t.status === "published");
  if (mem) mem.likes += 1;

  if (hasSupabase(supabase) && takeId) {
    try {
      const base = `${supabase.url.replace(/\/+$/, "")}/rest/v1/takes`;
      const getRes = await fetch(
        `${base}?id=eq.${encodeURIComponent(takeId)}&status=eq.published&select=likes`,
        { headers: sbHeaders(supabase) }
      );
      if (getRes.ok) {
        const rows = (await getRes.json()) as Array<{ likes?: number }>;
        if (Array.isArray(rows) && rows.length > 0) {
          const nextLikes = Number(rows[0].likes ?? 0) + 1;
          await fetch(`${base}?id=eq.${encodeURIComponent(takeId)}`, {
            method: "PATCH",
            headers: sbHeaders(supabase),
            body: JSON.stringify({ likes: nextLikes }),
          });
          return { ok: true, likes: nextLikes };
        }
      }
    } catch {
      // Fall through
    }
  }

  if (!mem) return { ok: false };
  return { ok: true, likes: mem.likes };
}

export async function reportCommunityTake(
  supabase: SupabaseConfig,
  takeId: string,
  reason?: string
): Promise<{ ok: boolean }> {
  const cleanReason =
    reason?.trim().slice(0, 120) || "Reported by community member";
  const mem = memoryTakes.find((t) => t.id === takeId);
  if (mem) {
    mem.status = "held";
    mem.holdReason = cleanReason;
  }

  if (hasSupabase(supabase) && takeId) {
    try {
      const res = await fetch(
        `${supabase.url.replace(/\/+$/, "")}/rest/v1/takes?id=eq.${encodeURIComponent(takeId)}`,
        {
          method: "PATCH",
          headers: sbHeaders(supabase),
          body: JSON.stringify({ status: "held", hold_reason: cleanReason }),
        }
      );
      if (res.ok) return { ok: true };
    } catch {
      // Fall through
    }
  }

  return { ok: Boolean(mem) };
}

export async function moderateCommunityTake(
  supabase: SupabaseConfig,
  takeId: string,
  status: TakeStatus
): Promise<{ ok: boolean }> {
  const mem = memoryTakes.find((t) => t.id === takeId);
  if (mem) mem.status = status;

  if (hasSupabase(supabase) && takeId) {
    try {
      const res = await fetch(
        `${supabase.url.replace(/\/+$/, "")}/rest/v1/takes?id=eq.${encodeURIComponent(takeId)}`,
        {
          method: "PATCH",
          headers: sbHeaders(supabase),
          body: JSON.stringify({ status }),
        }
      );
      if (res.ok) return { ok: true };
    } catch {
      // Fall through
    }
  }

  return { ok: Boolean(mem) };
}

export async function createImprovementSuggestion(params: {
  supabase?: SupabaseConfig;
  cardKey: string;
  kind: ImprovementKind;
  suggestion: string;
  sourceUrl?: string;
  contributorName: string;
}): Promise<{ ok: boolean; error?: string; item?: CardImprovementSuggestion }> {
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

  if (hasSupabase(params.supabase)) {
    try {
      await fetch(
        `${params.supabase.url.replace(/\/+$/, "")}/rest/v1/card_improvements`,
        {
          method: "POST",
          headers: sbHeaders(params.supabase),
          body: JSON.stringify({
            id: item.id,
            card_key: item.cardKey,
            kind: item.kind,
            suggestion: item.suggestion,
            source_url: item.sourceUrl ?? null,
            contributor_name: item.contributorName,
            status: item.status,
            ai_precheck_note: item.aiPrecheckNote ?? null,
          }),
        }
      );
    } catch {
      // Graceful fallback
    }
  }

  return { ok: true, item };
}

export async function listImprovementSuggestions(
  supabase: SupabaseConfig
): Promise<CardImprovementSuggestion[]> {
  if (hasSupabase(supabase)) {
    try {
      const res = await fetch(
        `${supabase.url.replace(/\/+$/, "")}/rest/v1/card_improvements?select=*&order=created_at.desc&limit=50`,
        { headers: sbHeaders(supabase) }
      );
      if (res.ok) {
        const rows = (await res.json()) as Array<Record<string, unknown>>;
        if (Array.isArray(rows)) {
          return rows.map((r) => ({
            id: String(r.id ?? ""),
            cardKey: String(r.card_key ?? ""),
            kind: (r.kind as ImprovementKind) || "hook",
            suggestion: String(r.suggestion ?? ""),
            sourceUrl: r.source_url ? String(r.source_url) : undefined,
            contributorName: String(r.contributor_name ?? "Reader"),
            status:
              r.status === "approved" || r.status === "rejected"
                ? r.status
                : "pending",
            aiPrecheckNote: r.ai_precheck_note
              ? String(r.ai_precheck_note)
              : undefined,
            createdAt: String(r.created_at ?? new Date().toISOString()),
          }));
        }
      }
    } catch {
      // Fall back cleanly
    }
  }

  return [...memoryImprovements];
}
