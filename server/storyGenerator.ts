import type { ComputedStoryFacts } from "../src/utils/autoFit";

export interface GeneratedStoryCopy {
  hook: string;
  headline: string;
  title: string;
  suggestedMode: "multi" | "relative" | "normalized";
  source: "ai" | "template";
}

const BANNED_WORDS = /\b(clickbait|shocking|unbelievable|mind-blow(?:n|ing)|insane|you won't believe)\b/i;

function extractNumbers(text: string): number[] {
  const matches = text.match(/\d+(?:[.,]\d+)?/g) ?? [];
  return matches
    .map((m) => Number(m.replace(/,/g, "")))
    .filter((n) => Number.isFinite(n));
}

/**
 * Guardrail: verifies every numeric claim in the AI story traces back to the supplied facts
 * (or safe structural/rounding constants like 1, 2, 10, 100, or rounded OoM values).
 */
export function validateGeneratedStoryCopy(
  copy: { hook: string; headline: string },
  facts: ComputedStoryFacts
): boolean {
  const combined = `${copy.hook} ${copy.headline}`;
  if (!copy.hook.trim() || !copy.headline.trim()) return false;
  if (copy.hook.length > 105 || copy.headline.length > 130) return false;
  if (BANNED_WORDS.test(combined)) return false;

  const allowedNumbers = new Set<number>([0, 1, 2, 3, 4, 5, 10, 100, 1000, 0.01, 99.9, 99.99]);
  const addNum = (n: number) => {
    if (!Number.isFinite(n)) return;
    const abs = Math.abs(n);
    allowedNumbers.add(abs);
    allowedNumbers.add(Math.round(abs));
    allowedNumbers.add(Math.floor(abs));
    allowedNumbers.add(Math.ceil(abs));
    allowedNumbers.add(Number(abs.toFixed(1)));
    // Allow human-scaled forms (e.g. 8.2 from 8.2e9, 36 from 36e9, 80 from 80e6)
    for (const div of [1e3, 1e6, 1e9, 1e12, 1e15]) {
      const scaled = abs / div;
      if (scaled >= 1 && scaled < 1000) {
        allowedNumbers.add(Math.round(scaled));
        allowedNumbers.add(Number(scaled.toFixed(1)));
      }
    }
  };

  for (const n of extractNumbers(facts.timeWindowLabel)) addNum(n);
  for (const t of facts.trends) {
    addNum(t.oomGain);
    addNum(t.multiplier);
    addNum(t.startValue);
    addNum(t.endValue);
    for (const n of extractNumbers(t.startLabel)) addNum(n);
    for (const n of extractNumbers(t.endLabel)) addNum(n);
    if (t.biggestJump) {
      addNum(t.biggestJump.oomJump);
      addNum(t.biggestJump.multiplier);
      for (const n of extractNumbers(t.biggestJump.fromLabel)) addNum(n);
      for (const n of extractNumbers(t.biggestJump.toLabel)) addNum(n);
    }
  }

  // Also allow OoM difference between top 2 trends
  if (facts.trends.length >= 2) {
    const diff = Math.abs(facts.trends[0].oomGain - facts.trends[1].oomGain);
    addNum(diff);
  }

  const used = extractNumbers(combined);
  for (const u of used) {
    let matched = false;
    for (const a of allowedNumbers) {
      if (Math.abs(u - a) <= Math.max(0.25, a * 0.06)) {
        matched = true;
        break;
      }
    }
    if (!matched) return false;
  }

  return true;
}

export function buildDeterministicFallbackStory(
  facts: ComputedStoryFacts
): GeneratedStoryCopy {
  const sorted = [...facts.trends].sort((a, b) => b.oomGain - a.oomGain);
  if (sorted.length === 0) {
    return {
      hook: "2 million years of human history on one fair log scale.",
      headline: "Compare exponential trends without flattening earlier eras.",
      title: "Humanity Curve",
      suggestedMode: "multi",
      source: "template",
    };
  }
  const top = sorted[0];
  const roundedTop =
    Math.abs(top.oomGain) >= 10
      ? Math.round(top.oomGain)
      : Number(top.oomGain.toFixed(1));

  if (sorted.length === 1) {
    return {
      hook: `${top.name} grew ${roundedTop} orders of magnitude since ${top.startLabel}.`,
      headline: top.biggestJump
        ? `Biggest leap: ${top.biggestJump.milestone} (${top.biggestJump.toLabel}).`
        : `Tracked from ${top.startLabel} to ${top.endLabel} on a fair log scale.`,
      title: top.name,
      suggestedMode: "multi",
      source: "template",
    };
  }

  const second = sorted[1];
  const roundedSecond =
    Math.abs(second.oomGain) >= 10
      ? Math.round(second.oomGain)
      : Number(second.oomGain.toFixed(1));

  return {
    hook: `${top.name} grew ${roundedTop} orders of magnitude; ${second.name} grew ${roundedSecond}.`,
    headline: top.biggestJump
      ? `The sharpest inflection hit at ${top.biggestJump.milestone} (${top.biggestJump.toLabel}).`
      : `Comparing ${top.name} and ${second.name} across ${facts.timeWindowLabel}.`,
    title: `${top.name} vs. ${second.name}`,
    suggestedMode:
      Math.abs(top.oomGain) / Math.max(1, Math.abs(second.oomGain)) > 3
        ? "relative"
        : "multi",
    source: "template",
  };
}

export async function generateAiStoryCopy(params: {
  facts: ComputedStoryFacts;
  apiKey: string;
  model?: string;
}): Promise<GeneratedStoryCopy> {
  const { facts, apiKey, model = "gemini-2.5-flash-lite" } = params;
  const fallback = buildDeterministicFallbackStory(facts);

  if (!apiKey.trim() || facts.trends.length === 0) {
    return fallback;
  }

  const prompt = `You write crisp, factual, shareable data-story headlines for Humanity Curve (a fair log-scale comparator of deep human history).
Rules:
1. Return ONLY valid JSON with keys: "hook", "headline", "title", "suggestedMode".
2. "hook": <= 88 characters. Formula: contrast + exact number from FACTS + time. Crisp, editorial, zero clickbait adjectives.
3. "headline": <= 105 characters. States the factual evidence behind the hook using ONLY numbers present in FACTS.
4. "title": 2-4 words.
5. "suggestedMode": one of "multi", "relative", or "normalized".
6. NEVER invent or estimate any number not explicitly present in FACTS.

FACTS:
${JSON.stringify(facts)}`;

  const callOnce = async (targetModel: string): Promise<GeneratedStoryCopy | null> => {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(targetModel)}:generateContent?key=${encodeURIComponent(apiKey)}`;
    const res = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [{ role: "user", parts: [{ text: prompt }] }],
        generationConfig: {
          temperature: 0.45,
          maxOutputTokens: 250,
          responseMimeType: "application/json",
        },
      }),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const rawText = data.candidates?.[0]?.content?.parts?.[0]?.text || "";
    const parsed = JSON.parse(rawText) as Partial<GeneratedStoryCopy>;
    if (
      typeof parsed.hook !== "string" ||
      typeof parsed.headline !== "string"
    ) {
      return null;
    }
    const mode =
      parsed.suggestedMode === "relative" || parsed.suggestedMode === "normalized"
        ? parsed.suggestedMode
        : "multi";
    const candidate: GeneratedStoryCopy = {
      hook: parsed.hook.trim().slice(0, 95),
      headline: parsed.headline.trim().slice(0, 120),
      title:
        typeof parsed.title === "string" && parsed.title.trim()
          ? parsed.title.trim().slice(0, 48)
          : fallback.title,
      suggestedMode: mode,
      source: "ai",
    };
    return validateGeneratedStoryCopy(candidate, facts) ? candidate : null;
  };

  try {
    const first = await callOnce(model);
    if (first) return first;
    const retry = await callOnce(
      model === "gemini-2.5-flash-lite" ? "gemini-2.5-flash" : model
    );
    if (retry) return retry;
  } catch {
    // Fall back deterministically
  }

  return fallback;
}
