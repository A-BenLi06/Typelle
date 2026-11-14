import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { withBrowser, sleep } from './lib/browser-session.mjs';
import { cases, fixture } from './editor-core-refinement-cases.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const requested = process.env.EDITOR_CORE_REFINEMENT_CASE?.split(',').map(id => id.trim()) || [];
assert.ok(cases.length && requested.every(id => id && cases.some(test => test.id === id)), 'Empty or unknown refinement cases');
const selected = cases.filter(test => !requested.length || requested.includes(test.id));
assert.ok(selected.length, 'No refinement cases selected');
const results = [];
// The same comparator must reject incorrect source and operation counts.
assert.throws(() => assert.deepEqual({ source: 'wrong', calls: 0 }, { source: 'exact', calls: 0 }));
assert.throws(() => assert.deepEqual({ source: 'exact', calls: 1 }, { source: 'exact', calls: 0 }));
await withBrowser(root, async ({ send, evaluate, baseUrl }) => {
  await send('Page.navigate', { url: baseUrl + '/tests/editor-core-refinement.html' });
  let ready = false;
  for (let i = 0; i < 100; i++) {
    ready = await evaluate('!!(window.EditorCore && window.EditorCodeLanguages)');
    if (ready) break;
    await sleep(50);
  }
  assert.ok(ready, 'Refinement fixture did not load the core and catalog');
  for (const test of selected) {
    const record = { id: test.id, passed: false };
    // A harness/browser exception aborts without an acceptance receipt. Core
    // return values are measured even when they fail the independent contract.
    record.actual = await evaluate(`(async () => {
      const h = (${fixture.toString()})();
      try { return await (${test.run.toString().replace(/^run\(/, 'function(')})(h); }
      finally { h.cleanup(); }
    })()`);
    try { assert.deepEqual(record.actual, test.expected); record.passed = true; }
    catch (error) { record.error = error.message; }
    results.push(record);
  }
});
const destination = path.join(root, 'artifacts/core-hillclimb/refinement.json');
fs.mkdirSync(path.dirname(destination), { recursive: true });
fs.writeFileSync(destination, JSON.stringify({ utc: new Date().toISOString(), results }, null, 2));
for (const result of results) console.log(`${result.passed ? 'PASS' : 'FAIL'} ${result.id}: ${JSON.stringify(result.actual)}`);
assert.ok(results.every(result => result.passed), 'Shared-core refinement assertions failed');
console.log('PASS ' + results.length + ' shared-core DOM contracts');
