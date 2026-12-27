import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { withBrowser, sleep } from './lib/browser-session.mjs';

// Simulate only the OS window boundary. Both editors share one storage origin.
await withBrowser(fileURLToPath(new URL('../', import.meta.url)), async ({ send, evaluate, baseUrl, logs }) => {
  await send('Page.addScriptToEvaluateOnNewDocument', { source: `
    window.calls = [];
    window.MarkdownStudioNativeHost = { notify(raw) {
      const request = JSON.parse(raw);
      calls.push(request);
      let payload = { ready: true };
      if (request.action === 'openMarkdown' || request.action === 'openRecentMarkdown')
        payload = window.cancelOpen ? { canceled: true } : { openedInWindow: true };
      if (request.action === 'readDocumentOpen') payload = { markdown: 'disk B' };
      queueMicrotask(() => MarkdownStudioUwp.receive({ id: request.id, ok: true, payload }));
    }};
  ` });
  await send('Page.navigate', { url: baseUrl + '/index.html?multiWindow=1' });
  for (let i = 0; i < 150 && !await evaluate('!!window.__MarkdownStudioTest'); i++) await sleep(50);
  const id = '0123456789abcdef0123456789abcdef';
  const key = 'typora-markdown-studio:v1';
  const draft = key + ':window:' + id;
  await evaluate(`MarkdownStudioUwp.openFromNative('A.md','disk A','token-A')`);
  await evaluate(`window.edit = (w, text) => {
    w.markdownInput.value = text;
    w.markdownInput.dispatchEvent(new w.Event('input', {bubbles:true}));
    w.MarkdownStudioUwp.saveForSuspension();
  }; edit(window,'unsaved A');`);
  await evaluate(`(async () => {
    await __MarkdownStudioTest.newDocument();
    importBtn.click();
    document.querySelector('[data-recent-index]').click();
    window.cancelOpen = true;
    importBtn.click();
  })()`);
  assert.equal(await evaluate('calls.filter(c => c.action === "newDocumentWindow").length'), 1);
  assert.equal(await evaluate('calls.filter(c => c.action === "openMarkdown").length'), 2);
  assert.deepEqual(await evaluate('calls.find(c => c.action === "openRecentMarkdown").payload'),
    { token: 'token-A', newWindow: true });
  assert.equal(await evaluate('markdownInput.value'), 'unsaved A');
  assert.ok(await evaluate('__MarkdownStudioTest.isDirty() && dialogModal.classList.contains("hidden")'));
  await evaluate(`new Promise(resolve => {
    const frame = document.createElement('iframe');
    frame.onload = () => { window.second = frame.contentWindow; resolve(true); };
    frame.src = '/index.html?multiWindow=1&documentWindow=${id}';
    document.body.appendChild(frame);
  })`);
  assert.equal(await evaluate('second.markdownInput.value'), '');
  await evaluate(`second.MarkdownStudioUwp.openFromNative('B.md','','token-B','offer-B')`);
  assert.equal(await evaluate('second.markdownInput.value'), 'disk B');
  assert.equal(await evaluate(`localStorage.getItem('${draft}')`), null);
  await evaluate(`edit(second,'unsaved B'); edit(window,'later A')`);
  assert.equal(await evaluate(`JSON.parse(localStorage.getItem('${draft}')).markdown`), 'unsaved B');
  assert.equal(await evaluate(`JSON.parse(localStorage.getItem('${key}')).markdown`), 'later A');
  assert.equal(await evaluate(`JSON.parse(localStorage.getItem('${draft}')).reloadFileToken`), 'token-B');
  assert.equal(await evaluate(`JSON.parse(localStorage.getItem('${key}')).reloadFileToken`), 'token-A');
  await evaluate('MarkdownStudioUwp.bridgeReadyCheck()');
  await evaluate('MarkdownStudioUwp.bridgeReadyCheck()');
  assert.deepEqual(await evaluate('calls.filter(c => c.payload.draftId).map(c => c.payload.draftId)'), [id]);
  await evaluate(`edit(second,'disk B')`);
  assert.equal(await evaluate(`localStorage.getItem('${draft}')`), null);
  assert.ok(!logs.some(log => log.type === 'exception'), JSON.stringify(logs));
  console.log('PASS document windows: new, picker, recent, cancellation, independent drafts and bindings, recovery and cleanup');
});
