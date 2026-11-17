import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import vm from 'node:vm';
import childProcess from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { readProduct, buildMetadata, verifyMetadata, sourceIdentity, verifyReleaseSource } from '../tools/release-metadata.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const product = readProduct(root);
const source = { sourceRevision: 'a'.repeat(40), sourceDirty: false };
const resources = { 'app.js': 'fixture-app-hash', 'index.html': 'fixture-index-hash' };
const builtAt = '2026-11-17T00:00:00.000Z';
const metadata = buildMetadata(product, resources, source, builtAt);
assert.deepEqual(buildMetadata(product, resources, source, builtAt), metadata, 'Same inputs and timestamp produce the same release identity');
assert.equal(metadata.version, product.version);
assert.equal(metadata.packageVersion, product.version);
assert.equal(metadata.productName, product.name);
assert.equal(metadata.channel, product.channel);
assert.deepEqual(verifyMetadata(metadata, product, resources), metadata);
assert.throws(() => verifyMetadata(metadata, product, { ...resources, 'app.js': 'changed' }), /stale/);
assert.throws(() => verifyMetadata({ ...metadata, version: '0.1.0.0' }, product, resources), /stale/);
assert.throws(() => verifyMetadata({ ...metadata, sourceRevision: 'unknown' }, product, resources), /source identity/);
assert.throws(() => verifyMetadata({ ...metadata, sourceDirty: 'false' }, product, resources), /source identity/);
assert.throws(() => buildMetadata(product, resources, source, 'yesterday'), /ISO UTC/);
assert.throws(() => buildMetadata(product, resources, source, '2026-11-17T08:00:00+08:00'), /ISO UTC/);
verifyReleaseSource(metadata, source);
assert.throws(() => verifyReleaseSource(metadata, { ...source, sourceDirty: true }), /clean source commit/);
assert.throws(() => verifyReleaseSource({ ...metadata, sourceDirty: true }, source), /clean source commit/);
assert.throws(() => verifyReleaseSource(metadata, { ...source, sourceRevision: 'b'.repeat(40) }), /clean source commit/);

const fixtureRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'zenmd-release-config-'));
try {
  for (const bad of [{ ...product, version: '1.2.3' }, { ...product, version: '65536.0.0.0' }, { ...product, channel: 'nightly-unknown' }, { ...product, supportUrl: 'http://example.test/' }]) {
    fs.writeFileSync(path.join(fixtureRoot, 'product.json'), JSON.stringify(bad));
    assert.throws(() => readProduct(fixtureRoot));
  }
  const runGit = (...args) => {
    const result = childProcess.spawnSync('git', args, { cwd: fixtureRoot, encoding: 'utf8', windowsHide: true });
    assert.equal(result.status, 0, result.stderr);
    return result.stdout.trim();
  };
  fs.writeFileSync(path.join(fixtureRoot, 'index.html'), '<script src="./app.js?v=old-token"></script>\n');
  fs.writeFileSync(path.join(fixtureRoot, 'app.js'), 'var source = 1;\n');
  runGit('init', '--quiet');
  runGit('add', '.');
  runGit('-c', 'user.name=A-BenLi06', '-c', 'user.email=ben_li06@outlook.com', '-c', 'commit.gpgsign=false', 'commit', '--quiet', '-m', 'Release source fixture');
  const original = sourceIdentity(fixtureRoot);
  assert.equal(original.sourceDirty, false);
  fs.writeFileSync(path.join(fixtureRoot, 'release-metadata.js'), 'generated output\n');
  fs.writeFileSync(path.join(fixtureRoot, 'release-metadata.json'), '{}\n');
  fs.writeFileSync(path.join(fixtureRoot, 'version.txt'), 'new-version\n');
  fs.writeFileSync(path.join(fixtureRoot, 'index.html'), '<script src="./app.js?v=new-token"></script>\n');
  assert.deepEqual(sourceIdentity(fixtureRoot), original, 'Regenerating release outputs after the source commit does not create a self-referential commit loop');
  fs.writeFileSync(path.join(fixtureRoot, 'app.js'), 'var source = 2;\n');
  assert.equal(sourceIdentity(fixtureRoot).sourceDirty, true, 'A real source edit is still dirty');
} finally {
  const resolvedFixture = path.resolve(fixtureRoot);
  assert.equal(path.dirname(resolvedFixture), path.resolve(os.tmpdir()));
  assert.ok(path.basename(resolvedFixture).startsWith('zenmd-release-config-'));
  fs.rmSync(resolvedFixture, { recursive: true, force: true });
}

for (const name of ['highlight', 'katex', 'mermaid']) {
  const vendorRoot = path.join(root, 'vendor', name);
  const manifest = JSON.parse(fs.readFileSync(path.join(vendorRoot, 'manifest.json'), 'utf8'));
  const file = path.join(vendorRoot, name === 'highlight' ? 'highlight.min.js' : name + '.min.js');
  const bytes = fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n');
  assert.equal(crypto.createHash('sha256').update(bytes).digest('hex'), manifest.bundleSha256, name + ' bundle provenance matches');
  assert.ok(fs.readFileSync(path.join(vendorRoot, 'LICENSE'), 'utf8').length > 500, name + ' license is distributed');
}
assert.ok(fs.existsSync(path.join(root, 'vendor/mermaid/mermaid.min.js.LICENSE.txt')));
assert.ok(fs.existsSync(path.join(root, 'vendor/mermaid/DOMPurify-LICENSE')));

// The metadata script must run in EdgeHTML without Node or module dependencies.
if (fs.existsSync(path.join(root, 'release-metadata.js'))) {
  const context = { window: {} };
  vm.runInNewContext(fs.readFileSync(path.join(root, 'release-metadata.js'), 'utf8'), context);
  assert.deepEqual(JSON.parse(JSON.stringify(context.window.ZenMDRelease)), JSON.parse(fs.readFileSync(path.join(root, 'release-metadata.json'), 'utf8')));
}
console.log('PASS release identity: deterministic metadata, stale-resource rejection, product configuration, browser metadata, and dependency provenance.');
