import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type {
  AxisMode,
  HoverSelection,
  RawTrendInput,
  RenderedPoint,
  Trend,
} from "../types/trend";
import {
  buildTrendsCsv,
  buildTrendsJson,
  exportChartAsPng,
  exportChartAsSvg,
  parseImportedTrendsJson,
  triggerDownload,
} from "../utils/exporters";
import { formatValueHuman, formatValueSci } from "../utils/formatters";
import {
  computeLayout,
  computeXAxisTicks,
  computeYScales,
  findNearestRenderedPoint,
  xScale,
} from "../utils/scales";
import { MarkerIcon, PlotSvgMarker } from "./MarkerIcon";

interface LogChartSVGProps {
  activeTrends: Trend[];
  allTrends: Trend[];
  yMode: AxisMode;
  leftTrendId: string | null;
  rightTrendId: string | null;
  yRatio: number;
  p: number;
  maxYbp: number;
  windowLabel: string;
  onImportTrends: (rawTrends: RawTrendInput[]) => Trend[];
}

export function LogChartSVG({
  activeTrends,
  allTrends,
  yMode,
  leftTrendId,
  rightTrendId,
  yRatio,
  p,
  maxYbp,
  windowLabel,
  onImportTrends,
}: LogChartSVGProps) {
  const wrapperRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const tooltipRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const exportMenuRef = useRef<HTMLDivElement>(null);

  const [containerWidth, setContainerWidth] = useState<number>(820);
  const [hover, setHover] = useState<HoverSelection | null>(null);
  const [tooltipPos, setTooltipPos] = useState<{ left: number; top: number }>({
    left: 0,
    top: 0,
  });
  const [exportOpen, setExportOpen] = useState(false);
  const [statusToast, setStatusToast] = useState<string | null>(null);

  useEffect(() => {
    const el = wrapperRef.current;
    if (!el) return;

    const updateWidth = () => {
      if (el.clientWidth > 0) {
        setContainerWidth(el.clientWidth);
      }
    };
    updateWidth();

    const observer = new ResizeObserver(() => {
      updateWidth();
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // Close export dropdown on outside click
  useEffect(() => {
    if (!exportOpen) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (
        exportMenuRef.current &&
        !exportMenuRef.current.contains(e.target as Node)
      ) {
        setExportOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [exportOpen]);

  const showToast = (msg: string) => {
    setStatusToast(msg);
    setTimeout(() => {
      setStatusToast((cur) => (cur === msg ? null : cur));
    }, 3000);
  };

  const hasRightAxis =
    yMode === "dual" && activeTrends.length >= 2 && Boolean(rightTrendId);
  const layout = useMemo(
    () => computeLayout(containerWidth, hasRightAxis),
    [containerWidth, hasRightAxis]
  );
  const isMobile = layout.width < 540;

  const plotLeft = layout.padLeft;
  const plotRight = layout.width - layout.padRight;
  const plotTop = layout.padTop;
  const plotBottom = layout.height - layout.padBottom;
  const plotW = plotRight - plotLeft;
  const plotH = plotBottom - plotTop;

  const scales = useMemo(
    () =>
      computeYScales({
        activeTrends,
        yMode,
        leftTrendId,
        rightTrendId,
        yRatio,
        layout,
      }),
    [activeTrends, yMode, leftTrendId, rightTrendId, yRatio, layout]
  );

  const xTicks = useMemo(
    () => computeXAxisTicks(p, layout, isMobile, maxYbp),
    [p, layout, isMobile, maxYbp]
  );

  const { seriesPaths, renderedPoints } = useMemo(() => {
    const visiblePts: RenderedPoint[] = [];
    const paths = activeTrends.map((trend) => {
      const yFn = scales.yMapByTrend.get(trend.id);
      const pts: RenderedPoint[] = trend.points.map((pt, pointIndex) => ({
        x: xScale(pt.yearsBeforePresent, p, layout, maxYbp),
        y: yFn ? yFn(pt.value) : plotBottom,
        trend,
        pt,
        trendId: trend.id,
        pointIndex,
      }));
      for (const rp of pts) {
        if (rp.pt.yearsBeforePresent <= maxYbp * 1.001) {
          visiblePts.push(rp);
        }
      }
      const d = pts
        .map((pt, i) => `${i === 0 ? "M" : "L"} ${pt.x.toFixed(2)} ${pt.y.toFixed(2)}`)
        .join(" ");
      return { trend, d, pts };
    });

    visiblePts.sort((a, b) => a.x - b.x || a.y - b.y);
    return { seriesPaths: paths, renderedPoints: visiblePts };
  }, [activeTrends, layout, maxYbp, p, plotBottom, scales.yMapByTrend]);

  const hoveredPoint = useMemo(() => {
    if (!hover) return null;
    return (
      renderedPoints.find(
        (rp) => rp.trendId === hover.trendId && rp.pointIndex === hover.pointIndex
      ) ?? null
    );
  }, [hover, renderedPoints]);

  useEffect(() => {
    if (activeTrends.length === 0 && hover !== null) {
      setHover(null);
    }
  }, [activeTrends.length, hover]);

  const pickPointAtClientCoords = (clientX: number, clientY: number) => {
    const svgEl = svgRef.current;
    if (!svgEl || renderedPoints.length === 0) return;
    const rect = svgEl.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return;
    const mx = ((clientX - rect.left) / rect.width) * layout.width;
    const my = ((clientY - rect.top) / rect.height) * layout.height;
    const hit = findNearestRenderedPoint(mx, my, renderedPoints);
    if (hit) {
      setHover((prev) =>
        prev && prev.trendId === hit.trendId && prev.pointIndex === hit.pointIndex
          ? prev
          : { trendId: hit.trendId, pointIndex: hit.pointIndex }
      );
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (renderedPoints.length === 0) return;
    if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
      e.preventDefault();
      let curIdx = -1;
      if (hover) {
        curIdx = renderedPoints.findIndex(
          (rp) => rp.trendId === hover.trendId && rp.pointIndex === hover.pointIndex
        );
      }
      const nextIdx =
        e.key === "ArrowRight"
          ? curIdx < 0
            ? 0
            : Math.min(renderedPoints.length - 1, curIdx + 1)
          : curIdx < 0
            ? renderedPoints.length - 1
            : Math.max(0, curIdx - 1);
      const next = renderedPoints[nextIdx];
      if (next) {
        setHover({ trendId: next.trendId, pointIndex: next.pointIndex });
      }
    } else if (e.key === "Escape") {
      setHover(null);
    }
  };

  // Last 100 Years band geometry (clamped to current zoom window)
  const rawX100 = xScale(100, p, layout, maxYbp);
  const x100 = Math.max(plotLeft, rawX100);
  const xPres = xScale(1, p, layout, maxYbp);
  const bandW = Math.max(12, xPres - x100);

  let chartHeading = "Select a Trend to Explore";
  let chartSubheading =
    "Toggle any trend pill above or ask the AI Researcher to generate a new dataset";

  if (activeTrends.length > 0) {
    chartHeading =
      activeTrends.length <= 2
        ? activeTrends.map((t) => t.name).join(" vs. ")
        : `Comparing ${activeTrends.length} Logarithmic Trends`;

    if (yMode === "dual") {
      const ratioDesc =
        Math.abs(yRatio - 1.0) < 0.02
          ? "1:1 Locked True OoM"
          : `Right Y stretched ${yRatio.toFixed(2)}×`;
      chartSubheading = `Dual logarithmic Y-axes (${ratioDesc}) · ${windowLabel} (p = ${p.toFixed(2)})`;
    } else if (yMode === "relative") {
      chartSubheading = `Shared +Orders of Magnitude Y-axis (anchored at 0) · ${windowLabel} (p = ${p.toFixed(2)})`;
    } else {
      chartSubheading = `Normalized 0–100% logarithmic shape comparison · ${windowLabel} (p = ${p.toFixed(2)})`;
    }
  }

  // Compute floating tooltip position after DOM commit
  useLayoutEffect(() => {
    if (!hoveredPoint || !wrapperRef.current || !svgRef.current) return;

    const wrapRect = wrapperRef.current.getBoundingClientRect();
    const svgRect = svgRef.current.getBoundingClientRect();
    const scaleX = svgRect.width / layout.width || 1;
    const scaleY = svgRect.height / layout.height || 1;

    const pxX = hoveredPoint.x * scaleX;
    const pxY =
      Math.max(plotTop, Math.min(plotBottom, hoveredPoint.y)) * scaleY;

    const ttW = tooltipRef.current?.offsetWidth || 300;
    const ttH = tooltipRef.current?.offsetHeight || 195;

    let left = pxX + 18;
    if (left + ttW > wrapRect.width - 8) {
      left = pxX - ttW - 18;
    }
    left = Math.max(8, Math.min(left, wrapRect.width - ttW - 8));

    let top = pxY - ttH / 2;
    top = Math.max(8, Math.min(top, wrapRect.height - ttH - 8));

    setTooltipPos((prev) =>
      Math.abs(prev.left - left) < 0.5 && Math.abs(prev.top - top) < 0.5
        ? prev
        : { left, top }
    );
  }, [hoveredPoint, layout.height, layout.width, plotBottom, plotTop]);

  const tooltipTransform = `translate(${tooltipPos.left.toFixed(1)}px, ${tooltipPos.top.toFixed(1)}px)`;

  const tooltipStats = useMemo(() => {
    if (!hoveredPoint) return null;
    const { trend, pt } = hoveredPoint;
    const baseVal = Math.max(1e-12, trend.points[0].value);
    const logVal = Math.log10(Math.max(1e-12, pt.value));
    const oomGain = Math.log10(Math.max(1e-12, pt.value) / baseVal);
    return {
      logText: `log₁₀ = ${logVal.toFixed(2)}`,
      oomText:
        Math.abs(oomGain) < 0.05
          ? "0.0 OoM (Baseline)"
          : `${oomGain >= 0 ? "+" : ""}${oomGain.toFixed(1)} OoM`,
    };
  }, [hoveredPoint]);

  const handleExportSvg = () => {
    setExportOpen(false);
    if (!svgRef.current) return;
    exportChartAsSvg(svgRef.current);
    showToast("Exported logscale-chart.svg");
  };

  const handleExportPng = async () => {
    setExportOpen(false);
    if (!svgRef.current) return;
    try {
      await exportChartAsPng(svgRef.current);
      showToast("Exported logscale-chart.png (2× Retina)");
    } catch {
      showToast("PNG export failed");
    }
  };

  const handleExportCsv = () => {
    setExportOpen(false);
    const target = activeTrends.length > 0 ? activeTrends : allTrends;
    triggerDownload(
      buildTrendsCsv(target),
      "logscale-trends.csv",
      "text/csv;charset=utf-8"
    );
    showToast(`Exported ${target.length} trend(s) to CSV`);
  };

  const handleExportJson = () => {
    setExportOpen(false);
    const target = activeTrends.length > 0 ? activeTrends : allTrends;
    triggerDownload(
      buildTrendsJson(target),
      "logscale-trends.json",
      "application/json;charset=utf-8"
    );
    showToast(`Exported ${target.length} trend(s) to JSON`);
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = parseImportedTrendsJson(text);
      const added = onImportTrends(parsed);
      showToast(`Imported ${added.length} trend(s) from JSON`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Import failed");
    }
  };

  return (
    <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-4 sm:p-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 mb-4">
        <div>
          <h2 className="text-base sm:text-lg font-semibold text-slate-900">
            {chartHeading}
          </h2>
          <p className="text-xs sm:text-sm text-slate-500">{chartSubheading}</p>
        </div>

        <div className="flex items-center gap-2 self-start sm:self-center">
          <span className="text-[11px] font-mono-num px-2.5 py-1 rounded-full bg-rose-50 text-rose-700 border border-rose-200/70">
            Shaded: Last 100 Years
          </span>

          {/* Export / Import Menu */}
          <div ref={exportMenuRef} className="relative">
            <button
              type="button"
              onClick={() => setExportOpen((o) => !o)}
              aria-expanded={exportOpen}
              className="ui-btn inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-medium bg-white border border-slate-200 text-slate-700 hover:bg-slate-50 hover:border-slate-300 cursor-pointer"
            >
              <svg
                width="12"
                height="12"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                <polyline points="7 10 12 15 17 10" />
                <line x1="12" y1="15" x2="12" y2="3" />
              </svg>
              <span>Export / Import</span>
            </button>

            {exportOpen && (
              <div className="absolute right-0 mt-1.5 w-48 bg-white rounded-xl border border-slate-200 shadow-lg py-1 z-40 text-xs">
                <button
                  type="button"
                  disabled={activeTrends.length === 0}
                  onClick={handleExportPng}
                  className="w-full text-left px-3 py-1.5 hover:bg-slate-50 text-slate-700 disabled:opacity-40 cursor-pointer"
                >
                  Download PNG (2× Retina)
                </button>
                <button
                  type="button"
                  disabled={activeTrends.length === 0}
                  onClick={handleExportSvg}
                  className="w-full text-left px-3 py-1.5 hover:bg-slate-50 text-slate-700 disabled:opacity-40 cursor-pointer"
                >
                  Download SVG Vector
                </button>
                <div className="my-1 border-t border-slate-100" />
                <button
                  type="button"
                  onClick={handleExportCsv}
                  className="w-full text-left px-3 py-1.5 hover:bg-slate-50 text-slate-700 cursor-pointer"
                >
                  Export Active as CSV
                </button>
                <button
                  type="button"
                  onClick={handleExportJson}
                  className="w-full text-left px-3 py-1.5 hover:bg-slate-50 text-slate-700 cursor-pointer"
                >
                  Export Active as JSON
                </button>
                <div className="my-1 border-t border-slate-100" />
                <button
                  type="button"
                  onClick={() => {
                    setExportOpen(false);
                    fileInputRef.current?.click();
                  }}
                  className="w-full text-left px-3 py-1.5 hover:bg-blue-50 text-blue-700 font-medium cursor-pointer"
                >
                  Import Trends JSON…
                </button>
              </div>
            )}

            <input
              ref={fileInputRef}
              type="file"
              accept="application/json,.json"
              onChange={handleImportFile}
              className="hidden"
            />
          </div>
        </div>
      </div>

      {statusToast && (
        <div className="mb-3 px-3 py-1.5 rounded-xl bg-slate-900 text-white text-xs font-medium inline-flex items-center gap-2">
          <span>{statusToast}</span>
        </div>
      )}

      {/* Chart SVG Wrapper */}
      <div
        ref={wrapperRef}
        className="relative w-full outline-none rounded-xl focus:ring-2 focus:ring-blue-500/30 min-h-[390px] sm:min-h-[450px]"
        tabIndex={0}
        aria-label="Interactive logarithmic trend chart. Hover or use Left and Right arrow keys to inspect milestones."
        onMouseLeave={() => setHover(null)}
        onKeyDown={handleKeyDown}
      >
        {activeTrends.length > 0 && (
          <svg
            ref={svgRef}
            viewBox={`0 0 ${layout.width} ${layout.height}`}
            className="chart-svg w-full h-auto block overflow-visible"
          >
            <defs>
              <linearGradient id="cliff-grad" x1="0%" y1="0%" x2="0%" y2="100%">
                <stop offset="0%" stopColor="#ef4444" stopOpacity="0.10" />
                <stop offset="100%" stopColor="#ef4444" stopOpacity="0.02" />
              </linearGradient>

              <filter
                id="pt-glow"
                x="-60%"
                y="-60%"
                width="220%"
                height="220%"
              >
                <feGaussianBlur stdDeviation="2.5" result="blur" />
                <feMerge>
                  <feMergeNode in="blur" />
                  <feMergeNode in="SourceGraphic" />
                </feMerge>
              </filter>

              <clipPath id="plot-clip">
                <rect
                  x={plotLeft - 10}
                  y={plotTop - 10}
                  width={plotW + 20}
                  height={plotH + 20}
                />
              </clipPath>
            </defs>

            {/* Horizontal Grid Lines */}
            <g className="grid-group">
              {scales.leftTicks.map((tk, idx) => (
                <line
                  key={`grid-${idx}`}
                  x1={plotLeft}
                  y1={tk.y}
                  x2={plotRight}
                  y2={tk.y}
                  stroke={tk.stroke}
                  strokeWidth={tk.strokeWidth}
                  strokeDasharray={tk.dashArray}
                />
              ))}
            </g>

            {/* Left Y-Axis */}
            <g className="left-axis">
              {scales.leftTicks.map((tk, idx) => (
                <text
                  key={`ly-${idx}`}
                  x={plotLeft - 9}
                  y={tk.y + 4}
                  textAnchor="end"
                  fill={tk.labelColor}
                  fontSize={isMobile ? "9.5" : "11"}
                  fontWeight={tk.bold ? "600" : "400"}
                  className="font-mono-num"
                >
                  {tk.label}
                </text>
              ))}
              {scales.leftTitle.text && (
                <text
                  x={-(plotTop + plotH / 2)}
                  y={isMobile ? 13 : 16}
                  transform="rotate(-90)"
                  textAnchor="middle"
                  fill={scales.leftTitle.color}
                  fontSize={isMobile ? "10" : "11.5"}
                  fontWeight="600"
                >
                  {scales.leftTitle.text}
                </text>
              )}
            </g>

            {/* Right Y-Axis */}
            {scales.rightTitle && (
              <g className="right-axis">
                {scales.rightTicks.map((tk, idx) => (
                  <g key={`ry-${idx}`}>
                    <line
                      x1={plotRight}
                      y1={tk.y}
                      x2={plotRight + 5}
                      y2={tk.y}
                      stroke={scales.rightTitle!.color}
                      strokeWidth="1"
                      opacity="0.7"
                    />
                    <text
                      x={plotRight + 9}
                      y={tk.y + 4}
                      textAnchor="start"
                      fill={scales.rightTitle!.color}
                      fontSize={isMobile ? "9.5" : "11"}
                      className="font-mono-num"
                    >
                      {tk.label}
                    </text>
                  </g>
                ))}
                <text
                  x={plotTop + plotH / 2}
                  y={-(layout.width - (isMobile ? 13 : 16))}
                  transform="rotate(90)"
                  textAnchor="middle"
                  fill={scales.rightTitle.color}
                  fontSize={isMobile ? "10" : "11.5"}
                  fontWeight="600"
                >
                  {scales.rightTitle.text}
                </text>
              </g>
            )}

            {/* Shaded Band: Last 100 Years */}
            <g className="cliff-band">
              <rect
                x={x100}
                y={plotTop}
                width={bandW}
                height={plotH}
                rx={4}
                fill="url(#cliff-grad)"
              />
              {rawX100 >= plotLeft && (
                <line
                  x1={x100}
                  y1={plotTop}
                  x2={x100}
                  y2={plotBottom}
                  stroke="#f87171"
                  strokeWidth="1.2"
                  strokeDasharray="4,3"
                />
              )}
              <text
                x={bandW < 140 ? plotRight : x100 + bandW / 2}
                y={plotTop - 11}
                textAnchor={bandW < 140 ? "end" : "middle"}
                fill="#dc2626"
                fontSize={isMobile ? "9.5" : "10.5"}
                fontWeight="600"
              >
                Last 100 Years
              </text>
            </g>

            {/* X-Axis with Auto-Staggering Collision Avoidance */}
            <g className="x-axis">
              {xTicks.map((tk) => (
                <g key={tk.label}>
                  <line
                    x1={tk.tx}
                    y1={plotBottom}
                    x2={tk.tx}
                    y2={plotBottom + 5}
                    stroke="#94a3b8"
                    strokeWidth="1"
                  />
                  {tk.staggered && (
                    <polyline
                      points={`${tk.tx.toFixed(1)},${(plotBottom + 5).toFixed(1)} ${tk.tx.toFixed(1)},${(plotBottom + 12).toFixed(1)} ${tk.lx.toFixed(1)},${(tk.ly - 11).toFixed(1)}`}
                      fill="none"
                      stroke="#cbd5e1"
                      strokeWidth="1"
                    />
                  )}
                  <text
                    x={tk.lx}
                    y={tk.ly}
                    textAnchor="middle"
                    fill={tk.isHighlight ? "#dc2626" : "#334155"}
                    fontSize={isMobile ? "9.5" : "10.8"}
                    fontWeight={tk.isHighlight ? "600" : "400"}
                    className="font-mono-num"
                  >
                    {tk.label}
                  </text>
                </g>
              ))}
              <text
                x={plotLeft + plotW / 2}
                y={layout.height - 9}
                textAnchor="middle"
                fill="#64748b"
                fontSize={isMobile ? "10" : "11.5"}
                fontWeight="500"
              >
                Years Before Present ({windowLabel} · Compression p ={" "}
                {p.toFixed(2)})
              </text>
            </g>

            {/* Active Vertical Hover Guide Line */}
            <line
              x1={hoveredPoint ? hoveredPoint.x : 0}
              y1={plotTop}
              x2={hoveredPoint ? hoveredPoint.x : 0}
              y2={plotBottom}
              stroke="#94a3b8"
              strokeWidth="1.2"
              strokeDasharray="4,4"
              opacity={hoveredPoint ? 1 : 0}
            />

            {/* Clipped Curves & Markers Layer */}
            <g clipPath="url(#plot-clip)">
              {seriesPaths.map(({ trend, d, pts }) => (
                <g key={trend.id} data-trend-id={trend.id}>
                  <path
                    d={d}
                    fill="none"
                    stroke={trend.color}
                    strokeWidth="2.4"
                    strokeLinejoin="round"
                    strokeLinecap="round"
                  />
                  {pts.map((pt) => {
                    if (pt.pt.yearsBeforePresent > maxYbp * 1.001) return null;
                    const isActive =
                      hover?.trendId === trend.id &&
                      hover?.pointIndex === pt.pointIndex;
                    return (
                      <PlotSvgMarker
                        key={`${trend.id}::${pt.pointIndex}`}
                        shape={trend.marker}
                        cx={pt.x}
                        cy={pt.y}
                        color={trend.color}
                        isActive={isActive}
                      />
                    );
                  })}
                </g>
              ))}
            </g>

            {/* Transparent Interaction Overlay */}
            <rect
              x={plotLeft - 12}
              y={plotTop - 10}
              width={plotW + 24}
              height={plotH + 20}
              fill="transparent"
              className="cursor-crosshair touch-none"
              onMouseMove={(e) => pickPointAtClientCoords(e.clientX, e.clientY)}
              onClick={(e) => pickPointAtClientCoords(e.clientX, e.clientY)}
              onTouchStart={(e) => {
                if (e.touches.length > 0) {
                  pickPointAtClientCoords(
                    e.touches[0].clientX,
                    e.touches[0].clientY
                  );
                }
              }}
              onTouchMove={(e) => {
                if (e.touches.length > 0) {
                  pickPointAtClientCoords(
                    e.touches[0].clientX,
                    e.touches[0].clientY
                  );
                }
              }}
            />
          </svg>
        )}

        {/* Empty State Overlay */}
        {activeTrends.length === 0 && (
          <div className="absolute inset-0 flex flex-col items-center justify-center bg-white/90 rounded-xl p-6 text-center">
            <p className="text-sm font-semibold text-slate-700">
              No trends selected
            </p>
            <p className="text-xs text-slate-500 mt-1">
              Click any trend pill above or ask the AI Researcher to plot a new
              curve.
            </p>
          </div>
        )}

        {/* Floating Tooltip Card */}
        <div
          ref={tooltipRef}
          className={`tooltip-card absolute z-30 top-0 left-0 w-72 sm:w-80 bg-white/95 backdrop-blur-sm border border-slate-200/90 rounded-2xl shadow-xl p-3.5 text-left ${
            hoveredPoint ? "opacity-100" : "opacity-0"
          }`}
          style={{ transform: tooltipTransform }}
          aria-live="polite"
        >
          {hoveredPoint && tooltipStats && (
            <>
              <div className="flex items-start justify-between gap-2 mb-1.5">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span
                      className="w-2.5 h-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: hoveredPoint.trend.color }}
                    />
                    <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 truncate">
                      {hoveredPoint.trend.name}
                    </span>
                  </div>
                  <div className="text-sm font-semibold text-slate-900 leading-tight mt-0.5">
                    {hoveredPoint.pt.era || hoveredPoint.pt.timeLabel}
                  </div>
                </div>
                <span className="text-[11px] font-mono-num font-semibold px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 shrink-0">
                  {hoveredPoint.pt.timeLabel}
                </span>
              </div>

              <div className="text-xs font-medium text-slate-700 mb-2.5 pb-2 border-b border-slate-100">
                <span className="text-slate-400 font-normal">Milestone:</span>
                <span className="ml-1">{hoveredPoint.pt.milestone}</span>
              </div>

              <div className="grid grid-cols-2 gap-2 mb-2.5">
                <div className="bg-slate-50 rounded-xl p-2 border border-slate-100">
                  <div className="text-[10px] uppercase tracking-wider font-semibold text-slate-400">
                    Exact Value
                  </div>
                  <div className="text-xs sm:text-sm font-bold text-slate-900 mt-0.5 font-mono-num">
                    {formatValueHuman(
                      hoveredPoint.pt.value,
                      hoveredPoint.trend.shortUnit
                    )}
                  </div>
                  <div className="text-[10px] text-slate-500 font-mono-num">
                    {formatValueSci(
                      hoveredPoint.pt.value,
                      hoveredPoint.trend.unit
                    )}
                  </div>
                </div>
                <div className="bg-slate-50 rounded-xl p-2 border border-slate-100">
                  <div className="text-[10px] uppercase tracking-wider font-semibold text-slate-400">
                    Logarithmic Scale
                  </div>
                  <div className="text-xs font-bold text-slate-800 mt-0.5 font-mono-num">
                    {tooltipStats.logText}
                  </div>
                  <div className="text-[11px] font-semibold text-blue-700 font-mono-num">
                    {tooltipStats.oomText}
                  </div>
                </div>
              </div>

              {hoveredPoint.pt.note && (
                <div className="text-xs text-slate-600 leading-relaxed">
                  <span className="font-medium text-slate-700">Context:</span>{" "}
                  <span>{hoveredPoint.pt.note}</span>
                </div>
              )}

              {hoveredPoint.trend.sources &&
                hoveredPoint.trend.sources.length > 0 && (
                  <div className="mt-2 pt-2 border-t border-slate-100 text-[10px] text-blue-700 flex items-center gap-1 flex-wrap">
                    <span className="font-semibold uppercase tracking-wide text-slate-400">
                      Sources:
                    </span>
                    {hoveredPoint.trend.sources.slice(0, 2).map((s) => (
                      <span
                        key={s.url}
                        className="px-1.5 py-0.5 rounded bg-blue-50 border border-blue-100 truncate max-w-[125px]"
                      >
                        {s.title}
                      </span>
                    ))}
                  </div>
                )}
            </>
          )}
        </div>
      </div>

      {/* Dynamic Legend & Keyboard Hint */}
      <div className="mt-4 pt-3.5 border-t border-slate-100 flex flex-wrap items-center justify-center gap-x-6 gap-y-2 text-xs text-slate-700">
        {activeTrends.map((t) => {
          let axisTag = "";
          if (yMode === "dual") {
            if (t.id === leftTrendId) axisTag = " · Left Y";
            else if (t.id === rightTrendId) axisTag = " · Right Y";
            else axisTag = " · Auto-fit Log";
          } else if (yMode === "relative") {
            const firstV = t.points[0].value;
            const lastV = t.points[t.points.length - 1].value;
            const gain = Math.log10(lastV / firstV);
            axisTag = ` (${gain >= 0 ? "+" : ""}${gain.toFixed(1)} OoM)`;
          }

          return (
            <div key={t.id} className="inline-flex items-center gap-1.5">
              <MarkerIcon shape={t.marker} color={t.color} size={11} />
              <span className="font-medium text-slate-800">{t.name}</span>
              <span className="text-slate-400 font-mono-num text-[11px]">
                {t.shortUnit}
                {axisTag}
              </span>
            </div>
          );
        })}
      </div>

      <p className="mt-2.5 text-center text-[11px] text-slate-400">
        Hover or tap any curve to inspect milestones · Press{" "}
        <span className="font-mono-num text-slate-500">← / →</span> keys to step
        chronologically across visible points
      </p>
    </div>
  );
}
