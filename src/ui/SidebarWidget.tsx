import { useState } from 'react';
import { buildGroupFeedPlan } from '../adapters/x-feed';
import { getSortedGroups } from '../storage/repo';
import { Avatar } from './Avatar';
import { type TsmStore, useTsmState } from './store';

interface SidebarWidgetProps {
  store: TsmStore;
  onOpenManager: (tab?: 'groups' | 'accounts' | 'settings', assignGroupId?: string) => void;
}

export function SidebarWidget({ store, onOpenManager }: SidebarWidgetProps) {
  const state = useTsmState(store);
  const groups = getSortedGroups(state);
  const accountCount = Object.keys(state.accounts).length;
  const [dragId, setDragId] = useState<string | null>(null);
  const [overId, setOverId] = useState<string | null>(null);
  const expandedIds = state.settings.expandedGroupIds;

  const handleDrop = (targetId: string) => {
    if (!dragId || dragId === targetId) {
      setDragId(null);
      setOverId(null);
      return;
    }
    const ids = groups.map((g) => g.id);
    const fromIdx = ids.indexOf(dragId);
    const toIdx = ids.indexOf(targetId);
    if (fromIdx >= 0 && toIdx >= 0) {
      ids.splice(fromIdx, 1);
      ids.splice(toIdx, 0, dragId);
      store.reorderGroups(ids);
    }
    setDragId(null);
    setOverId(null);
  };

  const nextPos = state.settings.sidebarPosition === 'top' ? 'bottom' : 'top';

  return (
    <section className="tsm-card" aria-label="订阅分组">
      <div className="tsm-card-head">
        <div className="tsm-card-title-wrap">
          <span className="tsm-card-title">订阅分组</span>
          <span className="tsm-card-sub tsm-token">
            {groups.length} 组 · {accountCount} 账号
          </span>
        </div>
        <div className="tsm-row-actions">
          <button
            type="button"
            className="tsm-btn tsm-btn-sm"
            onClick={() => store.setSidebarPosition(nextPos)}
            title={nextPos === 'bottom' ? '移至推荐关注下方' : '置顶至搜索框下方'}
          >
            {nextPos === 'bottom' ? '置底' : '置顶'}
          </button>
          <button
            type="button"
            className="tsm-btn tsm-btn-sm"
            onClick={() => onOpenManager('groups')}
          >
            管理弹窗
          </button>
        </div>
      </div>

      {groups.length === 0 ? (
        <div className="tsm-empty">
          <p style={{ margin: '0 0 var(--tsm-sp-3)' }}>
            还没有订阅分组。创建分组后，刷 X 时可随时按专题查看博主与备注。
          </p>
          <button
            type="button"
            className="tsm-btn tsm-btn-primary"
            onClick={() => onOpenManager('groups')}
          >
            + 创建首个分组
          </button>
        </div>
      ) : (
        <div className="tsm-folder-list">
          {groups.map((group, idx) => {
            const isOpen = expandedIds.includes(group.id);
            const members = group.memberIds
              .map((id) => state.accounts[id])
              .filter((a): a is NonNullable<typeof a> => Boolean(a));
            const feedPlan = buildGroupFeedPlan(group, state.accounts);

            return (
              <div
                key={group.id}
                className={`tsm-folder-item${overId === group.id ? ' is-drag-over' : ''}`}
                draggable
                onDragStart={() => setDragId(group.id)}
                onDragOver={(e) => {
                  e.preventDefault();
                  if (overId !== group.id) setOverId(group.id);
                }}
                onDragLeave={() => {
                  if (overId === group.id) setOverId(null);
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  handleDrop(group.id);
                }}
                onDragEnd={() => {
                  setDragId(null);
                  setOverId(null);
                }}
              >
                <div className="tsm-folder-head">
                  <button
                    type="button"
                    className="tsm-folder-toggle"
                    aria-expanded={isOpen}
                    onClick={() => store.setGroupExpanded(group.id, !isOpen)}
                  >
                    <span className="tsm-token" aria-hidden="true">
                      {isOpen ? '▾' : '▸'}
                    </span>
                    <span>{group.name}</span>
                  </button>
                  <div className="tsm-row-actions">
                    <span className="tsm-pill">{members.length}</span>
                    <button
                      type="button"
                      className="tsm-btn tsm-btn-quiet tsm-btn-icon"
                      aria-label={`上移 ${group.name}`}
                      disabled={idx === 0}
                      onClick={() => store.moveGroup(group.id, -1)}
                    >
                      ↑
                    </button>
                    <button
                      type="button"
                      className="tsm-btn tsm-btn-quiet tsm-btn-icon"
                      aria-label={`下移 ${group.name}`}
                      disabled={idx === groups.length - 1}
                      onClick={() => store.moveGroup(group.id, 1)}
                    >
                      ↓
                    </button>
                  </div>
                </div>

                {isOpen && (
                  <div className="tsm-folder-members">
                    <div className="tsm-feed-bar">
                      <span className="tsm-card-sub">
                        {feedPlan.mode === 'list'
                          ? '已绑定私密 List'
                          : feedPlan.shouldSuggestList
                            ? '超 15 人已分片，建议绑定 List'
                            : 'X 原生最新搜索流'}
                      </span>
                      <div className="tsm-row-actions" style={{ flexWrap: 'wrap' }}>
                        {feedPlan.chunks.map((chunk) => (
                          <a
                            key={chunk.url}
                            href={chunk.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="tsm-btn tsm-btn-primary tsm-btn-sm"
                          >
                            {chunk.label}
                          </a>
                        ))}
                      </div>
                    </div>

                    {members.length === 0 ? (
                      <div className="tsm-feed-bar">
                        <span className="tsm-card-sub">该分组暂无博主</span>
                        <button
                          type="button"
                          className="tsm-btn tsm-btn-sm"
                          onClick={() => onOpenManager('groups', group.id)}
                        >
                          选择账号
                        </button>
                      </div>
                    ) : (
                      members.map((member) => (
                        <a
                          key={member.restId}
                          href={`https://x.com/${member.handle}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="tsm-member-link"
                        >
                          <Avatar account={member} />
                          <div className="tsm-member-body">
                            <div className="tsm-member-name">
                              {member.displayName}{' '}
                              <span className="tsm-member-handle">@{member.handle}</span>
                            </div>
                            {member.note && (
                              <div className="tsm-member-note">{member.note}</div>
                            )}
                          </div>
                        </a>
                      ))
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}

export function NarrowFallbackButton({
  store,
  onOpen,
}: {
  store: TsmStore;
  onOpen: () => void;
}) {
  const state = useTsmState(store);
  return (
    <button
      type="button"
      className="tsm-floating-fab"
      onClick={onOpen}
      aria-label="打开订阅分组管理弹窗"
    >
      <span>订阅分组</span>
      <span className="tsm-token">({state.groups.length})</span>
    </button>
  );
}
