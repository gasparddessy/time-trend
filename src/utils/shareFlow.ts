import type { Story } from "../types/trend";
import { buildStoryShareUrl } from "./urlState";

export type InAppBrowserName =
  | "instagram"
  | "facebook"
  | "linkedin"
  | "x"
  | null;

/**
 * Detects restricted social in-app webviews (Instagram, Facebook, LinkedIn, X/Twitter)
 * where `navigator.share({ files })` or blob downloads often fail silently.
 */
export function detectInAppBrowser(userAgent: string): InAppBrowserName {
  const ua = userAgent || "";
  if (/Instagram/i.test(ua)) return "instagram";
  if (/FBAN|FBAV|FB_IAB|Messenger/i.test(ua)) return "facebook";
  if (/LinkedInApp/i.test(ua)) return "linkedin";
  if (/Twitter|TwitterAndroid/i.test(ua)) return "x";
  return null;
}

export type ShareErrorKind = "abort" | "not_allowed" | "unsupported" | "other";

export function classifyShareError(err: unknown): ShareErrorKind {
  if (!err || typeof err !== "object") return "other";
  const name = "name" in err ? String((err as { name?: unknown }).name) : "";
  if (name === "AbortError") return "abort";
  if (name === "NotAllowedError") return "not_allowed";
  if (name === "TypeError" || name === "NotSupportedError") return "unsupported";
  return "other";
}

/**
 * Builds the exact payload for "Send link" (WhatsApp, iMessage, Telegram):
 * `{ title, text, url }` only — never mixes a file attachment.
 */
export function buildNativeLinkSharePayload(story: Story): {
  title: string;
  text: string;
  url: string;
} {
  const url = buildStoryShareUrl(story, {
    includeCustomText: !story.presetId,
    utmSource: "share_link",
    utmMedium: "native",
  });
  return {
    title: story.hook,
    text: story.hook,
    url,
  };
}

/**
 * Builds the exact payload for "Post image" (Instagram, LinkedIn, X feeds):
 * `{ files: [png], text: captionWithLink }` ONLY — NO separate `url` key,
 * so social apps don't duplicate the link or drop the image.
 */
export function buildNativeImageSharePayload(
  story: Story,
  file: File
): {
  files: File[];
  text: string;
} {
  const url = buildStoryShareUrl(story, {
    includeCustomText: !story.presetId,
    utmSource: "share_image",
    utmMedium: "native",
  });
  return {
    files: [file],
    text: `${story.hook}\n\n${url}`,
  };
}
