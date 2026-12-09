const LANGS: Record<string, [string, string]> = {
  ts: ['TypeScript', '#3178c6'],
  tsx: ['TypeScript', '#3178c6'],
  mts: ['TypeScript', '#3178c6'],
  cts: ['TypeScript', '#3178c6'],
  js: ['JavaScript', '#f1e05a'],
  jsx: ['JavaScript', '#f1e05a'],
  mjs: ['JavaScript', '#f1e05a'],
  cjs: ['JavaScript', '#f1e05a'],
  py: ['Python', '#3572a5'],
  ipynb: ['Jupyter', '#da5b0b'],
  rb: ['Ruby', '#cc342d'],
  go: ['Go', '#00add8'],
  rs: ['Rust', '#dea584'],
  java: ['Java', '#b07219'],
  kt: ['Kotlin', '#a97bff'],
  kts: ['Kotlin', '#a97bff'],
  scala: ['Scala', '#c22d40'],
  swift: ['Swift', '#f05138'],
  m: ['Objective-C', '#438eff'],
  mm: ['Objective-C', '#438eff'],
  c: ['C', '#555555'],
  h: ['C', '#555555'],
  cc: ['C++', '#f34b7d'],
  cpp: ['C++', '#f34b7d'],
  hpp: ['C++', '#f34b7d'],
  cs: ['C#', '#178600'],
  fs: ['F#', '#b845fc'],
  php: ['PHP', '#4f5d95'],
  ex: ['Elixir', '#6e4a7e'],
  exs: ['Elixir', '#6e4a7e'],
  erl: ['Erlang', '#b83998'],
  hs: ['Haskell', '#5e5086'],
  clj: ['Clojure', '#db5855'],
  dart: ['Dart', '#00b4ab'],
  lua: ['Lua', '#000080'],
  zig: ['Zig', '#ec915c'],
  nim: ['Nim', '#ffc200'],
  r: ['R', '#198ce7'],
  jl: ['Julia', '#a270ba'],
  sol: ['Solidity', '#aa6746'],
  sh: ['Shell', '#89e051'],
  bash: ['Shell', '#89e051'],
  zsh: ['Shell', '#89e051'],
  fish: ['Shell', '#89e051'],
  ps1: ['PowerShell', '#012456'],
  sql: ['SQL', '#e38c00'],
  html: ['HTML', '#e34c26'],
  css: ['CSS', '#663399'],
  scss: ['SCSS', '#c6538c'],
  sass: ['SCSS', '#c6538c'],
  less: ['CSS', '#663399'],
  vue: ['Vue', '#41b883'],
  svelte: ['Svelte', '#ff3e00'],
  astro: ['Astro', '#ff5a03'],
  md: ['Markdown', '#083fa1'],
  mdx: ['Markdown', '#083fa1'],
  json: ['JSON', '#cbcb41'],
  yml: ['YAML', '#cb171e'],
  yaml: ['YAML', '#cb171e'],
  toml: ['TOML', '#9c4221'],
  tf: ['HCL', '#844fba'],
  hcl: ['HCL', '#844fba'],
  graphql: ['GraphQL', '#e10098'],
  gql: ['GraphQL', '#e10098'],
  proto: ['Protobuf', '#4285f4'],
  dockerfile: ['Dockerfile', '#384d54'],
  nix: ['Nix', '#7e7eff'],
  ml: ['OCaml', '#ef7a08'],
  elm: ['Elm', '#60b5cc'],
  gleam: ['Gleam', '#ffaff3'],
};

const IGNORED = [
  /(^|\/)(package-lock\.json|pnpm-lock\.yaml|yarn\.lock|bun\.lockb?|Cargo\.lock|poetry\.lock|Gemfile\.lock|composer\.lock|go\.sum|uv\.lock)$/,
  /(^|\/)(node_modules|vendor|dist|build|\.next|coverage|__snapshots__)\//,
  /\.(min\.js|min\.css|map|snap|lock|svg|png|jpe?g|gif|webp|ico|pdf|woff2?|ttf|otf|mp4|mov|zip)$/i,
  /(\.generated\.|\.gen\.|_pb2\.py$|\.pb\.go$)/,
];

export function isGenerated(path: string): boolean {
  return IGNORED.some((re) => re.test(path));
}

export function languageOf(path: string): [string, string] | null {
  const file = path.split('/').pop()?.toLowerCase() ?? '';
  if (file === 'dockerfile' || file.startsWith('dockerfile.')) return LANGS.dockerfile ?? null;
  if (file === 'makefile') return ['Makefile', '#427819'];
  const dot = file.lastIndexOf('.');
  if (dot === -1) return null;
  return LANGS[file.slice(dot + 1)] ?? null;
}

export function isTestFile(path: string): boolean {
  return /(^|\/)(__tests__|tests?|spec|e2e)\//.test(path) || /\.(test|spec)\.[a-z]+$/.test(path) || /_test\.(go|py)$/.test(path);
}
