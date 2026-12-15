import { describe, expect, it } from 'vitest';
import { type AccountRecord, type GroupRecord } from '../../src/domain/types';
import { MAX_HANDLES_PER_SEARCH_CHUNK, buildGroupFeedPlan } from '../../src/adapters/x-feed';

function makeAccounts(count: number): Record<string, AccountRecord> {
  const map: Record<string, AccountRecord> = {};
  for (let i = 1; i <= count; i++) {
    const id = String(1000 + i);
    map[id] = {
      restId: id,
      handle: `creator_${i}`,
      displayName: `Creator ${i}`,
      note: '',
      order: i - 1,
      firstSeenAt: 1000,
      lastSeenAt: 1000,
    };
  }
  return map;
}

function makeGroup(memberIds: string[], listUrl?: string): GroupRecord {
  return {
    id: 'g1',
    name: 'AI工程',
    listUrl,
    order: 0,
    memberIds,
    createdAt: 1000,
    updatedAt: 1000,
  };
}

describe('X group feed URL planner (D2)', () => {
  it('prefers bound X Private List URL when configured', () => {
    const accounts = makeAccounts(20);
    const group = makeGroup(Object.keys(accounts), 'https://x.com/i/lists/123456789');
    const plan = buildGroupFeedPlan(group, accounts);

    expect(plan.mode).toBe('list');
    expect(plan.shouldSuggestList).toBe(false);
    expect(plan.chunks).toHaveLength(1);
    expect(plan.chunks[0]?.url).toBe('https://x.com/i/lists/123456789');
  });

  it('builds a single live search URL for <= 15 handles', () => {
    const accounts = makeAccounts(3);
    const group = makeGroup(Object.keys(accounts));
    const plan = buildGroupFeedPlan(group, accounts);

    expect(plan.mode).toBe('search');
    expect(plan.shouldSuggestList).toBe(false);
    expect(plan.chunks).toHaveLength(1);
    const url = new URL(plan.chunks[0]!.url);
    expect(url.origin + url.pathname).toBe('https://x.com/search');
    expect(url.searchParams.get('f')).toBe('live');
    expect(url.searchParams.get('q')).toBe('(from:creator_1 OR from:creator_2 OR from:creator_3)');
  });

  it('splits 25 members into 2 safe <=15-handle chunks and suggests binding a Private List', () => {
    const accounts = makeAccounts(25);
    const group = makeGroup(Object.keys(accounts));
    const plan = buildGroupFeedPlan(group, accounts);

    expect(plan.mode).toBe('search');
    expect(plan.shouldSuggestList).toBe(true);
    expect(plan.chunks).toHaveLength(2);
    expect(plan.chunks[0]?.handles.length).toBeLessThanOrEqual(MAX_HANDLES_PER_SEARCH_CHUNK);
    expect(plan.chunks[1]?.handles.length).toBeLessThanOrEqual(MAX_HANDLES_PER_SEARCH_CHUNK);
    expect(plan.chunks[0]!.handles.length + plan.chunks[1]!.handles.length).toBe(25);
  });

  it('returns empty mode for groups with zero resolvable members', () => {
    const plan = buildGroupFeedPlan(makeGroup([]), {});
    expect(plan.mode).toBe('empty');
    expect(plan.chunks).toEqual([]);
  });
});
