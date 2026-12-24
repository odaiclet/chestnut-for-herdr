// Chestnut's helper: the jobs a mod can't do cheaply itself (walking folders, reading the ends of
// very large files). Run with Node by timeline.js, subs.js and the Files search. Reads only, apart
// from its own cache in data/chestnut-helper/. Prints one JSON value.
//   timeline <repo folder>...            repos found on this computer, their commits and tasks
//   subs <terminal>=<pid>...             the subagents of the Claude Code session in each terminal
//   feed <transcript.jsonl> [size]       what a subagent did, step by step ({same:true} if unchanged)
//   files <folder>                       every file under a folder, for the Files search
const fs = require("fs"), path = require("path"), os = require("os");
const { execFile, execFileSync } = require("child_process");

const HOME = os.homedir();
const CLAUDE = process.env.CLAUDE_CONFIG_DIR || path.join(HOME, ".claude");
const PROJECTS = path.join(CLAUDE, "projects");
const CACHE = path.join(__dirname, "..", "..", "data", "chestnut-helper");
const SKIP = new Set(["node_modules", "AppData", "Application Data", "Local Settings", "$RECYCLE.BIN", "Library", "venv", "__pycache__", "site-packages"]);
const slash = (p) => p.replace(/\\/g, "/");
const list = (d) => { try { return fs.readdirSync(d, { withFileTypes: true }); } catch { return []; } };
const cut = (s, n) => (s.length > n ? s.slice(0, n) + "\n… (cut)" : s);

function readCache(name, empty) {
  try { return JSON.parse(fs.readFileSync(path.join(CACHE, name), "utf8")); } catch { return empty; }
}
function writeCache(name, value) {
  try {
    fs.mkdirSync(CACHE, { recursive: true });
    const tmp = path.join(CACHE, name + "." + process.pid);
    fs.writeFileSync(tmp, JSON.stringify(value));
    fs.renameSync(tmp, path.join(CACHE, name));
  } catch { /* only a cache */ }
}

const git = (cwd, args) => new Promise((resolve) => execFile("git", ["-C", cwd, "--no-optional-locks", "-c", "core.quotePath=false", ...args],
  { encoding: "utf8", maxBuffer: 64 << 20, windowsHide: true }, (err, out) => resolve(err ? null : out)));

// ---- Repositories

function findRepos() {
  const out = [];
  const walk = (dir, depth) => {
    const entries = list(dir);
    if (entries.some((e) => e.name === ".git")) { out.push(dir); return; }
    if (depth <= 0) return;
    for (const e of entries) if (e.isDirectory() && !e.name.startsWith(".") && !SKIP.has(e.name)) walk(path.join(dir, e.name), depth - 1);
  };
  for (const name of ["Desktop", "Documents", "Projects", "projects", "code", "Code", "dev", "Developer", "src", "repos", "source"]) walk(path.join(HOME, name), 5);
  return out;
}

async function repos(extra) {
  const tops = new Set(findRepos());
  for (const top of await Promise.all(extra.map((d) => git(d, ["rev-parse", "--show-toplevel"])))) if (top) tops.add(top.trim());
  const byCommon = new Map();
  await Promise.all([...tops].map(async (top) => {
    const common = await git(top, ["rev-parse", "--path-format=absolute", "--git-common-dir"]);
    if (!common) return;
    const id = slash(common.trim()), key = id.toLowerCase();
    if (byCommon.has(key)) return;
    byCommon.set(key, null);
    const trees = [];
    for (const block of ((await git(top, ["worktree", "list", "--porcelain"])) ?? "").split(/\r?\n\r?\n/)) {
      const dir = /^worktree (.+)$/m.exec(block)?.[1];
      if (!dir || /^bare$/m.test(block) || !fs.existsSync(dir)) continue;
      trees.push({ path: slash(dir), branch: /^branch refs\/heads\/(.+)$/m.exec(block)?.[1] ?? null });
    }
    if (!trees.length) return;
    const main = trees[0].path;
    byCommon.set(key, { id, name: main.split("/").pop(), path: main, trees });
  }));
  return [...byCommon.values()].filter(Boolean).sort((a, b) => a.name.localeCompare(b.name));
}

// ---- Tasks: which Claude Code session made a commit. A session's transcript holds the
// "git commit" command it ran, message included. Transcripts only grow, so each is read once
// and then only its new end (cache: commits.json).

const COMMIT = /\bgit\b(?:\s+-[cC]\s+(?:"[^"]*"|'[^']*'|\S+)|\s+--\S+)*\s+(?:commit|merge|cherry-pick|revert)\b/;

function transcripts() {
  const out = [];
  const walk = (dir, depth) => {
    for (const e of list(dir)) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) { if (depth > 0) walk(p, depth - 1); } else if (e.name.endsWith(".jsonl")) out.push(p);
    }
  };
  walk(PROJECTS, 5);
  return out;
}

function eachLine(file, from, visit) {
  const fd = fs.openSync(file, "r");
  try {
    const buf = Buffer.allocUnsafe(4 << 20);
    let pos = from, rest = Buffer.alloc(0), done = from;
    for (;;) {
      const n = fs.readSync(fd, buf, 0, buf.length, pos);
      if (!n) return done;
      pos += n;
      const b = Buffer.concat([rest, buf.subarray(0, n)]);
      let i = 0, j;
      while ((j = b.indexOf(10, i)) >= 0) { visit(b.subarray(i, j)); i = j + 1; }
      rest = Buffer.from(b.subarray(i));
      done = pos - rest.length;
    }
  } finally { fs.closeSync(fd); }
}

// "bd update <id> --claim" and "bd close <id>": which bead a session was on when it committed.
const BD = /\bbd(?:\.exe)?\s+(?:-\S+\s+)*(?:update|close|done)\s/;

function commitCommands() {
  const cache = readCache("commits-2.json", {});
  const next = {};
  let dirty = false;
  for (const file of transcripts()) {
    let size;
    try { size = fs.statSync(file).size; } catch { continue; }
    const old = cache[file];
    if (old && old.at <= size) next[file] = old;
    else next[file] = { at: 0, title: null, runs: [], bd: [] };
    const entry = next[file];
    if (entry.at === size || (old && old.seen === size)) continue;
    dirty = true;
    try {
      entry.at = eachLine(file, entry.at, (l) => {
        if (l.length < 2000 && l.indexOf('-title"') >= 0) {
          try {
            const o = JSON.parse(l.toString());
            if (o.type === "custom-title" && o.customTitle) { entry.title = o.customTitle; entry.named = true; }
            else if (o.type === "ai-title" && o.aiTitle && !entry.named) entry.title = o.aiTitle;
          } catch { /* half a line */ }
          return;
        }
        if (l.length > 2e6 || l.indexOf('"tool_use"') < 0 || (l.indexOf("git") < 0 && l.indexOf("bd ") < 0)) return;
        try {
          const o = JSON.parse(l.toString());
          for (const c of Array.isArray(o.message?.content) ? o.message.content : []) {
            const cmd = c.type === "tool_use" ? c.input?.command : null;
            if (typeof cmd === "string" && BD.test(cmd)) entry.bd.push({ s: o.sessionId, t: Date.parse(o.timestamp) || 0, c: cmd.slice(0, 4000) });
            if (typeof cmd === "string" && COMMIT.test(cmd)) entry.runs.push({ s: o.sessionId, t: Date.parse(o.timestamp) || 0, c: cmd.slice(0, 12000) });
          }
        } catch { /* half a line */ }
      });
    } catch { /* in use: next time */ }
    entry.seen = size;
  }
  if (dirty) writeCache("commits-2.json", next);
  const titles = {}, runs = [], bd = [];
  for (const [file, e] of Object.entries(next)) {
    const id = path.basename(file, ".jsonl");
    if (e.title) titles[id] = e.title;
    runs.push(...e.runs);
    bd.push(...e.bd);
  }
  return { titles, runs, bd: bd.sort((a, b) => a.t - b.t) };
}

// ---- The timeline

async function commits(repo) {
  const out = await git(repo.path, ["log", "--exclude=refs/stash", "--all", "--date-order", "-n", "400", "--no-renames", "--diff-merges=first-parent", "--numstat",
    "--format=%x1e%H%x1f%h%x1f%an%x1f%ct%x1f%D%x1f%P%x1f%s%x1f%b%x1f"]);
  return (out ?? "").split("\x1e").slice(1).map((rec) => {
    const [hash, short, who, at, refs, parents, subject, body, stat = ""] = rec.split("\x1f");
    const files = [];
    for (const l of stat.split("\n")) {
      const m = /^(\d+|-)\t(\d+|-)\t(.+?)\r?$/.exec(l);
      if (m) files.push([m[3], Number(m[1]) || 0, Number(m[2]) || 0]);
    }
    return { kind: "commit", id: hash, repo: repo.id, short, who, at: Number(at) * 1000, refs, merge: parents.includes(" "),
      subject, body: body.trim().slice(0, 3000), count: files.length,
      add: files.reduce((n, f) => n + f[1], 0), del: files.reduce((n, f) => n + f[2], 0), files: files.slice(0, 400) };
  });
}

// Uncommitted work in each checkout: the bead at the top of the string.
async function openWork(repo) {
  const out = await Promise.all(repo.trees.map(async (tree) => {
    const status = await git(tree.path, ["status", "--porcelain=v1", "-z", "--no-renames", "--untracked-files=all"]);
    if (!status) return null;
    const stat = {};
    for (const l of ((await git(tree.path, ["diff", "HEAD", "--numstat", "--no-renames"])) ?? "").split("\n")) {
      const m = /^(\d+|-)\t(\d+|-)\t(.+?)\r?$/.exec(l);
      if (m) stat[m[3]] = [Number(m[1]) || 0, Number(m[2]) || 0];
    }
    const files = [];
    let at = 0;
    for (const e of status.split("\0").filter(Boolean)) {
      const p = e.slice(3), fresh = e.startsWith("??");
      if (files.length < 400) try { at = Math.max(at, fs.statSync(path.join(tree.path, p)).mtimeMs); } catch { /* deleted */ }
      files.push([p, ...(stat[p] ?? [0, 0]), fresh ? 1 : 0]);
    }
    return { kind: "open", id: "open:" + tree.path, repo: repo.id, tree: tree.path, short: null, who: "", at: at || Date.now(), refs: tree.branch ?? "",
      subject: "Not committed yet" + (tree.branch ? " on " + tree.branch : ""), body: "", count: files.length,
      add: files.reduce((n, f) => n + f[1], 0), del: files.reduce((n, f) => n + f[2], 0), files: files.slice(0, 400) };
  }));
  return out.filter(Boolean);
}

// ---- Beads (github.com/gastownhall/beads): the tracker's issues, for repos set up with "bd init".
// Its database takes one user at a time, so a read that fails falls back to the last good one.

const BD_EXE = path.join(HOME, ".local", "bin", process.platform === "win32" ? "bd.exe" : "bd");
const bdExport = (cwd) => new Promise((resolve) => execFile(fs.existsSync(BD_EXE) ? BD_EXE : "bd", ["--readonly", "export"],
  { cwd, encoding: "utf8", maxBuffer: 64 << 20, windowsHide: true, timeout: 20000, env: { ...process.env, BD_NON_INTERACTIVE: "1" } }, (err, out) => resolve(err ? null : out)));

async function beadsOf(repo) {
  if (!fs.existsSync(path.join(repo.path, ".beads"))) return null;
  const name = "beads-" + repo.id.replace(/[^\w]+/g, "_").slice(-80) + ".json";
  let text = await bdExport(repo.path);
  if (text === null) { const old = readCache(name, null); if (old) return old; }
  if (text === null) try { text = fs.readFileSync(path.join(repo.path, ".beads", "issues.jsonl"), "utf8"); } catch { return []; }
  const out = [], ms = (s) => (s ? Date.parse(s) || 0 : 0);
  for (const l of text.split("\n")) {
    let o;
    try { o = JSON.parse(l); } catch { continue; }
    if (!o.id || !o.title || (o._type && o._type !== "issue")) continue;
    let meta = o.metadata;
    if (typeof meta === "string") try { meta = JSON.parse(meta); } catch { meta = null; }
    out.push({ id: String(o.id), repo: repo.id, title: String(o.title), status: String(o.status ?? "open"), type: String(o.issue_type ?? ""), priority: o.priority ?? null,
      who: String(o.assignee ?? ""), text: String(o.description ?? "").slice(0, 3000), reason: String(o.close_reason ?? "").slice(0, 500),
      created: ms(o.created_at), updated: ms(o.updated_at), closed: ms(o.closed_at), session: meta?.session ?? null, day: meta?.day ?? null });
  }
  writeCache(name, out);
  return out;
}

const names = (text, id) => { // the id as a whole word: "ab-1" isn't in "ab-1.2" or "ab-12"
  for (let i = text.indexOf(id); i >= 0; i = text.indexOf(id, i + 1)) if (!/[\w-]/.test(text[i - 1] ?? " ") && !/^(?:[\w-]|\.\d)/.test(text.slice(i + id.length))) return true;
  return false;
};
const localDay = (ms) => { const d = new Date(ms); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); };

// The bead of a commit: the one its message names, else the one its session had claimed at that
// moment, else the one made from that session's earlier work (metadata: session and day).
function beadOf(c, session, issues, bd) {
  const text = c.subject + "\n" + c.body;
  const named = issues.find((b) => names(text, b.id));
  if (named || !session) return named ?? null;
  let on = null, closed = 0;
  for (const r of bd) {
    if (r.s !== session) continue;
    if (r.t > c.at + 60000) break;
    for (const part of r.c.split(/&&|\|\||[;\n]/)) {
      if (!BD.test(part)) continue;
      const hit = issues.find((b) => names(part, b.id));
      if (!hit) continue;
      if (/\s(?:close|done)\s/.test(part)) { if (on === hit) closed = r.t; }
      else if (/--claim|in_progress/.test(part)) { on = hit; closed = 0; }
    }
  }
  if (on && (!closed || c.at - closed < 10 * 60000)) return on;
  const day = localDay(c.at);
  return issues.find((b) => b.session === session && b.day === day) ?? null;
}

async function timeline(extra) {
  const all = await repos(extra);
  const { titles, runs, bd } = commitCommands();
  const items = [], tasks = {}, beads = [];
  await Promise.all(all.map(async (repo) => {
    const [done, open, issues] = await Promise.all([commits(repo), openWork(repo), beadsOf(repo)]);
    repo.beads = Boolean(issues);
    beads.push(...(issues ?? []));
    for (const c of done) {
      // The session whose commit command carried this subject, nearest in time.
      let best = null;
      if (c.subject.length >= 6) for (const r of runs) if (r.c.includes(c.subject) && (!best || Math.abs(r.t - c.at) < Math.abs(best.t - c.at))) best = r;
      const issue = issues?.length ? beadOf(c, best?.s, issues, bd) : null;
      if (issue) { c.task = "bead:" + issue.id; tasks[c.task] = { title: issue.title, bead: issue.id }; }
      else if (best) { c.task = best.s; tasks[best.s] = { title: titles[best.s] ?? "Untitled session" }; }
    }
    items.push(...open, ...done);
  }));
  items.sort((a, b) => (b.kind === "open") - (a.kind === "open") || b.at - a.at);
  return { repos: all, tasks, items, beads };
}

// ---- Subagents

function alive(pid) { try { process.kill(pid, 0); return true; } catch (e) { return e.code === "EPERM"; } }

// Claude Code notes each running session in sessions/<pid>.json. The terminal it belongs to is the
// one whose shell is among that process's ancestors.
function sessionsByShell() {
  const live = [];
  for (const e of list(path.join(CLAUDE, "sessions"))) {
    if (!/^\d+\.json$/.test(e.name)) continue;
    try { const s = JSON.parse(fs.readFileSync(path.join(CLAUDE, "sessions", e.name), "utf8")); if (s.sessionId && alive(s.pid)) live.push(s); } catch { /* being written */ }
  }
  const cache = readCache("ancestors.json", {});
  const key = (s) => s.pid + ":" + (s.procStart ?? s.startedAt);
  if (live.some((s) => !cache[key(s)])) {
    const parent = new Map();
    const table = process.platform === "win32"
      ? execFileSync("powershell", ["-NoProfile", "-Command", "Get-CimInstance Win32_Process | ForEach-Object { \"$($_.ProcessId) $($_.ParentProcessId)\" }"], { encoding: "utf8", windowsHide: true })
      : execFileSync("ps", ["-axo", "pid=,ppid="], { encoding: "utf8" });
    for (const l of table.split("\n")) { const m = /(\d+)\s+(\d+)/.exec(l); if (m) parent.set(Number(m[1]), Number(m[2])); }
    const next = {};
    for (const s of live) {
      const up = [];
      for (let p = s.pid; p && up.length < 20 && !up.includes(p); p = parent.get(p)) up.push(p);
      next[key(s)] = up;
    }
    writeCache("ancestors.json", next);
    Object.assign(cache, next);
  }
  return live.map((s) => ({ ...s, up: cache[key(s)] ?? [] }));
}

function tail(file, bytes) {
  const fd = fs.openSync(file, "r");
  try {
    const size = fs.fstatSync(fd).size, n = Math.min(size, bytes), buf = Buffer.alloc(n);
    fs.readSync(fd, buf, 0, n, size - n);
    const text = buf.toString("utf8");
    return n < size ? text.slice(text.indexOf("\n") + 1) : text;
  } finally { fs.closeSync(fd); }
}

const INPUT = ["command", "file_path", "notebook_path", "path", "pattern", "query", "url", "code", "description", "prompt", "skill", "message"];
function summary(input) {
  if (!input || typeof input !== "object") return "";
  if (!Object.keys(input).length) return "";
  const k = INPUT.find((x) => typeof input[x] === "string" && input[x]);
  const more = k === "pattern" && input.path ? "  in " + input.path : "";
  return (k ? input[k] : JSON.stringify(input)) + more;
}
const textOf = (c) => (typeof c === "string" ? c : Array.isArray(c) ? c.map((x) => (x.type === "text" ? x.text : x.type === "image" ? "[picture]" : "")).filter(Boolean).join("\n") : "");

function lastStep(file) {
  const lines = tail(file, 96 << 10).trim().split("\n");
  for (let i = lines.length - 1; i >= 0; i--) {
    try {
      const o = JSON.parse(lines[i]);
      if (o.type !== "assistant") continue;
      const c = (o.message?.content ?? []).filter((x) => x.type === "tool_use" || (x.type === "text" && x.text.trim())).pop();
      if (c) return c.type === "text" ? c.text.trim().slice(0, 160) : (typeof c.input?.description === "string" && c.input.description ? c.input.description : c.name + " " + summary(c.input)).trim().slice(0, 160);
    } catch { /* cut line */ }
  }
  return "";
}

function subs(pairs) {
  const sessions = sessionsByShell();
  const out = {};
  for (const pair of pairs) {
    const i = pair.lastIndexOf("="), address = pair.slice(0, i), pid = Number(pair.slice(i + 1));
    const s = sessions.filter((x) => x.up.includes(pid)).sort((a, b) => (b.startedAt ?? 0) - (a.startedAt ?? 0))[0];
    if (!s) continue;
    const found = [];
    for (const project of list(PROJECTS)) {
      const dir = path.join(PROJECTS, project.name, s.sessionId, "subagents");
      const walk = (d, depth) => {
        for (const e of list(d)) {
          const p = path.join(d, e.name);
          if (e.isDirectory()) { if (depth > 0) walk(p, depth - 1); continue; }
          if (!/^agent-.+\.jsonl$/.test(e.name)) continue;
          const st = fs.statSync(p);
          if (Date.now() - st.mtimeMs > 45 * 60000) continue; // finished long ago
          let meta = {};
          try { meta = JSON.parse(fs.readFileSync(p.replace(/\.jsonl$/, ".meta.json"), "utf8")); } catch { /* not written yet */ }
          found.push({ id: e.name.slice(6, -6), file: slash(p), name: meta.description || meta.agentType || "Subagent", type: meta.agentType ?? "", model: meta.model ?? "",
            state: meta.finished ? "done" : s.status !== "busy" && Date.now() - st.mtimeMs > 10 * 60000 ? "stopped" : "working",
            since: Math.round(st.birthtimeMs), last: Math.round(st.mtimeMs) });
        }
      };
      walk(dir, 2);
    }
    found.sort((a, b) => (b.state === "working") - (a.state === "working") || b.last - a.last);
    for (const f of found) if (f.state === "working") try { f.step = lastStep(f.file); } catch { /* being written */ }
    out[address] = found.slice(0, 16);
  }
  return out;
}

function feed(file, seen) {
  const inside = path.resolve(file);
  if (!inside.startsWith(path.resolve(PROJECTS) + path.sep)) throw new Error("not a transcript");
  const size = fs.statSync(inside).size;
  if (Number(seen) === size) return { same: true };
  const steps = [], byId = new Map();
  let tools = 0;
  for (const l of tail(inside, 6 << 20).split("\n")) {
    let o;
    try { o = JSON.parse(l); } catch { continue; }
    if (o.isMeta || (o.type !== "user" && o.type !== "assistant")) continue;
    const at = Date.parse(o.timestamp) || 0, content = o.message?.content;
    if (o.type === "user") {
      if (Array.isArray(content)) for (const c of content) if (c.type === "tool_result") {
        const step = byId.get(c.tool_use_id);
        if (step) { step.out = cut(textOf(c.content).trim(), 4000); step.bad = Boolean(c.is_error); step.done = true; }
      }
      const text = textOf(content).replace(/<system-reminder>[\s\S]*?<\/system-reminder>/g, "").trim();
      if (text) steps.push({ k: steps.length ? "ask" : "task", at, text: cut(text, 8000) });
      continue;
    }
    for (const c of Array.isArray(content) ? content : []) {
      if (c.type === "text" && c.text.trim()) steps.push({ k: "say", at, text: cut(c.text.trim(), 6000) });
      else if (c.type === "tool_use" && c.name === "SubagentHandback") steps.push({ k: "report", at, text: cut(String(c.input?.message ?? ""), 12000) });
      else if (c.type === "tool_use") {
        const step = { k: "tool", at, tool: c.name, text: cut(summary(c.input), 3000), note: typeof c.input?.description === "string" ? c.input.description : "", id: c.id };
        tools++;
        byId.set(c.id, step);
        steps.push(step);
      }
    }
  }
  const first = steps[0]?.k === "task" ? [steps.shift()] : [];
  return { size, tools, steps: [...first, ...steps.slice(-150)], more: Math.max(0, steps.length - 150) };
}

// ---- Files search

async function files(root) {
  const tracked = await git(root, ["ls-files", "-co", "--exclude-standard", "-z"]);
  if (tracked) return { files: tracked.split("\0").filter(Boolean).slice(0, 40000), git: true };
  // Not a repository (a home folder, say): walk it, nearest folders first, within limits.
  const out = [], queue = [""], until = Date.now() + 8000;
  let limited = false;
  for (let i = 0; i < queue.length; i++) {
    if (out.length >= 40000 || Date.now() > until) { limited = true; break; }
    for (const e of list(path.join(root, queue[i]))) {
      const rel = queue[i] ? queue[i] + "/" + e.name : e.name;
      if (e.isDirectory()) { if (!e.name.startsWith(".") && !SKIP.has(e.name)) queue.push(rel); } else if (e.isFile()) out.push(rel);
    }
  }
  return { files: out.slice(0, 40000), limited };
}

const [what, ...args] = process.argv.slice(2);
const jobs = { timeline: () => timeline(args), subs: () => subs(args), feed: () => feed(...args), files: () => files(args[0]) };
Promise.resolve().then(() => jobs[what]()).then(
  (v) => process.stdout.write(JSON.stringify(v)),
  (e) => { process.stderr.write(String(e?.message ?? e)); process.exitCode = 1; });
