import { ArrayBufferTarget, Muxer } from "mp4-muxer";
import {
  getSlideDurationMs,
  resolveChartSlideAsStory,
} from "../data/storyDecks";
import type { ShareFormat, Trend } from "../types/trend";
import type {
  StoryDeck,
  StoryDeckTextSlide,
} from "../types/storyDeck";
import { computeCardTimelineFrame } from "./cardTimeline";
import { getEditorialPalette } from "./designTokens";
import { triggerDownload } from "./exporters";
import {
  drawStoryCardOnCanvas,
  SHARE_FORMAT_SPECS,
} from "./storyCardRenderer";
import { APP_DISPLAY_DOMAIN } from "./urlState";
import {
  UNSUPPORTED_VIDEO_MESSAGE,
  VIDEO_FORMAT_DIMENSIONS,
  type VideoFormat,
} from "./videoExporter";

const SERIF = "'Newsreader', Georgia, 'Times New Roman', serif";
const SANS = "'Inter', -apple-system, BlinkMacSystemFont, sans-serif";
const MONO = "'JetBrains Mono', ui-monospace, SFMono-Regular, monospace";

function wrapLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxW: number,
  maxLines: number
): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let cur = "";
  for (const word of words) {
    const test = cur ? `${cur} ${word}` : word;
    if (ctx.measureText(test).width > maxW && cur) {
      lines.push(cur);
      cur = word;
      if (lines.length >= maxLines - 1) break;
    } else {
      cur = test;
    }
  }
  if (cur) lines.push(cur);
  return lines.slice(0, maxLines);
}

/**
 * Draws a calm editorial Text / Hope / Reflection slide onto a 2D canvas,
 * matching Humanity Curve's strict light palette and typography.
 */
export function drawTextSlideOnCanvas(params: {
  ctx: CanvasRenderingContext2D;
  width: number;
  height: number;
  slide: StoryDeckTextSlide;
  slideIndex: number;
  totalSlides: number;
  deck: StoryDeck;
  elapsedMs: number;
}): void {
  const { ctx, width, height, slide, slideIndex, totalSlides, deck, elapsedMs } = params;
  const palette = getEditorialPalette("light");
  const isWide = width > height;
  const padX = Math.round(width * (isWide ? 0.1 : 0.09));
  const padY = Math.round(height * (isWide ? 0.09 : 0.065));
  const contentW = width - padX * 2;

  ctx.save();
  ctx.fillStyle = palette.surface;
  ctx.fillRect(0, 0, width, height);

  // Segmented Stories progress bar at top of frame
  const barGap = 8;
  const segW = (contentW - barGap * Math.max(0, totalSlides - 1)) / Math.max(1, totalSlides);
  const segH = isWide ? 4 : 5;
  const duration = getSlideDurationMs(slide);
  const slideProgress = Math.max(0, Math.min(1, elapsedMs / Math.max(1, duration)));
  for (let i = 0; i < totalSlides; i++) {
    const sx = padX + i * (segW + barGap);
    ctx.fillStyle = "#E5E7EB";
    ctx.fillRect(sx, padY, segW, segH);
    const fillFrac = i < slideIndex ? 1 : i === slideIndex ? slideProgress : 0;
    if (fillFrac > 0) {
      ctx.fillStyle = palette.accent;
      ctx.fillRect(sx, padY, segW * fillFrac, segH);
    }
  }

  // Calm word-in fade (0 -> 700ms)
  const headlineAlpha = Math.max(0, Math.min(1, elapsedMs / 650));
  const bodyAlpha = Math.max(0, Math.min(1, (elapsedMs - 450) / 550));

  const centerY = height * 0.48;
  const eyebrowText = (slide.eyebrow || (slide.tone === "hope" ? "A REASON FOR HOPE" : deck.title)).toUpperCase();
  const headlineSize = isWide ? 46 : Math.round(width * 0.058);
  const bodySize = isWide ? 22 : Math.round(width * 0.028);

  // Hairline accent bar + Eyebrow
  ctx.globalAlpha = headlineAlpha;
  ctx.fillStyle = slide.tone === "hope" ? "#1F7A4D" : palette.accent;
  ctx.fillRect(padX, centerY - headlineSize * 2.35, 48, 4);

  ctx.font = `700 ${isWide ? 15 : 20}px ${MONO}`;
  ctx.textAlign = "left";
  ctx.fillText(eyebrowText, padX, centerY - headlineSize * 1.75);

  // Main Editorial Serif Statement
  ctx.fillStyle = palette.textPrimary;
  ctx.font = `500 ${headlineSize}px ${SERIF}`;
  const headlineLines = wrapLines(ctx, slide.headline, contentW, 5);
  const lineH = Math.round(headlineSize * 1.2);
  let cursorY = centerY - ((headlineLines.length - 1) * lineH) / 2;
  for (const line of headlineLines) {
    ctx.fillText(line, padX, cursorY);
    cursorY += lineH;
  }

  // Supporting body sentence (fades in smoothly after headline)
  if (slide.body && bodyAlpha > 0.01) {
    ctx.globalAlpha = bodyAlpha;
    ctx.fillStyle = palette.textSecondary;
    ctx.font = `400 ${bodySize}px ${SANS}`;
    const bodyLines = wrapLines(ctx, slide.body, contentW * 0.92, 4);
    const bodyLineH = Math.round(bodySize * 1.48);
    let by = cursorY + (isWide ? 18 : 28);
    for (const bl of bodyLines) {
      ctx.fillText(bl, padX, by);
      by += bodyLineH;
    }
    cursorY = by;
  }

  // Optional author line for visitor-signed stories (never Gaspard's name)
  if (slide.authorName && bodyAlpha > 0.01) {
    ctx.globalAlpha = bodyAlpha;
    ctx.fillStyle = palette.textSecondary;
    ctx.font = `500 ${isWide ? 18 : 22}px ${SANS}`;
    ctx.fillText(`— ${slide.authorName}`, padX, cursorY + (isWide ? 24 : 34));
  }

  // Legible canonical link footer on every frame
  ctx.globalAlpha = 1;
  ctx.fillStyle = palette.textSecondary;
  ctx.font = `500 ${isWide ? 15 : 20}px ${MONO}`;
  ctx.textAlign = "left";
  ctx.fillText(
    `${APP_DISPLAY_DOMAIN}/story/${deck.slug}`,
    padX,
    height - padY
  );
  ctx.textAlign = "right";
  ctx.fillText(
    `${slideIndex + 1} / ${totalSlides}`,
    width - padX,
    height - padY
  );

  ctx.restore();
}

/**
 * Draws any StoryDeck slide (chart OR text) at timestamp `slideElapsedMs` onto `canvas`.
 */
export function drawStoryDeckSlideOnCanvas(params: {
  canvas: HTMLCanvasElement;
  deck: StoryDeck;
  slideIndex: number;
  allTrends: readonly Trend[];
  format: ShareFormat;
  slideElapsedMs: number;
}): void {
  const { canvas, deck, slideIndex, allTrends, format, slideElapsedMs } = params;
  const slide = deck.slides[slideIndex];
  if (!slide) return;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  if (slide.kind === "text") {
    drawTextSlideOnCanvas({
      ctx,
      width: canvas.width,
      height: canvas.height,
      slide,
      slideIndex,
      totalSlides: deck.slides.length,
      deck,
      elapsedMs: slideElapsedMs,
    });
    return;
  }

  const { story, activeTrends } = resolveChartSlideAsStory(slide, deck, allTrends);
  const timelineFrame = computeCardTimelineFrame({
    story,
    activeTrends,
    elapsedMs: slideElapsedMs,
    reducedMotion: false,
  });

  drawStoryCardOnCanvas(canvas, {
    story,
    trends: [...allTrends],
    format,
    platform: "instagram",
    timelineFrame,
    shareUrlLabel: `${APP_DISPLAY_DOMAIN}/story/${deck.slug}`,
    drawProgress: timelineFrame.mainDrawProgress,
    morphT: 1,
  });

  // Overlay subtle Stories progress segments at very top so every video/carousel slide shows story progress
  const isWide = canvas.width > canvas.height;
  const padX = Math.round(canvas.width * (isWide ? 0.05 : 0.065));
  const topY = isWide ? 12 : 18;
  const contentW = canvas.width - padX * 2;
  const barGap = 8;
  const totalSlides = deck.slides.length;
  const segW = (contentW - barGap * Math.max(0, totalSlides - 1)) / Math.max(1, totalSlides);
  const segH = isWide ? 3.5 : 4.5;
  const dur = getSlideDurationMs(slide);
  const prog = Math.max(0, Math.min(1, slideElapsedMs / Math.max(1, dur)));
  ctx.save();
  for (let i = 0; i < totalSlides; i++) {
    const sx = padX + i * (segW + barGap);
    ctx.fillStyle = "#E5E7EB";
    ctx.fillRect(sx, topY, segW, segH);
    const fillFrac = i < slideIndex ? 1 : i === slideIndex ? prog : 0;
    if (fillFrac > 0) {
      ctx.fillStyle = "#C2410C";
      ctx.fillRect(sx, topY, segW * fillFrac, segH);
    }
  }
  ctx.restore();
}

/**
 * Exports all slides of a StoryDeck as numbered high-res PNG images (for Instagram/LinkedIn/X carousels).
 */
export async function exportStoryDeckCarouselPngs(params: {
  deck: StoryDeck;
  allTrends: readonly Trend[];
  format?: ShareFormat;
  onProgress?: (pct: number) => void;
}): Promise<number> {
  const { deck, allTrends, format = "portrait", onProgress } = params;
  const spec = SHARE_FORMAT_SPECS[format];
  const canvas = document.createElement("canvas");
  canvas.width = spec.width;
  canvas.height = spec.height;

  for (let i = 0; i < deck.slides.length; i++) {
    const slide = deck.slides[i];
    const finalMs = getSlideDurationMs(slide);
    drawStoryDeckSlideOnCanvas({
      canvas,
      deck,
      slideIndex: i,
      allTrends,
      format,
      slideElapsedMs: finalMs,
    });
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((b) => resolve(b), "image/png", 1.0)
    );
    if (blob) {
      const num = String(i + 1).padStart(2, "0");
      triggerDownload(blob, `${num}-hucurve-${deck.slug}.png`, "image/png");
    }
    onProgress?.(Math.round(((i + 1) / deck.slides.length) * 100));
    await new Promise((r) => setTimeout(r, 120));
  }
  return deck.slides.length;
}

/**
 * Stitches every slide of a StoryDeck into one continuous animated H.264 MP4 video.
 */
export async function exportStoryDeckMp4(params: {
  deck: StoryDeck;
  allTrends: readonly Trend[];
  format?: VideoFormat;
  fps?: number;
  onProgress?: (pct: number) => void;
}): Promise<{ blob: Blob; filename: string }> {
  const { deck, allTrends, format = "portrait", fps = 24, onProgress } = params;
  const { width, height } = VIDEO_FORMAT_DIMENSIONS[format];
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;

  const schedule: Array<{ slideIndex: number; startMs: number; durationMs: number }> = [];
  let cursor = 0;
  deck.slides.forEach((sl, idx) => {
    const dur = getSlideDurationMs(sl);
    schedule.push({ slideIndex: idx, startMs: cursor, durationMs: dur });
    cursor += dur;
  });
  const totalMs = Math.max(2000, cursor + 800);
  const totalFrames = Math.ceil((totalMs / 1000) * fps);

  const renderAtGlobalMs = (ms: number) => {
    let active = schedule[schedule.length - 1];
    for (const item of schedule) {
      if (ms >= item.startMs && ms < item.startMs + item.durationMs) {
        active = item;
        break;
      }
    }
    const localMs = Math.min(active.durationMs, Math.max(0, ms - active.startMs));
    drawStoryDeckSlideOnCanvas({
      canvas,
      deck,
      slideIndex: active.slideIndex,
      allTrends,
      format,
      slideElapsedMs: localMs,
    });
  };

  // Prefer deterministic WebCodecs + mp4-muxer when available
  if (typeof VideoEncoder !== "undefined" && typeof VideoFrame !== "undefined") {
    try {
      const support = await VideoEncoder.isConfigSupported({
        codec: "avc1.42001f",
        width,
        height,
        bitrate: 4_500_000,
        framerate: fps,
      });
      if (support.supported) {
        const target = new ArrayBufferTarget();
        const muxer = new Muxer({
          target,
          video: { codec: "avc", width, height },
          fastStart: "in-memory",
        });
        const encoder = new VideoEncoder({
          output: (chunk, meta) => muxer.addVideoChunk(chunk, meta),
          error: () => {},
        });
        encoder.configure({
          codec: "avc1.42001f",
          width,
          height,
          bitrate: 4_500_000,
          framerate: fps,
        });

        for (let f = 0; f < totalFrames; f++) {
          const ms = (f / fps) * 1000;
          renderAtGlobalMs(ms);
          const frame = new VideoFrame(canvas, {
            timestamp: Math.round((f / fps) * 1_000_000),
            duration: Math.round((1 / fps) * 1_000_000),
          });
          encoder.encode(frame, { keyFrame: f % (fps * 2) === 0 });
          frame.close();
          if (f % 10 === 0) {
            onProgress?.(Math.min(98, Math.round((f / totalFrames) * 100)));
            await new Promise((r) => setTimeout(r, 0));
          }
        }
        await encoder.flush();
        encoder.close();
        muxer.finalize();
        onProgress?.(100);
        return {
          blob: new Blob([target.buffer], { type: "video/mp4" }),
          filename: `hucurve-story-${deck.slug}.mp4`,
        };
      }
    } catch {
      // Fall through to native MP4 MediaRecorder
    }
  }

  // Fallback: native MP4 MediaRecorder (Safari / Chrome with MP4 support)
  if (
    typeof MediaRecorder === "undefined" ||
    typeof canvas.captureStream !== "function"
  ) {
    throw new Error(UNSUPPORTED_VIDEO_MESSAGE);
  }
  const mp4Mime =
    ["video/mp4;codecs=avc1.42E01E", "video/mp4"].find((m) =>
      MediaRecorder.isTypeSupported(m)
    ) ?? null;
  if (!mp4Mime) {
    throw new Error(UNSUPPORTED_VIDEO_MESSAGE);
  }

  const stream = canvas.captureStream(fps);
  const recorder = new MediaRecorder(stream, {
    mimeType: mp4Mime,
    videoBitsPerSecond: 4_500_000,
  });
  const chunks: Blob[] = [];
  recorder.ondataavailable = (e) => {
    if (e.data.size > 0) chunks.push(e.data);
  };
  const stopped = new Promise<Blob>((resolve) => {
    recorder.onstop = () => resolve(new Blob(chunks, { type: "video/mp4" }));
  });
  recorder.start(200);
  const startedAt = performance.now();
  await new Promise<void>((resolve) => {
    const step = () => {
      const elapsed = performance.now() - startedAt;
      renderAtGlobalMs(Math.min(totalMs, elapsed));
      onProgress?.(Math.min(98, Math.round((elapsed / totalMs) * 100)));
      if (elapsed >= totalMs) {
        resolve();
        return;
      }
      requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  });
  recorder.stop();
  const blob = await stopped;
  onProgress?.(100);
  return { blob, filename: `hucurve-story-${deck.slug}.mp4` };
}
