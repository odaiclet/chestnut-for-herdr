# Working on Herdr Chestnut

**Asked to install Chestnut?** Follow `SETUP-PROMPT.md` and skip this file: it is for changing the mod.

The API truth is `~/.config/herdr-app/AGENTS.md`, `herdr.d.ts` and `gpui-kit.d.ts` (Herdr
rewrites them on every start). Read them before changing a mod.

## Loop

1. Edit files under `chestnut/`.
2. `./install.sh` (add `--reset-layout` if you changed `layouts/chestnut.json`).
3. `herdr-app status` shows mod errors; `herdr-app shot x.png` captures the window.

Never copy the installed `layouts/chestnut.json` back here: the Cells view rewrites its
`cells-grid` node at run time.

## Making a release

1. While you work, add what changed to **Unreleased** in `CHANGELOG.md`, in plain words, under New, Changed, Fixed or
   Security. If people must do something when they update, add a **Before you update** line.
2. To release, rename Unreleased to `## 1.2.3 (YYYY-MM-DD)`, put a new empty Unreleased above it, and write the same
   number in `VERSION`. New features raise the middle number, fixes the last one.
3. Run `node scripts/release-notes.cjs --check`, commit and push. `.github/workflows/release.yml` makes the tag and the
   GitHub Release from those notes. Don't make them by hand.

## Gotchas found while building it

- **Mods can't import from another mod folder** (`../x/kit.js` fails the check). That's why Chestnut
  is one mod with one module per part, picked by `props().part`.
- **`layout.set` rejects arguments nested more than 16 levels.** A full layout with cells is
  deeper, so the Dock edits `layouts/<shown>.json` with `writeTextFile(path, text, expected)` and
  Herdr reloads it. The stale check makes a concurrent edit fail and retry on the next tick.
- **`terminals()` has no `status_ms`** (only `status` and `turn`), so `stamp()` is
  `"<status>:<turn>"`. Dismissed asks and notifications are keyed by it.
- **`agents()` returns new objects each call**: compare by `address`, never by reference.
- **Popups size to their content**: a `flex_1` list inside one collapses to 0. Give lists a height.
- **`herdr-app check` has no props**: `main.js` renders nothing then. To check a part, copy
  the mod and hard-code its props in `main.js`.
- OSC 7501 fields are colon-separated: `ESC ] 7501 ; state=blocked:app=x:kind=question BEL`.
- **Glass needs a picture behind it.** A translucent card over an even colour looks solid. The
  layout paints `mods/chestnut/backgrounds/mocha.jpg` , makes
  `canvas`, `chrome` and `background` transparent, sets `terminal_opacity: 0` and puts a ~85%
  brown on pane frames and cells. Technique learned from noah4520/herdr-glass's RECIPE.
- **A popup's tasks stop when it closes**, so the Move menu and the sidebar's drag only set
  `chestnut.move`; the always-shown top bar carries the move out. Moving = `terminal.park`, select the
  target space, `terminal.keep {place: "tab"}` (keep lands in the *shown* space), waiting on
  `panes()` between steps (park and keep finish in the background). Test without clicking:
  `herdr-app do chestnut.move:<terminal>:<space id>`.
- `agents()` only lists terminals whose program reports a status (Claude Code does; `npm run
  dev`, Docker and shells don't). `kit.sessions()` adds every other terminal from `panes()`, with
  `status: null`; the Cells view uses it.
- `herdr-app ls` doesn't show pane names (its `name` is the core terminal's); check a rename in
  Chestnut itself (`panes()[i].name`), e.g. with a screenshot.
- **A `ScrollHandle` can't be set to an offset**, only `scroll_to_item(i)`. The Dock's ‹ › buttons
  measure each pill with `on_size_change` (window px: divide by `settings().zoom`) and reveal the
  pill a page away. Test with `herdr-app do chestnut.dock-right` / `chestnut.dock-left`.
- **A panel's mod starts the first time it's shown.** The Asks panel used to read the agents'
  screens itself, so with it closed nothing was read and the Board had no questions. The top bar
  (always shown) now runs `scan.js`; panels only draw `shared("chestnut.asks")`.
- **Agents in auto mode rarely block.** They end the turn with a question in plain text, and the
  status goes `done` (then `idle` once you look). `parseReply` finds the turn's end
  (`✻ Baked for 21s · done 4:32 PM`), reads the answer back to the last `⏺`, and takes a question
  from its last three sentences (or a closing numbered list). Long answers start above the
  history `hc read` returns, so it reads from the top unless a `❯` message comes first. A
  follow-up is keyed by the terminal's `turn`, not its stamp, so done → idle keeps it (and a
  dismissal). It's answered with `hc send` (a message), not `hc keys`.
- **Copy on select** polls `focused().selection` every 150 ms and runs `terminal.copy` once the
  selection has stood still for 300 ms. `terminal.copy` only copies the focused terminal's
  selection, so a selection in another terminal isn't copied until you click into it.
- **The Files panel is Chestnut's copy of Herdr's `files` mod** (`mods/chestnut-files`, made with
  `mod.clone`, from files 0.1.18). Its change: a click on a local text file sets
  `chestnut.reviewRequest` instead of previewing (double-click: `edit: true`), and the open file's row is
  highlighted. Remote and binary files keep the preview. It keeps its own copy of `REVIEWABLE`
  (mods can't import each other). A copy doesn't get Herdr's updates to `files`: after a Herdr
  update, clone again and re-apply (search main.js for "Chestnut:"). `install.sh` syncs it, and the
  layout's Files slot names `chestnut-files`. Second change: the header's folder buttons (Up, the
  space's folder, choose a folder, follow the terminal), stored per space in `chestnut.filesRoot`;
  `location()` returns the chosen folder when there is one.
- **The Changes panel is a copy too** (`mods/chestnut-changes`, from changes 0.1.18): its `location()`
  reads the same `chestnut.filesRoot`, so Files and Changes always show one folder. After a Herdr
  update, clone again and re-apply (search main.js for "Chestnut"). The layout's Changes slot names it.
- **Reveal in Files:** links and `chestnut.review:` commands set `chestnut.reveal`; chestnut-files opens the
  folders down to the file (or first switches the space's folder to the file's git root), highlights it
  and scrolls to it (`ScrollHandle` on the tree; `rowPaths` maps row index to path). Two traps found:
  `cx.notify()` during render breaks the view ("showing the last version that worked"), and the panel's
  own refresh pauses while the window isn't in front, so the reveal lists its folders itself.
- `chestnut.files-root:<space id>|<folder>` sets a space's Files/Changes folder (empty folder: follow the
  terminal); `chestnut.files-follow` does that for the shown space. Test by space id, not the shown space:
  the person may switch spaces while a test runs.
- **A mod pane isn't told its own pane id** (its props are only what it was opened with), and
  `pane.split` finishes in the background. Every opening goes through `chestnut.reviewRequest`; the top
  bar's `placeReview` gives a new pane a `slot` prop, polls `panes()` for it, and records pane → slot
  in `chestnut.reviewSlots`. With that it reuses the tab's review pane (`chestnut.reviewTarget`, which the
  pane polls), names it after the file, and the pane's own Expand/Close buttons know their pane.
- **In the Cells and Board views, `focused().pane` is still the terminal's hidden model pane**, so a
  `pane.split` there lands in a tab you can't see. `placeReview` splits only when `view()` is
  `work`; elsewhere it opens a `kind: "window"` overlay (key `chestnut-review`, so a new file replaces
  the window in place).
- `overlay.close` with no id closes only dialogs and popups, not windows. The review window's id
  is kept in `chestnut.reviewWindow` so "Close review panes" can close it.
- Link handlers: `mod.json` `link_handlers` plus `link.js` `handleLink`. Herdr added `chestnut` to the
  layout's `link_handlers` by itself on install. Return `"pass"` for files the pane can't show.
  The rule matches every file link (`"."`): when Herdr can't place a path (`link.path` null: relative to
  another folder, wrapped by a chat, `…/`-shortened, or with a space), `link.js` reads the terminal's
  screen with `hc read`, rebuilds candidates (neighbouring words, the rows above and below) and tries
  them under the cwd and its parents, the Files pick, the git root and the cwd's subfolders, in one
  `sh`/PowerShell call. Herdr skips bare filenames (`link.js:12`) before any handler sees them.
- ⌘S in the review pane is an `on_key_down` on the pane's root: keys travel the focus path up from
  the editor, so no `keys.json` binding is needed.
- `hc send` refuses blocked terminals without `--force`; Answer uses `hc keys <t> <digit>`,
  which is how Claude Code's dialogs pick an option.

- **`svg()` tints an icon with one colour** (it's a mask). For a full-colour picture, like the
  smiling chestnut in the sidebar, use `image(path)` (same path form).

- **Looks** (`look.js`): `L` and `KIND` in kit.js are Proxies that read the chosen look's palette
  on every access, so parts need no change to follow a look. The top bar's `checkLook` repaints the
  shown layout file (`paintLayout`: root theme/background/colors, the glass panels by id, cells and
  pane frames, divider hovers) and keeps a `look@layout` stamp so it writes once. New painted
  nodes must be added to `GLASS` in look.js; new colours go in each look's `L`, never as hex in a part.
  Test: `herdr-app do chestnut.look:butter` (or `cacao`, `hazelnut`).

## Shared state (`shared()` keys)

| Key | Written by | What |
|---|---|---|
| `chestnut.colors` | top, side, cells | space id (the agent) → colour index; all its sessions share it |
| `chestnut.notes`, `chestnut.notesSeen` | top, anyone dismissing | notifications, and dismissed ids |
| `chestnut.history` | top | when agents finished (7 days) |
| `chestnut.asks` | top (scan.js) | address → its ask: a dialog (`stamp`) or a follow-up (`reply: true`, `turn`) |
| `chestnut.asksDismissed` | asks, board | address → stamp (dialog) or `reply:<turn>` (follow-up) when dismissed |
| `chestnut.copyOnSelect` | top | `false` turns copy on select off (default on) |
| `chestnut.reviewWindow` | review | the open review window's overlay id (for Close review panes) |
| `chestnut.reviewRequest` | files, link, top commands | `{file, line, edit, pane, at}`: a file for the top bar to show |
| `chestnut.reviewSlots` | review (placeReview) | pane id → slot of each review pane |
| `chestnut.reviewTarget` | review (placeReview) | `{slot, file, line, edit, at}`: switch that review pane to a file |
| `chestnut.asksFocus` | board | the agent Answer was pressed for (shown first) |
| `chestnut.answered` | asks | answer times today |
| `chestnut.hidden`, `chestnut.solo` | cells, side | minimized cells; the maximized cell |
| `chestnut.focusCell` | cells, kit | cell to focus once the grid has it |
| `chestnut.filter` | board | space id the Board shows |
| `chestnut.folded` | side, top | agents (space ids) folded in the sidebar |
| `chestnut.cellsScope` | cells | `"all"` (default) or `"agents"`: what the Cells view shows |
| `chestnut.dockPage` | top | `{dir, at}`: page the Dock's pill strip (the scroll commands) |
| `chestnut.move` | move menu, side drag | `{terminal, space, at}`: a move for the top bar to carry out |
| `chestnut.reveal` | review (placeReview) | `{file, at}`: the Files panel shows this file (from a link or a review command) |
| `chestnut.look` | look menu, palette | `hazelnut` (default), `butter` or `cacao` |
| `chestnut.filesRoot` | chestnut-files | space id → the folder you chose for the Files panel (absent: follow the terminal) |

## Added in 1.2.0

- Timeline view (`timeline.js`, `diff.js`), subagent banner (`subs.js`), Yes/No answers (`answer.js`), Board
  by agent (`board.js`), Files search (chestnut-files).
- Beads view (`grid.js`): files down, tasks or commits across, a dot where they meet. It draws and scrolls its own
  window of rows and columns, since list rows can't hold handlers. `changes.js` is what it shares with the Timeline.
- `helper.cjs` does the disk work and needs Node on PATH. It matches a commit to a task by finding the
  commit's subject in the `git commit` commands of Claude Code transcripts; its cache is `data/chestnut-helper/`.
- Beads (github.com/gastownhall/beads): The Timeline reads each repo's beads with
  `bd --readonly export`. A commit's bead: the id in its message, else the one its session had claimed
  (`bd update <id> --claim`), else the one imported from history (metadata `session` + `day`).
- A Claude Code subagent can only be messaged by its parent, so change requests go to the parent terminal.
- The sidebar collapses to a 60px strip of icons (`foldSide` in `kit.js`, command `chestnut.sidebar`); its width is the
  state, and Herdr's Spaces list goes compact below 160px by itself. The layout's `sidebar` needs `min: 60`.
- The Butter look has darker creams and a star picture (`backgrounds/butter-galaxy.jpg`); its panels are see-through
  so the stars show. `stars.js` adds the twinkling ones behind the mod's own parts (native loops, no timer). Colours: `look.js` and `themes/chestnut-butter.json`.
- The subagent banner is a block in each cell (`cells-subs-*`) and above the Work terminal (`work-subs-bar`, shown by
  `placeWorkSubs` when the active tab's session has subagents). A click opens the pop-up (`openSubs`, a dialog overlay).