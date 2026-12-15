import {
  extractHandleFromHref,
  extractHandleFromUserCell,
  findClosestUserCell,
  isFollowActionTarget,
  isFollowingPage,
} from '../adapters/x-dom';

function resolveClickedUrl(target: EventTarget | null, cell: HTMLElement, origin: string): string | null {
  const el = target instanceof Element ? target : target instanceof Node ? target.parentElement : null;
  const link = el?.closest<HTMLAnchorElement>('a[href]');
  if (link) {
    const rawHref = link.getAttribute('href');
    if (!rawHref) return null;
    try {
      const parsed = new URL(rawHref, origin);
      if (parsed.origin !== origin) return null;
      if (/\/(verified_followers|followers|following)\/?$/i.test(parsed.pathname)) return null;
      const handle = extractHandleFromHref(parsed.pathname);
      return handle ? `${origin}/${handle}` : parsed.href;
    } catch {
      return null;
    }
  }
  const cellHandle = extractHandleFromUserCell(cell);
  return cellHandle ? `${origin}/${cellHandle}` : null;
}

function isTsmEvent(e: Event): boolean {
  if (e.target instanceof Element && e.target.closest('[data-tsm-host]')) return true;
  return e.composedPath().some((n) => n instanceof Element && n.hasAttribute('data-tsm-host'));
}

/**
 * Intercepts primary clicks on /following creator cards so profiles open in a new tab,
 * keeping the /following list mounted at its exact scroll position without X's forced refresh.
 */
export function installFollowingNewTabHandler(
  doc: Document,
  win: Window = doc.defaultView ?? window,
): () => void {
  const onClickCapture = (e: MouseEvent) => {
    if (isTsmEvent(e)) return;
    if (!isFollowingPage(doc.location?.pathname ?? '')) return;
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    if ((win.getSelection?.()?.toString().trim().length ?? 0) > 0) return;
    if (isFollowActionTarget(e.target)) return;

    const cell = findClosestUserCell(e.target);
    if (!cell) return;

    const origin = win.location?.origin || 'https://x.com';
    const targetUrl = resolveClickedUrl(e.target, cell, origin);
    if (!targetUrl) return;

    e.preventDefault();
    e.stopPropagation();
    e.stopImmediatePropagation();
    win.open(targetUrl, '_blank', 'noopener,noreferrer');
  };

  doc.addEventListener('click', onClickCapture, true);
  return () => {
    doc.removeEventListener('click', onClickCapture, true);
  };
}
