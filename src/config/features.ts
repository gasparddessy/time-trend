/**
 * Phase 17 ("Simple, animated, working") feature flags.
 *
 * Guardrail: "Hide, don't delete." Removed/legacy UI surfaces live behind flags
 * that default to `false`, keeping underlying data, routes, and APIs intact so
 * Gaspard can re-enable any surface later without rebuilding it.
 */
export const FEATURES = {
  /** Hope/Worry, "What's your take?", takes list, take composer, hero quote, featured carousel slides */
  communityTakes: false,
  /** Contextual "Improve in one tap" chips on the card screen */
  oneTapAiChips: false,
  /** "Continue: <story>" pill under the progress bar */
  continueChip: false,
  /** Linear / Log ×10 toggle, "Log scale (×10) · Log time" badge, and dark/animate pills above chart */
  scaleToggleAndBadge: false,
  /** "Make main", "MAIN" tag, and "×" buttons inside the legend */
  legendControls: false,
  /** 1/23 counter, segmented progress dots, and Play/Pause pill (replaced by thin progress line) */
  carouselDotsAndCounter: false,
  /** "More" sheet (Play: Why log / Your lifetime / Guess the curve / Scroll history, Adjust, Suggest improvement) */
  moreSheet: false,
  /** Visible Classroom mode and Embed controls (routes remain functional) */
  classroomAndEmbedUi: false,
  /** "Curve of the Week" badge pill on the card (Curve of the Week still picks the opening card) */
  curveOfTheWeekBadge: false,
  /** Dark theme panels (Phase 17 design tokens: pure light #FFFFFF only) */
  darkTheme: false,
  /** Extra menu links ("Scroll through history", "How it works", "Appearance", "Reset view") */
  extendedMenu: false,
  /** Inline click-to-edit header box (Edit with AI is the sole way to edit cards) */
  inlineHeaderEdit: false,
} as const;

export type FeatureFlagName = keyof typeof FEATURES;
