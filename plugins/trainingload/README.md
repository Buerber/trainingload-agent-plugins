# Trainingload.ai for Codex

This plugin connects Codex to the remote Trainingload.ai MCP endpoint at `https://api.trainingload.ai/mcp`.

Codex performs OAuth discovery from the MCP challenge, opens the Trainingload.ai authorization flow, and requests only `openid profile email offline_access profile:read activity:read`. Codex stores the refresh token in its host credential storage and renews expired access tokens without asking the user to authorize every hour.

Current tools:

- `get_athlete_profile`
- `list_activities`

The MCP server intentionally returns reduced training summaries instead of identity fields, raw sensor streams, or precise routes.
