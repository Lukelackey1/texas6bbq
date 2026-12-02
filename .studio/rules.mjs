// Studio kit: the rules lanes.mjs and check.mjs share, as pure functions (no git, no files), so Studio's
// own board can import them and judge PRs exactly as the CI check does.
// Installed from the Studio kit (github.com/Lukelackey1/process-flow-builder). Change it there and
// reinstall, so every client repo keeps the same rules.

// A test that fails on the base branch too. Listed here rather than in studio.json so the agent that
// fixes one can delete its line without claiming the shell.
export const KNOWN_FAILING_FILE = ".studio/known-failing.txt";

/** `{a,b}` alternatives become separate globs, so the matcher only needs `*`, `**` and `?`. */
export function expandBraces(glob) {
  const open = glob.indexOf("{");
  const close = open < 0 ? -1 : glob.indexOf("}", open);
  if (close < 0) return [glob];
  const [head, tail] = [glob.slice(0, open), glob.slice(close + 1)];
  return glob.slice(open + 1, close).split(",").flatMap((alt) => expandBraces(head + alt + tail));
}

export function globToRegExp(glob) {
  let re = "";
  for (let i = 0; i < glob.length; i++) {
    const c = glob[i];
    if (c === "*" && glob[i + 1] === "*") {
      // "dir/**/x" also matches "dir/x"; a trailing "**" matches everything below.
      if (glob[i + 2] === "/") {
        re += "(?:.*/)?";
        i += 2;
      } else {
        re += ".*";
        i += 1;
      }
    } else if (c === "*") re += "[^/]*";
    else if (c === "?") re += "[^/]";
    else re += c.replace(/[.+^${}()|[\]\\]/g, "\\$&");
  }
  return new RegExp(`^${re}$`);
}

export function matcher(globs = []) {
  const res = globs.flatMap(expandBraces).map(globToRegExp);
  return (file) => res.some((r) => r.test(file));
}

/** Screens in declaration order; the first screen whose paths match a file owns it. */
export function compileConfig(cfg) {
  const screens = Object.entries(cfg.screens ?? {}).map(([name, s]) => ({ name, label: s.label ?? name, test: matcher(s.paths) }));
  const isShared = matcher([...(cfg.shared ?? []), KNOWN_FAILING_FILE]);
  const isLocked = matcher(cfg.locked ?? []);
  return {
    ...cfg,
    base: cfg.base ?? "main",
    screenNames: screens.map((s) => s.name),
    /** Files no screen lists belong to "misc", which is claimed like any other screen. */
    ownerOf: (file) => screens.find((s) => s.test(file))?.name ?? "misc",
    isShared,
    isLocked,
  };
}

/**
 * The claimed screens from an issue or PR body: a "Screens: calendar, matching" line (PRs), or the
 * line under a "### Screens" heading (the issue form and Kin write that).
 */
export function parseScreens(text = "") {
  const m = text.match(/^\s*\**Screens?\**\s*:[ \t]*(\S.*)$/im) ?? text.match(/^#{2,4}\s*Screens?\s*\n+\s*(\S.*)$/im);
  if (!m || /^_?no response_?$/i.test(m[1].trim())) return null;
  const list = m[1].split(/[,\s]+/).map((s) => s.replace(/[`*]/g, "").trim()).filter(Boolean);
  return list.length ? list : null;
}

/**
 * What a change does to each file, judged against the claimed screens.
 * `changes` are { status: "A"|"M"|"D"|"R"|..., path, from? }. New files never conflict with
 * anyone, so only edits to existing files (including renames and deletes) need a claim.
 */
export function judge(cfg, changes, claimed) {
  const claim = new Set(claimed);
  const rows = [];
  const touched = new Set();
  for (const ch of changes) {
    const existing = ch.status === "R" ? ch.from : ch.status === "A" || ch.status === "C" ? null : ch.path;
    if (!existing) {
      rows.push({ ...ch, verdict: "new" });
      continue;
    }
    if (cfg.isLocked(existing)) {
      rows.push({ ...ch, verdict: "locked" });
      continue;
    }
    if (cfg.isShared(existing)) {
      rows.push({ ...ch, verdict: "shared" });
      continue;
    }
    const owner = cfg.ownerOf(existing);
    touched.add(owner);
    rows.push({ ...ch, owner, verdict: claim.has(owner) ? "ok" : "outside" });
  }
  const violations = rows.filter((r) => r.verdict === "locked" || r.verdict === "outside");
  return { rows, touched: [...touched], violations };
}

/** An agent's PR: on an agent/ branch, or claiming screens in its description. */
export const isAgentPr = (pr) => Boolean(pr.head?.ref?.startsWith("agent/")) || parseScreens(pr.body ?? "") !== null;

/** The issue a PR works on: agent/<N>-… (or a bare agent/<N>) names it, or "Closes #N" does. */
export function issueOf(pr) {
  const n = pr.head?.ref?.match(/^agent\/(\d+)(?:-|$)/)?.[1] ?? (pr.body ?? "").match(/\b(?:close[sd]?|fix(?:e[sd])?|resolve[sd]?)\s+#(\d+)/i)?.[1];
  return n ? Number(n) : null;
}

/**
 * The open PRs a PR is stacked on, nearest first: the one whose branch is its base, then the one under
 * that, and so on. A Studio task that builds on another task starts from that one's branch, so its PR
 * merges after those, and their screens are already in its branch.
 */
export function stackedOn(pr, open) {
  const out = [];
  for (let base = pr.base?.ref; base;) {
    const below = open.find((o) => o.head?.ref === base && o.number !== pr.number && !out.includes(o));
    if (!below) break;
    out.push(below);
    base = below.base?.ref;
  }
  return out;
}
