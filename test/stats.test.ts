import { describe, expect, it } from 'vitest';
import { collectCommits, detectIdentity, numstatPath } from '../src/git.js';
import { computeStats, ruleStory } from '../src/stats.js';
import { makeRepo } from './helpers.js';

const ada = { name: 'Ada Lovelace', emails: ['ada@example.com'] };

describe('collectCommits', () => {
  it('keeps only your commits from the requested year, in your local time', async () => {
    const dir = makeRepo([
      { date: '2025-12-31T23:30:00-08:00', subject: 'feat: last year' },
      { date: '2026-01-01T00:10:00+09:00', subject: 'feat: first of the year' },
      { date: '2026-03-04T23:15:00-05:00', subject: 'fix: late night', author: ['Bob', 'bob@example.com'] },
      { date: '2026-03-05T23:15:00-05:00', subject: 'fix: late night for real' },
    ]);

    const commits = await collectCommits(dir, { year: 2026, identity: ada, allBranches: false });

    expect(commits.map((c) => c.subject).sort()).toEqual(['feat: first of the year', 'fix: late night for real']);
    expect(commits.find((c) => c.subject.startsWith('fix'))?.date).toBe('2026-03-05T23:15:00-05:00');
  });

  it('keeps only commits between --since and --until', async () => {
    const dir = makeRepo([
      { date: '2026-02-28T12:00:00Z', subject: 'feat: before' },
      { date: '2026-03-01T00:05:00+02:00', subject: 'feat: first day' },
      { date: '2026-03-31T23:55:00-07:00', subject: 'feat: last day' },
      { date: '2026-04-01T09:00:00Z', subject: 'feat: after' },
    ]);

    const commits = await collectCommits(dir, { year: 2026, since: '2026-03-01', until: '2026-03-31', identity: ada, allBranches: false });

    expect(commits.map((c) => c.subject).sort()).toEqual(['feat: first day', 'feat: last day']);
  });

  it('matches you by name when the commit used another email', async () => {
    const dir = makeRepo([{ date: '2026-02-02T10:00:00Z', subject: 'feat: from my laptop', author: ['Ada Lovelace', 'ada@laptop.local'] }]);

    const commits = await collectCommits(dir, { year: 2026, identity: await detectIdentity(dir, []), allBranches: false });

    expect(commits).toHaveLength(1);
  });

  it('reads co-author trailers', async () => {
    const dir = makeRepo([
      { date: '2026-02-02T10:00:00Z', subject: 'feat: pair', trailers: ['Co-authored-by: Claude Opus 5.5 <noreply@anthropic.com>'] },
    ]);

    const [commit] = await collectCommits(dir, { year: 2026, identity: ada, allBranches: false });

    expect(commit?.coAuthors).toEqual(['Claude Opus 5.5 <noreply@anthropic.com>']);
  });
});

describe('numstatPath', () => {
  it('returns the destination of a rename', () => {
    expect(numstatPath('src/{old => new}/file.ts')).toBe('src/new/file.ts');
    expect(numstatPath('a.ts => b.py')).toBe('b.py');
    expect(numstatPath('src/{ => lib}/file.ts')).toBe('src/lib/file.ts');
  });
});

describe('computeStats', () => {
  it('finds streaks, the busiest day, night owls and AI co-authors', async () => {
    const dir = makeRepo([
      { date: '2026-04-01T23:30:00-07:00', subject: 'feat(billing): invoices', trailers: ['Co-authored-by: Claude <noreply@anthropic.com>'] },
      { date: '2026-04-02T23:40:00-07:00', subject: 'feat(billing): pay page' },
      { date: '2026-04-03T01:10:00-07:00', subject: 'fix(billing): rounding' },
      { date: '2026-04-03T02:00:00-07:00', subject: 'fix(billing): currency' },
      { date: '2026-04-11T14:00:00-07:00', subject: 'docs: readme' },
    ]);
    const commits = await collectCommits(dir, { year: 2026, identity: ada, allBranches: false });

    const stats = computeStats(commits, ada, 2026);

    expect(stats.streak).toEqual({ days: 3, start: '2026-04-01', end: '2026-04-03' });
    expect(stats.busiestDay).toEqual({ date: '2026-04-03', count: 2 });
    expect(stats.weekendShare).toBeCloseTo(1 / 5);
    expect(stats.nightShare).toBeCloseTo(4 / 5);
    expect(stats.aiCommits).toBe(1);
    expect(stats.archetypes[0]?.id).toBe('night-owl');
    expect(ruleStory(commits, stats).launches[0]?.title).toBe('billing');
  });

  it('weights languages by lines and ignores lockfiles', async () => {
    const dir = makeRepo([
      {
        date: '2026-05-01T10:00:00Z',
        subject: 'feat: app',
        files: { 'src/a.ts': 'a\n'.repeat(30), 'src/b.py': 'b\n'.repeat(10), 'pnpm-lock.yaml': 'x\n'.repeat(500) },
      },
    ]);
    const commits = await collectCommits(dir, { year: 2026, identity: ada, allBranches: false });

    const stats = computeStats(commits, ada, 2026);

    expect(stats.languages.map((l) => [l.name, Math.round(l.share * 100)])).toEqual([
      ['TypeScript', 75],
      ['Python', 25],
    ]);
  });
});
