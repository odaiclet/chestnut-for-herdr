// The Timeline: your code as beads on a string, newest first.
//   Commits   one bead per commit, plus one per checkout with uncommitted work
//   Beads     one bead per issue of the Beads tracker (bd), with the commits made for it
// Commits of one bead (or, without one, of one Claude Code session) share a colour. Click a bead: the files it touched, and the diff of the one you
// pick. Open shows that file (review.js); In Files goes to it in the Files panel.
// helper.cjs finds the repositories, commits and tasks; git gives each diff when you ask for it.

import { div, svg } from "gpui-kit";
import { v_flex, h_flex, InputState, Input, Scrollbar, VirtualListScrollHandle, v_virtual_list } from "gpui-base";
import { theme, window, shared, setShared, pickFolder, checking } from "herdr";
import { L, ICON, alpha, button, iconButton, view } from "./kit.js";
import { helper } from "./helper.js";
import { diffView, firstLine } from "./diff.js";
import { colorBeads, STATUS, statusColor, base, itemColor, beadItems, loadDiff, goToFile } from "./changes.js";

const ROW = 82, DAY = 32;

const dayOf = (ms) => { const d = new Date(ms); d.setHours(0, 0, 0, 0); return d.getTime(); };
const two = (n) => String(n).padStart(2, "0");
const clock = (ms) => { const d = new Date(ms); return `${two(d.getHours())}:${two(d.getMinutes())}`; };
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
function dayName(ms) {
  const d = new Date(ms), ago = Math.round((dayOf(Date.now()) - ms) / 86400000);
  const date = `${MONTHS[d.getMonth()]} ${d.getDate()}`;
  return ago === 0 ? `Today · ${date}` : ago === 1 ? `Yesterday · ${date}` : `${DAYS[d.getDay()]} · ${date}`;
}

export default class Timeline {
  init(_props, cx) {
    this.data = null; this.error = null; this.at = 0;
    this.query = "";
    this.sel = null;    // the bead shown
    this.file = null;   // the file whose diff shows
    this.rows = null;   // that diff (null: loading)
    this.input = InputState.new({ placeholder: "Find a commit, bead or file" });
    this.scroll = VirtualListScrollHandle.new();
    this.input.on("change", (_e, cx) => { this.query = this.input.value(); cx.notify(); });
    if (checking()) return;
    this.load(cx);
    cx.timer.every(2000, (cx) => {
      if (view() !== "timeline" || window()?.visible === false) return;
      this.jump(cx);
      if (Date.now() - this.at > 60000) this.load(cx);
    });
  }

  close() { this.input?.release(); this.scroll?.release(); }

  load(cx) {
    if (this.loading) return;
    this.loading = true;
    cx.notify();
    cx.spawn(async (cx) => {
      try {
        this.data = colorBeads(await helper(["timeline", ...(shared("chestnut.repos") ?? [])], 180000));
        this.error = null;
        this.listKey = null;
        // Keep the bead you're on; its files may have changed (uncommitted work).
        const list = this.list().items, still = this.sel && list.find((x) => x.id === this.sel.id);
        if (!still) { if (list[0]) this.choose(list[0], cx); }
        else {
          const moved = JSON.stringify(still.files) !== JSON.stringify(this.sel.files);
          this.sel = still;
          if (moved) this.pick(still.files.some((f) => f[0] === this.file) ? this.file : still.files[0]?.[0], cx);
        }
      } catch (e) { this.error = String(e?.message ?? e); }
      finally { this.loading = false; this.at = Date.now(); cx.notify(); }
    });
  }

  // "chestnut.timeline:<commit>" asks for a commit by its id (or the start of it).
  jump(cx) {
    const ask = shared("chestnut.tlPick");
    if (!ask || ask.at === this.jumped || !this.data) return;
    this.jumped = ask.at;
    if (Date.now() - ask.at > 30000) return;
    if (this.data.beads.some((b) => b.id === ask.id)) { this.showBead(ask.id, cx); return; }
    const x = /^[0-9a-f]{4,40}$/i.test(ask.id) ? this.data.items.find((i) => i.kind === "commit" && i.id.startsWith(ask.id.toLowerCase())) : null;
    if (!x) return;
    setShared("chestnut.tlMode", "commits");
    setShared("chestnut.tlRepo", null);
    this.query = ""; this.input.set_value("");
    this.choose(x, cx);
    this.goal = x.id; // render scrolls to it
  }

  showBead(id, cx) {
    setShared("chestnut.tlMode", "beads");
    setShared("chestnut.tlRepo", null);
    this.query = ""; this.input.set_value("");
    this.listKey = null;
    const x = this.list().items.find((i) => i.id === "bead:" + id);
    if (x) { this.choose(x, cx); this.goal = x.id; }
  }

  repoOf(item) { return this.data.repos.find((r) => r.id === item.repo); }

  // The beads to show, and the rows of the list (day names between them).
  list() {
    const mode = shared("chestnut.tlMode") === "beads" ? "beads" : "commits", repo = shared("chestnut.tlRepo") ?? null;
    const key = `${this.at}|${mode}|${repo}|${this.query}`;
    if (this.listKey === key) return this.shown;
    const { items: all, tasks, repos } = this.data;
    let items = repos.some((r) => r.id === repo) ? all.filter((x) => x.repo === repo) : all;
    if (mode === "beads") items = beadItems(this.data, repos.some((r) => r.id === repo) ? repo : null);
    const words = this.query.toLowerCase().split(/\s+/).filter(Boolean);
    if (words.length) items = items.filter((x) => {
      x.find ??= [x.subject, x.body, x.short, x.task ? (tasks[x.task]?.title ?? "") + " " + x.task : "", ...(x.commits ?? []).map((c) => c.subject + " " + c.short), ...x.files.map((f) => f[0])].join("\n").toLowerCase();
      return words.every((w) => x.find.includes(w));
    });
    const rows = [];
    let day = null;
    for (const x of items) {
      const d = x.kind === "open" ? "open" : x.issue && x.issue.status !== "closed" ? "todo" : dayOf(x.at);
      if (d !== day) { rows.push({ day: d, id: `day:${d}` }); day = d; }
      rows.push(x);
    }
    this.listKey = key;
    return (this.shown = { items, rows, sizes: rows.map((r) => (r.day != null ? DAY : ROW)) });
  }

  choose(item, cx) {
    this.sel = item;
    this.more = false;
    this.pick(item.files[0]?.[0] ?? null, cx);
  }

  // Loads the diff of one file of the shown bead.
  pick(path, cx) {
    const item = this.sel, mine = (this.want = {});
    this.file = path; this.rows = path ? null : [];
    cx.notify();
    if (path) cx.spawn(async (cx) => {
      const rows = await loadDiff(item, this.repoOf(item), path);
      if (this.want !== mine) return;
      this.rows = rows;
      cx.notify();
    });
  }

  goToFile(path, inFiles, cx) {
    goToFile(cx, this.sel, this.repoOf(this.sel), path, path === this.file && this.rows ? firstLine(this.rows) : null, inFiles);
  }

  chip(id, label, on, action, c) {
    return h_flex().id(id).h(26).px(10).gap(6).items_center().rounded(8).flex_none().text_size(12).cursor_pointer()
      .bg(on ? L.raised : L.card).border_1().border_color(on ? L.brownSoft : L.line).text_color(on ? L.cocoa : L.muted)
      .hover((s) => s.bg(L.raised)).on_click(action).when(Boolean(c), (el) => el.child(svg(ICON(c)).size(12))).child(label);
  }

  bar() {
    const repos = this.data?.repos ?? [], repo = repos.some((r) => r.id === shared("chestnut.tlRepo")) ? shared("chestnut.tlRepo") : null, beads = shared("chestnut.tlMode") === "beads";
    return h_flex().flex_none().gap(8).items_center()
      .child(h_flex().flex_none().p(2).gap(2).rounded(9).bg(alpha(L.sand, "99")).border_1().border_color(L.rimSoft)
        .children([["commits", "Commits"], ["beads", "Beads"]].map(([id, label]) => {
          const on = (id === "beads") === beads;
          return div().id(`tl-${id}`).h(24).px(10).flex().items_center().rounded(7).text_size(12).cursor_pointer()
            .when(on, (el) => el.bg(L.raised).text_color(L.cocoa).font_semibold()).when(!on, (el) => el.text_color(L.muted))
            .tooltip(id === "beads" ? "The Beads tracker: one bead per task, with its commits" : "One bead per commit")
            .on_click((_e, cx) => { setShared("chestnut.tlMode", id); this.sel = null; cx.notify(); }).child(label);
        })))
      .child(h_flex().id("tl-repos").flex_1().min_w(0).gap(6).items_center().flex_wrap()
        .child(this.chip("tl-all", "All code", !repo, () => setShared("chestnut.tlRepo", null)))
        .children(repos.map((r) => this.chip(`tl-repo-${r.id}`, r.name, repo === r.id, () => setShared("chestnut.tlRepo", r.id), "git")))
        .child(iconButton("tl-add", "plus", (_e, cx) => cx.spawn(async (cx) => {
          const f = await pickFolder({ prompt: "Add this repository" });
          if (!f) return;
          setShared("chestnut.repos", [...new Set([...(shared("chestnut.repos") ?? []), f])]);
          this.load(cx);
        }), { size: 26, tip: "Add a repository from another folder" })))
      .child(h_flex().w(250).h(28).flex_none().px(9).gap(7).items_center().rounded(8).bg(L.card).border_1().border_color(L.line)
        .child(svg(ICON("search")).size(13).flex_none().text_color(L.dim))
        .child(Input.new(this.input).flex_1().h_full().items_center().text_size(12).text_color(L.cocoa)))
      .child(button("tl-refresh", this.loading ? "Reading…" : "Refresh", "soft", (_e, cx) => this.load(cx), { h: 28, size: 11.5 }));
  }

  // One row of the string. No handlers here: the list's on_item_click gets the bead's id.
  bead(t, x) {
    const string = div().absolute().left(18).top(0).bottom(0).w(2).bg(L.line);
    if (x.day != null) return h_flex().w_full().h(DAY).relative().items_center().child(string)
      .child(div().pl(42).text_size(11).font_semibold().text_color(L.muted).child(x.day === "open" ? "Now" : x.day === "todo" ? "Not finished" : dayName(x.day)));
    const c = itemColor(x), on = this.sel?.id === x.id, size = x.count > 20 ? 18 : x.count > 5 ? 15 : 12;
    const names = x.files.slice(0, 3).map((f) => base(f[0])).join(", ") + (x.count > 3 ? ` +${x.count - 3}` : "");
    const task = x.kind !== "task" && x.task ? this.data.tasks[x.task].title : null, st = x.issue?.status;
    return h_flex().w_full().h(ROW).relative().pl(42).pr(10).cursor_pointer().child(string)
      .child(div().absolute().left(19 - size / 2).top(20 - size / 2).size(size).rounded_full().border_2().border_color(c).bg(x.merge || x.kind === "open" || (st && st !== "closed") ? L.panelSolid : c))
      .child(v_flex().flex_1().min_w(0).h(ROW - 6).px(10).py(6).gap(2).rounded(10)
        .when(on, (el) => el.bg(L.raised).border_1().border_color(c)).when(!on, (el) => el.border_1().border_color("#00000000"))
        .child(h_flex().gap(8).items_center()
          .child(div().flex_1().min_w(0).truncate().text_size(12.5).font_semibold().text_color(L.cocoa).child(x.subject))
          .child(div().flex_none().text_size(10.5).text_color(L.dim).child(clock(x.at))))
        .child(h_flex().gap(7).items_center().text_size(11).text_color(L.dim)
          .when(Boolean(task), (el) => el.child(div().flex_none().max_w(170).truncate().text_color(c).child(task)))
          .when(Boolean(st), (el) => el.child(div().flex_none().font_semibold().text_color(statusColor(t, st)).child(STATUS[st] ?? st)).child(div().flex_none().child(x.short)))
          .when(x.kind === "task", (el) => el.child(div().flex_none().child(`${x.commits.length} commit${x.commits.length === 1 ? "" : "s"}`)))
          .child(div().flex_none().child(this.repoOf(x).name))
          .child(div().flex_none().text_color(t.done).child(`+${x.add}`)).child(div().flex_none().text_color(t.blocked).child(`−${x.del}`)))
        .child(div().w_full().truncate().text_size(11).text_color(L.dim).child(names || (x.issue && !x.commits.length ? "No commits yet" : "No files"))));
  }

  detail(t) {
    const x = this.sel;
    if (!x) return v_flex().flex_1().items_center().justify_center().text_size(12.5).text_color(L.dim).child("Click a bead to see what changed");
    const c = itemColor(x), repo = this.repoOf(x), task = x.task ? this.data.tasks[x.task] : null, d = new Date(x.at);
    const facts = x.issue ? [repo.name, x.short, STATUS[x.issue.status] ?? x.issue.status, x.issue.type, x.issue.priority == null ? null : `P${x.issue.priority}`, x.issue.who].filter(Boolean).join(" · ") : [repo.name, x.short, x.kind === "open" ? null : `${MONTHS[d.getMonth()]} ${d.getDate()}, ${clock(x.at)}`, x.who || null, x.kind === "commit" && x.refs ? x.refs : null].filter(Boolean).join(" · ");
    const body = x.kind === "task" ? [...(x.body ? x.body.split("\n").filter((l) => l.trim()) : []), ...(x.issue.reason ? [`Closed: ${x.issue.reason}`] : []), ...x.commits.map((k) => `${k.short}  ${k.subject}`)] : (x.body || "").split("\n").filter((l) => l.trim() && !/^(co-authored-by|claude-session):/i.test(l));
    const files = Math.min(x.files.length, 400);
    return v_flex().flex_1().min_w(0).min_h(0)
      .child(v_flex().flex_none().px(16).py(12).gap(5).border_b(1).border_color(L.line)
        .child(h_flex().gap(9).items_center()
          .child(div().size(13).flex_none().rounded_full().bg(c))
          .child(div().flex_1().min_w(0).text_size(14.5).font_semibold().text_color(L.cocoa).child(x.subject)))
        .child(div().truncate().text_size(11.5).text_color(L.dim).child(facts))
        .when(Boolean(task) && x.kind === "commit", (el) => el.child(h_flex().gap(6).text_size(11.5).child(div().text_color(L.dim).child(task.bead ? "Bead" : "Session"))
          .child(div().id("tl-bead").truncate().text_color(c).when(Boolean(task.bead), (el) => el.cursor_pointer().tooltip("Show this bead").on_click((_e, cx) => this.showBead(task.bead, cx))).child(task.bead ? `${task.bead}  ${task.title}` : task.title))))
        .when(body.length > 0, (el) => el.child(v_flex().id("tl-body").gap(2).max_h(this.more ? 220 : 60).overflow_y_scroll()
          .children(body.slice(0, this.more ? 200 : 3).map((l) => div().text_size(12).text_color(L.muted).child(l)))))
        .when(body.length > 3, (el) => el.child(div().id("tl-more").text_size(11).text_color(L.brownSoft).cursor_pointer().on_click((_e, cx) => { this.more = !this.more; cx.notify(); }).child(this.more ? "Show less" : `Show all ${body.length} lines`))))
      .child(h_flex().h(30).flex_none().px(16).gap(8).items_center().text_size(11.5).text_color(L.muted)
        .child(div().font_semibold().child(`${x.count} file${x.count === 1 ? "" : "s"} changed`))
        .child(div().text_color(t.done).child(`+${x.add}`)).child(div().text_color(t.blocked).child(`−${x.del}`))
        .when(x.count > files, (el) => el.child(div().text_color(L.dim).child(`(first ${files} shown)`))))
      .child(div().flex_none().h(Math.min(files, 7) * 30 + 8).relative().border_b(1).border_color(L.line)
        .child(v_flex().id("tl-files").absolute().inset_0().overflow_y_scroll().px(8).pb(8)
          .children(x.files.map(([p, add, del, fresh]) => {
            const on = p === this.file, name = base(p);
            return h_flex().id(`tlf-${p}`).h(30).flex_none().px(8).gap(8).items_center().rounded(8).cursor_pointer()
              .when(on, (el) => el.bg(L.raised)).hover((s) => s.bg(alpha(L.pink, "1f")))
              .on_click((_e, cx) => this.pick(p, cx))
              .child(svg(ICON("file-text")).size(13).flex_none().text_color(on ? L.brownSoft : L.dim))
              .child(h_flex().flex_1().min_w(0).gap(8).items_center()
                .child(div().flex_none().max_w(320).truncate().text_size(12.5).text_color(L.cocoa).child(name))
                .child(div().min_w(0).truncate().text_size(11).text_color(L.dim).child(p.slice(0, -name.length - 1))))
              .child(div().flex_none().text_size(11).text_color(t.done).child(fresh ? "new" : `+${add}`)).when(!fresh, (el) => el.child(div().flex_none().text_size(11).text_color(t.blocked).child(`−${del}`)))
              .child(button(`tlo-${p}`, "Open", "soft", (_e, cx) => this.goToFile(p, false, cx), { h: 22, px: 8, size: 11, tip: "Open the file as it is now" }))
              .child(button(`tlg-${p}`, "In Files", "ghost", (_e, cx) => this.goToFile(p, true, cx), { h: 22, px: 6, size: 11, tip: "Go to it in the Files panel" }));
          })))
        .child(Scrollbar.vertical("tl-files").absolute().inset_0()))
      .when(this.rows === null, (el) => el.child(div().p(14).text_size(12).text_color(L.dim).child("Loading the diff…")))
      .when(Boolean(this.rows?.length), (el) => el.child(diffView("tl-diff", this.rows)));
  }

  render() {
    const t = theme();
    const { rows, sizes } = this.data ? this.list() : { rows: [], sizes: [] };
    if (this.goal) { const i = rows.findIndex((r) => r.id === this.goal); this.goal = null; if (i >= 0) this.scroll.scroll_to_item(i, "center"); }
    const empty = this.error || (!this.data ? "Finding your code. The first time takes a few seconds…" : !this.data.repos.length ? "No git repositories found. Add one with +." : shared("chestnut.tlMode") === "beads" && !this.data.beads.length ? "No beads yet. Agents add them with bd create." : "Nothing matches");
    return v_flex().size_full().min_h(0).p(14).gap(12).text_color(L.cocoa)
      .child(this.bar())
      .child(h_flex().flex_1().min_h(0).gap(12).items_stretch()
        .child(div().w(430).flex_none().h_full().relative()
          .when(!rows.length, (el) => el.child(div().p(16).text_size(12.5).text_color(this.error ? t.blocked : L.dim).child(empty)))
          .when(rows.length > 0, (el) => el
            .child(v_virtual_list("tl-list", rows.length, sizes, (i) => rows[i].id, (r) => rows.slice(r.start, r.end).map((x) => this.bead(t, x)))
              .on_item_click((id, cx) => { const x = rows.find((r) => r.id === id); if (x && x.day == null) this.choose(x, cx); }).track_scroll(this.scroll).size_full())
            .child(Scrollbar.vertical("tl-list").absolute().inset_0())))
        .child(v_flex().flex_1().min_w(0).h_full().rounded(12).overflow_hidden().bg(L.card).border_1().border_color(L.line).child(this.detail(t))));
  }
}
