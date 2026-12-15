import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  extractAccountsFromGraphqlPayload,
  isObservedGraphqlUrl,
} from '../../src/adapters/x-graphql';

const fixturePath = path.resolve(__dirname, '../fixtures/x-graphql-following.json');
const fixturePayload = JSON.parse(fs.readFileSync(fixturePath, 'utf8'));

describe('X GraphQL passive extractor', () => {
  it('matches passive read endpoints and ignores write mutations', () => {
    expect(isObservedGraphqlUrl('https://x.com/i/api/graphql/abc123/Following?variables={}')).toBe(true);
    expect(isObservedGraphqlUrl('https://x.com/i/api/graphql/xyz/UserByScreenName?variables={}')).toBe(true);
    expect(isObservedGraphqlUrl('https://x.com/i/api/graphql/abc/CreateTweet')).toBe(false);
    expect(isObservedGraphqlUrl('https://x.com/i/api/1.1/friendships/create.json')).toBe(false);
  });

  it('extracts both legacy and modern core User nodes from sanitized fixture', () => {
    const accounts = extractAccountsFromGraphqlPayload(fixturePayload, 'Following');
    expect(accounts).toHaveLength(2);

    const byId = new Map(accounts.map((a) => [a.restId, a]));
    expect(byId.get('1001001')).toEqual({
      restId: '1001001',
      handle: 'lin_ml_notes',
      displayName: 'Lin Chen',
      avatarUrl: 'https://pbs.twimg.com/profile_images/1001/avatar.jpg',
      bio: 'LLM inference & quantization notes',
      isFollowing: true,
    });
    expect(byId.get('1002002')).toEqual({
      restId: '1002002',
      handle: 'kyle_systems',
      displayName: 'Kyle Systems',
      avatarUrl: 'https://pbs.twimg.com/profile_images/1002/avatar.jpg',
      bio: 'Agent evals & CUDA engineering',
      isFollowing: true,
    });
  });

  it('ignores non-numeric rest_id and malformed payloads safely', () => {
    expect(extractAccountsFromGraphqlPayload(null)).toEqual([]);
    expect(
      extractAccountsFromGraphqlPayload({
        __typename: 'User',
        rest_id: 'not-a-number',
        legacy: { screen_name: 'bad' },
      }),
    ).toEqual([]);
  });
});
