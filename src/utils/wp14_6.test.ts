import { ArrayBufferTarget, Muxer } from "mp4-muxer";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  buildVideoFooterUrlLabel,
  isRevealVideoSupported,
  pickSupportedMp4MediaRecorderMime,
  UNSUPPORTED_VIDEO_MESSAGE,
} from "./videoExporter";

describe("WP14.6 — Universal H.264 MP4 Export (Never WebM)", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("never falls back to WebM when MediaRecorder only supports webm", () => {
    vi.stubGlobal("MediaRecorder", {
      isTypeSupported: (mime: string) => mime.includes("webm"),
    });
    expect(pickSupportedMp4MediaRecorderMime()).toBeNull();
    expect(isRevealVideoSupported()).toBe(false);
    expect(UNSUPPORTED_VIDEO_MESSAGE).toBe(
      "Video export needs Chrome, Edge or Safari"
    );
  });

  it("picks MP4 when MediaRecorder supports H.264 MP4", () => {
    vi.stubGlobal("MediaRecorder", {
      isTypeSupported: (mime: string) => mime === "video/mp4;codecs=avc1.42E01E",
    });
    expect(pickSupportedMp4MediaRecorderMime()).toBe("video/mp4;codecs=avc1.42E01E");
  });

  it("initializes mp4-muxer cleanly for WebCodecs H.264 MP4 output and supports take URLs", () => {
    const target = new ArrayBufferTarget();
    const muxer = new Muxer({
      target,
      video: { codec: "avc", width: 1080, height: 1350 },
      fastStart: "in-memory",
    });
    muxer.finalize();
    const bytes = new Uint8Array(target.buffer);
    const header = String.fromCharCode(...bytes.slice(4, 8));
    expect(header).toBe("ftyp");

    expect(
      buildVideoFooterUrlLabel({ id: "weapons", presetId: "weapons" }, "opening_weapons")
    ).toBe("hucurve.com/s/weapons?take=opening_weapons");
  });
});
