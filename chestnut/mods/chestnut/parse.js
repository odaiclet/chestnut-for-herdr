// Reads a blocked agent's screen (`hc read`) and finds what it is asking:
// the question, its numbered options, which one is highlighted, and what kind of ask it is.
// Works for Claude Code's question and permission dialogs, and for any program that
// lists "1. ..." options under a question.

const BOX = /^[\s│┃║|╭╮╰╯─━═┌┐└┘├┤]+|[\s│┃║|╭╮╰╯─━═┌┐└┘├┤]+$/g;
const OPTION = /^(?:([❯›>▶→●*])\s*)?(\d{1,2})[.)]\s+(.+)$/;
const NOISE = /^(?:enter to|esc to|↑\/↓|tab\/|ctrl\+|press |⏵|※|✻|shift\+tab)/i;

const strip = (line) => line.replace(BOX, "").trim();

/**
 * @param {string} text  the screen
 * @param {string|null} kind  the agent's own report (OSC 7501 kind): "permission", "question", "auth"
 * @returns {{question: string, options: {n: number, label: string, detail: string, recommended: boolean}[],
 *            selected: number, kind: "question"|"approval"|"decision"|"waiting", context: string[]}}
 */
export function parseAsk(text, kind = null) {
  const lines = (text ?? "").split("\n").map(strip);
  while (lines.length && !lines[lines.length - 1]) lines.pop();
  const tail = lines.slice(-60);

  // The last run of options numbered 1, 2, 3... nearest the bottom of the screen.
  let last = -1;
  for (let i = tail.length - 1; i >= 0; i--) if (OPTION.test(tail[i])) { last = i; break; }
  const options = [];
  let first = -1;
  let selected = 0;
  if (last >= 0) {
    let expect = Number(OPTION.exec(tail[last])[2]);
    const found = [];
    let gap = 0;
    for (let i = last; i >= 0 && expect >= 1; i--) {
      const m = OPTION.exec(tail[i]);
      if (m && Number(m[2]) === expect) {
        found.unshift({ i, n: expect, marked: Boolean(m[1]), label: m[3].trim() });
        expect--;
        gap = 0;
      } else if (++gap > 4) break;
    }
    if (found.length >= 2 && found[0].n === 1) {
      first = found[0].i;
      for (const [k, o] of found.entries()) {
        const next = found[k + 1]?.i ?? Math.min(tail.length, o.i + 3);
        const detail = tail.slice(o.i + 1, next).find((l) => l && !NOISE.test(l)) ?? "";
        options.push({
          n: o.n,
          label: o.label.replace(/\s*\(recommended\)\s*$/i, "").trim(),
          detail,
          recommended: /\(recommended\)/i.test(o.label),
        });
        if (o.marked) selected = o.n;
      }
    }
  }

  // The question: the nearest line above the options that asks something.
  let question = "";
  const above = first >= 0 ? tail.slice(Math.max(0, first - 12), first) : tail.slice(-12);
  const candidates = above.filter((l) => l && !NOISE.test(l) && /\p{L}/u.test(l));
  question = [...candidates].reverse().find((l) => /\?\s*$|\?["')]?\s*$/.test(l))
    ?? [...candidates].reverse().find((l) => /\?(?:\s|$)/.test(l))
    ?? candidates[candidates.length - 1] ?? "";
  question = question.replace(/^[☐☒✔✓■□◆◇●○•\-–]\s*/u, "").trim();

  const labels = options.map((o) => o.label.toLowerCase());
  let k = "waiting";
  if (kind === "permission" || (labels[0]?.startsWith("yes") && labels.some((l) => l.startsWith("no")))) k = "approval";
  else if (options.some((o) => o.recommended) && /^(which|what|should|how|where|pick|choose)\b/i.test(question)) k = "decision";
  else if (kind === "question" || options.length) k = "question";

  // What the dialog is about (for a permission prompt: the command or file), shown on its card so
  // an approval is never given blind. The question line itself is left out.
  const context = (first >= 0 ? tail.slice(Math.max(0, first - 10), first) : tail.slice(-6))
    .filter((l) => l && l !== question && !NOISE.test(l)).slice(-8);
  return { question, options, selected: selected || (options.find((o) => o.recommended)?.n ?? 0), kind: k, context };
}

// ---- Replies: an agent that finished its turn with a question in its answer.
// Agents in auto mode rarely stop at a dialog; they end the turn with "Want me to...?" in
// plain text. Claude Code ends a turn with "✻ Baked for 21s · done 4:32 PM"; the answer is the
// text from the last "⏺" above that line.

const TURN_END = /^✻\s+\S.*\bfor\s+\d/;
const ITEM = /^(?:[-*•]\s+|(\d{1,2})[.)]\s+)/;
const TOOL = /^[A-Z][\w-]*(?:\(|\s*$)/; // "⏺ Bash(…)", "⏺ Update(…)": a tool call, not text
const ASKS = /\?["'”’)*`]*$/;

/**
 * @param {string} text  the screen, with a little history
 * @returns {null | {question: string, context: string, options: {n: number, label: string, detail: string, recommended: boolean}[],
 *            selected: number, kind: "reply", reply: true}}
 */
export function parseReply(text) {
  const lines = (text ?? "").split("\n").map((l) => l.trimEnd());
  let end = -1;
  for (let i = lines.length - 1; i >= 0; i--) if (TURN_END.test(lines[i].trim())) { end = i; break; }
  if (end < 0) return null;
  // Only the finished turn's own leftovers may follow it: the recap, the input box, the footer.
  // ("⏺ Compacted while idle" is Claude Code tidying up, not a new turn.)
  if (lines.slice(end + 1).some((l) => l.startsWith("⏺") && !/^⏺\s*Compacted\b/.test(l))) return null;
  // The answer starts at the last "⏺" above. A long one starts above the history we read:
  // then take it from the top, unless the person's own message ("❯ …") comes first.
  let start = 0;
  for (let i = end - 1; i >= 0; i--) {
    if (lines[i].startsWith("❯")) { start = -1; break; } // no text answer after the message
    if (lines[i].startsWith("⏺")) { start = i; break; }
  }
  if (start < 0 || (lines[start].startsWith("⏺") && TOOL.test(lines[start].slice(1).trim()))) return null;

  // Items: paragraphs, with each bullet or numbered line starting a new one. Quoted blocks
  // (a draft the agent wrote for you) and tool output are left out.
  const items = [];
  let cur = null;
  for (const raw of lines.slice(start, end)) {
    const l = raw.replace(/^⏺\s?/, "").trim();
    if (!l || l.startsWith("▎") || l.startsWith("⎿") || /^[│┃├└┌╭╰─━┬┴┼]/.test(l)) { cur = null; continue; }
    const m = ITEM.exec(l);
    if (m || !cur) {
      cur = { n: m?.[1] ? Number(m[1]) : 0, text: l.slice(m ? m[0].length : 0) };
      items.push(cur);
    } else cur.text += " " + l;
  }
  if (!items.length) return null;

  // The question is in the answer's last three sentences, not somewhere in the middle. A
  // closing numbered list (questions, or choices) counts whole, with the line that leads into it.
  let from = items.length;
  while (from > 0 && items[from - 1].n) from--;
  if (from < items.length && from > 0) from--;
  const flat = items.flatMap((it, k) => sentences(it.text).map((s) => ({ k, s })));
  const tail = flat.filter((x, i) => i >= flat.length - 3 || x.k >= from);
  const hits = tail.filter((x) => ASKS.test(x.s));
  if (!hits.length) return null;
  const asking = [...new Set(hits.map((x) => items[x.k]))];
  const parts = asking.map((it) => hits.filter((x) => items[x.k] === it).map((x) => x.s).join(" "));
  let question = (asking.length > 1 && asking.every((it) => it.n) ? asking.map((it, k) => `${it.n}. ${parts[k]}`) : parts).join("  ");
  if (question.length > 320) question = question.slice(0, 317) + "…";

  // Numbered choices next to the question ("Which one? 1. … 2. …") become options.
  const q = items.lastIndexOf(asking[asking.length - 1]);
  const after = items.slice(q + 1);
  const before = items.slice(0, q).reverse();
  const run = (list) => {
    const out = [];
    for (const it of list) { if (!it.n) break; out.push(it); }
    return out;
  };
  let picks = asking[asking.length - 1].n ? [] : run(after);
  if (picks.length < 2 && !asking[asking.length - 1].n) picks = run(before).reverse();
  const ok = picks.length >= 2 && picks.every((it, k) => it.n === k + 1);
  const options = ok ? picks.map((it) => {
    const label = it.text.replace(/\s*\(recommended\)\s*/i, " ").trim();
    const [head, ...rest] = label.split(/(?<=[.:])\s+|\s+[—–-]\s+/);
    return { n: it.n, label: head.length <= 90 ? head : head.slice(0, 87) + "…", detail: rest.join(" ").slice(0, 200), recommended: /\(recommended\)/i.test(it.text) };
  }) : [];

  // What led up to it: the rest of the question's paragraph, else the paragraph before.
  const own = sentences(asking[0].text).filter((s) => !ASKS.test(s)).join(" ");
  const prev = items[items.indexOf(asking[0]) - 1];
  let context = own || (prev && !prev.n ? prev.text : "");
  if (context.length > 220) context = "…" + context.slice(-217);
  return { question, context, options, selected: options.find((o) => o.recommended)?.n ?? 0, kind: "reply", reply: true };
}

function sentences(text) {
  return text.split(/(?<=[.?!]["'”’)*`]*)\s+/).map((s) => s.trim()).filter(Boolean);
}

// ---- Yes-or-no questions

const LEADS = /(?:^|[,:;.—–-]\s*|\b(?:so|and|also|then|first|ok|okay)\s+)(?:(?:do|does|did|would|could|can|may|shall|should|will|is|are|was|were|has|have|am)(?:n't)?\s+(?:i|you|we|it|this|that|these|those|the|there|they|your|my)\b|(?:want|need)\s+(?:me|us|to|it|that|this)\b|(?:ok|okay|good|ready|happy|safe|fine|sounds? good|all good|agreed|correct|right)\b)/i;
const OPEN = /\b(?:which|what|where|when|who|whose|why|how)\b/i;

/** Whether "Yes" or "No" answers it: "Want me to push it?" but not "Which one?" or "Now or later?". */
export function isYesNo(question) {
  const q = (question ?? "").trim();
  if ((q.match(/\?/g) ?? []).length !== 1 || !ASKS.test(q)) return false;
  const last = sentences(q).pop() ?? "";
  const lead = LEADS.exec(last);
  if (!lead || /\bor\b(?!\s+not\b)/i.test(last)) return false;
  return !OPEN.test(last.slice(0, lead.index)) && !OPEN.test(last.slice(lead.index).split(/\s+/).slice(0, 2).join(" "));
}
