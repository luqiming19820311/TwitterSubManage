import { fireEvent } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { computePinnedSidebarRect } from '../../src/adapters/x-dom';
import { createFollowingScrollManager } from '../../src/ui/following-scroll';
import { createShadowHost } from '../../src/ui/shadow-host';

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

describe('03-bug regressions', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    sessionStorage.clear();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('03-Bug #1: ignores full-height fixed sidebar wrapper so pinned card never covers Search form', () => {
    const doc = new DOMParser().parseFromString(
      `<html><body>
        <div data-testid="sidebarColumn">
          <div class="full-height-fixed" style="position: fixed; top: 0px; height: 900px;">
            <form class="search-form"><input data-testid="SearchBox_Search_Input" /></form>
          </div>
        </div>
      </body></html>`,
      'text/html',
    );
    const sidebar = doc.querySelector('[data-testid="sidebarColumn"]') as HTMLElement;
    const fullWrapper = doc.querySelector('.full-height-fixed') as HTMLElement;
    const searchForm = doc.querySelector('.search-form') as HTMLElement;
    const searchInput = doc.querySelector('[data-testid="SearchBox_Search_Input"]') as HTMLElement;

    vi.spyOn(sidebar, 'getBoundingClientRect').mockReturnValue(rect(0, 980, 350, 900));
    vi.spyOn(fullWrapper, 'getBoundingClientRect').mockReturnValue(rect(0, 980, 350, 900));
    vi.spyOn(searchForm, 'getBoundingClientRect').mockReturnValue(rect(6, 984, 342, 42));
    vi.spyOn(searchInput, 'getBoundingClientRect').mockReturnValue(rect(12, 1000, 310, 30));

    const computed = computePinnedSidebarRect(doc);
    expect(computed).not.toBeNull();
    expect(computed!.top).toBeGreaterThanOrEqual(60);
  });

  it('03-Bug #2a: bottom pagination Following refresh does not pull user back up', () => {
    window.history.replaceState({}, '', '/me/following');
    document.body.innerHTML = `
      <main>
        <button data-testid="UserCell" id="cell-xiao" type="button">
          <a href="/xiaohuiyuan"><span>晓辉博士</span></a>
        </button>
      </main>
    `;

    let mockScrollY = 1800;
    Object.defineProperty(window, 'scrollY', { configurable: true, get: () => mockScrollY });
    Object.defineProperty(document.documentElement, 'scrollHeight', { configurable: true, get: () => 10000 });
    Object.defineProperty(window, 'innerHeight', { configurable: true, get: () => 900 });
    const scrollToSpy = vi.fn((arg: ScrollToOptions | number, y?: number) => {
      mockScrollY = typeof arg === 'number' ? (y ?? 0) : (arg.top ?? 0);
    });
    window.scrollTo = scrollToSpy as unknown as typeof window.scrollTo;

    const cXiao = document.getElementById('cell-xiao')!;
    vi.spyOn(cXiao, 'getBoundingClientRect').mockImplementation(() => rect(420 + (1800 - mockScrollY), 0, 600, 120));

    const mgr = createFollowingScrollManager(document, window);
    fireEvent.pointerDown(cXiao);
    fireEvent.click(cXiao);

    // Return back, then user scrolls down to bottom (scrollY = 8000)
    window.history.pushState({}, '', '/xiaohuiyuan');
    mgr.onRouteOrDomCheck();
    window.history.replaceState({}, '', '/me/following');
    window.dispatchEvent(new PopStateEvent('popstate'));
    window.dispatchEvent(new WheelEvent('wheel', { deltaY: 500 }));
    mockScrollY = 8000;
    scrollToSpy.mockClear();

    mgr.onFollowingRefreshed();
    vi.advanceTimersByTime(300);
    expect(scrollToSpy).not.toHaveBeenCalled();
    expect(mockScrollY).toBe(8000);

    mgr.destroy();
  });

  it('03-Bug #2b: alternating above/below neighbors never ping-pong and caps at <= 2 unidirectional steps', () => {
    window.history.replaceState({}, '', '/me/following');
    document.body.innerHTML = `
      <main>
        <button data-testid="UserCell" id="c-above" type="button"><a href="/user_above"><span>Above</span></a></button>
        <button data-testid="UserCell" id="c-target" type="button"><a href="/xiaohuiyuan"><span>Target</span></a></button>
        <button data-testid="UserCell" id="c-below" type="button"><a href="/user_below"><span>Below</span></a></button>
      </main>
    `;

    let mockScrollY = 2000;
    Object.defineProperty(window, 'scrollY', { configurable: true, get: () => mockScrollY });
    Object.defineProperty(document.documentElement, 'scrollHeight', { configurable: true, get: () => 8000 });
    Object.defineProperty(window, 'innerHeight', { configurable: true, get: () => 900 });
    const deltas: number[] = [];
    window.scrollTo = vi.fn((arg: ScrollToOptions | number, y?: number) => {
      const next = typeof arg === 'number' ? (y ?? 0) : (arg.top ?? 0);
      deltas.push(next - mockScrollY);
      mockScrollY = next;
    }) as unknown as typeof window.scrollTo;

    vi.spyOn(document.getElementById('c-above')!, 'getBoundingClientRect').mockReturnValue(rect(200, 0, 600, 100));
    vi.spyOn(document.getElementById('c-target')!, 'getBoundingClientRect').mockReturnValue(rect(340, 0, 600, 100));
    vi.spyOn(document.getElementById('c-below')!, 'getBoundingClientRect').mockReturnValue(rect(480, 0, 600, 100));

    const mgr = createFollowingScrollManager(document, window);
    fireEvent.pointerDown(document.getElementById('c-target')!);
    fireEvent.click(document.getElementById('c-target')!);

    window.history.pushState({}, '', '/xiaohuiyuan');
    document.body.innerHTML = '<main></main>';
    mockScrollY = 0;
    mgr.onRouteOrDomCheck();

    // Return with only above neighbor visible -> steps downward once
    window.history.replaceState({}, '', '/me/following');
    document.body.innerHTML = '<main><button data-testid="UserCell" id="only-above" type="button"><a href="/user_above"><span>Above</span></a></button></main>';
    vi.spyOn(document.getElementById('only-above')!, 'getBoundingClientRect').mockReturnValue(rect(100, 0, 600, 100));
    deltas.length = 0;
    window.dispatchEvent(new PopStateEvent('popstate'));

    // Next tick swap to only below neighbor -> must NOT reverse upward!
    vi.advanceTimersByTime(170);
    document.body.innerHTML = '<main><button data-testid="UserCell" id="only-below" type="button"><a href="/user_below"><span>Below</span></a></button></main>';
    vi.spyOn(document.getElementById('only-below')!, 'getBoundingClientRect').mockReturnValue(rect(600, 0, 600, 100));
    vi.advanceTimersByTime(600);

    const positiveMoves = deltas.filter((d) => d > 0).length;
    const negativeMoves = deltas.filter((d) => d < 0).length;
    expect(positiveMoves).toBeGreaterThanOrEqual(1);
    expect(negativeMoves).toBe(0);
    expect(deltas.length).toBeLessThanOrEqual(2);

    mgr.destroy();
  });

  it('03-Bug #2c & #2d: native scrollbar drag aborts restore and inline-badge disables overflow-anchor', () => {
    const badgeHost = createShadowHost('inline-badge', 'dark');
    expect(badgeHost.host.style.overflowAnchor).toBe('none');
    badgeHost.unmount();

    window.history.replaceState({}, '', '/me/following');
    document.body.innerHTML = `
      <main>
        <button data-testid="UserCell" id="c-xiao" type="button"><a href="/xiaohuiyuan"><span>晓辉博士</span></a></button>
      </main>
    `;

    let mockScrollY = 1800;
    Object.defineProperty(window, 'scrollY', { configurable: true, get: () => mockScrollY });
    Object.defineProperty(document.documentElement, 'scrollHeight', { configurable: true, get: () => 8000 });
    Object.defineProperty(window, 'innerHeight', { configurable: true, get: () => 900 });
    window.scrollTo = vi.fn((arg: ScrollToOptions | number, y?: number) => {
      mockScrollY = typeof arg === 'number' ? (y ?? 0) : (arg.top ?? 0);
    }) as unknown as typeof window.scrollTo;

    const cXiao = document.getElementById('c-xiao')!;
    vi.spyOn(cXiao, 'getBoundingClientRect').mockImplementation(() => rect(420 + (1800 - mockScrollY), 0, 600, 120));

    const mgr = createFollowingScrollManager(document, window);
    fireEvent.pointerDown(cXiao);
    fireEvent.click(cXiao);

    window.history.pushState({}, '', '/xiaohuiyuan');
    document.body.innerHTML = '<main></main>';
    mockScrollY = 0;
    mgr.onRouteOrDomCheck();

    window.history.replaceState({}, '', '/me/following');
    document.body.innerHTML = '<main><button data-testid="UserCell" id="c-xiao-2" type="button"><a href="/xiaohuiyuan"><span>晓辉博士</span></a></button></main>';
    const cXiao2 = document.getElementById('c-xiao-2')!;
    vi.spyOn(cXiao2, 'getBoundingClientRect').mockImplementation(() => rect(420 + (1800 - mockScrollY), 0, 600, 120));
    window.dispatchEvent(new PopStateEvent('popstate'));
    expect(mockScrollY).toBe(1800);

    // >80ms later, native scrollbar drag jumps scrollY to 5000 without wheel/pointerdown
    vi.advanceTimersByTime(100);
    mockScrollY = 5000;
    window.dispatchEvent(new Event('scroll'));
    vi.advanceTimersByTime(300);
    expect(mockScrollY).toBe(5000);

    mgr.destroy();
  });
});
