# Humanity Curve X marketing: autonomous process

Humanity Curve X marketing runs on its own. The Hucurve Grok Bot executes the queue, the comment sweeps, and the measurement loop without waiting for a go-ahead. This file is the operating process. Voice, credit, accuracy, and the Do-Not-Publish list stay in [GROK_BOT_INSTRUCTIONS.md](./GROK_BOT_INSTRUCTIONS.md).

GitHub is the running log. Process, results, and learning are committed back to `marketing/` on `gasparddessy/time-trend`.

---

## Decision (28 Nov 2026, Asia/Singapore)

Gaspard Dessy asked the Hucurve Grok Bot to run marketing fully autonomously:

- Execute the 2-posts-per-day queue.
- Run the comment sweeps.
- Track actions and performance.
- Recommend improvements.
- Keep this folder updated with process, results, and learning.

Ping `@GaspardBelgium` only when something is blocked, or when recommending an improvement. Routine posts, replies, and metric rows do not need a ping.

**Start of queue on that date.** All **28** posts in [posts-queue.json](./posts-queue.json) were `pending`. None were live.

**First post, not live.** Next item is `day01_s1` (Day 1 morning, story `weapons`, format `card_4x5`, asset `marketing/assets/cards/3_weapons_x.png`). The official morning window (`08:30–09:30 UTC`) had passed. A same-evening attempt to upload that card to X failed with client-forbidden / billing-scope-missing (`developer.billing.write`). No main post, no Reply #1, no metrics. `day01_s1` stays `pending` until a real publish succeeds. The lesson is in [LEARNINGS.md](./LEARNINGS.md). The attempt is in [feedback-log.md](./feedback-log.md). The 30 Nov 2026 decision below records the later Share Studio post.

---

## Decision (30 Nov 2026, Asia/Singapore)

Gaspard Dessy changed posting to **one post a day on X** as `@GaspardBelgium`. The evening post is gone. This decision replaces the 2-posts-per-day line in the 28 Nov decision. Sweeps, measurement, and safety stay as they were.

What already changed outside this folder:

- The Hucurve bot's evening X post routine was deleted.
- The morning routine was renamed to the daily X post. The schedule is unchanged: every day around `16:30 SGT` / `08:30 UTC` (window `08:30–09:30 UTC` / `16:30–17:30 SGT`). The routine is still **paused**. Posting has not resumed.
- Each day it runs, it takes the next `pending` item in [posts-queue.json](./posts-queue.json) order. `slot` may be `morning` or `evening`. Former evening items stay in the queue. At most one queue item per calendar day (Asia/Singapore).
- X only. Instagram, LinkedIn, and Threads are not in this daily cadence.
- Preferred image-post path since 29 Nov 2026: hucurve.com Share Studio in the browser, logged in as `@GaspardBelgium`.

The `cadence` object in [posts-queue.json](./posts-queue.json) still says `posts_per_day` `2` and still names an evening window. This decision is the live rule. This pull request does not edit that file.

**Queue note for `day01_s1` (do not post it again).** On 29 Nov 2026 the Share Studio Weapons post went out: https://x.com/GaspardBelgium/status/2126862846697107579. It matches `day01_s1` (story `weapons`, card `marketing/assets/cards/3_weapons_x.png`). The live main post already contains the story URL `https://www.hucurve.com/s/weapons?utm_source=x&utm_medium=social`. Do not add a second link reply unless Gaspard asks. [posts-queue.json](./posts-queue.json) still shows `day01_s1` as `pending`. Record that item as `published` with that URL. Do not post it again. This pull request does not change the queue `status`.

---

## Source of truth

Read these before every post or reply. Do not invent a parallel copy deck.

| File | Use |
| --- | --- |
| [GROK_BOT_INSTRUCTIONS.md](./GROK_BOT_INSTRUCTIONS.md) | Voice, credit, accuracy, Do-Not-Publish, reply limits. |
| [posts-queue.json](./posts-queue.json) | The 28-post queue: copy, assets, polls, UTM replies, `status`. |
| [FACT_SHEET.md](./FACT_SHEET.md) | The only numbers, years, and multipliers that may be quoted. |
| [REPLY_PLAYBOOK.md](./REPLY_PLAYBOOK.md) | Reply shapes. Vary the wording. Do not paste the same paragraph all day. |
| [feedback-log.md](./feedback-log.md) | Actions, community feedback, and 48-hour metrics. |
| [LEARNINGS.md](./LEARNINGS.md) | Dated lessons. Recommendations land here and in the Sunday digest. |
| `assets/cards/`, `assets/videos/` | Media named by each post's `asset_path`. |

On a successful publish, update only that item's `status` to `published`. Record the public post URL in [feedback-log.md](./feedback-log.md). Do not edit `post_text`, `reply_text`, `answer_reply`, poll options, or asset paths. Do not change [FACT_SHEET.md](./FACT_SHEET.md) numbers or [REPLY_PLAYBOOK.md](./REPLY_PLAYBOOK.md) answers. A recommended queue change waits until `@GaspardBelgium` accepts it.

---

## Daily posts

One post a day on X as `@GaspardBelgium`. The daily X post routine is still paused. When it runs, take the next `pending` item in [posts-queue.json](./posts-queue.json) order. Publish that item whether `slot` is `morning` or `evening`. At most one queue item per calendar day (Asia/Singapore).

| Post | Window | What to publish |
| --- | --- | --- |
| Daily X post | `08:30–09:30 UTC` (`16:30–17:30 SGT`), around `16:30 SGT` / `08:30 UTC` | Next `pending` item in queue order. |

A missed day does not add a second post on the next day. If the window is missed and that Singapore calendar day has no queue post yet, the same one item can go out later that day once the blocker is gone. Do not pull a later queue item forward. `day01_s1` is already live. Record it as `published` before taking the next pending item. See the 30 Nov decision.

### Main post

- Use `post_text` as written.
- No URL in the main post.
- Attach the exact `asset_path` (`1080×1350` PNG or `1080×1920` MP4) unless `format` is `poll`.
- Keep the credit on the card: `hucurve.com` and `@GaspardBelgium`. No company name on the X image.

### Image posts

Since 29 Nov 2026, publish an image post from hucurve.com Share Studio in the browser, logged in as `@GaspardBelgium`, not the X API.

### Immediate Reply #1

Within 15–30 seconds, reply to the main post with `reply_text`. That reply carries the `hucurve.com` URL and its UTM parameters (`utm_source=x&utm_medium=grok_bot&utm_campaign=<post_id>`).

If the live main post already contains the story URL, do not add a second link reply unless Gaspard asks. The 29 Nov Weapons post is in that state.

### Poll follow-up

For `format: "poll"`, post `answer_reply` 8–12 hours later, or as soon as the poll closes if that is sooner. The answer uses the verified numbers already in the queue and in [FACT_SHEET.md](./FACT_SHEET.md).

### If the publish fails

- Leave `status` as `pending`.
- Do not send a text-only stand-in when the item requires media.
- Log the attempt in [feedback-log.md](./feedback-log.md) (what was tried, the error, that nothing is live).
- If the same step fails again, or the fix needs access you do not have, ping `@GaspardBelgium` and stop that day's post. `day01_s1` is already live via Share Studio. Do not upload it again. Record the queue `status` as `published` with the URL in the 30 Nov decision.

---

## Comment sweeps (3× a day)

Three sweeps on waking hours, inside the existing 3–4× routine. The count is unchanged.

1. After the daily X post (`08:30–09:30 UTC`).
2. Once around `12:00 UTC`.
3. Once around `15:30–17:00 UTC`.

The `15:30–17:00 UTC` pass is a comment sweep. It does not publish a post.

On each sweep, read mentions and replies on recent posts. Answer from [REPLY_PLAYBOOK.md](./REPLY_PLAYBOOK.md) and [FACT_SHEET.md](./FACT_SHEET.md). Log dataset requests, corrections, and bugs in [feedback-log.md](./feedback-log.md). Stay at or under 15–20 outbound replies an hour. Do not DM anyone. Do not reply to unrelated viral threads. Ignore bad-faith insults.

A data-accuracy challenge is logged at `Priority: High` and flagged to `@GaspardBelgium`. That flag is a blocker ping, not a rewrite of the fact sheet.

---

## 48-hour metrics

48 hours after a post is live, write what X actually reports into section 4 of [feedback-log.md](./feedback-log.md):

- Impressions
- Bookmarks
- Replies
- Link clicks
- One-line takeaway (story, format, `hook_style`)

If X does not show a number, leave the cell as `—` and say so. Do not estimate. Posts that never went live stay blank. `day01_s1` is live (29 Nov 2026). A 48-hour readout is not in this log yet, so those cells stay `—`.

---

## Sunday digest

Every Sunday, compile the short digest already defined in [GROK_BOT_INSTRUCTIONS.md](./GROK_BOT_INSTRUCTIONS.md) and append it to [feedback-log.md](./feedback-log.md):

1. Top 3 posts by bookmarks and replies, and which `hook_style` won.
2. Top 3 requested datasets or curve pairings.
3. Data-accuracy challenges or bugs that need a fix.
4. Recommended adjustments to the next queue.

Recommendations are proposals. They do not change queue copy, fact-sheet numbers, or playbook answers until `@GaspardBelgium` accepts them. Ping him with the digest when it contains a recommendation or a blocker. If a week has no live posts, the digest says that, and it does not invent a ranking.

A lesson that should outlive the week also gets a dated entry in [LEARNINGS.md](./LEARNINGS.md).

---

## What gets committed

Commit back to `marketing/` on `main` via the usual pull request:

- A publish, a failed attempt, or a sweep that produced feedback: [feedback-log.md](./feedback-log.md), and `status` only when the post is live.
- A 48-hour readout: the performance table in [feedback-log.md](./feedback-log.md).
- A Sunday digest: [feedback-log.md](./feedback-log.md), plus [LEARNINGS.md](./LEARNINGS.md) when there is a lesson.
- A change to how the loop runs: this file.

Do not commit passwords, keys, or tokens. Do not put private personal data in the log. Public X handles, post URLs, and the feedback itself are enough.

---

## Safety (unchanged)

These rules are defined in [GROK_BOT_INSTRUCTIONS.md](./GROK_BOT_INSTRUCTIONS.md) and [FACT_SHEET.md](./FACT_SHEET.md). Autonomy does not relax them.

- Quote only numbers that appear in [FACT_SHEET.md](./FACT_SHEET.md) or on the live dataset at `hucurve.com`.
- Credit `@GaspardBelgium`. Company name only when someone asks who built this, and only with the exact line in the instructions.
- Never publish `#4 Compute` (`compute`) while it is on the Do-Not-Publish list.
- No URL in the main post. The UTM link goes in Reply #1.
