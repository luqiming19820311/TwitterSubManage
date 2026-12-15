import {
  type AccountRecord,
  type CapturedAccountInput,
  type GroupRecord,
  type StorageStateV1,
  TEMP_HANDLE_PREFIX,
  isNumericRestId,
  isValidAccountKey,
  makeTempAccountKey,
  normalizeAvatarUrl,
  normalizeHandle,
} from '../domain/types';

export function getOwnAccount(
  accounts: Record<string, AccountRecord>,
  key: string,
): AccountRecord | undefined {
  return Object.prototype.hasOwnProperty.call(accounts, key) ? accounts[key] : undefined;
}

/**
 * Resolves an account key even if a temporary handle:<name> key was concurrently
 * upgraded to its permanent numeric rest_id.
 */
export function resolveAccountKey(
  accounts: Record<string, AccountRecord>,
  accountId: string,
): string | null {
  if (getOwnAccount(accounts, accountId)) return accountId;
  if (accountId.startsWith(TEMP_HANDLE_PREFIX)) {
    const handle = normalizeHandle(accountId.slice(TEMP_HANDLE_PREFIX.length));
    if (handle) {
      const upgraded = Object.values(accounts).find(
        (acc) => isNumericRestId(acc.restId) && acc.handle === handle,
      );
      if (upgraded) return upgraded.restId;
    }
  }
  return null;
}

function nextAccountOrder(accounts: Record<string, AccountRecord>): number {
  return Object.values(accounts).reduce((m, acc) => Math.max(m, acc.order), -1) + 1;
}

export function replaceMemberIdInGroups(
  groups: GroupRecord[],
  oldId: string,
  newId: string,
): GroupRecord[] {
  return groups.map((g) => {
    if (!g.memberIds.includes(oldId)) return g;
    const nextIds = Array.from(new Set(g.memberIds.map((id) => (id === oldId ? newId : id))));
    return { ...g, memberIds: nextIds };
  });
}

export function mergeNotes(primary: string, secondary: string): string {
  const a = primary.trim();
  const b = secondary.trim();
  if (!a) return b;
  if (!b || a === b) return a;
  return `${a} / ${b}`;
}

export interface UpsertOptions {
  /** When true, only creates new records if input.isFollowing === true; non-following inputs only refresh tracked accounts */
  onlyCreateFollowing?: boolean;
}

export function upsertCapturedAccounts(
  state: StorageStateV1,
  inputs: CapturedAccountInput[],
  now = Date.now(),
  options: UpsertOptions = {},
): StorageStateV1 {
  if (inputs.length === 0) return state;

  const accounts: Record<string, AccountRecord> = { ...state.accounts };
  let groups = state.groups;
  let orderCursor = nextAccountOrder(accounts);
  let changed = false;

  for (const raw of inputs) {
    if (!raw || typeof raw.handle !== 'string') continue;
    const handle = normalizeHandle(raw.handle);
    if (!handle) continue;

    const cleanRestId =
      typeof raw.restId === 'string' && isNumericRestId(raw.restId.trim())
        ? raw.restId.trim()
        : undefined;
    const tempKey = makeTempAccountKey(handle);
    if (!tempKey) continue;

    const targetKey =
      cleanRestId ??
      Object.values(accounts).find((acc) => isNumericRestId(acc.restId) && acc.handle === handle)
        ?.restId ??
      tempKey;

    if (!isValidAccountKey(targetKey)) continue;

    const tempRecord = cleanRestId ? getOwnAccount(accounts, tempKey) : undefined;
    const existing = getOwnAccount(accounts, targetKey);

    if (options.onlyCreateFollowing && !existing && !tempRecord && raw.isFollowing !== true) {
      continue;
    }

    if (cleanRestId && tempRecord && targetKey !== tempKey) {
      delete accounts[tempKey];
      groups = replaceMemberIdInGroups(groups, tempKey, cleanRestId);
      changed = true;
    }

    const base = existing ?? tempRecord;
    const nextDisplayName =
      typeof raw.displayName === 'string' && raw.displayName.trim()
        ? raw.displayName.trim().slice(0, 100)
        : (base?.displayName || handle);
    const nextAvatar = normalizeAvatarUrl(raw.avatarUrl) ?? base?.avatarUrl;
    const nextBio =
      typeof raw.bio === 'string' ? raw.bio.trim().slice(0, 500) : base?.bio;
    const nextNote =
      existing && tempRecord
        ? mergeNotes(existing.note, tempRecord.note)
        : (base?.note ?? '');

    const record: AccountRecord = {
      restId: targetKey,
      handle,
      displayName: nextDisplayName,
      avatarUrl: nextAvatar,
      bio: nextBio,
      note: nextNote,
      order: base ? base.order : orderCursor++,
      firstSeenAt: base
        ? Math.min(base.firstSeenAt, tempRecord?.firstSeenAt ?? base.firstSeenAt)
        : now,
      lastSeenAt: now,
    };

    const isSame =
      existing &&
      !tempRecord &&
      existing.handle === record.handle &&
      existing.displayName === record.displayName &&
      existing.avatarUrl === record.avatarUrl &&
      existing.bio === record.bio;

    if (!isSame) {
      accounts[targetKey] = record;
      changed = true;
    }
  }

  return changed ? { ...state, accounts, groups } : state;
}

export function setAccountNote(
  state: StorageStateV1,
  accountId: string,
  note: string,
): StorageStateV1 {
  const resolvedId = resolveAccountKey(state.accounts, accountId);
  if (!resolvedId) return state;
  const existing = getOwnAccount(state.accounts, resolvedId);
  if (!existing) return state;
  const trimmed = note.slice(0, 500);
  if (existing.note === trimmed) return state;
  return {
    ...state,
    accounts: { ...state.accounts, [resolvedId]: { ...existing, note: trimmed } },
  };
}

export function reorderAccounts(state: StorageStateV1, orderedIds: string[]): StorageStateV1 {
  const accounts = { ...state.accounts };
  let idx = 0;
  const seen = new Set<string>();
  for (const id of orderedIds) {
    const resolved = resolveAccountKey(accounts, id);
    const acc = resolved ? getOwnAccount(accounts, resolved) : undefined;
    if (resolved && acc && !seen.has(resolved)) {
      accounts[resolved] = { ...acc, order: idx++ };
      seen.add(resolved);
    }
  }
  const rest = Object.values(accounts)
    .filter((a) => !seen.has(a.restId))
    .sort((a, b) => a.order - b.order);
  for (const acc of rest) {
    accounts[acc.restId] = { ...acc, order: idx++ };
  }
  return { ...state, accounts };
}
