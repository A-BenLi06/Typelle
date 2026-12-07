import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const directory = path.join(root, 'shared/editor-core');
const standalone = fs.mkdtempSync(path.join(os.tmpdir(), 'zenmd-core-'));
if (path.dirname(path.resolve(standalone)) !== path.resolve(os.tmpdir()) || !path.basename(standalone).startsWith('zenmd-core-')) throw new Error('Unexpected scratch directory');
try {
  // Consume only this package from outside either product, without global DOM,
  // application modules, localStorage or a UWP bridge.
  fs.cpSync(directory, standalone, { recursive: true });
  const core = createRequire(import.meta.url)(standalone);
  const metadata = JSON.parse(fs.readFileSync(path.join(standalone, 'package.json'), 'utf8'));
  assert.equal(metadata.displayName, 'Plume');
  assert.equal(core.displayName, metadata.displayName);
  assert.equal(core.version, metadata.version);
  assert.equal(core.code.language('js'), 'javascript');
  const paired = core.code.edit({ language: 'javascript', text: '', anchor: 0, focus: 0 }, { key: '(' }, { autoPair: true });
  assert.deepEqual(paired, { changed: true, text: '()', anchor: 1, focus: 1 });

  const browser = vm.createContext({ setTimeout, clearTimeout, WeakMap, console });
  vm.runInContext(fs.readFileSync(path.join(standalone, 'code-language-catalog.js'), 'utf8'), browser);
  vm.runInContext(fs.readFileSync(path.join(standalone, 'editor-core.js'), 'utf8'), browser);
  assert.deepEqual(Object.keys(browser).filter(key => !['setTimeout', 'clearTimeout', 'WeakMap', 'console'].includes(key)).sort(), ['EditorCodeLanguages', 'EditorCore']);
  assert.equal(browser.EditorCore.displayName, metadata.displayName);
  assert.equal(browser.EditorCore.code.language('py'), 'python');

  function consumer(id, initial) {
    let markdown = initial;
    const events = new Map(), commits = [];
    const root = {
      ownerDocument: { defaultView: { getSelection: () => null } },
      addEventListener(type, fn) { const list = events.get(type) || []; list.push(fn); events.set(type, list); },
      removeEventListener(type, fn) { const list = (events.get(type) || []).filter(value => value !== fn); if (list.length) events.set(type, list); else events.delete(type); }
    };
    const editor = core.create({ root, documentId: id, sourceAdapter: { read: () => markdown }, onCommit: value => commits.push(value) });
    return { editor, events, commits, write(value) { markdown = value; } };
  }
  const zenmd = consumer('zenmd:document', '# ZenMD'), obsidian = consumer('obsidian:vault/note', '# Note');
  zenmd.editor.dispatch('edit', () => zenmd.write('# ZenMD edited'));
  assert.equal(zenmd.commits.length, 1);
  assert.equal(obsidian.commits.length, 0);
  assert.equal(obsidian.editor.snapshot().markdown, '# Note');
  for (const fn of obsidian.events.get('compositionstart')) fn({});
  assert.equal(obsidian.editor.isComposing(), true);
  assert.equal(zenmd.editor.isComposing(), false);
  zenmd.editor.dispose();
  assert.equal(zenmd.events.size, 0);
  assert.ok(obsidian.events.size > 0);
  for (const fn of obsidian.events.get('compositionend')) fn({ data: '' });
  await new Promise(resolve => setTimeout(resolve, 5));
  obsidian.editor.dispatch('edit', () => obsidian.write('# Independent note'));
  assert.equal(obsidian.commits.length, 1);
  assert.equal(obsidian.editor.snapshot().documentId, 'obsidian:vault/note');
  obsidian.editor.dispose();
  assert.equal(obsidian.events.size, 0);
  console.log('PASS standalone Plume: package-only CommonJS/browser loading, pure edits, separate document/IME/commit/disposal state');
} finally {
  fs.rmSync(standalone, { recursive: true, force: true });
}
