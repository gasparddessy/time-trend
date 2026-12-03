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
| `day01_s1` | _TBD_ | `weapons` | `card_4x5` | `shocking` | — | — | — | — | Not live. See section 5. |
| `day01_s2` | _TBD_ | `weapons` | `video_9x16` | `contrarian` | — | — | — | — | — |
| `native_share_energy` | 2026-11-28 | `energy` | native share image (not a queue item) | — | 7 | 0 | 0 | — | 48h readout 2026-11-30 09:52 UTC. Unofficial post https://x.com/GaspardBelgium/status/2126609263972032640 (17:28 Asia/Singapore, 28 Nov). 0 likes, 0 reposts, 0 quotes. Link clicks not reported by the X tools used (organic/non-public metrics unauthorized). |
| `native_share_weapons` | 2026-11-28 | `weapons` | native share image (not a queue item) | — | 6 | 0 | 0 | — | 48h readout 2026-11-30 09:52 UTC. Unofficial post https://x.com/GaspardBelgium/status/2126609422562808243 (17:29 Asia/Singapore, 28 Nov). 0 likes, 0 reposts, 0 quotes. Link clicks not reported by the X tools used. |
| `native_share_studio_weapons` | 2026-11-29 | `weapons` | Share Studio image (not a queue item) | — | 6 | 0 | 0 | — | 48h readout 2026-12-01 09:54 UTC. Unofficial post https://x.com/GaspardBelgium/status/2126862846697107579 (10:16 Asia/Singapore / 09:16 Asia/Jakarta, 29 Nov). 0 likes, 0 reposts, 0 quotes. Link clicks not reported by the X tools used (organic/non-public metrics unauthorized). |

`day01_s1` has not been published. Leave impressions, bookmarks, replies, and link clicks blank until X reports them for a live post.

The three `native_share_*` rows are unofficial Share-image posts, not official queue items. Share Studio weapons post metrics are recorded in the row above.

---

## 5. Operations log (actions and blockers)

What the autonomous run actually did. One row per publish, failed attempt, or sweep that needs a record. Metrics stay in section 4. Lessons stay in `LEARNINGS.md`.

| Date (UTC) | Action | Post ID | Result | Notes |
| --- | --- | --- | --- | --- |
| 2026-11-28 | Autonomy decision (Asia/Singapore). Run the queue and comment sweeps without waiting. Ping `@GaspardBelgium` only when blocked or when recommending an improvement. | — | Recorded. All 28 posts still `pending`. | Process: `PROCESS.md`. |
| 2026-11-28 | Upload Day 1 morning card to X, after the `08:30–09:30 UTC` window, same evening. | `day01_s1` | Blocked. Not live. | Asset `marketing/assets/cards/3_weapons_x.png` (`weapons`, 4:5). X returned client-forbidden / billing-scope-missing (`developer.billing.write`). No Reply #1. No metrics. Queue `status` stays `pending`. |
| 2026-11-30 | Comment sweep (09:52 UTC / 17:52 Asia/Singapore). | — | No replies needed. 48h metrics logged in section 4. | Mentions of `@GaspardBelgium` since 27 Nov: none. Replies or quotes on the three unofficial live Humanity Curve posts: none. All 28 queue items still `pending`. No poll `answer_reply` due. Recorded 48-hour metrics for `native_share_energy` and `native_share_weapons`. Share Studio weapons (`2126862846697107579`) not yet 48h old. Link clicks left as — (X organic/non-public metrics not available). |
| 2026-12-01 | Comment sweep (09:54 UTC / 16:54 Asia/Jakarta). | — | No replies needed. 48h metrics for Share Studio weapons logged in section 4. | Mentions of `@GaspardBelgium` since 27 Nov: none. Replies or quotes on the three unofficial live Humanity Curve posts: none. All 28 queue items still `pending`. No poll `answer_reply` due. Recorded 48-hour metrics for `native_share_studio_weapons` (`2126862846697107579`): 6 impressions, 0 bookmarks, 0 replies. Link clicks left as — (X organic/non-public metrics not available). Earlier 48h rows for `native_share_energy` and `native_share_weapons` unchanged. |
