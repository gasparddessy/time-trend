import { BUILTIN_TRENDS } from "../src/data/builtinTrends.js";
import type { AxisMode, TimeWindowId, Trend } from "../src/types/trend.js";
import type {
  StoryDeck,
  StoryDeckAiResponse,
  StoryDeckChartSlide,
  StoryDeckSlide,
  StoryDeckTextSlide,
} from "../src/types/storyDeck.js";

const MAX_SLIDES = 8;
const DEFAULT_CHART_SLIDE_MS = 6000;
const DEFAULT_TEXT_SLIDE_MS = 4200;

const TREND_SLIDE_DEFAULTS: Record<
  string,
  { storyId: string; headline: string; timeWindow: TimeWindowId; yMode?: AxisMode }
> = {
  child_mortality: {
    storyId: "child_survival",
    headline: "For most of history, almost half of children died before 15.",
    timeWindow: "modern",
  },
  malaria_death_rate: {
    storyId: "malaria",
    headline: "Malaria deaths per person fell 26× since 1900.",
    timeWindow: "century",
  },
  famine_death_rate: {
    storyId: "famine",
    headline: "Famine deaths fell 100× even as world population quadrupled.",
    timeWindow: "modern",
  },
  extreme_poverty_share: {
    storyId: "extreme_poverty",
    headline: "The share of people in extreme poverty fell 10× across two centuries.",
    timeWindow: "modern",
  },
  adult_illiteracy_rate: {
    storyId: "literacy",
    headline: "In 1820, almost 9 in 10 adults couldn't read. Today, nearly 9 in 10 can.",
    timeWindow: "modern",
  },
  solar_pv_price: {
    storyId: "solar_power_price",
    headline: "Solar power fell 350× in cost in 50 years.",
    timeWindow: "century",
  },
  genome_sequencing_cost: {
    storyId: "reading_genes",
    headline: "Reading a human genome fell from $100 million to $200 in 20 years.",
    timeWindow: "century",
  },
  co2_emissions: {
    storyId: "carbon_emissions",
    headline: "Annual CO₂ emissions grew 1,000× since 1800.",
    timeWindow: "modern",
  },
  gdp_per_capita: {
    storyId: "wealth_per_person",
    headline: "Average income stayed flat for millennia — then grew 20×.",
    timeWindow: "full",
  },
  travel_speed: {
    storyId: "speed",
    headline: "Human speed stayed at walking pace for 2 million years — then jumped 10,000×.",
    timeWindow: "full",
  },
  weapon_power: {
    storyId: "weapons",
    headline: "Weapons got 25× stronger in 2 million years. Then 3,000× in one summer.",
    timeWindow: "full",
  },
  farthest_reach: {
    storyId: "reach",
    headline: "From a 2-metre throw to 25 billion km away in a single lifetime.",
    timeWindow: "full",
  },
};

function makeVisitorSlug(seed: string): string {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return `st${(h >>> 0).toString(36).slice(0, 6)}`;
}

function sanitizeAuthor(raw: string): string {
  const cleaned = raw
    .trim()
    .replace(/^["“”'—–-]+|["“”'.!?]+$/g, "")
    .slice(0, 40)
    .trim();
  if (!cleaned || /gaspard|@gaspardbelgium|portcities/i.test(cleaned)) {
    return "Reader";
  }
  return cleaned;
}

function asVisitorDeck(deck: StoryDeck, slides: StoryDeckSlide[], overrides?: Partial<StoryDeck>): StoryDeck {
  const nextSlides = slides.slice(0, MAX_SLIDES);
  const slug = makeVisitorSlug(
    `${deck.title}|${nextSlides.map((s) => `${s.kind}:${s.headline}`).join("|")}`
  );
  return {
    ...deck,
    ...overrides,
    id: slug,
    slug,
    theme: "light",
    showCredit: false,
    source: "ai",
    slides: nextSlides,
  };
}

function findTrendByPhrase(phrase: string, library: readonly Trend[]): Trend | null {
  const q = phrase.toLowerCase().trim();
  if (!q) return null;
  const aliases: Array<[RegExp, string]> = [
    [/malaria/i, "malaria_death_rate"],
    [/child\s*(?:mortality|survival|death)/i, "child_mortality"],
    [/famine/i, "famine_death_rate"],
    [/poverty/i, "extreme_poverty_share"],
    [/literac|illiterac|read/i, "adult_illiteracy_rate"],
    [/solar|sun|pv/i, "solar_pv_price"],
    [/gene|dna|genome/i, "genome_sequencing_cost"],
    [/weapon|bomb|nuke|nuclear/i, "weapon_power"],
    [/speed|travel|transport/i, "travel_speed"],
    [/reach|space|voyager/i, "farthest_reach"],
    [/info|data|knowledge/i, "stored_information"],
    [/carbon|co2|emission|climate/i, "co2_emissions"],
    [/plastic/i, "plastic_production"],
    [/wealth|gdp|income/i, "gdp_per_capita"],
    [/population|people/i, "global_population"],
    [/light|energy/i, "artificial_light"],
    [/livestock|animal|cow|chicken/i, "livestock_population"],
  ];
  for (const [re, id] of aliases) {
    if (re.test(q)) {
      const hit = library.find((t) => t.id === id);
      if (hit) return hit;
    }
  }
  return (
    library.find(
      (t) =>
        t.name.toLowerCase().includes(q) ||
        q.includes(t.name.toLowerCase()) ||
        t.id.replace(/_/g, " ").includes(q)
    ) ?? null
  );
}

function buildChartSlideFromTrend(trend: Trend, idx: number): StoryDeckChartSlide {
  const def = TREND_SLIDE_DEFAULTS[trend.id];
  return {
    id: `c-${Date.now().toString(36)}-${idx}`,
    kind: "chart",
    storyId: def?.storyId,
    trendIds: [trend.id],
    headline: def?.headline ?? `${trend.name} across history.`,
    timeWindow: def?.timeWindow ?? "modern",
    yMode: def?.yMode ?? "multi",
    durationMs: DEFAULT_CHART_SLIDE_MS,
  };
}

function shortenText(raw: string): string {
  const clean = raw.trim().replace(/^["“”]+|["“”]+$/g, "");
  const sentences = clean.split(/(?<=[.!?])\s+/);
  if (sentences.length > 1 && sentences[0].length >= 12) {
    return sentences[0].trim();
  }
  const words = clean.split(/\s+/);
  if (words.length > 6) {
    const out = words.slice(0, Math.max(4, Math.floor(words.length * 0.65))).join(" ").replace(/[,;:\-—]+$/, "");
    return /[.!?]$/.test(out) ? out : `${out}.`;
  }
  return clean;
}

function buildNewDeckFromPrompt(
  prompt: string,
  library: readonly Trend[]
): { deck: StoryDeck; summary: string } {
  const lower = prompt.toLowerCase();
  const wantsHope = /\b(hope|hopeful|optimis|miracle|good news|progress|better)\b/i.test(lower);

  // Pick curated verified curves matching the requested theme
  let chosenIds: string[];
  let title: string;
  let subtitle: string;
  let midHeadline: string;
  let midBody: string;
  let endHeadline: string;
  let endBody: string;

  if (/\b(health|medicine|disease|malaria|child|life|survival|famine|vaccin)\b/i.test(lower)) {
    chosenIds = ["child_mortality", "malaria_death_rate", "famine_death_rate"];
    title = wantsHope ? "50 Years of Quiet Health Miracles" : "How Humanity Bent the Health Curves";
    subtitle = "Verified curves showing how child survival, malaria, and famine turned the corner.";
    midHeadline = "Medicine, clean water, and vaccines bent multiple curves at once.";
    midBody = "What once felt inevitable gave way across an entire generation.";
    endHeadline = "Quiet progress rarely makes headlines — it just becomes normal.";
    endBody = "Every drop on these charts represents millions of ordinary lives saved.";
  } else if (/\b(climate|energy|solar|cost|cheap|tech|gene|dna|clean|abundance)\b/i.test(lower)) {
    chosenIds = ["solar_pv_price", "genome_sequencing_cost", "co2_emissions"];
    title = wantsHope ? "When Clean Tech Beats the Odds" : "Cost Collapse & Energy Scale";
    subtitle = "Solar power and DNA sequencing collapsed in price while global energy scaled.";
    midHeadline = "Learning curves turn yesterday's breakthroughs into everyday tools.";
    midBody = "Once costs fall 100×, adoption accelerates faster than forecasts expect.";
    endHeadline = "The tools to bend the next curve are already getting cheaper every year.";
    endBody = "The remaining challenge is speed and collective will.";
  } else if (/\b(poverty|wealth|literac|education|economy|prosperity|humanity)\b/i.test(lower)) {
    chosenIds = ["extreme_poverty_share", "adult_illiteracy_rate", "gdp_per_capita"];
    title = "From Scarcity to Literacy";
    subtitle = "How extreme poverty fell while reading and living standards rose worldwide.";
    midHeadline = "Education and basic living standards rose together across two centuries.";
    midBody = "For most of history, reading and security were privileges of the few.";
    endHeadline = "More people can read, build, and solve problems today than ever before.";
    endBody = "Human progress is unfinished — and unmistakably real.";
  } else if (/\b(weapon|power|speed|space|reach|war|wisdom|risk)\b/i.test(lower)) {
    chosenIds = ["travel_speed", "weapon_power", "farthest_reach"];
    title = "Power, Speed & Reach";
    subtitle = "One lifetime took humanity from horses to nuclear energy and interstellar space.";
    midHeadline = "Speed, reach, and destructive power all went vertical in the same century.";
    midBody = "The flat line of ancient history ended within living memory.";
    endHeadline = "We already know how to build exponential power. Now we build the wisdom to match.";
    endBody = "Every curve ahead is a human choice.";
  } else {
    // Check if specific trends were mentioned by name
    const mentioned: Trend[] = [];
    for (const part of prompt.split(/[,&+]|\band\b|\bvs\.?\b|\bto\b/i)) {
      const m = findTrendByPhrase(part, library);
      if (m && !mentioned.some((x) => x.id === m.id)) {
        mentioned.push(m);
      }
    }
    if (mentioned.length >= 2) {
      chosenIds = mentioned.slice(0, 3).map((t) => t.id);
      title = mentioned.slice(0, 2).map((t) => t.name).join(" & ");
      subtitle = "A custom multi-slide story built from verified Humanity Curve datasets.";
      midHeadline = "Seen side by side, these curves tell a bigger story than any single chart.";
      midBody = "Every chart uses real historical measurements.";
      endHeadline = "Seeing the long arc changes what looks possible next.";
      endBody = "Edit any slide or add your own take before sharing.";
    } else {
      // Fallback to verified health & progress arc
      chosenIds = ["child_mortality", "extreme_poverty_share", "solar_pv_price"];
      title = wantsHope ? "Reasons for Stubborn Hope" : "Three Curves That Changed Everything";
      subtitle = "Child survival, poverty reduction, and clean energy across modern history.";
      midHeadline = "Across health, living standards, and clean energy, the curves are moving.";
      midBody = "Progress is rarely loud, but it is measurable.";
      endHeadline = "We solved hard problems before — and the curves prove it.";
      endBody = "Share your own version or customize any slide with AI.";
    }
  }

  const chosenTrends = chosenIds
    .map((id) => library.find((t) => t.id === id))
    .filter((t): t is Trend => Boolean(t));

  const slides: StoryDeckSlide[] = [];
  if (chosenTrends[0]) slides.push(buildChartSlideFromTrend(chosenTrends[0], 1));
  slides.push({
    id: `t-${Date.now().toString(36)}-2`,
    kind: "text",
    eyebrow: wantsHope ? "A REASON FOR HOPE" : "THE CONNECTION",
    headline: midHeadline,
    body: midBody,
    tone: wantsHope ? "hope" : "context",
    durationMs: DEFAULT_TEXT_SLIDE_MS,
  });
  if (chosenTrends[1]) slides.push(buildChartSlideFromTrend(chosenTrends[1], 3));
  if (chosenTrends[2]) slides.push(buildChartSlideFromTrend(chosenTrends[2], 4));
  slides.push({
    id: `t-${Date.now().toString(36)}-5`,
    kind: "text",
    eyebrow: wantsHope ? "LOOKING AHEAD" : "THE TAKEAWAY",
    headline: endHeadline,
    body: endBody,
    tone: wantsHope ? "hope" : "reflection",
    durationMs: DEFAULT_TEXT_SLIDE_MS,
  });

  const baseDeck: StoryDeck = {
    id: "custom",
    slug: "custom",
    title,
    subtitle,
    theme: "light",
    showCredit: false,
    source: "ai",
    slides,
  };
  const deck = asVisitorDeck(baseDeck, slides);
  return { deck, summary: `Built ${slides.length}-slide story: ${title}` };
}

export function handleStoryDeckRequest(rawBody: {
  prompt?: string;
  deck?: StoryDeck | null;
  activeSlideIndex?: number;
  existingTrends?: readonly Trend[];
}): { status: number; body: StoryDeckAiResponse } {
  const prompt = (rawBody.prompt || "").trim();
  const library =
    rawBody.existingTrends && rawBody.existingTrends.length > 0
      ? rawBody.existingTrends
      : BUILTIN_TRENDS;

  if (!prompt) {
    return {
      status: 400,
      body: { replyText: "", error: "Tell me how to build or edit this story." },
    };
  }

  const lower = prompt.toLowerCase();
  const currentDeck = rawBody.deck ?? null;
  const activeIdx = Math.max(
    0,
    Math.min(
      (currentDeck?.slides.length ?? 1) - 1,
      typeof rawBody.activeSlideIndex === "number" ? rawBody.activeSlideIndex : 0
    )
  );

  // 1. Brand-new multi-slide story creation
  if (
    !currentDeck ||
    /\b(?:new\s+story|build\s+(?:a\s+)?(?:\d+[- ]slide\s+)?story|create\s+(?:a\s+)?(?:\d+[- ]slide\s+)?story|make\s+(?:a\s+)?(?:\d+[- ]slide\s+)?story)\b/i.test(
      lower
    )
  ) {
    const { deck, summary } = buildNewDeckFromPrompt(prompt, library);
    return {
      status: 200,
      body: {
        replyText: `Built a **${deck.slides.length}-slide story** (“${deck.title}”) using verified datasets. Tap any slide above to inspect or edit it.`,
        patchSummary: summary,
        deck,
        activeSlideIndex: 0,
        suggestedPrompts: [
          "Make slide 2 more hopeful",
          "Add a literacy chart",
          "Shorten this slide",
        ],
      },
    };
  }

  // Resolve target slide index ("slide 3" or current activeSlideIndex)
  const slideRefMatch = prompt.match(/\bslide\s+(\d+)\b/i);
  const targetIdx = slideRefMatch
    ? Math.max(0, Math.min(currentDeck.slides.length - 1, Number(slideRefMatch[1]) - 1))
    : activeIdx;
  const slides = currentDeck.slides.map((s) => ({ ...s }));

  // 2. Sign visitor story ("sign it as Alex")
  const signMatch = prompt.match(
    /^(?:sign\s+(?:it\s+|this\s+)?as|my\s+name\s+is|credit\s+(?:it\s+)?to|by\s+)\s*(.+)$/i
  );
  if (signMatch) {
    const author = sanitizeAuthor(signMatch[1]);
    const nextSlides = slides.map((s, i) =>
      s.kind === "text" && i === slides.length - 1 ? { ...s, authorName: author } : s
    );
    const updated = asVisitorDeck(currentDeck, nextSlides, { authorName: author });
    return {
      status: 200,
      body: {
        replyText: `Signed your story as **— ${author}**.`,
        patchSummary: `Signed as ${author}`,
        deck: updated,
        activeSlideIndex: activeIdx,
      },
    };
  }

  // 3. Remove a slide ("remove slide 4", "delete this slide")
  if (/\b(?:remove|delete|drop)\s+(?:slide\s+\d+|this\s+slide)\b/i.test(lower)) {
    if (slides.length <= 2) {
      return {
        status: 200,
        body: {
          replyText: "A multi-slide story needs at least 2 slides. Try swapping a slide or adding a new one instead.",
          suggestedPrompts: ["Add a hope slide", "Add extreme poverty chart"],
        },
      };
    }
    const removed = slides.splice(targetIdx, 1)[0];
    const nextIdx = Math.min(targetIdx, slides.length - 1);
    const updated = asVisitorDeck(currentDeck, slides);
    return {
      status: 200,
      body: {
        replyText: `Removed slide ${targetIdx + 1} (${removed.kind === "chart" ? "chart" : "text"}). Your story now has ${slides.length} slides.`,
        patchSummary: `Removed slide ${targetIdx + 1}`,
        deck: updated,
        activeSlideIndex: nextIdx,
      },
    };
  }

  // 4. Move / reorder slides ("move slide 3 before slide 2" / "move slide 4 to 2")
  const moveMatch = prompt.match(
    /\bmove\s+slide\s+(\d+)\s+(?:before|to|after)\s+(?:slide\s+)?(\d+)\b/i
  );
  if (moveMatch) {
    const fromIdx = Math.max(0, Math.min(slides.length - 1, Number(moveMatch[1]) - 1));
    const toRaw = Math.max(0, Math.min(slides.length - 1, Number(moveMatch[2]) - 1));
    const isAfter = /\bafter\b/i.test(moveMatch[0]);
    const [moved] = slides.splice(fromIdx, 1);
    const insertAt = Math.max(0, Math.min(slides.length, isAfter ? toRaw : toRaw));
    slides.splice(insertAt, 0, moved);
    const updated = asVisitorDeck(currentDeck, slides);
    return {
      status: 200,
      body: {
        replyText: `Moved slide ${fromIdx + 1} to position ${insertAt + 1}.`,
        patchSummary: `Moved slide ${fromIdx + 1} → ${insertAt + 1}`,
        deck: updated,
        activeSlideIndex: insertAt,
      },
    };
  }

  // 5. Add a text / hope slide ("add a hope slide: ...", "add a text slide after slide 2 saying ...")
  const addTextMatch = prompt.match(
    /\badd\s+(?:a\s+)?(hope|hopeful|text|quote|reflection|transition)\s+slide(?:\s+after\s+slide\s+(\d+))?(?:\s*(?:saying|:|-)\s*(.+))?$/i
  );
  if (addTextMatch) {
    if (slides.length >= MAX_SLIDES) {
      return {
        status: 200,
        body: {
          replyText: `Stories cap at ${MAX_SLIDES} slides so they stay snappy to watch. Remove a slide first if you'd like to add another.`,
        },
      };
    }
    const toneWord = addTextMatch[1].toLowerCase();
    const tone = toneWord.includes("hope")
      ? "hope"
      : toneWord.includes("reflect") || toneWord.includes("quote")
        ? "reflection"
        : "context";
    const insertAfter = addTextMatch[2]
      ? Math.max(0, Math.min(slides.length - 1, Number(addTextMatch[2]) - 1))
      : activeIdx;
    const customText = addTextMatch[3]?.trim().replace(/^["“”]+|["“”]+$/g, "");
    const newSlide: StoryDeckTextSlide = {
      id: `t-${Date.now().toString(36)}`,
      kind: "text",
      eyebrow: tone === "hope" ? "A REASON FOR HOPE" : tone === "reflection" ? "THE TAKEAWAY" : "NEXT",
      headline:
        customText && customText.length >= 4
          ? customText.slice(0, 140)
          : tone === "hope"
            ? "Progress is quiet — and when you zoom out, it is undeniable."
            : "Every curve on this screen was shaped by human choices.",
      tone,
      durationMs: DEFAULT_TEXT_SLIDE_MS,
    };
    const insertAt = Math.min(slides.length, insertAfter + 1);
    slides.splice(insertAt, 0, newSlide);
    const updated = asVisitorDeck(currentDeck, slides);
    return {
      status: 200,
      body: {
        replyText: `Added a ${tone} slide at slide ${insertAt + 1}: **“${newSlide.headline}”**.`,
        patchSummary: `Added slide ${insertAt + 1}`,
        deck: updated,
        activeSlideIndex: insertAt,
        suggestedPrompts: ["Shorten this slide", "Make it more hopeful", "Add a chart slide"],
      },
    };
  }

  // 6. Swap / replace a slide's chart ("swap slide 3 for extreme poverty")
  const swapMatch = prompt.match(
    /\b(?:swap|replace)\s+(?:slide\s+\d+|this\s+slide)\s+(?:for|with)\s+(.+?)[.!?]*$/i
  );
  if (swapMatch) {
    const matched = findTrendByPhrase(swapMatch[1], library);
    if (matched) {
      slides[targetIdx] = buildChartSlideFromTrend(matched, targetIdx + 1);
      const updated = asVisitorDeck(currentDeck, slides);
      return {
        status: 200,
        body: {
          replyText: `Swapped slide ${targetIdx + 1} to **${matched.name}** (verified dataset).`,
          patchSummary: `Slide ${targetIdx + 1}: ${matched.name}`,
          deck: updated,
          activeSlideIndex: targetIdx,
        },
      };
    }
  }

  // 7. Add a chart slide from verified library ("add literacy chart", "add extreme poverty")
  const addChartMatch = prompt.match(
    /\badd\s+(?:a\s+|an\s+|the\s+)?(.+?)(?:\s+(?:chart|curve|slide))?[.!?]*$/i
  );
  if (addChartMatch) {
    const matched = findTrendByPhrase(addChartMatch[1], library);
    if (matched) {
      if (slides.length >= MAX_SLIDES) {
        return {
          status: 200,
          body: {
            replyText: `Stories cap at ${MAX_SLIDES} slides. Remove a slide first or swap an existing one with **${matched.name}**.`,
          },
        };
      }
      const newSlide = buildChartSlideFromTrend(matched, slides.length + 1);
      // Insert before a closing reflection slide if the last slide is text, otherwise append
      const insertAt =
        slides.length >= 2 && slides[slides.length - 1].kind === "text"
          ? slides.length - 1
          : slides.length;
      slides.splice(insertAt, 0, newSlide);
      const updated = asVisitorDeck(currentDeck, slides);
      return {
        status: 200,
        body: {
          replyText: `Added **${matched.name}** at slide ${insertAt + 1} using verified data.`,
          patchSummary: `Added ${matched.name} (slide ${insertAt + 1})`,
          deck: updated,
          activeSlideIndex: insertAt,
        },
      };
    }
  }

  // 8. Shorten headline on active or target slide
  if (/\b(?:shorter|shorten|tighten|trim)\b/i.test(lower)) {
    const target = slides[targetIdx];
    const shorter = shortenText(target.headline);
    slides[targetIdx] = { ...target, headline: shorter };
    const updated = asVisitorDeck(currentDeck, slides);
    return {
      status: 200,
      body: {
        replyText: `Shortened slide ${targetIdx + 1} to **“${shorter}”**.`,
        patchSummary: `Shortened slide ${targetIdx + 1}`,
        deck: updated,
        activeSlideIndex: targetIdx,
      },
    };
  }

  // 9. Make active or target slide more hopeful
  if (/\b(?:more\s+hopeful|hopeful|optimistic|uplifting)\b/i.test(lower)) {
    const target = slides[targetIdx];
    if (target.kind === "text") {
      const next: StoryDeckTextSlide = {
        ...target,
        eyebrow: "A REASON FOR HOPE",
        tone: "hope",
        headline:
          target.headline.includes("possible") || target.headline.includes("hope")
            ? target.headline
            : `${target.headline.replace(/[.!?]+$/, "")} — proof that human ingenuity bends hard curves.`,
      };
      slides[targetIdx] = next;
    } else {
      slides[targetIdx] = {
        ...target,
        headline: target.headline,
      };
      // Insert a short hope beat right after this chart if room allows
      if (slides.length < MAX_SLIDES) {
        slides.splice(targetIdx + 1, 0, {
          id: `t-${Date.now().toString(36)}`,
          kind: "text",
          eyebrow: "A REASON FOR HOPE",
          headline: "Real people bent this curve — and the same tools are still accelerating.",
          tone: "hope",
          durationMs: DEFAULT_TEXT_SLIDE_MS,
        });
      }
    }
    const updated = asVisitorDeck(currentDeck, slides);
    return {
      status: 200,
      body: {
        replyText: `Made slide ${targetIdx + 1} more hopeful while keeping all chart data untouched.`,
        patchSummary: `Updated slide ${targetIdx + 1} tone`,
        deck: updated,
        activeSlideIndex: targetIdx,
      },
    };
  }

  // 10. Direct rewrite of active/target slide ("rewrite slide 2: ...", "change text to ...")
  const rewriteMatch = prompt.match(
    /\b(?:rewrite|change|set|update|edit)\s+(?:slide\s+\d+|this\s+slide|headline|text)(?:\s+(?:to|as))?\s*[:\-]?\s*(.+)$/i
  );
  if (rewriteMatch) {
    const nextText = rewriteMatch[1].trim().replace(/^["“”]+|["“”]+$/g, "").slice(0, 140);
    if (nextText.length >= 4) {
      slides[targetIdx] = { ...slides[targetIdx], headline: nextText };
      const updated = asVisitorDeck(currentDeck, slides);
      return {
        status: 200,
        body: {
          replyText: `Updated slide ${targetIdx + 1} to **“${nextText}”**.`,
          patchSummary: `Updated slide ${targetIdx + 1}`,
          deck: updated,
          activeSlideIndex: targetIdx,
        },
      };
    }
  }

  // 11. Fallback: treat a thoughtful statement as a new headline for the current text slide, or suggest clear actions
  if (slides[targetIdx].kind === "text" && prompt.split(/\s+/).length >= 3 && !prompt.endsWith("?")) {
    const polished = prompt.replace(/^["“”]+|["“”]+$/g, "").slice(0, 140);
    slides[targetIdx] = { ...slides[targetIdx], headline: polished };
    const updated = asVisitorDeck(currentDeck, slides);
    return {
      status: 200,
      body: {
        replyText: `Updated slide ${targetIdx + 1} to **“${polished}”**.`,
        patchSummary: `Updated slide ${targetIdx + 1}`,
        deck: updated,
        activeSlideIndex: targetIdx,
      },
    };
  }

  return {
    status: 200,
    body: {
      replyText: `Try telling me which slide to change — for example: *"Add a hope slide after slide 1"*, *"Add literacy chart"*, *"Swap slide 3 for extreme poverty"*, *"Shorten slide 2"*, or *"Build a new story about global health"*.`,
      suggestedPrompts: [
        "Add a hope slide",
        "Add literacy chart",
        "Shorten this slide",
      ],
    },
  };
}
