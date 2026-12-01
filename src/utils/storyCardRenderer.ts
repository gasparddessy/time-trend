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
import { getCalmSeriesColor, getEditorialPalette } from "./designTokens";
import { computeHookMotionFrame } from "./hookMotion";
import {
  CARD_ANIMATION_MS,
  computeCardTimelineFrame,
  formatAnimatedEndValue,
  type CardTimelineFrame,
  type CardVisibleElement,
} from "./cardTimeline";
import { formatCanonicalMultiplier } from "./multiplierMath";
import { formatValueHuman } from "./formatters";
import {
  computeCalmXAxisTicks,
  computeInlineEndpointLabels,
  computeMilestoneStems,
  computeXAxisTicks,
  computeYScales,
  formatPrimaryYAxisUnit,
  getStoryKeyYear,
  interpolateCurveYAtX,
  lerp,
  placeKeyAnnotation,
  resolveSmartScaleProfile,
  resolveStoryKeyMoment,
  selectCanonicalKeyPoint,
  xScaleLinear,
  xScaleSmart,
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
  return formatCanonicalMultiplier(ratio);
}

/**
 * WP7: Delegates directly to canonical `getStoryKeyYear` in scales.ts so the
 * share card X-axis key year ALWAYS matches the live app key year.
 */
export function findKeyMomentTick(
  activeTrends: Trend[],
  maxYbp: number
): { label: string; ybp: number } | null {
  const hit = getStoryKeyYear(activeTrends[0], maxYbp, activeTrends.slice(1));
  return hit ? { label: hit.label, ybp: hit.ybp } : null;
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

function wrapAllWords(
  text: string,
  maxWidth: number,
  measureWidth: (s: string) => number
): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let current = "";

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (measureWidth(candidate) <= maxWidth) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  return lines;
}

/**
 * WP1a: Fits a full take quote (up to 280 chars) without EVER truncating.
 * Steps font size down smoothly to a format-specific floor and returns all wrapped lines.
 */
export function fitTakeQuoteLayout(params: {
  text: string;
  format: ShareFormat;
  contentW: number;
  measureAtSize: (s: string, fontSize: number) => number;
}): { fontSize: number; lines: string[] } {
  const { text, format, contentW, measureAtSize } = params;
  const isWide = format === "landscape" || format === "og";
  const startSize = isWide ? 40 : format === "story" ? 60 : format === "square" ? 50 : 56;
  const floorSize = isWide ? 26 : format === "story" ? 34 : format === "square" ? 28 : 30;
  const maxLines = isWide ? 4 : format === "story" ? 8 : 6;

  let size = startSize;
  let lines = wrapAllWords(text, contentW, (s) => measureAtSize(s, size));
  while (lines.length > maxLines && size > floorSize) {
    size = Math.max(floorSize, size - 3);
    lines = wrapAllWords(text, contentW, (s) => measureAtSize(s, size));
  }
  return { fontSize: size, lines };
}

/**
 * WP1b: Builds an accurate time-span footnote from the plotted curves' real time span
 * instead of always printing "2 million years".
 */
export function buildCardTimeSpanFootnote(
  activeTrends: Trend[],
  maxYbp: number
): string {
  const oldestPoint = activeTrends.reduce((max, t) => {
    const firstYbp = t.points[0]?.yearsBeforePresent ?? 0;
    return Math.max(max, firstYbp);
  }, 0);
  const effectiveSpan = oldestPoint > 0 ? Math.min(maxYbp, oldestPoint) : maxYbp;
  if (effectiveSpan >= 1_900_000) {
    return "2 million years of human history on one fair log scale";
  }
  if (effectiveSpan <= 4) {
    const months = Math.max(2, Math.round((effectiveSpan - 1) * 12));
    return `${months} months on one fair log scale`;
  }
  const rounded =
    effectiveSpan >= 10_000
      ? Math.round(effectiveSpan / 100) * 100
      : Math.max(5, Math.round(effectiveSpan));
  return `${rounded.toLocaleString("en-US")} years on one fair log scale`;
}

/**
 * WP11: Determines whether a share card displays the green "✓ Data-checked" seal
 * top-right next to the wordmark:
 * - Pending/unverified AI datasets: NEVER
 * - Single take card: only when takeOverlay.dataChecked is true (contains verified number)
 * - Split take card: when splitTakeOverlay.dataChecked is true
 * - Curated preset card (story.presetId): ALWAYS (when !hasPendingDataset)
 */
export function shouldShowCardDataCheckedSeal(params: {
  story: Story;
  hasPendingDataset: boolean;
  takeOverlay?: TakeCardOverlay | null;
  splitTakeOverlay?: SplitTakeCardOverlay | null;
}): boolean {
  if (params.hasPendingDataset) return false;
  if (params.takeOverlay) return Boolean(params.takeOverlay.dataChecked);
  if (params.splitTakeOverlay) return Boolean(params.splitTakeOverlay.dataChecked);
  return Boolean(params.story.presetId);
}

/**
 * WP1b + WP11: Strict footer attribution policy:
 * - Split take cards -> "hucurve.com · Two takes" + "Takes are their authors' own."
 * - Take cards -> "hucurve.com · Take by <author>" + "Takes are their authors' own."
 * - Visitor / AI custom cards -> "hucurve.com" only (never Gaspard's name or handle)
 * - Curated preset cards -> Gaspard credit when showCredit is true
 */
export function resolveCardFooterCredit(params: {
  story: Story;
  platform: SharePlatform;
  takeOverlay?: TakeCardOverlay | null;
  splitTakeOverlay?: SplitTakeCardOverlay | null;
  /** Optional permanent short URL (e.g. `hucurve.com/s/weapons`) used on every video frame */
  shareUrlLabel?: string | null;
}): { creditText: string; disclaimer: string | null } {
  const { story, platform, takeOverlay, splitTakeOverlay, shareUrlLabel } = params;
  const domainLabel = (shareUrlLabel || "").trim() || APP_DISPLAY_DOMAIN;

  if (splitTakeOverlay) {
    return {
      creditText: `${domainLabel} · Two takes`,
      disclaimer: "Takes are their authors' own.",
    };
  }
  if (takeOverlay) {
    const author = takeOverlay.authorName.trim() || "Reader";
    return {
      creditText: `${domainLabel} · Take by ${author}`,
      disclaimer: "Takes are their authors' own.",
    };
  }
  if (!story.presetId) {
    return {
      creditText: domainLabel,
      disclaimer: null,
    };
  }
  const creditText = story.showCredit
    ? platform === "x" || platform === "threads"
      ? `${domainLabel} · by @GaspardBelgium`
      : `${domainLabel} · by Gaspard Dessy`
    : domainLabel;
  return { creditText, disclaimer: null };
}

function wrapTextLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number
): string[] {
  const lines = wrapAllWords(text, maxWidth, (s) => ctx.measureText(s).width);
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

export interface TakeCardOverlay {
  quote: string;
  authorName: string;
  authorHandle?: string;
  dataChecked: boolean;
  factLine: string;
  sourceLine?: string;
  /** True ONLY for takes explicitly signed by the site owner (admin flag) */
  isOwner?: boolean;
}

export interface SplitTakeCardOverlay {
  left: { quote: string; authorName: string; stanceLabel?: string };
  right: { quote: string; authorName: string; stanceLabel?: string };
  dataChecked: boolean;
  factLine: string;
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
  /** Optional Phase 10 Part D text-in-motion elapsed ms (for 9:16 video export) */
  hookElapsedMs?: number;
  /** Optional Phase 11 signed take overlay matching docs/design/v2-take-card.png */
  takeOverlay?: TakeCardOverlay | null;
  /** Optional Phase 11 split card (2 opposing takes on 1 chart in 4:5 or 16:9) */
  splitTakeOverlay?: SplitTakeCardOverlay | null;
  /** P0 Draw & Spike video: 0..1 fraction of plot width revealed (default 1 = complete curve) */
  drawProgress?: number;
  /** P0 Draw & Spike video: live year counter pill shown while drawing */
  yearCounterLabel?: string | null;
  /** P0 Draw & Spike video: highlight ring & accent badge during key-year pause */
  yearCounterHighlight?: boolean;
  /** P0 video: permanent `hucurve.com/s/<slug>` URL drawn in the footer on every frame */
  shareUrlLabel?: string | null;
  /** WP16.5: optional explicit pixel dimensions (e.g. 1280×720 for 16:9 HD video) */
  overrideWidth?: number;
  overrideHeight?: number;
  /** WP16.1 Then vs Now template: two comparison panels with counting multiplier */
  thenVsNowOverlay?: {
    thenYearLabel: string;
    thenValueLabel: string;
    nowYearLabel: string;
    nowValueLabel: string;
    multiplierLabel: string;
    revealT: number;
  } | null;
  /** WP16.1 Crossover template: vermilion pulse ring & badge at overtake/highlight year */
  crossoverPulse?: {
    ybp: number;
    label: string;
    pulseT: number;
  } | null;
  /** WP16.1 You vs History (Guess) template: 0 = user guess, 1 = morphed into truth */
  guessMorphT?: number;
  /** Phase B "Scale Shock": dynamic Y-axis ceiling that zooms out as the spike hits */
  overrideYMax?: number | null;
  /** Phase 17 Part D: unified animation timeline frame shared with live SVG */
  timelineFrame?: CardTimelineFrame | null;
}

/**
 * Phase 17 Part D: Returns the canonical visible-element list that `drawStoryCardOnCanvas`
 * renders for a given set of options (used to prove 1:1 SVG <-> Canvas timeline parity).
 */
export function resolveCanvasVisibleElements(
  opts: Pick<RenderStoryCardOptions, "story" | "trends" | "timelineFrame">
): CardVisibleElement[] {
  if (opts.timelineFrame) {
    return [...opts.timelineFrame.visibleElements];
  }
  const orderedIds = opts.story.accentTrendId
    ? [
        opts.story.accentTrendId,
        ...opts.story.trendIds.filter((id) => id !== opts.story.accentTrendId),
      ]
    : opts.story.trendIds;
  const activeTrends = orderedIds
    .map((id) => opts.trends.find((t) => t.id === id))
    .filter((t): t is Trend => Boolean(t));
  return computeCardTimelineFrame({
    story: opts.story,
    activeTrends,
    elapsedMs: CARD_ANIMATION_MS,
    reducedMotion: true,
  }).visibleElements;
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
    hookElapsedMs,
    takeOverlay = null,
    splitTakeOverlay = null,
    drawProgress = 1,
    yearCounterLabel = null,
    yearCounterHighlight = false,
    shareUrlLabel = null,
    overrideWidth,
    overrideHeight,
    thenVsNowOverlay = null,
    crossoverPulse = null,
    guessMorphT,
    overrideYMax = null,
    timelineFrame = null,
  } = opts;
  const spec = SHARE_FORMAT_SPECS[format];
  const W = overrideWidth ?? spec.width;
  const H = overrideHeight ?? spec.height;
  canvas.width = W;
  canvas.height = H;

  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas 2D context unavailable.");

  const isLight = story.theme !== "dark";
  const ed = getEditorialPalette(isLight ? "light" : "dark");
  const palette = {
    cardBg: ed.bg,
    cardBorder: ed.rule,
    gridRule: ed.gridRule,
    textPrimary: ed.textPrimary,
    textSecondary: ed.textSecondary,
    textMuted: ed.textMuted,
    accent: ed.accent,
    secondaryCurve: ed.secondaryCurve,
    markerCore: ed.bg,
    calloutBg: ed.bg,
    cliffStroke: ed.accent,
  };

  const SANS = "Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif";
  const SERIF = "'Newsreader', Georgia, 'Times New Roman', serif";
  const MONO = "'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, monospace";

  // 1. Pure editorial canvas background (matching docs/design/v1-card.png — zero outer chrome)
  ctx.fillStyle = palette.cardBg;
  ctx.fillRect(0, 0, W, H);

  const isStory916 = format === "story";
  const isWide = format === "landscape" || format === "og";
  const isOg = format === "og";
  const cardX = 0;
  const cardY = isStory916 ? 130 : 0;
  const cardW = W;
  const cardH = isStory916 ? H - 280 : H;

  const innerPadX = isWide ? 56 : 72;
  const contentX = cardX + innerPadX;
  const contentW = cardW - innerPadX * 2;

  // 2. Top Brand Row (clean burnt-vermilion S-curve + Humanity Curve wordmark, no boxed border)
  let cursorY = cardY + (isWide ? 44 : 62);
  const logoSize = isWide ? 28 : 34;

  ctx.save();
  ctx.strokeStyle = palette.accent;
  ctx.lineWidth = isWide ? 3.2 : 3.8;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(contentX + 2, cursorY + logoSize * 0.78);
  ctx.bezierCurveTo(
    contentX + logoSize * 0.36,
    cursorY + logoSize * 0.78,
    contentX + logoSize * 0.48,
    cursorY + logoSize * 0.22,
    contentX + logoSize * 0.86,
    cursorY + logoSize * 0.22
  );
  ctx.stroke();
  ctx.restore();

  ctx.textAlign = "left";
  ctx.fillStyle = palette.textPrimary;
  ctx.font = `600 ${isWide ? 22 : 26}px ${SANS}`;
  ctx.fillText("Humanity Curve", contentX + logoSize + 14, cursorY + logoSize * 0.68);

  // Phase 10 Part B (Issue #2) & WP11 + WP16.1: "Unverified data" ribbon on pending or AI-built custom datasets,
  // OR green "✓ Data-checked" seal (#1F7A4D) on curated preset cards and verified take/split cards
  const hasPendingDataset = trends
    .filter((t) => story.trendIds.includes(t.id))
    .some((t) => t.status === "pending" || Boolean(t.isCustom));
  if (hasPendingDataset) {
    const badgeText = "Unverified data";
    ctx.font = `600 ${isWide ? 15 : 17}px ${SANS}`;
    const tw = ctx.measureText(badgeText).width;
    const bw = tw + 24;
    const bh = isWide ? 28 : 32;
    const bx = contentX + contentW - bw;
    const by = cursorY + (logoSize - bh) / 2;
    ctx.save();
    drawRoundedRect(ctx, bx, by, bw, bh, bh / 2);
    ctx.fillStyle = "#FEF3C7";
    ctx.fill();
    ctx.strokeStyle = "#F59E0B";
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.fillStyle = "#92400E";
    ctx.textAlign = "center";
    ctx.fillText(badgeText, bx + bw / 2, by + bh * 0.67);
    ctx.restore();
  } else if (
    shouldShowCardDataCheckedSeal({
      story,
      hasPendingDataset,
      takeOverlay,
      splitTakeOverlay,
    })
  ) {
    const badgeText = "✓ Data-checked";
    ctx.font = `600 ${isWide ? 16 : 19}px ${SANS}`;
    ctx.save();
    ctx.fillStyle = "#1F7A4D";
    ctx.textAlign = "right";
    ctx.fillText(badgeText, contentX + contentW, cursorY + logoSize * 0.68);
    ctx.restore();
  }

  cursorY += logoSize + (isWide ? 22 : 36);

  // 3. Editorial Serif Hook OR Signed Take Quote OR WP11 Split Card (2 opposing takes)
  if (splitTakeOverlay) {
    const colGap = isWide ? 36 : 40;
    const colW = (contentW - colGap) / 2;
    const leftX = contentX;
    const rightX = contentX + colW + colGap;
    const labelSize = isWide ? 14 : 18;
    const authorSize = isWide ? 15 : 19;

    const fitSplitQuote = (q: string) => {
      const quoted = `“${q.trim()}”`;
      let sz = isWide ? 24 : 30;
      const floor = isWide ? 18 : 22;
      const maxL = isWide ? 4 : 6;
      let lines = wrapAllWords(quoted, colW, (s) => {
        ctx.font = `italic 500 ${sz}px ${SERIF}`;
        return ctx.measureText(s).width;
      });
      while (lines.length > maxL && sz > floor) {
        sz = Math.max(floor, sz - 2);
        lines = wrapAllWords(quoted, colW, (s) => {
          ctx.font = `italic 500 ${sz}px ${SERIF}`;
          return ctx.measureText(s).width;
        });
      }
      return { sz, lines };
    };

    const leftFit = fitSplitQuote(splitTakeOverlay.left.quote);
    const rightFit = fitSplitQuote(splitTakeOverlay.right.quote);
    const sharedQuoteSize = Math.min(leftFit.sz, rightFit.sz);
    const leftLines = wrapAllWords(`“${splitTakeOverlay.left.quote.trim()}”`, colW, (s) => {
      ctx.font = `italic 500 ${sharedQuoteSize}px ${SERIF}`;
      return ctx.measureText(s).width;
    });
    const rightLines = wrapAllWords(`“${splitTakeOverlay.right.quote.trim()}”`, colW, (s) => {
      ctx.font = `italic 500 ${sharedQuoteSize}px ${SERIF}`;
      return ctx.measureText(s).width;
    });
    const qLineH = Math.round(sharedQuoteSize * 1.2);
    const topStart = cursorY;

    // Left (Hope) column
    ctx.textAlign = "left";
    ctx.font = `700 ${labelSize}px ${SANS}`;
    ctx.fillStyle = "#1F7A4D";
    ctx.fillText(
      (splitTakeOverlay.left.stanceLabel || "HOPE").toUpperCase(),
      leftX,
      topStart + labelSize
    );
    let lyCol = topStart + labelSize + 12;
    ctx.font = `italic 500 ${sharedQuoteSize}px ${SERIF}`;
    ctx.fillStyle = palette.textPrimary;
    for (const line of leftLines) {
      lyCol += qLineH;
      ctx.fillText(line, leftX, lyCol);
    }
    lyCol += authorSize + 10;
    ctx.font = `600 ${authorSize}px ${SANS}`;
    ctx.fillStyle = palette.textSecondary;
    ctx.fillText(`— ${splitTakeOverlay.left.authorName}`, leftX, lyCol);

    // Right (Worry) column
    ctx.font = `700 ${labelSize}px ${SANS}`;
    ctx.fillStyle = palette.accent;
    ctx.fillText(
      (splitTakeOverlay.right.stanceLabel || "WORRY").toUpperCase(),
      rightX,
      topStart + labelSize
    );
    let ryCol = topStart + labelSize + 12;
    ctx.font = `italic 500 ${sharedQuoteSize}px ${SERIF}`;
    ctx.fillStyle = palette.textPrimary;
    for (const line of rightLines) {
      ryCol += qLineH;
      ctx.fillText(line, rightX, ryCol);
    }
    ryCol += authorSize + 10;
    ctx.font = `600 ${authorSize}px ${SANS}`;
    ctx.fillStyle = palette.textSecondary;
    ctx.fillText(`— ${splitTakeOverlay.right.authorName}`, rightX, ryCol);

    // Center hairline divider between opposing takes
    const bottomCol = Math.max(lyCol, ryCol);
    ctx.strokeStyle = palette.cardBorder;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(contentX + colW + colGap / 2, topStart + 4);
    ctx.lineTo(contentX + colW + colGap / 2, bottomCol + 4);
    ctx.stroke();

    cursorY = bottomCol + (isWide ? 16 : 24);
  } else {
  const rawStoryHeadline = (story.headline || story.hook || "").trim();
  const displayHookText = takeOverlay
    ? `“${takeOverlay.quote}”`
    : story.personalHeadline && rawStoryHeadline
      ? `“${rawStoryHeadline.replace(/^["“”]+|["“”]+$/g, "")}”`
      : rawStoryHeadline;
  const hookFontStyle = takeOverlay || story.personalHeadline ? "italic 500" : "500";
  let hookFontSize = isWide ? 40 : format === "story" ? 64 : format === "square" ? 54 : 62;
  let hookLines: string[];

  if (takeOverlay) {
    const fitted = fitTakeQuoteLayout({
      text: displayHookText,
      format,
      contentW,
      measureAtSize: (s, sz) => {
        ctx.font = `${hookFontStyle} ${sz}px ${SERIF}`;
        return ctx.measureText(s).width;
      },
    });
    hookFontSize = fitted.fontSize;
    hookLines = fitted.lines;
    ctx.font = `${hookFontStyle} ${hookFontSize}px ${SERIF}`;
  } else {
    ctx.font = `${hookFontStyle} ${hookFontSize}px ${SERIF}`;
    hookLines = wrapTextLines(ctx, displayHookText, contentW, 4);
    if (hookLines.length > (isWide ? 2 : 3)) {
      hookFontSize = Math.round(hookFontSize * 0.84);
      ctx.font = `${hookFontStyle} ${hookFontSize}px ${SERIF}`;
      hookLines = wrapTextLines(ctx, displayHookText, contentW, isWide ? 2 : 3);
    }
  }

  const hookLineH = Math.round(hookFontSize * 1.16);
  if (timelineFrame && !takeOverlay && !splitTakeOverlay) {
    // Phase 17 Part D: Word-by-word fade + key-number count-up driven by cardTimeline.ts
    ctx.textAlign = "left";
    ctx.font = `${hookFontStyle} ${hookFontSize}px ${SERIF}`;
    const spaceW = ctx.measureText(" ").width;
    let wx = contentX;
    let wy = cursorY + hookLineH;
    for (const w of timelineFrame.headlineWords) {
      const ww = ctx.measureText(w.text).width;
      if (wx + ww > contentX + contentW && wx > contentX) {
        wx = contentX;
        wy += hookLineH;
      }
      if (w.opacity > 0.01) {
        ctx.save();
        ctx.globalAlpha = w.opacity;
        ctx.fillStyle = palette.textPrimary;
        ctx.fillText(w.text, wx, wy);
        ctx.restore();
      }
      wx += ww + spaceW;
    }
    cursorY = wy;
  } else if (typeof hookElapsedMs === "number") {
    // Word-by-word fade + 4px rise + multiplier count-up + accent underline
    const motion = computeHookMotionFrame(displayHookText, hookElapsedMs, false);
    ctx.textAlign = "left";
    ctx.font = `${hookFontStyle} ${hookFontSize}px ${SERIF}`;
    const spaceW = ctx.measureText(" ").width;
    let wx = contentX;
    let wy = cursorY + hookLineH;
    for (const w of motion.words) {
      const ww = ctx.measureText(w.text).width;
      if (wx + ww > contentX + contentW && wx > contentX) {
        wx = contentX;
        wy += hookLineH;
      }
      ctx.save();
      ctx.globalAlpha = w.opacity;
      ctx.fillStyle = palette.textPrimary;
      ctx.fillText(w.text, wx, wy + w.translateY * 1.5);
      if (w.isUnderlinePhrase && motion.underlineProgress > 0.02) {
        ctx.fillStyle = palette.accent;
        ctx.fillRect(
          wx,
          wy + 8,
          ww * motion.underlineProgress,
          3.5
        );
      }
      ctx.restore();
      wx += ww + spaceW;
    }
    cursorY = wy;
  } else {
    ctx.textAlign = "left";
    ctx.fillStyle = palette.textPrimary;
    for (const line of hookLines) {
      cursorY += hookLineH;
      ctx.fillText(line, contentX, cursorY);
    }
  }

  // Signed take or personal visitor headline attribution line directly under quote (#4)
  if (takeOverlay) {
    cursorY += isWide ? 10 : 14;
    const authorSize = isWide ? 18 : format === "story" ? 28 : 24;
    ctx.font = `600 ${authorSize}px ${SANS}`;
    ctx.fillStyle = palette.textPrimary;
    const handlePart = takeOverlay.authorHandle
      ? ` @${takeOverlay.authorHandle.replace(/^@+/, "")}`
      : "";
    cursorY += authorSize;
    ctx.fillText(`— ${takeOverlay.authorName}${handlePart}`, contentX, cursorY);
  } else if (story.personalHeadline) {
    cursorY += isWide ? 8 : 12;
    const authorSize = isWide ? 17 : format === "story" ? 24 : 22;
    ctx.font = `500 ${authorSize}px ${SANS}`;
    ctx.fillStyle = palette.textSecondary;
    cursorY += authorSize;
    ctx.fillText(`— ${story.headlineAuthor || "Reader's take"}`, contentX, cursorY);
  }

  cursorY += isWide ? 14 : 26;
  }

  // 4. Dedicated Native Chart Layout for This Exact Aspect Ratio
  const footerH = isOg ? 24 : isWide ? 62 : isStory916 ? 186 : 148;
  const chartBoxTop = cursorY;
  const chartBoxBottom = cardY + cardH - footerH;
  const chartBoxH = Math.max(220, chartBoxBottom - chartBoxTop);

  const orderedIds = story.accentTrendId
    ? [
        story.accentTrendId,
        ...story.trendIds.filter((id) => id !== story.accentTrendId),
      ]
    : story.trendIds;

  const activeTrends = orderedIds
    .map((id) => trends.find((t) => t.id === id))
    .filter((t): t is Trend => Boolean(t));

  const timeWin = getTimeWindow(story.timeWindow);
  const maxYbp =
    overrideMaxYbp && overrideMaxYbp >= 5 ? overrideMaxYbp : timeWin.maxYbp;

  const pinnedIds =
    story.pinnedTrendIds.length > 0
      ? story.pinnedTrendIds.slice(0, spec.maxRails)
      : activeTrends.slice(0, spec.maxRails).map((t) => t.id);

  const axisFontSize = isWide ? 16 : 21;
  const badgeFontSize = isWide ? 15 : 20;

  const railW = isWide ? 84 : 112;
  const padLeft = isWide ? 96 : 116;
  const padRight = isWide ? 24 : 18;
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
  let primaryCanvasPts: Array<{ x: number; y: number }> = [];

  if (activeTrends.length > 0) {
    const scaleProfile = resolveSmartScaleProfile({
      activeTrends,
      maxYbp,
      yMode: story.yMode,
      scaleOverride: story.scaleMode ?? "auto",
    });
    const scales = computeYScales({
      activeTrends,
      yMode: story.yMode,
      pinnedTrendIds: pinnedIds,
      yRatio: story.yRatio,
      layout,
      yOffsets: story.yOffsets,
      theme: story.theme,
      yAxisKind: scaleProfile.yAxisKind,
      overrideYMax,
    });

    const canonicalKeyMoment = resolveStoryKeyMoment(story, activeTrends, maxYbp);
    const keyMoment = canonicalKeyMoment
      ? { label: canonicalKeyMoment.label, ybp: canonicalKeyMoment.ybp }
      : findKeyMomentTick(activeTrends, maxYbp);
    const xTicks =
      scaleProfile.xAxisKind === "linear"
        ? computeCalmXAxisTicks({
            maxYbp,
            p: story.p,
            layout,
            keyMomentTick: keyMoment,
            isMobile: false,
            scaleProfile,
          }).map((ct) => ({
            label: ct.label,
            ybp: 1,
            tx: ct.x,
            lx: ct.x,
            ly: layout.height - layout.padBottom + 18,
            isHighlight: Boolean(ct.accent),
            staggered: false,
          }))
        : computeXAxisTicks(
            story.p,
            layout,
            false,
            maxYbp,
            keyMoment?.label ?? null
          );

    const tlAxesAlpha = timelineFrame ? timelineFrame.axesOpacity : 1;
    const tlAxisLabelsAlpha = timelineFrame ? timelineFrame.axisLabelsOpacity : 1;

    // Subtle logarithmic minor gridlines when Y-axis is logarithmic
    if (tlAxesAlpha > 0.01 && scales.yAxisKind === "log" && scales.minorGridYs.length > 0) {
      ctx.save();
      ctx.strokeStyle = palette.gridRule;
      ctx.globalAlpha = 0.35 * tlAxesAlpha;
      ctx.lineWidth = 1;
      ctx.setLineDash([4, 5]);
      for (const my of scales.minorGridYs) {
        ctx.beginPath();
        ctx.moveTo(plotLeft, oy + my);
        ctx.lineTo(plotRight, oy + my);
        ctx.stroke();
      }
      ctx.restore();
    }

    // Calm Horizontal Hairline Grid (era bands & red Last 100 Years band removed per Part D)
    if (tlAxesAlpha > 0.01) {
      for (const tk of scales.gridLines) {
        ctx.save();
        ctx.globalAlpha = tlAxesAlpha;
        ctx.strokeStyle = palette.gridRule;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(plotLeft, oy + tk.y);
        ctx.lineTo(plotRight, oy + tk.y);
        ctx.stroke();
        ctx.restore();
      }

      // Bottom X-axis baseline rule
      ctx.save();
      ctx.globalAlpha = tlAxesAlpha;
      ctx.strokeStyle = palette.cardBorder;
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(plotLeft, plotBottom);
      ctx.lineTo(plotRight, plotBottom);
      ctx.stroke();
      ctx.restore();
    }

    // Optional Phase 8 "Your lifetime" subtle band when active
    if (logAlpha > 0.01 && lifetimeBirthYear && lifetimeBirthYear >= 1900) {
      ctx.save();
      ctx.globalAlpha = logAlpha;
      const xPres = xScaleSmart(1, story.p, layout, maxYbp, scaleProfile);
      const lifeYbp = yearsSinceYear(lifetimeBirthYear);
      const lifeX = Math.max(
        layout.padLeft,
        xScaleSmart(lifeYbp, story.p, layout, maxYbp, scaleProfile)
      );
      const lifeW = Math.max(12, xPres - lifeX);

      ctx.fillStyle = palette.accent;
      ctx.globalAlpha = 0.07 * logAlpha;
      ctx.fillRect(ox + lifeX, plotTop, lifeW, plotH);

      ctx.globalAlpha = 0.7 * logAlpha;
      ctx.strokeStyle = palette.accent;
      ctx.lineWidth = 1.8;
      ctx.setLineDash([6, 4]);
      ctx.beginPath();
      ctx.moveTo(ox + lifeX, plotTop);
      ctx.lineTo(ox + lifeX, plotBottom);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.textAlign = lifeW < 150 ? "right" : "center";
      ctx.fillStyle = palette.accent;
      ctx.font = `600 ${isWide ? 13 : 16}px ${SANS}`;
      ctx.fillText(
        `Your lifetime (${lifetimeBirthYear}–Today)`,
        lifeW < 150 ? plotRight - 8 : ox + lifeX + lifeW / 2,
        plotTop + (isWide ? 22 : 28)
      );
      ctx.restore();
    }

    // #8: Plain unit label next to top of Y-axis visible from 0.4s onward (matching live SVG)
    const yUnitLabel = formatPrimaryYAxisUnit(activeTrends, story.yMode);
    if (yUnitLabel && logAlpha * tlAxesAlpha > 0.01) {
      ctx.save();
      ctx.globalAlpha = logAlpha * tlAxesAlpha;
      ctx.fillStyle = palette.textSecondary;
      ctx.font = `500 ${isWide ? 14 : 18}px ${MONO}`;
      ctx.textAlign = "right";
      ctx.fillText(yUnitLabel, plotLeft - 14, Math.max(oy + 18, plotTop - 12));
      ctx.restore();
    }

    // Calm Left Y-Axis Labels (primary rail only; hidden during 0.4–0.8s axes-only fade)
    if (logAlpha * tlAxisLabelsAlpha > 0.01) {
      ctx.save();
      ctx.globalAlpha = logAlpha * tlAxisLabelsAlpha;
      if (story.yMode === "multi") {
        const primaryRail = scales.leftRails[0];
        if (primaryRail) {
          let prevLabelY = Infinity;
          for (const tk of primaryRail.ticks) {
            if (Math.abs(prevLabelY - tk.y) < axisFontSize * 1.45) continue;
            prevLabelY = tk.y;
            ctx.fillStyle = palette.textSecondary;
            drawPowerText(
              ctx,
              tk.label,
              plotLeft - 14,
              oy + tk.y + axisFontSize * 0.35,
              "right",
              axisFontSize,
              "400",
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

    // X-Axis ticks (Log scale) — always marks the canonical story key year
    if (logAlpha * tlAxisLabelsAlpha > 0.01) {
      ctx.save();
      ctx.globalAlpha = logAlpha * tlAxisLabelsAlpha;

      const cardTicks = [...xTicks];
      if (keyMoment && scaleProfile.xAxisKind !== "linear") {
        const keyTx = xScaleSmart(keyMoment.ybp, story.p, layout, maxYbp, scaleProfile);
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
        if (timelineFrame && !timelineFrame.reducedMotion) {
          const tickFrac = Math.max(0, Math.min(1, (ox + tk.tx - plotLeft) / Math.max(1, plotW)));
          if (!timelineFrame.mainCurveVisible || timelineFrame.mainDrawProgress < tickFrac) {
            return;
          }
        }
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

    // Project curves & points (interpolating Linear -> Smart Scale via morphT)
    const seriesPaths = activeTrends.map((trend) => {
      const yFn = scales.yMapByTrend.get(trend.id);
      const pts: RenderedPoint[] = trend.points.map((pt, pointIndex) => {
        const smartX = xScaleSmart(
          pt.yearsBeforePresent,
          story.p,
          layout,
          maxYbp,
          scaleProfile
        );
        const smartY = yFn ? yFn(pt.value) : layout.height - layout.padBottom;
        const x =
          morphT >= 0.999
            ? smartX
            : lerp(
                xScaleLinear(
                  pt.yearsBeforePresent,
                  layout,
                  scaleProfile.xAxisKind === "linear"
                    ? scaleProfile.linearStartYbp
                    : maxYbp
                ),
                smartX,
                morphT
              );
        const y =
          morphT >= 0.999
            ? smartY
            : lerp(yScaleLinear(pt.value, trend, layout), smartY, morphT);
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
    primaryCanvasPts =
      seriesPaths[0]?.pts.map((pt) => ({ x: ox + pt.x, y: oy + pt.y })) ?? [];

    // Draw calm editorial curves (with optional Phase A area gradient, vertical inflection divider & Phase 17 Part D timeline)
    const effectiveMainDraw = timelineFrame
      ? timelineFrame.mainCurveVisible
        ? timelineFrame.mainDrawProgress
        : 0
      : Math.max(0, Math.min(1, drawProgress));
    const effectiveSecondaryDraw = timelineFrame
      ? timelineFrame.secondaryVisible
        ? timelineFrame.secondaryDrawProgress
        : 0
      : effectiveMainDraw;
    const clampedDraw = effectiveMainDraw;
    const drawHeadX = plotLeft + clampedDraw * plotW;
    const isDrawingPhase = timelineFrame
      ? !timelineFrame.reducedMotion && timelineFrame.mainCurveVisible && clampedDraw < 0.999
      : clampedDraw < 0.999;
    const inflection = story.inflection ?? null;
    const inflectionX =
      inflection && logAlpha > 0.01
        ? ox + xScaleSmart(inflection.ybp, story.p, layout, maxYbp, scaleProfile)
        : null;
    const showInflection =
      inflection !== null &&
      inflectionX !== null &&
      inflectionX > plotLeft + 16 &&
      inflectionX < plotRight - 10 &&
      (!timelineFrame || timelineFrame.keyMomentReached) &&
      (!isDrawingPhase || drawHeadX >= inflectionX - 4);

    let inflectionExcludeBox: { x: number; y: number; w: number; h: number } | null = null;
    if (showInflection && inflection && inflectionX !== null) {
      ctx.save();
      ctx.globalAlpha = logAlpha;
      ctx.strokeStyle = isLight ? "rgba(91, 97, 107, 0.45)" : "rgba(167, 176, 190, 0.42)";
      ctx.lineWidth = 1.6;
      ctx.setLineDash([6, 6]);
      ctx.beginPath();
      ctx.moveTo(inflectionX, plotTop + 4);
      ctx.lineTo(inflectionX, plotBottom);
      ctx.stroke();
      ctx.setLineDash([]);

      // Editorial italic label beside the inflection divider (placed cleanly below top-right endpoint zone)
      const labelFont = isWide ? 15 : 19;
      ctx.font = `italic 500 ${labelFont}px ${SERIF}`;
      ctx.fillStyle = palette.textSecondary;
      const placeLeft = inflectionX > plotLeft + plotW * 0.48;
      ctx.textAlign = placeLeft ? "right" : "left";
      const infLabelX = placeLeft ? inflectionX - 14 : inflectionX + 14;
      const nearRightEdge = inflectionX > plotRight - plotW * 0.25;
      const infBaseY = nearRightEdge ? plotTop + 56 : plotTop + 26;
      const infLines = wrapAllWords(
        inflection.label,
        Math.min(260, plotW * 0.44),
        (s) => ctx.measureText(s).width
      ).slice(0, 2);
      let maxInfW = 0;
      infLines.forEach((line, idx) => {
        maxInfW = Math.max(maxInfW, ctx.measureText(line).width);
        ctx.fillText(line, infLabelX, infBaseY + idx * (labelFont + 5));
      });
      const infBoxH = infLines.length * (labelFont + 5) + 12;
      inflectionExcludeBox = {
        x: (placeLeft ? infLabelX - maxInfW : infLabelX) - ox - 10,
        y: infBaseY - labelFont - oy - 6,
        w: maxInfW + 20,
        h: infBoxH,
      };
      ctx.restore();
    }

    seriesPaths.forEach(({ pts }, seriesIdx) => {
      const seriesDraw = seriesIdx === 0 ? effectiveMainDraw : effectiveSecondaryDraw;
      if (seriesDraw <= 0.001) return;
      const seriesClipW =
        seriesDraw < 0.999 ? Math.max(4, seriesDraw * plotW + 10) : plotW + 24;
      ctx.save();
      ctx.beginPath();
      ctx.rect(plotLeft - 12, plotTop - 12, seriesClipW, plotH + 24);
      ctx.clip();

      const seriesColor = getCalmSeriesColor(seriesIdx, isLight ? "light" : "dark");
      const useAreaFill =
        seriesIdx === 0 && (Boolean(story.showAreaFill) || !isLight) && pts.length >= 2;
      if (useAreaFill) {
        ctx.save();
        const grad = ctx.createLinearGradient(0, plotTop, 0, plotBottom);
        if (isLight) {
          grad.addColorStop(0, "rgba(194, 65, 12, 0.13)");
          grad.addColorStop(1, "rgba(194, 65, 12, 0.0)");
        } else if (inflection?.shiftRegimeColor) {
          grad.addColorStop(0, "rgba(96, 165, 250, 0.22)");
          grad.addColorStop(1, "rgba(13, 16, 23, 0.0)");
        } else {
          grad.addColorStop(0, "rgba(249, 115, 22, 0.24)");
          grad.addColorStop(1, "rgba(13, 16, 23, 0.0)");
        }
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.moveTo(ox + pts[0].x, plotBottom);
        pts.forEach((pt) => {
          ctx.lineTo(ox + pt.x, oy + pt.y);
        });
        ctx.lineTo(ox + pts[pts.length - 1].x, plotBottom);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }

      const useRegimeSplit =
        seriesIdx === 0 &&
        Boolean(inflection?.shiftRegimeColor) &&
        inflectionX !== null;

      if (useRegimeSplit && inflectionX !== null) {
        const preColor = ed.preInflectionCurve;
        const strokeW = isWide ? 4.4 : 5.4;
        // Pre-inflection calm segment
        ctx.save();
        ctx.beginPath();
        ctx.rect(plotLeft - 12, plotTop - 12, Math.max(0, inflectionX - plotLeft + 12), plotH + 24);
        ctx.clip();
        ctx.strokeStyle = preColor;
        ctx.lineWidth = strokeW;
        ctx.lineJoin = "round";
        ctx.lineCap = "round";
        ctx.beginPath();
        pts.forEach((pt, idx) => {
          if (idx === 0) ctx.moveTo(ox + pt.x, oy + pt.y);
          else ctx.lineTo(ox + pt.x, oy + pt.y);
        });
        ctx.stroke();
        ctx.restore();

        // Post-inflection high-contrast accent segment
        ctx.save();
        ctx.beginPath();
        ctx.rect(inflectionX, plotTop - 12, Math.max(0, plotRight - inflectionX + 16), plotH + 24);
        ctx.clip();
        ctx.strokeStyle = seriesColor;
        ctx.lineWidth = strokeW;
        ctx.lineJoin = "round";
        ctx.lineCap = "round";
        ctx.beginPath();
        pts.forEach((pt, idx) => {
          if (idx === 0) ctx.moveTo(ox + pt.x, oy + pt.y);
          else ctx.lineTo(ox + pt.x, oy + pt.y);
        });
        ctx.stroke();
        ctx.restore();
      } else {
        ctx.save();
        ctx.strokeStyle = seriesColor;
        ctx.lineWidth = seriesIdx === 0 ? (isWide ? 4.4 : 5.4) : (isWide ? 2.6 : 3.2);
        ctx.lineJoin = "round";
        ctx.lineCap = "round";
        ctx.beginPath();
        pts.forEach((pt, idx) => {
          if (idx === 0) ctx.moveTo(ox + pt.x, oy + pt.y);
          else ctx.lineTo(ox + pt.x, oy + pt.y);
        });
        ctx.stroke();
        ctx.restore();
      }
      ctx.restore();
    });

    // Optional Phase 8 + WP16.1 "Guess the curve" prediction dashed line morphing into truth
    if (guessOverlay && guessOverlay.guessPoints.length >= 2) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(
        plotLeft - 12,
        plotTop - 12,
        isDrawingPhase ? Math.max(6, drawHeadX - plotLeft + 14) : plotW + 24,
        plotH + 24
      );
      ctx.clip();
      const yFn = scales.yMapByTrend.get(guessOverlay.trendId);
      const targetTrend = activeTrends.find((t) => t.id === guessOverlay.trendId);
      const mT =
        typeof guessMorphT === "number"
          ? Math.max(0, Math.min(1, guessMorphT))
          : 0;
      const sampleTrueVal = (ybp: number): number | null => {
        if (!targetTrend || targetTrend.points.length < 2) return null;
        const pts = targetTrend.points;
        if (ybp >= pts[0].yearsBeforePresent) return pts[0].value;
        if (ybp <= pts[pts.length - 1].yearsBeforePresent) return pts[pts.length - 1].value;
        for (let i = 1; i < pts.length; i++) {
          const a = pts[i - 1];
          const b = pts[i];
          if (ybp <= a.yearsBeforePresent && ybp >= b.yearsBeforePresent) {
            const span = Math.max(1e-6, a.yearsBeforePresent - b.yearsBeforePresent);
            const frac = (a.yearsBeforePresent - ybp) / span;
            const logA = Math.log10(Math.max(1e-12, a.value));
            const logB = Math.log10(Math.max(1e-12, b.value));
            return Math.pow(10, lerp(logA, logB, frac));
          }
        }
        return null;
      };

      if (yFn) {
        ctx.save();
        ctx.strokeStyle = "#F59E0B";
        ctx.lineWidth = isWide ? 4 : 5;
        ctx.setLineDash([12, 8]);
        ctx.lineCap = "round";
        ctx.lineJoin = "round";
        ctx.beginPath();
        let lastGx = 0;
        let lastGy = 0;
        guessOverlay.guessPoints.forEach((gpt, idx) => {
          const gx = ox + xScaleSmart(gpt.yearsBeforePresent, story.p, layout, maxYbp, scaleProfile);
          const rawGy = oy + yFn(gpt.value);
          const trueVal = mT > 0 ? sampleTrueVal(gpt.yearsBeforePresent) : null;
          const trueGy = trueVal !== null ? oy + yFn(trueVal) : rawGy;
          const gy = lerp(rawGy, trueGy, mT);
          lastGx = gx;
          lastGy = gy;
          if (idx === 0) ctx.moveTo(gx, gy);
          else ctx.lineTo(gx, gy);
        });
        ctx.stroke();

        ctx.setLineDash([]);
        ctx.fillStyle = "#F59E0B";
        ctx.beginPath();
        ctx.arc(lastGx, lastGy, 7, 0, Math.PI * 2);
        ctx.fill();

        ctx.font = `700 ${isWide ? 14 : 18}px ${SANS}`;
        ctx.textAlign = "right";
        ctx.fillText(
          mT > 0.75 ? "Your guess → Reality" : "My guess",
          lastGx - 14,
          Math.max(plotTop + 24, lastGy - 10)
        );
        ctx.restore();
      }
      ctx.restore();
    }

    // WP16.1 Crossover template: vermilion pulse ring & badge at overtake/highlight year
    if (crossoverPulse && crossoverPulse.pulseT > 0.01 && seriesPaths[0]) {
      const cx = ox + xScaleSmart(crossoverPulse.ybp, story.p, layout, maxYbp, scaleProfile);
      const primaryPts = seriesPaths[0].pts;
      let cy = plotTop + plotH * 0.5;
      for (let i = 1; i < primaryPts.length; i++) {
        const a = primaryPts[i - 1];
        const b = primaryPts[i];
        if (cx >= ox + a.x && cx <= ox + b.x) {
          const segT = b.x > a.x ? (cx - (ox + a.x)) / (b.x - a.x) : 0;
          cy = lerp(oy + a.y, oy + b.y, segT);
          break;
        }
      }
      const pT = Math.max(0, Math.min(1, crossoverPulse.pulseT));
      ctx.save();
      ctx.strokeStyle = palette.accent;
      ctx.globalAlpha = Math.max(0.15, (1 - pT * 0.6) * 0.55);
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.arc(cx, cy, (isWide ? 14 : 18) + pT * (isWide ? 24 : 34), 0, Math.PI * 2);
      ctx.stroke();

      ctx.globalAlpha = 1;
      ctx.fillStyle = palette.accent;
      ctx.beginPath();
      ctx.arc(cx, cy, isWide ? 7 : 9, 0, Math.PI * 2);
      ctx.fill();

      ctx.font = `700 ${isWide ? 15 : 19}px ${MONO}`;
      const pillTxt = crossoverPulse.label;
      const pw = ctx.measureText(pillTxt).width + 26;
      const ph = isWide ? 30 : 36;
      const px = Math.min(plotRight - pw - 6, Math.max(plotLeft + 6, cx - pw / 2));
      const py = Math.max(plotTop + 10, cy - ph - 18);
      drawRoundedRect(ctx, px, py, pw, ph, ph / 2);
      ctx.fillStyle = palette.accent;
      ctx.fill();
      ctx.fillStyle = "#FFFFFF";
      ctx.textAlign = "center";
      ctx.fillText(pillTxt, px + pw / 2, py + ph * 0.66);
      ctx.restore();
    }

    // WP16.1 Then vs Now template: two crisp editorial comparison panels + counting multiplier
    if (thenVsNowOverlay) {
      const gap = isWide ? 14 : 20;
      const panelH = isWide ? 78 : 108;
      const panelW = (contentW - gap) / 2;
      const panelY = plotTop + 8;
      const tAlpha = Math.max(0.15, Math.min(1, thenVsNowOverlay.revealT));

      ctx.save();
      // Left panel: THEN
      drawRoundedRect(ctx, contentX, panelY, panelW, panelH, 16);
      ctx.fillStyle = "rgba(255, 255, 255, 0.94)";
      ctx.fill();
      ctx.strokeStyle = palette.cardBorder;
      ctx.lineWidth = 1.5;
      ctx.stroke();

      ctx.textAlign = "left";
      ctx.fillStyle = palette.textSecondary;
      ctx.font = `600 ${isWide ? 13 : 16}px ${SANS}`;
      ctx.fillText(
        `THEN · ${thenVsNowOverlay.thenYearLabel}`,
        contentX + 18,
        panelY + (isWide ? 26 : 34)
      );
      ctx.fillStyle = palette.textPrimary;
      ctx.font = `700 ${isWide ? 24 : 34}px ${MONO}`;
      ctx.fillText(
        thenVsNowOverlay.thenValueLabel,
        contentX + 18,
        panelY + (isWide ? 60 : 80)
      );

      // Right panel: TODAY + counting multiplier
      const rightX = contentX + panelW + gap;
      ctx.globalAlpha = tAlpha;
      drawRoundedRect(ctx, rightX, panelY, panelW, panelH, 16);
      ctx.fillStyle = "rgba(255, 255, 255, 0.96)";
      ctx.fill();
      ctx.strokeStyle = palette.accent;
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.fillStyle = palette.accent;
      ctx.font = `700 ${isWide ? 13 : 16}px ${SANS}`;
      ctx.fillText(
        `TODAY · ${thenVsNowOverlay.nowYearLabel}`,
        rightX + 18,
        panelY + (isWide ? 26 : 34)
      );
      ctx.fillStyle = palette.textPrimary;
      ctx.font = `700 ${isWide ? 22 : 30}px ${MONO}`;
      ctx.fillText(
        thenVsNowOverlay.nowValueLabel,
        rightX + 18,
        panelY + (isWide ? 60 : 80)
      );
      // Multiplier badge in top-right of TODAY panel
      ctx.textAlign = "right";
      ctx.fillStyle = palette.accent;
      ctx.font = `700 ${isWide ? 20 : 28}px ${MONO}`;
      ctx.fillText(
        thenVsNowOverlay.multiplierLabel,
        rightX + panelW - 18,
        panelY + (isWide ? 60 : 80)
      );
      ctx.restore();
    }

    // P0 Draw & Spike: live active tip dot + key-year pulse ring while drawing
    if (isDrawingPhase && seriesPaths[0] && seriesPaths[0].pts.length >= 2) {
      const primaryPts = seriesPaths[0].pts;
      let headY: number | null = null;
      for (let i = 1; i < primaryPts.length; i++) {
        const a = primaryPts[i - 1];
        const b = primaryPts[i];
        const ax = ox + a.x;
        const bx = ox + b.x;
        if (drawHeadX >= ax && drawHeadX <= bx) {
          const segT = bx > ax ? (drawHeadX - ax) / (bx - ax) : 0;
          headY = lerp(oy + a.y, oy + b.y, segT);
          break;
        }
      }
      if (headY === null) {
        const first = primaryPts[0];
        const last = primaryPts[primaryPts.length - 1];
        headY = drawHeadX <= ox + first.x ? oy + first.y : oy + last.y;
      }

      ctx.save();
      if (yearCounterHighlight) {
        ctx.strokeStyle = palette.accent;
        ctx.globalAlpha = 0.28;
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.arc(drawHeadX, headY, isWide ? 16 : 22, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
      ctx.fillStyle = palette.accent;
      ctx.beginPath();
      ctx.arc(drawHeadX, headY, isWide ? 7 : 9, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = palette.cardBg;
      ctx.lineWidth = 3;
      ctx.stroke();
      ctx.restore();
    }

    // Calm editorial cards omit the old "On a normal chart" inset box (matching docs/design/v1-card.png)
    // so the key-moment callout (e.g. Aug 1945 / Atomic Bomb) has generous breathing room.
    const drawnCalloutRects: Array<{ x: number; y: number; w: number; h: number }> = [];
    void drawnCalloutRects;

    // Calm Single Key-Moment Annotation + Inline Endpoint Labels (matching docs/design/v1-card.png)
    if (logAlpha > 0.01) {
      ctx.save();
      ctx.globalAlpha = logAlpha;

      // Phase A: Multi-milestone vertical/angled leader stems OR canonical single key-moment callout
      const primarySeries = seriesPaths[0];
      if (primarySeries && primarySeries.pts.length >= 2) {
        const inlineEndpoints = computeInlineEndpointLabels({
          seriesPaths,
          layout,
          isMobile: isWide,
        });

        if (story.showMilestoneStems) {
          const stemFontSize = isWide ? 16 : 20;
          const primaryLatest = primarySeries.pts[primarySeries.pts.length - 1];
          const extraExcludeBoxes = [
            ...inlineEndpoints.map((e) => ({
              x: e.box.x - 16,
              y: e.box.y - 12,
              w: e.box.w + 32,
              h: e.box.h + 24,
            })),
            ...(primaryLatest
              ? [
                  {
                    x: layout.width - layout.padRight - 220,
                    y: Math.max(layout.padTop, primaryLatest.y - 44),
                    w: 226,
                    h: 58,
                  },
                ]
              : []),
            ...(inflectionExcludeBox ? [inflectionExcludeBox] : []),
          ];
          const stems = computeMilestoneStems({
            primaryPts: primarySeries.pts,
            layout,
            isMobile: isWide,
            inflectionYbp: story.inflection?.ybp ?? null,
            endpointBoxes: extraExcludeBoxes,
            maxCount: isWide ? 4 : 5,
            charWidth: isWide ? 9.5 : 11.8,
            boxHeight: isWide ? 22 : 28,
          });
          for (const st of stems) {
            const px = ox + st.px;
            const py = oy + st.py;
            if (isDrawingPhase && drawHeadX < px - 4) continue;

            // Smooth pop-in alpha as the drawing head sweeps past each milestone
            const popAlpha = isDrawingPhase
              ? Math.min(1, Math.max(0.15, (drawHeadX - px + 4) / 38))
              : 1;
            const dotColor =
              story.inflection?.shiftRegimeColor && !st.isPostInflection
                ? ed.preInflectionCurve
                : palette.accent;

            ctx.save();
            ctx.globalAlpha = logAlpha * popAlpha;

            // Crisp leader stem
            ctx.strokeStyle = isLight ? "rgba(91, 97, 107, 0.55)" : "rgba(167, 176, 190, 0.5)";
            ctx.lineWidth = 1.4;
            ctx.beginPath();
            ctx.moveTo(px, py);
            ctx.lineTo(ox + st.stemEndX, oy + st.stemEndY);
            ctx.stroke();

            // Milestone dot with subtle ring
            ctx.fillStyle = dotColor;
            ctx.beginPath();
            ctx.arc(px, py, isWide ? 5.5 : 7, 0, Math.PI * 2);
            ctx.fill();
            ctx.strokeStyle = palette.cardBg;
            ctx.lineWidth = 2;
            ctx.stroke();

            // Milestone text label
            ctx.font = `500 ${stemFontSize}px ${SANS}`;
            ctx.fillStyle = palette.textPrimary;
            ctx.textAlign =
              st.anchor === "end"
                ? "right"
                : st.anchor === "start"
                  ? "left"
                  : "center";
            ctx.fillText(st.label, ox + st.labelX, oy + st.labelY);
            ctx.restore();
          }
        } else {
          const bestPt = selectCanonicalKeyPoint(
            primarySeries.pts,
            maxYbp,
            activeTrends[0],
            activeTrends.slice(1),
            canonicalKeyMoment
          );
          if (bestPt) {
            const px = ox + bestPt.x;
            const py = oy + bestPt.y;
            const showKeyCallout = timelineFrame
              ? timelineFrame.keyMomentReached
              : !isDrawingPhase || drawHeadX >= px - 6;
            if (showKeyCallout) {
              const placed = placeKeyAnnotation({
                px: bestPt.x,
                py: bestPt.y,
                timeLabel: canonicalKeyMoment?.label ?? bestPt.pt.timeLabel,
                milestone: canonicalKeyMoment?.milestone ?? bestPt.pt.milestone,
                seriesPaths,
                endpointBoxes: inlineEndpoints.map((e) => e.box),
                layout,
                isMobile: isWide,
              });
              const dotScale = timelineFrame ? timelineFrame.keyMomentDotScale : 1;
              const labelAlpha = timelineFrame ? timelineFrame.keyMomentLabelOpacity : 1;

              if (dotScale > 0.01) {
                ctx.fillStyle = palette.accent;
                ctx.beginPath();
                ctx.arc(px, py, (isWide ? 6.5 : 8) * dotScale, 0, Math.PI * 2);
                ctx.fill();
              }

              if (labelAlpha > 0.01) {
                ctx.save();
                ctx.globalAlpha = logAlpha * labelAlpha;
                ctx.strokeStyle = palette.textSecondary;
                ctx.lineWidth = 1.6;
                ctx.beginPath();
                ctx.moveTo(ox + placed.lineStartX, oy + placed.lineStartY);
                ctx.lineTo(ox + placed.lineEndX, oy + placed.lineEndY);
                ctx.stroke();

                const titleFontSize = isWide ? 18 : 24;
                const subFontSize = isWide ? 16 : 22;
                const subLineStep = isWide ? 20 : 26;
                const drawTextX = ox + placed.textX;
                const drawTitleY = oy + placed.box.y + titleFontSize * 0.85;

                ctx.textAlign = placed.anchor === "end" ? "right" : "left";
                ctx.fillStyle = palette.textPrimary;
                ctx.font = `700 ${titleFontSize}px ${SANS}`;
                ctx.fillText(placed.timeLabel, drawTextX, drawTitleY);

                ctx.fillStyle = palette.textSecondary;
                ctx.font = `400 ${subFontSize}px ${SANS}`;
                placed.milestoneLines.forEach((line, lIdx) => {
                  ctx.fillText(
                    line,
                    drawTextX,
                    drawTitleY + subLineStep * (lIdx + 1)
                  );
                });
                ctx.restore();
              }
            }
          }
        }
      }

      // Direct Inline Endpoint Labels + Primary Glowing Endpoint Dot
      const endpointAlpha = timelineFrame
        ? timelineFrame.mainEndDotVisible
          ? 1
          : 0
        : isDrawingPhase
          ? Math.max(0, Math.min(1, (clampedDraw - 0.92) / 0.08))
          : 1;
      if (endpointAlpha > 0.01) {
        ctx.save();
        ctx.globalAlpha = logAlpha * endpointAlpha;
        seriesPaths.forEach(({ trend, pts }, seriesIdx) => {
          if (timelineFrame && seriesIdx > 0 && !timelineFrame.secondaryEndValueVisible) {
            return;
          }
          const latest = pts[pts.length - 1];
          if (!latest) return;

          if (seriesIdx === 0) {
            const ex = ox + latest.x;
            const ey = oy + latest.y;
            const pulse = timelineFrame ? timelineFrame.endDotPulse : 0;
            // Gentle breathing pulse ring during 4.0–6.0s hold (or subtle ambient halo on still)
            ctx.save();
            ctx.fillStyle = palette.accent;
            ctx.globalAlpha =
              logAlpha *
              endpointAlpha *
              (pulse > 0.01 ? 0.14 + pulse * 0.24 : isLight ? 0.16 : 0.28);
            ctx.beginPath();
            ctx.arc(
              ex,
              ey,
              (isWide ? 11 : 14) + pulse * (isWide ? 7 : 10),
              0,
              Math.PI * 2
            );
            ctx.fill();
            ctx.globalAlpha = logAlpha * endpointAlpha;
            ctx.beginPath();
            ctx.arc(ex, ey, isWide ? 5.5 : 7, 0, Math.PI * 2);
            ctx.fill();
            ctx.strokeStyle = palette.cardBg;
            ctx.lineWidth = 2;
            ctx.stroke();
            ctx.restore();
          }

          const label =
            timelineFrame && seriesIdx === 0
              ? formatAnimatedEndValue({
                  trend,
                  yMode: story.yMode,
                  progress: timelineFrame.mainEndValueProgress,
                })
              : story.yMode === "relative"
                ? formatGrowthMultiplier(
                    trend.points[0].value,
                    trend.points[trend.points.length - 1].value
                  )
                : formatValueHuman(latest.pt.value, trend.shortUnit);
          const prevPt = pts.length >= 2 ? pts[pts.length - 2] : null;
          const isFallingAtEnd = Boolean(prevPt && latest.y > prevPt.y + 6);
          const nearBottom = oy + latest.y > plotBottom - 36;
          const endX = isFallingAtEnd && nearBottom ? plotRight - 42 : plotRight;
          const endY = isFallingAtEnd
            ? nearBottom
              ? Math.min(plotBottom - 10, oy + latest.y - 2)
              : Math.min(plotBottom - 10, oy + latest.y + (isWide ? 22 : 28))
            : Math.max(plotTop + badgeFontSize, oy + latest.y - (isWide ? 14 : 18));
          ctx.fillStyle = seriesIdx === 0 ? palette.accent : palette.textSecondary;
          drawPowerText(
            ctx,
            label,
            endX,
            endY,
            "right",
            isWide ? 17 : 22,
            seriesIdx === 0 ? "600" : "400",
            MONO
          );
        });
        ctx.restore();
      }
      ctx.restore();
    }
  }

  // Phase 17.1 (#7): Live Year Counter pill + tip dot tracking the actual drawing tip (tipX, tipY)
  const activeTipYear = timelineFrame ? timelineFrame.tipYearLabel : yearCounterLabel;
  if (activeTipYear) {
    ctx.save();
    const ycFont = isWide ? 19 : 25;
    ctx.font = `700 ${ycFont}px ${MONO}`;
    const labelW = ctx.measureText(activeTipYear).width;
    const pillW = Math.max(isWide ? 96 : 124, labelW + (isWide ? 28 : 38));
    const pillH = isWide ? 36 : 46;
    const rawTipX = timelineFrame
      ? plotLeft + timelineFrame.tipXFrac * plotW
      : plotLeft + 10 + pillW / 2;
    const clampedTipX = Math.max(plotLeft, Math.min(plotRight, rawTipX));
    const interpolatedTipY =
      timelineFrame && primaryCanvasPts.length > 0
        ? interpolateCurveYAtX(primaryCanvasPts, clampedTipX)
        : null;
    const clampedTipY =
      interpolatedTipY !== null
        ? Math.max(plotTop, Math.min(plotBottom, interpolatedTipY))
        : plotTop + 8 + pillH / 2;

    if (timelineFrame && interpolatedTipY !== null) {
      ctx.beginPath();
      ctx.arc(clampedTipX, clampedTipY, isWide ? 6 : 8, 0, Math.PI * 2);
      ctx.fillStyle = palette.accent;
      ctx.fill();
      ctx.lineWidth = isWide ? 2 : 3;
      ctx.strokeStyle = palette.cardBg;
      ctx.stroke();
    }

    const pillX = Math.max(plotLeft + 6, Math.min(plotRight - pillW - 6, clampedTipX - pillW / 2));
    const preferAboveY = clampedTipY - pillH - (isWide ? 14 : 18);
    const pillY =
      timelineFrame && interpolatedTipY !== null
        ? preferAboveY >= plotTop + 4
          ? preferAboveY
          : Math.min(plotBottom - pillH - 6, clampedTipY + (isWide ? 16 : 20))
        : plotTop + 8;
    drawRoundedRect(ctx, pillX, pillY, pillW, pillH, pillH / 2);
    ctx.fillStyle = yearCounterHighlight
      ? isLight
        ? "#FFF5F0"
        : "rgba(249, 115, 22, 0.18)"
      : palette.cardBg;
    ctx.fill();
    ctx.strokeStyle = yearCounterHighlight || timelineFrame ? palette.accent : palette.cardBorder;
    ctx.lineWidth = yearCounterHighlight ? 2.5 : 1.6;
    ctx.stroke();
    ctx.textAlign = "center";
    ctx.fillStyle = yearCounterHighlight || timelineFrame ? palette.accent : palette.textPrimary;
    ctx.fillText(activeTipYear, pillX + pillW / 2, pillY + pillH * 0.68);
    ctx.restore();
  }

  // Optional calm light-editorial caption pill (used during reveal/zoom video recording)
  if (overrideCaption) {
    ctx.save();
    ctx.font = `600 ${isWide ? 18 : 24}px ${SANS}`;
    const cw = Math.min(contentW - 40, ctx.measureText(overrideCaption).width + 44);
    const ch = isWide ? 42 : 52;
    const cx = contentX + (contentW - cw) / 2;
    const cy = plotTop + 12;
    drawRoundedRect(ctx, cx, cy, cw, ch, ch / 2);
    ctx.fillStyle = palette.cardBg;
    ctx.fill();
    ctx.strokeStyle = palette.accent;
    ctx.lineWidth = 1.8;
    ctx.stroke();
    ctx.textAlign = "center";
    ctx.fillStyle = palette.textPrimary;
    ctx.fillText(overrideCaption, cx + cw / 2, cy + ch * 0.65);
    ctx.restore();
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

    // Calm line-dash legend matching docs/design/v1-card.png (fades in at 4.0s during timeline playback)
    const tlLegendAlpha = timelineFrame ? timelineFrame.legendOpacity : 1;
    let lx = contentX;
    let ly = footerTop + (isWide ? 36 : 38);
    const legSize = isWide ? 15 : 20;
    const legRowH = isStory916 ? 30 : 28;
    let legRows = 1;
    if (tlLegendAlpha > 0.01) {
      ctx.save();
      ctx.globalAlpha = tlLegendAlpha;
      activeTrends.slice(0, 4).forEach((t, tIdx) => {
      const first = Math.max(1e-12, t.points[0].value);
      const last = Math.max(1e-12, t.points[t.points.length - 1].value);
      const mult = formatGrowthMultiplier(first, last);
      const shortName = t.name.length > 34 ? `${t.name.slice(0, 33)}…` : t.name;
      const lineColor = getCalmSeriesColor(tIdx, isLight ? "light" : "dark");
      ctx.font = `500 ${legSize}px ${SANS}`;
      const nameW = ctx.measureText(`${shortName} `).width;
      ctx.font = `500 ${legSize}px ${MONO}`;
      const multW = ctx.measureText(mult).width + 6;
      const totalW = nameW + multW + 26;

      if (isWide && lx + totalW > contentX + contentW - 310) return;
      if (!isWide && lx + totalW > contentX + contentW && lx > contentX) {
        if (legRows >= 2) return;
        lx = contentX;
        ly += legRowH;
        legRows += 1;
      }

      ctx.strokeStyle = lineColor;
      ctx.lineWidth = tIdx === 0 ? 4 : 3;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(lx, ly - legSize * 0.32);
      ctx.lineTo(lx + 20, ly - legSize * 0.32);
      ctx.stroke();

      ctx.textAlign = "left";
      ctx.fillStyle = tIdx === 0 ? palette.textPrimary : palette.textSecondary;
      ctx.font = `${tIdx === 0 ? "600" : "400"} ${legSize}px ${SANS}`;
      ctx.fillText(`${shortName} `, lx + 28, ly);

      ctx.fillStyle = palette.textSecondary;
      drawPowerText(
        ctx,
        mult,
        lx + 28 + nameW,
        ly,
        "left",
        legSize,
        "400",
        MONO
      );
      lx += totalW + 28;
      });
      ctx.restore();
    }

    // WP1b + WP11 + P0: Strict footer attribution + permanent video URL + real time-span footnote
    const { creditText, disclaimer } = resolveCardFooterCredit({
      story,
      platform,
      takeOverlay,
      splitTakeOverlay,
      shareUrlLabel,
    });
    const dynamicSpanLine = buildCardTimeSpanFootnote(activeTrends, maxYbp);

    if (isWide) {
      ctx.textAlign = "right";
      ctx.fillStyle = palette.textMuted;
      ctx.font = `600 15px ${MONO}`;
      ctx.fillText(creditText, contentX + contentW, ly);
      if (disclaimer) {
        ctx.font = `400 12px ${SANS}`;
        ctx.fillText(disclaimer, contentX + contentW, ly + 17);
      }
    } else {
      const shiftedNote = Object.values(story.yOffsets).some((v) => v !== 0)
        ? " (curves vertically aligned)"
        : "";
      const remixNote = story.remixedFrom
        ? `remixed from ${APP_DISPLAY_DOMAIN}/s/${story.remixedFrom}`
        : "";
      const factFooterText = takeOverlay
        ? `Fact. ${takeOverlay.factLine}`
        : splitTakeOverlay
          ? `Fact. ${splitTakeOverlay.factLine}`
          : remixNote
            ? `${remixNote} · ${dynamicSpanLine}${shiftedNote}`
            : `${dynamicSpanLine}${shiftedNote}`;

      ctx.textAlign = "left";
      ctx.fillStyle =
        takeOverlay || splitTakeOverlay ? palette.textPrimary : palette.textMuted;
      ctx.font = `500 ${isStory916 ? 21 : 18}px ${SANS}`;
      const frameLines = wrapTextLines(ctx, factFooterText, contentW, 2);
      let fy = ly + (legRows > 1 ? 26 : isStory916 ? 38 : 34);
      for (const fl of frameLines) {
        ctx.fillText(fl, contentX, fy);
        fy += isStory916 ? 26 : 22;
      }

      if (disclaimer) {
        ctx.textAlign = "left";
        ctx.fillStyle = palette.textMuted;
        ctx.font = `400 ${isStory916 ? 17 : 15}px ${SANS}`;
        ctx.fillText(disclaimer, contentX, cardY + cardH - 22);
      }

      ctx.textAlign = "right";
      ctx.fillStyle =
        takeOverlay || splitTakeOverlay ? palette.textSecondary : palette.accent;
      ctx.font = `600 ${isStory916 ? 21 : 18}px ${MONO}`;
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
