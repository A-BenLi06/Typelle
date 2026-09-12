import { spawn } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { readFileSync } from "node:fs";

const markdown = readFileSync("C:/Users/ben_l/Documents/Coding/obsidian-uwp/docs/captures/latex-test.md", "utf8");

const proc = spawn("C:/Program Files/Google/Chrome/Application/chrome.exe", ["--remote-debugging-port=9361", `--user-data-dir=${mkdtempSync(join(tmpdir(), "latexdbg-"))}`, "--no-first-run", "--headless=new", "--disable-gpu", "about:blank"], { stdio: "ignore" });
await new Promise((r) => setTimeout(r, 2500));
const targets = await fetch("http://127.0.0.1:9361/json/list").then((r) => r.json());
const ws = new WebSocket(targets.find((t) => t.type === "page").webSocketDebuggerUrl);
await new Promise((r) => (ws.onopen = r));
let id = 0; const pending = new Map();
ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } };
const send = (method, params = {}) => new Promise((resolve) => { id += 1; pending.set(id, resolve); ws.send(JSON.stringify({ id, method, params })); });
await send("Page.enable");
await send("Page.navigate", { url: "http://127.0.0.1:4173/index.html?latex=1" });
await new Promise((r) => setTimeout(r, 3000));

const escaped = JSON.stringify(markdown);
const res = await send("Runtime.evaluate", { expression: `
  (() => {
    const textarea = document.getElementById("markdownInput");
    textarea.value = ${escaped};
    textarea.dispatchEvent(new Event("input", { bubbles: true }));
    const preview = document.getElementById("preview");
    const katex = preview.querySelectorAll(".katex").length;
    const mathSections = preview.querySelectorAll(".md-math").length;
    const hiddenPres = Array.from(preview.querySelectorAll(".md-math pre")).filter((p) => getComputedStyle(p).display === "none").length;
    const inlineRendered = preview.querySelectorAll(".inline-math-rendered").length;
    const inlineRaw = preview.querySelectorAll(".inline-math").length;
    const firstInline = preview.querySelector(".inline-math");
    return JSON.stringify({
      katexBlocks: katex,
      mathSections: mathSections,
      hiddenPres: hiddenPres,
      inlineRendered: inlineRendered,
      inlineTotal: inlineRaw,
      firstInlineText: firstInline ? firstInline.textContent.slice(0, 40) : "none",
      firstInlineHasKatex: firstInline ? Boolean(firstInline.querySelector(".katex")) : false,
      katexCssApplied: (() => {
        const k = preview.querySelector(".katex");
        return k ? getComputedStyle(k).fontFamily.indexOf("KaTeX") !== -1 : false;
      })()
    });
  })()
`, returnByValue: true });
console.log(res.result.result.value);
proc.kill();
process.exit(0);
