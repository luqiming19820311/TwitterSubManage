import {
  type CapturedAccountInput,
  isNumericRestId,
  normalizeAvatarUrl,
  normalizeHandle,
} from '../domain/types';

export const TSM_CAPTURE_CHANNEL = 'tsm:passive-capture:v1';
export const TSM_READY_CHANNEL = 'tsm:content-ready:v1';

const PASSIVE_OP_RE =
  /\/i\/api\/graphql\/[^/]+\/(Following|UserByScreenName|UserByRestId|HomeTimeline|HomeLatestTimeline|UserTweets|SearchTimeline|ListLatestTweetsTimeline)(?:[/?#]|$)/;

export function getObservedGraphqlOperation(url: string): string | null {
  const match = url.match(PASSIVE_OP_RE);
  return match ? match[1]! : null;
}

export function isObservedGraphqlUrl(url: string): boolean {
  return getObservedGraphqlOperation(url) !== null;
}

interface RawUserLike {
  __typename?: unknown;
  rest_id?: unknown;
  legacy?: Record<string, unknown>;
  core?: Record<string, unknown>;
  avatar?: Record<string, unknown>;
  profile_bio?: Record<string, unknown>;
  relationship_perspectives?: Record<string, unknown>;
}

function readString(obj: Record<string, unknown> | undefined, key: string): string | undefined {
  const val = obj?.[key];
  return typeof val === 'string' && val.trim() ? val.trim() : undefined;
}

function extractUserNode(node: RawUserLike, fromFollowingOp: boolean): CapturedAccountInput | null {
  if (node.__typename !== 'User' || typeof node.rest_id !== 'string') return null;
  const restId = node.rest_id.trim();
  if (!isNumericRestId(restId)) return null;

  const legacy = node.legacy;
  const core = node.core;
  const avatar = node.avatar;
  const profileBio = node.profile_bio;

  const rawHandle = readString(core, 'screen_name') ?? readString(legacy, 'screen_name');
  if (!rawHandle) return null;

  const handle = normalizeHandle(rawHandle);
  if (!handle) return null;

  const displayName = (readString(core, 'name') ?? readString(legacy, 'name') ?? handle).slice(0, 100);
  const avatarUrl = normalizeAvatarUrl(
    readString(avatar, 'image_url') ?? readString(legacy, 'profile_image_url_https'),
  );
  const bio = (readString(profileBio, 'description') ?? readString(legacy, 'description'))?.slice(0, 500);
  const explicitFollowing =
    typeof legacy?.following === 'boolean'
      ? legacy.following
      : typeof node.relationship_perspectives?.following === 'boolean'
        ? node.relationship_perspectives.following
        : undefined;
  const isFollowing = explicitFollowing !== undefined ? explicitFollowing : fromFollowingOp;

  return { restId, handle, displayName, avatarUrl, bio, isFollowing };
}

/**
 * Passively extracts X user records from a GraphQL JSON response payload.
 * Bounded traversal prevents excessive work on deep or malformed objects.
 */
export function extractAccountsFromGraphqlPayload(
  payload: unknown,
  operationName?: string | null,
): CapturedAccountInput[] {
  const fromFollowingOp = operationName === 'Following';
  const byRestId = new Map<string, CapturedAccountInput>();
  const stack: Array<{ value: unknown; depth: number }> = [{ value: payload, depth: 0 }];
  let visited = 0;
  const MAX_DEPTH = 24;
  const MAX_NODES = 6000;

  while (stack.length > 0 && visited < MAX_NODES) {
    const { value, depth } = stack.pop()!;
    if (!value || typeof value !== 'object' || depth > MAX_DEPTH) continue;
    visited++;

    if (Array.isArray(value)) {
      for (let i = value.length - 1; i >= 0; i--) {
        stack.push({ value: value[i], depth: depth + 1 });
      }
      continue;
    }

    const obj = value as RawUserLike;
    const maybeUser = extractUserNode(obj, fromFollowingOp);
    if (maybeUser && maybeUser.restId) {
      const prev = byRestId.get(maybeUser.restId);
      if (!prev || (!prev.isFollowing && maybeUser.isFollowing)) {
        byRestId.set(maybeUser.restId, maybeUser);
      }
    }

    for (const child of Object.values(value as Record<string, unknown>)) {
      if (child && typeof child === 'object') {
        stack.push({ value: child, depth: depth + 1 });
      }
    }
  }

  return Array.from(byRestId.values());
}
