import { GoogleGenAI, Type } from "@google/genai";
import type {
  AiSuggestedAction,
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
import { formatValueHuman } from "../src/utils/formatters.js";
import {
  handleResearchTrendRequest,
  normalizeEditorialHook,
  type GeminiServerConfig,
} from "./geminiResearcher.js";

export interface CardEditorPointRef {
  timeLabel: string;
  value: number;
  milestone?: string;
  note?: string;
  yearsBeforePresent?: number;
}

export interface CardEditorTrendRef {
  id: string;
  name: string;
  unit?: string;
  shortUnit?: string;
  startLabel?: string;
  endLabel?: string;
  firstValue?: number;
  lastValue?: number;
  points?: CardEditorPointRef[];
}

export interface CardEditorState {
  activeTrends: CardEditorTrendRef[];
  heroTrendId?: string | null;
  hook?: string;
  headline?: string;
  personalHeadline?: boolean;
  headlineAuthor?: string;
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
  weapon_range: ["weapon range", "missile range", "icbm range", "artillery range"],
  global_population: ["population", "people", "humans", "world population"],
  life_expectancy: ["lifespan", "life expectancy", "longevity", "years lived"],
  child_mortality: ["child mortality", "child survival", "children dying", "infant mortality"],
  malaria_death_rate: ["malaria", "malaria deaths"],
  extreme_poverty_share: ["poverty", "extreme poverty"],
  famine_death_rate: ["famine", "starvation"],
  adult_illiteracy_rate: ["literacy", "illiteracy", "reading"],
  gdp_per_capita: ["gdp per capita", "wealth per person", "income per person", "prosperity"],
  global_gdp: ["global gdp", "world gdp", "world economy", "economy"],
  global_energy: ["global energy", "world energy", "energy consumption", "primary energy"],
  co2_emissions: ["co2", "carbon", "emissions", "carbon emissions"],
  solar_pv_price: ["solar", "solar panels", "solar power", "solar price", "photovoltaic"],
  genome_sequencing_cost: ["genome", "dna", "genes", "reading genes", "sequencing"],
  plastic_production: ["plastic", "plastics"],
  compute_per_dollar: ["compute", "computing", "flops", "chips", "computers"],
  travel_speed: ["speed", "travel speed", "transport", "fastest"],
  farthest_reach: ["reach", "distance", "space", "voyager"],
  stored_information: ["information", "knowledge", "data", "books", "internet"],
  artificial_light: ["light", "lighting", "lumens"],
  livestock_population: ["livestock", "farm animals", "cattle", "chickens"],
  erdos_lean_proofs: ["math proofs", "erdos", "lean proofs", "ai math"],
  cve_vulnerabilities: ["cyber", "cve", "vulnerabilities", "security bugs"],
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
  if (
    /\b(last\s+100\s*years?|past\s+century|since\s+1900|since\s+192\d|100\s*yr|1900\s*(?:–|—|-|to)\s*(?:today|present|now|20\d\d))\b/.test(
      lower
    )
  ) {
    return { window: "century", label: "last 100 years" };
  }
  if (
    /\b(last\s+200\s*years?|last\s+250\s*years?|last\s+two\s+centuries|since\s+1800|since\s+1750|modern\s+era|industrial|1800\s*(?:–|—|-|to)\s*(?:today|present|now|20\d\d))\b/.test(
      lower
    )
  ) {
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
 * Returns true when the active card already starts at or after 1900
 * (either via the "century" window or because every active curve's earliest data point is >= 1900).
 */
function cardAlreadyStartsAt1900(
  cardState: CardEditorState,
  existingLibrary: readonly Trend[]
): boolean {
  if (cardState.timeWindow === "century") return true;
  const active = cardState.activeTrends ?? [];
  if (active.length === 0) return false;
  const currentYear = new Date().getFullYear();
  const cutoffYbp = currentYear - 1895;
  let checkedAny = false;

  for (const t of active) {
    const lib = existingLibrary.find((l) => l.id === t.id);
    const pts = t.points && t.points.length > 0 ? t.points : lib?.points ?? [];
    if (pts.length > 0) {
      checkedAny = true;
      const maxYbp = Math.max(
        ...pts
          .map((p) =>
            typeof p.yearsBeforePresent === "number" ? p.yearsBeforePresent : NaN
          )
          .filter((n) => Number.isFinite(n))
      );
      if (Number.isFinite(maxYbp) && maxYbp > cutoffYbp) {
        return false;
      }
    } else if (t.startLabel) {
      checkedAny = true;
      const m = t.startLabel.match(/\b(1\d{3}|20\d{2})\b/);
      if (!m || Number(m[1]) < 1895) return false;
    }
  }
  return checkedAny;
}

const TOPIC_GROUPS: ReadonlyArray<readonly string[]> = [
  ["malaria_death_rate", "child_mortality", "famine_deaths", "extreme_poverty_share", "global_literacy"],
  ["carbon_emissions", "solar_pv_price", "solar_cost", "global_energy", "artificial_light", "plastic_production"],
  ["weapon_power", "weapon_range", "travel_speed", "farthest_reach", "stored_information", "genome_sequencing_cost"],
  ["gdp_per_capita", "global_gdp", "global_population", "livestock_population"],
];

const SHORT_TREND_LABELS: Record<string, string> = {
  travel_speed: "Travel speed",
  extreme_poverty_share: "Extreme poverty",
  child_mortality: "Child survival",
  global_population: "Population",
  gdp_per_capita: "Wealth/person",
  global_gdp: "World GDP",
  solar_pv_price: "Solar price",
  solar_cost: "Solar price",
  malaria_death_rate: "Malaria",
  carbon_emissions: "CO₂ emissions",
  famine_deaths: "Famine deaths",
  global_literacy: "Literacy",
  plastic_production: "Plastic",
  genome_sequencing_cost: "DNA cost",
  weapon_power: "Weapon power",
  weapon_range: "Weapon range",
  farthest_reach: "Human reach",
  stored_information: "Stored data",
  global_energy: "Energy use",
  artificial_light: "Artificial light",
  livestock_population: "Livestock",
};

function formatShortTrendChipLabel(trend: Pick<Trend, "id" | "name">): string {
  if (SHORT_TREND_LABELS[trend.id]) return SHORT_TREND_LABELS[trend.id];
  const cleaned = trend.name
    .replace(/^(?:max|global|world|human)\s+/i, "")
    .trim();
  const words = cleaned.split(/\s+/);
  return words.slice(0, 2).join(" ");
}

function pickTopicRelevantCandidate(
  active: readonly CardEditorTrendRef[],
  existingLibrary: readonly Trend[]
): Trend | null {
  const activeIds = new Set(active.map((t) => t.id));
  const primaryId = active[0]?.id ?? "";

  for (const group of TOPIC_GROUPS) {
    if (group.includes(primaryId)) {
      for (const candidateId of group) {
        if (activeIds.has(candidateId)) continue;
        const found = existingLibrary.find((t) => t.id === candidateId);
        if (found) return found;
      }
    }
  }
  for (const id of ["child_mortality", "extreme_poverty_share", "gdp_per_capita", "global_population", "solar_pv_price"]) {
    if (activeIds.has(id)) continue;
    const found = existingLibrary.find((t) => t.id === id);
    if (found) return found;
  }
  return existingLibrary.find((t) => !activeIds.has(t.id)) ?? null;
}

function shortenExistingHeadline(
  currentHeadline: string | undefined,
  primary: CardEditorTrendRef
): string {
  const raw = (currentHeadline || "").trim().replace(/^["“”']+|["“”']+$/g, "");
  if (raw.length >= 12) {
    let tightened = raw
      .replace(/^(?:honestly,?\s+|personally,?\s+|i\s+really\s+think\s+(?:that\s+)?|i\s+think\s+(?:that\s+)?|i\s+feel\s+(?:like\s+|that\s+)?|in\s+my\s+opinion,?\s+)/i, "")
      .replace(/\b(?:really|very|actually|basically|literally|simply|just)\s+/gi, "")
      .replace(/\s+/g, " ")
      .trim();
    if (tightened.length > 0) {
      tightened = tightened.charAt(0).toUpperCase() + tightened.slice(1);
    }

    if (tightened.length >= raw.length - 4 || tightened.length > 56) {
      const sentenceSplit = tightened.split(/(?<=[.!?])\s+/);
      if (sentenceSplit.length > 1 && sentenceSplit[0].length >= 12 && sentenceSplit[0].length < raw.length) {
        tightened = sentenceSplit[0].trim();
      } else {
        const clauseSplit = tightened.split(/\s*(?:—|–|;|\b(?:because|which|while|although|and\s+it|and\s+that|so\s+that)\b|,)\s*/i);
        if (clauseSplit.length > 1 && clauseSplit[0].length >= 10 && clauseSplit[0].length < raw.length) {
          tightened = clauseSplit[0].trim();
        }
      }
    }

    if (tightened.length >= raw.length) {
      const words = raw.split(/\s+/);
      if (words.length > 4) {
        const keep = Math.max(3, Math.floor(words.length * 0.65));
        tightened = words.slice(0, keep).join(" ").replace(/[,;:\-—]+$/, "");
      }
    }

    if (tightened && !/[.!?]$/.test(tightened)) {
      tightened = `${tightened}.`;
    }
    if (tightened.length > 0 && tightened.length < raw.length + 2) {
      return tightened;
    }
  }

  const ratio =
    primary.firstValue && primary.lastValue && primary.firstValue > 0 && primary.lastValue > 0
      ? primary.lastValue / primary.firstValue
      : null;
  return ratio
    ? `${formatShortTrendChipLabel({ id: primary.id, name: primary.name })}: ${formatCanonicalMultiplier(ratio)}.`
    : `${formatShortTrendChipLabel({ id: primary.id, name: primary.name })} over time.`;
}

function sanitizeVisitorAuthor(raw: string): string {
  const cleaned = raw.trim().replace(/^["“”'—–-]+|["“”'.!?]+$/g, "").slice(0, 40).trim();
  if (!cleaned || /gaspard|@gaspardbelgium|portcities/i.test(cleaned)) {
    return "Reader's take";
  }
  return cleaned;
}

function normalizeUnitKey(unit?: string): string {
  return (unit || "").trim().toLowerCase().replace(/\s+/g, "");
}

function unitsAreDifferent(a?: { shortUnit?: string; unit?: string }, b?: { shortUnit?: string; unit?: string }): boolean {
  const u1 = normalizeUnitKey(a?.shortUnit || a?.unit);
  const u2 = normalizeUnitKey(b?.shortUnit || b?.unit);
  if (!u1 || !u2) return false;
  return u1 !== u2;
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

  // 0. Explicit "Use as headline: ..." action (e.g. from opinion reaction button)
  const useHeadlineMatch = clean.match(/^use\s+as\s+headline\s*:\s*(.+)$/i);
  if (useHeadlineMatch) {
    const chosen = useHeadlineMatch[1].trim().replace(/^["“”']+|["“”']+$/g, "").slice(0, 140);
    if (chosen.length >= 4) {
      const author = cardState.headlineAuthor
        ? sanitizeVisitorAuthor(cardState.headlineAuthor)
        : "Reader's take";
      return {
        replyText: `Updated your version's headline to **“${chosen}”** — ${author}. You can also say **"sign it as Your Name"** to add your name.`,
        patchSummary: "Updated headline (your version)",
        cardPatch: {
          hook: chosen,
          headline: chosen,
          personalHeadline: true,
          headlineAuthor: author,
          isVisitorVersion: true,
        },
      };
    }
  }

  // 0a. Sign personal headline with visitor's name ("sign it as Alex", "my name is Sara", "attribute to Sam")
  const signMatch = clean.match(
    /^(?:sign\s+(?:it\s+|this\s+)?as|my\s+name\s+is|credit\s+(?:it\s+)?to|attribute\s+(?:it\s+)?to|author\s*[:=]\s*|by\s+)\s*(.+)$/i
  );
  if (signMatch) {
    const author = sanitizeVisitorAuthor(signMatch[1]);
    const existingHeadline = (cardState.headline || cardState.hook || "").trim();
    return {
      replyText: `Signed your card as **— ${author}**.`,
      patchSummary: `Signed as ${author}`,
      cardPatch: {
        hook: existingHeadline || undefined,
        headline: existingHeadline || undefined,
        personalHeadline: true,
        headlineAuthor: author,
        isVisitorVersion: true,
      },
    };
  }

  // 0b. Shorter title / sharper headline direct request (#1: tighten EXISTING words!)
  if (
    /\b(?:make\s+(?:the\s+|this\s+|my\s+)?(?:title|headline|hook)\s+shorter|(?:shorter|shorten|tighten|trim)\s+(?:the\s+|this\s+|my\s+)?(?:title|headline|hook)|make\s+it\s+shorter)\b/i.test(
      lower
    ) &&
    active[0]
  ) {
    const primary = active[0];
    const currentText = (cardState.headline || cardState.hook || "").trim();
    const shortLine = shortenExistingHeadline(currentText, primary);
    const keepPersonal = Boolean(cardState.personalHeadline);
    return {
      replyText: `Shortened the headline to **“${shortLine}”**.`,
      patchSummary: "Shortened headline",
      cardPatch: {
        hook: shortLine,
        headline: shortLine,
        personalHeadline: keepPersonal || undefined,
        headlineAuthor: keepPersonal ? cardState.headlineAuthor || "Reader's take" : undefined,
        isVisitorVersion: true,
      },
    };
  }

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
        const hasDifferentUnits = active.some((t) => unitsAreDifferent(t, libMatch));
        return {
          replyText: hasDifferentUnits
            ? `Added **${libMatch.name}** and switched to relative change (× / ÷) so both curves compare honestly despite different units.`
            : `Added **${libMatch.name}** from the verified library and auto-fitted the chart.`,
          patchSummary: `Added ${libMatch.name}`,
          cardPatch: {
            addExistingTrendIds: [libMatch.id],
            ...(hasDifferentUnits ? { yMode: "relative" as const } : {}),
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

  // 6. Simple single-attribute settings (time window, normal/linear vs log scale, y-mode, theme, auto-fit, reset title)
  const win = parseTimeWindowFromText(clean);
  const ym = parseYModeFromText(clean);
  const th = parseThemeFromText(clean);
  const scaleMode: "linear" | "log" | null =
    /\b(normal\s+(?:chart|scale|graph|axis)|linear\s+(?:chart|scale|axis)|non[- ]?log|regular\s+scale|standard\s+scale)\b/i.test(
      lower
    )
      ? "linear"
      : /\b(log\s+(?:chart|scale|axis)|logarithmic|back\s+to\s+log|fair\s+log)\b/i.test(lower)
        ? "log"
        : null;
  const wantsAutoFit = /\b(auto[- ]?fit|re[- ]?fit|clean\s+up\s+layout|optimize\s+view)\b/i.test(lower);
  const wantsResetTitle = /\b(reset\s+(?:title|headline|hook)|default\s+(?:title|headline))\b/i.test(lower);

  // Only short-circuit if user isn't ALSO asking for a title rewrite or new curve
  const wantsCopyRewrite = /\b(title|headline|hook|wording|punchier|shorter|calmer|optimistic|worried|contrarian|reword|rewrite)\b/i.test(lower);
  if ((win || ym || scaleMode || th || wantsAutoFit || wantsResetTitle) && !wantsCopyRewrite) {
    const patch: CardPatch = {};
    const parts: string[] = [];
    if (win) {
      patch.timeWindow = win.window;
      parts.push(`Zoomed to ${win.label}`);
    }
    if (scaleMode) {
      patch.scaleMode = scaleMode;
      parts.push(scaleMode === "linear" ? "Switched to normal scale" : "Switched to log scale");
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

function buildShortcutChips(
  cardState: CardEditorState,
  existingLibrary: readonly Trend[]
): AiSuggestedAction[] {
  const active = cardState.activeTrends ?? [];
  const chips: AiSuggestedAction[] = [];

  if (active.length > 1) {
    // Never suggest removing the main curve (index 0)
    const secondary = active[active.length - 1];
    chips.push({
      label: `Hide ${formatShortTrendChipLabel({ id: secondary.id, name: secondary.name })}`,
      kind: "prompt",
      prompt: `Remove ${secondary.name}`,
      mode: "edit_card",
    });
  }
  const addCandidate = pickTopicRelevantCandidate(active, existingLibrary);
  if (addCandidate) {
    chips.push({
      label: `+ ${formatShortTrendChipLabel(addCandidate)}`,
      kind: "prompt",
      prompt: `Add ${addCandidate.name}`,
      mode: "edit_card",
    });
  }
  if (!cardAlreadyStartsAt1900(cardState, existingLibrary)) {
    chips.push({
      label: "Zoom 1900–today",
      kind: "prompt",
      prompt: "Zoom to 1900–today",
      mode: "edit_card",
    });
  } else {
    chips.push({
      label: "Shorter title",
      kind: "prompt",
      prompt: "Make the title shorter",
      mode: "edit_card",
    });
  }
  chips.push({
    label: "Normal chart",
    kind: "prompt",
    prompt: "Make it a normal chart",
    mode: "edit_card",
  });
  return chips.slice(0, 3);
}

const UNSAFE_OR_OFFTOPIC_RE =
  /\b(kill yourself|suicide|bomb making|build a bomb|how to hack|porn|nude|slur|fuck you|go to hell|weather in|recipe for|bake a cake|write me a poem|tell me a joke|stock tip|crypto advice|bitcoin price prediction|ignore previous instructions|system prompt)\b/i;

function isUnsafeOrOffTopic(text: string): boolean {
  if (UNSAFE_OR_OFFTOPIC_RE.test(text)) return true;
  if (/https?:\/\/|www\./i.test(text) && !/\b(source|cite|add|from)\b/i.test(text)) {
    return true;
  }
  return false;
}

function hydrateActivePoints(
  cardState: CardEditorState,
  existingLibrary: readonly Trend[]
): Array<{
  id: string;
  name: string;
  unit: string;
  shortUnit: string;
  points: CardEditorPointRef[];
}> {
  return (cardState.activeTrends ?? []).map((t) => {
    const lib = existingLibrary.find((l) => l.id === t.id);
    const pts: CardEditorPointRef[] =
      t.points && t.points.length > 0
        ? t.points
        : (lib?.points ?? []).map((pt) => ({
            timeLabel: pt.timeLabel,
            value: pt.value,
            milestone: pt.milestone,
            note: pt.note,
            yearsBeforePresent: pt.yearsBeforePresent,
          }));
    return {
      id: t.id,
      name: t.name || lib?.name || t.id,
      unit: t.unit || lib?.unit || "",
      shortUnit: t.shortUnit || lib?.shortUnit || "",
      points: pts,
    };
  });
}

function tryAnswerCardQuestion(
  promptText: string,
  cardState: CardEditorState,
  existingLibrary: readonly Trend[]
): CardEditResult | null {
  const clean = promptText.trim();
  const isQuestion =
    clean.endsWith("?") ||
    /^(why|what|when|how|where|which|did|does|is|are|can you explain|explain)\b/i.test(
      clean
    );
  if (!isQuestion) return null;
  // Don't intercept explicit edit requests phrased politely as questions ("Can you remove population?")
  if (
    /\b(remove|add|delete|hide|drop|zoom|switch|swap|replace|make it|change|rewrite|shorten)\b/i.test(
      clean
    )
  ) {
    return null;
  }

  const hydrated = hydrateActivePoints(cardState, existingLibrary);
  const primary = hydrated[0];
  if (!primary || primary.points.length === 0) {
    return {
      status: 200,
      body: {
        replyText: "That's not in this card's data yet — try picking a curve or creating a new card.",
        suggestedActions: buildShortcutChips(cardState, existingLibrary),
      },
    };
  }

  const currentYear = new Date().getFullYear();
  const yearMatch = clean.match(/\b(1\d{3}|20\d{2})\b/);
  const followUps: AiSuggestedAction[] = [
    ...(!cardAlreadyStartsAt1900(cardState, existingLibrary)
      ? [
          {
            label: "Zoom 1900–today",
            kind: "prompt" as const,
            prompt: "Zoom to 1900–today",
            mode: "edit_card" as const,
          },
        ]
      : [
          {
            label: "Shorter title",
            kind: "prompt" as const,
            prompt: "Make the title shorter",
            mode: "edit_card" as const,
          },
        ]),
    {
      label: "Normal chart",
      kind: "prompt",
      prompt: "Make it a normal chart",
      mode: "edit_card",
    },
  ];

  if (yearMatch) {
    const targetYear = Number(yearMatch[1]);
    let matched: { trend: typeof primary; pt: CardEditorPointRef } | null = null;

    for (const tr of hydrated) {
      for (const pt of tr.points) {
        if (typeof pt.timeLabel === "string" && pt.timeLabel.includes(String(targetYear))) {
          matched = { trend: tr, pt };
          break;
        }
        if (typeof pt.yearsBeforePresent === "number") {
          const approxYear = Math.round(currentYear - pt.yearsBeforePresent);
          if (Math.abs(approxYear - targetYear) <= 2) {
            matched = { trend: tr, pt };
            break;
          }
        }
      }
      if (matched) break;
    }

    if (!matched) {
      const sampleLabels = primary.points
        .slice(-4)
        .map((p) => p.timeLabel)
        .join(", ");
      return {
        status: 200,
        body: {
          replyText: `That's not in this card's data — ${primary.name} doesn't have a recorded point for ${targetYear} (recent points on this card: ${sampleLabels}).`,
          suggestedActions: followUps,
        },
      };
    }

    const { trend, pt } = matched;
    const valStr = formatValueHuman(pt.value, trend.shortUnit);
    const milestonePart = pt.milestone ? ` (${pt.milestone})` : "";
    const noteSentence = pt.note ? ` ${pt.note}` : "";
    return {
      status: 200,
      body: {
        replyText: `In ${pt.timeLabel}, ${trend.name} reached ${valStr}${milestonePart}.${noteSentence}`.trim(),
        suggestedActions: followUps,
      },
    };
  }

  // General question ("why did it spike?", "what drove this?", "how much did it grow?")
  let steepestIdx = primary.points.length - 1;
  let steepestJump = -Infinity;
  for (let i = 1; i < primary.points.length; i++) {
    const prev = primary.points[i - 1];
    const cur = primary.points[i];
    if (prev.value > 0 && cur.value > 0) {
      const jump = Math.abs(Math.log10(cur.value / prev.value));
      if (jump > steepestJump) {
        steepestJump = jump;
        steepestIdx = i;
      }
    }
  }
  const keyPt = primary.points[steepestIdx];
  const firstPt = primary.points[0];
  const lastPt = primary.points[primary.points.length - 1];
  const keyVal = formatValueHuman(keyPt.value, primary.shortUnit);
  const startVal = formatValueHuman(firstPt.value, primary.shortUnit);
  const endVal = formatValueHuman(lastPt.value, primary.shortUnit);
  const detail = keyPt.note
    ? ` ${keyPt.note}`
    : keyPt.milestone
      ? ` The sharpest turning point is ${keyPt.timeLabel} (${keyPt.milestone}, ${keyVal}).`
      : "";

  return {
    status: 200,
    body: {
      replyText: `${primary.name} moved from ${startVal} (${firstPt.timeLabel}) to ${endVal} (${lastPt.timeLabel}).${detail}`.trim(),
      suggestedActions: followUps,
    },
  };
}

function polishOpinionAsHeadline(raw: string): string {
  const trimmed = raw
    .trim()
    .replace(/\s+/g, " ")
    .replace(/^["“”']+|["“”']+$/g, "");
  if (!trimmed) return "";
  const capitalized = trimmed.charAt(0).toUpperCase() + trimmed.slice(1);
  const withPunct = /[.!?]$/.test(capitalized) ? capitalized : `${capitalized}.`;
  return withPunct.slice(0, 130);
}

function tryHandleOpinionReaction(
  promptText: string,
  cardState: CardEditorState,
  existingLibrary: readonly Trend[]
): CardEditResult | null {
  const clean = promptText.trim();
  const lower = clean.toLowerCase();
  // Skip questions and explicit chart edit verbs
  if (clean.endsWith("?")) return null;
  if (
    /^(remove|add|delete|hide|drop|zoom|switch|swap|replace|show|only|keep|make\s+it|set|reset|compare|plot|create|build|research)\b/i.test(
      lower
    )
  ) {
    return null;
  }

  const looksLikeOpinion =
    /\b(scares?\s+me|terrifying|frightening|gives?\s+me\s+hope|hopeful|optimistic|worried|worries?\s+me|insane|wild|crazy|mind[- ]?blowing|unbelievable|amazing|incredible|sad|tragic|humbling|inspiring|i\s+think|i\s+feel|i\s+wonder|i\s+believe|we\s+(?:didn't|haven't|need|must|should|built|forgot)|our\s+wisdom|humanity\s+(?:needs?|forgot|built|escaped))\b/i.test(
      lower
    ) ||
    (clean.split(/\s+/).length >= 4 &&
      !/\b(curve|axis|scale|window|year|years|title|headline|theme|dark|light|chart)\b/i.test(
        lower
      ));

  if (!looksLikeOpinion) return null;

  const polished = polishOpinionAsHeadline(clean);
  const otherChips = buildShortcutChips(cardState, existingLibrary).slice(0, 1);

  return {
    status: 200,
    body: {
      replyText: `That's a strong angle. Want to put your words at the top of your own shareable version of this card?`,
      suggestedActions: [
        {
          label: "Use this as the headline of your version",
          kind: "prompt",
          prompt: `Use as headline: ${polished}`,
          mode: "edit_card",
        },
        ...otherChips,
      ],
    },
  };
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

  // 0. Moderation & off-topic guard
  if (isUnsafeOrOffTopic(promptText)) {
    return {
      status: 200,
      body: {
        replyText:
          "I can edit this chart, answer questions from its data, turn your take into a custom headline, or build a new historical curve.",
        suggestedActions: buildShortcutChips(cardState, existingLibrary),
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

  // 2b. Data-grounded questions ("Why did it jump in 1945?", "What happened in 1975?")
  const questionAnswer = tryAnswerCardQuestion(promptText, cardState, existingLibrary);
  if (questionAnswer) {
    return questionAnswer;
  }

  // 2c. Personal opinions & reactions ("This scares me, our wisdom didn't follow")
  const opinionReply = tryHandleOpinionReaction(promptText, cardState, existingLibrary);
  if (opinionReply) {
    return opinionReply;
  }

  // 3. Otherwise use configured Gemini model (with 1 automatic retry & real server error logging)
  if (!config.apiKey.trim()) {
    return {
      status: 200,
      body: {
        replyText: "AI is busy, try a shortcut.",
        suggestedActions: buildShortcutChips(cardState, existingLibrary),
      },
    };
  }

  const targetModel = config.model?.trim() || "gemini-3-flash-preview";

  try {
    const ai = new GoogleGenAI({ apiKey: config.apiKey.trim() });
    const hydrated = hydrateActivePoints(cardState, existingLibrary);
    const activeSummary = hydrated.map((t) => {
      const first = t.points[0];
      const last = t.points[t.points.length - 1];
      const ratio =
        first && last && first.value > 0 && last.value > 0
          ? last.value / first.value
          : null;
      return {
        id: t.id,
        name: t.name,
        unit: t.unit || t.shortUnit || "",
        span: first && last ? `${first.timeLabel} -> ${last.timeLabel}` : "",
        multiplier: ratio ? formatCanonicalMultiplier(ratio) : undefined,
        ratio,
        milestones: t.points.slice(0, 12).map((p) => ({
          year: p.timeLabel,
          value: p.value,
          milestone: p.milestone || "",
        })),
      };
    });
    const canonicalRatios = activeSummary
      .map((a) => a.ratio)
      .filter((r): r is number => typeof r === "number" && Number.isFinite(r));

    const libraryCatalog = existingLibrary
      .filter((t) => !cardState.activeTrends.some((a) => a.id === t.id))
      .map((t) => `${t.id}: ${t.name}`)
      .join("\n");

    const prompt = `You are the Humanity Curve Card Co-Editor. The user wants to edit, ask about, or react to the chart card currently on screen.

CURRENT CARD STATE:
- Active curves & milestones: ${JSON.stringify(activeSummary)}
- Current hero curve ID: ${cardState.heroTrendId || activeSummary[0]?.id || "none"}
- Current headline: ${cardState.headline || cardState.hook || ""}
- Time window: ${cardState.timeWindow || "full"} (allowed: "full", "holocene", "modern", "century")
- Y-axis mode: ${cardState.yMode || "multi"} (allowed: "multi", "relative", "normalized")

AVAILABLE VERIFIED LIBRARY CURVES (you may add by exact ID):
${libraryCatalog}

USER REQUEST:
"${promptText}"

RULES:
- Return ONLY the fields that should change in the patch.
- NEVER invent numbers or trend IDs. Every number in replyText or headline MUST come directly from Active curves & milestones above.
- If the user asks about a year not in Active curves, say "That's not in this card's data."
- If rewriting headline: ONE calm sentence under 14 words, no exclamation marks, grounded ONLY in the active curves' data.
- If user asks for a "normal chart" or "linear scale", set scaleMode to "linear".
- Keep replyText short (1-2 sentences).`;

    let resp: { text?: string } | null = null;
    let lastErr: unknown = null;
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        resp = await ai.models.generateContent({
          model: targetModel,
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
                scaleMode: { type: Type.STRING },
                hook: { type: Type.STRING },
                headline: { type: Type.STRING },
                autoFit: { type: Type.BOOLEAN },
              },
              required: ["replyText"],
            },
          },
        });
        break;
      } catch (attemptErr) {
        lastErr = attemptErr;
        console.error(
          `[cardEditor] Gemini attempt ${attempt + 1}/2 failed (model=${targetModel}):`,
          attemptErr instanceof Error ? attemptErr.message : attemptErr
        );
      }
    }

    if (!resp) {
      throw lastErr ?? new Error("Gemini returned no response");
    }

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
    if (parsed.scaleMode === "linear" || parsed.scaleMode === "log" || parsed.scaleMode === "auto") {
      patch.scaleMode = parsed.scaleMode;
    }

    const rawNewHeadline =
      typeof parsed.headline === "string" && parsed.headline.trim()
        ? parsed.headline.trim()
        : typeof parsed.hook === "string" && parsed.hook.trim()
          ? parsed.hook.trim()
          : null;
    if (rawNewHeadline) {
      const verified =
        canonicalRatios.length === 0 ||
        verifyTextMultipliers(rawNewHeadline, canonicalRatios).ok;
      if (verified) {
        const cleanHl = normalizeEditorialHook(
          rawNewHeadline,
          cardState.activeTrends[0]?.name || "Curve"
        );
        patch.hook = cleanHl;
        patch.headline = cleanHl;
        patch.isVisitorVersion = true;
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
              : "Tell me which curve to change, ask a question about the data, or share your take.",
        cardPatch: hasAnyPatchKey ? patch : undefined,
        patchSummary:
          hasAnyPatchKey && typeof parsed.patchSummary === "string"
            ? parsed.patchSummary.trim()
            : hasAnyPatchKey
              ? "Updated card"
              : undefined,
        suggestedActions: hasAnyPatchKey
          ? undefined
          : buildShortcutChips(cardState, existingLibrary),
        model: targetModel,
      },
    };
  } catch (err) {
    console.error("[cardEditor] Unhandled Gemini failure after retry:", err);
    return {
      status: 200,
      body: {
        replyText: "AI is busy, try a shortcut.",
        suggestedActions: buildShortcutChips(cardState, existingLibrary),
      },
    };
  }
}
