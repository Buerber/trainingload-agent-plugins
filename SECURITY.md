# Security

Please do not open public issues for credential exposure, authorization bypasses, or private training-data leaks. Use this repository's GitHub **Report a vulnerability** flow so maintainers can respond privately.

This repository must never contain OAuth access tokens, refresh tokens, client secrets, session cookies, or exported athlete data. The DeepSeek Harness launcher keeps its access token only in the child process environment and does not persist it.
