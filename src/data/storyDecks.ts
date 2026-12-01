import { getStoryPresetById, hashStoryKey } from "./stories";
import type { Story, Trend } from "../types/trend";
import type {
  StoryDeck,
  StoryDeckChartSlide,
  StoryDeckSlide,
} from "../types/storyDeck";
import { APP_PUBLIC_URL } from "../utils/urlState";

export const DEFAULT_CHART_SLIDE_MS = 6000;
export const DEFAULT_TEXT_SLIDE_MS = 4200;

export const CURATED_STORY_DECKS: readonly StoryDeck[] = [
  {
    id: "health-50-years",
    slug: "health-50-years",
    title: "The Quietest Miracle",
    subtitle: "How child survival, malaria, and famine all turned the corner in one century.",
    theme: "light",
    showCredit: true,
    source: "curated",
    slides: [
      {
        id: "h-1",
        kind: "chart",
        storyId: "child_survival",
        trendIds: ["child_mortality"],
        headline: "For most of history, almost half of children died before 15.",
        timeWindow: "modern",
        yMode: "multi",
        durationMs: DEFAULT_CHART_SLIDE_MS,
      },
      {
        id: "h-2",
        kind: "text",
        eyebrow: "THE SAME WAVE",
        headline: "Clean water, vaccines, and antibiotics didn't stop at one curve.",
        body: "Once basic public health scaled, humanity's oldest killers began falling together.",
        tone: "hope",
        durationMs: DEFAULT_TEXT_SLIDE_MS,
      },
      {
        id: "h-3",
        kind: "chart",
        storyId: "malaria",
        trendIds: ["malaria_death_rate"],
        headline: "Malaria deaths per person fell 26× since 1900.",
        timeWindow: "century",
        yMode: "multi",
        durationMs: DEFAULT_CHART_SLIDE_MS,
      },
      {
        id: "h-4",
        kind: "chart",
        storyId: "famine",
        trendIds: ["famine_death_rate"],
        headline: "Famine deaths fell 100× even as world population quadrupled.",
        timeWindow: "modern",
        yMode: "multi",
        durationMs: DEFAULT_CHART_SLIDE_MS,
      },
      {
        id: "h-5",
        kind: "text",
        eyebrow: "WHAT THIS MEANS",
        headline: "Catastrophe makes the news. Survival quietly becomes normal.",
        body: "None of these curves bent by accident — every drop was built by people solving one problem at a time.",
        tone: "reflection",
        durationMs: DEFAULT_TEXT_SLIDE_MS,
      },
    ],
  },
  {
    id: "power-and-wisdom",
    slug: "power-and-wisdom",
    title: "Power vs. Reach",
    subtitle: "In a single century, humanity multiplied both how far we travel and how much force we hold.",
    theme: "light",
    showCredit: true,
    source: "curated",
    slides: [
      {
        id: "p-1",
        kind: "chart",
        storyId: "speed",
        trendIds: ["travel_speed", "global_population"],
        headline: "Human speed stayed at walking pace for 2 million years — then jumped 10,000×.",
        timeWindow: "full",
        yMode: "multi",
        p: 0.55,
        durationMs: DEFAULT_CHART_SLIDE_MS,
      },
      {
        id: "p-2",
        kind: "text",
        eyebrow: "THE SAME CENTURY",
        headline: "Every leap in energy and engineering multiplied our power to destroy, too.",
        body: "The flat line of ancient history ended all at once.",
        tone: "context",
        durationMs: DEFAULT_TEXT_SLIDE_MS,
      },
      {
        id: "p-3",
        kind: "chart",
        storyId: "weapons",
        trendIds: ["weapon_power", "global_population"],
        headline: "Weapons got 25× stronger in 2 million years. Then 3,000× in one summer.",
        timeWindow: "full",
        yMode: "multi",
        p: 0.55,
        durationMs: DEFAULT_CHART_SLIDE_MS,
      },
      {
        id: "p-4",
        kind: "chart",
        storyId: "reach",
        trendIds: ["farthest_reach", "global_population"],
        headline: "From a 2-metre throw to 25 billion km away in a single lifetime.",
        timeWindow: "full",
        yMode: "multi",
        p: 0.55,
        durationMs: DEFAULT_CHART_SLIDE_MS,
      },
      {
        id: "p-5",
        kind: "text",
        eyebrow: "THE CHOICE AHEAD",
        headline: "Same species. Same lifetime. Everything depends on what we steer next.",
        body: "We already know how to bend exponential curves — the open question is which ones we choose.",
        tone: "reflection",
        durationMs: DEFAULT_TEXT_SLIDE_MS,
      },
    ],
  },
  {
    id: "falling-costs",
    slug: "falling-costs",
    title: "When Impossible Gets Cheap",
    subtitle: "How learning curves turn yesterday's miracles into tomorrow's baseline.",
    theme: "light",
    showCredit: true,
    source: "curated",
    slides: [
      {
        id: "c-1",
        kind: "chart",
        storyId: "solar_power_price",
        trendIds: ["solar_pv_price"],
        headline: "Solar power fell 350× in cost in 50 years.",
        timeWindow: "century",
        yMode: "multi",
        durationMs: DEFAULT_CHART_SLIDE_MS,
      },
      {
        id: "c-2",
        kind: "text",
        eyebrow: "LEARNING CURVES",
        headline: "Every time humanity doubles production, the impossible gets affordable.",
        body: "First energy. Then biology. Then everyday life.",
        tone: "hope",
        durationMs: DEFAULT_TEXT_SLIDE_MS,
      },
      {
        id: "c-3",
        kind: "chart",
        storyId: "reading_genes",
        trendIds: ["genome_sequencing_cost"],
        headline: "Reading a human genome fell from $100 million to $200 in 20 years.",
        timeWindow: "century",
        yMode: "multi",
        durationMs: DEFAULT_CHART_SLIDE_MS,
      },
      {
        id: "c-4",
        kind: "chart",
        storyId: "extreme_poverty",
        trendIds: ["extreme_poverty_share"],
        headline: "The share of people in extreme poverty fell 10× across two centuries.",
        timeWindow: "modern",
        yMode: "multi",
        durationMs: DEFAULT_CHART_SLIDE_MS,
      },
      {
        id: "c-5",
        kind: "text",
        eyebrow: "LOOKING FORWARD",
        headline: "What looks too expensive today often becomes normal within one generation.",
        body: "Abundance rarely arrives overnight — it compounds quietly until we look back at the curve.",
        tone: "hope",
        durationMs: DEFAULT_TEXT_SLIDE_MS,
      },
    ],
  },
];

export function getStoryDeckBySlug(slug: string | null | undefined): StoryDeck | null {
  if (!slug) return null;
  const clean = slug.trim().toLowerCase();
  return CURATED_STORY_DECKS.find((d) => d.slug === clean || d.id === clean) ?? null;
}

export function getSlideDurationMs(slide: StoryDeckSlide): number {
  if (typeof slide.durationMs === "number" && slide.durationMs >= 1500) {
    return slide.durationMs;
  }
  return slide.kind === "chart" ? DEFAULT_CHART_SLIDE_MS : DEFAULT_TEXT_SLIDE_MS;
}

/**
 * Resolves a chart slide into a canonical `Story` object so it renders with the exact
 * same chart, keyMoment, timeline, and Canvas export engine as single cards.
 */
export function resolveChartSlideAsStory(
  slide: StoryDeckChartSlide,
  deck: StoryDeck,
  allTrends: readonly Trend[]
): { story: Story; activeTrends: Trend[] } {
  const preset = slide.storyId ? getStoryPresetById(slide.storyId) : null;
  const activeTrends = slide.trendIds
    .map((id) => allTrends.find((t) => t.id === id))
    .filter((t): t is Trend => Boolean(t));

  const id =
    preset && deck.source === "curated"
      ? preset.id
      : hashStoryKey({
          trendIds: slide.trendIds,
          timeWindow: slide.timeWindow,
          yMode: slide.yMode,
          p: slide.p ?? preset?.p ?? 0.55,
          yOffsets: {},
        });

  const story: Story = {
    id,
    presetId: deck.source === "curated" ? preset?.id : undefined,
    label: preset?.label ?? activeTrends.map((t) => t.name).join(" vs. "),
    shortLabel: preset?.shortLabel ?? deck.title,
    trendIds: slide.trendIds,
    accentTrendId: slide.trendIds[0],
    pinnedTrendIds: slide.trendIds.slice(0, 2),
    yOffsets: {},
    timeWindow: slide.timeWindow,
    p: slide.p ?? preset?.p ?? 0.55,
    yMode: slide.yMode,
    yRatio: preset?.yRatio ?? 1.0,
    headline: slide.headline,
    hook: slide.headline,
    factLine: preset?.factLine,
    frameLine: preset?.frameLine ?? "",
    keyMoment: preset?.keyMoment,
    scaleMode: slide.scaleMode && slide.scaleMode !== "auto" ? slide.scaleMode : undefined,
    theme: "light",
    showCredit: deck.showCredit,
    source: deck.source === "curated" ? "human" : "ai",
  };

  return { story, activeTrends };
}

function toBase64Url(str: string): string {
  const bytes = new TextEncoder().encode(str);
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64Url(b64: string): string | null {
  try {
    const padded = b64.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((b64.length + 3) % 4);
    const bin = atob(padded);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new TextDecoder().decode(bytes);
  } catch {
    return null;
  }
}

export function buildStoryDeckPath(deck: StoryDeck): string {
  if (deck.source === "curated" && getStoryDeckBySlug(deck.slug)) {
    return `/story/${encodeURIComponent(deck.slug)}`;
  }
  const compact = {
    t: deck.title.slice(0, 80),
    u: deck.subtitle.slice(0, 140),
    a: deck.authorName?.slice(0, 40) || undefined,
    s: deck.slides.slice(0, 8).map((sl) =>
      sl.kind === "chart"
        ? {
            k: "c",
            sid: sl.storyId,
            tr: sl.trendIds.slice(0, 2),
            h: sl.headline.slice(0, 140),
            w: sl.timeWindow,
            m: sl.yMode,
            sc: sl.scaleMode,
          }
        : {
            k: "t",
            e: sl.eyebrow?.slice(0, 36),
            h: sl.headline.slice(0, 140),
            b: sl.body?.slice(0, 200),
            tn: sl.tone,
            a: sl.authorName?.slice(0, 40),
          }
    ),
  };
  const encoded = toBase64Url(JSON.stringify(compact));
  return `/story/${encodeURIComponent(deck.slug || "custom")}?d=${encoded}`;
}

export function buildStoryDeckShareUrl(deck: StoryDeck): string {
  return `${APP_PUBLIC_URL}${buildStoryDeckPath(deck)}`;
}

export function decodeStoryDeckFromUrl(pathname: string, search: string): StoryDeck | null {
  const m = pathname.match(/^\/story\/([a-z0-9_-]+)\/?$/i);
  if (!m) return null;
  const slug = m[1].toLowerCase();
  const params = new URLSearchParams(search);
  const rawD = params.get("d");
  if (rawD) {
    const decoded = fromBase64Url(rawD);
    if (decoded) {
      try {
        const obj = JSON.parse(decoded) as {
          t?: string;
          u?: string;
          a?: string;
          s?: Array<Record<string, unknown>>;
        };
        if (Array.isArray(obj.s) && obj.s.length > 0) {
          const slides: StoryDeckSlide[] = obj.s
            .slice(0, 8)
            .map((raw, idx): StoryDeckSlide | null => {
              if (raw.k === "c" && Array.isArray(raw.tr) && raw.tr.length > 0) {
                return {
                  id: `sl-${idx + 1}`,
                  kind: "chart",
                  storyId: typeof raw.sid === "string" ? raw.sid : undefined,
                  trendIds: raw.tr.filter((x): x is string => typeof x === "string").slice(0, 2),
                  headline: typeof raw.h === "string" ? raw.h : "Humanity Curve",
                  timeWindow:
                    raw.w === "full" || raw.w === "holocene" || raw.w === "modern" || raw.w === "century"
                      ? raw.w
                      : "modern",
                  yMode:
                    raw.m === "relative" || raw.m === "normalized" ? raw.m : "multi",
                  scaleMode:
                    raw.sc === "linear" || raw.sc === "log" ? raw.sc : undefined,
                  durationMs: DEFAULT_CHART_SLIDE_MS,
                };
              }
              if (raw.k === "t" && typeof raw.h === "string") {
                return {
                  id: `sl-${idx + 1}`,
                  kind: "text",
                  eyebrow: typeof raw.e === "string" ? raw.e : undefined,
                  headline: raw.h,
                  body: typeof raw.b === "string" ? raw.b : undefined,
                  tone:
                    raw.tn === "hope" || raw.tn === "reflection" ? raw.tn : "context",
                  authorName: typeof raw.a === "string" ? raw.a : undefined,
                  durationMs: DEFAULT_TEXT_SLIDE_MS,
                };
              }
              return null;
            })
            .filter((x): x is StoryDeckSlide => Boolean(x));

          if (slides.length > 0) {
            return {
              id: slug,
              slug,
              title: typeof obj.t === "string" && obj.t.trim() ? obj.t.trim() : "Custom Story",
              subtitle: typeof obj.u === "string" ? obj.u.trim() : "",
              theme: "light",
              showCredit: false,
              source: "ai",
              authorName: typeof obj.a === "string" ? obj.a.trim() : undefined,
              slides,
            };
          }
        }
      } catch {
        // Fall through to curated lookup
      }
    }
  }
  return getStoryDeckBySlug(slug);
}
