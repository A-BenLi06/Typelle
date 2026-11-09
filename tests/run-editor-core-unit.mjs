import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { assertEditor } from './lib/editor-assertions.mjs';
const require = createRequire(import.meta.url);
const core = require('../shared/editor-core/editor-core.js');
let value = 'initial', commits = [], boundaries = [], flushes = 0;
const listeners = {};
const root = {
  ownerDocument: { defaultView: { getSelection: () => null } },
  addEventListener(type, handler) { listeners[type] = handler; },
  removeEventListener(type) { delete listeners[type]; }
};
const editor = core.create({ root, sourceAdapter: {
  read: () => value, beforeEdit: reason => boundaries.push(reason), flush: () => flushes++
}, onCommit: (snapshot, reason) => commits.push({ snapshot, reason }) });
assert.equal(editor.snapshot().markdown, 'initial');
editor.dispatch('replace', () => { value = 'edited'; });
assert.equal(editor.snapshot().version, 1); assert.equal(commits.length, 1);
editor.flush(); assert.equal(commits.length, 1, 'Unchanged content cannot create another transaction');
listeners.compositionstart({}); value = 'edited candidate';
assert.equal(editor.dispatch('enter', () => { throw new Error('Must not execute'); }), false);
assert.equal(editor.flush('timer'), false); assert.equal(editor.isComposing(), true);
let suppressed = false;
listeners.keydown({ keyCode: 229, stopImmediatePropagation() { suppressed = true; } });
assert.ok(suppressed);
listeners.compositionend({ data: 'candidate' });
assert.equal(editor.isComposing(), true, 'Final input remains pending until the composition boundary');
await new Promise(resolve => setTimeout(resolve, 5));
assert.equal(editor.isComposing(), false); assert.equal(commits.length, 2, 'One composition produces one commit');
assert.equal(commits[1].reason, 'composition');
listeners.compositionstart({}); listeners.compositionend({ data: '' });
await new Promise(resolve => setTimeout(resolve, 5));
assert.equal(commits.length, 2, 'Cancelled composition does not add history');
listeners.compositionstart({}); value = 'old document finalized';
listeners.compositionend({ data: 'finalized' }); editor.adopt('second-document'); value = 'new document';
await new Promise(resolve => setTimeout(resolve, 5));
assert.equal(commits.at(-1).snapshot.documentId, 'document', 'Pending commit belongs to the original document');
assert.equal(editor.snapshot().documentId, 'second-document');
editor.dispose(); assert.deepEqual(Object.keys(listeners), []);
assert.equal(editor.dispatch('disposed', () => { throw new Error('Must not execute'); }), false);
assert.ok(boundaries.includes('composition') && flushes > 0);
const expected = { markdown: 'text', anchor: { index: 0, offset: 3 }, focus: { index: 0, offset: 3 } };
assertEditor(expected, expected, 'positive control');
assert.throws(() => assertEditor({ ...expected, markdown: 'wrong' }, expected, 'negative text'));
assert.throws(() => assertEditor({ ...expected, anchor: { index: 0, offset: 4 } }, expected, 'negative caret'));
console.log('PASS editor core: transaction deduplication, composition boundaries/cancellation, 229 fallback, document switch, disposal and negative text/caret controls');
