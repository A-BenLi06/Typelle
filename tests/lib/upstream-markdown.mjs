import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import assert from 'node:assert/strict';

export const digest = bytes => crypto.createHash('sha256').update(bytes).digest('hex');
const lf = text => text.replace(/\r\n?/g, '\n');
const terminated = lines => lines.length ? lines.join('\n') + '\n' : '';

export function parseSource(file, bytes) {
  const text = lf(bytes.toString('utf8'));
  const base = { suite: file.suite, file: file.path, url: file.url, revision: file.revision };
  if (file.suite === 'commonmark') {
    const examples = JSON.parse(text);
    assert.equal(examples.length, 652, 'CommonMark 0.31.2 example count');
    return examples.map(test => ({ ...base, id: `commonmark/${test.example}`, section: test.section, line: test.start_line,
      markdown: test.markdown, html: test.html, profile: 'CommonMark 0.31.2' }));
  }
  if (file.suite === 'obsidian' || file.suite === 'pandoc') {
    return [{ ...base, id: `${file.suite}/${path.basename(file.path)}`, section: path.basename(file.path), markdown: text, html: null,
      profile: file.suite === 'obsidian' ? 'Obsidian Sandbox document; linked vault/media not bundled' : 'Pandoc document; extensions are exploratory' }];
  }
  const lines = text.split('\n'), cases = [];
  let section = path.basename(file.path), i = 0;
  while (i < lines.length) {
    const opener = file.suite === 'gfm' ? /^(`{32,}) example(?:\s.*)?$/.exec(lines[i]) : lines[i] === '.';
    if (!opener) {
      if (file.suite === 'gfm' && /^#{1,6} /.test(lines[i])) section = lines[i].replace(/^#+ /, '');
      i++; continue;
    }
    const line = i + 1, close = file.suite === 'gfm' ? opener[1] : '.';
    const first = ++i;
    while (i < lines.length && lines[i] !== '.') i++;
    assert.ok(i < lines.length, `${file.path}:${line}: missing Markdown separator`);
    let markdown = file.suite === 'markdownit' ? lines.slice(first, i).join('\n') : terminated(lines.slice(first, i));
    if (file.suite === 'markdownit' && markdown) markdown += '\n';
    const second = ++i;
    while (i < lines.length && lines[i] !== close) i++;
    assert.ok(i < lines.length, `${file.path}:${line}: missing example terminator`);
    let html = file.suite === 'markdownit' ? lines.slice(second, i).join('\n') : terminated(lines.slice(second, i));
    if (file.suite === 'markdownit' && html) html += '\n';
    i++;
    // The cmark spec format represents tabs with arrows; markdown-it's own
    // dot-delimited loader preserves literal input and appends a final LF.
    if (file.suite === 'gfm') { markdown = markdown.replace(/→/g, '\t'); html = html.replace(/→/g, '\t'); }
    cases.push({ ...base, id: `${file.suite}/${path.basename(file.path, '.txt')}/${cases.length + 1}`,
      line, section, markdown, html, profile: file.suite === 'gfm' ? 'cmark-gfm extensions' : 'markdown-it html/linkify/typographer enabled; no language class prefix' });
  }
  assert.ok(cases.length, `${file.path}: zero imported examples`);
  return cases;
}

export function loadCorpus(root) {
  const manifest = JSON.parse(fs.readFileSync(path.join(root, 'tests/upstream-markdown-sources.json'), 'utf8'));
  assert.equal(manifest.schemaVersion, 1);
  const cases = manifest.files.flatMap(file => {
    const bytes = fs.readFileSync(path.join(root, 'artifacts/upstream-markdown/sources', file.suite, file.path));
    assert.equal(digest(bytes), file.sha256, `Source hash mismatch: ${file.suite}/${file.path}`);
    const examples = parseSource(file, bytes);
    assert.equal(examples.length, file.cases, `Source case count mismatch: ${file.path}`);
    return examples;
  });
  assert.ok(cases.length && new Set(cases.map(test => test.id)).size === cases.length, 'Empty or duplicate upstream cases');
  return { manifest, cases };
}
