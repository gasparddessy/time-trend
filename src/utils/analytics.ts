import { track } from "@vercel/analytics";

export type AnalyticsEventName =
  | "intro_completed"
  | "intro_skipped"
  | "story_opened"
  | "normal_view_toggled"
  | "share_clicked"
  | "video_exported"
  | "embed_copied"
  | "ai_story_generated"
  | "auto_fit_clicked"
  | "compare_suggestion_clicked"
  | "stories_gallery_opened"
  // Phase 7 additions
  | "mobile_share_sheet_opened"
  | "mobile_share_link"
  | "mobile_share_image"
  | "mobile_share_cancelled"
  | "mobile_share_fallback"
  | "why_log_replayed"
  | "adjust_opened"
  | "first_story_assigned"
  | "first_interaction"
  | "combo_recorded";

let currentStoryId = "weapons";

export function setAnalyticsStoryContext(storyId: string) {
  if (storyId) currentStoryId = storyId;
}

export function trackEvent(
  name: AnalyticsEventName,
  properties?: Record<string, string | number | boolean>
) {
  try {
    if (typeof window === "undefined") return;
    track(name, {
      storyId: currentStoryId,
      ...properties,
    });
  } catch {
    // Analytics must never throw or block UX
  }
}
