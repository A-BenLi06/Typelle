import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import vm from 'node:vm';
import childProcess from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { readProduct, buildMetadata, verifyMetadata, sourceIdentity, verifyReleaseSource, toPackageVersion, nextProductVersion, selectIterationVersion, writeReleaseMetadata } from '../tools/release-metadata.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const product = readProduct(root);
const source = { sourceRevision: 'a'.repeat(40), sourceDirty: false };
const resources = { 'app.js': 'fixture-app-hash', 'index.html': 'fixture-index-hash' };
const builtAt = '2026-11-17T00:00:00.000Z';
const metadata = buildMetadata(product, resources, source, builtAt);
const runGit = (directory, ...args) => {
  const result = childProcess.spawnSync('git', args, { cwd: directory, encoding: 'utf8', windowsHide: true });
  assert.equal(result.status, 0, result.stderr);
};
assert.deepEqual(buildMetadata(product, resources, source, builtAt), metadata, 'Same inputs and timestamp produce the same release identity');
assert.equal(metadata.version, product.version);
assert.equal(metadata.packageVersion, toPackageVersion(product.version));
assert.equal(metadata.productName, product.name);
assert.equal(metadata.publisherDisplayName, product.publisherDisplayName);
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
  for (const bad of [{ ...product, version: '1.2.3.0' }, { ...product, version: '65536.0.0' }, { ...product, version: '0.02.1' }, { ...product, version: '0.2.-1' }, { ...product, version: '0.2.1.5' }, { ...product, channel: 'nightly-unknown' }, { ...product, supportUrl: 'http://example.test/' }]) {
    fs.writeFileSync(path.join(fixtureRoot, 'product.json'), JSON.stringify(bad));
    assert.throws(() => readProduct(fixtureRoot));
  }
  fs.writeFileSync(path.join(fixtureRoot, 'index.html'), '<script src="./app.js?v=old-token"></script>\n');
  fs.writeFileSync(path.join(fixtureRoot, 'app.js'), 'var source = 1;\n');
  runGit(fixtureRoot, 'init', '--quiet');
  runGit(fixtureRoot, 'add', '.');
  runGit(fixtureRoot, '-c', 'user.name=A-BenLi06', '-c', 'user.email=ben_li06@outlook.com', '-c', 'commit.gpgsign=false', 'commit', '--quiet', '-m', 'Release source fixture');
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

assert.equal(toPackageVersion('0.2.0'), '0.2.0.0');
assert.equal(toPackageVersion('0.2.11'), '0.2.11.0');
assert.equal(nextProductVersion('0.2.9'), '0.2.10');
assert.equal(nextProductVersion('0.2.10'), '0.2.11');
assert.equal(nextProductVersion('0.2.99'), '0.2.100');
assert.equal(nextProductVersion('1.7.999'), '1.7.1000', 'Keep the configured major/minor without hardcoding a version line');
assert.throws(() => nextProductVersion('0.2.65535'), /cannot change the major or minor/);

const versionFixture = fs.mkdtempSync(path.join(os.tmpdir(), 'product-iteration-'));
try {
  // A standalone temporary product exercises the actual read/generate/write
  // path, including native manifest/assembly mapping, not a mirrored counter.
  const fixtureProduct = { ...product, version: '0.2.0' };
  fs.writeFileSync(path.join(versionFixture, 'product.json'), JSON.stringify(fixtureProduct, null, 2) + '\n');
  for (const directory of ['brand', 'shared/editor-core', 'vendor', 'tools', 'uwp/MarkdownStudio.Uwp/Assets', 'uwp/MarkdownStudio.Uwp/Properties']) fs.mkdirSync(path.join(versionFixture, directory), {recursive:true});
  fs.copyFileSync(path.join(root, 'tools/release-metadata.mjs'), path.join(versionFixture, 'tools/release-metadata.mjs'));
  const nativeFiles = ['Package.appxmanifest', 'Properties/AssemblyInfo.cs', 'MainPage.xaml', 'MainPage.xaml.cs', 'MainPage.DocumentImages.cs', 'CachedFileWrite.cs', 'App.xaml.cs', 'App.xaml', 'MarkdownStudio.Uwp.csproj', 'project.json', 'Properties/Default.rd.xml'];
  for (const file of nativeFiles) fs.copyFileSync(path.join(root, 'uwp/MarkdownStudio.Uwp', file), path.join(versionFixture, 'uwp/MarkdownStudio.Uwp', file));
  fs.writeFileSync(path.join(versionFixture, 'app.js'), 'var example = 1;\n');
  fs.writeFileSync(path.join(versionFixture, 'styles.css'), 'body { color: black; }\n');
  const writeFixtureIndex = token => fs.writeFileSync(path.join(versionFixture, 'index.html'), `<script src="./app.js?v=${token}"></script>\n<img src="./brand/probe.png?v=${token}" alt="">\n`);
  writeFixtureIndex('initial');
  fs.writeFileSync(path.join(versionFixture, 'brand/probe.png'), Buffer.from([0, 13, 10, 255]));
  const generate = (timestamp = builtAt) => writeReleaseMetadata(versionFixture, {source, builtAt: timestamp});
  let generated = generate();
  assert.equal(generated.version, '0.2.0');
  assert.equal(generated.packageVersion, '0.2.0.0');
  const baseline = generated;
  for (const file of ['MainPage.DocumentImages.cs', 'CachedFileWrite.cs']) {
    assert.match(baseline.resources['uwp/MarkdownStudio.Uwp/' + file], /^[a-f0-9]{64}$/,
      file + ' is included in the native resource fingerprint');
  }
  const identityPaths = ['Package.appxmanifest', 'Properties/AssemblyInfo.cs'].map(file => path.join(versionFixture, 'uwp/MarkdownStudio.Uwp', file));
  const checkoutBytes = identityPaths.map(file => {
    const crlf = fs.readFileSync(file, 'utf8').replace(/\r?\n/g, '\r\n');
    fs.writeFileSync(file, crlf);
    return crlf;
  });
  runGit(versionFixture, 'init', '--quiet');
  runGit(versionFixture, 'config', 'core.autocrlf', 'false');
  runGit(versionFixture, 'add', '.');
  runGit(versionFixture, '-c', 'user.name=A-BenLi06', '-c', 'user.email=ben_li06@outlook.com', '-c', 'commit.gpgsign=false', 'commit', '--quiet', '-m', 'CRLF release fixture');
  const restamped = writeReleaseMetadata(versionFixture, { builtAt: '2026-11-18T00:00:00.000Z' });
  assert.equal(restamped.version, '0.2.0', 'A later build time is not another iteration');
  assert.ok(identityPaths.every((file, index) => fs.readFileSync(file, 'utf8') === checkoutBytes[index]), 'Restamping preserves the checkout bytes of unchanged native identity files');
  verifyReleaseSource(restamped, sourceIdentity(versionFixture));
  writeFixtureIndex('only-cache-token-changed');
  assert.equal(generate().version, '0.2.0', 'Generated asset tokens do not bump');
  fs.writeFileSync(path.join(versionFixture, 'README.md'), 'Unshipped documentation\n');
  fs.writeFileSync(path.join(versionFixture, 'WALKTHROUGH.md'), 'Unshipped work log\n');
  assert.equal(generate().version, '0.2.0', 'Unshipped docs and work logs do not bump');
  fs.writeFileSync(path.join(versionFixture, 'app.js'), 'var example = 2;\n');
  generated = generate();
  assert.equal(generated.version, '0.2.1', 'One changed product payload advances exactly one patch');
  assert.equal(generated.packageVersion, '0.2.1.0');
  assert.equal(readProduct(versionFixture).version, '0.2.1');
  assert.match(fs.readFileSync(path.join(versionFixture, 'uwp/MarkdownStudio.Uwp/Package.appxmanifest'), 'utf8'), /Version="0\.2\.1\.0"/);
  assert.match(fs.readFileSync(path.join(versionFixture, 'uwp/MarkdownStudio.Uwp/Properties/AssemblyInfo.cs'), 'utf8'), /AssemblyVersion\("0\.2\.1\.0"\)/);
  assert.ok(identityPaths.every(file => !/(?<!\r)\n/.test(fs.readFileSync(file, 'utf8'))), 'A native version change preserves CRLF');
  assert.equal(generate().version, '0.2.1', 'Repeated generation after bump is idempotent');
  fs.appendFileSync(path.join(versionFixture, 'styles.css'), '\nbody { background: white; }\n');
  assert.equal(generate().version, '0.2.2', 'The next distinct payload is the next patch');
  fs.writeFileSync(path.join(versionFixture, 'uwp/MarkdownStudio.Uwp/Assets/probe.png'), Buffer.from([0, 1, 2, 3]));
  assert.equal(generate().version, '0.2.3', 'Binary asset changes are iterations');
  fs.appendFileSync(path.join(versionFixture, 'uwp/MarkdownStudio.Uwp/App.xaml'), '\n');
  assert.equal(generate().version, '0.2.4', 'Native build inputs are part of the version fingerprint');
  fs.appendFileSync(path.join(versionFixture, 'tools/release-metadata.mjs'), '\n// Changed release behavior\n');
  assert.equal(generate().version, '0.2.5', 'Release generation inputs also define a product iteration');
  fs.writeFileSync(path.join(versionFixture, 'brand/probe.png'), Buffer.from([0, 10, 255]));
  assert.equal(generate().version, '0.2.6', 'Brand art changes are hashed byte for byte');
  fs.writeFileSync(path.join(versionFixture, 'product.json'), JSON.stringify({...fixtureProduct, version:'0.2.10'}, null, 2) + '\n');
  assert.equal(generate().version, '0.2.10', 'An explicit version advance is not bumped twice');
  fs.appendFileSync(path.join(versionFixture, 'app.js'), 'var nextExample = true;\n');
  assert.equal(generate().version, '0.2.11');
  assert.equal(generate().version, '0.2.11');
  assert.equal(selectIterationVersion(fixtureProduct, {...baseline, version:'0.2.0.0'}, {'app.js':'changed'}), '0.2.0', 'Legacy four-part naming converts to the requested baseline');
  assert.throws(() => selectIterationVersion({...fixtureProduct, version:'0.2.0'}, generated, resources), /backwards/);
  const previousPath = path.join(versionFixture, 'release-metadata.json');
  const saved = fs.readFileSync(previousPath, 'utf8');
  const trackedPaths = ['product.json', 'uwp/MarkdownStudio.Uwp/Package.appxmanifest', 'uwp/MarkdownStudio.Uwp/Properties/AssemblyInfo.cs'];
  const snapshot = () => trackedPaths.map(file => fs.readFileSync(path.join(versionFixture, file), 'utf8'));
  const beforeMalformed = snapshot();
  for (const malformed of ['{broken', 'null', '{}']) {
    fs.writeFileSync(previousPath, malformed);
    assert.throws(() => generate(), /Previous release metadata/);
    assert.deepEqual(snapshot(), beforeMalformed, 'Malformed metadata never partially advances product/native versions');
  }
  fs.writeFileSync(previousPath, saved);
  fs.writeFileSync(path.join(versionFixture, 'product.json'), JSON.stringify({...fixtureProduct,version:'0.2.65535'}, null, 2) + '\n');
  assert.equal(generate().version, '0.2.65535');
  const beforeOverflow = snapshot();
  const metadataBeforeOverflow = fs.readFileSync(previousPath, 'utf8');
  fs.appendFileSync(path.join(versionFixture, 'app.js'), 'var exhausted = true;\n');
  assert.throws(() => generate(), /cannot change the major or minor/);
  assert.deepEqual(snapshot(), beforeOverflow);
  assert.equal(fs.readFileSync(previousPath, 'utf8'), metadataBeforeOverflow);
} finally {
  assert.equal(path.dirname(path.resolve(versionFixture)), path.resolve(os.tmpdir()));
  assert.ok(path.basename(versionFixture).startsWith('product-iteration-'));
  fs.rmSync(versionFixture, {recursive:true, force:true});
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
console.log('PASS release identity: automatic patch-only iteration, three-part display/four-part package mapping, idempotent generation, migration/overflow/failure guards, deterministic metadata and dependency provenance.');
