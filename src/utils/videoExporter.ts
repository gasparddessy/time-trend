import { ArrayBufferTarget, Muxer } from "mp4-muxer";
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
  ext: "mp4";
  mimeType: string;
  format: VideoFormat;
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
 * Records a crisp 30fps H.264 `.mp4` video in 4:5 (`portrait`) or 9:16 (`story`):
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
    animationStyle = "draw_spike",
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

  const spec = SHARE_FORMAT_SPECS[format];
  const canvas = document.createElement("canvas");
  canvas.width = spec.width;
  canvas.height = spec.height;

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
