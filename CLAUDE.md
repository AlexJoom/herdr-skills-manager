# Skills Manager (Herdr mod)

A Herdr app mod: a dialog with the person's pinned skills, whether each one ran in the focused
agent's project, and All skills to pin or unpin. Public repo: https://github.com/AlexJoom/herdr-skills-manager
(topic `herdr-mod`, so it is listed at herdr.dev/mods).

## Files

- `mods/skills-manager/main.js`: the view (dialog). `logic.js`: pure logic and the `sh` scripts.
  `version.js` + `update.js`: the daily update check and the Update button (copied from
  `~/Projects/herdr-db-explorer`; only `REPO` and `NAME` differ).
- `media/`: `demo.mp4` (1080p), `demo.gif` (README), `poster.jpg`, made with StageShow; `media/stageshow/README.md` says how to make them again. Remake them when the dialog changes.
- `test/`: `npm test` (node --test). `RECIPE.md`: the brief to rebuild the mod. `CHANGELOG.md`, `RELEASING.md`.
- Person's data, outside the repo: `~/.config/herdr-skills-manager/routine.json` (the pinned skills;
  the file and the `routine` key keep their old names so old lists load) and
  `~/.config/herdr-app/data/skills-manager/updates.json` (update check).
- Read `~/.config/herdr-app/AGENTS.md` and the `.d.ts` files next to it before you change mod code.

## Rule: Herdr runs only what is released on GitHub

Never copy or link local files into `~/.config/herdr-app/mods/skills-manager`. Every change that
the person should see in Herdr goes out as a release, then it is installed from GitHub.

1. Change the code. Run `npm test` and `herdr-app check mods/skills-manager`.
   `check` draws only the first state: to check another state (a card, a notice), check a scratch
   copy in the scratchpad that starts in that state, never the installed folder.
2. Release (details in `RELEASING.md`):
   - Choose the version: PATCH for fixes, MINOR for features, MAJOR when the person must do work.
   - Set `"version"` in `mods/skills-manager/mod.json` **and** `package.json`.
   - Add a `## X.Y.Z (date)` entry at the top of `CHANGELOG.md`, written for the person.
   - Update `README.md` and `RECIPE.md` when what the person sees changes.
   - When what the person sees changes, retake `preview.png` (README and herdr.dev/mods show it) from the
     installed release: open the dialog, `herdr-app shot`, crop to the dialog with `ffmpeg -vf crop=...`.
     It is not in the mod folder, so a new preview alone needs a commit and push, not a release.
   - Commit `release: X.Y.Z`, `git tag -a vX.Y.Z -m "Skills Manager X.Y.Z"`, `git push origin main vX.Y.Z`,
     `gh release create vX.Y.Z --title "Skills Manager X.Y.Z" --notes-file <the CHANGELOG entry>`.
   - Ask the person before you push, tag or release, unless they said so in this session.
3. Install from GitHub, the way the Update button does it: clone only the tag
   (`git clone --depth 1 --branch vX.Y.Z`), check that its `mod.json` has that version, run
   `herdr-app check` on it, move the installed folder to `<folder>.old`, copy
   `mods/skills-manager` in, and move `.old` back if the copy fails.
4. Verify: `diff -r -x gpui-kit.d.ts -x jsconfig.json <fresh clone of the tag>/mods/skills-manager ~/.config/herdr-app/mods/skills-manager`
   must print nothing (Herdr writes those two files). Then `herdr-app status` must show no errors.
   Open the dialog (`herdr-app do mod.open --name skills-manager`), take `herdr-app shot`, look at it,
   and run the same command again to close it.

## How people find the mod

- The [Herdr gallery](https://herdr.dev/gallery/?type=mods) lists the mod because the repository has
  the topic `herdr-mod`. It updates within one hour after a push.
- The gallery card shows the name (the `# Skills Manager` heading of `RECIPE.md`) and `preview.png`. Its
  blurb is the first paragraph of `RECIPE.md`, and the gallery cuts it at 500 characters.
- The search only filters: a mod shows when the query is in its name, blurb or owner. The order comes
  from the stars (Popular) or from the last push (New), not from the match.
- So keep the words that people search for in the first paragraph of `RECIPE.md`: skills, pin, Claude
  Code, routine, lint, code review, security audit, transcripts, history, slash command, Codex, prompt
  and plugin. Keep it under 500 characters. Do not put other text before the first heading.
- To see the live data, read `https://assets.herdr.dev/mods/index.json`.

## Good to know

- You cannot click or type in Herdr. Say what you could not test, and ask the person to try it.
- Close and open the dialog again to see a new version; an open dialog keeps the old code.
- The update check is the mod's only network request. Keep it that way, and say so in the README.
- Keep `README.md`, `RECIPE.md` and the UI words the same ("pinned skills", "Pin", "Unpin").
