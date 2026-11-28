import { useEffect, useMemo, useRef, useState } from "react";
import { TIME_WINDOWS } from "../data/builtinTrends";
import type {
  AxisMode,
  ShareFormat,
  Story,
  StoryTheme,
  TimeWindowId,
  Trend,
} from "../types/trend";
import { trackEvent } from "../utils/analytics";
import { recordComboClientEvent } from "../utils/comboTracker";
import { triggerDownload } from "../utils/exporters";
import {
  buildHookStyleVariants,
  type HookStyle,
} from "../utils/hookStyles";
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
  recordRevealVideo,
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
  /** Pre-rendered 4:5 portrait PNG blob ready before the user taps */
  preRenderedPortraitBlob: Blob | null;
  preRenderedPortraitUrl: string | null;
}

const SWIPE_FORMATS: readonly ShareFormat[] = ["portrait", "story", "landscape"];

export function MobileShareSheet({
  open,
  onClose,
  onOpenCustomize,
  onChangeHook,
  onChangeTheme,
  onChangeTimeWindow,
  onChangeYMode,
  onApplyAutoFit,
  onSaveCard,
  story,
  trends,
  activeTrends = [],
  preRenderedPortraitBlob,
  preRenderedPortraitUrl,
}: MobileShareSheetProps) {
  const [format, setFormat] = useState<ShareFormat>("portrait");
  const [hookStyle, setHookStyle] = useState<HookStyle>("shocking");
  const [editTab, setEditTab] = useState<"none" | "style" | "fit">("none");
  const hookVariants = useMemo(
    () => buildHookStyleVariants(story, activeTrends),
    [story, activeTrends]
  );
  const [blobsByFormat, setBlobsByFormat] = useState<
    Partial<Record<ShareFormat, { blob: Blob; url: string }>>
  >({});
  const [toast, setToast] = useState<string | null>(null);
  const [showFollow, setShowFollow] = useState(false);
  const [showManualFallback, setShowManualFallback] = useState(false);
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

  // Reset format & state when opening
  useEffect(() => {
    if (!open) return;
    setFormat("portrait");
    setShowFollow(false);
    setShowManualFallback(false);
    setToast(null);
  }, [open]);

  // Pre-render non-portrait formats lazily when switched or when sheet opens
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

  // Clear local format cache when story changes
  useEffect(() => {
    setBlobsByFormat((prev) => {
      for (const entry of Object.values(prev)) {
        if (entry?.url) URL.revokeObjectURL(entry.url);
      }
      return {};
    });
  }, [
    story.id,
    story.hook,
    story.headline,
    story.theme,
    story.showCredit,
    story.timeWindow,
    story.yMode,
    story.p,
  ]);

  // Escape to close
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

  const recordShareSuccess = (kind: "link" | "image") => {
    recordComboClientEvent({
      trendIds: story.trendIds,
      timeWindow: story.timeWindow,
      yMode: story.yMode,
      event: "share",
      storyId: story.id,
    });
    trackEvent(kind === "link" ? "mobile_share_link" : "mobile_share_image", {
      format,
      hookStyle,
      storyId: story.id,
    });
    showStatus("Thanks! Follow @GaspardBelgium for new curves", true);
  };

  /**
   * "Send link" (Best for WhatsApp, Messages, Telegram):
   * Calls navigator.share({ title, text, url }) SYNCHRONOUSLY as the first thing in the tap handler!
   * Zero await before navigator.share; zero clipboard writes before sharing.
   */
  const handleSendLink = () => {
    const payload = buildNativeLinkSharePayload(story);

    if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
      navigator
        .share(payload)
        .then(() => {
          recordShareSuccess("link");
        })
        .catch((err: unknown) => {
          const kind = classifyShareError(err);
          if (kind === "abort") {
            trackEvent("mobile_share_cancelled", { kind: "link", storyId: story.id });
            // Cancel does nothing quietly — sheet stays open!
            return;
          }
          trackEvent("mobile_share_fallback", { kind: "link", reason: kind });
          setShowManualFallback(true);
          showStatus("Tap Copy caption or Save image below.");
        });
      return;
    }

    // Fallback when navigator.share is unavailable
    trackEvent("mobile_share_fallback", { kind: "link", reason: "unsupported" });
    setShowManualFallback(true);
    navigator.clipboard?.writeText(payload.url).catch(() => {});
    showStatus("Story link copied — paste into WhatsApp or Messages!");
  };

  /**
   * "Post image" (Best for Instagram, LinkedIn, X):
   * Uses the already pre-rendered PNG blob and calls navigator.share({ files, text })
   * SYNCHRONOUSLY as the first call in the tap handler — NO separate `url` property!
   */
  const handlePostImage = () => {
    if (!activeBlob) {
      showStatus("Card is finishing render — tap again in a moment.");
      return;
    }
    const file = new File([activeBlob], filename, { type: "image/png" });
    const payload = buildNativeImageSharePayload(story, file);
    const nav = navigator as Navigator & {
      canShare?: (data: ShareData) => boolean;
    };

    if (
      typeof nav.share === "function" &&
      typeof nav.canShare === "function" &&
      nav.canShare({ files: [file] })
    ) {
      nav
        .share(payload)
        .then(() => {
          recordShareSuccess("image");
        })
        .catch((err: unknown) => {
          const kind = classifyShareError(err);
          if (kind === "abort") {
            trackEvent("mobile_share_cancelled", { kind: "image", storyId: story.id });
            // Cancel does nothing quietly — sheet stays open!
            return;
          }
          trackEvent("mobile_share_fallback", { kind: "image", reason: kind });
          setShowManualFallback(true);
          showStatus("Use Save image + Copy caption below.");
        });
      return;
    }

    // Clean inline fallback inside sheet — never jumps to Studio automatically
    trackEvent("mobile_share_fallback", { kind: "image", reason: "unsupported" });
    setShowManualFallback(true);
    showStatus("Use Save image + Copy caption below to post.");
  };

  const handleCopyCaption = async () => {
    const payload = buildNativeLinkSharePayload(story);
    const caption = `${story.hook}\n\n${payload.url}`;
    try {
      await navigator.clipboard.writeText(caption);
      showStatus("Caption & link copied!");
    } catch {
      showStatus("Could not copy automatically — hold link to copy.");
    }
  };

  const handleSaveImage = () => {
    if (!activeBlob) return;
    triggerDownload(activeBlob, filename, "image/png");
    recordShareSuccess("image");
  };

  const handleExportVideo = async () => {
    if (videoProgress !== null) return;
    setVideoProgress(0.03);
    try {
      const res = await recordRevealVideo({
        story,
        trends,
        platform: "instagram",
        onProgress: (f) => setVideoProgress(f),
      });
      triggerDownload(res.blob, `hucurve-${story.id}-reveal.${res.ext}`, res.mimeType);
      trackEvent("video_exported", { storyId: story.id, ext: res.ext, source: "mobile_sheet" });
      showStatus("Saved 9:16 reveal video — ready for Reels & Stories!", true);
    } catch {
      showStatus("Video export isn't supported in this browser.");
    } finally {
      setVideoProgress(null);
    }
  };

  const cycleFormat = (dir: -1 | 1) => {
    const idx = SWIPE_FORMATS.indexOf(format);
    const next = (idx + dir + SWIPE_FORMATS.length) % SWIPE_FORMATS.length;
    setFormat(SWIPE_FORMATS[next]);
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-[3px] flex items-end justify-center"
      role="dialog"
      aria-modal="true"
      aria-label="Share this chart"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-md bg-[#0F172A] rounded-t-3xl border-t border-slate-800 shadow-2xl px-4 pt-3 pb-5 space-y-3 max-h-[92vh] overflow-y-auto">
        {/* Sheet Handle + Header */}
        <div className="flex flex-col items-center gap-2">
          <span className="w-10 h-1 rounded-full bg-slate-700" aria-hidden="true" />
          <div className="w-full flex items-center justify-between">
            <div className="min-w-0">
              <h3 className="text-sm font-bold text-slate-50 leading-tight">
                Share Story Card
              </h3>
              <p className="text-[11px] text-slate-400">
                Swipe card to switch format ({spec.shortLabel})
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="ui-btn p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
              aria-label="Close share sheet"
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
                <path d="M18 6L6 18M6 6l12 12" />
              </svg>
            </button>
          </div>
        </div>

        {/* Swipeable Card Preview */}
        <div
          className="relative rounded-2xl border border-slate-800 bg-[#070C18] p-2 flex flex-col items-center justify-center min-h-[210px] select-none"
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
              className="max-h-[245px] w-auto object-contain rounded-xl shadow-md"
            />
          ) : (
            <div className="text-xs text-slate-400 py-14">Preparing card…</div>
          )}

          {/* Format selector pills */}
          <div className="mt-2 flex flex-wrap items-center justify-center gap-1.5">
            <div className="inline-flex items-center gap-1 p-0.5 rounded-lg bg-[#0B1221] border border-slate-800">
              {SWIPE_FORMATS.map((fmt) => {
                const active = format === fmt;
                return (
                  <button
                    key={fmt}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setFormat(fmt)}
                    className={
                      active
                        ? "px-2 py-0.5 rounded-md text-[10px] font-semibold bg-sky-400 text-slate-950 cursor-pointer"
                        : "px-2 py-0.5 rounded-md text-[10px] font-medium text-slate-400 cursor-pointer"
                    }
                  >
                    {SHARE_FORMAT_SPECS[fmt].shortLabel}
                  </button>
                );
              })}
            </div>

            {onChangeHook && (
              <div className="inline-flex items-center gap-0.5 p-0.5 rounded-lg bg-[#0B1221] border border-slate-800">
                {(["shocking", "optimistic", "contrarian"] as const).map(
                  (style) => (
                    <button
                      key={style}
                      type="button"
                      onClick={() => {
                        setHookStyle(style);
                        onChangeHook(hookVariants[style]);
                        trackEvent("hook_style_selected", {
                          style,
                          source: "mobile_sheet",
                          storyId: story.id,
                        });
                      }}
                      className={
                        hookStyle === style
                          ? "px-1.5 py-0.5 rounded-md text-[10px] font-semibold bg-indigo-400/25 text-indigo-200 capitalize cursor-pointer"
                          : "px-1.5 py-0.5 rounded-md text-[10px] text-slate-400 capitalize cursor-pointer"
                      }
                    >
                      {style}
                    </button>
                  )
                )}
              </div>
            )}
            <button
              type="button"
              onClick={() =>
                setEditTab((t) => (t === "none" ? "style" : "none"))
              }
              className={
                editTab !== "none"
                  ? "px-2 py-0.5 rounded-md text-[10px] font-semibold bg-sky-400/20 text-sky-300 border border-sky-400/40 cursor-pointer"
                  : "px-2 py-0.5 rounded-md text-[10px] font-medium bg-[#0B1221] text-slate-300 border border-slate-800 cursor-pointer"
              }
            >
              {editTab === "none" ? "✎ Quick edit" : "Done editing"}
            </button>
          </div>
        </div>

        {/* Compact Live-Preview 2-Tab Editor (Style | Fit) */}
        {editTab !== "none" && (
          <div className="rounded-2xl bg-[#080E1E] border border-slate-800 p-3 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="inline-flex p-0.5 rounded-lg bg-[#0F172A] border border-slate-800 gap-0.5">
                <button
                  type="button"
                  onClick={() => setEditTab("style")}
                  className={
                    editTab === "style"
                      ? "px-2.5 py-1 rounded-md text-[11px] font-semibold bg-sky-400 text-slate-950 cursor-pointer"
                      : "px-2.5 py-1 rounded-md text-[11px] text-slate-400 cursor-pointer"
                  }
                >
                  Copy &amp; Style
                </button>
                <button
                  type="button"
                  onClick={() => setEditTab("fit")}
                  className={
                    editTab === "fit"
                      ? "px-2.5 py-1 rounded-md text-[11px] font-semibold bg-sky-400 text-slate-950 cursor-pointer"
                      : "px-2.5 py-1 rounded-md text-[11px] text-slate-400 cursor-pointer"
                  }
                >
                  Chart Fit
                </button>
              </div>
              {onSaveCard && (
                <button
                  type="button"
                  onClick={() => {
                    onSaveCard();
                    showStatus("Saved to My Cards!");
                  }}
                  className="px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-emerald-500/15 border border-emerald-400/35 text-emerald-300 cursor-pointer"
                >
                  Save Card
                </button>
              )}
            </div>

            {editTab === "style" ? (
              <div className="space-y-2">
                {onChangeHook && (
                  <input
                    type="text"
                    value={story.hook}
                    onChange={(e) => onChangeHook(e.target.value)}
                    placeholder="Edit card hook..."
                    className="w-full px-2.5 py-1.5 rounded-xl bg-[#0F172A] border border-slate-700 text-xs text-slate-100 focus:outline-none focus:border-sky-400"
                    aria-label="Edit card hook text"
                  />
                )}
                {onChangeTheme && (
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <span className="text-slate-400">Card Theme</span>
                    <div className="inline-flex p-0.5 rounded-lg bg-[#0F172A] border border-slate-800 gap-0.5">
                      {(["dark", "light"] as const).map((th) => (
                        <button
                          key={th}
                          type="button"
                          onClick={() => onChangeTheme(th)}
                          className={
                            story.theme === th
                              ? "px-2.5 py-0.5 rounded-md font-semibold bg-slate-100 text-slate-950 capitalize cursor-pointer"
                              : "px-2.5 py-0.5 rounded-md text-slate-400 capitalize cursor-pointer"
                          }
                        >
                          {th}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div className="space-y-2">
                {onChangeTimeWindow && (
                  <div className="flex flex-wrap items-center gap-1">
                    {TIME_WINDOWS.map((w) => (
                      <button
                        key={w.id}
                        type="button"
                        onClick={() => onChangeTimeWindow(w.id)}
                        className={
                          story.timeWindow === w.id
                            ? "px-2 py-1 rounded-lg text-[11px] font-semibold bg-sky-400/20 text-sky-300 border border-sky-400/40 cursor-pointer"
                            : "px-2 py-1 rounded-lg text-[11px] bg-[#0F172A] text-slate-400 border border-slate-800 cursor-pointer"
                        }
                      >
                        {w.shortLabel}
                      </button>
                    ))}
                  </div>
                )}
                <div className="flex items-center justify-between gap-2">
                  {onChangeYMode && (
                    <div className="inline-flex p-0.5 rounded-lg bg-[#0F172A] border border-slate-800 gap-0.5">
                      {(
                        [
                          { id: "multi", label: "Real values" },
                          { id: "relative", label: "Growth" },
                        ] as const
                      ).map((m) => (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => onChangeYMode(m.id)}
                          className={
                            story.yMode === m.id
                              ? "px-2 py-0.5 rounded-md text-[11px] font-semibold bg-sky-400 text-slate-950 cursor-pointer"
                              : "px-2 py-0.5 rounded-md text-[11px] text-slate-400 cursor-pointer"
                          }
                        >
                          {m.label}
                        </button>
                      ))}
                    </div>
                  )}
                  {onApplyAutoFit && (
                    <button
                      type="button"
                      onClick={() => {
                        onApplyAutoFit(format);
                        showStatus("Auto-fitted card layout!");
                      }}
                      className="px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-indigo-500/20 border border-indigo-400/40 text-indigo-200 cursor-pointer"
                    >
                      ✨ Auto-fit
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>
        )}

        {/* In-App Browser Guidance (Instagram / Facebook / LinkedIn / X webview) */}
        {inAppBrowser && (
          <div className="px-3 py-2 rounded-xl bg-amber-500/12 border border-amber-400/30 text-amber-200 text-[11px] space-y-1">
            <div className="font-semibold">
              In-app browser detected ({inAppBrowser})
            </div>
            <p className="text-amber-100/90 leading-snug">
              Long-press the card image above to save it directly, or tap{" "}
              <strong className="text-white">••• → Open in browser</strong> for full sharing.
            </p>
          </div>
        )}

        {/* Two Large Primary Buttons: Send link vs Post image */}
        <div className="grid grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={handleSendLink}
            className="ui-btn flex flex-col items-center justify-center px-3 py-3 rounded-2xl bg-sky-400 hover:bg-sky-300 text-slate-950 shadow-md cursor-pointer"
          >
            <span className="text-sm font-bold leading-tight">Send link</span>
            <span className="text-[10px] font-medium text-slate-900/80 mt-0.5">
              WhatsApp, Messages
            </span>
          </button>

          <button
            type="button"
            disabled={!activeBlob}
            onClick={handlePostImage}
            className="ui-btn flex flex-col items-center justify-center px-3 py-3 rounded-2xl bg-slate-100 hover:bg-white text-slate-950 shadow-md disabled:opacity-50 cursor-pointer"
          >
            <span className="text-sm font-bold leading-tight">Post image</span>
            <span className="text-[10px] font-medium text-slate-700 mt-0.5">
              Instagram, LinkedIn, X
            </span>
          </button>
        </div>

        {/* Inline Fallback Callout if native share was blocked/unsupported */}
        {showManualFallback && (
          <div className="px-3 py-2 rounded-xl bg-slate-800/80 border border-slate-700 text-xs text-slate-200 flex items-center justify-between gap-2">
            <span>Save the image &amp; paste your caption:</span>
            <button
              type="button"
              onClick={handleSaveImage}
              className="px-2.5 py-1 rounded-lg text-[11px] font-bold bg-sky-400 text-slate-950 shrink-0 cursor-pointer"
            >
              Save PNG
            </button>
          </div>
        )}

        {/* Single Row of Small Secondary Actions */}
        <div className="grid grid-cols-4 gap-1.5 pt-1 border-t border-slate-800">
          <button
            type="button"
            onClick={() => void handleCopyCaption()}
            className="ui-btn py-2 px-1.5 rounded-xl text-[11px] font-medium bg-[#080E1E] border border-slate-800 text-slate-200 hover:bg-slate-800 cursor-pointer"
          >
            Copy caption
          </button>
          <button
            type="button"
            disabled={!activeBlob}
            onClick={handleSaveImage}
            className="ui-btn py-2 px-1.5 rounded-xl text-[11px] font-medium bg-[#080E1E] border border-slate-800 text-slate-200 hover:bg-slate-800 disabled:opacity-40 cursor-pointer"
          >
            Save image
          </button>
          <button
            type="button"
            disabled={!videoSupported || videoProgress !== null}
            onClick={() => void handleExportVideo()}
            className="ui-btn py-2 px-1.5 rounded-xl text-[11px] font-medium bg-[#080E1E] border border-slate-800 text-rose-200 hover:bg-slate-800 disabled:opacity-40 cursor-pointer"
          >
            {videoProgress !== null
              ? `${Math.round(videoProgress * 100)}%`
              : "Video"}
          </button>
          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenCustomize(format);
            }}
            className="ui-btn py-2 px-1.5 rounded-xl text-[11px] font-semibold bg-slate-800 border border-slate-700 text-sky-300 hover:bg-slate-700 cursor-pointer"
          >
            Customize
          </button>
        </div>

        {/* Status & Post-Share Follow Toast */}
        {toast && (
          <div
            role="status"
            className="px-3 py-2 rounded-xl bg-emerald-500/15 border border-emerald-400/30 text-emerald-300 text-xs font-medium space-y-1"
          >
            <div>{toast}</div>
            {showFollow && (
              <a
                href="https://x.com/GaspardBelgium?utm_source=hucurve"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-block text-[11px] text-sky-300 hover:underline font-semibold"
              >
                Follow @GaspardBelgium ↗
              </a>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
