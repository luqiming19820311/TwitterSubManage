import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  detectXTheme,
  extractProfilePageAccount,
  extractVisibleUserCells,
  findSidebarMountTarget,
  isFollowingPage,
  isSidebarColumnVisible,
} from '../../src/adapters/x-dom';

const ROOT = path.resolve(__dirname, '../..');
const fixtureHtml = fs.readFileSync(path.join(ROOT, 'tests/fixtures/x-following.html'), 'utf8');

function createFixtureDoc(html = fixtureHtml): Document {
  const parser = new DOMParser();
  return parser.parseFromString(html, 'text/html');
}

describe('Single-point X DOM adapter', () => {
  it('extracts visible Following UserCells with numeric restId and skips sidebar suggestions', () => {
    const doc = createFixtureDoc();
    const cells = extractVisibleUserCells(doc, '/my_user/following');
    expect(cells).toHaveLength(3);
    expect(cells[0]?.account).toMatchObject({
      restId: '1001001',
      handle: 'lin_ml_notes',
      displayName: 'Lin Chen',
    });
    expect(cells[1]?.account).toMatchObject({
      restId: '1002002',
      handle: 'kyle_systems',
      displayName: 'Kyle Systems',
    });
    expect(cells[2]?.account).toMatchObject({
      restId: undefined,
      handle: 'studio_mori',
      displayName: 'Studio Mori',
    });
  });

  it('places sidebar card below search box for top and below Who to follow for bottom', () => {
    const doc = createFixtureDoc();
    const topTarget = findSidebarMountTarget(doc, 'top');
    expect(topTarget).not.toBeNull();
    expect((topTarget?.referenceNode as HTMLElement | null)?.tagName).toBe('ASIDE');

    const bottomTarget = findSidebarMountTarget(doc, 'bottom');
    expect(bottomTarget).not.toBeNull();
    expect(bottomTarget?.referenceNode).toBeNull();
  });

  it('returns null mount target when sidebarColumn is absent or hidden (narrow viewport)', () => {
    const doc = createFixtureDoc('<html><body><main></main></body></html>');
    expect(isSidebarColumnVisible(doc)).toBe(false);
    expect(findSidebarMountTarget(doc, 'top')).toBeNull();
  });

  it('extracts profile header account and rest_id on profile routes', () => {
    const doc = createFixtureDoc(`
      <html><body>
        <div data-testid="UserName"><span>EV Teardown Lab</span><span>@ev_teardown</span></div>
        <div data-testid="placementTracking">
          <button data-testid="888777-unfollow">Following</button>
        </div>
      </body></html>
    `);
    const info = extractProfilePageAccount(doc, '/ev_teardown');
    expect(info?.account).toEqual({
      restId: '888777',
      handle: 'ev_teardown',
      displayName: 'EV Teardown Lab',
      isFollowing: true,
    });
    expect(extractProfilePageAccount(doc, '/home')).toBeNull();
  });

  it('detects X Dark, Dim, and Light themes accurately', () => {
    const darkDoc = createFixtureDoc('<html><body style="background-color: rgb(0, 0, 0);"></body></html>');
    const dimDoc = createFixtureDoc('<html><body style="background-color: rgb(21, 32, 43);"></body></html>');
    const lightDoc = createFixtureDoc('<html><body style="background-color: rgb(255, 255, 255);"></body></html>');

    expect(detectXTheme(darkDoc)).toBe('dark');
    expect(detectXTheme(dimDoc)).toBe('dim');
    expect(detectXTheme(lightDoc)).toBe('light');
    expect(isFollowingPage('/my_user/following')).toBe(true);
    expect(isFollowingPage('/home')).toBe(false);
  });

  it('keeps all X data-testid selectors centralized exclusively in src/adapters/x-dom.ts', () => {
    const srcDir = path.join(ROOT, 'src');
    const offenders: string[] = [];

    function walk(dir: string) {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          walk(full);
        } else if (/\.(ts|tsx)$/.test(entry.name)) {
          const rel = path.relative(ROOT, full);
          if (rel === 'src/adapters/x-dom.ts') continue;
          const content = fs.readFileSync(full, 'utf8');
          if (/data-testid/.test(content)) offenders.push(rel);
        }
      }
    }

    walk(srcDir);
    expect(offenders).toEqual([]);
  });
});
