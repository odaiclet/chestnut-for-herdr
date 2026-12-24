// Subagents: what the helpers an agent started are doing, and a way to ask them for changes.
//   scanSubs   run by the top bar; writes shared("chestnut.subs"): terminal -> its subagents
//   placeWorkSubs  also run by the top bar: shows the banner under the Work view's session tabs
//   Subs       the banner (props.terminal under a cell's header, props.work in Work), and the
//              pop-up it opens (props.modal): a tab per subagent, with its task, every step (text,
//              commands, results) and its report; session tabs too when several have subagents
// Two kinds: Claude Code's own subagents, which live inside the session and leave a transcript
// (helper.cjs reads it), and terminals an agent started with "hc run" (Herdr knows their parent).
// Only the agent that started a Claude Code subagent can talk to it, so a change request goes to
// that agent, which passes it on. An hc helper gets the message directly.

import { div, svg } from "gpui-kit";
import { v_flex, h_flex, InputState, Input, ScrollHandle } from "gpui-base";
import { agents, terminals, hc, run, props, theme, window, shared, setShared, notify, checking, panes, spaces, layout, openOverlay, closeOverlay } from "herdr";
import { L, ICON, alpha, button, iconButton, statusMark, colorOf, nameOf, ago, view, findNode } from "./kit.js";
import { helper } from "./helper.js";

const KEEP = 20 * 60000; // a finished subagent stays in the banner this long, unless you dismiss it

let scanning = false, scannedAt = 0, pidsAt = 0;
const pids = new Map(); // terminal -> its shell's process id

export async function scanSubs() {
  const list = agents().filter((a) => a.app === "claude-code" && !a.address.includes("/"));
  const old = shared("chestnut.subs") ?? {};
  const hot = list.some((a) => a.status === "working") || Object.values(old).some((x) => x.some((s) => s.state === "working"));
  if (scanning || (!hot && Date.now() - scannedAt < 20000)) return;
  scanning = true;
  try {
    if (Date.now() - pidsAt > 60000) { pids.clear(); pidsAt = Date.now(); }
    await Promise.all(list.filter((a) => !pids.has(a.address)).map(async (a) => {
      const r = await hc(["get", a.address, "--json"]).catch(() => null);
      try { pids.set(a.address, JSON.parse(r.stdout).pid); } catch { /* it just closed */ }
    }));
    const pairs = list.filter((a) => pids.get(a.address)).map((a) => `${a.address}=${pids.get(a.address)}`);
    const found = pairs.length ? await helper(["subs", ...pairs], 20000) : {};
    const next = {};
    for (const [k, v] of Object.entries(found)) if (v.length) next[k] = v.map(({ last, ...s }) => ({ ...s, end: s.state === "working" ? null : last }));
    if (JSON.stringify(next) !== JSON.stringify(old)) setShared("chestnut.subs", next);
  } catch (e) {
    console.log(`chestnut: couldn't look for subagents: ${e}`);
  } finally { scanning = false; scannedAt = Date.now(); }
}

const goneIds = () => new Set(shared("chestnut.subsGone") ?? []);
const STATE = { working: "working", blocked: "blocked", idle: "done", done: "done" };

/** The subagents to show for a terminal: running first, then finished ones you haven't dismissed. */
export function subsOf(address) {
  const gone = goneIds(), now = Date.now();
  const own = (shared("chestnut.subs") ?? {})[address] ?? [];
  const helpers = terminals().filter((x) => x.parent === address && x.state === "live" && (x.report || x.name))
    .map((x) => ({ id: x.address, hc: true, name: x.name || x.title || x.address, type: x.program?.name ?? "", state: STATE[x.status] ?? "working", since: x.created_ms ?? null, end: null }));
  return [...own, ...helpers].filter((s) => s.state === "working" || s.state === "blocked" || (!gone.has(s.id) && (!s.end || now - s.end < KEEP)));
}
/** Opens the pop-up on this session's subagents (or on one of them). */
export function openSubs(address, pick = null) {
  if (shared("chestnut.subsModal")) closeOverlay(shared("chestnut.subsModal"));
  setShared("chestnut.subsModal", openOverlay({ mod: "chestnut", kind: "dialog", width: 0.7, height: 0.82, props: { part: "subs", modal: true, terminal: address, pick } }));
}
/** "2 subagents working", "1 subagent finished". */
export function subsLabel(list) {
  const on = list.filter((s) => s.state === "working" || s.state === "blocked").length;
  const n = on || list.length;
  return `${n} subagent${n === 1 ? "" : "s"} ${on ? "working" : "finished"}`;
}

// The Work view has a strip above its terminal (layout: work-subs-bar). It shows when the session in
// the active tab has subagents, else it hides.
export function placeWorkSubs() {
  if (view() !== "work") return;
  const tab = spaces().find((s) => s.active)?.tabs.find((x) => x.active)?.id;
  const here = panes().filter((p) => p.tab === tab && p.terminal && subsOf(p.terminal).length);
  const was = shared("chestnut.workSubs") ?? null;
  // A split tab: the pane you're in, else the one already shown.
  const at = (here.find((p) => p.focused) ?? here.find((p) => p.terminal === was) ?? here[0])?.terminal ?? null;
  if (at !== was) setShared("chestnut.workSubs", at);
  const node = findNode(layout(), "work-subs-bar");
  if (node && Boolean(node.hidden) === Boolean(at)) run(at ? "layout.show" : "layout.hide", { id: "work-subs-bar" });
}

const lines = (text, max) => { const all = text.split("\n"); return all.length > max ? [...all.slice(0, max), `… ${all.length - max} more lines`] : all; };

export default class Subs {
  init(p, cx) {
    this.modal = Boolean(p?.modal);
    this.address = p?.terminal ?? null;
    this.pick = p?.pick ?? null; // the subagent shown (null: the first)
    this.feed = null;      // { id, size, steps, tools }
    this.wide = new Set(); // steps shown in full
    this.asking = false;   // the change request box is open
    if (!this.modal) return; // the banner keeps no state
    this.scroll = ScrollHandle.new();
    this.input = InputState.new({ placeholder: "What should it do differently? · Enter sends" });
    this.input.on("submit", (_e, cx) => this.send(cx));
    if (checking()) return;
    this.load(cx);
    cx.timer.every(2000, (cx) => { if (window()?.visible !== false) this.load(cx); });
  }

  // Another subagent, or another session's.
  show(address, pick, cx) {
    this.address = address; this.pick = pick;
    this.feed = null; this.error = null; this.note = null; this.asking = false;
    this.input.set_value("");
    this.load(cx);
    cx.notify();
  }

  close() { this.input?.release(); this.scroll?.release(); }

  // In the order they started, so the tabs stay put while the subagents work.
  list() { return subsOf(this.address).sort((a, b) => (a.since ?? 0) - (b.since ?? 0)); }
  current() { const list = this.list(); return list.find((s) => s.id === this.pick) ?? list.find((s) => s.state === "working" || s.state === "blocked") ?? list.at(-1) ?? null; }

  load(cx) {
    const s = this.current();
    if (!s || this.loading) return;
    this.pick = s.id; // stay on it
    this.loading = true;
    cx.spawn(async (cx) => {
      try {
        const same = this.feed?.id === s.id;
        let next;
        if (s.hc) {
          const r = await hc(["read", s.id, "--lines", "80"]);
          if (same && this.feed.screen === r.stdout) return;
          next = { id: s.id, screen: r.stdout, steps: [] };
        } else {
          const r = await helper(["feed", s.file, String(same ? this.feed.size : -1)], 20000);
          if (r.same) return;
          next = { id: s.id, ...r };
        }
        if (this.current()?.id !== s.id) return;
        // Keep following the newest step, unless you scrolled up to read.
        const at = this.scroll, end = !same || at.offset().y + at.viewport_size().height >= at.content_size().height - 40;
        this.feed = next;
        this.error = null;
        if (end) {
          this.toEnd = true;
          // Again when the new steps have their real heights (a long list, just opened, takes longer).
          for (const ms of same ? [120] : [120, 400, 900]) cx.timer.after(ms, (cx) => { if (this.pick === s.id) { this.toEnd = true; cx.notify(); } });
        }
      } catch (e) { this.error = String(e?.message ?? e); }
      finally {
        this.loading = false;
        cx.notify();
        if (this.pick && this.pick !== s.id) this.load(cx); // you picked another tab meanwhile
      }
    });
  }

  send(cx) {
    const s = this.current(), text = this.input.value().trim(), a = agents().find((x) => x.address === this.address);
    if (!s || !text || this.sending) return;
    this.sending = true;
    cx.notify();
    const message = s.hc ? text
      : `Change request for your subagent "${s.name}" (agent id ${s.id}): ${text}\n\nPass this on to that subagent with SendMessage so it keeps its context. If it can't be reached any more, start a new one with this change.`;
    cx.spawn(async (cx) => {
      const r = await hc(["send", s.hc ? s.id : this.address, message]).catch((e) => ({ code: 1, stderr: String(e) }));
      this.sending = false;
      if (r.code === 0) {
        this.input.set_value("");
        this.asking = false;
        this.note = s.hc ? "Sent" : `Sent to ${nameOf(a)}, which passes it on`;
        cx.timer.after(6000, (cx) => { this.note = null; cx.notify(); });
      } else {
        notify({ title: "Change request not sent", body: a?.status === "blocked" ? `${nameOf(a)} is waiting on an answer from you first.` : "The terminal didn't take the message.", level: "warning", timeout: 6000 });
      }
      cx.notify();
    });
  }

  banner(t, list) {
    const on = list.filter((s) => s.state === "working" || s.state === "blocked");
    const c = colorOf(this.address), first = on[0] ?? list[0], work = Boolean(props()?.work);
    return h_flex().id("subs-banner").size_full().px(10).gap(8).items_center().cursor_pointer()
      .when(work, (el) => el.rounded(9)).when(!work, (el) => el.border_b(1).border_color(alpha(c, "59")))
      .bg(alpha(on.length ? t.working : t.done, "24")).hover((s) => s.opacity(0.85))
      .tooltip("Show what they're doing")
      .on_click(() => openSubs(this.address))
      .child(statusMark(on.some((s) => s.state === "blocked") ? "blocked" : on.length ? "working" : "done", t, 11))
      .child(div().flex_none().text_size(12).font_semibold().text_color(L.cocoa).child(subsLabel(list)))
      .child(div().flex_1().min_w(0).truncate().text_size(11.5).text_color(L.dim).child(first?.step ? `${first.name}: ${first.step.replace(/\s+/g, " ")}` : list.map((s) => s.name).join(" · ")))
      .child(svg(ICON("maximize")).size(11).flex_none().text_color(L.muted))
      .when(!on.length, (el) => el.child(iconButton("subs-dismiss", "x", () => setShared("chestnut.subsGone", [...goneIds(), ...list.map((s) => s.id)].slice(-200)),
        { size: 20, icon: 11, tip: "Dismiss" })));
  }

  shut() { setShared("chestnut.subsModal", null); closeOverlay(props().overlay); }

  // The title, then the sessions that have subagents (when there are several).
  head(t, list) {
    const all = agents().filter((a) => a.address === this.address || subsOf(a.address).length), here = all.find((a) => a.address === this.address);
    return v_flex().flex_none().w_full()
      .child(h_flex().h(46).pl(16).pr(10).gap(9).items_center()
        .child(svg(ICON("layers")).size(15).flex_none().text_color(L.brownSoft))
        .child(div().flex_none().text_size(14.5).font_semibold().text_color(L.cocoa).child(list.length ? subsLabel(list) : "Subagents"))
        .child(div().flex_1().min_w(0).truncate().text_size(12).text_color(L.dim).child(here ? `${here.space_name} · ${nameOf(here)}` : ""))
        .child(iconButton("subs-close", "x", () => this.shut(), { size: 28, tip: "Close (Esc)" })))
      .when(all.length > 1, (el) => el.child(h_flex().id("subs-sessions").px(14).pb(8).gap(6).flex_wrap()
        .children(all.map((a) => {
          const on = a.address === this.address, c = colorOf(a.address);
          return h_flex().id(`subs-of-${a.address}`).h(26).max_w(260).px(10).gap(7).items_center().rounded(8).cursor_pointer().text_size(12)
            .bg(on ? alpha(c, "33") : L.card).border_1().border_color(on ? c : L.line).text_color(on ? L.cocoa : L.muted).hover((s) => s.bg(alpha(c, "26")))
            .on_click((_e, cx) => this.show(a.address, null, cx))
            .child(div().min_w(0).truncate().child(nameOf(a))).child(div().flex_none().text_size(11).text_color(L.dim).child(String(subsOf(a.address).length)));
        }))));
  }

  tabs(t, list, now) {
    return h_flex().id("subs-tabs").w_full().flex_none().px(10).gap(2).items_end().flex_wrap().border_b(1).border_color(L.line)
      .children(list.map((s) => {
        const on = s.id === now?.id;
        return h_flex().id(`sub-${s.id}`).h(34).max_w(300).px(11).gap(7).items_center().rounded_t(8).cursor_pointer()
          .border_b(2).border_color(on ? L.pink : "#00000000").when(on, (el) => el.bg(L.raised)).hover((x) => x.bg(L.raised))
          .tooltip([s.name, s.type, s.model].filter(Boolean).join(" · "))
          .on_click((_e, cx) => { if (!on) this.show(this.address, s.id, cx); })
          .child(statusMark(s.state === "stopped" ? "idle" : s.state, t, 11))
          .child(div().min_w(0).truncate().text_size(12.5).text_color(on ? L.cocoa : L.muted).when(on, (el) => el.font_semibold()).child(s.name))
          .child(div().flex_none().text_size(10.5).text_color(L.dim).child(s.state === "stopped" ? "stopped" : ago(s.end ?? s.since)));
      }));
  }

  text(text, id, max, size = 12) {
    const full = this.wide.has(id), all = text.split("\n").length;
    const long = all > max || text.length > max * 140;
    const shown = full ? lines(text, 400) : lines(text.length > max * 140 ? text.slice(0, max * 140) + "…" : text, max);
    return v_flex().w_full().min_w(0).children(shown.map((l) => div().w_full().text_size(size).child(l || " ")))
      .when(long, (el) => el.child(div().id(`more-${id}`).text_size(11).text_color(L.brownSoft).cursor_pointer()
        .on_click((_e, cx) => { cx.stop_propagation(); if (full) this.wide.delete(id); else this.wide.add(id); cx.notify(); }).child(full ? "Show less" : "Show all")));
  }

  step(t, s, i) {
    const id = s.id ?? `${s.k}-${s.at}-${i}`;
    const box = (label, fg, bg) => v_flex().w_full().p(9).gap(4).rounded(8).bg(bg).border_1().border_color(L.line)
      .child(div().text_size(9.5).font_semibold().text_color(fg).child(label));
    if (s.k === "task") return box("TASK", L.brownSoft, L.raised).text_color(L.cocoa).child(this.text(s.text, id, 4));
    if (s.k === "ask") return box("MESSAGE", L.rose, L.raised).text_color(L.cocoa).child(this.text(s.text, id, 4));
    if (s.k === "report") return box("REPORT", t.done, alpha(t.done, "14")).text_color(L.cocoa).child(this.text(s.text, id, 14));
    if (s.k === "say") return div().w_full().px(2).text_color(L.muted).child(this.text(s.text, id, 8));
    const out = this.wide.has(`out-${id}`);
    return v_flex().w_full().min_w(0).gap(4)
      .child(h_flex().id(`step-${id}`).w_full().min_w(0).px(8).py(5).gap(8).items_start().rounded(7).bg(L.card).border_1().border_color(s.bad ? alpha(t.blocked, "80") : L.line)
        .cursor_pointer().hover((x) => x.bg(L.raised)).tooltip(out ? "Hide the result" : "Show the result")
        .on_click((_e, cx) => { const k = `out-${id}`; if (out) this.wide.delete(k); else this.wide.add(k); cx.notify(); })
        .child(div().flex_none().mt(1).child(s.done ? svg(ICON(s.bad ? "x" : "check")).size(11).text_color(s.bad ? t.blocked : t.done) : statusMark("working", t, 11)))
        .child(div().flex_none().text_size(11.5).font_semibold().text_color(L.brownSoft).child(s.tool))
        .child(v_flex().flex_1().min_w(0)
          .when(Boolean(s.note) && s.note !== s.text, (el) => el.child(div().text_size(11.5).text_color(L.cocoa).child(s.note)))
          .child(v_flex().w_full().font_family("JetBrains Mono").text_color(L.muted).children(lines(s.text, out ? 60 : 3).map((l) => div().w_full().truncate().text_size(11).child(l || " "))))))
      .when(out, (el) => el.child(v_flex().w_full().ml(12).px(8).py(6).rounded(7).bg(alpha(L.sand, "99")).font_family("JetBrains Mono").text_color(L.dim)
        .children(lines(s.out || (s.done ? "(no output)" : "Still running…"), 80).map((l) => div().w_full().text_size(11).child(l || " ")))));
  }

  render() {
    const t = theme();
    if (!this.modal) {
      if (props()?.work) this.address = shared("chestnut.workSubs") ?? null;
      const some = this.address ? subsOf(this.address) : [];
      return some.length ? this.banner(t, some) : div().size_full();
    }
    const list = this.list(), now = this.current(), feed = now && this.feed?.id === now.id ? this.feed : null;
    const card = v_flex().size_full().min_h(0).overflow_hidden().bg(L.panelSolid).text_color(L.cocoa).child(this.head(t, list));
    if (!now) return card.child(div().p(20).text_size(12.5).text_color(L.dim).child("No subagents here any more."));
    const steps = feed?.steps ?? [];
    const rows = feed?.screen != null
      ? [v_flex().w_full().font_family("JetBrains Mono").text_color(L.muted).children(feed.screen.trimEnd().split("\n").map((l) => div().w_full().truncate().text_size(11).child(l || " ")))]
      : steps.flatMap((s, i) => [this.step(t, s, i), ...(i === 0 && feed.more ? [div().text_size(11).text_color(L.dim).child(`${feed.more} earlier steps not shown`)] : [])]);
    if (this.toEnd && rows.length) { this.toEnd = false; this.scroll.scroll_to_item(rows.length - 1); }
    return card
      .child(this.tabs(t, list, now))
      .child(v_flex().id("subs-feed").flex_1().min_h(0).px(14).py(10).gap(7).overflow_y_scrollbar().track_scroll(this.scroll)
        .when(!rows.length, (el) => el.child(div().p(8).text_size(12).text_color(L.dim).child(this.error || "Loading what it did…")))
        .children(rows))
      .child(h_flex().flex_none().w_full().px(14).py(10).gap(8).items_center().border_t(1).border_color(L.line)
        .when(!this.asking, (el) => el
          .child(button("subs-ask", "Ask for changes", "primary", (_e, cx) => { this.asking = true; this.input.focus(); cx.notify(); }, { icon: "message", h: 26,
            tip: now.hc ? "Goes straight to this helper" : "Goes to the agent that started it, which passes it on" }))
          .when(Boolean(now.hc), (el) => el.child(button("subs-peek", "Open terminal", "soft", () => { this.shut(); run("terminal.peek", { terminal: now.id }); }, { icon: "terminal", h: 26 })))
          .child(div().flex_1().min_w(0).truncate().text_size(11).text_color(L.dim)
            .child(this.note ?? [feed?.tools != null ? `${feed.tools} step${feed.tools === 1 ? "" : "s"}` : "", now.type].filter(Boolean).join(" · "))))
        .when(this.asking, (el) => el
          .child(Input.new(this.input).flex_1().h(28).px(9).items_center().rounded(8).border_1().border_color(L.brownSoft).bg(L.raised).text_size(12).text_color(L.cocoa))
          .child(button("subs-send", this.sending ? "Sending…" : "Send", "primary", (_e, cx) => this.send(cx), { icon: "send", h: 26 }))
          .child(iconButton("subs-cancel", "x", (_e, cx) => { this.asking = false; cx.notify(); }, { size: 24, icon: 12, tip: "Cancel" }))));
  }
}
