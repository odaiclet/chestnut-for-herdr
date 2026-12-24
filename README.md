# Chestnut for Herdr

A warm layout for the Herdr desktop app: frosted brown glass cards over a soft mocha picture
with pink and caramel glows, cream text, light pink accents, and every agent (one per space)
in a colour of its own that all its sessions share. Watch your coding agents, answer their
questions, see what their subagents are doing, and see which task changed which file.

This is a community layout. It isn't made or endorsed by Herdr.

![Chestnut](chestnut/layouts/chestnut.svg)

## What you get

| Where | What it does |
|---|---|
| **Board** (top tab) | A dashboard: Finished today (with an hourly chart), Needs you, Working, Ready and Agents tiles; a **Next move** banner with the question that has waited longest; and a column per agent, with a card per session. A banner on each card says whether it needs you, is working, ready or idle. |
| **Cells** (top tab) | Every session's live terminal on one screen, in a grid: agents, and plain terminals too (dev servers, Docker logs, shells); the dock's **All / Agents only** switch narrows it. Each cell has a header in the agent's colour, led by the agent's name in bold with the session's name after it, smaller (double-click it to rename): click the dot to change colour, the bell badge to dismiss its notifications, and the buttons to open its tab, maximize it, or **minimize** it. |
| Dock (above the cells) | One pill per session, like window tabs. Faded pills are minimized cells: click one to bring it back. The eye on each pill minimizes or restores it. Show all / Minimize all on the right. When there are more pills than fit, the strip scrolls sideways (trackpad or wheel) and ‹ › buttons at its ends page through the rest; they dim at either end. Palette: "Chestnut: Scroll cell tabs left/right". |
| **Timeline** (top tab) | Your repositories' commits, or tasks, newest first. Click one to see the files it changed and their diffs, and open any file from there. |
| **Beads** (top tab) | A grid: your files down the side, tasks (or commits) across the top, and a glowing dot where a task changed a file. Click a dot for the files and the diff. Tasks come from the [Beads](https://github.com/gastownhall/beads) tracker; without it, use Commits. |
| **Work** (top tab) | Herdr's normal tabs and split panes, as cards. |
| **Subagents** | When a Claude Code session starts subagents, a banner appears on its cell, on its Board card and above its terminal in Work. Click it for a pop-up with a tab per subagent: its task, every step and command, and its report. **Ask for changes** sends your request to the session that started it, which passes it on. |
| **Right panel** | Two cards, one above the other (drag the gap between them to resize; the inbox button or × hides both):<br>**Notifications** (top): every time an agent needed you or finished, newest first. Click one to go there, × to dismiss it, or Dismiss all.<br>**Asks** (below): one card per agent waiting on you. Two kinds:<br>• A dialog (QUESTION / APPROVAL / DECISION): the question and its numbered options. Pick one and press **Answer**; Chestnut presses that number in the agent's terminal. Yes-or-no questions get **Yes** and **No** buttons.<br>• A **FOLLOW-UP**: the agent finished its turn and its answer ends with a question ("Want me to fix that one too?"). Agents in auto mode ask this way, not with dialogs. The card shows the question, what led up to it and any numbered choices. **Answer** sends the picked choice; **Reply** opens a box to type an answer (Enter sends). Either is sent as your next message.<br>Every card also has **Open** (go to the terminal) and × (dismiss until it asks something new). Chestnut reads the agents' screens even while this panel is closed, so the Asks badge and the Board are always current. |
| Files panel | A **search bar** finds any file in the folder. The Files panel follows the focused terminal's folder. Its header buttons change that: **↰ Up** one folder, **⌂ the space's folder** (where the space's terminals start), and **choose any folder** (the system picker). Your choice sticks to that space until you press the **terminal** button that appears, which follows the terminal again. The **Changes** panel always shows the same folder as Files, so picking a repo in Files shows its git changes too. Hover the folder name for its full path. |
| **Looks** | Three looks, after three chocolates. **Hazelnut**: brown glass over a mocha picture, cream text, pink accents (the original). **Butter** (white chocolate): cream cards over a pale galaxy with twinkling stars, brown text, pink accents. **Cacao** (dark chocolate): #211B1A and #382A28 panels on black, cream text, tan accents. Pick one from the sidebar's **Look** item (bottom left) or the palette ("Chestnut: Look: …"). Everything follows: panels, terminals and their colours, cards, badges, Files and Changes. Herdr's own theme list also shows the Butter and Cacao terminal themes; picking one there only changes the colours Herdr derives from the theme, so use Chestnut's Look instead. |
| Copy on select | Select text in a terminal and it's copied as soon as you let go; a "Copied" chip flashes in the top bar. Palette: "Chestnut: Copy on select (turn on or off)". |
| **Review pane** | Read a file in Herdr, and fix it there. **Click a file in the Files panel** to open it in the review pane (**double-click** to open it ready to edit), or Cmd-click a file path in any terminal or agent chat (relative, wrapped and space-containing paths are found too): the Files panel then opens on that file too (its folders expanded, the file highlighted), switching to the file's repository if it's outside the folder shown. Markdown shows formatted (headings, tables, lists, code); other text files show as code with line numbers, at the clicked line. **Edit** switches to the source; **Save** or ⌘S writes it, and a toast, a green "✓ Saved" and the time confirm it. It follows the file: when an agent rewrites it, the view reloads, and with unsaved edits it asks you to keep yours or take theirs. **One review pane per tab**, to the right of the terminal and named after the file: opening another file replaces what it shows (with unsaved edits, it asks first). Its toolbar always shows **Expand** and **Close**. In Cells and Board it opens as a floating window instead. Palette: "Chestnut: Review a file…", "Chestnut: Close review panes". Agents can open a file for you: `herdr-app do chestnut.review:/path/file.md` (or `chestnut.review-edit:`). Images, PDFs and web links keep Herdr's usual opener. |
| Inbox button (top right) | One tray icon shows or hides the right panel. Its badge counts what's waiting and unread notifications together: rose while an agent waits on an answer, soft pink when there are only notifications. Hover it for the breakdown. A "needs you" notification goes by itself once you answer. |
| Sidebar | At the top, the chestnut and the name "Chestnut" (change it: `TITLE` at the top of `chestnut/mods/chestnut/side.js`). Then Herdr's spaces, then your agents: each agent's header has its colour tab (click it for the next colour) and its sessions hang below on a line of that colour, with status, time, notification badge (click to dismiss) and an eye to minimize or restore the cell. Click an agent's header to fold its sessions away (a folded agent still shows what's waiting, its unread count and a working spinner); the button by the "Agents" title folds or unfolds them all. The **‹** button at the top collapses the sidebar to a slim strip of icons, and **›** opens it again. Ctrl+Shift+B hides it completely (it's a Herdr shortcut, so yours may differ). |
| Renaming sessions | Hover a session in the sidebar and press the pencil (or double-click its name), or use the pencil on its cell header. The name you give wins over the agent's changing title and stays with the session, through moves too. Save it empty to show the agent's own title again. |
| Moving sessions | Move a session into another agent: hover it in the sidebar and press ⇄ (or ⇄ on its cell), then pick the agent; or drag the session onto the agent's header. It becomes a new tab there and keeps running, with its name and history; it takes the new agent's colour. If it was the last session of its old space, that space closes. |
| Status bar | Counts by status, answers and unread notifications today, the clock. |

Herdr's own pop-up notifications also take the Chestnut look, with a × to dismiss.

## Install

You need the [Herdr](https://herdr.dev) desktop app, opened at least once. Then:

```sh
git clone https://github.com/odaiclet/chestnut-for-herdr
cd chestnut-for-herdr
./install.sh --switch                                                     # macOS / Linux
powershell -NoProfile -ExecutionPolicy Bypass -File install.ps1 -Switch   # Windows
```

Or paste `SETUP-PROMPT.md` into Claude Code and let it do the install.

| Also needed for | What |
|---|---|
| Timeline, Beads, subagents, file search | [Node.js](https://nodejs.org) and Git on your PATH |
| Tasks in Timeline and Beads (optional) | [Beads](https://github.com/gastownhall/beads) (`bd`), set up in the repository |
| Subagents, and matching commits to sessions | Claude Code |

- **Tested on:** the additions in 1.2.0 have only been tested on Windows 10. Reports from macOS and Linux are welcome.
- Switch layout (bottom of the sidebar) goes back to your other layouts at any time; nothing in Herdr's own
  layouts is changed.
- `./install.sh --keys` (macOS and Linux) also adds shortcuts: `⌘⌥1` Board, `⌘⌥2` Cells, `⌘⌥3` Work,
  `⌘⌥A` Asks, `⌘⌥N` notifications. It's optional because once Herdr's `keys.json` is edited,
  Herdr stops adding its new default shortcuts to it. The same actions are in the command palette (type "Chestnut").
- **Update:** `git pull` and run the installer again. It updates the mods and themes and keeps your installed
  layout file. Coming from before 1.2.0, add `--reset-layout` (`-ResetLayout` on Windows) to get the new tabs;
  that replaces your copy of the Chestnut layout.

## What it reads and runs

Mods are code that runs on your computer, so here is what this one does:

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
SETUP-PROMPT.md            paste into Claude Code to install
install.sh, install.ps1    copy chestnut/ into Herdr's home
chestnut/                  the layout, as Herdr shares layouts (see its RECIPE.md)
  layouts/                 the window: sidebar, top bar, the views, the right panel
  themes/                  terminal colours, one per look
  mods/chestnut/           one mod, one file per part; main.js picks the part
  mods/chestnut-files/     Herdr's Files mod, changed
  mods/chestnut-changes/   Herdr's Changes mod, changed
scripts/make-stars.cjs     draws the Butter background
AGENTS.md                  notes for changing it (for you or your agent)
```

## Licence

MIT, see `LICENSE`. The Files and Changes mods come from Herdr (Apache 2.0) and many icons from Lucide and Feather:
see `NOTICE.md`.
