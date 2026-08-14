import {
  DEFAULT_MCP_URL,
  protectedResourceMetadataUrl,
} from '../adapters/deepseek-harness/src/oauth.ts';

type ProtectedResourceMetadata = {
  resource?: unknown;
};

const resource = String(
  process.env.TRAININGLOAD_MCP_URL || DEFAULT_MCP_URL,
).replace(/\/+$/, '');

const metadataUrl = protectedResourceMetadataUrl(resource);
const metadataResponse = await fetch(metadataUrl);
if (!metadataResponse.ok) {
  throw new Error(
    `Protected-resource metadata failed: HTTP ${metadataResponse.status} ${metadataUrl}`,
  );
}
const metadata =
  (await metadataResponse.json()) as ProtectedResourceMetadata;
if (metadata.resource !== resource) {
  throw new Error(
    `Protected-resource metadata mismatch: expected ${resource}, got ${String(metadata.resource)}`,
  );
}

const challengeResponse = await fetch(resource, {
  method: 'POST',
  headers: {
    'Content-Type': 'application/json',
    Accept: 'application/json, text/event-stream',
    'MCP-Protocol-Version': '2025-06-18',
  },
  body: JSON.stringify({
    jsonrpc: '2.0',
    id: 1,
    method: 'initialize',
    params: {
      protocolVersion: '2025-06-18',
      capabilities: {},
      clientInfo: { name: 'trainingload-plugin-preflight', version: '0.1.0' },
    },
  }),
});
const challenge = challengeResponse.headers.get('www-authenticate') ?? '';
if (
  challengeResponse.status !== 401 ||
  !challenge.includes('resource_metadata=')
) {
  throw new Error(
    `Expected an OAuth 401 challenge from ${resource}; got HTTP ${challengeResponse.status}.`,
  );
}

console.log(`Protected-resource metadata: OK (${metadataUrl})`);
console.log(`MCP OAuth challenge: OK (${resource})`);
