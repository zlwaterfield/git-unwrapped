import { C, c, fg, pad, width } from './ansi.js';

const GLYPHS: Record<string, string[]> = {
  '0': ['####', '#..#', '#..#', '#..#', '####'],
  '1': ['..#.', '.##.', '..#.', '..#.', '.###'],
  '2': ['####', '...#', '####', '#...', '####'],
  '3': ['####', '...#', '.###', '...#', '####'],
  '4': ['#..#', '#..#', '####', '...#', '...#'],
  '5': ['####', '#...', '####', '...#', '####'],
  '6': ['####', '#...', '####', '#..#', '####'],
  '7': ['####', '...#', '..#.', '.#..', '.#..'],
  '8': ['####', '#..#', '####', '#..#', '####'],
  '9': ['####', '#..#', '####', '...#', '####'],
  ',': ['..', '..', '..', '.#', '#.'],
  '.': ['.', '.', '.', '.', '#'],
  '%': ['#..#', '...#', '..#.', '.#..', '#..#'],
  '+': ['...', '.#.', '###', '.#.', '...'],
  '-': ['...', '...', '###', '...', '...'],
  ' ': ['..', '..', '..', '..', '..'],
};

const BIG_GRADIENT = ['#f0f6fc', '#d7f5dd', '#aff0bb', '#7ee787', '#39d353'];

/** Renders digits and a few symbols in a 5-row block font. Each pixel is two cells wide. */
export function bigText(text: string, colors: readonly string[] = BIG_GRADIENT, reveal = 1): string[] {
  const rows = ['', '', '', '', ''];
  for (const ch of text) {
    const glyph = GLYPHS[ch] ?? GLYPHS[' '];
    if (!glyph) continue;
    glyph.forEach((row, i) => {
      rows[i] += `${[...row].map((p) => (p === '#' ? '██' : '  ')).join('')}  `;
    });
  }
  const visible = Math.ceil(rows.length * reveal);
  return rows.map((r, i) => (i < visible ? fg(colors[i] ?? C.hi, r) : ' '.repeat(width(r))));
}

export const bigWidth = (text: string) => bigText(text).reduce((w, r) => Math.max(w, width(r)), 0);

const BLOCKS = ['', '▏', '▎', '▍', '▌', '▋', '▊', '▉'];

export function hbar(value: number, max: number, cells: number, color: string): string {
  const exact = max > 0 ? (value / max) * cells : 0;
  const full = Math.floor(exact);
  const part = BLOCKS[Math.round((exact - full) * 7)] ?? '';
  return fg(color, '█'.repeat(full) + part) + ' '.repeat(Math.max(0, cells - full - (part ? 1 : 0)));
}

const SPARK = '▁▂▃▄▅▆▇█';
export function sparkline(values: number[], color: string = C.g4): string {
  const max = Math.max(...values, 1);
  return fg(color, values.map((v) => (v === 0 ? ' ' : SPARK[Math.min(7, Math.floor((v / max) * 7.99))])).join(''));
}

const VBLOCKS = [' ', '▁', '▂', '▃', '▄', '▅', '▆', '▇', '█'];

/** Vertical bar chart, one column per value, `cellWidth` cells per column. */
export function vbars(values: number[], height: number, cellWidth: number, colorFor: (i: number) => string, t = 1): string[] {
  const max = Math.max(...values, 1);
  const lines: string[] = [];
  for (let row = height - 1; row >= 0; row -= 1) {
    let line = '';
    values.forEach((v, i) => {
      const level = (v / max) * height * 8 * t;
      const fill = Math.max(0, Math.min(8, Math.round(level - row * 8)));
      const block = (VBLOCKS[fill] ?? ' ').repeat(cellWidth - 1);
      line += `${fg(colorFor(i), block)} `;
    });
    lines.push(line);
  }
  return lines;
}

function heatLevel(n: number, max: number): number {
  if (n <= 0) return 0;
  const r = n / max;
  return r > 0.6 ? 4 : r > 0.35 ? 3 : r > 0.15 ? 2 : 1;
}

/** GitHub-style 7-row contribution grid. `reveal` (0..1) fills week columns left to right. */
export function heatmap(daily: Record<string, number>, year: number, opts: { compact: boolean; reveal?: number }): string[] {
  const start = Date.UTC(year, 0, 1);
  const startDow = (new Date(start).getUTCDay() + 6) % 7;
  const days = (Date.UTC(year + 1, 0, 1) - start) / 86_400_000;
  const weeks = Math.ceil((days + startDow) / 7);
  const values = Object.values(daily);
  const sorted = [...values].sort((a, b) => a - b);
  const max = sorted[Math.floor(sorted.length * 0.95)] ?? Math.max(...values, 1);
  const cell = opts.compact ? '■' : '■ ';
  const reveal = opts.reveal ?? 1;
  const rows: string[] = new Array(7).fill('');
  const monthRow: string[] = [];
  for (let w = 0; w < weeks; w += 1) {
    const shown = w / weeks <= reveal;
    for (let d = 0; d < 7; d += 1) {
      const offset = w * 7 + d - startDow;
      if (offset < 0 || offset >= days) {
        rows[d] += ' '.repeat(cell.length);
        continue;
      }
      const date = new Date(start + offset * 86_400_000).toISOString().slice(0, 10);
      const level = shown ? heatLevel(daily[date] ?? 0, Math.max(max, 1)) : 0;
      rows[d] += fg(C.heat[level] ?? C.bg2, cell);
      if (d === 0 || (w === 0 && offset === 0)) {
        const dt = new Date(start + offset * 86_400_000);
        if (dt.getUTCDate() <= 7) monthRow[w] = dt.toLocaleString('en-US', { month: 'short', timeZone: 'UTC' });
      }
    }
  }
  let labels = '';
  for (let w = 0; w < weeks; w += 1) {
    const label = monthRow[w];
    if (label && width(labels) <= w * cell.length) labels = pad(labels, w * cell.length) + label;
  }
  return [c.dim(labels), ...rows];
}

export function heatLegend(): string {
  return `${c.dim('less ')}${C.heat.map((h) => fg(h, '■')).join(' ')}${c.dim(' more')}`;
}

export function box(lines: string[], inner: number, color: string = C.line, title?: string): string[] {
  const top = title
    ? `╭─ ${title} ${'─'.repeat(Math.max(0, inner - width(title) - 3))}╮`
    : `╭${'─'.repeat(inner + 2)}╮`;
  return [
    fg(color, top),
    ...lines.map((l) => `${fg(color, '│')} ${pad(l, inner)} ${fg(color, '│')}`),
    fg(color, `╰${'─'.repeat(inner + 2)}╯`),
  ];
}

export const fmt = (n: number) => Math.round(n).toLocaleString('en-US');
export const ease = (t: number) => 1 - (1 - Math.min(1, Math.max(0, t))) ** 3;
/** Counts up to `n` as t goes 0..1. */
export const count = (n: number, t: number) => fmt(n * ease(t));
