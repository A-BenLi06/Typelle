import { spawn } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

// Serve the DEPLOYED AppX www folder and check the page boots.
const server = spawn("python", ["-m", "http.server", "4174", "--bind", "127.0.0.1", "--directory", "C:/Users/ben_l/Documents/Coding/obsidian-uwp/uwp/MarkdownStudio.Uwp/bin/x64/Debug/AppX/www"], { stdio: "ignore" });
await new Promise((r) => setTimeout(r, 2000));

const proc = spawn("C:/Program Files/Google/Chrome/Application/chrome.exe", ["--remote-debugging-port=9363", `--user-data-dir=${mkdtempSync(join(tmpdir(), "appxchk-"))}`, "--no-first-run", "--headless=new", "--disable-gpu", "about:blank"], { stdio: "ignore" });
await new Promise((r) => setTimeout(r, 2500));
const targets = await fetch("http://127.0.0.1:9363/json/list").then((r) => r.json());
const ws = new WebSocket(targets.find((t) => t.type === "page").webSocketDebuggerUrl);
await new Promise((r) => (ws.onopen = r));
let id = 0; const pending = new Map();
const errors = [];
ws.onmessage = (e) => {
  const m = JSON.parse(e.data);
  if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
  if (m.method === "Runtime.exceptionThrown") {
    const d = m.params.exceptionDetails;
    errors.push(((d.exception && d.exception.description) || d.text).slice(0, 140));
  }
};
const send = (method, params = {}) => new Promise((resolve) => { id += 1; pending.set(id, resolve); ws.send(JSON.stringify({ id, method, params })); });
await send("Runtime.enable");
await send("Page.enable");
await send("Page.navigate", { url: "http://127.0.0.1:4174/index.html" });
await new Promise((r) => setTimeout(r, 4000));
const res = await send("Runtime.evaluate", { expression: `
  JSON.stringify({
    menus: document.querySelectorAll("#menuBar .menu-btn").length,
    previewKids: document.getElementById("preview") ? document.getElementById("preview").childElementCount : -1,
    mdMath: document.querySelectorAll("#preview .md-math").length,
    katexCssRules: (() => {
      for (const sheet of document.styleSheets) {
        if (!sheet.href && sheet.cssRules && sheet.cssRules.length > 200) return sheet.cssRules.length;
      }
      return -1;
    })()
  })
`, returnByValue: true });
console.log(res.result.result.value);
console.log("errors:", JSON.stringify(errors.slice(0, 3)));
proc.kill(); server.kill();
process.exit(0);
