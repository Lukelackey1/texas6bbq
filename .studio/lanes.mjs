#!/usr/bin/env node
// Studio lanes: the map of the repo's screens, so a session can say where its work is.
// Installed from the Studio kit (github.com/Lukelackey1/process-flow-builder).
//
// Every existing file belongs to one screen (.studio/studio.json, first match wins; unlisted files
// belong to "misc"). Screens are a map, not a lock: two sessions may change the same screen, and say
// so to each other (node .studio/live.mjs --tell) or to their captain, which merges their work. Nothing
// in CI blocks a pull request for its screens. `check` still says where a branch's edits are, and it
// fails only on files studio.json marks locked.
//
//   node .studio/lanes.mjs check [--screens calendar,matching]  where this branch's edits are; fails on locked files
//   node .studio/lanes.mjs owners [files...]                    which screen owns each file (default: this branch's changes)
//   node .studio/lanes.mjs screens                              list the screens
//   node .studio/lanes.mjs unmapped                             tracked files no screen lists (they fall to "misc")
import { args, changesSince, git, judge, loadConfig, resolveBase } from "./lib.mjs";

const { flags, rest } = args();
const cmd = rest.shift() ?? "help";
const cfg = loadConfig();

const VERDICT = {
  ok: "on a named screen",
  new: "new file",
  shared: "shared file",
  outside: "on another screen",
  locked: "LOCKED, never edited by agents",
};

function printRows(rows) {
  for (const r of rows) {
    const file = r.from ? `${r.from} -> ${r.path}` : r.path;
    console.log(`  ${r.status}  ${file}  ${r.owner ? `[${r.owner}] ` : ""}${VERDICT[r.verdict]}`);
  }
}

function explain(locked) {
  if (locked.length) console.log("\nLocked files are generated or applied by hand (studio.json \"locked\"). Revert those edits.");
}

switch (cmd) {
  case "screens": {
    for (const name of cfg.screenNames) console.log(`${name.padEnd(18)} ${cfg.screens[name].label ?? ""}${cfg.screens[name].note ? ` — ${cfg.screens[name].note}` : ""}`);
    console.log(`${"misc".padEnd(18)} anything no screen lists`);
    break;
  }

  case "owners": {
    const files = rest.length ? rest : changesSince(resolveBase(cfg, flags.base)).map((c) => c.from ?? c.path);
    for (const f of files) console.log(`${cfg.isLocked(f) ? "locked" : cfg.isShared(f) ? "shared" : cfg.ownerOf(f)}\t${f}`);
    break;
  }

  case "unmapped": {
    const files = git("ls-files").split("\n").filter((f) => f && cfg.ownerOf(f) === "misc" && !cfg.isShared(f) && !cfg.isLocked(f));
    for (const f of files) console.log(f);
    console.error(`\n${files.length} files fall to "misc".`);
    break;
  }

  case "check": {
    const claimed = typeof flags.screens === "string" ? flags.screens.split(",").map((s) => s.trim()).filter(Boolean) : [];
    const unknown = claimed.filter((s) => s !== "misc" && !cfg.screenNames.includes(s));
    if (unknown.length) {
      console.error(`Unknown screen(s): ${unknown.join(", ")}. Run: node .studio/lanes.mjs screens`);
      process.exit(2);
    }
    const base = resolveBase(cfg, flags.base);
    const { rows, touched, violations } = judge(cfg, changesSince(base), claimed);
    console.log(`Screens vs ${base}${claimed.length ? `, named: ${claimed.join(", ")}` : ""}`);
    printRows(rows);
    // Only locked files stop it: another screen is fine, and worth a word to the other sessions on it.
    const locked = violations.filter((v) => v.verdict === "locked");
    if (locked.length) {
      explain(locked);
      process.exit(1);
    }
    const beyond = claimed.length ? touched.filter((s) => !claimed.includes(s)) : [];
    if (beyond.length) console.log(`\nAlso on ${beyond.map((s) => `"${s}"`).join(", ")}. That's fine: say so in the pull request, and tell any session on it (node .studio/live.mjs --tell).`);
    console.log(rows.length ? `\nOn: ${touched.join(", ") || "new files only"}.` : "\nNo changes yet.");
    break;
  }

  default:
    console.log("Commands: check [--screens a,b] | owners [files] | screens | unmapped");
}
