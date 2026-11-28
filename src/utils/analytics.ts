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
  | "stories_gallery_opened";

export function trackEvent(
  name: AnalyticsEventName,
  properties?: Record<string, string | number | boolean>
) {
  try {
    if (typeof window === "undefined") return;
    track(name, properties);
  } catch {
    // Analytics must never throw or block UX
  }
}
