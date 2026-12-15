import { useMemo, useState } from 'react';
import { getAccountGroupIds, getSortedGroups, resolveAccountKey } from '../storage/repo';
import { AccountGroupPopover } from './AccountGroupPopover';
import { Avatar } from './Avatar';
import { NoteInput } from './NoteInput';
import { type TsmStore, useTsmState } from './store';

type SortMode = 'custom' | 'unassigned' | 'recent' | 'name';

interface PopoverAnchor {
  accountId: string;
  triggerEl: HTMLButtonElement;
  top: number;
  left: number;
}

interface AccountsTabProps {
  store: TsmStore;
}

export function AccountsTab({ store }: AccountsTabProps) {
  const state = useTsmState(store);
  const groups = getSortedGroups(state);

  const [query, setQuery] = useState('');
  const [sortBy, setSortBy] = useState<SortMode>('custom');
  const [popover, setPopover] = useState<PopoverAnchor | null>(null);
  const [dragId, setDragId] = useState<string | null>(null);
  const [armedRowId, setArmedRowId] = useState<string | null>(null);

  const canReorder = sortBy === 'custom' && query.trim().length === 0;

  const accounts = useMemo(() => {
    const list = Object.values(state.accounts);
    const q = query.trim().toLowerCase();
    const filtered = q
      ? list.filter(
          (a) =>
            a.displayName.toLowerCase().includes(q) ||
            a.handle.toLowerCase().includes(q) ||
            a.note.toLowerCase().includes(q),
        )
      : list;

    return [...filtered].sort((a, b) => {
      if (sortBy === 'recent') return b.lastSeenAt - a.lastSeenAt;
      if (sortBy === 'name') return a.displayName.localeCompare(b.displayName);
      if (sortBy === 'unassigned') {
        const ga = getAccountGroupIds(state, a.restId).length;
        const gb = getAccountGroupIds(state, b.restId).length;
        if ((ga === 0) !== (gb === 0)) return ga === 0 ? -1 : 1;
      }
      return a.order - b.order;
    });
  }, [state, query, sortBy]);

  const handleDrop = (targetId: string) => {
    if (!canReorder || !dragId || dragId === targetId) {
      setDragId(null);
      setArmedRowId(null);
      return;
    }
    const ids = accounts.map((a) => a.restId);
    const from = ids.indexOf(dragId);
    const to = ids.indexOf(targetId);
    if (from >= 0 && to >= 0) {
      ids.splice(from, 1);
      ids.splice(to, 0, dragId);
      store.reorderAccounts(ids);
    }
    setDragId(null);
    setArmedRowId(null);
  };

  const togglePopover = (accountId: string, triggerEl: HTMLButtonElement) => {
    const resolvedCurrent = popover ? resolveAccountKey(state.accounts, popover.accountId) : null;
    if (resolvedCurrent && resolvedCurrent === accountId) {
      setPopover(null);
      return;
    }
    const rect = triggerEl.getBoundingClientRect();
    const estHeight = Math.min(280, 120 + groups.length * 36);
    const viewH = window.innerHeight || 900;
    const viewW = window.innerWidth || 1280;
    const openUp = rect.bottom + estHeight + 16 > viewH && rect.top > estHeight;
    const top = openUp
      ? Math.max(12, rect.top - estHeight - 6)
      : Math.min(viewH - estHeight - 12, rect.bottom + 6);
    const left = Math.max(12, Math.min(viewW - 292, rect.left));
    setPopover({ accountId, triggerEl, top, left });
  };

  const resolvedPopoverId = popover ? resolveAccountKey(state.accounts, popover.accountId) : null;
  const activeAccount = resolvedPopoverId ? state.accounts[resolvedPopoverId] : undefined;
  const activeGroupIds = activeAccount ? getAccountGroupIds(state, activeAccount.restId) : [];

  return (
    <div>
      <div className="tsm-toolbar">
        <div className="tsm-toolbar-search">
          <input
            type="text"
            className="tsm-input"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="搜索博主、@handle 或备注..."
            aria-label="搜索已采集博主"
          />
        </div>
        <div className="tsm-row-actions" style={{ gap: 'var(--tsm-sp-2)' }}>
          <label className="tsm-card-sub" htmlFor="tsm-acc-sort">
            排序：
          </label>
          <select
            id="tsm-acc-sort"
            className="tsm-select"
            style={{ width: 'auto' }}
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as SortMode)}
          >
            <option value="custom">自定义拖拽排序</option>
            <option value="unassigned">未分组优先</option>
            <option value="recent">最近浏览</option>
            <option value="name">按昵称</option>
          </select>
        </div>
      </div>

      {accounts.length === 0 ? (
        <div className="tsm-empty">
          {Object.keys(state.accounts).length === 0
            ? '暂无已采集的关注博主。正常浏览 X 的「正在关注 (/following)」或博主主页时会自动记录（零自动滚动）。'
            : '没有找到匹配的博主账号。'}
        </div>
      ) : (
        <div className="tsm-table-wrap">
          <table className="tsm-table">
            <thead>
              <tr>
                <th style={{ width: '56px', whiteSpace: 'nowrap' }}>排序</th>
                <th style={{ minWidth: '180px' }}>博主账号</th>
                <th style={{ width: '230px' }}>分组（点击多选）</th>
                <th style={{ minWidth: '220px' }}>自定义备注</th>
              </tr>
            </thead>
            <tbody>
              {accounts.map((acc) => {
                const memberGroupIds = getAccountGroupIds(state, acc.restId);
                const memberGroupNames = groups
                  .filter((g) => memberGroupIds.includes(g.id))
                  .map((g) => g.name);
                const menuOpen = resolvedPopoverId === acc.restId;

                return (
                  <tr
                    key={acc.restId}
                    draggable={canReorder && armedRowId === acc.restId}
                    onDragStart={(e) => {
                      if (!canReorder || armedRowId !== acc.restId) {
                        e.preventDefault();
                        return;
                      }
                      setDragId(acc.restId);
                    }}
                    onDragOver={(e) => {
                      if (canReorder) e.preventDefault();
                    }}
                    onDrop={(e) => {
                      e.preventDefault();
                      handleDrop(acc.restId);
                    }}
                    onDragEnd={() => {
                      setDragId(null);
                      setArmedRowId(null);
                    }}
                  >
                    <td>
                      <span
                        className="tsm-drag-handle"
                        title={canReorder ? '按住拖拽调整顺序' : '切回自定义排序且清空搜索后可拖拽'}
                        aria-hidden="true"
                        onPointerDown={() => {
                          if (canReorder) setArmedRowId(acc.restId);
                        }}
                        onPointerUp={() => setArmedRowId(null)}
                        onPointerCancel={() => setArmedRowId(null)}
                      >
                        ⋮⋮
                      </span>
                    </td>
                    <td>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--tsm-sp-2)' }}>
                        <Avatar account={acc} />
                        <div style={{ minWidth: 0 }}>
                          <a
                            href={`https://x.com/${acc.handle}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="tsm-member-name"
                            style={{ textDecoration: 'none' }}
                          >
                            {acc.displayName}
                          </a>
                          <div className="tsm-member-handle">@{acc.handle}</div>
                        </div>
                      </div>
                    </td>
                    <td className="tsm-tag-cell">
                      <button
                        type="button"
                        className="tsm-btn tsm-btn-sm"
                        data-tsm-popover-trigger={acc.restId}
                        aria-expanded={menuOpen}
                        onClick={(e) => togglePopover(acc.restId, e.currentTarget)}
                      >
                        {memberGroupNames.length > 0
                          ? `${memberGroupNames.join(' · ')} ▾`
                          : '+ 选择分组 ▾'}
                      </button>
                    </td>
                    <td>
                      <NoteInput
                        value={acc.note}
                        onCommit={(note) => store.setAccountNote(acc.restId, note)}
                        placeholder="点击输入备注，如：领域、代表作..."
                        ariaLabel={`${acc.displayName} 行内备注`}
                      />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {popover && activeAccount && (
        <AccountGroupPopover
          account={activeAccount}
          groups={groups}
          activeGroupIds={activeGroupIds}
          triggerEl={popover.triggerEl}
          top={popover.top}
          left={popover.left}
          onToggleGroup={(gid, included) =>
            store.setGroupMembership(gid, activeAccount.restId, included)
          }
          onQuickCreateGroup={(name) => {
            try {
              const created = store.createGroup({ name });
              store.setGroupMembership(created.id, activeAccount.restId, true);
              return null;
            } catch (err) {
              return err instanceof Error ? err.message : '新建分组失败';
            }
          }}
          onClose={() => setPopover(null)}
        />
      )}
    </div>
  );
}
