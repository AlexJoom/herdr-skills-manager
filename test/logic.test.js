import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  frontmatter, encodeProject, parseHistory, runsOf, ago, promptFor,
  normalizeConfig, serializeConfig, HISTORY_SCAN, SKILL_SCAN, parseSkills, agentChange,
} from "../mods/skills-manager/logic.js";

test("frontmatter reads name, quoted and folded description", () => {
  const m = frontmatter("---\nname: brooks-sweep\ndescription: >\n  Full sweep\n  of all\n---\nbody");
  assert.equal(m.name, "brooks-sweep");
  assert.equal(m.description, "Full sweep of all");
  assert.equal(frontmatter('---\ndescription: "quoted"\n---').description, "quoted");
  assert.deepEqual(frontmatter("no frontmatter"), {});
});

test("encodeProject matches Claude Code's folder names", () => {
  assert.equal(encodeProject("/home/alex/Projects/my.app"), "-home-alex-Projects-my-app");
});

test("runsOf joins tool calls, typed slash commands and own sends", () => {
  const h = parseHistory([
    "2026-11-01T00:00:00Z\tbrooks-lint:brooks-sweep",
    "2026-11-03T00:00:00Z\t/brooks-sweep",
    "2026-11-02T00:00:00Z\tother:brooks-sweep-x",
    "2026-11-04T00:00:00Z\t/clear",
  ].join("\n"));
  assert.deepEqual(runsOf("brooks-lint:brooks-sweep", h), { count: 2, last: "2026-11-03T00:00:00Z" });
  assert.deepEqual(runsOf("never", h), { count: 0, last: null });
  assert.deepEqual(runsOf("never", h, "2026-11-05T00:00:00Z"), { count: 1, last: "2026-11-05T00:00:00Z" });
});

test("ago", () => {
  const now = Date.parse("2026-11-10T00:00:00Z");
  assert.equal(ago(null, now), null);
  assert.equal(ago("2026-11-09T23:59:30Z", now), "just now");
  assert.equal(ago("2026-11-09T22:00:00Z", now), "2h ago");
  assert.equal(ago("2026-11-07T00:00:00Z", now), "3d ago");
});

test("promptFor", () => {
  assert.equal(promptFor(["a:b"], "claude-code"), "/a:b");
  assert.match(promptFor(["a:b"], "codex"), /Use the a:b skill/);
  assert.match(promptFor(["x", "y"], "claude-code"), /x, y\.$/);
});

test("config round trip drops junk and duplicates", () => {
  const c = normalizeConfig('{"routine":["a"," a ",{"skill":"b"},3],"sent":{"/p":{"a":"t"}}}');
  assert.deepEqual(c, { routine: ["a", "b"], sent: { "/p": { a: "t" } } });
  assert.deepEqual(normalizeConfig("not json"), { routine: [], sent: {} });
  assert.deepEqual(normalizeConfig(serializeConfig(c)), c);
});

test("HISTORY_SCAN reads a project's transcripts and skips sibling projects", () => {
  const base = mkdtempSync(join(tmpdir(), "skm-"));
  const root = "/work/app", sibling = "/work/app-two";
  const line = (cwd, type, extra) => JSON.stringify({ cwd, type, timestamp: "2026-11-01T10:00:00Z", ...extra });
  const tool = { message: { content: [{ type: "tool_use", name: "Skill", input: { skill: "brooks-lint:brooks-sweep" } }] } };
  const typed = { message: { content: "<command-name>/brooks-health</command-name>" } };
  mkdirSync(join(base, encodeProject(root)));
  writeFileSync(join(base, encodeProject(root), "s.jsonl"), [line(root, "assistant", tool), line(`${root}/sub`, "user", typed), line(root, "user", {})].join("\n"));
  mkdirSync(join(base, encodeProject(sibling)));
  writeFileSync(join(base, encodeProject(sibling), "s.jsonl"), line(sibling, "assistant", tool));
  const out = execFileSync("sh", ["-c", HISTORY_SCAN, "h", root, base, encodeProject(root)]).toString();
  const h = parseHistory(out);
  assert.deepEqual([...h.keys()].sort(), ["/brooks-health", "brooks-lint:brooks-sweep"]);
  assert.equal(h.get("brooks-lint:brooks-sweep").count, 1);
});

test("SKILL_SCAN + parseSkills list skills with plugin prefixes", () => {
  const base = mkdtempSync(join(tmpdir(), "skm-"));
  mkdirSync(join(base, "user", "alpha"), { recursive: true });
  writeFileSync(join(base, "user", "alpha", "SKILL.md"), "---\nname: alpha\ndescription: A\n---\n");
  mkdirSync(join(base, "plug", "beta"), { recursive: true });
  writeFileSync(join(base, "plug", "beta", "SKILL.md"), "---\ndescription: B\n---\n");
  const out = execFileSync("sh", ["-c", SKILL_SCAN, "s", "", join(base, "user"), "pl:", join(base, "plug"), "", join(base, "missing")]).toString();
  const rows = parseSkills(out);
  assert.deepEqual(rows.map((r) => [r.name, r.scope, r.description]), [["alpha", "User", "A"], ["pl:beta", "Plugin", "B"]]);
});

import { pluginOf, groupBy, moveInGroup, skillGroups } from "../mods/skills-manager/logic.js";

test("pluginOf and groupBy", () => {
  assert.equal(pluginOf("brooks-lint:brooks-sweep"), "brooks-lint");
  assert.equal(pluginOf("herdr"), "");
  assert.deepEqual(groupBy(["a:1", "b", "a:2"], pluginOf), [{ key: "a", items: ["a:1", "a:2"] }, { key: "", items: ["b"] }]);
});

test("moveInGroup swaps only inside the plugin", () => {
  const r = ["a:1", "x", "a:2", "b:1"];
  assert.deepEqual(moveInGroup(r, "a:2", -1), ["a:2", "x", "a:1", "b:1"]);
  assert.deepEqual(moveInGroup(r, "a:1", -1), r);
  assert.deepEqual(moveInGroup(r, "b:1", -1), r);
});

test("skillGroups puts project and own skills first", () => {
  const g = skillGroups([
    { name: "z:1", scope: "Plugin" }, { name: "mine", scope: "User" },
    { name: "a:1", scope: "Plugin" }, { name: "local", scope: "Project" }, { name: "a:2", scope: "Plugin" },
  ]);
  assert.deepEqual(g.map((x) => [x.label, x.items.length]), [["This project", 1], ["My skills", 1], ["a", 2], ["z", 1]]);
});

test("agentChange reloads for another agent and rereads history when work stops", () => {
  const a = (status, address = "t1") => ({ address, status });
  assert.equal(agentChange(undefined, a("working")), null);
  assert.equal(agentChange(a("working"), a("working")), null);
  assert.equal(agentChange(a("idle"), a("working")), null);
  assert.equal(agentChange(a("working"), a("done")), "history");
  assert.equal(agentChange(a("working"), a("blocked")), "history");
  assert.equal(agentChange(a("working"), a("idle")), "history");
  assert.equal(agentChange(a("done"), a("idle")), null);
  assert.equal(agentChange(a("idle"), a("idle", "t2")), "load");
  assert.equal(agentChange(a("idle"), null), "load");
  assert.equal(agentChange(null, a("idle")), "load");
  assert.equal(agentChange(null, null), null);
});
