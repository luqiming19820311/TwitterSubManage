import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import {
  detectXTheme,
  extractProfilePageAccount,
  findSidebarMountTarget,
} from '../../src/adapters/x-dom';
import {
  extractAccountsFromGraphqlPayload,
  isObservedGraphqlUrl,
} from '../../src/adapters/x-graphql';
import {
  type StorageStateV1,
  createEmptyState,
  sanitizeCapturedBatch,
} from '../../src/domain/types';
import { importBackupState, parseBackupJson } from '../../src/storage/backup';
import { createGroup, setAccountNote, setGroupMembership, upsertCapturedAccounts } from '../../src/storage/repo';
import { createShadowHost } from '../../src/ui/shadow-host';
import { TsmStore } from '../../src/ui/store';

describe('Round 1 review regression suite', () => {
  it('#1: serialized read-modify-write prevents cross-tab overwrite race', async () => {
    let persisted: StorageStateV1 = createEmptyState();
    const listeners: Array<(s: StorageStateV1) => void> = [];
    const makeBackend = () => ({
      async get() {
        await Promise.resolve();
        return structuredClone(persisted);
      },
      async set(next: StorageStateV1) {
        await Promise.resolve();
        persisted = structuredClone(next);
        for (const fn of listeners) fn(structuredClone(persisted));
      },
      subscribe(fn: (s: StorageStateV1) => void) {
        listeners.push(fn);
        return () => {
          const i = listeners.indexOf(fn);
          if (i >= 0) listeners.splice(i, 1);
        };
      },
    });

    const tabA = new TsmStore(makeBackend());
    const tabB = new TsmStore(makeBackend());
    await tabA.init();
    await tabB.init();

    // Seed an account in both tabs
    tabA.ingestCaptured([{ restId: '1001', handle: 'lin_ml', isFollowing: true }], true);
    await tabA.flushWrites();

    // Tab A edits note while Tab B passively captures a second account concurrently
    tabA.setAccountNote('1001', 'Tab A 重要备注');
    tabB.ingestCaptured([{ restId: '2002', handle: 'kyle_sys', isFollowing: true }], true);
    await Promise.all([tabA.flushWrites(), tabB.flushWrites()]);

    expect(persisted.accounts['1001']?.note).toBe('Tab A 重要备注');
    expect(persisted.accounts['2002']?.handle).toBe('kyle_sys');

    tabA.destroy();
    tabB.destroy();
  });

  it('#2: Shadow DOM container stops keydown propagation so X hotkeys never fire', () => {
    const handle = createShadowHost('modal', 'dark');
    document.body.appendChild(handle.host);

    let leakedToWindow = 0;
    const onWinKey = () => {
      leakedToWindow++;
    };
    window.addEventListener('keydown', onWinKey);

    const input = document.createElement('input');
    handle.container.appendChild(input);
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'n', bubbles: true, composed: true }));
    input.dispatchEvent(new KeyboardEvent('keydown', { key: '/', bubbles: true, composed: true }));

    window.removeEventListener('keydown', onWinKey);
    handle.unmount();

    expect(leakedToWindow).toBe(0);
  });

  it('#3: own profile without follow button never steals sidebar stranger rest_id', () => {
    const doc = new DOMParser().parseFromString(
      `<html><body>
        <div data-testid="primaryColumn">
          <div data-testid="UserName"><span>My Own Account</span><span>@my_self</span></div>
          <button>Edit profile</button>
        </div>
        <div data-testid="sidebarColumn">
          <div data-testid="placementTracking">
            <button data-testid="999888-follow">Follow</button>
          </div>
        </div>
      </body></html>`,
      'text/html',
    );
    const info = extractProfilePageAccount(doc, '/my_self');
    expect(info?.account.handle).toBe('my_self');
    expect(info?.account.restId).toBeUndefined();
  });

  it('#4: HomeTimeline strangers are ignored while tracked accounts still update handles', () => {
    let state = createEmptyState();
    state = upsertCapturedAccounts(
      state,
      [{ restId: '1001', handle: 'lin_old', displayName: 'Lin', isFollowing: true }],
      1000,
      { onlyCreateFollowing: true },
    );
    state = setAccountNote(state, '1001', '保留备注');

    const timelineAccounts = extractAccountsFromGraphqlPayload(
      {
        entries: [
          { __typename: 'User', rest_id: '1001', core: { screen_name: 'lin_new', name: 'Lin' } },
          { __typename: 'User', rest_id: '9999', core: { screen_name: 'random_stranger', name: 'Stranger' } },
        ],
      },
      'HomeTimeline',
    );

    state = upsertCapturedAccounts(state, timelineAccounts, 2000, { onlyCreateFollowing: true });
    expect(state.accounts['9999']).toBeUndefined();
    expect(state.accounts['1001']?.handle).toBe('lin_new');
    expect(state.accounts['1001']?.note).toBe('保留备注');
  });

  it('#5: sanitizes hostile postMessage batches and blocks prototype keys / bad URLs in backup JSON', () => {
    const clean = sanitizeCapturedBatch([
      null,
      { handle: 'i/flow/logout', restId: '1' },
      { handle: 'a) OR (from:b', restId: '2' },
      {
        handle: 'valid_user',
        restId: '12345',
        avatarUrl: 'https://tracker.evil.example/pixel.png',
        isFollowing: true,
      },
    ]);
    expect(clean).toEqual([
      {
        restId: '12345',
        handle: 'valid_user',
        displayName: undefined,
        avatarUrl: undefined,
        bio: undefined,
        isFollowing: true,
      },
    ]);

    const poisonedJson = JSON.stringify({
      app: 'TwitterSubManage',
      schemaVersion: 1,
      exportedAt: '2026-12-12T00:00:00Z',
      data: {
        schemaVersion: 1,
        accounts: {
          constructor: { restId: 'constructor', handle: 'bad', displayName: 'Bad', note: '' },
          '123': {
            restId: '123',
            handle: 'good_user',
            displayName: 'Good',
            avatarUrl: 'javascript:alert(1)',
            note: 'ok',
          },
        },
        groups: [],
      },
    });
    const parsed = parseBackupJson(poisonedJson);
    expect(Object.prototype.hasOwnProperty.call(parsed.accounts, 'constructor')).toBe(false);
    expect(parsed.accounts['123']?.avatarUrl).toBeUndefined();
  });

  it('#6: merge import preserves existing non-empty local notes and reconciles handle: temp keys', () => {
    let local = createEmptyState();
    local = upsertCapturedAccounts(local, [{ handle: 'ev_lab', displayName: 'EV', isFollowing: true }], 1000);
    local = setAccountNote(local, 'handle:ev_lab', '本地最新备注');
    const lg = createGroup(local, { name: '汽车' }, 1000);
    local = setGroupMembership(lg.state, lg.group.id, 'handle:ev_lab', true);

    let incoming = createEmptyState();
    incoming = upsertCapturedAccounts(
      incoming,
      [{ restId: '2002', handle: 'ev_lab', displayName: 'EV Teardown Lab', isFollowing: true }],
      900,
    );
    incoming = setAccountNote(incoming, '2002', '旧备份里的旧备注');

    const merged = importBackupState(local, incoming, 'merge');
    expect(merged.accounts['handle:ev_lab']).toBeUndefined();
    expect(merged.accounts['2002']?.note).toBe('本地最新备注');
    expect(merged.groups[0]?.memberIds).toEqual(['2002']);
  });

  it('#8: nested X sidebarColumn places top widget below search box, not inside Who to follow wrapper', () => {
    const doc = new DOMParser().parseFromString(
      `<html><body>
        <div data-testid="sidebarColumn">
          <div class="outer-stack">
            <div class="search-slot"><input data-testid="SearchBox_Search_Input" /></div>
            <div class="wtf-outer-wrapper">
              <div class="wtf-inner-card">
                <aside aria-label="Who to follow"><h2>Who to follow</h2></aside>
              </div>
            </div>
          </div>
        </div>
      </body></html>`,
      'text/html',
    );
    const target = findSidebarMountTarget(doc, 'top');
    expect(target?.container.className).toBe('outer-stack');
    expect((target?.referenceNode as HTMLElement | null)?.className).toBe('wtf-outer-wrapper');

    // Idempotency after inserting [data-tsm-host="sidebar"]
    const host = doc.createElement('div');
    host.setAttribute('data-tsm-host', 'sidebar');
    target!.container.insertBefore(host, target!.referenceNode);
    const second = findSidebarMountTarget(doc, 'top');
    expect(second?.container).toBe(target?.container);
    expect(second?.referenceNode).toBe(target?.referenceNode);
    expect(host.nextElementSibling).toBe(second?.referenceNode);
  });

  it('#9 & #12: exact GraphQL op matching & transparent body fallback in detectXTheme', () => {
    expect(isObservedGraphqlUrl('https://x.com/i/api/graphql/abc/Following?x=1')).toBe(true);
    expect(isObservedGraphqlUrl('https://x.com/i/api/graphql/abc/FollowingLists?x=1')).toBe(false);

    const lightDoc = new DOMParser().parseFromString(
      `<html style="background-color: rgb(255, 255, 255);"><body style="background-color: rgba(0, 0, 0, 0);"></body></html>`,
      'text/html',
    );
    expect(detectXTheme(lightDoc)).toBe('light');

    const dimDoc = new DOMParser().parseFromString(
      `<html style="background-color: rgb(21, 32, 43);"><body style="background-color: transparent;"></body></html>`,
      'text/html',
    );
    expect(detectXTheme(dimDoc)).toBe('dim');
  });
});
