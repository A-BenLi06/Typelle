import childProcess from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const child = childProcess.spawn(process.execPath, ['tests/run-smoke-cdp.mjs'], {
  cwd: root, env: { ...process.env, SMOKE_URL: '', SMOKE_PATH: '/tests/editor-selection.html' }, stdio: 'inherit', windowsHide: true
});
child.on('error', error => { console.error(error); process.exitCode = 1; });
child.on('exit', (code, signal) => { process.exitCode = signal || code === null ? 1 : code; });
