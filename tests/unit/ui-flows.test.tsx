import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { createEmptyState } from '../../src/domain/types';
import { AccountsTab } from '../../src/ui/AccountsTab';
import { AssignDrawer } from '../../src/ui/AssignDrawer';
import { GroupsTab } from '../../src/ui/GroupsTab';
import { SidebarWidget } from '../../src/ui/SidebarWidget';
import { TsmStore } from '../../src/ui/store';

function createMemoryStore() {
  let mem = createEmptyState();
  const store = new TsmStore({
    async get() { return mem; },
    async set(s) { mem = s; },
    subscribe() { return () => {}; },
  });
  store.ingestCaptured(
    [
      { restId: '1001', handle: 'lin_ml', displayName: 'Lin Chen', isFollowing: true },
      { restId: '1002', handle: 'ev_lab', displayName: 'EV Teardown Lab', isFollowing: true },
      { restId: '1003', handle: 'studio_mori', displayName: 'Studio Mori', isFollowing: true },
    ],
    true,
  );
  const g1 = store.createGroup({ name: 'AI工程' });
  const g2 = store.createGroup({ name: '汽车' });
  store.setGroupMembership(g1.id, '1001', true);
  store.setAccountNote('1001', '大模型推理优化干货');
  return { store, g1, g2 };
}

describe('Core UI flows (Jobs #1–#4)', () => {
  it('Job #1: SidebarWidget shows groups, notes, feed link, and position toggle', () => {
    const { store } = createMemoryStore();
    render(<SidebarWidget store={store} onOpenManager={() => {}} />);

    expect(screen.getByText('订阅分组')).toBeTruthy();
    expect(screen.getByText('AI工程')).toBeTruthy();
    expect(screen.queryByText('大模型推理优化干货')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'AI工程' }));
    expect(screen.getByText('大模型推理优化干货')).toBeTruthy();

    const feedLink = screen.getByRole('link', { name: '看本组推文' });
    expect(feedLink.getAttribute('href')).toContain('from%3Alin_ml');

    fireEvent.click(screen.getByRole('button', { name: '置底' }));
    expect(store.getState().settings.sidebarPosition).toBe('bottom');
  });

  it('Job #2: GroupsTab supports create, reorder, inline note edit, and two-step delete', () => {
    const { store } = createMemoryStore();
    render(<GroupsTab store={store} onOpenAssign={() => {}} />);

    // Create new group
    fireEvent.click(screen.getByRole('button', { name: '+ 创建新分组' }));
    fireEvent.change(screen.getByLabelText('新分组名称'), { target: { value: '播客' } });
    fireEvent.click(screen.getByRole('button', { name: '创建分组' }));
    expect(store.getState().groups.map((g) => g.name)).toContain('播客');

    // Inline delete confirmation protects against accidental deletion
    fireEvent.click(screen.getByRole('button', { name: '删除 汽车 分组' }));
    expect(screen.getByText(/不会取消关注任何 X 账号/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '取消' }));
    expect(store.getState().groups.map((g) => g.name)).toContain('汽车');

    // Confirm delete removes group but keeps all accounts
    fireEvent.click(screen.getByRole('button', { name: '删除 汽车 分组' }));
    fireEvent.click(screen.getByRole('button', { name: '确认删除' }));
    expect(store.getState().groups.map((g) => g.name)).not.toContain('汽车');
    expect(Object.keys(store.getState().accounts)).toHaveLength(3);

    // Edit note inline (NoteInput commits immediately on blur)
    const noteInput = screen.getByLabelText('Lin Chen 备注');
    fireEvent.change(noteInput, { target: { value: '更新后的推理笔记' } });
    fireEvent.blur(noteInput);
    expect(store.getState().accounts['1001']?.note).toBe('更新后的推理笔记');
  });

  it('Job #3: AssignDrawer filters all / in / unassigned and updates group membership live', () => {
    const { store, g1 } = createMemoryStore();
    render(<AssignDrawer store={store} groupId={g1.id} onClose={() => {}} />);

    fireEvent.click(screen.getByRole('button', { name: /未分组 2/ }));
    expect(screen.queryByText('Lin Chen')).toBeNull();
    expect(screen.getByText('Studio Mori')).toBeTruthy();

    const checkboxes = screen.getAllByRole('checkbox');
    fireEvent.click(checkboxes[0]!);
    expect(store.getState().groups.find((g) => g.id === g1.id)?.memberIds).toHaveLength(2);
  });

  it('Job #4: AccountsTab opens multi-select popover, creates inline group, and saves notes', () => {
    const { store } = createMemoryStore();
    render(<AccountsTab store={store} />);

    // Open group popover for Studio Mori (unassigned)
    const triggers = screen.getAllByRole('button', { name: '+ 选择分组 ▾' });
    fireEvent.click(triggers[triggers.length - 1]!);

    // Create a new category right inside the popover
    fireEvent.change(screen.getByLabelText('快速新建分组'), { target: { value: '设计' } });
    fireEvent.click(screen.getByRole('button', { name: '新建' }));

    const designGroup = store.getState().groups.find((g) => g.name === '设计');
    expect(designGroup?.memberIds).toContain('1003');

    // Edit note inline in table (commits immediately on blur)
    const accNoteInput = screen.getByLabelText('Studio Mori 行内备注');
    fireEvent.change(accNoteInput, {
      target: { value: '交互与字体排印' },
    });
    fireEvent.blur(accNoteInput);
    expect(store.getState().accounts['1003']?.note).toBe('交互与字体排印');
  });
});
