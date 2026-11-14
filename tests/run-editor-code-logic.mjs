import fs from 'node:fs';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const core = require('../shared/editor-core/editor-core.js');
const cases = JSON.parse(fs.readFileSync(new URL('./editor-code-language-cases.json', import.meta.url), 'utf8')).cases;
const failures = [];
for (const test of cases) {
  try {
    const start = test.markdown.indexOf('\n') + 1, end = test.markdown.lastIndexOf('\n');
    const result = core.code.edit({
      language: test.markdown.slice(3, start - 1), text: test.markdown.slice(start, end), anchor: test.anchor, focus: test.focus
    }, { key: test.key, shiftKey: test.shift, ctrlKey: test.ctrl }, { autoPair: test.autoPair !== false, indentSize: test.indentSize || 4 });
    assert.ok(result, 'Code key must produce an edit or caret result');
    assert.equal(test.markdown.slice(0, start) + result.text + test.markdown.slice(end), test.after, test.id + ': exact code without the highlighter');
    assert.equal(result.anchor, test.targetAnchor ?? test.target, test.id + ': anchor');
    assert.equal(result.focus, test.targetFocus ?? test.target, test.id + ': focus');
    assert.equal(result.changed, test.after !== test.markdown, test.id + ': transaction change');
  } catch (error) { failures.push({ id: test.id, error: error.message }); }
}
assert.equal(core.code.edit({ text: '', language: 'js', anchor: 0, focus: 0 }, { key: '(', isComposing: true }, { autoPair: true }), null, 'Composition owns its characters');
assert.equal(core.code.edit({ text: '', language: 'js', anchor: 0, focus: 0 }, { key: '(', keyCode: 229 }, { autoPair: true }), null, 'Legacy 229 composition owns its characters');
assert.equal(core.code.edit({ text: '', language: 'js', anchor: 0, focus: 0 }, { key: '(', ctrlKey: true }, { autoPair: true }), null, 'Shortcuts do not insert code');
if (failures.length) console.log(JSON.stringify(failures, null, 2));
assert.ok(cases.length && !failures.length, failures.length + '/' + cases.length + ' fallback code logic cases failed');
console.log('PASS ' + cases.length + ' code policies without the highlighter, plus composition and shortcut guards');
