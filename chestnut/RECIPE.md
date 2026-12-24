# Chestnut

A warm Herdr layout: frosted brown glass cards (dark tint at 42%, faint white rims, large
shadows) over a soft mocha picture, cream text, light pink accents, and a colour per agent
(space) shared by all its sessions. A Board dashboard, a Cells view with every
agent's terminal in a grid (minimize and restore them like window tabs), an Asks panel that
answers agents' questions in place, and a notification bell where each one can be dismissed.

![Chestnut](layouts/chestnut.svg)

## What you see

Left to right, 10px padding and gaps. Root background `mods/chestnut/backgrounds/mocha.jpg` (cover):
1600×1000, `#6e483a` at the top to `#1a110f` at the bottom with blurred glows (pink `#eca6b0`
top right, caramel `#d09262` left, rose-plum `#a05c6c` bottom, peach `#f2c4b4` middle) and ±3
grain. Root `colors`: `canvas`, `chrome`, `background`
transparent, `surface #2e201bf7`, `popover #2a1c18eb`; `terminal_opacity: 0`. Glass cards
`#1e14116b`, rim `#ffffff1f`, radius 16, shadow lg; pane frames and cells `#2a1e1ad9`; selected glass `#ffffff1c`;
accent `#f2b8c0` (pink buttons carry `#2a1c17` text); text `#f6ebe2`, muted `#d2bbab`, dim `#a88d7d`.

- **Sidebar** (252px, radius 14, glass): brand row (52px, window drag,
  84px left room for the macOS traffic lights at [22, 26]); Herdr's `spaces`; agents grouped by
  space (3px colour bar, program icon, name, time since change, badge, status mark, eye);
  footer with Settings, Look (a pop-up: Hazelnut, Butter, Cacao; see `mods/chestnut/look.js`), Switch layout.
- **Centre column**: top bar (40px, window drag) with a segmented Board / Cells / Timeline / Beads / Work control,
  Asks toggle with a count, bell with unread count, commands. Below it the `main` stack (glass,
  radius 14), then a 26px status bar.
  - **Board**: five 92px tiles (Finished today tinted sage with 8 hourly bars; Needs you
    `#f08a96`; Working `#e3a46f`; Ready in pink; Agents = number of spaces, with the session count under it);
    Next move banner (pink at 12%, pink rim): "<name> asks: “question”", kind badge, space, wait,
    Answer / Go to agent; space chips; a column per agent with a card per session, each led by a
    status banner (Needs you, Working, Ready, Idle) and a line for its running subagents.
  - **Cells**: every terminal with a pane (`panes()`), agents and plain terminals alike (plain ones
    have no status mark and take their space's colour); a dock switch All / Agents only
    (`chestnut.cellsScope`). 46px dock of pills, then a grid (`cells-grid`): 1 column for 1 cell, 2 up to 4,
    3 up to 9, then 4; 10px gaps. Each cell: radius 12, 2px border in the agent colour at 70%,
    32px header tinted with it, then the live terminal.
  - **Work**: Herdr's `tabs` bar, then a `work-body` row: the active tab with pane cards
    (radius 10, border `#ffffff1f`, focus `#f2b8c0`, `pane` headers) and the hidden `panel`
    column (368px, `panel-body` stack of Herdr's `files` and `changes`). The tab bar's Files and
    Changes buttons need exactly these ids: `panel`, `panel-body`, `files`, `changes`.
  - **Timeline** (`timeline.js`): commits, or Beads tasks, by day on a line of coloured dots; on the right the
    picked one's files with +/− counts, Open and In Files, and the diff of the chosen file.
  - **Beads** (`grid.js`): files as a folding tree (300px) down the side, tasks or commits (104px columns) across,
    a glowing dot where they meet, sized by the change; a folded folder's dot counts its files. Click a dot
    for the files and the diff below.
- **Subagent banner** (`subs.js`, 30px): under a cell's header, and above the Work terminal, when the session
  has subagents: spinner, "2 subagents working", the current step. Click: a dialog (70% × 82%) with a tab per
  subagent, its task, steps with commands and results, its report, and Ask for changes.
- **Collapsed sidebar** (60px): spaces as numbers, a colour bar per agent, an icon per session with its status
  and unread badge, footer icons.
- **Asks** (372px, glass): header "Asks / N waiting · K answered today", then cards.

Theme `themes/chestnut.json` (dark): terminal `#f3e6dc` on `#2a1e1a`, accent `#f2b8c0`, selected
`#5e3f40`. Agent colours: Rose `#ec9aa6`, Caramel `#d9a56f`, Sage `#9cc195`, Lavender
`#b6a8e0`, Sky `#94bcd8`, Terracotta `#e0906f`, Honey `#e3c06a`, Plum `#c492b6`.

## How it behaves

- **blocked**: rose "!" mark, card in Needs you with an ASKS YOU box, a card in Asks, a
  notification, Dock badge on the app icon. **working**: caramel spinner, time since it started.
  **done**: sage dot, Ready column with Dismiss, a notification. **idle**: hollow dot.
- Colours belong to agents (spaces): a new agent gets the first unused colour, and every session
  in it shares that colour. The sidebar shows it as a tab on the agent's header, with its
  sessions on a line of that colour; clicking the tab or a cell's dot gives the agent the next one.
- Asks reads each blocked agent's screen every 2.5s (`hc read <t> --lines 0`), finds the last
  run of options numbered from 1 and the question above them. Kind: APPROVAL for a permission
  report or Yes/No options, DECISION for "Which/What/Should…" with a Recommended option, else
  QUESTION. Clicking an option selects it; Answer runs `hc keys <t> <n>`. Yes/No questions show two buttons.
- Follow-ups: a done or idle agent's screen is read once per turn (`--lines 40`). If its last
  answer ends with a question (last three sentences, or a closing numbered list), Asks shows a
  FOLLOW-UP card (pink-lilac `#e7c3d8`) with the sentences before it, any numbered choices,
  Answer (`hc send <t> "Option n: <label>"`) and Reply (a text box; Enter runs `hc send`). The
  Board card gets the ASKS YOU box and Answer. It's keyed by the terminal's `turn`.
- The top bar runs the reading (`scan.js`) every 2.5s, so asks are found with the panel closed.
- Copy on select: once the focused terminal's selection stops changing for 300 ms, Chestnut runs
  `terminal.copy` and flashes a "Copied" chip left of the Asks button.
- Review pane (`review.js`, `link.js`, `chestnut-files`): a click in Files (double-click: Edit) or a Cmd-click on a
  path matching `REVIEWABLE` opens it, one pane per tab, reused. Expand and Close always in its toolbar. Toolbar 42px:
  file icon (pink), name (semibold) with a pink dot when unsaved, folder (dim, `~` for home), status
  note, a Read/Edit segment (Read is "View" for code), Save (pink when there are changes). Read shows
  `TextView.markdown` (selectable, scrollable, 13.5px); View and Edit an `Editor` with the theme's
  ANSI syntax colours and pink Markdown headings. The folder is watched; a change reloads the view,
  or with unsaved edits shows a rose banner: "Keep mine" / "Take theirs". Work view: a pane to the
  right of the terminal, named after the file. Cells and Board: an 820 × 84% window (`panelSolid`).
- Notifications: one per agent and status, newest first. A "needs you" one goes when the agent
  moves on; a "finished" one stays until dismissed or the agent works again. Dismissed ones
  don't come back until the agent's status or turn changes.
- Minimizing a cell (header –, pill eye, sidebar eye) removes it from the grid; its pill fades.
  Clicking a faded pill restores and focuses it. Maximize shows one cell alone.
- The pill strip scrolls sideways. When it overflows, ‹ › buttons at its ends page about a strip's
  width at a time (always at least to the next cut-off pill) and dim at either end.
- Renaming a session: pencil on hover in the sidebar or on a cell header, or double-click the
  name; opens Herdr's `prompt` dialog (pre-filled, "Leave it empty to show the agent's own title
  again") running `pane.rename {pane, name}`. Names: pane name > named tab > the agent's title.
  `herdr-app do chestnut.rename:<terminal>` opens it too.
- Folding: click an agent's header (chevron, colour tab, name) to hide its sessions
  (`chestnut.folded`, kept across restarts); folded, the header shows "N waiting", a working spinner
  and the summed notification badge. The title row's button folds or unfolds every agent; palette
  "Chestnut: Collapse all agents" / "Expand all agents".
- Moving a session: hover a session in the sidebar (or a cell header) and press ⇄ for a "Move to…"
  popup listing the other spaces on that machine with their colour tabs, or drag the session
  (6px threshold) onto an agent header, which outlines in its colour and fills when hovered. The
  top bar carries it out: `terminal.park`, `space.select` the target, `terminal.keep {place: "tab"}`,
  rename the new tab to the old tab's name, or to "" when it had none (keep names it after the
  program, which would hide the session's own title), restore the pane name, return to the previous space and tab, toast
  "Moved to <agent>". `herdr-app do chestnut.move:<terminal>:<space id>` does the same.
- Palette entries "Chestnut: …"; optional keys `⌘⌥1/2/3` views, `⌘⌥A` Asks, `⌘⌥N` notifications.

- `helper.cjs` (Node, run by the mod) finds repositories, reads `git log`, Beads (`bd --readonly export`) and Claude
  Code's session files, and lists a folder's files for search. Subagents are read every 4s, an open one every 2s.
- "Ask for changes" is sent to the parent session, which is the only one that can message its subagent.
- Butter's stars: a picture plus a few layers of stars with native `.loop("opacity")`, never a timer.

## Built from

- Layout root: `titlebar: none`, `theme: chestnut`, `toast: chestnut`, `colors.chrome: #00000000`
  (so Herdr's spaces and tabs mods sit on the glass). Nodes: `sidebar` column, `center` column
  (`top`, `main` stack of `board` / `cells` (`dock`, `cells-grid`, `cells-foot`) / `work`
  (`tabs`, `work-main`), `status`), `asks` column: two glass cards with a 10px gap, `notes`
  (weight 1, part inbox with `panel: true`) above `asks-body` (weight 1.6, part asks).
- One mod, `chestnut`, with parts by `props.part`: top, side (section brand/agents/footer), board,
  dock, cell (terminal or empty), asks, inbox (the right panel's top card, or the bell's popup), status,
  and toast (no part). Also timeline, beads, subs, review, look and move.
- Icons: `icons/chestnut-color.svg` (full colour, a smiling chestnut, drawn with `image()`) for the
  sidebar's brand and the empty states; tinted line icons (`svg()`) everywhere else.
- Herdr functions: agents, terminals, panes, spaces, focused, notify, layout, shared/setShared, run, hc, exec
  (`git diff HEAD --shortstat`), readTextFile/writeTextFile, openOverlay/closeOverlay,
  nextCommand, setBadge, setAgentOrder. Commands: layout.select, layout.toggle/show/hide,
  space.select, tab.select, pane.focus, terminal.park, terminal.keep, tab.rename,
  pane.rename, app.settings, app.palette, mod.open picker.

## Watch out

- `layout.set` caps argument nesting at 16 levels; the Dock writes the layout file instead.
- Mods can't import across mod folders; `terminals()` has no `status_ms`; popups need real
  heights; compare agents by address.
- Answer presses digits: it suits Claude Code-style menus, not free-text questions (use Open
  terminal for those).

## Done when

- `herdr-app check ~/.config/herdr-app/mods/chestnut` passes and `herdr-app status` shows no errors.
- With three agents asking a question, a permission and a decision, Asks shows QUESTION, APPROVAL and DECISION cards with
  3 options each, and the Next move banner quotes the oldest question.
- Answering one presses its number in the terminal, its card leaves Asks, and Finished today goes up when it finishes.
- With the Asks panel closed, an agent that ends its turn with a question still gets a FOLLOW-UP card; answering clears it.
- `herdr-app do chestnut.minimize-all` leaves only `cells-empty` in `cells-grid`;
  `chestnut.show-all` brings every agent's cell back.