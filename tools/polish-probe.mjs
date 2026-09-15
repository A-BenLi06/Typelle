// Probe: capture key app surfaces for visual polish review.
import { spawn } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const outDir = "C:/Users/ben_l/Documents/Coding/obsidian-uwp/docs/captures";
const server = spawn("python", ["-m", "http.server", "4199", "--bind", "127.0.0.1", "--directory", "C:/Users/ben_l/Documents/Coding/obsidian-uwp"], { stdio: "ignore" });
await new Promise((r) => setTimeout(r, 2000));
const proc = spawn("C:/Program Files/Google/Chrome/Application/chrome.exe", ["--remote-debugging-port=9379", `--user-data-dir=${mkdtempSync(join(tmpdir(), "polishprobe-"))}`, "--no-first-run", "--headless=new", "--disable-gpu", "--window-size=1600,1000", "about:blank"], { stdio: "ignore" });
await new Promise((r) => setTimeout(r, 2500));
const targets = await fetch("http://127.0.0.1:9379/json/list").then((r) => r.json());
const ws = new WebSocket(targets.find((t) => t.type === "page").webSocketDebuggerUrl);
await new Promise((r) => (ws.onopen = r));
let id = 0; const pending = new Map();
ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } };
const send = (method, params = {}) => new Promise((resolve) => { id += 1; pending.set(id, resolve); ws.send(JSON.stringify({ id, method, params })); });
await send("Page.enable");
await send("Page.navigate", { url: "http://127.0.0.1:4199/index.html" });
await new Promise((r) => setTimeout(r, 2500));

const shot = async (name) => {
  const s = await send("Page.captureScreenshot", { format: "png" });
  writeFileSync(outDir + "/" + name, Buffer.from(s.result.data, "base64"));
  console.log("shot", name);
};

const click = async (expr) => {
  await send("Runtime.evaluate", { expression: expr, returnByValue: true });
  await new Promise((r) => setTimeout(r, 450));
};

// 1. editor with toolbar + dark theme
await click(`(() => {
  document.getElementById("settingsShowToolbar").checked = true;
  document.getElementById("settingsShowToolbar").dispatchEvent(new Event("change", { bubbles: true }));
  document.querySelector('[data-theme-preset="night"]') || document.getElementById("settingsThemeDark").click();
  return "on";
})()`);
await shot("polish-toolbar-dark.png");

// 2. shortcuts panel (custom rebind UI)
await click(`(() => {
  document.getElementById("settingsCloseBtn") && document.getElementById("settingsModal").classList.add("hidden");
  window.__MarkdownStudioTest && (document.getElementById("paletteBtn").click());
  return "x";
})()`);
await click(`(() => { document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); return "esc"; })()`);
await click(`(() => { const b = Array.from(document.querySelectorAll(".menu-item, .menubar button")).find((x) => x.textContent.indexOf("帮助") !== -1); if (b) b.click(); return b ? b.textContent : "no-menu"; })()`);
await click(`(() => { const b = Array.from(document.querySelectorAll(".menu-panel button, [data-command]")).find((x) => x.textContent.indexOf("快捷键") !== -1 || x.textContent.indexOf("Shortcuts") !== -1); if (b) b.click(); return b ? b.textContent : "no-entry"; })()`);
await shot("polish-shortcuts.png");

// 3. dialog modal
await click(`(() => { document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); return "esc"; })()`);
await click(`(() => { document.getElementById("settingsBtn") ? null : null; const b = Array.from(document.querySelectorAll("button")).find((x) => x.getAttribute("title") && x.getAttribute("title").indexOf("新建") !== -1); if (b) b.click(); return b ? "clicked-new" : "no-new"; })()`);
await shot("polish-dialog.png");

proc.kill();
server.kill();
console.log("done");
