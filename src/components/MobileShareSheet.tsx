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
import { recordComboClientEvent } from "../utils/comboTracker";
import { triggerDownload } from "../utils/exporters";
import {
  buildNativeImageSharePayload,
  buildNativeLinkSharePayload,
  classifyShareError,
  detectInAppBrowser,
} from "../utils/shareFlow";
import {
  renderStoryCardBlob,
  SHARE_FORMAT_SPECS,
} from "../utils/storyCardRenderer";
import {
  isRevealVideoSupported,
  recordRevealGif,
  recordRevealVideo,
  UNSUPPORTED_VIDEO_MESSAGE,
} from "../utils/videoExporter";

interface MobileShareSheetProps {
  open: boolean;
  onClose: () => void;
  onOpenCustomize: (format: ShareFormat) => void;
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

const SHEET_FORMATS: ReadonlyArray<{ id: ShareFormat; label: string }> = [
  { id: "portrait", label: "Feed 4:5" },
  { id: "story", label: "Story 9:16" },
  { id: "landscape", label: "Wide 16:9" },
];

export function MobileShareSheet({
  open,
  onClose,
  onOpenCustomize,
  story,
  trends,
  preRenderedPortraitBlob,
  preRenderedPortraitUrl,
}: MobileShareSheetProps) {
  const [format, setFormat] = useState<ShareFormat>("portrait");
  const [blobsByFormat, setBlobsByFormat] = useState<
    Partial<Record<ShareFormat, { blob: Blob; url: string }>>
  >({});
  const [toast, setToast] = useState<string | null>(null);
  const [showFollow, setShowFollow] = useState(false);
  const [showManualFallback, setShowManualFallback] = useState(false);
  const [manualCopyValue, setManualCopyValue] = useState<string>("");
  const [videoProgress, setVideoProgress] = useState<number | null>(null);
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
    setShowFollow(false);
    setShowManualFallback(false);
    setToast(null);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    if (format === "portrait" && preRenderedPortraitBlob && preRenderedPortraitUrl) {
      return;
    }
    if (blobsByFormat[format]) return;

    let cancelled = false;
    renderStoryCardBlob({
      story,
      trends,
      format,
      platform: "x",
    })
      .then((blob) => {
        if (cancelled) return;
        const url = URL.createObjectURL(blob);
        setBlobsByFormat((prev) => ({ ...prev, [format]: { blob, url } }));
      })
      .catch(() => {
        // Ignore transient render failure
      });

    return () => {
      cancelled = true;
    };
  }, [
    open,
    format,
    story,
    trends,
    preRenderedPortraitBlob,
    preRenderedPortraitUrl,
    blobsByFormat,
  ]);

  useEffect(() => {
    setBlobsByFormat((prev) => {
      for (const entry of Object.values(prev)) {
        if (entry?.url) URL.revokeObjectURL(entry.url);
      }
      return {};
    });
  }, [story.id, story.hook, story.headline, story.theme, story.showCredit]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const activeBlob =
    format === "portrait"
      ? preRenderedPortraitBlob ?? blobsByFormat.portrait?.blob ?? null
      : blobsByFormat[format]?.blob ?? null;
  const activeUrl =
    format === "portrait"
      ? preRenderedPortraitUrl ?? blobsByFormat.portrait?.url ?? null
      : blobsByFormat[format]?.url ?? null;

  const spec = SHARE_FORMAT_SPECS[format];
  const filename = `hucurve-${story.id}-${format}.png`;

  const showStatus = (msg: string, withFollow = false) => {
    setToast(msg);
    setShowFollow(withFollow);
  };

  const recordShareSuccess = (kind: "link" | "image" | "save") => {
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
            : "share_image",
    });
    trackEvent(kind === "link" ? "mobile_share_link" : "mobile_share_image", {
      storyId: story.id,
      format,
    });
    showStatus(
      kind === "link"
        ? "Link shared."
        : kind === "save"
          ? "Image saved."
          : "Image ready to post.",
      true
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
        .then(() => recordShareSuccess("link"))
        .catch((err) => {
          const kind = classifyShareError(err);
          if (kind === "abort") return;
          if (navigator.clipboard?.writeText) {
            navigator.clipboard
              .writeText(fullText)
              .then(() => showStatus("Link copied — paste in your message."))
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
        .then(() => showStatus("Link copied — paste in your message."))
        .catch(openFallback);
    } else {
      openFallback();
    }
  };

  const handlePostImage = () => {
    if (!activeBlob) return;
    const file = new File([activeBlob], filename, { type: "image/png" });
    const payload = buildNativeImageSharePayload(story, file);
    const nav = typeof navigator !== "undefined" ? navigator : null;

    if (
      nav &&
      typeof nav.share === "function" &&
      typeof nav.canShare === "function" &&
      nav.canShare({ files: payload.files })
    ) {
      nav
        .share({
          files: payload.files,
          text: payload.text,
        })
        .then(() => recordShareSuccess("image"))
        .catch((err) => {
          const kind = classifyShareError(err);
          if (kind === "abort") return;
          setShowManualFallback(true);
          showStatus("Native image share was blocked — save image below.");
        });
      return;
    }

    triggerDownload(activeBlob, filename, "image/png");
    setShowManualFallback(true);
    recordShareSuccess("image");
  };

  const handleCopyText = async () => {
    const payload = buildNativeLinkSharePayload(story);
    const caption = `${payload.text}\n\n${payload.url}`;
    try {
      await navigator.clipboard.writeText(caption);
      showStatus("Caption and link copied.");
    } catch {
      setManualCopyValue(caption);
      setShowManualFallback(true);
      showStatus("Select and copy the link below.");
    }
  };

  const handleSaveImage = () => {
    if (!activeBlob) return;
    triggerDownload(activeBlob, filename, "image/png");
    recordShareSuccess("save");
  };

  const handleExportVideo = async () => {
    if (videoProgress !== null) return;
    setVideoProgress(0.03);
    const videoFormat =
      format === "story"
        ? "story"
        : format === "landscape"
          ? "landscape"
          : "portrait";
    const ratioLabel =
      videoFormat === "story"
        ? "9:16"
        : videoFormat === "landscape"
          ? "16:9"
          : "4:5";
    const ratioTag =
      videoFormat === "story"
        ? "9x16"
        : videoFormat === "landscape"
          ? "16x9"
          : "4x5";
    try {
      const res = await recordRevealVideo({
        story,
        trends,
        format: videoFormat,
        platform: videoFormat === "story" ? "instagram" : "linkedin",
        animationStyle: "scale_shock",
        onProgress: (f) => setVideoProgress(f),
      });
      triggerDownload(res.blob, `hucurve-${story.id}-${ratioTag}.${res.ext}`, res.mimeType);
      sendCardMetric({
        cardKey: story.id,
        trendIds: story.trendIds,
        event: "video",
      });
      trackEvent("video_exported", {
        storyId: story.id,
        ext: res.ext,
        format: videoFormat,
        style: "scale_shock",
        source: "mobile_sheet",
      });
      showStatus(`Saved ${ratioLabel} video.`, true);
    } catch {
      showStatus(UNSUPPORTED_VIDEO_MESSAGE);
    } finally {
      setVideoProgress(null);
    }
  };

  const handleExportGif = async () => {
    if (videoProgress !== null) return;
    setVideoProgress(0.03);
    try {
      const res = await recordRevealGif({
        story,
        trends,
        platform: "x",
        animationStyle: "scale_shock",
        onProgress: (f) => setVideoProgress(f),
      });
      triggerDownload(res.blob, `hucurve-${story.id}-4x5.gif`, res.mimeType);
      trackEvent("video_exported", {
        storyId: story.id,
        ext: "gif",
        format: "portrait",
        style: "scale_shock",
        source: "mobile_sheet",
      });
      showStatus("Saved 4:5 looping GIF.", true);
    } catch {
      showStatus("Could not export GIF right now.");
    } finally {
      setVideoProgress(null);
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
      className="fixed inset-0 z-50 bg-black/45 backdrop-blur-[2px] flex items-end justify-center"
      role="dialog"
      aria-modal="true"
      aria-label="Share"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      {/* Calm White Share Sheet matching docs/design/v1-share.png */}
      <div className="w-full max-w-md bg-[var(--hc-surface)] text-[var(--hc-text)] rounded-t-3xl shadow-2xl px-5 pt-3 pb-6 space-y-4 max-h-[92vh] overflow-y-auto">
        <div className="flex flex-col items-center gap-2">
          <span className="w-10 h-1 rounded-full bg-[var(--hc-rule)]" aria-hidden="true" />
          <div className="w-full flex items-center justify-between">
            <h3 className="text-[18px] font-semibold text-[var(--hc-text)]">Share</h3>
            <button
              type="button"
              onClick={onClose}
              className="ui-btn w-10 h-10 -mr-2 rounded-xl text-[var(--hc-text)] hover:bg-[var(--hc-subtle)] flex items-center justify-center cursor-pointer"
              aria-label="Close share sheet"
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                <path d="M18 6L6 18M6 6l12 12" />
              </svg>
            </button>
          </div>
        </div>

        {/* Centered Light Card Preview */}
        <div
          className="flex items-center justify-center min-h-[210px] select-none"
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
          {activeUrl ? (
            <img
              src={activeUrl}
              alt={`${story.hook} — Humanity Curve (${spec.shortLabel})`}
              className="max-h-[235px] w-auto object-contain rounded-xl border border-[var(--hc-rule)] shadow-xs"
            />
          ) : (
            <div className="text-xs text-[var(--hc-text-secondary)] py-14">
              Preparing card…
            </div>
          )}
        </div>

        {/* 3 Underlined Format Tabs (Feed 4:5 | Story 9:16 | Wide 16:9) */}
        <div
          className="grid grid-cols-3 border-b border-[var(--hc-rule)]"
          role="tablist"
          aria-label="Card format"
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
                    ? "min-h-[44px] pb-2 text-[14px] font-semibold text-[var(--hc-text)] border-b-2 border-[var(--hc-text)] -mb-px cursor-pointer"
                    : "min-h-[44px] pb-2 text-[14px] font-normal text-[var(--hc-text-secondary)] hover:text-[var(--hc-text)] cursor-pointer"
                }
              >
                {item.label}
              </button>
            );
          })}
        </div>

        {/* In-App Browser Guidance */}
        {inAppBrowser && (
          <div className="px-3 py-2 rounded-xl bg-[var(--hc-subtle)] border border-[var(--hc-rule)] text-[var(--hc-text-secondary)] text-xs">
            In-app browser ({inAppBrowser}): hold the card above to save directly, or open in your main browser.
          </div>
        )}

        {/* Stacked Primary Actions: Send link (accent) + Post image (outlined) */}
        <div className="space-y-2.5">
          <button
            type="button"
            onClick={handleSendLink}
            className="ui-btn w-full min-h-[56px] px-4 py-3 rounded-xl bg-[var(--hc-accent)] hover:opacity-95 text-white flex flex-col items-center justify-center cursor-pointer"
          >
            <span className="text-[15px] font-semibold leading-tight">Send link</span>
            <span className="text-[12px] text-white/85 mt-0.5">
              Best for WhatsApp and Messages
            </span>
          </button>

          <button
            type="button"
            disabled={!activeBlob}
            onClick={handlePostImage}
            className="ui-btn w-full min-h-[56px] px-4 py-3 rounded-xl bg-[var(--hc-surface)] border border-[var(--hc-text)] text-[var(--hc-text)] hover:bg-[var(--hc-subtle)] disabled:opacity-50 flex flex-col items-center justify-center cursor-pointer"
          >
            <span className="text-[15px] font-semibold leading-tight">Post image</span>
            <span className="text-[12px] text-[var(--hc-text-secondary)] mt-0.5">
              Best for Instagram, LinkedIn and X
            </span>
          </button>
        </div>

        {showManualFallback && (
          <div className="p-3 rounded-xl bg-[var(--hc-subtle)] border border-[var(--hc-rule)] text-xs text-[var(--hc-text)] space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="font-medium">Hold to select &amp; copy link:</span>
              <button
                type="button"
                onClick={handleSaveImage}
                className="px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-[var(--hc-accent)] text-white shrink-0 cursor-pointer"
              >
                Save PNG
              </button>
            </div>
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

        {/* 4 Plain Text Secondary Actions: Copy text | Save image | Video | Customize */}
        <div className="grid grid-cols-4 gap-1 pt-1 text-center">
          <button
            type="button"
            onClick={() => void handleCopyText()}
            className="ui-btn min-h-[44px] px-1 text-[13px] font-normal text-[var(--hc-text)] hover:text-[var(--hc-accent)] cursor-pointer"
          >
            Copy text
          </button>
          <button
            type="button"
            disabled={!activeBlob}
            onClick={handleSaveImage}
            className="ui-btn min-h-[44px] px-1 text-[13px] font-normal text-[var(--hc-text)] hover:text-[var(--hc-accent)] disabled:opacity-40 cursor-pointer"
          >
            Save image
          </button>
          {videoSupported && (
            <button
              type="button"
              disabled={videoProgress !== null}
              onClick={() => void handleExportVideo()}
              className="ui-btn min-h-[44px] px-1 text-[13px] font-normal text-[var(--hc-text)] hover:text-[var(--hc-accent)] disabled:opacity-40 cursor-pointer"
            >
              {videoProgress !== null
                ? `${Math.round(videoProgress * 100)}%`
                : format === "story"
                  ? "9:16 MP4"
                  : format === "landscape"
                    ? "16:9 MP4"
                    : "4:5 MP4"}
            </button>
          )}
          <button
            type="button"
            disabled={videoProgress !== null}
            onClick={() => void handleExportGif()}
            className="ui-btn min-h-[44px] px-1 text-[13px] font-normal text-[var(--hc-text)] hover:text-[var(--hc-accent)] disabled:opacity-40 cursor-pointer"
          >
            GIF
          </button>
          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenCustomize(format);
            }}
            className="ui-btn min-h-[44px] px-1 text-[13px] font-normal text-[var(--hc-text)] hover:text-[var(--hc-accent)] cursor-pointer"
          >
            Customize
          </button>
        </div>

        {toast && (
          <div
            role="status"
            className="px-3 py-2 rounded-xl bg-[var(--hc-subtle)] border border-[var(--hc-rule)] text-[var(--hc-text)] text-xs space-y-1 text-center"
          >
            <div>{toast}</div>
            {showFollow && (
              <a
                href="https://x.com/GaspardBelgium?utm_source=hucurve"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-block text-xs text-[var(--hc-accent)] hover:underline font-medium"
              >
                Follow @GaspardBelgium
              </a>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
