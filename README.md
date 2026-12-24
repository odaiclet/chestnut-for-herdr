# Chestnut for Herdr

¡Épale! I'm Oda. I run a lot of AI agents at the same time, and I wanted one screen where I can see
what all of them are doing without going terminal by terminal. So I made Chestnut, a warm brown layout for the
[Herdr](https://herdr.dev) desktop app. I put it together from pictures of other mods I liked online, and then I kept
adding the things I needed.

![The Board: a column per agent, and their questions on the right](chestnut/preview.png)

*The sessions and projects in these pictures are made up.*

## Install it by asking your AI agent

Open the AI agent you like (Claude Code, Codex, Cursor, Gemini, whichever one you use, as long as it can run commands on
your computer) and tell it this:

```
Install Oda's Chestnut layout for Herdr from https://github.com/odaiclet/chestnut-for-herdr
```

That's it. It checks if you're on Windows, macOS or Linux, tells you what it's going to do, waits for your yes, and
installs it the right way for your system. Keep the link in the sentence so it doesn't have to guess which Chestnut you
mean. You need the Herdr app installed and opened at least once before you start.

The steps it follows are in [SETUP-PROMPT.md](SETUP-PROMPT.md) if you want to read them first.

### Already have it? Ask your agent to upgrade it

```
Upgrade Oda's Chestnut layout for Herdr to the latest version from https://github.com/odaiclet/chestnut-for-herdr. Follow SETUP-PROMPT.md in that repo, and keep my other layouts and settings.
```

If you changed Chestnut's own code or colours, save a copy first, because the installer replaces the mod and theme files.
If your version is older than 1.2.0, your agent should ask before replacing your Chestnut layout. The new tabs need the
new one.

## What you get

**The Board.** Every agent gets a column and every session gets a card that says if it needs you, is working, is ready
or is idle. The agent that has waited the longest for you is at the top.

**Answers without digging.** When an agent asks something, the question shows up on the right and you answer it there.
If it's a yes or no question you get a Yes button and a No button.

**What your subagents are doing.** This is the part I absolutely love. When Claude Code starts subagents you get a
banner, you click it, and you see the task, every command and the report, with a tab for each one. If you don't like
where one is going there's a button to ask for changes.

![Subagents: a tab for each one, with its task and its commands](docs/subagents.jpg)

**Beads.** Your files are on the left, your tasks are across the top, and a glowing dot shows where a task changed a
file. Click the dot and you see the diff. The tasks come from [Beads](https://github.com/gastownhall/beads), but if you
don't use it you can look at your commits instead.

![Beads: files by task, with a dot for each change](docs/beads.jpg)

**Three looks, all of them chocolate.** Hazelnut is the brown one in the first picture. Butter is white chocolate, with
a cream galaxy and tiny stars that twinkle. Cacao is the dark one, and I'm from Venezuela, so there had to be a cacao.

![Butter, the light look](docs/butter.jpg)

There's also a timeline of your commits, all your terminals on one screen, a file search, a place to read and edit files,
and a sidebar you can collapse. The full list is in [docs/FEATURES.md](docs/FEATURES.md).

## Install it yourself

If you'd rather type the commands:

| Your computer | Commands |
|---|---|
| Windows (PowerShell) | `git clone https://github.com/odaiclet/chestnut-for-herdr`<br>`cd chestnut-for-herdr`<br>`powershell -NoProfile -ExecutionPolicy Bypass -File install.ps1 -Switch` |
| macOS or Linux | `git clone https://github.com/odaiclet/chestnut-for-herdr`<br>`cd chestnut-for-herdr`<br>`./install.sh --switch` |

Some parts need a bit more:

| To use | You need |
|---|---|
| Timeline, Beads, subagents, file search | [Node.js](https://nodejs.org) and Git on your PATH |
| Tasks in Timeline and Beads (optional) | [Beads](https://github.com/gastownhall/beads) (`bd`), set up in the repository |
| Subagents, and matching commits to sessions | Claude Code |

- **I've only tested the new things in 1.2.0 on Windows 10.** If you try it on macOS or Linux, open an issue and tell me
  how it went.
- To go back, click **Switch layout** at the bottom of the sidebar. Your other Herdr layouts stay as they were.
- To update, run `git pull` and then the installer again. It keeps your copy of the layout. If you had Chestnut from
  before 1.2.0, add `-ResetLayout` on Windows or `--reset-layout` on macOS and Linux to get the new tabs. That replaces
  your copy of the Chestnut layout.
- On macOS and Linux, `./install.sh --keys` adds shortcuts: `⌘⌥1` Board, `⌘⌥2` Cells, `⌘⌥3` Work, `⌘⌥A` Asks, `⌘⌥N`
  notifications. It's optional because once `keys.json` is edited, Herdr stops adding its new default shortcuts to it.
  The same actions are in the command palette (type "Chestnut").

What changed in each version is in the [release notes](CHANGELOG.md).

## What it reads and runs

A mod is code that runs on your computer, so you should know what this one does before you install it:

- It makes no network requests of its own and has no telemetry. Links you click open in your browser.
- It reads your agents' terminal screens, to find their questions and answer them when you press a button.
- It reads Claude Code's session files (`~/.claude`) to show subagents and match commits to sessions. A small
  cache of the results stays in Herdr's own `data/chestnut-helper` folder.
- It looks for git repositories in the usual folders of your home (Desktop, Documents, Projects, code…) and reads
  their history. It only changes a repository when you commit from the Changes panel, or save a file in the review pane.
- It runs `git`, `node`, `hc`, `bd` and your system's own tools (PowerShell or `sh`, the file opener).

**If you fork this:** never commit your Herdr home (`~/.config/herdr-app`). Its `shared.json` and `data` hold
your session names, folder paths and task history.

## Make it yours

- **Colours:** each look in `chestnut/mods/chestnut/look.js` (its `L` palette, ask-badge colours,
  terminal background and layout colours) plus its terminal theme in `chestnut/themes/`. Agent
  colours are `COLORS` in `kit.js`. `L.pink` is the accent; `L.panel` / `L.raised` set how
  see-through the glass is.
- **Background pictures:** `node scripts/make-stars.cjs out.png` draws the one for Butter. Convert it to JPEG, save it in
  `chestnut/mods/chestnut/backgrounds/` under a new name (Herdr caches pictures by path) and name it in `look.js`.
- **How see-through:** panels are `#1e14116b` in `chestnut/layouts/chestnut.json` (the last two digits
  are the opacity: lower = more glass); terminals are `#2a1e1ad9` (pane frame there, and
  `TERMINAL` in `kit.js` for cells).
- After editing, run `./install.sh` (add `--reset-layout` for layout changes): Herdr reloads live.

## How it's organized

```
SETUP-PROMPT.md            the steps your AI agent follows to install it
install.sh, install.ps1    copy chestnut/ into Herdr's home
chestnut/                  the layout, as Herdr shares layouts (see its RECIPE.md)
  layouts/                 the window: sidebar, top bar, the views, the right panel
  themes/                  terminal colours, one per look
  mods/chestnut/           one mod, one file per part; main.js picks the part
  mods/chestnut-files/     Herdr's Files mod, changed
  mods/chestnut-changes/   Herdr's Changes mod, changed
scripts/make-stars.cjs     draws the Butter background
docs/                      the full feature list, and pictures
CHANGELOG.md               release notes, version by version
AGENTS.md                  notes for changing it (for you or your agent)
```

## Licence

You can use Chestnut, change it and share it, **just give credit to my repo**. If you share it or make your own version,
keep the `LICENSE` file (it has my link in it) and put something like this in your README:

```
Based on Chestnut for Herdr by Oda: https://github.com/odaiclet/chestnut-for-herdr
```

The licence is MIT. The Files and Changes mods come
from Herdr (Apache 2.0) and many icons from Lucide and Feather: see `NOTICE.md`. This is a community layout. Herdr didn't
make it and doesn't endorse it.

If you make your own version, show me. ¡Que lo disfrutes! 🇻🇪
