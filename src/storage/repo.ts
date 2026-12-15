import {
  type GroupRecord,
  type SidebarPosition,
  type StorageStateV1,
  normalizeListUrl,
} from '../domain/types';
import { resolveAccountKey } from './account-ops';

export {
  type UpsertOptions,
  mergeNotes,
  reorderAccounts,
  replaceMemberIdInGroups,
  resolveAccountKey,
  setAccountNote,
  upsertCapturedAccounts,
} from './account-ops';

export function createGroup(
  state: StorageStateV1,
  input: { name: string; description?: string; listUrl?: string },
  now = Date.now(),
): { state: StorageStateV1; group: GroupRecord } {
  const name = input.name.trim();
  if (!name) throw new Error('分组名称不能为空');
  if (state.proGate.maxGroups !== null && state.groups.length >= state.proGate.maxGroups) {
    throw new Error('已达到当前方案的分组数量上限');
  }

  const maxOrder = state.groups.reduce((m, g) => Math.max(m, g.order), -1);
  const id = `grp_${now.toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
  const group: GroupRecord = {
    id,
    name: name.slice(0, 80),
    description: input.description?.trim().slice(0, 200) || undefined,
    listUrl: normalizeListUrl(input.listUrl),
    order: maxOrder + 1,
    memberIds: [],
    createdAt: now,
    updatedAt: now,
  };

  return {
    group,
    state: {
      ...state,
      groups: [...state.groups, group],
    },
  };
}

export function updateGroup(
  state: StorageStateV1,
  groupId: string,
  patch: { name?: string; description?: string; listUrl?: string },
  now = Date.now(),
): StorageStateV1 {
  return {
    ...state,
    groups: state.groups.map((g) => {
      if (g.id !== groupId) return g;
      const nextName = patch.name !== undefined ? patch.name.trim().slice(0, 80) : g.name;
      if (!nextName) return g;
      return {
        ...g,
        name: nextName,
        description:
          patch.description !== undefined
            ? (patch.description.trim().slice(0, 200) || undefined)
            : g.description,
        listUrl: patch.listUrl !== undefined ? normalizeListUrl(patch.listUrl) : g.listUrl,
        updatedAt: now,
      };
    }),
  };
}

export function deleteGroup(state: StorageStateV1, groupId: string): StorageStateV1 {
  const remaining = state.groups
    .filter((g) => g.id !== groupId)
    .sort((a, b) => a.order - b.order)
    .map((g, idx) => ({ ...g, order: idx }));

  return {
    ...state,
    groups: remaining,
    settings: {
      ...state.settings,
      expandedGroupIds: state.settings.expandedGroupIds.filter((id) => id !== groupId),
    },
  };
}

export function reorderGroups(state: StorageStateV1, orderedIds: string[]): StorageStateV1 {
  const byId = new Map(state.groups.map((g) => [g.id, g]));
  const next: GroupRecord[] = [];
  for (const id of orderedIds) {
    const found = byId.get(id);
    if (found) {
      next.push(found);
      byId.delete(id);
    }
  }
  for (const leftover of byId.values()) next.push(leftover);
  return {
    ...state,
    groups: next.map((g, idx) => ({ ...g, order: idx })),
  };
}

export function moveGroup(state: StorageStateV1, groupId: string, direction: -1 | 1): StorageStateV1 {
  const sorted = [...state.groups].sort((a, b) => a.order - b.order);
  const idx = sorted.findIndex((g) => g.id === groupId);
  const target = idx + direction;
  if (idx < 0 || target < 0 || target >= sorted.length) return state;
  const swapped = [...sorted];
  const current = swapped[idx]!;
  swapped[idx] = swapped[target]!;
  swapped[target] = current;
  return reorderGroups(state, swapped.map((g) => g.id));
}

export function setGroupMembership(
  state: StorageStateV1,
  groupId: string,
  accountId: string,
  included: boolean,
  now = Date.now(),
): StorageStateV1 {
  const resolvedId = resolveAccountKey(state.accounts, accountId);
  if (!resolvedId) return state;
  return {
    ...state,
    groups: state.groups.map((g) => {
      if (g.id !== groupId) return g;
      const has = g.memberIds.includes(resolvedId);
      if (included === has) return g;
      const memberIds = included
        ? [...g.memberIds, resolvedId]
        : g.memberIds.filter((id) => id !== resolvedId);
      return { ...g, memberIds, updatedAt: now };
    }),
  };
}

export function setSidebarPosition(state: StorageStateV1, pos: SidebarPosition): StorageStateV1 {
  if (state.settings.sidebarPosition === pos) return state;
  return { ...state, settings: { ...state.settings, sidebarPosition: pos } };
}

export function setGroupExpanded(
  state: StorageStateV1,
  groupId: string,
  expanded: boolean,
): StorageStateV1 {
  const list = state.settings.expandedGroupIds;
  const has = list.includes(groupId);
  if (expanded) {
    if (has || !state.groups.some((g) => g.id === groupId)) return state;
    return {
      ...state,
      settings: { ...state.settings, expandedGroupIds: [...list, groupId] },
    };
  }
  if (!has) return state;
  return {
    ...state,
    settings: {
      ...state.settings,
      expandedGroupIds: list.filter((id) => id !== groupId),
    },
  };
}

export function toggleGroupExpanded(state: StorageStateV1, groupId: string): StorageStateV1 {
  return setGroupExpanded(state, groupId, !state.settings.expandedGroupIds.includes(groupId));
}

export function getSortedGroups(state: StorageStateV1): GroupRecord[] {
  return [...state.groups].sort((a, b) => a.order - b.order);
}

export function getAccountGroupIds(state: StorageStateV1, accountId: string): string[] {
  return getSortedGroups(state)
    .filter((g) => g.memberIds.includes(accountId))
    .map((g) => g.id);
}
