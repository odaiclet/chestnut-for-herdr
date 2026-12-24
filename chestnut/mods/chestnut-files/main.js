// Changed for Chestnut from Herdr's files mod 0.1.18 (github.com/herdrdev/herdr-app, Apache License 2.0;
// see NOTICE.md). Changes: a search bar, folder buttons, showing a given file, and opening text files in the review pane.
// A lazy file browser for the focused pane's folder, with bounded read-only previews.
// Chestnut's copy of Herdr's Files mod (mod.clone of files 0.1.18). The one change: a file's preview header
// click on a text file opens it in Chestnut's review pane (Markdown formatted, code with line numbers),
// and a double-click opens it there ready to edit. Remote and binary files keep the preview below.
import { View, div, svg } from "gpui-kit";
import { v_flex, h_flex, Editor, EditorState, ScrollHandle, InputState, Input } from "gpui-base";
import { appHome, checking, spaces, panes, focused, exec, readTextFile, watchFolder, theme, settings, window, shared, setShared, pickFolder } from "herdr";

// The panels share data in one VM, but their host tasks belong to separate copies.
const scans = globalThis[Symbol.for("herdr.repoStatus.v2")] ??= new Map();

async function repoStatus(root, on, { after, visiting, urgent, allowInactive }, cx, current) {
  const repo = JSON.stringify([on, root]), now = Date.now();
  for (const [key, scan] of scans) {
    if (scan.pollAt <= now || (!scan.pollAt && scan.task.is_done())) scans.delete(key);
  }
  while (current()) {
    let scan = scans.get(repo);
    const pending = scan && !scan.pollAt && !scan.task.is_done();
    const reusable = scan?.status?.code === 0 && Date.now() < scan.pollAt
      && (scan.started >= after || (!urgent && Date.now() < scan.watchAt));
    if (!reusable && (!pending || (visiting && scan.started !== undefined && scan.started < after))) {
      if (!allowInactive && window()?.active === false) return null;
      const next = {};
      next.task = cx.spawn(async cx => {
        await cx.sleep(25); // Let both listeners for a watch batch join before starting Git.
        if (!allowInactive && window()?.active === false) return;
        next.started = Date.now();
        try {
          next.status = await exec("git", ["--no-optional-locks", "-c", "core.fsmonitor=false", "status", "--porcelain=v1", "-z", "--no-renames", "--untracked-files=all"], { cwd: root, on });
        } catch (error) {
          next.error = error;
        } finally {
          const finished = Date.now(), duration = finished - next.started;
          const delay = duration < 500 ? 0 : Math.min(60000, 5 * duration);
          next.watchAt = finished + delay;
          next.pollAt = finished + Math.max(10000, delay);
          if (next.status?.code !== 0 && scans.get(repo) === next) scans.delete(repo);
        }
      });
      scans.set(repo, next);
      scan = next;
    }
    // Resume through our own host task, so another copy's close cannot cancel our follow-up work.
    while (current() && !scan.pollAt && !scan.task.is_done()) await cx.sleep(50);
    if (!current()) return null;
    if (!scan.pollAt) continue; // The scanning copy closed or reloaded.
    return scan;
  }
  return null;
}

// Chestnut: the panel follows the focused terminal's folder, unless you picked another folder for
// this space (the header's buttons). Picks are kept per space in shared("chestnut.filesRoot").
const picks = () => shared("chestnut.filesRoot") ?? {};
function setPick(space, folder) {
  const next = { ...picks() };
  if (folder) next[space] = folder; else delete next[space];
  setShared("chestnut.filesRoot", next);
}
function location() {
  const space = spaces().find(s => s.active), f = focused();
  const pane = f?.pane ? panes().find(p => p.pane === f.pane) : null;
  const on = f?.pane === null ? (f.terminal?.includes("/") ? f.terminal.split("/")[0] : null) : space?.machine ?? null;
  const picked = space ? picks()[space.id] : null;
  return { cwd: picked || pane?.cwd || f?.cwd || space?.folder, on, space: space?.id, picked: Boolean(picked) };
}
const parentOf = (path) => path.replace(/[\\/]+$/, "").replace(/[\\/][^\\/]*$/, "") || "/";
// A space with no folder starts its terminals in the machine's home folder.
async function spaceFolder(space, on) {
  if (space?.folder) return space.folder;
  const r = !on && window()?.platform === "windows"
    ? await exec("powershell", ["-NoProfile", "-Command", "[Console]::Out.Write($HOME)"]).catch(() => null)
    : await exec("sh", ["-c", 'printf %s "$HOME"'], { on }).catch(() => null);
  return r?.code === 0 ? r.stdout : null;
}
const key = () => JSON.stringify(location());
const LANG = { ts: "js", tsx: "js", mts: "js", cts: "js", jsx: "js", mjs: "js", toml: "yaml", jsonc: "json", svelte: "html", vue: "html" };
const PER_FOLDER = 500, TOTAL = 5000;
// Chestnut: files the review pane opens (the same list as chestnut/review.js REVIEWABLE; mods can't import each other).
const REVIEWABLE = /\.(md|markdown|mdx|txt|log|csv|tsv|json|jsonc|ya?ml|toml|ini|cfg|conf|xml|html?|css|scss|js|mjs|cjs|jsx|ts|tsx|vue|svelte|py|rb|go|rs|java|kt|swift|c|h|cpp|hpp|cs|php|sh|bash|zsh|fish|sql|graphql|proto|tf|dockerfile|gitignore)$/i;

async function directory(path, on) {
  const windowsDirectory = async () => {
    // Windows PowerShell otherwise uses the console code page; exec decodes UTF-8.
    // Links keep directory attributes even when dangling; check their target.
    // Other reparse points (OneDrive's folders) have no LinkType and are folders.
    // PowerShell reads curly single quotes as quotes too, so they're doubled like '.
    const r = await exec("powershell", ["-NoProfile", "-Command", "[Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false); & { param($p) @(Get-ChildItem -LiteralPath $p -Force -ErrorAction Stop | Where-Object Name -ne '.git' | Select-Object -First 501 | ForEach-Object { @{ name=$_.Name; dir=($_.PSIsContainer -and (-not ($_.Attributes -band [IO.FileAttributes]::ReparsePoint) -or -not $_.LinkType -or ($_.Target -and [IO.Directory]::Exists(([IO.Path]::Combine([IO.Path]::GetDirectoryName($_.FullName), $_.Target[0])))))) } }) | ConvertTo-Json -Compress } '" + path.replace(/['‘’‚‛]/g, "$&$&") + "'"], { on });
    if (r.code !== 0) throw new Error(r.stderr || "Cannot list this folder");
    const result = JSON.parse(r.stdout || "[]");
    return Array.isArray(result) ? result : [result];
  };
  if (!on && window()?.platform === "windows") return windowsDirectory();
  const script = 'n=0; for p in "$1"/* "$1"/.[!.]* "$1"/..?*; do [ -e "$p" ] || [ -L "$p" ] || continue; name=${p##*/}; [ "$name" = .git ] && continue; if [ -d "$p" ]; then kind=d; else kind=f; fi; printf "%s\\0%s\\0" "$kind" "$name"; n=$((n+1)); [ "$n" -gt 500 ] && break; done; test -d "$1"';
  let r;
  try { r = await exec("sh", ["-c", script, "files", path], { on }); }
  catch (e) {
    if (on && String(e).includes("cannot start sh: program not found")) return windowsDirectory();
    throw e;
  }
  if (r.code !== 0) throw new Error(r.stderr || "Cannot list this folder");
  const fields = r.stdout.split("\0"), out = [];
  for (let i = 0; i + 1 < fields.length; i += 2) out.push({ name: fields[i + 1], dir: fields[i] === "d" });
  return out;
}

export default class Files extends View {
  init(_props, cx) {
    // Chestnut: the search bar. It finds files anywhere under the shown folder.
    this.query = ""; this.index = null;
    this.input = InputState.new({ placeholder: "Search files" });
    this.input.on("change", (_e, cx) => { this.query = this.input.value().trim(); if (this.query) this.loadIndex(cx); cx.notify(); });
    this.input.on("submit", (_e, cx) => { const first = this.found().list[0]; if (first) this.openFound(first, cx); });
    // Chestnut: Cmd-clicked files show here (shared "chestnut.reveal"). A reveal asked for just before
    // the panel first opened still counts, so look back a few seconds.
    this.scroll = ScrollHandle.new();
    this.revealAt = Date.now() - 15000;
    this.rowPaths = [];
    this.saved = new Map();
    this.entries = new Map(); this.folders = new Set(); this.pending = new Set(); this.marks = {};
    this.refresh(cx);
    cx.timer.every(500, cx => this.refreshIfDue(cx));
  }

  close() { this.scroll?.release(); this.input?.release(); }

  // Chestnut: every file under the folder, listed by chestnut/helper.cjs when you start to search
  // (in a git repository, the ones git doesn't ignore) and again when that list is half a minute old.
  loadIndex(cx) {
    const root = this.root;
    if (checking() || !root || this.on || this.indexing === root || (this.index?.root === root && Date.now() - this.index.at < 30000)) return;
    this.indexing = root;
    cx.spawn(async cx => {
      try {
        const r = await exec("node", [`${appHome()}/mods/chestnut/helper.cjs`, "files", root], { timeout: 40000 });
        if (r.code !== 0) throw new Error(r.stderr || "Search failed");
        const { files, limited, git } = JSON.parse(r.stdout);
        if (this.root === root) this.index = { root, limited, git, at: Date.now(), files: files.map(path => ({ path, low: path.toLowerCase() })) };
      } catch (e) { if (this.root === root) this.index = { root, at: Date.now(), files: [], error: String(e?.message ?? e) }; }
      finally { if (this.indexing === root) this.indexing = null; cx.notify(); }
    });
  }

  // The matches, best first: every word must be in the path; words in the file's own name count more.
  found() {
    const index = this.index?.root === this.root ? this.index : null;
    if (!index) return { list: [], total: 0 };
    if (this.hits?.index === index && this.hits.query === this.query) return this.hits;
    const words = this.query.toLowerCase().replace(/\\/g, "/").split(/\s+/).filter(Boolean), out = [];
    for (const f of index.files) {
      if (!words.every(w => f.low.includes(w))) continue;
      const name = f.low.slice(f.low.lastIndexOf("/") + 1);
      let score = f.low.length / 100 + f.low.split("/").length;
      for (const w of words) score -= name === w ? 60 : name.startsWith(w) ? 40 : name.includes(w) ? 25 : 0;
      out.push({ path: f.path, score });
    }
    out.sort((a, b) => a.score - b.score || a.path.localeCompare(b.path));
    return (this.hits = { index, query: this.query, total: out.length, list: out.slice(0, 200).map(x => x.path) });
  }

  // "chestnut.find" (palette, a key): put the keyboard in the search bar, with any words it came with.
  checkFind(cx) {
    const ask = shared("chestnut.find");
    if (!ask || ask.at === this.foundAt) return;
    this.foundAt = ask.at;
    if (Date.now() - ask.at > 5000 || this.on || !this.root) return;
    if (this.file) this.show(null);
    if (ask.text) { this.input.set_value(ask.text); this.query = ask.text.trim(); this.loadIndex(cx); }
    this.input.focus();
  }

  clearSearch(cx) { this.input.set_value(""); this.query = ""; cx.notify(); }

  // Opens a match, and opens the tree down to it for when the search is cleared.
  openFound(path, cx, edit = false) {
    this.pendingReveal = { file: `${this.root}/${path}`, at: Date.now() };
    this.applyReveal(cx);
    this.open(path, edit, cx);
  }

  searchBar(t) {
    return h_flex().h(40).flex_none().px(10).items_center().border_b(1).border_color(t.border)
      .on_key_down((e, cx) => { if (e.key === "escape" && this.query) { cx.stop_propagation(); this.clearSearch(cx); } })
      .child(h_flex().flex_1().min_w(0).h(28).px(9).gap(7).items_center().rounded(7).bg(t.raised).border_1().border_color(this.query ? t.accent : t.border)
        .child(svg("mods/chestnut/icons/search.svg").size(13).flex_none().text_color(t.dim))
        .child(Input.new(this.input).flex_1().h_full().items_center().text_size(12.5).text_color(t.foreground))
        .when(Boolean(this.query), el => el
          .child(div().flex_none().text_size(11).text_color(t.dim).child(this.index?.root === this.root ? String(this.found().total) : "…"))
          .child(div().id("files-clear").size(18).flex_none().flex().items_center().justify_center().rounded(5).cursor_pointer().hover(s => s.bg(t.hover)).tooltip("Clear (Esc)")
            .on_click((_e, cx) => this.clearSearch(cx)).child(svg("mods/chestnut/icons/x.svg").size(11).text_color(t.muted)))));
  }

  results(t) {
    const { list, total } = this.found(), index = this.index?.root === this.root ? this.index : null;
    const note = text => div().p(8).text_size(12).text_color(t.dim).child(text);
    return v_flex().id("files-found").flex_1().min_h(0).overflow_y_scrollbar().p(6)
      .children(list.map(path => {
        const cut = path.lastIndexOf("/"), mark = this.marks[`${this.root}/${path}`];
        return h_flex().id(`found-${path}`).h(40).flex_none().px(8).gap(8).items_center().rounded(7).cursor_pointer().hover(s => s.bg(t.hover))
          .when(this.reviewing === `${this.root}/${path}`, el => el.bg(t.selection ?? t.hover))
          .tooltip(path)
          .on_click((e, cx) => this.openFound(path, cx, e?.click_count === 2))
          .child(svg("mods/chestnut-files/file.svg").size(14).flex_none().text_color(t.muted))
          .child(v_flex().flex_1().min_w(0)
            .child(div().w_full().truncate().child(path.slice(cut + 1)))
            .when(cut > 0, el => el.child(div().w_full().truncate().text_size(11).text_color(t.dim).child(path.slice(0, cut)))))
          .when(Boolean(mark), el => el.child(div().text_size(11).text_color(t.muted).child(mark)));
      }))
      .when(!index, el => el.child(note("Looking through the folder…")))
      .when(Boolean(index) && !list.length, el => el.child(note(index.error || (index.git ? "No files match" : "No files match. Hidden folders (names starting with a dot) aren't searched here."))))
      .when(total > list.length, el => el.child(note(`Showing the best ${list.length} of ${total}. Add a word to narrow it.`)))
      .when(Boolean(index?.limited), el => el.child(note("This folder is very large, so only part of it was searched. Pick a project folder above for a full search.")));
  }

  // Chestnut: show a file asked for by a link or a review command. Inside the shown folder, open the
  // folders down to it; outside, switch this space's Files (and Changes) to the file's repository
  // (or its folder), then do the same. The row is highlighted and scrolled into view.
  checkReveal(cx) {
    const r = shared("chestnut.reveal");
    if (!r?.file || r.at <= this.revealAt) return;
    this.revealAt = r.at;
    if (Date.now() - r.at > 15000 || this.on) return;
    const file = r.file.replace(/\\/g, "/");
    this.pendingReveal = { file, at: r.at };
    if (this.root && file.startsWith(this.root + "/")) { this.applyReveal(cx); return; }
    const space = spaces().find(s => s.active);
    if (!space) return;
    const dir = file.replace(/\/[^/]*$/, "") || "/";
    cx.spawn(async cx => {
      const top = await exec("git", ["rev-parse", "--show-toplevel"], { cwd: dir }).catch(() => null);
      const root = top?.code === 0 && top.stdout.trim() ? top.stdout.trim().replace(/\\/g, "/") : dir;
      setPick(space.id, root); // render() sees the new folder; refresh() then applies the reveal
      cx.notify();
    });
  }

  applyReveal(cx) {
    const want = this.pendingReveal;
    if (!want || !this.root || !want.file.startsWith(this.root + "/")) return;
    this.pendingReveal = null;
    const rel = want.file.slice(this.root.length + 1), parts = rel.split("/");
    const open = [];
    for (let i = 1; i < parts.length; i++) { const f = parts.slice(0, i).join("/"); this.folders.add(f); open.push(f); }
    this.reviewing = want.file;
    this.scrollTarget = { path: rel, until: Date.now() + 8000 };
    // List the opened folders now (the panel's own refresh waits while the window isn't in front).
    // The task redraws when done; no cx.notify() here, as this also runs during render.
    const context = this.context;
    if (context && cx?.spawn) cx.spawn(async cx => {
      for (const f of open) {
        if (!this.current(context)) return;
        if (!this.entries.has(f)) await this.loadFolder(f, context).catch(() => {});
      }
      cx.notify();
    });
  }

  refreshIfDue(cx) {
    this.checkReveal(cx);
    this.checkFind(cx);
    const active = window()?.active !== false, context = this.context;
    const refocused = active && this.windowActive === false;
    this.windowActive = active;
    if (!context) return;
    if (refocused && (context.dirtyAt || !context.watch)) context.catchUp = true;
    if (!active || this.loading) return;
    const now = Date.now();
    if (context.catchUp || (context.dirtyAt && now >= context.watchAt) || now >= context.pollAt) this.refresh(cx);
  }

  watch(root, context, cx) {
    if (context.on || context.watch?.root === root) return;
    context.watch?.pending?.cancel();
    const watch = { root };
    context.watch = watch;
    cx.spawn(async cx => {
      try {
        while (this.context === context && context.watch === watch) {
          watch.pending = watchFolder(root);
          const paths = await watch.pending;
          if (paths.length && context.watch === watch && this.current(context)) {
            context.dirtyAt = Date.now() + 1;
            this.refreshIfDue(cx);
          }
        }
      } catch {
        if (context.watch === watch) context.watch = null;
      }
    });
  }

  current(context) {
    return this.context === context && key() === context.key;
  }

  async loadFolder(path, context) {
    const { on, cwd: root } = context;
    const entries = await directory(path ? `${root}/${path}` : root, on);
    if (!this.current(context) || (path && !this.folders.has(path))) return;
    const used = [...this.entries.entries()].filter(([p]) => p !== path).reduce((n, [, e]) => n + e.length, 0);
    this.entries.set(path, entries.slice(0, Math.max(0, Math.min(PER_FOLDER, TOTAL - used))).sort((a, b) => Number(b.dir) - Number(a.dir) || a.name.localeCompare(b.name)));
    if (entries.length > PER_FOLDER || used + entries.length > TOTAL) this.limited = true;
  }

  refresh(cx) {
    const { cwd, on } = location(), next = key();
    const visiting = next !== this.context?.key;
    if (visiting) {
      if (this.context) {
        this.saved.set(this.context.key, { folders: this.folders, file: this.file });
        this.context.watch?.pending?.cancel();
      }
      const saved = this.saved.get(next);
      this.context = { key: next, cwd, on, dirtyAt: 0 }; this.root = cwd; this.on = on; this.entries = new Map(); this.folders = new Set(saved?.folders);
      this.pending = new Set(); this.marks = {}; this.show(null); this.error = null; this.limited = false;
      this.loading = false;
      if (saved?.file) this.show(saved.file, cx);
      this.applyReveal(cx);
    }
    const context = this.context;
    const now = Date.now();
    if (!cwd) {
      context.catchUp = false;
      context.dirtyAt = 0;
      context.pollAt = now + 10000;
      return;
    }
    if (this.loading) return;
    if (context.catchUp && !context.dirtyAt) context.dirtyAt = now + 1;
    const request = {
      after: visiting ? now + 1 : context.dirtyAt || (context.lastStatus ?? -1) + 1,
      visiting,
      urgent: visiting || context.catchUp,
      allowInactive: visiting,
    };
    context.catchUp = false;
    context.pollAt = context.watchAt = now + 10000;
    this.loading = true;
    this.limited = false;
    cx.spawn(async cx => {
      try {
        this.watch(cwd, context, cx);
        const dirtyAtListing = context.dirtyAt;
        for (const path of ["", ...this.folders]) {
          if (!this.current(context)) return;
          await this.loadFolder(path, context);
        }
        const top = await exec("git", ["rev-parse", "--show-toplevel"], { cwd, on }).catch(() => null);
        if (!this.current(context)) return;
        const marks = {};
        let covered = dirtyAtListing;
        if (top?.code === 0) {
          const root = top.stdout.trim();
          const scan = await repoStatus(root, on, request, cx, () => this.context === context);
          if (!scan || !this.current(context)) return;
          const { status, started, pollAt, watchAt } = scan;
          context.lastStatus = started;
          context.pollAt = pollAt;
          context.watchAt = watchAt;
          covered = Math.min(dirtyAtListing, started);
          if (request.urgent && request.after > started) context.catchUp = true;
          if (status?.code === 0) for (const entry of status.stdout.split("\0").filter(Boolean).slice(0, TOTAL)) {
            const xy = entry.slice(0, 2);
            marks[`${root}/${entry.slice(3)}`] = xy === "??" || xy.includes("A") ? "A" : xy.includes("U") ? "U" : xy.includes("D") ? "D" : "M";
          }
        } else {
          context.watchAt = Date.now();
        }
        if (!this.current(context)) return;
        if (context.dirtyAt <= covered) context.dirtyAt = 0;
        this.marks = marks; this.error = null;
      } catch (e) { if (this.current(context)) this.error = String(e); }
      finally {
        if (this.context === context) this.loading = false;
        cx.notify();
      }
    });
  }

  toggle(path, cx) {
    if (this.folders.has(path)) {
      for (const folder of [...this.folders]) if (folder === path || folder.startsWith(path + "/")) {
        this.folders.delete(folder);
        this.entries.delete(folder);
      }
    } else {
      this.folders.add(path);
      if (!this.entries.has(path) && !this.pending.has(path)) {
        const context = this.context;
        this.pending.add(path);
        cx.spawn(async cx => {
          try { await this.loadFolder(path, context); }
          catch (e) { if (this.current(context)) this.error = String(e); }
          finally { if (this.context === context) this.pending.delete(path); cx.notify(); }
        });
      }
    }
    cx.notify();
  }

  show(path, cx) {
    this.code?.release(); this.code = null; this.file = path; this.fileError = null;
    if (!path || !cx) return;
    const context = this.context, root = this.root, on = this.on;
    cx.spawn(async cx => {
      try {
        const text = await readTextFile(`${root}/${path}`, { on });
        if (this.file !== path || !this.current(context)) return;
        if (text === null) { this.fileError = "This file is no longer available"; return; }
        if (text.includes("\0")) { this.fileError = "Binary file · no text preview"; return; }
        const t = theme(), ext = path.includes(".") ? path.split(".").pop() : "txt";
        this.code = EditorState.new({ language: LANG[ext] ?? ext, readonly: true,
          value: text.length > 400000 ? text.slice(0, 400000) + "\n… (file truncated)" : text,
          syntax: { keyword: t.ansi5, string: t.ansi2, comment: t.dim, function: t.ansi4, type: t.ansi3, number: t.ansi1, constant: t.ansi6 } });
      } catch { if (this.file === path && this.current(context)) this.fileError = "Cannot preview this file (binary, too large, or unreadable)"; }
      finally { cx.notify(); }
    });
  }

  rows(prefix, depth, out, t) {
    if (out.length >= TOTAL || depth > 40) return out;
    for (const entry of this.entries.get(prefix) ?? []) {
      if (out.length >= TOTAL) break;
      const path = prefix ? `${prefix}/${entry.name}` : entry.name, open = this.folders.has(path), mark = this.marks[`${this.root}/${path}`];
      this.rowPaths[out.length] = path;
      out.push(h_flex().id(`file-${path}`).h(28).flex_none().pl(8 + depth * 18).pr(8).gap(7).items_center().rounded(7).cursor_pointer().hover(s => s.bg(t.hover))
        .when(!entry.dir && this.reviewing === `${this.root}/${path}`, el => el.bg(t.selection ?? t.hover))
        .on_click((e, cx) => entry.dir ? this.toggle(path, cx) : this.open(path, e?.click_count === 2, cx))
        .child(entry.dir ? svg(`mods/chestnut-files/chevron-${open ? "down" : "right"}.svg`).size(12).flex_none().text_color(t.dim) : div().w(12).flex_none())
        .child(svg(`mods/chestnut-files/${entry.dir ? "folder" : "file"}.svg`).size(14).flex_none().text_color(t.muted))
        .child(div().flex_1().min_w(0).truncate().child(entry.name))
        .when(Boolean(mark), el => el.child(div().text_size(11).text_color(mark === "A" ? t.ansi2 : mark === "D" || mark === "U" ? t.ansi1 : t.blocked).child(mark))));
      if (entry.dir && open) this.rows(path, depth + 1, out, t);
    }
    return out;
  }

  // Chestnut: a click opens a local text file in the review pane (double-click: ready to edit). The top bar
  // places the pane: beside the terminal in the Work view, reusing this tab's review pane if there is one.
  open(path, edit, cx) {
    const file = `${this.root}/${path}`;
    if (this.on || !REVIEWABLE.test(path)) return this.show(path, cx);
    this.reviewing = file;
    setShared("chestnut.reviewRequest", { file, line: null, edit, at: Date.now() });
    cx.notify();
  }

  // Chestnut: the header's folder buttons.
  goTo(folder, cx) {
    const space = spaces().find(s => s.active);
    if (!space || !folder) return;
    setPick(space.id, folder); // render() sees the new location and lists it
    cx.notify();
  }

  folderButtons(t) {
    const space = spaces().find(s => s.active);
    if (!space || this.file) return [];
    const here = location();
    const btn = (id, icon, tip, action, enabled = true) => div().id(id).size(24).flex_none().flex().items_center().justify_center().rounded(6)
      .text_color(enabled ? t.muted : t.dim).opacity(enabled ? 1 : 0.4)
      .when(enabled, el => el.cursor_pointer().hover(s => s.bg(t.hover).text_color(t.foreground))
        .on_click((_e, cx) => action(cx)))
      .tooltip(tip)
      .child(svg(`mods/chestnut-files/${icon}.svg`).size(13));
    const atTop = !this.root || parentOf(this.root) === this.root;
    const atSpace = Boolean(space.folder) && this.root === space.folder;
    return [
      btn("files-up", "arrow-up", atTop ? "Already at the top" : `Up to ${parentOf(this.root).split(/[\\/]/).pop() || "/"}`,
        cx => this.goTo(parentOf(this.root), cx), !atTop),
      btn("files-space", "home", atSpace ? `This is ${space.name}'s folder` : `Go to ${space.name}'s folder${space.folder ? ` (${space.folder})` : ""}`,
        cx => cx.spawn(async cx => { this.goTo(await spaceFolder(space, here.on), cx); }), !atSpace),
      btn("files-pick", "folder-open", here.on ? "Choosing a folder works on this machine only" : "Show another folder…",
        cx => cx.spawn(async cx => { const f = await pickFolder({ prompt: "Show" }); if (f) this.goTo(f, cx); }), !here.on),
      ...(here.picked ? [btn("files-follow", "terminal", "Follow the terminal's folder again", cx => { setPick(space.id, null); cx.notify(); })] : []),
    ];
  }

  // Chestnut: the tree's rows, and a pending scroll to a revealed file once its row exists.
  treeRows(t) {
    this.rowPaths = [];
    const rows = this.rows("", 0, [], t);
    const target = this.scrollTarget;
    if (target) {
      const i = this.rowPaths.indexOf(target.path);
      if (i >= 0) { this.scroll.scroll_to_item(i); this.scrollTarget = null; }
      else if (Date.now() > target.until) this.scrollTarget = null;
    }
    return rows;
  }

  render(cx) {
    this.checkReveal(cx);
    if (key() !== this.context?.key) this.refresh(cx);
    else this.refreshIfDue(cx);
    if (this.query && !this.file && this.index?.root !== this.root) this.loadIndex(cx); // the folder changed mid-search
    const t = theme();
    const font = this.code ? settings() : null;
    return v_flex().id("files").size_full().min_h(0).rounded(10).overflow_hidden().bg(t.background).border_1().border_color(t.border).text_color(t.foreground).text_size(13)
      .child(h_flex().h(42).flex_none().px(14).gap(8).items_center().border_b(1).border_color(t.border)
        .when(Boolean(this.file), el => el.child(div().id("files-back").w(20).cursor_pointer().text_color(t.muted).on_click((_e, cx) => { this.show(null); cx.notify(); }).child("←")))
        .child(div().font_semibold().child("Files"))
        .child(div().id("files-where").flex_1().min_w(0).truncate().text_right().text_size(12).text_color(t.dim)
          .when(!this.file && Boolean(this.root), el => el.tooltip(this.root))
          .child(this.file ?? this.root?.split(/[\\/]/).pop() ?? ""))
        .children(this.folderButtons(t)))
      .when(!this.file && !this.on, el => el.child(this.searchBar(t)))
      .when(!this.file && Boolean(this.query) && !this.on, el => el.child(this.results(t)))
      .when(!this.file && (!this.query || Boolean(this.on)), el => el.child(v_flex().id("files-tree").flex_1().min_h(0).overflow_y_scrollbar().track_scroll(this.scroll).p(6).children(this.treeRows(t))
        .when(Boolean(this.error) || !this.entries.get("")?.length, el => el.child(div().p(8).text_size(12).text_color(t.dim).child(this.error || (this.loading ? "Loading files…" : this.root ? "No files" : "No folder"))))
        .when(this.limited, el => el.child(div().p(8).text_size(11).text_color(t.dim).child("File list limited to 500 entries per folder and 5,000 total")))))
      .when(Boolean(this.file), el => el.child(this.code
        ? Editor.new(this.code).font_family(font.font_family).text_size(font.font_size).flex_1().min_h(0)
        : div().p(12).text_color(t.dim).child(this.fileError || "Loading file…")));
  }
}
