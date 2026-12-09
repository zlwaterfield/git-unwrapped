import { emitKeypressEvents } from 'node:readline';
import { term, width } from './ansi.js';
import { type Slide, type SlideContext, frame } from './slides.js';

const DURATION = 1100;
const FPS = 30;

export interface PlayerOptions {
  slides: Slide[];
  context: () => SlideContext;
  title: string;
  onOpen?: () => void;
}

function layout(ctx: SlideContext): { w: number; cols: number; rows: number } {
  const cols = process.stdout.columns || 100;
  const rows = process.stdout.rows || 32;
  return { w: Math.max(40, Math.min(cols - 4, 112)), cols, rows };
}

let lastFrame = '';

function draw(lines: string[], cols: number, rows: number) {
  const top = Math.max(0, Math.floor((rows - lines.length) / 2));
  const left = Math.max(0, Math.floor((cols - Math.max(...lines.map(width))) / 2));
  const indent = ' '.repeat(left);
  const visible = lines.slice(0, rows);
  let out = term.home;
  for (let i = 0; i < top; i += 1) out += `${term.clearLine}\n`;
  out += visible.map((l) => `${term.clearLine}${indent}${l}`).join('\n');
  out += `\n${term.clearDown}`;
  if (out === lastFrame) return;
  lastFrame = out;
  process.stdout.write(out);
}

/** Plays the slides full-screen until the viewer quits. Resolves once the terminal is restored. */
export function play(options: PlayerOptions): Promise<void> {
  const { slides } = options;
  return new Promise((resolve) => {
    let index = 0;
    let started = Date.now();
    let storyWasReady = options.context().story !== null;
    const stdin = process.stdin;

    const render = () => {
      const base = options.context();
      const { w, cols, rows } = layout(base);
      const ctx = { ...base, w };
      const slide = slides[index];
      if (!slide) return;
      if (slide.needsStory && ctx.story && !storyWasReady) {
        storyWasReady = true;
        started = Date.now();
      }
      const t = Math.min(1, (Date.now() - started) / DURATION);
      let content = slide.render(ctx, t);
      if (content.length + 8 > rows) content = content.filter((l, i) => i === 0 || l.trim() !== '');
      draw(frame(content, w, options.title, index, slides.length), cols, rows);
    };

    const go = (next: number) => {
      index = Math.max(0, Math.min(slides.length - 1, next));
      started = Date.now();
      storyWasReady = options.context().story !== null;
      lastFrame = '';
      process.stdout.write(term.clear);
      render();
    };

    const timer = setInterval(render, 1000 / FPS);

    const cleanup = () => {
      clearInterval(timer);
      stdin.off('keypress', onKey);
      process.stdout.off('resize', onResize);
      if (stdin.isTTY) stdin.setRawMode(false);
      stdin.pause();
      process.stdout.write(term.show + term.altOff);
      resolve();
    };

    const onResize = () => {
      lastFrame = '';
      process.stdout.write(term.clear);
      render();
    };

    const onKey = (_: string, key: { name?: string; ctrl?: boolean; sequence?: string }) => {
      const name = key?.name ?? '';
      if ((key?.ctrl && name === 'c') || name === 'q' || name === 'escape') return cleanup();
      const animating = Date.now() - started < DURATION;
      if (['right', 'space', 'return', 'l', 'n', 'down', 'j'].includes(name)) {
        if (animating) started = Date.now() - DURATION;
        else if (index === slides.length - 1) return cleanup();
        else go(index + 1);
      } else if (['left', 'backspace', 'h', 'p', 'up', 'k'].includes(name)) go(index - 1);
      else if (name === 'o' && options.onOpen) options.onOpen();
    };

    emitKeypressEvents(stdin);
    if (stdin.isTTY) stdin.setRawMode(true);
    stdin.resume();
    stdin.on('keypress', onKey);
    process.stdout.on('resize', onResize);
    process.stdout.write(term.altOn + term.hide + term.clear);
    render();
  });
}

/** Prints every slide fully rendered, for non-interactive terminals and --plain. */
export function printAll(slides: Slide[], ctx: SlideContext, title: string) {
  const cols = process.stdout.columns || 100;
  const w = Math.max(40, Math.min(cols - 4, 112));
  for (const [i, slide] of slides.entries()) {
    process.stdout.write(`${frame(slide.render({ ...ctx, w }, 1), w, title, i, slides.length, false).join('\n')}\n\n`);
  }
}
