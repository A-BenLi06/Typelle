import { spawn } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const CHROME_CANDIDATES = [
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Google/Chrome/Application/chrome.exe",
];

async function main() {
  const chromePath = await findChrome();
  const profile = mkdtempSync(join(tmpdir(), "mathprobe-"));
  const port = 9346;
  const proc = spawn(chromePath, [
    `--remote-debugging-port=${port}`,
    `--user-data-dir=${profile}`,
    "--no-first-run",
    "--headless=new",
    "--disable-gpu",
    "about:blank",
  ], { stdio: "ignore" });

  await new Promise((r) => setTimeout(r, 2500));
  const targets = await fetch(`http://127.0.0.1:${port}/json/list`).then((r) => r.json());
  const page = targets.find((t) => t.type === "page");
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((r) => (ws.onopen = r));
  let id = 0;
  const pending = new Map();
  ws.onmessage = (event) => {
    const msg = JSON.parse(event.data);
    if (msg.id && pending.has(msg.id)) {
      pending.get(msg.id)(msg);
      pending.delete(msg.id);
    }
  };
  const send = (method, params = {}) => new Promise((resolve) => {
    id += 1;
    pending.set(id, resolve);
    ws.send(JSON.stringify({ id, method, params }));
  });

  await send("Page.enable");
  await send("Page.navigate", { url: "http://127.0.0.1:4173/index.html?mathprobe=1" });
  await new Promise((r) => setTimeout(r, 6000));

  const result = await send("Runtime.evaluate", { expression: `
    (() => {
      const section = document.querySelector(".md-math");
      const render = section ? section.querySelector(".math-render .katex") : null;
      const inline = document.querySelector(".inline-math.inline-math-rendered .katex");
      return JSON.stringify({
        katexLoaded: Boolean(window.katex),
        mathSections: document.querySelectorAll(".md-math").length,
        renderedBlocks: document.querySelectorAll(".md-math .math-render .katex").length,
        renderVisible: render ? render.offsetWidth > 0 : false,
        renderedInline: Boolean(inline),
        sourcePreHidden: section ? getComputedStyle(section.querySelector("pre")).display === "none" : false,
        katexStyled: (() => {
          const k = document.querySelector(".md-math .katex");
          return k ? getComputedStyle(k).fontFamily.indexOf("KaTeX") !== -1 : false;
        })(),
        diagramSections: document.querySelectorAll(".md-diagram").length,
        diagramSvgs: document.querySelectorAll(".md-diagram .diagram-render svg").length,
        diagramSourceHidden: (() => {
          const d = document.querySelector(".md-diagram.diagram-rendered pre");
          return d ? getComputedStyle(d).display === "none" : "not-rendered";
        })(),
        mermaidGlobal: typeof window.mermaid,
        renderTargetText: (() => {
          const t = document.querySelector(".md-diagram .diagram-render");
          return t ? t.innerHTML.slice(0, 120) : "no-target";
        })(),
        mermaidError: (() => {
          const d = document.querySelector(".md-diagram");
          return d ? (d.getAttribute("data-mermaid-error") || "none") : "no-diagram";
        })(),
        exportHasKatexCss: window.__MarkdownStudioTest.buildHtmlExport ? window.__MarkdownStudioTest.buildHtmlExport().includes("katex-display") : "n/a",
      });
    })()
  `, returnByValue: true });
  console.log(result.result?.result?.value);
  proc.kill();
  process.exit(0);
}

async function findChrome() {
  const { existsSync } = await import("node:fs");
  for (const candidate of CHROME_CANDIDATES) {
    if (existsSync(candidate)) return candidate;
  }
  throw new Error("Chrome not found");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
