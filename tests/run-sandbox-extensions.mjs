import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {withBrowser, sleep} from './lib/browser-session.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const checks = [];
await withBrowser(root, async ({send, evaluate, baseUrl, logs}) => {
  await send('Emulation.setDeviceMetricsOverride', {width:1280,height:900,deviceScaleFactor:1,mobile:false});
  await send('Page.navigate', {url: baseUrl + '/index.html?sandbox-extensions=' + Date.now()});
  let ready = false;
  for (let i = 0; i < 100; i++) { if (await evaluate('!!window.__MarkdownStudioTest')) { ready = true; break; } await sleep(50); }
  assert.ok(ready, 'Editor initialized');
  await evaluate(fs.readFileSync(path.join(root, 'tests/lib/upstream-dom.js'), 'utf8'));
  await send('Network.enable');
  await send('Network.setBlockedURLs', {urls: ['http://*', 'https://*', 'file://*']});
  async function check(expression, message) {
    const actual = await evaluate(expression);
    if (actual !== true) console.error(JSON.stringify(await evaluate('({source:UpstreamTest.source(),html:UpstreamTest.html(),active:document.activeElement.id})')));
    assert.equal(actual, true, message);
    checks.push(message);
  }
  async function load(markdown, write = false) {
    await evaluate(`UpstreamTest.load(${JSON.stringify(markdown)}); ${write ? "UpstreamTest.mode('write');" : ''}`);
    await sleep(700);
    await check(`UpstreamTest.source() === ${JSON.stringify(markdown)}`, 'Load exact source');
  }
  async function click(selector) {
    const point = await evaluate(`(() => { const el = document.querySelector(${JSON.stringify(selector)}); if (!el) throw new Error('Missing click target'); el.scrollIntoView({block:'center'}); const r=el.getBoundingClientRect(); const x=r.x+r.width/2,y=r.y+r.height/2,hit=document.elementFromPoint(x,y); if(!hit || !(hit===el || el.contains(hit))) throw new Error('Click target obscured: '+JSON.stringify({selector:${JSON.stringify(selector)},x,y,hit:hit&&hit.outerHTML})); return {x,y}; })()`);
    await send('Input.dispatchMouseEvent', {type:'mousePressed', button:'left', clickCount:1, ...point});
    await send('Input.dispatchMouseEvent', {type:'mouseReleased', button:'left', clickCount:1, ...point});
    await sleep(100);
  }
  async function key(key, modifiers = 0) {
    const code = {Enter:13,Escape:27}[key] || key.toUpperCase().charCodeAt(0);
    await send('Input.dispatchKeyEvent', {type:'keyDown', key, modifiers, windowsVirtualKeyCode:code});
    await send('Input.dispatchKeyEvent', {type:'keyUp', key, modifiers, windowsVirtualKeyCode:code});
    await sleep(100);
  }
  async function roundTrip(markdown, assertions) {
    await load(markdown);
    for (const [expression, message] of assertions) await check(expression, message);
    await evaluate("UpstreamTest.mode('write'); __MarkdownStudioTest.syncPreview(); UpstreamTest.mode('read');");
    await check(`UpstreamTest.source() === ${JSON.stringify(markdown)}`, 'No-op preserves exact source');
    await evaluate("UpstreamTest.mode('write'); __MarkdownStudioTest.syncPreview({serialize:true}); window.firstSerialized=UpstreamTest.source(); UpstreamTest.mode('read');");
    for (const [expression, message] of assertions) await check(expression, 'Serialized: ' + message);
    await evaluate("UpstreamTest.mode('write'); __MarkdownStudioTest.syncPreview({serialize:true});");
    await check('UpstreamTest.source() === firstSerialized', 'Serialization is idempotent');
  }
  const math = 'before\n$$a+b\n=c$$\n\nafter\n';
  await roundTrip(math, [
    ['document.querySelectorAll("#preview .md-math").length === 1', 'Content-bearing display delimiters render one block'],
    ['document.querySelector("#preview .md-math pre code").textContent === "a+b\\n=c"', 'Multiline TeX reaches renderer unchanged'],
    ['document.querySelectorAll("#preview .md-math .katex").length === 1', 'Display TeX renders through KaTeX']
  ]);
  await roundTrip('> before\n> $$a+b\n> =c$$\n> after\n', [
    ['document.querySelectorAll("#preview blockquote .md-math").length === 1', 'Quote parser uses the same math boundaries']
  ]);
  await load('$$unfinished\nplain\n');
  await check('!document.querySelector("#preview .md-math")', 'Unclosed content opener remains ordinary text');
  await roundTrip('- [?] waiting\n- [X] done\n- [ ] open\n- [todo] text\n', [
    ['document.querySelectorAll("#preview input[type=checkbox]").length === 3', 'Only single-character markers become tasks'],
    ['Array.from(document.querySelectorAll("#preview input[type=checkbox]")).map(n=>n.checked).join() === "true,true,false"', 'Custom and uppercase task state is checked'],
    ['UpstreamTest.source().includes("[?] waiting") && UpstreamTest.source().includes("[X] done")', 'Task source markers survive serialization']
  ]);
  const body = 'A **bold** note &amp; [link](/u) with `]` and \\[escaped\\].';
  const note = `Text^[${body}] and [^inline-1].\n\n[^inline-1]: existing\n`;
  await roundTrip(note, [
    ['document.querySelectorAll("#preview [data-md-inline-footnote]").length === 1', 'Inline note creates one reference'],
    ['document.querySelectorAll("#preview .md-footnotes [data-md-footnote-id]").length === 2', 'Inline and explicit definitions coexist'],
    ['document.querySelector("#preview [data-md-inline-footnote]").getAttribute("data-md-footnote-ref") !== "inline-1"', 'Generated anchors avoid explicit IDs'],
    ['document.querySelector("#preview [data-md-inline-footnote-definition] strong").textContent === "bold"', 'Inline body renders Markdown'],
    ['document.querySelector("#preview [data-md-inline-footnote-definition] code").textContent === "]"', 'Code brackets do not close the note'],
    [`UpstreamTest.source().includes(${JSON.stringify('^[' + body + ']')})`, 'Inline footnote raw body survives serialization'],
    [String.raw`(UpstreamTest.source().match(/^\[\^/gm)||[]).length === 1`, 'Generated body adds no explicit source definition']
  ]);
  await roundTrip('`^[code]` and \\^[escaped] and $x^{[y]}$\n', [
    ['!document.querySelector("#preview [data-md-inline-footnote]")', 'Code, escapes and math protect footnote-like text']
  ]);
  await load('^[unterminated\n');
  await check('!document.querySelector("#preview [data-md-inline-footnote]")', 'Unclosed note remains literal');

  await roundTrip('[](/target)\n', [
    ['document.querySelectorAll("#preview a").length === 1 && document.querySelector("#preview a").getAttribute("href") === "/target"', 'Empty link remains a source-bearing element'],
    ['document.querySelector("#preview a").textContent === ""', 'Serialization preserves an empty link label']
  ]);
  await load('[](/target)text\n', true);
  await evaluate(`(() => { const p=document.querySelector('#preview > p'), text=p.lastChild; if(text.nodeType!==3 || text.data!=='text') throw new Error('Unexpected split setup'); document.getElementById('preview').focus(); const r=document.createRange(); r.setStart(text,2); r.collapse(true); const s=getSelection(); s.removeAllRanges(); s.addRange(r); })()`);
  await key('Enter');
  await sleep(700);
  await check('UpstreamTest.source() === "[](/target)te\\n\\nxt\\n"', 'Paragraph split preserves an authored empty link');
  await check('getSelection().anchorNode.parentElement === document.querySelectorAll("#preview > p")[1] && getSelection().anchorOffset === 0', 'Split caret starts in the second paragraph');
  await send('Input.insertText', {text:'X'});
  await sleep(700);
  await check('UpstreamTest.source() === "[](/target)te\\n\\nXxt\\n"', 'Next insertion follows the split caret');
  await key('z', 2);
  await check('UpstreamTest.source() === "[](/target)te\\n\\nxt\\n"', 'Split insertion undo preserves the empty link');
  await key('z', 2);
  await check('UpstreamTest.source() === "[](/target)text\\n"', 'Split undo restores the source-bearing link');

  const tasks = '- [?] waiting\n- [ ] open\n\n__untouched__\n';
  const taskAfter = '- [?] waiting\n- [x] open\n\n__untouched__\n';
  await load(tasks, true);
  await click('#preview li:nth-child(2) input');
  await sleep(700);
  await check(`UpstreamTest.source() === ${JSON.stringify(taskAfter)}`, 'Pointer toggle preserves adjacent custom task and outside source');
  await evaluate('document.getElementById("preview").focus()');
  await key('z', 2);
  await check(`UpstreamTest.source() === ${JSON.stringify(tasks)}`, 'Task undo restores exact source');
  await key('y', 2);
  await check(`UpstreamTest.source() === ${JSON.stringify(taskAfter)}`, 'Task redo restores exact source');

  const edit = 'Start^[Old **note**.] end.\n\n__untouched__\n';
  const changed = 'Start^[New **note** & stuff.] end.\n\n__untouched__\n';
  await load(edit, true);
  await click('#preview [data-md-inline-footnote] a');
  await check('!document.getElementById("visualFootnotePopover").classList.contains("hidden")', 'Pointer opens inline footnote editor');
  await check('document.getElementById("visualFootnoteText").value === "Old **note**."', 'Popover exposes original Markdown body');
  await check('document.getElementById("visualFootnoteLabel").disabled', 'Inline note has no editable explicit identifier');
  await send('Input.insertText', {text:'New **note** & stuff.'});
  await key('Enter', 2);
  await check(`UpstreamTest.source() === ${JSON.stringify(changed)}`, 'Popover apply updates inline source and preserves outside bytes');
  await check('document.querySelector("#preview [data-md-inline-footnote-definition] .footnote-body").textContent === "New note & stuff."', 'Generated body follows edited source');
  await key('Escape');
  await evaluate('document.getElementById("preview").focus()');
  await key('z', 2);
  await check(`UpstreamTest.source() === ${JSON.stringify(edit)}`, 'Inline edit undo restores source');
  await key('y', 2);
  await check(`UpstreamTest.source() === ${JSON.stringify(changed)}`, 'Inline edit redo restores source');
  await click('#preview [data-md-inline-footnote] a');
  await click('#visualFootnotePopover [data-footnote-action=remove]');
  await check('UpstreamTest.source() === "Start end.\\n\\n__untouched__\\n"', 'Removing an inline note removes only its source');
  await check('!document.querySelector("#preview [data-md-inline-footnote-definition]")', 'Removing note clears generated body');
  await evaluate("UpstreamTest.mode('source'); UpstreamTest.mode('read');");
  await check('!document.querySelector("#preview .md-footnotes")', 'Mode changes do not recreate deleted definitions');

  const explicit = '__before__\n\n\nFirst[^n] and second[^n].\n\n\n[^n]: shared\n    continued\n\n\n__after__\n\n';
  const splitExplicit = '__before__\n\n\nFirst[^m] and second[^n].\n\n\n[^n]: shared\n    continued\n\n[^m]: separate body\n\n\n__after__\n\n';
  await load(explicit, true);
  await click('#preview [data-md-footnote-ref="n"][data-md-footnote-index="1"] a');
  await click('#visualFootnoteLabel');
  await key('a', 2);
  await send('Input.insertText', {text:'m'});
  await click('#visualFootnoteText');
  await key('a', 2);
  await send('Input.insertText', {text:'separate body'});
  await click('#visualFootnotePopover [data-footnote-action=apply]');
  await check(`UpstreamTest.source() === ${JSON.stringify(splitExplicit)}`, 'Renaming one shared reference preserves the old definition and all outside source');
  await check('document.querySelectorAll("#preview [data-md-footnote-ref=n]").length === 1 && document.querySelectorAll("#preview [data-md-footnote-ref=m]").length === 1', 'Shared reference rename leaves both references resolved');
  await check('document.querySelector("#preview #fn-n .footnote-body").textContent === "sharedcontinued" && document.querySelector("#preview #fn-m .footnote-body").textContent === "separate body"', 'Original and renamed references own their intended bodies');
  await key('Escape');
  await evaluate('document.getElementById("preview").focus()');
  await key('z', 2);
  await check(`UpstreamTest.source() === ${JSON.stringify(explicit)}`, 'Shared reference rename undo restores exact source');
  await key('y', 2);
  await check(`UpstreamTest.source() === ${JSON.stringify(splitExplicit)}`, 'Shared reference rename redo restores exact source');
  await evaluate("UpstreamTest.mode('source'); UpstreamTest.mode('write');");
  await check(`UpstreamTest.source() === ${JSON.stringify(splitExplicit)}`, 'Shared reference rename survives mode changes without source loss');

  const bodyEdited = explicit.replace('[^n]: shared\n    continued', '[^n]: replacement\n  second line');
  await load(explicit, true);
  await click('#preview [data-md-footnote-ref="n"][data-md-footnote-index="2"] a');
  await send('Input.insertText', {text:'replacement\nsecond line'});
  await key('Enter', 2);
  await check(`UpstreamTest.source() === ${JSON.stringify(bodyEdited)}`, 'Body-only edit changes the definition without collapsing blank lines or terminal newlines');
  await check('document.querySelectorAll("#preview #fn-n .footnote-backref").length === 2', 'Body-only edit retains both shared backlinks');
  await key('Escape');
  await evaluate('document.getElementById("preview").focus()');
  await key('z', 2);
  await check(`UpstreamTest.source() === ${JSON.stringify(explicit)}`, 'Body-only undo restores exact original definition and source');
  await key('y', 2);
  await check(`UpstreamTest.source() === ${JSON.stringify(bodyEdited)}`, 'Body-only redo restores exact edited definition and source');

  const single = 'A[^one].\n\n\n[^one]: body\n\n';
  const singleRenamed = 'A[^two].\n\n\n[^two]: body\n\n';
  await load(single, true);
  await click('#preview [data-md-footnote-ref=one] a');
  await click('#visualFootnoteLabel');
  await key('a', 2);
  await send('Input.insertText', {text:'two'});
  await click('#visualFootnotePopover [data-footnote-action=apply]');
  await check(`UpstreamTest.source() === ${JSON.stringify(singleRenamed)}`, 'Renaming an unshared reference replaces its definition in place');

  const untouchedBody = 'A[^keep].\n\n\n[^keep]: __bold__\n    _second_\n\n';
  await load(untouchedBody, true);
  await click('#preview [data-md-footnote-ref=keep] a');
  await check('document.getElementById("visualFootnoteText").value === "__bold__\\n_second_"', 'Popover retains original Markdown delimiters in an unchanged definition');
  await click('#visualFootnotePopover [data-footnote-action=apply]');
  await check(`UpstreamTest.source() === ${JSON.stringify(untouchedBody)}`, 'No-op explicit note apply preserves exact definition formatting');
  await click('#visualFootnoteLabel');
  await key('a', 2);
  await send('Input.insertText', {text:'renamed'});
  await click('#visualFootnotePopover [data-footnote-action=apply]');
  await check(`UpstreamTest.source() === ${JSON.stringify(untouchedBody.replaceAll('[^keep]', '[^renamed]'))}`, 'Label-only rename preserves original body delimiters and continuation indentation');

  const collision = 'A[^old] and B[^new].\n\n\n[^old]: old body\n\n[^new]: target body\n\n';
  const collisionEdited = 'A[^new] and B[^new].\n\n\n[^old]: old body\n\n[^new]: merged body\n\n';
  await load(collision, true);
  await click('#preview [data-md-footnote-ref=old] a');
  await click('#visualFootnoteLabel');
  await key('a', 2);
  await send('Input.insertText', {text:'new'});
  await click('#visualFootnoteText');
  await key('a', 2);
  await send('Input.insertText', {text:'merged body'});
  await click('#visualFootnotePopover [data-footnote-action=apply]');
  await check(`UpstreamTest.source() === ${JSON.stringify(collisionEdited)}`, 'Renaming to an existing note updates its single definition without duplicating it');
  await check('document.querySelectorAll("#preview #fn-new .footnote-backref").length === 2 && document.querySelectorAll("#preview #fn-new").length === 1', 'Merged note regenerates unique anchors and both backlinks');

  const missing = 'A[^missing].\n\n';
  await load(missing, true);
  await click('#preview [data-md-footnote-ref=missing] a');
  await send('Input.insertText', {text:'new body'});
  await key('Enter', 2);
  await check('UpstreamTest.source() === "A[^missing].\\n\\n[^missing]: new body\\n\\n"', 'Creating a missing definition preserves the original terminal newlines');

  assert.ok(!logs.some(log => log.type === 'exception' || log.type === 'console' && log.level === 'error'), 'No runtime errors');
});
fs.mkdirSync(path.join(root, 'artifacts/upstream-markdown'), {recursive:true});
fs.writeFileSync(path.join(root, 'artifacts/upstream-markdown/sandbox-extensions.json'), JSON.stringify({utc:new Date().toISOString(),checks}, null, 2));
console.log('PASS ' + checks.length + ' Sandbox extension checks');
