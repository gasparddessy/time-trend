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
  | "combo_recorded"
  // Phase 8 additions
  | "carousel_advanced"
  | "carousel_paused"
  | "carousel_stopped"
  | "remix_clicked"
  | "surprise_me_clicked"
  | "lifetime_calculated"
  | "lifetime_shared"
  | "guess_game_started"
  | "guess_game_completed"
  | "guess_result_shared"
  | "gallery_tab_changed"
  // Phase 9 additions
  | "scroll_history_opened"
  | "scroll_history_completed"
  | "hook_style_selected"
  | "poll_draft_copied"
  | "classroom_mode_opened"
  | "classroom_printed"
  // Phase 15 additions
  | "chat_opened"
  | "chat_message"
  | "chat_action_offered"
  | "chat_action_confirmed";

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
