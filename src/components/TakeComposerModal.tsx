import { useEffect, useMemo, useRef, useState } from "react";
import type { ShareFormat, Story, Trend } from "../types/trend";
import { triggerDownload } from "../utils/exporters";
import {
  drawStoryCardOnCanvas,
  formatGrowthMultiplier,
  renderStoryCardBlob,
} from "../utils/storyCardRenderer";
import { getClientDeviceId } from "../utils/deviceId";
import { applyCoachMultiplierFix } from "../utils/voteDisplay";
import { buildTakeShareUrl } from "../utils/urlState";
import {
  ANIMATION_TEMPLATE_LABELS,
  computeTemplateFrameOptions,
  DRAW_SPIKE_TOTAL_MS,
  isRevealVideoSupported,
  recordTemplateGif,
  recordTemplateVideo,
  UNSUPPORTED_VIDEO_MESSAGE,
  type AnimationTemplateId,
  type VideoFormat,
} from "../utils/videoExporter";

export interface UiCommunityTake {
  id: string;
  cardKey: string;
  text: string;
  authorName: string;
  authorHandle?: string;
  stance?: "optimistic" | "worried" | "contrarian" | "neutral";
  dataChecked: boolean;
  likes: number;
  status: "published" | "held" | "rejected";
  holdReason?: string;
  featuredInCarousel?: boolean;
  createdAt: string;
}

interface TakeComposerModalProps {
  open: boolean;
  initialMode?: "take" | "improve";
  initialStance?: "optimistic" | "worried" | "contrarian" | "neutral";
  initialDraftText?: string;
  initialImprovementKind?: "hook" | "data_correction" | "pairing" | "title_callout";
  initialImprovementText?: string;
  initialImprovementSource?: string;
  initialShareTake?: UiCommunityTake | null;
  initialSplitPair?: { hope: UiCommunityTake; worry: UiCommunityTake } | null;
  onClose: () => void;
  story: Story;
  trends: Trend[];
  activeTrends: Trend[];
  hasPendingDataset: boolean;
  onTakePublished: (take: UiCommunityTake) => void;
  onOpenTerms: () => void;
}

export function TakeComposerModal({
  open,
  initialMode = "take",
  initialStance = "neutral",
  initialDraftText = "",
  initialImprovementKind = "hook",
  initialImprovementText = "",
  initialImprovementSource = "",
  initialShareTake = null,
  initialSplitPair = null,
  onClose,
  story,
  trends,
  activeTrends,
  hasPendingDataset,
  onTakePublished,
  onOpenTerms,
}: TakeComposerModalProps) {
  const [mode, setMode] = useState<"take" | "improve">(initialMode);
  const [text, setText] = useState("");
  const [authorName, setAuthorName] = useState("");
  const [authorHandle, setAuthorHandle] = useState("");
  const [stance, setStance] = useState<"optimistic" | "worried" | "contrarian" | "neutral">(initialStance);
  const [angles, setAngles] = useState<
    Array<{ stance: "optimistic" | "worried" | "contrarian"; label: string; suggestion: string }>
  >([]);
  const [coachWarnings, setCoachWarnings] = useState<string[]>([]);
  const [coachChecking, setCoachChecking] = useState(false);
  const [coachCheckedOk, setCoachCheckedOk] = useState(false);
  const [coachError, setCoachError] = useState<string | null>(null);
  const [suggestedFix, setSuggestedFix] = useState<{
    wrongText: string;
    rightText: string;
    label: string;
  } | null>(null);
  const [sharpened, setSharpened] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [publishedTake, setPublishedTake] = useState<UiCommunityTake | null>(null);
  const [cardUrl, setCardUrl] = useState<string | null>(null);
  const [cardBlob, setCardBlob] = useState<Blob | null>(null);
  const [cardFormat, setCardFormat] = useState<ShareFormat>("portrait");
  const [draftPreviewUrl, setDraftPreviewUrl] = useState<string | null>(null);
  const [videoProgress, setVideoProgress] = useState<number | null>(null);
  const videoSupported = useMemo(() => isRevealVideoSupported(), []);

  // WP16.1: "Make it move" AI storyboard + live 6-8s looping canvas preview
  const [animateOpen, setAnimateOpen] = useState(false);
  const [storyboardLoading, setStoryboardLoading] = useState(false);
  const [selectedTemplate, setSelectedTemplate] = useState<AnimationTemplateId>("draw_spike");
  const [selectedHighlightYear, setSelectedHighlightYear] = useState<number | null>(null);
  const [storyboardTrendIds, setStoryboardTrendIds] = useState<string[] | null>(null);
  const [storyboardCaption, setStoryboardCaption] = useState<string | null>(null);
  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const highlightYearChoices = useMemo(() => {
    const primary = activeTrends[0];
    if (!primary) return [];
    const yrs: number[] = [];
    for (const pt of primary.points) {
      const m = pt.timeLabel.match(/\b(1[5-9]\d{2}|20[0-2]\d)\b/);
      if (m) {
        const y = Number(m[1]);
        if (!yrs.includes(y)) yrs.push(y);
      }
    }
    return yrs.slice(-6);
  }, [activeTrends]);

  const animatedStory = useMemo<Story>(() => {
    if (!storyboardTrendIds || storyboardTrendIds.length === 0) return story;
    return { ...story, trendIds: storyboardTrendIds };
  }, [story, storyboardTrendIds]);

  useEffect(() => {
    if (!animateOpen || !publishedTake || publishedTake.status !== "published") return;
    const canvas = previewCanvasRef.current;
    if (!canvas) return;
    const sourceLine = activeTrends[0]?.sources?.[0]?.title || "Curated historical records";
    let raf = 0;
    const startTs = performance.now();
    const tick = (now: number) => {
      const elapsedMs = (now - startTs) % DRAW_SPIKE_TOTAL_MS;
      try {
        drawStoryCardOnCanvas(
          canvas,
          computeTemplateFrameOptions({
            template: selectedTemplate,
            elapsedMs,
            story: animatedStory,
            trends,
            format: "portrait",
            platform: "x",
            takeId: publishedTake.id,
            highlightYear: selectedHighlightYear,
            caption: storyboardCaption,
            takeOverlay: {
              quote: publishedTake.text,
              authorName: publishedTake.authorName,
              authorHandle: publishedTake.authorHandle,
              dataChecked: publishedTake.dataChecked,
              factLine: story.headline,
              sourceLine,
            },
          })
        );
      } catch {
        // Ignore headless canvas environments
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [
    animateOpen,
    publishedTake,
    selectedTemplate,
    selectedHighlightYear,
    storyboardCaption,
    animatedStory,
    trends,
    activeTrends,
    story.headline,
  ]);

  // WP1a: Live 4:5 card preview as the user types (debounced 220ms)
  useEffect(() => {
    if (!open || mode !== "take" || publishedTake || text.trim().length < 8) {
      setDraftPreviewUrl(null);
      return;
    }
    let cancelled = false;
    let url: string | null = null;
    const timer = window.setTimeout(() => {
      const sourceLine = activeTrends[0]?.sources?.[0]?.title || "Curated historical records";
      renderStoryCardBlob({
        story,
        trends,
        format: "portrait",
        platform: "x",
        takeOverlay: {
          quote: text.trim().slice(0, 280),
          authorName: authorName.trim() || "Your name",
          authorHandle: authorHandle.trim() || undefined,
          dataChecked: false,
          factLine: story.headline,
          sourceLine,
        },
      })
        .then((blob) => {
          if (cancelled) return;
          url = URL.createObjectURL(blob);
          setDraftPreviewUrl(url);
        })
        .catch(() => {});
    }, 220);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      if (url) URL.revokeObjectURL(url);
    };
  }, [open, mode, publishedTake, text, authorName, authorHandle, story, trends, activeTrends]);

  // Improvement form state
  const [impKind, setImpKind] = useState<"hook" | "data_correction" | "pairing" | "title_callout">("hook");
  const [impText, setImpText] = useState("");
  const [impSource, setImpSource] = useState("");
  const [impAuthor, setImpAuthor] = useState("");

  const computedRatios = useMemo(() => {
    const ratios: number[] = [];
    const spans: number[] = [];
    for (const tr of activeTrends) {
      if (tr.points.length < 2) continue;
      const first = Math.max(1e-12, tr.points[0].value);
      const last = Math.max(1e-12, tr.points[tr.points.length - 1].value);
      const span = Math.max(last, first) / Math.min(last, first);
      ratios.push(span);
      spans.push(span);
      let maxStep = 0;
      for (let i = 1; i < tr.points.length; i++) {
        const a = Math.max(1e-12, tr.points[i - 1].value);
        const b = Math.max(1e-12, tr.points[i].value);
        const step = Math.max(a, b) / Math.min(a, b);
        if (step > maxStep) maxStep = step;
      }
      if (maxStep > 1) ratios.push(maxStep);
    }
    if (spans.length >= 2) {
      const hi = Math.max(...spans);
      const lo = Math.max(1e-12, Math.min(...spans));
      ratios.push(hi / lo);
    }
    return ratios;
  }, [activeTrends]);

  useEffect(() => {
    if (!open) return;
    setMode(initialMode);
    setStance(initialStance);
    if (initialDraftText) setText(initialDraftText.slice(0, 280));
    setImpKind(initialImprovementKind);
    if (initialImprovementText) setImpText(initialImprovementText.slice(0, 400));
    if (initialImprovementSource) setImpSource(initialImprovementSource.slice(0, 300));
    setFeedback(null);
    setCoachWarnings([]);
    setCoachChecking(false);
    setCoachCheckedOk(false);
    setCoachError(null);
    setSuggestedFix(null);
    setSharpened(null);
    setPublishedTake(initialShareTake ?? null);

    if (initialShareTake) return;

    void fetch("/api/takes", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "coach",
        cardKey: story.id,
        cardTitle: story.label,
        factLine: story.headline,
        computedRatios,
      }),
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (Array.isArray(data?.angles)) setAngles(data.angles);
      })
      .catch(() => {});
  }, [open, initialMode, initialStance, initialShareTake, story.id, story.label, story.headline, computedRatios]);

  useEffect(() => {
    if (!publishedTake && !initialSplitPair) return;
    let cancelled = false;
    let url: string | null = null;
    const sourceLine = activeTrends[0]?.sources?.[0]?.title || "Curated historical records";

    const targetFormat: ShareFormat =
      initialSplitPair && cardFormat === "story" ? "portrait" : cardFormat;

    renderStoryCardBlob({
      story,
      trends,
      format: targetFormat,
      platform: "x",
      takeOverlay: publishedTake
        ? {
            quote: publishedTake.text,
            authorName: publishedTake.authorName,
            authorHandle: publishedTake.authorHandle,
            dataChecked: publishedTake.dataChecked,
            factLine: story.headline,
            sourceLine,
          }
        : null,
      splitTakeOverlay:
        !publishedTake && initialSplitPair
          ? {
              left: {
                quote: initialSplitPair.hope.text,
                authorName: initialSplitPair.hope.authorName,
                stanceLabel: "Hope",
              },
              right: {
                quote: initialSplitPair.worry.text,
                authorName: initialSplitPair.worry.authorName,
                stanceLabel: "Worry",
              },
              dataChecked: !hasPendingDataset,
              factLine: story.headline,
            }
          : null,
    })
      .then((blob) => {
        if (cancelled) return;
        url = URL.createObjectURL(blob);
        setCardBlob(blob);
        setCardUrl(url);
      })
      .catch(() => {});

    return () => {
      cancelled = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [publishedTake, initialSplitPair, cardFormat, story, trends, activeTrends, hasPendingDataset]);

  if (!open) return null;

  const handleCoachCheck = async () => {
    setCoachChecking(true);
    setCoachCheckedOk(false);
    setCoachError(null);
    setCoachWarnings([]);
    setSuggestedFix(null);
    try {
      const res = await fetch("/api/takes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "coach",
          cardKey: story.id,
          cardTitle: story.label,
          factLine: story.headline,
          computedRatios,
          draftText: text,
        }),
      });
      if (!res.ok) {
        setCoachError("Could not check right now. Try again in a moment.");
        return;
      }
      const data = (await res.json()) as {
        sharpened?: string;
        warnings?: string[];
        suggestedFix?: { wrongText: string; rightText: string; label: string };
      };
      const warnings = Array.isArray(data.warnings) ? data.warnings : [];
      setCoachWarnings(warnings);
      setSuggestedFix(data.suggestedFix ?? null);
      if (data.sharpened && data.sharpened !== text.trim()) {
        setSharpened(data.sharpened);
      } else {
        setSharpened(null);
      }
      if (warnings.length === 0) {
        setCoachCheckedOk(true);
      }
    } catch {
      setCoachError("Could not check right now. Check your connection and try again.");
    } finally {
      setCoachChecking(false);
    }
  };

  const handlePublishTake = async () => {
    setSubmitting(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/takes", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Device-Id": getClientDeviceId(),
        },
        body: JSON.stringify({
          action: "create",
          cardKey: story.id,
          text,
          authorName,
          authorHandle,
          stance,
          computedRatios,
          hasPendingDataset,
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        take?: UiCommunityTake;
        moderation?: { status: string; reasons: string[] };
      };
      if (!data.ok || !data.take) {
        setFeedback(
          data.moderation?.reasons?.[0] || "Could not publish take. Please check wording."
        );
        return;
      }
      if (data.take.status === "held") {
        // P0: Held takes show as "Sent for review", and the author can still view & save their card
        setPublishedTake(data.take);
        setFeedback(null);
        return;
      }
      setPublishedTake(data.take);
      onTakePublished(data.take);

      // P0: Best-effort upload of 1200×630 OG PNG for instant rich link previews (/api/take-og is automatic fallback)
      const createdTake = data.take;
      const sourceLine = activeTrends[0]?.sources?.[0]?.title || "Curated historical records";
      void renderStoryCardBlob({
        story,
        trends,
        format: "og",
        platform: "x",
        takeOverlay: {
          quote: createdTake.text,
          authorName: createdTake.authorName,
          authorHandle: createdTake.authorHandle,
          dataChecked: createdTake.dataChecked,
          factLine: story.headline,
          sourceLine,
        },
      })
        .then(async (blob) => {
          const buf = await blob.arrayBuffer();
          const bytes = new Uint8Array(buf);
          let bin = "";
          for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
          const pngBase64 = btoa(bin);
          await fetch("/api/share-card", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ hash: createdTake.id, pngBase64 }),
          });
        })
        .catch(() => {});
    } finally {
      setSubmitting(false);
    }
  };

  const handleOpenMakeItMove = async () => {
    if (!publishedTake || publishedTake.status !== "published") return;
    setAnimateOpen(true);
    setStoryboardLoading(true);
    try {
      const libraryTrends = trends.slice(0, 24).map((t) => {
        const mult =
          t.points.length >= 2
            ? formatGrowthMultiplier(t.points[0].value, t.points[t.points.length - 1].value)
            : undefined;
        return {
          id: t.id,
          name: t.name,
          unit: t.unit,
          multiplierLabel: mult,
          unverified: t.status === "pending" || Boolean(t.isCustom),
        };
      });
      const res = await fetch("/api/take-storyboard", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          takeText: publishedTake.text,
          cardKey: story.id,
          storyTitle: story.label,
          currentTrendIds: story.trendIds,
          libraryTrends,
          defaultKeyYear: highlightYearChoices[highlightYearChoices.length - 2] ?? null,
          factLine: story.headline,
        }),
      });
      if (res.ok) {
        const data = (await res.json()) as {
          plan?: {
            template?: AnimationTemplateId;
            trendIds?: string[];
            highlightYear?: number | null;
            caption?: string;
          };
        };
        if (data.plan?.template) setSelectedTemplate(data.plan.template);
        if (Array.isArray(data.plan?.trendIds) && data.plan.trendIds.length > 0) {
          setStoryboardTrendIds(data.plan.trendIds);
        }
        if (typeof data.plan?.highlightYear === "number") {
          setSelectedHighlightYear(data.plan.highlightYear);
        }
        setStoryboardCaption(data.plan?.caption ?? null);
      }
    } catch {
      // Deterministic client defaults stay active
    } finally {
      setStoryboardLoading(false);
    }
  };

  const handleExportTakeVideo = async (videoFormat: VideoFormat) => {
    if (!publishedTake || publishedTake.status !== "published" || videoProgress !== null) return;
    setVideoProgress(0.03);
    try {
      const sourceLine = activeTrends[0]?.sources?.[0]?.title || "Curated historical records";
      const result = await recordTemplateVideo({
        template: selectedTemplate,
        story: animatedStory,
        trends,
        format: videoFormat,
        platform: videoFormat === "story" ? "instagram" : "linkedin",
        takeId: publishedTake.id,
        highlightYear: selectedHighlightYear,
        caption: storyboardCaption,
        takeOverlay: {
          quote: publishedTake.text,
          authorName: publishedTake.authorName,
          authorHandle: publishedTake.authorHandle,
          dataChecked: publishedTake.dataChecked,
          factLine: story.headline,
          sourceLine,
        },
        onProgress: (frac) => setVideoProgress(frac),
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
      triggerDownload(
        result.blob,
        `hucurve-take-${story.id}-${selectedTemplate}-${ratioTag}.${result.ext}`,
        result.mimeType
      );
      setFeedback(`Saved ${ratioLabel} animated video!`);
    } catch {
      setFeedback(UNSUPPORTED_VIDEO_MESSAGE);
    } finally {
      setVideoProgress(null);
    }
  };

  const handleExportTakeGif = async () => {
    if (!publishedTake || publishedTake.status !== "published" || videoProgress !== null) return;
    setVideoProgress(0.03);
    try {
      const sourceLine = activeTrends[0]?.sources?.[0]?.title || "Curated historical records";
      const result = await recordTemplateGif({
        template: selectedTemplate,
        story: animatedStory,
        trends,
        platform: "x",
        takeId: publishedTake.id,
        highlightYear: selectedHighlightYear,
        caption: storyboardCaption,
        takeOverlay: {
          quote: publishedTake.text,
          authorName: publishedTake.authorName,
          authorHandle: publishedTake.authorHandle,
          dataChecked: publishedTake.dataChecked,
          factLine: story.headline,
          sourceLine,
        },
        onProgress: (frac) => setVideoProgress(frac),
      });
      triggerDownload(
        result.blob,
        `hucurve-take-${story.id}-${selectedTemplate}-4x5.gif`,
        result.mimeType
      );
      setFeedback("Saved 4:5 looping GIF!");
    } catch {
      setFeedback("Could not export GIF right now.");
    } finally {
      setVideoProgress(null);
    }
  };

  const handleSubmitImprovement = async () => {
    setSubmitting(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/takes", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Device-Id": getClientDeviceId(),
        },
        body: JSON.stringify({
          action: "improve",
          cardKey: story.id,
          kind: impKind,
          suggestion: impText,
          sourceUrl: impSource,
          contributorName: impAuthor || "Reader",
        }),
      });
      const data = (await res.json()) as { ok?: boolean; error?: string };
      if (!data.ok) {
        setFeedback(data.error || "Please check your suggestion.");
        return;
      }
      setFeedback("Submitted for Gaspard's review — approved improvements credit you.");
      setImpText("");
      setImpSource("");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/45 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Add your take"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-lg bg-[var(--hc-surface)] text-[var(--hc-text)] rounded-t-3xl sm:rounded-2xl border border-[var(--hc-rule)] shadow-2xl p-5 space-y-4 max-h-[92vh] overflow-y-auto">
        <div className="flex items-center justify-between gap-2">
          <div className="inline-flex p-0.5 rounded-lg bg-[var(--hc-subtle)] border border-[var(--hc-rule)]">
            <button
              type="button"
              onClick={() => setMode("take")}
              className={
                mode === "take"
                  ? "px-3 py-1 rounded-md text-xs font-semibold bg-[var(--hc-surface)] text-[var(--hc-text)] shadow-xs cursor-pointer"
                  : "px-3 py-1 rounded-md text-xs text-[var(--hc-text-secondary)] cursor-pointer"
              }
            >
              Add your take
            </button>
            <button
              type="button"
              onClick={() => setMode("improve")}
              className={
                mode === "improve"
                  ? "px-3 py-1 rounded-md text-xs font-semibold bg-[var(--hc-surface)] text-[var(--hc-text)] shadow-xs cursor-pointer"
                  : "px-3 py-1 rounded-md text-xs text-[var(--hc-text-secondary)] cursor-pointer"
              }
            >
              Suggest improvement
            </button>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="ui-btn w-9 h-9 rounded-xl text-[var(--hc-text-secondary)] hover:bg-[var(--hc-subtle)] flex items-center justify-center cursor-pointer"
            aria-label="Close"
          >
            ✕
          </button>
        </div>

        {/* Locked Fact Banner */}
        <div className="p-3 rounded-xl bg-[var(--hc-subtle)] border border-[var(--hc-rule)] space-y-1">
          <div className="flex items-center gap-1.5 text-[11px] font-semibold">
            {!hasPendingDataset ? (
              <span className="text-[#1F7A4D]">✓ Data-checked</span>
            ) : (
              <span className="text-amber-700">Unverified data</span>
            )}
            <span className="text-[var(--hc-text-secondary)]">· Locked fact</span>
          </div>
          <p className="text-xs text-[var(--hc-text)] leading-snug">{story.headline}</p>
        </div>

        {mode === "take" ? (
          publishedTake || initialSplitPair ? (
            <div className="space-y-3">
              {publishedTake?.status === "held" ? (
                <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-300 text-amber-900 text-xs space-y-1">
                  <div className="font-semibold">Sent for review</div>
                  <div>
                    Your take will appear on the page once reviewed. You can still save your card below.
                  </div>
                </div>
              ) : (
                <div className="text-xs font-semibold text-[#1F7A4D]">
                  {initialSplitPair && !publishedTake
                    ? "Two opposing takes on one curve (Hope vs. Worry)"
                    : initialShareTake
                      ? `Share take by ${publishedTake!.authorName}`
                      : "Your take is live! Share your signed take card:"}
                </div>
              )}
              {cardUrl && (
                <img
                  src={cardUrl}
                  alt={initialSplitPair ? "Two takes split card" : "Signed take card"}
                  className="max-h-[260px] mx-auto rounded-xl border border-[var(--hc-rule)]"
                />
              )}
              <div className="flex items-center justify-center gap-2">
                {(initialSplitPair && !publishedTake
                  ? (["portrait", "landscape"] as const)
                  : (["portrait", "story", "landscape"] as const)
                ).map((fmt) => (
                  <button
                    key={fmt}
                    type="button"
                    onClick={() => setCardFormat(fmt)}
                    className={
                      cardFormat === fmt
                        ? "px-2.5 py-1 rounded-lg text-xs font-semibold bg-[var(--hc-text)] text-[var(--hc-bg)] cursor-pointer"
                        : "px-2.5 py-1 rounded-lg text-xs border border-[var(--hc-rule)] text-[var(--hc-text-secondary)] cursor-pointer"
                    }
                  >
                    {fmt === "portrait" ? "4:5" : fmt === "story" ? "9:16" : "16:9"}
                  </button>
                ))}
              </div>
              <div className={publishedTake?.status === "held" ? "grid grid-cols-1 gap-2" : "grid grid-cols-2 gap-2"}>
                {publishedTake?.status !== "held" && (
                  <button
                    type="button"
                    onClick={() => {
                      const origin =
                        typeof window !== "undefined" && window.location.origin
                          ? window.location.origin
                          : "https://www.hucurve.com";
                      const shareUrl = publishedTake
                        ? buildTakeShareUrl(story, publishedTake.id, origin)
                        : `${origin}/s/${encodeURIComponent(story.presetId || story.id)}`;
                      const caption = publishedTake
                        ? `“${publishedTake.text}” — ${publishedTake.authorName}`
                        : `Two takes on ${story.label}: Hope vs. Worry`;
                      const textLine = `${caption}\n${shareUrl}`;
                      if (typeof navigator !== "undefined" && navigator.share) {
                        void navigator
                          .share({ title: story.label, text: caption, url: shareUrl })
                          .catch(() => {});
                      } else if (navigator.clipboard?.writeText) {
                        void navigator.clipboard.writeText(textLine);
                        setFeedback("Link copied!");
                      }
                    }}
                    className="ui-btn py-2.5 rounded-xl text-sm font-semibold border border-[var(--hc-text)] text-[var(--hc-text)] cursor-pointer"
                  >
                    Copy / Send link
                  </button>
                )}
                <button
                  type="button"
                  disabled={!cardBlob}
                  onClick={() => {
                    if (cardBlob) {
                      const prefix = initialSplitPair && !publishedTake ? "hucurve-two-takes" : "hucurve-take";
                      triggerDownload(cardBlob, `${prefix}-${story.id}-${cardFormat}.png`, "image/png");
                    }
                  }}
                  className="ui-btn py-2.5 rounded-xl text-sm font-semibold bg-[var(--hc-accent)] text-white cursor-pointer"
                >
                  {initialSplitPair && !publishedTake ? "Save split card" : "Save card"}
                </button>
              </div>
              {publishedTake && publishedTake.status === "published" && (
                <div className="space-y-2.5 pt-1 border-t border-[var(--hc-rule)]">
                  {!animateOpen ? (
                    <button
                      type="button"
                      onClick={() => void handleOpenMakeItMove()}
                      className="ui-btn w-full py-2.5 rounded-xl text-sm font-semibold border border-[var(--hc-accent)] bg-[var(--hc-accent)]/8 text-[var(--hc-accent)] hover:bg-[var(--hc-accent)]/15 cursor-pointer"
                    >
                      Make it move →
                    </button>
                  ) : (
                    <div className="space-y-2.5 p-3 rounded-2xl bg-[var(--hc-subtle)] border border-[var(--hc-rule)]">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-[var(--hc-text)]">
                          Animated take preview (6–8s)
                        </span>
                        {storyboardLoading && (
                          <span className="text-[11px] text-[var(--hc-text-secondary)]">
                            Picking best motion…
                          </span>
                        )}
                      </div>

                      <div className="rounded-xl overflow-hidden border border-[var(--hc-rule)] bg-white flex justify-center">
                        <canvas
                          ref={previewCanvasRef}
                          width={1080}
                          height={1350}
                          className="max-h-[260px] w-auto object-contain"
                        />
                      </div>

                      {/* Template switcher */}
                      <div className="flex flex-wrap gap-1.5">
                        {(Object.keys(ANIMATION_TEMPLATE_LABELS) as AnimationTemplateId[]).map((tpl) => (
                          <button
                            key={tpl}
                            type="button"
                            onClick={() => setSelectedTemplate(tpl)}
                            className={`px-2.5 py-1 rounded-full text-[11px] font-medium border cursor-pointer ${
                              selectedTemplate === tpl
                                ? "bg-[var(--hc-text)] text-[var(--hc-bg)] border-[var(--hc-text)]"
                                : "bg-[var(--hc-surface)] text-[var(--hc-text-secondary)] border-[var(--hc-rule)] hover:text-[var(--hc-text)]"
                            }`}
                          >
                            {ANIMATION_TEMPLATE_LABELS[tpl]}
                          </button>
                        ))}
                      </div>

                      {/* Highlight year picker */}
                      {highlightYearChoices.length > 0 && (
                        <div className="flex items-center flex-wrap gap-1.5">
                          <span className="text-[11px] text-[var(--hc-text-secondary)]">
                            Highlight year:
                          </span>
                          {highlightYearChoices.map((yr) => (
                            <button
                              key={yr}
                              type="button"
                              onClick={() => setSelectedHighlightYear(yr)}
                              className={`px-2 py-0.5 rounded-full text-[11px] font-mono-num border cursor-pointer ${
                                selectedHighlightYear === yr
                                  ? "border-[var(--hc-accent)] bg-[var(--hc-accent)]/10 text-[var(--hc-accent)] font-semibold"
                                  : "border-[var(--hc-rule)] bg-[var(--hc-surface)] text-[var(--hc-text-secondary)]"
                              }`}
                            >
                              {yr}
                            </button>
                          ))}
                        </div>
                      )}

                      {/* Optional data caption (user can delete it) */}
                      {storyboardCaption && (
                        <div className="flex items-center justify-between gap-2 px-2.5 py-1 rounded-lg bg-[var(--hc-surface)] border border-[var(--hc-rule)] text-[11px]">
                          <span className="text-[var(--hc-text-secondary)] truncate">
                            Data caption: <strong className="text-[var(--hc-text)]">{storyboardCaption}</strong>
                          </span>
                          <button
                            type="button"
                            onClick={() => setStoryboardCaption(null)}
                            className="text-[var(--hc-text-secondary)] hover:text-[var(--hc-text)] cursor-pointer"
                            aria-label="Remove caption"
                          >
                            ×
                          </button>
                        </div>
                      )}

                      {videoSupported ? (
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                          <button
                            type="button"
                            disabled={videoProgress !== null}
                            onClick={() => void handleExportTakeVideo("portrait")}
                            className="ui-btn py-2 rounded-xl text-xs font-semibold border border-[var(--hc-rule)] bg-[var(--hc-surface)] text-[var(--hc-text)] hover:border-[var(--hc-accent)] hover:text-[var(--hc-accent)] disabled:opacity-50 cursor-pointer"
                          >
                            {videoProgress !== null
                              ? `${Math.round(videoProgress * 100)}%…`
                              : "▶ 4:5 MP4"}
                          </button>
                          <button
                            type="button"
                            disabled={videoProgress !== null}
                            onClick={() => void handleExportTakeVideo("story")}
                            className="ui-btn py-2 rounded-xl text-xs font-semibold border border-[var(--hc-rule)] bg-[var(--hc-surface)] text-[var(--hc-text)] hover:border-[var(--hc-accent)] hover:text-[var(--hc-accent)] disabled:opacity-50 cursor-pointer"
                          >
                            ▶ 9:16 MP4
                          </button>
                          <button
                            type="button"
                            disabled={videoProgress !== null}
                            onClick={() => void handleExportTakeVideo("landscape")}
                            className="ui-btn py-2 rounded-xl text-xs font-semibold border border-[var(--hc-rule)] bg-[var(--hc-surface)] text-[var(--hc-text)] hover:border-[var(--hc-accent)] hover:text-[var(--hc-accent)] disabled:opacity-50 cursor-pointer"
                          >
                            ▶ 16:9 MP4
                          </button>
                          <button
                            type="button"
                            disabled={videoProgress !== null}
                            onClick={() => void handleExportTakeGif()}
                            className="ui-btn py-2 rounded-xl text-xs font-semibold border border-[var(--hc-rule)] bg-[var(--hc-surface)] text-[var(--hc-text)] hover:border-[var(--hc-accent)] hover:text-[var(--hc-accent)] disabled:opacity-50 cursor-pointer"
                          >
                            4:5 GIF
                          </button>
                        </div>
                      ) : (
                        <div className="space-y-1.5 text-center">
                          <button
                            type="button"
                            disabled={videoProgress !== null}
                            onClick={() => void handleExportTakeGif()}
                            className="ui-btn w-full py-2 rounded-xl text-xs font-semibold border border-[var(--hc-rule)] bg-[var(--hc-surface)] text-[var(--hc-text)] hover:border-[var(--hc-accent)] hover:text-[var(--hc-accent)] disabled:opacity-50 cursor-pointer"
                          >
                            {videoProgress !== null
                              ? `Encoding GIF ${Math.round(videoProgress * 100)}%…`
                              : "Save 4:5 looping GIF"}
                          </button>
                          <div className="text-[11px] text-[var(--hc-text-secondary)]">
                            {UNSUPPORTED_VIDEO_MESSAGE}
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
              {feedback && (
                <div className="text-center text-xs font-medium text-[#1F7A4D]">
                  {feedback}
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-3">
              {/* 3 AI Coach Starting Angles */}
              {angles.length > 0 && (
                <div className="space-y-1.5">
                  <div className="text-[11px] font-medium text-[var(--hc-text-secondary)]">
                    Need a starting angle? Tap to try:
                  </div>
                  <div className="grid grid-cols-3 gap-1.5">
                    {angles.map((a) => (
                      <button
                        key={a.stance}
                        type="button"
                        onClick={() => {
                          setText(a.suggestion);
                          setStance(a.stance);
                        }}
                        className={`ui-btn px-2.5 py-1.5 rounded-lg border text-xs font-medium cursor-pointer ${
                          stance === a.stance
                            ? "border-[var(--hc-accent)] bg-[var(--hc-accent)]/10 text-[var(--hc-accent)] font-semibold"
                            : "border-[var(--hc-rule)] hover:border-[var(--hc-accent)] text-[var(--hc-text)]"
                        }`}
                      >
                        {a.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-medium text-[var(--hc-text)]">
                    Your take (max 280 chars)
                  </label>
                  <span
                    className={`text-[11px] font-mono-num ${
                      text.length > 280 ? "text-rose-600 font-semibold" : "text-[var(--hc-text-secondary)]"
                    }`}
                  >
                    {text.length}/280
                  </span>
                </div>
                <textarea
                  value={text}
                  onChange={(e) => {
                    setText(e.target.value);
                    setCoachCheckedOk(false);
                    setCoachError(null);
                  }}
                  maxLength={280}
                  rows={3}
                  placeholder="What does this curve make you think?"
                  className="w-full px-3 py-2 rounded-xl border border-[var(--hc-rule)] bg-[var(--hc-surface)] text-sm text-[var(--hc-text)] focus:outline-none focus:border-[var(--hc-accent)] resize-none"
                />
              </div>

              {draftPreviewUrl && (
                <div className="rounded-xl border border-[var(--hc-rule)] bg-[var(--hc-subtle)] p-2 flex justify-center">
                  <img
                    src={draftPreviewUrl}
                    alt="Live take card preview"
                    className="max-h-[190px] w-auto rounded-lg border border-[var(--hc-rule)]"
                  />
                </div>
              )}

              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  value={authorName}
                  onChange={(e) => setAuthorName(e.target.value)}
                  maxLength={50}
                  placeholder="Your name (required)"
                  className="px-3 py-2 rounded-xl border border-[var(--hc-rule)] bg-[var(--hc-surface)] text-xs text-[var(--hc-text)] focus:outline-none focus:border-[var(--hc-accent)]"
                />
                <input
                  type="text"
                  value={authorHandle}
                  onChange={(e) => setAuthorHandle(e.target.value)}
                  maxLength={32}
                  placeholder="@handle (optional)"
                  className="px-3 py-2 rounded-xl border border-[var(--hc-rule)] bg-[var(--hc-surface)] text-xs text-[var(--hc-text)] focus:outline-none focus:border-[var(--hc-accent)]"
                />
              </div>

              {coachError && (
                <div
                  role="alert"
                  className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs"
                >
                  {coachError}
                </div>
              )}

              {coachCheckedOk && coachWarnings.length === 0 && !coachError && (
                <div
                  role="status"
                  className="p-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-[#1F7A4D] text-xs font-medium"
                >
                  Looks right ✓
                </div>
              )}

              {coachWarnings.length > 0 && (
                <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-300 text-amber-900 text-xs space-y-1.5">
                  {coachWarnings.map((w, i) => (
                    <div key={i}>{w}</div>
                  ))}
                  {suggestedFix && (
                    <button
                      type="button"
                      onClick={() => {
                        setText((prev) => applyCoachMultiplierFix(prev, suggestedFix));
                        setSuggestedFix(null);
                        setCoachWarnings([]);
                        setCoachCheckedOk(true);
                      }}
                      className="inline-flex items-center px-2.5 py-1 rounded-full bg-amber-900 text-white text-[11px] font-semibold hover:opacity-90 cursor-pointer"
                    >
                      {suggestedFix.label}
                    </button>
                  )}
                </div>
              )}

              {sharpened && (
                <div className="p-2.5 rounded-xl bg-[var(--hc-subtle)] border border-[var(--hc-rule)] text-xs space-y-1.5">
                  <div className="text-[11px] text-[var(--hc-text-secondary)]">Sharper option:</div>
                  <div className="font-editorial italic text-sm text-[var(--hc-text)]">
                    &ldquo;{sharpened}&rdquo;
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setText(sharpened);
                      setSharpened(null);
                    }}
                    className="text-xs font-semibold text-[var(--hc-accent)] hover:underline cursor-pointer"
                  >
                    Use this wording
                  </button>
                </div>
              )}

              {feedback && (
                <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs">
                  {feedback}
                </div>
              )}

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={coachChecking || text.trim().length < 8}
                  onClick={() => void handleCoachCheck()}
                  className="ui-btn px-3.5 py-2.5 rounded-xl border border-[var(--hc-rule)] text-xs font-semibold text-[var(--hc-text)] disabled:opacity-40 cursor-pointer"
                >
                  {coachChecking ? "Checking…" : "Check & sharpen"}
                </button>
                <button
                  type="button"
                  disabled={submitting || text.trim().length < 8 || text.trim().length > 280 || !authorName.trim()}
                  onClick={() => void handlePublishTake()}
                  className="ui-btn flex-1 py-2.5 rounded-xl text-sm font-semibold bg-[var(--hc-accent)] text-white disabled:opacity-40 cursor-pointer"
                >
                  {submitting ? "Checking…" : "Publish take"}
                </button>
              </div>

              <div className="text-[11px] text-[var(--hc-text-secondary)] flex items-center justify-between pt-1">
                <span>Takes are their authors&apos; own. No account or email required.</span>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenTerms();
                  }}
                  className="underline hover:text-[var(--hc-text)] cursor-pointer shrink-0 ml-2"
                >
                  Terms &amp; Privacy
                </button>
              </div>
            </div>
          )
        ) : (
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-1.5">
              {(
                [
                  { id: "hook", label: "Better hook" },
                  { id: "data_correction", label: "Data correction" },
                  { id: "pairing", label: "Better pairing" },
                  { id: "title_callout", label: "Title / callout" },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setImpKind(opt.id)}
                  className={
                    impKind === opt.id
                      ? "px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-[var(--hc-text)] text-[var(--hc-bg)] cursor-pointer"
                      : "px-2.5 py-1.5 rounded-lg text-xs border border-[var(--hc-rule)] text-[var(--hc-text-secondary)] cursor-pointer"
                  }
                >
                  {opt.label}
                </button>
              ))}
            </div>
            <textarea
              value={impText}
              onChange={(e) => setImpText(e.target.value)}
              rows={3}
              placeholder="Describe the improvement…"
              className="w-full px-3 py-2 rounded-xl border border-[var(--hc-rule)] bg-[var(--hc-surface)] text-xs text-[var(--hc-text)]"
            />
            {impKind === "data_correction" && (
              <input
                type="url"
                value={impSource}
                onChange={(e) => setImpSource(e.target.value)}
                placeholder="Authoritative source URL (https://… required)"
                className="w-full px-3 py-2 rounded-xl border border-[var(--hc-rule)] bg-[var(--hc-surface)] text-xs text-[var(--hc-text)]"
              />
            )}
            <input
              type="text"
              value={impAuthor}
              onChange={(e) => setImpAuthor(e.target.value)}
              placeholder="Your name (for 'Improved by' credit)"
              className="w-full px-3 py-2 rounded-xl border border-[var(--hc-rule)] bg-[var(--hc-surface)] text-xs text-[var(--hc-text)]"
            />
            {feedback && (
              <div className="p-2.5 rounded-xl bg-[var(--hc-subtle)] border border-[var(--hc-rule)] text-xs text-[var(--hc-text)]">
                {feedback}
              </div>
            )}
            <button
              type="button"
              disabled={submitting || impText.trim().length < 10}
              onClick={() => void handleSubmitImprovement()}
              className="ui-btn w-full py-2.5 rounded-xl text-sm font-semibold bg-[var(--hc-accent)] text-white disabled:opacity-40 cursor-pointer"
            >
              Submit for review
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
