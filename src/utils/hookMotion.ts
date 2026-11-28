export interface HookWordToken {
  text: string;
  index: number;
  isUnderlinePhrase: boolean;
  /** Numeric multiplier parsed from this word if it is the primary count-up number */
  countUpTarget?: {
    value: number;
    prefix: string;
    suffix: string;
    hasCommas: boolean;
  };
}

export interface HookMotionFrame {
  words: Array<{
    text: string;
    opacity: number;
    translateY: number;
    isUnderlinePhrase: boolean;
  }>;
  /** 0..1 progress of the thin accent underline under the key phrase */
  underlineProgress: number;
  done: boolean;
}

const KEY_PHRASE_PATTERNS: readonly RegExp[] = [
  /in one summer\.?$/i,
  /in one century\.?$/i,
  /in one lifetime\.?$/i,
  /in five months\.?$/i,
  /80 million[×x] more light\.?$/i,
  /last 0\.01% of history\.?$/i,
  /4 farm animals/i,
  /25 billion km away\.?$/i,
  /8,000[×x] faster\.?$/i,
];

function parseMultiplierWord(word: string): HookWordToken["countUpTarget"] | undefined {
  const match = word.match(/^([^0-9]*)(\d[\d,]*(?:\.\d+)?)([×x%kKmMbB].*|[×x])$/);
  if (!match) return undefined;
  const rawNum = match[2];
  const value = Number(rawNum.replace(/,/g, ""));
  if (!Number.isFinite(value) || value < 2) return undefined;
  return {
    value,
    prefix: match[1] ?? "",
    suffix: match[3] ?? "",
    hasCommas: rawNum.includes(",") || value >= 1000,
  };
}

export function parseHookMotionTokens(hook: string): HookWordToken[] {
  const clean = hook.trim();
  if (!clean) return [];

  // Identify key phrase character range for accent underline
  let underlineStart = -1;
  let underlineEnd = -1;
  for (const pat of KEY_PHRASE_PATTERNS) {
    const m = clean.match(pat);
    if (m && typeof m.index === "number") {
      underlineStart = m.index;
      underlineEnd = m.index + m[0].length;
      break;
    }
  }

  const rawWords = clean.split(/\s+/);
  const tokens: HookWordToken[] = [];
  let cursor = 0;

  // Find the largest multiplier in the hook so only the headline jump counts up
  let bestMultIdx = -1;
  let bestMultVal = -1;
  rawWords.forEach((w, idx) => {
    const parsed = parseMultiplierWord(w);
    if (parsed && parsed.value > bestMultVal) {
      bestMultVal = parsed.value;
      bestMultIdx = idx;
    }
  });

  // Fallback underline to the last 3 words if no explicit pattern matched
  const fallbackStartIdx = Math.max(0, rawWords.length - 3);

  rawWords.forEach((word, idx) => {
    const start = clean.indexOf(word, cursor);
    const end = start + word.length;
    cursor = end;
    const isUnderlinePhrase =
      underlineStart >= 0
        ? start < underlineEnd && end > underlineStart
        : idx >= fallbackStartIdx;

    tokens.push({
      text: word,
      index: idx,
      isUnderlinePhrase,
      countUpTarget: idx === bestMultIdx ? parseMultiplierWord(word) : undefined,
    });
  });

  return tokens;
}

export const HOOK_WORD_STAGGER_MS = 40;
export const HOOK_WORD_FADE_MS = 220;
export const HOOK_MOTION_MAX_MS = 2400;

/**
 * Computes calm, non-looping text-in-motion state at `elapsedMs` (finishes within 2.4s).
 * Returns final static state immediately when `reducedMotion` is true.
 */
export function computeHookMotionFrame(
  hook: string,
  elapsedMs: number,
  reducedMotion: boolean
): HookMotionFrame {
  const tokens = parseHookMotionTokens(hook);
  if (reducedMotion || elapsedMs >= HOOK_MOTION_MAX_MS) {
    return {
      words: tokens.map((t) => ({
        text: t.text,
        opacity: 1,
        translateY: 0,
        isUnderlinePhrase: t.isUnderlinePhrase,
      })),
      underlineProgress: 1,
      done: true,
    };
  }

  const t = Math.max(0, elapsedMs);
  const words = tokens.map((tok) => {
    const startMs = tok.index * HOOK_WORD_STAGGER_MS;
    const rawFrac = Math.max(0, Math.min(1, (t - startMs) / HOOK_WORD_FADE_MS));
    // Smooth ease-out
    const eased = 1 - Math.pow(1 - rawFrac, 3);

    let displayText = tok.text;
    if (tok.countUpTarget && t < 1750) {
      const countFrac = Math.max(
        0,
        Math.min(1, (t - Math.max(120, startMs)) / 1100)
      );
      const countEased = 1 - Math.pow(1 - countFrac, 3);
      const curVal = Math.max(
        1,
        tok.countUpTarget.value >= 10
          ? Math.round(1 + (tok.countUpTarget.value - 1) * countEased)
          : Number((1 + (tok.countUpTarget.value - 1) * countEased).toFixed(1))
      );
      const formatted = tok.countUpTarget.hasCommas
        ? curVal.toLocaleString("en-US")
        : String(curVal);
      displayText = `${tok.countUpTarget.prefix}${formatted}${tok.countUpTarget.suffix}`;
    }

    return {
      text: displayText,
      opacity: eased,
      translateY: Number(((1 - eased) * 4).toFixed(2)),
      isUnderlinePhrase: tok.isUnderlinePhrase,
    };
  });

  // Thin accent underline draws between 1100ms and 1900ms (synced to curve jump)
  const underlineRaw = Math.max(0, Math.min(1, (t - 1100) / 800));
  const underlineProgress = 1 - Math.pow(1 - underlineRaw, 3);

  return {
    words,
    underlineProgress,
    done: t >= HOOK_MOTION_MAX_MS,
  };
}
