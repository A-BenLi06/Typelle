import { spawn } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const proc = spawn("C:/Program Files/Google/Chrome/Application/chrome.exe", ["--remote-debugging-port=9357", `--user-data-dir=${mkdtempSync(join(tmpdir(), "dbg3-"))}`, "--no-first-run", "--headless=new", "--disable-gpu", "about:blank"], { stdio: "ignore" });
await new Promise((r) => setTimeout(r, 2500));
const targets = await fetch("http://127.0.0.1:9357/json/list").then((r) => r.json());
const ws = new WebSocket(targets.find((t) => t.type === "page").webSocketDebuggerUrl);
await new Promise((r) => (ws.onopen = r));
let id = 0; const pending = new Map();
ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } };
const send = (method, params = {}) => new Promise((resolve) => { id += 1; pending.set(id, resolve); ws.send(JSON.stringify({ id, method, params })); });
await send("Page.enable");
await send("Page.navigate", { url: "http://127.0.0.1:4173/index.html?dbg3=1" });
await new Promise((r) => setTimeout(r, 3000));
const res = await send("Runtime.evaluate", { expression: `
  (() => {
    const boxes = document.querySelectorAll('#preview input[type="checkbox"]');
    const preview = document.getElementById("preview");
    const sample = preview.innerHTML;
    const at = sample.indexOf("checkbox");
    return JSON.stringify({
      boxes: boxes.length,
      sample: at === -1 ? sample.slice(0, 300) : sample.slice(Math.max(0, at - 120), at + 40),
      menus: document.querySelectorAll("#menuBar .menu-btn").length,
      wordCount: document.getElementById("wordCount").textContent,
      dirty: document.getElementById("saveState").textContent
    });
  })()
`, returnByValue: true });
console.log(res.result.result.value);
proc.kill();
process.exit(0);
