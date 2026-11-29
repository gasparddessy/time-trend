# Humanity Curve — Product Definition & Roadmap (Phase 17)

## The product (Phase 17: "Simple, animated, working")

Humanity Curve does three things, and only these three:

1. **Scroll through cards.** Each card is one real-data chart with one headline. Cards animate in and keep moving on a single shared 6 s timeline, loading endlessly in stable batches of 8 with no counter or dots.
2. **Create or edit a card with AI.** **Edit with AI** is the only way to change a card, and **New card with AI** is the only way to make one. Every edit creates the visitor's own `/s/<id>` version (never changing curated cards and never crediting Gaspard on visitor versions).
3. **Share a card.** One simple, animated-by-default Share sheet (**Post video**, **Send link**, **Save GIF**, plus a quiet **Save image** link). Every exported MP4 and GIF plays the exact same timeline animation as the live card, with `hucurve.com/s/<slug>` (and `Unverified data` when applicable) on every frame.

### Hidden features & feature flags (`src/config/features.ts`)

Removed UI features are hidden behind off-by-default flags in [`src/config/features.ts`](../src/config/features.ts) so any item can be brought back without losing its data, routes, or APIs:

| Flag (`FEATURES.*`) | Default | What it hides |
| --- | --- | --- |
| `communityTakes` | `false` | Hope/Worry votes, "What's your take?", takes list, composer, hero quote & featured-take carousel slides (APIs & data kept) |
| `oneTapAiChips` | `false` | Inline "Improve in one tap" chips directly on the card screen |
| `continueChip` | `false` | "Continue: `<story>`" chip above the chart |
| `scaleToggleAndBadge` | `false` | Linear / Log ×10 toggle & "Log scale / Log time / Log growth" lines (switched via AI "make it a normal chart") |
| `legendControls` | `false` | Legend "MAIN" tag, "Make main", and "×" buttons |
| `carouselDotsAndCounter` | `false` | `1/23` counter, progress dots, and Play/Pause pill (replaced by thin progress line + tap-chart pause) |
| `moreSheet` | `false` | "More" button, Play modes (Why log, Your lifetime, Guess, Scroll history), Adjust, Suggest an improvement, legacy Share Studio |
| `classroomAndEmbedUi` | `false` | Visible Classroom mode and Embed buttons (routes remain active) |
| `curveOfTheWeekBadge` | `false` | "Curve of the Week" & "New" badges on the card (Curve of the Week still decides the opening card) |
| `darkTheme` | `false` | Dark mode switch & dark card surfaces (pure light tokens enforced) |
| `extendedMenu` | `false` | Extra menu links (menu keeps only All cards, New card with AI, Why Humanity Curve, Terms & Privacy) |
| `inlineHeaderEdit` | `false` | Direct click-to-edit headline textarea on the card screen |

---

## Historical Archive: Phases 10–11

Approved by Gaspard Dessy on 28 Nov 2026. Based on a review of hucurve.com and of this repo at commit `60a6ec3`. Implement in the order given in the brief below.

## Brief for the developer

- **Read first:** the Vision section, then the design mockups:
  - **v1 (calm redesign):** story screen (`docs/design/v1-story.png`), share sheet (`docs/design/v1-share.png`), light 4:5 card (`docs/design/v1-card.png`)
  - **v2 (take version):** "What's your take?" story screen (`docs/design/v2-story.png`), take card (`docs/design/v2-take-card.png`)
  The mockups use real Weapons data; the take text on them is a sample for Gaspard to rewrite.
- **Order:** Phase 10 Part E (README) and Part D (calm design) first, then A (tracking and ranking), B (focus and trust), C (fixes). Then Phase 11. Add no new feature until Part D ships.
- **Every part:** its own branch and Vercel preview deployment; `npm run typecheck`, `npm test` and `npm run build` pass before merging; new logic gets unit tests.
- **Guardrails:**
  - Never break the fair 1:1 decade spacing; any curve shift snaps to whole decades.
  - Every number in a hook, headline, caption, card or take comes from dataset values. Reject AI output with numbers not in the computed facts.
  - No secrets in the browser. Supabase writes only through rate-limited server routes. Store no personal data beyond what this document names.
  - Credit wording exactly: "A personal project by Gaspard Dessy, CEO of Portcities" in the app and on LinkedIn; only "by @GaspardBelgium" or "by Gaspard Dessy" on images, never a company name on images.
  - Respect `prefers-reduced-motion` for every animation and auto-advance.
  - Keep existing analytics events; add events for new features.
- **Stop and ask Gaspard before:** schema migrations on production Supabase; publishing any take or story text in his name; changing moderation rules; featuring an AI dataset still pending review; merging anything that changes the share flow before he tests it on a real iPhone, Android phone and the Instagram in-app browser.
- **Report after each part:** what shipped, the preview URL, test results, open issues, and phone screenshots of the story screen, share sheet and 4:5 card.

## Vision

**Humanity Curve is where people share a view on humanity, grounded in a real, inspiring chart.** Each card pairs a *fact* (verified data, numbers locked) with a *take* (a person's opinion, signed). AI helps people find the chart, sharpen the take and keep every number honest. The community improves existing cards and creates new ones; the best rise through the popularity ranking.

Tagline to test: **"Real data. Your take."**

Guiding rules:

- **Fact and opinion are always visibly separate.** The fact line and chart come from the data; the take is in quotes with its author's name. Nobody, including the AI, can change a number in the fact.
- **AI is a coach, not a ghostwriter.** It suggests angles and sharper wording, and flags overclaims ("this shows growth, not the cause"), but the person writes and signs the take.
- **The creator's credit stays separate from users' takes:** "Takes are their authors' own" on every take.

How the app shows the vision (built in Phase 11, shown in mockup v2):

1. **Lead by example:** the first story is a signed take ("… — Gaspard Dessy") above its chart. Curated stories become signed takes, not anonymous facts.
2. **The main button asks the question:** "What's your take?" next to Share.
3. **One-tap reaction before writing:** "Does this curve give you hope or worry?" Results appear after answering and become a shareable line.
4. **Type that separates fact from opinion:** the fact in sans-serif with mono numbers; the take in serif italics, in quotes, signed.
5. **A "Data-checked" seal** on every card whose numbers the AI has verified against the data.
6. **Two takes on one curve:** a split card with two opposing takes on the same chart.
7. **A weekly ritual:** the Curve of the Week, a question, Gaspard's opening take, the community's best takes featured on Sunday.
8. **A five-line manifesto and matching microcopy:** a "Why" page ("Most charts flatten history. Most opinions ignore data. We fix both.") and empty states that invite a take.

**North-star metric:** takes per 100 visitors (one-tap reactions plus written takes), alongside share rate.

## Issues found in the review (referenced below)

| # | Issue | Evidence | Fix | Priority |
| --- | --- | --- | --- | --- |
| 1 | The carousel changes the story you are about to share | Tapping Share on Reach opened Light twice, because the slide changed in between | Pause on any `pointerdown` or `touchstart` in the story area; Share uses the story captured at that moment | P0 |
| 2 | AI cards can be shared with unverified data | "Tallest Human Structure" is "Pending review" but renders a shareable card with no warning | "Unverified data" ribbon on card and app until the dataset is approved | P0 |
| 3 | AI card hook doesn't match the chart | "Steel shattered the gravity limit" is about the yellow curve (+3.2 orders) but the card is dominated by Farthest Object (+13); the only callout is "V-2 Rocket" | New cards plot the new dataset alone or with a partner the user picks; hook describes the dominant contrast; callout on the new curve | P0 |
| 4 | One fact, two numbers | "1,600x" in the subtitle, "×1,700" in the legend, "5x growth in 140 years" in the builder summary | One rounding function for every multiplier; check text against it | P1 |
| 5 | Weak sources for AI datasets | factmonster.com and quiztimate.com cited | Prefer statistical offices, Our World in Data, academic and reference sources; block quiz and listicle domains | P1 |
| 6 | "1945–61" axis marker on every story | Hard-coded in `computeXAxisTicks` (`src/utils/scales.ts`, around line 636) | Use the story's key year, as the card renderer does | P1 |
| 7 | Live growth line wrong for non-population curves | "the world added ~126 km (Farthest Human-Made Object)" | Per-dataset sentence templates, or only for population, energy, information | P1 |
| 8 | About 45 buttons on the phone screen | Duplicate Surprise me and Share buttons, many actions visible at once | See Part B "One clear path" | P1 |
| 9 | Guess the curve has no surprise | Hiding the last 300 years of Global Primary Power hides a plateau | Hide the window around the curve's biggest jump | P1 |
| 10 | Scroll experience short and fiddly | 10,000 years in a small sideways box; overlapping labels | Full-screen auto-play fast-forward through 2 million years | P2 |
| 11 | Desktop X share forces a download | PNG downloads, X composer opens without it | Offer "Post link" next to "Post image" | P2 |
| 12 | Preview images differ from the cards | `/og/*.png` use another renderer | Render previews with `storyCardRenderer` at 1200 × 630 | P2 |
| 13 | Quick-edit fields cut long hooks | Single-line inputs | Auto-growing multi-line fields | P2 |
| 14 | Bundle tripled in size | One 509 KB file (152 KB compressed) | Lazy-load Studio, games, Scroll, AI builder, video exporter | P2 |
| 15 | "OoM" jargon remains | Dataset list shows "+15.3 OoM" | "×10¹⁵", as on cards | P2 |

## Phase 10: Focus, trust, popularity ranking and calm design (about 10 days)

Today a newly added dataset jumps to the top of the list, because the list shows plotted datasets first and the library is ordered by creation date (`server/supabaseTrends.ts`, `src/components/AiSidebar.tsx`). `combo_stats` counts views, explores, studio opens, shares and link opens per combination, but not time spent, share types or per-dataset totals, and nothing uses those numbers to order the list.

### E. Vision in the README (first, half a day)

- [ ] Replace the top of `README.md` (title to before "Local Development") with the text below. Keep the Local Development and Scripts sections.
- [ ] Rewrite the old Features list as a short "What's in the app today" list: stories carousel, share sheet and cards, Share Studio, AI card builder, Your lifetime, Guess the curve, Scroll through history, gallery, embed and classroom mode.
- [ ] Link this file (`docs/ROADMAP.md`) and `marketing/README.md` from the README.

```markdown
# Humanity Curve

**Real data. Your take.**

Humanity Curve is where people share a view on humanity, grounded in a real, inspiring chart. Every card pairs a fact (verified data with its sources) with a take (a person's opinion, in their own words, signed). AI helps you find the right chart, sharpen your take and check every number.

Live at https://www.hucurve.com

## Why

Most charts flatten history: on a normal scale, 2 million years of human progress collapse into a flat line and a wall. Most opinions about humanity ignore the data. Humanity Curve fixes both: 2 million years on one fair log scale, where every era gets room, and a place to say what it means.

## Principles

- **Fact and opinion stay separate.** Facts come from datasets with sources; takes are their authors' own.
- **Every number is traceable.** No number appears on a card unless it comes from the data.
- **Fair scales.** Every tenfold change has the same height, for every curve.
- **AI is a coach, not a ghostwriter.** It suggests and checks; people write and sign.
- **The community improves the cards.** Anyone can suggest a better hook, pairing or data correction (with a source).

## Built by

A personal project by Gaspard Dessy, CEO of [Portcities](https://portcities.net/). Follow [@GaspardBelgium](https://x.com/GaspardBelgium) or [LinkedIn](https://www.linkedin.com/in/gasparddessy/) for new curves.
```

### D. Calm, editorial design (before B and C)

The current UI reads as "AI-generated": neon colours with glows on every curve, a border around every block, pills and emoji on buttons, monospace everywhere, about 45 visible actions. Target: the restraint of data journalism (The Economist, FT, Our World in Data), as in the mockup.

- [ ] **Three rules for every screen:** one accent colour, used only for the story curve, its key year and the primary button; one primary action; hierarchy through type and spacing, not borders.
- [ ] **Tokens:** background `#FFFFFF`; text `#14161A`; secondary text `#5B616B`; rules `#E6E8EB` and `#EEF0F2`; accent `#C2410C`; every other curve grey `#A3A8AF`; "Data-checked" green `#1F7A4D`. Light theme becomes the app default; keep dark as an option and offer both for cards.
- [ ] **Remove:** glows, gradients, neon series colours, coloured borders on callouts, most container borders and nested cards, emoji in buttons, the "Readability" badge, the red "Last 100 Years" band.
- [ ] **Typography:** Newsreader for hooks and takes only; Inter for all UI text; JetBrains Mono only for numbers.
- [ ] **Chart:** one annotation by default (the key moment), others on tap; era bands off by default (or at 3% opacity); the "On a normal chart" inset only on cards and in "Why log?"; legends as "×10¹⁵".
- [ ] **Phone story screen (`docs/design/v1-story.png`):** wordmark and menu; story progress ("1 of 7"); story label, hook, subtitle; chart; two-line legend; full-width Share button; "Play", "Make your own" and "Adjust" as plain text buttons; credit line.
- [ ] **Share sheet (`docs/design/v1-share.png`):** card preview, three format tabs, Send link and Post image with one line of guidance each, then Copy text, Save image, Video, Customize. Hook styles move into Customize.
- [ ] **Cards:** light 4:5 card (`docs/design/v1-card.png`) is the default for LinkedIn; test light against dark on X with Part A tracking.
- [ ] **Desktop:** same rules; the datasets panel is closed by default and opens from "Make your own".
- [ ] **Accessibility:** text contrast at least 4.5:1, touch targets at least 44 px, real buttons and labels.

**Text in motion** (calm, part of the reveal):

- [ ] **Hook reveal:** word by word (about 40 ms per word, short fade and 4 px rise) while the curve draws.
- [ ] **Number count-up:** the hook's key multiplier ("3,000×") counts up in sync with the curve's jump.
- [ ] **Key-word underline:** a thin accent line draws under the hook's key phrase ("in one summer") when the curve hits its key year.
- [ ] **Same motion in the 9:16 video export.**
- [ ] **Restraint:** once per story view, never loops, finishes within 2.5 s, final state only when reduced motion is on.

### A. Track every card, rank by popularity

**Rule:** one ranking service orders everything (dataset list, carousel, Trending shelf, gallery). With little traffic, Gaspard's editorial order decides; as real data accumulates, popularity takes over gradually and automatically.

- [ ] **Measure each card and each dataset.** A *card* is a story or a combination (`combo_key`). Track per card: `impression`, `view_5s`, `dwell_seconds` (time visible, sent with `navigator.sendBeacon` when hidden, capped at 120 s per view), `explore`, `edit`, `polish`, `studio`, `share_link`, `share_image`, `save_image`, `video`, `remix` (as the source card), `link_open` (from `/s/`), `game_played`. One event per card, type and session, except dwell, which is summed.
- [ ] **Store daily rows:** `card_stats_daily` (card key, day, one counter per event, total dwell seconds) and `dataset_stats_daily` (dataset id, day, same counters), filled by one database function that credits every dataset in the card. No personal data; keep the IP rate limit.
- [ ] **Editorial controls:** `editorial_rank`, `pinned` and `hidden` on stories and datasets, editable in the admin view. Pinned items always come first.
- [ ] **Popularity score** over the last 14 days with a 7-day half-life:
  - Engagement per impression = (1 × view_5s + 2 × explore + 3 × studio + 3 × remix + 8 × shares of any kind + 5 × link_open + dwell minutes) ÷ impressions, smoothed toward the site average with 50 virtual impressions.
  - Final rank score = w × popularity + (1 − w) × editorial, with w = impressions ÷ (impressions + 200).
- [ ] **Room for newcomers:** 1 slot in every 5 in the carousel, shelf and list goes to a recent or under-shown approved card.
- [ ] **Ranking API:** `api/rankings?type=card|dataset`, cached 10 minutes; dataset list, carousel, Trending shelf and gallery all read from it.
- [ ] **Dataset list order:** pinned, then ranked. A dataset the visitor just added appears under "Your cards" at the top of *their* list only; it enters the public ranking after approval.
- [ ] **Admin performance view:** per card and dataset, 14-day impressions, 5-second views, average dwell, share rate, link opens per share, remixes, current rank, small trend line, plus editorial controls.

### B. Focus and trust

- [ ] **Carousel pause on touch** (issue 1); resume only from the play button; Share, Edit and menus act on the story captured at touch time.
- [ ] **Starting editorial order:** Weapons, Information, Reach, Light, Great Acceleration, Farm animals, Speed.
- [ ] **One clear path on phones:** visible = story header, chart, carousel bar, primary button; a **Play** menu (Lifetime, Guess, Scroll, Surprise me) and a **Make your own** menu (Remix, + Add a curve, Edit, Polish, Saved cards); remove duplicate buttons. Desktop uses the same two menus.
- [ ] **AI card honesty** (issues 2–5): "Unverified data" ribbon; new AI cards plot the new dataset alone unless the user picks a partner; hook from the dominant visible contrast with a callout on the new curve; one rounding function for multipliers with a text check; source allow-list and block-list.
- [ ] **Faster AI builder:** show the curve as soon as data arrives; write the hook in the background; under 12 s to the first curve.

### C. Fixes and polish

- [ ] Story-specific axis marker (issue 6) and live growth sentence templates (issue 7).
- [ ] **Guess the curve 2.0:** hide the window around the biggest jump; show the crowd's average guess (aggregate only) next to reality; result card leads with the surprise.
- [ ] **Scroll 2.0:** full-screen auto-play fast-forward through 2 million years with an accelerating year counter, the wall at the end, fixed labels, 9:16 recording.
- [ ] Desktop Post link / Post image (issue 11); previews rendered by `storyCardRenderer` (issue 12); multi-line quick-edit (issue 13); "×10ⁿ" instead of "OoM" (issue 15).
- [ ] **Code splitting** (issue 14): main bundle under 100 KB compressed.
- [ ] **X bot instructions** (`marketing/GROK_BOT_INSTRUCTIONS.md`): remove replies to other people's conversations; one automated reply per person per interaction, only to people who replied to or mentioned the account (X automation rules).

**Phase 10 done when:**

- Each tracked event, including dwell time, lands in the daily stats tables within a minute.
- With no traffic, list, carousel and shelf follow the editorial order exactly; in a seeded test where one card gets 5× the share rate over 500 impressions, it rises to first place without manual changes.
- A newly added dataset appears first only for the visitor who added it.
- The admin view shows 14-day metrics and lets Gaspard pin, rank and hide.
- Tapping Share on any slide always opens that slide's story; a phone shows no more than 8 actions before the menus.
- A pending AI dataset can't be shared without the "Unverified" ribbon; the Tallest Structure test gives a single-curve card whose hook and numbers match its legend.
- Guess the curve on Weapons scores a casual straight line as off by at least 5 orders of magnitude.
- Main bundle under 100 KB compressed; story screen, share sheet and light card match mockup v1; one accent colour per screen besides greys; no emoji or glow effects.

## Phase 11: Takes, opinions grounded in data (about 10 days)

Goal: turn Humanity Curve from a chart explorer into a place to share a view on humanity, backed by a real chart. Starts after Phase 10.

**Show the vision (`docs/design/v2-story.png` and `docs/design/v2-take-card.png`)**

- [ ] Opening story as a signed take by Gaspard (text from him; ask before publishing); curated stories shown as signed takes.
- [ ] "What's your take?" as the primary button on every story, with Share beside it.
- [ ] One-tap reaction "Does this curve give you hope or worry?" (one vote per browser per card, aggregate only); show the split after voting; offer it as a shareable line.
- [ ] Fact and take typography as in the take card.
- [ ] "Data-checked" seal on any card or take whose numbers the AI verified against the data; never on pending datasets.
- [ ] Split card format: two opposing takes on one chart, in 4:5 and 16:9.
- [ ] Curve of the Week: featured question card, Gaspard's opening take, best community takes featured each Sunday (admin picks them).
- [ ] "Why" page at `/why` with the five-line manifesto, linked from the menu; empty states that invite a take.

**Create a take**

- [ ] "Add your take" on every card: one field (max 140 characters), display name or handle, chart and fact line locked above it.
- [ ] AI coach (Flash-Lite): 3 starting angles (optimistic, worried, contrarian) from the card's computed facts; after writing, one sharper version, plus flags for any number that doesn't match the data or any overclaim. The person chooses the final words.
- [ ] Take card format: fact line and chart, the take in quotes with the author's name, footer "Data: <source> · hucurve.com". Same formats and share sheet.
- [ ] "Make a new card" from a take: the AI builder finds or researches the needed dataset (Part B honesty rules apply).

**Improve existing cards**

- [ ] "Suggest an improvement" on every card: better hook, data correction (source link required), better pairing, better title or callout.
- [ ] Review queue: AI pre-checks source quality, numbers and tone; Gaspard approves or rejects; approved changes credit the contributor ("Improved by Name").

**See and rank takes**

- [ ] Takes under each card ("12 takes on this curve"), ordered by the Part A ranking; one tap to share a take or reply with your own.
- [ ] Best takes on featured cards appear as slides in the carousel and gallery, with author credit.
- [ ] Likes: one per browser per take, rate-limited, counted in the popularity score.

**Safety and rules**

- [ ] Moderation: AI screening before publishing (hate, harassment, personal attacks, calls to violence, false numbers); Report button; held items wait for Gaspard; repeated abuse blocks the device or handle.
- [ ] No accounts yet: display name or handle stored with the take; no email or other personal data.
- [ ] Terms and privacy page covering user content, moderation and deletion on request, linked from the take form.
- [ ] Every take shows "Takes are their authors' own".

**Phase 11 done when:** a person can write a take on a phone in under 30 seconds, with the AI suggesting angles and catching a wrong number; the take card shares in all formats; a data correction without a source is refused; an abusive take is held before publishing; the gallery shows the most-liked takes per card; story screen and take card match mockup v2; the admin view shows takes per 100 visitors as the headline metric.
