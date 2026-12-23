import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";

const state = fs.mkdtempSync(path.join(os.tmpdir(), "web-passing-"));
process.env.ASK_KIT_STATE = state;
const { make, isBotCheck } = await import("../web.mjs");
const { get } = await import("../http.mjs");

const seen = {};
const page = "<html><body><main><h1>Night Watch roster</h1><p>Vimes has the late shift.</p></main></body></html>";
const check = "<html><head><title>Clacks Search</title></head><body><form><p>Unfortunately, bots use Clacks Search too. Please complete the following challenge to confirm this search was made by a human.</p></form></body></html>";
const server = http.createServer((req, res) => {
  const n = (seen[req.url] = (seen[req.url] ?? 0) + 1);
  const html = (status, body, more = {}) => res.writeHead(status, { "Content-Type": "text/html", ...more }).end(body);
  if (req.url === "/cut" && n < 3) return req.socket.destroy();
  if (req.url === "/busy" && n < 2) return html(429, "slow down", { "Retry-After": "0" });
  if (req.url === "/later") return html(429, "slow down", { "Retry-After": "3600" });
  if (req.url === "/always-cut") return req.socket.destroy();
  if (req.url === "/search") return html(202, check);
  if (req.url === "/missing") return html(404, "<main><h1>Not found</h1><p>Try the roster.</p></main>");
  html(200, page);
});
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const base = `http://127.0.0.1:${server.address().port}`;
const o = { allowPrivate: true, waits: [5, 5, 5] };
try {
  const cut = await get(`${base}/cut`, o);
  assert.ok(cut.ok && cut.tries === 3, "a cut connection is tried again");
  assert.ok((await get(`${base}/busy`, o)).ok, "a 429 is tried again after the pause it asks for");
  const later = await get(`${base}/later`, o);
  assert.ok(later.status === 429 && later.tries === 1, "a pause too long to wait for is reported at once");
  const dead = await get(`${base}/always-cut`, o);
  assert.ok(!dead.ok && dead.code === "ECONNRESET" && dead.tries === 4);
  assert.equal((await get(`${base}/always-cut`, o)).tries, 1, "a host that stayed down is not waited for again straight away");

  const web = make({ settings: {} });
  const bot = await web.get(`${base}/search`);
  assert.ok(bot.ok === false && bot.code === "EBOTCHECK" && bot.status === 202, "a bot check served as a success is a failure");
  await assert.rejects(web.find(`${base}/search`, "roster"), /bot check/);
  assert.ok(!isBotCheck("<p>How to verify you are human</p>", "word ".repeat(400)), "an article about CAPTCHAs is an article");

  const gone = await web.find(`${base}/missing`, "roster");
  assert.ok(gone.ok === false && gone.status === 404 && /error page/.test(gone.note), "a hit on a 404's own text says it is not the page");
  assert.equal((await web.find(`${base}/roster`, "Vimes")).ok, undefined);
  console.log("ok: passing failures are retried; bot checks and error pages are not taken for the page");
} finally {
  server.close();
  server.closeAllConnections();
  fs.rmSync(state, { recursive: true, force: true });
}
