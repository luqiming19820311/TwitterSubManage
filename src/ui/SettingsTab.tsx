import { useRef, useState } from 'react';
import { isNumericRestId } from '../domain/types';
import { type ImportMode, exportBackupJson } from '../storage/backup';
import { type TsmStore, useTsmState } from './store';

interface SettingsTabProps {
  store: TsmStore;
}

export function SettingsTab({ store }: SettingsTabProps) {
  const state = useTsmState(store);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [importMode, setImportMode] = useState<ImportMode>('merge');
  const [status, setStatus] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);

  const accountsList = Object.values(state.accounts);
  const numericCount = accountsList.filter((a) => isNumericRestId(a.restId)).length;
  const noteCount = accountsList.filter((a) => a.note.trim().length > 0).length;

  const handleExport = () => {
    const json = exportBackupJson(state);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const date = new Date().toISOString().slice(0, 10);
    const a = document.createElement('a');
    a.href = url;
    a.download = `twittersubmanage-backup-${date}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    setStatus({ kind: 'success', text: `已导出 ${state.groups.length} 个分组与 ${accountsList.length} 条账号记录。` });
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      store.importBackup(text, importMode);
      setStatus({
        kind: 'success',
        text: importMode === 'merge' ? '已成功合并导入 JSON 备份。' : '已使用 JSON 备份覆盖恢复全部数据。',
      });
    } catch (err) {
      setStatus({
        kind: 'error',
        text: err instanceof Error ? err.message : '导入失败，请检查文件格式。',
      });
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  return (
    <div>
      {status && (
        <div
          className="tsm-status-msg"
          data-kind={status.kind}
          role="status"
          style={{ marginBottom: 'var(--tsm-sp-3)' }}
        >
          {status.text}
        </div>
      )}

      <section className="tsm-section-card">
        <h3 className="tsm-section-title">右侧栏「订阅分组」卡片位置</h3>
        <fieldset className="tsm-fieldset">
          <label
            className="tsm-radio-card"
            data-selected={state.settings.sidebarPosition === 'top' ? 'true' : 'false'}
          >
            <input
              type="radio"
              name="tsm-sidebar-pos"
              checked={state.settings.sidebarPosition === 'top'}
              onChange={() => store.setSidebarPosition('top')}
            />
            <div>
              <div className="tsm-member-name">搜索框下方（默认置顶）</div>
              <div className="tsm-card-sub">打开 X 首屏无需滚动即可展开分组与查看博主备注。</div>
            </div>
          </label>
          <label
            className="tsm-radio-card"
            data-selected={state.settings.sidebarPosition === 'bottom' ? 'true' : 'false'}
          >
            <input
              type="radio"
              name="tsm-sidebar-pos"
              checked={state.settings.sidebarPosition === 'bottom'}
              onChange={() => store.setSidebarPosition('bottom')}
            />
            <div>
              <div className="tsm-member-name">Who to follow 下方</div>
              <div className="tsm-card-sub">保留 X 原生右侧栏首屏排布，视觉侵入感更低。</div>
            </div>
          </label>
        </fieldset>
      </section>

      <section className="tsm-section-card">
        <h3 className="tsm-section-title">JSON 数据备份与恢复（本地优先）</h3>
        <p className="tsm-card-sub" style={{ margin: '0 0 var(--tsm-sp-3)' }}>
          所有分组与备注仅存储在浏览器本地 <code>chrome.storage.local</code>，不上传任何服务器。建议定期导出 JSON 存入个人笔记库（如 Obsidian）。
        </p>

        <div className="tsm-row-actions" style={{ marginBottom: 'var(--tsm-sp-3)', flexWrap: 'wrap', gap: 'var(--tsm-sp-2)' }}>
          <button type="button" className="tsm-btn tsm-btn-primary" onClick={handleExport}>
            导出 JSON 备份
          </button>
          <button
            type="button"
            className="tsm-btn"
            onClick={() => fileInputRef.current?.click()}
          >
            导入 JSON 备份
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="application/json,.json"
            onChange={handleImportFile}
            style={{ display: 'none' }}
            aria-label="选择 JSON 备份文件"
          />
        </div>

        <fieldset className="tsm-fieldset">
          <legend className="tsm-card-sub" style={{ marginBottom: 'var(--tsm-sp-1)' }}>
            导入策略：
          </legend>
          <label className="tsm-radio-card" data-selected={importMode === 'merge' ? 'true' : 'false'}>
            <input
              type="radio"
              name="tsm-import-mode"
              checked={importMode === 'merge'}
              onChange={() => setImportMode('merge')}
            />
            <div>
              <div className="tsm-member-name">合并导入（推荐）</div>
              <div className="tsm-card-sub">保留现有分组与备注，补齐新分组与缺失成员。</div>
            </div>
          </label>
          <label className="tsm-radio-card" data-selected={importMode === 'replace' ? 'true' : 'false'}>
            <input
              type="radio"
              name="tsm-import-mode"
              checked={importMode === 'replace'}
              onChange={() => setImportMode('replace')}
            />
            <div>
              <div className="tsm-member-name">覆盖恢复</div>
              <div className="tsm-card-sub">完全替换为备份文件中的分组顺序、成员关系与备注。</div>
            </div>
          </label>
        </fieldset>
      </section>

      <section className="tsm-section-card">
        <h3 className="tsm-section-title">本地采集统计与重置</h3>
        <p className="tsm-card-sub" style={{ margin: '0 0 var(--tsm-sp-3)' }}>
          当前共记录 <strong>{accountsList.length}</strong> 位博主（其中 {numericCount} 位已绑定永久数字 ID，改名不丢备注）、
          <strong>{state.groups.length}</strong> 个分组、<strong>{noteCount}</strong> 条备注。v0.1.6 自用验证版全功能开放，零写操作。
        </p>

        {!confirmReset ? (
          <button
            type="button"
            className="tsm-btn tsm-btn-danger"
            onClick={() => setConfirmReset(true)}
          >
            清空本地数据
          </button>
        ) : (
          <div className="tsm-del-confirm" role="alert" style={{ borderRadius: 'var(--tsm-r-btn)' }}>
            <span>确认清空所有本地分组与备注？（不会影响 X 上的任何关注关系）</span>
            <div className="tsm-row-actions">
              <button type="button" className="tsm-btn tsm-btn-sm" onClick={() => setConfirmReset(false)}>
                取消
              </button>
              <button
                type="button"
                className="tsm-btn tsm-btn-danger tsm-btn-sm"
                onClick={() => {
                  store.resetAll();
                  setConfirmReset(false);
                  setStatus({ kind: 'success', text: '已清空全部本地分组与备注数据。' });
                }}
              >
                确认清空
              </button>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
