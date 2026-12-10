import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import Anthropic from '@anthropic-ai/sdk';
import { isGenerated } from '../langs.js';
import { commitType, dayOf, monthName } from '../stats.js';
import type { Commit, Launch, Stats, Story } from '../types.js';
import { cacheDir, readConfig } from './config.js';

export const DEFAULT_MODEL = 'claude-opus-5-5';
const MAX_COMMITS = 3000;
/** USD per million tokens: [input, output]. */
const PRICES: Record<string, [number, number]> = {
  'claude-opus-5-5': [4, 20],
  'claude-sonnet-5-5': [2, 10],
  'claude-haiku-5-5': [0.1, 0.5],
  'claude-fable-5-2': [8, 40],
};

const SYSTEM = `You write "git wrapped": a playful, Spotify Wrapped-style year in review of one developer's commits. The developer will read it and probably share it, so it must be accurate, specific and kind.

You get aggregate stats and a list of commits (short hash, date, repo, subject, lines changed, main folder). Write:

- headline: one line (max 12 words) that captures the theme of their year.
- launches: the 5 to 8 biggest things they shipped. Each is an epic made of several related commits, never a single commit ranked by size. Title: 2 to 6 plain words naming the feature, no "feat:" prefix. Description: one sentence, max 25 words, saying what it does for users and when (e.g. "Mar–Jun"). List the hashes of 2 to 8 commits that best represent it, oldest first. Order launches by impact.
- award: a custom achievement title that only this person could get (think "Chief Amenities Officer" or "Most Likely to Drop a Column, On Purpose"), not a generic label like "Hard Worker". Give 3 bullets of evidence, each grounded in real commits (cite hashes in parentheses) or stats.
- runner_up: a second, funnier award ("Most likely to …") with a one-line reason.
- quarters: Q1 to Q4, each with a headline (max 8 words) and 2 or 3 bullets of what shipped. Say "Quiet quarter" if there were few commits.
- roast: one gentle, funny line about their habits. Never mean, never about the person rather than the code.

Rules: use only facts from the input. Cite only hashes that appear in the input. American English. No emoji. Write in plain language a non-engineer could follow.`;

const SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['headline', 'launches', 'award', 'runner_up', 'quarters', 'roast'],
  properties: {
    headline: { type: 'string' },
    launches: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['title', 'description', 'repo', 'commits'],
        properties: {
          title: { type: 'string' },
          description: { type: 'string' },
          repo: { type: 'string' },
          commits: { type: 'array', items: { type: 'string' } },
        },
      },
    },
    award: {
      type: 'object',
      additionalProperties: false,
      required: ['title', 'bullets'],
      properties: { title: { type: 'string' }, bullets: { type: 'array', items: { type: 'string' } } },
    },
    runner_up: {
      type: 'object',
      additionalProperties: false,
      required: ['title', 'line'],
      properties: { title: { type: 'string' }, line: { type: 'string' } },
    },
    quarters: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['label', 'headline', 'bullets'],
        properties: { label: { type: 'string' }, headline: { type: 'string' }, bullets: { type: 'array', items: { type: 'string' } } },
      },
    },
    roast: { type: 'string' },
  },
} as const;

export interface RawStory {
  headline: string;
  launches: { title: string; description: string; repo: string; commits: string[] }[];
  award: { title: string; bullets: string[] };
  runner_up: { title: string; line: string };
  quarters: { label: string; headline: string; bullets: string[] }[];
  roast: string;
}

function mainFolder(c: Commit): string {
  const weights = new Map<string, number>();
  for (const f of c.files) {
    if (isGenerated(f.path)) continue;
    const dir = f.path.split('/').slice(0, -1).slice(0, 3).join('/');
    weights.set(dir, (weights.get(dir) ?? 0) + f.additions + f.deletions + 1);
  }
  return [...weights.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? '';
}

/** Keeps the most telling commits when a year is too long to send whole: big features first, then an even spread. */
export function selectCommits(commits: Commit[], max = MAX_COMMITS): Commit[] {
  if (commits.length <= max) return commits;
  const weight: Record<string, number> = { feat: 3, perf: 2, fix: 1.2, refactor: 1 };
  const scored = commits.map((c) => ({ c, s: (weight[commitType(c.subject)] ?? 0.5) * Math.log10(c.additions + c.deletions + 2) }));
  const top = new Set(
    [...scored]
      .sort((a, b) => b.s - a.s)
      .slice(0, Math.floor(max * 0.6))
      .map((x) => x.c),
  );
  const rest = commits.filter((c) => !top.has(c));
  const room = max - top.size;
  const step = rest.length / room;
  for (let i = 0; i < room; i += 1) {
    const c = rest[Math.floor(i * step)];
    if (c) top.add(c);
  }
  return commits.filter((c) => top.has(c));
}

export function buildPrompt(stats: Stats, commits: Commit[]): string {
  const multiRepo = stats.repos.length > 1;
  const summary = {
    year: stats.year,
    name: stats.identity.name,
    commits: stats.totals.commits,
    lines_added: stats.totals.additions,
    lines_deleted: stats.totals.deletions,
    active_days: stats.totals.activeDays,
    repos: stats.repos.slice(0, 10).map((r) => `${r.name} (${r.commits})`),
    longest_streak_days: stats.streak.days,
    busiest_day: stats.busiestDay,
    busiest_month: monthName(stats.busiestMonth.month),
    peak_hour: stats.chronotype.peakHour,
    weekend_share: Math.round(stats.weekendShare * 100),
    after_10pm_share: Math.round(stats.nightShare * 100),
    languages: stats.languages.slice(0, 6).map((l) => `${l.name} ${Math.round(l.share * 100)}%`),
    commit_types: Object.fromEntries(stats.types.map((t) => [t.name, t.count])),
    favorite_words: stats.words.slice(0, 10).map((w) => w.name),
    ai_coauthored_commits: stats.aiCommits,
    co_authors: stats.coAuthors.slice(0, 5).map((c) => `${c.name} (${c.count})`),
    reverts: stats.reverts,
    ...(stats.github
      ? { github_pull_requests: stats.github.pullRequests, github_reviews: stats.github.reviews, github_issues: stats.github.issues }
      : {}),
  };
  const selected = selectCommits(commits);
  const lines = selected.map((c) =>
    [c.hash.slice(0, 7), dayOf(c.date), multiRepo ? c.repo : null, c.subject.slice(0, 140), `+${c.additions}/-${c.deletions}`, mainFolder(c)]
      .filter((x) => x !== null)
      .join(' | '),
  );
  const note = selected.length < commits.length ? ` (${selected.length} of ${commits.length}, the biggest plus an even spread)` : '';
  return `<stats>\n${JSON.stringify(summary, null, 1)}\n</stats>\n\n<commits${note ? ` note="${note.trim()}"` : ''}>\n${multiRepo ? '' : `All in ${stats.repos[0]?.name ?? 'one repo'}.\n`}hash | date | ${multiRepo ? 'repo | ' : ''}subject | lines | main folder\n${lines.join('\n')}\n</commits>`;
}

export function createClient(): Anthropic {
  const stored = readConfig().apiKey;
  if (!process.env.ANTHROPIC_API_KEY && !process.env.ANTHROPIC_AUTH_TOKEN && stored) return new Anthropic({ apiKey: stored });
  return new Anthropic();
}

export async function estimateCost(client: Anthropic, model: string, prompt: string): Promise<{ tokens: number; usd: number }> {
  const { input_tokens } = await client.messages.countTokens({ model, system: SYSTEM, messages: [{ role: 'user', content: prompt }] });
  const [inPrice, outPrice] = PRICES[model] ?? [4, 20];
  return { tokens: input_tokens, usd: (input_tokens * inPrice + 6000 * outPrice) / 1e6 };
}

export function validate(raw: RawStory, commits: Commit[], model: string, costUsd: number): Story {
  const byHash = new Map(commits.map((c) => [c.hash.slice(0, 7), c]));
  const resolve = (h: string) => byHash.get(h.trim().slice(0, 7).toLowerCase());
  const launches: Launch[] = raw.launches
    .map((l) => {
      const cited = l.commits.map(resolve).filter((c): c is Commit => Boolean(c)).sort((a, b) => a.date.localeCompare(b.date));
      return {
        title: l.title.replace(/^\w+(\([^)]*\))?:\s*/, ''),
        description: l.description,
        repo: l.repo || cited[0]?.repo || '',
        start: dayOf(cited[0]?.date ?? ''),
        end: dayOf(cited.at(-1)?.date ?? ''),
        commits: cited.map((c) => c.hash.slice(0, 7)),
      };
    })
    .filter((l) => l.commits.length > 0)
    .slice(0, 8);
  const quarters = ['Q1', 'Q2', 'Q3', 'Q4'].map((label, i) => {
    const q = raw.quarters.find((x) => x.label.toUpperCase() === label) ?? raw.quarters[i];
    return { label, headline: q?.headline ?? '', bullets: (q?.bullets ?? []).slice(0, 3) };
  });
  return {
    source: 'ai',
    headline: raw.headline,
    launches,
    award: { title: raw.award.title, bullets: raw.award.bullets.slice(0, 3) },
    runnerUp: { title: raw.runner_up.title, line: raw.runner_up.line },
    quarters,
    roast: raw.roast,
    model,
    costUsd,
  };
}

export class StoryRefused extends Error {}

/** Asks Claude for the story, reusing a cached answer for identical input. `onProgress` gets short status lines. */
export async function writeStory(opts: {
  client: Anthropic;
  model: string;
  stats: Stats;
  commits: Commit[];
  onProgress?: (status: string) => void;
}): Promise<Story> {
  const { client, model, stats, commits, onProgress } = opts;
  const prompt = buildPrompt(stats, commits);
  const key = createHash('sha256').update(`${model}\n${SYSTEM}\n${prompt}`).digest('hex').slice(0, 24);
  const cachePath = join(cacheDir(), `story-${key}.json`);
  try {
    const cached = JSON.parse(readFileSync(cachePath, 'utf8')) as RawStory & { cost?: number };
    onProgress?.('Using your cached story');
    return validate(cached, commits, model, 0);
  } catch {
    // Not cached yet.
  }

  onProgress?.('Claude is reading your commits…');
  const stream = client.beta.messages.stream({
    model,
    max_tokens: 16000,
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    output_config: { effort: 'medium', format: { type: 'json_schema', schema: SCHEMA } },
    system: SYSTEM,
    messages: [{ role: 'user', content: prompt }],
  });
  let chars = 0;
  stream.on('text', (delta) => {
    chars += delta.length;
    onProgress?.(`Claude is writing your story… ${Math.round(chars / 4)} tokens`);
  });
  const message = await stream.finalMessage();
  if (message.stop_reason === 'refusal') throw new StoryRefused('Claude declined to write this story.');
  const text = message.content.flatMap((b) => (b.type === 'text' ? [b.text] : [])).join('');
  const raw = JSON.parse(text) as RawStory;
  const [inPrice, outPrice] = PRICES[model] ?? [0, 0];
  const cost = (message.usage.input_tokens * inPrice + message.usage.output_tokens * outPrice) / 1e6;
  mkdirSync(cacheDir(), { recursive: true });
  writeFileSync(cachePath, JSON.stringify({ ...raw, cost }));
  return validate(raw, commits, model, cost);
}

export { SYSTEM };
