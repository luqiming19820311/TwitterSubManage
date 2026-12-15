import { fireEvent, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  computeCellBadgePosition,
  computeCellBadgeRightOffset,
  resolveCellBadgeContainer,
} from '../../src/adapters/x-dom';
import { createEmptyState } from '../../src/domain/types';
import { mountExtensionController } from '../../src/ui/controller';
import { installFollowingNewTabHandler } from '../../src/ui/following-new-tab';
import { createShadowHost } from '../../src/ui/shadow-host';
import { TsmStore } from '../../src/ui/store';

function rect(top: number, left: number, width: number, height: number): DOMRect {
  return {
    top,
    left,
    width,
    height,
    bottom: top + height,
    right: left + width,
    x: left,
    y: top,
    toJSON() {},
  } as DOMRect;
}

describe('v0.1.4 regressions (zero-height cell badge + /following new-tab open)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    document.body.innerHTML = '';
  });

  it('mounts UserCell inline-badge as zero-flow-height cell-overlay and computes right offset left of Following button', () => {
    const overlay = createShadowHost('inline-badge', 'dark', 'cell-overlay');
    expect(overlay.host.getAttribute('data-tsm-badge-mode')).toBe('cell-overlay');
    expect(overlay.host.style.position).toBe('absolute');
    expect(overlay.host.style.overflowAnchor).toBe('none');
    overlay.unmount();

    const doc = new DOMParser().parseFromString(
      `<html><body>
        <button data-testid="UserCell" id="c1">
          <button data-testid="1001-unfollow" id="b1">Following</button>
        </button>
        <button data-testid="UserCell" id="c2"></button>
      </body></html>`,
      'text/html',
    );
    const c1 = doc.getElementById('c1') as HTMLElement;
    const b1 = doc.getElementById('b1') as HTMLElement;
    const c2 = doc.getElementById('c2') as HTMLElement;

    vi.spyOn(c1, 'getBoundingClientRect').mockReturnValue(rect(100, 300, 600, 110));
    vi.spyOn(b1, 'getBoundingClientRect').mockReturnValue(rect(112, 784, 100, 32));
    // cell.right (900) - btn.left (784) + 8 = 124
    expect(computeCellBadgeRightOffset(c1)).toBe(124);
    expect(computeCellBadgeRightOffset(c2)).toBe(122);
  });

  it('opens clicked /following creators in a new tab while leaving follow buttons, badges, external links, and other routes untouched', () => {
    window.history.replaceState({}, '', '/me/following');
    document.body.innerHTML = `
      <main>
        <a id="tab-followers" href="/me/followers">Followers</a>
        <button data-testid="UserCell" id="cell-xiao" type="button">
          <div id="cell-body">晓辉博士 bio</div>
          <a id="profile-link" href="/xiaohuiyuan"><span>晓辉博士</span></a>
          <a id="ext-link" href="https://t.co/external123" target="_blank">link</a>
          <button data-testid="777-unfollow" id="follow-btn" type="button">Following</button>
          <div data-tsm-host="inline-badge"><button id="badge-btn" type="button">+ 分组/备注</button></div>
        </button>
      </main>
    `;

    const openSpy = vi.fn();
    Object.defineProperty(window, 'open', { configurable: true, writable: true, value: openSpy });
    const cleanup = installFollowingNewTabHandler(document, window);

    // 1. Clicking UserCell body opens profile in new tab & prevents default SPA navigation
    const bodyClick = new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 });
    document.getElementById('cell-body')!.dispatchEvent(bodyClick);
    expect(bodyClick.defaultPrevented).toBe(true);
    expect(openSpy).toHaveBeenCalledWith(`${window.location.origin}/xiaohuiyuan`, '_blank', 'noopener,noreferrer');

    // 2. Clicking profile link also opens in new tab
    openSpy.mockClear();
    const linkClick = new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 });
    document.getElementById('profile-link')!.dispatchEvent(linkClick);
    expect(linkClick.defaultPrevented).toBe(true);
    expect(openSpy).toHaveBeenCalledWith(`${window.location.origin}/xiaohuiyuan`, '_blank', 'noopener,noreferrer');

    // 3. Clicking Follow/Unfollow button must NOT open new tab
    openSpy.mockClear();
    const followClick = new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 });
    document.getElementById('follow-btn')!.dispatchEvent(followClick);
    expect(followClick.defaultPrevented).toBe(false);
    expect(openSpy).not.toHaveBeenCalled();

    // 4. Clicking our inline badge must NOT open new tab
    const badgeClick = new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 });
    document.getElementById('badge-btn')!.dispatchEvent(badgeClick);
    expect(openSpy).not.toHaveBeenCalled();

    // 5. Clicking external link inside bio must NOT be intercepted
    const extClick = new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 });
    document.getElementById('ext-link')!.dispatchEvent(extClick);
    expect(extClick.defaultPrevented).toBe(false);
    expect(openSpy).not.toHaveBeenCalled();

    // 6. Clicking /followers tab link must NOT be intercepted
    const tabClick = new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 });
    document.getElementById('tab-followers')!.dispatchEvent(tabClick);
    expect(tabClick.defaultPrevented).toBe(false);
    expect(openSpy).not.toHaveBeenCalled();

    // 7. Ctrl/Meta click is left to browser native behavior
    const modClick = new MouseEvent('click', { bubbles: true, cancelable: true, button: 0, metaKey: true });
    document.getElementById('profile-link')!.dispatchEvent(modClick);
    expect(modClick.defaultPrevented).toBe(false);
    expect(openSpy).not.toHaveBeenCalled();

    // 8. Non-/following route (e.g. /home) is never intercepted
    window.history.replaceState({}, '', '/home');
    const homeClick = new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 });
    document.getElementById('cell-body')!.dispatchEvent(homeClick);
    expect(homeClick.defaultPrevented).toBe(false);
    expect(openSpy).not.toHaveBeenCalled();

    cleanup();
  });

  it('resolves sibling wrapper container for <button data-testid="UserCell"> and aligns badge vertically with Following button', () => {
    const doc = new DOMParser().parseFromString(
      `<html><body>
        <div data-testid="cellInnerDiv" id="single-wrap">
          <div id="cell-holder">
            <button data-testid="UserCell" id="btn-cell" type="button">
              <button data-testid="1001-unfollow" id="follow-btn">Following</button>
            </button>
          </div>
        </div>
        <div id="multi-wrap">
          <button data-testid="UserCell" id="m1" type="button"></button>
          <button data-testid="UserCell" id="m2" type="button"></button>
        </div>
        <div data-testid="UserCell" id="div-cell"></div>
      </body></html>`,
      'text/html',
    );
    const btnCell = doc.getElementById('btn-cell') as HTMLElement;
    const holder = doc.getElementById('cell-holder') as HTMLElement;
    const followBtn = doc.getElementById('follow-btn') as HTMLElement;
    const m1 = doc.getElementById('m1') as HTMLElement;
    const divCell = doc.getElementById('div-cell') as HTMLElement;

    expect(resolveCellBadgeContainer(btnCell)).toBe(holder);
    expect(resolveCellBadgeContainer(m1)).toBe(m1);
    expect(resolveCellBadgeContainer(divCell)).toBe(divCell);

    vi.spyOn(holder, 'getBoundingClientRect').mockReturnValue(rect(100, 300, 600, 110));
    vi.spyOn(btnCell, 'getBoundingClientRect').mockReturnValue(rect(100, 300, 600, 110));
    vi.spyOn(followBtn, 'getBoundingClientRect').mockReturnValue(rect(114, 784, 100, 32));
    // top: 114 - 100 + (32 - 26)/2 = 17; right: 900 - 784 + 8 = 124
    expect(computeCellBadgePosition(btnCell, holder)).toEqual({ top: 17, right: 124 });
  });

  it('hardens cell-overlay Shadow Host z-index/pointer-events and stops pointer/click bubbling to enclosing UserCell', () => {
    const cell = document.createElement('button');
    cell.setAttribute('data-testid', 'UserCell');
    document.body.appendChild(cell);

    const overlay = createShadowHost('inline-badge', 'dark', 'cell-overlay');
    expect(overlay.host.style.zIndex).toBe('20');
    expect(overlay.host.style.pointerEvents).toBe('auto');

    const child = document.createElement('button');
    child.type = 'button';
    overlay.container.appendChild(child);
    cell.appendChild(overlay.host);

    const leaked: string[] = [];
    for (const ev of ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click'] as const) {
      cell.addEventListener(ev, () => leaked.push(ev));
      child.dispatchEvent(new MouseEvent(ev, { bubbles: true, composed: true, cancelable: true }));
    }
    expect(leaked).toEqual([]);
    overlay.unmount();
  });

  it('opens InlineQuickMenu on wrapped <button data-testid="UserCell"> without leaking events, assigns group, and ignores inner scroll', async () => {
    window.history.replaceState({}, '', '/me/following');
    document.body.innerHTML = `
      <main>
        <div data-testid="cellInnerDiv">
          <div id="cell-holder">
            <button data-testid="UserCell" id="btn-cell" type="button">
              <a href="/jysm1987"><span>家有水墨老师</span></a>
              <button data-testid="888888-unfollow" type="button">Following</button>
            </button>
          </div>
        </div>
        <div id="unrelated-scroller"></div>
      </main>
    `;

    const openSpy = vi.fn();
    Object.defineProperty(window, 'open', { configurable: true, writable: true, value: openSpy });

    let mem = createEmptyState();
    const store = new TsmStore({
      async get() { return mem; },
      async set(s) { mem = s; },
      subscribe() { return () => {}; },
    });
    store.createGroup({ name: '国画' });

    const leakedToCell: string[] = [];
    const btnCell = document.getElementById('btn-cell')!;
    for (const ev of ['pointerdown', 'mousedown', 'click'] as const) {
      btnCell.addEventListener(ev, () => leakedToCell.push(ev));
    }

    const ctrl = await mountExtensionController(document, store);
    try {
      const holder = document.getElementById('cell-holder')!;
      const badgeHost = holder.querySelector('[data-tsm-host="inline-badge"]') as HTMLElement | null;
      expect(badgeHost).not.toBeNull();
      expect(btnCell.querySelector('[data-tsm-host="inline-badge"]')).toBeNull();

      const badgeBtn = await waitFor(() => {
        const b = badgeHost!.shadowRoot?.querySelector('button.tsm-badge-chip') as HTMLButtonElement | null;
        expect(b).not.toBeNull();
        return b!;
      });

      fireEvent.pointerDown(badgeBtn, { bubbles: true, composed: true });
      fireEvent.mouseDown(badgeBtn, { bubbles: true, composed: true });
      fireEvent.click(badgeBtn, { bubbles: true, composed: true });

      expect(leakedToCell).toEqual([]);
      expect(openSpy).not.toHaveBeenCalled();

      const qmHost = document.querySelector('[data-tsm-host="quick-menu"]') as HTMLElement;
      const dialog = await waitFor(() => {
        const d = qmHost.shadowRoot?.querySelector('[role="dialog"]') as HTMLElement | null;
        expect(d).not.toBeNull();
        return d!;
      });

      // Unrelated inner element scroll must NOT dismiss the quick menu
      document.getElementById('unrelated-scroller')!.dispatchEvent(new Event('scroll', { bubbles: false }));
      expect(qmHost.shadowRoot?.querySelector('[role="dialog"]')).not.toBeNull();

      // Check group checkbox inside quick menu and verify inline badge updates
      const checkbox = dialog.querySelector('input[type="checkbox"]') as HTMLInputElement;
      fireEvent.click(checkbox);
      await waitFor(() => {
        expect(badgeBtn.textContent).toContain('国画');
      });

      // Document scroll DOES dismiss the quick menu
      document.dispatchEvent(new Event('scroll'));
      await waitFor(() => {
        expect(qmHost.shadowRoot?.querySelector('[role="dialog"]')).toBeNull();
      });
    } finally {
      ctrl.destroy();
    }
  });
});
