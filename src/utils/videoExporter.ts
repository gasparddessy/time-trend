import { getTimeWindow } from "../data/builtinTrends";
import { orderTrendsForStory } from "../data/stories";
import type { SharePlatform, Story, Trend } from "../types/trend";
import { easeInOutCubic, getStoryKeyYear, lerp } from "./scales";
import {
  drawStoryCardOnCanvas,
  SHARE_FORMAT_SPECS,
  type TakeCardOverlay,
} from "./storyCardRenderer";
import { APP_DISPLAY_DOMAIN } from "./urlState";

export type VideoAnimationStyle = "draw_spike" | "reveal" | "powers_zoom";
export type VideoFormat = "portrait" | "story";

export interface RevealVideoResult {
  blob: Blob;
  ext: "mp4" | "webm";
  mimeType: string;
  format: VideoFormat;
}

export const DRAW_SPIKE_DRAW_END_MS = 3400;
export const DRAW_SPIKE_PAUSE_END_MS = 4300;
export const DRAW_SPIKE_SPIKE_END_MS = 5200;
export const DRAW_SPIKE_HOLD_MS = 2000;
export const DRAW_SPIKE_TOTAL_MS = DRAW_SPIKE_SPIKE_END_MS + DRAW_SPIKE_HOLD_MS; // 7200ms

export interface DrawSpikeFrame {
  phase: "drawing" | "key_year_pause" | "spike" | "hold";
  drawProgress: number;
  yearCounterLabel: string | null;
  yearCounterHighlight: boolean;
}

export function isRevealVideoSupported(): boolean {
  if (typeof window === "undefined" || typeof document === "undefined") {
    return false;
  }
  const canvas = document.createElement("canvas");
  return (
    typeof MediaRecorder !== "undefined" &&
    typeof canvas.captureStream === "function"
  );
}

/**
 * Builds the permanent short URL drawn on every video frame: `hucurve.com/s/<slug>`.
 */
export function buildVideoFooterUrlLabel(story: Pick<Story, "presetId" | "id">): string {
  const slug = (story.presetId || story.id || "weapons")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, "");
  return `${APP_DISPLAY_DOMAIN}/s/${slug || "weapons"}`;
}

/**
 * Formats years-before-present into a crisp editorial year counter readout.
 */
export function formatDrawYearCounter(
  ybp: number,
  currentYear = new Date().getFullYear()
): string {
  if (ybp <= 2.5) return "Present";
  if (ybp < 420) {
    const calYear = Math.round(currentYear - ybp);
    return `${Math.min(currentYear, calYear)}`;
  }
  if (ybp < 1_000) return `${Math.round(ybp / 50) * 50} ya`;
  if (ybp < 10_000) {
    const k = ybp / 1_000;
    return `${k.toFixed(1).replace(/\.0$/, "")}k ya`;
  }
  if (ybp < 1_000_000) return `${Math.round(ybp / 1_000)}k ya`;
  const m = ybp / 1_000_000;
  return `${m.toFixed(1).replace(/\.0$/, "")}M ya`;
}

/**
 * Computes the normalized X position (0..1) of a ybp timestamp on the log-power axis.
 */
export function computeLogAxisFraction(ybp: number, maxYbp: number, p: number): number {
  const safeMax = Math.max(2, maxYbp);
  const clampedYbp = Math.max(1, Math.min(safeMax, ybp));
  const linearLogFrac = 1 - Math.log10(clampedYbp) / Math.log10(safeMax);
  return Math.pow(Math.max(0, Math.min(1, linearLogFrac)), p);
}

/**
 * Inverse of `computeLogAxisFraction`: maps normalized X progress (0..1) back to ybp.
 */
export function invertLogAxisFraction(frac: number, maxYbp: number, p: number): number {
  const safeMax = Math.max(2, maxYbp);
  const clamped = Math.max(0, Math.min(1, frac));
  const linearLogFrac = Math.pow(clamped, 1 / Math.max(0.2, p));
  return Math.pow(safeMax, 1 - linearLogFrac);
}

/**
 * Pure deterministic choreographer for the P0 "Draw & Spike" video animation:
 * 1. `0..3400ms`: Line draws smoothly from start -> key year with a live year counter.
 * 2. `3400..4300ms`: Short 900ms dramatic pause right at the key year.
 * 3. `4300..5200ms`: Spike from key year to Present.
 * 4. `5200..7200ms`: Full 2.0-second steady hold on the finished card.
 */
export function computeDrawSpikeFrame(params: {
  elapsedMs: number;
  maxYbp: number;
  p: number;
  keyYearYbp?: number | null;
  keyYearLabel?: string | null;
  currentYear?: number;
}): DrawSpikeFrame {
  const {
    elapsedMs,
    maxYbp,
    p,
    keyYearYbp,
    keyYearLabel,
    currentYear = new Date().getFullYear(),
  } = params;

  const rawKeyFrac =
    typeof keyYearYbp === "number" && Number.isFinite(keyYearYbp)
      ? computeLogAxisFraction(keyYearYbp, maxYbp, p)
      : 0.72;
  const keyFrac = Math.max(0.32, Math.min(0.88, rawKeyFrac));
  const resolvedKeyLabel =
    (keyYearLabel || "").trim() ||
    formatDrawYearCounter(keyYearYbp ?? invertLogAxisFraction(keyFrac, maxYbp, p), currentYear);

  if (elapsedMs < DRAW_SPIKE_DRAW_END_MS) {
    const t = easeInOutCubic(Math.max(0, elapsedMs) / DRAW_SPIKE_DRAW_END_MS);
    const drawProgress = lerp(0.015, keyFrac, t);
    const ybp = invertLogAxisFraction(drawProgress, maxYbp, p);
    return {
      phase: "drawing",
      drawProgress,
      yearCounterLabel: formatDrawYearCounter(ybp, currentYear),
      yearCounterHighlight: false,
    };
  }

  if (elapsedMs < DRAW_SPIKE_PAUSE_END_MS) {
    return {
      phase: "key_year_pause",
      drawProgress: keyFrac,
      yearCounterLabel: resolvedKeyLabel,
      yearCounterHighlight: true,
    };
  }

  if (elapsedMs < DRAW_SPIKE_SPIKE_END_MS) {
    const t = easeInOutCubic(
      (elapsedMs - DRAW_SPIKE_PAUSE_END_MS) /
        (DRAW_SPIKE_SPIKE_END_MS - DRAW_SPIKE_PAUSE_END_MS)
    );
    const drawProgress = lerp(keyFrac, 1, t);
    const ybp = invertLogAxisFraction(drawProgress, maxYbp, p);
    return {
      phase: "spike",
      drawProgress,
      yearCounterLabel: formatDrawYearCounter(ybp, currentYear),
      yearCounterHighlight: false,
    };
  }

  return {
    phase: "hold",
    drawProgress: 1,
    yearCounterLabel: null,
    yearCounterHighlight: false,
  };
}

function pickSupportedVideoMime(): { mimeType: string; ext: "mp4" | "webm" } {
  const candidates: Array<{ mimeType: string; ext: "mp4" | "webm" }> = [
    { mimeType: "video/mp4;codecs=avc1.42E01E", ext: "mp4" },
    { mimeType: "video/mp4", ext: "mp4" },
    { mimeType: "video/webm;codecs=vp9", ext: "webm" },
    { mimeType: "video/webm;codecs=vp8", ext: "webm" },
    { mimeType: "video/webm", ext: "webm" },
  ];
  for (const c of candidates) {
    if (
      typeof MediaRecorder !== "undefined" &&
      MediaRecorder.isTypeSupported(c.mimeType)
    ) {
      return c;
    }
  }
  return { mimeType: "video/webm", ext: "webm" };
}

function formatZoomSpanCaption(ybp: number): string {
  if (ybp >= 500_000) return "Span: 2,000,000 years";
  if (ybp >= 10_000) return `Span: ${Math.round(ybp / 1000)}k years`;
  if (ybp >= 1_000) return `Span: ${(ybp / 1000).toFixed(1).replace(/\.0$/, "")}k years`;
  return `Span: Last ${Math.max(10, Math.round(ybp))} years`;
}

/**
 * Records a crisp 30fps video in 4:5 (`portrait`, 1080×1350) or 9:16 (`story`, 1080×1920):
 * - Tries H.264 MP4 before WebM.
 * - Default `draw_spike`: live year counter while line draws -> short pause at key year -> spike -> 2s hold.
 * - Always draws `hucurve.com/s/<slug>` on every frame while strictly preserving attribution rules.
 */
export async function recordRevealVideo(params: {
  story: Story;
  trends: Trend[];
  format?: VideoFormat;
  platform?: SharePlatform;
  animationStyle?: VideoAnimationStyle;
  takeOverlay?: TakeCardOverlay | null;
  onProgress?: (fraction: number) => void;
}): Promise<RevealVideoResult> {
  const {
    story,
    trends,
    format = "portrait",
    platform = "instagram",
    animationStyle = "draw_spike",
    takeOverlay = null,
    onProgress,
  } = params;

  if (!isRevealVideoSupported()) {
    throw new Error("In-browser video export is not supported in this browser.");
  }

  if (document.fonts?.ready) {
    try {
      await document.fonts.ready;
    } catch {
      // Proceed with fallback fonts
    }
  }

  const spec = SHARE_FORMAT_SPECS[format];
  const canvas = document.createElement("canvas");
  canvas.width = spec.width;
  canvas.height = spec.height;

  const { mimeType, ext } = pickSupportedVideoMime();
  const stream = canvas.captureStream(30);
  const chunks: BlobPart[] = [];

  const recorder = new MediaRecorder(stream, {
    mimeType,
    videoBitsPerSecond: 5_000_000,
  });

  recorder.ondataavailable = (e) => {
    if (e.data && e.data.size > 0) chunks.push(e.data);
  };

  const stopped = new Promise<Blob>((resolve, reject) => {
    recorder.onstop = () => {
      resolve(new Blob(chunks, { type: mimeType }));
    };
    recorder.onerror = () => {
      reject(new Error("Video recording failed."));
    };
  });

  const targetMaxYbp = getTimeWindow(story.timeWindow).maxYbp;
  const shareUrlLabel = buildVideoFooterUrlLabel(story);
  const orderedActive = orderTrendsForStory(
    trends.filter((t) => story.trendIds.includes(t.id)),
    story
  );
  const keyYear = getStoryKeyYear(
    orderedActive[0],
    targetMaxYbp,
    orderedActive.slice(1)
  );

  const TOTAL_MS = animationStyle === "draw_spike" ? DRAW_SPIKE_TOTAL_MS : 6500;

  const drawFrameAt = (elapsed: number) => {
    if (animationStyle === "draw_spike") {
      const frame = computeDrawSpikeFrame({
        elapsedMs: elapsed,
        maxYbp: targetMaxYbp,
        p: story.p,
        keyYearYbp: keyYear?.ybp,
        keyYearLabel: keyYear?.label,
      });
      drawStoryCardOnCanvas(canvas, {
        story,
        trends,
        format,
        platform,
        morphT: 1,
        drawProgress: frame.drawProgress,
        yearCounterLabel: frame.yearCounterLabel,
        yearCounterHighlight: frame.yearCounterHighlight,
        shareUrlLabel,
        takeOverlay,
      });
      return;
    }

    if (animationStyle === "powers_zoom") {
      let currentMaxYbp = targetMaxYbp;
      let caption: string | undefined;
      if (elapsed < 3800) {
        const t = easeInOutCubic(elapsed / 3800);
        const logSpan = lerp(Math.log10(2_000_000), Math.log10(10), t);
        currentMaxYbp = Math.pow(10, logSpan);
        caption = formatZoomSpanCaption(currentMaxYbp);
      } else if (elapsed < 4700) {
        const t = easeInOutCubic((elapsed - 3800) / 900);
        const logSpan = lerp(Math.log10(10), Math.log10(targetMaxYbp), t);
        currentMaxYbp = Math.pow(10, logSpan);
        caption = "Every era on one fair log scale.";
      } else {
        currentMaxYbp = targetMaxYbp;
        caption = undefined;
      }

      drawStoryCardOnCanvas(canvas, {
        story,
        trends,
        format,
        platform,
        morphT: 1,
        overrideMaxYbp: currentMaxYbp,
        overrideCaption: caption,
        hookElapsedMs: elapsed,
        shareUrlLabel,
        takeOverlay,
      });
      return;
    }

    // Legacy linear -> log reveal
    const HOLD_LINEAR_MS = 1500;
    const MORPH_MS = 2300;
    let morphT = 1;
    let caption: string | undefined;

    if (elapsed < HOLD_LINEAR_MS) {
      morphT = 0;
      caption = "On a normal chart, 99.9% of history is flat.";
    } else if (elapsed < HOLD_LINEAR_MS + MORPH_MS) {
      const t = (elapsed - HOLD_LINEAR_MS) / MORPH_MS;
      morphT = easeInOutCubic(Math.min(1, Math.max(0, t)));
      caption = "On Humanity Curve, every era gets room.";
    } else {
      morphT = 1;
      caption = undefined;
    }

    drawStoryCardOnCanvas(canvas, {
      story,
      trends,
      format,
      platform,
      morphT,
      overrideCaption: caption,
      hookElapsedMs: Math.max(0, elapsed - HOLD_LINEAR_MS),
      shareUrlLabel,
      takeOverlay,
    });
  };

  // Render initial frame before starting recorder so frame 0 has the URL & layout
  drawFrameAt(0);

  recorder.start(250);
  const startTs = performance.now();

  await new Promise<void>((resolve) => {
    const tick = (now: number) => {
      const elapsed = now - startTs;
      const frac = Math.min(1, elapsed / TOTAL_MS);
      onProgress?.(frac);
      drawFrameAt(elapsed);

      if (elapsed < TOTAL_MS) {
        requestAnimationFrame(tick);
      } else {
        resolve();
      }
    };

    requestAnimationFrame(tick);
  });

  recorder.stop();
  stream.getTracks().forEach((tr) => tr.stop());
  const blob = await stopped;
  onProgress?.(1);

  return { blob, ext, mimeType, format };
}
