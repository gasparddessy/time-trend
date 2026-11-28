import { useEffect, useMemo, useRef, useState } from "react";
import { getStoryPresetById, STORY_PRESETS, type StoryPreset } from "../data/stories";
import type { Trend } from "../types/trend";
import { trackEvent } from "../utils/analytics";
import { triggerDownload } from "../utils/exporters";
import { formatValueHuman } from "../utils/formatters";
import { interpolateTrendValueAtYbp } from "../utils/lifetimeStats";
import { isRevealVideoSupported } from "../utils/videoExporter";

interface ScrollHistoryPageProps {
  trends: Trend[];
  initialStorySlug?: string | null;
  onOpenFairLogScale: (preset: StoryPreset) => void;
}

const TOTAL_YEARS = 10_000; // 10 screen-widths at 1 screen-width per 1,000 years (smooth on mid-range Android)
const YEARS_PER_SCREEN = 1000;

const SIGNPOSTS: ReadonlyArray<{ ybp: number; label: string; era: string }> = [
  { ybp: 10_000, label: "8000 BCE", era: "End of Ice Age · Early Farming" },
  { ybp: 8_000, label: "6000 BCE", era: "First Pottery & Villages" },
  { ybp: 6_000, label: "4000 BCE", era: "Wheel & Plow" },
  { ybp: 4_500, label: "2500 BCE", era: "Great Pyramid of Giza" },
  { ybp: 3_000, label: "1000 BCE", era: "Iron Age Empires" },
  { ybp: 2_026, label: "1 CE", era: "Roman & Han Empires" },
  { ybp: 1_026, label: "1000 CE", era: "Medieval World" },
  { ybp: 571, label: "1455", era: "Gutenberg Printing Press" },
  { ybp: 226, label: "1800", era: "Industrial Revolution" },
  { ybp: 81, label: "1945", era: "The Wall Begins" },
  { ybp: 1, label: "Present", era: "Today" },
];

export function ScrollHistoryPage({
  trends,
  initialStorySlug,
  onOpenFairLogScale,
}: ScrollHistoryPageProps) {
  const initialPreset =
    getStoryPresetById(initialStorySlug) ??
    getStoryPresetById("weapons") ??
    STORY_PRESETS[0];

  const [preset, setPreset] = useState<StoryPreset>(initialPreset);
  const [scrollFrac, setScrollFrac] = useState(0);
  const [autoPlaying, setAutoPlaying] = useState(false);
  const [autoPlayYbp, setAutoPlayYbp] = useState<number | null>(null);
  const [recording, setRecording] = useState<number | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const completedRef = useRef(false);

  // Scroll 2.0: 2M-year accelerating fast-forward auto-play through history to the vertical wall
  useEffect(() => {
    if (!autoPlaying) return;
    let rafId = 0;
    const durationMs = 7500;
    const startMs = performance.now();

    const step = (now: number) => {
      const t = Math.min(1, (now - startMs) / durationMs);
      // Accelerating sweep from 2,000,000 ya -> 1 ya
      const logYbp = Math.log10(2_000_000) * (1 - Math.pow(t, 1.35));
      const curYbp = Math.max(1, Math.round(Math.pow(10, logYbp)));
      setAutoPlayYbp(curYbp);

      // Sync the horizontal linear wall viewport in the final 45% of the fast-forward
      const wallFrac = t < 0.55 ? 0 : Math.min(1, (t - 0.55) / 0.45);
      setScrollFrac(wallFrac);
      if (scrollRef.current) {
        const maxScroll =
          scrollRef.current.scrollWidth - scrollRef.current.clientWidth;
        scrollRef.current.scrollLeft = wallFrac * maxScroll;
      }

      if (t < 1) {
        rafId = requestAnimationFrame(step);
      } else {
        setAutoPlaying(false);
        setAutoPlayYbp(1);
      }
    };

    rafId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(rafId);
  }, [autoPlaying]);

  const primaryTrend = useMemo(
    () => trends.find((t) => t.id === preset.trendIds[0]) ?? trends[0],
    [trends, preset.trendIds]
  );

  const videoSupported = useMemo(() => isRevealVideoSupported(), []);

  useEffect(() => {
    trackEvent("scroll_history_opened", { storyId: preset.id });
  }, [preset.id]);

  // Draw the current viewport slice of the 10,000-year linear chart onto a single GPU-friendly canvas
  const drawViewport = (frac: number) => {
    const canvas = canvasRef.current;
    if (!canvas || !primaryTrend) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const cssW = canvas.clientWidth || window.innerWidth;
    const cssH = canvas.clientHeight || 360;
    if (canvas.width !== Math.round(cssW * dpr) || canvas.height !== Math.round(cssH * dpr)) {
      canvas.width = Math.round(cssW * dpr);
      canvas.height = Math.round(cssH * dpr);
    }

    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.save();
    ctx.scale(dpr, dpr);

    // Calm editorial light canvas background
    ctx.fillStyle = "#FFFFFF";
    ctx.fillRect(0, 0, cssW, cssH);

    const padTop = 44;
    const padBottom = 56;
    const plotH = Math.max(120, cssH - padTop - padBottom);
    const plotBottom = padTop + plotH;

    // Visible time range: 1 screen width = 1,000 years
    const maxStartOffset = TOTAL_YEARS - YEARS_PER_SCREEN;
    const viewLeftYbp = TOTAL_YEARS - frac * maxStartOffset;
    const viewRightYbp = Math.max(1, viewLeftYbp - YEARS_PER_SCREEN);

    const ybpToX = (ybp: number) =>
      ((viewLeftYbp - ybp) / (viewLeftYbp - viewRightYbp)) * cssW;

    const maxVal = Math.max(...primaryTrend.points.map((pt) => pt.value));
    const minVal = Math.min(...primaryTrend.points.map((pt) => pt.value));
    const valSpan = Math.max(1e-12, maxVal - minVal);
    const valToY = (v: number) =>
      plotBottom - ((v - minVal) / valSpan) * (plotH - 12);

    // Baseline grid
    ctx.strokeStyle = "#E6E8EB";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, plotBottom);
    ctx.lineTo(cssW, plotBottom);
    ctx.moveTo(0, padTop);
    ctx.lineTo(cssW, padTop);
    ctx.stroke();

    // Era signposts gliding past (de-collided & edge-clamped so mobile labels never overlap or clip)
    const isNarrow = cssW < 520;
    let lastLabelRight = -Infinity;
    for (const sp of SIGNPOSTS) {
      if (sp.ybp > viewLeftYbp + 200 || sp.ybp < viewRightYbp - 200) continue;
      const sx = ybpToX(sp.ybp);
      ctx.strokeStyle = sp.ybp <= 100 ? "rgba(194, 65, 12, 0.55)" : "rgba(163, 168, 175, 0.45)";
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(sx, padTop);
      ctx.lineTo(sx, plotBottom);
      ctx.stroke();
      ctx.setLineDash([]);

      const eraShort =
        isNarrow && sp.era.length > 18 ? `${sp.era.slice(0, 16)}…` : sp.era;
      ctx.font = `600 ${isNarrow ? 11 : 12}px 'JetBrains Mono', monospace`;
      const labelW = ctx.measureText(sp.label).width;
      ctx.font = `500 ${isNarrow ? 10 : 11}px Inter, sans-serif`;
      const eraW = ctx.measureText(eraShort).width;
      const blockW = Math.max(labelW, eraW);

      let align: CanvasTextAlign = "center";
      let textX = sx;
      let leftEdge = sx - blockW / 2;
      let rightEdge = sx + blockW / 2;

      if (rightEdge > cssW - 10) {
        align = "right";
        textX = Math.min(sx, cssW - 10);
        leftEdge = textX - blockW;
        rightEdge = textX;
      } else if (leftEdge < 10) {
        align = "left";
        textX = Math.max(sx, 10);
        leftEdge = textX;
        rightEdge = textX + blockW;
      }

      if (leftEdge < lastLabelRight + 10 && sp.ybp > 1) {
        continue;
      }
      lastLabelRight = rightEdge;

      ctx.fillStyle = sp.ybp <= 100 ? "#C2410C" : "#14161A";
      ctx.font = `600 ${isNarrow ? 11 : 12}px 'JetBrains Mono', monospace`;
      ctx.textAlign = align;
      ctx.fillText(sp.label, textX, plotBottom + 20);

      ctx.fillStyle = "#5B616B";
      ctx.font = `500 ${isNarrow ? 10 : 11}px Inter, sans-serif`;
      ctx.fillText(eraShort, textX, plotBottom + 38);
    }

    // Draw true LINEAR curve across visible 1,000-year viewport (burnt vermilion #C2410C)
    ctx.strokeStyle = "#C2410C";
    ctx.lineWidth = 3.5;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.beginPath();
    const steps = 160;
    for (let i = 0; i <= steps; i++) {
      const ybp = viewLeftYbp - (i / steps) * (viewLeftYbp - viewRightYbp);
      const val = interpolateTrendValueAtYbp(primaryTrend, ybp);
      const x = (i / steps) * cssW;
      const y = valToY(val);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();

    // Top-left live odometer (compact on phones so it never collides with the value badge)
    const centerYbp = (viewLeftYbp + viewRightYbp) / 2;
    const centerYear = Math.round(new Date().getFullYear() - centerYbp);
    const yearLabel =
      centerYear <= 0 ? `${Math.abs(centerYear) + 1} BCE` : `${centerYear} CE`;
    const curVal = interpolateTrendValueAtYbp(primaryTrend, Math.max(1, viewRightYbp));
    ctx.fillStyle = "#5B616B";
    ctx.font = `600 ${isNarrow ? 11 : 13}px 'JetBrains Mono', monospace`;
    ctx.textAlign = "left";
    ctx.fillText(
      isNarrow
        ? `${yearLabel} · 1k yr/screen`
        : `Around ${yearLabel} · 1 screen = 1,000 years (linear)`,
      14,
      26
    );

    ctx.fillStyle = "#C2410C";
    ctx.textAlign = "right";
    ctx.fillText(
      formatValueHuman(curVal, primaryTrend.shortUnit),
      cssW - 14,
      26
    );

    ctx.restore();
  };

  useEffect(() => {
    drawViewport(scrollFrac);
  });

  const handleScroll = () => {
    const el = scrollRef.current;
    if (!el) return;
    const maxScroll = Math.max(1, el.scrollWidth - el.clientWidth);
    const frac = Math.max(0, Math.min(1, el.scrollLeft / maxScroll));
    setScrollFrac(frac);
    if (frac >= 0.96 && !completedRef.current) {
      completedRef.current = true;
      trackEvent("scroll_history_completed", { storyId: preset.id });
    }
  };

  const handleRecordScrollVideo = async () => {
    if (!primaryTrend || recording !== null || !videoSupported) return;
    setRecording(0.02);
    try {
      const off = document.createElement("canvas");
      off.width = 1080;
      off.height = 1920;
      const ctx = off.getContext("2d");
      if (!ctx) throw new Error("Canvas unavailable");

      const mime = MediaRecorder.isTypeSupported("video/mp4")
        ? "video/mp4"
        : "video/webm";
      const ext = mime.includes("mp4") ? "mp4" : "webm";
      const stream = off.captureStream(30);
      const chunks: BlobPart[] = [];
      const rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 4_500_000 });
      rec.ondataavailable = (e) => {
        if (e.data.size > 0) chunks.push(e.data);
      };
      const done = new Promise<Blob>((resolve) => {
        rec.onstop = () => resolve(new Blob(chunks, { type: mime }));
      });
      rec.start(250);

      const DURATION = 6000;
      const start = performance.now();
      const maxVal = Math.max(...primaryTrend.points.map((pt) => pt.value));
      const minVal = Math.min(...primaryTrend.points.map((pt) => pt.value));
      const valSpan = Math.max(1e-12, maxVal - minVal);

      await new Promise<void>((resolve) => {
        const frame = (now: number) => {
          const t = Math.min(1, (now - start) / DURATION);
          setRecording(t);
          // 0..0.72: sweep across 10,000 flat years -> 0.72..1.0: hold the wall & hook
          const sweepFrac = Math.min(1, t / 0.75);
          const maxStart = TOTAL_YEARS - YEARS_PER_SCREEN;
          const leftYbp = TOTAL_YEARS - sweepFrac * maxStart;
          const rightYbp = Math.max(1, leftYbp - YEARS_PER_SCREEN);

          ctx.fillStyle = "#070C18";
          ctx.fillRect(0, 0, 1080, 1920);
          ctx.fillStyle = "#F8FAFC";
          ctx.font = "600 50px 'Newsreader', Georgia, serif";
          ctx.textAlign = "left";
          ctx.fillText("Scrolling 10,000 years on a normal chart", 64, 240);

          const plotTop = 520;
          const plotBottom = 1440;
          const plotH = plotBottom - plotTop;
          ctx.strokeStyle = "#334155";
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(64, plotBottom);
          ctx.lineTo(1016, plotBottom);
          ctx.stroke();

          ctx.strokeStyle = primaryTrend.color;
          ctx.lineWidth = 7;
          ctx.beginPath();
          for (let i = 0; i <= 120; i++) {
            const ybp = leftYbp - (i / 120) * (leftYbp - rightYbp);
            const v = interpolateTrendValueAtYbp(primaryTrend, ybp);
            const x = 64 + (i / 120) * 952;
            const y = plotBottom - ((v - minVal) / valSpan) * (plotH - 20);
            if (i === 0) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
          }
          ctx.stroke();

          ctx.fillStyle = "#94A3B8";
          ctx.font = "600 28px 'JetBrains Mono', monospace";
          const yr = Math.round(new Date().getFullYear() - (leftYbp + rightYbp) / 2);
          ctx.fillText(yr <= 0 ? `${Math.abs(yr) + 1} BCE` : `${yr} CE`, 64, plotBottom + 54);

          if (sweepFrac >= 0.98) {
            ctx.fillStyle = "#38BDF8";
            ctx.font = "600 34px Inter, sans-serif";
            ctx.fillText(preset.hook.slice(0, 56), 64, 1620);
          }
          ctx.fillStyle = "#38BDF8";
          ctx.font = "600 24px 'JetBrains Mono', monospace";
          ctx.textAlign = "right";
          ctx.fillText("hucurve.com · by @GaspardBelgium", 1016, 1790);

          if (t < 1) requestAnimationFrame(frame);
          else resolve();
        };
        requestAnimationFrame(frame);
      });

      rec.stop();
      stream.getTracks().forEach((tr) => tr.stop());
      const blob = await done;
      triggerDownload(blob, `hucurve-scroll-${preset.id}.${ext}`, mime);
      trackEvent("video_exported", { storyId: preset.id, ext, style: "scroll" });
    } finally {
      setRecording(null);
    }
  };

  const atTheWall = scrollFrac >= 0.92;

  return (
    <main className="space-y-4 pb-10">
      <div className="bg-[var(--hc-surface)] rounded-2xl border border-[var(--hc-rule)] p-4 sm:p-6 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <span className="text-[11px] font-bold uppercase tracking-[0.08em] text-[var(--hc-accent)]">
              Scroll Through History (Linear Scale)
            </span>
            <h2 className="font-editorial text-xl sm:text-3xl font-medium text-[var(--hc-text)] leading-tight mt-0.5">
              1 screen-width = 1,000 years. Scroll right until the wall appears.
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                if (autoPlaying) {
                  setAutoPlaying(false);
                } else {
                  setScrollFrac(0);
                  if (scrollRef.current) scrollRef.current.scrollLeft = 0;
                  setAutoPlaying(true);
                }
              }}
              className="ui-btn px-3 py-2 rounded-xl text-xs font-semibold bg-[var(--hc-subtle)] border border-[var(--hc-rule)] text-[var(--hc-text)] hover:border-[var(--hc-text)] cursor-pointer"
            >
              {autoPlaying
                ? `Pause (${autoPlayYbp ? `${autoPlayYbp.toLocaleString("en-US")} ya` : "2M ya"})`
                : "▶ Fast-Forward 2M Years"}
            </button>
            {videoSupported && (
              <button
                type="button"
                disabled={recording !== null}
                onClick={() => void handleRecordScrollVideo()}
                className="ui-btn px-3 py-2 rounded-xl text-xs font-medium bg-[var(--hc-subtle)] border border-[var(--hc-rule)] text-[var(--hc-text)] hover:border-[var(--hc-text)] cursor-pointer"
              >
                {recording !== null
                  ? `Recording ${Math.round(recording * 100)}%…`
                  : "Record 9:16 video"}
              </button>
            )}
            <button
              type="button"
              onClick={() => onOpenFairLogScale(preset)}
              className="ui-btn px-4 py-2 rounded-xl text-xs font-semibold bg-[var(--hc-accent)] text-white hover:opacity-95 cursor-pointer"
            >
              Open Fair Log Scale →
            </button>
          </div>
        </div>

        {/* Story selector pills */}
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
          {STORY_PRESETS.map((s) => (
            <button
              key={s.id}
              type="button"
              onClick={() => {
                setPreset(s);
                setScrollFrac(0);
                if (scrollRef.current) scrollRef.current.scrollLeft = 0;
              }}
              className={
                preset.id === s.id
                  ? "px-3 py-1 rounded-full text-xs font-semibold bg-[var(--hc-text)] text-[var(--hc-bg)] whitespace-nowrap cursor-pointer"
                  : "px-3 py-1 rounded-full text-xs text-[var(--hc-text-secondary)] bg-[var(--hc-subtle)] border border-[var(--hc-rule)] hover:text-[var(--hc-text)] whitespace-nowrap cursor-pointer"
              }
            >
              {s.shortLabel}
            </button>
          ))}
        </div>

        {/* Single-canvas viewport + wide invisible horizontal scroll track (10× screen width) */}
        <div className="relative rounded-2xl border border-[var(--hc-rule)] overflow-hidden bg-[var(--hc-surface)]">
          <canvas
            ref={canvasRef}
            className="w-full h-[340px] sm:h-[400px] block pointer-events-none"
          />

          {/* Smooth native horizontal scroll track overlaying the canvas */}
          <div
            ref={scrollRef}
            onScroll={handleScroll}
            className="absolute inset-0 overflow-x-auto overflow-y-hidden"
            aria-label="Scroll horizontally through 10,000 years of linear history"
          >
            <div style={{ width: "1000%", height: "100%" }} />
          </div>
        </div>

        {/* Progress meter + Jump-to-wall button */}
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--hc-text-secondary)]">
          <div className="flex items-center gap-2 flex-1 min-w-[200px]">
            <span className="font-mono-num text-[11px] shrink-0">
              {Math.round(scrollFrac * 100)}% of 10,000 years
            </span>
            <div className="flex-1 h-1.5 rounded-full bg-[var(--hc-rule)] overflow-hidden">
              <div
                className="h-full bg-[var(--hc-accent)] rounded-full transition-[width] duration-75"
                style={{ width: `${Math.round(scrollFrac * 100)}%` }}
              />
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              const el = scrollRef.current;
              if (el) {
                el.scrollLeft = Math.max(0, el.scrollWidth - el.clientWidth);
                setScrollFrac(1);
                if (!completedRef.current) {
                  completedRef.current = true;
                  trackEvent("scroll_history_completed", { storyId: preset.id });
                }
              }
            }}
            className="text-[var(--hc-accent)] hover:underline font-semibold cursor-pointer"
          >
            Jump to Present →
          </button>
        </div>

        {/* Payoff Hook revealed at the wall */}
        {atTheWall && (
          <div className="p-4 rounded-xl bg-[var(--hc-subtle)] border border-[var(--hc-rule)] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <div className="font-editorial text-lg sm:text-xl font-medium text-[var(--hc-text)]">
                {preset.hook}
              </div>
              <p className="text-xs text-[var(--hc-text-secondary)] mt-0.5">
                You just scrolled 9.9 screens of flat line before everything erupted at the edge. That&apos;s why Humanity Curve uses a fair log scale.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onOpenFairLogScale(preset)}
              className="ui-btn px-4 py-2 rounded-xl text-xs font-semibold bg-[var(--hc-accent)] text-white hover:opacity-95 shrink-0 cursor-pointer"
            >
              See Every Era Clearly →
            </button>
          </div>
        )}
      </div>
    </main>
  );
}
