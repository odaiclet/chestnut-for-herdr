// Answering an agent, wherever its question shows (the Asks panel, the Board).
//   a dialog (permission prompt, question with options): press the option's number key;
//   a follow-up (the agent finished and ended with a question): send a message.
// Approvals are never given blind: just before a key is pressed the terminal is read again, and
// it is only sent if the same prompt, with the same option under that number, is still waiting.

import { hc, agents, notify, shared, setShared } from "herdr";
import { h_flex } from "gpui-base";
import { asks, stamp, turnOf, nameOf, recordAnswer, button } from "./kit.js";
import { parseAsk, isYesNo } from "./parse.js";

const checking = new Set(); // addresses whose screen is being read before the key is pressed

const sentKey = (a, ask) => (ask?.reply ? `reply:${turnOf(a.address)}` : stamp(a.address));
/** Answered, and the agent hasn't picked it up yet. */
export const isSent = (a, ask) => (shared("chestnut.sent") ?? {})[a.address] === sentKey(a, ask);
export const isBusy = (a) => checking.has(a.address);

function markSent(a, ask) {
  const live = new Set(agents().map((x) => x.address));
  const kept = Object.fromEntries(Object.entries(shared("chestnut.sent") ?? {}).filter(([k]) => live.has(k)));
  setShared("chestnut.sent", { ...kept, [a.address]: sentKey(a, ask) });
  recordAnswer();
}

function failed(a, body) {
  notify({ title: `Not sent to ${nameOf(a)}`, body, level: "warning", timeout: 6000 });
}

/** Sends a message as the person's next turn (a follow-up's answer). */
export function reply(a, text, cx) {
  if (checking.has(a.address)) return;
  const ask = asks()[a.address];
  checking.add(a.address);
  cx.notify();
  cx.spawn(async (cx) => {
    try {
      // The question must still be the last thing it said: it may have started another turn.
      if (ask?.reply && ask.turn !== turnOf(a.address)) { failed(a, "It has moved on since it asked this. Open the terminal to see where it is."); return; }
      const r = await hc(["send", a.address, text]).catch((e) => ({ code: 1, stderr: String(e) }));
      if (r.code === 0) markSent(a, ask); else failed(a, "Its terminal didn't take the message. Open it and answer there.");
    } finally { checking.delete(a.address); cx.notify(); }
  });
}

/** Picks option n: a key for a dialog, a message for a follow-up. */
export function pickOption(a, n, cx) {
  const ask = asks()[a.address];
  if (ask?.reply) {
    const o = ask.options.find((x) => x.n === n);
    reply(a, o ? `Option ${n}: ${o.label}` : String(n), cx);
    return;
  }
  if (checking.has(a.address)) return;
  checking.add(a.address);
  cx.notify();
  cx.spawn(async (cx) => {
    try {
      if (!(await stillAsking(a, ask, n))) { failed(a, "Its prompt changed since this card was made. Open the terminal and answer it there."); return; }
      const r = await hc(["keys", a.address, String(n)]).catch(() => ({ code: 1 }));
      if (r.code === 0) markSent(a, ask); else failed(a, "Its terminal didn't take the key. Open it and answer there.");
    } finally { checking.delete(a.address); cx.notify(); }
  });
}

// The number key goes to whatever is on the agent's screen *now*. Send it only if that is still
// the prompt this card showed (same status stamp, same question, same option under that number),
// so text an agent printed can't turn "1" into a different answer than the one you read.
async function stillAsking(a, ask, n) {
  const o = ask?.options?.find((x) => x.n === n);
  const live = agents().find((x) => x.address === a.address);
  if (!o || live?.status !== "blocked" || stamp(a.address) !== ask.stamp) return false;
  const r = await hc(["read", a.address, "--lines", "0"]).catch(() => null);
  if (r?.code !== 0) return false;
  const now = parseAsk(r.stdout);
  return now.question === ask.question && now.options.length === ask.options.length
    && now.options.every((x, i) => x.n === ask.options[i].n && x.label === ask.options[i].label);
}

/** When the ask is a yes-or-no question: what Yes and No do. Else null. */
export function yesNo(ask) {
  if (!ask) return null;
  if (ask.options?.length) {
    const yes = ask.options.find((o) => /^yes\b/i.test(o.label)), no = ask.options.find((o) => /^no\b/i.test(o.label));
    return yes && no ? { yes: yes.n, no: no.n, only: ask.options.length === 2 } : null;
  }
  return ask.reply && isYesNo(ask.question) ? { yes: "Yes", no: "No", only: true } : null;
}

/** The Yes and No buttons, or null when the ask isn't a yes-or-no question. */
export function yesNoButtons(id, a, ask, opts = {}) {
  const yn = yesNo(ask);
  if (!yn || isSent(a, ask)) return null;
  const act = (v) => (_e, cx) => (typeof v === "number" ? pickOption(a, v, cx) : reply(a, v, cx));
  const label = (v) => (typeof v === "number" ? ask.options.find((o) => o.n === v)?.label : `Sends "${v}" as your next message`);
  const busy = isBusy(a);
  return h_flex().gap(6).items_center().when(Boolean(opts.grow), (el) => el.w_full())
    .child(button(`${id}-yes`, busy ? "Sending…" : "Yes", "primary", act(yn.yes), { icon: "check", tip: label(yn.yes), ...opts }))
    .child(button(`${id}-no`, "No", "soft", act(yn.no), { icon: "x", tip: label(yn.no), ...opts }));
}
