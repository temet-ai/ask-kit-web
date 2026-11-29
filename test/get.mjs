import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";

const state = fs.mkdtempSync(path.join(os.tmpdir(), "web-get-"));
process.env.ASK_KIT_STATE = state;
const { make } = await import("../web.mjs");

// A registry answer larger than 30,000 characters, one entry with a long single-line body, and a long text page.
const patrols = Array.from({ length: 400 }, (_, i) => ({ number: i + 1, name: `Patrol ${i + 1}`, street: "Treacle Mine Road", notes: "Ankh-Morpork City Watch, night shift" }));
patrols[399].body = "Vimes ".repeat(7000);
const roster = JSON.stringify({ total: patrols.length, items: patrols });
const ledger = Array.from({ length: 3000 }, (_, i) => `Line ${i + 1}: ${i === 2999 ? "Sergeant Colon signs off" : "nothing to report"}`).join("\n");

const server = http.createServer((req, res) => {
  if (req.url === "/roster.json") return res.writeHead(200, { "Content-Type": "application/json" }).end(roster);
  if (req.url === "/ledger.txt") return res.writeHead(200, { "Content-Type": "text/plain" }).end(ledger);
  res.writeHead(404).end();
});
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const base = `http://127.0.0.1:${server.address().port}`;
try {
  const web = make({ settings: { WEB_ALLOW_PRIVATE: "1" } });

  const r = await web.get(`${base}/roster.json`, { max: 2000 });
  assert.ok(r.ok);
  assert.ok(roster.length > 30_000);
  assert.deepEqual(r.json, JSON.parse(roster), "a JSON response comes back parsed and whole, whatever max is");
  assert.equal(r.json.items[399].body.length, 42_000);
  assert.ok(r.text.startsWith("```json\n") && r.text.length <= 2000);

  const whole = await web.get(`${base}/ledger.txt`, { max: 500_000 });
  assert.ok(ledger.length > 30_000);
  assert.equal(whole.text, ledger, "a max above 30,000 characters reads the whole page");
  assert.equal(whole.more, undefined);
  assert.ok(whole.text.split("\n").some((l) => /Sergeant Colon/.test(l)));

  const part = await web.get(`${base}/ledger.txt`);
  assert.ok(part.text.length <= 6000 && part.more, "the default is still 6000 characters with a way to read on");
  console.log("ok: get returns a JSON body parsed and whole, and honours a max above 30,000 characters");
} finally {
  server.close();
  fs.rmSync(state, { recursive: true, force: true });
}
