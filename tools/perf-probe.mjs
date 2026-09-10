import { spawn } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const CHROME_CANDIDATES = [
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Google/Chrome/Application/chrome.exe",
];

function buildBigDocument() {
  const parts = ["# Performance Test", ""];
  for (let i = 1; i <= 200; i += 1) {
    parts.push(`## Section ${i}`);
    parts.push("");
    parts.push(`This is paragraph ${i} with **bold**, _italic_, \`inline code\`, a [link](https://example.com/${i}) and ==highlighted== text.`);
    parts.push("");
    parts.push("- list item A" + i);
    parts.push("- list item B" + i);
    parts.push("");
    if (i % 25 === 0) {
      parts.push("```js");
      parts.push(`function example${i}() { return ${i}; }`);
      parts.push("```");
      parts.push("");
      parts.push("| Column 1 | Column 2 | Column 3 |");
      parts.push("| --- | --- | --- |");
      parts.push(`| a${i} | b${i} | c${i} |`);
      parts.push("");
      parts.push("$$");
      parts.push(`f(x) = x^${i % 9 + 2} + ${i}`);
      parts.push("$$");
      parts.push("");
    }
  }
  return parts.join("\n");
}

async function main() {
  const chromePath = await findChrome();
  const profile = mkdtempSync(join(tmpdir(), "perfprobe-"));
  const port = 9347;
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
  await send("Page.navigate", { url: "http://127.0.0.1:4173/index.html?perf=1" });
  await new Promise((r) => setTimeout(r, 3000));

  const doc = buildBigDocument();
  const setup = await send("Runtime.evaluate", { expression: `
    (() => {
      const textarea = document.getElementById("markdownInput");
      textarea.value = ${JSON.stringify(doc)};
      textarea.dispatchEvent(new Event("input", { bubbles: true }));
      return "ok";
    })()
  `, returnByValue: true });

  // measure a single subsequent keystroke's synchronous parse+render cost
  const measure = await send("Runtime.evaluate", { expression: `
    (() => {
      const textarea = document.getElementById("markdownInput");
      const start = performance.now();
      textarea.value += "x";
      textarea.dispatchEvent(new Event("input", { bubbles: true }));
      const sync = performance.now() - start;
      const preview = document.getElementById("preview");
      return JSON.stringify({
        inputChars: textarea.value.length,
        previewBlocks: preview.children.length,
        keystrokeMs: Math.round(sync * 100) / 100,
        katexRendered: document.querySelectorAll(".md-math .math-render .katex").length,
        words: document.getElementById("wordCount").textContent,
      });
    })()
  `, returnByValue: true });

  console.log("setup:", setup.result?.result?.value);
  console.log("perf: ", measure.result?.result?.value);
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
