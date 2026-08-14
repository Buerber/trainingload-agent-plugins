# Trainingload.ai for DeepSeek Harness

DeepSeek Harness's official `@deepseek-ai/dsh-mcp-client` accepts a Streamable HTTP URL and static headers, but it does not currently run an OAuth browser flow. This adapter supplies that missing boundary without duplicating Trainingload.ai tools.

From the repository root:

```bash
corepack enable
pnpm install
pnpm dsh
```

The launcher:

1. discovers Trainingload.ai's protected-resource and authorization-server metadata;
2. dynamically registers a public OAuth client unless `TRAININGLOAD_OAUTH_CLIENT_ID` is set;
3. completes Authorization Code + PKCE in the browser;
4. keeps the rotating refresh token in memory and exposes a loopback-only MCP auth proxy;
5. renews the one-hour access token before expiry or after an upstream `401`;
6. launches the locally installed `@deepseek-ai/dsh@0.1.0-rc.6 web` with `trainingload.cordis.patch.yml`.

For local server testing:

```bash
TRAININGLOAD_MCP_URL=http://localhost:3001/mcp pnpm dsh
```

Use `TRAININGLOAD_UI_LOCALE=en` to request an English authorization page, or `pnpm dsh -- --no-open` when the browser cannot be opened automatically. The TypeScript source is compiled to `dist/` before launch; Harness runs the emitted ESM JavaScript rather than a TypeScript runtime.

## Token lifecycle

The upstream MCP client still receives a static local connection, while the launcher owns OAuth renewal. Refresh tokens are never written to disk. Closing the launcher clears them, so a later launcher run starts a fresh authorization flow. Revoking the application from the Trainingload.ai account page invalidates both current access tokens and refresh tokens.
