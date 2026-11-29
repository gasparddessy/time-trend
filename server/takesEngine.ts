import { createHash } from "node:crypto";
import { GoogleGenAI } from "@google/genai";
import type { SupabaseConfig } from "./comboStats.js";
import {
  formatCanonicalMultiplier,
  parseMultiplierClaims,
  verifyTextMultipliers,
} from "../src/utils/multiplierMath.js";
import { isBlockedSourceDomain } from "./sourceQuality.js";
import { OPENING_TAKES, toCommunityTake, type OpeningTakeSeed } from "./openingTakes.js";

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

export interface TakeCoachFix {
  wrongText: string;
  rightText: string;
  label: string;
}

export interface TakeCoachResult {
  angles: TakeCoachAngle[];
  sharpened?: string;
  warnings: string[];
  suggestedFix?: TakeCoachFix;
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

const ANTI_SPAM_PATTERNS: ReadonlyArray<{ re: RegExp; reason: string }> = [
  {
    re: /\b[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}\b/i,
    reason: "Email addresses are not allowed in takes or display names.",
  },
  {
    re: /(?:https?:\/\/\S+|www\.\S+|\b[a-z0-9][a-z0-9-]{1,}\.(?:com|org|net|io|co|ai|app|xyz|me|gg|ly|to|info|biz|ru|cn|tk|link|click)\b)/i,
    reason: "Links and URLs are not allowed in takes or display names.",
  },
  {
    re: /(?:^|[\s(])@[a-z0-9_]{2,}/i,
    reason: "User @mentions are not allowed in takes or display names.",
  },
  {
    re: /(?:\+\d{1,3}[\s.-]?\(?\d{2,4}\)?[\s.-]?\d{3,4}[\s.-]?\d{3,4}|\(\d{3}\)\s*\d{3}[-.\s]\d{4}|\b\d{3}[-.\s]\d{3}[-.\s]\d{4}\b)/,
    reason: "Phone numbers are not allowed in takes or display names.",
  },
];

export const MAX_TAKE_CHARS = 280;
export const REPORT_HOLD_THRESHOLD = 3;

/**
 * WP4d: True only when the take text references at least one numeric claim/figure.
 */
export function takeContainsNumber(text: string): boolean {
  return parseMultiplierClaims(text).length > 0 || /\d/.test(text);
}

/**
 * P0: Feature flag — hold a new device's first take for admin review.
 * Defaults to `false` so clean takes publish immediately (only AI-flagged or link takes are held).
 */
export function isHoldFirstTakeEnabled(override?: boolean): boolean {
  if (typeof override === "boolean") return override;
  return process.env.HOLD_FIRST_TAKE_FOR_REVIEW === "true";
}

/**
 * Pure Phase 11 + P0 safety & data-check screening before publishing any take.
 * - Enforces <= 280 chars (matching WP1 4:5 card floor)
 * - Holds takes containing links/URLs, emails, @mentions, phone numbers, or abusive patterns
 * - Grants Data-checked seal ONLY when !hasPendingDataset AND take contains >= 1 verified number
 *   (a mismatched multiplier strips the seal instead of holding the take)
 */
export function screenTakeBeforePublish(params: {
  text: string;
  authorName?: string;
  computedRatios: number[];
  hasPendingDataset?: boolean;
}): ModerationResult {
  const clean = params.text.trim();
  const cleanAuthor = (params.authorName ?? "").trim();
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
    if (pat.re.test(clean) || (cleanAuthor && pat.re.test(cleanAuthor))) {
      reasons.push(pat.reason);
    }
  }

  for (const pat of ANTI_SPAM_PATTERNS) {
    if (pat.re.test(clean) || (cleanAuthor && pat.re.test(cleanAuthor))) {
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
  const hasNumber = takeContainsNumber(clean);
  return {
    allowed: true,
    status: "published",
    reasons: [],
    dataChecked: !params.hasPendingDataset && hasNumber && multCheck.ok,
  };
}

export interface AiModerationCheck {
  flagged: boolean;
  category?: string;
  reason?: string;
}

/**
 * WP4b: Multilingual AI moderation check via Gemini Flash-Lite.
 * Screens hate speech, harassment, threats, sexual content, named private individuals,
 * and spam in ANY language. Fails open if no key or network error (regex guardrails still apply).
 */
export async function moderateTakeWithAi(params: {
  text: string;
  authorName?: string;
  geminiApiKey?: string;
}): Promise<AiModerationCheck> {
  const apiKey = (params.geminiApiKey || "").trim();
  if (!apiKey) return { flagged: false };

  try {
    const ai = new GoogleGenAI({ apiKey });
    const prompt = `You are a strict multilingual content moderator for Humanity Curve, a calm public science & history chart site.
Evaluate this user take and display name in ANY language for:
1. Hate speech or slurs
2. Harassment, personal attacks, or bullying
3. Threats or incitement to violence
4. Explicit sexual content
5. Naming/doxxing a private (non-public-figure) individual
6. Spam, promotional links, scams, or gibberish

Author name: "${(params.authorName || "Anonymous").slice(0, 60)}"
Take text: "${params.text.slice(0, MAX_TAKE_CHARS)}"

Return ONLY valid JSON:
{
  "flagged": true or false,
  "category": "none" | "hate" | "harassment" | "threats" | "sexual" | "private_person" | "spam",
  "reason": "Short plain-English reason if flagged, else empty string"
}`;

    const resp = await ai.models.generateContent({
      model: "gemini-2.5-flash-lite",
      contents: prompt,
      config: {
        temperature: 0,
        responseMimeType: "application/json",
      },
    });
    const raw = (resp.text || "").trim();
    const jsonMatch = raw.match(/\{[\s\S]*\}/);
    if (!jsonMatch) return { flagged: false };
    const parsed = JSON.parse(jsonMatch[0]) as Record<string, unknown>;
    if (parsed.flagged === true) {
      return {
        flagged: true,
        category: typeof parsed.category === "string" ? parsed.category : "policy",
        reason:
          typeof parsed.reason === "string" && parsed.reason.trim()
            ? parsed.reason.trim().slice(0, 140)
            : "Flagged by automated multilingual safety screening.",
      };
    }
    return { flagged: false };
  } catch {
    return { flagged: false };
  }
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
  let suggestedFix: TakeCoachFix | undefined;

  if (draftText && draftText.trim().length > 0) {
    const trimmed = draftText.trim();
    if (trimmed.length > MAX_TAKE_CHARS) {
      warnings.push(
        `Over ${MAX_TAKE_CHARS} characters (${trimmed.length}/${MAX_TAKE_CHARS}). Trim ${trimmed.length - MAX_TAKE_CHARS} chars.`
      );
    }
    const multCheck = verifyTextMultipliers(trimmed, computedRatios);
    if (!multCheck.ok) {
      const m = multCheck.mismatches[0];
      const claimedDisplay = m.matchedText || `${m.claimed}×`;
      if (m.nearestComputed && Number.isFinite(m.nearestComputed)) {
        const canonical = formatCanonicalMultiplier(m.nearestComputed);
        const rightText = canonical.startsWith("×")
          ? `${canonical.slice(1)}×`
          : canonical;
        warnings.push(
          `Check "${claimedDisplay}" — the plotted data shows ${rightText} (${factLine.slice(0, 80)}).`
        );
        const wrongText = m.matchedText || `${m.claimed}×`;
        suggestedFix = {
          wrongText,
          rightText,
          label: `The data says ${rightText}. Use it?`,
        };
      } else {
        warnings.push(
          `Check "${claimedDisplay}" — it doesn't match the plotted data (${factLine.slice(0, 80)}).`
        );
      }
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
      .slice(0, MAX_TAKE_CHARS);
  }

  return { angles, sharpened, warnings, suggestedFix, source: "template" };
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

// P0: Per-actor & per-IP in-memory mirrors (used when offline / in unit tests; Supabase is primary in prod)
const likedTakeActors = new Set<string>(); // `${actorKey}|${takeId}`
const likedTakeIps = new Set<string>(); // `${ipHash}|${takeId}`
const reactedCardActors = new Set<string>(); // `${actorKey}|${cardKey}`
const reactedCardIps = new Set<string>(); // `${ipHash}|${cardKey}`
const takeReporterIps = new Map<string, Set<string>>(); // takeId -> Set<ipHash> (distinct IPs only)
const takeActorOwner = new Map<string, string>(); // takeId -> actorKey
const trustedTakeActors = new Set<string>(); // actorKey trusted after admin approval
const actionRateBuckets = new Map<string, { count: number; resetAt: number }>();

const RATE_WINDOW_MS = 60 * 60 * 1000; // 1 hour
const RATE_WINDOW_SECONDS = 3600;

export function hashIdentifier(raw: string): string {
  const clean = (raw || "unknown").trim().toLowerCase() || "unknown";
  return createHash("sha256").update(`hc_v1:${clean}`).digest("hex").slice(0, 32);
}

export function extractIpFromActorKey(actorKey?: string, explicitIp?: string): string {
  if (explicitIp && explicitIp.trim()) return explicitIp.trim().slice(0, 64);
  if (!actorKey || !actorKey.trim()) return "unknown";
  const pipeIdx = actorKey.indexOf("|");
  return (pipeIdx >= 0 ? actorKey.slice(0, pipeIdx) : actorKey).trim().slice(0, 64) || "unknown";
}

export function buildActorKey(ip: string, deviceId?: string): string {
  const cleanIp = (ip || "unknown").trim().slice(0, 64);
  const cleanDev = (deviceId || "").trim().slice(0, 64);
  return cleanDev ? `${cleanIp}|${cleanDev}` : cleanIp;
}

export function checkTakesRateLimit(
  actorKey: string,
  action: "create" | "like" | "react" | "report" | "improve",
  maxPerHour: number
): boolean {
  const ipHash = hashIdentifier(extractIpFromActorKey(actorKey));
  const key = `${action}|${ipHash}`;
  const now = Date.now();
  const bucket = actionRateBuckets.get(key);
  if (bucket && bucket.resetAt > now) {
    if (bucket.count >= maxPerHour) return false;
    bucket.count += 1;
    return true;
  }
  actionRateBuckets.set(key, { count: 1, resetAt: now + RATE_WINDOW_MS });
  return true;
}

/**
 * P0: Shared serverless rate limiter backed by Supabase `consume_action_rate_limit` RPC.
 * Keyed by hashed IP so rotating X-Device-Id or cold starts cannot bypass limits.
 * Falls back cleanly to in-memory sliding buckets when Supabase is not configured.
 */
export async function consumeSharedActionRateLimit(
  supabase: SupabaseConfig | undefined,
  actorKey: string,
  action: "create" | "like" | "react" | "report" | "improve",
  maxPerHour: number,
  explicitIp?: string
): Promise<boolean> {
  const ipHash = hashIdentifier(extractIpFromActorKey(actorKey, explicitIp));
  if (hasSupabase(supabase)) {
    try {
      const res = await fetch(
        `${supabase.url.replace(/\/+$/, "")}/rest/v1/rpc/consume_action_rate_limit`,
        {
          method: "POST",
          headers: sbHeaders(supabase),
          body: JSON.stringify({
            p_bucket_key: `takes:${action}:${ipHash}`,
            p_max: maxPerHour,
            p_window_seconds: RATE_WINDOW_SECONDS,
          }),
        }
      );
      if (res.ok) {
        const rows = (await res.json()) as Array<{ allowed?: boolean }>;
        if (Array.isArray(rows) && rows.length > 0 && typeof rows[0].allowed === "boolean") {
          return rows[0].allowed;
        }
      }
    } catch {
      // Fall through to in-memory limiter if RPC is unreachable
    }
  }
  return checkTakesRateLimit(explicitIp || actorKey, action, maxPerHour);
}

/**
 * Clears in-memory state for deterministic unit tests.
 */
export function resetTakesEngineMemoryForTests() {
  memoryTakes.length = 0;
  memoryReactions.clear();
  memoryImprovements.length = 0;
  ipAbuseStrikes.clear();
  likedTakeActors.clear();
  likedTakeIps.clear();
  reactedCardActors.clear();
  reactedCardIps.clear();
  takeReporterIps.clear();
  takeActorOwner.clear();
  trustedTakeActors.clear();
  actionRateBuckets.clear();
}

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

async function ensureOpeningSeedInSupabase(
  supabase: SupabaseConfig,
  seed: OpeningTakeSeed
): Promise<void> {
  if (!hasSupabase(supabase)) return;
  try {
    await fetch(
      `${supabase.url.replace(/\/+$/, "")}/rest/v1/takes?on_conflict=id`,
      {
        method: "POST",
        headers: {
          ...sbHeaders(supabase),
          Prefer: "resolution=ignore-duplicates",
        },
        body: JSON.stringify({
          id: seed.id,
          card_key: seed.cardKey,
          text: seed.text,
          author_name: seed.authorName,
          author_handle: seed.authorHandle,
          stance: seed.stance,
          data_checked: seed.dataChecked,
          likes: 0,
          status: "published",
          featured_in_carousel: seed.featuredInCarousel,
        }),
      }
    );
  } catch {
    // Non-fatal: in-memory seed still returned cleanly
  }
}

export async function getTakeById(
  supabase: SupabaseConfig,
  takeId: string,
  includeHeld = false
): Promise<CommunityTake | null> {
  const cleanId = (takeId || "").trim();
  if (!cleanId || !/^[a-z0-9_-]{4,64}$/i.test(cleanId)) return null;

  if (hasSupabase(supabase)) {
    try {
      const base = `${supabase.url.replace(/\/+$/, "")}/rest/v1/takes`;
      const params = new URLSearchParams();
      params.set("select", "*");
      params.set("id", `eq.${cleanId}`);
      params.set("limit", "1");
      if (!includeHeld) params.set("status", "eq.published");

      const res = await fetch(`${base}?${params.toString()}`, {
        headers: sbHeaders(supabase),
      });
      if (res.ok) {
        const rows = (await res.json()) as Array<Record<string, unknown>>;
        if (Array.isArray(rows) && rows.length > 0) {
          return mapDbTake(rows[0]);
        }
        const seed = OPENING_TAKES.find((s) => s.id === cleanId);
        if (seed) {
          void ensureOpeningSeedInSupabase(supabase, seed);
          return toCommunityTake(seed);
        }
        return null;
      }
    } catch {
      // Fall back cleanly to memory
    }
  }

  const mem = memoryTakes.find(
    (t) => t.id === cleanId && (includeHeld ? t.status !== "rejected" : t.status === "published")
  );
  if (mem) return mem;
  const seed = OPENING_TAKES.find((s) => s.id === cleanId);
  return seed ? toCommunityTake(seed) : null;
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
        if (Array.isArray(rows)) {
          const mapped = rows.map(mapDbTake);
          if (cardKey) {
            const seed = OPENING_TAKES.find((s) => s.cardKey === cardKey);
            if (seed && !mapped.some((t) => t.id === seed.id)) {
              await ensureOpeningSeedInSupabase(supabase, seed);
              mapped.push(toCommunityTake(seed));
            }
          }
          return mapped;
        }
      }
    } catch {
      // Fall back cleanly to in-memory
    }
  }

  const mem = memoryTakes
    .filter(
      (t) =>
        (!cardKey || t.cardKey === cardKey) &&
        (includeHeld ? t.status !== "rejected" : t.status === "published")
    )
    .sort((a, b) => b.likes - a.likes || b.createdAt.localeCompare(a.createdAt));

  if (cardKey && !hasSupabase(supabase)) {
    const seed = OPENING_TAKES.find((s) => s.cardKey === cardKey);
    if (seed && !mem.some((t) => t.id === seed.id)) {
      // Keep memory tests deterministic when resetTakesEngineMemoryForTests is used (only auto-merge in DB mode)
    }
  }
  return mem;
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
  reaction: ReactionKind,
  actorKey?: string,
  explicitIp?: string
): Promise<CardReactionSummary & { deduplicated?: boolean; rateLimited?: boolean }> {
  const effectiveActor = actorKey || explicitIp || `anon_${Date.now()}_${Math.random()}`;
  const actorHash = hashIdentifier(effectiveActor);
  const ipHash = hashIdentifier(extractIpFromActorKey(actorKey, explicitIp));

  if (actorKey || explicitIp) {
    const allowed = await consumeSharedActionRateLimit(
      supabase,
      effectiveActor,
      "react",
      30,
      explicitIp
    );
    if (!allowed) {
      const existing = await getCardReactions(supabase, cardKey);
      return { ...existing, rateLimited: true };
    }
  }

  if (hasSupabase(supabase) && cardKey) {
    try {
      const res = await fetch(
        `${supabase.url.replace(/\/+$/, "")}/rest/v1/rpc/record_card_vote`,
        {
          method: "POST",
          headers: sbHeaders(supabase),
          body: JSON.stringify({
            p_card_key: cardKey,
            p_reaction: reaction,
            p_actor_key: actorHash,
            p_ip_hash: ipHash,
          }),
        }
      );
      if (res.ok) {
        const rows = (await res.json()) as Array<{
          hope_count?: number;
          worry_count?: number;
          deduplicated?: boolean;
        }>;
        if (Array.isArray(rows) && rows.length > 0) {
          const hope = Number(rows[0].hope_count ?? 0);
          const worry = Number(rows[0].worry_count ?? 0);
          memoryReactions.set(cardKey, { hope, worry });
          return {
            ...buildReactionSummary(cardKey, hope, worry),
            deduplicated: Boolean(rows[0].deduplicated),
          };
        }
      }
    } catch {
      // Fall back cleanly to in-memory
    }
  }

  const existing = await getCardReactions(supabase, cardKey);
  if (actorKey || explicitIp) {
    const actorDedupe = `${actorHash}|${cardKey}`;
    const ipDedupe = `${ipHash}|${cardKey}`;
    if (reactedCardActors.has(actorDedupe) || reactedCardIps.has(ipDedupe)) {
      return { ...existing, deduplicated: true };
    }
    reactedCardActors.add(actorDedupe);
    reactedCardIps.add(ipDedupe);
  }

  const nextHope = existing.hope + (reaction === "hope" ? 1 : 0);
  const nextWorry = existing.worry + (reaction === "worry" ? 1 : 0);
  memoryReactions.set(cardKey, { hope: nextHope, worry: nextWorry });
  return buildReactionSummary(cardKey, nextHope, nextWorry);
}

export async function createCommunityTake(params: {
  supabase: SupabaseConfig;
  ip: string;
  deviceId?: string;
  cardKey: string;
  text: string;
  authorName: string;
  authorHandle?: string;
  stance?: "optimistic" | "worried" | "contrarian" | "neutral";
  computedRatios: number[];
  hasPendingDataset?: boolean;
  geminiApiKey?: string;
  holdFirstTake?: boolean;
}): Promise<{
  ok: boolean;
  take?: CommunityTake;
  moderation: ModerationResult;
  rateLimited?: boolean;
}> {
  const actorKey = buildActorKey(params.ip, params.deviceId);
  const strikes = ipAbuseStrikes.get(actorKey) ?? ipAbuseStrikes.get(params.ip) ?? 0;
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

  if (!(await consumeSharedActionRateLimit(params.supabase, actorKey, "create", 10, params.ip))) {
    return {
      ok: false,
      rateLimited: true,
      moderation: {
        allowed: false,
        status: "rejected",
        reasons: ["Too many takes submitted recently. Please try again later."],
        dataChecked: false,
      },
    };
  }

  let moderation = screenTakeBeforePublish({
    text: params.text,
    authorName: params.authorName,
    computedRatios: params.computedRatios,
    hasPendingDataset: params.hasPendingDataset,
  });

  if (moderation.status === "rejected") {
    return { ok: false, moderation };
  }

  // WP4b: Multilingual Gemini Flash-Lite safety check when regex screening passed
  if (moderation.status === "published" && params.geminiApiKey) {
    const aiCheck = await moderateTakeWithAi({
      text: params.text,
      authorName: params.authorName,
      geminiApiKey: params.geminiApiKey,
    });
    if (aiCheck.flagged) {
      moderation = {
        allowed: false,
        status: "held",
        reasons: [
          aiCheck.reason || "Flagged by automated multilingual safety screening.",
        ],
        dataChecked: false,
      };
    }
  }

  const flaggedForAbuse = moderation.status === "held";
  if (flaggedForAbuse) {
    ipAbuseStrikes.set(actorKey, strikes + 1);
  }

  // WP4b: HOLD_FIRST_TAKE_FOR_REVIEW — hold a new device's first take until trusted by admin
  let finalStatus: TakeStatus = moderation.status;
  let holdReason: string | undefined = moderation.reasons[0];
  if (
    finalStatus === "published" &&
    isHoldFirstTakeEnabled(params.holdFirstTake) &&
    !trustedTakeActors.has(actorKey)
  ) {
    finalStatus = "held";
    holdReason = "First take from this device — held for quick review before publishing.";
    moderation = {
      ...moderation,
      status: "held",
      reasons: [holdReason],
    };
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
    status: finalStatus,
    holdReason,
    createdAt: new Date().toISOString(),
  };

  memoryTakes.unshift(take);
  takeActorOwner.set(take.id, actorKey);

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
  takeId: string,
  actorKey?: string,
  explicitIp?: string
): Promise<{
  ok: boolean;
  likes?: number;
  deduplicated?: boolean;
  rateLimited?: boolean;
}> {
  const effectiveActor = actorKey || explicitIp || `anon_${Date.now()}_${Math.random()}`;
  const actorHash = hashIdentifier(effectiveActor);
  const ipHash = hashIdentifier(extractIpFromActorKey(actorKey, explicitIp));

  if (actorKey || explicitIp) {
    const allowed = await consumeSharedActionRateLimit(
      supabase,
      effectiveActor,
      "like",
      60,
      explicitIp
    );
    if (!allowed) {
      return { ok: false, rateLimited: true };
    }
  }

  if (hasSupabase(supabase) && takeId) {
    try {
      const res = await fetch(
        `${supabase.url.replace(/\/+$/, "")}/rest/v1/rpc/record_take_like`,
        {
          method: "POST",
          headers: sbHeaders(supabase),
          body: JSON.stringify({
            p_take_id: takeId,
            p_actor_key: actorHash,
            p_ip_hash: ipHash,
          }),
        }
      );
      if (res.ok) {
        const rows = (await res.json()) as Array<{
          found?: boolean;
          likes?: number;
          deduplicated?: boolean;
        }>;
        if (Array.isArray(rows) && rows.length > 0) {
          if (!rows[0].found) return { ok: false };
          return {
            ok: true,
            likes: Number(rows[0].likes ?? 0),
            deduplicated: Boolean(rows[0].deduplicated),
          };
        }
      }
    } catch {
      // Fall through to memory
    }
  }

  const mem = memoryTakes.find((t) => t.id === takeId && t.status === "published");
  if (actorKey || explicitIp) {
    const actorDedupe = `${actorHash}|${takeId}`;
    const ipDedupe = `${ipHash}|${takeId}`;
    if (likedTakeActors.has(actorDedupe) || likedTakeIps.has(ipDedupe)) {
      return { ok: Boolean(mem), likes: mem?.likes, deduplicated: true };
    }
    likedTakeActors.add(actorDedupe);
    likedTakeIps.add(ipDedupe);
  }

  if (!mem) return { ok: false };
  mem.likes += 1;
  return { ok: true, likes: mem.likes };
}

export async function reportCommunityTake(
  supabase: SupabaseConfig,
  takeId: string,
  reason?: string,
  actorKey?: string,
  explicitIp?: string
): Promise<{
  ok: boolean;
  held?: boolean;
  reportCount?: number;
  alreadyReported?: boolean;
  rateLimited?: boolean;
}> {
  const cleanReason =
    reason?.trim().slice(0, 120) || "Reported by community member";
  const effectiveActor = actorKey || explicitIp || `anon_${Date.now()}_${Math.random()}`;
  const actorHash = hashIdentifier(effectiveActor);
  const ipHash = hashIdentifier(extractIpFromActorKey(actorKey, explicitIp));

  if (actorKey || explicitIp) {
    const allowed = await consumeSharedActionRateLimit(
      supabase,
      effectiveActor,
      "report",
      15,
      explicitIp
    );
    if (!allowed) {
      return { ok: false, rateLimited: true };
    }
  }

  if (hasSupabase(supabase) && takeId) {
    try {
      const res = await fetch(
        `${supabase.url.replace(/\/+$/, "")}/rest/v1/rpc/record_take_report`,
        {
          method: "POST",
          headers: sbHeaders(supabase),
          body: JSON.stringify({
            p_take_id: takeId,
            p_ip_hash: ipHash,
            p_actor_key: actorHash,
            p_reason: cleanReason,
            p_threshold: REPORT_HOLD_THRESHOLD,
          }),
        }
      );
      if (res.ok) {
        const rows = (await res.json()) as Array<{
          found?: boolean;
          held?: boolean;
          report_count?: number;
          already_reported?: boolean;
        }>;
        if (Array.isArray(rows) && rows.length > 0) {
          if (!rows[0].found) return { ok: false };
          return {
            ok: true,
            held: Boolean(rows[0].held),
            reportCount: Number(rows[0].report_count ?? 0),
            alreadyReported: Boolean(rows[0].already_reported),
          };
        }
      }
    } catch {
      // Fall through to memory
    }
  }

  // Strictly count reports by distinct IP (ipHash)
  const reporters = takeReporterIps.get(takeId) ?? new Set<string>();
  if ((actorKey || explicitIp) && reporters.has(ipHash)) {
    const alreadyHeld = reporters.size >= REPORT_HOLD_THRESHOLD;
    return {
      ok: true,
      held: alreadyHeld,
      reportCount: reporters.size,
      alreadyReported: true,
    };
  }

  reporters.add(ipHash);
  takeReporterIps.set(takeId, reporters);
  const reportCount = reporters.size;
  const shouldHold = reportCount >= REPORT_HOLD_THRESHOLD;

  const mem = memoryTakes.find((t) => t.id === takeId);
  const queueNote = shouldHold
    ? `Held after ${reportCount} reports: ${cleanReason}`
    : `Reported (${reportCount}/${REPORT_HOLD_THRESHOLD}) — queued for admin review: ${cleanReason}`;

  if (mem) {
    if (shouldHold) mem.status = "held";
    mem.holdReason = queueNote;
  }

  return { ok: Boolean(mem), held: shouldHold, reportCount };
}

export async function moderateCommunityTake(
  supabase: SupabaseConfig,
  takeId: string,
  status?: TakeStatus,
  featuredInCarousel?: boolean
): Promise<{ ok: boolean }> {
  const mem = memoryTakes.find((t) => t.id === takeId);
  if (mem) {
    if (status) {
      mem.status = status;
      if (status === "published") {
        mem.holdReason = undefined;
        takeReporterIps.delete(takeId);
      }
    }
    if (typeof featuredInCarousel === "boolean") {
      mem.featuredInCarousel = featuredInCarousel;
    }
  }
  if (status === "published") {
    const owner = takeActorOwner.get(takeId);
    if (owner) trustedTakeActors.add(owner);
  }

  if (hasSupabase(supabase) && takeId) {
    try {
      const patch: Record<string, unknown> = {};
      if (status) {
        patch.status = status;
        if (status === "published") patch.hold_reason = null;
      }
      if (typeof featuredInCarousel === "boolean") {
        patch.featured_in_carousel = featuredInCarousel;
      }
      const res = await fetch(
        `${supabase.url.replace(/\/+$/, "")}/rest/v1/takes?id=eq.${encodeURIComponent(takeId)}`,
        {
          method: "PATCH",
          headers: sbHeaders(supabase),
          body: JSON.stringify(patch),
        }
      );
      if (status === "published") {
        // Clear old distinct-IP reports once admin approves the take
        await fetch(
          `${supabase.url.replace(/\/+$/, "")}/rest/v1/take_reports?take_id=eq.${encodeURIComponent(takeId)}`,
          {
            method: "DELETE",
            headers: sbHeaders(supabase),
          }
        ).catch(() => {});
      }
      if (res.ok) return { ok: true };
    } catch {
      // Fall through
    }
  }

  return { ok: Boolean(mem) };
}

export async function moderateImprovementSuggestion(
  supabase: SupabaseConfig,
  improvementId: string,
  status: "approved" | "rejected"
): Promise<{ ok: boolean }> {
  const mem = memoryImprovements.find((i) => i.id === improvementId);
  if (mem) mem.status = status;

  if (hasSupabase(supabase) && improvementId) {
    try {
      const res = await fetch(
        `${supabase.url.replace(/\/+$/, "")}/rest/v1/card_improvements?id=eq.${encodeURIComponent(improvementId)}`,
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
  actorKey?: string;
}): Promise<{
  ok: boolean;
  error?: string;
  item?: CardImprovementSuggestion;
  rateLimited?: boolean;
}> {
  if (
    params.actorKey &&
    !(await consumeSharedActionRateLimit(params.supabase, params.actorKey, "improve", 10))
  ) {
    return {
      ok: false,
      rateLimited: true,
      error: "Too many improvement suggestions recently. Please try again later.",
    };
  }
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

export async function listFeaturedCommunityTakes(
  supabase: SupabaseConfig,
  limit = 12
): Promise<CommunityTake[]> {
  const safeLimit = Math.max(1, Math.min(24, limit));
  if (hasSupabase(supabase)) {
    try {
      const res = await fetch(
        `${supabase.url.replace(/\/+$/, "")}/rest/v1/takes?status=eq.published&featured_in_carousel=eq.true&order=likes.desc,created_at.desc&limit=${safeLimit}`,
        { headers: sbHeaders(supabase) }
      );
      if (res.ok) {
        const rows = (await res.json()) as Array<Record<string, unknown>>;
        if (Array.isArray(rows)) {
          return rows
            .map(mapDbTake)
            .filter((t) => t.status === "published" && Boolean(t.featuredInCarousel));
        }
      }
    } catch {
      // Fall back cleanly
    }
  }

  return memoryTakes
    .filter((t) => t.status === "published" && Boolean(t.featuredInCarousel))
    .sort((a, b) => b.likes - a.likes || b.createdAt.localeCompare(a.createdAt))
    .slice(0, safeLimit);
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

/**
 * WP15.4: Sanitizes a contributor display name for "Improved by <Name>".
 * Strips URLs, domains, @handles, emails, and phone numbers.
 * Never returns Gaspard's name for someone else's improvement.
 */
export function sanitizeContributorName(raw: string): string | null {
  if (!raw || typeof raw !== "string") return null;
  let s = raw
    .replace(/https?:\/\/\S+/gi, "")
    .replace(/www\.\S+/gi, "")
    .replace(/\b[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}\b/gi, "")
    .replace(/\b[a-z0-9][a-z0-9-]{1,}\.(?:com|org|net|io|co|ai|app|xyz|me|gg|ly|to|info|biz)\b/gi, "")
    .replace(/(?:^|[\s(])@[a-z0-9_]+/gi, "")
    .replace(/\+?\d[\d\s().-]{6,}\d/g, "")
    .replace(/[<>[\]{}|\\/*]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 32);

  if (s.length < 2) return null;
  const lower = s.toLowerCase();
  if (lower === "reader" || lower === "anonymous" || lower === "anon") return null;
  if (/\bgaspard\b/i.test(s) || /\bportcities\b/i.test(s)) return null;
  return s;
}

/**
 * WP15.4: Returns deduplicated, sanitized contributor names for approved improvements on a card.
 */
export async function listApprovedContributorsForCard(
  supabase: SupabaseConfig,
  cardKey: string
): Promise<string[]> {
  if (!cardKey) return [];
  let rawNames: string[] = [];

  if (hasSupabase(supabase)) {
    try {
      const res = await fetch(
        `${supabase.url.replace(/\/+$/, "")}/rest/v1/card_improvements?card_key=eq.${encodeURIComponent(cardKey)}&status=eq.approved&select=contributor_name&order=created_at.asc&limit=30`,
        { headers: sbHeaders(supabase) }
      );
      if (res.ok) {
        const rows = (await res.json()) as Array<Record<string, unknown>>;
        if (Array.isArray(rows)) {
          rawNames = rows.map((r) => String(r.contributor_name ?? ""));
        }
      }
    } catch {
      // Fall back cleanly
    }
  } else {
    rawNames = [...memoryImprovements]
      .reverse()
      .filter((i) => i.cardKey === cardKey && i.status === "approved")
      .map((i) => i.contributorName);
  }

  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of rawNames) {
    const clean = sanitizeContributorName(raw);
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(clean);
    if (out.length >= 6) break;
  }
  return out;
}
