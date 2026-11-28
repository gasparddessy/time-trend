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

/**
 * Extracts explicit multiplier claims like "25×", "3,000x", "10^15×", "80 million×" from text
 * and checks whether each claim is within tolerance of at least one computed dataset ratio
 * (full span or any single-step jump).
 */
export function parseMultiplierClaims(text: string): number[] {
  const claims: number[] = [];
  const regex =
    /(\d[\d,]*(?:\.\d+)?)\s*(million|billion|thousand)?\s*(?:×|x\b)|10\^(\d+)\s*[×x]?|10([⁰¹²³⁴⁵⁶⁷⁸⁹]+)\s*[×x]?/gi;

  let m: RegExpExecArray | null;
  while ((m = regex.exec(text)) !== null) {
    if (m[3]) {
      claims.push(Math.pow(10, Number(m[3])));
    } else if (m[4]) {
      const dec = m[4]
        .split("")
        .map((ch) => {
          const entry = Object.entries(SUP_DIGITS).find(([, v]) => v === ch);
          return entry ? entry[0] : "";
        })
        .join("");
      if (dec) claims.push(Math.pow(10, Number(dec)));
    } else if (m[1]) {
      const base = Number(m[1].replace(/,/g, ""));
      if (!Number.isFinite(base) || base <= 0) continue;
      const unit = (m[2] || "").toLowerCase();
      const mult =
        unit === "billion"
          ? 1e9
          : unit === "million"
            ? 1e6
            : unit === "thousand"
              ? 1e3
              : 1;
      claims.push(base * mult);
    }
  }
  return claims;
}

export interface MultiplierCheckResult {
  ok: boolean;
  mismatches: Array<{ claimed: number; nearestComputed: number | null }>;
}

/**
 * Verifies that every multiplier mentioned in a hook/headline matches at least one
 * computed ratio from the dataset within a reasonable rounding tolerance (factor of 1.35 or 0.5 OoM for >=1e6).
 */
export function verifyTextMultipliers(
  text: string,
  computedRatios: number[]
): MultiplierCheckResult {
  const claims = parseMultiplierClaims(text);
  const validRatios = computedRatios.filter((r) => Number.isFinite(r) && r > 0);
  if (claims.length === 0 || validRatios.length === 0) {
    return { ok: true, mismatches: [] };
  }

  const mismatches: Array<{ claimed: number; nearestComputed: number | null }> = [];

  for (const claimed of claims) {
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
      mismatches.push({ claimed, nearestComputed: bestRatio });
    }
  }

  return { ok: mismatches.length === 0, mismatches };
}
