import { useEffect, useState } from "react";
import type { AxisMode, Trend } from "../types/trend";
import {
  APP_DISPLAY_DOMAIN,
  buildShareDraftText,
  generateBrandedShareCardBlob,
  triggerDownload,
  type ShareAspect,
  type SharePlatform,
} from "../utils/exporters";

interface ShareModalProps {
  open: boolean;
  onClose: () => void;
  svgEl: SVGSVGElement | null;
  activeTrends: Trend[];
  heading: string;
  subheading: string;
  yMode: AxisMode;
  windowLabel: string;
}

const PLATFORMS: ReadonlyArray<{
  id: SharePlatform;
  label: string;
  defaultAspect: ShareAspect;
  badge: string;
}> = [
  { id: "x", label: "X", defaultAspect: "landscape", badge: "16:9" },
  { id: "linkedin", label: "LinkedIn", defaultAspect: "landscape", badge: "16:9" },
  { id: "instagram", label: "Instagram", defaultAspect: "square", badge: "1:1" },
];

function PlatformIcon({ platform }: { platform: SharePlatform }) {
  if (platform === "x") {
    return (
      <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
        <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
      </svg>
    );
  }
  if (platform === "linkedin") {
    return (
      <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
        <path d="M19 3a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h14m-.5 15.5v-5.3a3.26 3.26 0 0 0-3.26-3.26c-.85 0-1.84.52-2.28 1.3v-1.11h-2.79v8.37h2.79v-4.93c0-.77.62-1.4 1.39-1.4a1.4 1.4 0 0 1 1.4 1.4v4.93h2.75M6.88 8.56a1.68 1.68 0 0 0 1.68-1.68c0-.93-.75-1.69-1.68-1.69a1.69 1.69 0 0 0-1.69 1.69c0 .93.76 1.68 1.69 1.68m1.39 9.94v-8.37H5.5v8.37h2.77z" />
      </svg>
    );
  }
  return (
    <svg
      width="14"
      height="14"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <rect x="2" y="2" width="20" height="20" rx="5" ry="5" />
      <path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z" />
      <line x1="17.5" y1="6.5" x2="17.51" y2="6.5" />
    </svg>
  );
}

export function ShareModal({
  open,
  onClose,
  svgEl,
  activeTrends,
  heading,
  subheading,
  yMode,
  windowLabel,
}: ShareModalProps) {
  const [platform, setPlatform] = useState<SharePlatform>("x");
  const [aspect, setAspect] = useState<ShareAspect>("landscape");
  const [draftText, setDraftText] = useState("");
  const [isEdited, setIsEdited] = useState(false);
  const [imageBlob, setImageBlob] = useState<Blob | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [rendering, setRendering] = useState(false);
  const [renderError, setRenderError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const flashFeedback = (msg: string) => {
    setFeedback(msg);
    setTimeout(() => {
      setFeedback((cur) => (cur === msg ? null : cur));
    }, 4000);
  };

  // Close on Escape
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  // Reset draft whenever modal opens or platform/chart changes
  useEffect(() => {
    if (!open) return;
    setDraftText(
      buildShareDraftText({ platform, activeTrends, windowLabel })
    );
    setIsEdited(false);
  }, [open, platform, activeTrends, windowLabel]);

  // Render branded share card PNG whenever modal is open or aspect changes
  useEffect(() => {
    if (!open || !svgEl || activeTrends.length === 0) {
      setImageBlob(null);
      setPreviewUrl(null);
      return;
    }

    let cancelled = false;
    let objectUrl: string | null = null;
    setRendering(true);
    setRenderError(null);

    generateBrandedShareCardBlob({
      svgEl,
      activeTrends,
      heading,
      subheading,
      aspect,
      yMode,
    })
      .then((blob) => {
        if (cancelled) return;
        objectUrl = URL.createObjectURL(blob);
        setImageBlob(blob);
        setPreviewUrl(objectUrl);
      })
      .catch(() => {
        if (cancelled) return;
        setRenderError("Could not render share card image.");
      })
      .finally(() => {
        if (!cancelled) setRendering(false);
      });

    return () => {
      cancelled = true;
      if (objectUrl) {
        URL.revokeObjectURL(objectUrl);
      }
    };
  }, [open, svgEl, activeTrends, heading, subheading, aspect, yMode]);

  if (!open) return null;

  const handleSelectPlatform = (next: SharePlatform) => {
    setPlatform(next);
    const preset = PLATFORMS.find((p) => p.id === next);
    if (preset) {
      setAspect(preset.defaultAspect);
    }
  };

  const filename = `humanity-curve-${platform}-${aspect === "square" ? "1x1" : "16x9"}.png`;

  const copyTextToClipboard = async (text: string): Promise<boolean> => {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      return false;
    }
  };

  const copyImageToClipboard = async (blob: Blob): Promise<boolean> => {
    try {
      if (
        typeof ClipboardItem !== "undefined" &&
        navigator.clipboard &&
        typeof navigator.clipboard.write === "function"
      ) {
        await navigator.clipboard.write([
          new ClipboardItem({ "image/png": blob }),
        ]);
        return true;
      }
      return false;
    } catch {
      return false;
    }
  };

  const handleDownloadPng = () => {
    if (!imageBlob) return;
    triggerDownload(imageBlob, filename, "image/png");
    flashFeedback(`Saved ${filename}`);
  };

  const handleCopyImage = async () => {
    if (!imageBlob) return;
    const copied = await copyImageToClipboard(imageBlob);
    if (copied) {
      flashFeedback("Image copied to clipboard — paste directly into your post");
    } else {
      triggerDownload(imageBlob, filename, "image/png");
      flashFeedback(`Clipboard image unsupported here — downloaded ${filename}`);
    }
  };

  const handleCopyDraft = async () => {
    const ok = await copyTextToClipboard(draftText);
    flashFeedback(ok ? "Draft post copied to clipboard" : "Select and copy the draft text");
  };

  const handleSharePrimary = async () => {
    if (platform === "x") {
      let copiedImg = false;
      if (imageBlob) {
        copiedImg = await copyImageToClipboard(imageBlob);
        triggerDownload(imageBlob, filename, "image/png");
      }
      const intentUrl = `https://twitter.com/intent/tweet?text=${encodeURIComponent(draftText)}`;
      window.open(intentUrl, "_blank", "noopener,noreferrer");
      flashFeedback(
        copiedImg
          ? "Image copied & downloaded — paste (⌘V) or attach it to your X post!"
          : "Image downloaded — attach it to your opened X post!"
      );
      return;
    }

    if (platform === "linkedin") {
      await copyTextToClipboard(draftText);
      if (imageBlob) {
        triggerDownload(imageBlob, filename, "image/png");
      }
      const shareUrl = `https://www.linkedin.com/feed/?shareActive=true&text=${encodeURIComponent(draftText)}`;
      window.open(shareUrl, "_blank", "noopener,noreferrer");
      flashFeedback("Draft copied & image downloaded — attach it in LinkedIn!");
      return;
    }

    // Instagram
    await copyTextToClipboard(draftText);
    if (imageBlob) {
      const file = new File([imageBlob], filename, { type: "image/png" });
      const nav = navigator as Navigator & {
        canShare?: (data: ShareData) => boolean;
      };
      if (nav.canShare && nav.canShare({ files: [file] })) {
        try {
          await navigator.share({
            files: [file],
            title: "Humanity Curve",
            text: draftText,
          });
          flashFeedback("Opened native share sheet with 1:1 image & caption!");
          return;
        } catch {
          // Fall back to download + Instagram web if user cancels or share fails
        }
      }
      triggerDownload(imageBlob, filename, "image/png");
    }
    window.open("https://www.instagram.com/", "_blank", "noopener,noreferrer");
    flashFeedback("1:1 image downloaded & caption copied — ready to upload on Instagram!");
  };

  const charCount = draftText.length;
  const xOverLimit = platform === "x" && charCount > 280;

  const primaryBtnStyles =
    platform === "x"
      ? "bg-slate-950 hover:bg-slate-800 text-white"
      : platform === "linkedin"
        ? "bg-[#0a66c2] hover:bg-[#004182] text-white"
        : "bg-gradient-to-r from-[#833ab4] via-[#fd1d1d] to-[#fcb045] hover:opacity-95 text-white";

  const primaryBtnLabel =
    platform === "x"
      ? "Share on X"
      : platform === "linkedin"
        ? "Share on LinkedIn"
        : "Share on Instagram";

  const platformHint =
    platform === "x"
      ? "Downloads & copies the 16:9 branded PNG, then opens X with your draft pre-filled."
      : platform === "linkedin"
        ? "Downloads the 16:9 branded PNG, copies your post, and opens LinkedIn composer."
        : "Downloads the 1:1 square PNG, copies your caption, and opens Instagram (or native share on mobile).";

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/45 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="share-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-4xl bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[92vh]">
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3 bg-slate-50/70">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-slate-900 text-white flex items-center justify-center shrink-0">
              <svg
                width="15"
                height="15"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <circle cx="18" cy="5" r="3" />
                <circle cx="6" cy="12" r="3" />
                <circle cx="18" cy="19" r="3" />
                <line x1="8.59" y1="13.51" x2="15.42" y2="17.49" />
                <line x1="15.41" y1="6.51" x2="8.59" y2="10.49" />
              </svg>
            </div>
            <div>
              <h3
                id="share-modal-title"
                className="text-base font-bold text-slate-900 leading-tight"
              >
                Share Graph
              </h3>
              <p className="text-xs text-slate-500">
                Branded card with{" "}
                <span className="font-mono-num text-slate-700">
                  {APP_DISPLAY_DOMAIN}
                </span>{" "}
                + short draft post
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {/* Platform Switcher */}
            <div
              className="inline-flex p-0.5 rounded-xl bg-slate-200/70 border border-slate-200/80"
              role="tablist"
              aria-label="Choose social platform"
            >
              {PLATFORMS.map((item) => {
                const active = platform === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => handleSelectPlatform(item.id)}
                    className={
                      active
                        ? "ui-btn inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-white text-slate-900 shadow-xs cursor-pointer"
                        : "ui-btn inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
                    }
                  >
                    <PlatformIcon platform={item.id} />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={onClose}
              className="ui-btn p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
              aria-label="Close share dialog"
            >
              <svg
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.2"
                strokeLinecap="round"
              >
                <path d="M18 6L6 18M6 6l12 12" />
              </svg>
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto custom-scroll grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Left: Live Share Card Preview */}
          <div className="lg:col-span-7 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                Image Preview ({aspect === "square" ? "1080 × 1080" : "1200 × 675"})
              </span>
              <div className="inline-flex p-0.5 rounded-lg bg-slate-100 border border-slate-200/70">
                <button
                  type="button"
                  onClick={() => setAspect("landscape")}
                  className={
                    aspect === "landscape"
                      ? "px-2 py-0.5 rounded-md text-[11px] font-medium bg-white text-slate-900 shadow-xs cursor-pointer"
                      : "px-2 py-0.5 rounded-md text-[11px] font-medium text-slate-500 hover:text-slate-800 cursor-pointer"
                  }
                >
                  16:9 Card
                </button>
                <button
                  type="button"
                  onClick={() => setAspect("square")}
                  className={
                    aspect === "square"
                      ? "px-2 py-0.5 rounded-md text-[11px] font-medium bg-white text-slate-900 shadow-xs cursor-pointer"
                      : "px-2 py-0.5 rounded-md text-[11px] font-medium text-slate-500 hover:text-slate-800 cursor-pointer"
                  }
                >
                  1:1 Square
                </button>
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-slate-100/70 p-2 flex items-center justify-center min-h-[260px]">
              {rendering && (
                <div className="flex items-center gap-2 text-xs text-slate-500 py-16">
                  <span className="w-3.5 h-3.5 rounded-full border-2 border-slate-300 border-t-slate-700 animate-spin" />
                  <span>Rendering branded PNG…</span>
                </div>
              )}
              {!rendering && renderError && (
                <p className="text-xs text-red-600 py-12">{renderError}</p>
              )}
              {!rendering && previewUrl && (
                <img
                  src={previewUrl}
                  alt="Branded Humanity Curve share preview"
                  className={
                    aspect === "square"
                      ? "max-h-[360px] w-auto rounded-lg shadow-xs border border-slate-200/80"
                      : "w-full h-auto rounded-lg shadow-xs border border-slate-200/80"
                  }
                />
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={!imageBlob}
                onClick={handleCopyImage}
                className="ui-btn inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium bg-white border border-slate-200 text-slate-700 hover:bg-slate-50 hover:border-slate-300 disabled:opacity-40 cursor-pointer"
              >
                <svg
                  width="13"
                  height="13"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <rect x="9" y="9" width="13" height="13" rx="2" ry="2" />
                  <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
                </svg>
                <span>Copy Image</span>
              </button>

              <button
                type="button"
                disabled={!imageBlob}
                onClick={handleDownloadPng}
                className="ui-btn inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium bg-white border border-slate-200 text-slate-700 hover:bg-slate-50 hover:border-slate-300 disabled:opacity-40 cursor-pointer"
              >
                <svg
                  width="13"
                  height="13"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                  <polyline points="7 10 12 15 17 10" />
                  <line x1="12" y1="15" x2="12" y2="3" />
                </svg>
                <span>Download PNG</span>
              </button>
            </div>
          </div>

          {/* Right: Short Draft Post & Share CTA */}
          <div className="lg:col-span-5 flex flex-col gap-3">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="share-draft-textarea"
                className="text-[11px] font-semibold uppercase tracking-wider text-slate-500"
              >
                Short Draft Post
              </label>
              <div className="flex items-center gap-2">
                {isEdited && (
                  <button
                    type="button"
                    onClick={() => {
                      setDraftText(
                        buildShareDraftText({
                          platform,
                          activeTrends,
                          windowLabel,
                        })
                      );
                      setIsEdited(false);
                    }}
                    className="text-[11px] text-blue-600 hover:underline cursor-pointer"
                  >
                    Reset
                  </button>
                )}
                <span
                  className={
                    xOverLimit
                      ? "text-[11px] font-mono-num font-semibold text-red-600"
                      : "text-[11px] font-mono-num text-slate-400"
                  }
                >
                  {platform === "x" ? `${charCount} / 280` : `${charCount} chars`}
                </span>
              </div>
            </div>

            <textarea
              id="share-draft-textarea"
              rows={7}
              value={draftText}
              onChange={(e) => {
                setDraftText(e.target.value);
                setIsEdited(true);
              }}
              className="w-full rounded-xl border border-slate-200 bg-slate-50/60 focus:bg-white focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 outline-none p-3 text-xs sm:text-[13px] text-slate-800 leading-relaxed resize-none"
            />

            <button
              type="button"
              onClick={handleCopyDraft}
              className="ui-btn w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-medium bg-slate-100 hover:bg-slate-200/80 text-slate-700 cursor-pointer"
            >
              <svg
                width="13"
                height="13"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <rect x="9" y="9" width="13" height="13" rx="2" ry="2" />
                <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
              </svg>
              <span>Copy Draft Post</span>
            </button>

            <div className="pt-1 border-t border-slate-100 space-y-2">
              <button
                type="button"
                disabled={!imageBlob}
                onClick={handleSharePrimary}
                className={`ui-btn w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold shadow-sm disabled:opacity-50 cursor-pointer ${primaryBtnStyles}`}
              >
                <PlatformIcon platform={platform} />
                <span>{primaryBtnLabel}</span>
              </button>

              <p className="text-[11px] text-slate-500 leading-snug">
                {platformHint}
              </p>
            </div>

            {feedback && (
              <div
                role="status"
                className="px-3 py-2 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-medium"
              >
                {feedback}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
