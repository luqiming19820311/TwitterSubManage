export type XTheme = 'dark' | 'dim' | 'light';
export type SidebarPosition = 'top' | 'bottom';

export interface AccountRecord {
  /** Primary key: X numeric rest_id (e.g. "44196397"), or temporary "handle:<lower>" until rest_id is observed */
  restId: string;
  /** Lowercase normalized screen_name without leading @ */
  handle: string;
  displayName: string;
  avatarUrl?: string;
  bio?: string;
  /** Personal note authored by the user */
  note: string;
  /** Manual sort index in the Accounts view */
  order: number;
  firstSeenAt: number;
  lastSeenAt: number;
}

export interface GroupRecord {
  id: string;
  name: string;
  description?: string;
  /** Optional bound X Private List URL (https://x.com/i/lists/<id>) */
  listUrl?: string;
  order: number;
  /** AccountRecord.restId values */
  memberIds: string[];
  createdAt: number;
  updatedAt: number;
}

export interface ProGateConfig {
  /** v1 ships free_dogfood (unlimited) per D1-C; hooks reserved for post-14-day Freemium */
  tier: 'free_dogfood' | 'free' | 'pro';
  maxGroups: number | null;
  maxNotes: number | null;
}

export interface ExtensionSettings {
  sidebarPosition: SidebarPosition;
  expandedGroupIds: string[];
}

export interface StorageStateV1 {
  schemaVersion: 1;
  accounts: Record<string, AccountRecord>;
  groups: GroupRecord[];
  settings: ExtensionSettings;
  proGate: ProGateConfig;
}

export interface CapturedAccountInput {
  restId?: string;
  handle: string;
  displayName?: string;
  avatarUrl?: string;
  bio?: string;
  /** True when observed from /following, Following GraphQL, legacy.following, or explicit user action */
  isFollowing?: boolean;
}

export interface BackupPayloadV1 {
  app: 'TwitterSubManage';
  schemaVersion: 1;
  exportedAt: string;
  data: StorageStateV1;
}

export const STORAGE_KEY = 'tsm_state_v1';
export const TEMP_HANDLE_PREFIX = 'handle:';

const HANDLE_RE = /^[a-z0-9_]{1,30}$/;
const NUMERIC_ID_RE = /^\d{1,25}$/;
const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype', 'toString', 'valueOf']);
const ALLOWED_AVATAR_HOSTS = new Set(['pbs.twimg.com', 'abs.twimg.com']);

export function isNumericRestId(id: string): boolean {
  return NUMERIC_ID_RE.test(id);
}

export function normalizeHandle(raw: string): string {
  const cleaned = raw.trim().replace(/^@+/, '').toLowerCase();
  return HANDLE_RE.test(cleaned) ? cleaned : '';
}

export function isValidAccountKey(key: string): boolean {
  if (!key || FORBIDDEN_KEYS.has(key)) return false;
  if (isNumericRestId(key)) return true;
  if (key.startsWith(TEMP_HANDLE_PREFIX)) {
    return HANDLE_RE.test(key.slice(TEMP_HANDLE_PREFIX.length));
  }
  return false;
}

export function makeTempAccountKey(handle: string): string {
  const norm = normalizeHandle(handle);
  return norm ? `${TEMP_HANDLE_PREFIX}${norm}` : '';
}

export function normalizeAvatarUrl(raw?: string): string | undefined {
  if (!raw || typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 500) return undefined;
  try {
    const url = new URL(trimmed);
    if (url.protocol !== 'https:' || !ALLOWED_AVATAR_HOSTS.has(url.hostname)) return undefined;
    return url.toString();
  } catch {
    return undefined;
  }
}

export function normalizeListUrl(raw?: string): string | undefined {
  if (!raw || typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  try {
    const url = new URL(trimmed);
    const validHost =
      url.hostname === 'x.com' ||
      url.hostname === 'twitter.com' ||
      url.hostname === 'www.x.com' ||
      url.hostname === 'www.twitter.com';
    if (url.protocol !== 'https:' || !validHost) return undefined;
    const match = url.pathname.match(/^\/i\/lists\/(\d+)\/?$/);
    if (!match) return undefined;
    return `https://x.com/i/lists/${match[1]}`;
  } catch {
    return undefined;
  }
}

export function sanitizeCapturedBatch(raw: unknown, maxItems = 200): CapturedAccountInput[] {
  if (!Array.isArray(raw)) return [];
  const out: CapturedAccountInput[] = [];
  for (const item of raw) {
    if (out.length >= maxItems) break;
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    if (typeof rec.handle !== 'string') continue;
    const handle = normalizeHandle(rec.handle);
    if (!handle) continue;

    const restId =
      typeof rec.restId === 'string' && isNumericRestId(rec.restId.trim())
        ? rec.restId.trim()
        : undefined;
    const displayName =
      typeof rec.displayName === 'string' && rec.displayName.trim()
        ? rec.displayName.trim().slice(0, 100)
        : undefined;
    const avatarUrl =
      typeof rec.avatarUrl === 'string' ? normalizeAvatarUrl(rec.avatarUrl) : undefined;
    const bio =
      typeof rec.bio === 'string' ? rec.bio.trim().slice(0, 500) : undefined;
    const isFollowing = rec.isFollowing === true;

    out.push({ restId, handle, displayName, avatarUrl, bio, isFollowing });
  }
  return out;
}

export function createEmptyState(): StorageStateV1 {
  return {
    schemaVersion: 1,
    accounts: {},
    groups: [],
    settings: {
      sidebarPosition: 'top',
      expandedGroupIds: [],
    },
    proGate: {
      tier: 'free_dogfood',
      maxGroups: null,
      maxNotes: null,
    },
  };
}
