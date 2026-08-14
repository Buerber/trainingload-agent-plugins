import http, {
  type IncomingHttpHeaders,
  type IncomingMessage,
  type ServerResponse,
} from 'node:http';
import { Readable } from 'node:stream';
import type { AddressInfo } from 'node:net';

import { OAuthTokenManager } from './oauth.ts';

const REQUEST_HEADERS_TO_DROP = new Set([
  'authorization',
  'connection',
  'content-length',
  'host',
  'keep-alive',
  'proxy-authenticate',
  'proxy-authorization',
  'te',
  'trailer',
  'transfer-encoding',
  'upgrade',
]);

const RESPONSE_HEADERS_TO_DROP = new Set([
  'connection',
  'content-encoding',
  'content-length',
  'keep-alive',
  'proxy-authenticate',
  'proxy-authorization',
  'te',
  'trailer',
  'transfer-encoding',
  'upgrade',
]);

async function readRequestBody(
  request: IncomingMessage,
): Promise<Buffer | undefined> {
  if (request.method === 'GET' || request.method === 'HEAD') return undefined;
  const chunks: Buffer[] = [];
  for await (const chunk of request) chunks.push(Buffer.from(chunk));
  return chunks.length > 0 ? Buffer.concat(chunks) : undefined;
}

function copyRequestHeaders(
  source: IncomingHttpHeaders,
  accessToken: string,
): Headers {
  const headers = new Headers();
  for (const [name, value] of Object.entries(source)) {
    if (REQUEST_HEADERS_TO_DROP.has(name) || value == null) continue;
    if (Array.isArray(value)) {
      for (const item of value) headers.append(name, item);
    } else {
      headers.set(name, value);
    }
  }
  headers.set('authorization', `Bearer ${accessToken}`);
  return headers;
}

async function forward(options: {
  request: IncomingMessage;
  body: Buffer | undefined;
  upstreamUrl: URL;
  tokenManager: OAuthTokenManager;
  forceRefresh: boolean;
}): Promise<Response> {
  const accessToken = await options.tokenManager.getAccessToken({
    forceRefresh: options.forceRefresh,
  });
  return fetch(options.upstreamUrl, {
    method: options.request.method,
    headers: copyRequestHeaders(options.request.headers, accessToken),
    body: options.body ? new Uint8Array(options.body) : undefined,
    redirect: 'manual',
  });
}

function writeProxyError(response: ServerResponse, error: unknown): void {
  if (response.headersSent) {
    response.destroy(error instanceof Error ? error : undefined);
    return;
  }
  response.statusCode = 502;
  response.setHeader('content-type', 'application/json; charset=utf-8');
  response.end(
    JSON.stringify({
      error: 'trainingload_auth_proxy_failed',
      message: error instanceof Error ? error.message : String(error),
    }),
  );
}

async function proxyRequest(options: {
  request: IncomingMessage;
  response: ServerResponse;
  upstream: URL;
  tokenManager: OAuthTokenManager;
}): Promise<void> {
  const body = await readRequestBody(options.request);
  const target = new URL(options.request.url ?? '/', options.upstream);
  target.protocol = options.upstream.protocol;
  target.host = options.upstream.host;
  target.pathname = options.upstream.pathname;

  let upstreamResponse = await forward({
    request: options.request,
    body,
    upstreamUrl: target,
    tokenManager: options.tokenManager,
    forceRefresh: false,
  });
  if (upstreamResponse.status === 401 && options.tokenManager.renewable) {
    await upstreamResponse.arrayBuffer();
    upstreamResponse = await forward({
      request: options.request,
      body,
      upstreamUrl: target,
      tokenManager: options.tokenManager,
      forceRefresh: true,
    });
  }

  options.response.statusCode = upstreamResponse.status;
  for (const [name, value] of upstreamResponse.headers) {
    if (!RESPONSE_HEADERS_TO_DROP.has(name.toLowerCase())) {
      options.response.setHeader(name, value);
    }
  }
  if (!upstreamResponse.body) {
    options.response.end();
    return;
  }
  Readable.fromWeb(
    upstreamResponse.body as Parameters<typeof Readable.fromWeb>[0],
  ).pipe(options.response);
}

export async function createAuthenticatedMcpProxy(options: {
  upstreamUrl: string;
  tokenManager: OAuthTokenManager;
  host?: string;
  port?: number;
}): Promise<{
  url: string;
  close: () => Promise<void>;
}> {
  const upstream = new URL(options.upstreamUrl);
  const host = options.host ?? '127.0.0.1';
  const port = options.port ?? 0;
  const server = http.createServer((request, response) => {
    void proxyRequest({
      request,
      response,
      upstream,
      tokenManager: options.tokenManager,
    }).catch((error: unknown) => writeProxyError(response, error));
  });

  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, host, resolve);
  });
  const address = server.address() as AddressInfo | null;
  if (!address) {
    server.close();
    throw new Error('Unable to resolve Trainingload.ai auth proxy address.');
  }

  return {
    url: `http://${host}:${address.port}/mcp`,
    close: () =>
      new Promise<void>((resolve, reject) => {
        server.close((error) => (error ? reject(error) : resolve()));
      }),
  };
}
