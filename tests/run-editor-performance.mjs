import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {withBrowser, sleep} from './lib/browser-session.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let result;
const baseline = process.env.EDITOR_PERF_BASELINE;
const baselineCore = baseline ? execFileSync('git',['show',baseline + ':shared/editor-core/editor-core.js'],{cwd:root,encoding:'utf8',windowsHide:true}) : null;
await withBrowser(root, async ({send, evaluate, baseUrl}) => {
  await send('Page.navigate',{url:baseUrl + '/tests/editor-selection.html'});
  for (let i=0;i<100;i++) {if (await evaluate('!!window.EditorCore')) break; await sleep(50);}
  if (baselineCore) await evaluate(baselineCore);
  result = await evaluate(`(() => {
    const root = document.createElement('div'); document.body.appendChild(root);
    const blocks = [], source = [], count = 1000; let position = 0, calls = 0;
    for (let i = 0; i < count; i++) {
      const text = 'Paragraph ' + i + ': ' + 'unchanged words '.repeat(12);
      const paragraph = document.createElement('p'); paragraph.textContent = text; root.appendChild(paragraph);
      const raw = i === 0 ? text.replace('Paragraph', '__Paragraph__') : text;
      let separator = i + 1 < count ? '\\n\\n' : '\\n';
      if (i === 0) separator += '[ref]: /reference\\n\\n';
      blocks.push({sourceStart:position,sourceEnd:position + raw.length,rendered:text});
      source.push(raw + separator); position += raw.length + separator.length;
    }
    const markdown = source.join('');
    const projection = EditorCore.source.createProjection(root,markdown,blocks,node => {
      calls++;
      // Exercise a DOM-backed block serializer; timing a textContent getter
      // alone would omit the parsing work that the adapters actually perform.
      return typeof node === 'string' ? node : new DOMParser().parseFromString(node.outerHTML,'text/html').body.textContent;
    });
    if (!projection) throw new Error('Missing performance projection');
    calls = 0; root.lastChild.firstChild.appendData('X');
    const start = performance.now(), edited = projection.patch(markdown), elapsedMs = performance.now() - start;
    const editCalls = calls; calls = 0;
    const same = projection.patch(edited), unchangedCalls = calls; calls = 0;
    root.firstChild.setAttribute('data-editor-node','selection-only');
    const decoration = projection.patch(edited), decorationCalls = calls;
    const middleIndex = Math.floor(count / 2), splitOffset = ('Paragraph ' + middleIndex + ': unchanged').length;
    const left = root.children[middleIndex], right = document.createElement('p');
    right.appendChild(left.firstChild.splitText(splitOffset));
    root.insertBefore(right, left.nextSibling);
    calls = 0;
    const splitStarted = performance.now(), split = projection.patch(edited), splitMs = performance.now() - splitStarted;
    const splitCalls = calls;
    const sourceOffset = blocks[middleIndex].sourceStart + splitOffset;
    const splitExact = split === edited.slice(0, sourceOffset) + '\\n\\n' + edited.slice(sourceOffset);
    const splitDisposed = projection.isDisposed?.();
    if (projection.dispose) projection.dispose();
    root.remove();
    return {paragraphs:count,characters:markdown.length,elapsedMs,editCalls,unchangedCalls,decorationCalls,
      exact:edited === markdown.slice(0, -1) + 'X\\n',unchanged:same === edited,decorationUnchanged:decoration === edited,
      splitCalls,splitMs,splitExact,splitDisposed};
  })()`);
  if (!baseline) result.invalidationChecks = await evaluate(`(async () => {
    const root = document.createElement('div'); document.body.appendChild(root);
    const source = 'before\\n\\n- [ ] task\\n\\n__after__';
    const checkedSource = 'before\\n\\n- [x] task\\n\\n__after__';
    const blocks = [
      {sourceStart:0,sourceEnd:6,rendered:'before'},
      {sourceStart:8,sourceEnd:18,rendered:'- [ ] task'},
      {sourceStart:20,sourceEnd:29,rendered:'after'}
    ];
    const checks = []; let calls = 0;
    function check(value, message) { if (!value) throw new Error(message); checks.push(message); }
    function reset() { root.innerHTML = '<p>before</p><ul><li><input type="checkbox"> task</li></ul><p>after</p>'; }
    function serialize(node) {
      calls++;
      if (typeof node === 'string') return node;
      const checkbox = node.querySelector('input');
      return checkbox ? '- [' + (checkbox.checked ? 'x' : ' ') + '] task' : node.textContent;
    }
    function create() { return EditorCore.source.createProjection(root,source,blocks,serialize); }
    reset(); let projection = create();
    check(!!projection, 'Create a projection with noncanonical untouched source');
    root.querySelector('input').checked = true; calls = 0;
    check(projection.patch(source) === checkedSource, 'Observe checkbox property changes without an attribute mutation');
    check(calls === 1, 'Serialize only the changed checkbox block');
    root.querySelector('input').checked = false; calls = 0;
    check(projection.patch(checkedSource) === source, 'Observe a successive checkbox toggle');
    check(calls === 1, 'Refresh checkbox state after a commit');
    calls = 0;
    check(projection.patch(source) === source && calls === 0, 'Do not rescan the serializer after an unchanged checkbox');
    root.firstChild.firstChild.data = 'earlier'; calls = 0;
    const firstEdit = 'earlier\\n\\n- [ ] task\\n\\n__after__';
    check(projection.patch(source) === firstEdit && calls === 1, 'Patch a text mutation and retain untouched source spelling');
    root.lastChild.firstChild.data = 'later'; calls = 0;
    const secondEdit = 'earlier\\n\\n- [ ] task\\n\\nlater';
    check(projection.patch(firstEdit) === secondEdit && calls === 1, 'Shift later source intervals after a preceding edit');
    root.firstChild.classList.add('presentation'); calls = 0;
    check(projection.patch(secondEdit) === secondEdit && calls === 1, 'A presentation change does not rewrite source');
    calls = 0;
    check(projection.patch(secondEdit) === secondEdit && calls === 0, 'Clear a dirty block even when its serialized text is unchanged');
    root.replaceChild(root.lastChild.cloneNode(true),root.lastChild);
    check(projection.patch(secondEdit) === secondEdit, 'Splice an equivalent replacement without changing source');
    check(projection.isDisposed(), 'A structural splice releases intervals for rebinding');
    check(projection.patch(secondEdit) === null, 'Disposed projections cannot patch');
    reset(); projection = create(); const replacement = create();
    check(projection.patch(source) === null, 'Replacing a projection disposes the previous observer');
    check(replacement.patch(source) === source, 'A replacement projection owns the current document');
    root.appendChild(document.createElement('p'));
    check(replacement.patch(source) === source, 'An empty insertion boundary preserves exact source');
    root.lastChild.textContent = 'inserted';
    check(replacement.patch(source) === source + '\\n\\ninserted', 'Append content while preserving untouched source spelling and separators');
    replacement.dispose();
    reset(); projection = create();
    root.querySelector('input').checked = true;
    const inserted = document.createElement('p'); inserted.textContent = 'new block'; root.insertBefore(inserted, root.lastChild);
    const insertedSource = checkedSource.replace('__after__', 'new block\\n\\n__after__');
    check(projection.patch(source) === insertedSource, 'A structural insertion observes checkbox property changes in surviving nodes');
    reset(); projection = create();
    const reattached = root.lastChild;
    reattached.remove();
    await Promise.resolve(); // Deliver the removal before changing the detached node.
    reattached.firstChild.data = 'changed while detached';
    root.appendChild(reattached);
    root.appendChild(inserted);
    check(projection.patch(source) === 'before\\n\\n- [ ] task\\n\\nchanged while detached\\n\\nnew block', 'A structural splice rereads a reattached node edited outside the observed tree');
    reset(); projection = create();
    check(EditorCore.source.createProjection(root,source,[],serialize) === null, 'Reject an invalid replacement projection');
    check(projection.patch(source) === null, 'An invalid replacement cannot leave a stale active projection');
    const nativeObserver = window.MutationObserver;
    try {
      window.MutationObserver = undefined; projection = create();
      root.lastChild.textContent = 'fallback';
      const observerlessSource = 'before\\n\\n- [ ] task\\n\\nfallback';
      check(projection.patch(source) === observerlessSource, 'Retain exact behavior without MutationObserver');
      root.lastChild.textContent = 'split fallback'; root.appendChild(inserted);
      check(projection.patch(observerlessSource) === 'before\\n\\n- [ ] task\\n\\nsplit fallback\\n\\nnew block', 'A structural splice rereads surviving nodes without MutationObserver');
    } finally { window.MutationObserver = nativeObserver; if (projection) projection.dispose(); }
    reset();
    const editor = EditorCore.create({root,sourceAdapter:{read:() => source}});
    projection = create(); editor.dispose();
    check(projection.patch(source) === null, 'Disposing the editor also disposes its source projection');
    const auxiliarySource = source + '\\n\\n[^note]: original';
    const options = {isAuxiliary:node => node.hasAttribute('data-generated')};
    function withAuxiliary(content = 'note') {
      reset(); const section = document.createElement('section'); section.setAttribute('data-generated','true');
      section.innerHTML = content; root.appendChild(section);
      return EditorCore.source.createProjection(root,auxiliarySource,blocks,serialize,options);
    }
    projection = withAuxiliary();
    check(!!projection, 'Bind mapped blocks alongside generated auxiliary content');
    calls = 0;
    check(projection.patch(auxiliarySource) === auxiliarySource && calls === 0, 'Preserve exact no-op source with auxiliary content');
    root.firstChild.firstChild.data = 'earlier'; calls = 0;
    const auxiliaryEdit = 'earlier\\n\\n- [ ] task\\n\\n__after__\\n\\n[^note]: original';
    check(projection.patch(auxiliarySource) === auxiliaryEdit && calls === 1, 'Patch a mapped block without rewriting unchanged auxiliary definitions');
    root.lastChild.firstChild.data = 'changed';
    check(projection.patch(auxiliaryEdit) === null, 'Changed auxiliary content must request full serialization');
    projection = withAuxiliary(); root.replaceChild(root.lastChild.cloneNode(true),root.lastChild);
    check(projection.patch(auxiliarySource) === null, 'Replaced auxiliary identities invalidate the projection');
    projection = withAuxiliary(); root.lastChild.remove();
    check(projection.patch(auxiliarySource) === null, 'Removed auxiliary content invalidates the projection');
    projection = withAuxiliary(); root.appendChild(root.lastChild.cloneNode(true));
    check(projection.patch(auxiliarySource) === null, 'New auxiliary content invalidates the projection');
    projection = withAuxiliary('<input type="checkbox"> task'); root.lastChild.querySelector('input').checked = true;
    check(projection.patch(auxiliarySource) === null, 'Auxiliary checkbox property changes cannot be ignored');
    projection.dispose();
    root.remove(); return checks;
  })()`);
  if (!baseline) result.writeRefresh = await verifyWriteRefresh({send, evaluate, baseUrl});
});
fs.mkdirSync(path.join(root,'artifacts/editor-performance'),{recursive:true});
fs.writeFileSync(path.join(root,'artifacts/editor-performance/projection' + (baseline ? '-baseline' : '') + '.json'),JSON.stringify({utc:new Date().toISOString(),baseline:baseline || null,...result},null,2));
console.log(JSON.stringify(result));
if (baseline) {
  console.log('BASELINE ' + baseline + ': diagnostic measurement, not an acceptance pass');
} else {
assert.ok(result.exact && result.unchanged && result.decorationUnchanged,'Source must survive edit/no-op/selection-only changes exactly');
assert.equal(result.editCalls,1,'An isolated edit must serialize only the affected paragraph');
assert.equal(result.unchangedCalls,0,'An unchanged projection must not serialize the document again');
assert.equal(result.decorationCalls,0,'Selection metadata must not invalidate source');
assert.ok(result.splitExact && result.splitDisposed, 'Splitting a paragraph preserves untouched source and releases the old projection');
assert.equal(result.splitCalls,2,'A paragraph split serializes only the edited and inserted paragraphs, once each');
console.log('PASS source projection work scales with edited blocks (timings are diagnostic, not a host speed threshold)');
console.log('PASS ' + result.invalidationChecks.length + ' source invalidation and lifecycle checks');
}


async function verifyWriteRefresh({send, evaluate, baseUrl}) {
  const paragraphs = Array.from({length:1000}, (_, index) =>
    'Paragraph ' + index + ': ' + 'unchanged words '.repeat(10).trimEnd());
  const markdown = '# Large document\n\n' + paragraphs.join('\n\n');
  const splitIndex = 600;
  const splitOffset = ('Paragraph ' + splitIndex + ': unchanged w').length;
  const sourceOffset = markdown.indexOf(paragraphs[splitIndex]) + splitOffset;
  const expected = markdown.slice(0, sourceOffset) + '\n\n' + markdown.slice(sourceOffset);

  await send('Page.navigate', {url:baseUrl + '/index.html?write-refresh=' + Date.now()});
  for (let attempt = 0; attempt < 100 && !await evaluate('!!window.__MarkdownStudioTest'); attempt++) await sleep(50);
  assert.ok(await evaluate('!!window.__MarkdownStudioTest'), 'Editor initialized for the Write-mode probe');
  await evaluate(`(() => {
    const source = document.getElementById('markdownInput');
    const autosave = document.getElementById('settingsAutosave');
    autosave.checked = false;
    autosave.dispatchEvent(new Event('change', {bubbles:true}));
    source.value = ${JSON.stringify(markdown)};
    source.dispatchEvent(new Event('input', {bubbles:true}));
    document.querySelector('.statusbar [data-mode="write"]').click();
    const preview = document.getElementById('preview');
    const targets = ['outlinePanel', 'blocksPanel', 'metaPanel', 'referencePanel', 'recentPanel', 'preview'];
    window.writeReplacements = Object.fromEntries(targets.map(id => [id, 0]));
    const html = Object.getOwnPropertyDescriptor(Element.prototype, 'innerHTML');
    for (const id of targets) {
      const target = document.getElementById(id);
      Object.defineProperty(target, 'innerHTML', {
        get() { return html.get.call(this); },
        set(value) { writeReplacements[id]++; html.set.call(this, value); }
      });
    }
    preview.focus();
    const text = preview.querySelectorAll('p')[${splitIndex}].firstChild;
    getSelection().setBaseAndExtent(text, ${splitOffset}, text, ${splitOffset});
  })()`);
  await evaluate('new Promise(resolve => requestAnimationFrame(() => setTimeout(resolve, 0)))');
  await send('Input.dispatchKeyEvent', {type:'keyDown', key:'Enter', code:'Enter', windowsVirtualKeyCode:13, text:'\r'});
  await send('Input.dispatchKeyEvent', {type:'keyUp', key:'Enter', code:'Enter', windowsVirtualKeyCode:13});
  const write = await evaluate(`({
    replacements:writeReplacements,
    markdown:document.getElementById('markdownInput').value,
    blocks:document.getElementById('blocksPanel').querySelectorAll('.block-item').length,
    dirty:window.__MarkdownStudioTest.isDirty(),
    canUndo:!document.getElementById('undoBtn').disabled
  })`);
  assert.equal(write.markdown, expected, 'A real Write-mode Enter commits the exact split source');
  assert.equal(write.blocks, paragraphs.length + 2, 'The rendered block index reflects the split immediately');
  assert.ok(write.dirty && write.canUndo, 'Dirty state and undo are available immediately');
  assert.deepEqual(write.replacements, {
    outlinePanel:1, blocksPanel:1, metaPanel:1, referencePanel:1, recentPanel:0, preview:0,
  }, 'A visual split refreshes derived panels once and keeps Recent and the preview DOM intact');
  return write.replacements;
}
