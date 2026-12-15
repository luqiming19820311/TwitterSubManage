import { fireEvent } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  applyPinnedSidebarLayout,
  clearPinnedSidebarLayout,
  computePinnedSidebarRect,
} from '../../src/adapters/x-dom';
import { createFollowingScrollManager } from '../../src/ui/following-scroll';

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

describe('02-bug regressions', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    sessionStorage.clear();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('02-Bug #1: computePinnedSidebarRect aligns below fixed search and apply/clear layout is idempotent', () => {
    const doc = new DOMParser().parseFromString(
      `<html><body>
        <div data-testid="sidebarColumn">
          <div class="search-fixed" style="position: fixed; top: 0px; height: 53px;">
            <form class="search-form"><input data-testid="SearchBox_Search_Input" /></form>
          </div>
        </div>
        <div data-tsm-host="sidebar"></div>
      </body></html>`,
      'text/html',
    );
    const sidebar = doc.querySelector('[data-testid="sidebarColumn"]') as HTMLElement;
    const searchFixed = doc.querySelector('.search-fixed') as HTMLElement;
    const searchForm = doc.querySelector('.search-form') as HTMLElement;
    const host = doc.querySelector('[data-tsm-host="sidebar"]') as HTMLElement;

    vi.spyOn(sidebar, 'getBoundingClientRect').mockReturnValue(rect(0, 980, 350, 900));
    vi.spyOn(searchFixed, 'getBoundingClientRect').mockReturnValue(rect(0, 980, 350, 53));
    vi.spyOn(searchForm, 'getBoundingClientRect').mockReturnValue(rect(6, 984, 342, 42));

    const computed = computePinnedSidebarRect(doc);
    expect(computed).not.toBeNull();
    expect(computed!.top).toBe(61);
    expect(computed!.left).toBe(984);
    expect(computed!.width).toBe(342);
    expect(computed!.maxHeight).toBeGreaterThanOrEqual(220);

    applyPinnedSidebarLayout(host, computed!);
    expect(host.getAttribute('data-tsm-pinned')).toBe('true');
    expect(host.style.position).toBe('fixed');
    expect(host.style.top).toBe('61px');
    expect(host.style.left).toBe('984px');
    expect(host.style.width).toBe('342px');
    expect(host.style.getPropertyValue('--tsm-sidebar-max-h')).toBe(`${computed!.maxHeight}px`);

    const prevKey = host.dataset.tsmPinnedKey;
    applyPinnedSidebarLayout(host, computed!);
    expect(host.dataset.tsmPinnedKey).toBe(prevKey);

    clearPinnedSidebarLayout(host);
    expect(host.hasAttribute('data-tsm-pinned')).toBe(false);
    expect(host.style.position).toBe('');
    expect(host.style.top).toBe('');
    expect(host.style.getPropertyValue('--tsm-sidebar-max-h')).toBe('');
  });

  it('02-Bug #2a & #2b: captures <button data-testid="UserCell">, skips follow button, and ignores programmatic scrollTo(0)', () => {
    window.history.replaceState({}, '', '/me/following');
    document.body.innerHTML = `
      <main>
        <button data-testid="UserCell" id="cell-above" type="button">
          <a href="/i01de6688"><span>何童鞋</span></a>
          <button data-testid="111-unfollow" type="button">Following</button>
        </button>
        <button data-testid="UserCell" id="cell-xiao" type="button">
          <div id="xiao-bio">百万粉丝科技博主</div>
          <a href="/xiaohuiyuan"><span>晓辉博士</span></a>
          <button data-testid="777-unfollow" type="button">Following</button>
        </button>
        <button data-testid="UserCell" id="cell-below" type="button">
          <a href="/alchainhust"><span>花叔</span></a>
          <button data-testid="222-unfollow" type="button">Following</button>
        </button>
      </main>
    `;

    let mockScrollY = 1800;
    Object.defineProperty(window, 'scrollY', { configurable: true, get: () => mockScrollY });
    Object.defineProperty(document.documentElement, 'scrollHeight', { configurable: true, get: () => 5000 });
    Object.defineProperty(window, 'innerHeight', { configurable: true, get: () => 900 });

    const cAbove = document.getElementById('cell-above')!;
    const cXiao = document.getElementById('cell-xiao')!;
    const cBelow = document.getElementById('cell-below')!;
    vi.spyOn(cAbove, 'getBoundingClientRect').mockImplementation(() => rect(280 + (1800 - mockScrollY), 0, 600, 120));
    vi.spyOn(cXiao, 'getBoundingClientRect').mockImplementation(() => rect(420 + (1800 - mockScrollY), 0, 600, 120));
    vi.spyOn(cBelow, 'getBoundingClientRect').mockImplementation(() => rect(560 + (1800 - mockScrollY), 0, 600, 120));

    const mgr = createFollowingScrollManager(document, window);

    // Follow/Unfollow button must NOT record snapshot
    const unfollowBtn = cXiao.querySelector('[data-testid="777-unfollow"]')!;
    fireEvent.pointerDown(unfollowBtn);
    fireEvent.click(unfollowBtn);
    expect(sessionStorage.getItem('tsm_following_scroll_v1')).toBeNull();

    // Clicking <button data-testid="UserCell"> body records anchor + neighbors
    const bio = document.getElementById('xiao-bio')!;
    fireEvent.pointerDown(bio);
    fireEvent.click(bio);

    const saved1 = JSON.parse(sessionStorage.getItem('tsm_following_scroll_v1') || '{}');
    expect(saved1.anchorHandle).toBe('xiaohuiyuan');
    expect(saved1.scrollY).toBe(1800);
    expect(saved1.aboveHandles).toContain('i01de6688');
    expect(saved1.belowHandles).toContain('alchainhust');

    // Programmatic scrollTo(0) after click-lock expires without user scroll input must NOT wipe snapshot
    vi.advanceTimersByTime(1600);
    mockScrollY = 0;
    window.dispatchEvent(new Event('scroll'));
    vi.advanceTimersByTime(200);
    const saved2 = JSON.parse(sessionStorage.getItem('tsm_following_scroll_v1') || '{}');
    expect(saved2.scrollY).toBe(1800);
    expect(saved2.anchorHandle).toBe('xiaohuiyuan');

    mgr.destroy();
  });

  it('02-Bug #2c: re-arms on delayed Following refresh and probes upward when drifted neighbor is below', () => {
    window.history.replaceState({}, '', '/me/following');
    document.body.innerHTML = `
      <main>
        <button data-testid="UserCell" id="cell-xiao" type="button">
          <a href="/xiaohuiyuan"><span>晓辉博士</span></a>
        </button>
        <button data-testid="UserCell" id="cell-below" type="button">
          <a href="/alchainhust"><span>花叔</span></a>
        </button>
      </main>
    `;

    let mockScrollY = 1800;
    let xiaoActualY = 1800 + 420; // page Y of xiaohuiyuan
    Object.defineProperty(window, 'scrollY', { configurable: true, get: () => mockScrollY });
    Object.defineProperty(document.documentElement, 'scrollHeight', { configurable: true, get: () => 5000 });
    Object.defineProperty(window, 'innerHeight', { configurable: true, get: () => 900 });
    window.scrollTo = vi.fn((arg: ScrollToOptions | number, y?: number) => {
      mockScrollY = typeof arg === 'number' ? (y ?? 0) : (arg.top ?? 0);
    }) as unknown as typeof window.scrollTo;

    const cXiao = document.getElementById('cell-xiao')!;
    const cBelow = document.getElementById('cell-below')!;
    vi.spyOn(cXiao, 'getBoundingClientRect').mockImplementation(() => rect(xiaoActualY - mockScrollY, 0, 600, 120));
    vi.spyOn(cBelow, 'getBoundingClientRect').mockImplementation(() => rect(xiaoActualY + 140 - mockScrollY, 0, 600, 120));

    const mgr = createFollowingScrollManager(document, window);
    fireEvent.pointerDown(cXiao);
    fireEvent.click(cXiao);

    // Navigate to profile and return
    window.history.pushState({}, '', '/xiaohuiyuan');
    document.body.innerHTML = '<main><h1>晓辉博士</h1></main>';
    mockScrollY = 0;
    mgr.onRouteOrDomCheck();

    window.history.replaceState({}, '', '/me/following');
    mockScrollY = 0;
    window.dispatchEvent(new PopStateEvent('popstate'));

    // At t=1000ms (after initial render), X refreshes Following, shifts xiaohuiyuan up by -600px (page Y = 1620),
    // resets scrollY=0, and virtual list initially shows only neighbor @alchainhust around scrollY=1800
    vi.advanceTimersByTime(1000);
    xiaoActualY = 1620;
    mockScrollY = 0;
    document.body.innerHTML = `
      <main>
        <button data-testid="UserCell" id="cell-below-only" type="button">
          <a href="/alchainhust"><span>花叔</span></a>
        </button>
      </main>
    `;
    const cBelowOnly = document.getElementById('cell-below-only')!;
    vi.spyOn(cBelowOnly, 'getBoundingClientRect').mockImplementation(() => rect(xiaoActualY + 140 - mockScrollY, 0, 600, 120));
    mgr.onFollowingRefreshed();

    // Advance enough for neighbor probe upward, then mount drifted @xiaohuiyuan
    vi.advanceTimersByTime(300);
    expect(mockScrollY).toBeLessThan(1800);
    expect(mockScrollY).toBeGreaterThan(500);

    document.body.innerHTML = `
      <main>
        <button data-testid="UserCell" id="cell-xiao-drifted" type="button">
          <a href="/xiaohuiyuan"><span>晓辉博士</span></a>
        </button>
        <button data-testid="UserCell" id="cell-below-2" type="button">
          <a href="/alchainhust"><span>花叔</span></a>
        </button>
      </main>
    `;
    const cXiaoDrifted = document.getElementById('cell-xiao-drifted')!;
    vi.spyOn(cXiaoDrifted, 'getBoundingClientRect').mockImplementation(() => rect(xiaoActualY - mockScrollY, 0, 600, 120));
    mgr.onRouteOrDomCheck();
    vi.advanceTimersByTime(150);

    expect(Math.round(cXiaoDrifted.getBoundingClientRect().top)).toBe(420);
    expect(mockScrollY).toBe(1200);

    mgr.destroy();
  });
});
