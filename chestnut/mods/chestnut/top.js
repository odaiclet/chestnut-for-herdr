// The top bar: Board / Cells / Timeline / Beads / Work tabs, and the inbox button that shows or hides the right panel.
// It is always shown, so it also keeps the books: it records a note each time an
// agent needs you or finishes, gives new agents their colour, badges the Dock icon, finds
// what agents are asking (scan.js), and copies what you select in a terminal.

import { div, svg } from "gpui-kit";
import { h_flex } from "gpui-base";
import { agents, spaces, theme, run, shared, setShared, openOverlay, nextCommand, checking, setBadge, window, focused, pickFiles, panes } from "herdr";
import { moveSession, requestMove } from "./move.js";
import { scanAsks } from "./scan.js";
import { scanSubs, placeWorkSubs, openSubs } from "./subs.js";
import { requestReview, placeReview } from "./review.js";
import { applyLook, lookId, setLook } from "./look.js";
import {
  L, ICON, alpha, badge, iconButton, view, setView, panelShown, notes, seenNotes, assignColors,
  hiddenCells, waiting, stamp, startOfToday, nameOf, dismissAll, sessions, cellSessions, renameSession, foldSide, sideFolded } from "./kit.js";

function inboxTip(asking, unread, open) {
  const parts = [];
  if (asking) parts.push(`${asking} waiting on you`);
  if (unread) parts.push(`${unread} notification${unread === 1 ? "" : "s"}`);
  const what = parts.length ? parts.join(" · ") : "Notifications and asks";
  return `${what} · click to ${open ? "hide" : "show"}`;
}

const TABS = [
  { id: "board", label: "Board", icon: "board" },
  { id: "cells", label: "Cells", icon: "grid" },
  { id: "timeline", label: "Timeline", icon: "timeline" },
  { id: "beads", label: "Beads", icon: "beads" },
  { id: "work", label: "Work", icon: "terminal" },
];

export default class Top {
  init(_props, cx) {
    this.prev = {};
    this.badge = undefined;
    this.sel = { key: null, since: 0, copied: null };
    this.copiedAt = 0;
    if (checking()) return;
    // Copy on select: a selection in the focused terminal is copied once it stops changing.
    cx.timer.every(150, (cx) => this.copyOnSelect(cx));
    this.track();
    cx.timer.every(1000, () => this.track());
    // Carries out session moves asked for by the Move menu or a drag in the sidebar.
    this.moving = false;
    cx.timer.every(250, (cx) => this.checkMove(cx));
    // Places review panes asked for by the Files panel, Cmd-clicks, the palette and chestnut.review.
    cx.timer.every(150, (cx) => this.checkReview(cx));
    // Repaints the layout when the look changes (or the shown layout doesn't match it yet).
    this.lookDone = null;
    cx.timer.every(300, (cx) => this.checkLook(cx));
    // What agents are asking: read their screens when they stop (see scan.js).
    cx.spawn(async () => { await scanAsks(); });
    cx.timer.every(2500, (cx) => {
      if (window() && !window().visible) return;
      cx.spawn(async () => { await scanAsks(); });
    });
    cx.timer.every(300, () => placeWorkSubs());
    // What subagents are running, for the banner on their agent's cell (see subs.js).
    cx.timer.every(4000, (cx) => {
      if (window() && !window().visible) return;
      cx.spawn(async () => { await scanSubs(); });
    });
    cx.spawn(async (cx) => {
      for (;;) {
        const c = await nextCommand();
        if (c === "board" || c === "cells" || c === "timeline" || c === "beads" || c === "work") setView(c);
        else if (c === "asks") run("layout.toggle", { id: "asks" });
        else if (c === "inbox") run("layout.show", { id: "asks" });
        else if (c === "next-view") setView(TABS[(TABS.findIndex((t) => t.id === view()) + 1) % TABS.length].id);
        else if (c === "minimize-all") setShared("chestnut.hidden", sessions().map((a) => a.address));
        else if (c === "show-all") { setShared("chestnut.hidden", []); setShared("chestnut.solo", null); }
        else if (c === "dismiss-all") dismissAll();
        else if (c === "close-reviews") {
          for (const x of panes().filter((x) => x.mod === "chestnut")) run("pane.close", { pane: x.pane });
          if (shared("chestnut.reviewWindow")) { run("overlay.close", { id: shared("chestnut.reviewWindow") }); setShared("chestnut.reviewWindow", null); }
        }
        else if (c.startsWith("review:")) requestReview(c.slice(7), { reveal: true });
        else if (c.startsWith("review-edit:")) requestReview(c.slice(12), { edit: true, reveal: true });
        else if (c === "review") {
          // Beside the focused terminal when it's a pane (Work view), else as a floating window.
          const pane = focused()?.pane ?? null;
          const files = await pickFiles({ prompt: "Review" });
          if (files?.[0]) requestReview(files[0], { pane });
        }
        else if (c.startsWith("look:")) setLook(c.slice(5));
        // timeline:<commit>  that commit's bead;  beads:<bead>  that bead in the grid;  subs:<terminal>  its subagents.
        else if (c.startsWith("timeline:")) { setShared("chestnut.tlPick", { id: c.slice(9), at: Date.now() }); setView("timeline"); }
        else if (c.startsWith("beads:")) { setShared("chestnut.bdPick", { id: c.slice(6), at: Date.now() }); setView("beads"); }
        else if (c.startsWith("subs:")) openSubs(c.slice(5));
        else if (c === "find" || c.startsWith("find:")) {
          // The Files panel's search bar, with the words after "find:" filled in.
          setView("work");
          run("layout.show", { id: "panel" });
          run("layout.select", { stack: "panel-body", child: "files" });
          setShared("chestnut.find", { text: c.slice(5), at: Date.now() });
        }
        else if (c.startsWith("files-root:")) {
          // files-root:<space id>|<folder>: that space's Files and Changes show the folder (empty: follow the terminal).
          const [sp, folder] = c.slice(11).split("|");
          const picks = { ...(shared("chestnut.filesRoot") ?? {}) };
          if (sp) { if (folder) picks[sp] = folder; else delete picks[sp]; setShared("chestnut.filesRoot", picks); }
        }
        else if (c === "files-follow") {
          // The Files and Changes panels follow the focused terminal again in this space.
          const sp = spaces().find((x) => x.active);
          const picks = { ...(shared("chestnut.filesRoot") ?? {}) };
          if (sp && picks[sp.id]) { delete picks[sp.id]; setShared("chestnut.filesRoot", picks); }
        }
        else if (c === "copy-on-select") setShared("chestnut.copyOnSelect", shared("chestnut.copyOnSelect") === false);
        else if (c.startsWith("rename:")) renameSession(sessions().find((x) => x.address === c.slice(7)));
        else if (c === "fold-agents") setShared("chestnut.folded", [...new Set(agents().map((a) => a.space))]);
        else if (c === "sidebar") foldSide(!sideFolded());
        else if (c === "unfold-agents") setShared("chestnut.folded", []);
        else if (c === "dock-left" || c === "dock-right") setShared("chestnut.dockPage", { dir: c === "dock-right" ? 1 : -1, at: Date.now() });
        else if (c.startsWith("move:")) { const [, terminal, space] = c.split(":"); if (terminal && space) requestMove(terminal, space); }
        cx.notify();
      }
    });
  }

  checkLook(cx) {
    const want = `${lookId()}@${shared("layout")}`;
    if (this.lookDone === want || this.painting) return;
    this.painting = true;
    cx.spawn(async () => {
      try { if (await applyLook(lookId())) this.lookDone = want; }
      catch (e) { console.log(`chestnut: couldn't apply the look: ${e}`); } // the file changed: next tick
      finally { this.painting = false; }
    });
  }

  copyOnSelect(cx) {
    const f = focused();
    const s = f?.selection;
    // A plain click leaves no selection, or one cell: nothing to copy.
    if (shared("chestnut.copyOnSelect") === false || !f?.terminal || !s
      || (s.start.row === s.end.row && s.start.col === s.end.col)) { this.sel.key = null; return; }
    const key = `${f.terminal}:${s.start.row},${s.start.col}:${s.end.row},${s.end.col}`;
    const now = Date.now();
    if (key !== this.sel.key) { this.sel.key = key; this.sel.since = now; return; }
    if (key === this.sel.copied || now - this.sel.since < 300) return; // still dragging, or done
    this.sel.copied = key;
    run("terminal.copy");
    this.copiedAt = now;
    cx.notify();
    cx.timer.after(1600, (cx) => cx.notify());
  }

  checkReview(cx) {
    const req = shared("chestnut.reviewRequest");
    if (!req) return;
    setShared("chestnut.reviewRequest", null);
    if (Date.now() - (req.at ?? 0) > 10000) return; // a stale request from before a restart
    placeReview(req, cx);
  }

  checkMove(cx) {
    const req = shared("chestnut.move");
    if (!req || this.moving) return;
    setShared("chestnut.move", null);
    if (Date.now() - (req.at ?? 0) > 30000) return; // a stale request from before a restart
    this.moving = true;
    cx.spawn(async (cx) => {
      try { await moveSession(cx, req); } finally { this.moving = false; }
    });
  }

  // Notes, history and colours. Runs once a second; writes shared state only when it changes.
  track() {
    const list = agents();
    assignColors(sessions());
    const seen = seenNotes();
    let all = notes();
    const before = JSON.stringify(all);
    const history = [...(shared("chestnut.history") ?? [])];
    let historyChanged = false;
    for (const a of list) {
      const s = a.status;
      const prev = this.prev[a.address];
      const id = `${a.address}:${stamp(a.address)}`;
      const fresh = prev === undefined ? true : prev !== s;
      // At most one note per agent and status: a reload or a new stamp never doubles it.
      if ((s === "blocked" || s === "done") && fresh && !seen.has(id) && !all.some((n) => n.address === a.address && n.status === s)) {
        all = [{ id, address: a.address, status: s, at: Date.now(), name: nameOf(a), space: a.space_name, program: a.program?.name ?? "" }, ...all];
      }
      if (prev !== undefined && prev !== s && s === "done") {
        history.push({ at: Date.now(), address: a.address });
        historyChanged = true;
      }
      // Answered: a "needs you" note goes once the agent moves on. A finished one stays
      // until you dismiss it, unless the agent has started working again.
      if (s !== "blocked") all = all.filter((n) => !(n.address === a.address && n.status === "blocked"));
      if (s === "working") all = all.filter((n) => !(n.address === a.address && n.status === "done"));
      this.prev[a.address] = s;
    }
    const live = new Set(list.map((a) => a.address));
    if (list.length) all = all.filter((n) => live.has(n.address));
    const once = new Set();
    all = all.filter((n) => { const k = `${n.address}|${n.status}`; if (once.has(k)) return false; once.add(k); return true; }).slice(0, 60);
    if (JSON.stringify(all) !== before) setShared("chestnut.notes", all);
    if (historyChanged) {
      const week = startOfToday() - 6 * 86400000;
      setShared("chestnut.history", history.filter((h) => h.at >= week).slice(-500));
    }
    const needs = waiting().length;
    const text = needs ? String(needs) : null;
    if (text !== this.badge) { this.badge = text; setBadge(text); }
  }


  tab(t, v, current, count) {
    const on = current === v.id;
    return h_flex().id(`view-${v.id}`).h(30).px(12).gap(7).items_center().rounded(9).cursor_pointer()
      .when(on, (el) => el.bg(L.raised).border_1().border_color(L.rim).text_color(L.cocoa).font_semibold())
      .when(!on, (el) => el.text_color(L.muted).hover((s) => s.bg(alpha(L.pink, "1f")).text_color(L.cocoa)))
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
      .on_click(() => setView(v.id))
      .child(svg(ICON(v.icon)).size(14).text_color(on ? L.brownSoft : L.dim))
      .child(v.label)
      .when(count != null, (el) => el.child(count));
  }

  render() {
    const t = theme();
    const current = view();
    const list = agents();
    const needs = list.filter((a) => a.status === "blocked").length;
    const hidden = hiddenCells();
    const cellList = cellSessions();
    const shownCells = cellList.filter((a) => !hidden.has(a.address)).length;
    const unread = notes().length;
    const asksOpen = panelShown("asks");
    const asking = waiting().length;
    const counts = {
      board: needs ? badge(needs) : null,
      cells: cellList.length ? div().text_size(11).text_color(L.dim).child(`${shownCells}/${cellList.length}`) : null,
      timeline: null,
      beads: null,
      work: null,
    };
    const sideShown = panelShown("sidebar");
    const macRoom = window()?.platform === "macos" && !sideShown;
    return h_flex().size_full().pl(macRoom ? 84 : 6).pr(6).gap(4).items_center().text_size(12.5)
      // The sidebar's own hide button goes away with it, so bring it back from here.
      .when(!sideShown, (el) => el.child(iconButton("show-sidebar", "sidebar", () => run("layout.show", { id: "sidebar" }),
        { size: 30, icon: 15, color: L.cocoa, tip: "Show sidebar (⌘B)" })))
      .child(h_flex().gap(4).items_center().p(3).rounded(12).bg(alpha(L.sand, "99")).border_1().border_color(L.rimSoft)
        .children(TABS.map((v) => this.tab(t, v, current, counts[v.id]))))
      .child(div().flex_1())
      .when(Date.now() - this.copiedAt < 1500, (el) => el.child(h_flex().h(24).px(8).gap(5).items_center().rounded(7)
        .bg(alpha(L.pink, "26")).text_size(11.5).text_color(L.cocoa)
        .child(svg(ICON("check")).size(12).text_color(L.pink)).child("Copied")))
      // One button for the right panel (Notifications above, Asks below). Its badge counts both;
      // it's rose while an agent is waiting on an answer, soft pink for notifications only.
      .child(div().relative()
        .child(div().id("inbox-toggle").size(30).flex().items_center().justify_center().rounded(9).cursor_pointer()
          .bg(asksOpen ? L.raised : "#00000000").border_1().border_color(asksOpen ? L.rim : "#00000000")
          .text_color(asksOpen ? L.cocoa : L.muted).hover((s) => s.bg(alpha(L.pink, "1f")).text_color(L.cocoa))
          .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
          .on_click(() => run("layout.toggle", { id: "asks" }))
          .tooltip(inboxTip(asking, unread, asksOpen))
          .child(svg(ICON("inbox")).size(15)))
        .when(asking + unread > 0, (el) => el.child(div().absolute().top(-3).right(-4)
          .child(asking > 0 ? badge(asking + unread) : badge(unread, L.pink, L.brown)))))
      .child(iconButton("palette-cmd", "command", () => run("app.palette"), { size: 30, icon: 14, tip: "Commands" }))
      // Windows and Linux: the layout hides the system title bar, so it draws the window buttons.
      .when(Boolean(window()?.buttons), (el) => el.child(div().w(6))
        .child(iconButton("win-min", "minus", () => run("window.minimize"), { size: 30, icon: 14, tip: "Minimize" }))
        .child(iconButton("win-max", window()?.maximized ? "restore" : "maximize", () => run("window.maximize"),
          { size: 30, icon: 13, tip: window()?.maximized ? "Restore" : "Maximize" }))
        .child(iconButton("win-close", "x", () => run("window.close"), { size: 30, icon: 14, tip: "Close" })));
  }
}
