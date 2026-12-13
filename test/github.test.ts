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
        { repository: { nameWithOwner: 'ada/engine', isPrivate: false, primaryLanguage: { name: 'Rust', color: '#dea584' } }, contributions: { totalCount: 3 } },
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

const json = (body: unknown) => new Response(JSON.stringify(body));
const repo = (nameWithOwner: string, pushedAt: string, isPrivate = true) => ({
  nameWithOwner,
  isPrivate,
  pushedAt,
  primaryLanguage: { name: 'TypeScript', color: '#3178c6' },
});
const onePage = (...nodes: ReturnType<typeof node>[]) => ({
  repository: { defaultBranchRef: { target: { history: { pageInfo: { hasNextPage: false, endCursor: null }, nodes } } } },
});

/** A fake GitHub GraphQL API: `repos` answers the repo list, `counts` the commit counts, `histories` each repo's pages. */
function fakeFetch(opts: { repos?: ReturnType<typeof repo>[]; counts?: Record<string, number>; histories?: Record<string, unknown[]> } = {}) {
  const cursors: (string | null)[] = [];
  const counted: string[] = [];
  const histories: Record<string, unknown[]> = { 'ada/engine': [...pages], ...opts.histories };
  const fetchImpl = (async (_url: string, init: { body: string }) => {
    const { query, variables } = JSON.parse(init.body) as { query: string; variables: Record<string, string | null | undefined> };
    if (query.includes('contributionsCollection')) return json({ data: overview });
    if (query.includes('repositories(')) {
      return json({ data: { viewer: { repositories: { pageInfo: { hasNextPage: false, endCursor: null }, nodes: opts.repos ?? [] } } } });
    }
    if (query.includes('r0: repository')) {
      const data: Record<string, unknown> = {};
      for (let i = 0; `o${i}` in variables; i++) {
        const name = `${variables[`o${i}`]}/${variables[`n${i}`]}`;
        counted.push(name);
        const n = opts.counts?.[name];
        data[`r${i}`] = n === undefined ? null : { defaultBranchRef: { target: { history: { totalCount: n } } } };
      }
      // A repo GitHub won't open (say, behind SSO) fails on its own without failing the rest.
      return json({ data, errors: [{ message: 'Resource protected by organization SAML enforcement.' }] });
    }
    cursors.push(variables.after ?? null);
    return json({ data: histories[`${variables.owner}/${variables.name}`]?.shift() ?? onePage() });
  }) as unknown as typeof fetch;
  return { fetchImpl, cursors, counted };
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
    expect([year.repos, year.privateRepos, year.skippedRepos]).toEqual([1, 0, 0]);
  });

  it('finds private repos that GitHub hides from its contribution data, by checking repos pushed this year', async () => {
    const { fetchImpl, counted } = fakeFetch({
      repos: [
        repo('ada/engine', '2026-12-01T10:00:00Z', false),
        repo('acme/secret', '2026-11-20T10:00:00Z'),
        repo('acme/not-mine', '2026-06-01T10:00:00Z'),
        repo('acme/sso-locked', '2026-05-01T10:00:00Z'),
        repo('ada/last-year', '2025-08-01T10:00:00Z'),
      ],
      counts: { 'acme/secret': 2, 'acme/not-mine': 0 },
      histories: { 'acme/secret': [onePage(node('d'.repeat(40), '2026-11-19T09:00:00Z', 'feat: secret plans'), node('e'.repeat(40), '2026-11-20T09:00:00Z', 'fix: secret plans'))] },
    });

    const year = await fetchGitHubYear({ token: 't', year: 2026, fetchImpl });

    expect(counted).toEqual(['acme/secret', 'acme/not-mine', 'acme/sso-locked']);
    expect([year.repos, year.privateRepos]).toEqual([2, 1]);
    expect(year.commits.filter((c) => c.repo === 'acme/secret').map((c) => c.subject)).toEqual(['feat: secret plans', 'fix: secret plans']);
    expect(year.commits.find((c) => c.repo === 'acme/secret')?.language?.name).toBe('TypeScript');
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

  it('says nothing when private repos came through, even if GitHub reports some hidden', () => {
    expect(hint({ privateRepos: 2 })).toBeNull();
    expect(hint({ privateRepos: 2, hidden: 4620 })).toBeNull();
  });

  it('blames an environment token before the gh login, even when GitHub reports nothing hidden', () => {
    expect(hint({ source: 'GITHUB_TOKEN' })).toContain('Unset GITHUB_TOKEN');
    expect(hint({ source: 'GH_TOKEN', hidden: 10 })).toContain('Unset GH_TOKEN');
  });

  it('asks for the repo scope when the gh login lacks it', () => {
    expect(hint({ scopes: ['gist', 'read:org'] })).toContain('gh auth refresh -s repo,read:org');
  });

  it('points at organization access when contributions are hidden and the gh login has repo', () => {
    expect(hint({ hidden: 10 })).toContain('organization repos');
  });

  it('explains what GitHub counts when no private repos turn up and nothing is reported hidden', () => {
    const text = hint({});
    expect(text).toContain('No private repos found');
    expect(text).toContain('default branch');
    expect(text).toContain('--path');
  });
});
