import { getTimeWindow, yearsSinceYear } from "../data/builtinTrends";
import type {
  ChartLayout,
  GuessCardOverlay,
  RenderedPoint,
  ShareFormat,
  SharePlatform,
  Story,
  Trend,
} from "../types/trend";
import { APP_DISPLAY_DOMAIN } from "./urlState";
import { computeEraBands } from "./eraBands";
import {
  drawMilestoneGlyphCanvas,
  inferMilestoneGlyph,
} from "./milestoneGlyphs";
import {
  computeChartCallouts,
  computeEndpointBadges,
  computeXAxisTicks,
  computeYScales,
  lerp,
  xScale,
  xScaleLinear,
  yScaleLinear,
} from "./scales";

export interface FormatSpec {
  id: ShareFormat;
  label: string;
  shortLabel: string;
  width: number;
  height: number;
  maxRails: number;
  maxCallouts: number;
}

export const SHARE_FORMAT_SPECS: Record<ShareFormat, FormatSpec> = {
  portrait: {
    id: "portrait",
    label: "Portrait 4:5 (Feeds)",
    shortLabel: "4:5 Feed",
    width: 1080,
    height: 1350,
    maxRails: 2,
    maxCallouts: 4,
  },
  story: {
    id: "story",
    label: "Story 9:16 (Reels/TikTok)",
    shortLabel: "9:16 Story",
    width: 1080,
    height: 1920,
    maxRails: 2,
    maxCallouts: 4,
  },
  landscape: {
    id: "landscape",
    label: "Landscape 16:9 (X/Slides)",
    shortLabel: "16:9 Wide",
    width: 1200,
    height: 675,
    maxRails: 2,
    maxCallouts: 4,
  },
  square: {
    id: "square",
    label: "Square 1:1",
    shortLabel: "1:1 Square",
    width: 1080,
    height: 1080,
    maxRails: 2,
    maxCallouts: 4,
  },
  og: {
    id: "og",
    label: "Link Preview (1200×630)",
    shortLabel: "OG Preview",
    width: 1200,
    height: 630,
    maxRails: 2,
    maxCallouts: 3,
  },
};

const SUP_TO_ASCII: Record<string, string> = {
  "⁰": "0",
  "¹": "1",
  "²": "2",
  "³": "3",
  "⁴": "4",
  "⁵": "5",
  "⁶": "6",
  "⁷": "7",
  "⁸": "8",
  "⁹": "9",
  "⁻": "-",
};

function decodeSup(s: string): string {
  return s
    .split("")
    .map((c) => SUP_TO_ASCII[c] ?? c)
    .join("");
}

const ASCII_TO_SUP: Record<string, string> = {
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
  return String(Math.round(n))
    .split("")
    .map((c) => ASCII_TO_SUP[c] ?? c)
    .join("");
}

/**
 * Formats a plain-English growth multiplier without "OoM" jargon for share cards:
 * e.g. ×145, ×8,000, ×80M, ×10¹⁵.
 */
export function formatGrowthMultiplier(startValue: number, endValue: number): string {
  const safeStart = Math.max(1e-12, startValue);
  const safeEnd = Math.max(1e-12, endValue);
  const ratio = safeEnd / safeStart;
  if (!Number.isFinite(ratio) || ratio <= 0) return "×1";
  if (ratio < 1) {
    const inv = 1 / ratio;
    return `÷${inv >= 100 ? Math.round(inv).toLocaleString("en-US") : inv.toFixed(1).replace(/\.0$/, "")}`;
  }
  if (ratio < 10) return `×${ratio.toFixed(1).replace(/\.0$/, "")}`;
  if (ratio < 1_000) return `×${Math.round(ratio).toLocaleString("en-US")}`;
  if (ratio < 10_000) {
    const rounded = Math.round(ratio / 100) * 100;
    return `×${rounded.toLocaleString("en-US")}`;
  }
  if (ratio < 1_000_000) {
    const k = ratio / 1_000;
    return `×${k >= 100 ? Math.round(k) : Number(k.toFixed(1))}k`;
  }
  if (ratio < 1_000_000_000) {
    const m = ratio / 1_000_000;
    return `×${m >= 10 ? Math.round(m) : Number(m.toFixed(1))}M`;
  }
  const exp = Math.round(Math.log10(ratio));
  return `×10${toSuperscript(exp)}`;
}

/**
 * Finds the sharpest inflection calendar year across active curves within maxYbp
 * so the share card X-axis always marks the key historical moment (e.g. "1945", "1969").
 */
export function findKeyMomentTick(
  activeTrends: Trend[],
  maxYbp: number
): { label: string; ybp: number } | null {
  let bestJump = 0;
  let best: { label: string; ybp: number } | null = null;
  for (const trend of activeTrends) {
    const pts = trend.points.filter((pt) => pt.yearsBeforePresent <= maxYbp * 1.001);
    for (let i = 1; i < pts.length; i++) {
      const prev = pts[i - 1];
      const cur = pts[i];
      const jump = Math.abs(
        Math.log10(Math.max(1e-12, cur.value) / Math.max(1e-12, prev.value))
      );
      if (jump > bestJump) {
        const yearMatch = cur.timeLabel.match(/\b(1[5-9]\d{2}|20[0-2]\d)\b/);
        if (yearMatch) {
          bestJump = jump;
          best = { label: yearMatch[1], ybp: cur.yearsBeforePresent };
        }
      }
    }
  }
  return bestJump >= 0.4 ? best : null;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.lineTo(x + w - rr, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rr);
  ctx.lineTo(x + w, y + h - rr);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
  ctx.lineTo(x + rr, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rr);
  ctx.lineTo(x, y + rr);
  ctx.quadraticCurveTo(x, y, x + rr, y);
  ctx.closePath();
}

function wrapTextLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number
): string[] {
  const words = text.trim().split(/\s+/);
  const lines: string[] = [];
  let current = "";

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      current = word;
      if (lines.length === maxLines - 1) {
        // Put remaining words on the last line and break after loop
      }
    }
  }
  if (current) lines.push(current);

  if (lines.length <= maxLines) return lines;
  return lines.slice(0, maxLines);
}

/**
 * Draws a numeric label with crisp raised superscripts (e.g. "10¹⁷ J" -> 10 + raised 17 + J).
 */
function drawPowerText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  align: "left" | "right" | "center",
  fontSize: number,
  fontWeight: string,
  fontFamily: string
) {
  const parts = text.split(/(10[⁰¹²³⁴⁵⁶⁷⁸⁹⁻]+|10\^-?\d+)/g).filter(Boolean);
  const segments: Array<{ txt: string; sup: boolean }> = [];
  for (const part of parts) {
    if (part.startsWith("10^")) {
      segments.push({ txt: "10", sup: false });
      segments.push({ txt: part.slice(3), sup: true });
    } else if (
      part.startsWith("10") &&
      /[⁰¹²³⁴⁵⁶⁷⁸⁹⁻]+$/.test(part.slice(2))
    ) {
      segments.push({ txt: "10", sup: false });
      segments.push({ txt: decodeSup(part.slice(2)), sup: true });
    } else {
      segments.push({ txt: part, sup: false });
    }
  }

  const supSize = Math.round(fontSize * 0.7);
  let totalW = 0;
  for (const seg of segments) {
    ctx.font = `${fontWeight} ${seg.sup ? supSize : fontSize}px ${fontFamily}`;
    totalW += ctx.measureText(seg.txt).width;
  }

  let curX =
    align === "right" ? x - totalW : align === "center" ? x - totalW / 2 : x;

  ctx.textAlign = "left";
  for (const seg of segments) {
    const size = seg.sup ? supSize : fontSize;
    ctx.font = `${fontWeight} ${size}px ${fontFamily}`;
    ctx.fillText(seg.txt, curX, seg.sup ? y - fontSize * 0.34 : y);
    curX += ctx.measureText(seg.txt).width;
  }
}

function drawMarker(
  ctx: CanvasRenderingContext2D,
  shape: Trend["marker"],
  cx: number,
  cy: number,
  r: number,
  color: string,
  coreFill: string
) {
  ctx.save();
  ctx.fillStyle = coreFill;
  ctx.strokeStyle = color;
  ctx.lineWidth = Math.max(2.5, r * 0.48);

  if (shape === "diamond") {
    const d = r * 1.18;
    ctx.beginPath();
    ctx.moveTo(cx, cy - d);
    ctx.lineTo(cx + d, cy);
    ctx.lineTo(cx, cy + d);
    ctx.lineTo(cx - d, cy);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else if (shape === "triangle") {
    const h = r * 1.25;
    const w = r * 1.15;
    ctx.beginPath();
    ctx.moveTo(cx, cy - h);
    ctx.lineTo(cx + w, cy + h * 0.78);
    ctx.lineTo(cx - w, cy + h * 0.78);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else if (shape === "square") {
    const s = r * 1.7;
    drawRoundedRect(ctx, cx - s / 2, cy - s / 2, s, s, 2.5);
    ctx.fill();
    ctx.stroke();
  } else {
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();
}

export interface RenderStoryCardOptions {
  story: Story;
  trends: Trend[];
  format: ShareFormat;
  platform?: SharePlatform;
  morphT?: number; // 1 = log (default), 0 = linear (for Phase 6 reveal video!)
  overrideCaption?: string | null;
  /** Optional Phase 8 lifetime highlight band (e.g. 1990 -> Present) */
  lifetimeBirthYear?: number | null;
  /** Optional Phase 8 "Guess the curve" drawn prediction overlay */
  guessOverlay?: GuessCardOverlay | null;
  /** Optional Phase 9 Powers-of-time zoom dynamic maxYbp override */
  overrideMaxYbp?: number | null;
}

/**
 * Pure format-aware StoryCard canvas renderer.
 * Never screenshots the on-screen SVG: computes dedicated layout, typography,
 * and scale coordinates from `src/utils/scales.ts` for every aspect ratio.
 */
export function drawStoryCardOnCanvas(
  canvas: HTMLCanvasElement,
  opts: RenderStoryCardOptions
) {
  const {
    story,
    trends,
    format,
    platform = "x",
    morphT = 1,
    overrideCaption,
    lifetimeBirthYear = null,
    guessOverlay = null,
    overrideMaxYbp = null,
  } = opts;
  const spec = SHARE_FORMAT_SPECS[format];
  const W = spec.width;
  const H = spec.height;
  canvas.width = W;
  canvas.height = H;

  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas 2D context unavailable.");

  const isLight = story.theme === "light";
  const palette = isLight
    ? {
        outerTop: "#f1f5f9",
        outerBottom: "#e2e8f0",
        cardBg: "#ffffff",
        cardBorder: "#cbd5e1",
        textPrimary: "#0f172a",
        textSecondary: "#475569",
        textMuted: "#64748b",
        pillBg: "#f1f5f9",
        pillBorder: "#cbd5e1",
        calloutBg: "rgba(255,255,255,0.94)",
        markerCore: "#ffffff",
        accent: "#0284c7",
        cliffFillTop: "rgba(225, 29, 72, 0.12)",
        cliffFillBottom: "rgba(225, 29, 72, 0.02)",
        cliffStroke: "#e11d48",
      }
    : {
        outerTop: "#070C18",
        outerBottom: "#0E172E",
        cardBg: "#0F172A",
        cardBorder: "#1E293B",
        textPrimary: "#F8FAFC",
        textSecondary: "#CBD5E1",
        textMuted: "#94A3B8",
        pillBg: "#1E293B",
        pillBorder: "#334155",
        calloutBg: "rgba(7, 12, 24, 0.94)",
        markerCore: "#0B1221",
        accent: "#38BDF8",
        cliffFillTop: "rgba(251, 113, 133, 0.18)",
        cliffFillBottom: "rgba(251, 113, 133, 0.03)",
        cliffStroke: "#FB7185",
      };

  const SANS = "Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif";
  const SERIF = "'Newsreader', Georgia, 'Times New Roman', serif";
  const MONO = "'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, monospace";

  // 1. Background canvas
  const bgGrad = ctx.createLinearGradient(0, 0, W, H);
  bgGrad.addColorStop(0, palette.outerTop);
  bgGrad.addColorStop(1, palette.outerBottom);
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, W, H);

  // Outer card frame
  const isStory916 = format === "story";
  const isWide = format === "landscape" || format === "og";
  const isOg = format === "og";
  const outerPadX = isWide ? 24 : 32;
  const outerPadTop = isStory916 ? 150 : isWide ? 20 : 32;
  const outerPadBottom = isStory916 ? 190 : isWide ? 20 : 32;

  const cardX = outerPadX;
  const cardY = outerPadTop;
  const cardW = W - outerPadX * 2;
  const cardH = H - outerPadTop - outerPadBottom;

  ctx.save();
  ctx.shadowColor = isLight ? "rgba(15,23,42,0.08)" : "rgba(0,0,0,0.45)";
  ctx.shadowBlur = 32;
  ctx.shadowOffsetY = 12;
  drawRoundedRect(ctx, cardX, cardY, cardW, cardH, 28);
  ctx.fillStyle = palette.cardBg;
  ctx.fill();
  ctx.restore();

  drawRoundedRect(ctx, cardX, cardY, cardW, cardH, 28);
  ctx.strokeStyle = palette.cardBorder;
  ctx.lineWidth = 2;
  ctx.stroke();

  const innerPadX = isWide ? 44 : 48;
  const contentX = cardX + innerPadX;
  const contentW = cardW - innerPadX * 2;

  // 2. Top Brand Row (compact, always crisp)
  let cursorY = cardY + (isWide ? 34 : 44);
  const logoSize = isWide ? 36 : 44;

  drawRoundedRect(ctx, contentX, cursorY, logoSize, logoSize, 11);
  ctx.fillStyle = isLight ? "#0f172a" : "#070C18";
  ctx.fill();
  drawRoundedRect(ctx, contentX, cursorY, logoSize, logoSize, 11);
  ctx.strokeStyle = isLight ? "#0f172a" : "#334155";
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.strokeStyle = "#38BDF8";
  ctx.lineWidth = isWide ? 2.6 : 3.2;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(contentX + logoSize * 0.24, cursorY + logoSize * 0.72);
  ctx.bezierCurveTo(
    contentX + logoSize * 0.45,
    cursorY + logoSize * 0.72,
    contentX + logoSize * 0.62,
    cursorY + logoSize * 0.6,
    contentX + logoSize * 0.76,
    cursorY + logoSize * 0.25
  );
  ctx.stroke();
  ctx.fillStyle = "#38BDF8";
  ctx.beginPath();
  ctx.arc(
    contentX + logoSize * 0.76,
    cursorY + logoSize * 0.25,
    isWide ? 3 : 3.6,
    0,
    Math.PI * 2
  );
  ctx.fill();

  ctx.textAlign = "left";
  ctx.fillStyle = palette.textPrimary;
  ctx.font = `700 ${isWide ? 20 : 24}px ${SANS}`;
  ctx.fillText("Humanity Curve", contentX + logoSize + 14, cursorY + logoSize * 0.62);

  cursorY += logoSize + (isWide ? 22 : 34);

  // 3. Editorial Serif Hook + Clean Sans Headline (never truncated! Wraps cleanly and shrinks if needed)
  let hookFontSize = isWide ? 36 : format === "story" ? 58 : format === "square" ? 48 : 54;
  ctx.font = `600 ${hookFontSize}px ${SERIF}`;
  let hookLines = wrapTextLines(ctx, story.hook, contentW, 4);
  if (hookLines.length > (isWide ? 2 : 3)) {
    hookFontSize = Math.round(hookFontSize * 0.84);
    ctx.font = `600 ${hookFontSize}px ${SERIF}`;
    hookLines = wrapTextLines(ctx, story.hook, contentW, isWide ? 2 : 3);
  }

  ctx.textAlign = "left";
  ctx.fillStyle = palette.textPrimary;
  const hookLineH = Math.round(hookFontSize * 1.16);
  for (const line of hookLines) {
    cursorY += hookLineH;
    ctx.fillText(line, contentX, cursorY);
  }

  if (!isOg && story.headline) {
    cursorY += isWide ? 10 : 16;
    const hlFontSize = isWide ? 18 : format === "story" ? 30 : 26;
    ctx.font = `500 ${hlFontSize}px ${SANS}`;
    ctx.fillStyle = palette.textSecondary;
    const hlLines = wrapTextLines(ctx, story.headline, contentW, 2);
    const hlLineH = Math.round(hlFontSize * 1.28);
    for (const line of hlLines) {
      cursorY += hlLineH;
      ctx.fillText(line, contentX, cursorY);
    }
  }

  cursorY += isWide ? 14 : 26;

  // 4. Dedicated Native Chart Layout for This Exact Aspect Ratio
  const footerH = isOg ? 24 : isWide ? 62 : isStory916 ? 186 : 148;
  const chartBoxTop = cursorY;
  const chartBoxBottom = cardY + cardH - footerH;
  const chartBoxH = Math.max(220, chartBoxBottom - chartBoxTop);

  const activeTrends = story.trendIds
    .map((id) => trends.find((t) => t.id === id))
    .filter((t): t is Trend => Boolean(t));

  const timeWin = getTimeWindow(story.timeWindow);
  const maxYbp =
    overrideMaxYbp && overrideMaxYbp >= 5 ? overrideMaxYbp : timeWin.maxYbp;

  const pinnedIds =
    story.pinnedTrendIds.length > 0
      ? story.pinnedTrendIds.slice(0, spec.maxRails)
      : activeTrends.slice(0, spec.maxRails).map((t) => t.id);

  const railCount = story.yMode === "multi" ? Math.max(1, pinnedIds.length) : 1;
  const axisFontSize = isWide ? 16 : 21;
  const calloutFontSize = isWide ? 15 : 20;
  const badgeFontSize = isWide ? 15 : 20;

  const railW = isWide ? 84 : 112;
  const padLeft =
    railCount === 1
      ? isWide
        ? 98
        : 122
      : 16 + railCount * railW;
  const padRight = isWide ? 165 : 196;
  const padTop = isWide ? 34 : 46;
  const padBottom = isWide ? 56 : 74;

  const layout: ChartLayout = {
    width: contentW,
    height: chartBoxH,
    padLeft,
    padRight,
    padTop,
    padBottom,
    railWidth: railW,
  };

  const ox = contentX;
  const oy = chartBoxTop;
  const plotLeft = ox + layout.padLeft;
  const plotRight = ox + layout.width - layout.padRight;
  const plotTop = oy + layout.padTop;
  const plotBottom = oy + layout.height - layout.padBottom;
  const plotW = plotRight - plotLeft;
  const plotH = plotBottom - plotTop;

  const logAlpha = Math.max(0, Math.min(1, (morphT - 0.45) / 0.55));
  const linearAlpha = Math.max(0, Math.min(1, (0.45 - morphT) / 0.45));

  if (activeTrends.length > 0) {
    const scales = computeYScales({
      activeTrends,
      yMode: story.yMode,
      pinnedTrendIds: pinnedIds,
      yRatio: story.yRatio,
      layout,
      yOffsets: story.yOffsets,
      theme: story.theme,
    });

    const xTicks = computeXAxisTicks(story.p, layout, false, maxYbp);

    // Phase 9: Faint Era Bands (Stone Age, Farming, Industrial, Digital) behind grid & data
    if (logAlpha > 0.15) {
      const eraBands = computeEraBands(story.p, layout, maxYbp);
      ctx.save();
      ctx.globalAlpha = logAlpha;
      for (const band of eraBands) {
        ctx.fillStyle = isLight ? band.fillLight : band.fillDark;
        ctx.fillRect(ox + band.x1, plotTop, band.width, plotH);
        if (band.width >= (isWide ? 72 : 90)) {
          ctx.textAlign = "center";
          ctx.fillStyle = isLight
            ? "rgba(71, 85, 105, 0.45)"
            : "rgba(148, 163, 184, 0.36)";
          ctx.font = `600 ${isWide ? 11 : 13.5}px ${SANS}`;
          ctx.fillText(
            band.label.toUpperCase(),
            ox + band.x1 + band.width / 2,
            plotBottom - 10
          );
        }
      }
      ctx.restore();
    }

    // Grid lines
    for (const tk of scales.gridLines) {
      ctx.save();
      ctx.strokeStyle = tk.stroke;
      ctx.lineWidth = tk.strokeWidth * 1.1;
      if (tk.dashArray) {
        ctx.setLineDash([6, 5]);
      }
      ctx.beginPath();
      ctx.moveTo(plotLeft, oy + tk.y);
      ctx.lineTo(plotRight, oy + tk.y);
      ctx.stroke();
      ctx.restore();
    }

    // Shaded Last 100 Years Cliff Band (fades in with log scale)
    if (logAlpha > 0.01) {
      ctx.save();
      ctx.globalAlpha = logAlpha;
      const rawX100 = xScale(100, story.p, layout, maxYbp);
      const x100 = Math.max(layout.padLeft, rawX100);
      const xPres = xScale(1, story.p, layout, maxYbp);
      const bandW = Math.max(16, xPres - x100);

      const cliffGrad = ctx.createLinearGradient(0, plotTop, 0, plotBottom);
      cliffGrad.addColorStop(0, palette.cliffFillTop);
      cliffGrad.addColorStop(1, palette.cliffFillBottom);
      drawRoundedRect(ctx, ox + x100, plotTop, bandW, plotH, 8);
      ctx.fillStyle = cliffGrad;
      ctx.fill();

      if (rawX100 >= layout.padLeft) {
        ctx.save();
        ctx.strokeStyle = palette.cliffStroke;
        ctx.lineWidth = 1.8;
        ctx.setLineDash([6, 5]);
        ctx.globalAlpha = 0.75 * logAlpha;
        ctx.beginPath();
        ctx.moveTo(ox + x100, plotTop);
        ctx.lineTo(ox + x100, plotBottom);
        ctx.stroke();
        ctx.restore();
      }

      ctx.textAlign = bandW < 180 ? "right" : "center";
      ctx.fillStyle = palette.cliffStroke;
      ctx.font = `600 ${isWide ? 14 : 18}px ${SANS}`;
      ctx.fillText(
        "Last 100 Years",
        bandW < 180 ? plotRight : ox + x100 + bandW / 2,
        plotTop - 12
      );

      // Optional Phase 8 "Your lifetime" shaded band
      if (lifetimeBirthYear && lifetimeBirthYear >= 1900) {
        const lifeYbp = yearsSinceYear(lifetimeBirthYear);
        const rawLifeX = xScale(lifeYbp, story.p, layout, maxYbp);
        const lifeX = Math.max(layout.padLeft, rawLifeX);
        const lifeW = Math.max(12, xPres - lifeX);

        const lifeGrad = ctx.createLinearGradient(0, plotTop, 0, plotBottom);
        lifeGrad.addColorStop(0, "rgba(56, 189, 248, 0.24)");
        lifeGrad.addColorStop(1, "rgba(56, 189, 248, 0.05)");
        drawRoundedRect(ctx, ox + lifeX, plotTop, lifeW, plotH, 6);
        ctx.fillStyle = lifeGrad;
        ctx.fill();

        ctx.save();
        ctx.strokeStyle = "#38BDF8";
        ctx.lineWidth = 2.2;
        ctx.setLineDash([7, 4]);
        ctx.beginPath();
        ctx.moveTo(ox + lifeX, plotTop);
        ctx.lineTo(ox + lifeX, plotBottom);
        ctx.stroke();
        ctx.restore();

        ctx.textAlign = lifeW < 150 ? "right" : "center";
        ctx.fillStyle = "#38BDF8";
        ctx.font = `700 ${isWide ? 13 : 16}px ${SANS}`;
        ctx.fillText(
          `Your lifetime (${lifetimeBirthYear}–Present)`,
          lifeW < 150 ? plotRight - 8 : ox + lifeX + lifeW / 2,
          plotTop + (isWide ? 22 : 28)
        );
      }
      ctx.restore();
    }

    // Left Y-Axis Rails or Shared Left Axis (fades in with log scale)
    if (logAlpha > 0.01) {
      ctx.save();
      ctx.globalAlpha = logAlpha;
      if (story.yMode === "multi") {
        for (const rail of scales.leftRails) {
          ctx.save();
          ctx.strokeStyle = rail.color;
          ctx.globalAlpha = 0.5 * logAlpha;
          ctx.lineWidth = 1.8;
          ctx.beginPath();
          ctx.moveTo(ox + rail.axisX, oy + rail.railTopY);
          ctx.lineTo(ox + rail.axisX, oy + rail.railBottomY);
          ctx.stroke();
          ctx.restore();

          // Unit label placed cleanly above the top tick so "10^18 J" never collides with "J"
          const unitY = oy + Math.min(layout.padTop - 18, rail.railTopY - 18);
          ctx.textAlign = "right";
          ctx.fillStyle = rail.color;
          ctx.font = `700 ${axisFontSize - 1}px ${MONO}`;
          ctx.fillText(rail.shortUnit, ox + rail.axisX - 6, unitY);

          let prevLabelY = Infinity;
          for (const tk of rail.ticks) {
            const tickAbsY = oy + tk.y;
            if (tickAbsY < unitY + axisFontSize * 1.2) continue;
            if (Math.abs(prevLabelY - tk.y) < axisFontSize * 1.45) continue;
            prevLabelY = tk.y;

            ctx.strokeStyle = rail.color;
            ctx.lineWidth = 1.4;
            ctx.beginPath();
            ctx.moveTo(ox + rail.axisX - 6, oy + tk.y);
            ctx.lineTo(ox + rail.axisX, oy + tk.y);
            ctx.stroke();

            ctx.fillStyle = rail.color;
            drawPowerText(
              ctx,
              tk.label,
              ox + rail.axisX - 10,
              oy + tk.y + axisFontSize * 0.35,
              "right",
              axisFontSize,
              "600",
              MONO
            );
          }
        }
      } else {
        let prevLabelY = Infinity;
        for (const tk of scales.sharedAxisTicks) {
          if (Math.abs(prevLabelY - tk.y) < axisFontSize * 1.45 && !tk.bold) continue;
          prevLabelY = tk.y;
          ctx.fillStyle = tk.labelColor;
          drawPowerText(
            ctx,
            tk.label,
            plotLeft - 14,
            oy + tk.y + axisFontSize * 0.35,
            "right",
            axisFontSize,
            tk.bold ? "700" : "500",
            MONO
          );
        }
      }
      ctx.restore();
    }

    // X-Axis ticks (Log scale) — always marks the key historical moment (e.g. 1945, 1969)
    if (logAlpha > 0.01) {
      ctx.save();
      ctx.globalAlpha = logAlpha;

      const keyMoment = findKeyMomentTick(activeTrends, maxYbp);
      const cardTicks = [...xTicks];
      if (keyMoment) {
        const keyTx = xScale(keyMoment.ybp, story.p, layout, maxYbp);
        const alreadyHas = cardTicks.some(
          (t) => t.label === keyMoment.label || Math.abs(t.tx - keyTx) < 28
        );
        if (!alreadyHas && keyTx > layout.padLeft + 36 && keyTx < layout.width - layout.padRight - 36) {
          cardTicks.push({
            label: keyMoment.label,
            ybp: keyMoment.ybp,
            tx: keyTx,
            lx: keyTx,
            ly: layout.height - layout.padBottom + 18,
            isHighlight: true,
            staggered: false,
          });
          cardTicks.sort((a, b) => a.tx - b.tx);
        } else {
          // Ensure matching/nearby tick highlights the key year explicitly
          for (const t of cardTicks) {
            if (Math.abs(t.tx - keyTx) < 28 && t.label !== "Present") {
              t.label = keyMoment.label;
              t.isHighlight = true;
              break;
            }
          }
        }
      }

      // Priority pass: anchor ticks (first, key highlight, Present) reserve their horizontal spans first
      const reservedRanges: Array<[number, number]> = [];
      const drawTick = (tk: (typeof cardTicks)[number], force: boolean) => {
        const isLast = tk.label === "Present";
        ctx.font = `${tk.isHighlight || isLast ? "700" : "500"} ${axisFontSize}px ${MONO}`;
        const halfW = ctx.measureText(tk.label).width / 2;
        const cx = Math.max(
          plotLeft + halfW,
          Math.min(plotRight - halfW, ox + tk.tx)
        );
        const leftEdge = cx - halfW - 10;
        const rightEdge = cx + halfW + 10;
        const overlaps = reservedRanges.some(
          ([a, b]) => leftEdge < b && rightEdge > a
        );
        if (overlaps && !force) return;
        reservedRanges.push([leftEdge, rightEdge]);

        ctx.strokeStyle = tk.isHighlight ? palette.cliffStroke : palette.textMuted;
        ctx.lineWidth = tk.isHighlight ? 1.8 : 1.4;
        ctx.beginPath();
        ctx.moveTo(ox + tk.tx, plotBottom);
        ctx.lineTo(ox + tk.tx, plotBottom + 7);
        ctx.stroke();

        ctx.textAlign = "center";
        ctx.fillStyle = tk.isHighlight
          ? palette.cliffStroke
          : isLast
            ? palette.textPrimary
            : palette.textMuted;
        ctx.fillText(tk.label, cx, plotBottom + axisFontSize + 12);
      };

      // Pass 1: First tick, Present, and highlighted key year
      for (let i = 0; i < cardTicks.length; i++) {
        const tk = cardTicks[i];
        if (i === 0 || tk.label === "Present" || tk.isHighlight) {
          drawTick(tk, i === 0 || tk.label === "Present");
        }
      }
      // Pass 2: Remaining intermediate ticks where space permits
      for (let i = 0; i < cardTicks.length; i++) {
        const tk = cardTicks[i];
        if (i === 0 || tk.label === "Present" || tk.isHighlight) continue;
        drawTick(tk, false);
      }

      ctx.restore();
    }

    // Linear X-axis (visible during morphT < 0.45 reveal)
    if (linearAlpha > 0.01) {
      ctx.save();
      ctx.globalAlpha = linearAlpha;
      ctx.strokeStyle = palette.textMuted;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(plotLeft, plotBottom);
      ctx.lineTo(plotRight, plotBottom);
      ctx.stroke();

      ctx.font = `600 ${axisFontSize}px ${MONO}`;
      ctx.fillStyle = palette.textMuted;
      ctx.textAlign = "left";
      ctx.fillText(
        getTimeWindow(story.timeWindow).label.split("→")[0].trim(),
        plotLeft,
        plotBottom + axisFontSize + 12
      );
      ctx.textAlign = "center";
      ctx.fillStyle = palette.cliffStroke;
      ctx.fillText("Normal linear scale", plotLeft + plotW / 2, plotBottom + axisFontSize + 12);
      ctx.textAlign = "right";
      ctx.fillStyle = palette.textPrimary;
      ctx.fillText("Present", plotRight, plotBottom + axisFontSize + 12);
      ctx.restore();
    }

    // Project curves & points (interpolating Linear -> Log via morphT)
    const seriesPaths = activeTrends.map((trend) => {
      const yFn = scales.yMapByTrend.get(trend.id);
      const pts: RenderedPoint[] = trend.points.map((pt, pointIndex) => {
        const logX = xScale(pt.yearsBeforePresent, story.p, layout, maxYbp);
        const logY = yFn ? yFn(pt.value) : layout.height - layout.padBottom;
        const x =
          morphT >= 0.999
            ? logX
            : lerp(xScaleLinear(pt.yearsBeforePresent, layout, maxYbp), logX, morphT);
        const y =
          morphT >= 0.999
            ? logY
            : lerp(yScaleLinear(pt.value, trend, layout), logY, morphT);
        return {
          x,
          y,
          trend,
          pt,
          trendId: trend.id,
          pointIndex,
        };
      });
      return { trend, pts };
    });

    // Draw curves with clipping + subtle luminous glow
    ctx.save();
    ctx.beginPath();
    ctx.rect(plotLeft - 12, plotTop - 12, plotW + 24, plotH + 24);
    ctx.clip();

    for (const { trend, pts } of seriesPaths) {
      ctx.save();
      ctx.strokeStyle = trend.color;
      ctx.lineWidth = isWide ? 4.2 : 5.2;
      ctx.lineJoin = "round";
      ctx.lineCap = "round";
      if (!isLight) {
        ctx.shadowColor = trend.color;
        ctx.shadowBlur = 12;
      }
      ctx.beginPath();
      pts.forEach((pt, idx) => {
        if (idx === 0) ctx.moveTo(ox + pt.x, oy + pt.y);
        else ctx.lineTo(ox + pt.x, oy + pt.y);
      });
      ctx.stroke();
      ctx.restore();

      for (const pt of pts) {
        if (pt.pt.yearsBeforePresent > maxYbp * 1.001) continue;
        drawMarker(
          ctx,
          trend.marker,
          ox + pt.x,
          oy + pt.y,
          isWide ? 6 : 7.5,
          trend.color,
          palette.markerCore
        );
      }
    }

    // Optional Phase 8 "Guess the curve" prediction dashed line vs. true curve
    if (guessOverlay && guessOverlay.guessPoints.length >= 2) {
      const yFn = scales.yMapByTrend.get(guessOverlay.trendId);
      if (yFn) {
        ctx.save();
        ctx.strokeStyle = "#FBBF24";
        ctx.lineWidth = isWide ? 4 : 5;
        ctx.setLineDash([12, 8]);
        ctx.lineCap = "round";
        ctx.lineJoin = "round";
        ctx.beginPath();
        guessOverlay.guessPoints.forEach((gpt, idx) => {
          const gx = ox + xScale(gpt.yearsBeforePresent, story.p, layout, maxYbp);
          const gy = oy + yFn(gpt.value);
          if (idx === 0) ctx.moveTo(gx, gy);
          else ctx.lineTo(gx, gy);
        });
        ctx.stroke();

        const lastG = guessOverlay.guessPoints[guessOverlay.guessPoints.length - 1];
        const endGx = ox + xScale(lastG.yearsBeforePresent, story.p, layout, maxYbp);
        const endGy = oy + yFn(lastG.value);
        ctx.setLineDash([]);
        ctx.fillStyle = "#FBBF24";
        ctx.beginPath();
        ctx.arc(endGx, endGy, 7, 0, Math.PI * 2);
        ctx.fill();

        ctx.font = `700 ${isWide ? 14 : 18}px ${SANS}`;
        ctx.textAlign = "right";
        ctx.fillText("My guess", endGx - 14, Math.max(plotTop + 24, endGy - 10));
        ctx.restore();
      }
    }
    ctx.restore();

    // Contrarian proof inset: "On a normal chart:" in upper-left empty corner
    const drawnCalloutRects: Array<{ x: number; y: number; w: number; h: number }> = [];
    if (logAlpha > 0.95 && !isOg && plotW >= 380 && plotH >= 220) {
      const insetW = isWide ? 182 : 226;
      const insetH = isWide ? 98 : 122;
      const insetX = plotLeft + 16;
      const insetY = plotTop + 12;

      // Reserve inset box so milestone callouts never collide with it
      drawnCalloutRects.push({
        x: insetX - 6,
        y: insetY - 6,
        w: insetW + 12,
        h: insetH + 12,
      });

      ctx.save();
      drawRoundedRect(ctx, insetX, insetY, insetW, insetH, 12);
      ctx.fillStyle = isLight
        ? "rgba(248, 250, 252, 0.95)"
        : "rgba(7, 12, 24, 0.92)";
      ctx.fill();
      ctx.strokeStyle = isLight ? "#cbd5e1" : "#334155";
      ctx.lineWidth = 1.4;
      ctx.stroke();

      ctx.textAlign = "left";
      ctx.fillStyle = palette.textMuted;
      ctx.font = `600 ${isWide ? 12 : 14}px ${SANS}`;
      ctx.fillText("On a normal chart:", insetX + 12, insetY + (isWide ? 20 : 23));

      const ipLeft = insetX + 12;
      const ipRight = insetX + insetW - 14;
      const ipTop = insetY + (isWide ? 30 : 34);
      const ipBottom = insetY + insetH - (isWide ? 16 : 20);
      const insetLayout: ChartLayout = {
        width: insetW,
        height: insetH,
        padLeft: 12,
        padRight: 14,
        padTop: isWide ? 30 : 34,
        padBottom: isWide ? 16 : 20,
        railWidth: 0,
      };

      // Subtle axes inside inset
      ctx.strokeStyle = isLight ? "#cbd5e1" : "#334155";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(ipLeft, ipTop);
      ctx.lineTo(ipLeft, ipBottom);
      ctx.lineTo(ipRight, ipBottom);
      ctx.stroke();

      // Draw each active curve on true linear X and linear Y strictly clipped inside inset box
      const insetMaxYbp = Math.max(
        maxYbp,
        ...activeTrends.map((t) => t.points[0]?.yearsBeforePresent ?? maxYbp)
      );
      ctx.save();
      ctx.beginPath();
      ctx.rect(ipLeft, ipTop - 2, ipRight - ipLeft + 2, ipBottom - ipTop + 4);
      ctx.clip();
      for (const trend of activeTrends) {
        ctx.strokeStyle = trend.color;
        ctx.lineWidth = 2;
        ctx.lineJoin = "round";
        ctx.beginPath();
        trend.points.forEach((pt, idx) => {
          const lx = insetX + xScaleLinear(pt.yearsBeforePresent, insetLayout, insetMaxYbp);
          const ly = insetY + yScaleLinear(pt.value, trend, insetLayout);
          if (idx === 0) ctx.moveTo(lx, ly);
          else ctx.lineTo(lx, ly);
        });
        ctx.stroke();
      }
      ctx.restore();

      ctx.textAlign = "left";
      ctx.fillStyle = palette.cliffStroke;
      ctx.font = `600 ${isWide ? 10 : 11.5}px ${MONO}`;
      ctx.fillText("99.9% flat", ipLeft + 4, ipBottom - 6);
      ctx.restore();
    }

    // Direct Milestone Callouts & Endpoint Badges (fade in with log scale)
    if (logAlpha > 0.01) {
    ctx.save();
    ctx.globalAlpha = logAlpha;
    const callouts = computeChartCallouts(seriesPaths, layout, maxYbp, false).slice(
      0,
      spec.maxCallouts
    );
    for (const c of callouts) {
      ctx.font = `600 ${calloutFontSize}px ${SANS}`;
      const textW = ctx.measureText(c.label).width;
      const dotReserve = 16;
      const pillW = Math.round(textW + 24 + dotReserve);
      const pillH = Math.round(calloutFontSize * 1.72);
      const px = ox + c.px;
      const py = oy + c.py;

      const candidateOffsets: Array<[number, number]> = [
        [-pillW / 2, -pillH - 18],
        [-pillW - 16, -pillH / 2],
        [16, -pillH / 2],
        [-pillW / 2, 16],
        [16, 14],
        [-pillW - 16, 14],
      ];

      // Pick the non-colliding placement that stays farthest from OTHER curves
      let bestBox: { x: number; y: number } | null = null;
      let bestClearance = -Infinity;

      for (const [dx, dy] of candidateOffsets) {
        const bx = Math.max(plotLeft + 6, Math.min(plotRight - pillW - 6, px + dx));
        const by = Math.max(plotTop + 6, Math.min(plotBottom - pillH - 6, py + dy));
        const coversSelf =
          px >= bx - 6 && px <= bx + pillW + 6 && py >= by - 6 && py <= by + pillH + 6;
        if (coversSelf) continue;

        const collides = drawnCalloutRects.some(
          (r) =>
            bx < r.x + r.w + 8 &&
            bx + pillW + 8 > r.x &&
            by < r.y + r.h + 8 &&
            by + pillH + 8 > r.y
        );
        if (collides) continue;

        // Compute minimum distance from pill center to points of OTHER trends so e.g. Agriculture never sits on Weapons
        const cx = bx + pillW / 2;
        const cy = by + pillH / 2;
        let minOtherDist = 999;
        for (const sp of seriesPaths) {
          if (sp.trend.id === c.trendId) continue;
          for (const opt of sp.pts) {
            const d = Math.hypot(ox + opt.x - cx, oy + opt.y - cy);
            if (d < minOtherDist) minOtherDist = d;
          }
        }

        if (minOtherDist > bestClearance) {
          bestClearance = minOtherDist;
          bestBox = { x: bx, y: by };
        }
      }

      if (bestBox) {
        const { x: bx, y: by } = bestBox;
        drawnCalloutRects.push({ x: bx, y: by, w: pillW, h: pillH });

        const ax = Math.max(bx + 6, Math.min(bx + pillW - 6, px));
        const ay = Math.max(by + 6, Math.min(by + pillH - 6, py));

        ctx.save();
        ctx.strokeStyle = c.color;
        ctx.lineWidth = 2;
        ctx.setLineDash([4, 3]);
        ctx.globalAlpha = 0.85 * logAlpha;
        ctx.beginPath();
        ctx.moveTo(px, py);
        ctx.lineTo(ax, ay);
        ctx.stroke();
        ctx.restore();

        drawRoundedRect(ctx, bx, by, pillW, pillH, 9);
        ctx.fillStyle = palette.calloutBg;
        ctx.fill();
        ctx.strokeStyle = c.color;
        ctx.lineWidth = 2;
        ctx.stroke();

        // Milestone line glyph (when available) or series-colored dot inside pill
        const glyph = inferMilestoneGlyph(c.label);
        if (glyph) {
          drawMilestoneGlyphCanvas(
            ctx,
            glyph,
            bx + 15,
            by + pillH / 2,
            isWide ? 12 : 15,
            c.color
          );
        } else {
          ctx.fillStyle = c.color;
          ctx.beginPath();
          ctx.arc(bx + 13, by + pillH / 2, 4.5, 0, Math.PI * 2);
          ctx.fill();
        }

        ctx.textAlign = "left";
        ctx.fillStyle = palette.textPrimary;
        ctx.font = `600 ${calloutFontSize}px ${SANS}`;
        ctx.fillText(c.label, bx + (glyph ? 27 : 24), by + pillH * 0.67);
      }
    }

    // Right-Edge Endpoint Badges (scaled crisp for feed readability)
    const badges = computeEndpointBadges(
      activeTrends,
      scales.yMapByTrend,
      layout,
      story.yMode
    );
    let lastBadgeY = -Infinity;
    const minBadgeGap = badgeFontSize * 1.95;
    for (const badge of badges) {
      const by = Math.max(
        plotTop + badgeFontSize,
        Math.min(plotBottom - badgeFontSize, Math.max(oy + badge.labelY, lastBadgeY + minBadgeGap))
      );
      lastBadgeY = by;

      const badgeX = plotRight + 14;
      const badgeW = Math.max(120, layout.padRight - 20);
      const badgeH = Math.round(badgeFontSize * 1.75);

      ctx.strokeStyle = badge.color;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(plotRight + 2, oy + badge.rawY);
      ctx.lineTo(badgeX - 2, by);
      ctx.stroke();

      drawRoundedRect(ctx, badgeX, by - badgeH / 2, badgeW, badgeH, 10);
      ctx.fillStyle = palette.calloutBg;
      ctx.fill();
      ctx.strokeStyle = badge.color;
      ctx.lineWidth = 1.8;
      ctx.stroke();

      const badgeLabel =
        story.yMode === "relative"
          ? formatGrowthMultiplier(
              badge.trend.points[0].value,
              badge.trend.points[badge.trend.points.length - 1].value
            )
          : badge.text;

      ctx.fillStyle = badge.color;
      drawPowerText(
        ctx,
        badgeLabel,
        badgeX + 12,
        by + badgeFontSize * 0.34,
        "left",
        badgeFontSize,
        "700",
        MONO
      );
    }
    ctx.restore();
    }
  }

  // Optional in-card caption pill (used during Phase 6 video recording of the reveal!)
  if (overrideCaption) {
    ctx.font = `600 ${isWide ? 18 : 24}px ${SANS}`;
    const cw = Math.min(contentW - 40, ctx.measureText(overrideCaption).width + 44);
    const ch = isWide ? 42 : 52;
    const cx = contentX + (contentW - cw) / 2;
    const cy = plotTop + 12;
    drawRoundedRect(ctx, cx, cy, cw, ch, ch / 2);
    ctx.fillStyle = "rgba(7, 12, 24, 0.92)";
    ctx.fill();
    ctx.strokeStyle = "#38BDF8";
    ctx.lineWidth = 1.8;
    ctx.stroke();
    ctx.textAlign = "center";
    ctx.fillStyle = "#F8FAFC";
    ctx.fillText(overrideCaption, cx + cw / 2, cy + ch * 0.65);
  }

  // 5. Footer (Legend + Frame Line + Author Credit; omitted on minimal OG link preview)
  if (!isOg) {
    const footerTop = cardY + cardH - footerH;
    ctx.strokeStyle = palette.cardBorder;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(contentX, footerTop);
    ctx.lineTo(contentX + contentW, footerTop);
    ctx.stroke();

    // Legend row without "OoM" jargon (e.g. "Weapon Power ×10¹⁵", wraps cleanly onto 2 lines)
    let lx = contentX;
    let ly = footerTop + (isWide ? 36 : 38);
    const legSize = isWide ? 15 : 19;
    const legRowH = isStory916 ? 28 : 25;
    let legRows = 1;
    for (const t of activeTrends.slice(0, 4)) {
      const first = Math.max(1e-12, t.points[0].value);
      const last = Math.max(1e-12, t.points[t.points.length - 1].value);
      const mult = formatGrowthMultiplier(first, last);
      const shortName = t.name.length > 34 ? `${t.name.slice(0, 33)}…` : t.name;
      ctx.font = `600 ${legSize}px ${SANS}`;
      const nameW = ctx.measureText(`${shortName} `).width;
      ctx.font = `700 ${legSize}px ${MONO}`;
      const multW = ctx.measureText(mult).width + 6;
      const totalW = nameW + multW;

      if (isWide && lx + totalW + 26 > contentX + contentW - 310) break;
      if (!isWide && lx + totalW + 26 > contentX + contentW && lx > contentX) {
        if (legRows >= 2) break;
        lx = contentX;
        ly += legRowH;
        legRows += 1;
      }

      ctx.fillStyle = t.color;
      ctx.beginPath();
      ctx.arc(lx + 7, ly - legSize * 0.3, 6, 0, Math.PI * 2);
      ctx.fill();

      ctx.textAlign = "left";
      ctx.fillStyle = palette.textSecondary;
      ctx.font = `600 ${legSize}px ${SANS}`;
      ctx.fillText(`${shortName} `, lx + 19, ly);

      ctx.fillStyle = t.color;
      drawPowerText(
        ctx,
        mult,
        lx + 19 + nameW,
        ly,
        "left",
        legSize,
        "700",
        MONO
      );
      lx += totalW + 34;
    }

    // Credit line (X & Threads -> @GaspardBelgium; elsewhere -> Gaspard Dessy; never Portcities on card)
    const creditText = story.showCredit
      ? platform === "x" || platform === "threads"
        ? `${APP_DISPLAY_DOMAIN} · by @GaspardBelgium`
        : `${APP_DISPLAY_DOMAIN} · by Gaspard Dessy`
      : APP_DISPLAY_DOMAIN;

    if (isWide) {
      ctx.textAlign = "right";
      ctx.fillStyle = palette.textMuted;
      ctx.font = `600 15px ${MONO}`;
      ctx.fillText(creditText, contentX + contentW, ly);
    } else {
      // Frame line + optional Remix credit + author credit stacked cleanly on Portrait / Square / Story
      const shiftedNote = Object.values(story.yOffsets).some((v) => v !== 0)
        ? " (curves vertically aligned)"
        : "";
      const remixNote = story.remixedFrom
        ? `remixed from ${APP_DISPLAY_DOMAIN}/s/${story.remixedFrom}`
        : "";
      ctx.textAlign = "left";
      ctx.fillStyle = palette.textMuted;
      ctx.font = `500 ${isStory916 ? 21 : 18}px ${SANS}`;
      const frameLines = wrapTextLines(
        ctx,
        remixNote
          ? `${remixNote} · ${story.frameLine}${shiftedNote}`
          : `${story.frameLine}${shiftedNote}`,
        contentW,
        2
      );
      let fy = ly + (legRows > 1 ? 26 : isStory916 ? 38 : 34);
      for (const fl of frameLines) {
        ctx.fillText(fl, contentX, fy);
        fy += isStory916 ? 26 : 22;
      }

      ctx.textAlign = "right";
      ctx.fillStyle = palette.accent;
      ctx.font = `600 ${isStory916 ? 22 : 19}px ${MONO}`;
      ctx.fillText(creditText, contentX + contentW, cardY + cardH - 22);
    }
  }
}

export async function renderStoryCardBlob(
  opts: RenderStoryCardOptions
): Promise<Blob> {
  if (typeof document !== "undefined" && document.fonts?.ready) {
    try {
      await document.fonts.ready;
    } catch {
      // Continue with fallback fonts if FontFaceSet rejects
    }
  }

  const canvas = document.createElement("canvas");
  drawStoryCardOnCanvas(canvas, opts);

  return await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error("PNG encoding failed."))),
      "image/png"
    );
  });
}
