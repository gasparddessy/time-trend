# Humanity Curve X marketing: learnings

Dated lessons from the autonomous run. Actions, community feedback, and measured results stay in [feedback-log.md](./feedback-log.md). The daily loop is [PROCESS.md](./PROCESS.md).

Add an entry when a step is blocked, when a 48-hour readout should change what we do next, or when a Sunday digest recommends a queue change. Do not invent impressions, bookmarks, replies, or clicks. If a post is not live, say so and stop.

---

## 2026-11-28 — Autonomy starts. First post is not live.

**Decision (Asia/Singapore).** Gaspard Dessy asked the Hucurve Grok Bot to run X marketing fully autonomously: execute the 2-posts-per-day queue and the comment sweeps without waiting on him, track actions and performance, recommend improvements, and keep `marketing/` updated with process, results, and learning. Ping `@GaspardBelgium` only when something is blocked or when recommending an improvement.

**Queue at the decision.** All 28 posts in [posts-queue.json](./posts-queue.json) were `pending`. The next item was `day01_s1` (Day 1 morning, story `weapons`, 4:5 card, `marketing/assets/cards/3_weapons_x.png`).

**What happened.** The official morning window (`08:30–09:30 UTC`) had already passed. The same-evening attempt to upload that card to X failed. The error was client-forbidden / billing-scope-missing (`developer.billing.write`). The post is not live. Reply #1 was not sent. There are no impressions, bookmarks, replies, or link clicks for `day01_s1`.

**Lesson.** A missing X billing scope (`developer.billing.write`) stops the media upload. Do not replace the card with a text-only post, and do not mark the queue item `published` after a failed upload. Leave `day01_s1` as `pending`, log the attempt, and treat the failed upload as a blocker for `@GaspardBelgium`.

**Later.** The 30 Nov 2026 lesson below records the Share Studio post. `day01_s1` is live. Do not post it again. This entry stays as the history of the failed API upload.

**Safety in force.** Quote only [FACT_SHEET.md](./FACT_SHEET.md). Credit `@GaspardBelgium`. Do not publish `#4 Compute` (`compute`) while it is on the Do-Not-Publish list. No URL in the main post. The UTM link goes in the immediate reply.

---

## 2026-11-30 — One X post a day. The daily routine is still paused.

**Decision (Asia/Singapore).** Gaspard Dessy changed posting to one post a day on X as `@GaspardBelgium`. The evening X post routine was deleted. The morning routine is now the daily X post. The window is unchanged: `08:30–09:30 UTC` / `16:30–17:30 SGT`. The routine is still paused. Posting has not resumed.

**How the one post is chosen.** Take the next `pending` item in [posts-queue.json](./posts-queue.json) order. `slot` may be `morning` or `evening`. Do not skip a former evening item. At most one queue item per calendar day (Asia/Singapore). X only. Instagram, LinkedIn, and Threads are not in this daily cadence.

**`day01_s1` is already live. The queue file still says `pending`.** On 29 Nov 2026 Share Studio published the Weapons post: https://x.com/GaspardBelgium/status/2126862846697107579. It matches `day01_s1`. The main post already contains `https://www.hucurve.com/s/weapons?utm_source=x&utm_medium=social`. Do not add a second link reply unless Gaspard asks. Record `day01_s1` as `published` with that URL. Do not post it again. This lesson does not change `posts-queue.json`.

**Image path.** Since 29 Nov 2026, an image post goes through hucurve.com Share Studio in the browser, logged in as `@GaspardBelgium`.

**Unchanged.** Comment sweeps stay 3× a day. 48-hour metrics, the Sunday digest, [FACT_SHEET.md](./FACT_SHEET.md) accuracy, and credit `@GaspardBelgium` stay. Do not publish `#4 Compute` (`compute`) while it is on the Do-Not-Publish list. Poll `answer_reply` is still 8–12 hours later, or when the poll closes.
