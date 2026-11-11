import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { digest, loadCorpus } from '../tests/lib/upstream-markdown.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const manifest = JSON.parse(fs.readFileSync(path.join(root, 'tests/upstream-markdown-sources.json'), 'utf8'));
let next = 0;
await Promise.all(Array.from({ length: 4 }, async () => {
  for (;;) {
    const file = manifest.files[next++]; if (!file) return;
    const destination = path.resolve(root, 'artifacts/upstream-markdown/sources', file.suite, file.path);
    const cache = path.resolve(root, 'artifacts/upstream-markdown/sources');
    assert.ok(destination.startsWith(cache + path.sep), 'Source destination escaped cache');
    if (fs.existsSync(destination) && digest(fs.readFileSync(destination)) === file.sha256) continue;
    const response = await fetch(file.url, { signal: AbortSignal.timeout(30000) });
    assert.ok(response.ok, `${file.url}: HTTP ${response.status}`);
    const bytes = Buffer.from(await response.arrayBuffer());
    assert.equal(digest(bytes), file.sha256, `Downloaded source hash mismatch: ${file.url}`);
    fs.mkdirSync(path.dirname(destination), { recursive: true });
    fs.writeFileSync(destination, bytes);
  }
}));
const { cases } = loadCorpus(root);
console.log(`PASS ${manifest.files.length} pinned files; ${cases.length} imported examples/documents`);
