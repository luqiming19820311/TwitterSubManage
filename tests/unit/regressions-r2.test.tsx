import { describe, expect, it } from 'vitest';
import {
  extractProfilePageAccount,
  extractVisibleUserCells,
  findSidebarMountTarget,
} from '../../src/adapters/x-dom';
import { extractAccountsFromGraphqlPayload } from '../../src/adapters/x-graphql';
import { createEmptyState } from '../../src/domain/types';
import { importBackupState } from '../../src/storage/backup';
import {
  createGroup,
  reorderAccounts,
  setAccountNote,
  setGroupMembership,
  upsertCapturedAccounts,
} from '../../src/storage/repo';

describe('Round 2 & 3 review regression suite', () => {
  it('R2-#1: single search landmark never injects sidebar widget inside <form role="search">', () => {
    const doc = new DOMParser().parseFromString(
      `<html><body>
        <div data-testid="sidebarColumn">
          <div class="sidebar-stack">
            <div class="search-slot">
              <form role="search"><div class="pill"><input data-testid="SearchBox_Search_Input" /></div></form>
            </div>
            <div class="footer-links">Terms</div>
          </div>
        </div>
      </body></html>`,
      'text/html',
    );
    const target = findSidebarMountTarget(doc, 'top');
    expect(target?.container.className).toBe('sidebar-stack');
    expect(target?.container.tagName).not.toBe('FORM');
    expect((target?.referenceNode as HTMLElement | null)?.className).toBe('footer-links');
  });

  it('R2-#3 & R3-#6: note, membership, and reorder writes targeting temp handle survive concurrent rest_id upgrade', () => {
    let state = createEmptyState();
    state = upsertCapturedAccounts(
      state,
      [
        { restId: '1001', handle: 'first_user', isFollowing: true },
        { handle: 'studio_mori', displayName: 'Mori', isFollowing: true },
      ],
      1000,
    );
    const g = createGroup(state, { name: '设计' }, 1001);
    state = g.state;

    // Concurrent upgrade removes handle:studio_mori and writes numeric 55555
    state = upsertCapturedAccounts(state, [{ restId: '55555', handle: 'studio_mori', isFollowing: true }], 1002);

    // Late writes referencing old temp key still land cleanly on numeric 55555
    state = setAccountNote(state, 'handle:studio_mori', '字体排印干货');
    state = setGroupMembership(state, g.group.id, 'handle:studio_mori', true, 1003);
    state = reorderAccounts(state, ['handle:studio_mori', '1001']);

    expect(state.accounts['55555']?.note).toBe('字体排印干货');
    expect(state.groups[0]?.memberIds).toEqual(['55555']);
    expect(state.accounts['55555']?.order).toBe(0);
  });

  it('R2-#4: merge import preserves local handle:<name> note even when numeric rest_id already exists locally', () => {
    let local = createEmptyState();
    local = upsertCapturedAccounts(local, [{ restId: '1001', handle: 'old_alice', isFollowing: true }], 1000);
    local = upsertCapturedAccounts(local, [{ handle: 'new_alice', isFollowing: true }], 1100);
    local = setAccountNote(local, 'handle:new_alice', '新改名后的本地备注');

    let incoming = createEmptyState();
    incoming = upsertCapturedAccounts(incoming, [{ restId: '1001', handle: 'new_alice', isFollowing: true }], 1200);

    const merged = importBackupState(local, incoming, 'merge');
    expect(merged.accounts['handle:new_alice']).toBeUndefined();
    expect(merged.accounts['1001']?.note).toBe('新改名后的本地备注');
  });

  it('R2-#5: visiting another user /following with explicit following:false does not ingest strangers', () => {
    const accounts = extractAccountsFromGraphqlPayload(
      {
        entries: [
          { __typename: 'User', rest_id: '7001', legacy: { screen_name: 'stranger_a', name: 'A', following: false } },
          { __typename: 'User', rest_id: '7002', legacy: { screen_name: 'followed_b', name: 'B', following: true } },
        ],
      },
      'Following',
    );
    const state = upsertCapturedAccounts(createEmptyState(), accounts, 1000, { onlyCreateFollowing: true });
    expect(state.accounts['7001']).toBeUndefined();
    expect(state.accounts['7002']?.handle).toBe('followed_b');
  });

  it('R3-#1 & R4-#2: rejects stale profile DOM even if previous display name mentions @target', () => {
    const doc = new DOMParser().parseFromString(
      `<html><body>
        <div data-testid="primaryColumn">
          <div data-testid="UserName"><span>Alice · building @acme</span><span>@alice</span></div>
          <div data-testid="placementTracking"><button data-testid="111111-unfollow">Following</button></div>
        </div>
      </body></html>`,
      'text/html',
    );
    expect(extractProfilePageAccount(doc, '/bob')).toBeNull();
    expect(extractProfilePageAccount(doc, '/acme')).toBeNull();
    expect(extractProfilePageAccount(doc, '/alice')?.account.restId).toBe('111111');
  });

  it('R3-#7: ignores bio @mention links when extracting UserCell displayName', () => {
    const doc = new DOMParser().parseFromString(
      `<html><body>
        <div data-testid="UserCell">
          <a href="/emoji_creator"><span></span></a>
          <a href="/emoji_creator"><span>@emoji_creator</span></a>
          <div>Working with <a href="/mentioned_org">Mentioned Org</a></div>
          <button data-testid="444555-unfollow">Following</button>
        </div>
      </body></html>`,
      'text/html',
    );
    const cells = extractVisibleUserCells(doc, '/me/following');
    expect(cells[0]?.account.handle).toBe('emoji_creator');
    expect(cells[0]?.account.displayName).toBe('emoji_creator');
  });
});
