# Contributing

Issues and pull requests are welcome.

Before submitting a change:

```bash
corepack enable
pnpm install
pnpm check
```

Keep agent integrations thin: business rules, authorization, scopes, and data minimization belong in the Trainingload.ai MCP server. Adapters in this repository should only describe or transport those capabilities.
