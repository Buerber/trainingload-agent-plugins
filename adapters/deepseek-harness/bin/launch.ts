#!/usr/bin/env node
import { spawn } from 'node:child_process';
import { constants } from 'node:fs';
import { access } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  DEFAULT_MCP_URL,
  OAuthTokenManager,
  login,
  refreshAccessToken,
} from '../src/oauth.ts';
import { createAuthenticatedMcpProxy } from '../src/mcp-auth-proxy.ts';

function env(name: string, fallback = ''): string {
  const value = String(process.env[name] ?? '').trim();
  return value || fallback;
}

function positiveInteger(name: string, fallback: number): number {
  const raw = env(name, String(fallback));
  const value = Number(raw);
  if (!Number.isInteger(value) || value <= 0) {
    throw new Error(`${name} must be a positive integer, got "${raw}".`);
  }
  return value;
}

function launch(
  command: string,
  args: string[],
  options: { env: NodeJS.ProcessEnv },
): Promise<number> {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      stdio: 'inherit',
      shell: process.platform === 'win32',
      ...options,
    });
    child.once('error', reject);
    child.once('exit', (code, signal) => {
      if (signal) reject(new Error(`${command} exited from signal ${signal}.`));
      else resolve(code ?? 1);
    });
  });
}

async function findRepositoryRoot(): Promise<string> {
  let current = path.dirname(fileURLToPath(import.meta.url));
  while (true) {
    try {
      await access(path.join(current, 'package.json'), constants.F_OK);
      await access(
        path.join(
          current,
          'adapters/deepseek-harness/trainingload.cordis.patch.yml',
        ),
        constants.F_OK,
      );
      return current;
    } catch {
      const parent = path.dirname(current);
      if (parent === current) {
        throw new Error('无法定位 trainingload-agent-plugins 仓库根目录。');
      }
      current = parent;
    }
  }
}

async function openBrowser(url: string): Promise<void> {
  console.log(`\n请在浏览器完成 Trainingload.ai 授权：\n${url}\n`);
  if (process.argv.includes('--no-open')) return;

  const command =
    process.platform === 'darwin'
      ? 'open'
      : process.platform === 'win32'
        ? 'cmd'
        : 'xdg-open';
  const args = process.platform === 'win32' ? ['/c', 'start', '', url] : [url];
  const child = spawn(command, args, { detached: true, stdio: 'ignore' });
  child.on('error', () => {
    console.warn('无法自动打开浏览器，请手动访问上面的地址。');
  });
  child.unref();
}

async function main(): Promise<void> {
  if (process.argv.includes('--help')) {
    console.log(`Trainingload.ai + DeepSeek Harness launcher

Usage:
  pnpm dsh
  pnpm dsh -- --port 8080
  pnpm dsh -- --no-open

Environment:
  TRAININGLOAD_MCP_URL=${DEFAULT_MCP_URL}
  TRAININGLOAD_UI_LOCALE=zh
  TRAININGLOAD_OAUTH_CLIENT_ID=<optional pre-registered public client>
  TRAININGLOAD_OAUTH_CALLBACK_PORT=8787
  TRAININGLOAD_OAUTH_TIMEOUT_MS=300000
`);
    return;
  }

  const appArgs = process.argv
    .slice(2)
    .filter((argument) => argument !== '--' && argument !== '--no-open');
  const mcpUrl = env('TRAININGLOAD_MCP_URL', DEFAULT_MCP_URL).replace(
    /\/+$/,
    '',
  );

  console.log(`正在连接 ${mcpUrl}`);
  const authorization = await login({
    resource: mcpUrl,
    locale: env('TRAININGLOAD_UI_LOCALE', 'zh'),
    port: positiveInteger('TRAININGLOAD_OAUTH_CALLBACK_PORT', 8787),
    timeoutMs: positiveInteger('TRAININGLOAD_OAUTH_TIMEOUT_MS', 300_000),
    clientId: env('TRAININGLOAD_OAUTH_CLIENT_ID') || undefined,
    openBrowser,
  });

  const { tokens, oauth } = authorization;
  const tokenManager = new OAuthTokenManager({
    tokens,
    refresh: (refreshToken) =>
      refreshAccessToken({
        tokenEndpoint: oauth.tokenEndpoint,
        clientId: oauth.clientId,
        refreshToken,
        resource: oauth.resource,
      }),
  });
  const repositoryRoot = await findRepositoryRoot();
  const patchPath = path.join(
    repositoryRoot,
    'adapters/deepseek-harness/trainingload.cordis.patch.yml',
  );
  const dshPath = path.join(
    repositoryRoot,
    'node_modules/.bin',
    process.platform === 'win32' ? 'dsh.cmd' : 'dsh',
  );
  try {
    await access(
      dshPath,
      process.platform === 'win32' ? constants.F_OK : constants.X_OK,
    );
  } catch {
    throw new Error(
      '未找到本地 DeepSeek Harness。请先在仓库根目录运行 pnpm install，再重新执行 pnpm dsh。',
    );
  }

  const proxy = await createAuthenticatedMcpProxy({
    upstreamUrl: mcpUrl,
    tokenManager,
  });

  console.log(
    `授权成功，正在启动 DeepSeek Harness（access token 约 ${tokens.expires_in ?? 3600} 秒后自动续期）…`,
  );

  try {
    const exitCode = await launch(
      dshPath,
      ['web', '--patch', patchPath, ...appArgs],
      {
        env: {
          ...process.env,
          TRAININGLOAD_MCP_URL: proxy.url,
          TRAININGLOAD_ACCESS_TOKEN: tokens.access_token,
        },
      },
    );
    process.exitCode = exitCode;
  } finally {
    await proxy.close();
  }
}

main().catch((error: unknown) => {
  console.error(`\n启动失败：${error instanceof Error ? error.message : error}`);
  process.exitCode = 1;
});
