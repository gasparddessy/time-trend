const SUPERSCRIPTS: Record<string, string> = {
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

export function toSup(num: number | string): string {
  return String(num)
    .split("")
    .map((c) => SUPERSCRIPTS[c] ?? c)
    .join("");
}

export function formatValueHuman(val: number, shortUnit?: string): string {
  const u = shortUnit ? ` ${shortUnit}` : "";
  if (val === 0) return `0${u}`;
  const abs = Math.abs(val);
  if (abs < 0.01) return `${val.toExponential(1)}${u}`;
  if (abs < 1000) {
    const str = abs < 10 ? Number(val.toFixed(2)) : Math.round(val);
    return `${str}${u}`;
  }
  if (abs < 1e6) return `${(val / 1e3).toFixed(abs < 1e4 ? 2 : 1)}K${u}`;
  if (abs < 1e9) return `${(val / 1e6).toFixed(abs < 1e7 ? 2 : 1)}M${u}`;
  if (abs < 1e12) return `${(val / 1e9).toFixed(abs < 1e10 ? 2 : 1)}B${u}`;
  if (abs < 1e15) return `${(val / 1e12).toFixed(1)}T${u}`;
  // Phase 17 Part F: Replace powers of ten up to 10^18 with short words ("1,000T", "100,000T"); keep 10^n only above 10^18
  if (abs <= 1e18) {
    const tVal = Math.round(val / 1e12);
    return `${tVal.toLocaleString("en-US")}T${u}`;
  }
  const exp = Math.floor(Math.log10(abs));
  const mant = val / Math.pow(10, exp);
  return `${mant.toFixed(1)}×10${toSup(exp)}${u}`;
}

/**
 * Compact endpoint badge formatting for narrow mobile viewports (keeps short units visible).
 */
export function formatCompactEndpoint(val: number, shortUnit?: string): string {
  const unitAlias =
    shortUnit === "people"
      ? "ppl"
      : shortUnit === "animals"
        ? "anm"
        : shortUnit && shortUnit.length <= 4
          ? shortUnit
          : "";
  const u = unitAlias ? ` ${unitAlias}` : "";
  if (val === 0) return `0${u}`;
  const abs = Math.abs(val);
  if (abs < 0.01) return `${val.toExponential(0)}${u}`;
  if (abs < 1000) {
    const str = abs < 10 ? Number(val.toFixed(1)) : Math.round(val);
    return `${str}${u}`;
  }
  if (abs < 1e6) return `${(val / 1e3).toFixed(abs < 1e4 ? 1 : 0)}K${u}`;
  if (abs < 1e9) return `${(val / 1e6).toFixed(abs < 1e7 ? 1 : 0)}M${u}`;
  if (abs < 1e12) return `${(val / 1e9).toFixed(1)}B${u}`;
  if (abs < 1e15) return `${(val / 1e12).toFixed(1)}T${u}`;
  if (abs <= 1e18) {
    const tVal = Math.round(val / 1e12);
    return `${tVal.toLocaleString("en-US")}T${u}`;
  }
  const exp = Math.floor(Math.log10(abs));
  const mant = val / Math.pow(10, exp);
  return `${mant.toFixed(1)}×10${toSup(exp)}${u}`;
}

export function formatValueSci(val: number, unit?: string): string {
  const exp = Math.floor(Math.log10(Math.abs(val)));
  if (exp >= -1 && exp <= 4) {
    return `${Number(val.toPrecision(4)).toLocaleString()} ${unit || ""}`.trim();
  }
  const mant = val / Math.pow(10, exp);
  return `${mant.toFixed(2)} × 10^${exp} ${unit || ""}`.trim();
}

export function isPercentageUnit(shortUnit?: string, unit?: string): boolean {
  const s = `${shortUnit || ""} ${unit || ""}`.toLowerCase();
  return s.includes("%") || /\bpercent\b/.test(s);
}

/**
 * Formats any plain numeric Y-axis tick (linear ticks or 1-2-5 log intermediate ticks)
 * cleanly without awkward scientific notation like `10⁻¹ %`.
 */
export function formatTickNumber(val: number, shortUnit?: string): string {
  const u = shortUnit?.trim() || "";
  const isPct = u === "%";
  const isDollar = u === "$";
  const suffix = u && u.length <= 4 && !isPct && !isDollar ? ` ${u}` : "";

  const wrap = (numStr: string) => {
    if (isPct) return `${numStr}%`;
    if (isDollar) return `$${numStr}`;
    return `${numStr}${suffix}`;
  };

  if (val === 0) return wrap("0");
  const abs = Math.abs(val);
  if (abs < 0.01) {
    const exp = Math.round(Math.log10(abs));
    return wrap(`10${toSup(exp)}`);
  }
  if (abs < 1) {
    return wrap(Number(val.toFixed(2)).toString());
  }
  if (abs < 1000) {
    const clean = abs < 10 ? Number(val.toFixed(1)) : Math.round(val);
    return wrap(clean.toString());
  }
  if (abs < 1e6) {
    const k = val / 1e3;
    const str = Number.isInteger(k) || Math.abs(k - Math.round(k)) < 0.05
      ? `${Math.round(k)}K`
      : `${Number(k.toFixed(1))}K`;
    return wrap(str);
  }
  if (abs < 1e9) {
    const m = val / 1e6;
    const str = Math.abs(m - Math.round(m)) < 0.05
      ? `${Math.round(m)}M`
      : `${Number(m.toFixed(1))}M`;
    return wrap(str);
  }
  if (abs < 1e12) {
    const b = val / 1e9;
    const str = Math.abs(b - Math.round(b)) < 0.05
      ? `${Math.round(b)}B`
      : `${Number(b.toFixed(1))}B`;
    return wrap(str);
  }
  if (abs <= 1e18) {
    const t = Math.round(val / 1e12);
    return wrap(`${t.toLocaleString("en-US")}T`);
  }
  const exp = Math.round(Math.log10(abs));
  return wrap(`10${toSup(exp)}`);
}

/**
 * Phase 17 Part F: Plain-word power-of-10 magnitude up to 10^18:
 * 0 -> "1", 1 -> "10", 2 -> "100", 3 -> "1,000", 4 -> "10K", 5 -> "100K",
 * 6 -> "1M", 9 -> "1B", 12 -> "1T", 15 -> "1,000T", 17 -> "100,000T".
 * Keeps a power of ten (`10¹⁹`+) ONLY strictly above 10^18.
 */
export function formatPlainPowerMagnitude(exp: number): string {
  const r = Math.round(exp);
  if (r < 0) {
    if (r === -1) return "0.1";
    if (r === -2) return "0.01";
    return `10${toSup(r)}`;
  }
  if (r === 0) return "1";
  if (r === 1) return "10";
  if (r === 2) return "100";
  if (r === 3) return "1,000";
  if (r === 4) return "10K";
  if (r === 5) return "100K";
  if (r === 6) return "1M";
  if (r === 7) return "10M";
  if (r === 8) return "100M";
  if (r === 9) return "1B";
  if (r === 10) return "10B";
  if (r === 11) return "100B";
  if (r === 12) return "1T";
  if (r === 13) return "10T";
  if (r === 14) return "100T";
  if (r === 15) return "1,000T";
  if (r === 16) return "10,000T";
  if (r === 17) return "100,000T";
  if (r === 18) return "1,000,000T";
  return `10${toSup(r)}`;
}

/**
 * Phase 17 Part F: Plain Y-axis tick for shared growth ("relative") mode:
 * "×1", "×10", "×1,000", "×1M", "×1B", "×1T", "×1,000T" (instead of "+3", "+6", "+9").
 */
export function formatRelativeMultiplierTick(oom: number): string {
  const r = Math.round(oom);
  if (r === 0) return "×1";
  if (r > 0) return `×${formatPlainPowerMagnitude(r)}`;
  return `÷${formatPlainPowerMagnitude(Math.abs(r))}`;
}

export function formatTickPower(exp: number, shortUnit?: string): string {
  const r = Math.round(exp);
  const mag = formatPlainPowerMagnitude(r);
  const u = (shortUnit || "").trim();
  const lowerUnit = u.toLowerCase();

  if (lowerUnit === "people" || lowerUnit === "animals") {
    return r === 3 ? "1K" : mag;
  }
  if (u === "%") return `${mag}%`;
  if (u === "$") return `$${mag}`;
  const suffix = u && u.length <= 4 ? ` ${u}` : "";
  return `${mag}${suffix}`;
}

export function formatYbpFallback(ybp: number | string): string {
  const n = Number(ybp);
  if (n <= 1) return "Present";
  if (n >= 1e6) return `${(n / 1e6).toFixed(1)}M ya`;
  if (n >= 1e3) return `${Math.round(n / 1e3)}k ya`;
  return `${Math.round(n)} ya`;
}
