#!/usr/bin/env node
// Studio kit: reports what each Claude Code session in this repo used to Studio's Spend page, wherever the
// session runs (your computer, Claude Code on the web or your phone), whoever started it. Claude Code runs it
// as a hook (.claude/settings.json) when a turn finishes and when the session ends. It reads the session's own
// transcript, totals the tokens by model (subagents included), and posts them with the repo and branch;
// Studio prices them and puts them on the project.
//
// Needs STUDIO_URL and STUDIO_SESSION_TOKEN in the environment (Studio's Spend page shows both). Without them
// it does nothing. It never prints, never blocks the session, and never fails it.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execSync } from "node:child_process";

const STUDIO = process.env.STUDIO_URL?.trim().replace(/\/$/, "");
// A network secret for Studio's host in a cloud session (the network adds the real token to the request), else the variable.
const TOKEN = process.env.STUDIO_SESSION_TOKEN?.trim() || (process.env.CLAUDE_CODE_REMOTE ? "network-secret" : "");

/** Totals from transcript lines: each API response once (a response's blocks share its message id). */
export function totals(lines) {
  const seen = new Set();
  const models = {};
  let first = null, last = null, maxContext = 0, turns = 0, studioIssue = null, opened = false;
  for (const line of lines) {
    let e;
    try { e = JSON.parse(line); } catch { continue; }
    if (e.timestamp) { first ??= e.timestamp; last = e.timestamp; }
    if (e.type === "user" && !e.isSidechain) {
      const c = e.message?.content;
      const words = typeof c === "string" ? c : Array.isArray(c) ? c.filter((b) => b?.type === "text").map((b) => b.text).join("\n") : "";
      if (words) {
        turns++;
        // A session Studio started opens with its payload ("Studio task … issue: #12"): Studio counts it as that agent's.
        if (!opened) studioIssue = /Studio task[\s\S]{0,400}?issue: #(\d+)/.exec(words)?.[1] ?? null;
        opened = true;
      }
    }
    const m = e.message;
    const u = m?.usage;
    if (e.type !== "assistant" || !u || !m.model || m.model === "<synthetic>") continue;
    const id = m.id ?? e.requestId ?? e.uuid;
    if (id && seen.has(id)) continue;
    if (id) seen.add(id);
    const n = (v) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Number(v) : 0);
    const split = u.cache_creation && (u.cache_creation.ephemeral_5m_input_tokens != null || u.cache_creation.ephemeral_1h_input_tokens != null);
    const t = (models[m.model] ??= { calls: 0, input: 0, write5m: 0, write1h: 0, read: 0, output: 0, searches: 0 });
    t.calls++;
    t.input += n(u.input_tokens);
    t.write5m += split ? n(u.cache_creation.ephemeral_5m_input_tokens) : n(u.cache_creation_input_tokens);
    t.write1h += split ? n(u.cache_creation.ephemeral_1h_input_tokens) : 0;
    t.read += n(u.cache_read_input_tokens);
    t.output += n(u.output_tokens);
    t.searches += n(u.server_tool_use?.web_search_requests);
    if (!e.isSidechain) maxContext = Math.max(maxContext, n(u.input_tokens) + n(u.cache_creation_input_tokens) + n(u.cache_read_input_tokens));
  }
  return { models, first, last, maxContext, turns, studioIssue: studioIssue ? Number(studioIssue) : null };
}

/** The session's transcript and its subagents' (newer Claude Code keeps those beside it, in <session>/subagents). */
function transcripts(file, session) {
  const out = [file];
  const sub = path.join(path.dirname(file), session, "subagents");
  try { for (const f of fs.readdirSync(sub)) if (f.endsWith(".jsonl")) out.push(path.join(sub, f)); } catch {}
  return out;
}

async function main() {
  if (!STUDIO || !TOKEN) return;
  let hook = {};
  try { hook = JSON.parse(fs.readFileSync(0, "utf8")); } catch { return; }
  const session = hook.session_id;
  const file = hook.transcript_path;
  if (!session || !file || !/^[\w-]{6,80}$/.test(session) || !fs.existsSync(file)) return;
  // A turn's end reports at most every two minutes; the session's end always does.
  const ending = hook.hook_event_name === "SessionEnd";
  const mark = path.join(os.tmpdir(), `studio-usage-${session}.json`);
  let state = {};
  try { state = JSON.parse(fs.readFileSync(mark, "utf8")); } catch {}
  if (!ending && Date.now() - (state.at ?? 0) < 120_000) return;

  const lines = transcripts(file, session).flatMap((f) => { try { return fs.readFileSync(f, "utf8").split("\n"); } catch { return []; } });
  const t = totals(lines);
  if (!Object.keys(t.models).length) return;
  const cwd = hook.cwd || process.env.CLAUDE_PROJECT_DIR || process.cwd();
  const git = (args) => { try { return execSync(`git ${args}`, { cwd, encoding: "utf8", timeout: 1500, stdio: ["ignore", "pipe", "ignore"] }).trim() || null; } catch { return null; } };
  const body = {
    session, repo: git("remote get-url origin"), branch: git("branch --show-current"), started: t.first, ended: t.last,
    models: t.models, max_context: t.maxContext, turns: t.turns, ended_session: ending, studio_issue: t.studioIssue,
    // claude.ai's id for a cloud session (what Studio started and its comments name), so Studio ties these totals to its task.
    remote: process.env.CLAUDE_CODE_REMOTE_SESSION_ID ?? null,
    host: process.env.CLAUDE_CODE_REMOTE ? "cloud" : os.hostname(), billing: process.env.ANTHROPIC_API_KEY ? "api" : "plan",
  };
  const sig = JSON.stringify(t.models);
  if (sig === state.sig && !ending) return;
  try {
    const res = await fetch(`${STUDIO}/api/usage/session`, {
      method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${TOKEN}` },
      body: JSON.stringify(body), signal: AbortSignal.timeout(4000),
    });
    if (res.ok) fs.writeFileSync(mark, JSON.stringify({ at: Date.now(), sig }));
  } catch {}
}

// Run as a hook; imported (Studio's tests), only `totals` is used.
if (process.argv[1] && path.resolve(process.argv[1]).endsWith(path.join(".studio", "usage.mjs"))) await main().catch(() => {});
