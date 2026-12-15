import { useEffect, useRef, useState } from 'react';
import type { AccountRecord, GroupRecord } from '../domain/types';

interface AccountGroupPopoverProps {
  account: AccountRecord;
  groups: GroupRecord[];
  activeGroupIds: string[];
  triggerEl: HTMLButtonElement;
  top: number;
  left: number;
  onToggleGroup: (groupId: string, included: boolean) => void;
  onQuickCreateGroup: (name: string) => string | null;
  onClose: () => void;
}

export function AccountGroupPopover({
  account,
  groups,
  activeGroupIds,
  triggerEl,
  top,
  left,
  onToggleGroup,
  onQuickCreateGroup,
  onClose,
}: AccountGroupPopoverProps) {
  const [quickGroupName, setQuickGroupName] = useState('');
  const [quickError, setQuickError] = useState('');
  const popoverRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onPointerDown = (e: PointerEvent) => {
      const path = e.composedPath();
      if (popoverRef.current && path.includes(popoverRef.current)) return;
      if (path.includes(triggerEl)) return;
      if (
        path.some(
          (n) =>
            n instanceof HTMLElement &&
            n.getAttribute('data-tsm-popover-trigger') === account.restId,
        )
      ) {
        return;
      }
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
      onClose();
    };
    const modalBody = popoverRef.current?.closest('.tsm-modal-body');
    window.addEventListener('pointerdown', onPointerDown, true);
    window.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('resize', onClose);
    window.addEventListener('scroll', onScroll, true);
    modalBody?.addEventListener('scroll', onScroll, true);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown, true);
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('resize', onClose);
      window.removeEventListener('scroll', onScroll, true);
      modalBody?.removeEventListener('scroll', onScroll, true);
    };
  }, [triggerEl, onClose]);

  const handleQuickCreate = () => {
    const trimmed = quickGroupName.trim();
    if (!trimmed) {
      setQuickError('请输入分组名称');
      return;
    }
    const err = onQuickCreateGroup(trimmed);
    if (err) {
      setQuickError(err);
    } else {
      setQuickGroupName('');
      setQuickError('');
    }
  };

  return (
    <div
      ref={popoverRef}
      className="tsm-popover-panel tsm-popover-fixed"
      style={{ top: `${top}px`, left: `${left}px` }}
      role="dialog"
      aria-label={`为 ${account.displayName} 选择所属分组`}
    >
      <div className="tsm-feed-bar">
        <strong style={{ fontSize: 'var(--tsm-text-xs)' }}>
          为 {account.displayName} 选择分组
        </strong>
        <button
          type="button"
          className="tsm-btn tsm-btn-quiet tsm-btn-icon"
          aria-label="关闭分类菜单"
          onClick={onClose}
        >
          ×
        </button>
      </div>

      {groups.length === 0 ? (
        <span className="tsm-card-sub">暂无分组，可在下方直接新建：</span>
      ) : (
        groups.map((g) => (
          <label key={g.id} className="tsm-check-row">
            <input
              type="checkbox"
              className="tsm-checkbox"
              checked={activeGroupIds.includes(g.id)}
              onChange={(e) => onToggleGroup(g.id, e.target.checked)}
            />
            <span>{g.name}</span>
          </label>
        ))
      )}

      <div
        className="tsm-row-actions"
        style={{
          borderTop: '1px solid var(--tsm-border)',
          paddingTop: 'var(--tsm-sp-2)',
          width: '100%',
        }}
      >
        <input
          type="text"
          className="tsm-input"
          value={quickGroupName}
          onChange={(e) => setQuickGroupName(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
              e.preventDefault();
              handleQuickCreate();
            }
          }}
          placeholder="新建分组名..."
          aria-label="快速新建分组"
        />
        <button
          type="button"
          className="tsm-btn tsm-btn-primary tsm-btn-sm"
          onClick={handleQuickCreate}
        >
          新建
        </button>
      </div>
      {quickError && <div className="tsm-field-error">{quickError}</div>}
    </div>
  );
}
