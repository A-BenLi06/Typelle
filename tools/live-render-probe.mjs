// Probe: live render — caret block shows raw markdown, re-renders on leave.
import { spawn } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const outDir = "C:/Users/ben_l/Documents/Coding/obsidian-uwp/docs/captures";
const server = spawn("python", ["-m", "http.server", "4203", "--bind", "127.0.0.1", "--directory", "C:/Users/ben_l/Documents/Coding/obsidian-uwp"], { stdio: "ignore" });
await new Promise((r) => setTimeout(r, 2000));
const proc = spawn("C:/Program Files/Google/Chrome/Application/chrome.exe", ["--remote-debugging-port=9383", `--user-data-dir=${mkdtempSync(join(tmpdir(), "lrprobe-"))}`, "--no-first-run", "--headless=new", "--disable-gpu", "--window-size=1600,1000", "about:blank"], { stdio: "ignore" });
await new Promise((r) => setTimeout(r, 2500));
const targets = await fetch("http://127.0.0.1:9383/json/list").then((r) => r.json());
const ws = new WebSocket(targets.find((t) => t.type === "page").webSocketDebuggerUrl);
await new Promise((r) => (ws.onopen = r));
let id = 0; const pending = new Map();
ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } };
const send = (method, params = {}) => new Promise((resolve) => { id += 1; pending.set(id, resolve); ws.send(JSON.stringify({ id, method, params })); });
await send("Page.enable");
await send("Page.navigate", { url: "http://127.0.0.1:4203/index.html" });
await new Promise((r) => setTimeout(r, 2500));

// switch to write mode and set a doc with rich inline syntax
await send("Runtime.evaluate", { expression: `(() => {
  const pill = Array.from(document.querySelectorAll("button[data-mode]")).find((b) => b.getAttribute("data-mode") === "write");
  pill.click();
  const input = document.getElementById("markdownInput");
  input.value = "# Head One\\n\\nPara with **bold** text inside.\\n\\nPara two plain.\\n";
  input.dispatchEvent(new Event("input", { bubbles: true }));
  return "ready";
})()`, returnByValue: true });
await new Promise((r) => setTimeout(r, 700));

const state1 = await send("Runtime.evaluate", { expression: `(() => {
  const preview = document.getElementById("preview");
  const paras = preview.querySelectorAll("[data-md-line]");
  return Array.from(paras).map((n) => n.textContent.slice(0, 50));
})()`, returnByValue: true });
console.log("BEFORE:", JSON.stringify(state1.result.result.value));

// simulate caret entering the bold paragraph: select a text position inside it
await send("Runtime.evaluate", { expression: `(() => {
  const preview = document.getElementById("preview");
  const para = Array.from(preview.querySelectorAll("[data-md-line]")).find((n) => n.textContent.indexOf("bold") !== -1);
  const strong = para.querySelector("strong");
  const sel = window.getSelection();
  const range = document.createRange();
  range.selectNodeContents(strong);
  range.collapse(true);
  sel.removeAllRanges();
  sel.addRange(range);
  document.dispatchEvent(new Event("selectionchange"));
  return "caret-in-bold";
})()`, returnByValue: true });
await new Promise((r) => setTimeout(r, 400));

const state2 = await send("Runtime.evaluate", { expression: `(() => {
  const preview = document.getElementById("preview");
  const para = Array.from(preview.querySelectorAll("[data-md-line]")).find((n) => n.classList.contains("md-source-view"));
  return {
    rawBlock: para ? para.textContent : "NONE",
    isEditable: para ? para.getAttribute("contenteditable") : null,
  };
})()`, returnByValue: true });
console.log("SOURCE-ACTIVE:", JSON.stringify(state2.result.result.value));

// type an edit into the raw block
await send("Runtime.evaluate", { expression: `(() => {
  const para = document.querySelector(".md-source-view");
  para.textContent = "Para with **bold and more** text inside.";
  para.dispatchEvent(new Event("input", { bubbles: true }));
  return "edited";
})()`, returnByValue: true });
await new Promise((r) => setTimeout(r, 500));

// move caret into another block
await send("Runtime.evaluate", { expression: `(() => {
  const preview = document.getElementById("preview");
  const head = Array.from(preview.querySelectorAll("[data-md-line]")).find((n) => n.textContent.indexOf("Head One") !== -1);
  const sel = window.getSelection();
  const range = document.createRange();
  range.selectNodeContents(head);
  range.collapse(false);
  sel.removeAllRanges();
  sel.addRange(range);
  document.dispatchEvent(new Event("selectionchange"));
  return "moved";
})()`, returnByValue: true });
await new Promise((r) => setTimeout(r, 500));

const state3 = await send("Runtime.evaluate", { expression: `(() => {
  const preview = document.getElementById("preview");
  return {
    boldRendered: !!preview.querySelector("strong"),
    boldText: preview.querySelector("strong") ? preview.querySelector("strong").textContent : null,
    rawStillOpen: !!preview.querySelector(".md-source-view"),
    inputValue: document.getElementById("markdownInput").value.replace(/\\n/g, "|"),
  };
})()`, returnByValue: true });
console.log("AFTER-MOVE:", JSON.stringify(state3.result.result.value, null, 1));

const shot = await send("Page.captureScreenshot", { format: "png" });
writeFileSync(outDir + "/live-render.png", Buffer.from(shot.result.data, "base64"));
proc.kill();
server.kill();
