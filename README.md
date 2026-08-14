# Trainingload.ai Agent Plugins

Open-source, thin client integrations that connect AI agent hosts to Trainingload.ai's single remote MCP endpoint.

This repository deliberately contains no Trainingload.ai business logic. Authorization, data minimization, and tool behavior remain server-owned at `https://api.trainingload.ai/mcp`. Host adapters pin the same least-privilege OAuth scope subset so Codex and DeepSeek Harness request only the read access they need.

## Integrations

### Codex

The repository includes a Codex marketplace at `.agents/plugins/marketplace.json` and the `trainingload` plugin under `plugins/trainingload`.

For local development:

```bash
codex plugin marketplace add .
codex plugin add trainingload@trainingload-agent-plugins
```

On first use, Codex discovers OAuth from the remote MCP endpoint and asks the user to authorize Trainingload.ai. The plugin explicitly requests `openid profile email offline_access profile:read activity:read`; the host renews the one-hour access token with a rotating refresh token.

The committed plugin targets the production endpoint. Before that route is deployed, local development can temporarily change `plugins/trainingload/.mcp.json` to `http://localhost:3001/mcp`, reinstall the local plugin, and restore the file before committing.

### DeepSeek Harness

Requires Node.js 22.19 or later.

```bash
corepack enable
pnpm install
pnpm dsh
```

The launcher completes OAuth Authorization Code + PKCE, keeps the rotating refresh token in memory, and starts the pinned DeepSeek Harness developer-preview release with the Trainingload.ai MCP patch. A loopback auth proxy renews the one-hour access token without restarting Harness.

The adapter, tests, and repository scripts are written in strict TypeScript. `pnpm dsh` compiles them to `dist/` and runs the emitted ESM JavaScript, so the launcher does not depend on a TypeScript runtime in production.

## Available data

- privacy-reduced athlete training profile;
- filtered activity summaries, up to 20 per query.

Identity fields, raw sensor streams, and precise routes are not exposed by these tools.

## Development

```bash
pnpm check

# Production release gate
pnpm preflight

# Local server preflight
TRAININGLOAD_MCP_URL=http://localhost:3001/mcp pnpm preflight
```

## License

MIT
