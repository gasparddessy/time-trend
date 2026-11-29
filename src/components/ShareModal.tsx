import { useEffect, useMemo, useState } from "react";
import { getTimeWindow } from "../data/builtinTrends";
import type {
  AxisMode,
  ShareFormat,
  SharePlatform,
  Story,
  StoryTheme,
  Trend,
} from "../types/trend";
import {
  evaluateReadabilityScore,
  extractStoryFacts,
} from "../utils/autoFit";
import {
  APP_DISPLAY_DOMAIN,
  buildStoryPollDraft,
  buildStoryPostDraft,
  triggerDownload,
} from "../utils/exporters";
import {
  buildHookStyleVariants,
  type HookStyle,
} from "../utils/hookStyles";
import { computeLayout } from "../utils/scales";
import {
  renderStoryCardBlob,
  SHARE_FORMAT_SPECS,
} from "../utils/storyCardRenderer";
import { trackEvent } from "../utils/analytics";
import { recordComboClientEvent } from "../utils/comboTracker";
import { buildStoryEmbedCode, buildStoryShareUrl } from "../utils/urlState";
import {
  isRevealVideoSupported,
  recordRevealGif,
  recordRevealVideo,
  UNSUPPORTED_VIDEO_MESSAGE,
  type VideoAnimationStyle,
  type VideoFormat,
} from "../utils/videoExporter";
import { StoryCardPreview } from "./StoryCardPreview";

interface ShareModalProps {
  open: boolean;
  onClose: () => void;
  story: Story;
  trends: Trend[];
  activeTrends: Trend[];
  initialFormat?: ShareFormat;
  isAutoFit: boolean;
  onApplyAutoFit: (format: ShareFormat) => void;
  onChangeHook: (hook: string | null) => void;
  onChangeHeadline: (headline: string | null) => void;
  onChangeP: (p: number) => void;
  onChangeYMode: (mode: AxisMode) => void;
  onTogglePinScale: (id: string) => void;
  onShiftTrendOffset: (id: string, delta: number) => void;
  onChangeTheme: (theme: StoryTheme) => void;
  onChangeShowCredit: (show: boolean) => void;
}

const PLATFORMS: ReadonlyArray<{
  id: SharePlatform;
  label: string;
}> = [
  { id: "x", label: "X" },
  { id: "linkedin", label: "LinkedIn" },
  { id: "instagram", label: "Instagram" },
  { id: "threads", label: "Threads" },
];

const SELECTABLE_FORMATS: readonly ShareFormat[] = [
  "portrait",
  "story",
  "landscape",
  "square",
];

const STUDIO_Y_MODES: ReadonlyArray<{ id: AxisMode; label: string }> = [
  { id: "multi", label: "Real values" },
  { id: "relative", label: "Growth" },
  { id: "normalized", label: "Shape" },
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
  activeTrends,
  initialFormat = "portrait",
  isAutoFit,
  onApplyAutoFit,
  onChangeHook,
  onChangeHeadline,
  onChangeP,
  onChangeYMode,
  onTogglePinScale,
  onShiftTrendOffset,
  onChangeTheme,
  onChangeShowCredit,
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
  const [studioTab, setStudioTab] = useState<"post" | "customize">("post");
  const [draftMode, setDraftMode] = useState<"post" | "poll">("post");
  const [hookStyle, setHookStyle] = useState<HookStyle>("shocking");
  const [themeManuallyChosen, setThemeManuallyChosen] = useState(false);
  const [videoStyle, setVideoStyle] = useState<VideoAnimationStyle>("scale_shock");
  const [aiSuggesting, setAiSuggesting] = useState(false);
  const [aiBadge, setAiBadge] = useState<string | null>(null);
  const [videoExportProgress, setVideoExportProgress] = useState<number | null>(
    null
  );
  const videoSupported = useMemo(() => isRevealVideoSupported(), []);

  const hookVariants = useMemo(
    () => buildHookStyleVariants(story, activeTrends),
    [story, activeTrends]
  );

  const handleSelectPlatform = (next: SharePlatform) => {
    setPlatform(next);
    if (next !== "x" && next !== "linkedin") {
      setDraftMode("post");
    }
    // Keep calm light editorial card theme by default unless user switches it
    if (!themeManuallyChosen && story.theme !== "light") {
      onChangeTheme("light");
    }
  };

  const handleSelectHookStyle = (style: HookStyle) => {
    setHookStyle(style);
    onChangeHook(hookVariants[style]);
    trackEvent("hook_style_selected", { style, storyId: story.id });
  };

  const shareUrl = buildStoryShareUrl(story, {
    platform,
    includeCustomText: !story.presetId,
  });

  const readability = useMemo(() => {
    const win = getTimeWindow(story.timeWindow);
    const targetW =
      format === "landscape" || format === "og" ? 1080 : 960;
    const layout = computeLayout(
      targetW,
      Math.max(1, story.pinnedTrendIds.length),
      activeTrends.length > 0
    );
    return evaluateReadabilityScore({
      activeTrends,
      yMode: story.yMode,
      pinnedTrendIds: story.pinnedTrendIds,
      yRatio: story.yRatio ?? 1.0,
      yOffsets: story.yOffsets ?? {},
      p: story.p,
      maxYbp: win.maxYbp,
      layout,
    });
  }, [activeTrends, format, story]);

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
    setAiBadge(null);
    setThemeManuallyChosen(false);
    setDraftMode("post");
  }, [open, initialFormat]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  const pollDraft = useMemo(
    () =>
      buildStoryPollDraft({
        platform,
        activeTrends,
        allTrends: trends,
        shareUrl,
      }),
    [platform, activeTrends, trends, shareUrl]
  );

  useEffect(() => {
    if (!open) return;
    setDraftText(
      draftMode === "poll" && (platform === "x" || platform === "linkedin")
        ? pollDraft.pollText
        : buildStoryPostDraft({
            platform,
            story,
            shareUrl,
            linkInFirstComment,
            includeViaCredit,
          })
    );
    setIsEdited(false);
  }, [
    open,
    platform,
    draftMode,
    pollDraft.pollText,
    story,
    shareUrl,
    linkInFirstComment,
    includeViaCredit,
  ]);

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

  const handleSuggestWithAi = async () => {
    if (aiSuggesting || activeTrends.length === 0) return;
    setAiSuggesting(true);
    setAiBadge(null);
    try {
      const win = getTimeWindow(story.timeWindow);
      const facts = extractStoryFacts(activeTrends, win.label);
      const res = await fetch("/api/story", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          storyId: story.id,
          timeWindow: story.timeWindow,
          facts,
          forceRefresh: Boolean(aiBadge),
        }),
      });
      if (!res.ok) {
        flashFeedback("AI suggestion unavailable right now — edit copy directly.");
        return;
      }
      const data = (await res.json()) as {
        story?: { hook?: string; headline?: string; source?: string };
        cached?: boolean;
      };
      if (data.story?.hook) {
        onChangeHook(data.story.hook);
        if (data.story.headline) onChangeHeadline(data.story.headline);
        trackEvent("ai_story_generated", {
          source: data.story.source || "template",
          cached: Boolean(data.cached),
        });
        setAiBadge(
          data.cached
            ? "Cached AI copy"
            : data.story.source === "ai"
              ? "AI suggested"
              : "Data template"
        );
        flashFeedback("Updated card hook & headline from verified data.");
      }
    } catch {
      flashFeedback("Could not reach AI story service.");
    } finally {
      setAiSuggesting(false);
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
    trackEvent("share_clicked", { platform: "link", format });
    flashFeedback(ok ? `Copied ${shareUrl}` : shareUrl, false);
  };

  const handleCopyEmbed = async () => {
    const code = buildStoryEmbedCode(story);
    const ok = await copyTextToClipboard(code);
    trackEvent("embed_copied", { storyId: story.id });
    flashFeedback(
      ok
        ? "Copied responsive <iframe> embed code for Substack, Notion, or blogs!"
        : "Embed code ready — copy from clipboard"
    );
  };

  const handleExportRevealVideo = async (videoFormat: VideoFormat) => {
    if (videoExportProgress !== null || activeTrends.length === 0) return;
    setVideoExportProgress(0.02);
    try {
      const result = await recordRevealVideo({
        story,
        trends,
        format: videoFormat,
        platform,
        animationStyle: videoStyle,
        onProgress: (frac) => setVideoExportProgress(frac),
      });
      const ratioTag =
        videoFormat === "story"
          ? "9x16"
          : videoFormat === "landscape"
            ? "16x9"
            : "4x5";
      const ratioLabel =
        videoFormat === "story"
          ? "9:16"
          : videoFormat === "landscape"
            ? "16:9"
            : "4:5";
      const videoName = `hucurve-${story.id}-${ratioTag}-${videoStyle}.${result.ext}`;
      triggerDownload(result.blob, videoName, result.mimeType);
      trackEvent("video_exported", {
        storyId: story.id,
        ext: result.ext,
        format: videoFormat,
        style: videoStyle,
      });
      flashFeedback(`Saved ${ratioLabel} video (${videoName})!`, true);
    } catch (err) {
      flashFeedback(
        err instanceof Error ? err.message : "Could not export video."
      );
    } finally {
      setVideoExportProgress(null);
    }
  };

  const handleExportGif = async () => {
    if (videoExportProgress !== null || activeTrends.length === 0) return;
    setVideoExportProgress(0.02);
    try {
      const result = await recordRevealGif({
        story,
        trends,
        platform,
        animationStyle: videoStyle,
        onProgress: (frac) => setVideoExportProgress(frac),
      });
      const gifName = `hucurve-${story.id}-4x5.gif`;
      triggerDownload(result.blob, gifName, result.mimeType);
      trackEvent("video_exported", {
        storyId: story.id,
        ext: "gif",
        format: "portrait",
        style: videoStyle,
      });
      flashFeedback(`Saved 4:5 looping GIF (${gifName})!`, true);
    } catch (err) {
      flashFeedback(
        err instanceof Error ? err.message : "Could not export GIF."
      );
    } finally {
      setVideoExportProgress(null);
    }
  };

  const handleCopyDraft = async () => {
    const ok = await copyTextToClipboard(draftText);
    if (draftMode === "poll") {
      trackEvent("poll_draft_copied", { platform, storyId: story.id });
    }
    flashFeedback(ok ? "Post draft copied to clipboard" : "Select and copy the draft text");
  };

  const handleSharePrimary = async () => {
    trackEvent("share_clicked", {
      platform,
      format,
      hookStyle,
      draftMode,
      storyId: story.id,
    });
    recordComboClientEvent({
      trendIds: story.trendIds,
      timeWindow: story.timeWindow,
      yMode: story.yMode,
      event: "share",
      storyId: story.id,
    });
    void uploadCustomOgCardIfNeeded(story, trends);

    // Desktop web composers (on phones, MobileShareSheet handles native share cleanly)
    await copyTextToClipboard(draftText);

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
          ? `Card saved & post opened — drop ${shareUrl} in the first comment!`
          : "Card saved & post opened in LinkedIn!",
        true
      );
      return;
    }

    if (imageBlob) triggerDownload(imageBlob, filename, "image/png");
    window.open("https://www.instagram.com/", "_blank", "noopener,noreferrer");
    flashFeedback("Card downloaded & caption copied — ready to post on Instagram!", true);
  };

  // X shortens every https:// URL to 23 chars via t.co
  const charCount =
    platform === "x"
      ? draftText.replace(/https?:\/\/\S+/g, "x".repeat(23)).length
      : draftText.length;
  const xOverLimit = (platform === "x" || platform === "threads") && charCount > 280;

  const primaryBtnStyles =
    platform === "x"
      ? "bg-[var(--hc-text)] hover:opacity-90 text-[var(--hc-bg)]"
      : platform === "linkedin"
        ? "bg-[#0a66c2] hover:bg-[#004182] text-white"
        : platform === "threads"
          ? "bg-[var(--hc-surface)] hover:bg-[var(--hc-subtle)] text-[var(--hc-text)] border border-[var(--hc-text)]"
          : "bg-gradient-to-r from-[#833ab4] via-[#fd1d1d] to-[#fcb045] hover:opacity-95 text-white";

  const primaryBtnLabel =
    platform === "x"
      ? "Post on X"
      : platform === "linkedin"
        ? "Post on LinkedIn"
        : platform === "threads"
          ? "Post on Threads"
          : "Post on Instagram";

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-2.5 sm:p-4 bg-black/45 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="share-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-5xl bg-[var(--hc-surface)] text-[var(--hc-text)] rounded-2xl shadow-2xl border border-[var(--hc-rule)] overflow-hidden flex flex-col max-h-[94vh]">
        {/* Studio Header */}
        <div className="px-4 sm:px-5 py-3 border-b border-[var(--hc-rule)] flex flex-wrap items-center justify-between gap-2.5 bg-[var(--hc-subtle)]">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-[var(--hc-accent)]/10 border border-[var(--hc-accent)]/25 text-[var(--hc-accent)] flex items-center justify-center shrink-0">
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
              <div className="flex items-center gap-2">
                <h3
                  id="share-modal-title"
                  className="text-base font-bold text-[var(--hc-text)] leading-tight"
                >
                  Share Studio
                </h3>
              </div>
              <p className="text-xs text-[var(--hc-text-secondary)] truncate">
                Native {spec.width}×{spec.height} ·{" "}
                <span className="font-mono-num text-[var(--hc-accent)]">
                  {APP_DISPLAY_DOMAIN}/s/{story.id}
                </span>
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {/* Platform Switcher */}
            <div
              className="inline-flex p-0.5 rounded-xl bg-[var(--hc-surface)] border border-[var(--hc-rule)]"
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
                        ? "ui-btn inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-lg text-xs font-semibold bg-[var(--hc-text)] text-[var(--hc-bg)] cursor-pointer"
                        : "ui-btn inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-lg text-xs font-medium text-[var(--hc-text-secondary)] hover:text-[var(--hc-text)] cursor-pointer"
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
              className="ui-btn p-1.5 rounded-lg text-[var(--hc-text-secondary)] hover:text-[var(--hc-text)] hover:bg-[var(--hc-surface)] cursor-pointer"
              aria-label="Close share studio"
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
          {/* Left: Format-Aware StoryCard Preview + Quick Export Bar */}
          <div className="lg:col-span-7 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div
                className="inline-flex p-0.5 rounded-lg bg-[var(--hc-subtle)] border border-[var(--hc-rule)] gap-0.5"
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
                          ? "px-2 py-1 rounded-md text-[11px] font-semibold bg-[var(--hc-text)] text-[var(--hc-bg)] cursor-pointer"
                          : "px-2 py-1 rounded-md text-[11px] font-medium text-[var(--hc-text-secondary)] hover:text-[var(--hc-text)] cursor-pointer"
                      }
                    >
                      {s.shortLabel}
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                onClick={() => {
                  onApplyAutoFit(format);
                  flashFeedback(`Auto-fitted layout for ${spec.shortLabel}`);
                }}
                className={
                  isAutoFit
                    ? "ui-btn inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-[#1F7A4D]/10 border border-[#1F7A4D]/30 text-[#1F7A4D] hover:bg-[#1F7A4D]/15 cursor-pointer"
                    : "ui-btn inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-amber-50 border border-amber-300 text-amber-800 hover:bg-amber-100 cursor-pointer"
                }
                title="Automatically optimize time window, compression, scales, and vertical alignment for this card format"
              >
                <span>✦ {isAutoFit ? "Auto-fit" : "Re-fit"}</span>
              </button>
            </div>

            {readability.score < 75 && readability.warnings.length > 0 && (
              <div className="px-3 py-1.5 rounded-xl bg-amber-50 border border-amber-300 text-amber-900 text-[11px] flex items-center justify-between gap-2">
                <span>{readability.warnings[0]}</span>
                <button
                  type="button"
                  onClick={() => onApplyAutoFit(format)}
                  className="text-amber-900 font-semibold underline shrink-0 cursor-pointer"
                >
                  Fix automatically
                </button>
              </div>
            )}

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
                className="ui-btn inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium bg-[var(--hc-subtle)] border border-[var(--hc-rule)] text-[var(--hc-text)] hover:border-[var(--hc-text)] disabled:opacity-40 cursor-pointer"
              >
                <span>Copy Image</span>
              </button>

              {videoSupported ? (
                <div className="inline-flex items-center rounded-xl border border-[var(--hc-accent)]/35 bg-[var(--hc-accent)]/8 overflow-hidden">
                  <button
                    type="button"
                    onClick={() =>
                      setVideoStyle((s) =>
                        s === "scale_shock"
                          ? "draw_spike"
                          : s === "draw_spike"
                            ? "reveal"
                            : s === "reveal"
                              ? "powers_zoom"
                              : "scale_shock"
                      )
                    }
                    className="px-2 py-1.5 text-[10px] font-semibold text-[var(--hc-accent)] border-r border-[var(--hc-accent)]/25 hover:bg-[var(--hc-accent)]/15 cursor-pointer"
                    title="Switch animation: Scale Shock, Draw & Spike, Normal→Log Reveal, or Time Zoom"
                  >
                    {videoStyle === "scale_shock"
                      ? "Scale Shock"
                      : videoStyle === "draw_spike"
                        ? "Draw & Spike"
                        : videoStyle === "powers_zoom"
                          ? "Time Zoom"
                          : "Reveal"}
                  </button>
                  <button
                    type="button"
                    disabled={videoExportProgress !== null || activeTrends.length === 0}
                    onClick={() => void handleExportRevealVideo("portrait")}
                    className="ui-btn inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-[var(--hc-accent)] border-r border-[var(--hc-accent)]/25 hover:bg-[var(--hc-accent)]/15 disabled:opacity-60 cursor-pointer"
                    title="Record a 4:5 MP4 video (LinkedIn, X, Instagram)"
                  >
                    <span>
                      {videoExportProgress !== null
                        ? `${Math.round(videoExportProgress * 100)}%…`
                        : "▶ 4:5 MP4"}
                    </span>
                  </button>
                  <button
                    type="button"
                    disabled={videoExportProgress !== null || activeTrends.length === 0}
                    onClick={() => void handleExportRevealVideo("story")}
                    className="ui-btn inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-[var(--hc-accent)] border-r border-[var(--hc-accent)]/25 hover:bg-[var(--hc-accent)]/15 disabled:opacity-60 cursor-pointer"
                    title="Record a 9:16 vertical MP4 video (Reels, TikTok, Shorts)"
                  >
                    <span>▶ 9:16 MP4</span>
                  </button>
                  <button
                    type="button"
                    disabled={videoExportProgress !== null || activeTrends.length === 0}
                    onClick={() => void handleExportRevealVideo("landscape")}
                    className="ui-btn inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-[var(--hc-accent)] border-r border-[var(--hc-accent)]/25 hover:bg-[var(--hc-accent)]/15 disabled:opacity-60 cursor-pointer"
                    title="Record a 16:9 HD (1280×720) MP4 video (X, YouTube, slides)"
                  >
                    <span>▶ 16:9 MP4</span>
                  </button>
                  <button
                    type="button"
                    disabled={videoExportProgress !== null || activeTrends.length === 0}
                    onClick={() => void handleExportGif()}
                    className="ui-btn inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-[var(--hc-accent)] hover:bg-[var(--hc-accent)]/15 disabled:opacity-60 cursor-pointer"
                    title="Export a 4:5 looping GIF under 8 MB (X replies, WhatsApp, Slack, Substack)"
                  >
                    <span>4:5 GIF</span>
                  </button>
                </div>
              ) : (
                <span className="text-[11px] text-[var(--hc-text-secondary)]">
                  {UNSUPPORTED_VIDEO_MESSAGE}
                </span>
              )}

              <button
                type="button"
                onClick={() => void handleCopyEmbed()}
                className="ui-btn inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium bg-[var(--hc-subtle)] border border-[var(--hc-rule)] text-[var(--hc-text-secondary)] hover:text-[var(--hc-text)] hover:border-[var(--hc-text)] cursor-pointer"
                title="Copy responsive HTML <iframe> embed code for Substack, Notion, or blogs"
              >
                <span>&lt;/&gt; Copy Embed</span>
              </button>
            </div>
          </div>

          {/* Right: Primary Send link / Save image CTAs + Studio Tabs */}
          <div className="lg:col-span-5 flex flex-col gap-3">
            {/* WP8: Lead with Send link & Save image matching MobileShareSheet */}
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => void handleCopyLink()}
                className="ui-btn min-h-[44px] px-3 py-2.5 rounded-xl bg-[var(--hc-accent)] hover:opacity-95 text-white text-sm font-semibold inline-flex items-center justify-center cursor-pointer"
              >
                Send link
              </button>
              <button
                type="button"
                disabled={!imageBlob}
                onClick={handleDownloadPng}
                className="ui-btn min-h-[44px] px-3 py-2.5 rounded-xl border border-[var(--hc-text)] bg-[var(--hc-surface)] text-[var(--hc-text)] hover:bg-[var(--hc-subtle)] disabled:opacity-40 text-sm font-semibold inline-flex items-center justify-center cursor-pointer"
              >
                Save image
              </button>
            </div>

            {/* Compact Mode Tabs */}
            <div
              className="grid grid-cols-2 p-0.5 rounded-xl bg-[var(--hc-subtle)] border border-[var(--hc-rule)]"
              role="tablist"
              aria-label="Share studio panels"
            >
              <button
                type="button"
                role="tab"
                aria-selected={studioTab === "post"}
                onClick={() => setStudioTab("post")}
                className={
                  studioTab === "post"
                    ? "ui-btn py-1.5 rounded-lg text-xs font-semibold bg-[var(--hc-surface)] text-[var(--hc-text)] shadow-xs cursor-pointer"
                    : "ui-btn py-1.5 rounded-lg text-xs font-medium text-[var(--hc-text-secondary)] hover:text-[var(--hc-text)] cursor-pointer"
                }
              >
                Copy &amp; Post
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={studioTab === "customize"}
                onClick={() => setStudioTab("customize")}
                className={
                  studioTab === "customize"
                    ? "ui-btn py-1.5 rounded-lg text-xs font-semibold bg-[var(--hc-surface)] text-[var(--hc-text)] shadow-xs cursor-pointer"
                    : "ui-btn py-1.5 rounded-lg text-xs font-medium text-[var(--hc-text-secondary)] hover:text-[var(--hc-text)] cursor-pointer"
                }
              >
                Customize Card
              </button>
            </div>

            {studioTab === "post" ? (
              <>
                {/* Inline Hook & Headline Editor + Suggest with AI */}
                <div className="p-3 rounded-xl bg-[var(--hc-subtle)] border border-[var(--hc-rule)] space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--hc-text-secondary)]">
                      Card Title &amp; Hook
                    </span>
                    <div className="flex items-center gap-1.5">
                      {aiBadge && (
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-[#1F7A4D]/10 text-[#1F7A4D] border border-[#1F7A4D]/25">
                          {aiBadge}
                        </span>
                      )}
                      <button
                        type="button"
                        disabled={aiSuggesting || activeTrends.length === 0}
                        onClick={() => void handleSuggestWithAi()}
                        className="ui-btn inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[11px] font-semibold bg-[var(--hc-surface)] border border-[var(--hc-rule)] text-[var(--hc-accent)] hover:border-[var(--hc-accent)] disabled:opacity-50 cursor-pointer"
                      >
                        <span>
                          {aiSuggesting ? "Writing…" : "✨ Suggest with AI"}
                        </span>
                      </button>
                    </div>
                  </div>

                  {/* 3 Hook Style A/B Selector */}
                  <div className="flex items-center gap-1">
                    {(["shocking", "optimistic", "contrarian"] as const).map(
                      (style) => (
                        <button
                          key={style}
                          type="button"
                          onClick={() => handleSelectHookStyle(style)}
                          className={
                            hookStyle === style
                              ? "px-2 py-0.5 rounded-md text-[10px] font-semibold bg-[var(--hc-accent)]/10 border border-[var(--hc-accent)] text-[var(--hc-accent)] capitalize cursor-pointer"
                              : "px-2 py-0.5 rounded-md text-[10px] font-medium bg-[var(--hc-surface)] border border-[var(--hc-rule)] text-[var(--hc-text-secondary)] hover:text-[var(--hc-text)] capitalize cursor-pointer"
                          }
                        >
                          {style}
                        </button>
                      )
                    )}
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-0.5">
                      <label
                        htmlFor="studio-hook-input"
                        className="text-[10px] font-medium text-[var(--hc-text-secondary)]"
                      >
                        Hook (top of card)
                      </label>
                      <span
                        className={`text-[10px] font-mono-num ${
                          story.hook.length > 90
                            ? "text-amber-700 font-semibold"
                            : "text-[var(--hc-text-secondary)]"
                        }`}
                      >
                        {story.hook.length}/90
                      </span>
                    </div>
                    <input
                      id="studio-hook-input"
                      type="text"
                      value={story.hook}
                      maxLength={120}
                      onChange={(e) => onChangeHook(e.target.value)}
                      className="w-full rounded-lg border border-[var(--hc-rule)] bg-[var(--hc-surface)] focus:border-[var(--hc-accent)] outline-none px-2.5 py-1.5 text-xs font-medium text-[var(--hc-text)]"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="studio-headline-input"
                      className="block text-[10px] font-medium text-[var(--hc-text-secondary)] mb-0.5"
                    >
                      Subtitle (verified fact)
                    </label>
                    <input
                      id="studio-headline-input"
                      type="text"
                      value={story.headline}
                      maxLength={140}
                      onChange={(e) => onChangeHeadline(e.target.value)}
                      className="w-full rounded-lg border border-[var(--hc-rule)] bg-[var(--hc-surface)] focus:border-[var(--hc-accent)] outline-none px-2.5 py-1.5 text-xs text-[var(--hc-text)]"
                    />
                  </div>
                </div>

                {/* Social Post / Poll Draft */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <label
                        htmlFor="share-draft-textarea"
                        className="text-[11px] font-semibold uppercase tracking-wider text-[var(--hc-text-secondary)]"
                      >
                        {draftMode === "poll" ? "Poll Draft" : "Post Draft"}
                      </label>
                      {(platform === "x" || platform === "linkedin") && (
                        <div className="inline-flex p-0.5 rounded-md bg-[var(--hc-subtle)] border border-[var(--hc-rule)]">
                          <button
                            type="button"
                            onClick={() => setDraftMode("post")}
                            className={
                              draftMode === "post"
                                ? "px-1.5 py-0.5 rounded text-[10px] font-semibold bg-[var(--hc-surface)] text-[var(--hc-text)] shadow-xs cursor-pointer"
                                : "px-1.5 py-0.5 rounded text-[10px] text-[var(--hc-text-secondary)] hover:text-[var(--hc-text)] cursor-pointer"
                            }
                          >
                            Post
                          </button>
                          <button
                            type="button"
                            onClick={() => setDraftMode("poll")}
                            className={
                              draftMode === "poll"
                                ? "px-1.5 py-0.5 rounded text-[10px] font-semibold bg-[var(--hc-text)] text-[var(--hc-bg)] cursor-pointer"
                                : "px-1.5 py-0.5 rounded text-[10px] text-[var(--hc-text-secondary)] hover:text-[var(--hc-text)] cursor-pointer"
                            }
                          >
                            Poll
                          </button>
                        </div>
                      )}
                    </div>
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
                          className="text-[11px] text-[var(--hc-accent)] hover:underline cursor-pointer"
                        >
                          Reset
                        </button>
                      )}
                      <span
                        className={
                          xOverLimit
                            ? "text-[11px] font-mono-num font-semibold text-rose-600"
                            : "text-[11px] font-mono-num text-[var(--hc-text-secondary)]"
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
                    rows={5}
                    value={draftText}
                    onChange={(e) => {
                      setDraftText(e.target.value);
                      setIsEdited(true);
                    }}
                    className="w-full rounded-xl border border-[var(--hc-rule)] bg-[var(--hc-surface)] focus:border-[var(--hc-accent)] outline-none p-2.5 text-xs text-[var(--hc-text)] leading-relaxed resize-none"
                  />
                </div>

                {platform === "linkedin" && (
                  <label className="flex items-center gap-2 text-xs text-[var(--hc-text-secondary)] cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={linkInFirstComment}
                      onChange={(e) => setLinkInFirstComment(e.target.checked)}
                      className="rounded border-[var(--hc-rule)] accent-[var(--hc-accent)]"
                    />
                    <span>Move link to first comment (better LinkedIn reach)</span>
                  </label>
                )}

                {story.presetId && (platform === "x" || platform === "threads") && (
                  <label className="flex items-center gap-2 text-xs text-[var(--hc-text-secondary)] cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={includeViaCredit}
                      onChange={(e) => setIncludeViaCredit(e.target.checked)}
                      className="rounded border-[var(--hc-rule)] accent-[var(--hc-accent)]"
                    />
                    <span>Include &ldquo;via @GaspardBelgium&rdquo; credit line</span>
                  </label>
                )}

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleCopyDraft}
                    className="ui-btn flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium bg-[var(--hc-subtle)] border border-[var(--hc-rule)] hover:border-[var(--hc-text)] text-[var(--hc-text)] cursor-pointer"
                  >
                    <span>
                      {draftMode === "poll" ? "Copy Poll" : "Copy Draft Post"}
                    </span>
                  </button>
                  {draftMode === "poll" && (
                    <button
                      type="button"
                      onClick={async () => {
                        await copyTextToClipboard(pollDraft.replyText);
                        trackEvent("poll_draft_copied", {
                          platform,
                          part: "reply",
                          storyId: story.id,
                        });
                        flashFeedback("Copied answer reply with chart link!");
                      }}
                      className="ui-btn px-3 py-1.5 rounded-xl text-xs font-semibold bg-[var(--hc-accent)]/10 border border-[var(--hc-accent)]/35 text-[var(--hc-accent)] hover:bg-[var(--hc-accent)]/15 cursor-pointer"
                    >
                      Copy Answer Reply
                    </button>
                  )}
                </div>
              </>
            ) : (
              /* Customize Card Studio Controls */
              <div className="p-3.5 rounded-xl bg-[var(--hc-subtle)] border border-[var(--hc-rule)] space-y-3.5">
                {/* Compression Slider */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-semibold text-[var(--hc-text)]">
                      More room for recent years
                    </span>
                    <span className="text-[11px] font-mono-num text-[var(--hc-accent)] font-semibold">
                      p = {story.p.toFixed(2)}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0.25}
                    max={1.0}
                    step={0.01}
                    value={story.p}
                    onChange={(e) => onChangeP(parseFloat(e.target.value))}
                    className="w-full h-1.5 bg-[var(--hc-rule)] accent-[var(--hc-accent)] rounded-lg cursor-pointer"
                    aria-label="Timeline compression for recent years"
                  />
                  <div className="flex justify-between text-[10px] text-[var(--hc-text-secondary)]">
                    <span>More recent space</span>
                    <span>Standard log</span>
                  </div>
                </div>

                {/* Y-Scale Mode */}
                <div className="space-y-1.5">
                  <span className="text-[11px] font-semibold text-[var(--hc-text)]">
                    Y-Axis Comparison
                  </span>
                  <div className="grid grid-cols-3 gap-1 p-0.5 rounded-lg bg-[var(--hc-surface)] border border-[var(--hc-rule)]">
                    {STUDIO_Y_MODES.map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => onChangeYMode(m.id)}
                        className={
                          story.yMode === m.id
                            ? "py-1 rounded-md text-[11px] font-semibold bg-[var(--hc-text)] text-[var(--hc-bg)] cursor-pointer"
                            : "py-1 rounded-md text-[11px] font-medium text-[var(--hc-text-secondary)] hover:text-[var(--hc-text)] cursor-pointer"
                        }
                      >
                        {m.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Visible Y-Axis Rail Chips + Whole-Decade Curve Shift */}
                {story.yMode === "multi" && activeTrends.length > 0 && (
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-semibold text-[var(--hc-text)]">
                        Visible Scales &amp; Curve Position
                      </span>
                      <span className="text-[10px] text-[var(--hc-text-secondary)]">
                        1:1 fair decades
                      </span>
                    </div>
                    <div className="space-y-1.5">
                      {activeTrends.map((t) => {
                        const isPinned = story.pinnedTrendIds.includes(t.id);
                        const offset = story.yOffsets?.[t.id] ?? 0;
                        return (
                          <div
                            key={t.id}
                            className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-[var(--hc-surface)] border border-[var(--hc-rule)]"
                          >
                            <div className="flex items-center gap-1.5 min-w-0">
                              <span
                                className="w-2 h-2 rounded-full shrink-0"
                                style={{ backgroundColor: t.color }}
                              />
                              <span className="text-xs text-[var(--hc-text)] truncate">
                                {t.name}
                              </span>
                            </div>
                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                aria-pressed={isPinned}
                                onClick={() => onTogglePinScale(t.id)}
                                className={
                                  isPinned
                                    ? "px-1.5 py-0.5 rounded text-[10px] font-mono-num font-bold text-white cursor-pointer"
                                    : "px-1.5 py-0.5 rounded text-[10px] font-mono-num bg-[var(--hc-subtle)] border border-[var(--hc-rule)] text-[var(--hc-text-secondary)] hover:text-[var(--hc-text)] cursor-pointer"
                                }
                                style={
                                  isPinned ? { backgroundColor: t.color } : undefined
                                }
                                title="Toggle left Y-axis rail visibility"
                              >
                                {isPinned ? "Axis ON" : "Axis"}
                              </button>
                              {activeTrends.length >= 2 && (
                                <div className="inline-flex items-center rounded bg-[var(--hc-subtle)] border border-[var(--hc-rule)] overflow-hidden">
                                  <button
                                    type="button"
                                    onClick={() => onShiftTrendOffset(t.id, 1)}
                                    className="px-1.5 py-0.5 text-[10px] text-[var(--hc-text)] hover:bg-[var(--hc-surface)] cursor-pointer"
                                    title="Shift curve up by 1 whole decade (10×)"
                                    aria-label={`Shift ${t.name} up one decade`}
                                  >
                                    ▲
                                  </button>
                                  <span className="px-1 text-[10px] font-mono-num text-[var(--hc-text-secondary)]">
                                    {offset === 0
                                      ? "0"
                                      : `${offset > 0 ? "+" : ""}${offset}`}
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => onShiftTrendOffset(t.id, -1)}
                                    className="px-1.5 py-0.5 text-[10px] text-[var(--hc-text)] hover:bg-[var(--hc-surface)] cursor-pointer"
                                    title="Shift curve down by 1 whole decade (10×)"
                                    aria-label={`Shift ${t.name} down one decade`}
                                  >
                                    ▼
                                  </button>
                                </div>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Theme & Credit Toggles */}
                <div className="grid grid-cols-2 gap-2 pt-2 border-t border-[var(--hc-rule)]">
                  <div className="space-y-1">
                    <span className="text-[10px] font-semibold uppercase tracking-wider text-[var(--hc-text-secondary)]">
                      Card Theme
                    </span>
                    <div className="grid grid-cols-2 gap-1 p-0.5 rounded-lg bg-[var(--hc-surface)] border border-[var(--hc-rule)]">
                      {(["light", "dark"] as const).map((t) => (
                        <button
                          key={t}
                          type="button"
                          onClick={() => {
                            setThemeManuallyChosen(true);
                            onChangeTheme(t);
                          }}
                          className={
                            story.theme === t
                              ? "py-1 rounded-md text-[11px] font-semibold bg-[var(--hc-text)] text-[var(--hc-bg)] capitalize cursor-pointer"
                              : "py-1 rounded-md text-[11px] font-medium text-[var(--hc-text-secondary)] hover:text-[var(--hc-text)] capitalize cursor-pointer"
                          }
                        >
                          {t}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-1">
                    <span className="text-[10px] font-semibold uppercase tracking-wider text-[var(--hc-text-secondary)]">
                      Author Credit
                    </span>
                    <div className="grid grid-cols-2 gap-1 p-0.5 rounded-lg bg-[var(--hc-surface)] border border-[var(--hc-rule)]">
                      <button
                        type="button"
                        onClick={() => onChangeShowCredit(true)}
                        className={
                          story.showCredit
                            ? "py-1 rounded-md text-[11px] font-semibold bg-[var(--hc-text)] text-[var(--hc-bg)] cursor-pointer"
                            : "py-1 rounded-md text-[11px] font-medium text-[var(--hc-text-secondary)] hover:text-[var(--hc-text)] cursor-pointer"
                        }
                      >
                        On
                      </button>
                      <button
                        type="button"
                        onClick={() => onChangeShowCredit(false)}
                        className={
                          !story.showCredit
                            ? "py-1 rounded-md text-[11px] font-semibold bg-[var(--hc-text)] text-[var(--hc-bg)] cursor-pointer"
                            : "py-1 rounded-md text-[11px] font-medium text-[var(--hc-text-secondary)] hover:text-[var(--hc-text)] cursor-pointer"
                        }
                      >
                        Off
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* Secondary Platform Helper CTA (X / LinkedIn / Instagram / Threads) */}
            <div className="hidden lg:block pt-1 border-t border-[var(--hc-rule)] space-y-2">
              <button
                type="button"
                disabled={!imageBlob}
                onClick={handleSharePrimary}
                className={`ui-btn w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-xs font-semibold disabled:opacity-50 cursor-pointer ${primaryBtnStyles}`}
              >
                <PlatformIcon platform={platform} />
                <span>{primaryBtnLabel}</span>
              </button>
            </div>

            {feedback && (
              <div
                role="status"
                className="px-3 py-2 rounded-xl bg-[#1F7A4D]/10 border border-[#1F7A4D]/30 text-[#1F7A4D] text-xs font-medium space-y-1"
              >
                <div>{feedback}</div>
                {showFollowToast && story.presetId && (
                  <div className="text-[11px] text-[var(--hc-text-secondary)] pt-1 border-t border-[#1F7A4D]/20">
                    Thanks!{" "}
                    <a
                      href="https://x.com/GaspardBelgium?utm_source=hucurve"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-[var(--hc-accent)] hover:underline font-semibold"
                    >
                      Follow @GaspardBelgium for new curves ↗
                    </a>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Sticky Bottom Share Bar on Phones/Tablets (<1024px) */}
        <div className="lg:hidden px-4 py-3 border-t border-[var(--hc-rule)] bg-[var(--hc-subtle)] flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => void handleCopyLink()}
            className="ui-btn flex-1 px-3 py-2.5 rounded-xl text-xs font-semibold bg-[var(--hc-accent)] text-white cursor-pointer"
          >
            Send link
          </button>
          <button
            type="button"
            disabled={!imageBlob}
            onClick={handleDownloadPng}
            className="ui-btn flex-1 px-3 py-2.5 rounded-xl text-xs font-semibold border border-[var(--hc-text)] bg-[var(--hc-surface)] text-[var(--hc-text)] disabled:opacity-50 cursor-pointer"
          >
            Save image
          </button>
        </div>
      </div>
    </div>
  );
}
