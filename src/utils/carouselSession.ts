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

/**
 * Pure helper deciding whether the carousel timer is allowed to run.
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
