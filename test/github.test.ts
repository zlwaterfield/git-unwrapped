import { describe, expect, it } from 'vitest';
import { fetchGitHubYear, mergeCommits, privateHint } from '../src/github.js';
import { computeStats } from '../src/stats.js';
import type { Commit } from '../src/types.js';

const overview = {
  viewer: {
    id: 'U_1',
    login: 'ada',
    name: 'Ada Lovelace',
    contributionsCollection: {
      contributionCalendar: { totalContributions: 900 },
      totalPullRequestContributions: 120,
      totalPullRequestReviewContributions: 300,
      totalIssueContributions: 40,
      restrictedContributionsCount: 25,
      commitContributionsByRepository: [
        { repository: { nameWithOwner: 'ada/engine', isPrivate: true, primaryLanguage: { name: 'Rust', color: '#dea584' } }, contributions: { totalCount: 3 } },
      ],
    },
  },
};

const node = (oid: string, authoredDate: string, message: string, parents = 1) => ({
  oid,
  message,
  messageHeadline: message.split('\n')[0],
  authoredDate,
  additions: 30,
  deletions: 10,
  parents: { totalCount: parents },
});

const pages = [
  {
    repository: {
      defaultBranchRef: {
        target: {
          history: {
            pageInfo: { hasNextPage: true, endCursor: 'c1' },
            nodes: [
              node('a'.repeat(40), '2026-02-03T23:30:00-08:00', 'feat: difference engine\n\nCo-authored-by: Claude <noreply@anthropic.com>'),
              node('b'.repeat(40), '2026-02-04T10:00:00-08:00', 'Merge pull request #1', 2),
            ],
          },
        },
      },
    },
  },
  {
    repository: {
      defaultBranchRef: {
        target: { history: { pageInfo: { hasNextPage: false, endCursor: null }, nodes: [node('c'.repeat(40), '2026-03-01T09:00:00+01:00', 'fix: gears')] } },
      },
    },
  },
];

function fakeFetch(): { fetchImpl: typeof fetch; cursors: (string | null)[] } {
  const cursors: (string | null)[] = [];
  let page = 0;
  const fetchImpl = (async (_url: string, init: { body: string }) => {
    const { query, variables } = JSON.parse(init.body) as { query: string; variables: { after?: string | null } };
    if (query.includes('contributionsCollection')) return new Response(JSON.stringify({ data: overview }));
    cursors.push(variables.after ?? null);
    return new Response(JSON.stringify({ data: pages[page++] }));
  }) as unknown as typeof fetch;
  return { fetchImpl, cursors };
}

describe('fetchGitHubYear', () => {
  it('pages through history, skips merge commits and keeps each commit’s own timezone', async () => {
    const { fetchImpl, cursors } = fakeFetch();

    const year = await fetchGitHubYear({ token: 't', year: 2026, fetchImpl });

    expect(cursors).toEqual([null, 'c1']);
    expect(year.commits.map((c) => c.subject)).toEqual(['feat: difference engine', 'fix: gears']);
    expect(year.commits[0]?.date).toBe('2026-02-03T23:30:00-08:00');
    expect(year.commits[0]?.coAuthors).toEqual(['Claude <noreply@anthropic.com>']);
    expect(year.totals).toEqual({ login: 'ada', contributions: 900, pullRequests: 120, reviews: 300, issues: 40, privateContributions: 25 });
    expect([year.repos, year.privateRepos, year.skippedRepos]).toEqual([1, 1, 0]);
  });

  it('credits GitHub-only lines to the repo language and counts hours in local time', async () => {
    const { fetchImpl } = fakeFetch();
    const year = await fetchGitHubYear({ token: 't', year: 2026, fetchImpl });

    const stats = computeStats(year.commits, { name: 'Ada Lovelace', emails: [] }, 2026);

    expect(stats.languages.map((l) => [l.name, l.lines])).toEqual([['Rust', 80]]);
    expect(stats.hours[23]).toBe(1);
    expect(stats.aiCommits).toBe(1);
  });
});

describe('mergeCommits', () => {
  it('keeps the local copy of a commit found both locally and on GitHub', () => {
    const base = { repo: 'ada/engine', author: 'Ada', email: '', body: '', coAuthors: [], additions: 1, deletions: 0 };
    const local: Commit = { ...base, hash: 'a'.repeat(40), date: '2026-01-02T10:00:00Z', subject: 'local', files: [{ path: 'src/a.rs', additions: 1, deletions: 0 }] };
    const remote: Commit[] = [
      { ...base, hash: 'a'.repeat(40), date: '2026-01-02T10:00:00Z', subject: 'remote', files: [] },
      { ...base, hash: 'b'.repeat(40), date: '2026-01-01T10:00:00Z', subject: 'only on GitHub', files: [] },
    ];

    expect(mergeCommits([local], remote).map((c) => c.subject)).toEqual(['only on GitHub', 'local']);
  });
});

describe('privateHint', () => {
  const hint = (o: Partial<Parameters<typeof privateHint>[0]>) =>
    privateHint({ hidden: 0, privateRepos: 0, source: 'gh', scopes: ['repo', 'read:org'], ...o });

  it('says nothing when private repos came through and nothing is hidden', () => {
    expect(hint({ privateRepos: 2 })).toBeNull();
  });

  it('blames an environment token before the gh login, even when GitHub reports nothing hidden', () => {
    expect(hint({ source: 'GITHUB_TOKEN' })).toContain('Unset GITHUB_TOKEN');
    expect(hint({ source: 'GH_TOKEN', hidden: 10, privateRepos: 3 })).toContain('Unset GH_TOKEN');
  });

  it('asks for the repo scope when the gh login lacks it', () => {
    expect(hint({ scopes: ['gist', 'read:org'] })).toContain('gh auth refresh -s repo,read:org');
  });

  it('points at organization access when contributions are hidden and the gh login has repo', () => {
    expect(hint({ hidden: 10, privateRepos: 1 })).toContain('organization repos');
  });

  it('explains what GitHub counts when no private repos turn up and nothing is reported hidden', () => {
    const text = hint({});
    expect(text).toContain('No private repos found');
    expect(text).toContain('default branch');
    expect(text).toContain('--path');
  });
});
