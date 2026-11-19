import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { withBrowser, sleep } from './lib/browser-session.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
// The real page and dialog are exercised. Only the OS picker/write boundary is
// delayed, so event order and the precise bytes acknowledged by the host vary.
await withBrowser(root, async ({ send, evaluate, logs, baseUrl }) => {
  await send('Page.addScriptToEvaluateOnNewDocument', { source: `
    window.hostCalls = []; window.hostTarget = 'token-A';
    window.hostFiles = {'token-A':'initial', 'token-B':'content B'};
    window.offerTokens = {'open-B':'token-B', 'reopen-A':'token-A'};
    window.MarkdownStudioNativeHost = { notify(raw) {
      const request = JSON.parse(raw); hostCalls.push(request);
      if (/^saveMarkdown/.test(request.action) || request.action === 'openMarkdown') return;
      if (request.action === 'bindMarkdownFile' && request.payload.accepted) hostTarget = request.payload.token;
      if (request.action === 'completeDocumentOpen' && request.payload.accepted) hostTarget = offerTokens[request.payload.requestId];
      if (request.action === 'clearCurrentFile') hostTarget = '';
      const payload = request.action === 'readDocumentOpen' ? {markdown:hostFiles[offerTokens[request.payload.requestId]]} : {ready:true};
      queueMicrotask(() => MarkdownStudioUwp.receive({id:request.id,ok:true,payload}));
    }};
    window.reply = (request, payload, ok = true) => {
      if (ok && /^saveMarkdown/.test(request.action) && payload.complete) hostFiles[payload.token] = request.payload.markdown;
      MarkdownStudioUwp.receive({id:request.id,ok,payload,error:'Disk write failed'});
    };
  ` });
  await send('Page.navigate', { url: baseUrl + '/index.html?file-lifecycle=' + Date.now() });
  for (let n = 0; n < 100 && !await evaluate('!!window.__MarkdownStudioTest'); n++) await sleep(50);
  assert.ok(await evaluate('!!window.__MarkdownStudioTest'));
  await evaluate(`MarkdownStudioUwp.openFromNative('A.md', 'initial', 'token-A')`);
  const content = () => evaluate(`document.getElementById('markdownInput').value`);
  const dirty = () => evaluate(`__MarkdownStudioTest.isDirty()`);
  async function type(text) {
    await evaluate(`(() => { const source = document.getElementById('markdownInput'); source.value = ${JSON.stringify(text)}; source.dispatchEvent(new Event('input',{bubbles:true})); })()`);
  }
  async function choose(index) {
    assert.equal(await evaluate(`document.getElementById('dialogModal').classList.contains('hidden')`), false, 'Confirmation is visible');
    await evaluate(`document.querySelectorAll('#dialogActions button')[${index}].click()`);
  }
  async function startNew() { await evaluate(`void (window.transition = __MarkdownStudioTest.newDocument())`); }
  async function waitSave() {
    for (let n = 0; n < 50 && !await evaluate(`hostCalls.some(r => /^saveMarkdown/.test(r.action))`); n++) await sleep(10);
    assert.ok(await evaluate(`hostCalls.some(r => /^saveMarkdown/.test(r.action))`), 'Real file write requested');
  }
  async function reply(payload, ok = true) {
    await evaluate(`reply(hostCalls.filter(r => /^saveMarkdown/.test(r.action)).pop(), ${JSON.stringify(payload)}, ${ok})`);
  }
  const clear = () => evaluate('hostCalls = []');

  await type('snapshot A'); await clear(); await startNew(); await choose(0); await waitSave();
  assert.equal(await content(), 'snapshot A', 'New waits for file persistence');
  assert.equal(await evaluate(`hostCalls.find(r => r.action === 'saveMarkdown').payload.markdown`), 'snapshot A');
  await reply({ canceled: true });
  assert.equal(await evaluate('transition'), false, 'Canceled save blocks New');
  assert.equal(await content(), 'snapshot A'); assert.equal(await dirty(), true);

  await clear(); await startNew(); await choose(0); await waitSave();
  await reply({complete:false,fileName:'A.md',token:'token-A'});
  assert.equal(await evaluate('transition'), false, 'Incomplete write blocks New');
  assert.equal(await dirty(), true);
  await clear(); await startNew(); await choose(0); await waitSave(); await reply({},false);
  assert.equal(await evaluate('transition'), false, 'Write failure blocks New');
  assert.equal(await content(), 'snapshot A');

  await clear(); await startNew(); await choose(0); await waitSave();
  await type('snapshot A plus later input');
  await reply({complete:true,fileName:'A.md',token:'token-A'});
  assert.equal(await evaluate('transition'), false, 'Later input blocks destructive transition');
  assert.equal(await dirty(), true, 'Only acknowledged snapshot is persisted');
  assert.equal(await content(), 'snapshot A plus later input');

  await clear(); await startNew(); await choose(0); await waitSave();
  await reply({complete:true,fileName:'A.md',token:'token-A'});
  assert.equal(await evaluate('transition'), true, 'Successful save permits New');
  assert.equal(await content(), ''); assert.equal(await dirty(), false);
  assert.equal(await evaluate(`document.getElementById('undoBtn').disabled`), true, 'New starts an independent history');

  // Same bytes in a new document still have a different identity.
  await type('old document'); await clear();
  await evaluate(`document.getElementById('saveBtn').click()`); await waitSave();
  await startNew(); await choose(1); assert.equal(await evaluate('transition'), true);
  await type('new document');
  await reply({complete:true,fileName:'Old.md',token:'old-token'});
  assert.equal(await content(), 'new document'); assert.equal(await dirty(), true);
  assert.equal(await evaluate(`document.getElementById('docTitle').value`), 'Untitled', 'Stale Save As cannot rename the new document');
  assert.equal(await evaluate(`hostCalls.some(r => r.action === 'bindMarkdownFile' && r.payload.token === 'old-token')`), false);

  await startNew(); await choose(1); await evaluate('transition');
  await evaluate(`MarkdownStudioUwp.openFromNative('A.md', 'initial', 'token-A')`);
  await type('unsaved A'); await clear();
  await evaluate(`void (window.opening = MarkdownStudioUwp.openFromNative('B.md','content B','token-B','open-B'))`);
  assert.equal(await evaluate('hostTarget'), 'token-A', 'Offering B does not rebind A');
  await choose(2); assert.equal(await evaluate('opening'), false);
  assert.equal(await evaluate('hostTarget'), 'token-A', 'Cancel preserves the native target');
  assert.equal(await content(), 'unsaved A');
  await evaluate(`document.getElementById('saveBtn').click()`); await waitSave();
  assert.equal(await evaluate(`hostCalls.find(r => r.action === 'saveMarkdown').payload.token`), 'token-A', 'Save is addressed to the exact file token');
  await reply({complete:true,fileName:'A.md',token:'token-A'});

  await clear();
  await evaluate(`document.getElementById('exportMdBtn').click()`); await waitSave();
  await type('newer text queued during Save As');
  await evaluate(`document.getElementById('saveBtn').click()`);
  assert.equal(await evaluate(`hostCalls.filter(r => /^saveMarkdown/.test(r.action)).length`), 1, 'Writes are serialized');
  await reply({complete:true,fileName:'B.md',token:'token-B'});
  for (let n = 0; n < 50 && await evaluate(`hostCalls.filter(r => /^saveMarkdown/.test(r.action)).length`) < 2; n++) await sleep(10);
  assert.equal(await evaluate(`hostCalls.filter(r => /^saveMarkdown/.test(r.action))[1].action`), 'saveMarkdown');
  assert.equal(await evaluate(`hostCalls.filter(r => /^saveMarkdown/.test(r.action))[1].payload.token`), 'token-B', 'Queued Save follows the accepted Save As target');
  assert.equal(await evaluate(`hostCalls.filter(r => /^saveMarkdown/.test(r.action))[1].payload.markdown`), 'newer text queued during Save As');
  await reply({complete:true,fileName:'B.md',token:'token-B'});
  assert.equal(await dirty(), false);
  await evaluate(`MarkdownStudioUwp.openFromNative('A.md','initial','token-A')`);

  // Picker latency must not bypass changes entered after pressing Open.
  await clear(); await evaluate(`document.getElementById('importBtn').click()`);
  await type('typed while picker was pending');
  await evaluate(`reply(hostCalls.find(r => r.action === 'openMarkdown'), {fileName:'B.md',markdown:'content B',token:'token-B'})`);
  await choose(2); assert.equal(await content(), 'typed while picker was pending');
  assert.equal(await evaluate('hostTarget'), 'token-A');

  await evaluate(`window.backup = __MarkdownStudioTest.buildWorkspaceBackup(); void (window.backupImport = __MarkdownStudioTest.applyWorkspaceBackup(backup, 'test.json'))`);
  await choose(2); assert.equal(await evaluate('backupImport'), false, 'Backup import awaits its confirmation');
  assert.equal(await content(), 'typed while picker was pending');

  // Reloading the same file must use the bytes written by Save in the dialog.
  await clear();
  await evaluate(`void (window.opening = MarkdownStudioUwp.openFromNative('A.md', hostFiles['token-A'], 'token-A', 'reopen-A'))`);
  await choose(0); await waitSave(); await reply({complete:true,fileName:'A.md',token:'token-A'});
  assert.equal(await evaluate('opening'), true);
  assert.equal(await content(), 'typed while picker was pending', 'Saved bytes replace the stale pre-confirmation read');
  assert.equal(await dirty(), false);
  assert.equal(await evaluate(`document.getElementById('undoBtn').disabled`), true, 'Open starts an independent history');
  assert.ok(await evaluate(`hostCalls.some(r => r.action === 'readDocumentOpen')`), 'Accepted same-file open refreshes after Save');

  await type('body snapshot'); await clear();
  await evaluate(`document.getElementById('saveBtn').click()`); await waitSave();
  await evaluate(`const title = document.getElementById('docTitle'); title.value = 'Renamed while saving'; title.dispatchEvent(new Event('input',{bubbles:true}))`);
  await reply({complete:true,fileName:'A.md',token:'token-A'});
  assert.equal(await evaluate(`document.getElementById('docTitle').value`), 'Renamed while saving');
  assert.equal(await dirty(), true, 'A title edit during persistence remains dirty');

  await clear(); await evaluate(`document.getElementById('saveBtn').click()`); await waitSave();
  await evaluate(`__MarkdownStudioTest.applyDroppedFileParts([{fileName:'One.md',markdown:'one'},{fileName:'Two.md',markdown:'two'}])`);
  const merged = await content();
  await reply({complete:true,fileName:'A.md',token:'token-A'});
  assert.equal(await content(), merged, 'Merged drops reject the previous document save callback');
  assert.equal(await evaluate(`document.getElementById('docTitle').value`), 'Dropped files');

  await clear(); await evaluate(`document.getElementById('saveBtn').click()`); await waitSave();
  await reply({complete:true,fileName:'Saved.md',token:'saved-token'});
  await sleep(900);
  assert.equal(await evaluate(`document.getElementById('saveState').textContent`), 'Saved to file', 'An obsolete draft timer cannot overwrite the file result');
  await evaluate(`settingsAutosave.checked=false; settingsAutosave.dispatchEvent(new Event('change'))`);
  await type('autosave disabled');
  assert.equal(await evaluate(`document.getElementById('saveState').textContent`), 'Unsaved file changes', 'Disabled autosave cannot display a pending save');

  await clear(); await evaluate(`document.getElementById('saveBtn').click()`); await waitSave();
  await reply({complete:true,fileName:'Saved.md',token:'saved-token'});
  assert.equal(await dirty(), false);
  const unload = await evaluate(`(() => {
    document.querySelector('[data-mode="write"]').click();
    preview.querySelector('p').textContent = 'last visible edit';
    preview.dispatchEvent(new Event('input',{bubbles:true}));
    const event = new Event('beforeunload', {cancelable:true}); window.dispatchEvent(event);
    return {blocked:event.defaultPrevented,markdown:markdownInput.value,dirty:__MarkdownStudioTest.isDirty()};
  })()`);
  assert.deepEqual(unload, {blocked:true,markdown:'last visible edit',dirty:true}, 'Close checks the pending visible edit before deciding whether to prompt');
  assert.ok(!logs.some(log => log.type === 'exception' || log.type === 'console' && log.level === 'error'), JSON.stringify(logs));
  console.log('PASS file lifecycle: save/cancel/failure/incomplete, concurrent edits, stale callbacks, native open acceptance, picker latency and backup confirmation');
});
