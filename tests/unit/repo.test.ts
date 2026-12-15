import { describe, expect, it } from 'vitest';
import { createEmptyState, normalizeListUrl } from '../../src/domain/types';
import {
  createGroup,
  deleteGroup,
  getAccountGroupIds,
  getSortedGroups,
  moveGroup,
  reorderAccounts,
  reorderGroups,
  setAccountNote,
  setGroupMembership,
  setSidebarPosition,
  toggleGroupExpanded,
  updateGroup,
  upsertCapturedAccounts,
} from '../../src/storage/repo';

describe('Storage repo & rest_id primary-key invariants', () => {
  it('preserves group memberships and notes when a creator renames their @handle', () => {
    let state = createEmptyState();
    state = upsertCapturedAccounts(state, [
      { restId: '1001', handle: '@OldHandle', displayName: 'Lin Chen', bio: 'ML' },
    ], 1000);

    const created = createGroup(state, { name: 'AI工程' }, 1001);
    state = setGroupMembership(created.state, created.group.id, '1001', true, 1002);
    state = setAccountNote(state, '1001', '大模型推理优化干货');

    // Creator later renames handle on X while numeric rest_id stays 1001
    state = upsertCapturedAccounts(state, [
      { restId: '1001', handle: 'NewHandle_AI', displayName: 'Lin Chen (New)' },
    ], 2000);

    expect(Object.keys(state.accounts)).toEqual(['1001']);
    expect(state.accounts['1001']?.handle).toBe('newhandle_ai');
    expect(state.accounts['1001']?.displayName).toBe('Lin Chen (New)');
    expect(state.accounts['1001']?.note).toBe('大模型推理优化干货');
    expect(getAccountGroupIds(state, '1001')).toEqual([created.group.id]);
  });

  it('upgrades a temporary handle:<name> record into numeric rest_id without losing groups or notes', () => {
    let state = createEmptyState();
    state = upsertCapturedAccounts(state, [{ handle: 'ev_lab', displayName: 'EV Lab' }], 1000);
    const tempId = 'handle:ev_lab';
    expect(state.accounts[tempId]).toBeDefined();

    const created = createGroup(state, { name: '汽车' }, 1001);
    state = setGroupMembership(created.state, created.group.id, tempId, true, 1002);
    state = setAccountNote(state, tempId, '三电拆解');

    // Passive GraphQL later observes numeric rest_id
    state = upsertCapturedAccounts(state, [
      { restId: '2002', handle: 'ev_lab', displayName: 'EV Teardown Lab' },
    ], 2000);

    expect(state.accounts[tempId]).toBeUndefined();
    expect(state.accounts['2002']?.note).toBe('三电拆解');
    expect(state.accounts['2002']?.displayName).toBe('EV Teardown Lab');
    expect(state.groups[0]?.memberIds).toEqual(['2002']);
  });

  it('merges temporary handle record into an existing rest_id record when both exist', () => {
    let state = createEmptyState();
    state = upsertCapturedAccounts(state, [{ restId: '3003', handle: 'old_a', displayName: 'A' }], 1000);
    state = setAccountNote(state, '3003', '旧备注');
    state = upsertCapturedAccounts(state, [{ handle: 'new_a', displayName: 'A' }], 1100);
    state = setAccountNote(state, 'handle:new_a', '新补充');

    const g1 = createGroup(state, { name: 'G1' }, 1200);
    const g2 = createGroup(g1.state, { name: 'G2' }, 1201);
    state = setGroupMembership(g2.state, g1.group.id, '3003', true);
    state = setGroupMembership(state, g2.group.id, 'handle:new_a', true);

    state = upsertCapturedAccounts(state, [{ restId: '3003', handle: 'new_a' }], 2000);

    expect(state.accounts['handle:new_a']).toBeUndefined();
    expect(state.accounts['3003']?.note).toBe('旧备注 / 新补充');
    expect(getAccountGroupIds(state, '3003')).toEqual([g1.group.id, g2.group.id]);
  });

  it('deletes a group without deleting accounts or their notes', () => {
    let state = createEmptyState();
    state = upsertCapturedAccounts(state, [{ restId: '4001', handle: 'alice' }]);
    state = setAccountNote(state, '4001', '保留备注');
    const g1 = createGroup(state, { name: '分组A' });
    const g2 = createGroup(g1.state, { name: '分组B' });
    state = setGroupMembership(g2.state, g1.group.id, '4001', true);

    state = deleteGroup(state, g1.group.id);
    expect(state.groups.map((g) => g.name)).toEqual(['分组B']);
    expect(state.groups[0]?.order).toBe(0);
    expect(state.accounts['4001']?.note).toBe('保留备注');
  });

  it('supports drag reorder, up/down move, multi-group membership, and settings toggles', () => {
    let state = createEmptyState();
    state = upsertCapturedAccounts(state, [
      { restId: '1', handle: 'a' },
      { restId: '2', handle: 'b' },
    ]);
    const g1 = createGroup(state, { name: 'One' });
    const g2 = createGroup(g1.state, { name: 'Two' });
    const g3 = createGroup(g2.state, { name: 'Three' });
    state = g3.state;

    state = moveGroup(state, g3.group.id, -1);
    expect(getSortedGroups(state).map((g) => g.name)).toEqual(['One', 'Three', 'Two']);

    state = reorderGroups(state, [g2.group.id, g1.group.id, g3.group.id]);
    expect(getSortedGroups(state).map((g) => g.name)).toEqual(['Two', 'One', 'Three']);

    state = updateGroup(state, g1.group.id, {
      name: 'One Renamed',
      listUrl: 'https://twitter.com/i/lists/123456789',
    });
    expect(state.groups.find((g) => g.id === g1.group.id)?.listUrl).toBe('https://x.com/i/lists/123456789');

    state = reorderAccounts(state, ['2', '1']);
    expect(state.accounts['2']?.order).toBe(0);
    expect(state.accounts['1']?.order).toBe(1);

    state = setSidebarPosition(state, 'bottom');
    expect(state.settings.sidebarPosition).toBe('bottom');

    expect(state.settings.expandedGroupIds).not.toContain(g1.group.id);
    state = toggleGroupExpanded(state, g1.group.id);
    expect(state.settings.expandedGroupIds).toContain(g1.group.id);
    state = toggleGroupExpanded(state, g1.group.id);
    expect(state.settings.expandedGroupIds).not.toContain(g1.group.id);
  });

  it('validates X Private List URLs strictly', () => {
    expect(normalizeListUrl('https://x.com/i/lists/998877')).toBe('https://x.com/i/lists/998877');
    expect(normalizeListUrl('https://twitter.com/i/lists/998877/')).toBe('https://x.com/i/lists/998877');
    expect(normalizeListUrl('javascript:alert(1)')).toBeUndefined();
    expect(normalizeListUrl('https://evil.example/i/lists/123')).toBeUndefined();
  });

  it('enforces ProGateConfig maxGroups when configured', () => {
    const state = {
      ...createEmptyState(),
      proGate: { tier: 'free' as const, maxGroups: 1, maxNotes: 60 },
    };
    const first = createGroup(state, { name: 'G1' });
    expect(() => createGroup(first.state, { name: 'G2' })).toThrow(/上限/);
  });
});
