<p align="center">
  <img src="docs/images/banner.png" alt="git wrapped: your year in git, wrapped" width="820">
</p>

<p align="center">
  <a href="https://www.npmjs.com/package/@zlwaterfield/git-wrapped"><img src="https://img.shields.io/npm/v/@zlwaterfield/git-wrapped?color=39d353&labelColor=0d1117" alt="npm version"></a>
  <a href="https://github.com/zlwaterfield/git-wrapped/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/zlwaterfield/git-wrapped/ci.yml?branch=main&labelColor=0d1117" alt="CI"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-e3b341?labelColor=0d1117" alt="MIT license"></a>
</p>

Yep, it's another Wrapped. Your music app got one, your bank got one, and now your commits get one too. The difference: this one runs on your machine and doesn't tell anyone anything.

```sh
npx @zlwaterfield/git-wrapped
```

Or install it once and it becomes a git command:

```sh
npm i -g @zlwaterfield/git-wrapped
git wrapped
```

<p align="center">
  <img src="docs/images/demo.gif" alt="git wrapped playing in a terminal: the commit count, a contribution heatmap, coding hours and languages" width="820">
</p>

Run it inside a repo, or point it at the folder where your side projects go to die:

```sh
npx @zlwaterfield/git-wrapped --path ~/code
```

Press `→` or space for the next slide, `←` to go back, `o` to open your page and `q` to quit. Everything is saved to `~/git-wrapped-<year>/`.

## What you get

### A story in your terminal

Animated slides with your commit count and heatmap, the hours you code (yes, it noticed the 1am pushes), your busiest month and longest streak, languages, how you write commit messages (it also counted the "wip"s), your co-authors (AI included), your biggest launches, an award and a recap of each quarter.

### A page to explore

A single `index.html` that works offline. Hover any day to see what you shipped, open a launch to see its commits, and search every commit you made this year. It's yours, so host it, send it, or quietly admire it.

<p align="center">
  <img src="docs/images/page.png" alt="The git wrapped page, with a tooltip listing the commits from the busiest day" width="820">
</p>

### Cards to share

Because a Wrapped you can't post is just a log file.

- **Carousel:** four square slides (1080×1080) for X, LinkedIn and Instagram. Post them together and people swipe through. Square stays uncropped in X's new swipeable photo posts.
- **Landscape:** one 1200×675 card for a single post or a Slack message.
- **Story:** one 1080×1920 card for stories.

<p align="center">
  <img src="docs/images/carousel.png" alt="The four carousel slides: commit count and heatmap, coding hours and languages, top launches, and the award" width="820">
</p>

<table>
  <tr>
    <td width="64%"><img src="docs/images/card.png" alt="Landscape share card with the commit count, heatmap and award"></td>
    <td width="36%"><img src="docs/images/card-story.png" alt="Story-sized share card"></td>
  </tr>
</table>

<sub>Every image here comes from a fictional developer. No real commits were embarrassed in the making of this README.</sub>

## No telemetry. Really.

git wrapped doesn't phone home. There are no analytics, no tracking, no crash reporting, and no account.

- **Your commits stay on your machine.** It reads your history with `git log` and writes files to your disk. That's it.
- **The page makes zero network requests.** The font is embedded, so you can open it with Wi-Fi off.
- **The only network call is opt-in:** the Claude step below, using your own key and only after you say yes. Skip it with `--no-ai` and nothing leaves your computer.
- **Don't take our word for it.** It's [under 3,000 lines of TypeScript](src), with no network code beyond the Anthropic SDK.

## Let Claude write your story (optional)

The built-in story is fine. Claude's is better. With an Anthropic API key, Claude reads your commit subjects and writes:

- your **top launches**: multi-commit features with names a human would use
- a **custom award** backed by commits it cites (think "Most Likely to Rename Something Twice"), plus a runner-up
- a **recap of each quarter**, a headline for your year and a gentle roast

1. Create a key at [platform.claude.com/settings/keys](https://platform.claude.com/settings/keys).
2. Run `npx @zlwaterfield/git-wrapped login` and paste it in. It's saved only on your machine, in `~/.config/git-wrapped/config.json`, readable only by you. `ANTHROPIC_API_KEY` in your environment works too.
3. Run `npx @zlwaterfield/git-wrapped` again.

Before the first call it shows exactly what it will send and the estimated cost, then asks you to confirm. A run usually costs a few cents to about $0.30 on `claude-opus-5-5`, billed to your own Anthropic account. The answer is cached, so re-runs are free. Delete the key with `npx @zlwaterfield/git-wrapped logout`.

| Sent to Claude | Never sent |
|---|---|
| Commit subjects, dates and short hashes | File contents, diffs or code |
| Repo and folder names | Commit bodies |
| Lines added and deleted, plus totals | Anything at all with `--no-ai` |

## Options

```
npx @zlwaterfield/git-wrapped [options]
git wrapped [options]        once installed globally: npm i -g @zlwaterfield/git-wrapped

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
