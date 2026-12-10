// Renders docs/images/{logo.svg,logo.png,banner.png}. Run: node scripts/brand.mjs
import { writeFileSync } from 'node:fs';
import { Resvg } from '@resvg/resvg-js';

const RIBBON = '#e3b341';
const RIBBON_DARK = '#b8902a';
const RIBBON_LIGHT = '#f2cc6b';
const RIBBON_OPACITY = 0.78;
const GREENS = ['#006d32', '#39d353', '#26a641', '#0e4429', '#39d353', '#26a641', '#0e4429', '#39d353', '#26a641', '#006d32', '#39d353', '#26a641', '#006d32', '#39d353', '#26a641'];

/** A terminal window holding a heatmap, wrapped in a see-through ribbon with a bow. Drawn on a 160×160 grid. */
function mark() {
  const squares = GREENS.map(
    (fill, i) => `<rect x="${28 + (i % 5) * 22}" y="${72 + Math.floor(i / 5) * 22}" width="18" height="18" rx="4" fill="${fill}"/>`,
  ).join('');
  const bow = `<g transform="translate(80 40) scale(1.15)">
<path d="M-3 3 L-15 27 L-9 25 L-5 31 L3 5 Z" fill="${RIBBON_DARK}"/><path d="M3 3 L15 27 L9 25 L5 31 L-3 5 Z" fill="${RIBBON_DARK}"/>
<path d="M0 0 C-6 -16 -30 -26 -36 -12 C-40 -2 -26 6 0 0 Z" fill="${RIBBON}"/><path d="M0 0 C6 -16 30 -26 36 -12 C40 -2 26 6 0 0 Z" fill="${RIBBON}"/>
<path d="M-2 0 C-10 -8 -24 -12 -27 -7 C-22 -2 -12 1 -2 0 Z" fill="${RIBBON_DARK}" opacity=".55"/><path d="M2 0 C10 -8 24 -12 27 -7 C22 -2 12 1 2 0 Z" fill="${RIBBON_DARK}" opacity=".55"/>
<rect x="-7" y="-7" width="14" height="13" rx="4" fill="${RIBBON_LIGHT}"/></g>`;
  return `<defs><clipPath id="win"><rect x="14" y="40" width="132" height="104" rx="14"/></clipPath></defs>
<rect x="14" y="40" width="132" height="104" rx="14" fill="#161b22" stroke="#30363d" stroke-width="2"/>
<circle cx="30" cy="54" r="4.5" fill="#ff5f57"/><circle cx="44" cy="54" r="4.5" fill="#febc2e"/><circle cx="58" cy="54" r="4.5" fill="#28c840"/>
${squares}
<g clip-path="url(#win)" opacity="${RIBBON_OPACITY}"><rect x="73" y="40" width="14" height="104" fill="${RIBBON_LIGHT}"/><rect x="14" y="96" width="132" height="14" fill="${RIBBON_LIGHT}"/></g>
${bow}`;
}

const logo = `<svg xmlns="http://www.w3.org/2000/svg" width="160" height="160" viewBox="0 0 160 160">${mark()}</svg>`;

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
<g transform="translate(110 50) scale(1.85)">${mark()}</g>
${text(470, 196, 'git', 92, '#8b949e', 800)}${text(470 + 4 * 55.2, 196, 'wrapped', 92, '#39d353', 800)}
${text(474, 248, 'Yep, another Wrapped. This one is yours.', 26, '#c9d1d9')}
<rect x="472" y="282" width="500" height="54" rx="10" fill="#161b22" stroke="#30363d"/>
${text(494, 317, '<tspan fill="#7ee787">$</tspan> npx @zlwaterfield/git-wrapped', 24, '#f0f6fc', 700)}
</svg>`;

writeFileSync('docs/images/logo.svg', `${logo}\n`);
png(logo, 'docs/images/logo.png', 512);
png(banner, 'docs/images/banner.png', W * 2);
