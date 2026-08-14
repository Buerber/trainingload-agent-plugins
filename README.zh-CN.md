# Trainingload.ai Agent Plugins

这是 Trainingload.ai 面向 AI Agent Host 的独立开源接入仓库，首批支持 Codex 和 DeepSeek Harness。

仓库坚持“薄适配层”原则：训练业务逻辑、权限判断、数据最小化和 MCP tool 行为仍由 `https://api.trainingload.ai/mcp` 统一负责。Host adapter 固定同一组最小权限 OAuth scope，确保 Codex 与 DeepSeek Harness 只申请读取数据所需的权限。

## Codex

仓库级 marketplace 位于 `.agents/plugins/marketplace.json`，插件位于 `plugins/trainingload`。

本地开发安装：

```bash
codex plugin marketplace add .
codex plugin add trainingload@trainingload-agent-plugins
```

首次调用 Trainingload.ai tool 时，Codex 会根据远程 MCP 的 challenge 和 metadata 发起 OAuth 授权，并明确申请 `openid profile email offline_access profile:read activity:read`。之后由 Codex Host 安全保存并轮换 refresh token，不需要每小时重新授权。

仓库提交的插件固定指向生产端点。生产路由部署前，本地开发可以临时把 `plugins/trainingload/.mcp.json` 改为 `http://localhost:3001/mcp`，重新安装本地插件；提交前必须恢复生产地址。

## DeepSeek Harness

需要 Node.js 22.19 或更高版本：

```bash
corepack enable
pnpm install
pnpm dsh
```

启动器会完成 OAuth Authorization Code + PKCE，refresh token 只保存在启动器内存中，不会落盘。启动器通过 loopback 认证代理为官方 `@deepseek-ai/dsh-mcp-client` 注入并自动续期 access token。

适配器、测试和仓库脚本均使用严格 TypeScript。`pnpm dsh` 会先编译到 `dist/`，再执行编译后的 ESM JavaScript；正式运行不依赖 TypeScript runtime。

本地联调：

```bash
TRAININGLOAD_MCP_URL=http://localhost:3001/mcp pnpm dsh
```

access token 默认约 1 小时，refresh token 默认约 30 天并在每次刷新时轮换。关闭启动器后内存中的 refresh token 会被清除；重新启动时需要再次授权。用户也可以在 Trainingload.ai 账户页的“已授权应用”中随时撤销访问。

## 当前数据能力

- 去标识化运动员训练档案；
- 支持筛选的活动摘要，每次最多 20 条。

工具不会返回姓名、邮箱、原始传感器流或精确轨迹。

## 验证

```bash
pnpm check

# 生产发布门禁
pnpm preflight

# 本地服务门禁
TRAININGLOAD_MCP_URL=http://localhost:3001/mcp pnpm preflight
```

## License

MIT
