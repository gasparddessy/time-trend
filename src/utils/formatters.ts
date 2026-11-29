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
  if (abs < 1e6) return `${(val / 1e3).toFixed(abs < 1e4 ? 2 : 1)}k${u}`;
  if (abs < 1e9) return `${(val / 1e6).toFixed(abs < 1e7 ? 2 : 1)}M${u}`;
  if (abs < 1e12) return `${(val / 1e9).toFixed(abs < 1e10 ? 2 : 1)}B${u}`;
  if (abs < 1e15) return `${(val / 1e12).toFixed(1)}T${u}`;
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
  if (abs < 1e6) return `${(val / 1e3).toFixed(abs < 1e4 ? 1 : 0)}k${u}`;
  if (abs < 1e9) return `${(val / 1e6).toFixed(abs < 1e7 ? 1 : 0)}M${u}`;
  if (abs < 1e12) return `${(val / 1e9).toFixed(1)}B${u}`;
  if (abs < 1e15) return `${(val / 1e12).toFixed(1)}T${u}`;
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
      ? `${Math.round(k)}k`
      : `${Number(k.toFixed(1))}k`;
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
  const exp = Math.round(Math.log10(abs));
  return wrap(`10${toSup(exp)}`);
}

export function formatTickPower(exp: number, shortUnit?: string): string {
  const r = Math.round(exp);
  const lowerUnit = (shortUnit || "").toLowerCase();
  if (lowerUnit === "people" || lowerUnit === "animals") {
    const countMap: Record<number, string> = {
      3: "1k",
      4: "10k",
      5: "100k",
      6: "1M",
      7: "10M",
      8: "100M",
      9: "1B",
      10: "10B",
      11: "100B",
      12: "1T",
    };
    return countMap[r] ?? `10${toSup(r)}`;
  }
  if (r === -1 || r === -2) {
    return formatTickNumber(Math.pow(10, r), shortUnit);
  }
  if (r >= 0 && r <= 3) {
    const base = Math.pow(10, r);
    if (shortUnit === "%") return `${base}%`;
    if (shortUnit === "$") return `$${base.toLocaleString("en-US")}`;
    return shortUnit && shortUnit.length <= 4 ? `${base} ${shortUnit}` : `${base}`;
  }
  if (shortUnit === "$" && (r === 4 || r === 5 || r === 6 || r === 7 || r === 8)) {
    return formatTickNumber(Math.pow(10, r), shortUnit);
  }
  const suffix = shortUnit && shortUnit.length <= 4 ? ` ${shortUnit}` : "";
  return `10${toSup(r)}${suffix}`;
}

export function formatYbpFallback(ybp: number | string): string {
  const n = Number(ybp);
  if (n <= 1) return "Present";
  if (n >= 1e6) return `${(n / 1e6).toFixed(1)}M ya`;
  if (n >= 1e3) return `${Math.round(n / 1e3)}k ya`;
  return `${Math.round(n)} ya`;
}
