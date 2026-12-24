// The Board: a dashboard of every agent.
//   tiles      Finished today (with an hourly bar chart), Needs you, Working, Ready, Agents
//   next move  the agent that has waited longest for you, its question, Answer / Go to agent
//   chips      filter by space
//   columns    one per agent (a space), in the sidebar's order; its sessions are cards in it, most
//              urgent first.
//              Each card opens with a banner: Needs you, Working, Ready or Idle, and for how long
// Cards show what the session is doing, its question if it has one (with Yes and No when that
// answers it), its subagents, and its branch and uncommitted changes (git diff --shortstat in its folder).

import { div, svg, image } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { agents, panes, spaces, theme, run, exec, shared, setShared, checking, window, setAgentOrder } from "herdr";
import {
  L, ICON, KIND, alpha, colorOf, nameOf, clean, ago, agentTile, button, badge, statusMark, startOfToday,
  goTo, openCell, waiting, asks, replyAsk, askDismissed, dismissAsk, dismissNotesFor, notes, panelShown, spaceColor, STATUS,
} from "./kit.js";
import { yesNoButtons } from "./answer.js";
import { subsOf, subsLabel, openSubs } from "./subs.js";

// Most urgent first. A finished session you dismissed counts as idle.
const RANK = { blocked: 0, done: 1, working: 2, idle: 3 };
const statusOf = (a) => (a.status === "done" && askDismissed(a.address) ? "idle" : a.status);

const short = (cwd, home) => (cwd ?? "").replace(/^\/Users\/[^/]+/, "~");

export default class Board {
  init(_props, cx) {
    this.git = {};   // cwd -> { add, del, files }
    if (checking()) return;
    this.refreshGit(cx);
    cx.timer.every(15000, (cx) => { if (!window() || window().visible) this.refreshGit(cx); });
  }

  refreshGit(cx) {
    cx.spawn(async (cx) => {
      const byPane = new Map(panes().map((p) => [p.pane, p]));
      const dirs = [...new Set(agents().map((a) => byPane.get(a.pane)?.cwd).filter(Boolean))];
      let changed = false;
      for (const cwd of dirs) {
        try {
          const r = await exec("git", ["diff", "HEAD", "--shortstat"], { cwd, timeout: 5000 });
          const s = r.code === 0 ? r.stdout : "";
          const files = Number(/(\d+) files? changed/.exec(s)?.[1] ?? 0);
          const add = Number(/(\d+) insertions?/.exec(s)?.[1] ?? 0);
          const del = Number(/(\d+) deletions?/.exec(s)?.[1] ?? 0);
          const next = r.code === 0 ? { files, add, del } : null;
          if (JSON.stringify(next) !== JSON.stringify(this.git[cwd])) { this.git[cwd] = next; changed = true; }
        } catch { /* not a repo, or git is slow */ }
      }
      if (changed) cx.notify();
    });
  }

  tile(id, label, value, color, extra, opts = {}) {
    return v_flex().id(`tile-${id}`).flex_1().min_w(0).h(92).p(14).gap(4).rounded(14)
      .bg(opts.bg ?? L.card).border_1().border_color(opts.rim ?? L.rim)
      .when(Boolean(opts.onClick), (el) => el.cursor_pointer().hover((s) => s.bg(L.raised)).on_click(opts.onClick))
      .child(div().text_size(10.5).font_semibold().text_color(L.dim).child(label.toUpperCase()))
      .child(h_flex().items_end().gap(10).flex_1()
        .child(div().text_size(28).font_semibold().text_color(color).child(String(value)))
        .child(div().flex_1())
        .when(Boolean(extra), (el) => el.child(extra)));
  }

  // Finished agents per hour, for the last 8 hours.
  bars(t) {
    const history = shared("chestnut.history") ?? [];
    const now = Date.now();
    const counts = Array.from({ length: 8 }, (_, i) => {
      const from = now - (8 - i) * 3600000;
      return history.filter((h) => h.at >= from && h.at < from + 3600000).length;
    });
    const max = Math.max(1, ...counts);
    return h_flex().items_end().gap(3).h(30)
      .children(counts.map((n, i) => div().w(9).h(Math.max(3, Math.round((n / max) * 30))).rounded(2)
        .bg(i === 7 ? t.done : alpha(t.done, n ? "99" : "33"))));
  }

  nextMove(t, list) {
    const a = list[0];
    if (!a) {
      return h_flex().h(54).px(16).gap(10).items_center().rounded(14).bg(alpha(L.pink, "14")).border_1().border_color(L.rim)
        .child(div().text_size(10.5).font_semibold().text_color(L.brownSoft).child("NEXT MOVE"))
        .child(image(ICON("chestnut-color")).size(17))
        .child(div().text_size(13).text_color(L.cocoa).child("Nothing needs you. Enjoy a roasted chestnut."));
    }
    const ask = asks()[a.address];
    const q = ask?.question ? `“${ask.question}”` : "is waiting for you";
    const kind = KIND[ask?.kind ?? "waiting"] ?? KIND.waiting;
    return h_flex().id("next-move").min_h(62).px(16).py(10).gap(14).items_center().rounded(14)
      .bg(alpha(L.pink, "1f")).border_1().border_color(alpha(L.pink, "80"))
      .child(div().flex_none().text_size(10.5).font_semibold().text_color(L.rose).child("NEXT MOVE"))
      .child(v_flex().flex_1().min_w(0).gap(3)
        .child(div().truncate().text_size(14).text_color(L.cocoa)
          .child(`${nameOf(a)} asks: ${q}`))
        .child(h_flex().gap(8).items_center().text_size(11).text_color(L.muted)
          .child(div().px(5).h(16).flex().items_center().rounded(4).bg(kind.bg).text_color(kind.fg).text_size(9.5).font_semibold().child(kind.label))
          .child(`${a.space_name} · waiting ${ago(ask?.since) || "now"}`)
          .when(list.length > 1, (el) => el.child(`· ${list.length - 1} more after this`))))
      // An approval is answered in the Asks panel, which shows what it's about.
      .child((ask?.reply ? yesNoButtons("next", a, ask) : null) ?? button("next-answer", "Answer", "primary", () => this.answer(a), { icon: "send" }))
      .child(button("next-go", "Go to agent", "soft", () => goTo(a), { icon: "terminal" }));
  }

  answer(a) {
    setShared("chestnut.asksFocus", a.address);
    if (!panelShown("asks")) run("layout.show", { id: "asks" });
  }

  chips(t, all, filter) {
    const chip = (id, label, n, c, on) => h_flex().id(`chip-${id}`).h(26).px(10).gap(6).items_center().rounded(8).flex_none()
      .bg(on ? L.raised : L.card).border_1().border_color(on ? L.brownSoft : L.line)
      .text_size(12).text_color(on ? L.cocoa : L.muted).cursor_pointer().hover((s) => s.bg(L.raised))
      .on_click(() => setShared("chestnut.filter", id === "all" ? null : id))
      .when(Boolean(c), (el) => el.child(div().size(7).rounded_full().bg(c)))
      .child(label)
      .child(div().text_size(11).text_color(L.dim).child(String(n)));
    const bySpace = new Map();
    for (const a of all) bySpace.set(a.space, [...(bySpace.get(a.space) ?? []), a]);
    const urgent = (list) => list.some((a) => a.status === "blocked") ? t.blocked : list.some((a) => a.status === "working") ? t.working : list.some((a) => a.status === "done") ? t.done : t.idle;
    return h_flex().gap(6).items_center().flex_wrap()
      .child(chip("all", "all", all.length, null, !filter))
      .children([...bySpace.entries()].map(([id, list]) => chip(id, list[0].space_name, list.length, urgent(list), filter === id)));
  }

  // The strip on top of a session's card: its status, and for how long.
  banner(t, a, status, asking, since) {
    const color = t[status] ?? t.idle;
    const label = asking && status !== "blocked" ? "Asks you" : STATUS[status]?.label ?? status;
    return h_flex().w_full().h(26).px(10).gap(7).items_center().bg(alpha(color, status === "idle" ? "1a" : "33"))
      .child(statusMark(status, t, 11))
      .child(div().text_size(11).font_semibold().text_color(status === "idle" ? L.muted : L.cocoa).child(label))
      .child(div().flex_1())
      .child(div().flex_none().text_size(10.5).text_color(L.muted).child(since ? ago(since) : ""));
  }

  card(t, a, tabs, byPane) {
    const tab = tabs.get(a.tab);
    const pane = byPane.get(a.pane);
    const git = pane?.cwd ? this.git[pane.cwd] : null;
    const ask = asks()[a.address];
    const asking = (a.status === "blocked" || Boolean(replyAsk(a))) && !askDismissed(a.address);
    const status = statusOf(a);
    const title = clean(a.title);
    const unread = notes().filter((n) => n.address === a.address).length;
    const subs = subsOf(a.address);
    const yn = asking ? yesNoButtons(`c-yn-${a.address}`, a, ask, { h: 26, size: 11.5 }) : null;
    // What an approval is about (the command, the file): read it before you say yes.
    const about = asking && !ask?.reply && Array.isArray(ask?.context) ? ask.context.slice(-5) : [];
    return v_flex().id(`card-${a.address}`).w_full().flex_none().rounded(12).overflow_hidden()
      .bg(L.card).border_1().border_color(asking ? alpha(t.blocked, "80") : L.rim)
      .cursor_pointer().hover((s) => s.bg(L.raised))
      .on_click(() => goTo(a))
      .child(this.banner(t, a, status, asking, a.status === "working" ? tab?.working_since : tab?.changed_at))
      .child(v_flex().w_full().p(11).gap(7)
        .child(h_flex().gap(7).items_center()
          .child(agentTile(a, 18))
          .child(v_flex().flex_1().min_w(0)
            .child(div().w_full().truncate().text_size(13).font_semibold().text_color(L.cocoa).child(nameOf(a)))
            .when(Boolean(title) && title !== nameOf(a), (el) => el.child(div().w_full().truncate().text_size(11.5).text_color(L.muted).child(title))))
          .when(unread > 0, (el) => el.child(badge(unread))))
        .when(asking, (el) => el.child(v_flex().p(8).gap(3).rounded(8).bg(alpha(L.pink, "1a")).border_1().border_color(alpha(L.pink, "33"))
          .child(div().text_size(12).text_color(L.cocoa).child(ask?.question || "Open it to see what it needs."))
          .children(about.map((l) => div().truncate().font_family("JetBrains Mono").text_size(10.5).text_color(L.muted).child(l)))))
        .when(subs.length > 0, (el) => el.child(h_flex().id(`c-subs-${a.address}`).h(24).px(8).gap(6).items_center().rounded(7)
          .bg(alpha(t.working, "1f")).text_size(11.5).text_color(L.cocoa).hover((s) => s.opacity(0.85)).tooltip("See what they're doing")
          .on_click((_e, cx) => { cx.stop_propagation(); openSubs(a.address); })
          .child(svg(ICON("layers")).size(12).text_color(L.brownSoft)).child(subsLabel(subs))))
        .child(h_flex().gap(8).items_center().text_size(11).text_color(L.dim)
          .when(Boolean(pane?.branch), (el) => el.child(h_flex().gap(4).items_center().min_w(0).child(svg(ICON("git")).size(11)).child(div().truncate().max_w(140).child(pane.branch))))
          .when(Boolean(git && git.files), (el) => el
            .child(div().text_color(t.done).child(`+${git.add}`))
            .child(div().text_color(t.blocked).child(`−${git.del}`))
            .child(`${git.files} file${git.files === 1 ? "" : "s"}`))
          .when(!pane?.branch && Boolean(pane?.cwd), (el) => el.child(div().truncate().child(short(pane.cwd)))))
        .child(h_flex().gap(6).items_center().flex_wrap()
          .when(Boolean(yn), (el) => el.child(yn))
          .when(asking, (el) => el.child(button(`c-ans-${a.address}`, yn ? "Reply" : "Answer", yn ? "soft" : "primary", () => this.answer(a), { h: 26, size: 11.5 })))
          .child(button(`c-go-${a.address}`, "Open", "soft", () => goTo(a), { h: 26, size: 11.5, tip: "Go to its terminal" }))
          .child(button(`c-cell-${a.address}`, "Cell", "ghost", () => openCell(a), { h: 26, size: 11.5, icon: "grid", tip: "Open it in the Cells view" }))
          .when(status === "done", (el) => el.child(button(`c-dis-${a.address}`, "Dismiss", "ghost", () => { dismissAsk(a.address); dismissNotesFor(a.address); }, { h: 26, size: 11.5, icon: "x" })))));
  }

  // One agent: its name and colour, how its sessions are doing, and a card for each.
  agent(t, space, list, tabs, byPane) {
    const c = spaceColor(space);
    const count = (s) => list.filter((a) => statusOf(a) === s).length;
    return v_flex().flex_1().min_w(290).max_w(560).min_h(0).h_full().rounded(14).bg(L.card).border_1().border_color(alpha(c, "59")).overflow_hidden()
      .child(h_flex().h(40).flex_none().px(12).gap(8).items_center().bg(alpha(c, "24")).border_b(1).border_color(alpha(c, "59"))
        .child(div().w(12).h(16).flex_none().rounded(4).bg(c))
        .child(div().min_w(0).truncate().text_size(14).font_semibold().text_color(L.cocoa).child(list[0].space_name))
        .child(div().flex_none().text_size(11).text_color(L.dim).child(`${list.length} session${list.length === 1 ? "" : "s"}`))
        .child(div().flex_1())
        .children(["blocked", "done", "working"].filter(count).map((s) => h_flex().flex_none().gap(4).items_center().text_size(11).text_color(L.muted)
          .child(statusMark(s, t, 10)).child(String(count(s))))))
      .child(v_flex().id(`agent-col-${space}`).flex_1().min_h(0).p(10).gap(9).overflow_y_scrollbar()
        .children(list.map((a) => this.card(t, a, tabs, byPane))));
  }

  render() {
    const t = theme();
    const all = agents();
    const filter = shared("chestnut.filter");
    const list = filter && all.some((a) => a.space === filter) ? all.filter((a) => a.space === filter) : all;
    const tabs = new Map(spaces().flatMap((s) => s.tabs.map((tb) => [tb.id, tb])));
    const byPane = new Map(panes().map((p) => [p.pane, p]));
    const by = (s) => list.filter((a) => statusOf(a) === s);
    const cols = { blocked: by("blocked"), working: by("working"), done: by("done") };
    // An agent is a space (website, api...); each of its terminals is a session.
    const groups = new Map();
    for (const a of list) groups.set(a.space, [...(groups.get(a.space) ?? []), a]);
    for (const g of groups.values()) g.sort((x, y) => RANK[statusOf(x)] - RANK[statusOf(y)]);
    setAgentOrder([...groups.values()].flat().map((a) => a.address));
    const today = (shared("chestnut.history") ?? []).filter((h) => h.at >= startOfToday()).length;
    const agentCount = new Set(all.map((a) => a.space)).size;
    return v_flex().size_full().p(16).gap(14).text_color(L.cocoa)
      .child(h_flex().gap(12)
        .child(this.tile("today", "Finished today", today, t.done, this.bars(t), { bg: alpha(t.done, "1f"), rim: alpha(t.done, "66") }))
        .child(this.tile("needs", "Needs you", cols.blocked.length, t.blocked, null, { onClick: () => cols.blocked[0] && this.answer(cols.blocked[0]) }))
        .child(this.tile("working", "Working", cols.working.length, t.working))
        .child(this.tile("ready", "Ready", cols.done.length, L.brownSoft))
        .child(this.tile("agents", "Agents", agentCount, L.cocoa, div().text_size(11).text_color(L.dim).child(`${all.length} session${all.length === 1 ? "" : "s"}`))))
      .child(this.nextMove(t, waiting().filter((a) => list.some((x) => x.address === a.address))))
      .child(h_flex().gap(10).items_center()
        .child(div().flex_1().min_w(0).child(this.chips(t, all, filter)))
        .child(div().flex_none().text_size(11).text_color(L.dim).child("click a card to open it · Cell opens it beside the others")))
      .child(div().id("board-agents").flex().flex_row().flex_1().min_h(0).gap(12).overflow_x_scroll()
        .when(!groups.size, (el) => el.child(div().flex_1().pt(30).text_center().text_size(12.5).text_color(L.dim).child("No agents running. Start one and it gets a column here.")))
        .children([...groups.entries()].map(([space, sessions]) => this.agent(t, space, sessions, tabs, byPane))));
  }
}
