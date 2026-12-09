# git wrapped: plan

**Goal:** a CLI anyone can run (`npx git-wrapped`, or `git wrapped` once it's installed) that turns their year of commits into three things:
1. A Spotify Wrapped-style story in the terminal.
2. A personal web page to explore, in the style of the Rove page.
3. Shareable PNG cards.

With an Anthropic API key, Claude writes the story: their biggest launches, an award and highlights for each month. Without a key, everything still works using rule-based stats.

## Experience

```
$ npx git-wrapped
  rove@main ~ $ git wrapped --since=2026-01-01        (typed out)
  Counting objects: 1,284 commits across 6 repos, done.
  [press ⏎ to continue · ← back · q quit]
```

Slides, one per keypress. Numbers count up and sections fade in, in the same dark GitHub-terminal palette.

1. **Cover**: big block-font commit count, contribution heatmap (53×7, truecolor greens), headline stats.
2. **Rhythm**: hour-of-day and weekday bar charts, plus a chronotype (Early Bird, 9-to-5er, Night Owl, Vampire).
3. **Streaks**: longest streak, busiest day (with what you did that day), busiest month and weekend share.
4. **Languages**: by lines changed, as colored bars.
5. **Repos**: your top repos, with a sparkline for each.
6. **Commit voice**: conventional-commit mix (feat/fix/…), favorite words, the shortest and longest messages, and "wip" count.
7. **Collaborators**: co-authors, including how many commits AI agents co-authored (Claude, Copilot, Cursor…).
8. **Biggest commit** and your first and last commits of the year.
9. **Achievement unlocked**: an archetype award from rules (Night Owl, The Janitor, Firefighter, Polyglot, Metronome, Cyborg, Weekend Warrior, Novelist…) plus a runner-up.
10. **Outro**: saves the share cards and prints their paths, plus a one-line Slack/X blurb.

## Three outputs from one run

| | What it is | Built from |
|---|---|---|
| Terminal story | The slides above | Stats, plus the AI story when a key is set |
| `git-wrapped-2026/index.html` | One self-contained page, opened in the browser: cover with the heatmap (hover a day to see its commits), top launches as `git log --oneline`, an achievement card, rhythm, languages, repos, the year in four quarters and the share cards | Same data, embedded as JSON. It works offline and can be hosted anywhere |
| PNG cards | Landscape and story sizes | Same data |

## AI story (bring your own key)

- **Key:** read from `ANTHROPIC_API_KEY`, then an `ant auth login` profile (the Anthropic SDK resolves both), then `~/.config/git-wrapped/config.json`. `git wrapped login` explains how to create a key at console.anthropic.com → API keys, asks for it with hidden input and saves it with `chmod 600`. `git wrapped logout` deletes it.
- **Consent:** before the first call, it shows exactly what will be sent: commit subjects, dates, repo names, file paths and aggregate stats, never file contents or diffs. You confirm once per machine, or pass `--yes`. `--no-ai` skips the AI step.
- **One call:** `claude-opus-5-5` (change it with `--model`), with structured output (a JSON schema) and streaming. It returns:
  - top launches: 5–8 multi-commit epics, each with a title, a one-line description, a date range and commit refs (never single commits ranked by size)
  - an achievement title with 3 evidence bullets that cite real commits, plus a runner-up "Most likely to…"
  - a headline for each quarter, a one-line "theme" for the year and a short roast
- **Cost:** prints an estimate before the call (count_tokens) and the actual cost after, usually a few cents. Large histories are condensed first: we group by repo and month, then send at most about 4k subjects, chosen by size and spread across the year.
- **Checks:** every commit ref the model cites must exist, or that item is dropped. The result is cached in `~/.cache/git-wrapped/` by a hash of the input, so re-runs and `--html` rebuilds are free.

## Data sources (all local, nothing uploaded except the opt-in AI call)

- **git (default):** the current repo, or `--path ~/code` to scan every repo under a folder. Matches you by `user.email`, plus any extra `--author` emails, using `.mailmap`. Reads `git log --numstat` on each repo's default branch, with `--all` available. Hours use each commit's own timezone.
- **GitHub (optional, `--github`):** uses the existing `gh` login (or `GITHUB_TOKEN`) to add PRs, reviews and issues, plus the real contribution calendar across every repo (private repos as a count). The tool never stores a token itself.

## Share images

- `git-wrapped-2026.png` (1200×675, for X, LinkedIn and Slack) and `git-wrapped-2026-story.png` (1080×1920).
- Hand-built SVG rendered with `@resvg/resvg-js`, with JetBrains Mono bundled (OFL), so cards look the same on every machine.
- The footer reads `npx git-wrapped`, so every shared card points people to the tool.
- `--open` opens the card, and `--no-image` skips it.

## Flags

`git wrapped login|logout` · `--no-ai` · `--model <id>` · `--yes` · `--html-only` · `--year 2025` · `--path <dir>` · `--author <email>` (repeatable) · `--all-branches` · `--github` · `--plain` (no animation, also used for non-TTY output and when `NO_COLOR` is set) · `--json` · `--out <dir>` · `--no-image` · `--open`

## Tech

- TypeScript and Node ≥18, bundled with tsup into one ESM file. The bin is `git-wrapped`.
- No TUI framework: just a small ANSI renderer (boxes, block font, heatmap, bars and gradients) with raw-mode keypresses. It's quick to install with `npx`.
- Runtime dependencies: `@resvg/resvg-js` (prebuilt binaries) and `@anthropic-ai/sdk`. Everything else is hand-written.
- Tests (vitest) cover the stats engine against throwaway git repos built in a temp dir, plus a snapshot test of the SVG card.
- CI: GitHub Actions runs typecheck, tests and build, and publishes to npm on tag.

## Layout

```
src/cli.ts           arg parsing, orchestration
src/git/collect.ts   repo discovery, git log parsing
src/github.ts        optional gh/GraphQL enrichment
src/stats.ts         pure stats + archetypes
src/tui/*            ansi, blockfont, heatmap, bars, slides
src/card/*           svg templates + png render
src/ai/*             key store, consent, prompt, schema, cache
src/html/*           page template + builder
assets/fonts/        JetBrains Mono
```

## Later (not v1)

- `--team`: repo-wide leaderboards and a card per author, like the Rove page.
- `--publish`: one-command hosting for the page.
- Other LLM providers (OpenAI, Gemini, local Ollama) behind the same JSON schema.
- Homebrew tap and a single-file Bun binary.
