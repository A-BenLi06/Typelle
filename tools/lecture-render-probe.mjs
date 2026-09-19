// Render the real lecture file in the app and screenshot a bracket-math block
import { spawn } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const md = readFileSync("D:/Downloads/线性代数B期末复习讲义.md", "utf8");
const outDir = "C:/Users/ben_l/Documents/Coding/obsidian-uwp/docs/captures";
const server = spawn("python", ["-m", "http.server", "4207", "--bind", "127.0.0.1", "--directory", "C:/Users/ben_l/Documents/Coding/obsidian-uwp"], { stdio: "ignore" });
await new Promise((r) => setTimeout(r, 2000));
const proc = spawn("C:/Program Files/Google/Chrome/Application/chrome.exe", ["--remote-debugging-port=9387", `--user-data-dir=${mkdtempSync(join(tmpdir(), "lec-"))}`, "--no-first-run", "--headless=new", "--disable-gpu", "--window-size=1200,900", "about:blank"], { stdio: "ignore" });
await new Promise((r) => setTimeout(r, 2500));
const targets = await fetch("http://127.0.0.1:9387/json/list").then((r) => r.json());
const ws = new WebSocket(targets.find((t) => t.type === "page").webSocketDebuggerUrl);
await new Promise((r) => (ws.onopen = r));
let id = 0; const pending = new Map();
ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } };
const send = (method, params = {}) => new Promise((resolve) => { id += 1; pending.set(id, resolve); ws.send(JSON.stringify({ id, method, params })); });
await send("Page.enable");
await send("Emulation.setDeviceMetricsOverride", { width: 1200, height: 900, deviceScaleFactor: 1, mobile: false });
await send("Page.navigate", { url: "http://127.0.0.1:4207/index.html" });
await new Promise((r) => setTimeout(r, 2500));
const evalPage = async (expression) => {
  const res = await send("Runtime.evaluate", { expression, returnByValue: true });
  if (res.result.exceptionDetails) return { __exception: res.result.exceptionDetails.text };
  return res.result.result.value;
};

// switch to write mode and load the real file
await evalPage(`(() => {
  const pill = Array.from(document.querySelectorAll("button[data-mode]")).find((b) => b.getAttribute("data-mode") === "write");
  pill.click();
  const input = document.getElementById("markdownInput");
  input.value = ${JSON.stringify(md)};
  input.dispatchEvent(new Event("input", { bubbles: true }));
  return "loaded " + input.value.length + " chars";
})()`);
await new Promise((r) => setTimeout(r, 2500));

const stats = await evalPage(`(() => {
  const pv = document.getElementById("preview");
  const sections = pv.querySelectorAll("section.md-math");
  let bracket = 0, rendered = 0;
  sections.forEach((s) => {
    if (s.getAttribute("data-md-math-syntax") === "bracket") bracket += 1;
    if (s.querySelector(".math-render .katex")) rendered += 1;
  });
  const rawTex = (pv.textContent.match(/\\\\begin\\{(pmatrix|vmatrix|cases)\\}/g) || []).length;
  return { blocks: sections.length, bracket, rendered, rawTexLeft: rawTex };
})()`);
console.log("STATS:", JSON.stringify(stats));

// scroll the first bracket block into view and screenshot
await evalPage(`(() => {
  const s = document.querySelector("section.md-math[data-md-math-syntax='bracket']");
  if (s) s.scrollIntoView({ block: "center" });
  return s ? s.getBoundingClientRect().top : -1;
})()`);
await new Promise((r) => setTimeout(r, 700));
const shot = await send("Page.captureScreenshot", { format: "png" });
writeFileSync(outDir + "/lecture-bracket-render.png", Buffer.from(shot.result.data, "base64"));
proc.kill();
server.kill();
console.log("done");
