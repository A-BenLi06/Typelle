// Run with Node; no application, browser, storage or native bridge is needed.
const core = require('./editor-core.js');
const original = 'if (ready) {';
const edit = core.code.edit({
  language: 'javascript', text: original,
  anchor: original.length, focus: original.length
}, { key: 'Enter' }, { indentSize: 2 });
if (!edit || edit.text !== original + '\n  ') throw new Error('Unexpected edit');
process.stdout.write(edit.text + '\n');
