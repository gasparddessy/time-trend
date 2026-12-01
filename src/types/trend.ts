export type MarkerShape = "circle" | "diamond" | "triangle" | "square";

export type AxisMode = "multi" | "relative" | "normalized";

export type TimeWindowId = "full" | "holocene" | "modern" | "century";

export type ShareFormat = "portrait" | "story" | "landscape" | "square" | "og";

export type SharePlatform = "x" | "linkedin" | "instagram" | "threads";

export type StoryTheme = "dark" | "light";

export interface StoryInflection {
  /** Years-before-present coordinate of the vertical dashed inflection divider */
  ybp: number;
  /** Short editorial label shown beside the vertical divider (e.g. "AI formal-proof wave · Dec 2025") */
  label: string;
  /** Optional regime color shift: calm pre-inflection stroke -> accent post-inflection stroke */
  shiftRegimeColor?: boolean;
}

/**
 * Phase 17 Part E: One canonical key moment per story used everywhere —
 * X-axis highlight, dot, annotation label, timeline, and share image/video.
 */
export interface StoryKeyMoment {
  year: number;
  label: string;
  ybp: number;
  milestone: string;
}

export interface Story {
  id: string;
  presetId?: string;
  label: string;
  shortLabel: string;
  trendIds: string[];
  /** Primary story curve that receives burnt-vermilion accent (#C2410C), primary Y-axis & key-year highlight */
  accentTrendId?: string;
  pinnedTrendIds: string[];
  yOffsets: Record<string, number>;
  timeWindow: TimeWindowId;
  p: number;
  yMode: AxisMode;
  yRatio: number;
  /** Single canonical editorial headline for the card (Phase 17 Part B) */
  headline: string;
  /** Backwards-compatible mirror of `headline` for legacy links/components */
  hook: string;
  /** True when the headline is a visitor's personal opinion/quote (rendered with quote marks & attribution) */
  personalHeadline?: boolean;
  /** Optional display name for a visitor's personal headline (defaults to "Reader's take") */
  headlineAuthor?: string;
  /** Verified factual summary sentence shown inside the Sources sheet */
  factLine?: string;
  frameLine: string;
  pinnedCallouts?: string[];
  /** Optional vertical "Before / After" dashed inflection divider & regime color shift */
  inflection?: StoryInflection;
  /** Phase 17 Part E: Canonical key moment (axis highlight + dot + label + share) */
  keyMoment?: StoryKeyMoment;
  /** Show multi-milestone vertical leader stems directly on the primary curve */
  showMilestoneStems?: boolean;
  /** Subtle translucent area gradient beneath the primary curve */
  showAreaFill?: boolean;
  /** Optional scale override set via AI ("make it a normal chart" -> "linear", "log scale" -> "log") */
  scaleMode?: "auto" | "linear" | "log";
  theme: StoryTheme;
  showCredit: boolean;
  source?: "human" | "ai" | "template";
  /** Original story slug/id when created via Remix */
  remixedFrom?: string;
}

export interface GuessCardOverlay {
  trendId: string;
  cutoffYbp: number;
  guessPoints: Array<{ yearsBeforePresent: number; value: number }>;
  errorOom: number;
  direction: "under" | "over" | "spot_on";
  trueEndValue: number;
  guessEndValue: number;
}

export interface TimeWindowOption {
  id: TimeWindowId;
  label: string;
  shortLabel: string;
  maxYbp: number;
}

export interface SourceCitation {
  title: string;
  url: string;
  /** True when the domain is not blocked, but outside our verified academic/statistical allowlist */
  unverified?: boolean;
}

export interface MilestonePoint {
  yearsBeforePresent: number;
  timeLabel: string;
  era: string;
  milestone: string;
  value: number;
  note: string;
}

export type TrendStatus = "approved" | "pending" | "rejected";

export interface Trend {
  id: string;
  name: string;
  unit: string;
  shortUnit: string;
  description: string;
  color: string;
  marker: MarkerShape;
  isCustom: boolean;
  active: boolean;
  status?: TrendStatus;
  points: MilestonePoint[];
  sources?: SourceCitation[];
}

export interface RawMilestoneInput {
  yearsBeforePresent: number | string;
  timeLabel?: string;
  era?: string;
  milestone?: string;
  value: number | string;
  note?: string;
}

export interface RawTrendInput {
  name: string;
  unit?: string;
  shortUnit?: string;
  description?: string;
  points: RawMilestoneInput[];
  sources?: SourceCitation[];
}

export interface ChartLayout {
  width: number;
  height: number;
  padLeft: number;
  padRight: number;
  padTop: number;
  padBottom: number;
  railWidth: number;
}

export interface RenderedPoint {
  trendId: string;
  pointIndex: number;
  x: number;
  y: number;
  trend: Trend;
  pt: MilestonePoint;
}

export interface HoverSelection {
  trendId: string;
  pointIndex: number;
}

export type AiRequestMode = "new_card" | "edit_card" | "add";

export interface CardPatch {
  replaceAllTrends?: boolean;
  removeTrendIds?: string[];
  addExistingTrendIds?: string[];
  addNewTrends?: RawTrendInput[];
  savedNewTrends?: Trend[];
  heroTrendId?: string;
  timeWindow?: TimeWindowId;
  yMode?: AxisMode;
  scaleMode?: "auto" | "linear" | "log";
  theme?: StoryTheme;
  hook?: string | null;
  headline?: string | null;
  personalHeadline?: boolean;
  headlineAuthor?: string | null;
  autoFit?: boolean;
  /** True when the user edited the card or applied their own opinion headline (never credits Gaspard) */
  isVisitorVersion?: boolean;
}

export interface AiSuggestedAction {
  label: string;
  kind: "prompt" | "autofit" | "open_share";
  prompt?: string;
  mode?: AiRequestMode;
}

export interface SavedCard {
  id: string;
  savedAt: string;
  story: Story;
}

export interface ChatTurn {
  role: "user" | "model";
  text: string;
}

export interface ChatUiMessage {
  id: string;
  role: "user" | "model";
  text: string;
  title?: string;
  addedTrend?: Trend;
  addedTrends?: Trend[];
  existingTrend?: Trend;
  isDuplicate?: boolean;
  persistedToDb?: boolean;
  replaceActive?: boolean;
  suggestedHook?: string;
  suggestedHeadline?: string;
  suggestedActions?: AiSuggestedAction[];
  sources?: SourceCitation[];
  patchSummary?: string;
  canUndo?: boolean;
  isError?: boolean;
}

export interface ResearchTrendApiResponse {
  replyText: string;
  addedTrend?: RawTrendInput;
  addedTrends?: RawTrendInput[];
  savedTrend?: Trend;
  savedTrends?: Trend[];
  existingTrend?: Trend;
  existingTrends?: Trend[];
  cardPatch?: CardPatch;
  patchSummary?: string;
  isDuplicate?: boolean;
  persistedToDb?: boolean;
  replaceActive?: boolean;
  suggestedHook?: string;
  suggestedHeadline?: string;
  suggestedActions?: AiSuggestedAction[];
  dbWarning?: string;
  sources?: SourceCitation[];
  grounded?: boolean;
  model?: string;
  error?: string;
  code?: string;
}
