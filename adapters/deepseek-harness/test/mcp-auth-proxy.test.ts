import assert from 'node:assert/strict';
import http, { type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import test from 'node:test';

import { createAuthenticatedMcpProxy } from '../src/mcp-auth-proxy.ts';
import { OAuthTokenManager } from '../src/oauth.ts';

function listen(server: Server): Promise<AddressInfo> {
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      if (!address || typeof address === 'string') {
        reject(new Error('Expected a TCP server address.'));
        return;
      }
      resolve(address);
    });
  });
}

function close(server: Server): Promise<void> {
  return new Promise((resolve, reject) => {
    server.close((error) => (error ? reject(error) : resolve()));
  });
}

test('retries an unauthorized MCP request with a refreshed access token', async () => {
  const authorizations: Array<string | undefined> = [];
  const upstream = http.createServer(async (request, response) => {
    const chunks: Buffer[] = [];
    for await (const chunk of request) chunks.push(Buffer.from(chunk));
    authorizations.push(request.headers.authorization);
    if (request.headers.authorization === 'Bearer access-1') {
      response.writeHead(401, { 'content-type': 'application/json' });
      response.end('{"error":"expired"}');
      return;
    }
    response.writeHead(200, {
      'content-type': 'application/json',
      'mcp-session-id': 'session-1',
    });
    response.end(Buffer.concat(chunks));
  });
  const address = await listen(upstream);
  const tokenManager = new OAuthTokenManager({
    tokens: {
      access_token: 'access-1',
      refresh_token: 'refresh-1',
      expires_in: 3600,
    },
    refresh: async () => ({
      access_token: 'access-2',
      refresh_token: 'refresh-2',
      expires_in: 3600,
    }),
  });
  const proxy = await createAuthenticatedMcpProxy({
    upstreamUrl: `http://127.0.0.1:${address.port}/mcp`,
    tokenManager,
  });

  try {
    const payload = { jsonrpc: '2.0', id: 1, method: 'tools/list' };
    const response = await fetch(proxy.url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(payload),
    });
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('mcp-session-id'), 'session-1');
    assert.deepEqual(await response.json(), payload);
    assert.deepEqual(authorizations, ['Bearer access-1', 'Bearer access-2']);
  } finally {
    await proxy.close();
    await close(upstream);
  }
});
