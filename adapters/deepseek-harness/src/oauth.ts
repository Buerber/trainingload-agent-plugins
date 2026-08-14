import crypto from 'node:crypto';
import http from 'node:http';

export const DEFAULT_MCP_URL = 'https://api.trainingload.ai/mcp';
export const DEFAULT_SCOPE =
  'openid profile email offline_access profile:read activity:read';

type JsonRecord = Record<string, unknown>;

export type OAuthTokenSet = JsonRecord & {
  access_token: string;
  refresh_token?: string;
  expires_in?: number;
};

type OAuthDiscovery = {
  issuer: string;
  authorizationEndpoint: string;
  tokenEndpoint: string;
  registrationEndpoint: string;
};

type OAuthLoginResult = {
  tokens: OAuthTokenSet;
  oauth: {
    tokenEndpoint: string;
    clientId: string;
    resource: string;
  };
};

type LoginOptions = {
  resource?: string;
  scope?: string;
  locale?: string;
  port?: number;
  timeoutMs?: number;
  clientId?: string;
  openBrowser: (url: string) => Promise<void> | void;
};

function trimTrailingSlash(value: string): string {
  return value.replace(/\/+$/, '');
}

function base64Url(value: Uint8Array): string {
  return Buffer.from(value).toString('base64url');
}

function requireString(
  object: JsonRecord,
  field: string,
  label: string,
): string {
  const value = object[field];
  if (typeof value !== 'string' || !value) {
    throw new Error(`${label} is missing string field "${field}".`);
  }
  return value;
}

function parseTokenSet(body: JsonRecord, label: string): OAuthTokenSet {
  const accessToken = requireString(body, 'access_token', label);
  const refreshToken = body.refresh_token;
  const expiresIn = body.expires_in;
  return {
    ...body,
    access_token: accessToken,
    ...(typeof refreshToken === 'string'
      ? { refresh_token: refreshToken }
      : {}),
    ...(typeof expiresIn === 'number' && Number.isFinite(expiresIn)
      ? { expires_in: expiresIn }
      : {}),
  };
}

function tokenLifetimeMilliseconds(tokens: OAuthTokenSet): number {
  const seconds = tokens.expires_in ?? 3600;
  return Math.max(0, seconds) * 1000;
}

export function createPkce(): { verifier: string; challenge: string } {
  const verifier = base64Url(crypto.randomBytes(48));
  const challenge = base64Url(
    crypto.createHash('sha256').update(verifier).digest(),
  );
  return { verifier, challenge };
}

export function protectedResourceMetadataUrl(resource: string): string {
  const url = new URL(resource);
  const path = url.pathname === '/' ? '' : url.pathname.replace(/\/$/, '');
  return `${url.origin}/.well-known/oauth-protected-resource${path}`;
}

export function authorizationServerMetadataUrl(issuer: string): string {
  const url = new URL(issuer);
  const path = url.pathname === '/' ? '' : url.pathname.replace(/\/$/, '');
  return `${url.origin}/.well-known/oauth-authorization-server${path}`;
}

async function requestJson(
  url: string | URL,
  options: RequestInit = {},
): Promise<JsonRecord> {
  const response = await fetch(url, options);
  const text = await response.text();
  let body: unknown;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    body = text;
  }

  if (!response.ok) {
    throw new Error(
      `HTTP ${response.status} from ${url.toString()}\n${
        typeof body === 'string' ? body : JSON.stringify(body, null, 2)
      }`,
    );
  }
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new Error(`Expected a JSON object from ${url.toString()}.`);
  }
  return body as JsonRecord;
}

export async function discoverOAuth(resource: string): Promise<OAuthDiscovery> {
  const protectedResource = await requestJson(
    protectedResourceMetadataUrl(resource),
  );
  if (protectedResource.resource !== resource) {
    throw new Error(
      `Protected resource mismatch: expected ${resource}, got ${String(protectedResource.resource)}.`,
    );
  }
  const authorizationServers = protectedResource.authorization_servers;
  const issuer = Array.isArray(authorizationServers)
    ? authorizationServers[0]
    : undefined;
  if (typeof issuer !== 'string' || !issuer) {
    throw new Error('Protected-resource metadata has no authorization server.');
  }

  const authorizationServer = await requestJson(
    authorizationServerMetadataUrl(issuer),
  );
  const challengeMethods =
    authorizationServer.code_challenge_methods_supported;
  if (!Array.isArray(challengeMethods) || !challengeMethods.includes('S256')) {
    throw new Error('Authorization server does not advertise PKCE S256.');
  }

  return {
    issuer,
    authorizationEndpoint: requireString(
      authorizationServer,
      'authorization_endpoint',
      'Authorization-server metadata',
    ),
    tokenEndpoint: requireString(
      authorizationServer,
      'token_endpoint',
      'Authorization-server metadata',
    ),
    registrationEndpoint: requireString(
      authorizationServer,
      'registration_endpoint',
      'Authorization-server metadata',
    ),
  };
}

export async function registerPublicClient(options: {
  registrationEndpoint: string;
  callbackUrl: string;
  scope: string;
}): Promise<JsonRecord> {
  return requestJson(options.registrationEndpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      client_name: 'Trainingload.ai for DeepSeek Harness',
      redirect_uris: [options.callbackUrl],
      scope: options.scope,
      token_endpoint_auth_method: 'none',
      grant_types: ['authorization_code', 'refresh_token'],
      response_types: ['code'],
      type: 'native',
    }),
  });
}

export async function exchangeAuthorizationCode(options: {
  tokenEndpoint: string;
  clientId: string;
  code: string;
  verifier: string;
  callbackUrl: string;
  resource: string;
}): Promise<OAuthTokenSet> {
  const body = await requestJson(options.tokenEndpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'authorization_code',
      code: options.code,
      redirect_uri: options.callbackUrl,
      client_id: options.clientId,
      code_verifier: options.verifier,
      resource: options.resource,
    }),
  });
  return parseTokenSet(body, 'Token response');
}

export async function refreshAccessToken(options: {
  tokenEndpoint: string;
  clientId: string;
  refreshToken: string;
  resource: string;
}): Promise<OAuthTokenSet> {
  const body = await requestJson(options.tokenEndpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'refresh_token',
      refresh_token: options.refreshToken,
      client_id: options.clientId,
      resource: options.resource,
    }),
  });
  return parseTokenSet(body, 'Refresh token response');
}

export class OAuthTokenManager {
  readonly #refresh: (refreshToken: string) => Promise<OAuthTokenSet>;
  readonly #now: () => number;
  #tokens: OAuthTokenSet;
  #expiresAt: number;
  #refreshing: Promise<string> | null = null;

  constructor(options: {
    tokens: OAuthTokenSet;
    refresh: (refreshToken: string) => Promise<OAuthTokenSet>;
    now?: () => number;
  }) {
    this.#tokens = { ...options.tokens };
    this.#refresh = options.refresh;
    this.#now = options.now ?? (() => Date.now());
    this.#expiresAt = this.#now() + tokenLifetimeMilliseconds(this.#tokens);
  }

  get renewable(): boolean {
    return Boolean(this.#tokens.refresh_token);
  }

  async getAccessToken(
    options: { forceRefresh?: boolean } = {},
  ): Promise<string> {
    const shouldRefresh =
      options.forceRefresh === true || this.#now() >= this.#expiresAt - 60_000;
    if (!shouldRefresh) return this.#tokens.access_token;

    const refreshToken = this.#tokens.refresh_token;
    if (!refreshToken) {
      throw new Error(
        'Trainingload.ai authorization expired without a refresh token. Run the launcher again to authorize.',
      );
    }

    if (!this.#refreshing) {
      this.#refreshing = this.#refresh(refreshToken)
        .then((nextTokens) => {
          this.#tokens = {
            ...nextTokens,
            refresh_token: nextTokens.refresh_token ?? refreshToken,
          };
          this.#expiresAt =
            this.#now() + tokenLifetimeMilliseconds(this.#tokens);
          return this.#tokens.access_token;
        })
        .finally(() => {
          this.#refreshing = null;
        });
    }
    return this.#refreshing;
  }
}

export async function startCallbackServer(options: {
  port: number;
  path?: string;
  state: string;
  timeoutMs?: number;
}): Promise<{
  waitForCallback: () => Promise<{ code: string }>;
  close: () => void;
}> {
  const path = options.path ?? '/oauth/callback';
  const timeoutMs = options.timeoutMs ?? 300_000;
  let resolveCallback!: (value: { code: string }) => void;
  let rejectCallback!: (reason: Error) => void;
  let settled = false;

  const callback = new Promise<{ code: string }>((resolve, reject) => {
    resolveCallback = resolve;
    rejectCallback = reject;
  });

  const settle = <T>(handler: (value: T) => void, value: T): void => {
    if (settled) return;
    settled = true;
    handler(value);
  };

  const server = http.createServer((request, response) => {
    const url = new URL(
      request.url ?? '/',
      `http://127.0.0.1:${options.port}`,
    );
    if (url.pathname !== path) {
      response.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      response.end('Not found');
      return;
    }

    const oauthError = url.searchParams.get('error');
    if (oauthError) {
      const description = url.searchParams.get('error_description') ?? '';
      response.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
      response.end(`OAuth error: ${oauthError}\n${description}`);
      settle(
        rejectCallback,
        new Error(`OAuth error: ${oauthError} ${description}`),
      );
      return;
    }

    if (url.searchParams.get('state') !== options.state) {
      response.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
      response.end('OAuth state mismatch.');
      settle(rejectCallback, new Error('OAuth state mismatch.'));
      return;
    }

    const code = url.searchParams.get('code');
    if (!code) {
      response.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
      response.end('Missing authorization code.');
      settle(rejectCallback, new Error('Missing authorization code.'));
      return;
    }

    response.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    response.end(
      '<!doctype html><html><body style="font-family:system-ui;padding:32px"><h1>Trainingload.ai 已授权</h1><p>可以关闭此页面，返回 DeepSeek Harness。</p></body></html>',
    );
    settle(resolveCallback, { code });
  });

  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(options.port, '127.0.0.1', resolve);
  });

  const timer = setTimeout(() => {
    settle(
      rejectCallback,
      new Error(`Timed out waiting for OAuth callback after ${timeoutMs} ms.`),
    );
  }, timeoutMs);

  return {
    waitForCallback: () => callback,
    close: () => {
      clearTimeout(timer);
      server.close();
    },
  };
}

export function createAuthorizationUrl(options: {
  authorizationEndpoint: string;
  clientId: string;
  callbackUrl: string;
  scope: string;
  state: string;
  challenge: string;
  resource: string;
  locale?: string;
}): URL {
  const url = new URL(options.authorizationEndpoint);
  url.searchParams.set('response_type', 'code');
  url.searchParams.set('client_id', options.clientId);
  url.searchParams.set('redirect_uri', options.callbackUrl);
  url.searchParams.set('scope', options.scope);
  url.searchParams.set('state', options.state);
  url.searchParams.set('code_challenge', options.challenge);
  url.searchParams.set('code_challenge_method', 'S256');
  url.searchParams.set('resource', options.resource);
  url.searchParams.set('prompt', 'consent');
  if (options.locale) url.searchParams.set('ui_locales', options.locale);
  return url;
}

export async function login(options: LoginOptions): Promise<OAuthLoginResult> {
  const resource = options.resource ?? DEFAULT_MCP_URL;
  const scope = options.scope ?? DEFAULT_SCOPE;
  const locale = options.locale ?? 'zh';
  const port = options.port ?? 8787;
  const timeoutMs = options.timeoutMs ?? 300_000;
  const normalizedResource = trimTrailingSlash(resource);
  const callbackPath = '/oauth/callback';
  const callbackUrl = `http://127.0.0.1:${port}${callbackPath}`;
  const oauth = await discoverOAuth(normalizedResource);
  const client = options.clientId
    ? { client_id: options.clientId }
    : await registerPublicClient({
        registrationEndpoint: oauth.registrationEndpoint,
        callbackUrl,
        scope,
      });

  const clientId = requireString(client, 'client_id', 'OAuth client');
  const state = base64Url(crypto.randomBytes(24));
  const { verifier, challenge } = createPkce();
  const callbackServer = await startCallbackServer({
    port,
    path: callbackPath,
    state,
    timeoutMs,
  });
  const authorizationUrl = createAuthorizationUrl({
    authorizationEndpoint: oauth.authorizationEndpoint,
    clientId,
    callbackUrl,
    scope,
    state,
    challenge,
    resource: normalizedResource,
    locale,
  });

  try {
    await options.openBrowser(authorizationUrl.toString());
    const { code } = await callbackServer.waitForCallback();
    const tokens = await exchangeAuthorizationCode({
      tokenEndpoint: oauth.tokenEndpoint,
      clientId,
      code,
      verifier,
      callbackUrl,
      resource: normalizedResource,
    });
    return {
      tokens,
      oauth: {
        tokenEndpoint: oauth.tokenEndpoint,
        clientId,
        resource: normalizedResource,
      },
    };
  } finally {
    callbackServer.close();
  }
}
