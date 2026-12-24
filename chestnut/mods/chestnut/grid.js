// The Beads page: which task touched which file.
//   left     the repository's files, folders fold and unfold
//   top      the tasks (Beads tracker) or commits, unfinished first, then newest
//   dots     a task meets a file it changed; a folded folder's dot stands for the files inside it
// Click a dot, or a task: the files it changed and the diff open below. Click a file: only the
// tasks that touched it. Only the rows and columns on screen are drawn, so it scrolls itself
// (wheel; Shift+wheel or the bars sideways): list rows can't hold clickable dots.

import { div, svg } from "gpui-kit";
import { v_flex, h_flex, InputState, Input, Scrollbar } from "gpui-base";
import { theme, window, settings, shared, setShared, checking } from "herdr";
import { L, ICON, alpha, button, iconButton, view } from "./kit.js";
import { helper } from "./helper.js";
import { diffView, firstLine } from "./diff.js";
import { colorBeads, STATUS, statusColor, base, itemColor, beadItems, order, loadDiff, goToFile } from "./changes.js";

const ROW = 26, COL = 104, TREE = 300, HEAD = 80;
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const dayOf = (ms) => { const d = new Date(ms); return `${MONTHS[d.getMonth()]} ${d.getDate()}`; };
const clamp = (n, max) => Math.max(0, Math.min(n, Math.max(0, max)));
const zoom = () => Number(settings()?.zoom) || 1;

export default class Grid {
  init(_props, cx) {
    this.data = null; this.error = null; this.at = 0;
    this.lists = {};          // repo id -> its files now
    this.open = {};           // repo id -> Set of unfolded folders
    this.x = 0; this.y = 0;   // how far it's scrolled, in px
    this.w = 900; this.h = 500; // the dots' area
    this.query = "";
    this.only = null;         // a file: show only the tasks that touched it
    this.sel = null;          // { item, under } the task shown below (under: only files in this folder)
    this.file = null; this.rows = null;
    this.input = InputState.new({ placeholder: "Find a file" });
    this.input.on("change", (_e, cx) => { this.query = this.input.value(); this.y = 0; cx.notify(); });
    if (checking()) return;
    if (view() === "beads") this.load(cx);
    cx.timer.every(1000, (cx) => {
      if (view() !== "beads" || window()?.visible === false) return;
      this.jump(cx);
      if (Date.now() - this.at > 60000) this.load(cx);
    });
  }

  close() { this.input?.release(); }

  load(cx) {
    if (this.loading) return;
    this.loading = true;
    cx.notify();
    cx.spawn(async (cx) => {
      try {
        const data = await helper(["timeline", ...(shared("chestnut.repos") ?? [])], 180000);
        this.data = colorBeads(data);
        this.error = null;
        const repo = this.repo();
        if (repo) await this.loadFiles(repo);
        if (this.sel) { // the same task again, with what changed since
          const still = this.items(repo).find((x) => x.id === this.sel.item.id);
          if (still) this.sel = { ...this.sel, item: still };
        }
      } catch (e) { this.error = String(e?.message ?? e); }
      finally { this.loading = false; this.at = Date.now(); this.key = null; cx.notify(); }
    });
  }

  async loadFiles(repo) {
    try { this.lists[repo.id] = (await helper(["files", repo.path])).files; } catch { this.lists[repo.id] ??= []; }
  }

  // "chestnut.beads:<bead>" shows that bead.
  jump(cx) {
    const ask = shared("chestnut.bdPick");
    if (!ask || ask.at === this.jumped || !this.data) return;
    this.jumped = ask.at;
    const b = Date.now() - ask.at < 30000 && this.data.beads.find((x) => x.id === ask.id);
    if (!b) return;
    setShared("chestnut.bdMode", "beads");
    this.only = null;
    this.setRepo(b.repo, cx);
    const i = this.items(this.repo()).findIndex((x) => x.id === "bead:" + b.id);
    if (i < 0) return;
    this.x = Math.max(0, i * COL - COL * 2);
    this.choose(this.items(this.repo())[i], null, null, cx);
  }

  repo() {
    const all = this.data?.repos ?? [];
    return all.find((r) => r.id === shared("chestnut.bdRepo")) ?? all.find((r) => r.beads) ?? all[0] ?? null;
  }

  setRepo(id, cx) {
    if (this.repo()?.id !== id) { setShared("chestnut.bdRepo", id); this.sel = null; this.only = null; this.x = this.y = 0; }
    const repo = this.data.repos.find((r) => r.id === id);
    if (repo && !this.lists[id]) cx.spawn(async (cx) => { await this.loadFiles(repo); this.key = null; cx.notify(); });
    this.key = null;
    cx.notify();
  }

  mode() { return shared("chestnut.bdMode") === "commits" ? "commits" : "beads"; }
  items(repo) { return this.mode() === "beads" ? beadItems(this.data, repo.id) : this.data.items.filter((x) => x.repo === repo.id); }

  // The columns, the rows of the tree, and each column's dots by row.
  build(repo) {
    const open = (this.open[repo.id] ??= new Set()), touchedOnly = shared("chestnut.bdTouched") === true;
    const key = [repo.id, this.mode(), this.at, touchedOnly, this.query, this.only, [...open].join("|")].join("\n");
    if (this.key === key) return this.built;
    let cols = this.items(repo);
    const now = this.lists[repo.id] ?? [], here = new Set(now), touched = new Set();
    for (const c of cols) for (const f of c.files) touched.add(f[0]);
    this.touchedSet = touched;
    if (this.only) cols = cols.filter((c) => c.files.some((f) => f[0] === this.only));
    const words = this.query.toLowerCase().split(/\s+/).filter(Boolean);
    let paths = touchedOnly ? [...touched] : [...new Set([...now, ...touched])];
    if (words.length) paths = paths.filter((p) => { const s = p.toLowerCase(); return words.every((w) => s.includes(w)); });

    const root = { dirs: new Map(), files: [], n: 0 };
    for (const p of paths) {
      const parts = p.split("/"), name = parts.pop();
      let node = root, at = "";
      for (const d of parts) {
        at = at ? at + "/" + d : d;
        if (!node.dirs.has(d)) node.dirs.set(d, { name: d, k: d.toLowerCase(), path: at, dirs: new Map(), files: [], n: 0 });
        node = node.dirs.get(d);
        node.n++;
      }
      node.files.push({ name, k: name.toLowerCase(), path: p });
    }
    const rows = [], index = new Map();
    const add = (row) => { index.set(row.path, rows.length); rows.push(row); };
    const walk = (node, depth) => {
      for (const d of [...node.dirs.values()].sort((a, b) => order(a.k, b.k))) {
        const unfolded = words.length > 0 || open.has(d.path);
        add({ dir: true, name: d.name, path: d.path, depth, n: d.n, unfolded });
        if (unfolded) walk(d, depth + 1);
      }
      for (const f of node.files.sort((a, b) => order(a.k, b.k))) add({ name: f.name, path: f.path, depth, gone: !here.has(f.path) });
    };
    walk(root, 0);

    // Each change lands on its file's row, or on the nearest folded folder above it.
    const dots = cols.map((c) => {
      const map = new Map();
      for (const f of c.files) {
        let p = f[0], i = index.get(p);
        while (i === undefined && p.includes("/")) { p = p.slice(0, p.lastIndexOf("/")); i = index.get(p); if (i !== undefined && rows[i].unfolded) i = -1; }
        if (i === undefined || i < 0) continue;
        const d = map.get(i) ?? { n: 0, add: 0, del: 0 };
        d.n++; d.add += f[1]; d.del += f[2];
        map.set(i, d);
      }
      return { map, first: Math.min(...map.keys()), last: Math.max(...map.keys()) };
    });
    this.key = key;
    return (this.built = { cols, rows, dots, index });
  }

  // Shows a task below. path: the file that was clicked; under: the folder that was.
  choose(item, path, under, cx) {
    this.sel = { item, under };
    this.keep = { path: path ?? under, until: Date.now() + 800 }; // the panel opens over the rows: keep this one in sight
    this.pick(path ?? this.listed()[0]?.[0] ?? null, cx);
  }
  listed() {
    const { item, under } = this.sel;
    return under ? item.files.filter((f) => f[0].startsWith(under + "/")) : item.files;
  }
  pick(path, cx) {
    const { item } = this.sel, mine = (this.want = {});
    this.file = path; this.rows = path ? null : [];
    cx.notify();
    if (path) cx.spawn(async (cx) => {
      const rows = await loadDiff(item, this.data.repos.find((r) => r.id === item.repo), path);
      if (this.want !== mine) return;
      this.rows = rows;
      cx.notify();
    });
  }

  toggle(repo, path, cx) {
    const s = this.open[repo.id];
    if (s.has(path)) s.delete(path); else s.add(path);
    cx.notify();
  }
  foldAll(repo, fold, cx) {
    const s = (this.open[repo.id] = new Set());
    if (!fold) for (const p of [...(this.lists[repo.id] ?? []), ...this.items(repo).flatMap((c) => c.files.map((f) => f[0]))]) {
      // Unfolds the way to every file a task touched, and leaves the rest folded.
      if (!this.touchedSet?.has(p)) continue;
      for (let i = p.lastIndexOf("/"); i > 0; i = p.lastIndexOf("/", i - 1)) s.add(p.slice(0, i));
    }
    this.y = 0;
    cx.notify();
  }

  segment(id, on, label, tip, action) {
    return div().id(id).h(24).px(10).flex().items_center().rounded(7).text_size(12).cursor_pointer().tooltip(tip)
      .when(on, (el) => el.bg(L.raised).text_color(L.cocoa).font_semibold()).when(!on, (el) => el.text_color(L.muted))
      .on_click(action).child(label);
  }
  chip(id, label, on, action, icon) {
    return h_flex().id(id).h(26).px(10).gap(6).items_center().rounded(8).flex_none().text_size(12).cursor_pointer()
      .bg(on ? L.raised : L.card).border_1().border_color(on ? L.brownSoft : L.line).text_color(on ? L.cocoa : L.muted)
      .hover((s) => s.bg(L.raised)).on_click(action).when(Boolean(icon), (el) => el.child(svg(ICON(icon)).size(12))).child(label);
  }

  bar(repo) {
    const beads = this.mode() === "beads", touched = shared("chestnut.bdTouched") === true;
    const setMode = (m) => (_e, cx) => { setShared("chestnut.bdMode", m); this.sel = null; this.x = 0; cx.notify(); };
    return h_flex().flex_none().gap(8).items_center()
      .child(h_flex().flex_none().p(2).gap(2).rounded(9).bg(alpha(L.sand, "99")).border_1().border_color(L.rimSoft)
        .child(this.segment("bd-beads", beads, "Tasks", "A column per task in the Beads tracker", setMode("beads")))
        .child(this.segment("bd-commits", !beads, "Commits", "A column per commit", setMode("commits"))))
      .child(h_flex().id("bd-repos").flex_1().min_w(0).gap(6).items_center().flex_wrap()
        .children((this.data?.repos ?? []).map((r) => this.chip(`bd-repo-${r.id}`, r.name, repo?.id === r.id, (_e, cx) => this.setRepo(r.id, cx), "git")))
        .when(Boolean(this.only), (el) => el.child(this.chip("bd-only", `Only ${beads ? "tasks" : "commits"} that touched ${base(this.only ?? "")}`, true, (_e, cx) => { this.only = null; this.x = 0; cx.notify(); }, "x"))))
      .child(this.chip("bd-touched", "Changed files only", touched, (_e, cx) => { setShared("chestnut.bdTouched", !touched); this.y = 0; cx.notify(); }, touched ? "check" : null))
      .child(button("bd-refresh", this.loading ? "Reading…" : "Refresh", "soft", (_e, cx) => this.load(cx), { h: 28, size: 11.5 }));
  }

  // A scroll bar for one direction: press or drag on it.
  track(id, across, size, total, value, set) {
    if (total <= size + 1) return div();
    const thumb = Math.max(28, (size * size) / total), at = (value / (total - size)) * (size - thumb);
    const move = (e, cx) => {
      const p = e.local_position;
      if (!p) return;
      set(clamp((((across ? p.x : p.y) / zoom() - thumb / 2) / (size - thumb)) * (total - size), total - size));
      cx.notify();
    };
    const bar = div().absolute().rounded(4).bg(alpha(L.muted, "66"));
    return (across ? div().absolute().left(0).right(0).bottom(0).h(10) : div().absolute().top(0).bottom(0).right(0).w(10))
      .id(id).cursor_pointer().on_mouse_down("left", (e, cx) => { cx.stop_propagation(); move(e, cx); })
      .on_mouse_move((e, cx) => { if (e.pressed_button === "left") move(e, cx); })
      .child(across ? bar.left(at).w(thumb).top(2).h(6) : bar.top(at).h(thumb).left(2).w(6));
  }

  head(t, c, i, left) {
    const on = this.sel?.item.id === c.id, color = itemColor(c), st = c.issue?.status;
    return v_flex().id(`bdh-${c.id}`).absolute().left(left).top(0).w(COL).h(HEAD).px(6).py(5).gap(2).overflow_hidden().cursor_pointer()
      .rounded_t(8).when(on, (el) => el.bg(alpha(color, "2e"))).hover((s) => s.bg(alpha(color, "22")))
      .tooltip([c.subject, c.issue ? `${c.short} · ${STATUS[st] ?? st} · ${c.commits.length} commit${c.commits.length === 1 ? "" : "s"}` : c.short, `${c.count} file${c.count === 1 ? "" : "s"} · +${c.add} −${c.del}`].filter(Boolean).join("\n"))
      .on_click((_e, cx) => this.choose(c, null, null, cx))
      .child(h_flex().gap(5).items_center().flex_none().text_size(10).text_color(L.dim)
        .child(div().size(8).flex_none().rounded_full().when(Boolean(st) && st !== "closed", (el) => el.border_2().border_color(statusColor(t, st))).when(!st || st === "closed", (el) => el.bg(color)))
        .child(div().flex_1().min_w(0).truncate().child(c.kind === "open" ? "now" : st && st !== "closed" ? STATUS[st] ?? st : dayOf(c.at))))
      .child(div().w_full().h(36).flex_none().overflow_hidden().text_size(11).font_semibold().text_color(L.cocoa).child(c.subject))
      .child(div().w_full().truncate().text_size(10).text_color(L.dim).child(c.short ?? c.refs));
  }

  treeRow(repo, r, top) {
    const on = !r.dir && this.file === r.path && Boolean(this.sel), lit = this.only === r.path;
    return h_flex().id(`bdr-${r.path}`).absolute().left(0).right(8).top(top).h(ROW).pl(6 + Math.min(r.depth, 10) * 14).pr(6).gap(5).items_center().rounded(6).cursor_pointer()
      .when(on || lit, (el) => el.bg(L.raised)).hover((s) => s.bg(alpha(L.pink, "1f")))
      .tooltip(r.dir ? `${r.path} · ${r.n} files` : r.gone ? `${r.path}\nDeleted or moved since` : `${r.path}\nClick: only the tasks that touched it`)
      .on_click((_e, cx) => { if (r.dir) this.toggle(repo, r.path, cx); else { this.only = lit ? null : r.path; this.x = 0; cx.notify(); } })
      .child(r.dir ? svg(ICON(r.unfolded ? "chevron-down" : "chevron-right")).size(12).flex_none().text_color(L.dim) : svg(ICON("file-text")).size(12).flex_none().text_color(L.dim))
      .child(div().flex_1().min_w(0).truncate().text_size(12).text_color(r.gone ? L.dim : r.dir ? L.cocoa : L.muted).when(Boolean(r.dir), (el) => el.font_medium()).child(r.name))
      .when(Boolean(r.dir) && !r.unfolded, (el) => el.child(div().flex_none().text_size(10).text_color(L.dim).child(String(r.n))));
  }

  dot(c, r, d, left, top) {
    const color = itemColor(c), on = this.sel?.item.id === c.id && (r.dir ? this.sel.under === r.path : this.file === r.path && !this.sel.under);
    const size = r.dir ? (d.n > 99 ? 20 : d.n > 9 ? 17 : 14) : Math.min(12, 7 + Math.floor(Math.log10(1 + d.add + d.del) * 1.6));
    const halo = Math.round(size * (on ? 3 : 2.3)); // a soft light in the dot's own colour (box shadows are grey only)
    return div().id(`bdd-${c.id}-${r.path}`).absolute().left(left + COL / 2 - 17).top(top).w(34).h(ROW).flex().items_center().justify_center().cursor_pointer().rounded(8)
      .hover((s) => s.bg(alpha(color, "44")))
      .tooltip(`${r.path}${r.dir ? ` · ${d.n} file${d.n === 1 ? "" : "s"}` : ""}\n${c.subject}\n+${d.add} −${d.del}`)
      .on_click((_e, cx) => (r.dir ? this.choose(c, null, r.path, cx) : this.choose(c, r.path, null, cx)))
      .child(svg(ICON("glow")).absolute().left(17 - halo / 2).top((ROW - halo) / 2).size(halo).text_color(color))
      .child(div().size(size).flex_none().relative().rounded_full().flex().items_center().justify_center().bg(color).border_1().border_color(on ? L.cocoa : color)
        .when(Boolean(r.dir), (el) => el.text_size(d.n > 99 ? 8 : 9).font_semibold().text_color("#2a1a14").child(String(d.n))));
  }

  // The files a task changed, and the diff of the one you pick.
  detail(t) {
    const { item: x, under } = this.sel, repo = this.data.repos.find((r) => r.id === x.repo), files = this.listed().slice(0, 400), c = itemColor(x);
    const facts = x.issue ? [x.short, STATUS[x.issue.status] ?? x.issue.status, `${x.commits.length} commit${x.commits.length === 1 ? "" : "s"}`] : [x.short, x.kind === "open" ? null : dayOf(x.at), x.who, x.task ? this.data.tasks[x.task]?.title : null];
    const go = (p, inFiles) => (_e, cx) => goToFile(cx, x, repo, p, p === this.file && this.rows ? firstLine(this.rows) : null, inFiles);
    return v_flex().h_full().min_h(0).rounded(12).overflow_hidden().bg(L.card).border_1().border_color(L.line)
      .child(h_flex().h(38).flex_none().px(12).gap(9).items_center().border_b(1).border_color(L.line)
        .child(div().size(11).flex_none().rounded_full().bg(c))
        .child(div().min_w(0).truncate().text_size(13).font_semibold().text_color(L.cocoa).child(x.subject))
        .child(div().flex_none().text_size(11).text_color(L.dim).child(facts.filter(Boolean).join(" · ")))
        .child(div().flex_1())
        .when(Boolean(under), (el) => el.child(button("bd-all", `Show all ${x.count} files`, "soft", (_e, cx) => { this.sel = { item: x, under: null }; cx.notify(); }, { h: 24, size: 11 })))
        .child(iconButton("bd-close", "x", (_e, cx) => { this.sel = null; this.file = null; cx.notify(); }, { size: 24, tip: "Close" })))
      .child(h_flex().flex_1().min_h(0).items_stretch()
        .child(v_flex().w(390).flex_none().h_full().border_r(1).border_color(L.line)
          .child(h_flex().h(28).flex_none().px(12).gap(7).items_center().text_size(11.5).text_color(L.muted)
            .child(div().min_w(0).truncate().child(`${files.length} file${files.length === 1 ? "" : "s"} changed${under ? ` in ${under}` : ""}`)))
          .child(div().flex_1().min_h(0).relative()
            .child(v_flex().id("bd-files").absolute().inset_0().overflow_y_scroll().px(6).pb(6)
              .when(!files.length, (el) => el.child(div().p(8).text_size(12).text_color(L.dim).child(x.issue ? "No commits for this task yet" : "No files")))
              .children(files.map(([p, add, del, fresh]) => {
                const on = p === this.file;
                return h_flex().id(`bdf-${p}`).h(28).flex_none().px(8).gap(7).items_center().rounded(7).cursor_pointer().tooltip(p)
                  .when(on, (el) => el.bg(L.raised)).hover((s) => s.bg(alpha(L.pink, "1f"))).on_click((_e, cx) => this.pick(p, cx))
                  .child(div().flex_1().min_w(0).truncate().text_size(12).text_color(L.cocoa).child(base(p)))
                  .child(div().flex_none().text_size(11).text_color(t.done).child(fresh ? "new" : `+${add}`))
                  .when(!fresh, (el) => el.child(div().flex_none().text_size(11).text_color(t.blocked).child(`−${del}`)))
                  .child(button(`bdo-${p}`, "Open", "soft", go(p, false), { h: 21, px: 7, size: 10.5, tip: "Open the file as it is now" }))
                  .child(button(`bdg-${p}`, "In Files", "ghost", go(p, true), { h: 21, px: 5, size: 10.5, tip: "Go to it in the Files panel" }));
              })))
            .child(Scrollbar.vertical("bd-files").absolute().inset_0())))
        .child(v_flex().flex_1().min_w(0).h_full()
          .when(Boolean(this.file), (el) => el.child(div().h(28).flex_none().px(12).flex().items_center().truncate().text_size(11.5).text_color(L.muted).child(this.file ?? "")))
          .when(this.rows === null, (el) => el.child(div().p(14).text_size(12).text_color(L.dim).child("Loading the diff…")))
          .when(Boolean(this.rows?.length), (el) => el.child(diffView("bd-diff", this.rows)))));
  }

  grid(t, repo) {
    const { cols, rows, dots, index } = this.build(repo);
    const W = cols.length * COL, H = rows.length * ROW, seenW = Math.max(50, this.w - 12), seenH = Math.max(50, this.h - 12);
    const kept = this.keep?.path && Date.now() < this.keep.until ? index.get(this.keep.path) : undefined;
    if (kept !== undefined) this.y = Math.min(kept * ROW, Math.max(this.y, (kept + 2) * ROW - seenH));
    this.x = clamp(this.x, W - seenW); this.y = clamp(this.y, H - seenH);
    const c0 = Math.floor(this.x / COL), c1 = Math.min(cols.length, Math.ceil((this.x + this.w) / COL));
    const r0 = Math.floor(this.y / ROW), r1 = Math.min(rows.length, Math.ceil((this.y + this.h) / ROW));
    const X = (i) => i * COL - this.x, Y = (i) => i * ROW - this.y;
    const heads = [], strings = [], beads = [], lines = [], names = [], ends = new Map();
    for (let i = c0; i < c1; i++) {
      const c = cols[i], d = dots[i], on = this.sel?.item.id === c.id, color = itemColor(c);
      heads.push(this.head(t, c, i, X(i)));
      if (on) strings.push(div().absolute().left(X(i)).top(0).bottom(0).w(COL).bg(alpha(color, "16")));
      if (d.map.size) { // the string its dots hang on, from the task down to its last file
        const end = Math.min(this.h, Y(d.last) + ROW / 2);
        if (end > 0) strings.push(div().absolute().left(X(i) + COL / 2 - 1).top(0).h(end).w(2).bg(alpha(color, on ? "cc" : "55")));
      }
      for (const [r, x] of d.map) if (r >= r0 && r < r1) { ends.set(r, X(i) + COL / 2); beads.push(this.dot(c, rows[r], x, X(i), Y(r))); }
    }
    for (let r = r0; r < r1; r++) {
      names.push(this.treeRow(repo, rows[r], Y(r)));
      if (ends.has(r)) lines.push(div().absolute().left(0).top(Y(r) + ROW / 2).h(1).w(Math.max(0, ends.get(r))).bg(alpha(L.muted, "3a")));
    }
    const wheel = (e, cx) => {
      const z = zoom(), side = e.modifiers?.shift && !e.delta.x;
      const dx = (side ? e.delta.y : e.delta.x) / z, dy = side ? 0 : e.delta.y / z;
      const nx = clamp(this.x - dx, W - seenW), ny = clamp(this.y - dy, H - seenH);
      if (nx === this.x && ny === this.y) return;
      this.x = nx; this.y = ny;
      cx.notify();
    };
    const none = this.mode() === "beads" ? "No tasks here yet. Agents add them with bd create." : "No commits here.";
    return v_flex().size_full().min_h(0).rounded(12).overflow_hidden().bg(L.card).border_1().border_color(L.line)
      .on_scroll_wheel(wheel)
      .child(h_flex().h(HEAD).flex_none().border_b(1).border_color(L.line)
        .child(v_flex().w(TREE).h_full().flex_none().px(10).py(8).justify_between().border_r(1).border_color(L.line)
          .child(h_flex().h(28).px(9).gap(7).items_center().rounded(8).bg(alpha(L.sand, "99")).border_1().border_color(L.line)
            .child(svg(ICON("search")).size(13).flex_none().text_color(L.dim))
            .child(Input.new(this.input).flex_1().h_full().items_center().text_size(12).text_color(L.cocoa))
            .when(Boolean(this.query), (el) => el.child(iconButton("bd-clear", "x", (_e, cx) => { this.input.set_value(""); this.query = ""; cx.notify(); }, { size: 20, icon: 11 }))))
          .child(h_flex().gap(4).items_center().text_size(11).text_color(L.dim)
            .child(div().flex_1().min_w(0).truncate().child(`${repo.name} · ${this.lists[repo.id]?.length ?? "…"} files`))
            .child(iconButton("bd-unfold", "unfold-all", (_e, cx) => this.foldAll(repo, false, cx), { size: 22, icon: 13, tip: "Unfold to every changed file" }))
            .child(iconButton("bd-fold", "fold-all", (_e, cx) => this.foldAll(repo, true, cx), { size: 22, icon: 13, tip: "Fold all folders" }))))
        .child(div().flex_1().min_w(0).h_full().relative().overflow_hidden().children(heads)))
      .child(h_flex().flex_1().min_h(0).items_stretch()
        .child(div().w(TREE).h_full().flex_none().relative().overflow_hidden().border_r(1).border_color(L.line).children(names)
          .when(!rows.length, (el) => el.child(div().p(14).text_size(12).text_color(L.dim).child(this.lists[repo.id] ? "No files match" : "Reading the files…"))))
        .child(div().id("bd-area").flex_1().min_w(0).h_full().relative().overflow_hidden()
          .on_size_change((s, cx) => { const z = zoom(), w = s.width / z, h = s.height / z; if (Math.abs(w - this.w) > 1 || Math.abs(h - this.h) > 1) { this.w = w; this.h = h; cx.notify(); } })
          .children(strings).children(lines).children(beads)
          .when(!cols.length, (el) => el.child(div().p(16).text_size(12.5).text_color(L.dim).child(none)))
          .child(this.track("bd-v", false, seenH, H, this.y, (n) => { this.y = n; }))
          .child(this.track("bd-h", true, seenW, W, this.x, (n) => { this.x = n; }))));
  }

  render() {
    const t = theme(), repo = this.repo();
    const note = this.error || (!this.data ? "Finding your code. The first time takes a few seconds…" : "No git repositories found. Add one with + in Timeline.");
    return v_flex().size_full().min_h(0).p(14).gap(12).text_color(L.cocoa)
      .child(this.bar(repo))
      .when(!repo, (el) => el.child(div().p(16).text_size(12.5).text_color(this.error ? t.blocked : L.dim).child(note)))
      .when(Boolean(repo), (el) => el.child(div().flex_1().min_h(0).child(this.grid(t, repo))))
      .when(Boolean(repo && this.sel), (el) => el.child(div().h("45%").flex_none().child(this.detail(t))));
  }
}
