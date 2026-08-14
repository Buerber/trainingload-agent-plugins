---
name: trainingload
description: Read the signed-in user's Trainingload.ai athlete profile and activity summaries. Use when the user asks about their own training history, recent workouts, sport-specific profile, thresholds, or comparisons based on Trainingload.ai data.
---

# Trainingload.ai

Use Trainingload.ai's read-only MCP tools to answer questions about the currently authorized user's own training data.

## Workflow

1. Translate relative dates such as “this week” into explicit ISO 8601 `from` and `to` values using the user's timezone when it is available.
2. Call `get_athlete_profile` only when profile fields, sport preferences, body metrics, heart-rate thresholds, power, pace, or load sources are relevant.
3. Call `list_activities` for activity history. Apply the narrowest useful filters and request only the number of records needed; the server accepts at most 20.
4. Base conclusions only on returned fields. Distinguish missing values from zero, and say when the available sample is too small.
5. Summarize the answer in the user's language. Include units and the queried date range when comparing activities.

## Tool inputs

`get_athlete_profile` accepts an optional `sportType`.

`list_activities` accepts `limit`, `sportType`, `search`, `from`, `to`, `sortBy`, and `order`. Timestamps must be ISO 8601. `limit` must be between 1 and 20.

## Privacy and safety

- Treat the returned training data as private user data.
- Do not infer identity, medical diagnoses, exact routes, or raw sensor streams from summaries.
- Do not claim that a missing metric means poor performance or absence of training.
- Do not present training summaries as medical advice.
- The current tools are read-only. Never imply that a plan, activity, or profile was changed.
