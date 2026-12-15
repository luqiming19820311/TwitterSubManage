import type { SidebarPosition } from '../domain/types';
import { X_SELECTORS } from './x-dom';

export interface SidebarMountTarget {
  container: HTMLElement;
  referenceNode: Node | null;
}

export interface PinnedSidebarRect {
  top: number;
  left: number;
  width: number;
  maxHeight: number;
}

const COMPACT_STICKY_MAX_HEIGHT = 140;
const OVERLAY_BAR_MAX_HEIGHT = 160;

export function isSidebarColumnVisible(doc: Document): boolean {
  const sidebar = doc.querySelector<HTMLElement>(X_SELECTORS.sidebarColumn);
  if (!sidebar) return false;
  const view = doc.defaultView;
  if (view) {
    const style = view.getComputedStyle(sidebar);
    if (style.display === 'none' || style.visibility === 'hidden') return false;
    const rect = sidebar.getBoundingClientRect();
    if (rect.width > 0) return rect.width >= 180;
    if (view.innerWidth > 0 && view.innerWidth < 1000) return false;
  }
  return true;
}

function isFixedOrCompactSticky(el: Element, view: Window | null): boolean {
  if (!view) return false;
  const style = view.getComputedStyle(el);
  if (style.position === 'fixed') return true;
  if (style.position === 'sticky') {
    const h = el.getBoundingClientRect().height || parseFloat(style.height) || 0;
    return h > 0 && h < COMPACT_STICKY_MAX_HEIGHT;
  }
  return false;
}

function isBlockedStackContainer(el: Element, view: Window | null): boolean {
  return el.tagName === 'FORM' || el.tagName === 'ASIDE' || isFixedOrCompactSticky(el, view);
}

function isEmptyLayoutSpacer(el: Element): boolean {
  if (el.hasAttribute('data-tsm-host')) return false;
  if ((el.textContent ?? '').trim() !== '') return false;
  return !el.querySelector('a, button, input, textarea, select, img, svg, aside, nav, section, article, form');
}

function findDirectChildOf(ancestor: HTMLElement, descendant: Element): HTMLElement | null {
  let cur: Element | null = descendant;
  while (cur && cur.parentElement && cur.parentElement !== ancestor) {
    cur = cur.parentElement;
  }
  return cur && cur.parentElement === ancestor ? (cur as HTMLElement) : null;
}

function findStackForSingleLandmark(
  root: HTMLElement,
  landmark: Element,
  view: Window | null,
): HTMLElement {
  // Climb past <form>, <aside>, and fixed/compact-sticky search wrappers inside root
  let start: HTMLElement | null = landmark.parentElement;
  let climb: HTMLElement | null = start;
  while (climb && root.contains(climb) && climb !== root) {
    if (isBlockedStackContainer(climb, view)) {
      start = climb.parentElement;
    }
    climb = climb.parentElement;
  }

  let fallback: HTMLElement = root;
  let cur: HTMLElement | null = start;
  while (cur && root.contains(cur)) {
    if (!isBlockedStackContainer(cur, view)) {
      const nonTsmChildren = Array.from(cur.children).filter((c) => !c.hasAttribute('data-tsm-host'));
      if (nonTsmChildren.length >= 2) return cur;
      fallback = cur;
    }
    if (cur === root) break;
    cur = cur.parentElement;
  }
  return fallback;
}

function findLowestCommonAncestor(
  root: HTMLElement,
  a: Element | null,
  b: Element | null,
  view: Window | null,
): HTMLElement {
  if (!a && !b) return root;
  if (a && !b) return findStackForSingleLandmark(root, a, view);
  if (!a && b) return findStackForSingleLandmark(root, b, view);

  const ancestorsA = new Set<HTMLElement>();
  let cur: HTMLElement | null = a!.parentElement;
  while (cur) {
    ancestorsA.add(cur);
    if (cur === root) break;
    cur = cur.parentElement;
  }

  let scan: HTMLElement | null = b!.parentElement;
  while (scan) {
    if (ancestorsA.has(scan) && !isBlockedStackContainer(scan, view)) return scan;
    if (scan === root) break;
    scan = scan.parentElement;
  }
  return root;
}

function skipTsmHosts(start: Element | null, skipSpacers = false): Element | null {
  let cur = start;
  while (cur && (cur.hasAttribute('data-tsm-host') || (skipSpacers && isEmptyLayoutSpacer(cur)))) {
    cur = cur.nextElementSibling;
  }
  return cur;
}

export function findSidebarMountTarget(doc: Document, position: SidebarPosition): SidebarMountTarget | null {
  if (!isSidebarColumnVisible(doc)) return null;
  const sidebar = doc.querySelector<HTMLElement>(X_SELECTORS.sidebarColumn);
  if (!sidebar) return null;

  const view = doc.defaultView;
  const searchInput = sidebar.querySelector(X_SELECTORS.searchBoxInput);
  const whoToFollow = sidebar.querySelector(X_SELECTORS.whoToFollowAside);
  const stackRoot = findLowestCommonAncestor(sidebar, searchInput, whoToFollow, view);

  if (position === 'top') {
    const searchBlock = searchInput ? findDirectChildOf(stackRoot, searchInput) : null;
    return {
      container: stackRoot,
      referenceNode: searchBlock
        ? skipTsmHosts(searchBlock.nextElementSibling, true)
        : skipTsmHosts(stackRoot.firstElementChild, true),
    };
  }
  const wtfBlock = whoToFollow ? findDirectChildOf(stackRoot, whoToFollow) : null;
  return { container: stackRoot, referenceNode: wtfBlock ? skipTsmHosts(wtfBlock.nextElementSibling) : null };
}

function findSearchOverlay(
  sidebar: HTMLElement,
  searchForm: HTMLElement,
  view: Window | null,
  excludeHost?: HTMLElement,
): HTMLElement | null {
  let overlay: HTMLElement | null = null;
  let cur: HTMLElement | null = searchForm;
  while (cur && sidebar.contains(cur)) {
    if ((!excludeHost || !cur.contains(excludeHost)) && view) {
      const style = view.getComputedStyle(cur);
      const pos = style.position;
      if (pos === 'fixed' || pos === 'absolute' || pos === 'sticky') {
        const rect = cur.getBoundingClientRect();
        const h = rect.height || parseFloat(style.height) || 0;
        const validBottom = rect.height <= 0 || (rect.bottom > 0 && rect.bottom <= OVERLAY_BAR_MAX_HEIGHT);
        if (h > 0 && h <= OVERLAY_BAR_MAX_HEIGHT && validBottom) {
          overlay = cur;
        }
      }
    }
    if (cur === sidebar) break;
    cur = cur.parentElement;
  }
  return overlay;
}

function getSearchBarBottom(el: HTMLElement | null): number {
  if (!el) return 0;
  const r = el.getBoundingClientRect();
  return r.height > 0 && r.bottom > 0 && r.bottom <= OVERLAY_BAR_MAX_HEIGHT ? r.bottom : 0;
}

export function computePinnedSidebarRect(doc: Document): PinnedSidebarRect | null {
  if (!isSidebarColumnVisible(doc)) return null;
  const sidebar = doc.querySelector<HTMLElement>(X_SELECTORS.sidebarColumn);
  const sidebarRect = sidebar?.getBoundingClientRect();
  if (!sidebar || !sidebarRect || sidebarRect.width < 180) return null;

  const view = doc.defaultView;
  const searchInput = sidebar.querySelector<HTMLElement>(X_SELECTORS.searchBoxInput);
  let top = 12;
  let left = Math.round(sidebarRect.left);
  let width = Math.round(sidebarRect.width);

  if (searchInput) {
    const searchForm = (searchInput.closest('form') as HTMLElement | null) ?? searchInput;
    const overlay = findSearchOverlay(sidebar, searchForm, view);
    const formRect = searchForm.getBoundingClientRect();
    const overlayBottom = getSearchBarBottom(overlay);
    const formBottom = getSearchBarBottom(searchForm);
    const inputBottom = getSearchBarBottom(searchInput);
    const computedTop = Math.max(
      overlayBottom > 0 ? overlayBottom + 8 : 0,
      formBottom > 0 ? formBottom + 12 : 0,
      inputBottom > 0 ? inputBottom + 14 : 0,
    );
    if (computedTop > 0) top = Math.ceil(computedTop);
    else if (formRect.height === 0) top = 64;
    if (formRect.width >= 180) {
      left = Math.round(formRect.left);
      width = Math.round(formRect.width);
    }
  }

  const maxHeight = Math.max(220, (view?.innerHeight || 900) - top - 16);
  return { top, left, width, maxHeight };
}

export function applyPinnedSidebarLayout(host: HTMLElement, rect: PinnedSidebarRect): void {
  const key = `${rect.top}:${rect.left}:${rect.width}:${rect.maxHeight}`;
  if (host.dataset.tsmPinnedKey === key && host.getAttribute('data-tsm-pinned') === 'true') return;
  host.dataset.tsmPinnedKey = key;
  host.setAttribute('data-tsm-pinned', 'true');
  Object.assign(host.style, {
    position: 'fixed', top: `${rect.top}px`, left: `${rect.left}px`,
    width: `${rect.width}px`, zIndex: '1', paddingTop: '',
  });
  delete host.dataset.tsmTopClearance;
  host.style.setProperty('--tsm-sidebar-max-h', `${rect.maxHeight}px`);
}

export function clearPinnedSidebarLayout(host: HTMLElement): void {
  if (!host.hasAttribute('data-tsm-pinned') && !host.dataset.tsmPinnedKey) return;
  host.removeAttribute('data-tsm-pinned');
  delete host.dataset.tsmPinnedKey;
  Object.assign(host.style, { position: '', top: '', left: '', width: '', zIndex: '' });
  host.style.removeProperty('--tsm-sidebar-max-h');
}

export function measureSidebarTopClearance(
  doc: Document,
  host: HTMLElement,
  position: SidebarPosition,
): number {
  if (position !== 'top' || !host.isConnected || !host.parentElement) return 0;
  const sidebar = doc.querySelector<HTMLElement>(X_SELECTORS.sidebarColumn);
  const searchInput = sidebar?.querySelector<HTMLElement>(X_SELECTORS.searchBoxInput);
  if (!sidebar || !searchInput) return 0;

  const view = doc.defaultView;
  const searchForm = (searchInput.closest('form') as HTMLElement | null) ?? searchInput;
  const overlay = findSearchOverlay(sidebar, searchForm, view, host);

  const hostRect = host.getBoundingClientRect();
  const containerRect = host.parentElement.getBoundingClientRect();
  // paddingTop pushes inner Shadow DOM card down without shifting hostRect.top itself
  const naturalOffsetInContainer = hostRect.top - containerRect.top;
  const formRect = searchForm.getBoundingClientRect();

  let clearance = 0;
  if (overlay) {
    const overlayRect = overlay.getBoundingClientRect();
    const barHeight = Math.ceil(Math.max(overlayRect.height, formRect.bottom - overlayRect.top));
    const atTopBottom = (view?.scrollY ?? 0) < 4 ? Math.ceil(overlayRect.bottom - containerRect.top) : 0;
    const effectiveHeight = Math.max(barHeight, atTopBottom);
    if (effectiveHeight >= 1 && effectiveHeight <= OVERLAY_BAR_MAX_HEIGHT) {
      clearance = Math.max(0, Math.ceil(effectiveHeight - naturalOffsetInContainer));
    }
  }

  if ((view?.scrollY ?? 0) < 4 && formRect.height > 0 && formRect.bottom > 0 && formRect.bottom <= OVERLAY_BAR_MAX_HEIGHT) {
    const directOverlap = Math.ceil(formRect.bottom - hostRect.top);
    if (directOverlap > 0) {
      clearance = Math.max(clearance, directOverlap + 4);
    }
  }

  return clearance;
}

export function applySidebarTopClearance(
  doc: Document,
  host: HTMLElement,
  position: SidebarPosition,
): number {
  const clearance = measureSidebarTopClearance(doc, host, position);
  const next = clearance > 0 ? String(clearance) : '';
  const prev = host.dataset.tsmTopClearance ?? '';
  if (prev !== next) {
    if (clearance > 0) {
      host.style.paddingTop = `${clearance}px`;
      host.dataset.tsmTopClearance = next;
    } else {
      host.style.paddingTop = '';
      delete host.dataset.tsmTopClearance;
    }
  }
  return clearance;
}
