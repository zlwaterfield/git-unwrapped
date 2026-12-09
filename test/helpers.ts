import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { afterAll } from 'vitest';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

export interface FakeCommit {
  date: string;
  subject: string;
  author?: [string, string];
  files?: Record<string, string>;
  trailers?: string[];
}

const made: string[] = [];
afterAll(() => {
  for (const dir of made) rmSync(dir, { recursive: true, force: true });
});

/** Builds a throwaway repo with commits at fixed author dates. */
export function makeRepo(commits: FakeCommit[]): string {
  const dir = mkdtempSync(join(tmpdir(), 'git-wrapped-test-'));
  made.push(dir);
  const git = (args: string[], env: Record<string, string> = {}) =>
    execFileSync('git', args, { cwd: dir, env: { ...process.env, ...env }, stdio: 'pipe' });
  git(['init', '-q', '-b', 'main']);
  git(['config', 'user.name', 'Ada Lovelace']);
  git(['config', 'user.email', 'ada@example.com']);
  git(['config', 'commit.gpgsign', 'false']);
  commits.forEach((c, i) => {
    for (const [path, content] of Object.entries(c.files ?? { [`file${i}.ts`]: `export const x${i} = ${i};\n` })) {
      mkdirSync(dirname(join(dir, path)), { recursive: true });
      writeFileSync(join(dir, path), content);
    }
    git(['add', '-A']);
    const [name, email] = c.author ?? ['Ada Lovelace', 'ada@example.com'];
    const message = [c.subject, ...(c.trailers?.length ? ['', ...c.trailers] : [])].join('\n');
    git(['commit', '-q', '--allow-empty', '-m', message], {
      GIT_AUTHOR_NAME: name,
      GIT_AUTHOR_EMAIL: email,
      GIT_AUTHOR_DATE: c.date,
      GIT_COMMITTER_DATE: c.date,
    });
  });
  return dir;
}
