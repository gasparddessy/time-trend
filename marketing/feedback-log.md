# Community Feedback, Dataset Requests & Performance Log

> Maintained by the Grok bot under the autonomous process in `PROCESS.md`. Lessons that should outlive a single week also go in `LEARNINGS.md`. Reviewed weekly by `@GaspardBelgium`. Never store private personal info. Log public X handles, post links, and actionable feedback only. Do not invent metrics.

---

## 1. Requested Datasets & Curve Pairings

| Date (UTC) | X Handle | Requested Metric / Pairing | Source Mentioned | Priority | Status |
| --- | --- | --- | --- | --- | --- |
| _YYYY-MM-DD_ | _@example_ | _e.g., Global life expectancy vs. weapon power_ | _OWID_ | _Medium_ | _Open_ |

---

## 2. Data Accuracy Flags & Corrections

| Date (UTC) | X Handle | Dataset / Milestone | User Note & Citation | Priority | Resolution |
| --- | --- | --- | --- | --- | --- |
| _YYYY-MM-DD_ | _@example_ | _e.g., Voyager 1 distance_ | _NASA JPL live counter_ | _High_ | _Pending review_ |

---

## 3. Product Feedback & Bug Reports

| Date (UTC) | X Handle | Category (`Bug` / `UX` / `Feature`) | Summary | Device / Browser | Status |
| --- | --- | --- | --- | --- | --- |
| _YYYY-MM-DD_ | _@example_ | _UX_ | _e.g., Request for CSV download on mobile_ | _iOS Safari_ | _Open_ |

---

## 4. Weekly X Post Performance Retrospective

Track 48-hour metrics per post to identify winning stories, formats (`card_4x5`, `video_9x16`, `poll`, `interactive_challenge`), and hook styles (`shocking`, `optimistic`, `contrarian`):

| Post ID | Date | Story | Format | Hook Style | Impressions | Bookmarks | Replies | Link Clicks | Takeaways |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `day01_s1` | 2026-11-29 | `weapons` | `card_4x5` | `shocking` | — | — | — | — | Live via Share Studio. Queue file still `pending`. See section 5. |
| `day01_s2` | _TBD_ | `weapons` | `video_9x16` | `contrarian` | — | — | — | — | — |

`day01_s1` is live (29 Nov 2026 Share Studio). The 48-hour readout is not in this table yet. Leave impressions, bookmarks, replies, and link clicks as `—` until that readout. [posts-queue.json](./posts-queue.json) still shows `day01_s1` as `pending`. Record it as `published` with the URL in section 5. Do not post it again.

---

## 5. Operations log (actions and blockers)

What the autonomous run actually did. One row per publish, failed attempt, or sweep that needs a record. Metrics stay in section 4. Lessons stay in `LEARNINGS.md`.

| Date (UTC) | Action | Post ID | Result | Notes |
| --- | --- | --- | --- | --- |
| 2026-11-28 | Autonomy decision (Asia/Singapore). Run the queue and comment sweeps without waiting. Ping `@GaspardBelgium` only when blocked or when recommending an improvement. | — | Recorded. All 28 posts still `pending`. | Process: `PROCESS.md`. |
| 2026-11-28 | Upload Day 1 morning card to X, after the `08:30–09:30 UTC` window, same evening. | `day01_s1` | Blocked. Not live. | Asset `marketing/assets/cards/3_weapons_x.png` (`weapons`, 4:5). X returned client-forbidden / billing-scope-missing (`developer.billing.write`). No Reply #1. No metrics. Queue `status` stays `pending`. |
| 2026-11-29 | Share Studio Weapons post on X as `@GaspardBelgium`. | `day01_s1` | Live. Queue file still `pending`. | https://x.com/GaspardBelgium/status/2126862846697107579 matches `day01_s1`. Main post already contains `https://www.hucurve.com/s/weapons?utm_source=x&utm_medium=social`. No second link reply unless Gaspard asks. Record `status` as `published` with that URL. Do not post again. This row does not change `posts-queue.json`. |
| 2026-11-30 | Cadence change (Asia/Singapore). One X post a day as `@GaspardBelgium`. Evening X post routine deleted. Morning routine renamed to the daily X post. | — | Recorded. Routine still paused. Posting has not resumed. | Window unchanged: `08:30–09:30 UTC` / `16:30–17:30 SGT`. Next `pending` item in queue order, `morning` or `evening`. At most one item per Singapore calendar day. X only. Image posts use Share Studio. Process: `PROCESS.md`. |
