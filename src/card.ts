import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Stats, Story } from './types.js';

const FONT_DIR = resolve(dirname(fileURLToPath(import.meta.url)), '..', 'assets', 'fonts');
const FONT_FILES = ['Regular', 'Medium', 'Bold', 'ExtraBold'].map((w) => join(FONT_DIR, `JetBrainsMono-${w}.ttf`));
const P = {
  bg: '#0d1117',
  bg2: '#161b22',
  line: '#30363d',
  fg: '#c9d1d9',
  hi: '#f0f6fc',
  dim: '#8b949e',
  green: '#7ee787',
  g4: '#39d353',
  yellow: '#e3b341',
  purple: '#d2a8ff',
  blue: '#79c0ff',
  red: '#ff7b72',
  heat: ['#161b22', '#0e4429', '#006d32', '#26a641', '#39d353'],
};

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const fmt = (n: number) => Math.round(n).toLocaleString('en-US');
/** JetBrains Mono advances 0.6em per glyph. */
const fit = (s: string, px: number, maxWidth: number) => {
  const max = Math.floor(maxWidth / (px * 0.6));
  return s.length <= max ? s : `${s.slice(0, Math.max(1, max - 1))}…`;
};
const hour12 = (h: number) => `${h % 12 || 12}${h < 12 ? 'am' : 'pm'}`;
const shortDate = (d: string) =>
  d ? new Date(`${d}T12:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' }) : '';

function text(x: number, y: number, s: string, size: number, color: string, weight = 400, anchor: 'start' | 'end' | 'middle' = 'start') {
  return `<text x="${x}" y="${y}" font-family="JetBrains Mono" font-size="${size}" font-weight="${weight}" fill="${color}" text-anchor="${anchor}">${esc(s)}</text>`;
}

function star(cx: number, cy: number, r: number, color: string): string {
  const pts = Array.from({ length: 10 }, (_, i) => {
    const a = (Math.PI / 5) * i - Math.PI / 2;
    const rr = i % 2 === 0 ? r : r * 0.45;
    return `${(cx + rr * Math.cos(a)).toFixed(1)},${(cy + rr * Math.sin(a)).toFixed(1)}`;
  });
  return `<polygon points="${pts.join(' ')}" fill="${color}"/>`;
}

/** Drops commit-hash citations like (a1b2c3d, e4f5a6b), which mean nothing on an image. */
const uncite = (t: string) => t.replace(/\s*\((?:[0-9a-f]{7}(?:,\s*)?)+\)/g, '').trim();

function wrapText(s: string, px: number, maxWidth: number, maxLines: number): string[] {
  const perLine = Math.floor(maxWidth / (px * 0.6));
  const lines: string[] = [];
  let line = '';
  for (const word of s.split(/\s+/)) {
    if (line && line.length + 1 + word.length > perLine) {
      lines.push(line);
      line = word;
    } else line = line ? `${line} ${word}` : word;
  }
  if (line) lines.push(line);
  if (lines.length > maxLines) {
    const kept = lines.slice(0, maxLines);
    kept[maxLines - 1] = fit(`${kept[maxLines - 1]} …`, px, maxWidth);
    return kept;
  }
  return lines;
}

function heat(stats: Stats, x: number, y: number, cell: number, gap: number): string {
  const start = Date.UTC(stats.year, 0, 1);
  const startDow = (new Date(start).getUTCDay() + 6) % 7;
  const days = (Date.UTC(stats.year + 1, 0, 1) - start) / 86_400_000;
  const values = Object.values(stats.daily).sort((a, b) => a - b);
  const max = Math.max(values[Math.floor(values.length * 0.95)] ?? 1, 1);
  let out = '';
  for (let i = 0; i < days; i += 1) {
    const slot = i + startDow;
    const date = new Date(start + i * 86_400_000).toISOString().slice(0, 10);
    const n = stats.daily[date] ?? 0;
    const r = n / max;
    const level = n <= 0 ? 0 : r > 0.6 ? 4 : r > 0.35 ? 3 : r > 0.15 ? 2 : 1;
    out += `<rect x="${x + Math.floor(slot / 7) * (cell + gap)}" y="${y + (slot % 7) * (cell + gap)}" width="${cell}" height="${cell}" rx="${Math.max(2, cell / 6)}" fill="${P.heat[level]}"/>`;
  }
  return out;
}

function chrome(w: number, h: number, title: string, scale = 1): string {
  const bar = 48 * scale;
  return [
    `<rect width="${w}" height="${h}" fill="${P.bg}"/>`,
    `<rect width="${w}" height="${bar}" fill="${P.bg2}"/>`,
    `<rect y="${bar}" width="${w}" height="1" fill="${P.line}"/>`,
    ...['#ff5f57', '#febc2e', '#28c840'].map((col, i) => `<circle cx="${(28 + i * 22) * scale}" cy="${bar / 2}" r="${7 * scale}" fill="${col}"/>`),
    text(100 * scale, bar / 2 + 6 * scale, title, 16 * scale, P.dim),
  ].join('');
}

function highlights(stats: Stats): [string, string][] {
  const lang = stats.languages[0];
  const items: [string, string][] = [
    [`${stats.streak.days} days`, 'longest streak'],
    [shortDate(stats.busiestDay.date), `busiest day (${stats.busiestDay.count})`],
    [lang ? lang.name : '—', lang ? `${Math.round(lang.share * 100)}% of lines` : 'top language'],
    [hour12(stats.chronotype.peakHour), stats.chronotype.title.toLowerCase()],
  ];
  if (stats.aiCommits >= 10) items[3] = [`${Math.round((stats.aiCommits / Math.max(1, stats.totals.commits)) * 100)}%`, 'co-authored with AI'];
  return items;
}

export function landscapeSvg(stats: Stats, story: Story, user: string): string {
  const W = 1200;
  const H = 675;
  const name = stats.identity.name || user;
  const commits = fmt(stats.totals.commits);
  const numSize = commits.length > 6 ? 104 : 124;
  const parts = [
    chrome(W, H, `git wrapped — ${name}`),
    text(56, 100, `${user}@main`, 20, P.green, 500) +
      text(56 + (user.length + 6) * 12, 100, `~ $ git wrapped --since=${stats.year}-01-01`, 20, P.fg),
    text(52, 120 + numSize, commits, numSize, P.hi, 800),
    text(56 + commits.length * numSize * 0.6 + 8, 120 + numSize, 'commits', 40, P.g4, 800),
    text(56, 120 + numSize + 44, fit(`+${fmt(stats.totals.additions)} −${fmt(stats.totals.deletions)} lines · ${stats.totals.activeDays} active days · ${stats.totals.repos} repo${stats.totals.repos === 1 ? '' : 's'}`, 18, 640), 18, P.dim),
  ];
  const statsY = 360;
  highlights(stats).forEach(([v, l], i) => {
    const x = 56 + i * 170;
    parts.push(text(x, statsY, fit(v, 26, 160), 26, P.hi, 700), text(x, statsY + 26, fit(l, 14, 160), 14, P.dim));
  });
  const bx = 776;
  const bw = 368;
  const titleSize = [28, 24, 20].find((px) => wrapText(story.award.title, px, bw - 48, 9).length <= 2) ?? 20;
  const titleLines = wrapText(story.award.title, titleSize, bw - 48, 3);
  const titleLead = titleSize + 6;
  const bulletTop = 108 + 14 + titleLines.length * titleLead + 20;
  const maxBottom = 416;
  const lines: (readonly [boolean, string])[] = [];
  for (const bullet of story.award.bullets.slice(0, 3).map(uncite)) {
    const wrapped = wrapText(bullet, 14, bw - 74, 3).map((l, j) => [j === 0, l] as const);
    if (bulletTop + (lines.length + wrapped.length) * 20 > maxBottom - 16) break;
    lines.push(...wrapped);
  }
  const bh = bulletTop + lines.length * 20 + 4 - 76;
  parts.push(
    `<rect x="${bx}" y="76" width="${bw}" height="${bh}" rx="12" fill="rgba(227,179,65,0.07)" stroke="${P.yellow}" stroke-width="1.5"/>`,
    star(bx + 30, 103, 7, P.yellow),
    text(bx + 44, 108, 'ACHIEVEMENT UNLOCKED', 13, P.yellow, 700),
    ...titleLines.map((l, i) => text(bx + 24, 108 + 14 + (i + 1) * titleLead - 6, l, titleSize, P.hi, 800)),
  );
  lines.forEach(([first, l], i) => {
    const y = bulletTop + i * 20;
    parts.push((first ? text(bx + 24, y, '›', 14, P.yellow, 700) : '') + text(bx + 42, y, l, 14, P.fg));
  });
  parts.push(heat(stats, 56, 438, 16, 4));
  parts.push(
    text(56, 638, story.source === 'ai' && story.headline ? fit(story.headline, 16, 760) : `#gitwrapped ${stats.year}`, 16, P.dim),
    text(W - 56, 638, 'npx git-wrapped', 18, P.green, 700, 'end'),
  );
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">${parts.join('')}</svg>`;
}

export function storySvg(stats: Stats, story: Story, user: string): string {
  const W = 1080;
  const H = 1920;
  const name = stats.identity.name || user;
  const commits = fmt(stats.totals.commits);
  const numSize = commits.length > 6 ? 180 : 220;
  const parts = [
    chrome(W, H, `git wrapped — ${name}`, 1.4),
    text(64, 200, `$ git wrapped --since=${stats.year}-01-01`, 30, P.fg),
    text(64, 290, String(stats.year), 44, P.dim, 700),
    text(56, 290 + numSize, commits, numSize, P.hi, 800),
    text(64, 290 + numSize + 110, 'commits', 72, P.g4, 800),
    text(64, 290 + numSize + 170, fit(`+${fmt(stats.totals.additions)} −${fmt(stats.totals.deletions)} · ${stats.totals.activeDays} active days`, 28, W - 128), 28, P.dim),
  ];
  const gridY = 290 + numSize + 270;
  highlights(stats).forEach(([v, l], i) => {
    const x = 64 + (i % 2) * 480;
    const y = gridY + Math.floor(i / 2) * 120;
    parts.push(text(x, y, fit(v, 46, 440), 46, P.hi, 700), text(x, y + 40, fit(l, 24, 440), 24, P.dim));
  });
  parts.push(heat(stats, 64, gridY + 230, 15, 3.6));
  const bx = 64;
  const by = gridY + 420;
  const bw = W - 128;
  const bulletLines = story.award.bullets.slice(0, 3).map(uncite).flatMap((b) => wrapText(b, 26, bw - 90, 3).map((l, j) => [j === 0, l] as const));
  const titleLines = wrapText(story.award.title, 50, bw - 72, 2);
  const bh = 120 + titleLines.length * 60 + bulletLines.length * 40;
  parts.push(
    `<rect x="${bx}" y="${by}" width="${bw}" height="${bh}" rx="20" fill="rgba(227,179,65,0.07)" stroke="${P.yellow}" stroke-width="2"/>`,
    star(bx + 47, by + 48, 12, P.yellow),
    text(bx + 68, by + 56, 'ACHIEVEMENT UNLOCKED', 22, P.yellow, 700),
    ...titleLines.map((l, i) => text(bx + 36, by + 124 + i * 60, l, 50, P.hi, 800)),
  );
  bulletLines.forEach(([first, l], i) => {
    const y = by + 124 + titleLines.length * 60 + i * 40;
    parts.push((first ? text(bx + 36, y, '›', 26, P.yellow, 700) : '') + text(bx + 66, y, l, 26, P.fg));
  });
  let ly = by + bh + 90;
  if (story.launches.length && ly < H - 260) {
    parts.push(text(64, ly, '$ git log --oneline --top-launches', 26, P.dim));
    ly += 52;
    for (const l of story.launches.slice(0, 3)) {
      if (ly > H - 200) break;
      parts.push(text(64, ly, l.commits.at(-1) ?? '', 28, P.yellow) + text(64 + 8 * 17, ly, 'feat:', 28, P.purple) + text(64 + 14 * 17, ly, fit(l.title, 28, W - 64 - 14 * 17 - 64), 28, P.hi, 700));
      ly += 50;
    }
  }
  parts.push(
    text(64, H - 72, `#gitwrapped ${stats.year}`, 28, P.dim),
    text(W - 64, H - 72, 'npx git-wrapped', 32, P.green, 700, 'end'),
  );
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">${parts.join('')}</svg>`;
}

async function toPng(svg: string): Promise<Buffer> {
  const { Resvg } = await import('@resvg/resvg-js');
  const r = new Resvg(svg, { font: { fontFiles: FONT_FILES, loadSystemFonts: false, defaultFontFamily: 'JetBrains Mono' } });
  return r.render().asPng();
}

export async function writeCards(dir: string, stats: Stats, story: Story, user: string): Promise<string[]> {
  mkdirSync(dir, { recursive: true });
  const out: string[] = [];
  for (const [file, svg] of [
    [`git-wrapped-${stats.year}.png`, landscapeSvg(stats, story, user)],
    [`git-wrapped-${stats.year}-story.png`, storySvg(stats, story, user)],
  ] as const) {
    const path = join(dir, file);
    writeFileSync(path, await toPng(svg));
    out.push(path);
  }
  return out;
}

