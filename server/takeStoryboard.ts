import { GoogleGenAI, Type } from "@google/genai";

export type AnimationTemplateId =
  | "draw_spike"
  | "then_vs_now"
  | "zoom_out"
  | "crossover"
  | "you_vs_history";

export const VALID_ANIMATION_TEMPLATES: readonly AnimationTemplateId[] = [
  "draw_spike",
  "then_vs_now",
  "zoom_out",
  "crossover",
  "you_vs_history",
] as const;

export interface StoryboardLibraryTrend {
  id: string;
  name: string;
  unit: string;
  keyYear?: number | null;
  startYear?: number | null;
  endYear?: number | null;
  multiplierLabel?: string;
  unverified?: boolean;
}

export interface TakeStoryboardInput {
  takeText: string;
  cardKey: string;
  storyTitle: string;
  currentTrendIds: string[];
  libraryTrends: StoryboardLibraryTrend[];
  defaultKeyYear?: number | null;
  factLine?: string;
  birthYear?: number | null;
  hasGuess?: boolean;
}

export interface TakeStoryboardPlan {
  template: AnimationTemplateId;
  trendIds: string[];
  highlightYear: number | null;
  zoomWindow: {
    startYearsAgo: number;
    endYearsAgo: number;
  };
  caption?: string;
  unverifiedData: boolean;
  source: "ai" | "deterministic";
}

function extractMentionedYear(text: string): number | null {
  const m = text.match(/\b(1[5-9]\d{2}|20[0-2]\d)\b/);
  return m ? Number(m[1]) : null;
}

function findMentionedSecondTrendId(
  text: string,
  currentIds: string[],
  library: StoryboardLibraryTrend[]
): string | null {
  const lower = text.toLowerCase();
  const currentSet = new Set(currentIds);
  for (const tr of library) {
    if (currentSet.has(tr.id)) continue;
    const tokens = tr.name
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter((w) => w.length >= 4 && !/^(global|human|total|world|average|price|cost|per)$/.test(w));
    if (tokens.some((tok) => lower.includes(tok))) {
      return tr.id;
    }
  }
  return null;
}

function buildGroundedCaption(
  primary: StoryboardLibraryTrend | undefined,
  highlightYear: number | null
): string | undefined {
  if (!primary) return undefined;
  if (primary.multiplierLabel && highlightYear) {
    return `${primary.multiplierLabel} · inflection ${highlightYear}`;
  }
  if (primary.multiplierLabel) {
    return `${primary.name}: ${primary.multiplierLabel}`;
  }
  return undefined;
}

/**
 * Verifies an optional caption never introduces a number absent from the verified card metadata.
 */
export function sanitizeStoryboardCaption(
  rawCaption: string | undefined,
  allowedText: string,
  highlightYear: number | null
): string | undefined {
  if (!rawCaption || !rawCaption.trim()) return undefined;
  const clean = rawCaption.trim().replace(/\s+/g, " ").slice(0, 72);
  const allowedNums = new Set<number>();
  if (highlightYear !== null) allowedNums.add(highlightYear);
  for (const m of allowedText.match(/\b\d[\d,]*(?:\.\d+)?\b/g) ?? []) {
    const n = Number(m.replace(/,/g, ""));
    if (Number.isFinite(n)) allowedNums.add(n);
  }
  for (const m of clean.match(/\b\d[\d,]*(?:\.\d+)?\b/g) ?? []) {
    const n = Number(m.replace(/,/g, ""));
    if (!Number.isFinite(n)) continue;
    if (!allowedNums.has(n)) {
      return undefined;
    }
  }
  return clean;
}

/**
 * Deterministic storyboard selector (used as immediate fallback when Gemini is unavailable
 * and for fast deterministic unit tests).
 */
export function buildDeterministicStoryboard(
  input: TakeStoryboardInput
): TakeStoryboardPlan {
  const validLibIds = new Set(input.libraryTrends.map((t) => t.id));
  const baseIds = input.currentTrendIds.filter((id) => validLibIds.has(id));
  const fallbackFirst =
    baseIds[0] || input.libraryTrends[0]?.id || "weapon_yield";
  let trendIds = baseIds.length > 0 ? baseIds.slice(0, 2) : [fallbackFirst];

  const lower = input.takeText.toLowerCase();
  const mentionedYear = extractMentionedYear(input.takeText);
  const primary = input.libraryTrends.find((t) => t.id === trendIds[0]);
  const defaultYear =
    mentionedYear ?? primary?.keyYear ?? input.defaultKeyYear ?? 1945;

  let template: AnimationTemplateId = "draw_spike";
  let zoomWindow = { startYearsAgo: 5, endYearsAgo: 2_000_000 };

  if (
    input.birthYear ||
    input.hasGuess ||
    /\b(my lifetime|born in|since i was born|my life|my guess|i guessed)\b/i.test(lower)
  ) {
    template = "you_vs_history";
  } else if (
    /\b(overtook|overtake|surpass|beat|passed|crossed|vs\.?|versus|race|faster than|outpaced)\b/i.test(
      lower
    )
  ) {
    template = "crossover";
    if (trendIds.length < 2) {
      const extra =
        findMentionedSecondTrendId(input.takeText, trendIds, input.libraryTrends) ||
        input.libraryTrends.find((t) => !trendIds.includes(t.id))?.id;
      if (extra) trendIds = [trendIds[0], extra];
    }
  } else if (
    /\b(zoom out|panic|this year|headline|today'?s news|short[- ]term|century|step back|big picture|last few years)\b/i.test(
      lower
    )
  ) {
    template = "zoom_out";
    zoomWindow = { startYearsAgo: 4, endYearsAgo: 2_000_000 };
  } else if (
    /\b(grandparent|grandmother|grandfather|parents?|generation|different world|then vs\.? now|back in|compared to|used to)\b/i.test(
      lower
    )
  ) {
    template = "then_vs_now";
  } else {
    template = "draw_spike";
  }

  const unverifiedData = trendIds.some((id) => {
    const tr = input.libraryTrends.find((t) => t.id === id);
    return Boolean(tr?.unverified);
  });

  const caption = buildGroundedCaption(primary, defaultYear);

  return {
    template,
    trendIds,
    highlightYear: defaultYear,
    zoomWindow,
    caption,
    unverifiedData,
    source: "deterministic",
  };
}

/**
 * WP16.1: AI Storyboard via Gemini 2.5 Flash-Lite structured output.
 * Chooses template, 1-2 existing library trendIds, highlightYear, zoomWindow, and grounded optional caption.
 * Strictly validates that only existing library trendIds are returned and zero unverified numbers appear.
 */
export async function generateTakeStoryboard(
  input: TakeStoryboardInput,
  geminiApiKey?: string
): Promise<TakeStoryboardPlan> {
  const fallback = buildDeterministicStoryboard(input);
  const apiKey = (geminiApiKey || "").trim();
  if (!apiKey) return fallback;

  try {
    const ai = new GoogleGenAI({ apiKey });
    const librarySummary = input.libraryTrends
      .slice(0, 24)
      .map((t) => `${t.id} (${t.name}, unit: ${t.unit}${t.multiplierLabel ? `, ${t.multiplierLabel}` : ""})`)
      .join("; ");

    const prompt = [
      "You are the visual storyboard director for Humanity Curve.",
      "Choose the best original animated chart template for this reader's take using ONLY existing library curves.",
      "Templates:",
      "- draw_spike: quote appears word by word, line crawls, pauses at key year, then shoots up.",
      "- then_vs_now: two panels comparing the value in a 'then' year vs today, with the multiplier counting up.",
      "- zoom_out: starts on the last 2–5 years, then zooms out to full history.",
      "- crossover: two curves race, with a vermilion pulse at the year one overtakes/diverges from the other.",
      "- you_vs_history: personal lifetime share of change or guess morphing into reality.",
      "Rules:",
      "- trendIds MUST contain 1 or 2 ids chosen strictly from the library list below.",
      "- NEVER rewrite or alter the user's quote.",
      "- Optional caption (max 50 chars) MUST only cite numbers already present in the card data or fact line. Omit if unsure.",
      `Card: ${input.storyTitle} (current trendIds: ${input.currentTrendIds.join(", ")})`,
      `Fact line: ${input.factLine || ""}`,
      `Library trends: ${librarySummary}`,
      `Reader's take: "${input.takeText}"`,
    ].join("\n");

    const response = await ai.models.generateContent({
      model: "gemini-2.5-flash-lite",
      contents: [{ role: "user", parts: [{ text: prompt }] }],
      config: {
        temperature: 0.2,
        maxOutputTokens: 220,
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            template: {
              type: Type.STRING,
              enum: [...VALID_ANIMATION_TEMPLATES],
            },
            trendIds: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
            },
            highlightYear: { type: Type.INTEGER },
            zoomStartYearsAgo: { type: Type.INTEGER },
            caption: { type: Type.STRING },
          },
          required: ["template", "trendIds"],
        },
      },
    });

    const parsed = JSON.parse(response.text || "{}") as {
      template?: string;
      trendIds?: string[];
      highlightYear?: number;
      zoomStartYearsAgo?: number;
      caption?: string;
    };

    const validLibIds = new Set(input.libraryTrends.map((t) => t.id));
    const template: AnimationTemplateId = VALID_ANIMATION_TEMPLATES.includes(
      parsed.template as AnimationTemplateId
    )
      ? (parsed.template as AnimationTemplateId)
      : fallback.template;

    const filteredIds = (Array.isArray(parsed.trendIds) ? parsed.trendIds : [])
      .filter((id) => typeof id === "string" && validLibIds.has(id))
      .slice(0, 2);
    const trendIds = filteredIds.length > 0 ? filteredIds : fallback.trendIds;

    const highlightYear =
      typeof parsed.highlightYear === "number" &&
      Number.isFinite(parsed.highlightYear) &&
      parsed.highlightYear >= 1000 &&
      parsed.highlightYear <= new Date().getFullYear()
        ? Math.round(parsed.highlightYear)
        : fallback.highlightYear;

    const zoomStart =
      typeof parsed.zoomStartYearsAgo === "number" &&
      parsed.zoomStartYearsAgo >= 2 &&
      parsed.zoomStartYearsAgo <= 10
        ? Math.round(parsed.zoomStartYearsAgo)
        : fallback.zoomWindow.startYearsAgo;

    const allowedSourceText = [
      input.factLine || "",
      ...input.libraryTrends
        .filter((t) => trendIds.includes(t.id))
        .map((t) => `${t.name} ${t.multiplierLabel || ""} ${t.keyYear || ""}`),
    ].join(" ");

    const caption =
      sanitizeStoryboardCaption(parsed.caption, allowedSourceText, highlightYear) ??
      fallback.caption;

    const unverifiedData = trendIds.some((id) =>
      Boolean(input.libraryTrends.find((t) => t.id === id)?.unverified)
    );

    return {
      template,
      trendIds,
      highlightYear,
      zoomWindow: {
        startYearsAgo: zoomStart,
        endYearsAgo: fallback.zoomWindow.endYearsAgo,
      },
      caption,
      unverifiedData,
      source: "ai",
    };
  } catch {
    return fallback;
  }
}
