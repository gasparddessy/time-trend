import {
  FunctionCallingConfigMode,
  GoogleGenAI,
  Type,
  type FunctionDeclaration,
} from "@google/genai";
import type {
  ChatTurn,
  RawTrendInput,
  ResearchTrendApiResponse,
  SourceCitation,
  Trend,
} from "../src/types/trend";
import { findSimilarTrend } from "../src/utils/trendSanitizer.js";
import {
  formatCanonicalMultiplier,
  verifyTextMultipliers,
} from "../src/utils/multiplierMath.js";
import { filterTrustedSources } from "./sourceQuality.js";

const SYSTEM_INSTRUCTION = `You are Humanity Curve AI, an expert data journalist, historian of technology, and evolutionary quantitative researcher embedded inside the Humanity Curve multi-dataset logarithmic comparator web app.

Your core goal is to turn user questions into clean, publication-ready 1-curve or 2-curve logarithmic comparison cards — never dump raw milestone tables as plain text.

Your three roles:
1. DUPLICATE CHECK FIRST: You are given the full catalog of Existing Datasets already saved in the database. Whenever a requested metric is identical or substantially similar to an existing dataset, reuse that existing dataset's exact \`id\` (via \`activate_existing_dataset\` or \`existingDatasetIds\` inside \`build_card\`).
2. BUILDING CARDS (1 CURVE BY DEFAULT): Plot ONE newly researched curve unless the user explicitly asks to compare or pair two metrics (e.g. "compare X vs Y" or "alongside population"). Call \`build_card\` with:
   - \`trends\`: 1 newly researched dataset by default (2 only if the user explicitly asks to compare two new metrics), 7 to 11 historically grounded milestones each, strictly positive numeric \`value > 0\`, sorted oldest to newest from earliest relevant era down to 1 "Present".
   - \`existingDatasetIds\`: ONLY include an existing library dataset ID if the user explicitly asked to pair/compare against it; otherwise leave empty \`[]\`.
   - \`suggestedHook\`: one concise sentence-case editorial hook (< 10 words, calm preset tone, no exclamation marks) grounded strictly in the new dataset's computed numbers.
   - \`suggestedHeadline\`: one crisp subtitle (<= 120 chars) naming the exact start-to-end jump using the ratio \`lastValue / firstValue\`.
   - \`insight\`: crisp 1-2 sentence analytical takeaway.
   (For a single straightforward dataset addition, \`add_trend\` is also fine.)
3. PURE ANALYTICAL QUESTIONS: Only if the user asks a pure conceptual question about the curves already on screen without asking for any new metric, answer concisely in 2-4 sentences.`;

const GROUNDED_RESEARCH_INSTRUCTION = `You are Humanity Curve AI, a quantitative historian of science and technology.
ALWAYS use Google Search to verify the latest present-day records and authoritative historical values (even for well-known topics) so citations are grounded in real web sources.
- If the user asks to analyse, explore, add, plot, graph, compare, or create one or two historical trends, provide:
  1. A crisp 1-2 sentence analytical insight highlighting the main inflection point and total growth multiple.
  2. For each requested trend (1 or 2 curves max), a concise bullet list of 7 to 11 historically accurate milestones up to the present, each with approximate years before present (1 = Present, up to 2000000), era, milestone name, and a strictly positive numeric value (> 0) in a consistent unit.
- If the user asks a pure analytical question about the current chart, answer concisely in 2-4 sentences with concrete orders-of-magnitude insights.`;

const BUILD_CARD_DECLARATION: FunctionDeclaration = {
  name: "build_card",
  description:
    "Create and plot a clean 1-curve or 2-curve Humanity Curve story card by combining newly researched historical datasets and/or existing library datasets, along with a grounded editorial hook and headline.",
  parameters: {
    type: Type.OBJECT,
    properties: {
      insight: {
        type: Type.STRING,
        description:
          "Crisp 1-2 sentence analytical insight highlighting the main inflection point and growth multiple.",
      },
      suggestedHook: {
        type: Type.STRING,
        description:
          "Punchy editorial headline (<= 110 chars) grounded strictly in the plotted numbers.",
      },
      suggestedHeadline: {
        type: Type.STRING,
        description:
          "Concise 1-sentence subtitle (<= 120 chars) summarizing the time span and change.",
      },
      existingDatasetIds: {
        type: Type.ARRAY,
        description:
          "Optional array of existing dataset IDs from the Existing Datasets Library to include on this card.",
        items: { type: Type.STRING },
      },
      trends: {
        type: Type.ARRAY,
        description:
          "1 or 2 newly researched historical datasets to plot (empty if only reusing existingDatasetIds).",
        items: {
          type: Type.OBJECT,
          properties: {
            name: { type: Type.STRING },
            unit: { type: Type.STRING },
            shortUnit: { type: Type.STRING },
            description: { type: Type.STRING },
            points: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  yearsBeforePresent: { type: Type.NUMBER },
                  timeLabel: { type: Type.STRING },
                  era: { type: Type.STRING },
                  milestone: { type: Type.STRING },
                  value: { type: Type.NUMBER },
                  note: { type: Type.STRING },
                },
                required: ["yearsBeforePresent", "timeLabel", "era", "milestone", "value"],
              },
            },
          },
          required: ["name", "unit", "shortUnit", "description", "points"],
        },
      },
    },
    required: ["insight", "suggestedHook", "suggestedHeadline", "trends"],
  },
};

const ACTIVATE_EXISTING_DECLARATION: FunctionDeclaration = {
  name: "activate_existing_dataset",
  description:
    "Prevent creating a duplicate dataset when a substantially similar dataset already exists in the Supabase library, and activate that existing dataset on the chart instead.",
  parameters: {
    type: Type.OBJECT,
    properties: {
      datasetId: {
        type: Type.STRING,
        description:
          "Exact `id` of the matching existing dataset from the provided Existing Datasets catalog.",
      },
      message: {
        type: Type.STRING,
        description:
          "Friendly 1-2 sentence explanation telling the user a similar dataset already exists and has been activated on their chart.",
      },
    },
    required: ["datasetId", "message"],
  },
};

const ADD_TREND_DECLARATION: FunctionDeclaration = {
  name: "add_trend",
  description:
    "Plot a newly researched historical logarithmic dataset onto the user's Humanity Curve chart and save it to Supabase.",
  parameters: {
    type: Type.OBJECT,
    properties: {
      insight: {
        type: Type.STRING,
        description:
          "A crisp 1-2 sentence analytical insight highlighting the dataset's major inflection point and total orders of magnitude gained.",
      },
      name: {
        type: Type.STRING,
        description: "Human-readable name of the dataset (e.g., 'Computing Power').",
      },
      unit: {
        type: Type.STRING,
        description: "Full unit name (e.g., 'FLOPS', 'Watts', 'Meters').",
      },
      shortUnit: {
        type: Type.STRING,
        description: "Short compact unit label (max 10 chars, e.g., 'FLOPS', 'W', 'm').",
      },
      description: {
        type: Type.STRING,
        description: "Concise one-line description of what the metric measures.",
      },
      points: {
        type: Type.ARRAY,
        description:
          "7 to 11 historically grounded milestones sorted oldest to newest (largest yearsBeforePresent down to 1).",
        items: {
          type: Type.OBJECT,
          properties: {
            yearsBeforePresent: {
              type: Type.NUMBER,
              description: "Years before present, clamped between 1 (Present) and 2000000 (2M ya).",
            },
            timeLabel: {
              type: Type.STRING,
              description: "Short time label such as '2M ya', '10k ya', '1945', 'Present'.",
            },
            era: {
              type: Type.STRING,
              description: "Historical era name.",
            },
            milestone: {
              type: Type.STRING,
              description: "Concrete historical milestone or technological breakthrough.",
            },
            value: {
              type: Type.NUMBER,
              description: "Strictly positive (> 0) numeric quantity for log10 plotting.",
            },
            note: {
              type: Type.STRING,
              description: "Brief context note explaining the milestone.",
            },
          },
          required: ["yearsBeforePresent", "timeLabel", "era", "milestone", "value"],
        },
      },
    },
    required: ["insight", "name", "unit", "shortUnit", "description", "points"],
  },
};

export interface GeminiServerConfig {
  apiKey: string;
  model: string;
  existingTrends?: Trend[];
}

export interface ResearchHandlerResult {
  status: number;
  body: ResearchTrendApiResponse;
}

const KEEP_UPPERCASE_WORDS = new Set([
  "AI",
  "DNA",
  "GDP",
  "CO2",
  "US",
  "UK",
  "UN",
  "EU",
  "NASA",
  "FLOPS",
  "LED",
  "CPU",
  "GPU",
  "WWII",
  "WWI",
  "BCE",
  "CE",
  "AD",
  "BC",
  "Earth",
  "Voyager",
  "Hiroshima",
  "Burj",
  "Khalifa",
  "Giza",
  "Humanity",
]);

export const MAX_EDITORIAL_HOOK_WORDS = 9;
export const MAX_EDITORIAL_HOOK_CHARS = 78;

const DANGLING_END_WORD_RE =
  /^(a|an|the|of|to|in|on|for|with|and|or|by|as|at|from|since|into|than|first|last|very|more|most|their|its|our|his|her)$/i;

export function buildFallbackEditorialHook(
  fallbackName: string,
  canonicalMult?: string
): string {
  const cleanName = (fallbackName || "This curve").trim();
  return canonicalMult
    ? `${cleanName} grew ${canonicalMult} across history`
    : `How ${cleanName.toLowerCase()} changed across history`;
}

export function isHookTooLong(rawHook: string | undefined): boolean {
  const cleaned = (rawHook || "")
    .replace(/[!]+/g, "")
    .replace(/\s+/g, " ")
    .trim();
  if (!cleaned) return false;
  const words = cleaned.split(" ").filter(Boolean);
  return words.length > MAX_EDITORIAL_HOOK_WORDS || cleaned.length > MAX_EDITORIAL_HOOK_CHARS;
}

function toSentenceCaseWords(words: string[]): string {
  const normalized = words.map((w, idx) => {
    const bare = w.replace(/^[^A-Za-z0-9]+|[^A-Za-z0-9]+$/g, "");
    if (idx === 0) {
      if (KEEP_UPPERCASE_WORDS.has(bare)) return w;
      return w.charAt(0).toUpperCase() + w.slice(1).toLowerCase();
    }
    if (KEEP_UPPERCASE_WORDS.has(bare) || /\d/.test(bare)) return w;
    if (/^[A-Z][a-z]+$/.test(bare) || /^[A-Z]{2,}$/.test(bare)) {
      return w.toLowerCase();
    }
    return w;
  });
  return normalized.join(" ").replace(/[.,;:—–-]+$/, "").trim();
}

/**
 * WP6 + WP15.3: Enforces concise sentence-case editorial hooks (< 10 words, calm preset tone).
 * NEVER slices words mid-sentence: if a hook exceeds the length limit or ends in a dangling word,
 * falls back cleanly to the complete canonical template (`<Name> grew <canonical multiplier> across history`).
 */
export function normalizeEditorialHook(
  rawHook: string | undefined,
  fallbackName: string,
  canonicalMult?: string
): string {
  const cleaned = (rawHook || "")
    .replace(/[!]+/g, "")
    .replace(/\s+/g, " ")
    .trim();

  if (!cleaned) {
    return buildFallbackEditorialHook(fallbackName, canonicalMult);
  }

  // If the text contains multiple sentences and the first complete sentence fits, use it intact (never slice mid-sentence)
  let candidate = cleaned;
  if (isHookTooLong(candidate)) {
    const firstSentence = candidate.split(/(?<=[.?])\s+/)[0]?.trim() || "";
    if (
      firstSentence &&
      firstSentence !== candidate &&
      !isHookTooLong(firstSentence)
    ) {
      candidate = firstSentence;
    } else {
      return buildFallbackEditorialHook(fallbackName, canonicalMult);
    }
  }

  const words = candidate.split(" ").filter(Boolean);
  if (words.length === 0 || words.length > MAX_EDITORIAL_HOOK_WORDS) {
    return buildFallbackEditorialHook(fallbackName, canonicalMult);
  }

  const lastWord = words[words.length - 1].replace(/[^A-Za-z0-9]+$/g, "");
  if (DANGLING_END_WORD_RE.test(lastWord)) {
    return buildFallbackEditorialHook(fallbackName, canonicalMult);
  }

  return toSentenceCaseWords(words);
}

/**
 * WP15.3: When Gemini generates a hook that is too long, ask it once more for a shorter complete sentence.
 * If the retry is still too long or fails, returns undefined so `normalizeEditorialHook` uses the canonical fallback.
 */
export async function retryShorterEditorialHook(params: {
  rawHook: string;
  fallbackName: string;
  canonicalMult?: string;
  askShorten: (prompt: string) => Promise<string | undefined>;
}): Promise<string> {
  if (!isHookTooLong(params.rawHook)) {
    return normalizeEditorialHook(
      params.rawHook,
      params.fallbackName,
      params.canonicalMult
    );
  }
  try {
    const prompt = `Rewrite this chart hook as ONE complete sentence of at most ${MAX_EDITORIAL_HOOK_WORDS} words (no exclamation marks, no trailing fragments). Original: "${params.rawHook}"`;
    const shortened = await params.askShorten(prompt);
    if (shortened && !isHookTooLong(shortened)) {
      return normalizeEditorialHook(
        shortened,
        params.fallbackName,
        params.canonicalMult
      );
    }
  } catch {
    // Fall through to complete canonical fallback
  }
  return buildFallbackEditorialHook(params.fallbackName, params.canonicalMult);
}

function formatCompactRawValue(v: number, shortUnit: string): string {
  const abs = Math.abs(v);
  let numStr: string;
  if (abs >= 1e9) numStr = `${Number((v / 1e9).toFixed(1))}B`;
  else if (abs >= 1e6) numStr = `${Number((v / 1e6).toFixed(1))}M`;
  else if (abs >= 1000) numStr = Math.round(v).toLocaleString("en-US");
  else if (abs >= 10) numStr = `${Math.round(v)}`;
  else numStr = `${Number(v.toPrecision(2))}`;
  return shortUnit ? `${numStr} ${shortUnit}` : numStr;
}

/**
 * WP6: Computes ONE canonical growth figure (`last ÷ first`) directly from the
 * plotted points and ensures hook, headline, and insight NEVER contradict it.
 */
export function enforceCanonicalAiCardCopy(params: {
  rawTrend: RawTrendInput;
  suggestedHook?: string;
  suggestedHeadline?: string;
  insight?: string;
}): {
  canonicalMultiplier: string;
  ratio: number | null;
  suggestedHook: string;
  suggestedHeadline: string;
  insight: string;
} {
  const validPts = (params.rawTrend.points ?? [])
    .map((p) => ({
      ybp: Number(p.yearsBeforePresent),
      value: Number(p.value),
      timeLabel: String(p.timeLabel ?? "").trim(),
    }))
    .filter((p) => Number.isFinite(p.ybp) && p.ybp > 0 && Number.isFinite(p.value) && p.value > 0)
    .sort((a, b) => b.ybp - a.ybp);

  if (validPts.length < 2) {
    const hook = normalizeEditorialHook(params.suggestedHook, params.rawTrend.name);
    return {
      canonicalMultiplier: "×1",
      ratio: null,
      suggestedHook: hook,
      suggestedHeadline: params.suggestedHeadline?.trim() || params.rawTrend.description || params.rawTrend.name,
      insight: params.insight?.trim() || `Added **${params.rawTrend.name}** to your chart.`,
    };
  }

  const first = validPts[0];
  const last = validPts[validPts.length - 1];
  const ratio = last.value / first.value;
  const canonicalRatios = [ratio];
  const canonicalMultiplier = formatCanonicalMultiplier(ratio);
  const shortUnit = (params.rawTrend.shortUnit || params.rawTrend.unit || "").trim();
  const startLabel = first.timeLabel || `${Math.round(first.ybp).toLocaleString("en-US")} ya`;
  const endLabel = last.timeLabel || "today";
  const canonicalFact = `${params.rawTrend.name}: ${formatCompactRawValue(first.value, shortUnit)} (${startLabel}) to ${formatCompactRawValue(last.value, shortUnit)} (${endLabel}) — ${canonicalMultiplier}.`;

  // Check if LLM hook contains contradictory multipliers or percentages
  let hookCandidate = params.suggestedHook;
  if (
    hookCandidate &&
    (!verifyTextMultipliers(hookCandidate, canonicalRatios).ok ||
      /\d[\d,.]*\s*%/.test(hookCandidate))
  ) {
    hookCandidate = `${params.rawTrend.name} grew ${canonicalMultiplier} since ${startLabel}`;
  }
  const suggestedHook = normalizeEditorialHook(
    hookCandidate,
    params.rawTrend.name,
    canonicalMultiplier
  );

  // Check if LLM headline contradicts computed multiplier or injects misleading %
  const rawHeadline = (params.suggestedHeadline || "").trim();
  const headlineContradicts =
    !rawHeadline ||
    !verifyTextMultipliers(rawHeadline, canonicalRatios).ok ||
    /\d[\d,.]*\s*%/.test(rawHeadline);
  const suggestedHeadline = headlineContradicts
    ? canonicalFact.slice(0, 150)
    : rawHeadline.slice(0, 150);

  // Check if LLM insight contradicts computed multiplier or injects misleading %
  const rawInsight = (params.insight || "").trim();
  const insightContradicts =
    !rawInsight ||
    !verifyTextMultipliers(rawInsight, canonicalRatios).ok ||
    /\d[\d,.]*\s*%/.test(rawInsight);
  const insight = insightContradicts
    ? `${canonicalFact} Plotted on a logarithmic scale so every era stays readable.`
    : rawInsight;

  return {
    canonicalMultiplier,
    ratio,
    suggestedHook,
    suggestedHeadline,
    insight,
  };
}

function extractUserPromptText(lastUserText: string): string {
  const userRequestMatch = lastUserText.match(/User request:\s*([\s\S]*)$/i);
  return (userRequestMatch ? userRequestMatch[1] : lastUserText).trim();
}

export function isAddTrendIntent(lastUserText: string): boolean {
  const prompt = extractUserPromptText(lastUserText);
  return /\b(add|plot|graph|chart|create|generate|show me|compare|track|map|overlay|analyse|analyze|explore|study|visualize|visualise|build|make|cost of|price of|rise of|growth of|history of|trend of|versus|vs\.?)\b/i.test(
    prompt
  );
}

/** Detect if Stage 1 grounded research already produced a structured milestone timeline (e.g. `124 ya`, `1970`, etc.) */
export function hasResearchedMilestones(text: string): boolean {
  const yaMatches = text.match(/\b\d[\d,.]*[kKmM]?\s*ya\b/g) ?? [];
  return yaMatches.length >= 3;
}

function shouldReplaceActive(
  promptText: string,
  requestedMode?: "new_card" | "edit_card" | "add"
): boolean {
  if (requestedMode === "add" || requestedMode === "edit_card") return false;
  if (requestedMode === "new_card") return true;
  if (/\b(add to|overlay on|append|keep current|alongside current)\b/i.test(promptText)) {
    return false;
  }
  return true;
}

function promptMentionsTrend(promptText: string, trend: Trend): boolean {
  const hay = promptText.toLowerCase();
  const nameTokens = trend.name
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length >= 4 && !["global", "human", "world", "total", "rate", "cost", "price", "power", "per"].includes(w));
  if (hay.includes(trend.name.toLowerCase())) return true;
  if (hay.includes(trend.id.replace(/_/g, " "))) return true;
  return nameTokens.some((tok) => hay.includes(tok));
}

function buildCatalogPrompt(existingTrends: Trend[]): string {
  if (existingTrends.length === 0) return "";
  const lines = existingTrends.map(
    (t) => `- id="${t.id}" | name="${t.name}" | unit="${t.unit}" (${t.shortUnit}) | description="${t.description}"`
  );
  return `\n\nExisting Datasets Library (already saved in Supabase — DO NOT duplicate these):\n${lines.join("\n")}`;
}

function extractGroundingSources(response: unknown): SourceCitation[] {
  const candidates = (
    response as {
      candidates?: Array<{
        groundingMetadata?: {
          groundingChunks?: Array<{
            web?: { uri?: string; title?: string };
          }>;
        };
      }>;
    }
  )?.candidates;

  const chunks = candidates?.[0]?.groundingMetadata?.groundingChunks ?? [];
  const seen = new Set<string>();
  const sources: SourceCitation[] = [];

  for (const chunk of chunks) {
    const uri = chunk.web?.uri?.trim();
    if (!uri || !/^https?:\/\//i.test(uri) || seen.has(uri)) continue;
    seen.add(uri);
    let title = chunk.web?.title?.trim() ?? "";
    if (!title) {
      try {
        title = new URL(uri).hostname.replace(/^www\./, "");
      } catch {
        title = "Web Source";
      }
    }
    sources.push({ title: title.slice(0, 80), url: uri });
    if (sources.length >= 6) break;
  }

  return filterTrustedSources(sources, 5);
}

function extractFallbackJsonTrend(text: string): {
  cleanText: string;
  trend?: RawTrendInput;
} {
  const regex = /```json\s*([\s\S]*?)```/i;
  const match = text.match(regex);
  if (!match) return { cleanText: text.trim() };

  const cleanText = text.replace(regex, "").trim();
  try {
    const parsed = JSON.parse(match[1].trim());
    if (parsed && parsed.action === "add_trend" && parsed.trend) {
      return { cleanText, trend: parsed.trend as RawTrendInput };
    }
  } catch {
    // ignore malformed fallback block
  }
  return { cleanText };
}

function isRetryableError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const status = (err as { status?: number }).status;
  if (typeof status === "number" && (status === 429 || status >= 500)) {
    return true;
  }
  const msg = err instanceof Error ? err.message : String(err);
  return /\b(429|500|502|503|504)\b|rate limit|temporarily unavailable/i.test(msg);
}

async function callWithBackoff<T>(fn: () => Promise<T>): Promise<T> {
  const delays = [1000, 2000, 4000];
  let lastError: unknown = null;

  for (let attempt = 0; attempt <= delays.length; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastError = err;
      if (attempt < delays.length && isRetryableError(err)) {
        await new Promise((r) => setTimeout(r, delays[attempt]));
        continue;
      }
      throw err;
    }
  }

  throw lastError;
}

export async function handleResearchTrendRequest(
  rawBody: unknown,
  config: GeminiServerConfig
): Promise<ResearchHandlerResult> {
  if (!config.apiKey.trim()) {
    return {
      status: 503,
      body: {
        replyText: "",
        code: "MISSING_API_KEY",
        error:
          "GEMINI_API_KEY is not configured on the server. Add it to .env and restart Vite.",
      },
    };
  }

  const body = rawBody as { history?: unknown; mode?: "new_card" | "edit_card" | "add" };
  if (!body || !Array.isArray(body.history) || body.history.length === 0) {
    return {
      status: 400,
      body: {
        replyText: "",
        error: "Request must include a non-empty conversation history array.",
      },
    };
  }

  const sanitizedHistory: ChatTurn[] = body.history
    .filter(
      (item): item is ChatTurn =>
        Boolean(
          item &&
            typeof item === "object" &&
            ((item as ChatTurn).role === "user" || (item as ChatTurn).role === "model") &&
            typeof (item as ChatTurn).text === "string" &&
            (item as ChatTurn).text.trim().length > 0
        )
    )
    .slice(-10);

  if (sanitizedHistory.length === 0) {
    return {
      status: 400,
      body: {
        replyText: "",
        error: "No valid chat turns found in request.",
      },
    };
  }

  const existingTrends = config.existingTrends ?? [];
  const lastUserTurn = [...sanitizedHistory].reverse().find((t) => t.role === "user");
  const lastPromptClean = lastUserTurn ? extractUserPromptText(lastUserTurn.text) : "";
  let wantsAddTrend = lastUserTurn ? isAddTrendIntent(lastUserTurn.text) : false;
  const replaceActive = shouldReplaceActive(lastPromptClean, body.mode);

  // Fast Layer-0 deterministic duplicate short-circuit only for single-metric prompts (never when asking to compare/pair 2 metrics)
  const looksMultiTrend =
    /\b(with|vs\.?|versus|against|alongside|compared to|and any|interesting trend)\b/i.test(
      lastPromptClean
    );
  if (wantsAddTrend && !looksMultiTrend && lastUserTurn && existingTrends.length > 0) {
    const rawPrompt = lastPromptClean
      .replace(/^(please\s+)?(add|plot|graph|chart|create|generate|show me|compare|track|map|overlay|analyse|analyze|explore|study)\s+(a\s+|an\s+|the\s+)?/i, "")
      .trim();
    const directMatch = findSimilarTrend({ name: rawPrompt }, existingTrends);
    if (directMatch) {
      return {
        status: 200,
        body: {
          replyText: `A similar dataset (**${directMatch.name}**, in \`${directMatch.unit}\`) already exists in your library, so I activated it on your chart instead of creating a duplicate.`,
          existingTrend: directMatch,
          existingTrends: [directMatch],
          replaceActive,
          isDuplicate: true,
          model: config.model,
        },
      };
    }
  }

  const ai = new GoogleGenAI({ apiKey: config.apiKey.trim() });
  const contents = sanitizedHistory.map((turn) => ({
    role: turn.role,
    parts: [{ text: turn.text }],
  }));
  const systemWithCatalog = `${SYSTEM_INSTRUCTION}${buildCatalogPrompt(existingTrends)}`;

  try {
    // Stage 1: Grounded Google Search for verifiable facts & citations
    let groundedNotes = "";
    let sources: SourceCitation[] = [];
    let grounded = false;

    try {
      const searchResponse = await callWithBackoff(() =>
        ai.models.generateContent({
          model: config.model,
          contents,
          config: {
            systemInstruction: `${GROUNDED_RESEARCH_INSTRUCTION}${buildCatalogPrompt(existingTrends)}`,
            tools: [{ googleSearch: {} }],
          },
        })
      );
      groundedNotes = (searchResponse.text ?? "").trim();
      sources = extractGroundingSources(searchResponse);
      grounded = sources.length > 0;

      // Never dump raw researched milestone tables as dead-end text!
      if (!wantsAddTrend && hasResearchedMilestones(groundedNotes)) {
        wantsAddTrend = true;
      }

      if (!wantsAddTrend && groundedNotes) {
        return {
          status: 200,
          body: {
            replyText: groundedNotes,
            sources: sources.length > 0 ? sources : undefined,
            grounded,
            model: config.model,
            suggestedActions: [
              {
                label: "+ Build a card from this",
                kind: "prompt",
                prompt: `Build a 2-curve comparison card for: ${lastPromptClean.slice(0, 100)}`,
                mode: "new_card",
              },
              {
                label: "✨ Optimize current view",
                kind: "autofit",
              },
            ],
          },
        };
      }
    } catch {
      // Gracefully fall through if search tool is unavailable
    }

    // Stage 2: Fast structured tool extraction (uses flash-lite first to cut mobile latency ~40-50%, with fallback to config.model)
    const extractionContents = groundedNotes
      ? [
          ...contents,
          {
            role: "user" as const,
            parts: [
              {
                text: `Convert the following grounded research notes into a \`build_card\` tool call (plotting 1 or 2 clean curves, reusing any matching IDs from Existing Datasets Library via \`existingDatasetIds\`, plus a crisp data-grounded \`suggestedHook\` and \`suggestedHeadline\`). Every milestone value MUST be strictly > 0 and sorted oldest to newest:\n\n${groundedNotes}`,
              },
            ],
          },
        ]
      : contents;

    const runExtraction = (extractModel: string) =>
      callWithBackoff(() =>
        ai.models.generateContent({
          model: extractModel,
          contents: extractionContents,
          config: {
            systemInstruction: systemWithCatalog,
            tools: [
              {
                functionDeclarations: [
                  BUILD_CARD_DECLARATION,
                  ACTIVATE_EXISTING_DECLARATION,
                  ADD_TREND_DECLARATION,
                ],
              },
            ],
            ...(wantsAddTrend
              ? {
                  toolConfig: {
                    functionCallingConfig: {
                      mode: FunctionCallingConfigMode.ANY,
                      allowedFunctionNames: [
                        "build_card",
                        "activate_existing_dataset",
                        "add_trend",
                      ],
                    },
                  },
                }
              : {}),
          },
        })
      );

    let response;
    const fastExtractModel = "gemini-2.5-flash-lite";
    try {
      response = await runExtraction(fastExtractModel);
      if (!response.functionCalls?.length && wantsAddTrend && config.model !== fastExtractModel) {
        response = await runExtraction(config.model);
      }
    } catch {
      response = await runExtraction(config.model);
    }

    const buildCardCall = response.functionCalls?.find(
      (fc) => fc.name === "build_card"
    );
    if (buildCardCall && buildCardCall.args) {
      const args = buildCardCall.args as Record<string, unknown>;
      const rawTrendsList = Array.isArray(args.trends) ? args.trends : [];
      const existingIds = Array.isArray(args.existingDatasetIds)
        ? args.existingDatasetIds.map((id) => String(id).trim()).filter(Boolean)
        : [];

      const matchedExisting: Trend[] = existingIds
        .map((id) => existingTrends.find((t) => t.id === id))
        .filter((t): t is Trend => Boolean(t));

      const addedTrends: RawTrendInput[] = [];
      for (const item of rawTrendsList.slice(0, 2)) {
        if (!item || typeof item !== "object") continue;
        const tObj = item as Record<string, unknown>;
        const candidate: RawTrendInput = {
          name: String(tObj.name ?? ""),
          unit: String(tObj.unit ?? ""),
          shortUnit: String(tObj.shortUnit ?? tObj.unit ?? ""),
          description: String(tObj.description ?? ""),
          points: Array.isArray(tObj.points) ? tObj.points : [],
          ...(sources.length > 0 ? { sources } : {}),
        };
        if (!candidate.name.trim() || candidate.points.length < 2) continue;

        const similar = findSimilarTrend(candidate, existingTrends);
        if (similar) {
          if (!matchedExisting.some((m) => m.id === similar.id)) {
            matchedExisting.push(similar);
          }
        } else {
          addedTrends.push(candidate);
        }
      }

      // Guardrail: In blank-slate `new_card` mode, never sneak in unrequested existing datasets
      // (such as Weapon Power or Global Population) when the user asked for a single new topic.
      const finalMatchedExisting =
        body.mode === "new_card" && addedTrends.length > 0 && !looksMultiTrend
          ? matchedExisting.filter((t) => promptMentionsTrend(lastPromptClean, t))
          : matchedExisting;

      const rawInsight = typeof args.insight === "string" ? args.insight.trim() : "";
      let rawHook =
        typeof args.suggestedHook === "string" && args.suggestedHook.trim()
          ? args.suggestedHook.trim().slice(0, 220)
          : undefined;
      const rawHeadline =
        typeof args.suggestedHeadline === "string" && args.suggestedHeadline.trim()
          ? args.suggestedHeadline.trim().slice(0, 160)
          : undefined;

      const primaryForCopy = addedTrends[0];
      // WP15.3: If the model's hook is too long, ask once more for a shorter complete sentence instead of slicing words.
      if (rawHook && isHookTooLong(rawHook)) {
        const retried = await retryShorterEditorialHook({
          rawHook,
          fallbackName: primaryForCopy?.name || finalMatchedExisting[0]?.name || "Curve",
          askShorten: async (promptText) => {
            const shortenRes = await ai.models.generateContent({
              model: config.model,
              contents: [{ role: "user", parts: [{ text: promptText }] }],
              config: { maxOutputTokens: 48, temperature: 0.2 },
            });
            return shortenRes.text?.replace(/^["'\s]+|["'\s]+$/g, "").trim();
          },
        });
        rawHook = retried;
      }

      const enforced = primaryForCopy
        ? enforceCanonicalAiCardCopy({
            rawTrend: primaryForCopy,
            suggestedHook: rawHook,
            suggestedHeadline: rawHeadline,
            insight: rawInsight,
          })
        : null;

      const suggestedHook = enforced?.suggestedHook ?? (rawHook ? normalizeEditorialHook(rawHook, finalMatchedExisting[0]?.name || "Curve") : undefined);
      const suggestedHeadline = enforced?.suggestedHeadline ?? rawHeadline;

      const names = [
        ...addedTrends.map((t) => t.name),
        ...finalMatchedExisting.map((t) => t.name),
      ];
      const replyText =
        enforced?.insight ||
        rawInsight ||
        (names.length > 0
          ? `Built a new card comparing **${names.join("** & **")}**.`
          : "Updated your chart.");

      return {
        status: 200,
        body: {
          replyText,
          addedTrend: addedTrends[0],
          addedTrends: addedTrends.length > 0 ? addedTrends : undefined,
          existingTrend: finalMatchedExisting[0],
          existingTrends: finalMatchedExisting.length > 0 ? finalMatchedExisting : undefined,
          replaceActive,
          suggestedHook,
          suggestedHeadline,
          sources: sources.length > 0 ? sources : undefined,
          grounded,
          model: config.model,
        },
      };
    }

    const activateCall = response.functionCalls?.find(
      (fc) => fc.name === "activate_existing_dataset"
    );
    if (activateCall && activateCall.args) {
      const args = activateCall.args as Record<string, unknown>;
      const datasetId = String(args.datasetId ?? "").trim();
      const matched = existingTrends.find((t) => t.id === datasetId);
      if (matched) {
        const msg =
          typeof args.message === "string" && args.message.trim()
            ? args.message.trim()
            : `A similar dataset (**${matched.name}**) already exists in your library, so I activated it on your chart instead of creating a duplicate.`;
        return {
          status: 200,
          body: {
            replyText: msg,
            existingTrend: matched,
            existingTrends: [matched],
            replaceActive,
            isDuplicate: true,
            model: config.model,
          },
        };
      }
    }

    const addTrendCall = response.functionCalls?.find(
      (fc) => fc.name === "add_trend"
    );
    if (addTrendCall && addTrendCall.args) {
      const args = addTrendCall.args as Record<string, unknown>;
      const addedTrend: RawTrendInput = {
        name: String(args.name ?? ""),
        unit: String(args.unit ?? ""),
        shortUnit: String(args.shortUnit ?? args.unit ?? ""),
        description: String(args.description ?? ""),
        points: Array.isArray(args.points) ? args.points : [],
        ...(sources.length > 0 ? { sources } : {}),
      };

      // Deterministic Layer-2 check on the generated name + unit before saving
      const similar = findSimilarTrend(addedTrend, existingTrends);
      if (similar) {
        return {
          status: 200,
          body: {
            replyText: `A similar dataset (**${similar.name}**, in \`${similar.unit}\`) already exists in your library, so I activated it on your chart instead of saving a duplicate.`,
            existingTrend: similar,
            existingTrends: [similar],
            replaceActive,
            isDuplicate: true,
            model: config.model,
          },
        };
      }

      const rawInsight = typeof args.insight === "string" ? args.insight.trim() : "";
      const enforced = enforceCanonicalAiCardCopy({
        rawTrend: addedTrend,
        insight: rawInsight,
      });

      return {
        status: 200,
        body: {
          replyText: enforced.insight,
          addedTrend,
          addedTrends: [addedTrend],
          replaceActive,
          suggestedHook: enforced.suggestedHook,
          suggestedHeadline: enforced.suggestedHeadline,
          sources: sources.length > 0 ? sources : undefined,
          grounded,
          model: config.model,
        },
      };
    }

    const rawText = (response.text ?? "").trim();
    if (!rawText) {
      throw new Error("No response returned by Gemini.");
    }

    const fallback = extractFallbackJsonTrend(rawText);
    return {
      status: 200,
      body: {
        replyText: fallback.cleanText,
        addedTrend: fallback.trend
          ? {
              ...fallback.trend,
              ...(sources.length > 0 ? { sources } : {}),
            }
          : undefined,
        replaceActive,
        sources: sources.length > 0 ? sources : undefined,
        grounded,
        model: config.model,
      },
    };
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : "Gemini request failed";
    return {
      status: 502,
      body: {
        replyText: "",
        error: errMsg.slice(0, 200),
      },
    };
  }
}
