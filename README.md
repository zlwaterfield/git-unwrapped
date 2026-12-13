<p align="center">
  <img src="docs/images/banner.png" alt="git unwrapped: your year in git, wrapped" width="820">
</p>

<p align="center">
  <a href="https://www.npmjs.com/package/git-unwrapped"><img src="https://img.shields.io/npm/v/git-unwrapped?color=39d353&labelColor=0d1117" alt="npm version"></a>
  <a href="https://github.com/zlwaterfield/git-unwrapped/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/zlwaterfield/git-unwrapped/ci.yml?branch=main&labelColor=0d1117" alt="CI"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-e3b341?labelColor=0d1117" alt="MIT license"></a>
</p>

<p align="center">
  <b>Your year in git, wrapped.</b> A story in your terminal, a page to explore and cards to share.<br>
  It runs on your machine. No account, no telemetry.
</p>

```sh
npx git-unwrapped
```

<p align="center">
  <img src="docs/images/demo.gif" alt="git unwrapped playing in a terminal: the commit count, a contribution heatmap, coding hours and languages" width="820">
</p>

## Setup

It works with no setup. GitHub and Claude are optional add-ons, and each needs one login.

| Mode | What it reads | What you need | What you get |
|---|---|---|---|
| **[Local](#local)** (default) | Git repos on your disk | Nothing | The full story, page and cards |
| **[+ GitHub](#github)** | Your GitHub account, cloned or not | `gh auth login` or a `GITHUB_TOKEN` | Repos you never cloned, plus your PRs, reviews and issues |
| **[+ Claude](#claude)** | Your commit subjects, never code | An Anthropic API key | Named launches, a custom award and a recap of each quarter |

Use any mix. For everything: set up Claude, then run `npx git-unwrapped --path ~/code --github`.

### Local

```sh
npx git-unwrapped                  # inside a repo
npx git-unwrapped --path ~/code    # every repo in a folder
```

Press `→` or space for the next slide, `←` to go back, `o` to open your page and `q` to quit. Your page and cards are saved to `~/git-wrapped-<year>/`.

To make it a git command, install it once with `npm i -g git-unwrapped`, then run `git unwrapped`.

### GitHub

```sh
npx git-unwrapped --github
```

Sign in one of two ways. git unwrapped uses whichever it finds and never stores the token.

- **GitHub CLI (easiest):** run `gh auth login`. To include private and organization repos, also run `gh auth refresh -s repo,read:org`.
- **A token:** set `GITHUB_TOKEN` (or `GH_TOKEN`) to a token that can read your repos, like a classic token with the `repo` and `read:org` scopes.

If both are set, the token wins over your `gh` login.

It reads your 40 most active repos this year, including private and organization repos your login can open. Add `--path ~/code` to combine them with your local repos; each commit counts once.

**Private repos missing?** It shows how many private repos it read, and prints the fix when none come through. The usual causes:

- **A token in your shell.** `GITHUB_TOKEN` or `GH_TOKEN` wins over your `gh` login. Unset it, or give that token access to your private repos.
- **No `repo` scope.** Run `gh auth refresh -s repo,read:org`.
- **Organization access.** Approve SSO when GitHub asks. If repos are still hidden, an org admin may need to allow the GitHub CLI.
- **Commits not linked to your account.** It reads commits on each repo's default branch that were made with an email on your GitHub account. Add the missing email to your GitHub account, or point `--path` at repos you've cloned, which always count.

### Claude

```sh
npx git-unwrapped login    # paste a key from platform.claude.com/settings/keys
npx git-unwrapped          # run it again
```

Or set `ANTHROPIC_API_KEY`. The first time you run it without a key, it also offers to set one up.

Claude reads your commit subjects and writes your **top launches** (features with names a human would use), a **custom award** backed by commits it cites, a **recap of each quarter** and a gentle roast. Without a key, you still get the full built-in story.

Before the first call, it shows exactly what it will send and what it will cost, then asks you to confirm. A run usually costs a few cents to about $0.30, billed to your Anthropic account. The result is cached, so re-running on the same commits is free.

| Sent to Claude | Never sent |
|---|---|
| Commit subjects, dates and short hashes | Your code, diffs or file contents |
| Repo and folder names | Commit message bodies |
| Lines added and deleted | Anything at all, with `--no-ai` |

The key is saved only on your machine, in `~/.config/git-wrapped/config.json`, readable only by you. Delete it with `npx git-unwrapped logout`, or skip Claude for one run with `--no-ai`.

## Pick what to wrap

| I want to wrap… | Run |
|---|---|
| This repo | `npx git-unwrapped` |
| Every repo in a folder | `npx git-unwrapped --path ~/code` |
| My whole GitHub account, with PRs and reviews | `npx git-unwrapped --github` |
| A folder and my GitHub account (each commit counts once) | `npx git-unwrapped --path ~/code --github` |
| Commits I made under another email too | `npx git-unwrapped --author you@work.com` |
| Last year | `npx git-unwrapped --year 2025` |
| Part of the year | `npx git-unwrapped --since 2026-06-01 --until 2026-08-31` |
| Every branch, not just the checked-out one | `npx git-unwrapped --all-branches` |

Options combine, so `npx git-unwrapped --path ~/code --year 2025` works. [All options](#all-options) are below.

## What you get

**1. A story in your terminal.** Your commit count and heatmap, the hours you code (yes, it noticed the 1am pushes), your longest streak, languages, how you write commit messages (it counted the "wip"s), your co-authors (AI included), your biggest launches, an award and a recap of each quarter.

**2. A page to explore.** One `index.html` that works offline. Hover any day to see what you shipped, open a launch to see its commits, and search every commit from the year.

<p align="center">
  <img src="docs/images/page.png" alt="The git unwrapped page, with a tooltip listing the commits from the busiest day" width="820">
</p>

**3. Cards to share.** Because a Wrapped you can't post is just a log file.

| Card | Size | For |
|---|---|---|
| Carousel | four 1080×1080 slides | X, LinkedIn and Instagram (people swipe through) |
| Landscape | 1200×675 | a single post or a Slack message |
| Story | 1080×1920 | stories |

<p align="center">
  <img src="docs/images/carousel.png" alt="The four carousel slides: commit count and heatmap, coding hours and languages, top launches, and the award" width="820">
</p>

<sub>Every image here comes from a fictional developer. No real commits were embarrassed in the making of this README.</sub>

## Privacy

- **Your commits stay on your machine.** It reads your history with `git log` and writes files to your disk.
- **The page makes zero network requests.** Open it with Wi-Fi off.
- **Only two things touch the network, and you turn both on:** [Claude](#claude) and [`--github`](#github), which talks only to GitHub's API with your own login.
- **Check for yourself.** It's [about 3,000 lines of TypeScript](src). The only network code is the Anthropic SDK and one GitHub API call in [`src/github.ts`](src/github.ts).

## All options

```sh
npx git-unwrapped [options]
git unwrapped [options]      # after npm i -g git-unwrapped
```

**What to read**

| Option | What it does |
|---|---|
| `--path <dir>` | Read every git repo under `<dir>`. Default: the repo you're in. |
| `--github` | Also read your GitHub account: your 40 most active repos this year (cloned or not, private included), plus PRs, reviews and issues. Needs your `gh` login or a `GITHUB_TOKEN` ([setup](#github)). |
| `--author <who>` | Also count commits by this email or name. Repeat it to add more. |
| `--all-branches` | Count commits on every branch, not just the checked-out one. |

**Which dates**

| Option | What it does |
|---|---|
| `--year <yyyy>` | Which year. Default: this year. |
| `--since <date>` | Start on this day, like `2026-03-01`. |
| `--until <date>` | Stop after this day. Must be in the same year as `--since`. |

**Claude** ([setup](#claude))

| Option | What it does |
|---|---|
| `login` | Save an Anthropic API key. |
| `logout` | Delete the saved key. |
| `--no-ai` | Skip Claude and use the built-in story. |
| `--yes` | Don't ask before sending commit subjects to Claude. |
| `--model <id>` | Which Claude model. Default: `claude-opus-5-5`. |

**Output**

| Option | What it does |
|---|---|
| `--out <dir>` | Where to save the page and cards. Default: `~/git-wrapped-<year>`. |
| `--open` | Open the page in your browser when it's done. |
| `--plain` | Print everything at once, with no animation. Used automatically when piped. |
| `--json` | Print the raw data as JSON. |
| `-v`, `--version` | Print the version. |
| `-h` | Print the short help. `git unwrapped --help` opens the man page. |

**Just one slide**

| Option | Shows |
|---|---|
| `--clock` | When you code, by hour and weekday |
| `--months` | Your busiest months, longest streak and busiest day |
| `--languages` | Your languages |
| `--repos` | Your top repos |
| `--messages` | How you write commit messages |
| `--coauthors` | Who you committed with, AI included |
| `--launches` | Your biggest launches |
| `--award`, `--runner-up` | Your award and runner-up |
| `--by-quarter` | A recap of each quarter |
| `--share` | Saves your page and cards, and prints where |

Every command printed on a slide or card works, so `git unwrapped --award` prints just your award.

## Troubleshooting

**No commits found?** You probably committed under another email. git unwrapped matches your `git config user.name` and `user.email`. Add the others with `--author`, for example `--author you@work.com --author "Your Name"`. When nothing matches, it lists the top authors in the repo so you can spot yourself.

**Private repos missing with `--github`?** See [GitHub setup](#github) for the usual fixes.

**On a squash-merge team?** Keep the default (the checked-out branch) so each merged PR counts once.

## Development

```sh
pnpm install
pnpm dev --path ~/code    # run from source
pnpm checks               # typecheck, tests and build
```

| Where | What |
|---|---|
| `src/git.ts` | reads history |
| `src/stats.ts` | computes stats and awards |
| `src/ai/` | calls Claude |
| `src/tui/` | renders the slides |
| `src/card.ts` | renders the PNG cards |
| `assets/page.html` | the page template |

The logo and banner are generated: run `node scripts/brand.mjs` to rebuild them in `docs/images/`. JetBrains Mono (in `assets/fonts`) is licensed under the SIL Open Font License; see `assets/fonts/OFL.txt`.

## License

MIT
