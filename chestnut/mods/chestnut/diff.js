// Reads "git show" / "git diff" output into rows, and draws them (only the rows on screen).
// The drawing follows chestnut-changes/main.js; mods can't import each other.

import { div } from "gpui-kit";
import { h_flex, Scrollbar, v_virtual_list } from "gpui-base";
import { settings, theme } from "herdr";

const MAX = 3000;
// Text draws a tab as nothing: pad each to the next 4-column stop.
const untab = (s) => s.replace(/[^\t]*\t/g, (x) => x.slice(0, -1).padEnd((x.length - 1) - (x.length - 1) % 4 + 4));

/** Rows: { kind: "+" | "-" | " " | "@" | "#" | "", number, text }. "#" starts a commit (a line "\x1e<title>"). */
export function diffRows(text) {
  const rows = [];
  let head = true, old = 0, next = 0;
  for (const raw of text.replace(/\n$/, "").split("\n")) {
    if (rows.length >= MAX) { rows.push({ kind: "", text: "… (long diff: open the file to see the rest)" }); break; }
    const line = raw.replace(/\r$/, "").slice(0, 2000);
    if (line[0] === "\x1e") { rows.push({ kind: "#", text: line.slice(1) }); head = true; continue; }
    if (line.startsWith("diff --git ")) { head = true; continue; }
    const m = /^@@ -(\d+)(?:,\d+)? \+(\d+)/.exec(line);
    if (m) { head = false; old = +m[1]; next = +m[2]; rows.push({ kind: "@", text: line }); continue; }
    if (head) { if (/^(Binary files|new file|deleted file)/.test(line)) rows.push({ kind: "", text: line }); continue; }
    const body = untab(line.slice(1)) || " ";
    if (line[0] === "+") rows.push({ kind: "+", number: next++, text: body });
    else if (line[0] === "-") rows.push({ kind: "-", number: old++, text: body });
    else if (line[0] === " ") { old++; rows.push({ kind: " ", number: next++, text: body }); }
  }
  return rows;
}

/** The first line the diff changed, to open the file at. */
export function firstLine(rows) {
  return (rows.find((r) => r.kind === "+") ?? rows.find((r) => r.kind === " "))?.number ?? null;
}

export function diffView(id, rows) {
  const t = theme(), s = settings() ?? {}, size = Number(s.font_size) || 12, height = Math.ceil(size * 1.8);
  const gutter = Math.ceil(Math.max(4, ...rows.map((r) => String(r.number ?? "").length)) * size * 0.64) + 4;
  const longest = rows.reduce((n, r) => Math.max(n, r.text.length), 0);
  const row = ({ kind, number, text }) => {
    if (kind === "#") return div().w_full().px(12).h(height).flex_none().truncate().bg(t.selected).text_color(t.foreground).child(text);
    if (kind === "@" || !kind) return div().w_full().px(12).h(height).flex_none().truncate().bg(t.raised).text_color(t.dim).child(text);
    return h_flex().w_full().h(height).flex_none().gap(10)
      .when(kind === "+", (e) => e.bg(t.ansi2.slice(0, 7) + "20")).when(kind === "-", (e) => e.bg(t.ansi1.slice(0, 7) + "20"))
      .child(div().w(gutter).flex_none().text_right().text_color(t.dim).child(String(number)))
      .child(div().w(8).flex_none().text_color(kind === "+" ? t.ansi2 : t.ansi1).child(kind === " " ? "" : kind))
      .child(div().flex_1().min_w(0).truncate().text_color(t.foreground).child(text));
  };
  return div().flex_1().min_h(0).relative().font_family(s.font_family ?? "JetBrains Mono").text_size(size)
    .child(div().id(`${id}-x`).size_full().overflow_x_scrollbar()
      .child(div().w_full().min_w(Math.max(300, longest * size * 0.64 + gutter + 40)).h_full()
        .child(v_virtual_list(id, rows.length, height, (i) => String(i), (r) => rows.slice(r.start, r.end).map(row)).size_full())))
    .child(Scrollbar.vertical(id).viewport_from_layout().absolute().inset_0());
}
