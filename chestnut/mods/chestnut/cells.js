// The Cells view: every agent's live terminal side by side, each in a cell of its own colour.
//
// Dock      the strip above the grid. One pill per agent, like window tabs: a shown cell's
//           pill is solid, a minimized one is faded. Click a faded pill to bring its cell back;
//           the eye on a pill minimizes or restores it. The Dock also owns the grid: it rewrites
//           the layout's "cells-grid" node whenever the set of shown cells changes. It edits the
//           layout file itself (Herdr applies layout edits live): the whole tree is too deep
//           to pass to layout.set, which takes at most 16 levels of nesting.
// CellHead  the header on top of each cell: colour dot (click: next colour), name, status,
//           notification count (click: dismiss), and buttons to open its tab, maximize, minimize.

import { div, svg } from "gpui-kit";
import { v_flex, h_flex, ScrollHandle } from "gpui-base";
import { agents, theme, run, props, layout, shared, setShared, checking, settings, appHome, readTextFile, writeTextFile, openOverlay } from "herdr";
import { openMoveMenu, targetsFor } from "./move.js";
import { subsOf } from "./subs.js";
import {
  L, ICON, terminalBg, alpha, colorOf, cycleColor, nameOf, statusMark, programIcon, badge, iconButton, button,
  hiddenCells, setHidden, toggleHidden, findNode, renameSession, sessions, cellSessions, cellsScope, notesFor, dismissNotesFor, goTo,
} from "./kit.js";

const keyOf = (address) => address.replace(/[^A-Za-z0-9]/g, "-");

function columnsFor(n) {
  if (n <= 1) return 1;
  if (n <= 4) return 2;
  if (n <= 9) return 3;
  return 4;
}

function cellNode(a) {
  const c = colorOf(a.address);
  const k = keyOf(a.address);
  return {
    id: `cell-${k}`, type: "column", radius: 12, background: terminalBg(), shadow: "md",
    border: { width: 2, color: c + "b3" },
    focus: { border: { width: 2, color: c } },
    children: [
      { id: `cellh-${k}`, type: "block", size: { px: 32 }, content: { mod: "chestnut", props: { part: "cell", terminal: a.address } } },
      // The banner of its subagents, when it has any.
      ...(subsOf(a.address).length ? [{ id: `cells-subs-${k}`, type: "block", size: { px: 30 }, content: { mod: "chestnut", props: { part: "subs", terminal: a.address } } }] : []),
      { id: `cellt-${k}`, type: "block", content: { terminal: a.address } },
    ],
  };
}

/** The grid's rows of cells for the agents now shown. */
function gridFor(list) {
  const hidden = hiddenCells();
  let shown = list.filter((a) => !hidden.has(a.address));
  const solo = shared("chestnut.solo");
  if (solo && shown.some((a) => a.address === solo)) shown = shown.filter((a) => a.address === solo);
  if (!shown.length) {
    return [{ id: "cells-empty", type: "block", content: { mod: "chestnut", props: { part: "cell", empty: true } } }];
  }
  const cols = columnsFor(shown.length);
  const rows = [];
  for (let i = 0; i < shown.length; i += cols) {
    rows.push({ id: `cells-row-${i / cols}`, type: "row", gap: 10, children: shown.slice(i, i + cols).map(cellNode) });
  }
  return rows;
}

// What matters when comparing the wanted grid with the layout's: ids, terminals and colours.
const shape = (n) => ({
  id: n.id,
  t: n.content?.terminal ?? n.content?.props?.terminal ?? null,
  b: n.border?.color ?? null,
  g: typeof n.background === "string" ? n.background : null,
  c: (n.children ?? []).map(shape),
});

export class Dock {
  init(_props, cx) {
    this.lastSent = "";
    this.sentAt = 0;
    this.writing = false;
    // The pill strip scrolls sideways: trackpad, wheel, or the ‹ › buttons at its ends.
    this.strip = ScrollHandle.new();
    this.widths = new Map(); // address → pill width (script px)
    this.can = { left: false, right: false };
    if (checking()) return;
    this.sync(cx);
    cx.timer.every(400, (cx) => this.sync(cx));
    cx.timer.every(200, (cx) => this.measure(cx));
  }

  close() {
    this.strip?.release();
  }

  // Whether there are pills hidden off either end of the strip; re-render only on a change.
  measure(cx) {
    // A "Chestnut: Scroll cell tabs" command (top bar) asks for a page.
    const ask = shared("chestnut.dockPage");
    if (ask && ask.at !== this.pageAt) {
      this.pageAt = ask.at;
      if (Date.now() - ask.at < 2000) this.page(ask.dir, cellSessions(), cx);
    }
    const x = this.strip.offset().x;
    const vw = this.strip.viewport_size().width;
    const cw = this.strip.content_size().width;
    const can = { left: x > 1, right: x + vw < cw - 1 };
    if (can.left !== this.can.left || can.right !== this.can.right) {
      this.can = can;
      cx.notify();
    }
  }

  // Scroll about one strip's width: reveal the pill that ends (or starts) a page away,
  // and always at least the next pill that's cut off.
  page(dir, list, cx) {
    const GAP = 6;
    const x = this.strip.offset().x;
    const vw = this.strip.viewport_size().width;
    const spans = [];
    let at = 0;
    for (const a of list) {
      const w = this.widths.get(a.address) ?? 0;
      spans.push([at, at + w]);
      at += w + GAP;
    }
    const reach = vw * 0.8;
    let i = -1;
    if (dir > 0) {
      const edge = x + vw;
      const first = spans.findIndex(([, end]) => end > edge + 1);           // first pill cut off
      if (first >= 0) {
        i = first;
        while (i + 1 < spans.length && spans[i + 1][1] <= edge + reach) i++; // as far as a page reaches
      }
    } else {
      const starts = spans.map(([start]) => start);
      const last = starts.findLastIndex((start) => start < x - 1);         // last pill cut off
      if (last >= 0) {
        i = last;
        while (i - 1 >= 0 && starts[i - 1] >= x - reach) i--;
      }
    }
    if (i >= 0) this.strip.scroll_to_item(i);
    cx?.notify?.();
  }

  arrow(dir, list) {
    const on = dir > 0 ? this.can.right : this.can.left;
    return div().id(`dock-${dir > 0 ? "right" : "left"}`).size(24).flex_none().flex().items_center().justify_center()
      .rounded(7).border_1().border_color(on ? L.rim : L.rimSoft).bg(on ? L.raised : "#00000000")
      .text_color(on ? L.cocoa : alpha(L.dim, "66"))
      .when(on, (el) => el.cursor_pointer().hover((s) => s.bg(alpha(L.pink, "2e")))
        .tooltip(dir > 0 ? "More sessions →" : "← Earlier sessions")
        .on_click((_e, cx) => this.page(dir, list, cx)))
      .child(svg(ICON(dir > 0 ? "chevron-right" : "chevron-left")).size(13));
  }

  sync(cx) {
    const root = layout();
    const grid = findNode(root, "cells-grid");
    if (!grid) return;
    const want = gridFor(cellSessions());
    const sig = JSON.stringify(want.map(shape));
    if (sig === JSON.stringify((grid.children ?? []).map(shape))) {
      const focus = shared("chestnut.focusCell");
      if (focus) {
        setShared("chestnut.focusCell", null);
        if (findNode(root, `cellt-${keyOf(focus)}`)) run("pane.focus", { terminal: focus });
      }
      return;
    }
    // Don't resend the same tree while the app is still applying it.
    if (this.writing || (sig === this.lastSent && Date.now() - this.sentAt < 3000)) return;
    this.writing = true;
    this.lastSent = sig;
    this.sentAt = Date.now();
    cx.spawn(async () => {
      try {
        const path = `${appHome()}/layouts/${shared("layout") ?? "chestnut"}.json`;
        const text = await readTextFile(path);
        if (!text) return;
        const doc = JSON.parse(text);
        const node = findNode(doc, "cells-grid");
        if (!node) return;
        node.children = want;
        // Fails (and retries on the next tick) if the file changed since we read it.
        await writeTextFile(path, JSON.stringify(doc, null, 2) + "\n", text);
      } catch (e) {
        console.log(`chestnut: couldn't update the cells grid: ${e}`);
        this.lastSent = "";
      } finally {
        this.writing = false;
      }
    });
  }

  pill(t, a, hidden, solo) {
    const c = colorOf(a.address);
    const count = notesFor(a.address).length;
    return h_flex().id(`pill-${a.address}`).h(28).pl(9).pr(4).gap(7).items_center().rounded(9).flex_none().max_w(230)
      .cursor_pointer()
      .when(!hidden, (el) => el.bg(L.raised).border_1().border_color(alpha(c, "cc")).text_color(L.cocoa))
      .when(hidden, (el) => el.bg(alpha(c, "1f")).border_1().border_color(alpha(c, "55")).text_color(L.dim))
      .hover((s) => s.bg(alpha(c, "33")))
      .on_click(() => {
        if (hidden) setHidden(a.address, false);
        setShared("chestnut.focusCell", a.address);
      })
      .tooltip(hidden ? "Minimized: click to bring it back" : `${a.space_name} · ${a.tab_name}`)
      .child(div().size(9).flex_none().rounded_full().bg(c).when(hidden, (el) => el.opacity(0.55)))
      .child(div().truncate().text_size(12).font_medium().child(nameOf(a)))
      .child(statusMark(a.status, t, 11))
      .when(count > 0, (el) => el.child(badge(count)))
      .when(solo === a.address, (el) => el.child(svg(ICON("maximize")).size(11).text_color(L.brownSoft)))
      .child(iconButton(`pill-eye-${a.address}`, hidden ? "eye-off" : "eye", () => toggleHidden(a.address),
        { size: 20, icon: 12, tip: hidden ? "Restore" : "Minimize" }))
      .on_size_change((size) => this.widths.set(a.address, size.width / (Number(settings()?.zoom) || 1)));
  }

  render() {
    const t = theme();
    const list = cellSessions();
    const scope = cellsScope();
    const hidden = hiddenCells();
    const solo = shared("chestnut.solo");
    const anyHidden = list.some((a) => hidden.has(a.address));
    const scrolls = this.can.left || this.can.right;
    return h_flex().size_full().px(10).gap(6).items_center()
      .when(scrolls, (el) => el.child(this.arrow(-1, list)))
      .child(h_flex().id("dock-pills").flex_1().min_w(0).gap(6).items_center().overflow_x_scrollbar().track_scroll(this.strip)
        .when(!list.length, (el) => el.child(div().text_size(12).text_color(L.dim).child(scope === "agents" ? "No agents yet: start one with ⌘T and it shows up here." : "No sessions yet: open a tab with ⌘T.")))
        .children(list.map((a) => this.pill(t, a, hidden.has(a.address), solo))))
      .when(scrolls, (el) => el.child(this.arrow(1, list)))
      .child(h_flex().flex_none().p(2).gap(2).rounded(8).bg(alpha(L.sand, "99")).border_1().border_color(L.rimSoft)
        .children([["all", "All"], ["agents", "Agents only"]].map(([id, label]) => div().id(`scope-${id}`).h(22).px(8)
          .flex().items_center().rounded(6).text_size(11).cursor_pointer()
          .when(scope === id, (el) => el.bg(L.raised).text_color(L.cocoa).font_medium())
          .when(scope !== id, (el) => el.text_color(L.dim).hover((s) => s.text_color(L.cocoa)))
          .tooltip(id === "all" ? "Every terminal: agents, dev servers, shells" : "Only terminals running an agent")
          .on_click(() => setShared("chestnut.cellsScope", id)).child(label))))
      .when(Boolean(solo), (el) => el.child(button("unsolo", "Show grid", "soft", () => setShared("chestnut.solo", null), { h: 26, size: 11.5, icon: "grid" })))
      .when(anyHidden, (el) => el.child(button("show-all", "Show all", "soft", () => setShared("chestnut.hidden", []), { h: 26, size: 11.5, icon: "eye" })))
      .when(list.length > 0 && !anyHidden, (el) => el.child(button("hide-all", "Minimize all", "ghost", () => setShared("chestnut.hidden", [...hiddenCells(), ...list.map((a) => a.address)]), { h: 26, size: 11.5, icon: "minus" })));
  }
}

export class CellHead {
  render() {
    const t = theme();
    const p = props() ?? {};
    if (p.empty) {
      const none = !cellSessions().length;
      return v_flex().size_full().items_center().justify_center().gap(10).rounded(14).bg(alpha(L.sand, "66"))
        .child(svg(ICON("grid")).size(26).text_color(L.pinkDeep))
        .child(div().text_size(14).font_semibold().text_color(L.cocoa).child(none ? "No agents running" : "All cells are minimized"))
        .child(div().text_size(12).text_color(L.dim).child(none ? "Start an agent (⌘T) and it gets a cell here." : "Click a pill above to bring a cell back."))
        .when(!none, (el) => el.child(button("empty-show-all", "Show all", "primary", () => setShared("chestnut.hidden", []), { icon: "eye" })));
    }
    const a = sessions().find((x) => x.address === p.terminal);
    if (!a) return div().size_full();
    const c = colorOf(a.address);
    const count = notesFor(a.address).length;
    const solo = shared("chestnut.solo") === a.address;
    return h_flex().id(`cellhead-${a.address}`).size_full().pl(10).pr(5).gap(8).items_center()
      .bg(alpha(c, "2b")).border_b(1).border_color(alpha(c, "66")).text_size(12)
      .on_click(() => run("pane.focus", { terminal: a.address }))
      .child(div().id(`cell-color-${a.address}`).size(12).flex_none().rounded_full().bg(c).border_2().border_color(L.cocoa)
        .cursor_pointer().tooltip(`Change ${a.space_name}'s colour`)
        .on_click((_e, cx) => { cx.stop_propagation(); cycleColor(a.address); }))
      .child(programIcon(a.program, 14, L.brownSoft))
      // The agent (space) leads; the session's own name follows, quieter.
      .child(div().flex_none().max_w(180).truncate().text_size(13).font_semibold().text_color(L.cocoa).child(a.space_name))
      .child(div().flex_none().text_color(alpha(L.dim, "99")).child("·"))
      .child(div().id(`cell-name-${a.address}`).flex_1().min_w(0).truncate().text_size(11.5).text_color(L.dim)
        .tooltip("Double-click to rename")
        .on_click((e, cx) => { if (e?.click_count === 2) { cx.stop_propagation(); renameSession(a); } })
        .child(nameOf(a)))
      .child(statusMark(a.status, t, 12))
      .when(count > 0, (el) => el.child(div().id(`cell-notes-${a.address}`).flex_none().cursor_pointer().tooltip("Dismiss notifications")
        .on_click((_e, cx) => { cx.stop_propagation(); dismissNotesFor(a.address); })
        .child(h_flex().gap(3).items_center().child(svg(ICON("bell")).size(11).text_color(t.blocked)).child(badge(count)))))
      .child(iconButton(`cell-rename-${a.address}`, "pencil", () => renameSession(a), { size: 22, icon: 11, tip: "Rename" }))
      .when(targetsFor(a).length > 0, (el) => el.child(iconButton(`cell-move-${a.address}`, "move", () => openMoveMenu(openOverlay, a), { size: 22, icon: 12, tip: "Move to another agent" })))
      .child(iconButton(`cell-go-${a.address}`, "terminal", () => goTo(a), { size: 22, icon: 13, tip: "Open its tab" }))
      .child(iconButton(`cell-solo-${a.address}`, solo ? "restore" : "maximize", () => setShared("chestnut.solo", solo ? null : a.address), { size: 22, icon: 12, tip: solo ? "Back to the grid" : "Maximize" }))
      .child(iconButton(`cell-min-${a.address}`, "minus", () => setHidden(a.address, true), { size: 22, icon: 13, tip: "Minimize" }));
  }
}
