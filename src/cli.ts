import { spawn } from 'node:child_process';
import { mkdirSync, readFileSync } from 'node:fs';
import { homedir, userInfo } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import Anthropic from '@anthropic-ai/sdk';
import { configDir, forgetKey, keySource, readConfig, writeConfig } from './ai/config.js';
import { DEFAULT_MODEL, StoryRefused, buildPrompt, createClient, estimateCost, writeStory } from './ai/story.js';
import { writeCards } from './card.js';
import { collectCommits, detectIdentity, findRepos, hasGit, repoRoot, topAuthors } from './git.js';
import { writeHtml } from './html.js';
import { computeStats, dedupe, ruleStory, toRef } from './stats.js';
import { C, bold, c, detectColorMode, fg, setColorMode } from './tui/ansi.js';
import { play, printAll } from './tui/player.js';
import { type SlideContext, buildSlides, tilde } from './tui/slides.js';
import type { Commit, Story, Wrapped } from './types.js';

const VERSION = (
  JSON.parse(readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), '..', 'package.json'), 'utf8')) as { version: string }
).version;
const KEYS_URL = 'https://platform.claude.com/settings/keys';

const HELP = `
${bold('git wrapped')} — your year in git, wrapped.

${bold('Usage')}
  npx @zlwaterfield/git-wrapped [options]        run it inside a repo, or point it at a folder of repos
  git wrapped [options]            the same, once installed with npm i -g @zlwaterfield/git-wrapped
  git wrapped login                save an Anthropic API key so Claude can write your story
  git wrapped logout               delete the saved key

${bold('Options')}
  --path <dir>        scan every git repo under <dir> (default: the current repo)
  --author <who>      also count commits by this email or name (repeatable)
  --year <yyyy>       which year (default: ${new Date().getFullYear()})
  --all-branches      count commits on every branch, not just the checked-out one
  --out <dir>         where to save the page and cards (default: ~/git-wrapped-<year>)
  --no-ai             skip Claude and use the built-in story
  --model <id>        Claude model (default: ${DEFAULT_MODEL})
  --yes               don't ask before sending commit subjects to Claude
  --plain             print everything at once, no animation
  --json              print the raw data as JSON
  --open              open the page in your browser when done
  -v, --version       print the version
  -h, --help          show this help

Everything runs on your machine. The only network call is the optional one to Claude,
which sends commit subjects, dates, repo and folder names, never code.
`;

function parse() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      path: { type: 'string' },
      author: { type: 'string', multiple: true, default: [] },
      year: { type: 'string' },
      'all-branches': { type: 'boolean', default: false },
      out: { type: 'string' },
      'no-ai': { type: 'boolean', default: false },
      model: { type: 'string' },
      yes: { type: 'boolean', short: 'y', default: false },
      plain: { type: 'boolean', default: false },
      json: { type: 'boolean', default: false },
      open: { type: 'boolean', default: false },
      version: { type: 'boolean', short: 'v', default: false },
      help: { type: 'boolean', short: 'h', default: false },
    },
  });
  return { ...values, command: positionals[0] };
}

const interactive = () => Boolean(process.stdin.isTTY && process.stdout.isTTY);

function openPath(path: string) {
  const [cmd, args] =
    process.platform === 'darwin' ? ['open', [path]] : process.platform === 'win32' ? ['cmd', ['/c', 'start', '""', path]] : ['xdg-open', [path]];
  try {
    spawn(cmd, args, { detached: true, stdio: 'ignore' }).on('error', () => {}).unref();
  } catch {
    // Opening is a convenience; the path is printed either way.
  }
}

async function ask(question: string): Promise<string> {
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  try {
    return (await rl.question(question)).trim();
  } finally {
    rl.close();
  }
}

function askHidden(question: string): Promise<string> {
  return new Promise((done, fail) => {
    const stdin = process.stdin;
    process.stdout.write(question);
    let value = '';
    stdin.setRawMode(true);
    stdin.resume();
    stdin.setEncoding('utf8');
    const onData = (chunk: string) => {
      for (const ch of chunk) {
        if (ch === '\r' || ch === '\n') {
          stdin.off('data', onData);
          stdin.setRawMode(false);
          stdin.pause();
          process.stdout.write('\n');
          return done(value.trim());
        }
        if (ch === '\u0003') {
          stdin.setRawMode(false);
          process.stdout.write('\n');
          return fail(new Error('cancelled'));
        }
        if (ch === '\u007f' || ch === '\b') {
          if (value) {
            value = value.slice(0, -1);
            process.stdout.write('\b \b');
          }
        } else if (ch >= ' ') {
          value += ch;
          process.stdout.write('•');
        }
      }
    };
    stdin.on('data', onData);
  });
}

function spinner(text: string) {
  if (!process.stderr.isTTY) return { update: (_: string) => {}, stop: (_?: string) => {} };
  const frames = ['⠋', '⠙', '⠹', '⠸', '⠼', '⠴', '⠦', '⠧', '⠇', '⠏'];
  let i = 0;
  let label = text;
  const timer = setInterval(() => process.stderr.write(`\r\x1b[2K${c.green(frames[i++ % frames.length] ?? '')} ${c.dim(label)}`), 80);
  return {
    update: (t: string) => {
      label = t;
    },
    stop: (done?: string) => {
      clearInterval(timer);
      process.stderr.write(`\r\x1b[2K${done ? `${c.green('✓')} ${done}\n` : ''}`);
    },
  };
}

async function login(model: string): Promise<boolean> {
  console.log(`
${bold('Let Claude write your story')}
Claude reads your commit subjects and writes your top launches, a custom award and a recap
of each quarter. You bring your own Anthropic API key; a run usually costs a few cents.

  1. Create a key at ${c.blue(KEYS_URL)}
  2. Paste it below. It's saved only on this machine, in ${c.dim(join(configDir(), 'config.json'))}
`);
  let key: string;
  try {
    key = await askHidden(`${c.hi('API key')} ${c.dim('(hidden)')}: `);
  } catch {
    return false;
  }
  if (!key) {
    console.log(c.dim('No key entered.'));
    return false;
  }
  const check = spinner('Checking the key…');
  try {
    await new Anthropic({ apiKey: key }).models.retrieve(model);
    check.stop('Key works. Saved.');
    writeConfig({ apiKey: key });
    return true;
  } catch (error) {
    check.stop();
    if (error instanceof Anthropic.AuthenticationError) console.log(c.red('That key was rejected. Check it and run git wrapped login again.'));
    else if (error instanceof Anthropic.APIError) console.log(c.red(`Anthropic returned ${error.status}: ${error.message}`));
    else console.log(c.red(`Couldn't reach Anthropic: ${(error as Error).message}`));
    return false;
  }
}

async function mapLimit<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, async () => {
      while (next < items.length) {
        const i = next++;
        out[i] = await fn(items[i] as T);
      }
    }),
  );
  return out;
}

async function decideAi(opts: { noAi: boolean; yes: boolean; model: string; prompt: string; client: () => Anthropic }): Promise<'ai' | 'rules'> {
  if (opts.noAi) return 'rules';
  let source = keySource();
  const config = readConfig();
  if (!source && interactive() && !config.askedForKey) {
    writeConfig({ askedForKey: true });
    const answer = await ask(
      `\n${c.purple('✦')} Want Claude to write your story (top launches, a custom award)? It needs an Anthropic API key. ${c.dim('[y/N]')} `,
    );
    if (/^y/i.test(answer) && (await login(opts.model))) source = 'config';
  }
  if (!source) return 'rules';
  if (config.consented || opts.yes) return 'ai';
  if (!interactive()) {
    console.error(c.dim('Skipping Claude: run once in a terminal to approve, or pass --yes.'));
    return 'rules';
  }
  let estimate = '';
  try {
    const { tokens, usd } = await estimateCost(opts.client(), opts.model, opts.prompt);
    estimate = `about $${usd.toFixed(2)} (${tokens.toLocaleString('en-US')} input tokens)`;
  } catch (error) {
    if (error instanceof Anthropic.AuthenticationError) {
      console.error(c.red('Your Anthropic key was rejected. Run git wrapped login to replace it.'));
      return 'rules';
    }
  }
  console.log(`
${c.purple('✦')} ${bold('Claude will write your story.')}
  ${c.green('sends')}      commit subjects, dates, repo and folder names, and your stats
  ${c.red('never sends')} file contents, diffs or code
  ${c.dim('cost')}       ${estimate || 'a few cents'} on ${opts.model}, billed to your Anthropic account
`);
  const answer = await ask(`Continue? ${c.dim('[Y/n]')} `);
  if (/^n/i.test(answer)) return 'rules';
  writeConfig({ consented: true });
  return 'ai';
}

async function main() {
  let args: ReturnType<typeof parse>;
  try {
    args = parse();
  } catch (error) {
    console.error(`${(error as Error).message}\nRun git wrapped --help for options.`);
    process.exit(2);
  }
  setColorMode(detectColorMode());
  if (args.help) return console.log(HELP);
  if (args.version) return console.log(VERSION);
  const model = args.model ?? readConfig().model ?? DEFAULT_MODEL;
  if (args.command === 'login') return void (await login(model));
  if (args.command === 'logout') return console.log(forgetKey() ? 'Deleted your saved key.' : 'No saved key to delete.');
  if (args.command && args.command !== 'help') {
    console.error(`Unknown command "${args.command}". Run git wrapped --help.`);
    process.exit(2);
  }
  if (args.command === 'help') return console.log(HELP);
  if (!(await hasGit())) {
    console.error('git wrapped needs git installed and on your PATH.');
    process.exit(1);
  }

  const year = args.year ? Number(args.year) : new Date().getFullYear();
  if (!Number.isInteger(year) || year < 2005 || year > 2100) {
    console.error(`"${args.year}" isn't a year.`);
    process.exit(2);
  }
  const cwd = process.cwd();
  const root = args.path ? null : await repoRoot(cwd);
  const repos = root ? [root] : findRepos(args.path ?? cwd);
  if (repos.length === 0) {
    console.error(
      `${bold('No git repos found here.')}\nRun it inside a repo, or point it at a folder that holds your repos:\n\n  ${c.green('npx @zlwaterfield/git-wrapped --path ~/code')}\n`,
    );
    process.exit(1);
  }
  const identity = await detectIdentity(root ?? cwd, args.author ?? []);
  if (!identity.name && identity.emails.length === 0) {
    console.error(`Couldn't tell who you are. Set ${c.green('git config --global user.email')} or pass ${c.green('--author you@example.com')}.`);
    process.exit(1);
  }

  const counting = spinner(`Counting objects in ${repos.length} repo${repos.length === 1 ? '' : 's'}…`);
  let done = 0;
  const perRepo = await mapLimit(repos, 4, async (dir) => {
    const commits = await collectCommits(dir, { year, identity, allBranches: args['all-branches'] ?? false });
    done += 1;
    counting.update(`Counting objects: ${done}/${repos.length} repos…`);
    return commits;
  });
  const commits: Commit[] = dedupe(perRepo.flat()).sort((a, b) => a.date.localeCompare(b.date));
  counting.stop(`Counting objects: ${commits.length.toLocaleString('en-US')} commits in ${year}, done.`);

  if (commits.length === 0) {
    const who = [identity.name, ...identity.emails].filter(Boolean).join(', ');
    console.error(`\nNo commits by ${bold(who)} in ${year}.`);
    const top = repos[0] ? await topAuthors(repos[0], year) : [];
    if (top.length) {
      console.error(`\nTop authors in ${repos[0]}:\n${top.map((t) => `  ${t}`).join('\n')}`);
      console.error(`\nIf one of these is you, run: ${c.green('npx @zlwaterfield/git-wrapped --author "<email or name>"')}`);
    }
    process.exit(1);
  }

  const stats = computeStats(commits, identity, year);
  const rules = ruleStory(commits, stats);
  const user = (identity.name.split(/\s+/)[0] || userInfo().username || 'you').toLowerCase();
  const outDir = resolve(args.out ?? join(homedir(), `git-wrapped-${year}`));

  const prompt = buildPrompt(stats, commits);
  let client: Anthropic | null = null;
  const getClient = () => (client ??= createClient());
  const mode = args.json && !args.yes ? (keySource() && readConfig().consented ? 'ai' : 'rules') : await decideAi({ noAi: args['no-ai'] ?? false, yes: args.yes ?? false, model, prompt, client: getClient });

  let story: Story | null = null;
  let storyStatus = '';
  let storyNote = '';
  let outputs: SlideContext['outputs'] = null;

  const storyPromise: Promise<Story> =
    mode === 'ai'
      ? writeStory({ client: getClient(), model, stats, commits, onProgress: (s) => (storyStatus = s) }).catch((error: unknown) => {
          if (error instanceof StoryRefused) storyNote = 'Claude declined to write this one, so you got the built-in story.';
          else if (error instanceof Anthropic.AuthenticationError) storyNote = 'Your Anthropic key was rejected (run git wrapped login). Used the built-in story.';
          else if (error instanceof Anthropic.RateLimitError) storyNote = 'Anthropic rate-limited the request. Used the built-in story; try again in a minute.';
          else if (error instanceof Anthropic.APIError) storyNote = `Anthropic returned ${error.status}. Used the built-in story.`;
          else storyNote = `Claude's story failed (${(error as Error).message}). Used the built-in story.`;
          return rules;
        })
      : Promise.resolve(rules);

  const finished = storyPromise.then(async (s) => {
    story = s;
    const wrapped: Wrapped = { stats, story: s, commits: commits.map(toRef), generatedAt: new Date().toISOString() };
    if (args.json) return { wrapped, html: '', cards: [] as string[] };
    mkdirSync(outDir, { recursive: true });
    const cards = await writeCards(outDir, stats, s, user);
    const html = writeHtml(outDir, wrapped, user, cards);
    outputs = { html, cards };
    return { wrapped, html, cards };
  });

  if (args.json) {
    const { wrapped } = await finished;
    process.stdout.write(`${JSON.stringify(wrapped, null, 2)}\n`);
    return;
  }

  const slides = buildSlides(stats);
  const title = `git wrapped — ${identity.name || user}`;
  const isLive = interactive() && !args.plain;
  const context = (): SlideContext => ({ stats, story, storyStatus, outputs, w: 100, user, interactive: isLive });
  let opened = false;
  const openPage = () => {
    if (outputs?.html) {
      openPath(outputs.html);
      opened = true;
    }
  };

  if (isLive) {
    await play({ slides, context, title, onOpen: openPage });
  } else {
    if (mode === 'ai') {
      const wait = spinner('Claude is writing your story…');
      const timer = setInterval(() => wait.update(storyStatus || 'Claude is writing your story…'), 200);
      await finished;
      clearInterval(timer);
      wait.stop();
    }
    await finished;
    printAll(slides, context(), title);
  }

  const result = await finished;
  const s = story as Story | null;
  console.log(`\n${c.green('✓')} ${bold(c.hi(`git wrapped ${year}`))} ${c.dim(`· ${stats.totals.commits.toLocaleString('en-US')} commits`)}`);
  console.log(`  ${c.dim('page ')} ${c.blue(tilde(result.html))}`);
  for (const card of result.cards) console.log(`  ${c.dim('card ')} ${c.blue(tilde(card))}`);
  if (s?.source === 'ai' && s.costUsd) console.log(`  ${c.dim(`Claude (${s.model}) cost about $${s.costUsd.toFixed(2)}`)}`);
  if (storyNote) console.log(`  ${fg(C.yellow, storyNote)}`);
  if (s?.source === 'rules' && !storyNote && mode === 'rules' && !args['no-ai'])
    console.log(`  ${c.dim('Tip: run')} ${c.green('git wrapped login')} ${c.dim('and Claude will write your launches and award.')}`);
  if (args.open && !opened) openPath(result.html);
}

main().catch((error: unknown) => {
  process.stdout.write('\x1b[?25h');
  console.error(c.red((error as Error).stack ?? String(error)));
  process.exit(1);
});
