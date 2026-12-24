// Moving a session (one agent terminal) into another agent's space, e.g. a "code review"
// session into another agent. Herdr has no single command for it, so Chestnut uses its official ones:
//   1. terminal.park   the session's pane goes away; the program keeps running
//   2. space.select    show the target agent's space
//   3. terminal.keep   give the session a new tab there (in the shown space)
//   4. rename the new tab and pane as they were, and go back to where you were
// The session keeps running throughout (same address, same history). If it was the only tab of
// its old space, that space closes, as closing its last tab would.
//
// The menu (part "move") and the sidebar's drag and drop only *ask* for a move
// (shared "chestnut.move"); the top bar, which is always shown, carries it out, because a popup's
// tasks stop when it closes.

import { div, svg } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { agents, spaces, panes, focused, run, notify, props, closeOverlay, setShared } from "herdr";
import { L, ICON, alpha, nameOf, spaceColor, sessions } from "./kit.js";

export function requestMove(terminal, space) {
  setShared("chestnut.move", { terminal, space, at: Date.now() });
}

/** Spaces the session can move to: other spaces on the same machine. */
export function targetsFor(a) {
  const all = spaces();
  const from = all.find((s) => s.id === a?.space);
  return all.filter((s) => s.id !== a?.space && (s.machine ?? null) === (from?.machine ?? null));
}

export async function moveSession(cx, req) {
  const wait = (ms) => new Promise((resolve) => cx.timer.after(ms, () => resolve()));
  const until = async (test, ms = 6000) => {
    for (let t = 0; t <= ms; t += 150) {
      const v = test();
      if (v) return v;
      await wait(150);
    }
    return null;
  };
  const a = sessions().find((x) => x.address === req.terminal);
  const target = spaces().find((s) => s.id === req.space);
  if (!a || !target || a.space === target.id) return;
  if (!targetsFor(a).some((s) => s.id === target.id)) {
    notify({ title: "Can't move there", body: "A session can only move to a space on the same machine.", level: "warning" });
    return;
  }
  const name = nameOf(a);
  const fromTab = spaces().find((s) => s.id === a.space)?.tabs.find((t) => t.id === a.tab);
  const tabName = fromTab?.named ? fromTab.name : null;
  const paneName = a.pane_name;
  const f = focused();
  const back = f && f.space !== a.space ? { space: f.space, tab: f.tab } : null;

  run("terminal.park", { terminal: a.address });
  await until(() => !panes().some((p) => p.terminal === a.address));
  run("space.select", { id: target.id });
  await until(() => spaces().find((s) => s.id === target.id)?.active, 2000);
  run("terminal.keep", { terminal: a.address, place: "tab" });
  const pane = await until(() => {
    const p = panes().find((x) => x.terminal === a.address);
    return p && spaces().find((s) => s.id === target.id)?.tabs.some((t) => t.id === p.tab) ? p : null;
  });
  if (!pane) {
    notify({ title: `Couldn't finish moving ${name}`, body: `It is still running: hc attach ${a.address}`, level: "error" });
    return;
  }
  // terminal.keep names the new tab after the program ("Claude Code"). Give it the old tab's
  // name, or none ("" = Herdr's automatic name), so the session still shows its own title.
  run("tab.rename", { id: pane.tab, name: tabName ?? "" });
  if (paneName) run("pane.rename", { pane: pane.pane, name: paneName });
  if (back && back.space !== target.id && spaces().some((s) => s.id === back.space)) {
    run("space.select", { id: back.space });
    if (back.tab) run("tab.select", { id: back.tab });
  }
  notify({ title: `Moved to ${target.name}`, body: name, level: "success", action: { name: "space.select", args: { id: target.id } } });
}

/** The "Move to…" popup: every agent (space) the session can join, with its colour tab. */
export class MoveMenu {
  render() {
    const p = props() ?? {};
    const a = sessions().find((x) => x.address === p.terminal);
    const close = () => closeOverlay(p.overlay);
    if (!a) return div().p(14).text_color(L.dim).child("That session has ended.");
    const counts = new Map();
    for (const x of sessions()) counts.set(x.space, (counts.get(x.space) ?? 0) + 1);
    const list = targetsFor(a);
    return v_flex().w_full().bg(L.panelSolid).text_color(L.cocoa)
      .child(h_flex().h(42).px(14).gap(8).items_center().border_b(1).border_color(L.line)
        .child(svg(ICON("move")).size(13).text_color(L.pink))
        .child(div().flex_1().min_w(0).truncate().text_size(12.5).child(`Move “${nameOf(a)}” to…`)))
      .child(v_flex().id("move-list").h(Math.min(360, Math.max(1, list.length) * 34 + 12)).p(6).gap(2).overflow_y_scrollbar()
        .when(!list.length, (el) => el.child(div().p(8).text_size(12).text_color(L.dim).child("No other space on this machine.")))
        .children(list.map((s) => {
          const c = spaceColor(s.id);
          const n = counts.get(s.id) ?? 0;
          return h_flex().id(`move-to-${s.id}`).h(32).px(8).gap(9).items_center().rounded(8).cursor_pointer()
            .hover((st) => st.bg(alpha(c, "2e")))
            .on_click(() => { close(); requestMove(a.address, s.id); })
            .child(div().w(12).h(16).flex_none().rounded(3).bg(c))
            .child(div().flex_1().min_w(0).truncate().text_size(12.5).child(s.name))
            .child(div().flex_none().text_size(10.5).text_color(L.dim).child(n ? `${n} session${n === 1 ? "" : "s"}` : ""));
        })));
  }
}

export function openMoveMenu(openOverlay, a) {
  const n = targetsFor(a).length;
  openOverlay({ mod: "chestnut", kind: "popup", props: { part: "move", terminal: a.address }, width: 280, height: 42 + Math.min(360, Math.max(1, n) * 34 + 12) });
}
