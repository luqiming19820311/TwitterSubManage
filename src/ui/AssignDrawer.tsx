import { useMemo, useState } from 'react';
import { getAccountGroupIds, getSortedGroups } from '../storage/repo';
import { Avatar } from './Avatar';
import { type TsmStore, useTsmState } from './store';

type FilterMode = 'all' | 'in' | 'unassigned';

interface AssignDrawerProps {
  store: TsmStore;
  groupId: string;
  onClose: () => void;
}

export function AssignDrawer({ store, groupId, onClose }: AssignDrawerProps) {
  const state = useTsmState(store);
  const [filter, setFilter] = useState<FilterMode>('all');
  const [query, setQuery] = useState('');
  const [sessionKeptIds, setSessionKeptIds] = useState<string[]>([]);

  const handleFilterChange = (next: FilterMode) => {
    setFilter(next);
    setSessionKeptIds([]);
  };

  const group = state.groups.find((g) => g.id === groupId);
  const groupsById = useMemo(
    () => new Map(getSortedGroups(state).map((g) => [g.id, g])),
    [state],
  );

  const allAccounts = useMemo(
    () => Object.values(state.accounts).sort((a, b) => a.order - b.order),
    [state.accounts],
  );

  if (!group) return null;

  const memberSet = new Set(group.memberIds);
  const counts = {
    all: allAccounts.length,
    in: allAccounts.filter((a) => memberSet.has(a.restId)).length,
    unassigned: allAccounts.filter((a) => getAccountGroupIds(state, a.restId).length === 0).length,
  };

  const q = query.trim().toLowerCase();
  const visible = allAccounts.filter((acc) => {
    const isIn = memberSet.has(acc.restId);
    const groupIds = getAccountGroupIds(state, acc.restId);
    if (filter === 'in' && !isIn) return false;
    if (filter === 'unassigned' && groupIds.length > 0 && !sessionKeptIds.includes(acc.restId)) {
      return false;
    }
    if (!q) return true;
    return (
      acc.displayName.toLowerCase().includes(q) ||
      acc.handle.toLowerCase().includes(q) ||
      acc.note.toLowerCase().includes(q)
    );
  });

  return (
    <div
      className="tsm-drawer-backdrop"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <aside className="tsm-drawer" aria-label={`为“${group.name}”选择账号`}>
        <div className="tsm-drawer-head">
          <span>为“{group.name}”选择账号</span>
          <button
            type="button"
            className="tsm-btn tsm-btn-quiet tsm-btn-icon"
            aria-label="关闭抽屉"
            onClick={onClose}
          >
            ×
          </button>
        </div>

        <div className="tsm-drawer-body">
          <input
            type="text"
            className="tsm-input"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="查找账号名、@handle 或备注..."
            aria-label="查找账号"
          />

          <div className="tsm-filter-row" role="group" aria-label="归类筛选">
            <button
              type="button"
              className="tsm-filter-pill"
              aria-pressed={filter === 'all'}
              onClick={() => handleFilterChange('all')}
            >
              全部 {counts.all}
            </button>
            <button
              type="button"
              className="tsm-filter-pill"
              aria-pressed={filter === 'in'}
              onClick={() => handleFilterChange('in')}
            >
              本组 {counts.in}
            </button>
            <button
              type="button"
              className="tsm-filter-pill"
              aria-pressed={filter === 'unassigned'}
              onClick={() => handleFilterChange('unassigned')}
            >
              未分组 {counts.unassigned}
            </button>
          </div>

          {visible.length === 0 ? (
            <div className="tsm-empty">
              {allAccounts.length === 0
                ? '尚未采集到关注账号。正常浏览 X 的「正在关注 (/following)」页面即可自动记录。'
                : '当前筛选条件下没有匹配的账号。'}
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--tsm-sp-1)' }}>
              {visible.map((acc) => {
                const checked = memberSet.has(acc.restId);
                const otherGroupNames = getAccountGroupIds(state, acc.restId)
                  .filter((id) => id !== group.id)
                  .map((id) => groupsById.get(id)?.name)
                  .filter((n): n is string => Boolean(n));

                return (
                  <label key={acc.restId} className="tsm-check-row">
                    <input
                      type="checkbox"
                      className="tsm-checkbox"
                      checked={checked}
                      onChange={(e) => {
                        if (filter === 'unassigned' && e.target.checked) {
                          setSessionKeptIds((prev) =>
                            prev.includes(acc.restId) ? prev : [...prev, acc.restId],
                          );
                        }
                        store.setGroupMembership(group.id, acc.restId, e.target.checked);
                      }}
                    />
                    <Avatar account={acc} />
                    <span className="tsm-member-body">
                      <span className="tsm-member-name">{acc.displayName}</span>{' '}
                      <span className="tsm-member-handle">@{acc.handle}</span>
                      {otherGroupNames.length > 0 && (
                        <span className="tsm-member-handle">
                          {' '}（已在：{otherGroupNames.join('、')}）
                        </span>
                      )}
                      {!checked && otherGroupNames.length === 0 && (
                        <span className="tsm-member-handle">（未分组）</span>
                      )}
                      {checked && filter === 'unassigned' && (
                        <span className="tsm-pill tsm-pill-success" style={{ marginLeft: 'var(--tsm-sp-1)' }}>
                          刚归入本组
                        </span>
                      )}
                      {acc.note && <div className="tsm-member-note">{acc.note}</div>}
                    </span>
                  </label>
                );
              })}
            </div>
          )}

          <div className="tsm-feed-bar" style={{ marginTop: 'auto', borderTop: '1px solid var(--tsm-border)', paddingTop: 'var(--tsm-sp-2)' }}>
            <span className="tsm-card-sub">
              {filter === 'unassigned' && sessionKeptIds.length > 0
                ? '刚勾选账号暂留本页以便撤销，本地实时保存'
                : '本地实时保存，零网络请求'}
            </span>
            <span className="tsm-card-sub tsm-token">
              显示 {visible.length} / 共 {allAccounts.length}
            </span>
          </div>
        </div>
      </aside>
    </div>
  );
}
