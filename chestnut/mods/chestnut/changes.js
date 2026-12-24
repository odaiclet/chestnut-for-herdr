// What Timeline and Beads share: grouping commits by bead, reading one file's diff, going to a file.
// The data is helper.cjs "timeline": { repos, tasks, items (commits and uncommitted work), beads }.

import { exec, readTextFile, run, setShared, notify, theme } from "herdr";
import { L, COLORS, setView } from "./kit.js";
import { diffRows } from "./diff.js";
import { requestReview, REVIEWABLE } from "./review.js";

const READ = ["--no-optional-locks", "--literal-pathspecs", "-c", "core.quotePath=false"];
const SHOW = ["--no-ext-diff", "--no-textconv", "--no-color", "--no-renames"];

export const STATUS = { open: "Open", in_progress: "In progress", blocked: "Blocked", deferred: "Later", closed: "Closed" };
export const statusColor = (t, st) => (st === "closed" ? t.done : st === "in_progress" ? t.working : st === "blocked" ? t.blocked : L.muted);
export const base = (p) => p.split("/").pop();
const hash = (s) => { let h = 0; for (const ch of s) h = (h * 31 + ch.charCodeAt(0)) | 0; return Math.abs(h); };
// Beads take the colours in turn, oldest first, so neighbours differ; sessions without a bead by their id.
let turns = new Map();
export function colorBeads(data) {
  turns = new Map([...data.beads].sort((a, b) => a.created - b.created || a.id.localeCompare(b.id)).map((b, i) => ["bead:" + b.id, i]));
  return data;
}
export const itemColor = (item) => (item.kind === "open" ? theme().working : item.task ? COLORS[(turns.get(item.task) ?? hash(item.task)) % COLORS.length].c : L.dim);

// Plain comparing: localeCompare is slow enough here to run into Herdr's time limit for drawing.
export const order = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

const madeItems = new WeakMap(); // data -> repo -> its items (asked for on every redraw)
/** One item per bead, with the commits made for it: unfinished first, then the last worked on. repo: null for all. */
export function beadItems(data, repo) {
  let made = madeItems.get(data);
  if (!made) madeItems.set(data, (made = new Map()));
  if (!made.has(repo)) made.set(repo, groupItems(data, repo));
  return made.get(repo);
}
function groupItems(data, repo) {
  const groups = new Map();
  for (const b of data.beads) if (!repo || b.repo === repo)
    groups.set("bead:" + b.id, { kind: "task", id: "bead:" + b.id, repo: b.repo, task: "bead:" + b.id, issue: b, at: b.closed || b.updated || b.created, subject: b.title, body: b.text, short: b.id, commits: [], byFile: new Map() });
  for (const c of data.items) {
    const g = groups.get(c.task);
    if (!g) continue;
    if (!g.commits.length) g.at = Math.max(c.at, g.issue.closed ? 0 : g.at); // newest commit first
    g.commits.push(c);
    for (const [p, a, d] of c.files) { const f = g.byFile.get(p) ?? [p, 0, 0]; f[1] += a; f[2] += d; g.byFile.set(p, f); }
  }
  for (const g of groups.values()) {
    g.files = [...g.byFile.values()].sort((a, b) => order(a[0], b[0]));
    g.count = g.files.length;
    g.add = g.files.reduce((n, f) => n + f[1], 0); g.del = g.files.reduce((n, f) => n + f[2], 0);
  }
  return [...groups.values()].sort((a, b) => (a.issue.status === "closed") - (b.issue.status === "closed") || b.at - a.at);
}

/** The diff rows of one file of an item (a commit, a bead's commits, or uncommitted work). */
export async function loadDiff(item, repo, path) {
  try {
    if (item.kind === "open" && item.files.find((f) => f[0] === path)?.[3]) {
      const text = await readTextFile(`${item.tree}/${path}`);
      return text == null || text.includes("\0") ? [{ kind: "", text: "New file · no text to show" }]
        : diffRows(["@@ -0,0 +1 @@ new file", ...text.replace(/\n$/, "").split("\n").map((l) => "+" + l)].join("\n"));
    }
    const args = item.kind === "open" ? ["diff", "HEAD", ...SHOW, "--", path]
      : ["show", "--diff-merges=first-parent", ...SHOW, item.kind === "task" ? "--format=%x1e%h  %s" : "--format=",
        ...(item.kind === "task" ? item.commits.filter((c) => c.files.some((f) => f[0] === path)).map((c) => c.id) : [item.id]), "--", path];
    const r = await exec("git", [...READ, ...args], { cwd: item.tree ?? repo.path });
    if (r.code !== 0) throw new Error(r.stderr);
    const rows = diffRows(r.stdout);
    return rows.length ? rows : [{ kind: "", text: "No text changes (an empty or binary file, or only its mode)" }];
  } catch (e) { return [{ kind: "", text: `Can't show this diff: ${String(e?.message ?? e).split("\n")[0].slice(0, 200)}` }]; }
}

// Where the file is now: the checkout that has this commit, else the main one.
async function whereIs(item, repo, path) {
  if (item.tree) return `${item.tree}/${path}`;
  const id = item.commits?.[0]?.id ?? item.id;
  let tree = repo.trees[0].path;
  if (repo.trees.length > 1) for (const x of repo.trees) {
    const r = await exec("git", ["merge-base", "--is-ancestor", id, "HEAD"], { cwd: x.path }).catch(() => null);
    if (r?.code === 0) { tree = x.path; break; }
  }
  return `${tree}/${path}`;
}

/** Opens the file as it is now (at a line), or shows it in the Files panel. */
export function goToFile(cx, item, repo, path, line, inFiles) {
  cx.spawn(async () => {
    const file = await whereIs(item, repo, path);
    const there = await readTextFile(file).then((t) => t !== null, () => true); // unreadable as text, but there
    if (!there) { notify({ title: "Not there any more", body: `${base(path)} was deleted or moved since.`, level: "info", timeout: 5000 }); return; }
    if (inFiles || !REVIEWABLE.test(path)) {
      setShared("chestnut.reveal", { file, at: Date.now() });
      setView("work");
      run("layout.show", { id: "panel" });
      run("layout.select", { stack: "panel-body", child: "files" });
    } else requestReview(file, { line });
  });
}
