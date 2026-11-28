import type { RawTrendInput, Trend } from "../types/trend";

function escapeCsvCell(value: string | number): string {
  const str = String(value);
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function buildTrendsCsv(trends: Trend[]): string {
  const headers = [
    "trend_id",
    "trend_name",
    "unit",
    "short_unit",
    "years_before_present",
    "time_label",
    "era",
    "milestone",
    "value",
    "log10_value",
    "note",
  ];
  const rows = [headers.join(",")];

  for (const trend of trends) {
    for (const pt of trend.points) {
      rows.push(
        [
          trend.id,
          trend.name,
          trend.unit,
          trend.shortUnit,
          pt.yearsBeforePresent,
          pt.timeLabel,
          pt.era,
          pt.milestone,
          pt.value,
          Math.log10(Math.max(1e-12, pt.value)).toFixed(4),
          pt.note,
        ]
          .map(escapeCsvCell)
          .join(",")
      );
    }
  }

  return rows.join("\n");
}

export function buildTrendsJson(trends: Trend[]): string {
  const payload = {
    schema: "logscale_trends_v1",
    exportedAt: new Date().toISOString(),
    trends: trends.map((t) => ({
      name: t.name,
      unit: t.unit,
      shortUnit: t.shortUnit,
      description: t.description,
      points: t.points,
      ...(t.sources && t.sources.length > 0 ? { sources: t.sources } : {}),
    })),
  };
  return JSON.stringify(payload, null, 2);
}

export function parseImportedTrendsJson(jsonText: string): RawTrendInput[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonText);
  } catch {
    throw new Error("Invalid JSON file.");
  }

  let list: unknown[];
  if (Array.isArray(parsed)) {
    list = parsed;
  } else if (
    parsed &&
    typeof parsed === "object" &&
    Array.isArray((parsed as { trends?: unknown }).trends)
  ) {
    list = (parsed as { trends: unknown[] }).trends;
  } else if (
    parsed &&
    typeof parsed === "object" &&
    Array.isArray((parsed as { points?: unknown }).points)
  ) {
    list = [parsed];
  } else {
    throw new Error("JSON must contain a trend object or a trends array.");
  }

  const valid = list.filter(
    (item): item is RawTrendInput =>
      Boolean(
        item &&
          typeof item === "object" &&
          typeof (item as RawTrendInput).name === "string" &&
          Array.isArray((item as RawTrendInput).points)
      )
  );

  if (valid.length === 0) {
    throw new Error("No valid trends found in JSON file.");
  }

  return valid;
}

export function triggerDownload(
  content: string | Blob,
  filename: string,
  mimeType: string
) {
  const blob =
    content instanceof Blob ? content : new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function serializeSvgElement(svgEl: SVGSVGElement): {
  svgString: string;
  width: number;
  height: number;
} {
  const clone = svgEl.cloneNode(true) as SVGSVGElement;
  const vb = svgEl.viewBox.baseVal;
  const width = vb && vb.width ? vb.width : svgEl.clientWidth || 820;
  const height = vb && vb.height ? vb.height : svgEl.clientHeight || 450;

  clone.setAttribute("xmlns", "http://www.w3.org/2000/svg");
  clone.setAttribute("width", String(width));
  clone.setAttribute("height", String(height));

  // Embed background rect + font style so exported SVG/PNG renders crisply standalone
  const styleEl = document.createElementNS("http://www.w3.org/2000/svg", "style");
  styleEl.textContent = `
    text { font-family: Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; }
    .font-mono-num { font-family: 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, monospace; }
  `;
  clone.insertBefore(styleEl, clone.firstChild);

  const bgRect = document.createElementNS("http://www.w3.org/2000/svg", "rect");
  bgRect.setAttribute("x", "0");
  bgRect.setAttribute("y", "0");
  bgRect.setAttribute("width", String(width));
  bgRect.setAttribute("height", String(height));
  bgRect.setAttribute("fill", "#ffffff");
  clone.insertBefore(bgRect, styleEl.nextSibling);

  const serializer = new XMLSerializer();
  const svgString = serializer.serializeToString(clone);
  return { svgString, width, height };
}

export function exportChartAsSvg(
  svgEl: SVGSVGElement,
  filename = "humanity-curve-chart.svg"
) {
  const { svgString } = serializeSvgElement(svgEl);
  triggerDownload(svgString, filename, "image/svg+xml;charset=utf-8");
}

export async function exportChartAsPng(
  svgEl: SVGSVGElement,
  filename = "humanity-curve-chart.png"
): Promise<void> {
  const { svgString, width, height } = serializeSvgElement(svgEl);
  const scale = 2; // 2x Retina clarity
  const svgBlob = new Blob([svgString], {
    type: "image/svg+xml;charset=utf-8",
  });
  const url = URL.createObjectURL(svgBlob);

  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error("Failed to rasterize SVG chart."));
      image.src = url;
    });

    const canvas = document.createElement("canvas");
    canvas.width = Math.round(width * scale);
    canvas.height = Math.round(height * scale);
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas 2D context unavailable.");

    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.scale(scale, scale);
    ctx.drawImage(img, 0, 0, width, height);

    const pngBlob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (b) => (b ? resolve(b) : reject(new Error("PNG encoding failed."))),
        "image/png"
      );
    });

    triggerDownload(pngBlob, filename, "image/png");
  } finally {
    URL.revokeObjectURL(url);
  }
}
