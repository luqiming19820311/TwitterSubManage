import { useEffect, useRef } from 'react';
import { getAccountGroupIds } from '../storage/repo';
import { AccountsTab } from './AccountsTab';
import { AssignDrawer } from './AssignDrawer';
import { GroupsTab } from './GroupsTab';
import { SettingsTab } from './SettingsTab';
import { type TsmStore, useTsmState } from './store';

export type ModalTab = 'groups' | 'accounts' | 'settings';

interface ManagerModalProps {
  store: TsmStore;
  open: boolean;
  activeTab: ModalTab;
  assignGroupId: string | null;
  onTabChange: (tab: ModalTab) => void;
  onAssignGroupChange: (groupId: string | null) => void;
  onClose: () => void;
}

export function ManagerModal({
  store,
  open,
  activeTab,
  assignGroupId,
  onTabChange,
  onAssignGroupChange,
  onClose,
}: ManagerModalProps) {
  const state = useTsmState(store);
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      if (typeof dialog.showModal === 'function') {
        dialog.showModal();
      } else {
        dialog.setAttribute('open', '');
      }
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  // Capture Escape on document so window-capture popover listeners dismiss popovers first
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.isComposing || e.defaultPrevented) return;
      e.preventDefault();
      e.stopPropagation();
      if (assignGroupId) {
        onAssignGroupChange(null);
      } else {
        onClose();
      }
    };
    document.addEventListener('keydown', onKeyDown, true);
    return () => document.removeEventListener('keydown', onKeyDown, true);
  }, [open, assignGroupId, onAssignGroupChange, onClose]);

  const totalAccounts = Object.keys(state.accounts).length;
  const assignedAccounts = Object.keys(state.accounts).filter(
    (id) => getAccountGroupIds(state, id).length > 0,
  ).length;

  return (
    <dialog
      ref={dialogRef}
      className="tsm-dialog"
      aria-label="TwitterSubManage 订阅分组管理弹窗"
      onCancel={(e) => {
        e.preventDefault();
        if (assignGroupId) {
          onAssignGroupChange(null);
        } else {
          onClose();
        }
      }}
      onClick={(e) => {
        if (e.target === dialogRef.current) onClose();
      }}
    >
      {open && (
        <div className="tsm-modal-shell">
          <div className="tsm-modal-topbar">
            <div className="tsm-tabs" role="tablist" aria-label="管理视图切换">
              <button
                type="button"
                role="tab"
                className="tsm-tab"
                aria-selected={activeTab === 'groups'}
                onClick={() => onTabChange('groups')}
              >
                分组 ({state.groups.length})
              </button>
              <button
                type="button"
                role="tab"
                className="tsm-tab"
                aria-selected={activeTab === 'accounts'}
                onClick={() => onTabChange('accounts')}
              >
                账号 ({totalAccounts})
              </button>
              <button
                type="button"
                role="tab"
                className="tsm-tab"
                aria-selected={activeTab === 'settings'}
                onClick={() => onTabChange('settings')}
              >
                备份与设置
              </button>
            </div>

            <div className="tsm-row-actions" style={{ gap: 'var(--tsm-sp-2)' }}>
              <span className="tsm-card-sub tsm-token">
                本地存储 · {assignedAccounts}/{totalAccounts} 已分组
              </span>
              <button
                type="button"
                className="tsm-btn tsm-btn-quiet tsm-btn-icon"
                aria-label="关闭弹窗"
                onClick={onClose}
              >
                ×
              </button>
            </div>
          </div>

          <div className="tsm-modal-body">
            {activeTab === 'groups' && (
              <GroupsTab
                store={store}
                onOpenAssign={(gid) => onAssignGroupChange(gid)}
              />
            )}
            {activeTab === 'accounts' && <AccountsTab store={store} />}
            {activeTab === 'settings' && <SettingsTab store={store} />}
          </div>

          {assignGroupId && (
            <AssignDrawer
              store={store}
              groupId={assignGroupId}
              onClose={() => onAssignGroupChange(null)}
            />
          )}
        </div>
      )}
    </dialog>
  );
}
