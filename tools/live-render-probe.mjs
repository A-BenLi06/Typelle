// Probe: live render v2 — inline element flips to raw source under the caret.
import { spawn } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const outDir = "C:/Users/ben_l/Documents/Coding/obsidian-uwp/docs/captures";
const server = spawn("python", ["-m", "http.server", "4207", "--bind", "127.0.0.1", "--directory", "C:/Users/ben_l/Documents/Coding/obsidian-uwp"], { stdio: "ignore" });
await new Promise((r) => setTimeout(r, 2000));
const proc = spawn("C:/Program Files/Google/Chrome/Application/chrome.exe", ["--remote-debugging-port=9387", `--user-data-dir=${mkdtempSync(join(tmpdir(), "lr2-"))}`, "--no-first-run", "--headless=new", "--disable-gpu", "--window-size=1600,1000", "about:blank"], { stdio: "ignore" });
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

// setup: write mode + doc with bold paragraph and a heading
await evalPage(`(() => {
  const pill = Array.from(document.querySelectorAll("button[data-mode]")).find((b) => b.getAttribute("data-mode") === "write");
  pill.click();
  const input = document.getElementById("markdownInput");
  input.value = "# Head One\\n\\nPara with **bold** inside.\\n";
  input.dispatchEvent(new Event("input", { bubbles: true }));
  return "ready";
})()`);
await new Promise((r) => setTimeout(r, 700));

// caret INTO the strong element (collapsed)
const enter = await evalPage(`(() => {
  const preview = document.getElementById("preview");
  const para = Array.from(preview.querySelectorAll("[data-md-line]")).find((n) => n.textContent.indexOf("bold") !== -1);
  const strong = para.querySelector("strong");
  if (!strong) return { err: "no-strong" };
  const sel = window.getSelection();
  const range = document.createRange();
  range.selectNodeContents(strong);
  range.collapse(true);
  sel.removeAllRanges();
  sel.addRange(range);
  document.dispatchEvent(new Event("selectionchange"));
  const raw = para.querySelector(".md-raw-inline");
  return {
    rawText: raw ? raw.textContent : "NONE",
    restRendered: para.textContent.indexOf("Para with") === 0,
    markersGone: !para.querySelector("strong"),
  };
})()`);
console.log("ENTER:", JSON.stringify(enter));

// caret LEAVES into plain text after the element
const leave = await evalPage(`(() => {
  const preview = document.getElementById("preview");
  const paraBefore = Array.from(preview.querySelectorAll("[data-md-line]")).find((n) => n.textContent.indexOf("bold") !== -1);
  if (!paraBefore) return { err: "no-para" };
  const sel = window.getSelection();
  const range = document.createRange();
  range.selectNodeContents(paraBefore);
  range.collapse(false);
  sel.removeAllRanges();
  sel.addRange(range);
  document.dispatchEvent(new Event("selectionchange"));
  const para = Array.from(preview.querySelectorAll("[data-md-line]")).find((n) => n.textContent.indexOf("bold") !== -1);
  return {
    strongBack: !!para.querySelector("strong"),
    strongText: para.querySelector("strong") ? para.querySelector("strong").textContent : null,
    rawLeft: !para.querySelector(".md-raw-inline"),
  };
})()`);
console.log("LEAVE:", JSON.stringify(leave));

// heading must never flip
const heading = await evalPage(`(() => {
  const preview = document.getElementById("preview");
  const head = preview.querySelector("[data-md-block-type='heading']");
  if (!head) return { err: "no-heading" };
  const sel = window.getSelection();
  const range = document.createRange();
  range.selectNodeContents(head);
  range.collapse(true);
  sel.removeAllRanges();
  sel.addRange(range);
  document.dispatchEvent(new Event("selectionchange"));
  return { headingRaw: !!head.querySelector(".md-raw-inline") };
})()`);
console.log("HEADING:", JSON.stringify(heading));

// Typora-style link raw: hidden square brackets, label(href) visible,
// serializer still round-trips the full [label](href)
const linkSetup = await evalPage(`(() => {
  const input = document.getElementById("markdownInput");
  input.value = "# Head One\\n\\nGo to [sitelink](https://ex.io) now.\\n\\nValue: $E = mc^2$ end.\\n";
  input.dispatchEvent(new Event("input", { bubbles: true }));
  return "ready";
})()`);
await new Promise((r) => setTimeout(r, 900));

const linkEnter = await evalPage(`(() => {
  const preview = document.getElementById("preview");
  const para = Array.from(preview.querySelectorAll("[data-md-line]")).find((n) => n.textContent.indexOf("sitelink") !== -1);
  const a = para ? para.querySelector("a") : null;
  if (!a) return { err: "no-link" };
  const sel = window.getSelection();
  const range = document.createRange();
  range.selectNodeContents(a);
  range.collapse(true);
  sel.removeAllRanges();
  sel.addRange(range);
  document.dispatchEvent(new Event("selectionchange"));
  const raw = para.querySelector(".md-raw-inline");
  return {
    rawText: raw ? raw.textContent : "NONE",
    bracketsHidden: raw ? raw.querySelectorAll(".md-raw-hidden").length === 2 : false,
    visibleNoBrackets: raw ? !raw.innerText.includes("[") : false,
  };
})()`);
console.log("LINK-ENTER:", JSON.stringify(linkEnter));

const linkLeave = await evalPage(`(() => {
  const preview = document.getElementById("preview");
  const paraBefore = Array.from(preview.querySelectorAll("[data-md-line]")).find((n) => n.textContent.indexOf("sitelink") !== -1);
  if (!paraBefore) return { err: "no-para" };
  const sel = window.getSelection();
  const range = document.createRange();
  range.selectNodeContents(paraBefore);
  range.collapse(false);
  sel.removeAllRanges();
  sel.addRange(range);
  document.dispatchEvent(new Event("selectionchange"));
  const para = Array.from(preview.querySelectorAll("[data-md-line]")).find((n) => n.textContent.indexOf("sitelink") !== -1);
  const a = para ? para.querySelector("a") : null;
  return {
    linkBack: !!a && a.getAttribute("href") === "https://ex.io",
    rawLeft: !para.querySelector(".md-raw-inline"),
    serialized: document.getElementById("markdownInput").value.indexOf("[sitelink](https://ex.io)") !== -1,
  };
})()`);
console.log("LINK-LEAVE:", JSON.stringify(linkLeave));

// inline math raw + rendered tooltip; tooltip must not leak into serialization
const mathEnter = await evalPage(`(() => {
  const preview = document.getElementById("preview");
  const para = Array.from(preview.querySelectorAll("[data-md-line]")).find((n) => n.textContent.indexOf("E = mc^2") !== -1 || n.querySelector("code.inline-math"));
  const math = para ? para.querySelector("code.inline-math") : null;
  if (!math) return { err: "no-math" };
  const sel = window.getSelection();
  const range = document.createRange();
  range.selectNodeContents(math);
  range.collapse(true);
  sel.removeAllRanges();
  sel.addRange(range);
  document.dispatchEvent(new Event("selectionchange"));
  const raw = para.querySelector(".md-raw-inline");
  return {
    rawText: raw ? raw.textContent : "NONE",
    hasTooltip: raw ? !!raw.querySelector(".md-math-tooltip") : false,
    tooltipRendered: raw ? !!raw.querySelector(".md-math-tooltip .katex") : false,
  };
})()`);
console.log("MATH-ENTER:", JSON.stringify(mathEnter));

const mathLeave = await evalPage(`(() => {
  const preview = document.getElementById("preview");
  const paraBefore = Array.from(preview.querySelectorAll("[data-md-line]")).find((n) => n.querySelector && n.querySelector(".md-raw-inline, code.inline-math"));
  if (!paraBefore) return { err: "no-para" };
  const sel = window.getSelection();
  const range = document.createRange();
  range.selectNodeContents(paraBefore);
  range.collapse(false);
  sel.removeAllRanges();
  sel.addRange(range);
  document.dispatchEvent(new Event("selectionchange"));
  const para = Array.from(preview.querySelectorAll("[data-md-line]")).find((n) => n.textContent.indexOf("E = mc^2") !== -1 || n.querySelector("code.inline-math"));
  if (!para) return { err: "no-para-after" };
  return {
    mathBack: !!para.querySelector("code.inline-math"),
    rawLeft: !para.querySelector(".md-raw-inline"),
    serialized: document.getElementById("markdownInput").value.indexOf("$E = mc^2$") !== -1,
  };
})()`);
console.log("MATH-LEAVE:", JSON.stringify(mathLeave));

const shot = await send("Page.captureScreenshot", { format: "png" });
writeFileSync(outDir + "/live-render.png", Buffer.from(shot.result.data, "base64"));
proc.kill();
server.kill();
console.log("done");
