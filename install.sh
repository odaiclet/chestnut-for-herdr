#!/usr/bin/env bash
# Installs the Chestnut layout into Herdr's home (macOS and Linux; Windows: install.ps1).
#   ./install.sh          copy the mod, layout and theme, then check the mod
#   ./install.sh --keys   also add Chestnut's shortcuts to keys.json (see README: this makes
#                         keys.json yours, so Herdr stops updating its default shortcuts)
#   ./install.sh --switch also switch the window to Chestnut
# Re-running it updates the mod and theme. The layout file is only copied when missing,
# because the Cells view rewrites the installed one as cells open and close
# (pass --reset-layout to replace it anyway).
set -euo pipefail
src="$(cd "$(dirname "$0")/chestnut" && pwd)"
# Herdr's home: $HERDR_APP_HOME, else the "Home:" line of `herdr-app --help`, else ~/.config/herdr-app.
home="${HERDR_APP_HOME:-}"
if [ -z "$home" ] && command -v herdr-app >/dev/null 2>&1; then
  home="$(herdr-app --help 2>/dev/null | sed -n 's/^Home: *\([^ ]*\).*/\1/p' | head -1)"
  home="${home/#\~/$HOME}"
fi
home="${home:-$HOME/.config/herdr-app}"
keys=0; switch=0; reset=0
for a in "$@"; do
  case "$a" in
    --keys) keys=1 ;; --switch) switch=1 ;; --reset-layout) reset=1 ;;
    *) echo "unknown option: $a" >&2; exit 2 ;;
  esac
done
[ -d "$home" ] || { echo "No Herdr home at $home: start the Herdr app once first." >&2; exit 1; }

mkdir -p "$home/mods/chestnut" "$home/layouts" "$home/themes"
rsync -a --delete --exclude 'jsconfig.json' --exclude '*.d.ts' "$src/mods/chestnut/" "$home/mods/chestnut/"
# Chestnut's copies of Herdr's Files and Changes mods (a click opens a text file in the review pane;
# both follow the folder picked in the Files panel).
for m in chestnut-files chestnut-changes; do
  rsync -a --delete --exclude 'jsconfig.json' --exclude '*.d.ts' "$src/mods/$m/" "$home/mods/$m/"
done
cp "$src"/themes/chestnut*.json "$home/themes/"
cp "$src/layouts/chestnut.svg" "$home/layouts/chestnut.svg"
if [ "$reset" = 1 ] || [ ! -f "$home/layouts/chestnut.json" ]; then
  cp "$src/layouts/chestnut.json" "$home/layouts/chestnut.json"
  echo "layout: installed layouts/chestnut.json"
else
  echo "layout: kept your layouts/chestnut.json (use --reset-layout to replace it)"
  # 1.0.1: the Changes slot uses Chestnut's copy, which follows the folder picked in Files.
  if grep -Eq '"mod": *"changes"' "$home/layouts/chestnut.json"; then
    perl -pi -e 's/"mod":\s*"changes"/"mod": "chestnut-changes"/' "$home/layouts/chestnut.json"
    echo "layout: the Changes panel now follows the Files panel's folder"
  fi
fi

if [ "$keys" = 1 ]; then
  python3 - "$src/keys.json" "$home/keys.json" <<'PY'
import json, sys, os
ours = json.load(open(sys.argv[1]))
path = sys.argv[2]
mine = json.load(open(path)) if os.path.exists(path) else {}
for section, binds in ours.items():
    have = mine.setdefault(section, {})
    for k, v in binds.items():
        if k in have and have[k] != v:
            print(f"keys: kept your {section} {k} = {have[k]} (Chestnut wanted {v})")
        else:
            have[k] = v
json.dump(mine, open(path, "w"), indent=2, ensure_ascii=False)
print("keys: merged Chestnut's shortcuts into keys.json")
PY
fi

if command -v herdr-app >/dev/null 2>&1; then
  herdr-app check "$home/mods/chestnut"
  herdr-app check "$home/mods/chestnut-files"
  herdr-app check "$home/mods/chestnut-changes"
  if [ "$switch" = 1 ]; then
    herdr-app do layout.switch --name chestnut >/dev/null && echo "switched to Chestnut (⌘⇧L cycles layouts)" \
      || echo "couldn't switch: is Herdr open? Pick Chestnut in Settings, or ⌘⇧L"
  fi
else
  echo "herdr-app isn't on PATH, so the mods weren't checked. Open Herdr and pick Chestnut in Settings, or ⌘⇧L."
fi
echo "installed Chestnut $(cat "$(dirname "$0")/VERSION" 2>/dev/null || echo '(dev)') into $home"
