import { type CapturedAccountInput, type XTheme, isNumericRestId, normalizeAvatarUrl, normalizeHandle } from '../domain/types';

export { type PinnedSidebarRect, type SidebarMountTarget, applyPinnedSidebarLayout, applySidebarTopClearance, clearPinnedSidebarLayout, computePinnedSidebarRect, findSidebarMountTarget, isSidebarColumnVisible, measureSidebarTopClearance } from './x-sidebar';

/**
 * SINGLE SOURCE OF TRUTH FOR ALL X (TWITTER) DOM SELECTORS.
 * When X updates its DOM structure, only this file needs updating.
 */
export const X_SELECTORS = {
  primaryColumn: '[data-testid="primaryColumn"]',
  sidebarColumn: '[data-testid="sidebarColumn"]',
  searchBoxInput: '[data-testid="SearchBox_Search_Input"]',
  userCell: '[data-testid="UserCell"]',
  profileUserName: '[data-testid="UserName"]',
  profileFollowWrap: '[data-testid="placementTracking"]',
  unfollowBtn: '[data-testid$="-unfollow"]',
  followBtn: '[data-testid$="-unfollow"], [data-testid$="-follow"]',
  avatarImg: 'img[src*="profile_images"], img[data-tsm-avatar]',
  whoToFollowAside: 'aside[aria-label*="Who to follow"], aside[aria-label*="推荐关注"], [aria-label*="Who to follow"]',
  reactRoot: '#react-root',
} as const;

const RESERVED_PATHS = new Set([
  'home', 'explore', 'notifications', 'messages', 'search', 'settings',
  'compose', 'i', 'lists', 'bookmarks', 'communities', 'premium', 'jobs', 'tos', 'privacy',
]);

export interface RenderedUserCellInfo { cell: HTMLElement; anchor: HTMLElement; account: CapturedAccountInput; }
export interface RenderedProfileInfo { anchor: HTMLElement; account: CapturedAccountInput; }

export function extractHandleFromHref(href: string | null): string | null {
  if (!href) return null;
  const clean = href.split('?')[0]?.split('#')[0] ?? '';
  const match = clean.match(/^\/([A-Za-z0-9_]{1,30})\/?$/);
  if (!match) return null;
  const handle = normalizeHandle(match[1]!);
  if (!handle || RESERVED_PATHS.has(handle)) return null;
  return handle;
}

function extractFollowButtonInfo(root: ParentNode): { restId?: string; isFollowing: boolean } {
  const unfollow = root.querySelector<HTMLElement>(X_SELECTORS.unfollowBtn);
  if (unfollow) {
    const m = unfollow.getAttribute('data-testid')?.match(/^(\d+)-unfollow$/);
    return { restId: m && isNumericRestId(m[1]!) ? m[1] : undefined, isFollowing: true };
  }
  const btn = root.querySelector<HTMLElement>(X_SELECTORS.followBtn);
  const testId = btn?.getAttribute('data-testid');
  if (!testId) return { isFollowing: false };
  const match = testId.match(/^(\d+)-(un)?follow$/);
  return {
    restId: match && isNumericRestId(match[1]!) ? match[1] : undefined,
    isFollowing: Boolean(match?.[2]),
  };
}

export function extractVisibleUserCells(
  doc: Document,
  pathname = doc.location?.pathname ?? '',
): RenderedUserCellInfo[] {
  const cells = doc.querySelectorAll<HTMLElement>(X_SELECTORS.userCell);
  const onFollowingRoute = isFollowingPage(pathname);
  const results: RenderedUserCellInfo[] = [];

  for (const cell of cells) {
    if (cell.closest(X_SELECTORS.sidebarColumn)) continue;

    const links = Array.from(cell.querySelectorAll<HTMLAnchorElement>('a[href^="/"]'));
    let handle: string | null = null;
    let displayName = '';

    for (const link of links) {
      const candidate = extractHandleFromHref(link.getAttribute('href'));
      if (!candidate) continue;
      if (!handle) handle = candidate;
      if (candidate !== handle) continue;
      const text = link.textContent?.trim() ?? '';
      if (text && !text.startsWith('@') && !displayName) {
        displayName = text;
      }
    }

    if (!handle) continue;
    const followInfo = extractFollowButtonInfo(cell);
    const isFollowing = followInfo.isFollowing || (onFollowingRoute && !cell.querySelector('[data-testid$="-follow"]'));
    // Only auto-surface badges / capture cells that are followed or on /following
    if (!isFollowing) continue;

    const avatarImg = cell.querySelector<HTMLImageElement>(X_SELECTORS.avatarImg);
    const avatarUrl = normalizeAvatarUrl(avatarImg?.src);

    results.push({
      cell, anchor: cell,
      account: { restId: followInfo.restId, handle, displayName: displayName || handle, avatarUrl, isFollowing: true },
    });
  }

  return results;
}

export function extractProfilePageAccount(
  doc: Document,
  pathname = doc.location?.pathname ?? '',
): RenderedProfileInfo | null {
  const handle = extractHandleFromHref(pathname);
  if (!handle) return null;

  const scope: ParentNode = doc.querySelector<HTMLElement>(X_SELECTORS.primaryColumn) ?? doc;
  const userNameEl = scope.querySelector<HTMLElement>(X_SELECTORS.profileUserName);
  if (!userNameEl || userNameEl.closest(X_SELECTORS.sidebarColumn)) return null;

  // Guard against SPA route transition where pathname changed before profile DOM updated
  const renderedText = userNameEl.textContent ?? '';
  const expectedHandle = `@${handle}`;
  const leafSpans = Array.from(userNameEl.querySelectorAll('span')).filter((el) => el.children.length === 0);
  const hasExactHandle =
    leafSpans.length > 0
      ? leafSpans.some((el) => el.textContent?.trim().toLowerCase() === expectedHandle)
      : new RegExp(`(?:^|\\s)@${handle}(?![A-Za-z0-9_])`, 'i').test(renderedText);
  if (!hasExactHandle) return null;

  const spanTexts = Array.from(userNameEl.querySelectorAll('span'))
    .map((el) => el.textContent?.trim() ?? '')
    .filter((t) => t.length > 0 && !t.startsWith('@'));
  const fallbackText = renderedText.replace(new RegExp(`@${handle}`, 'i'), '').trim();
  const displayName = spanTexts[0] || fallbackText || handle;

  // Strictly locate profile header follow button, excluding sidebar & UserCells; never fall back to full doc
  let restId: string | undefined;
  let isFollowing = false;
  const wraps = Array.from(scope.querySelectorAll<HTMLElement>(X_SELECTORS.profileFollowWrap));
  for (const wrap of wraps) {
    if (wrap.closest(X_SELECTORS.sidebarColumn) || wrap.closest(X_SELECTORS.userCell)) continue;
    const info = extractFollowButtonInfo(wrap);
    if (info.restId) {
      restId = info.restId;
      isFollowing = info.isFollowing;
      break;
    }
  }

  return { anchor: userNameEl, account: { restId, handle, displayName, isFollowing } };
}

function parseOpaqueRgb(bg: string): [number, number, number] | null {
  if (!bg || bg === 'transparent') return null;
  const nums = bg.match(/[\d.]+/g)?.map(Number);
  if (!nums || nums.length < 3) return null;
  if (nums.length >= 4 && nums[3] === 0) return null;
  return [nums[0]!, nums[1]!, nums[2]!];
}

export function detectXTheme(doc: Document): XTheme {
  const view = doc.defaultView;
  const candidates: Array<Element | null> = [doc.body, doc.documentElement, doc.querySelector(X_SELECTORS.reactRoot)];
  for (const el of candidates) {
    if (!el) continue;
    const bg = (view ? view.getComputedStyle(el).backgroundColor : '') || (el as HTMLElement).style?.backgroundColor || '';
    const rgb = parseOpaqueRgb(bg);
    if (!rgb) continue;
    const [r, g, b] = rgb;
    const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    if (lum >= 180) return 'light';
    if (b - r >= 12 && b >= 30) return 'dim';
    return 'dark';
  }
  return 'dark';
}

export function extractHandleFromUserCell(cell: Element): string | null {
  const links = Array.from(cell.querySelectorAll<HTMLAnchorElement>('a[href^="/"]'));
  for (const link of links) {
    const candidate = extractHandleFromHref(link.getAttribute('href'));
    if (candidate) return candidate;
  }
  return null;
}

function asElement(target: EventTarget | null): Element | null {
  return target instanceof Element ? target : target instanceof Node ? target.parentElement : null;
}

export function findClosestUserCell(target: EventTarget | null): HTMLElement | null {
  const el = asElement(target);
  if (!el || el.closest('[data-tsm-host]')) return null;
  const cell = el.closest<HTMLElement>(X_SELECTORS.userCell);
  if (!cell || cell.closest(X_SELECTORS.sidebarColumn)) return null;
  return cell;
}

export function isFollowActionTarget(target: EventTarget | null): boolean {
  return Boolean(asElement(target)?.closest(X_SELECTORS.followBtn));
}

export function findVisibleUserCellNeighbors(
  doc: Document,
  anchorHandle: string,
): { above: string[]; below: string[] } {
  const norm = normalizeHandle(anchorHandle);
  if (!norm) return { above: [], below: [] };
  const rows: Array<{ handle: string; top: number; idx: number }> = [];
  const cells = doc.querySelectorAll<HTMLElement>(X_SELECTORS.userCell);
  let idx = 0;
  for (const cell of cells) {
    if (cell.closest(X_SELECTORS.sidebarColumn)) continue;
    const handle = extractHandleFromUserCell(cell);
    if (!handle) continue;
    rows.push({ handle, top: cell.getBoundingClientRect().top, idx: idx++ });
  }
  rows.sort((a, b) => (a.top - b.top) || (a.idx - b.idx));
  const anchorIdx = rows.findIndex((r) => r.handle === norm);
  if (anchorIdx < 0) return { above: [], below: [] };
  return {
    above: rows.slice(Math.max(0, anchorIdx - 4), anchorIdx).map((r) => r.handle),
    below: rows.slice(anchorIdx + 1, anchorIdx + 5).map((r) => r.handle),
  };
}

export function findUserCellByHandle(doc: Document, handle: string): HTMLElement | null {
  const target = normalizeHandle(handle);
  if (!target) return null;
  const cells = doc.querySelectorAll<HTMLElement>(X_SELECTORS.userCell);
  for (const cell of cells) {
    if (cell.closest(X_SELECTORS.sidebarColumn)) continue;
    if (extractHandleFromUserCell(cell) === target) return cell;
  }
  return null;
}

export function findTopVisibleUserCell(doc: Document): { handle: string; viewportTop: number } | null {
  const cells = doc.querySelectorAll<HTMLElement>(X_SELECTORS.userCell);
  let best: { handle: string; viewportTop: number } | null = null;
  for (const cell of cells) {
    if (cell.closest(X_SELECTORS.sidebarColumn)) continue;
    const rect = cell.getBoundingClientRect();
    if (rect.height <= 0 || rect.bottom <= 0) continue;
    const handle = extractHandleFromUserCell(cell);
    if (!handle) continue;
    if (!best || (rect.top >= 0 && best.viewportTop < 0) || (rect.top >= 0 && rect.top < best.viewportTop)) {
      best = { handle, viewportTop: rect.top };
      if (rect.top >= 0 && rect.top < 120) break;
    }
  }
  return best;
}

export function resolveCellBadgeContainer(cell: HTMLElement): HTMLElement {
  const parent = cell.parentElement;
  if (
    cell.tagName === 'BUTTON' && parent && parent !== cell.ownerDocument?.body &&
    parent.querySelectorAll(X_SELECTORS.userCell).length === 1
  ) {
    return parent;
  }
  return cell;
}

export function computeCellBadgePosition(cell: HTMLElement, container: HTMLElement): { top: number; right: number } {
  const followBtn = cell.querySelector<HTMLElement>(X_SELECTORS.followBtn);
  const containerRect = container.getBoundingClientRect();
  const cellRect = cell.getBoundingClientRect();
  const btnRect = followBtn?.getBoundingClientRect();

  let right = 122;
  if (btnRect && btnRect.width > 0) {
    const refRight = containerRect.width > 0 ? containerRect.right : cellRect.right;
    if (refRight > 0) right = Math.max(96, Math.min(200, Math.round(refRight - btnRect.left + 8)));
  }

  let top = 14;
  if (containerRect.height > 0 && btnRect && btnRect.height > 0) {
    top = Math.max(4, Math.round(btnRect.top - containerRect.top + (btnRect.height - 26) / 2));
  } else if (containerRect.height > 0 && cellRect.height > 0) {
    top = Math.max(4, Math.round(cellRect.top - containerRect.top + 14));
  }
  return { top, right };
}

export function computeCellBadgeRightOffset(cell: HTMLElement): number {
  return computeCellBadgePosition(cell, cell).right;
}

export function hasVisibleFollowingCells(doc: Document): boolean {
  return Array.from(doc.querySelectorAll<HTMLElement>(X_SELECTORS.userCell)).some(
    (cell) => !cell.closest(X_SELECTORS.sidebarColumn),
  );
}

export function isFollowingPage(pathname: string): boolean { return /\/following\/?$/i.test(pathname); }
