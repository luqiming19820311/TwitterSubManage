import { useState } from 'react';
import { normalizeListUrl } from '../domain/types';
import { getSortedGroups } from '../storage/repo';
import { GroupRowCard } from './GroupRowCard';
import { type TsmStore, useTsmState } from './store';

interface GroupsTabProps {
  store: TsmStore;
  onOpenAssign: (groupId: string) => void;
}

export function GroupsTab({ store, onOpenAssign }: GroupsTabProps) {
  const state = useTsmState(store);
  const groups = getSortedGroups(state);

  const [query, setQuery] = useState('');
  const [creating, setCreating] = useState(false);
  const [newName, setNewName] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [newListUrl, setNewListUrl] = useState('');
  const [formError, setFormError] = useState('');

  const [expandedIds, setExpandedIds] = useState<string[]>(() =>
    groups[0] ? [groups[0].id] : [],
  );
  const [dragId, setDragId] = useState<string | null>(null);
  const [overId, setOverId] = useState<string | null>(null);

  const toggleExpand = (id: string) => {
    setExpandedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  };

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newName.trim();
    if (!trimmed) {
      setFormError('请输入分组名称');
      return;
    }
    if (newListUrl.trim() && !normalizeListUrl(newListUrl)) {
      setFormError('List 链接格式无效，应为 https://x.com/i/lists/数字ID');
      return;
    }
    try {
      const created = store.createGroup({
        name: trimmed,
        description: newDesc,
        listUrl: newListUrl,
      });
      setExpandedIds((prev) => [...prev, created.id]);
      setNewName('');
      setNewDesc('');
      setNewListUrl('');
      setFormError('');
      setCreating(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : '创建失败');
    }
  };

  const handleDrop = (targetId: string) => {
    if (!dragId || dragId === targetId) {
      setDragId(null);
      setOverId(null);
      return;
    }
    const ids = groups.map((g) => g.id);
    const from = ids.indexOf(dragId);
    const to = ids.indexOf(targetId);
    if (from >= 0 && to >= 0) {
      ids.splice(from, 1);
      ids.splice(to, 0, dragId);
      store.reorderGroups(ids);
    }
    setDragId(null);
    setOverId(null);
  };

  const q = query.trim().toLowerCase();
  const canReorder = q.length === 0;
  const visibleGroups = groups.filter((g) => {
    if (!q) return true;
    if (g.name.toLowerCase().includes(q)) return true;
    if ((g.description ?? '').toLowerCase().includes(q)) return true;
    return g.memberIds.some((id) => {
      const acc = state.accounts[id];
      return acc
        ? acc.displayName.toLowerCase().includes(q) ||
            acc.handle.toLowerCase().includes(q) ||
            acc.note.toLowerCase().includes(q)
        : false;
    });
  });

  return (
    <div>
      <div className="tsm-toolbar">
        <div className="tsm-row-actions" style={{ flexWrap: 'wrap', gap: 'var(--tsm-sp-2)' }}>
          <button
            type="button"
            className="tsm-btn tsm-btn-primary"
            onClick={() => {
              setCreating((v) => !v);
              setFormError('');
            }}
          >
            + 创建新分组
          </button>
          <span className="tsm-card-sub">
            拖动左侧 ⋮⋮ 手柄或点击 ↑/↓ 自由排列文件夹顺序
          </span>
        </div>
        <div className="tsm-toolbar-search">
          <input
            type="text"
            className="tsm-input"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="搜索分组或博主备注..."
            aria-label="搜索分组或博主备注"
          />
        </div>
      </div>

      {creating && (
        <form className="tsm-inline-form" onSubmit={handleCreate}>
          <input
            type="text"
            className="tsm-input"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="分组名称（必填，如：AI工程）"
            aria-label="新分组名称"
          />
          <input
            type="text"
            className="tsm-input"
            value={newDesc}
            onChange={(e) => setNewDesc(e.target.value)}
            placeholder="分组说明（选填）"
            aria-label="新分组说明"
          />
          <input
            type="url"
            className="tsm-input"
            value={newListUrl}
            onChange={(e) => setNewListUrl(e.target.value)}
            placeholder="绑定私密 List 链接（选填）"
            aria-label="绑定私密 List 链接"
          />
          <div className="tsm-row-actions" style={{ justifyContent: 'flex-end' }}>
            <button type="button" className="tsm-btn" onClick={() => setCreating(false)}>
              取消
            </button>
            <button type="submit" className="tsm-btn tsm-btn-primary">
              创建分组
            </button>
          </div>
          {formError && (
            <div className="tsm-field-error" style={{ gridColumn: '1 / -1' }}>
              {formError}
            </div>
          )}
        </form>
      )}

      {visibleGroups.length === 0 ? (
        <div className="tsm-empty">
          {groups.length === 0
            ? '暂无订阅分组。点击上方「+ 创建新分组」开始整理你关注的 X 博主。'
            : '没有找到匹配的分组或博主备注。'}
        </div>
      ) : (
        visibleGroups.map((group, idx) => (
          <GroupRowCard
            key={group.id}
            group={group}
            index={idx}
            total={visibleGroups.length}
            canReorder={canReorder}
            isOpen={expandedIds.includes(group.id)}
            isDragOver={overId === group.id}
            members={group.memberIds
              .map((id) => state.accounts[id])
              .filter((a): a is NonNullable<typeof a> => Boolean(a))}
            onToggleExpand={() => toggleExpand(group.id)}
            onOpenAssign={() => onOpenAssign(group.id)}
            onMove={(dir) => store.moveGroup(group.id, dir)}
            onUpdate={(patch) => store.updateGroup(group.id, patch)}
            onDelete={() => store.deleteGroup(group.id)}
            onSetNote={(aid, note) => store.setAccountNote(aid, note)}
            onDragStart={() => setDragId(group.id)}
            onDragOver={() => {
              if (overId !== group.id) setOverId(group.id);
            }}
            onDragLeave={() => {
              if (overId === group.id) setOverId(null);
            }}
            onDrop={() => handleDrop(group.id)}
            onDragEnd={() => {
              setDragId(null);
              setOverId(null);
            }}
          />
        ))
      )}
    </div>
  );
}
