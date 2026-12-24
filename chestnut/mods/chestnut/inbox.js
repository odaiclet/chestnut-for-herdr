// Notifications, newest first, each in its agent's colour. Two places show it:
//   the top half of the right panel (props.panel), above the Asks;
//   the bell's popover (props.overlay), for when the panel is hidden.
// Click one to go to the agent; × dismisses it; "Dismiss all" clears the list.

import { div, svg, image } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { agents, theme, props, closeOverlay } from "herdr";
import { L, ICON, alpha, colorOf, ago, notes, dismissNote, dismissAll, goTo, iconButton, agentTile, button } from "./kit.js";

const WHAT = { blocked: "needs you", done: "finished" };

export default class Inbox {
  render() {
    const t = theme();
    const list = notes();
    const live = new Map(agents().map((a) => [a.address, a]));
    const panel = Boolean(props()?.panel);
    const close = () => { if (!panel) closeOverlay(props()?.overlay); };
    const row = (n) => {
      const a = live.get(n.address);
      const c = colorOf(n.address);
      return h_flex().id(`note-${n.id}`).w_full().p(10).gap(10).items_center().rounded(10)
        .bg(L.raised).border_1().border_color(L.line).border_l(3).border_color(c)
        .cursor_pointer().hover((s) => s.bg(alpha(L.pink, "1f")))
        .on_click(() => { close(); if (a) goTo(a); })
        .child(a ? agentTile(a, 26) : div().size(26).rounded(8).bg(alpha(c, "33")))
        .child(v_flex().flex_1().min_w(0).gap(2)
          .child(h_flex().gap(6).items_center()
            .child(div().truncate().font_semibold().text_size(12.5).text_color(L.cocoa).child(n.name || n.address))
            .child(div().flex_none().px(6).h(16).flex().items_center().rounded(5).text_size(10).font_semibold()
              .bg(n.status === "blocked" ? alpha(t.blocked, "26") : alpha(t.done, "2e"))
              .text_color(n.status === "blocked" ? t.blocked : t.done)
              .child(WHAT[n.status] ?? n.status)))
          .child(div().truncate().text_size(11).text_color(L.dim).child(`${n.space ?? ""} · ${n.program ?? ""}`)))
        .child(div().flex_none().text_size(11).text_color(L.dim).child(ago(n.at)))
        .child(iconButton(`note-x-${n.id}`, "x", () => dismissNote(n.id), { size: 22, icon: 12, tip: "Dismiss" }));
    };
    const header = h_flex().h(panel ? 46 : 44).flex_none().px(14).gap(8).items_center().border_b(1).border_color(L.line)
      .child(svg(ICON("bell")).size(14).text_color(L.brownSoft))
      .child(div().font_semibold().text_size(panel ? 15 : 13.5).child("Notifications"))
      .child(div().text_size(11.5).text_color(L.dim).child(list.length ? `${list.length}` : ""))
      .child(div().flex_1())
      .when(list.length > 0, (el) => el.child(button("dismiss-all", "Dismiss all", "soft", () => dismissAll(), { h: 24, size: 11.5, px: 9 })));
    const empty = v_flex().items_center().justify_center().gap(8).text_color(L.dim)
      .child(image(ICON("chestnut-color")).size(28))
      .child(div().text_size(12.5).child("All caught up"));
    if (panel) {
      return v_flex().size_full().text_color(L.cocoa)
        .child(header)
        .when(!list.length, (el) => el.child(empty.flex_1()))
        .when(list.length > 0, (el) => el.child(v_flex().id("notes").flex_1().min_h(0).p(10).gap(6).overflow_y_scrollbar()
          .children(list.map(row))));
    }
    // A popup sizes to its content, so the list gets a real height (flex_1 would collapse to 0).
    const listH = Math.min(440, list.length * 70 + 20);
    return v_flex().w_full().bg(L.panelSolid).text_color(L.cocoa)
      .child(header)
      .when(!list.length, (el) => el.child(empty.h(120)))
      .when(list.length > 0, (el) => el.child(v_flex().id("notes").h(listH).p(10).gap(6).overflow_y_scrollbar()
        .children(list.map(row))));
  }
}
