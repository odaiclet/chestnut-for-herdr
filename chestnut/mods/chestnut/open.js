// Opening things outside Herdr, without letting a click run a program.
//   openUrl(url)    web links only (http, https, mailto). Other schemes (app links, ms-*, file
//                   handlers) are refused with a notice.
//   openPath(path)  a folder opens in Finder / Explorer; a document, picture or media file opens
//                   with its app; anything else (apps, scripts, installers, shortcuts, unknown
//                   types) is only *shown* in Finder / Explorer, never opened.
// Nothing here goes through a shell: on Windows, `cmd /c start` would read "&" and "|" in a link
// as new commands, so links go to rundll32 and paths to explorer.exe, as plain arguments.

import { exec, notify, window } from "herdr";

// Documents, pictures and media: safe to hand to their app. (No .svg or .html: browsers run their scripts.)
export const SAFE_OPEN = /\.(pdf|png|jpe?g|gif|webp|heic|heif|bmp|tiff?|ico|mp4|mov|m4v|webm|mkv|avi|mp3|wav|m4a|aac|ogg|flac|docx|xlsx|pptx|odt|ods|odp|rtf|pages|numbers|key|epub)$/i;
// macOS folders that are really programs or installers: "opening" one launches it.
const BUNDLE = /\.(app|bundle|framework|pkg|mpkg|plugin|prefpane|kext|workflow|action|scptd|saver|appex|xpc|qlgenerator|mdimporter)\/?$/i;
// A web link Chestnut will open: no spaces, quotes or characters a command line could misread.
const WEB = /^(?:https?:\/\/|mailto:)[^\s"'<>\\^`{|}]+$/i;

const platform = () => window()?.platform;
const base = (p) => p.replace(/[\\/]+$/, "").split(/[\\/]/).pop();
const absolute = (p) => typeof p === "string" && (p.startsWith("/") || /^[a-z]:[\\/]/i.test(p));
const native = (p) => (platform() === "windows" ? p.replace(/\//g, "\\") : p);

function refuse(title, body) {
  notify({ title, body, level: "warning", timeout: 6000 });
}

/** Opens a web link in the browser (or mail app). Anything else is refused. */
export function openUrl(url) {
  if (!WEB.test(url ?? "")) {
    const scheme = /^([a-z][a-z0-9+.-]*):/i.exec(url ?? "")?.[1];
    refuse("Link not opened", scheme && !/^https?$/i.test(scheme)
      ? `Chestnut only opens web links, not "${scheme}:" links.`
      : "That link has characters Chestnut won't pass on. Copy it into your browser if you trust it.");
    return;
  }
  const os = platform();
  const opened = os === "macos" ? exec("open", [url])
    : os === "windows" ? exec("rundll32.exe", ["url.dll,FileProtocolHandler", url])
    : exec("xdg-open", [url]);
  opened.catch(() => {});
}

/** Shows a file or folder in Finder / Explorer (selected), without opening it. */
export function reveal(path) {
  if (!absolute(path)) return;
  const os = platform();
  const shown = os === "macos" ? exec("open", ["-R", path])
    : os === "windows" ? exec("explorer.exe", [`/select,${native(path)}`])
    : exec("xdg-open", [path.replace(/[\\/][^\\/]*[\\/]?$/, "") || "/"]);
  shown.catch(() => {});
}

function launch(path) {
  const os = platform();
  const opened = os === "macos" ? exec("open", [path])
    : os === "windows" ? exec("explorer.exe", [native(path)])
    : exec("xdg-open", [path]);
  opened.catch(() => {});
}

/** "folder", "file", or null when the path doesn't exist. */
export async function kindOf(path) {
  if (!absolute(path)) return null;
  let r;
  if (platform() === "windows") {
    const q = `'${path.replace(/['‘’‚‛]/g, "$&$&")}'`;
    r = await exec("powershell", ["-NoProfile", "-Command",
      `if (Test-Path -LiteralPath ${q} -PathType Container) { 'd' } elseif (Test-Path -LiteralPath ${q}) { 'f' }`], { timeout: 5000 }).catch(() => null);
  } else {
    r = await exec("sh", ["-c", 'if [ -d "$1" ]; then echo d; elif [ -e "$1" ]; then echo f; fi', "sh", path], { timeout: 5000 }).catch(() => null);
  }
  const k = r?.code === 0 ? r.stdout.trim() : "";
  return k === "d" ? "folder" : k === "f" ? "file" : null;
}

/** Whether a click may hand this path to the system as it is. */
export function safeToOpen(path, kind) {
  if (kind === "folder") return !BUNDLE.test(path);
  if (kind === "file") return SAFE_OPEN.test(path);
  return false;
}

/** Opens a folder or a document; anything that could run is only shown in Finder / Explorer. */
export async function openPath(path, kind = null) {
  if (!absolute(path)) return;
  kind ??= await kindOf(path);
  if (!kind) { refuse("Not found", `${base(path)} doesn't exist.`); return; }
  if (safeToOpen(path, kind)) { launch(path); return; }
  reveal(path);
  notify({ title: `Shown, not opened: ${base(path)}`,
    body: "Chestnut doesn't open apps, scripts or unknown file types with a click. Open it yourself if you trust it.",
    level: "info", timeout: 6000 });
}
