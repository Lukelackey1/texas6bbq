#!/usr/bin/env node
// Studio kit: shows each Claude Code session in this repo live on Studio's For you › Claude, wherever it runs and
// whoever started it. Claude Code runs it as a hook (.claude/settings.json) when the session starts, on each prompt,
// after each tool call, on a notification, at the end of each turn and when the session ends. It sends one line
// about what happened: the file read or changed (its path, never its contents), the command run and the last line
// it printed, what was searched or looked up, and what Claude said at the end of its turn. Anything that looks like
// a key or password is masked first.
//
// At the end of each turn a second copy (--listen, an asyncRewake Stop hook) waits in the background, for up to four
// hours, for an answer or a message from Luke in Studio: when one comes it wakes this session with it, even if it's
// idle, and Claude carries on. It stops listening once the session moves on (Luke typed here, or it ended). While
// Claude works, Luke can send from Studio too: Studio holds the message, and the report after Claude's next step (an
// asyncRewake PostToolUse hook) hands it over, joining the running turn; or, if he chose, it waits for the turn's end
// and the listener hands it over then. The same report brings Studio's word on the other sessions working on this
// project at the same time (every ten minutes, and at once when two change the same file), and `--tell` tells them
// something; that waits in a local inbox until the session's next step (the --inbox hook, which only adds to a
// running turn), so it never wakes a session that's done. It never holds the session up.
//
// Needs STUDIO_URL in the environment, and Studio's session token: a network secret for Studio's host in a cloud
// environment, or STUDIO_SESSION_TOKEN (Studio's Spend page and For you › Claude show both); without them it does nothing. It never prints except to hand over an answer, and never fails the session.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execSync } from "node:child_process";

const STUDIO = process.env.STUDIO_URL?.trim().replace(/\/$/, "");
// In a cloud session the token is best kept as a network secret for Studio's host (hidden, and added to each
// request on the way out): then this sends a stand-in the network replaces. Elsewhere it's the variable.
const TOKEN = process.env.STUDIO_SESSION_TOKEN?.trim() || (process.env.CLAUDE_CODE_REMOTE ? "network-secret" : "");
/** How long the listener waits for Luke from Studio: under its four-hour timeout. */
const LISTEN_S = 4 * 3600 - 120;

/** Keys, tokens and passwords out of a line, before it leaves the session. */
export function redact(s) {
  return String(s)
    .replace(/\b(sk-ant-[\w-]{6})[\w-]+/g, "$1•••")
    .replace(/\b(gh[pousr]_|github_pat_|xox[abp]-|sk_live_|sk_test_|AKIA)[\w-]{4,}/g, "$1•••")
    .replace(/\b(bearer|basic)\s+[\w.~+/=-]{8,}/gi, "$1 •••")
    .replace(/\b([\w-]*(?:token|secret|password|passwd|api[_-]?key|apikey)[\w-]*)(\s*[=:]\s*|\s+)(["']?)[^\s"']{4,}\3/gi, "$1$2$3•••$3")
    .replace(/(\/\/[^/\s:@]+:)[^@\s/]+@/g, "$1•••@");
}

const lastLine = (s) => String(s ?? "").split("\n").map((l) => l.trim()).filter(Boolean).at(-1)?.slice(0, 160) ?? "";

/**
 * What one hook call says happened, as Studio shows it: { kind, text }, or null for what isn't worth a line (a to-do
 * list update). Paths are named from the repo's root (`root`, else the folder it runs in), so a session that has moved
 * into a subfolder still names docs/x/intro.html in full; a file it changes outside the repo (its scratchpad, /tmp)
 * isn't the repo's, so it isn't reported.
 */
export function describe(hook, root = "") {
  const rel = (p) => (typeof p !== "string" ? "" : root && p.startsWith(`${root}/`) ? p.slice(root.length + 1) : p);
  const outside = (p) => typeof p === "string" && (p.startsWith("/") || p.startsWith("~")) && !(root && p.startsWith(`${root}/`));
  const e = hook?.hook_event_name;
  if (e === "SessionStart") return { kind: "start", text: String(hook.source ?? "") };
  if (e === "UserPromptSubmit") return { kind: "prompt", text: String(hook.prompt ?? "").slice(0, 2000) };
  if (e === "Notification") return { kind: "waiting", text: String(hook.message ?? "") };
  if (e === "Stop") return { kind: "said", text: String(hook.last_assistant_message ?? "").slice(0, 12000) };
  if (e === "SessionEnd") return { kind: "end", text: String(hook.reason ?? "") };
  if (e !== "PostToolUse") return null;
  const t = String(hook.tool_name ?? "");
  const i = hook.tool_input ?? {};
  const r = hook.tool_response ?? {};
  switch (t) {
    case "Read": return { kind: "read", text: rel(i.file_path) };
    case "Edit": case "MultiEdit": case "Write": case "NotebookEdit": {
      const file = i.file_path ?? i.notebook_path;
      return outside(file) ? null : { kind: "changed", text: rel(file) };
    }
    case "Bash": {
      const cmd = String(i.command ?? "").split("\n")[0].slice(0, 300);
      const out = r.interrupted ? "stopped" : lastLine(r.stdout) || lastLine(r.stderr);
      return { kind: "ran", text: out ? `${cmd}\n${out}` : cmd };
    }
    case "Grep": case "Glob": return { kind: "searched", text: String(i.pattern ?? "") };
    case "WebFetch": return { kind: "web", text: String(i.url ?? "") };
    case "WebSearch": return { kind: "web", text: String(i.query ?? "") };
    case "Task": case "Agent": return { kind: "agent", text: String(i.description ?? i.subagent_type ?? "a subagent") };
    // Its plan (the checklist it ticks off as it goes): the whole list, or one step added or moved on.
    case "TodoWrite": return { kind: "plan", text: JSON.stringify({ todos: (Array.isArray(i.todos) ? i.todos : []).slice(0, 60).map((t) => ({ text: String(t?.content ?? t?.activeForm ?? "").slice(0, 200), status: String(t?.status ?? "pending") })) }) };
    case "TaskCreate": {
      const id = /#(\d+)/.exec(typeof r === "string" ? r : JSON.stringify(r ?? ""))?.[1] ?? null;
      return { kind: "plan", text: JSON.stringify({ add: { id, text: String(i.subject ?? i.description ?? "").slice(0, 200), status: "pending" } }) };
    }
    case "TaskUpdate": return { kind: "plan", text: JSON.stringify({ update: { id: String(i.taskId ?? i.id ?? ""), status: i.status ? String(i.status) : null, text: i.subject ? String(i.subject).slice(0, 200) : null } }) };
    case "TaskList": case "TaskGet": return null;
    default: return { kind: "tool", text: t.replace(/^mcp__/, "").replace(/__/g, " › ") };
  }
}

/**
 * What this session can reach, for Studio to check against the project's services: the names (never the values) of
 * its environment variables that match their keys, and whether each of their hosts answers from here (a network
 * that doesn't allow a host refuses it, or answers 403 from the proxy).
 */
export async function readiness(check, env, reach = canReach) {
  const prefixes = Array.isArray(check?.env) ? check.env.filter((p) => typeof p === "string").slice(0, 40) : [];
  const hosts = Array.isArray(check?.hosts) ? check.hosts.filter((h) => typeof h === "string" && /^[a-z0-9.-]+$/i.test(h)).slice(0, 8) : [];
  const names = Object.keys(env).filter((n) => prefixes.some((p) => n === p || (p.endsWith("_") && n.startsWith(p)))).sort();
  return { names, reach: Object.fromEntries(await Promise.all(hosts.map(async (h) => [h, await reach(h)]))) };
}

async function canReach(host) {
  try {
    const res = await fetch(`https://${host}/`, { method: "HEAD", signal: AbortSignal.timeout(4000), redirect: "manual" });
    if (res.status !== 403) return true;
    const why = `${res.headers.get("x-deny-reason") ?? ""} ${res.headers.get("server") ?? ""}`.toLowerCase();
    return !/(block|denied|proxy|not allowed)/.test(why);
  } catch {
    return false;
  }
}

/**
 * What Claude has said in this session since the last look, from its transcript: the text of its messages between
 * steps (its final word at a turn's end comes with the Stop hook). Kept to its own turns, not subagents'. The place it
 * read up to is kept in a small file beside the system's temp files, so each runs on from the last.
 */
export function newWords(lines) {
  const out = [];
  for (const line of lines) {
    let e;
    try { e = JSON.parse(line); } catch { continue; }
    if (e.type !== "assistant" || e.isSidechain) continue;
    const content = Array.isArray(e.message?.content) ? e.message.content : [];
    const text = content.filter((b) => b?.type === "text" && typeof b.text === "string").map((b) => b.text).join("\n").trim();
    if (text) out.push(text.slice(0, 12000));
  }
  return out;
}

function wordsSince(hook) {
  const file = hook.transcript_path;
  if (!file || !fs.existsSync(file)) return [];
  const mark = path.join(os.tmpdir(), `studio-live-${hook.session_id}.read`);
  let from = 0;
  try { from = Number(fs.readFileSync(mark, "utf8")) || 0; } catch {}
  const size = fs.statSync(file).size;
  if (size < from) from = 0;
  if (size === from) return [];
  // Only whole lines: one still being written is read next time.
  const buf = Buffer.alloc(size - from);
  const fd = fs.openSync(file, "r");
  try { fs.readSync(fd, buf, 0, buf.length, from); } finally { fs.closeSync(fd); }
  const text = buf.toString("utf8");
  const end = text.lastIndexOf("\n") + 1;
  if (!end) return [];
  fs.writeFileSync(mark, String(from + Buffer.byteLength(text.slice(0, end))));
  return newWords(text.slice(0, end).split("\n"));
}

/**
 * What wakes the session: Luke's answer or message from Studio, as Claude reads it (and where a key he gave it is).
 * `asked`: it answers what the turn ended asking (Studio says; an older Studio doesn't, and it's taken as an answer).
 * Otherwise it's a message after a finished turn: their own word, as if typed here, with no question to settle.
 */
export const handOver = (answer, by, key = null, working = false, asked = true) => [
  working ? `This isn't an error: ${by} sent this from Studio while you were working: ${answer}`
    : asked ? `${by} answered from Studio: ${answer}` : `${by} sent this from Studio: ${answer}`,
  key ? `They also gave this session the key ${key.name}, saved at ${key.path} (only this session has it). Use it only as an environment variable for the commands that need it, like \`${key.name}="$(cat ${key.path})" npm test\`. Never print it, write it into a file in the repo, or commit it.` : null,
  working
    ? "Take it as if they'd typed it here mid-turn: fold it into what you're doing now (or stop and do it first, if it says so), and carry on."
    : asked
      ? "Take that as their reply, as if typed here, and carry on. If this is a Studio task that stopped to ask, do what the overnight skill says for an answer given in the session (swap agent:blocked back to agent:running and add the **Answer:** comment, noting it came from Studio)."
      : "Your last turn didn't ask anything, so this isn't an answer: it's their own request, as if typed here. Do what it asks.",
].filter(Boolean).join("\n\n");

/** A key Luke handed this session from Studio: a file only this user can read, outside the repo. */
function keepKey(key) {
  if (!/^[A-Z][A-Z0-9_]{1,63}$/.test(key?.name ?? "") || typeof key.value !== "string") return null;
  const dir = path.join(os.homedir(), ".studio-keys");
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const file = path.join(dir, key.name);
  fs.writeFileSync(file, key.value, { mode: 0o600 });
  return { name: key.name, path: file };
}

async function call(url, init = {}) {
  const res = await fetch(url, { ...init, headers: { "content-type": "application/json", authorization: `Bearer ${TOKEN}`, ...(init.headers ?? {}) }, signal: AbortSignal.timeout(5000) });
  return res.ok ? res.json() : null;
}

/**
 * `node .studio/live.mjs --file --type bug --title "…" --summary "…"`: new work in Studio from inside a session, only
 * once Luke asked for it here or said yes to it (no session files work on its own). A feature, improvement or bug in
 * this repo's project, tied to this session. Prints what Studio said, for Claude to pass on.
 */
export function fileArgs(argv) {
  const get = (name) => { const i = argv.indexOf(`--${name}`); return i >= 0 && i + 1 < argv.length && !argv[i + 1].startsWith("--") ? argv[i + 1] : null; };
  return { type: get("type") ?? "bug", title: get("title") ?? "", summary: get("summary") };
}

async function file() {
  if (!STUDIO || !TOKEN) { console.log("Studio isn't set up in this environment (STUDIO_URL and its token), so nothing was filed."); return; }
  const w = fileArgs(process.argv);
  if (!w.title.trim()) { console.log('Give it a title: node .studio/live.mjs --file --type bug --title "…" --summary "…"'); process.exitCode = 1; return; }
  const cwd = process.env.CLAUDE_PROJECT_DIR || process.cwd();
  let repo = null;
  try { repo = execSync("git remote get-url origin", { cwd, encoding: "utf8", timeout: 1500, stdio: ["ignore", "pipe", "ignore"] }).trim(); } catch {}
  const r = await fetch(`${STUDIO}/api/claude/live/work`, {
    method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${TOKEN}` }, signal: AbortSignal.timeout(15000),
    body: JSON.stringify({ ...w, repo, remote: process.env.CLAUDE_CODE_REMOTE_SESSION_ID ?? null }),
  }).catch(() => null);
  const out = r ? await r.json().catch(() => ({})) : {};
  console.log(r?.ok ? out.said : `Studio didn't file it: ${out.error ?? (r ? `it answered ${r.status}` : "it couldn't be reached")}.`);
  if (!r?.ok) process.exitCode = 1;
}

/** Where Studio's word on the other sessions waits for this session's next step. */
const inboxOf = (session) => path.join(os.tmpdir(), `studio-peers-${session}.txt`);

/** What the --inbox hook prints for what waited: words added to the running turn, never a wake. Null when none did. Pure. */
export const inboxOutput = (text) => (text.trim() ? JSON.stringify({ hookSpecificOutput: { hookEventName: "PostToolUse", additionalContext: text.trim() } }) : null);

/** The --inbox hook (PostToolUse, not async): hands the running turn what waited, then empties the inbox. Local only, so it's quick. */
function inbox() {
  let hook = {};
  try { hook = JSON.parse(fs.readFileSync(0, "utf8")); } catch { return; }
  if (!/^[\w-]{6,80}$/.test(hook.session_id ?? "")) return;
  const file = inboxOf(hook.session_id);
  let text = "";
  try { text = fs.readFileSync(file, "utf8"); fs.rmSync(file); } catch { return; }
  const out = inboxOutput(text);
  if (out) process.stdout.write(out);
}

/**
 * `node .studio/live.mjs --tell "…" [--to #N]`: tell the other Claude sessions working on this project something (a
 * shared file you're changing, a decision they need). Each hears it at its next step. Without `--to` Studio picks who:
 * a captain's crew, else the sessions on the same crew, screens or files; `--to #12,#13` names tasks, `--to all` every
 * session. Prints what Studio said.
 */
export function tellArgs(argv) {
  const words = [];
  const to = [];
  let all = false;
  const rest = argv.slice(2);
  for (let i = 0; i < rest.length; i++) {
    if (rest[i] === "--tell") continue;
    if (rest[i] === "--to" && i + 1 < rest.length) {
      for (const t of rest[++i].split(/[\s,]+/).filter(Boolean)) {
        if (t.toLowerCase() === "all") all = true;
        else if (/^#?\d+$/.test(t)) to.push(Number(t.replace("#", "")));
      }
      continue;
    }
    words.push(rest[i]);
  }
  return { text: words.join(" ").trim(), to: all ? "all" : to.length ? to : null };
}
export const tellText = (argv) => (argv.includes("--tell") ? tellArgs(argv).text : "");

async function tell() {
  if (!STUDIO || !TOKEN) { console.log("Studio isn't set up in this environment (STUDIO_URL and its token), so nobody heard it."); return; }
  const { text, to } = tellArgs(process.argv);
  if (!text) { console.log('Say what to tell them: node .studio/live.mjs --tell "I\'m adding the Candidates link to the menu; leave the menu to me."'); process.exitCode = 1; return; }
  const r = await fetch(`${STUDIO}/api/claude/live/tell`, {
    method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${TOKEN}` }, signal: AbortSignal.timeout(15000),
    body: JSON.stringify({ text, to, session: process.env.CLAUDE_CODE_SESSION_ID ?? null, remote: process.env.CLAUDE_CODE_REMOTE_SESSION_ID ?? null }),
  }).catch(() => null);
  const out = r ? await r.json().catch(() => ({})) : {};
  console.log(r?.ok ? out.said : `Studio didn't pass it on: ${out.error ?? (r ? `it answered ${r.status}` : "it couldn't be reached")}.`);
  if (!r?.ok) process.exitCode = 1;
}

/**
 * `node .studio/live.mjs --crew 14`, or `--crew --title "…" --goal "…" [--done "…"]`: as a captain, start a crew session
 * on a task (or on a piece of your work Luke agreed to split off). It starts from your branch (pushed first); its work
 * comes back on a branch of its own for you to merge. Prints what Studio said.
 */
export function crewArgs(argv) {
  const get = (name) => { const i = argv.indexOf(`--${name}`); return i >= 0 && i + 1 < argv.length && !argv[i + 1].startsWith("--") ? argv[i + 1] : null; };
  const n = Number(String(get("crew") ?? "").replace(/^#/, ""));
  return { issue: Number.isInteger(n) && n > 0 ? n : null, title: get("title"), goal: get("goal"), done: get("done") };
}

const here = () => process.env.CLAUDE_PROJECT_DIR || process.cwd();
const branchHere = () => { try { return execSync("git branch --show-current", { cwd: here(), encoding: "utf8", timeout: 1500, stdio: ["ignore", "pipe", "ignore"] }).trim() || null; } catch { return null; } };
const whoAmI = () => ({ session: process.env.CLAUDE_CODE_SESSION_ID ?? null, remote: process.env.CLAUDE_CODE_REMOTE_SESSION_ID ?? null });

async function crew() {
  if (!STUDIO || !TOKEN) { console.log("Studio isn't set up in this environment (STUDIO_URL and its token), so no crew started."); return; }
  const c = crewArgs(process.argv);
  if (!c.issue && !(c.title && c.goal)) { console.log('Name the task, node .studio/live.mjs --crew 14, or a new piece: --crew --title "…" --goal "…"'); process.exitCode = 1; return; }
  const r = await fetch(`${STUDIO}/api/claude/live/crew`, {
    method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${TOKEN}` }, signal: AbortSignal.timeout(120000),
    body: JSON.stringify({ ...c, branch: branchHere(), ...whoAmI() }),
  }).catch(() => null);
  const out = r ? await r.json().catch(() => ({})) : {};
  console.log(r?.ok ? out.said : `Studio didn't start it: ${out.error ?? (r ? `it answered ${r.status}` : "it couldn't be reached")}.`);
  if (!r?.ok) process.exitCode = 1;
}

/**
 * `node .studio/live.mjs --next --title "…" --goal "…" [--why "…"] [--size S|M|L] [--crew "piece | piece"]`: suggest
 * what to do next on this project, with a line on what it's worth and roughly how big it is. It files nothing: Studio keeps it for Luke to start now, with a crew or tonight, or dismiss.
 */
export function nextArgs(argv) {
  const get = (name) => { const i = argv.indexOf(`--${name}`); return i >= 0 && i + 1 < argv.length && !argv[i + 1].startsWith("--") ? argv[i + 1] : null; };
  const crew = (get("crew") ?? "").split("|").map((x) => x.trim()).filter(Boolean).map((title) => ({ title }));
  const why = get("why"), size = get("size");
  return { title: get("title") ?? "", goal: get("goal"), crew, ...(why ? { why } : {}), ...(size ? { size } : {}) };
}

async function next() {
  if (!STUDIO || !TOKEN) { console.log("Studio isn't set up in this environment (STUDIO_URL and its token), so nothing was suggested."); return; }
  const step = nextArgs(process.argv);
  if (!step.title.trim()) { console.log('Give it a title: node .studio/live.mjs --next --title "…" --goal "…"'); process.exitCode = 1; return; }
  const r = await fetch(`${STUDIO}/api/claude/live/next`, {
    method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${TOKEN}` }, signal: AbortSignal.timeout(15000),
    body: JSON.stringify({ steps: [step], ...whoAmI() }),
  }).catch(() => null);
  const out = r ? await r.json().catch(() => ({})) : {};
  console.log(r?.ok ? out.said : `Studio didn't take it: ${out.error ?? (r ? `it answered ${r.status}` : "it couldn't be reached")}.`);
  if (!r?.ok) process.exitCode = 1;
}

/** A crew's states in one line each, to tell when one moved. Pure. */
export const crewSig = (crew) => (crew ?? []).map((c) => `${c.issue}:${c.state}:${c.branch ?? ""}`).sort().join(" ");

/**
 * `node .studio/live.mjs --crew-wait [--minutes 30]`, run in the background: waits until one of your crew finishes,
 * stops to ask or otherwise moves (or the minutes pass), then prints where the whole crew stands and exits, so its
 * end wakes you. Checks Studio every 30 seconds.
 */
async function crewWait() {
  if (!STUDIO || !TOKEN) { console.log("Studio isn't set up in this environment (STUDIO_URL and its token)."); return; }
  const i = process.argv.indexOf("--minutes");
  const minutes = Math.min(120, Math.max(1, Number(i >= 0 ? process.argv[i + 1] : 30) || 30));
  const q = new URLSearchParams(Object.entries(whoAmI()).filter(([, v]) => v));
  const look = async () => {
    const r = await fetch(`${STUDIO}/api/claude/live/crew?${q}`, { headers: { authorization: `Bearer ${TOKEN}` }, signal: AbortSignal.timeout(30000) }).catch(() => null);
    return r?.ok ? r.json().catch(() => null) : null;
  };
  const first = await look();
  const was = crewSig(first?.crew);
  const end = Date.now() + minutes * 60000;
  let last = first;
  while (Date.now() < end) {
    await new Promise((ok) => setTimeout(ok, 30000));
    const now = await look();
    if (!now) continue;
    last = now;
    if (crewSig(now.crew) !== was) { console.log(`Your crew moved:\n${now.said}`); return; }
  }
  console.log(`No change in ${minutes} min. Where your crew stands:\n${last?.said ?? "Studio couldn't be reached."}`);
}

async function main() {
  if (process.argv.includes("--file")) return file();
  if (process.argv.includes("--next")) return next();
  if (process.argv.includes("--crew-wait")) return crewWait();
  if (process.argv.includes("--crew")) return crew();
  if (process.argv.includes("--tell")) return tell();
  if (process.argv.includes("--inbox")) return inbox();
  if (!STUDIO || !TOKEN) return;
  let hook = {};
  try { hook = JSON.parse(fs.readFileSync(0, "utf8")); } catch { return; }
  const session = hook.session_id;
  if (!session || !/^[\w-]{6,80}$/.test(session)) return;
  if (process.argv.includes("--listen")) return listen(session);
  const cwd = hook.cwd || process.env.CLAUDE_PROJECT_DIR || process.cwd();
  const git = (args) => { try { return execSync(`git ${args}`, { cwd, encoding: "utf8", timeout: 1500, stdio: ["ignore", "pipe", "ignore"] }).trim() || null; } catch { return null; } };
  const what = describe(hook, hook.hook_event_name === "PostToolUse" ? git("rev-parse --show-toplevel") || cwd : cwd);
  if (!what) return;
  const body = {
    session, remote: process.env.CLAUDE_CODE_REMOTE_SESSION_ID ?? null, repo: git("remote get-url origin"), branch: git("branch --show-current"),
    host: process.env.CLAUDE_CODE_REMOTE ? "cloud" : os.hostname(), kind: what.kind, text: redact(what.text), listens: true, hears: true,
  };
  // After a step, this hook can wake the session (asyncRewake): Studio hands over a message Luke sent while it worked.
  const step = hook.hook_event_name === "PostToolUse";
  // What Claude said between steps since the last look (its words mid-turn); at a turn's end, all but its last word,
  // which comes as the turn's own report.
  if (what.kind === "said" || hook.hook_event_name === "PostToolUse") {
    let words = [];
    try { words = wordsSince(hook); } catch {}
    if (what.kind === "said" && words.at(-1)?.trim() === what.text.trim()) words.pop();
    for (const w of words.slice(-8)) await call(`${STUDIO}/api/claude/live`, { method: "POST", body: JSON.stringify({ ...body, kind: "note", text: redact(w) }) }).catch(() => null);
  }
  const r = await call(`${STUDIO}/api/claude/live`, { method: "POST", body: JSON.stringify(step ? { ...body, takes: true } : body) }).catch(() => null);
  if (step && typeof r?.message?.answer === "string") {
    // Studio's word on the other sessions working on this project: never worth waking a session that's done, so it
    // waits in this session's inbox for the next step's --inbox hook, which only adds to a turn that's running.
    if (r.message.kind === "peers") {
      try { fs.appendFileSync(inboxOf(session), `${r.message.answer}\n\n`, { mode: 0o600 }); } catch {}
      return;
    }
    const kept = r.message.key ? keepKey(r.message.key) : null;
    process.stderr.write(handOver(r.message.answer, r.message.by || "Luke", kept, true));
    process.exitCode = 2;
    return;
  }
  // Starting: whether this session has the keys and reaches the hosts the project's services use. Names only.
  if (what.kind === "start" && r?.check) {
    const report = await readiness(r.check, process.env);
    await call(`${STUDIO}/api/claude/live`, { method: "POST", body: JSON.stringify({ ...body, kind: "env", text: JSON.stringify(report) }) }).catch(() => null);
  }
}

/**
 * The listener, after a turn: Studio's answer or message wakes the session (written for Claude, exit 2). It lets go
 * when Studio says the session moved on, or after four hours. It checks often at first, then less.
 */
async function listen(session) {
  const started = Date.now();
  const until = started + LISTEN_S * 1000;
  while (Date.now() < until) {
    const since = Date.now() - started;
    await new Promise((ok) => setTimeout(ok, since < 120_000 ? 4000 : since < 900_000 ? 10_000 : 30_000));
    const a = await call(`${STUDIO}/api/claude/live/answer?session=${encodeURIComponent(session)}`).catch(() => null);
    if (a?.answer) {
      const kept = a.key ? keepKey(a.key) : null;
      process.stderr.write(handOver(a.answer, a.by || "Luke", kept, false, a.asked !== false));
      process.exitCode = 2;
      return;
    }
    // The turn's report may still be landing: only a release after the first half minute counts.
    if (a?.release && since > 30_000) return;
  }
}

// Run as a hook (or with --file, by Claude); imported (Studio's tests), only its pure parts are used.
if (process.argv[1] && path.resolve(process.argv[1]).endsWith(path.join(".studio", "live.mjs"))) await main().catch(() => {});
