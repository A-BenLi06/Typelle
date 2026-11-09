import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { withBrowser, sleep } from './lib/browser-session.mjs';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export function validateResult(result, logs) {
  if (!result || result.className !== 'pass' || !/^PASS(?:\n|$)/.test(result.text)) throw new Error(result?.text || 'Missing test result');
  if (!Number.isInteger(result.assertions) || result.assertions < 1) throw new Error('No assertions executed');
  if (logs.some(log => log.type === 'exception' || (log.type === 'console' && log.level === 'error'))) throw new Error('Test page raised a runtime error');
}
async function main() {
  await withBrowser(root, async ({ send, evaluate, logs, baseUrl }) => {
    const url = process.env.SMOKE_URL || baseUrl + (process.env.SMOKE_PATH || '/tests/smoke.html');
    console.log(`Serving smoke target at ${url}`); await send('Page.navigate', { url });
    const deadline = Date.now() + Number(process.env.SMOKE_TIMEOUT_MS || 70000);
    let lastText = '';
    while (Date.now() < deadline) {
      const result = await evaluate(`(() => { const r = document.getElementById('result'); return r ? { className: r.className, text: r.textContent, assertions: Number(r.getAttribute('data-assertions')) } : null; })()`);
      if (result && result.text !== lastText) { console.log(result.text); lastText = result.text; }
      if (logs.some(log => log.type === 'exception')) throw new Error(JSON.stringify(logs));
      if (result && /^(PASS|FAIL)/.test(result.text)) {
        validateResult(result, logs); console.log(JSON.stringify({ result, logs }, null, 2)); return;
      }
      await sleep(100);
    }
    throw new Error(`Smoke test timed out: ${lastText || 'missing-result'}`);
  });
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch(error => { console.error(error.stack || error); process.exitCode = 1; });
}
