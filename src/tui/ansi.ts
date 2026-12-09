export type ColorMode = 'truecolor' | '256' | 'none';

export function detectColorMode(stream: NodeJS.WriteStream = process.stdout): ColorMode {
  if (process.env.NO_COLOR || process.env.TERM === 'dumb' || !stream.isTTY) return 'none';
  if (process.env.FORCE_COLOR === '0') return 'none';
  const ct = process.env.COLORTERM ?? '';
  if (/truecolor|24bit/i.test(ct) || process.env.TERM_PROGRAM === 'iTerm.app' || process.env.WT_SESSION) return 'truecolor';
  if (process.env.TERM_PROGRAM === 'Apple_Terminal') return '256';
  return /256|kitty|alacritty|wezterm|ghostty/i.test(process.env.TERM ?? '') ? 'truecolor' : '256';
}

let mode: ColorMode = 'none';
export const setColorMode = (m: ColorMode) => {
  mode = m;
};
export const colorMode = () => mode;

const hexToRgb = (hex: string): [number, number, number] => {
  const n = Number.parseInt(hex.replace('#', ''), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};

const to256 = ([r, g, b]: [number, number, number]) => {
  if (r === g && g === b) return r < 8 ? 16 : r > 248 ? 231 : Math.round(((r - 8) / 247) * 24) + 232;
  const c = (v: number) => Math.round((v / 255) * 5);
  return 16 + 36 * c(r) + 6 * c(g) + c(b);
};

const code = (hex: string, layer: 38 | 48) => {
  const rgb = hexToRgb(hex);
  return mode === 'truecolor' ? `\x1b[${layer};2;${rgb.join(';')}m` : `\x1b[${layer};5;${to256(rgb)}m`;
};

export const fg = (hex: string, text: string) => (mode === 'none' ? text : `${code(hex, 38)}${text}\x1b[39m`);
export const bg = (hex: string, text: string) => (mode === 'none' ? text : `${code(hex, 48)}${text}\x1b[49m`);
export const bold = (text: string) => (mode === 'none' ? text : `\x1b[1m${text}\x1b[22m`);
export const dimText = (text: string) => (mode === 'none' ? text : `\x1b[2m${text}\x1b[22m`);

export const C = {
  bg: '#0d1117',
  bg2: '#161b22',
  line: '#30363d',
  fg: '#c9d1d9',
  hi: '#f0f6fc',
  dim: '#8b949e',
  green: '#7ee787',
  g4: '#39d353',
  blue: '#79c0ff',
  purple: '#d2a8ff',
  orange: '#ffa657',
  yellow: '#e3b341',
  red: '#ff7b72',
  cyan: '#56d4dd',
  pink: '#f778ba',
  heat: ['#161b22', '#0e4429', '#006d32', '#26a641', '#39d353'],
} as const;

export const c = {
  fg: (t: string) => fg(C.fg, t),
  hi: (t: string) => fg(C.hi, t),
  dim: (t: string) => fg(C.dim, t),
  green: (t: string) => fg(C.green, t),
  g4: (t: string) => fg(C.g4, t),
  blue: (t: string) => fg(C.blue, t),
  purple: (t: string) => fg(C.purple, t),
  orange: (t: string) => fg(C.orange, t),
  yellow: (t: string) => fg(C.yellow, t),
  red: (t: string) => fg(C.red, t),
  cyan: (t: string) => fg(C.cyan, t),
  pink: (t: string) => fg(C.pink, t),
};

// eslint-disable-next-line no-control-regex
const ANSI = /\x1b\[[0-9;]*m/g;
export const strip = (text: string) => text.replace(ANSI, '');

/** Display width, counting CJK and emoji as two cells. */
export function width(text: string): number {
  let w = 0;
  for (const ch of strip(text)) {
    const cp = ch.codePointAt(0) ?? 0;
    w += cp >= 0x1100 && (cp <= 0x115f || (cp >= 0x2e80 && cp <= 0xa4cf) || (cp >= 0xac00 && cp <= 0xd7a3) || (cp >= 0xf900 && cp <= 0xfaff) || (cp >= 0x1f300 && cp <= 0x1faff)) ? 2 : 1;
  }
  return w;
}

export const pad = (text: string, w: number) => text + ' '.repeat(Math.max(0, w - width(text)));
export const padLeft = (text: string, w: number) => ' '.repeat(Math.max(0, w - width(text))) + text;

/** Truncates visible text to `w` cells, keeping ANSI codes intact. */
export function truncate(text: string, w: number): string {
  if (width(text) <= w) return text;
  let out = '';
  let used = 0;
  const parts = text.split(/(\x1b\[[0-9;]*m)/);
  for (const part of parts) {
    if (part.startsWith('\x1b[')) {
      out += part;
      continue;
    }
    for (const ch of part) {
      const cw = width(ch);
      if (used + cw > w - 1) return `${out}…${mode === 'none' ? '' : '\x1b[0m'}`;
      out += ch;
      used += cw;
    }
  }
  return out;
}

export function wrap(text: string, w: number): string[] {
  const lines: string[] = [];
  let line = '';
  for (const word of text.split(/\s+/)) {
    if (!word) continue;
    if (line && width(line) + 1 + width(word) > w) {
      lines.push(line);
      line = word;
    } else line = line ? `${line} ${word}` : word;
  }
  if (line) lines.push(line);
  return lines;
}

export const term = {
  altOn: '\x1b[?1049h',
  altOff: '\x1b[?1049l',
  hide: '\x1b[?25l',
  show: '\x1b[?25h',
  home: '\x1b[H',
  clear: '\x1b[2J',
  clearLine: '\x1b[2K',
  clearDown: '\x1b[J',
};
