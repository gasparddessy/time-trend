import type { IncomingMessage, ServerResponse } from "node:http";
import storyPageHandler from "./story-page.js";

/**
 * WP14.1: Retired legacy redirect route; delegates directly to `/api/story-page`
 * so `/s/<slug>` serves the real app with HTTP 200 (and 302 to `/` only for unknown slugs).
 */
export default async function handler(
  req: IncomingMessage,
  res: ServerResponse
) {
  return storyPageHandler(req, res);
}
