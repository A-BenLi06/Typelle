// Probe: prefs panel scrolling + uniform width + fullscreen geometry.
import { spawn } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const outDir = "C:/Users/ben_l/Documents/Coding/obsidian-uwp/docs/captures/prefs";
const server = spawn("python", ["-m", "http.server", "4197", "--bind", "127.0.0.1", "--directory", "C:/Users/ben_l/Documents/Coding/obsidian-uwp"], { stdio: "ignore" });
await new Promise((r) => setTimeout(r, 2000));
const proc = spawn("C:/Program Files/Google/Chrome/Application/chrome.exe", ["--remote-debugging-port=9377", `--user-data-dir=${mkdtempSync(join(tmpdir(), "scrollprobe-"))}`, "--no-first-run", "--headless=new", "--disable-gpu", "--window-size=1600,1000", "about:blank"], { stdio: "ignore" });
await new Promise((r) => setTimeout(r, 2500));
const targets = await fetch("http://127.0.0.1:9377/json/list").then((r) => r.json());
const ws = new WebSocket(targets.find((t) => t.type === "page").webSocketDebuggerUrl);
await new Promise((r) => (ws.onopen = r));
let id = 0; const pending = new Map();
ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } };
const send = (method, params = {}) => new Promise((resolve) => { id += 1; pending.set(id, resolve); ws.send(JSON.stringify({ id, method, params })); });
await send("Page.enable");
await send("Page.navigate", { url: "http://127.0.0.1:4197/index.html" });
await new Promise((r) => setTimeout(r, 2500));

await send("Runtime.evaluate", { expression: `(() => {
  document.getElementById("ribbonSettingsBtn").click();
  return "open";
})()`, returnByValue: true });
await new Promise((r) => setTimeout(r, 400));

const metrics = await send("Runtime.evaluate", { expression: `(() => {
  const panel = document.querySelector(".prefs-panel");
  const content = document.querySelector(".prefs-content");
  const pages = Array.from(document.querySelectorAll(".prefs-page")).map((p) => ({
    page: p.getAttribute("data-prefs-page"),
    width: p.getBoundingClientRect().width,
    scrollHeight: p.scrollHeight,
  }));
  return {
    panelRect: { w: Math.round(panel.getBoundingClientRect().width), h: Math.round(panel.getBoundingClientRect().height) },
    viewport: { w: window.innerWidth, h: window.innerHeight },
    contentClient: content.clientHeight,
    contentScroll: content.scrollHeight,
    scrollable: content.scrollHeight > content.clientHeight,
    pages,
  };
})()`, returnByValue: true });
console.log("METRICS:", JSON.stringify(metrics.result.result.value, null, 1));

// scroll the markdown page to bottom and capture
await send("Runtime.evaluate", { expression: `(() => {
  const content = document.querySelector(".prefs-content");
  content.scrollTop = content.scrollHeight;
  return content.scrollTop;
})()`, returnByValue: true });
await new Promise((r) => setTimeout(r, 300));
const shot = await send("Page.captureScreenshot", { format: "png" });
writeFileSync(outDir + "/prefs-scroll-bottom.png", Buffer.from(shot.result.data, "base64"));
console.log("saved scrolled capture");
proc.kill();
server.kill();
