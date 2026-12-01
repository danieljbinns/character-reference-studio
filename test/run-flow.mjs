#!/usr/bin/env node
/* Headless UI flow with mocked Pollinations network. */
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".png": "image/png",
  ".json": "application/json",
  ".md": "text/markdown; charset=utf-8"
};

function inject(html) {
  const tag = '<script defer src="test/mock-and-drive.js"></script>\n';
  if (html.includes("test/mock-and-drive.js")) return html;
  return html.replace('<script defer src="app.js', tag + '  <script defer src="app.js');
}

let result = null;
let resolveResult;
const resultP = new Promise((r) => { resolveResult = r; });

const server = http.createServer((req, res) => {
  const url = new URL(req.url, "http://127.0.0.1");
  if (req.method === "POST" && url.pathname === "/__test_result") {
    let body = "";
    req.on("data", (c) => { body += c; if (body.length > 1e6) req.destroy(); });
    req.on("end", () => {
      try { result = JSON.parse(body); } catch (e) { result = { ok: false, errors: ["bad json " + e.message] }; }
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end('{"ok":true}');
      resolveResult(result);
    });
    return;
  }
  let rel = decodeURIComponent(url.pathname);
  if (rel === "/") rel = "/index.html";
  const file = path.normalize(path.join(root, rel));
  if (!file.startsWith(root)) { res.writeHead(403); res.end(); return; }
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404); res.end("not found"); return; }
    let out = data;
    const ext = path.extname(file);
    if (rel === "/index.html") out = Buffer.from(inject(data.toString("utf8")), "utf8");
    res.writeHead(200, { "Content-Type": MIME[ext] || "application/octet-stream", "Cache-Control": "no-store" });
    res.end(out);
  });
});

await new Promise((r) => server.listen(0, "127.0.0.1", r));
const port = server.address().port;
const url = `http://127.0.0.1:${port}/?crs_test=1`;

const chrome = spawn("google-chrome", [
  "--headless=new",
  "--disable-gpu",
  "--no-sandbox",
  "--disable-dev-shm-usage",
  "--disable-background-networking",
  "--disable-extensions",
  "--window-size=1280,900",
  url
], { stdio: "ignore" });

const timeout = setTimeout(() => {
  if (!result) resolveResult({ ok: false, errors: ["timed out waiting for the headless UI test"] });
}, 25000);

const report = await resultP;
clearTimeout(timeout);
try { chrome.kill("SIGTERM"); } catch (e) { /* ignore */ }
server.close();

console.log(JSON.stringify(report, null, 2));
if (!report || !report.ok) {
  console.error("UI flow test failed");
  process.exit(1);
}
console.error("UI flow test passed");
