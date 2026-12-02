#!/usr/bin/env node
// Studio kit: gets a local stack ready in this session, so a Done when check that runs one (`supabase db reset`,
// `supabase test db`, `supabase start`, `docker compose up`) runs here instead of waiting for Luke's Mac. A Claude
// cloud session has the docker command but its daemon isn't started, and has no Supabase CLI.
//
//   node .studio/docker.mjs                       Docker (and the Supabase CLI, in a repo that uses Supabase)
//   node .studio/docker.mjs --postgres            also a local Postgres, for running the app or its e2e suite
//   node .studio/docker.mjs --github              also the read-only GitHub token, when the environment has one
//   eval "$(node .studio/docker.mjs --postgres --github --env)" && npm run dev
//                                                 the same, with DATABASE_URL and GITHUB_TOKEN set for that command
//
// In a cloud session it starts Docker's daemon and, in a repo that uses Supabase (supabase/config.toml), puts the
// Supabase CLI on the path: the repo's own copy if it has one (node_modules), else the latest from npm. Elsewhere (Luke's
// Mac) it only says what's missing and how to start it. Each line it prints says what's ready; it exits 1 when something
// a check needs couldn't be made ready. Everything is local to this machine: it never links, logs in to or touches a
// Supabase project.
//
// --postgres starts a Postgres on this machine (the image's own install when it has one, else a Docker container) with
// a superuser `studio` (password `studio`) and a database `studio`, and prints its DATABASE_URL. A command's
// environment doesn't outlive it, so each command that needs it is run with it: `DATABASE_URL=… npm run e2e`, or
// through --env, which prints only `export` lines (what it says goes to stderr).
//
// --github uses GITHUB_READ_TOKEN, a read-only fine-grained token Luke adds to the cloud environment: --env exports it
// as GITHUB_TOKEN for the app. Never a token that can write: a classic token (ghp_…) is refused, since one that reads
// private repos can write to them too, and without a read-only token --env unsets GITHUB_TOKEN and GH_TOKEN, so the app
// can't write with the session's own.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import net from "node:net";
import { execSync, spawn } from "node:child_process";

/** The flags it takes, from argv (after the script). Anything else is an error, so a typo isn't silently ignored. */
export function parseArgs(argv) {
  const flags = { supabase: false, postgres: false, github: false, env: false, help: false };
  const unknown = [];
  for (const a of argv) {
    const k = a.replace(/^--/, "");
    if (a.startsWith("--") && k in flags) flags[k] = true;
    else if (a === "-h") flags.help = true;
    else unknown.push(a);
  }
  return { ...flags, unknown };
}

/** Postgres's address once it's ready: the superuser and database --postgres makes. */
export const databaseUrl = (port = 5432) => `postgres://studio:studio@127.0.0.1:${port}/studio`;

/**
 * What to do, from what this session has. Pure. Each step is { ok: true, say } (ready), { ok: false, say } (can't be
 * made ready here, and why) or { do } (a step to take): start-docker (with sudo when not root), link-supabase (the
 * repo's copy), install-supabase or postgres (via the image's own install, a Docker container, or one already running).
 */
export function plan(s) {
  const out = [];
  // Asked only for Postgres, and this machine has its own: Docker isn't needed.
  const needDocker = !s.postgres || s.supabase || !(s.pgUp || s.pgCluster);
  let dockerReady = Boolean(s.dockerUp);
  if (!needDocker && !s.dockerUp) { /* not needed: left as it is */ }
  else if (s.dockerUp) out.push({ ok: true, say: "Docker is running." });
  else if (!s.docker) out.push({ ok: false, say: s.remote ? "This session has no Docker at all: its cloud environment's setup script would need to install it." : "Docker isn't installed here." });
  else if (!s.remote) out.push({ ok: false, say: s.platform === "darwin" ? "Docker isn't running: open Docker Desktop, then run this again." : "Docker isn't running: start it (sudo systemctl start docker), then run this again." });
  else if (!s.root && !s.sudo) out.push({ ok: false, say: "Docker's daemon isn't running, and this session can't start it (not root, no sudo)." });
  else { out.push({ do: "start-docker", sudo: !s.root }); dockerReady = true; }
  if (s.supabase) {
    if (s.supabaseOnPath) out.push({ ok: true, say: "The Supabase CLI is on the path." });
    else if (!s.remote) out.push({ ok: false, say: "No Supabase CLI on the path: install it (brew install supabase/tap/supabase), or run it as npx supabase." });
    else if (s.repoCli) out.push({ do: "link-supabase", from: s.repoCli });
    else out.push({ do: "install-supabase" });
  }
  if (s.postgres) {
    if (s.pgUp && !s.remote) out.push({ ok: true, say: "A Postgres already answers on 127.0.0.1:5432: point DATABASE_URL at it, with its own user and password." });
    else if (s.pgUp) out.push({ do: "postgres", via: s.pgCluster ? "native" : "running", sudo: !s.root });
    else if (s.remote && s.pgCluster && (s.root || s.sudo)) out.push({ do: "postgres", via: "native", sudo: !s.root });
    else if (dockerReady) out.push({ do: "postgres", via: "docker" });
    else out.push({ ok: false, say: "No Postgres here: it needs Docker running, or Postgres installed (its server, with pg_ctlcluster)." });
  }
  if (s.github) out.push(githubToken(s.readToken));
  return out;
}

/**
 * The read-only GitHub token, from GITHUB_READ_TOKEN. Pure. `use` is true when --env may export it as GITHUB_TOKEN.
 * A fine-grained token (github_pat_…) is taken: GitHub gives no way to read its permissions, so it's on Luke to make it
 * read-only, as the kit's spec says. The proxy's placeholder (when the token is a network secret) is taken the same way.
 */
export function githubToken(token) {
  const t = String(token ?? "").trim();
  if (!t) return { ok: false, use: false, say: "No read-only GitHub token (GITHUB_READ_TOKEN): the app runs without GitHub. Luke adds one in the cloud environment's settings (Studio → Settings says how)." };
  if (/^(ghp|gho|ghu|ghs|ghr)_/.test(t)) return { ok: false, use: false, say: "GITHUB_READ_TOKEN is a classic token, which can write wherever it reads: not used. It needs a fine-grained token with read-only permissions." };
  return { ok: true, use: true, say: "The read-only GitHub token (GITHUB_READ_TOKEN) is there: --env sets it as GITHUB_TOKEN." };
}

/** What --env prints: `export` lines for the shell that evals it. Pure. */
export function envLines({ url, github }) {
  const lines = [];
  if (url) lines.push(`export DATABASE_URL='${url}'`);
  if (github === true) lines.push('export GITHUB_TOKEN="$GITHUB_READ_TOKEN"', "unset GH_TOKEN");
  else if (github === false) lines.push("unset GITHUB_TOKEN GH_TOKEN");
  return lines;
}

/** The first Postgres cluster pg_lsclusters lists (version, name, port), or null. Pure. */
export function firstCluster(text) {
  for (const line of String(text ?? "").split("\n")) {
    const m = line.trim().match(/^(\d+(?:\.\d+)?)\s+(\S+)\s+(\d+)\s/);
    if (m) return { version: m[1], name: m[2], port: Number(m[3]) };
  }
  return null;
}

/** Where a command put on the path goes: the first of these that's on PATH and writable. */
export function binDir(pathVar, home, writable) {
  const on = new Set(String(pathVar ?? "").split(path.delimiter).filter(Boolean));
  return ["/usr/local/bin", path.join(home, ".local", "bin"), path.join(home, "bin")].find((d) => on.has(d) && writable(d)) ?? null;
}

const quiet = { stdio: ["ignore", "pipe", "ignore"], encoding: "utf8" };
const ok = (cmd, timeout = 15000) => { try { execSync(cmd, { ...quiet, timeout }); return true; } catch { return false; } };
const has = (cmd) => ok(`command -v ${cmd}`, 3000);
/** The Supabase CLI npm installed under a folder (its .bin link, to the binary itself), or null. */
const cliIn = (dir) => { try { return fs.realpathSync(path.join(dir, "node_modules", ".bin", "supabase")); } catch { return null; } };
const writable = (d) => { try { fs.accessSync(d, fs.constants.W_OK); return true; } catch { return false; } };

async function startDocker(sudo) {
  const log = path.join(os.tmpdir(), "studio-dockerd.log");
  // One already starting (or stopping) is waited for, not started again: a second refuses while the first runs.
  for (let i = 0; i < 20 && ok("pgrep -x dockerd", 3000) && !ok("docker info"); i++) await new Promise((r) => setTimeout(r, 1000));
  if (ok("docker info")) return { ok: true, say: "Docker is running." };
  const fd = fs.openSync(log, "a");
  const child = spawn(sudo ? "sudo" : "dockerd", sudo ? ["-n", "dockerd"] : [], { detached: true, stdio: ["ignore", fd, fd] });
  child.unref();
  for (let i = 0; i < 60; i++) {
    await new Promise((r) => setTimeout(r, 1000));
    if (ok("docker info")) return { ok: true, say: "Docker is running (started it just now)." };
    // Started with sudo, its socket is root's: let this user reach it (this machine is the session's alone).
    if (sudo && ok("sudo -n docker info") && ok("sudo -n chmod a+rw /var/run/docker.sock") && ok("docker info")) return { ok: true, say: "Docker is running (started it just now)." };
  }
  return { ok: false, say: `Docker's daemon didn't start within a minute: see ${log}.` };
}

function putOnPath(bin) {
  const dir = binDir(process.env.PATH, os.homedir(), writable);
  if (!dir) return { ok: false, say: `The Supabase CLI is at ${bin}, but no folder on the path can take it: run it as ${bin}.` };
  const link = path.join(dir, "supabase");
  try { fs.rmSync(link, { force: true }); fs.symlinkSync(bin, link); } catch (e) { return { ok: false, say: `Couldn't put the Supabase CLI on the path (${e.message}): run it as ${bin}.` }; }
  let version = "";
  try { version = execSync("supabase --version", { ...quiet, timeout: 15000 }).trim(); } catch {}
  return version ? { ok: true, say: `The Supabase CLI ${version} is on the path.` } : { ok: false, say: `Linked ${link}, but it doesn't run.` };
}

function installSupabase() {
  const prefix = path.join(os.homedir(), ".cache", "studio-kit", "supabase");
  fs.mkdirSync(prefix, { recursive: true });
  try { execSync(`npm install --prefix "${prefix}" --no-audit --no-fund --loglevel=error supabase@latest`, { ...quiet, timeout: 240000 }); }
  catch { return { ok: false, say: "Couldn't install the Supabase CLI from npm." }; }
  const bin = cliIn(prefix);
  return bin ? putOnPath(bin) : { ok: false, say: "npm installed the Supabase CLI, but its binary isn't there." };
}

/** Whether something answers on a local port (Postgres up, or not). */
const answers = (port) => new Promise((r) => {
  const c = net.connect({ host: "127.0.0.1", port });
  const done = (v) => { c.destroy(); r(v); };
  c.once("connect", () => done(true)); c.once("error", () => done(false)); c.setTimeout(1500, () => done(false));
});
const waitFor = async (port, secs) => { for (let i = 0; i < secs; i++) { if (await answers(port)) return true; await new Promise((r) => setTimeout(r, 1000)); } return false; };

const ROLE_SQL = "DO $$ BEGIN IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'studio') THEN CREATE ROLE studio LOGIN SUPERUSER PASSWORD 'studio'; END IF; END $$;";

async function startPostgres(step, cluster) {
  if (step.via === "docker") {
    const port = 5432;
    if (!ok("docker start studio-postgres") && !ok(`docker run -d --name studio-postgres -e POSTGRES_USER=studio -e POSTGRES_PASSWORD=studio -e POSTGRES_DB=studio -p 127.0.0.1:${port}:5432 postgres:16-alpine`, 300000))
      return { ok: false, say: "Couldn't start Postgres in Docker (docker run postgres:16-alpine failed)." };
    // The port answers before Postgres takes logins: wait for the container's own check too.
    for (let i = 0; i < 60 && !ok("docker exec studio-postgres pg_isready -U studio", 5000); i++) await new Promise((r) => setTimeout(r, 1000));
    return (await waitFor(port, 5)) ? { ok: true, say: "Postgres is running in Docker.", url: databaseUrl(port) } : { ok: false, say: "Postgres's container started but doesn't answer on 127.0.0.1:5432 (docker logs studio-postgres)." };
  }
  const port = cluster?.port ?? 5432;
  const as = step.sudo ? "sudo -n -u postgres" : "runuser -u postgres --";
  if (step.via === "native" && !(await answers(port))) {
    if (!cluster || !ok(`${step.sudo ? "sudo -n " : ""}pg_ctlcluster ${cluster.version} ${cluster.name} start`, 60000)) return { ok: false, say: "Couldn't start this machine's Postgres (pg_ctlcluster)." };
    if (!(await waitFor(port, 30))) return { ok: false, say: `This machine's Postgres started but doesn't answer on port ${port}.` };
  }
  if (step.via === "native") {
    if (!ok(`${as} psql -p ${port} -qAtc "${ROLE_SQL.replace(/\$/g, "\\$")}"`)) return { ok: false, say: "Postgres is running, but couldn't make its studio user." };
    if (!ok(`${as} psql -p ${port} -qAtc "SELECT 1 FROM pg_database WHERE datname = 'studio'" | grep -q 1`)) ok(`${as} createdb -p ${port} -O studio studio`);
  }
  return { ok: true, say: step.via === "running" ? "Postgres is running." : "Postgres is running (this machine's own).", url: databaseUrl(port) };
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help || args.unknown.length) {
    if (args.unknown.length) console.error(`Not a flag here: ${args.unknown.join(" ")}`);
    console.error("Usage: node .studio/docker.mjs [--supabase] [--postgres] [--github] [--env]");
    process.exitCode = args.help ? 0 : 2;
    return;
  }
  const say = args.env ? (t) => console.error(t) : (t) => console.log(t);
  const root = process.env.CLAUDE_PROJECT_DIR || (() => { try { return execSync("git rev-parse --show-toplevel", { ...quiet, timeout: 3000 }).trim(); } catch { return process.cwd(); } })();
  const docker = has("docker");
  const repoCli = cliIn(root);
  let cluster = null;
  if (args.postgres && has("pg_lsclusters")) { try { cluster = firstCluster(execSync("pg_lsclusters --no-header", { ...quiet, timeout: 5000 })); } catch {} }
  const steps = plan({
    platform: process.platform, remote: Boolean(process.env.CLAUDE_CODE_REMOTE), docker, dockerUp: docker && ok("docker info"),
    root: process.getuid?.() === 0, sudo: ok("sudo -n true", 3000),
    supabase: args.supabase || fs.existsSync(path.join(root, "supabase", "config.toml")),
    supabaseOnPath: has("supabase"), repoCli,
    postgres: args.postgres, pgUp: args.postgres && (await answers(cluster?.port ?? 5432)), pgCluster: Boolean(cluster),
    github: args.github, readToken: process.env.GITHUB_READ_TOKEN,
  });
  let failed = false;
  let url = null;
  let github;
  for (const s of steps) {
    const r = s.do === "start-docker" ? await startDocker(s.sudo) : s.do === "link-supabase" ? putOnPath(s.from) : s.do === "install-supabase" ? installSupabase() : s.do === "postgres" ? await startPostgres(s, cluster) : s;
    say(r.say);
    if (r.url) { url = r.url; say(`DATABASE_URL=${url}  (run with it: DATABASE_URL=${url} npm run e2e)`); }
    if ("use" in r) github = r.use;
    // A missing read-only token isn't a failure: the app runs without GitHub.
    if (!r.ok && !("use" in r)) failed = true;
  }
  if (args.env) for (const l of envLines({ url, github: args.github ? github : false })) console.log(l);
  if (failed) process.exitCode = 1;
}

// Run by Claude; imported (Studio's tests), only its pure parts are used.
if (process.argv[1] && path.resolve(process.argv[1]).endsWith(path.join(".studio", "docker.mjs"))) await main();
