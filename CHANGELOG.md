# Release notes

What changed in each version of Chestnut, newest first. Each public version is also on the
[Releases page](https://github.com/odaiclet/chestnut-for-herdr/releases).

- **How versions work:** in 1.2.3, the 2 goes up when there's something new and the 3 when something is fixed. The 1 only
  goes up if an update would break your setup.
- **How to update:** tell your agent the upgrade sentence in the [README](README.md), or run `git pull` and the installer again.

## Unreleased

### Changed
- The licence is still MIT. The copyright line now has a link to this repo, and the README says how to give credit.

## 1.2.1 (2026-12-24)

### New
- Install or upgrade it by asking your AI agent: `SETUP-PROMPT.md` now has the steps for each system.

### Changed
- New README with pictures (made-up sessions). The full feature list moved to `docs/FEATURES.md`.

### Fixed
- Windows: the installer no longer says "A mod check failed" when the checks passed. It didn't wait for their result.
- Windows: the installer finds `herdr-app` in its usual folder when it isn't on PATH, so `-Switch` works there too.

## 1.2.0 (2026-12-24)

First public version.

**Before you update:** coming from an earlier version, install with `--reset-layout` (`-ResetLayout` on Windows) to get the
new tabs. It replaces your copy of the Chestnut layout.

### New
- Timeline: commits and tasks, with the files each one changed and their diffs.
- Beads: a grid of files by task, for the Beads tracker or plain commits.
- Subagents: a banner on the session that started them, and a pop-up with a tab per subagent, its steps, its
  report and Ask for changes.
- Yes and No buttons on yes-or-no questions.
- Files panel: a search bar.
- The sidebar collapses to a strip of icons.

### Changed
- The Board has a column per agent, and a status banner on every session.
- Butter: a pale galaxy with twinkling stars.

# Before it was public

These versions were never on GitHub, so they have no Releases page.

## 1.1.2 (2026-12-03)

### Security
- A click can no longer start a program. Links in the review pane open only if they are web links
  (http, https, mailto); other link types are refused with a notice. On Windows they no longer go
  through `cmd /c start`, which read "&" and "|" in a link as extra commands. Cmd-clicked paths and
  file links: folders, documents, pictures and media open as before; apps, scripts, installers and
  unknown file types are only shown in Finder / Explorer (`mods/chestnut/open.js`).
- Approvals in Asks are never given blind: the card shows what the prompt is about (the command or
  file), no option is picked for you, and just before pressing the key Chestnut reads the terminal
  again and sends nothing if the prompt or its options changed.

## 1.1.1 (2026-12-03)

### Fixed
- Cmd-click works on paths in an agent's chat (Claude Code), not only in a plain terminal. Chestnut now
  finds paths Herdr couldn't: relative to the project the agent works in, cut where a long line wraps,
  shortened ("…/folder/file.md"), or with a space in a folder name ("My Project/..."). Folders and
  other files found this way open with the system's opener (Finder, Explorer).

## 1.1.0 (2026-12-02)

### New
- Cmd-clicking a file path in a terminal also opens the Files panel on that file: its folders open, the
  file is highlighted and scrolled into view. If the file is outside the folder shown, the panel (and
  Changes) switch to the file's repository. Agents' `chestnut.review:` commands do the same.
- Palette: "Chestnut: Files: follow the terminal again".

## 1.0.1 (2026-12-02)

### Fixed
- The Changes panel follows the folder picked in the Files panel (before, it kept following the
  terminal, so a repo picked in Files showed "Not a git repository" in Changes). It's Chestnut's own
  copy of Herdr's Changes mod, `chestnut-changes`. Updating keeps your layout, so the installer
  points its Changes slot at the copy.

## 1.0.0 (2026-12-02)

First version.

### New
- Board, Cells and Work views; per-agent colours; sidebar with folding, renaming and moving sessions.
- Right panel: Notifications above, Asks below (answer agents' questions in place); one inbox button.
- Review pane: click a file in the Files panel to read it (double-click to edit), Cmd/Ctrl-click a path.
- Files panel: Up, the space's folder, choose a folder, follow the terminal.
- Three looks: Hazelnut, Butter, Cacao.
- Setup prompt for Claude Code.
- Installers for macOS/Linux (`install.sh`) and Windows (`install.ps1`); window buttons on Windows.