import { GoogleGenAI, Type } from "@google/genai";
import type {
  AxisMode,
  CardPatch,
  ResearchTrendApiResponse,
  StoryTheme,
  TimeWindowId,
  Trend,
} from "../src/types/trend";
import {
  formatCanonicalMultiplier,
  verifyTextMultipliers,
} from "../src/utils/multiplierMath.js";
import {
  handleResearchTrendRequest,
  normalizeEditorialHook,
  type GeminiServerConfig,
} from "./geminiResearcher.js";

export interface CardEditorTrendRef {
  id: string;
  name: string;
  unit?: string;
  shortUnit?: string;
  startLabel?: string;
  endLabel?: string;
  firstValue?: number;
  lastValue?: number;
}

export interface CardEditorState {
  activeTrends: CardEditorTrendRef[];
  heroTrendId?: string | null;
  hook?: string;
  headline?: string;
  timeWindow?: TimeWindowId;
  yMode?: AxisMode;
  theme?: StoryTheme;
}

export interface CardEditResult {
  status: number;
  body: ResearchTrendApiResponse;
}

const STOP_WORDS = new Set([
  "the",
  "a",
  "an",
  "to",
  "of",
  "for",
  "with",
  "on",
  "in",
  "by",
  "and",
  "or",
  "my",
  "this",
  "that",
  "card",
  "chart",
  "curve",
  "curves",
  "trend",
  "trends",
  "line",
  "lines",
  "please",
  "can",
  "you",
  "make",
  "set",
  "as",
  "from",
  "only",
  "just",
]);

/** Common aliases people type in conversation (e.g. "bomb" -> weapon_power) */
const TREND_ALIASES: Record<string, string[]> = {
  weapon_power: ["bomb", "nuke", "nuclear", "weapons", "weapon", "hiroshima", "tsar bomba"],
  global_population: ["population", "people", "humans", "world population"],
  life_expectancy: ["lifespan", "life expectancy", "longevity", "years lived"],
  child_mortality: ["child mortality", "child survival", "children dying", "infant mortality"],
  malaria_death_rate: ["malaria", "malaria deaths"],
  extreme_poverty_share: ["poverty", "extreme poverty"],
  famine_death_rate: ["famine", "starvation"],
  adult_illiteracy_rate: ["literacy", "illiteracy", "reading"],
  gdp_per_capita: ["gdp per capita", "wealth per person", "income per person", "prosperity"],
  global_gdp: ["global gdp", "world gdp", "world economy", "economy"],
  co2_emissions: ["co2", "carbon", "emissions", "carbon emissions"],
  solar_cost: ["solar", "solar panels", "solar power", "solar price", "photovoltaic"],
  genome_cost: ["genome", "dna", "genes", "reading genes", "sequencing"],
  plastic_production: ["plastic", "plastics"],
  compute_per_dollar: ["compute", "computing", "flops", "chips", "computers"],
  travel_speed: ["speed", "travel speed", "transport", "fastest"],
  farthest_reach: ["reach", "distance", "space", "voyager"],
  stored_information: ["information", "knowledge", "data", "books", "internet"],
  artificial_light: ["light", "lighting", "energy", "lumens"],
  livestock_population: ["livestock", "farm animals", "cattle", "chickens"],
};

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((t) => t.length >= 2 && !STOP_WORDS.has(t));
}

function scoreTrendMatch(
  query: string,
  trend: { id: string; name: string }
): number {
  const q = query.toLowerCase().trim();
  if (!q) return 0;

  const nameLower = trend.name.toLowerCase();
  const idClean = trend.id.replace(/_/g, " ").toLowerCase();

  if (q === nameLower || q === idClean || q === trend.id.toLowerCase()) return 100;
  if (q.includes(nameLower) && nameLower.length >= 4) return 90;
  if (nameLower.includes(q) && q.length >= 4) return 85;

  const aliases = TREND_ALIASES[trend.id] ?? [];
  for (const alias of aliases) {
    const re = new RegExp(`\\b${alias.replace(/\s+/g, "\\s+")}\\b`, "i");
    if (re.test(q)) return 88;
  }

  const qTokens = tokenize(q);
  const nameTokens = tokenize(`${trend.name} ${idClean}`);
  if (qTokens.length === 0 || nameTokens.length === 0) return 0;

  let overlap = 0;
  for (const qt of qTokens) {
    if (
      nameTokens.some(
        (nt) => nt === qt || (qt.length >= 4 && (nt.startsWith(qt) || qt.startsWith(nt)))
      )
    ) {
      overlap += 1;
    }
  }
  if (overlap === 0) return 0;

  const recall = overlap / nameTokens.length;
  const precision = overlap / qTokens.length;
  return Math.round((recall * 0.65 + precision * 0.35) * 75);
}

export function findBestTrendMatch<T extends { id: string; name: string }>(
  query: string,
  candidates: readonly T[],
  minScore = 45
): T | null {
  let best: T | null = null;
  let bestScore = minScore - 1;
  for (const c of candidates) {
    const s = scoreTrendMatch(query, c);
    if (s > bestScore) {
      bestScore = s;
      best = c;
    }
  }
  return best;
}

export function findAllMatchingTrends<T extends { id: string; name: string }>(
  query: string,
  candidates: readonly T[],
  minScore = 52
): T[] {
  const scored = candidates
    .map((c) => ({ c, s: scoreTrendMatch(query, c) }))
    .filter((x) => x.s >= minScore)
    .sort((a, b) => b.s - a.s);
  return scored.map((x) => x.c);
}

function parseTimeWindowFromText(text: string): {
  window: TimeWindowId;
  label: string;
} | null {
  const lower = text.toLowerCase();
  if (/\b(last\s+100\s*years?|past\s+century|since\s+1900|since\s+192\d|100\s*yr)\b/.test(lower)) {
    return { window: "century", label: "last 100 years" };
  }
  if (/\b(last\s+200\s*years?|last\s+250\s*years?|last\s+two\s+centuries|since\s+1800|since\s+1750|modern\s+era|industrial)\b/.test(lower)) {
    return { window: "modern", label: "last 200+ years" };
  }
  if (/\b(last\s+10,?000\s*years?|10k\s*years?|holocene|civilization|since\s+agriculture)\b/.test(lower)) {
    return { window: "holocene", label: "last 10,000 years" };
  }
  if (/\b(full\s+history|all\s+2\s*million|2\s*million\s*years?|2m\s*ya|zoom\s+out\s+(?:all|full)|entire\s+history)\b/.test(lower)) {
    return { window: "full", label: "full 2 million years" };
  }
  return null;
}

function parseYModeFromText(text: string): { mode: AxisMode; label: string } | null {
  const lower = text.toLowerCase();
  if (/\b(relative\s+growth|growth\s+mode|compare\s+growth|from\s+1x|1×|multiples?)\b/.test(lower)) {
    return { mode: "relative", label: "Relative growth" };
  }
  if (/\b(real\s+units?|actual\s+values?|absolute\s+(?:scale|mode|units?)|multi[- ]?axis)\b/.test(lower)) {
    return { mode: "multi", label: "Real units" };
  }
  if (/\b(normalized|0\s*(?:to|–|-)\s*100|shape\s+only)\b/.test(lower)) {
    return { mode: "normalized", label: "Normalized" };
  }
  return null;
}

function parseThemeFromText(text: string): StoryTheme | null {
  const lower = text.toLowerCase();
  if (/\b(dark\s+mode|dark\s+theme|switch\s+to\s+dark|make\s+it\s+dark)\b/.test(lower)) {
    return "dark";
  }
  if (/\b(light\s+mode|light\s+theme|switch\s+to\s+light|make\s+it\s+light)\b/.test(lower)) {
    return "light";
  }
  return null;
}

/**
 * Layer 1: Instant deterministic card edits (<5ms, zero AI latency, zero hallucination).
 * Handles remove, keep-only, swap/replace with library, add from library, promote hero,
 * time window, Y-axis mode, theme, reset title, and auto-fit.
 */
export function tryDeterministicCardEdit(
  promptText: string,
  cardState: CardEditorState,
  existingLibrary: readonly Trend[]
): {
  replyText: string;
  cardPatch?: CardPatch;
  patchSummary?: string;
  needsResearchFor?: { query: string; removeIds?: string[]; replaceHero?: boolean };
} | null {
  const clean = promptText.trim();
  const lower = clean.toLowerCase();
  const active = cardState.activeTrends ?? [];
  const activeIdSet = new Set(active.map((t) => t.id));
  const inactiveLibrary = existingLibrary.filter((t) => !activeIdSet.has(t.id));

  // 1. Replace / Swap X with Y
  const swapMatch = clean.match(
    /\b(?:replace|swap|change|switch)\s+(.+?)\s+(?:with|for|to)\s+(.+?)[.!?]*$/i
  );
  if (swapMatch) {
    const oldPart = swapMatch[1].trim();
    const newPart = swapMatch[2].trim();
    const toRemove = findBestTrendMatch(oldPart, active, 42);
    if (toRemove) {
      const libMatch = findBestTrendMatch(newPart, inactiveLibrary, 52);
      const wasHero =
        cardState.heroTrendId === toRemove.id || active[0]?.id === toRemove.id;
      if (libMatch) {
        return {
          replyText: `Replaced **${toRemove.name}** with **${libMatch.name}** and re-fitted the chart.`,
          patchSummary: `Swapped ${toRemove.name} → ${libMatch.name}`,
          cardPatch: {
            removeTrendIds: [toRemove.id],
            addExistingTrendIds: [libMatch.id],
            ...(wasHero ? { heroTrendId: libMatch.id } : {}),
            autoFit: true,
          },
        };
      }
      return {
        replyText: "",
        needsResearchFor: {
          query: newPart,
          removeIds: [toRemove.id],
          replaceHero: wasHero,
        },
      };
    }
  }

  // 2. Keep ONLY / Just show X
  const keepOnlyMatch = clean.match(
    /\b(?:only\s+keep|keep\s+only|just\s+(?:show|keep)|show\s+only|focus\s+only\s+on)\s+(.+?)[.!?]*$/i
  );
  if (keepOnlyMatch) {
    const targetPhrase = keepOnlyMatch[1].trim();
    const keepActive = findBestTrendMatch(targetPhrase, active, 42);
    if (keepActive) {
      const others = active.filter((t) => t.id !== keepActive.id);
      if (others.length === 0) {
        return {
          replyText: `**${keepActive.name}** is already the only curve on this card.`,
        };
      }
      return {
        replyText: `Kept only **${keepActive.name}** as the main curve and removed ${others.map((o) => `**${o.name}**`).join(", ")}.`,
        patchSummary: `Kept only ${keepActive.name}`,
        cardPatch: {
          removeTrendIds: others.map((o) => o.id),
          heroTrendId: keepActive.id,
          autoFit: true,
        },
      };
    }
  }

  // 3. Remove / Drop / Hide / Delete / Without X
  const removeMatch = clean.match(
    /\b(?:remove|drop|delete|hide|get\s+rid\s+of|take\s+off|without)\s+(.+?)[.!?]*$/i
  );
  if (removeMatch && !/\b(and\s+add|with\s+[a-z])\b/i.test(lower)) {
    const targetPhrase = removeMatch[1].trim();
    // Handle "remove all other curves" / "remove everything else"
    if (/\b(all\s+other|everything\s+else|the\s+other|others|extra)\b/i.test(targetPhrase) && active.length > 1) {
      const heroId = cardState.heroTrendId || active[0].id;
      const hero = active.find((t) => t.id === heroId) || active[0];
      const others = active.filter((t) => t.id !== hero.id);
      return {
        replyText: `Removed the extra curves and kept **${hero.name}** cleanly on its own.`,
        patchSummary: `Kept only ${hero.name}`,
        cardPatch: {
          removeTrendIds: others.map((o) => o.id),
          heroTrendId: hero.id,
          autoFit: true,
        },
      };
    }

    const matchedToRemove = findAllMatchingTrends(targetPhrase, active, 45);
    if (matchedToRemove.length > 0) {
      if (matchedToRemove.length >= active.length) {
        return {
          replyText: `A card needs at least one curve. Tell me what you'd like to **replace ${matchedToRemove[0].name} with** (for example: *"replace ${matchedToRemove[0].name} with Extreme Poverty"*).`,
        };
      }
      const removeIds = matchedToRemove.map((t) => t.id);
      const remaining = active.filter((t) => !removeIds.includes(t.id));
      const removedNames = matchedToRemove.map((t) => t.name).join(" & ");
      const nextHero = remaining.some((r) => r.id === cardState.heroTrendId)
        ? cardState.heroTrendId!
        : remaining[0].id;
      return {
        replyText: `Removed **${removedNames}** and auto-fitted the card around **${remaining[0].name}**.`,
        patchSummary: `Removed ${removedNames}`,
        cardPatch: {
          removeTrendIds: removeIds,
          heroTrendId: nextHero,
          autoFit: true,
        },
      };
    }
  }

  // 4. Promote Hero / Main / Orange curve
  if (
    /\b(main\s+(?:curve|line|trend)|hero|primary|orange|highlight|focus\s+on|put\s+.+\s+first)\b/i.test(
      lower
    ) &&
    !/\b(title|headline|hook)\b/i.test(lower)
  ) {
    const heroMatch = findBestTrendMatch(clean, active, 42);
    if (heroMatch) {
      return {
        replyText: `Set **${heroMatch.name}** as the main highlighted curve.`,
        patchSummary: `Main curve: ${heroMatch.name}`,
        cardPatch: {
          heroTrendId: heroMatch.id,
        },
      };
    }
  }

  // 5. Add / Compare with an existing library curve (or queue research if not in library)
  const addMatch = clean.match(
    /\b(?:add|compare(?:\s+with|\s+to|\s+against)?|overlay|pair(?:\s+with)?|also\s+show|include|versus|vs\.?)\s+(.+?)[.!?]*$/i
  );
  if (addMatch && !/\b(title|headline|hook|take|comment|source)\b/i.test(lower)) {
    const targetPhrase = addMatch[1]
      .replace(/^(a\s+curve\s+for|the\s+curve\s+for|a\s+|an\s+|the\s+)/i, "")
      .trim();
    if (targetPhrase.length >= 2) {
      const alreadyOnChart = findBestTrendMatch(targetPhrase, active, 78);
      if (alreadyOnChart) {
        return {
          replyText: `**${alreadyOnChart.name}** is already plotted on this card. Want me to make it the main curve or zoom to a different era?`,
        };
      }
      const libMatch = findBestTrendMatch(targetPhrase, inactiveLibrary, 55);
      if (libMatch) {
        return {
          replyText: `Added **${libMatch.name}** from the verified library and auto-fitted the chart.`,
          patchSummary: `Added ${libMatch.name}`,
          cardPatch: {
            addExistingTrendIds: [libMatch.id],
            autoFit: true,
          },
        };
      }
      // Not in library -> research via grounded Gemini and return as a CardPatch!
      return {
        replyText: "",
        needsResearchFor: { query: targetPhrase },
      };
    }
  }

  // 6. Simple single-attribute settings (time window, y-mode, theme, auto-fit, reset title)
  const win = parseTimeWindowFromText(clean);
  const ym = parseYModeFromText(clean);
  const th = parseThemeFromText(clean);
  const wantsAutoFit = /\b(auto[- ]?fit|re[- ]?fit|clean\s+up\s+layout|optimize\s+view)\b/i.test(lower);
  const wantsResetTitle = /\b(reset\s+(?:title|headline|hook)|default\s+(?:title|headline))\b/i.test(lower);

  // Only short-circuit if user isn't ALSO asking for a title rewrite or new curve
  const wantsCopyRewrite = /\b(title|headline|hook|wording|punchier|shorter|calmer|optimistic|worried|contrarian|reword|rewrite)\b/i.test(lower);
  if ((win || ym || th || wantsAutoFit || wantsResetTitle) && !wantsCopyRewrite) {
    const patch: CardPatch = {};
    const parts: string[] = [];
    if (win) {
      patch.timeWindow = win.window;
      parts.push(`Zoomed to ${win.label}`);
    }
    if (ym) {
      patch.yMode = ym.mode;
      parts.push(`Switched to ${ym.label}`);
    }
    if (th) {
      patch.theme = th;
      parts.push(`Switched to ${th} mode`);
    }
    if (wantsAutoFit) {
      patch.autoFit = true;
      parts.push("Auto-fitted chart");
    }
    if (wantsResetTitle) {
      patch.hook = null;
      patch.headline = null;
      parts.push("Reset title to data default");
    }
    const summary = parts.join(" · ");
    return {
      replyText: `${summary}.`,
      patchSummary: summary,
      cardPatch: patch,
    };
  }

  return null;
}

/**
 * Layer 2: Unified Conversational Card Co-Editor (`mode: "edit_card"`).
 * Runs instant deterministic matching first, then falls back to Gemini Flash-Lite
 * structured patch generation or grounded web research when a brand-new curve is requested.
 */
export async function handleCardEditRequest(
  rawBody: {
    prompt?: string;
    history?: Array<{ role: string; text: string }>;
    cardState?: CardEditorState;
  },
  config: GeminiServerConfig
): Promise<CardEditResult> {
  const existingLibrary = config.existingTrends ?? [];
  const cardState: CardEditorState = rawBody.cardState ?? { activeTrends: [] };
  const lastUserFromHistory = Array.isArray(rawBody.history)
    ? [...rawBody.history].reverse().find((m) => m?.role === "user")?.text ?? ""
    : "";
  const promptText = (rawBody.prompt || lastUserFromHistory || "").trim();

  if (!promptText) {
    return {
      status: 400,
      body: {
        replyText: "",
        error: "Tell me how you'd like to improve this card.",
      },
    };
  }

  // 1. Try instant deterministic fast-path first (<5ms, 0 hallucination)
  const det = tryDeterministicCardEdit(promptText, cardState, existingLibrary);
  if (det && !det.needsResearchFor) {
    return {
      status: 200,
      body: {
        replyText: det.replyText,
        cardPatch: det.cardPatch,
        patchSummary: det.patchSummary,
        model: config.model,
      },
    };
  }

  // 2. If deterministic layer identified a new curve to research (add or replace)
  if (det?.needsResearchFor) {
    const reqTarget = det.needsResearchFor;
    const researchResult = await handleResearchTrendRequest(
      {
        history: [
          {
            role: "user",
            text: `Research and plot one historical curve for: ${reqTarget.query}`,
          },
        ],
        mode: "add",
      },
      config
    );
    if (researchResult.status !== 200) {
      return researchResult;
    }
    const newTrends = researchResult.body.addedTrends ?? (researchResult.body.addedTrend ? [researchResult.body.addedTrend] : []);
    const matchedExisting = researchResult.body.existingTrends ?? (researchResult.body.existingTrend ? [researchResult.body.existingTrend] : []);

    const patch: CardPatch = {
      removeTrendIds: reqTarget.removeIds,
      addExistingTrendIds: matchedExisting.map((t) => t.id),
      addNewTrends: newTrends.length > 0 ? newTrends : undefined,
      autoFit: true,
    };
    if (reqTarget.replaceHero && matchedExisting[0] && newTrends.length === 0) {
      patch.heroTrendId = matchedExisting[0].id;
    }
    const addedName = newTrends[0]?.name || matchedExisting[0]?.name || reqTarget.query;
    const summary = reqTarget.removeIds?.length
      ? `Replaced curve with ${addedName}`
      : `Added ${addedName}`;

    return {
      status: 200,
      body: {
        ...researchResult.body,
        replyText:
          researchResult.body.replyText ||
          `${summary} and re-fitted your card.`,
        cardPatch: patch,
        patchSummary: summary,
      },
    };
  }

  // 3. Otherwise use Gemini 2.5 Flash-Lite to parse compound edits or rewrite copy grounded in card data
  if (!config.apiKey.trim()) {
    return {
      status: 200,
      body: {
        replyText:
          "Try a direct instruction like *“remove Weapon Power”*, *“add Extreme Poverty”*, *“zoom to last 200 years”*, or *“switch to relative growth”*.",
      },
    };
  }

  try {
    const ai = new GoogleGenAI({ apiKey: config.apiKey.trim() });
    const activeSummary = cardState.activeTrends.map((t) => {
      const ratio =
        t.firstValue && t.lastValue && t.firstValue > 0 && t.lastValue > 0
          ? t.lastValue / t.firstValue
          : null;
      return {
        id: t.id,
        name: t.name,
        unit: t.unit || t.shortUnit || "",
        span: t.startLabel && t.endLabel ? `${t.startLabel} -> ${t.endLabel}` : "",
        multiplier: ratio ? formatCanonicalMultiplier(ratio) : undefined,
        ratio,
      };
    });
    const canonicalRatios = activeSummary
      .map((a) => a.ratio)
      .filter((r): r is number => typeof r === "number" && Number.isFinite(r));

    const libraryCatalog = existingLibrary
      .filter((t) => !cardState.activeTrends.some((a) => a.id === t.id))
      .map((t) => `${t.id}: ${t.name}`)
      .join("\n");

    const prompt = `You are the Humanity Curve Card Co-Editor. The user wants to improve the chart card currently on screen.

CURRENT CARD STATE:
- Active curves: ${JSON.stringify(activeSummary)}
- Current hero (orange) curve ID: ${cardState.heroTrendId || activeSummary[0]?.id || "none"}
- Current hook (title): ${cardState.hook || ""}
- Current headline (subtitle): ${cardState.headline || ""}
- Time window: ${cardState.timeWindow || "full"} (allowed: "full", "holocene", "modern", "century")
- Y-axis mode: ${cardState.yMode || "multi"} (allowed: "multi", "relative", "normalized")
- Theme: ${cardState.theme || "light"} (allowed: "light", "dark")

AVAILABLE VERIFIED LIBRARY CURVES (you may add by exact ID):
${libraryCatalog}

USER REQUEST:
"${promptText}"

RULES:
- Return ONLY the fields that should change in the patch.
- NEVER invent trend IDs. Only use exact IDs from Active curves (for removeTrendIds / heroTrendId) or Available library curves (for addExistingTrendIds).
- If the user wants a brand-new topic NOT in the available library, set researchNewQuery to that topic name (and still include any removeTrendIds if they asked to replace something).
- If rewriting hook: ONE calm sentence-case phrase under 9 words, no exclamation marks, grounded ONLY in the active curves' multipliers above.
- If rewriting headline: ONE factual sentence (<= 130 chars) grounded ONLY in the active curves' numbers above.
- Keep replyText short (1-2 sentences) explaining what you changed.`;

    const resp = await ai.models.generateContent({
      model: "gemini-2.5-flash-lite",
      contents: [{ role: "user", parts: [{ text: prompt }] }],
      config: {
        temperature: 0.2,
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            replyText: { type: Type.STRING },
            patchSummary: { type: Type.STRING },
            removeTrendIds: { type: Type.ARRAY, items: { type: Type.STRING } },
            addExistingTrendIds: { type: Type.ARRAY, items: { type: Type.STRING } },
            researchNewQuery: { type: Type.STRING },
            heroTrendId: { type: Type.STRING },
            timeWindow: { type: Type.STRING },
            yMode: { type: Type.STRING },
            theme: { type: Type.STRING },
            hook: { type: Type.STRING },
            headline: { type: Type.STRING },
            autoFit: { type: Type.BOOLEAN },
          },
          required: ["replyText"],
        },
      },
    });

    const parsed = JSON.parse((resp.text || "{}").trim()) as Record<string, unknown>;
    const validActiveIds = new Set(cardState.activeTrends.map((t) => t.id));
    const validLibraryIds = new Set(existingLibrary.map((t) => t.id));

    const removeTrendIds = Array.isArray(parsed.removeTrendIds)
      ? parsed.removeTrendIds
          .map(String)
          .filter((id) => validActiveIds.has(id))
      : undefined;
    const addExistingTrendIds = Array.isArray(parsed.addExistingTrendIds)
      ? parsed.addExistingTrendIds
          .map(String)
          .filter((id) => validLibraryIds.has(id) && !validActiveIds.has(id))
      : undefined;

    const patch: CardPatch = {};
    if (removeTrendIds?.length) patch.removeTrendIds = removeTrendIds;
    if (addExistingTrendIds?.length) patch.addExistingTrendIds = addExistingTrendIds;

    if (
      typeof parsed.heroTrendId === "string" &&
      (validActiveIds.has(parsed.heroTrendId) ||
        addExistingTrendIds?.includes(parsed.heroTrendId))
    ) {
      patch.heroTrendId = parsed.heroTrendId;
    }

    const tw = parsed.timeWindow;
    if (tw === "full" || tw === "holocene" || tw === "modern" || tw === "century") {
      patch.timeWindow = tw;
    }
    const ym = parsed.yMode;
    if (ym === "multi" || ym === "relative" || ym === "normalized") {
      patch.yMode = ym;
    }
    if (parsed.theme === "light" || parsed.theme === "dark") {
      patch.theme = parsed.theme;
    }

    if (typeof parsed.hook === "string" && parsed.hook.trim()) {
      const candidateHook = parsed.hook.trim();
      const verified =
        canonicalRatios.length === 0 ||
        verifyTextMultipliers(candidateHook, canonicalRatios).ok;
      if (verified) {
        patch.hook = normalizeEditorialHook(
          candidateHook,
          cardState.activeTrends[0]?.name || "Curve"
        );
      }
    }
    if (typeof parsed.headline === "string" && parsed.headline.trim()) {
      const candidateHl = parsed.headline.trim().slice(0, 150);
      const verified =
        canonicalRatios.length === 0 ||
        verifyTextMultipliers(candidateHl, canonicalRatios).ok;
      if (verified) {
        patch.headline = candidateHl;
      }
    }
    if (parsed.autoFit === true) {
      patch.autoFit = true;
    }

    // If model also asked to research a brand-new curve not in library
    if (typeof parsed.researchNewQuery === "string" && parsed.researchNewQuery.trim()) {
      const researchResult = await handleResearchTrendRequest(
        {
          history: [
            {
              role: "user",
              text: `Research and plot one historical curve for: ${parsed.researchNewQuery.trim()}`,
            },
          ],
          mode: "add",
        },
        config
      );
      if (researchResult.status === 200) {
        const newTrends =
          researchResult.body.addedTrends ??
          (researchResult.body.addedTrend ? [researchResult.body.addedTrend] : []);
        const matchedExisting =
          researchResult.body.existingTrends ??
          (researchResult.body.existingTrend ? [researchResult.body.existingTrend] : []);
        if (newTrends.length > 0) patch.addNewTrends = newTrends;
        if (matchedExisting.length > 0) {
          patch.addExistingTrendIds = [
            ...(patch.addExistingTrendIds ?? []),
            ...matchedExisting.map((t) => t.id),
          ];
        }
        patch.autoFit = true;
        return {
          status: 200,
          body: {
            ...researchResult.body,
            replyText:
              typeof parsed.replyText === "string" && parsed.replyText.trim()
                ? parsed.replyText.trim()
                : researchResult.body.replyText,
            cardPatch: patch,
            patchSummary:
              typeof parsed.patchSummary === "string" && parsed.patchSummary.trim()
                ? parsed.patchSummary.trim()
                : `Updated card`,
          },
        };
      }
    }

    const hasAnyPatchKey = Object.keys(patch).length > 0;
    return {
      status: 200,
      body: {
        replyText:
          typeof parsed.replyText === "string" && parsed.replyText.trim()
            ? parsed.replyText.trim()
            : hasAnyPatchKey
              ? "Updated your card."
              : "Tell me which curve to remove, add, highlight, or how you'd like to reframe the title.",
        cardPatch: hasAnyPatchKey ? patch : undefined,
        patchSummary:
          hasAnyPatchKey && typeof parsed.patchSummary === "string"
            ? parsed.patchSummary.trim()
            : hasAnyPatchKey
              ? "Updated card"
              : undefined,
        model: "gemini-2.5-flash-lite",
      },
    };
  } catch {
    return {
      status: 200,
      body: {
        replyText:
          "I couldn't apply that edit automatically — try saying *“remove [curve]”*, *“add [curve]”*, or tap `×` on any curve above.",
      },
    };
  }
}
