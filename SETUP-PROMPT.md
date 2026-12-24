# Installing Chestnut with an AI agent

**People:** tell your agent `Install Oda's Chestnut layout for Herdr from https://github.com/odaiclet/chestnut-for-herdr`.
If it can't open links, paste everything below the line.

**Agents:** if someone asked you to install or upgrade Chestnut, follow the steps below. For an upgrade, first compare the installed `mods/chestnut*` folders in Herdr's home with the version they came from (if you can tell), and warn the person if they have edits: the installer replaces those folders. "I" and "me" are the person you're helping.

---

Set up the Chestnut layout for Herdr on this computer, from https://github.com/odaiclet/chestnut-for-herdr. Work through these steps in order and tell me briefly what you're doing at each.

1. **Check (read only).** Find out which OS this is. Then check that Herdr is installed and has been opened: its home folder is normally `~/.config/herdr-app` (`%USERPROFILE%\.config\herdr-app` on Windows). Also check `git --version` and `node --version`: Timeline, Beads, subagents and file search need both. If something is missing, tell me before installing anything.

   | OS | Where to find `herdr-app` if it isn't on PATH | Also needed |
   |---|---|---|
   | Windows | `%LOCALAPPDATA%\Programs\herdr-app\herdr-app.exe` (the installer looks there too) | PowerShell |
   | macOS, Linux | ask me; the installer still copies the files, but can't check the mods or switch the layout | `bash`, `rsync`, `perl` |

   In WSL, ask me whether Herdr runs on Windows. If it does, use the Windows steps from PowerShell.
2. **Get it.** Clone the repository into my home folder as `chestnut-for-herdr`. If that folder is already there, run `git pull` in it; if it has changes of my own, stop and ask me.
3. **Read** `README.md`, especially "What it reads and runs", and the installer for my OS. Tell me in two or three lines what it will do, and wait for my yes.
4. **Install,** with the command for my OS:

   | OS | Command |
   |---|---|
   | Windows | `powershell -NoProfile -ExecutionPolicy Bypass -File "$HOME\chestnut-for-herdr\install.ps1" -Switch` (from PowerShell) |
   | macOS, Linux | `bash ~/chestnut-for-herdr/install.sh --switch` |

   It doesn't touch my other layouts, `settings.json` or `keys.json`. If I have a Chestnut layout from before 1.2.0, ask me whether to replace it (`-ResetLayout` on Windows, `--reset-layout` elsewhere): the new tabs need that.
5. **Verify:** `herdr-app status` shows `"layout": "chestnut"` and no errors. If a check fails, show me the exact error and don't edit the mod.
6. **Pick a look.** Ask me which one I want and apply it with `herdr-app do chestnut.look:<id>`:
   - `hazelnut`: brown glass, cream text, pink accents (the default);
   - `butter`: light cream with twinkling stars, brown text;
   - `cacao`: dark chocolate on black, cream text, tan accents.
7. **Show me around** in at most eight short lines: the tabs at the top (Board, Cells, Timeline, Beads, Work), the inbox button at the top right, the subagent banner, the Files panel, the Look item at the bottom left, and Switch layout to go back.

Change nothing outside Herdr's home folder and `~/chestnut-for-herdr`. Don't delete my other layouts, themes or mods. If a step doesn't fit what you find, stop and ask me.