# Skills Manager for Herdr

Keep one list of the skills you run on every project. For the project of the focused agent, see if each skill ran there before, and tell the agent to run it with one click.

![Skills Manager: open the dialog, see which pinned skills never ran here, pin a skill, run one in your agent](media/demo.gif)

The animation uses a fictional project. [media/demo.mp4](media/demo.mp4) is the same animation in 1080p.

If Skills Manager helps you, please star this repository. The [Herdr gallery](https://herdr.dev/gallery/?type=mods)
sorts mods by stars, so a star helps other people find it.

## What it does

- **Your pinned skills**: the skills you run often, one global list for all projects, each with a pin icon. Unpin skills and put them in order. When two or more skills come from the same plugin, they show as one group that you can open and close. The group row has its own Run button.
- **Ran here?** For each skill, the dialog shows `ran 3d ago` or `never here` for the current project. It reads this from Claude Code's transcripts (`~/.claude/projects/…`): Skill tool calls and slash commands that you typed. It also counts the runs that this mod sent. When the agent stops working, the dialog reads the history again, so a new run shows without a reload.
- **Run**: sends the skill to the focused agent (`/plugin:skill` for Claude Code, a plain request for other agents). **Run the N not run here** sends all missing skills in one message.
- No agent in the space? Run opens a new tab with Claude and the skill as its first message.
- **All skills**: every installed skill (project `.claude/skills`, `~/.claude/skills`, `~/.agents/skills` and Claude Code plugin skills), in groups: This project, My skills, then one group per plugin. Groups are closed until you click them. Each skill has **+ Pin** / **✓ Pinned**, and each group has **Pin all** / **Unpin all**. Every unpin asks first (**Remove** or **Cancel**). Search opens all groups that have a match. You can also add a name that is not installed yet (for example a built-in skill).

The project is the git repository of the agent's folder (or the folder itself).

## Install

### With your agent (the Herdr way)

In a terminal inside Herdr, give your coding agent this prompt. Use the copy button at the right of the box:

```text
Read ~/.config/herdr-app/AGENTS.md, then add this mod: https://github.com/AlexJoom/herdr-skills-manager
```

The agent reads [RECIPE.md](RECIPE.md) and all the files, copies the mod into
`~/.config/herdr-app/mods/skills-manager` and checks it. The mod is a dialog, so your layout does not change.

### By hand

```sh
git clone https://github.com/AlexJoom/herdr-skills-manager
cp -R herdr-skills-manager/mods/skills-manager ~/.config/herdr-app/mods/
herdr-app check ~/.config/herdr-app/mods/skills-manager
```

### Open it

Open it from the command palette (`Ctrl+Shift+P`): **Skills: View skills you want to run regularly in this Space**. Or bind a key in `~/.config/herdr-app/keys.json`:

```json
{ "global": { "ctrl-shift-k": "mod.open:skills-manager" } }
```

## Where data is kept

Your pinned skills are in `~/.config/herdr-skills-manager/routine.json` (`routine` is the list of pinned skills, in order):

```json
{
  "routine": ["modern-web-guidance:modern-web-guidance", "brooks-lint:brooks-sweep"],
  "sent": { "/home/me/Projects/app": { "brooks-lint:brooks-sweep": "2026-11-28T19:00:00.000Z" } }
}
```

You (or an agent) can edit the file. The dialog reads it each time it opens.

## What it touches

- **Programs**: `sh`, `grep`, `awk`, `sed` (to read skills and transcripts), `git rev-parse`, `mkdir`, `hc send` (to type into the agent), and for updates `git ls-remote`, `git clone`, `herdr-app check`, `cp`, `mv`, `rm` and `xdg-open`.
- **Files**: reads `SKILL.md` files, `~/.claude/plugins/installed_plugins.json` and `~/.claude/projects/<project>*/*.jsonl`. Writes `~/.config/herdr-skills-manager/routine.json`, and `~/.config/herdr-app/data/skills-manager/updates.json` for the update check. **Update** replaces its own folder `~/.config/herdr-app/mods/skills-manager`.
- **Network**: one request, at most once a day: `git ls-remote --tags` on this GitHub repo, to see if a newer release exists. It sends nothing else. To turn it off, click **Stop checking** in the update notice, or write `{"off": true}` to `~/.config/herdr-app/data/skills-manager/updates.json`.

## Updates

Herdr does not update a mod that you installed from GitHub. So Skills Manager checks for new releases itself (see above). When a newer version exists, the dialog shows **Update**, **What's new**, **Not now** and **Stop checking**. **Update** downloads only that release, checks it with `herdr-app check`, and puts it in place of the old folder. If your mod folder is a link to a git clone, run `git pull` in the clone instead. The versions are in `CHANGELOG.md`.

## Limits

- Run history comes from Claude Code transcripts only. Runs in other agents (Codex, pi) show only if this mod sent them.
- If Claude Code deletes old transcripts (`cleanupPeriodDays`), older runs disappear from the history.
- A typed slash command is matched by its short name, so two plugins with the same skill name share history.
- Spaces on other machines work: the reads run on that machine.

## Develop

```sh
npm test
```

`mods/skills-manager/logic.js` has the pure logic and the shell scripts; `test/` checks them with `node --test`.

## More Herdr tools

See my other Herdr tools at [alexandrostzoumas.com/tools/herdr](https://alexandrostzoumas.com/tools/herdr/).

Licensed under the [Apache License 2.0](LICENSE).
