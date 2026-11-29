import { STORY_PRESETS, type StoryPreset, type StoryPresetId } from "../data/stories";
import type { PublicRankedItem } from "./cardMetrics";
import {
  createSeededRng,
  selectSessionStories,
} from "./storySelection";

export const FEED_BATCH_SIZE = 8;
/** Trigger background load of next batch of 8 when reaching card 6 of 8 (index 5 = length - 3) */
export const FEED_PREFETCH_LOOKAHEAD = 3;

export interface RawPublicCommunityStory {
  id: string;
  status?: string;
  source?: "human" | "ai" | "template";
  trend_ids?: string[];
  time_window?: string;
  story_json?: {
    hook?: string;
    headline?: string;
    title?: string;
    yMode?: "multi" | "relative" | "normalized";
    remixedFrom?: string;
  };
}

export interface FeedBatchState {
  /** Immutable prefix + appended batches of 8; never reordered at or before currentIndex */
  loaded: StoryPreset[];
  currentIndex: number;
  /** Number of lookahead batch loads triggered after the initial batch of 8 */
  batchLoadsAfterInitial: number;
  /** Late-arriving rankings apply strictly to future batches, never mutating `loaded` */
  pendingRankings: readonly PublicRankedItem[];
  /** Admin-approved public remixes & AI cards eligible for batches 2+ */
  approvedCommunity: readonly StoryPreset[];
  seed: number;
}

function orderCandidatesByRankings(
  candidates: readonly StoryPreset[],
  rankings: readonly PublicRankedItem[]
): StoryPreset[] {
  if (!rankings || rankings.length === 0) {
    return [...candidates].sort((a, b) => a.order - b.order);
  }
  const rankMap = new Map<string, number>();
  for (const r of rankings) rankMap.set(r.id, r.rank);
  return [...candidates].sort((a, b) => {
    const ra = rankMap.get(a.id) ?? 1000 + a.order;
    const rb = rankMap.get(b.id) ?? 1000 + b.order;
    return ra - rb;
  });
}

function deterministicShuffle<T>(items: readonly T[], seed: number): T[] {
  const arr = [...items];
  const rng = createSeededRng(seed);
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}

/**
 * Converts admin-approved `/api/stories` rows into playable StoryPreset items.
 * Strictly filters to `status === "approved" || status === "featured"` (rejects auto/rejected).
 * AI-generated cards keep `source: "ai"` so "Unverified data" stays visible.
 */
export function filterApprovedCommunityCards(
  rows: readonly RawPublicCommunityStory[],
  validTrendIds: ReadonlySet<string>,
  existingCuratedIds: ReadonlySet<string>
): StoryPreset[] {
  const out: StoryPreset[] = [];
  for (const row of rows) {
    if (!row || !row.id) continue;
    if (row.status !== "approved" && row.status !== "featured") continue;
    if (existingCuratedIds.has(row.id)) continue;
    const tIds = (row.trend_ids ?? []).filter((id) => validTrendIds.has(id));
    if (tIds.length === 0) continue;
    const headline =
      row.story_json?.headline?.trim() ||
      row.story_json?.hook?.trim() ||
      row.story_json?.title?.trim() ||
      "";
    if (!headline) continue;
    const tw =
      row.time_window === "holocene" ||
      row.time_window === "modern" ||
      row.time_window === "century"
        ? row.time_window
        : "full";
    out.push({
      id: row.id as StoryPresetId,
      presetId: undefined as unknown as StoryPresetId,
      order: 500 + out.length,
      label: row.story_json?.title?.trim() || headline.slice(0, 40),
      shortLabel: "Community",
      trendIds: tIds,
      accentTrendId: tIds[0],
      pinnedTrendIds: tIds.slice(0, 2),
      yOffsets: {},
      timeWindow: tw,
      p: 0.55,
      yMode: row.story_json?.yMode ?? (tIds.length > 1 ? "relative" : "multi"),
      yRatio: 1.0,
      hook: headline,
      headline,
      frameLine: "Community card on Humanity Curve.",
      subheading: "",
      theme: "light",
      showCredit: false, // Never credit Gaspard on community remixes/AI cards
      source: row.source === "ai" ? "ai" : "human",
      remixedFrom: row.story_json?.remixedFrom,
    });
  }
  return out;
}

/**
 * Phase 17 Part G: Builds the initial batch of 8 cards.
 * - Newcomers open Curve of the Week (else Weapons) + 7 best-ranked.
 * - Returning visitors start on an unseen card (WP14.2 seen-tracking, no Continue chip).
 * - Direct `/s/<slug>` opens that slug at index 0.
 */
export function createInitialFeedBatch(params: {
  presets?: readonly StoryPreset[];
  rankedCards?: readonly PublicRankedItem[];
  directSlug?: string | null;
  seenMap?: Record<string, number>;
  lastStoryId?: string | null;
  seed?: number;
}): FeedBatchState {
  const {
    presets = STORY_PRESETS,
    rankedCards = [],
    directSlug = null,
    seenMap = {},
    lastStoryId = null,
    seed = 42,
  } = params;

  const plan = selectSessionStories({
    presets,
    rankedCards,
    directSlug,
    seenMap,
    lastStoryId,
    seed,
  });

  const initialBatch = plan.carouselOrder.slice(0, FEED_BATCH_SIZE);
  return {
    loaded: initialBatch,
    currentIndex: 0,
    batchLoadsAfterInitial: 0,
    pendingRankings: rankedCards,
    approvedCommunity: [],
    seed,
  };
}

/**
 * Late-arriving rankings NEVER touch `loaded` or `currentIndex`; they only influence future batches.
 */
export function applyLateRankingsToFeed(
  state: FeedBatchState,
  rankedCards: readonly PublicRankedItem[]
): FeedBatchState {
  if (!rankedCards || rankedCards.length === 0) return state;
  return {
    ...state,
    pendingRankings: rankedCards,
  };
}

/**
 * Registers admin-approved community remixes / AI cards for future batches without touching `loaded`.
 */
export function setApprovedCommunityCards(
  state: FeedBatchState,
  approvedCards: readonly StoryPreset[]
): FeedBatchState {
  return {
    ...state,
    approvedCommunity: [...approvedCards],
  };
}

/**
 * True when reaching card 6 of the current loaded batch (`index >= loaded.length - 3`),
 * e.g. index 5 of 8 (card 6), index 13 of 16 (card 14), index 21 of 24 (card 22).
 */
export function shouldLoadNextBatch(
  state: FeedBatchState,
  targetIndex = state.currentIndex
): boolean {
  if (state.loaded.length === 0) return false;
  return targetIndex >= state.loaded.length - FEED_PREFETCH_LOOKAHEAD;
}

/**
 * Appends the next batch of 8 cards strictly AFTER the end of `state.loaded`.
 * Never inserts or reorders cards at or before `currentIndex`.
 */
export function appendNextFeedBatch(
  state: FeedBatchState,
  allPresets: readonly StoryPreset[] = STORY_PRESETS
): FeedBatchState {
  const nextBatchNumber = state.batchLoadsAfterInitial + 1;
  const loadedIds = new Set(state.loaded.map((s) => s.id));

  // 1. Remaining curated stories ordered by latest pendingRankings
  const remainingCurated = orderCandidatesByRankings(
    allPresets.filter((s) => !loadedIds.has(s.id)),
    state.pendingRankings
  );

  // 2. Remaining admin-approved community remixes / AI cards (mixed into batches >= 2)
  const remainingCommunity = state.approvedCommunity.filter(
    (c) => !loadedIds.has(c.id)
  );

  const nextBatch: StoryPreset[] = [];
  const usedInThisBatch = new Set<string>();

  // Interleave up to 2 approved community cards alongside curated cards
  let ci = 0;
  let ri = 0;
  while (nextBatch.length < FEED_BATCH_SIZE) {
    // Mix an approved community card at positions 3 and 7 if available
    if (
      (nextBatch.length === 2 || nextBatch.length === 6) &&
      ci < remainingCommunity.length
    ) {
      const comm = remainingCommunity[ci++];
      if (!usedInThisBatch.has(comm.id)) {
        nextBatch.push(comm);
        usedInThisBatch.add(comm.id);
        continue;
      }
    }
    if (ri < remainingCurated.length) {
      const cur = remainingCurated[ri++];
      if (!usedInThisBatch.has(cur.id)) {
        nextBatch.push(cur);
        usedInThisBatch.add(cur.id);
        continue;
      }
    }
    if (ci < remainingCommunity.length) {
      const comm = remainingCommunity[ci++];
      if (!usedInThisBatch.has(comm.id)) {
        nextBatch.push(comm);
        usedInThisBatch.add(comm.id);
        continue;
      }
    }
    break;
  }

  // Endless feed: once all unique curated + approved cards have appeared, append a fresh deterministic cycle
  if (nextBatch.length < FEED_BATCH_SIZE) {
    const fullPool = [
      ...orderCandidatesByRankings(allPresets, state.pendingRankings),
      ...state.approvedCommunity,
    ];
    const cycled = deterministicShuffle(
      fullPool,
      state.seed + nextBatchNumber * 7919
    );
    const lastId =
      nextBatch[nextBatch.length - 1]?.id ??
      state.loaded[state.loaded.length - 1]?.id;
    for (const item of cycled) {
      if (nextBatch.length >= FEED_BATCH_SIZE) break;
      if (usedInThisBatch.has(item.id)) continue;
      if (nextBatch.length === 0 && item.id === lastId && cycled.length > 1) continue;
      nextBatch.push(item);
      usedInThisBatch.add(item.id);
    }
  }

  return {
    ...state,
    loaded: [...state.loaded, ...nextBatch],
    batchLoadsAfterInitial: nextBatchNumber,
  };
}

/**
 * Advances the feed to `nextIndex`, loading the next batch of 8 strictly after the tail
 * whenever the lookahead threshold (card 6 of current batch) is reached.
 */
export function advanceFeedToIndex(
  state: FeedBatchState,
  nextIndex: number,
  allPresets: readonly StoryPreset[] = STORY_PRESETS
): FeedBatchState {
  const clamped = Math.max(0, Math.min(state.loaded.length - 1, nextIndex));
  let updated: FeedBatchState = {
    ...state,
    currentIndex: clamped,
  };
  if (shouldLoadNextBatch(updated, clamped)) {
    updated = appendNextFeedBatch(updated, allPresets);
  }
  return updated;
}
