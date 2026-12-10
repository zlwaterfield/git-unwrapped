import { execFile } from 'node:child_process';
import { readdirSync, statSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { promisify } from 'node:util';
import type { Commit, Identity } from './types.js';

const run = promisify(execFile);
const MAX_BUFFER = 1024 * 1024 * 1024;

async function git(args: string[], cwd?: string): Promise<string> {
  const { stdout } = await run('git', args, { cwd, maxBuffer: MAX_BUFFER, encoding: 'utf8' });
  return stdout;
}

async function gitOrEmpty(args: string[], cwd?: string): Promise<string> {
  try {
    return (await git(args, cwd)).trim();
  } catch {
    return '';
  }
}

export async function hasGit(): Promise<boolean> {
  return (await gitOrEmpty(['--version'])) !== '';
}

export async function repoRoot(dir: string): Promise<string | null> {
  return (await gitOrEmpty(['rev-parse', '--show-toplevel'], dir)) || null;
}

const SKIP_DIRS = new Set(['node_modules', '.git', 'vendor', 'dist', 'build', 'target', '.cache', 'Library']);

/** Finds git repositories under `dir`, without descending into one once found. */
export function findRepos(dir: string, depth = 3): string[] {
  const found: string[] = [];
  const walk = (current: string, level: number) => {
    let entries;
    try {
      entries = readdirSync(current, { withFileTypes: true });
    } catch {
      return;
    }
    if (entries.some((e) => e.name === '.git')) {
      found.push(current);
      return;
    }
    if (level >= depth) return;
    for (const entry of entries) {
      if (!entry.isDirectory() || entry.name.startsWith('.') || SKIP_DIRS.has(entry.name)) continue;
      walk(join(current, entry.name), level + 1);
    }
  };
  walk(resolve(dir), 0);
  return found;
}

export async function detectIdentity(cwd: string, extraAuthors: string[]): Promise<Identity> {
  const name = await gitOrEmpty(['config', 'user.name'], cwd);
  const email = await gitOrEmpty(['config', 'user.email'], cwd);
  const emails = [email, ...extraAuthors.filter((a) => a.includes('@'))].filter(Boolean);
  const names = extraAuthors.filter((a) => !a.includes('@'));
  return { name: names[0] ?? name, emails: [...new Set(emails.map((e) => e.toLowerCase()))] };
}

export async function repoName(dir: string): Promise<string> {
  const remote = await gitOrEmpty(['remote', 'get-url', 'origin'], dir);
  const match = remote.match(/[:/]([^/:]+\/[^/]+?)(?:\.git)?$/);
  return match?.[1] ?? basename(dir);
}

const escapeRegex = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const FIELD = '\x1f';
const RECORD = '\x1e';
const TRAILER = '\x1d';
const FORMAT = ['%x1e%H', '%aN', '%aE', '%ad', '%s', '%b', '%(trailers:key=Co-authored-by,valueonly,separator=%x1d)', ''].join(
  '%x1f',
);

/** Destination path of a numstat entry, which may be a rename like `src/{a => b}/c.ts`. */
export function numstatPath(raw: string): string {
  const braced = raw.replace(/\{[^{}]*? => ([^{}]*?)\}/g, '$1').replace(/\/\//g, '/');
  const arrow = braced.indexOf(' => ');
  return arrow === -1 ? braced : braced.slice(arrow + 4);
}

export function parseLog(output: string, repo: string): Commit[] {
  const commits: Commit[] = [];
  for (const record of output.split(RECORD)) {
    if (!record.trim()) continue;
    const parts = record.split(FIELD);
    if (parts.length < 8) continue;
    const [hash = '', author = '', email = '', date = '', subject = '', body = '', trailers = '', numstat = ''] = parts;
    const files: Commit['files'] = [];
    let additions = 0;
    let deletions = 0;
    for (const line of numstat.split('\n')) {
      const m = line.match(/^(\d+|-)\t(\d+|-)\t(.+)$/);
      if (!m) continue;
      const add = m[1] === '-' ? 0 : Number(m[1]);
      const del = m[2] === '-' ? 0 : Number(m[2]);
      files.push({ path: numstatPath(m[3] ?? ''), additions: add, deletions: del });
      additions += add;
      deletions += del;
    }
    commits.push({
      hash,
      repo,
      author,
      email: email.toLowerCase(),
      date,
      subject: subject.trim(),
      body: body.trim(),
      coAuthors: trailers
        .split(TRAILER)
        .map((t) => t.trim())
        .filter(Boolean),
      additions,
      deletions,
      files,
    });
  }
  return commits;
}

export interface CollectOptions {
  year: number;
  /** Inclusive day bounds, YYYY-MM-DD. */
  since?: string;
  until?: string;
  identity: Identity;
  allBranches: boolean;
}

export async function collectCommits(dir: string, options: CollectOptions): Promise<Commit[]> {
  const { year, identity } = options;
  const patterns = [...identity.emails, identity.name].filter(Boolean).map(escapeRegex);
  if (patterns.length === 0) return [];
  const args = [
    'log',
    options.allBranches ? '--all' : 'HEAD',
    '--no-merges',
    '--use-mailmap',
    '--regexp-ignore-case',
    '--date=iso-strict',
    `--since=${year - 1}-12-30T00:00:00`,
    `--until=${year + 1}-01-02T23:59:59`,
    `--format=${FORMAT}`,
    '--numstat',
    ...patterns.map((p) => `--author=${p}`),
  ];
  let output: string;
  try {
    output = await git(args, dir);
  } catch {
    return [];
  }
  const name = await repoName(dir);
  const { since = `${year}-01-01`, until = `${year}-12-31` } = options;
  return parseLog(output, name).filter((c) => {
    const day = c.date.slice(0, 10);
    return day >= since && day <= until;
  });
}

/** Top authors in a repo for the year, to help someone whose identity matched nothing. */
export async function topAuthors(dir: string, year: number): Promise<string[]> {
  const out = await gitOrEmpty(
    ['shortlog', '-sne', '--no-merges', `--since=${year}-01-01`, `--until=${year + 1}-01-01`, 'HEAD'],
    dir,
  );
  return out
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
    .slice(0, 5);
}

export function isDirectory(path: string): boolean {
  try {
    return statSync(path).isDirectory();
  } catch {
    return false;
  }
}
