/**
 * Phase 12 WP2: Session-persistent carousel interaction lock.
 * Once the visitor scrolls past the chart, votes, taps any button, opens any sheet, or starts typing,
 * auto-advance stays permanently stopped for the session unless explicitly restarted via Play.
 */

export const CAROUSEL_INTERACTED_SESSION_KEY = "hucurve_user_interacted_v1";

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

function getDefaultStorage(): StorageLike | null {
  try {
    return typeof window !== "undefined" ? window.sessionStorage : null;
  } catch {
    return null;
  }
}

export function hasCarouselSessionInteracted(
  storage: StorageLike | null = getDefaultStorage()
): boolean {
  if (!storage) return false;
  try {
    return storage.getItem(CAROUSEL_INTERACTED_SESSION_KEY) === "1";
  } catch {
    return false;
  }
}

export function markCarouselSessionInteracted(
  storage: StorageLike | null = getDefaultStorage()
): void {
  if (!storage) return;
  try {
    storage.setItem(CAROUSEL_INTERACTED_SESSION_KEY, "1");
  } catch {
    // Ignore storage quota errors
  }
}

export function clearCarouselSessionInteracted(
  storage: StorageLike | null = getDefaultStorage()
): void {
  if (!storage) return;
  try {
    storage.removeItem(CAROUSEL_INTERACTED_SESSION_KEY);
  } catch {
    // Ignore storage errors
  }
}

export const SHEET_CLOSE_RESUME_DELAY_MS = 5000;

/**
 * True when the card represents a visitor's own edited/custom version rather than a curated feed card.
 * Auto-slide must never slide away from a visitor's own version.
 */
export function isVisitorCardVersion(story: {
  presetId?: string;
  remixedFrom?: string;
  showCredit?: boolean;
  source?: string;
}): boolean {
  return (
    !story.presetId ||
    Boolean(story.remixedFrom) ||
    story.showCredit === false ||
    story.source === "ai"
  );
}

/**
 * Pure helper deciding whether the card feed should auto-slide when the card finishes playing.
 * Pausing is temporary (sheets, touch, scroll, tap-pause) instead of permanently killing autoplay.
 */
export function shouldAutoSlideCard(state: {
  isEmbed: boolean;
  isClassroom: boolean;
  isVisitorVersion: boolean;
  hasMeaningfulQuery: boolean;
  tapPaused: boolean;
  sheetOpen: boolean;
  sheetCooldownActive: boolean;
  pointerTouching: boolean;
  scrolledDown: boolean;
  tabHidden: boolean;
  prefersReduced: boolean;
  slideCount: number;
}): boolean {
  return (
    !state.isEmbed &&
    !state.isClassroom &&
    !state.isVisitorVersion &&
    !state.hasMeaningfulQuery &&
    !state.tapPaused &&
    !state.sheetOpen &&
    !state.sheetCooldownActive &&
    !state.pointerTouching &&
    !state.scrolledDown &&
    !state.tabHidden &&
    !state.prefersReduced &&
    state.slideCount > 1
  );
}

/**
 * Pure helper deciding whether the carousel timer is allowed to run (legacy API).
 */
export function shouldCarouselAutoAdvance(state: {
  stoppedPermanently: boolean;
  sessionInteracted: boolean;
  userPaused: boolean;
  externalPaused: boolean;
  tabHidden: boolean;
  prefersReduced: boolean;
  slideCount: number;
}): boolean {
  return (
    !state.stoppedPermanently &&
    !state.sessionInteracted &&
    !state.userPaused &&
    !state.externalPaused &&
    !state.tabHidden &&
    !state.prefersReduced &&
    state.slideCount > 1
  );
}
