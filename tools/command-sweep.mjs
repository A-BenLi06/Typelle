import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { withBrowser, sleep } from '../tests/lib/browser-session.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const source = fs.readFileSync(path.join(root, 'app.js'), 'utf8');
const start = source.indexOf('  var commands = [');
const end = source.indexOf('\n  ];', start);
assert.ok(start >= 0 && end > start, 'Command registry not found');
const registry = new Set([...source.slice(start, end).matchAll(/\{\s*id:\s*"([^"]+)"/g)].map(match => match[1]));
assert.ok(registry.size > 0, 'Command registry is empty');
const safe = new Set(['paragraph', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'bold', 'italic', 'underline', 'strike', 'mark', 'code', 'bullet', 'ordered', 'task', 'fontLarger', 'fontSmaller', 'fontReset']);

await withBrowser(root, async ({ send, evaluate, logs, baseUrl }) => {
  await send('Page.navigate', { url: baseUrl + '/index.html?command-sweep=' + Date.now() });
  let ready = false;
  for (let i = 0; i < 100; i++) {
    ready = await evaluate('!!window.__MarkdownStudioTest');
    if (ready) break;
    await sleep(50);
  }
  assert.ok(ready, 'Editor did not initialize');
  const commands = await evaluate(`Array.from(document.querySelectorAll('[data-command], [data-cmd]')).map(item => ({ id: item.getAttribute('data-command') || item.getAttribute('data-cmd'), label: item.textContent.trim() }))`);
  assert.ok(commands.length > 0, 'Zero command entries executed: page/menu not loaded');
  const ids = [...new Set(commands.map(command => command.id))];
  const missing = ids.filter(id => !registry.has(id));
  assert.deepEqual(missing, [], 'Visible command has no registered handler');
  let executed = 0;
  for (const id of ids.filter(id => safe.has(id))) {
    await evaluate(`(() => {
      const mode = document.querySelector('button[data-mode="source"]'); if (mode) mode.click();
      const input = document.getElementById('markdownInput'); input.value = 'command sweep';
      input.dispatchEvent(new Event('input', { bubbles: true })); input.focus(); input.setSelectionRange(0, input.value.length);
      const item = Array.from(document.querySelectorAll('[data-command], [data-cmd]')).find(item => (item.getAttribute('data-command') || item.getAttribute('data-cmd')) === ${JSON.stringify(id)});
      if (!item) throw new Error('Command disappeared'); item.click();
    })()`);
    executed++;
  }
  assert.ok(executed > 0, 'Zero executable commands');
  assert.ok(!logs.some(log => log.type === 'exception' || log.type === 'console' && log.level === 'error'), JSON.stringify(logs));
  console.log(JSON.stringify({ registered: registry.size, visible: ids.length, executed, registrationOnly: ids.length - executed, failures: [] }, null, 2));
});
