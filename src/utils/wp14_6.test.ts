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
    muxer.addVideoChunkRaw(
      new Uint8Array([0x00, 0x00, 0x00, 0x02, 0x65, 0x88]),
      "key",
      0,
      33_333,
      {
        decoderConfig: {
          codec: "avc1.420028",
          description: new Uint8Array([1, 66, 0, 40, 255, 225, 0, 0, 1, 0, 0]),
        },
      }
    );
    muxer.finalize();
    const bytes = new Uint8Array(target.buffer);
    const header = String.fromCharCode(...bytes.slice(4, 8));
    expect(header).toBe("ftyp");

    expect(
      buildVideoFooterUrlLabel({ id: "weapons", presetId: "weapons" }, "opening_weapons")
    ).toBe("hucurve.com/s/weapons?take=opening_weapons");
  });
});
