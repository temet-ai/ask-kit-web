// A web search, for a question that comes without an address. Search engines answer a plain GET with
// a CAPTCHA, so with WEB_SEARCH=claude this runs the search tool of the `claude` program, on the account it is signed in to:
// one short call to a small model, with no other tool, no settings files and no saved session. Only the
// titles and addresses it found are used. What the pages say is read from the pages.
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const OFF = "web search is turned off for this kit (each one uses a little of the person's Claude plan; WEB_SEARCH=claude turns it on), so the question needs an address";
const NO_CLAUDE = "WEB_SEARCH is on, but there is no `claude` program on this machine to search with (CLAUDE_BIN)";

// --restricted skips the person's settings files; their `env` block can hold the proxy or certificates the program needs.
const settingsEnv = () => {
  try {
    const env = JSON.parse(fs.readFileSync(path.join(process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), ".claude"), "settings.json"), "utf8")).env ?? {};
    return Object.fromEntries(Object.entries(env).filter(([k, v]) => typeof v === "string" && k !== "CLAUDE_CODE_PLUGIN_DIRS"));
  } catch {
    return {};
  }
};

/** The search result in one line of the program's stream, or null: {query, results:[{title, url}]}. */
export function resultOf(line) {
  let d;
  try {
    d = JSON.parse(line);
  } catch {
    return null;
  }
  const t = d?.type === "user" ? d.tool_use_result : null;
  if (!t || !Array.isArray(t.results)) return null;
  const seen = new Set();
  const results = t.results
    .flatMap((r) => (Array.isArray(r?.content) ? r.content : []))
    .filter((r) => /^https?:\/\//.test(r?.url ?? "") && !seen.has(r.url) && seen.add(r.url))
    .map((r) => ({ title: String(r.title ?? "").trim(), url: r.url }));
  return { query: t.query, results };
}

export function searchWeb(query, { on = false, bin, timeoutMs = 45_000 } = {}) {
  if (!on || !bin) return Promise.resolve({ query, results: [], error: on ? NO_CLAUDE : OFF });
  const args = ["-p", `Call WebSearch once with exactly this query, then reply with the word done.\n\n${query}`, "--model", "haiku", "--tools", "WebSearch", "--allowedTools", "WebSearch", "--restricted", "--strict-mcp-config", "--no-session-persistence", "--disable-slash-commands", "--system-prompt", "You run one web search and add nothing to it.", "--output-format", "stream-json", "--verbose"];
  return new Promise((resolve) => {
    const child = spawn(bin, args, { cwd: os.tmpdir(), stdio: ["ignore", "pipe", "pipe"], env: { ...process.env, ...settingsEnv() } });
    let rest = "";
    let said = "";
    let done = false;
    const finish = (r) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      child.kill(); // the results are in; the model's closing word is not needed
      resolve(r);
    };
    const fail = (why) => finish({ query, results: [], error: `the search failed: ${why}`.slice(0, 400) });
    const timer = setTimeout(() => fail(`no answer in ${timeoutMs / 1000} s`), timeoutMs);
    child.stdout.setEncoding("utf8").on("data", (s) => {
      const lines = (rest + s).split("\n");
      rest = lines.pop();
      for (const l of lines) {
        const r = resultOf(l);
        if (r) return finish({ query, ...(r.query && r.query !== query ? { searched: r.query } : {}), results: r.results, ...(r.results.length ? {} : { note: "the search found no pages; try other words" }) });
        if (/"type":"result"/.test(l)) {
          try {
            said = String(JSON.parse(l).result ?? "");
          } catch {}
        }
      }
    });
    let err = "";
    child.stderr.setEncoding("utf8").on("data", (s) => (err = (err + s).slice(-400)));
    child.on("error", (e) => fail(e.code === "ENOENT" ? NO_CLAUDE : e.message));
    child.on("close", (code) => fail(said || err.trim() || `claude ended with code ${code}`));
  });
}
