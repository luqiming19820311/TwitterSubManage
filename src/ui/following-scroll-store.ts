export interface FollowingScrollSnapshot {
  pathname: string;
  scrollY: number;
  anchorHandle: string | null;
  anchorViewportTop: number | null;
  aboveHandles: string[];
  belowHandles: string[];
  savedAt: number;
}

const STORAGE_KEY = 'tsm_following_scroll_v1';
export const SNAPSHOT_TTL_MS = 30 * 60 * 1000;

export function normalizeFollowingPath(pathname: string): string {
  const cleaned = pathname.replace(/\/+$/, '').toLowerCase();
  return cleaned || '/';
}

export function saveScrollSnapshot(win: Window, snap: FollowingScrollSnapshot): void {
  try {
    win.sessionStorage?.setItem(STORAGE_KEY, JSON.stringify(snap));
  } catch {
    // Ignore storage quota or restricted context
  }
}

export function loadScrollSnapshot(
  win: Window,
  memorySnapshot: FollowingScrollSnapshot | null,
): FollowingScrollSnapshot | null {
  const now = Date.now();
  if (memorySnapshot && now - memorySnapshot.savedAt <= SNAPSHOT_TTL_MS) {
    return memorySnapshot;
  }
  try {
    const raw = win.sessionStorage?.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<FollowingScrollSnapshot>;
    if (
      typeof parsed.pathname !== 'string' ||
      typeof parsed.scrollY !== 'number' ||
      typeof parsed.savedAt !== 'number' ||
      now - parsed.savedAt > SNAPSHOT_TTL_MS
    ) {
      return null;
    }
    return {
      pathname: parsed.pathname,
      scrollY: parsed.scrollY,
      anchorHandle: typeof parsed.anchorHandle === 'string' ? parsed.anchorHandle : null,
      anchorViewportTop: typeof parsed.anchorViewportTop === 'number' ? parsed.anchorViewportTop : null,
      aboveHandles: Array.isArray(parsed.aboveHandles)
        ? parsed.aboveHandles.filter((h): h is string => typeof h === 'string')
        : [],
      belowHandles: Array.isArray(parsed.belowHandles)
        ? parsed.belowHandles.filter((h): h is string => typeof h === 'string')
        : [],
      savedAt: parsed.savedAt,
    };
  } catch {
    return null;
  }
}

export function isTabSwitchHref(href: string | null, origin: string): boolean {
  if (!href) return false;
  try {
    return /\/(verified_followers|followers|following)\/?$/i.test(new URL(href, origin).pathname);
  } catch {
    return false;
  }
}

export function clearScrollSnapshot(win: Window): void {
  try {
    win.sessionStorage?.removeItem(STORAGE_KEY);
  } catch {
    // Ignore
  }
}
