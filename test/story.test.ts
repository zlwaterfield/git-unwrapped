import { describe, expect, it } from 'vitest';
import { selectCommits, validate } from '../src/ai/story.js';
import type { Commit } from '../src/types.js';

const commit = (hash: string, date: string, subject = 'feat: thing', lines = 10): Commit => ({
  hash: hash.padEnd(40, '0'),
  repo: 'me/app',
  author: 'Ada',
  email: 'ada@example.com',
  date,
  subject,
  body: '',
  coAuthors: [],
  additions: lines,
  deletions: 0,
  files: [],
});

describe('validate', () => {
  it('drops hashes Claude made up and launches left with none', () => {
    const commits = [commit('aaaaaaa', '2026-03-01T10:00:00Z'), commit('bbbbbbb', '2026-01-15T10:00:00Z')];

    const story = validate(
      {
        headline: 'A year of invoices',
        launches: [
          { title: 'feat: Invoices', description: 'd', repo: '', commits: ['aaaaaaa', 'zzzzzzz', 'BBBBBBB'] },
          { title: 'Imaginary', description: 'd', repo: '', commits: ['1234567'] },
        ],
        award: { title: 'Invoice Wizard', bullets: ['a', 'b', 'c', 'd'] },
        runner_up: { title: 'r', line: 'l' },
        quarters: [{ label: 'Q1', headline: 'h', bullets: ['x'] }],
        roast: 'r',
      },
      commits,
      'claude-opus-5-5',
      0.1,
    );

    expect(story.launches).toEqual([
      { title: 'Invoices', description: 'd', repo: 'me/app', start: '2026-01-15', end: '2026-03-01', commits: ['bbbbbbb', 'aaaaaaa'] },
    ]);
    expect(story.award.bullets).toHaveLength(3);
    expect(story.quarters.map((q) => q.label)).toEqual(['Q1', 'Q2', 'Q3', 'Q4']);
  });
});

describe('selectCommits', () => {
  it('keeps big features and spreads the rest across the year when over the cap', () => {
    const commits = Array.from({ length: 1000 }, (_, i) =>
      commit(String(i).padStart(7, '0'), `2026-${String((i % 12) + 1).padStart(2, '0')}-01T10:00:00Z`, i % 10 === 0 ? 'feat: big' : 'chore: tidy', i % 10 === 0 ? 5000 : 1),
    );

    const selected = selectCommits(commits, 200);

    expect(selected).toHaveLength(200);
    expect(selected.filter((c) => c.subject === 'feat: big')).toHaveLength(100);
    expect(new Set(selected.filter((c) => c.subject === 'chore: tidy').map((c) => c.date.slice(5, 7))).size).toBe(12);
  });
});
