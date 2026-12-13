import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import type { Commit, GitHubTotals } from './types.js';

const run = promisify(execFile);
const ENDPOINT = 'https://api.github.com/graphql';
const MAX_REPOS = 40;
const MAX_COMMITS = 6000;
/** Pages of 100 recently pushed repos to look through for commits GitHub's contribution data hides. */
const MAX_REPO_PAGES = 5;
const COUNT_BATCH = 20;
const COUNT_CONCURRENCY = 4;

export class GitHubError extends Error {}

export interface Token {
  value: string;
  source: 'GITHUB_TOKEN' | 'GH_TOKEN' | 'gh';
}

/** A token from GITHUB_TOKEN or GH_TOKEN, else from the GitHub CLI. Never stored. */
export async function findToken(): Promise<Token | null> {
  if (process.env.GITHUB_TOKEN) return { value: process.env.GITHUB_TOKEN, source: 'GITHUB_TOKEN' };
  if (process.env.GH_TOKEN) return { value: process.env.GH_TOKEN, source: 'GH_TOKEN' };
  try {
    const { stdout } = await run('gh', ['auth', 'token'], { encoding: 'utf8' });
    return stdout.trim() ? { value: stdout.trim(), source: 'gh' } : null;
  } catch {
    return null;
  }
}

/** The classic OAuth scopes on a token, or null for fine-grained and app tokens, which don't report them. */
export async function tokenScopes(token: string, fetchImpl: Fetch = fetch): Promise<string[] | null> {
  try {
    const res = await fetchImpl('https://api.github.com/user', {
      headers: { authorization: `bearer ${token}`, 'user-agent': 'git-unwrapped' },
    });
    const header = res.headers.get('x-oauth-scopes');
    return header === null ? null : header.split(',').map((s) => s.trim()).filter(Boolean);
  } catch {
    return null;
  }
}

const HELP_URL = 'https://github.com/zlwaterfield/git-unwrapped#github';

/**
 * Why private repos are missing, and how to fix it, or null when nothing looks missing.
 * Private repos found means the token reads them. Otherwise `hidden` (restricted contributions)
 * says why, but GitHub only reports it when the user shares private counts on their profile.
 */
export function privateHint(o: { hidden: number; privateRepos: number; source: Token['source']; scopes: string[] | null }): string | null {
  const { hidden, privateRepos, source, scopes } = o;
  if (privateRepos > 0) return null;
  const lead = hidden > 0 ? `GitHub hid ${hidden.toLocaleString('en-US')} contributions in repos it can't show you.` : 'No private repos found.';
  if (source !== 'gh')
    return `${lead} This run used ${source} from your shell, not your gh login. Unset ${source} to use gh instead, or give that token access to your private repos.`;
  if (scopes && !scopes.includes('repo')) return `${lead} Your gh login can't read private repos. Run: gh auth refresh -s repo,read:org`;
  if (hidden > 0)
    return `${lead} They're in organization repos your gh login isn't allowed into. Run gh auth refresh -s repo,read:org and approve SSO for each organization if asked. If they're still hidden, an org admin may need to allow the GitHub CLI under the org's third-party access settings.`;
  return `${lead} If you expected some: GitHub only counts commits on a repo's default branch, made with an email on your GitHub account. For organization repos, run gh auth refresh -s repo,read:org and approve SSO if asked. Repos you've cloned always count with --path. More: ${HELP_URL}`;
}

type Fetch = typeof fetch;

/** Runs a query. With `partial`, returns what came back even if some fields failed, like a repo behind SSO. */
async function graphql<T>(token: string, query: string, variables: Record<string, unknown>, fetchImpl: Fetch, partial = false): Promise<T> {
  const res = await fetchImpl(ENDPOINT, {
    method: 'POST',
    headers: { authorization: `bearer ${token}`, 'content-type': 'application/json', 'user-agent': 'git-unwrapped' },
    body: JSON.stringify({ query, variables }),
  });
  if (res.status === 401) throw new GitHubError('GitHub rejected the token. Run `gh auth login` or set a valid GITHUB_TOKEN.');
  if (!res.ok) throw new GitHubError(`GitHub returned ${res.status}${res.status === 403 ? ' (rate limited, try again later)' : ''}.`);
  const body = (await res.json()) as { data?: T; errors?: { message: string }[] };
  if (body.errors?.length && !(partial && body.data)) throw new GitHubError(`GitHub: ${body.errors.map((e) => e.message).join('; ')}`);
  if (!body.data) throw new GitHubError('GitHub returned no data.');
  return body.data;
}

const OVERVIEW = `query($from: DateTime!, $to: DateTime!) {
  viewer {
    id login name
    contributionsCollection(from: $from, to: $to) {
      contributionCalendar { totalContributions }
      totalPullRequestContributions
      totalPullRequestReviewContributions
      totalIssueContributions
      restrictedContributionsCount
      commitContributionsByRepository(maxRepositories: 100) {
        repository { nameWithOwner isPrivate primaryLanguage { name color } }
        contributions { totalCount }
      }
    }
  }
}`;

/** Repos the viewer can read, most recently pushed first, including organization repos. */
const REPOS = `query($after: String) {
  viewer {
    repositories(
      first: 100
      after: $after
      orderBy: { field: PUSHED_AT, direction: DESC }
      affiliations: [OWNER, COLLABORATOR, ORGANIZATION_MEMBER]
      ownerAffiliations: [OWNER, COLLABORATOR, ORGANIZATION_MEMBER]
      isFork: false
    ) {
      pageInfo { hasNextPage endCursor }
      nodes { nameWithOwner isPrivate pushedAt primaryLanguage { name color } }
    }
  }
}`;

/** One query counting the viewer's default-branch commits in each of `n` repos. */
const countQuery = (n: number) => {
  const vars = Array.from({ length: n }, (_, i) => `$o${i}: String!, $n${i}: String!`).join(', ');
  const fields = Array.from(
    { length: n },
    (_, i) =>
      `  r${i}: repository(owner: $o${i}, name: $n${i}) { defaultBranchRef { target { ... on Commit { history(since: $since, until: $until, author: { id: $author }) { totalCount } } } } }`,
  ).join('\n');
  return `query($author: ID!, $since: GitTimestamp!, $until: GitTimestamp!, ${vars}) {\n${fields}\n}`;
};

const HISTORY = `query($owner: String!, $name: String!, $author: ID!, $since: GitTimestamp!, $until: GitTimestamp!, $after: String) {
  repository(owner: $owner, name: $name) {
    defaultBranchRef {
      target {
        ... on Commit {
          history(first: 100, after: $after, since: $since, until: $until, author: { id: $author }) {
            pageInfo { hasNextPage endCursor }
            nodes { oid message messageHeadline authoredDate additions deletions parents { totalCount } }
          }
        }
      }
    }
  }
}`;

interface Overview {
  viewer: {
    id: string;
    login: string;
    name: string | null;
    contributionsCollection: {
      contributionCalendar: { totalContributions: number };
      totalPullRequestContributions: number;
      totalPullRequestReviewContributions: number;
      totalIssueContributions: number;
      restrictedContributionsCount: number;
      commitContributionsByRepository: {
        repository: { nameWithOwner: string; isPrivate: boolean; primaryLanguage: { name: string; color: string | null } | null };
        contributions: { totalCount: number };
      }[];
    };
  };
}

interface RepoNode {
  nameWithOwner: string;
  isPrivate: boolean;
  pushedAt: string | null;
  primaryLanguage: { name: string; color: string | null } | null;
}

interface Repos {
  viewer: { repositories: { pageInfo: { hasNextPage: boolean; endCursor: string | null }; nodes: (RepoNode | null)[] } | null } | null;
}

type Counts = Record<string, { defaultBranchRef: { target: { history?: { totalCount: number } } | null } | null } | null>;

interface RepoCount {
  name: string;
  isPrivate: boolean;
  language: RepoNode['primaryLanguage'];
  commits: number;
}

/** Repos pushed since `from`, newest first. A commit made since then was also pushed since then, so these repos hold them all. */
async function pushedSince(token: string, from: string, fetchImpl: Fetch): Promise<RepoNode[]> {
  const out: RepoNode[] = [];
  let after: string | null = null;
  for (let page = 0; page < MAX_REPO_PAGES; page++) {
    const data: Repos = await graphql<Repos>(token, REPOS, { after }, fetchImpl, true);
    const list = data.viewer?.repositories;
    if (!list) break;
    const { pageInfo, nodes } = list;
    const repos = nodes.filter((n): n is RepoNode => Boolean(n));
    out.push(...repos.filter((r) => (r.pushedAt ?? '') >= from));
    if (!pageInfo.hasNextPage || (repos.at(-1)?.pushedAt ?? '') < from) break;
    after = pageInfo.endCursor;
  }
  return out;
}

/** The viewer's default-branch commits between `since` and `until` in each repo, 0 where unreadable. */
async function countCommits(token: string, author: string, since: string, until: string, repos: RepoNode[], fetchImpl: Fetch): Promise<number[]> {
  const variables: Record<string, string> = { author, since, until };
  repos.forEach((r, i) => {
    const [owner = '', name = ''] = r.nameWithOwner.split('/');
    variables[`o${i}`] = owner;
    variables[`n${i}`] = name;
  });
  const data = await graphql<Counts>(token, countQuery(repos.length), variables, fetchImpl, true);
  return repos.map((_, i) => data[`r${i}`]?.defaultBranchRef?.target?.history?.totalCount ?? 0);
}

interface HistoryNode {
  oid: string;
  message: string;
  messageHeadline: string;
  authoredDate: string;
  additions: number;
  deletions: number;
  parents: { totalCount: number };
}

interface History {
  repository: {
    defaultBranchRef: {
      target: { history?: { pageInfo: { hasNextPage: boolean; endCursor: string | null }; nodes: HistoryNode[] } } | null;
    } | null;
  } | null;
}

const coAuthorsOf = (message: string) =>
  [...message.matchAll(/^co-authored-by:\s*(.+)$/gim)].map((m) => (m[1] ?? '').trim()).filter(Boolean);

export interface GitHubYear {
  name: string;
  login: string;
  totals: GitHubTotals;
  commits: Commit[];
  /** Repos with the viewer's commits this year, and how many of those are private. */
  repos: number;
  privateRepos: number;
  /** Repos with commits this year that weren't read because of the cap. */
  skippedRepos: number;
}

/**
 * Reads a year of the signed-in user's GitHub activity: totals plus default-branch commits in their most active repos.
 * GitHub's contribution data can hide private repos from a token that reads them fine, so repos pushed this year
 * are also checked for the viewer's commits.
 */
export async function fetchGitHubYear(opts: {
  token: string;
  year: number;
  onProgress?: (status: string) => void;
  fetchImpl?: Fetch;
}): Promise<GitHubYear> {
  const { token, year, onProgress } = opts;
  const fetchImpl = opts.fetchImpl ?? fetch;
  const from = `${year}-01-01T00:00:00Z`;
  const to = `${year}-12-31T23:59:59Z`;
  onProgress?.('Reading your GitHub year…');
  const { viewer } = await graphql<Overview>(token, OVERVIEW, { from, to }, fetchImpl);
  const cc = viewer.contributionsCollection;
  const found = new Map<string, RepoCount>(
    cc.commitContributionsByRepository.map((e) => [
      e.repository.nameWithOwner,
      { name: e.repository.nameWithOwner, isPrivate: e.repository.isPrivate, language: e.repository.primaryLanguage, commits: e.contributions.totalCount },
    ]),
  );

  onProgress?.('Finding repos with your commits…');
  const unchecked = (await pushedSince(token, from, fetchImpl)).filter((r) => !found.has(r.nameWithOwner));
  const batches = Array.from({ length: Math.ceil(unchecked.length / COUNT_BATCH) }, (_, i) => unchecked.slice(i * COUNT_BATCH, (i + 1) * COUNT_BATCH));
  let checked = 0;
  for (let i = 0; i < batches.length; i += COUNT_CONCURRENCY) {
    const group = batches.slice(i, i + COUNT_CONCURRENCY);
    const counts = await Promise.all(group.map((b) => countCommits(token, viewer.id, from, to, b, fetchImpl)));
    group.forEach((batch, g) =>
      batch.forEach((r, j) => {
        const commits = counts[g]?.[j] ?? 0;
        if (commits > 0) found.set(r.nameWithOwner, { name: r.nameWithOwner, isPrivate: r.isPrivate, language: r.primaryLanguage, commits });
      }),
    );
    checked += group.reduce((n, b) => n + b.length, 0);
    onProgress?.(`Checking repos for your commits: ${checked}/${unchecked.length}…`);
  }

  const repos = [...found.values()].sort((a, b) => b.commits - a.commits);
  const picked = repos.slice(0, MAX_REPOS);

  const commits: Commit[] = [];
  for (const [i, entry] of picked.entries()) {
    const repo = entry.name;
    const [owner = '', name = ''] = repo.split('/');
    const lang = entry.language;
    onProgress?.(`Reading GitHub commits: ${i + 1}/${picked.length} repos, ${commits.length.toLocaleString('en-US')} commits…`);
    let after: string | null = null;
    do {
      const data: History = await graphql<History>(
        token,
        HISTORY,
        { owner, name, author: viewer.id, since: from, until: to, after },
        fetchImpl,
      );
      const history = data.repository?.defaultBranchRef?.target?.history;
      if (!history) break;
      for (const node of history.nodes) {
        if (node.parents.totalCount > 1) continue;
        commits.push({
          hash: node.oid,
          repo,
          author: viewer.name || viewer.login,
          email: '',
          date: node.authoredDate,
          subject: node.messageHeadline.trim(),
          body: node.message.split('\n').slice(1).join('\n').trim(),
          coAuthors: coAuthorsOf(node.message),
          additions: node.additions,
          deletions: node.deletions,
          files: [],
          language: lang ? { name: lang.name, color: lang.color ?? '#8b949e' } : undefined,
        });
      }
      after = history.pageInfo.hasNextPage ? history.pageInfo.endCursor : null;
    } while (after && commits.length < MAX_COMMITS);
    if (commits.length >= MAX_COMMITS) break;
  }

  return {
    name: viewer.name || viewer.login,
    login: viewer.login,
    totals: {
      login: viewer.login,
      contributions: cc.contributionCalendar.totalContributions,
      pullRequests: cc.totalPullRequestContributions,
      reviews: cc.totalPullRequestReviewContributions,
      issues: cc.totalIssueContributions,
      privateContributions: cc.restrictedContributionsCount,
    },
    commits: commits.filter((c) => c.date.startsWith(String(year))),
    repos: repos.length,
    privateRepos: repos.filter((r) => r.isPrivate).length,
    skippedRepos: Math.max(0, repos.length - picked.length),
  };
}

/** Merges local and GitHub commits; a commit seen in both keeps the local copy, which has file paths. */
export function mergeCommits(local: Commit[], remote: Commit[]): Commit[] {
  const seen = new Set(local.map((c) => c.hash));
  return [...local, ...remote.filter((c) => !seen.has(c.hash))].sort((a, b) => a.date.localeCompare(b.date));
}
