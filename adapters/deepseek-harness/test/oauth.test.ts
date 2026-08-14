import assert from 'node:assert/strict';
import test from 'node:test';

import {
  authorizationServerMetadataUrl,
  createAuthorizationUrl,
  createPkce,
  OAuthTokenManager,
  protectedResourceMetadataUrl,
} from '../src/oauth.ts';

test('builds RFC 9728 protected-resource metadata URL for a path resource', () => {
  assert.equal(
    protectedResourceMetadataUrl('https://api.trainingload.ai/mcp'),
    'https://api.trainingload.ai/.well-known/oauth-protected-resource/mcp',
  );
});

test('refreshes an expiring access token and keeps the rotated refresh token', async () => {
  let now = 1_000_000;
  const refreshTokens: string[] = [];
  const manager = new OAuthTokenManager({
    tokens: {
      access_token: 'access-1',
      refresh_token: 'refresh-1',
      expires_in: 120,
    },
    now: () => now,
    refresh: async (refreshToken) => {
      refreshTokens.push(refreshToken);
      return {
        access_token: 'access-2',
        refresh_token: 'refresh-2',
        expires_in: 3600,
      };
    },
  });

  assert.equal(await manager.getAccessToken(), 'access-1');
  now += 61_000;
  assert.equal(await manager.getAccessToken(), 'access-2');
  assert.deepEqual(refreshTokens, ['refresh-1']);
  assert.equal(await manager.getAccessToken({ forceRefresh: true }), 'access-2');
  assert.deepEqual(refreshTokens, ['refresh-1', 'refresh-2']);
});

test('builds RFC 8414 metadata URL for an issuer with a path', () => {
  assert.equal(
    authorizationServerMetadataUrl('https://api.trainingload.ai/auth'),
    'https://api.trainingload.ai/.well-known/oauth-authorization-server/auth',
  );
});

test('creates an S256 PKCE pair', () => {
  const pkce = createPkce();
  assert.match(pkce.verifier, /^[A-Za-z0-9_-]{43,128}$/);
  assert.match(pkce.challenge, /^[A-Za-z0-9_-]{43}$/);
  assert.notEqual(pkce.verifier, pkce.challenge);
});

test('includes resource and locale in authorization request', () => {
  const url = createAuthorizationUrl({
    authorizationEndpoint: 'https://api.trainingload.ai/auth/oauth2/authorize',
    clientId: 'client-id',
    callbackUrl: 'http://127.0.0.1:8787/oauth/callback',
    scope: 'openid profile:read activity:read',
    state: 'state',
    challenge: 'challenge',
    resource: 'https://api.trainingload.ai/mcp',
    locale: 'zh',
  });

  assert.equal(
    url.searchParams.get('resource'),
    'https://api.trainingload.ai/mcp',
  );
  assert.equal(url.searchParams.get('ui_locales'), 'zh');
  assert.equal(url.searchParams.get('code_challenge_method'), 'S256');
});
