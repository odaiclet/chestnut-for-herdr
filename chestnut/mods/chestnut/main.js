// Chestnut: a warm beige, brown and pink layout for Herdr.
// One mod, one part per block, chosen by props().part (as huntaway-files picks a role):
//   top     the view tabs, notification bell and Asks toggle; also records notifications
//   side    the sidebar's brand row, agent list and footer (props.section)
//   board   the dashboard: a column per agent, its sessions in it
//   timeline  commits and tasks as beads: the files each touched, and their diffs
//   beads   files down, tasks across: a dot where a task changed a file
//   subs    the banner under a cell's header: its subagents and what they are doing
//   dock    the Cells view's strip of agent pills; it also builds the grid of cells
//   cell    one cell's header (props.terminal)
//   asks    the Asks panel: questions agents are waiting on, answered in place
//   inbox   the notification popover the bell opens
//   status  the status bar
//   move    the "Move to…" popup: move a session into another agent's space
//   look    the Look pop-up: Hazelnut, Butter or Cacao
//   review  a file to read (Markdown formatted) or edit, as a pane or a floating window (props.file)
// With no part and a title in its props, it is the layout's toast (notifications).

import { View, div } from "gpui-kit";
import { props } from "herdr";
import Top from "./top.js";
import Side from "./side.js";
import Board from "./board.js";
import { Dock, CellHead } from "./cells.js";
import Asks from "./asks.js";
import Inbox from "./inbox.js";
import Status from "./status.js";
import Toast from "./toast.js";
import { MoveMenu } from "./move.js";
import Review from "./review.js";
import LookMenu from "./lookmenu.js";
import Timeline from "./timeline.js";
import Grid from "./grid.js";
import Subs from "./subs.js";
import { stars } from "./stars.js";
import { lookId } from "./look.js";

const PARTS = { top: Top, side: Side, board: Board, dock: Dock, cell: CellHead, asks: Asks, inbox: Inbox, status: Status, toast: Toast, move: MoveMenu, review: Review, look: LookMenu, timeline: Timeline, beads: Grid, subs: Subs };

function partOf(p) {
  if (p?.part && PARTS[p.part]) return PARTS[p.part];
  if (p && (p.title != null || p.level != null) && p.overlay) return Toast;
  return null;
}

// Parts on a see-through panel, and which stars twinkle behind them in the Butter look.
const STARS = { top: "top", status: "status", side: "side", board: "page", timeline: "page", beads: "page" };

export default class Chestnut extends View {
  init(initial, cx) {
    const Part = partOf(props() ?? initial);
    this.part = Part ? new Part() : null;
    const p = props() ?? initial;
    this.stars = this.part ? STARS[p?.part] : null;
    this.starSeed = `${p?.part}-${p?.section ?? ""}`;
    this.part?.init?.(p, cx);
  }
  render(cx) {
    if (!this.part) return div();
    if (!this.stars || lookId() !== "butter") return this.part.render(cx);
    return div().relative().size_full().child(stars(this.stars, this.starSeed)).child(div().relative().size_full().child(this.part.render(cx)));
  }
  async close(cx) {
    await this.part?.close?.(cx);
  }
}
