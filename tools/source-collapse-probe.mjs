// Probe: source mode collapse reproduction.
import { spawn } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const server = spawn("python", ["-m", "http.server", "4201", "--bind", "127.0.0.1", "--directory", "C:/Users/ben_l/Documents/Coding/obsidian-uwp"], { stdio: "ignore" });
await new Promise((r) => setTimeout(r, 2000));
const proc = spawn("C:/Program Files/Google/Chrome/Application/chrome.exe", ["--remote-debugging-port=9381", `--user-data-dir=${mkdtempSync(join(tmpdir(), "srcprobe-"))}`, "--no-first-run", "--headless=new", "--disable-gpu", "--window-size=1600,1000", "about:blank"], { stdio: "ignore" });
await new Promise((r) => setTimeout(r, 2500));
const targets = await fetch("http://127.0.0.1:9381/json/list").then((r) => r.json());
const ws = new WebSocket(targets.find((t) => t.type === "page").webSocketDebuggerUrl);
await new Promise((r) => (ws.onopen = r));
let id = 0; const pending = new Map();
ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } };
const send = (method, params = {}) => new Promise((resolve) => { id += 1; pending.set(id, resolve); ws.send(JSON.stringify({ id, method, params })); });
await send("Page.enable");
await send("Page.navigate", { url: "http://127.0.0.1:4201/index.html" });
await new Promise((r) => setTimeout(r, 2500));

const measure = () => send("Runtime.evaluate", { expression: `(() => {
  const shell = document.querySelector(".app-shell");
  const input = document.getElementById("markdownInput");
  const stage = document.querySelector(".editor-stage");
  const pane = document.querySelector(".source-pane");
  const r = (el) => { const b = el.getBoundingClientRect(); return b ? Math.round(b.width) + "x" + Math.round(b.height) : "none"; };
  return {
    inner: window.innerWidth + "x" + window.innerHeight,
    shell: r(shell),
    stage: r(stage),
    pane: r(pane),
    input: r(input),
    shellStyleW: shell.style.width || "(unset)",
    shellStyleH: shell.style.height || "(unset)",
    mode: document.querySelector(".app-shell").getAttribute("data-mode"),
  };
})()`, returnByValue: true });

const before = await measure();
console.log("WRITE-MODE:", JSON.stringify(before.result.result.value));

// switch to source mode via the pill
await send("Runtime.evaluate", { expression: `(() => {
  const pill = Array.from(document.querySelectorAll("button[data-mode]")).find((b) => b.getAttribute("data-mode") === "source");
  pill.click();
  return "switched";
})()`, returnByValue: true });
await new Promise((r) => setTimeout(r, 600));
const after = await measure();
console.log("SOURCE-MODE:", JSON.stringify(after.result.result.value));

// toggle back and forth once more (the "again" repro: switch back to write, then source)
await send("Runtime.evaluate", { expression: `(() => {
  const pill = Array.from(document.querySelectorAll("button[data-mode]")).find((b) => b.getAttribute("data-mode") === "write");
  pill.click();
  return "back";
})()`, returnByValue: true });
await new Promise((r) => setTimeout(r, 400));
await send("Runtime.evaluate", { expression: `(() => {
  const pill = Array.from(document.querySelectorAll("button[data-mode]")).find((b) => b.getAttribute("data-mode") === "source");
  pill.click();
  return "switched2";
})()`, returnByValue: true });
await new Promise((r) => setTimeout(r, 600));
const after2 = await measure();
console.log("SOURCE-MODE-2:", JSON.stringify(after2.result.result.value));

proc.kill();
server.kill();
