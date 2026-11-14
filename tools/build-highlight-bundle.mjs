import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const option = (name, fallback) => {
  const index = process.argv.indexOf(name);
  return path.resolve(root, index < 0 ? fallback : process.argv[index + 1] || '');
};
const source = option('--source', 'artifacts/code-editor-languages/highlight-source/package');
const tooling = option('--tooling', 'artifacts/code-editor-languages/build-tools');
const sourceVersion = '9.18.5'; // Retain the existing ES5-compatible highlighter.
const integrity = 'sha512-a5bFyofd/BHCX52/8i8uJkjr9DYwXIPnM/plwI6W7ezItLGqzt7X2G2nXuYSfsIJdkwwj/g9DG1LkcGJI/dDoA==';
const archive = path.join(path.dirname(source), 'highlight.js-' + sourceVersion + '.tgz');
assert.equal('sha512-' + crypto.createHash('sha512').update(fs.readFileSync(archive)).digest('base64'), integrity, 'Pinned npm archive integrity');
assert.equal(JSON.parse(fs.readFileSync(path.join(source, 'package.json'), 'utf8')).version, sourceVersion, 'Source version');
const recordedSource = JSON.parse(fs.readFileSync(path.join(root, 'vendor/highlight/manifest.json'), 'utf8'));
assert.equal(recordedSource.version, sourceVersion, 'Recorded upstream version');
assert.equal(recordedSource.integrity, integrity, 'Recorded upstream archive integrity');
for (const [name, expected] of Object.entries(recordedSource.sourceFiles)) {
  const actual = crypto.createHash('sha256').update(fs.readFileSync(path.join(source, name))).digest('hex');
  assert.equal(actual, expected, 'Verified upstream source: ' + name);
}
for (const [name, version] of [['browserify', '17.0.1'], ['terser', '5.44.1']]) {
  assert.equal(JSON.parse(fs.readFileSync(path.join(tooling, 'node_modules', name, 'package.json'), 'utf8')).version, version, name + ' version');
}
const requireTool = createRequire(path.join(tooling, 'package.json'));
const browserify = requireTool('browserify');
const { minify } = requireTool('terser');
const bundled = await new Promise((resolve, reject) => {
  browserify(path.join(source, 'lib/index.js'), { standalone: 'hljs' }).bundle((error, result) => error ? reject(error) : resolve(result));
});
const compressed = await minify(bundled.toString('utf8'), { ecma: 5, compress: { passes: 2 }, mangle: true, format: { comments: /^!/ } });
assert.ok(compressed.code, 'Bundler must produce a highlighter');
const context = { window: {} };
vm.runInNewContext(compressed.code, context);
const highlighter = context.window.hljs;
const languages = highlighter.listLanguages().sort();
const sourceLanguages = fs.readdirSync(path.join(source, 'lib/languages')).filter(name => name.endsWith('.js')).map(name => name.slice(0, -3)).sort();
assert.deepEqual(Array.from(languages), sourceLanguages, 'Every packaged language module must be registered');
const aliases = {};
for (const name of languages) {
  const definition = highlighter.getLanguage(name);
  for (const alias of definition.aliases || []) {
    const key = alias.toLowerCase();
    if (!languages.includes(key) && highlighter.getLanguage(key) === definition) aliases[key] = name;
  }
}
const bundle = '/*! highlight.js v' + sourceVersion + ' | all ' + languages.length + ' packaged languages | BSD-3-Clause; see LICENSE */\n' + compressed.code + '\n';
const sha256 = value => crypto.createHash('sha256').update(value).digest('hex');
const catalog = { schemaVersion: 1, version: sourceVersion, bundleSha256: sha256(bundle), languages: Array.from(languages), aliases: Object.fromEntries(Object.entries(aliases).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0)) };
const vendor = path.join(root, 'vendor/highlight');
fs.writeFileSync(path.join(vendor, 'highlight.min.js'), bundle);
fs.copyFileSync(path.join(source, 'LICENSE'), path.join(vendor, 'LICENSE'));
const sourceFiles = ['lib/index.js', 'lib/highlight.js', ...sourceLanguages.map(name => 'lib/languages/' + name + '.js')];
fs.writeFileSync(path.join(vendor, 'manifest.json'), JSON.stringify({
  version: sourceVersion, url: 'https://registry.npmjs.org/highlight.js/-/highlight.js-' + sourceVersion + '.tgz', integrity,
  bundleSha256: catalog.bundleSha256, languages: catalog.languages, aliases: catalog.aliases,
  sourceFiles: Object.fromEntries(sourceFiles.map(name => [name, sha256(fs.readFileSync(path.join(source, name)))]))
}, null, 2) + '\n');
fs.writeFileSync(path.join(root, 'shared/editor-core/code-language-catalog.js'),
  '// Generated from the packaged highlight.js modules by tools/build-highlight-bundle.mjs.\n' +
  '(function (host) {\n  "use strict";\n  var catalog = ' + JSON.stringify(catalog, null, 2).replace(/\n/g, '\n  ') + ';\n' +
  '  if (typeof module !== "undefined" && module.exports) module.exports = catalog;\n  else host.EditorCodeLanguages = catalog;\n' +
  '}(typeof window !== "undefined" ? window : this));\n');
console.log('Built all ' + languages.length + ' highlight.js languages, ' + Object.keys(aliases).length + ' aliases; SHA-256 ' + catalog.bundleSha256);
