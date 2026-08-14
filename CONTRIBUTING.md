# Contributing

Issues and pull requests are welcome.

Before submitting a change:

```bash
corepack enable
pnpm install
pnpm check
```

Keep agent integrations thin: business rules, authorization enforcement, and data minimization belong in the Trainingload.ai MCP server. Adapters may pin a documented least-privilege scope subset when the host requires explicit OAuth configuration, but must not broaden the server's declared capabilities.
