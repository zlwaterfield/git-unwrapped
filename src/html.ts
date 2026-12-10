import { readFileSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Wrapped } from './types.js';

const ASSETS = resolve(dirname(fileURLToPath(import.meta.url)), '..', 'assets');
const TEMPLATE = join(ASSETS, 'page.html');

/** Inlines the font so the page makes no network requests. */
const fontFaces = () =>
  ([['Regular', 400], ['Bold', 700]] as const)
    .map(
      ([file, weight]) =>
        `@font-face{font-family:'JetBrains Mono';font-weight:${weight};font-display:swap;src:url(data:font/ttf;base64,${readFileSync(join(ASSETS, 'fonts', `JetBrainsMono-${file}.ttf`)).toString('base64')}) format('truetype')}`,
    )
    .join('\n');

/** JSON that is safe to inline in a <script> tag. */
const inline = (value: unknown) =>
  JSON.stringify(value)
    .replace(/</g, '\\u003c')
    .replace(new RegExp('\\u2028', 'g'), '\\u2028')
    .replace(new RegExp('\\u2029', 'g'), '\\u2029');

const escAttr = (s: string) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');

export function writeHtml(dir: string, wrapped: Wrapped, user: string, cards: string[]): string {
  const name = wrapped.stats.identity.name || user;
  const relCards = cards.map((c) => basename(c));
  const data = { ...wrapped, user, cards: relCards };
  const html = readFileSync(TEMPLATE, 'utf8')
    .replaceAll('__TITLE__', escAttr(`${name} · git wrapped ${wrapped.stats.year}`))
    .replace('__CARD__', escAttr(relCards[0] ?? ''))
    .replace('__FONTS__', fontFaces)
    .replace('__DATA__', () => inline(data));
  const path = join(dir, 'index.html');
  writeFileSync(path, html);
  return path;
}
