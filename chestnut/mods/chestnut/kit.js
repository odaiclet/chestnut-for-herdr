// Chestnut's shared look and helpers: the palette, agent colours, notes (notifications),
// asks, and the moves every part makes (go to an agent, open it as a cell, switch view).
// Every part imports from here; nothing here keeps state of its own.

import { div, svg, image } from "gpui-kit";
import { h_flex } from "gpui-base";
import { agents, spaces, panes, terminals, run, shared, setShared, theme, layout, openOverlay } from "herdr";
import { look } from "./look.js";

export const ICON = (name) => `mods/chestnut/icons/${name}.svg`;

// The palette every part draws with comes from the chosen look (look.js: Hazelnut, Butter or
// Cacao). L.cocoa is the main text, L.pink the accent, L.card a card, and so on; reading a
// property always gives the current look's colour, so a look change shows on the next render.
export const L = new Proxy({}, { get: (_t, k) => look().L[k] });

/** What terminals and cells sit on, in the current look. */
export const terminalBg = () => look().terminal;

// Each agent gets its own colour so its cell, card, pill and dot match.
export const COLORS = [
  { name: "Rose", c: "#ec9aa6" },
  { name: "Caramel", c: "#d9a56f" },
  { name: "Sage", c: "#9cc195" },
  { name: "Lavender", c: "#b6a8e0" },
  { name: "Sky", c: "#94bcd8" },
  { name: "Terracotta", c: "#e0906f" },
  { name: "Honey", c: "#e3c06a" },
  { name: "Plum", c: "#c492b6" },
];

// Kinds of asks, as in the Asks panel's badges (colours follow the look).
export const KIND = new Proxy({}, { get: (_t, k) => look().kind[k] });

export const STATUS = {
  blocked: { label: "Needs you", word: "waiting" },
  working: { label: "Working", word: "working" },
  done: { label: "Ready", word: "finished" },
  idle: { label: "Idle", word: "idle" },
};

/** "#rrggbb" + alpha "aa". */
export const alpha = (hex, aa) => (hex ?? "#000000").slice(0, 7) + aa;

function hash(s) {
  let h = 0;
  for (const ch of s ?? "") h = (h * 31 + ch.charCodeAt(0)) | 0;
  return Math.abs(h);
}

// Colours belong to the agent, not to one session: every terminal in an agent's space
// (website, api...) shares that agent's colour. chestnut.colors maps space id -> index.
function ownerOf(address) {
  const a = agents().find((x) => x.address === address);
  if (a) return a.space;
  const p = panes().find((x) => x.terminal === address);
  return (p && spaces().find((s) => s.tabs.some((t) => t.id === p.tab))?.id) ?? address;
}

/** Every terminal with a pane, agent or not (a dev server, a shell), shaped like agents():
 *  agents as Herdr reports them, plain terminals with status null and shell: true. */
export function sessions() {
  const byAddress = new Map(agents().map((a) => [a.address, a]));
  const where = new Map();
  for (const s of spaces()) for (const t of s.tabs) where.set(t.id, { s, t });
  const out = [];
  for (const p of panes()) {
    if (!p.terminal) continue;
    const a = byAddress.get(p.terminal);
    if (a) { out.push(a); continue; }
    const w = where.get(p.tab);
    if (!w) continue;
    out.push({
      address: p.terminal, pane: p.pane, space: w.s.id, space_name: w.s.name, tab: p.tab,
      tab_index: w.t.index, tab_name: w.t.name, status: null, app: null, program: p.program,
      title: p.title, pane_name: p.name, seq: 0, pinned: false, focused: p.focused, shell: true,
    });
  }
  return out;
}

/** What the Cells view shows: every session, or agents only (the dock's switch). */
export const cellsScope = () => (shared("chestnut.cellsScope") === "agents" ? "agents" : "all");
export const cellSessions = () => (cellsScope() === "agents" ? agents() : sessions());

export function colorIndex(address, owner = ownerOf(address)) {
  const map = shared("chestnut.colors") ?? {};
  const i = map[owner];
  return Number.isInteger(i) ? i % COLORS.length : hash(owner) % COLORS.length;
}
export const colorOf = (address) => COLORS[colorIndex(address)].c;
export const spaceColor = (spaceId) => COLORS[colorIndex(null, spaceId)].c;

/** Gives each new agent (space) the first colour no other agent uses. Forgets closed spaces. */
export function assignColors(list) {
  const map = { ...(shared("chestnut.colors") ?? {}) };
  const live = new Set(spaces().map((sp) => sp.id));
  let dirty = false;
  for (const k of Object.keys(map)) if (!live.has(k)) { delete map[k]; dirty = true; }
  for (const owner of new Set(list.map((a) => a.space))) {
    if (Number.isInteger(map[owner])) continue;
    const used = new Set(Object.values(map));
    let i = COLORS.findIndex((_, n) => !used.has(n));
    if (i < 0) i = hash(owner) % COLORS.length;
    map[owner] = i;
    dirty = true;
  }
  if (dirty) setShared("chestnut.colors", map);
  return dirty;
}

/** Next colour for the agent (space) this terminal belongs to. */
export function cycleColor(address, owner = ownerOf(address)) {
  const map = { ...(shared("chestnut.colors") ?? {}) };
  map[owner] = (colorIndex(address, owner) + 1) % COLORS.length;
  setShared("chestnut.colors", map);
}

// Drops a leading status glyph or spinner from an agent's terminal title.
export const clean = (s) => (s ?? "").replace(/^(?:\[ [!.] \] |[^\p{L}\p{N}\p{Ps}\p{Pi}~/])+/u, "").trim();

/** Opens Herdr's rename dialog for a session, filled with what it's called now. The name is the
 *  pane's (pane.rename): it wins over the agent's changing title and stays with the session,
 *  through moves too. An empty name goes back to the tab's name or the agent's own title. */
export function renameSession(a) {
  if (!a?.pane) return;
  openOverlay({
    mod: "prompt", kind: "dialog", width: 420, height: 214,
    props: {
      title: "Rename session",
      value: nameOf(a),
      hint: "Leave it empty to show the agent's own title again.",
      command: { name: "pane.rename", args: { pane: a.pane } },
    },
  });
}

/** What people call an agent: its pane name, its tab's name, or its title. */
export function nameOf(a) {
  if (!a) return "";
  if (a.pane_name) return a.pane_name;
  if (a.tab_name && !/^\d+$/.test(a.tab_name)) return a.tab_name;
  return clean(a.title) || a.program?.name || a.address;
}

export function ago(ms) {
  if (!ms) return "";
  const m = Math.floor((Date.now() - ms) / 60000);
  if (m < 1) return "now";
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  return h < 24 ? `${h}h` : `${Math.floor(h / 24)}d`;
}

export const startOfToday = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d.getTime(); };

/** The program's icon: a tinted glyph or a picture. */
export function programIcon(p, size, color) {
  if (!p?.icon) return div().size(size).flex_none();
  return p.tint ? svg(p.icon).size(size).flex_none().text_color(color) : image(p.icon).w(size).h(size).flex_none();
}

/** The agent's icon on a tile of its own colour. */
export function agentTile(a, size = 22) {
  const c = colorOf(a.address);
  return div().size(size).flex_none().flex().items_center().justify_center().rounded(Math.round(size * 0.3))
    .bg(alpha(c, "33")).border_1().border_color(alpha(c, "80"))
    .child(programIcon(a.program, Math.round(size * 0.62), c));
}

export const dot = (c, size = 8) => div().size(size).flex_none().rounded_full().bg(c);

/** A status mark: spinner (working), "!" (needs you), dot (ready), hollow dot (idle). */
export function statusMark(status, t, size = 12) {
  if (status === "working") return svg(ICON("spinner")).size(size).flex_none().text_color(t.working).spin(900);
  if (status === "blocked") return div().size(size + 4).flex_none().flex().items_center().justify_center().rounded_full()
    .bg(t.blocked).text_color(L.brown).text_size(size - 2).font_semibold().child("!");
  if (status === "done") return dot(t.done, size - 4);
  if (!status) return div().flex_none(); // a plain terminal: no agent status
  return div().size(size - 4).flex_none().rounded_full().border_1().border_color(t.idle);
}

/** A pill button. kind: "primary" (brown), "pink", "soft" (cream glass), "ghost". */
export function button(id, label, kind, action, opts = {}) {
  const t = theme();
  const look = {
    primary: { bg: L.pink, fg: L.brown, rim: L.pink },
    pink: { bg: L.pink, fg: L.brown, rim: L.pink },
    soft: { bg: L.raised, fg: L.cocoa, rim: L.line },
    ghost: { bg: "#00000000", fg: L.muted, rim: "#00000000" },
  }[kind] ?? { bg: L.raised, fg: L.cocoa, rim: L.line };
  return h_flex().id(id).h(opts.h ?? 28).px(opts.px ?? 12).gap(6).items_center().justify_center().rounded(opts.r ?? 8)
    .flex_none().bg(look.bg).border_1().border_color(look.rim).text_color(look.fg).text_size(opts.size ?? 12).font_medium()
    .cursor_pointer().hover((s) => s.opacity(0.85))
    .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
    .on_click((e, cx) => { cx.stop_propagation(); action(e, cx); })
    .when(Boolean(opts.icon), (el) => el.child(svg(ICON(opts.icon)).size(13).text_color(look.fg)))
    .when(label != null && label !== "", (el) => el.child(label))
    .when(Boolean(opts.grow), (el) => el.flex_1())
    .when(Boolean(opts.tip), (el) => el.tooltip(opts.tip));
}

/** A small square icon button. */
export function iconButton(id, icon, action, opts = {}) {
  const t = theme();
  return div().id(id).size(opts.size ?? 26).flex_none().flex().items_center().justify_center().rounded(7)
    .text_color(opts.color ?? L.muted).cursor_pointer()
    .hover((s) => s.bg(alpha(L.pink, "2e")).text_color(L.cocoa))
    .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
    .on_click((e, cx) => { cx.stop_propagation(); action(e, cx); })
    .when(Boolean(opts.tip), (el) => el.tooltip(opts.tip))
    .child(svg(ICON(icon)).size(opts.icon ?? 14));
}

/** A count badge (pink by default). */
export function badge(n, bg = L.rose, fg = L.brown) {
  return div().h(16).min_w(16).px(4).flex_none().flex().items_center().justify_center().rounded(8)
    .bg(bg).text_color(fg).text_size(10).font_semibold().child(String(n));
}

/** A glass panel: translucent cream with a bright rim. */
export const glass = (el) => el.bg(L.panel).border_1().border_color(L.rim).rounded(14);

// ---- Views: Board, Cells, Timeline, Beads, Work are the children of the "main" stack.

export const VIEWS = ["board", "cells", "timeline", "beads", "work"];

export function findNode(node, id) {
  if (node?.id === id) return node;
  for (const child of node?.children ?? []) {
    const found = findNode(child, id);
    if (found) return found;
  }
  return null;
}

/** The shown view: the layout's "main" stack is the truth. */
export function view() {
  const v = findNode(layout(), "main")?.active ?? shared("chestnut.view");
  return VIEWS.includes(v) ? v : "board";
}
export const panelShown = (id) => { const n = findNode(layout(), id); return Boolean(n) && !n.hidden; };
/** The sidebar collapsed to a strip of icons. Its width is the truth, as in Herdr's own Spaces list. */
export const sideFolded = () => (findNode(layout(), "sidebar")?.size?.px ?? 252) < 160;
export function foldSide(fold) {
  const px = findNode(layout(), "sidebar")?.size?.px ?? 252;
  if (fold && px >= 160) setShared("chestnut.sideWidth", px);
  run("layout.resize", { id: "sidebar", px: fold ? 60 : Math.max(180, shared("chestnut.sideWidth") ?? 252) });
}
export function setView(v) {
  setShared("chestnut.view", v);
  run("layout.select", { stack: "main", child: v });
}

/** Shows the agent's own tab in the Work view and gives it the keyboard. */
export function goTo(a) {
  if (!a) return;
  run("space.select", { id: a.space });
  run("tab.select", { id: a.tab });
  if (a.pane) run("pane.focus", { pane: a.pane });
  setView("work");
}

// ---- Cells: which agents are minimized ("hidden"), and which one is maximized ("solo").

export const hiddenCells = () => new Set(shared("chestnut.hidden") ?? []);
export function setHidden(address, hide) {
  const h = hiddenCells();
  if (hide) h.add(address); else h.delete(address);
  setShared("chestnut.hidden", [...h]);
  if (hide && shared("chestnut.solo") === address) setShared("chestnut.solo", null);
}
export const toggleHidden = (address) => setHidden(address, !hiddenCells().has(address));

/** Opens the agent as a cell (restoring it if minimized) and focuses it once it's drawn. */
export function openCell(a) {
  if (!a) return;
  setHidden(a.address, false);
  setShared("chestnut.focusCell", a.address);
  setView("cells");
}

// ---- Notes: Chestnut's notifications. One per time an agent needed you or finished.

// A note's id is "<address>:<status stamp>", so a dismissed note never comes back,
// even after a restart, until the agent changes status again.

export const notes = () => shared("chestnut.notes") ?? [];
export const notesFor = (address) => notes().filter((n) => n.address === address);
export const seenNotes = () => new Set(shared("chestnut.notesSeen") ?? []);
function dismissWhere(drop) {
  const all = notes();
  const gone = all.filter(drop).map((n) => n.id);
  if (!gone.length) return;
  setShared("chestnut.notesSeen", [...seenNotes(), ...gone].slice(-300));
  setShared("chestnut.notes", all.filter((n) => !drop(n)));
}
export const dismissNote = (id) => dismissWhere((n) => n.id === id);
export const dismissNotesFor = (address) => dismissWhere((n) => n.address === address);
export const dismissAll = () => dismissWhere(() => true);

// ---- Asks: what each agent is asking you (written by the top bar's scan, see scan.js).
// Two kinds: a blocked agent's dialog (a permission prompt, a question with options), and a
// finished turn whose answer ends with a question ("Want me to fix that one too?").

export const asks = () => shared("chestnut.asks") ?? {};
const dismissedAsks = () => shared("chestnut.asksDismissed") ?? {};

/** Changes whenever the agent's status or turn changes: "blocked:3". A dismissed ask or note
 *  stays dismissed until its agent's stamp moves on. */
export function stamp(address) {
  const term = terminals().find((x) => x.address === address);
  if (term?.status_ms) return String(term.status_ms);
  const a = agents().find((x) => x.address === address);
  return `${a?.status ?? term?.status ?? ""}:${term?.turn ?? ""}`;
}
export const turnOf = (address) => terminals().find((x) => x.address === address)?.turn ?? null;

/** The question a finished agent ended its turn with, while that turn is still the last one. */
export function replyAsk(a) {
  const ask = asks()[a?.address];
  return ask?.reply && (a.status === "done" || a.status === "idle") && ask.turn === turnOf(a.address) ? ask : null;
}
// What Dismiss remembers. A reply ask is keyed by its turn, so looking at the agent (which
// turns "done" into "idle") doesn't bring a dismissed one back.
function askKey(a) {
  return a.status === "blocked" ? stamp(a.address) : `reply:${turnOf(a.address)}`;
}
export const askDismissed = (address) => {
  const a = agents().find((x) => x.address === address);
  const d = dismissedAsks()[address];
  return Boolean(a) && d != null && d === askKey(a);
};
export function dismissAsk(address) {
  const a = agents().find((x) => x.address === address);
  if (a) setShared("chestnut.asksDismissed", { ...dismissedAsks(), [address]: askKey(a) });
}

/** Agents that still want an answer (blocked, or finished with a question), oldest first. */
export function waiting() {
  const all = asks();
  return agents().filter((a) => (a.status === "blocked" || replyAsk(a)) && !askDismissed(a.address))
    .sort((x, y) => (all[x.address]?.since ?? 0) - (all[y.address]?.since ?? 0));
}

export const answeredToday = () => (shared("chestnut.answered") ?? []).filter((at) => at >= startOfToday()).length;
export function recordAnswer() {
  const today = startOfToday();
  setShared("chestnut.answered", [...(shared("chestnut.answered") ?? []).filter((at) => at >= today), Date.now()]);
}
