# Humanity Curve (`hucurve.com`) — X Marketing & Grok Bot Hub

This folder is the single source of truth for running **Humanity Curve's** X marketing routine (2 posts/day, comment engagement, and community feedback capture) using the Hucurve Grok Bot.

As of **28 Nov 2026** the bot runs that routine **autonomously**. The daily loop, the ping rules, and the GitHub running log are in [PROCESS.md](./PROCESS.md).

- **Live App:** https://www.hucurve.com
- **Story Gallery:** https://www.hucurve.com/stories
- **Scroll 10,000 Years (Linear Wall):** https://www.hucurve.com/scroll?s=weapons
- **Classroom Printable Mode:** https://www.hucurve.com/?s=weapons&mode=classroom
- **Author:** Gaspard Dessy ([@GaspardBelgium](https://x.com/GaspardBelgium))

---

## Directory Map

| File / Folder | Purpose |
| --- | --- |
| [GROK_BOT_INSTRUCTIONS.md](./GROK_BOT_INSTRUCTIONS.md) | **Master System Prompt & Daily Operating Playbook** for the Grok bot (voice, 2-posts/day schedule, link-in-reply rule, guardrails, moderation & feedback workflow). |
| [PROCESS.md](./PROCESS.md) | **Autonomous operating process** (morning and evening posts, Reply #1, poll follow-ups, 3×/day sweeps, 48-hour metrics, Sunday digest, what gets committed). |
| [LEARNINGS.md](./LEARNINGS.md) | **Dated lessons** from the autonomous run. Measured results stay in `feedback-log.md`. |
| [posts-queue.json](./posts-queue.json) | **14-day / 28-post machine-readable queue** (2 posts/day) with verified copy, reply links + UTM parameters, poll options, answer reveals, and exact asset paths. |
| [FACT_SHEET.md](./FACT_SHEET.md) | **Verified numbers & academic citations** for every published dataset so the bot never invents or misquotes a figure. |
| [REPLY_PLAYBOOK.md](./REPLY_PLAYBOOK.md) | **12 ready-to-adapt reply scripts** for log-scale skeptics, source checks, dataset requests, classroom inquiries, newsletter embeds, and feedback. |
| [feedback-log.md](./feedback-log.md) | **Structured community feedback & performance log** (dataset requests, bug reports, data corrections, winning hooks). |
| `assets/cards/` | **6 X-branded (`hucurve.com · by @GaspardBelgium`) 4:5 PNG story cards** (`1080×1350`) ready to attach directly to X posts. |
| `assets/videos/` | **9:16 vertical MP4 videos** (`1080×1920`) showcasing the normal-to-log Reveal and Powers-of-Time Zoom animations. |
| [../docs/launch-kit.md](../docs/launch-kit.md) | Cross-platform launch kit (Show HN, `r/dataisbeautiful`, LinkedIn, X launch thread, Reels/Shorts). |

---

## Quick Setup for Your Grok Bot

1. **System Prompt:** Load [GROK_BOT_INSTRUCTIONS.md](./GROK_BOT_INSTRUCTIONS.md) + [FACT_SHEET.md](./FACT_SHEET.md) + [REPLY_PLAYBOOK.md](./REPLY_PLAYBOOK.md) as the bot's context/knowledge base (or fetch raw URLs directly from `main` on GitHub).
2. **Daily Publishing Cron (2×/day):**
   - **Slot 1 (Morning — ~08:30–09:30 UTC):** Pick the next `pending` `slot: "morning"` item in [posts-queue.json](./posts-queue.json). Post `post_text` with its attached `asset_path` (or native poll options), then **immediately post `reply_text` as Reply #1** (keeping the main post link-free for maximum X reach).
   - **Slot 2 (Afternoon — ~15:30–17:00 UTC):** Pick the next `pending` `slot: "evening"` item in [posts-queue.json](./posts-queue.json) and follow the same main-post + Reply #1 pattern.
   - For polls, post `answer_reply` **6–12 hours later** (or when the poll closes) with the verified chart link.
3. **Comment & Mention Sweep (3–4×/day):** Check replies and mentions, respond using [REPLY_PLAYBOOK.md](./REPLY_PLAYBOOK.md) and [FACT_SHEET.md](./FACT_SHEET.md), and log every dataset request, correction, or bug in [feedback-log.md](./feedback-log.md).
4. **Fresh Assets Anytime:** Open any story on https://www.hucurve.com → click **Share Card** → pick **X** (`@GaspardBelgium`), choose **Dark/Light**, pick a hook angle (**Shocking / Optimistic / Contrarian**), toggle **Post / Poll**, or export a fresh **▶ 9:16 Video** (`Reveal` or `Time Zoom`).
