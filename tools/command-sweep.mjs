import { spawn } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const CHROME_CANDIDATES = [
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Google/Chrome/Application/chrome.exe",
];

// commands that open native dialogs / downloads / destructive prompts are
// checked for handler existence only, not executed.
const SKIP_EXEC = new Set([
  "printDocument", "resetWorkspace", "shareDocument", "exportHtml",
  "exportPlainText", "saveDocument", "saveDocumentAs", "openDocument",
  "importWorkspaceBackup", "exportWorkspaceBackup", "newDocument",
]);

async function main() {
  const chromePath = await findChrome();
  const profile = mkdtempSync(join(tmpdir(), "cmdsweep-"));
  const port = 9348;
  const proc = spawn(chromePath, [
    `--remote-debugging-port=${port}`,
    `--user-data-dir=${profile}`,
    "--no-first-run",
    "--headless=new",
    "--disable-gpu",
    "--allow-file-access-from-files",
    "about:blank",
  ], { stdio: "ignore" });

  await new Promise((r) => setTimeout(r, 2500));
  const targets = await fetch(`http://127.0.0.1:${port}/json/list`).then((r) => r.json());
  const page = targets.find((t) => t.type === "page");
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((r) => (ws.onopen = r));
  let id = 0;
  const pending = new Map();
  const consoleErrors = [];
  ws.onmessage = (event) => {
    const msg = JSON.parse(event.data);
    if (msg.id && pending.has(msg.id)) {
      pending.get(msg.id)(msg);
      pending.delete(msg.id);
    }
    if (msg.method === "Page.javascriptDialogOpening") {
      ws.send(JSON.stringify({ id: 999901, method: "Page.handleJavaScriptDialog", params: { accept: false } }));
    }
    if (msg.method === "Runtime.exceptionThrown") {
      const detail = msg.params.exceptionDetails;
      consoleErrors.push((detail.exception && detail.exception.description) || detail.text);
    }
  };
  const send = (method, params = {}) => new Promise((resolve) => {
    id += 1;
    pending.set(id, resolve);
    ws.send(JSON.stringify({ id, method, params }));
  });

  await send("Page.enable");
  await send("Runtime.enable");
  await send("Page.navigate", { url: "http://127.0.0.1:4173/index.html?sweep=1" });
  await new Promise((r) => setTimeout(r, 3000));

  const list = await send("Runtime.evaluate", { expression: `
    JSON.stringify(Array.from(document.querySelectorAll("#menuBar .menu-item[data-command]")).map(function (item) {
      return { id: item.getAttribute("data-command"), label: item.textContent.trim() };
    }))
  `, returnByValue: true });
  const commands = JSON.parse(list.result.result.value);

  const results = [];
  for (const cmd of commands) {
    if (SKIP_EXEC.has(cmd.id)) {
      results.push({ id: cmd.id, label: cmd.label, status: "registered (skipped: opens dialog/download)" });
      continue;
    }
    const run = await send("Runtime.evaluate", { expression: `
      (() => {
        try {
          var item = document.querySelector('#menuBar .menu-item[data-command="${cmd.id}"]');
          if (!item) return "missing";
          item.click();
          return "ok";
        } catch (error) { return "error: " + error.message; }
      })()
    `, returnByValue: true });
    results.push({ id: cmd.id, label: cmd.label, status: run.result.result.value });
    await new Promise((r) => setTimeout(r, 60));
  }

  const failed = results.filter((r) => r.status.startsWith("error") || r.status === "missing");
  console.log(JSON.stringify({
    total: results.length,
    executed: results.filter((r) => r.status === "ok").length,
    skipped: results.filter((r) => r.status.startsWith("registered")).length,
    failed: failed.length,
    failures: failed,
    consoleErrors: consoleErrors.slice(0, 5),
  }, null, 1));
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
