import { chmodSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

export interface Config {
  apiKey?: string;
  consented?: boolean;
  askedForKey?: boolean;
  model?: string;
}

export const configDir = () => join(process.env.XDG_CONFIG_HOME || join(homedir(), '.config'), 'git-wrapped');
export const cacheDir = () => join(process.env.XDG_CACHE_HOME || join(homedir(), '.cache'), 'git-wrapped');
const configPath = () => join(configDir(), 'config.json');

export function readConfig(): Config {
  try {
    return JSON.parse(readFileSync(configPath(), 'utf8')) as Config;
  } catch {
    return {};
  }
}

export function writeConfig(patch: Partial<Config>) {
  const next = { ...readConfig(), ...patch };
  mkdirSync(configDir(), { recursive: true, mode: 0o700 });
  writeFileSync(configPath(), `${JSON.stringify(next, null, 2)}\n`, { mode: 0o600 });
  chmodSync(configPath(), 0o600);
}

export function forgetKey(): boolean {
  const config = readConfig();
  if (!config.apiKey) return false;
  delete config.apiKey;
  if (Object.keys(config).length === 0) rmSync(configPath(), { force: true });
  else writeConfig({ ...config, apiKey: undefined });
  return true;
}

export type KeySource = 'env' | 'config' | 'profile' | null;

/** Where Anthropic credentials will come from, without making a request. */
export function keySource(): KeySource {
  if (process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN) return 'env';
  if (readConfig().apiKey) return 'config';
  if (process.env.ANTHROPIC_PROFILE || existsSync(join(homedir(), '.config', 'anthropic'))) return 'profile';
  return null;
}
