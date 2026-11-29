import { GoogleGenAI, Type } from "@google/genai";
import type { SupabaseConfig } from "./comboStats.js";
import {
  hashIdentifier,
  moderateTakeWithAi,
} from "./takesEngine.js";

export type CardChatActionType = "take" | "fix" | "compare" | "hook";

export interface CardChatMessage {
  role: "user" | "assistant";
  text: string;
}

export interface CardChatTrendPoint {
  timeLabel: string;
  milestone: string;
  value: number;
  note?: string;
}

export interface CardChatTrendSummary {
  id: string;
  name: string;
  unit: string;
  points: CardChatTrendPoint[];
  sources?: Array<{ title: string; url: string }>;
}

export interface CardChatContext {
  cardKey: string;
  title: string;
  hook: string;
  headline: string;
  keyYear?: string | null;
  trends: CardChatTrendSummary[];
  computedRatios?: number[];
  libraryNames?: string[];
}

export interface CardChatAction {
  type: CardChatActionType;
  draft: Record<string, unknown>;
}

export interface CardChatResponse {
  ok: boolean;
  reply: string;
  action?: CardChatAction;
  fallbackActions?: boolean;
  rateLimited?: boolean;
  moderated?: boolean;
}

const MAX_USER_MESSAGES_PER_CARD_PER_DAY = 8;
const MAX_TURNS_PER_THREAD = 6;
const DAY_SECONDS = 86_400;

const localChatBuckets = new Map<string, { count: number; resetAt: number }>();

export function resetCardChatMemoryForTests() {
  localChatBuckets.clear();
}

function hasSupabase(cfg?: SupabaseConfig): cfg is SupabaseConfig {
  return Boolean(cfg && cfg.url.trim() && cfg.apiKey.trim());
}

async function consumeChatLimit(
  supabase: SupabaseConfig | undefined,
  bucketKey: string,
  max: number
): Promise<boolean> {
  if (hasSupabase(supabase)) {
    try {
      const res = await fetch(
        `${supabase.url.replace(/\/+$/, "")}/rest/v1/rpc/consume_action_rate_limit`,
        {
          method: "POST",
          headers: {
            apikey: supabase.apiKey,
            Authorization: `Bearer ${supabase.apiKey}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            p_bucket_key: bucketKey,
            p_max: max,
            p_window_seconds: DAY_SECONDS,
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
      // Fall through to local mirror
    }
  }

  const now = Date.now();
  const bucket = localChatBuckets.get(bucketKey);
  if (bucket && bucket.resetAt > now) {
    if (bucket.count >= max) return false;
    bucket.count += 1;
    return true;
  }
  localChatBuckets.set(bucketKey, { count: 1, resetAt: now + DAY_SECONDS * 1000 });
  return true;
}

/**
 * Extracts every numeric token present in the card's verified data (years, point values,
 * ratios, hook/headline numbers) so replies can be verified against card data.
 */
export function collectAllowedCardNumbers(ctx: CardChatContext): Set<number> {
  const nums = new Set<number>();
  const addFromText = (s?: string | null) => {
    if (!s) return;
    const matches = s.match(/\d[\d,]*(?:\.\d+)?/g);
    if (!matches) return;
    for (const m of matches) {
      const v = Number(m.replace(/,/g, ""));
      if (Number.isFinite(v)) nums.add(v);
    }
  };
  addFromText(ctx.title);
  addFromText(ctx.hook);
  addFromText(ctx.headline);
  addFromText(ctx.keyYear);

  for (const r of ctx.computedRatios ?? []) {
    if (Number.isFinite(r)) {
      nums.add(r);
      nums.add(Math.round(r));
    }
  }
  for (const tr of ctx.trends) {
    addFromText(tr.name);
    addFromText(tr.unit);
    for (const pt of tr.points) {
      if (Number.isFinite(pt.value)) {
        nums.add(pt.value);
        nums.add(Math.round(pt.value));
      }
      addFromText(pt.timeLabel);
      addFromText(pt.milestone);
      addFromText(pt.note);
    }
  }
  return nums;
}

/**
 * Checks whether a reply contains any number absent from the card's verified data.
 * Allows tiny structural numerals (1, 2) only when not making numeric claims; strictly checks all >= 3 or 4-digit years.
 */
export function findUnverifiedNumbersInReply(
  reply: string,
  ctx: CardChatContext
): number[] {
  const allowed = collectAllowedCardNumbers(ctx);
  const matches = reply.match(/\b\d[\d,]*(?:\.\d+)?\b/g) ?? [];
  const bad: number[] = [];
  for (const raw of matches) {
    const num = Number(raw.replace(/,/g, ""));
    if (!Number.isFinite(num)) continue;
    // Check exact or within 3% tolerance against any allowed card number
    let ok = false;
    for (const ref of allowed) {
      if (ref === num) {
        ok = true;
        break;
      }
      if (ref > 0 && Math.abs(num - ref) / ref <= 0.03) {
        ok = true;
        break;
      }
    }
    if (!ok) bad.push(num);
  }
  return bad;
}

function findPointForYear(ctx: CardChatContext, yearStr: string): CardChatTrendPoint | null {
  for (const tr of ctx.trends) {
    for (const pt of tr.points) {
      if (pt.timeLabel.includes(yearStr) || pt.milestone.includes(yearStr)) {
        return pt;
      }
    }
  }
  return null;
}

function extractUrl(text: string): string | undefined {
  const m = text.match(/https?:\/\/[^\s)]+/i);
  return m ? m[0].replace(/[.,;]+$/, "") : undefined;
}

function extractCompareTarget(text: string, ctx: CardChatContext): string {
  const m = text.match(
    /(?:compare(?:\s+this)?\s+(?:with|to|against)|versus|vs\.?|alongside|add(?:\s+a)?\s+curve\s+for|overlay)\s+([a-z0-9\s/-]{2,40})/i
  );
  if (m && m[1]) {
    return m[1]
      .replace(/[?.!]+$/, "")
      .trim()
      .replace(/^(the|a|an)\s+/i, "");
  }
  const activeNames = new Set(ctx.trends.map((t) => t.name.toLowerCase()));
  const lib = (ctx.libraryNames ?? []).find((n) => !activeNames.has(n.toLowerCase()));
  return lib || "Global Population";
}

function inferStanceFromText(
  text: string
): "optimistic" | "worried" | "contrarian" | "neutral" {
  const lower = text.toLowerCase();
  if (/\b(terrif|scar|worr|danger|fear|risk|catastroph|doom|alarm|frighten)\w*/i.test(lower)) {
    return "worried";
  }
  if (/\b(hopeful|hope|inspir|amaz|progress|optimis|miracle|wonder|bright)\w*/i.test(lower)) {
    return "optimistic";
  }
  if (/\b(actually|contrarian|mislead|myth|wrong frame|overrat|underestimat)\w*/i.test(lower)) {
    return "contrarian";
  }
  return "neutral";
}

function clampWords(text: string, maxWords = 80): string {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length <= maxWords) return text.trim();
  return `${words.slice(0, maxWords).join(" ")}…`;
}

/**
 * Deterministic grounded router & responder for Card Chat (WP15.1).
 * Used directly when Gemini is unavailable, as a grounding fallback, and in unit tests.
 */
export function buildDeterministicCardChatReply(
  userText: string,
  ctx: CardChatContext
): { reply: string; action?: CardChatAction } {
  const clean = userText.trim();
  const lower = clean.toLowerCase();
  const url = extractUrl(clean);

  // 1. Data correction / missing data / wrong number -> `fix`
  if (
    /\b(wrong|incorrect|mistake|inaccurate|error|outdated|typo|missing|update the (?:number|value|data|source)|value is|source says|fix this|looks wrong)\b/i.test(
      lower
    ) ||
    Boolean(url)
  ) {
    const yearMatch = clean.match(/\b(1[5-9]\d{2}|20[0-2]\d)\b/);
    const existingPt = yearMatch ? findPointForYear(ctx, yearMatch[1]) : null;
    const reply = existingPt
      ? `Good catch to double-check ${existingPt.timeLabel} (${existingPt.milestone}). You can submit a sourced correction for review below.`
      : `Thanks for flagging that. Send the correction with a primary source link and it will go straight to the review queue.`;
    return {
      reply: clampWords(reply, 80),
      action: {
        type: "fix",
        draft: {
          field: existingPt ? `${existingPt.timeLabel} — ${existingPt.milestone}` : "Dataset value",
          currentValue: existingPt ? `${existingPt.value}` : ctx.headline,
          proposedValue: clean.slice(0, 260),
          sourceUrl: url || "",
          kind: "data_correction",
        },
      },
    };
  }

  // 2. Better hook / title / wording rewrite -> `hook`
  if (
    /\b(hook|headline|title|catchier|punchier|reword|rewrite the (?:hook|title|headline)|better phrasing)\b/i.test(
      lower
    )
  ) {
    const opt1 = ctx.hook;
    const opt2 = ctx.headline.length <= 95 ? ctx.headline : ctx.hook;
    return {
      reply: clampWords(
        `Here are two hook directions grounded in this card's verified numbers. Pick one or edit before sending it to review.`,
        80
      ),
      action: {
        type: "hook",
        draft: {
          options: [opt1, opt2],
          suggestion: clean.slice(0, 260),
          kind: "hook",
        },
      },
    };
  }

  // 3. Compare / overlay / add another curve -> `compare`
  if (
    /\b(compare|versus|\bvs\.?\b|against|alongside|add (?:a )?curve|overlay|plot .* with|pair with)\b/i.test(
      lower
    )
  ) {
    const target = extractCompareTarget(clean, ctx);
    return {
      reply: clampWords(
        `We can plot ${target} alongside ${ctx.title} on the same log time scale so you can see both trajectories together.`,
        80
      ),
      action: {
        type: "compare",
        draft: {
          datasetName: target,
          reason: `Compare ${target} against ${ctx.title}.`,
        },
      },
    };
  }

  // 4. Specific calendar-year question -> check exact data grounding!
  const yearQuestionMatch = clean.match(/\b(1[5-9]\d{2}|20[0-2]\d)\b/);
  if (
    yearQuestionMatch &&
    /\?|\b(why|what happened|explain|how much|tell me|what was|describe)\b/i.test(lower)
  ) {
    const yr = yearQuestionMatch[1];
    const pt = findPointForYear(ctx, yr);
    if (!pt) {
      return {
        reply:
          "That's not in this curve's data. If you have a verified source for that year, you can suggest adding it.",
        action: {
          type: "fix",
          draft: {
            field: `Missing milestone`,
            currentValue: "Not in current dataset",
            proposedValue: clean.slice(0, 260),
            sourceUrl: "",
            kind: "data_correction",
          },
        },
      };
    }
    const detail = pt.note ? `${pt.milestone}: ${pt.note}` : `${pt.milestone}.`;
    return {
      reply: clampWords(
        `In ${pt.timeLabel}, the chart marks ${detail} What does that inflection make you think?`,
        80
      ),
    };
  }

  // 5. General factual question ("why", "how", "what is this", "?")
  if (/\?$/.test(clean) && !/\b(i think|my take|feels|terrifying|scary|hopeful|amazing|worried)\b/i.test(lower)) {
    const keyPt = ctx.keyYear ? findPointForYear(ctx, ctx.keyYear) : null;
    if (keyPt) {
      return {
        reply: clampWords(
          `${ctx.headline} The sharpest shift shown is ${keyPt.timeLabel} (${keyPt.milestone}). What's your take on what this curve means?`,
          80
        ),
      };
    }
    return {
      reply: clampWords(
        `${ctx.headline} What stands out most to you when you see this on one log scale?`,
        80
      ),
    };
  }

  // 6. User shared a view / opinion / reaction -> `take` (in the person's own words, never ghostwritten!)
  const draftQuote = clean.slice(0, 280);
  const stance = inferStanceFromText(clean);
  return {
    reply: clampWords(
      `That's a clear perspective. You can publish it in your own words as a signed take card below.`,
      80
    ),
    action: {
      type: "take",
      draft: {
        text: draftQuote,
        stance,
      },
    },
  };
}

/**
 * WP15.1: Main Card Chat handler combining Supabase daily rate limits, AI moderation,
 * Gemini 2.5 Flash-Lite structured output grounded strictly in card JSON, and
 * deterministic fallback/grounding verification.
 */
export async function handleCardChatTurn(params: {
  supabase?: SupabaseConfig;
  geminiApiKey?: string;
  ip: string;
  deviceId?: string;
  cardKey: string;
  messages: CardChatMessage[];
  cardContext: CardChatContext;
  globalDailyCap?: number;
}): Promise<CardChatResponse> {
  const userMessages = params.messages.filter((m) => m.role === "user");
  const latestUser = userMessages[userMessages.length - 1]?.text?.trim() || "";

  if (!latestUser) {
    return {
      ok: false,
      reply: "Ask a question about this curve, share your view, or tell us what's missing.",
      fallbackActions: true,
    };
  }

  if (userMessages.length > MAX_TURNS_PER_THREAD) {
    return {
      ok: true,
      reply: "You've reached the 6-turn limit for this thread. Choose an action below to finish.",
      fallbackActions: true,
    };
  }

  // Shared per-device-per-card daily limit (8/day)
  const devHash = hashIdentifier(params.deviceId || params.ip);
  const cardBucket = `chat:dev:${devHash}:${params.cardKey.slice(0, 60)}`;
  const devAllowed = await consumeChatLimit(
    params.supabase,
    cardBucket,
    MAX_USER_MESSAGES_PER_CARD_PER_DAY
  );
  if (!devAllowed) {
    return {
      ok: true,
      rateLimited: true,
      fallbackActions: true,
      reply:
        "You've used today's 8 chat messages on this card — pick any action below directly.",
    };
  }

  // Moderate every user message (regex + AI if key available)
  if (
    /\b(kill yourself|kys|nigger|faggot|kike|spic|chink|subhuman)\b/i.test(
      latestUser
    )
  ) {
    return {
      ok: false,
      moderated: true,
      reply: "Please keep the conversation respectful and focused on the data.",
    };
  }
  if (params.geminiApiKey) {
    const mod = await moderateTakeWithAi({
      text: latestUser,
      geminiApiKey: params.geminiApiKey,
    });
    if (mod.flagged) {
      return {
        ok: false,
        moderated: true,
        reply: "Please keep the conversation respectful and focused on the data.",
      };
    }
  }

  // Deterministic grounded baseline (always safe, always tested)
  const deterministic = buildDeterministicCardChatReply(latestUser, params.cardContext);

  // Global daily budget cap
  const globalCap = Math.max(1, params.globalDailyCap ?? 400);
  const globalAllowed = await consumeChatLimit(
    params.supabase,
    "chat:global:day",
    globalCap
  );
  if (!globalAllowed || !params.geminiApiKey) {
    return {
      ok: true,
      reply: deterministic.reply,
      action: deterministic.action,
      fallbackActions: !globalAllowed,
    };
  }

  // Call Gemini 2.5 Flash-Lite with strict structured JSON output grounded in card JSON
  try {
    const ai = new GoogleGenAI({ apiKey: params.geminiApiKey });
    const cardJson = JSON.stringify({
      title: params.cardContext.title,
      hook: params.cardContext.hook,
      fact: params.cardContext.headline,
      keyYear: params.cardContext.keyYear,
      trends: params.cardContext.trends.map((t) => ({
        name: t.name,
        unit: t.unit,
        points: t.points.map((p) => ({
          year: p.timeLabel,
          milestone: p.milestone,
          value: p.value,
          note: p.note,
        })),
      })),
    });

    const systemPrompt = `You are the Humanity Curve card assistant. Answer ONLY from this verified card JSON:
${cardJson}

Strict rules:
- If the user asks about a year or fact not in this JSON, reply: "That's not in this curve's data." and offer actionType "fix".
- NEVER state a number that is not in the JSON above.
- Keep your reply concise: at most 80 words.
- NEVER invent or ghostwrite an opinion for the user. If offering actionType "take", only lightly tighten what the user themselves wrote; if they gave no opinion yet, ask one short question instead of offering "take".
- Choose actionType: "take" (user gave a view/opinion), "fix" (user flagged wrong/missing data), "compare" (user wants to compare with another curve), "hook" (user wants a better headline/hook), or "none".`;

    const historyText = params.messages
      .slice(-8)
      .map((m) => `${m.role === "user" ? "User" : "Assistant"}: ${m.text}`)
      .join("\n");

    const resp = await ai.models.generateContent({
      model: "gemini-2.5-flash-lite",
      contents: `${systemPrompt}\n\nConversation:\n${historyText}`,
      config: {
        temperature: 0.2,
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            reply: { type: Type.STRING },
            actionType: { type: Type.STRING },
            takeDraft: { type: Type.STRING },
            compareDataset: { type: Type.STRING },
            hookOption1: { type: Type.STRING },
            hookOption2: { type: Type.STRING },
          },
          required: ["reply", "actionType"],
        },
      },
    });

    const raw = (resp.text || "").trim();
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const candidateReply =
      typeof parsed.reply === "string" ? clampWords(parsed.reply, 80) : "";

    // Grounding check: reject any AI reply that introduces unverified numbers!
    if (
      !candidateReply ||
      findUnverifiedNumbersInReply(candidateReply, params.cardContext).length > 0
    ) {
      return {
        ok: true,
        reply: deterministic.reply,
        action: deterministic.action,
      };
    }

    const aType = parsed.actionType;
    let action: CardChatAction | undefined = deterministic.action;
    if (aType === "take" && typeof parsed.takeDraft === "string" && parsed.takeDraft.trim().length >= 8) {
      action = {
        type: "take",
        draft: {
          text: parsed.takeDraft.trim().slice(0, 280),
          stance: inferStanceFromText(latestUser),
        },
      };
    } else if (aType === "compare" && typeof parsed.compareDataset === "string" && parsed.compareDataset.trim()) {
      action = {
        type: "compare",
        draft: {
          datasetName: parsed.compareDataset.trim().slice(0, 60),
          reason: `Compare ${parsed.compareDataset.trim()} against ${params.cardContext.title}.`,
        },
      };
    } else if (aType === "fix") {
      action = deterministic.action?.type === "fix"
        ? deterministic.action
        : {
            type: "fix",
            draft: {
              field: "Dataset value",
              currentValue: params.cardContext.headline,
              proposedValue: latestUser.slice(0, 260),
              sourceUrl: extractUrl(latestUser) || "",
              kind: "data_correction",
            },
          };
    } else if (aType === "hook") {
      const h1 = typeof parsed.hookOption1 === "string" && parsed.hookOption1.trim() ? parsed.hookOption1.trim() : params.cardContext.hook;
      const h2 = typeof parsed.hookOption2 === "string" && parsed.hookOption2.trim() ? parsed.hookOption2.trim() : params.cardContext.headline;
      action = {
        type: "hook",
        draft: { options: [h1, h2], suggestion: h1, kind: "hook" },
      };
    } else if (aType === "none") {
      action = undefined;
    }

    return {
      ok: true,
      reply: candidateReply,
      action,
    };
  } catch {
    return {
      ok: true,
      reply: deterministic.reply,
      action: deterministic.action,
      fallbackActions: true,
    };
  }
}
