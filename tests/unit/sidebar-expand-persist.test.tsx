import { act, fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { type StorageStateV1, createEmptyState } from '../../src/domain/types';
import { SidebarWidget } from '../../src/ui/SidebarWidget';
import { TsmStore } from '../../src/ui/store';

function createSharedBackend() {
  let persisted: StorageStateV1 = createEmptyState();
  const listeners: Array<(s: StorageStateV1) => void> = [];

  const makeBackend = () => ({
    async get() {
      return structuredClone(persisted);
    },
    async set(next: StorageStateV1) {
      persisted = structuredClone(next);
      for (const fn of listeners) fn(structuredClone(persisted));
    },
    subscribe(fn: (s: StorageStateV1) => void) {
      listeners.push(fn);
      return () => {
        const idx = listeners.indexOf(fn);
        if (idx >= 0) listeners.splice(idx, 1);
      };
    },
  });

  return { makeBackend, getPersisted: () => persisted };
}

describe('SidebarWidget persisted group expand/collapse state', () => {
  it('remembers opened and closed groups across page reloads while keeping untouched groups closed', async () => {
    const shared = createSharedBackend();

    const store1 = new TsmStore(shared.makeBackend());
    await store1.init();
    store1.ingestCaptured(
      [
        { restId: '1001', handle: 'vista8', displayName: '向阳乔木', isFollowing: true },
        { restId: '1002', handle: 'hitw93', displayName: 'Tw93', isFollowing: true },
      ],
      true,
    );
    const gBuilder = store1.createGroup({ name: 'AI builder' });
    const gModel = store1.createGroup({ name: 'AI 大模型重置' });
    const gCompany = store1.createGroup({ name: 'AI 公司负责' });
    store1.setGroupMembership(gBuilder.id, '1001', true);
    store1.setGroupMembership(gModel.id, '1002', true);
    store1.setAccountNote('1001', '用AI开发开源APP，主要是中文社区。');
    await store1.flushWrites();

    // Brand new groups start collapsed
    const firstRender = render(<SidebarWidget store={store1} onOpenManager={() => {}} />);
    const builderBtn1 = screen.getByRole('button', { name: 'AI builder' });
    const modelBtn1 = screen.getByRole('button', { name: 'AI 大模型重置' });
    const companyBtn1 = screen.getByRole('button', { name: 'AI 公司负责' });
    expect(builderBtn1.getAttribute('aria-expanded')).toBe('false');
    expect(modelBtn1.getAttribute('aria-expanded')).toBe('false');
    expect(companyBtn1.getAttribute('aria-expanded')).toBe('false');

    // User opens "AI builder" and leaves the other two closed
    fireEvent.click(builderBtn1);
    expect(builderBtn1.getAttribute('aria-expanded')).toBe('true');
    expect(screen.getByText('用AI开发开源APP，主要是中文社区。')).toBeTruthy();
    await act(() => store1.flushWrites());
    expect(shared.getPersisted().settings.expandedGroupIds).toEqual([gBuilder.id]);

    // Simulate full page refresh (unmount + new TsmStore initialized from persisted storage)
    firstRender.unmount();
    store1.destroy();

    const store2 = new TsmStore(shared.makeBackend());
    await store2.init();
    const secondRender = render(<SidebarWidget store={store2} onOpenManager={() => {}} />);
    const builderBtn2 = screen.getByRole('button', { name: 'AI builder' });
    const modelBtn2 = screen.getByRole('button', { name: 'AI 大模型重置' });
    const companyBtn2 = screen.getByRole('button', { name: 'AI 公司负责' });

    expect(builderBtn2.getAttribute('aria-expanded')).toBe('true');
    expect(screen.getByText('用AI开发开源APP，主要是中文社区。')).toBeTruthy();
    expect(modelBtn2.getAttribute('aria-expanded')).toBe('false');
    expect(companyBtn2.getAttribute('aria-expanded')).toBe('false');

    // User manually closes "AI builder" -> stays closed on subsequent reload
    fireEvent.click(builderBtn2);
    expect(builderBtn2.getAttribute('aria-expanded')).toBe('false');
    await act(() => store2.flushWrites());
    expect(shared.getPersisted().settings.expandedGroupIds).toEqual([]);

    secondRender.unmount();
    store2.destroy();

    const store3 = new TsmStore(shared.makeBackend());
    await store3.init();
    const thirdRender = render(<SidebarWidget store={store3} onOpenManager={() => {}} />);
    expect(screen.getByRole('button', { name: 'AI builder' }).getAttribute('aria-expanded')).toBe('false');
    expect(screen.getByRole('button', { name: 'AI 大模型重置' }).getAttribute('aria-expanded')).toBe('false');
    expect(screen.getByRole('button', { name: 'AI 公司负责' }).getAttribute('aria-expanded')).toBe('false');

    thirdRender.unmount();
    store3.destroy();
  });

  it('syncs expand/collapse state across tabs without race-flipping on concurrent opens', async () => {
    const shared = createSharedBackend();

    const tabA = new TsmStore(shared.makeBackend());
    const tabB = new TsmStore(shared.makeBackend());
    await tabA.init();
    await tabB.init();

    const g1 = tabA.createGroup({ name: 'AI builder' });
    await tabA.flushWrites();

    // Both tabs open the same group concurrently -> idempotent, remains open
    tabA.toggleGroupExpanded(g1.id);
    tabB.toggleGroupExpanded(g1.id);
    await Promise.all([tabA.flushWrites(), tabB.flushWrites()]);
    expect(shared.getPersisted().settings.expandedGroupIds).toEqual([g1.id]);

    // Deleting an expanded group cleans up expandedGroupIds
    tabA.deleteGroup(g1.id);
    await tabA.flushWrites();
    expect(shared.getPersisted().settings.expandedGroupIds).toEqual([]);

    tabA.destroy();
    tabB.destroy();
  });
});
