// The Asks panel: one card per agent that is waiting on you. The top bar finds the asks
// (scan.js); this panel shows them and sends your answer.
//   A dialog (permission prompt, question with options): pick an option and press Answer.
//   A follow-up (the agent finished and ended its answer with a question): pick an option or type
//   a reply. Yes-or-no questions of either kind get Yes and No buttons.
// answer.js sends the answers, and checks a prompt is unchanged before it presses anything.
// Open terminal goes to the agent; Dismiss hides the card until the agent asks something new.

import { div, svg, image } from "gpui-kit";
import { v_flex, h_flex, InputState, Input } from "gpui-base";
import { theme, run, shared } from "herdr";
import {
  L, ICON, KIND, alpha, colorOf, nameOf, ago, agentTile, button, iconButton, waiting,
  dismissAsk, answeredToday, goTo, asks,
} from "./kit.js";
import { reply, pickOption, yesNo, yesNoButtons, isSent, isBusy } from "./answer.js";

export default class Asks {
  init() {
    this.pick = {};      // address -> option number the person picked
    this.replyTo = null; // follow-up the reply box is open on
    this.typed = "";
    this.input = InputState.new({ placeholder: "Type your reply · Enter sends" });
    this.input.on("change", (_e, cx) => { this.typed = this.input.value(); cx.notify(); });
    this.input.on("submit", (_e, cx) => this.sendReply(cx));
  }

  close() { this.input?.release(); }

  openReply(a, cx) {
    this.replyTo = a.address;
    this.input.set_value("");
    this.typed = "";
    this.input.focus();
    cx.notify();
  }

  sendReply(cx) {
    const a = waiting().find((x) => x.address === this.replyTo);
    const text = this.typed.trim();
    if (!a || !text) return;
    reply(a, text, cx);
    this.input.set_value("");
    this.typed = "";
    this.replyTo = null;
    cx.notify();
  }

  option(t, a, o, picked, c) {
    const on = picked === o.n;
    return h_flex().id(`opt-${a.address}-${o.n}`).w_full().min_h(30).px(8).py(4).gap(10).items_center().rounded(9)
      .bg(on ? L.raised : L.card).border_1().border_color(on ? c : L.line)
      .when(on, (el) => el.border_2())
      .cursor_pointer().hover((s) => s.bg(L.raised))
      .on_click((_e, cx) => { this.pick[a.address] = o.n; cx.notify(); })
      .child(div().size(22).flex_none().flex().items_center().justify_center().rounded(6)
        .bg(on ? alpha(c, "40") : alpha(L.beige, "cc")).text_size(11.5).font_semibold().text_color(L.cocoa).child(String(o.n)))
      .child(v_flex().flex_1().min_w(0)
        .child(h_flex().gap(6).items_center()
          .child(div().truncate().text_size(12.5).text_color(L.cocoa).child(o.label))
          .when(o.recommended, (el) => el.child(div().flex_none().text_size(10.5).text_color(L.brownSoft).child("Recommended"))))
        .when(Boolean(o.detail) && on, (el) => el.child(div().text_size(11).text_color(L.dim).child(o.detail))));
  }

  card(t, a) {
    const ask = asks()[a.address];
    const c = colorOf(a.address);
    const kind = KIND[ask?.kind ?? "waiting"] ?? KIND.waiting;
    const options = ask?.options ?? [];
    const follow = Boolean(ask?.reply);
    // An approval is never pre-picked: you choose the option yourself.
    const approval = ask?.kind === "approval";
    const picked = this.pick[a.address] ?? (approval ? 0 : ask?.selected ?? 0);
    const sent = isSent(a, ask);
    const yn = yesNo(ask);
    const about = !follow && Array.isArray(ask?.context) ? ask.context : [];
    const busy = isBusy(a);
    const replying = follow && this.replyTo === a.address;
    return v_flex().id(`ask-${a.address}`).w_full().p(12).gap(9).rounded(12)
      .bg(L.card).border_1().border_color(L.rim).border_l(3).border_color(c)
      .child(h_flex().gap(8).items_center()
        .child(agentTile(a, 22))
        .child(div().flex_1().min_w(0).truncate().font_semibold().text_size(13).text_color(L.cocoa).child(nameOf(a)))
        .child(div().flex_none().text_size(11).text_color(L.dim).child(ago(ask?.since) || "now")))
      .when(follow && Boolean(ask.context), (el) => el.child(div().text_size(11.5).text_color(L.dim).child(ask.context)))
      .child(h_flex().gap(8).items_start()
        .child(div().flex_none().mt(1).px(6).h(18).flex().items_center().rounded(5).bg(kind.bg)
          .text_size(10).font_semibold().text_color(kind.fg).child(kind.label))
        .child(div().flex_1().min_w(0).text_size(13).text_color(L.cocoa)
          .child(ask?.question || "Waiting for you: open the terminal to see what it needs.")))
      // What the prompt is about (the command, the file): read it before you approve.
      .when(about.length > 0, (el) => el.child(v_flex().px(8).py(6).gap(1).rounded(8).bg(L.raised).border_1().border_color(L.line)
        .font_family("JetBrains Mono").text_size(11).text_color(L.muted)
        .children(about.map((l) => div().truncate().child(l)))))
      .when(options.length > 0 && !yn?.only, (el) => el.child(v_flex().gap(5).children(options.map((o) => this.option(t, a, o, picked, c)))))
      .when(sent, (el) => el.child(h_flex().gap(6).items_center().text_size(11.5).text_color(t.done)
        .child(svg(ICON("check")).size(12)).child("Sent: waiting for the agent to pick it up")))
      .when(replying, (el) => el.child(h_flex().gap(6).items_center()
        .child(Input.new(this.input).flex_1().h(32).px(10).items_center().rounded(9).border_1().border_color(c)
          .bg(L.raised).text_size(12.5).text_color(L.cocoa))
        .child(button(`reply-send-${a.address}`, "Send", "primary", (_e, cx) => this.sendReply(cx),
          { icon: "send", tip: this.typed.trim() ? "Sends it as your next message" : "Type a reply first" }))))
      .when(Boolean(yn) && !sent && !replying, (el) => el.child(yesNoButtons(`yn-${a.address}`, a, ask, { grow: true })))
      .child(h_flex().gap(6).items_center()
        .when(options.length > 0 && !yn?.only && (picked > 0 || !approval), (el) => el.child(button(`answer-${a.address}`, busy ? "Checking…" : "Answer", "primary",
          (_e, cx) => pickOption(a, picked || options[0].n, cx),
          { icon: "send", grow: true, tip: `Checks the prompt is unchanged, then sends option ${picked || options[0].n}` })))
        .when(options.length > 0 && !yn && !picked && approval, (el) => el.child(div().flex_1().h(28).px(10).flex().items_center().justify_center()
          .rounded(8).border_1().border_color(L.line).text_size(12).text_color(L.dim).child("Pick an option to answer")))
        .when(follow && !replying, (el) => el.child(button(`reply-${a.address}`, "Reply", options.length || yn ? "soft" : "primary",
          (_e, cx) => this.openReply(a, cx), { icon: "message", grow: true, tip: "Type an answer here; it's sent as your next message" })))
        .child(button(`open-${a.address}`, "Open", "soft", () => goTo(a), { icon: "terminal", grow: true, tip: "Go to the agent's terminal" }))
        .child(iconButton(`dismiss-${a.address}`, "x", () => dismissAsk(a.address), { size: 28, icon: 13, tip: "Dismiss until it asks something new" })));
  }

  render() {
    const t = theme();
    // "Answer" on the Board puts that agent's card first.
    const focus = shared("chestnut.asksFocus");
    const list = waiting().sort((x, y) => (y.address === focus) - (x.address === focus));
    const answered = answeredToday();
    return v_flex().size_full().text_color(L.cocoa)
      .child(h_flex().h(46).px(14).gap(8).items_center().flex_none()
        .child(v_flex()
          .child(div().text_size(15).font_semibold().child("Asks"))
          .child(div().text_size(11).text_color(L.dim).child(`${list.length} waiting · ${answered} answered today`)))
        .child(div().flex_1())
        .child(iconButton("asks-close", "x", () => run("layout.hide", { id: "asks" }), { tip: "Hide (Asks button brings it back)" })))
      .child(div().h(1).flex_none().bg(L.line))
      .when(!list.length, (el) => el.child(v_flex().flex_1().items_center().justify_center().gap(8).px(24)
        .child(image(ICON("chestnut-color")).size(34))
        .child(div().text_size(13).font_semibold().child("Nothing needs you"))
        .child(div().text_size(11.5).text_color(L.dim).child("Questions, permission prompts, and answers that end with a question show up here."))))
      .when(list.length > 0, (el) => el.child(v_flex().id("asks-list").flex_1().min_h(0).p(10).gap(10).overflow_y_scrollbar()
        .children(list.map((a) => this.card(t, a)))));
  }
}
