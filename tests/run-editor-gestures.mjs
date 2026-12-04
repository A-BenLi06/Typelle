import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { sleep, withBrowser } from './lib/browser-session.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const viewport = { width: 450, height: 780, deviceScaleFactor: 1, mobile: true };
const center = { x: 225, y: 250 };
const markdown = Array.from({ length: 50 }, (_, index) => 'Paragraph ' + index + ' with enough text to make the document scroll.').join('\n\n');

const result = await withBrowser(root, async ({ send, evaluate, logs, baseUrl }) => {
  async function waitFor(expression, message) {
    for (let attempt = 0; attempt < 50; attempt++) {
      if (await evaluate(expression)) return;
      await sleep(25);
    }
    assert.fail(message);
  }
  await send('Emulation.setDeviceMetricsOverride', viewport);
  await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 2 });
  await send('Page.navigate', { url: baseUrl + '/index.html' });
  await waitFor('!!window.__MarkdownStudioTest', 'Editor did not initialize');
  await evaluate(`(() => {
    document.querySelector('button[data-mode="read"]').click();
    const input = document.getElementById('markdownInput');
    input.value = ${JSON.stringify(markdown)};
    input.dispatchEvent(new Event('input', { bubbles: true }));
    window.gestureInputs = { fingers: 0, wheel: null };
    window.addEventListener('wheel', event => { gestureInputs.wheel = event; }, true);
    window.addEventListener('touchstart', event => {
      gestureInputs.fingers = Math.max(gestureInputs.fingers, event.touches.length);
    }, { passive: true });
  })()`);
  await waitFor('document.querySelectorAll("#preview p").length >= 50', 'The test document did not render');
  await sleep(100);

  async function pinch(spans) {
    const points = span => [
      { x: center.x - span, y: center.y, id: 0 },
      { x: center.x + span, y: center.y, id: 1 }
    ];
    await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: points(spans[0]) });
    for (const span of spans.slice(1)) {
      await send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: points(span) });
    }
    await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await sleep(100);
  }

  const spread = [40, 53, 68, 81, 95, 106, 120, 135];
  const initialScale = await evaluate('visualViewport.scale');
  await pinch(spread);
  const pinchScale = await evaluate('visualViewport.scale');
  assert.equal(await evaluate('gestureInputs.fingers'), 2, 'Both touch points must reach the app');
  assert.equal(pinchScale, initialScale, 'A two-finger pinch must keep the reading viewport scale');

  await send('Emulation.setPageScaleFactor', { pageScaleFactor: 1.5 });
  await waitFor('visualViewport.scale === 1.5', 'The zoom-out starting scale was not applied');
  await pinch(spread.slice().reverse());
  const pinchInScale = await evaluate('visualViewport.scale');
  assert.equal(pinchInScale, 1.5, 'Pinch in must keep the reading viewport scale');
  await send('Emulation.setPageScaleFactor', { pageScaleFactor: initialScale });
  await waitFor('visualViewport.scale === ' + initialScale, 'The viewport scale did not reset');

  // Verify the actual input can zoom this same page when the policy is removed.
  await evaluate("document.documentElement.style.touchAction = document.body.style.touchAction = 'auto'");
  await pinch(spread);
  const controlScale = await evaluate('visualViewport.scale');
  assert.ok(controlScale > initialScale, 'Positive control must zoom the viewport');
  await send('Emulation.setPageScaleFactor', { pageScaleFactor: initialScale });
  await evaluate("document.documentElement.style.touchAction = document.body.style.touchAction = ''");
  await waitFor('visualViewport.scale === ' + initialScale, 'The viewport scale did not reset');

  const scrollPosition = `(() => {
    let position = 0;
    for (let node = document.getElementById('preview'); node; node = node.parentElement) {
      position = Math.max(position, node.scrollTop);
    }
    return position;
  })()`;
  const sendWheel = (deltaY, modifiers) => send('Input.dispatchMouseEvent', {
    type: 'mouseWheel', ...center, deltaY, deltaX: 0, modifiers
  });
  const readAppZoom = () => evaluate('Number(document.body.style.zoom || 1)');
  const initialAppZoom = await readAppZoom();
  for (const delta of [-120, 120]) {
    await sendWheel(delta, 2);
    assert.equal(await evaluate('gestureInputs.wheel?.ctrlKey && gestureInputs.wheel.defaultPrevented'), true,
      'Unpaired Ctrl-wheel must cancel browser zoom');
    assert.equal(await readAppZoom(), initialAppZoom, 'Unpaired Ctrl-wheel must keep application zoom');
  }
  const beforeScroll = await evaluate(scrollPosition);
  await sendWheel(320, 0);
  await waitFor(scrollPosition + ' > ' + beforeScroll, 'Ordinary wheel input must scroll the editor');
  assert.equal(await evaluate('gestureInputs.wheel?.defaultPrevented'), false, 'Ordinary wheel input must keep its default action');

  const supportsCtrlWheelZoom = await evaluate('!!document.getElementById("settingsCtrlWheelZoom")');
  let explicitAppZoom = null;
  if (supportsCtrlWheelZoom) {
    function setZoomPreference(enabled) {
      return evaluate(`(() => {
        const checkbox = document.getElementById('settingsCtrlWheelZoom');
        checkbox.checked = ${enabled};
        checkbox.dispatchEvent(new Event('change'));
      })()`);
    }
    async function wheelWithControl(delta) {
      const key = { key: 'Control', code: 'ControlLeft', windowsVirtualKeyCode: 17 };
      await send('Input.dispatchKeyEvent', { ...key, type: 'rawKeyDown', modifiers: 2 });
      try { await sendWheel(delta, 2); }
      finally { await send('Input.dispatchKeyEvent', { ...key, type: 'keyUp' }); }
    }
    await setZoomPreference(true);
    await wheelWithControl(-120);
    explicitAppZoom = await readAppZoom();
    assert.ok(explicitAppZoom > initialAppZoom, 'Explicit Ctrl-wheel must respect the enabled preference');
    await wheelWithControl(120);
    assert.equal(await readAppZoom(), initialAppZoom, 'Explicit Ctrl-wheel must still zoom out');
    await sendWheel(-120, 2);
    assert.equal(await readAppZoom(), initialAppZoom, 'Releasing Ctrl must reset the explicit wheel shortcut');
    await setZoomPreference(false);
    await wheelWithControl(-120);
    assert.equal(await readAppZoom(), initialAppZoom, 'The disabled preference must prevent explicit Ctrl-wheel zoom');
  }
  assert.deepEqual(logs.filter(log => log.type === 'exception' || log.level === 'error'), []);
  return { viewport, initialScale, pinchScale, pinchInScale, controlScale, initialAppZoom, explicitAppZoom, wheelScroll: await evaluate(scrollPosition) };
});

const destination = path.join(root, 'artifacts/editor-gestures/replay.json');
fs.mkdirSync(path.dirname(destination), { recursive: true });
fs.writeFileSync(destination, JSON.stringify({ utc: new Date().toISOString(), ...result }, null, 2) + '\n');
console.log('PASS editor gestures: pinch stays at ' + result.pinchScale + ', positive control zooms to ' + result.controlScale.toFixed(2) +
  ', ordinary wheel scrolls ' + result.wheelScroll + 'px' +
  (result.explicitAppZoom === null ? '' : ', explicit Ctrl-wheel follows its preference'));
