// The status bar: agent counts by status, answers and notifications today, the clock.

import { div, svg } from "gpui-kit";
import { h_flex } from "gpui-base";
import { agents, spaces, theme, run, checking } from "herdr";
import { L, ICON, alpha, notes, answeredToday } from "./kit.js";

const two = (n) => String(n).padStart(2, "0");

export default class Status {
  init(_props, cx) {
    if (checking()) return;
    cx.timer.every(20000, (cx) => cx.notify());
  }

  render() {
    const t = theme();
    const list = agents();
    const n = (s) => list.filter((a) => a.status === s).length;
    const agentCount = new Set(list.map((a) => a.space)).size; // an agent is a space; its terminals are sessions
    const space = spaces().find((s) => s.active);
    const now = new Date();
    const item = (c, text) => h_flex().gap(5).items_center().child(div().size(6).rounded_full().bg(c)).child(text);
    return h_flex().size_full().px(14).gap(14).items_center().text_size(11.5).text_color(L.muted)
      .child(div().text_color(L.cocoa).child(`${agentCount} agent${agentCount === 1 ? "" : "s"} · ${list.length} session${list.length === 1 ? "" : "s"}`))
      .child(item(t.working, `${n("working")} working`))
      .child(item(t.blocked, `${n("blocked")} need you`))
      .child(item(t.done, `${n("done")} ready`))
      .child(item(t.idle, `${n("idle")} idle`))
      .when(Boolean(space?.branch), (el) => el.child(h_flex().gap(5).items_center().text_color(L.dim)
        .child(svg(ICON("git")).size(11)).child(space.branch)))
      .child(div().flex_1())
      .child(div().text_color(L.dim).child(`${answeredToday()} answered today · ${notes().length} unread`))
      .child(div().id("status-palette").text_color(L.dim).cursor_pointer().on_click(() => run("app.palette")).child("⌘⇧P commands"))
      .child(div().font_medium().text_color(L.cocoa).child(`${two(now.getHours())}:${two(now.getMinutes())}`));
  }
}
