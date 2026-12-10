export interface Commit {
  hash: string;
  repo: string;
  author: string;
  email: string;
  /** Author-local ISO timestamp, e.g. 2026-03-05T23:12:44-08:00. */
  date: string;
  subject: string;
  body: string;
  coAuthors: string[];
  additions: number;
  deletions: number;
  files: { path: string; additions: number; deletions: number }[];
  /** Set for commits read from GitHub, whose file list isn't available: their lines count toward this language. */
  language?: { name: string; color: string };
}

export interface Identity {
  name: string;
  emails: string[];
}

export interface Named {
  name: string;
  count: number;
}

export interface CommitRef {
  hash: string;
  repo: string;
  date: string;
  subject: string;
  additions: number;
  deletions: number;
}

export interface Language {
  name: string;
  color: string;
  lines: number;
  share: number;
}

export interface RepoStat {
  name: string;
  commits: number;
  additions: number;
  deletions: number;
  /** Commits per month, Jan first. */
  months: number[];
}

export interface Archetype {
  id: string;
  title: string;
  tagline: string;
  evidence: string[];
  score: number;
}

export interface Launch {
  title: string;
  description: string;
  repo: string;
  start: string;
  end: string;
  commits: string[];
}

export interface Quarter {
  label: string;
  headline: string;
  bullets: string[];
}

export interface Story {
  source: 'ai' | 'rules';
  headline: string;
  launches: Launch[];
  award: { title: string; bullets: string[] };
  runnerUp: { title: string; line: string };
  quarters: Quarter[];
  roast: string;
  model?: string;
  costUsd?: number;
}

export interface Stats {
  year: number;
  identity: Identity;
  repos: RepoStat[];
  totals: {
    commits: number;
    additions: number;
    deletions: number;
    files: number;
    activeDays: number;
    repos: number;
  };
  daily: Record<string, number>;
  /** 0-based hour in the author's local time. */
  hours: number[];
  /** Monday first. */
  weekdays: number[];
  months: number[];
  streak: { days: number; start: string; end: string };
  busiestDay: { date: string; count: number };
  busiestMonth: { month: number; count: number };
  weekendShare: number;
  nightShare: number;
  earlyShare: number;
  chronotype: { title: string; peakHour: number };
  languages: Language[];
  types: Named[];
  words: Named[];
  messages: {
    averageSubjectLength: number;
    shortest: CommitRef | null;
    longest: CommitRef | null;
    wip: number;
  };
  coAuthors: (Named & { ai: boolean })[];
  aiCommits: number;
  reverts: number;
  biggest: CommitRef | null;
  first: CommitRef | null;
  last: CommitRef | null;
  archetypes: Archetype[];
  github?: GitHubTotals;
}

export interface GitHubTotals {
  login: string;
  contributions: number;
  pullRequests: number;
  reviews: number;
  issues: number;
  privateContributions: number;
}

export interface Wrapped {
  stats: Stats;
  story: Story;
  commits: CommitRef[];
  generatedAt: string;
}
