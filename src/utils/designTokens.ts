import type { StoryTheme } from "../types/trend";

export const EDITORIAL_TOKENS = {
  light: {
    bg: "#FFFFFF",
    surface: "#FFFFFF",
    subtleSurface: "#F8F9FA",
    textPrimary: "#14161A",
    textSecondary: "#5B616B",
    textMuted: "#767D88",
    rule: "#E6E8EB",
    gridRule: "#EEF0F2",
    accent: "#C2410C",
    accentHover: "#9A3412",
    secondaryCurve: "#A3A8AF",
    dataChecked: "#1F7A4D",
  },
  dark: {
    bg: "#0B0E14",
    surface: "#111622",
    subtleSurface: "#161C2B",
    textPrimary: "#F4F5F7",
    textSecondary: "#A3A8AF",
    textMuted: "#7E8591",
    rule: "#232938",
    gridRule: "#1A202E",
    accent: "#EA580C",
    accentHover: "#F97316",
    secondaryCurve: "#64748B",
    dataChecked: "#34D399",
  },
} as const;

export type EditorialPalette = (typeof EDITORIAL_TOKENS)["light"];

export function getEditorialPalette(theme: StoryTheme = "light") {
  return theme === "dark" ? EDITORIAL_TOKENS.dark : EDITORIAL_TOKENS.light;
}

/**
 * Part D calm colour rule: one accent colour (#C2410C) for the primary story curve,
 * neutral grey (#A3A8AF) for every secondary curve.
 */
export function getCalmSeriesColor(
  index: number,
  theme: StoryTheme = "light"
): string {
  const palette = getEditorialPalette(theme);
  return index === 0 ? palette.accent : palette.secondaryCurve;
}
