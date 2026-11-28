import { getTimeWindow } from "../data/builtinTrends";
import type { SharePlatform, Story, Trend } from "../types/trend";
import { easeInOutCubic, lerp } from "./scales";
import { drawStoryCardOnCanvas, SHARE_FORMAT_SPECS } from "./storyCardRenderer";

export type VideoAnimationStyle = "reveal" | "powers_zoom";

export interface RevealVideoResult {
  blob: Blob;
  ext: "mp4" | "webm";
  mimeType: string;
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
 * Records a crisp ~6.5s 9:16 (1080×1920, 30fps) animation directly in the browser:
 * - `reveal`: Normal Linear flat line -> smooth morph -> Humanity Curve Log Card
 * - `powers_zoom`: Powers-of-time continuous zoom from 2M years -> 10 years, then settles on the Story Card
 */
export async function recordRevealVideo(params: {
  story: Story;
  trends: Trend[];
  platform?: SharePlatform;
  animationStyle?: VideoAnimationStyle;
  onProgress?: (fraction: number) => void;
}): Promise<RevealVideoResult> {
  const {
    story,
    trends,
    platform = "instagram",
    animationStyle = "reveal",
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

  const spec = SHARE_FORMAT_SPECS.story;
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

  const TOTAL_MS = 6500;
  const targetMaxYbp = getTimeWindow(story.timeWindow).maxYbp;

  // Initial frame
  if (animationStyle === "powers_zoom") {
    drawStoryCardOnCanvas(canvas, {
      story,
      trends,
      format: "story",
      platform,
      morphT: 1,
      overrideMaxYbp: 2_000_000,
      overrideCaption: "Powers of time: 2,000,000 years",
    });
  } else {
    drawStoryCardOnCanvas(canvas, {
      story,
      trends,
      format: "story",
      platform,
      morphT: 0,
      overrideCaption: "On a normal chart, 99.9% of history is flat.",
    });
  }

  recorder.start(250);
  const startTs = performance.now();

  await new Promise<void>((resolve) => {
    const tick = (now: number) => {
      const elapsed = now - startTs;
      const frac = Math.min(1, elapsed / TOTAL_MS);
      onProgress?.(frac);

      if (animationStyle === "powers_zoom") {
        // 0..3800ms: smooth log zoom 2,000,000 -> 10 years
        // 3800..4700ms: pull back to story's framed window
        // 4700..6500ms: hold clean final Story Card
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
          format: "story",
          platform,
          morphT: 1,
          overrideMaxYbp: currentMaxYbp,
          overrideCaption: caption,
          hookElapsedMs: elapsed,
        });
      } else {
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
          format: "story",
          platform,
          morphT,
          overrideCaption: caption,
          hookElapsedMs: Math.max(0, elapsed - HOLD_LINEAR_MS),
        });
      }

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

  return { blob, ext, mimeType };
}
