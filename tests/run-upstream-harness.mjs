import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { loadCorpus, parseSource } from './lib/upstream-markdown.mjs';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const {cases,manifest}=loadCorpus(root);
assert.equal(manifest.files.length,35);assert.equal(cases.length,917);
assert.equal(cases.filter(test=>test.section==='Fenced code blocks').length,29);
assert.equal(cases.filter(test=>test.suite==='commonmark'&&['List items','Lists'].includes(test.section)).length,74);
const file={suite:'markdownit',path:'fixture.txt',url:'fixture',revision:'fixture'};
const dot=parseSource(file,Buffer.from('Title\r\n.\r\n\r\n.\r\n\r\n.\r\n'));
assert.equal(dot.length,1);assert.equal(dot[0].markdown,'');assert.equal(dot[0].html,'');
assert.throws(()=>parseSource(file,Buffer.from('no examples')),/zero imported/);
assert.throws(()=>parseSource(file,Buffer.from('.\nx\n.\n<p>x<\/p>\n')),/missing example terminator/);
const fence='`'.repeat(32),gfm=parseSource({...file,suite:'gfm'},Buffer.from(`${fence} example\n→x\n.\n<pre>→x</pre>\n${fence}\n`));
assert.equal(gfm[0].markdown,'\tx\n');assert.equal(gfm[0].html,'<pre>\tx</pre>\n');
console.log('PASS imported counts, tab/LF semantics and malformed/empty fixture rejection');
for(const overrides of [{UPSTREAM_CASE:''},{UPSTREAM_CASE:'missing'},{UPSTREAM_CASE:'commonmark/1,missing'},
  {UPSTREAM_SUITE:'unknown'},{UPSTREAM_SUITE:'obsidian',UPSTREAM_CASE:'commonmark/1'}]){
  const result=spawnSync(process.execPath,['tests/run-upstream-markdown.mjs'],{cwd:root,encoding:'utf8',windowsHide:true,timeout:30000,
    env:{...process.env,UPSTREAM_RESUME:'0',...overrides}});
  assert.equal(result.status,1,result.stderr||String(result.error));
  assert.match(result.stderr,/Empty or unknown|Zero selected/);
}
const launch=spawnSync(process.execPath,['tests/run-upstream-markdown.mjs'],{cwd:root,encoding:'utf8',windowsHide:true,timeout:30000,
  env:{...process.env,UPSTREAM_CASE:'commonmark/1',UPSTREAM_RUN:'negative-launch',UPSTREAM_RESUME:'0',CHROME_PATH:path.join(root,'missing-browser.exe')}});
assert.equal(launch.status,1,launch.stderr||String(launch.error));
const report=JSON.parse(fs.readFileSync(path.join(root,'artifacts/upstream-markdown/runs/negative-launch/results.json'),'utf8'));
assert.equal(report.results.length,0);assert.ok(report.fatal);
console.log('PASS five invalid selectors and zero-execution browser launch failure remain nonzero');
