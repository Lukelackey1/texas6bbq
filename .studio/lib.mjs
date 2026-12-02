// Studio kit: helpers shared by lanes.mjs and check.mjs. The pure rules (globs, screens, the lane
// verdicts, which issue a PR works) are in rules.mjs; this adds git, the files and the command line.
// Installed from the Studio kit (github.com/Lukelackey1/process-flow-builder). Change it there and
// reinstall, so every client repo keeps the same rules.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { KNOWN_FAILING_FILE, compileConfig } from "./rules.mjs";

export * from "./rules.mjs";

export const git = (...args) => execFileSync("git", args, { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 }).trim();

export const ROOT = (() => {
  try {
    return git("rev-parse", "--show-toplevel");
  } catch {
    return process.cwd();
  }
})();

export function loadConfig(root = ROOT) {
  const file = path.join(root, ".studio", "studio.json");
  if (!fs.existsSync(file)) throw new Error(`No ${path.relative(process.cwd(), file) || file}. Install the Studio kit first.`);
  return compileConfig(JSON.parse(fs.readFileSync(file, "utf8")));
}

/** Changes from the merge base with `base` to the working tree, untracked files included. */
export function changesSince(base) {
  const mergeBase = git("merge-base", base, "HEAD");
  const out = git("diff", "--name-status", "-M", "--no-color", mergeBase);
  const changes = out
    ? out.split("\n").map((line) => {
        const [status, a, b] = line.split("\t");
        const s = status[0];
        return s === "R" || s === "C" ? { status: s, from: a, path: b } : { status: s, path: a };
      })
    : [];
  const untracked = git("ls-files", "--others", "--exclude-standard");
  for (const p of untracked ? untracked.split("\n") : []) changes.push({ status: "A", path: p });
  return changes;
}

/** origin/<base> when it exists (it always does in CI and cloud sessions), else the local branch. */
export function resolveBase(cfg, override) {
  const candidates = override ? [override] : [`origin/${cfg.base}`, cfg.base];
  for (const ref of candidates) {
    try {
      git("rev-parse", "--verify", "--quiet", `${ref}^{commit}`);
      return ref;
    } catch {
      // try the next one
    }
  }
  throw new Error(`Can't find the base branch (${candidates.join(" or ")}). Run: git fetch origin ${cfg.base}`);
}

export function readKnownFailing(root = ROOT) {
  const file = path.join(root, KNOWN_FAILING_FILE);
  if (!fs.existsSync(file)) return new Map();
  const known = new Map();
  for (const line of fs.readFileSync(file, "utf8").split("\n")) {
    const [p, ...why] = line.split("#");
    if (p.trim()) known.set(p.trim(), why.join("#").trim());
  }
  return known;
}

export function args(argv = process.argv.slice(2)) {
  const flags = {};
  const rest = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith("--")) rest.push(a);
    else if (a.includes("=")) flags[a.slice(2, a.indexOf("="))] = a.slice(a.indexOf("=") + 1);
    else if (argv[i + 1] && !argv[i + 1].startsWith("--") && ["screens", "base", "only"].includes(a.slice(2))) flags[a.slice(2)] = argv[++i];
    else flags[a.slice(2)] = true;
  }
  return { flags, rest };
}
