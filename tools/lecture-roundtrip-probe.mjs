// Round-trip the REAL lecture file: load -> sync from preview -> diff
import { spawn } from "node:child_process";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const md = readFileSync("D:/Downloads/线性代数B期末复习讲义.md", "utf8");
const server = spawn("python", ["-m", "http.server", "4207", "--bind", "127.0.0.1", "--directory", "C:/Users/ben_l/Documents/Coding/obsidian-uwp"], { stdio: "ignore" });
await new Promise((r) => setTimeout(r, 2000));
const proc = spawn("C:/Program Files/Google/Chrome/Application/chrome.exe", ["--remote-debugging-port=9387", `--user-data-dir=${mkdtempSync(join(tmpdir(), "rt-"))}`, "--no-first-run", "--headless=new", "--disable-gpu", "about:blank"], { stdio: "ignore" });
await new Promise((r) => setTimeout(r, 2500));
const targets = await fetch("http://127.0.0.1:9387/json/list").then((r) => r.json());
const ws = new WebSocket(targets.find((t) => t.type === "page").webSocketDebuggerUrl);
await new Promise((r) => (ws.onopen = r));
let id = 0; const pending = new Map();
ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } };
const send = (method, params = {}) => new Promise((resolve) => { id += 1; pending.set(id, resolve); ws.send(JSON.stringify({ id, method, params })); });
await send("Page.enable");
await send("Page.navigate", { url: "http://127.0.0.1:4207/index.html" });
await new Promise((r) => setTimeout(r, 2500));
const evalPage = async (expression) => {
  const res = await send("Runtime.evaluate", { expression, returnByValue: true });
  if (res.result.exceptionDetails) return { __exception: res.result.exceptionDetails.text };
  return res.result.result.value;
};

await evalPage(`(() => {
  const input = document.getElementById("markdownInput");
  input.value = ${JSON.stringify(md)};
  input.dispatchEvent(new Event("input", { bubbles: true }));
  return "loaded";
})()`);
await new Promise((r) => setTimeout(r, 2500));
await evalPage(`window.__MarkdownStudioTest.syncPreview(); "synced"`);
await new Promise((r) => setTimeout(r, 400));

const diff = await evalPage(`(() => {
  const original = ${JSON.stringify(md)};
  const now = document.getElementById("markdownInput").value;
  if (original === now) return { identical: true };
  // locate first divergence
  let i = 0;
  while (i < original.length && i < now.length && original[i] === now[i]) i += 1;
  return {
    identical: false,
    at: i,
    originalAround: JSON.stringify(original.slice(Math.max(0, i - 60), i + 60)),
    nowAround: JSON.stringify(now.slice(Math.max(0, i - 60), i + 60)),
    lenDelta: now.length - original.length,
  };
})()`);
console.log(JSON.stringify(diff, null, 1));
proc.kill();
server.kill();
