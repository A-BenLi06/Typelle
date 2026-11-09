import assert from 'node:assert/strict';
import childProcess from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { validateResult } from './run-smoke-cdp.mjs';
import { waitForDevToolsPort } from './lib/browser-session.mjs';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const valid = { className: 'pass', text: 'PASS\nchecked', assertions: 1 };
let portReads = 0;
assert.equal(await waitForDevToolsPort('fixture', {
  read() { portReads++; if (portReads === 1) throw Object.assign(new Error('Sharing violation'), { code: 'EBUSY' }); return portReads === 2 ? '' : '49877\n/devtools/browser/fixture'; },
  wait: async () => {}
}), '49877');
assert.equal(portReads, 3, 'A locked and then partial port file is retried until valid');
await assert.rejects(waitForDevToolsPort('fixture', { deadline: Date.now() - 1 }), /readable DevToolsActivePort/);
await assert.rejects(waitForDevToolsPort('fixture', { read() { throw Object.assign(new Error('Unexpected file failure'), { code: 'EIO' }); } }), /Unexpected file failure/);
console.log('PASS harness bounded port-file sharing/partial-write recovery and failures');
validateResult(valid, []);
for (const result of [null, { ...valid, assertions: 0 }, { ...valid, className: 'fail' }, { ...valid, text: 'unexpected' }]) assert.throws(() => validateResult(result, []));
assert.throws(() => validateResult(valid, [{ type: 'exception' }]));
assert.throws(() => validateResult(valid, [{ type: 'console', level: 'error' }]));
const fixture = script => 'data:text/html,' + encodeURIComponent('<pre id="result">Running...</pre><script>' + script + '</script>');
const fixtures = [
  ['zero assertions', 'result.className="pass";result.textContent="PASS"'],
  ['runtime exception', 'throw new Error("intentional failure")'],
  ['timeout', ''],
  ['wrong text', 'result.dataset.assertions="1";result.className="fail";result.textContent="FAIL wrong Markdown"'],
  ['wrong caret', 'result.dataset.assertions="1";result.className="fail";result.textContent="FAIL caret offset 4, expected 3"'],
  ['positive control', 'result.dataset.assertions="1";result.className="pass";result.textContent="PASS"', 0]
];
for (const [name, script, expected = 1] of fixtures) {
  const run = childProcess.spawnSync(process.execPath, ['tests/run-smoke-cdp.mjs'], {
    cwd: root, env: { ...process.env, SMOKE_URL: fixture(script), SMOKE_TIMEOUT_MS: '1500' }, encoding: 'utf8', windowsHide: true, timeout: 25000
  });
  assert.equal(run.status, expected, `${name}: ${run.stderr || run.error || run.stdout}`); console.log(`PASS harness ${name}`);
}
const missingBrowser = childProcess.spawnSync(process.execPath, ['tests/run-smoke-cdp.mjs'], {
  cwd: root, env: { ...process.env, CHROME_PATH: path.join(root, 'missing-browser.exe') }, encoding: 'utf8', windowsHide: true, timeout: 10000
});
assert.equal(missingBrowser.status, 1); console.log('PASS harness browser launch failure');
const signalFixture = `import cp from 'node:child_process'; import { EventEmitter } from 'node:events';
  cp.spawn = () => { const child = new EventEmitter(); setImmediate(() => child.emit('exit', null, 'SIGTERM')); return child; };
  await import('./tests/run-parser-regression.mjs');`;
const terminated = childProcess.spawnSync(process.execPath, ['--input-type=module', '-e', signalFixture], { cwd: root, encoding: 'utf8', windowsHide: true, timeout: 5000 });
assert.equal(terminated.status, 1, 'Signal termination cannot pass');
console.log('PASS harness signal termination');
