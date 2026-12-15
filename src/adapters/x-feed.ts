import { type AccountRecord, type GroupRecord, normalizeHandle, normalizeListUrl } from '../domain/types';

export const MAX_HANDLES_PER_SEARCH_CHUNK = 15;
const MAX_QUERY_CHARS = 420;

export interface FeedLinkChunk {
  label: string;
  url: string;
  handles: string[];
}

export interface GroupFeedPlan {
  mode: 'list' | 'search' | 'empty';
  chunks: FeedLinkChunk[];
  totalHandles: number;
  shouldSuggestList: boolean;
}

function buildSearchUrl(handles: string[]): string {
  const expr = handles.length === 1
    ? `from:${handles[0]}`
    : `(${handles.map((h) => `from:${h}`).join(' OR ')})`;
  const params = new URLSearchParams({ q: expr, f: 'live' });
  return `https://x.com/search?${params.toString()}`;
}

export function buildGroupFeedPlan(
  group: GroupRecord,
  accounts: Record<string, AccountRecord>,
): GroupFeedPlan {
  const validListUrl = normalizeListUrl(group.listUrl);
  if (validListUrl) {
    return {
      mode: 'list',
      chunks: [{ label: '打开绑定 List', url: validListUrl, handles: [] }],
      totalHandles: group.memberIds.length,
      shouldSuggestList: false,
    };
  }

  const seen = new Set<string>();
  const handles: string[] = [];
  for (const id of group.memberIds) {
    const acc = accounts[id];
    if (!acc) continue;
    const h = normalizeHandle(acc.handle);
    if (h && !seen.has(h)) {
      seen.add(h);
      handles.push(h);
    }
  }

  if (handles.length === 0) {
    return { mode: 'empty', chunks: [], totalHandles: 0, shouldSuggestList: false };
  }

  const buckets: string[][] = [];
  let current: string[] = [];
  let currentChars = 2; // "(" + ")"

  for (const handle of handles) {
    const piece = `from:${handle}`;
    const addedLen = current.length === 0 ? piece.length : piece.length + 4; // " OR "
    if (
      current.length >= MAX_HANDLES_PER_SEARCH_CHUNK ||
      (current.length > 0 && currentChars + addedLen > MAX_QUERY_CHARS)
    ) {
      buckets.push(current);
      current = [handle];
      currentChars = 2 + piece.length;
    } else {
      current.push(handle);
      currentChars += addedLen;
    }
  }
  if (current.length > 0) buckets.push(current);

  const chunks: FeedLinkChunk[] = buckets.map((bucket, idx) => ({
    label:
      buckets.length === 1
        ? '看本组推文'
        : `第 ${idx + 1} 段（${bucket.length} 人）`,
    url: buildSearchUrl(bucket),
    handles: bucket,
  }));

  return {
    mode: 'search',
    chunks,
    totalHandles: handles.length,
    shouldSuggestList: handles.length > MAX_HANDLES_PER_SEARCH_CHUNK,
  };
}
