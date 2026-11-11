import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { loadCorpus } from './lib/upstream-markdown.mjs';
import { withBrowser, sleep } from './lib/browser-session.mjs';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..'),{cases}=loadCorpus(root);
// Expectations follow the actual rendered examples after each fenced syntax
// demonstration in the pinned Sandbox document, excluding that demonstration.
const fixtures=[
  {source:'obsidian/Code block.md',selector:'pre[data-lang]',expected:3},
  {source:'obsidian/Lists.md',selector:'.md-list-block li',expected:9},
  {source:'obsidian/Table.md',selector:'table',expected:3},
  {source:'obsidian/Math.md',selector:'.md-math .katex',expected:1,screenshot:true},
  {source:'obsidian/Math.md',selector:'.inline-math-rendered .katex',expected:1},
  {source:'obsidian/Task.md',selector:'.md-list-block input[type="checkbox"]',expected:6},
  {source:'obsidian/Footnote.md',selector:'[data-md-footnote-ref]',expected:3}
];
const run=process.env.UPSTREAM_RUN;
assert.ok(run===undefined||/^[a-z0-9_-]+$/.test(run),'Invalid run name');
const results=[],out=path.join(root,'artifacts/upstream-markdown',...(run?['runs',run]:[]));
fs.mkdirSync(path.join(out,'screenshots'),{recursive:true});
await withBrowser(root,async({send,evaluate,baseUrl,logs})=>{
  await send('Emulation.setDeviceMetricsOverride',{width:1280,height:900,deviceScaleFactor:1,mobile:false});
  await send('Page.navigate',{url:baseUrl+'/index.html?upstream-documents='+Date.now()});
  let ready=false;for(let i=0;i<100;i++){if(await evaluate('!!window.__MarkdownStudioTest')){ready=true;break;}await sleep(50);}assert.ok(ready);
  await evaluate(fs.readFileSync(path.join(root,'tests/lib/upstream-dom.js'),'utf8'));
  await send('Network.enable');await send('Network.setBlockedURLs',{urls:['http://*','https://*','file://*']});
  for(const fixture of fixtures){
    const source=cases.find(test=>test.id===fixture.source);assert.ok(source,'Missing pinned source');
    await evaluate(`UpstreamTest.load(${JSON.stringify(source.markdown)})`);await sleep(200);
    const actual=await evaluate(`document.getElementById('preview').querySelectorAll(${JSON.stringify(fixture.selector)}).length`);
    results.push({...fixture,actual,passed:actual===fixture.expected});
    if(fixture.screenshot){const image=await send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(out,'screenshots/obsidian-math.png'),Buffer.from(image.data,'base64'));}
  }
  assert.ok(!logs.some(log=>log.type==='exception'||log.type==='console'&&log.level==='error'),'Document runtime error');
});
fs.writeFileSync(path.join(out,'documents.json'),JSON.stringify({utc:new Date().toISOString(),results},null,2));
console.log(JSON.stringify(results,null,2));
assert.ok(results.every(result=>result.passed),'Sandbox rendered-feature expectations differ; see documents.json');
