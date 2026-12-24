# Chestnut for Herdr: setup prompt

Install the [Herdr](https://herdr.dev) desktop app and open it once. Then open a terminal in it, start Claude Code
(`claude`), and paste everything below the line.

---

Set up the Chestnut layout for Herdr on this computer, from https://github.com/odaiclet/chestnut-for-herdr. Work through these steps in order and tell me briefly what you're doing at each.

1. **Check (read only).** Which OS this is, and whether Herdr is installed and has been opened: `herdr-app --version`, and the `Home:` line of `herdr-app --help` (normally `~/.config/herdr-app`). Also check `git --version` and `node --version`: Timeline, Beads, subagents and file search need both. If one is missing, tell me before installing anything.
2. **Get it.** Clone the repository into my home folder as `chestnut-for-herdr`. If that folder is already there, run `git pull` in it; if it has changes of my own, stop and ask me.
3. **Read** `README.md`, especially "What it reads and runs", and the installer. Tell me in two or three lines what it will do, and wait for my yes.
4. **Install:**
   - macOS and Linux: `bash ~/chestnut-for-herdr/install.sh --switch`
   - Windows: `powershell -NoProfile -ExecutionPolicy Bypass -File "$HOME\chestnut-for-herdr\install.ps1" -Switch`
   It doesn't touch my other layouts, `settings.json` or `keys.json`. If I have a Chestnut layout from before 1.2.0, ask me whether to replace it (`--reset-layout`, or `-ResetLayout` on Windows): the new tabs need that.
5. **Verify:** `herdr-app status` shows `"layout": "chestnut"` and no errors. If a check fails, show me the exact error and don't edit the mod.
6. **Pick a look.** Ask me which one I want and apply it with `herdr-app do chestnut.look:<id>`:
   - `hazelnut`: brown glass, cream text, pink accents (the default);
   - `butter`: light cream with twinkling stars, brown text;
   - `cacao`: dark chocolate on black, cream text, tan accents.
7. **Show me around** in at most eight short lines: the tabs at the top (Board, Cells, Timeline, Beads, Work), the inbox button at the top right, the subagent banner, the Files panel, the Look item at the bottom left, and Switch layout to go back.

Change nothing outside Herdr's home folder and `~/chestnut-for-herdr`. Don't delete my other layouts, themes or mods. If a step doesn't fit what you find, stop and ask me.
