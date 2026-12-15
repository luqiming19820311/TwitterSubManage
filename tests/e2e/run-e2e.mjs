import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '../..');
const OUT_DIR = path.join(ROOT, '.output/chrome-mv3');
const SHOTS_DIR = path.join(ROOT, 'tests/e2e/screenshots');

const CHROME_CANDIDATES = [
  process.env.CHROME_PATH,
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
].filter(Boolean);

function findChrome() {
  for (const p of CHROME_CANDIDATES) {
    if (fs.existsSync(p)) return p;
  }
  throw new Error('No Chrome/Chromium executable found. Set CHROME_PATH.');
}

function startStaticServer() {
  const html = fs.readFileSync(path.join(__dirname, 'harness.html'), 'utf8');
  const fixtureGraphql = fs.readFileSync(
    path.join(ROOT, 'tests/fixtures/x-graphql-following.json'),
    'utf8',
  );

  const server = http.createServer((req, res) => {
    const url = req.url ?? '/';
    if (url.startsWith('/i/api/graphql/mock/Following')) {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(fixtureGraphql);
      return;
    }
    if (url.startsWith('/i/api/graphql/mock/UserByScreenName')) {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          data: {
            user: {
              result: {
                __typename: 'User',
                rest_id: '1001001',
                core: { screen_name: 'lin_ml_v2', name: 'Lin Chen (Renamed)' },
              },
            },
          },
        }),
      );
      return;
    }
    if (url === '/favicon.ico') {
      res.writeHead(204);
      res.end();
      return;
    }
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(html);
  });

  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve({ server, port: addr.port });
    });
  });
}

async function run() {
  const contentScriptPath = path.join(OUT_DIR, 'content-scripts/content.js');
  const interceptorPath = path.join(OUT_DIR, 'content-scripts/x-interceptor.js');
  assert.ok(fs.existsSync(contentScriptPath), 'Build missing content.js — run pnpm build first');
  assert.ok(fs.existsSync(interceptorPath), 'Build missing x-interceptor.js');

  fs.mkdirSync(SHOTS_DIR, { recursive: true });
  const { server, port } = await startStaticServer();
  const baseUrl = `http://127.0.0.1:${port}`;
  const browser = await chromium.launch({ executablePath: findChrome(), headless: true });

  const consoleErrors = [];
  const pageErrors = [];

  try {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await context.newPage();
    // Keep E2E 100% offline: intercept any fixture avatar URLs with a local SVG
    await page.route('https://pbs.twimg.com/**', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'image/svg+xml',
        body: '<svg xmlns="http://www.w3.org/2000/svg" width="40" height="40"><rect width="40" height="40" rx="20" fill="#1668B8"/></svg>',
      }),
    );
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('pageerror', (err) => pageErrors.push(String(err)));

    // Provide an in-memory chrome.storage.local shim backed by sessionStorage across reloads
    await page.addInitScript(() => {
      let store = {};
      try {
        const saved = sessionStorage.getItem('__tsm_e2e_store');
        if (saved) store = JSON.parse(saved);
      } catch {
        store = {};
      }
      const listeners = [];
      window.__tsmRawStorage = store;
      window.chrome = {
        runtime: { id: 'tsm-e2e-test', getURL: (p) => p },
        storage: {
          local: {
            async get(key) {
              return typeof key === 'string' ? { [key]: store[key] } : { ...store };
            },
            async set(obj) {
              const changes = {};
              for (const [k, v] of Object.entries(obj)) {
                changes[k] = { oldValue: store[k], newValue: v };
                store[k] = v;
              }
              try {
                sessionStorage.setItem('__tsm_e2e_store', JSON.stringify(store));
              } catch {
                // ignore quota errors in shim
              }
              for (const fn of listeners) fn(changes, 'local');
            },
          },
          onChanged: {
            addListener(fn) { listeners.push(fn); },
            removeListener(fn) {
              const idx = listeners.indexOf(fn);
              if (idx >= 0) listeners.splice(idx, 1);
            },
          },
        },
      };
    });

    await page.goto(`${baseUrl}/me/following`, { waitUntil: 'domcontentloaded' });
    await page.addScriptTag({ path: interceptorPath });
    await page.addScriptTag({ path: contentScriptPath });

    // Trigger passive GraphQL response (simulating X loading Following)
    await page.evaluate(async () => {
      await fetch('/i/api/graphql/mock/Following?variables={}');
    });

    const sidebarHost = page.locator('[data-tsm-host="sidebar"]');
    await sidebarHost.waitFor({ state: 'attached', timeout: 5000 });
    await page.waitForTimeout(300);

    // Bug 1A: fixed Search bar must never overlap SidebarWidget card
    const searchBox = await page.locator('.x-search-wrap').boundingBox();
    const sidebarCardBox = await sidebarHost.locator('.tsm-card').boundingBox();
    assert.ok(searchBox && sidebarCardBox, 'Search bar and sidebar card must have bounding boxes');
    assert.ok(
      sidebarCardBox.y >= searchBox.y + searchBox.height,
      `Sidebar card overlapped by fixed search bar: card.y=${sidebarCardBox.y}, searchBottom=${searchBox.y + searchBox.height}`,
    );

    // Verify passive capture recorded 4 accounts (3 numeric restIds + 1 handle fallback)
    const subText = await sidebarHost.locator('.tsm-card-sub').first().innerText();
    assert.match(subText, /0 组 · 4 账号/, `Unexpected sidebar count: ${subText}`);

    // Verify inline badges injected as zero-flow-height cell-overlay on /following UserCells
    const inlineBadgeCount = await page.locator('[data-tsm-host="inline-badge"]').count();
    assert.equal(inlineBadgeCount, 4, 'Expected 4 inline badges on /following cells');
    const firstBadgeStyle = await page.locator('[data-tsm-host="inline-badge"]').first().evaluate((el) => ({
      mode: el.getAttribute('data-tsm-badge-mode'),
      position: getComputedStyle(el).position,
    }));
    assert.equal(firstBadgeStyle.mode, 'cell-overlay');
    assert.equal(firstBadgeStyle.position, 'absolute');
    const lastBadgeBtn = page.locator('[data-tsm-host="inline-badge"]').last().getByRole('button');
    await lastBadgeBtn.scrollIntoViewIfNeeded();
    await page.waitForTimeout(100);
    const badgeBox = await lastBadgeBtn.boundingBox();
    await lastBadgeBtn.click();
    const quickMenu = page.locator('[data-tsm-host="quick-menu"]').locator('[role="dialog"]');
    await quickMenu.waitFor({ state: 'visible', timeout: 3000 });
    const menuBox = await quickMenu.boundingBox();
    assert.ok(badgeBox && menuBox, 'Quick menu and badge should have valid bounding boxes');
    assert.ok(menuBox.y >= 0 && menuBox.y < 900, `Quick menu escaped viewport: y=${menuBox.y}`);
    assert.ok(Math.abs(menuBox.x - badgeBox.x) < 120, `Quick menu misaligned from badge: ${menuBox.x} vs ${badgeBox.x}`);
    // Clicking the trigger button again must cleanly close without bouncing back open
    await lastBadgeBtn.click();
    await quickMenu.waitFor({ state: 'hidden', timeout: 3000 });

    // Job #2: Open manager modal, create two groups, reorder, test delete confirmation
    await sidebarHost.getByRole('button', { name: '管理弹窗' }).click();
    const modalHost = page.locator('[data-tsm-host="modal"]');
    await modalHost.getByRole('button', { name: '+ 创建新分组' }).click();
    await modalHost.getByLabel('新分组名称').fill('AI工程');
    await modalHost.getByRole('button', { name: '创建分组' }).click();

    await modalHost.getByRole('button', { name: '+ 创建新分组' }).click();
    await modalHost.getByLabel('新分组名称').fill('汽车');
    await modalHost.getByRole('button', { name: '创建分组' }).click();

    // Job #3: Assign accounts via right drawer
    await modalHost.getByRole('button', { name: '0 账号 >' }).first().click();
    await modalHost.getByRole('button', { name: /未分组 4/ }).click();
    const drawerCheckboxes = modalHost.locator('.tsm-drawer input[type="checkbox"]');
    await drawerCheckboxes.nth(0).check();
    await drawerCheckboxes.nth(1).check();
    await page.screenshot({ path: path.join(SHOTS_DIR, 'desktop-dark-drawer.png') });
    await modalHost.getByRole('button', { name: '关闭抽屉' }).click();

    // Edit note inline inside expanded group row
    await modalHost.getByLabel('Lin Chen 备注').fill('大模型推理与量化架构笔记');

    // Test delete two-step confirmation (screenshot + cancel + confirm)
    await modalHost.getByRole('button', { name: '删除 汽车 分组' }).click();
    await modalHost.getByText(/不会取消关注任何 X 账号/).waitFor();
    await page.screenshot({ path: path.join(SHOTS_DIR, 'desktop-dark-modal-groups.png') });
    await modalHost.getByRole('button', { name: '确认删除' }).click();
    assert.equal(await modalHost.locator('.tsm-group-name', { hasText: '汽车' }).count(), 0);

    // Job #4: Switch to Accounts tab, open multi-select popover, create category inline
    await modalHost.getByRole('tab', { name: /账号/ }).click();
    await modalHost.getByRole('button', { name: '+ 选择分组 ▾' }).first().click();
    await modalHost.getByLabel('快速新建分组').fill('新能源');
    await modalHost.getByRole('button', { name: '新建' }).click();
    await page.screenshot({ path: path.join(SHOTS_DIR, 'desktop-dark-accounts-popover.png') });
    await modalHost.getByRole('button', { name: '关闭分类菜单' }).click();

    // Close modal via Escape key
    await page.keyboard.press('Escape');
    await page.waitForTimeout(150);

    // Rename test: rest_id 1001001 renames handle from @lin_ml_notes -> @lin_ml_v2
    await page.evaluate(async () => {
      await fetch('/i/api/graphql/mock/UserByScreenName?variables={}');
    });
    await page.waitForTimeout(300);
    // Bug 1B: sidebar groups start collapsed by default; expand AI工程 to verify renamed handle, note, and feed link
    const aiGroupBtn = sidebarHost.getByRole('button', { name: 'AI工程', exact: true });
    assert.equal(await aiGroupBtn.getAttribute('aria-expanded'), 'false', 'Sidebar groups must start collapsed');
    await aiGroupBtn.click();
    assert.equal(await aiGroupBtn.getAttribute('aria-expanded'), 'true');

    const sidebarTextAfterRename = await sidebarHost.locator('.tsm-root').innerText();
    assert.ok(sidebarTextAfterRename.includes('@lin_ml_v2'), `Renamed handle should update in sidebar, got: ${JSON.stringify(sidebarTextAfterRename)}`);
    assert.ok(sidebarTextAfterRename.includes('大模型推理与量化架构笔记'), 'Note must survive handle rename');

    // Verify Job #1 feed link & top/bottom positioning
    const feedHref = await sidebarHost.getByRole('link', { name: '看本组推文' }).first().getAttribute('href');
    assert.ok(feedHref?.includes('from%3Alin_ml_v2'), `Feed link missing renamed handle: ${feedHref}`);

    // 02-Bug #1 & #2: scroll deep into /following, verify pinned sidebar stays visible below fixed Search
    const targetCell = page.locator('[data-testid="UserCell"]').nth(3);
    await targetCell.scrollIntoViewIfNeeded();
    await page.waitForTimeout(200);
    const beforeCellBox = await targetCell.boundingBox();
    const beforeScrollY = await page.evaluate(() => window.scrollY);
    assert.ok(beforeCellBox && beforeScrollY > 800, `Expected scrolled Following list (>800), got scrollY=${beforeScrollY}`);

    const pinnedSearchBox = await page.locator('.x-search-wrap').boundingBox();
    const searchFormBox = await page.locator('form[role="search"]').boundingBox();
    const pinnedCardBox = await sidebarHost.locator('.tsm-card').boundingBox();
    assert.equal(await sidebarHost.getAttribute('data-tsm-pinned'), 'true');
    assert.ok(
      pinnedSearchBox && searchFormBox && pinnedCardBox &&
      pinnedCardBox.y >= pinnedSearchBox.y + pinnedSearchBox.height &&
      pinnedCardBox.y >= searchFormBox.y + searchFormBox.height + 4 &&
      pinnedCardBox.y < 100,
      `Pinned sidebar drifted while scrolled: card.y=${pinnedCardBox?.y}, formBottom=${searchFormBox ? searchFormBox.y + searchFormBox.height : 'null'}`,
    );

    // v0.1.5: 4th cell is wrapped <button data-testid="UserCell">; badge mounts as sibling with zIndex=20 and real mouse click works cleanly
    const wrappedBadgeInfo = await page.evaluate(() => {
      const cells = document.querySelectorAll('[data-testid="UserCell"]');
      const btnCell = cells[3];
      const insideBtn = btnCell?.querySelector('[data-tsm-host="inline-badge"]');
      const siblingHost = btnCell?.parentElement?.querySelector(':scope > [data-tsm-host="inline-badge"]');
      return {
        tagName: btnCell?.tagName,
        hasInsideBtn: Boolean(insideBtn),
        hasSiblingHost: Boolean(siblingHost),
        zIndex: siblingHost ? getComputedStyle(siblingHost).zIndex : null,
      };
    });
    assert.equal(wrappedBadgeInfo.tagName, 'BUTTON');
    assert.equal(wrappedBadgeInfo.hasInsideBtn, false, 'Badge must not be nested inside <button data-testid="UserCell">');
    assert.equal(wrappedBadgeInfo.hasSiblingHost, true, 'Badge must mount on single-cell sibling wrapper');
    assert.equal(wrappedBadgeInfo.zIndex, '20');

    await page.evaluate(() => {
      window.__tsmOpened = [];
      window.__tsmBtnCellClicks = 0;
      window.open = (url, target, features) => {
        window.__tsmOpened.push({ url: String(url), target, features });
        return null;
      };
      const btnCell = document.querySelectorAll('[data-testid="UserCell"]')[3];
      btnCell.addEventListener('click', () => {
        window.__tsmBtnCellClicks += 1;
      });
    });

    const studioBadgeBtn = page
      .locator('[data-testid="cellInnerDiv"] > div > [data-tsm-host="inline-badge"]')
      .getByRole('button');
    await studioBadgeBtn.scrollIntoViewIfNeeded();
    await page.waitForTimeout(100);
    const studioBadgeBox = await studioBadgeBtn.boundingBox();
    assert.ok(studioBadgeBox, 'Studio Mori badge button should have bounding box');
    await page.mouse.click(
      studioBadgeBox.x + studioBadgeBox.width / 2,
      studioBadgeBox.y + studioBadgeBox.height / 2,
    );
    await quickMenu.waitFor({ state: 'visible', timeout: 3000 });
    assert.deepEqual(await page.evaluate(() => window.__tsmOpened), [], 'Badge click must not open new tab');
    assert.equal(await page.evaluate(() => window.__tsmBtnCellClicks), 0, 'Badge click must not bubble to <button data-testid="UserCell">');

    await quickMenu.getByLabel('AI工程').check();
    await page.waitForTimeout(150);
    assert.match(await studioBadgeBtn.innerText(), /AI工程/);
    await quickMenu.getByRole('button', { name: '关闭快捷菜单' }).click();
    await quickMenu.waitFor({ state: 'hidden', timeout: 3000 });

    // v0.1.4: clicking <button data-testid="UserCell"> creator opens profile in a new tab while /following stays untouched
    const clickBeforeCellBox = await targetCell.boundingBox();
    const clickBeforeScrollY = await page.evaluate(() => window.scrollY);
    await targetCell.locator('a[href="/studio_mori"]').first().click();
    await page.waitForTimeout(200);

    const opened = await page.evaluate(() => window.__tsmOpened);
    assert.equal(opened.length, 1, `Expected 1 new-tab open, got ${JSON.stringify(opened)}`);
    assert.ok(opened[0].url.endsWith('/studio_mori'), `Unexpected new-tab URL: ${opened[0].url}`);
    assert.equal(opened[0].target, '_blank');

    const afterPath = await page.evaluate(() => location.pathname);
    const afterScrollY = await page.evaluate(() => window.scrollY);
    const afterCellBox = await page.locator('[data-testid="UserCell"]').nth(3).boundingBox();
    assert.equal(afterPath, '/me/following', 'Following tab must stay on /me/following without unloading');
    assert.equal(afterScrollY, clickBeforeScrollY, `Expected zero scroll shift, got ${afterScrollY} vs ${clickBeforeScrollY}`);
    assert.ok(
      clickBeforeCellBox && afterCellBox && Math.abs(afterCellBox.y - clickBeforeCellBox.y) <= 2,
      `Expected creator viewportTop untouched at ${clickBeforeCellBox?.y}, got ${afterCellBox?.y}`,
    );

    // 03-Bug #2: scrolling to bottom + pagination Following fetch must stay rock steady (no jump up/down)
    await page.mouse.wheel(0, 2000);
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await page.waitForTimeout(150);
    const bottomBefore = await page.evaluate(() => window.scrollY);
    await page.evaluate(async () => {
      await fetch('/i/api/graphql/mock/Following?cursor=page2');
    });
    await page.waitForTimeout(400);
    const bottomAfter = await page.evaluate(() => window.scrollY);
    assert.ok(
      Math.abs(bottomAfter - bottomBefore) <= 30,
      `Bottom scroll jumped unexpectedly: before=${bottomBefore}, after=${bottomAfter}`,
    );

    // Scroll back to top for theme screenshots
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(150);

    // Capture Dark, Dim, and Light theme screenshots + check zero horizontal overflow
    await page.screenshot({ path: path.join(SHOTS_DIR, 'desktop-dark-sidebar.png') });

    const overflowDark = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
    assert.equal(overflowDark, false, 'Unexpected horizontal overflow at 1440px dark');

    await page.evaluate(() => document.body.setAttribute('data-x-theme', 'dim'));
    await page.waitForTimeout(300);
    assert.equal(await sidebarHost.getAttribute('data-theme'), 'dim');
    await page.screenshot({ path: path.join(SHOTS_DIR, 'desktop-dim-sidebar.png') });

    await page.evaluate(() => document.body.setAttribute('data-x-theme', 'light'));
    await page.waitForTimeout(300);
    assert.equal(await sidebarHost.getAttribute('data-theme'), 'light');
    await page.screenshot({ path: path.join(SHOTS_DIR, 'desktop-light-sidebar.png') });

    // Switch sidebar position to bottom and confirm DOM order changes after Who to follow
    await sidebarHost.getByRole('button', { name: '置底' }).click();
    await page.waitForTimeout(250);
    const isAfterAside = await page.evaluate(() => {
      const aside = document.querySelector('aside[aria-label="Who to follow"]');
      const host = document.querySelector('[data-tsm-host="sidebar"]');
      return Boolean(aside && host && (aside.compareDocumentPosition(host) & Node.DOCUMENT_POSITION_FOLLOWING));
    });
    assert.equal(isAfterAside, true, 'Sidebar widget should move below Who to follow');

    // Narrow viewport (960px): sidebar hidden -> floating fallback button appears
    await page.evaluate(() => document.body.removeAttribute('data-x-theme'));
    await page.setViewportSize({ width: 960, height: 900 });
    await page.waitForTimeout(350);
    const fabHost = page.locator('[data-tsm-host="fab"]');
    await fabHost.waitFor({ state: 'attached', timeout: 5000 });
    await page.screenshot({ path: path.join(SHOTS_DIR, 'narrow-960-fallback.png') });
    const overflowNarrow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
    assert.equal(overflowNarrow, false, 'Unexpected horizontal overflow at 960px');

    // Open modal from narrow FAB and test Settings backup reset/restore
    await fabHost.getByRole('button', { name: '打开订阅分组管理弹窗' }).click();
    await modalHost.getByRole('tab', { name: '备份与设置' }).click();
    const exportedJson = await page.evaluate(() =>
      JSON.stringify({ app: 'TwitterSubManage', schemaVersion: 1, exportedAt: new Date().toISOString(), data: window.__tsmRawStorage.tsm_state_v1 }),
    );
    await modalHost.getByRole('button', { name: '清空本地数据' }).click();
    await modalHost.getByRole('button', { name: '确认清空' }).click();
    await modalHost.getByText(/已清空全部本地分组与备注数据/).waitFor();

    // Restore from JSON in replace mode
    await modalHost.getByText('覆盖恢复').click();
    await modalHost.locator('input[type="file"]').setInputFiles({
      name: 'backup.json',
      mimeType: 'application/json',
      buffer: Buffer.from(exportedJson, 'utf8'),
    });
    await modalHost.getByText(/已使用 JSON 备份覆盖恢复全部数据/).waitFor();
    await modalHost.getByRole('tab', { name: /分组 \(2\)/ }).waitFor();

    // v0.1.6: sidebar group expand/collapse state persists across full page reloads
    await page.keyboard.press('Escape');
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.addScriptTag({ path: interceptorPath });
    await page.addScriptTag({ path: contentScriptPath });
    await sidebarHost.waitFor({ state: 'attached', timeout: 5000 });
    await page.waitForTimeout(250);

    const aiAfterReload = sidebarHost.getByRole('button', { name: 'AI工程', exact: true });
    const evAfterReload = sidebarHost.getByRole('button', { name: '新能源', exact: true });
    assert.equal(await aiAfterReload.getAttribute('aria-expanded'), 'true', 'Expanded group must remain open after reload');
    assert.equal(await evAfterReload.getAttribute('aria-expanded'), 'false', 'Unopened group must remain closed after reload');

    // Manually collapse AI工程 and verify it stays closed after another reload
    await aiAfterReload.click();
    assert.equal(await aiAfterReload.getAttribute('aria-expanded'), 'false');
    await page.waitForTimeout(150);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.addScriptTag({ path: interceptorPath });
    await page.addScriptTag({ path: contentScriptPath });
    await sidebarHost.waitFor({ state: 'attached', timeout: 5000 });
    await page.waitForTimeout(250);

    assert.equal(
      await sidebarHost.getByRole('button', { name: 'AI工程', exact: true }).getAttribute('aria-expanded'),
      'false',
      'Manually collapsed group must remain closed after reload',
    );
    assert.equal(
      await sidebarHost.getByRole('button', { name: '新能源', exact: true }).getAttribute('aria-expanded'),
      'false',
      'Other closed groups must remain closed after reload',
    );

    assert.deepEqual(consoleErrors, [], `Console errors: ${consoleErrors.join('; ')}`);
    assert.deepEqual(pageErrors, [], `Page errors: ${pageErrors.join('; ')}`);
    console.log('E2E_PASS: All 8 end-to-end journeys + 3 themes + narrow fallback verified.');
  } finally {
    await browser.close();
    server.close();
  }
}

run().catch((err) => {
  console.error('E2E_FAIL:', err);
  process.exit(1);
});
