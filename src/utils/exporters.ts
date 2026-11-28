import type {
  AxisMode,
  RawTrendInput,
  SharePlatform,
  Story,
  Trend,
} from "../types/trend";
import {
  APP_DISPLAY_DOMAIN,
  APP_PUBLIC_URL,
  buildStoryShareUrl,
} from "./urlState";

export { APP_DISPLAY_DOMAIN, APP_PUBLIC_URL };
export type { SharePlatform };
export type ShareAspect = "landscape" | "square";

function escapeCsvCell(value: string | number): string {
  const str = String(value);
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function buildTrendsCsv(trends: Trend[]): string {
  const headers = [
    "trend_id",
    "trend_name",
    "unit",
    "short_unit",
    "years_before_present",
    "time_label",
    "era",
    "milestone",
    "value",
    "log10_value",
    "note",
  ];
  const rows = [headers.join(",")];

  for (const trend of trends) {
    for (const pt of trend.points) {
      rows.push(
        [
          trend.id,
          trend.name,
          trend.unit,
          trend.shortUnit,
          pt.yearsBeforePresent,
          pt.timeLabel,
          pt.era,
          pt.milestone,
          pt.value,
          Math.log10(Math.max(1e-12, pt.value)).toFixed(4),
          pt.note,
        ]
          .map(escapeCsvCell)
          .join(",")
      );
    }
  }

  return rows.join("\n");
}

export function buildTrendsJson(trends: Trend[]): string {
  const payload = {
    schema: "logscale_trends_v1",
    exportedAt: new Date().toISOString(),
    trends: trends.map((t) => ({
      name: t.name,
      unit: t.unit,
      shortUnit: t.shortUnit,
      description: t.description,
      points: t.points,
      ...(t.sources && t.sources.length > 0 ? { sources: t.sources } : {}),
    })),
  };
  return JSON.stringify(payload, null, 2);
}

export function parseImportedTrendsJson(jsonText: string): RawTrendInput[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonText);
  } catch {
    throw new Error("Invalid JSON file.");
  }

  let list: unknown[];
  if (Array.isArray(parsed)) {
    list = parsed;
  } else if (
    parsed &&
    typeof parsed === "object" &&
    Array.isArray((parsed as { trends?: unknown }).trends)
  ) {
    list = (parsed as { trends: unknown[] }).trends;
  } else if (
    parsed &&
    typeof parsed === "object" &&
    Array.isArray((parsed as { points?: unknown }).points)
  ) {
    list = [parsed];
  } else {
    throw new Error("JSON must contain a trend object or a trends array.");
  }

  const valid = list.filter(
    (item): item is RawTrendInput =>
      Boolean(
        item &&
          typeof item === "object" &&
          typeof (item as RawTrendInput).name === "string" &&
          Array.isArray((item as RawTrendInput).points)
      )
  );

  if (valid.length === 0) {
    throw new Error("No valid trends found in JSON file.");
  }

  return valid;
}

export function triggerDownload(
  content: string | Blob,
  filename: string,
  mimeType: string
) {
  const blob =
    content instanceof Blob ? content : new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function serializeSvgElement(svgEl: SVGSVGElement): {
  svgString: string;
  width: number;
  height: number;
} {
  const clone = svgEl.cloneNode(true) as SVGSVGElement;
  const vb = svgEl.viewBox.baseVal;
  const width = vb && vb.width ? vb.width : svgEl.clientWidth || 820;
  const height = vb && vb.height ? vb.height : svgEl.clientHeight || 450;

  clone.setAttribute("xmlns", "http://www.w3.org/2000/svg");
  clone.setAttribute("width", String(width));
  clone.setAttribute("height", String(height));

  // Embed Deep Time Dark background rect + crisp standalone font styles (no draw animation in static exports)
  const styleEl = document.createElementNS("http://www.w3.org/2000/svg", "style");
  styleEl.textContent = `
    text { font-family: Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; }
    .font-mono-num { font-family: 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, monospace; font-variant-numeric: tabular-nums; }
    .curve-path-draw { animation: none !important; stroke-dasharray: none !important; stroke-dashoffset: 0 !important; }
  `;
  clone.insertBefore(styleEl, clone.firstChild);

  const bgRect = document.createElementNS("http://www.w3.org/2000/svg", "rect");
  bgRect.setAttribute("x", "0");
  bgRect.setAttribute("y", "0");
  bgRect.setAttribute("width", String(width));
  bgRect.setAttribute("height", String(height));
  bgRect.setAttribute("fill", "#0F172A");
  clone.insertBefore(bgRect, styleEl.nextSibling);

  const serializer = new XMLSerializer();
  const svgString = serializer.serializeToString(clone);
  return { svgString, width, height };
}

export function exportChartAsSvg(
  svgEl: SVGSVGElement,
  filename = "humanity-curve-chart.svg"
) {
  const { svgString } = serializeSvgElement(svgEl);
  triggerDownload(svgString, filename, "image/svg+xml;charset=utf-8");
}

export async function exportChartAsPng(
  svgEl: SVGSVGElement,
  filename = "humanity-curve-chart.png"
): Promise<void> {
  const { svgString, width, height } = serializeSvgElement(svgEl);
  const scale = 2; // 2x Retina clarity
  const svgBlob = new Blob([svgString], {
    type: "image/svg+xml;charset=utf-8",
  });
  const url = URL.createObjectURL(svgBlob);

  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error("Failed to rasterize SVG chart."));
      image.src = url;
    });

    const canvas = document.createElement("canvas");
    canvas.width = Math.round(width * scale);
    canvas.height = Math.round(height * scale);
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas 2D context unavailable.");

    ctx.fillStyle = "#0F172A";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.scale(scale, scale);
    ctx.drawImage(img, 0, 0, width, height);

    const pngBlob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (b) => (b ? resolve(b) : reject(new Error("PNG encoding failed."))),
        "image/png"
      );
    });

    triggerDownload(pngBlob, filename, "image/png");
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function buildStoryPostDraft(params: {
  platform: SharePlatform;
  story: Story;
  shareUrl?: string;
  linkInFirstComment?: boolean;
  includeViaCredit?: boolean;
  isTake?: boolean;
}): string {
  const {
    platform,
    story,
    shareUrl = buildStoryShareUrl(story, { platform }),
    linkInFirstComment = false,
    includeViaCredit = false,
    isTake = false,
  } = params;

  const isVisitorOrTake = isTake || !story.presetId;

  if (platform === "x" || platform === "threads") {
    const shortFrame = isVisitorOrTake
      ? "One fair log scale, where every era gets room."
      : "2 million years of human history on one fair log scale.";
    const viaLine = !isVisitorOrTake && includeViaCredit ? "\nvia @GaspardBelgium" : "";
    const full = `${story.hook}\n\n${shortFrame}${viaLine}\n\n${shareUrl}`;
    if (full.length <= 278) return full;
    return `${story.hook}${viaLine}\n\n${shareUrl}`;
  }

  if (platform === "linkedin") {
    const linkLine = linkInFirstComment
      ? "(Interactive chart link in the first comment 👇)"
      : `Explore the interactive curve: ${shareUrl}`;
    const creditFooter = isVisitorOrTake
      ? ""
      : "\nA personal project by Gaspard Dessy, CEO of Portcities";
    return `${story.hook}\n\n${story.headline}\n\nWhy this chart is different: normal charts squash 99.99% of human history into a flat line. On a fair log scale, every era gets room.\n\nWhat curve should I plot next?\n\n${linkLine}${creditFooter}`;
  }

  // Instagram
  return `${story.hook}\n\n${story.headline}\n${story.frameLine}\n\nExplore your own curves at ${APP_DISPLAY_DOMAIN} (link in bio)\n\n#HumanityCurve #DataViz #History #Progress`;
}

/**
 * Phase 9: Builds a ready-to-post poll draft + answer reply for X & LinkedIn
 * strictly computed from the active curves' real post-1900 growth multipliers.
 */
export function buildStoryPollDraft(params: {
  platform: SharePlatform;
  activeTrends: Trend[];
  allTrends: Trend[];
  shareUrl: string;
}): { pollText: string; replyText: string } {
  const { platform, activeTrends, allTrends, shareUrl } = params;
  const pair: Trend[] =
    activeTrends.length >= 2
      ? [activeTrends[0], activeTrends[1]]
      : [
          activeTrends[0] ?? allTrends[0],
          allTrends.find((t) => t.id !== activeTrends[0]?.id) ?? allTrends[1],
        ].filter((t): t is Trend => Boolean(t));

  if (pair.length < 2) {
    return {
      pollText: `Which grew faster over the last century? Explore on ${APP_DISPLAY_DOMAIN}`,
      replyText: `See the exact fair log-scale curve: ${shareUrl}`,
    };
  }

  const [a, b] = pair;
  const gainSince1900 = (t: Trend): number => {
    const end = Math.max(1e-12, t.points[t.points.length - 1].value);
    const near1900 =
      t.points.find((pt) => pt.yearsBeforePresent <= 130) ?? t.points[0];
    return end / Math.max(1e-12, near1900.value);
  };

  const gA = gainSince1900(a);
  const gB = gainSince1900(b);
  const winner = gA >= gB ? a : b;
  const loser = gA >= gB ? b : a;
  const winMult = Math.max(gA, gB);
  const multTxt =
    winMult >= 1e6
      ? `~10^${Math.round(Math.log10(winMult))}×`
      : `~${Math.round(winMult).toLocaleString("en-US")}×`;

  const pollText =
    platform === "linkedin"
      ? `Quick data poll — which grew faster since 1900?\n\nA) ${a.name}\nB) ${b.name}\n\nVote below — I'll drop the exact fair log-scale chart in the first comment 👇\n\nA personal project by Gaspard Dessy, CEO of Portcities`
      : `Which grew faster since 1900?\n\nA) ${a.name}\nB) ${b.name}\n\nVote below — exact curve in the reply 👇`;

  const replyText = `Answer: ${winner.name} (${multTxt} since 1900, outpacing ${loser.name}).\n\nCompare both on a fair 1:1 log scale:\n${shareUrl}`;

  return { pollText, replyText };
}

/** Backwards-compatible wrapper used by unit tests & quick callers */
export function buildShareDraftText(params: {
  platform: SharePlatform;
  activeTrends: Trend[];
  windowLabel: string;
  story?: Story;
}): string {
  if (params.story) {
    return buildStoryPostDraft({
      platform: params.platform,
      story: params.story,
    });
  }
  const syntheticStory: Story = {
    id: "custom",
    label: params.activeTrends.map((t) => t.name).join(" vs. "),
    shortLabel: "Custom",
    trendIds: params.activeTrends.map((t) => t.id),
    pinnedTrendIds: params.activeTrends.slice(0, 2).map((t) => t.id),
    yOffsets: {},
    timeWindow: "full",
    p: 0.55,
    yMode: "multi",
    yRatio: 1.0,
    hook:
      params.activeTrends.length > 0
        ? `Comparing ${params.activeTrends.slice(0, 2).map((t) => t.name).join(" vs. ")} across ${params.windowLabel}.`
        : "2 million years of human history on one fair log scale.",
    headline: "See the true exponential inflection points across deep time.",
    frameLine:
      "2 million years of human history on one fair log scale, where every era gets room.",
    theme: "dark",
    showCredit: true,
  };
  return buildStoryPostDraft({
    platform: params.platform,
    story: syntheticStory,
    shareUrl: APP_PUBLIC_URL,
  });
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

/**
 * Generates a branded social-ready PNG share card featuring the live SVG chart,
 * dataset title, legend summary, and Humanity Curve URL baked into the footer.
 */
export async function generateBrandedShareCardBlob(params: {
  svgEl: SVGSVGElement;
  activeTrends: Trend[];
  heading: string;
  subheading: string;
  aspect: ShareAspect;
  yMode: AxisMode;
}): Promise<Blob> {
  const { svgEl, activeTrends, heading, subheading, aspect } = params;
  const { svgString, width: svgW, height: svgH } = serializeSvgElement(svgEl);

  const cardW = aspect === "square" ? 1080 : 1200;
  const cardH = aspect === "square" ? 1080 : 675;

  const svgBlob = new Blob([svgString], {
    type: "image/svg+xml;charset=utf-8",
  });
  const url = URL.createObjectURL(svgBlob);

  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error("Failed to rasterize chart SVG."));
      image.src = url;
    });

    const canvas = document.createElement("canvas");
    canvas.width = cardW;
    canvas.height = cardH;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas 2D context unavailable.");

    // Deep Time Dark outer gradient canvas
    const bgGrad = ctx.createLinearGradient(0, 0, cardW, cardH);
    bgGrad.addColorStop(0, "#070C18");
    bgGrad.addColorStop(0.55, "#0B1326");
    bgGrad.addColorStop(1, "#0E172E");
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, cardW, cardH);

    // Inner Deep Time Dark card
    const pad = aspect === "square" ? 30 : 18;
    const innerX = pad;
    const innerY = pad;
    const innerW = cardW - pad * 2;
    const innerH = cardH - pad * 2;

    ctx.save();
    ctx.shadowColor = "rgba(0, 0, 0, 0.45)";
    ctx.shadowBlur = 28;
    ctx.shadowOffsetY = 10;
    drawRoundedRect(ctx, innerX, innerY, innerW, innerH, 20);
    ctx.fillStyle = "#0F172A";
    ctx.fill();
    ctx.restore();

    drawRoundedRect(ctx, innerX, innerY, innerW, innerH, 20);
    ctx.strokeStyle = "#1E293B";
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // Header bar inside card
    const headerX = innerX + 28;
    const headerY = innerY + (aspect === "square" ? 26 : 18);

    // Brand badge icon
    drawRoundedRect(ctx, headerX, headerY, 38, 38, 10);
    ctx.fillStyle = "#070C18";
    ctx.fill();
    drawRoundedRect(ctx, headerX, headerY, 38, 38, 10);
    ctx.strokeStyle = "#334155";
    ctx.lineWidth = 1.2;
    ctx.stroke();

    ctx.strokeStyle = "#38BDF8";
    ctx.lineWidth = 2.6;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(headerX + 9, headerY + 27);
    ctx.bezierCurveTo(
      headerX + 17,
      headerY + 27,
      headerX + 23,
      headerY + 23,
      headerX + 29,
      headerY + 10
    );
    ctx.stroke();
    ctx.fillStyle = "#38BDF8";
    ctx.beginPath();
    ctx.arc(headerX + 29, headerY + 10, 3, 0, Math.PI * 2);
    ctx.fill();

    // Heading & Subheading
    ctx.fillStyle = "#F8FAFC";
    ctx.font = "700 21px Inter, -apple-system, BlinkMacSystemFont, sans-serif";
    const maxTitleW = innerW - 250;
    const clippedHeading =
      heading.length > 48 ? `${heading.slice(0, 47)}…` : heading;
    ctx.fillText(clippedHeading, headerX + 50, headerY + 18, maxTitleW);

    ctx.fillStyle = "#94A3B8";
    ctx.font = "500 13px Inter, -apple-system, BlinkMacSystemFont, sans-serif";
    ctx.fillText(subheading, headerX + 50, headerY + 37, maxTitleW);

    // Top-right Brand Name Pill
    const brandText = "Humanity Curve";
    ctx.font = "600 13px Inter, -apple-system, BlinkMacSystemFont, sans-serif";
    const brandW = ctx.measureText(brandText).width + 24;
    const brandX = innerX + innerW - 28 - brandW;
    drawRoundedRect(ctx, brandX, headerY + 5, brandW, 28, 14);
    ctx.fillStyle = "#1E293B";
    ctx.fill();
    ctx.fillStyle = "#E2E8F0";
    ctx.fillText(brandText, brandX + 12, headerY + 23);

    // Chart area
    const chartTop = headerY + (aspect === "square" ? 54 : 46);
    const footerH = aspect === "square" ? 108 : 54;
    const availW = innerW - 32;
    const availH = innerY + innerH - footerH - chartTop - 4;

    const scale = Math.min(availW / svgW, availH / svgH);
    const drawW = svgW * scale;
    const drawH = svgH * scale;
    const drawX = innerX + (innerW - drawW) / 2;
    const drawY = chartTop + (availH - drawH) / 2;

    ctx.drawImage(img, drawX, drawY, drawW, drawH);

    // Footer divider
    const footerY = innerY + innerH - footerH;
    ctx.strokeStyle = "#1E293B";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(innerX + 24, footerY);
    ctx.lineTo(innerX + innerW - 24, footerY);
    ctx.stroke();

    // Legend summary (left side of footer)
    let legX = innerX + 28;
    const legY = footerY + 32;
    ctx.font = "600 13px Inter, -apple-system, BlinkMacSystemFont, sans-serif";

    for (const t of activeTrends.slice(0, 3)) {
      const first = Math.max(1e-12, t.points[0].value);
      const last = Math.max(1e-12, t.points[t.points.length - 1].value);
      const oom = Math.log10(last / first);
      const label = `${t.name} (${oom >= 0 ? "+" : ""}${oom.toFixed(1)} OoM)`;
      const textW = ctx.measureText(label).width;
      const maxLegRight =
        aspect === "landscape"
          ? innerX + innerW - 210
          : innerX + innerW - 32;
      if (legX + textW + 20 > maxLegRight) {
        break;
      }

      ctx.fillStyle = t.color;
      ctx.beginPath();
      ctx.arc(legX + 5, legY - 4, 5, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = "#CBD5E1";
      ctx.fillText(label, legX + 16, legY);
      legX += textW + 32;
    }

    // URL pill on bottom-right
    const urlText = APP_DISPLAY_DOMAIN;
    ctx.font = "600 14px 'JetBrains Mono', ui-monospace, Menlo, monospace";
    const urlW = ctx.measureText(urlText).width + 28;
    const urlPillY = aspect === "square" ? footerY + 60 : footerY + 11;
    const urlPillX = innerX + innerW - 28 - urlW;

    drawRoundedRect(ctx, urlPillX, urlPillY, urlW, 32, 16);
    ctx.fillStyle = "#1E293B";
    ctx.fill();
    drawRoundedRect(ctx, urlPillX, urlPillY, urlW, 32, 16);
    ctx.strokeStyle = "#334155";
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.fillStyle = "#38BDF8";
    ctx.fillText(urlText, urlPillX + 14, urlPillY + 21);

    if (aspect === "square") {
      ctx.fillStyle = "#94A3B8";
      ctx.font = "500 13.5px Inter, -apple-system, BlinkMacSystemFont, sans-serif";
      ctx.fillText(
        "2 million years of human progress, on one log scale",
        innerX + 28,
        urlPillY + 21
      );
    }

    return await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (b) => (b ? resolve(b) : reject(new Error("PNG encoding failed."))),
        "image/png"
      );
    });
  } finally {
    URL.revokeObjectURL(url);
  }
}
