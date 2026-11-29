import { ArrayBufferTarget, Muxer } from "mp4-muxer";
import { GIFEncoder, quantize, applyPalette } from "gifenc";
import { getTimeWindow, yearsSinceYear } from "../data/builtinTrends";
import { orderTrendsForStory } from "../data/stories";
import type { GuessCardOverlay, SharePlatform, Story, Trend } from "../types/trend";
import { formatValueHuman } from "./formatters";
import {
  CARD_ANIMATION_MS,
  CARD_EXPORT_HOLD_MS,
  CARD_EXPORT_TOTAL_MS,
  computeCardTimelineFrame,
} from "./cardTimeline";
import { easeInOutCubic, getStoryKeyYear, lerp, resolveSmartScaleProfile } from "./scales";
import {
  drawStoryCardOnCanvas,
  formatGrowthMultiplier,
  type RenderStoryCardOptions,
  type TakeCardOverlay,
} from "./storyCardRenderer";
import { APP_DISPLAY_DOMAIN } from "./urlState";

export type AnimationTemplateId =
  | "draw_spike"
  | "scale_shock"
  | "then_vs_now"
  | "zoom_out"
  | "crossover"
  | "you_vs_history";

export const ANIMATION_TEMPLATE_LABELS: Record<AnimationTemplateId, string> = {
  draw_spike: "Draw & spike",
  scale_shock: "Scale shock",
  then_vs_now: "Then vs now",
  zoom_out: "Zoom out",
  crossover: "Crossover",
  you_vs_history: "You vs history",
};

export type VideoAnimationStyle =
  | "timeline"
  | "draw_spike"
  | "scale_shock"
  | "reveal"
  | "powers_zoom";
export type VideoFormat = "portrait" | "story" | "landscape";

/**
 * WP16.5: Canonical video export dimensions (even pixel dimensions for H.264):
 * - 4:5 portrait: 1080 × 1350
 * - 9:16 story: 1080 × 1920
 * - 16:9 landscape: 1280 × 720
 */
export const VIDEO_FORMAT_DIMENSIONS: Record<
  VideoFormat,
  { width: number; height: number }
> = {
  portrait: { width: 1080, height: 1350 },
  story: { width: 1080, height: 1920 },
  landscape: { width: 1280, height: 720 },
};

/**
 * WP16.5: Looping 4:5 GIF specification — 540×675, 12 fps, strictly under 8 MB.
 */
export const GIF_EXPORT_SPEC = {
  width: 540,
  height: 675,
  fps: 12,
  maxBytes: 8 * 1024 * 1024,
} as const;

export interface RevealVideoResult {
  blob: Blob;
  ext: "mp4";
  mimeType: string;
  format: VideoFormat;
}

export interface RevealGifResult {
  blob: Blob;
  ext: "gif";
  mimeType: "image/gif";
  width: number;
  height: number;
  frameCount: number;
}

export const UNSUPPORTED_VIDEO_MESSAGE =
  "Video export needs Chrome, Edge or Safari";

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

export interface ScaleShockFrame extends DrawSpikeFrame {
  /** Dynamic Y-axis ceiling (null once settled on final full-scale frame) */
  overrideYMax: number | null;
}

/**
 * Phase B "Scale Shock" auto-zooming Y-axis frame planner:
 * 1) Draws the pre-spike era zoomed tightly onto early values so the past looks calm.
 * 2) Pauses briefly at the inflection point.
 * 3) As the modern spike rockets upward, dynamically zooms the Y-axis out to full scale,
 *    visually compressing the earlier era into the bottom of the frame.
 * 4) Holds razor-sharp on the finished card for 2s before looping.
 */
export function computeScaleShockFrame(params: {
  elapsedMs: number;
  story: Story;
  primaryTrend: Trend | undefined;
  maxYbp: number;
  keyYearYbp?: number | null;
  keyYearLabel?: string | null;
}): ScaleShockFrame {
  const { elapsedMs, story, primaryTrend, maxYbp, keyYearYbp, keyYearLabel } = params;
  const base = computeDrawSpikeFrame({
    elapsedMs,
    maxYbp,
    p: story.p,
    keyYearYbp: story.inflection?.ybp ?? keyYearYbp,
    keyYearLabel: keyYearLabel,
  });

  if (!primaryTrend || primaryTrend.points.length < 3 || story.yMode !== "multi") {
    return { ...base, overrideYMax: null };
  }

  const pts = primaryTrend.points;
  // Refine live counter label from actual trend point timeLabels for sub-year / modern curves
  const ptIdx = Math.min(
    pts.length - 1,
    Math.floor(Math.max(0, Math.min(1, base.drawProgress)) * (pts.length - 1))
  );
  const resolvedLabel =
    base.phase === "hold" ? null : pts[ptIdx]?.timeLabel ?? base.yearCounterLabel;

  const vals = pts.map((pt) => pt.value).filter((v) => v > 0);
  const fullMax = Math.max(...vals);
  const inflectionIdx = story.inflection
    ? Math.max(
        1,
        pts.findIndex((pt) => pt.yearsBeforePresent <= story.inflection!.ybp * 1.02)
      )
    : Math.max(1, Math.floor(pts.length * 0.55));
  const earlySlice = pts.slice(0, Math.max(2, inflectionIdx + 1));
  const earlyMax = Math.max(...earlySlice.map((pt) => pt.value));

  if (fullMax <= earlyMax * 1.35 || base.phase === "hold") {
    return {
      ...base,
      yearCounterLabel: resolvedLabel,
      overrideYMax: null,
    };
  }

  const scaleProfile = resolveSmartScaleProfile({
    activeTrends: [primaryTrend],
    maxYbp,
    yMode: story.yMode,
  });
  const isLogY = scaleProfile.yAxisKind === "log";
  const startCeiling = earlyMax * 1.25;
  const endCeiling = fullMax * 1.08;

  let overrideYMax: number | null = startCeiling;
  if (elapsedMs >= DRAW_SPIKE_PAUSE_END_MS && elapsedMs < DRAW_SPIKE_SPIKE_END_MS) {
    const t = easeInOutCubic(
      (elapsedMs - DRAW_SPIKE_PAUSE_END_MS) /
        Math.max(1, DRAW_SPIKE_SPIKE_END_MS - DRAW_SPIKE_PAUSE_END_MS)
    );
    overrideYMax = isLogY
      ? Math.pow(
          10,
          lerp(
            Math.log10(Math.max(1e-9, startCeiling)),
            Math.log10(Math.max(1e-9, endCeiling)),
            t
          )
        )
      : lerp(startCeiling, endCeiling, t);
  } else if (elapsedMs >= DRAW_SPIKE_SPIKE_END_MS) {
    overrideYMax = null;
  }

  return {
    ...base,
    yearCounterLabel: resolvedLabel,
    overrideYMax,
  };
}

const MP4_MEDIA_RECORDER_MIMES = [
  "video/mp4;codecs=avc1.42E01E",
  "video/mp4;codecs=avc1.42001E",
  "video/mp4",
] as const;

/**
 * WP14.6: Returns an MP4 MediaRecorder MIME type if supported, else `null`.
 * Never falls back to WebM.
 */
export function pickSupportedMp4MediaRecorderMime(): string | null {
  if (typeof MediaRecorder === "undefined" || typeof MediaRecorder.isTypeSupported !== "function") {
    return null;
  }
  for (const mime of MP4_MEDIA_RECORDER_MIMES) {
    try {
      if (MediaRecorder.isTypeSupported(mime)) return mime;
    } catch {
      // Ignore probe error
    }
  }
  return null;
}

export function isWebCodecsMp4Supported(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof (globalThis as Record<string, unknown>).VideoEncoder === "function" &&
    typeof (globalThis as Record<string, unknown>).VideoFrame === "function"
  );
}

/**
 * WP14.6: Video export is enabled ONLY when we can produce a genuine H.264 `.mp4`
 * (via native MP4 MediaRecorder OR WebCodecs VideoEncoder + mp4-muxer).
 */
export function isRevealVideoSupported(): boolean {
  if (typeof window === "undefined" || typeof document === "undefined") {
    return false;
  }
  const hasMp4Recorder =
    pickSupportedMp4MediaRecorderMime() !== null &&
    typeof document.createElement("canvas").captureStream === "function";
  return hasMp4Recorder || isWebCodecsMp4Supported();
}

/**
 * Builds the permanent short URL drawn on every video frame: `hucurve.com/s/<slug>`.
 */
export function buildVideoFooterUrlLabel(
  story: Pick<Story, "presetId" | "id">,
  takeId?: string | null
): string {
  const slug = (story.presetId || story.id || "weapons")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, "");
  const base = `${APP_DISPLAY_DOMAIN}/s/${slug || "weapons"}`;
  if (takeId && takeId.trim()) {
    return `${base}?take=${takeId.trim()}`;
  }
  return base;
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

export function computeLogAxisFraction(ybp: number, maxYbp: number, p: number): number {
  const safeMax = Math.max(2, maxYbp);
  const clampedYbp = Math.max(1, Math.min(safeMax, ybp));
  const linearLogFrac = 1 - Math.log10(clampedYbp) / Math.log10(safeMax);
  return Math.pow(Math.max(0, Math.min(1, linearLogFrac)), p);
}

export function invertLogAxisFraction(frac: number, maxYbp: number, p: number): number {
  const safeMax = Math.max(2, maxYbp);
  const clamped = Math.max(0, Math.min(1, frac));
  const linearLogFrac = Math.pow(clamped, 1 / Math.max(0.2, p));
  return Math.pow(safeMax, 1 - linearLogFrac);
}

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

function formatZoomSpanCaption(ybp: number): string {
  if (ybp >= 500_000) return "Span: 2,000,000 years";
  if (ybp >= 10_000) return `Span: ${Math.round(ybp / 1000)}k years`;
  if (ybp >= 1_000) return `Span: ${(ybp / 1000).toFixed(1).replace(/\.0$/, "")}k years`;
  return `Span: Last ${Math.max(10, Math.round(ybp))} years`;
}

/**
 * WP14.6: Encodes deterministic 30fps H.264 MP4 directly via WebCodecs VideoEncoder + mp4-muxer.
 * Guarantees genuine `.mp4` output on Chrome & Edge even when MediaRecorder only supports WebM.
 */
async function encodeCanvasWithWebCodecsMp4(params: {
  canvas: HTMLCanvasElement;
  totalMs: number;
  fps?: number;
  drawFrameAt: (elapsedMs: number) => void;
  onProgress?: (fraction: number) => void;
}): Promise<Blob> {
  const { canvas, totalMs, fps = 30, drawFrameAt, onProgress } = params;
  // H.264 requires even dimensions
  const width = canvas.width % 2 === 0 ? canvas.width : canvas.width - 1;
  const height = canvas.height % 2 === 0 ? canvas.height : canvas.height - 1;
  if (canvas.width !== width) canvas.width = width;
  if (canvas.height !== height) canvas.height = height;

  const target = new ArrayBufferTarget();
  const muxer = new Muxer({
    target,
    video: {
      codec: "avc",
      width,
      height,
    },
    fastStart: "in-memory",
    firstTimestampBehavior: "offset",
  });

  let encodeError: Error | null = null;
  const encoder = new VideoEncoder({
    output: (chunk, meta) => {
      muxer.addVideoChunk(chunk, meta);
    },
    error: (err) => {
      encodeError = err instanceof Error ? err : new Error("H.264 encoding failed.");
    },
  });

  const codecCandidates = ["avc1.640028", "avc1.4d0028", "avc1.420028", "avc1.42E01E"];
  let selectedCodec: string | null = null;
  for (const codec of codecCandidates) {
    try {
      const support = await VideoEncoder.isConfigSupported({
        codec,
        width,
        height,
        bitrate: 5_000_000,
        framerate: fps,
      });
      if (support.supported) {
        selectedCodec = codec;
        break;
      }
    } catch {
      // Try next profile
    }
  }
  if (!selectedCodec) {
    throw new Error(UNSUPPORTED_VIDEO_MESSAGE);
  }

  encoder.configure({
    codec: selectedCodec,
    width,
    height,
    bitrate: 5_000_000,
    framerate: fps,
  });

  const totalFrames = Math.max(1, Math.round((totalMs / 1000) * fps));
  const frameDurationUs = Math.round(1_000_000 / fps);

  for (let i = 0; i <= totalFrames; i++) {
    if (encodeError) throw encodeError;
    const elapsedMs = (i / fps) * 1000;
    drawFrameAt(Math.min(totalMs, elapsedMs));

    const vf = new VideoFrame(canvas, {
      timestamp: i * frameDurationUs,
      duration: frameDurationUs,
    });
    const keyFrame = i % (fps * 2) === 0;
    encoder.encode(vf, { keyFrame });
    vf.close();

    onProgress?.(Math.min(0.98, i / totalFrames));
    // Yield periodically to keep UI responsive
    if (i % 6 === 0) {
      await new Promise((r) => setTimeout(r, 0));
    }
  }

  await encoder.flush();
  encoder.close();
  if (encodeError) throw encodeError;

  muxer.finalize();
  return new Blob([target.buffer], { type: "video/mp4" });
}

/**
 * Phase 17 Part D: Pure frame planner for the unified app+share card timeline.
 * Plays the exact 6.0s app sequence, followed by a 2.0s hold on the final frame (8.0s total)
 * with `hucurve.com/s/<slug>` (or remix id) and `"Unverified data"` on every frame when applicable.
 */
export function computeTimelineExportFrameOptions(params: {
  story: Story;
  trends: Trend[];
  format: VideoFormat;
  platform?: SharePlatform;
  elapsedMs: number;
  takeOverlay?: TakeCardOverlay | null;
  takeId?: string | null;
}): RenderStoryCardOptions {
  const {
    story,
    trends,
    format,
    platform = "x",
    elapsedMs,
    takeOverlay = null,
    takeId = null,
  } = params;
  const dims = VIDEO_FORMAT_DIMENSIONS[format];
  const shareUrlLabel = buildVideoFooterUrlLabel(story, takeId);
  const orderedActive = orderTrendsForStory(
    trends.filter((t) => story.trendIds.includes(t.id)),
    story
  );
  const timelineFrame = computeCardTimelineFrame({
    story,
    activeTrends: orderedActive,
    elapsedMs: Math.min(CARD_ANIMATION_MS, Math.max(0, elapsedMs)),
    reducedMotion: false,
  });

  return {
    story,
    trends,
    format,
    platform,
    morphT: 1,
    drawProgress: timelineFrame.mainDrawProgress,
    yearCounterLabel: timelineFrame.tipYearLabel,
    yearCounterHighlight: timelineFrame.keyMomentReached && timelineFrame.tipYearLabel !== null,
    shareUrlLabel,
    takeOverlay,
    overrideWidth: dims.width,
    overrideHeight: dims.height,
    timelineFrame,
  };
}

/**
 * Phase 17 Part D: GIF frame schedule for the unified 6.0s card timeline + 2.0s final hold.
 * Runs at 12fps through the 4.5s active motion + breathing pulse, then holds the crisp final frame for 2.0s.
 */
export function buildTimelineGifFrameSchedule(): Array<{
  elapsedMs: number;
  delayMs: number;
}> {
  const stepMs = Math.round(1000 / GIF_EXPORT_SPEC.fps); // ~83ms
  const schedule: Array<{ elapsedMs: number; delayMs: number }> = [];
  for (let t = 0; t < CARD_ANIMATION_MS; t += stepMs) {
    schedule.push({ elapsedMs: t, delayMs: stepMs });
  }
  schedule.push({
    elapsedMs: CARD_ANIMATION_MS,
    delayMs: CARD_EXPORT_HOLD_MS,
  });
  return schedule;
}

/**
 * Records a crisp 30fps H.264 `.mp4` video in 4:5 (`portrait`), 9:16 (`story`), or 16:9 (`landscape`):
 * - Defaults to the unified Phase 17 Part D timeline (6.0s animation + 2.0s final hold = 8.0s).
 * - Uses native MP4 MediaRecorder when available, otherwise WebCodecs VideoEncoder + mp4-muxer.
 * - NEVER emits `.webm`.
 * - Draws `hucurve.com/s/<slug>` on every frame while strictly preserving attribution rules.
 */
export async function recordRevealVideo(params: {
  story: Story;
  trends: Trend[];
  format?: VideoFormat;
  platform?: SharePlatform;
  animationStyle?: VideoAnimationStyle;
  takeOverlay?: TakeCardOverlay | null;
  takeId?: string | null;
  onProgress?: (fraction: number) => void;
}): Promise<RevealVideoResult> {
  const {
    story,
    trends,
    format = "portrait",
    platform = "instagram",
    animationStyle = "timeline",
    takeOverlay = null,
    takeId = null,
    onProgress,
  } = params;

  if (!isRevealVideoSupported()) {
    throw new Error(UNSUPPORTED_VIDEO_MESSAGE);
  }

  if (document.fonts?.ready) {
    try {
      await document.fonts.ready;
    } catch {
      // Proceed with fallback fonts
    }
  }

  const dims = VIDEO_FORMAT_DIMENSIONS[format];
  const canvas = document.createElement("canvas");
  canvas.width = dims.width;
  canvas.height = dims.height;

  const targetMaxYbp = getTimeWindow(story.timeWindow).maxYbp;
  const shareUrlLabel = buildVideoFooterUrlLabel(story, takeId);
  const orderedActive = orderTrendsForStory(
    trends.filter((t) => story.trendIds.includes(t.id)),
    story
  );
  const keyYear = getStoryKeyYear(
    orderedActive[0],
    targetMaxYbp,
    orderedActive.slice(1)
  );

  const TOTAL_MS =
    animationStyle === "timeline"
      ? CARD_EXPORT_TOTAL_MS
      : animationStyle === "draw_spike" || animationStyle === "scale_shock"
        ? DRAW_SPIKE_TOTAL_MS
        : 6500;

  const drawFrameAt = (elapsed: number) => {
    if (animationStyle === "timeline") {
      drawStoryCardOnCanvas(
        canvas,
        computeTimelineExportFrameOptions({
          story,
          trends,
          format,
          platform,
          elapsedMs: elapsed,
          takeOverlay,
          takeId,
        })
      );
      return;
    }

    if (animationStyle === "scale_shock") {
      const frame = computeScaleShockFrame({
        elapsedMs: elapsed,
        story,
        primaryTrend: orderedActive[0],
        maxYbp: targetMaxYbp,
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
        overrideYMax: frame.overrideYMax,
        shareUrlLabel,
        takeOverlay,
        overrideWidth: dims.width,
        overrideHeight: dims.height,
      });
      return;
    }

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
        overrideWidth: dims.width,
        overrideHeight: dims.height,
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
        overrideWidth: dims.width,
        overrideHeight: dims.height,
      });
      return;
    }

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
      overrideWidth: dims.width,
      overrideHeight: dims.height,
    });
  };

  // Path 1: Native MP4 MediaRecorder (Safari / modern Chrome)
  const mp4Mime = pickSupportedMp4MediaRecorderMime();
  if (mp4Mime && typeof canvas.captureStream === "function") {
    const stream = canvas.captureStream(30);
    const chunks: BlobPart[] = [];
    const recorder = new MediaRecorder(stream, {
      mimeType: mp4Mime,
      videoBitsPerSecond: 5_000_000,
    });
    recorder.ondataavailable = (e) => {
      if (e.data && e.data.size > 0) chunks.push(e.data);
    };
    const stopped = new Promise<Blob>((resolve, reject) => {
      recorder.onstop = () => resolve(new Blob(chunks, { type: "video/mp4" }));
      recorder.onerror = () => reject(new Error("MP4 recording failed."));
    });

    drawFrameAt(0);
    recorder.start(250);
    const startTs = performance.now();

    await new Promise<void>((resolve) => {
      const tick = (now: number) => {
        const elapsed = now - startTs;
        onProgress?.(Math.min(1, elapsed / TOTAL_MS));
        drawFrameAt(elapsed);
        if (elapsed < TOTAL_MS) requestAnimationFrame(tick);
        else resolve();
      };
      requestAnimationFrame(tick);
    });

    recorder.stop();
    stream.getTracks().forEach((tr) => tr.stop());
    const blob = await stopped;
    onProgress?.(1);
    return { blob, ext: "mp4", mimeType: "video/mp4", format };
  }

  // Path 2: WebCodecs VideoEncoder + mp4-muxer (universal H.264 MP4 without WebM fallback)
  if (isWebCodecsMp4Supported()) {
    const blob = await encodeCanvasWithWebCodecsMp4({
      canvas,
      totalMs: TOTAL_MS,
      fps: 30,
      drawFrameAt,
      onProgress,
    });
    onProgress?.(1);
    return { blob, ext: "mp4", mimeType: "video/mp4", format };
  }

  throw new Error(UNSUPPORTED_VIDEO_MESSAGE);
}

/**
 * WP16.5: Pure RGBA-frames -> looping GIF89a encoder built on `gifenc`.
 * Automatically steps palette colors down (96 -> 64 -> 32) if output ever exceeds 8 MB.
 */
export function encodeRgbaFramesToGif(
  frames: Array<{ rgba: Uint8ClampedArray; delayMs: number }>,
  width: number,
  height: number,
  maxColors = 96
): Uint8Array {
  const tryEncode = (colors: number): Uint8Array => {
    const gif = GIFEncoder();
    for (let i = 0; i < frames.length; i++) {
      const f = frames[i];
      const palette = quantize(f.rgba, colors, { format: "rgb565" });
      const index = applyPalette(f.rgba, palette, "rgb565");
      gif.writeFrame(index, width, height, {
        palette,
        delay: Math.max(20, Math.round(f.delayMs)),
        repeat: i === 0 ? 0 : undefined,
      });
    }
    gif.finish();
    return gif.bytes();
  };

  let bytes = tryEncode(maxColors);
  if (bytes.byteLength > GIF_EXPORT_SPEC.maxBytes && maxColors > 64) {
    bytes = tryEncode(64);
  }
  if (bytes.byteLength > GIF_EXPORT_SPEC.maxBytes) {
    bytes = tryEncode(32);
  }
  return bytes;
}

/**
 * WP16.5: Builds the 12fps Draw & Spike timeline for looping GIF export.
 * Collapses static pause and final 2s hold into single delayed frames to stay crisp and well under 8 MB.
 */
export function buildGifFrameSchedule(): Array<{ elapsedMs: number; delayMs: number }> {
  const stepMs = Math.round(1000 / GIF_EXPORT_SPEC.fps); // ~83ms
  const schedule: Array<{ elapsedMs: number; delayMs: number }> = [];
  // Drawing phase (0 .. 3400ms) at 12fps
  for (let t = 0; t < DRAW_SPIKE_DRAW_END_MS; t += stepMs) {
    schedule.push({ elapsedMs: t, delayMs: stepMs });
  }
  // Key-year pause (single crisp frame held 900ms)
  schedule.push({
    elapsedMs: DRAW_SPIKE_DRAW_END_MS + 100,
    delayMs: DRAW_SPIKE_PAUSE_END_MS - DRAW_SPIKE_DRAW_END_MS,
  });
  // Spike phase (4300 .. 5200ms) at 12fps
  for (let t = DRAW_SPIKE_PAUSE_END_MS; t < DRAW_SPIKE_SPIKE_END_MS; t += stepMs) {
    schedule.push({ elapsedMs: t, delayMs: stepMs });
  }
  // Final 2-second hold on finished card
  schedule.push({
    elapsedMs: DRAW_SPIKE_TOTAL_MS,
    delayMs: DRAW_SPIKE_HOLD_MS,
  });
  return schedule;
}

/**
 * WP16.5: Exports a looping 4:5 GIF (540×675, 12 fps, < 8 MB) with `hucurve.com/s/<slug>`
 * rendered legibly on every frame. Works in every modern browser without WebCodecs.
 */
export async function recordRevealGif(params: {
  story: Story;
  trends: Trend[];
  platform?: SharePlatform;
  animationStyle?: VideoAnimationStyle;
  takeOverlay?: TakeCardOverlay | null;
  takeId?: string | null;
  onProgress?: (fraction: number) => void;
}): Promise<RevealGifResult> {
  const {
    story,
    trends,
    platform = "x",
    animationStyle = "timeline",
    takeOverlay = null,
    takeId = null,
    onProgress,
  } = params;

  if (document.fonts?.ready) {
    try {
      await document.fonts.ready;
    } catch {
      // Proceed with fallback fonts
    }
  }

  const hiDims = VIDEO_FORMAT_DIMENSIONS.portrait; // 1080×1350 for crisp downsampling
  const hiCanvas = document.createElement("canvas");
  hiCanvas.width = hiDims.width;
  hiCanvas.height = hiDims.height;

  const gifCanvas = document.createElement("canvas");
  gifCanvas.width = GIF_EXPORT_SPEC.width;
  gifCanvas.height = GIF_EXPORT_SPEC.height;
  const gifCtx = gifCanvas.getContext("2d", { willReadFrequently: true });
  if (!gifCtx) throw new Error("Canvas 2D context unavailable for GIF export.");
  gifCtx.imageSmoothingEnabled = true;
  gifCtx.imageSmoothingQuality = "high";

  const targetMaxYbp = getTimeWindow(story.timeWindow).maxYbp;
  const shareUrlLabel = buildVideoFooterUrlLabel(story, takeId);
  const orderedActive = orderTrendsForStory(
    trends.filter((t) => story.trendIds.includes(t.id)),
    story
  );
  const keyYear = getStoryKeyYear(
    orderedActive[0],
    targetMaxYbp,
    orderedActive.slice(1)
  );

  const schedule =
    animationStyle === "timeline"
      ? buildTimelineGifFrameSchedule()
      : buildGifFrameSchedule();
  const captured: Array<{ rgba: Uint8ClampedArray; delayMs: number }> = [];

  for (let i = 0; i < schedule.length; i++) {
    const item = schedule[i];
    if (animationStyle === "timeline") {
      drawStoryCardOnCanvas(
        hiCanvas,
        computeTimelineExportFrameOptions({
          story,
          trends,
          format: "portrait",
          platform,
          elapsedMs: item.elapsedMs,
          takeOverlay,
          takeId,
        })
      );
    } else {
      const shockFrame =
        animationStyle === "scale_shock"
          ? computeScaleShockFrame({
              elapsedMs: item.elapsedMs,
              story,
              primaryTrend: orderedActive[0],
              maxYbp: targetMaxYbp,
              keyYearYbp: keyYear?.ybp,
              keyYearLabel: keyYear?.label,
            })
          : null;
      const frame =
        shockFrame ??
        computeDrawSpikeFrame({
          elapsedMs: item.elapsedMs,
          maxYbp: targetMaxYbp,
          p: story.p,
          keyYearYbp: keyYear?.ybp,
          keyYearLabel: keyYear?.label,
        });
      drawStoryCardOnCanvas(hiCanvas, {
        story,
        trends,
        format: "portrait",
        platform,
        morphT: 1,
        drawProgress: frame.drawProgress,
        yearCounterLabel: frame.yearCounterLabel,
        yearCounterHighlight: frame.yearCounterHighlight,
        overrideYMax: shockFrame?.overrideYMax ?? null,
        shareUrlLabel,
        takeOverlay,
        overrideWidth: hiDims.width,
        overrideHeight: hiDims.height,
      });
    }

    gifCtx.clearRect(0, 0, GIF_EXPORT_SPEC.width, GIF_EXPORT_SPEC.height);
    gifCtx.drawImage(
      hiCanvas,
      0,
      0,
      GIF_EXPORT_SPEC.width,
      GIF_EXPORT_SPEC.height
    );
    const imgData = gifCtx.getImageData(
      0,
      0,
      GIF_EXPORT_SPEC.width,
      GIF_EXPORT_SPEC.height
    );
    captured.push({ rgba: imgData.data, delayMs: item.delayMs });
    onProgress?.(Math.min(0.85, (i + 1) / schedule.length * 0.85));
    if (i % 4 === 0) {
      await new Promise((r) => setTimeout(r, 0));
    }
  }

  const bytes = encodeRgbaFramesToGif(
    captured,
    GIF_EXPORT_SPEC.width,
    GIF_EXPORT_SPEC.height,
    96
  );
  onProgress?.(1);
  return {
    blob: new Blob([bytes.slice()], { type: "image/gif" }),
    ext: "gif",
    mimeType: "image/gif",
    width: GIF_EXPORT_SPEC.width,
    height: GIF_EXPORT_SPEC.height,
    frameCount: captured.length,
  };
}

export interface TemplateFrameParams {
  template: AnimationTemplateId;
  elapsedMs: number;
  story: Story;
  trends: Trend[];
  format: VideoFormat;
  platform?: SharePlatform;
  takeOverlay?: TakeCardOverlay | null;
  takeId?: string | null;
  highlightYear?: number | null;
  zoomStartYearsAgo?: number;
  caption?: string | null;
  lifetimeBirthYear?: number | null;
  guessOverlay?: GuessCardOverlay | null;
}

function findNearestPointForYear(trend: Trend | undefined, targetYear: number | null) {
  if (!trend || trend.points.length === 0) return null;
  if (targetYear === null) {
    return trend.points[Math.min(trend.points.length - 1, Math.floor(trend.points.length * 0.45))];
  }
  const targetYbp = Math.max(1, yearsSinceYear(targetYear));
  let best = trend.points[0];
  let bestDiff = Infinity;
  for (const pt of trend.points) {
    const diff = Math.abs(Math.log10(Math.max(1, pt.yearsBeforePresent)) - Math.log10(targetYbp));
    if (diff < bestDiff) {
      bestDiff = diff;
      best = pt;
    }
  }
  return best;
}

/**
 * WP16.1: Pure frame planner for all 5 Humanity Curve animated templates.
 * Guarantees every frame of every template includes `shareUrlLabel`, author attribution,
 * data-grounded values only, and ends with a 2-second hold on the complete signed card.
 */
export function computeTemplateFrameOptions(
  params: TemplateFrameParams
): RenderStoryCardOptions {
  const {
    template,
    elapsedMs,
    story,
    trends,
    format,
    platform = "x",
    takeOverlay = null,
    takeId = null,
    highlightYear = null,
    zoomStartYearsAgo = 4,
    caption = null,
    lifetimeBirthYear = null,
    guessOverlay = null,
  } = params;

  const dims = VIDEO_FORMAT_DIMENSIONS[format];
  const targetMaxYbp = getTimeWindow(story.timeWindow).maxYbp;
  const shareUrlLabel = buildVideoFooterUrlLabel(story, takeId);
  const orderedActive = orderTrendsForStory(
    trends.filter((t) => story.trendIds.includes(t.id)),
    story
  );
  const primary = orderedActive[0];
  const keyYear = getStoryKeyYear(primary, targetMaxYbp, orderedActive.slice(1));
  const resolvedHighlightYbp =
    highlightYear !== null
      ? Math.max(1, yearsSinceYear(highlightYear))
      : keyYear?.ybp ?? null;
  const resolvedHighlightLabel =
    highlightYear !== null ? String(highlightYear) : keyYear?.label ?? null;

  const base: RenderStoryCardOptions = {
    story,
    trends,
    format,
    platform,
    morphT: 1,
    shareUrlLabel,
    takeOverlay,
    lifetimeBirthYear,
    guessOverlay,
    overrideWidth: dims.width,
    overrideHeight: dims.height,
  };

  if (template === "scale_shock") {
    const frame = computeScaleShockFrame({
      elapsedMs,
      story,
      primaryTrend: primary,
      maxYbp: targetMaxYbp,
      keyYearYbp: resolvedHighlightYbp,
      keyYearLabel: resolvedHighlightLabel,
    });
    return {
      ...base,
      drawProgress: frame.drawProgress,
      yearCounterLabel: frame.yearCounterLabel,
      yearCounterHighlight: frame.yearCounterHighlight,
      overrideYMax: frame.overrideYMax,
      hookElapsedMs: elapsedMs,
      overrideCaption:
        frame.phase === "key_year_pause" && caption ? caption : undefined,
    };
  }

  if (template === "draw_spike") {
    const frame = computeDrawSpikeFrame({
      elapsedMs,
      maxYbp: targetMaxYbp,
      p: story.p,
      keyYearYbp: resolvedHighlightYbp,
      keyYearLabel: resolvedHighlightLabel,
    });
    return {
      ...base,
      drawProgress: frame.drawProgress,
      yearCounterLabel: frame.yearCounterLabel,
      yearCounterHighlight: frame.yearCounterHighlight,
      hookElapsedMs: elapsedMs,
      overrideCaption:
        frame.phase === "key_year_pause" && caption ? caption : undefined,
    };
  }

  if (template === "then_vs_now") {
    const thenPt = findNearestPointForYear(primary, highlightYear);
    const nowPt = primary?.points[primary.points.length - 1] ?? null;
    const progress = Math.min(1, Math.max(0, elapsedMs / DRAW_SPIKE_SPIKE_END_MS));
    const eased = easeInOutCubic(progress);
    const revealT = Math.min(1, Math.max(0, (elapsedMs - 900) / 1400));
    const ratio =
      thenPt && nowPt && thenPt.value > 0 ? nowPt.value / thenPt.value : 1;
    // Smooth logarithmic count-up of multiplier from ×1 to final real ratio
    const animatedRatio =
      ratio > 1
        ? Math.pow(10, lerp(0, Math.log10(ratio), easeInOutCubic(revealT)))
        : ratio < 1
          ? Math.pow(10, lerp(0, Math.log10(Math.max(1e-12, ratio)), easeInOutCubic(revealT)))
          : 1;
    const finalMultiplier =
      thenPt && nowPt
        ? formatGrowthMultiplier(thenPt.value, nowPt.value)
        : "×1";
    const animatedMult =
      elapsedMs >= DRAW_SPIKE_SPIKE_END_MS
        ? finalMultiplier
        : formatGrowthMultiplier(1, animatedRatio);

    return {
      ...base,
      drawProgress: Math.max(0.05, eased),
      thenVsNowOverlay:
        thenPt && nowPt && primary
          ? {
              thenYearLabel: thenPt.timeLabel,
              thenValueLabel: formatValueHuman(thenPt.value, primary.shortUnit),
              nowYearLabel: nowPt.timeLabel,
              nowValueLabel: formatValueHuman(nowPt.value, primary.shortUnit),
              multiplierLabel: animatedMult,
              revealT,
            }
          : null,
      overrideCaption:
        elapsedMs < DRAW_SPIKE_SPIKE_END_MS && caption ? caption : undefined,
    };
  }

  if (template === "zoom_out") {
    const startYbp = Math.max(2, Math.min(15, zoomStartYearsAgo));
    const t = easeInOutCubic(Math.min(1, Math.max(0, elapsedMs / DRAW_SPIKE_SPIKE_END_MS)));
    const logSpan = lerp(Math.log10(startYbp), Math.log10(targetMaxYbp), t);
    const currentMaxYbp =
      elapsedMs >= DRAW_SPIKE_SPIKE_END_MS ? targetMaxYbp : Math.pow(10, logSpan);
    const spanCaption =
      elapsedMs >= DRAW_SPIKE_SPIKE_END_MS
        ? undefined
        : currentMaxYbp < 15
          ? `Zoomed in: last ${Math.max(2, Math.round(currentMaxYbp))} years`
          : formatZoomSpanCaption(currentMaxYbp);

    return {
      ...base,
      drawProgress: 1,
      overrideMaxYbp: currentMaxYbp,
      overrideCaption: spanCaption,
    };
  }

  if (template === "crossover") {
    const frame = computeDrawSpikeFrame({
      elapsedMs,
      maxYbp: targetMaxYbp,
      p: story.p,
      keyYearYbp: resolvedHighlightYbp,
      keyYearLabel: resolvedHighlightLabel,
    });
    const pulseActive = elapsedMs >= DRAW_SPIKE_DRAW_END_MS * 0.9;
    const pulseT = pulseActive
      ? Math.min(1, (elapsedMs - DRAW_SPIKE_DRAW_END_MS * 0.9) / 1400)
      : 0;
    return {
      ...base,
      drawProgress: frame.drawProgress,
      yearCounterLabel: frame.yearCounterLabel,
      yearCounterHighlight: frame.yearCounterHighlight,
      crossoverPulse:
        pulseActive && resolvedHighlightYbp !== null
          ? {
              ybp: resolvedHighlightYbp,
              label: resolvedHighlightLabel
                ? `Turning point · ${resolvedHighlightLabel}`
                : "Turning point",
              pulseT,
            }
          : null,
      overrideCaption:
        frame.phase === "key_year_pause" && caption ? caption : undefined,
    };
  }

  // `you_vs_history`: Lifetime shading reveal OR Guess-morphing-into-truth
  const activeBirthYear = lifetimeBirthYear ?? (highlightYear && highlightYear >= 1900 ? highlightYear : null);
  const progress = easeInOutCubic(Math.min(1, Math.max(0, elapsedMs / DRAW_SPIKE_SPIKE_END_MS)));
  if (guessOverlay) {
    // First 1.6s: show user's guess; 1.6s -> 4.8s: morph guess smoothly into truth; 5.2s -> 7.2s: 2s hold
    const morphT =
      elapsedMs < 1600
        ? 0
        : elapsedMs >= DRAW_SPIKE_SPIKE_END_MS
          ? 1
          : easeInOutCubic((elapsedMs - 1600) / (DRAW_SPIKE_SPIKE_END_MS - 1600));
    return {
      ...base,
      drawProgress: Math.min(1, 0.35 + progress * 0.65),
      guessMorphT: morphT,
      overrideCaption:
        elapsedMs < 1600
          ? "Your guess"
          : elapsedMs < DRAW_SPIKE_SPIKE_END_MS
            ? "Reality vs. your guess"
            : undefined,
    };
  }

  return {
    ...base,
    drawProgress: Math.max(0.08, progress),
    lifetimeBirthYear: activeBirthYear,
    yearCounterLabel:
      elapsedMs < DRAW_SPIKE_SPIKE_END_MS && activeBirthYear
        ? `Since ${activeBirthYear}`
        : null,
    yearCounterHighlight: elapsedMs >= DRAW_SPIKE_DRAW_END_MS && elapsedMs < DRAW_SPIKE_SPIKE_END_MS,
    overrideCaption:
      elapsedMs < DRAW_SPIKE_SPIKE_END_MS && caption ? caption : undefined,
  };
}

/**
 * WP16.1: Records an H.264 MP4 (4:5, 9:16, or 16:9) for any of the 5 templates.
 */
export async function recordTemplateVideo(
  params: Omit<TemplateFrameParams, "elapsedMs"> & {
    onProgress?: (fraction: number) => void;
  }
): Promise<RevealVideoResult> {
  if (!isRevealVideoSupported()) {
    throw new Error(UNSUPPORTED_VIDEO_MESSAGE);
  }
  if (document.fonts?.ready) {
    try {
      await document.fonts.ready;
    } catch {
      // Proceed
    }
  }

  const dims = VIDEO_FORMAT_DIMENSIONS[params.format];
  const canvas = document.createElement("canvas");
  canvas.width = dims.width;
  canvas.height = dims.height;

  const drawFrameAt = (elapsedMs: number) => {
    drawStoryCardOnCanvas(
      canvas,
      computeTemplateFrameOptions({ ...params, elapsedMs })
    );
  };

  const mp4Mime = pickSupportedMp4MediaRecorderMime();
  if (mp4Mime && typeof canvas.captureStream === "function") {
    const stream = canvas.captureStream(30);
    const chunks: BlobPart[] = [];
    const recorder = new MediaRecorder(stream, {
      mimeType: mp4Mime,
      videoBitsPerSecond: 5_000_000,
    });
    recorder.ondataavailable = (e) => {
      if (e.data && e.data.size > 0) chunks.push(e.data);
    };
    const stopped = new Promise<Blob>((resolve, reject) => {
      recorder.onstop = () => resolve(new Blob(chunks, { type: "video/mp4" }));
      recorder.onerror = () => reject(new Error("MP4 recording failed."));
    });
    drawFrameAt(0);
    recorder.start(250);
    const startTs = performance.now();
    await new Promise<void>((resolve) => {
      const tick = (now: number) => {
        const elapsed = now - startTs;
        params.onProgress?.(Math.min(1, elapsed / DRAW_SPIKE_TOTAL_MS));
        drawFrameAt(elapsed);
        if (elapsed < DRAW_SPIKE_TOTAL_MS) requestAnimationFrame(tick);
        else resolve();
      };
      requestAnimationFrame(tick);
    });
    recorder.stop();
    stream.getTracks().forEach((tr) => tr.stop());
    const blob = await stopped;
    params.onProgress?.(1);
    return { blob, ext: "mp4", mimeType: "video/mp4", format: params.format };
  }

  if (isWebCodecsMp4Supported()) {
    const blob = await encodeCanvasWithWebCodecsMp4({
      canvas,
      totalMs: DRAW_SPIKE_TOTAL_MS,
      fps: 30,
      drawFrameAt,
      onProgress: params.onProgress,
    });
    params.onProgress?.(1);
    return { blob, ext: "mp4", mimeType: "video/mp4", format: params.format };
  }

  throw new Error(UNSUPPORTED_VIDEO_MESSAGE);
}

/**
 * WP16.1: Exports a 4:5 looping GIF (540×675, 12fps, < 8 MB) for any of the 5 templates.
 */
export async function recordTemplateGif(
  params: Omit<TemplateFrameParams, "elapsedMs" | "format"> & {
    onProgress?: (fraction: number) => void;
  }
): Promise<RevealGifResult> {
  if (document.fonts?.ready) {
    try {
      await document.fonts.ready;
    } catch {
      // Proceed
    }
  }
  const hiDims = VIDEO_FORMAT_DIMENSIONS.portrait;
  const hiCanvas = document.createElement("canvas");
  hiCanvas.width = hiDims.width;
  hiCanvas.height = hiDims.height;

  const gifCanvas = document.createElement("canvas");
  gifCanvas.width = GIF_EXPORT_SPEC.width;
  gifCanvas.height = GIF_EXPORT_SPEC.height;
  const gifCtx = gifCanvas.getContext("2d", { willReadFrequently: true });
  if (!gifCtx) throw new Error("Canvas 2D context unavailable for GIF export.");
  gifCtx.imageSmoothingEnabled = true;
  gifCtx.imageSmoothingQuality = "high";

  const schedule = buildGifFrameSchedule();
  const captured: Array<{ rgba: Uint8ClampedArray; delayMs: number }> = [];

  for (let i = 0; i < schedule.length; i++) {
    const item = schedule[i];
    drawStoryCardOnCanvas(
      hiCanvas,
      computeTemplateFrameOptions({
        ...params,
        format: "portrait",
        elapsedMs: item.elapsedMs,
      })
    );
    gifCtx.clearRect(0, 0, GIF_EXPORT_SPEC.width, GIF_EXPORT_SPEC.height);
    gifCtx.drawImage(hiCanvas, 0, 0, GIF_EXPORT_SPEC.width, GIF_EXPORT_SPEC.height);
    const imgData = gifCtx.getImageData(0, 0, GIF_EXPORT_SPEC.width, GIF_EXPORT_SPEC.height);
    captured.push({ rgba: imgData.data, delayMs: item.delayMs });
    params.onProgress?.(Math.min(0.85, ((i + 1) / schedule.length) * 0.85));
    if (i % 4 === 0) await new Promise((r) => setTimeout(r, 0));
  }

  const bytes = encodeRgbaFramesToGif(captured, GIF_EXPORT_SPEC.width, GIF_EXPORT_SPEC.height, 96);
  params.onProgress?.(1);
  return {
    blob: new Blob([bytes.slice()], { type: "image/gif" }),
    ext: "gif",
    mimeType: "image/gif",
    width: GIF_EXPORT_SPEC.width,
    height: GIF_EXPORT_SPEC.height,
    frameCount: captured.length,
  };
}
