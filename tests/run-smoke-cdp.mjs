import childProcess from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";

const workspaceRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const chromePath = process.env.CHROME_PATH || "C:/Program Files/Google/Chrome/Application/chrome.exe";
const requestedTargetUrl = process.env.SMOKE_URL || "";
const smokePath = process.env.SMOKE_PATH || "/tests/smoke.html";
const smokeServerPort = Number(process.env.SMOKE_SERVER_PORT || 0);
const port = Number(process.env.CDP_PORT || 12000 + Math.floor(Math.random() * 1000));
const profile = path.join(workspaceRoot, `.codex-cdp-${Date.now()}`);
const timeoutMs = Number(process.env.SMOKE_TIMEOUT_MS || 70000);

let targetUrl = requestedTargetUrl;
let staticServer;
let browser;
let socket;

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function timeout(promise, ms, label) {
  return Promise.race([
    promise,
    new Promise((_, reject) => setTimeout(() => reject(new Error(`${label} timed out after ${ms}ms`)), ms)),
  ]);
}

function getJson(url) {
  return new Promise((resolve, reject) => {
    http.get(url, (response) => {
      let data = "";
      response.setEncoding("utf8");
      response.on("data", (chunk) => {
        data += chunk;
      });
      response.on("end", () => {
        try {
          resolve(JSON.parse(data));
        } catch (error) {
          reject(error);
        }
      });
    }).on("error", reject);
  });
}

function getMimeType(filePath) {
  const extension = path.extname(filePath).toLowerCase();
  if (extension === ".html") return "text/html; charset=utf-8";
  if (extension === ".js" || extension === ".mjs") return "text/javascript; charset=utf-8";
  if (extension === ".css") return "text/css; charset=utf-8";
  if (extension === ".json") return "application/json; charset=utf-8";
  if (extension === ".png") return "image/png";
  if (extension === ".svg") return "image/svg+xml";
  return "application/octet-stream";
}

function sendText(response, statusCode, text) {
  response.writeHead(statusCode, {
    "Content-Type": "text/plain; charset=utf-8",
    "Cache-Control": "no-store",
  });
  response.end(text);
}

function startStaticServer(root, requestedPort) {
  return new Promise((resolve, reject) => {
    const server = http.createServer((request, response) => {
      let pathname;
      try {
        pathname = decodeURIComponent(new URL(request.url || "/", "http://127.0.0.1").pathname);
      } catch (_) {
        sendText(response, 400, "Bad request");
        return;
      }

      if (pathname.endsWith("/")) pathname += "index.html";

      const filePath = path.resolve(root, "." + pathname);
      const relativePath = path.relative(root, filePath);
      if (relativePath.startsWith("..") || path.isAbsolute(relativePath)) {
        sendText(response, 403, "Forbidden");
        return;
      }

      fs.stat(filePath, (statError, stats) => {
        if (statError || !stats.isFile()) {
          sendText(response, 404, "Not found");
          return;
        }

        response.writeHead(200, {
          "Content-Type": getMimeType(filePath),
          "Cache-Control": "no-store",
        });
        const stream = fs.createReadStream(filePath);
        stream.on("error", () => {
          if (!response.headersSent) {
            sendText(response, 500, "Read failed");
          } else {
            response.destroy();
          }
        });
        stream.pipe(response);
      });
    });

    server.on("error", reject);
    server.listen(requestedPort, "127.0.0.1", () => {
      server.off("error", reject);
      resolve(server);
    });
  });
}

async function waitForTab() {
  const deadline = Date.now() + 15000;
  while (Date.now() < deadline) {
    try {
      const tabs = await getJson(`http://127.0.0.1:${port}/json`);
      const tab = tabs.find((item) => item.type === "page") || tabs[0];
      if (tab && tab.webSocketDebuggerUrl) return tab;
    } catch (_) {
      // Chrome is still starting.
    }
    await sleep(200);
  }
  throw new Error("Chrome DevTools tab was not available");
}

async function main() {
  if (!targetUrl) {
    staticServer = await startStaticServer(workspaceRoot, smokeServerPort);
    const address = staticServer.address();
    targetUrl = `http://127.0.0.1:${address.port}${smokePath.startsWith("/") ? smokePath : `/${smokePath}`}`;
    console.log(`Serving smoke target at ${targetUrl}`);
  }

  const url = `${targetUrl}${targetUrl.includes("?") ? "&" : "?"}cdp=${Date.now()}`;
  browser = childProcess.spawn(chromePath, [
    `--remote-debugging-port=${port}`,
    `--user-data-dir=${profile}`,
    "--headless=new",
    "--disable-gpu",
    "--no-first-run",
    "--no-default-browser-check",
    "--disable-background-networking",
    "about:blank",
  ], { stdio: "ignore" });

  const tab = await waitForTab();
  socket = new WebSocket(tab.webSocketDebuggerUrl);
  let nextId = 0;
  const pending = new Map();
  const events = new Map();
  const logs = [];

  socket.onmessage = (event) => {
    const message = JSON.parse(event.data);
    if (message.id && pending.has(message.id)) {
      const entry = pending.get(message.id);
      pending.delete(message.id);
      if (message.error) {
        entry.reject(new Error(message.error.message));
      } else {
        entry.resolve(message.result);
      }
      return;
    }
    if (message.method === "Runtime.exceptionThrown") {
      const details = message.params && message.params.exceptionDetails;
      logs.push({
        type: "exception",
        text: details && details.text,
        description: details && details.exception && details.exception.description,
      });
    }
    if (message.method === "Runtime.consoleAPICalled") {
      logs.push({
        type: "console",
        level: message.params.type,
        text: (message.params.args || []).map((arg) => arg.value || arg.description || "").join(" "),
      });
    }
    (events.get(message.method) || []).forEach((listener) => listener(message.params));
  };

  await timeout(new Promise((resolve, reject) => {
    socket.onopen = resolve;
    socket.onerror = reject;
  }), 10000, "CDP socket open");

  function send(method, params = {}) {
    const call = { id: ++nextId, method, params };
    const promise = new Promise((resolve, reject) => {
      pending.set(call.id, { resolve, reject });
    });
    socket.send(JSON.stringify(call));
    return promise;
  }

  function once(method) {
    return new Promise((resolve) => {
      const listeners = events.get(method) || [];
      listeners.push(resolve);
      events.set(method, listeners);
    });
  }

  async function evaluate(expression) {
    const result = await send("Runtime.evaluate", {
      expression,
      awaitPromise: false,
      returnByValue: true,
    });
    if (result.exceptionDetails) {
      throw new Error(result.exceptionDetails.text || "Runtime evaluation failed");
    }
    return result.result && result.result.value;
  }

  await send("Page.enable");
  await send("Runtime.enable");

  const loaded = once("Page.loadEventFired");
  await send("Page.navigate", { url });
  await timeout(loaded, 20000, "smoke page load");

  const started = Date.now();
  let lastText = "";
  while (Date.now() - started < timeoutMs) {
    const value = await evaluate(`(() => {
      const result = document.getElementById("result");
      return result ? { className: result.className, text: result.textContent } : { className: "", text: "missing-result" };
    })()`);
    if (value.text !== lastText) {
      console.log(value.text.split("\\n")[0] + (value.text.includes("\\n") ? `: ${value.text.split("\\n")[1]}` : ""));
      lastText = value.text;
    }
    if (value.text && !value.text.startsWith("Running")) {
      console.log(JSON.stringify({ result: value, logs }, null, 2));
      if (value.className !== "pass") process.exitCode = 1;
      return;
    }
    await sleep(250);
  }

  console.log(JSON.stringify({ result: { className: "", text: lastText || "timeout" }, logs }, null, 2));
  process.exitCode = 1;
}

main().catch((error) => {
  console.error(error && error.stack ? error.stack : error);
  process.exitCode = 1;
}).finally(() => {
  if (socket) socket.close();
  if (browser) browser.kill();
  if (staticServer) staticServer.close();
  try {
    fs.rmSync(profile, { recursive: true, force: true });
  } catch (_) {
    // Best-effort cleanup for the temporary Chrome profile.
  }
});
