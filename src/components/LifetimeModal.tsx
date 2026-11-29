import { useEffect, useMemo, useState } from "react";
import type { ShareFormat, Story, Trend } from "../types/trend";
import { trackEvent } from "../utils/analytics";
import { recordComboClientEvent } from "../utils/comboTracker";
import { triggerDownload } from "../utils/exporters";
import { formatValueHuman } from "../utils/formatters";
import { computeLifetimeSummary } from "../utils/lifetimeStats";
import { buildNativeImageSharePayload, classifyShareError } from "../utils/shareFlow";
import { renderStoryCardBlob } from "../utils/storyCardRenderer";
import {
  isRevealVideoSupported,
  recordTemplateGif,
  recordTemplateVideo,
  UNSUPPORTED_VIDEO_MESSAGE,
} from "../utils/videoExporter";

interface LifetimeModalProps {
  open: boolean;
  onClose: () => void;
  story: Story;
  activeTrends: Trend[];
  allTrends: Trend[];
  birthYear: number | null;
  onApplyBirthYear: (year: number | null) => void;
}

const QUICK_YEARS = [1965, 1975, 1985, 1990, 1995, 2000, 2005];

export function LifetimeModal({
  open,
  onClose,
  story,
  activeTrends,
  allTrends,
  birthYear,
  onApplyBirthYear,
}: LifetimeModalProps) {
  const currentYear = new Date().getFullYear();
  const [inputYear, setInputYear] = useState<string>(() =>
    String(birthYear ?? 1990)
  );
  const [format, setFormat] = useState<ShareFormat>("portrait");
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [cardBlob, setCardBlob] = useState<Blob | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [animProgress, setAnimProgress] = useState<number | null>(null);
  const videoSupported = useMemo(() => isRevealVideoSupported(), []);

  const parsedYear = useMemo(() => {
    const n = Number(inputYear);
    if (!Number.isFinite(n)) return 1990;
    return Math.max(1900, Math.min(currentYear - 1, Math.round(n)));
  }, [inputYear, currentYear]);

  const summary = useMemo(
    () => computeLifetimeSummary(activeTrends, parsedYear, currentYear),
    [activeTrends, parsedYear, currentYear]
  );

  const lifetimeStory: Story = useMemo(
    () => ({
      ...story,
      id: `${story.id}-born-${parsedYear}`,
      presetId: undefined,
      hook: summary.hook,
      headline: summary.headline,
    }),
    [story, parsedYear, summary]
  );

  useEffect(() => {
    if (!open) return;
    trackEvent("lifetime_calculated", {
      birthYear: parsedYear,
      storyId: story.id,
      sharePct: summary.primary?.linearGrowthSharePct ?? 0,
    });
  }, [open, parsedYear, story.id, summary.primary?.linearGrowthSharePct]);

  useEffect(() => {
    if (!open || activeTrends.length === 0) return;
    let cancelled = false;
    let objUrl: string | null = null;
    renderStoryCardBlob({
      story: lifetimeStory,
      trends: allTrends,
      format,
      platform: "x",
      lifetimeBirthYear: parsedYear,
    })
      .then((blob) => {
        if (cancelled) return;
        objUrl = URL.createObjectURL(blob);
        setCardBlob(blob);
        setPreviewUrl(objUrl);
      })
      .catch(() => {
        // Ignore transient render error
      });

    return () => {
      cancelled = true;
      if (objUrl) URL.revokeObjectURL(objUrl);
    };
  }, [open, activeTrends.length, allTrends, lifetimeStory, format, parsedYear]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const filename = `hucurve-lifetime-${parsedYear}-${format}.png`;

  const handleShareCard = () => {
    if (!cardBlob) return;
    trackEvent("lifetime_shared", { birthYear: parsedYear, format, storyId: story.id });
    recordComboClientEvent({
      trendIds: story.trendIds,
      timeWindow: story.timeWindow,
      yMode: story.yMode,
      event: "share",
      storyId: story.id,
    });

    const file = new File([cardBlob], filename, { type: "image/png" });
    const nav = navigator as Navigator & {
      canShare?: (data: ShareData) => boolean;
    };
    if (
      typeof nav.share === "function" &&
      typeof nav.canShare === "function" &&
      nav.canShare({ files: [file] })
    ) {
      nav
        .share(buildNativeImageSharePayload(lifetimeStory, file))
        .then(() => setStatus("Lifetime card shared."))
        .catch((err: unknown) => {
          if (classifyShareError(err) === "abort") return;
          triggerDownload(cardBlob, filename, "image/png");
          setStatus(`Saved ${filename}`);
        });
      return;
    }

    triggerDownload(cardBlob, filename, "image/png");
    setStatus(`Saved ${filename} — ready to share!`);
  };

  const handleShareAnimatedLifetime = async (kind: "mp4" | "gif") => {
    if (animProgress !== null) return;
    setAnimProgress(0.03);
    try {
      const videoFormat = format === "story" ? "story" : "portrait";
      if (kind === "gif") {
        const res = await recordTemplateGif({
          template: "you_vs_history",
          story: lifetimeStory,
          trends: allTrends,
          platform: "x",
          lifetimeBirthYear: parsedYear,
          highlightYear: parsedYear,
          onProgress: (f) => setAnimProgress(f),
        });
        triggerDownload(
          res.blob,
          `hucurve-lifetime-${parsedYear}-4x5.gif`,
          res.mimeType
        );
        setStatus("Saved animated Lifetime GIF!");
      } else {
        const res = await recordTemplateVideo({
          template: "you_vs_history",
          story: lifetimeStory,
          trends: allTrends,
          format: videoFormat,
          platform: videoFormat === "story" ? "instagram" : "linkedin",
          lifetimeBirthYear: parsedYear,
          highlightYear: parsedYear,
          onProgress: (f) => setAnimProgress(f),
        });
        triggerDownload(
          res.blob,
          `hucurve-lifetime-${parsedYear}-${videoFormat === "story" ? "9x16" : "4x5"}.mp4`,
          res.mimeType
        );
        setStatus("Saved animated Lifetime MP4!");
      }
      trackEvent("lifetime_shared", {
        birthYear: parsedYear,
        format: kind,
        storyId: story.id,
      });
    } catch {
      setStatus(UNSUPPORTED_VIDEO_MESSAGE);
    } finally {
      setAnimProgress(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/45 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-label="Your lifetime on the curve"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-4xl bg-[var(--hc-surface)] text-[var(--hc-text)] rounded-2xl border border-[var(--hc-rule)] shadow-2xl overflow-hidden flex flex-col max-h-[92vh]">
        <div className="px-4 sm:px-5 py-3.5 border-b border-[var(--hc-rule)] flex items-center justify-between bg-[var(--hc-subtle)]">
          <div>
            <h3 className="text-base font-bold text-[var(--hc-text)]">
              Your Lifetime on the Curve
            </h3>
            <p className="text-xs text-[var(--hc-text-secondary)]">
              Enter your birth year to see how much of human history happened while you were alive.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="ui-btn px-2.5 py-1 rounded-lg text-xs font-medium text-[var(--hc-text-secondary)] hover:text-[var(--hc-text)] hover:bg-[var(--hc-surface)] cursor-pointer"
          >
            Close
          </button>
        </div>

        <div className="p-4 sm:p-5 overflow-y-auto custom-scroll grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Left: Birth Year Controls & Exact Breakdown */}
          <div className="lg:col-span-5 space-y-4">
            <div className="p-3.5 rounded-xl bg-[var(--hc-subtle)] border border-[var(--hc-rule)] space-y-2.5">
              <label
                htmlFor="lifetime-birth-year"
                className="block text-[11px] font-semibold uppercase tracking-wider text-[var(--hc-text-secondary)]"
              >
                Birth Year (1900–{currentYear - 1})
              </label>
              <div className="flex items-center gap-2">
                <input
                  id="lifetime-birth-year"
                  type="number"
                  min={1900}
                  max={currentYear - 1}
                  value={inputYear}
                  onChange={(e) => setInputYear(e.target.value)}
                  className="w-28 rounded-xl border border-[var(--hc-rule)] bg-[var(--hc-surface)] px-3 py-2 text-base font-mono-num font-bold text-[var(--hc-accent)] focus:border-[var(--hc-accent)] outline-none"
                />
                <button
                  type="button"
                  onClick={() => {
                    onApplyBirthYear(parsedYear);
                    onClose();
                  }}
                  className="ui-btn flex-1 px-3 py-2 rounded-xl text-xs font-semibold bg-[var(--hc-surface)] border border-[var(--hc-text)] text-[var(--hc-text)] hover:bg-[var(--hc-subtle)] cursor-pointer"
                >
                  Shade on live chart
                </button>
                {birthYear !== null && (
                  <button
                    type="button"
                    onClick={() => onApplyBirthYear(null)}
                    className="ui-btn px-2.5 py-2 rounded-xl text-xs text-[var(--hc-text-secondary)] hover:text-[var(--hc-text)] bg-[var(--hc-surface)] border border-[var(--hc-rule)] cursor-pointer"
                  >
                    Clear
                  </button>
                )}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {QUICK_YEARS.map((yr) => (
                  <button
                    key={yr}
                    type="button"
                    onClick={() => setInputYear(String(yr))}
                    className={
                      parsedYear === yr
                        ? "px-2.5 py-0.5 rounded-full text-[11px] font-mono-num font-semibold bg-[var(--hc-text)] text-[var(--hc-bg)] cursor-pointer"
                        : "px-2.5 py-0.5 rounded-full text-[11px] font-mono-num bg-[var(--hc-surface)] border border-[var(--hc-rule)] text-[var(--hc-text-secondary)] hover:text-[var(--hc-text)] cursor-pointer"
                    }
                  >
                    {yr}
                  </button>
                ))}
              </div>
            </div>

            {/* Per-Curve Calculated Stats */}
            <div className="space-y-2">
              {summary.breakdowns.map((b) => (
                <div
                  key={b.trendId}
                  className="p-3 rounded-xl bg-[var(--hc-subtle)] border border-[var(--hc-rule)] space-y-1"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--hc-text)]">
                      <span
                        className="w-2 h-2 rounded-full"
                        style={{ backgroundColor: b.color }}
                      />
                      {b.trendName}
                    </span>
                    <span className="text-sm font-mono-num font-bold text-[var(--hc-accent)]">
                      {b.linearGrowthSharePct}% in your lifetime
                    </span>
                  </div>
                  <div className="text-[11px] text-[var(--hc-text-secondary)] font-mono-num">
                    {parsedYear}: {formatValueHuman(b.valueAtBirth, b.shortUnit)} → Today:{" "}
                    {formatValueHuman(b.currentValue, b.shortUnit)}
                  </div>
                </div>
              ))}
            </div>

            {status && (
              <div
                role="status"
                className="px-3 py-2 rounded-xl bg-[#1F7A4D]/10 border border-[#1F7A4D]/30 text-[#1F7A4D] text-xs font-medium"
              >
                {status}
              </div>
            )}
          </div>

          {/* Right: Shareable 4:5 / 9:16 Personal Lifetime Card */}
          <div className="lg:col-span-7 space-y-3">
            <div className="flex items-center justify-between">
              <div className="inline-flex p-0.5 rounded-lg bg-[var(--hc-subtle)] border border-[var(--hc-rule)] gap-0.5">
                {(["portrait", "story"] as const).map((fmt) => (
                  <button
                    key={fmt}
                    type="button"
                    onClick={() => setFormat(fmt)}
                    className={
                      format === fmt
                        ? "px-2.5 py-1 rounded-md text-xs font-semibold bg-[var(--hc-text)] text-[var(--hc-bg)] cursor-pointer"
                        : "px-2.5 py-1 rounded-md text-xs font-medium text-[var(--hc-text-secondary)] hover:text-[var(--hc-text)] cursor-pointer"
                    }
                  >
                    {fmt === "portrait" ? "4:5 Feed" : "9:16 Story"}
                  </button>
                ))}
              </div>
              <div className="flex items-center gap-1.5">
                {videoSupported && (
                  <button
                    type="button"
                    disabled={animProgress !== null}
                    onClick={() => void handleShareAnimatedLifetime("mp4")}
                    className="ui-btn px-3 py-1.5 rounded-xl text-xs font-semibold bg-[var(--hc-accent)] text-white hover:opacity-95 disabled:opacity-40 cursor-pointer"
                  >
                    {animProgress !== null
                      ? `${Math.round(animProgress * 100)}%…`
                      : "▶ Animated MP4"}
                  </button>
                )}
                <button
                  type="button"
                  disabled={animProgress !== null}
                  onClick={() => void handleShareAnimatedLifetime("gif")}
                  className="ui-btn px-2.5 py-1.5 rounded-xl text-xs font-semibold border border-[var(--hc-accent)] text-[var(--hc-accent)] hover:bg-[var(--hc-accent)]/10 disabled:opacity-40 cursor-pointer"
                >
                  GIF
                </button>
                <button
                  type="button"
                  disabled={!cardBlob}
                  onClick={handleShareCard}
                  className="ui-btn px-3 py-1.5 rounded-xl text-xs font-medium border border-[var(--hc-rule)] text-[var(--hc-text)] hover:border-[var(--hc-text)] disabled:opacity-40 cursor-pointer"
                >
                  PNG
                </button>
              </div>
            </div>

            <div className="rounded-2xl border border-[var(--hc-rule)] bg-[var(--hc-subtle)] p-3 flex items-center justify-center min-h-[300px]">
              {previewUrl ? (
                <img
                  src={previewUrl}
                  alt={lifetimeStory.hook}
                  className="max-h-[420px] w-auto object-contain rounded-xl border border-[var(--hc-rule)] shadow-xs"
                />
              ) : (
                <span className="text-xs text-[var(--hc-text-secondary)]">
                  Rendering your lifetime card…
                </span>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
