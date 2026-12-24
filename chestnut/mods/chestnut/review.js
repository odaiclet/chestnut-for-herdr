// The review pane: read a file beside the agent that wrote it, and fix it when you need to.
//   Markdown shows formatted (headings, lists, tables, code); other text files show as code with
//   line numbers, at the line that was clicked. Edit switches to the source; ⌘S or Save writes it.
//   It follows the file on disk: when an agent changes it, the view reloads by itself. With
//   unsaved edits it says so instead, and you choose: keep yours or take theirs.
// Opened by a click in the Files panel (double-click: ready to edit), a Cmd-click on a path in a
// terminal (link.js), the palette's "Chestnut: Review a file…", or `herdr-app do chestnut.review:<path>`.
// All of them ask the top bar (chestnut.reviewRequest), which places it (placeReview):
//   Work view   one review pane per tab, to the right of the terminal. A new file replaces what
//               the pane shows; with unsaved edits it asks first.
//   Cells/Board the terminals there aren't panes, so it opens as a floating window you can drag.
// Its toolbar always shows Expand and Close, since Herdr's pane header only appears on hover.

import { div, svg } from "gpui-kit";
import { v_flex, h_flex, Editor, EditorState, TextView } from "gpui-base";
import {
  run, openOverlay, closeOverlay, readTextFile, writeTextFile, watchFolder, theme, settings, checking,
  panes, focused, shared, setShared, notify,
} from "herdr";
import { L, ICON, alpha, iconButton, view } from "./kit.js";
import { openUrl, openPath } from "./open.js";

export const MARKDOWN = /\.(md|markdown|mdx)$/i;
// File types the review pane opens. Anything else (images, PDFs, archives) keeps Herdr's usual opener.
// chestnut-files/main.js keeps a copy of this list (mods can't import each other).
export const REVIEWABLE = /\.(md|markdown|mdx|txt|log|csv|tsv|json|jsonc|ya?ml|toml|ini|cfg|conf|xml|html?|css|scss|js|mjs|cjs|jsx|ts|tsx|vue|svelte|py|rb|go|rs|java|kt|swift|c|h|cpp|hpp|cs|php|sh|bash|zsh|fish|sql|graphql|proto|tf|dockerfile|gitignore)$/i;
const LANG = { ts: "js", tsx: "js", mts: "js", cts: "js", jsx: "js", mjs: "js", cjs: "js", toml: "yaml", yml: "yaml", jsonc: "json", svelte: "html", vue: "html", htm: "html", markdown: "markdown", mdx: "markdown", md: "markdown", sh: "bash", zsh: "bash" };

const base = (path) => path.split("/").pop();
const folder = (path) => path.replace(/\/[^/]*$/, "") || "/";
const tilde = (path) => path.replace(/^\/Users\/[^/]+/, "~");
const slots = () => shared("chestnut.reviewSlots") ?? {};

/** Asks the top bar to show `file` for review. `pane`: the terminal it belongs beside, if known. */
// reveal: also show the file in the Files panel (its folders opened, its row highlighted). Links and
// the review commands ask for it; a click in the Files panel doesn't need it.
export function requestReview(file, { line = null, edit = false, pane = null, reveal = false } = {}) {
  if (file) setShared("chestnut.reviewRequest", { file, line, edit, pane, reveal, at: Date.now() });
}

/** The top bar's half of requestReview: reuse this tab's review pane, split a new one, or open the window. */
export function placeReview(req, cx) {
  const { file, line = null, edit = false } = req;
  const all = panes();
  const pane = view() === "work" ? (req.pane ?? focused()?.pane ?? null) : null;
  // The Files panel (chestnut-files) shows the file; in the Work view, open the panel on it.
  if (req.reveal) {
    setShared("chestnut.reveal", { file, at: Date.now() });
    if (view() === "work") {
      run("layout.show", { id: "panel" });
      run("layout.select", { stack: "panel-body", child: "files" });
    }
  }
  const here = pane ? all.find((x) => x.pane === pane) : null;
  if (!here) {
    // Cells and Board: Herdr still reports the terminal's hidden pane there, so a split would land out
    // of sight. A window instead; its key makes a new file replace it in place.
    setShared("chestnut.reviewWindow", openOverlay({ mod: "chestnut", kind: "window", key: "chestnut-review", width: 820, height: 0.84,
      props: { part: "review", file, line, edit } }));
    return;
  }
  const known = slots();
  const open = all.find((x) => x.mod === "chestnut" && x.tab === here.tab && known[x.pane]);
  if (open) {
    setShared("chestnut.reviewTarget", { slot: known[open.pane], file, line, edit, at: Date.now() });
    run("pane.focus", { pane: open.pane });
    return;
  }
  // A mod pane isn't told its own id: give it a slot name, then find the pane the split made and
  // record which pane holds that slot (the split finishes in the background, so look a few times).
  const slot = `r${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  const before = new Set(all.map((x) => x.pane));
  run("pane.split", { direction: "right", pane: here.pane, mod: "chestnut", props: { part: "review", file, line, edit, slot } });
  let tries = 0;
  const find = () => {
    const now = panes();
    const made = now.find((x) => x.mod === "chestnut" && !before.has(x.pane));
    if (made) {
      const live = new Set(now.map((x) => x.pane));
      const kept = Object.fromEntries(Object.entries(slots()).filter(([p]) => live.has(p)));
      setShared("chestnut.reviewSlots", { ...kept, [made.pane]: slot });
      run("pane.rename", { pane: made.pane, name: base(file) });
    } else if (++tries < 30) cx.timer.after(100, find);
  };
  find();
}

export default class Review {
  init(p, cx) {
    this.slot = p?.slot ?? null;          // which review pane this is (null: the floating window)
    this.overlay = p?.overlay ?? null;
    this.closed = false;
    this.gen = 0;                         // bumps when the pane switches files (ends the old watch)
    this.reset(p?.file ?? null, p?.line, p?.edit);
    if (checking()) return;
    if (this.file) this.start(cx);
    // Another file asked for this pane (Files panel click, Cmd-click, palette).
    if (this.slot) cx.timer.every(200, (cx) => this.checkTarget(cx));
  }

  reset(file, line, edit) {
    this.watch?.cancel();
    this.state?.release();
    this.gen++;
    this.file = file;
    this.line = Number(line) || null;
    this.md = MARKDOWN.test(file ?? "");
    this.mode = edit ? "edit" : this.md ? "read" : "view"; // read (formatted Markdown) · view (code, read only) · edit
    this.disk = null;      // the file as it is on disk (what Save compares against)
    this.state = null;     // the editor (code view or edit)
    this.draft = null;     // unsaved edits while not in Edit mode
    this.dirty = false;
    this.conflict = false; // the file changed on disk while there were unsaved edits
    this.error = null;
    this.note = null;      // a short status line: "Saved 2:05 PM", "Reloaded: the file changed on disk"
    this.saved = false;    // just saved, and not edited since: the Save button shows "Saved"
    this.saveError = null; // why the last save failed, when it wasn't a conflict
    this.pending = null;   // a file asked for while this one has unsaved edits
    this.closeArmed = false;
  }

  start(cx) {
    const gen = this.gen;
    cx.spawn(async (cx) => {
      await this.load(cx);
      if (gen !== this.gen) return;
      cx.notify();
      // A focus() outside a click can be ignored while the pane appears, so ask again shortly after.
      if (this.mode === "edit") for (const ms of [120, 600]) cx.timer.after(ms, () => { if (gen === this.gen) this.state?.focus(); });
      this.follow(cx, gen);
    });
  }

  checkTarget(cx) {
    const t = shared("chestnut.reviewTarget");
    if (!t || t.slot !== this.slot || t.at === this.targetAt) return;
    this.targetAt = t.at;
    this.open(t.file, t.line, t.edit, cx);
  }

  // Shows another file here. The same file again: a double-click switches it to Edit.
  open(file, line, edit, cx) {
    if (file === this.file) {
      if (edit && this.mode !== "edit") this.setMode("edit", cx);
      return;
    }
    if (this.dirty) { this.pending = { file, line, edit }; cx.notify(); return; }
    this.reset(file, line, edit);
    this.start(cx);
    const pane = this.myPane();
    if (pane) run("pane.rename", { pane, name: base(file) });
    cx.notify();
  }

  myPane() {
    if (!this.slot) return null;
    return Object.entries(slots()).find(([, s]) => s === this.slot)?.[0] ?? null;
  }

  async load(cx) {
    const gen = this.gen;
    try {
      const text = await readTextFile(this.file);
      if (gen !== this.gen) return;
      if (text === null) { this.error = "This file doesn't exist (any more)."; return; }
      if (text.includes("\0")) { this.error = "This is a binary file: nothing to review as text."; return; }
      this.error = null;
      this.disk = text;
      this.dirty = false;
      this.conflict = false;
      this.draft = null;
      this.build(cx);
    } catch {
      if (gen === this.gen) this.error = "Can't read this file (too big, over 1 MB, or not readable).";
    }
  }

  // Watches the file's folder; reloads when the file changes, unless there are unsaved edits.
  follow(cx, gen) {
    cx.spawn(async (cx) => {
      while (!this.closed && gen === this.gen) {
        this.watch = watchFolder(folder(this.file));
        const changed = await this.watch;
        if (this.closed || gen !== this.gen || !changed.length) return;
        const text = await readTextFile(this.file).catch(() => null);
        if (gen !== this.gen || text === null || text === this.disk) continue;
        if (this.dirty) this.conflict = true;
        else { this.disk = text; this.state?.set_value(text); this.saved = false; this.note = "Reloaded: the file changed on disk"; }
        cx.notify();
      }
    });
  }

  close() {
    this.closed = true;
    this.watch?.cancel();
    this.state?.release();
  }

  // The editor for the current mode. Read mode (Markdown) draws from text, so it needs none.
  build(cx) {
    this.state?.release();
    this.state = null;
    if (this.mode === "read") return;
    const t = theme();
    const ext = (this.file.match(/\.([^./]+)$/)?.[1] ?? "txt").toLowerCase();
    const text = this.draft ?? this.disk;
    this.state = EditorState.new({
      language: LANG[ext] ?? ext,
      value: text,
      readonly: this.mode !== "edit",
      soft_wrap: this.md,
      font_family: settings()?.font_family,
      syntax: { keyword: t.ansi5, string: t.ansi2, comment: t.dim, function: t.ansi4, type: t.ansi3, number: t.ansi1, constant: t.ansi6,
        heading: L.pink, strong: L.cocoa, emphasis: L.muted, code: t.ansi3, quote: L.dim, list: L.pink, link: t.ansi4 },
    });
    this.state.on("change", (_e, cx) => {
      if (this.mode !== "edit") return;
      const dirty = this.state.value() !== this.disk;
      if (dirty !== this.dirty || this.saved) { this.dirty = dirty; this.saved = false; this.note = null; this.saveError = null; this.closeArmed = false; cx.notify(); }
    });
    if (this.line && this.mode === "view") {
      const lines = text.split("\n");
      const start = lines.slice(0, Math.min(this.line, lines.length) - 1).reduce((n, l) => n + l.length + 1, 0);
      this.state.set_selected_range({ start, end: start + (lines[this.line - 1]?.length ?? 0) });
    }
    if (this.mode === "edit") this.state.focus();
  }

  // What the file shows: your unsaved edits if there are any, else the file on disk.
  text() {
    if (this.mode === "edit" && this.state) return this.state.value();
    return this.draft ?? this.disk ?? "";
  }

  setMode(mode, cx) {
    if (mode === this.mode || this.disk === null) return;
    if (this.mode === "edit") this.draft = this.dirty ? this.state.value() : null; // keep unsaved edits
    this.mode = mode;
    this.build(cx);
    if (mode === "edit") this.draft = null;
    cx.notify();
  }

  async save(cx) {
    if (!this.dirty || this.saving) return false;
    this.saving = true;
    const text = this.mode === "edit" ? this.state.value() : this.draft;
    try {
      await writeTextFile(this.file, text, this.disk);
      this.disk = text;
      this.dirty = false;
      this.draft = null;
      this.conflict = false;
      this.saveError = null;
      this.closeArmed = false;
      this.saved = true;
      this.note = `Saved ${new Date().toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}`;
      notify({ title: "Saved", body: base(this.file), level: "success", timeout: 2500 });
      return true;
    } catch (err) {
      // A changed file is a conflict (choose whose version wins); anything else is a real failure.
      const now = await readTextFile(this.file).catch(() => null);
      if (now !== null && now !== this.disk) this.conflict = true;
      else this.saveError = `Couldn't save: ${String(err?.message ?? err ?? "unknown error").slice(0, 160)}`;
      return false;
    } finally {
      this.saving = false;
      cx.notify();
    }
  }

  // Conflict: keep my edits (write them over the newer file) or take the file as it is now.
  async overwrite(cx) {
    this.disk = await readTextFile(this.file).catch(() => null);
    this.conflict = false;
    await this.save(cx);
  }
  async reload(cx) {
    await this.load(cx);
    this.note = "Reloaded: your unsaved edits were dropped";
    cx.notify();
  }

  // Another file was asked for while this one has unsaved edits.
  async openPending(saveFirst, cx) {
    const next = this.pending;
    if (!next) return;
    if (saveFirst && !(await this.save(cx))) return; // a failed save keeps you here, with its banner
    this.dirty = false;
    this.pending = null;
    this.open(next.file, next.line, next.edit, cx);
  }

  closePane() {
    if (this.overlay) { closeOverlay(this.overlay); return; }
    const pane = this.myPane();
    if (pane) run("pane.close", { pane });
  }

  // Links in Markdown: web links open in the browser; a link to another file opens it here.
  // Other files go to open.js: documents open with their app, anything that could run is only
  // shown in Finder / Explorer. Other link schemes are refused. (A file an agent wrote is not
  // to be trusted: a link in it must not be able to start a program.)
  link(url) {
    if (/^[a-z][a-z0-9+.-]*:/i.test(url) && !/^(file:|[a-z]:[\\/])/i.test(url)) { openUrl(url); return; }
    const path = decodeURIComponent(url.replace(/^file:\/\//, "").replace(/#.*$/, ""));
    if (!path) return;
    const absolute = path.startsWith("/") || /^[a-z]:[\\/]/i.test(path); // a Windows drive path too
    const abs = (absolute ? path : `${folder(this.file)}/${path}`).replace(/\/\.\//g, "/");
    if (REVIEWABLE.test(abs)) requestReview(abs, { pane: null });
    else openPath(abs);
  }

  modeButton(id, label, on, action) {
    return div().id(id).h(24).px(10).flex().items_center().rounded(6).text_size(12).cursor_pointer()
      .when(on, (el) => el.bg(L.raised).text_color(L.cocoa).font_semibold())
      .when(!on, (el) => el.text_color(L.muted).hover((s) => s.text_color(L.cocoa)))
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
      .on_click((_e, cx) => action(cx))
      .child(label);
  }

  action(id, label, icon, primary, action, tip) {
    return h_flex().id(id).h(26).px(10).gap(6).items_center().rounded(7).flex_none().text_size(12).font_medium().cursor_pointer()
      .bg(primary ? L.pink : L.raised).text_color(primary ? L.brown : L.cocoa).border_1().border_color(primary ? L.pink : L.line)
      .hover((s) => s.opacity(0.85))
      .when(Boolean(tip), (el) => el.tooltip(tip))
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
      .on_click((_e, cx) => action(cx))
      .when(Boolean(icon), (el) => el.child(svg(ICON(icon)).size(13)))
      .child(label);
  }

  toolbar() {
    const edit = this.mode === "edit";
    const pane = this.myPane();
    const zoomed = pane ? Boolean(panes().find((x) => x.pane === pane)?.zoomed) : false;
    const done = theme().done;
    return h_flex().h(42).flex_none().px(12).gap(8).items_center().border_b(1).border_color(L.line)
      .child(svg(ICON("file-text")).size(15).flex_none().text_color(L.pink))
      .child(v_flex().flex_1().min_w(0)
        .child(h_flex().gap(6).items_center()
          .child(div().truncate().text_size(13).font_semibold().text_color(L.cocoa).child(base(this.file)))
          .when(this.dirty, (el) => el.child(div().flex_none().size(7).rounded_full().bg(L.pink).tooltip("Unsaved changes"))))
        .child(div().truncate().text_size(10.5).text_color(L.dim).child(tilde(folder(this.file)))))
      .when(Boolean(this.note) && !this.dirty, (el) => el.child(h_flex().flex_none().gap(4).items_center().text_size(11.5)
        .text_color(this.saved ? L.cocoa : L.muted)
        .when(this.saved, (el) => el.child(svg(ICON("check")).size(12).text_color(done)))
        .child(this.note)))
      .child(h_flex().flex_none().p(2).gap(2).rounded(8).bg(alpha(L.sand, "99")).border_1().border_color(L.rimSoft)
        .child(this.modeButton("review-read", this.md ? "Read" : "View", !edit, (cx) => this.setMode(this.md ? "read" : "view", cx)))
        .child(this.modeButton("review-edit", "Edit", edit, (cx) => this.setMode("edit", cx))))
      .when((edit || this.dirty) && !this.saved, (el) => el.child(this.action("review-save", this.saving ? "Saving…" : "Save", "save", this.dirty, (cx) => this.save(cx),
        this.dirty ? "Save (⌘S)" : "No changes to save")))
      .when(this.saved, (el) => el.child(h_flex().id("review-saved").h(26).px(10).gap(6).items_center().rounded(7).flex_none()
        .text_size(12).font_medium().text_color(done).bg(alpha(done, "1f")).border_1().border_color(alpha(done, "66"))
        .tooltip("Saved to disk. Edit again to make new changes.")
        .child(svg(ICON("check")).size(13)).child("Saved")))
      // Always shown: Herdr's own pane header (zoom, close) only appears on hover.
      .child(div().w(1).h(18).flex_none().bg(L.line))
      .when(Boolean(pane), (el) => el.child(iconButton("review-zoom", zoomed ? "restore" : "maximize",
        () => run("pane.zoom", { pane }), { tip: zoomed ? "Restore" : "Expand to the whole tab" })))
      .child(iconButton("review-close", "x", (_e, cx) => {
        if (this.dirty && !this.closeArmed) { this.closeArmed = true; cx.notify(); return; }
        this.closePane();
      }, { tip: this.dirty ? "Close (unsaved changes)" : "Close" }));
  }

  banner(text, buttons) {
    return h_flex().flex_none().mx(12).mt(10).px(12).py(8).gap(10).items_center().rounded(9)
      .bg(alpha(L.rose, "26")).border_1().border_color(alpha(L.rose, "66"))
      .child(div().flex_1().min_w(0).text_size(12).text_color(L.cocoa).child(text))
      .children(buttons);
  }

  body() {
    if (this.error) return v_flex().flex_1().items_center().justify_center().gap(8).p(24)
      .child(svg(ICON("file-text")).size(24).text_color(L.dim))
      .child(div().text_size(13).text_color(L.muted).child(this.error));
    if (this.disk === null) return div().p(16).text_size(12).text_color(L.dim).child("Loading…");
    if (this.mode === "read") {
      return div().id("review-md-wrap").flex_1().min_h(0).px(22).py(16).text_size(13.5).text_color(L.cocoa)
        .when(Boolean(this.overlay), (el) => el.on_mouse_down("left", (_e, cx) => cx.stop_propagation()))
        .child(TextView.markdown("review-md", this.text()).selectable(true).scrollable(true)
          .on_link_click((url) => this.link(url)).size_full());
    }
    const font = settings() ?? {};
    return div().id("review-code-wrap").flex_1().min_h(0).flex().flex_col()
      .when(Boolean(this.overlay), (el) => el.on_mouse_down("left", (_e, cx) => cx.stop_propagation()))
      .on_click(() => { if (this.mode === "edit") this.state?.focus(); })
      .child(Editor.new(this.state).font_family(font.font_family).text_size(Number(font.font_size) || 12).flex_1().min_h(0));
  }

  render() {
    if (!this.file) return div().p(16).text_color(L.dim).child("No file to review.");
    return v_flex().id("review").size_full().bg(this.overlay ? L.panelSolid : "#00000000").text_color(L.cocoa)
      .on_key_down((e, cx) => {
        if (e.keystroke === "cmd-s") { cx.stop_propagation(); this.save(cx); }
        else if (e.keystroke === "escape" && this.overlay && !this.dirty) closeOverlay(this.overlay);
      })
      .child(this.toolbar())
      .when(this.closeArmed && this.dirty, (el) => el.child(this.banner("You have unsaved changes. Close anyway?", [
        this.action("review-close-save", "Save and close", null, true, async (cx) => { if (await this.save(cx)) this.closePane(); }),
        this.action("review-close-drop", "Close without saving", null, false, () => this.closePane()),
      ])))
      .when(Boolean(this.pending), (el) => el.child(this.banner(`Unsaved changes in ${base(this.file)}. Save them before opening ${base(this.pending.file)}?`, [
        this.action("review-pending-save", "Save and open", null, true, (cx) => this.openPending(true, cx)),
        this.action("review-pending-drop", "Discard and open", null, false, (cx) => this.openPending(false, cx)),
        this.action("review-pending-stay", "Keep editing", null, false, (cx) => { this.pending = null; cx.notify(); }),
      ])))
      .when(this.conflict, (el) => el.child(this.banner("The file changed on disk while you were editing it (an agent may have written it).", [
        this.action("review-overwrite", "Keep mine", null, true, (cx) => this.overwrite(cx), "Save your edits over the newer file"),
        this.action("review-reload", "Take theirs", null, false, (cx) => this.reload(cx), "Drop your edits and show the file as it is now"),
      ])))
      .when(Boolean(this.saveError), (el) => el.child(this.banner(this.saveError, [])))
      .child(this.body());
  }
}
