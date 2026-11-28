import type { MarkerShape } from "../types/trend";

interface MarkerIconProps {
  shape: MarkerShape;
  color: string;
  size?: number;
}

export function MarkerIcon({ shape, color, size = 11 }: MarkerIconProps) {
  const s = size;
  const c = s / 2;

  return (
    <svg
      width={s}
      height={s}
      viewBox={`0 0 ${s} ${s}`}
      className="shrink-0"
      aria-hidden="true"
    >
      {shape === "diamond" && (
        <polygon
          points={`${c},1 ${s - 1},${c} ${c},${s - 1} 1,${c}`}
          fill={color}
        />
      )}
      {shape === "triangle" && (
        <polygon
          points={`${c},1 ${s - 1},${s - 1.5} 1,${s - 1.5}`}
          fill={color}
        />
      )}
      {shape === "square" && (
        <rect
          x={1.5}
          y={1.5}
          width={s - 3}
          height={s - 3}
          rx={1.2}
          fill={color}
        />
      )}
      {shape === "circle" && <circle cx={c} cy={c} r={c - 1.5} fill={color} />}
    </svg>
  );
}

interface PlotSvgMarkerProps {
  shape: MarkerShape;
  cx: number;
  cy: number;
  r?: number;
  color: string;
  isActive?: boolean;
}

export function PlotSvgMarker({
  shape,
  cx,
  cy,
  r = 4.8,
  color,
  isActive = false,
}: PlotSvgMarkerProps) {
  const strokeWidth = isActive ? 3.4 : 2.2;
  const filter = isActive ? "url(#pt-glow)" : undefined;

  if (shape === "diamond") {
    const d = r * 1.18;
    const points = `${cx.toFixed(2)},${(cy - d).toFixed(2)} ${(cx + d).toFixed(2)},${cy.toFixed(2)} ${cx.toFixed(2)},${(cy + d).toFixed(2)} ${(cx - d).toFixed(2)},${cy.toFixed(2)}`;
    return (
      <polygon
        points={points}
        fill="#ffffff"
        stroke={color}
        strokeWidth={strokeWidth}
        filter={filter}
      />
    );
  }

  if (shape === "triangle") {
    const h = r * 1.25;
    const w = r * 1.15;
    const points = `${cx.toFixed(2)},${(cy - h).toFixed(2)} ${(cx + w).toFixed(2)},${(cy + h * 0.78).toFixed(2)} ${(cx - w).toFixed(2)},${(cy + h * 0.78).toFixed(2)}`;
    return (
      <polygon
        points={points}
        fill="#ffffff"
        stroke={color}
        strokeWidth={strokeWidth}
        strokeLinejoin="round"
        filter={filter}
      />
    );
  }

  if (shape === "square") {
    const s = r * 1.75;
    return (
      <rect
        x={cx - s / 2}
        y={cy - s / 2}
        width={s}
        height={s}
        rx={1.6}
        fill="#ffffff"
        stroke={color}
        strokeWidth={strokeWidth}
        filter={filter}
      />
    );
  }

  return (
    <circle
      cx={cx}
      cy={cy}
      r={r}
      fill="#ffffff"
      stroke={color}
      strokeWidth={strokeWidth}
      filter={filter}
    />
  );
}
