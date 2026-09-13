import { spawn } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { readFileSync } from "node:fs";

const markdown = readFileSync("C:/Users/ben_l/Documents/Coding/obsidian-uwp/docs/captures/latex-test.md", "utf8");
const server = spawn("python", ["-m", "http.server", "4176", "--bind", "127.0.0.1", "--directory", "C:/Users/ben_l/Documents/Coding/obsidian-uwp"], { stdio: "ignore" });
await new Promise((r) => setTimeout(r, 2000));
const outDir = "C:/Users/ben_l/Documents/Coding/obsidian-uwp/docs/captures";
mkdirSync(outDir, { recursive: true });

const proc = spawn("C:/Program Files/Google/Chrome/Application/chrome.exe", ["--remote-debugging-port=9367", `--user-data-dir=${mkdtempSync(join(tmpdir(), "mathview-"))}`, "--no-first-run", "--headless=new", "--disable-gpu", "--window-size=1400,900", "about:blank"], { stdio: "ignore" });
await new Promise((r) => setTimeout(r, 2500));
const targets = await fetch("http://127.0.0.1:9367/json/list").then((r) => r.json());
const ws = new WebSocket(targets.find((t) => t.type === "page").webSocketDebuggerUrl);
await new Promise((r) => (ws.onopen = r));
let id = 0; const pending = new Map();
ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } };
const send = (method, params = {}) => new Promise((resolve) => { id += 1; pending.set(id, resolve); ws.send(JSON.stringify({ id, method, params })); });
await send("Page.enable");
await send("Emulation.setDeviceMetricsOverride", { width: 1400, height: 900, deviceScaleFactor: 1, mobile: false });
await send("Page.navigate", { url: "http://127.0.0.1:4176/index.html" });
await new Promise((r) => setTimeout(r, 3000));

const escaped = JSON.stringify(markdown);
await send("Runtime.evaluate", { expression: `
  (() => {
    const textarea = document.getElementById("markdownInput");
    textarea.value = ${escaped};
    textarea.dispatchEvent(new Event("input", { bubbles: true }));
    const sec = document.querySelector(".md-math.math-rendered");
    if (!sec) return "no-math-section";
    sec.scrollIntoView({ block: "center" });
    return "scrolled";
  })()
`, returnByValue: true });
await new Promise((r) => setTimeout(r, 800));

const res = await send("Page.captureScreenshot", { format: "png" });
writeFileSync(join(outDir, "math-display-view.png"), Buffer.from(res.result.data, "base64"));

const audit = await send("Runtime.evaluate", { expression: `
  (() => {
    const sec = document.querySelector(".md-math.math-rendered");
    const pre = sec ? sec.querySelector("pre") : null;
    const kd = sec ? sec.querySelector(".katex-display") : null;
    return JSON.stringify({
      secBg: sec ? getComputedStyle(sec).backgroundColor : "-",
      secBorder: sec ? getComputedStyle(sec).borderTopWidth : "-",
      preDisplay: pre ? getComputedStyle(pre).display : "-",
      kdDisplay: kd ? getComputedStyle(kd).display : "-",
      kdAlign: kd ? getComputedStyle(kd).textAlign : "-",
      katexFont: (() => { const k = document.querySelector(".md-math .katex"); return k ? getComputedStyle(k).fontFamily.slice(0, 20) : "-"; })(),
      katexSize: (() => { const k = document.querySelector(".md-math .katex"); return k ? getComputedStyle(k).fontSize : "-"; })()
    });
  })()
`, returnByValue: true });
console.log(audit.result.result.value);
proc.kill(); server.kill();
process.exit(0);
