import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";

const state = fs.mkdtempSync(path.join(os.tmpdir(), "web-search-"));
process.env.ASK_KIT_STATE = state;
const { make } = await import("../web.mjs");
const { default: search } = await import("../scripts/search.mjs");

const server = http.createServer((req, res) => {
  if (req.url === "/pies") return res.writeHead(200, { "Content-Type": "text/html" }).end("<main><h1>Dibbler's pies</h1><p>A pie costs three pence, onions extra.</p></main>");
  res.writeHead(404, { "Content-Type": "text/html" }).end("<main><h1>Not here</h1><p>No pie page.</p></main>");
});
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const base = `http://127.0.0.1:${server.address().port}`;

// A stand-in for the claude program: it logs each run and prints the stream the real one prints.
const bin = path.join(state, "claude.mjs");
const log = path.join(state, "runs");
const result = { type: "user", tool_use_result: { query: "pie price", results: [{ content: [{ title: "Pies", url: `${base}/pies` }, { title: "Pies", url: `${base}/pies` }, { title: "Gone", url: `${base}/gone` }] }, "Pies cost about nine pence."] } };
fs.writeFileSync(bin, `#!${process.execPath}\nimport fs from "node:fs";\nfs.appendFileSync(${JSON.stringify(log)}, "run\\n");\nif (process.argv[3].includes("broken")) { console.log(JSON.stringify({ type: "result", result: "Not logged in" })); process.exit(1); }\nconsole.log(JSON.stringify({ type: "system" }));\nconsole.log(${JSON.stringify(JSON.stringify(result))});\nsetTimeout(() => {}, 30000);\n`, { mode: 0o755 });
try {
  const web = make({ settings: { WEB_SEARCH: "claude", CLAUDE_BIN: bin } });
  const r = await search({ web }, { query: "pie price", words: "pence" });
  assert.deepEqual(r.searches[0].results, [{ title: "Pies", url: `${base}/pies` }, { title: "Gone", url: `${base}/gone` }], "each address once, without the search tool's own summary");
  assert.match(r.read[0].passages[0].text, /three pence/, "the fact comes from the page");
  assert.equal(r.read[1].status, 404, "a result that is gone says so");

  await web.search("pie price");
  assert.equal(fs.readFileSync(log, "utf8"), "run\n", "the same query is not sent twice");
  assert.match((await web.search("broken")).error, /Not logged in/);
  assert.match((await make({ settings: { CLAUDE_BIN: bin } }).search("pie price")).error, /turned off/, "search stays off until it is turned on");
  assert.match((await make({ settings: { WEB_SEARCH: "claude" } }).search("pie price")).error, /no `claude` program/);
  assert.equal(fs.readFileSync(log, "utf8"), "run\nrun\n", "a search that is off runs nothing");
  console.log("ok: search gives addresses, reads the pages for the words and reports a failed search");
} finally {
  server.close();
  fs.rmSync(state, { recursive: true, force: true });
}
