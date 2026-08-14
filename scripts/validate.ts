import assert from 'node:assert/strict';
import { access, readFile } from 'node:fs/promises';

type PluginManifest = {
  name: string;
  version: string;
  mcpServers: string;
};

type McpConfiguration = {
  mcpServers: {
    trainingload: {
      type: string;
      url: string;
      scopes: string[];
    };
  };
};

type Marketplace = {
  plugins: Array<{
    name: string;
    source: { path: string };
    policy: { authentication: string };
  }>;
};

type PackageManifest = {
  packageManager: string;
  scripts: Record<string, string>;
  pnpm?: { onlyBuiltDependencies?: string[] };
};

const root = new URL('../', import.meta.url);

async function readJson<T>(path: string): Promise<T> {
  return JSON.parse(await readFile(new URL(path, root), 'utf8')) as T;
}

const plugin = await readJson<PluginManifest>(
  'plugins/trainingload/.codex-plugin/plugin.json',
);
const mcp = await readJson<McpConfiguration>(
  'plugins/trainingload/.mcp.json',
);
const marketplace = await readJson<Marketplace>(
  '.agents/plugins/marketplace.json',
);
const packageManifest = await readJson<PackageManifest>('package.json');

assert.equal(plugin.name, 'trainingload');
assert.match(
  plugin.version,
  /^\d+\.\d+\.\d+(?:-[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?(?:\+[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?$/,
);
assert.equal(plugin.mcpServers, './.mcp.json');
assert.equal(mcp.mcpServers.trainingload.type, 'http');
assert.equal(
  mcp.mcpServers.trainingload.url,
  'https://api.trainingload.ai/mcp',
);
assert.deepEqual(mcp.mcpServers.trainingload.scopes, [
  'openid',
  'profile',
  'email',
  'offline_access',
  'profile:read',
  'activity:read',
]);
assert.equal(marketplace.plugins.length, 1);
const marketplacePlugin = marketplace.plugins[0];
assert.ok(marketplacePlugin);
assert.equal(marketplacePlugin.name, plugin.name);
assert.equal(
  marketplacePlugin.source.path,
  './plugins/trainingload',
);
assert.equal(marketplacePlugin.policy.authentication, 'ON_USE');
assert.match(packageManifest.packageManager, /^pnpm@10\./);
assert.match(packageManifest.scripts.dsh ?? '', /dist\/.+launch\.js$/);
assert.deepEqual(packageManifest.pnpm?.onlyBuiltDependencies, [
  '@deepseek-ai/dsh-subprocess-local',
  'koffi',
  'node-pty',
  'protobufjs',
]);

await access(new URL('plugins/trainingload/skills/trainingload/SKILL.md', root));
await access(
  new URL('adapters/deepseek-harness/trainingload.cordis.patch.yml', root),
);
await access(new URL('adapters/deepseek-harness/bin/launch.ts', root));
await assert.rejects(access(new URL('package-lock.json', root)));

console.log('Repository manifests: OK');
