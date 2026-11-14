import fs from 'node:fs';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const core = require('../shared/editor-core/editor-core.js');
const allCases = JSON.parse(fs.readFileSync(new URL('./editor-code-language-cases.json', import.meta.url), 'utf8')).cases;
const requested = process.env.EDITOR_CODE_LOGIC_CASE?.split(',').map(id => id.trim()) || [];
assert.ok(allCases.length && requested.every(id => id && allCases.some(test => test.id === id)), 'Empty or unknown code logic cases');
const cases = allCases.filter(test => !requested.length || requested.includes(test.id));
const failures = [];
const results = [];
for (const test of cases) {
  const record = { id: test.id, passed: false };
  try {
    const start = test.markdown.indexOf('\n') + 1, end = test.markdown.lastIndexOf('\n');
    const result = core.code.edit({
      language: test.markdown.slice(3, start - 1), text: test.markdown.slice(start, end), anchor: test.anchor, focus: test.focus
    }, { key: test.key, shiftKey: test.shift, ctrlKey: test.ctrl }, { autoPair: test.autoPair !== false, indentSize: test.indentSize || 4 });
    record.actual = result;
    assert.ok(result, 'Code key must produce an edit or caret result');
    assert.equal(test.markdown.slice(0, start) + result.text + test.markdown.slice(end), test.after, test.id + ': exact code without the highlighter');
    assert.equal(result.anchor, test.targetAnchor ?? test.target, test.id + ': anchor');
    assert.equal(result.focus, test.targetFocus ?? test.target, test.id + ': focus');
    assert.equal(result.changed, test.after !== test.markdown, test.id + ': transaction change');
    record.passed = true;
  } catch (error) { record.error = error.message; failures.push({ id: test.id, error: error.message }); }
  results.push(record);
}
assert.equal(core.code.edit({ text: '', language: 'js', anchor: 0, focus: 0 }, { key: '(', isComposing: true }, { autoPair: true }), null, 'Composition owns its characters');
assert.equal(core.code.edit({ text: '', language: 'js', anchor: 0, focus: 0 }, { key: '(', keyCode: 229 }, { autoPair: true }), null, 'Legacy 229 composition owns its characters');
assert.equal(core.code.edit({ text: '', language: 'js', anchor: 0, focus: 0 }, { key: '(', ctrlKey: true }, { autoPair: true }), null, 'Shortcuts do not insert code');
const out = new URL('../artifacts/editor-code/', import.meta.url);
fs.mkdirSync(out, { recursive: true });
fs.writeFileSync(new URL('logic.json', out), JSON.stringify({ utc: new Date().toISOString(), results }, null, 2));
if (failures.length) console.log(JSON.stringify(failures, null, 2));
assert.ok(cases.length && !failures.length, failures.length + '/' + cases.length + ' fallback code logic cases failed');
console.log('PASS ' + cases.length + ' code policies without the highlighter, plus composition and shortcut guards');
