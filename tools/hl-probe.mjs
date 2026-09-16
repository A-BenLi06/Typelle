// Probe: C++ fence highlighting.
import { spawn } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const server = spawn("python", ["-m", "http.server", "4205", "--bind", "127.0.0.1", "--directory", "C:/Users/ben_l/Documents/Coding/obsidian-uwp"], { stdio: "ignore" });
await new Promise((r) => setTimeout(r, 2000));
const proc = spawn("C:/Program Files/Google/Chrome/Application/chrome.exe", ["--remote-debugging-port=9385", `--user-data-dir=${mkdtempSync(join(tmpdir(), "hlprobe-"))}`, "--no-first-run", "--headless=new", "--disable-gpu", "--window-size=1600,1000", "about:blank"], { stdio: "ignore" });
await new Promise((r) => setTimeout(r, 2500));
const targets = await fetch("http://127.0.0.1:9385/json/list").then((r) => r.json());
const ws = new WebSocket(targets.find((t) => t.type === "page").webSocketDebuggerUrl);
await new Promise((r) => (ws.onopen = r));
let id = 0; const pending = new Map();
ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } };
const send = (method, params = {}) => new Promise((resolve) => { id += 1; pending.set(id, resolve); ws.send(JSON.stringify({ id, method, params })); });
await send("Page.enable");
await send("Page.addScriptToEvaluateOnNewDocument", { source: "window.__loadErrs = []; window.addEventListener('error', function (e) { window.__loadErrs.push(String(e.message) + ' @ ' + String(e.filename || '').split('/').pop() + ':' + e.lineno + ':' + e.colno); });" });
await send("Page.navigate", { url: "http://127.0.0.1:4205/index.html" });
await new Promise((r) => setTimeout(r, 2500));
const le = await send("Runtime.evaluate", { expression: "JSON.stringify(window.__loadErrs || [])", returnByValue: true });
console.log("LOAD-ERRORS:", le.result.result.value);
await new Promise((r) => setTimeout(r, 2500));

await send("Runtime.evaluate", { expression: `(() => {
  window.__errors = [];
  window.addEventListener("error", (e) => window.__errors.push(String(e.message)));
  const pill = Array.from(document.querySelectorAll("button[data-mode]")).find((b) => b.getAttribute("data-mode") === "write");
  pill.click();
  const input = document.getElementById("markdownInput");
  input.value = "\\n\\\`\\\`\\\`C++\\nint main() {\\n  // greet\\n  return 0;\\n}\\n\\\`\\\`\\\`\\n";
  input.dispatchEvent(new Event("input", { bubbles: true }));
  return "set";
})()`, returnByValue: true });
await new Promise((r) => setTimeout(r, 1500));

const direct = await send("Runtime.evaluate", { expression: `(() => {
  try {
    const r = window.hljs.highlight("int main() { // x", { language: "cpp", ignoreIllegals: true });
    return { ok: typeof r.value === "string", sample: String(r.value || r).slice(0, 120) };
  } catch (e) { return { threw: e.message }; }
})()`, returnByValue: true });
console.log("DIRECT:", JSON.stringify(direct.result.result.value));
const out = await send("Runtime.evaluate", { expression: `(() => {
  const preview = document.getElementById("preview");
  const pre = preview.querySelector("pre[data-lang]");
  return {
    scriptSrc: (document.querySelector('script[src*="app.js"]') || {}).src || "none",
    freshCheck: "pending",
    errors: window.__errors,
    lang: pre ? pre.getAttribute("data-lang") : null,
    hlState: pre ? pre.getAttribute("data-hl-state") : null,
    html: pre ? pre.querySelector("code").innerHTML.slice(0, 400) : null,
    comment: pre ? (pre.querySelector(".hljs-comment") || {}).textContent || null : null,
    hljsLoaded: typeof window.hljs !== "undefined",
  };
})()`, returnByValue: true });
console.log(JSON.stringify(out.result.result.value, null, 1));
proc.kill();
server.kill();
