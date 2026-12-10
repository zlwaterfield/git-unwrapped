<p align="center">
  <img src="docs/images/banner.png" alt="git wrapped: your year in git, wrapped" width="820">
</p>

<p align="center">
  <a href="https://www.npmjs.com/package/git-wrapped"><img src="https://img.shields.io/npm/v/git-wrapped?color=39d353&labelColor=0d1117" alt="npm version"></a>
  <a href="https://github.com/zlwaterfield/git-wrapped/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/zlwaterfield/git-wrapped/ci.yml?branch=main&labelColor=0d1117" alt="CI"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-e3b341?labelColor=0d1117" alt="MIT license"></a>
</p>

One command turns your commits into a story in your terminal, a page to explore and cards to share.

```sh
npx git-wrapped
```

<p align="center">
  <img src="docs/images/demo.gif" alt="git wrapped playing in a terminal: the commit count, a contribution heatmap, coding hours and languages" width="820">
</p>

Run it inside a repo, or point it at the folder that holds all your repos:

```sh
npx git-wrapped --path ~/code
```

Press `→` or space for the next slide, `←` to go back, `o` to open your page and `q` to quit. The page and cards are saved to `~/git-wrapped-<year>/`.

## What you get

### A story in your terminal

Animated slides: your commit count and contribution heatmap, the hours and days you code, your busiest month and longest streak, languages, how you write commit messages, your co-authors (AI included), your biggest launches, an achievement award and a recap of each quarter.

### A page to explore

A single `index.html` you can open offline or host anywhere. Hover any day to see what you shipped, open a launch to see its commits, and search every commit you made this year.

<p align="center">
  <img src="docs/images/page.png" alt="The git wrapped page, with a tooltip listing the commits from the busiest day" width="820">
</p>

### Cards to share

PNGs sized for X, LinkedIn and Slack (1200×675) and for stories (1080×1920). Post one with `#gitwrapped`.

<table>
  <tr>
    <td width="64%"><img src="docs/images/card.png" alt="Landscape share card with the commit count, heatmap and award"></td>
    <td width="36%"><img src="docs/images/card-story.png" alt="Story-sized share card"></td>
  </tr>
</table>

<sub>The images on this page come from a fictional developer's repo.</sub>

## Let Claude write your story (optional)

Without a key you get a story built from rules. With an Anthropic API key, Claude reads your commit subjects and writes:

- your **top launches**: multi-commit features with plain-language names and descriptions
- a **custom award**, backed by commits it cites, plus a runner-up
- a **recap of each quarter**, a headline for the year and a gentle roast

1. Create a key at [platform.claude.com/settings/keys](https://platform.claude.com/settings/keys).
2. Run `npx git-wrapped login` and paste it in. It's saved only on your machine, in `~/.config/git-wrapped/config.json` (readable only by you). `ANTHROPIC_API_KEY` in your environment works too.
3. Run `npx git-wrapped` again.

Before the first call it shows exactly what it will send, along with the estimated cost, and asks you to confirm. A run usually costs a few cents to about $0.30 on `claude-opus-5-5`, billed to your Anthropic account. The answer is cached, so re-runs are free. Delete the key with `npx git-wrapped logout`.

## Privacy

Everything runs locally. The only network call is the optional one to Claude, which sends:

| Sent | Never sent |
|---|---|
| Commit subjects, dates and short hashes | File contents, diffs or code |
| Repo names and folder names | Commit bodies |
| Lines added and deleted, plus aggregate stats | Anything when you pass `--no-ai` |

## Options

```
npx git-wrapped [options]
git wrapped [options]        once installed globally: npm i -g git-wrapped

login                save an Anthropic API key
logout               delete the saved key

--path <dir>         scan every git repo under <dir> (default: the current repo)
--author <who>       also count commits by this email or name (repeatable)
--year <yyyy>        which year (default: this year)
--all-branches       count commits on every branch, not just the checked-out one
--out <dir>          where to save the page and cards (default: ~/git-wrapped-<year>)
--no-ai              skip Claude and use the built-in story
--model <id>         Claude model (default: claude-opus-5-5)
--yes                don't ask before sending commit subjects to Claude
--plain              print everything at once, with no animation (used automatically when piped)
--json               print the raw data as JSON
--open               open the page in your browser when done
```

**No commits found?** You probably committed under another email. It matches your `git config user.name` and `user.email`. Add others with `--author`, for example `--author you@work.com --author "Your Name"`. When nothing matches, it lists the top authors in the repo.

**Squash-merge teams:** count the checked-out branch (the default) so each merged PR counts once.

## Development

```sh
pnpm install
pnpm dev -- --path ~/code      # run from source
pnpm checks                    # typecheck, tests, build
```

Layout: `src/git.ts` reads history, `src/stats.ts` computes stats and archetypes, `src/ai/` calls Claude, `src/tui/` renders the slides, `src/card.ts` renders the PNG cards, and `assets/page.html` is the page template.

The logo and banner are generated: run `node scripts/brand.mjs` to rebuild them in `docs/images/`.

JetBrains Mono (in `assets/fonts`) is licensed under the SIL Open Font License; see `assets/fonts/OFL.txt`.

## License

MIT
