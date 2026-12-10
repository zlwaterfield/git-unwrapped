// Renders docs/images/{logo.svg,logo.png,banner.png}. Run: node scripts/brand.mjs
import { writeFileSync } from 'node:fs';
import { Resvg } from '@resvg/resvg-js';

const GREENS = ['#0e4429', '#006d32', '#26a641', '#39d353'];
const RIBBON = '#e3b341';
const RIBBON_DARK = '#b8902a';
const LEVELS = [
  [1, 2, 3, 0, 2, 1, 3],
  [2, 3, 1, 0, 3, 2, 1],
  [3, 1, 2, 0, 1, 3, 2],
  [0, 0, 0, 0, 0, 0, 0],
  [1, 3, 2, 0, 2, 1, 3],
  [2, 1, 3, 0, 3, 2, 1],
  [3, 2, 1, 0, 1, 3, 2],
];
const BOW = [
  [1, -2, RIBBON_DARK],
  [2, -2, RIBBON],
  [4, -2, RIBBON],
  [5, -2, RIBBON_DARK],
  [2, -1, RIBBON],
  [3, -1, RIBBON_DARK],
  [4, -1, RIBBON],
];

/** A 7x7 contribution grid wrapped in a ribbon, with a bow on top. */
function gift(x0, y0, cell, gap) {
  const step = cell + gap;
  const square = (c, r, fill) =>
    `<rect x="${x0 + c * step}" y="${y0 + r * step}" width="${cell}" height="${cell}" rx="${cell * 0.18}" fill="${fill}"/>`;
  let out = '';
  for (let r = 0; r < 7; r += 1) for (let c = 0; c < 7; c += 1) out += square(c, r, r === 3 || c === 3 ? RIBBON : GREENS[LEVELS[r][c]]);
  for (const [c, r, fill] of BOW) out += square(c, r, fill);
  return out;
}

const cell = 22;
const gap = 5;
const step = cell + gap;
const logoW = 7 * step - gap;
const logoH = 9 * step - gap;
const logo = `<svg xmlns="http://www.w3.org/2000/svg" width="${logoW}" height="${logoH}" viewBox="0 0 ${logoW} ${logoH}">${gift(0, 2 * step, cell, gap)}</svg>`;

const font = {
  fontFiles: ['Regular', 'Bold', 'ExtraBold'].map((w) => `assets/fonts/JetBrainsMono-${w}.ttf`),
  loadSystemFonts: false,
  defaultFontFamily: 'JetBrains Mono',
};
const png = (svg, out, width) => writeFileSync(out, new Resvg(svg, { font, fitTo: { mode: 'width', value: width } }).render().asPng());
const text = (x, y, s, size, fill, weight = 400) =>
  `<text x="${x}" y="${y}" font-family="JetBrains Mono" font-size="${size}" font-weight="${weight}" fill="${fill}">${s}</text>`;

const W = 1280;
const H = 400;
const banner = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
<rect width="${W}" height="${H}" rx="20" fill="#0d1117"/>
<rect x="0.5" y="0.5" width="${W - 1}" height="${H - 1}" rx="20" fill="none" stroke="#30363d"/>
${['#ff5f57', '#febc2e', '#28c840'].map((c, i) => `<circle cx="${32 + i * 22}" cy="30" r="7" fill="${c}"/>`).join('')}
${gift(150, 78 + 2 * step, cell, gap)}
${text(430, 196, 'git', 92, '#8b949e', 800)}${text(430 + 4 * 55.2, 196, 'wrapped', 92, '#39d353', 800)}
${text(434, 248, 'Your year in git, wrapped.', 28, '#c9d1d9')}
<rect x="432" y="282" width="356" height="54" rx="10" fill="#161b22" stroke="#30363d"/>
${text(454, 317, '<tspan fill="#7ee787">$</tspan> npx git-wrapped', 24, '#f0f6fc', 700)}
</svg>`;

writeFileSync('docs/images/logo.svg', `${logo}\n`);
png(logo, 'docs/images/logo.png', 512);
png(banner, 'docs/images/banner.png', W * 2);
