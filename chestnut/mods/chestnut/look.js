// Chestnut's three looks, after three chocolates:
//   hazelnut  brown glass over a mocha picture, cream text, light pink accents (the original)
//   butter    white chocolate: cream and white cards, brown text, light pink accents
//   cacao     dark chocolate: #211B1A and #382A28 panels on black, cream text, tan accents
// A look is three things: the palette the mod draws with (`L`, `kind`), the colours of the
// layout file (panels, terminals, background, root colours) and a terminal theme (themes/*.json).
// The top bar applies a look by rewriting the shown layout file, as the Dock does for the grid.

import { shared, setShared, appHome, readTextFile, writeTextFile } from "herdr";

export const LOOKS = {
  hazelnut: {
    name: "Hazelnut",
    note: "Brown glass, cream text, pink accents",
    swatch: ["#6b4a3d", "#f6ebe2", "#f2b8c0"],
    L: {
      panel: "#1e14116b", panelSolid: "#2a1c18eb", raised: "#ffffff1c", rim: "#ffffff26", rimSoft: "#ffffff14",
      card: "#ffffff0d", cardHover: "#ffffff17", line: "#ffffff1f", shade: "#00000033",
      brown: "#2a1c17", brownSoft: "#f2b8c0", cocoa: "#f6ebe2", beige: "#5a4038", sand: "#1f1512",
      pink: "#f2b8c0", pinkDeep: "#f2b8c0", rose: "#f08a96", muted: "#d2bbab", dim: "#a88d7d",
    },
    kind: {
      question: { label: "QUESTION", fg: "#f0d29a", bg: "#f0d29a26" },
      approval: { label: "APPROVAL", fg: "#f4a3ad", bg: "#f4a3ad26" },
      decision: { label: "DECISION", fg: "#b5cae6", bg: "#b5cae626" },
      waiting: { label: "WAITING", fg: "#d2bbab", bg: "#ffffff14" },
      reply: { label: "FOLLOW-UP", fg: "#e7c3d8", bg: "#e7c3d826" },
    },
    terminal: "#2a1e1ad9",
    layout: {
      theme: "chestnut",
      background: { image: "mods/chestnut/backgrounds/mocha.jpg", fit: "cover" },
      colors: {
        canvas: "#00000000", chrome: "#00000000", background: "#2a1e1a00", surface: "#2e201bf7",
        popover: "#2a1c18eb", raised: "#ffffff1c", hover: "#ffffff1a", selected: "#ffffff24", border: "#ffffff26",
      },
      glass: "#1e14116b", rim: "#ffffff1f",
      pane: { border: "#ffffff14", focus: "#f2b8c073" },
      accent: "#f2b8c0",
    },
  },

  butter: {
    name: "Butter",
    note: "Cream galaxy, brown text, pink accents",
    swatch: ["#e6dccb", "#3b2a24", "#f2b8c0"],
    L: {
      panel: "#ebe3d4c4", panelSolid: "#f9f4ebf7", raised: "#fffdf8", rim: "#cec1ad", rimSoft: "#dbd0be",
      card: "#faf5ec", cardHover: "#f3ece0", line: "#d8ccb9", shade: "#3b2a2414",
      brown: "#3b2620", brownSoft: "#c46f7e", cocoa: "#3b2a24", beige: "#e3d5c2", sand: "#dbcfbc",
      pink: "#f2b8c0", pinkDeep: "#d88a97", rose: "#e8798a", muted: "#715b51", dim: "#8a7468",
    },
    kind: {
      question: { label: "QUESTION", fg: "#94661a", bg: "#f0d29a4d" },
      approval: { label: "APPROVAL", fg: "#b8485a", bg: "#f4a3ad40" },
      decision: { label: "DECISION", fg: "#456a98", bg: "#b5cae64d" },
      waiting: { label: "WAITING", fg: "#7d665c", bg: "#3b2a2410" },
      reply: { label: "FOLLOW-UP", fg: "#94527f", bg: "#e7c3d84d" },
    },
    terminal: "#faf5ec",
    layout: {
      theme: "chestnut-butter",
      background: { image: "mods/chestnut/backgrounds/butter-galaxy.jpg", fit: "cover" },
      colors: {
        canvas: "#00000000", chrome: "#00000000", background: "#faf5ec00", surface: "#f9f4ebf7",
        popover: "#f9f4ebf2", raised: "#3b2a240f", hover: "#3b2a240d", selected: "#f2b8c040", border: "#3b2a241f",
      },
      glass: "#ebe3d4c4", rim: "#d3c7b4",
      pane: { border: "#d3c7b4", focus: "#e8a3ae" },
      accent: "#e8a3ae",
    },
  },

  cacao: {
    name: "Cacao",
    note: "Dark chocolate on black, tan accents",
    swatch: ["#000000", "#211b1a", "#382a28"],
    L: {
      panel: "#211b1af2", panelSolid: "#211b1afa", raised: "#382a28", rim: "#382a28", rimSoft: "#2c2220",
      card: "#ffffff08", cardHover: "#ffffff10", line: "#382a28", shade: "#00000066",
      brown: "#211b1a", brownSoft: "#c1a094", cocoa: "#e8d8ce", beige: "#382a28", sand: "#000000",
      pink: "#c1a094", pinkDeep: "#c1a094", rose: "#e08a94", muted: "#c1a094", dim: "#916b60",
    },
    kind: {
      question: { label: "QUESTION", fg: "#e6c890", bg: "#e6c89022" },
      approval: { label: "APPROVAL", fg: "#e8959e", bg: "#e8959e22" },
      decision: { label: "DECISION", fg: "#abc2dc", bg: "#abc2dc22" },
      waiting: { label: "WAITING", fg: "#c1a094", bg: "#ffffff0d" },
      reply: { label: "FOLLOW-UP", fg: "#d8b0ca", bg: "#d8b0ca22" },
    },
    terminal: "#000000",
    layout: {
      theme: "chestnut-cacao",
      background: { gradient: ["#140f0e", "#000000"], angle: 165 },
      colors: {
        canvas: "#00000000", chrome: "#00000000", background: "#00000000", surface: "#211b1af7",
        popover: "#211b1af2", raised: "#ffffff12", hover: "#ffffff0f", selected: "#382a28", border: "#382a28",
      },
      glass: "#211b1a", rim: "#2e2422",
      pane: { border: "#2e2422", focus: "#c1a09473" },
      accent: "#c1a094",
    },
  },
};

export const LOOK_ORDER = ["hazelnut", "butter", "cacao"];

/** The chosen look's id (hazelnut unless another was picked). */
export const lookId = () => (LOOKS[shared("chestnut.look")] ? shared("chestnut.look") : "hazelnut");
export const look = () => LOOKS[lookId()];
export const setLook = (id) => { if (LOOKS[id]) setShared("chestnut.look", id); };

// The panels the layout paints as cards (glass in Hazelnut).
const GLASS = new Set(["sidebar", "main", "status", "panel", "notes", "asks-body"]);

/** Recolours a layout tree for a look. Returns true when something changed. */
export function paintLayout(doc, id) {
  const lay = LOOKS[id].layout;
  const before = JSON.stringify(doc);
  doc.theme = lay.theme;
  doc.background = lay.background;
  doc.colors = { ...(doc.colors ?? {}), ...lay.colors };
  const walk = (n) => {
    if (!n || typeof n !== "object") return;
    if (GLASS.has(n.id)) {
      n.background = lay.glass;
      if (n.border) n.border.color = lay.rim;
    }
    if (typeof n.id === "string" && n.id.startsWith("cell-") && n.type === "column") n.background = LOOKS[id].terminal;
    if (n.divider?.hover) { n.divider.hover = lay.accent; if (n.divider.active) n.divider.active = lay.accent; }
    const pane = n.content?.pane;
    if (pane) {
      pane.background = LOOKS[id].terminal;
      if (pane.border) pane.border.color = lay.pane.border;
      if (pane.focus) pane.focus.color = lay.pane.focus;
    }
    for (const c of n.children ?? []) walk(c);
  };
  walk(doc);
  return JSON.stringify(doc) !== before;
}

/** Rewrites the shown layout file in the look (only a Chestnut layout). Rejects if the file
 *  changed while we worked (the caller tries again on its next tick). */
export async function applyLook(id) {
  const name = shared("layout");
  if (!name) return false;
  const path = `${appHome()}/layouts/${name}.json`;
  const text = await readTextFile(path);
  if (!text) return false;
  const doc = JSON.parse(text);
  if (!JSON.stringify(doc).includes('"mod":"chestnut"')) return false; // not one of ours
  if (!paintLayout(doc, id)) return true;
  await writeTextFile(path, JSON.stringify(doc, null, 2) + "\n", text);
  return true;
}
