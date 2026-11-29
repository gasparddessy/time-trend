import { describe, expect, it } from "vitest";
import {
  buildGifFrameSchedule,
  buildVideoFooterUrlLabel,
  encodeRgbaFramesToGif,
  GIF_EXPORT_SPEC,
  VIDEO_FORMAT_DIMENSIONS,
} from "./videoExporter";

describe("WP16.5 — 16:9 HD MP4 and 4:5 looping GIF export", () => {
  it("defines exact even H.264 dimensions for 4:5, 9:16, and 16:9 (1280×720) MP4", () => {
    expect(VIDEO_FORMAT_DIMENSIONS.portrait).toEqual({ width: 1080, height: 1350 });
    expect(VIDEO_FORMAT_DIMENSIONS.story).toEqual({ width: 1080, height: 1920 });
    expect(VIDEO_FORMAT_DIMENSIONS.landscape).toEqual({ width: 1280, height: 720 });
    for (const dim of Object.values(VIDEO_FORMAT_DIMENSIONS)) {
      expect(dim.width % 2).toBe(0);
      expect(dim.height % 2).toBe(0);
    }
  });

  it("encodes a looping 4:5 GIF (540×675, 12 fps) with valid GIF89a header strictly under 8 MB", () => {
    expect(GIF_EXPORT_SPEC).toEqual({
      width: 540,
      height: 675,
      fps: 12,
      maxBytes: 8 * 1024 * 1024,
    });

    const schedule = buildGifFrameSchedule();
    expect(schedule.length).toBeGreaterThan(20);
    // Final frame holds for 2 seconds
    expect(schedule[schedule.length - 1].delayMs).toBe(2000);

    // Synthesize 4 realistic editorial frames at full 540×675 resolution and encode with gifenc
    const { width, height } = GIF_EXPORT_SPEC;
    const frames = [0, 1, 2, 3].map((idx) => {
      const rgba = new Uint8ClampedArray(width * height * 4);
      // Warm white editorial canvas (#FFFFFF) + vermilion curve stroke (#C2410C)
      for (let i = 0; i < width * height; i++) {
        rgba[i * 4] = 255;
        rgba[i * 4 + 1] = 255;
        rgba[i * 4 + 2] = 255;
        rgba[i * 4 + 3] = 255;
      }
      const xEnd = Math.round(((idx + 1) / 4) * (width - 40)) + 20;
      for (let x = 20; x < xEnd; x++) {
        const y = Math.max(20, Math.min(height - 20, height - 100 - Math.round((x / width) * 300)));
        const p = (y * width + x) * 4;
        rgba[p] = 194;
        rgba[p + 1] = 65;
        rgba[p + 2] = 12;
      }
      return { rgba, delayMs: idx === 3 ? 2000 : 83 };
    });

    const bytes = encodeRgbaFramesToGif(frames, width, height);
    const header = String.fromCharCode(...bytes.slice(0, 6));
    expect(header).toBe("GIF89a");
    expect(bytes.byteLength).toBeGreaterThan(1000);
    expect(bytes.byteLength).toBeLessThan(GIF_EXPORT_SPEC.maxBytes);
  });

  it("includes hucurve.com/s/<slug> link label on every format", () => {
    expect(buildVideoFooterUrlLabel({ id: "weapons", presetId: "weapons" })).toBe(
      "hucurve.com/s/weapons"
    );
    expect(
      buildVideoFooterUrlLabel({ id: "weapons", presetId: "weapons" }, "tk_abc")
    ).toBe("hucurve.com/s/weapons?take=tk_abc");
  });
});
