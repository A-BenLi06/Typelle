import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const out = path.join(root, 'artifacts/vs2015-native');
fs.mkdirSync(out, { recursive: true });
const normalizer = fs.readFileSync(path.join(root, 'tests/lib/upstream-dom.js'), 'utf8');
const fixtures = JSON.parse(fs.readFileSync(path.join(root, 'tests/upstream-markdown-repros.json'), 'utf8')).cases;
if (!fixtures.length) throw new Error('No native reproductions selected');
const scripts = {
  baseline: `(function () {
    var t=window.__MarkdownStudioTest; t.saveForSuspension();
    var values={};
    for(var i=0;i<localStorage.length;i++){var key=localStorage.key(i);values[key]=localStorage.getItem(key);}
    window.__nativeBaseline={source:document.getElementById('markdownInput').value,title:document.getElementById('docTitle').value,
      mode:t.getMode(),storage:values,backup:t.buildWorkspaceBackup()};
    return JSON.stringify(window.__nativeBaseline);
  }())`,
  repros: normalizer + `\n(function () {
    if(!window.__nativeBaseline) throw new Error('Capture the original workspace before testing');
    Object.keys(window.__nativeBaseline.storage).forEach(function(key){
      try { var value=JSON.parse(window.__nativeBaseline.storage[key]);
        if(value && value.nativeToken) throw new Error('A native vault is selected; use a disposable workspace');
      } catch(error) { if(error.message.indexOf('native vault')>=0) throw error; }
    });
    var t=UpstreamTest, fixtures=${JSON.stringify(fixtures)}, results=[];
    var controls={text:t.canonical('<p>a</p>')!==t.canonical('<p>b</p>'),
      nesting:t.canonical('<ul><li>x</li></ul>')!==t.canonical('<p>x</p>'),
      link:t.canonical('<a href="/a">x</a>')!==t.canonical('<a href="/b">x</a>'),
      codeSpaces:t.canonical('<pre><code> a\\n</code></pre>')!==t.canonical('<pre><code>a\\n</code></pre>'),
      task:t.canonical('<input type="checkbox" checked>')!==t.canonical('<input type="checkbox">')};
    if(!Object.keys(controls).every(function(key){return controls[key];})) throw new Error('Normalizer negative control failed');
    fixtures.forEach(function(test){
      var result={id:test.id,markdown:test.markdown,expectedHtml:test.html};
      try {
        t.load(test.markdown);
        result.loadedExact=t.source()===test.markdown;
        result.rendered=t.html(); result.normalized=t.canonical(result.rendered,false);
        result.expected=t.canonical(test.html,true); result.htmlEqual=result.normalized===result.expected;
        t.mode('write'); window.__MarkdownStudioTest.syncPreview(); t.mode('read');
        result.untouched=t.source(); result.noOpExact=result.untouched===test.markdown;
        t.mode('write'); window.__MarkdownStudioTest.syncPreview({serialize:true}); result.serialized=t.source();
        t.load(result.serialized); result.reparsed=t.canonical(t.html(),false);
        result.roundTripRender=result.normalized===result.reparsed;
        t.mode('write'); window.__MarkdownStudioTest.syncPreview({serialize:true}); result.serializedAgain=t.source();
        result.serializationStable=result.serialized===result.serializedAgain;
        result.passed=result.loadedExact&&result.noOpExact&&result.htmlEqual&&result.roundTripRender&&result.serializationStable;
      } catch(error) {result.error=String(error.stack||error);result.passed=false;}
      results.push(result);
    });
    return JSON.stringify({utc:new Date().toISOString(),userAgent:navigator.userAgent,controls:controls,results:results,
      passed:results.length===fixtures.length&&results.every(function(result){return result.passed;})});
  }())`,
  restore: `(function () {
    var baseline=window.__nativeBaseline;if(!baseline)throw new Error('No workspace baseline was captured');
    if(!window.__MarkdownStudioTest.applyWorkspaceBackup(baseline.backup,'',{skipConfirm:true})) throw new Error('Workspace restoration failed');
    function restoreStorage(){
      var keys=[];for(var i=0;i<localStorage.length;i++)keys.push(localStorage.key(i));
      keys.forEach(function(key){if(!Object.prototype.hasOwnProperty.call(baseline.storage,key))localStorage.removeItem(key);});
      Object.keys(baseline.storage).forEach(function(key){localStorage.setItem(key,baseline.storage[key]);});
    }
    restoreStorage();
    setTimeout(function(){restoreStorage();location.reload();},500);
    return JSON.stringify({scheduled:true,sourceExact:document.getElementById('markdownInput').value===baseline.source});
  }())`,
  'file-selftest-start': `(function () {
    if(!window.__nativeBaseline)throw new Error('Capture the workspace baseline first');
    var t=window.__MarkdownStudioTest, clean=JSON.parse(t.buildWorkspaceBackup());
    if(t.setDialogOverride)t.setDialogOverride('discard');
    clean.document.fileName='';clean.workspace.settings.autosave=false;clean.workspace.settings.autosaveSwitch=false;
    if(!t.applyWorkspaceBackup(JSON.stringify(clean),'',{skipConfirm:true}))throw new Error('Could not prepare the test document');
    window.__nativeFileSelfTest={pending:true};
    window.__MarkdownStudioTest.debugRunFileSelfTest().then(function(result){window.__nativeFileSelfTest={pending:false,result:result};},
      function(error){window.__nativeFileSelfTest={pending:false,error:String(error.stack||error)};});
    return JSON.stringify({started:true});
  }())`,
  'file-selftest-result': `JSON.stringify(window.__nativeFileSelfTest)`
};
for (const [name, script] of Object.entries(scripts)) fs.writeFileSync(path.join(out, name+'.js'), script+'\n');
const baselinePath=path.join(out,'native-baseline.json');
if(fs.existsSync(baselinePath)) {
  const baseline=JSON.parse(fs.readFileSync(baselinePath,'utf8'));
  const expected={source:baseline.source,title:baseline.title,mode:baseline.mode,settings:JSON.parse(baseline.backup).workspace.settings,vaults:{}};
  for(const [key,value] of Object.entries(baseline.storage)) {
    try { const parsed=JSON.parse(value);if(parsed&&parsed.files)expected.vaults[key]={files:parsed.files,folders:parsed.folders,bookmarks:parsed.bookmarks,activePath:parsed.activePath,nativeToken:parsed.nativeToken}; } catch { /* Non-JSON storage entries have no vault fields to compare. */ }
  }
  fs.writeFileSync(path.join(out,'check-restored.js'),`(function(){var expected=${JSON.stringify(expected)},settings=JSON.parse(window.__MarkdownStudioTest.buildWorkspaceBackup()).workspace.settings;
    var vaultsExact=Object.keys(expected.vaults).every(function(key){var actual=JSON.parse(localStorage.getItem(key));return Object.keys(expected.vaults[key]).every(function(field){return JSON.stringify(actual[field])===JSON.stringify(expected.vaults[key][field]);});});
    return JSON.stringify({sourceExact:document.getElementById('markdownInput').value===expected.source,titleExact:document.getElementById('docTitle').value===expected.title,
      modeExact:window.__MarkdownStudioTest.getMode()===expected.mode,settingsExact:JSON.stringify(settings)===JSON.stringify(expected.settings),vaultsExact:vaultsExact});}())`);
}
console.log(`Generated native scripts for ${fixtures.length} focused reproductions`);
