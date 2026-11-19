import childProcess from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';

export const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
export async function bounded(promise, ms, label) {
  let timer;
  try { return await Promise.race([promise, new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(`${label} timed out after ${ms}ms`)), ms);
  })]); } finally { clearTimeout(timer); }
}

export async function waitForDevToolsPort(file, options = {}) {
  const deadline = options.deadline ?? Date.now() + 15000;
  const read = options.read || (() => fs.readFileSync(file, 'utf8'));
  const wait = options.wait || sleep;
  for (;;) {
    if (options.checkFailure) options.checkFailure();
    if (Date.now() >= deadline) throw new Error('Browser did not publish a readable DevToolsActivePort');
    try {
      const firstLine = read().split('\n')[0].trim();
      if (/^[0-9]+$/.test(firstLine) && Number(firstLine) > 0 && Number(firstLine) <= 65535) return firstLine;
    } catch (error) {
      if (!['ENOENT', 'EBUSY', 'EACCES'].includes(error.code)) throw error;
    }
    await wait(50);
  }
}

export async function withBrowser(root, run) {
  const profile = fs.mkdtempSync(path.join(root, '.codex-cdp-'));
  // Validate the exact cleanup target before the test can fail.
  if (path.dirname(path.resolve(profile)) !== path.resolve(root)) throw new Error('Temporary profile escaped the workspace');
  let server, browser, socket, fatal;
  const pending = new Map(), logs = [];
  function fail(error) { fatal = error; for (const entry of pending.values()) entry.reject(error); pending.clear(); }
  try {
    server = http.createServer((request, response) => {
      let file;
      try {
        const pathname = decodeURIComponent(new URL(request.url, 'http://localhost').pathname);
        file = path.resolve(root, '.' + (pathname.endsWith('/') ? pathname + 'index.html' : pathname));
        const relative = path.relative(root, file);
        if (relative.startsWith('..') || path.isAbsolute(relative)) throw new Error('Forbidden');
      } catch (_) { response.writeHead(400); response.end(); return; }
      fs.readFile(file, (error, data) => {
        if (error) { response.writeHead(404); response.end(); return; }
        const mime = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml' };
        response.writeHead(200, { 'Content-Type': (mime[path.extname(file)] || 'application/octet-stream') + '; charset=utf-8', 'Cache-Control': 'no-store' });
        response.end(data);
      });
    });
    await new Promise((resolve, reject) => { server.once('error', reject); server.listen(Number(process.env.SMOKE_SERVER_PORT || 0), '127.0.0.1', resolve); });
    browser = childProcess.spawn(process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe', [
      '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--headless', '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--disable-background-networking', 'about:blank'
    ], { stdio: 'ignore', windowsHide: true });
    browser.once('error', fail);
    browser.once('exit', (code, signal) => fail(new Error(`Browser exited (${code}, ${signal})`)));
    const deadline = Date.now() + Number(process.env.BROWSER_START_TIMEOUT_MS || 15000);
    const activePort = path.join(profile, 'DevToolsActivePort');
    const port = await waitForDevToolsPort(activePort, { deadline, checkFailure() { if (fatal) throw fatal; } });
    const tabs = await bounded(fetch(`http://127.0.0.1:${port}/json`).then(r => r.json()), 5000, 'DevTools discovery');
    const tab = tabs.find(t => t.type === 'page');
    if (!tab) throw new Error('Browser has no page target');
    socket = new WebSocket(tab.webSocketDebuggerUrl);
    let nextId = 0;
    socket.onmessage = event => {
      const message = JSON.parse(event.data), entry = pending.get(message.id);
      if (entry) {
        pending.delete(message.id);
        if (message.error) entry.reject(new Error(message.error.message)); else entry.resolve(message.result);
      } else if (message.method === 'Runtime.exceptionThrown') logs.push({ type: 'exception', details: message.params.exceptionDetails });
      else if (message.method === 'Runtime.consoleAPICalled') logs.push({ type: 'console', level: message.params.type, text: message.params.args.map(a => a.value || a.description || '').join(' ') });
    };
    await bounded(new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = reject; }), 5000, 'DevTools connection');
    socket.onclose = () => fail(new Error('DevTools connection closed'));
    async function send(method, params = {}) {
      if (fatal) throw fatal;
      const id = ++nextId;
      try { return await bounded(new Promise((resolve, reject) => { pending.set(id, { resolve, reject }); socket.send(JSON.stringify({ id, method, params })); }), 15000, method); }
      finally { pending.delete(id); }
    }
    async function evaluate(expression) {
      const response = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
      if (response.exceptionDetails) throw new Error(response.exceptionDetails.exception?.description || response.exceptionDetails.text);
      return response.result?.value;
    }
    await send('Page.enable'); await send('Runtime.enable');
    return await run({ send, evaluate, logs, baseUrl: `http://127.0.0.1:${server.address().port}` });
  } finally {
    if (socket) { socket.onclose = null; socket.close(); }
    if (browser && browser.exitCode === null && browser.pid) {
      const exited = new Promise(resolve => browser.once('exit', resolve));
      // A renderer stuck in application JavaScript can survive killing only
      // chrome.exe on Windows. This PID is the browser spawned for this test;
      // terminate its descendants as well, never an unrelated browser session.
      if (process.platform === 'win32') childProcess.spawnSync('taskkill', ['/PID', String(browser.pid), '/T', '/F'], {stdio:'ignore',windowsHide:true});
      else browser.kill();
      await bounded(exited, 5000, 'Browser cleanup').catch(() => {});
    }
    if (server) await new Promise(resolve => server.close(resolve));
    // The target is the exact temporary directory created by mkdtemp above.
    for (let attempt = 0; attempt < 5; attempt++) {
      try { fs.rmSync(profile, { recursive: true, force: true }); break; } catch (_) { await sleep(100); }
    }
  }
}
