// Pure logic for the skills-manager mod: no host calls, so `node --test` can load it.

// The top of a SKILL.md: `key: value` lines between two `---`; a value can run on over
// indented lines (YAML folded `>` / literal `|` blocks included).
export function frontmatter(text) {
  const lines = String(text ?? "").split("\n"), out = {};
  if (lines[0]?.trim() !== "---") return out;
  let key = null;
  for (const line of lines.slice(1)) {
    if (line.trim() === "---") break;
    const m = /^([A-Za-z][\w-]*):\s*(.*)$/.exec(line);
    if (m) {
      key = m[1];
      out[key] = /^[>|][+-]?$/.test(m[2]) ? "" : m[2].trim();
    } else if (key && /^\s+\S/.test(line)) out[key] = `${out[key]} ${line.trim()}`.trim();
  }
  for (const k of Object.keys(out)) out[k] = out[k].replace(/^(["'])(.*)\1$/, "$2");
  return out;
}

// "plugin:skill" -> "skill". A slash command typed in Claude Code is logged by its short name.
export const shortName = (name) => String(name).split(":").pop();

// Claude Code keeps a project's transcripts in ~/.claude/projects/<path with every
// non-alphanumeric character replaced by "-">.
export const encodeProject = (path) => String(path).replace(/[^A-Za-z0-9]/g, "-");

// Lines from HISTORY_SCAN: "<iso time>\t<skill>" for a Skill tool call,
// "<iso time>\t/<name>" for a slash command the person typed.
// Returns Map(name -> { count, last }) where name is as logged (full for tool calls).
export function parseHistory(stdout) {
  const map = new Map();
  for (const line of String(stdout ?? "").split("\n")) {
    const tab = line.indexOf("\t");
    if (tab < 0) continue;
    const at = line.slice(0, tab), name = line.slice(tab + 1).trim();
    if (!name) continue;
    const e = map.get(name) ?? { count: 0, last: null };
    e.count += 1;
    if (at && (!e.last || at > e.last)) e.last = at;
    map.set(name, e);
  }
  return map;
}

// The runs of one routine skill in a parsed history plus the runs this mod sent.
// A tool call logs the full name ("brooks-lint:brooks-sweep"); a typed slash command logs
// "/brooks-sweep", so slash entries match on the short name.
export function runsOf(name, history, sentAt) {
  let count = 0, last = null;
  const short = shortName(name);
  for (const [logged, e] of history ?? []) {
    const hit = logged.startsWith("/") ? logged.slice(1) === short || logged.slice(1) === name : logged === name;
    if (!hit) continue;
    count += e.count;
    if (e.last && (!last || e.last > last)) last = e.last;
  }
  if (sentAt && (!last || sentAt > last)) last = sentAt;
  if (sentAt && count === 0) count = 1;
  return { count, last };
}

export function ago(iso, now = Date.now()) {
  if (!iso) return null;
  const s = Math.max(0, (now - Date.parse(iso)) / 1000);
  if (Number.isNaN(s)) return null;
  if (s < 90) return "just now";
  if (s < 3600) return `${Math.round(s / 60)}m ago`;
  if (s < 86400) return `${Math.round(s / 3600)}h ago`;
  if (s < 86400 * 60) return `${Math.round(s / 86400)}d ago`;
  return `${Math.round(s / (86400 * 30))}mo ago`;
}

// What to type into the agent. Claude Code runs a skill from its slash command; other agents
// get a plain request. Several skills become one request, run in order.
export function promptFor(names, app) {
  const claude = !app || /claude/i.test(app);
  if (names.length === 1) return claude ? `/${names[0]}` : `Use the ${names[0]} skill on this project.`;
  return `Run these skills on this project, one after the other, and give me one short summary at the end: ${names.join(", ")}.`;
}

// The saved file: { routine: ["skill", ...], sent: { "<project>": { "<skill>": iso } } }.
export function normalizeConfig(raw) {
  let data = {};
  try { data = raw ? JSON.parse(raw) : {}; } catch { data = {}; }
  const routine = [];
  for (const s of Array.isArray(data.routine) ? data.routine : []) {
    const name = typeof s === "string" ? s.trim() : typeof s?.skill === "string" ? s.skill.trim() : "";
    if (name && !routine.includes(name)) routine.push(name);
  }
  const sent = data.sent && typeof data.sent === "object" ? data.sent : {};
  return { routine, sent };
}

export const serializeConfig = (c) => `${JSON.stringify({ routine: c.routine, sent: c.sent }, null, 2)}\n`;

// Reads every Claude Code transcript of one project (and its sub-folders) and prints one
// line per skill use. Args: $1 project root, $2 ~/.claude/projects, $3 encoded root.
// The cwd check drops sibling projects whose encoded names share the prefix.
export const HISTORY_SCAN = `root=$1; base=$2; enc=$3
for d in "$base/$enc" "$base/$enc"-*; do
  [ -d "$d" ] || continue
  for f in "$d"/*.jsonl; do
    [ -f "$f" ] || continue
    grep -h -F -e '"name":"Skill"' -e '<command-name>' "$f"
  done
done | awk -v root="$root" '
BEGIN { c1 = "\\"cwd\\":\\"" root "\\""; c2 = "\\"cwd\\":\\"" root "/" }
index($0, c1) || index($0, c2) {
  ts = ""
  if (match($0, /"timestamp":"[^"]*"/)) ts = substr($0, RSTART + 13, RLENGTH - 14)
  s = $0
  while (match(s, /"name":"Skill","input":[{]"skill":"[^"]*"/)) {
    v = substr(s, RSTART, RLENGTH); sub(/.*"skill":"/, "", v); sub(/"$/, "", v)
    print ts "\\t" v; s = substr(s, RSTART + RLENGTH)
  }
  if (index($0, "\\"type\\":\\"user\\"")) {
    s = $0
    while (match(s, /<command-name>[^<]*<[/]command-name>/)) {
      v = substr(s, RSTART + 14, RLENGTH - 29); sub(/^[/]/, "", v)
      print ts "\\t/" v; s = substr(s, RSTART + RLENGTH)
    }
  }
}'`;

// Prints, for each skill folder, a marked line "<name prefix>\\t<path>" then the top of its
// SKILL.md. Args: pairs of (prefix, folder); prefix is "" or "plugin:".
export const SKILL_SCAN = `while [ $# -gt 1 ]; do
  pre=$1; dir=$2; shift 2
  for f in "$dir"/*/SKILL.md; do
    [ -f "$f" ] || continue
    printf '\\036%s\\t%s\\n' "$pre" "$f"
    sed -n '1,30p' "$f"
  done
done`;

export function parseSkills(stdout, scopeOf) {
  const seen = new Set(), rows = [];
  for (const chunk of String(stdout ?? "").split("\x1e").slice(1)) {
    const end = chunk.indexOf("\n");
    const [pre, path] = (end < 0 ? chunk : chunk.slice(0, end)).split("\t");
    const meta = frontmatter(end < 0 ? "" : chunk.slice(end + 1));
    const name = `${pre}${meta.name || path.split("/").slice(-2)[0]}`;
    if (seen.has(name)) continue;
    seen.add(name);
    rows.push({ name, path, scope: scopeOf ? scopeOf(pre, path) : pre ? "Plugin" : "User", description: meta.description ?? "" });
  }
  return rows.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
}

// "plugin:skill" -> "plugin"; a skill without a plugin -> "".
export function pluginOf(name) {
  const i = String(name).indexOf(":");
  return i < 0 ? "" : String(name).slice(0, i);
}

// Groups in first-seen order: [{ key, items }].
export function groupBy(items, keyOf) {
  const map = new Map();
  for (const it of items) {
    const k = keyOf(it);
    if (!map.has(k)) map.set(k, []);
    map.get(k).push(it);
  }
  return [...map].map(([key, items]) => ({ key, items }));
}

// Moves a routine skill up (-1) or down (+1) past the next skill of the same plugin,
// so the order inside a group changes and other groups stay where they are.
export function moveInGroup(routine, name, by) {
  const out = [...routine], i = out.indexOf(name);
  if (i < 0) return out;
  const group = pluginOf(name);
  for (let j = i + by; j >= 0 && j < out.length; j += by) {
    if (pluginOf(out[j]) !== group) continue;
    [out[i], out[j]] = [out[j], out[i]];
    break;
  }
  return out;
}

// Installed skills in groups for the "All skills" list: this project's, the person's own,
// then each plugin by name.
export function skillGroups(skills) {
  const keyOf = (s) => pluginOf(s.name) || (s.scope === "Project" ? "~project" : "~user");
  const rank = (k) => (k === "~project" ? 0 : k === "~user" ? 1 : 2);
  return groupBy(skills, keyOf)
    .map((g) => ({ ...g, label: g.key === "~project" ? "This project" : g.key === "~user" ? "My skills" : g.key }))
    .sort((a, b) => rank(a.key) - rank(b.key) || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
}

// What the dialog does when Herdr's agents change: "load" when the target is another agent
// (or none now), "history" when the same agent stops working (it may have run a skill), else null.
// `prev` and `now` are { address, status } or null; `prev` undefined means first look.
export function agentChange(prev, now) {
  if (prev === undefined) return null;
  if ((prev?.address ?? null) !== (now?.address ?? null)) return "load";
  return prev?.status === "working" && now?.status !== "working" ? "history" : null;
}
