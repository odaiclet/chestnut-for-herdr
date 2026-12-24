// Reads the release notes in CHANGELOG.md.
//   node scripts/release-notes.cjs --check    the newest version there matches VERSION
//   node scripts/release-notes.cjs --list     every version, oldest first
//   node scripts/release-notes.cjs 1.2.1      the notes of one version
const fs = require("fs"), path = require("path");
const read = (f) => fs.readFileSync(path.join(__dirname, "..", f), "utf8").replace(/\r\n/g, "\n");
const notes = new Map();
let current = null;
for (const line of read("CHANGELOG.md").split("\n")) {
  const m = /^## (\d+\.\d+\.\d+) \(\d{4}-\d\d-\d\d\)$/.exec(line);
  if (m) notes.set(m[1], (current = []));
  else if (/^##? /.test(line)) current = null; // Unreleased, or a part title
  else current?.push(line);
}
const fail = (text) => { console.error(text); process.exit(1); };
const arg = process.argv[2] ?? "--check", version = read("VERSION").trim(), newest = [...notes.keys()][0];
if (arg === "--check") {
  if (newest !== version) fail(`VERSION says ${version}, but the newest version in CHANGELOG.md is ${newest}`);
  if (!notes.get(version).join("").trim()) fail(`CHANGELOG.md has no notes for ${version}`);
  console.log(`${version}: VERSION and CHANGELOG.md match`);
} else if (arg === "--list") console.log([...notes.keys()].reverse().join("\n"));
else if (notes.has(arg)) console.log(notes.get(arg).join("\n").trim());
else fail(`no notes for ${arg}`);
