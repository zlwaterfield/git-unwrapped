import { isGenerated, isTestFile, languageOf } from './langs.js';
import type { Archetype, Commit, CommitRef, Identity, Launch, Named, Quarter, Stats, Story } from './types.js';

const DAY_MS = 86_400_000;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const KNOWN_TYPES = ['feat', 'fix', 'refactor', 'chore', 'docs', 'test', 'perf', 'ci', 'build', 'style', 'revert'];
const VERB_TYPES: [RegExp, string][] = [
  [/^(add|adds|added|implement|create|introduce|support|enable|allow|build|new)\b/i, 'feat'],
  [/^(fix|fixes|fixed|resolve|correct|patch|handle|prevent|hotfix)\b/i, 'fix'],
  [/^(refactor|clean|cleanup|simplify|rename|move|extract|restructure|remove|delete|drop)\b/i, 'refactor'],
  [/^(update|bump|upgrade|chore|release|merge|config|configure|set)\b/i, 'chore'],
  [/^(doc|docs|document|readme)\b/i, 'docs'],
  [/^(test|tests|spec)\b/i, 'test'],
  [/^(perf|optimi[sz]e|speed)\b/i, 'perf'],
  [/^revert\b/i, 'revert'],
];
const AI_PATTERN = /claude|anthropic|copilot|cursor|codex|openai|chatgpt|devin|aider|gemini|windsurf|codeium|jules|sweep-ai/i;
const STOPWORDS = new Set(
  'the and for with from into when that this then than not use add adds added fix fixes fixed update updates updated remove removed make makes more less via out all new its are was were has have but can should only also some your our their them just after before over under to of in on at by an as is it be or a i we'.split(
    ' ',
  ),
);

export const dayOf = (date: string) => date.slice(0, 10);
export const hourOf = (date: string) => Number(date.slice(11, 13));
const utc = (day: string) => Date.UTC(Number(day.slice(0, 4)), Number(day.slice(5, 7)) - 1, Number(day.slice(8, 10)));
/** Monday = 0. */
export const weekdayOf = (day: string) => (new Date(utc(day)).getUTCDay() + 6) % 7;
export const monthName = (month: number) => MONTHS[month] ?? '';

export function commitType(subject: string): string {
  const conventional = subject.match(/^(\w+)(?:\([^)]*\))?!?:/);
  if (conventional) {
    const type = (conventional[1] ?? '').toLowerCase();
    if (type === 'tests') return 'test';
    if (type === 'feature') return 'feat';
    return KNOWN_TYPES.includes(type) ? type : 'other';
  }
  for (const [re, type] of VERB_TYPES) if (re.test(subject)) return type;
  return 'other';
}

export function commitScope(subject: string): string | null {
  return subject.match(/^\w+\(([^)]+)\)!?:/)?.[1]?.toLowerCase() ?? null;
}

export function stripPrefix(subject: string): string {
  return subject
    .replace(/^\w+(\([^)]*\))?!?:\s*/, '')
    .replace(/\s*\(#\d+\)\s*$/, '')
    .trim();
}

export const toRef = (c: Commit): CommitRef => ({
  hash: c.hash.slice(0, 7),
  repo: c.repo,
  date: c.date,
  subject: c.subject,
  additions: c.additions,
  deletions: c.deletions,
});

const counted = (map: Map<string, number>, limit: number): Named[] =>
  [...map.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, limit)
    .map(([name, count]) => ({ name, count }));

const bump = (map: Map<string, number>, key: string, by = 1) => map.set(key, (map.get(key) ?? 0) + by);

function longestStreak(days: string[]): Stats['streak'] {
  let best = { days: 0, start: '', end: '' };
  let runStart = '';
  let runLength = 0;
  let previous = 0;
  for (const day of days) {
    const t = utc(day);
    if (runLength > 0 && t - previous === DAY_MS) runLength += 1;
    else {
      runStart = day;
      runLength = 1;
    }
    previous = t;
    if (runLength > best.days) best = { days: runLength, start: runStart, end: day };
  }
  return best;
}

function chronotype(hours: number[]): Stats['chronotype'] {
  const peakHour = hours.indexOf(Math.max(...hours));
  const title =
    peakHour < 5 ? 'Vampire' : peakHour < 9 ? 'Early Bird' : peakHour < 18 ? '9-to-5er' : peakHour < 22 ? 'Sunset Shipper' : 'Night Owl';
  return { title, peakHour };
}

export function dedupe(commits: Commit[]): Commit[] {
  const seen = new Set<string>();
  return commits.filter((c) => (seen.has(c.hash) ? false : (seen.add(c.hash), true)));
}

export function computeStats(input: Commit[], identity: Identity, year: number): Stats {
  const commits = dedupe(input).sort((a, b) => a.date.localeCompare(b.date));
  const daily: Record<string, number> = {};
  const hours = new Array<number>(24).fill(0);
  const weekdays = new Array<number>(7).fill(0);
  const months = new Array<number>(12).fill(0);
  const types = new Map<string, number>();
  const words = new Map<string, number>();
  const coAuthors = new Map<string, number>();
  const langLines = new Map<string, number>();
  const langColor = new Map<string, string>();
  const repoMap = new Map<string, { commits: number; additions: number; deletions: number; months: number[] }>();
  const files = new Set<string>();
  let additions = 0;
  let deletions = 0;
  let weekend = 0;
  let night = 0;
  let early = 0;
  let wip = 0;
  let aiCommits = 0;
  let reverts = 0;
  let subjectLengths = 0;
  let testLines = 0;
  let codeLines = 0;
  let biggest: Commit | null = null;
  let shortest: Commit | null = null;
  let longest: Commit | null = null;

  for (const c of commits) {
    const day = dayOf(c.date);
    const hour = hourOf(c.date);
    const month = Number(day.slice(5, 7)) - 1;
    const weekday = weekdayOf(day);
    daily[day] = (daily[day] ?? 0) + 1;
    hours[hour] = (hours[hour] ?? 0) + 1;
    weekdays[weekday] = (weekdays[weekday] ?? 0) + 1;
    months[month] = (months[month] ?? 0) + 1;
    if (weekday >= 5) weekend += 1;
    if (hour >= 22 || hour < 5) night += 1;
    if (hour >= 5 && hour < 9) early += 1;

    const type = commitType(c.subject);
    bump(types, type);
    if (type === 'revert') reverts += 1;
    if (/\bwip\b/i.test(c.subject) || /^(\.|-|tmp|temp|asdf|stuff|changes|update|fix)$/i.test(c.subject.trim())) wip += 1;
    subjectLengths += c.subject.length;
    for (const w of stripPrefix(c.subject).toLowerCase().split(/[^a-z][^a-z0-9-]*/)) {
      if (w.length >= 3 && !STOPWORDS.has(w)) bump(words, w);
    }

    if (c.coAuthors.length) {
      let ai = false;
      for (const raw of c.coAuthors) {
        const name = raw.replace(/\s*<.*$/, '').trim() || raw;
        bump(coAuthors, name);
        if (AI_PATTERN.test(raw)) ai = true;
      }
      if (ai) aiCommits += 1;
    }

    let realLines = 0;
    if (c.language && c.files.length === 0) {
      realLines = c.additions + c.deletions;
      codeLines += realLines;
      bump(langLines, c.language.name, realLines);
      langColor.set(c.language.name, c.language.color);
    }
    for (const f of c.files) {
      files.add(`${c.repo}:${f.path}`);
      if (isGenerated(f.path)) continue;
      const lines = f.additions + f.deletions;
      realLines += lines;
      if (isTestFile(f.path)) testLines += lines;
      codeLines += lines;
      const lang = languageOf(f.path);
      if (lang) {
        bump(langLines, lang[0], lines);
        langColor.set(lang[0], lang[1]);
      }
    }
    additions += c.additions;
    deletions += c.deletions;
    if (!biggest || realLines > biggest.additions + biggest.deletions) biggest = { ...c, additions: realLines, deletions: 0 };
    if (!shortest || c.subject.length < shortest.subject.length) shortest = c;
    if (!longest || c.subject.length > longest.subject.length) longest = c;

    const repo = repoMap.get(c.repo) ?? { commits: 0, additions: 0, deletions: 0, months: new Array<number>(12).fill(0) };
    repo.commits += 1;
    repo.additions += c.additions;
    repo.deletions += c.deletions;
    repo.months[month] = (repo.months[month] ?? 0) + 1;
    repoMap.set(c.repo, repo);
  }

  if (biggest) {
    const original = commits.find((c) => c.hash === biggest?.hash);
    if (original) biggest = original;
  }

  const total = commits.length;
  const days = Object.keys(daily).sort();
  const busiest = Object.entries(daily).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0];
  const busiestMonth = months.indexOf(Math.max(...months));
  const langTotal = [...langLines.values()].reduce((a, b) => a + b, 0) || 1;
  const languages = [...langLines.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([name, lines]) => ({ name, lines, color: langColor.get(name) ?? '#8b949e', share: lines / langTotal }));

  const stats: Stats = {
    year,
    identity,
    repos: [...repoMap.entries()].map(([name, r]) => ({ name, ...r })).sort((a, b) => b.commits - a.commits),
    totals: { commits: total, additions, deletions, files: files.size, activeDays: days.length, repos: repoMap.size },
    daily,
    hours,
    weekdays,
    months,
    streak: longestStreak(days),
    busiestDay: { date: busiest?.[0] ?? '', count: busiest?.[1] ?? 0 },
    busiestMonth: { month: busiestMonth, count: months[busiestMonth] ?? 0 },
    weekendShare: total ? weekend / total : 0,
    nightShare: total ? night / total : 0,
    earlyShare: total ? early / total : 0,
    chronotype: chronotype(hours),
    languages,
    types: counted(types, 12),
    words: counted(words, 15),
    messages: {
      averageSubjectLength: total ? Math.round(subjectLengths / total) : 0,
      shortest: shortest ? toRef(shortest) : null,
      longest: longest ? toRef(longest) : null,
      wip,
    },
    coAuthors: counted(coAuthors, 30)
      .map((n) => ({ ...n, ai: AI_PATTERN.test(n.name) }))
      .filter((n) => n.ai || !/\[bot\]$/i.test(n.name))
      .filter((n) => n.name.toLowerCase() !== identity.name.toLowerCase())
      .slice(0, 10),
    aiCommits,
    reverts,
    biggest: biggest ? toRef(biggest) : null,
    first: commits[0] ? toRef(commits[0]) : null,
    last: commits.at(-1) ? toRef(commits.at(-1) as Commit) : null,
    archetypes: [],
  };
  stats.archetypes = archetypes(stats, { testShare: codeLines ? testLines / codeLines : 0 });
  return stats;
}

const pct = (n: number) => `${Math.round(n * 100)}%`;
const fmt = (n: number) => n.toLocaleString('en-US');
const typeCount = (s: Stats, type: string) => s.types.find((t) => t.name === type)?.count ?? 0;
const hourLabel = (h: number) => `${h % 12 || 12}${h < 12 ? 'am' : 'pm'}`;

function archetypes(s: Stats, extra: { testShare: number }): Archetype[] {
  const total = s.totals.commits || 1;
  const feat = typeCount(s, 'feat') / total;
  const fix = typeCount(s, 'fix') / total;
  const refactor = typeCount(s, 'refactor') / total;
  const docs = typeCount(s, 'docs') / total;
  const topLangs = s.languages.filter((l) => l.share >= 0.03);
  const dailyCounts = Object.values(s.daily).sort((a, b) => a - b);
  const median = dailyCounts[Math.floor(dailyCounts.length / 2)] ?? 1;
  const night = s.hours.slice(22).concat(s.hours.slice(0, 5)).reduce((a, b) => a + b, 0);
  const latest = [3, 2, 1, 0, 23, 22].find((h) => (s.hours[h] ?? 0) > 0);

  const all: Archetype[] = [
    {
      id: 'night-owl',
      title: 'Night Owl',
      tagline: 'Your best ideas arrive after dark.',
      score: s.nightShare / 0.2,
      evidence: [
        `${fmt(night)} commits between 10pm and 5am (${pct(s.nightShare)})`,
        latest !== undefined ? `Latest regular hour: ${hourLabel(latest)}` : '',
        `Peak hour: ${hourLabel(s.chronotype.peakHour)}`,
      ],
    },
    {
      id: 'early-bird',
      title: 'Early Bird',
      tagline: 'Shipped before the coffee kicked in.',
      score: s.earlyShare / 0.2,
      evidence: [`${pct(s.earlyShare)} of commits before 9am`, `Peak hour: ${hourLabel(s.chronotype.peakHour)}`],
    },
    {
      id: 'weekend-warrior',
      title: 'Weekend Warrior',
      tagline: 'Saturdays are for shipping.',
      score: s.weekendShare / 0.2,
      evidence: [
        `${pct(s.weekendShare)} of commits on weekends`,
        `${fmt((s.weekdays[5] ?? 0) + (s.weekdays[6] ?? 0))} Saturday and Sunday commits`,
      ],
    },
    {
      id: 'janitor',
      title: 'The Janitor',
      tagline: 'Left the codebase smaller than you found it.',
      score: s.totals.additions ? s.totals.deletions / s.totals.additions / 0.9 : 0,
      evidence: [
        `Deleted ${fmt(s.totals.deletions)} lines, wrote ${fmt(s.totals.additions)}`,
        `${fmt(typeCount(s, 'refactor'))} refactors`,
      ],
    },
    {
      id: 'firefighter',
      title: 'Firefighter',
      tagline: 'First on the scene when prod catches fire.',
      score: fix / 0.38,
      evidence: [`${fmt(typeCount(s, 'fix'))} fixes, ${pct(fix)} of your commits`, `${fmt(s.reverts)} reverts`],
    },
    {
      id: 'architect',
      title: 'Feature Factory',
      tagline: 'If it is new, you probably built it.',
      score: feat / 0.42,
      evidence: [`${fmt(typeCount(s, 'feat'))} features, ${pct(feat)} of your commits`],
    },
    {
      id: 'refactorer',
      title: 'Refactor Royalty',
      tagline: 'Same behavior, better code.',
      score: refactor / 0.18,
      evidence: [`${fmt(typeCount(s, 'refactor'))} refactors, ${pct(refactor)} of your commits`],
    },
    {
      id: 'polyglot',
      title: 'Polyglot',
      tagline: 'Fluent in more languages than most linters.',
      score: topLangs.length / 5,
      evidence: [`${topLangs.length} languages with real work: ${topLangs.map((l) => l.name).slice(0, 6).join(', ')}`],
    },
    {
      id: 'metronome',
      title: 'The Metronome',
      tagline: 'Steady. Relentless. Every single day.',
      score: Math.max(s.streak.days / 18, s.totals.activeDays / 200),
      evidence: [`Longest streak: ${s.streak.days} days`, `Active on ${s.totals.activeDays} days`],
    },
    {
      id: 'cyborg',
      title: 'Cyborg',
      tagline: 'Half human, half agent, all shipping.',
      score: s.aiCommits / total / 0.2,
      evidence: [
        `${fmt(s.aiCommits)} commits co-authored with AI (${pct(s.aiCommits / total)})`,
        ...s.coAuthors.filter((c) => c.ai).slice(0, 2).map((c) => `${c.name}: ${fmt(c.count)} commits`),
      ],
    },
    {
      id: 'sprinter',
      title: 'Sprinter',
      tagline: 'Quiet for weeks, then 40 commits before lunch.',
      score: s.busiestDay.count / Math.max(median, 1) / 12,
      evidence: [`${s.busiestDay.count} commits on ${s.busiestDay.date}`, `A typical active day: ${median}`],
    },
    {
      id: 'tester',
      title: 'Test Champion',
      tagline: 'Trust, but verify. Then verify again.',
      score: extra.testShare / 0.25,
      evidence: [`${pct(extra.testShare)} of your changed lines were tests`],
    },
    {
      id: 'scribe',
      title: 'The Scribe',
      tagline: 'Writes the docs everyone else skips.',
      score: Math.max(docs / 0.12, (s.languages.find((l) => l.name === 'Markdown')?.share ?? 0) / 0.2),
      evidence: [`${fmt(typeCount(s, 'docs'))} docs commits`],
    },
    {
      id: 'minimalist',
      title: 'Minimalist',
      tagline: '"fix". "wip". "stuff". Poetry.',
      score: s.messages.wip / total / 0.08 + (s.messages.averageSubjectLength < 22 ? 0.6 : 0),
      evidence: [
        `${fmt(s.messages.wip)} commits named like "wip"`,
        `Average subject: ${s.messages.averageSubjectLength} characters`,
      ],
    },
    {
      id: 'hopper',
      title: 'Repo Hopper',
      tagline: 'Why have one codebase when you can have twelve?',
      score: s.totals.repos / 8,
      evidence: [`Committed to ${s.totals.repos} repos`],
    },
    {
      id: 'shipper',
      title: 'The Shipper',
      tagline: 'Showed up and shipped all year.',
      score: 0.9,
      evidence: [`${fmt(s.totals.commits)} commits on ${s.totals.activeDays} days`, `Busiest month: ${monthName(s.busiestMonth.month)}`],
    },
  ];
  return all
    .map((a) => ({ ...a, evidence: a.evidence.filter(Boolean) }))
    .sort((a, b) => b.score - a.score);
}

const GENERIC_DIRS = new Set(
  'src lib app apps packages internal pkg cmd source modules features components pages views screens ui v1 v2 v3 test tests __tests__ spec specs unit integration e2e mock-data fixtures services controllers routes repositories models utils helpers hooks types common shared core public assets styles scripts'.split(
    ' ',
  ),
);

function areaOf(c: Commit): string {
  const scope = commitScope(c.subject);
  if (scope) return scope;
  const weights = new Map<string, number>();
  for (const f of c.files) {
    if (isGenerated(f.path)) continue;
    const parts = f.path.split('/').slice(0, -1).filter((p) => !GENERIC_DIRS.has(p) && !p.startsWith('.'));
    const key = parts.slice(0, 2).join('/') || 'root';
    bump(weights, key, f.additions + f.deletions + 1);
  }
  return [...weights.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 'misc';
}

const shortMonth = (date: string) => monthName(Number(date.slice(5, 7)) - 1);

/** A story built from rules, used when no API key is set or the AI call fails. */
export function ruleStory(commits: Commit[], s: Stats): Story {
  const groups = new Map<string, Commit[]>();
  for (const c of dedupe(commits)) {
    const key = `${c.repo}\u0000${areaOf(c)}`;
    groups.set(key, [...(groups.get(key) ?? []), c]);
  }
  const ranked = [...groups.entries()]
    .filter(([key, cs]) => cs.length >= 2 && !/\u0000(misc|root)$/.test(key))
    .map(([key, cs]) => {
      const lines = cs.reduce((a, c) => a + c.additions + c.deletions, 0);
      const feats = cs.filter((c) => ['feat', 'perf'].includes(commitType(c.subject)));
      return { key, cs, feats, score: cs.length * Math.log10(lines + 10) * (1 + feats.length / cs.length) };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, 6);

  const launches: Launch[] = ranked.map(({ key, cs, feats }) => {
    const [repo = '', area = ''] = key.split('\u0000');
    const sorted = [...cs].sort((a, b) => a.date.localeCompare(b.date));
    const highlights = (feats.length ? feats : cs)
      .slice()
      .sort((a, b) => b.additions + b.deletions - (a.additions + a.deletions))
      .slice(0, 2)
      .map((c) => stripPrefix(c.subject));
    const first = sorted[0]?.date ?? '';
    const last = sorted.at(-1)?.date ?? '';
    const span = shortMonth(first) === shortMonth(last) ? shortMonth(first) : `${shortMonth(first)}–${shortMonth(last)}`;
    return {
      title: area,
      description: `${cs.length} commits, ${span}. ${highlights.join('; ')}`,
      repo,
      start: dayOf(first),
      end: dayOf(last),
      commits: sorted.slice(-5).map((c) => c.hash.slice(0, 7)),
    };
  });

  const quarters: Quarter[] = [0, 1, 2, 3].map((q) => {
    const qc = commits.filter((c) => Math.floor((Number(c.date.slice(5, 7)) - 1) / 3) === q);
    const areas = new Map<string, number>();
    for (const c of qc) bump(areas, areaOf(c));
    const top = [...areas.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
    const feats = qc
      .filter((c) => commitType(c.subject) === 'feat')
      .sort((a, b) => b.additions + b.deletions - (a.additions + a.deletions))
      .slice(0, 3)
      .map((c) => stripPrefix(c.subject));
    return {
      label: `Q${q + 1}`,
      headline: qc.length ? `${fmt(qc.length)} commits${top ? `, mostly ${top}` : ''}` : 'Quiet quarter',
      bullets: feats,
    };
  });

  const [award, runnerUp] = s.archetypes;
  return {
    source: 'rules',
    headline: `${fmt(s.totals.commits)} commits across ${s.totals.repos} repo${s.totals.repos === 1 ? '' : 's'}`,
    launches,
    award: { title: award?.title ?? 'The Shipper', bullets: award?.evidence ?? [] },
    runnerUp: { title: runnerUp?.title ?? '', line: runnerUp?.tagline ?? '' },
    quarters,
    roast: roast(s),
  };
}

function roast(s: Stats): string {
  if (s.messages.wip > 10) return `${s.messages.wip} commits called "wip". Future you says thanks.`;
  if (s.nightShare > 0.25) return `${pct(s.nightShare)} of your commits landed after 10pm. Go to bed.`;
  if (s.weekendShare > 0.2) return `${pct(s.weekendShare)} weekend commits. Touch grass in 2027.`;
  if (s.reverts > 5) return `${s.reverts} reverts. Bold strategy.`;
  if (s.totals.deletions > s.totals.additions) return 'Negative lines of code. The best kind of productivity.';
  return `Your favorite word was "${s.words[0]?.name ?? 'fix'}".`;
}
