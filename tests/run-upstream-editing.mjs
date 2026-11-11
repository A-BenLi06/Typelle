import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { loadCorpus } from './lib/upstream-markdown.mjs';
import { withBrowser, sleep } from './lib/browser-session.mjs';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const sources=loadCorpus(root).cases;
const allFixtures=JSON.parse(fs.readFileSync(path.join(root,'tests/upstream-editor-cases.json'),'utf8')).cases;
const requested=process.env.UPSTREAM_EDIT_CASE===undefined?null:process.env.UPSTREAM_EDIT_CASE.split(',');
assert.ok(!requested||requested.length&&requested.every(id=>id&&allFixtures.some(test=>test.id===id)),'Empty or unknown editing case');
const fixtures=allFixtures.filter(test=>!requested||requested.includes(test.id));
function replaceAt(text,needle,replacement,occurrence=0) {
  let index=-needle.length;
  for(let i=0;i<=occurrence;i++) {index=text.indexOf(needle,index+needle.length);assert.ok(index>=0,'Missing fixture replacement');}
  return text.slice(0,index)+replacement+text.slice(index+needle.length);
}
const tests=fixtures.map(test=>{
  const source=sources.find(source=>source.id===test.source);assert.ok(source,'Unknown source: '+test.source);
  if(test.excerpt)assert.ok(source.markdown.includes(test.excerpt),'Excerpt must be verbatim upstream content');
  const markdown=test.excerpt||source.markdown;
  return {...test,markdown,url:source.url,after:replaceAt(markdown,test.replace.needle,test.replace.after,test.replace.occurrence),
    probe:test.replace.probe===undefined?null:replaceAt(markdown,test.replace.needle,test.replace.probe,test.replace.occurrence)};
});
assert.ok(tests.length,'Zero edit fixtures');
const run=process.env.UPSTREAM_RUN;
assert.ok(run===undefined||/^[a-z0-9_-]+$/.test(run),'Invalid run name');
const results=[],out=path.join(root,'artifacts/upstream-markdown',...(run?['runs',run]:[]));
fs.mkdirSync(path.join(out,'screenshots'),{recursive:true});
// Each editing scenario owns its document history and pending source input.
// Never let undo reach the source seeding or edits from another fixture.
for(const test of tests) await withBrowser(root,async({send,evaluate,logs,baseUrl})=>{
  await send('Emulation.setDeviceMetricsOverride',{width:1280,height:900,deviceScaleFactor:1,mobile:false});
  await send('Page.navigate',{url:baseUrl+'/index.html?upstream-edit='+Date.now()});
  let ready=false;for(let i=0;i<100;i++){if(await evaluate('!!window.__MarkdownStudioTest')){ready=true;break;}await sleep(50);}assert.ok(ready);
  await evaluate(fs.readFileSync(path.join(root,'tests/lib/upstream-dom.js'),'utf8'));
  await evaluate(`window.upstreamRestorations=[];const originalRestore=EditorCore.selection.restore;EditorCore.selection.restore=function(root,bookmark,exact){const result=originalRestore(root,bookmark,exact);upstreamRestorations.push({bookmark,exact,result,html:root.innerHTML});return result;}`);
  await send('Network.enable');await send('Network.setBlockedURLs',{urls:['http://*','https://*','file://*']});
  await evaluate(`window.upstreamEdit={
    text(node){
      if(node.nodeType===3)return node.data;
      if(node.matches&&node.matches('input,button,ul,ol,.code-line-no,.md-math-tooltip,[data-editor-decoration]'))return '';
      if(node.nodeName==='PRE'&&node.querySelector('.code-line'))return Array.from(node.querySelectorAll('.code-line')).map(line=>this.text(line)).join('\\n');
      if(node.nodeName==='BR')return node.hasAttribute('data-editor-linebox')?'':'\\n';
      return Array.from(node.childNodes).map(child=>this.text(child)).join('');
    },
    point(element,offset){
      if(element.nodeName==='PRE'&&element.querySelector('.code-line')){
        for(const line of element.querySelectorAll('.code-line')){const size=this.text(line).length;if(offset<=size){element=line;break;}offset-=size+1;}
      }
      const walk=document.createTreeWalker(element,NodeFilter.SHOW_TEXT,{acceptNode(node){return node.parentElement.closest('input,button,.code-line-no')?NodeFilter.FILTER_REJECT:NodeFilter.FILTER_ACCEPT;}});
      let node;while(node=walk.nextNode()){if(offset<=node.length)return [node,offset];offset-=node.length;}
      if(offset!==0)throw new Error('Selection offset exceeds text');return [element,0];
    },
    observe(selector){
      const elements=Array.from(document.getElementById('preview').querySelectorAll(selector)),s=getSelection();
      const point=(node,offset)=>{
        if(!node)return null;const el=(node.nodeType===1?node:node.parentElement).closest(selector);if(!el||!elements.includes(el))return null;
        const r=document.createRange();r.selectNodeContents(el);r.setEnd(node,offset);
        let position=this.text(r.cloneContents()).length;
        if(el.nodeName==='PRE'&&el.querySelector('.code-line')){const lines=Array.from(el.querySelectorAll('.code-line')),line=lines.find(line=>line.contains(node));if(line){r.selectNodeContents(line);r.setEnd(node,offset);position=lines.slice(0,lines.indexOf(line)).reduce((n,line)=>n+this.text(line).length+1,0)+this.text(r.cloneContents()).length;}}
        return {index:elements.indexOf(el),offset:position};
      };
      return {markdown:UpstreamTest.source(),anchor:point(s.anchorNode,s.anchorOffset),focus:point(s.focusNode,s.focusOffset),html:UpstreamTest.html()};
    }
  }`);
  async function key(key,modifiers=0){const code={Enter:13,Tab:9,Backspace:8,Delete:46}[key]||key.toUpperCase().charCodeAt(0);await send('Input.dispatchKeyEvent',{type:'keyDown',key,modifiers,windowsVirtualKeyCode:code,text:key==='Enter'?'\r':key.length===1&&modifiers===0?key:''});await send('Input.dispatchKeyEvent',{type:'keyUp',key,modifiers,windowsVirtualKeyCode:code});}
  const observe=selector=>evaluate(`upstreamEdit.observe(${JSON.stringify(selector)})`);
  const pointEqual=(value,index,offset)=>value&&value.index===index&&value.offset===offset;
    const result={id:test.id,source:test.source,url:test.url,expected:{before:test.markdown,after:test.after,probe:test.probe},checks:{}},logStart=logs.length;
    try{
      await evaluate(`UpstreamTest.load(${JSON.stringify(test.markdown)});UpstreamTest.mode('write')`);await sleep(350);
      await evaluate(`(() => {const root=document.getElementById('preview'),el=root.querySelectorAll(${JSON.stringify(test.selector)})[${test.index}];if(!el)throw new Error('Missing operation target');el.scrollIntoView({block:'center'});root.focus();${test.action==='toggle'?'':`const a=upstreamEdit.point(el,${test.anchor}),f=upstreamEdit.point(el,${test.focus});getSelection().setBaseAndExtent(a[0],a[1],f[0],f[1]);`}})()`);
      await sleep(50);result.before=await observe(test.selector);result.checks.setupSource=result.before.markdown===test.markdown;
      result.rawSetup=!!test.rawSelection&&await evaluate(`!!document.getElementById('preview').querySelectorAll(${JSON.stringify(test.selector)})[${test.index}].querySelector('.md-raw-inline')`);
      const initialAnchor=result.rawSetup?test.rawSelection.anchor:test.anchor,initialFocus=result.rawSetup?test.rawSelection.focus:test.focus;
      result.checks.setupSelection=test.action==='toggle'||pointEqual(result.before.anchor,test.index,initialAnchor)&&pointEqual(result.before.focus,test.index,initialFocus);
      // Source reveal can asynchronously replace the selected inline node.
      // Keep a changed setup as failure evidence; do not attribute keys at a
      // different offset to the requested editing scenario.
      assert.ok(result.checks.setupSource&&result.checks.setupSelection,'Source or selection changed before the requested operation');
      if(test.screenshot){const capture=await send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(out,'screenshots',test.id+'.png'),Buffer.from(capture.data,'base64'));}
      if(test.action==='toggle'){
        const box=await evaluate(`(() => {const el=document.getElementById('preview').querySelectorAll(${JSON.stringify(test.selector)})[${test.index}];window.upstreamToggle=el;const r=el.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2};})()`);
        await send('Input.dispatchMouseEvent',{type:'mousePressed',button:'left',clickCount:1,...box});await send('Input.dispatchMouseEvent',{type:'mouseReleased',button:'left',clickCount:1,...box});await sleep(350);
        result.after=await observe('li');result.checks.sourceAfter=result.after.markdown===test.after;result.checks.checked=await evaluate('upstreamToggle.checked');
        await evaluate(`document.getElementById('preview').focus()`);await key('z',2);await sleep(70);result.undo=await observe('li');result.checks.undo=result.undo.markdown===test.markdown;
        await key('y',2);await sleep(70);result.redo=await observe('li');result.checks.redo=result.redo.markdown===test.after;
      }else{
        await key(test.key,test.shift?8:0);await sleep(350);result.after=await observe(test.selector);
        result.checks.sourceAfter=result.after.markdown===test.after;result.checks.selectionAfter=pointEqual(result.after.anchor,test.targetIndex,test.target)&&pointEqual(result.after.focus,test.targetIndex,test.target);
        await send('Input.insertText',{text:'X'});await sleep(350);result.probe=await observe(test.selector);
        result.checks.probeSource=result.probe.markdown===test.probe;result.checks.probeSelection=pointEqual(result.probe.anchor,test.targetIndex,test.target+1)&&pointEqual(result.probe.focus,test.targetIndex,test.target+1);
        await key('z',2);await sleep(70);result.undoProbe=await observe(test.selector);result.checks.undoProbe=result.undoProbe.markdown===test.after&&pointEqual(result.undoProbe.anchor,test.targetIndex,test.target)&&pointEqual(result.undoProbe.focus,test.targetIndex,test.target);
        if(test.after!==test.markdown){await key('z',2);await sleep(70);result.undo=await observe(test.selector);result.checks.undo=result.undo.markdown===test.markdown&&pointEqual(result.undo.anchor,test.index,test.anchor)&&pointEqual(result.undo.focus,test.index,test.focus);await key('y',2);await sleep(70);}
        await key('y',2);await sleep(70);result.redo=await observe(test.selector);result.checks.redo=result.redo.markdown===test.probe;
      }
      await evaluate(`UpstreamTest.mode('read');UpstreamTest.mode('write')`);result.checks.modeRoundTrip=await evaluate('UpstreamTest.source()')===(test.probe||test.after);
    }catch(error){result.error=error.stack;}
    result.runtimeErrors=logs.slice(logStart).filter(log=>log.type==='exception'||log.type==='console'&&log.level==='error');
    result.restorations=await evaluate('upstreamRestorations');
    result.passed=!result.error&&!result.runtimeErrors.length&&Object.values(result.checks).every(Boolean);
    results.push(result);console.log(`${result.passed?'PASS':'FAIL'} upstream edit ${test.id}: ${Object.keys(result.checks).filter(key=>!result.checks[key]).join(', ')}${result.error?' '+result.error.split('\n')[0]:''}`);
});
fs.writeFileSync(path.join(out,'editing.json'),JSON.stringify({utc:new Date().toISOString(),results},null,2));
assert.ok(results.length===tests.length&&results.every(result=>result.passed),`${results.filter(result=>!result.passed).length}/${results.length} upstream editing cases failed`);
