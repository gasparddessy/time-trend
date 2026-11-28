import { useEffect, useState } from "react";
import type {
  ShareFormat,
  SharePlatform,
  Story,
  Trend,
} from "../types/trend";
import {
  APP_DISPLAY_DOMAIN,
  buildStoryPostDraft,
  triggerDownload,
} from "../utils/exporters";
import {
  renderStoryCardBlob,
  SHARE_FORMAT_SPECS,
} from "../utils/storyCardRenderer";
import { buildStoryShareUrl } from "../utils/urlState";
import { StoryCardPreview } from "./StoryCardPreview";

interface ShareModalProps {
  open: boolean;
  onClose: () => void;
  story: Story;
  trends: Trend[];
  initialFormat?: ShareFormat;
}

const PLATFORMS: ReadonlyArray<{
  id: SharePlatform;
  label: string;
  defaultFormat: ShareFormat;
}> = [
  { id: "x", label: "X", defaultFormat: "portrait" },
  { id: "linkedin", label: "LinkedIn", defaultFormat: "portrait" },
  { id: "instagram", label: "Instagram", defaultFormat: "portrait" },
  { id: "threads", label: "Threads", defaultFormat: "portrait" },
];

const SELECTABLE_FORMATS: readonly ShareFormat[] = [
  "portrait",
  "story",
  "landscape",
  "square",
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
  if (platform === "threads") {
    return (
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <circle cx="12" cy="12" r="9" />
        <path d="M15.5 11.5c0 2.2-1.5 3.8-3.7 3.8-2 0-3.3-1.3-3.3-3.1 0-1.9 1.4-3.2 3.4-3.2 1.8 0 3.1 1 3.5 2.5" />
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

async function uploadCustomOgCardIfNeeded(story: Story, trends: Trend[]) {
  if (story.presetId) return;
  try {
    const ogBlob = await renderStoryCardBlob({
      story,
      trends,
      format: "og",
      platform: "x",
    });
    const buf = await ogBlob.arrayBuffer();
    const bytes = new Uint8Array(buf);
    let binary = "";
    for (let i = 0; i < bytes.length; i++) {
      binary += String.fromCharCode(bytes[i]);
    }
    const base64 = btoa(binary);
    await fetch("/api/share-card", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        hash: story.id,
        pngBase64: base64,
        hook: story.hook,
        headline: story.headline,
      }),
    });
  } catch {
    // Best-effort OG card cache upload; never blocks user share
  }
}

export function ShareModal({
  open,
  onClose,
  story,
  trends,
  initialFormat = "portrait",
}: ShareModalProps) {
  const [platform, setPlatform] = useState<SharePlatform>("x");
  const [format, setFormat] = useState<ShareFormat>(initialFormat);
  const [linkInFirstComment, setLinkInFirstComment] = useState(false);
  const [includeViaCredit, setIncludeViaCredit] = useState(false);
  const [draftText, setDraftText] = useState("");
  const [isEdited, setIsEdited] = useState(false);
  const [imageBlob, setImageBlob] = useState<Blob | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [showFollowToast, setShowFollowToast] = useState(false);

  const shareUrl = buildStoryShareUrl(story, {
    platform,
    includeCustomText: !story.presetId,
  });

  const flashFeedback = (msg: string, withFollow = false) => {
    setFeedback(msg);
    if (withFollow) setShowFollowToast(true);
    setTimeout(() => {
      setFeedback((cur) => (cur === msg ? null : cur));
    }, 5000);
  };

  useEffect(() => {
    if (!open) return;
    setFormat(initialFormat);
    setShowFollowToast(false);
  }, [open, initialFormat]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  useEffect(() => {
    if (!open) return;
    setDraftText(
      buildStoryPostDraft({
        platform,
        story,
        shareUrl,
        linkInFirstComment,
        includeViaCredit,
      })
    );
    setIsEdited(false);
  }, [open, platform, story, shareUrl, linkInFirstComment, includeViaCredit]);

  if (!open) return null;

  const spec = SHARE_FORMAT_SPECS[format];
  const filename = `hucurve-${story.id}-${format}.png`;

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
    void uploadCustomOgCardIfNeeded(story, trends);
    triggerDownload(imageBlob, filename, "image/png");
    flashFeedback(`Saved ${filename} (${spec.width}×${spec.height})`, true);
  };

  const handleCopyImage = async () => {
    if (!imageBlob) return;
    const copied = await copyImageToClipboard(imageBlob);
    if (copied) {
      flashFeedback("Card image copied — paste directly into your post!", true);
    } else {
      triggerDownload(imageBlob, filename, "image/png");
      flashFeedback(`Downloaded ${filename}`, true);
    }
  };

  const handleCopyLink = async () => {
    void uploadCustomOgCardIfNeeded(story, trends);
    const ok = await copyTextToClipboard(shareUrl);
    flashFeedback(ok ? `Copied ${shareUrl}` : shareUrl, false);
  };

  const handleCopyDraft = async () => {
    const ok = await copyTextToClipboard(draftText);
    flashFeedback(ok ? "Post draft copied to clipboard" : "Select and copy the draft text");
  };

  const handleSharePrimary = async () => {
    void uploadCustomOgCardIfNeeded(story, trends);
    await copyTextToClipboard(draftText);

    // Native share sheet with image + post + link on phones / Safari
    if (imageBlob) {
      const file = new File([imageBlob], filename, { type: "image/png" });
      const nav = navigator as Navigator & {
        canShare?: (data: ShareData) => boolean;
      };
      const isCoarse =
        typeof window !== "undefined" &&
        window.matchMedia?.("(pointer: coarse)")?.matches;
      if (
        (isCoarse || platform === "instagram") &&
        nav.canShare &&
        nav.canShare({ files: [file] })
      ) {
        try {
          await navigator.share({
            files: [file],
            title: story.hook,
            text: draftText,
            url: shareUrl,
          });
          flashFeedback("Shared via native sheet!", true);
          return;
        } catch {
          // Fall through to desktop web composer if cancelled/unsupported
        }
      }
    }

    if (platform === "x") {
      let copiedImg = false;
      if (imageBlob) {
        copiedImg = await copyImageToClipboard(imageBlob);
        triggerDownload(imageBlob, filename, "image/png");
      }
      window.open(
        `https://twitter.com/intent/tweet?text=${encodeURIComponent(draftText)}`,
        "_blank",
        "noopener,noreferrer"
      );
      flashFeedback(
        copiedImg
          ? "Card copied & saved — paste (⌘V) or attach it to your X post!"
          : "Card saved — attach it to your opened X post!",
        true
      );
      return;
    }

    if (platform === "threads") {
      if (imageBlob) triggerDownload(imageBlob, filename, "image/png");
      window.open(
        `https://www.threads.net/intent/post?text=${encodeURIComponent(draftText)}`,
        "_blank",
        "noopener,noreferrer"
      );
      flashFeedback("Card saved & post opened in Threads!", true);
      return;
    }

    if (platform === "linkedin") {
      if (imageBlob) triggerDownload(imageBlob, filename, "image/png");
      window.open(
        `https://www.linkedin.com/feed/?shareActive=true&text=${encodeURIComponent(draftText)}`,
        "_blank",
        "noopener,noreferrer"
      );
      flashFeedback(
        linkInFirstComment
          ? `Card saved & post opened — remember to drop ${shareUrl} in the first comment!`
          : "Card saved & post opened in LinkedIn!",
        true
      );
      return;
    }

    // Instagram desktop fallback
    if (imageBlob) triggerDownload(imageBlob, filename, "image/png");
    window.open("https://www.instagram.com/", "_blank", "noopener,noreferrer");
    flashFeedback("Card downloaded & caption copied — ready to post on Instagram!", true);
  };

  const charCount = draftText.length;
  const xOverLimit = (platform === "x" || platform === "threads") && charCount > 280;

  const primaryBtnStyles =
    platform === "x"
      ? "bg-slate-100 hover:bg-white text-slate-950"
      : platform === "linkedin"
        ? "bg-[#0a66c2] hover:bg-[#004182] text-white"
        : platform === "threads"
          ? "bg-slate-800 hover:bg-slate-700 text-white border border-slate-600"
          : "bg-gradient-to-r from-[#833ab4] via-[#fd1d1d] to-[#fcb045] hover:opacity-95 text-white";

  const primaryBtnLabel =
    platform === "x"
      ? "Share on X"
      : platform === "linkedin"
        ? "Share on LinkedIn"
        : platform === "threads"
          ? "Share on Threads"
          : "Share on Instagram";

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-950/80 backdrop-blur-[3px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="share-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-5xl bg-[#0F172A] rounded-2xl shadow-2xl border border-slate-800 overflow-hidden flex flex-col max-h-[94vh]">
        {/* Header */}
        <div className="px-4 sm:px-5 py-3.5 border-b border-slate-800 flex flex-wrap items-center justify-between gap-3 bg-[#0B1221]">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-sky-400/15 border border-sky-400/30 text-sky-400 flex items-center justify-center shrink-0">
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
            <div className="min-w-0">
              <h3
                id="share-modal-title"
                className="text-base font-bold text-slate-50 leading-tight"
              >
                Share Story Card
              </h3>
              <p className="text-xs text-slate-400 truncate">
                Native {spec.width}×{spec.height} layout ·{" "}
                <span className="font-mono-num text-sky-400">
                  {APP_DISPLAY_DOMAIN}/s/{story.id}
                </span>
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {/* Platform Switcher */}
            <div
              className="inline-flex p-0.5 rounded-xl bg-[#070C18] border border-slate-800"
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
                    onClick={() => setPlatform(item.id)}
                    className={
                      active
                        ? "ui-btn inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-lg text-xs font-semibold bg-slate-800 text-white shadow-xs cursor-pointer"
                        : "ui-btn inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-lg text-xs font-medium text-slate-400 hover:text-slate-100 cursor-pointer"
                    }
                  >
                    <PlatformIcon platform={item.id} />
                    <span className="hidden sm:inline">{item.label}</span>
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={onClose}
              className="ui-btn p-1.5 rounded-lg text-slate-400 hover:text-slate-100 hover:bg-slate-800 cursor-pointer"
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
        <div className="p-4 sm:p-5 overflow-y-auto custom-scroll grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Left: Format-Aware StoryCard Preview */}
          <div className="lg:col-span-7 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Card Format ({spec.width} × {spec.height})
              </span>
              <div
                className="inline-flex p-0.5 rounded-lg bg-[#070C18] border border-slate-800 gap-0.5"
                role="group"
                aria-label="Choose card format"
              >
                {SELECTABLE_FORMATS.map((fmt) => {
                  const s = SHARE_FORMAT_SPECS[fmt];
                  const active = format === fmt;
                  return (
                    <button
                      key={fmt}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setFormat(fmt)}
                      className={
                        active
                          ? "px-2 py-1 rounded-md text-[11px] font-semibold bg-sky-400 text-slate-950 cursor-pointer"
                          : "px-2 py-1 rounded-md text-[11px] font-medium text-slate-400 hover:text-slate-100 cursor-pointer"
                      }
                    >
                      {s.shortLabel}
                    </button>
                  );
                })}
              </div>
            </div>

            <StoryCardPreview
              story={story}
              trends={trends}
              format={format}
              platform={platform}
              className="min-h-[300px]"
              onRendered={(blob) => setImageBlob(blob)}
            />

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={!imageBlob}
                onClick={handleCopyImage}
                className="ui-btn inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium bg-slate-900 border border-slate-700 text-slate-200 hover:bg-slate-800 disabled:opacity-40 cursor-pointer"
              >
                <span>Copy Image</span>
              </button>

              <button
                type="button"
                disabled={!imageBlob}
                onClick={handleDownloadPng}
                className="ui-btn inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium bg-slate-900 border border-slate-700 text-slate-200 hover:bg-slate-800 disabled:opacity-40 cursor-pointer"
              >
                <span>Download PNG</span>
              </button>

              <button
                type="button"
                onClick={handleCopyLink}
                className="ui-btn inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium bg-sky-500/15 border border-sky-400/30 text-sky-300 hover:bg-sky-500/25 cursor-pointer"
              >
                <span>Copy Story Link</span>
              </button>
            </div>
          </div>

          {/* Right: Hook-First Post Draft & Share CTA */}
          <div className="lg:col-span-5 flex flex-col gap-3">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="share-draft-textarea"
                className="text-[11px] font-semibold uppercase tracking-wider text-slate-400"
              >
                Hook-First Post Draft
              </label>
              <div className="flex items-center gap-2">
                {isEdited && (
                  <button
                    type="button"
                    onClick={() => {
                      setDraftText(
                        buildStoryPostDraft({
                          platform,
                          story,
                          shareUrl,
                          linkInFirstComment,
                          includeViaCredit,
                        })
                      );
                      setIsEdited(false);
                    }}
                    className="text-[11px] text-sky-400 hover:underline cursor-pointer"
                  >
                    Reset
                  </button>
                )}
                <span
                  className={
                    xOverLimit
                      ? "text-[11px] font-mono-num font-semibold text-rose-400"
                      : "text-[11px] font-mono-num text-slate-500"
                  }
                >
                  {platform === "x" || platform === "threads"
                    ? `${charCount} / 280`
                    : `${charCount} chars`}
                </span>
              </div>
            </div>

            <textarea
              id="share-draft-textarea"
              rows={8}
              value={draftText}
              onChange={(e) => {
                setDraftText(e.target.value);
                setIsEdited(true);
              }}
              className="w-full rounded-xl border border-slate-800 bg-[#080E1E] focus:bg-[#0B1221] focus:border-sky-400 focus:ring-2 focus:ring-sky-400/20 outline-none p-3 text-xs sm:text-[13px] text-slate-100 leading-relaxed resize-none"
            />

            {/* Platform-specific smart toggles */}
            {platform === "linkedin" && (
              <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={linkInFirstComment}
                  onChange={(e) => setLinkInFirstComment(e.target.checked)}
                  className="rounded border-slate-700 bg-slate-900 accent-sky-400"
                />
                <span>Move link to first comment (better LinkedIn reach)</span>
              </label>
            )}

            {(platform === "x" || platform === "threads") && (
              <label className="flex items-center gap-2 text-xs text-slate-400 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={includeViaCredit}
                  onChange={(e) => setIncludeViaCredit(e.target.checked)}
                  className="rounded border-slate-700 bg-slate-900 accent-sky-400"
                />
                <span>Include &ldquo;via @GaspardBelgium&rdquo; credit line</span>
              </label>
            )}

            <button
              type="button"
              onClick={handleCopyDraft}
              className="ui-btn w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-medium bg-slate-800/90 hover:bg-slate-800 text-slate-200 cursor-pointer"
            >
              <span>Copy Draft Post</span>
            </button>

            <div className="pt-1 border-t border-slate-800 space-y-2">
              <button
                type="button"
                disabled={!imageBlob}
                onClick={handleSharePrimary}
                className={`ui-btn w-full inline-flex items-center justify-center gap-2 px-4 py-3 rounded-xl text-sm font-bold shadow-md disabled:opacity-50 cursor-pointer ${primaryBtnStyles}`}
              >
                <PlatformIcon platform={platform} />
                <span>{primaryBtnLabel}</span>
              </button>
            </div>

            {feedback && (
              <div
                role="status"
                className="px-3 py-2 rounded-xl bg-emerald-500/15 border border-emerald-400/30 text-emerald-300 text-xs font-medium space-y-1"
              >
                <div>{feedback}</div>
                {showFollowToast && (
                  <div className="text-[11px] text-slate-300 pt-1 border-t border-emerald-400/20">
                    Thanks!{" "}
                    <a
                      href="https://x.com/GaspardBelgium?utm_source=hucurve"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-sky-400 hover:underline font-semibold"
                    >
                      Follow @GaspardBelgium for new curves ↗
                    </a>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
