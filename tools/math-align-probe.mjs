// Probe: what does the pipeline produce for single-line $...$ aligned math?
import { spawn } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const server = spawn("python", ["-m", "http.server", "4189", "--bind", "127.0.0.1", "--directory", "C:/Users/ben_l/Documents/Coding/obsidian-uwp"], { stdio: "ignore" });
await new Promise((r) => setTimeout(r, 2000));

const proc = spawn("C:/Program Files/Google/Chrome/Application/chrome.exe", ["--remote-debugging-port=9369", `--user-data-dir=${mkdtempSync(join(tmpdir(), "mathprobe-"))}`, "--no-first-run", "--headless=new", "--disable-gpu", "--window-size=1400,900", "about:blank"], { stdio: "ignore" });
await new Promise((r) => setTimeout(r, 2500));
const targets = await fetch("http://127.0.0.1:9369/json/list").then((r) => r.json());
const ws = new WebSocket(targets.find((t) => t.type === "page").webSocketDebuggerUrl);
await new Promise((r) => (ws.onopen = r));
let id = 0; const pending = new Map();
ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } };
const send = (method, params = {}) => new Promise((resolve) => { id += 1; pending.set(id, resolve); ws.send(JSON.stringify({ id, method, params })); });
await send("Page.enable");
await send("Page.navigate", { url: "http://127.0.0.1:4189/index.html" });
await new Promise((r) => setTimeout(r, 2500));

const doc = [
  "$\\begin{aligned} (a+b)^2 &=(a+b)(a+b)\\\\ &=a^2+ab+ab+b^2\\\\ &=a^2+2ab+b^2 \\end{aligned}$",
  "",
  "$\\boxed{ \\int_{-\\infty}^{+\\infty} e^{-x^2}\\,dx = \\sqrt{\\pi} }$",
  "",
  "inline $E=mc^2$ and $\\sin^2x+\\cos^2x=1$ here",
].join("\n");

const expr = `(() => {
  const input = document.getElementById("markdownInput");
  const preview = document.getElementById("preview");
  input.value = ${JSON.stringify(doc)};
  input.dispatchEvent(new Event("input", { bubbles: true }));
  return "set";
})()`;
await send("Runtime.evaluate", { expression: expr, returnByValue: true });
await new Promise((r) => setTimeout(r, 900));

const probe = await send("Runtime.evaluate", { expression: `(() => {
  const preview = document.getElementById("preview");
  const codes = Array.from(preview.querySelectorAll("code.inline-math"));
  return codes.map((node) => ({
    attr: node.getAttribute("data-md-inline-math"),
    rendered: node.classList.contains("inline-math-rendered"),
    text: (node.textContent || "").slice(0, 160),
    fffd: (node.textContent || "").split(String.fromCharCode(0xFFFD)).length - 1,
    nul: (node.textContent || "").split(String.fromCharCode(0)).length - 1,
    nulAttr: (node.getAttribute("data-md-inline-math") || "").split(String.fromCharCode(0)).length - 1,
    katexNodes: node.querySelectorAll(".katex").length,
  }));
})()`, returnByValue: true });
console.log("PROBE:", JSON.stringify(probe.result.result.value, null, 1));
proc.kill();
server.kill();
