import {
  applyPinnedSidebarLayout, applySidebarTopClearance, clearPinnedSidebarLayout,
  computeCellBadgePosition, computePinnedSidebarRect, detectXTheme,
  extractProfilePageAccount, extractVisibleUserCells, findSidebarMountTarget,
  resolveCellBadgeContainer,
} from '../adapters/x-dom';
import { TSM_CAPTURE_CHANNEL, TSM_READY_CHANNEL } from '../adapters/x-graphql';
import { type CapturedAccountInput, type XTheme, sanitizeCapturedBatch } from '../domain/types';
import { InlineAccountBadge, InlineQuickMenu, type QuickMenuAnchor } from './InlineBadges';
import { ManagerModal, type ModalTab } from './ManagerModal';
import { NarrowFallbackButton, SidebarWidget } from './SidebarWidget';
import { installFollowingNewTabHandler } from './following-new-tab';
import { type InlineBadgeMode, type ShadowMountHandle, createShadowHost } from './shadow-host';
import { TsmStore } from './store';

interface ModalState { open: boolean; tab: ModalTab; assignGroupId: string | null; }
export interface ExtensionController {
  store: TsmStore;
  syncNow(): void;
  openModal(tab?: ModalTab, assignGroupId?: string): void;
  destroy(): void;
}

export async function mountExtensionController(
  doc: Document = document,
  store: TsmStore = new TsmStore(),
): Promise<ExtensionController> {
  await store.init();

  let theme: XTheme = detectXTheme(doc);
  let modalState: ModalState = { open: false, tab: 'groups', assignGroupId: null };
  let quickMenu: QuickMenuAnchor | null = null;
  let syncTimer: ReturnType<typeof setTimeout> | null = null;
  let lastSidebarPosition = store.getState().settings.sidebarPosition;

  const sidebarHandle = createShadowHost('sidebar', theme);
  const fabHandle = createShadowHost('fab', theme);
  const modalHandle = createShadowHost('modal', theme);
  const quickMenuHandle = createShadowHost('quick-menu', theme);
  const cleanupNewTab = installFollowingNewTabHandler(doc, doc.defaultView ?? window);
  const badgeHosts = new Map<
    HTMLElement,
    { key: string; account: CapturedAccountInput; container: HTMLElement; handle: ShadowMountHandle }
  >();

  const renderModal = () => {
    modalHandle.render(
      <ManagerModal
        store={store}
        open={modalState.open}
        activeTab={modalState.tab}
        assignGroupId={modalState.assignGroupId}
        onTabChange={(tab) => { modalState = { ...modalState, tab, assignGroupId: null }; renderModal(); }}
        onAssignGroupChange={(assignGroupId) => { modalState = { ...modalState, assignGroupId }; renderModal(); }}
        onClose={() => { modalState = { ...modalState, open: false, assignGroupId: null }; renderModal(); }}
      />,
    );
  };

  const openModal = (tab: ModalTab = 'groups', assignGroupId?: string) => {
    closeQuickMenu();
    modalState = { open: true, tab, assignGroupId: assignGroupId ?? null };
    if (!modalHandle.host.isConnected) doc.body.appendChild(modalHandle.host);
    renderModal();
  };

  const renderBadgeEntry = (entry: { account: CapturedAccountInput; handle: ShadowMountHandle }) => {
    const active = Boolean(
      quickMenu &&
        quickMenu.accountInput.handle === entry.account.handle &&
        quickMenu.accountInput.restId === entry.account.restId,
    );
    entry.handle.render(
      <InlineAccountBadge
        store={store}
        accountInput={entry.account}
        isActive={active}
        onToggleQuickMenu={toggleQuickMenu}
      />,
    );
  };

  const renderQuickMenu = () => {
    if (!quickMenuHandle.host.isConnected) doc.body.appendChild(quickMenuHandle.host);
    quickMenuHandle.render(
      <InlineQuickMenu
        store={store}
        anchor={quickMenu}
        onClose={closeQuickMenu}
        onOpenManager={() => openModal('groups')}
      />,
    );
    for (const entry of badgeHosts.values()) renderBadgeEntry(entry);
  };

  const closeQuickMenu = () => {
    if (!quickMenu) return;
    quickMenu = null;
    renderQuickMenu();
  };

  const toggleQuickMenu = (accountInput: CapturedAccountInput, triggerEl: HTMLButtonElement) => {
    if (quickMenu && quickMenu.triggerEl === triggerEl) { closeQuickMenu(); return; }
    store.ingestCaptured([{ ...accountInput, isFollowing: true }], true);
    const rect = triggerEl.getBoundingClientRect();
    const estHeight = Math.min(280, 140 + store.getState().groups.length * 34);
    const viewH = window.innerHeight || 900;
    const viewW = window.innerWidth || 1280;
    const openUp = rect.bottom + estHeight + 16 > viewH && rect.top > estHeight;
    quickMenu = {
      accountInput,
      triggerEl,
      top: openUp ? Math.max(12, rect.top - estHeight - 6) : Math.min(viewH - estHeight - 12, rect.bottom + 6),
      left: Math.max(12, Math.min(viewW - 292, rect.left)),
    };
    renderQuickMenu();
  };

  sidebarHandle.render(<SidebarWidget store={store} onOpenManager={(tab, gid) => openModal(tab ?? 'groups', gid)} />);
  fabHandle.render(<NarrowFallbackButton store={store} onOpen={() => openModal('groups')} />);
  doc.body.append(modalHandle.host, quickMenuHandle.host);
  renderModal();
  renderQuickMenu();

  const applyThemeToAll = (nextTheme: XTheme) => {
    theme = nextTheme;
    for (const h of [sidebarHandle, fabHandle, modalHandle, quickMenuHandle]) h.setTheme(nextTheme);
    for (const entry of badgeHosts.values()) entry.handle.setTheme(nextTheme);
  };

  const mountBadgeOnAnchor = (anchor: HTMLElement, account: CapturedAccountInput, mode: InlineBadgeMode = 'inline') => {
    const key = `${account.restId ?? ''}:${account.handle}`;
    const container = mode === 'cell-overlay' ? resolveCellBadgeContainer(anchor) : anchor;
    const existing = badgeHosts.get(anchor);
    if (existing && existing.handle.host.isConnected && existing.container === container && existing.handle.host.parentElement === container) {
      if (mode === 'cell-overlay') {
        const pos = computeCellBadgePosition(anchor, container);
        const nextTop = `${pos.top}px`;
        const nextRight = `${pos.right}px`;
        if (existing.handle.host.style.top !== nextTop) existing.handle.host.style.top = nextTop;
        if (existing.handle.host.style.right !== nextRight) existing.handle.host.style.right = nextRight;
      }
      if (existing.key === key) return;
      const isSameCreator =
        (Boolean(existing.account.restId) && existing.account.restId === account.restId) ||
        existing.account.handle === account.handle;
      const ownsQuickMenu = Boolean(quickMenu && existing.handle.shadowRoot.contains(quickMenu.triggerEl));
      existing.key = key;
      existing.account = account;
      renderBadgeEntry(existing);
      if (ownsQuickMenu) {
        if (isSameCreator && quickMenu) { quickMenu = { ...quickMenu, accountInput: account }; renderQuickMenu(); }
        else closeQuickMenu();
      }
      return;
    }
    if (existing) { existing.handle.unmount(); badgeHosts.delete(anchor); }
    const handle = createShadowHost('inline-badge', theme, mode);
    if (mode === 'cell-overlay') {
      const view = doc.defaultView;
      if (view && view.getComputedStyle(container).position === 'static') container.style.position = 'relative';
      const pos = computeCellBadgePosition(anchor, container);
      handle.host.style.top = `${pos.top}px`;
      handle.host.style.right = `${pos.right}px`;
    }
    const entry = { key, account, container, handle };
    renderBadgeEntry(entry);
    container.appendChild(handle.host);
    badgeHosts.set(anchor, entry);
  };

  const syncNow = () => {
    const detected = detectXTheme(doc);
    if (detected !== theme) applyThemeToAll(detected);

    const pos = store.getState().settings.sidebarPosition;
    const target = findSidebarMountTarget(doc, pos);
    if (target) {
      if (fabHandle.host.isConnected) fabHandle.host.remove();
      const pinnedRect = pos === 'top' ? computePinnedSidebarRect(doc) : null;
      if (pinnedRect) {
        if (sidebarHandle.host.parentElement !== doc.body) doc.body.appendChild(sidebarHandle.host);
        applyPinnedSidebarLayout(sidebarHandle.host, pinnedRect);
        lastSidebarPosition = pos;
      } else {
        clearPinnedSidebarLayout(sidebarHandle.host);
        const needsMove =
          sidebarHandle.host.parentElement !== target.container ||
          sidebarHandle.host.nextElementSibling !== target.referenceNode ||
          lastSidebarPosition !== pos;
        if (needsMove) {
          const ref = target.referenceNode?.parentNode === target.container ? target.referenceNode : null;
          target.container.insertBefore(sidebarHandle.host, ref);
          lastSidebarPosition = pos;
        }
        applySidebarTopClearance(doc, sidebarHandle.host, pos);
      }
    } else {
      clearPinnedSidebarLayout(sidebarHandle.host);
      if (sidebarHandle.host.isConnected) sidebarHandle.host.remove();
      applySidebarTopClearance(doc, sidebarHandle.host, 'bottom');
      if (!fabHandle.host.isConnected) doc.body.appendChild(fabHandle.host);
    }

    for (const [anchor, entry] of badgeHosts.entries()) {
      if (!anchor.isConnected || !entry.handle.host.isConnected) { entry.handle.unmount(); badgeHosts.delete(anchor); }
    }
    if (quickMenu && !quickMenu.triggerEl.isConnected) closeQuickMenu();

    const captured: CapturedAccountInput[] = [];
    const pathname = doc.location?.pathname ?? '';
    for (const item of extractVisibleUserCells(doc, pathname)) {
      captured.push(item.account);
      mountBadgeOnAnchor(item.anchor, item.account, 'cell-overlay');
    }

    const profile = extractProfilePageAccount(doc, pathname);
    if (profile) { captured.push(profile.account); mountBadgeOnAnchor(profile.anchor, profile.account, 'inline'); }
    if (captured.length > 0) store.ingestCaptured(captured);
  };

  const scheduleSync = () => {
    if (!syncTimer) syncTimer = setTimeout(() => { syncTimer = null; syncNow(); }, 60);
  };

  const onMessage = (event: MessageEvent) => {
    if (event.source !== window || event.origin !== window.location.origin) return;
    const data = event.data as { source?: string; accounts?: unknown } | null;
    if (data?.source === TSM_CAPTURE_CHANNEL) {
      const sanitized = sanitizeCapturedBatch(data.accounts);
      if (sanitized.length > 0) store.ingestCaptured(sanitized);
    }
  };

  window.addEventListener('message', onMessage);
  window.addEventListener('resize', scheduleSync);
  window.postMessage({ source: TSM_READY_CHANNEL }, window.location.origin);

  const unsubStore = store.subscribe(() => {
    if (store.getState().settings.sidebarPosition !== lastSidebarPosition) scheduleSync();
  });

  const isOwnNode = (n: Node) => n instanceof HTMLElement && n.hasAttribute('data-tsm-host');
  const observer = new MutationObserver((mutations) => {
    const onlyOwn = mutations.every((m) => {
      const target = m.target as HTMLElement | null;
      if (target?.closest?.('[data-tsm-host]') != null) return true;
      if (m.type === 'childList') {
        const nodes = [...Array.from(m.addedNodes), ...Array.from(m.removedNodes)];
        return nodes.length > 0 && nodes.every(isOwnNode);
      }
      return false;
    });
    if (!onlyOwn) scheduleSync();
  });
  observer.observe(doc.body, { childList: true, subtree: true });
  const themeObserver = new MutationObserver(() => scheduleSync());
  themeObserver.observe(doc.body, { attributes: true, attributeFilter: ['style', 'class', 'data-theme', 'data-x-theme'] });
  if (doc.documentElement) {
    themeObserver.observe(doc.documentElement, { attributes: true, attributeFilter: ['style', 'class', 'data-theme', 'data-x-theme'] });
  }

  syncNow();

  return {
    store,
    syncNow,
    openModal,
    destroy() {
      if (syncTimer) clearTimeout(syncTimer);
      observer.disconnect();
      themeObserver.disconnect();
      cleanupNewTab();
      unsubStore();
      window.removeEventListener('message', onMessage);
      window.removeEventListener('resize', scheduleSync);
      for (const h of [sidebarHandle, fabHandle, modalHandle, quickMenuHandle]) h.unmount();
      for (const entry of badgeHosts.values()) entry.handle.unmount();
      badgeHosts.clear();
      store.destroy();
    },
  };
}
