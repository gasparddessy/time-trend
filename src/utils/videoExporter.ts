import type { SharePlatform, Story, Trend } from "../types/trend";
import { easeInOutCubic } from "./scales";
import { drawStoryCardOnCanvas, SHARE_FORMAT_SPECS } from "./storyCardRenderer";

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

/**
 * Records a crisp ~6.5s 9:16 (1080×1920, 30fps) Linear -> Log reveal animation
 * directly in the browser using Canvas 2D + MediaRecorder (zero server cost!).
 */
export async function recordRevealVideo(params: {
  story: Story;
  trends: Trend[];
  platform?: SharePlatform;
  onProgress?: (fraction: number) => void;
}): Promise<RevealVideoResult> {
  const { story, trends, platform = "instagram", onProgress } = params;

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

  // Timeline (ms):
  // 0 .. 1500: hold Normal Linear flat line
  // 1500 .. 3800: smooth easeInOutCubic morph Linear -> Humanity Curve Log
  // 3800 .. 6500: hold final Story Card with Hook, Callouts & Footer
  const HOLD_LINEAR_MS = 1500;
  const MORPH_MS = 2300;
  const TOTAL_MS = 6500;

  // Draw initial frame before starting recorder
  drawStoryCardOnCanvas(canvas, {
    story,
    trends,
    format: "story",
    platform,
    morphT: 0,
    overrideCaption: "On a normal chart, 99.9% of history is flat.",
  });

  recorder.start(250);
  const startTs = performance.now();

  await new Promise<void>((resolve) => {
    const tick = (now: number) => {
      const elapsed = now - startTs;
      const frac = Math.min(1, elapsed / TOTAL_MS);
      onProgress?.(frac);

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
      });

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
