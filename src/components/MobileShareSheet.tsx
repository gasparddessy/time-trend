import { useEffect, useMemo, useRef, useState } from "react";
import type {
  AxisMode,
  ShareFormat,
  Story,
  StoryTheme,
  TimeWindowId,
  Trend,
} from "../types/trend";
import { trackEvent } from "../utils/analytics";
import { sendCardMetric } from "../utils/cardMetrics";
import { CARD_ANIMATION_MS, CARD_EXPORT_TOTAL_MS } from "../utils/cardTimeline";
import { recordComboClientEvent } from "../utils/comboTracker";
import { triggerDownload } from "../utils/exporters";
import {
  buildNativeLinkSharePayload,
  classifyShareError,
  detectInAppBrowser,
} from "../utils/shareFlow";
import {
  drawStoryCardOnCanvas,
  renderStoryCardBlob,
} from "../utils/storyCardRenderer";
import {
  computeTimelineExportFrameOptions,
  isRevealVideoSupported,
  recordRevealGif,
  recordRevealVideo,
  UNSUPPORTED_VIDEO_MESSAGE,
  type VideoFormat,
} from "../utils/videoExporter";

interface MobileShareSheetProps {
  open: boolean;
  onClose: () => void;
  onOpenCustomize?: (format: ShareFormat) => void;
  onChangeHook?: (hook: string | null) => void;
  onChangeTheme?: (theme: StoryTheme) => void;
  onChangeTimeWindow?: (win: TimeWindowId) => void;
  onChangeYMode?: (mode: AxisMode) => void;
  onApplyAutoFit?: (format: ShareFormat) => void;
  onSaveCard?: () => void;
  story: Story;
  trends: Trend[];
  activeTrends?: Trend[];
  preRenderedPortraitBlob: Blob | null;
  preRenderedPortraitUrl: string | null;
}

const SHEET_FORMATS: ReadonlyArray<{ id: VideoFormat; label: string }> = [
  { id: "portrait", label: "4:5" },
  { id: "story", label: "Story 9:16" },
  { id: "landscape", label: "Wide 16:9" },
];

/**
 * Phase 17 Part H: One simple, animated-by-default Share sheet for both phone and desktop.
 * - Live looping animated preview playing the exact Part D card timeline at the top.
 * - Small format switch under preview (4:5 default · Story 9:16 · Wide 16:9).
 * - 3 primary options: Post video (MP4), Send link, Save GIF (4:5, <8 MB).
 * - Quiet small "Save image" link under the buttons for still PNG downloads.
 */
export function MobileShareSheet({
  open,
  onClose,
  story,
  trends,
  preRenderedPortraitBlob,
}: MobileShareSheetProps) {
  const [format, setFormat] = useState<VideoFormat>("portrait");
  const [toast, setToast] = useState<string | null>(null);
  const [showManualFallback, setShowManualFallback] = useState(false);
  const [manualCopyValue, setManualCopyValue] = useState<string>("");
  const [exportState, setExportState] = useState<{
    kind: "video" | "gif";
    progress: number;
  } | null>(null);
  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const touchStartXRef = useRef<number | null>(null);

  const inAppBrowser = useMemo(
    () =>
      typeof navigator !== "undefined"
        ? detectInAppBrowser(navigator.userAgent)
        : null,
    []
  );
  const videoSupported = useMemo(() => isRevealVideoSupported(), []);

  useEffect(() => {
    if (!open) return;
    setFormat("portrait");
    setShowManualFallback(false);
    setToast(null);
    setExportState(null);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  // Live looping animated preview using the exact Part D cardTimeline.ts sequence
  useEffect(() => {
    if (!open) return;
    const canvas = previewCanvasRef.current;
    if (!canvas) return;
    let ctx: CanvasRenderingContext2D | null = null;
    try {
      ctx = canvas.getContext("2d");
    } catch {
      ctx = null;
    }
    if (!ctx) return;

    const prefersReduced =
      typeof window !== "undefined" &&
      Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches);

    const drawAt = (elapsedMs: number) => {
      try {
        drawStoryCardOnCanvas(
          canvas,
          computeTimelineExportFrameOptions({
            story,
            trends,
            format,
            platform: format === "story" ? "instagram" : "x",
            elapsedMs,
          })
        );
      } catch {
        // Ignore transient canvas errors in unsupported environments
      }
    };

    if (prefersReduced) {
      drawAt(CARD_ANIMATION_MS);
      return;
    }

    let rafId = 0;
    let startTs = performance.now();
    let lastDrawTs = 0;

    drawAt(0);
    const tick = (now: number) => {
      // ~24fps preview keeps UI silky smooth with minimal CPU
      if (now - lastDrawTs >= 42) {
        lastDrawTs = now;
        const elapsed = (now - startTs) % CARD_EXPORT_TOTAL_MS;
        drawAt(elapsed);
      }
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);

    return () => cancelAnimationFrame(rafId);
  }, [open, format, story, trends]);

  if (!open) return null;

  const isExporting = exportState !== null;

  const recordShareMetric = (kind: "link" | "video" | "gif" | "save") => {
    recordComboClientEvent({
      trendIds: story.trendIds,
      timeWindow: story.timeWindow,
      yMode: story.yMode,
      event: "share",
      storyId: story.id,
    });
    sendCardMetric({
      cardKey: story.id,
      trendIds: story.trendIds,
      event:
        kind === "link"
          ? "share_link"
          : kind === "save"
            ? "save_image"
            : "video",
    });
    trackEvent(
      kind === "link"
        ? "mobile_share_link"
        : kind === "save"
          ? "mobile_share_image"
          : "video_exported",
      {
        storyId: story.id,
        format,
        kind,
      }
    );
  };

  const handleSendLink = () => {
    const payload = buildNativeLinkSharePayload(story);
    const fullText = `${payload.text}\n${payload.url}`;
    const openFallback = () => {
      setManualCopyValue(payload.url);
      setShowManualFallback(true);
    };
    if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
      navigator
        .share({
          title: payload.title,
          text: payload.text,
          url: payload.url,
        })
        .then(() => {
          recordShareMetric("link");
          setToast("Link shared.");
        })
        .catch((err) => {
          const kind = classifyShareError(err);
          if (kind === "abort") return;
          if (navigator.clipboard?.writeText) {
            navigator.clipboard
              .writeText(fullText)
              .then(() => {
                recordShareMetric("link");
                setToast("Link copied — paste in your message.");
              })
              .catch(openFallback);
          } else {
            openFallback();
          }
        });
      return;
    }

    if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
      navigator.clipboard
        .writeText(fullText)
        .then(() => {
          recordShareMetric("link");
          setToast("Link copied — paste in your message.");
        })
        .catch(openFallback);
    } else {
      openFallback();
    }
  };

  const handlePostVideo = async () => {
    if (isExporting) return;
    if (!videoSupported) {
      setToast(UNSUPPORTED_VIDEO_MESSAGE);
      return;
    }
    setExportState({ kind: "video", progress: 0.03 });
    setToast(null);
    const ratioTag =
      format === "story" ? "9x16" : format === "landscape" ? "16x9" : "4x5";
    const videoFilename = `hucurve-${story.id}-${ratioTag}.mp4`;
    const linkPayload = buildNativeLinkSharePayload(story);

    try {
      const res = await recordRevealVideo({
        story,
        trends,
        format,
        platform: format === "story" ? "instagram" : "x",
        animationStyle: "timeline",
        onProgress: (f) => setExportState({ kind: "video", progress: f }),
      });

      const nav = typeof navigator !== "undefined" ? navigator : null;
      const mp4File = new File([res.blob], videoFilename, { type: "video/mp4" });

      if (
        nav &&
        typeof nav.share === "function" &&
        typeof nav.canShare === "function" &&
        nav.canShare({ files: [mp4File] })
      ) {
        try {
          await nav.share({
            files: [mp4File],
            title: linkPayload.title,
            text: `${linkPayload.text}\n${linkPayload.url}`,
          });
          recordShareMetric("video");
          setToast("Video shared.");
          return;
        } catch (err) {
          if (classifyShareError(err) === "abort") return;
          // Fall through to clean download + copy link fallback
        }
      }

      // Clean fallback: download MP4 + copy link + 1-line notice
      triggerDownload(res.blob, videoFilename, res.mimeType);
      recordShareMetric("video");
      let copied = false;
      if (nav?.clipboard?.writeText) {
        try {
          await nav.clipboard.writeText(linkPayload.url);
          copied = true;
        } catch {
          copied = false;
        }
      }
      if (copied) {
        setToast("Video downloaded and link copied.");
      } else {
        setManualCopyValue(linkPayload.url);
        setShowManualFallback(true);
        setToast("Video downloaded — copy the link below.");
      }
    } catch {
      setToast(UNSUPPORTED_VIDEO_MESSAGE);
    } finally {
      setExportState(null);
    }
  };

  const handleSaveGif = async () => {
    if (isExporting) return;
    setExportState({ kind: "gif", progress: 0.03 });
    setToast(null);
    try {
      const res = await recordRevealGif({
        story,
        trends,
        platform: "x",
        animationStyle: "timeline",
        onProgress: (f) => setExportState({ kind: "gif", progress: f }),
      });
      triggerDownload(res.blob, `hucurve-${story.id}-4x5.gif`, res.mimeType);
      recordShareMetric("gif");
      setToast("Saved 4:5 looping GIF.");
    } catch {
      setToast("Could not export GIF right now.");
    } finally {
      setExportState(null);
    }
  };

  const handleSaveImage = async () => {
    const filename = `hucurve-${story.id}-${format}.png`;
    try {
      const blob =
        format === "portrait" && preRenderedPortraitBlob
          ? preRenderedPortraitBlob
          : await renderStoryCardBlob({
              story,
              trends,
              format,
              platform: "x",
            });
      triggerDownload(blob, filename, "image/png");
      recordShareMetric("save");
      setToast("Image saved.");
    } catch {
      setToast("Could not save image right now.");
    }
  };

  const cycleFormat = (dir: -1 | 1) => {
    const ids = SHEET_FORMATS.map((f) => f.id);
    const idx = ids.indexOf(format);
    const next = (idx + dir + ids.length) % ids.length;
    setFormat(ids[next]);
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/45 backdrop-blur-[2px] flex items-end sm:items-center justify-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Share"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-md bg-[var(--hc-surface)] text-[var(--hc-text)] rounded-t-3xl sm:rounded-2xl shadow-2xl border border-[var(--hc-rule)] px-5 pt-3 pb-6 space-y-4 max-h-[92vh] overflow-y-auto">
        <div className="flex flex-col items-center gap-2">
          <span
            className="w-10 h-1 rounded-full bg-[var(--hc-rule)] sm:hidden"
            aria-hidden="true"
          />
          <div className="w-full flex items-center justify-between">
            <h3 className="text-[18px] font-semibold text-[var(--hc-text)]">Share</h3>
            <button
              type="button"
              onClick={onClose}
              className="ui-btn w-9 h-9 -mr-1.5 rounded-xl text-[var(--hc-text)] hover:bg-[var(--hc-subtle)] flex items-center justify-center cursor-pointer"
              aria-label="Close share sheet"
            >
              <svg
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
              >
                <path d="M18 6L6 18M6 6l12 12" />
              </svg>
            </button>
          </div>
        </div>

        {/* Live Animated Preview (plays the exact Part D card timeline in a calm loop) */}
        <div
          className="flex flex-col items-center gap-2.5 select-none"
          onTouchStart={(e) => {
            if (e.touches.length > 0) touchStartXRef.current = e.touches[0].clientX;
          }}
          onTouchEnd={(e) => {
            if (touchStartXRef.current === null || e.changedTouches.length === 0) return;
            const dx = e.changedTouches[0].clientX - touchStartXRef.current;
            touchStartXRef.current = null;
            if (Math.abs(dx) >= 42) {
              cycleFormat(dx < 0 ? 1 : -1);
            }
          }}
        >
          <canvas
            ref={previewCanvasRef}
            aria-label={`${story.headline || story.hook} — animated preview`}
            data-testid="share-animated-preview"
            className="max-h-[240px] max-w-full w-auto h-auto rounded-xl border border-[var(--hc-rule)] shadow-xs bg-[var(--hc-bg)]"
          />

          {/* Compact Format Switch directly under preview (4:5 default | Story 9:16 | Wide 16:9) */}
          <div
            className="inline-flex items-center p-0.5 rounded-full bg-[var(--hc-subtle)] border border-[var(--hc-rule)] gap-0.5"
            role="tablist"
            aria-label="Video format"
          >
            {SHEET_FORMATS.map((item) => {
              const active = format === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setFormat(item.id)}
                  className={
                    active
                      ? "px-3 py-1 rounded-full text-xs font-semibold bg-[var(--hc-surface)] text-[var(--hc-text)] shadow-2xs cursor-pointer"
                      : "px-3 py-1 rounded-full text-xs font-medium text-[var(--hc-text-secondary)] hover:text-[var(--hc-text)] cursor-pointer"
                  }
                >
                  {item.label}
                </button>
              );
            })}
          </div>
        </div>

        {inAppBrowser && (
          <div className="px-3 py-2 rounded-xl bg-[var(--hc-subtle)] border border-[var(--hc-rule)] text-[var(--hc-text-secondary)] text-xs">
            In-app browser ({inAppBrowser}): open in your main browser if downloads are blocked.
          </div>
        )}

        {/* Three Primary Options: Post video · Send link · Save GIF */}
        <div className="space-y-2">
          <button
            type="button"
            disabled={isExporting}
            onClick={() => void handlePostVideo()}
            className="ui-btn w-full min-h-[50px] px-4 py-2.5 rounded-xl bg-[var(--hc-accent)] hover:opacity-95 disabled:opacity-60 text-white flex flex-col items-center justify-center cursor-pointer"
          >
            <span className="text-[15px] font-semibold leading-tight">
              {exportState?.kind === "video"
                ? `Preparing MP4… ${Math.round(exportState.progress * 100)}%`
                : "Post video"}
            </span>
          </button>

          <button
            type="button"
            disabled={isExporting}
            onClick={handleSendLink}
            className="ui-btn w-full min-h-[48px] px-4 py-2.5 rounded-xl bg-[var(--hc-surface)] border border-[var(--hc-text)] text-[var(--hc-text)] hover:bg-[var(--hc-subtle)] disabled:opacity-50 flex items-center justify-center cursor-pointer text-[15px] font-semibold"
          >
            Send link
          </button>

          <button
            type="button"
            disabled={isExporting}
            onClick={() => void handleSaveGif()}
            className="ui-btn w-full min-h-[48px] px-4 py-2.5 rounded-xl bg-[var(--hc-surface)] border border-[var(--hc-rule)] text-[var(--hc-text)] hover:border-[var(--hc-text)] disabled:opacity-50 flex items-center justify-center cursor-pointer text-[15px] font-semibold"
          >
            {exportState?.kind === "gif"
              ? `Preparing GIF… ${Math.round(exportState.progress * 100)}%`
              : "Save GIF"}
          </button>
        </div>

        {showManualFallback && (
          <div className="p-3 rounded-xl bg-[var(--hc-subtle)] border border-[var(--hc-rule)] text-xs text-[var(--hc-text)] space-y-1.5">
            <div className="font-medium">Select &amp; copy link:</div>
            <input
              type="text"
              readOnly
              value={manualCopyValue || buildNativeLinkSharePayload(story).url}
              onFocus={(e) => e.currentTarget.select()}
              onClick={(e) => e.currentTarget.select()}
              aria-label="Share link to copy manually"
              className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--hc-rule)] bg-[var(--hc-surface)] text-xs font-mono-num text-[var(--hc-text)] select-all outline-none focus:border-[var(--hc-accent)]"
            />
          </div>
        )}

        {/* Quiet small link for still image */}
        <div className="text-center pt-0.5">
          <button
            type="button"
            disabled={isExporting}
            onClick={() => void handleSaveImage()}
            className="text-xs text-[var(--hc-text-secondary)] hover:text-[var(--hc-text)] underline underline-offset-2 disabled:opacity-40 cursor-pointer"
          >
            Save image
          </button>
        </div>

        {toast && (
          <div
            role="status"
            className="px-3 py-2 rounded-xl bg-[var(--hc-subtle)] border border-[var(--hc-rule)] text-[var(--hc-text)] text-xs text-center"
          >
            {toast}
          </div>
        )}
      </div>
    </div>
  );
}
