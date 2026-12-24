// How Herdr's notifications pop up in Chestnut (the layout's "toast"): a cream card with a
// coloured edge. Click it to run its action (usually: go to the agent); × just dismisses it.

import { div, image, svg } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { props, closeOverlay, run, theme } from "herdr";
import { L, ICON, alpha } from "./kit.js";

const EDGE = { error: "blocked", warning: "working", success: "done", info: "accent" };

export default class Toast {
  render() {
    const t = theme();
    const p = props() ?? {};
    const edge = t[EDGE[p.level] ?? "accent"] ?? L.brownSoft;
    const first = (s) => (typeof s === "string" ? s.split("\n", 1)[0] : s ?? "");
    return h_flex().id("chestnut-toast").size_full().pl(14).pr(8).gap(12).items_center()
      .bg(L.panelSolid).border_l(4).border_color(edge).cursor_pointer()
      .hover((s) => s.bg(L.raised))
      .on_click(() => {
        if (p.action?.name) run(p.action.name, p.action.args ?? {});
        closeOverlay(p.overlay);
      })
      .child(p.icon
        ? div().size(28).flex_none().flex().items_center().justify_center().rounded(8).bg(alpha(edge, "26")).child(image(p.icon).w(16).h(16))
        : div().size(10).flex_none().rounded_full().bg(edge))
      .child(v_flex().flex_1().min_w(0).gap(2)
        .child(div().truncate().font_semibold().text_size(13).text_color(L.cocoa).child(first(p.title)))
        .when(Boolean(p.body), (el) => el.child(div().truncate().text_size(12).text_color(L.muted).child(first(p.body)))))
      .child(div().id("toast-x").size(24).flex_none().flex().items_center().justify_center().rounded(7)
        .text_color(L.dim).hover((s) => s.bg(alpha(L.pink, "2e")).text_color(L.cocoa))
        .on_click((_e, cx) => { cx.stop_propagation(); closeOverlay(p.overlay); })
        .child(svg(ICON("x")).size(12)));
  }
}
