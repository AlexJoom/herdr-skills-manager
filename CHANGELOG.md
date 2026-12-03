# Changelog

All versions of Skills Manager. Each version has a tag `vX.Y.Z` and a GitHub release with the same notes.
The version in `mods/skills-manager/mod.json` is the version of the files.

## 1.2.0 (2026-12-03)

- **"Ran here" refreshes by itself.** When the agent stops working (it is done, or it waits for you),
  the dialog reads the project's history again. A skill that the agent ran shows `ran just now` without
  ⟳ or opening the dialog again.
- When the dialog's agent changes (for example, you focus an agent in another project), the dialog
  reads the project, the skills and the history again.
- Works with Herdr 0.1.19.

## 1.1.1 (2026-11-28)

- **Unpin question: see-through backdrop.** The dialog now shows dimmed behind the question, not
  hidden by a black screen.

## 1.1.0 (2026-11-28)

- **Your pinned skills.** "My routine" is now "Your pinned skills", with the line "You run these often."
  Each pinned skill and each plugin group has a pin icon.
- One name everywhere: **+ Pin** / **✓ Pinned**, **Pin all** / **Unpin all**, and "K of N pinned" in
  All skills. Your list stays in the same file, so nothing is lost.
- **Ask before unpin.** Every way to unpin (× on a skill or a group, **✓ Pinned**, **Unpin all**) now
  asks first, with the skill's name or the number of skills and the group. **Remove** unpins;
  **Cancel** and Esc change nothing.

## 1.0.0 (2026-11-28)

- **My routine.** One global list of the skills you run on every project, in
  `~/.config/herdr-skills-manager/routine.json`. Remove skills and put them in order. Skills from the
  same plugin show as one group that you can open and close, with its own **Run** button.
- **Ran here?** For the project of the focused agent, each skill shows `ran 3d ago` or `never here`,
  from Claude Code's transcripts and from the runs that this mod sent.
- **Run.** Types the skill into the focused agent (`/plugin:skill` for Claude Code). **Run the N not run
  here** sends all missing skills in one message. With no agent in the space, a new Claude tab starts
  with the skill.
- **All skills.** Every installed skill in groups (This project, My skills, one group per plugin), closed
  until you click them, with **+ Add** / **✓ In routine** and **Add all** / **Remove all**, and a search
  that opens the groups with a match.
- **New versions.** Once a day, Skills Manager reads the release tags from GitHub. When a newer release
  is available, the dialog says so, with **Update**, **What's new**, **Not now** and **Stop checking**.
