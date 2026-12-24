// Finds what agents are asking, and writes it to shared("chestnut.asks"), keyed by address.
// The top bar runs it every few seconds: it is always shown, so asks reach the badge, the
// Board and the Asks panel even while the panel has never been opened.
//   blocked agents        read the screen each time the status changes: the dialog's question
//                         and options (parseAsk)
//   done or idle agents   read the screen once per turn (and again when "done" turns "idle"):
//                         a question at the end of the answer (parseReply)

import { agents, terminals, hc, shared, setShared } from "herdr";
import { parseAsk, parseReply } from "./parse.js";
import { stamp, turnOf } from "./kit.js";

const checked = new Map(); // address -> "<status>:<turn>" already read with no question found
let reading = false;

/** Returns true if any ask changed. */
export async function scanAsks() {
  if (reading) return false;
  reading = true;
  try {
    const list = agents();
    const kinds = new Map(terminals().map((x) => [x.address, x.report?.kind ?? x.status_kind ?? null]));
    const old = shared("chestnut.asks") ?? {};
    const next = {};
    for (const a of list) {
      const prev = old[a.address];
      if (a.status === "blocked") {
        const at = stamp(a.address);
        // A parsed dialog stays valid until the status changes; re-read if it had no options yet.
        if (prev?.stamp === at && !prev.reply && prev.options?.length) { next[a.address] = prev; continue; }
        const screen = await read(a.address, 0);
        if (screen == null) continue;
        next[a.address] = { ...parseAsk(screen, kinds.get(a.address)), stamp: at, since: prev && !prev.reply ? prev.since : Date.now() };
      } else if (a.status === "done" || a.status === "idle") {
        const turn = turnOf(a.address);
        if (prev?.reply && prev.turn === turn) { next[a.address] = prev; continue; }
        const key = `${a.status}:${turn}`;
        if (checked.get(a.address) === key) continue;
        const screen = await read(a.address, 40);
        if (screen == null) continue;
        const ask = parseReply(screen);
        if (ask) next[a.address] = { ...ask, turn, stamp: stamp(a.address), since: Date.now() };
        else checked.set(a.address, key);
      }
    }
    if (JSON.stringify(next) === JSON.stringify(old)) return false;
    setShared("chestnut.asks", next);
    return true;
  } finally {
    reading = false;
  }
}

async function read(address, lines) {
  try {
    const r = await hc(["read", address, "--lines", String(lines)]);
    return r.code === 0 ? r.stdout : null;
  } catch {
    return null; // the terminal went away
  }
}
