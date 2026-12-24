// Cmd-click a file path in any terminal (an agent's report, a design, a changed file) and it opens
// in the review pane: beside that terminal in the Work view, or as a floating window in Cells and
// Board, where terminals aren't panes. The Files panel opens on the file too. Folders, documents,
// pictures and media keep the system's opener (Finder, Explorer, Preview...). Anything that could
// run (an app, a script, an installer, a file of unknown type) is only shown in Finder / Explorer:
// the path came from a terminal, so a click on it must never start a program (see open.js).
//
// Herdr finds the paths a plain shell prints. In an agent's chat (Claude Code) a path is often one
// Herdr can't place, and it hands us `link.path: null` with only the text it saw (`link.raw`):
//   - relative to another folder than the terminal's (the project the agent is working in);
//   - cut where the chat wraps a long line, or shortened ("…/my-project/README.md");
//   - with a space inside ("My Project/app-core/..."), which ends the link at the space.
// For those, resolve() reads the terminal's screen around the clicked text, rebuilds the likely
// paths, tries them against the likely folders, and opens the first that exists.

import { hc, exec, home, shared, window } from "herdr";
import { requestReview, REVIEWABLE } from "./review.js";
import { kindOf, safeToOpen, openPath } from "./open.js";

export async function handleLink({ link, source }) {
  if (link?.kind !== "file") return "pass";
  if (link.path) {
    if (REVIEWABLE.test(link.path)) {
      requestReview(link.path, { line: link.line ?? null, pane: source?.pane ?? null, reveal: true });
      return "handled";
    }
    if (source?.machine) return "pass"; // another machine: Herdr's own preview
    // A folder, an image, a PDF: Herdr's opener. An app, a script, anything unknown: only shown.
    const kind = await kindOf(link.path).catch(() => null);
    if (!kind || safeToOpen(link.path, kind)) return "pass";
    openPath(link.path, kind);
    return "handled";
  }
  if (source?.machine) return "pass"; // another machine: its files aren't here
  const found = await resolve(link.raw ?? "", source).catch(() => null);
  if (!found) return "pass";
  if (found.kind === "file" && REVIEWABLE.test(found.path)) {
    requestReview(found.path, { line: found.line ?? link.line ?? null, pane: source?.pane ?? null, reveal: true });
  } else {
    openPath(found.path, found.kind); // documents open; anything that could run is only shown
  }
  return "handled";
}

const slashes = (p) => p.replace(/\\/g, "/");
// Quotes, brackets and sentence punctuation around a path in prose; a leading "…/" or ".../".
const trim = (s) => s
  .replace(/^[\s`'"(<\[{*]+/, "").replace(/[\s`'")>\]}*,;!?]+$/, "").replace(/\.+$/, "")
  .replace(/^(…|\.\.\.)\//, "/");
// "file.py:12", "file.py:12:4", "file.py#L12"
const LINE = /(?::(\d+)(?::\d+)?|#L(\d+)(?:-L?\d+)?)$/;

/** Every reading of the clicked text: as given, joined with the words beside it (a path with
 *  spaces), and joined with the end of the row above or the start of the row below (a wrapped path). */
async function readings(raw, source) {
  const out = new Set([raw]);
  const res = await hc(["read", source.terminal, "--json", "--lines", "400"]).catch(() => null);
  let text = "";
  try { text = JSON.parse(res?.stdout ?? "{}").text ?? ""; } catch { /* only raw, then */ }
  const rows = text.split("\n");
  rows.forEach((row, i) => {
    let at = row.indexOf(raw);
    while (at >= 0) {
      const before = row.slice(0, at), after = row.slice(at + raw.length);
      const lefts = [""], rights = [""];
      const lw = before.split(" "), rw = after.split(" ");
      // Words before it on the row ("My Project/..."): up to three.
      for (let k = 1; k <= 3 && k < lw.length; k++) lefts.push(lw.slice(lw.length - 1 - k).join(" "));
      if (lw.length === 1 && lw[0]) lefts.push(lw[0]);
      for (let k = 1; k <= 3 && k < rw.length; k++) rights.push(rw.slice(0, k + 1).join(" "));
      if (rw.length === 1 && rw[0]) rights.push(rw[0]);
      // Wrapped: the path starts at the row's text start, so its head ends the row above; or it
      // runs to the row's end, so its tail starts the row below.
      if (!before.trim() && i > 0) {
        const up = rows[i - 1].trimEnd(), word = up.split(" ").pop();
        if (word) lefts.push(word, up.trim().split(" ").slice(-2).join(" "));
      }
      if (!after.trim() && i + 1 < rows.length) {
        const down = rows[i + 1].trim(), word = down.split(" ")[0];
        if (word) rights.push(word, down.split(" ").slice(0, 2).join(" "));
      }
      for (const l of lefts) for (const r of rights) out.add(l + raw + r);
      at = row.indexOf(raw, at + 1);
    }
  });
  // Longest first: a whole path beats the piece of it that was clicked.
  return [...new Set([...out].map(trim).filter(Boolean))].sort((a, b) => b.length - a.length);
}

/** Where a relative path may start: the terminal's folder and its parents, the folder the Files
 *  panel shows for this space, the space's folder, and the repository the terminal is in. */
async function bases(source) {
  const list = [];
  const cwd = source.cwd ? slashes(source.cwd) : null;
  if (cwd) for (let d = cwd; d && d !== "/" && !/^[a-z]:\/?$/i.test(d); d = d.replace(/\/[^/]*$/, "")) list.push(d);
  const pick = source.space ? (shared("chestnut.filesRoot") ?? {})[source.space] : null;
  if (pick) list.push(slashes(pick));
  if (cwd) {
    const top = await exec("git", ["rev-parse", "--show-toplevel"], { cwd, timeout: 3000 }).catch(() => null);
    if (top?.code === 0 && top.stdout.trim()) list.push(slashes(top.stdout.trim()));
  }
  return [...new Set(list)];
}

async function resolve(raw, source) {
  raw = slashes(raw.replace(/^file:\/\//, ""));
  if (!raw.trim()) return null;
  const texts = await readings(raw, source);
  const roots = await bases(source);
  const tries = []; // [path, line]
  const add = (p, line) => { if (p && !tries.some(([q]) => q === p)) tries.push([p, line]); };
  for (const t of texts) {
    const m = t.match(LINE);
    const line = m ? Number(m[1] ?? m[2]) : null;
    const p = m ? t.slice(0, m.index) : t;
    if (!p || p === "/" || p === "~") continue;
    if (p.startsWith("~/")) { add(slashes(home()) + p.slice(1), line); continue; }
    if (/^[a-z]:\//i.test(p)) { add(p, line); continue; }
    if (p.startsWith("/")) add(p, line);
    // Relative, or the tail of a cut-off path ("/my-project/README.md"): under each base.
    const rel = p.replace(/^\.?\//, "");
    for (const b of roots) add(`${b}/${rel}`, line);
    // A folder beside the terminal's (the agent runs in a parent of the project it talks about).
    if (roots[0]) add(`*${roots[0]}|${rel}`, line);
  }
  if (!tries.length) return null;
  const hit = await firstExisting(tries.map(([p]) => p));
  if (!hit) return null;
  const line = tries.find(([p]) => p === hit.from)?.[1] ?? null;
  return { path: hit.path, kind: hit.kind, line };
}

/** The first candidate that exists, in one call. "*<dir>|<rel>" tries <rel> in each folder of <dir>. */
async function firstExisting(cands) {
  if (window()?.platform === "windows") {
    const q = (s) => `'${s.replace(/'/g, "''")}'`;
    const script = `foreach ($c in @(${cands.map(q).join(",")})) {
  $from = $c; $paths = @($c)
  if ($c.StartsWith('*')) { $d, $r = $c.Substring(1).Split('|', 2); $paths = @(Get-ChildItem -LiteralPath $d -Directory -ErrorAction SilentlyContinue | ForEach-Object { Join-Path $_.FullName $r }) }
  foreach ($p in $paths) { if (Test-Path -LiteralPath $p) { $k = if (Test-Path -LiteralPath $p -PathType Container) { 'd' } else { 'f' }; "$k|$from|$p"; exit 0 } }
}
exit 1`;
    return parseHit(await exec("powershell", ["-NoProfile", "-Command", script], { timeout: 8000 }).catch(() => null));
  }
  const script = `for c in "$@"; do
  case "$c" in
    \\**) d=\${c#\\*}; r=\${d#*|}; d=\${d%%|*}; for p in "$d"/*/"$r"; do
          if [ -e "$p" ]; then if [ -d "$p" ]; then k=d; else k=f; fi; printf '%s|%s|%s\\n' "$k" "$c" "$p"; exit 0; fi; done ;;
    *) if [ -e "$c" ]; then if [ -d "$c" ]; then k=d; else k=f; fi; printf '%s|%s|%s\\n' "$k" "$c" "$c"; exit 0; fi ;;
  esac
done
exit 1`;
  return parseHit(await exec("sh", ["-c", script, "sh", ...cands], { timeout: 8000 }).catch(() => null));
}

function parseHit(res) {
  if (res?.code !== 0) return null;
  // "<d|f>|<candidate>|<path>"; a "*dir|rel" candidate holds a "|" too, so cut from both ends.
  const hit = res.stdout.trim().split("\n")[0];
  const path = hit.slice(hit.lastIndexOf("|") + 1);
  return { kind: hit[0] === "d" ? "folder" : "file", from: hit.slice(2, hit.length - path.length - 1), path: slashes(path) };
}
