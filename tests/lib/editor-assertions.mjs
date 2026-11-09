import assert from 'node:assert/strict';
export function assertEditor(actual, expected, label) {
  assert.equal(actual.markdown, expected.markdown, `${label}: full Markdown`);
  assert.deepEqual(actual.anchor, expected.anchor, `${label}: anchor`);
  assert.deepEqual(actual.focus, expected.focus, `${label}: focus`);
}
