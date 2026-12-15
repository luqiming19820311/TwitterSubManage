import {
  extractHandleFromUserCell,
  findClosestUserCell,
  findTopVisibleUserCell,
  findUserCellByHandle,
  findVisibleUserCellNeighbors,
  hasVisibleFollowingCells,
  isFollowActionTarget,
  isFollowingPage,
} from '../adapters/x-dom';
import {
  type FollowingScrollSnapshot,
  SNAPSHOT_TTL_MS,
  clearScrollSnapshot,
  isTabSwitchHref,
  loadScrollSnapshot,
  normalizeFollowingPath,
  saveScrollSnapshot,
} from './following-scroll-store';

export type { FollowingScrollSnapshot };
export interface FollowingScrollManager {
  onRouteOrDomCheck(): void;
  onFollowingRefreshed(): void;
  destroy(): void;
}

const RELOAD_RESTORE_MAX_AGE_MS = 60_000;
const REFRESH_REARM_WINDOW_MS = 8000;
const CLICK_LOCK_MS = 1500;
const SCROLL_THROTTLE_MS = 150;
const RESTORE_INTERVAL_MS = 80;
const RESTORE_MAX_WAIT_MS = 4500;
const POST_MATCH_GUARD_MS = 1200;
const PROBE_STEP_MS = 160;
const MAX_NEIGHBOR_STEPS = 2;
const NAV_KEYS = new Set(['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End', ' ']);

function findFirstMatch(doc: Document, handles: string[]): HTMLElement | null {
  for (const h of handles) {
    const cell = findUserCellByHandle(doc, h);
    if (cell) return cell;
  }
  return null;
}

export function createFollowingScrollManager(
  doc: Document,
  win: Window = doc.defaultView ?? window,
): FollowingScrollManager {
  let memorySnapshot: FollowingScrollSnapshot | null = null;
  let lastPathname = normalizeFollowingPath(doc.location?.pathname ?? '/');
  let clickLockedUntil = 0;
  let lastUserScrollAt = 0;
  let lastProgrammaticY = 0;
  let lastProgrammaticAt = 0;
  let returnedAt = 0;
  let userInteractedSinceReturn = false;
  let scrollTimer: ReturnType<typeof setTimeout> | null = null;
  let restoring: {
    snapshot: FollowingScrollSnapshot;
    startedAt: number;
    matchedAt: number | null;
    lastProbeAt: number;
    neighborDir: -1 | 0 | 1;
    neighborSteps: number;
    timer: ReturnType<typeof setInterval>;
  } | null = null;

  const persistSnapshot = (snap: FollowingScrollSnapshot) => {
    memorySnapshot = snap;
    saveScrollSnapshot(win, snap);
  };

  const getSnapshot = () => {
    memorySnapshot = loadScrollSnapshot(win, memorySnapshot);
    return memorySnapshot;
  };

  const cancelRestore = () => {
    if (!restoring) return;
    clearInterval(restoring.timer);
    restoring = null;
  };

  const scrollInstant = (top: number) => {
    const target = Math.max(0, top);
    lastProgrammaticY = target;
    lastProgrammaticAt = Date.now();
    win.scrollTo({ top: target, behavior: 'instant' as ScrollBehavior });
  };

  const buildSnap = (anchorHandle: string | null, anchorViewportTop: number | null, savedAt = Date.now()): FollowingScrollSnapshot => {
    const neighbors = anchorHandle ? findVisibleUserCellNeighbors(doc, anchorHandle) : { above: [], below: [] };
    return {
      pathname: normalizeFollowingPath(doc.location?.pathname ?? '/'),
      scrollY: win.scrollY,
      anchorHandle,
      anchorViewportTop,
      aboveHandles: neighbors.above,
      belowHandles: neighbors.below,
      savedAt,
    };
  };

  const probeByNeighbor = (cell: HTMLElement, dir: 1 | -1, vh: number, maxY: number, targetTop: number, now: number) => {
    if (!restoring || now - restoring.lastProbeAt < PROBE_STEP_MS) return;
    if (restoring.neighborSteps >= MAX_NEIGHBOR_STEPS) return;
    if (restoring.neighborDir !== 0 && restoring.neighborDir !== dir) return;
    const ideal = Math.max(0, Math.min(maxY, Math.round(win.scrollY + cell.getBoundingClientRect().top - targetTop + dir * 140)));
    if (restoring.neighborDir === 0 && Math.abs(ideal - win.scrollY) > 24) {
      restoring.neighborDir = ideal > win.scrollY ? 1 : -1;
      restoring.neighborSteps += 1;
      restoring.lastProbeAt = now;
      scrollInstant(ideal);
      return;
    }
    const step = Math.max(0, Math.min(maxY, win.scrollY + dir * Math.round(vh * 0.55)));
    if (dir === 1 ? step <= win.scrollY : step >= win.scrollY) return;
    restoring.neighborDir = dir;
    restoring.neighborSteps += 1;
    restoring.lastProbeAt = now;
    scrollInstant(step);
  };

  const attemptRestore = () => {
    if (!restoring) return;
    const { snapshot, startedAt } = restoring;
    const now = Date.now();
    if (normalizeFollowingPath(doc.location?.pathname ?? '/') !== snapshot.pathname || now - startedAt > RESTORE_MAX_WAIT_MS) {
      cancelRestore();
      return;
    }

    if (snapshot.anchorHandle) {
      const cell = findUserCellByHandle(doc, snapshot.anchorHandle);
      if (cell) {
        const delta = cell.getBoundingClientRect().top - (snapshot.anchorViewportTop ?? cell.getBoundingClientRect().top);
        if (Math.abs(delta) > 4) scrollInstant(win.scrollY + delta);
        if (restoring.matchedAt === null) restoring.matchedAt = now;
        else if (Math.abs(delta) <= 4 && now - restoring.matchedAt >= POST_MATCH_GUARD_MS) cancelRestore();
        return;
      }
    }

    if (!hasVisibleFollowingCells(doc)) return;
    const vh = win.innerHeight || 900;
    const maxY = Math.max(0, (doc.documentElement?.scrollHeight ?? 0) - vh);
    const targetTop = snapshot.anchorViewportTop ?? Math.round(vh * 0.35);

    const aboveCell = findFirstMatch(doc, snapshot.aboveHandles);
    if (aboveCell) { probeByNeighbor(aboveCell, 1, vh, maxY, targetTop, now); return; }

    const belowCell = findFirstMatch(doc, snapshot.belowHandles);
    if (belowCell) { probeByNeighbor(belowCell, -1, vh, maxY, targetTop, now); return; }

    const baseY = Math.min(snapshot.scrollY, maxY);
    if (Math.abs(win.scrollY - baseY) > 24) {
      scrollInstant(baseY);
    } else if (!snapshot.anchorHandle) {
      if (restoring.matchedAt === null) restoring.matchedAt = now;
      else if (now - restoring.matchedAt >= POST_MATCH_GUARD_MS) cancelRestore();
    }
  };

  const startRestore = (snapshot: FollowingScrollSnapshot) => {
    cancelRestore();
    const timer = setInterval(attemptRestore, RESTORE_INTERVAL_MS);
    restoring = { snapshot, startedAt: Date.now(), matchedAt: null, lastProbeAt: 0, neighborDir: 0, neighborSteps: 0, timer };
    attemptRestore();
  };

  const maybeStartRestore = (maxAgeMs = SNAPSHOT_TTL_MS) => {
    const current = normalizeFollowingPath(doc.location?.pathname ?? '/');
    if (!isFollowingPage(current)) return;
    const saved = getSnapshot();
    if (!saved || saved.pathname !== current || Date.now() - saved.savedAt > maxAgeMs) return;
    if (saved.scrollY > 20 || saved.anchorHandle) startRestore(saved);
  };

  const onUserAbort = () => {
    lastUserScrollAt = Date.now();
    userInteractedSinceReturn = true;
    cancelRestore();
  };

  const onPointerCapture = (e: Event) => {
    if (!isFollowingPage(doc.location?.pathname ?? '')) return;
    const target = e.target;
    const link = target instanceof Element ? target.closest('a[href]') : null;
    if (link && isTabSwitchHref(link.getAttribute('href'), win.location?.origin ?? 'https://x.com')) {
      memorySnapshot = null;
      clearScrollSnapshot(win);
      return;
    }
    if (isFollowActionTarget(target)) return;
    const cell = findClosestUserCell(target);
    if (!cell) return;
    persistSnapshot(buildSnap(extractHandleFromUserCell(cell), cell.getBoundingClientRect().top));
    clickLockedUntil = Date.now() + CLICK_LOCK_MS;
  };

  const onWindowScroll = () => {
    if (!isFollowingPage(doc.location?.pathname ?? '')) return;
    const now = Date.now();
    if (restoring) {
      if (now - lastProgrammaticAt > 80 && Math.abs(win.scrollY - lastProgrammaticY) > 60 && win.scrollY > 120) {
        onUserAbort();
      }
      return;
    }
    if (now < clickLockedUntil || scrollTimer) return;
    scrollTimer = setTimeout(() => {
      scrollTimer = null;
      if (!isFollowingPage(doc.location?.pathname ?? '') || restoring || Date.now() < clickLockedUntil) return;
      const existing = getSnapshot();
      const ts = Date.now();
      if (win.scrollY <= 20 && existing && existing.scrollY > 20 && ts - lastUserScrollAt >= 1000) return;
      const topCell = findTopVisibleUserCell(doc);
      persistSnapshot(buildSnap(topCell?.handle ?? null, topCell?.viewportTop ?? null, ts));
    }, SCROLL_THROTTLE_MS);
  };

  const markReturnAndRestore = (maxAgeMs = SNAPSHOT_TTL_MS) => {
    returnedAt = Date.now();
    userInteractedSinceReturn = false;
    maybeStartRestore(maxAgeMs);
  };

  const onPopState = () => {
    const current = normalizeFollowingPath(doc.location?.pathname ?? '/');
    lastPathname = current;
    if (isFollowingPage(current)) markReturnAndRestore();
    else cancelRestore();
  };

  const onUserKeyAbort = (e: KeyboardEvent) => {
    if (NAV_KEYS.has(e.key)) onUserAbort();
  };
  const onScrollbarPointer = (e: PointerEvent) => {
    if (e.target === doc.documentElement || e.target === doc.body || e.clientX >= win.innerWidth - 20) {
      onUserAbort();
    }
  };

  doc.addEventListener('pointerdown', onPointerCapture, true);
  doc.addEventListener('click', onPointerCapture, true);
  win.addEventListener('scroll', onWindowScroll, { passive: true });
  win.addEventListener('popstate', onPopState);
  win.addEventListener('wheel', onUserAbort, { passive: true, capture: true });
  win.addEventListener('touchmove', onUserAbort, { passive: true, capture: true });
  win.addEventListener('keydown', onUserKeyAbort, true);
  win.addEventListener('pointerdown', onScrollbarPointer, true);

  const navEntry = win.performance?.getEntriesByType?.('navigation')?.[0] as PerformanceNavigationTiming | undefined;
  if (navEntry && navEntry.type === 'back_forward') {
    markReturnAndRestore(RELOAD_RESTORE_MAX_AGE_MS);
  }

  return {
    onRouteOrDomCheck() {
      const current = normalizeFollowingPath(doc.location?.pathname ?? '/');
      if (current !== lastPathname) {
        const prev = lastPathname;
        lastPathname = current;
        if (isFollowingPage(current) && !isFollowingPage(prev)) markReturnAndRestore();
        else if (!isFollowingPage(current)) cancelRestore();
      } else if (restoring) {
        attemptRestore();
      }
    },
    onFollowingRefreshed() {
      if (win.scrollY > 120) return;
      if (!isFollowingPage(doc.location?.pathname ?? '') || userInteractedSinceReturn) return;
      if (returnedAt <= 0 || Date.now() - returnedAt > REFRESH_REARM_WINDOW_MS) return;
      if (restoring) {
        restoring.startedAt = Date.now();
        restoring.matchedAt = null;
        restoring.neighborDir = 0;
        restoring.neighborSteps = 0;
        attemptRestore();
      } else {
        maybeStartRestore();
      }
    },
    destroy() {
      cancelRestore();
      if (scrollTimer) clearTimeout(scrollTimer);
      doc.removeEventListener('pointerdown', onPointerCapture, true);
      doc.removeEventListener('click', onPointerCapture, true);
      win.removeEventListener('scroll', onWindowScroll);
      win.removeEventListener('popstate', onPopState);
      win.removeEventListener('wheel', onUserAbort, true);
      win.removeEventListener('touchmove', onUserAbort, true);
      win.removeEventListener('keydown', onUserKeyAbort, true);
      win.removeEventListener('pointerdown', onScrollbarPointer, true);
    },
  };
}
