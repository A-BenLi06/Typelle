import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { withBrowser, sleep } from './lib/browser-session.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const catalog = createRequire(import.meta.url)('../shared/editor-core/code-language-catalog.js');
const manifest = JSON.parse(fs.readFileSync(path.join(root, 'vendor/highlight/manifest.json'), 'utf8'));
const bundle = fs.readFileSync(path.join(root, 'vendor/highlight/highlight.min.js'), 'utf8').replace(/\r\n/g, '\n');
const bundleSha256 = crypto.createHash('sha256').update(bundle).digest('hex');
assert.equal(bundleSha256, catalog.bundleSha256, 'Generated registry matches the shipped bundle');
assert.equal(bundleSha256, manifest.bundleSha256, 'Vendor provenance matches the shipped bundle');
assert.equal(catalog.version, manifest.version);
assert.deepEqual(catalog.languages, manifest.languages);
assert.deepEqual(catalog.aliases, manifest.aliases);
const samples = [
  { language: 'C++', source: 'class Example {\n  int value = 42;\n};', token: 'keyword', text: 'class' },
  { language: 'C#', source: 'public class Example { string value = "text"; }', token: 'keyword', text: 'public' },
  { language: 'ts', source: 'const value: number = 42;', token: 'keyword', text: 'const' },
  { language: 'rs', source: 'fn main() { let value = 42; }', token: 'keyword', text: 'fn' },
  { language: 'py', source: 'def square(x):\n    return x * x', token: 'keyword', text: 'def' },
  { language: 'coffee', source: '# CoffeeScript comment\nsquare = (x) -> x * x', token: 'comment', text: '# CoffeeScript comment' },
  { language: 'nim', source: '# Nim comment\nproc greet() = echo "Hi"', token: 'comment', text: '# Nim comment' },
  { language: 'julia', source: '# Julia comment\nfunction square(x)\n  x * x\nend', token: 'comment', text: '# Julia comment' },
  { language: 'matlab', source: '% MATLAB comment\nx = [1 2 3];', token: 'comment', text: '% MATLAB comment' },
  { language: 'f90', source: '! Fortran comment\nprogram example\nend program example', token: 'comment', text: '! Fortran comment' },
  { language: 'hs', source: '-- Haskell comment\nmain = print 42', token: 'comment', text: '-- Haskell comment' },
  { language: 'ocaml', source: '(* OCaml comment *)\nlet square x = x * x', token: 'comment', text: '(* OCaml comment *)' },
  { language: 'f#', source: '// FSharp comment\nlet square x = x * x', token: 'comment', text: '// FSharp comment' },
  { language: 'ml', source: '(* SML comment *)\nval x = 42;', token: 'comment', text: '(* SML comment *)' },
  { language: 'docker', source: '# Dockerfile comment\nFROM alpine', token: 'comment', text: '# Dockerfile comment' },
  { language: 'make', source: '# Makefile comment\nall:\n\techo ready', token: 'comment', text: '# Makefile comment' },
  { language: 'ps1', source: '# PowerShell comment\nWrite-Host "Hello"', token: 'comment', text: '# PowerShell comment' },
  { language: 'sh', source: '# Shell comment\necho "$HOME"', token: 'comment', text: '# Shell comment' },
  { language: 'sql', source: '-- SQL comment\nSELECT value FROM examples;', token: 'comment', text: '-- SQL comment' },
  { language: 'vb', source: "' BASIC comment\nSub Main()\nEnd Sub", token: 'comment', text: "' BASIC comment" },
  { language: 'lua', source: '-- Lua comment\nlocal value = 42', token: 'comment', text: '-- Lua comment' },
  { language: 'lisp', source: '; Lisp comment\n(print 42)', token: 'comment', text: '; Lisp comment' },
  { language: 'cpp', source: '/* first\n   second */\nint value;', multilineComment: true },
  { language: 'go', source: 'var value = ' + String.fromCharCode(96) + 'first\nsecond' + String.fromCharCode(96), multilineString: true },
  { language: 'xml', source: '<root value="<&>">\n  <item />\n</root>', token: 'tag', text: '<root value="<&>">' }
];
const results = [];
await withBrowser(root, async ({ send, evaluate, logs, baseUrl }) => {
  await send('Page.navigate', { url: baseUrl + '/index.html?highlight-test=' + Date.now() });
  let ready = false;
  for (let i = 0; i < 100; i++) {
    if (await evaluate('!!window.__MarkdownStudioTest')) { ready = true; break; }
    await sleep(50);
  }
  assert.ok(ready, 'Editor did not initialize');
  await evaluate("(function () { var input = document.getElementById('markdownInput'); input.value = '~~~js\\nconst value = 42;\\n~~~'; input.dispatchEvent(new Event('input', {bubbles:true})); document.querySelector('button[data-mode=\"write\"]').click(); }())");
  ready = false;
  for (let i = 0; i < 100; i++) {
    if (await evaluate('!!window.hljs')) { ready = true; break; }
    await sleep(50);
  }
  assert.ok(ready, 'An explicit code fixture loads the highlighter');
  const invoke = (fn, args) => evaluate('(' + fn.toString() + ')(' + JSON.stringify(args) + ')');
  const identity = await invoke(function () {
    var catalog = window.EditorCodeLanguages;
    return {
      catalogVersion: catalog.version, coreVersion: window.EditorCore.version,
      languages: window.hljs.listLanguages().sort(),
      aliasesValid: Object.keys(catalog.aliases).every(function (name) {
        return window.hljs.getLanguage(name) === window.hljs.getLanguage(catalog.aliases[name]) &&
          window.EditorCore.code.language(name.toUpperCase()) === catalog.aliases[name];
      }),
      script: Array.prototype.map.call(document.scripts, function (script) { return script.src; }).filter(function (src) { return src.indexOf('/vendor/highlight/highlight.min.js') >= 0; })
    };
  });
  assert.equal(identity.catalogVersion, manifest.version, 'Runtime bundle catalog version');
  assert.deepEqual(identity.languages, catalog.languages, 'Every upstream packaged language is registered');
  assert.ok(identity.aliasesValid, 'Aliases resolve to their actual upstream grammar');
  assert.equal(identity.script.length, 1, 'A single bundle is loaded');
  assert.equal(new URL(identity.script[0]).searchParams.get('v'), bundleSha256, 'Runtime bundle resource token');
  async function load(tests) {
    const fence = String.fromCharCode(96).repeat(3);
    const markdown = tests.map(test => fence + test.language + '\n' + test.source + '\n' + fence).join('\n\n');
    await invoke(function (markdown) {
      var input = document.getElementById('markdownInput');
      input.value = markdown; input.dispatchEvent(new Event('input', { bubbles: true }));
      document.querySelector('button[data-mode="write"]').click();
    }, markdown);
    let complete = false;
    for (let i = 0; i < 120; i++) {
      complete = await evaluate("Array.prototype.every.call(document.querySelectorAll('#preview pre[data-lang]'), function (pre) { return pre.hasAttribute('data-hl-state'); })");
      if (complete) break;
      await sleep(25);
    }
    assert.ok(complete, 'All code blocks reach a final highlighting state');
    assert.equal(await evaluate("document.getElementById('markdownInput').value"), markdown, 'Highlighting preserves complete Markdown');
    return invoke(function () {
      return Array.prototype.map.call(document.querySelectorAll('#preview pre[data-lang]'), function (pre) {
        var lines = Array.prototype.slice.call(pre.querySelectorAll('.code-line'));
        return {
          language: pre.getAttribute('data-lang'), state: pre.getAttribute('data-hl-state'),
          source: lines.map(function (line) { return line.textContent; }).join('\n'),
          tokens: Array.prototype.map.call(pre.querySelectorAll('[class*="hljs-"]'), function (token) { return { classes: token.className, text: token.textContent }; }),
          comments: lines.map(function (line) { return !!line.querySelector('.hljs-comment'); }),
          strings: lines.map(function (line) { return !!line.querySelector('.hljs-string'); })
        };
      });
    });
  }
  const registered = [
    ...catalog.languages.map(language => ({ language })),
    ...Object.keys(catalog.aliases).map(language => ({ language }))
  ].map(test => ({ ...test, source: 'value = "<&>";\nvalue + 42;' }));
  const all = await load(registered);
  assert.equal(all.length, registered.length, 'Every registry entry has a rendered code block');
  for (let i = 0; i < registered.length; i++) {
    const test = registered[i], actual = all[i];
    assert.equal(actual.source, test.source, test.language + ': literal source survives the grammar');
    const canonical = catalog.aliases[test.language] || test.language;
    assert.equal(actual.state, canonical === 'plaintext' ? 'unsupported' : 'done', test.language + ': grammar reaches the adapter');
  }
  const highlighted = await load(samples);
  assert.equal(highlighted.length, samples.length);
  for (let i = 0; i < samples.length; i++) {
    const test = samples[i], actual = highlighted[i];
    assert.equal(actual.state, 'done', test.language + ': highlighting succeeds');
    assert.equal(actual.source, test.source, test.language + ': exact multiline source');
    if (test.token) assert.ok(actual.tokens.some(token => token.classes.split(/\s+/).includes('hljs-' + test.token) && token.text === test.text), test.language + ': expected token and text');
    if (test.multilineComment) assert.deepEqual(actual.comments, [true, true, false], 'Block comments retain token state across code rows');
    if (test.multilineString) assert.deepEqual(actual.strings, [true, true], 'Raw strings retain token state across code rows');
    results.push({ language: test.language, passed: true, actual });
  }
  assert.ok(!logs.some(log => log.type === 'exception' || log.type === 'console' && log.level === 'error'), JSON.stringify(logs));
  const out = path.join(root, 'artifacts/editor-code');
  fs.mkdirSync(out, { recursive: true });
  fs.writeFileSync(path.join(out, 'highlight.json'), JSON.stringify({ utc: new Date().toISOString(), bundleSha256, identity, registered: registered.length, results }, null, 2));
});
console.log('PASS all ' + catalog.languages.length + ' highlighter modules, ' + Object.keys(catalog.aliases).length + ' aliases and ' + samples.length + ' grammar/token/multiline samples');
