// Butter's twinkling stars: drawn behind the parts that sit on see-through panels (main.js wraps
// them). The picture (backgrounds/butter-galaxy.jpg) has the still ones. The stars are in a few
// layers that fade in and out at their own pace, natively, so nothing here runs on a timer.

import { div, svg } from "gpui-kit";
import { ICON } from "./kit.js";

const PACE = [1700, 2300, 2900, 3700, 4600, 5900];
const TINT = ["#ffffff", "#ffffff", "#fff3c9", "#ffe9ee"];
const AREA = { top: [1700, 40, 46], status: [1700, 36, 22], side: [330, 700, 26], page: [1700, 1000, 90] }; // width, height, stars

// The same stars every time, so a redraw doesn't move them.
function place(name, seed) {
  const [w, h, n] = AREA[name];
  let s = [...seed].reduce((a, c) => (a * 31 + c.charCodeAt(0)) | 0, 7);
  const r = () => { s = (Math.imul(s, 1103515245) + 12345) & 0x7fffffff; return s / 0x7fffffff; };
  return PACE.map((_, k) => Array.from({ length: Math.ceil(n / PACE.length) }, () => {
    const q = r(), size = q < 0.6 ? 9 : q < 0.9 ? 13 : 19;
    return { x: Math.round(r() * w), y: Math.round(r() * (h - size)), size, tint: TINT[(k + Math.floor(r() * 4)) % 4] };
  }));
}

const made = {};
export function stars(name, seed = name) {
  const layers = (made[seed] ??= place(name, seed));
  return div().absolute().top(0).left(0).size_full().overflow_hidden().children(layers.map((list, k) =>
    div().id(`stars-${seed}-${k}`).absolute().top(0).left(0).size_full().loop("opacity", { from: k % 2 ? 1 : 0.05, to: k % 2 ? 0.05 : 1, period: PACE[k] })
      .children(list.map((p) => div().absolute().left(p.x).top(p.y).size(p.size).flex().items_center().justify_center()
        .child(svg(ICON("glow")).absolute().top(0).left(0).size(p.size).text_color(p.tint))
        .child(div().size(p.size > 15 ? 3 : 2).rounded_full().bg("#ffffff"))))));
}
