import {
  type AccountRecord,
  type BackupPayloadV1,
  type GroupRecord,
  type StorageStateV1,
  createEmptyState,
  isNumericRestId,
  isValidAccountKey,
  makeTempAccountKey,
  normalizeAvatarUrl,
  normalizeHandle,
  normalizeListUrl,
} from '../domain/types';
import { mergeNotes } from './account-ops';

export type ImportMode = 'merge' | 'replace';

export function exportBackupJson(state: StorageStateV1, now = new Date()): string {
  const payload: BackupPayloadV1 = {
    app: 'TwitterSubManage',
    schemaVersion: 1,
    exportedAt: now.toISOString(),
    data: state,
  };
  return JSON.stringify(payload, null, 2);
}

function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function parseAccount(key: string, raw: unknown, fallbackOrder: number): AccountRecord | null {
  if (!isObject(raw)) return null;
  const handle = typeof raw.handle === 'string' ? normalizeHandle(raw.handle) : '';
  if (!handle) return null;

  const candidateId =
    typeof raw.restId === 'string' && raw.restId.trim() ? raw.restId.trim() : key;
  const restId = isValidAccountKey(candidateId) ? candidateId : makeTempAccountKey(handle);
  if (!restId || !isValidAccountKey(restId)) return null;

  return {
    restId,
    handle,
    displayName:
      typeof raw.displayName === 'string' && raw.displayName.trim()
        ? raw.displayName.trim().slice(0, 100)
        : handle,
    avatarUrl: typeof raw.avatarUrl === 'string' ? normalizeAvatarUrl(raw.avatarUrl) : undefined,
    bio: typeof raw.bio === 'string' ? raw.bio.slice(0, 500) : undefined,
    note: typeof raw.note === 'string' ? raw.note.slice(0, 500) : '',
    order: typeof raw.order === 'number' && Number.isFinite(raw.order) ? raw.order : fallbackOrder,
    firstSeenAt:
      typeof raw.firstSeenAt === 'number' && Number.isFinite(raw.firstSeenAt)
        ? raw.firstSeenAt
        : Date.now(),
    lastSeenAt:
      typeof raw.lastSeenAt === 'number' && Number.isFinite(raw.lastSeenAt)
        ? raw.lastSeenAt
        : Date.now(),
  };
}

function parseGroup(
  raw: unknown,
  fallbackOrder: number,
  validAccountIds: Set<string>,
): GroupRecord | null {
  if (!isObject(raw)) return null;
  const id = typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim().slice(0, 80) : '';
  const name = typeof raw.name === 'string' && raw.name.trim() ? raw.name.trim().slice(0, 80) : '';
  if (!id || !name) return null;

  const memberIds = Array.isArray(raw.memberIds)
    ? Array.from(
        new Set(
          raw.memberIds.filter(
            (m): m is string => typeof m === 'string' && validAccountIds.has(m),
          ),
        ),
      )
    : [];

  return {
    id,
    name,
    description:
      typeof raw.description === 'string' && raw.description.trim()
        ? raw.description.trim().slice(0, 200)
        : undefined,
    listUrl: typeof raw.listUrl === 'string' ? normalizeListUrl(raw.listUrl) : undefined,
    order: typeof raw.order === 'number' && Number.isFinite(raw.order) ? raw.order : fallbackOrder,
    memberIds,
    createdAt:
      typeof raw.createdAt === 'number' && Number.isFinite(raw.createdAt)
        ? raw.createdAt
        : Date.now(),
    updatedAt:
      typeof raw.updatedAt === 'number' && Number.isFinite(raw.updatedAt)
        ? raw.updatedAt
        : Date.now(),
  };
}

export function parseBackupJson(jsonText: string): StorageStateV1 {
  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonText);
  } catch {
    throw new Error('JSON 格式无效，请检查备份文件内容');
  }

  if (!isObject(parsed)) {
    throw new Error('备份文件结构无效');
  }

  const rawData =
    parsed.app === 'TwitterSubManage' && isObject(parsed.data) ? parsed.data : parsed;
  if (rawData.schemaVersion !== 1 || !isObject(rawData.accounts) || !Array.isArray(rawData.groups)) {
    throw new Error('不支持的备份版本或缺少 accounts / groups 字段');
  }

  const base = createEmptyState();
  const accounts: Record<string, AccountRecord> = {};
  let accIdx = 0;
  for (const [key, val] of Object.entries(rawData.accounts)) {
    if (!isValidAccountKey(key) && !(isObject(val) && typeof val.restId === 'string' && isValidAccountKey(val.restId))) {
      continue;
    }
    const acc = parseAccount(key, val, accIdx++);
    if (acc && isValidAccountKey(acc.restId)) {
      accounts[acc.restId] = acc;
    }
  }

  const validIds = new Set(Object.keys(accounts));
  const groupsById = new Map<string, GroupRecord>();
  rawData.groups.forEach((rawGroup, idx) => {
    const group = parseGroup(rawGroup, idx, validIds);
    if (group && !groupsById.has(group.id)) {
      groupsById.set(group.id, group);
    }
  });
  const groups = Array.from(groupsById.values())
    .sort((a, b) => a.order - b.order)
    .map((g, idx) => ({ ...g, order: idx }));

  const rawSettings = isObject(rawData.settings) ? rawData.settings : {};
  const sidebarPosition = rawSettings.sidebarPosition === 'bottom' ? 'bottom' : 'top';
  const validGroupIds = new Set(groups.map((g) => g.id));
  const expandedGroupIds = Array.isArray(rawSettings.expandedGroupIds)
    ? rawSettings.expandedGroupIds.filter(
        (id): id is string => typeof id === 'string' && validGroupIds.has(id),
      )
    : [];

  return {
    ...base,
    accounts,
    groups,
    settings: { sidebarPosition, expandedGroupIds },
  };
}

export function importBackupState(
  current: StorageStateV1,
  incoming: StorageStateV1,
  mode: ImportMode,
): StorageStateV1 {
  if (mode === 'replace') return incoming;

  const accounts: Record<string, AccountRecord> = { ...current.accounts };
  const idRemap = new Map<string, string>();

  // Map handle -> numeric restId across both local and incoming so temp handle:* keys upgrade cleanly
  const numericByHandle = new Map<string, string>();
  for (const acc of Object.values(accounts)) {
    if (isNumericRestId(acc.restId)) numericByHandle.set(acc.handle, acc.restId);
  }
  for (const acc of Object.values(incoming.accounts)) {
    if (isNumericRestId(acc.restId) && !numericByHandle.has(acc.handle)) {
      numericByHandle.set(acc.handle, acc.restId);
    }
  }

  // Upgrade any local handle:* records whose numeric restId arrived in incoming
  for (const [id, prev] of Object.entries(accounts)) {
    if (!isNumericRestId(id)) {
      const upgraded = numericByHandle.get(prev.handle);
      if (upgraded) {
        idRemap.set(id, upgraded);
        delete accounts[id];
        const existingTarget = Object.prototype.hasOwnProperty.call(accounts, upgraded)
          ? accounts[upgraded]
          : undefined;
        if (!existingTarget) {
          accounts[upgraded] = { ...prev, restId: upgraded };
        } else {
          accounts[upgraded] = {
            ...existingTarget,
            note: mergeNotes(existingTarget.note, prev.note),
            firstSeenAt: Math.min(existingTarget.firstSeenAt, prev.firstSeenAt),
            lastSeenAt: Math.max(existingTarget.lastSeenAt, prev.lastSeenAt),
          };
        }
      }
    }
  }

  for (const [rawId, inc] of Object.entries(incoming.accounts)) {
    const resolvedId = isNumericRestId(rawId)
      ? rawId
      : (numericByHandle.get(inc.handle) ?? rawId);
    if (resolvedId !== rawId) idRemap.set(rawId, resolvedId);

    const prev = Object.prototype.hasOwnProperty.call(accounts, resolvedId)
      ? accounts[resolvedId]
      : undefined;
    if (!prev) {
      accounts[resolvedId] = { ...inc, restId: resolvedId };
    } else {
      accounts[resolvedId] = {
        ...prev,
        restId: resolvedId,
        handle: inc.lastSeenAt > prev.lastSeenAt ? inc.handle : prev.handle,
        displayName: inc.lastSeenAt > prev.lastSeenAt ? inc.displayName : prev.displayName,
        avatarUrl: prev.avatarUrl || inc.avatarUrl,
        bio: prev.bio ?? inc.bio,
        // Preserve existing non-empty local note per UI contract
        note: prev.note.trim() ? prev.note : inc.note,
        firstSeenAt: Math.min(prev.firstSeenAt, inc.firstSeenAt),
        lastSeenAt: Math.max(prev.lastSeenAt, inc.lastSeenAt),
      };
    }
  }

  const remapMembers = (ids: string[]) =>
    Array.from(
      new Set(
        ids
          .map((id) => idRemap.get(id) ?? id)
          .filter((id) => Object.prototype.hasOwnProperty.call(accounts, id)),
      ),
    );

  const groupsById = new Map<string, GroupRecord>();
  const groupsByName = new Map<string, string>();
  for (const g of current.groups) {
    groupsById.set(g.id, { ...g, memberIds: remapMembers(g.memberIds) });
    groupsByName.set(g.name.toLowerCase(), g.id);
  }

  const groupIdRemap = new Map<string, string>();
  for (const inc of incoming.groups) {
    const matchedId = groupsById.has(inc.id)
      ? inc.id
      : groupsByName.get(inc.name.toLowerCase());
    const remappedIncoming = remapMembers(inc.memberIds);
    if (matchedId) {
      groupIdRemap.set(inc.id, matchedId);
      const prev = groupsById.get(matchedId)!;
      groupsById.set(matchedId, {
        ...prev,
        description: prev.description || inc.description,
        listUrl: prev.listUrl || inc.listUrl,
        memberIds: Array.from(new Set([...prev.memberIds, ...remappedIncoming])),
        updatedAt: Math.max(prev.updatedAt, inc.updatedAt),
      });
    } else {
      groupsById.set(inc.id, { ...inc, order: groupsById.size, memberIds: remappedIncoming });
      groupsByName.set(inc.name.toLowerCase(), inc.id);
    }
  }

  const mergedGroups = Array.from(groupsById.values())
    .sort((a, b) => a.order - b.order)
    .map((g, idx) => ({ ...g, order: idx }));
  const validGroupIds = new Set(mergedGroups.map((g) => g.id));

  return {
    ...current,
    accounts,
    groups: mergedGroups,
    settings: {
      sidebarPosition: current.settings.sidebarPosition,
      expandedGroupIds: Array.from(
        new Set(
          [
            ...current.settings.expandedGroupIds,
            ...incoming.settings.expandedGroupIds.map((id) => groupIdRemap.get(id) ?? id),
          ].filter((id) => validGroupIds.has(id)),
        ),
      ),
    },
  };
}
