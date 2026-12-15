import { useEffect, useRef } from 'react';
import { type CapturedAccountInput, makeTempAccountKey, normalizeHandle } from '../domain/types';
import { getAccountGroupIds, getSortedGroups } from '../storage/repo';
import { NoteInput } from './NoteInput';
import { type TsmStore, useTsmState } from './store';

export interface QuickMenuAnchor {
  accountInput: CapturedAccountInput;
  triggerEl: HTMLButtonElement;
  top: number;
  left: number;
}

function resolveInlineAccountId(
  state: ReturnType<TsmStore['getState']>,
  input: CapturedAccountInput,
): string | null {
  if (input.restId && Object.prototype.hasOwnProperty.call(state.accounts, input.restId)) {
    return input.restId;
  }
  const handle = normalizeHandle(input.handle);
  if (!handle) return null;
  const byHandle = Object.values(state.accounts).find((a) => a.handle === handle);
  if (byHandle) return byHandle.restId;
  const temp = makeTempAccountKey(handle);
  return Object.prototype.hasOwnProperty.call(state.accounts, temp) ? temp : null;
}

interface InlineBadgeProps {
  store: TsmStore;
  accountInput: CapturedAccountInput;
  isActive: boolean;
  onToggleQuickMenu: (accountInput: CapturedAccountInput, triggerEl: HTMLButtonElement) => void;
}

export function InlineAccountBadge({
  store,
  accountInput,
  isActive,
  onToggleQuickMenu,
}: InlineBadgeProps) {
  const state = useTsmState(store);
  const accountId = resolveInlineAccountId(state, accountInput);
  const account = accountId ? state.accounts[accountId] : undefined;
  const groups = getSortedGroups(state);
  const memberGroupIds = accountId ? getAccountGroupIds(state, accountId) : [];
  const memberGroupNames = groups
    .filter((g) => memberGroupIds.includes(g.id))
    .map((g) => g.name);

  return (
    <div
      className="tsm-inline-bar"
      onPointerDown={(e) => e.stopPropagation()}
      onMouseDown={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
    >
      <button
        type="button"
        className="tsm-badge-chip"
        aria-expanded={isActive}
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          onToggleQuickMenu(accountInput, e.currentTarget);
        }}
      >
        {memberGroupNames.length > 0 ? memberGroupNames.join(' · ') : '+ 分组/备注'}
      </button>

      {account?.note && !isActive && (
        <span className="tsm-badge-note" title={account.note}>
          {account.note}
        </span>
      )}
    </div>
  );
}

interface InlineQuickMenuProps {
  store: TsmStore;
  anchor: QuickMenuAnchor | null;
  onClose: () => void;
  onOpenManager: () => void;
}

/**
 * Mounted in a top-level document.body Shadow Host so X's transform:translateY()
 * virtualized UserCell wrappers never trap position:fixed coordinates.
 */
export function InlineQuickMenu({
  store,
  anchor,
  onClose,
  onOpenManager,
}: InlineQuickMenuProps) {
  const state = useTsmState(store);
  const popoverRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!anchor) return;
    const onPointerDown = (e: PointerEvent) => {
      const path = e.composedPath();
      if (popoverRef.current && path.includes(popoverRef.current)) return;
      if (path.includes(anchor.triggerEl)) return;
      onClose();
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !e.isComposing) {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };
    const onScroll = (e: Event) => {
      if (popoverRef.current && e.composedPath().includes(popoverRef.current)) return;
      const t = e.target;
      if (t !== document && t !== document.documentElement && t !== document.body && t !== window) return;
      onClose();
    };
    window.addEventListener('pointerdown', onPointerDown, true);
    window.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('scroll', onScroll, true);
    window.addEventListener('resize', onClose);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown, true);
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('scroll', onScroll, true);
      window.removeEventListener('resize', onClose);
    };
  }, [anchor, onClose]);

  if (!anchor) return null;

  const accountId = resolveInlineAccountId(state, anchor.accountInput);
  if (!accountId) return null;
  const account = state.accounts[accountId];
  const groups = getSortedGroups(state);
  const memberGroupIds = getAccountGroupIds(state, accountId);

  return (
    <div
      ref={popoverRef}
      className="tsm-popover-panel tsm-popover-fixed"
      style={{ top: `${anchor.top}px`, left: `${anchor.left}px` }}
      role="dialog"
      aria-label={`快捷分组与备注 @${normalizeHandle(anchor.accountInput.handle)}`}
      onClick={(e) => e.stopPropagation()}
    >
      <div className="tsm-feed-bar">
        <strong style={{ fontSize: 'var(--tsm-text-xs)' }}>
          快捷归类 · @{normalizeHandle(anchor.accountInput.handle)}
        </strong>
        <button
          type="button"
          className="tsm-btn tsm-btn-quiet tsm-btn-icon"
          aria-label="关闭快捷菜单"
          onClick={onClose}
        >
          ×
        </button>
      </div>

      <NoteInput
        key={normalizeHandle(anchor.accountInput.handle)}
        value={account?.note ?? ''}
        onCommit={(note) => store.setAccountNote(accountId, note)}
        placeholder="写下博主备注..."
        ariaLabel="博主备注"
      />

      {groups.length === 0 ? (
        <button
          type="button"
          className="tsm-btn tsm-btn-primary tsm-btn-sm"
          onClick={() => {
            onClose();
            onOpenManager();
          }}
        >
          去创建首个分组
        </button>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--tsm-sp-1)' }}>
          {groups.map((g) => (
            <label key={g.id} className="tsm-check-row">
              <input
                type="checkbox"
                className="tsm-checkbox"
                checked={memberGroupIds.includes(g.id)}
                onChange={(e) =>
                  store.setGroupMembership(g.id, accountId, e.target.checked)
                }
              />
              <span>{g.name}</span>
            </label>
          ))}
        </div>
      )}
    </div>
  );
}
