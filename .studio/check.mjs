#!/usr/bin/env node
// Studio check: the project's whole test gate in one command, the same for agents and CI.
// Installed from the Studio kit (github.com/Lukelackey1/process-flow-builder).
//
// Runs every test file matching studio.json "tests" (new test files are picked up on their own, so
// nobody edits package.json to register one) and every command in "checks". A test listed in
// .studio/known-failing.txt fails on the base branch too, so it's reported but doesn't block. An entry with
// "ci": true runs in CI only; one with "ci": false runs everywhere but CI, for a repo whose own CI already
// runs it (the Studio workflow then doesn't run it a second time).
//
//   node .studio/check.mjs                 everything that can run here
//   node .studio/check.mjs --strict        a check that can't run here (no node_modules, no deno) fails
//   node .studio/check.mjs --only a,b      just these test files
//   node .studio/check.mjs --list          what would run
//   node .studio/check.mjs --no-build      skip the build check (named "build"): for the baseline before a change
//   node .studio/check.mjs --fresh         run everything even when a result for this commit is cached
//
// A run on a clean working tree (nothing changed, nothing untracked) saves its result in the repo's git folder, keyed
// by the HEAD commit, the lockfile and the flags. The next run on that same commit (another session on this machine
// starting from the same branch) prints the saved result instead of running again. --strict, --only, CI and a dirty
// tree never use or save one, so the proof of a change always runs everything.
import { spawn, execFileSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { KNOWN_FAILING_FILE, ROOT, args, git, loadConfig, matcher, readKnownFailing } from "./lib.mjs";

const { flags } = args();
const cfg = loadConfig();
const inCi = Boolean(process.env.CI);
const isCiOnly = matcher(cfg.ciOnly ?? []);
const known = readKnownFailing();

const hasCmd = (name) => {
  try {
    execFileSync("sh", ["-c", `command -v ${name}`], { stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
};
/** "node_modules" = that path exists; "cmd:deno" = that program is on PATH. */
const missing = (needs = []) => needs.find((n) => (n.startsWith("cmd:") ? !hasCmd(n.slice(4)) : !fs.existsSync(path.join(ROOT, n))));

const files = [...git("ls-files").split("\n"), ...git("ls-files", "--others", "--exclude-standard").split("\n")].filter(Boolean);
const only = typeof flags.only === "string" ? new Set(flags.only.split(",").map((s) => s.trim())) : null;
// --strict runs everything, so it overrides --no-build.
const noBuild = Boolean(flags["no-build"]) && !flags.strict;

const jobs = [];
const skipped = [];
/** Its own CI runs it: skipped here without blocking --strict. */
const ownCi = (entry) => entry.ci === false && inCi;
const OWN_CI = "the repo's own CI runs it";
for (const t of cfg.tests ?? []) {
  const match = matcher([t.glob].flat());
  for (const file of files.filter((f) => match(f) && fs.existsSync(path.join(ROOT, f))).sort()) {
    if (only && !only.has(file)) continue;
    if (ownCi(t)) {
      skipped.push({ name: file, why: OWN_CI, ciOnly: true });
      continue;
    }
    if (isCiOnly(file) && !inCi) {
      skipped.push({ name: file, why: "runs in CI only (needs hosts this sandbox can't reach)", ciOnly: true });
      continue;
    }
    const why = missing(t.needs);
    if (why) skipped.push({ name: file, why: `needs ${why}` });
    else jobs.push({ name: file, cmd: t.run.replaceAll("{file}", JSON.stringify(file)), timeout: t.timeoutSec ?? 180, test: true });
  }
}
if (!only) {
  for (const c of cfg.checks ?? []) {
    if (ownCi(c)) {
      skipped.push({ name: c.name, why: OWN_CI, ciOnly: true });
      continue;
    }
    if (c.ci && !inCi) {
      skipped.push({ name: c.name, why: "runs in CI only", ciOnly: true });
      continue;
    }
    if (noBuild && c.name === "build") {
      skipped.push({ name: c.name, why: "--no-build", ciOnly: true });
      continue;
    }
    const why = missing(c.needs);
    if (why) skipped.push({ name: c.name, why: `needs ${why}` });
    else jobs.push({ name: c.name, cmd: c.run, timeout: c.timeoutSec ?? 600 });
  }
}

if (flags.list) {
  for (const j of jobs) console.log(`run   ${j.name}  →  ${j.cmd}`);
  for (const s of skipped) console.log(`skip  ${s.name}  (${s.why})`);
  process.exit(0);
}

// The cache: one small JSON file per key under the git folder (shared by worktrees, never committed).
function cacheFile() {
  if (flags.strict || flags.fresh || only || inCi) return null;
  try {
    if (git("status", "--porcelain", "--untracked-files=normal")) return null; // a change in progress: always run
    const head = git("rev-parse", "HEAD");
    const lock = ["package-lock.json", "pnpm-lock.yaml", "yarn.lock", "bun.lockb"].map((f) => path.join(ROOT, f)).find((f) => fs.existsSync(f));
    const key = crypto
      .createHash("sha256")
      .update(JSON.stringify({ head, lock: lock ? crypto.createHash("sha256").update(fs.readFileSync(lock)).digest("hex") : null, noBuild, skipped: skipped.map((s) => `${s.name}:${s.why}`), node: process.version }))
      .digest("hex")
      .slice(0, 24);
    const dir = path.resolve(ROOT, git("rev-parse", "--git-common-dir"), "studio-check");
    return { file: path.join(dir, `${key}.json`), head };
  } catch {
    return null;
  }
}

const cache = cacheFile();
let saved = null;
try {
  if (cache && fs.existsSync(cache.file)) saved = JSON.parse(fs.readFileSync(cache.file, "utf8"));
} catch {
  saved = null; // unreadable: run as usual
}
if (saved) {
  console.log(saved.text);
  console.log(`\n(Saved result for ${cache.head.slice(0, 7)} from ${saved.at}, reused: nothing changed since. --fresh runs it again.)`);
  process.exitCode = saved.code;
}

function runJob(job) {
  return new Promise((resolve) => {
    const started = Date.now();
    const child = spawn(job.cmd, { cwd: ROOT, shell: true, stdio: ["ignore", "pipe", "pipe"], env: { ...process.env, FORCE_COLOR: "0" } });
    let out = "";
    const keep = (d) => (out = (out + d).slice(-20_000));
    child.stdout.on("data", keep);
    child.stderr.on("data", keep);
    const timer = setTimeout(() => {
      out += `\n[timed out after ${job.timeout}s]`;
      child.kill("SIGKILL");
    }, job.timeout * 1000);
    child.on("close", (code) => {
      clearTimeout(timer);
      resolve({ ...job, ok: code === 0, out, secs: Math.round((Date.now() - started) / 1000) });
    });
  });
}

// Tests are small and independent; checks like a build are heavy, so they run one at a time after.
async function runAll() {
  const results = [];
  const tests = jobs.filter((j) => j.test);
  let next = 0;
  const width = Math.max(1, Math.min(4, os.availableParallelism?.() ?? os.cpus().length));
  await Promise.all(
    Array.from({ length: width }, async () => {
      while (next < tests.length) results.push(await runJob(tests[next++]));
    }),
  );
  for (const j of jobs.filter((j) => !j.test)) results.push(await runJob(j));
  return results;
}

if (!saved) await runAndReport();

async function runAndReport() {
  const results = await runAll();
  const failed = results.filter((r) => !r.ok && !known.has(r.name));
  const stillKnown = results.filter((r) => !r.ok && known.has(r.name));
  const nowPass = results.filter((r) => r.ok && known.has(r.name));
  const passed = results.filter((r) => r.ok);
  const blockingSkips = flags.strict ? skipped.filter((s) => !s.ciOnly) : [];

  const lines = [];
  const say = (l) => lines.push(l);
  say(`Studio check: ${results.length} ran, ${passed.length} passed${skipped.length ? `, ${skipped.length} skipped` : ""}`);
  for (const r of failed) {
    say(`\n✗ ${r.name}  (${r.secs}s)\n  $ ${r.cmd}`);
    say(r.out.trim().split("\n").slice(-30).map((l) => `    ${l}`).join("\n"));
  }
  for (const r of stillKnown) say(`~ ${r.name}: known failing on ${cfg.base} (${known.get(r.name) || KNOWN_FAILING_FILE})`);
  for (const r of nowPass) say(`↑ ${r.name} passes now. Delete its line in ${KNOWN_FAILING_FILE}.`);
  for (const s of skipped) say(`- ${s.name} skipped: ${s.why}`);

  let code = 0;
  if (failed.length || blockingSkips.length) {
    if (blockingSkips.length) say(`\n--strict: ${blockingSkips.length} check(s) couldn't run here. Run the setup commands in .studio/studio.json, then try again.`);
    if (failed.length) say(`\nFAILED: ${failed.length} new failure(s).`);
    code = 1;
  } else say("\nAll clear.");
  const text = lines.join("\n");
  console.log(text);
  // Save it only if the tree is still exactly as it was when the run started (a test could have written a file).
  const unchanged = () => {
    try {
      return !git("status", "--porcelain", "--untracked-files=normal") && git("rev-parse", "HEAD") === cache.head;
    } catch {
      return false;
    }
  };
  if (cache && unchanged()) {
    try {
      fs.mkdirSync(path.dirname(cache.file), { recursive: true });
      fs.writeFileSync(cache.file, JSON.stringify({ at: new Date().toISOString(), code, text }));
    } catch {
      // no cache this time
    }
  }
  process.exitCode = code;
}
