// The Look pop-up (sidebar footer → Appearance): pick Hazelnut, Butter or Cacao. Picking only
// records the choice (shared "chestnut.look"); the top bar, which is always shown, repaints the
// layout (a popup's tasks stop when it closes). "More appearance settings" opens Herdr's own.

import { div, svg } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { props, closeOverlay, run } from "herdr";
import { L, ICON, alpha } from "./kit.js";
import { LOOKS, LOOK_ORDER, lookId, setLook } from "./look.js";

export const LOOK_MENU_HEIGHT = 44 + LOOK_ORDER.length * 52 + 12 + 38;

export default class LookMenu {
  render() {
    const p = props() ?? {};
    const close = () => closeOverlay(p.overlay);
    const current = lookId();
    const row = (id) => {
      const lk = LOOKS[id];
      const on = id === current;
      return h_flex().id(`look-${id}`).h(48).px(10).gap(11).items_center().rounded(10).cursor_pointer()
        .bg(on ? L.raised : "#00000000").border_1().border_color(on ? L.rim : "#00000000")
        .hover((s) => s.bg(alpha(L.pink, "1f")))
        .on_click(() => { setLook(id); close(); })
        // Three dots of the look's own colours.
        .child(h_flex().flex_none().gap(3).p(4).rounded(9).bg(lk.L.panelSolid).border_1().border_color(lk.L.rim)
          .children(lk.swatch.map((c, i) => div().size(12).rounded_full().bg(c).border_1().border_color(alpha(lk.L.cocoa, "33")))))
        .child(v_flex().flex_1().min_w(0)
          .child(div().text_size(13).font_semibold().child(lk.name))
          .child(div().truncate().text_size(11).text_color(L.dim).child(lk.note)))
        .when(on, (el) => el.child(svg(ICON("check")).size(14).flex_none().text_color(L.brownSoft)));
    };
    return v_flex().w_full().bg(L.panelSolid).text_color(L.cocoa)
      .child(h_flex().h(44).px(14).gap(8).items_center().border_b(1).border_color(L.line)
        .child(svg(ICON("palette")).size(14).text_color(L.brownSoft))
        .child(div().font_semibold().text_size(13.5).child("Look")))
      .child(v_flex().p(6).gap(4).children(LOOK_ORDER.map(row)))
      .child(h_flex().id("look-more").h(38).px(16).items_center().border_t(1).border_color(L.line)
        .text_size(12).text_color(L.muted).cursor_pointer().hover((s) => s.text_color(L.cocoa))
        .on_click(() => { close(); run("app.settings", { section: "look" }); })
        .child("More appearance settings…"));
  }
}
