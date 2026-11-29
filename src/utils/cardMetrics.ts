export type ClientCardMetricEvent =
  | "impression"
  | "view_5s"
  | "dwell_seconds"
  | "explore"
  | "edit"
  | "polish"
  | "studio"
  | "share_link"
  | "share_image"
  | "save_image"
  | "video"
  | "remix"
  | "link_open"
  | "game_played";

export interface PublicRankedItem {
  id: string;
  rank: number;
  pinned: boolean;
  isNewcomerSlot: boolean;
}

export interface RankedItem extends PublicRankedItem {
  editorialRank: number;
  hidden: boolean;
  impressions14d: number;
  view5s14d: number;
  avgDwellSeconds: number;
  shares14d: number;
  shareRate: number;
  linkOpens14d: number;
  linkOpensPerShare: number;
  remixes14d: number;
  takeLikes14d?: number;
  popularityScore: number;
  finalScore: number;
  sparkline: number[];
}

const SESSION_DEDUPE_KEY = "hc_metric_dedupe_v1";
const SESSION_USER_DATASETS_KEY = "hc_session_user_datasets_v1";
export const MAX_DWELL_SECONDS_PER_VIEW = 120;

const memorySentKeys = new Set<string>();

function readSessionSet(storageKey: string): Set<string> {
  if (typeof window === "undefined") return new Set(memorySentKeys);
  try {
    const raw = window.sessionStorage.getItem(storageKey);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed)
      ? new Set(parsed.filter((x): x is string => typeof x === "string"))
      : new Set();
  } catch {
    return new Set();
  }
}

function writeSessionSet(storageKey: string, set: Set<string>) {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.setItem(storageKey, JSON.stringify([...set].slice(-200)));
  } catch {
    // Ignore storage quota errors
  }
}

/**
 * Checks & marks whether (cardKey, event) has already been recorded in this session.
 * Returns true if this is the first time (should send), false if already sent.
 */
export function claimSessionMetricOnce(cardKey: string, event: ClientCardMetricEvent): boolean {
  const token = `${cardKey}|${event}`;
  if (typeof window === "undefined") {
    if (memorySentKeys.has(token)) return false;
    memorySentKeys.add(token);
    return true;
  }
  const set = readSessionSet(SESSION_DEDUPE_KEY);
  if (set.has(token)) return false;
  set.add(token);
  writeSessionSet(SESSION_DEDUPE_KEY, set);
  return true;
}

/**
 * Remember dataset IDs created by this visitor during the current session
 * so they appear under "Your cards" at the top of their own list only.
 */
export function markSessionUserDataset(datasetId: string) {
  if (!datasetId) return;
  const set = readSessionSet(SESSION_USER_DATASETS_KEY);
  set.add(datasetId);
  writeSessionSet(SESSION_USER_DATASETS_KEY, set);
}

export function getSessionUserDatasets(): Set<string> {
  return readSessionSet(SESSION_USER_DATASETS_KEY);
}

/**
 * Clamp a dwell duration to the Part A cap (120 seconds per view).
 */
export function clampDwellSeconds(seconds: number): number {
  if (!Number.isFinite(seconds) || seconds <= 0) return 0;
  return Math.min(MAX_DWELL_SECONDS_PER_VIEW, Math.round(seconds));
}

/**
 * Fire a non-blocking card metric event to /api/card-event.
 * Uses navigator.sendBeacon when available for unload safety, with fetch fallback.
 */
export function sendCardMetric(params: {
  cardKey: string;
  trendIds: string[];
  event: ClientCardMetricEvent;
  dwellSeconds?: number;
  dedupePerSession?: boolean;
}) {
  const { cardKey, trendIds, event, dwellSeconds = 0, dedupePerSession = true } = params;
  if (!cardKey) return;
  if (dedupePerSession && event !== "dwell_seconds") {
    if (!claimSessionMetricOnce(cardKey, event)) return;
  }

  const payload = JSON.stringify({
    cardKey,
    trendIds: trendIds.slice(0, 6),
    event,
    dwellSeconds: event === "dwell_seconds" ? clampDwellSeconds(dwellSeconds) : 0,
  });

  if (typeof navigator !== "undefined" && typeof navigator.sendBeacon === "function") {
    try {
      const blob = new Blob([payload], { type: "text/plain;charset=UTF-8" });
      if (navigator.sendBeacon("/api/card-event", blob)) return;
    } catch {
      // Fall through to fetch
    }
  }

  if (typeof fetch === "function") {
    void fetch("/api/card-event", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: payload,
      keepalive: true,
    }).catch(() => {
      // Best-effort telemetry; never interrupt UI
    });
  }
}

/**
 * Fetch cached 10-minute popularity + editorial rankings for cards or datasets.
 */
export async function fetchEntityRankings(
  type: "card" | "dataset"
): Promise<PublicRankedItem[]> {
  try {
    const res = await fetch(`/api/rankings?type=${type}`);
    if (!res.ok) return [];
    const data = (await res.json()) as { rankings?: PublicRankedItem[] };
    return Array.isArray(data.rankings) ? data.rankings : [];
  } catch {
    return [];
  }
}

/**
 * Starts a visibility-aware impression + 5s view + capped dwell tracker for a card.
 * Returns a cleanup function that flushes any accumulated dwell seconds.
 */
export function startCardViewTracker(params: {
  cardKey: string;
  trendIds: string[];
}): () => void {
  const { cardKey, trendIds } = params;
  if (typeof window === "undefined" || !cardKey) return () => {};

  sendCardMetric({ cardKey, trendIds, event: "impression", dedupePerSession: true });

  let visibleSince: number | null =
    typeof document !== "undefined" && document.visibilityState === "hidden"
      ? null
      : Date.now();
  let accumulatedMs = 0;
  let sent5s = false;
  let flushed = false;

  const fiveSecTimer = window.setTimeout(() => {
    if (typeof document !== "undefined" && document.visibilityState === "hidden") return;
    sent5s = true;
    sendCardMetric({ cardKey, trendIds, event: "view_5s", dedupePerSession: true });
  }, 5000);

  const flushDwell = () => {
    if (flushed) return;
    flushed = true;
    if (visibleSince !== null) {
      accumulatedMs += Math.max(0, Date.now() - visibleSince);
      visibleSince = null;
    }
    const sec = clampDwellSeconds(accumulatedMs / 1000);
    if (sec >= 1) {
      if (sec >= 5 && !sent5s) {
        sent5s = true;
        sendCardMetric({ cardKey, trendIds, event: "view_5s", dedupePerSession: true });
      }
      sendCardMetric({
        cardKey,
        trendIds,
        event: "dwell_seconds",
        dwellSeconds: sec,
        dedupePerSession: false,
      });
    }
  };

  const onVisibilityChange = () => {
    if (document.visibilityState === "hidden") {
      if (visibleSince !== null) {
        accumulatedMs += Math.max(0, Date.now() - visibleSince);
        visibleSince = null;
      }
      flushDwell();
    } else if (!flushed) {
      visibleSince = Date.now();
    }
  };

  const onPageHide = () => flushDwell();

  document.addEventListener("visibilitychange", onVisibilityChange);
  window.addEventListener("pagehide", onPageHide);

  return () => {
    window.clearTimeout(fiveSecTimer);
    document.removeEventListener("visibilitychange", onVisibilityChange);
    window.removeEventListener("pagehide", onPageHide);
    flushDwell();
  };
}
