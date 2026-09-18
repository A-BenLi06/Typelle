// Visual probe: screenshots of bold / link / math raw states (Typora parity)
// Uses real CDP mouse clicks so focus + selection persist like a real user.
import { spawn } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const outDir = "C:/Users/ben_l/Documents/Coding/obsidian-uwp/docs/captures";
const server = spawn("python", ["-m", "http.server", "4207", "--bind", "127.0.0.1", "--directory", "C:/Users/ben_l/Documents/Coding/obsidian-uwp"], { stdio: "ignore" });
await new Promise((r) => setTimeout(r, 2000));
const proc = spawn("C:/Program Files/Google/Chrome/Application/chrome.exe", ["--remote-debugging-port=9387", `--user-data-dir=${mkdtempSync(join(tmpdir(), "vis-"))}`, "--no-first-run", "--disable-gpu", "--window-position=-32000,-32000", "--window-size=1000,700", "about:blank"], { stdio: "ignore" });
await new Promise((r) => setTimeout(r, 2500));
const targets = await fetch("http://127.0.0.1:9387/json/list").then((r) => r.json());
const ws = new WebSocket(targets.find((t) => t.type === "page").webSocketDebuggerUrl);
await new Promise((r) => (ws.onopen = r));
let id = 0; const pending = new Map();
ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } };
const send = (method, params = {}) => new Promise((resolve) => { id += 1; pending.set(id, resolve); ws.send(JSON.stringify({ id, method, params })); });
await send("Page.enable");
await send("Emulation.setFocusEmulationEnabled", { enabled: true });

await send("Page.navigate", { url: "http://127.0.0.1:4207/index.html" });
await new Promise((r) => setTimeout(r, 2500));
const evalPage = async (expression) => {
  const res = await send("Runtime.evaluate", { expression, returnByValue: true });
  if (res.result.exceptionDetails) return { __exception: res.result.exceptionDetails.text };
  return res.result.result.value;
};

await evalPage(`(() => {
  const pill = Array.from(document.querySelectorAll("button[data-mode]")).find((b) => b.getAttribute("data-mode") === "write");
  pill.click();
  const input = document.getElementById("markdownInput");
  input.value = "Para with **加粗** and [链接](https://example.com) plus $E = mc^2$ end.\\n\\n$$\\nE = mc^2\\n$$\\n";
  input.dispatchEvent(new Event("input", { bubbles: true }));
  return "ready";
})()`);
await new Promise((r) => setTimeout(r, 1200));

const shoot = async (name) => {
  const shot = await send("Page.captureScreenshot", { format: "png" });
  writeFileSync(outDir + "/" + name, Buffer.from(shot.result.data, "base64"));
};

const clickEl = async (selector) => {
  const pt = await evalPage(`(() => {
    const para = Array.from(document.querySelectorAll("#preview [data-md-line]"))[0];
    const el = para.querySelector("${selector}");
    const r = el.getBoundingClientRect();
    window.__scCount = 0;
    document.addEventListener("selectionchange", () => { window.__scCount += 1; });
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  })()`);
  for (const type of ["mousePressed", "mouseReleased"]) {
    await send("Input.dispatchMouseEvent", { type, x: pt.x, y: pt.y, button: "left", clickCount: 1 });
  }
  await new Promise((r) => setTimeout(r, 800));
  const st = await evalPage(`(() => {
    const para = Array.from(document.querySelectorAll("#preview [data-md-line]"))[0];
    const raw = para ? para.querySelector(".md-raw-inline") : null;
    const sel = window.getSelection();
    const a = sel && sel.rangeCount ? sel.getRangeAt(0).startContainer : null;
    const desc = a ? (a.nodeType === 3 ? "text:" + (a.nodeValue || "").slice(0, 15) : "el:" + a.nodeName + "." + (a.className || "")) : "none";
    const el = para && para.querySelector("${selector}");
    const inTarget = el ? (a === el || (a && a.nodeType === 3 && a.parentNode === el) || (a && a.contains && a.contains(el))) : false;
    return { raw: raw ? raw.textContent : null, anchor: desc, inTarget, sc: window.__scCount, active: document.activeElement ? document.activeElement.id || document.activeElement.tagName : "none" };
  })()`);
  console.log("  state:", JSON.stringify(st));
  const retrig = await evalPage(`(() => {
    document.dispatchEvent(new Event("selectionchange"));
    const para = Array.from(document.querySelectorAll("#preview [data-md-line]"))[0];
    const raw = para ? para.querySelector(".md-raw-inline") : null;
    return { raw: raw ? raw.textContent : null };
  })()`);
  console.log("  retrig:", JSON.stringify(retrig));
};

await clickEl("strong");
await shoot("our-live-bold.png");
await clickEl("a");
await shoot("our-live-link.png");
await clickEl("code.inline-math");
await shoot("our-live-math.png");
proc.kill();
server.kill();
console.log("done");
