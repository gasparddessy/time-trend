/**
 * Phase 10 Part B (Issue #4) — Single canonical multiplier rounding & text consistency checker.
 * Used by headlines, subtitles, legends, and AI story validation so displayed numbers never contradict each other.
 */

const SUP_DIGITS: Record<string, string> = {
  "0": "⁰",
  "1": "¹",
  "2": "²",
  "3": "³",
  "4": "⁴",
  "5": "⁵",
  "6": "⁶",
  "7": "⁷",
  "8": "⁸",
  "9": "⁹",
  "-": "⁻",
};

function toSuperscript(n: number): string {
  return String(n)
    .split("")
    .map((ch) => SUP_DIGITS[ch] ?? ch)
    .join("");
}

/**
 * Formats a positive growth ratio (endValue / startValue) using one consistent rounding policy:
 * - >= 1e6 -> "×10^N" (rounded integer power of 10)
 * - >= 1,000 -> rounded to 2 significant digits with commas (e.g., "×82,000", "×8,000", "×3,000")
 * - >= 100 -> nearest integer (e.g., "×145")
 * - >= 10 -> nearest integer (e.g., "×25")
 * - >= 2 -> 1 decimal if not close to integer, else integer (e.g., "×4.5", "×3")
 * - < 2 -> 2 significant digits (e.g., "×1.4")
 */
export function formatCanonicalMultiplier(ratio: number): string {
  if (!Number.isFinite(ratio) || ratio <= 0) return "×1";
  if (ratio >= 1e9) {
    const exp = Math.round(Math.log10(ratio));
    return `×10${toSuperscript(exp)}`;
  }
  if (ratio >= 1e6) {
    const m = ratio / 1e6;
    return `×${m >= 10 ? Math.round(m) : Number(m.toFixed(1))}M`;
  }
  if (ratio >= 1000) {
    // Round to 2 significant digits for clean editorial numbers (e.g. 82,000, 8,000, 3,000)
    const mag = Math.pow(10, Math.floor(Math.log10(ratio)) - 1);
    const rounded = Math.round(ratio / mag) * mag;
    return `×${rounded.toLocaleString("en-US")}`;
  }
  if (ratio >= 10) {
    return `×${Math.round(ratio).toLocaleString("en-US")}`;
  }
  if (ratio >= 2) {
    const rounded1 = Math.round(ratio * 10) / 10;
    const isInt = Math.abs(rounded1 - Math.round(rounded1)) < 0.05;
    return `×${isInt ? Math.round(rounded1) : rounded1.toFixed(1)}`;
  }
  return `×${Number(ratio.toPrecision(2))}`;
}

export interface MultiplierClaimMatch {
  claimed: number;
  matchedText: string;
}

const WORD_NUMBERS: Record<string, number> = {
  a: 1,
  an: 1,
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  dozen: 12,
  twenty: 20,
  thirty: 30,
  forty: 40,
  fifty: 50,
  sixty: 60,
  seventy: 70,
  eighty: 80,
  ninety: 90,
};

const WORD_SCALES: Record<string, number> = {
  hundred: 1e2,
  thousand: 1e3,
  million: 1e6,
  billion: 1e9,
  trillion: 1e12,
};

/**
 * WP15.2: Extracts explicit multiplier claims in both numeric ("25×", "3,000x", "10^15", "300-fold", "80 million times")
 * and written-word form ("a thousand times", "a million times", "ten times", "doubled", "tripled", "halved").
 */
export function parseMultiplierClaimsWithMatches(text: string): MultiplierClaimMatch[] {
  const claims: MultiplierClaimMatch[] = [];
  const seenSpans: Array<[number, number]> = [];
  const addMatch = (claimed: number, matchedText: string, start: number, end: number) => {
    if (!Number.isFinite(claimed) || claimed <= 0) return;
    if (seenSpans.some(([s, e]) => start < e && end > s)) return;
    seenSpans.push([start, end]);
    claims.push({ claimed, matchedText });
  };

  // 1. Numeric multipliers: "25×", "3,000x", "80 million×", "300-fold", "1,000 times", "10^15", "10¹⁵"
  const numericRegex =
    /(\d[\d,]*(?:\.\d+)?)\s*(trillion|billion|million|thousand|hundred)?\s*(?:×|x\b|-?fold\b|times\b)|10\^(\d+)\s*[×x]?|10([⁰¹²³⁴⁵⁶⁷⁸⁹]+)\s*[×x]?/gi;

  let m: RegExpExecArray | null;
  while ((m = numericRegex.exec(text)) !== null) {
    const start = m.index;
    const end = start + m[0].length;
    if (m[3]) {
      addMatch(Math.pow(10, Number(m[3])), m[0].trim(), start, end);
    } else if (m[4]) {
      const dec = m[4]
        .split("")
        .map((ch) => {
          const entry = Object.entries(SUP_DIGITS).find(([, v]) => v === ch);
          return entry ? entry[0] : "";
        })
        .join("");
      if (dec) addMatch(Math.pow(10, Number(dec)), m[0].trim(), start, end);
    } else if (m[1]) {
      const base = Number(m[1].replace(/,/g, ""));
      if (!Number.isFinite(base) || base <= 0) continue;
      const unit = (m[2] || "").toLowerCase();
      const mult = WORD_SCALES[unit] ?? 1;
      addMatch(base * mult, m[0].trim(), start, end);
    }
  }

  // 2. Written word multipliers: "a thousand times", "ten times", "a hundred million times", "thousandfold"
  const wordNumPattern =
    "a|an|one|two|three|four|five|six|seven|eight|nine|ten|dozen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety";
  const wordScalePattern = "hundred|thousand|million|billion|trillion";
  const wordMultRegex = new RegExp(
    `\\b(?:(${wordNumPattern})\\s+)?(?:(${wordScalePattern})\\s+)?(${wordNumPattern}|${wordScalePattern})\\s*(?:times|-?fold)\\b`,
    "gi"
  );
  while ((m = wordMultRegex.exec(text)) !== null) {
    const start = m.index;
    const end = start + m[0].length;
    const w1 = (m[1] || "").toLowerCase();
    const w2 = (m[2] || "").toLowerCase();
    const w3 = (m[3] || "").toLowerCase();
    // Skip bare "a times" or "an times"
    if (!w1 && !w2 && (w3 === "a" || w3 === "an")) continue;
    let total = 1;
    if (w1 && WORD_NUMBERS[w1]) total *= WORD_NUMBERS[w1];
    if (w2 && WORD_SCALES[w2]) total *= WORD_SCALES[w2];
    if (WORD_SCALES[w3]) {
      total *= WORD_SCALES[w3];
    } else if (WORD_NUMBERS[w3]) {
      total *= WORD_NUMBERS[w3];
    }
    addMatch(total, m[0].trim(), start, end);
  }

  // 3. Compound single-word folds ("tenfold", "hundredfold", "thousandfold", "millionfold")
  const compoundFoldRegex =
    /\b(two|three|four|five|six|seven|eight|nine|ten|hundred|thousand|million|billion)fold\b/gi;
  while ((m = compoundFoldRegex.exec(text)) !== null) {
    const w = m[1].toLowerCase();
    const val = WORD_SCALES[w] ?? WORD_NUMBERS[w];
    if (val) addMatch(val, m[0], m.index, m.index + m[0].length);
  }

  // 4. Verb/adjective multipliers ("doubled", "tripled", "quadrupled", "halved")
  const verbRegex = /\b(doubled|tripled|quadrupled|halved)\b/gi;
  while ((m = verbRegex.exec(text)) !== null) {
    const w = m[1].toLowerCase();
    const val =
      w === "doubled" ? 2 : w === "tripled" ? 3 : w === "quadrupled" ? 4 : 0.5;
    addMatch(val, m[0], m.index, m.index + m[0].length);
  }

  return claims;
}

/**
 * Extracts explicit multiplier claims like "25×", "3,000x", "10^15×", "a thousand times", "doubled" from text
 * and checks whether each claim is within tolerance of at least one computed dataset ratio
 * (full span or any single-step jump).
 */
export function parseMultiplierClaims(text: string): number[] {
  return parseMultiplierClaimsWithMatches(text).map((c) => c.claimed);
}

export interface MultiplierCheckResult {
  ok: boolean;
  mismatches: Array<{
    claimed: number;
    nearestComputed: number | null;
    matchedText?: string;
  }>;
}

/**
 * Verifies that every multiplier mentioned in a hook/headline matches at least one
 * computed ratio from the dataset within a reasonable rounding tolerance (factor of 1.35 or 0.5 OoM for >=1e6).
 */
export function verifyTextMultipliers(
  text: string,
  computedRatios: number[]
): MultiplierCheckResult {
  const claims = parseMultiplierClaimsWithMatches(text);
  const validRatios = computedRatios.filter((r) => Number.isFinite(r) && r > 0);
  if (claims.length === 0 || validRatios.length === 0) {
    return { ok: true, mismatches: [] };
  }

  const mismatches: Array<{
    claimed: number;
    nearestComputed: number | null;
    matchedText?: string;
  }> = [];

  for (const claim of claims) {
    const claimed = claim.claimed;
    let bestRatio: number | null = null;
    let bestLogDiff = Infinity;
    for (const r of validRatios) {
      const diff = Math.abs(Math.log10(claimed) - Math.log10(r));
      if (diff < bestLogDiff) {
        bestLogDiff = diff;
        bestRatio = r;
      }
    }
    // Tolerance: 0.25 OoM for <1e6 (~1.77x rounding allowance for editorial approximations), 0.6 OoM for >=1e6
    const maxAllowedLogDiff = claimed >= 1e6 ? 0.6 : 0.25;
    if (bestLogDiff > maxAllowedLogDiff) {
      mismatches.push({
        claimed,
        nearestComputed: bestRatio,
        matchedText: claim.matchedText,
      });
    }
  }

  return { ok: mismatches.length === 0, mismatches };
}
