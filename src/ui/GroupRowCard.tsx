import { useState } from 'react';
import { type AccountRecord, type GroupRecord, normalizeListUrl } from '../domain/types';
import { NoteInput } from './NoteInput';

interface GroupRowCardProps {
  group: GroupRecord;
  index: number;
  total: number;
  canReorder: boolean;
  isOpen: boolean;
  isDragOver: boolean;
  members: AccountRecord[];
  onToggleExpand: () => void;
  onOpenAssign: () => void;
  onMove: (dir: -1 | 1) => void;
  onUpdate: (patch: { name?: string; description?: string; listUrl?: string }) => void;
  onDelete: () => void;
  onSetNote: (accountId: string, note: string) => void;
  onDragStart: () => void;
  onDragOver: () => void;
  onDragLeave: () => void;
  onDrop: () => void;
  onDragEnd: () => void;
}

export function GroupRowCard({
  group,
  index,
  total,
  canReorder,
  isOpen,
  isDragOver,
  members,
  onToggleExpand,
  onOpenAssign,
  onMove,
  onUpdate,
  onDelete,
  onSetNote,
  onDragStart,
  onDragOver,
  onDragLeave,
  onDrop,
  onDragEnd,
}: GroupRowCardProps) {
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [editing, setEditing] = useState(false);
  const [editName, setEditName] = useState(group.name);
  const [editDesc, setEditDesc] = useState(group.description ?? '');
  const [editListUrl, setEditListUrl] = useState(group.listUrl ?? '');
  const [editError, setEditError] = useState('');
  const [dragArmed, setDragArmed] = useState(false);

  const openEditor = () => {
    setEditName(group.name);
    setEditDesc(group.description ?? '');
    setEditListUrl(group.listUrl ?? '');
    setEditError('');
    setEditing(true);
  };

  const handleSaveEdit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editName.trim()) {
      setEditError('分组名称不能为空');
      return;
    }
    if (editListUrl.trim() && !normalizeListUrl(editListUrl)) {
      setEditError('List 链接格式无效，应为 https://x.com/i/lists/数字ID');
      return;
    }
    onUpdate({ name: editName, description: editDesc, listUrl: editListUrl });
    setEditing(false);
    setEditError('');
  };

  return (
    <div
      className={`tsm-group-card${isDragOver ? ' is-drag-over' : ''}`}
      draggable={canReorder && dragArmed}
      onDragStart={(e) => {
        if (!canReorder || !dragArmed) {
          e.preventDefault();
          return;
        }
        onDragStart();
      }}
      onDragOver={(e) => {
        if (!canReorder) return;
        e.preventDefault();
        onDragOver();
      }}
      onDragLeave={onDragLeave}
      onDrop={(e) => {
        if (!canReorder) return;
        e.preventDefault();
        setDragArmed(false);
        onDrop();
      }}
      onDragEnd={() => {
        setDragArmed(false);
        onDragEnd();
      }}
    >
      <div className="tsm-group-main">
        <span
          className="tsm-drag-handle"
          title={canReorder ? '按住拖拽排序' : '清空搜索词后可拖拽排序'}
          aria-hidden="true"
          onPointerDown={() => {
            if (canReorder) setDragArmed(true);
          }}
          onPointerUp={() => setDragArmed(false)}
          onPointerCancel={() => setDragArmed(false)}
        >
          ⋮⋮
        </span>
        <button
          type="button"
          className="tsm-btn tsm-btn-quiet tsm-btn-icon"
          aria-label={`${isOpen ? '收起' : '展开'} ${group.name}`}
          aria-expanded={isOpen}
          onClick={onToggleExpand}
        >
          {isOpen ? '▾' : '▸'}
        </button>
        <div className="tsm-group-meta">
          <div className="tsm-group-name">{group.name}</div>
          <div className="tsm-group-desc">
            {group.listUrl
              ? '已绑定：私密 X List 链接'
              : group.description || '已配置：X 原生 from: 最新流'}
          </div>
        </div>
        <button
          type="button"
          className="tsm-pill tsm-pill-accent"
          style={{ cursor: 'pointer' }}
          onClick={onOpenAssign}
        >
          {members.length} 账号 &gt;
        </button>
        <div className="tsm-row-actions">
          <button
            type="button"
            className="tsm-btn tsm-btn-quiet tsm-btn-icon"
            aria-label={`上移 ${group.name}`}
            disabled={!canReorder || index === 0}
            onClick={() => onMove(-1)}
          >
            ↑
          </button>
          <button
            type="button"
            className="tsm-btn tsm-btn-quiet tsm-btn-icon"
            aria-label={`下移 ${group.name}`}
            disabled={!canReorder || index === total - 1}
            onClick={() => onMove(1)}
          >
            ↓
          </button>
          <button
            type="button"
            className="tsm-btn tsm-btn-sm"
            onClick={() => (editing ? setEditing(false) : openEditor())}
          >
            编辑
          </button>
          <button
            type="button"
            className="tsm-btn tsm-btn-danger tsm-btn-sm"
            aria-label={`删除 ${group.name} 分组`}
            onClick={() => setConfirmingDelete((v) => !v)}
          >
            删除
          </button>
        </div>
      </div>

      {confirmingDelete && (
        <div className="tsm-del-confirm" role="alert">
          <span>
            确认删除分组「{group.name}」？（不会取消关注任何 X 账号，仅移除分组归类）
          </span>
          <div className="tsm-row-actions">
            <button
              type="button"
              className="tsm-btn tsm-btn-sm"
              onClick={() => setConfirmingDelete(false)}
            >
              取消
            </button>
            <button
              type="button"
              className="tsm-btn tsm-btn-danger tsm-btn-sm"
              onClick={() => {
                onDelete();
                setConfirmingDelete(false);
              }}
            >
              确认删除
            </button>
          </div>
        </div>
      )}

      {editing && (
        <form
          className="tsm-inline-form"
          style={{ margin: 'var(--tsm-sp-2)' }}
          onSubmit={handleSaveEdit}
        >
          <input
            type="text"
            className="tsm-input"
            value={editName}
            onChange={(e) => setEditName(e.target.value)}
            aria-label="编辑分组名称"
          />
          <input
            type="text"
            className="tsm-input"
            value={editDesc}
            onChange={(e) => setEditDesc(e.target.value)}
            placeholder="分组说明"
            aria-label="编辑分组说明"
          />
          <input
            type="url"
            className="tsm-input"
            value={editListUrl}
            onChange={(e) => setEditListUrl(e.target.value)}
            placeholder="https://x.com/i/lists/..."
            aria-label="编辑私密 List 链接"
          />
          <div className="tsm-row-actions" style={{ justifyContent: 'flex-end' }}>
            <button type="button" className="tsm-btn tsm-btn-sm" onClick={() => setEditing(false)}>
              取消
            </button>
            <button type="submit" className="tsm-btn tsm-btn-primary tsm-btn-sm">
              保存
            </button>
          </div>
          {editError && (
            <div className="tsm-field-error" style={{ gridColumn: '1 / -1' }}>
              {editError}
            </div>
          )}
        </form>
      )}

      {isOpen && (
        <div className="tsm-group-expand">
          {members.length === 0 ? (
            <div className="tsm-feed-bar">
              <span className="tsm-card-sub">该分组暂无博主，点击右侧批量添加。</span>
              <button type="button" className="tsm-btn tsm-btn-sm" onClick={onOpenAssign}>
                添加账号
              </button>
            </div>
          ) : (
            members.map((member) => (
              <div key={member.restId} className="tsm-note-row">
                <div style={{ minWidth: 0 }}>
                  <div className="tsm-member-name">{member.displayName}</div>
                  <div className="tsm-member-handle">@{member.handle}</div>
                </div>
                <NoteInput
                  value={member.note}
                  onCommit={(note) => onSetNote(member.restId, note)}
                  placeholder="输入个人备注，如：擅长领域、为什么关注..."
                  ariaLabel={`${member.displayName} 备注`}
                />
                <a
                  href={`https://x.com/${member.handle}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="tsm-btn tsm-btn-sm"
                >
                  主页 ↗
                </a>
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
}
