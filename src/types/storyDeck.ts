import type { AxisMode, TimeWindowId } from "./trend";

export type StoryDeckTextTone = "context" | "hope" | "reflection";

export interface StoryDeckChartSlide {
  id: string;
  kind: "chart";
  /** Optional curated story preset id to inherit verified keyMoment & factLine */
  storyId?: string;
  trendIds: string[];
  headline: string;
  timeWindow: TimeWindowId;
  yMode: AxisMode;
  scaleMode?: "auto" | "linear" | "log";
  p?: number;
  /** Play duration in ms (defaults to 6000ms matching cardTimeline) */
  durationMs?: number;
}

export interface StoryDeckTextSlide {
  id: string;
  kind: "text";
  eyebrow?: string;
  headline: string;
  body?: string;
  tone?: StoryDeckTextTone;
  authorName?: string;
  /** Hold duration in ms (defaults to 4200ms) */
  durationMs?: number;
}

export type StoryDeckSlide = StoryDeckChartSlide | StoryDeckTextSlide;

export interface StoryDeck {
  id: string;
  slug: string;
  title: string;
  subtitle: string;
  theme: "light";
  showCredit: boolean;
  source: "curated" | "ai";
  authorName?: string;
  slides: StoryDeckSlide[];
}

export interface StoryDeckAiResponse {
  replyText: string;
  patchSummary?: string;
  deck?: StoryDeck;
  activeSlideIndex?: number;
  suggestedPrompts?: string[];
  error?: string;
}
