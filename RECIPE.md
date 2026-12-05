# Skills Manager

A dialog for your Claude Code skills: pin the skills you run often (your routine, such as lint, code review or a security audit) in one global list. For the project of the focused agent, each pinned skill shows if it ran there and when ("ran 3d ago", "never here"), from Claude Code's transcripts and history. One click sends its slash command to the agent. Codex and other agents get a plain prompt. Search all installed user, project and plugin skills, and pin or unpin them.

![Skills Manager](preview.png)

## What you see

A dialog, 640 px wide and 640 px high, opened with `mod.open {name: "skills-manager"}` or the palette entry "Skills: View skills you want to run regularly in this Space".

1. **Header**, 44 px, border below: "Skills" (semibold), the project folder's base name (muted, tooltip: full path), then at the right the target in 11 px dim text ("→ Claude Code in <pane name or space name>", or "→ new Claude tab" when the space has no agent) and a "⟳" reload control.
2. An error line in `ansi1` color, only when a read or save failed.
3. **YOUR PINNED SKILLS** label (11 px, semibold, muted), then "You run these often." (11 px, dim). At the right, when some skills never ran here: a bordered button "Run the N not run here" (tooltip: their names).
4. **Pinned rows**, a scroll area of height `min(250, max(1, rows) × 50)`. Skills of one plugin with two or more pinned form a group row: chevron (▸/▾), accent pin icon (`pin.svg`, 13 px), plugin name (semibold), "N skills", "K never here" (`blocked`) or "all ran here" (`done`), × (unpin all) and a solid **Run** (the ones not run here, else all). Open groups show their skills indented 32 px, with the plugin prefix left out. Each skill row: accent pin icon, skill name, a "not installed" tag when no installed skill has that name, the description in 11 px dim text (truncated, full text in the tooltip). At the right: a badge, "ran 3d ago" in `done` color (tooltip: number of uses) or "never here" in `blocked` color; then ↑ ↓ × controls (dim, × goes `ansi1` on hover, tooltip "Unpin"); then a solid **Run** button (`solid` / `solid_foreground`). Empty: "No pinned skills yet. Pin skills from All skills below."
5. A 1 px border line, then **ALL SKILLS** label with "N installed" at the right, and a 30 px search input ("Search all skills…") that has the keyboard when the dialog opens.
6. **All skills**: every installed skill in groups: This project, My skills, then one per plugin by name. Group rows (closed at first; open state kept in `localStorage`): chevron, name, count or "K of N pinned" (accent), and **Pin all** / **Unpin all**. Skill rows, indented 32 px: name, description, and **+ Pin** or an accent-bordered **✓ Pinned** (click to unpin). Typing filters by name or description and opens every group with a match. When the text is not an exact skill name, the first row is "+ Add “text” by name (built-in or not installed yet)".
7. Under the header, when a newer release exists: the update notice (see Built from).

## How it behaves

- Target agent: the agent with `focused: true` in `agents()`, else the first agent in the focused tab, else in the focused space.
- Project: `git rev-parse --show-toplevel` in that agent's pane `cwd` (else the focused pane's, else the space folder). On a remote space, every read runs with `exec(..., {on: space.machine})`.
- Every unpin (× on a skill or group, **✓ Pinned**, **Unpin all**) first dims the dialog (a `background` layer at 0.6 opacity, so the dialog still shows) and shows a 420 px card with a large shadow: "Unpin <skill>?" or "Unpin N skills from <group>?", what happens, and **Cancel** (`raised`) / **Remove** (`ansi1`). Esc or Cancel closes the card and changes nothing; the keyboard moves off the search field while it is open.
- **+ Pin**, **Pin all**, or Enter in the search (first unpinned match, else the typed text) adds to the end of the pinned list. × unpins. ↑ ↓ move a skill past the next pinned skill of the same plugin, so groups stay together. Each change saves at once.
- **Run** on one skill: Claude Code agents get `/<skill>`; other agents get "Use the <skill> skill on this project.". "Run the N not run here" sends one message: "Run these skills on this project, one after the other, and give me one short summary at the end: a, b.".
- Sending: `hc send <address> <text>`. A `blocked` agent is not sent to: a warning toast says to answer it first. On success: a success toast, the dialog closes, `agent.focus` moves to the agent. On failure the error line shows hc's message.
- No agent: `tab.new {name, argv: ["claude"], task: text, folder: cwd}` and the dialog closes.
- Each send records `sent[<project>][<skill>] = now`, so the badge updates even before the transcript has the run.
- Escape closes the dialog. "⟳" reads skills, history and the file again ("…" while a read runs).
- `render()` runs again when Herdr's agents change. Each render compares the target agent's `{address, status}` with the last one (`agentChange` in `logic.js`): another agent, or none now, reads everything again; the same agent going from `working` to any other status reads only the history again. A change during a read is not lost: the read runs once more at its end.

## Built from

- `mods/skills-manager/mod.json`: `{"place":"none","title":"Skills","overlay":{"kind":"dialog","width":640},"palette":[{"title":"Skills: View skills you want to run regularly in this Space","command":"mod.open","args":{"name":"skills-manager"}}]}`.
- `main.js`: the view. `herdr` functions: `agents`, `focused`, `panes`, `spaces`, `exec`, `hc`, `readTextFile`, `writeTextFile` (with the expected old text; one retry after a re-read), `notify`, `run` (`tab.new`, `agent.focus`), `closeOverlay`, `checking` (no reads during `herdr-app check`). `InputState` + `Input` from `gpui-base`.
- `logic.js`: pure functions (front matter, history parse, match, time-ago, prompt text, config normalize) and two `sh` scripts:
  - `SKILL_SCAN` takes (prefix, folder) pairs and prints `\x1e<prefix>\t<path>` then the first 30 lines of each `*/SKILL.md`. Folders: `<project>/.claude/skills`, `~/.claude/skills`, `~/.agents/skills`, and `<installPath>/skills` for each entry in `~/.claude/plugins/installed_plugins.json` with prefix `<plugin>:` (`<plugin>` is the key before `@`).
  - `HISTORY_SCAN` reads `~/.claude/projects/<enc>/*.jsonl` and `<enc>-*/*.jsonl` (`enc` = project path with every non-alphanumeric char as `-`), `grep -F` for `"name":"Skill"` or `<command-name>`, then `awk` keeps lines whose `"cwd"` is the project or under it and prints `timestamp\tskill` for each Skill tool call and `timestamp\t/name` for each `<command-name>` in `"type":"user"` lines.
- `version.js` (pure: parse and compare `X.Y.Z`, newest non-pre-release tag) and `update.js` (copied from DB Explorer; `REPO` and `NAME` changed): at most once a day `git ls-remote --tags --refs <repo>.git`, state in `data/skills-manager/updates.json`. A notice under the header (`raised` background) offers **Update** (clone tag `vX.Y.Z` with depth 1, check its `mod.json` version and `herdr-app check`, swap folders with a `.old` fallback), **What's new** (the release page), **Not now** (skip that version) and **Stop checking** (`off: true`). A symlinked mod folder gets no Update button, only "run git pull in <target>". After an update, **Open again** closes the dialog and runs `mod.open`.
- Data file: `~/.config/herdr-skills-manager/routine.json` = `{routine: string[] (the pinned skills, in order), sent: {project: {skill: iso}}}`. The file and key keep their first names so old lists still load.

## Watch out

- A typed slash command is logged by its short name (`/brooks-sweep`), a Skill tool call by its full name (`brooks-lint:brooks-sweep`). Match slash entries on the short name. A typed command plus its tool call counts as two uses.
- `awk` must be POSIX (mawk works): use `[{]` and `[/]` in regexes, not `\{` or `\/`.
- Sibling projects share the encoded prefix (`app` and `app-two`): the `cwd` check removes them.
- The pinned scroll area needs a fixed height; with only `max_h` it fills the dialog.
- `writeTextFile` does not make folders: run `mkdir -p` the first time.
- A mod folder that is a symlink does not hot-reload an open dialog: close and open it again.

## Done when

- `herdr-app check` passes and `npm test` passes.
- With pinned skills in the file, the dialog lists them, and a skill that ran in the focused agent's project shows "ran …"; one that did not shows "never here".
- Typing filters the candidates; Enter adds the first; × removes; the file changes each time.
- Run on an idle Claude Code agent types `/<skill>` into it and the badge changes to "ran just now".
