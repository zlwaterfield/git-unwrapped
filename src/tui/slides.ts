import { monthName, stripPrefix } from '../stats.js';
import { homedir } from 'node:os';
import type { Stats, Story } from '../types.js';
import { C, bold, c, fg, pad, padLeft, truncate, width, wrap } from './ansi.js';
import { bigText, bigWidth, box, count, ease, fmt, hbar, heatLegend, heatmap, sparkline, vbars } from './widgets.js';

export interface SlideContext {
  stats: Stats;
  story: Story | null;
  storyStatus: string;
  outputs: { html?: string; cards: string[] } | null;
  /** Content width in cells. */
  w: number;
  user: string;
  interactive: boolean;
}

export interface Slide {
  id: string;
  needsStory?: boolean;
  render: (ctx: SlideContext, t: number) => string[];
}

const prompt = (ctx: SlideContext, cmd: string, t: number, at = 0.3) => {
  const shown = Math.ceil(cmd.length * Math.min(1, t / at));
  const caret = t < at + 0.15 ? fg(C.green, '█') : '';
  return `${c.green(`${ctx.user}@main`)} ${c.dim('~')} ${c.hi('$')} ${c.fg(cmd.slice(0, shown))}${caret}`;
};

/** Lines appear one after another once the prompt is typed. */
const reveal = (lines: string[], t: number, from = 0.3) => {
  const n = Math.ceil(lines.length * ease((t - from) / (1 - from)));
  return lines.map((l, i) => (i < n ? l : ''));
};

export const tilde = (p: string) => (p.startsWith(homedir()) ? `~${p.slice(homedir().length)}` : p);
const pctText = (n: number) => `${Math.round(n * 100)}%`;
const hour12 = (h: number) => `${h % 12 || 12}${h < 12 ? 'am' : 'pm'}`;
const longDate = (d: string) =>
  d ? new Date(`${d}T12:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' }) : '';
const TYPE_COLORS: Record<string, string> = {
  feat: C.purple,
  fix: C.red,
  refactor: C.blue,
  chore: C.dim,
  docs: C.cyan,
  test: C.yellow,
  perf: C.orange,
  ci: C.pink,
};

function statRow(items: [string, string][], w: number): string[] {
  const cellW = Math.max(14, Math.floor(w / items.length));
  const perRow = Math.max(1, Math.floor(w / cellW));
  const out: string[] = [];
  for (let i = 0; i < items.length; i += perRow) {
    const chunk = items.slice(i, i + perRow);
    out.push(chunk.map(([v]) => pad(bold(c.hi(v)), cellW)).join(''));
    out.push(chunk.map(([, l]) => pad(c.dim(l), cellW)).join(''));
    out.push('');
  }
  return out;
}

const cover: Slide = {
  id: 'cover',
  render(ctx, t) {
    const s = ctx.stats;
    const num = count(s.totals.commits, ease((t - 0.35) / 0.5));
    const big = bigWidth(fmt(s.totals.commits)) + 10 <= ctx.w ? bigText(num) : [bold(c.hi(num))];
    const compact = ctx.w < 110;
    return [
      prompt(ctx, `git unwrapped --since=${s.year}-01-01`, t, 0.25),
      ...reveal(
        [
          c.dim(`Counting objects: ${fmt(s.totals.commits)} commits across ${s.totals.repos} repo${s.totals.repos === 1 ? '' : 's'}, done.`),
          c.dim(`Resolving deltas: ${c.green(`+${fmt(s.totals.additions)}`)} ${c.red(`-${fmt(s.totals.deletions)}`)}, done.`),
          ...(s.github
            ? [c.dim(`Fetching @${s.github.login}: ${c.hi(fmt(s.github.pullRequests))} PRs, ${c.hi(fmt(s.github.reviews))} reviews, ${c.hi(fmt(s.github.issues))} issues, done.`)]
            : []),
          '',
          ...big.map((l, i) => (i === big.length - 1 ? `${l} ${bold(c.g4('commits'))}` : l)),
          '',
          ...statRow(
            [
              [fmt(s.totals.activeDays), 'active days'],
              [`${s.streak.days} days`, 'longest streak'],
              [longDate(s.busiestDay.date), `busiest day (${s.busiestDay.count})`],
              [monthName(s.busiestMonth.month), 'busiest month'],
            ],
            ctx.w,
          ),
          ...heatmap(s.daily, s.year, { compact, reveal: ease((t - 0.5) / 0.5) }),
          padLeft(heatLegend(), compact ? 53 : 106),
        ],
        t,
        0.25,
      ),
    ];
  },
};

const rhythm: Slide = {
  id: 'rhythm',
  render(ctx, t) {
    const s = ctx.stats;
    const cell = ctx.w >= 76 ? 3 : 2;
    const peak = s.chronotype.peakHour;
    const bars = vbars(s.hours, 6, cell, (i) => (i === peak ? C.yellow : i >= 22 || i < 5 ? C.purple : C.g4), ease((t - 0.3) / 0.6));
    const axis = s.hours.map((_, i) => (i % 6 === 0 ? pad(hour12(i), cell * 6) : '')).join('');
    const days = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
    const maxDay = Math.max(...s.weekdays, 1);
    const barW = Math.min(40, ctx.w - 20);
    return [
      prompt(ctx, 'git unwrapped --clock', t),
      ...reveal(
        [
          '',
          `${c.dim('You are a')} ${bold(c.yellow(s.chronotype.title))}${c.dim(`. Peak hour: ${hour12(peak)}.`)}`,
          '',
          ...bars,
          c.dim(axis),
          '',
          ...days.map(
            (d, i) =>
              `${c.dim(pad(d, 5))}${hbar((s.weekdays[i] ?? 0) * ease((t - 0.4) / 0.6), maxDay, barW, i >= 5 ? C.purple : C.g4)} ${c.hi(fmt(s.weekdays[i] ?? 0))}`,
          ),
          '',
          c.dim(`${pctText(s.weekendShare)} on weekends · ${pctText(s.nightShare)} after 10pm · ${pctText(s.earlyShare)} before 9am`),
        ],
        t,
      ),
    ];
  },
};

const momentum: Slide = {
  id: 'momentum',
  render(ctx, t) {
    const s = ctx.stats;
    const maxMonth = Math.max(...s.months, 1);
    const barW = Math.min(46, ctx.w - 20);
    return [
      prompt(ctx, 'git unwrapped --months', t),
      ...reveal(
        [
          '',
          ...s.months.map((m, i) => {
            const isPeak = i === s.busiestMonth.month;
            return `${c.dim(pad(monthName(i), 5))}${hbar(m * ease((t - 0.3) / 0.6), maxMonth, barW, isPeak ? C.yellow : C.g4)} ${isPeak ? c.yellow(fmt(m)) : c.hi(fmt(m))}`;
          }),
          '',
          `${c.dim('Longest streak:')} ${bold(c.hi(`${s.streak.days} days`))} ${c.dim(`(${longDate(s.streak.start)} → ${longDate(s.streak.end)})`)}`,
          `${c.dim('Busiest day:')}   ${bold(c.hi(longDate(s.busiestDay.date)))} ${c.dim(`with ${s.busiestDay.count} commits`)}`,
          s.first ? `${c.dim('First commit:')}  ${c.yellow(s.first.hash)} ${truncate(c.fg(s.first.subject), ctx.w - 24)}` : '',
          s.last ? `${c.dim('Latest commit:')} ${c.yellow(s.last.hash)} ${truncate(c.fg(s.last.subject), ctx.w - 24)}` : '',
        ],
        t,
      ),
    ];
  },
};

const languages: Slide = {
  id: 'languages',
  render(ctx, t) {
    const s = ctx.stats;
    const top = s.languages.slice(0, 8);
    const maxShare = top[0]?.share ?? 1;
    const barW = Math.min(44, ctx.w - 30);
    return [
      prompt(ctx, 'git unwrapped --languages', t),
      ...reveal(
        [
          '',
          top.length ? `${c.dim('Mostly')} ${bold(fg(top[0]?.color ?? C.hi, top[0]?.name ?? ''))}${c.dim(`, ${fmt(top[0]?.lines ?? 0)} lines changed.`)}` : c.dim('No source files found.'),
          '',
          ...top.map(
            (l) => `${pad(fg(l.color, l.name), 13)}${hbar(l.share * ease((t - 0.3) / 0.6), maxShare, barW, l.color)} ${c.hi(padLeft(pctText(l.share), 4))}`,
          ),
          '',
          c.dim(`${fmt(s.totals.files)} files touched · biggest commit ${s.biggest ? `${s.biggest.hash} (+${fmt(s.biggest.additions)} -${fmt(s.biggest.deletions)})` : 'n/a'}`),
          s.biggest ? c.dim(`  "${truncate(stripPrefix(s.biggest.subject), ctx.w - 6)}"`) : '',
        ],
        t,
      ),
    ];
  },
};

const repos: Slide = {
  id: 'repos',
  render(ctx, t) {
    const s = ctx.stats;
    const top = s.repos.slice(0, 8);
    const nameW = Math.min(36, Math.max(...top.map((r) => r.name.length), 8) + 2);
    return [
      prompt(ctx, 'git unwrapped --repos', t),
      ...reveal(
        [
          '',
          `${c.dim('Committed to')} ${bold(c.hi(String(s.totals.repos)))} ${c.dim(`repo${s.totals.repos === 1 ? '' : 's'}. Home base: ${top[0]?.name ?? ''}.`)}`,
          '',
          c.dim(`${pad('repo', nameW)}${pad('commits', 10)}${pad('lines', 18)}Jan → Dec`),
          ...top.map(
            (r) =>
              `${pad(c.blue(truncate(r.name, nameW - 2)), nameW)}${pad(c.hi(fmt(r.commits)), 10)}${pad(`${c.green(`+${fmt(r.additions)}`)} ${c.red(`-${fmt(r.deletions)}`)}`, 18)}${sparkline(r.months)}`,
          ),
        ],
        t,
      ),
    ];
  },
};

const voice: Slide = {
  id: 'voice',
  render(ctx, t) {
    const s = ctx.stats;
    const total = Math.max(1, s.totals.commits);
    const types = s.types.filter((x) => x.name !== 'other').slice(0, 6);
    const barW = Math.min(40, ctx.w - 24);
    const words = s.words.slice(0, 10).map((w, i) => (i === 0 ? bold(c.yellow(w.name)) : c.fg(w.name)) + c.dim(` ${w.count}`));
    const wordLines = wrap(words.join('   '), ctx.w);
    return [
      prompt(ctx, 'git unwrapped --messages', t),
      ...reveal(
        [
          '',
          ...types.map(
            (x) =>
              `${pad(fg(TYPE_COLORS[x.name] ?? C.fg, `${x.name}:`), 11)}${hbar(x.count * ease((t - 0.3) / 0.6), types[0]?.count ?? 1, barW, TYPE_COLORS[x.name] ?? C.fg)} ${c.hi(fmt(x.count))} ${c.dim(pctText(x.count / total))}`,
          ),
          '',
          c.dim('Favorite words:'),
          ...wordLines,
          '',
          s.messages.shortest ? `${c.dim('Shortest message:')} ${c.fg(`"${truncate(s.messages.shortest.subject, ctx.w - 22)}"`)}` : '',
          `${c.dim('Average subject:')}  ${c.hi(String(s.messages.averageSubjectLength))} ${c.dim('characters')}${s.messages.wip ? c.dim(` · ${s.messages.wip} "wip" commits`) : ''}`,
        ],
        t,
      ),
    ];
  },
};

const collaborators: Slide = {
  id: 'collaborators',
  render(ctx, t) {
    const s = ctx.stats;
    const list = s.coAuthors.slice(0, 8);
    const max = list[0]?.count ?? 1;
    const barW = Math.min(30, ctx.w - 40);
    const aiShare = s.aiCommits / Math.max(1, s.totals.commits);
    return [
      prompt(ctx, 'git unwrapped --coauthors', t),
      ...reveal(
        [
          '',
          s.aiCommits
            ? `${bold(c.hi(fmt(s.aiCommits)))} ${c.dim('commits')} ${c.dim(`(${pctText(aiShare)})`)} ${c.dim('were co-authored with')} ${bold(c.purple('AI'))}${c.dim('.')}`
            : c.dim('Your co-authors this year:'),
          '',
          ...list.map(
            (a) =>
              `${pad(a.ai ? c.purple(`✦ ${truncate(a.name, 22)}`) : c.blue(`  ${truncate(a.name, 22)}`), 26)}${hbar(a.count * ease((t - 0.3) / 0.6), max, barW, a.ai ? C.purple : C.blue)} ${c.hi(fmt(a.count))}`,
          ),
        ],
        t,
      ),
    ];
  },
};

const SPIN = ['⠋', '⠙', '⠹', '⠸', '⠼', '⠴', '⠦', '⠧', '⠇', '⠏'];

function pending(ctx: SlideContext, cmd: string): string[] {
  const frame = SPIN[Math.floor(Date.now() / 90) % SPIN.length] ?? '';
  return [prompt(ctx, cmd, 1), '', `${c.green(frame)} ${c.dim(ctx.storyStatus || 'Claude is reading your commits…')}`];
}

const launches: Slide = {
  id: 'launches',
  needsStory: true,
  render(ctx, t) {
    const cmd = 'git unwrapped --launches';
    const story = ctx.story;
    if (!story) return pending(ctx, cmd);
    const lines: string[] = [''];
    if (story.headline) lines.push(bold(c.hi(story.headline)), '');
    for (const l of story.launches.slice(0, 6)) {
      lines.push(`${c.yellow(l.commits.at(-1) ?? '')} ${c.purple('feat:')} ${bold(c.hi(truncate(l.title, ctx.w - 16)))}`);
      for (const d of wrap(l.description, ctx.w - 8).slice(0, 2)) lines.push(`        ${c.dim(d)}`);
    }
    if (story.source === 'rules') lines.push('', c.dim('# Set an Anthropic API key and Claude will name these for you: git unwrapped login'));
    return [prompt(ctx, cmd, t), ...reveal(lines, t)];
  },
};

const award: Slide = {
  id: 'award',
  needsStory: true,
  render(ctx, t) {
    const cmd = 'git unwrapped --award';
    const story = ctx.story;
    if (!story) return pending(ctx, cmd);
    const inner = Math.min(70, ctx.w - 4);
    const body = [
      c.yellow('★ ACHIEVEMENT UNLOCKED'),
      '',
      bold(c.hi(story.award.title)),
      '',
      ...story.award.bullets.flatMap((b) => wrap(b, inner - 2).map((l, i) => `${i === 0 ? c.yellow('›') : ' '} ${c.fg(l)}`)),
    ];
    return [
      prompt(ctx, cmd, t),
      ...reveal(
        [
          '',
          ...box(body, inner, C.yellow),
          '',
          story.runnerUp.title ? `${c.dim('Runner-up:')} ${bold(c.hi(story.runnerUp.title))}${story.runnerUp.line ? c.dim(`: ${story.runnerUp.line}`) : ''}` : '',
          '',
          ...wrap(`# ${story.roast}`, ctx.w).map((l) => c.dim(l)),
        ],
        t,
      ),
    ];
  },
};

const quarters: Slide = {
  id: 'quarters',
  needsStory: true,
  render(ctx, t) {
    const cmd = 'git unwrapped --by-quarter';
    const story = ctx.story;
    if (!story) return pending(ctx, cmd);
    const colors = [C.blue, C.purple, C.orange, C.g4];
    const side = ctx.w >= 100;
    const inner = side ? Math.floor(ctx.w / 2) - 5 : ctx.w - 4;
    const boxes = story.quarters.map((q, i) =>
      box(
        [
          bold(fg(colors[i] ?? C.hi, q.label)) + c.dim(` · ${truncate(q.headline, inner - 6)}`),
          ...q.bullets.slice(0, 3).flatMap((b) => wrap(b, inner - 2).slice(0, 2).map((l, j) => `${j === 0 ? c.green('+') : ' '} ${c.fg(l)}`)),
        ],
        inner,
      ),
    );
    const lines: string[] = [''];
    if (side) {
      for (let i = 0; i < boxes.length; i += 2) {
        const a = boxes[i] ?? [];
        const b = boxes[i + 1] ?? [];
        const h = Math.max(a.length, b.length);
        for (let r = 0; r < h; r += 1) lines.push(`${pad(a[r] ?? '', inner + 5)} ${b[r] ?? ''}`);
      }
    } else for (const b of boxes) lines.push(...b);
    return [prompt(ctx, cmd, t), ...reveal(lines, t)];
  },
};

const outro: Slide = {
  id: 'outro',
  needsStory: true,
  render(ctx, t) {
    const s = ctx.stats;
    const out = ctx.outputs;
    const cmd = 'git unwrapped --share';
    if (!out) return pending(ctx, cmd);
    const lines = [
      '',
      `${c.green('✓')} ${bold(c.hi(`That's a wrap on ${s.year}.`))}`,
      '',
      ...(out.html ? [`${c.dim('Your page   ')} ${c.blue(tilde(out.html))}`] : []),
      ...out.cards.map((p, i) => `${c.dim(i === 0 ? 'Share cards ' : '            ')} ${c.blue(tilde(p))}`),
      '',
      ...(ctx.interactive ? [`${c.dim('Press')} ${bold(c.hi('o'))} ${c.dim('to open your page,')} ${bold(c.hi('q'))} ${c.dim('to quit.')}`, ''] : []),
      c.dim('Share a card. Get yours: npx git-unwrapped'),
    ];
    return [prompt(ctx, cmd, t), ...reveal(lines, t)];
  },
};

/** The slides to play. `all` keeps slides that would be empty for this year, for flags that ask for one by name. */
export function buildSlides(stats: Stats, opts: { all?: boolean } = {}): Slide[] {
  const slides = [cover, rhythm, momentum, languages];
  if (opts.all || stats.repos.length > 1) slides.push(repos);
  slides.push(voice);
  if (opts.all || stats.coAuthors.length) slides.push(collaborators);
  slides.push(launches, award, quarters, outro);
  return slides;
}

/** Wraps slide content in a terminal-window frame of `w` inner cells. */
export function frame(content: string[], w: number, title: string, index: number, total: number, interactive = true): string[] {
  const lights = `${fg('#ff5f57', '●')} ${fg('#febc2e', '●')} ${fg('#28c840', '●')}`;
  const titleText = c.dim(truncate(title, w - 12));
  const dots = Array.from({ length: total }, (_, i) => (i === index ? c.g4('●') : c.dim('·'))).join(' ');
  const hint = interactive ? c.dim('←/→ navigate · q quit') : '';
  const body = content.map((l) => truncate(l, w));
  return [
    fg(C.line, `╭${'─'.repeat(w + 2)}╮`),
    `${fg(C.line, '│')} ${pad(`${lights}  ${titleText}`, w)} ${fg(C.line, '│')}`,
    fg(C.line, `├${'─'.repeat(w + 2)}┤`),
    `${fg(C.line, '│')} ${' '.repeat(w)} ${fg(C.line, '│')}`,
    ...body.map((l) => `${fg(C.line, '│')} ${pad(l, w)} ${fg(C.line, '│')}`),
    `${fg(C.line, '│')} ${' '.repeat(w)} ${fg(C.line, '│')}`,
    fg(C.line, `╰${'─'.repeat(w + 2)}╯`),
    ` ${dots}${' '.repeat(Math.max(1, w - width(dots) - width(hint)))}${hint}`,
  ];
}
