// Skills manager: your pinned skills, the ones you run often on every project (saved as "routine"), whether each
// one ever ran in the project of the focused agent, and one click to make that agent run it.
//
// Opened as a dialog (`mod.open {name: "skills-manager"}`, or the palette entry). The routine
// is one JSON file for every project: ~/.config/herdr-skills-manager/routine.json.
// "Ran here" comes from Claude Code's transcripts for the project (Skill tool calls and
// typed slash commands), plus the runs this mod sent. When the target agent stops working, the
// dialog reads the history again; when the target is another agent, it reads everything again.

import { View, div, svg } from "gpui-kit";
import { v_flex, h_flex, InputState, Input } from "gpui-base";
import {
  exec, hc, home, readTextFile, writeTextFile, run, theme, props, closeOverlay,
  spaces, panes, agents, focused, notify, checking,
} from "herdr";
import {
  normalizeConfig, serializeConfig, parseHistory, runsOf, ago, promptFor,
  encodeProject, HISTORY_SCAN, SKILL_SCAN, parseSkills,
  pluginOf, groupBy, moveInGroup, skillGroups, agentChange,
} from "./logic.js";
import { checkForUpdate, installVersion, openLink, skipVersion, stopChecking } from "./update.js";

const DIR = () => `${home()}/.config/herdr-skills-manager`;
const FILE = () => `${DIR()}/routine.json`;

// The agent the buttons talk to: the focused one, else the first in the focused tab, then space.
function targetAgent() {
  const all = agents(), f = focused();
  return all.find((a) => a.focused)
    ?? (f ? all.find((a) => a.tab === f.tab) ?? all.find((a) => a.space === f.space) : null)
    ?? null;
}

function contextOf(agent) {
  const f = focused();
  const pane = agent ? panes().find((p) => p.pane === agent.pane) : f?.pane ? panes().find((p) => p.pane === f.pane) : null;
  const spaceId = agent?.space ?? f?.space;
  const space = spaces().find((s) => s.id === spaceId);
  return { cwd: pane?.cwd || f?.cwd || space?.folder || null, machine: space?.machine ?? null };
}

async function projectRoot(cwd, on) {
  if (!cwd) return null;
  const r = await exec("git", ["rev-parse", "--show-toplevel"], { cwd, on }).catch(() => null);
  return r?.code === 0 ? r.stdout.trim() : cwd;
}

async function installedSkills(root, on) {
  const h = on ? (await exec("sh", ["-c", 'printf %s "$HOME"'], { on }).catch(() => null))?.stdout.trim() || home() : home();
  const pairs = [];
  if (root && root !== h) pairs.push(["", `${root}/.claude/skills`]);
  pairs.push(["", `${h}/.claude/skills`], ["", `${h}/.agents/skills`]);
  const raw = await readTextFile(`${h}/.claude/plugins/installed_plugins.json`, { on }).catch(() => null);
  try {
    for (const [id, list] of Object.entries(JSON.parse(raw ?? "{}").plugins ?? {})) {
      const plugin = id.split("@")[0];
      for (const p of list) if (p?.installPath) pairs.push([`${plugin}:`, `${p.installPath}/skills`]);
    }
  } catch { /* no plugins file */ }
  const r = await exec("sh", ["-c", SKILL_SCAN, "skills", ...pairs.flat()], { on });
  return parseSkills(r.stdout, (pre, path) => (pre ? "Plugin" : root && path.startsWith(`${root}/`) ? "Project" : "User"));
}

async function history(root, on) {
  const h = on ? (await exec("sh", ["-c", 'printf %s "$HOME"'], { on }).catch(() => null))?.stdout.trim() || home() : home();
  const r = await exec("sh", ["-c", HISTORY_SCAN, "history", root, `${h}/.claude/projects`, encodeProject(root)], { on, timeout: 60000 });
  return parseHistory(r.stdout);
}

export default class SkillsManager extends View {
  init(_props, cx) {
    this.handle = cx.focus_handle();
    this.config = { routine: [], sent: {} };
    this.configText = null;
    this.skills = [];
    this.history = new Map();
    this.root = null;
    this.machine = null;
    this.loading = false;
    this.reading = false; // a history-only read is running
    this.again = false;   // read the history once more when the running read ends
    this.watched = undefined; // the target agent at the last render: { address, status } or null
    this.error = null;
    // Which groups are open, per viewer: "r:<plugin>" in the routine, "a:<group>" in All skills.
    try { this.open = new Set(JSON.parse(localStorage.getItem("open") ?? "[]")); } catch { this.open = new Set(); }
    this.input = InputState.new({ placeholder: "Search all skills…" });
    this.input.on("change", (_e, cx) => cx.notify());
    this.input.on("submit", (_e, cx) => {
      const pick = this.matches().find((s) => !this.config.routine.includes(s.name))?.name ?? this.input.value().trim();
      if (pick) { this.input.set_value(""); this.add([pick], cx); }
    });
    this.input.focus();
    this.update = null;
    this.confirm = null;
    if (checking()) return;
    this.load(cx);
    cx.spawn(async (cx) => { this.update = await checkForUpdate().catch(() => null); cx.notify(); });
  }

  load(cx) {
    if (this.loading) return;
    this.loading = true;
    this.again = false; // this read covers everything until now
    this.error = null;
    const agent = targetAgent(), { cwd, machine } = contextOf(agent);
    cx.spawn(async (cx) => {
      try {
        await this.readConfig();
        this.machine = machine;
        this.root = await projectRoot(cwd, machine);
        const [skills, hist] = await Promise.all([
          installedSkills(this.root, machine).catch((e) => { this.error = `Cannot list skills: ${e?.message ?? e}`; return this.skills; }),
          this.root ? history(this.root, machine).catch((e) => { this.error = `Cannot read history: ${e?.message ?? e}`; return new Map(); }) : new Map(),
        ]);
        this.skills = skills;
        this.history = hist;
        // The agent stopped working during this read: read its history once more.
        while (this.again && this.root) {
          this.again = false;
          this.history = await history(this.root, machine).catch(() => this.history);
        }
      } catch (e) {
        this.error = String(e?.message ?? e);
      } finally {
        this.loading = false;
        cx.notify();
      }
    });
  }

  // Reads only "ran here" again (not the skills or the file): the target agent stopped working.
  refreshHistory(cx) {
    this.again = true;
    if (this.loading || this.reading || !this.root) return; // the running read sees `again`
    this.reading = true;
    cx.spawn(async (cx) => {
      try {
        while (this.again) {
          this.again = false;
          const root = this.root;
          const hist = await history(root, this.machine).catch(() => null);
          if (hist && root === this.root) this.history = hist;
        }
      } finally {
        this.reading = false;
        cx.notify();
      }
    });
  }

  // Herdr renders again when its agents change: act when the target agent changes or stops working.
  watchAgent(agent, cx) {
    if (checking()) return;
    const now = agent ? { address: agent.address, status: agent.status } : null;
    const what = agentChange(this.watched, now);
    if (what === "load" && this.loading) return; // keep the old target: the render after this load tries again
    this.watched = now;
    if (what === "load") this.load(cx);
    else if (what === "history") this.refreshHistory(cx);
  }

  async readConfig() {
    this.configText = await readTextFile(FILE()).catch(() => null);
    this.config = normalizeConfig(this.configText);
  }

  // Applies `change` to the newest file and saves it; one retry if another copy wrote first.
  save(change, cx) {
    change(this.config);
    cx.notify();
    cx.spawn(async (cx) => {
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          if (this.configText === null) await exec("mkdir", ["-p", DIR()]);
          const next = serializeConfig(this.config);
          await writeTextFile(FILE(), next, this.configText);
          this.configText = next;
          return;
        } catch (e) {
          if (attempt === 1) { this.error = `Cannot save ${FILE()}: ${e?.message ?? e}`; cx.notify(); return; }
          await this.readConfig();
          change(this.config);
        }
      }
    });
  }

  add(names, cx) {
    this.save((c) => { for (const n of names) if (!c.routine.includes(n)) c.routine.push(n); }, cx);
  }

  remove(names, cx) {
    this.save((c) => { c.routine = c.routine.filter((n) => !names.includes(n)); }, cx);
  }

  // Every unpin asks first. Remove does it; Cancel and Esc change nothing.
  askRemove(names, cx, group) {
    if (names.length === 0) return;
    this.confirm = { names, group: group ?? null };
    this.handle.focus(); // Enter in the search field must not act while the question is open
    cx.notify();
  }

  answerRemove(yes, cx) {
    const c = this.confirm;
    this.confirm = null;
    if (yes && c) this.remove(c.names, cx); else cx.notify();
  }

  confirmCard(t) {
    const c = this.confirm, one = c.names.length === 1;
    const title = one ? `Unpin ${c.names[0]}?` : `Unpin ${c.names.length} skills from ${c.group ?? "this group"}?`;
    const detail = one
      ? "It leaves Your pinned skills. The skill stays installed, and you can pin it again from All skills."
      : `${c.names.join(", ")}. They leave Your pinned skills. The skills stay installed, and you can pin them again from All skills.`;
    const button = (id, label, bg, fg, border, onClick) => h_flex().id(id).h(30).px(14).items_center().rounded(7)
      .border_1().border_color(border).bg(bg).text_color(fg).cursor_pointer().hover((s) => s.opacity(0.88))
      .on_click((_e, cx) => { cx.stop_propagation(); onClick(cx); }).child(label);
    // Two layers: a see-through dim layer, so the dialog still shows behind, and the card on top.
    return div().id("confirm-cover").absolute().inset_0()
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
      .child(div().absolute().inset_0().bg(t.background).opacity(0.6))
      .child(div().absolute().inset_0().flex().items_center().justify_center()
      .child(v_flex().id("confirm-card").w(420).p(18).gap(12).rounded(8).bg(t.popover).border_1().border_color(t.border).shadow_lg().text_size(13)
        .child(div().text_size(15).font_semibold().text_color(t.foreground).child(title))
        .child(div().max_h(160).text_color(t.muted).child(detail))
        .child(h_flex().justify_end().gap(8).text_size(12)
          .child(button("confirm-no", "Cancel", t.raised, t.foreground, t.input, (cx) => this.answerRemove(false, cx)))
          .child(button("confirm-yes", "Remove", t.ansi1, t.accent_foreground, t.ansi1, (cx) => this.answerRemove(true, cx))))));
  }

  move(name, by, cx) {
    this.save((c) => { c.routine = moveInGroup(c.routine, name, by); }, cx);
  }

  toggleOpen(key, cx) {
    if (this.open.has(key)) this.open.delete(key); else this.open.add(key);
    try { localStorage.setItem("open", JSON.stringify([...this.open])); } catch { /* per-viewer only */ }
    cx.notify();
  }

  runSkills(names, cx) {
    if (names.length === 0) return;
    const agent = targetAgent(), root = this.root;
    const text = promptFor(names, agent?.app ?? agent?.program?.name);
    const mark = () => this.save((c) => {
      if (!root) return;
      const at = new Date().toISOString();
      c.sent[root] = { ...(c.sent[root] ?? {}) };
      for (const n of names) c.sent[root][n] = at;
    }, cx);
    if (!agent) {
      const { cwd } = contextOf(null);
      run("tab.new", { name: names.length === 1 ? names[0].split(":").pop() : "skills", argv: ["claude"], task: text, ...(cwd ? { folder: cwd } : {}) });
      mark();
      closeOverlay(props()?.overlay);
      return;
    }
    if (agent.status === "blocked") {
      notify({ title: "Agent is waiting for you", body: "Answer its question first, then run the skill.", level: "warning" });
      return;
    }
    mark();
    cx.spawn(async (cx) => {
      const r = await hc(["send", agent.address, text]).catch((e) => ({ code: 1, stderr: String(e?.message ?? e) }));
      if (r.code !== 0) {
        this.error = `Send failed: ${(r.stderr || r.stdout || "").trim()}`;
        cx.notify();
        return;
      }
      notify({ title: `Sent to ${agent.tab_name || agent.program?.name || agent.address}`, body: text, level: "success", timeout: 4000 });
      closeOverlay(props()?.overlay);
      run("agent.focus", { terminal: agent.address });
    });
  }

  matches() {
    const q = this.input.value().trim().toLowerCase();
    return this.skills.filter((s) => !q || s.name.toLowerCase().includes(q) || s.description.toLowerCase().includes(q));
  }

  // --- small parts -------------------------------------------------------------------------

  btn(t, id, label, tip, onClick, strong) {
    return div().id(id).flex_none().h(24).px(10).flex().items_center().rounded(6)
      .text_size(12).cursor_pointer().tooltip(tip)
      .bg(strong ? t.solid : t.background).text_color(strong ? t.solid_foreground : t.muted)
      .border_1().border_color(strong ? t.solid : t.border)
      .hover((s) => (strong ? s.opacity(0.85) : s.bg(t.hover).text_color(t.foreground)))
      .on_click((_e, cx) => { cx.stop_propagation(); onClick(cx); }).child(label);
  }

  icon(t, id, label, tip, onClick, hoverColor) {
    return div().id(id).w(18).flex_none().text_center().text_color(t.dim).cursor_pointer()
      .hover((s) => s.text_color(hoverColor ?? t.foreground)).tooltip(tip)
      .on_click((_e, cx) => { cx.stop_propagation(); onClick(cx); }).child(label);
  }

  pin(t) {
    return svg("mods/skills-manager/pin.svg").size(13).flex_none().text_color(t.accent);
  }

  chevron(t, open) {
    return div().w(12).flex_none().text_size(10).text_color(t.dim).child(open ? "▾" : "▸");
  }

  badge(t, id, runs) {
    if (!this.root) return null;
    const last = ago(runs.last);
    return last
      ? div().id(id).flex_none().text_size(11).text_color(t.done).tooltip(`${runs.count} use${runs.count === 1 ? "" : "s"} in this project`).child(`ran ${last}`)
      : div().id(id).flex_none().text_size(11).text_color(t.blocked).tooltip("No run found in this project's Claude Code history").child("never here");
  }

  // --- My routine --------------------------------------------------------------------------

  routineRow(t, r, indent) {
    const name = r.name, id = `r-${name}`;
    const skill = this.skills.find((s) => s.name === name);
    const shown = indent ? name.slice(name.indexOf(":") + 1) : name;
    const b = this.badge(t, `${id}-b`, r.runs);
    return h_flex().id(id).flex_none().pl(indent ? 32 : 10).pr(10).py(6).gap(10).items_center().rounded(7).hover((s) => s.bg(t.hover))
      .child(v_flex().id(`${id}-t`).flex_1().min_w(0).gap(1).when(Boolean(skill?.description), (el) => el.tooltip(skill.description))
        .child(h_flex().gap(6).items_center().min_w(0)
          .child(this.pin(t))
          .child(div().truncate().text_color(t.foreground).child(shown))
          .when(!skill && this.skills.length > 0, (el) => el.child(div().flex_none().text_size(10).text_color(t.dim)
            .px(5).rounded(4).border_1().border_color(t.border).child("not installed"))))
        .when(Boolean(skill?.description), (el) => el.child(div().truncate().text_size(11).text_color(t.dim).child(skill.description))))
      .when(Boolean(b), (el) => el.child(b))
      .child(h_flex().flex_none().gap(2)
        .child(this.icon(t, `${id}-u`, "↑", "Move up", (cx) => this.move(name, -1, cx)))
        .child(this.icon(t, `${id}-d`, "↓", "Move down", (cx) => this.move(name, 1, cx)))
        .child(this.icon(t, `${id}-x`, "×", "Unpin", (cx) => this.askRemove([name], cx), t.ansi1)))
      .child(this.btn(t, `${id}-r`, "Run", "Ask the agent to run this skill now", (cx) => this.runSkills([name], cx), true));
  }

  routineGroup(t, g) {
    const key = `r:${g.key}`, open = this.open.has(key), names = g.items.map((r) => r.name);
    const missing = g.items.filter((r) => !r.runs.last).map((r) => r.name);
    const status = !this.root ? null : missing.length
      ? div().flex_none().text_size(11).text_color(t.blocked).child(`${missing.length} never here`)
      : div().flex_none().text_size(11).text_color(t.done).child("all ran here");
    const runNames = missing.length ? missing : names;
    const head = h_flex().id(`rg-${g.key}`).flex_none().px(10).py(7).gap(8).items_center().rounded(7).cursor_pointer()
      .hover((s) => s.bg(t.hover)).on_click((_e, cx) => this.toggleOpen(key, cx))
      .child(this.chevron(t, open))
      .child(this.pin(t))
      .child(div().flex_1().min_w(0).truncate().font_semibold().child(g.key))
      .child(div().flex_none().text_size(11).text_color(t.dim).child(`${names.length} skills`))
      .when(Boolean(status), (el) => el.child(status))
      .child(this.icon(t, `rg-${g.key}-x`, "×", `Unpin all ${names.length}`, (cx) => this.askRemove(names, cx, g.key), t.ansi1))
      .child(this.btn(t, `rg-${g.key}-r`, missing.length && missing.length < names.length ? `Run ${missing.length}` : "Run",
        `Run ${runNames.length === names.length ? "all of them" : "the ones not run here"}: ${runNames.join(", ")}`, (cx) => this.runSkills(runNames, cx), true));
    return [head, ...(open ? g.items.map((r) => this.routineRow(t, r, true)) : [])];
  }

  // --- All skills --------------------------------------------------------------------------

  allRow(t, s, inRoutine) {
    const id = `a-${s.name}`, shown = pluginOf(s.name) ? s.name.slice(s.name.indexOf(":") + 1) : s.name;
    return h_flex().id(id).flex_none().pl(32).pr(10).py(5).gap(9).items_center().rounded(7).hover((st) => st.bg(t.hover))
      .child(v_flex().id(`${id}-t`).flex_1().min_w(0).when(Boolean(s.description), (el) => el.tooltip(s.description))
        .child(div().truncate().text_color(t.foreground).child(shown))
        .when(Boolean(s.description), (el) => el.child(div().truncate().text_size(11).text_color(t.dim).child(s.description))))
      .child(inRoutine
        ? div().id(`${id}-on`).flex_none().h(24).px(9).flex().items_center().rounded(6).text_size(12).cursor_pointer()
          .text_color(t.accent).border_1().border_color(t.accent).tooltip("Pinned. Click to unpin.")
          .hover((st) => st.text_color(t.ansi1).border_color(t.ansi1)).on_click((_e, cx) => this.askRemove([s.name], cx)).child("✓ Pinned")
        : this.btn(t, `${id}-add`, "+ Pin", "Pin this skill", (cx) => this.add([s.name], cx)));
  }

  allGroup(t, g, searching, inRoutine) {
    const key = `a:${g.key}`, open = searching || this.open.has(key);
    const names = g.items.map((s) => s.name), have = names.filter((n) => inRoutine.has(n)).length;
    const all = have === names.length;
    const head = h_flex().id(`ag-${g.key}`).flex_none().px(10).py(7).gap(8).items_center().rounded(7).cursor_pointer()
      .hover((s) => s.bg(t.hover)).on_click((_e, cx) => this.toggleOpen(key, cx))
      .child(this.chevron(t, open))
      .child(div().flex_1().min_w(0).truncate().font_semibold().child(g.label))
      .child(div().flex_none().text_size(11).text_color(have ? t.accent : t.dim).child(have ? `${have} of ${names.length} pinned` : `${names.length}`))
      .child(this.btn(t, `ag-${g.key}-b`, all ? "Unpin all" : "Pin all",
        all ? `Unpin all ${names.length}` : `Pin all ${names.length}`,
        (cx) => (all ? this.askRemove(names, cx, g.label) : this.add(names, cx))));
    return [head, ...(open ? g.items.map((s) => this.allRow(t, s, inRoutine.has(s.name))) : [])];
  }

  // A newer release is on GitHub: what it is, and a way to install it, read about it, or hush.
  updateBanner(t) {
    const u = this.update;
    const link = (id, label, tooltip, onClick, solid = false) => div().id(id).flex_none().px(8).h(22).flex().items_center().rounded(5).text_size(11)
      .when(solid, (e) => e.bg(t.accent).text_color(t.accent_foreground).font_semibold())
      .when(!solid, (e) => e.text_color(t.muted).hover((s) => s.bg(t.hover)))
      .cursor_pointer().tooltip(tooltip).on_click((_e, cx) => onClick(cx)).child(label);
    const hide = (cx, fn) => { this.update = null; cx.notify(); cx.spawn(async () => { await fn(); }); };
    const body = u.done
      ? `Version ${u.latest} is installed. Open the dialog again to use it.`
      : u.busy ? `Installing version ${u.latest}…`
        : u.kind === "link" ? `Version ${u.latest} is available (you have ${u.current}). This mod is a link to a folder: run "git pull" in ${u.target}.`
          : `Version ${u.latest} is available. You have ${u.current}.`;
    return v_flex().flex_none().gap(6).px(14).py(8).bg(t.raised).border_b(1).border_color(t.border).text_size(11)
      .child(div().font_semibold().child(u.done ? "Skills Manager is up to date" : "A new version of Skills Manager"))
      .child(div().text_color(t.muted).child(body))
      .when(Boolean(u.error), (e) => e.child(div().text_color(t.ansi1).child(u.error)))
      .when(!u.busy, (e) => e.child(h_flex().gap(4).flex_wrap()
        .when(Boolean(u.done), (e) => e
          .child(link("skm-up-open", "Open again", "Close this dialog and open the new version", () => {
            closeOverlay(props()?.overlay);
            run("mod.open", { name: "skills-manager" });
          }, true)))
        .when(!u.done && u.kind !== "link", (e) => e
          .child(link("skm-up-install", "Update", `Download release ${u.latest} from GitHub and install it in place of ${u.current}`, (cx) => this.installUpdate(cx), true)))
        .when(!u.done, (e) => e
          .child(link("skm-up-notes", "What's new", u.notes, () => { openLink(u.notes); }))
          .child(link("skm-up-skip", "Not now", `Say nothing until a version newer than ${u.latest}`, (cx) => hide(cx, () => skipVersion(u.latest))))
          .child(link("skm-up-off", "Stop checking", "No more checks for new versions. Delete data/skills-manager/updates.json to check again.", (cx) => hide(cx, stopChecking))))));
  }

  installUpdate(cx) {
    const u = this.update;
    if (!u || u.busy) return;
    u.busy = true;
    u.error = null;
    cx.notify();
    cx.spawn(async (cx) => {
      try {
        await installVersion(u.latest);
        u.done = true;
        notify({ title: `Skills Manager ${u.latest} installed`, body: "Open the Skills dialog again to use it.", level: "success", timeout: 8000 });
      } catch (e) {
        u.error = `The update failed, nothing changed: ${e?.message ?? e}`;
      }
      u.busy = false;
      cx.notify();
    });
  }

  render(cx) {
    const t = theme();
    const agent = targetAgent();
    this.watchAgent(agent, cx);
    const sent = (this.root && this.config.sent[this.root]) || {};
    const routine = this.config.routine.map((name) => ({ name, runs: runsOf(name, this.history, sent[name]) }));
    const missing = routine.filter((r) => !r.runs.last).map((r) => r.name);
    const inRoutine = new Set(this.config.routine);
    const q = this.input.value().trim();
    const project = this.root ? this.root.split("/").pop() : "no project";
    const target = agent ? `→ ${agent.program?.name ?? "agent"} in ${agent.pane_name || agent.space_name}` : "→ new Claude tab";

    // A plugin with two or more routine skills is one group; anything else is a plain row.
    const routineRows = groupBy(routine, (r) => pluginOf(r.name) || `\0${r.name}`)
      .flatMap((g) => (g.items.length > 1 ? this.routineGroup(t, g) : [this.routineRow(t, g.items[0], false)]));
    const groups = skillGroups(this.matches());

    const header = h_flex().h(44).flex_none().px(14).gap(10).items_center().border_b(1).border_color(t.border)
      .child(div().font_semibold().child("Skills"))
      .child(div().id("proj").text_color(t.muted).truncate().tooltip(this.root ?? "No folder").child(project))
      .child(div().flex_1())
      .child(div().id("target").flex_none().text_size(11).text_color(t.dim)
        .tooltip(agent ? `Sends to terminal ${agent.address} (${agent.title})` : "No agent in this space: a new tab starts Claude with the skill").child(target))
      .child(div().id("reload").flex_none().text_color(t.dim).cursor_pointer().hover((s) => s.text_color(t.foreground))
        .tooltip("Read again").on_click((_e, cx) => this.load(cx)).child(this.loading || this.reading ? "…" : "⟳"));

    const sectionHead = (label, extra, sub) => h_flex().flex_none().px(14).pt(10).pb(4).gap(8).items_center()
      .child(div().text_size(11).font_semibold().text_color(t.muted).child(label))
      .when(Boolean(sub), (el) => el.child(div().text_size(11).text_color(t.dim).child(sub)))
      .child(div().flex_1())
      .when(Boolean(extra), (el) => el.child(extra));

    const runMissing = missing.length > 0 && this.root ? div().id("run-missing").h(22).px(8).flex().items_center()
      .rounded(6).text_size(11).cursor_pointer().text_color(t.foreground).border_1().border_color(t.border)
      .hover((s) => s.bg(t.hover)).tooltip(missing.join(", "))
      .on_click((_e, cx) => this.runSkills(missing, cx)).child(`Run the ${missing.length} not run here`) : null;

    const routineList = v_flex().id("routine").flex_none().h(Math.min(250, Math.max(1, routineRows.length) * 50)).overflow_y_scrollbar().px(4).gap(1)
      .children(routineRows)
      .when(routine.length === 0, (el) => el.child(div().px(10).py(8).text_size(12).text_color(t.dim)
        .child("No pinned skills yet. Pin skills from All skills below.")));

    const field = h_flex().flex_none().mx(14).h(30).px(8).items_center().rounded(6).border_1().border_color(t.input).bg(t.background)
      .child(Input.new(this.input).flex_1().h_full().text_size(12.5).text_color(t.foreground));
    const exact = q && (this.skills.some((s) => s.name === q) || inRoutine.has(q));
    const allList = v_flex().id("all").flex_1().min_h(0).overflow_y_scrollbar().p(4).mt(6).gap(1)
      .when(Boolean(q) && !exact, (el) => el.child(h_flex().id("add-typed").flex_none().px(10).py(6).gap(8).rounded(7).cursor_pointer()
        .hover((s) => s.bg(t.hover)).on_click((_e, cx) => { this.input.set_value(""); this.add([q], cx); })
        .child(div().text_color(t.accent).child("+"))
        .child(div().text_color(t.foreground).child(`Add “${q}” by name`))
        .child(div().text_size(11).text_color(t.dim).child("(built-in or not installed yet)"))))
      .children(groups.flatMap((g) => this.allGroup(t, g, Boolean(q), inRoutine)))
      .when(groups.length === 0 && !q, (el) => el.child(div().p(8).text_size(12).text_color(t.dim)
        .child(this.loading ? "Reading skills…" : "No installed skills found")));

    return v_flex().id("skills-manager").relative().track_focus(this.handle).w_full().h(640).min_h(0).text_color(t.foreground).text_size(13)
      .on_key_down((e, cx) => {
        if (e.key !== "escape") return;
        if (this.confirm) this.answerRemove(false, cx); // Esc only closes the question
        else closeOverlay(props()?.overlay);
        cx.stop_propagation();
      })
      .child(header)
      .when(Boolean(this.update), (el) => el.child(this.updateBanner(t)))
      .when(Boolean(this.error), (el) => el.child(div().flex_none().px(14).pt(8).text_size(11).text_color(t.ansi1).child(this.error)))
      .child(sectionHead("YOUR PINNED SKILLS", runMissing, "You run these often."))
      .child(routineList)
      .child(div().flex_none().mt(8).h(1).bg(t.border))
      .child(sectionHead("ALL SKILLS", div().text_size(11).text_color(t.dim).child(`${this.skills.length} installed`)))
      .child(field)
      .child(allList)
      .when(Boolean(this.confirm), (el) => el.child(this.confirmCard(t)));
  }
}
