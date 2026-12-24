// The sidebar, in three sections (props.section):
//   brand   the window-drag row: Chestnut's name, search, collapse the sidebar
//   agents  every agent (space) with its colour tab, and its sessions under it: icon, name,
//           status, notifications (click the badge to dismiss them), an eye to minimize or
//           restore its cell, and on hover a Move button. Drag a session onto another agent's
//           header to move it there. Click an agent's header to fold its sessions away; a folded
//           agent still shows what's waiting, its notifications and whether it's working.
//   footer  Settings, Look (Hazelnut / Butter / Cacao), switch layout
// Collapsed (narrower than 160px, when Herdr's Spaces list shrinks to icons too) every section draws
// just its icons, with the names in tooltips.

import { div, svg, image } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { agents, spaces, theme, run, props, window, openOverlay, shared, setShared } from "herdr";
import { requestMove, openMoveMenu, targetsFor } from "./move.js";
import { LOOKS, lookId } from "./look.js";
import { LOOK_MENU_HEIGHT } from "./lookmenu.js";

const openLookMenu = () => openOverlay({ mod: "chestnut", kind: "popup", props: { part: "look" }, width: 300, height: LOOK_MENU_HEIGHT });
import {
  L, ICON, alpha, colorOf, spaceColor, cycleColor, nameOf, ago, statusMark, programIcon, badge, iconButton,
  hiddenCells, toggleHidden, notesFor, dismissNotesFor, goTo, openCell, view, renameSession, sideFolded, foldSide, STATUS,
} from "./kit.js";

const RANK = { blocked: 0, done: 1, working: 2, idle: 3 };

// The name at the top of the sidebar, next to the chestnut.
const TITLE = "Chestnut";

// Folded agents (space ids), kept across restarts.
const folded = () => new Set(shared("chestnut.folded") ?? []);
function setFolded(ids) { setShared("chestnut.folded", [...ids]); }
function toggleFold(space) {
  const f = folded();
  if (f.has(space)) f.delete(space); else f.add(space);
  setFolded(f);
}

export default class Side {
  init() {
    this.hoverRow = null;  // session under the pointer (shows its Move button)
    this.press = null;     // { address, space, x, y } while the left button is down on a session
    this.dragging = false; // moved far enough to be a drag
    this.dragged = false;  // the last press was a drag: swallow its click
    this.over = null;      // agent (space id) under the pointer while dragging
  }

  endDrag(cx) {
    const was = this.dragging;
    this.press = null;
    this.dragging = false;
    this.over = null;
    if (was) cx.notify();
  }

  brand() {
    if (sideFolded()) return h_flex().size_full().items_center().justify_center()
      .child(iconButton("side-unfold", "chevron-right", () => foldSide(false), { size: 34, icon: 17, color: L.cocoa, tip: "Expand Spaces and Agents" }));
    const mac = window()?.platform === "macos" && !window()?.fullscreen;
    return h_flex().size_full().pl(mac ? 84 : 14).pr(8).gap(6).items_center()
      .child(h_flex().flex_1().gap(8).items_center()
        .child(div().size(24).rounded(8).bg(alpha(L.pink, "26")).flex().items_center().justify_center()
          .child(image(ICON("chestnut-color")).size(20)))
        .child(div().font_semibold().text_size(14).text_color(L.cocoa).child(TITLE)))
      .child(iconButton("side-search", "search", () => run("mod.open", { name: "picker" }), { tip: "Find (⌘P)" }))
      .child(iconButton("side-fold", "chevron-left", () => foldSide(true), { icon: 17, color: L.cocoa, tip: "Collapse Spaces and Agents" }));
  }

  // Collapsed: each agent's colour, and an icon per session with its status and notifications.
  rail(t) {
    const groups = new Map();
    for (const a of agents()) groups.set(a.space, [...(groups.get(a.space) ?? []), a]);
    return v_flex().id("side-rail").size_full().py(8).gap(10).items_center().overflow_y_scroll().border_t(1).border_color(alpha(L.line, "cc"))
      .children([...groups].map(([space, group]) => v_flex().gap(3).items_center().flex_none()
        .child(div().id(`rail-${space}`).w(22).h(5).rounded(3).bg(spaceColor(space)).tooltip(group[0].space_name))
        .children([...group].sort((x, y) => (RANK[x.status] ?? 9) - (RANK[y.status] ?? 9)).map((a) => {
          const count = notesFor(a.address).length;
          return div().id(`rail-${a.address}`).relative().size(36).flex_none().flex().items_center().justify_center().rounded(9).cursor_pointer()
            .when(a.focused, (el) => el.bg(L.raised).border_1().border_color(L.rim)).hover((s) => s.bg(alpha(L.pink, "26")))
            .tooltip(`${nameOf(a)}\n${group[0].space_name} · ${STATUS[a.status]?.label ?? a.status}${count ? ` · ${count} notification${count === 1 ? "" : "s"}` : ""}`)
            .on_click(() => (view() === "cells" ? openCell(a) : goTo(a)))
            .child(programIcon(a.program, 17, L.brownSoft))
            .when(a.status !== "idle", (el) => el.child(div().absolute().right(2).bottom(2).child(statusMark(a.status, t, 10))))
            .when(count > 0, (el) => el.child(div().absolute().top(-3).right(-4).child(badge(count))));
        }))));
  }

  row(t, a, hidden, tabs) {
    const c = colorOf(a.address);
    const count = notesFor(a.address).length;
    const off = hidden.has(a.address);
    const hover = this.hoverRow === a.address && !this.dragging;
    const lifted = this.dragging && this.press?.address === a.address;
    return h_flex().id(`side-${a.address}`).h(30).pl(8).pr(4).gap(8).items_center().rounded(9)
      .when(a.focused, (el) => el.bg(L.raised).border_1().border_color(L.rim))
      .when(lifted, (el) => el.opacity(0.45).border_1().border_color(L.pink))
      .cursor_pointer().hover((s) => s.bg(alpha(L.pink, "1f")))
      .on_hover((h, cx) => {
        if (h) this.hoverRow = a.address; else if (this.hoverRow === a.address) this.hoverRow = null;
        cx.notify();
      })
      .on_mouse_down("left", (e) => {
        this.dragged = false;
        this.press = { address: a.address, space: a.space, x: e.position.x, y: e.position.y };
      })
      .on_click((e) => {
        if (this.dragged) { this.dragged = false; return; }
        if (e?.click_count === 2) { renameSession(a); return; }
        view() === "cells" ? openCell(a) : goTo(a);
      })
      .child(programIcon(a.program, 14, off ? L.dim : L.brownSoft))
      .child(div().flex_1().min_w(0).truncate().text_size(12.5).text_color(off ? L.dim : L.cocoa).child(nameOf(a)))
      .when(count > 0, (el) => el.child(div().id(`side-notes-${a.address}`).flex_none().cursor_pointer()
        .tooltip("Dismiss notifications")
        .on_click((_e, cx) => { cx.stop_propagation(); dismissNotesFor(a.address); })
        .child(badge(count))))
      .when(!hover, (el) => el.child(div().flex_none().text_size(10.5).text_color(L.dim).child(ago(tabs.get(a.tab)?.changed_at))))
      .when(hover, (el) => el.child(iconButton(`side-rename-${a.address}`, "pencil", () => renameSession(a),
        { size: 20, icon: 11, tip: "Rename (or double-click the name)" })))
      .when(hover && targetsFor(a).length > 0, (el) => el.child(iconButton(`side-move-${a.address}`, "move",
        () => openMoveMenu(openOverlay, a), { size: 20, icon: 12, tip: "Move to another agent (or drag it onto one)" })))
      .child(div().w(16).flex_none().flex().justify_center().child(statusMark(a.status, t, 11)))
      .child(iconButton(`side-eye-${a.address}`, off ? "eye-off" : "eye", () => toggleHidden(a.address),
        { size: 20, icon: 12, tip: off ? "Restore its cell" : "Minimize its cell" }));
  }

  agents() {
    const t = theme();
    const list = agents();
    const hidden = hiddenCells();
    const groups = new Map();
    for (const a of list) groups.set(a.space, [...(groups.get(a.space) ?? []), a]);
    const needs = list.filter((a) => a.status === "blocked").length;
    const tabs = new Map(spaces().flatMap((sp) => sp.tabs.map((tb) => [tb.id, tb])));
    return v_flex().id("side-agents-root").size_full().pt(6)
      .on_window_mouse_move((e, cx) => {
        if (!this.press) return;
        if (e.pressed_button !== "left") { this.endDrag(cx); return; }
        if (!this.dragging && Math.hypot(e.position.x - this.press.x, e.position.y - this.press.y) > 6) {
          this.dragging = true;
          cx.notify();
        }
      })
      .on_window_mouse_up("left", (_e, cx) => {
        if (this.dragging) {
          this.dragged = true;
          if (this.over && this.over !== this.press.space) requestMove(this.press.address, this.over);
        }
        this.endDrag(cx);
      })
      .child(h_flex().h(26).px(12).gap(6).items_center()
        .child(div().text_size(11.5).font_semibold().text_color(this.dragging ? L.pink : L.muted)
          .child(this.dragging ? "Drop on an agent to move it there" : "Agents"))
        // Agents are the groups (one per space); each can run several sessions.
        .child(div().text_size(11).text_color(L.dim).child(String(groups.size)))
        .child(div().flex_1())
        .when(needs > 0, (el) => el.child(div().text_size(11).text_color(t.blocked).child(`${needs} need${needs === 1 ? "s" : ""} you`)))
        .when(groups.size > 0, (el) => {
          const f = folded();
          const allFolded = [...groups.keys()].every((id) => f.has(id));
          return el.child(iconButton("side-fold-all", allFolded ? "unfold-all" : "fold-all",
            () => setFolded(allFolded ? [...f].filter((id) => !groups.has(id)) : [...f, ...groups.keys()]),
            { size: 22, icon: 13, tip: allFolded ? "Expand all agents" : "Collapse all agents" }));
        }))
      .child(v_flex().id("side-agents").flex_1().min_h(0).px(6).pb(6).gap(1).overflow_y_scrollbar()
        .when(!list.length, (el) => el.child(div().px(8).py(10).text_size(12).text_color(L.dim).child("No agents running.")))
        .children([...groups.entries()].map(([space, group]) => this.agent(t, space, group, hidden, tabs))));
  }

  // One agent (a space: website, api...) with its colour tab, and its sessions under it
  // on a line of the same colour. Click the tab to give the agent its next colour.
  agent(t, space, group, hidden, tabs) {
    const c = spaceColor(space);
    const name = group[0].space_name;
    const needs = group.filter((a) => a.status === "blocked").length;
    const isFolded = folded().has(space);
    const working = group.some((a) => a.status === "working");
    const unread = group.reduce((n, a) => n + notesFor(a.address).length, 0);
    const target = this.dragging && this.press?.space !== space;
    const over = target && this.over === space;
    return v_flex().pt(6)
      .child(h_flex().id(`agent-${space}`).h(28).pl(2).pr(8).gap(6).items_center().rounded(9)
        .cursor_pointer().hover((s) => s.bg(alpha(L.pink, "14")))
        .tooltip(isFolded ? `Show ${name}'s sessions` : `Fold ${name}'s sessions`)
        .on_click(() => toggleFold(space))
        .on_hover((h, cx) => {
          if (h) this.over = space; else if (this.over === space) this.over = null;
          if (this.dragging) cx.notify();
        })
        .when(target, (el) => el.border_1().border_color(over ? c : alpha(c, "59")))
        .when(over, (el) => el.bg(alpha(c, "33")))
        .child(svg(ICON(isFolded ? "chevron-right" : "chevron-down")).size(12).flex_none().text_color(L.dim))
        .child(div().id(`agent-color-${space}`).w(14).h(18).flex_none().rounded(4).bg(c)
          .border_1().border_color(alpha("#ffffff", "33")).cursor_pointer()
          .hover((s) => s.opacity(0.8)).tooltip(`Change ${name}'s colour`)
          .on_click((_e, cx) => { cx.stop_propagation(); cycleColor(null, space); }))
        .child(div().flex_1().min_w(0).truncate().text_size(12.5).font_semibold().text_color(L.cocoa).child(name))
        .when(needs > 0, (el) => el.child(div().text_size(10.5).text_color(t.blocked).child(`${needs} waiting`)))
        // Folded: what the hidden sessions would have told you.
        .when(isFolded && working, (el) => el.child(statusMark("working", t, 11)))
        .when(isFolded && unread > 0, (el) => el.child(div().id(`agent-notes-${space}`).flex_none().cursor_pointer()
          .tooltip("Dismiss notifications")
          .on_click((_e, cx) => { cx.stop_propagation(); for (const a of group) dismissNotesFor(a.address); })
          .child(badge(unread))))
        .child(div().text_size(10.5).text_color(L.dim).child(`${group.length} session${group.length === 1 ? "" : "s"}`)))
      .when(!isFolded, (el) => el.child(v_flex().ml(14).pl(4).gap(1).border_l(2).border_color(alpha(c, "8c"))
        .children([...group].sort((x, y) => (RANK[x.status] ?? 9) - (RANK[y.status] ?? 9)).map((a) => this.row(t, a, hidden, tabs)))));
  }

  footer() {
    if (sideFolded()) return v_flex().size_full().py(6).gap(1).items_center().border_t(1).border_color(alpha(L.line, "cc"))
      .child(iconButton("side-settings", "settings", () => run("app.settings"), { size: 29, icon: 15, tip: "Settings" }))
      .child(iconButton("side-look", "palette", () => openLookMenu(), { size: 29, icon: 15, tip: `Look: ${LOOKS[lookId()].name}` }))
      .child(iconButton("side-layout", "layers", () => run("layout.switch"), { size: 29, icon: 15, tip: "Switch layout (⌘⇧L)" }));
    const item = (id, icon, label, action) => h_flex().id(id).h(28).px(10).gap(9).items_center().rounded(8)
      .text_size(12.5).text_color(L.muted).cursor_pointer().hover((s) => s.bg(alpha(L.pink, "1f")).text_color(L.cocoa))
      .on_click(action).child(svg(ICON(icon)).size(14)).child(label);
    return v_flex().size_full().px(6).py(6).gap(1).border_t(1).border_color(alpha(L.line, "cc"))
      .child(item("side-settings", "settings", "Settings", () => run("app.settings")))
      .child(item("side-look", "palette", `Look: ${LOOKS[lookId()].name}`, () => openLookMenu()))
      .child(item("side-layout", "layers", "Switch layout (⌘⇧L)", () => run("layout.switch")));
  }

  render() {
    const s = props()?.section;
    if (s === "brand") return this.brand();
    if (s === "footer") return this.footer();
    return sideFolded() ? this.rail(theme()) : this.agents();
  }
}
