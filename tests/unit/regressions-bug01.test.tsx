import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  applySidebarTopClearance,
  findSidebarMountTarget,
  measureSidebarTopClearance,
} from '../../src/adapters/x-dom';
import { createEmptyState } from '../../src/domain/types';
import { createGroup, upsertCapturedAccounts } from '../../src/storage/repo';
import { SidebarWidget } from '../../src/ui/SidebarWidget';
import { createFollowingScrollManager } from '../../src/ui/following-scroll';
import { TsmStore } from '../../src/ui/store';

function createMemoryStoreWithGroups() {
  let mem = createEmptyState();
  const store = new TsmStore({
    async get() { return mem; },
    async set(s) { mem = s; },
    subscribe() { return () => {}; },
  });
  store.ingestCaptured(
    [{ restId: '1001', handle: 'xiaohuiyuan', displayName: '晓辉博士', isFollowing: true }],
    true,
  );
  const g1 = store.createGroup({ name: 'AI工程' });
  store.setGroupMembership(g1.id, '1001', true);
  store.setAccountNote('1001', '核心 AI 博主');
  return { store, g1 };
}

describe('01-bug regressions', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    sessionStorage.clear();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('Bug 1A: skips spacer, avoids fixed search wrapper, and computes top clearance', () => {
    // 1. Skips empty layout spacer after fixed search bar
    const doc1 = new DOMParser().parseFromString(
      `<html><body>
        <div data-testid="sidebarColumn">
          <div class="stack">
            <div class="search-fixed" style="position: fixed; height: 53px;">
              <form><input data-testid="SearchBox_Search_Input" /></form>
            </div>
            <div class="spacer"></div>
            <aside aria-label="Who to follow">Who to follow</aside>
          </div>
        </div>
      </body></html>`,
      'text/html',
    );
    const target1 = findSidebarMountTarget(doc1, 'top');
    expect(target1?.container.className).toBe('stack');
    expect((target1?.referenceNode as HTMLElement | null)?.tagName).toBe('ASIDE');

    // 2. Without Who to follow, never mounts inside position:fixed search wrapper
    const doc2 = new DOMParser().parseFromString(
      `<html><body>
        <div data-testid="sidebarColumn">
          <div class="outer-stack">
            <div class="search-fixed" style="position: fixed; height: 53px;">
              <form><input data-testid="SearchBox_Search_Input" /></form>
              <div class="extra-pill">Filter</div>
            </div>
            <div class="footer">Terms</div>
          </div>
        </div>
      </body></html>`,
      'text/html',
    );
    const target2 = findSidebarMountTarget(doc2, 'top');
    expect(target2?.container.className).toBe('outer-stack');

    // 3. Measures >= 53px top clearance when fixed search overlaps host top
    const doc3 = new DOMParser().parseFromString(
      `<html><body>
        <div data-testid="sidebarColumn">
          <div class="stack">
            <div class="search-fixed" style="position: fixed; top: 0px; height: 53px;">
              <form class="search-form"><input data-testid="SearchBox_Search_Input" /></form>
            </div>
            <div data-tsm-host="sidebar"></div>
          </div>
        </div>
      </body></html>`,
      'text/html',
    );
    const searchFixed = doc3.querySelector('.search-fixed') as HTMLElement;
    const searchForm = doc3.querySelector('.search-form') as HTMLElement;
    const stack = doc3.querySelector('.stack') as HTMLElement;
    const host = doc3.querySelector('[data-tsm-host="sidebar"]') as HTMLElement;

    vi.spyOn(searchFixed, 'getBoundingClientRect').mockReturnValue({
      top: 0, bottom: 53, left: 0, right: 350, width: 350, height: 53, x: 0, y: 0, toJSON() {},
    });
    vi.spyOn(searchForm, 'getBoundingClientRect').mockReturnValue({
      top: 6, bottom: 48, left: 0, right: 350, width: 350, height: 42, x: 0, y: 6, toJSON() {},
    });
    vi.spyOn(stack, 'getBoundingClientRect').mockReturnValue({
      top: 0, bottom: 600, left: 0, right: 350, width: 350, height: 600, x: 0, y: 0, toJSON() {},
    });
    vi.spyOn(host, 'getBoundingClientRect').mockReturnValue({
      top: 0, bottom: 200, left: 0, right: 350, width: 350, height: 200, x: 0, y: 0, toJSON() {},
    });

    expect(measureSidebarTopClearance(doc3, host, 'top')).toBeGreaterThanOrEqual(53);
    const firstPad = applySidebarTopClearance(doc3, host, 'top');
    const secondPad = applySidebarTopClearance(doc3, host, 'top');
    expect(secondPad).toBe(firstPad);
    expect(host.style.paddingTop).toBe(`${firstPad}px`);
    expect(measureSidebarTopClearance(doc3, host, 'bottom')).toBe(0);
  });

  it('Bug 1B: createGroup does not auto-expand and SidebarWidget remembers user expand/collapse state', () => {
    let repoState = createEmptyState();
    repoState = upsertCapturedAccounts(repoState, [{ restId: '1', handle: 'a', isFollowing: true }], 100);
    const created = createGroup(repoState, { name: '分组1' }, 101);
    expect(created.state.settings.expandedGroupIds).toEqual([]);

    const { store, g1 } = createMemoryStoreWithGroups();
    expect(store.getState().settings.expandedGroupIds).toEqual([]);

    render(<SidebarWidget store={store} onOpenManager={() => {}} />);
    const toggleBtn = screen.getByRole('button', { name: 'AI工程' });
    expect(toggleBtn.getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByText('核心 AI 博主')).toBeNull();
    expect(screen.queryByRole('link', { name: '看本组推文' })).toBeNull();

    fireEvent.click(toggleBtn);
    expect(toggleBtn.getAttribute('aria-expanded')).toBe('true');
    expect(store.getState().settings.expandedGroupIds).toContain(g1.id);
    expect(screen.getByText('核心 AI 博主')).toBeTruthy();
    expect(screen.getByRole('link', { name: '看本组推文' })).toBeTruthy();

    fireEvent.click(toggleBtn);
    expect(toggleBtn.getAttribute('aria-expanded')).toBe('false');
    expect(store.getState().settings.expandedGroupIds).not.toContain(g1.id);
  });

  it('Bug 2: restores /following scroll & clicked creator viewport offset on popstate return', () => {
    window.history.replaceState({}, '', '/me/following');
    document.body.innerHTML = `
      <main>
        <a href="/me/followers">Followers</a>
        <a href="/me/following">Following</a>
        <div data-testid="UserCell" id="cell-xiao">
          <a href="/xiaohuiyuan"><span>晓辉博士</span></a>
          <a href="/xiaohuiyuan"><span>@xiaohuiyuan</span></a>
          <button data-testid="777-unfollow" type="button">Following</button>
        </div>
      </main>
    `;

    let mockScrollY = 1800;
    Object.defineProperty(window, 'scrollY', { configurable: true, get: () => mockScrollY });
    Object.defineProperty(document.documentElement, 'scrollHeight', { configurable: true, get: () => 4000 });
    Object.defineProperty(window, 'innerHeight', { configurable: true, get: () => 900 });
    const scrollToSpy = vi.fn((arg: ScrollToOptions | number, y?: number) => {
      mockScrollY = typeof arg === 'number' ? (y ?? 0) : (arg.top ?? 0);
    });
    window.scrollTo = scrollToSpy as unknown as typeof window.scrollTo;

    const cell = document.getElementById('cell-xiao') as HTMLElement;
    vi.spyOn(cell, 'getBoundingClientRect').mockImplementation(() => ({
      top: 420 + (1800 - mockScrollY),
      bottom: 500 + (1800 - mockScrollY),
      left: 0, right: 600, width: 600, height: 80, x: 0, y: 0, toJSON() {},
    }));

    const mgr = createFollowingScrollManager(document, window);
    // User clicks creator on /me/following
    const nameLink = cell.querySelector('a')!;
    fireEvent.pointerDown(nameLink);
    fireEvent.click(nameLink);

    // SPA navigates to creator profile and resets scroll
    window.history.pushState({}, '', '/xiaohuiyuan');
    document.body.innerHTML = '<main><h1>晓辉博士</h1></main>';
    mockScrollY = 0;
    mgr.onRouteOrDomCheck();

    // User clicks Back -> popstate back to /me/following with scrollY=0, then X mounts UserCells after 120ms
    window.history.replaceState({}, '', '/me/following');
    mockScrollY = 0;
    window.dispatchEvent(new PopStateEvent('popstate'));
    mgr.onRouteOrDomCheck();

    vi.advanceTimersByTime(120);
    document.body.innerHTML = `
      <main>
        <div data-testid="UserCell" id="cell-xiao-2">
          <a href="/xiaohuiyuan"><span>晓辉博士</span></a>
          <button data-testid="777-unfollow" type="button">Following</button>
        </div>
      </main>
    `;
    const cell2 = document.getElementById('cell-xiao-2') as HTMLElement;
    vi.spyOn(cell2, 'getBoundingClientRect').mockImplementation(() => ({
      top: 420 + (1800 - mockScrollY),
      bottom: 500 + (1800 - mockScrollY),
      left: 0, right: 600, width: 600, height: 80, x: 0, y: 0, toJSON() {},
    }));

    mgr.onRouteOrDomCheck();
    vi.advanceTimersByTime(100);
    expect(mockScrollY).toBe(1800);
    expect(Math.round(cell2.getBoundingClientRect().top)).toBe(420);

    // Wheel aborts restore immediately
    window.history.pushState({}, '', '/xiaohuiyuan');
    document.body.innerHTML = '<main><h1>晓辉博士</h1></main>';
    mgr.onRouteOrDomCheck();
    window.history.replaceState({}, '', '/me/following');
    mockScrollY = 0;
    window.dispatchEvent(new PopStateEvent('popstate'));
    window.dispatchEvent(new WheelEvent('wheel', { deltaY: 120 }));
    document.body.innerHTML = `
      <main>
        <div data-testid="UserCell" id="cell-xiao-3">
          <a href="/xiaohuiyuan"><span>晓辉博士</span></a>
          <button data-testid="777-unfollow" type="button">Following</button>
        </div>
      </main>
    `;
    const cell3 = document.getElementById('cell-xiao-3') as HTMLElement;
    vi.spyOn(cell3, 'getBoundingClientRect').mockImplementation(() => ({
      top: 420 + (1800 - mockScrollY),
      bottom: 500 + (1800 - mockScrollY),
      left: 0, right: 600, width: 600, height: 80, x: 0, y: 0, toJSON() {},
    }));
    mgr.onRouteOrDomCheck();
    vi.advanceTimersByTime(200);
    expect(mockScrollY).toBe(0);

    // Clicking /followers tab clears snapshot
    fireEvent.pointerDown(cell3.querySelector('a')!);
    document.body.innerHTML = '<main><a id="tab-f" href="/me/followers">Followers</a></main>';
    const tabF = document.getElementById('tab-f')!;
    fireEvent.pointerDown(tabF);
    fireEvent.click(tabF);
    expect(sessionStorage.getItem('tsm_following_scroll_v1')).toBeNull();

    mgr.destroy();
  });
});
