import { yearsSinceYear } from "../data/builtinTrends";
import type { ChartLayout } from "../types/trend";
import { xScale } from "./scales";

export interface EraBandRect {
  id: "stone_age" | "farming" | "industrial" | "digital";
  label: string;
  x1: number;
  x2: number;
  width: number;
  fillDark: string;
  fillLight: string;
}

const ERA_DEFS: ReadonlyArray<{
  id: EraBandRect["id"];
  label: string;
  startYbp: number;
  endYbp: number;
  fillDark: string;
  fillLight: string;
}> = [
  {
    id: "stone_age",
    label: "Stone Age",
    startYbp: 2_000_000,
    endYbp: 10_000,
    fillDark: "rgba(148, 163, 184, 0.035)",
    fillLight: "rgba(100, 116, 139, 0.05)",
  },
  {
    id: "farming",
    label: "Farming",
    startYbp: 10_000,
    endYbp: yearsSinceYear(1800),
    fillDark: "rgba(52, 211, 153, 0.03)",
    fillLight: "rgba(16, 185, 129, 0.05)",
  },
  {
    id: "industrial",
    label: "Industrial",
    startYbp: yearsSinceYear(1800),
    endYbp: yearsSinceYear(1970),
    fillDark: "rgba(251, 191, 36, 0.035)",
    fillLight: "rgba(245, 158, 11, 0.06)",
  },
  {
    id: "digital",
    label: "Digital",
    startYbp: yearsSinceYear(1970),
    endYbp: 1,
    fillDark: "rgba(56, 189, 248, 0.04)",
    fillLight: "rgba(14, 165, 233, 0.055)",
  },
];

/**
 * Computes faint, strictly-clipped background era bands (Stone Age, Farming, Industrial, Digital)
 * behind any Humanity Curve chart or Share Card.
 */
export function computeEraBands(
  p: number,
  layout: ChartLayout,
  maxYbp: number
): EraBandRect[] {
  const plotLeft = layout.padLeft;
  const plotRight = layout.width - layout.padRight;
  const out: EraBandRect[] = [];

  for (const era of ERA_DEFS) {
    if (era.endYbp >= maxYbp) continue;
    const clampedStart = Math.min(maxYbp, era.startYbp);
    const clampedEnd = Math.max(1, era.endYbp);
    const x1 = Math.max(plotLeft, xScale(clampedStart, p, layout, maxYbp));
    const x2 = Math.min(plotRight, xScale(clampedEnd, p, layout, maxYbp));
    const width = x2 - x1;
    if (width >= 10) {
      out.push({
        id: era.id,
        label: era.label,
        x1,
        x2,
        width,
        fillDark: era.fillDark,
        fillLight: era.fillLight,
      });
    }
  }
  return out;
}
