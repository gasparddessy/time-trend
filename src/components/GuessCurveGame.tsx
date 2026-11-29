import { useEffect, useMemo, useRef, useState } from "react";
import type { ShareFormat, Story, Trend } from "../types/trend";
import { trackEvent } from "../utils/analytics";
import { recordComboClientEvent } from "../utils/comboTracker";
import { triggerDownload } from "../utils/exporters";
import { formatValueHuman } from "../utils/formatters";
import { computeGuessScore, GUESS_CUTOFF_YBP } from "../utils/guessScoring";
import { interpolateTrendValueAtYbp } from "../utils/lifetimeStats";
import { computeLayout, computeYScales, xScale } from "../utils/scales";
import { buildNativeImageSharePayload, classifyShareError } from "../utils/shareFlow";
import { renderStoryCardBlob } from "../utils/storyCardRenderer";
import {
  isRevealVideoSupported,
  recordTemplateGif,
  recordTemplateVideo,
  UNSUPPORTED_VIDEO_MESSAGE,
} from "../utils/videoExporter";

interface GuessCurveGameProps {
  open: boolean;
  onClose: () => void;
  story: Story;
  primaryTrend: Trend | null;
  allTrends: Trend[];
}

export function GuessCurveGame({
  open,
  onClose,
  story,
  primaryTrend,
  allTrends,
}: GuessCurveGameProps) {
  const svgRef = useRef<SVGSVGElement>(null);
  const [drawing, setDrawing] = useState(false);
  const [drawnPoints, setDrawnPoints] = useState<
    Array<{ yearsBeforePresent: number; value: number }>
  >([]);
  const [revealed, setRevealed] = useState(false);
  const [format, setFormat] = useState<ShareFormat>("portrait");
  const [cardBlob, setCardBlob] = useState<Blob | null>(null);
  const [cardUrl, setCardUrl] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [animProgress, setAnimProgress] = useState<number | null>(null);
  const videoSupported = useMemo(() => isRevealVideoSupported(), []);

  const layout = useMemo(() => computeLayout(660, 1, true), []);
  const maxYbp = 2_000_000;
  const p = 0.55;

  const scales = useMemo(() => {
    if (!primaryTrend) return null;
    return computeYScales({
      activeTrends: [primaryTrend],
      yMode: "multi",
      pinnedTrendIds: [primaryTrend.id],
      yRatio: 1.0,
      layout,
    });
  }, [primaryTrend, layout]);

  useEffect(() => {
    if (!open || !primaryTrend) return;
    setDrawnPoints([]);
    setRevealed(false);
    setCardBlob(null);
    setCardUrl(null);
    setStatus(null);
    trackEvent("guess_game_started", {
      trendId: primaryTrend.id,
      storyId: story.id,
    });
  }, [open, primaryTrend, story.id]);

  const result = useMemo(() => {
    if (!revealed || !primaryTrend || drawnPoints.length === 0) return null;
    return computeGuessScore({
      trend: primaryTrend,
      guessPoints: drawnPoints,
      cutoffYbp: GUESS_CUTOFF_YBP,
    });
  }, [revealed, primaryTrend, drawnPoints]);

  const resultStory: Story | null = useMemo(() => {
    if (!result || !primaryTrend) return null;
    return {
      ...story,
      id: `${story.id}-guess-${Math.round(result.errorOom * 10)}`,
      presetId: undefined,
      trendIds: [primaryTrend.id],
      pinnedTrendIds: [primaryTrend.id],
      timeWindow: "full",
      yMode: "multi",
      hook: result.hook,
      headline: result.headline,
    };
  }, [result, primaryTrend, story]);

  useEffect(() => {
    if (!revealed || !resultStory || !result) return;
    let cancelled = false;
    let objUrl: string | null = null;
    renderStoryCardBlob({
      story: resultStory,
      trends: allTrends,
      format,
      platform: "x",
      guessOverlay: result.overlay,
    })
      .then((blob) => {
        if (cancelled) return;
        objUrl = URL.createObjectURL(blob);
        setCardBlob(blob);
        setCardUrl(objUrl);
      })
      .catch(() => {});

    return () => {
      cancelled = true;
      if (objUrl) URL.revokeObjectURL(objUrl);
    };
  }, [revealed, resultStory, result, allTrends, format]);

  if (!open || !primaryTrend || !scales) return null;

  const yFn = scales.yMapByTrend.get(primaryTrend.id)!;
  const plotLeft = layout.padLeft;
  const plotRight = layout.width - layout.padRight;
  const plotTop = layout.padTop;
  const plotBottom = layout.height - layout.padBottom;
  const plotW = plotRight - plotLeft;
  const plotH = plotBottom - plotTop;

  const cutoffX = xScale(GUESS_CUTOFF_YBP, p, layout, maxYbp);
  const anchorVal = interpolateTrendValueAtYbp(primaryTrend, GUESS_CUTOFF_YBP);
  const anchorY = yFn(anchorVal);

  // Invert pixel (x, y) back into (yearsBeforePresent, value) inside the mystery curtain
  const minLogV = Math.min(
    ...primaryTrend.points.map((pt) => Math.log10(Math.max(1e-12, pt.value)))
  );
  const maxLogV = Math.max(
    ...primaryTrend.points.map((pt) => Math.log10(Math.max(1e-12, pt.value)))
  );
  const yAtMin = yFn(Math.pow(10, minLogV));
  const yAtMax = yFn(Math.pow(10, maxLogV));

  const clientToDataPoint = (clientX: number, clientY: number) => {
    const svg = svgRef.current;
    if (!svg) return null;
    const rect = svg.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return null;
    const sx = ((clientX - rect.left) / rect.width) * layout.width;
    const sy = ((clientY - rect.top) / rect.height) * layout.height;

    const clampedX = Math.max(cutoffX + 2, Math.min(plotRight, sx));
    const clampedY = Math.max(plotTop, Math.min(plotBottom, sy));

    // Invert xScale(ybp) = plotLeft + (1 - (log10(ybp)/log10(maxYbp))^p) * plotW
    const frac = Math.max(0, Math.min(1, 1 - (clampedX - plotLeft) / plotW));
    const logYbp = Math.pow(frac, 1 / p) * Math.log10(maxYbp);
    const ybp = Math.max(1, Math.min(GUESS_CUTOFF_YBP - 1, Math.pow(10, logYbp)));

    // Invert yFn linearly in log10(value)
    const denom = yAtMin - yAtMax;
    const logVal =
      Math.abs(denom) > 0.5
        ? minLogV + ((yAtMin - clampedY) / denom) * (maxLogV - minLogV)
        : minLogV;
    const value = Math.pow(10, logVal);
    return { yearsBeforePresent: ybp, value };
  };

  const addGuessFromPointer = (clientX: number, clientY: number) => {
    if (revealed) return;
    const dp = clientToDataPoint(clientX, clientY);
    if (!dp) return;
    setDrawnPoints((prev) => {
      // Keep points ordered rightwards so dragging feels natural like sketching a curve
      const filtered = prev.filter(
        (pt) => Math.abs(pt.yearsBeforePresent - dp.yearsBeforePresent) > 3
      );
      return [...filtered, dp].sort(
        (a, b) => b.yearsBeforePresent - a.yearsBeforePresent
      );
    });
  };

  const handleReveal = () => {
    if (drawnPoints.length === 0) return;
    setRevealed(true);
    const score = computeGuessScore({
      trend: primaryTrend,
      guessPoints: drawnPoints,
      cutoffYbp: GUESS_CUTOFF_YBP,
    });
    trackEvent("guess_game_completed", {
      trendId: primaryTrend.id,
      errorOom: score.errorOom,
      direction: score.direction,
      storyId: story.id,
    });
  };

  const handleShareResult = () => {
    if (!cardBlob || !resultStory) return;
    const filename = `hucurve-guess-${primaryTrend.id}-${format}.png`;
    trackEvent("guess_result_shared", {
      trendId: primaryTrend.id,
      format,
      storyId: story.id,
    });
    recordComboClientEvent({
      trendIds: [primaryTrend.id],
      timeWindow: "full",
      yMode: "multi",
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
        .share(buildNativeImageSharePayload(resultStory, file))
        .then(() => setStatus("Shared your Guess result!"))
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

  const handleShareAnimatedGuess = async (kind: "mp4" | "gif") => {
    if (!resultStory || !result || !primaryTrend || animProgress !== null) return;
    setAnimProgress(0.03);
    const guessOverlay = result.overlay;
    try {
      const videoFormat = format === "story" ? "story" : "portrait";
      if (kind === "gif") {
        const res = await recordTemplateGif({
          template: "you_vs_history",
          story: resultStory,
          trends: allTrends,
          platform: "x",
          guessOverlay,
          onProgress: (f) => setAnimProgress(f),
        });
        triggerDownload(
          res.blob,
          `hucurve-guess-${primaryTrend.id}-4x5.gif`,
          res.mimeType
        );
        setStatus("Saved animated Guess GIF!");
      } else {
        const res = await recordTemplateVideo({
          template: "you_vs_history",
          story: resultStory,
          trends: allTrends,
          format: videoFormat,
          platform: videoFormat === "story" ? "instagram" : "linkedin",
          guessOverlay,
          onProgress: (f) => setAnimProgress(f),
        });
        triggerDownload(
          res.blob,
          `hucurve-guess-${primaryTrend.id}-${videoFormat === "story" ? "9x16" : "4x5"}.mp4`,
          res.mimeType
        );
        setStatus("Saved animated Guess MP4!");
      }
      trackEvent("guess_result_shared", {
        trendId: primaryTrend.id,
        format: kind,
        storyId: story.id,
      });
    } catch {
      setStatus(UNSUPPORTED_VIDEO_MESSAGE);
    } finally {
      setAnimProgress(null);
    }
  };

  // Visible historical path (ybp >= 300) + full path (when revealed)
  const visibleHistoryPts = primaryTrend.points.filter(
    (pt) => pt.yearsBeforePresent >= GUESS_CUTOFF_YBP
  );
  const historyPath = [
    ...visibleHistoryPts.map((pt) => ({
      x: xScale(pt.yearsBeforePresent, p, layout, maxYbp),
      y: yFn(pt.value),
    })),
    { x: cutoffX, y: anchorY },
  ]
    .map((pt, i) => `${i === 0 ? "M" : "L"} ${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`)
    .join(" ");

  const fullPath = primaryTrend.points
    .map(
      (pt, i) =>
        `${i === 0 ? "M" : "L"} ${xScale(pt.yearsBeforePresent, p, layout, maxYbp).toFixed(1)} ${yFn(pt.value).toFixed(1)}`
    )
    .join(" ");

  const guessPath = [
    { x: cutoffX, y: anchorY },
    ...drawnPoints.map((pt) => ({
      x: xScale(pt.yearsBeforePresent, p, layout, maxYbp),
      y: yFn(pt.value),
    })),
  ]
    .map((pt, i) => `${i === 0 ? "M" : "L"} ${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`)
    .join(" ");

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/45 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-label="Guess the curve game"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-3xl bg-[var(--hc-surface)] text-[var(--hc-text)] rounded-2xl border border-[var(--hc-rule)] shadow-2xl overflow-hidden flex flex-col max-h-[92vh]">
        <div className="px-4 sm:px-5 py-3.5 border-b border-[var(--hc-rule)] flex items-center justify-between bg-[var(--hc-subtle)]">
          <div>
            <h3 className="font-editorial text-lg font-medium text-[var(--hc-text)]">
              Guess the Curve: {primaryTrend.name}
            </h3>
            <p className="text-xs text-[var(--hc-text-secondary)]">
              We hid the last {GUESS_CUTOFF_YBP} years. Draw where you think the line goes up to Present, then reveal!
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

        <div className="p-4 sm:p-5 overflow-y-auto custom-scroll space-y-4">
          {!revealed ? (
            <>
              <div className="rounded-2xl border border-slate-800 bg-[#070C18] p-3">
                <svg
                  ref={svgRef}
                  viewBox={`0 0 ${layout.width} ${layout.height}`}
                  className="w-full h-auto block select-none touch-none cursor-crosshair"
                  onPointerDown={(e) => {
                    e.currentTarget.setPointerCapture(e.pointerId);
                    setDrawing(true);
                    addGuessFromPointer(e.clientX, e.clientY);
                  }}
                  onPointerMove={(e) => {
                    if (!drawing) return;
                    addGuessFromPointer(e.clientX, e.clientY);
                  }}
                  onPointerUp={() => setDrawing(false)}
                >
                  {/* Grid lines */}
                  {scales.gridLines.map((gl, idx) => (
                    <line
                      key={idx}
                      x1={plotLeft}
                      y1={gl.y}
                      x2={plotRight}
                      y2={gl.y}
                      stroke={gl.stroke}
                      strokeWidth={gl.strokeWidth}
                    />
                  ))}

                  {/* Left axis ticks */}
                  {scales.leftRails[0]?.ticks.map((tk, i) => (
                    <text
                      key={i}
                      x={plotLeft - 8}
                      y={tk.y + 3}
                      textAnchor="end"
                      fill={primaryTrend.color}
                      fontSize="9.5"
                      className="font-mono-num"
                    >
                      {tk.label}
                    </text>
                  ))}

                  {/* Mystery curtain over last 300 years */}
                  <rect
                    x={cutoffX}
                    y={plotTop}
                    width={plotRight - cutoffX}
                    height={plotH}
                    rx={8}
                    fill="rgba(251, 191, 36, 0.08)"
                    stroke="#FBBF24"
                    strokeOpacity="0.4"
                    strokeDasharray="5,4"
                  />
                  <text
                    x={cutoffX + (plotRight - cutoffX) / 2}
                    y={plotTop + 26}
                    textAnchor="middle"
                    fill="#FBBF24"
                    fontSize="11.5"
                    fontWeight="600"
                  >
                    Draw the last {GUESS_CUTOFF_YBP} years →
                  </text>

                  {/* Known historical curve up to 300 ya */}
                  <path
                    d={historyPath}
                    fill="none"
                    stroke={primaryTrend.color}
                    strokeWidth="3"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                  <circle cx={cutoffX} cy={anchorY} r="4.5" fill={primaryTrend.color} />

                  {/* User drawn guess curve */}
                  {drawnPoints.length > 0 && (
                    <path
                      d={guessPath}
                      fill="none"
                      stroke="#FBBF24"
                      strokeWidth="3.2"
                      strokeDasharray="7,5"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  )}

                  {/* X axis labels */}
                  <text x={plotLeft} y={plotBottom + 18} fill="#94A3B8" fontSize="10" className="font-mono-num">
                    2M ya
                  </text>
                  <text x={cutoffX} y={plotBottom + 18} textAnchor="middle" fill="#FBBF24" fontSize="10" fontWeight="600" className="font-mono-num">
                    300 ya
                  </text>
                  <text x={plotRight} y={plotBottom + 18} textAnchor="end" fill="#E2E8F0" fontSize="10" fontWeight="600" className="font-mono-num">
                    Present
                  </text>
                </svg>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs text-[var(--hc-text-secondary)]">
                  {drawnPoints.length > 0
                    ? `Current guess at Present: ${formatValueHuman(drawnPoints[drawnPoints.length - 1].value, primaryTrend.shortUnit)}`
                    : "Click or drag inside the amber box from 300 ya to Present."}
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setDrawnPoints([])}
                    className="ui-btn px-3 py-2 rounded-xl text-xs font-medium bg-[var(--hc-subtle)] border border-[var(--hc-rule)] text-[var(--hc-text)] cursor-pointer"
                  >
                    Redraw
                  </button>
                  <button
                    type="button"
                    disabled={drawnPoints.length === 0}
                    onClick={handleReveal}
                    className="ui-btn px-5 py-2 rounded-xl text-xs font-semibold bg-[var(--hc-accent)] text-white hover:opacity-95 disabled:opacity-40 cursor-pointer"
                  >
                    Reveal Reality →
                  </button>
                </div>
              </div>
            </>
          ) : (
            result && (
              <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-start">
                <div className="md:col-span-5 space-y-3">
                  <div className="p-4 rounded-2xl bg-[#080E1E] border border-amber-400/35 space-y-1.5">
                    <span className="text-[10px] font-semibold uppercase tracking-wider text-amber-300">
                      Your Score
                    </span>
                    <div className="text-lg font-bold text-slate-50 leading-snug">
                      {result.hook}
                    </div>
                    <p className="text-xs text-slate-300 leading-relaxed">
                      {result.headline}
                    </p>
                  </div>

                  {/* Mini comparison SVG */}
                  <div className="rounded-xl border border-slate-800 bg-[#070C18] p-2">
                    <svg viewBox={`0 0 ${layout.width} ${layout.height}`} className="w-full h-auto block">
                      <path
                        d={fullPath}
                        fill="none"
                        stroke={primaryTrend.color}
                        strokeWidth="3.5"
                      />
                      <path
                        d={guessPath}
                        fill="none"
                        stroke="#FBBF24"
                        strokeWidth="3"
                        strokeDasharray="7,5"
                      />
                    </svg>
                  </div>

                  <div className="space-y-2">
                    <div className="flex items-center gap-2">
                      {videoSupported && (
                        <button
                          type="button"
                          disabled={animProgress !== null}
                          onClick={() => void handleShareAnimatedGuess("mp4")}
                          className="ui-btn flex-1 py-2 rounded-xl text-xs font-bold bg-[var(--hc-accent)] text-white hover:opacity-95 disabled:opacity-40 cursor-pointer"
                        >
                          {animProgress !== null
                            ? `${Math.round(animProgress * 100)}%…`
                            : "▶ Share Animated MP4"}
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={animProgress !== null}
                        onClick={() => void handleShareAnimatedGuess("gif")}
                        className="ui-btn px-3 py-2 rounded-xl text-xs font-semibold border border-[var(--hc-accent)] text-[var(--hc-accent)] bg-[var(--hc-surface)] hover:bg-[var(--hc-accent)]/10 disabled:opacity-40 cursor-pointer"
                      >
                        4:5 GIF
                      </button>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setRevealed(false);
                          setDrawnPoints([]);
                        }}
                        className="ui-btn flex-1 py-2 rounded-xl text-xs font-medium bg-[var(--hc-subtle)] border border-[var(--hc-rule)] text-[var(--hc-text)] hover:border-[var(--hc-text)] cursor-pointer"
                      >
                        Play again
                      </button>
                      <button
                        type="button"
                        disabled={!cardBlob}
                        onClick={handleShareResult}
                        className="ui-btn flex-1 py-2 rounded-xl text-xs font-semibold bg-[var(--hc-surface)] border border-[var(--hc-rule)] text-[var(--hc-text)] hover:border-[var(--hc-text)] disabled:opacity-40 cursor-pointer"
                      >
                        Save PNG
                      </button>
                    </div>
                  </div>

                  {status && (
                    <div className="px-3 py-2 rounded-xl bg-emerald-500/15 border border-emerald-400/30 text-emerald-300 text-xs">
                      {status}
                    </div>
                  )}
                </div>

                <div className="md:col-span-7 space-y-2.5">
                  <div className="inline-flex p-0.5 rounded-lg bg-[#070C18] border border-slate-800 gap-0.5">
                    {(["portrait", "story"] as const).map((fmt) => (
                      <button
                        key={fmt}
                        type="button"
                        onClick={() => setFormat(fmt)}
                        className={
                          format === fmt
                            ? "px-2.5 py-1 rounded-md text-xs font-semibold bg-sky-400 text-slate-950 cursor-pointer"
                            : "px-2.5 py-1 rounded-md text-xs font-medium text-slate-400 hover:text-white cursor-pointer"
                        }
                      >
                        {fmt === "portrait" ? "4:5 Feed" : "9:16 Story"}
                      </button>
                    ))}
                  </div>
                  <div className="rounded-2xl border border-slate-800 bg-[#070C18] p-3 flex items-center justify-center min-h-[280px]">
                    {cardUrl ? (
                      <img
                        src={cardUrl}
                        alt={result.hook}
                        className="max-h-[400px] w-auto object-contain rounded-xl shadow-xl"
                      />
                    ) : (
                      <span className="text-xs text-slate-400">
                        Rendering your result card…
                      </span>
                    )}
                  </div>
                </div>
              </div>
            )
          )}
        </div>
      </div>
    </div>
  );
}
