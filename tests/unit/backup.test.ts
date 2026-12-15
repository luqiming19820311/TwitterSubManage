import { describe, expect, it } from 'vitest';
import { createEmptyState } from '../../src/domain/types';
import { createGroup, setAccountNote, setGroupMembership, upsertCapturedAccounts } from '../../src/storage/repo';
import { exportBackupJson, importBackupState, parseBackupJson } from '../../src/storage/backup';

describe('JSON backup export & import', () => {
  it('round-trips full state losslessly (groups, order, notes, listUrl, settings)', () => {
    let state = createEmptyState();
    state = upsertCapturedAccounts(state, [
      { restId: '101', handle: 'lin_ml', displayName: 'Lin Chen' },
      { restId: '102', handle: 'kyle_sys', displayName: 'Kyle Systems' },
    ], 1000);
    state = setAccountNote(state, '101', '推理框架干货');

    const g1 = createGroup(state, { name: 'AI工程', listUrl: 'https://x.com/i/lists/555' }, 1001);
    state = setGroupMembership(g1.state, g1.group.id, '101', true);
    state = setGroupMembership(state, g1.group.id, '102', true);
    state = { ...state, settings: { sidebarPosition: 'bottom', expandedGroupIds: [g1.group.id] } };

    const json = exportBackupJson(state, new Date('2026-12-12T12:00:00.000Z'));
    const parsed = parseBackupJson(json);
    const restored = importBackupState(createEmptyState(), parsed, 'replace');

    expect(restored.accounts['101']?.note).toBe('推理框架干货');
    expect(restored.groups).toHaveLength(1);
    expect(restored.groups[0]?.listUrl).toBe('https://x.com/i/lists/555');
    expect(restored.groups[0]?.memberIds).toEqual(['101', '102']);
    expect(restored.settings.sidebarPosition).toBe('bottom');
  });

  it('merges incoming backup with existing data without clobbering existing groups or notes', () => {
    let local = createEmptyState();
    local = upsertCapturedAccounts(local, [{ restId: '101', handle: 'lin_ml' }], 1000);
    local = setAccountNote(local, '101', '本地备注');
    const localG = createGroup(local, { name: 'AI工程' }, 1000);
    local = setGroupMembership(localG.state, localG.group.id, '101', true);

    let incoming = createEmptyState();
    incoming = upsertCapturedAccounts(incoming, [
      { restId: '101', handle: 'lin_ml' },
      { restId: '202', handle: 'pod_host' },
    ], 2000);
    incoming = setAccountNote(incoming, '202', '周更播客');
    const incG1 = createGroup(incoming, { name: 'AI工程' }, 2000);
    const incG2 = createGroup(incG1.state, { name: '播客' }, 2001);
    incoming = setGroupMembership(incG2.state, incG1.group.id, '202', true);
    incoming = setGroupMembership(incoming, incG2.group.id, '202', true);

    const merged = importBackupState(local, incoming, 'merge');
    expect(merged.accounts['101']?.note).toBe('本地备注');
    expect(merged.accounts['202']?.note).toBe('周更播客');
    expect(merged.groups.map((g) => g.name)).toEqual(['AI工程', '播客']);
    expect(merged.groups[0]?.memberIds).toEqual(['101', '202']);
  });

  it('rejects malformed JSON and invalid schema payloads', () => {
    expect(() => parseBackupJson('{not-json')).toThrow(/JSON/);
    expect(() => parseBackupJson('{"schemaVersion":99}')).toThrow(/版本|字段/);
  });

  it('strips invalid listUrl and dangling memberIds on import', () => {
    const raw = JSON.stringify({
      app: 'TwitterSubManage',
      schemaVersion: 1,
      exportedAt: '2026-12-12T00:00:00Z',
      data: {
        schemaVersion: 1,
        accounts: { '1': { restId: '1', handle: 'alice', displayName: 'Alice', note: 'hi', order: 0 } },
        groups: [
          {
            id: 'g1',
            name: 'Test',
            listUrl: 'javascript:alert(1)',
            order: 0,
            memberIds: ['1', 'nonexistent'],
          },
        ],
        settings: { sidebarPosition: 'top', expandedGroupIds: ['g1', 'ghost'] },
      },
    });
    const parsed = parseBackupJson(raw);
    expect(parsed.groups[0]?.listUrl).toBeUndefined();
    expect(parsed.groups[0]?.memberIds).toEqual(['1']);
    expect(parsed.settings.expandedGroupIds).toEqual(['g1']);
  });
});
